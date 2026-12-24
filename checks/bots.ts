import { AIDriver } from '../src/game/ai/driver';
import type { Personality } from '../src/game/ai/personality';
import { TruckRacer } from '../src/game/ai/truck';
import type { Controller } from '../src/game/controllers';
import { Flatten, Skim } from '../src/game/events/challenges';
import type { EventDef } from '../src/game/events/event';
import { JUMP_LIP } from '../src/sim/arena';
import type { Car } from '../src/sim/car';
import { JumpTry, Sprint } from '../src/sim/events';
import { poseOf, setUpright } from '../src/sim/pose';
import { ControlInput, NO_INPUT } from '../src/sim/types';
import { Rng, clamp, wrapAngle } from '../src/sim/vec';
import type { World } from '../src/sim/world';

/** Somebody in the player's seat for things that rivals never do on the track: the big jump, and showing off */

/** Goes at it at about the speed for that many cars, and gets nearer to it with every miss */
class Jumper implements Controller {
  private lift: number;
  constructor(public carId: number, seed: number, skill: number) { this.lift = 1 + new Rng(seed).range(-0.1, 0.1) * (1.1 - skill); }
  update(w: World): ControlInput {
    const c = w.car(this.carId)!, e = w.event as JumpTry, want = (18.4 + (e.cars * 2.6 - 10) * 0.27) * this.lift;
    return { ...NO_INPUT, throttle: c.air === 0 && c.pos.x < JUMP_LIP && c.speed < want ? 1 : 0, brake: c.pos.x > JUMP_LIP + 20 && c.air === 0 ? 1 : 0, steer: clamp(wrapAngle(-c.angle) * 2 - (c.pos.y * 0.05), -1, 1) };
  }
}

/** rows of cars with no ramp in front of them, driven at in the same way */
const ROWS = [[16, 27, 1], [16, 27, -1], [-20, 27, 1], [-20, 27, -1], [3, 0, -1]].map(([x, y, d]) => ({ p: { x, y }, dir: { x: d, y: 0 }, up: 7 }));

/** From one ramp to the next, as fast as it dares, and a donut when there is nothing better to do. Steers into a roll, which is all it knows about balance */
class ShowOff implements Controller {
  private rng: Rng; private at = -1; private lined = false; private t = 0; private want = 15; private stuck = 0; private back = 0;
  /** `edge`: only one side of it goes up the ramp, and then it is left up there */
  constructor(public carId: number, seed: number, private skill: number, private edge = false) { this.rng = new Rng(seed); }
  update(w: World, dt: number): ControlInput {
    const c = w.car(this.carId)!, js = this.edge ? (w.arena.jumps ?? []).map((j) => ({ ...j, p: { x: j.p.x - j.dir.y * (j.width / 2 + 0.2), y: j.p.y + j.dir.x * (j.width / 2 + 0.2) } })) : [...(w.arena.jumps ?? []), ...(w.arena.id === 'crush' ? ROWS : [])], pose = poseOf(c);
    this.t += dt;
    if (pose.settled) { setUpright(c, w.arena, w.cars); w.show?.helped(); return NO_INPUT; }
    if (this.edge && c.air === 0 && Math.abs(c.roll) > 0.45) return { ...NO_INPUT, throttle: 1 };
    if (pose.tipped && Math.abs(c.roll) > 0.35) return { ...NO_INPUT, throttle: 1, steer: this.rng.next() < this.skill ? -Math.sign(c.roll) : 0 };
    if (c.air > 0) return { ...NO_INPUT, throttle: c.pitch < -0.12 ? 1 : 0, brake: c.pitch > 0.35 ? 1 : 0 };
    if (this.back > 0) { this.back -= dt; return { ...NO_INPUT, brake: 1, steer: 0.6 }; }
    this.stuck = c.speed < 1 && w.countdown <= 0 ? this.stuck + dt : 0;
    if (this.stuck > 1) { this.back = 1.6; this.stuck = 0; this.at = -1; }
    if (this.at < 0 || this.t > 12) {
      // the nearest few, and one of those
      const near = js.map((j, i) => ({ i, d: Math.hypot(j.p.x - j.dir.x * 22 - c.pos.x, j.p.y - j.dir.y * 22 - c.pos.y) })).filter((q) => q.i !== this.at).sort((a, b) => a.d - b.d);
      this.at = near[this.rng.int(0, Math.min(3, near.length - 1))].i; this.lined = false; this.t = 0; this.want = this.edge ? 8 + this.rng.range(-0.5, 2) : 11 + this.skill * 6 + this.rng.range(-2, 3);
    }
    const j = js[this.at], ax = j.p.x - j.dir.x * (j.up + 16), ay = j.p.y - j.dir.y * (j.up + 16), along = (c.pos.x - j.p.x) * j.dir.x + (c.pos.y - j.p.y) * j.dir.y, facing = Math.cos(c.angle - Math.atan2(j.dir.y, j.dir.x));
    if (!this.lined && ((Math.hypot(ax - c.pos.x, ay - c.pos.y) < 9) || (along < -j.up - 6 && along > -30 && facing > 0.85))) this.lined = true;
    if (this.lined && along > 1) this.at = -1;
    const tx = this.lined ? j.p.x + j.dir.x * 4 : ax, ty = this.lined ? j.p.y + j.dir.y * 4 : ay, err = wrapAngle(Math.atan2(ty - c.pos.y, tx - c.pos.x) - c.angle), go = this.lined && Math.abs(err) < 0.35 ? this.want : Math.abs(err) > 0.9 ? 6 : 12;
    return { throttle: clamp((go - c.speed) * 0.6, 0, 1), brake: c.speed > go + 3 ? 0.6 : 0, steer: clamp(err * 2.2 - c.angVel * 0.25, -1, 1), handbrake: false };
  }
}

/** always at whichever is nearest and still standing, with a preference for what is ahead */
class Flattener implements Controller {
  private back = 0; private slow = 0; private at = -1; private since = 0;
  constructor(readonly carId: number, private rng: Rng, private skill: number) {}
  update(w: World, dt: number) {
    const c = w.car(this.carId)!, up = w.cars.filter((o) => o.scrap && !o.damage.squash?.flat), cost = (o: (typeof up)[0]) => Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y) * (1.6 - 0.6 * Math.cos(wrapAngle(Math.atan2(o.pos.y - c.pos.y, o.pos.x - c.pos.x) - c.angle)));
    this.since += dt;
    let to = up.find((o) => o.id === this.at);
    if (!to || this.since > 6) { to = [...up].sort((a, b) => cost(a) - cost(b))[this.since > 6 ? this.rng.int(0, Math.min(3, up.length - 1)) : 0]; this.at = to?.id ?? -1; this.since = 0; }
    if (!to) return NO_INPUT;
    if (this.back > 0) { this.back -= dt; return { ...NO_INPUT, brake: 1 }; }
    this.slow = c.speed < 0.6 && w.time > 1 ? this.slow + dt : 0;
    if (this.slow > 1.2) { this.back = 1.2; this.slow = 0; }
    const off = wrapAngle(Math.atan2(to.pos.y - c.pos.y, to.pos.x - c.pos.x) - c.angle), go = Math.abs(off) > 0.8 ? 3 : 6 + 8 * this.skill;
    return { ...NO_INPUT, throttle: clamp((go - c.speed) * 0.7, 0, 1), brake: c.speed > go + 2 ? 0.5 : 0, steer: clamp(off * 2.5, -1, 1) };
  }
}
/** straight on and flat out */
class Straight implements Controller {
  constructor(readonly carId: number) {}
  update(w: World) { const c = w.car(this.carId)!, s = w.arena.spawns[0]; return { ...NO_INPUT, throttle: 1, steer: clamp(wrapAngle(s.angle - c.angle) * 2 - (c.pos.y - s.p.y) * 0.05, -1, 1) }; }
}

/** whoever would know what to do there */
export function botFor(def: EventDef, c: Car, pers: Personality, seed: number): Controller {
  const drive = new AIDriver(c.id, seed, pers, def.aiFor?.(c.model) ?? def.ai);
  let real: Controller | null = null;
  return {
    carId: c.id,
    update(w, dt) {
      real ??= w.event instanceof Flatten ? new Flattener(c.id, new Rng(seed), pers.skill) : w.event instanceof Skim ? new Straight(c.id) : w.event instanceof Sprint ? new TruckRacer(c.id, seed, pers.skill, Math.sign(w.arena.spawns[0].p.y)) : w.event instanceof JumpTry ? new Jumper(c.id, seed, pers.skill) : w.show ? new ShowOff(c.id, seed, pers.skill) : def.id === 'tiptoe' ? new ShowOff(c.id, seed, pers.skill, true) : drive;
      return real.update(w, dt);
    },
  };
}
