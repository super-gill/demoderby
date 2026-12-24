import { SoftGround } from './dirt';
import type { Pool } from './pool';
import { Terrain } from './terrain';
import { Vec } from './vec';

/*
 * What a place is, as far as anything that touches it can tell. Part of the engine: places to drive belong to whoever is using it
 * (this game's are built in arena.ts, desert.ts, rattlesnake.ts and proving.ts).
 */

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** One straight stretch of wall. `n` is the way it looks, towards whoever can run into it */
export interface Barrier { a: Vec; b: Vec; n: Vec; height: number; /** the outside of the place: behind it is a bank and then a fence that nothing gets over */ outer?: boolean }
export interface Post { p: Vec; r: number; kind: 'tyres' | 'pillar' | 'rock' }
export const POST_HEIGHT = { tyres: 1.1, pillar: 2.2, rock: 40 };
/** a post as something a truck can come down on */
export const postTop = (q: Post): WallTop => ({ poly: ellipse(q.p.x, q.p.y, q.r, q.r, 12), height: POST_HEIGHT[q.kind], sheer: q.kind === 'rock' });
/**
 * A hump of dirt: a run-up face to the crest, an optional flat top, then a landing slope.
 * Sides are sheer unless `side` gives them a slope, and the run-up is straight unless `bend` curves it.
 */
export interface Jump {
  /** middle of the crest, and the way it points */
  p: Vec; dir: Vec;
  width: number; up: number; down: number; height: number;
  /** length of level ground on top, m */
  flat?: number;
  /** steepness of the sides, rise over run */
  side?: number;
  /** 1 = straight run-up, more = it curves upwards and throws the nose up harder */
  bend?: number;
  /** what the crowd calls it */
  name?: string;
}

const profiles = new WeakMap<Jump, [number, number][]>();
/** the hump seen from the side: [distance along, height] from foot to foot */
export function profileOf(j: Jump): [number, number][] {
  let out = profiles.get(j);
  if (out) return out;
  out = [];
  const bend = j.bend ?? 1, n = bend === 1 ? 1 : 7;
  for (let i = 0; i <= n; i++) out.push([-j.up * (1 - i / n), j.height * Math.pow(i / n, bend)]);
  if (j.flat) out.push([j.flat, j.height]);
  out.push([(j.flat ?? 0) + j.down, 0]);
  profiles.set(j, out);
  return out;
}

/** Height of one hump at a point. */
export function humpAt(j: Jump, p: Vec): number {
  const dx = p.x - j.p.x, dy = p.y - j.p.y;
  const s = dx * j.dir.x + dy * j.dir.y, over = Math.abs(-dx * j.dir.y + dy * j.dir.x) - j.width / 2;
  const flat = j.flat ?? 0;
  if (s <= -j.up || s >= flat + j.down || over > (j.side ? j.height / j.side : 0)) return 0;
  let h = j.height;
  if (s > flat) h *= 1 - (s - flat) / j.down;
  else if (s < 0) {
    const pr = profileOf(j), n = pr.length - (flat ? 3 : 2);
    const u = (1 + s / j.up) * n, i = Math.min(n - 1, Math.floor(u));
    h = pr[i][1] + (pr[i + 1][1] - pr[i][1]) * (u - i);
  }
  return over > 0 ? Math.max(0, h - over * j.side!) : h;
}

/** Height of the ground at a point: rolling terrain if the arena has it, else level, with any jumps on top. From below a sheer side it is the floor beside it. */
export function groundAt(a: Ground, p: Vec, z = Infinity): number {
  let h = a.terrain ? a.terrain.at(p.x, p.y) : 0;
  for (const j of a.jumps ?? []) {
    const g = humpAt(j, p);
    if (g > h && (j.side || z >= g - 0.7)) h = g;
  }
  return h;
}

/** A wall seen as something solid with a top, for a truck to land on. */
export interface WallTop {
  poly: Vec[];
  height: number;
  /** fences: the bank behind the wall runs this far back, level with its top, to a catch fence nothing gets over. Islands are solid all over instead */
  bank?: number;
  /** too tall for anything to get on top of */
  sheer?: boolean;
}
/** how far below the top of a wall something can be and still come down on it rather than run into its side, m */
export const WALL_STEP = 0.3;
/** depth of the bank behind an arena wall, m */
export const BANK = 5;

/** where a point is over a wall: how far in from its face, and the way back out. Null if it is not over it */
export function overTop(w: WallTop, p: Vec): { d: number; n: Vec } | null {
  if (pointInPoly(p, w.poly) === !!w.bank) return null;
  let best = Infinity, n: Vec = { x: 1, y: 0 };
  for (let i = 0; i < w.poly.length; i++) {
    const a = w.poly[i], b = w.poly[(i + 1) % w.poly.length], ex = b.x - a.x, ey = b.y - a.y;
    const u = clamp01(((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1)), dx = a.x + ex * u - p.x, dy = a.y + ey * u - p.y, d = Math.hypot(dx, dy);
    if (d < best) { best = d; if (d > 1e-6) n = { x: dx / d, y: dy / d }; }
  }
  return { d: best, n };
}

/** Everything about a place that a vehicle can feel. Only the grip has to be given: the rest is level ground with nothing on it */
export interface Ground {
  /** grip of the bare ground, 1 being good dry tarmac */
  surfaceGrip: number;
  /** walls, all the way round something or on their own (`fence` makes a ring of them) */
  walls: Barrier[];
  posts: Post[];
  jumps?: Jump[];
  /** rolling ground, never below 0 and level at 0 along the walls, or level ground that tyres can rut */
  terrain?: Terrain;
  /** water and mud lying in hollows */
  pools?: Pool[];
}

/** Build closed wall loop. If `facingIn`, normals point into the polygon (outer fence); else outward (island). */
export function fence(pts: Vec[], facingIn: boolean, height: number): Barrier[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  const ccw = area > 0;
  const walls: Barrier[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    // left normal for ccw polygon points inside
    let n = { x: -dy / l, y: dx / l };
    if (!ccw) n = { x: -n.x, y: -n.y };
    if (!facingIn) n = { x: -n.x, y: -n.y };
    walls.push({ a, b, n, height, outer: facingIn });
  }
  return walls;
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, n: number): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry });
  }
  return pts;
}

export function roundedRect(w: number, h: number, r: number, seg = 4): Vec[] {
  const pts: Vec[] = [];
  const cs = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]];
  for (const [cx, cy, q] of cs) {
    for (let i = 0; i <= seg; i++) {
      const t = (q * Math.PI) / 2 + (i / seg) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r });
    }
  }
  return pts;
}

export function pointInPoly(p: Vec, poly: Vec[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function boundsOf(pts: Vec[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  return { minX, minY, maxX, maxY };
}

/** Soft dirt, `soft` for how readily it ruts. `clear` is how far in from the hard edges a point is, m: it firms up over the last of that, and towards the foot of any ramp, so nothing is undermined */
export function softDirt(b: ReturnType<typeof boundsOf>, jumps: Jump[], soft: number, clear: (x: number, y: number) => number, cell = 0.2): SoftGround {
  return new SoftGround(b.minX, b.minY, Math.ceil((b.maxX - b.minX) / cell) + 1, Math.ceil((b.maxY - b.minY) / cell) + 1, cell, (x, y) => {
    let c = Math.min(1, clear(x, y));
    if (c <= 0) return 0;
    for (const j of jumps) {
      const s = (x - j.p.x) * j.dir.x + (y - j.p.y) * j.dir.y, q = Math.abs((y - j.p.y) * j.dir.x - (x - j.p.x) * j.dir.y) - j.width / 2, end = (j.flat ?? 0) + j.down;
      // how wide its sloping sides are here
      const wing = j.side ? humpAt(j, { x: j.p.x + j.dir.x * s, y: j.p.y + j.dir.y * s }) / j.side : 0;
      c = Math.min(c, Math.hypot(Math.max(0, -j.up - s, s - end), Math.max(0, q - wing)) - 0.2);
    }
    return soft * Math.max(0, c);
  });
}
/** soft dirt over ground with a shape of its own, on a grid that fits inside that one's, clear of the ramps */
export function softOver(base: Terrain, jumps: Jump[], soft: number, clear: (x: number, y: number) => number): Terrain {
  if (!soft) return base;
  const { x0, y0, nx, ny, cell } = base, fine = 2;
  const foot = (j: Jump, x: number, y: number) => { const s = (x - j.p.x) * j.dir.x + (y - j.p.y) * j.dir.y, q = Math.abs((y - j.p.y) * j.dir.x - (x - j.p.x) * j.dir.y) - j.width / 2, end = (j.flat ?? 0) + j.down; return Math.hypot(Math.max(0, -j.up - s, s - end), Math.max(0, q - (j.side ? j.height / j.side : 0))) - 0.2; };
  return new SoftGround(x0, y0, (nx - 1) * fine + 1, (ny - 1) * fine + 1, cell / fine, (x, y) => soft * Math.max(0, jumps.reduce((c, j) => Math.min(c, foot(j, x, y)), Math.min(1, clear(x, y)))), base);
}
/** how far off the course the sand is at its softest, m, and how soft the course itself is beside that, being driven on all the time */
const VERGE = 3, PACKED = 0.5;
/** Soft sand laid over ground with a shape of its own, on a grid that fits inside that one's so that both have the same corners. `clear`: how far in from anything hard, m */
export function softSand(base: Terrain, line: Vec[], width: number, soft: number, clear: (x: number, y: number) => number): Terrain {
  if (!soft) return base;
  const { x0, y0, nx, ny, cell } = base, fine = 4, far = width / 2 + VERGE;
  // how far each point is from the middle of the course, no more than `far`
  const off = new Terrain(x0, y0, nx, ny, cell, () => far);
  for (const p of line) {
    for (let j = Math.max(0, Math.ceil((p.y - far - y0) / cell)); j <= Math.min(ny - 1, (p.y + far - y0) / cell); j++)
      for (let i = Math.max(0, Math.ceil((p.x - far - x0) / cell)); i <= Math.min(nx - 1, (p.x + far - x0) / cell); i++) off.h[j * nx + i] = Math.min(off.h[j * nx + i], Math.hypot(x0 + i * cell - p.x, y0 + j * cell - p.y));
  }
  return new SoftGround(x0, y0, (nx - 1) * fine + 1, (ny - 1) * fine + 1, cell / fine, (x, y) => soft * Math.max(0, Math.min(1, clear(x, y), PACKED + (1 - PACKED) * Math.max(0, (off.at(x, y) - width / 2) / VERGE))), base);
}
/** a floor that is soft from wall to wall, round any solid islands and posts. None if `soft` is 0: packed hard */
export function softFloor(floor: Vec[], jumps: Jump[], soft: number, islands: Vec[][] = [], posts: Post[] = []): SoftGround | undefined {
  if (!soft) return undefined;
  const edges = [floor, ...islands].flatMap((poly) => poly.map((p, i) => { const q = poly[(i + 1) % poly.length], l = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { p, x: (q.x - p.x) / l, y: (q.y - p.y) / l, l }; }));
  return softDirt(boundsOf(floor), jumps, soft, (x, y) => {
    if (!pointInPoly({ x, y }, floor) || islands.some((q) => pointInPoly({ x, y }, q))) return 0;
    let clear = 1;
    for (const e of edges) { const u = Math.max(0, Math.min(e.l, (x - e.p.x) * e.x + (y - e.p.y) * e.y)); clear = Math.min(clear, Math.hypot(e.p.x + e.x * u - x, e.p.y + e.y * u - y) - 0.2); }
    for (const q of posts) clear = Math.min(clear, Math.hypot(q.p.x - x, q.p.y - y) - q.r - 0.2);
    return clear;
  });
}
