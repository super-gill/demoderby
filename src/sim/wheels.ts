import { Body, V3, cross3, dot3, unit3 } from './body';
import type { Car } from './car';
import type { Solid } from './solid';
import { Handling } from './types';
import { clamp, lerp } from './vec';

const G = 9.81, DEG = Math.PI / 180;

/** One axle: a pair of wheels. A vehicle can have any number of them, front to back. */
export interface Axle {
  /** ahead of the centre of mass, and out to each wheel, m */
  x: number; y: number;
  radius: number; width: number;
  /** share of the steering its wheels take; less than 0 turns them the other way */
  steer: number;
  /** share of the engine's push */
  drive: number;
  /** share of the brakes */
  brake: number;
  /** the handbrake works on it */
  hand: boolean;
  grip: number;
  /** 0 open, up to about 0.9 limited slip, 1 locked solid */
  lock: number;
  /** weight each wheel carries at rest, N */
  load: number;
  /** per wheel: spring N/m and damper N s/m, and the same for the anti-roll bar between the pair */
  spring: number; damp: number; bar: number; barDamp: number;
}

/** How the body sits on its axles, worked out from the handling numbers. */
export interface Chassis { axles: Axle[]; centre: number; invI: V3; droop: number; bump: number; track: number }

/** A wheel weighs this share of the vehicle, as felt by the engine and brakes spinning it up and down */
export const WHEEL_MASS = 0.008;
/** over what range the engine runs out of revs, m/s of wheelspin past `revs` */
const REV_FADE = 6;
/** most of a tyre's grip that goes into bringing it back to road speed, over and above what the engine and brakes are asking of it */
const CATCH_UP = 0.1;
/** how far outside the line it is sprung on the middle of a tyre is, m */
export const TYRE_OUT = 0.115;
/** sine of the lean past which a tall vehicle starts to brace itself, all of it at twice that. None corners at so much */
const LEANT = 0.14;
/**
 * Which part of a tyre is touching, from the way straight out of whatever it touches and the way its axle lies. All of
 * its grip is in the tread. Past about 35 degrees round towards the sidewall it fades, down to a scrape of bare rubber
 */
export const treadOf = (n: V3, axle: V3) => lerp(1, SIDEWALL, clamp((Math.abs(dot3(n, axle)) - 0.6) / 0.35, 0, 1));
const SIDEWALL = 0.35;
/** steepest that a tyre climbs an edge, rise over run */
const CLIMB = 1.2;

/**
 * Springs and inertias from numbers a driver would recognise: degrees of lean per g, how quickly it leans and how much
 * it wobbles. The tuning panel has always had those, so what a player saved still means the same thing.
 */
export function chassisOf(c: Car): Chassis {
  const h: Handling = c.handling, m = c.mass, H = h.cgHeight, L = h.wheelbase, a = L * (1 - h.cgFront), b = L * h.cgFront;
  const y = c.model.width / 2 - 0.22, t = 2 * y, tip = m * G * H;
  const mode = (gain: number, freq: number, damping: number, least: number) => {
    // leaning over also moves its weight outwards, which the springs have to hold up on top
    const held = tip / (Math.max(0.8, gain) * DEG), w = 2 * Math.PI * freq, I = Math.max(least * m, held / (w * w));
    return { K: held + tip, C: 2 * damping * Math.sqrt(held * I), I };
  };
  const roll = mode(h.rollGain, h.rollFreq, h.rollDamping, 0.25), pitch = mode(h.pitchGain, h.pitchFreq, h.pitchDamping, 0.5);
  const axle = (front: boolean): Axle => {
    const x = front ? a : b, share = front ? h.rollBalance : 1 - h.rollBalance;
    const spring = pitch.K / (2 * L * x), damp = pitch.C / (2 * L * x);
    const drive = h.drive === 'AWD' ? 0.5 : (h.drive === 'FWD') === front ? 1 : 0;
    return {
      x: front ? a : -b, y, radius: c.model.wheelRadius, width: 0.24, steer: front ? 1 : 0, drive, brake: front ? 0.575 : 0.425, hand: !front,
      grip: front ? h.gripFront : h.gripRear, lock: front ? h.diffFront : h.diffRear, load: (m * G * (front ? b : a)) / L / 2,
      spring, damp, bar: Math.max(-0.4 * spring, (roll.K * share) / (t * t) - spring / 2), barDamp: Math.max(-0.4 * damp, (roll.C * share) / (t * t) - damp / 2),
    };
  };
  const sag = (m * G * a * b) / pitch.K;
  return { axles: [axle(true), axle(false)], centre: h.diffCentre, invI: [1 / roll.I, 1 / pitch.I, c.invInertia], droop: clamp(sag * 0.7, 0.07, 0.2), bump: 0.14, track: t };
}

/** What is under a point: how high it is, whose roof it is if it is another vehicle's, and which way is straight out of it. */
export interface Under {
  /** about to ask for one tyre: which it is, its lowest point as it stands, the way it rolls and how big it is */
  tyre(wheel: number, foot: V3, along: V3, radius: number): void;
  height(x: number, y: number, z: number): number;
  /** about the last point asked for */
  on: Solid | null;
  slope(x: number, y: number, z: number, on: Solid | null): V3;
}

/** a tyre pressing on something it cannot sink any further into: the body has to take that */
export interface Stop { r: V3; n: V3; deep: number; wheel: number; on: Solid | null }

/**
 * What a vehicle stands on. Wheels are the only kind so far. Tracks would be another: anything that can push on the
 * body once per step, given the controls and the ground, will do.
 */
export interface Gear {
  /** points of it that have hit something solid, for the body's own contacts to deal with */
  stops: Stop[];
  /** parts of it bearing weight */
  down: number;
  step(c: Car, body: Body, dt: number, under: Under, flat: boolean, surface: number): void;
  reset(): void;
}

export class Wheels implements Gear {
  spec!: Chassis;
  stops: Stop[] = [];
  down = 0;
  /** per wheel, left then right on each axle: how far it is pushed up from where it rests, m */
  comp: number[] = [];
  /** speed of the tread, m/s, and the angle it has turned through, rad */
  tread: number[] = [];
  turned: number[] = [];
  /** which way each wheel is steered, rad */
  steered: number[] = [];
  /** N */
  load: number[] = [];
  /** sideways force each tyre has built up, N */
  private side: number[] = [];
  /** wind-up between the wheels of each axle, and between one driven axle and the next, m of tread */
  private wind: number[] = [];
  private shaft: number[] = [];

  reset() {
    const n = this.spec.axles.length;
    for (const k of ['comp', 'tread', 'steered', 'load', 'side'] as const) this[k] = new Array(n * 2).fill(0);
    if (this.turned.length !== n * 2) this.turned = new Array(n * 2).fill(0);
    this.wind = new Array(n).fill(0); this.shaft = new Array(n).fill(0);
    this.stops = [];
  }

  step(c: Car, body: Body, dt: number, under: Under, flat: boolean, surface: number) {
    const { axles, droop, bump } = this.spec, h = c.handling, d = c.damage, H = h.cgHeight, { F, Y, Z } = body, m = c.mass;
    const ctl = c.wrecked ? { throttle: 0, brake: 0, steer: 0, handbrake: false } : c.controls;
    const vF = dot3(body.v, F), vR = dot3(body.v, Y), speed = Math.hypot(body.v[0], body.v[1]);
    const n = axles.length * 2;
    this.stops = [];
    this.down = 0;

    // --- steering, as it has always been: less lock at speed, and some help catching a slide ---
    const lock = h.steerMax * lerp(1, h.steerHighSpeed, clamp(speed / 30, 0, 1)) * d.steerLockFactor();
    let target = ctl.steer * lock;
    if (vF > 3 && h.counterSteer > 0 && Z[2] > 0.5) target += clamp(Math.atan2(vR, vF) * h.counterSteer * 1.6, -lock, lock);
    target = clamp(target, -h.steerMax, h.steerMax) + (1 - d.steering) * d.steerPull * 0.07;
    c.steerAngle += clamp(target - c.steerAngle, -h.steerSpeed * dt, h.steerSpeed * dt);

    // --- how far each wheel is pushed up, and what is holding it there ---
    const at: V3[] = [], norm: V3[] = [], on: (Solid | null)[] = [], fade: number[] = [], rate: number[] = [], roll: V3[] = [], step = new Array<number>(n).fill(0), was = [...this.comp];
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], s = i % 2 ? 1 : -1, shove = d.wheelShift[i] ?? { x: 0, y: 0 };
      // a corner with its wheel gone drags on the hub
      const R = ax.radius - (d.wheelOff[i] ? 0.12 : 0), W = d.wheelOff[i] ? 0.1 : ax.width;
      const st = (this.steered[i] = c.steerAngle * ax.steer + (d.toe[i] ?? 0) * 0.45), cs = Math.cos(st), sn = Math.sin(st);
      const Fw: V3 = [F[0] * cs + Y[0] * sn, F[1] * cs + Y[1] * sn, F[2] * cs + Y[2] * sn], Lw: V3 = [Y[0] * cs - F[0] * sn, Y[1] * cs - F[1] * sn, Y[2] * cs - F[2] * sn];
      const wider = h.brace && Z[2] > 0 ? h.brace * clamp((s * -Y[2] - LEANT) / LEANT, 0, 1) : 0;
      const hub = body.out(ax.x + shove.x, s * (ax.y + wider) + shove.y, ax.radius - H - droop);
      // the way down, in the plane of the wheel
      const low = unit3([Lw[0] * Lw[2], Lw[1] * Lw[2], Lw[2] * Lw[2] - 1]), fore = cross3(low, Lw);
      let most = 0, best: V3 | null = null, bn: V3 = [0, 0, 1], bo: Solid | null = null;
      // the tyre stands a little outside the line its weight is carried on
      const out = s * (TYRE_OUT - wider);
      if (!flat) { const up = droop + was[i]; under.tyre(i, [body.p[0] + hub[0] + low[0] * R + Lw[0] * out + Z[0] * up, body.p[1] + hub[1] + low[1] * R + Lw[1] * out + Z[1] * up, body.p[2] + hub[2] + low[2] * R + Z[2] * up], Fw, R); }
      const feel = (a: number, y: number) => {
        // an edge is no lower than the middle until it leans more than a corner makes it: near a wall it must grip as it does anywhere
        const k = Math.cos(a) * R, f = Math.sin(a) * R, dip = Math.sign(Lw[2]) * Math.max(0, Math.abs(Lw[2]) - LEANT) * y;
        const r: V3 = [hub[0] + low[0] * k + fore[0] * f + Lw[0] * y, hub[1] + low[1] * k + fore[1] * f + Lw[1] * y, hub[2] + low[2] * k + fore[2] * f + dip];
        const z = body.p[2] + r[2];
        const up = under.height(body.p[0] + r[0] + Lw[0] * out, body.p[1] + r[1] + Lw[1] * out, z + droop + bump) - z;
        if (up > most + (y ? 0.002 : 0)) { most = up; best = r; bo = under.on; }
      };
      // on the level the lowest point of the tyre is the only one that matters
      if (flat) feel(0, 0);
      else for (const a of [0, -0.35, 0.35, -0.75, 0.75, -1.15, 1.15]) for (const y of [0, -W * 0.5, W * 0.5]) feel(a, y);
      if (best) { const b = best as V3; bn = under.slope(body.p[0] + b[0] + Lw[0] * out, body.p[1] + b[1] + Lw[1] * out, body.p[2] + b[2] + droop + bump, bo); most = (most * bn[2]) / Math.max(0.3, dot3(bn, Z)); }
      const face = best ? dot3(bn, Z) : 0;
      fade.push(best ? clamp((face - 0.35) / 0.25, 0, 1) : 0);
      const lifted = best && face > 0.1 ? Math.min(most, droop + bump) : 0, r: V3 = best ? [best[0] + Z[0] * lifted, best[1] + Z[1] * lifted, best[2] + Z[2] * lifted] : hub;
      at.push(r); norm.push(bn); on.push(bo); roll.push(Fw);
      const v = body.at(r);
      if (bo) { const u = (bo as Solid).body.at([body.p[0] + r[0] - (bo as Solid).body.p[0], body.p[1] + r[1] - (bo as Solid).body.p[1], body.p[2] + r[2] - (bo as Solid).body.p[2]]); for (let k = 0; k < 3; k++) v[k] -= u[k]; }
      rate.push(best ? clamp(-dot3(v, bn) / Math.max(0.3, face), -6, 6) : 0);
      this.comp[i] = lifted - droop;
      if (best && !flat) {
        // an edge under the tyre: it rides up over it no faster than it is being driven at it, and that costs speed
        const more = this.comp[i] - was[i] - Math.max(0, rate[i]) * dt - 0.001, most = Math.hypot(v[0], v[1]) * dt * CLIMB;
        if (more > 0) { step[i] = Math.min(more, most); this.comp[i] -= more - step[i]; }
      }
      if (best && (most > droop + bump || fade[i] < 1)) this.stops.push({ r, n: bn, deep: Math.max(0, (most - lifted) * face), wheel: i, on: bo });
      c.wheels[i].x = body.p[0] + r[0]; c.wheels[i].y = body.p[1] + r[1];
    }
    // What a tyre grips with follows how far its spring has gone, not the kick of the damper. The weight arriving with
    // the lean is what lets a car be flicked; arriving at once, it only makes the front wash wide
    const bite = new Array<number>(n).fill(0);
    let borne = 0, sprung = 0;
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], j = i ^ 1;
      if (!fade[i]) { this.load[i] = 0; continue; }
      const push = ax.load + ax.spring * this.comp[i] + ax.bar * (this.comp[i] - this.comp[j]);
      // sharp bumps blow through the dampers instead of throwing the body
      const v = rate[i] / (1 + Math.abs(rate[i]) / 3), u = rate[j] / (1 + Math.abs(rate[j]) / 3);
      this.load[i] = clamp(push + ax.damp * v + ax.barDamp * (v - u), 0, m * G * 2.5) * fade[i];
      if (this.load[i] > 0) { this.down++; borne += this.load[i]; sprung += bite[i] = Math.max(0, push) * fade[i]; }
    }
    // no more between them than is really there
    for (let i = 0; i < n; i++) bite[i] = sprung ? (bite[i] * borne) / sprung : this.load[i];

    // --- engine ---
    const power = h.enginePower * 1000 * d.powerFactor() * (d.loadout.engineTune === 'hot' ? 1.15 : 1);
    let want = 0, brake = 0;
    if (ctl.throttle > 0) { if (vF < -0.5) brake = ctl.throttle; else want = Math.min(h.maxDriveForce, power / Math.max(Math.abs(vF), 1)) * ctl.throttle; }
    if (ctl.brake > 0) { if (vF > 0.8) brake = Math.max(brake, ctl.brake); else want -= Math.min(h.reverseForce, power / Math.max(Math.abs(vF), 1)) * ctl.brake * d.powerFactor(); }
    // the engine turns the average of the wheels it drives. Spun up far enough it is out of revs
    let mean = 0;
    axles.forEach((ax, k) => { mean += (ax.drive * (this.tread[k * 2] + this.tread[k * 2 + 1])) / 2; });
    want *= clamp(1 - (Math.sign(want) * (mean - vF) - h.revs) / REV_FADE, 0, 1);

    // --- diffs: a shaft between two ends that winds up as one gets ahead of the other, and slips past what it can hold ---
    const Mw = m * WHEEL_MASS, stiff = Mw * 1800, ease = Mw * 42;
    const feed = new Array<number>(n).fill(0);
    let last = -1;
    axles.forEach((ax, k) => {
      if (!ax.drive) return;
      const l = k * 2, r = l + 1, own = want * ax.drive;
      const holds = (lock: number, load: number, pull: number) => (lock >= 0.99 ? load * 1.5 : lock * (0.35 * load + 0.9 * Math.abs(pull)));
      const tie = (cap: number, wound: number, ahead: number): [number, number] => {
        const w = clamp(wound + ahead * dt, -cap / stiff, cap / stiff);
        return [w, clamp(stiff * w + ease * ahead, -cap, cap)];
      };
      const [w, f] = tie(holds(ax.lock, ax.load, own / 2), this.wind[k], this.tread[l] - this.tread[r]);
      this.wind[k] = w; feed[l] += own / 2 - f; feed[r] += own / 2 + f;
      if (last >= 0) {
        const p = last * 2, [w2, f2] = tie(holds(this.spec.centre, ax.load * 2, own), this.shaft[k], (this.tread[p] + this.tread[p + 1] - this.tread[l] - this.tread[r]) / 2);
        this.shaft[k] = w2; feed[p] -= f2 / 2; feed[p + 1] -= f2 / 2; feed[l] += f2 / 2; feed[r] += f2 / 2;
      }
      last = k;
    });

    // --- tyres ---
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], N = this.load[i], B = bite[i], ws = c.wheels[i], nn = norm[i], r = at[i], o = on[i];
      ws.load = N / ax.load;
      let mu = ax.grip * d.wheelGrip(i) * surface * clamp(1 - h.loadSensitivity * (B / ax.load - 1), 0.5, 1.35);
      if (d.loadout.tyres === 'dirt') mu *= 1.06;
      if (d.loadout.tyres === 'reinforced') mu *= 0.96;
      const lw = Math.cos(this.steered[i]), sw = Math.sin(this.steered[i]);
      mu *= treadOf(nn, [Y[0] * lw - F[0] * sw, Y[1] * lw - F[1] * sw, Y[2] * lw - F[2] * sw]);
      const hand = ctl.handbrake && ax.hand;
      if (hand) mu *= h.handbrakeGrip;
      const most = mu * B;
      let hold = 0;
      if (c.wrecked) hold = Math.max(most, ax.load * 0.3) * (c.model.bus ? 0.12 : 0.7);
      else if (hand) hold = Math.max(most * 0.9, 1500);
      else if (brake) hold = h.brakeForce * ax.brake * 0.5 * brake;
      const locked = hold > most;
      if (d.wheelOff[i]) hold += N * 0.6 + 800;
      let got = 0, vl = vF;
      ws.slip = ws.spin = 0;
      if (N > 0) {
        // along the ground: the way the tyre rolls, and square to it
        const lie = dot3(roll[i], nn), D = unit3([roll[i][0] - nn[0] * lie, roll[i][1] - nn[1] * lie, roll[i][2] - nn[2] * lie]), S = cross3(nn, D);
        const v = body.at(r), or: V3 | null = o && [body.p[0] + r[0] - o.body.p[0], body.p[1] + r[1] - o.body.p[1], body.p[2] + r[2] - o.body.p[2]];
        if (o) { const u = o.body.at(or!); for (let k = 0; k < 3; k++) v[k] -= u[k]; }
        vl = dot3(v, D);
        const vs = dot3(v, S), slow = (Math.abs(vl) * m * 0.25) / dt;
        let Fx = feed[i] - Math.sign(vl) * Math.min(hold, slow);
        const slip = Math.atan2(vs, Math.max(Math.abs(vl), 1.5)), q = Math.abs(slip) / h.peakSlip;
        const curve = q < 1 ? Math.sin((q * Math.PI) / 2) : Math.max(h.slideGrip, 1 - (1 - h.slideGrip) * Math.min(1, (q - 1) / 1.5));
        this.side[i] += (-Math.sign(slip) * curve * most - this.side[i]) * Math.min(1, (Math.hypot(vl, vs) * dt) / Math.max(0.05, h.relaxLength) + dt * 4);
        let Fy = this.side[i];
        // one lot of grip to share between pulling, braking and cornering
        const tot = Math.hypot(Fx, Fy);
        if (tot > most && tot > 0) {
          const k = most / tot;
          if (Math.abs(Fx) > most * 0.5) ws.spin = 1 - k;
          Fx *= k; Fy *= k;
        }
        // a wheel turning faster or slower than the road pulls towards it, with grip that nothing else is using: taken from
        // the cornering, it would push the front wide under power (a locked wheel is already pulling as hard as the brakes do)
        const lag = (this.tread[i] - vl) * Math.sign(vl), spare = Math.min(CATCH_UP * most, Math.sqrt(Math.max(0, most * most - Fy * Fy)) - Math.abs(Fx));
        if ((!hold || lag > 0) && spare > 0) Fx += clamp((this.tread[i] - vl) * Mw * 0.5 / dt, -spare, spare);
        if (locked) ws.spin = 1;
        // never enough to throw it back the other way in one step, which would make it shiver at a standstill
        const cap = Math.abs(vs) / body.give(r, S) / dt;
        if (Math.abs(Fy) > cap) this.side[i] = Fy = Math.sign(Fy) * cap;
        ws.slip = q > 1 ? Math.min(2, q - 0.7) : 0;
        got = Fx;
        const j: V3 = [0, 1, 2].map((k) => (nn[k] * N + D[k] * Fx + S[k] * Fy) * dt) as V3;
        body.push(j, r);
        if (o) o.body.push([-j[0], -j[1], -j[2]], or!);
        const along = Math.hypot(v[0], v[1]);
        if (step[i] > 0 && along > 0.1) { const f = -Math.min((N * step[i]) / along, along / body.give(r, unit3([v[0], v[1], 0]))) / along; body.push([v[0] * f, v[1] * f, 0], r); }
      } else this.side[i] = 0;
      // what the ground did not take goes into spinning the wheel, and the brakes take it out again
      let t = this.tread[i] + ((feed[i] - got) / Mw) * dt;
      const drop = (hold / Mw) * dt + (N > 0 ? 0 : 0.6 * dt);
      t = Math.abs(t) < drop ? 0 : t - Math.sign(t) * drop;
      this.tread[i] = clamp(t, -45, 80);
      this.turned[i] = (this.turned[i] + (this.tread[i] / ax.radius) * dt) % (Math.PI * 2);
    }
  }
}
