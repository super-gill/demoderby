import type { Car } from '../sim/car';
import { mix, rgb, RGB } from './color';
import { P3, Tris } from './gl';
import { drawNumber, type Put } from './tank';

const pack = Tris.pack, TAU = Math.PI * 2;

/** the duct round the fan, from its middle and forwards, m */
const FRONT = 0.24, BACK = 0.2, THICK = 0.035;
/** how many fingers the skirt has round it, and how far it bulges out past the hull, m */
const FINGERS = 44, BULGE = 0.13;

const radiusOf = (c: Car) => Math.sqrt(c.model.fan!.disc / Math.PI);
/** the edge of the hull seen from above: a rectangle with well rounded corners. `t` goes once round it, `inset` is how far in from the edge */
function edge(c: Car, t: number, inset: number): [number, number] {
  const a = t * TAU, p = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45, x = p(Math.cos(a)), y = p(Math.sin(a)), l = c.model.length / 2 - inset, w = c.model.width / 2 - inset;
  // narrower at the nose than the tail
  return [x * l, y * w * (x > 0 ? 1 - 0.16 * x * x : 1)];
}
const coat = (c: Car): RGB => mix(rgb(c.color), [28, 25, 22], c.wrecked ? 0.7 : (1 - Math.min(c.damage.chassis, 1)) * 0.4);

/** Everything on a hovercraft that keeps still: the tub, its padding, the duct and its rider. `W` puts a point where the dents have left it */
export function buildHover(T: Tris, c: Car, W: Put) {
  const m = c.model, d = c.damage, wreck = c.wrecked, hl = m.length / 2, hw = m.width / 2, zt = m.rideHeight + m.bodyHeight, paint = coat(c);
  const P = (k: number) => pack(paint, k), tone = (r: number, g: number, b: number) => pack(wreck ? mix([r, g, b], [28, 25, 22], 0.6) : [r, g, b]);
  const cream = tone(240, 234, 216), black = tone(28, 28, 31), pad = tone(122, 82, 52), steel = tone(176, 178, 182), floor = tone(58, 58, 62);

  // --- the tub: a smooth moulded shell, a cream line round it, the deck on top ---
  const N = 44, ring = (inset: number, z: number) => Array.from({ length: N }, (_, k) => { const [x, y] = edge(c, k / N, inset); return W(x, y, z); });
  const shell: [number, number][] = [[0.22, zt - 0.3], [0.02, zt - 0.17], [0, zt - 0.11], [0, zt - 0.06], [0.07, zt], [0.3, zt + 0.015]];
  const rings = shell.map(([i, z]) => ring(i, z)), shade = [0.55, 0.85, 0, 1.02, 1.08];
  for (let i = 0; i + 1 < rings.length; i++) T.loft(rings[i], rings[i + 1], () => (shade[i] ? P(shade[i]) : cream));
  T.fan(rings[0], P(0.4)); T.fan(rings[rings.length - 1], P(0.96));

  // --- padding, which comes off: along the deck each side, over the nose, and at the back ---
  const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: number) => T.box(W, x0, x1, Math.min(y0, y1), Math.max(y0, y1), z0, z1, col);
  for (const s of [-1, 1]) {
    if (d.attached(s < 0 ? 'doorL' : 'doorR')) for (const x of [-0.62, -0.18, 0.26]) block(x, x + 0.4, s * 0.52, s * 0.8, zt + 0.01, zt + 0.08, pad);
    if (d.attached(s < 0 ? 'wingL' : 'wingR')) {
      // a pod down each side of the fan, for the fuel and the battery
      const out = [[-0.72, 0.1], [-0.86, 0.24], [-1.5, 0.2], [-1.56, 0.02]].map(([x, z]) => [x, zt + z]), a = out.map(([x, z]) => W(x, s * 0.62, z)), b = out.map(([x, z]) => W(x, s * 0.84, z));
      T.loft(a, b, () => P(0.92)); T.fan(a, P(0.8)); T.fan(b, P(0.86));
    }
  }
  if (d.attached('bumperF')) for (const y of [-0.42, 0, 0.42]) block(hl - 0.34, hl - 0.12, y - 0.19, y + 0.19, zt - 0.02, zt + 0.07, pad);
  if (d.attached('bumperR')) for (const s of [-1, 1]) block(-hl + 0.06, -hl + 0.2, s * 0.3, s * 0.72, zt - 0.02, zt + 0.07, pad);

  // --- the cowl in front of the rider: two stripes over it and a little screen ---
  if (d.attached('bonnet')) {
    const side = [[1.34, 0.02, 0.2], [1.05, 0.15, 0.3], [0.72, 0.28, 0.36], [0.5, 0.3, 0.36]];
    const row = (q: number) => side.map(([x, z, w]) => W(x, w * q, zt + z)), foot = (s: number) => side.map(([x, , w]) => W(x, s * (w + 0.08), zt));
    const across = [-1, -0.62, -0.26, 0.26, 0.62, 1].map(row);
    across.slice(1).forEach((r, i) => T.loft(across[i], r, () => (i % 2 ? cream : P(1.05)), false));
    T.loft(foot(-1), across[0], () => P(0.88), false); T.loft(foot(1), across[5], () => P(0.88), false);
    T.quad(foot(-1)[3], foot(1)[3], across[5][3], across[0][3], black);
    T.loft([-0.36, -0.2, 0.2, 0.36].map((y) => W(0.72, y, zt + 0.27)), [-0.3, -0.17, 0.17, 0.3].map((y) => W(0.56, y, zt + 0.42)), () => tone(58, 74, 88), false);
  } else block(0.5, 1.1, -0.28, 0.28, zt + 0.01, zt + 0.05, floor);

  // --- handlebars, and the long seat the rider kneels astride ---
  const bar = zt + 0.4;
  T.rod(W(0.56, 0, zt), W(0.42, 0, bar), 0.06, steel); T.rod(W(0.42, -0.34, bar), W(0.42, 0.34, bar), 0.045, steel);
  for (const s of [-1, 1]) T.rod(W(0.42, s * 0.24, bar), W(0.4, s * 0.38, bar), 0.06, black);
  block(-0.68, 0.18, -0.17, 0.17, zt, zt + 0.14, black);
  rider(T, W, zt, { suit: P(0.62), trim: cream, black, helmet: cream, stripe: P(1.05), visor: tone(24, 30, 40) });

  // --- the duct: a deep ring sunk into the back deck, on four struts ---
  const f = m.fan!, R = radiusOf(c), M = 28, round = (x: number, r: number) => Array.from({ length: M }, (_, k) => { const a = (k / M) * TAU; return W(f.x + x, Math.cos(a) * r, f.z + Math.sin(a) * r); });
  const lip = round(FRONT, R + THICK * 0.4), outside = [round(FRONT - 0.03, R + THICK * 1.5), round(FRONT - 0.13, R + THICK), round(-BACK + 0.08, R + THICK), round(-BACK, R + THICK * 0.6)], inside = [round(FRONT - 0.05, R), round(-BACK, R)];
  T.loft(lip, outside[0], () => P(1.1)); T.loft(lip, inside[0], () => P(1));
  T.loft(outside[0], outside[1], () => P(1)); T.loft(outside[1], outside[2], () => cream); T.loft(outside[2], outside[3], () => P(0.95));
  T.loft(inside[0], inside[1], () => black); T.loft(outside[3], inside[1], () => P(0.7));
  for (const s of [-1, 1]) for (const x of [FRONT + 0.4, -BACK - 0.16]) T.rod(W(f.x + x, s * 0.5, zt), W(f.x + (x > 0 ? FRONT - 0.06 : -BACK + 0.04), s * R * 0.86, f.z + R * 0.5), 0.045, steel);
  // the engine sits low in front of the fan, with its shaft and the arms that hold it
  block(f.x + FRONT + 0.03, f.x + FRONT + 0.34, -0.18, 0.18, zt, zt + 0.3, floor); block(f.x + FRONT + 0.08, f.x + FRONT + 0.28, -0.24, 0.24, zt + 0.12, zt + 0.22, steel);
  T.rod(W(f.x - BACK + 0.04, 0, f.z), W(f.x + FRONT + 0.03, 0, f.z), 0.09, steel);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU + Math.PI / 2; T.rod(W(f.x - BACK + 0.05, 0, f.z), W(f.x - BACK + 0.05, Math.cos(a) * R, f.z + Math.sin(a) * R), 0.035, steel); }
  // the guard over the front of it: hoops and spokes of wire
  const wire = (x: number, r: number) => { const p = round(x, r); p.forEach((q, i) => i % 2 || T.rod(q, p[(i + 2) % M], 0.014, steel)); };
  for (const [r, x] of [[0.3, 0.07], [0.55, 0.055], [0.8, 0.03]]) wire(FRONT + x, R * r);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU, y = Math.cos(a), z = Math.sin(a); T.rod(W(f.x + FRONT + 0.08, y * 0.05, f.z + z * 0.05), W(f.x + FRONT - 0.01, y * R, f.z + z * R), 0.014, steel); }

  // --- its number, on a board either side of the duct ---
  for (const s of [-1, 1]) {
    const y = s * (R + THICK + 0.02), at = (x: number, z: number, o = 0) => W(f.x + 0.02 + x, y + s * o, f.z + 0.04 + z), a = [at(-0.24, -0.2), at(0.24, -0.2), at(0.24, 0.2), at(-0.24, 0.2)];
    T.fan(a, black); T.loft(a, [at(-0.24, -0.2, -0.05), at(0.24, -0.2, -0.05), at(0.24, 0.2, -0.05), at(-0.24, 0.2, -0.05)], () => black);
    T.fan([at(-0.21, -0.17, 0.004), at(0.21, -0.17, 0.004), at(0.21, 0.17, 0.004), at(-0.21, 0.17, 0.004)], cream);
    const dw = c.number > 9 ? 0.17 : 0.22;
    drawNumber(T, c, dw, 0.3, (u, v) => at(s * u, v, 0.012));
  }
}

/** leaning over the bars with knees up either side of the seat */
function rider(T: Tris, W: Put, z: number, k: { suit: number; trim: number; black: number; helmet: number; stripe: number; visor: number }) {
  const limb = (pts: P3[], w: number, col: number) => { for (let i = 0; i + 1 < pts.length; i++) T.rod(W(pts[i][0], pts[i][1], pts[i][2]), W(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]), w, col); };
  // hips, waist, chest and shoulders, as slices of a body leaning forwards
  const slice = (x: number, h: number, w: number, t: number) => Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU; return W(x + Math.sin(a) * t * 0.75, Math.cos(a) * w, z + h - Math.sin(a) * t * 0.6); });
  const body = [slice(-0.5, 0.17, 0.17, 0.13), slice(-0.42, 0.29, 0.17, 0.13), slice(-0.27, 0.44, 0.19, 0.13), slice(-0.13, 0.55, 0.21, 0.11), slice(-0.05, 0.6, 0.1, 0.07)];
  body.slice(1).forEach((s, i) => T.loft(body[i], s, () => (i === 2 ? k.trim : k.suit)));
  T.fan(body[0], k.suit); T.fan(body[4], k.black);
  for (const s of [-1, 1]) {
    limb([[-0.13, s * 0.2, 0.52], [0.1, s * 0.33, 0.38], [0.38, s * 0.31, 0.42]].map(([x, y, h]) => [x, y, z + h]), 0.1, k.suit);
    limb([[0.36, s * 0.31, z + 0.41], [0.44, s * 0.31, z + 0.41]], 0.11, k.black);
    limb([[-0.46, s * 0.13, 0.2], [0, s * 0.27, 0.3], [-0.24, s * 0.29, 0.06]].map(([x, y, h]) => [x, y, z + h]), 0.14, k.suit);
    limb([[-0.28, s * 0.29, z + 0.05], [-0.1, s * 0.29, z + 0.05]], 0.1, k.black);
  }
  // a helmet, with a stripe over the top and the visor down
  const R = 0.145, cx = 0.05, cz = z + 0.71, n = 14, turns = 7, at = (i: number, j: number): P3 => { const u = (i / n) * TAU, v = (j / turns) * Math.PI, q = Math.sin(v) * R; return W(cx + Math.cos(u) * q * 1.12, Math.sin(u) * q * 0.94, cz + Math.cos(v) * R); };
  for (let j = 0; j < turns; j++) for (let i = 0; i < n; i++) {
    const ahead = i < 3 || i >= n - 3, side = Math.abs(Math.sin(((i + 0.5) / n) * TAU) * Math.sin(((j + 0.5) / turns) * Math.PI));
    T.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), ahead && (j === 3 || j === 4) ? k.visor : side < 0.26 ? k.stripe : k.helmet);
  }
}

/** What moves on it, drawn where it is now: the skirt, the fan and the rudders behind it */
export function drawHover(T: Tris, c: Car, W: Put) {
  const m = c.model, { air } = c.rig, wreck = c.wrecked, q = m.cushion!, f = m.fan!, paint = coat(c), pale = mix(paint, [214, 208, 194], 0.62);
  const cloth = mix(paint, [16, 18, 26], 0.42), steel = pack(wreck ? [60, 58, 56] : [176, 178, 182]);

  // --- the skirt: a row of fingers full of air, their tips rubbed pale. Each hangs to the ground, folds where that comes up, and goes limp when the fan stops ---
  const top = m.rideHeight + m.bodyHeight - 0.17, rows = air.gap.length / 3;
  const under = (x: number, y: number) => {
    if (!rows) return 0;
    const i = Math.max(0, Math.min(rows - 1, (0.5 - (x - (q.x ?? 0)) / q.long) * rows - 0.5)), j = Math.max(0, Math.min(2, (y / q.wide + 0.5) * 3 - 0.5)), a = Math.min(rows - 2, Math.floor(i)), b = Math.min(1, Math.floor(j)), g = (r: number, s: number) => air.gap[r * 3 + s];
    return q.gap - ((g(a, b) * (1 - i + a) + g(a + 1, b) * (i - a)) * (1 - j + b) + (g(a, b + 1) * (1 - i + a) + g(a + 1, b + 1) * (i - a)) * (j - b));
  };
  // (dents in the hull take the cloth with them)
  const df = c.damage.deform, bent = df.cur.some((_, i) => df.intrusion(i) > 0.02);
  const shove = (x: number, y: number): [number, number] => {
    if (!bent) return [0, 0];
    let sx = 0, sy = 0, sw = 0.05;
    df.base.forEach((b, i) => { const w = Math.exp(-((b.x - x) ** 2 + (b.y - y) ** 2) / 0.18); sx += (df.cur[i].x - b.x) * w; sy += (df.cur[i].y - b.y) * w; sw += w; });
    return [sx / sw, sy / sw];
  };
  const PER = 3, n = FINGERS * PER, full = air.full, levels = 5;
  const cols = Array.from({ length: n }, (_, k) => {
    const [x, y] = edge(c, k / n, 0), [x1, y1] = edge(c, (k + 0.5) / n, 0), l = Math.hypot(x1 - x, y1 - y) || 1, nx = (y1 - y) / l, ny = -(x1 - x) / l, [sx, sy] = shove(x, y);
    const tip = Math.max(-0.05, Math.min(top - 0.1, under(x, y) + 0.012)), deep = top - tip, squash = Math.min(1.8, (top - 0.01) / Math.max(0.12, deep));
    const puff = k % PER ? 1 : 0.62; // drawn in at the seams
    return Array.from({ length: levels }, (_, i) => {
      const t = i / (levels - 1), out = -0.01 + BULGE * (0.35 + 0.65 * full) * squash * puff * Math.sin(Math.min(1, t * 1.08 + 0.12) * Math.PI) - t * t * 0.05;
      return W(x + sx + nx * out, y + sy + ny * out, top - deep * t);
    });
  });
  const tint = [1.12, 1, 0.84].map((s) => pack(cloth, s)), worn = [1.02, 0.94, 0.82].map((s) => pack(mix(cloth, pale, 0.45), s)), ends = [1, 0.93, 0.8].map((s) => pack(pale, s));
  for (let k = 0; k < n; k++) { const a = cols[k], b = cols[(k + 1) % n]; for (let i = 0; i + 1 < levels; i++) T.quad(a[i], b[i], b[i + 1], a[i + 1], (i < 1 ? tint : i < 2 ? worn : ends)[k % PER]); }

  // --- the fan: six blades with some twist in them ---
  const R = radiusOf(c), blade = pack(wreck ? [44, 42, 42] : [54, 56, 62]), tipped = pack(wreck ? [70, 66, 60] : [240, 200, 60]);
  for (let k = 0; k < 6; k++) {
    const a = air.turned + (k / 6) * TAU, C = Math.cos(a), S = Math.sin(a), at = (r: number, w: number, x: number) => W(f.x + x, C * r - S * w, f.z + S * r + C * w);
    const p = (r: number, w: number, tw: number): [P3, P3] => [at(r, -w, -tw), at(r, w, tw)], root = p(0.06, 0.05, 0.05), mid = p(R * 0.85, 0.075, 0.03), end = p(R - 0.02, 0.07, 0.025);
    T.quad(root[0], root[1], mid[1], mid[0], blade); T.quad(mid[0], mid[1], end[1], end[0], tipped);
  }
  T.rod(W(f.x - 0.07, 0, f.z), W(f.x + 0.1, 0, f.z), 0.2, steel);

  // --- rudders and the flap across them ---
  if (!c.damage.attached('boot')) return;
  const x = f.x - BACK - 0.03, C = Math.cos(air.rudder), S = Math.sin(air.rudder), chord = 0.26;
  for (const y of [-0.52, 0, 0.52]) {
    const h = Math.sqrt(1 - y * y) * R * 0.92, vane = (o: number, z: number, t: number) => W(x - C * o + S * t, y * R + S * o + C * t, f.z + z), col = pack(y ? paint : pale, y ? 0.9 : 1);
    for (const t of [-0.012, 0.012]) T.quad(vane(0, -h, t), vane(chord, -h, t), vane(chord, h, t), vane(0, h, t), col);
    T.quad(vane(chord, -h, -0.012), vane(chord, -h, 0.012), vane(chord, h, 0.012), vane(chord, h, -0.012), steel);
  }
  const fc = Math.cos(air.flap), fs = Math.sin(air.flap), flap = (o: number, y: number) => W(x - 0.02 - fc * o, y, f.z - fs * o);
  T.quad(flap(0, -R * 0.94), flap(0, R * 0.94), flap(chord * 0.8, R * 0.9), flap(chord * 0.8, -R * 0.9), pack(paint, 0.75));
}
