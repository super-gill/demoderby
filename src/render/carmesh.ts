import { Car } from '../sim/car';
import type { PanelId } from '../sim/damage';
import { Vec, clamp } from '../sim/vec';
import { mix, rgb, RGB } from './color';
import { GLOW, NONE, P3, Tris } from './gl';
import { buildCaravan } from './caravan';
import { buildInside } from './inside';
import { buildPair } from './pairs';
import { buildRacingTank } from './racingtank';
import { buildTank } from './tank';

const pack = Tris.pack;
type Fn = (x: number, y: number) => number;

/** changes whenever anything about how the body looks has changed */
export function bodyLook(c: Car) {
  const d = c.damage;
  let h = 0, k = 1;
  const add = (v: number) => { h += v * k; k = k > 1e4 ? 1 : k * 1.37; };
  for (const p of d.deform.cur) { add(p.x); add(p.y); }
  for (const s of d.deform.sag) add(s);
  add(c.aim);
  if (d.squash) { for (const v of d.squash.cabin) add(v); for (const v of d.squash.body) add(v); }
  for (const v of Object.values(d.panel)) add(v > 0 ? 1 : 7);
  if (d.structure.hollow) { for (const v of Object.values(d.panel)) add(Math.round(v * 8)); add(d.spilt); }
  add(Math.round(clamp(d.chassis, 0, 1) * 40)); add(Math.round(clamp(d.engine, 0, 1) * 20)); add(Math.round(d.radiator * 10));
  const L = d.loadout; add(L.cage === 'full' ? 2 : L.cage === 'half' ? 1 : 0); add(L.stripped ? 1 : 0); add(L.fuelCell ? 1 : 0); add(L.radiator === 'relocated' ? 1 : 0); add(L.bullBar ? 1 : 0); add(L.plating === 'full' ? 2 : L.plating === 'doors' ? 1 : 0);
  add(d.fire > 0 ? 3 : 0); add(c.wrecked ? 5 : 0); add(c.controls.brake > 0 ? 9 : 0);
  return h;
}

/** contiguous run of outline vertex indices matching a filter, in ring order (handles wrap-around) */
function run(n: number, f: (i: number) => boolean) {
  let start = -1;
  for (let i = 0; i < n; i++) if (f(i) && !f((i + n - 1) % n)) { start = i; break; }
  const out: number[] = [];
  if (start < 0) return out;
  for (let k = 0; k < n; k++) { const i = (start + k) % n; if (!f(i)) break; out.push(i); }
  return out;
}

/** part of a polygon inside an upright rectangle */
function clipRect(poly: Vec[], x0: number, x1: number, y0: number, y1: number): Vec[] {
  let out = poly;
  const cut = (inside: (p: Vec) => boolean, at: (a: Vec, b: Vec) => Vec) => {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(at(a, b));
    }
  };
  const atX = (x: number) => (a: Vec, b: Vec) => ({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
  const atY = (y: number) => (a: Vec, b: Vec) => ({ x: a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y), y });
  cut((p) => p.x >= x0, atX(x0)); cut((p) => p.x <= x1, atX(x1)); cut((p) => p.y >= y0, atY(y0)); cut((p) => p.y <= y1, atY(y1));
  return out;
}
function within(p: Vec, poly: Vec[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** sorted grid lines: the ones asked for, with more between so no gap is wider than `gap` */
function lines(at: number[], lo: number, hi: number, gap: number) {
  const s = [lo, ...at.filter((v) => v > lo + 0.01 && v < hi - 0.01), hi].sort((a, b) => a - b), out = [lo];
  for (const v of s.slice(1)) {
    const a = out[out.length - 1], n = Math.ceil((v - a) / gap);
    if (v - a < 0.005) continue;
    for (let i = 1; i <= n; i++) out.push(a + ((v - a) * i) / n);
  }
  return out;
}

/**
 * A sheet of metal over an outline, cut into small tiles so it can follow dents. Tiles with a `sink` lie that
 * far below the sheet with upright walls round them: a load bed, or the hole where a bonnet was. `col` gives a tile
 * one colour, or a function that shades it from corner to corner; NONE leaves it out. `wall` can say the same of each wall.
 */
function sheet(T: Tris, poly: Vec[], xs: number[], ys: number[], put: (x: number, y: number, z: number) => P3, z: Fn, col: (x: number, y: number) => number | Fn, sink: Fn = () => 0, walls: number | Fn = 0) {
  const nodeIn = xs.map((x) => ys.map((y) => within({ x, y }, poly)));
  const deep = (i: number, j: number) => (i < 0 || j < 0 || i > xs.length - 2 || j > ys.length - 2 ? 0 : sink((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2));
  const at = (x: number, y: number, s: number) => put(x, y, z(x, y) - s);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x0 = xs[i], x1 = xs[i + 1], y0 = ys[j], y1 = ys[j + 1];
    const whole = nodeIn[i][j] && nodeIn[i + 1][j] && nodeIn[i][j + 1] && nodeIn[i + 1][j + 1];
    const s = deep(i, j), c = col((x0 + x1) / 2, (y0 + y1) / 2);
    const ps = clipRect(poly, x0, x1, y0, y1);
    if (ps.length > 2 && c !== NONE) {
      const w = ps.map((p) => at(p.x, p.y, s)), q = ps.map((p) => (typeof c === 'number' ? c : c(p.x, p.y)));
      for (let k = 1; k < w.length - 1; k++) { T.vert(w[0], q[0]); T.vert(w[k], q[k]); T.vert(w[k + 1], q[k + 1]); }
    }
    if (!whole) continue;
    const sx = deep(i + 1, j), sy = deep(i, j + 1);
    const side = (x: number, y: number, put: (col: number) => void) => { const w = typeof walls === 'number' ? walls : walls(x, y); if (w !== NONE) put(w); };
    if (sx !== s) side(x1, (y0 + y1) / 2, (wall) => T.quad(at(x1, y0, s), at(x1, y1, s), at(x1, y1, sx), at(x1, y0, sx), wall));
    if (sy !== s) side((x0 + x1) / 2, y1, (wall) => T.quad(at(x0, y1, s), at(x1, y1, s), at(x1, y1, sy), at(x0, y1, sy), wall));
    // the near edge of a hole that starts at the first tile
    if (i && deep(i - 1, j) !== s && !(nodeIn[i - 1][j] && nodeIn[i - 1][j + 1])) side(x0, (y0 + y1) / 2, (wall) => T.quad(at(x0, y0, s), at(x0, y1, s), at(x0, y1, 0), at(x0, y0, 0), wall));
  }
}

/** a tyre, or any short drum lying on its side: O the hub, A along the axle, F and U across it */
export function drum(T: Tris, O: P3, F: P3, U: P3, A: P3, R: number, half: number, tyre: number, side: number, hub: number, N = 12) {
  const ring = (y: number, r: number) => Array.from({ length: N }, (_, k) => {
    const t = (k / N) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
    return [0, 1, 2].map((i) => O[i] + F[i] * c + U[i] * s + A[i] * y);
  });
  const a = ring(-half, R), b = ring(half, R);
  T.loft(a, b, () => tyre);
  for (const e of [-1, 1]) { T.fan(e < 0 ? a : b, side); T.fan(ring(e * (half + 0.012), R * 0.58), hub); }
}

/** One ordinary wheel lying along its axle (local y), for vehicles whose wheels each go their own way. A bar across the rim shows it turning */
export function buildWheel(T: Tris, c: Car) {
  const R = c.model.wheelRadius, rim = pack(c.wrecked ? [60, 55, 50] : [150, 150, 155]), bar = pack(c.wrecked ? [40, 38, 36] : [96, 96, 102]);
  drum(T, [0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], R, 0.135, pack([26, 26, 28]), pack([34, 34, 36]), rim);
  for (const y of [-0.137, 0.137]) for (const [x, z] of [[1, 0], [0, 1]]) T.rod([-x * R * 0.55, y, -z * R * 0.55], [x * R * 0.55, y, z * R * 0.55], 0.05, bar);
}

/** A monster truck tyre lying along its axle (local y), spinning about it. `smear` 0..1 blurs the lugs at speed. */
export function buildBigTyre(T: Tris, c: Car, smear: number) {
  const m = c.model, R = m.wheelRadius, h = m.monster!.tyreWidth / 2, N = 24;
  const mid: RGB = [41, 40, 40], lug = pack(mix([58, 56, 54], mid, smear)), gap = pack(mix([24, 24, 26], mid, smear));
  const ring = (y: number, r: number, ph = 0) => Array.from({ length: N }, (_, k) => { const t = (k / N) * Math.PI * 2 + ph; return [Math.cos(t) * r, y, Math.sin(t) * r]; });
  const prof: [number, number, number][] = [[-h, R * 0.86, 0.13], [-h * 0.72, R, 0.13], [0, R, 0], [h * 0.72, R, 0.13], [h, R * 0.86, 0.13]];
  const rings = prof.map(([y, r, ph]) => ring(y, r, ph));
  for (let q = 0; q < 4; q++) {
    T.loft(rings[q], rings[q + 1], (k) => (k % 2 ? lug : gap));
    if (smear > 0.6) continue;
    // the lugs stand up off the tyre, so its outline is knobbly
    const [ya, ra, pa] = prof[q], [yb, rb, pb] = prof[q + 1], up = 0.05 * (1 - smear);
    const A = ring(ya, ra + up, pa), B = ring(yb, rb + up, pb);
    for (let k = 1; k < N; k += 2) {
      const j = (k + 1) % N;
      T.quad(A[k], A[j], B[j], B[k], lug);
      T.quad(rings[q][k], A[k], B[k], rings[q + 1][k], gap); T.quad(rings[q][j], A[j], B[j], rings[q + 1][j], gap);
      T.quad(rings[q][k], rings[q][j], A[j], A[k], gap); T.quad(rings[q + 1][k], rings[q + 1][j], B[j], B[k], gap);
    }
  }
  const silver: RGB = c.wrecked ? [60, 55, 50] : [205, 205, 208], dish: RGB = [122, 122, 127];
  for (const e of [-1, 1]) {
    // sidewall, then a rim set back into it with spokes across
    const wall = ring(e * h, R * 0.86), lip = ring(e * h, R * 0.54), well = ring(e * (h - 0.16), R * 0.46);
    T.loft(wall, lip, () => pack([36, 36, 38]));
    T.loft(lip, well, () => pack(silver, 0.95));
    T.fan(well, pack(mix([70, 70, 76], dish, smear)));
    const hub = ring(e * (h - 0.06), R * 0.12), out = ring(e * (h - 0.1), R * 0.47);
    if (smear < 0.95) for (let k = 0; k < N; k += 4) T.rod(hub[k], out[k], 0.1, pack(mix(silver, dish, smear)));
    const cap = ring(e * (h - 0.02), R * 0.16);
    T.loft(cap, ring(e * (h - 0.16), R * 0.16), () => pack(rgb(c.color), 0.8));
    T.fan(cap, pack(rgb(c.color)));
  }
}

/**
 * The whole body in the car's own frame (x forward, y right, z up from the ground it stands on), with every dent,
 * missing panel and flattened patch it has.
 */
export function buildBody(T: Tris, c: Car) {
  if (c.model.trailer) {
    const m = c.model, sq = c.damage.squash;
    return buildCaravan(T, c, (x, y, z) => [x, y, sq ? sq.warp(x, y, z, m.rideHeight + m.bodyHeight) : z]);
  }
  if (c.model.cls === 'tank') {
    const m = c.model, sq = c.damage.squash, waist = m.rideHeight + m.bodyHeight;
    return (m.make ? buildPair : m.open ? buildRacingTank : buildTank)(T, c, bolted(c, (x, y, z) => [x, y, sq ? sq.warp(x, y, z, waist) : z]), waist + m.cabinHeight);
  }
  const d = c.damage, df = d.deform, m = c.model, hl = df.hl, hw = df.hw, sq = d.squash;
  const wreck = c.wrecked, wear = 1 - Math.min(d.chassis, 1);
  let body = mix(rgb(c.color), [45, 38, 32], wear * 0.4);
  if (wreck) body = mix(body, [25, 22, 20], 0.6);
  const metal: RGB = wreck ? [40, 36, 34] : [128, 122, 116];
  const inner: RGB = wreck ? [26, 24, 22] : [62, 58, 54], cabinDark: RGB = [24, 23, 24], black: RGB = [0, 0, 0];
  const floor: RGB = wreck ? [20, 19, 18] : [52, 50, 49], trim: RGB = wreck ? [24, 22, 21] : [74, 70, 66], cwh = m.width / 2 - m.shoulder - m.cabinInset;
  const waist = m.rideHeight + m.bodyHeight;
  const W = (x: number, y: number, z: number): P3 => [x, y, sq ? sq.warp(x, y, z, waist) : z];
  const cf = m.cabinFront, cr = m.cabinRear, zs = m.rideHeight, zt = waist;
  const shape = df.cur, n = shape.length, nrm = df.inward, intr = shape.map((_, i) => df.intrusion(i));
  const drop = (x: number) => (x > hl * 0.4 ? m.noseDrop * Math.pow((x - hl * 0.4) / (hl * 0.6), 1.4) : x < -hl * 0.5 ? m.tailDrop * Math.pow((-x - hl * 0.5) / (hl * 0.5), 1.4) : 0);
  // crushed ends tent upward like a folded bonnet, crushed sides sag
  const sag = df.sag.map((s, i) => s * (Math.abs(df.base[i].x) > hl * 0.6 ? -1.3 : 1));
  const inset = (i: number, a: number): Vec => ({ x: shape[i].x + nrm[i].x * a, y: shape[i].y + nrm[i].y * a });
  const nearest = (x: number, y: number) => { let k = 0, bd = 1e9; df.base.forEach((q, j) => { const e = (q.x - x) ** 2 + (q.y - y) ** 2; if (e < bd) { bd = e; k = j; } }); return k; };

  // --- lower body and shoulder ---
  const ring0 = shape.map((_, i) => { const p = inset(i, 0.07); return W(p.x, p.y, zs); });
  const ring1 = shape.map((p) => W(p.x, p.y, zs + 0.1));
  const ring2 = shape.map((p, i) => W(p.x, p.y, zt - m.shoulder - drop(p.x) - sag[i]));
  const edge = shape.map((_, i) => inset(i, m.shoulder));
  const ring3 = edge.map((p, i) => W(p.x, p.y, zt - drop(p.x) - sag[i]));
  const hatch = !m.bed && cr + hl < 0.6; // tailgate rather than a boot lid
  const tubes = !!d.structure.tubes;
  /** over a frame of tubes a lost panel leaves a gap you can see the frame through */
  const gone = (i: number) => {
    const a = df.base[i], b = df.base[(i + 1) % n], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, pid = d.panelAt(x, y);
    if (pid?.startsWith('door')) return !d.attached(pid);
    if (!tubes) return hatch && x < -hl * 0.85 && Math.abs(y) < hw * 0.8 && !d.attached('boot');
    return !d.attached(x > cf ? (Math.abs(y) > hw * 0.7 ? (y < 0 ? 'wingL' : 'wingR') : 'bonnet') : 'boot');
  };
  const panelCol = (i: number, lower: boolean): RGB => {
    const a = df.base[i], b = df.base[(i + 1) % n], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const pid = d.panelAt(x, y), e = Math.max(intr[i], intr[(i + 1) % n]);
    if (pid?.startsWith('wing') && !d.attached(pid)) return inner;
    if (lower && x > hl * 0.88 && Math.abs(y) < hw * m.grille && e < 0.2) return wreck ? [20, 20, 20] : [36, 36, 38];
    return e > 0.04 ? mix(body, metal, Math.min(0.75, e * 1.6)) : body;
  };
  if (!tubes) T.fan(ring0, pack([44, 41, 39]));
  T.loft(ring0, ring1, (i) => (tubes && gone(i) ? NONE : pack(body, 0.55)));
  T.loft(ring1, ring2, (i) => (gone(i) ? NONE : pack(panelCol(i, true))));
  T.loft(ring2, ring3, (i) => (gone(i) ? NONE : pack(panelCol(i, false))));

  // --- bonnet, deck and load bed: one sheet that meets the shoulder exactly and creases where it is crushed ---
  const blend = (v: number[]) => (x: number, y: number) => {
    let s = 0, w = 0;
    for (let i = 0; i < n; i++) { const q = 1 / ((edge[i].x - x) ** 2 + (edge[i].y - y) ** 2 + 1e-5) ** 2; s += v[i] * q; w += q; }
    return s / w;
  };
  const hurt = intr.some((v) => v > 0.02), sagAt = hurt ? blend(sag) : () => 0;
  /** how crumpled the sheet is at a point, dying away from the dent; and which way the metal was pushed there */
  const dentAt: Fn = (x, y) => {
    let e = 0;
    if (hurt) for (let i = 0; i < n; i++) if (intr[i] > 0.03) e = Math.max(e, intr[i] * Math.exp(-((edge[i].x - x) ** 2 + (edge[i].y - y) ** 2) / (0.2 + intr[i] * 0.6)));
    return e;
  };
  const bonnetOff = !d.attached('bonnet'), bootOff = !d.attached('boot'), bootDeck = !m.bed && !hatch;
  const bed = (x: number, y: number) => !!m.bed && x > -hl + 0.16 && x < cr - 0.1 && Math.abs(y) < hw - 0.18;
  /** open from the floor up to the roof, so you can see in */
  const inCab = (x: number, y: number) => x > cr + 0.1 && x < cf - 0.1 && Math.abs(y) < cwh - 0.1;
  const bay = (x: number, y: number) => bonnetOff && !tubes && x > cf + 0.12 && x < hl - 0.12 && Math.abs(y) < hw - 0.2;
  const boot = (x: number, y: number) => bootDeck && bootOff && x > -hl + 0.14 && x < cr - 0.12 && Math.abs(y) < hw - 0.22;
  const sink: Fn = (x, y) => (inCab(x, y) ? m.bodyHeight - 0.09 : bed(x, y) ? 0.36 : bay(x, y) ? 0.42 : boot(x, y) ? 0.34 : 0);
  const stripeEnd = m.bed ? cr : -hl, stripe = mix(body, wreck ? black : [255, 255, 255], wreck ? 0.25 : 0.75);
  const xs = lines([cr + 0.1, cf - 0.1, -hl + 0.14, -hl + 0.16, cr - 0.12, cr - 0.1, cr - 0.08, cf + 0.08, cf + 0.12, hl - 0.12], -hl - 0.05, hl + 0.05, m.cls === 'coach' ? 0.5 : hurt ? 0.15 : 0.32);
  const ys = lines([cwh - 0.1, 0.1 - cwh, -0.22, -0.07, 0.07, 0.22, hw - 0.22, 0.22 - hw, hw - 0.18, 0.18 - hw], -hw - 0.05, hw + 0.05, hurt && m.cls !== 'coach' ? 0.2 : 0.4);
  // folds run across the way it was hit: along the car's width at the ends, along its length at the sides. Only at
  // grid points, so the rim still meets the shoulder
  const key = (x: number, y: number) => Math.round(x * 1e3) * 1e5 + Math.round(y * 1e3), node = new Set<number>();
  if (hurt) for (const x of xs) for (const y of ys) node.add(key(x, y));
  const deckZ: Fn = (x, y) => {
    const z = zt - drop(x) - sagAt(x, y);
    if (!hurt || !node.has(key(x, y))) return z;
    const end = Math.abs(x) > hl * 0.45, wave = end ? Math.sin(x * 13 + Math.sin(y * 4) * 0.9) : Math.sin(y * 13 + Math.sin(x * 4) * 0.9);
    return z + wave * Math.min(0.075, dentAt(x, y) * 0.16);
  };
  sheet(T, edge, xs, ys, W, deckZ, (x, y) => {
    if (inCab(x, y)) return pack(floor);
    if (tubes && (x > cf ? bonnetOff : x < cr ? bootOff : !d.attached('roof'))) return NONE;
    if (bed(x, y)) return pack(body, bootOff && x < -hl + 0.4 ? 0.2 : 0.55);
    if (bay(x, y) || boot(x, y)) return pack(cabinDark);
    if (Math.abs(x - cf - 0.1) < 0.02 || (bootDeck && Math.abs(x - cr + 0.1) < 0.02)) return pack(body, 0.8);
    const base = Math.abs(y) > 0.07 && Math.abs(y) < 0.22 && x > stripeEnd ? stripe : body;
    return hurt ? (u, v) => pack(mix(base, metal, Math.min(0.65, Math.max(0, dentAt(u, v) - 0.05) * 1.2))) : pack(base);
  }, sink, (x, y) => {
    if (x > cr + 0.05 && x < cf - 0.05 && Math.abs(y) < cwh) return x > d.cab.door && !d.attached(y < 0 ? 'doorL' : 'doorR') && Math.abs(y) > cwh - 0.15 || (tubes && !d.attached('roof')) ? NONE : pack(trim);
    if (tubes && (x > cf ? bonnetOff : x < cr && bootOff)) return NONE;
    return pack(bonnetOff || bootOff ? mix(body, black, 0.6) : body, m.bed ? 0.7 : 1);
  });
  if (d.loadout.engineTune === 'hot' && !bonnetOff && hl - cf > 0.7) {
    const x = cf + (hl - cf) * 0.3, z = zt - drop(x);
    T.box(W, x, x + Math.min(0.7, (hl - cf) * 0.45), -0.28, 0.28, z - 0.05, z + 0.1, pack([28, 28, 30]));
  }
  if (boot((cr - hl) / 2, 0)) drum(T, W((cr - hl) / 2, 0, zt - 0.28), [1, 0, 0], [0, 1, 0], [0, 0, 1], Math.max(0.12, Math.min(0.3, (cr + hl) / 2 - 0.2)), 0.07, pack([44, 44, 46]), pack([44, 44, 46]), pack([90, 90, 94]));

  // --- bumpers, lamps ---
  const bumperCol: RGB = wreck ? [30, 30, 30] : m.bumper === 'chrome' ? [196, 196, 200] : m.bumper === 'bar' ? [72, 72, 76] : [40, 40, 43];
  for (const end of [1, -1]) {
    if (!d.attached(end > 0 ? 'bumperF' : 'bumperR')) continue;
    const ids = run(n, (i) => df.base[i].x * end > hl * 0.8);
    if (ids.length < 2) continue;
    const bar = end > 0 && d.loadout.bullBar, out = bar ? 0.16 : m.bumper === 'bar' ? 0.07 : 0.045;
    const z0 = zs + 0.02, z1 = zs + (bar ? 0.45 : m.bumper === 'bar' ? 0.26 : 0.2);
    const line = (o: number, z: number) => ids.map((i) => { const p = inset(i, -o); return W(p.x, p.y, z); });
    const col = pack(bar ? [80, 80, 84] : bumperCol), lo = line(out, z0), hi = line(out, z1);
    T.loft(lo, hi, () => col, false); T.loft(line(-0.02, z1), hi, () => col, false); T.loft(line(-0.02, z0), lo, () => col, false);
  }
  if (!wreck) for (const [x, y] of [[hl, -hw * 0.62], [hl, hw * 0.62], [-hl, -hw * 0.62], [-hl, hw * 0.62]]) {
    // the outline's points on this end either side of it, and the place between them, so both lamps sit the same way in
    const [i, j] = df.base.map((q, i) => ({ i, d: Math.abs(q.y - y) + (q.x * Math.sign(x) > hl * 0.8 ? 0 : 9) })).sort((a, b) => a.d - b.d).slice(0, 2).map((q) => q.i);
    const u = clamp((y - df.base[i].y) / (df.base[j].y - df.base[i].y || 1), 0, 1), mid = (f: (k: number) => number) => f(i) + (f(j) - f(i)) * u;
    const p = { x: mid((k) => shape[k].x), y: mid((k) => shape[k].y) }, e = Math.sign(x), z = zt - m.shoulder - drop(p.x) - mid((k) => sag[k]);
    if (Math.max(intr[i], intr[j]) > 0.15 || (tubes && !d.attached(x > 0 ? 'bonnet' : 'boot'))) continue;
    const col: RGB = x > 0 ? [255, 246, 200] : c.controls.brake > 0 ? [255, 48, 32] : [150, 28, 20];
    T.box(W, Math.min(p.x - e * 0.1, p.x + e * 0.025), Math.max(p.x - e * 0.1, p.x + e * 0.025), p.y - 0.16, p.y + 0.16, z - 0.17, z + 0.01, pack(col), x > 0 || c.controls.brake > 0 ? GLOW : undefined);
  }

  // --- steel welded on: plates over the doors, or rails all the way round with posts between them. It dents with the body ---
  const weld = d.loadout.plating;
  if (weld === 'doors' || weld === 'full') {
    const steel = pack(wreck ? [44, 40, 38] : [134, 128, 122]), seam = pack(wreck ? [34, 31, 29] : [98, 84, 74]), at = (i: number, o: number, z: number) => { const p = inset(i % n, -o); return W(p.x, p.y, z); };
    const strip = (i: number, z0: number, z1: number, o: number, col: number) => {
      const a = i, b = i + 1;
      T.quad(at(a, o, z0), at(b, o, z0), at(b, o, z1), at(a, o, z1), col); T.quad(at(a, o, z1), at(b, o, z1), at(b, 0, z1), at(a, 0, z1), col); T.quad(at(a, o, z0), at(b, o, z0), at(b, 0, z0), at(a, 0, z0), col);
    };
    const high = zt - m.shoulder - 0.03, arch = (i: number) => [0, 1, 2, 3].some((k) => { const q = c.wheelBase(k); return Math.abs((df.base[i].x + df.base[(i + 1) % n].x) / 2 - q.x) < m.wheelRadius + 0.12 && df.base[i].y * q.y > 0 && Math.abs(df.base[i].y) > hw * 0.8; });
    for (let i = 0; i < n; i++) {
      const pid = d.panelAt((df.base[i].x + df.base[(i + 1) % n].x) / 2, (df.base[i].y + df.base[(i + 1) % n].y) / 2);
      if (weld === 'doors') { if (pid?.startsWith('door') && d.attached(pid) && !arch(i)) { strip(i, zs + 0.12, high - 0.06, 0.03, steel); strip(i, zs + 0.1, zs + 0.14, 0.04, seam); strip(i, high - 0.08, high - 0.04, 0.04, seam); } continue; }
      strip(i, high - drop(shape[i].x) - 0.12, high - drop(shape[i].x), 0.07, steel);
      if (arch(i)) continue;
      strip(i, zs + 0.1, zs + 0.2, 0.07, steel);
      if (i % 3 === 0) { const j = (i + 1) % n, mid = (o: number, z: number, t: number) => { const a = at(i, o, z), b = at(j, o, z); return a.map((q, k) => q + (b[k] - q) * t); }; T.quad(mid(0.075, zs + 0.1, 0.3), mid(0.075, zs + 0.1, 0.7), mid(0.075, high - drop(shape[i].x), 0.7), mid(0.075, high - drop(shape[i].x), 0.3), seam); }
    }
  }

  // --- wheel arches: a dark opening on the skin, with the tyre standing just proud of it ---
  if (!c.truck) for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1, wl = c.wheelLocal(i), wb = c.wheelBase(i), y = shape[nearest(wb.x, side * hw)].y + side * 0.012;
    const R = m.wheelRadius + 0.07, top = zt - m.shoulder - 0.06;
    const arc = Array.from({ length: 13 }, (_, s) => { const t = (s / 12) * Math.PI; return W(wl.x + Math.cos(t) * R, y, clamp(m.wheelRadius + Math.sin(t) * R, zs, top)); });
    T.fan(arc, pack([16, 15, 15]));
    const lip = arc.map((p) => [p[0], p[1] + side * 0.03, p[2]]), up = lip.map((p) => [wl.x + (p[0] - wl.x) * 1.09, p[1], p[2] + 0.035]);
    T.loft(lip, up, () => pack(mix(body, black, 0.3)), false);
    T.loft(arc, lip, () => pack(mix(body, black, 0.5)), false);
  }

  // --- what shows through the holes ---
  if (d.loadout.cage !== 'none') for (const side of [-1, 1]) {
    if (d.attached(side < 0 ? 'doorL' : 'doorR')) continue;
    const x0 = d.cab.door + 0.1, x1 = cf - 0.05, bar = pack([170, 170, 168]);
    const P = (x: number, z: number) => W(x, shape[nearest(x, side * hw)].y + side * 0.03, z);
    const seg = (xa: number, za: number, xb: number, zb: number) => { for (let s = 0; s < 3; s++) T.rod(P(xa + ((xb - xa) * s) / 3, za + ((zb - za) * s) / 3), P(xa + ((xb - xa) * (s + 1)) / 3, za + ((zb - za) * (s + 1)) / 3), 0.07, bar); };
    seg(x0, zs + 0.2, x1, zs + 0.2); seg(x0, zt - 0.12, x1, zt - 0.12);
    if (d.loadout.cage === 'full') { seg(x0, zs + 0.2, x1, zt - 0.12); seg(x0, zt - 0.12, x1, zs + 0.2); }
  }
  if (bonnetOff && d.layout === 'nose' && !tubes) {
    // the bay is only as long as what is left of the nose: everything in it gets shoved back toward the firewall
    let nose = hl;
    for (let i = 0; i < n; i++) if (df.base[i].x > 0 && Math.abs(shape[i].y) < 0.6) nose = Math.min(nose, shape[i].x);
    const x0 = cf + 0.2, x1 = Math.max(x0 + 0.25, Math.min(hl - 0.3, nose - 0.2)), len = x1 - x0;
    const L = Math.min(0.85, len * 0.62, len - 0.1), ex = x0 + L / 2 + 0.02;
    const eng: RGB = d.fire > 0 ? [190, 90, 30] : mix([122, 120, 116], [42, 32, 26], 1 - Math.max(0, d.engine));
    if (d.loadout.radiator !== 'relocated' && x1 - ex - L / 2 > 0.1) T.box(W, x1 - 0.08, x1, -hw + 0.32, hw - 0.32, zt - 0.4, zt - 0.08, pack(mix([168, 118, 62], [60, 44, 30], 1 - d.radiator)));
    T.box(W, ex - L / 2, ex + L / 2, -0.34, 0.34, zt - 0.4, zt - 0.06, pack(eng));
    T.box(W, ex - L * 0.3, ex + L * 0.3, -0.18, 0.18, zt - 0.06, zt + 0.04, pack(eng, 0.7));
  }
  if (m.bus && bootOff) {
    // engine cover gone: the block looks out of the tail
    const x = shape[nearest(-hl, 0)].x, eng = d.fire > 0 ? [190, 90, 30] : mix([122, 120, 116], [42, 32, 26], 1 - Math.max(0, d.engine));
    T.box(W, x - 0.05, x + 0.2, -0.5, 0.5, zs + 0.25, zt - 0.2, pack(eng as RGB));
    T.box(W, x - 0.07, x + 0.2, 0.58, 0.95, zs + 0.3, zt - 0.25, pack(mix([168, 118, 62], [60, 44, 30], 1 - d.radiator)));
  }
  if (m.spare && !bootOff) {
    const r = m.wheelRadius;
    drum(T, W(shape[nearest(-hl, 0)].x - 0.12, 0, Math.max(zs + r * 0.8, zs + m.bodyHeight * 0.5)), [0, 1, 0], [0, 0, 1], [1, 0, 0], r, 0.1, pack([26, 26, 28]), pack([30, 30, 32]), pack([120, 120, 124]), 14);
  }

  // --- cabin: rounded footprint lofted up to a roof pulled in by the screen rakes ---
  const roofF = cf - m.rakeFront, roofR = cr + m.rakeRear;
  const caged = Math.max(0.62, d.structure.keeps);
  const zr = zt + m.cabinHeight * (caged + (1 - caged) * Math.max(0, d.chassis));
  const shove = (q: Vec): Vec => {
    let sx = 0, sy = 0, sw = 0;
    for (let i = 0; i < n; i++) {
      if (intr[i] < 0.02) continue;
      const b = df.base[i], w = Math.exp(-((b.x - q.x) ** 2 + (b.y - q.y) ** 2) / 0.7);
      sx += (shape[i].x - b.x) * w; sy += (shape[i].y - b.y) * w; sw += w;
    }
    const k = sw > 0 ? (Math.min(1, sw) / sw) * 0.75 : 0;
    return { x: q.x + sx * k, y: q.y + sy * k };
  };
  const rad = Math.min(0.3, (cf - cr) / 4), foot: Vec[] = [], steps = Math.max(2, Math.ceil((cf - cr - 2 * rad) / 0.1));
  ([[cf - rad, -cwh + rad, -Math.PI / 2], [cf - rad, cwh - rad, 0], [cr + rad, cwh - rad, Math.PI / 2], [cr + rad, -cwh + rad, Math.PI]] as const).forEach(([x, y, a0], ci) => {
    for (let k = 0; k <= 3; k++) { const t = a0 + (k / 3) * (Math.PI / 2); foot.push({ x: x + Math.cos(t) * rad, y: y + Math.sin(t) * rad }); }
    // long sides get extra points so pillars and door openings can be coloured
    if (ci % 2) for (let s = 1; s < steps; s++) { const u = ((cf - cr - 2 * rad) * s) / steps; foot.push(ci === 1 ? { x: cf - rad - u, y: cwh } : { x: cr + rad + u, y: -cwh }); }
  });
  const base = foot.map(shove), roof = foot.map((p) => shove({ x: roofR + ((p.x - cr) / (cf - cr)) * (roofF - roofR), y: p.y * (1 - m.tumble / cwh) }));
  const pillar = 0.09;
  /** the metal between the windows. The glass itself is out: it is the first thing to go before a derby */
  const glassCol = (i: number): RGB | null => {
    const a = foot[i], b = foot[(i + 1) % foot.length];
    if (Math.abs(a.y) < cwh - 1e-3 || Math.abs(b.y) < cwh - 1e-3) {
      // the middle of each rounded corner is a pillar
      const u = Math.abs((a.y + b.y) / 2) - cwh + rad, v = Math.abs((a.x + b.x) / 2 - (cf + cr) / 2) - (cf - cr) / 2 + rad;
      return u > rad * 0.6 && v > rad * 0.6 && !(bootOff && hatch && a.x < cr + rad) ? body : null;
    }
    const x = (a.x + b.x) / 2, frac = (x - cr) / (cf - cr), near = (p: number) => Math.abs(frac - p) * (cf - cr) < pillar;
    if (!d.attached(a.y < 0 ? 'doorL' : 'doorR') && x > d.cab.door) return null;
    if (m.glassFrom !== undefined && (frac < m.glassFrom || near(m.glassFrom))) return body;
    return m.pillars?.some(near) ? body : null;
  };
  const g1 = roof.map((p) => W(p.x, p.y, zr - 0.07));
  const roofOff = !d.attached('roof');
  if (!roofOff) T.loft(base.map((p) => W(p.x, p.y, zt - drop(p.x) - 0.06)), g1, (i) => { const c = glassCol(i); return c ? pack(c) : NONE; });
  buildInside(T, c, (x, y, z) => { const q = shove({ x, y }); return W(q.x, q.y, z); }, zr);
  const rcx = (roofF + roofR) / 2, rw = cwh - m.tumble;
  if (!roofOff) {
  T.loft(g1, roof.map((p) => W(p.x, p.y, zr)), () => pack(body));
  const span = (k: 'x' | 'y', s: number) => s * Math.max(...roof.map((p) => p[k] * s));
  const rx = lines([], span('x', -1), span('x', 1), 0.4), ry = lines([], span('y', -1), span('y', 1), 0.45);
  sheet(T, roof, rx, ry, W, () => zr, () => pack(mix(body, [255, 255, 255], 0.06)));

  // roof number on its white disc
  const disc = Math.max(0.2, Math.min(0.62, rw - 0.08, (roofF - roofR) / 2 - 0.05));
  sheet(T, Array.from({ length: 16 }, (_, k) => ({ x: rcx + Math.cos(k * 0.3927) * disc, y: Math.sin(k * 0.3927) * disc })), rx, ry, W, () => zr + (sq ? 0.03 : 0.012), () => pack(wreck ? [68, 68, 68] : [244, 240, 230]));
  const digits = String(c.number), dw = disc * (digits.length > 1 ? 0.76 : 0.95), dh = dw * 1.5;
  [...digits].forEach((g, i) => {
    const y0 = (i - digits.length / 2) * dw, u = +g / 10, z = zr + (sq ? 0.05 : 0.02), ink = pack([17, 17, 17]);
    const p = [W(rcx + dh / 2, y0, z), W(rcx + dh / 2, y0 + dw, z), W(rcx - dh / 2, y0 + dw, z), W(rcx - dh / 2, y0, z)], uv = [[u, 0], [u + 0.1, 0], [u + 0.1, 1], [u, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) T.vert(p[k], ink, uv[k][0], uv[k][1], wreck ? 0.27 : 0.95);
  });
  }
  if (m.roofRails) for (const side of [-1, 1]) T.rod(W(roofR + 0.15, side * (rw - 0.1), zr + 0.07), W(roofF - 0.15, side * (rw - 0.1), zr + 0.07), 0.07, pack(wreck ? [30, 30, 30] : [44, 44, 46]));

  if (m.cls === 'trophy') return trophyTrim(T, c, W, zr);
  if (!c.truck) return;
  // --- monster truck trimmings: roof lamps, exhaust stacks behind the cab, jagged stripe down the side ---
  if (!wreck && !roofOff) for (const y of [-0.6, -0.2, 0.2, 0.6]) if (!sq || sq.cabinAt(roofF - 0.15, y) > 0.94) T.box(W, roofF - 0.22, roofF - 0.05, y - 0.13, y + 0.13, zr, zr + 0.2, pack([255, 232, 140]), GLOW);
  for (const y of [-0.62, 0.62]) { T.rod(W(cr - 0.2, y, zt - 0.1), W(cr - 0.2, y, zr + 0.25), 0.13, pack([190, 190, 196])); T.rod(W(cr - 0.2, y, zr + 0.25), W(cr - 0.38, y, zr + 0.4), 0.13, pack([190, 190, 196])); }
  const paint = pack(wreck ? [50, 46, 42] : [245, 236, 214]), teeth = 18, xa = hl - 0.4, xb = -hl + 0.3;
  for (const side of [-1, 1]) {
    const P = (k: number, z: number) => { const x = xa + ((xb - xa) * k) / teeth; return W(x, blendY(x, side) + side * 0.015, zs + z); };
    for (let k = 0; k < teeth; k++) if (d.attached(partAt(xa + ((xb - xa) * (k + 0.5)) / teeth, side))) T.quad(P(k, 0.11), P(k + 1, 0.11), P(k + 1, (k + 1) % 2 ? 0.42 : 0.2), P(k, k % 2 ? 0.42 : 0.2), paint);
  }
  function partAt(x: number, side: number): PanelId { return x > cf ? (side < 0 ? 'wingL' : 'wingR') : x > d.cab.door ? (side < 0 ? 'doorL' : 'doorR') : 'boot'; }
  /** how far out the side is at a point along it, dents included */
  function blendY(x: number, side: number) {
    for (let i = 0; i < n; i++) {
      const a = shape[i], b = shape[(i + 1) % n];
      if (df.base[i].y * side < hw * 0.7 || df.base[(i + 1) % n].y * side < hw * 0.7) continue;
      if ((a.x - x) * (b.x - x) <= 0 && a.x !== b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    }
    return shape[nearest(x, side * hw)].y;
  }
}

/** things bolted to the body go with the dents in it. `V` puts a point of it where the flattening has left it */
function bolted(c: Car, V: (x: number, y: number, z: number) => P3) {
  const df = c.damage.deform, bent = df.cur.some((_, i) => df.intrusion(i) > 0.02);
  return (x: number, y: number, z: number): P3 => {
    if (!bent) return V(x, y, z);
    let sx = 0, sy = 0, sw = 0.05;
    df.base.forEach((b, i) => { const w = Math.exp(-((b.x - x) ** 2 + (b.y - y) ** 2) / 0.18); sx += (df.cur[i].x - b.x) * w; sy += (df.cur[i].y - b.y) * w; sw += w; });
    return V(x + sx / sw, y + sy / sw, z);
  };
}

/** what makes a pickup a trophy truck: high wide wings standing clear of the wheels, skid plate, light bar, and a cage at the back full of spare tyres */
function trophyTrim(T: Tris, c: Car, V: (x: number, y: number, z: number) => P3, zr: number) {
  const W = bolted(c, V);
  const m = c.model, wreck = c.wrecked, hl = m.length / 2, hw = m.width / 2, wy = m.monster!.wheelY, zs = m.rideHeight, zt = zs + m.bodyHeight, R = m.wheelRadius;
  const paint = mix(rgb(c.color), [30, 26, 24], wreck ? 0.65 : 0), body = pack(paint), dark = pack(mix(paint, [0, 0, 0], 0.45)), white = pack(wreck ? [80, 76, 72] : [246, 240, 226]);
  const tube = pack(wreck ? [40, 38, 36] : [228, 226, 220]), alloy = pack(wreck ? [60, 58, 56] : [186, 188, 194]), black = pack([24, 24, 26]);
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1, front = i < 2, x = c.wheelBase(i).x, y0 = s * (hw - 0.08), y1 = s * (wy + 0.2);
    if (!c.damage.attached(!front ? 'boot' : s < 0 ? 'wingL' : 'wingR')) continue;
    // an arch over the wheel at full bump, thicker at its rim, running down to the sill at both ends
    const n = 8, r = R + 0.36, rise = front ? 0.62 : 0.72, arc = (y: number, grow: number, drop = 0) => Array.from({ length: n + 1 }, (_, k) => {
      const t = -0.12 + (k / n) * (Math.PI + 0.24);
      return W(x + Math.cos(t) * (r + grow), y, zs + 0.06 + Math.max(-0.05, Math.sin(t)) * (rise + grow) - drop);
    });
    T.loft(arc(y0, 0.05), arc(y1, 0, 0.03), (k) => (k === 3 || k === 4 ? white : body), false);
    T.loft(arc(y0, 0), arc(y1, -0.05, 0.03), () => dark, false);
    T.loft(arc(y1, 0, 0.03), arc(y1, -0.05, 0.12), () => body, false);
  }
  // nose: skid plate sweeping up in front, and a hoop over it
  T.quad(W(hl - 0.5, -0.5, zs - 0.1), W(hl - 0.5, 0.5, zs - 0.1), W(hl + 0.22, 0.42, zs + 0.24), W(hl + 0.22, -0.42, zs + 0.24), alloy);
  T.rod(W(hl + 0.2, -0.5, zs + 0.22), W(hl + 0.2, 0.5, zs + 0.22), 0.08, tube);
  for (const y of [-0.5, 0.5]) T.rod(W(hl + 0.2, y, zs + 0.22), W(hl - 0.1, y, zs + 0.42), 0.08, tube);
  // light bar: lamps smash where the roof has gone in
  const sq = c.damage.squash;
  const lx = m.cabinFront - m.rakeFront - 0.05;
  T.rod(W(lx, -0.62, zr + 0.1), W(lx, 0.62, zr + 0.1), 0.06, black);
  for (let k = 0; k < 6; k++) { const y = -0.5 + k * 0.2; if (sq && sq.cabinAt(lx, y) < 0.94) continue; T.box(W, lx - 0.04, lx + 0.09, y - 0.085, y + 0.085, zr + 0.03, zr + 0.2, wreck ? black : pack([255, 240, 170]), wreck ? undefined : GLOW); }
  // bed cage and two spares lying in it
  const xa = m.cabinRear - 0.05, xb = -hl + 0.2, zc = zr - 0.06;
  for (const y of [-0.6, 0.6]) {
    T.rod(W(xa, y, zt - 0.1), W(xa, y, zc), 0.08, tube);
    T.rod(W(xa, y, zc), W(xb, y, zt + 0.12), 0.08, tube);
    T.rod(W(xb, y, zt + 0.12), W(xb, y, zs + 0.2), 0.08, tube);
    T.rod(W((xa + xb) / 2, y, (zc + zt + 0.12) / 2), W((xa + xb) / 2 + 0.1, y, zt - 0.1), 0.07, tube);
  }
  T.rod(W(xa, -0.6, zc), W(xa, 0.6, zc), 0.08, tube); T.rod(W(xb, -0.6, zt + 0.12), W(xb, 0.6, zt + 0.12), 0.08, tube);
  T.rod(W(xa, -0.6, zc), W((xa + xb) / 2, 0.6, (zc + zt + 0.12) / 2), 0.06, tube);
  for (const k of [0, 1]) drum(T, W(-1.62 - k * 0.12, 0, zt + 0.02 + k * 0.26), [1, 0, 0.12], [0, 1, 0], [-0.12, 0, 1], R * 0.94, 0.13, black, pack([38, 38, 40]), alloy, 14);
  // mud flaps of colour: a slash down each door
  for (const s of [-1, 1]) for (const [d, col] of [[0, white], [0.3, pack(wreck ? [50, 46, 42] : [30, 30, 34])]] as const)
    T.quad(W(0.55 - d, s * (hw + 0.015), zt - 0.12), W(0.35 - d, s * (hw + 0.015), zt - 0.12), W(-0.05 - d, s * (hw + 0.015), zs + 0.12), W(0.15 - d, s * (hw + 0.015), zs + 0.12), col);
}
