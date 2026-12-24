import type { Car } from '../sim/car';
import type { PanelId } from '../sim/damage';
import { mix, rgb, RGB } from './color';
import { NONE, P3, Tris } from './gl';

const pack = Tris.pack;
type Put = (x: number, y: number, z: number) => P3;

export const CREAM: RGB = [236, 228, 208];
const PLY: RGB = [186, 150, 104], STEEL: RGB = [112, 114, 118];

/** what is carried in one: how big, m, and what colour. The same numbers draw it in its place and flying out of the door */
export const ABOARD: Record<string, { size: [number, number, number]; col: RGB }> = {
  cushions: { size: [0.95, 0.6, 0.3], col: [176, 92, 58] },
  curtains: { size: [0.9, 0.5, 0.04], col: [206, 122, 60] },
  table: { size: [0.8, 0.6, 0.06], col: [160, 110, 66] },
  cupboard: { size: [0.5, 0.5, 0.8], col: [172, 124, 74] },
  telly: { size: [0.35, 0.5, 0.4], col: [38, 38, 42] },
  cooker: { size: [0.5, 0.5, 0.75], col: [226, 226, 222] },
  fridge: { size: [0.55, 0.55, 0.95], col: [240, 242, 244] },
  mattress: { size: [1.75, 0.8, 0.2], col: [214, 204, 226] },
  sink: { size: [0.55, 0.45, 0.3], col: [176, 182, 188] },
  toilet: { size: [0.45, 0.4, 0.5], col: [250, 250, 248] },
};
/** where each thing stands, in the order they are listed in the caravan's data: middle of it, and how high it is off the floor */
const PLACES: [number, number, number][] = [
  [1.45, -0.7, 0.12], [0.9, 0.98, 0.85], [1.35, 0, 0.5], [1.45, 0.7, 0.12], [0.35, -0.75, 0], [0.35, -0.75, 0.8], [1.95, 0, 0.12], [-0.2, -0.75, 0], [-0.75, -0.72, 0], [-1.25, 0.6, 0.3], [-0.3, 0.8, 0.55], [-1.8, -0.75, 0],
];

/** A caravan in its own frame, as much of it as is left. `W` puts a point where being flattened has left it */
export function buildCaravan(T: Tris, c: Car, W: Put) {
  const m = c.model, d = c.damage, t = m.trailer!, L = m.length / 2, B = m.width / 2, z0 = m.rideHeight, zf = z0 + m.bodyHeight, H = m.cabinHeight;
  // (the furniture and the frame were measured up for the four-berth one)
  const sx = L / 2.3, sy = B / 1.05, plain: Put = (x, y, z) => [x, y, z], paint = rgb(c.color), steel = pack(STEEL), dark = pack(STEEL, 0.6), lino = pack([150, 138, 118]), black = pack([30, 30, 32]);

  // --- the chassis, which is all there is in the end ---
  for (const s of [-1, 1]) {
    T.box(plain, -L + 0.05, L - 0.1, s * 0.62 - 0.04, s * 0.62 + 0.04, z0 - 0.04, zf - 0.08, steel);
    T.rod([L - 0.15, s * 0.62, zf - 0.13], [L + t.bar - 0.12, 0, t.high], 0.09, steel);
    // wheel arches
    for (const x of t.axles) T.box(plain, x - 0.42, x + 0.42, s * (B - 0.42), s * B, zf - 0.02, zf + 0.12, dark);
  }
  for (const x of [-L + 0.12, -1.1, t.axles[0], 1.1, L - 0.2].filter((x) => Math.abs(x) < L)) T.box(plain, x - 0.04, x + 0.04, -B + 0.06, B - 0.06, z0, zf - 0.08, dark);
  for (const x of t.axles) T.rod([x, -B + 0.2, m.wheelRadius], [x, B - 0.2, m.wheelRadius], 0.09, dark);
  T.box(plain, -L, L, -B, B, zf - 0.07, zf, lino);
  // the coupling, and the little wheel for pushing it about by hand
  T.rod([L + t.bar - 0.25, 0, t.high], [L + t.bar + 0.06, 0, t.high], 0.13, black);
  T.rod([L + t.bar - 0.45, 0.14, t.high + 0.35], [L + t.bar - 0.45, 0.14, t.high - 0.12], 0.06, steel);
  T.box(plain, L + t.bar - 0.55, L + t.bar - 0.35, 0.1, 0.18, t.high - 0.24, t.high - 0.08, black);
  if (d.attached('bumperF')) for (const s of [-1, 1]) {
    T.rod([L + 0.32, s * 0.19, zf - 0.08], [L + 0.32, s * 0.19, zf + 0.48], 0.32, pack(s < 0 ? [58, 104, 176] : [196, 62, 48]));
    T.rod([L + 0.32, s * 0.19, zf + 0.48], [L + 0.32, s * 0.19, zf + 0.58], 0.12, steel);
  }
  if (d.attached('bumperR')) {
    T.box(plain, -L - 0.09, -L + 0.02, -B + 0.05, B - 0.05, z0 - 0.02, zf - 0.02, pack(CREAM, 0.72));
    for (const s of [-1, 1]) { T.box(plain, -L - 0.11, -L - 0.08, s * 0.82 - 0.13, s * 0.82 + 0.13, z0 + 0.03, zf - 0.06, pack([206, 40, 32])); }
    T.box(plain, -L - 0.1, -L - 0.08, -0.26, 0.26, z0 + 0.03, zf - 0.05, pack([240, 204, 62]));
  }

  // --- what has not fallen out yet ---
  const shell = d.shell;
  t.aboard.forEach((what, i) => {
    if (i < d.spilt) return;
    const { size: [l, w, h], col } = ABOARD[what], p = PLACES[i % PLACES.length], x = p[0] * sx - (i < PLACES.length ? 0 : 0.35), y = p[1] * sy, z = zf + Math.min(p[2], H - h - 0.1);
    if (what === 'curtains') { if (d.attached('wingR')) for (const q of [0.62, 1.45]) T.box(W, q * sx - 0.12, q * sx + 0.12, 0.96 * sy, 0.99 * sy, zf + 0.72, zf + 1.42, pack(col)); return; }
    T.box(W, x - l / 2, x + l / 2, y - w / 2, y + w / 2, z, z + h, pack(col));
    if (what === 'table') T.rod(W(x, y, zf), W(x, y, z), 0.08, steel);
    if (what === 'telly') T.box(W, x + l / 2, x + l / 2 + 0.01, y - w / 2 + 0.04, y + w / 2 - 0.04, z + 0.05, z + h - 0.05, pack([96, 132, 150]));
    if (what === 'cooker') for (const [p, q] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) T.box(W, x + p - 0.07, x + p + 0.07, y + q - 0.07, y + q + 0.07, z + h, z + h + 0.02, black);
    if (what === 'fridge') T.box(W, x - 0.2, x - 0.17, y + w / 2, y + w / 2 + 0.03, z + 0.35, z + 0.75, dark);
    if (what === 'mattress') T.box(W, x - l / 2, x - l / 2 + 0.35, y - 0.3, y + 0.3, z + h, z + h + 0.1, pack([250, 250, 250]));
    if (what === 'cushions') T.box(W, x - l / 2, x + l / 2, y + Math.sign(y || 0) * (w / 2 - 0.12) - 0.08, y + Math.sign(y || 0) * (w / 2 - 0.12) + 0.08, z + h, z + h + 0.3, pack(col, 0.86));
  });
  if (!shell && !d.attached('roof')) return;

  // --- the walls ---
  const nose = (v: number) => L - 0.02 - m.rakeFront * v * v, tail = (v: number) => -L + 0.02 + m.rakeRear * v * v, side = (v: number) => B - 0.02 - 0.05 * v * v;
  const cream = pack(mix(CREAM, paint, 0.06)), trim = pack(paint), low = pack(paint, 0.72), ply = pack(PLY), frame = pack(CREAM, 0.62), door = pack(CREAM, 0.88), grubby = pack(mix(CREAM, [120, 92, 60], 0.3));
  /**
   * One wall in tiles. `at` puts a share along it and up it on its outline, `out` is which way it faces, and `cell` says what each
   * tile is: NONE is a hole. The looser its fixings the more it hangs out from the top, and the more it is dented
   */
  const wall = (id: PanelId, us: number[], vs: number[], at: (u: number, v: number) => [number, number], out: [number, number], cell: (u: number, v: number) => number) => {
    if (!d.attached(id)) return;
    const hurt = 1 - d.panel[id], lean = hurt * (d.attached('roof') ? 0.05 : 0.28), seed = id.charCodeAt(0) + id.charCodeAt(id.length - 1);
    const P = (i: number, j: number, off: number) => {
      const u = us[i], v = vs[j], [x, y] = at(u, v), dent = hurt * 0.13 * (Math.sin(i * 12.9 + j * 78.2 + seed) * 0.5 - 0.35) * (v > 0.02 && v < 0.98 ? 1 : 0.2), k = off + lean * v + dent;
      return W(x + out[0] * k, y + out[1] * k, zf + v * H);
    };
    for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
      const col = cell((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2);
      if (col === NONE) continue;
      T.quad(P(i, j, 0), P(i + 1, j, 0), P(i + 1, j + 1, 0), P(i, j + 1, 0), hurt > 0.5 && (i * 5 + j * 3 + seed) % 4 === 0 ? grubby : col);
      T.quad(P(i, j, -0.04), P(i + 1, j, -0.04), P(i + 1, j + 1, -0.04), P(i, j + 1, -0.04), ply);
    }
    // the edges of it, which show once its neighbour has gone
    for (const i of [0, us.length - 1]) for (let j = 0; j < vs.length - 1; j++) T.quad(P(i, j, 0), P(i, j + 1, 0), P(i, j + 1, -0.04), P(i, j, -0.04), ply);
    for (let i = 0; i < us.length - 1; i++) T.quad(P(i, vs.length - 1, 0), P(i + 1, vs.length - 1, 0), P(i + 1, vs.length - 1, -0.04), P(i, vs.length - 1, -0.04), ply);
  };
  const VS = [0, 0.12, 0.2, 0.26, 0.38, 0.42, 0.62, 0.8, 0.84, 0.95, 1];
  const face = (v: number) => (v < 0.12 ? low : v > 0.2 && v < 0.26 ? trim : v > 0.95 ? trim : cream);
  /** a window from u0 to u1 with a frame round it */
  const window = (u: number, v: number, u0: number, u1: number) => (u > u0 && u < u1 && v > 0.42 && v < 0.8 ? NONE : u > u0 - 0.05 && u < u1 + 0.05 && v > 0.38 && v < 0.84 ? frame : -2);
  const pick = (a: number, b: number) => (a === -2 ? b : a);
  for (const s of [-1, 1] as const) {
    const y = (v: number) => s * side(v);
    wall(s < 0 ? 'wingL' : 'wingR', [0, 0.17, 0.22, 0.4, 0.58, 0.75, 0.8, 0.9, 1], VS, (u, v) => [u * nose(v), y(v)], [0, s], (u, v) => pick(window(u, v, 0.22, 0.75), face(v)));
    wall(s < 0 ? 'doorL' : 'doorR', [0, 0.05, 0.1, 0.32, 0.37, 0.45, 0.5, 0.65, 0.82, 0.87, 1], VS, (u, v) => [u * tail(v), y(v)], [0, s], (u, v) =>
      // the door is on the left, by the kitchen
      s < 0 && u > 0.05 && u < 0.37 && v < 0.95 ? (u < 0.1 || u > 0.32 || v > 0.84 ? frame : v > 0.42 && v < 0.8 ? NONE : door) : pick(window(u, v, 0.5, 0.82), face(v)));
  }
  const ACROSS = [0, 0.1, 0.15, 0.35, 0.5, 0.65, 0.85, 0.9, 1];
  for (const [id, x, dir] of [['bonnet', nose, 1], ['boot', tail, -1]] as const) wall(id, ACROSS, VS, (u, v) => [x(v), (u * 2 - 1) * side(v)], [dir, 0], (u, v) => pick(window(u, v, 0.15, 0.85), face(v)));

  if (d.attached('roof')) {
    const xs = Array.from({ length: 9 }, (_, i) => i / 8), ys = [-1, -0.6, -0.2, 0.2, 0.6, 1], hurt = 1 - d.panel.roof, x = (u: number) => tail(1) + (nose(1) - tail(1)) * u;
    const R = (u: number, q: number, dz: number) => W(x(u) , q * (side(1) + 0.02), zf + H + dz + 0.07 * (1 - q * q) - hurt * 0.12 * (0.5 + 0.5 * Math.sin(u * 31 + q * 17)));
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) {
      const hatch = (i === 3 || i === 4) && j === 2;
      T.quad(R(xs[i], ys[j], 0), R(xs[i + 1], ys[j], 0), R(xs[i + 1], ys[j + 1], 0), R(xs[i], ys[j + 1], 0), hatch ? pack([150, 176, 186]) : pack(CREAM, 1.03));
      T.quad(R(xs[i], ys[j], -0.05), R(xs[i + 1], ys[j], -0.05), R(xs[i + 1], ys[j + 1], -0.05), R(xs[i], ys[j + 1], -0.05), ply);
    }
    for (let i = 0; i < 8; i++) for (const q of [-1, 1]) T.quad(R(xs[i], q, 0), R(xs[i + 1], q, 0), R(xs[i + 1], q, -0.05), R(xs[i], q, -0.05), trim);
    for (let j = 0; j < 5; j++) for (const u of [0, 1]) T.quad(R(u, ys[j], 0), R(u, ys[j + 1], 0), R(u, ys[j + 1], -0.05), R(u, ys[j], -0.05), trim);
  }
}
