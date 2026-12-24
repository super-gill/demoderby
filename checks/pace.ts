import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { Crowd, RACE, eventFor } from '../src/game/events/arcade';
import { ALL_PLACES } from '../src/game/events/places';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * How long the physics of a race takes to work out, against the 16.7 ms there is for it at 60 frames a second, every 15 s of the race.
 * The fingerprint at the end is everything's exact place and every rut: a change that is only meant to be quicker leaves it alone.
 * node checks/go.mjs pace [place] [part of a vehicle's name] [same, kind, cars or any] [seconds]
 */
const [, , where = 'figure8', who = 'Beryl', crowd = 'kind', secs = '45'] = process.argv;
const at = ALL_PLACES.find((p) => p.id === where)!, model = EVERYTHING.find((m) => m.name.includes(who))!;
const def = eventFor({ model, at, game: RACE, crowd: crowd as Crowd, towing: false }), pers = rollPersonality(new Rng(1), { skill: 0.7 });
const { w, controllers } = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.aiFor?.(model) ?? def.ai) },
  { seed: 1, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
console.log(`${at.id}, ${w.cars.length} of ${[...new Set(w.cars.map((c) => c.model.name))].join(', ')}`);
let think = 0, steps: number[] = [];
for (let n = 1; n <= +secs * 60; n++) {
  const a = performance.now(), inputs = new Map(controllers.map((c) => [c.carId, c.update(w, 1 / 60)])), b = performance.now();
  w.step(1 / 60, inputs); w.events = [];
  think += b - a; steps.push(performance.now() - b);
  if (n % 900) continue;
  steps.sort((p, q) => p - q);
  console.log(`  ${String(n / 60).padStart(4)} s: physics ${(steps.reduce((p, q) => p + q) / 900).toFixed(2)} ms a step, 1 in 100 over ${steps[890].toFixed(2)}, worst ${steps[899].toFixed(1)}, drivers ${(think / 900).toFixed(2)}`);
  think = 0; steps = [];
}
// the same to the last bit, everywhere and in every rut, or something about how it all drives has changed
let print = 2166136261;
const mix = (a: Float32Array | Float64Array) => { for (const x of new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4)) print = Math.imul(print ^ x, 16777619); };
for (const c of w.cars) { const b = c.rig.body; mix(new Float64Array([...b.p, ...b.v, ...b.w, ...b.F, ...b.Y, ...c.rig.gear.comp, ...c.rig.gear.tread, ...c.rig.gear.load])); }
if (w.arena.terrain) mix(w.arena.terrain.h);
console.log(`  fingerprint ${(print >>> 0).toString(16)}`);
