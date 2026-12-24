import type { Arena } from '../sim/arena';
import { Rng } from '../sim/vec';
import { mix, RGB } from './color';
import { GLOW, P3, Tris } from './gl';

const pack = Tris.pack;

/** open country fades into these with distance, so they are its sky at the horizon as well */
export const DESERT_SKY: RGB = [196, 205, 208], MOOR_SKY: RGB = [164, 172, 176];

/** what lies beyond the stands. `low` is the sky at the horizon, which everything fades into with distance; `glow` is added round a sun that is nearly down */
interface Setting { low: RGB; mid: RGB; high: RGB; glow?: RGB; lit: RGB; under: RGB; clouds: number; grass: RGB; hills: RGB[]; tall: number; /** what stands on the ground out there. Without it there is only sky */ near?(b: Builder): void }

/** low over one side, as ruts and dunes are shaded, so that things have a light side and a dark one */
const LOW: P3 = [0.52, -0.44, 0.73];
/** which way the sun is going down, rad */
const WEST = 0.5;
/** m from the camera to the sky. It goes where the camera goes, and has to be nearer than the furthest thing drawn */
const SKY_AT = 445;
/** where the ground ends, m out from the arena. Well before that it is the colour of the horizon */
const GROUND_ENDS = 330;

/** Things made of flat faces in colours that are already right: nothing here is lit or takes a shadow, so it costs next to nothing to draw */
class Builder {
  rng = new Rng(41);
  constructor(public t: Tris, public s: Setting, private box: { x0: number; y0: number; x1: number; y1: number }) {}

  /** a colour as it looks from the arena, `d` m further out than its edge */
  far(c: RGB, d: number) { return mix(c, this.s.low, 1 - Math.exp(-d * 0.0042)); }
  /** one face of something that has its middle at `o`. `soft`: how little its sides differ, for clouds */
  face(ps: P3[], o: P3, c: RGB, soft = false) {
    const [a, b, d] = ps, u = [0, 1, 2].map((k) => b[k] - a[k]), v = [0, 1, 2].map((k) => d[k] - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1;
    const out = n[0] * (a[0] - o[0]) + n[1] * (a[1] - o[1]) + n[2] * (a[2] - o[2]) < 0 ? -1 : 1;
    const lit = (out * (n[0] * LOW[0] + n[1] * LOW[1] + n[2] * LOW[2])) / l, col = pack(c, soft ? 0.97 + 0.05 * lit : 0.82 + 0.24 * lit);
    for (let i = 1; i < ps.length - 1; i++) this.t.tri(ps[0], ps[i], ps[i + 1], col, GLOW);
  }
  /** a round lump, `wide` across and `tall` high */
  ball(o: P3, wide: number, tall: number, col: (up: number) => RGB, n = 6, soft = false) {
    const turn = this.rng.next() * 6, ring = (e: number, k: number): P3[] => Array.from({ length: n }, (_, i) => { const a = turn + ((i + k) / n) * Math.PI * 2, r = (wide / 2) * Math.cos(e) * (0.88 + 0.24 * this.rng.next()); return [o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, o[2] + (Math.sin(e) * tall) / 2]; });
    const A = ring(-0.6, 0), B = ring(0.5, 0.5), top: P3 = [o[0], o[1], o[2] + tall / 2], low: P3 = [o[0], o[1], o[2] - tall / 2];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.face([A[i], A[j], low], o, col(-1), soft); this.face([A[i], A[j], B[i]], o, col(0), soft); this.face([A[j], B[j], B[i]], o, col(0.3), soft); this.face([B[i], B[j], top], o, col(1), soft);
    }
  }
  /** something with `n` sides standing at `p`, narrower at the top or not */
  stack(p: P3, r0: number, r1: number, h: number, c: RGB, n = 8, turn = 0) {
    const ring = (r: number, z: number): P3[] => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, p[2] + z]; });
    const A = ring(r0, 0), B = ring(r1, h), o = [p[0], p[1], p[2] + h / 2];
    for (let i = 0; i < n; i++) this.face([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], o, c);
    if (r1 > 0.1) this.face(B, o, c);
  }
  /** a building, turned to face the arena: long, deep, high to the eaves, and how much further to the ridge */
  shed(p: P3, turn: number, long: number, deep: number, h: number, ridge: number, wall: RGB, roof: RGB) {
    const c = Math.cos(turn), s = Math.sin(turn), W = (x: number, y: number, z: number): P3 => [p[0] + x * c - y * s, p[1] + x * s + y * c, p[2] + z], X = long / 2, Y = deep / 2, o = W(0, 0, h / 2);
    for (const e of [-1, 1]) {
      this.face([W(e * X, -Y, 0), W(e * X, Y, 0), W(e * X, Y, h), W(e * X, 0, h + ridge), W(e * X, -Y, h)], o, wall);
      this.face([W(-X, e * Y, 0), W(X, e * Y, 0), W(X, e * Y, h), W(-X, e * Y, h)], o, wall);
      this.face([W(-X, e * Y, h), W(X, e * Y, h), W(X, 0, h + ridge), W(-X, 0, h + ridge)], o, roof);
    }
    return W;
  }
  bar(a: P3, b: P3, w: number, c: RGB) {
    const from = this.t.n;
    this.t.rod(a, b, w, pack(c));
    for (let i = from; i < this.t.n; i++) this.t.f[i * 7 + 4] = GLOW;
  }

  /** the line `d` m out all the way round, the same number of points whatever `d` is */
  outline(d: number): P3[] {
    const { x0, y0, x1, y1 } = this.box, out: P3[] = [];
    [[x1, y1], [x0, y1], [x0, y0], [x1, y0]].forEach(([x, y], q) => { for (let i = 0; i <= 6; i++) { const a = (q + i / 6) * (Math.PI / 2); out.push([x + Math.cos(a) * d, y + Math.sin(a) * d, 0]); } });
    return out;
  }
  /** `u` of the way round it, 0 to 1, and which way a front wall there runs */
  at(u: number, d: number): { p: P3; turn: number } {
    const o = this.outline(d), long = o.map((p, i) => { const q = o[(i + 1) % o.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
    let s = (u - Math.floor(u)) * long.reduce((a, b) => a + b), i = 0;
    while (s > long[i] && i < o.length - 1) s -= long[i++];
    const p = o[i], q = o[(i + 1) % o.length], k = s / (long[i] || 1);
    return { p: [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, 0], turn: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  }

  tree(p: P3, h: number, c: RGB, d: number) {
    const k = 0.85 + this.rng.next() * 0.3, col = this.far([c[0] * k, c[1] * k, c[2] * k], d);
    this.stack(p, h * 0.04, h * 0.03, h * 0.4, this.far([84, 68, 52], d), 4);
    this.ball([p[0], p[1], h * 0.62], h * (0.6 + this.rng.next() * 0.25), h * 0.76, () => col);
  }
  fir(p: P3, h: number, c: RGB, d: number) {
    for (const [z, r, up] of [[0.1, 0.24, 0.5], [0.36, 0.18, 0.64]]) this.stack([p[0], p[1], h * z], h * r, 0, h * up, this.far(c, d), 6, this.rng.next());
  }
  /** woods and odd trees, `n` of them, in clumps with gaps between */
  woods(n: number, near: number, deep: number, greens: RGB[], firs = 0.2) {
    while (n > 0) {
      const u = this.rng.next(), many = this.rng.int(1, 9);
      for (let i = 0; i < many; i++, n--) {
        const d = near + this.rng.next() * deep, { p } = this.at(u + (this.rng.next() - 0.5) * 0.035, d), c = this.rng.pick(greens);
        this.rng.next() < firs ? this.fir(p, 11 + this.rng.next() * 7, [44, 72, 50], d) : this.tree(p, 8 + this.rng.next() * 6, c, d);
      }
    }
  }
}

const GREENS: RGB[] = [[78, 108, 50], [92, 118, 54], [66, 96, 48], [112, 122, 56]];

/** fields and hedges, a village church and pylons going away over the hill */
function country(b: Builder) {
  b.woods(190, 34, 80, GREENS);
  // hedges
  for (let i = 0; i < 26; i++) { const d = 30 + b.rng.next() * 90, { p, turn } = b.at(b.rng.next(), d); b.shed(p, turn + (b.rng.next() - 0.5), 24 + b.rng.next() * 40, 2, 2.2, 0.5, b.far([70, 92, 46], d), b.far([88, 112, 54], d)); }
  const stone: RGB = [176, 168, 148], slate: RGB = [92, 94, 104], brick: RGB = [164, 98, 74], tile: RGB = [150, 78, 56], cream: RGB = [222, 212, 188];
  const d = 74, { p, turn } = b.at(0.13, d), W = b.shed(p, turn, 24, 9, 8, 6, b.far(stone, d), b.far(slate, d)), tower = W(-15, 0, 0);
  b.shed(tower, turn, 7, 7, 19, 0, b.far(stone, d), b.far(stone, d));
  b.stack([tower[0], tower[1], 19], 4.6, 0, 15, b.far(slate, d), 4, turn + Math.PI / 4);
  for (let i = 0; i < 9; i++) { const e = 56 + b.rng.next() * 40, q = b.at(0.16 + i * 0.013, e); b.shed(q.p, q.turn + (b.rng.next() - 0.5) * 0.9, 9 + b.rng.next() * 5, 7, 5.2, 3.2, b.far(b.rng.pick([brick, cream, stone]), e), b.far(b.rng.pick([tile, slate]), e)); }
  // two farms
  for (const u of [0.47, 0.8]) for (const [x, long, h, wall] of [[0, 26, 7, [120, 66, 52]], [0.02, 14, 6, cream]] as [number, number, number, RGB][]) { const q = b.at(u + x, 58); b.shed(q.p, q.turn + 0.25, long, 11, h, 4, b.far(wall, 58), b.far([112, 108, 104], 58)); }
  for (let i = 0; i < 4; i++) { const e = 60 + i * 50, q = b.at(0.62 + i * 0.022, e); pylon(b, q.p, q.turn + 1, 34, e); }
}

function pylon(b: Builder, p: P3, turn: number, h: number, d: number) {
  const col = b.far([98, 106, 112], d), w = 0.22 + d * 0.0016, x = Math.cos(turn), y = Math.sin(turn);
  for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.bar([p[0] + i * 3, p[1] + j * 3, 0], [p[0] + i * 0.4, p[1] + j * 0.4, h], w, col);
  for (const [z, l] of [[0.66, 7], [0.8, 5.5], [0.94, 4]]) b.bar([p[0] - x * l, p[1] - y * l, h * z], [p[0] + x * l, p[1] + y * l, h * z], w, col);
  for (let i = 0; i < 4; i++) { const r = (k: number) => 3 - 2.6 * k, k = i * 0.16, q = k + 0.16, e = i % 2 ? 1 : -1; for (const f of [1, -1]) b.bar([p[0] + e * r(k), p[1] + f * r(k), h * k], [p[0] - e * r(q), p[1] + f * r(q), h * q], w * 0.7, col); }
}

/** the back of an industrial estate: sheds with north lights, chimneys, a gasholder and cooling towers a long way off */
function works(b: Builder) {
  b.woods(70, 30, 90, [[84, 98, 60], [96, 100, 62]], 0);
  const walls: RGB[] = [[150, 84, 66], [128, 138, 142], [104, 122, 134], [172, 160, 136], [92, 112, 96]], roof: RGB = [112, 114, 116];
  for (let i = 0; i < 26; i++) {
    const d = 34 + b.rng.next() * 60, { p, turn } = b.at(i / 26 + b.rng.next() * 0.02, d), c = b.far(b.rng.pick(walls), d), n = b.rng.int(2, 4), h = 7 + b.rng.next() * 5;
    if (b.rng.next() < 0.45) { b.shed(p, turn, 22 + b.rng.next() * 22, 16, h, 2.5, c, b.far(roof, d)); continue; }
    // a saw-tooth roof is several side by side
    for (let k = 0; k < n; k++) b.shed([p[0] + Math.cos(turn) * k * 9, p[1] + Math.sin(turn) * k * 9, 0], turn + Math.PI / 2, 16, 9, h, 3.4, c, b.far(k % 2 ? [128, 132, 136] : roof, d));
  }
  for (const [u, h] of [[0.08, 40], [0.105, 34], [0.41, 46], [0.7, 36]]) { const d = 62, { p } = b.at(u, d), c = b.far([156, 86, 66], d); b.stack(p, 2.4, 1.6, h, c, 8); b.stack([p[0], p[1], h], 1.9, 1.9, 1.6, b.far([210, 202, 188], d), 8); }
  for (let i = 0; i < 3; i++) {
    // cooling towers: in at the waist
    const d = 185, { p } = b.at(0.24 + i * 0.028, d), c = b.far([176, 172, 164], d);
    [[0, 19, 16], [16, 15.5, 14], [30, 12.5, 12], [42, 12.5, 10]].forEach(([z, r, h], k, all) => b.stack([p[0], p[1], z], r, all[k + 1]?.[1] ?? 14, h, c, 12));
    for (let k = 0; k < 3; k++) b.ball([p[0] + k * 9, p[1] - k * 4, 58 + k * 9], 24 + k * 7, 13 + k * 3, () => b.far([244, 244, 242], d * 0.8), 7, true);
  }
  const d = 60, { p } = b.at(0.56, d), steel = b.far([92, 124, 118], d), R = 15;
  b.stack(p, R - 1, R - 1, 15, b.far([116, 148, 138], d), 16);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, q = ((i + 1) / 12) * Math.PI * 2, P = (t: number, z: number): P3 => [p[0] + Math.cos(t) * R, p[1] + Math.sin(t) * R, z]; b.bar(P(a, 0), P(a, 27), 0.6, steel); for (const z of [9, 18, 27]) b.bar(P(a, z), P(q, z), 0.4, steel); }
  for (const u of [0.33, 0.9]) crane(b, b.at(u, 70).p, u * 9, 38, 70);
}

function crane(b: Builder, p: P3, turn: number, h: number, d: number) {
  const c = b.far([222, 168, 48], d), x = Math.cos(turn), y = Math.sin(turn), at = (l: number, z: number): P3 => [p[0] + x * l, p[1] + y * l, z];
  b.bar(at(0, 0), at(0, h + 7), 1.3, c); b.bar(at(-11, h), at(32, h), 1, c); b.bar(at(0, h + 7), at(28, h), 0.25, c); b.bar(at(0, h + 7), at(-10, h), 0.25, c);
  b.bar(at(-11, h - 1), at(-7, h - 1), 2.6, b.far([120, 120, 118], d)); b.bar(at(20, h), at(20, h * 0.55), 0.18, b.far([60, 60, 60], d));
}

/** the rest of the quarry: cut back in steps, highest at one end, and the conveyor that nobody has switched on for years */
function quarry(b: Builder) {
  const cut: RGB[] = [[206, 172, 118], [186, 150, 100], [216, 186, 132], [196, 160, 108]], n = 72, tall = (u: number) => 0.62 + 0.38 * Math.sin(u * 6.283 - 0.6) + 0.12 * Math.sin(u * 31);
  for (let step = 0; step < 4; step++) for (let i = 0; i < n; i++) {
    const d = 34 + step * 15, u = i / n, w = (i + 1) / n, z0 = step * 7.5, up = (q: number) => z0 * tall(q % 1), P = (q: number, e: number, z: number): P3 => { const { p } = b.at(q, e + 2.5 * Math.sin(q * 90 + step)); return [p[0], p[1], z]; };
    const h = (q: number) => up(q) + 7.5 * tall(q % 1), o: P3 = [...P(u, d + 40, 0).slice(0, 2), -20], c = cut[step], k = 0.93 + b.rng.next() * 0.14;
    b.face([P(u, d, up(u)), P(w, d, up(w)), P(w, d + 2, h(w)), P(u, d + 2, h(u))], o, b.far([c[0] * k, c[1] * k, c[2] * k], d));
    b.face([P(u, d + 2, h(u)), P(w, d + 2, h(w)), P(w, d + 18, h(w)), P(u, d + 18, h(u))], o, b.far(step < 3 ? [222, 196, 144] : [128, 134, 74], d));
  }
  for (let i = 0; i < 60; i++) { const u = b.rng.next(), d = 86 + b.rng.next() * 8, { p } = b.at(u, d), z = 30 * tall(u) - 0.5, c = b.far(b.rng.pick(GREENS), d), h = 4 + b.rng.next() * 4; b.ball([p[0], p[1], z + h / 2], h, h, () => c, 5); }
  const d = 26, a = b.at(0.36, d).p, q = b.at(0.42, d + 4).p, rust = b.far([146, 88, 58], d);
  b.bar(a, [q[0], q[1], 19], 1.8, rust); b.bar([q[0], q[1], 0], [q[0], q[1], 19], 0.9, rust); b.bar([(a[0] + q[0]) / 2, (a[1] + q[1]) / 2, 0], [(a[0] + q[0]) / 2, (a[1] + q[1]) / 2, 9.5], 0.7, rust);
  b.shed([q[0], q[1], 17], 0.4, 8, 6, 5, 2, b.far([150, 146, 138], d), rust);
  crane(b, b.at(0.86, 40).p, 2.2, 34, 40);
}

/** a town in the evening, with its lights coming on, and floodlights over the stands */
function evening(b: Builder) {
  const dark: RGB[] = [[58, 56, 78], [68, 62, 84], [50, 52, 74], [80, 66, 84]], windows: RGB[] = [[255, 214, 138], [255, 190, 110], [226, 226, 214]];
  for (let i = 0; i < 90; i++) {
    const d = 40 + b.rng.next() * 110, { p, turn } = b.at((i + b.rng.next()) / 90, d), high = b.rng.next() < 0.3 && d > 60, long = high ? 14 + b.rng.next() * 8 : 14 + b.rng.next() * 26, h = high ? 24 + b.rng.next() * 24 : 7 + b.rng.next() * 9, c = b.far(b.rng.pick(dark), d);
    const W = b.shed(p, turn, long, 12, h, high || b.rng.next() < 0.5 ? 0 : 3, c, c);
    // (the wall towards the arena is the one at -y)
    for (let x = -long / 2 + 1.6; x < long / 2 - 2; x += 3.2) for (let z = 2; z < h - 2; z += 3.4) {
      if (b.rng.next() > 0.4) continue;
      const col = pack(b.far(b.rng.pick(windows), d * 0.5));
      for (const e of [-6.1, 6.1]) b.t.quad(W(x, e, z), W(x + 1.6, e, z), W(x + 1.6, e, z + 1.7), W(x, e, z + 1.7), col, GLOW);
    }
  }
  const { x0, x1, y0, y1 } = b.outline(5).reduce((m, [x, y]) => ({ x0: Math.min(m.x0, x), x1: Math.max(m.x1, x), y0: Math.min(m.y0, y), y1: Math.max(m.y1, y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
  const mid = (x0 + x1) / 2, steel: RGB = [96, 98, 112];
  for (const y of [y0, y1]) for (const x of [x0 + 12, mid, x1 - 12]) {
    // leaning in over the crowd, two rows of lamps
    const l = Math.hypot(mid - x, -y) || 1, f = [(mid - x) / l, (y0 + y1 - 2 * y) / 2 / l], r = [-f[1], f[0]], h = 27;
    const W = (s: number, up: number, out: number): P3 => [x + r[0] * s + f[0] * out, y + r[1] * s + f[1] * out, h + up];
    b.bar([x, y, 0], [x, y, h], 0.9, steel);
    const back = [W(-4.6, -0.4, 0.4), W(4.6, -0.4, 0.4), W(4.6, 4.4, 1.6), W(-4.6, 4.4, 1.6)];
    b.t.quad(back[0], back[1], back[2], back[3], pack([70, 72, 86]), GLOW);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
      const s = -4.2 + i * 1.72, z = j * 2.2, o = 0.85 + z * 0.25;
      b.t.quad(W(s, z, o), W(s + 1.5, z, o), W(s + 1.5, z + 1.8, o + 0.45), W(s, z + 1.8, o + 0.45), pack([255, 250, 226]), GLOW);
    }
  }
}

const DAY: Setting = { low: [208, 221, 226], mid: [150, 188, 214], high: [84, 138, 190], lit: [252, 252, 250], under: [186, 200, 212], clouds: 15, grass: [96, 116, 58], hills: [[120, 144, 84], [142, 164, 124], [166, 184, 172]], tall: 1, near: country };
const SETTINGS: Record<string, Setting> = {
  yard: { ...DAY, low: [212, 212, 206], mid: [168, 184, 194], high: [112, 142, 168], lit: [240, 240, 238], under: [172, 178, 184], clouds: 22, grass: [104, 106, 78], hills: [[136, 144, 116], [156, 164, 148], [178, 184, 178]], tall: 0.7, near: works },
  quarrypit: { ...DAY, low: [222, 218, 202], mid: [176, 198, 206], high: [104, 152, 190], clouds: 7, grass: [190, 160, 108], hills: [[176, 164, 118], [184, 180, 146], [198, 198, 178]], near: quarry },
  stadium: { low: [244, 170, 122], mid: [150, 112, 142], high: [44, 50, 92], glow: [70, 40, -18], lit: [255, 196, 158], under: [176, 116, 134], clouds: 13, grass: [66, 60, 66], hills: [[96, 78, 102], [130, 96, 114], [168, 118, 118]], tall: 0.8, near: evening },
};
/** the same dry sky over all the sand, and a low, heavy one over the moor. The land is their own */
const OPEN: Setting = { ...DAY, low: DESERT_SKY, mid: [150, 184, 206], high: [82, 134, 184], clouds: 9, hills: [], near: undefined };
const MOOR: Setting = { ...OPEN, low: MOOR_SKY, mid: [146, 156, 164], high: [112, 124, 136], lit: [204, 208, 210], under: [138, 146, 154], clouds: 26 };
SETTINGS.crush = SETTINGS.yard;
SETTINGS.bowl = SETTINGS.jump = SETTINGS.sprint = SETTINGS.shortcourse = SETTINGS.stadium;

/** the sky at the horizon somewhere with a backdrop, or nothing if it is indoors. Open country has a sky and nothing else. A new place gets fields and hills until it is put in `SETTINGS` */
export const settingOf = (a: Arena): { low: RGB } | null => (a.room ? null : a.moor ? MOOR : a.desert ? OPEN : SETTINGS[a.id] ?? DAY);

/**
 * Everything beyond the stands. It is in two parts: the ground, trees and buildings round the arena, and after them the hills, clouds and
 * sky, which are to be drawn moved along with the camera, as if too far away to get any nearer. Returns where the second part starts, and
 * where in it the clear sky does, which is behind everything however far off.
 * `area` is the painted floor: corner, width and depth.
 */
export function buildBackdrop(t: Tris, a: Arena, area: number[]): [number, number] {
  const s = settingOf(a) as Setting, b = new Builder(t, s, { x0: area[0], y0: area[1], x1: area[0] + area[2], y1: area[1] + area[3] }), rng = new Rng(17);
  if (s.near) {
    const rings = [0, 12, 40, 80, 130, 200, GROUND_ENDS].map((d) => ({ d, o: b.outline(d) }));
    for (let k = 1; k < rings.length; k++) {
      const A = rings[k - 1], B = rings[k];
      A.o.forEach((p, i) => { const j = (i + 1) % A.o.length, f = 0.9 + rng.next() * 0.2, c = b.far([s.grass[0] * f, s.grass[1] * f, s.grass[2] * f], k === rings.length - 1 ? 1e4 : A.d); t.quad(p, A.o[j], B.o[j], B.o[i], pack(c), GLOW); });
    }
    s.near(b);
  }

  const from = t.n, round = (u: number, r: number, z: number): P3 => [Math.cos(u) * r, Math.sin(u) * r, z];
  // hills, one behind another, each paler. Whole waves only, so that the ends meet
  s.hills.forEach((c, k) => {
    const n = 96, r = 330 + k * 28, h = (i: number) => { const u = (i / n) * Math.PI * 2; return s.tall * (17 + k * 11 + 7 * Math.sin(u * 3 + k * 2) + 5 * Math.sin(u * 7 + k * 5) + 2.5 * Math.sin(u * 17 + k)); };
    for (let i = 0; i < n; i++) {
      const u = (i / n) * Math.PI * 2, w = ((i + 1) / n) * Math.PI * 2, f = 0.95 + rng.next() * 0.1, g = 0.95 + rng.next() * 0.1, m = 0.55;
      t.quad(round(u, r - 14, -12), round(w, r - 14, -12), round(w, r - 6, h(i + 1) * m), round(u, r - 6, h(i) * m), pack(mix(c, s.low, 0.22), f), GLOW);
      t.quad(round(u, r - 6, h(i) * m), round(w, r - 6, h(i + 1) * m), round(w, r, h(i + 1)), round(u, r, h(i)), pack(c, g), GLOW);
    }
  });
  for (let i = 0; i < s.clouds; i++) {
    const u = ((i + rng.next() * 0.8) / s.clouds) * Math.PI * 2, e = 0.17 + rng.next() ** 1.4 * 0.6, big = (0.6 + rng.next() * 0.7) * (0.75 + e), n = rng.int(4, 7), pale = Math.max(0, 0.5 - e);
    // evening ones are drawn out long and thin
    const thin = s.glow ? 0.45 : 1, lit = mix(s.lit, s.low, pale), under = mix(s.under, s.low, pale);
    for (let q = 0; q < n; q++) {
      const x = (q - (n - 1) / 2) / n, w = u + x * 0.2 * big * (s.glow ? 1.9 : 1), size = (1.15 - Math.abs(x) * 1.3) * 38 * big, z = Math.sin(e) * 395 + (size * 0.16 + rng.next() * 4) * thin;
      b.ball(round(w, Math.cos(e) * 395 + rng.next() * 10, z), size * (s.glow ? 1.5 : 1.15), size * 0.55 * thin, (up) => (up < 0 ? under : mix(under, lit, s.glow ? 1 - up * 0.6 : 0.6 + up * 0.4)), 8, true);
    }
  }
  const clear = t.n;
  // the sky itself, clear of the horizon first and then deeper
  const at = [-0.5, 0, 0.07, 0.16, 0.28, 0.45, 0.7, 1.05, Math.PI / 2], n = 40;
  const colour = (e: number, u: number): number => {
    const k = Math.max(0, e), c = k < 0.45 ? mix(s.low, s.mid, k / 0.45) : mix(s.mid, s.high, Math.min(1, (k - 0.45) / 0.6)), g = s.glow, near = g ? (Math.max(0, Math.cos(u - WEST)) ** 3) * Math.exp(-k * 3.2) : 0;
    return pack(g ? [c[0] + g[0] * near, c[1] + g[1] * near, c[2] + g[2] * near] : c);
  };
  for (let k = 1; k < at.length; k++) for (let i = 0; i < n; i++) {
    const u = (i / n) * Math.PI * 2, w = ((i + 1) / n) * Math.PI * 2, P = (e: number, v: number) => round(v, Math.cos(e) * SKY_AT, Math.sin(e) * SKY_AT);
    const c = [[at[k - 1], u], [at[k - 1], w], [at[k], w], [at[k], u]];
    for (const q of [0, 1, 2, 0, 2, 3]) t.vert(P(c[q][0], c[q][1]), colour(c[q][0], c[q][1]), GLOW);
  }
  return [from, clear];
}
