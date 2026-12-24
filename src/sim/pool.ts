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
  /** how far its surface is out of level, m: chop on water, lumps in mud. What skims feels every one of them */
  chop: number;
}
export const WATER: Liquid = { heavy: 1000, stiff: 0, drag: 0.55, lift: 0.13, slick: 0.85, paddle: 0.5, chop: 0.08 };
export const MUD: Liquid = { heavy: 1500, stiff: 9000, drag: 0.5, lift: 0.06, slick: 0.75, paddle: 0.45, chop: 0.12 };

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
/** share of the space a hull or a stretch of track takes up that keeps the liquid out, and a tyre, which holds all of its air in: the rest of it is the gaps between its cleats, and what it weighs */
const TIGHT = 0.35, SEALED = 0.75;
/** a flat front ploughs in where one that slopes up rides over */
const BLUFF = 0.3;
/** no more than this share of the speed a part has through it is taken in one step, however thick it is */
const MOST = 0.4;
/** share of what a round tyre throws aside that ends up under it and not beside it */
const UNDER = 0.6;
/** the lie of the lumps in a surface at a point, -1 to 1: a few metres from one to the next, whichever way they are crossed */
const lumps = (x: number, y: number) => (Math.sin(x * 0.95 + Math.sin(y * 0.6)) + Math.sin(y * 0.95 + Math.sin(x * 0.6))) / 2;
/** how far the surface of a pool is above its level at a point, m */
export const chop = (q: Pool, x: number, y: number) => LIQUIDS[q.of].chop * lumps(x, y);

/** how a vehicle is in it: added up over a frame by whoever wants to show it */
export interface Soak {
  pool: Pool;
  /** deepest part of it, m under the surface */
  deep: number;
  /** share of its weight carried by the liquid, and what is holding it back, N */
  borne: number; held: number;
  /** and how hard it is being thrown up by meeting it at speed, as a share of its weight */
  slap: number;
  /** work being done on the liquid, W: what splashes */
  work: number;
}

interface Part { x: number; y: number; z: number; long: number; wide: number; tall: number; /** share of its front that meets the liquid here, the rest is behind another part */ front: number; rides: number; tread: number; /** of a wheel, m: what is not round has none */ round: number }

/** what of a vehicle can be under: every wheel or stretch of track, and its belly in six pieces */
function partsOf(c: Car, gear: Wheels): Part[] {
  const m = c.model, H = c.handling.cgHeight, axles = gear.spec.axles, belt = !!gear.spec.belt, parts: Part[] = [];
  const span = belt ? (Math.max(...axles.map((a) => a.x)) - Math.min(...axles.map((a) => a.x))) / (axles.length - 1) : 0;
  axles.forEach((ax, k) => [-1, 1].forEach((s, j) => {
    const i = k * 2 + j;
    if (c.damage.wheelOff[i]) return;
    parts.push({ x: ax.x, y: s * (ax.y + ax.out), z: (ax.up ?? 0) - H + (gear.comp[i] ?? 0), long: belt ? span : ax.radius * 1.4, wide: ax.width, tall: ax.radius * 2, front: belt ? 1 / axles.length : k ? 0.5 : 1, rides: 1, tread: i, round: belt ? 0 : ax.radius });
  }));
  const out = belt ? (axles[0].y + axles[0].out - axles[0].width / 2) * 2 : m.width, rides = m.monster?.bow ? 1 : BLUFF;
  for (const x of [0.33, 0, -0.33]) for (const y of [-0.25, 0.25]) parts.push({ x: x * m.length, y: y * out, z: m.rideHeight - H, long: m.length / 3, wide: out / 2, tall: m.bodyHeight, front: 1 / 3, rides, tread: -1, round: 0 });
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
  const flat = Math.hypot(body.F[0], body.F[1]) || 1, ahead = body.F[0] / flat, across = body.F[1] / flat, rows = gear.spec.axles.length * 2;
  for (const q of partsOf(c, gear)) {
    const r = body.out(q.x, q.y, q.z), x = p[0] + r[0], y = p[1] + r[1], on = near.find((o) => inPool(o, x, y));
    if (!on) continue;
    // upside down it is the other side of it that is lowest
    const deep = on.level + chop(on, x, y) - (p[2] + r[2]) + (body.Z[2] < 0 ? q.tall * -body.Z[2] : 0);
    if (deep <= 0) continue;
    // (a wheel that is steered goes, paddles and drags the way it is pointing, which is all there is to steer by when it floats)
    const st = q.tread >= 0 ? gear.steered[q.tread] : 0, cs = Math.cos(st), sn = Math.sin(st), fx = ahead * cs - across * sn, fy = across * cs + ahead * sn;
    const { heavy, stiff, drag, lift, paddle } = LIQUIDS[on.of], v = body.at(r), along = v[0] * fx + v[1] * fy, side = v[1] * fx - v[0] * fy, fast = Math.hypot(along, side);
    const area = q.long * q.wide, under = Math.min(deep, q.tall), wet = Math.min(1, deep / FULL), press = 0.5 * heavy;
    soak ??= { pool: on, deep: 0, borne: 0, held: 0, slap: 0, work: 0 };
    if (deep > soak.deep) { soak.deep = deep; soak.pool = on; }
    // up: what it floats, what it skims on, and what it lands on
    const skim = press * fast * fast * lift * q.rides * area * wet * Math.max(0, body.Z[2]), slam = press * v[2] * v[2] * (v[2] < 0 ? SLAM : -SLAM * SUCK) * area * wet;
    // A round tyre only meets it square on once it is in up to the axle. Until then the front of the tyre slopes, and
    // what it throws out of the way it throws down as much as forwards: the faster it goes the higher it rides, until it skips
    const cos = q.round ? clamp(1 - under / q.round, -1, 1) : 0, face = press * drag * along * along * q.round * q.wide * q.front;
    const ride = (UNDER * face * (1 - cos * cos) ** 1.5 * Math.max(0, body.Z[2])) / 3, plough = face * (2 / 3 - cos + cos ** 3 / 3);
    // (of something round, what is under is a slice off the bottom of a circle)
    const space = q.round ? q.round ** 2 * (Math.acos(cos) - cos * Math.sqrt(1 - cos * cos)) * q.wide * SEALED : area * under * TIGHT;
    const up = heavy * G * space + skim + slam + ride;
    // (it can stop something coming down, and no more than that; a wheel it can only push at as hard as its spring pushes back)
    const lifted = Math.min(up * dt, q.tread >= 0 ? gear.bears(q.tread, -v[2]) * dt : (Math.max(0, -v[2]) + G * dt * 2) / body.give(r, [0, 0, 1]));
    // What presses on something round presses on its axle, and what presses on something flat presses square to it, past the
    // middle of the body. Pushed straight up from the bottom instead, anything that leaned would be tipped right over
    const { Z } = body, rise = q.round || Math.max(0, -q.z), mid: V3 = [r[0] + Z[0] * rise, r[1] + Z[1] * rise, r[2] + Z[2] * rise];
    body.push([0, 0, lifted], mid);
    // (under a wheel that goes through its spring, so the spring has to take it up)
    if (q.tread >= 0) gear.buoy[q.tread] = lifted / dt;
    // back: each way it is going, by how much of a front it shows that way
    const back = (speed: number, front: number) => { const s = Math.abs(speed); return s < 1e-3 ? 0 : front * (press * drag * s * s + stiff * Math.min(1, s)); };
    const front = q.round ? plough + q.front * q.wide * under * stiff * Math.min(1, Math.abs(along)) : back(along, q.wide * under * q.front * (q.rides < 1 ? 1 : 0.7));
    const n: V3 = [fx, fy, 0], l: V3 = [-fy, fx, 0];
    const f = Math.min(front + skim * CLIMB, (Math.abs(along) * MOST) / dt / body.give(r, n)), g = Math.min(back(side, q.long * under * 0.3), (Math.abs(side) * MOST) / dt / body.give(r, l));
    let push = -Math.sign(along) * f;
    if (q.tread >= 0) {
      // the tread throws it backwards. It cannot do more than the engine has to give
      const slip = gear.tread[q.tread] - along, most = (c.handling.enginePower * 1000 * Math.max(0.1, c.controls.throttle, c.controls.brake)) / rows / Math.max(3, Math.abs(gear.tread[q.tread]));
      push += clamp(Math.sign(slip) * press * paddle * slip * slip * area * 0.4 * wet, -most, most);
    }
    const s = -Math.sign(side) * g;
    // felt half way up the part of it that is under, or by the axle of something round
    body.push([(fx * push - fy * s) * dt, (fy * push + fx * s) * dt, 0], q.round ? mid : [r[0], r[1], r[2] + under / 2]);
    soak.borne += lifted / dt / (c.mass * G); soak.held += f + g; soak.slap += Math.min(lifted / dt, Math.max(0, up - heavy * G * space)) / (c.mass * G);
    soak.work += (f + ride) * Math.abs(along) + g * Math.abs(side) + Math.max(0, slam) * -Math.min(0, v[2]);
  }
  return soak;
}

/** what is left of the grip on whatever is at the bottom */
export const slick = (s: Soak | null) => (s ? 1 + (LIQUIDS[s.pool.of].slick - 1) * clamp(s.deep / 0.15, 0, 1) : 1);
