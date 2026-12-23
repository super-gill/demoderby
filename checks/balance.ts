import { existsSync, readFileSync, writeFileSync } from 'fs';
import { Arena } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH } from '../src/sim/data';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Grip and balance, driven as a keyboard drives: full lock, pedals all or nothing. Every car has to corner about as hard,
 * turn as far and slide at the same end as when it was last recorded, on dirt and tarmac, and the same beside a wall as in
 * the open. node checks/go.mjs balance [car], `balance <car> all` to list every test, `balance <car|all> --record` to keep a change.
 */
const only = process.argv[2] ?? 'all', list = process.argv[3] === 'all', record = process.argv[3] === '--record';
const file = 'checks/recorded/balance.json', kept: Record<string, Record<string, Corner>> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
/** throttle, brake, steer */
type Keys = (t: number) => [number, number, number];
const TESTS: [string, Keys][] = [
  ['power on', () => [1, 0, 1]],
  ['off power', () => [0, 0, 1]],
  ['lift off', (t) => (t < 0.8 ? [1, 0, 1] : [0, 0, 1])],
  ['back on', (t) => (t < 0.8 ? [0, 0, 1] : [1, 0, 1])],
  ['brake, then in', (t) => (t < 0.7 ? [0, 1, 1] : [1, 0, 1])],
  ['feathered', (t) => [t % 0.6 < 0.3 ? 1 : 0, 0, 1]],
  ['dabs of lock', (t) => [1, 0, t % 0.5 < 0.25 ? 1 : 0]],
];
/** the Pit, the tracks and tarmac */
const SURFACES = [0.82, 0.88, 1.02], SPEEDS = [9, 14, 20];

/** sideways g, how far round the car points, how far in it is after 1.5 s, slip of each end, and the speed it leaves at */
interface Corner { g: number; turned: number; inside: number; front: number; back: number; speed: number }
/** how far each may be from what was recorded, on average, and in any one test */
const MAY: Record<keyof Corner, [number, number]> = { g: [0.025, 0.06], turned: [8, 14], inside: [0.25, 0.5], front: [2, 4], back: [3, 6], speed: [0.8, 1.6] };
const UNIT: Record<keyof Corner, string> = { g: 'g', turned: 'degrees turned', inside: 'm inside', front: 'degrees of slip in front', back: 'degrees of slip at the back', speed: 'm/s at the end' };
const KEYS = Object.keys(MAY) as (keyof Corner)[];

/** level ground all the same, but within reach of a wall, where the wheels feel about for edges */
function besideWall(): Arena {
  const p = [[-90, -90], [90, -90], [90, -88], [-88, -88], [-88, 90], [-90, 90]].map(([x, y]) => ({ x, y }));
  return { ...openGround(), walls: p.map((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b.x - a.x, b.y - a.y); return { a, b, n: { x: (b.y - a.y) / l, y: -(b.x - a.x) / l }, height: 0.9, color: '#000', kind: 'barrier' as const }; }) };
}

function drive(m: CarModel, arena: Arena, grip: number, v: number, keys: Keys, secs = 2.5): Corner & { over: boolean } {
  const w = new World({ ...arena, surfaceGrip: grip }, 'sandbox', 3), c = new Car(m, 'Test', '#fff', 1, { x: 0, y: 0 }, 0), h = c.handling;
  const ahead = h.wheelbase * (1 - h.cgFront), behind = h.wheelbase * h.cgFront;
  w.cars.push(c); c.vel = { x: v, y: 0 };
  w.stand();
  const t = { g: 0, turned: 0, inside: 0, front: 0, back: 0, speed: 0 };
  let steer = 0, n = 0, was = 0, over = false, last = { ...c.vel };
  for (let i = 0; i < secs * 60; i++) {
    const [throttle, brake, want] = keys(i / 60), rate = (want ? 4.5 : 7) / 60;
    steer += Math.max(-rate, Math.min(rate, want - steer));
    w.step(1 / 60, new Map([[c.id, { throttle, brake, steer, handbrake: false }]]));
    t.turned += Math.atan2(Math.sin(c.angle - was), Math.cos(c.angle - was)) * 57.3; was = c.angle;
    if (c.rig.over) over = true;
    if (i === 89) t.inside = c.pos.y;
    if (i > 24) {
      const f = c.forward, vF = Math.max(1.5, c.vel.x * f.x + c.vel.y * f.y), vR = c.vel.y * f.x - c.vel.x * f.y;
      t.g += (Math.abs((c.vel.y - last.y) * last.x - (c.vel.x - last.x) * last.y) / (Math.hypot(last.x, last.y) || 1)) * 60 / 9.81;
      t.front += Math.abs(Math.atan2(vR + c.angVel * ahead, vF) - c.steerAngle) * 57.3;
      t.back += Math.abs(Math.atan2(vR - c.angVel * behind, vF)) * 57.3; n++;
    }
    last = { ...c.vel };
  }
  return { ...t, g: t.g / n, front: t.front / n, back: t.back / n, speed: c.speed, over };
}
const average = (all: Corner[]) => Object.fromEntries(KEYS.map((k) => [k, all.reduce((t, q) => t + q[k], 0) / all.length])) as unknown as Corner;
const show = (a: Corner, b: Corner) => KEYS.map((k) => `${a[k].toFixed(k === 'g' ? 2 : 1)}>${b[k].toFixed(k === 'g' ? 2 : 1)} ${UNIT[k]}`).join(', ');

let bad = 0;
for (const m of [...CAR_MODELS, DRIVEN_COACH]) {
  if (only !== 'all' && only !== m.id) continue;
  const wrong: string[] = [], old: Corner[] = [], now: Corner[] = [];
  for (const [name, keys] of TESTS) {
    const run = (arena: Arena) => average(SURFACES.flatMap((s) => SPEEDS.map((v) => drive(m, arena, s, v, keys))));
    const b = run(openGround()), c = run(besideWall());
    if (record) (kept[m.id] ??= {})[name] = b;
    const a = kept[m.id]?.[name];
    if (!a) { wrong.push(`${name}: never recorded`); continue; }
    old.push(a); now.push(b);
    if (list) console.log(`     ${m.name}, ${name}: ${show(a, b)}`);
    for (const k of KEYS) if (Math.abs(a[k] - b[k]) > MAY[k][1]) wrong.push(`${name}: ${a[k].toFixed(2)} became ${b[k].toFixed(2)} ${UNIT[k]}`);
    if (Math.abs(b.g - c.g) > 0.01 || Math.abs(b.turned - c.turned) > 3) wrong.push(`${name}: drives differently beside a wall, ${show(b, c)}`);
  }
  const a = average(old), b = average(now);
  if (old.length) for (const k of KEYS) if (Math.abs(a[k] - b[k]) > MAY[k][0]) wrong.push(`on the whole: ${a[k].toFixed(2)} became ${b[k].toFixed(2)} ${UNIT[k]}`);
  // no car trips over its own tyres on level ground, whatever is done with the wheel
  let tips = 0;
  for (const s of [0.85, 1.08]) for (const v of [10, 15, 20, 25]) for (const [power, beat] of [[0, 0], [1, 0], [0, 3], [1, 5], [1, 7]])
    if (drive(m, openGround(), s, v, (t) => [power, 0, !beat || Math.sin(t * beat) > 0 ? 1 : -1], 5).over) tips++;
  if (tips) wrong.push(`tips itself over in ${tips} of 40 corners`);
  if (wrong.length) bad++;
  console.log(`${wrong.length ? 'BAD ' : 'ok  '} ${m.name}: ${show(a, b)}`);
  for (const q of wrong) console.log(`       ${q}`);
}
if (record) writeFileSync(file, JSON.stringify(kept, (_, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v), 1) + '\n');
process.exitCode = bad ? 1 : 0;
