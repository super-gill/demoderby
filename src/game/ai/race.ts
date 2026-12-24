import { Car } from '../../sim/car';
import { Arena } from '../../sim/arena';
import { ControlInput } from '../../sim/types';
import { Vec, clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { AIDriver, AIProfile } from './driver';

const G = 9.81;

/** Per-track, per-driver plan: racing line offsets and the speed it is safe to carry at each point. */
interface Plan {
  n: number;
  tx: Float32Array; ty: Float32Array; // unit tangent
  off: Float32Array; // the way round, metres left (+) of the centre line
  vmax: Float32Array; // corner speed limit after braking pass
}
/**
 * Share of what the tyres could do in a bend that a driver goes for. Past 0.96 they slide wide and lose more than they gain, so
 * nobody does: a better driver is one who gets nearer to it. `level` is how good everybody is, and skill is who is better than whom.
 */
const pace = (d: AIDriver) => 0.8 + 0.16 * clamp(d.level + (d.p.skill - 0.7) * 0.8, 0, 1);

const lines = new WeakMap<Vec[], Map<number, Float32Array>>();
/** The way round that bends least: wide, in to the inside of the bend, and wide again. Metres left (+) of the centre line */
function racingLine(line: Vec[], tx: Float32Array, ty: Float32Array, half: number): Float32Array {
  const kept = lines.get(line) ?? lines.set(line, new Map()).get(line)!, had = kept.get(half);
  if (had) return had;
  const n = line.length, off = new Float32Array(n), x = Float64Array.from(line, (p) => p.x), y = Float64Array.from(line, (p) => p.y);
  // each point goes where a springy rod held by the two on either side of it would, as far as the track lets it
  for (let k = 0; k < 6000; k++) for (let i = 0; i < n; i++) {
    const a = (i + n - 2) % n, b = (i + n - 1) % n, c = (i + 1) % n, d = (i + 2) % n;
    const wx = (4 * (x[b] + x[c]) - x[a] - x[d]) / 6 - line[i].x, wy = (4 * (y[b] + y[c]) - y[a] - y[d]) / 6 - line[i].y;
    const to = clamp(off[i] + (-wx * ty[i] + wy * tx[i] - off[i]) * 1.6, -half, half);
    off[i] = to; x[i] = line[i].x - ty[i] * to; y[i] = line[i].y + tx[i] * to;
  }
  kept.set(half, off);
  return off;
}
const plans = new WeakMap<AIDriver, { arena: Arena; tow: boolean; plan: Plan }>();

/** share of the usual grip a driver counts on with something on the back, which wants to go straight on */
const TOWING = 0.88;
/** and on tall soft springs, which let it lean and then slide */
const SPRUNG = 0.85;

function buildPlan(arena: Arena, me: Car, d: AIDriver): Plan {
  const line = arena.centerline!;
  const n = line.length;
  const tx = new Float32Array(n), ty = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tx[i] = (b.x - a.x) / l; ty[i] = (b.y - a.y) / l;
  }
  const off = racingLine(line, tx, ty, Math.max(1, (arena.trackWidth ?? 14) / 2 - 2.3));
  // grip this car can count on, and how close to it this driver dares to go
  const h = me.handling;
  // (a tall one goes up on two wheels before its tyres let go)
  const tips = (0.8 * (me.model.monster?.wheelY ?? me.model.width / 2 - 0.22)) / h.cgHeight;
  const mu = Math.min(Math.min(h.gripFront, h.gripRear) * arena.surfaceGrip, tips) * (me.model.monster ? SPRUNG : 1) * (me.towing ? TOWING : 1);
  // how tight it really is along that line, not along the middle of the track
  const at = (i: number) => { const k = (i + n) % n; return { x: line[k].x - ty[k] * off[k], y: line[k].y + tx[k] * off[k] }; };
  const vmax = new Float32Array(n), gap = new Float32Array(n), S = 4;
  for (let i = 0; i < n; i++) {
    const a = at(i - S), b = at(i), c = at(i + S), l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y), q = at(i + 1);
    const k = Math.abs(wrapAngle(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x))) / ((l1 + l2) / 2 || 1);
    gap[i] = Math.hypot(q.x - b.x, q.y - b.y);
    vmax[i] = Math.min(45, Math.sqrt((mu * G) / Math.max(k, 1e-4)) * pace(d));
  }
  // braking pass: you must be able to slow down for what is coming
  const decel = mu * G * 0.6;
  for (let pass = 0; pass < 2; pass++)
    for (let i = n - 1; i >= 0; i--) {
      const nx = vmax[(i + 1) % n];
      vmax[i] = Math.min(vmax[i], Math.sqrt(nx * nx + 2 * decel * gap[i]));
    }
  return { n, tx, ty, off, vmax };
}

function planFor(d: AIDriver, w: World, me: Car) {
  const c = plans.get(d);
  if (c && c.arena === w.arena && c.tow === !!me.towing) return c.plan;
  const plan = buildPlan(w.arena, me, d);
  plans.set(d, { arena: w.arena, tow: !!me.towing, plan });
  return plan;
}

/** lateral position of a car relative to the centre line at index i (m, + = left) */
function lateral(plan: Plan, w: World, c: Car) {
  const line = w.arena.centerline!;
  const p = line[c.trackIdx];
  return (c.pos.x - p.x) * -plan.ty[c.trackIdx] + (c.pos.y - p.y) * plan.tx[c.trackIdx];
}

/** how much further a car sticks out than an ordinary one, across the track and along it: a coach on its side of the road, or sideways over it */
function sprawl(plan: Plan, c: Car) {
  if (!c.extra) return { wide: 0, long: 0 };
  const f = c.forward, tx = plan.tx[c.trackIdx], ty = plan.ty[c.trackIdx];
  return { wide: c.extra * Math.abs(f.x * ty - f.y * tx) + c.halfW - 1, long: c.extra * Math.abs(f.x * tx + f.y * ty) };
}

/** metres of track from index a forward to index b */
const ahead = (a: number, b: number, n: number) => (((b - a) % n) + n) % n * 2;

export interface RaceOptions { crossover: boolean }

/**
 * Circuit racing: follows a racing line, brakes from a planned speed profile, overtakes slower cars,
 * controls wheelspin, recovers from spins and wrong-way. With `crossover`, it also reads traffic
 * coming through a figure 8 intersection and decides, by personality, whether to yield or go.
 */
export function makeRaceProfile(opts: RaceOptions): AIProfile {
  return {
    id: opts.crossover ? 'figure8' : 'race',
    drive(d: AIDriver, w: World, me: Car, dt: number): ControlInput {
      const line = w.arena.centerline;
      if (!line) return { throttle: 0, brake: 0, steer: 0, handbrake: false };
      const plan = planFor(d, w, me);
      const n = plan.n, p = d.p, m = d.mem;
      const idx = me.trackIdx;
      const speed = me.speed;
      const f = me.forward;
      const vF = me.vel.x * f.x + me.vel.y * f.y;
      const trackAng = Math.atan2(plan.ty[idx], plan.tx[idx]);
      const headingErr = wrapAngle(trackAng - me.angle);

      // --- recovery: backing out of a wall, or turning round after a spin ---
      if ((m.unstick ?? 0) > 0) {
        m.unstick -= dt;
        return m.unstickFwd ? { throttle: 1, brake: 0, steer: -m.unstickSteer, handbrake: false } : { throttle: 0, brake: 1, steer: m.unstickSteer, handbrake: false };
      }
      // whichever way it was trying to go is blocked, so try the other
      const backing = Math.abs(headingErr) > 2.0 && speed < 9;
      if (d.stuckCheck(me, dt, 1.2)) { m.unstick = 1.1; m.unstickFwd = backing ? 1 : 0; m.unstickSteer = headingErr > 0 ? -1 : 1; }
      if (backing) {
        // facing the wrong way: reverse-steer round (three-point turn)
        return { throttle: 0, brake: 1, steer: headingErr > 0 ? -1 : 1, handbrake: false };
      }

      // --- traffic: everyone near me, in track terms (metres along, metres across) ---
      const half = (w.arena.trackWidth ?? 14) / 2 - 1.8;
      const myLat = lateral(plan, w, me);
      const tX = plan.tx[idx], tY = plan.ty[idx];
      const myAlong = me.vel.x * tX + me.vel.y * tY;
      let laneShift = m.lane ?? 0;
      const lineAt = (k: number) => plan.off[(idx + Math.round(k / 2)) % n];
      // how much following distance this driver leaves: careful drivers a lot, brawlers very little
      const margin = (2.2 + Math.max(0, myAlong) * (0.12 + 0.3 * p.caution)) * (1.25 - p.aggression * 0.7);
      let capV = Infinity;
      let blocker: { lon: number; lat: number; along: number; wide: number } | undefined;
      let push = 0;
      const alongside: number[] = []; // lateral offsets of cars beside me
      for (const o of w.cars) {
        if (o === me || o === me.towing) continue;
        const fwd = ahead(idx, o.trackIdx, n), back = ahead(o.trackIdx, idx, n);
        let lon = fwd <= back ? fwd : -back, over = NaN;
        // stopped in the middle of the crossing, it is in this road as much as in its own
        if (opts.crossover && Math.abs(lon) > 40 && (o.wrecked || o.speed < 5)) for (let k = 1; k < 18; k++) {
          const q = (idx + k) % n, dx = o.pos.x - line[q].x, dy = o.pos.y - line[q].y;
          if (Math.abs(dx * plan.tx[q] + dy * plan.ty[q]) > 1.2 || Math.hypot(dx, dy) > half + 2) continue;
          lon = k * 2; over = dy * plan.tx[q] - dx * plan.ty[q]; break;
        }
        if (lon < -8 || lon > 40) continue;
        const crossing = !Number.isNaN(over), oLat = crossing ? over : lateral(plan, w, o), { wide, long } = crossing ? { wide: 1.2, long: 0 } : sprawl(plan, o), reach = long + me.extra;
        const oAlong = crossing ? 0 : o.wrecked ? 0 : o.vel.x * plan.tx[o.trackIdx] + o.vel.y * plan.ty[o.trackIdx];
        if (Math.abs(lon) < 6 + reach) {
          const dLat = oLat - myLat;
          if (Math.abs(dLat) < 4 + wide) alongside.push(dLat);
          // give a car beside me some room instead of leaning on it
          if (Math.abs(dLat) < 3.4 + wide && Math.abs(lon) < 5 + reach) push -= Math.sign(dLat || 1) * (3.4 + wide - Math.abs(dLat)) * (1 - p.aggression * 0.6);
        }
        if (lon <= 1) continue;
        // where will I be across the track when I get there?
        const myThere = myLat + (clamp(lineAt(lon) + laneShift, -half, half) - myLat) * Math.min(1, lon / 12);
        if (Math.abs(oLat - myThere) > 2.3 + wide) continue;
        const closing = myAlong - oAlong;
        if (!blocker || lon < blocker.lon) blocker = { lon, lat: oLat, along: oAlong, wide };
        // stay behind until there is a way round: speed that closes the gap down to my margin and no further
        if (closing > -0.5) capV = Math.min(capV, Math.max(0, oAlong + (lon - reach - margin) * 0.7));
      }

      // --- lane choice: racing line, shifted to pass whatever is in the way ---
      let wantShift = 0;
      if (blocker && blocker.along < myAlong + 2) {
        const lineHere = lineAt(blocker.lon);
        const roomL = half - blocker.lat, roomR = blocker.lat + half; // + lateral is left
        const side = roomL >= roomR ? 1 : -1;
        const room = side > 0 ? roomL : roomR;
        // don't swing into a car already beside me on that side
        const sideTaken = alongside.some((dl) => Math.sign(dl) === side);
        const brawler = p.aggression > 0.82;
        if (room > 2.6 + blocker.wide && !sideTaken && !brawler) {
          wantShift = clamp(blocker.lat + side * (3.6 + blocker.wide) - lineHere, -half * 2, half * 2);
          // a clear run past means I need not slow for it
          if (blocker.lon > margin * 0.6) capV = Math.max(capV, blocker.along + 3);
        }
      }
      wantShift += push;
      laneShift += (wantShift - laneShift) * Math.min(1, dt * 2);
      m.lane = laneShift;

      // --- steering: pure pursuit to a point on the line ahead ---
      const look = 5 + speed * 0.42;
      const j = (idx + Math.max(2, Math.round(look / 2))) % n;
      const offJ = clamp(plan.off[j] + laneShift, -half, half);
      const tgx = line[j].x - plan.ty[j] * offJ, tgy = line[j].y + plan.tx[j] * offJ;
      const want = Math.atan2(tgy - me.pos.y, tgx - me.pos.x);
      const noise = (d.rng.next() - 0.5) * 0.25 * (1 - p.consistency);
      let steer = clamp(wrapAngle(want - me.angle) * 2.2 + noise, -1, 1);

      // --- speed: read the planned limit a little ahead (reaction time shrinks with skill) ---
      const react = Math.round((0.35 - p.skill * 0.25) * speed / 2) + 1;
      let vt = Infinity;
      for (let k = react; k < react + 6; k++) vt = Math.min(vt, plan.vmax[(idx + k) % n]);
      // learn this car's real limit: a solo brush with the wall means I was carrying too much speed
      m.pace = m.pace ?? 1;
      if (me.sinceContact < dt * 1.5 && !w.cars.some((o) => o !== me && o !== me.towing && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < 6)) {
        if ((m.wallCool ?? 0) <= 0) { m.pace = Math.max(0.78, m.pace * (0.95 - (1 - p.skill) * 0.02)); m.wallCool = 1.5; }
      }
      m.wallCool = (m.wallCool ?? 0) - dt;
      m.pace = Math.min(1, m.pace + dt * 0.0015);
      vt *= m.pace;
      vt = Math.min(vt, capV);
      // damaged cars are driven with more respect by the careful
      vt *= 1 - (1 - me.damage.condition) * p.caution * 0.12;

      // --- figure 8 crossover: time the gap or go for it ---
      if (opts.crossover && w.arena.crossings) {
        for (const x of w.arena.crossings) {
          const myA = ahead(idx, x.a, n), myB = ahead(idx, x.b, n);
          const mine = Math.min(myA, myB);
          if (mine > 55 || mine < 2) continue;
          const theirIdx = myA < myB ? x.b : x.a; // traffic arrives on the other branch
          const tMe = mine / Math.max(speed, 6);
          let danger = 0;
          for (const o of w.cars) {
            if (o === me || o === me.towing || o.wrecked) continue;
            const dO = ahead(o.trackIdx, theirIdx, n);
            // the back half of a coach is still in the way after its middle has gone through
            if (o.extra && ahead(theirIdx, o.trackIdx, n) < o.halfL + 1 && tMe < 1.5) danger = 1;
            if (dO > 70 || dO < 1) continue;
            const tO = dO / Math.max(o.speed, 6);
            // whoever gets there first goes first. If both gave way they would both be standing in it. A long one takes a while to get through
            const gap = tMe - tO - (2 * (o.extra + me.extra)) / Math.max(o.speed, 6);
            if (tO < tMe && gap < 0.9 + p.caution * 0.6 && tO < 4) danger = Math.max(danger, 1 - Math.max(0, gap));
          }
          if (danger > 0 && (me.extra || p.caution > p.aggression * 0.9)) {
            // let them through: aim to arrive late
            vt = Math.min(vt, speed * (0.55 + 0.3 * (1 - danger)));
          }
        }
      }

      let throttle = clamp((vt - speed) / 1.5 + 0.35, 0, 1), brake = speed > vt + 0.7 ? clamp((speed - vt) / 5, 0.15, 1) : 0;
      if (brake) throttle = 0;
      const vR = me.vel.x * -f.y + me.vel.y * f.x;
      const beta = Math.abs(Math.atan2(vR, Math.max(Math.abs(vF), 1)));
      // (a slide builds instead of settling by itself, so it is caught early)
      const loose = 0.15, h = me.handling;
      // no more power than the driven tyres have left over from cornering
      const lat = (Math.abs(me.angVel) * speed) / (Math.min(h.gripFront, h.gripRear) * w.arena.surfaceGrip * G);
      const share = h.drive === 'AWD' ? 1 : h.drive === 'RWD' ? 1 - h.cgFront + 0.06 : h.cgFront - 0.06, pull = Math.min(h.maxDriveForce, (h.enginePower * 1000) / Math.max(speed, 1));
      const spare = (1.1 * h.gripRear * w.arena.surfaceGrip * me.mass * G * share * Math.sqrt(Math.max(0.05, 1 - Math.min(1, lat) ** 2))) / pull;
      throttle = Math.min(throttle, spare);
      if (beta > loose + 0.1) throttle *= 0.5;
      // catch a slide: steer toward where the car is actually going (beta > 0 = sliding to its left)
      const slide = Math.atan2(vR, Math.max(Math.abs(vF), 1));
      if (beta > loose && speed > 5) {
        const k = clamp((beta - loose) / 0.4, 0, 1) * (0.4 + 0.4 * p.skill);
        steer = clamp(steer * (1 - k) + clamp(slide * 1.6, -1, 1) * k, -1, 1);
      }
      // overheating: everyone lifts before the engine cooks, careful drivers earlier
      const hot = me.damage.temp - (104 - p.caution * 8);
      if (hot > 0) throttle *= clamp(1 - hot / 18, 0.3, 1);
      return { throttle, brake, steer, handbrake: false };
    },
  };
}

export const RaceProfile = makeRaceProfile({ crossover: false });
export const Figure8Profile = makeRaceProfile({ crossover: true });
