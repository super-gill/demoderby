import { Car } from '../../sim/car';
import { ControlInput, NO_INPUT } from '../../sim/types';
import { Rng } from '../../sim/vec';
import { World } from '../../sim/world';
import { Controller } from '../controllers';
import { Personality } from './personality';

/** An event-specific brain. One instance can serve every car; per-car state lives on the driver. */
export interface AIProfile {
  id: string;
  drive(d: AIDriver, w: World, me: Car, dt: number): ControlInput;
}

/** what a local crowd is like. There is room above it for better leagues, and below it for a gentler start */
export const LEVEL = 0.7;

/** Wraps a personality and a profile into a Controller. Swap the profile to change event type. */
export class AIDriver implements Controller {
  rng: Rng;
  passive = false;
  /** how good the field is, 0 to 1. What an event does not say is LEVEL */
  level = LEVEL;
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
