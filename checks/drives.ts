import { Arena, bigJump, crushYard, stadium } from '../src/sim/arena';
import { desertLoop } from '../src/sim/desert';
import { Car } from '../src/sim/car';
import { BUGGIES, CAR_MODELS, CarModel, DRIVEN_COACH, HEARSE, HEAVY_MONSTER, HEAVY_TROPHY, HOT_ROD, LIGHT_MONSTER, LIGHT_TROPHY, LONG_TROPHY, MONSTER_TRUCK, OLD_MONSTER, RACING_TANKS, RAID_TRUCK, TANKS, THREE_WHEELER, TROPHY_TRUCK, TRUGGIES } from '../src/sim/data';
import { ControlInput } from '../src/sim/types';
import { World } from '../src/sim/world';

/** Flat dirt with nothing on it, big enough that no drive reaches the edge. */
export const openGround = (): Arena => ({
  id: 'open', name: 'Open ground', walls: [], posts: [], spawns: [], floor: [], floorColor: '#000', surfaceGrip: 0.85,
  bounds: { minX: -2000, minY: -2000, maxX: 2000, maxY: 2000 }, inside: () => true,
});
const walled = (): Arena => ({ ...openGround(), walls: [{ a: { x: 20, y: 60 }, b: { x: 20, y: -60 }, n: { x: -1, y: 0 }, height: 1.1, color: '#000', kind: 'barrier', outer: true }] });
const crest = (): Arena => ({ ...openGround(), jumps: [{ p: { x: 30, y: 0 }, dir: { x: 1, y: 0 }, width: 14, up: 9, down: 9, height: 0.9 }] });

/** throttle, brake, steer, handbrake */
type Keys = [number, number, number, boolean?];
export interface Drive {
  name: string;
  secs: number;
  /** m/s it starts at */
  speed?: number;
  arena?: () => Arena;
  at?: { x: number; y: number; angle: number };
  /** a second, parked car: where it stands and which */
  other?: { x: number; y: number; angle: number };
  keys: (t: number) => Keys;
  /** when the back wheels are switched out of steering */
  frontOnly?: (t: number) => boolean;
}

/** What every vehicle is put through. Keys only, as a player would press them, so nothing here can hide a change in feel. */
export const DRIVES: Drive[] = [
  { name: 'launch', secs: 8, keys: () => [1, 0, 0] },
  { name: 'brake', secs: 6, speed: 25, keys: () => [0, 1, 0] },
  { name: 'reverse', secs: 4, keys: () => [0, 1, 0.5] },
  { name: 'coast', secs: 6, speed: 20, keys: () => [0, 0, 0] },
  { name: 'corner slow', secs: 3, speed: 9, keys: () => [0.4, 0, 1] },
  { name: 'corner', secs: 3, speed: 16, keys: () => [0.4, 0, 1] },
  { name: 'corner fast', secs: 3, speed: 25, keys: () => [0.4, 0, 1] },
  { name: 'power slide', secs: 4, speed: 12, keys: () => [1, 0, 1] },
  { name: 'lift off', secs: 4, speed: 18, keys: (t) => (t < 1.2 ? [1, 0, 0.6] : [0, 0, 0.6]) },
  { name: 'trail brake', secs: 3, speed: 20, keys: (t) => (t < 1 ? [0, 1, 0.8] : [0.6, 0, 0.8]) },
  { name: 'handbrake turn', secs: 4, speed: 15, keys: (t) => (t < 0.9 ? [0, 0, 1, true] : [1, 0, 0]) },
  { name: 'flick', secs: 4, speed: 17, keys: (t) => (t < 0.45 ? [0, 0, -1] : t < 1.6 ? [1, 0, 1] : [1, 0, 0]) },
  { name: 'slalom', secs: 6, speed: 15, keys: (t) => [0.5, 0, Math.floor(t / 0.8) % 2 ? 1 : -1] },
  { name: 'crest', secs: 4, speed: 18, arena: crest, keys: () => [1, 0, 0] },
  { name: 'wall square', secs: 2, speed: 14, arena: walled, keys: () => [0, 0, 0] },
  { name: 'wall glancing', secs: 2, speed: 18, arena: walled, at: { x: 0, y: 0, angle: 0.9 }, keys: () => [0, 0, 0] },
  { name: 'ram side', secs: 3, speed: 13, other: { x: 12, y: 0, angle: Math.PI / 2 }, keys: () => [1, 0, 0] },
  { name: 'ram corner', secs: 3, speed: 13, other: { x: 12, y: 1.4, angle: Math.PI }, keys: () => [1, 0, 0] },
];

/** For Big Doris: cars to drive over, and the shows. */
const TRUCK_DRIVES: Drive[] = [
  { name: 'over parked cars', secs: 8, arena: crushYard, keys: () => [1, 0, 0] },
  { name: 'crush yard, turning', secs: 14, arena: crushYard, keys: (t) => [1, 0, Math.sin(t * 0.9)] },
  { name: 'front wheels only', secs: 4, speed: 9, keys: () => [0.4, 0, 1], frontOnly: () => true },
  { name: 'back wheels switched in a corner', secs: 5, speed: 12, keys: () => [0.5, 0, 1], frontOnly: (t) => t > 1.5 && t < 3.2 },
];
const DOME: Drive[] = [
  { name: 'dome', secs: 15, arena: stadium, keys: (t) => [1, 0, Math.sin(t * 0.7) * 0.8] },
  { name: 'dome flip and wheelie', secs: 10, arena: stadium, at: { x: 48, y: 44, angle: -Math.PI / 2 }, speed: 16, keys: (t) => [t < 6 ? 1 : 0, 0, 0] },
  { name: 'big jump', secs: 10, arena: () => bigJump(6), keys: () => [1, 0, 0] },
];
const SAND: Drive[] = [
  { name: 'desert', secs: 20, arena: desertLoop, keys: (t) => [0.8, 0, Math.sin(t * 0.5) * 0.5] },
  { name: 'desert, sideways', secs: 12, arena: desertLoop, speed: 22, keys: (t) => [1, 0, Math.floor(t) % 3 - 1, t % 4 > 3.4] },
];

export const VEHICLES: { model: CarModel; drives: Drive[] }[] = [
  ...CAR_MODELS.map((model) => ({ model, drives: DRIVES })),
  { model: DRIVEN_COACH, drives: DRIVES },
  { model: MONSTER_TRUCK, drives: [...DRIVES, ...TRUCK_DRIVES, ...DOME] },
  ...[LIGHT_MONSTER, HEAVY_MONSTER, OLD_MONSTER].map((model) => ({ model, drives: [...DRIVES, ...TRUCK_DRIVES, ...DOME] })),
  { model: TROPHY_TRUCK, drives: [...DRIVES, ...SAND] },
  ...[...TANKS, ...RACING_TANKS].map((model) => ({ model, drives: DRIVES })),
  ...[HEARSE, LONG_TROPHY, HEAVY_TROPHY].map((model) => ({ model, drives: model === HEARSE ? DRIVES : [...DRIVES, ...SAND] })),
  { model: THREE_WHEELER, drives: DRIVES },
  ...[...BUGGIES, ...TRUGGIES, LIGHT_TROPHY, RAID_TRUCK, HOT_ROD].map((model) => ({ model, drives: [...DRIVES, ...SAND] })),
];

/** where it is and how it is moving, five times a second: x, y, heading, speed, yaw rate, sideways slip, lean, dive, height */
export type Sample = number[];
export const COLUMNS = ['x', 'y', 'heading', 'speed', 'yaw rate', 'slip', 'lean', 'dive', 'height'];
export interface Run { trace: Sample[]; peak: { yaw: number; slip: number; lean: number; dive: number; spin: number }; dist: number; chassis: number; other?: { x: number; y: number; chassis: number } }

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** One drive, start to finish. */
export function run(model: CarModel, d: Drive): Run {
  const arena = d.arena?.() ?? openGround(), w = new World(arena, 'sandbox', 99);
  const at = d.at ?? { ...(arena.spawns[0]?.p ?? { x: 0, y: 0 }), angle: arena.spawns[0]?.angle ?? 0 };
  const me = new Car(model, 'Test', '#fff', 1, at, at.angle);
  w.cars.push(me);
  for (const s of arena.parked ?? []) w.cars.push(new Car(CAR_MODELS[(w.cars.length * 5) % CAR_MODELS.length], 'Scrap', '#fff', 2, s.p, s.angle));
  let other: Car | undefined;
  if (d.other) {
    // clear of the front of whatever is coming, however long it is
    w.cars.push(other = new Car(CAR_MODELS[2], 'Other', '#fff', 2, { x: d.other.x + model.length / 2 - 2.5, y: d.other.y }, d.other.angle));
  }
  me.vel = { x: Math.cos(at.angle) * (d.speed ?? 0), y: Math.sin(at.angle) * (d.speed ?? 0) };
  w.stand();
  const out: Run = { trace: [], peak: { yaw: 0, slip: 0, lean: 0, dive: 0, spin: 0 }, dist: 0, chassis: 1 };
  let turned = at.angle, was = at.angle;
  for (let i = 0; i <= d.secs * 60; i++) {
    const f = me.forward, r = me.right, vF = me.vel.x * f.x + me.vel.y * f.y, vR = me.vel.x * r.x + me.vel.y * r.y;
    const slip = me.speed > 1.5 ? Math.atan2(vR, Math.abs(vF)) : 0;
    turned += Math.atan2(Math.sin(me.angle - was), Math.cos(me.angle - was)); was = me.angle;
    if (i % 12 === 0) out.trace.push([me.pos.x, me.pos.y, turned, me.speed, me.angVel, slip, me.roll, me.pitch, me.z].map(r3));
    const p = out.peak;
    p.yaw = Math.max(p.yaw, Math.abs(me.angVel)); p.slip = Math.max(p.slip, Math.abs(slip)); p.lean = Math.max(p.lean, Math.abs(me.roll)); p.dive = Math.max(p.dive, Math.abs(me.pitch));
    p.spin = Math.max(p.spin, ...me.wheels.map((q) => q.spin));
    const [throttle, brake, steer, handbrake] = d.keys(i / 60);
    const inputs = new Map<number, ControlInput>([[me.id, { throttle, brake, steer, handbrake: !!handbrake, frontOnly: d.frontOnly?.(i / 60) }]]);
    const { x, y } = me.pos;
    w.step(1 / 60, inputs);
    out.dist += Math.hypot(me.pos.x - x, me.pos.y - y);
  }
  out.dist = r3(out.dist); out.chassis = r3(me.damage.chassis);
  for (const k of Object.keys(out.peak) as (keyof Run['peak'])[]) out.peak[k] = r3(out.peak[k]);
  if (other) out.other = { x: r3(other.pos.x), y: r3(other.pos.y), chassis: r3(other.damage.chassis) };
  return out;
}
