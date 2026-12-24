import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { Choice, Crowd, GAMES, eventFor } from '../src/game/events/arcade';
import { ALL_PLACES } from '../src/game/events/places';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * Whole races and derbies in any vehicle at any place, everybody driven by the computer: do they get round, or get at each other?
 * node checks/go.mjs field [race or derby] [place, or all] [part of a vehicle's name, or all] [same, kind, cars or any] [how many] [tow]
 */
const [, , what = 'race', where = 'all', who = 'all', crowd = 'same', many = '1', tow] = process.argv, game = GAMES.find((g) => g.id === what)!;
for (const at of ALL_PLACES) for (const model of EVERYTHING) {
  if ((where !== 'all' && at.id !== where) || (who !== 'all' && !model.name.includes(who)) || game.needs?.(at)) continue;
  for (let seed = 1; seed <= +many; seed++) {
    const def = eventFor({ model, at, game, crowd: crowd as Crowd, towing: !!tow } satisfies Choice), pers = rollPersonality(new Rng(seed), { skill: 0.7 });
    const { w, controllers } = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.aiFor?.(model) ?? def.ai) },
      { seed, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
    // a race is judged on its first lap or two
    if (w.raceLaps) w.raceLaps = at.chase ? 1 : 2;
    const back = w.putBack.bind(w); let fetched = 0, over = 0, hits = 0; w.putBack = (c, onward) => { fetched++; back(c, onward); };
    const idle = new Map<number, number>(), was = new Set<number>(); const why: string[] = []; let still = 0, wrong = 0;
    while (!w.finished && w.time < (w.raceLaps ? 420 : 300)) {
      w.step(1 / 60, new Map(controllers.map((c) => [c.carId, c.update(w, 1 / 60)])));
      for (const e of w.events.splice(0)) { if (e.t === 'impact' && e.b >= 0) hits++; if (e.t === 'wreck') { why.push(`${e.why ?? 'smashed'} ${w.time.toFixed(0)} s`); if (e.why) wrong++; } }
      for (const c of w.racers) {
        if (c.rig.over && !was.has(c.id)) over++;
        if (c.rig.over) was.add(c.id); else was.delete(c.id);
        if (!c.wrecked && !c.finished && w.countdown <= 0) { const t = c.speed > 1 ? 0 : (idle.get(c.id) ?? 0) + 1 / 60; idle.set(c.id, t); still = Math.max(still, t); }
      }
    }
    const n = w.racers.length, out = w.racers.filter((c) => c.wrecked).length, bests = w.racers.map((c) => c.bestLap).filter(Boolean).sort((a, b) => a - b);
    console.log(`${at.id.padEnd(12)}${model.name.padEnd(11)}` + (w.raceLaps ? `${w.finishOrder.length}/${n} home, laps ${bests.length ? `${bests[0].toFixed(0)} to ${bests[bests.length - 1].toFixed(0)}` : 'none'} s, ` : `${w.alive.length}/${n} left after ${w.time.toFixed(0)} s, ${wrong} of them ruled out, `)
      + `${out} wrecked, ${over} over, ${fetched} fetched, ${hits} knocks, longest standstill ${still.toFixed(0)} s${why.length && w.raceLaps ? `, out: ${why.join(', ')}` : ''}`);
  }
}
