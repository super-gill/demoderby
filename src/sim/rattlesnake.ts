import { Arena, BANK, Post, boundsOf, distToLine, loop, offsetLine, postTop, resample, roundedRect, softSand } from './arena';
import { ease, hills, kicker, swell } from './desert';
import { Terrain } from './terrain';
import { Rng, Vec, clamp, lerp } from './vec';

const HALF_X = 230, HALF_Y = 150, CORNER = 60, WIDTH = 16, STEP = 2;

/** a stretch of the course between two corners: how high the land is there, and what has been dug into it */
interface Leg {
  name?: string;
  /** height of the land under it, before any bumps. `u` is metres along x or y, whichever way it runs */
  base?: (u: number) => number;
  bumps?: (u: number) => number;
  /** a wash: the sides climb away from the middle, 0..1 */
  sunk?: number;
}
/** where each leg starts: corner, the radius it is rounded off to, how steeply that corner is banked (0..1), then the leg out of it */
type Corner = [x: number, y: number, r: number, bank: number, leg?: Leg];

/** `n` humps `gap` metres apart */
const row = (u: number, first: number, gap: number, n: number, high: (i: number) => number, long = gap) => {
  let h = 0;
  for (let i = 0; i < n; i++) h += high(i) * swell(u, first + i * gap, long);
  return h;
};
/** up a ramp, along a level top, and down the far side. `way` is the direction it is driven */
const table = (u: number, lip: number, way: number, run: number, flat: number, down: number, high: number, bend = 1.3) => {
  const s = (u - lip) * way;
  return s < -run ? 0 : s <= 0 ? high * Math.pow(1 + s / run, bend) : s < flat ? high : high * (1 - ease((s - flat) / down));
};

const MESA = 6.5;
const COURSE: Corner[] = [
  // whoops that start gently and get deeper, down the longest straight
  [-200, -122, 35, 0.35, { name: 'WASHBOARD', bumps: (x) => row(x, -62, 7.5, 14, (i) => 0.4 + 0.035 * i) + 1.3 * swell(x, 82, 30) }],
  // two tables: roll the first or clear it, and the second wants everything the straight can give
  [200, -122, 27, 1],
  [200, -68, 27, 1, { name: 'THE TABLES', bumps: (x) => table(x, 128, -1, 13, 9, 15, 1.7) + table(x, 52, -1, 20, 20, 26, 2.9) + row(x, -26, 20, 2, () => 0.9) }],
  [-100, -68, 27, 0],
  // even humps, a beat to find: one at a time, or two at a time with more nerve
  [-100, -14, 27, 0, { name: 'THE RATTLE', bumps: (x) => row(x, -42, 17, 7, (i) => (i % 2 ? 0.75 : 0.95)) + kicker(x, 122, 1, 18, 26, 1.8) }],
  // up on to the mesa
  [200, -14, 33, 0.7, { base: (y) => MESA * ease((y - 12) / 72) }],
  [200, 118, 33, 0.7, { name: 'THE MESA', base: (x) => (x > 34 ? MESA : MESA * (1 - ease((34 - x) / 46))), bumps: (x) => 0.7 * swell(x, 120, 24) + 0.7 * swell(x, 92, 24) + kicker(x, 34, -1, 16, 9, 1.1, 1.2) + row(x, -112, 27, 3, () => 1.25) }],
  [-200, 118, 23, 0.5],
  // a dry river bed, winding between its banks
  [-200, 72, 23, 0.5, { name: 'DRY WASH', sunk: 1 }],
  [-150, 72, 40, 0, { sunk: 1 }], [-105, 85, 45, 0, { sunk: 1 }], [-50, 60, 45, 0, { sunk: 1 }], [5, 85, 45, 0, { sunk: 1 }], [55, 65, 45, 0, { sunk: 1 }], [85, 72, 40, 0],
  [118, 72, 22, 1],
  // the big one, then long swells to settle on
  [118, 28, 22, 1, { name: 'THE LONG JUMP', bumps: (x) => table(x, 16, -1, 24, 20, 34, 3.6, 1.35) + row(x, -84, 24, 3, () => 1) }],
  [-200, 28, 30, 0.4, { bumps: (y) => -0.8 * swell(y, -28, 18) - 0.8 * swell(y, -50, 18) }],
];

interface Mark extends Vec { leg: number; bank: number; base: number; out: number; wash: number }

/** the centre line with its corners rounded, and what the ground does at every point of it */
function survey(): Mark[] {
  const n = COURSE.length, raw: Vec[] = [];
  const cut = COURSE.map(([x, y, r], i) => {
    const [ax, ay] = COURSE[(i + n - 1) % n], [bx, by] = COURSE[(i + 1) % n], la = Math.hypot(ax - x, ay - y), lb = Math.hypot(bx - x, by - y);
    const a = { x: (ax - x) / la, y: (ay - y) / la }, b = { x: (bx - x) / lb, y: (by - y) / lb };
    const half = Math.acos(clamp(a.x * b.x + a.y * b.y, -1, 1)) / 2, d = r / Math.tan(half);
    return { x, y, a, b, d, mid: r / Math.sin(half), r };
  });
  // it starts on the first straight, a little way down from the corner
  for (let i = 0; i <= n; i++) {
    const c = cut[i % n], p = { x: c.x + c.a.x * c.d, y: c.y + c.a.y * c.d }, q = { x: c.x + c.b.x * c.d, y: c.y + c.b.y * c.d };
    if (i === 0) { raw.push({ x: START, y: c.y }); continue; }
    const m = Math.hypot(c.a.x + c.b.x, c.a.y + c.b.y), o = { x: c.x + ((c.a.x + c.b.x) / m) * c.mid, y: c.y + ((c.a.y + c.b.y) / m) * c.mid };
    const t0 = Math.atan2(p.y - o.y, p.x - o.x), dt = Math.atan2(q.y - o.y, q.x - o.x) - t0, turn = Math.atan2(Math.sin(dt), Math.cos(dt)), k = Math.max(4, Math.ceil(Math.abs(turn) * 14));
    for (let j = 0; j <= k; j++) raw.push({ x: o.x + Math.cos(t0 + (turn * j) / k) * c.r, y: o.y + Math.sin(t0 + (turn * j) / k) * c.r });
  }
  const pts = resample(raw, STEP), m = pts.length;
  // which leg each point is on: the straight it is nearest to
  const marks: Mark[] = pts.map((p) => {
    let leg = 0, best = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = COURSE[i], [bx, by] = COURSE[(i + 1) % n], ex = bx - ax, ey = by - ay, t = clamp(((p.x - ax) * ex + (p.y - ay) * ey) / (ex * ex + ey * ey), 0, 1), d = Math.hypot(ax + ex * t - p.x, ay + ey * t - p.y);
      if (d < best) { best = d; leg = i; }
    }
    const l = COURSE[leg][4], u = along(leg, p);
    return { ...p, leg, bank: 0, base: l?.base?.(u) ?? 0, out: 0, wash: l?.sunk ?? 0 };
  });
  const bank = marks.map((p, i) => {
    const a = marks[(i + m - 4) % m], b = marks[(i + 4) % m], turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
    if (Math.abs(turn) < 6) return 0;
    let best = Infinity, k = 0;
    COURSE.forEach(([x, y], j) => { const d = Math.hypot(x - p.x, y - p.y); if (d < best) { best = d; k = j; } });
    // on which side the outside of the bend is, and how much it is built up
    return -Math.sign(turn) * COURSE[k][3];
  });
  const smooth = (v: number[], w: number) => v.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += v[(i + k + m) % m]; return s / (2 * w + 1); });
  const b = smooth(smooth(bank, 4), 4), z = smooth(marks.map((q) => q.base), 6), wash = smooth(marks.map((q) => q.wash), 9);
  marks.forEach((q, i) => { q.bank = Math.abs(b[i]); q.out = Math.sign(b[i]); q.base = z[i]; q.wash = wash[i]; });
  return marks;
}
/** legs run along one axis or the other; the winding ones have no bumps to place */
function along(leg: number, p: Vec) {
  const [ax, ay] = COURSE[leg], [bx, by] = COURSE[(leg + 1) % COURSE.length];
  return Math.abs(bx - ax) >= Math.abs(by - ay) ? p.x : p.y;
}
const START = -128;

/** The full course: about 2.3 km, each stretch with its own beat to learn. */
export function rattlesnakeRun(soft = 0): Arena {
  const marks = survey(), n = marks.length, outer = roundedRect(HALF_X * 2, HALF_Y * 2, CORNER, 8), few = marks.filter((_, i) => i % 6 === 0);
  const depth = (x: number, y: number) => { const qx = Math.abs(x) - (HALF_X - CORNER), qy = Math.abs(y) - (HALF_Y - CORNER); return CORNER - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0)); };
  const height = (x: number, y: number) => {
    // it is all level by the time it meets the fence
    const land = ease((depth(x, y) - 3) / 16);
    if (!land) return 0;
    let near = 0, best = Infinity, sum = 0, weight = 0;
    few.forEach((q, k) => { const d2 = (q.x - x) ** 2 + (q.y - y) ** 2, w = 1 / (d2 * d2 + 1e4); sum += q.base * w; weight += w; if (d2 < best) { best = d2; near = k * 6; } });
    let at = near, dist = Infinity;
    for (let k = -6; k <= 6; k++) { const i = (near + k + n) % n, d2 = (marks[i].x - x) ** 2 + (marks[i].y - y) ** 2; if (d2 < dist) { dist = d2; at = i; } }
    const q = marks[at], a = marks[(at + n - 1) % n], b = marks[(at + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y), tx = (b.x - a.x) / l, ty = (b.y - a.y) / l;
    const s = (x - q.x) * tx + (y - q.y) * ty, side = -(x - q.x) * ty + (y - q.y) * tx, d = Math.abs(side), next = s > 0 ? b : a, blend = Math.min(1, Math.abs(s) / STEP);
    const base = lerp(q.base, next.base, blend), bank = lerp(q.bank, next.bank, blend), leg = COURSE[q.leg][4], u = along(q.leg, { x, y });
    const on = 1 - ease((d - WIDTH / 2 - 0.5) / 7);
    let track = base + (leg?.bumps?.(u) ?? 0) + 0.04 * Math.sin(x * 1.9 + y * 0.6) * Math.sin(y * 1.3 - x * 0.4);
    const wash = lerp(q.wash, next.wash, blend);
    track += wash * (0.033 * clamp(d - 4, 0, 7) ** 2 + 0.1 * Math.sin(x * 0.55) - 0.3);
    // packed dirt built up round the outside of the bend, steeper towards the top and falling away behind
    const out = side * (q.out || next.out), up = clamp(out + 8, 0, 18), rise = bank * up * (0.1 + 0.0105 * up) * (1 - ease((out - 10) / 14));
    // the open desert: broad dunes that never quite repeat, higher in some places than others
    const dunes = (0.55 + 0.45 * Math.sin(x * 0.021 + 1.3) * Math.cos(y * 0.027)) * hills(x + 14 * Math.sin(y * 0.031), y + 11 * Math.sin(x * 0.037));
    const wild = sum / weight + 1.5 * dunes;
    return land * (1.7 + lerp(wild, track, Math.max(on, out > 0 ? Math.min(1, bank * 2) * (1 - ease((d - 14) / 12)) : 0)) + rise);
  };
  const cell = 0.9, terrain = new Terrain(-HALF_X, -HALF_Y, Math.ceil((HALF_X * 2) / cell) + 1, Math.ceil((HALF_Y * 2) / cell) + 1, cell, height);
  const line: Vec[] = marks.map(({ x, y }) => ({ x, y }));

  // two great buttes to steer by, and smaller rocks well clear of the course
  const posts: Post[] = [{ p: { x: 163, y: 50 }, r: 12, kind: 'rock' }, { p: { x: -160, y: -44 }, r: 10, kind: 'rock' }], rng = new Rng(5);
  for (let k = 0; k < 900 && posts.length < 26; k++) {
    const p = { x: (rng.next() * 2 - 1) * (HALF_X - 14), y: (rng.next() * 2 - 1) * (HALF_Y - 14) }, r = 1.4 + rng.next() * 2;
    if (depth(p.x, p.y) > 22 && distToLine(line, p).d > WIDTH / 2 + 9 + r && posts.every((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) > o.r + r + 16)) posts.push({ p, r, kind: 'rock' });
  }
  const sections: NonNullable<Arena['sections']> = [];
  marks.forEach((q, i) => { const name = COURSE[q.leg][4]?.name; if (name && !sections.some((s) => s.name === name)) sections.push({ name, from: sections.length ? i : 0 }); });
  return {
    id: 'rattlesnake', name: 'Rattlesnake Run', walls: loop(outer, true, 1.1, ['#a9774a', '#a17044']), tops: [{ poly: outer, height: 1.1, bank: BANK }, ...posts.map(postTop)], posts, parked: [],
    terrain: softSand(terrain, line, WIDTH, soft, (x, y) => posts.reduce((d, q) => Math.min(d, Math.hypot(q.p.x - x, q.p.y - y) - q.r - 0.2), depth(x, y) - 0.2)), desert: true, course: true, sections, centerline: line, trackWidth: WIDTH,
    flags: [WIDTH / 2 + 1, -WIDTH / 2 - 1].flatMap((d) => offsetLine(line, d).filter((_, i) => i % 6 === 4)),
    spawns: [{ p: { x: START - 6, y: COURSE[0][1] }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.8, floorColor: '#bd8452',
    inside: (p, m) => depth(p.x, p.y) > m,
  };
}
