import { SPRINT } from '../../sim/arena';
import type { Sprint } from '../../sim/events';
import { poseOf } from '../../sim/pose';
import { ControlInput, NO_INPUT } from '../../sim/types';
import { Rng, clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { Controller } from '../controllers';

/** Drives a monster truck down its lane, round the tyres and home. `skill` 0..1 sets how brave it is over the jumps. */
export class TruckRacer implements Controller {
  private rng: Rng;
  private react: number;
  private wobble = 0;
  private stuck = 0;
  private back = 0;
  constructor(public carId: number, seed: number, private skill: number, private side: number) {
    this.rng = new Rng(seed);
    this.react = this.rng.range(0.1, 0.3) + (1 - skill) * 0.5;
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
    if (homeward && x < postX - 1) { tx = x - 14; ty = backY; }
    else if (x < postX - 9 && !homeward) { tx = Math.min(x + 14, postX + 2); ty = outY; }
    else {
      const a = Math.atan2(y - postY, x - postX) + 0.75, r = 8.5;
      tx = postX + Math.cos(a) * r; ty = postY + Math.sin(a) * r;
    }
    ty = side * (ty + this.wobble);
    const err = wrapAngle(Math.atan2(ty - c.pos.y, tx - x) - c.angle);
    // how fast it dares: slow for the turn, and over each hump no faster than it can land
    let want = 13 + this.skill * 9;
    const toTurn = homeward ? Infinity : postX - 6 - x;
    if (x > postX - 9 && !(homeward && x < postX - 1 && Math.abs(err) < 0.5)) want = 6.5 + this.skill * 2;
    else if (toTurn < 60) want = Math.min(want, Math.sqrt((7 + this.skill * 2) ** 2 + 2 * (3.5 + this.skill * 1.5) * Math.max(0, toTurn - 2)));
    if (c.air > 0) return { throttle: c.pitch < -0.12 ? 1 : 0, brake: c.pitch > 0.35 ? 1 : 0, steer: 0, handbrake: false };
    if (this.back > 0) { this.back -= Math.abs(err) < 0.6 ? dt * 4 : dt; return { throttle: 0, brake: 1, steer: -Math.sign(err), handbrake: false }; }
    this.stuck = c.speed < 1 && !poseOf(c).tipped ? this.stuck + dt : 0;
    if (this.stuck > 0.9) { this.back = 2.4; this.stuck = 0; }
    const over = c.speed - want;
    return { throttle: over < 0 ? 1 : 0, brake: over > 1.5 ? 1 : 0, steer: clamp(err * 2.2 - c.angVel * 0.25, -1, 1), handbrake: false };
  }
}
