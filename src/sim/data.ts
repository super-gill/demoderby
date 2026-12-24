import type { CarModel, OffRoad } from './model';
import type { Handling } from './types';

export * from './model';

export type CarClass = 'compact' | 'sedan' | 'estate' | 'pickup' | 'suv' | 'van' | 'coupe' | 'monster' | 'coach' | 'trophy' | 'tank' | 'caravan' | 'buggy' | 'truggy' | 'bug' | 'beach' | 'stadium' | 'raid' | 'trike' | 'hotrod';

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
  monster: { wheelY: 1.2, tyreWidth: 0.86, halfL: 2.75, halfW: 1.63, round: 0.3 },
  handling: {
    mass: 4600, wheelbase: 3.6, enginePower: 730, maxDriveForce: 46000, drag: 20, windy: 0.7, rolling: 700, brakeForce: 46000, reverseForce: 24000, drive: 'AWD',
    cgFront: 0.52, cgHeight: 1.15, gripFront: 1.31, gripRear: 1.29, peakSlip: 0.24, slideGrip: 0.86, inertiaScale: 1.0, steerMax: 0.55, steerSpeed: 3.2, steerHighSpeed: 0.6,
    counterSteer: 0.5, pitchFreq: 1.15, pitchDamping: 0.24, relaxLength: 1.4, restitution: 0.15, steady: 1,
  },
};

/** what every monster truck has in common */
const GIANT = { drive: 'AWD', peakSlip: 0.24, slideGrip: 0.86, steerSpeed: 3.2, steerHighSpeed: 0.6, counterSteer: 0.5, windy: 0.7, relaxLength: 1.4, restitution: 0.15, steady: 1 } satisfies Partial<Handling>;

/** The small one: two thirds of the weight and nearly all of the engine. */
export const LIGHT_MONSTER: CarModel = {
  id: 'nora', cls: 'monster', name: 'Nippy Nora', blurb: 'Monster hatchback. Small, light and far too powerful. Stands on its tail if you so much as look at the pedal.',
  length: 3.8, width: 1.8, rideHeight: 1.46, bodyHeight: 0.54, shoulder: 0.12, noseDrop: 0.14, tailDrop: 0.03,
  cabinFront: 0.8, cabinRear: -1.6, cabinInset: 0.1, cabinHeight: 0.62, rakeFront: 0.72, rakeRear: 0.2, tumble: 0.1, wheelRadius: 0.8,
  pillars: [0.46], doorFrom: 0.46, grille: 0.5, bumper: 'black',
  build: 'monster', layout: 'middle', tip: 'Go easy on the pedal: the nose comes up in an instant',
  monster: { wheelY: 1.1, tyreWidth: 0.72, halfL: 2.3, halfW: 1.46, droop: 0.36, travel: 0.6, spread: [2.05, 1.05], rearSteer: 0.6, round: 0.3 },
  handling: {
    ...GIANT, mass: 3200, wheelbase: 3.0, enginePower: 640, maxDriveForce: 35500, drag: 15, rolling: 500, brakeForce: 32000, reverseForce: 17000,
    cgFront: 0.52, cgHeight: 1.03, gripFront: 1.3, gripRear: 1.26, inertiaScale: 0.95, steerMax: 0.56, steerSpeed: 3.6, pitchFreq: 1.25, pitchDamping: 0.26, relaxLength: 1.2,
  },
};
/** The big one: nothing about it happens quickly. */
export const HEAVY_MONSTER: CarModel = {
  id: 'barry', cls: 'monster', name: 'Fat Barry', blurb: 'Monster burger van. Seven and a half tonnes. Slow to start, slower to stop, and nothing underneath gets up again.',
  length: 5.5, width: 2.2, rideHeight: 1.72, bodyHeight: 0.72, shoulder: 0.08, noseDrop: 0.08, tailDrop: 0,
  cabinFront: 1.95, cabinRear: -2.65, cabinInset: 0.06, cabinHeight: 1.0, rakeFront: 0.6, rakeRear: 0.03, tumble: 0.05, wheelRadius: 0.96,
  glassFrom: 0.78, doorFrom: 0.74, grille: 0.65, bumper: 'chrome',
  build: 'monster', gauge: 1.1, layout: 'middle', tip: 'Brake early and turn earlier. Once it leans, it keeps leaning',
  monster: { wheelY: 1.38, tyreWidth: 0.98, halfL: 3.0, halfW: 1.87, droop: 0.4, travel: 0.68, spread: [3.6, 1.65], rearSteer: 0.5, round: 0.3 },
  handling: {
    ...GIANT, mass: 7500, wheelbase: 4.0, enginePower: 880, maxDriveForce: 60000, drag: 30, rolling: 1300, brakeForce: 66000, reverseForce: 36000,
    cgFront: 0.51, cgHeight: 1.36, gripFront: 1.24, gripRear: 1.24, inertiaScale: 1.15, steerMax: 0.52, steerSpeed: 2.4, pitchFreq: 1.02, pitchDamping: 0.24, relaxLength: 1.7,
  },
};
/** The old one: cart springs, narrow tyres and no steering at the back. */
export const OLD_MONSTER: CarModel = {
  id: 'grandad', cls: 'monster', name: 'Grandad', blurb: 'The original monster truck. Cart springs, skinny tyres and no rear steering. Bounces until Tuesday.',
  length: 4.8, width: 1.9, rideHeight: 1.5, bodyHeight: 0.6, shoulder: 0.2, noseDrop: 0.12, tailDrop: 0, bed: true,
  cabinFront: 0.75, cabinRear: -0.6, cabinInset: 0.1, cabinHeight: 0.66, rakeFront: 0.3, rakeRear: 0.16, tumble: 0.14, dome: 0.05, wheelRadius: 0.84,
  doorFrom: 0.1, grille: 0, bumper: 'chrome',
  build: 'monster', gauge: 1.15, layout: 'middle', tip: 'It only steers at the front, so swing the tail round with the power',
  monster: { wheelY: 1.14, tyreWidth: 0.62, halfL: 2.65, halfW: 1.45, droop: 0.22, travel: 0.42, spread: [2.8, 1.2], rearSteer: 0, bounce: 0.5, bar: 0.05, round: 0.2 },
  handling: {
    ...GIANT, mass: 5100, wheelbase: 3.5, enginePower: 560, maxDriveForce: 42000, drag: 21, rolling: 800, brakeForce: 40000, reverseForce: 24000,
    cgFront: 0.53, cgHeight: 1.12, gripFront: 1.24, gripRear: 1.1, slideGrip: 0.84, steerMax: 0.6, steerSpeed: 2.9, counterSteer: 0.55, pitchFreq: 1.5, pitchDamping: 0.15, relaxLength: 1.2,
  },
};

/** Four more the size of Big Doris. Each is better than her at something and worse at something else, so that they race each other */
/** Less of everything, so she stops and turns sooner. */
export const FARM_MONSTER: CarModel = {
  id: 'gertie', cls: 'monster', name: 'Dirty Gertie', blurb: 'Monster farm truck with the bales still on. The lightest of the big ones: less engine, but she turns while the others are still thinking about it.',
  length: 4.7, width: 1.95, rideHeight: 1.56, bodyHeight: 0.58, shoulder: 0.12, noseDrop: 0.1, tailDrop: 0, bed: true,
  cabinFront: 0.95, cabinRear: -0.5, cabinInset: 0.1, cabinHeight: 0.7, rakeFront: 0.28, rakeRear: 0.06, tumble: 0.08, wheelRadius: 0.86,
  doorFrom: 0.12, grille: 0.6, bumper: 'black',
  build: 'monster', layout: 'middle', tip: 'Leave the braking late. She stops and turns sooner than any of them',
  monster: { wheelY: 1.17, tyreWidth: 0.8, halfL: 2.6, halfW: 1.57, spread: [2.6, 1.18], rearSteer: 0.6, round: 0.3 },
  handling: {
    ...GIANT, mass: 4150, wheelbase: 3.4, enginePower: 640, maxDriveForce: 41000, drag: 19, rolling: 640, brakeForce: 43000, reverseForce: 22000,
    cgFront: 0.52, cgHeight: 1.12, gripFront: 1.32, gripRear: 1.29, inertiaScale: 0.96, steerMax: 0.57, steerSpeed: 3.5, pitchFreq: 1.2, pitchDamping: 0.25, relaxLength: 1.3,
  },
};
/** More of everything, but it takes her longer to come round. */
export const MUSCLE_MONSTER: CarModel = {
  id: 'maureen', cls: 'monster', name: 'Mean Maureen', blurb: 'Monster muscle car with a blower through the bonnet. Fastest of them down a straight, and in no hurry at all to turn.',
  length: 5.3, width: 2.0, rideHeight: 1.6, bodyHeight: 0.56, shoulder: 0.12, noseDrop: 0.06, tailDrop: 0.06,
  cabinFront: 0.35, cabinRear: -1.55, cabinInset: 0.13, cabinHeight: 0.52, rakeFront: 0.62, rakeRear: 0.8, tumble: 0.13, wheelRadius: 0.9,
  doorFrom: 0.3, grille: 0.85, bumper: 'chrome',
  build: 'monster', layout: 'middle', tip: 'Win it on the straights, and get the turning started early',
  monster: { wheelY: 1.22, tyreWidth: 0.88, halfL: 2.85, halfW: 1.66, spread: [3.15, 1.3], rearSteer: 0.5, round: 0.3 },
  handling: {
    ...GIANT, mass: 5000, wheelbase: 3.75, enginePower: 850, maxDriveForce: 50500, drag: 20, rolling: 760, brakeForce: 47500, reverseForce: 26000,
    cgFront: 0.52, cgHeight: 1.14, gripFront: 1.3, gripRear: 1.29, inertiaScale: 1.03, steerMax: 0.54, steerSpeed: 2.85, pitchFreq: 1.14, pitchDamping: 0.24, relaxLength: 1.5,
  },
};
/** Softest springs of the lot: big air, big wallow, and she lands on anything. */
export const SOFT_MONSTER: CarModel = {
  id: 'ethel', cls: 'monster', name: 'Bouncy Ethel', blurb: 'Monster tea van with the pot still warm. Long soft springs that swallow any landing, then hand some of it back.',
  length: 4.8, width: 2.0, rideHeight: 1.68, bodyHeight: 0.62, shoulder: 0.14, noseDrop: 0.12, tailDrop: 0.02,
  cabinFront: 1.05, cabinRear: -2.1, cabinInset: 0.1, cabinHeight: 0.72, rakeFront: 0.45, rakeRear: 0.1, tumble: 0.08, dome: 0.05, wheelRadius: 0.88,
  pillars: [0.5, -0.8], doorFrom: 0.2, grille: 0.5, bumper: 'chrome',
  build: 'monster', layout: 'middle', tip: 'Jump off everything. She lands softer than the rest, but let her settle before you turn',
  monster: { wheelY: 1.2, tyreWidth: 0.86, halfL: 2.65, halfW: 1.63, droop: 0.46, travel: 0.8, spread: [2.75, 1.28], bounce: 0.25, round: 0.3 },
  handling: {
    ...GIANT, mass: 4500, wheelbase: 3.55, enginePower: 720, maxDriveForce: 45500, drag: 20, rolling: 690, brakeForce: 45000, reverseForce: 24000,
    cgFront: 0.52, cgHeight: 1.18, gripFront: 1.31, gripRear: 1.29, steerMax: 0.55, pitchFreq: 0.98, pitchDamping: 0.22,
  },
};
/** Low and wide. Hard to put over, which is not always what is wanted. */
export const WIDE_MONSTER: CarModel = {
  id: 'hilda', cls: 'monster', name: 'Horrid Hilda', blurb: 'Monster longship, shields and all. Lowest and widest of them, so she corners flat and stays the right way up. Less shove than the rest.',
  length: 5.1, width: 2.15, rideHeight: 1.44, bodyHeight: 0.58, shoulder: 0.1, noseDrop: 0.04, tailDrop: 0, bed: true,
  cabinFront: 0.7, cabinRear: -0.75, cabinInset: 0.16, cabinHeight: 0.52, rakeFront: 0.42, rakeRear: 0.2, tumble: 0.12, wheelRadius: 0.86,
  doorFrom: 0.05, grille: 0.5, bumper: 'bar',
  build: 'monster', layout: 'middle', tip: 'Keep your foot in round the corners. She will not go over as easily as the others',
  monster: { wheelY: 1.36, tyreWidth: 0.9, halfL: 2.75, halfW: 1.81, spread: [2.9, 1.45], round: 0.3 },
  handling: {
    ...GIANT, mass: 4700, wheelbase: 3.6, enginePower: 690, maxDriveForce: 43500, drag: 20, rolling: 710, brakeForce: 46000, reverseForce: 24000,
    cgFront: 0.52, cgHeight: 1.05, gripFront: 1.32, gripRear: 1.3, steerMax: 0.55, steerSpeed: 3.2, pitchFreq: 1.22, pitchDamping: 0.27, relaxLength: 1.35,
  },
};
/** the ones that race each other */
/** Nobody can buy it. As long as a van and heavier than Doris, with an engine to suit: quick in a line, and it needs room to turn. */
export const STATE_CAR: CarModel = {
  id: 'limousine', cls: 'monster', name: 'Right Honourable', blurb: "The Minister's own limousine, on monster truck axles. Bulletproof, waterproof, and paid for by everybody else.",
  length: 6.3, width: 2.05, rideHeight: 1.62, bodyHeight: 0.6, shoulder: 0.1, noseDrop: 0.06, tailDrop: 0.05,
  cabinFront: 1.35, cabinRear: -2.2, cabinInset: 0.11, cabinHeight: 0.62, rakeFront: 0.55, rakeRear: 0.42, tumble: 0.1, wheelRadius: 0.94,
  pillars: [0.72, 0.42, 0.2], doorFrom: 0.3, grille: 0.7, bumper: 'chrome',
  build: 'monster', gauge: 1.2, layout: 'middle', tip: 'Long and fast. Pick your line early, and let nobody else have it',
  monster: { wheelY: 1.28, tyreWidth: 0.92, halfL: 3.3, halfW: 1.74, spread: [3.7, 1.4], rearSteer: 0.6, round: 0.3 },
  handling: {
    ...GIANT, mass: 6000, wheelbase: 4.4, enginePower: 1020, maxDriveForce: 62000, drag: 22, rolling: 850, brakeForce: 60000, reverseForce: 31000,
    cgFront: 0.51, cgHeight: 1.16, gripFront: 1.33, gripRear: 1.32, inertiaScale: 1.0, steerMax: 0.56, steerSpeed: 2.9, pitchFreq: 1.12, pitchDamping: 0.27, relaxLength: 1.5,
  },
};
export const BIG_MONSTERS = [MONSTER_TRUCK, FARM_MONSTER, MUSCLE_MONSTER, SOFT_MONSTER, WIDE_MONSTER];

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

/** The same sort of thing with a third less weight, half the wheels driven and a roof all the way back. */
export const LIGHT_TROPHY: CarModel = {
  id: 'dustbunny', cls: 'trophy', name: 'Dust Bunny', blurb: 'Lightweight trophy truck. Rear drive only, so it hops, skips and goes round bends backwards.',
  length: 4.7, width: 1.56, rideHeight: 0.7, bodyHeight: 0.5, shoulder: 0.12, noseDrop: 0.22, tailDrop: 0,
  cabinFront: 0.75, cabinRear: -1.75, cabinInset: 0.05, cabinHeight: 0.58, rakeFront: 0.66, rakeRear: 0.5, tumble: 0.12, wheelRadius: 0.49,
  pillars: [0.52], glassFrom: 0.5, doorFrom: 0.5, grille: 0.55, bumper: 'bar', build: 'tubular', gauge: 0.9,
  tip: 'All the power goes to the back: feed it in, and steer with the pedal',
  monster: {
    wheelY: 0.98, tyreWidth: 0.35, halfL: 2.35, halfW: 1.14,
    droop: 0.32, travel: 1.05, spread: [1.9, 0.68], rearSteer: 0, unsprung: 100, blowOff: 4, bar: 0.12, squat: 2, bounce: 0.2, flywheel: 0.013, edge: 0.6, stunts: false, dig: 0.4, fragile: 'all', light: true,
  },
  handling: {
    mass: 1750, wheelbase: 3.05, enginePower: 430, maxDriveForce: 12500, drag: 3, rolling: 250, brakeForce: 21000, reverseForce: 6500, drive: 'RWD',
    cgFront: 0.49, cgHeight: 0.7, gripFront: 1.18, gripRear: 1.0, peakSlip: 0.18, slideGrip: 0.84, handbrakeGrip: 0.32, inertiaScale: 1.05,
    steerMax: 0.64, steerSpeed: 3.2, steerHighSpeed: 0.44, counterSteer: 0.75,
    pitchFreq: 1.02, pitchDamping: 0.7, relaxLength: 0.7, loadSensitivity: 0.24, restitution: 0.18,
  },
};
/** Desert raid lorry: the cab sits over the front wheels, with a box of spares behind. */
export const RAID_TRUCK: CarModel = {
  id: 'dromedary', cls: 'raid', name: 'Dromedary', blurb: 'Desert raid lorry. Eight tonnes at motorway speed, on sand. Carries everything but a way of stopping.',
  length: 6.3, width: 2.3, rideHeight: 0.98, bodyHeight: 0.86, shoulder: 0.07, noseDrop: 0.03, tailDrop: 0, bed: true,
  cabinFront: 2.95, cabinRear: 1.15, cabinInset: 0.05, cabinHeight: 0.92, rakeFront: 0.2, rakeRear: 0.03, tumble: 0.05, wheelRadius: 0.66,
  doorFrom: 0.2, grille: 0.7, bumper: 'bar', build: 'ladder', gauge: 1.25,
  tip: 'It takes an age to slow down and it leans. Straighten up before the big crests',
  monster: {
    wheelY: 1.04, tyreWidth: 0.44, halfL: 3.1, halfW: 1.24,
    droop: 0.26, travel: 0.62, spread: [4.2, 1.25], rearSteer: 0, unsprung: 420, blowOff: 5, bar: 0.4, squat: 1.2, bounce: 0.15, flywheel: 0.02, edge: 0.6, stunts: false, dig: 0.25, fragile: 'all', light: true,
  },
  handling: {
    mass: 8200, wheelbase: 4.0, enginePower: 760, maxDriveForce: 48000, drag: 13, rolling: 1300, brakeForce: 72000, reverseForce: 26000, drive: 'AWD',
    cgFront: 0.54, cgHeight: 1.12, gripFront: 1.02, gripRear: 0.92, peakSlip: 0.18, slideGrip: 0.84, handbrakeGrip: 0.4, inertiaScale: 1.15,
    steerMax: 0.6, steerSpeed: 2.2, steerHighSpeed: 0.42, counterSteer: 0.6,
    pitchFreq: 1.15, pitchDamping: 0.6, relaxLength: 1.0, loadSensitivity: 0.12, restitution: 0.15,
  },
};

/** what the lighter desert machines share: long arms, everything to lose in a roll, and no holding them up on one axle */
const SAND = { rearSteer: 0, unsprung: 40, blowOff: 4, bar: 0.2, squat: 1.5, bounce: 0.15, flywheel: 0.013, edge: 0.6, stunts: false, dig: 0.35, fragile: 'all', light: true } satisfies Partial<OffRoad>;
const SANDY = { peakSlip: 0.18, slideGrip: 0.84, handbrakeGrip: 0.35, steerMax: 0.62, steerSpeed: 3.2, steerHighSpeed: 0.45, counterSteer: 0.7, relaxLength: 0.7, loadSensitivity: 0.22, restitution: 0.18 } satisfies Partial<Handling>;

/** Smaller things for loose ground. All of them are driven by the back wheels alone. */
export const BUGGY: CarModel = {
  id: 'gnat', cls: 'buggy', name: 'Gnat', blurb: 'Sand buggy. A seat, an engine and some scaffolding. Darts about and flies off everything.',
  length: 3.3, width: 1.3, rideHeight: 0.44, bodyHeight: 0.4, shoulder: 0.1, noseDrop: 0.16, tailDrop: 0,
  cabinFront: 0.72, cabinRear: -0.62, cabinInset: 0.02, cabinHeight: 0.7, rakeFront: 0.5, rakeRear: 0.12, tumble: 0.14, wheelRadius: 0.42,
  pairs: [{ radius: 0.36, width: 0.2, y: 0.86 }, {}], without: ['roof', 'boot', 'doorL', 'doorR', 'bumperF', 'bumperR'],
  doorFrom: 0, grille: 0, bumper: 'bar', build: 'tubular', layout: 'tail',
  tip: 'All the weight is at the back: lift off to turn in, power to swing the tail',
  monster: { ...SAND, wheelY: 0.84, tyreWidth: 0.32, halfL: 1.75, halfW: 1.0, droop: 0.26, travel: 0.85, spread: [1.05, 0.42] },
  handling: {
    ...SANDY, mass: 780, wheelbase: 2.45, enginePower: 135, maxDriveForce: 5800, drag: 1.5, rolling: 110, brakeForce: 9000, reverseForce: 3000, drive: 'RWD',
    cgFront: 0.41, cgHeight: 0.56, gripFront: 1.12, gripRear: 1.06, inertiaScale: 1.25, pitchFreq: 1.15, pitchDamping: 0.62,
  },
};
export const TRUGGY: CarModel = {
  id: 'magpie', cls: 'truggy', name: 'Magpie', blurb: 'Truggy. Half truck, half buggy: a big engine hung out of the back and not much holding the front down.',
  length: 4.3, width: 1.5, rideHeight: 0.6, bodyHeight: 0.48, shoulder: 0.1, noseDrop: 0.24, tailDrop: 0, bed: true,
  cabinFront: 0.95, cabinRear: -0.5, cabinInset: 0.04, cabinHeight: 0.62, rakeFront: 0.66, rakeRear: 0.12, tumble: 0.12, wheelRadius: 0.48,
  pairs: [{ radius: 0.45, width: 0.27, y: 1.0 }, {}], without: ['boot', 'bumperR'],
  doorFrom: 0.08, grille: 0.4, bumper: 'bar', build: 'tubular', layout: 'tail',
  tip: 'The front goes light under power: brake first, turn, then plant it',
  monster: { ...SAND, wheelY: 0.98, tyreWidth: 0.36, halfL: 2.25, halfW: 1.15, unsprung: 80, droop: 0.3, travel: 1.0, spread: [1.7, 0.62], squat: 2 },
  handling: {
    ...SANDY, mass: 1550, wheelbase: 3.05, enginePower: 330, maxDriveForce: 12500, drag: 2.7, rolling: 220, brakeForce: 18500, reverseForce: 6000, drive: 'RWD',
    cgFront: 0.42, cgHeight: 0.66, gripFront: 1.2, gripRear: 1.02, inertiaScale: 1.15, pitchFreq: 1.0, pitchDamping: 0.72,
  },
};
export const BAJA_BUG: CarModel = {
  id: 'doodlebug', cls: 'bug', name: 'Doodlebug', blurb: 'Dirt bug. A little round saloon with its wings cut off, its engine hanging out and its suspension on stilts.',
  length: 3.75, width: 1.5, rideHeight: 0.56, bodyHeight: 0.46, shoulder: 0.2, noseDrop: 0.26, tailDrop: 0.2,
  cabinFront: 0.66, cabinRear: -1.28, cabinInset: 0, cabinHeight: 0.76, rakeFront: 0.4, rakeRear: 0.62, tumble: 0.15, dome: 0.2, wheelRadius: 0.4,
  pairs: [{ radius: 0.37, width: 0.22, y: 0.82 }, {}], without: ['boot'], pillars: [0.5], doorFrom: 0.5, grille: 0, bumper: 'bar',
  build: 'unibody', gauge: 1.15, layout: 'tail',
  tip: 'Not much power and a lot of bounce: keep it rolling, and let it lean',
  monster: { ...SAND, wheelY: 0.8, tyreWidth: 0.28, halfL: 1.95, halfW: 0.96, droop: 0.24, travel: 0.6, spread: [1.3, 0.5], bar: 0.08, bounce: 0.25, blowOff: 6, dig: 0.4 },
  handling: {
    ...SANDY, mass: 920, wheelbase: 2.4, enginePower: 92, maxDriveForce: 5600, drag: 1.5, rolling: 130, brakeForce: 9500, reverseForce: 3200, drive: 'RWD',
    cgFront: 0.42, cgHeight: 0.64, gripFront: 1.04, gripRear: 0.95, slideGrip: 0.86, inertiaScale: 1.2, steerSpeed: 2.7, relaxLength: 0.9, pitchFreq: 1.2, pitchDamping: 0.4,
  },
};
export const BEACH_BUGGY: CarModel = {
  id: 'shandy', cls: 'beach', name: 'Shandy', blurb: 'Beach buggy. A plastic bathtub on balloon tyres. Skids for fun, breaks for fun, no roof.',
  length: 3.2, width: 1.4, rideHeight: 0.34, bodyHeight: 0.42, shoulder: 0.15, noseDrop: 0.12, tailDrop: 0.04,
  cabinFront: 0.55, cabinRear: -0.85, cabinInset: 0.08, cabinHeight: 0.62, rakeFront: 0.28, rakeRear: 0.1, tumble: 0.05, wheelRadius: 0.38,
  pairs: [{ radius: 0.33, width: 0.24, y: 0.74 }, {}], without: ['roof', 'boot', 'bumperR'], doorFrom: 0.2, grille: 0, bumper: 'chrome',
  build: 'tubular', gauge: 0.6, layout: 'tail',
  tip: 'Slides everywhere and spins on its own length. The handbrake is half the fun',
  monster: { ...SAND, wheelY: 0.76, tyreWidth: 0.4, halfL: 1.75, halfW: 0.96, unsprung: 0, droop: 0.12, travel: 0.32, spread: [0.95, 0.42], bar: 0.35, squat: 1.2, bounce: 0.3, dig: 0.25 },
  handling: {
    ...SANDY, mass: 640, wheelbase: 2.1, enginePower: 72, maxDriveForce: 4700, drag: 1.25, rolling: 85, brakeForce: 6200, reverseForce: 2400, drive: 'RWD',
    cgFront: 0.43, cgHeight: 0.46, gripFront: 1.0, gripRear: 0.92, peakSlip: 0.2, slideGrip: 0.88, handbrakeGrip: 0.28, inertiaScale: 0.95, counterSteer: 0.55, pitchFreq: 1.75, pitchDamping: 0.36,
  },
};
export const STADIUM_TRUCK: CarModel = {
  id: 'pogo', cls: 'stadium', name: 'Pogo', blurb: 'Stadium truck. Small, loud and bouncy. Three wheels on the ground is plenty.',
  length: 4.1, width: 1.62, rideHeight: 0.52, bodyHeight: 0.52, shoulder: 0.09, noseDrop: 0.16, tailDrop: 0, bed: true,
  cabinFront: 0.72, cabinRear: -0.55, cabinInset: 0.05, cabinHeight: 0.58, rakeFront: 0.5, rakeRear: 0.08, tumble: 0.1, wheelRadius: 0.43,
  doorFrom: 0.1, grille: 0.7, bumper: 'bar', build: 'tubular',
  tip: 'It kicks and hops. Throw it in early, then keep the power on to keep it straight',
  monster: { ...SAND, wheelY: 0.88, tyreWidth: 0.34, halfL: 2.05, halfW: 1.05, unsprung: 60, blowOff: undefined, droop: 0.2, travel: 0.55, spread: [1.45, 0.52], bar: 0.05, squat: 1.6, bounce: 0.55, dig: 0.4 },
  handling: {
    ...SANDY, mass: 1350, wheelbase: 2.75, enginePower: 400, maxDriveForce: 11500, drag: 3.4, rolling: 170, brakeForce: 15000, reverseForce: 5000, drive: 'RWD',
    cgFront: 0.51, cgHeight: 0.62, gripFront: 1.2, gripRear: 1.12, slideGrip: 0.86, inertiaScale: 1.1, steerSpeed: 3.6, pitchFreq: 1.45, pitchDamping: 0.32,
  },
};

/**
 * Four more of the same sort, each made from one of those above and set up to finish close to its own kind: they are for racing against each
 * other, so what tells them apart is where on the lap they are quick, not how quick they are.
 */
export const LIGHT_BUGGY: CarModel = {
  ...BUGGY, id: 'midge', name: 'Midge', blurb: 'Sand buggy, the smaller sort. Not much engine, but it hangs on: it gets its own back in the corners.',
  length: 3.05, width: 1.2, rideHeight: 0.4, bodyHeight: 0.44, noseDrop: 0.24, cabinFront: 0.62, cabinRear: -0.6, cabinHeight: 0.62,
  pairs: [{ radius: 0.33, width: 0.18, y: 0.84 }, {}], wheelRadius: 0.4,
  tip: 'It hangs on longer than you expect. Brake late, carry the speed, and never lift on a straight',
  monster: { ...BUGGY.monster!, wheelY: 0.84, tyreWidth: 0.3, halfL: 1.62, halfW: 0.98, travel: 0.7, spread: [0.98, 0.42] },
  handling: { ...BUGGY.handling, mass: 690, wheelbase: 2.3, enginePower: 92, maxDriveForce: 4700, rolling: 105, brakeForce: 8300, cgFront: 0.42, cgHeight: 0.52, gripFront: 1.13, gripRear: 1.07, inertiaScale: 1.15 },
};
export const LONG_BUG: CarModel = {
  ...BAJA_BUG, id: 'earwig', name: 'Earwig', blurb: 'Dirt bug, stretched. Longer, heavier and steadier than a Doodlebug, with two pipes at the back that look ready to nip you.',
  length: 4.15, width: 1.52, rideHeight: 0.52, bodyHeight: 0.47, noseDrop: 0.24, tailDrop: 0.12, cabinFront: 0.7, cabinRear: -1.62, cabinHeight: 0.72, rakeRear: 0.34, tumble: 0.13, dome: 0.1, pillars: [0.4, 0.72],
  tip: 'Slow to turn and slow to upset. Get it straight early and let it run',
  monster: { ...BAJA_BUG.monster!, wheelY: 0.84, halfL: 2.14, halfW: 1.0, travel: 0.55, spread: [1.5, 0.52], bar: 0.12, bounce: 0.18 },
  handling: { ...BAJA_BUG.handling, mass: 1080, wheelbase: 2.7, enginePower: 122, maxDriveForce: 6700, drag: 1.55, rolling: 150, brakeForce: 11200, reverseForce: 3600, cgFront: 0.43, cgHeight: 0.6, gripFront: 1.05, gripRear: 0.99, steerSpeed: 2.6, pitchDamping: 0.5 },
};
export const SHORT_TRUGGY: CarModel = {
  ...TRUGGY, id: 'jackdaw', name: 'Jackdaw', blurb: 'Truggy with a slice taken out of the middle. Lighter, twitchier, and quicker to change its mind than a Magpie.',
  length: 3.95, width: 1.46, rideHeight: 0.57, bodyHeight: 0.5, noseDrop: 0.3, cabinFront: 0.86, cabinRear: -0.42, cabinHeight: 0.6,
  tip: 'It turns before you have finished asking. Be gentle, then flat out',
  monster: { ...TRUGGY.monster!, wheelY: 0.96, halfL: 2.08, halfW: 1.13, unsprung: 70, travel: 0.85, spread: [1.52, 0.6], squat: 1.8 },
  handling: { ...TRUGGY.handling, mass: 1400, wheelbase: 2.8, enginePower: 335, maxDriveForce: 11600, drag: 3.1, rolling: 190, brakeForce: 16500, reverseForce: 5600, cgFront: 0.44, cgHeight: 0.63, gripRear: 1.05, inertiaScale: 1.1, pitchFreq: 1.15, pitchDamping: 0.6 },
};
export const STIFF_STADIUM: CarModel = {
  ...STADIUM_TRUCK, id: 'bodger', name: 'Bodger', blurb: 'Stadium truck built out of four others. More engine than a Pogo and a good deal less hopping about.',
  length: 4.25, width: 1.66, bodyHeight: 0.55, shoulder: 0.07, noseDrop: 0.08, cabinFront: 0.62, cabinRear: -0.62, cabinHeight: 0.62, rakeFront: 0.36,
  tip: 'It stays down where a Pogo would bounce, so use the power sooner',
  monster: { ...STADIUM_TRUCK.monster!, wheelY: 0.92, halfL: 2.13, halfW: 1.09, unsprung: 65, travel: 0.6, spread: [1.52, 0.54], bar: 0.12, bounce: 0.3 },
  handling: { ...STADIUM_TRUCK.handling, mass: 1480, wheelbase: 2.9, enginePower: 420, maxDriveForce: 12400, drag: 3.1, rolling: 190, brakeForce: 16500, reverseForce: 5400, cgHeight: 0.63, gripFront: 1.18, gripRear: 1.1, pitchFreq: 1.3, pitchDamping: 0.48 },
};
export const LONG_TROPHY: CarModel = {
  ...TROPHY_TRUCK, id: 'dustcart', name: 'Dust Cart', blurb: 'Trophy truck with a longer body and the front drive taken out. Collects bins, and most other things beside the road.',
  length: 5.5, width: 1.62, bodyHeight: 0.56, shoulder: 0.07, noseDrop: 0.14, cabinFront: 1.15, cabinRear: -0.4, cabinHeight: 0.62, rakeFront: 0.5,
  tip: 'It goes round corners tail first. Let it, and keep your foot in',
  monster: { ...TROPHY_TRUCK.monster!, halfL: 2.7, travel: 1, spread: [2.4, 0.76], squat: 2 },
  handling: { ...TROPHY_TRUCK.handling, mass: 2350, wheelbase: 3.55, enginePower: 540, maxDriveForce: 17000, drag: 3.7, brakeForce: 29000, reverseForce: 8500, drive: 'RWD', cgFront: 0.48, gripFront: 1.22, gripRear: 1.07, slideGrip: 0.86, inertiaScale: 1.08, counterSteer: 0.75, pitchFreq: 1 },
};
export const HEAVY_TROPHY: CarModel = {
  ...LIGHT_TROPHY, id: 'dustsheet', name: 'Dust Sheet', blurb: 'Trophy truck with a sheet over the back. All four wheels driven and a little more weight than a Dust Bunny, so it goes where it is pointed.',
  length: 4.8, width: 1.6, bodyHeight: 0.52, shoulder: 0.09, noseDrop: 0.18, bed: true, cabinFront: 0.8, cabinRear: -0.7, cabinHeight: 0.6, rakeFront: 0.6, rakeRear: 0.12, pillars: undefined, glassFrom: undefined, doorFrom: 0.1, gauge: 1,
  tip: 'All four pull, so power straightens it out. Get back on it early',
  monster: { ...LIGHT_TROPHY.monster!, halfL: 2.4, unsprung: 115, spread: [2.05, 0.7], bar: 0.17, bounce: 0.17 },
  handling: { ...LIGHT_TROPHY.handling, mass: 2050, wheelbase: 3.15, enginePower: 455, maxDriveForce: 14500, drag: 3.3, rolling: 300, brakeForce: 24500, reverseForce: 7500, drive: 'AWD', cgHeight: 0.71, gripFront: 1.19, gripRear: 1.05, steerSpeed: 3.1, pitchFreq: 1, pitchDamping: 0.74 },
};
/** Nobody can buy this one: it has to be won. An estate car's bigger, blacker brother */
export const HEARSE: CarModel = {
  ...CAR_MODELS.find((m) => m.id === 'mule')!, id: 'undertaker', name: 'The Undertaker', blurb: 'A hearse. Two and a bit tonnes of coachwork with somebody else\'s frame under it. It is never in a hurry and it always gets there.',
  length: 5.6, width: 2.02, bodyHeight: 0.6, cabinFront: 1.15, cabinRear: -2.62, cabinHeight: 0.66, rakeRear: 0.14, pillars: [0.72, 0.4], doorFrom: 0.44, roofRails: false, gauge: 1.25, tip: 'Nothing in a derby hits harder backwards',
  handling: { mass: 2150, wheelbase: 3.3, enginePower: 235, gripFront: 1.02, gripRear: 1.05, inertiaScale: 1.2, slideGrip: 0.86, rollGain: 5.5, rollFreq: 1.4, rollBalance: 0.64, diffRear: 0.1 },
};
/** what races against what */
export const TROPHIES: CarModel[] = [TROPHY_TRUCK, LONG_TROPHY, LIGHT_TROPHY, HEAVY_TROPHY];
export const BUGGIES: CarModel[] = [BUGGY, LIGHT_BUGGY, BAJA_BUG, LONG_BUG, BEACH_BUGGY];
export const TRUGGIES: CarModel[] = [TRUGGY, SHORT_TRUGGY, STADIUM_TRUCK, STIFF_STADIUM];

/** Three wheels, the odd one at the front. A car in every other way, which is the trouble with it. */
export const THREE_WHEELER: CarModel = {
  id: 'tipsy', cls: 'trike', name: 'Tipsy', blurb: 'Three-wheeled delivery van. One wheel at the front, which is one too few. Corners are a matter of opinion.',
  length: 3.2, width: 1.42, rideHeight: 0.28, bodyHeight: 0.52, shoulder: 0.12, noseDrop: 0.2, tailDrop: 0,
  cabinFront: 0.72, cabinRear: -1.45, cabinInset: 0.08, cabinHeight: 0.66, rakeFront: 0.5, rakeRear: 0.06, tumble: 0.07, wheelRadius: 0.27,
  pairs: [{ y: 0 }, {}], glassFrom: 0.56, doorFrom: 0.52, grille: 0.3, bumper: 'black',
  build: 'unibody', gauge: 0.6, tip: 'Slow down before you turn, or finish the corner on the door',
  handling: {
    mass: 480, wheelbase: 2.1, enginePower: 34, drive: 'RWD', gripFront: 1.0, gripRear: 0.98, slideGrip: 0.86, cgFront: 0.36, cgHeight: 0.56,
    inertiaScale: 0.9, rollGain: 6, rollFreq: 1.6, rollBalance: 0,
  },
};
/** A very old roadster with a very new engine, and tyres to match only at the back. */
export const HOT_ROD: CarModel = {
  id: 'toddy', cls: 'hotrod', name: 'Hot Toddy', blurb: 'Hot rod. A bathtub, a bonnet with no bonnet, and an engine meant for something four times the size.',
  length: 3.9, width: 1.14, rideHeight: 0.36, bodyHeight: 0.5, shoulder: 0.07, noseDrop: 0.03, tailDrop: 0.18,
  cabinFront: 0.05, cabinRear: -1.15, cabinInset: 0.03, cabinHeight: 0.5, rakeFront: 0.12, rakeRear: 0.22, tumble: 0.07, wheelRadius: 0.44,
  pairs: [{ radius: 0.34, width: 0.18, y: 0.8 }, { width: 0.46, y: 0.86 }], without: ['bonnet', 'wingL', 'wingR', 'bumperF', 'bumperR'],
  doorFrom: 0.15, grille: 0, bumper: 'chrome', build: 'ladder', gauge: 0.95,
  tip: 'The front tyres are for show. Steer with the right pedal and hope',
  monster: { ...SAND, wheelY: 0.86, tyreWidth: 0.46, halfL: 2.0, halfW: 1.08, unsprung: 0, blowOff: undefined, droop: 0.08, travel: 0.22, spread: [1.35, 0.42], bar: 0.5, squat: 1.6, bounce: 0.2, dig: 0.15 },
  handling: {
    ...SANDY, mass: 1050, wheelbase: 2.75, enginePower: 390, maxDriveForce: 10800, drag: 1.2, rolling: 120, brakeForce: 10500, reverseForce: 4000, drive: 'RWD',
    cgFront: 0.47, cgHeight: 0.46, gripFront: 0.98, gripRear: 1.04, peakSlip: 0.17, slideGrip: 0.84, inertiaScale: 1.05, steerMax: 0.6, counterSteer: 0.8, pitchFreq: 1.9, pitchDamping: 0.4,
  },
};

/** Tracked. Like the trucks it has its own menu button and is kept out of CAR_MODELS. No gun: the turret is along for the ride. */
export const TANK: CarModel = {
  id: 'beryl', cls: 'tank', name: 'Beryl', blurb: 'Ministry surplus. 26 tonnes on tracks, turns on the spot, and does not go round things.',
  length: 5.3, width: 1.7, rideHeight: 0.5, bodyHeight: 0.92, shoulder: 0.1, noseDrop: 0, tailDrop: 0,
  cabinFront: 1.15, cabinRear: -1.15, cabinInset: 0.05, cabinHeight: 0.72, rakeFront: 0.45, rakeRear: 0.3, tumble: 0.18, wheelRadius: 0.36,
  doorFrom: 0, grille: 0, bumper: 'black',
  build: 'hull', layout: 'tail', tip: 'Steer with no pedal to turn on the spot. SPACE with steer stops the inside track',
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
  tip: 'Turn in with the power on and hold the slide. SPACE as well swings it right round',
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

/** The small one: a bed on wheels with a kitchen under the lid. It hardly slows anybody down, and there is not much of it to hit. */
export const SMALL_CARAVAN: CarModel = {
  ...CARAVAN, id: 'crumpet', name: 'Crumpet', blurb: 'Two-berth teardrop. Hardly there at all, until somebody hits it.',
  length: 3.3, width: 1.75, rideHeight: 0.38, bodyHeight: 0.18, cabinFront: 1.63, cabinRear: -1.63, cabinHeight: 1.2, rakeFront: 0.55, rakeRear: 0.75, wheelRadius: 0.29,
  trailer: { ...CARAVAN.trailer!, bar: 1.05, axles: [-0.05], holds: 120000, rub: 35, aboard: ['mattress', 'curtains', 'cooker', 'cushions', 'cupboard', 'telly'] },
  handling: { ...CARAVAN.handling, mass: 420, wheelbase: 2.9, drag: 1.2, rolling: 60, brakeForce: 3800, cgHeight: 0.68, rollGain: 6, rollFreq: 1.7 },
};
/** The long one: two axles, so it follows better than it ought to, and nearly twice the weight, so it does not stop. */
export const BIG_CARAVAN: CarModel = {
  ...CARAVAN, id: 'belvedere', name: 'Belvedere', blurb: 'Six-berth, two axles, separate lounge. It arrives a moment after you do.',
  length: 6.3, width: 2.25, rideHeight: 0.44, bodyHeight: 0.22, cabinFront: 3.13, cabinRear: -3.13, cabinHeight: 1.85, rakeFront: 0.2, rakeRear: 0.08, wheelRadius: 0.33,
  trailer: { ...CARAVAN.trailer!, bar: 1.35, axles: [0.4, -0.45], holds: 190000, swing: 1.15, rub: 110, aboard: [...CARAVAN.trailer!.aboard, 'mattress', 'cushions', 'table', 'telly'] },
  handling: { ...CARAVAN.handling, mass: 1500, wheelbase: 5.4, drag: 3, rolling: 200, brakeForce: 12500, cgHeight: 0.92, rollFreq: 1.25 },
};
export const CARAVANS: CarModel[] = [CARAVAN, SMALL_CARAVAN, BIG_CARAVAN];

/** What the player can choose from. Rivals only ever pick from CAR_MODELS. */
export const PLAYER_MODELS: CarModel[] = [...CAR_MODELS, DRIVEN_COACH];

export const HANDLING_PRESETS: Record<string, Partial<Handling>> = {
  'Model default': {},
  'Rally loose': { gripFront: 0.9, gripRear: 0.86, peakSlip: 0.24, slideGrip: 0.9, counterSteer: 0.2, relaxLength: 1.2, rollGain: 5, rollDamping: 0.35, loadSensitivity: 0.25, rollBalance: 0.56 },
  'Grippy arcade': { gripFront: 1.25, gripRear: 1.25, peakSlip: 0.14, slideGrip: 0.85, counterSteer: 0.5, relaxLength: 0.4, rollGain: 2.5 },
  'Sim-ish': { counterSteer: 0, slideGrip: 0.78, steerSpeed: 2.2, inertiaScale: 1.15, relaxLength: 0.7 },
  'Wallowing boat': { rollGain: 9, rollFreq: 0.9, rollDamping: 0.22, pitchGain: 6, pitchFreq: 1.0, pitchDamping: 0.25, slideGrip: 0.8 },
};

export const PAINTS = ['#d23a2a', '#e8b21c', '#2e6fd8', '#3fa34d', '#e46d1a', '#8a3fd1', '#e8e2d0', '#1d1d22', '#1aa3a3', '#c94f8a'];
export const DRIVER_NAMES = ['Dusty Rhoads', 'Mags Kowal', 'Tiny Okafor', 'Rosa Vega', 'Big Lenny', 'Kit Marsh', 'Hank Tully', 'June Petrov', 'Sal Brannigan', 'Ozzie Fenn'];
