import { stadium } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { SoftGround } from '../src/sim/dirt';
import { ControlInput, NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';
import { softFloor } from '../src/sim/arena';

/**
 * Soft ground: how deep each vehicle ruts it, how its drive compares with hard ground, whether anything can be caught in
 * a hole of its own or somebody else's digging, and whether two runs come out the same. node checks/go.mjs ruts [part of a test's name]
 */
const only = process.argv[2] ?? '', ALL = [MONSTER_TRUCK, TROPHY_TRUCK, ...TANKS, ...RACING_TANKS, DRIVEN_COACH, ...CAR_MODELS];
const n = (x: number, d = 1) => x.toFixed(d);
let bad = false;
const say = (name: string, f: () => string) => { if (name.includes(only)) console.log(name.padEnd(46), f()); };
const S = 120, field = (soft: number) => { const a = openGround(), q = [{ x: -S, y: -S / 2 }, { x: S, y: -S / 2 }, { x: S, y: S / 2 }, { x: -S, y: S / 2 }]; if (soft) a.terrain = softFloor(q, [], soft); return a; };
type Keys = (t: number, c: Car) => Partial<ControlInput>;
interface Start { x?: number; y?: number; a?: number; v?: number; slide?: number }
function world(soft: number) { return new World(field(soft), 'sandbox', 5); }
function drive(w: World, model: CarModel, s: Start, secs: number, keys: Keys, each?: (c: Car, t: number) => void) {
  w.cars = [];
  const a = s.a ?? 0, c = new Car(model, 'You', '#fff', 1, { x: s.x ?? 0, y: s.y ?? 0 }, a);
  c.isPlayer = true; c.vel = { x: Math.cos(a) * (s.v ?? 0) - Math.sin(a) * (s.slide ?? 0), y: Math.sin(a) * (s.v ?? 0) + Math.cos(a) * (s.slide ?? 0) };
  w.cars.push(c); w.stand();
  for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys(i / 60, c) }]])); w.events = []; each?.(c, i / 60); }
  return c;
}
const span = (w: World) => { const h = (w.arena.terrain as SoftGround).h; let lo = 0, hi = 0; for (const q of h) { lo = Math.min(lo, q); hi = Math.max(hi, q); } return [lo * 100, hi * 100]; };

for (const m of ALL) say(`${m.name}: one pass, ten passes, spinning`, () => {
  const w = world(1), out: string[] = [];
  for (const passes of [1, 9]) { for (let k = 0; k < passes; k++) drive(w, m, { x: -30, v: 10 }, 3, () => ({ throttle: 0.25 })); const [lo, hi] = span(w); out.push(`${n(lo)}/+${n(hi)} cm`); }
  const spun = world(1); drive(spun, m, {}, 4, (t) => ({ throttle: 1, brake: 0, handbrake: false, steer: t > 1 ? 1 : 0 })); const [lo, hi] = span(spun);
  return `${out.join(', ')}, ${n(lo)}/+${n(hi)} cm`;
});
for (const m of ALL) say(`${m.name}: hard then soft`, () => [0, 1].map((soft) => {
  const w = world(soft); let t15 = 0, lat = 0, shake = 0, was = 0;
  const go = drive(w, m, { x: -110 }, 6, () => ({ throttle: 1 }), (c, t) => { if (!t15 && c.speed > 15) t15 = t; if (t > 2) { shake = Math.max(shake, Math.abs(c.vz - was)); } was = c.vz; });
  const roll = drive(world(soft), m, { x: -60, v: 18 }, 4, () => ({}));
  const turn = drive(world(soft), m, { x: -60, v: 15 }, 3, () => ({ steer: 1, throttle: 0.5 }), (c) => { lat = Math.max(lat, Math.abs(c.angVel * c.speed) / 9.81); });
  return `15 m/s in ${n(t15, 2)}s, top ${n(go.speed)}, coasts to ${n(roll.speed)}, corners ${n(lat, 2)}g ends ${n(turn.speed)} m/s`;
}).join('  |  '));
for (const m of ALL) say(`${m.name}: out of a hole of its own, and of Doris's`, () => [m, MONSTER_TRUCK].map((digger) => {
  let worst = 0, stuck = 0;
  for (let k = 0; k < 8; k++) {
    const w = world(1);
    // spin on the spot, back and forth, then somebody has to leave
    for (let q = 0; q < 6; q++) drive(w, digger, { a: q * 0.5 }, 1.2, (t) => ({ throttle: t % 0.6 < 0.3 ? 1 : 0, brake: t % 0.6 < 0.3 ? 0 : 1, steer: q % 2 ? 1 : -1 }));
    let out = 0;
    drive(w, m, { a: k * 0.7 }, 8, () => ({ throttle: 1 }), (c, t) => { if (!out && Math.hypot(c.pos.x, c.pos.y) > 9) out = t; });
    if (!out) { stuck++; bad = true; } else worst = Math.max(worst, out);
  }
  return `slowest out ${n(worst)}s, stuck ${stuck} of 8`;
}).join('  |  '));
for (const m of ALL) say(`${m.name}: sideways, tipped over: hard, soft, rutted`, () => [0, 1, 2].map((k) => {
  let over = 0, lean = 0, count = 0, which = '';
  for (const v of [4, 8, 12]) for (const slide of [6, 9, 12, 15]) {
    const w = world(k ? 1 : 0);
    if (k === 2) for (let y = 0; y < 5; y++) for (let q = 0; q < 2; q++) drive(w, MONSTER_TRUCK, { x: -20, y: 3 + y * 3.5, v: 12 }, 4, () => ({ throttle: 1 }));
    let tip = false; count++;
    drive(w, m, { v, slide }, 4, () => ({}), (c) => { lean = Math.max(lean, Math.abs(c.roll)); if (c.rig.body.Z[2] < 0.5) tip = true; });
    if (tip) { over++; which += ` ${v}/${slide}`; }
  }
  return `${over} of ${count} (leans ${n(lean * 57.3, 0)}${which ? `: ${which.trim()}` : ''})`;
}).join(', '));
for (const m of ALL) say(`${m.name}: driven hard, tipped over: hard, soft, rutted`, () => [0, 1, 2].map((k) => {
  let over = 0, lean = 0, count = 0, which = '';
  for (const v of [9, 14, 19]) for (const way of [0, 1, 2, 3]) {
    const w = world(k ? 1 : 0);
    if (k === 2) for (let q = 0; q < 6; q++) drive(w, MONSTER_TRUCK, { x: -40 + q * 14, y: q % 2 ? 25 : -25, a: q % 2 ? -1.2 : 1.2, v: 12 }, 3, () => ({ throttle: 1 }));
    let tip = false; count++;
    drive(w, m, { x: -40, v }, 5, (t) => ({ throttle: way === 1 && t < 0.6 ? 0 : 1, steer: way === 2 && t % 1.4 > 0.7 ? -1 : way === 3 && t > 0.7 ? 0 : 1, handbrake: way === 1 && t < 0.6 }), (c) => { lean = Math.max(lean, Math.abs(c.roll)); if (c.rig.body.Z[2] < 0.5) tip = true; });
    if (tip) { over++; which += ` ${v}/${way}`; }
  }
  return `${over} of ${count} (leans ${n(lean * 57.3, 0)}${which ? `: ${which.trim()}` : ''})`;
}).join(', '));
say('the same run twice', () => {
  const once = () => { const w = new World(stadium(1, 1), 'sandbox', 3), s = w.arena.spawns[0], c = new Car(MONSTER_TRUCK, 'You', '#fff', 1, s.p, s.angle); w.cars.push(c); w.stand(); for (let i = 0; i < 1800; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: 1, steer: Math.sin(i / 50) }]])); w.events = []; } let sum = 0; for (const q of (w.arena.terrain as SoftGround).h) sum += q * q; return `${c.pos.x} ${c.pos.y} ${sum}`; };
  const a = once(), same = a === once(); if (!same) bad = true; return same ? 'identical' : 'DIFFERENT';
});
if (bad) process.exitCode = 1;
