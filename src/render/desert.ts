import { Arena, distToLine, groundAt, offsetLine } from '../sim/arena';
import { SoftGround } from '../sim/dirt';
import type { Terrain } from '../sim/terrain';
import { Rng, Vec } from '../sim/vec';
import { css, mix, rgb, RGB } from './color';
import { P3, PLAIN, Tris } from './gl';

const pack = Tris.pack;
/** what the ground is like to look at once it is in the air */
export const DUST: Record<'desert' | 'moor', RGB> = { desert: [206, 164, 116], moor: [120, 100, 78] };
/** red desert stone, as wet moorland granite */
const granite = (c: RGB): RGB => { const k = (c[0] + c[1] + c[2]) / 3; return [k * 0.92, k * 0.93, k * 0.9]; };
/** how bright level sand is: what faces the light has room to be brighter than that, and the far side of a crest darker */
export const LEVEL = 0.84;

const tint = (k: number) => pack([255 * k, 255 * k * (0.97 + 0.03 * k), 255 * k * (0.9 + 0.1 * k)]);
/**
 * How bright each point of rolling ground is. The real sun is nearly overhead and shows no shape, so slopes are shaded as
 * if by a low one: crests catch it and the far sides and hollows are dark, to be read at speed.
 */
export function shadeTerrain(g: Terrain) {
  const { nx, ny, cell, h } = g, out = new Float32Array(nx * ny);
  const at = (i: number, j: number) => h[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
    const hollow = (at(i + 3, j) + at(i - 3, j) + at(i, j + 3) + at(i, j - 3)) / 4 - at(i, j);
    out[j * nx + i] = Math.max(0.42, Math.min(1, LEVEL + gx * 0.85 - gy * 0.45 - Math.max(-0.4, hollow) * 0.3));
  }
  return out;
}

/** Rolling ground as a mesh, exactly the triangles the wheels feel, laid out in blocks `side` squares across. Returns where in the mesh each block starts, and where the last one ends */
export function buildTerrain(t: Tris, g: Terrain, kind: number, side = Math.max(g.nx, g.ny)): number[] {
  const { nx, ny, cell, x0, y0, h } = g, col = shadeTerrain(g), from: number[] = [], start = t.n;
  const put = (i: number, j: number) => t.vert([x0 + i * cell, y0 + j * cell, h[j * nx + i]], tint(col[j * nx + i]), kind);
  for (let b = 0; b < ny - 1; b += side) for (let a = 0; a < nx - 1; a += side) {
    from.push(t.n - start);
    for (let j = b; j < Math.min(ny - 1, b + side); j++) for (let i = a; i < Math.min(nx - 1, a + side); i++) {
      put(i, j); put(i + 1, j); put(i + 1, j + 1);
      put(i, j); put(i + 1, j + 1); put(i, j + 1);
    }
  }
  return [...from, t.n - start];
}

/** sand, scrub and the worn line of the course; `g` is already scaled to metres */
/** the ground in and round water and mud: soaked dark, darkest at the edge, with splashes further out */
function soaked(g: CanvasRenderingContext2D, a: Arena, rng: Rng) {
  for (const q of a.pools ?? []) {
    const [x0, y0, x1, y1] = q.box, w = x1 - x0, h = y1 - y0, dark = q.of === 'mud' ? '52,36,24' : '44,38,30';
    for (const [out, alpha] of [[7, 0.12], [4.5, 0.18], [2.5, 0.25], [0.5, 0.35]]) { g.fillStyle = `rgba(${dark},${alpha})`; g.beginPath(); g.roundRect(x0 - out, y0 - out, w + out * 2, h + out * 2, q.poly.length > 4 ? Math.min(w, h) / 2 + out : 5); g.fill(); }
    for (let i = 0; i < 500; i++) {
      const r = 0.15 + rng.next() ** 2 * 1.1, far = 14;
      g.fillStyle = `rgba(${dark},${0.12 + rng.next() * 0.25})`;
      g.beginPath(); g.ellipse(x0 - far + rng.next() * (w + far * 2), y0 - far + rng.next() * (h + far * 2), r, r * (0.4 + rng.next() * 0.5), rng.next() * 3, 0, 6.29); g.fill();
    }
  }
}

export function paintDesert(g: CanvasRenderingContext2D, a: Arena, x0: number, y0: number, w: number, h: number) {
  const rng = new Rng(7), sand = rgb(a.floorColor), line = a.centerline!, width = a.trackWidth!;
  g.fillStyle = css(sand);
  g.fillRect(x0, y0, w, h);
  const spots = (n: number, col: () => string, lo: number, hi: number) => {
    for (let i = 0; i < n; i++) {
      const r = lo + rng.next() * (hi - lo);
      g.fillStyle = col();
      g.beginPath(); g.ellipse(x0 + rng.next() * w, y0 + rng.next() * h, r, r * (0.4 + rng.next() * 0.5), rng.next() * 3, 0, 6.29); g.fill();
    }
  };
  spots(900, () => css(sand, 0.85 + rng.next() * 0.3, 0.16), 2, 9);
  spots(9000, () => css(sand, 0.7 + rng.next() * 0.5, 0.35), 0.1, 0.8);
  // grass and heather between the courses
  if (a.moor) { spots(2600, () => css(mix([84, 92, 48], [96, 74, 70], rng.next()), 0.8 + rng.next() * 0.4, 0.3), 1, 6); spots(9000, () => css([92, 104, 52], 0.6 + rng.next() * 0.6, 0.4), 0.1, 0.7); }
  const path = new Path2D();
  line.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  g.lineJoin = 'round';
  // the course: darker, packed down, soft at its edges
  const worn = a.moor ? 2.2 : a.course ? 1.5 : 1; // a long course has to be told from the desert round it at a glance
  for (const [extra, alpha] of [[3, 0.2], [1, 0.3], [-1.5, 0.35]]) { g.lineWidth = width + extra; g.strokeStyle = css(mix(sand, a.moor ? [104, 74, 48] : [120, 74, 42], a.moor ? 0.95 : 0.55), 1, alpha * worn); g.stroke(path); }
  for (let k = 0; k < (a.terrain instanceof SoftGround ? 0 : 26); k++) {
    // ruts, thickest where everyone drives. Only painted on, so not where there can be real ones
    const d = (rng.next() + rng.next() - 1) * (width / 2 - 0.8), from = rng.int(0, line.length - 1), n = rng.int(30, 160), off = offsetLine(line, d);
    g.lineWidth = 0.3 + rng.next() * 0.25;
    g.strokeStyle = css(sand, rng.next() < 0.3 ? 1.2 : 0.55, 0.22);
    g.beginPath();
    for (let i = 0; i < n; i++) { const p = off[(from + i) % line.length]; i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
    g.stroke();
  }
  spots(7000, () => css(sand, 0.55 + rng.next() * 0.6, 0.3), 0.08, 0.3);
  soaked(g, a, rng);
  // start and finish line
  const p0 = line[0], p1 = line[1];
  g.save();
  g.translate(p0.x, p0.y); g.rotate(Math.atan2(p1.y - p0.y, p1.x - p0.x));
  for (let k = 0; k < 16; k++) for (let r = 0; r < 2; r++) { g.fillStyle = (k + r) % 2 ? 'rgba(20,20,20,0.65)' : 'rgba(245,238,222,0.8)'; g.fillRect(r * 0.9, -width / 2 + (k * width) / 16, 0.9, width / 16); }
  g.restore();
}

/** things standing in the desert: flags along the course and scrub off it, none of it solid */
export function buildScenery(t: Tris, a: Arena) {
  const rng = new Rng(21), b = a.bounds;
  (a.flags ?? []).forEach((p, i) => {
    const z = groundAt(a, p), col = pack(i % 2 ? [235, 74, 40] : [250, 205, 60]);
    t.rod([p.x, p.y, z - 0.2], [p.x, p.y, z + 2], 0.07, pack([232, 228, 218]));
    t.quad([p.x, p.y, z + 2], [p.x - 0.8, p.y + 0.12, z + 1.88], [p.x - 0.8, p.y + 0.12, z + 1.42], [p.x, p.y, z + 1.36], col);
  });
  if (a.sections || a.dug) buildGate(t, a);
  if (a.dug) buildDigger(t, a, a.dug);
  for (let n = 0; n < (b.maxX - b.minX > 420 ? 1100 : a.dug ? 150 : 420); n++) {
    const p = { x: b.minX + rng.next() * (b.maxX - b.minX), y: b.minY + rng.next() * (b.maxY - b.minY) };
    if (!a.inside(p, 2) || distToLine(a.centerline!, p).d < a.trackWidth! / 2 + 2.5) continue;
    const z = groundAt(a, p), r = 0.3 + rng.next() * 0.55, green: RGB = a.moor ? mix([82, 98, 44], [116, 88, 92], rng.next()) : mix([112, 116, 62], [150, 128, 78], rng.next());
    // a tuft: blades leaning out from one root
    for (let k = 0; k < 7; k++) {
      const u = rng.next() * 6.28, l = r * (0.7 + rng.next() * 0.6), x = Math.cos(u), y = Math.sin(u), w = r * 0.3;
      t.tri([p.x - y * w, p.y + x * w, z - 0.05], [p.x + y * w, p.y - x * w, z - 0.05], [p.x + x * l, p.y + y * l, z + r * (0.8 + rng.next() * 0.7)], pack(green, 0.75 + rng.next() * 0.4));
    }
  }
}

/** the start gate: a chequered banner across the course between two posts */
function buildGate(t: Tris, a: Arena) {
  const [p, q] = a.centerline!, l = Math.hypot(q.x - p.x, q.y - p.y), nx = -(q.y - p.y) / l, ny = (q.x - p.x) / l, half = a.trackWidth! / 2 + 2, z = groundAt(a, p) + 5.2, steel = pack([70, 66, 64]);
  const at = (d: number, h: number): P3 => [p.x + nx * d, p.y + ny * d, h];
  for (const s of [-1, 1]) t.rod(at(half * s, groundAt(a, { x: p.x + nx * half * s, y: p.y + ny * half * s }) - 0.3), at(half * s, z + 1.7), 0.22, steel);
  const n = 20, w = (half * 2) / n;
  for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) t.quad(at(-half + k * w, z + r * 0.8), at(-half + (k + 1) * w, z + r * 0.8), at(-half + (k + 1) * w, z + (r + 1) * 0.8), at(-half + k * w, z + (r + 1) * 0.8), pack((k + r) % 2 ? [28, 26, 26] : [244, 238, 224]));
}

/** A stack of red rock standing on its own: bands of different stone, each set back a little and worn out of round */
export function buildRock(t: Tris, p: Vec, r: number, z: number, moor = false, dug = false) {
  const n = r > 6 ? 18 : 9, tall = (moor ? 0.42 : 1) * (r > 6 ? 17 + r * 0.4 : r * (2 + 1.4 * Math.abs(Math.sin(p.x * 3.1 + p.y))));
  // the lowest band leans in a little from the edge of what is solid, so nothing drives through what it can see
  const bands: [number, number, RGB][] = [[1, -0.12, [0, 0, 0]], [0.95, 0.14, [150, 84, 52]], [0.86, 0.2, [190, 116, 72]], [0.84, 0.5, [164, 92, 56]], [0.78, 0.55, [204, 132, 84]], [0.8, 0.82, [172, 98, 60]], [0.7, 0.86, [196, 126, 80]], [0.62, 1, [180, 106, 66]]];
  const ring = (k: number): P3[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, rough = k ? 0.94 + 0.06 * Math.sin(i * 2.4 + p.x + k * 0.7) : 1, q = r * bands[k][0] * rough;
    return [p.x + Math.cos(a) * q, p.y + Math.sin(a) * q, z + tall * bands[k][1]];
  });
  let last = ring(0);
  for (let k = 1; k < bands.length; k++) {
    const next = ring(k), under = last;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, lit = 0.82 + 0.26 * Math.cos((i / n) * Math.PI * 2 - 2.4); t.quad(under[i], under[j], next[j], next[i], pack(moor ? granite(bands[k][2]) : dug ? sandstone(bands[k][2]) : bands[k][2], lit), PLAIN); }
    last = next;
  }
  t.fan(last, pack(moor ? [140, 142, 130] : dug ? [226, 198, 146] : [206, 142, 96]), PLAIN);
}

/** the side of a quarry, step by step: how far back, how high, m, and the colour of what is under it */
const CUT: [number, number, RGB][] = [[0.6, 0, [0, 0, 0]], [0.9, 1.9, [198, 160, 104]], [1, 2.3, [150, 112, 70]], [1.3, 4.4, [216, 182, 126]], [5, 4.5, [204, 172, 118]], [5.3, 6.6, [186, 148, 96]], [5.4, 7, [146, 108, 68]], [5.7, 9, [222, 190, 136]], [9.5, 9.1, [204, 172, 118]], [9.8, 11.4, [196, 158, 102]], [10.1, 13.4, [226, 196, 142]], [18, 13.8, [150, 146, 92]]];
/** red desert stone, as pale stone out of a quarry */
const sandstone = (c: RGB): RGB => { const k = (c[0] + c[1] + c[2]) / 3; return [k * 1.62, k * 1.36, k * 0.96]; };

/** a digger, parked where it stopped being worth it */
function buildDigger(t: Tris, a: Arena, at: Vec) {
  const z = groundAt(a, at), turn = 0.5, c = Math.cos(turn), s = Math.sin(turn), W = (x: number, y: number, h: number): P3 => [at.x + x * c - y * s, at.y + x * s + y * c, z + h];
  const yellow = pack([236, 176, 32]), shade = pack([200, 144, 24]), dark = pack([40, 40, 42]), glass = pack([70, 88, 96]), steel = pack([120, 118, 112]);
  for (const y of [-1.25, 1.25]) { t.box(W, -2.1, 2.1, y - 0.35, y + 0.35, -0.2, 0.75, dark); t.box(W, -1.7, 1.7, y - 0.37, y + 0.37, 0.15, 0.45, steel); }
  t.box(W, -2.4, 1.5, -1.35, 1.35, 0.9, 1.7, yellow); t.box(W, -2.45, -1, -1.3, 1.3, 1.7, 2.3, shade);
  t.box(W, 0.1, 1.55, 0.35, 1.35, 1.7, 3.1, glass); t.box(W, 0, 1.6, 0.3, 1.4, 3.1, 3.22, yellow);
  t.rod(W(1.2, -0.3, 1.5), W(3.6, -0.3, 4.6), 0.42, yellow); t.rod(W(3.6, -0.3, 4.6), W(5.7, -0.3, 3.9), 0.4, yellow); t.rod(W(5.7, -0.3, 3.9), W(6.3, -0.3, 1.4), 0.32, shade);
  t.rod(W(2, -0.3, 1.8), W(3.9, -0.3, 4), 0.14, steel); t.rod(W(4.2, -0.3, 4.75), W(5.9, -0.3, 3.4), 0.13, steel);
  t.box(W, 5.7, 6.7, -0.85, 0.25, 0.5, 1.5, dark);
}

/** Red rock standing behind one length of wall, `deep` metres back. Its shape comes from where it is, so neighbours meet. */
export function buildCliff(t: Tris, back: (d: number, u: number) => Vec, long: number, z: number, deep: number, moor = false, dug = false) {
  const n = Math.max(1, Math.round(long / 5)), seed = (p: Vec, k: number) => { const q = Math.sin(p.x * 12.9898 + p.y * 78.233 + k * 37.719) * 43758.5453; return q - Math.floor(q); };
  // level by level: how far back, how high, and what colour the band below it is
  const bands: [number, number, RGB][] = dug ? CUT : [[0.6, 0, [0, 0, 0]], [1.1, 0.32, [150, 84, 52]], [2, 0.42, [186, 112, 70]], [2.4, 0.72, [164, 92, 56]], [3.4, 0.8, [200, 128, 82]], [3.8, 1, [172, 98, 60]], [16, 1.04, [190, 124, 80]]];
  if (dug) {
    // cut by machine: the same height all along, and level on top of every step
    const face = (i: number) => bands.map(([d, h], k): P3 => { const p = back(deep + d + (k ? (seed(back(deep, i / n), k) - 0.5) * 0.5 : 0), i / n); return [p.x, p.y, z - 0.1 + h]; });
    let a = face(0);
    for (let i = 1; i <= n; i++) { const b = face(i); for (let k = 1; k < bands.length; k++) t.quad(a[k - 1], b[k - 1], b[k], a[k], pack(bands[k][2], 0.94 + 0.12 * seed(back(deep, (i - 0.5) / n), k)), PLAIN); a = b; }
    return;
  }
  const column = (i: number): P3[] => {
    const root = back(deep, i / n), tall = 5.5 + 5 * Math.pow(0.5 + 0.5 * Math.sin(root.x * 0.045 + 1.7 * Math.sin(root.y * 0.05)), 1.5) + seed(root, 9) * 2.2;
    return bands.map(([d, h], k) => { const p = back(deep + d + (k && k < 6 ? (seed(root, k) - 0.5) * 1.5 : 0), i / n); return [p.x, p.y, z - 0.1 + tall * h]; });
  };
  let last = column(0);
  for (let i = 1; i <= n; i++) {
    const next = column(i);
    for (let k = 1; k < bands.length; k++) t.quad(last[k - 1], next[k - 1], next[k], last[k], pack(moor ? granite(bands[k][2]) : bands[k][2], 0.9 + 0.2 * seed(back(deep, (i - 0.5) / n), k)), PLAIN);
    last = next;
  }
}
