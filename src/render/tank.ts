import type { Car } from '../sim/car';
import { mix, rgb, RGB } from './color';
import { GLOW, Mat, NONE, P3, Tris } from './gl';
import { GEAR } from './pairs';

const pack = Tris.pack;
export type Put = (x: number, y: number, z: number) => P3;

/** a link of track along its run, and how much of that is steel rather than the gap to the next, m */
const LINK = 0.17, PLATE = 0.82;
/** how high the plates over the tracks are, and the sides hung from them reach down to, m */
const GUARD = 1.2, SKIRT = 0.74;

/** points of whichever wheel or link is being drawn, and the way each spoke of the wheel lies */
const P = new Float64Array(36 * 3), COS = new Float64Array(12), SIN = new Float64Array(12);

/** service paint: whatever colour was asked for, with some mud in it. A racing one is kept clean */
const paintOf = (c: Car): RGB => (c.model.open ? rgb(c.color) : mix(rgb(c.color), [92, 88, 62], 0.42));

/** its number, in figures `dw` wide and `dh` high round the middle of something flat: `at` is a point so far across and up that */
export function drawNumber(T: Tris, c: Car, dw: number, dh: number, at: (u: number, v: number) => P3) {
  const s = String(c.number), ink = pack([17, 17, 17]);
  [...s].forEach((g, i) => {
    const y0 = (i - s.length / 2) * dw, u = +g / 10, p = [at(y0, dh / 2), at(y0 + dw, dh / 2), at(y0 + dw, -dh / 2), at(y0, -dh / 2)], uv = [[u, 0], [u + 0.1, 0], [u + 0.1, 1], [u, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) T.vert(p[k], ink, uv[k][0], uv[k][1], c.wrecked ? 0.27 : 0.95);
  });
}

/** the same, for what goes round with a turret on a ring in the middle of `x` */
export const turned = (W: Put, aim: number, x: number): Put => { if (!aim) return W; const C = Math.cos(aim), S = Math.sin(aim); return (px, py, pz) => W(x + (px - x) * C - py * S, (px - x) * S + py * C, pz); };

/** an outline seen from the side, made solid between `y0` and `y1`. `col` colours each face along it, NONE leaves one out */
export function slab(T: Tris, W: Put, side: [number, number][], y0: number, y1: number, col: (i: number) => number, ends: number) {
  const a = side.map(([x, z]) => W(x, y0, z)), b = side.map(([x, z]) => W(x, y1, z));
  T.loft(a, b, col);
  if (ends !== NONE) { T.fan(a, ends); T.fan(b, ends); }
}

/**
 * The hull and turret of a tank in its own frame, without its tracks. `W` puts a point where the dents have left it, and `cab`
 * is how high the top of the turret is. There is no gun: the hole for one is plugged.
 */
export function buildTank(T: Tris, c: Car, W: Put, cab: number) {
  const m = c.model, d = c.damage, o = m.monster!, wreck = c.wrecked, hl = m.length / 2, hw = m.width / 2, zs = m.rideHeight - 0.06, zt = m.rideHeight + m.bodyHeight;
  const wear = 1 - Math.min(d.chassis, 1), soot: RGB = [28, 25, 22], out = o.wheelY + o.tyreWidth / 2, rise = o.bow!.rise, run = o.bow!.run;
  const paint = mix(paintOf(c), soot, wreck ? 0.7 : wear * 0.4);
  const P = (k: number) => pack(paint, k), dark = P(0.5), steel = pack(wreck ? [44, 42, 40] : [104, 102, 98]), black = pack([24, 24, 26]), worn = pack(wreck ? [40, 36, 33] : [120, 86, 58]);
  const cream = pack(wreck ? [74, 70, 64] : [236, 226, 200]), amber = pack(wreck ? [60, 50, 30] : [226, 178, 48]), lead = pack([30, 29, 28]);

  // --- hull: the belly slopes up to a nose at each end, which is what rides over things ---
  const nose = zs + rise, deck = hl - 0.95;
  const n = 6, along = (a: [number, number], b: [number, number]) => Array.from({ length: n }, (_, k): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  const line: [number, number][] = [...along([hl - run, zs], [-hl + run, zs]), [-hl, nose], [-hl, zt - 0.02], ...along([-hl + 0.1, zt], [deck, zt]), [hl, nose + 0.02], [hl, nose - 0.02]];
  slab(T, W, line, -hw, hw, (i) => (i < n ? dark : i < n + 2 ? P(0.72) : i < 2 * n + 2 ? P(0.96) : i === 2 * n + 2 ? P(1.08) : P(0.68)), P(0.62));
  // the boxes over the tracks
  for (const s of [-1, 1]) slab(T, W, [...along([deck, GUARD + 0.03], [-hl + 0.25, GUARD + 0.03]), [-hl + 0.12, GUARD + 0.03], ...along([-hl + 0.25, zt], [deck - 0.2, zt]), [deck - 0.2, zt]], s * (hw - 0.02), s * (out - 0.06), (i) => (i < n ? dark : i === 2 * n + 1 ? P(1.05) : P(0.94)), P(0.8));

  // --- mudguards and skirts, which hang on by a few bolts ---
  const [front, rear] = [o.halfL + 0.06, -o.halfL - 0.02], plate = (x0: number, x1: number, s: number, z0: number, z1: number, col: number) => {
    const y = s * (out + 0.02), a = W(x0, y, z1), b = W(x1, y, z1), e = W(x1, y, z0), f = W(x0, y, z0);
    T.quad(a, b, e, f, col);
    T.quad(W(x0, y, z1), W(x1, y, z1), W(x1, y - s * 0.05, z1), W(x0, y - s * 0.05, z1), col);
    T.quad(f, e, W(x1, y - s * 0.05, z0), W(x0, y - s * 0.05, z0), dark);
    for (const x of [x0 + 0.1, x1 - 0.1]) T.box(W, x - 0.025, x + 0.025, Math.min(y, y + s * 0.015), Math.max(y, y + s * 0.015), z1 - 0.1, z1 - 0.05, steel);
  };
  for (const s of [-1, 1]) {
    const L = s < 0, wing = d.attached(L ? 'wingL' : 'wingR'), door = d.attached(L ? 'doorL' : 'doorR'), y0 = s * (hw - 0.01), y1 = s * (out + 0.02);
    const sheet = (line: [number, number][], col: (i: number) => number) => {
      const p = (y: number, dz: number) => line.map(([x, z]) => W(x, y, z + dz));
      T.loft(p(y0, 0), p(y1, 0), col, false); T.loft(p(y0, -0.035), p(y1, -0.035), () => dark, false); T.loft(p(y1, 0), p(y1, -0.035), () => P(0.8), false);
    };
    if (wing) {
      sheet([[deck - 0.25, GUARD + 0.03], [2.1, GUARD + 0.03], [front - 0.35, GUARD + 0.01], [front, GUARD - 0.12], [front + 0.06, GUARD - 0.32]], (i) => (i === 3 ? cream : P(0.98)));
      plate(1.05, 1.95, s, SKIRT, GUARD + 0.02, P(0.88)); plate(0.1, 1.01, s, SKIRT, GUARD + 0.02, P(0.84));
    }
    sheet([[-hl + 0.3, GUARD + 0.03], [rear + 0.2, GUARD + 0.02], [rear, GUARD - 0.14]], () => P(0.9));
    if (door) { plate(-0.85, 0.06, s, SKIRT, GUARD + 0.02, P(0.88)); plate(-1.8, -0.89, s, SKIRT, GUARD + 0.02, P(0.84)); }
    // what the crew has strapped on: a box, a rolled tarpaulin, a shovel
    if (door) { T.box(W, -1.75, -0.95, Math.min(s * (out - 0.42), s * (out - 0.1)), Math.max(s * (out - 0.42), s * (out - 0.1)), zt, zt + 0.2, P(0.76)); for (const x of [-1.6, -1.1]) T.box(W, x - 0.02, x + 0.02, Math.min(s * (out - 0.43), s * (out - 0.09)), Math.max(s * (out - 0.43), s * (out - 0.09)), zt, zt + 0.21, steel); }
    if (wing) { T.rod(W(0.2, s * (out - 0.22), zt + 0.05), W(1.2, s * (out - 0.22), zt + 0.05), 0.04, worn); T.box(W, 1.2, 1.42, s * (out - 0.22) - 0.09, s * (out - 0.22) + 0.09, zt + 0.03, zt + 0.07, steel); }
  }

  // --- nose: spare links bolted across the front as extra armour, headlamps, towing eyes, a striped plate ---
  const slope = (u: number, up: number): [number, number] => [deck + (hl - deck) * u + up * 0.35, zt + (nose + 0.02 - zt) * u + up];
  if (d.attached('bonnet')) for (let k = 0; k < 7; k++) {
    const y = -0.72 + k * 0.24, [xa, za] = slope(0.3, 0.05), [xb, zb] = slope(0.75, 0.05), [xc, zc] = slope(0.3, 0), [xe, ze] = slope(0.75, 0), q = (x: number, z: number, e: number) => W(x, y + e, z);
    T.quad(q(xa, za, -0.1), q(xa, za, 0.1), q(xb, zb, 0.1), q(xb, zb, -0.1), k % 2 ? steel : pack(wreck ? [38, 36, 34] : [88, 84, 80]));
    T.quad(q(xb, zb, -0.1), q(xb, zb, 0.1), q(xe, ze, 0.1), q(xe, ze, -0.1), black); T.quad(q(xa, za, -0.1), q(xb, zb, -0.1), q(xe, ze, -0.1), q(xc, zc, -0.1), black); T.quad(q(xa, za, 0.1), q(xb, zb, 0.1), q(xe, ze, 0.1), q(xc, zc, 0.1), black);
  }
  const low = (u: number): [number, number] => [hl - run * u + 0.02, nose - rise * u - 0.02];
  if (d.attached('bumperF')) {
    const [x0, z0] = low(0.02), [x1, z1] = low(0.3);
    for (let k = 0; k < 12; k++) { const y = -hw + (k * hw) / 6; T.quad(W(x0, y, z0), W(x0, y + hw / 6, z0), W(x1, y + hw / 6, z1), W(x1, y, z1), k % 2 ? black : amber); }
    for (const y of [-0.55, 0.55]) T.rod(W(hl + 0.06, y - 0.07, nose - 0.06), W(hl + 0.06, y + 0.07, nose - 0.06), 0.11, steel);
  }
  for (const y of [-0.98, 0.98]) if (!wreck && d.crush.front < 45) { T.box(W, deck + 0.02, deck + 0.2, y - 0.1, y + 0.1, GUARD + 0.05, GUARD + 0.24, P(0.7)); T.box(W, deck + 0.2, deck + 0.22, y - 0.08, y + 0.08, GUARD + 0.07, GUARD + 0.22, pack([255, 240, 190]), GLOW); }

  // --- engine deck: grilles under a lifting cover, stacks up the back ---
  const xr = -hl + 0.18, xg = m.cabinRear - 0.18;
  if (d.attached('boot')) { T.box(W, xr, xg, -0.66, 0.66, zt, zt + 0.05, P(0.84)); for (let k = 0; k < 6; k++) { const x = xr + 0.1 + ((xg - xr - 0.2) * k) / 5.4; for (const s of [-1, 1]) T.box(W, x, x + 0.08, Math.min(s * 0.1, s * 0.58), Math.max(s * 0.1, s * 0.58), zt + 0.045, zt + 0.065, black); } }
  else {
    const hot = d.fire > 0 ? pack([190, 90, 30]) : pack(mix([122, 120, 116], [42, 32, 26], 1 - Math.max(0, d.engine)));
    T.box(W, xr, xg, -0.64, 0.64, zt, zt + 0.012, black); T.box(W, xr + 0.15, xg - 0.12, -0.3, 0.3, zt, zt + 0.07, hot);
    for (let k = 0; k < 4; k++) T.rod(W(xr + 0.25 + k * 0.2, -0.42, zt + 0.05), W(xr + 0.25 + k * 0.2, 0.42, zt + 0.05), 0.07, steel);
  }
  for (const s of [-1, 1]) { T.rod(W(-hl - 0.04, s * 0.5, nose - 0.05), W(-hl - 0.04, s * 0.5, zt + 0.32), 0.17, worn); T.rod(W(-hl - 0.04, s * 0.5, zt + 0.32), W(-hl - 0.2, s * 0.5, zt + 0.42), 0.15, worn); }
  if (d.attached('bumperR')) { T.box(W, -hl - 0.22, -hl - 0.02, -0.34, 0.34, nose - 0.02, nose + 0.3, P(0.7)); T.rod(W(-hl - 0.2, 0, nose - 0.16), W(-hl, 0, nose - 0.16), 0.13, steel); }
  if (!wreck) for (const s of [-1, 1]) T.box(W, -hl - 0.05, -hl - 0.01, s * 0.74 - 0.06, s * 0.74 + 0.06, nose + 0.12, nose + 0.2, pack(c.controls.brake > 0 ? [255, 48, 32] : [150, 28, 20]), c.controls.brake > 0 ? GLOW : undefined);

  // --- turret: a cast tub, wider at its foot ---
  const V = turned(W, c.aim, (m.cabinFront + m.cabinRear) / 2);
  const w = hw - m.shoulder - m.cabinInset, cf = m.cabinFront, cr = m.cabinRear, N = 20, z1 = cab;
  const ring = (front: number, rear: number, half: number, z: number) => Array.from({ length: N }, (_, k) => {
    // rounded at the front, squarer behind
    const t = ((k + 0.5) / N) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), e = x > 0 ? 0.8 : 0.5, sg = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p;
    return V((front + rear) / 2 + (sg(x, e) * (front - rear)) / 2, sg(y, e) * half, z);
  });
  const h = z1 - zt, tub = [ring(cf - 0.12, cr + 0.1, w - 0.1, zt), ring(cf, cr, w, zt + h * 0.22), ring(cf - m.rakeFront * 0.62, cr + m.rakeRear * 0.55, w - m.tumble * 0.6, zt + h * 0.75), ring(cf - m.rakeFront, cr + m.rakeRear, w - m.tumble - 0.06, z1)];
  T.loft(tub[0], tub[1], () => P(0.6)); T.loft(tub[1], tub[2], (i) => P(0.92 + (i % 2) * 0.02)); T.loft(tub[2], tub[3], () => P(1.02)); T.fan(tub[3], P(1.06));
  // where the gun went: a mantlet, and a bung in it
  const gx = cf - 0.12, gz = zt + h * 0.42;
  T.box(V, gx - 0.12, gx + 0.16, -0.34, 0.34, gz - 0.2, gz + 0.2, P(0.82));
  T.rod(V(gx + 0.1, 0, gz), V(gx + 0.42, 0, gz), 0.3, steel); T.rod(V(gx + 0.4, 0, gz), V(gx + 0.52, 0, gz), 0.24, pack(wreck ? [60, 40, 34] : [206, 66, 44]));
  T.rod(V(gx + 0.1, 0.24, gz + 0.06), V(gx + 0.2, 0.24, gz + 0.06), 0.09, black);
  // stowage bin on the back of it, cupola and hatch, aerial
  T.box(V, cr - 0.3, cr + 0.1, -w * 0.62, w * 0.62, zt + h * 0.24, zt + h * 0.76, P(0.78));
  T.rod(V(cr - 0.32, -w * 0.5, zt + h * 0.84), V(cr - 0.32, w * 0.5, zt + h * 0.84), 0.2, pack(wreck ? [44, 42, 36] : [138, 128, 92]));
  const lid = (r: number, z: number) => Array.from({ length: 10 }, (_, k) => V(-0.4 + Math.cos(k * 0.6283) * r, w * 0.42 + Math.sin(k * 0.6283) * r, z));
  T.loft(lid(0.27, z1 - 0.02), lid(0.25, z1 + 0.1), () => P(0.86)); T.fan(lid(0.25, z1 + 0.1), P(0.98)); T.fan(lid(0.15, z1 + 0.112), P(0.8));
  T.rod(V(-0.62, -w * 0.5, z1 - 0.03), V(-0.86, -w * 0.52, z1 + 1.25), 0.025, lead);
  if (!wreck) T.box(V, -0.94, -0.7, -w * 0.52 - 0.01, -w * 0.52 + 0.01, z1 + 0.86, z1 + 1.02, pack([206, 66, 44]));

  // its number on the roof and on both sides of the turret
  const white = pack(wreck ? [68, 68, 68] : [244, 240, 230]);
  const disc = Array.from({ length: 16 }, (_, k) => V(0.22 + Math.cos(k * 0.3927) * 0.33, -0.16 + Math.sin(k * 0.3927) * 0.33, z1 + 0.012)), dw = 0.33 * (c.number > 9 ? 0.76 : 0.95);
  T.fan(disc, white);
  drawNumber(T, c, dw, dw * 1.5, (u, v) => V(0.22 + v, -0.16 + u, z1 + 0.022));
}

/**
 * The running gear: every wheel where its springs have it, and each track laid round them link by link, as far along as it has
 * run. `M` takes a point of the hull to the world; `T` is drawn as it is. All of it is made again every frame, for every tank there
 * is, so it is worked out in numbers and not in little arrays.
 */
export function drawTracks(T: Tris, c: Car, M: Mat) {
  const W: Put = (x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
  /** put a point of the hull in the list, as number `i` */
  const put = (i: number, x: number, y: number, z: number) => {
    P[i * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; P[i * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; P[i * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
  };
  const { gear } = c.rig, { axles } = gear.spec, o = c.model.monster!, half = o.tyreWidth / 2, wreck = c.wrecked, last = axles.length - 1;
  const link = pack(wreck ? [40, 37, 35] : [82, 78, 74]), edge = pack(wreck ? [30, 28, 26] : [52, 49, 47]), cleat = pack(wreck ? [48, 44, 42] : [112, 106, 100]), inner = pack([34, 32, 31]);
  const rubber = pack([32, 32, 34]), face = pack(mix(paintOf(c), [28, 25, 22], wreck ? 0.7 : 0.25)), hub = pack(wreck ? [54, 50, 48] : [132, 130, 126]);
  const look = c.model.make ? GEAR[c.model.make] : undefined;
  for (const side of [0, 1]) {
    const s = side ? 1 : -1, y = s * o.wheelY;
    const at = axles.map((ax, k) => ({ x: ax.x, z: ax.radius + (ax.up ?? 0) + Math.max(-0.12, Math.min(0.42, gear.comp[k * 2 + side])), r: ax.radius })).filter((_, k) => k === 0 || k === last || !c.damage.wheelOff[k * 2 + side]);
    // --- wheels, with a bar across to show them turning ---
    for (const q of at) {
      const end = q === at[0] || q === at[at.length - 1], r = q.r - 0.05, t = -gear.run[side] / q.r, C = Math.cos(t), S = Math.sin(t), w = half * 0.62;
      for (let k = 0; k < 12; k++) { const a = k * 0.5236 + t; COS[k] = Math.cos(a); SIN[k] = Math.sin(a); }
      /** twelve points round it, from number `i`, and the band of faces between two lots of them */
      const ring = (i: number, yy: number, R: number) => { for (let k = 0; k < 12; k++) put(i + k, q.x + COS[k] * R, y + yy, q.z + SIN[k] * R); };
      const band = (i: number, j: number, even: number, odd: number) => { for (let k = 0; k < 12; k++) { const n = (k + 1) % 12; T.face(P, i + k, i + n, j + n, j + k, k % 2 ? odd : even); } };
      const tread = end ? hub : rubber;
      ring(0, -w, r); ring(12, w, r); band(0, 12, tread, tread);
      ring(0, s * w, r); ring(12, s * w, r * 0.78); ring(24, s * (w - 0.07), r * 0.34);
      band(0, 12, tread, tread); band(12, 24, face, end ? inner : face);
      T.fan(Array.from({ length: 12 }, (_, k) => W(q.x + COS[k] * r * 0.3, y + s * (w - 0.02), q.z + SIN[k] * r * 0.3)), hub);
      if (end) for (let k = 0; k < 12; k += 2) { const a = k * 0.5236 + t, p = (R: number) => W(q.x + Math.cos(a) * R, y + s * w, q.z + Math.sin(a) * R); T.rod(p(r * 0.85), p(r + 0.07), 0.07, hub); }
      else if (look?.spokes) for (let k = 0; k < look.spokes; k++) { const a = (k * 2 * Math.PI) / look.spokes + t, p = (R: number) => W(q.x + Math.cos(a) * R, y + s * w, q.z + Math.sin(a) * R); T.rod(p(r * 0.24), p(r * 0.8), 0.085, face); }
      else T.rod(W(q.x - C * r * 0.62, y + s * (w - 0.02), q.z - S * r * 0.62), W(q.x + C * r * 0.62, y + s * (w - 0.02), q.z + S * r * 0.62), 0.05, hub);
    }
    // --- the path: along the top from the back, down round the front, and back along the ground ---
    const F = at[0], B = at[at.length - 1], low = at.slice(1, -1), path: [number, number][] = [];
    const arc = (q: typeof F, a: number, b: number, n = 5) => { for (let k = 0; k <= n; k++) { const t = a + ((b - a) * k) / n; path.push([q.x + Math.cos(t) * q.r, q.z + Math.sin(t) * q.r]); } };
    /** which way out of both of them a belt pulled tight round the outside runs, from p to q */
    const tight = (p: typeof F, q: typeof F) => Math.atan2(q.z - p.z, q.x - p.x) + Math.PI / 2 + Math.asin(Math.max(-1, Math.min(1, (q.r - p.r) / Math.hypot(q.x - p.x, q.z - p.z) || 0)));
    // (on the oldest it goes up and over a peak on the way: `over` is how far along from the back, and how much higher than the front wheel)
    const peak = (look?.over ?? []).map(([u, up]) => ({ x: B.x + (F.x - B.x) * u, z: F.z + up, r: 0.3 })), top = tight(peak[peak.length - 1] ?? B, F), rise = tight(B, peak[0] ?? F), down = tight(F, low[0] ?? B), up = tight(low[low.length - 1] ?? F, B), wrap = (a: number, near: number) => a - Math.round((a - near) / (2 * Math.PI)) * 2 * Math.PI;
    const tf = wrap(top, Math.PI / 2), df = wrap(down, -Math.PI / 4), ub = wrap(up, (-3 * Math.PI) / 4), tb = wrap(rise, Math.PI / 2);
    // (the top run hangs a little between the two)
    const a0: [number, number] = [B.x + Math.cos(tf) * B.r, B.z + Math.sin(tf) * B.r], a1: [number, number] = [F.x + Math.cos(tf) * F.r, F.z + Math.sin(tf) * F.r];
    if (peak.length) peak.forEach((q, k) => arc(q, k ? wrap(tight(peak[k - 1], q), Math.PI / 2) : tb, wrap(tight(q, peak[k + 1] ?? F), Math.PI / 2), 2));
    else for (let k = 0; k < 6; k++) { const u = k / 6; path.push([a0[0] + (a1[0] - a0[0]) * u, a0[1] + (a1[1] - a0[1]) * u - Math.abs(Math.sin(u * Math.PI)) * (look?.sag ?? 0.05)]); }
    // (and on some it runs over little wheels of its own)
    for (let k = 1; k <= (look?.idlers ?? 0); k++) { const u = k / (look!.idlers + 1), x = a0[0] + (a1[0] - a0[0]) * u, z = a0[1] + (a1[1] - a0[1]) * u - 0.16; T.rod(W(x, y - half * 0.4, z), W(x, y + half * 0.4, z), 0.2, hub); }
    arc(F, tf, df, 7);
    low.forEach((q, k) => arc(q, k ? -Math.PI / 2 : df, k < low.length - 1 ? -Math.PI / 2 : ub, k === 0 || k === low.length - 1 ? 3 : 1));
    arc(B, ub, tb - 2 * Math.PI, 7);
    // --- links along it ---
    const long = path.map((p, i) => { const q = path[(i + 1) % path.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); }), total = long.reduce((a, b) => a + b, 0), count = Math.round(total / LINK), step = total / count;
    let i = 0, gone = 0;
    const point = (d: number): [number, number] => {
      while (d > gone + long[i] && i < path.length * 2) { gone += long[i]; i = (i + 1) % path.length; if (gone > total * 1.5) break; }
      const p = path[i], q = path[(i + 1) % path.length], u = long[i] > 1e-6 ? (d - gone) / long[i] : 0;
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    };
    const run = ((gear.run[side] % step) + step) % step, odd = Math.floor(gear.run[side] / step);
    for (let k = 0; k < count; k++) {
      const a = point(run + k * step), b = point(run + (k + PLATE) * step), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // out from the belt
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, t = 0.05, dull = (k - odd) % 2 !== 0;
      /** a pair of points across it, `h` out from the belt */
      const pair = (i: number, px: number, pz: number, wide: number, h: number) => { const x = px + nx * h, z = pz + nz * h; put(i, x, y - wide, z); put(i + 1, x, y + wide, z); };
      pair(0, a[0], a[1], half, 0); pair(2, b[0], b[1], half, 0); pair(4, a[0], a[1], half, -t); pair(6, b[0], b[1], half, -t);
      T.face(P, 0, 1, 3, 2, link); T.face(P, 4, 5, 7, 6, inner);
      T.face(P, 0, 2, 6, 4, edge); T.face(P, 1, 3, 7, 5, edge); T.face(P, 0, 1, 5, 4, edge); T.face(P, 2, 3, 7, 6, edge);
      // a raised bar across each, which is what bites
      const g = 0.03, e = half * (dull ? 0.96 : 0.9), m0x = a[0] + (b[0] - a[0]) * 0.35, m0z = a[1] + (b[1] - a[1]) * 0.35, m1x = a[0] + (b[0] - a[0]) * 0.65, m1z = a[1] + (b[1] - a[1]) * 0.65;
      pair(8, m0x, m0z, e, g); pair(10, m1x, m1z, e, g); pair(12, m0x, m0z, e, 0); pair(14, m1x, m1z, e, 0);
      T.face(P, 8, 9, 11, 10, cleat); T.face(P, 12, 13, 9, 8, edge); T.face(P, 14, 15, 11, 10, edge);
    }
  }
}
