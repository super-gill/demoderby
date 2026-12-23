import type { Car } from '../sim/car';
import { clamp } from '../sim/vec';
import { mix, rgb, RGB } from './color';
import { GLOW, NONE, P3, Tris } from './gl';
import { bar } from './inside';
import { drawNumber, Put, slab } from './tank';

const pack = Tris.pack;

/** the colours of a racing tank: whatever it is painted, and what is on it, all sooty once it is a wreck */
export function racingPaint(c: Car) {
  const wreck = c.wrecked, wear = 1 - Math.min(c.damage.chassis, 1), shade = (q: RGB): RGB => (wreck ? mix(q, [24, 22, 20], 0.68) : q), solid = (r: number, g: number, b: number) => pack(shade([r, g, b]));
  const paint = mix(rgb(c.color), [28, 25, 22], wreck ? 0.7 : wear * 0.4), P = (k: number) => pack(paint, k);
  return { P, dark: P(0.5), shade, solid, cream: solid(240, 232, 208), black: pack([24, 24, 26]), steel: solid(128, 126, 122), tube: solid(232, 230, 224), pit: solid(46, 45, 46) };
}
export type RacingPaint = ReturnType<typeof racingPaint>;

/** a seat in the hole from `cr` to `cf`, instruments and the two levers that steer it */
export function seat(T: Tris, W: Put, { solid, black, steel, cream }: RacingPaint, { cf, cr, well, floor, zt }: { cf: number; cr: number; well: number; floor: number; zt: number }) {
  const sx = cr + 0.42, red = solid(150, 40, 34);
  T.box(W, sx - 0.24, sx + 0.24, -0.24, 0.24, floor, floor + 0.24, red); T.box(W, sx - 0.36, sx - 0.22, -0.25, 0.25, floor + 0.2, zt + 0.22, red); T.box(W, sx - 0.35, sx - 0.24, -0.13, 0.13, zt + 0.22, zt + 0.4, red);
  for (const y of [-0.13, 0.13]) T.rod(W(sx - 0.21, y, zt + 0.2), W(sx - 0.2, y * 0.7, floor + 0.24), 0.05, cream);
  T.box(W, cf - 0.14, cf - 0.04, -well + 0.04, well - 0.04, zt - 0.2, zt - 0.02, black);
  for (const y of [-0.22, 0, 0.22]) T.box(W, cf - 0.16, cf - 0.13, y - 0.07, y + 0.07, zt - 0.17, zt - 0.05, cream);
  for (const y of [-0.17, 0.17]) { const x = cf - 0.34; T.rod(W(cf - 0.3, y, floor), W(x, y, zt + 0.08), 0.035, steel); T.rod(W(x, y, zt + 0.06), W(x - 0.02, y, zt + 0.17), 0.065, black); }
}

/** a short mudguard round one end of a track, on a bracket */
export function hoop(T: Tris, c: Car, W: Put, { P, dark, cream, steel }: RacingPaint, ax: { x: number; radius: number; up?: number }, s: number, from: number, to: number) {
  const m = c.model, o = m.monster!, out = o.wheelY + o.tyreWidth / 2, inn = o.wheelY - o.tyreWidth / 2, hw = m.width / 2, zt = m.rideHeight + m.bodyHeight;
  const R = ax.radius + 0.17, z = ax.radius + (ax.up ?? 0) + 0.04, arc = (y: number, r: number) => Array.from({ length: 6 }, (_, k) => { const a = from + ((to - from) * k) / 5; return W(ax.x + Math.cos(a) * r, y, z + Math.sin(a) * r); });
  T.loft(arc(s * inn, R), arc(s * (out + 0.02), R), (k) => (k === 4 ? cream : P(1)), false); T.loft(arc(s * inn, R - 0.03), arc(s * (out + 0.02), R - 0.03), () => dark, false); T.loft(arc(s * (out + 0.02), R), arc(s * (out + 0.02), R - 0.03), () => P(0.8), false);
  T.rod(W(ax.x, s * (hw - 0.02), zt - 0.04), W(ax.x, s * (inn + 0.12), z + R - 0.03), 0.05, steel);
}

/** a flat plate at height `z`, in short lengths so that it dents */
export function decking(T: Tris, W: Put, x0: number, x1: number, y0: number, y1: number, z: number, col: number) {
  const k = Math.max(1, Math.ceil((x1 - x0) / 0.5));
  for (let i = 0; i < k; i++) { const a = x0 + ((x1 - x0) * i) / k, b = x0 + ((x1 - x0) * (i + 1)) / k; T.quad(W(a, y0, z), W(b, y0, z), W(b, y1, z), W(a, y1, z), col); }
}

/** the engine from `xe` forward to `xb`, out in the open on top of the hull: two banks, with a trumpet and an open pipe for each cylinder (`pipes`) */
export function engine(T: Tris, c: Car, W: Put, kit: RacingPaint, xe: number, xb: number) {
  const m = c.model, d = c.damage, hw = m.width / 2, zt = m.rideHeight + m.bodyHeight, { P, dark, solid, cream, black } = kit;
  const hot = (q: RGB) => (d.fire > 0 ? pack([190, 90, 30]) : pack(kit.shade(mix([46, 36, 30], q, clamp(d.engine, 0, 1))))), pipes = m.pipes ?? [];
  decking(T, W, xe - 0.06, xb + 0.06, -hw + 0.12, hw - 0.12, zt, black);
  T.box(W, xe, xb, -0.26, 0.26, zt, zt + 0.18, hot([120, 120, 124]));
  for (const s of [-1, 1]) {
    // each bank leans out from the middle, with a painted cover along the top of it
    const bank = (x: number) => [W(x, s * 0.1, zt + 0.16), W(x, s * 0.3, zt + 0.08), W(x, s * 0.42, zt + 0.26), W(x, s * 0.22, zt + 0.36)];
    const a = bank(xe + 0.03), b = bank(xb - 0.03);
    T.loft(a, b, (k) => (k === 2 ? hot([196, 52, 40]) : hot([150, 150, 154]))); T.fan(a, hot([104, 104, 108])); T.fan(b, hot([104, 104, 108]));
  }
  const rust = solid(150, 104, 72), burnt = solid(92, 74, 64);
  for (const [x, y, z] of pipes) {
    const s = Math.sign(y), k: P3[] = [W(x + 0.12, s * 0.38, zt + 0.17), W(x + 0.08, s * 0.58, zt + 0.17), W(x, y, z)];
    T.rod(k[0], k[1], 0.085, rust); T.rod(k[1], k[2], 0.085, rust); T.rod(W(x + 0.01, y - s * 0.035, z - 0.03), W(x, y + s * 0.004, z + 0.004), 0.1, burnt);
    T.rod(W(x + 0.1, s * 0.1, zt + 0.18), W(x + 0.1, s * 0.13, zt + 0.42), 0.075, hot([206, 208, 214])); T.rod(W(x + 0.1, s * 0.13, zt + 0.4), W(x + 0.1, s * 0.135, zt + 0.45), 0.12, hot([206, 208, 214]));
  }
  if (d.attached('boot')) {
    // a scoop over the trumpets, open at the front
    const w = 0.23, side = (y: number) => [W(xb + 0.02, y, zt + 0.43), W(xb + 0.06, y, zt + 0.72), W(xb - 0.35, y, zt + 0.74), W(xe + 0.02, y, zt + 0.5), W(xe + 0.02, y, zt + 0.43)], a = side(-w), b = side(w);
    T.loft(a, b, (k) => (k === 0 ? black : k === 4 ? dark : P(1.04))); T.fan(a, P(0.9)); T.fan(b, P(0.9));
    T.rod(W(xb + 0.06, -w, zt + 0.72), W(xb + 0.06, w, zt + 0.72), 0.05, cream); T.rod(W(xb + 0.02, -w, zt + 0.43), W(xb + 0.02, w, zt + 0.43), 0.05, cream);
  }
}

/** the roll cage: two hoops tied together, crossed behind the driver, with stays running back to `back` */
export function cage(T: Tris, c: Car, W: Put, { P, cream, tube }: RacingPaint, cab: number, back: number) {
  const m = c.model, hw = m.width / 2, zt = m.rideHeight + m.bodyHeight, cr = m.cabinRear + 0.05, w = hw - m.shoulder - m.cabinInset, rw = w - m.tumble, zr = cab - 0.05, xr = m.cabinRear + m.rakeRear, xf = m.cabinFront - m.rakeFront, foot = m.cabinFront - 0.06, tk = 0.085;
  for (const s of [-1, 1]) {
    bar(T, W, [cr - 0.02, s * w, zt], [xr, s * rw, zr], tk, tube); bar(T, W, [foot, s * w, zt], [xf, s * rw, zr], tk, tube); bar(T, W, [xf, s * rw, zr], [xr, s * rw, zr], tk, tube);
    bar(T, W, [xr, s * rw, zr - 0.04], [back, s * (hw - 0.1), zt], tk * 0.85, tube);
    bar(T, W, [cr - 0.02, -s * w, zt + 0.04], [xr, s * rw, zr], tk * 0.75, tube);
  }
  for (const x of [xr, xf]) bar(T, W, [x, -rw, zr], [x, rw, zr], tk, tube);
  // a plate on top of it with the number on, for whoever is watching from above
  const mid = (xr + xf) / 2, half = (xf - xr) / 2 - 0.02, zp = zr + 0.045;
  T.box(W, mid - half, mid + half, -rw + 0.03, rw - 0.03, zp - 0.02, zp, P(1.04));
  T.fan(Array.from({ length: 16 }, (_, k) => W(mid + Math.cos(k * 0.3927) * half * 0.92, Math.sin(k * 0.3927) * half * 0.92, zp + 0.008)), cream);
  const dw = half * (c.number > 9 ? 0.72 : 0.95);
  drawNumber(T, c, dw, dw * 1.5, (u, v) => W(mid + v, u, zp + 0.016));
}

/**
 * A tank with everything cut off that does not make it go: a low hull, a driver's seat in a hole in the top of it, a roll cage
 * where the turret was, and a big engine out in the open behind. In its own frame, without its tracks (`drawTracks`). `W` puts
 * a point where the dents have left it, and `cab` is how high the top of the cage is.
 */
export function buildRacingTank(T: Tris, c: Car, W: Put, cab: number) {
  const m = c.model, d = c.damage, o = m.monster!, wreck = c.wrecked, hl = m.length / 2, hw = m.width / 2, zs = m.rideHeight - 0.06, zt = m.rideHeight + m.bodyHeight, { rise, run } = o.bow!;
  const k = racingPaint(c), { P, dark, solid, cream, black, steel, tube, pit } = k;
  const nose = zs + rise, deck = hl - 0.5, cf = m.cabinFront - 0.12, cr = m.cabinRear + 0.05, well = hw - 0.17;
  const out = o.wheelY + o.tyreWidth / 2, inn = o.wheelY - o.tyreWidth / 2;

  // --- hull: a shallow tub with a sloping belly at each end. The top is laid separately, round the hole the driver sits in ---
  const n = 5, along = (a: [number, number], b: [number, number]) => Array.from({ length: n }, (_, k): [number, number] => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  const line: [number, number][] = [...along([hl - run, zs], [-hl + run, zs]), [-hl, nose - 0.06], [-hl, zt - 0.03], ...along([-hl + 0.08, zt], [deck, zt]), [hl, nose], [hl, nose - 0.05]];
  slab(T, W, line, -hw, hw, (i) => (i < n ? dark : i < n + 2 ? P(0.72) : i < 2 * n + 2 ? NONE : i === 2 * n + 2 ? P(1.06) : P(0.72)), P(0.78));
  const top = (x0: number, x1: number, y0: number, y1: number, col: number) => decking(T, W, x0, x1, y0, y1, zt, col);
  top(cf, deck, -hw, hw, P(1)); top(-hl + 0.08, cr, -hw, hw, P(0.9));
  for (const s of [-1, 1]) top(cr, cf, Math.min(s * well, s * hw), Math.max(s * well, s * hw), P(0.96));
  const floor = zs + 0.1, inside = (z: number) => [W(cf, -well, z), W(cf, well, z), W(cr, well, z), W(cr, -well, z)];
  T.loft(inside(floor), inside(zt), () => pit); T.fan(inside(floor), solid(34, 33, 34));

  seat(T, W, k, { cf, cr, well, floor, zt });

  // --- nose: two stripes, holes drilled along the edges to save weight, lamps, and a low screen ahead of the driver ---
  if (d.attached('bonnet')) {
    T.box(W, cf + 0.14, deck - 0.04, -hw + 0.14, hw - 0.14, zt, zt + 0.045, P(1.06));
    for (const y of [-0.17, 0.17]) T.box(W, cf + 0.14, deck - 0.03, y - 0.085, y + 0.085, zt + 0.045, zt + 0.052, cream);
    for (const s of [-1, 1]) for (let x = cf + 0.28; x < deck - 0.1; x += 0.2) T.fan(Array.from({ length: 8 }, (_, k) => W(x + Math.cos(k * 0.7854) * 0.055, s * (hw - 0.24) + Math.sin(k * 0.7854) * 0.055, zt + 0.05)), black);
  } else for (let x = cf + 0.25; x < deck; x += 0.3) T.rod(W(x, -hw + 0.12, zt + 0.02), W(x, hw - 0.12, zt + 0.02), 0.06, tube);
  const screen = (z: number, lean: number) => [-1, -0.6, 0.6, 1].map((q) => W(cf + (Math.abs(q) > 0.8 ? -0.18 : 0.08) - lean, q * (well + 0.05), z));
  T.loft(screen(zt, 0), screen(zt + 0.2, 0.12), () => P(0.94), false);
  if (d.attached('bumperF')) {
    const z = nose - 0.06, x = hl + 0.17;
    T.rod(W(x, -0.52, z), W(x, 0.52, z), 0.1, tube); T.rod(W(x - 0.03, -0.4, z - 0.24), W(x - 0.03, 0.4, z - 0.24), 0.08, tube);
    for (const s of [-1, 1]) { T.rod(W(x, s * 0.52, z), W(hl - 0.1, s * 0.66, z + 0.02), 0.09, tube); T.rod(W(x, s * 0.4, z), W(x - 0.03, s * 0.4, z - 0.24), 0.07, tube); T.rod(W(x - 0.03, s * 0.4, z - 0.24), W(hl - 0.35, s * 0.44, z - 0.2), 0.07, tube); }
  }
  if (!wreck && d.crush.front < 45) for (const y of [-0.52, 0.52]) { T.rod(W(deck + 0.04, y, zt + 0.1), W(deck + 0.17, y, zt + 0.1), 0.2, black); T.box(W, deck + 0.165, deck + 0.185, y - 0.065, y + 0.065, zt + 0.04, zt + 0.16, pack([255, 240, 190]), GLOW); }

  // --- mudguards: short hoops over each end of the tracks, on brackets ---
  const { axles } = c.rig.gear.spec;
  for (const s of [-1, 1]) {
    if (d.attached(s < 0 ? 'wingL' : 'wingR')) hoop(T, c, W, k, axles[0], s, 1.75, 0.15);
    hoop(T, c, W, k, axles[axles.length - 1], s, 1.4, 2.7);
    // --- a panel up each side of the cockpit, with its number on ---
    if (!d.attached(s < 0 ? 'doorL' : 'doorR')) continue;
    const y = (z: number) => s * (hw - 0.05 + (z - zt) * 0.12), a: [number, number][] = [[cf + 0.02, zt], [cf - 0.22, zt + 0.36], [cr + 0.06, zt + 0.42], [cr - 0.12, zt]], face = (off: number) => a.map(([x, z]) => W(x, y(z) + s * off, z));
    T.fan(face(0), P(0.92)); T.fan(face(-0.035), dark); T.loft(face(0), face(-0.035), () => P(0.8));
    const mx = (cf + cr) / 2 - 0.05, mz = zt + 0.2, disc = Array.from({ length: 14 }, (_, k) => { const t = k * 0.4488, z = mz + Math.sin(t) * 0.17; return W(mx + Math.cos(t) * 0.2, y(z) + s * 0.012, z); });
    T.fan(disc, cream);
    const dw = c.number > 9 ? 0.15 : 0.2;
    drawNumber(T, c, dw, 0.27, (u, v) => W(mx + s * u, y(mz + v) + s * 0.02, mz + v));
  }

  // --- the engine: twelve cylinders out in the open ---
  const xe = Math.min(...m.pipes!.map((p) => p[0])) - 0.12;
  engine(T, c, W, k, xe, cr - 0.24);

  // --- the back: two radiators side by side, a bar to pull it out by, lamps ---
  for (const s of [-1, 1]) {
    T.box(W, -hl + 0.04, -hl + 0.12, Math.min(s * 0.06, s * 0.6), Math.max(s * 0.06, s * 0.6), zt, zt + 0.3, solid(60, 62, 66)); T.box(W, -hl + 0.02, -hl + 0.045, Math.min(s * 0.1, s * 0.56), Math.max(s * 0.1, s * 0.56), zt + 0.04, zt + 0.26, d.radiator > 0.3 ? solid(150, 112, 66) : black);
    if (!wreck) T.box(W, -hl - 0.04, -hl, s * 0.6 - 0.06, s * 0.6 + 0.06, nose - 0.04, nose + 0.03, pack(c.controls.brake > 0 ? [255, 48, 32] : [150, 28, 20]), c.controls.brake > 0 ? GLOW : undefined);
  }
  if (d.attached('bumperR')) { const x = -hl - 0.15, z = nose - 0.1; T.rod(W(x, -0.42, z), W(x, 0.42, z), 0.09, tube); for (const s of [-1, 1]) T.rod(W(x, s * 0.42, z), W(-hl + 0.05, s * 0.5, z + 0.02), 0.08, tube); T.rod(W(x - 0.03, 0, z), W(x - 0.03, 0, z - 0.12), 0.12, steel); }

  cage(T, c, W, k, cab, xe - 0.02);
}
