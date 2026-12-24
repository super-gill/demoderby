import type { Build, Construction } from './build';
import type { PanelId } from './damage';
import { DEFAULT_HANDLING, Handling } from './types';

/*
 * What a vehicle is, in numbers. Part of the engine: the vehicles themselves belong to whoever is using it (this game's are in data.ts).
 */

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
  /** m/s up to which they do all of that, and by which it has faded to nothing, so that it does not swap ends at speed */
  rearFade?: [number, number];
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
  /** how round the shoulders of its tyres are, from the tread into the sidewall, m. Up on two side wheels it rolls out over that, instead of balancing on a sharp corner */
  round?: number;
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
export const OFF_ROAD = { droop: 0.38, travel: 0.62, spread: [2.9, 1.25] as [number, number], rearSteer: 0.55, rearFade: [8, 22] as [number, number], bar: 0, squat: 1, flywheel: 0.038, edge: 1.35, round: 0, stunts: true, dig: 0, fragile: 'body' as 'body' | 'all', light: false };

/** do its back wheels steer as well? Then its driver can switch that off (`ControlInput.frontOnly`) */
export const steersAllRound = (m: CarModel) => !!m.monster && !m.monster.tracks && (m.monster.rearSteer ?? OFF_ROAD.rearSteer) > 0;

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

/** One axle's wheels */
export interface Pair { y: number; radius: number; width: number }

/**
 * Original car bodies. Dimensions in metres, x forward from the centre.
 * The body is drawn as a loft: lower body, a rounded shoulder, then a glasshouse whose
 * roof is pulled in by the screen rakes, so every class reads by silhouette.
 */
export interface CarModel {
  id: string;
  /** what sort of thing it is, for whoever draws it. The physics never asks */
  cls: string;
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
  dome?: number; // how far a rounded roof falls away to its edges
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
  /** what is different about the front pair of wheels and the back pair: how far out they are, how big and how fat, m */
  pairs?: [Partial<Pair>, Partial<Pair>];
  /** bodywork it was built without. Over a frame of tubes that leaves the frame to look at */
  without?: PanelId[];
  /** how it is put together, which is what decides how much it can take: one of those in build.ts, or one of its own */
  build: Build | Construction;
  /** where its engine, radiator, tank and steering gear are: engine in the nose unless it says so. This is for what gets hurt; its balance is in `handling` */
  layout?: Layout;
  /** how thick its metal is, against others built the same way */
  gauge?: number;
  /** stands on four separately sprung wheels and can roll over (wheels.ts, balance.ts) */
  monster?: OffRoad;
  /** a coach somebody drives: engine and radiator in the tail, and long enough that walls and ramps are felt along its length */
  bus?: boolean;
  /** which make of tank it is drawn as (render/pairs.ts). A full tank and the racer cut down from it share one, and so a hull, wheels and what is left of the turret */
  make?: string;
  /** its driver sits out in the open inside a roll cage, where another of its kind has a cab or a turret */
  open?: boolean;
  /** open exhausts, straight off the engine: where each ends. They are loud and spit flame */
  pipes?: [number, number, number][];
  /** it has no engine and is towed */
  trailer?: Trailer;
  /** where on it a trailer couples up, m ahead of its middle and above the ground. Left out, that is a ball behind the back bumper, at the height the trailer needs */
  hitch?: { x: number; z: number };
  /** a word on how it drives, for somebody new to it */
  tip?: string;
  handling: Partial<Handling>;
}

/** how far ahead of the centre of mass each axle is, front to back. A track has one for each of the wheels in it */
export function axlesAt(m: CarModel, h: { wheelbase: number; cgFront: number }): number[] {
  if (m.trailer) return m.trailer.axles;
  const a = h.wheelbase * (1 - h.cgFront), b = h.wheelbase * h.cgFront, t = m.monster?.tracks;
  if (!t) return [a, -b];
  return [a + t.ends[0].out, ...Array.from({ length: t.rollers }, (_, k) => a - h.wheelbase * (t.at?.[k] ?? k / (t.rollers - 1))), -b - t.ends[1].out];
}
/** the wheels on its front or back axle */
export const pairAt = (m: CarModel, axle: number): Pair => ({ y: m.monster?.wheelY ?? m.width / 2 - 0.22, radius: m.wheelRadius, width: m.monster?.tyreWidth ?? 0.24, ...m.pairs?.[axle] });
/** how many wheels it has altogether, left then right on each axle */
export const wheelCount = (m: CarModel) => (m.trailer ? 2 * m.trailer.axles.length : m.monster?.tracks ? 2 * (m.monster.tracks.rollers + 2) : 4);

export const modelHandling = (m: CarModel): Handling => ({ ...DEFAULT_HANDLING, ...m.handling });
