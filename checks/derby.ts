import { AIDriver } from '../src/game/ai/driver';
import { DerbyProfile } from '../src/game/ai/derby';
import { rollPersonality } from '../src/game/ai/personality';
import { bowl } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS } from '../src/sim/data';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/** Whole rounds in The Pit driven by the rivals: node checks/go.mjs derby [rounds] [soft: 1 for ground that ruts] */
const rounds = +(process.argv[2] ?? 6), soft = +(process.argv[3] ?? 0);
const t = { secs: 0, hits: 0, big: 0, over: 0, left: 0, first: 0, speed: 0, wheels: 0, dull: 0, chassis: 0, ms: 0, frames: 0 };
for (let seed = 1; seed <= rounds; seed++) {
  const arena = bowl(soft), w = new World(arena, 'lcs', seed), rng = new Rng(seed * 31), ai: AIDriver[] = [];
  for (let i = 0; i < 8; i++) {
    const s = arena.spawns[i], c = new Car(rng.pick(CAR_MODELS), 'D' + i, '#fff', i, s.p, s.angle);
    w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, rollPersonality(rng, {}), DerbyProfile));
  }
  w.stand();
  const was = new Set<number>(); let out = 0;
  while (!w.finished && w.time < 300) {
    const keys = new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)])), at = performance.now();
    w.step(1 / 60, keys); t.ms += performance.now() - at; t.frames++;
    for (const e of w.events.splice(0)) {
      if (e.t === 'impact' && e.b >= 0) { t.hits++; if (e.s > 9) t.big++; }
      if (e.t === 'wreck' && e.why === 'nohit') t.dull++;
      if (e.t === 'wheeloff') t.wheels++;
      if (e.t === 'wreck' && !out++) t.first += w.time;
    }
    for (const c of w.cars) {
      if (c.rig.over && !was.has(c.id)) { was.add(c.id); t.over++; } else if (!c.rig.over) was.delete(c.id);
      t.speed += c.wrecked ? 0 : c.speed / Math.max(1, w.alive.length);
    }
  }
  t.secs += w.time; t.left += w.alive.length; t.chassis += w.alive.reduce((s, c) => s + c.damage.chassis, 0) / Math.max(1, w.alive.length);
}
const n = rounds;
console.log(`per round: ${(t.secs / n).toFixed(0)} s, first out ${(t.first / n).toFixed(0)} s, ${(t.hits / n).toFixed(0)} hits, ${(t.big / n).toFixed(0)} big, ${(t.over / n).toFixed(1)} rolled, ${(t.dull / n).toFixed(1)} out for no contact, ${(t.wheels / n).toFixed(1)} wheels lost, average speed ${(t.speed / t.frames).toFixed(1)}, ${(t.left / n).toFixed(1)} left with chassis ${((t.chassis / n) * 100).toFixed(0)}, ${(t.ms / t.frames).toFixed(2)} ms a frame`);
