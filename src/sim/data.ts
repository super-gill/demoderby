import type { Build } from './build';
import { DEFAULT_HANDLING, Handling } from './types';

export type CarClass = 'compact' | 'sedan' | 'estate' | 'pickup' | 'suv' | 'van' | 'coupe' | 'monster' | 'coach' | 'trophy' | 'tank' | 'caravan';

/** nose: engine up front, tank at the back. tail: the other way about, tank between the axles. middle: all of it low down inside the frame, under the cockpit */
export type Layout = 'nose' | 'tail' | 'middle';

/** Four separately sprung wheels: where they sit, and how the suspension behaves. Anything left out is as on the monster truck (`OFF_ROAD`). */
export interface OffRoad {
  /** how far out the wheels are, how fat, and the footprint that meets walls */
  wheelY: number; tyreWidth: number; halfL: number; halfW: number;
  /** how far a wheel hangs below its resting place in the air, m */
  droop?: number;
  /** wheel travel from hanging free to the bump stops, m */
  travel?: number;
  /** how hard it is to pitch and to roll, m2 (per kg) */
  spread?: [number, number];
  /** share of the front wheels' steering the rear wheels do the other way */
  rearSteer?: number;
  /** kg. Given, a wheel takes time to drop: at speed it skims from crest to crest and cannot reach the bottom of every hole */
  unsprung?: number;
  /** m/s of wheel movement the dampers start giving way at, so sharp bumps are not passed on. Left out, they never do */
  blowOff?: number;
  /** anti-roll bars, as a share of the springs */
  bar?: number;
  /** how much more than its weight says it squats under power and dives under braking */
  squat?: number;
  /** share of a bottomed-out landing the bump stops give back */
  bounce?: number;
  /** how hard each wheel is to spin up, as weight at its rim (share of the truck's). In the air it is what throttle and brake turn the truck with */
  flywheel?: number;
  /** grip of the edges and sidewalls of its tyres, as a share of the tread's. Big lugs all the way round dig in even better */
  edge?: number;
  /** pedals hold it up on one axle, for wheelies and nose stands. Without that it drops back on its wheels unless it is thrown right over */
  stunts?: boolean;
  /** how hard the wheels dig in when it comes down sideways, rad/s of roll per m/s of slide. On loose ground that, not cornering, is what rolls it */
  dig?: number;
  /** what rolls and hard landings hurt, besides hits from the side: only the look of its bodywork, or everything, suspension and steering too */
  fragile?: 'body' | 'all';
  /** too light to climb over cars: it runs into them like anything else */
  light?: boolean;
  /** it runs on tracks: `wheelY` and `tyreWidth` are then where they are and how wide, and `wheelbase` how much of their length is on the ground */
  /** its hull slopes up to the nose and tail, by `rise` over the last `run` metres, so it rides over what is lower than that */
  bow?: { rise: number; run: number };
  tracks?: Tracks;
}

/** A pair of endless tracks. Each is a row of sprung wheels with one belt round them, so they all turn together. Speeds, power and brakes are in `handling`, as for anything else */
export interface Tracks {
  /** wheels on each side that carry the weight */
  rollers: number;
  /** where each of those is, as a share of the way from the first to the last. Left out, they are evenly spaced */
  at?: number[];
  /** the wheel at each end that the track goes round, front then rear: how far beyond the last of those it is, and how much higher, m */
  ends: [{ out: number; up: number }, { out: number; up: number }];
  /** quickest that it turns, rad/s: on the spot, and with a pedal down as well, so that it drives round instead. And how hard it turns at speed, m/s2 sideways */
  spin: number; arc: number; corner: number;
  /** the most that the steering can push one track forward and the other back with, N */
  effort: number;
  /** grip sideways, as a share of its grip forwards: it has to slide that way to turn at all */
  scrub: number;
  /** how much better than a big lugged tyre its cleats bite into the edge of something that folds, so how tall a thing it climbs */
  bite: number;
}
export const OFF_ROAD = { droop: 0.38, travel: 0.62, spread: [2.9, 1.25] as [number, number], rearSteer: 0.55, bar: 0, squat: 1, flywheel: 0.038, edge: 1.35, stunts: true, dig: 0, fragile: 'body' as 'body' | 'all', light: false };

/** Something to be pulled along by the coupling on its drawbar. Its wheels, weight and springs are in `handling`, as for anything else */
export interface Trailer {
  /** how far ahead of its body the coupling is, and how high, m */
  bar: number; high: number;
  /** where each axle is, m ahead of the centre of mass, front to back. Behind it, some of the weight sits on the coupling, which is what keeps it from swaying */
  axles: number[];
  /** N that tears the coupling off (hitch.ts) */
  holds: number;
  /** how far round it swings before the drawbar meets the bumper, and how far over it can lean before the coupling binds, rad */
  swing: number; tilt: number;
  /** N m of rubbing in the coupling, against swaying */
  rub: number;
  /** how hard it brakes itself when it runs up against what is pulling it, as a multiple of that push */
  overrun: number;
  /** what is in it, in the order that it falls out once a wall has gone */
  aboard: string[];
}

/**
 * Original car bodies. Dimensions in metres, x forward from the centre.
 * The body is drawn as a loft: lower body, a rounded shoulder, then a glasshouse whose
 * roof is pulled in by the screen rakes, so every class reads by silhouette.
 */
export interface CarModel {
  id: string;
  cls: CarClass;
  name: string;
  blurb: string;
  length: number;
  width: number;
  rideHeight: number; // bottom of the body above the ground
  bodyHeight: number; // sill to shoulder line
  shoulder: number; // inset of the rounded top edge
  noseDrop: number; // how far the bonnet slopes down to the nose
  tailDrop: number;
  cabinFront: number; // base of the windscreen
  cabinRear: number; // base of the rear screen
  cabinInset: number;
  cabinHeight: number;
  rakeFront: number; // windscreen lean, m back at roof height
  rakeRear: number;
  tumble: number; // roof narrower than the waist, m per side
  bed?: boolean; // pickup bed behind the cab
  /** side window pillars as fractions of the cabin length, 0 = rear screen, 1 = windscreen */
  pillars?: number[];
  /** side glass only ahead of this fraction (panel van: windows in the cab doors only) */
  glassFrom?: number;
  /** doors run from the windscreen back to this fraction of the cabin */
  doorFrom: number;
  roofRails?: boolean;
  spare?: boolean; // spare wheel on the tailgate
  grille: number; // grille width as a fraction of the nose
  bumper: 'chrome' | 'black' | 'bar';
  wheelRadius: number;
  /** how it is put together, which is what decides how much it can take (build.ts) */
  build: Build;
  /** where its engine, radiator, tank and steering gear are: engine in the nose unless it says so. This is for what gets hurt; its balance is in `handling` */
  layout?: Layout;
  /** how thick its metal is, against others built the same way */
  gauge?: number;
  /** stands on four separately sprung wheels and can roll over (wheels.ts, balance.ts) */
  monster?: OffRoad;
  /** a coach somebody drives: engine and radiator in the tail, and long enough that walls and ramps are felt along its length */
  bus?: boolean;
  /** which make of tank it is drawn as (render/pairs.ts). A full tank and the racer cut down from it share one, and so a hull, wheels and what is left of the turret */
  make?: 'mabel' | 'olga' | 'colette' | 'dot' | 'agatha';
  /** its driver sits out in the open inside a roll cage, where another of its kind has a cab or a turret */
  open?: boolean;
  /** open exhausts, straight off the engine: where each ends. They are loud and spit flame */
  pipes?: [number, number, number][];
  /** it has no engine and is towed */
  trailer?: Trailer;
  /** where on it a trailer couples up, m ahead of its middle and above the ground. Left out, that is a ball behind the back bumper, at the height the trailer needs */
  hitch?: { x: number; z: number };
  handling: Partial<Handling>;
}

export const CAR_MODELS: CarModel[] = [
  {
    id: 'pip', cls: 'compact', name: 'Pip', blurb: 'Compact hatchback. Front drive, grippy and nimble, made of tin foil.',
    length: 3.9, width: 1.72, rideHeight: 0.3, bodyHeight: 0.52, shoulder: 0.12, noseDrop: 0.14, tailDrop: 0.04,
    cabinFront: 0.85, cabinRear: -1.7, cabinInset: 0.12, cabinHeight: 0.62, rakeFront: 0.75, rakeRear: 0.14, tumble: 0.1, wheelRadius: 0.31,
    pillars: [0.44], doorFrom: 0.44, grille: 0.45, bumper: 'black',
    build: 'unibody', gauge: 0.72, handling: { mass: 1000, wheelbase: 2.45, enginePower: 110, drive: 'FWD', gripFront: 1.05, gripRear: 1.0, slideGrip: 0.85, cgFront: 0.6, cgHeight: 0.5, inertiaScale: 0.85, rollGain: 4, rollFreq: 1.7, rollBalance: 0.6 },
  },
  {
    id: 'longhorn', cls: 'sedan', name: 'Longhorn', blurb: 'Full-size rear-drive sedan. Soft, heavy and hard to kill.',
    length: 5.1, width: 1.98, rideHeight: 0.32, bodyHeight: 0.56, shoulder: 0.13, noseDrop: 0.1, tailDrop: 0.06,
    cabinFront: 0.8, cabinRear: -1.3, cabinInset: 0.14, cabinHeight: 0.54, rakeFront: 0.62, rakeRear: 0.48, tumble: 0.12, wheelRadius: 0.34,
    pillars: [0.5], doorFrom: 0.12, grille: 0.7, bumper: 'chrome',
    build: 'unibody', gauge: 1.05, handling: { mass: 1650, wheelbase: 2.95, enginePower: 170, gripRear: 1.0, slideGrip: 0.82, inertiaScale: 1.1, rollGain: 6.5, rollFreq: 1.2, rollDamping: 0.3, pitchGain: 4, pitchFreq: 1.3, rollBalance: 0.6 },
  },
  {
    id: 'mule', cls: 'estate', name: 'Mule', blurb: 'Estate wagon. Long, heavy tail and a lot of metal to crumple.',
    length: 5.25, width: 1.98, rideHeight: 0.32, bodyHeight: 0.58, shoulder: 0.12, noseDrop: 0.1, tailDrop: 0.02,
    cabinFront: 1.0, cabinRear: -2.4, cabinInset: 0.13, cabinHeight: 0.58, rakeFront: 0.62, rakeRear: 0.08, tumble: 0.1, wheelRadius: 0.34,
    pillars: [0.68, 0.36], doorFrom: 0.36, roofRails: true, grille: 0.6, bumper: 'chrome',
    build: 'unibody', gauge: 1.12, handling: { mass: 1800, wheelbase: 3.05, enginePower: 160, gripFront: 0.98, gripRear: 1.04, inertiaScale: 1.2, slideGrip: 0.85, rollGain: 6, rollFreq: 1.3, rollBalance: 0.64, diffRear: 0.1 },
  },
  {
    id: 'ox', cls: 'pickup', name: 'Ox', blurb: 'Pickup truck. Heavy nose, light empty bed, so the tail steps out.',
    length: 5.3, width: 2.0, rideHeight: 0.55, bodyHeight: 0.62, shoulder: 0.07, noseDrop: 0.04, tailDrop: 0, bed: true,
    cabinFront: 1.15, cabinRear: -0.35, cabinInset: 0.1, cabinHeight: 0.62, rakeFront: 0.4, rakeRear: 0.04, tumble: 0.08, wheelRadius: 0.46,
    doorFrom: 0.12, grille: 0.85, bumper: 'bar',
    build: 'ladder', handling: { mass: 1850, wheelbase: 3.2, enginePower: 185, cgFront: 0.6, cgHeight: 0.7, gripFront: 1.0, gripRear: 0.94, slideGrip: 0.82, inertiaScale: 1.15, rollGain: 6, rollFreq: 1.4, rollBalance: 0.58 },
  },
  {
    id: 'bison', cls: 'suv', name: 'Bison', blurb: 'Boxy four-wheel-drive SUV. Tall, tough, rolls like a ship.',
    length: 4.75, width: 2.0, rideHeight: 0.58, bodyHeight: 0.62, shoulder: 0.08, noseDrop: 0.05, tailDrop: 0,
    cabinFront: 0.95, cabinRear: -2.05, cabinInset: 0.1, cabinHeight: 0.68, rakeFront: 0.45, rakeRear: 0.05, tumble: 0.08, wheelRadius: 0.47,
    pillars: [0.62, 0.3], doorFrom: 0.3, roofRails: true, spare: true, grille: 0.75, bumper: 'bar',
    build: 'ladder', handling: { mass: 2050, wheelbase: 2.8, enginePower: 180, drive: 'AWD', cgHeight: 0.85, gripFront: 1.0, gripRear: 1.02, slideGrip: 0.84, inertiaScale: 1.15, rollGain: 7.5, rollFreq: 1.3, rollDamping: 0.35, rollBalance: 0.62, pitchGain: 4.5, diffRear: 0.1, brace: 0.5, diffCentre: 0.1 },
  },
  {
    id: 'hauler', cls: 'van', name: 'Hauler', blurb: 'Panel van. Windows up front only, a brick on wheels with huge body roll.',
    length: 5.0, width: 2.0, rideHeight: 0.38, bodyHeight: 0.62, shoulder: 0.08, noseDrop: 0.08, tailDrop: 0,
    cabinFront: 1.6, cabinRear: -2.45, cabinInset: 0.06, cabinHeight: 0.98, rakeFront: 0.6, rakeRear: 0.02, tumble: 0.05, wheelRadius: 0.36,
    glassFrom: 0.78, doorFrom: 0.72, grille: 0.6, bumper: 'black',
    build: 'unibody', gauge: 1, handling: { mass: 1950, wheelbase: 3.1, enginePower: 150, cgFront: 0.55, cgHeight: 0.9, gripFront: 0.98, gripRear: 1.02, slideGrip: 0.84, inertiaScale: 1.2, rollGain: 8, rollFreq: 1.2, rollDamping: 0.32, rollBalance: 0.63, pitchGain: 5, diffRear: 0.1, brace: 0.5 },
  },
  {
    id: 'jackal', cls: 'coupe', name: 'Jackal', blurb: 'Muscle coupe. Long bonnet, big engine, tail-happy, crumples easily.',
    length: 4.8, width: 1.9, rideHeight: 0.28, bodyHeight: 0.5, shoulder: 0.12, noseDrop: 0.08, tailDrop: 0.05,
    cabinFront: 0.15, cabinRear: -1.35, cabinInset: 0.14, cabinHeight: 0.46, rakeFront: 0.65, rakeRear: 0.75, tumble: 0.12, wheelRadius: 0.34,
    doorFrom: 0.3, grille: 0.8, bumper: 'chrome',
    build: 'unibody', gauge: 0.95, handling: { mass: 1400, wheelbase: 2.75, enginePower: 205, gripFront: 1.02, gripRear: 0.97, slideGrip: 0.8, inertiaScale: 0.95, cgFront: 0.54, cgHeight: 0.48, rollGain: 3.5, rollFreq: 1.9, rollBalance: 0.55 },
  },
];

/** Test vehicle, kept out of CAR_MODELS so rivals and banger night never pick it. */
export const MONSTER_TRUCK: CarModel = {
  id: 'doris', cls: 'monster', name: 'Big Doris', blurb: 'Monster truck. Climbs over cars and flattens them.',
  length: 5.0, width: 2.05, rideHeight: 1.62, bodyHeight: 0.62, shoulder: 0.09, noseDrop: 0.08, tailDrop: 0, bed: true,
  cabinFront: 1.0, cabinRear: -0.6, cabinInset: 0.1, cabinHeight: 0.62, rakeFront: 0.5, rakeRear: 0.08, tumble: 0.1, wheelRadius: 0.88,
  doorFrom: 0.12, grille: 0.8, bumper: 'bar',
  build: 'monster', layout: 'middle',
  monster: { wheelY: 1.2, tyreWidth: 0.86, halfL: 2.75, halfW: 1.63 },
  handling: {
    mass: 4600, wheelbase: 3.6, enginePower: 730, maxDriveForce: 46000, drag: 20, rolling: 700, brakeForce: 46000, reverseForce: 24000, drive: 'AWD',
    cgFront: 0.52, cgHeight: 1.15, gripFront: 1.31, gripRear: 1.29, peakSlip: 0.24, slideGrip: 0.86, inertiaScale: 1.0, steerMax: 0.55, steerSpeed: 2.4, steerHighSpeed: 0.6,
    pitchFreq: 1.15, pitchDamping: 0.24, relaxLength: 1.4, restitution: 0.15,
  },
};

/** Desert racer. Like the monster truck it has its own menu button and is kept out of CAR_MODELS. */
export const TROPHY_TRUCK: CarModel = {
  id: 'dustdevil', cls: 'trophy', name: 'Dust Devil', blurb: 'Trophy truck. Light, very fast, and floats over ground that would break anything else.',
  length: 5.1, width: 1.6, rideHeight: 0.72, bodyHeight: 0.52, shoulder: 0.1, noseDrop: 0.2, tailDrop: 0, bed: true,
  cabinFront: 0.85, cabinRear: -0.75, cabinInset: 0.05, cabinHeight: 0.6, rakeFront: 0.62, rakeRear: 0.14, tumble: 0.1, wheelRadius: 0.5,
  doorFrom: 0.1, grille: 0.7, bumper: 'bar',
  build: 'tubular',
  monster: {
    wheelY: 1.0, tyreWidth: 0.36, halfL: 2.5, halfW: 1.16,
    droop: 0.3, travel: 1.05, spread: [2.3, 0.75], rearSteer: 0, unsprung: 130, blowOff: 4, bar: 0.2, squat: 1.8, bounce: 0.15, flywheel: 0.013, edge: 0.6, stunts: false, dig: 0.45, fragile: 'all', light: true,
  },
  handling: {
    mass: 2500, wheelbase: 3.3, enginePower: 520, maxDriveForce: 17500, drag: 3.6, rolling: 350, brakeForce: 30000, reverseForce: 9000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.72, gripFront: 1.2, gripRear: 1.06, peakSlip: 0.17, slideGrip: 0.82, handbrakeGrip: 0.35, inertiaScale: 1,
    steerMax: 0.62, steerSpeed: 3, steerHighSpeed: 0.42, counterSteer: 0.7,
    pitchFreq: 0.95, pitchDamping: 0.78, relaxLength: 0.7, loadSensitivity: 0.25, restitution: 0.18,
  },
};

/** Tracked. Like the trucks it has its own menu button and is kept out of CAR_MODELS. No gun: the turret is along for the ride. */
export const TANK: CarModel = {
  id: 'beryl', cls: 'tank', name: 'Beryl', blurb: 'Ministry surplus. 26 tonnes on tracks, turns on the spot, and does not go round things.',
  length: 5.3, width: 1.7, rideHeight: 0.5, bodyHeight: 0.92, shoulder: 0.1, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.15, cabinRear: -1.15, cabinInset: 0.05, cabinHeight: 0.72, rakeFront: 0.45, rakeRear: 0.3, tumble: 0.18, wheelRadius: 0.36,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', layout: 'tail',
  monster: {
    wheelY: 1.2, tyreWidth: 0.7, halfL: 3.02, halfW: 1.55,
    droop: 0.1, travel: 0.4, spread: [3.2, 1.05], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.02, edge: 0.5, stunts: false,
    bow: { rise: 0.9, run: 1.2 }, tracks: { rollers: 6, ends: [{ out: 0.74, up: 0.4 }, { out: 0.7, up: 0.3 }], spin: 1.2, arc: 0.8, corner: 5, effort: 130000, scrub: 0.7, bite: 2 },
  },
  handling: {
    mass: 26000, wheelbase: 3.9, enginePower: 750, maxDriveForce: 170000, drag: 100, rolling: 12000, brakeForce: 190000, reverseForce: 110000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.95, gripFront: 0.95, gripRear: 0.95, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.9, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.3, steerMax: 0.5, steerSpeed: 3, steerHighSpeed: 1, counterSteer: 0, pitchFreq: 1.6, pitchDamping: 0.4, revs: 6, restitution: 0.05,
  },
};

/** The other tank: most of the armour cut off, the turret left on the bench, and a racing engine. It corners past what its tracks can hold, so it slides. */
export const RACING_TANK: CarModel = {
  id: 'gladys', cls: 'tank', name: 'Gladys', blurb: 'Racing tank. Nine tonnes, no turret, twelve open pipes. Goes round corners sideways and through most other things.',
  length: 4.7, width: 1.5, rideHeight: 0.46, bodyHeight: 0.66, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.95, cabinRear: -0.5, cabinInset: 0.04, cabinHeight: 0.84, rakeFront: 0.42, rakeRear: 0.16, tumble: 0.14, wheelRadius: 0.34,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.7, layout: 'tail', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1, 2, 3, 4, 5].map((k): [number, number, number] => [-0.86 - k * 0.2, s * 0.86, 1.5])),
  monster: {
    wheelY: 1.08, tyreWidth: 0.46, halfL: 2.55, halfW: 1.31,
    droop: 0.16, travel: 0.5, spread: [2.3, 0.85], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.03, edge: 0.5, stunts: false,
    bow: { rise: 0.66, run: 1.05 }, tracks: { rollers: 5, ends: [{ out: 0.66, up: 0.36 }, { out: 0.62, up: 0.28 }], spin: 2.4, arc: 1.5, corner: 11, effort: 60000, scrub: 0.42, bite: 2 },
  },
  handling: {
    mass: 9000, wheelbase: 3.2, enginePower: 1000, maxDriveForce: 68000, drag: 17, rolling: 3500, brakeForce: 80000, reverseForce: 42000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.74, gripFront: 1.05, gripRear: 1.05, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.8, loadSensitivity: 0.05, relaxLength: 0.6,
    inertiaScale: 1.1, steerMax: 0.5, steerSpeed: 3, steerHighSpeed: 1, counterSteer: 0.18, pitchFreq: 1.5, pitchDamping: 0.36, revs: 8, restitution: 0.08,
  },
};

/**
 * More pairs, each a full tank and what is left once somebody has gone racing in it. Of the first three, one is tall, soft and heavy with a cast
 * hull like a boat, one low, flat and loose on five big wheels, and one small and quick with its engine in the nose.
 */
export const MABEL: CarModel = {
  id: 'mabel', cls: 'tank', make: 'mabel', name: 'Mabel', blurb: 'Thirty four tonnes and tall with it. Soft, steady, slow to turn, and nothing on the ground slows her down.',
  length: 6.3, width: 1.9, rideHeight: 0.52, bodyHeight: 0.98, shoulder: 0.1, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.45, cabinRear: -1.2, cabinInset: -0.12, cabinHeight: 0.92, rakeFront: 0.8, rakeRear: 0.35, tumble: 0.34, wheelRadius: 0.36,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 1.15, layout: 'tail',
  monster: {
    wheelY: 1.36, tyreWidth: 0.72, halfL: 3.36, halfW: 1.72,
    droop: 0.16, travel: 0.52, spread: [4, 1.35], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.02, edge: 0.5, stunts: false,
    bow: { rise: 0.92, run: 1.35 }, tracks: { rollers: 6, ends: [{ out: 0.74, up: 0.42 }, { out: 0.72, up: 0.36 }], spin: 0.85, arc: 0.6, corner: 4, effort: 190000, scrub: 0.75, bite: 2.2 },
  },
  handling: {
    mass: 34000, wheelbase: 4.3, enginePower: 950, maxDriveForce: 230000, drag: 210, rolling: 16000, brakeForce: 240000, reverseForce: 130000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 1.05, gripFront: 0.98, gripRear: 0.98, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.9, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.35, steerMax: 0.5, steerSpeed: 2.2, steerHighSpeed: 1, counterSteer: 0, pitchFreq: 1.25, pitchDamping: 0.34, revs: 6, restitution: 0.05,
  },
};
export const RACING_MABEL: CarModel = {
  id: 'maisie', cls: 'tank', make: 'mabel', name: 'Maisie', blurb: 'Mabel with twenty one tonnes cut off. The fastest thing on tracks, once it is pointing the right way.',
  length: 5.7, width: 1.75, rideHeight: 0.52, bodyHeight: 0.74, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.05, cabinRear: -0.6, cabinInset: 0.1, cabinHeight: 0.86, rakeFront: 0.46, rakeRear: 0.16, tumble: 0.16, wheelRadius: 0.36,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.8, layout: 'tail', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1, 2, 3, 4, 5].map((k): [number, number, number] => [-1 - k * 0.24, s * 0.72, 1.98])),
  monster: {
    wheelY: 1.24, tyreWidth: 0.54, halfL: 3.08, halfW: 1.51,
    droop: 0.22, travel: 0.64, spread: [3.2, 1.1], rearSteer: 0, bar: 0, bounce: 0.08, flywheel: 0.03, edge: 0.5, stunts: false,
    bow: { rise: 0.78, run: 1.25 }, tracks: { rollers: 6, ends: [{ out: 0.7, up: 0.38 }, { out: 0.68, up: 0.32 }], spin: 1.7, arc: 1.05, corner: 9, effort: 82000, scrub: 0.5, bite: 2.2 },
  },
  handling: {
    mass: 13000, wheelbase: 3.9, enginePower: 1550, maxDriveForce: 92000, drag: 19, rolling: 4600, brakeForce: 105000, reverseForce: 55000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.82, gripFront: 1.02, gripRear: 1.02, peakSlip: 0.2, slideGrip: 0.92, handbrakeGrip: 0.8, loadSensitivity: 0.05, relaxLength: 0.6,
    inertiaScale: 1.25, steerMax: 0.5, steerSpeed: 2.4, steerHighSpeed: 1, counterSteer: 0.26, pitchFreq: 1.22, pitchDamping: 0.32, revs: 8, restitution: 0.06,
  },
};

export const OLGA: CarModel = {
  id: 'olga', cls: 'tank', make: 'olga', name: 'Olga', blurb: 'Low, flat, and built by the thousand. Rides like a shed, and hangs its tail out when it turns.',
  length: 5.5, width: 1.8, rideHeight: 0.44, bodyHeight: 0.76, shoulder: 0.1, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.15, cabinRear: -0.95, cabinInset: -0.1, cabinHeight: 0.66, rakeFront: 0.72, rakeRear: 0.62, tumble: 0.55, wheelRadius: 0.41,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', layout: 'tail',
  monster: {
    wheelY: 1.25, tyreWidth: 0.66, halfL: 3.05, halfW: 1.58,
    droop: 0.08, travel: 0.3, spread: [3.1, 1.05], rearSteer: 0, bar: 0, bounce: 0.12, flywheel: 0.02, edge: 0.5, stunts: false,
    bow: { rise: 0.62, run: 1 }, tracks: { rollers: 5, at: [0, 0.31, 0.54, 0.77, 1], ends: [{ out: 0.74, up: 0.24 }, { out: 0.74, up: 0.18 }], spin: 1.05, arc: 0.95, corner: 7.5, effort: 125000, scrub: 0.52, bite: 1.8 },
  },
  handling: {
    mass: 22000, wheelbase: 3.8, enginePower: 640, maxDriveForce: 150000, drag: 82, rolling: 9500, brakeForce: 150000, reverseForce: 80000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.78, gripFront: 0.92, gripRear: 0.92, peakSlip: 0.2, slideGrip: 0.88, handbrakeGrip: 0.85, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.2, steerMax: 0.5, steerSpeed: 3.2, steerHighSpeed: 1, counterSteer: 0.05, pitchFreq: 1.95, pitchDamping: 0.3, revs: 6, restitution: 0.06,
  },
};
export const RACING_OLGA: CarModel = {
  id: 'katya', cls: 'tank', make: 'olga', name: 'Katya', blurb: 'Olga from the knees down. Flat on the floor, stiff as a door, and happiest going sideways.',
  length: 4.9, width: 1.6, rideHeight: 0.42, bodyHeight: 0.6, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.95, cabinRear: -0.5, cabinInset: 0.08, cabinHeight: 0.8, rakeFront: 0.44, rakeRear: 0.16, tumble: 0.16, wheelRadius: 0.4,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.7, layout: 'tail', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1, 2, 3, 4, 5].map((k): [number, number, number] => [-0.92 - k * 0.2, s * 1.16, 1.2])),
  monster: {
    wheelY: 1.14, tyreWidth: 0.5, halfL: 2.74, halfW: 1.39,
    droop: 0.12, travel: 0.4, spread: [2.3, 0.9], rearSteer: 0, bar: 0, bounce: 0.12, flywheel: 0.03, edge: 0.5, stunts: false,
    bow: { rise: 0.52, run: 0.95 }, tracks: { rollers: 5, at: [0, 0.31, 0.54, 0.77, 1], ends: [{ out: 0.7, up: 0.24 }, { out: 0.7, up: 0.18 }], spin: 2.1, arc: 1.6, corner: 12, effort: 64000, scrub: 0.4, bite: 1.9 },
  },
  handling: {
    mass: 9500, wheelbase: 3.4, enginePower: 980, maxDriveForce: 68000, drag: 20, rolling: 3700, brakeForce: 80000, reverseForce: 42000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.62, gripFront: 1.04, gripRear: 1.04, peakSlip: 0.22, slideGrip: 0.88, handbrakeGrip: 0.78, loadSensitivity: 0.05, relaxLength: 0.6,
    inertiaScale: 1.1, steerMax: 0.5, steerSpeed: 3.4, steerHighSpeed: 1, counterSteer: 0.18, pitchFreq: 1.8, pitchDamping: 0.34, revs: 8, restitution: 0.08,
  },
};

export const COLETTE: CarModel = {
  id: 'colette', cls: 'tank', make: 'colette', name: 'Colette', blurb: 'Thirteen tonnes, engine in the nose, turret at the back. Darts about, and minds what it hits.',
  length: 4.7, width: 1.5, rideHeight: 0.4, bodyHeight: 0.72, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.45, cabinRear: -1.75, cabinInset: -0.05, cabinHeight: 0.78, rakeFront: 0.5, rakeRear: 0.12, tumble: 0.2, wheelRadius: 0.31,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.75, layout: 'nose',
  monster: {
    wheelY: 1.06, tyreWidth: 0.42, halfL: 2.5, halfW: 1.27,
    droop: 0.12, travel: 0.42, spread: [2.3, 0.85], rearSteer: 0, bar: 0, bounce: 0.12, flywheel: 0.02, edge: 0.5, stunts: false,
    bow: { rise: 0.56, run: 0.9 }, tracks: { rollers: 5, ends: [{ out: 0.6, up: 0.4 }, { out: 0.5, up: 0.12 }], spin: 1.9, arc: 1.35, corner: 8.5, effort: 82000, scrub: 0.78, bite: 1.9 },
  },
  handling: {
    mass: 13000, wheelbase: 3, enginePower: 480, maxDriveForce: 90000, drag: 45, rolling: 5000, brakeForce: 100000, reverseForce: 60000, drive: 'AWD',
    cgFront: 0.51, cgHeight: 0.8, gripFront: 0.96, gripRear: 0.96, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.85, loadSensitivity: 0.05, relaxLength: 0.45,
    inertiaScale: 1.15, steerMax: 0.5, steerSpeed: 4, steerHighSpeed: 1, counterSteer: 0.05, pitchFreq: 1.75, pitchDamping: 0.36, revs: 6, restitution: 0.07,
  },
};
export const RACING_COLETTE: CarModel = {
  id: 'fifi', cls: 'tank', make: 'colette', name: 'Fifi', blurb: 'What is left of Colette. Under six tonnes, turns like a dropped cat, and weighs nothing in an argument.',
  length: 4.2, width: 1.4, rideHeight: 0.4, bodyHeight: 0.58, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.05, cabinRear: -1.4, cabinInset: 0.04, cabinHeight: 0.82, rakeFront: 0.4, rakeRear: 0.14, tumble: 0.14, wheelRadius: 0.31,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.6, layout: 'nose', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1, 2, 3].map((k): [number, number, number] => [0.98 - k * 0.21, s * 0.98, 1.24])),
  monster: {
    wheelY: 1, tyreWidth: 0.36, halfL: 2.26, halfW: 1.18,
    droop: 0.16, travel: 0.5, spread: [1.8, 0.75], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.03, edge: 0.5, stunts: false,
    bow: { rise: 0.48, run: 0.85 }, tracks: { rollers: 5, ends: [{ out: 0.56, up: 0.36 }, { out: 0.46, up: 0.12 }], spin: 3.2, arc: 2.2, corner: 13, effort: 48000, scrub: 0.74, bite: 2 },
  },
  handling: {
    mass: 5800, wheelbase: 2.65, enginePower: 640, maxDriveForce: 48000, drag: 15, rolling: 2300, brakeForce: 54000, reverseForce: 28000, drive: 'AWD',
    cgFront: 0.51, cgHeight: 0.68, gripFront: 1.08, gripRear: 1.08, peakSlip: 0.2, slideGrip: 0.92, handbrakeGrip: 0.8, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.05, steerMax: 0.5, steerSpeed: 4.4, steerHighSpeed: 1, counterSteer: 0.2, pitchFreq: 1.6, pitchDamping: 0.36, revs: 8, restitution: 0.1,
  },
};

/** The smallest there is: two people, a tin box and a car engine. Too light to climb on anything, and gone before that matters */
export const DOT: CarModel = {
  id: 'dot', cls: 'tank', make: 'dot', name: 'Dot', blurb: 'Two seats, one tin box, two and a half tonnes. Smaller than the cars, and far too pleased with herself.',
  length: 3.1, width: 1.1, rideHeight: 0.3, bodyHeight: 0.58, shoulder: 0.05, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.55, cabinRear: -0.5, cabinInset: 0.03, cabinHeight: 0.52, rakeFront: 0.1, rakeRear: 0.1, tumble: 0.08, wheelRadius: 0.22,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.45, layout: 'tail',
  monster: {
    wheelY: 0.76, tyreWidth: 0.27, halfL: 1.68, halfW: 0.9,
    droop: 0.1, travel: 0.3, spread: [0.95, 0.42], rearSteer: 0, bar: 0, bounce: 0.15, flywheel: 0.02, edge: 0.5, stunts: false, light: true,
    bow: { rise: 0.4, run: 0.55 }, tracks: { rollers: 4, ends: [{ out: 0.44, up: 0.26 }, { out: 0.42, up: 0.14 }], spin: 2.6, arc: 1.9, corner: 8, effort: 16000, scrub: 0.8, bite: 1.6 },
  },
  handling: {
    mass: 2500, wheelbase: 1.8, enginePower: 95, maxDriveForce: 17000, drag: 9, rolling: 800, brakeForce: 20000, reverseForce: 12000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.55, gripFront: 0.95, gripRear: 0.95, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.85, loadSensitivity: 0.05, relaxLength: 0.35,
    inertiaScale: 1.1, steerMax: 0.5, steerSpeed: 5, steerHighSpeed: 1, counterSteer: 0.05, pitchFreq: 2.1, pitchDamping: 0.34, revs: 6, restitution: 0.1,
  },
};
export const RACING_DOT: CarModel = {
  id: 'dash', cls: 'tank', make: 'dot', name: 'Dash', blurb: 'Dot without the tin. A seat, a motor, and about a second to think. Do not get trodden on.',
  length: 2.8, width: 1.05, rideHeight: 0.3, bodyHeight: 0.44, shoulder: 0.05, noseDrop: 0, tailDrop: 0,
  cabinFront: 0.72, cabinRear: -0.38, cabinInset: 0.02, cabinHeight: 0.78, rakeFront: 0.3, rakeRear: 0.12, tumble: 0.1, wheelRadius: 0.22,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.45, layout: 'tail', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1].map((k): [number, number, number] => [-0.72 - k * 0.24, s * 0.72, 1.12])),
  monster: {
    wheelY: 0.74, tyreWidth: 0.24, halfL: 1.56, halfW: 0.87,
    droop: 0.14, travel: 0.4, spread: [0.8, 0.4], rearSteer: 0, bar: 0, bounce: 0.12, flywheel: 0.03, edge: 0.5, stunts: false, light: true,
    bow: { rise: 0.36, run: 0.5 }, tracks: { rollers: 4, ends: [{ out: 0.42, up: 0.26 }, { out: 0.4, up: 0.14 }], spin: 3.6, arc: 2.6, corner: 13, effort: 13000, scrub: 0.6, bite: 1.8 },
  },
  handling: {
    mass: 1500, wheelbase: 1.65, enginePower: 210, maxDriveForce: 12500, drag: 6.5, rolling: 520, brakeForce: 14500, reverseForce: 7500, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.48, gripFront: 1.06, gripRear: 1.06, peakSlip: 0.2, slideGrip: 0.9, handbrakeGrip: 0.8, loadSensitivity: 0.05, relaxLength: 0.4,
    inertiaScale: 1.05, steerMax: 0.5, steerSpeed: 5, steerHighSpeed: 1, counterSteer: 0.2, pitchFreq: 1.9, pitchDamping: 0.36, revs: 8, restitution: 0.12,
  },
};

/** The oldest: a lozenge with its tracks right round the outside of it. Slow, and it climbs what stops the others, because the front of the track is higher than what it meets */
export const AGATHA: CarModel = {
  id: 'agatha', cls: 'tank', make: 'agatha', name: 'Agatha', blurb: 'Over a hundred years old and thirty tonnes. In no hurry whatsoever, and there is very little she cannot climb.',
  length: 5.4, width: 1.9, rideHeight: 0.55, bodyHeight: 1.45, shoulder: 0.1, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.65, cabinRear: 0.35, cabinInset: 0.12, cabinHeight: 0.5, rakeFront: 0.12, rakeRear: 0.08, tumble: 0.05, wheelRadius: 0.38,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 1, layout: 'tail',
  monster: {
    wheelY: 1.28, tyreWidth: 0.58, halfL: 3.45, halfW: 1.75,
    droop: 0.06, travel: 0.24, spread: [4.2, 1.5], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.02, edge: 0.6, stunts: false,
    bow: { rise: 1.3, run: 1.35 }, tracks: { rollers: 6, ends: [{ out: 1.35, up: 1.3 }, { out: 1.15, up: 0.75 }], spin: 0.6, arc: 0.48, corner: 3.2, effort: 180000, scrub: 0.8, bite: 3 },
  },
  handling: {
    mass: 30000, wheelbase: 3.3, enginePower: 420, maxDriveForce: 230000, drag: 330, rolling: 21000, brakeForce: 200000, reverseForce: 130000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 1.15, gripFront: 1.05, gripRear: 1.05, peakSlip: 0.2, slideGrip: 0.92, handbrakeGrip: 0.9, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.3, steerMax: 0.5, steerSpeed: 1.8, steerHighSpeed: 1, counterSteer: 0, pitchFreq: 2.2, pitchDamping: 0.42, revs: 6, restitution: 0.04,
  },
};
export const RACING_AGATHA: CarModel = {
  id: 'aggie', cls: 'tank', make: 'agatha', name: 'Aggie', blurb: 'Someone took Agatha, kept the tracks, and put twelve open pipes between them. Every jump is a small one from up here.',
  length: 4.8, width: 1.7, rideHeight: 0.55, bodyHeight: 0.8, shoulder: 0.08, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.1, cabinRear: -0.5, cabinInset: 0.08, cabinHeight: 1, rakeFront: 0.4, rakeRear: 0.14, tumble: 0.14, wheelRadius: 0.36,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', gauge: 0.75, layout: 'tail', open: true,
  pipes: [-1, 1].flatMap((s) => [0, 1, 2, 3, 4, 5].map((k): [number, number, number] => [-0.88 - k * 0.2, s * 0.68, 2.05])),
  monster: {
    wheelY: 1.16, tyreWidth: 0.44, halfL: 3.02, halfW: 1.4,
    droop: 0.12, travel: 0.42, spread: [3, 1.15], rearSteer: 0, bar: 0, bounce: 0.1, flywheel: 0.03, edge: 0.6, stunts: false,
    bow: { rise: 0.75, run: 1.05 }, tracks: { rollers: 6, ends: [{ out: 1.12, up: 1.05 }, { out: 0.95, up: 0.6 }], spin: 1.5, arc: 1, corner: 8, effort: 82000, scrub: 0.62, bite: 3 },
  },
  handling: {
    mass: 11500, wheelbase: 3, enginePower: 950, maxDriveForce: 92000, drag: 34, rolling: 4600, brakeForce: 100000, reverseForce: 52000, drive: 'AWD',
    cgFront: 0.5, cgHeight: 0.85, gripFront: 1.1, gripRear: 1.1, peakSlip: 0.2, slideGrip: 0.92, handbrakeGrip: 0.8, loadSensitivity: 0.05, relaxLength: 0.5,
    inertiaScale: 1.2, steerMax: 0.5, steerSpeed: 2.6, steerHighSpeed: 1, counterSteer: 0.2, pitchFreq: 1.7, pitchDamping: 0.36, revs: 8, restitution: 0.06,
  },
};

/** every tank, and every racing one, in the order they are offered. The nth racer is the nth tank cut down */
export const TANKS: CarModel[] = [TANK, MABEL, OLGA, COLETTE, DOT, AGATHA];
export const RACING_TANKS: CarModel[] = [RACING_TANK, RACING_MABEL, RACING_OLGA, RACING_COLETTE, RACING_DOT, RACING_AGATHA];

/** Old coach, only ever scenery to land on. */
export const COACH: CarModel = {
  id: 'coach', cls: 'coach', name: 'Coach', blurb: 'Retired. Waiting for something heavy.',
  length: 9.4, width: 2.45, rideHeight: 0.42, bodyHeight: 0.95, shoulder: 0.06, noseDrop: 0, tailDrop: 0,
  cabinFront: 4.6, cabinRear: -4.6, cabinInset: 0.03, cabinHeight: 1.15, rakeFront: 0.25, rakeRear: 0.05, tumble: 0.06, wheelRadius: 0.48,
  pillars: [0.14, 0.28, 0.42, 0.56, 0.7, 0.84], doorFrom: 0.86, grille: 0.5, bumper: 'chrome',
  build: 'coach', handling: { mass: 7500, wheelbase: 5.6, enginePower: 150, cgHeight: 1.1 },
};

/** The same coach with someone at the wheel. The parked ones stay as they are, whatever is tuned here. */
export const DRIVEN_COACH: CarModel = {
  ...COACH, id: 'duchess', name: 'Duchess', blurb: 'Fifty-seat coach. Slow to go, slower to stop. Engine in the tail, so guard it.',
  bus: true, layout: 'tail',
  handling: {
    mass: 7500, wheelbase: 5.6, enginePower: 310, maxDriveForce: 20500, drag: 8, rolling: 700, brakeForce: 28000, reverseForce: 20000,
    cgFront: 0.5, cgHeight: 1.1, gripFront: 0.98, gripRear: 0.98, peakSlip: 0.22, slideGrip: 0.84, inertiaScale: 0.8, restitution: 0.12,
    steerMax: 0.68, steerSpeed: 1.7, steerHighSpeed: 0.55, relaxLength: 1.5,
    rollGain: 11, rollFreq: 0.75, rollDamping: 0.26, rollBalance: 0.6, pitchGain: 4, pitchFreq: 0.9, pitchDamping: 0.3, brace: 0.5,
  },
};

/** Touring caravan. Hitched to whatever is towing it by `World.hook`. */
export const CARAVAN: CarModel = {
  id: 'dunroamin', cls: 'caravan', name: 'Dunroamin', blurb: 'Four-berth touring caravan. Sleeps four, survives nothing.',
  length: 4.6, width: 2.1, rideHeight: 0.42, bodyHeight: 0.2, shoulder: 0, noseDrop: 0, tailDrop: 0,
  cabinFront: 2.28, cabinRear: -2.28, cabinInset: 0, cabinHeight: 1.75, rakeFront: 0.3, rakeRear: 0.15, tumble: 0.04, wheelRadius: 0.32,
  doorFrom: 0, grille: 0, bumper: 'black', build: 'caravan',
  trailer: {
    bar: 1.25, high: 0.46, axles: [0], holds: 150000, swing: 1.25, tilt: 0.4, rub: 60, overrun: 5,
    aboard: ['cushions', 'curtains', 'table', 'cushions', 'cupboard', 'telly', 'cushions', 'cooker', 'fridge', 'mattress', 'sink', 'toilet'],
  },
  handling: {
    mass: 850, wheelbase: 4, enginePower: 0, maxDriveForce: 0, reverseForce: 0, drag: 2.2, rolling: 120, brakeForce: 7000, cgHeight: 0.85, gripFront: 0.85, gripRear: 0.85, peakSlip: 0.18, slideGrip: 0.86,
    inertiaScale: 1.2, steerMax: 0, counterSteer: 0, restitution: 0.1, rollGain: 7, rollFreq: 1.4, rollDamping: 0.3, pitchFreq: 1.6, pitchDamping: 0.3, relaxLength: 0.7,
  },
};

/** What the player can choose from. Rivals only ever pick from CAR_MODELS. */
export const PLAYER_MODELS: CarModel[] = [...CAR_MODELS, DRIVEN_COACH];

/** how far ahead of the centre of mass each axle is, front to back. A track has one for each of the wheels in it */
export function axlesAt(m: CarModel, h: { wheelbase: number; cgFront: number }): number[] {
  if (m.trailer) return m.trailer.axles;
  const a = h.wheelbase * (1 - h.cgFront), b = h.wheelbase * h.cgFront, t = m.monster?.tracks;
  if (!t) return [a, -b];
  return [a + t.ends[0].out, ...Array.from({ length: t.rollers }, (_, k) => a - h.wheelbase * (t.at?.[k] ?? k / (t.rollers - 1))), -b - t.ends[1].out];
}
/** how many wheels it has altogether, left then right on each axle */
export const wheelCount = (m: CarModel) => (m.trailer ? 2 * m.trailer.axles.length : m.monster?.tracks ? 2 * (m.monster.tracks.rollers + 2) : 4);

export const modelHandling = (m: CarModel): Handling => ({ ...DEFAULT_HANDLING, ...m.handling });

export const HANDLING_PRESETS: Record<string, Partial<Handling>> = {
  'Model default': {},
  'Rally loose': { gripFront: 0.9, gripRear: 0.86, peakSlip: 0.24, slideGrip: 0.9, counterSteer: 0.2, relaxLength: 1.2, rollGain: 5, rollDamping: 0.35, loadSensitivity: 0.25, rollBalance: 0.56 },
  'Grippy arcade': { gripFront: 1.25, gripRear: 1.25, peakSlip: 0.14, slideGrip: 0.85, counterSteer: 0.5, relaxLength: 0.4, rollGain: 2.5 },
  'Sim-ish': { counterSteer: 0, slideGrip: 0.78, steerSpeed: 2.2, inertiaScale: 1.15, relaxLength: 0.7 },
  'Wallowing boat': { rollGain: 9, rollFreq: 0.9, rollDamping: 0.22, pitchGain: 6, pitchFreq: 1.0, pitchDamping: 0.25, slideGrip: 0.8 },
};

export const PAINTS = ['#d23a2a', '#e8b21c', '#2e6fd8', '#3fa34d', '#e46d1a', '#8a3fd1', '#e8e2d0', '#1d1d22', '#1aa3a3', '#c94f8a'];
export const DRIVER_NAMES = ['Dusty Rhoads', 'Mags Kowal', 'Tiny Okafor', 'Rosa Vega', 'Big Lenny', 'Kit Marsh', 'Hank Tully', 'June Petrov', 'Sal Brannigan', 'Ozzie Fenn'];
