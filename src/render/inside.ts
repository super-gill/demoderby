import type { Car } from '../sim/car';
import { clamp } from '../sim/vec';
import { mix, RGB } from './color';
import { P3, Tris } from './gl';

const pack = Tris.pack;
type Put = (x: number, y: number, z: number) => P3;

/** a bar in short lengths, so it bends with whatever it is inside */
export function bar(T: Tris, W: Put, a: P3, b: P3, width: number, col: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.45)), at = (t: number) => W(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  for (let i = 0; i < n; i++) T.rod(at(i / n), at((i + 1) / n), width, col);
}

/**
 * What you see through the windows and wherever a panel has come off: seats, wheel, dash, the cage, and on vehicles built that way
 * the frame of tubes with its machinery in it. `W` puts a point where the dents and the flattening have left it, so it all folds
 * with the vehicle. `roof` is how high the roof is before that.
 */
export function buildInside(T: Tris, c: Car, W: Put, roof: number) {
  const m = c.model, d = c.damage, L = d.loadout, wreck = c.wrecked, tubes = !!d.structure.tubes;
  const shade = (q: RGB): RGB => (wreck ? mix(q, [22, 20, 18], 0.65) : q);
  const seatCol = pack(shade([92, 72, 58])), race = pack(shade([44, 48, 58])), dark = pack(shade([30, 30, 32])), dash = pack(shade([46, 44, 44]));
  const zs = m.rideHeight + 0.09, zt = m.rideHeight + m.bodyHeight, cf = m.cabinFront, cr = m.cabinRear, w = m.width / 2 - m.shoulder - m.cabinInset - 0.12;
  const top = roof - 0.1, box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: number) => T.box(W, x0, x1, y0, y1, z0, Math.min(z1, top - 0.03), col);
  const seat = (x: number, y: number, half: number, col: number, head = true) => {
    const h = zs + Math.min(0.24, m.bodyHeight * 0.4), back = Math.min(zt + 0.16, top - 0.12);
    box(x - 0.24, x + 0.26, y - half, y + half, zs, h, col);
    box(x - 0.36, x - 0.22, y - half, y + half, h - 0.04, back, col);
    if (head) box(x - 0.36, x - 0.25, y - 0.13, y + 0.13, back, back + 0.17, col);
  };
  const middle = !!m.monster && !m.monster.light, sy = middle ? 0 : -w * 0.5, sx = m.bus ? cf - 0.95 : clamp((cf - m.rakeFront * 0.5 + cr) / 2 + 0.05, cr + 0.5, cf - 0.9);
  const stripped = !!L.stripped;

  // --- dash and wheel ---
  box(cf - 0.4, cf - 0.14, -w + 0.02, w - 0.02, zt - 0.24, zt - 0.05, dash);
  const hub: P3 = [Math.min(sx + 0.52, cf - 0.5), sy, zt - 0.02], rim = Array.from({ length: 10 }, (_, k) => { const t = k * 0.6283; return [hub[0] + Math.sin(t) * 0.07, sy + Math.cos(t) * 0.18, hub[2] + Math.sin(t) * 0.16]; });
  rim.forEach((p, k) => T.rod(W(p[0], p[1], p[2]), W(rim[(k + 1) % 10][0], rim[(k + 1) % 10][1], rim[(k + 1) % 10][2]), 0.035, dark));
  T.rod(W(hub[0], sy, hub[2]), W(cf - 0.25, sy, zt - 0.14), 0.05, dark);

  // --- seats ---
  seat(sx, sy, 0.24, tubes || L.cage !== 'none' || stripped ? race : seatCol);
  if (m.bus) for (let x = sx - 1.1; x > cr + 0.5; x -= 0.85) for (const s of [-1, 1]) seat(x, s * w * 0.62, w * 0.34, seatCol, false);
  else if (tubes) { if (!middle) seat(sx, -sy, 0.24, race); }
  else if (!stripped) {
    seat(sx, -sy, 0.24, seatCol);
    // a van has nothing behind its front seats, and a pickup or a coupe no room
    if (sx - cr > 1.35 && m.glassFrom === undefined && L.radiator !== 'relocated') seat(Math.max(cr + 0.45, sx - 0.95), 0, w - 0.06, seatCol, false);
  }
  if (!m.bus && !tubes) {
    const x = cr + 0.3;
    if (L.radiator === 'relocated') { box(x, x + 0.1, -0.36, 0.36, zs + 0.05, zt + 0.02, pack(shade([168, 118, 62]))); box(x - 0.03, x + 0.13, -0.4, 0.4, zt + 0.02, zt + 0.06, dark); }
    if (L.fuelCell) box(x + 0.16, x + 0.5, 0.08, 0.5, zs, zs + 0.26, pack(shade([196, 40, 32])));
  }

  // --- cage: hoops behind the driver and up the windscreen, joined over the doors ---
  const paint = pack(shade(tubes ? (middle ? [214, 176, 52] : [228, 226, 220]) : [186, 186, 182])), full = tubes || L.cage === 'full';
  if (full || L.cage === 'half') {
    const thick = tubes ? 0.085 : 0.06, rw = w - m.tumble, zr = top + 0.02, xr = Math.max(cr + m.rakeRear + 0.08, sx - 0.42), xf = Math.max(xr + 0.25, cf - m.rakeFront - 0.06), foot = cf - 0.16;
    for (const s of [-1, 1]) {
      bar(T, W, [xr, s * w, zs], [xr, s * w, zt], thick, paint); bar(T, W, [xr, s * w, zt], [xr, s * rw, zr], thick, paint);
      if (full) {
        bar(T, W, [foot, s * w, zs], [foot, s * w, zt - 0.04], thick, paint); bar(T, W, [foot, s * w, zt - 0.04], [xf, s * rw, zr], thick, paint);
        bar(T, W, [xf, s * rw, zr], [xr, s * rw, zr], thick, paint);
        bar(T, W, [foot, s * w, zs + 0.12], [xr, s * w, zt - 0.1], thick * 0.85, paint); bar(T, W, [foot, s * w, zt - 0.1], [xr, s * w, zs + 0.12], thick * 0.85, paint);
      }
      if (xr - cr > 0.5) bar(T, W, [xr, s * rw, zr], [cr + 0.2, s * w, zt - 0.06], thick * 0.9, paint);
    }
    bar(T, W, [xr, -rw, zr], [xr, rw, zr], thick, paint);
    bar(T, W, [xr, -w, zs + 0.05], [xr, rw, zr], thick * 0.85, paint);
    if (full) bar(T, W, [xf, -rw, zr], [xf, rw, zr], thick, paint);
  }
  if (tubes) skeleton(T, c, W, paint, shade, middle);
}

/** the frame under the panels fore and aft of the cab, and the machinery it carries */
function skeleton(T: Tris, c: Car, W: Put, paint: number, shade: (q: RGB) => RGB, middle: boolean) {
  const m = c.model, d = c.damage, hl = m.length / 2, zl = m.rideHeight + 0.08, zu = m.rideHeight + m.bodyHeight - 0.15, cf = m.cabinFront, cr = m.cabinRear;
  const wl = m.width / 2 - 0.36, wu = m.width / 2 - 0.3, nose = hl - 0.28, tail = -hl + 0.24;
  const run = (from: number, to: number, bays: number, dropTo: number) => {
    const x = (k: number) => from + ((to - from) * k) / bays, z = (k: number) => zu + ((dropTo - zu) * k) / bays;
    for (const s of [-1, 1]) {
      bar(T, W, [from, s * wl, zl], [to, s * wl, zl], 0.08, paint); bar(T, W, [from, s * wu, zu], [to, s * wu, dropTo], 0.08, paint);
      for (let k = 0; k <= bays; k++) { bar(T, W, [x(k), s * wl, zl], [x(k), s * wu, z(k)], 0.065, paint); if (k) bar(T, W, [x(k - 1), s * wl, zl], [x(k), s * wu, z(k)], 0.06, paint); }
    }
    for (let k = 0; k <= bays; k++) bar(T, W, [x(k), -wu, z(k)], [x(k), wu, z(k)], 0.065, paint);
    bar(T, W, [to, -wl, zl], [to, wl, zl], 0.08, paint);
  };
  // a load bed hides the back half until its bodywork is gone
  run(cf - 0.1, nose, 2, zu - m.noseDrop * 0.8); if (!d.attached('boot')) run(cr + 0.1, tail, 3, zu);
  for (const s of [-1, 1]) bar(T, W, [cf, s * wl, zl], [cr, s * wl, zl], 0.09, paint);

  const hot = (q: RGB, health: number): RGB => shade(d.fire > 0 ? [200, 96, 30] : mix([46, 34, 28], q, clamp(health, 0, 1)));
  const part = d.components(), block = pack(hot([146, 146, 150], d.engine)), blower = pack(hot([206, 208, 214], d.engine)), core = pack(hot([92, 116, 134], d.radiator)), cell = pack(hot([196, 40, 32], d.fuelTank));
  if (d.layout === 'tail') {
    // hung out of the back: block, fan on top, and a pipe from each side
    const x = Math.min(cr - 0.4, part.engine.x + 0.25), w = m.width / 1.5;
    T.box(W, x - 0.34 * w, x + 0.3 * w, -0.3 * w, 0.3 * w, zl + 0.02, zu + 0.08, block);
    T.box(W, x - 0.2 * w, x + 0.2 * w, -0.15 * w, 0.15 * w, zu + 0.08, zu + 0.24, blower);
    for (const s of [-1, 1]) { bar(T, W, [x, s * 0.3 * w, zl + 0.2], [x - 0.3, s * 0.42 * w, zl + 0.16], 0.07, blower); bar(T, W, [x - 0.3, s * 0.42 * w, zl + 0.16], [tail - 0.12, s * 0.3 * w, zu + 0.22], 0.09, blower); }
    T.box(W, cr - 0.1, cr - 0.02, -0.34 * w, 0.34 * w, zu + 0.12, zu + 0.46, core);
    T.box(W, cf + 0.12, cf + 0.4, -0.22, 0.22, zl, zl + 0.2, cell);
    return;
  }
  // low between the rails under the cockpit, or in the nose with room to work round it
  const z0 = middle ? m.rideHeight - 0.42 : zl + 0.02, z1 = middle ? m.rideHeight + 0.06 : zu - 0.12, x = middle ? part.engine.x : (cf + nose) / 2 - 0.1;
  T.box(W, x - 0.42, x + 0.42, -0.3, 0.3, z0, z1 - 0.06, block);
  T.box(W, x - 0.3, x + 0.3, -0.16, 0.16, z1 - 0.06, z1 + 0.04, blower);
  const xr = middle ? part.radiator.x - 0.45 : nose - 0.16;
  T.box(W, xr - 0.05, xr + 0.05, -0.42, 0.42, middle ? zl + 0.04 : zl, middle ? zu - 0.25 : zu - 0.14, core);
  const xf = middle ? part.fuel.x - 0.32 : cr - 0.5;
  T.box(W, xf - 0.16, xf + 0.16, -0.32, 0.32, zl, zl + 0.26, cell);
}
