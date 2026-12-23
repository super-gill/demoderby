import type { Car } from '../sim/car';
import { CarClass, CarModel, pairAt } from '../sim/data';
import { drum } from './carmesh';
import { mix, rgb, RGB } from './color';
import { GLOW, P3, Tris } from './gl';

const pack = Tris.pack;
type Put = (x: number, y: number, z: number) => P3;

/** things bolted to the body go with the dents in it. `V` puts a point of it where the flattening has left it */
export function bolted(c: Car, V: (x: number, y: number, z: number) => P3) {
  const df = c.damage.deform, bent = df.cur.some((_, i) => df.intrusion(i) > 0.02);
  return (x: number, y: number, z: number): P3 => {
    if (!bent) return V(x, y, z);
    let sx = 0, sy = 0, sw = 0.05;
    df.base.forEach((b, i) => { const w = Math.exp(-((b.x - x) ** 2 + (b.y - y) ** 2) / 0.18); sx += (df.cur[i].x - b.x) * w; sy += (df.cur[i].y - b.y) * w; sw += w; });
    return V(x + sx / sw, y + sy / sw, z);
  };
}

/** what everything here is made with: where things go, the measurements they hang on, and a few colours */
interface Kit {
  T: Tris; c: Car; m: CarModel; W: Put; wreck: boolean;
  hl: number; hw: number;
  /** heights of the sill, the waist and the roof */
  zs: number; zt: number; zr: number;
  R: number;
  paint: RGB;
  body: number; dark: number; white: number; tube: number; alloy: number; black: number;
}

/** wings over the wheels, standing clear of them at full bump. `rise` is how tall they are, front and back; `from` and `to` how much of the half circle is there, 0 at the front end of it to 1 at the back */
function arches({ T, c, W, hw, zs, body, dark, white }: Kit, clear: number, rise: [number, number], { band = true, from = 0, to = 1, out = 0.2, only = [0, 1] } = {}) {
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1, front = i < 2, { y: wy, radius: R } = pairAt(c.model, i >> 1), x = c.wheelBase(i).x, y0 = s * (hw - 0.08), y1 = s * (wy + out);
    if (!only.includes(i >> 1) || (!c.damage.attached(!front ? 'boot' : s < 0 ? 'wingL' : 'wingR') && !(!front && c.model.without?.includes('boot')))) continue;
    // an arch over the wheel at full bump, thicker at its rim, running down to the sill at both ends
    const n = 8, r = R + clear, h = rise[front ? 0 : 1], arc = (y: number, grow: number, drop = 0) => Array.from({ length: n + 1 }, (_, k) => {
      const t = -0.12 + (from + (k / n) * (to - from)) * (Math.PI + 0.24);
      return W(x + Math.cos(t) * (r + grow), y, zs + 0.06 + Math.max(-0.05, Math.sin(t)) * (h + grow) - drop);
    });
    T.loft(arc(y0, 0.05), arc(y1, 0, 0.03), (k) => (band && (k === 3 || k === 4) ? white : body), false);
    T.loft(arc(y0, 0), arc(y1, -0.05, 0.03), () => dark, false);
    T.loft(arc(y1, 0, 0.03), arc(y1, -0.05, 0.12), () => body, false);
  }
}
/** nose: skid plate sweeping up in front, and a hoop over it */
function skidPlate({ T, W, hl, zs, alloy, tube }: Kit, half: number) {
  T.quad(W(hl - 0.5, -half, zs - 0.1), W(hl - 0.5, half, zs - 0.1), W(hl + 0.22, half * 0.84, zs + 0.24), W(hl + 0.22, -half * 0.84, zs + 0.24), alloy);
  T.rod(W(hl + 0.2, -half, zs + 0.22), W(hl + 0.2, half, zs + 0.22), 0.08, tube);
  for (const y of [-half, half]) T.rod(W(hl + 0.2, y, zs + 0.22), W(hl - 0.1, y, zs + 0.42), 0.08, tube);
}
/** a row of lamps over the windscreen: they smash where the roof has gone in */
function lightBar({ T, W, m, c, zr, black, wreck }: Kit, lamps: number, at = m.cabinFront - m.rakeFront - 0.05) {
  const sq = c.damage.squash, half = lamps * 0.1;
  T.rod(W(at, -half - 0.02, zr + 0.1), W(at, half + 0.02, zr + 0.1), 0.06, black);
  for (let k = 0; k < lamps; k++) { const y = 0.1 - half + k * 0.2; if (sq && sq.cabinAt(at, y) < 0.94) continue; lamp({ T, W, black, wreck }, at, y, zr + 0.115, 0.085); }
}
/** one lamp facing forwards */
function lamp({ T, W, black, wreck }: Pick<Kit, 'T' | 'W' | 'black' | 'wreck'>, x: number, y: number, z: number, r: number) {
  T.box(W, x - 0.04, x + 0.09, y - r, y + r, z - r, z + r, wreck ? black : pack([255, 240, 170]), wreck ? undefined : GLOW);
}
/** a flag on a long whip, so they can see each other over the crests */
function whip({ T, W, zt, tube, wreck, c }: Kit, x: number, y: number, tall: number) {
  T.rod(W(x, y, zt), W(x - 0.18, y, zt + tall), 0.025, tube);
  if (!wreck) T.tri(W(x - 0.18, y, zt + tall), W(x - 0.16, y, zt + tall - 0.24), W(x - 0.56, y + 0.05, zt + tall - 0.14), pack(mix(rgb(c.color), [255, 120, 20], 0.7)));
}
/** is there a door on that side to paint anything on? */
const door = (c: Car, side: number) => c.damage.attached(side < 0 ? 'doorL' : 'doorR');
/** a slash of colour down each side, from the waist to the sill */
function slash({ T, W, c, hw, zs, zt }: Kit, x: number, wide: number, lean: number, col: number, out = 0.015) {
  for (const s of [-1, 1]) if (door(c, s)) T.quad(W(x, s * (hw + out), zt - 0.12), W(x - wide, s * (hw + out), zt - 0.12), W(x - wide - lean, s * (hw + out), zs + 0.12), W(x - lean, s * (hw + out), zs + 0.12), col);
}
/** an engine hung out of the back of something that has no frame of tubes to hang it in */
function tailEngine({ T, W, c, hl, zs, zt, wreck }: Kit) {
  const d = c.damage, hot = (q: RGB, h: number): RGB => (d.fire > 0 ? [200, 96, 30] : mix([46, 34, 28], q, Math.max(0, Math.min(1, wreck ? h * 0.5 : h))));
  const block = pack(hot([150, 150, 154], d.engine)), tin = pack(hot([52, 54, 60], d.engine)), pipe = pack(hot([206, 208, 214], d.engine)), x = -hl + 0.28;
  T.box(W, x - 0.3, x + 0.3, -0.42, 0.42, zs + 0.02, zs + 0.24, block);
  T.box(W, x - 0.2, x + 0.26, -0.3, 0.3, zs + 0.24, zs + 0.38, tin);
  drum(T, W(x - 0.08, 0, zs + 0.46), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.17, 0.07, tin, tin, pipe, 10);
  // everything goes into one long pipe that kicks up at the end
  for (const s of [-1, 1]) T.rod(W(x, s * 0.42, zs + 0.1), W(x - 0.42, s * 0.12, zs + 0.06), 0.07, pipe);
  T.rod(W(x - 0.42, 0, zs + 0.06), W(x - 0.62, 0, zt + 0.12), 0.12, pipe);
}

/** what makes a pickup a trophy truck: high wide wings standing clear of the wheels, skid plate, light bar, and a cage at the back full of spare tyres */
function trophyTrim(k: Kit) {
  const { T, c, m, W, wreck, hl, hw, zs, zt, zr, R, white, tube, alloy, black } = k;
  arches(k, 0.36, [0.62, 0.72]);
  skidPlate(k, 0.5);
  lightBar(k, 6);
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
  for (const n of [0, 1]) drum(T, W(-1.62 - n * 0.12, 0, zt + 0.02 + n * 0.26), [1, 0, 0.12], [0, 1, 0], [-0.12, 0, 1], R * 0.94, 0.13, black, pack([38, 38, 40]), alloy, 14);
  // mud flaps of colour: a slash down each door
  for (const s of [-1, 1]) for (const [d, col] of [[0, white], [0.3, pack(wreck ? [50, 46, 42] : [30, 30, 34])]] as const)
    T.quad(W(0.55 - d, s * (hw + 0.015), zt - 0.12), W(0.35 - d, s * (hw + 0.015), zt - 0.12), W(-0.05 - d, s * (hw + 0.015), zs + 0.12), W(0.15 - d, s * (hw + 0.015), zs + 0.12), col);
}
/** a seat in some scaffolding: nerf bars, a stub of nose, lamps on the hoop */
function buggyTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, black, body, c } = k, cf = m.cabinFront, cr = m.cabinRear;
  skidPlate(k, 0.34);
  // side rails out past the seat, and knee-high panels inside them
  for (const s of [-1, 1]) {
    T.rod(W(cf + 0.1, s * (hw - 0.1), zs + 0.1), W(cf - 0.25, s * (hw + 0.14), zs + 0.12), 0.06, tube); T.rod(W(cf - 0.25, s * (hw + 0.14), zs + 0.12), W(cr + 0.05, s * (hw + 0.14), zs + 0.12), 0.06, tube);
    T.rod(W(cr + 0.05, s * (hw + 0.14), zs + 0.12), W(cr - 0.25, s * (hw - 0.14), zs + 0.16), 0.06, tube);
    T.quad(W(cf - 0.02, s * (hw - 0.09), zs + 0.02), W(cr + 0.12, s * (hw - 0.09), zs + 0.02), W(cr + 0.12, s * (hw - 0.09), zt - 0.06), W(cf - 0.02, s * (hw - 0.09), zt - 0.14), body);
    // tail: down from the hoop, round behind the engine
    T.rod(W(cr + 0.1, s * (hw - 0.24), zr - 0.12), W(-hl + 0.1, s * (hw - 0.3), zt + 0.08), 0.06, tube); T.rod(W(-hl + 0.1, s * (hw - 0.3), zt + 0.08), W(-hl - 0.02, s * (hw - 0.3), zs + 0.1), 0.06, tube);
  }
  T.rod(W(-hl + 0.1, 0.3 - hw, zt + 0.08), W(-hl + 0.1, hw - 0.3, zt + 0.08), 0.06, tube); T.rod(W(-hl - 0.02, 0.3 - hw, zs + 0.1), W(-hl - 0.02, hw - 0.3, zs + 0.1), 0.06, tube);
  // a number board on top in place of a roof
  T.quad(W(cr + 0.5, -0.3, zr + 0.02), W(cr + 0.5, 0.3, zr + 0.02), W(cr + 0.14, 0.3, zr + 0.05), W(cr + 0.14, -0.3, zr + 0.05), body);
  if (c.damage.chassis > 0.35) for (const y of [-0.17, 0.17]) lamp(k, cf - m.rakeFront - 0.02, y, zr + 0.07, 0.08);
  T.box(W, hl - 0.06, hl + 0.02, -0.2, 0.2, zs + 0.16, zs + 0.28, black);
  whip(k, cr, hw - 0.2, 1.75);
}
/** long nose, wheels out in the open at the front, half a bed with the engine standing in it, and a wing */
function truggyTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, alloy, black, white, body, R } = k, cr = m.cabinRear;
  skidPlate(k, 0.42);
  arches(k, 0.3, [0.5, 0.6], { band: false, from: 0.3, to: 0.95, only: [0] });
  lightBar(k, 4);
  for (const s of [-1, 1]) {
    T.rod(W(cr - 0.02, s * 0.52, zr - 0.05), W(-hl + 0.12, s * 0.5, zt + 0.16), 0.075, tube); T.rod(W(-hl + 0.12, s * 0.5, zt + 0.16), W(-hl + 0.04, s * 0.42, zs + 0.12), 0.075, tube);
    // scoops feeding the engine
    T.quad(W(cr + 0.35, s * (hw + 0.02), zs + 0.1), W(cr + 0.35, s * (hw + 0.02), zt - 0.06), W(cr - 0.35, s * (hw + 0.13), zt + 0.04), W(cr - 0.35, s * (hw + 0.13), zs + 0.16), body);
    T.quad(W(cr - 0.35, s * (hw + 0.13), zt + 0.04), W(cr - 0.35, s * (hw + 0.13), zs + 0.16), W(cr - 0.35, s * (hw - 0.12), zs + 0.16), W(cr - 0.35, s * (hw - 0.12), zt + 0.04), black);
    T.rod(W(-hl + 0.2, s * 0.44, zt + 0.14), W(-hl + 0.02, s * 0.5, zr + 0.06), 0.05, tube);
  }
  T.rod(W(-hl + 0.12, -0.5, zt + 0.16), W(-hl + 0.12, 0.5, zt + 0.16), 0.075, tube);
  T.box(W, -hl - 0.18, -hl + 0.2, -0.78, 0.78, zr + 0.06, zr + 0.1, white);
  for (const s of [-1, 1]) T.box(W, -hl - 0.22, -hl + 0.24, s * 0.79 - 0.02, s * 0.79 + 0.02, zr - 0.06, zr + 0.2, body);
  drum(T, W(cr - 0.36, 0, zt + 0.34), [0, 1, 0], [0.3, 0, 1], [1, 0, -0.3], R * 0.92, 0.12, black, pack([38, 38, 40]), alloy, 14);
  slash(k, 0.7, 0.14, 0.3, white); slash(k, 0.42, 0.06, 0.3, white);
}
/** round wings cut short, lamps on the bonnet, engine out in the open behind and a cage round it */
function bugTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, tube, white, black, wreck, c } = k, front = c.wheelBase(0).x;
  arches(k, 0.17, [0.42, 0.5], { band: false, from: 0.16, to: 0.86, out: 0.14 });
  if (c.damage.attached('bumperF')) { T.rod(W(hl + 0.16, -0.42, zs + 0.06), W(hl + 0.16, 0.42, zs + 0.06), 0.06, tube); T.rod(W(hl + 0.13, -0.3, zs + 0.34), W(hl + 0.13, 0.3, zs + 0.34), 0.06, tube); for (const y of [-0.3, 0.3]) { T.rod(W(hl + 0.16, y, zs + 0.06), W(hl + 0.13, y, zs + 0.34), 0.06, tube); T.rod(W(hl + 0.13, y, zs + 0.34), W(hl - 0.3, y, zt - 0.2), 0.06, tube); } }
  // two big round eyes standing up on the nose
  if (c.damage.attached('bonnet')) for (const s of [-1, 1]) { const x = front + 0.42, y = s * 0.36, z = zt - 0.04; drum(T, W(x, y, z), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.15, 0.07, black, wreck ? black : pack([255, 244, 196]), wreck ? black : pack([255, 250, 224]), 12); T.rod(W(x, y, z - 0.12), W(x - 0.05, y, z - 0.3), 0.05, black); }
  tailEngine(k);
  const x = -hl - 0.12;
  for (const s of [-1, 1]) { T.rod(W(-hl + 0.42, s * 0.56, zt - 0.14), W(x, s * 0.5, zt - 0.04), 0.06, tube); T.rod(W(x, s * 0.5, zt - 0.04), W(x, s * 0.5, zs - 0.02), 0.06, tube); T.rod(W(x, s * 0.5, zs - 0.02), W(-hl + 0.4, s * 0.52, zs + 0.02), 0.06, tube); }
  for (const z of [zt - 0.04, zs - 0.02]) T.rod(W(x, -0.5, z), W(x, 0.5, z), 0.06, tube);
  // a stripe along the sill
  for (const s of [-1, 1]) if (door(c, s)) T.quad(W(m.cabinFront, s * (hw + 0.012), zs + 0.1), W(m.cabinRear + 0.2, s * (hw + 0.012), zs + 0.1), W(m.cabinRear + 0.2, s * (hw + 0.012), zs + 0.17), W(m.cabinFront, s * (hw + 0.012), zs + 0.17), white);
}
/** a bathtub: fat round wings that are part of it, a scrap of windscreen, pipes up the back */
function beachTrim(k: Kit) {
  const { T, W, m, hl, zs, zt, zr, alloy, white, black, wreck, c } = k, cf = m.cabinFront;
  arches(k, 0.12, [0.34, 0.42], { band: false, from: 0.05, to: 0.95, out: 0.22 });
  // windscreen: a frame with nothing in it
  const x = cf - 0.02, top = zt + 0.42;
  for (const s of [-1, 1]) T.rod(W(x, s * 0.52, zt - 0.04), W(x - 0.2, s * 0.48, top), 0.05, alloy);
  T.rod(W(x - 0.2, -0.48, top), W(x - 0.2, 0.48, top), 0.05, alloy);
  if (c.damage.attached('bonnet')) for (const s of [-1, 1]) { drum(T, W(hl - 0.34, s * 0.44, zt + 0.03), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.13, 0.08, alloy, wreck ? black : pack([255, 244, 196]), wreck ? black : pack([255, 250, 224]), 12); }
  // flower on the nose
  if (!wreck && c.damage.attached('bonnet')) for (let q = 0; q < 6; q++) { const a = q * 1.047, px = cf + 0.4 + Math.cos(a) * 0.12, py = Math.sin(a) * 0.12, z = (X: number) => zt + 0.03 - Math.max(0, X - hl * 0.4) * 0.1; const P = (t: number, r: number) => { const X = px + Math.cos(a + t) * r; return W(X, py + Math.sin(a + t) * r, z(X)); }; T.quad(P(0, 0.08), P(1.57, 0.06), P(3.14, 0.08), P(4.71, 0.06), white); }
  for (const s of [-1, 1]) T.rod(W(-hl + 0.1, s * 0.2, zs + 0.2), W(-hl - 0.16, s * 0.24, zt + 0.32), 0.09, alloy);
  // surfboard on the hoop
  const deck = Array.from({ length: 16 }, (_, q) => { const a = (q / 16) * Math.PI * 2; return [-0.2 + Math.cos(a) * 1.05, 0.22 * Math.sin(a) * (1 - 0.25 * Math.cos(a)), zr + 0.07] as const; });
  T.loft(deck.map(([a, b, q]) => W(a, b, q)), deck.map(([a, b, q]) => W(a, b, q + 0.05)), () => black); T.fan(deck.map(([a, b, q]) => W(a, b, q + 0.05)), wreck ? black : white);
  T.box(W, -1.1, 0.75, -0.03, 0.03, zr + 0.12, zr + 0.13, pack(mix(k.paint, [0, 0, 0], 0.1)));
}
/** a short pickup: flat wings, a hoop over the bed, chequers down the side and a wing across the tail */
function stadiumTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, white, black, alloy } = k, cr = m.cabinRear;
  arches(k, 0.2, [0.48, 0.54], { band: false, out: 0.19 });
  skidPlate(k, 0.44);
  for (const s of [-1, 1]) { T.rod(W(cr - 0.08, s * 0.6, zt - 0.1), W(cr - 0.08, s * 0.54, zr + 0.02), 0.08, tube); T.rod(W(cr - 0.08, s * 0.54, zr + 0.02), W(-hl + 0.3, s * 0.6, zt - 0.02), 0.07, tube); }
  T.rod(W(cr - 0.08, -0.54, zr + 0.02), W(cr - 0.08, 0.54, zr + 0.02), 0.08, tube);
  T.box(W, -hl - 0.04, -hl + 0.24, -hw + 0.02, hw - 0.02, zt + 0.16, zt + 0.2, white);
  for (const s of [-1, 1]) T.rod(W(-hl + 0.12, s * (hw - 0.2), zt - 0.06), W(-hl + 0.1, s * (hw - 0.2), zt + 0.18), 0.05, black);
  // three rows of squares, running out towards the tail
  for (const s of [-1, 1]) if (door(k.c, s)) for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
    if ((i + j) % 2 || i < j * 2) continue;
    const x = 0.55 - i * 0.13, z = zs + 0.12 + (2 - j) * 0.1, y = s * (hw + 0.014);
    T.quad(W(x, y, z), W(x - 0.13, y, z), W(x - 0.13, y, z + 0.1), W(x, y, z + 0.1), i % 2 ? white : black);
  }
  T.rod(W(hl - 0.5, 0.5, zs - 0.02), W(cr, hw + 0.05, zs + 0.02), 0.1, alloy); T.rod(W(hl - 0.5, -0.5, zs - 0.02), W(cr, -hw - 0.05, zs + 0.02), 0.1, alloy);
}

const TRIMS: Partial<Record<CarClass, (k: Kit) => void>> = { trophy: trophyTrim, buggy: buggyTrim, truggy: truggyTrim, bug: bugTrim, beach: beachTrim, stadium: stadiumTrim };

/** whatever is bolted on over the plain body of this kind of vehicle. False if there is nothing here for it */
export function buildTrim(T: Tris, c: Car, V: Put, zr: number) {
  const m = c.model, wreck = c.wrecked, trim = TRIMS[m.cls];
  if (!trim) return false;
  const paint = mix(rgb(c.color), [30, 26, 24], wreck ? 0.65 : 0);
  trim({
    T, c, m, W: bolted(c, V), wreck, hl: m.length / 2, hw: m.width / 2, zs: m.rideHeight, zt: m.rideHeight + m.bodyHeight, zr, R: m.wheelRadius, paint,
    body: pack(paint), dark: pack(mix(paint, [0, 0, 0], 0.45)), white: pack(wreck ? [80, 76, 72] : [246, 240, 226]),
    tube: pack(wreck ? [40, 38, 36] : [228, 226, 220]), alloy: pack(wreck ? [60, 58, 56] : [186, 188, 194]), black: pack([24, 24, 26]),
  });
  return true;
}
