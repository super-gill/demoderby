import type { Car } from './car';
import type { CarModel } from './model';
import type { Vec } from './vec';
import { clamp } from './vec';

const NX = 13, NY = 5;
/** how flat metal can go: the cabin nearly to the waistline, the body to a bit under half height */
const MIN_CABIN = 0.1, MIN_BODY = 0.42;

/**
 * How far a car has been flattened from above. Two grids over the car's footprint: how much of the
 * cabin height is left and how much of the body height is left. A big wheel rolls on the resulting
 * surface, and the renderer draws the car through the same grids, so what you see is what it drives on.
 */
export class Squash {
  cabin = new Array<number>(NX * NY).fill(1);
  body = new Array<number>(NX * NY).fill(1);
  /** set once the car has been reported as flattened */
  flat = false;

  constructor(public hl: number, public hw: number) {}

  private sample(g: number[], x: number, y: number) {
    const u = clamp((x / this.hl + 1) / 2, 0, 1) * (NX - 1), v = clamp((y / this.hw + 1) / 2, 0, 1) * (NY - 1);
    const i = Math.min(NX - 2, Math.floor(u)), j = Math.min(NY - 2, Math.floor(v)), fu = u - i, fv = v - j;
    const at = (a: number, b: number) => g[b * NX + a];
    return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
  }
  cabinAt(x: number, y: number) { return this.sample(this.cabin, x, y); }
  bodyAt(x: number, y: number) { return this.sample(this.body, x, y); }

  /** height of a point on the car once squashed; waist is the shoulder line where the cabin starts */
  warp(x: number, y: number, z: number, waist: number) {
    const b = this.bodyAt(x, y);
    return z <= waist ? z * b : waist * b + (z - waist) * this.cabinAt(x, y);
  }

  /** push the metal down around a point by up to `dc` of the cabin and `db` of the body; returns the average lost */
  press(x: number, y: number, dc: number, db: number) {
    let c = 0, b = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const gx = ((i / (NX - 1)) * 2 - 1) * this.hl, gy = ((j / (NY - 1)) * 2 - 1) * this.hw;
      const w = Math.min(1, 1.6 * Math.exp(-((gx - x) ** 2) / 0.8 - ((gy - y) ** 2) / 0.8));
      if (w < 0.04) continue;
      const k = j * NX + i;
      const c1 = Math.max(MIN_CABIN, this.cabin[k] - dc * w), b1 = Math.max(MIN_BODY, this.body[k] - db * w);
      c += this.cabin[k] - c1; b += this.body[k] - b1;
      this.cabin[k] = c1; this.body[k] = b1;
    }
    return { cabin: c / (NX * NY), body: b / (NX * NY) };
  }

  /** 0 = untouched, 1 = pancake */
  get amount() {
    let c = 0, b = 0;
    for (let k = 0; k < NX * NY; k++) { c += 1 - this.cabin[k]; b += 1 - this.body[k]; }
    return clamp((c / (1 - MIN_CABIN) * 0.55 + b / (1 - MIN_BODY) * 0.45) / (NX * NY), 0, 1);
  }
}

/** share of the body's height that rolls and knocks can never take, however thin its panels. Over tubes, all that is lost down to here is bodywork */
export const SHELL = 0.6;
/** how far bodywork stands clear of the tubes under it, and the least height a frame of them packs down to, m */
const CLEAR = 0.15, PACKED = 0.15;

/** height of the top of the frame inside a body of which `b` is left, before the ground it stands on */
export const frameTop = (m: CarModel, b: number) => Math.max(m.rideHeight + PACKED, (m.rideHeight + m.bodyHeight) * Math.min(1, b / SHELL));
/** 0 for bodywork as it was made, 1 once it lies on the tubes */
export const folded = (b: number) => clamp((1 - b) / (1 - SHELL), 0, 1);

/** Where a point of the outside is drawn once flattened, for its height. A shell folds down as a whole. Over tubes it is pressed down towards the floor of the vehicle, which stays where the frame holds it */
export function settled(c: Car, x: number, y: number, z: number) {
  const m = c.model, sq = c.damage.squash, waist = m.rideHeight + m.bodyHeight;
  if (!sq) return z;
  if (!c.damage.structure.tubes) return sq.warp(x, y, z, waist);
  const b = sq.bodyAt(x, y), top = frameTop(m, b) - CLEAR * folded(b);
  return z > waist ? top + (z - waist) * sq.cabinAt(x, y) : z > m.rideHeight ? m.rideHeight + ((z - m.rideHeight) * (top - m.rideHeight)) / m.bodyHeight : z;
}
/** the same for a joint of the frame underneath, which hardly gives until there is no bodywork left to fold */
export function jointAt(c: Car, x: number, y: number, z: number) {
  const m = c.model, sq = c.damage.squash, waist = m.rideHeight + m.bodyHeight;
  if (!sq || z <= m.rideHeight) return z;
  const b = sq.bodyAt(x, y), top = Math.max(m.rideHeight + PACKED, frameTop(m, b) - 0.07 * folded(b));
  return z > waist ? top + (z - waist) * sq.cabinAt(x, y) : m.rideHeight + ((z - m.rideHeight) * (top - m.rideHeight)) / m.bodyHeight;
}

const ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** share of the full cabin height at a local point: 0 off the glasshouse, sloping up the screens */
export function cabinShare(c: Car, x: number, y: number) {
  const m = c.model;
  const f = (m.cabinFront - x) / Math.max(0.15, m.cabinRear < m.cabinFront ? m.rakeFront : 1);
  const r = (x - m.cabinRear) / Math.max(0.15, m.rakeRear);
  const s = (m.width / 2 - m.cabinInset - Math.abs(y)) / 0.2;
  return ease(Math.min(f, r, s));
}

/** height of the top of a car at a local point, 0 outside its (dented) footprint */
export function carTop(c: Car, x: number, y: number) {
  const e = c.ext;
  const edge = Math.min(e.front - x, x + e.rear, e.right - y, y + e.left);
  if (edge <= 0) return 0;
  const m = c.model, sq = c.damage.squash;
  const waist = m.rideHeight + m.bodyHeight;
  const b = sq ? sq.bodyAt(x, y) : 1, k = sq ? sq.cabinAt(x, y) : 1;
  return c.z + waist * b * ease(0.35 + edge / 0.2) + m.cabinHeight * k * c.damage.stands * cabinShare(c, x, y);
}

/** how fast metal gives under a steady weight that is twice what it holds, m/s (a little over and it only creeps), and at most */
const GIVE = 3.5, QUICKEST = 10;
/** share of what a landing brings with it that goes into folding what it lands on. Springs, tyres and the ground take the rest */
const INTO = 0.18;
/** how far something pressed on with force `N` folds in `dt` where it holds `holds`: steadily under a weight, or by the work done stopping something that came down at `v` */
export const sinkOf = (N: number, v: number, holds: number, dt: number) =>
  N <= holds ? 0 : v > 1 ? Math.min(0.15, (N * dt * v * INTO) / (2 * holds)) : Math.min(QUICKEST, (N / holds - 1) ** 2 * GIVE) * dt;

/**
 * Something pressing on a car with force `N` at a point of its own for `dt` seconds, arriving at `v` m/s: fold the metal under
 * it. What it holds is a matter of how it is built (build.ts). The cab goes first, then the body, and both get harder as they
 * pack down. Returns how much was lost and where on it, or null if it held.
 */
export function crush(u: Car, l: Vec, N: number, dt: number, v = 0): { cabin: number; body: number; x: number; y: number } | null {
  const sq = u.damage.squash, st = u.damage.structure;
  const left = sq ? sq.cabinAt(l.x, l.y) : 1, inCab = cabinShare(u, l.x, l.y) > 0.08 && left > 0.16;
  // (walls on a flat chassis go down, the chassis does not)
  if (st.hollow && (!inCab || !u.damage.stands)) return null;
  const sink = sinkOf(N, v, inCab ? st.cabHolds * (1 + 1.2 * (1 - left)) : st.bodyHolds * (1 + 2.4 * (1 - (sq ? sq.bodyAt(l.x, l.y) : 1))), dt); // m
  if (!sink) return null;
  const lost = (u.damage.squash ??= new Squash(u.model.length / 2, u.model.width / 2)).press(l.x, l.y, inCab ? sink / u.model.cabinHeight : sink * 0.4, inCab ? 0 : sink / (u.model.rideHeight + u.model.bodyHeight));
  return lost.cabin + lost.body > 0 ? { ...lost, x: l.x, y: l.y } : null;
}
