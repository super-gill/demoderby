import type { Arena } from '../sim/arena';
import { PIT_HOLE, type RoomPlan } from '../sim/room';
import { Rng } from '../sim/vec';
import { css, mix, rgb, type RGB } from './color';
import { GLOW, type P3, Tris } from './gl';

/** Indoors: a small working garage, built from its plan. Every maker on the walls is made up. */

/** what `aux.x` means for a face with a picture on it: `aux.yz` is where on the floor's texture */
export const PICTURE = -6;
/** px per metre of the floor texture indoors, where it is looked at from close to, and how deep a strip beyond the floor holds the pictures, m */
export const ROOM_RES = 76, STRIP = 6.6;

const pack = Tris.pack, c = (hex: string, k = 1) => pack(rgb(hex), k);

interface Picture { w: number; h: number; /** painted this much bigger, where it is read from close to */ fine?: number; paint(g: CanvasRenderingContext2D, w: number, h: number): void }
const words = (g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, wide?: number, font = 'Impact, "Arial Black", sans-serif') => {
  g.font = `${size}px ${font}`; g.fillStyle = fill; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y, wide);
};
/** chips and rust, so nothing on the wall looks bought yesterday */
const age = (g: CanvasRenderingContext2D, w: number, h: number, seed: number) => {
  const r = new Rng(seed);
  for (let i = 0; i < 26; i++) { const e = r.next() < 0.7, x = e ? (r.next() < 0.5 ? 0 : w) : r.next() * w, y = r.next() * h; g.fillStyle = `rgba(${r.int(90, 130)},${r.int(50, 70)},${r.int(25, 40)},${0.25 + r.next() * 0.5})`; g.beginPath(); g.ellipse(x, y, r.next() * 0.05, r.next() * 0.07, 0, 0, 6.3); g.fill(); }
};
const plate = (bg: string, edge: string, seed: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = edge; g.fillRect(0, 0, w, h); g.fillStyle = bg; g.fillRect(0.04, 0.04, w - 0.08, h - 0.08); draw(g, w, h); age(g, w, h, seed);
};
const PICTURES: Record<string, Picture> = {
  sludge: { w: 2.5, h: 1, paint: plate('#b3261e', '#f3e7c4', 3, (g, w) => { words(g, 'OLD SLUDGE', w / 2, 0.4, 0.5, '#f8e7b0', 2.3); words(g, 'MOTOR OIL · THICK AS YOU LIKE', w / 2, 0.8, 0.16, '#f3e7c4', 2.3); }) },
  bog: { w: 1.2, h: 1.2, paint: (g, w) => {
    g.fillStyle = '#d9a514'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 6.3); g.fill(); g.fillStyle = '#17442f'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 0.07, 0, 6.3); g.fill();
    words(g, 'BOGTROTTER', w / 2, 0.5, 0.24, '#f0c53c', 1); words(g, 'GEAR OIL', w / 2, 0.75, 0.17, '#fff'); words(g, 'EST. LAST WEEK', w / 2, 0.93, 0.08, '#f0c53c');
  } },
  wheezer: { w: 1.7, h: 0.75, paint: plate('#1d3f77', '#e9e4d2', 5, (g, w) => { words(g, 'WHEEZER', w / 2, 0.31, 0.38, '#fff', 1.5); words(g, 'SPARK PLUGS', w / 2, 0.6, 0.15, '#f2c230'); }) },
  dollop: { w: 0.95, h: 1.25, paint: plate('#e8dfc6', '#7a2f86', 7, (g, w) => { words(g, 'DOLLOP', w / 2, 0.28, 0.3, '#7a2f86', 0.8); g.fillStyle = '#c98a1c'; g.beginPath(); g.ellipse(w / 2, 0.72, 0.2, 0.17, 0, 0, 6.3); g.fill(); g.beginPath(); g.ellipse(w / 2 + 0.03, 0.55, 0.09, 0.12, 0.3, 0, 6.3); g.fill(); words(g, 'GREASE', w / 2, 1.06, 0.2, '#7a2f86'); }) },
  squelch: { w: 2.6, h: 0.7, paint: plate('#1a1a1c', '#f0a11a', 9, (g, w) => { words(g, 'SQUELCH TYRES', w / 2, 0.37, 0.42, '#f0a11a', 2.4); }) },
  smoking: { w: 0.8, h: 0.5, paint: plate('#f1ede0', '#c22', 11, (g, w) => { words(g, 'NO SMOKING', w / 2, 0.18, 0.15, '#c22', 0.7); words(g, 'NEAR THE PETROL', w / 2, 0.35, 0.09, '#222', 0.7); }) },
  board: { w: 2.4, h: 1.5, fine: 2.2, paint: (g, w, h) => {
    const r = new Rng(4); g.fillStyle = '#6d4a28'; g.fillRect(0, 0, w, h); g.fillStyle = '#b98a55'; g.fillRect(0.07, 0.07, w - 0.14, h - 0.14);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(90,60,30,${r.next() * 0.35})`; g.fillRect(0.07 + r.next() * (w - 0.16), 0.07 + r.next() * (h - 0.16), 0.015, 0.012); }
    const sheet = (x: number, y: number, pw: number, ph: number, tilt: number, bg: string, top: string, ink: string, lines: string[]) => {
      g.save(); g.translate(x, y); g.rotate(tilt); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0.02, 0.025, pw, ph); g.fillStyle = bg; g.fillRect(0, 0, pw, ph);
      words(g, top, pw / 2, 0.13, 0.15, ink, pw - 0.06); lines.forEach((l, i) => words(g, l, pw / 2, 0.29 + i * 0.1, 0.075, '#222', pw - 0.06, '"Trebuchet MS", sans-serif'));
      g.fillStyle = '#c22'; g.beginPath(); g.arc(pw / 2, 0.03, 0.022, 0, 6.3); g.fill(); g.restore();
    };
    sheet(0.18, 0.16, 0.78, 1.05, -0.03, '#f2c230', 'BANGER NIGHT', '#9c1c14', ['Heat. Figure 8.', 'Caravans. Final.', 'Bring your own car.', 'Take home what is left.', 'WIN A BUGGY']);
    sheet(1.08, 0.2, 0.6, 0.75, 0.04, '#efe9d8', 'THE HEAT', '#1d3f77', ['Saturday', 'Speedway Oval', 'Four laps']);
    sheet(1.76, 0.14, 0.46, 0.5, -0.05, '#d9ead0', 'LOST', '#222', ['One wheel,', 'left rear.']);
    sheet(1.12, 1.02, 0.5, 0.36, -0.06, '#fff', 'BY ORDER', '#222', ['of the Ministry']);
    sheet(1.74, 0.76, 0.5, 0.58, 0.05, '#f4d7d2', 'FOR SALE', '#9c1c14', ['Caravan.', 'Some walls.', 'Offers?']);
  } },
  screen: { w: 0.56, h: 0.42, fine: 2.5, paint: (g, w, h) => {
    g.fillStyle = '#0c2a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8b21c'; g.fillRect(0, 0, w, 0.09); words(g, 'SCRAPYARD ONLINE', w / 2, 0.047, 0.055, '#14100a', w - 0.03);
    ['#8d5a44', '#7c7d5e', '#5f7480'].forEach((q, i) => { g.fillStyle = '#dfe7ee'; g.fillRect(0.03, 0.12 + i * 0.1, w - 0.06, 0.08); g.fillStyle = q; g.fillRect(0.05, 0.135 + i * 0.1, 0.1, 0.05); g.fillStyle = '#555'; g.fillRect(0.19, 0.145 + i * 0.1, 0.18, 0.012); g.fillRect(0.19, 0.17 + i * 0.1, 0.12, 0.012); g.fillStyle = '#2f8a3e'; g.fillRect(0.43, 0.137 + i * 0.1, 0.08, 0.045); });
  } },
  calendar: { w: 0.5, h: 0.7, paint: (g, w) => { g.fillStyle = '#f4f0e4'; g.fillRect(0, 0, w, 0.7); g.fillStyle = '#5b7f4f'; g.fillRect(0.02, 0.02, w - 0.04, 0.33); g.fillStyle = '#8a6a48'; g.fillRect(0.02, 0.24, w - 0.04, 0.11); words(g, 'MUD OF THE MONTH', w / 2, 0.4, 0.055, '#222', w - 0.04); g.fillStyle = '#999'; for (let i = 0; i < 28; i++) g.fillRect(0.05 + (i % 7) * 0.06, 0.46 + Math.floor(i / 7) * 0.055, 0.035, 0.03); } },
  plates: { w: 0.62, h: 0.15, paint: (g, w, h) => { g.fillStyle = '#e8c21c'; g.fillRect(0, 0, w, h); words(g, 'BO6 GED', w / 2, h / 2 + 0.01, 0.13, '#111', w - 0.04); } },
  plate2: { w: 0.62, h: 0.15, paint: (g, w, h) => { g.fillStyle = '#eee'; g.fillRect(0, 0, w, h); words(g, 'DE27 BY', w / 2, h / 2 + 0.01, 0.13, '#111', w - 0.04); } },
};
/** where each picture lies on the strip beyond the floor, m */
function layOut(r: RoomPlan) {
  const at: Record<string, [number, number]> = {};
  let x = 0.1, y = r.d + 0.1, row = 0;
  for (const [id, p] of Object.entries(PICTURES)) {
    const { fine = 1 } = p, w = p.w * fine;
    if (x + w > r.w) { x = 0.1; y += row + 0.1; row = 0; }
    at[id] = [x, y]; x += w + 0.1; row = Math.max(row, p.h * fine);
  }
  return at;
}

/** the floor: concrete that has had a lot spilt on it, the lines of the bays, and the pictures for the walls beyond its edge */
export function paintRoom(g: CanvasRenderingContext2D, a: Arena) {
  const r = a.room!, rng = new Rng(12), base = rgb(a.floorColor);
  g.fillStyle = css(base); g.fillRect(0, 0, r.w, r.d);
  for (let i = 0; i < 2600; i++) { g.fillStyle = css(base, 0.8 + rng.next() * 0.4, 0.13); g.beginPath(); g.ellipse(rng.next() * r.w, rng.next() * r.d, rng.next() * 0.5, rng.next() * 0.35, rng.next() * 3, 0, 6.3); g.fill(); }
  g.strokeStyle = 'rgba(30,28,26,0.45)'; g.lineWidth = 0.025;
  for (let x = 3.75; x < r.w; x += 3.75) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, r.d); g.stroke(); }
  for (let y = 4; y < r.d; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(r.w, y); g.stroke(); }
  for (let i = 0; i < 9; i++) { g.beginPath(); let x = rng.next() * r.w, y = rng.next() * r.d; g.moveTo(x, y); g.lineWidth = 0.012; for (let k = 0; k < 6; k++) { x += rng.range(-0.5, 0.5); y += rng.range(-0.4, 0.4); g.lineTo(x, y); } g.stroke(); }
  const spill = (x: number, y: number, s: number) => { for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(18,15,14,${0.12 + rng.next() * 0.16})`; g.beginPath(); g.ellipse(x + rng.range(-s, s), y + rng.range(-s, s), s * (0.3 + rng.next()), s * (0.25 + rng.next() * 0.6), rng.next() * 3, 0, 6.3); g.fill(); } };
  for (const { p, kind } of r.bays) {
    g.strokeStyle = 'rgba(232,186,40,0.75)'; g.lineWidth = 0.09;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(p.x + s * 2.05, 0.5); g.lineTo(p.x + s * 2.05, 6.9); g.stroke(); }
    if (kind !== 'pit') { spill(p.x, p.y + 1.4, 0.4); spill(p.x + 0.3, p.y - 1.3, 0.22); }
    else {
      // hazard stripes round the hole
      const { half, back, front } = PIT_HOLE, e = 0.14;
      g.save(); g.beginPath(); g.rect(p.x - half - e, p.y - back - e, (half + e) * 2, back + front + e * 2); g.clip();
      g.fillStyle = '#1c1b1a'; g.fillRect(p.x - 1, p.y - 4, 2, 9); g.strokeStyle = '#e8ba28'; g.lineWidth = 0.1;
      for (let k = -12; k < 34; k++) { g.beginPath(); g.moveTo(p.x - 1, p.y - 4 + k * 0.28); g.lineTo(p.x + 1, p.y - 2 + k * 0.28); g.stroke(); }
      g.restore();
    }
  }
  for (let i = 0; i < 6; i++) spill(rng.next() * r.w, 7.4 + rng.next() * 4, 0.1 + rng.next() * 0.2);
  // black tyre marks in from the door
  g.strokeStyle = 'rgba(20,18,18,0.22)'; g.lineWidth = 0.2;
  for (const [x, w] of [[4.3, 0], [5.7, 0], [4.6, 6], [6, 6]]) { g.beginPath(); g.moveTo(x, r.d); g.bezierCurveTo(x, 9.5, x + w, 9.5, x + w, 6.5); g.stroke(); }
  const at = layOut(r);
  for (const [id, p] of Object.entries(PICTURES)) { g.save(); g.translate(...at[id]); g.scale(p.fine ?? 1, p.fine ?? 1); p.paint(g, p.w, p.h); g.restore(); }
}

type Wall = 'back' | 'left' | 'right' | 'front';
/** a point on a wall, seen from inside: along to the right, up, and out from it */
const on = (r: RoomPlan, wall: Wall) => (u: number, z: number, out = 0): P3 =>
  wall === 'back' ? [u, out, z] : wall === 'left' ? [out, r.d - u, z] : wall === 'right' ? [r.w - out, u, z] : [r.w - u, r.d - out, z];

/** a box standing on the floor */
const crate = (t: Tris, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, col: number) => t.box((x, y, z) => [x, y, z], x0, x1, y0, y1, z0, z1, col);
const tube = (t: Tris, x: number, y: number, z0: number, z1: number, r: number, side: number, top = side, n = 14) =>
  t.prism(Array.from({ length: n }, (_, i) => ({ x: x + Math.cos((i / n) * 6.283) * r, y: y + Math.sin((i / n) * 6.283) * r })), z0, z1, side, top);
/** a tyre with a wheel in it, facing along `n` */
function tyre(t: Tris, o: P3, u: P3, v: P3, n: P3, r: number, w: number, rim: number | null) {
  const ring = (rad: number, out: number) => Array.from({ length: 16 }, (_, k) => { const a = k * 0.3927; return [0, 1, 2].map((i) => o[i] + (u[i] * Math.cos(a) + v[i] * Math.sin(a)) * rad + n[i] * out); });
  const rubber = c('#1c1c1e'), wall = c('#2a2a2c');
  t.loft(ring(r, 0), ring(r, w), (i) => (i % 2 ? rubber : wall));
  for (const e of [0, w]) t.loft(ring(r, e), ring(r * 0.6, e), () => wall);
  t.loft(ring(r * 0.6, 0), ring(r * 0.6, w), () => rubber);
  if (rim !== null) { t.fan(ring(r * 0.6, w * 0.7), rim); t.fan(ring(r * 0.22, w * 0.8), c('#55565a')); }
}

/** what casts a shadow: everything that stands on the floor or hangs on a wall */
export function buildFittings(t: Tris, a: Arena) {
  const r = a.room!, steel = c('#8f949b'), dark = c('#3a3c40'), chrome = c('#c9ccd2'), wood = c('#8a633a'), red = c('#b3261e');
  for (const { p, kind, up = 0 } of r.bays) {
    const { x, y } = p;
    if (kind === 'lift') {
      const blue = c('#2b62a8'), z = up + 0.16;
      for (const s of [-1, 1]) {
        const q = x + s * 1.62;
        crate(t, q - 0.3, y - 0.4, q + 0.3, y + 0.4, 0, 0.03, dark);
        crate(t, q - 0.12, y - 0.18, q + 0.12, y + 0.18, 0.03, 3.3, blue);
        crate(t, q - 0.16 , y - 0.24, q + 0.16, y + 0.24, z - 0.25, z + 0.35, c('#e8ba28'));
        for (const e of [-1, 1]) { t.rod([q, y + e * 0.1, z - 0.08], [x + s * 0.55, y + e * 1.05, z - 0.08], 0.11, c('#e8ba28')); tube(t, x + s * 0.55, y + e * 1.05, z - 0.08, z + 0.04, 0.09, dark, dark, 8); }
      }
      crate(t, x - 1.74, y - 0.12, x + 1.74, y + 0.12, 3.3, 3.44, blue);
      crate(t, x + 1.74, y - 0.14, x + 1.9, y + 0.14, 1.2, 1.65, dark);
    } else if (kind === 'pit') {
      const { half, back, front, deep } = PIT_HOLE, x0 = x - half, x1 = x + half, y0 = y - back, y1 = y + front, brick = c('#7d7568'), low = c('#57524a');
      t.quad([x0, y0, 0], [x1, y0, 0], [x1, y0, -deep], [x0, y0, -deep], brick); t.quad([x0, y0, 0], [x0, y1, 0], [x0, y1, -deep], [x0, y0, -deep], brick); t.quad([x1, y0, 0], [x1, y1, 0], [x1, y1, -deep], [x1, y0, -deep], brick);
      t.quad([x0, y0, -deep], [x1, y0, -deep], [x1, y1, -deep], [x0, y1, -deep], low);
      // steps down into it at the open end
      for (let k = 0; k < 5; k++) crate(t, x0, y1 - 0.26 * (k + 1), x1, y1 - 0.26 * k, -deep, -0.28 * (k + 1), k % 2 ? low : brick);
      t.box((q, w, z) => [q, w, z], x0 + 0.01, x0 + 0.06, y - 1.5, y + 0.8, -0.55, -0.45, c('#fff3cf'), GLOW);
    } else {
      // a trolley jack, axle stands and a lamp left lying about
      const jx = x + 1.55, jy = y + 2.5;
      crate(t, jx - 0.16, jy - 0.35, jx + 0.16, jy + 0.35, 0.06, 0.16, red); t.rod([jx, jy + 0.3, 0.14], [jx, jy + 1.05, 0.75], 0.05, steel);
      for (const [q, w] of [[-0.18, -0.3], [0.18, -0.3], [-0.18, 0.3], [0.18, 0.3]]) crate(t, jx + q - 0.03, jy + w - 0.06, jx + q + 0.03, jy + w + 0.06, 0, 0.12, dark);
      for (const [q, w] of [[-1.55, 2.1], [-1.5, 2.6]]) { const o: P3 = [x + q, y + w, 0.32]; for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) t.rod([o[0] + e * 0.12, o[1] + f * 0.12, 0], o, 0.035, red); tube(t, o[0], o[1], 0.3, 0.46, 0.035, steel, steel, 8); }
    }
  }
  const back = on(r, 'back'), left = on(r, 'left'), right = on(r, 'right'), front = on(r, 'front');
  const slab = (W: (u: number, z: number, out?: number) => P3, u0: number, u1: number, z0: number, z1: number, o0: number, o1: number, col: number) => t.box((x, y, z) => W(x, z, y), u0, u1, o0, o1, z0, z1, col);
  const hang = (W: typeof back, u: number, z: number, rad: number, rim: number | null) => { const o = W(u, z, 0.05), q = W(u + 1, z, 0.05), n = W(u, z, 1.05); tyre(t, o, q.map((v, i) => v - o[i]), [0, 0, 1], n.map((v, i) => v - o[i]), rad, 0.18, rim); };

  // --- the back wall: what came off cars that did not make it ---
  hang(back, 5.05, 2.95, 0.34, chrome); hang(back, 5.05, 2.2, 0.32, c('#d9a514')); hang(back, 9.95, 2.95, 0.34, c('#9b9ea4')); hang(back, 9.95, 2.2, 0.36, null);
  slab(back, 0.6, 2.4, 1.72, 1.87, 0.03, 0.17, chrome); for (const u of [0.95, 2.05]) slab(back, u - 0.05, u + 0.05, 1.68, 1.95, 0.02, 0.2, chrome);
  slab(back, 10.9, 12.6, 1.72, 1.86, 0.03, 0.16, c('#2c2d30'));
  // a door, a bonnet and a length of exhaust
  slab(back, 13.35, 14.4, 1.75, 2.45, 0.03, 0.11, c('#3fa34d')); for (const [a0, a1, b0, b1] of [[13.35, 13.43, 2.45, 2.95], [14.3, 14.4, 2.45, 2.95], [13.35, 14.4, 2.9, 2.98]]) slab(back, a0, a1, b0, b1, 0.03, 0.1, c('#3fa34d')); slab(back, 13.45, 13.65, 2.3, 2.35, 0.1, 0.15, chrome);
  t.rod(back(6.2, 1.75, 0.12), back(8.2, 1.75, 0.12), 0.07, c('#6d5a4c')); t.rod(back(7, 1.75, 0.14), back(7.6, 1.75, 0.14), 0.2, c('#7d6656')); t.rod(back(8.2, 1.75, 0.12), back(8.6, 1.95, 0.12), 0.07, chrome);
  // --- the left wall: tyres on a rack, and drums in the corner ---
  slab(left, 6.3, 9.3, 1.38, 1.43, 0, 0.5, dark); for (const u of [6.35, 9.25]) t.rod(left(u, 1.4, 0.45), left(u, 1.0, 0), 0.04, dark);
  for (let i = 0; i < 9; i++) { const o = left(6.5 + i * 0.31, 1.77, 0.38), k = 0.33 - (i % 3) * 0.015; tyre(t, [o[0] - 0.12, o[1], 1.43 + k], [1, 0, 0], [0, 0, 1], [0, -1, 0], k, 0.21, null); }
  tube(t, 0.42, 11.55, 0, 0.88, 0.29, c('#2b62a8'), c('#234f88')); tube(t, 1.02, 11.6, 0, 0.88, 0.29, red, c('#8d1f18')); tube(t, 0.4, 10.98, 0, 0.36, 0.17, c('#d9a514'));
  for (const z of [0.29, 0.58]) { tube(t, 0.42, 11.55, z, z + 0.03, 0.3, c('#234f88')); tube(t, 1.02, 11.6, z, z + 0.03, 0.3, c('#8d1f18')); }
  // the event board has a lamp over it
  const bu = r.d - r.spots[0].at[1]; t.rod(left(bu, 2.72, 0), left(bu, 2.8, 0.4), 0.04, dark); slab(left, bu - 0.3, bu + 0.3, 2.7, 2.78, 0.3, 0.48, dark);
  // --- the right wall: a workbench under its tools ---
  slab(right, 2.2, 5.1, 0.86, 0.94, 0, 0.78, wood); slab(right, 2.3, 5, 0.25, 0.3, 0.05, 0.7, wood); for (const u of [2.28, 5.02]) for (const o of [0.08, 0.7]) slab(right, u - 0.05, u + 0.05, 0, 0.86, o - 0.05, o + 0.05, wood);
  slab(right, 2.45, 2.7, 0.94, 1.12, 0.42, 0.72, c('#3f6d52')); slab(right, 2.4, 2.75, 1.05, 1.16, 0.5, 0.56, steel); slab(right, 2.4, 2.75, 1.05, 1.16, 0.64, 0.7, steel); t.rod(right(2.57, 1.02, 0.7), right(2.57, 1.02, 0.95), 0.03, steel);
  ['#b3261e', '#e8ba28', '#2b62a8', '#d8d2c4', '#3fa34d'].forEach((q, i) => { const o = right(3.2 + i * 0.17, 0, 0.18 + (i % 2) * 0.07); tube(t, o[0], o[1], 0.94, 1.08 + (i % 3) * 0.05, 0.06, c(q), steel, 10); });
  // an engine it was going to be put back into one day
  slab(right, 4.2, 4.75, 0.94, 1.22, 0.2, 0.6, c('#5d6066')); slab(right, 4.24, 4.71, 1.22, 1.32, 0.24, 0.36, red); slab(right, 4.24, 4.71, 1.22, 1.32, 0.44, 0.56, red); for (let i = 0; i < 4; i++) t.rod(right(4.3 + i * 0.12, 1.3, 0.3), right(4.3 + i * 0.12, 1.42, 0.4), 0.025, dark);
  slab(right, 2.2, 5.1, 1.42, 2.5, 0, 0.03, c('#c9a066'));
  const hook = (u: number, z: number, l: number, col: number, head: number) => { t.rod(right(u, z, 0.06), right(u, z - l, 0.06), 0.03, col); slab(right, u - head, u + head, z - 0.03, z + 0.05, 0.03, 0.09, steel); slab(right, u - head * 0.8, u + head * 0.8, z - l - 0.04, z - l + 0.02, 0.03, 0.08, col); };
  for (let i = 0; i < 9; i++) hook(2.4 + i * 0.13, 2.36, 0.24 + i * 0.045, steel, 0.028 + i * 0.002);
  hook(3.75, 2.36, 0.42, wood, 0.09); hook(4.02, 2.36, 0.5, wood, 0.11); hook(4.3, 2.36, 0.36, red, 0.03); hook(4.45, 2.36, 0.36, c('#e8ba28'), 0.03); hook(4.6, 2.36, 0.36, c('#2b62a8'), 0.03);
  t.rod(right(4.8, 2.4, 0.06), right(4.95, 1.7, 0.06), 0.05, red); t.rod(right(4.95, 1.7, 0.06), right(4.86, 1.62, 0.06), 0.05, red);
  // a chest of drawers for everything else
  slab(right, 5.3, 6.1, 0.12, 1.12, 0.05, 0.6, red); for (let k = 0; k < 6; k++) slab(right, 5.36, 6.04, 0.2 + k * 0.15, 0.32 + k * 0.15, 0.6, 0.615, c('#c93a30')); for (let k = 0; k < 6; k++) slab(right, 5.5, 5.9, 0.27 + k * 0.15, 0.29 + k * 0.15, 0.61, 0.64, chrome);
  for (const [u, o] of [[5.36, 0.1], [6.04, 0.1], [5.36, 0.55], [6.04, 0.55]]) slab(right, u - 0.04, u + 0.04, 0, 0.12, o - 0.04, o + 0.04, dark);
  // the computer, about as old as the cars
  slab(right, 8, 9.8, 0.7, 0.75, 0, 0.8, c('#9a8a70')); for (const u of [8.05, 9.75]) slab(right, u - 0.03, u + 0.03, 0, 0.7, 0.05, 0.75, c('#7a6d58'));
  const beige = c('#d5ccb4'); slab(right, 8.62, 9.18, 0.75, 0.86, 0.12, 0.55, beige); slab(right, 8.57, 9.23, 0.86, 1.4, 0.06, 0.5, beige); slab(right, 8.62, 9.18, 0.75, 0.78, 0.57, 0.76, c('#bfb69e'));
  const mug = right(9.45, 0, 0.5); tube(t, mug[0], mug[1], 0.75, 0.85, 0.045, c('#e8e2d0'), c('#3b2414'), 10); slab(right, 8.1, 8.42, 0.75, 0.9, 0.2, 0.5, c('#efe9d8'));
  // a cabinet, with a shelf for cups over it
  slab(right, 11.15, 11.95, 0, 1.25, 0, 0.7, c('#66705f')); for (let k = 0; k < 3; k++) { slab(right, 11.2, 11.9, 0.06 + k * 0.4, 0.42 + k * 0.4, 0.7, 0.72, c('#74806c')); slab(right, 11.45, 11.65, 0.28 + k * 0.4, 0.31 + k * 0.4, 0.72, 0.75, chrome); }
  slab(right, 9.95, 11.95, 1.95, 2, 0, 0.32, wood);
  const gold = c('#e2b32c'), cup = (u: number, k: number) => { const o = right(u, 0, 0.17), T = (z0: number, z1: number, q: number, col: number) => tube(t, o[0], o[1], 2 + z0 * k, 2 + z1 * k, q * k, col, col, 10); T(0, 0.05, 0.075, dark); T(0.05, 0.14, 0.02, gold); T(0.14, 0.2, 0.05, gold); T(0.2, 0.32, 0.075, gold); for (const s of [-1, 1]) t.rod(right(u + s * 0.1 * k, 2 + 0.29 * k, 0.17), right(u + s * 0.05 * k, 2 + 0.18 * k, 0.17), 0.018, gold); };
  for (let i = 0; i < Math.min(8, a.cups ?? 0); i++) cup(11.8 - i * 0.24, 1);
  // --- the front wall: a shelf of tins and a stack of tyres beside the door ---
  slab(front, 2.5, 5.6, 1.62, 1.67, 0, 0.3, wood);
  ['#b3261e', '#17442f', '#b3261e', '#d9a514', '#1d3f77', '#17442f', '#7a2f86', '#d9a514', '#b3261e'].forEach((q, i) => { const o = front(2.7 + i * 0.32, 0, 0.16); tube(t, o[0], o[1], 1.67, 1.89 + (i % 2) * 0.06, 0.09, c(q), steel, 10); });
  for (let k = 0; k < 4; k++) { const o = front(5.2, 0, 0.45); tyre(t, [o[0] + (k % 2) * 0.03, o[1], k * 0.22], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.36, 0.21, null); }
}

/** what does not: the walls, the roof and the lights, or no sun would get in, and the pictures */
export function buildShell(t: Tris, a: Arena, area: number[]) {
  const r = a.room!, rng = new Rng(31), cream: RGB = [196, 187, 164], green: RGB = [70, 92, 80], at = layOut(r), BLOCK = 0.5, COURSE = 0.25, SKIRT = 1.25;
  const back = on(r, 'back'), left = on(r, 'left'), right = on(r, 'right'), front = on(r, 'front');
  const DOOR = [8, 12, 3.2]; // along the front wall, and how high
  for (const [W, len] of [[back, r.w], [left, r.d], [right, r.d], [front, r.w]] as const) {
    for (let z = 0, k = 0; z < r.h - 0.01; z += COURSE, k++) for (let u = k % 2 ? -BLOCK / 2 : 0; u < len; u += BLOCK) {
      const u0 = Math.max(0, u), u1 = Math.min(len, u + BLOCK), z1 = Math.min(r.h, z + COURSE);
      if (W === front && u1 > DOOR[0] + 0.01 && u0 < DOOR[1] - 0.01 && z < DOOR[2]) continue;
      const col = mix(z < SKIRT ? green : W === back ? [222, 212, 187] : cream, [60, 52, 44], rng.next() * 0.09 + (z < 0.3 ? 0.18 : 0));
      t.quad(W(u0, z), W(u1, z), W(u1, z1), W(u0, z1), pack(col));
    }
    if (W !== front) t.quad(W(0, SKIRT - 0.04, 0.01), W(len, SKIRT - 0.04, 0.01), W(len, SKIRT + 0.04, 0.01), W(0, SKIRT + 0.04, 0.01), c('#2f3b34'));
  }
  // the roller door, with daylight under it
  for (let z = 0.05; z < DOOR[2]; z += 0.16) t.box((x, y, q) => front(x, q, y), DOOR[0] - 0.1, DOOR[1] + 0.1, -0.02, 0.05, z, z + 0.13, c(Math.round(z / 0.16) % 2 ? '#8b9298' : '#7d848a'));
  t.quad(front(DOOR[0] - 0.1, 0, 0.01), front(DOOR[1] + 0.1, 0, 0.01), front(DOOR[1] + 0.1, 0.05, 0.01), front(DOOR[0] - 0.1, 0.05, 0.01), c('#fff6dc'), GLOW);
  t.box((x, y, q) => front(x, q, y), DOOR[0] - 0.15, DOOR[1] + 0.15, 0, 0.4, DOOR[2], DOOR[2] + 0.42, c('#5d6369'));
  for (const u of DOOR.slice(0, 2)) t.box((x, y, q) => front(x, q, y), u - 0.18, u - 0.02 + (u > 9 ? 0.16 : 0), 0, 0.12, 0, DOOR[2], c('#e8ba28'));
  // roof sheets, beams and strip lights
  for (let x = 0; x < r.w; x += 0.5) t.quad([x, 0, r.h], [x + 0.5, 0, r.h], [x + 0.5, r.d, r.h], [x, r.d, r.h], c(Math.round(x * 2) % 2 ? '#a9a18e' : '#968e7c'));
  for (let y = 2.4; y < r.d; y += 3.6) t.box((x, q, z) => [x, q, z], 0, r.w, y - 0.09, y + 0.09, r.h - 0.32, r.h, c('#7a4a34'));
  for (const { p } of r.bays) for (const y of [3.4, 7.4]) { t.box((x, q, z) => [x, q, z], p.x - 0.85, p.x + 0.85, y - 0.1, y + 0.1, r.h - 0.46, r.h - 0.4, c('#d8d8d4')); t.box((x, q, z) => [x, q, z], p.x - 0.8, p.x + 0.8, y - 0.05, y + 0.05, r.h - 0.52, r.h - 0.46, c('#fffbe8'), GLOW); }

  const show = (W: typeof back, id: string, u: number, z: number, out = 0.03) => {
    const p = PICTURES[id], k = p.fine ?? 1, [px, py] = at[id], uv = (x: number, y: number) => [(px + x * k - area[0]) / area[2], (py + y * k - area[1]) / area[3]];
    const q: [P3, number[]][] = [[W(u, z, out), uv(0, p.h)], [W(u + p.w, z, out), uv(p.w, p.h)], [W(u + p.w, z + p.h, out), uv(p.w, 0)], [W(u, z + p.h, out), uv(0, 0)]];
    for (const i of [0, 1, 2, 0, 2, 3]) t.vert(q[i][0], 0xffffffff, PICTURE, q[i][1][0], q[i][1][1]);
  };
  show(back, 'sludge', 1.75, 2.3); show(back, 'bog', 6.95, 2.45); show(back, 'squelch', 10.55, 2.45);
  show(left, 'wheezer', 7.1, 2.65); show(left, 'dollop', 10.2, 2.05); show(left, 'calendar', 5.1, 1.55);
  show(left, 'board', r.d - r.spots[0].at[1] - 1.2, 1.15, 0.05);
  show(right, 'screen', 8.62, 0.92, 0.51); show(right, 'smoking', 6.7, 1.7); show(right, 'plates', 7.55, 2.4); show(right, 'plate2', 7.55, 2.2);
  const sold = r.w > 14 ? 5.95 : 5; show(front, 'smoking', sold + 0.2, 1.9);
}
