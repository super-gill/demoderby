import { Arena, offsetLine, resample } from './arena';
import { ease, hills, swell } from './desert';
import { Pool, pool } from './pool';
import { Terrain } from './terrain';
import { Vec, clamp, lerp } from './vec';

const STEP = 2;
/** how high the land is laid, so that there is room to dig, and how far short of the brim a hollow is filled, m */
const LAID = 1.7, SHORT = 0.12;

/** a stretch of the course between two corners: how high the land is there, and what has been dug into it */
export interface Leg {
  name?: string;
  /** height of the land under it, before any bumps. `u` is metres along x or y, whichever way it runs */
  base?: (u: number) => number;
  bumps?: (u: number) => number;
  /** a wash: the sides climb away from the middle, 0..1 */
  sunk?: number;
  /** hollows with something standing in them, right across the course */
  dips?: Dip[];
}
/** from here to there along the leg, `deep` m at the bottom, with a way in and out `ease` m long */
export interface Dip { of: Pool['of']; from: number; to: number; deep: number; ramp?: number }
/** where each leg starts: corner, the radius it is rounded off to, how steeply that corner is banked (0..1), then the leg out of it */
export type Corner = [x: number, y: number, r: number, bank: number, leg?: Leg];

/** `n` humps `gap` metres apart */
export const row = (u: number, first: number, gap: number, n: number, high: (i: number) => number, long = gap) => {
  let h = 0;
  for (let i = 0; i < n; i++) h += high(i) * swell(u, first + i * gap, long);
  return h;
};
/** up a ramp, along a level top, and down the far side. `way` is the direction it is driven */
export const table = (u: number, lip: number, way: number, run: number, flat: number, down: number, high: number, bend = 1.3) => {
  const s = (u - lip) * way;
  return s < -run ? 0 : s <= 0 ? high * Math.pow(1 + s / run, bend) : s < flat ? high : high * (1 - ease((s - flat) / down));
};

interface Mark extends Vec { leg: number; bank: number; base: number; out: number; wash: number }

/** the centre line with its corners rounded, and what the ground does at every point of it */
function survey(course: Corner[], start: number): Mark[] {
  const n = course.length, raw: Vec[] = [];
  const cut = course.map(([x, y, r], i) => {
    const [ax, ay] = course[(i + n - 1) % n], [bx, by] = course[(i + 1) % n], la = Math.hypot(ax - x, ay - y), lb = Math.hypot(bx - x, by - y);
    const a = { x: (ax - x) / la, y: (ay - y) / la }, b = { x: (bx - x) / lb, y: (by - y) / lb };
    const half = Math.acos(clamp(a.x * b.x + a.y * b.y, -1, 1)) / 2, d = r / Math.tan(half);
    return { x, y, a, b, d, mid: r / Math.sin(half), r };
  });
  // it starts on the first straight, a little way down from the corner
  for (let i = 0; i <= n; i++) {
    const c = cut[i % n], p = { x: c.x + c.a.x * c.d, y: c.y + c.a.y * c.d }, q = { x: c.x + c.b.x * c.d, y: c.y + c.b.y * c.d };
    if (i === 0) { raw.push({ x: start, y: c.y }); continue; }
    const m = Math.hypot(c.a.x + c.b.x, c.a.y + c.b.y), o = { x: c.x + ((c.a.x + c.b.x) / m) * c.mid, y: c.y + ((c.a.y + c.b.y) / m) * c.mid };
    const t0 = Math.atan2(p.y - o.y, p.x - o.x), dt = Math.atan2(q.y - o.y, q.x - o.x) - t0, turn = Math.atan2(Math.sin(dt), Math.cos(dt)), k = Math.max(4, Math.ceil(Math.abs(turn) * 14));
    for (let j = 0; j <= k; j++) raw.push({ x: o.x + Math.cos(t0 + (turn * j) / k) * c.r, y: o.y + Math.sin(t0 + (turn * j) / k) * c.r });
  }
  const pts = resample(raw, STEP), m = pts.length;
  // which leg each point is on: the straight it is nearest to
  const marks: Mark[] = pts.map((p) => {
    let leg = 0, best = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = course[i], [bx, by] = course[(i + 1) % n], ex = bx - ax, ey = by - ay, t = clamp(((p.x - ax) * ex + (p.y - ay) * ey) / (ex * ex + ey * ey), 0, 1), d = Math.hypot(ax + ex * t - p.x, ay + ey * t - p.y);
      if (d < best) { best = d; leg = i; }
    }
    const l = course[leg][4], u = along(course, leg, p);
    return { ...p, leg, bank: 0, base: l?.base?.(u) ?? 0, out: 0, wash: l?.sunk ?? 0 };
  });
  const bank = marks.map((p, i) => {
    const a = marks[(i + m - 4) % m], b = marks[(i + 4) % m], turn = (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x);
    if (Math.abs(turn) < 6) return 0;
    let best = Infinity, k = 0;
    course.forEach(([x, y], j) => { const d = Math.hypot(x - p.x, y - p.y); if (d < best) { best = d; k = j; } });
    // on which side the outside of the bend is, and how much it is built up
    return -Math.sign(turn) * course[k][3];
  });
  const smooth = (v: number[], w: number) => v.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += v[(i + k + m) % m]; return s / (2 * w + 1); });
  const b = smooth(smooth(bank, 4), 4), z = smooth(marks.map((q) => q.base), 6), wash = smooth(marks.map((q) => q.wash), 9);
  marks.forEach((q, i) => { q.bank = Math.abs(b[i]); q.out = Math.sign(b[i]); q.base = z[i]; q.wash = wash[i]; });
  return marks;
}
/** legs run along one axis or the other; the winding ones have no bumps to place */
function along(course: Corner[], leg: number, p: Vec) {
  const [ax, ay] = course[leg], [bx, by] = course[(leg + 1) % course.length];
  return Math.abs(bx - ax) >= Math.abs(by - ay) ? p.x : p.y;
}

/** the ground a dip takes away */
const hollow = (leg: Leg | undefined, u: number) => (leg?.dips ?? []).reduce((h, d) => h + d.deep * ease((u - d.from) / (d.ramp ?? 8)) * ease((d.to - u) / (d.ramp ?? 8)), 0);
/** and how high the land beside one has to stand to keep in what is in it. Nothing, away from any */
const brim = (leg: Leg | undefined, u: number) => (leg?.dips ?? []).reduce((h, d) => Math.max(h, 0.7 - Math.max(0, d.from - u, u - d.to) * 0.3), -9);

export interface Course {
  /** where the centre line is laid out: corners in the order they are driven, and where on the first leg it starts */
  corners: Corner[]; start: number;
  /** half the size of the place, and how its corners are rounded */
  half: [number, number]; round: number;
  width: number;
  /** how high the land away from the course stands above it, if it is not to be dunes */
  open?: (x: number, y: number) => number;
  /** water or mud away from the course, for whoever goes looking for it */
  lakes?: Lake[];
}
/** an oval of it, `rx` by `ry` m from the middle to the edge and `deep` m at the bottom, with `bank` m of slope from there to the edge all the way round */
export interface Lake { of: Pool['of']; x: number; y: number; rx: number; ry: number; deep: number; bank: number }

/** Rolling country with a course laid through it, the fence round it on the level */
export function layCourse({ corners, start, half: [X, Y], round, width, open, lakes = [] }: Course) {
  const marks = survey(corners, start), n = marks.length, few = marks.filter((_, i) => i % 6 === 0);
  const depth = (x: number, y: number) => { const qx = Math.abs(x) - (X - round), qy = Math.abs(y) - (Y - round); return round - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0)); };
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
    const base = lerp(q.base, next.base, blend), bank = lerp(q.bank, next.bank, blend), leg = corners[q.leg][4], u = along(corners, q.leg, { x, y });
    const on = 1 - ease((d - width / 2 - 0.5) / 7);
    let track = base + (leg?.bumps?.(u) ?? 0) - hollow(leg, u) + 0.04 * Math.sin(x * 1.9 + y * 0.6) * Math.sin(y * 1.3 - x * 0.4);
    const wash = lerp(q.wash, next.wash, blend);
    track += wash * (0.033 * clamp(d - 4, 0, 7) ** 2 + 0.1 * Math.sin(x * 0.55) - 0.3);
    // packed dirt built up round the outside of the bend, steeper towards the top and falling away behind
    const out = side * (q.out || next.out), up = clamp(out + 8, 0, 18), rise = bank * up * (0.1 + 0.0105 * up) * (1 - ease((out - 10) / 14));
    // the open desert: broad dunes that never quite repeat, higher in some places than others
    const dunes = (0.55 + 0.45 * Math.sin(x * 0.021 + 1.3) * Math.cos(y * 0.027)) * hills(x + 14 * Math.sin(y * 0.031), y + 11 * Math.sin(x * 0.037));
    const wild = sum / weight + Math.max(open ? open(x, y) : 1.5 * dunes, brim(leg, u));
    return land * (LAID + lerp(wild, track, Math.max(on, out > 0 ? Math.min(1, bank * 2) * (1 - ease((d - 14) / 12)) : 0)) + rise);
  };
  // a lake stands a little above the land, with a low bank thrown up round it to hold it in
  const full = LAID + 0.6, dug = (x: number, y: number) => lakes.reduce((h, l) => {
    const far = Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry), out = (far - 1) * Math.min(l.rx, l.ry), rim = full + SHORT;
    if (out > 14) return h;
    return out > 0 ? lerp(Math.max(rim, h), h, ease(out / 14)) : rim - (l.deep + SHORT) * ease(-out / l.bank);
  }, height(x, y));
  const cell = 0.9, terrain = new Terrain(-X, -Y, Math.ceil((X * 2) / cell) + 1, Math.ceil((Y * 2) / cell) + 1, cell, lakes.length ? dug : height);
  const line: Vec[] = marks.map(({ x, y }) => ({ x, y }));
  const sections: NonNullable<Arena['sections']> = [];
  marks.forEach((q, i) => { const name = corners[q.leg][4]?.name; if (name && !sections.some((s) => s.name === name)) sections.push({ name, from: sections.length ? i : 0 }); });
  const pools = corners.flatMap(([ax, ay, , , leg], i) => (leg?.dips ?? []).map((d): Pool => {
    const [bx, by] = corners[(i + 1) % corners.length], flat = Math.abs(bx - ax) >= Math.abs(by - ay), w = width / 2 + 7, at = (u: number, s: number): Vec => (flat ? { x: u, y: ay + s } : { x: ax + s, y: u });
    const poly = [at(d.from, -w), at(d.to, -w), at(d.to, w), at(d.from, w)], brink = (u: number) => { const p = at(u, 0); return terrain.at(p.x, p.y); };
    return pool(d.of, poly, Math.min(brink(d.from), brink(d.to)) - SHORT);
  })).concat(lakes.map((l) => pool(l.of, Array.from({ length: 32 }, (_, k) => ({ x: l.x + Math.cos((k / 16) * Math.PI) * l.rx, y: l.y + Math.sin((k / 16) * Math.PI) * l.ry })), full)));
  return { line, terrain, depth, sections, pools, flags: [width / 2 + 1, -width / 2 - 1].flatMap((d) => offsetLine(line, d).filter((_, i) => i % 6 === 4)) };
}
