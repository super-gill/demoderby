import { Car } from '../sim/car';
import { pairAt } from '../sim/data';
import { Icon, Livery, Spot, Sticker, heldBy } from '../sim/livery';
import { rgb } from './color';
import { P3, Tris } from './gl';

/**
 * Stripes and stickers, for anything with a body. Nothing here knows the shape of any vehicle: it looks at the finished body
 * from above, from the side or from behind, and lays each piece on whatever it sees there, dents and all.
 */

// --- the sheet they are all printed on, under the figures for the numbers ---
export const SHEET = { w: 1024, h: 896 }, DIGITS = { w: 512, h: 80 };
const CELL = { w: 512, h: 160 }, TOP = 96, ROOM = 2 * Math.floor((SHEET.h - TOP) / CELL.h);
/** how much wider than high they are */
const ASPECT = CELL.w / CELL.h;
const printed: Sticker[] = [];
let fresh = false;
const same = (a: Sticker, b: Sticker) => a.name === b.name && a.line === b.line && a.ink === b.ink && a.paper === b.paper && a.icon === b.icon;

/** its place on the sheet, printing it if need be */
function cellOf(s: Sticker) {
  let i = printed.findIndex((q) => q.id === s.id);
  if (i < 0) i = printed.length < ROOM ? printed.length : ROOM - 1;
  if (!printed[i] || printed[i].id !== s.id || !same(printed[i], s)) { printed[i] = { ...s }; fresh = true; }
  return i;
}
/** whether the sheet has to be printed again. Asked once each time */
export const freshStickers = () => { const was = fresh; fresh = false; return was; };

export function paintStickers(g: CanvasRenderingContext2D) { printed.forEach((s, i) => { g.save(); g.translate((i % 2) * CELL.w, TOP + (i >> 1) * CELL.h); g.beginPath(); g.rect(0, 0, CELL.w, CELL.h); g.clip(); paintSticker(g, s); g.restore(); }); }

/** one of them, 512 by 160 */
export function paintSticker(g: CanvasRenderingContext2D, s: Sticker) {
  const { w, h } = CELL, x0 = s.icon ? 150 : 24, wide = w - x0 - 24;
  g.fillStyle = s.paper; g.fillRect(0, 0, w, h);
  g.strokeStyle = s.ink; g.lineWidth = 7; g.strokeRect(9, 9, w - 18, h - 18);
  if (s.icon) { g.save(); g.translate(82, h / 2); drawIcon(g, s.icon, s.ink, s.paper); g.restore(); }
  g.fillStyle = s.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  const words = (text: string, size: number, y: number) => {
    g.font = `${size}px Impact, "Arial Black", sans-serif`;
    const k = Math.min(1, wide / g.measureText(text).width);
    g.save(); g.translate(x0 + wide / 2, y); g.scale(k, 1); g.fillText(text, 0, 0); g.restore();
  };
  words(s.name, s.line ? 78 : 104, s.line ? 64 : 84);
  if (s.line) words(s.line, 40, 124);
}

function drawIcon(g: CanvasRenderingContext2D, icon: Icon, ink: string, paper: string) {
  g.fillStyle = g.strokeStyle = ink; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
  const path = (ps: [number, number][], fill = true, close = true) => { g.beginPath(); ps.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); if (fill) g.fill(); else g.stroke(); };
  const blob = (x: number, y: number, rx: number, ry = rx, col = ink) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); g.fillStyle = ink; };
  if (icon === 'pie') { path([[-46, 4], [46, 4], [34, 40], [-34, 40]]); g.beginPath(); g.ellipse(0, 0, 50, 26, 0, Math.PI, 0); g.fill(); g.strokeStyle = paper; for (const x of [-16, 0, 16]) path([[x, -14], [x + 4, -5]], false, false); path([[-42, 7], [42, 7]], false, false); }
  if (icon === 'drop') { g.beginPath(); g.moveTo(0, -50); g.bezierCurveTo(12, -20, 36, -4, 34, 18); g.bezierCurveTo(32, 56, -32, 56, -34, 18); g.bezierCurveTo(-36, -4, -12, -20, 0, -50); g.fill(); blob(-13, 20, 7, 13, paper); }
  if (icon === 'caravan') { path([[-46, -26], [34, -26], [46, 24], [-50, 24]]); g.fillStyle = paper; g.fillRect(-34, -14, 26, 18); g.fillRect(2, -14, 26, 18); blob(-4, 26, 14); blob(-4, 26, 5, 5, paper); path([[46, 22], [58, 22]], false, false); }
  if (icon === 'ladder') { g.save(); g.rotate(0.22); path([[-22, -52], [-22, 52]], false, false); path([[20, -52], [20, 52]], false, false); for (const y of [-36, -14, 8, 30]) path([[-22, y + 4], [20, y - 4]], false, false); g.restore(); }
  if (icon === 'paw') { blob(0, 20, 30, 25); blob(-36, -8, 12, 16); blob(-14, -32, 12, 17); blob(14, -32, 12, 17); blob(36, -8, 12, 16); }
  if (icon === 'burger') { g.beginPath(); g.ellipse(0, -8, 48, 36, 0, Math.PI, 0); g.fill(); path([[-50, 6], [50, 6]], false, false); g.fillRect(-46, 18, 92, 20); for (const [x, y] of [[-20, -24], [2, -32], [22, -22]]) blob(x, y, 4, 3, paper); }
  if (icon === 'carpet') { blob(-28, 0, 24, 30); blob(-28, 0, 14, 19, paper); blob(-28, 0, 6, 9); path([[-28, 30], [50, 30], [50, 22], [-28, 22]]); path([[-28, -30], [6, -30], [10, 26], [-16, 28]]); blob(-28, 0, 14, 19, paper); blob(-28, 0, 6, 9); for (const x of [24, 34, 44]) path([[x, 30], [x, 40]], false, false); }
  if (icon === 'cup') { path([[-28, -44], [28, -44], [20, 6], [0, 18], [-20, 6]]); path([[0, 14], [0, 36]], false, false); g.fillRect(-24, 34, 48, 12); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 30, -24, 14, 16, 0, 0, 7); g.stroke(); } }
}

/** changes whenever any of it does */
export function liveryLook(v: Livery) {
  const text = v.pattern + v.trim + (['bonnet', 'sides', 'tail'] as Spot[]).map((s) => { const q = v.stickers[s]; return q ? q.id + q.name + q.ink + q.paper : '-'; }).join();
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1000003;
  return h;
}

// --- looking at a body ---
type Way = 'top' | 'left' | 'right' | 'back';
/** what is across, what is up, and what is towards whoever is looking, as an axis and which way along it */
const WAYS: Record<Way, { u: [number, number]; v: [number, number]; n: [number, number] }> = {
  top: { u: [1, 1], v: [0, 1], n: [2, 1] }, back: { u: [1, 1], v: [2, 1], n: [0, -1] },
  left: { u: [0, -1], v: [2, 1], n: [1, -1] }, right: { u: [0, 1], v: [2, 1], n: [1, 1] },
};
interface Hit { d: number; /** how squarely it faces whoever is looking, 0 to 1 */ face: number }
interface Rect { u0: number; u1: number; v0: number; v1: number; /** with nothing there to stick it to, a board stands there instead, this far out */ board?: number }

/** what can be seen of a body from one side of it, within a window */
class View {
  private tris: number[][] = [];
  /** the numbers already on it, to be kept clear of */
  private numbers: { u: number; v: number; r: number; d: number }[] = [];
  constructor(T: Tris, from: number, to: number, private way: Way, r: Rect) {
    const { u, v, n } = WAYS[way], f = T.f;
    for (let i = from; i < to; i += 3) {
      const p = [0, 1, 2].map((k) => { const o = (i + k) * 7; return [f[o + u[0]] * u[1], f[o + v[0]] * v[1], f[o + n[0]] * n[1]]; }), [a, b, c] = p;
      if (f[i * 7 + 4] >= 0) { const u0 = Math.min(a[0], b[0], c[0]), u1 = Math.max(a[0], b[0], c[0]), v0 = Math.min(a[1], b[1], c[1]), v1 = Math.max(a[1], b[1], c[1]); if (u1 - u0 > 0.05 && v1 - v0 > 0.05) this.numbers.push({ u: (u0 + u1) / 2, v: (v0 + v1) / 2, r: Math.max(u1 - u0, v1 - v0) * 0.8, d: a[2] }); continue; }
      if (Math.max(a[0], b[0], c[0]) < r.u0 || Math.min(a[0], b[0], c[0]) > r.u1 || Math.max(a[1], b[1], c[1]) < r.v0 || Math.min(a[1], b[1], c[1]) > r.v1) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-7) continue;
      const e = [0, 1, 2].map((k) => b[k] - a[k]), g = [0, 1, 2].map((k) => c[k] - a[k]), long = Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], area);
      this.tris.push([...a, ...b, ...c, area, Math.abs(area) / long]);
    }
  }
  /** the nearest thing at a point, or nothing, or where a number is */
  at(u: number, v: number): Hit | null {
    let d = -Infinity, face = 0;
    for (const t of this.tris) {
      const p = ((t[3] - u) * (t[7] - v) - (t[6] - u) * (t[4] - v)) / t[9], q = ((t[6] - u) * (t[1] - v) - (t[0] - u) * (t[7] - v)) / t[9];
      if (p < -1e-4 || q < -1e-4 || p + q > 1.0001) continue;
      const z = p * t[2] + q * t[5] + (1 - p - q) * t[8];
      if (z > d) { d = z; face = t[10]; }
    }
    return d === -Infinity || this.numbers.some((n) => Math.hypot(n.u - u, n.v - v) < n.r && n.d > d - 0.1) ? null : { d, face };
  }
  /** back to a place on the vehicle, a little way off it */
  place(u: number, v: number, d: number): P3 { const w = WAYS[this.way], p = [0, 0, 0]; p[w.u[0]] = u * w.u[1]; p[w.v[0]] = v * w.v[1]; p[w.n[0]] = d * w.n[1]; return p; }
}

/** whether a wheel is in front of that part of the side */
const behindWheel = (c: Car, x: number, z: number) => c.wheels.some((_, i) => { const w = c.wheelBase(i), { radius, up = 0 } = pairAt(c.model, i >> 1) as { radius: number; up?: number }; return !!w.y && Math.hypot(w.x - x, radius + up - z) < radius * 1.12; });

// --- where each sticker goes, found once for every vehicle on a clean one ---
const found = new Map<string, Partial<Record<Way, Rect>>>();
const WIDE = [1.9, 1.6, 1.35, 1.1, 0.9, 0.72, 0.56, 0.42];
/** how much a surface may curve under one, and how squarely it has to face out */
const CURVE = 0.05, SQUARE = 0.62;

function placesOn(c: Car, body: (T: Tris, c: Car) => void) {
  let out = found.get(c.model.id);
  if (out) return out;
  const m = c.model, T = new Tris(), clean = new Car(m, '', c.color, c.number, { x: 0, y: 0 }, 0), hl = m.length / 2, hw = m.width / 2, zs = m.rideHeight, zt = zs + m.bodyHeight, zr = zt + m.cabinHeight;
  body(T, clean);
  const best = (way: Way, r: Rect, likes: (u: number, v: number) => number, clear: (u: number, v: number, d: number) => boolean = () => true, least = 0): Rect | undefined => {
    const see = new View(T, 0, T.n, way, r), step = 0.09, nu = Math.ceil((r.u1 - r.u0) / step), nv = Math.ceil((r.v1 - r.v0) / step);
    const grid = Array.from({ length: (nu + 1) * (nv + 1) }, (_, i) => { const u = r.u0 + (i % (nu + 1)) * step, v = r.v0 + Math.floor(i / (nu + 1)) * step, h = see.at(u, v); return h && h.face > SQUARE && clear(u, v, h.d) ? h.d : NaN; });
    let top: Rect | undefined, score = -Infinity;
    for (const w of WIDE.filter((q) => q >= least)) {
      const cu = Math.ceil(w / step), cv = Math.ceil(w / ASPECT / step);
      for (let j = 0; j + cv <= nv; j++) for (let i = 0; i + cu <= nu; i++) {
        const at = (a: number, b: number) => grid[(j + b) * (nu + 1) + i + a], o = at(0, 0), du = (at(cu, 0) - o) / cu, dv = (at(0, cv) - o) / cv;
        let off = 0;
        for (let b = 0; b <= cv && off <= CURVE; b++) for (let a = 0; a <= cu; a++) { const e = Math.abs(at(a, b) - o - du * a - dv * b); if (!(e <= CURVE)) { off = 9; break; } off = Math.max(off, e); }
        if (off > CURVE) continue;
        const u = r.u0 + (i + cu / 2) * step, v = r.v0 + (j + cv / 2) * step, s = w * 1.4 + likes(u, v) + o * 0.5;
        if (s > score) { score = s; top = { u0: u - w / 2, u1: u + w / 2, v0: v - w / ASPECT / 2, v1: v + w / ASPECT / 2 }; }
      }
    }
    return top;
  };
  const front = (x0: number) => best('top', { u0: -hw, u1: hw, v0: x0, v1: hl }, (u, v) => -Math.abs(u) * 3 - Math.abs(v - (m.cabinFront + hl) / 2) * 0.3), wide = Math.max(hw, m.monster?.wheelY ?? 0);
  // the tracks of a tank hide most of what is between them
  const over = m.cls === 'tank' ? Math.max(...clean.wheels.map((_, i) => { const p = pairAt(m, i >> 1) as { radius: number; up?: number }; return p.radius * 2 + (p.up ?? 0) + 0.2; })) : 0, out0 = (m.monster?.wheelY ?? 0) + (m.monster?.tyreWidth ?? 0) / 2;
  const board = (u: number, v: number, w: number, at: number): Rect => ({ u0: u - w / 2, u1: u + w / 2, v0: v - w / ASPECT / 2, v1: v + w / ASPECT / 2, board: at });
  const side = (way: 'left' | 'right') => best(way, { u0: -hl * 0.92, u1: hl * 0.92, v0: zs, v1: zr }, (u, v) => -Math.abs(u) * 0.25 - Math.abs(v - (zs + zt) / 2) * 0.4, (u, v, d) => !behindWheel(clean, way === 'right' ? u : -u, v) && (d > out0 - 0.02 || v > over), m.cls === 'tank' || m.monster ? 0.7 : 0.5) ?? board(over ? (way === 'right' ? -1 : 1) * hl * 0.42 : 0, Math.max(over, zs) + 0.2, over ? 1.1 : 0.8, over ? out0 - 0.04 : hw + 0.16);
  out = { top: front(m.cabinFront - 0.05) ?? front(-hl), left: side('left'), right: side('right'), back: best('back', { u0: -wide, u1: wide, v0: zs, v1: zr }, (u) => -Math.abs(u) * 3) ?? board(0, zs + 0.32, 0.8, hl + 0.03) };
  found.set(m.id, out);
  return out;
}
/** which of the places there is on it, for the checks */
export const stickerPlaces = (c: Car, body: (T: Tris, c: Car) => void) => placesOn(c, body);

const SPOTS: Record<Spot, Way[]> = { bonnet: ['top'], sides: ['left', 'right'], tail: ['back'] };
/** how far off the bodywork, m */
const PAINT = 0.012, STUCK = 0.022;

/** everything on `c.livery`, laid on the body that has just been built from vertex `from` on. `body` builds a bare one */
export function decorate(T: Tris, c: Car, from: number, body: (T: Tris, c: Car) => void) {
  const v = c.livery!, to = T.n, m = c.model, d = c.damage, hl = m.length / 2, hw = m.width / 2, zs = m.rideHeight, zt = zs + m.bodyHeight, dull = c.wrecked ? 0.32 : 1;
  /** a patch of cells over a window, each laid where all of its corners land on much the same thing */
  const lay = (way: Way, r: Rect, nu: number, nv: number, off: number, jump: number, cell: (T: Tris, p: P3[], i: number, j: number) => void, ok: (u: number, v: number) => boolean = () => true, face = 0.3) => {
    const see = new View(T, from, to, way, r), at = (i: number, j: number) => { const u = r.u0 + ((r.u1 - r.u0) * i) / nu, q = r.v0 + ((r.v1 - r.v0) * j) / nv, h = ok(u, q) ? see.at(u, q) : null; return h && h.face > face ? { p: see.place(u, q, h.d + off), d: h.d } : null; };
    const all = Array.from({ length: (nu + 1) * (nv + 1) }, (_, k) => at(k % (nu + 1), Math.floor(k / (nu + 1))));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const q = [all[j * (nu + 1) + i], all[j * (nu + 1) + i + 1], all[(j + 1) * (nu + 1) + i + 1], all[(j + 1) * (nu + 1) + i]];
      if (q.some((h) => !h)) continue;
      const ds = q.map((h) => h!.d);
      if (Math.max(...ds) - Math.min(...ds) < jump) cell(T, q.map((h) => h!.p), i, j);
    }
  };
  if (v.pattern !== 'none') {
    const col = Tris.pack(rgb(v.trim), dull), flat = (t: Tris, p: P3[]) => t.quad(p[0], p[1], p[2], p[3], col), held = (x: number) => d.attached(x > m.cabinFront ? 'bonnet' : x < m.cabinRear ? 'boot' : 'roof');
    if (v.pattern === 'stripes') for (const s of [-1, 1]) lay('top', { u0: Math.min(s * 0.08, s * 0.32), u1: Math.max(s * 0.08, s * 0.32), v0: -hl, v1: hl }, 2, Math.ceil(m.length / 0.11), PAINT, 0.16, flat, (_, x) => held(x));
    else for (const s of [-1, 1]) {
      const way = s < 0 ? 'left' : 'right', x = (u: number) => s * u, on = (u: number, z: number) => !behindWheel(c, x(u), z) && (x(u) > m.cabinFront || x(u) < m.cabinRear || d.attached(s < 0 ? 'doorL' : 'doorR'));
      const mid = zs + (zt - zs) * 0.42, half = Math.min(0.13, (zt - zs) * 0.2);
      if (v.pattern === 'flash') lay(way, { u0: -hl, u1: hl, v0: mid - half, v1: mid + half * 0.7 }, Math.ceil(m.length / 0.14), 2, PAINT, 0.2, flat, on);
      else { const n = Math.round(m.length / (half * 1.0)); lay(way, { u0: -hl, u1: hl, v0: mid - half, v1: mid + half }, n, 2, PAINT, 0.2, (t, p, i, j) => { if ((i + j) % 2) flat(t, p); }, on); }
    }
  }
  const places = placesOn(c, body);
  for (const spot of Object.keys(SPOTS) as Spot[]) {
    const s = v.stickers[spot];
    if (!s) continue;
    const k = cellOf(s), x = (k % 2) * CELL.w, y = TOP + (k >> 1) * CELL.h, nu = 10, nv = 4;
    const on = heldBy(m, spot);
    for (const [n, way] of SPOTS[spot].entries()) {
      const r = places[way], held = on[n];
      if (!r || (held && !d.attached(held))) continue;
      const tex = (i: number, j: number) => [(x + 3 + ((CELL.w - 6) * i) / nu) / SHEET.w, (y + 3 + (CELL.h - 6) * (1 - j / nv)) / SHEET.h];
      if (r.board !== undefined) {
        const see = new View(T, from, from, way, r), corner = (off: number) => [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]].map(([u, q]) => see.place(u, q, r.board! + off)), p = corner(0.02), b = corner(0), uv = [tex(0, 0), tex(nu, 0), tex(nu, nv), tex(0, nv)];
        T.quad(b[0], b[1], b[2], b[3], Tris.pack(rgb(s.paper), dull * 0.8));
        for (const q of [0, 1, 2, 0, 2, 3]) T.vert(p[q], Tris.pack([255, 255, 255]), uv[q][0], uv[q][1], -dull);
        continue;
      }
      lay(way, r, nu, nv, STUCK, 0.3, (t, p, i, j) => { const uv = [tex(i, j), tex(i + 1, j), tex(i + 1, j + 1), tex(i, j + 1)]; for (const q of [0, 1, 2, 0, 2, 3]) t.vert(p[q], Tris.pack([255, 255, 255]), uv[q][0], uv[q][1], -dull); }, undefined, 0.15);
    }
  }
}
