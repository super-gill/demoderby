/** Inputs for one car for one tick. Player keyboard, AI and (later) network peers all produce these. */
export interface ControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1, becomes reverse when nearly stopped
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  /** back wheels held straight, on something that steers with those too. Left out, they steer */
  frontOnly?: boolean;
  /** 0..1, how much of the counter steer help is wanted: a stick can do some of the catching itself. Left out, all of it */
  help?: number;
}
export const NO_INPUT: ControlInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export type DriveType = 'RWD' | 'FWD' | 'AWD';

/** Every number that shapes how a car drives. Exposed in the tuning panel. */
export interface Handling {
  mass: number; // kg
  inertiaScale: number; // multiplies box inertia; lower = twitchier rotation
  wheelbase: number; // m
  cgFront: number; // 0..1, share of wheelbase from CG to rear axle (higher = nose heavy)
  cgHeight: number; // m, drives weight transfer
  enginePower: number; // kW-ish, sets force curve
  maxDriveForce: number; // N, low speed traction cap of the engine
  drag: number; // aero drag coefficient
  windy: number; // how far up from the road to the middle of its weight that is felt, 0..1. At 0 the faster it goes the more weight it tips off the back wheels
  rolling: number; // rolling resistance N
  brakeForce: number; // N
  reverseForce: number; // N
  drive: DriveType;
  gripFront: number; // tyre mu
  gripRear: number;
  peakSlip: number; // rad, slip angle at peak grip
  slideGrip: number; // fraction of grip left once fully sliding (lower = drifty)
  handbrakeGrip: number; // rear grip multiplier while handbrake held
  steerMax: number; // rad
  steerSpeed: number; // rad/s the wheel turns
  steerHighSpeed: number; // fraction of lock left at 30 m/s
  counterSteer: number; // 0..1 auto counter-steer assist
  steady: number; // 0..1 how much the driver balances it by themselves once it is up on two side wheels, with the power on
  restitution: number; // bounciness of crashes
  // suspension: the body is a damped spring in roll and pitch, and load moves with the body, so weight transfer lags
  rollGain: number; // deg of body roll per g of cornering
  rollFreq: number; // Hz, roll spring natural frequency (stiffness)
  rollDamping: number; // damping ratio, <1 = wobbly
  rollBalance: number; // share of roll stiffness at the front (higher = more understeer)
  pitchGain: number; // deg of dive/squat per g
  pitchFreq: number;
  pitchDamping: number;
  loadSensitivity: number; // 0..0.5, how much grip per kg drops on a heavily loaded tyre
  relaxLength: number; // m, distance a tyre rolls before it builds full cornering force (lower = darty)
  // differentials: 0 open, in between limited slip, 1 locked (welded).
  diffFront: number;
  diffRear: number;
  diffCentre: number; // between the axles of a four-wheel drive
  revs: number; // how much faster than the road the driven wheels can spin before the engine is out of revs, m/s
  brace: number; // m wider that it stands once it leans further than any corner makes it. For tall vehicles, which would trip over their own tyres
}

export const DEFAULT_HANDLING: Handling = {
  mass: 1450,
  inertiaScale: 1.0,
  wheelbase: 2.8,
  cgFront: 0.52,
  cgHeight: 0.55,
  enginePower: 170,
  maxDriveForce: 9500,
  drag: 2.9,
  windy: 0,
  rolling: 180,
  brakeForce: 15000,
  reverseForce: 6000,
  drive: 'RWD',
  gripFront: 1.0,
  gripRear: 1.02,
  peakSlip: 0.2,
  slideGrip: 0.84,
  handbrakeGrip: 0.3,
  steerMax: 0.6,
  steerSpeed: 2.6,
  steerHighSpeed: 0.6,
  counterSteer: 0.3,
  steady: 0,
  restitution: 0.22,
  rollGain: 4.5,
  rollFreq: 1.5,
  rollDamping: 0.4,
  rollBalance: 0.62,
  pitchGain: 3,
  pitchFreq: 1.7,
  pitchDamping: 0.45,
  loadSensitivity: 0.18,
  relaxLength: 0.9,
  diffFront: 0,
  diffRear: 0,
  diffCentre: 0.1,
  revs: 80,
  brace: 0,
};
