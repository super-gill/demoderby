import type { Car } from '../sim/car';
import { clamp } from '../sim/vec';
import { mix, rgb } from './color';
import { GLOW, NONE, Tris } from './gl';
import { cage, engine, hoop, racingPaint, seat } from './racingtank';
import { Put, drawNumber, turned } from './tank';

const pack = Tris.pack, BLACK = pack([24, 24, 26]);

/**
 * Tanks that come in pairs: a full one, and the racer somebody made by cutting it down (`CarModel.make`). Both go through the same
 * `hull` and stand on the same wheels, and the racer's driver sits inside the bottom slice of the same turret, so you can
 * see what it used to be. No guns: the holes are bunged.
 */
interface Pair {
  /** the outline of the hull across it, from the tail to the nose */
  hull(k: Kit): Station[];
  /** the turret from its foot up: in from its front and back, m, its share of the full width and height, and how round it is at each end */
  turret: Level[];
  /** the rest of the full tank, and what goes round with its turret (`Car.aim`) */
  dress(k: Kit): void;
  crown(k: Kit): void;
  /** the rest of the racer */
  strip(k: Kit): void;
}
/** across the hull at `x`: half its width at the belly and higher up, and how high the belly, the bottom of the sides and the deck are */
interface Station { x: number; belly: number; wide: number; lo: number; mid: number; top: number }
interface Level { front: number; back: number; wide: number; up: number; nose: number; tail: number; taper?: number }

type Kit = ReturnType<typeof kitOf>;
function kitOf(T: Tris, c: Car, W: Put, cab: number) {
  const m = c.model, d = c.damage, o = m.monster!, wreck = c.wrecked, hl = m.length / 2, hw = m.width / 2, zs = m.rideHeight - 0.06, zt = m.rideHeight + m.bodyHeight, R = racingPaint(c);
  // service paint: whatever colour was asked for, with some mud in it. A racer is kept clean
  const wear = 1 - Math.min(d.chassis, 1), dull = mix(mix(rgb(c.color), [92, 88, 62], 0.42), [28, 25, 22], wreck ? 0.7 : wear * 0.4), P = m.open ? R.P : (k: number) => pack(dull, k);
  const axles = c.rig.gear.spec.axles, first = axles[0], last = axles[axles.length - 1], out = o.wheelY + o.tyreWidth / 2, inn = o.wheelY - o.tyreWidth / 2;
  const both = (f: (s: number) => void) => { f(-1); f(1); };
  /** a box that runs from `y0` out to `y1` on side `s` */
  const block = (s: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: number, kind?: number) => T.box(W, x0, x1, Math.min(s * y0, s * y1), Math.max(s * y0, s * y1), z0, z1, col, kind);
  /** a round thing seen from above */
  const round = (x: number, y: number, r: number, z: number, n = 12) => Array.from({ length: n }, (_, k) => W(x + Math.cos((k * 2 * Math.PI) / n) * r, y + Math.sin((k * 2 * Math.PI) / n) * r, z));
  const drum = (x: number, y: number, r0: number, r1: number, z0: number, z1: number, side: number, top: number, n = 12) => { const a = round(x, y, r0, z0, n), b = round(x, y, r1, z1, n); T.loft(a, b, () => side); T.fan(b, top); };
  return { T, c, W, cab, m, d, o, wreck, hl, hw, zs, zt, nose: zs + o.bow!.rise, run: o.bow!.run, paint: R, P, dark: P(0.5), ...{ steel: R.steel, cream: R.cream, tube: R.tube, solid: R.solid }, first, last, out, inn, cf: m.cabinFront, cr: m.cabinRear, w: hw - m.shoulder - m.cabinInset, both, block, round, drum };
}

/** the skin of the hull, with a hole in the deck from `hole[0]` to `hole[1]` if there is one */
function shell({ T, W, P, dark, m, hw, solid, zs, zt }: Kit, line: Station[], hole?: [number, number]) {
  const well = hw - 0.17, at: Station[] = [], mixed = (a: Station, b: Station, u: number) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k as keyof Station] + (b[k as keyof Station] - a[k as keyof Station]) * u])) as unknown as Station;
  // short lengths, so that it dents, and one that starts and one that ends just where the hole does
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], long = b.x - a.x, cuts = [0];
    for (let k = 1; k * 0.5 < long; k++) cuts.push((k * 0.5) / long);
    for (const x of hole ?? []) if (x > a.x && x < b.x) cuts.push((x - a.x) / long);
    cuts.sort((p, q) => p - q).forEach((u) => at.push(mixed(a, b, u)));
  }
  at.push(line[line.length - 1]);
  const ring = (s: Station) => { const e = Math.min(well, s.wide - 0.03); return [[-s.belly, s.lo], [s.belly, s.lo], [s.wide, s.mid], [s.wide, s.top], [e, s.top], [-e, s.top], [-s.wide, s.top], [-s.wide, s.mid]].map(([y, z]) => W(s.x, y, z)); };
  for (let i = 0; i + 1 < at.length; i++) {
    const a = at[i], b = at[i + 1], open = hole && a.x > hole[0] - 1e-3 && b.x < hole[1] + 1e-3, deck = P(b.top < a.top - 0.02 ? 1.08 : b.top > a.top + 0.02 ? 0.78 : m.open ? 1 : 0.96), side = P(b.wide < a.wide - 0.02 ? 0.9 : 0.8);
    T.loft(ring(a), ring(b), (k) => (k === 0 ? dark : k === 1 || k === 7 ? P(0.64) : k === 2 || k === 6 ? side : k === 4 && open ? NONE : deck));
  }
  T.fan(ring(at[0]), P(0.72)); T.fan(ring(at[at.length - 1]), P(0.74));
  if (hole) {
    const floor = zs + 0.1, inside = (z: number) => [W(hole[1], -well, z), W(hole[1], well, z), W(hole[0], well, z), W(hole[0], -well, z)];
    T.loft(inside(floor), inside(zt), () => solid(46, 45, 46)); T.fan(inside(floor), solid(34, 33, 34));
  }
}

/** one level of a turret `w` wide standing on the deck between `cr` and `cf` */
function ringOf({ W, zt }: Kit, L: Level, cf: number, cr: number, w: number, h: number, thin = 0) {
  const N = 22, f = cf - L.front - thin, r = cr + L.back + thin, pow = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p;
  return Array.from({ length: N }, (_, k) => {
    const t = ((k + 0.5) / N) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), e = x > 0 ? L.nose : L.tail, u = pow(x, e);
    return W((f + r) / 2 + (u * (f - r)) / 2, pow(y, e) * (w * L.wide - thin) * (1 - (L.taper ?? 0) * Math.max(0, u)), zt + h * L.up);
  });
}

/** the whole turret, with a bung where the gun went */
function turret(k: Kit, levels: Level[], bung: { x: number; up: number; wide: number; tall: number }) {
  const { T, W, P, zt, cab, wreck, steel, cf, cr, w, c } = k, h = cab - zt, at = levels.map((L) => ringOf(k, L, cf, cr, w, h));
  at.slice(1).forEach((b, i) => T.loft(at[i], b, (q) => P((levels[i + 1].wide > levels[i].wide ? 0.62 : 0.88 + (i / at.length) * 0.18) + (q % 2) * 0.015)));
  T.fan(at[at.length - 1], P(1.06));
  const x = bung.x, z = zt + h * bung.up;
  T.box(W, x - 0.16, x + 0.12, -bung.wide, bung.wide, z - bung.tall, z + bung.tall, P(0.8));
  T.rod(W(x + 0.08, 0, z), W(x + 0.36, 0, z), 0.27, steel); T.rod(W(x + 0.34, 0, z), W(x + 0.46, 0, z), 0.22, pack(wreck ? [60, 40, 34] : [206, 66, 44]));
  T.rod(W(x + 0.08, bung.wide * 0.7, z + 0.05), W(x + 0.17, bung.wide * 0.7, z + 0.05), 0.08, BLACK);
  // its number on top, for whoever is watching from above
  const top = levels[levels.length - 1], mx = (cf - top.front + cr + top.back) / 2, r = Math.min(0.34, w * top.wide * 0.8), dw = r * (c.number > 9 ? 0.76 : 0.95);
  return (dx = 0, dy = 0) => { T.fan(k.round(mx + dx, dy, r, cab + 0.012, 16), pack(wreck ? [68, 68, 68] : [244, 240, 230])); drawNumber(T, c, dw, dw * 1.5, (u, v) => W(mx + dx + v, dy + u, cab + 0.022)); };
}

/** what a racer keeps of it: the bottom slice, open at the top, round the seat. With it the seat, cage, side panels and engine that every racer has */
function cockpit(k: Kit, levels: Level[], xe: number, xb: number, back: number) {
  const { T, c, W, P, dark, m, d, zt, zs, hw, paint, cream, both } = k, cf = m.cabinFront - 0.12, cr = m.cabinRear + 0.05, HIGH = 0.26, wide = hw + 0.02;
  seat(T, W, paint, { cf, cr, well: hw - 0.17, floor: zs + 0.1, zt });
  // stretched so that however much of the turret there was, this much is left
  const low = levels.filter((L) => L.up < 0.5), tall = Math.max(...low.map((L) => L.up)), ring = (thin: number) => low.map((L) => ringOf(k, { ...L, up: (L.up / tall) * HIGH }, cf + 0.3, cr - 0.14, wide / Math.max(...low.map((q) => q.wide)), 1, thin)), a = ring(0), b = ring(0.07), end = a.length - 1;
  a.slice(1).forEach((r, i) => { T.loft(a[i], r, () => P(low[i + 1].wide > low[i].wide ? 0.66 : 0.92)); T.loft(b[i], b[i + 1], () => dark); });
  T.loft(a[end], b[end], () => cream);
  // a panel bolted to each side of that, with its number on
  both((s) => {
    if (!d.attached(s < 0 ? 'doorL' : 'doorR')) return;
    const y = (z: number) => s * (wide + 0.03 + (z - zt) * 0.1), mid = (cf + cr) / 2, face = (off: number) => [[mid + 0.42, zt + 0.02], [mid + 0.3, zt + 0.4], [mid - 0.34, zt + 0.4], [mid - 0.42, zt + 0.02]].map(([x, z]) => W(x, y(z) + s * off, z));
    T.fan(face(0), P(0.98)); T.fan(face(-0.03), dark); T.loft(face(0), face(-0.03), () => P(0.8));
    const mz = zt + 0.21, dw = c.number > 9 ? 0.14 : 0.19;
    T.fan(Array.from({ length: 14 }, (_, q) => { const z = mz + Math.sin(q * 0.4488) * 0.165; return W(mid + Math.cos(q * 0.4488) * 0.2, y(z) + s * 0.012, z); }), cream);
    drawNumber(T, c, dw, 0.26, (u, v) => W(mid + s * u, y(mz + v) + s * 0.02, mz + v));
  });
  engine(T, c, W, paint, xe, xb);
  cage(T, c, W, paint, k.cab, back);
}

/** lamps on the front of it, `y` out and `z` up, in a guard if `caged` */
function lamps({ T, W, wreck, d, P, steel }: Kit, x: number, ys: number[], z: number, r: number, caged = false) {
  if (wreck || d.crush.front >= 45) return;
  for (const y of ys) {
    T.rod(W(x - 0.12, y, z), W(x, y, z), r * 2, P(0.6)); T.box(W, x - 0.005, x + 0.015, y - r * 0.62, y + r * 0.62, z - r * 0.62, z + r * 0.62, pack([255, 240, 190]), GLOW);
    if (caged) for (const q of [-1, 1]) { T.rod(W(x - 0.1, y + q * r * 1.3, z - r), W(x + 0.08, y + q * r * 1.3, z + r * 1.5), 0.03, steel); T.rod(W(x + 0.08, y + q * r * 1.3, z + r * 1.5), W(x - 0.2, y + q * r * 1.3, z + r * 1.5), 0.03, steel); }
  }
}
function tailLamps({ T, W, wreck, c }: Kit, x: number, y: number, z: number) {
  if (!wreck) for (const s of [-1, 1]) T.box(W, x - 0.04, x, s * y - 0.06, s * y + 0.06, z - 0.04, z + 0.04, pack(c.controls.brake > 0 ? [255, 48, 32] : [150, 28, 20]), c.controls.brake > 0 ? GLOW : undefined);
}

/** flat guards along the top of the tracks at height `z`, the front part turned down over them. The front half goes with the mudguard, the back half stays */
function fenders({ T, W, P, dark, cream, d, both, hw, out, first, last }: Kit, z: number, drop: number) {
  const front = first.x + first.radius + 0.12, rear = last.x - last.radius - 0.08;
  both((s) => {
    const sheet = (line: [number, number][], tip: boolean) => {
      const p = (y: number, dz: number) => line.map(([x, h]) => W(x, y, h + dz)), y0 = s * (hw - 0.04), y1 = s * (out + 0.02);
      T.loft(p(y0, 0), p(y1, 0), (i) => (tip && i === line.length - 2 ? cream : P(0.98)), false); T.loft(p(y0, -0.035), p(y1, -0.035), () => dark, false); T.loft(p(y1, 0), p(y1, -0.05), () => P(0.8), false);
    };
    if (d.attached(s < 0 ? 'wingL' : 'wingR')) sheet([[0.1, z], [front - 0.9, z], [front - 0.35, z], [front - 0.02, z - drop * 0.45], [front + 0.06, z - drop]], true);
    sheet([[rear, z - 0.12], [rear + 0.2, z], [rear + 0.9, z], [0.1, z]], false);
  });
}

/** grilles over the engine, under a cover that comes off */
function grilles({ T, W, P, d, zt, wreck, steel }: Kit, x0: number, x1: number, half: number, slats: number) {
  if (d.attached('boot')) {
    T.box(W, x0, x1, -half, half, zt, zt + 0.05, P(0.84));
    for (let k = 0; k < slats; k++) { const x = x0 + 0.08 + ((x1 - x0 - 0.16) * k) / slats; for (const s of [-1, 1]) T.box(W, x, x + ((x1 - x0) / slats) * 0.45, Math.min(s * 0.06, s * (half - 0.07)), Math.max(s * 0.06, s * (half - 0.07)), zt + 0.045, zt + 0.065, BLACK); }
    return;
  }
  const hot = d.fire > 0 ? pack([190, 90, 30]) : pack(mix([42, 32, 26], [122, 120, 116], clamp(d.engine, 0, 1)));
  T.box(W, x0, x1, -half + 0.02, half - 0.02, zt, zt + 0.012, BLACK); T.box(W, x0 + 0.12, x1 - 0.12, -0.3, 0.3, zt, zt + 0.07, wreck ? BLACK : hot);
  for (let k = 0; k < 4; k++) { const x = x0 + 0.2 + ((x1 - x0 - 0.4) * k) / 3; T.rod(W(x, -half * 0.7, zt + 0.05), W(x, half * 0.7, zt + 0.05), 0.07, steel); }
}

/** a bar across an end of a racer to push or pull it by. `x` is how far out it is and `way` which end */
function nudge({ T, W, tube, hl }: Kit, way: number, half: number, z: number, low: number) {
  const x = way * (hl + 0.16), i = way * (hl - 0.25);
  T.rod(W(x, -half, z), W(x, half, z), 0.09, tube); if (low) T.rod(W(x, -half * 0.8, z - low), W(x, half * 0.8, z - low), 0.08, tube);
  for (const s of [-1, 1]) { T.rod(W(x, s * half, z), W(i, s * half * 1.05, z + 0.03), 0.08, tube); if (low) T.rod(W(x, s * half * 0.8, z), W(x, s * half * 0.8, z - low), 0.07, tube); }
}

/** two stripes down the nose of a racer and holes drilled either side of them, following the deck from `x0` to `x1` */
function stripes({ T, W, cream, tube, d, hw }: Kit, x0: number, x1: number, up: (x: number) => number) {
  const half = hw - 0.24, n = Math.max(2, Math.ceil((x1 - x0) / 0.25)), at = (i: number) => x0 + ((x1 - x0) * i) / n;
  if (!d.attached('bonnet')) { for (let i = 0; i <= n; i++) T.rod(W(at(i), -half, up(at(i)) + 0.02), W(at(i), half, up(at(i)) + 0.02), 0.06, tube); return; }
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1), za = up(a) + 0.012, zb = up(b) + 0.012, m = (a + b) / 2;
    for (const y of [-0.17, 0.17]) T.quad(W(a, y - 0.085, za), W(b, y - 0.085, zb), W(b, y + 0.085, zb), W(a, y + 0.085, za), cream);
    for (const s of [-1, 1]) T.fan(Array.from({ length: 8 }, (_, k) => { const x = m + Math.cos(k * 0.7854) * 0.055; return W(x, s * half + Math.sin(k * 0.7854) * 0.055, up(x) + 0.014); }), BLACK);
  }
}
/** how high the deck is at `x` */
const deckOf = (line: Station[]) => (x: number) => { const i = clamp(line.findIndex((s) => s.x >= x), 1, line.length - 1), a = line[i - 1], b = line[i]; return a.top + (b.top - a.top) * clamp((x - a.x) / (b.x - a.x), 0, 1); };

const PAIRS: Record<NonNullable<Car['model']['make']>, Pair> = {
  // --- tall and heavy: one casting shaped like the bow of a boat, a long turret with a narrow snout, and a second little turret on that ---
  mabel: {
    hull: ({ hl, hw, zs, zt, nose, run }) => [
      { x: -hl, belly: hw * 0.72, wide: hw * 0.86, lo: nose - 0.04, mid: nose + 0.08, top: zt - 0.16 },
      { x: -hl + 0.22, belly: hw * 0.72, wide: hw * 0.95, lo: nose - 0.2, mid: nose - 0.02, top: zt },
      { x: -hl + run, belly: hw * 0.7, wide: hw, lo: zs, mid: zs + 0.36, top: zt },
      { x: hl - run - 0.2, belly: hw * 0.7, wide: hw, lo: zs, mid: zs + 0.36, top: zt },
      { x: hl - 0.95, belly: hw * 0.66, wide: hw * 0.97, lo: zs + 0.24, mid: zs + 0.55, top: zt - 0.08 },
      { x: hl - 0.45, belly: hw * 0.56, wide: hw * 0.82, lo: nose - 0.28, mid: nose - 0.02, top: zt - 0.3 },
      { x: hl - 0.14, belly: hw * 0.42, wide: hw * 0.6, lo: nose - 0.1, mid: nose + 0.02, top: nose + 0.2 },
      { x: hl, belly: hw * 0.24, wide: hw * 0.36, lo: nose - 0.02, mid: nose + 0.03, top: nose + 0.09 },
    ],
    turret: [
      { front: 0.3, back: 0.45, wide: 0.78, up: 0, nose: 0.9, tail: 0.8, taper: 0.25 },
      { front: 0.05, back: 0.1, wide: 1, up: 0.24, nose: 0.95, tail: 0.62, taper: 0.42 },
      { front: 0.2, back: 0, wide: 0.97, up: 0.46, nose: 0.95, tail: 0.55, taper: 0.45 },
      { front: 0.62, back: 0.12, wide: 0.78, up: 0.78, nose: 0.95, tail: 0.6, taper: 0.45 },
      { front: 0.9, back: 0.4, wide: 0.52, up: 1, nose: 0.95, tail: 0.7, taper: 0.3 },
    ],
    dress(k) {
      const { T, W, P, d, hl, hw, zt, nose, cab, cr, w, wreck, steel, solid, both, block, drum, out, inn } = k, z = 1.2, worn = solid(120, 86, 58), h = cab - zt;
      fenders(k, z, 0.4); grilles(k, -hl + 0.25, cr - 0.05, 0.72, 7);
      // long bins along both sides, which is most of its shape from above, and air cleaners behind them
      both((s) => {
        if (d.attached(s < 0 ? 'doorL' : 'doorR')) { for (const [a, b] of [[-1.5, -0.55], [-0.5, 0.25]]) { block(s, a, b, inn + 0.12, out - 0.04, z, z + 0.32, P(0.88)); T.box(W, (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, s * (out - 0.04) - 0.02, s * (out - 0.04) + 0.02, z + 0.2, z + 0.27, steel); } }
        block(s, -2.35, -1.62, inn + 0.16, out - 0.1, z, z + 0.4, P(0.8)); T.rod(W(-2.4, s * (inn + 0.3), z + 0.22), W(-2.62, s * (inn + 0.2), z + 0.16), 0.15, worn);
      });
      lamps(k, hl - 0.75, [-0.62, 0.62], zt + 0.06, 0.1, true);
      if (d.attached('bonnet')) for (let q = 0; q < 6; q++) { const y = -0.5 + q * 0.2; T.box(W, hl - 0.52, hl - 0.3, y - 0.08, y + 0.08, zt - 0.3, zt - 0.2 - (q % 2) * 0.02, q % 2 ? steel : solid(88, 84, 80)); }
      if (d.attached('bumperF')) { for (let q = 0; q < 8; q++) { const y = -hw * 0.6 + (q * hw * 1.2) / 8; T.box(W, hl - 0.04, hl + 0.1, y, y + (hw * 1.2) / 8, nose - 0.02, nose + 0.1, q % 2 ? BLACK : solid(226, 178, 48)); } }
      both((s) => { T.rod(W(hl - 0.1, s * 0.62, nose), W(hl + 0.08, s * 0.62, nose), 0.13, steel); T.rod(W(-hl - 0.02, s * 0.5, zt - 0.32), W(-hl - 0.02, s * 0.5, zt + 0.1), 0.18, worn); });
      tailLamps(k, -hl, hw * 0.6, zt - 0.3);
    },
    crown(k) {
      const { T, W, P, d, zt, cab, cr, w, wreck, steel, solid, both, drum } = k, h = cab - zt;
      const number = turret(k, this.turret, { x: k.cf - 0.12, up: 0.44, wide: 0.24, tall: 0.17 });
      // the little turret, with slots to look out of and a bung of its own
      const cx = -0.3, cy = w * 0.5;
      drum(cx, cy, 0.4, 0.37, cab - 0.12, cab + 0.12, P(0.84), P(0.98)); drum(cx, cy, 0.34, 0.2, cab + 0.12, cab + 0.36, P(0.92), P(1.04));
      for (let q = 0; q < 8; q++) { const a = q * 0.7854, x = cx + Math.cos(a) * 0.385, y = cy + Math.sin(a) * 0.385; T.box(W, x - 0.035, x + 0.035, y - 0.035, y + 0.035, cab, cab + 0.07, BLACK); }
      T.rod(W(cx + 0.26, cy, cab + 0.22), W(cx + 0.46, cy, cab + 0.22), 0.11, steel); T.rod(W(cx + 0.44, cy, cab + 0.22), W(cx + 0.52, cy, cab + 0.22), 0.09, solid(206, 66, 44));
      number(0.12, -w * 0.3);
      // a rack round the back of it, full of everything
      const rx = cr - 0.42, rack = pack(wreck ? [44, 42, 40] : [96, 94, 80]);
      for (const u of [0.34, 0.6]) { both((s) => T.rod(W(cr + 0.3, s * w * 0.8, zt + h * u), W(rx, s * w * 0.62, zt + h * u), 0.045, rack)); T.rod(W(rx, -w * 0.62, zt + h * u), W(rx, w * 0.62, zt + h * u), 0.045, rack); }
      for (const y of [-0.62, 0, 0.62]) T.rod(W(rx, y * w, zt + h * 0.34), W(rx, y * w, zt + h * 0.6), 0.045, rack);
      if (d.attached('bumperR')) { T.box(W, rx + 0.05, cr + 0.04, -w * 0.5, w * 0.1, zt + h * 0.36, zt + h * 0.6, solid(110, 104, 74)); T.rod(W(cr - 0.2, w * 0.16, zt + h * 0.48), W(cr - 0.2, w * 0.56, zt + h * 0.48), 0.24, solid(138, 128, 92)); }
      T.rod(W(cr + 0.4, -w * 0.62, zt + h * 0.7), W(cr + 0.2, -w * 0.64, cab + 1.1), 0.025, BLACK);
    },
    strip(k) {
      const { T, W, P, d, hl, hw, zt, nose, both, first, last, c, paint, cream, steel, drum, m, solid } = k, line = this.hull(k);
      stripes(k, m.cabinFront + 0.35, hl - 0.2, deckOf(line));
      cockpit(k, this.turret, -2.42, -0.88, -hl + 0.14);
      // the little turret kept its place, on the edge of what is left of the big one, as somewhere to put a mirror
      drum(m.cabinFront - 0.05, hw * 0.52, 0.2, 0.18, zt + 0.2, zt + 0.34, P(0.86), P(1)); drum(m.cabinFront - 0.05, hw * 0.52, 0.16, 0.08, zt + 0.34, zt + 0.46, P(0.94), cream);
      both((s) => { if (d.attached(s < 0 ? 'wingL' : 'wingR')) hoop(T, c, W, paint, first, s, 1.9, 0.05); hoop(T, c, W, paint, last, s, 1.3, 2.9); });
      lamps(k, hl - 0.52, [-0.5, 0.5], zt - 0.04, 0.1, true);
      if (d.attached('bumperF')) nudge(k, 1, 0.46, nose + 0.02, 0.22);
      // one big radiator across the tail
      T.box(W, -hl + 0.06, -hl + 0.16, -0.6, 0.6, zt - 0.02, zt + 0.42, solid(60, 62, 66)); T.box(W, -hl + 0.03, -hl + 0.065, -0.54, 0.54, zt + 0.04, zt + 0.36, d.radiator > 0.3 ? solid(150, 112, 66) : BLACK);
      for (const y of [-0.3, 0, 0.3]) T.rod(W(-hl + 0.02, y, zt + 0.02), W(-hl + 0.02, y, zt + 0.38), 0.035, steel);
      if (d.attached('bumperR')) nudge(k, -1, 0.44, nose, 0);
      tailLamps(k, -hl, hw * 0.6, zt - 0.28);
    },
  },

  // --- low and flat: slab sides, one clean slope on the nose with a splash board across it, half an egg for a turret, drums on the tail ---
  olga: {
    hull: ({ hl, hw, zs, zt, nose, run, m }) => {
      const deck = hl - (m.open ? 0.85 : 0.95);
      return [
        { x: -hl, belly: hw - 0.03, wide: hw, lo: nose - 0.06, mid: nose, top: zt - 0.14 },
        { x: -hl + 0.3, belly: hw - 0.03, wide: hw, lo: nose - 0.24, mid: nose - 0.18, top: zt },
        { x: -hl + run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.06, top: zt },
        { x: hl - run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.06, top: zt },
        { x: deck, belly: hw - 0.03, wide: hw, lo: zs + ((nose - zs) * (deck - hl + run)) / run, mid: zs + ((nose - zs) * (deck - hl + run)) / run + 0.05, top: zt },
        { x: hl, belly: hw - 0.03, wide: hw, lo: nose - 0.02, mid: nose + 0.01, top: nose + 0.04 },
      ];
    },
    turret: [
      { front: 0.12, back: 0.12, wide: 0.88, up: 0, nose: 1, tail: 1 },
      { front: 0, back: 0, wide: 1, up: 0.14, nose: 1, tail: 1 },
      { front: 0.05, back: 0.05, wide: 0.95, up: 0.4, nose: 1, tail: 1 },
      { front: 0.22, back: 0.2, wide: 0.81, up: 0.66, nose: 1, tail: 1 },
      { front: 0.46, back: 0.42, wide: 0.6, up: 0.88, nose: 1, tail: 1 },
      { front: 0.72, back: 0.62, wide: 0.38, up: 1, nose: 1, tail: 1 },
    ],
    dress(k) {
      const { T, W, P, d, hl, hw, zt, nose, cab, cf, cr, w, steel, solid, both, block, drum, out, inn } = k, z = zt - 0.02, h = cab - zt, line = this.hull(k), up = deckOf(line), deck = line[4].x;
      fenders(k, z, 0.34); grilles(k, -hl + 0.32, cr - 0.12, 0.7, 5);
      // the board across the nose, in a shallow V, to keep the water off the driver
      if (d.attached('bonnet')) both((s) => { const x = deck + 0.12, a = [x + 0.3, 0], b = [x, s * hw * 0.92]; T.quad(W(a[0], a[1], up(a[0])), W(b[0], b[1], up(b[0])), W(b[0] + 0.03, b[1], up(b[0]) + 0.17), W(a[0] + 0.03, a[1], up(a[0]) + 0.17), P(0.9)); });
      if (d.attached('bumperF')) for (const y of [-0.5, -0.25, 0, 0.25, 0.5]) { const x = hl - 0.2; T.box(W, x - 0.1, x + 0.12, y - 0.1, y + 0.1, up(x) - 0.02, up(x) + 0.07, y % 0.5 ? solid(88, 84, 80) : steel); }
      lamps(k, deck + 0.02, [0.55, 0.74], zt + 0.12, 0.085, true);
      // flat tanks and boxes along the guards, and the exhaust out of the side of one of them
      if (d.attached('doorR')) for (const x of [-1.75, -1, -0.25]) { block(1, x, x + 0.68, inn + 0.1, out - 0.04, z, z + 0.19, P(0.86)); block(1, x + 0.3, x + 0.38, inn + 0.09, out - 0.03, z, z + 0.2, steel); }
      if (d.attached('doorL')) { block(-1, -0.7, 0.5, inn + 0.1, out - 0.04, z, z + 0.24, P(0.8)); block(-1, 0.6, 1.2, inn + 0.16, out - 0.06, z, z + 0.16, P(0.9)); }
      block(-1, -1.9, -1.1, inn + 0.1, out - 0.02, z, z + 0.15, solid(120, 86, 58)); T.box(W, -1.7, -1.3, -out - 0.01, -out + 0.02, z + 0.02, z + 0.12, BLACK);
      // two drums across the tail, and a log under them to put down when it gets stuck
      if (d.attached('bumperR')) both((s) => { const y0 = s * 0.08, y1 = s * (hw - 0.04), x = -hl - 0.16, zz = zt + 0.12; T.rod(W(x, y0, zz), W(x, y1, zz), 0.52, P(0.78)); for (const u of [0.25, 0.75]) { const y = y0 + (y1 - y0) * u; T.rod(W(x, y - 0.025, zz), W(x, y + 0.025, zz), 0.56, steel); } });
      T.rod(W(-hl - 0.13, -hw + 0.02, nose + 0.16), W(-hl - 0.13, hw - 0.02, nose + 0.16), 0.22, solid(112, 82, 54));
      tailLamps(k, -hl - 0.02, hw - 0.12, zt - 0.2);
    },
    crown(k) {
      const { T, W, P, zt, cab, cf, cr, w, steel, both, drum } = k, h = cab - zt;
      const number = turret(k, this.turret, { x: cf - 0.14, up: 0.4, wide: 0.17, tall: 0.13 });
      number(0.05, 0);
      both((s) => drum(-0.12, s * w * 0.42, 0.25, 0.22, cab - 0.14, cab + 0.03, P(0.82), P(0.94)));
      // rails to hold on to, a big lamp by the bung, and a breathing pipe strapped across the back
      both((s) => { const y = s * w; T.rod(W(0.5, y * 0.9, zt + h * 0.42), W(0.5, y * 0.98, zt + h * 0.48), 0.035, steel); T.rod(W(0.5, y * 0.98, zt + h * 0.48), W(-0.35, y * 1.02, zt + h * 0.48), 0.035, steel); T.rod(W(-0.35, y * 0.95, zt + h * 0.42), W(-0.35, y * 1.02, zt + h * 0.48), 0.035, steel); });
      if (!k.wreck) { T.rod(W(cf - 0.42, w * 0.5, zt + h * 0.7), W(cf - 0.22, w * 0.5, zt + h * 0.7), 0.3, P(0.62)); T.box(W, cf - 0.225, cf - 0.205, w * 0.5 - 0.09, w * 0.5 + 0.09, zt + h * 0.7 - 0.09, zt + h * 0.7 + 0.09, pack([220, 226, 224])); }
      T.rod(W(cr + 0.05, -w * 0.8, zt + h * 0.34), W(cr - 0.14, w * 0.1, zt + h * 0.34), 0.17, P(0.7)); T.rod(W(cr - 0.14, w * 0.1, zt + h * 0.34), W(cr + 0.05, w * 0.8, zt + h * 0.34), 0.17, P(0.7));
      T.rod(W(-0.6, w * 0.7, zt + h * 0.6), W(-0.76, w * 0.72, cab + 1.2), 0.025, BLACK);
    },
    strip(k) {
      const { T, W, P, d, hl, hw, zt, nose, both, first, last, c, paint, cream, steel, solid, m } = k, line = this.hull(k), up = deckOf(line), deck = line[4].x;
      stripes(k, m.cabinFront + 0.3, hl - 0.06, up);
      cockpit(k, this.turret, -2.12, -0.74, -hl + 0.12);
      // the board across the nose does for a screen
      if (d.attached('bonnet')) both((s) => { const x = deck - 0.06; T.quad(W(x + 0.3, 0, up(x + 0.3)), W(x, s * hw * 0.94, up(x)), W(x, s * hw * 0.94, up(x) + 0.18), W(x + 0.3, 0, up(x + 0.3) + 0.2), P(1.02)); T.rod(W(x + 0.3, 0, up(x + 0.3) + 0.2), W(x, s * hw * 0.94, up(x) + 0.18), 0.035, cream); });
      both((s) => { if (d.attached(s < 0 ? 'wingL' : 'wingR')) hoop(T, c, W, paint, first, s, 1.7, 0.2); hoop(T, c, W, paint, last, s, 1.4, 2.7); });
      lamps(k, deck + 0.16, [0.42, 0.62], zt + 0.02, 0.085);
      if (d.attached('bumperF')) nudge(k, 1, 0.55, nose - 0.02, 0.2);
      // one of the drums stayed on: it is where the fuel is
      const x = -hl - 0.06, z = zt + 0.16;
      if (d.attached('bumperR')) { T.rod(W(x, -0.5, z), W(x, 0.5, z), 0.44, P(0.96)); for (const y of [-0.32, 0.32]) T.rod(W(x, y - 0.03, z), W(x, y + 0.03, z), 0.48, cream); T.rod(W(x, 0.1, z + 0.18), W(x, 0.1, z + 0.27), 0.12, steel); }
      both((s) => { const y = s * 0.66; T.box(W, -hl + 0.04, -hl + 0.34, y - 0.1, y + 0.1, zt, zt + 0.26, solid(60, 62, 66)); T.box(W, -hl + 0.02, -hl + 0.045, y - 0.08, y + 0.08, zt + 0.03, zt + 0.23, d.radiator > 0.3 ? solid(150, 112, 66) : BLACK); });
      tailLamps(k, -hl, hw - 0.1, nose + 0.06);
    },
  },

  // --- small and quick: a long slope over an engine in the nose, and at the back a turret in two halves, the top one rocking in the bottom one ---
  colette: {
    hull: ({ hl, hw, zs, zt, nose, run, cf }) => {
      const deck = cf + 0.3, low = nose + 0.05;
      return [
        { x: -hl, belly: hw - 0.04, wide: hw, lo: nose - 0.1, mid: nose - 0.04, top: zt - 0.03 },
        { x: -hl + 0.06, belly: hw - 0.04, wide: hw, lo: nose - 0.14, mid: nose - 0.08, top: zt },
        { x: -hl + run, belly: hw - 0.04, wide: hw, lo: zs, mid: zs + 0.06, top: zt },
        { x: deck, belly: hw - 0.04, wide: hw, lo: zs, mid: zs + 0.06, top: zt },
        { x: hl - run, belly: hw - 0.04, wide: hw, lo: zs, mid: zs + 0.06, top: zt - (zt - low) * 0.42 * ((hl - run - deck) / (hl - 0.28 - deck)) },
        { x: hl - 0.28, belly: hw - 0.06, wide: hw - 0.03, lo: nose - 0.19, mid: nose - 0.14, top: zt - (zt - low) * 0.42 },
        { x: hl, belly: hw - 0.08, wide: hw - 0.06, lo: nose - 0.02, mid: nose + 0.01, top: low },
      ];
    },
    turret: [
      { front: 0.42, back: 0.5, wide: 0.9, up: 0, nose: 1, tail: 1 },
      { front: 0.36, back: 0.46, wide: 0.98, up: 0.3, nose: 1, tail: 1 },
    ],
    dress(k) {
      const { T, W, P, d, hl, hw, zt, nose, cab, cf, cr, w, wreck, c, steel, solid, both, block, drum, out, inn } = k, z = 1.06, h = cab - zt, up = deckOf(this.hull(k));
      fenders(k, z, 0.36);
      // spare wheels and bins on the back
      both((s) => {
        if (d.attached(s < 0 ? 'doorL' : 'doorR')) { block(s, -1.75, -0.95, inn + 0.04, out - 0.04, z, z + 0.24, P(0.86)); block(s, -0.85, -0.25, inn + 0.04, out - 0.06, z, z + 0.18, P(0.8)); }
        T.rod(W(-hl - 0.06, s * 0.42, nose + 0.24), W(-hl, s * 0.42, nose + 0.24), 0.46, solid(38, 38, 40)); T.rod(W(-hl - 0.08, s * 0.42, nose + 0.24), W(-hl, s * 0.42, nose + 0.24), 0.2, steel);
      });
      if (d.attached('bumperR')) T.box(W, -hl - 0.2, -hl, -0.16, 0.16, zt - 0.34, zt - 0.02, solid(110, 104, 74));
      // engine under the slope: louvres on one side, a long silencer along the guard on the other
      if (d.attached('bonnet')) for (let q = 0; q < 6; q++) { const x = cf + 0.5 + q * 0.17; T.quad(W(x, -0.6, up(x) + 0.03), W(x + 0.09, -0.6, up(x + 0.09) + 0.012), W(x + 0.09, 0, up(x + 0.09) + 0.012), W(x, 0, up(x) + 0.03), BLACK); T.quad(W(x + 0.09, -0.6, up(x + 0.09) + 0.03), W(x + 0.17, -0.6, up(x + 0.17) + 0.03), W(x + 0.17, 0, up(x + 0.17) + 0.03), W(x + 0.09, 0, up(x + 0.09) + 0.03), P(0.94)); }
      else { const hot = d.fire > 0 ? pack([190, 90, 30]) : solid(96, 92, 88), x = cf + 0.55; T.quad(W(x, -0.62, up(x) + 0.012), W(x + 0.95, -0.62, up(x + 0.95) + 0.012), W(x + 0.95, 0.02, up(x + 0.95) + 0.012), W(x, 0.02, up(x) + 0.012), BLACK); for (const q of [0.2, 0.5, 0.8]) T.rod(W(x + q, -0.52, up(x + q) + 0.03), W(x + q, -0.08, up(x + q) + 0.03), 0.12, hot); }
      if (d.attached('boot')) T.fan(k.round(cf + 0.62, 0.36, 0.2, up(cf + 0.62) + 0.05), P(0.86));
      T.rod(W(0.5, inn + 0.16, z + 0.12), W(1.3, inn + 0.16, z + 0.12), 0.2, solid(120, 86, 58)); T.rod(W(0.5, inn + 0.16, z + 0.12), W(0.32, inn + 0.22, z + 0.22), 0.12, solid(92, 74, 64));
      lamps(k, hl - 0.24, [-0.5, 0.5], up(hl - 0.3) + 0.1, 0.085, true);
      if (d.attached('bumperF')) for (let q = 0; q < 8; q++) { const y = -hw + 0.1 + (q * (2 * hw - 0.2)) / 8; T.box(W, hl - 0.03, hl + 0.07, y, y + (2 * hw - 0.2) / 8, nose - 0.04, nose + 0.05, q % 2 ? BLACK : solid(226, 178, 48)); }
      tailLamps(k, -hl, hw - 0.1, zt - 0.1);
    },
    crown(k) {
      const { T, W, P, zt, cab, cf, cr, w, wreck, c, steel, solid, both, drum } = k, h = cab - zt;
      // the bottom half: a round tub with two ears that the top half hangs between, and a rubber boot in the gap
      const foot = this.turret.map((L) => ringOf(k, L, cf, cr, w, h)), boot = [{ ...this.turret[1], wide: 0.86, front: 0.44, back: 0.54, up: 0.3 }, { ...this.turret[1], wide: 0.8, front: 0.4, back: 0.5, up: 0.42 }].map((L) => ringOf(k, L, cf, cr, w, h));
      T.loft(foot[0], foot[1], (q) => P(0.78 + (q % 2) * 0.015)); T.fan(foot[1], P(0.9)); T.loft(boot[0], boot[1], (q) => (q % 2 ? BLACK : solid(44, 42, 42)));
      both((s) => { const y0 = s * (w * 0.86), y1 = s * (w * 1.0), e = [[-0.2, 0.25], [-0.32, 0.62], [-0.62, 0.7], [-0.92, 0.62], [-1.04, 0.25]].map(([x, u]): [number, number] => [x, zt + h * u]), a = e.map(([x, q]) => W(x, y0, q)), b = e.map(([x, q]) => W(x, y1, q)); T.loft(a, b, () => P(0.86)); T.fan(b, P(0.94)); T.fan(a, P(0.7)); T.rod(W(-0.62, s * w * 0.98, zt + h * 0.52), W(-0.62, s * w * 1.05, zt + h * 0.52), 0.2, steel); });
      // the top half: a wedge at the front, flat on top, with a long box out behind
      const side: [number, number, number][] = [[cf - 0.02, 0.44, 0.4], [cf - 0.12, 0.62, 0.42], [cf - 0.62, 0.95, 0.66], [cr + 0.7, 1, 0.7], [cr + 0.02, 0.94, 0.62], [cr, 0.5, 0.6], [cr + 0.62, 0.42, 0.72], [cf - 0.6, 0.38, 0.72]], half = (s: number) => side.map(([x, u, q]) => W(x, s * w * q, zt + h * u));
      T.loft(half(-1), half(1), (q) => P([0.86, 1, 1.05, 1.02, 0.74, 0.6, 0.6, 0.62][q])); T.fan(half(-1), P(0.84)); T.fan(half(1), P(0.84));
      const gz = zt + h * 0.55; T.rod(W(cf - 0.12, 0, gz), W(cf + 0.24, 0, gz), 0.2, steel); T.rod(W(cf + 0.22, 0, gz), W(cf + 0.32, 0, gz), 0.16, solid(206, 66, 44));
      drum(-0.68, -w * 0.32, 0.22, 0.2, cab - 0.05, cab + 0.11, P(0.84), P(0.98)); for (let q = 0; q < 6; q++) { const x = -0.68 + Math.cos(q * 1.047) * 0.21, y = -w * 0.32 + Math.sin(q * 1.047) * 0.21; T.box(W, x - 0.03, x + 0.03, y - 0.03, y + 0.03, cab + 0.02, cab + 0.075, BLACK); }
      const r = 0.24, dw = r * (c.number > 9 ? 0.76 : 0.95), nx = -0.98, ny = w * 0.26; T.fan(k.round(nx, ny, r, cab + 0.012, 16), solid(244, 240, 230)); drawNumber(T, c, dw, dw * 1.5, (u, v) => W(nx + v, ny + u, cab + 0.022));
      both((s) => { for (const q of [0, 1]) T.rod(W(-0.3 - q * 0.16, s * w * 0.72, zt + h * 0.78), W(-0.18 - q * 0.16, s * w * 0.84, zt + h * 0.92), 0.09, solid(60, 62, 56)); });
      T.rod(W(-1.3, w * 0.5, cab - 0.05), W(-1.5, w * 0.52, cab + 1.0), 0.025, wreck ? BLACK : solid(40, 40, 40));
    },
    strip(k) {
      const { T, W, P, d, hl, hw, zt, nose, both, first, last, c, paint, steel, solid, m } = k, up = deckOf(this.hull(k)), cf = m.cabinFront - 0.12, cr = m.cabinRear + 0.05, mid = (cf + cr) / 2;
      stripes(k, 1.28, hl - 0.06, up);
      cockpit(k, this.turret, 0.24, 1.14, -hl + 0.1);
      // the ears that the top half used to hang between now hold up the cage
      both((s) => { if (!d.attached(s < 0 ? 'doorL' : 'doorR')) return; const y0 = s * (hw - 0.06), y1 = s * (hw + 0.02), e: [number, number][] = [[mid + 0.36, zt + 0.2], [mid + 0.16, zt + 0.56], [mid - 0.16, zt + 0.56], [mid - 0.36, zt + 0.2]], a = e.map(([x, z]) => W(x, y0, z)), b = e.map(([x, z]) => W(x, y1, z)); T.loft(a, b, () => P(0.82)); T.fan(b, P(0.96)); T.fan(a, P(0.7)); T.rod(W(mid, s * (hw - 0.1), zt + 0.47), W(mid, s * (hw + 0.07), zt + 0.47), 0.13, steel); });
      both((s) => { if (d.attached(s < 0 ? 'wingL' : 'wingR')) hoop(T, c, W, paint, first, s, 1.8, 0.1); hoop(T, c, W, paint, last, s, 1.3, 2.6); });
      lamps(k, hl - 0.2, [-0.44, 0.44], up(hl - 0.2) + 0.09, 0.085);
      if (d.attached('bumperF')) nudge(k, 1, 0.46, nose, 0.18);
      T.box(W, -hl + 0.04, -hl + 0.14, -0.5, 0.5, zt, zt + 0.28, solid(60, 62, 66)); T.box(W, -hl + 0.02, -hl + 0.045, -0.45, 0.45, zt + 0.04, zt + 0.24, d.radiator > 0.3 ? solid(150, 112, 66) : BLACK);
      if (d.attached('bumperR')) nudge(k, -1, 0.4, nose, 0);
      tailLamps(k, -hl, hw - 0.12, nose + 0.12);
    },
  },

  // --- tiny: a riveted tin box, two big lamps, and one round turret that only fits half the crew ---
  dot: {
    hull: ({ hl, hw, zs, zt, nose, run }) => [
      { x: -hl, belly: hw - 0.03, wide: hw, lo: nose - 0.05, mid: nose, top: zt - 0.12 },
      { x: -hl + 0.12, belly: hw - 0.03, wide: hw, lo: nose - 0.14, mid: nose - 0.08, top: zt },
      { x: -hl + run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.05, top: zt },
      { x: hl - 0.78, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.05, top: zt },
      { x: hl - run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.05, top: zt - 0.14 },
      { x: hl - 0.42, belly: hw - 0.04, wide: hw, lo: nose - 0.3, mid: nose - 0.24, top: nose + 0.14 },
      { x: hl, belly: hw - 0.06, wide: hw - 0.02, lo: nose - 0.03, mid: nose, top: nose + 0.08 },
    ],
    turret: [
      { front: 0, back: 0, wide: 1, up: 0, nose: 1, tail: 1 },
      { front: 0.02, back: 0.02, wide: 0.98, up: 0.42, nose: 1, tail: 1 },
      { front: 0.1, back: 0.1, wide: 0.84, up: 0.9, nose: 1, tail: 1 },
      { front: 0.2, back: 0.2, wide: 0.7, up: 1, nose: 1, tail: 1 },
    ],
    dress(k) {
      const { T, W, P, d, hl, hw, zt, zs, nose, cr, steel, solid, both, block, last, out, inn } = k, z = 0.76, axles = k.c.rig.gear.spec.axles, up = deckOf(this.hull(k));
      fenders(k, z, 0.24); grilles(k, -hl + 0.16, cr - 0.06, 0.4, 4);
      // rows of rivets, which is what holds it together
      both((s) => { for (let x = -hl + 0.2; x < hl - 0.6; x += 0.17) T.box(W, x - 0.014, x + 0.014, s * (hw + 0.004) - 0.012, s * (hw + 0.004) + 0.012, zt - 0.06, zt - 0.03, P(1.1)); });
      // the bar along the outside that the wheels hang from
      both((s) => { const y = s * (out + 0.03); T.rod(W(axles[1].x + 0.1, y, zs + 0.18), W(axles[axles.length - 2].x - 0.1, y, zs + 0.18), 0.06, P(0.7)); for (const q of [1, 3]) T.rod(W((axles[q].x + axles[q + 1].x) / 2, y, zs + 0.18), W((axles[q].x + axles[q + 1].x) / 2, y, axles[q].radius), 0.05, steel); });
      lamps(k, hl - 0.3, [-0.36, 0.36], up(hl - 0.36) + 0.15, 0.12);
      if (d.attached('bonnet')) { const a = hl - 0.76, b = hl - 0.46; T.quad(W(a, -0.24, up(a) + 0.02), W(b, -0.24, up(b) + 0.02), W(b, 0.24, up(b) + 0.02), W(a, 0.24, up(a) + 0.02), P(0.86)); T.box(W, a + 0.02, a + 0.06, -0.18, 0.18, up(a), up(a) + 0.04, BLACK); }
      if (d.attached('bumperF')) for (let q = 0; q < 6; q++) { const y = -hw + 0.06 + (q * (2 * hw - 0.12)) / 6; T.box(W, hl - 0.02, hl + 0.05, y, y + (2 * hw - 0.12) / 6, nose - 0.04, nose + 0.05, q % 2 ? BLACK : solid(226, 178, 48)); }
      if (d.attached('doorL')) { block(-1, -0.95, -0.25, inn + 0.02, out - 0.03, z, z + 0.15, P(0.84)); T.rod(W(-0.1, -out + 0.1, z + 0.04), W(0.5, -out + 0.1, z + 0.04), 0.03, solid(120, 86, 58)); }
      if (d.attached('doorR')) { T.rod(W(-0.95, out - 0.13, z + 0.08), W(-0.3, out - 0.13, z + 0.08), 0.13, solid(120, 86, 58)); T.rod(W(-0.95, out - 0.13, z + 0.08), W(-1.15, out - 0.13, z + 0.02), 0.06, solid(92, 74, 64)); }
      if (d.attached('bumperR')) T.box(W, -hl - 0.13, -hl, -0.3, 0.3, zt - 0.34, zt - 0.14, solid(110, 104, 74));
      T.rod(W(last.x, 0, nose - 0.02), W(-hl - 0.08, 0, nose - 0.02), 0.08, steel);
      tailLamps(k, -hl, hw - 0.1, zt - 0.2);
    },
    crown(k) {
      const { T, W, P, cab, cf, cr, w, zt } = k, h = cab - zt;
      turret(k, this.turret, { x: cf - 0.02, up: 0.5, wide: 0.13, tall: 0.1 })();
      // a lid propped open behind, and slots to see out of
      T.quad(W(cr + 0.22, -w * 0.4, cab), W(cr + 0.22, w * 0.4, cab), W(cr + 0.06, w * 0.4, cab + 0.3), W(cr + 0.06, -w * 0.4, cab + 0.3), P(0.9));
      for (const a of [-1.5, -0.8, 0.8, 1.5]) { const x = (cf + cr) / 2 + Math.cos(a) * ((cf - cr) / 2 - 0.02), y = Math.sin(a) * w * 0.97; T.box(W, x - 0.035, x + 0.035, y - 0.035, y + 0.035, zt + h * 0.56, zt + h * 0.64, BLACK); }
    },
    strip(k) {
      const { T, W, d, hl, hw, zt, nose, both, first, last, c, paint, solid, m } = k, up = deckOf(this.hull(k));
      stripes(k, m.cabinFront + 0.06, hl - 0.06, up);
      cockpit(k, this.turret, -1.1, -0.56, -hl + 0.08);
      both((s) => { if (d.attached(s < 0 ? 'wingL' : 'wingR')) hoop(T, c, W, paint, first, s, 1.7, 0.2); hoop(T, c, W, paint, last, s, 1.4, 2.7); });
      lamps(k, hl - 0.24, [-0.3, 0.3], up(hl - 0.3) + 0.13, 0.11);
      if (d.attached('bumperF')) nudge(k, 1, 0.36, nose, 0.12);
      T.box(W, -hl + 0.02, -hl + 0.09, -0.34, 0.34, zt, zt + 0.22, solid(60, 62, 66)); T.box(W, -hl, -hl + 0.025, -0.3, 0.3, zt + 0.03, zt + 0.19, d.radiator > 0.3 ? solid(150, 112, 66) : BLACK);
      if (d.attached('bumperR')) nudge(k, -1, 0.32, nose, 0);
      tailLamps(k, -hl, hw - 0.1, nose + 0.08);
    },
  },

  // --- the oldest: a narrow body slung between two tall frames that the tracks run right round, with a box hung on the outside of each ---
  agatha: {
    hull: ({ hl, hw, zs, zt, nose, run, m }) => {
      const slope = m.open ? 0.7 : 0.9;
      return [
        { x: -hl, belly: hw - 0.03, wide: hw, lo: nose - 0.12, mid: nose - 0.08, top: nose + 0.05 },
        { x: -hl + slope * 0.7, belly: hw - 0.03, wide: hw, lo: zs + 0.62 * (nose - zs) * (1 - (slope * 0.7) / run), mid: zs + (nose - zs) * (1 - (slope * 0.7) / run), top: zt },
        { x: -hl + run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.05, top: zt },
        { x: hl - run, belly: hw - 0.03, wide: hw, lo: zs, mid: zs + 0.05, top: zt },
        { x: hl - slope, belly: hw - 0.03, wide: hw, lo: zs + 0.3 * (nose - zs), mid: zs + 0.36 * (nose - zs), top: zt },
        { x: hl, belly: hw - 0.03, wide: hw, lo: nose - 0.05, mid: nose, top: nose + 0.05 },
      ];
    },
    turret: [
      { front: 0, back: 0, wide: 1, up: 0, nose: 0.25, tail: 0.25 },
      { front: 0, back: 0, wide: 1, up: 0.4, nose: 0.25, tail: 0.25 },
      { front: 0.1, back: 0.06, wide: 0.96, up: 0.96, nose: 0.25, tail: 0.25 },
      { front: 0.14, back: 0.1, wide: 0.92, up: 1, nose: 0.25, tail: 0.25 },
    ],
    dress(k) {
      const { T, W, P, d, hl, hw, zt, nose, cr, steel, solid, both, block, out } = k;
      frames(k, 0.05, P(0.86));
      grilles(k, -hl + 1.2, cr - 0.2, 0.7, 6);
      // the boxes on the sides, sloped off at the front, with a bung in each
      both((s) => {
        if (!d.attached(s < 0 ? 'doorL' : 'doorR')) return;
        const y0 = s * (out - 0.06), y1 = s * (out + 0.32), z0 = 0.86, z1 = 1.62, plan: [number, number][] = [[1.1, y0], [0.72, y1], [-0.62, y1], [-0.85, y0]], a = plan.map(([x, y]) => W(x, y, z0)), b = plan.map(([x, y]) => W(x, y, z1));
        T.loft(a, b, (q) => P([0.98, 0.9, 0.76, 0.6][q])); T.fan(b, P(1.04)); T.fan(a, P(0.5));
        const g = [0.92, s * (out + 0.13), 1.26]; T.rod(W(g[0], g[1], g[2]), W(g[0] + 0.32, g[1], g[2]), 0.2, steel); T.rod(W(g[0] + 0.3, g[1], g[2]), W(g[0] + 0.41, g[1], g[2]), 0.16, solid(206, 66, 44));
        for (let x = -0.5; x < 0.7; x += 0.2) for (const z of [0.93, 1.55]) T.box(W, x - 0.018, x + 0.018, y1 - 0.014, y1 + 0.014, z - 0.018, z + 0.018, P(1.12));
        block(s, -0.3, 0.1, out + 0.31, out + 0.335, 1.28, 1.34, BLACK);
      });
      // a beam chained across the top, to go under the tracks when it is stuck, on the rails that it slides along
      both((s) => T.rod(W(-hl + 1.1, s * (hw - 0.12), zt + 0.06), W(cr - 0.1, s * (hw - 0.12), zt + 0.06), 0.06, steel));
      if (d.attached('bumperR')) { T.box(W, -1.5, -1.2, -out + 0.1, out - 0.1, 2.36, 2.6, solid(122, 88, 56)); both((s) => T.box(W, -1.52, -1.18, s * 0.8 - 0.04, s * 0.8 + 0.04, 2.34, 2.62, steel)); both((s) => T.rod(W(-1.35, s * (hw - 0.12), zt + 0.06), W(-1.35, s * (hw - 0.12), 2.38), 0.07, steel)); }
      // one exhaust, up and over the roof
      T.rod(W(0.1, 0, zt), W(0.1, 0, zt + 0.3), 0.14, solid(120, 86, 58)); T.rod(W(0.1, 0, zt + 0.28), W(-0.95, 0, zt + 0.22), 0.13, solid(120, 86, 58));
      if (d.attached('bumperF')) for (let q = 0; q < 8; q++) { const y = -hw + 0.04 + (q * (2 * hw - 0.08)) / 8; T.box(W, hl - 0.03, hl + 0.07, y, y + (2 * hw - 0.08) / 8, nose - 0.05, nose + 0.06, q % 2 ? BLACK : solid(226, 178, 48)); }
      lamps(k, hl - 0.32, [-0.62, 0.62], nose + 0.36, 0.11);
      tailLamps(k, -hl, hw - 0.14, nose);
    },
    crown(k) {
      const { T, W, P, d, cab, cf, w, zt } = k, h = cab - zt;
      // a cab rather than a turret: this is the one part of it that never went round, so it stays put whatever it is told
      turret(k, this.turret, { x: cf - 0.02, up: 0.36, wide: 0.13, tall: 0.1 })();
      if (d.attached('bonnet')) for (const s of [-1, 1]) { T.box(W, cf - 0.06, cf + 0.03, s * w * 0.6 - 0.16, s * w * 0.6 + 0.16, zt + h * 0.35, zt + h * 0.85, P(0.92)); T.box(W, cf + 0.025, cf + 0.035, s * w * 0.6 - 0.1, s * w * 0.6 + 0.1, zt + h * 0.6, zt + h * 0.68, BLACK); }
    },
    strip(k) {
      const { T, W, P, d, hl, hw, zt, nose, both, m, solid } = k, up = deckOf(this.hull(k));
      frames(k, 0.05, P(0.96), true);
      stripes(k, m.cabinFront + 0.12, hl - 0.05, up);
      cockpit(k, this.turret, -2.02, -0.72, -hl + 0.5);
      if (d.attached('bumperF')) nudge(k, 1, 0.5, nose, 0.2);
      lamps(k, hl - 0.3, [-0.55, 0.55], up(hl - 0.36) + 0.12, 0.1);
      both((s) => { const y = s * 0.42; T.box(W, -hl + 0.3, -hl + 0.42, y - 0.3, y + 0.3, zt - 0.05, zt + 0.34, solid(60, 62, 66)); T.box(W, -hl + 0.27, -hl + 0.305, y - 0.25, y + 0.25, zt, zt + 0.29, d.radiator > 0.3 ? solid(150, 112, 66) : BLACK); });
      if (d.attached('bumperR')) nudge(k, -1, 0.5, nose - 0.06, 0);
      tailLamps(k, -hl, hw - 0.12, nose + 0.02);
    },
  },
};

/** the plates inside each track that is taller than the hull, `gap` in from the edges of it. On a racer they are drilled full of holes */
function frames(k: Kit, gap: number, col: number, drilled = false) {
  const { T, W, P, d, first: F, last: B, both, inn, out, steel } = k, [u, up] = GEAR[k.m.make!].over![0], fz = F.radius + (F.up ?? 0), bz = B.radius + (B.up ?? 0), px = B.x + (F.x - B.x) * u, low = F.radius + 0.12, foot = k.c.rig.gear.spec.axles;
  const r = F.radius - 0.1, back: [number, number][] = [[foot[foot.length - 2].x - 0.1, low], [B.x - r * 0.7, bz - r * 0.6], [B.x - r * 0.75, bz + r * 0.5], [B.x, bz + r], [(px + B.x) / 2, (bz + fz + up + r) / 2 + 0.02]], front: [number, number][] = [[(px + B.x) / 2, (bz + fz + up + r) / 2 + 0.02], [px, fz + up + 0.2], [F.x, fz + r], [F.x + r * 0.75, fz + r * 0.4], [F.x + r * 0.6, fz - r * 0.6], [foot[1].x + 0.1, low]];
  const mid: [number, number] = [(px + B.x) / 2, low];
  both((s) => {
    // the front half of it goes with the mudguard
    const plate = (line: [number, number][], y: number) => T.fan(line.map(([x, z]) => W(x, y, z)), col);
    const part = (line: [number, number][]) => { plate(line, s * (out - gap)); plate(line, s * (inn + gap)); };
    part([...back, mid]);
    if (d.attached(s < 0 ? 'wingL' : 'wingR')) part([mid, ...front]);
    const y = s * (out - gap + 0.008), line = (x: number) => (x > px ? fz + up + ((x - px) / (F.x - px)) * -up : bz + ((x - B.x) / (px - B.x)) * (fz + up - bz));
    for (let x = B.x + 0.25; x < F.x - 0.1; x += drilled ? 0.36 : 0.24) {
      if (x > mid[0] && !d.attached(s < 0 ? 'wingL' : 'wingR')) break;
      if (drilled) T.fan(Array.from({ length: 10 }, (_, q) => W(x + Math.cos(q * 0.6283) * 0.12, y, (low + line(x)) / 2 + 0.05 + Math.sin(q * 0.6283) * 0.12)), BLACK);
      else T.box(W, x - 0.018, x + 0.018, y - 0.012, y + 0.012, line(x) + 0.02, line(x) + 0.055, P(1.1));
    }
    T.rod(W(F.x, s * (out - 0.02), fz), W(F.x, s * (out + 0.03), fz), 0.24, steel); T.rod(W(B.x, s * (out - 0.02), bz), W(B.x, s * (out + 0.03), bz), 0.24, steel);
  });
}

/** One of a pair in its own frame, without its tracks (`drawTracks`). `W` puts a point where the dents have left it, and `cab` is how high its top is */
export function buildPair(T: Tris, c: Car, W: Put, cab: number) {
  const pair = PAIRS[c.model.make!], k = kitOf(T, c, W, cab), { open, cabinFront, cabinRear } = c.model;
  shell(k, pair.hull(k), open ? [cabinRear + 0.05, cabinFront - 0.12] : undefined);
  if (open) return pair.strip(k);
  pair.dress(k); pair.crown(kitOf(T, c, c.model.make === 'agatha' ? W : turned(W, c.aim, (cabinFront + cabinRear) / 2), cab));
}

/** how the running gear of each looks: spokes or a plain dish, how much the top run sags, and the little wheels that hold it up */
export const GEAR: Record<NonNullable<Car['model']['make']>, { spokes: number; sag: number; idlers: number; over?: [number, number][] }> = {
  mabel: { spokes: 0, sag: 0.02, idlers: 3 }, olga: { spokes: 5, sag: 0.16, idlers: 0 }, colette: { spokes: 0, sag: 0.02, idlers: 2 },
  dot: { spokes: 0, sag: 0.03, idlers: 1 }, agatha: { spokes: 0, sag: 0, idlers: 0, over: [[0.66, 0.22]] },
};
