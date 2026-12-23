import { Body } from '../src/sim/body';
import { stadium } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { MONSTER_TRUCK, TROPHY_TRUCK } from '../src/sim/data';
import { poseOf } from '../src/sim/pose';
import { ControlInput, NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * What a truck is loved for, on the old physics and the new: wheelies, nose stands, saving a roll on the edges of the
 * tyres, and crash flips. node checks/go.mjs truck [doris|dustdevil]
 */
const model = process.argv[2] === 'dustdevil' ? TROPHY_TRUCK : MONSTER_TRUCK;
type Start = { v: number; pitch?: number; roll?: number; z?: number; vz?: number; slide?: number; rollRate?: number; pitchRate?: number };
type Keys = (c: Car, t: number) => Partial<ControlInput>;

function go(neu: boolean, s: Start, secs: number, keys: Keys, each?: (c: Car, t: number, w: World) => void) {
  const w = new World({ ...openGround(), bigAir: true }, 'sandbox', 5), c = new Car(model, 'Truck', '#fff', 1, { x: 0, y: 0 }, 0);
  w.cars.push(c); c.isPlayer = true;
  c.vel = { x: s.v, y: s.slide ?? 0 };
  if (neu) w.useRigs();
  const b = c.rig?.body ?? new Body(), H = c.handling.cgHeight, R = c.model.wheelRadius, p = (c.pitch = s.pitch ?? 0), r = (c.roll = s.roll ?? 0);
  b.aim(0, p, r);
  // resting on whichever of its tyres are lowest, plus however high it starts
  const low = Math.min(...[0, 1, 2, 3].map((i) => { const q = c.wheelBase(i), o = b.out(q.x, q.y + (Math.abs(r) > 0.1 ? (i % 2 ? 1 : -1) * model.monster!.tyreWidth * 0.45 : 0), R - H); return o[2] - R * Math.sqrt(1 - b.Y[2] ** 2); }));
  c.z = (s.z ?? 0) - low - H; c.vz = s.vz ?? 0;
  if (neu) { b.p[2] = c.z + H; b.v[2] = c.vz; b.w = b.out(s.rollRate ?? 0, -(s.pitchRate ?? 0), 0); }
  else { c.rollRate = s.rollRate ?? 0; c.pitchRate = s.pitchRate ?? 0; c.mon!.wz.fill(c.z); if (s.z) c.air = 0.1; }
  for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys(c, i / 60) }]])); w.events = []; each?.(c, i / 60, w); }
  return c;
}
const say = (name: string, f: (neu: boolean) => string) => { if (name.includes(only)) console.log(name.padEnd(46), 'old', f(false).padEnd(30), 'new', f(true)); };
const up0 = 0.7;
const only = process.argv[3] ?? '';
const n1 = (x: number) => x.toFixed(1);

for (const way of [1, -1]) {
  const pedal = (on: number) => (way > 0 ? { throttle: on } : { brake: on }), v = way > 0 ? 8 : 12, what = way > 0 ? 'wheelie' : 'nose stand';
  const up = (c: Car) => { const p = poseOf(c), a = Math.atan2(p.F, p.upright); return a * way; };
  say(`${what}, pedal held: up for, angles, over at`, (neu) => { let t0 = 0, over = 0; const seen: string[] = []; go(neu, { v, pitch: up0 * way }, 6, () => pedal(1), (c, t) => { if (!over && up(c) > 0.3) t0 = t; if (!over && up(c) > 1.9) over = t; if (Math.round(t * 60) % 60 === 30 && !over) seen.push((up(c) * 57).toFixed(0)); }); return `${n1(t0)}s ${seen.join(',')} ${over ? n1(over) : 'never'}`; });
  say(`${what}, let go at 57 degrees`, (neu) => { let off = 0, down = 0; go(neu, { v, pitch: up0 * way }, 6, () => pedal(off ? 0 : 1), (c, t) => { if (!off && up(c) > 1) off = t; if (off && !down && up(c) < 0.2 && !poseOf(c).tipped) down = t; }); return `off ${n1(off)} down ${down ? n1(down) : 'never'}`; });
  say(`${what}, pedal worked to hold it`, (neu) => { let held = 0, done = false, far = 0; const c = go(neu, { v, pitch: up0 * way }, 12, (c) => pedal(up(c) < 0.95 ? 1 : 0), (c, t) => { if (up(c) < 0.25 || up(c) > 1.7) done = true; if (!done) { held = t; far = c.pos.x; } }); return `${n1(held)}s ${n1(far)}m`; });
}
for (const roll of [35, 45, 55, 65, 75]) say(`tipped to ${roll} degrees, falling: saved of 40`, (neu) => {
  const got = [0, 0, 0];
  [0, 1, 2].forEach((k) => { for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1, r = (roll / 57.3) * side;
    // onto its left side (roll +) it is falling left: steer left, into the fall, with the power on
    const c = go(neu, { v: 6 + (i % 10) * 1.3, roll: r, rollRate: side * (0.1 + Math.floor(i / 10) * 0.25) }, 4, (c) => (k ? { steer: k === 1 ? -Math.sign(c.roll) * (Math.abs(c.roll) > 0.35 ? 1 : 0) : Math.sign(c.roll), throttle: 1 } : {}));
    if (!poseOf(c).tipped) got[k]++;
  } });
  return `into it ${got[0 + 1]}, away ${got[2]}, nothing ${got[0]}`;
});
say('hard turns on the flat: most lean', (neu) => { let most = 0; for (const v of [10, 15, 20, 27]) for (const k of [0, 1, 2]) go(neu, { v }, 5, (_, t) => ({ throttle: k ? 1 : 0.3, steer: k === 2 && t % 1.4 > 0.7 ? -1 : 1, handbrake: k === 1 && t < 0.6 }), (c) => { most = Math.max(most, Math.abs(c.roll)); }); return `${n1(most * 57.3)} degrees`; });
say('landings at every angle: full turns, on its wheels', (neu) => {
  let flips = 0, rolls = 0, stood = 0, n = 0, air = 0;
  for (const p of [-50, -35, -20, 0, 25, 45]) for (const r of [-40, -15, 0, 30]) for (const v of [9, 15, 21]) for (const slide of [0, 6]) {
    let a = 0, b = 0;
    const c = go(neu, { v, slide, pitch: p / 57.3, roll: r / 57.3, z: 2.2, vz: -3, pitchRate: p / 40 }, 5, () => ({ throttle: 0.5 }), (c) => { const q = poseOf(c); a += q.pitching / 60; b += q.rolling / 60; air += c.air > 0 ? 1 / 60 : 0; });
    n++; if (Math.abs(a) > 5) flips++; if (Math.abs(b) > 5) rolls++; if (!poseOf(c).tipped) stood++;
  }
  return `${flips} end over end, ${rolls} rolls, ${stood} up, of ${n}; ${(air / n).toFixed(2)}s air`;
});
// crawling over a ramp, its nose should drop as soon as its middle is past the top, not wait for the back wheels
for (const ramp of ['FLIP RAMP', 'BIG TABLE', 'COACH GAP']) say(`crawling over the ${ramp.toLowerCase()}`, (neu) => {
  const a = stadium(), j = a.jumps!.find((q) => q.name === ramp)!, w = new World({ ...a, parked: undefined, jumps: [j] }, 'sandbox', 5);
  const c = new Car(model, 'Truck', '#fff', 1, { x: j.p.x - j.dir.x * (j.up + 4), y: j.p.y - j.dir.y * (j.up + 4) }, Math.atan2(j.dir.y, j.dir.x));
  w.cars.push(c); c.isPlayer = true;
  if (neu) w.useRigs();
  let level = NaN, propped = 0, over = 0;
  for (let i = 0; i < 1500 && !over; i++) {
    const v = c.vel.x * j.dir.x + c.vel.y * j.dir.y, s = (c.pos.x - j.p.x) * j.dir.x + (c.pos.y - j.p.y) * j.dir.y;
    w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: Math.min(1, Math.max(0, (2 - v) * 0.8 + 0.15)) }]])); w.events = [];
    const p = poseOf(c);
    if (p.stand > 0) propped += 1 / 60;
    if (isNaN(level) && s > -3 && p.F < 0.05) level = s;
    if (s > (j.flat ?? 0) + j.down + 2) over = i / 60;
  }
  return `${over ? 'over' : 'STUCK'}, level at ${n1(level)}m, held up ${n1(propped)}s`;
});
