import { Car } from '../src/sim/car';
import { MONSTER_TRUCK, RACING_TANK, TROPHY_TRUCK } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { trough } from './wade';

/**
 * Skipping over water and mud: driven in level and dropped in from 2 m, foot down. The share of the time each wheel is clear of
 * it, how far the body bobs, how fast the springs are working, how it pitches, and what it comes out doing. Then how much of
 * its weight floats when it stands still. node checks/go.mjs skip
 */
for (const m of [MONSTER_TRUCK, TROPHY_TRUCK, RACING_TANK]) for (const of of ['water', 'mud'] as const) {
  const start = (x: number, v: number, z = 0) => { const w = new World(trough(of), 'sandbox', 5), c = new Car(m, 'You', '#fff', 1, { x, y: 0 }, 0); c.isPlayer = true; c.vel = { x: v / 3.6, y: 0 }; w.cars.push(c); w.stand(); c.rig.body.p[2] += z; return { w, c, gear: c.rig.gear }; };
  let line = '';
  for (const z of [0, 2]) for (const v of [70, 90]) {
    const { w, c, gear } = start(z ? 2 : -8, v, z), n = gear.comp.length;
    let clear = 0, steps = 0, hi = 0, lo = Infinity, moved = 0, nose = 0, tail = 0, was = 0;
    for (let i = 0; i < 240 && c.pos.x < 34; i++) {
      w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: 1 }]])); w.events = [];
      const up = gear.comp[n / 2], z = c.rig.body.p[2], pitch = Math.asin(c.rig.body.F[2]) * 57.3;
      if (c.pos.x > 6) { steps++; clear += gear.buoy.filter((b) => !b).length / n; hi = Math.max(hi, z); lo = Math.min(lo, z); moved += Math.abs(up - was); nose = Math.min(nose, pitch); tail = Math.max(tail, pitch); }
      was = up;
    }
    line += ` | ${z ? 'drop' : 'in'} ${v}: clear ${((clear / steps) * 100).toFixed(0)}% bob ${((hi - lo) * 100).toFixed(0)} cm, springs ${((moved / steps) * 6000).toFixed(0)} cm/s, pitch ${nose.toFixed(0)} to ${tail.toFixed(0)}, out ${(c.speed * 3.6).toFixed(0)}`;
  }
  const { w, c } = start(20, 0);
  for (let i = 0; i < 300; i++) { w.step(1 / 60, new Map([[c.id, NO_INPUT]])); w.events = []; }
  console.log(`${m.name.padEnd(10)} ${of.padEnd(5)}${line} | still: ${((c.rig.soak?.borne ?? 0) * 100).toFixed(0)}% afloat`);
}
