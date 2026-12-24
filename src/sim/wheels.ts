import { Body, UP, V3, cross3, dot3, unit3 } from './body';
import type { Car } from './car';
import { OFF_ROAD, Tracks, axlesAt, pairAt } from './model';
import type { Tread } from './dirt';
import type { Solid } from './solid';
import { Handling } from './types';
import { Vec, clamp, lerp } from './vec';

const G = 9.81, DEG = Math.PI / 180;

/** One axle: a pair of wheels. A vehicle can have any number of them, front to back. */
export interface Axle {
  /** ahead of the centre of mass, and out to each wheel, m */
  x: number; y: number;
  /** how far outside that the middle of the tyre is */
  out: number;
  radius: number; width: number;
  /** share of the steering its wheels take; less than 0 turns them the other way */
  steer: number;
  /** m/s up to which it does all of that, and by which it has faded to nothing. Left out, it never fades */
  fades?: [number, number];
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
  /** and what its grip is worked out against, which is the same unless it carries nothing at rest */
  rated: number;
  /** how much higher than the ground it stands at rest, for the wheels at the ends of a track, m */
  up?: number;
  /** inside a track it is not the wheel that touches things but the track round it: points along its share of that, halfway to each neighbour and round the nose, as [forward, down] from the hub, m */
  skin?: [number, number][];
  /** and the furthest of those from the hub, m */
  far?: number;
  /** per wheel: spring N/m and damper N s/m, and the same for the anti-roll bar between the pair */
  spring: number; damp: number; bar: number; barDamp: number;
}

/** How the body sits on its axles, worked out from the handling numbers. */
export interface Chassis {
  axles: Axle[];
  /** the wheels at the four corners of what stands on the ground: front left, front right, back left, back right */
  corners: number[];
  centre: number; invI: V3; track: number;
  /** how far a wheel hangs below where it rests, and how far above that it stops dead, m */
  droop: number; bump: number;
  /** where rubber bump stops start before then, and how much of a push they give back on the way out */
  rubber: number; back: number;
  /** m/s at which the dampers give way, and how hard they are closing and opening, as a share of `damp` */
  blow: number; closing: number; opening: number;
  /** most that a wheel can push with, as a multiple of the whole weight */
  most: number;
  /** kg of wheel that has to be thrown down after ground that falls away, 0 for wheels that follow it at once */
  unsprung: number;
  /** how much more than its weight says it squats and dives */
  squat: number;
  /** grip of a tyre's sidewall, and how round its shoulder is, m */
  side: number; round: number;
  /** how hard each wheel is to spin up, as weight at its rim (share of the vehicle's), and whether that is enough to turn the body the other way */
  flywheel: number; heavy: boolean;
  /** all the wheels on each side are inside one track, and it steers by driving one of those faster than the other */
  belt?: Tracks;
}

/** A wheel weighs this share of the vehicle, as felt by the engine and brakes spinning it up and down */
export const WHEEL_MASS = 0.008;
/** least of a track's grip that is left to the engine however hard it is steering */
const EASED = 0.4;
/** how much faster than the ground a track runs before it is eased off, all of the way at twice that, m/s */
const LOOSE = 1.5;
/** a track with less than this share of what it carries on the level is as good as hanging, and with twice it is standing properly */
const HUNG = 0.15;
/** how long the back wheels take to come out of steering, or back into it, s */
const ASTERN = 0.6;
/** over what range the engine runs out of revs, m/s of wheelspin past `revs` */
const REV_FADE = 6;
/** most of a tyre's grip that goes into bringing it back to road speed, over and above what the engine and brakes are asking of it */
const CATCH_UP = 0.1;
/** how far outside the line it is sprung on the middle of a tyre is, m */
export const TYRE_OUT = 0.115;
/** sine of the lean past which a tall vehicle starts to brace itself, all of it at twice that. None corners at so much */
const LEANT = 0.14;
/** and past which a tyre is up on its edge and skims over soft ground instead of working it, so that it can still be driven back down */
const SKIMS = 0.35;
/** and by which it stands on the round of its shoulder */
const ROUNDED = 0.6;
/** how much further from its hub than its size says a tyre is allowed to ask about the ground, m */
const SPARE = 0.3;
/** the points round one tyre that were felt this time: where each is from the middle of the vehicle, and how far down in something it is. One lot for all, being asked for so often */
const FELT = { x: [] as number[], y: [] as number[], up: [] as number[] };
const edged = (lean: number) => clamp((lean - SKIMS) / (ROUNDED - SKIMS), 0, 1);
/**
 * Which part of a tyre is touching, from the way straight out of whatever it touches and the way its axle lies. All of
 * its grip is in the tread. Past about 35 degrees round towards the sidewall it fades, down to a scrape of bare rubber
 */
export const treadOf = (n: V3, axle: V3, side = SIDEWALL) => lerp(1, side, clamp((Math.abs(dot3(n, axle)) - 0.6) / 0.35, 0, 1));
export const SIDEWALL = 0.35;
/** a wheel can meet a step this much higher than itself, over and above what is already pushing it up, m */
export const STEP_UP = 0.18;
/** weight on one spot that bodywork stands up to before it starts to fold, N */
const FOLDS = 2600;
/** rubber bump stops are this many times as stiff as the springs */
const RUBBER = 7;
/** a wheel is shoved up out of the way no faster than this, over and above how fast the body is coming down, m/s */
const LIVELY = 0.5;
/** how far a tyre bulges down to stay on ground falling away from it, m */
const BULGE = 0.05;
/** how far from the middle of a tyre's footprint its rubber is on average, as a share of its width */
const SCRUB = 0.35;
/** how much deeper into soft ground one part of a tyre can be than another that is bearing weight too, m */
const BED = 0.12;
/** steepest that one rides up a bank of it, rise over run */
const PLOUGH = 0.25;
/** what it takes to roll a tyre out of the hollow it stands in on soft ground, as a share of the weight on it */
const SITS = 0.12;
/** the most that dirt it is pushing aside holds it back, the same way */
const PLOUGHS = 0.3;
/** and what digging takes out of a wheel that is still spinning after the driver has lifted off, the same way */
const SPENDS = 0.8;
/** how far round the nose of a track can roll up something, from straight down, rad, and how many steps that is felt in */
const ROUND = 1.35, NOSE = 4;
/** steepest that a tyre climbs an edge, rise over run */
const CLIMB = 1.2;

/**
 * Springs and inertias from numbers a driver would recognise: degrees of lean per g, how quickly it leans and how much
 * it wobbles. The tuning panel has always had those, so what a player saved still means the same thing.
 */
export function chassisOf(c: Car): Chassis {
  if (c.model.monster) return truckOf(c);
  if (c.model.trailer) return trailerOf(c);
  const h: Handling = c.handling, m = c.mass, H = h.cgHeight, L = h.wheelbase, a = L * (1 - h.cgFront), b = L * h.cgFront;
  const tip = m * G * H;
  const mode = (gain: number, freq: number, damping: number, least: number) => {
    // leaning over also moves its weight outwards, which the springs have to hold up on top
    const held = tip / (Math.max(0.8, gain) * DEG), w = 2 * Math.PI * freq, I = Math.max(least * m, held / (w * w));
    return { K: held + tip, C: 2 * damping * Math.sqrt(held * I), I };
  };
  const roll = mode(h.rollGain, h.rollFreq, h.rollDamping, 0.25), pitch = mode(h.pitchGain, h.pitchFreq, h.pitchDamping, 0.5);
  const axle = (front: boolean): Axle => {
    const x = front ? a : b, { y, radius, width } = pairAt(c.model, front ? 0 : 1), t = 2 * y;
    // wheels side by side in the middle, on a three-wheeler, do nothing to hold it up: the other axle has it all to do
    const share = !y ? 0 : !pairAt(c.model, front ? 1 : 0).y ? 1 : front ? h.rollBalance : 1 - h.rollBalance;
    const stiff = (K: number, half: number) => (t ? Math.max(-0.4 * half * 2, (K * share) / (t * t) - half) : 0);
    const spring = pitch.K / (2 * L * x), damp = pitch.C / (2 * L * x);
    const drive = h.drive === 'AWD' ? 0.5 : (h.drive === 'FWD') === front ? 1 : 0;
    return {
      x: front ? a : -b, y, out: y ? TYRE_OUT : 0, radius, width, steer: front ? 1 : 0, drive, brake: front ? 0.575 : 0.425, hand: !front,
      grip: front ? h.gripFront : h.gripRear, lock: front ? h.diffFront : h.diffRear, load: (m * G * (front ? b : a)) / L / 2, rated: (m * G * (front ? b : a)) / L / 2,
      spring, damp, bar: stiff(roll.K, spring / 2), barDamp: stiff(roll.C, damp / 2),
    };
  };
  const sag = (m * G * a * b) / pitch.K;
  return { axles: [axle(true), axle(false)], corners: [0, 1, 2, 3], centre: h.diffCentre, invI: [1 / roll.I, 1 / pitch.I, c.invInertia], droop: clamp(sag * 0.7, 0.07, 0.2), bump: 0.14, track: 2 * Math.max(pairAt(c.model, 0).y, pairAt(c.model, 1).y), rubber: Infinity, back: 1, blow: 3, closing: 1, opening: 1, most: 2.5, unsprung: 0, squat: 1, side: SIDEWALL, round: 0, flywheel: WHEEL_MASS, heavy: false };
}

/** The same for a trailer: axles anywhere along it, sharing what the coupling does not carry. `pitchFreq` is how fast it bobs on them */
function trailerOf(c: Car): Chassis {
  const h = c.handling, m = c.mass, { axles, bar } = c.model.trailer!, n = axles.length, L = c.model.length, y = c.model.width / 2 - 0.22, t = 2 * y;
  const mid = axles.reduce((s, x) => s + x, 0) / n, ball = L / 2 + bar, load = (m * G * ball) / (ball - mid) / n / 2, w = 2 * Math.PI * h.pitchFreq;
  const spring = (load / G) * w * w, damp = (2 * h.pitchDamping * load * w) / G, tip = m * G * h.cgHeight;
  // how far it leans in a corner sets what holds it up against that, as on a car
  const held = tip / ((Math.max(0.8, h.rollGain) * Math.PI) / 180), v = 2 * Math.PI * h.rollFreq, I = Math.max(0.25 * m, held / (v * v)), C = 2 * h.rollDamping * Math.sqrt(held * I);
  const inertia = ((m * (L * L + c.model.cabinHeight ** 2)) / 12) * h.inertiaScale;
  return {
    axles: axles.map((x) => ({
      x, y, out: TYRE_OUT, radius: c.model.wheelRadius, width: 0.2, steer: 0, drive: 0, brake: 1 / n, hand: true, grip: h.gripRear, lock: 0, load, rated: load,
      spring, damp, bar: Math.max(-0.4 * spring, (held + tip) / n / (t * t) - spring / 2), barDamp: Math.max(-0.4 * damp, C / n / (t * t) - damp / 2),
    })),
    corners: [0, 1, 2 * n - 2, 2 * n - 1], centre: 0, invI: [1 / I, 1 / inertia, c.invInertia], droop: clamp((load / spring) * 0.7, 0.07, 0.2), bump: 0.14, track: t, rubber: Infinity, back: 1, blow: 3, closing: 1, opening: 1, most: 2.5, unsprung: 0, squat: 1, side: SIDEWALL, round: 0, flywheel: WHEEL_MASS, heavy: false,
  };
}

/** The same for wheels on long springs outside the bodywork. `pitchFreq` is how fast it bobs on them. */
function truckOf(c: Car): Chassis {
  const h = c.handling, m = c.mass, s = { ...OFF_ROAD, ...c.model.monster! }, L = h.wheelbase, a = L * (1 - h.cgFront), b = L * h.cgFront;
  const t = s.tracks, carry = t ? t.rollers * 2 : 4;
  const w = 2 * Math.PI * h.pitchFreq, spring = (m * w * w) / carry, damp = (2 * h.pitchDamping * m * w) / carry, sag = G / (w * w);
  const axle = (front: boolean): Axle => ({
    x: front ? a : -b, ...pairAt(c.model, front ? 0 : 1), out: 0, steer: front ? 1 : -s.rearSteer, fades: front ? undefined : s.rearFade,
    drive: h.drive === 'AWD' ? 0.5 : (h.drive === 'FWD') === front ? 1 : 0, brake: front ? 0.575 : 0.425, hand: !front,
    grip: front ? h.gripFront : h.gripRear, lock: front ? h.diffFront : h.diffRear, load: (m * G * (front ? b : a)) / L / 2, rated: (m * G * (front ? b : a)) / L / 2, spring, damp, bar: (spring * s.bar) / 2, barDamp: 0,
  });
  /** the wheels inside a track, front to back. Those on the ground share the weight so that it balances; those at the ends carry none until they meet something */
  const row = (t: Tracks): Axle[] => {
    const R = c.model.wheelRadius, at = axlesAt(c.model, h).map((x, k, xs): [number, number] => [x, k === 0 ? t.ends[0].up : k === xs.length - 1 ? t.ends[1].up : 0]);
    const skin = at.map(([x, z], k) => {
      const out: [number, number][] = k && k < at.length - 1 ? [[0, R]] : [];
      for (const q of [k - 1, k + 1]) {
        const next = at[q], way = q > k ? -1 : 1;
        // round the outside of the last wheel, up to nearly level with its axle
        if (!next) { const o = at[k ? k - 1 : 1], from = Math.atan2(z - o[1], Math.abs(x - o[0])); for (let i = 0; i <= NOSE; i++) { const a = from + ((ROUND - from) * i) / NOSE; out.push([way * Math.sin(a) * R, Math.cos(a) * R]); } continue; }
        // pulled straight between two of the same size, so it runs the way their hubs do
        const l = Math.hypot(next[0] - x, next[1] - z), f = (next[0] - x) / l, d = (z - next[1]) / l;
        for (const u of [0.25, 0.5]) out.push([f * u * l - d * way * R, d * u * l + Math.abs(f) * R]);
      }
      return out;
    });
    const xs = axlesAt(c.model, h), on = xs.slice(1, -1), mid = on.reduce((q, x) => q + x, 0) / on.length, wide = on.reduce((q, x) => q + (x - mid) ** 2, 0) / on.length, each = (m * G) / carry;
    return xs.map((x, k) => {
      const end = k === 0 ? t.ends[0] : k === xs.length - 1 ? t.ends[1] : null;
      return {
        x, y: s.wheelY, out: 0, radius: c.model.wheelRadius, width: s.tyreWidth, steer: 0, drive: 1 / xs.length, brake: 1 / xs.length, hand: true,
        grip: x > 0 ? h.gripFront : h.gripRear, lock: 1, load: end ? 0 : each * (1 - (mid * (x - mid)) / wide), rated: each, up: end?.up, skin: skin[k], far: Math.max(...skin[k].map(([f, d]) => Math.hypot(f, d))), spring, damp, bar: 0, barDamp: 0,
      };
    });
  };
  const rubber = s.travel - sag;
  return {
    axles: t ? row(t) : [axle(true), axle(false)], corners: t ? [2, 3, t.rollers * 2, t.rollers * 2 + 1] : [0, 1, 2, 3], belt: t, centre: h.diffCentre, invI: [1 / (m * s.spread[1]), 1 / (m * s.spread[0]), c.invInertia], track: 2 * s.wheelY,
    droop: s.droop, bump: rubber + 0.3, rubber, back: s.bounce ?? 0.3, blow: s.blowOff ?? Infinity, closing: 0.8, opening: 1.3, most: 3, unsprung: s.unsprung ?? 0, squat: s.squat, side: s.edge, round: s.round, flywheel: s.flywheel, heavy: true,
  };
}

/** What is under a point: how high it is, whose roof it is if it is another vehicle's, and which way is straight out of it. */
export interface Under {
  /** about to ask for one tyre: which it is, its lowest point as it stands, the way it rolls and how big it is. Nothing will be asked about further than `far` from `x`, `y` until the next one */
  tyre(wheel: number, foot: V3, along: V3, across: V3, radius: number, width: number, x: number, y: number, far: number): void;
  height(x: number, y: number, z: number): number;
  /** about the last point asked for */
  on: Solid | null;
  slope(x: number, y: number, z: number, on: Solid | null): V3;
  /** if this spot is ground that gives: straight out of the firm ground beneath, whatever has been dug into it */
  gives?(x: number, y: number, z: number): V3 | null;
  /** on ground that gives: a tyre working it, and how high its foot is. Returns how hard the dirt pushes back, N */
  press?(t: Tread, z: number): number;
}

/** What a driver balancing it on two wheels does: diffs locked so those two get all of the engine, a share of each pedal, the speed it is really going along at, whichever way it is pointing, the most of its grip that power may use, a touch of brake of the driver's own, and how far round they steer the front and the back wheels themselves, rad, with how much say they have over it, 0 to 1 */
export interface Pedals { throttle: number; brake: number; along: number; feather?: number; dab?: number; hands?: [number, number, number] }

/** a tyre pressing on something it cannot sink any further into: the body has to take that */
export interface Stop { r: V3; n: V3; deep: number; wheel: number; on: Solid | null }

/**
 * What a vehicle stands on: anything that can push on the body once per step, given the controls and the ground, will do.
 * Wheels are the only kind, because tracks are wheels too: a row of them on each side that turn together (`Chassis.belt`).
 */
export interface Gear {
  /** points of it that have hit something solid, for the body's own contacts to deal with */
  stops: Stop[];
  /** parts of it bearing weight */
  down: number;
  step(c: Car, body: Body, dt: number, under: Under, flat: boolean, surface: number, pedals?: Pedals): void;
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
  /** what the body's own contacts held each wheel up with last step, over and above its spring, N */
  pressed: number[] = [];
  /** height of the bottom of each tyre, and how fast one with weight of its own is moving up, m/s */
  foot: number[] = [];
  private fall: number[] = [];
  /** how much of their steering the back wheels are doing, for a driver who can switch it off, 0 to 1 */
  astern = 1;
  /** how far round each back wheel is, and whether they are being steered apart from the front ones, or are on their way back from it */
  private tail: number[] = [];
  private apart = false;
  /** what water or mud pushes each wheel up with, N. The body feels it through the spring, which it squeezes as the ground would */
  buoy: number[] = [];
  /** how hard the slopes it is climbing push back on it, N */
  shove = 0;
  /** whose bodywork each wheel is on, if anybody's */
  on: (Solid | null)[] = [];
  /** wheels that have just run onto their bump stops, and how fast */
  slams: { wheel: number; speed: number }[] = [];
  /** sideways force each tyre has built up, N */
  private side: number[] = [];
  /** wind-up between the wheels of each axle, and between one driven axle and the next, m of tread */
  private wind: number[] = [];
  private shaft: number[] = [];
  /** tracks: how far each has run, left then right, m; whether it is being told to turn; whether each is held still by the handbrake; and 1 steering as it does forwards, -1 as it does backwards */
  run = [0, 0];
  turning = false;
  private held = [false, false];
  private way = 1;
  /** and how fast each is going over the ground, slipping or not, m/s */
  private over = [0, 0];

  reset() {
    const n = this.spec.axles.length;
    for (const k of ['comp', 'tread', 'steered', 'load', 'side', 'pressed', 'foot', 'fall', 'buoy'] as const) this[k] = new Array(n * 2).fill(0);
    if (this.turned.length !== n * 2) this.turned = new Array(n * 2).fill(0);
    this.wind = new Array(n).fill(0); this.shaft = new Array(n).fill(0);
    this.run = [0, 0]; this.turning = false; this.way = 1; this.over = [0, 0];
    this.stops = [];
  }

  /** how hard the spring of a wheel pushes back when it is up by `comp`, bump stop and all, N */
  private pushes(i: number, comp: number) {
    const { axles, rubber } = this.spec, ax = axles[i >> 1];
    return Math.max(0, ax.load + ax.spring * (comp + RUBBER * Math.max(0, comp - rubber)));
  }
  /** the most that something giving way under a wheel can push it up with, while the body comes down on it at `speed`: past that the wheel just goes up, N */
  bears(i: number, speed: number) { return this.pushes(i, this.comp[i]) + this.spec.axles[i >> 1].damp * (Math.max(0, speed) + LIVELY); }

  step(c: Car, body: Body, dt: number, under: Under, flat: boolean, surface: number, pedals?: Pedals) {
    const { axles, droop, bump, rubber, back, blow, closing, opening, unsprung, round } = this.spec, h = c.handling, d = c.damage, H = h.cgHeight, { F, Y, Z } = body, m = c.mass;
    const ctl = c.wrecked ? { throttle: 0, brake: 0, steer: 0, handbrake: false } : pedals ? { ...c.controls, throttle: c.controls.throttle * pedals.throttle, brake: c.controls.brake * pedals.brake } : c.controls;
    const vF = pedals ? pedals.along : dot3(body.v, F), vR = dot3(body.v, Y), speed = Math.hypot(body.v[0], body.v[1]);
    const n = axles.length * 2;
    this.stops = [];
    this.slams = [];
    this.shove = 0;
    this.down = 0;

    // --- steering, as it has always been: less lock at speed, and some help catching a slide ---
    const lock = h.steerMax * lerp(1, h.steerHighSpeed, clamp(speed / 30, 0, 1)) * d.steerLockFactor();
    let target = ctl.steer * lock;
    // (up on its side it is not a slide that needs catching, and there it would fight whoever is balancing it)
    const slides = round ? 1 - edged(Math.abs(Y[2])) : 1;
    if (vF > 3 && h.counterSteer > 0 && Z[2] > 0.5) target += clamp(Math.atan2(vR, vF) * h.counterSteer * (c.controls.help ?? 1) * 1.6 * slides, -lock, lock);
    target = clamp(target, -h.steerMax, h.steerMax) + (1 - d.steering) * d.steerPull * 0.07;
    const hands = pedals?.hands;
    if (hands) target = lerp(target, hands[0], hands[2]);
    c.steerAngle += clamp(target - c.steerAngle, -h.steerSpeed * dt, h.steerSpeed * dt);
    // switched on or off in a corner, the back wheels swing across steadily
    this.astern = clamp(this.astern + (c.controls.frontOnly ? -dt : dt) / ASTERN, 0, 1);

    // --- how far each wheel is pushed up, and what is holding it there ---
    const at: V3[] = [], mid: Vec[] = [], norm: V3[] = [], on: (Solid | null)[] = (this.on = []), fade: number[] = [], rate: number[] = [], free: boolean[] = [], roll: V3[] = [], step = new Array<number>(n).fill(0), was = [...this.comp];
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], s = i % 2 ? 1 : -1, shove = d.wheelShift[i] ?? { x: 0, y: 0 };
      // a corner with its wheel gone drags on the hub
      const R = ax.radius - (d.wheelOff[i] ? 0.12 : 0), W = d.wheelOff[i] ? 0.1 : ax.width;
      let own = c.steerAngle * ax.steer * (ax.steer < 0 ? this.astern : 1) * (ax.fades ? clamp((ax.fades[1] - Math.abs(vF)) / (ax.fades[1] - ax.fades[0]), 0, 1) : 1);
      if (ax.steer < 0) {
        // steered by themselves for a while, the back wheels swing there and back as steadily as the front ones
        if (hands) { this.apart = true; own = lerp(own, hands[1], hands[2]); }
        if (this.apart) { const q = this.tail[i] ?? own, step = h.steerSpeed * dt; if (!hands && Math.abs(own - q) <= step && i % 2) this.apart = false; own = q + clamp(own - q, -step, step); }
        this.tail[i] = own;
      }
      const st = (this.steered[i] = own + (d.toe[i] ?? 0) * 0.45), cs = Math.cos(st), sn = Math.sin(st);
      const Fw: V3 = [F[0] * cs + Y[0] * sn, F[1] * cs + Y[1] * sn, F[2] * cs + Y[2] * sn], Lw: V3 = [Y[0] * cs - F[0] * sn, Y[1] * cs - F[1] * sn, Y[2] * cs - F[2] * sn];
      const wider = h.brace && Z[2] > 0 ? h.brace * clamp((s * -Y[2] - LEANT) / LEANT, 0, 1) : 0;
      const hub = body.out(ax.x + shove.x, s * (ax.y + wider) + shove.y, ax.radius + (ax.up ?? 0) - H - droop);
      // the way down, in the plane of the wheel
      const low = unit3([Lw[0] * Lw[2], Lw[1] * Lw[2], Lw[2] * Lw[2] - 1]), fore = cross3(low, Lw);
      let felt = 0, most = 0, pen = 0, soft: V3 | null = null, best: V3 | null = null, bn: V3 = [0, 0, 1], bo: Solid | null = null;
      // the tyre stands a little outside the line its weight is carried on
      const out = s * (ax.out - wider), reach = droop + Math.min(bump, Math.max(0, was[i]) + STEP_UP);
      if (!flat) { const up = droop + was[i]; under.tyre(i, [body.p[0] + hub[0] + low[0] * R + Lw[0] * out + Z[0] * up, body.p[1] + hub[1] + low[1] * R + Lw[1] * out + Z[1] * up, body.p[2] + hub[2] + low[2] * R + Z[2] * up], Fw, Lw, R, W, body.p[0] + hub[0], body.p[1] + hub[1], Math.max(R, ax.far ?? 0) + W + Math.abs(out) + SPARE); }
      // up on its edge it stands on the round of its shoulder, which rolls out onto the sidewall as it goes further over.
      // Less far over than that, the weight on it squashes the shoulder flat
      const bend = round * edged(Math.abs(Lw[2]));
      // an edge is no lower than the middle until it leans more than a corner makes it: near a wall it must grip as it does anywhere
      const over = Math.sign(Lw[2]) * Math.max(0, Math.abs(Lw[2]) - LEANT);
      const feel = (k: number, f: number, y: number) => {
        let r0 = hub[0] + low[0] * k + fore[0] * f + Lw[0] * y, r1 = hub[1] + low[1] * k + fore[1] * f + Lw[1] * y, r2 = hub[2] + low[2] * k + fore[2] * f + over * y;
        if (bend && y) {
          // in to the middle of that round, and straight down from there
          const l = Math.sign(y) * bend, q = bend / R;
          r0 -= (low[0] * k + fore[0] * f) * q + Lw[0] * l; r1 -= (low[1] * k + fore[1] * f) * q + Lw[1] * l; r2 -= (low[2] * k + fore[2] * f) * q + over * l + bend;
        }
        const z = body.p[2] + r2;
        const up = under.height(body.p[0] + r0 + Lw[0] * out, body.p[1] + r1 + Lw[1] * out, z + reach) - z;
        FELT.x[felt] = r0; FELT.y[felt] = r1; FELT.up[felt++] = up;
        if (up > most + (y ? 0.002 : 0)) { most = up; best = [r0, r1, r2]; bo = under.on; }
      };
      // on the level the lowest point of the tyre is the only one that matters, and its edge once it leans
      if (flat) { feel(R, 0, 0); if (Math.abs(Lw[2]) > LEANT) feel(R, 0, (Lw[2] > 0 ? -W : W) / 2); }
      // (a track goes with the hull, however that is pitched: `low` and `fore` do not)
      else if (ax.skin) { const p = dot3(F, fore), q = dot3(F, low); for (const s of ax.skin) { const a = s[1] * p + s[0] * q, b = s[0] * p - s[1] * q; feel(a, b, 0); feel(a, b, -W * 0.5); feel(a, b, W * 0.5); } }
      else for (const a of [0, -0.35, 0.35, -0.75, 0.75, -1.15, 1.15]) for (const y of [0, -W * 0.5, W * 0.5]) feel(Math.cos(a) * R, Math.sin(a) * R, y);
      const firm = best && !bo && under.gives?.((best as V3)[0] + body.p[0] + Lw[0] * out, (best as V3)[1] + body.p[1] + Lw[1] * out, (best as V3)[2] + body.p[2] + reach);
      if (firm) {
        // It beds into soft ground: its weight is spread over every part of it that is about as deep in as the deepest,
        // and does not jump from one edge of the tyre to the other as the lie of the ground changes by a hair
        let sum = 0, x = 0, y = 0;
        for (let q = 0; q < felt; q++) { const w = Math.max(0, FELT.up[q] - most + BED); sum += w; x += FELT.x[q] * w; y += FELT.y[q] * w; }
        soft = firm;
        if (sum) best = [x / sum, y / sum, (best as unknown as V3)[2]];
      }
      if (best) { const b = best as V3; bn = under.slope(body.p[0] + b[0] + Lw[0] * out, body.p[1] + b[1] + Lw[1] * out, body.p[2] + b[2] + reach, bo); pen = most * bn[2]; most = pen / Math.max(0.3, dot3(bn, Z)); }
      // (only while its springs carry it: up on its end or its side it stands on the tyres themselves)
      if (soft && dot3(bn, Z) <= 0.6) soft = null;
      if (soft) {
        // a bank of loose dirt does not throw it up like a kerb: it rides up gently and ploughs through the rest
        const v = body.at(best!), f = Math.max(0.3, dot3(bn, Z)), up = droop + Math.max(-droop, was[i]) + (Math.max(0, -dot3(v, bn) / f) + Math.hypot(v[0], v[1]) * PLOUGH) * dt + 0.001;
        if (most > up) { most = up; pen = most * f; }
      }
      const face = best ? dot3(bn, Z) : 0;
      fade.push(best ? clamp((face - 0.35) / 0.25, 0, 1) : 0);
      // too far over for the springs to work it goes back to hanging free, and is just something solid
      const lifted = best && face > 0.1 ? Math.min(most, rubber < Infinity ? lerp(droop - ax.load / ax.spring, droop + bump, fade[i]) : droop + bump) : 0, r: V3 = best ? [best[0] + Z[0] * lifted, best[1] + Z[1] * lifted, best[2] + Z[2] * lifted] : hub;
      at.push(r); mid.push({ x: body.p[0] + hub[0] + low[0] * R + Lw[0] * out, y: body.p[1] + hub[1] + low[1] * R + Lw[1] * out }); norm.push(bn); on.push(bo); roll.push(Fw);
      const v = body.at(r);
      if (bo) { const u = (bo as Solid).body.at([body.p[0] + r[0] - (bo as Solid).body.p[0], body.p[1] + r[1] - (bo as Solid).body.p[1], body.p[2] + r[2] - (bo as Solid).body.p[2]]); for (let k = 0; k < 3; k++) v[k] -= u[k]; }
      rate.push(best ? clamp(-dot3(v, bn) / Math.max(0.3, face), -6, 6) : 0);
      this.comp[i] = lifted - droop;
      if (best && !flat) {
        // an edge under the tyre: it rides up over it no faster than it is being driven at it, and that costs speed
        const more = this.comp[i] - was[i] - Math.max(0, rate[i]) * dt - 0.001, most = Math.hypot(v[0], v[1]) * dt * CLIMB;
        if (more > 0) { step[i] = Math.min(more, most); this.comp[i] -= more - step[i]; }
      }
      free.push(false);
      let afloat = false;
      const buoy = this.buoy[i];
      if (buoy > 0 && Z[2] > 0.3) {
        // Its spring gives until it holds as much as the liquid under the wheel does, no faster than the damper lets it
        const rise = clamp(was[i] + ((buoy - this.pushes(i, was[i])) * dt) / (ax.damp + ax.spring * dt), -droop, bump);
        if (rise > this.comp[i]) {
          // clear of the bottom: the liquid is all there is under it
          this.comp[i] = rise; fade[i] = 0; on[i] = null; rate[i] = 0;
          afloat = true;
        }
        this.fall[i] = body.at(r)[2] + (this.comp[i] - was[i]) / dt;
      } else if (unsprung) {
        // the wheel has weight of its own: its spring throws it down after the ground, and it only gets there so fast
        const hung = body.at(r)[2], drop = was[i] + (this.fall[i] - G * dt - (Math.max(0, ax.load + ax.spring * was[i]) / unsprung) * dt - hung) * dt;
        if (Z[2] > 0.5 && drop > this.comp[i] + (best ? BULGE : 0)) {
          this.comp[i] = Math.min(drop, bump); free[i] = true; norm[i] = Z; fade[i] = 1; on[i] = null;
          rate[i] = (this.comp[i] - was[i]) / dt;
        }
        this.fall[i] = this.comp[i] <= -droop ? hung : hung + (this.comp[i] - was[i]) / dt;
      }
      if (this.comp[i] > rubber && was[i] <= rubber && rate[i] > 0) this.slams.push({ wheel: i, speed: rate[i] });
      this.foot[i] = body.p[2] + r[2] - (best ? 0 : ax.radius) + (free[i] || afloat ? this.comp[i] + droop - lifted : 0);
      if (best && !free[i] && !afloat && (most > droop + bump || fade[i] < 1)) {
        // run out of spring against a bank of dirt, the bank gives before the truck does: all it stops is coming down
        this.stops.push({ r, n: soft ?? bn, deep: Math.max(0, pen - lifted * face), wheel: i, on: bo });
      }
      c.wheels[i].x = body.p[0] + r[0]; c.wheels[i].y = body.p[1] + r[1];
    }
    // What a tyre grips with follows how far its spring has gone, not the kick of the damper. The weight arriving with
    // the lean is what lets a car be flicked; arriving at once, it only makes the front wash wide
    const bite = new Array<number>(n).fill(0);
    let borne = 0, sprung = 0;
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], j = i ^ 1;
      if (!fade[i]) { this.load[i] = 0; continue; }
      const bent = c.model.monster?.fragile === 'all' ? 0.55 + 0.45 * d.wheels[i] : 1, past = Math.max(0, this.comp[i] - rubber);
      const push = (ax.load + ax.spring * this.comp[i]) * bent + ax.bar * (this.comp[i] - this.comp[j]) + ax.spring * RUBBER * past * (rate[i] < 0 ? back : 1);
      // sharp bumps blow through the dampers instead of throwing the body
      const v = rate[i] / (1 + Math.abs(rate[i]) / blow), u = rate[j] / (1 + Math.abs(rate[j]) / blow);
      // a wheel hanging clear of its spring has nothing to damp
      if (rubber < Infinity && push <= 0) { this.load[i] = 0; continue; }
      this.load[i] = clamp(push + ax.damp * (v > 0 ? closing : opening) * v + ax.barDamp * (v - u), 0, m * G * this.spec.most) * fade[i];
      const buoy = free[i] ? 0 : this.buoy[i];
      // the liquid has its share of what the spring is holding, and the ground gets the rest
      if (buoy) this.load[i] = Math.max(0, this.load[i] - buoy);
      if (free[i]) continue;
      if (this.load[i] > 0) { this.down++; borne += this.load[i]; sprung += bite[i] = Math.max(0, push - buoy) * fade[i]; }
    }
    // no more between them than is really there
    for (let i = 0; i < n; i++) {
      bite[i] = free[i] ? 0 : sprung ? (bite[i] * borne) / sprung : this.load[i];
      // and what it was pressed down with where the springs could not work
      if (this.pressed[i]) bite[i] += this.pressed[i];
    }

    // --- engine ---
    const power = h.enginePower * 1000 * d.powerFactor() * (d.loadout.engineTune === 'hot' ? 1.15 : 1);
    let want = 0, brake = 0;
    if (ctl.throttle > 0) { if (vF < -0.5) brake = ctl.throttle; else want = Math.min(h.maxDriveForce, power / Math.max(Math.abs(vF), 1)) * ctl.throttle; }
    if (ctl.brake > 0) { if (vF > 0.8) brake = Math.max(brake, ctl.brake); else want -= Math.min(h.reverseForce, power / Math.max(Math.abs(vF), 1)) * ctl.brake * d.powerFactor(); }
    if (pedals?.dab) brake = Math.max(brake, pedals.dab);
    // the engine turns the average of the wheels it drives. Spun up far enough it is out of revs
    let mean = 0;
    const { belt } = this.spec, one = belt && this.hold(c);
    // (with one track held still, it is only turning the other)
    if (one) mean = this.tread[this.held[0] ? 1 : 0];
    else axles.forEach((ax, k) => { mean += (ax.drive * (this.tread[k * 2] + this.tread[k * 2 + 1])) / 2; });
    want *= clamp(1 - (Math.sign(want) * (mean - vF) - h.revs) / REV_FADE, 0, 1);

    // --- how that is shared out ---
    const Mw = (m * this.spec.flywheel) / (belt ? axles.length : 1);
    /** of what its track pulls and brakes with, how much each wheel in it passes on: what is pressed on the ground does the work */
    const part = belt ? bite.map((B, i) => { let on = 0; for (let j = i % 2; j < n; j += 2) on += bite[j]; return on ? B / on : 1 / axles.length; }) : null;
    const feed = belt ? this.steerTracks(c, belt, want, vF, power, bite.reduce((q, B, i) => { q[i % 2] += B * axles[i >> 1].grip * surface; return q; }, [0, 0]), part!, dt) : this.diffs(want, Mw, dt, !!pedals);
    /** tracks: what the wheels in each did between them */
    const sums = [0, 1].map(() => ({ spare: 0, hold: 0, down: false, dirt: 0, along: 0 }));

    // --- tyres ---
    // (a track lies flat on the ground and is dragged over it wherever the two part, so it pulls with everything it has left)
    const catches = belt ? 1 : CATCH_UP;
    for (let i = 0; i < n; i++) {
      const ax = axles[i >> 1], N = free[i] ? 0 : this.load[i], B = bite[i], ws = c.wheels[i], nn = norm[i], r = at[i], o = on[i];
      ws.load = N / ax.rated;
      let mu = ax.grip * d.wheelGrip(i) * surface * clamp(1 - h.loadSensitivity * (B / ax.rated - 1), 0.5, 1.35);
      if (d.loadout.tyres === 'dirt') mu *= 1.06;
      if (d.loadout.tyres === 'reinforced') mu *= 0.96;
      const lw = Math.cos(this.steered[i]), sw = Math.sin(this.steered[i]);
      const across: V3 = [Y[0] * lw - F[0] * sw, Y[1] * lw - F[1] * sw, Y[2] * lw - F[2] * sw];
      mu *= treadOf(nn, across, this.spec.side);
      // flat on its side it turns without driving anything
      const flank = clamp((0.995 - Math.abs(dot3(nn, across))) / 0.045, 0, 1);
      const hand = ctl.handbrake && (belt ? this.held[i % 2] : ax.hand);
      if (hand) mu *= h.handbrakeGrip;
      // stock brakes are already as much as the tyres will take, so better ones get more out of the tyres as well
      if (brake && !hand) mu *= 1 + 0.05 * (d.loadout.fitted?.brakes ?? 0);
      const most = mu * B;
      let hold = 0;
      if (c.wrecked) hold = Math.max(most, ax.load * 0.3) * (c.model.bus ? 0.12 : 0.7);
      else if (hand) hold = Math.max(most * 0.9, 1500);
      else if (brake) hold = h.brakeForce * (part ? part[i] : ax.brake) * 0.5 * brake;
      const locked = hold > most;
      if (d.wheelOff[i]) hold += N * 0.6 + 800;
      let got = 0, vl = vF;
      ws.slip = ws.spin = 0;
      if (free[i] && this.load[i]) body.push([Z[0] * this.load[i] * dt, Z[1] * this.load[i] * dt, Z[2] * this.load[i] * dt], r);
      if (free[i]) this.load[i] = 0;
      if (N + this.pressed[i] > 0) {
        // along the ground: the way the tyre rolls, and square to it
        // (standing on its tail, that is square to the axle: the tyre itself points at the sky)
        const lie = dot3(roll[i], nn), square = Math.abs(lie) > 0.8, tilt = round ? edged(Math.abs(across[2])) * clamp(1.5 - Math.abs(F[2]) * 5, 0, 1) : 0;
        let D: V3 = square ? unit3(cross3(across, nn)) : unit3([roll[i][0] - nn[0] * lie, roll[i][1] - nn[1] * lie, roll[i][2] - nn[2] * lie]);
        // Leaning over, a steered wheel follows the line along which it cuts the ground, and that swings round further than the wheel does.
        // (not yet with its nose up or down as well: tumbling, it would trip over its wheels less often)
        if (tilt && !square) { const cut = unit3(cross3(across, nn)); D = unit3([0, 1, 2].map((k) => lerp(D[k], cut[k], tilt)) as V3); }
        const S = cross3(nn, D);
        const v = body.at(r), or: V3 | null = o && [body.p[0] + r[0] - o.body.p[0], body.p[1] + r[1] - o.body.p[1], body.p[2] + r[2] - o.body.p[2]];
        if (o) { const u = o.body.at(or!); for (let k = 0; k < 3; k++) v[k] -= u[k]; }
        vl = dot3(v, D);
        const vs = dot3(v, S), slow = (Math.abs(vl) * (m / n)) / dt;
        // up on two side wheels the power is fed in gently, to leave them grip to steer back under it with
        if (pedals?.feather) feed[i] = clamp(feed[i], -most * pedals.feather, most * pedals.feather);
        // at a crawl it sits down in the hollow it has made, instead of rolling to and fro in it
        const sat = under.press && !o && !want ? N * SITS * clamp(1 - Math.hypot(vl, vs), 0, 1) : 0;
        let Fx = feed[i] * flank - Math.sign(vl) * Math.min(hold, slow);
        const slip = Math.atan2(vs, Math.max(Math.abs(vl), 1.5)), q = Math.abs(slip) / h.peakSlip;
        const curve = q < 1 ? Math.sin((q * Math.PI) / 2) : Math.max(h.slideGrip, 1 - (1 - h.slideGrip) * Math.min(1, (q - 1) / 1.5));
        // the carcass takes a moment to wind up sideways, but a tyre slammed flat against the ground bites at once
        const slammed = Math.max(0, this.pressed[i] - 6 * ax.rated), pull = -Math.sign(slip) * curve * most * (belt ? belt.scrub : 1), quick = B > 0 ? slammed / Math.max(B, slammed) : 0;
        this.side[i] += (pull - this.side[i]) * quick;
        this.side[i] += (pull - this.side[i]) * Math.min(1, (Math.hypot(vl, vs) * dt) / Math.max(0.05, h.relaxLength) + dt * 4);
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
        const lag = (this.tread[i] - vl) * Math.sign(vl), spare = Math.min(catches * most, Math.sqrt(Math.max(0, most * most - Fy * Fy)) - Math.abs(Fx));
        if ((!hold || lag > 0) && spare > 0) Fx += clamp((this.tread[i] - vl) * Mw * 0.5 / dt, -spare, spare);
        if (locked) ws.spin = 1;
        // never enough to throw it back the other way in one step, which would make it shiver at a standstill
        const cap = Math.abs(vs) / body.give(r, S) / dt;
        if (Math.abs(Fy) > cap) this.side[i] = Fy = Math.sign(Fy) * cap;
        else if (sat) Fy = -Math.sign(vs) * Math.min(Math.max(sat, -Fy * Math.sign(vs)), Math.max(-Fy * Math.sign(vs), cap * 0.25));
        // turning on the spot, the ends of its footprint are dragged round over the ground. Rolling along, it lays down fresh
        // tread as it turns and hardly notices, and spinning on the power it has no grip left for it
        const spin = dot3(body.w, nn) - (o ? dot3(o.body.w, nn) : 0), arm = ax.width * SCRUB, drag = Math.abs(spin) * arm;
        if (drag > 1e-4) {
          const I = body.invI, about = 1 / (dot3(nn, F) ** 2 * I[0] + dot3(nn, Y) ** 2 * I[1] + dot3(nn, Z) ** 2 * I[2]);
          const twist = -Math.sign(spin) * Math.min((most * arm * drag * dt) / (drag + Math.abs(this.tread[i] - vl) + Math.abs(vs) + 0.12 * Math.abs(vl)), Math.abs(spin) * about * (0.8 / n));
          body.twist([nn[0] * twist, nn[1] * twist, nn[2] * twist]);
        }
        ws.slip = q > 1 ? Math.min(2, q - 0.7) : 0;
        got = Fx;
        // the ground holds the whole tyre, not its tread, so none of that turns the wheel
        if (sat) Fx -= Math.sign(vl) * Math.min(sat, Math.max(0, slow - Math.abs(Fx)));
        const j: V3 = [(nn[0] * N + D[0] * Fx + S[0] * Fy) * dt, (nn[1] * N + D[1] * Fx + S[1] * Fy) * dt, (nn[2] * N + D[2] * Fx + S[2] * Fy) * dt];
        body.push(j, r);
        // what a slope pushes back with, along the truck
        this.shove -= (nn[0] * F[0] + nn[1] * F[1]) * N;
        if (o) {
          // more than its panels can take, and they fold and spread it through the shell instead of tipping the thing over
          const k = clamp(FOLDS / N, 0.25, 1);
          o.body.push([-j[0], -j[1], -j[2]], [or![0] * k, or![1] * k, or![2] * k]);
        }
        const along = Math.hypot(v[0], v[1]);
        if (under.press && !o && Math.abs(across[2]) < SKIMS) {
          // leaning over, it digs in with one edge of its tread
          const l = Math.hypot(D[0], D[1]) || 1, edge = clamp((Math.abs(across[2]) - LEANT) / (SKIMS - LEANT), 0, 1);
          const drag = under.press({
            x: lerp(mid[i].x, body.p[0] + r[0], edge), y: lerp(mid[i].y, body.p[1] + r[1], edge), dx: D[0] / l, dy: D[1] / l, width: ax.width * lerp(1, 0.4, edge), radius: ax.radius,
            load: N + this.pressed[i], moved: (along + Math.abs(rate[i])) * dt, rolled: vl * dt, spin: this.tread[i] - vl, slide: vs, dt,
          }, body.p[2] + r[2]);
          if (drag > 0 && along > 0.1) { const f = -Math.min(Math.min(drag, N * PLOUGHS) * dt, along / body.give(r, unit3([v[0], v[1], 0]))) / along; body.push([v[0] * f, v[1] * f, 0], r); }
        }
        if (step[i] > 0 && along > 0.1) { const f = -Math.min((N * step[i]) / along, along / body.give(r, unit3([v[0], v[1], 0]))) / along; body.push([v[0] * f, v[1] * f, 0], r); }
      } else this.side[i] = 0;
      const spare = feed[i] - got, down = N + this.pressed[i] > 0, dirt = under.press && N > 0 && !o && !want ? N : 0;
      if (belt) { const q = sums[i % 2]; q.spare += spare; q.hold += hold; q.down ||= down; q.dirt += dirt; q.along += vl * part![i]; continue; }
      this.tread[i] = this.spun(this.tread[i], ax.radius, body, Mw, dt, spare, hold, down, dirt, vl);
      this.turned[i] = (this.turned[i] + (this.tread[i] / ax.radius) * dt) % (Math.PI * 2);
    }
    if (belt) sums.forEach((q, side) => {
      const t = this.spun(this.tread[side], axles[0].radius, body, m * this.spec.flywheel, dt, q.spare, q.hold, q.down, this.turning ? 0 : q.dirt, q.along);
      this.run[side] += t * dt;
      this.over[side] = q.down ? q.along : t;
      for (let i = side; i < n; i += 2) { this.tread[i] = t; this.turned[i] = (this.turned[i] + (t / axles[i >> 1].radius) * dt) % (Math.PI * 2); }
    });
  }

  /** new speed of a tread `M` heavy after `dt`: what the ground did not take of the engine's push goes into spinning it, and the brakes take it out again */
  private spun(was: number, R: number, body: Body, M: number, dt: number, spare: number, hold: number, down: boolean, dirt: number, vl: number) {
    let t = was + (spare / M) * dt;
    const drop = (hold / M) * dt + (down ? 0 : 0.6 * dt), { Y } = body;
    // off the power, dirt soon stops a wheel that is still spinning in it
    if (dirt && (t - vl) * Math.sign(t) > 1) t -= Math.sign(t - vl) * Math.min(((dirt * SPENDS) / M) * dt, Math.abs(t - vl));
    t = Math.abs(t) < drop ? 0 : t - Math.sign(t) * drop;
    t = clamp(t, -45, 80);
    // whatever sets a big wheel spinning turns the truck the other way: the nose comes up on the power in the air, and drops on the brakes
    if (this.spec.heavy) { const q = (was - t) * M * R; body.twist([Y[0] * q, Y[1] * q, Y[2] * q]); }
    return t;
  }

  /** a shaft between two ends that winds up as one gets ahead of the other, and slips past what it can hold: how far it is wound now, and how hard it pulls. */
  private tie(cap: number, wound: number, ahead: number, M: number, dt: number): [number, number] {
    const stiff = M * 1800, w = clamp(wound + ahead * dt, -cap / stiff, cap / stiff);
    return [w, clamp(stiff * w + M * 42 * ahead, -cap, cap)];
  }

  /** the engine's push `want` shared between wheels through the front, rear and centre diffs. All of them locked if `balancing` */
  private diffs(want: number, Mw: number, dt: number, balancing: boolean) {
    const { axles } = this.spec, feed = new Array<number>(axles.length * 2).fill(0);
    let last = -1;
    axles.forEach((ax, k) => {
      if (!ax.drive) return;
      const l = k * 2, r = l + 1, own = want * ax.drive;
      const holds = (lock: number, load: number, pull: number) => (lock >= 0.99 ? load * 1.5 : lock * (0.35 * load + 0.9 * Math.abs(pull)));
      const [w, f] = this.tie(holds(balancing ? 1 : ax.lock, ax.load, own / 2), this.wind[k], this.tread[l] - this.tread[r], Mw, dt);
      this.wind[k] = w; feed[l] += own / 2 - f; feed[r] += own / 2 + f;
      if (last >= 0) {
        const p = last * 2, [w2, f2] = this.tie(holds(balancing ? 1 : this.spec.centre, ax.load * 2, own), this.shaft[k], (this.tread[p] + this.tread[p + 1] - this.tread[l] - this.tread[r]) / 2, Mw, dt);
        this.shaft[k] = w2; feed[p] -= f2 / 2; feed[p + 1] -= f2 / 2; feed[l] += f2 / 2; feed[r] += f2 / 2;
      }
      last = k;
    });
    return feed;
  }

  /** the handbrake holds the track on the inside of the turn, or both if it is not turning. Is just one of them held? */
  private hold(c: Car) {
    const on = !c.wrecked && c.controls.handbrake, side = Math.abs(c.controls.steer) > 0.15 ? Math.sign(c.controls.steer) : 0;
    this.held = [on && side <= 0, on && side >= 0];
    return this.held[0] !== this.held[1];
  }

  /**
   * The same for tracks. What joins them is a diff locked solid, which keeps it straight. Steering asks that diff for a
   * difference in speed, over the ground and not just between treads that may be slipping, so one track runs ahead of the
   * other, or backwards if it is standing still. A track can only grip
   * so much (`each`, N, and `grab` between them), and turning comes first: the driver eases off the power for it, or it would only plough straight on.
   *
   * With one track hanging, or its belly on something, the ground says nothing about how fast either is turning. Then it
   * goes by the treads themselves: both turn together, and whichever has hold of anything gets all of the engine.
   */
  private steerTracks(c: Car, belt: Tracks, want: number, vF: number, power: number, each: number[], part: number[], dt: number) {
    const { axles } = this.spec, grab = (each[0] + each[1]) / 2, ctl = c.controls, live = !c.wrecked, lever = live ? c.steerAngle / c.handling.steerMax : 0;
    // backwards it steers the way a car does, tail first
    const back = vF < -1 || (vF < 0.8 && ctl.brake > 0 && !ctl.throttle);
    this.way = clamp(this.way + (back ? -dt : dt) * 5, -1, 1);
    const ask = lever * this.way * Math.min(ctl.throttle || ctl.brake ? belt.arc : belt.spin, belt.corner / Math.max(0.1, Math.abs(vF))) * 2 * axles[0].y;
    this.turning = live && Math.abs(lever) > 0.05;
    let push = [want / 2, want / 2];
    if (this.held[0] || this.held[1]) {
      this.wind[0] = 0;
      if (!this.held[0]) push = [want, 0]; else if (!this.held[1]) push = [0, want];
    } else {
      // how far it is from standing squarely on both, 0 to 1
      const hung = 1 - clamp((Math.min(each[0], each[1]) / (axles[0].grip * c.mass * G * 0.5) - HUNG) / HUNG, 0, 1);
      const [w, f] = this.tie(Math.min(belt.effort, power / Math.max(1, Math.abs(ask))), this.wind[0], lerp(this.over[0] - this.over[1], this.tread[0] - this.tread[1], hung) - ask, c.mass * this.spec.flywheel, dt);
      this.wind[0] = w;
      const room = Math.max(grab * EASED, grab - Math.abs(f)), own = clamp(want / 2, -room, room);
      // (and a track that has broken loose gets no more until it has caught up)
      push = [own - f, own + f].map((q, i) => {
        const loose = clamp(1 - (Math.sign(q) * (this.tread[i] - this.over[i]) - LOOSE) / LOOSE, 0, 1);
        return lerp(clamp(q, -grab, grab) * loose, clamp(want / 2, -grab, grab) * loose + (q - own), hung);
      });
    }
    return part.map((q, i) => push[i % 2] * q);
  }
}
