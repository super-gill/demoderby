import { Car } from '../../sim/car';
import { ControlInput, NO_INPUT } from '../../sim/types';
import { Rng, Vec, clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { Controller } from '../controllers';
import { Personality } from './personality';

/** An event-specific brain. One instance can serve every car; per-car state lives on the driver. */
export interface AIProfile {
  id: string;
  drive(d: AIDriver, w: World, me: Car, dt: number): ControlInput;
}

/** does nothing hold it to the road, so that it goes where it is pushed and not where it is pointing? */
export const drifts = (c: Car) => !!c.model.fan && !!c.model.afloat;
/** what such a thing can count on being pulled round by, as a share of its weight: its own push, and it is not always all pointing the right way */
export const pulls = (c: Car) => (0.62 * c.handling.maxDriveForce) / (c.mass * 9.81);
/**
 * Keys for something that slides: to be moving at `want` towards `to`, whichever way it is moving now. It points its push at the
 * difference between the two, so in a bend that is well across the road, and once it is going the right way it is straight ahead.
 * `bend` is how sharply the way there curves, 1/m, + to the right, which has to be pushed for all the way round.
 */
export function glide(me: Car, to: Vec, want: number, bend = 0): ControlInput {
  const dx = to.x - me.pos.x, dy = to.y - me.pos.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, v = me.speed;
  // (the way it is going counts for more than how fast)
  const ex = ux * want - me.vel.x, ey = uy * want - me.vel.y, on = ex * ux + ey * uy, off = -ex * uy + ey * ux + v * v * bend * 0.45;
  // too fast is dealt with by the scoops, not by turning round
  const slow = on < -2, fore = slow ? 2.5 : Math.max(2.5, on), nose = Math.atan2(uy, ux) + clamp(Math.atan2(off * 1.5, fore), -1.35, 1.35);
  const err = wrapAngle(nose - me.angle), steer = clamp(err * 1.9 - me.angVel * 0.28, -1, 1), lined = Math.cos(err);
  const push = clamp(Math.hypot(off * 1.5, Math.max(0, on)) / 2.5, 0, 1);
  if (slow && Math.abs(off) < 5) return { throttle: 0, brake: clamp(-on / 5, 0.3, 1), steer, handbrake: on < -9 && Math.abs(off) < 2 };
  return { throttle: lined > 0.25 ? push : 0.35, brake: 0, steer, handbrake: false };
}

/** Wraps a personality and a profile into a Controller. Swap the profile to change event type. */
export class AIDriver implements Controller {
  rng: Rng;
  passive = false;
  /** scratch state for profiles (stuck timers, targets, lane choice) */
  mem: Record<string, number> = {};
  constructor(public carId: number, seed: number, public p: Personality, public profile: AIProfile) {
    this.rng = new Rng(seed);
  }
  update(w: World, dt: number): ControlInput {
    const me = w.car(this.carId);
    if (!me || me.wrecked || this.passive) return NO_INPUT;
    // held on the grid: don't count waiting for the start as being stuck
    if (w.countdown > 0) { this.mem.stuck = 0; this.mem.pinned = 0; }
    const keys = this.profile.drive(this, w, me, dt);
    // up on two wheels: steer the way it is falling to bring it back down
    if (!me.rig.over && Math.abs(me.roll) > 0.24 && me.speed > 4) return { ...keys, steer: -Math.sign(me.roll), throttle: Math.min(keys.throttle, 0.4), handbrake: false };
    return keys;
  }
  /** shared helper: count time spent not moving while trying to; returns true when it is time to back out */
  stuckCheck(me: Car, dt: number, limit = 1.4) {
    const f = me.forward;
    const vF = me.vel.x * f.x + me.vel.y * f.y;
    this.mem.stuck = Math.abs(vF) < 1 ? (this.mem.stuck ?? 0) + dt : 0;
    if (this.mem.stuck > limit) { this.mem.stuck = 0; return true; }
    return false;
  }
}
