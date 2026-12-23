import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { Figure8Profile, RaceProfile } from '../src/game/ai/race';
import { figureEight, oval, rallycross, testCircuit } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS } from '../src/sim/data';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * What wears cars out in whole races between rivals: how much of each one's frame and engine went to other cars, to walls,
 * to the ground and to heat or fire, and what finished off every wreck. Dirt that ruts may not cost what hard dirt does not.
 * node checks/go.mjs wrecks [figure8|oval|circuit|rallycross] [races] [soft: 1 for ground that ruts] [first seed]
 */
const track = process.argv[2] ?? 'figure8', races = +(process.argv[3] ?? 4), soft = +(process.argv[4] ?? 1), first = +(process.argv[5] ?? 1);
const make = { figure8: figureEight, oval, circuit: testCircuit, rallycross }[track]!, LAPS: Record<string, number> = { figure8: 5, oval: 6, circuit: 6, rallycross: 4 };
type Cause = 'cars' | 'walls' | 'ground' | 'heat or fire';
const CAUSES: Cause[] = ['cars', 'walls', 'ground', 'heat or fire'];
const all = new Map<string, { runs: number; wrecks: number; lost: Record<Cause, number> }>();
for (let seed = first; seed < first + races; seed++) {
  const arena = make(soft), w = new World(arena, 'track', seed), rng = new Rng(seed * 31), ai: AIDriver[] = [];
  w.raceLaps = LAPS[track];
  // one of each, in a different order every time
  const grid = [...CAR_MODELS, CAR_MODELS[seed % CAR_MODELS.length]].sort(() => rng.next() - 0.5).slice(0, 8);
  grid.forEach((m, i) => { const s = arena.spawns[i], c = new Car(m, m.name, '#fff', i, s.p, s.angle); w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, rollPersonality(rng, {}), arena.crossings?.length ? Figure8Profile : RaceProfile)); });
  const lost = new Map(w.cars.map((c) => [c, { cars: 0, walls: 0, ground: 0, 'heat or fire': 0 } as Record<Cause, number>])), log = new Map(w.cars.map((c) => [c, [] as string[]]));
  const left = (c: Car) => Math.max(0, c.damage.chassis) + Math.max(0, c.damage.engine);
  const note = (c: Car, cause: Cause, by: number, how: string) => { if (by <= 0) return; lost.get(c)![cause] += by; if (by > 0.01) log.get(c)!.push(`${w.time.toFixed(1)} s ${cause} ${(by * 100).toFixed(0)}% ${how}`); };
  // watch everything that does damage
  const spy = w as unknown as Record<string, (...a: any[]) => unknown>;
  const hurt = spy.damageCar.bind(w), knock = spy.knocked.bind(w);
  let falling = false;
  spy.damageCar = (c: Car, p, n, v: number, ...rest: any[]) => { const was = left(c), out = hurt(c, p, n, v, ...rest), o = rest[2] as Car | null; if (!falling) note(c, o ? 'cars' : 'walls', was - left(c), `${v.toFixed(1)} m/s${o ? ` with ${o.name}` : ''}`); return out; };
  spy.knocked = (c: Car, k: any, ...rest: any[]) => { const was = left(c); falling = true; knock(c, k, ...rest); falling = false; note(c, 'ground', was - left(c), `${k.speed.toFixed(1)} m/s ${k.wheel === undefined ? 'bodywork' : `wheel ${k.wheel}`}`); };
  w.stand();
  while (!w.finished && w.time < 400) {
    for (const c of w.cars) if (!(c.damage as any).spied) { const d = c.damage as any, up = d.update.bind(d); d.spied = true; d.update = (...a: any[]) => { const was = left(c), out = up(...a); note(c, 'heat or fire', was - left(c), ''); return out; }; }
    w.step(1 / 60, new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)])));
    for (const e of w.events.splice(0)) if (e.t === 'wreck') {
      const c = w.car(e.car)!, d = c.damage, L = lost.get(c)!;
      console.log(`race ${seed}: ${c.name} wrecked at ${w.time.toFixed(1)} s, ${d.chassis <= 0 ? 'frame' : 'engine'} gone, ${d.fire > 0 ? 'on fire, ' : ''}${d.temp.toFixed(0)} C, ${c.sinceContact.toFixed(1)} s after its last contact. Lost to ${CAUSES.map((q) => `${q} ${(L[q] * 100).toFixed(0)}%`).join(', ')}. Last: ${log.get(c)!.slice(-4).join('; ')}`);
    }
  }
  for (const c of w.cars) { const t = all.get(c.model.name) ?? { runs: 0, wrecks: 0, lost: { cars: 0, walls: 0, ground: 0, 'heat or fire': 0 } }; all.set(c.model.name, t); t.runs++; if (c.wrecked) t.wrecks++; for (const q of CAUSES) t.lost[q] += lost.get(c)![q]; }
}
for (const [name, t] of all) console.log(`${name.padEnd(9)} wrecked ${t.wrecks} of ${t.runs}, lost a race to ${CAUSES.map((q) => `${q} ${((t.lost[q] / t.runs) * 100).toFixed(0)}%`).join(', ')}`);
