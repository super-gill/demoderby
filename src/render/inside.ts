import type { Car } from '../sim/car';
import { folded } from '../sim/squash';
import type { CarModel } from '../sim/data';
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
 * A tube of a frame. It is straight from joint to joint, and it does not get any shorter: with its ends pushed together it
 * kinks in the middle, and past that, or pulled, it snaps and leaves its two ends. `light` ones, the bracing, also go
 * where the bodywork has been folded right down on them, more of them the more the frame has been through.
 */
function tube(T: Tris, c: Car, W: Put, a: P3, b: P3, width: number, col: number, light = false) {
  const A = W(a[0], a[1], a[2]), B = W(b[0], b[1], b[2]), long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), now = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), r = now / long;
  const sq = c.damage.squash, fold = light && sq ? folded(Math.min(sq.bodyAt(a[0], a[1]), sq.bodyAt(b[0], b[1]))) : 0;
  const at = (t: number, dy: number, dz: number): P3 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + dy, A[2] + (B[2] - A[2]) * t + dz];
  // away from the middle of the vehicle if it runs along the side, down if it runs across
  const side = Math.sign(A[1] + B[1]) * (Math.abs(b[1] - a[1]) > Math.abs(a[1]) ? 0 : 1);
  if (r < 0.55 || r > 1.3 || fold * (1 - clamp(c.damage.chassis, 0, 1)) > 0.3) {
    const out = Math.min(0.09, long * 0.12);
    T.rod(A, at(0.36, side * out, -out), width, col); T.rod(B, at(0.7, side * out * 0.3, -out * 0.4), width, col);
  } else if (r < 0.92 || fold > 0.8) {
    const out = Math.min(0.13, Math.max(0.05, Math.sqrt(Math.max(0, long * long - now * now)) * 0.4)), M = at(0.5, side * out, side ? 0 : -out);
    T.rod(A, M, width, col); T.rod(M, B, width, col);
  } else T.rod(A, B, width, col);
}

/** where the driver sits: behind the wheel, or in the middle of a monster truck */
export function seatOf(m: CarModel) {
  const cf = m.cabinFront, cr = m.cabinRear, w = m.width / 2 - m.shoulder - m.cabinInset - 0.12;
  return { x: m.bus ? cf - 0.95 : clamp((cf - m.rakeFront * 0.5 + cr) / 2 + 0.05, cr + 0.5, cf - 0.9), y: m.monster && !m.monster.light ? 0 : -w * 0.5 };
}
/** and the middle of the steering wheel */
export const wheelOf = (m: CarModel): P3 => { const s = seatOf(m); return [Math.min(s.x + 0.52, m.cabinFront - 0.5), s.y, m.rideHeight + m.bodyHeight - 0.02]; };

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
  const middle = !!m.monster && !m.monster.light, { x: sx, y: sy } = seatOf(m);
  const stripped = !!L.stripped;

  // --- dash and wheel ---
  box(cf - 0.4, cf - 0.14, -w + 0.02, w - 0.02, zt - 0.24, zt - 0.05, dash);
  const hub = wheelOf(m), rim = Array.from({ length: 18 }, (_, k) => { const t = (k / 18) * Math.PI * 2; return [hub[0] + Math.sin(t) * 0.07, sy + Math.cos(t) * 0.18, hub[2] + Math.sin(t) * 0.16]; });
  // (each a touch longer than it need be, so no light shows through the joints)
  rim.forEach((p, k) => { const q = rim[(k + 1) % 18], on = (t: number) => W(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); T.rod(on(-0.06), on(1.06), 0.035, dark); });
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
    const rod = (a: P3, b: P3, width: number, col: number) => (tubes ? tube(T, c, W, a, b, width, col) : bar(T, W, a, b, width, col));
    const thick = tubes ? 0.085 : 0.06, rw = w - m.tumble, zr = top + 0.02, xr = Math.max(cr + m.rakeRear + 0.08, sx - 0.42), xf = Math.max(xr + 0.25, cf - m.rakeFront - 0.06), foot = cf - 0.16;
    for (const s of [-1, 1]) {
      rod([xr, s * w, zs], [xr, s * w, zt], thick, paint); rod([xr, s * w, zt], [xr, s * rw, zr], thick, paint);
      if (full) {
        rod([foot, s * w, zs], [foot, s * w, zt - 0.04], thick, paint); rod([foot, s * w, zt - 0.04], [xf, s * rw, zr], thick, paint);
        rod([xf, s * rw, zr], [xr, s * rw, zr], thick, paint);
        rod([foot, s * w, zs + 0.12], [xr, s * w, zt - 0.1], thick * 0.85, paint); rod([foot, s * w, zt - 0.1], [xr, s * w, zs + 0.12], thick * 0.85, paint);
      }
      if (xr - cr > 0.5) rod([xr, s * rw, zr], [cr + 0.2, s * w, zt - 0.06], thick * 0.9, paint);
    }
    rod([xr, -rw, zr], [xr, rw, zr], thick, paint);
    rod([xr, -w, zs + 0.05], [xr, rw, zr], thick * 0.85, paint);
    if (full) rod([xf, -rw, zr], [xf, rw, zr], thick, paint);
  }
  if (tubes) skeleton(T, c, W, paint, shade, middle);
}

/** the frame under the panels fore and aft of the cab, and the machinery it carries */
function skeleton(T: Tris, c: Car, W: Put, paint: number, shade: (q: RGB) => RGB, middle: boolean) {
  const m = c.model, d = c.damage, hl = m.length / 2, zl = m.rideHeight + 0.08, zu = m.rideHeight + m.bodyHeight - 0.15, cf = m.cabinFront, cr = m.cabinRear;
  const wl = m.width / 2 - 0.36, wu = m.width / 2 - 0.3, nose = hl - 0.28, tail = -hl + 0.24;
  const run = (from: number, to: number, bays: number, dropTo: number) => {
    const x = (k: number) => from + ((to - from) * k) / bays, z = (k: number) => zu + ((dropTo - zu) * k) / bays;
    for (const s of [-1, 1]) for (let k = 0; k <= bays; k++) {
      const low: P3 = [x(k), s * wl, zl], high: P3 = [x(k), s * wu, z(k)];
      tube(T, c, W, low, high, 0.065, paint);
      if (!k) continue;
      const was: P3 = [x(k - 1), s * wl, zl];
      tube(T, c, W, was, low, 0.08, paint); tube(T, c, W, [x(k - 1), s * wu, z(k - 1)], high, 0.08, paint); tube(T, c, W, was, high, 0.06, paint, true);
    }
    for (let k = 0; k <= bays; k++) tube(T, c, W, [x(k), -wu, z(k)], [x(k), wu, z(k)], 0.065, paint);
    tube(T, c, W, [to, -wl, zl], [to, wl, zl], 0.08, paint);
  };
  // a load bed hides the back half until its bodywork is gone
  run(cf - 0.1, nose, 2, zu - m.noseDrop * 0.8); if (!d.attached('boot')) run(cr + 0.1, tail, 3, zu);
  for (const s of [-1, 1]) tube(T, c, W, [cf, s * wl, zl], [cr, s * wl, zl], 0.09, paint);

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
