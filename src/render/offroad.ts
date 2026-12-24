import type { Car } from '../sim/car';
import { CarModel, pairAt } from '../sim/data';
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

/** what they all have: the wings, the skid plate and the lamps */
function trophyShell(k: Kit, lamps: number) { arches(k, 0.36, [0.62, 0.72]); skidPlate(k, 0.5); lightBar(k, lamps); }
/** what makes a pickup a trophy truck: high wide wings standing clear of the wheels, skid plate, light bar, and a cage at the back full of spare tyres */
function trophyTrim(k: Kit) {
  const { T, c, m, W, wreck, hl, hw, zs, zt, zr, R, white, tube, alloy, black } = k;
  trophyShell(k, 6);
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

/** a band of colour along the side, from the nose to the tail, over whatever panels are still there */
function band({ T, W, c, m, hl, hw, zs }: Kit, low: number, high: number, col: number) {
  const { cabinFront: cf, cabinRear: cr } = m;
  for (const s of [-1, 1]) for (const [a, b, on] of [[hl - 0.3, cf, c.damage.attached(s < 0 ? 'wingL' : 'wingR')], [cf, cr, door(c, s)], [cr, -hl + 0.2, c.damage.attached('boot')]] as const)
    if (on && a > b) T.quad(W(a, s * (hw + 0.015), zs + low), W(b, s * (hw + 0.015), zs + low), W(b, s * (hw + 0.015), zs + high), W(a, s * (hw + 0.015), zs + high), col);
}
/** the small monster: a hatchback with a tail wing and go-faster stripes */
function noraTrim(k: Kit) {
  const { T, W, m, zr, zt, white, black, body, c } = k, cr = m.cabinRear;
  if (c.damage.attached('roof')) {
    lightBar(k, 5);
    T.box(W, cr - 0.16, cr + 0.3, -0.68, 0.68, zr + 0.16, zr + 0.2, white);
    for (const s of [-1, 1]) { T.box(W, cr - 0.2, cr + 0.34, s * 0.69 - 0.02, s * 0.69 + 0.02, zr + 0.06, zr + 0.3, body); T.rod(W(cr + 0.24, s * 0.4, zr - 0.02), W(cr + 0.1, s * 0.4, zr + 0.17), 0.05, black); }
  }
  slash(k, 0.62, 0.2, 0.32, white); slash(k, 0.34, 0.1, 0.32, white); slash(k, 0.16, 0.05, 0.32, white);
  if (c.damage.attached('boot')) for (const y of [-0.3, 0.3]) T.rod(W(-k.hl + 0.1, y, zt - 0.42), W(-k.hl - 0.16, y, zt - 0.4), 0.13, k.alloy);
}
/** the big one: a burger van, with the hatch open and the sign on the roof */
function barryTrim(k: Kit) {
  const { T, W, c, hw, hl, zs, zt, zr, white, black, alloy, wreck, paint } = k, d = c.damage;
  const dull = (q: RGB) => pack(mix(q, [40, 36, 32], wreck ? 0.65 : 0));
  if (d.attached('roof')) {
    lightBar(k, 6);
    // bun, lettuce, burger, cheese, bun
    const up: [number, number, number] = [0, 0, 1], X: [number, number, number] = [1, 0, 0], Y: [number, number, number] = [0, 1, 0], x = -1.35;
    const layer = (z: number, r: number, thick: number, q: RGB) => drum(T, W(x, 0, zr + z), X, Y, up, r, thick, dull(mix(q, [0, 0, 0], 0.12)), dull(q), dull(q), 14);
    layer(0.12, 0.74, 0.1, [206, 142, 66]); layer(0.25, 0.8, 0.035, [104, 176, 62]); layer(0.35, 0.76, 0.075, [92, 54, 34]); layer(0.45, 0.78, 0.025, [250, 196, 50]);
    layer(0.57, 0.76, 0.1, [214, 150, 72]); layer(0.74, 0.64, 0.08, [214, 150, 72]); layer(0.87, 0.42, 0.06, [220, 158, 80]);
    for (let q = 0; q < 9; q++) { const a = q * 2.4, r = 0.12 + (q % 3) * 0.12; T.box(W, x + Math.cos(a) * r - 0.03, x + Math.cos(a) * r + 0.03, Math.sin(a) * r - 0.02, Math.sin(a) * r + 0.02, zr + 0.92, zr + 0.945, white); }
  }
  // chequers along the bottom
  for (let i = 0; i < 26; i++) for (const j of [0, 1]) if ((i + j) % 2 === 0) for (const s of [-1, 1]) {
    const x = hl - 0.45 - i * 0.17; if (!(x > k.m.cabinFront ? d.attached(s < 0 ? 'wingL' : 'wingR') : x > d.cab.door ? door(c, s) : d.attached('boot'))) continue;
    T.quad(W(x, s * (hw + 0.016), zs + 0.14 + j * 0.12), W(x - 0.17, s * (hw + 0.016), zs + 0.14 + j * 0.12), W(x - 0.17, s * (hw + 0.016), zs + 0.26 + j * 0.12), W(x, s * (hw + 0.016), zs + 0.26 + j * 0.12), white);
  }
  // hatch down one side: counter, dark opening, striped awning propped over it
  if (!d.attached('roof') || !d.attached('boot')) return;
  const s = 1, x0 = 0.35, x1 = -1.75, y = s * (hw - 0.04), z0 = zt + 0.12, z1 = zr - 0.2;
  T.quad(W(x0, y, z0), W(x1, y, z0), W(x1, y - 0.05, z1), W(x0, y - 0.05, z1), black);
  T.box(W, x1 - 0.05, x0 + 0.05, y - 0.02, y + 0.26, z0 - 0.05, z0, alloy);
  for (let i = 0; i < 7; i++) { const a = x0 - ((x0 - x1) * i) / 7, b = x0 - ((x0 - x1) * (i + 1)) / 7, col = i % 2 ? white : pack(paint); T.quad(W(a, y - 0.04, z1 + 0.05), W(b, y - 0.04, z1 + 0.05), W(b, y + 0.55, z1 - 0.12), W(a, y + 0.55, z1 - 0.12), col); T.quad(W(a, y + 0.55, z1 - 0.12), W(b, y + 0.55, z1 - 0.12), W(b, y + 0.55, z1 - 0.22), W(a, y + 0.55, z1 - 0.22), col); }
  for (const x of [x0 - 0.05, x1 + 0.05]) T.rod(W(x, y, z0 + 0.06), W(x, y + 0.5, z1 - 0.13), 0.035, alloy);
}
/** the old one: planks round the bed, a peak over the windscreen and one tall chimney */
function grandadTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zt, zr, white, black, alloy, wreck, body } = k, cr = m.cabinRear, cf = m.cabinFront, d = c.damage;
  band(k, 0.1, 0.24, white);
  if (d.attached('roof')) T.quad(W(cf - m.rakeFront - 0.02, -0.66, zr - 0.05), W(cf - m.rakeFront - 0.02, 0.66, zr - 0.05), W(cf - m.rakeFront + 0.32, 0.6, zr - 0.13), W(cf - m.rakeFront + 0.32, -0.6, zr - 0.13), body);
  T.rod(W(cr - 0.18, 0.56, zt - 0.1), W(cr - 0.18, 0.56, zr + 0.42), 0.15, alloy); T.rod(W(cr - 0.18, 0.56, zr + 0.42), W(cr - 0.34, 0.56, zr + 0.56), 0.15, black);
  if (d.attached('bonnet')) for (const s of [-1, 1]) drum(T, W(hl - 0.2, s * 0.62, zt - 0.02), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.17, 0.12, alloy, wreck ? black : pack([255, 244, 196]), wreck ? black : pack([255, 250, 224]), 12);
  // an upright grille, all bars
  if (d.attached('bonnet')) { T.box(W, hl - 0.05, hl + 0.03, -0.42, 0.42, k.zs + 0.1, zt - 0.14, black); for (let q = 0; q < 8; q++) { const y = -0.385 + q * 0.11; T.rod(W(hl + 0.04, y, k.zs + 0.1), W(hl + 0.04, y, zt - 0.14), 0.045, alloy); } }
  if (!d.attached('boot')) return;
  const wood = pack(wreck ? [50, 44, 38] : [158, 112, 66]), grain = pack(wreck ? [44, 38, 34] : [132, 90, 52]), xa = cr - 0.42, xb = -hl + 0.16;
  for (const s of [-1, 1]) {
    for (let q = 0; q < 5; q++) { const x = xa + ((xb - xa) * q) / 4; T.box(W, x - 0.04, x + 0.04, s * (hw - 0.14) - 0.03, s * (hw - 0.14) + 0.03, zt - 0.05, zt + 0.52, grain); }
    for (const z of [0.08, 0.24, 0.4]) T.box(W, xb - 0.04, xa + 0.04, s * (hw - 0.1) - 0.02, s * (hw - 0.1) + 0.02, zt + z, zt + z + 0.1, wood);
  }
  for (const z of [0.08, 0.24, 0.4]) T.box(W, xb - 0.03, xb + 0.01, -hw + 0.1, hw - 0.1, zt + z, zt + z + 0.1, wood);
}
/** cab over the front wheels, a box of spares behind it with a number on, and wheels strapped to the back */
function raidTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, zr, R, white, black, alloy, dark, tube, wreck, paint } = k, cr = m.cabinRear, d = c.damage;
  skidPlate(k, 0.86);
  arches(k, 0.12, [0.42, 0.4], { band: false, from: 0.04, to: 0.96, out: 0.26 });
  if (d.attached('roof')) { lightBar(k, 8); T.box(W, cr + 0.2, m.cabinFront - 0.6, -0.8, 0.8, zr + 0.03, zr + 0.12, dark); }
  // air intake up the back corner of the cab
  T.rod(W(cr - 0.1, -hw + 0.18, zt - 0.1), W(cr - 0.1, -hw + 0.18, zr + 0.3), 0.18, black); T.rod(W(cr - 0.1, -hw + 0.18, zr + 0.3), W(cr + 0.12, -hw + 0.18, zr + 0.36), 0.2, black);
  band(k, 0.16, 0.26, white); band(k, 0.32, 0.36, white);
  if (!d.attached('boot')) return;
  const xa = cr - 0.32, xb = -hl + 0.12, y = hw - 0.05, top = zr + 0.06, cloth = pack(mix(paint, wreck ? [40, 36, 32] : [236, 226, 204], 0.82)), fold = pack(mix(paint, wreck ? [34, 30, 28] : [206, 194, 170], 0.82));
  T.box(W, xb, xa, -y, y, zt - 0.04, top - 0.12, cloth);
  T.quad(W(xa, -y, top - 0.12), W(xa, -y + 0.16, top), W(xb, -y + 0.16, top), W(xb, -y, top - 0.12), fold); T.quad(W(xa, y, top - 0.12), W(xa, y - 0.16, top), W(xb, y - 0.16, top), W(xb, y, top - 0.12), fold);
  T.quad(W(xa, -y + 0.16, top), W(xa, y - 0.16, top), W(xb, y - 0.16, top), W(xb, -y + 0.16, top), cloth);
  for (const x of [xa, xb]) T.quad(W(x, -y, top - 0.12), W(x, -y + 0.16, top), W(x, y - 0.16, top), W(x, y, top - 0.12), fold);
  // hoops showing through the cloth, and a square of colour with a stripe for a number to go on
  for (let q = 1; q < 5; q++) { const x = xa + ((xb - xa) * q) / 5; for (const s of [-1, 1]) T.quad(W(x + 0.03, s * (y + 0.01), zt), W(x - 0.03, s * (y + 0.01), zt), W(x - 0.03, s * (y + 0.01), top - 0.13), W(x + 0.03, s * (y + 0.01), top - 0.13), fold); }
  for (const s of [-1, 1]) { const z = zt + 0.12, h = top - 0.24; T.quad(W(-0.35, s * (y + 0.02), z), W(-1.55, s * (y + 0.02), z), W(-1.75, s * (y + 0.02), h), W(-0.55, s * (y + 0.02), h), k.body); T.quad(W(-1.72, s * (y + 0.02), z), W(-1.86, s * (y + 0.02), z), W(-2.06, s * (y + 0.02), h), W(-1.92, s * (y + 0.02), h), k.body); }
  for (const s of [-1, 1]) drum(T, W(xb - 0.16, s * 0.56, zt + 0.42), [0, 1, 0], [0, 0, 1], [1, 0, 0], Math.min(R * 0.86, 0.54), 0.14, black, pack([38, 38, 40]), alloy, 14);
  T.rod(W(xb - 0.1, -y + 0.1, zs + 0.1), W(xb - 0.1, y - 0.1, zs + 0.1), 0.08, tube);
}
/** a ladder on the roof, for whoever it belongs to */
function trikeTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zr, zt, alloy, white, black } = k;
  if (c.damage.attached('roof')) { for (const y of [-0.17, 0.17]) T.rod(W(m.cabinFront - 0.15, y + 0.12, zr + 0.13), W(-hl - 0.2, y + 0.12, zr + 0.13), 0.05, alloy); for (let q = 0; q < 8; q++) { const x = m.cabinFront - 0.3 - q * 0.29; T.rod(W(x, -0.05, zr + 0.13), W(x, 0.29, zr + 0.13), 0.035, alloy); } for (const x of [0, -1.2]) T.rod(W(x, -0.4, zr + 0.06), W(x, 0.4, zr + 0.06), 0.05, black); }
  band(k, 0.12, 0.17, white);
  // a sign on each side of the van part
  if (c.damage.attached('roof')) for (const s of [-1, 1]) { const y = s * (hw - 0.085); T.quad(W(-0.45, y, zt + 0.12), W(-1.25, y, zt + 0.12), W(-1.25, y - s * 0.03, zt + 0.42), W(-0.45, y - s * 0.03, zt + 0.42), white); }
}
/** the engine stands up out of where a bonnet would be, with a pipe for each cylinder, and there are flames on the doors */
function hotrodTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, alloy, black, wreck } = k, cf = m.cabinFront, d = c.damage;
  const hot = (q: RGB) => pack(d.fire > 0 ? [200, 96, 30] : mix([46, 34, 28], q, Math.max(0.1, Math.min(1, wreck ? 0.3 : d.engine)))), chrome = hot([222, 224, 230]), iron = hot([120, 122, 128]), x = cf + 0.78;
  T.box(W, x - 0.42, x + 0.4, -0.24, 0.24, zs + 0.1, zt + 0.02, iron);
  for (const s of [-1, 1]) { T.box(W, x - 0.4, x + 0.38, s * 0.27 - 0.1, s * 0.27 + 0.1, zt - 0.08, zt + 0.06, chrome); for (let q = 0; q < 4; q++) { const px = x + 0.28 - q * 0.19; T.rod(W(px, s * 0.34, zt - 0.08), W(px - 0.08, s * (hw + 0.08), zt - 0.2), 0.075, chrome); T.rod(W(px - 0.08, s * (hw + 0.08), zt - 0.2), W(px - 0.34, s * (hw + 0.16), zt + 0.12), 0.075, chrome); } }
  // blower, and a scoop with three holes in it
  T.box(W, x - 0.32, x + 0.3, -0.16, 0.16, zt + 0.02, zt + 0.26, chrome); T.box(W, x - 0.26, x + 0.22, -0.2, 0.2, zt + 0.26, zt + 0.42, hot([200, 40, 32]));
  for (const y of [-0.12, 0, 0.12]) T.box(W, x + 0.2, x + 0.235, y - 0.045, y + 0.045, zt + 0.29, zt + 0.39, black);
  drum(T, W(x + 0.44, 0, zt - 0.02), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.17, 0.03, black, chrome, black, 10);
  // a tall radiator with nothing behind it, and lamps out on a bar
  T.box(W, hl - 0.1, hl + 0.02, -0.38, 0.38, zs + 0.02, zt + 0.06, chrome); T.box(W, hl, hl + 0.03, -0.31, 0.31, zs + 0.08, zt - 0.02, black);
  T.rod(W(hl - 0.1, -0.52, zt - 0.1), W(hl - 0.1, 0.52, zt - 0.1), 0.05, alloy);
  for (const s of [-1, 1]) drum(T, W(hl - 0.04, s * 0.52, zt - 0.02), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.13, 0.09, alloy, wreck ? black : pack([255, 244, 196]), wreck ? black : pack([255, 250, 224]), 12);
  // flames, licking back from the front of the door
  if (!wreck) for (const s of [-1, 1]) if (door(c, s)) for (const [z, long, col] of [[0.08, 0.7, 0], [0.2, 0.95, 0], [0.32, 0.6, 0], [0.1, 0.42, 1], [0.21, 0.6, 1], [0.33, 0.34, 1]] as const) {
    const y = s * (hw + 0.014 + col * 0.006); T.tri(W(cf - 0.02, y, zs + z - 0.03 + col * 0.02), W(cf - 0.02, y, zs + z + 0.13 - col * 0.02), W(cf - 0.02 - long, y, zs + z + 0.1), col ? pack([255, 214, 60]) : pack([255, 128, 24]));
  }
  for (const s of [-1, 1]) T.box(W, -hl - 0.03, -hl + 0.03, s * 0.36 - 0.06, s * 0.36 + 0.06, zt - 0.34, zt - 0.22, wreck ? black : pack([220, 30, 26]));
}

/** the small one: a pointed nose, a panel each side of the seat and a flat roof on stalks with a fin down the back of it */
function midgeTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, black, body, white, c } = k, cf = m.cabinFront, cr = m.cabinRear;
  skidPlate(k, 0.24);
  arches(k, 0.1, [0.38, 0.46], { band: false, from: 0.2, to: 0.8, out: 0.13 });
  for (const s of [-1, 1]) {
    // pods down the sides, cut off square in front of the back wheels
    T.box(W, cr + 0.1, cf - 0.1, s * (hw + 0.06) - 0.14, s * (hw + 0.06) + 0.14, zs - 0.02, zs + 0.26, body);
    T.quad(W(cf - 0.12, s * (hw + 0.21), zs + 0.06), W(cr + 0.12, s * (hw + 0.21), zs + 0.06), W(cr + 0.12, s * (hw + 0.21), zs + 0.14), W(cf - 0.12, s * (hw + 0.21), zs + 0.14), white);
    T.rod(W(cr + 0.05, s * (hw - 0.22), zr - 0.08), W(-hl + 0.05, s * 0.3, zs + 0.18), 0.06, tube);
  }
  T.rod(W(-hl + 0.05, -0.3, zs + 0.18), W(-hl + 0.05, 0.3, zs + 0.18), 0.06, tube);
  T.quad(W(cf - 0.28, -0.36, zr + 0.07), W(cf - 0.28, 0.36, zr + 0.07), W(cr - 0.22, 0.42, zr + 0.13), W(cr - 0.22, -0.42, zr + 0.13), body);
  T.quad(W(cf - 0.5, -0.12, zr + 0.095), W(cf - 0.5, 0.12, zr + 0.095), W(cr - 0.2, 0.12, zr + 0.145), W(cr - 0.2, -0.12, zr + 0.145), white);
  T.box(W, cr - 0.42, cr + 0.16, -0.02, 0.02, zr + 0.12, zr + 0.38, body);
  for (const y of [-0.15, 0.15]) lamp(k, hl - 0.18, y, zt - 0.1, 0.07);
  if (c.damage.engine > 0) T.box(W, -hl + 0.02, -hl + 0.08, -0.16, 0.16, zs + 0.24, zs + 0.34, black);
}
/** a bug with a longer back: a rack on the roof, a board down each side, and two pipes curling in behind like pincers */
function earwigTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, white, black, alloy, wreck, c } = k, front = c.wheelBase(0).x, cf = m.cabinFront, cr = m.cabinRear;
  arches(k, 0.15, [0.4, 0.46], { band: false, from: 0.12, to: 0.9, out: 0.15 });
  if (c.damage.attached('bumperF')) for (const z of [zs + 0.05, zs + 0.24]) T.rod(W(hl + 0.13, -0.5, z), W(hl + 0.13, 0.5, z), 0.07, tube);
  if (c.damage.attached('bonnet')) for (const s of [-1, 1]) { const x = front + 0.46, y = s * 0.4, z = zt - 0.06; drum(T, W(x, y, z), [0, 1, 0], [0, 0, 1], [1, 0, 0], 0.13, 0.07, black, wreck ? black : pack([255, 244, 196]), wreck ? black : pack([255, 250, 224]), 12); }
  tailEngine(k);
  for (const s of [-1, 1]) {
    const p = [[-hl + 0.3, 0.5, zs + 0.12], [-hl - 0.1, 0.62, zs + 0.2], [-hl - 0.42, 0.5, zs + 0.34], [-hl - 0.6, 0.2, zs + 0.46]];
    for (let q = 0; q < 3; q++) T.rod(W(p[q][0], s * p[q][1], p[q][2]), W(p[q + 1][0], s * p[q + 1][1], p[q + 1][2]), 0.13 - q * 0.025, alloy);
    T.box(W, cr + 0.3, cf + 0.05, s * (hw + 0.09) - 0.1, s * (hw + 0.09) + 0.1, zs - 0.03, zs + 0.03, black);
  }
  if (c.damage.attached('roof')) {
    for (const s of [-1, 1]) T.rod(W(cf - 0.45, s * 0.46, zr + 0.12), W(cr + 0.35, s * 0.46, zr + 0.12), 0.045, tube);
    for (let q = 0; q < 5; q++) { const x = cf - 0.5 - q * ((cf - cr - 0.9) / 4); T.rod(W(x, -0.46, zr + 0.12), W(x, 0.46, zr + 0.12), 0.035, tube); }
    lightBar(k, 3);
  }
  band(k, 0.12, 0.19, white); band(k, 0.23, 0.26, white);
}
/** no wing and no lights: a fin of a bonnet, bare front wheels, and two stacks standing up out of the back */
function jackdawTrim(k: Kit) {
  const { T, W, m, hl, hw, zs, zt, zr, tube, alloy, black, white, body } = k, cr = m.cabinRear, cf = m.cabinFront;
  skidPlate(k, 0.36);
  arches(k, 0.24, [0.5, 0.58], { band: false, from: 0.35, to: 0.9, only: [0] });
  for (const s of [-1, 1]) {
    T.rod(W(cr, s * 0.5, zr - 0.05), W(-hl + 0.42, s * 0.52, zr - 0.2), 0.075, tube); T.rod(W(-hl + 0.42, s * 0.52, zr - 0.2), W(-hl + 0.02, s * 0.42, zs + 0.14), 0.075, tube);
    T.rod(W(cr - 0.3, s * 0.3, zt - 0.02), W(cr - 0.52, s * 0.34, zr + 0.3), 0.13, alloy); T.rod(W(cr - 0.52, s * 0.34, zr + 0.3), W(cr - 0.7, s * 0.34, zr + 0.36), 0.13, black);
    // a wedge behind each door, dark, like a folded wing
    T.tri(W(cr + 0.5, s * (hw + 0.02), zt - 0.02), W(cr - 0.75, s * (hw + 0.12), zt + 0.12), W(cr - 0.3, s * (hw + 0.05), zs + 0.06), black);
    T.tri(W(cr + 0.38, s * (hw + 0.03), zt - 0.05), W(cr - 0.55, s * (hw + 0.13), zt + 0.05), W(cr - 0.24, s * (hw + 0.07), zs + 0.18), body);
  }
  T.rod(W(-hl + 0.42, -0.52, zr - 0.2), W(-hl + 0.42, 0.52, zr - 0.2), 0.075, tube);
  if (k.c.damage.attached('bonnet')) for (const s of [-1, 1]) lamp(k, hl - 0.16, s * 0.34, zt - 0.27, 0.075);
  if (k.c.damage.attached('roof')) T.box(W, cr + 0.12, cf - m.rakeFront - 0.1, -0.05, 0.05, zr + 0.02, zr + 0.16, white);
  slash(k, 0.5, 0.1, 0.24, white);
}
/** put together out of what there was: a wing off something green, a door off something else, planks for a bed and a spare on the roof */
function bodgerTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, zr, R, tube, white, black, alloy, wreck } = k, cr = m.cabinRear, cf = m.cabinFront, d = c.damage;
  const odd = (q: RGB) => pack(mix(q, [40, 36, 32], wreck ? 0.65 : 0.12)), green = odd([92, 132, 84]), rust = odd([150, 82, 48]), wood = odd([158, 112, 66]);
  arches({ ...k, body: green }, 0.18, [0.5, 0.54], { band: false, out: 0.18, only: [0] }); arches({ ...k, body: rust }, 0.18, [0.5, 0.54], { band: false, out: 0.18, only: [1] });
  skidPlate(k, 0.5);
  if (door(c, 1)) T.quad(W(cf - 0.04, hw + 0.014, zs + 0.04), W(cr + 0.1, hw + 0.014, zs + 0.04), W(cr + 0.1, hw + 0.014, zt - 0.04), W(cf - 0.04, hw + 0.014, zt - 0.04), odd([210, 206, 190]));
  // crosses of tape, and a number nobody finished painting
  for (const s of [-1, 1]) if (door(c, s)) for (const e of [-1, 1]) T.quad(W(0.18, s * (hw + 0.02), zs + 0.24 - e * 0.14), W(0.12, s * (hw + 0.02), zs + 0.24 - e * 0.14), W(-0.24, s * (hw + 0.02), zs + 0.24 + e * 0.14), W(-0.18, s * (hw + 0.02), zs + 0.24 + e * 0.14), black);
  if (d.attached('boot')) for (const s of [-1, 1]) for (const z of [0.02, 0.17]) T.box(W, -hl + 0.12, cr - 0.12, s * (hw - 0.05) - 0.025, s * (hw - 0.05) + 0.025, zt + z, zt + z + 0.11, wood);
  T.rod(W(cr - 0.08, -0.56, zt - 0.1), W(cr - 0.08, -0.56, zr + 0.04), 0.08, tube); T.rod(W(cr - 0.08, 0.56, zt - 0.1), W(cr - 0.08, 0.56, zr + 0.04), 0.08, tube); T.rod(W(cr - 0.08, -0.56, zr + 0.04), W(cr - 0.08, 0.56, zr + 0.04), 0.08, tube);
  if (d.attached('roof')) drum(T, W(cr + 0.42, 0.04, zr + 0.1), [1, 0, 0], [0, 1, 0], [0, 0, 1], R * 0.92, 0.12, black, pack([38, 38, 40]), alloy, 14);
  T.rod(W(cr - 0.16, -0.5, zt - 0.2), W(cr - 0.16, -0.5, zr + 0.3), 0.12, rust);
  if (d.attached('bonnet')) { lamp(k, hl - 0.02, 0.5, zs + 0.36, 0.1); T.box(W, hl - 0.34, hl + 0.02, -0.62, -0.38, zs + 0.27, zs + 0.45, black); T.quad(W(hl - 0.45, -0.09, zt + 0.012), W(hl - 0.45, 0.09, zt + 0.012), W(cf + 0.12, 0.09, zt + 0.02), W(cf + 0.12, -0.09, zt + 0.02), white); }
}

/** three dustbins in the back behind a hoop, tied on, and a chevron board across the tail */
function dustcartTrim(k: Kit) {
  const { T, c, m, W, wreck, hl, hw, zs, zt, zr, tube, alloy, black, white } = k, xa = m.cabinRear - 0.08, xb = -hl + 0.14, amber = pack(wreck ? [80, 60, 30] : [255, 170, 30]);
  trophyShell(k, 4);
  for (const y of [-0.58, 0.58]) { T.rod(W(xa, y, zt - 0.1), W(xa, y, zr + 0.04), 0.09, tube); T.rod(W(xa, y, zr + 0.04), W(xa - 0.9, y, zt + 0.04), 0.08, tube); T.rod(W(xa - 0.9, y, zt + 0.16), W(xb, y, zt + 0.16), 0.07, tube); T.rod(W(xb, y, zs + 0.2), W(xb, y, zt + 0.16), 0.07, tube); }
  T.rod(W(xa, -0.58, zr + 0.04), W(xa, 0.58, zr + 0.04), 0.09, tube); T.rod(W(xb, -0.58, zt + 0.16), W(xb, 0.58, zt + 0.16), 0.07, tube);
  for (const [x, y, lean] of [[xb + 0.4, -0.27, 0.03], [xb + 0.42, 0.28, -0.05], [xb + 0.98, 0.02, 0.06]]) {
    drum(T, W(x, y, zt + 0.22), [1, 0, 0], [0, 1, 0], [lean, -lean, 1], 0.24, 0.3, alloy, pack([120, 122, 128]), alloy, 12);
    drum(T, W(x + lean * 0.32, y - lean * 0.32, zt + 0.55), [1, 0, 0], [0, 1, 0], [lean, -lean, 1], 0.27, 0.035, black, pack([150, 152, 158]), alloy, 12);
  }
  if (c.damage.attached('boot')) for (let q = 0; q < 6; q++) { const y = -0.6 + q * 0.2; T.quad(W(xb - 0.09, y, zs + 0.22), W(xb - 0.09, y + 0.2, zs + 0.22), W(xb - 0.09, y + 0.2, zt - 0.02), W(xb - 0.09, y, zt - 0.02), q % 2 ? amber : black); }
  if (!wreck) lamp(k, xa - 0.05, 0, zr + 0.16, 0.09);
  for (const s of [-1, 1]) if (door(c, s)) T.quad(W(m.cabinFront - 0.1, s * (hw + 0.015), zs + 0.2), W(xa + 0.2, s * (hw + 0.015), zs + 0.2), W(xa + 0.2, s * (hw + 0.015), zs + 0.3), W(m.cabinFront - 0.1, s * (hw + 0.015), zs + 0.3), white);
}
/** a paint-spattered sheet over whatever is in the back, roped down at the corners */
function dustsheetTrim(k: Kit) {
  const { T, m, W, wreck, hl, hw, zs, zt, zr, tube, black } = k, xa = m.cabinRear - 0.06, xb = -hl + 0.16, cloth = pack(wreck ? [84, 80, 72] : [228, 220, 200]), fold = pack(wreck ? [66, 62, 56] : [204, 195, 172]);
  trophyShell(k, 5);
  const n = 6, at = (q: number) => { const t = q / n, x = xa + (xb - xa) * t; return [[-0.66, zt - 0.06], [-0.5, zt + 0.12 + (1 - t) * 0.2], [-0.14, zr - 0.04 - t * 0.32 + (q % 2) * 0.05], [0.2, zr - 0.08 - t * 0.3 - (q % 2) * 0.04], [0.5, zt + 0.14 + (1 - t) * 0.16], [0.66, zt - 0.06]].map(([y, z]) => W(x, y, z)); };
  for (let q = 0; q < n; q++) T.loft(at(q), at(q + 1), (i) => ((i + q) % 2 ? cloth : fold), false);
  for (const [q, i] of [[0, 0], [n, 1]]) { const p = at(q); for (let j = 1; j < 5; j++) T.tri(p[0], p[j], p[j + 1], i ? fold : cloth); }
  for (const t of [0.25, 0.7]) { const x = xa + (xb - xa) * t; for (const s of [-1, 1]) T.rod(W(x, s * 0.67, zt - 0.05), W(x + 0.08, s * (hw + 0.02), zs + 0.2), 0.03, black); }
  // somebody has been painting under it
  if (!wreck) for (const [x, z, q] of [[0.5, 0.14, 0], [0.24, 0.27, 1], [0.0, 0.12, 2], [-0.22, 0.26, 0], [0.38, 0.33, 2]] as const) for (const s of [-1, 1]) if (door(k.c, s)) T.box(W, x - 0.05, x + 0.05, s * (hw + 0.012) - 0.004, s * (hw + 0.012) + 0.004, zs + z - 0.05, zs + z + 0.05, pack(([[240, 90, 60], [70, 150, 220], [250, 210, 60]] as RGB[])[q]));
  T.rod(W(xa, -0.56, zr), W(xa, 0.56, zr), 0.08, tube); for (const y of [-0.56, 0.56]) T.rod(W(xa, y, zt - 0.1), W(xa, y, zr), 0.08, tube);
}
/** the coffin rides on the roof, because the back is full of engine parts, with a wreath on it and two silver urns */
function hearseTrim(k: Kit) {
  const { T, m, W, wreck, c, hl, hw, zt, zr, alloy } = k, cf = m.cabinFront - m.rakeFront - 0.45, cr = m.cabinRear + 0.55, wood = pack(wreck ? [44, 34, 28] : [112, 62, 34]), lid = pack(wreck ? [54, 42, 34] : [138, 80, 44]);
  for (const s of [-1, 1]) if (door(c, s)) T.quad(W(m.cabinFront + 0.3, s * (hw + 0.014), zt - 0.1), W(-hl + 0.5, s * (hw + 0.014), zt - 0.1), W(-hl + 0.5, s * (hw + 0.014), zt - 0.07), W(m.cabinFront + 0.3, s * (hw + 0.014), zt - 0.07), alloy);
  if (!c.damage.attached('roof') || (c.damage.squash && c.damage.squash.cabinAt((cf + cr) / 2, 0) < 0.9)) return;
  for (const s of [-1, 1]) { T.rod(W(cf + 0.2, s * 0.62, zr + 0.08), W(cr - 0.3, s * 0.62, zr + 0.08), 0.05, alloy); drum(T, W(cf + 0.28, s * 0.62, zr + 0.17), [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.07, 0.09, alloy, alloy, alloy, 8); }
  // feet first, widest at the shoulders
  const x = [cr, cr + 0.02, cf - (cf - cr) * 0.28, cf], y = [0.2, 0.2, 0.34, 0.24], ring = (z: number, g: number) => [...[1, 2, 3].map((i) => W(x[i], -(y[i] - g), z)), ...[3, 2, 1].map((i) => W(x[i], y[i] - g, z))];
  const low = ring(zr + 0.1, 0), high = ring(zr + 0.42, 0), top = ring(zr + 0.48, 0.05);
  T.loft(low, high, () => wood); T.loft(high, top, () => lid);
  for (let i = 1; i < 5; i++) T.tri(top[0], top[i], top[i + 1], lid);
  const mid = cf - (cf - cr) * 0.3;
  if (!wreck) for (let q = 0; q < 10; q++) { const a = q * 0.628; T.box(W, mid + Math.cos(a) * 0.17 - 0.05, mid + Math.cos(a) * 0.17 + 0.05, Math.sin(a) * 0.17 - 0.05, Math.sin(a) * 0.17 + 0.05, zr + 0.48, zr + 0.56, pack(q % 2 ? [240, 236, 226] : [70, 130, 64])); }
}

type V3 = [number, number, number];
const AHEAD: V3 = [1, 0, 0], ACROSS: V3 = [0, 1, 0], UP: V3 = [0, 0, 1];
/** the farm truck: straw bales in the back, a stack, and most of a field up the sides */
function gertieTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, zr, wreck, black, alloy } = k, d = c.damage, cr = m.cabinRear, straw = pack(wreck ? [70, 60, 40] : [222, 188, 92]), end = pack(wreck ? [60, 52, 36] : [196, 158, 70]), twine = pack([190, 70, 50]);
  if (d.attached('roof')) lightBar(k, 4);
  T.rod(W(cr - 0.14, -0.62, zt - 0.1), W(cr - 0.14, -0.62, zr + 0.3), 0.13, alloy); T.rod(W(cr - 0.14, -0.62, zr + 0.3), W(cr - 0.28, -0.62, zr + 0.42), 0.13, black);
  if (d.attached('boot')) {
    const xa = cr - 0.42, long = (xa + hl - 0.12) / 2;
    const bale = (x: number, y: number, z: number, half: number) => {
      T.box(W, x - long + 0.03, x, y - half, y + half, z, z + 0.4, straw);
      for (const t of [0.28, 0.72]) T.box(W, x - long * t - 0.02, x - long * t + 0.02, y - half - 0.012, y + half + 0.012, z - 0.01, z + 0.412, twine);
      for (const e of [x + 0.006, x - long + 0.024]) T.quad(W(e, y - half, z), W(e, y + half, z), W(e, y + half, z + 0.4), W(e, y - half, z + 0.4), end);
    };
    for (const y of [-0.4, 0.4]) { bale(xa, y, zt - 0.1, 0.37); bale(xa - long, y, zt - 0.1, 0.37); }
    bale(xa - long * 0.45, 0.05, zt + 0.31, 0.4);
  }
  // mud, thrown up from the wheels
  const mud = pack(wreck ? [44, 36, 28] : [104, 76, 48]), jag = [0.2, 0.33, 0.17, 0.38, 0.24, 0.3, 0.13, 0.35, 0.22, 0.29, 0.16, 0.26];
  for (const s of [-1, 1]) for (let q = 0; q < jag.length - 1; q++) {
    const x = hl - 0.35 - q * 0.36, on = x > m.cabinFront ? d.attached(s < 0 ? 'wingL' : 'wingR') : x > cr ? door(c, s) : d.attached('boot'), y = s * (hw + 0.016);
    if (on) T.quad(W(x, y, zs + 0.03), W(x - 0.36, y, zs + 0.03), W(x - 0.36, y, zs + jag[q + 1]), W(x, y, zs + jag[q]), mud);
  }
}
/** the muscle car: a blower through the bonnet, stripes, pipes down the sides and a mouthful of teeth */
function maureenTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, zr, wreck, black, alloy, white, body } = k, d = c.damage, cf = m.cabinFront;
  if (d.attached('bonnet')) {
    const x = cf + 0.72, z = zt - 0.06;
    T.box(W, x - 0.36, x + 0.34, -0.25, 0.25, z, z + 0.22, alloy);
    for (let q = 0; q < 6; q++) T.box(W, x - 0.32 + q * 0.12, x - 0.28 + q * 0.12, -0.26, 0.26, z + 0.05, z + 0.24, black);
    drum(T, W(x + 0.38, 0, z + 0.12), ACROSS, UP, AHEAD, 0.13, 0.06, black, alloy, alloy, 12);
    T.box(W, x - 0.3, x + 0.2, -0.21, 0.21, z + 0.24, z + 0.44, pack(wreck ? [60, 40, 36] : [206, 44, 34]));
    T.quad(W(x + 0.206, -0.18, z + 0.27), W(x + 0.206, 0.18, z + 0.27), W(x + 0.206, 0.18, z + 0.41), W(x + 0.206, -0.18, z + 0.41), black);
    // teeth, top and bottom, right across the nose
    T.box(W, hl - 0.02, hl + 0.035, -0.74, 0.74, zs + 0.1, zt - 0.14, black);
    for (let q = 0; q < 8; q++) { const y = -0.72 + q * 0.18, x1 = hl + 0.045; T.tri(W(x1, y, zt - 0.15), W(x1, y + 0.18, zt - 0.15), W(x1, y + 0.09, zt - 0.33), white); T.tri(W(x1, y, zs + 0.11), W(x1, y + 0.18, zs + 0.11), W(x1, y + 0.09, zs + 0.25), white); }
  }
  for (const s of [-1, 1]) {
    T.rod(W(cf + 0.5, s * (hw + 0.1), zs + 0.02), W(-hl + 0.9, s * (hw + 0.1), zs + 0.02), 0.13, alloy);
    for (let q = 0; q < 4; q++) T.rod(W(cf + 0.95 - q * 0.17, s * (hw - 0.04), zs + 0.3), W(cf + 0.7 - q * 0.17, s * (hw + 0.1), zs + 0.03), 0.07, alloy);
  }
  if (d.attached('roof')) { lightBar(k, 5); for (const y of [-0.24, 0.24]) T.quad(W(cf - m.rakeFront - 0.2, y - 0.12, zr + 0.012), W(cf - m.rakeFront - 0.2, y + 0.12, zr + 0.012), W(m.cabinRear + m.rakeRear + 0.05, y + 0.12, zr + 0.012), W(m.cabinRear + m.rakeRear + 0.05, y - 0.12, zr + 0.012), white); }
  if (d.attached('boot')) { for (const s of [-1, 1]) T.box(W, -hl + 0.1, -hl + 0.3, s * 0.72 - 0.03, s * 0.72 + 0.03, zt - 0.12, zt + 0.16, body); T.box(W, -hl + 0.02, -hl + 0.38, -0.84, 0.84, zt + 0.16, zt + 0.2, body); }
}
/** the tea van: the pot goes on the roof, in the pattern that everybody's gran had */
function ethelTrim(k: Kit) {
  const { T, W, m, c, zt, zr, wreck, white, alloy, paint } = k, d = c.damage;
  band(k, 0.3, 0.36, white);
  // a frill along the waist
  for (const s of [-1, 1]) for (let q = 0; q < 14; q++) { const x = m.cabinFront + 0.1 - q * 0.24, y = s * (k.hw + 0.018); if ((x > d.cab.door ? door(c, s) : d.attached('boot'))) T.tri(W(x, y, zt - 0.1), W(x - 0.24, y, zt - 0.1), W(x - 0.12, y, zt - 0.22), white); }
  if (!d.attached('roof')) return;
  lightBar(k, 5);
  const x = -0.72, china = pack(wreck ? [90, 88, 84] : [244, 240, 230]), glaze = pack(mix(paint, [255, 255, 255], wreck ? 0 : 0.15)), gold = pack(wreck ? [80, 70, 50] : [226, 184, 76]);
  drum(T, W(x, 0, zr + 0.05), AHEAD, ACROSS, UP, 0.66, 0.03, china, china, china, 16);
  for (const [z, r, half, col] of [[0.12, 0.34, 0.05, china], [0.23, 0.47, 0.065, china], [0.37, 0.54, 0.075, glaze], [0.51, 0.5, 0.065, china], [0.62, 0.38, 0.05, china], [0.69, 0.27, 0.025, gold], [0.75, 0.22, 0.04, glaze], [0.84, 0.07, 0.05, gold]] as const) drum(T, W(x, 0, zr + z), AHEAD, ACROSS, UP, r, half, col, col, col, 16);
  // spout and handle
  T.rod(W(x + 0.42, 0, zr + 0.26), W(x + 0.72, 0, zr + 0.4), 0.17, china); T.rod(W(x + 0.72, 0, zr + 0.4), W(x + 0.86, 0, zr + 0.64), 0.12, china); T.rod(W(x + 0.85, 0, zr + 0.62), W(x + 0.89, 0, zr + 0.68), 0.135, gold);
  for (const [a, b] of [[[0.44, 0.56], [0.74, 0.58]], [[0.74, 0.58], [0.86, 0.42]], [[0.86, 0.42], [0.76, 0.26]], [[0.76, 0.26], [0.44, 0.22]]]) T.rod(W(x - a[0], 0, zr + a[1]), W(x - b[0], 0, zr + b[1]), 0.08, glaze);
  for (const s of [-1, 1]) T.rod(W(x, s * 0.52, zr + 0.32), W(x, s * 0.66, zr + 0.02), 0.03, alloy);
}
/** the longship: shields along the sides, a dragon for a nose and a stub of striped sail */
function hildaTrim(k: Kit) {
  const { T, W, m, c, hl, hw, zs, zt, zr, wreck, white, alloy, paint } = k, d = c.damage, wood = pack(wreck ? [48, 40, 34] : [128, 82, 46]), pale = pack(wreck ? [54, 46, 38] : [164, 112, 64]), red = pack(mix(paint, [40, 20, 20], wreck ? 0.5 : 0.1));
  for (const s of [-1, 1]) for (let q = 0; q < 6; q++) {
    const x = hl - 0.62 - q * 0.76; if (!(x > m.cabinFront ? d.attached(s < 0 ? 'wingL' : 'wingR') : x > m.cabinRear ? door(c, s) : d.attached('boot'))) continue;
    const at = W(x, s * (hw + 0.05), zs + 0.33); drum(T, at, AHEAD, UP, ACROSS, 0.31, 0.035, wood, q % 2 ? white : wood, q % 2 ? white : wood, 14);
    drum(T, W(x, s * (hw + 0.075), zs + 0.33), AHEAD, UP, ACROSS, 0.22, 0.03, wood, q % 2 ? red : pale, q % 2 ? red : pale, 12);
    drum(T, W(x, s * (hw + 0.1), zs + 0.33), AHEAD, UP, ACROSS, 0.075, 0.045, alloy, alloy, alloy, 8);
  }
  if (d.attached('bonnet')) {
    const neck = [[hl - 0.25, zt - 0.02], [hl + 0.02, zt + 0.12], [hl + 0.1, zt + 0.38], [hl + 0.04, zt + 0.62], [hl + 0.14, zt + 0.8]];
    for (let q = 0; q < 4; q++) T.rod(W(neck[q][0], 0, neck[q][1]), W(neck[q + 1][0], 0, neck[q + 1][1]), 0.24 - q * 0.025, q % 2 ? pale : wood);
    const x = hl + 0.14, z = zt + 0.8;
    T.box(W, x - 0.14, x + 0.42, -0.12, 0.12, z, z + 0.15, wood); T.box(W, x + 0.04, x + 0.36, -0.1, 0.1, z - 0.12, z - 0.06, pale);
    for (const s of [-1, 1]) { T.box(W, x + 0.08, x + 0.16, s * 0.12 - 0.02, s * 0.12 + 0.02, z + 0.06, z + 0.13, wreck ? wood : pack([255, 214, 60])); T.rod(W(x - 0.08, s * 0.08, z + 0.13), W(x - 0.3, s * 0.13, z + 0.34), 0.06, white); }
    for (let q = 0; q < 3; q++) for (const s of [-1, 1]) T.tri(W(x + 0.2 + q * 0.07, s * 0.1, z), W(x + 0.27 + q * 0.07, s * 0.1, z), W(x + 0.235 + q * 0.07, s * 0.1, z - 0.07), white);
  }
  if (d.attached('roof')) for (const s of [-1, 1]) { const x = (m.cabinFront + m.cabinRear) / 2 - 0.05; T.rod(W(x, s * 0.5, zr), W(x + 0.02, s * 0.84, zr + 0.1), 0.16, white); T.rod(W(x + 0.02, s * 0.84, zr + 0.1), W(x + 0.08, s * 0.98, zr + 0.42), 0.1, white); }
  if (!d.attached('boot')) return;
  // the sail is furled up to clear the camera, and full of holes
  const x = m.cabinRear - 0.62, top = zr + 0.95; T.rod(W(x, 0, zt - 0.1), W(x, 0, top), 0.11, wood); T.rod(W(x, -0.95, top - 0.08), W(x, 0.95, top - 0.08), 0.08, wood);
  for (let q = 0; q < 8; q++) { const a = -0.9 + q * 0.225, fill = (y: number) => 0.24 * Math.cos(y * 1.5); T.quad(W(x + 0.05, a, top - 0.1), W(x + 0.05, a + 0.225, top - 0.1), W(x + fill(a + 0.225), a + 0.225, top - 0.72), W(x + fill(a), a, top - 0.72), q % 2 ? white : red); T.quad(W(x + 0.04, a + 0.225, top - 0.1), W(x + 0.04, a, top - 0.1), W(x + fill(a) - 0.01, a, top - 0.72), W(x + fill(a + 0.225) - 0.01, a + 0.225, top - 0.72), q % 2 ? white : red); }
}

/** the one that belongs to the government: flags on the wings, a gold line, and a top hat */
function limousineTrim(k: Kit) {
  const { T, W, c, m, hl, hw, zt, zr, wreck, white } = k, d = c.damage, dull = (q: RGB) => pack(mix(q, [40, 36, 32], wreck ? 0.65 : 0)), gold = dull([214, 172, 70]), silk = dull([30, 30, 36]), red = dull([190, 34, 40]);
  band(k, 0.31, 0.35, gold);
  if (d.attached('bonnet')) for (const s of [-1, 1]) {
    // a little flag on each corner, blowing back
    const x = hl - 0.5, y = s * (hw - 0.22), top = zt + 0.62;
    T.rod(W(x, y, zt - 0.05), W(x, y, top), 0.03, gold);
    for (let q = 0; q < 3; q++) { const a = x - q * 0.15, b = a - 0.15, wave = (n: number) => y + Math.sin(n * 2.1) * 0.05; for (const [lo, hi, col] of [[0.3, 0.4, red], [0.4, 0.5, white], [0.5, 0.6, red]] as const) T.quad(W(a, wave(q), zt + lo), W(b, wave(q + 1), zt + lo), W(b, wave(q + 1), zt + hi), W(a, wave(q), zt + hi), col); }
  }
  if (!d.attached('roof')) return;
  lightBar(k, 4);
  // the hat sits towards the back, with a gold band round it
  const x = m.cabinRear + 0.95; drum(T, W(x, 0, zr + 0.05), AHEAD, ACROSS, UP, 0.66, 0.035, silk, silk, silk, 18);
  drum(T, W(x, 0, zr + 0.17), AHEAD, ACROSS, UP, 0.445, 0.08, gold, gold, gold, 18);
  drum(T, W(x, 0, zr + 0.5), AHEAD, ACROSS, UP, 0.43, 0.27, silk, silk, silk, 18);
  drum(T, W(x, 0, zr + 0.79), AHEAD, ACROSS, UP, 0.47, 0.04, silk, silk, silk, 18);
}

/** by its own name if it has something of its own, otherwise by what sort of thing it is */
const TRIMS: Record<string, (k: Kit) => void> = { midge: midgeTrim, earwig: earwigTrim, jackdaw: jackdawTrim, bodger: bodgerTrim, dustcart: dustcartTrim, dustsheet: dustsheetTrim, undertaker: hearseTrim, gertie: gertieTrim, maureen: maureenTrim, ethel: ethelTrim, hilda: hildaTrim, nora: noraTrim, barry: barryTrim, grandad: grandadTrim, limousine: limousineTrim, raid: raidTrim, trike: trikeTrim, hotrod: hotrodTrim, trophy: trophyTrim, buggy: buggyTrim, truggy: truggyTrim, bug: bugTrim, beach: beachTrim, stadium: stadiumTrim };

/** whatever is bolted on over the plain body of this kind of vehicle. False if there is nothing here for it */
export function buildTrim(T: Tris, c: Car, V: Put, zr: number) {
  const m = c.model, wreck = c.wrecked, trim = TRIMS[m.id] ?? TRIMS[m.cls];
  if (!trim) return false;
  const paint = mix(rgb(c.color), [30, 26, 24], wreck ? 0.65 : 0);
  trim({
    T, c, m, W: bolted(c, V), wreck, hl: m.length / 2, hw: m.width / 2, zs: m.rideHeight, zt: m.rideHeight + m.bodyHeight, zr, R: m.wheelRadius, paint,
    body: pack(paint), dark: pack(mix(paint, [0, 0, 0], 0.45)), white: pack(wreck ? [80, 76, 72] : [246, 240, 226]),
    tube: pack(wreck ? [40, 38, 36] : [228, 226, 220]), alloy: pack(wreck ? [60, 58, 56] : [186, 188, 194]), black: pack([24, 24, 26]),
  });
  return true;
}
