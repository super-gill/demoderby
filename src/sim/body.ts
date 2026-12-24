import { hyp3 } from './vec';
/** Vectors in three dimensions: x and y along the ground, z up. */
export type V3 = [number, number, number];
export const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit3 = (a: V3): V3 => { const l = hyp3(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const UP: V3 = [0, 0, 1];

/**
 * One rigid body, whichever way up it is. Knows nothing about cars, wheels or the ground.
 * Everything that happens to it is an impulse at a point.
 */
export class Body {
  /** centre of mass */
  p: V3 = [0, 0, 0];
  v: V3 = [0, 0, 0];
  /** spin, world space, rad/s */
  w: V3 = [0, 0, 0];
  /** its own forward, right and up, in world space */
  F: V3 = [1, 0, 0];
  Y: V3 = [0, 1, 0];
  Z: V3 = [0, 0, 1];
  invMass = 1;
  /** one over the inertia about forward (roll), right (pitch) and up (yaw) */
  invI: V3 = [1, 1, 1];

  /** heading, nose-up pitch and roll (right side up), rad */
  aim(angle: number, pitch: number, roll: number) {
    const c = Math.cos(angle), s = Math.sin(angle), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    this.F = [c * cp, s * cp, sp];
    this.Y = [-s * cr - c * sp * sr, c * cr - s * sp * sr, cp * sr];
    this.Z = cross3(this.F, this.Y);
  }

  /** a direction or offset in its own frame, in world space */
  out(x: number, y: number, z: number): V3 {
    const { F, Y, Z } = this;
    return [F[0] * x + Y[0] * y + Z[0] * z, F[1] * x + Y[1] * y + Z[1] * z, F[2] * x + Y[2] * y + Z[2] * z];
  }
  /** and back again */
  into(r: V3): V3 { return [dot3(r, this.F), dot3(r, this.Y), dot3(r, this.Z)]; }

  /** how fast the part of it at offset `r` is moving */
  at(r: V3): V3 {
    const w = this.w, v = this.v;
    return [v[0] + w[1] * r[2] - w[2] * r[1], v[1] + w[2] * r[0] - w[0] * r[2], v[2] + w[0] * r[1] - w[1] * r[0]];
  }

  /** change of spin from a twisting impulse */
  private spun(q: V3): V3 {
    const { F, Y, Z, invI } = this, a = dot3(q, F) * invI[0], b = dot3(q, Y) * invI[1], c = dot3(q, Z) * invI[2];
    return [F[0] * a + Y[0] * b + Z[0] * c, F[1] * a + Y[1] * b + Z[1] * c, F[2] * a + Y[2] * b + Z[2] * c];
  }
  twist(q: V3) { const d = this.spun(q); this.w[0] += d[0]; this.w[1] += d[1]; this.w[2] += d[2]; }

  /** hit it with impulse `j` (N s) at offset `r` */
  push(j: V3, r: V3) {
    for (let k = 0; k < 3; k++) this.v[k] += j[k] * this.invMass;
    this.twist(cross3(r, j));
  }

  /** speed gained at offset `r` along `n` for each N s along `n` there */
  give(r: V3, n: V3) { return this.invMass + dot3(cross3(this.spun(cross3(r, n)), r), n); }

  /** the whole change of speed at offset `r` for one N s along `n` there, not just the part along `n` */
  moves(r: V3, n: V3): V3 { const q = cross3(this.spun(cross3(r, n)), r); return [q[0] + n[0] * this.invMass, q[1] + n[1] * this.invMass, q[2] + n[2] * this.invMass]; }
  /** spin gained about `n` for each N m s about it */
  turns(n: V3) { return dot3(this.spun(n), n); }

  move(dt: number) {
    const { p, v, invI } = this;
    for (let k = 0; k < 3; k++) p[k] += v[k] * dt;
    // spinning something long and thin makes it wobble; worked out in its own frame, where the inertias are fixed
    const a = this.into(this.w), I = invI.map((q) => 1 / q);
    const g = cross3(a, [a[0] * I[0], a[1] * I[1], a[2] * I[2]]);
    const held = a[0] * a[0] * I[0] + a[1] * a[1] * I[1] + a[2] * a[2] * I[2];
    for (let k = 0; k < 3; k++) a[k] -= g[k] * invI[k] * dt;
    // it swaps spin from one axis to another, it never makes any
    const same = Math.sqrt(held / (a[0] * a[0] * I[0] + a[1] * a[1] * I[1] + a[2] * a[2] * I[2] || 1));
    for (let k = 0; k < 3; k++) a[k] = Math.max(-12, Math.min(12, a[k] * same));
    this.w = this.out(a[0], a[1], a[2]);
    const w = this.w, l = hyp3(w[0], w[1], w[2]), t = l * dt;
    if (t < 1e-12) return;
    const u: V3 = [w[0] / l, w[1] / l, w[2] / l], c = Math.cos(t), s = Math.sin(t);
    const turn = (q: V3): V3 => { const x = cross3(u, q), d = dot3(u, q) * (1 - c); return [q[0] * c + x[0] * s + u[0] * d, q[1] * c + x[1] * s + u[1] * d, q[2] * c + x[2] * s + u[2] * d]; };
    const F = unit3(turn(this.F)), Y = turn(this.Y), d = dot3(F, Y);
    this.F = F; this.Y = unit3([Y[0] - F[0] * d, Y[1] - F[1] * d, Y[2] - F[2] * d]); this.Z = cross3(this.F, this.Y);
  }
}
