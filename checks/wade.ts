import { Arena } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { ease } from '../src/sim/desert';
import { pool } from '../src/sim/pool';
import { Terrain } from '../src/sim/terrain';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Water and mud: every vehicle driven through a trough of each, 40 m long with ramps in and out, at different speeds with
 * its foot down. How much of its weight is on the ground on the way (0% is skimming clear), what it comes out doing, and
 * whether it gets out at all. Then landing in it, sliding in sideways, and pulling away from a stop in the middle.
 * node checks/go.mjs wade [part of a vehicle's name] [deep, m]
 */
const only = (process.argv[2] ?? '').toLowerCase(), deep = +(process.argv[3] ?? 0.8), FROM = 0, TO = 40, KMH = 3.6;
export function trough(of: 'water' | 'mud'): Arena {
  const a = openGround(), LAID = 2;
  a.terrain = new Terrain(-150, -60, 334, 134, 0.9, (x, y) => (Math.abs(x) > 148 || Math.abs(y) > 58 ? 0 : LAID - deep * ease((x - FROM) / 8) * ease((TO - x) / 8) * ease((26 - Math.abs(y)) / 6)));
  a.pools = [pool(of, [{ x: FROM, y: -26 }, { x: TO, y: -26 }, { x: TO, y: 26 }, { x: FROM, y: 26 }], LAID - 0.12)];
  return a;
}
const n = (x: number, d = 0) => x.toFixed(d);
function run(of: 'water' | 'mud', m: CarModel, s: { x: number; v: number; slide?: number; z?: number }, secs: number, throttle = 1) {
  const w = new World(trough(of), 'sandbox', 5), c = new Car(m, 'You', '#fff', 1, { x: s.x, y: 0 }, 0);
  c.isPlayer = true; c.vel = { x: s.v, y: s.slide ?? 0 }; w.cars.push(c); w.stand();
  if (s.z) c.rig.body.p[2] += s.z;
  let ground = 0, steps = 0, out = 0, slow = Infinity, over = false, jolt = 0, was = c.rig.body.v[2], mid = 0;
  for (let i = 0; i < secs * 60 && !out; i++) {
    w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle }]])); w.events = [];
    if (!Number.isFinite(c.pos.x + c.z)) throw new Error('not a number');
    if (c.pos.x > 10 && c.pos.x < 30) { ground += c.rig.gear.load.reduce((q, l) => q + l, 0) / (c.mass * 9.81); steps++; mid = c.speed; }
    slow = Math.min(slow, c.speed); jolt = Math.max(jolt, Math.abs(c.rig.body.v[2] - was)); was = c.rig.body.v[2];
    if (c.rig.upright < 0.5) over = true;
    if (c.pos.x > TO + 4) out = i / 60;
  }
  return { ground: ground / (steps || 1), out, v: c.speed, slow, over, jolt, x: c.pos.x };
}
for (const m of [...RACING_TANKS, ...TANKS, MONSTER_TRUCK, TROPHY_TRUCK, DRIVEN_COACH, ...CAR_MODELS]) if (m.name.toLowerCase().includes(only)) for (const of of ['water', 'mud'] as const) {
  const through = [30, 50, 70, 90, 110].map((k) => { const r = run(of, m, { x: -8, v: k / KMH }, 25); return `${k}: ${r.out ? n(r.v * KMH) : `STUCK at ${n(r.x)} m`}${r.over ? ' OVER' : ''} (${n(r.ground * 100)}%)`; });
  const start = run(of, m, { x: 20, v: 0 }, 25), drop = run(of, m, { x: 12, v: 20, z: 3 }, 15), side = [[15, 6], [15, 12], [24, 12], [24, 16]].map(([v, slide]) => run(of, m, { x: 6, v, slide }, 12));
  console.log(`${m.name.padEnd(10)} ${of.padEnd(5)} in at km/h: out at (on the ground) ${through.join('  ')}`);
  console.log(`${''.padEnd(16)} from a stop ${start.out ? n(start.out, 1) + ' s' : 'STUCK'}; dropped in from 3 m ${drop.over ? 'OVER' : 'ok'}, jolt ${n(drop.jolt, 1)} m/s; sideways ${side.map((r) => (r.over ? 'OVER' : 'ok')).join(', ')}`);
}
