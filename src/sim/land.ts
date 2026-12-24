import { Ground, Jump, WallTop, BANK, humpAt, outlineOf, postTop, profileOf, wayOut } from './ground';
import { V3, UP, unit3 } from './body';
import { Vec } from './vec';

/** a way out of a block sideways: how far, and which way */
export interface Exit { d: number; n: Vec }

/** rise over run past which a face is something to run into and not something to drive up */
const STEEP = 1.2;

/**
 * Something solid standing on the ground: a wall, a post or a ramp. It has a top that can be driven on and sheer faces
 * that cannot, and anything inside it leaves by whichever is nearest.
 */
export interface Block {
  /** reach on the ground: least x and y, most x and y */
  box: [number, number, number, number];
  /** how high its top is here, 0 if this is not over it */
  top(x: number, y: number): number;
  /** could anything within `r` of here on both axes be over it? It may say yes when nothing is, never the other way about */
  near(x: number, y: number, r: number): boolean;
  /** straight out of its top here */
  up(x: number, y: number): V3;
  /** The sheer faces, from a point inside it: always the same ones in the same order if `faces`, otherwise only the nearest */
  out(x: number, y: number, z: number): Exit[];
  faces: boolean;
  /** too tall to be on top of */
  tall: boolean;
  /** its edges, as lines: the upper rim of a sheer face, with the way that face looks, and ridges between two slopes */
  rim: { a: V3; b: V3; n?: Vec }[];
  /** upright corners, how high each is, and the way the faces either side of it look */
  posts: { p: Vec; h: number; n: Vec[] }[];
  /** past this far in there is a catch fence that nothing gets over */
  fence?: number;
}

function hump(j: Jump): Block {
  const { dir, p } = j, flat = j.flat ?? 0, half = j.width / 2, L: Vec = { x: -dir.y, y: dir.x }, prof = profileOf(j);
  const back = j.height / j.down > STEEP, front = j.height / j.up > STEEP, sides = !j.side || j.side > STEEP, wing = j.side ? j.height / j.side : 0;
  const at = (s: number, q: number, z: number): V3 => [p.x + dir.x * s + L.x * q, p.y + dir.y * s + L.y * q, z];
  const rim: Block['rim'] = [], away = (n: Vec): Vec => ({ x: -n.x, y: -n.y });
  if (sides) for (const q of [-half, half]) for (let i = 1; i < prof.length; i++) {
    if ((back && i === prof.length - 1) || (front && prof[i][0] <= 0 && prof[i - 1][0] < 0)) continue;
    rim.push({ a: at(prof[i - 1][0], q, prof[i - 1][1]), b: at(prof[i][0], q, prof[i][1]), n: q > 0 ? L : away(L) });
  }
  else for (const q of [-half, half]) for (let i = 1; i < prof.length; i++) if (!((back && prof[i][0] > flat) || (front && prof[i][0] <= 0))) rim.push({ a: at(prof[i - 1][0], q, prof[i - 1][1]), b: at(prof[i][0], q, prof[i][1]) });
  if (!front) rim.push({ a: at(0, -half, j.height), b: at(0, half, j.height) });
  if (!back && flat) rim.push({ a: at(flat, -half, j.height), b: at(flat, half, j.height) });
  if (back) rim.push({ a: at(flat, -half, j.height), b: at(flat, half, j.height), n: dir });
  if (front) rim.push({ a: at(0, -half, j.height), b: at(0, half, j.height), n: away(dir) });
  const ends = [at(-j.up, 0, 0), at(flat + j.down, 0, 0)], r = half + wing;
  const box: Block['box'] = [Math.min(ends[0][0], ends[1][0]) - r, Math.min(ends[0][1], ends[1][1]) - r, Math.max(ends[0][0], ends[1][0]) + r, Math.max(ends[0][1], ends[1][1]) + r];
  const local = (x: number, y: number): [number, number] => [(x - p.x) * dir.x + (y - p.y) * dir.y, (x - p.x) * L.x + (y - p.y) * L.y];
  return {
    box,
    near: (x, y, d) => x > box[0] - d && y > box[1] - d && x < box[2] + d && y < box[3] + d,
    top: (x, y) => humpAt(j, { x, y }),
    up(x, y) {
      const [s, q] = local(x, y), over = Math.abs(q) - half;
      let k = 1; while (k < prof.length - 1 && s > prof[k][0]) k++;
      const g = (prof[k][1] - prof[k - 1][1]) / (prof[k][0] - prof[k - 1][0]);
      const w = over > 0 && !sides ? -j.side! * Math.sign(q) : 0;
      return unit3([-dir.x * g - L.x * w, -dir.y * g - L.y * w, 1]);
    },
    out(x, y, z) {
      const [s, q] = local(x, y), out: Exit[] = [], up = Math.min(1, Math.max(0, z) / j.height);
      if (sides) out.push({ d: half - q, n: L }, { d: half + q, n: away(L) });
      if (back) out.push({ d: flat + j.down * (1 - up) - s, n: dir });
      if (front) out.push({ d: s + j.up * (1 - up), n: away(dir) });
      return out;
    },
    faces: true, tall: false, rim,
    posts: sides && back ? [-half, half].map((q) => { const c = at(flat, q, 0); return { p: { x: c[0], y: c[1] }, h: j.height, n: [q > 0 ? L : away(L), dir] }; }) : [],
  };
}

function wall(t: WallTop): Block {
  const n = t.poly.length, xs = t.poly.map((q) => q.x), ys = t.poly.map((q) => q.y);
  const area = t.poly.reduce((a, q, i) => { const r = t.poly[(i + 1) % n]; return a + q.x * r.y - r.x * q.y; }, 0), turn = Math.sign(area);
  const sides = t.poly.map((a, i) => { const b = t.poly[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { a, b, n: { x: ((b.y - a.y) / l) * turn, y: (-(b.x - a.x) / l) * turn } }; });
  const line = outlineOf(t.poly), bank = !!t.bank;
  const convex = !t.bank && sides.every((e) => t.poly.every((q) => (q.x - e.a.x) * e.n.x + (q.y - e.a.y) * e.n.y < 1e-6));
  return {
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    near: (x, y, r) => line.near(x, y, r, bank),
    top: (x, y) => (line.has(x, y) === bank ? 0 : t.height),
    up: () => UP,
    out(x, y) {
      if (convex) return sides.map((e) => ({ d: (e.a.x - x) * e.n.x + (e.a.y - y) * e.n.y, n: e.n }));
      return line.has(x, y) === bank ? [] : [wayOut(t, { x, y })];
    },
    faces: convex, tall: !!t.sheer, fence: t.bank,
    rim: sides.map((e) => ({ a: [e.a.x, e.a.y, t.height], b: [e.b.x, e.b.y, t.height], n: t.bank ? { x: -e.n.x, y: -e.n.y } : e.n })),
    posts: t.bank ? [] : t.poly.map((p, i) => ({ p, h: t.height, n: [sides[i].n, sides[(i + n - 1) % n].n] })),
  };
}

/** The part of a place one vehicle can reach this step, picked out first so that each wheel only has to ask about that. */
export interface Patch { blocks: Block[]; /** level ground at height 0 and nothing else */ bare: boolean }

/**
 * Everything about a place that vehicles can touch, the same for every vehicle and every kind of event: the ground, and
 * what stands on it. Built once from the arena.
 */
export class Land {
  readonly blocks: Block[];
  /** closed wall loops have a top: a bank behind an outer wall, solid all over inside an island. Any other wall has none and is endlessly tall */
  private loops: WallTop[] = [];
  readonly sheer: Ground['walls'] = [];
  private sheerBoxes: [number, number, number, number][];

  constructor(readonly arena: Ground) {
    const left = new Set(arena.walls);
    for (const w of arena.walls) {
      if (!left.has(w)) continue;
      const run = [w]; left.delete(w);
      for (let on = true; on;) { on = false; for (const q of left) if (q.a === run[run.length - 1].b) { run.push(q); left.delete(q); on = true; break; } }
      if (run[run.length - 1].b !== w.a) this.sheer.push(...run);
      else this.loops.push({ poly: run.map((q) => q.a), height: Math.min(...run.map((q) => q.height)), bank: w.outer ? BANK : undefined });
    }
    this.blocks = [...[...this.loops, ...arena.posts.map(postTop)].map(wall), ...(arena.jumps ?? []).map(hump)];
    this.sheerBoxes = this.sheer.map((w) => [Math.min(w.a.x, w.b.x) - 2.5, Math.min(w.a.y, w.b.y) - 2.5, Math.max(w.a.x, w.b.x) + 2.5, Math.max(w.a.y, w.b.y) + 2.5]);
  }

  patch(x: number, y: number, r: number): Patch {
    // (plainly out of reach of an edge, without having to measure)
    const far = r + 0.001, x0 = x - far, x1 = x + far, y0 = y - far, y1 = y + far;
    const blocks = this.blocks.filter((b) => {
      if (b.fence === undefined) return x > b.box[0] - r && y > b.box[1] - r && x < b.box[2] + r && y < b.box[3] + r;
      // a fence is solid outside its line: near it is anywhere not well inside
      return b.top(x, y) > 0 || b.rim.some(({ a: p, b: q }) => { if ((p[0] < x0 && q[0] < x0) || (p[0] > x1 && q[0] > x1) || (p[1] < y0 && q[1] < y0) || (p[1] > y1 && q[1] > y1)) return false; const ex = q[0] - p[0], ey = q[1] - p[1], u = Math.max(0, Math.min(1, ((x - p[0]) * ex + (y - p[1]) * ey) / (ex * ex + ey * ey || 1))); return Math.hypot(p[0] + ex * u - x, p[1] + ey * u - y) < r; });
    });
    return { blocks, bare: !blocks.length && (!this.arena.terrain || this.arena.terrain.level(x, y, r)) };
  }

  /** walls without a top that are within reach */
  nearSheer(x: number, y: number, r: number) {
    return this.sheer.filter((_, i) => { const b = this.sheerBoxes[i]; return x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r; });
  }

  /** the bare ground there, without anything that stands on it */
  floor(x: number, y: number) { return this.arena.terrain ? this.arena.terrain.at(x, y) : 0; }

  /** what a wheel stands on, if it can be no lower than `z`: the ground, or the top of whatever it is over and not merely up against. `up`: things it can get on top of however low it is */
  under(x: number, y: number, z: number, near: Patch, up?: Set<Block>): { h: number; b: Block | null } {
    let h = this.floor(x, y), b: Block | null = null;
    for (const q of near.blocks) {
      if (q.tall) continue;
      const t = q.top(x, y);
      // (0 is not being over it at all, which is not the same as being over it at the level of a rut)
      if (!t || t <= h) continue;
      if (t > z && !up?.has(q) && q.out(x, y, z).some((o) => o.d < t - z)) continue;
      h = t; b = q;
    }
    return { h, b };
  }
  /** only how high that is, which is asked for far more often */
  height(x: number, y: number, z: number, near: Patch, up?: Set<Block>) {
    if (near.bare) return 0;
    let h = this.floor(x, y);
    for (const q of near.blocks) {
      if (q.tall) continue;
      const t = q.top(x, y);
      if (t && t > h && !(t > z && !up?.has(q) && q.out(x, y, z).some((o) => o.d < t - z))) h = t;
    }
    return h;
  }

  /** straight out of the ground there */
  slope(x: number, y: number, z: number, near: Patch, up?: Set<Block>): V3 {
    if (near.bare) return UP;
    const { b } = this.under(x, y, z, near, up);
    return b ? b.up(x, y) : this.lie(x, y);
  }
  /** straight out of the bare ground */
  lie(x: number, y: number): V3 {
    if (!this.arena.terrain) return UP;
    const e = 0.12;
    return unit3([(this.floor(x - e, y) - this.floor(x + e, y)) / (2 * e), (this.floor(x, y - e) - this.floor(x, y + e)) / (2 * e), 1]);
  }
}

const made = new WeakMap<Ground, Land>();
export const landOf = (a: Ground) => { let l = made.get(a); if (!l) made.set(a, l = new Land(a)); return l; };
