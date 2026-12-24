import type { Ground } from './ground';
import type { Car } from './car';
import { landOf } from './land';

/** How a vehicle is standing: what scoring, rivals and the screen need to know. */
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
  const r = c.rig, load = r.gear.load.map((n, i) => n + r.gear.pressed[i]);
  return {
    tipped: r.tipped, settled: r.settled && r.tipped, overFor: r.overFor, upright: r.upright, stand: r.poise?.stand ?? 0, load,
    touching: load.filter((n) => n > 0).length + (r.scraping ? 1 : 0), F: r.body.F[2], Y: r.body.Y[2], pitching: c.pitchRate, rolling: c.rollRate,
  };
}

/** how high the foot of a tyre is */
export const footOf = (c: Car, i: number) => c.rig.gear.foot[i];

/** off its wheels, or on its way over: its own heading and shape say little about it. */
export const rolling = (c: Car) => (c.truck ? c.rig.tipped : c.rig.over);

/** put it back on its wheels where it lies */
export const setUpright = (c: Car, arena: Ground, others: Car[]) => c.rig.right(landOf(arena), others);
