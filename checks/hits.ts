import { Arena, crushYard, figureEight, testYard } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH } from '../src/sim/data';
import { landOf } from '../src/sim/land';
import { openGround } from './drives';
import type { Rig } from '../src/sim/rig';
import { WHEEL_MASS } from '../src/sim/wheels';
import { World } from '../src/sim/world';

/**
 * Badly driven, on purpose: every car into every face, edge and corner of what stands in the yard, from all round, at
 * many speeds and slews, engine off. Nothing it hits may give it energy, move it by more than it was moving, or throw it.
 *   node checks/go.mjs hits [car id] [-v]
 */
const G = 9.81, only = process.env.SPOT, ids = process.argv.slice(2).filter((a) => a[0] !== '-'), wordy = process.argv.includes('-v');
/** joules for each kg: moving, spinning, height, and what the springs and the spinning wheels hold */
function energy(r: Rig) {
  const b = r.body, m = r.car.mass, a = b.into(b.w), { axles } = r.gear.spec, c = r.gear.comp;
  let e = (b.v[0] ** 2 + b.v[1] ** 2 + b.v[2] ** 2) / 2 + G * b.p[2] + a.reduce((s, q, k) => s + (q * q) / b.invI[k], 0) / 2 / m;
  axles.forEach((x, k) => { const l = c[k * 2], q = c[k * 2 + 1]; e += (x.load * (l + q) + (x.spring * (l * l + q * q) + x.bar * (l - q) ** 2) / 2) / m; });
  for (const t of r.gear.tread) e += (WHEEL_MASS * t * t) / 2;
  return e;
}
interface Spot { name: string; make: () => Arena; x: number; y: number; /** a car parked there */ car?: boolean }
const SPOTS: Spot[] = [
  { name: 'roll ramp', make: () => testYard(true), x: 2, y: 32 }, { name: 'ramp lip', make: () => testYard(true), x: 4, y: 33 }, { name: 'ramp foot', make: () => testYard(true), x: -2, y: 31 },
  { name: 'crest', make: () => testYard(true), x: 0, y: -34 }, { name: 'box', make: () => testYard(true), x: 0, y: 0 }, { name: 'box side', make: () => testYard(true), x: 3, y: 5 }, { name: 'box corner', make: () => testYard(true), x: 8, y: 5 },
  { name: 'pillar', make: () => testYard(true), x: 30, y: 22 }, { name: 'tyres', make: () => testYard(true), x: 1, y: -26 },
  { name: 'fence', make: () => testYard(true), x: 55, y: 0 }, { name: 'fence corner', make: () => testYard(true), x: 52, y: 37 }, { name: 'crush yard ramp', make: crushYard, x: -15, y: 0 },
  { name: 'parked car', make: openGround, x: 0, y: 0, car: true }, { name: 'figure 8 middle', make: figureEight, x: 0, y: 0 },
];
let bad = 0;
const models: CarModel[] = [...CAR_MODELS, DRIVEN_COACH].filter((m) => !ids.length || ids.includes(m.id));
for (const m of models) {
  const spots: Record<string, number> = {};
  let worst = { gain: 0, jump: 0, up: 0 }, runs = 0, where = { gain: '', jump: '', up: '' };
  for (const spot of SPOTS) {
    if (only && only !== spot.name) continue;
    const arena = spot.make();
    for (let k = 0; k < 14; k++) for (const v of [3, 8, 15, 26]) for (const slew of [0, 0.5, Math.PI / 2, Math.PI]) {
      const a = ((k + 0.13) / 14) * Math.PI * 2, off = ((k * 7) % 5) * 0.5 - 1, land = landOf(arena);
      // back off along the line of attack until there is nothing under it
      let d = Math.ceil(m.length / 2 + (spot.car ? 3.2 : 2)), at = { x: 0, y: 0 };
      const clear = () => { at = { x: spot.x - Math.cos(a) * d - Math.sin(a) * off, y: spot.y - Math.sin(a) * d + Math.cos(a) * off }; return land.patch(at.x, at.y, m.length / 2 + 0.6).blocks.every((b) => b.fence !== undefined && !b.top(at.x, at.y)) && arena.inside(at, m.length / 2 + 0.6) && [0, 1, 2, 3, 4, 5, 6, 7].every((q) => land.blocks.every((b) => !b.top(at.x + Math.cos(q * 0.785) * m.length * 0.6, at.y + Math.sin(q * 0.785) * m.length * 0.6))); };
      while (d < 16 && !clear()) d++;
      if (d === 16) continue;
      const w = new World(arena, 'sandbox', 5), c = new Car(m, 'T', '#fff', 0, at, a + slew);
      w.cars.push(c); c.vel = { x: Math.cos(a) * v, y: Math.sin(a) * v }; 
      if (spot.car) w.cars.push(new Car(CAR_MODELS[1], 'T', '#fff', 1, { x: spot.x, y: spot.y }, 0.4));
      w.useRigs(); w.cars.forEach((q) => w.invincible.add(q.id));
      c.rig!.place(0);
      const r = c.rig!, b = r.body;
      const m0 = c.mass; let least = Infinity; runs++;
      for (let i = 0; i < 110; i++) {
        const p = [...b.p], v0 = [...b.v];
        w.step(1 / 60, new Map(w.cars.map((q) => [q.id, { throttle: 0, brake: 0, steer: 0, handbrake: false }])));
        const e = w.cars.reduce((t, q) => t + energy(q.rig!) * q.mass, 0) / m0, gain = e - least, note = `${spot.name}, ${v} m/s, heading ${((a * 180) / Math.PI).toFixed(0)}, slew ${((slew * 180) / Math.PI).toFixed(0)}`;
        if (gain > (spots[spot.name] ?? 0)) spots[spot.name] = gain;
        if (gain > worst.gain) { worst.gain = gain; where.gain = `${note}, at ${(i / 60).toFixed(2)} s`; }
        if (i > 1) least = Math.min(least, e);
        const jump = Math.hypot(...[0, 1, 2].map((q) => { const d = b.p[q] - p[q], lo = Math.min(v0[q], b.v[q]) / 60, hi = Math.max(v0[q], b.v[q]) / 60; return d < lo ? lo - d : d > hi ? d - hi : 0; }));
        if (jump > worst.jump) { worst.jump = jump; where.jump = note; }
        if (b.v[2] > worst.up) { worst.up = b.v[2]; where.up = note; }
      }
    }
  }
  const ok = worst.gain < 3 && worst.jump < 0.12; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${m.name}: ${runs} hits. Most energy gained ${worst.gain.toFixed(2)} J/kg, most moved out of nowhere ${(worst.jump * 100).toFixed(1)} cm, fastest upwards ${worst.up.toFixed(1)} m/s`);
  if (wordy || !ok) console.log(`       energy: ${where.gain}\n       moved: ${where.jump}\n       up: ${where.up}\n       ${Object.entries(spots).map(([k, q]) => `${k} ${q.toFixed(1)}`).join(', ')}`);
}
process.exitCode = bad ? 1 : 0;
