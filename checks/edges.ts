import { Arena, crushYard, testYard } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH } from '../src/sim/data';
import { Block, landOf } from '../src/sim/land';
import type { Rig } from '../src/sim/rig';
import { TYRE_OUT } from '../src/sim/wheels';
import { World } from '../src/sim/world';

/**
 * Half on and half off: every car up a ramp or along a wall with some of it over the edge. It has to rest and scrape on
 * that edge and tip over it: no kick sideways, and nothing solid showing through the bodywork.
 *   node checks/go.mjs edges [car id] [-v]
 */
const ids = process.argv.slice(2).filter((a) => a[0] !== '-'), wordy = process.argv.includes('-v');

/** how far the solid thing reaches into the bodywork, by the shortest way out of the car: what a player would see clipping */
function sunk(r: Rig, near: Block[]) {
  const b = r.body, [hull] = r.boxes;
  let worst = 0, tyre = 0;
  for (const q of near) {
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 6; j++) for (let k = 0; k <= 3; k++) {
      const l = [hull.lo[0] + ((hull.hi[0] - hull.lo[0]) * i) / 12, hull.lo[1] + ((hull.hi[1] - hull.lo[1]) * j) / 6, hull.lo[2] + ((hull.hi[2] - hull.lo[2]) * k) / 3];
      const o = b.out(l[0], l[1], l[2]), p = [b.p[0] + o[0], b.p[1] + o[1], b.p[2] + o[2]], h = q.top(p[0], p[1]);
      if (p[2] >= h) continue;
      // out of the car through its skin, or out of the block through its own
      const skin = Math.min(l[0] - hull.lo[0], hull.hi[0] - l[0], l[1] - hull.lo[1], hull.hi[1] - l[1], l[2] - hull.lo[2], hull.hi[2] - l[2]);
      const face = Math.min(h - p[2], ...q.out(p[0], p[1], p[2]).map((e) => e.d));
      worst = Math.max(worst, skin + face);
    }
    // and into the tyres that are drawn
    const { gear } = r;
    if (b.Z[2] > 0.6) gear.spec.axles.forEach((ax, k) => [-1, 1].forEach((w) => {
      const c = gear.comp[k * 2 + (w > 0 ? 1 : 0)];
      for (const y of [-0.13, 0, 0.13]) for (let a = 0; a < 8; a++) for (const f of [0.6, 1]) {
        const x = ax.radius * f * Math.cos(a * 0.785), z = ax.radius * f * Math.sin(a * 0.785), o = b.out(ax.x + x, w * (ax.y + TYRE_OUT) + y, ax.radius - r.car.handling.cgHeight + c + z), p = [b.p[0] + o[0], b.p[1] + o[1], b.p[2] + o[2]], h = q.top(p[0], p[1]);
        if (p[2] < h) tyre = Math.max(tyre, Math.min(h - p[2], ...q.out(p[0], p[1], p[2]).map((e) => e.d)));
      }
    }));
  }
  return [worst, tyre];
}
interface Line { name: string; make: () => Arena; x: number; y: number; dir: number; half: number; up?: number; secs: number }
const LINES: Line[] = [
  { name: 'roll ramp', make: () => testYard(true), x: -3.5, y: 32, dir: 0, half: 1.1, secs: 1.6 },
  { name: 'crush yard ramp', make: crushYard, x: -23.5, y: 0, dir: 0, half: 3.5, secs: 1.6 },
  // already up on it, one side hanging over
  { name: 'along the box', make: () => testYard(true), x: -5, y: 0, dir: 0, half: 5, up: 0.9, secs: 1.2 },
  { name: 'along the fence', make: () => testYard(true), x: -30, y: -40, dir: 0, half: 0, up: 1.1, secs: 1.6 },
];
let bad = 0;
const models: CarModel[] = [...CAR_MODELS, DRIVEN_COACH].filter((m) => !ids.length || ids.includes(m.id));
for (const m of models) {
  const worst = { kick: 0, slid: 0, sunk: 0 }, where = { kick: '', slid: '', sunk: '' }, by: Record<string, [number, number, number]> = {};
  let runs = 0, rolled = 0;
  for (const line of LINES) {
    const arena = line.make(), land = landOf(arena);
    for (const side of [-1, 1]) for (const share of [-0.8, -0.45, -0.1, 0.25, 0.6]) for (const v of [5, 9, 14, 20]) for (const a of [-0.12, 0, 0.12]) {
      if (line.half === 0 && side < 0) continue;
      const off = side * (line.half + (share * m.width) / 2), back = line.up ? 0 : m.length / 2 + 1.5;
      const at = { x: line.x - back, y: line.y + off - (line.up ? 0 : Math.tan(a) * back) };
      const w = new World(arena, 'sandbox', 5), c = new Car(m, 'T', '#fff', 0, at, line.dir + a);
      w.cars.push(c); c.vel = { x: Math.cos(a) * v, y: Math.sin(a) * v }; w.useRigs(); w.invincible.add(0);
      const r = c.rig!, b = r.body; r.place(line.up ?? 0); if (line.up) b.p[2] += 0.03;
      const note = `${line.name}, ${off.toFixed(2)} m off the middle, ${v} m/s, ${((a * 180) / Math.PI).toFixed(0)} degrees`;
      runs++; let most = 0, slid = 0;
      for (let i = 0; i < line.secs * 60; i++) {
        const v0 = [...b.v], p0 = [...b.p];
        w.step(1 / 60, new Map([[0, { throttle: 0.4, brake: 0, steer: 0, handbrake: false }]]));
        most = Math.max(most, Math.abs(c.roll));
        const hit = Math.hypot(b.v[0], b.v[1]) < Math.hypot(v0[0], v0[1]) - 1.5 || b.v[2] > v0[2] + 1.5;
        // sideways, across the way it was going, beyond what it takes to stop it sliding any further into the side of the thing. Tyres alone can manage about 0.15 m/s in a frame
        const s = Math.hypot(v0[0], v0[1]) || 1, kick = hit ? 0 : Math.max(0, Math.abs((b.v[0] - v0[0]) * -v0[1] + (b.v[1] - v0[1]) * v0[0]) / s - Math.abs(Math.sin(a) * v));
        const [body, tyre] = sunk(r, r.near.blocks), deep = Math.max(body, tyre), e = (by[line.name] ??= [0, 0, 0]);
        // moved sideways without having the speed for it
        slid += ((b.p[1] - p0[1]) - (b.v[1] + v0[1]) / 120);
        e[2] = Math.max(e[2], Math.abs(slid));
        if (Math.abs(slid) > worst.slid) { worst.slid = Math.abs(slid); where.slid = `${note}, at ${(i / 60).toFixed(2)} s`; }
        e[0] = Math.max(e[0], kick); e[1] = Math.max(e[1], deep);
        if (kick > worst.kick) { worst.kick = kick; where.kick = `${note}, at ${(i / 60).toFixed(2)} s`; }
        if (deep > worst.sunk) { worst.sunk = deep; where.sunk = `${note}, at ${(i / 60).toFixed(2)} s, ${tyre > body ? 'tyre' : 'body'}`; }
      }
      if (most > 1.2) rolled++;
    }
  }
  const ok = worst.kick < 1.5 && worst.slid < 0.3 && worst.sunk < 0.18; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${m.name}: ${runs} runs, ${rolled} rolled. Hardest kick sideways ${worst.kick.toFixed(2)} m/s in a frame, slid ${(worst.slid * 100).toFixed(0)} cm with no speed to show for it, deepest anything showed through ${(worst.sunk * 100).toFixed(0)} cm`);
  if (wordy || !ok) console.log(`       kick: ${where.kick}\n       slid: ${where.slid}\n       sunk: ${where.sunk}\n       ${Object.entries(by).map(([k, [x, y, z]]) => `${k} ${x.toFixed(2)} ${(z * 100).toFixed(0)} ${(y * 100).toFixed(0)}`).join(', ')}`);
}
process.exitCode = bad ? 1 : 0;
