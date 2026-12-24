import { Car } from '../src/sim/car';
import { RACING_TANKS, TANKS } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * How each tank drives, side by side, so that no two feel the same: how quick it is, how hard it stops, how fast it turns on the
 * spot, and what full steer with the power on does at three speeds. node checks/go.mjs turns [part of a name]
 */
const only = (process.argv[2] ?? '').toLowerCase(), KMH = 3.6;
function drive(m: (typeof TANKS)[number], v: number, secs: number, keys: (t: number, c: Car) => Partial<typeof NO_INPUT>, each: (t: number, c: Car) => boolean | void) {
  const w = new World(openGround(), 'sandbox', 5), c = new Car(m, 'x', '#fff', 1, { x: 0, y: 0 }, 0);
  c.vel = { x: v, y: 0 }; w.cars.push(c); w.stand();
  for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys(i / 60, c) }]])); w.events.length = 0; if (each(i / 60, c)) break; }
  return c;
}
const pad = (s: string | number, n = 6) => String(s).padStart(n);
console.log(`${' '.repeat(10)}to 50  to 80    top  stop from 50  on the spot  | full steer, power on, from 30, 60 and 90 km/h: turning deg/s, sliding deg, km/h after 3 s, and time for a half turn`);
for (const m of [...TANKS, ...RACING_TANKS]) if (m.name.toLowerCase().includes(only)) {
  const to: Record<number, string> = { 50: '-', 80: '-' };
  const top = drive(m, 0, 40, () => ({ throttle: 1 }), (t, c) => { for (const k of [50, 80]) if (to[k] === '-' && c.speed * KMH > k) to[k] = t.toFixed(1); }).speed * KMH;
  const stop = drive(m, 50 / KMH, 12, () => ({ brake: 1 }), (_, c) => c.speed < 0.5).pos.x;
  let spun = 0; drive(m, 0, 3, () => ({ steer: 1 }), (t, c) => { if (t > 1.5) spun = Math.max(spun, Math.abs(c.angVel) * 57.3); });
  const bends = [30, 60, 90].filter((v) => v < top + 5).map((v) => {
    let rate = 0, slide = 0, n = 0, half = '-', turned = 0, over = false;
    const c = drive(m, v / KMH, 8, () => ({ throttle: 1, steer: 1 }), (t, q) => { turned += q.angVel / 60; if (half === '-' && Math.abs(turned) > Math.PI) half = t.toFixed(1); over ||= q.rig.tipped; if (t > 1 && t < 3) { rate += Math.abs(q.angVel) * 57.3; const f = q.forward; slide += Math.abs(Math.atan2(q.vel.x * f.y - q.vel.y * f.x, q.vel.x * f.x + q.vel.y * f.y)) * 57.3; n++; } return t > 3 && half !== '-'; });
    return `${pad((rate / n).toFixed(0), 4)} ${pad((slide / n).toFixed(0), 3)} ${pad((c.speed * KMH).toFixed(0), 3)} ${pad(half, 4)}${over ? ' OVER' : ''}`;
  });
  console.log(`${m.name.padEnd(8)}${pad(to[50], 8)}${pad(to[80])}${pad(top.toFixed(0), 7)}${pad(stop.toFixed(0) + ' m', 14)}${pad(spun.toFixed(0) + ' deg/s', 13)}  | ${bends.join('  | ')}`);
}
