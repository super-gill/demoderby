import { Arena, distToLine, groundAt, offsetLine } from '../sim/arena';
import type { Terrain } from '../sim/terrain';
import { Rng, Vec } from '../sim/vec';
import { css, mix, rgb, RGB } from './color';
import { P3, PLAIN, Tris } from './gl';

const pack = Tris.pack;
/** how bright level sand is: what faces the light has room to be brighter than that, and the far side of a crest darker */
export const LEVEL = 0.84;

/**
 * Rolling ground as a mesh, exactly the triangles the wheels feel. The real sun is nearly overhead and shows no shape,
 * so slopes are shaded as if by a low one: crests catch it and the far sides and hollows are dark, to be read at speed.
 */
export function buildTerrain(t: Tris, g: Terrain, kind: number) {
  const { nx, ny, cell, x0, y0, h } = g, col = new Uint32Array(nx * ny);
  const at = (i: number, j: number) => h[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
    const hollow = (at(i + 3, j) + at(i - 3, j) + at(i, j + 3) + at(i, j - 3)) / 4 - at(i, j);
    const k = Math.max(0.42, Math.min(1, LEVEL + gx * 0.85 - gy * 0.45 - Math.max(-0.4, hollow) * 0.3));
    col[j * nx + i] = pack([255 * k, 255 * k * (0.97 + 0.03 * k), 255 * k * (0.9 + 0.1 * k)]);
  }
  const put = (i: number, j: number) => t.vert([x0 + i * cell, y0 + j * cell, h[j * nx + i]], col[j * nx + i], kind);
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    put(i, j); put(i + 1, j); put(i + 1, j + 1);
    put(i, j); put(i + 1, j + 1); put(i, j + 1);
  }
}

/** sand, scrub and the worn line of the course; `g` is already scaled to metres */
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
  const path = new Path2D();
  line.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
  path.closePath();
  g.lineJoin = 'round';
  // the course: darker, packed down, soft at its edges
  for (const [extra, alpha] of [[3, 0.2], [1, 0.3], [-1.5, 0.35]]) { g.lineWidth = width + extra; g.strokeStyle = css(mix(sand, [120, 74, 42], 0.55), 1, alpha); g.stroke(path); }
  for (let k = 0; k < 26; k++) {
    // ruts, thickest where everyone drives
    const d = (rng.next() + rng.next() - 1) * (width / 2 - 0.8), from = rng.int(0, line.length - 1), n = rng.int(30, 160), off = offsetLine(line, d);
    g.lineWidth = 0.3 + rng.next() * 0.25;
    g.strokeStyle = css(sand, rng.next() < 0.3 ? 1.2 : 0.55, 0.22);
    g.beginPath();
    for (let i = 0; i < n; i++) { const p = off[(from + i) % line.length]; i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
    g.stroke();
  }
  spots(7000, () => css(sand, 0.55 + rng.next() * 0.6, 0.3), 0.08, 0.3);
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
  for (let n = 0; n < 420; n++) {
    const p = { x: b.minX + rng.next() * (b.maxX - b.minX), y: b.minY + rng.next() * (b.maxY - b.minY) };
    if (!a.inside(p, 2) || distToLine(a.centerline!, p).d < a.trackWidth! / 2 + 2.5) continue;
    const z = groundAt(a, p), r = 0.3 + rng.next() * 0.55, green: RGB = mix([112, 116, 62], [150, 128, 78], rng.next());
    // a tuft: blades leaning out from one root
    for (let k = 0; k < 7; k++) {
      const u = rng.next() * 6.28, l = r * (0.7 + rng.next() * 0.6), x = Math.cos(u), y = Math.sin(u), w = r * 0.3;
      t.tri([p.x - y * w, p.y + x * w, z - 0.05], [p.x + y * w, p.y - x * w, z - 0.05], [p.x + x * l, p.y + y * l, z + r * (0.8 + rng.next() * 0.7)], pack(green, 0.75 + rng.next() * 0.4));
    }
  }
}

/** Red rock standing behind one length of wall, `deep` metres back. Its shape comes from where it is, so neighbours meet. */
export function buildCliff(t: Tris, back: (d: number, u: number) => Vec, long: number, z: number, deep: number) {
  const n = Math.max(1, Math.round(long / 5)), seed = (p: Vec, k: number) => { const q = Math.sin(p.x * 12.9898 + p.y * 78.233 + k * 37.719) * 43758.5453; return q - Math.floor(q); };
  // level by level: how far back, how high, and what colour the band below it is
  const bands: [number, number, RGB][] = [[0.6, 0, [0, 0, 0]], [1.1, 0.32, [150, 84, 52]], [2, 0.42, [186, 112, 70]], [2.4, 0.72, [164, 92, 56]], [3.4, 0.8, [200, 128, 82]], [3.8, 1, [172, 98, 60]], [16, 1.04, [190, 124, 80]]];
  const column = (i: number): P3[] => {
    const root = back(deep, i / n), tall = 5.5 + 5 * Math.pow(0.5 + 0.5 * Math.sin(root.x * 0.045 + 1.7 * Math.sin(root.y * 0.05)), 1.5) + seed(root, 9) * 2.2;
    return bands.map(([d, h], k) => { const p = back(deep + d + (k && k < 6 ? (seed(root, k) - 0.5) * 1.5 : 0), i / n); return [p.x, p.y, z - 0.1 + tall * h]; });
  };
  let last = column(0);
  for (let i = 1; i <= n; i++) {
    const next = column(i);
    for (let k = 1; k < bands.length; k++) t.quad(last[k - 1], next[k - 1], next[k], last[k], pack(bands[k][2], 0.9 + 0.2 * seed(back(deep, (i - 0.5) / n), k)), PLAIN);
    last = next;
  }
}
