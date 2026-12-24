import type { CarClass } from './data';
import { SoftGround } from './dirt';
import type { Pool } from './pool';
import type { RoomPlan } from './room';
import { Terrain } from './terrain';
import { Vec } from './vec';

export interface Wall { a: Vec; b: Vec; n: Vec; /** visual */ height: number; color: string; kind: 'barrier' | 'tyres'; /** perimeter fence (grandstands may go behind it) */ outer?: boolean }
export interface Post { p: Vec; r: number; kind: 'tyres' | 'pillar' | 'rock' }
export const POST_HEIGHT = { tyres: 1.1, pillar: 2.2, rock: 40 };
/** a post as something a truck can come down on */
export const postTop = (q: Post): WallTop => ({ poly: ellipse(q.p.x, q.p.y, q.r, q.r, 12), height: POST_HEIGHT[q.kind], sheer: q.kind === 'rock' });
export interface Spawn { p: Vec; angle: number }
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
export function groundAt(a: Arena, p: Vec, z = Infinity): number {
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

/** Height of the wall top under a point, 0 if there is none or `z` is too far below it to be on it. */
export function wallTopAt(a: Arena, p: Vec, z = Infinity): number {
  let h = 0;
  for (const w of a.tops ?? []) if (!w.sheer && w.height > h && z > w.height - WALL_STEP && pointInPoly(p, w.poly) !== !!w.bank) h = w.height;
  return h;
}

export interface Arena {
  id: string;
  name: string;
  walls: Wall[];
  /** set where monster trucks run: walls they can land on. Without it, and for ordinary cars, a wall has no top */
  tops?: WallTop[];
  posts: Post[];
  spawns: Spawn[];
  floor: Vec[]; // drivable polygon for the floor texture
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  surfaceGrip: number;
  /** cars left out to be driven over; `kind` asks for a particular body */
  parked?: (Spawn & { kind?: CarClass })[];
  floorColor: string;
  /** race tracks: closed centre line (sampled every ~2 m) and drivable width */
  centerline?: Vec[];
  trackWidth?: number;
  /** centre-line index pairs where the track crosses itself */
  crossings?: { a: number; b: number; p: Vec }[];
  jumps?: Jump[];
  /** rolling ground, never below 0 and level at 0 along the walls, or level ground that tyres can rut */
  terrain?: Terrain;
  /** water and mud lying in hollows */
  pools?: Pool[];
  /** open desert: sand, scrub and cliffs all round in place of stands and fences */
  desert?: boolean;
  /** the same, somewhere cold and wet: peat, heather and grey rock */
  moor?: boolean;
  /** a course that has to be followed: cutting across to another part of it does not count, progress waits where it was left */
  course?: boolean;
  /** named stretches of the course, in order, each from a centre-line index to the start of the next */
  sections?: { name: string; from: number }[];
  /** course marker flags, there to be seen and not hit */
  flags?: Vec[];
  /** marked circles of open dirt for donuts */
  pads?: { p: Vec; r: number }[];
  /** chequered lines painted on the floor */
  lines?: { a: Vec; b: Vec }[];
  /** rows of seating */
  tiers?: number;
  /** centre-line index ranges laid with tarmac (the rest is dirt) */
  tarmac?: [number, number][];
  /** grip for a car at a centre-line index, if the surface varies */
  gripAt?(idx: number): number;
  /** indoors: a garage to walk round, drawn from its plan */
  room?: RoomPlan;
  /** cups on the shelf in it */
  cups?: number;
  /** true if a point is inside the drivable area (used by AI) */
  inside(p: Vec, margin: number): boolean;
}

/** Build closed wall loop. If `facingIn`, normals point into the polygon (outer fence); else outward (island). */
export function loop(pts: Vec[], facingIn: boolean, height: number, colors: string[], kind: Wall['kind'] = 'barrier'): Wall[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  const ccw = area > 0;
  const walls: Wall[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    // left normal for ccw polygon points inside
    let n = { x: -dy / l, y: dx / l };
    if (!ccw) n = { x: -n.x, y: -n.y };
    if (!facingIn) n = { x: -n.x, y: -n.y };
    walls.push({ a, b, n, height, color: colors[i % colors.length], kind, outer: facingIn });
  }
  return walls;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, n: number): Vec[] {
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
function softDirt(b: Arena['bounds'], jumps: Jump[], soft: number, clear: (x: number, y: number) => number, cell = 0.2): SoftGround {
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

const BARRIER = ['#cfc8b8', '#b8342a'];

/** Driving sandbox: big yard, concrete island, tyre stacks to practise on, a ramp and a crest along the fences. */
export function testYard(soft = 0): Arena {
  const outer = roundedRect(110, 80, 14, 5);
  const island = [{ x: -8, y: -5 }, { x: 8, y: -5 }, { x: 8, y: 5 }, { x: -8, y: 5 }];
  const walls = [...loop(outer, true, 1.1, BARRIER), ...loop(island, false, 0.9, ['#9a958a'])];
  const posts: Post[] = [];
  // slalom line of tyre stacks
  for (let i = 0; i < 6; i++) posts.push({ p: { x: -35 + i * 12, y: -26 }, r: 0.9, kind: 'tyres' });
  posts.push({ p: { x: 30, y: 22 }, r: 1.2, kind: 'pillar' });
  posts.push({ p: { x: -30, y: 22 }, r: 1.2, kind: 'pillar' });
  // along the top fence: a ramp for one side of the car only, which rolls it, and a crest for all four wheels
  const jumps: Jump[] = [
    { name: 'ROLL RAMP', p: { x: 4, y: 32 }, dir: { x: 1, y: 0 }, width: 2.2, up: 7, down: 0.5, height: 1.4 },
    { name: 'CREST', p: { x: 0, y: -34 }, dir: { x: -1, y: 0 }, width: 7, up: 9, down: 9, height: 1.1, side: 1 },
  ];
  const spawns: Spawn[] = [
    { p: { x: -40, y: 10 }, angle: 0 },
    { p: { x: 20, y: 12 }, angle: Math.PI },
    { p: { x: 25, y: 16 }, angle: Math.PI * 0.9 },
    { p: { x: 12, y: -14 }, angle: 0.4 },
    { p: { x: -10, y: 16 }, angle: 2.4 },
    { p: { x: 40, y: -10 }, angle: 2 },
  ];
  return {
    id: 'yard', name: 'Test Yard', walls, tops: [{ poly: outer, height: 1.1, bank: BANK }, { poly: island, height: 0.9 }], posts, jumps, spawns, terrain: softFloor(outer, jumps, soft, [island], posts), floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.85, floorColor: '#8a6a4a',
    inside: (p, m) => pointInPoly(p, outer) && !(Math.abs(p.x) < 8 + m && Math.abs(p.y) < 5 + m) && Math.abs(p.x) < 55 - m && Math.abs(p.y) < 40 - m,
  };
}

/** Monster truck playground: a ramp into a row of parked cars, rows to climb from a standstill, and a big jump. */
export function crushYard(soft = 0): Arena {
  const outer = roundedRect(136, 92, 16, 5);
  const parked: Spawn[] = [];
  const up = Math.PI / 2;
  // the show line: off the ramp and down onto eight cars side by side
  for (let i = 0; i < 8; i++) parked.push({ p: { x: -6 + i * 2.6, y: (i % 2) * 0.5 - 0.25 }, angle: i % 2 ? up : -up });
  // no ramp here: climb them from the ground
  for (let i = 0; i < 4; i++) parked.push({ p: { x: 12 + i * 2.9, y: 27 }, angle: up + (i % 2 ? 0.08 : -0.06) });
  // nose to tail, to be driven along lengthways
  for (let i = 0; i < 3; i++) parked.push({ p: { x: -26 + i * 6, y: 27 }, angle: 0.03 * (i - 1) });
  // strays
  parked.push({ p: { x: -34, y: -22 }, angle: 0.7 }, { p: { x: 6, y: -20 }, angle: 2.5 }, { p: { x: -14, y: -30 }, angle: 1.9 }, { p: { x: 38, y: 9 }, angle: 2.2 });
  const jumps: Jump[] = [
    { p: { x: -15, y: 0 }, dir: { x: 1, y: 0 }, width: 7, up: 8, down: 1, height: 1.25 },
    { p: { x: 34, y: -25 }, dir: { x: -1, y: 0 }, width: 9, up: 11, down: 13, height: 2.3 },
  ];
  return {
    id: 'crush', name: 'Crush Yard', walls: loop(outer, true, 1.1, BARRIER), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], parked,
    spawns: [{ p: { x: -56, y: 0 }, angle: 0 }],
    jumps, terrain: softFloor(outer, jumps, soft),
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.88, floorColor: '#86613f',
    inside: (p, m) => pointInPoly(p, outer) && Math.abs(p.x) < 68 - m && Math.abs(p.y) < 46 - m,
  };
}

/**
 * Stadium floor for monster truck freestyle: a big table in the middle, a flip ramp, gaps over cars and coaches,
 * a stair stack, whoops and kickers. Everything can be hit from more than one side. `size` scales the dirt,
 * `soft` is how readily tyres rut the floor (0 for one packed hard).
 */
export function stadium(size = 1, soft = 0): Arena {
  const outer = roundedRect(156, 100, 18, 6);
  const up = Math.PI / 2, E = { x: 1, y: 0 }, W = { x: -1, y: 0 }, N = { x: 0, y: -1 }, d = Math.SQRT1_2;
  const hump = (name: string, x: number, y: number, dir: Vec, width: number, ups: number, flat: number, down: number, height: number, bend = 1): Jump =>
    ({ name, p: { x, y }, dir, width, up: ups, flat, down, height: height * size, side: 1, bend });
  const jumps = [
    hump('BIG TABLE', -8, 0, E, 11, 9.5, 8, 9.5, 3.7),
    hump('FLIP RAMP', 48, 12, N, 8, 11, 0, 5, 4.2, 1.7),
    // up one side, over the scrap, down the other
    hump('CAR GAP', -24, -35, E, 8, 8, 0, 3.5, 2.5), hump('CAR GAP', 2, -35, W, 8, 8, 0, 3.5, 2.5),
    hump('COACH GAP', 9, 35, W, 8, 8.5, 0, 3.5, 3), hump('COACH GAP', -11, 35, E, 8, 8.5, 0, 3.5, 3),
    hump('CORNER KICKER', -55, -27, { x: d, y: d }, 7, 7, 0, 4, 2.4),
    hump('VOLCANO', 65, -8, E, 3, 6.5, 3, 6.5, 3),
    hump('POPPER', 27, 15, E, 6, 2.6, 0, 3.2, 0.95), hump('POPPER', -46, 12, W, 6, 2.6, 0, 3.2, 0.95),
    ...[0, 1, 2, 3].map((i) => hump('WHOOPS', -62 + i * 7.5, 35, E, 8, 3, 0, 3, 0.95)),
  ];
  const parked: NonNullable<Arena['parked']> = [];
  for (let i = 0; i < 6; i++) parked.push({ p: { x: -17.5 + i * 2.6, y: -35 }, angle: i % 2 ? up : -up });
  for (const x of [-2.6, 0.6]) parked.push({ p: { x, y: 35 }, angle: up, kind: 'coach' });
  // smallest to biggest and back down again
  ([['compact', 0], ['van', 2.6], ['coach', 5.4], ['van', 8.2], ['sedan', 10.8]] as [CarClass, number][]).forEach(([kind, x]) => parked.push({ p: { x: 21 + x, y: -17 }, angle: up, kind }));
  parked.push({ p: { x: -28, y: 16 }, angle: 0.5 }, { p: { x: -23, y: 19.5 }, angle: 0.5 }, { p: { x: 64, y: -32 }, angle: 2.2 }, { p: { x: 61, y: -29 }, angle: 2.2 }, { p: { x: -32, y: -16 }, angle: 1.2 });
  for (let i = 0; i < 4; i++) parked.push({ p: { x: 24 + i * 2.7, y: -40 }, angle: i % 2 ? up : -up }, { p: { x: 20 + i * 5.6, y: 44.5 }, angle: 0.02 * (i - 1) });
  parked.push({ p: { x: -39, y: -44 }, angle: 0, kind: 'coach' }, { p: { x: -70, y: 20 }, angle: 1.4 }, { p: { x: -67, y: 20.5 }, angle: 1.7, kind: 'van' });
  return {
    id: 'stadium', name: 'Dirt Dome', walls: loop(outer, true, 1.1, BARRIER), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], parked, jumps, tiers: 7,
    pads: [{ p: { x: 63, y: 31 }, r: 8 }], terrain: softFloor(outer, jumps, soft),
    spawns: [{ p: { x: -66, y: 0 }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.88, floorColor: '#86613f',
    inside: (p, m) => pointInPoly(p, outer) && Math.abs(p.x) < 78 - m && Math.abs(p.y) < 50 - m,
  };
}

/** where the big jump ends, and how far on the landing ramp's crest is for a number of cars */
export const JUMP_LIP = 0;
const CAR_GAP = 2.6;
/** length of landing ramp that counts, past its crest */
export const JUMP_ZONE = 13;
export const jumpSafe = (cars: number) => JUMP_LIP + 5 + cars * CAR_GAP + 2;

/** One ramp, a long run at it, a row of cars and a landing ramp on the far side of them. More cars push it further away. */
export function bigJump(cars: number, size = 1, soft = 0): Arena {
  const outer = roundedRect(266, 46, 12, 5).map((p) => ({ x: p.x - 3, y: p.y }));
  const up = Math.PI / 2, crest = jumpSafe(cars);
  const parked = Array.from({ length: cars }, (_, i) => ({ p: { x: JUMP_LIP + 5.5 + i * CAR_GAP, y: 0 }, angle: i % 2 ? up : -up }));
  const jumps: Jump[] = [
    { name: 'LAUNCH', p: { x: JUMP_LIP, y: 0 }, dir: { x: 1, y: 0 }, width: 10, up: 11, down: 3, height: 3.2 * size, side: 1, bend: 1.15 },
    { name: 'LANDING', p: { x: crest, y: 0 }, dir: { x: -1, y: 0 }, width: 13, up: 17, down: 3, height: 3, side: 1 },
  ];
  return {
    id: 'jump', name: 'Big Jump', walls: loop(outer, true, 1.1, BARRIER), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], parked, tiers: 6, pads: [],
    lines: [0, JUMP_ZONE].map((d) => ({ a: { x: crest + d, y: -11 }, b: { x: crest + d, y: 11 } })),
    jumps, terrain: softFloor(outer, jumps, soft),
    spawns: [{ p: { x: -124, y: 0 }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.88, floorColor: '#86613f',
    inside: (p, m) => pointInPoly(p, outer) && Math.abs(p.y) < 23 - m,
  };
}

/** Sprint lanes, mirrored either side of the middle: out on one line, round the tyres, back on another. */
export const SPRINT = { startX: -72, outY: 9, backY: 27, postX: 62, postY: 18 };

/** Side by side sprint: two trucks, the same jumps and crushed cars each, out and back. */
export function sprintTrack(size = 1, soft = 0): Arena {
  const { startX, outY, backY, postX, postY } = SPRINT;
  // the wall down the middle is thick enough that a corner poking into one side is never nearer the other
  const outer = roundedRect(176, 76, 14, 5);
  const up = Math.PI / 2, jumps: Jump[] = [], parked: NonNullable<Arena['parked']> = [], posts: Post[] = [], lines: NonNullable<Arena['lines']> = [];
  const island = [{ x: -80, y: -2.6 }, { x: 87, y: -2.6 }, { x: 87, y: 2.6 }, { x: -80, y: 2.6 }];
  for (const s of [-1, 1]) {
    const hump = (x: number, y: number, way: number, up2: number, flat: number, down: number, height: number) =>
      jumps.push({ p: { x, y: s * y }, dir: { x: way, y: 0 }, width: 8, up: up2, flat, down, height: height * size, side: 1.2 });
    hump(-38, outY, 1, 7, 5, 9, 1.7);
    for (let i = 0; i < 4; i++) parked.push({ p: { x: -4 + i * 2.6, y: s * outY }, angle: i % 2 ? up : -up });
    for (let i = 0; i < 3; i++) hump(20 + i * 7, outY, 1, 3, 0, 3, 0.7);
    hump(38, backY, -1, 7, 0, 10, 2);
    for (let i = 0; i < 3; i++) parked.push({ p: { x: -6 - i * 2.6, y: s * backY }, angle: i % 2 ? up : -up });
    hump(-44, backY, -1, 7, 6, 9, 1.7);
    posts.push({ p: { x: postX, y: s * postY }, r: 1.6, kind: 'tyres' });
    lines.push({ a: { x: startX + 4, y: s * (outY - 5) }, b: { x: startX + 4, y: s * (outY + 5) } }, { a: { x: startX + 4, y: s * (backY - 5) }, b: { x: startX + 4, y: s * (backY + 5) } });
  }
  return {
    id: 'sprint', name: 'Sprint', walls: [...loop(outer, true, 1.1, BARRIER), ...loop(island, false, 0.8, ['#26262a', '#36363a'], 'tyres')],
    tops: [{ poly: outer, height: 1.1, bank: BANK }, { poly: island, height: 0.8 }, ...posts.map(postTop)],
    posts, parked, jumps, lines, tiers: 6, pads: [], terrain: softFloor(outer, jumps, soft, [island], posts),
    spawns: [{ p: { x: startX, y: outY }, angle: 0 }, { p: { x: startX, y: -outY }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.88, floorColor: '#86613f',
    inside: (p, m) => pointInPoly(p, outer) && Math.abs(p.x) < 88 - m && Math.abs(p.y) < 38 - m,
  };
}

/** Last car standing bowl. */
export function bowl(soft = 0): Arena {
  const rx = 36, ry = 26;
  const outer = ellipse(0, 0, rx, ry, 56);
  const walls = loop(outer, true, 1.1, BARRIER);
  const spawns: Spawn[] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2 + 0.2;
    const p = { x: Math.cos(t) * rx * 0.72, y: Math.sin(t) * ry * 0.72 };
    spawns.push({ p, angle: Math.atan2(-p.y, -p.x) + Math.PI / 2 * 0.6 });
  }
  return {
    id: 'bowl', name: 'The Pit', walls, tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], spawns, terrain: softFloor(outer, [], soft), floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.82, floorColor: '#7d5f44',
    inside: (p, m) => (p.x * p.x) / ((rx - m) * (rx - m)) + (p.y * p.y) / ((ry - m) * (ry - m)) < 1,
  };
}

/** Catmull-Rom through closed control points, sampled roughly every `step` metres. */
function spline(ctrl: Vec[], step: number): Vec[] {
  const out: Vec[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    const segs = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step));
    for (let k = 0; k < segs; k++) {
      const t = k / segs, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

export function offsetLine(line: Vec[], d: number): Vec[] {
  const n = line.length;
  return line.map((p, i) => {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    return { x: p.x - (ty / l) * d, y: p.y + (tx / l) * d };
  });
}

export function distToLine(line: Vec[], p: Vec) {
  let best = Infinity, idx = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const t = clamp01(((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1));
    const d = Math.hypot(a.x + ex * t - p.x, a.y + ey * t - p.y);
    if (d < best) { best = d; idx = i; }
  }
  return { d: best, idx };
}
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Nearest centre-line segment, searching only near a known index (needed where a track crosses itself). */
export function distToLineNear(line: Vec[], p: Vec, idx: number, win = 14) {
  const n = line.length;
  let best = Infinity, bi = idx;
  for (let k = -win; k <= win; k++) {
    const i = (idx + k + n) % n;
    const a = line[i], b = line[(i + 1) % n];
    const ex = b.x - a.x, ey = b.y - a.y;
    const t = clamp01(((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1));
    const d = Math.hypot(a.x + ex * t - p.x, a.y + ey * t - p.y);
    if (d < best) { best = d; bi = i; }
  }
  return { d: best, idx: bi };
}

/** Resample a closed polyline to points `step` metres apart. */
export function resample(pts: Vec[], step: number): Vec[] {
  const out: Vec[] = [pts[0]];
  let carry = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    let t = step - carry;
    while (t <= l) { out.push({ x: a.x + ((b.x - a.x) * t) / l, y: a.y + ((b.y - a.y) * t) / l }); t += step; }
    carry = l - (t - step);
  }
  if (Math.hypot(out[out.length - 1].x - out[0].x, out[out.length - 1].y - out[0].y) < step * 0.5) out.pop();
  return out;
}

/** Start grid in pairs behind the line. `long` is the slot of a coach, if there is one: it and the rows behind it sit further back. `gap` is from row to row in points of the line, `apart` how far each column is from the middle, m. */
export function grid(line: Vec[], width: number, long = Infinity, gap = 4, apart = 3.2): Spawn[] {
  const n = line.length;
  return Array.from({ length: 8 }, (_, i) => {
    const row = Math.floor(i / 2), col = i % 2 ? 1 : -1, back = i === long ? 1 : row > Math.floor(long / 2) ? 2 : 0;
    const bi = (n - 3 - row * gap - back) % n;
    const base = line[bi], nxt = line[(bi + 1) % n];
    const dir = Math.atan2(nxt.y - base.y, nxt.x - base.x);
    const px = -Math.sin(dir), py = Math.cos(dir);
    return { p: { x: base.x + px * col * Math.min(apart, width / 4), y: base.y + py * col * Math.min(apart, width / 4) }, angle: dir };
  });
}

/**
 * Build a race track from a closed centre line. Walls are traced from the track's shape with
 * marching squares, so tracks that cross themselves (figure 8s) or touch get correct fences.
 */
interface TrackOpts { jumps?: number[]; tarmac?: [number, number][]; soft?: number }
function buildTrack(id: string, name: string, line: Vec[], width: number, opts: TrackOpts = {}): Arena {
  const n = line.length;
  const field = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const a = line[i], b = line[(i + 1) % n];
      const ex = b.x - a.x, ey = b.y - a.y;
      const t = clamp01(((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey || 1));
      const d = (a.x + ex * t - x) ** 2 + (a.y + ey * t - y) ** 2;
      if (d < best) best = d;
    }
    return width / 2 - Math.sqrt(best);
  };
  const lb = boundsOf(line);
  const h = 0.8, pad = width / 2 + 3;
  const x0 = lb.minX - pad, y0 = lb.minY - pad;
  const nx = Math.ceil((lb.maxX - lb.minX + pad * 2) / h) + 1, ny = Math.ceil((lb.maxY - lb.minY + pad * 2) / h) + 1;
  const F = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[j * nx + i] = field(x0 + i * h, y0 + j * h);
  const f = (i: number, j: number) => F[j * nx + i];
  // edge ids: horizontal edge from node (i,j) to (i+1,j) = 2*(j*nx+i), vertical (i,j)-(i,j+1) = 2*(j*nx+i)+1
  const pt = new Map<number, Vec>();
  const edgePt = (id: number) => {
    let p = pt.get(id);
    if (p) return p;
    const k = id >> 1, i = k % nx, j = Math.floor(k / nx);
    const a = f(i, j), b = id & 1 ? f(i, j + 1) : f(i + 1, j);
    const t = a / (a - b);
    p = id & 1 ? { x: x0 + i * h, y: y0 + (j + t) * h } : { x: x0 + (i + t) * h, y: y0 + j * h };
    pt.set(id, p);
    return p;
  };
  const adj = new Map<number, number[]>();
  const link = (a: number, b: number) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push(b); (adj.get(b) ?? adj.set(b, []).get(b)!).push(a); };
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = (f(i, j) > 0 ? 1 : 0) | (f(i + 1, j) > 0 ? 2 : 0) | (f(i + 1, j + 1) > 0 ? 4 : 0) | (f(i, j + 1) > 0 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const top = 2 * (j * nx + i), bottom = 2 * ((j + 1) * nx + i), left = 2 * (j * nx + i) + 1, right = 2 * (j * nx + i + 1) + 1;
    const centre = (f(i, j) + f(i + 1, j) + f(i + 1, j + 1) + f(i, j + 1)) / 4 > 0;
    switch (c) {
      case 1: case 14: link(left, top); break;
      case 2: case 13: link(top, right); break;
      case 3: case 12: link(left, right); break;
      case 4: case 11: link(right, bottom); break;
      case 6: case 9: link(top, bottom); break;
      case 7: case 8: link(left, bottom); break;
      case 5: if (centre) { link(left, bottom); link(top, right); } else { link(left, top); link(right, bottom); } break;
      case 10: if (centre) { link(left, top); link(right, bottom); } else { link(left, bottom); link(top, right); } break;
    }
  }
  // chain edges into closed loops
  const seen = new Set<number>();
  const loops: Vec[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const ring: Vec[] = [];
    let prev = -1, cur = start;
    while (!seen.has(cur)) {
      seen.add(cur);
      ring.push(edgePt(cur));
      const nb = adj.get(cur)!;
      const next = nb[0] !== prev ? nb[0] : nb[1];
      if (next === undefined) break;
      prev = cur; cur = next;
    }
    if (ring.length > 8) loops.push(ring.filter((_, k) => k % 3 === 0));
  }
  const area = (pts: Vec[]) => Math.abs(pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2);
  loops.sort((a, b) => area(b) - area(a));
  const walls: Wall[] = [];
  loops.forEach((ring, li) => {
    const outer = li === 0;
    const colors = outer ? BARRIER : ['#26262a', '#36363a'];
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
      let nrm = { x: -dy / l, y: dx / l };
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // normal points into the track
      if (field(mx + nrm.x * 0.6, my + nrm.y * 0.6) < field(mx - nrm.x * 0.6, my - nrm.y * 0.6)) nrm = { x: -nrm.x, y: -nrm.y };
      walls.push({ a, b, n: nrm, height: outer ? 1.0 : 0.8, color: colors[k % 2], kind: outer ? 'barrier' : 'tyres', outer });
    }
  });
  // where the line passes over itself
  const crossings: { a: number; b: number; p: Vec }[] = [];
  for (let i = 0; i < n; i++) for (let j = i + Math.floor(n / 4); j < n - Math.floor(n / 4) + i && j < n; j++) {
    const d = Math.hypot(line[i].x - line[j].x, line[i].y - line[j].y);
    if (d < 1.5 && !crossings.some((c) => Math.abs(c.a - i) < 10)) crossings.push({ a: i, b: j, p: { x: (line[i].x + line[j].x) / 2, y: (line[i].y + line[j].y) / 2 } });
  }
  // start grid behind the line
  const spawns = grid(line, width);
  const outerRing = loops[0];
  const jumps: Jump[] = (opts.jumps ?? []).map((i) => {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { p: line[i], dir: { x: (b.x - a.x) / l, y: (b.y - a.y) / l }, width: width + 2, up: 5.5, down: 16, height: 0.95 };
  });
  const tarmac = opts.tarmac;
  const onTarmac = (idx: number) => !!tarmac?.some(([a, b]) => (a <= b ? idx >= a && idx <= b : idx >= a || idx <= b));
  // the dirt between the edges can rut, but not the tarmac or where it starts and stops
  const seams = (tarmac ?? []).flatMap(([a, b]) => [a, (b + 1) % n]).map((i) => { const p = line[i], q = line[(i + 1) % n], l = Math.hypot(q.x - p.x, q.y - p.y); return { p, x: (q.x - p.x) / l, y: (q.y - p.y) / l }; });
  const terrain = opts.soft ? softDirt(boundsOf(outerRing), jumps, opts.soft, (x, y) => {
    const { d, idx } = distToLine(line, { x, y });
    if (d > width / 2 || onTarmac(idx)) return 0;
    let clear = width / 2 - d - 0.2;
    for (const e of seams) if (Math.hypot(x - e.p.x, y - e.p.y) < width) clear = Math.min(clear, Math.abs((x - e.p.x) * e.x + (y - e.p.y) * e.y) - 0.2);
    return clear;
  }) : undefined;
  return {
    id, name, terrain, walls, posts: [], spawns, floor: outerRing, bounds: boundsOf(outerRing), surfaceGrip: 0.85, floorColor: '#8a6a4a',
    centerline: line, trackWidth: width, crossings, jumps, tarmac,
    gripAt: tarmac ? (idx) => (onTarmac(idx) ? 1.02 : 0.85) : undefined,
    inside: (p, m) => distToLine(line, p).d < width / 2 - m,
  };
}

/** Small test circuit: a start straight, a sweeper, a hairpin and an esse. Dirt, full contact. */
export function testCircuit(soft = 0): Arena {
  const ctrl = [
    { x: -40, y: -26 }, { x: 0, y: -28 }, { x: 34, y: -24 }, { x: 52, y: -6 }, { x: 44, y: 14 },
    { x: 22, y: 12 }, { x: 8, y: 26 }, { x: -14, y: 34 }, { x: -40, y: 28 }, { x: -56, y: 4 },
  ];
  return buildTrack('circuit', 'Test Circuit', resample(spline(ctrl, 1), 2), 15, { soft });
}

/** Figure 8: two banked-feel loops joined by a flat crossover where both directions meet. */
export function figureEight(soft = 0): Arena {
  const pts: Vec[] = [];
  const N = 400;
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2;
    const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s;
    // stretched lemniscate: lobes left and right, crossing at the origin
    pts.push({ x: (62 * c) / d, y: (70 * s * c) / d });
  }
  // start at the tip of the right lobe, well away from the crossover
  const line = resample(pts, 2);
  const startAt = line.reduce((bi, p, i) => (p.x > line[bi].x ? i : bi), 0);
  const rotated = [...line.slice(startAt), ...line.slice(0, startAt)];
  return buildTrack('figure8', 'Figure 8', rotated, 13, { soft });
}

/** Speedway oval: two long straights and two constant-radius turns, wide enough to run three abreast. */
export function oval(soft = 0): Arena {
  const L = 86, R = 30;
  const pts: Vec[] = [];
  // start halfway down the front straight, running +x
  for (let x = 0; x < L / 2; x += 1) pts.push({ x, y: -R });
  for (let k = 0; k <= 60; k++) { const t = -Math.PI / 2 + (k / 60) * Math.PI; pts.push({ x: L / 2 + Math.cos(t) * R, y: Math.sin(t) * R }); }
  for (let x = L / 2; x > -L / 2; x -= 1) pts.push({ x, y: R });
  for (let k = 0; k <= 60; k++) { const t = Math.PI / 2 + (k / 60) * Math.PI; pts.push({ x: -L / 2 + Math.cos(t) * R, y: Math.sin(t) * R }); }
  for (let x = -L / 2; x < 0; x += 1) pts.push({ x, y: -R });
  return buildTrack('oval', 'Speedway Oval', resample(pts, 2), 18, { soft });
}

/** Rallycross: a tarmac start straight into a dirt loop, a hairpin, a crest jump and a tarmac esse. */
export function rallycross(soft = 0): Arena {
  const ctrl = [
    { x: -50, y: -34 }, { x: -10, y: -36 }, { x: 26, y: -32 }, { x: 46, y: -16 }, { x: 46, y: 4 }, { x: 32, y: 12 },
    { x: 16, y: 4 }, { x: 4, y: -10 }, { x: -12, y: -12 }, { x: -20, y: 2 }, { x: -8, y: 18 }, { x: 12, y: 30 },
    { x: -6, y: 44 }, { x: -36, y: 42 }, { x: -54, y: 26 }, { x: -62, y: 2 }, { x: -60, y: -22 },
  ];
  const raw = resample(spline(ctrl, 1), 2);
  // start line partway down the tarmac straight so the grid sits on tarmac, not in the corner
  const s0 = raw.reduce((bi, p, i) => (Math.hypot(p.x + 18, p.y + 35) < Math.hypot(raw[bi].x + 18, raw[bi].y + 35) ? i : bi), 0);
  const line = [...raw.slice(s0), ...raw.slice(0, s0)];
  const near = (x: number, y: number) => line.reduce((bi, p, i) => (Math.hypot(p.x - x, p.y - y) < Math.hypot(line[bi].x - x, line[bi].y - y) ? i : bi), 0);
  return buildTrack('rallycross', 'Rallycross', line, 13, {
    soft,
    jumps: [near(-59, 12)],
    tarmac: [[near(-58, -28), near(18, -34)], [near(-4, -12), near(-10, 14)]],
  });
}
