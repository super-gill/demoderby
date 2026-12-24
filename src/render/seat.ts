import type { Car } from '../sim/car';
import { settled } from '../sim/squash';
import { clamp } from '../sim/vec';
import { roofOf, shover } from './carmesh';
import { P3, Tris } from './gl';
import { seatOf, wheelOf } from './inside';

/** Nearer than this to the driver's eyes and the camera would see through it, m. (Its front edge is at 5 cm, which is nearly 10 at the corners of the picture) */
export const TOO_NEAR = 0.1;
/** what is left alone, so that a little more damage does not put it through their face */
const ROOM = 0.14;

const sub = (a: P3, b: P3) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function toEdge(p: P3, a: P3, b: P3) {
  const d = sub(b, a), w = sub(p, a), t = clamp(dot(w, d) / (dot(d, d) || 1), 0, 1);
  return Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t);
}
/** from a point to a triangle */
function toFace(p: P3, [a, b, c]: P3[]) {
  const u = sub(b, a), v = sub(c, a), w = sub(p, a), uu = dot(u, u), uv = dot(u, v), vv = dot(v, v), wu = dot(w, u), wv = dot(w, v), k = uu * vv - uv * uv;
  if (k > 1e-12) {
    const s = (vv * wu - uv * wv) / k, t = (uu * wv - uv * wu) / k;
    if (s >= 0 && t >= 0 && s + t <= 1) return Math.hypot(w[0] - u[0] * s - v[0] * t, w[1] - u[1] * s - v[1] * t, w[2] - u[2] * s - v[2] * t);
  }
  return Math.min(toEdge(p, a, b), toEdge(p, b, c), toEdge(p, a, c));
}
/** the faces of a body with any of them within `r` of a point */
function facesNear(t: Tris, p: P3, r: number) {
  const out: P3[][] = [], f = t.f;
  for (let i = 0; i < t.n * 7; i += 21) {
    let near = true;
    for (let k = 0; k < 3 && near; k++) near = Math.min(f[i + k], f[i + 7 + k], f[i + 14 + k]) < p[k] + r && Math.max(f[i + k], f[i + 7 + k], f[i + 14 + k]) > p[k] - r;
    if (near) out.push([0, 7, 14].map((o) => [f[i + o], f[i + o + 1], f[i + o + 2]]));
  }
  return out;
}
/** how near the closest part of a body comes to a point, up to `r` */
export const clearance = (t: Tris, p: P3, r = 1) => facesNear(t, p, r).reduce((d, q) => Math.min(d, toFace(p, q)), r);

/** ways to lean, nearest to sitting up first */
const LEANS: P3[] = [];
for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) for (const y of [-0.12, 0, 0.12, 0.24, 0.36]) for (const z of [-0.6, -0.48, -0.36, -0.24, -0.12, 0]) LEANS.push([x, y, z]);
LEANS.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** a place in the cab, given from where the driver's eyes belong: moved with the seat by whatever has been done to it, and ducked under what is left of the roof */
function eyesAt(c: Car, [dx, dy, dz]: P3, shove = shover(c)): P3 {
  const m = c.model, seat = seatOf(m), waist = m.rideHeight + m.bodyHeight, q = shove({ x: seat.x + 0.1 + dx, y: seat.y + dy }), roof = roofOf(c);
  let z = settled(c, q.x, q.y, waist + m.cabinHeight * 0.52 + dz);
  for (const u of [-0.1, 0.15, 0.4]) for (const v of [-0.2, 0, 0.2]) z = Math.min(z, settled(c, q.x + u, q.y + v, roof) - 0.12);
  return [q.x, q.y, z];
}

/** Where the driver looks out from, in the car's own frame, given the body as it is drawn. They lean out of the way of anything that has been pushed in at them. Null once the cab is too flat to see out of over the dash */
export function eyesOf(c: Car, body: Tris): P3 | null {
  const shove = shover(c), up = eyesAt(c, [0, 0, 0], shove), near = facesNear(body, up, 1);
  const m = c.model, dash = shove({ x: m.cabinFront - 0.3, y: up[1] }), over = settled(c, dash.x, dash.y, m.rideHeight + m.bodyHeight - 0.05) + 0.08;
  let best = up, most = -1;
  for (const lean of LEANS) {
    const p = eyesAt(c, lean, shove);
    if (p[2] < over) continue;
    let d = 1;
    for (const f of near) if ((d = Math.min(d, toFace(p, f))) < most) break;
    if (d > most) { most = d; best = p; }
    if (d >= ROOM) break;
  }
  return most < TOO_NEAR ? null : best;
}

/** the spokes of the steering wheel, turned as far as the driver has it: the only thing in there that moves on its own */
export function drawSpokes(T: Tris, c: Car, W: (x: number, y: number, z: number) => P3) {
  const [x, y, z] = wheelOf(c.model), shove = shover(c), turn = c.steerAngle * 4, col = Tris.pack([30, 30, 32]);
  const at = (dx: number, dy: number, dz: number) => { const q = shove({ x: x + dx, y: y + dy }); return W(q.x, q.y, settled(c, q.x, q.y, z + dz)); };
  for (const a of [0, Math.PI, -Math.PI / 2]) { const t = a - turn; T.rod(at(0, 0, 0), at(Math.sin(t) * 0.07, Math.cos(t) * 0.18, Math.sin(t) * 0.16), 0.04, col); }
}
