export interface Vec { x: number; y: number }

export const v = (x = 0, y = 0): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec, s: number): Vec => ({ x: a.x * s, y: a.y * s });
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;
export const cross = (a: Vec, b: Vec) => a.x * b.y - a.y * b.x;
/**
 * `Math.hypot` of two or three numbers, worked out the same way as the browser does it, to the last bit, but without the cost of calling
 * it. The physics asks tens of thousands of times a step
 */
export const hyp2 = (x: number, y: number) => {
  const a = Math.abs(x), b = Math.abs(y), m = a > b ? a : b;
  return m ? Math.sqrt((a / m) * (a / m) + (b / m) * (b / m)) * m : 0;
};
export const hyp3 = (x: number, y: number, z: number) => {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), n = a > b ? a : b, m = c > n ? c : n;
  if (!m) return 0;
  const p = (a / m) * (a / m), q = (b / m) * (b / m), sum = p + q;
  // (it carries the rounding of each sum over to the next)
  return Math.sqrt(sum + ((c / m) * (c / m) - (sum - p - q))) * m;
};
export const len = (a: Vec) => Math.hypot(a.x, a.y);
export const norm = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y) || 1;
  return { x: a.x / l, y: a.y / l };
};
export const perp = (a: Vec): Vec => ({ x: -a.y, y: a.x });
export const rot = (a: Vec, ang: number): Vec => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
};
export const fromAngle = (ang: number): Vec => ({ x: Math.cos(ang), y: Math.sin(ang) });
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Deterministic seeded RNG (mulberry32) so a match can be replayed or synced over a network later. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b + 1)); }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
}
