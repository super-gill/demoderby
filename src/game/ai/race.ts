import { Car } from '../../sim/car';
import { Arena } from '../../sim/arena';
import { ControlInput } from '../../sim/types';
import { clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { AIDriver, AIProfile } from './driver';

const G = 9.81;

/** Per-track, per-driver plan: racing line offsets and the speed it is safe to carry at each point. */
interface Plan {
  n: number;
  tx: Float32Array; ty: Float32Array; // unit tangent
  off: Float32Array; // racing line, metres left (+) of the centre line
  vmax: Float32Array; // corner speed limit after braking pass
}
const plans = new WeakMap<AIDriver, { arena: Arena; plan: Plan }>();

function buildPlan(arena: Arena, me: Car, d: AIDriver): Plan {
  const line = arena.centerline!;
  const n = line.length;
  const tx = new Float32Array(n), ty = new Float32Array(n), kap = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tx[i] = (b.x - a.x) / l; ty[i] = (b.y - a.y) / l;
  }
  // signed curvature over a few metres: + means turning toward the left normal (-ty, tx)
  const span = 3;
  for (let i = 0; i < n; i++) {
    const a = (i + n - span) % n, b = (i + span) % n;
    const turn = wrapAngle(Math.atan2(ty[b], tx[b]) - Math.atan2(ty[a], tx[a]));
    kap[i] = turn / (span * 2 * 2);
  }
  const smooth = (src: Float32Array, r: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) s += src[(i + k + n) % n]; out[i] = s / (2 * r + 1); }
    return out;
  };
  const ks = smooth(kap, 4);
  // racing line: apex on the inside of bends, swing wide before and after (the smoothing spreads it)
  const half = (arena.trackWidth ?? 14) / 2 - 2.3;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = clamp(ks[i] * 90, -1, 1) * half;
  const off = smooth(raw, 7);
  // grip this car can count on, and how close to it this driver dares to go
  const h = me.handling;
  const mu = Math.min(h.gripFront, h.gripRear) * arena.surfaceGrip * 0.92;
  const pace = 0.74 + d.p.skill * 0.22;
  const vmax = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // the racing line opens the corner up: effective radius grows with the offset swing
    const k = Math.abs(ks[i]) / (1 + Math.abs(off[i]) * 0.04);
    vmax[i] = Math.min(36, Math.sqrt((mu * G) / Math.max(k, 1e-4)) * pace);
  }
  // braking pass: you must be able to slow down for what is coming
  const decel = mu * G * (0.55 + d.p.skill * 0.2);
  for (let pass = 0; pass < 2; pass++)
    for (let i = n - 1; i >= 0; i--) {
      const nx = vmax[(i + 1) % n];
      vmax[i] = Math.min(vmax[i], Math.sqrt(nx * nx + 2 * decel * 2));
    }
  return { n, tx, ty, off, vmax };
}

function planFor(d: AIDriver, w: World, me: Car) {
  const c = plans.get(d);
  if (c && c.arena === w.arena) return c.plan;
  const plan = buildPlan(w.arena, me, d);
  plans.set(d, { arena: w.arena, plan });
  return plan;
}

/** lateral position of a car relative to the centre line at index i (m, + = left) */
function lateral(plan: Plan, w: World, c: Car) {
  const line = w.arena.centerline!;
  const p = line[c.trackIdx];
  return (c.pos.x - p.x) * -plan.ty[c.trackIdx] + (c.pos.y - p.y) * plan.tx[c.trackIdx];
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
        return { throttle: 0, brake: 1, steer: m.unstickSteer, handbrake: false };
      }
      if (d.stuckCheck(me, dt, 1.2)) { m.unstick = 1.1; m.unstickSteer = headingErr > 0 ? -1 : 1; }
      if (Math.abs(headingErr) > 2.0 && speed < 9) {
        // facing the wrong way: reverse-steer round (three-point turn)
        return { throttle: 0, brake: 1, steer: headingErr > 0 ? -1 : 1, handbrake: false };
      }

      // --- lane choice: racing line, shifted to pass slower cars ---
      let laneShift = m.lane ?? 0;
      let wantShift = 0;
      let blocker: Car | undefined, blockGap = Infinity;
      for (const o of w.cars) {
        if (o === me || o.wrecked) continue;
        const gap = ahead(idx, o.trackIdx, n);
        if (gap > 0 && gap < 18 && gap < blockGap) {
          const dHead = Math.abs(wrapAngle(o.angle - me.angle));
          if (dHead < 1.2) { blocker = o; blockGap = gap; }
        }
      }
      const half = (w.arena.trackWidth ?? 14) / 2 - 1.8;
      if (blocker && blocker.speed < speed + 1.5) {
        const theirLat = lateral(plan, w, blocker);
        // aggressive drivers keep their line and lean on people; others pick the roomier side
        if (p.aggression < 0.75 || d.rng.next() > 0.6) {
          const lineHere = plan.off[(idx + 4) % n];
          const side = theirLat > lineHere ? -1 : 1;
          wantShift = clamp(theirLat + side * 3.6 - lineHere, -half * 2, half * 2);
        }
      }
      laneShift += (wantShift - laneShift) * Math.min(1, dt * 1.5);
      m.lane = laneShift;

      // --- steering: pure pursuit to a point on the line ahead ---
      const look = 5 + speed * 0.42;
      const j = (idx + Math.max(2, Math.round(look / 2))) % n;
      const offJ = clamp(plan.off[j] + laneShift, -half, half);
      const tgx = line[j].x - plan.ty[j] * offJ, tgy = line[j].y + plan.tx[j] * offJ;
      const want = Math.atan2(tgy - me.pos.y, tgx - me.pos.x);
      const noise = (d.rng.next() - 0.5) * 0.25 * (1 - p.consistency);
      let steer = clamp(wrapAngle(want - me.angle) * (1.6 + p.skill * 0.8) + noise, -1, 1);

      // --- speed: read the planned limit a little ahead (reaction time shrinks with skill) ---
      const react = Math.round((0.35 - p.skill * 0.25) * speed / 2) + 1;
      let vt = Infinity;
      for (let k = react; k < react + 6; k++) vt = Math.min(vt, plan.vmax[(idx + k) % n]);
      if (blocker && wantShift === 0 && p.aggression < 0.5) vt = Math.min(vt, blocker.speed + 1);
      // damaged cars are driven with more respect by the careful
      vt *= 1 - (1 - me.damage.condition) * p.caution * 0.25;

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
            if (o === me || o.wrecked) continue;
            const dO = ahead(o.trackIdx, theirIdx, n);
            if (dO > 70 || dO < 1) continue;
            const tO = dO / Math.max(o.speed, 6);
            if (Math.abs(tO - tMe) < 0.9 + p.caution * 0.6 && tO < 4) danger = Math.max(danger, 1 - Math.abs(tO - tMe));
          }
          if (danger > 0 && p.caution > p.aggression * 0.9) {
            // let them through: aim to arrive late
            vt = Math.min(vt, speed * (0.55 + 0.3 * (1 - danger)));
          }
        }
      }

      let throttle = 0, brake = 0;
      if (speed < vt - 1) throttle = 1;
      else if (speed < vt + 0.5) throttle = 0.45;
      else brake = clamp((speed - vt) / 6, 0.15, 1);
      // throttle control: ease off when the rear lights up or the car is sideways
      const rearSpin = Math.max(me.wheels[2].spin, me.wheels[3].spin);
      const vR = me.vel.x * -f.y + me.vel.y * f.x;
      const beta = Math.abs(Math.atan2(vR, Math.max(Math.abs(vF), 1)));
      if (rearSpin > 0.25 || beta > 0.35) throttle *= 0.35 + 0.4 * (1 - p.skill);
      if (beta > 0.6) steer = clamp(steer - Math.sign(vR) * 0.4 * p.skill, -1, 1);
      // overheating: careful drivers nurse it
      if (me.damage.temp > 112) throttle *= 1 - p.caution * 0.4;
      return { throttle, brake, steer, handbrake: false };
    },
  };
}

export const RaceProfile = makeRaceProfile({ crossover: false });
export const Figure8Profile = makeRaceProfile({ crossover: true });
