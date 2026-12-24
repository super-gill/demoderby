import { SPRINT } from '../../sim/arena';
import type { Sprint } from '../../sim/events';
import { poseOf } from '../../sim/pose';
import { ControlInput, NO_INPUT } from '../../sim/types';
import { Rng, clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { Controller } from '../controllers';
import { drifts, glide } from './driver';

/** the speeds a good driver reaches things at, m/s: a row of cars, small humps, big ones. Any faster and it lands on its side, any slower and it bogs down */
const PACE = { cars: 11, hump: 13, ramp: 13 }, SMALL = 1;
/** braking it plans on, m/s2 */
const EASE = 5;
/** the way round a row of cars, for anything that cannot drive over one: how far to the open side, how far ahead it pulls out and how far past it cuts back in, m */
const ROUND = { out: 7.5, from: 20, past: 5 };

/**
 * Drives anything down its lane, round the tyres and home. It eases off for whatever is in its way.
 * `skill` 0..1 sets how quick it is overall, and how often it misjudges that.
 */
export class TruckRacer implements Controller {
  private rng: Rng;
  private react: number;
  private wobble = 0;
  private stuck = 0;
  private back = 0;
  /** what it is coming up to, and how far out it is about the speed for it */
  private next = NaN;
  private judge = 1;
  constructor(public carId: number, seed: number, private skill: number, private side: number) {
    this.rng = new Rng(seed);
    this.react = this.rng.range(0.1, 0.3) + (1 - skill) * 0.5;
  }

  /** the fastest it should be going now, to reach what is ahead at a speed that suits it */
  private ease(w: World, x: number, y: number, way: number) {
    let want = Infinity, near = Infinity, id = NaN;
    const reach = (at: number, pace: number, to: number, past: number) => {
      const d = (at - x) * way;
      if (d < -past) return;
      if (d < near) { near = d; id = at; }
      want = Math.min(want, Math.sqrt((pace * this.judge) ** 2 + 2 * EASE * Math.max(0, d - to)));
    };
    for (const o of w.cars) if (o.scrap && Math.abs(o.pos.y - y) < 5) reach(o.pos.x, PACE.cars, 5, 4);
    for (const j of w.arena.jumps ?? []) if (Math.abs(j.p.y - y) < 5) reach(j.p.x, j.height < SMALL ? PACE.hump : PACE.ramp, 1, 1 + (j.flat ?? 0));
    // a fresh guess for each group of things, not for every car in a row
    if (Math.abs(id - this.next) > 8 || Number.isNaN(this.next)) {
      const slack = 1 - this.skill, tooFast = this.rng.next() < 0.25 * slack ** 2;
      this.judge = tooFast ? 1 + this.rng.range(0.2, 0.5) : 1 - slack * this.rng.range(0, 0.35);
    }
    this.next = id;
    return want;
  }

  /** is there something ahead in the lane at `lane` that this is better off driving round? */
  private avoid(w: World, x: number, lane: number, way: number) {
    const m = w.car(this.carId)!.model.monster;
    if (m && !m.light) return false;
    const near = (p: { x: number; y: number }) => { const d = (p.x - x) * way; return Math.abs(p.y * this.side - lane) < 5 && d > -ROUND.past && d < ROUND.from; };
    return w.cars.some((o) => o.scrap && near(o.pos)) || !!w.arena.jumps?.some((j) => j.height < SMALL && near(j.p));
  }

  update(w: World, dt: number): ControlInput {
    const c = w.car(this.carId), race = w.event as Sprint | null;
    if (!c || c.wrecked || !race || w.countdown > 0 || w.time < this.react) return NO_INPUT;
    const side = this.side, x = c.pos.x, y = c.pos.y * side;
    const { outY, backY, postX, postY } = SPRINT;
    const homeward = race.turned.has(c.id);
    if (race.times.has(c.id)) return { ...NO_INPUT, brake: c.speed > 1 ? 1 : 0 };
    this.wobble += (this.rng.range(-1, 1) * 1.2 * (1 - this.skill) - this.wobble) * dt;
    // where to aim: down the lane, then round the outside of the tyres
    let tx: number, ty: number;
    if (homeward && x < postX - 1) { tx = x - 14; ty = backY - (this.avoid(w, x, backY, -1) ? ROUND.out : 0); }
    else if (x < postX - 9 && !homeward) { tx = Math.min(x + 14, postX + 2); ty = outY + (this.avoid(w, x, outY, 1) ? ROUND.out : 0); }
    else {
      const a = Math.atan2(y - postY, x - postX) + 0.75, r = 8.5;
      tx = postX + Math.cos(a) * r; ty = postY + Math.sin(a) * r;
    }
    ty = side * (ty + this.wobble);
    const err = wrapAngle(Math.atan2(ty - c.pos.y, tx - x) - c.angle);
    // how fast it dares: slow for the turn, and over each hump no faster than it can land
    let want = (13 + this.skill * 9) * Math.max(1, this.judge);
    const toTurn = homeward ? Infinity : postX - 6 - x;
    if (x > postX - 9 && !(homeward && x < postX - 1 && Math.abs(err) < 0.5)) want = 6.5 + this.skill * 2;
    else if (toTurn < 60) want = Math.min(want, Math.sqrt((7 + this.skill * 2) ** 2 + 2 * (3.5 + this.skill * 1.5) * Math.max(0, toTurn - 2)));
    if (x < postX - 6) want = Math.min(want, this.ease(w, x, c.pos.y, homeward ? -1 : 1));
    if (drifts(c) && !this.back) return glide(c, { x: tx, y: ty }, want);
    if (c.air > 0) return { throttle: c.pitch < -0.12 ? 1 : 0, brake: c.pitch > 0.35 ? 1 : 0, steer: 0, handbrake: false };
    // on its front wheels with the back in the air: braking now digs the nose in, or puts it on its roof. The power brings the back down
    const { load } = c.rig.gear;
    if (c.pitch < -0.1 && c.speed > 3 && load[2] + load[3] <= 0 && !poseOf(c).tipped) return { throttle: c.pitch < -0.2 ? 1 : 0, brake: 0, steer: clamp(err, -0.3, 0.3), handbrake: false };
    if (this.back > 0) { this.back -= Math.abs(err) < 0.6 ? dt * 4 : dt; return { throttle: 0, brake: 1, steer: -Math.sign(err), handbrake: false }; }
    this.stuck = c.speed < 1 && !poseOf(c).tipped ? this.stuck + dt : 0;
    if (this.stuck > 0.9) { this.back = 2.4; this.stuck = 0; }
    const over = c.speed - want;
    return { throttle: clamp(0.1 - over * 0.6, 0, 1), brake: over > 1.5 ? clamp(over / 5, 0.2, 1) : 0, steer: clamp(err * 2.2 - c.angVel * 0.25, -1, 1), handbrake: false };
  }
}
