import type { V3 } from './body';
import type { Arena } from './arena';
import type { Car } from './car';
import { landOf } from './land';

/** How a vehicle is standing, whichever physics it is on: what scoring, rivals and the screen need to know. */
export interface Pose {
  /** too far over to be driving */
  tipped: boolean;
  /** come to rest like that */
  settled: boolean;
  /** seconds spent over */
  overFor: number;
  /** 1 on its wheels, 0 on its side, -1 on its roof */
  upright: number;
  /** up on one axle: more than 0 the rear, less than 0 the front */
  stand: number;
  /** parts of it holding it up, and what each wheel carries, N */
  touching: number;
  load: number[];
  /** height of its own forward and right, and how fast it is turning nose-up and over to the left, rad/s */
  F: number; Y: number;
  pitching: number; rolling: number;
}

export function poseOf(c: Car): Pose {
  const r = c.rig, tb = c.mon?.tumble, flat = { F: Math.sin(c.pitch), Y: Math.sin(c.roll), pitching: c.pitchRate, rolling: c.rollRate };
  if (r) {
    const on = r.gear.load.map((n, i) => n + r.gear.pressed[i]);
    return { ...flat, tipped: r.tipped, settled: r.settled && r.tipped, overFor: r.overFor, upright: r.upright, stand: r.poise?.stand ?? 0, touching: on.filter((n) => n > 0).length + (r.scraping ? 1 : 0), load: on, F: r.body.F[2], Y: r.body.Y[2] };
  }
  if (tb) {
    const spin = (a: V3) => tb.w[0] * a[0] + tb.w[1] * a[1] + tb.w[2] * a[2];
    return { tipped: true, settled: tb.settled, overFor: c.mon!.overFor, upright: tb.upright, stand: tb.stand, touching: tb.touching, load: c.mon!.load, F: tb.F[2], Y: tb.Y[2], pitching: -spin(tb.Y), rolling: spin(tb.F) };
  }
  return { ...flat, tipped: false, settled: false, overFor: c.mon?.overFor ?? 0, upright: Math.cos(c.pitch) * Math.cos(c.roll), stand: c.mon?.stand ?? 0, touching: c.grounded ? 4 : 0, load: c.mon?.load ?? [1, 1, 1, 1] };
}

/** how high the foot of a truck's tyre is */
export const footOf = (c: Car, i: number) => (c.rig ? c.rig.gear.foot[i] : c.mon!.wz[i]);

/** off its wheels, or on its way over: its own heading and shape say little about it. */
export const rolling = (c: Car) => (c.truck ? poseOf(c).tipped : !!c.rig?.over);

/** put it back on its wheels where it lies */
export function setUpright(c: Car, arena: Arena, others: Car[]) {
  if (c.rig) c.rig.right(landOf(arena), others);
  else c.mon?.flip(c);
}
