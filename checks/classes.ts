import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { SUITS, Wants } from '../src/game/career/leagues';
import { ALL_PLACES } from '../src/game/events/places';
import { GAMES, eventFor } from '../src/game/events/arcade';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';

/**
 * How close the vehicles of one class are: each does two laps on its own, with the same few drivers, at every place its league goes to.
 * Shown as seconds a lap against the class average. Nothing should be quickest everywhere, or slowest.
 *   node checks/go.mjs classes [banger, buggy or truggy] [place, or all]
 */
const [, , wants = 'buggy', where = 'all'] = process.argv, { models } = SUITS[wants as Wants], game = GAMES.find((g) => g.id === 'race')!;
const at = ALL_PLACES.filter((p) => p.laps && !['rattlesnake', 'proving', 'figure8', 'cloverleaf'].includes(p.id) && (where === 'all' || p.id === where));
console.log(['', ...models.map((m) => m.name)].map((s, i) => s.padEnd(i ? 11 : 13)).join(''));
const sum = models.map(() => 0);
for (const place of at) {
  const laps = models.map((model) => {
    let total = 0;
    for (const skill of [0.55, 0.75, 0.92]) {
      const def = eventFor({ model, at: place, game, crowd: 'same', towing: false }), pers = rollPersonality(new Rng(3), { skill });
      const { w, me, controllers } = startEvent({ ...def, rivals: { count: 0 } }, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.aiFor?.(model) ?? def.ai) },
        { seed: 1, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
      w.raceLaps = 3;
      while (!me.finished && !me.wrecked && w.time < 300) { w.step(1 / 60, new Map(controllers.map((c) => [c.carId, c.update(w, 1 / 60)]))); w.events.length = 0; }
      total += me.bestLap ?? NaN;
    }
    return total / 3;
  });
  const mean = laps.reduce((a, b) => a + b) / laps.length;
  laps.forEach((l, i) => { sum[i] += (l / mean - 1) * 100; });
  console.log([place.id.padEnd(13), ...laps.map((l) => `${l.toFixed(1)} ${l > mean ? '+' : ''}${((l / mean - 1) * 100).toFixed(0)}%`.padEnd(11))].join(''));
}
console.log(['overall'.padEnd(13), ...sum.map((s) => `${s > 0 ? '+' : ''}${(s / at.length).toFixed(1)}%`.padEnd(11))].join(''));
