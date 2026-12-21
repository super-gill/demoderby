import { DEFAULT_HANDLING, Handling } from './types';

/** Original car bodies. Dimensions in metres. Cabin is given as front/rear offsets along length (from centre). */
export interface CarModel {
  id: string;
  name: string;
  blurb: string;
  length: number;
  width: number;
  cabinFront: number;
  cabinRear: number;
  cabinInset: number;
  bodyHeight: number;
  cabinHeight: number;
  armor: number; // damage divisor
  handling: Partial<Handling>;
}

export const CAR_MODELS: CarModel[] = [
  {
    id: 'longhorn', name: 'Longhorn', blurb: 'Full-size rear-drive sedan. Heavy, soft and hard to kill.',
    length: 5.2, width: 2.0, cabinFront: 0.55, cabinRear: -1.3, cabinInset: 0.16, bodyHeight: 0.62, cabinHeight: 0.5,
    armor: 1.15, handling: { mass: 1700, wheelbase: 3.0, enginePower: 175, gripRear: 1.0, slideGrip: 0.82, inertiaScale: 1.1, rollGain: 6.5, rollFreq: 1.2, rollDamping: 0.3, pitchGain: 4, pitchFreq: 1.3, rollBalance: 0.6 },
  },
  {
    id: 'jackal', name: 'Jackal', blurb: 'Light coupe. Quick and tail-happy, but crumples easily.',
    length: 4.5, width: 1.85, cabinFront: 0.25, cabinRear: -1.15, cabinInset: 0.14, bodyHeight: 0.55, cabinHeight: 0.45,
    armor: 0.9, handling: { mass: 1250, wheelbase: 2.6, enginePower: 165, gripFront: 1.02, gripRear: 0.97, slideGrip: 0.8, inertiaScale: 0.9, cgFront: 0.5, rollGain: 3.5, rollFreq: 1.9, rollBalance: 0.55 },
  },
  {
    id: 'mule', name: 'Mule', blurb: 'Station wagon. A battering ram with a long tail.',
    length: 5.3, width: 2.0, cabinFront: 0.5, cabinRear: -2.3, cabinInset: 0.12, bodyHeight: 0.66, cabinHeight: 0.52,
    armor: 1.25, handling: { mass: 1850, wheelbase: 3.05, enginePower: 160, gripFront: 0.98, gripRear: 1.04, inertiaScale: 1.2, slideGrip: 0.85, rollGain: 6, rollFreq: 1.3, rollBalance: 0.64 },
  },
  {
    id: 'pip', name: 'Pip', blurb: 'Front-drive hatchback. Grippy and nimble, made of tin foil.',
    length: 3.9, width: 1.7, cabinFront: 0.35, cabinRear: -1.75, cabinInset: 0.1, bodyHeight: 0.55, cabinHeight: 0.5,
    armor: 0.75, handling: { mass: 1000, wheelbase: 2.45, enginePower: 110, drive: 'FWD', gripFront: 1.05, gripRear: 1.0, slideGrip: 0.85, cgFront: 0.6, inertiaScale: 0.85, rollGain: 4, rollFreq: 1.7, rollBalance: 0.6 },
  },
];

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
