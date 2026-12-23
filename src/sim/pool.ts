import type { Body, V3 } from './body';
import type { Car } from './car';
import type { Wheels } from './wheels';
import { Vec, clamp } from './vec';

/** Something thick or thin enough to drive into. All of it is what the stuff is like, never who is in it */
export interface Liquid {
  /** kg per cubic metre */
  heavy: number;
  /** what it takes to push it out of the way however slowly, N for each square metre of front: next to nothing for water */
  stiff: number;
  /** share of its pressure at speed that comes back as drag on whatever is square to it */
  drag: number;
  /** and the share that lifts what skims over it */
  lift: number;
  /** what is left of a tyre's grip on ground covered with it */
  slick: number;
  /** how well a tread paddles against it */
  paddle: number;
}
export const WATER: Liquid = { heavy: 1000, stiff: 0, drag: 0.55, lift: 0.13, slick: 0.85, paddle: 0.5 };
export const MUD: Liquid = { heavy: 1500, stiff: 9000, drag: 0.5, lift: 0.06, slick: 0.75, paddle: 0.45 };

/** A hollow with water or mud standing in it. How deep that is anywhere is down to the ground under it */
export interface Pool {
  of: 'water' | 'mud';
  poly: Vec[];
  /** least x and y, most x and y */
  box: [number, number, number, number];
  /** height of its surface */
  level: number;
}
export const pool = (of: Pool['of'], poly: Vec[], level: number): Pool => ({ of, poly, level, box: [Math.min(...poly.map((p) => p.x)), Math.min(...poly.map((p) => p.y)), Math.max(...poly.map((p) => p.x)), Math.max(...poly.map((p) => p.y))] });
export const LIQUIDS = { water: WATER, mud: MUD };
export const inPool = (q: Pool, x: number, y: number) => {
  if (x < q.box[0] || y < q.box[1] || x > q.box[2] || y > q.box[3]) return false;
  let on = false;
  for (let i = 0, j = q.poly.length - 1; i < q.poly.length; j = i++) { const a = q.poly[i], b = q.poly[j]; if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) on = !on; }
  return on;
};

const G = 9.81;
/** how deep something has to be before it has the whole push of what it is skimming on, m */
const FULL = 0.25;
/** the slope that skimming holds it back by: water is climbed, not just ridden on */
const CLIMB = 0.12;
/** how hard coming down flat on it is, against moving through it, and how much of that also sucks at what is pulled out */
const SLAM = 3, SUCK = 0.3;
/** share of the space a wheel or a hull takes up that keeps the liquid out */
const TIGHT = 0.35;
/** a flat front ploughs in where one that slopes up rides over */
const BLUFF = 0.3;
/** no more than this share of the speed a part has through it is taken in one step, however thick it is */
const MOST = 0.4;

/** how a vehicle is in it: added up over a frame by whoever wants to show it */
export interface Soak {
  pool: Pool;
  /** deepest part of it, m under the surface */
  deep: number;
  /** share of its weight carried by the liquid, and what is holding it back, N */
  borne: number; held: number;
  /** work being done on the liquid, W: what splashes */
  work: number;
}

interface Part { x: number; y: number; z: number; long: number; wide: number; tall: number; /** share of its front that meets the liquid here, the rest is behind another part */ front: number; rides: number; tread: number }

/** what of a vehicle can be under: every wheel or stretch of track, and its belly in six pieces */
function partsOf(c: Car, gear: Wheels): Part[] {
  const m = c.model, H = c.handling.cgHeight, axles = gear.spec.axles, belt = !!gear.spec.belt, parts: Part[] = [];
  const span = belt ? (Math.max(...axles.map((a) => a.x)) - Math.min(...axles.map((a) => a.x))) / (axles.length - 1) : 0;
  axles.forEach((ax, k) => [-1, 1].forEach((s, j) => {
    const i = k * 2 + j;
    if (c.damage.wheelOff[i]) return;
    parts.push({ x: ax.x, y: s * (ax.y + ax.out), z: (ax.up ?? 0) - H + (gear.comp[i] ?? 0), long: belt ? span : ax.radius * 1.4, wide: ax.width, tall: ax.radius * 2, front: belt ? 1 / axles.length : k ? 0.5 : 1, rides: 1, tread: i });
  }));
  const out = belt ? (axles[0].y + axles[0].out - axles[0].width / 2) * 2 : m.width, rides = m.monster?.bow ? 1 : BLUFF;
  for (const x of [0.33, 0, -0.33]) for (const y of [-0.25, 0.25]) parts.push({ x: x * m.length, y: y * out, z: m.rideHeight - H, long: m.length / 3, wide: out / 2, tall: m.bodyHeight, front: 1 / 3, rides, tread: -1 });
  return parts;
}

/**
 * Everything liquid does to a vehicle in one step. It is pushed aside, which holds the vehicle back; pushed down, which
 * lifts it the more the faster it goes and the more of it lies flat on the surface; and paddled against. Nothing here
 * knows a tank from a car: whether something skims, ploughs or bogs down is its weight against the size of what it rides
 * on. The weight that is lifted off its wheels is grip they no longer have. Returns null if it is not in any.
 */
export function wade(c: Car, body: Body, gear: Wheels, pools: Pool[], reach: number, dt: number): Soak | null {
  gear.buoy.fill(0);
  const { p } = body, near = pools.filter((q) => p[0] > q.box[0] - reach && p[1] > q.box[1] - reach && p[0] < q.box[2] + reach && p[1] < q.box[3] + reach && p[2] - reach < q.level);
  if (!near.length) return null;
  let soak: Soak | null = null;
  const flat = Math.hypot(body.F[0], body.F[1]) || 1, fx = body.F[0] / flat, fy = body.F[1] / flat, rows = gear.spec.axles.length * 2;
  for (const q of partsOf(c, gear)) {
    const r = body.out(q.x, q.y, q.z), x = p[0] + r[0], y = p[1] + r[1], on = near.find((o) => inPool(o, x, y));
    if (!on) continue;
    // upside down it is the other side of it that is lowest
    const deep = on.level - (p[2] + r[2]) + (body.Z[2] < 0 ? q.tall * -body.Z[2] : 0);
    if (deep <= 0) continue;
    const { heavy, stiff, drag, lift, paddle } = LIQUIDS[on.of], v = body.at(r), along = v[0] * fx + v[1] * fy, side = v[1] * fx - v[0] * fy, fast = Math.hypot(along, side);
    const area = q.long * q.wide, under = Math.min(deep, q.tall), wet = Math.min(1, deep / FULL), press = 0.5 * heavy;
    soak ??= { pool: on, deep: 0, borne: 0, held: 0, work: 0 };
    if (deep > soak.deep) { soak.deep = deep; soak.pool = on; }
    // up: what it floats, what it skims on, and what it lands on
    const skim = press * fast * fast * lift * q.rides * area * wet * Math.max(0, body.Z[2]), slam = press * v[2] * v[2] * (v[2] < 0 ? SLAM : -SLAM * SUCK) * area * wet;
    const up = heavy * G * area * under * TIGHT + skim + slam;
    // (it can stop something coming down, and no more than that)
    const lifted = Math.min(up * dt, (Math.max(0, -v[2]) + G * dt * 2) / body.give(r, [0, 0, 1]));
    body.push([0, 0, lifted], r);
    // (under a wheel that goes through its spring, so the spring has to take it up)
    if (q.tread >= 0) gear.buoy[q.tread] = lifted / dt;
    // back: each way it is going, by how much of a front it shows that way
    const back = (speed: number, front: number) => { const s = Math.abs(speed); return s < 1e-3 ? 0 : front * (press * drag * s * s + stiff * Math.min(1, s)); };
    const n: V3 = [fx, fy, 0], l: V3 = [-fy, fx, 0];
    const f = Math.min(back(along, q.wide * under * q.front * (q.rides < 1 ? 1 : 0.7)) + skim * CLIMB, (Math.abs(along) * MOST) / dt / body.give(r, n)), g = Math.min(back(side, q.long * under * 0.3), (Math.abs(side) * MOST) / dt / body.give(r, l));
    let push = -Math.sign(along) * f;
    if (q.tread >= 0) {
      // the tread throws it backwards. It cannot do more than the engine has to give
      const slip = gear.tread[q.tread] - along, most = (c.handling.enginePower * 1000 * Math.max(0.1, c.controls.throttle, c.controls.brake)) / rows / Math.max(3, Math.abs(gear.tread[q.tread]));
      push += clamp(Math.sign(slip) * press * paddle * slip * slip * area * 0.4 * wet, -most, most);
    }
    const s = -Math.sign(side) * g;
    // felt half way up the part of it that is under
    body.push([(fx * push - fy * s) * dt, (fy * push + fx * s) * dt, 0], [r[0], r[1], r[2] + under / 2]);
    soak.borne += lifted / dt / (c.mass * G); soak.held += f + g;
    soak.work += f * Math.abs(along) + g * Math.abs(side) + Math.max(0, slam) * -Math.min(0, v[2]);
  }
  return soak;
}

/** what is left of the grip on whatever is at the bottom */
export const slick = (s: Soak | null) => (s ? 1 + (LIQUIDS[s.pool.of].slick - 1) * clamp(s.deep / 0.15, 0, 1) : 1);
