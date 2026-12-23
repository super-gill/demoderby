import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { Figure8Profile, RaceProfile } from '../src/game/ai/race';
import { Arena, figureEight, oval, rallycross, testCircuit } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS } from '../src/sim/data';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/** Whole races between rivals: node checks/go.mjs race [track] [races] [soft: 1 for ground that ruts] */
const only = process.argv[2] ?? 'all', races = +(process.argv[3] ?? 3), soft = +(process.argv[4] ?? 0);
const TRACKS: Record<string, [(soft: number) => Arena, number]> = { oval: [oval, 6], figure8: [figureEight, 5], circuit: [testCircuit, 6], rallycross: [rallycross, 4] };
for (const [name, [make, laps]] of Object.entries(TRACKS)) {
  if (only !== 'all' && only !== name) continue;
  const t = { win: 0, best: 0, done: 0, wrecked: 0, hits: 0, over: 0, out: 0, longest: 0, chassis: 0, ms: 0, frames: 0, laps: [] as number[][], fetched: 0 };
  for (let seed = 1; seed <= races; seed++) {
    const arena = make(soft), w = new World(arena, 'track', seed), rng = new Rng(seed * 31), ai: AIDriver[] = [];
    w.raceLaps = laps;
    for (let i = 0; i < 8; i++) {
      const s = arena.spawns[i], c = new Car(rng.pick(CAR_MODELS), 'D' + i, '#fff', i, s.p, s.angle);
      w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, rollPersonality(rng, {}), arena.crossings?.length ? Figure8Profile : RaceProfile));
    }
    w.stand();
    const was = new Set<number>(), stuck = new Map<number, number>();
    while (!w.finished && w.time < 400) {
      const keys = new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)])), at = performance.now();
      w.step(1 / 60, keys); t.ms += performance.now() - at; t.frames++;
      for (const e of w.events.splice(0)) { if (e.t === 'impact') t.hits++; if (e.t === 'lap') (t.laps[w.car(e.car)!.laps - 1] ??= []).push(e.time); }
      for (const c of w.cars) {
        if (c.rig.over && !was.has(c.id)) { was.add(c.id); t.over++; } else if (!c.rig.over) was.delete(c.id);
        if (!arena.inside(c.pos, 0)) t.out += 1 / 60;
        // going nowhere, whatever the reason
        const s = c.wrecked || c.finished || w.countdown > 0 || c.speed > 1.5 ? 0 : (stuck.get(c.id) ?? 0) + 1 / 60;
        stuck.set(c.id, s); t.longest = Math.max(t.longest, s);
      }
    }
    t.fetched += w.cars.reduce((s, c) => s + c.rig.fetched, 0); t.win += w.flagAt; t.done += w.finishOrder.length; t.wrecked += w.cars.filter((c) => c.wrecked).length;
    t.best += Math.min(...w.cars.filter((c) => c.bestLap).map((c) => c.bestLap));
    t.chassis += w.cars.reduce((s, c) => s + Math.max(0, c.damage.chassis), 0) / 8;
  }
  const n = races;
  console.log(`${name.padEnd(11)}: won in ${(t.win / n).toFixed(0)} s, best lap ${(t.best / n).toFixed(1)}, ${(t.done / n).toFixed(1)} of 8 finished, ${(t.wrecked / n).toFixed(1)} wrecked, ${(t.hits / n).toFixed(0)} knocks, ${(t.over / n).toFixed(1)} rolled, off the track ${(t.out / n).toFixed(1)} s, longest standstill ${t.longest.toFixed(0)} s, ${(t.fetched / n).toFixed(1)} fetched, usual lap ${t.laps.map((q) => q.sort((a, b) => a - b)[q.length >> 1].toFixed(1)).join(' ')}, chassis ${((t.chassis / n) * 100).toFixed(0)}, ${(t.ms / t.frames).toFixed(2)} ms a frame`);
}
