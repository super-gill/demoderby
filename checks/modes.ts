import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { MENU, suits } from '../src/game/events';
import type { Run } from '../src/game/events/event';
import { lastStandingResults } from '../src/game/events/results';
import { startEvent } from '../src/game/events/start';
import { EVERYTHING } from '../src/sim/garage';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';

/** Every event in the menu, in every vehicle it lets you pick: does it start, run, say something and give results? node checks/go.mjs modes [event or all] [part of a vehicle's name] */
const only = process.argv[2] === 'all' ? '' : process.argv[2], who = process.argv[3] ?? '', secs = 6, ids = new Set<string>();
let bad = 0;
for (const def of MENU.flatMap((g) => g.events)) {
  if (only && def.id !== only) continue;
  const wrong: string[] = [];
  if (ids.has(def.id)) wrong.push('another event has the same id');
  ids.add(def.id);
  const picks = EVERYTHING.filter((m) => suits(def, m) && m.name.includes(who));
  if (!picks.length) continue;
  for (const model of picks) {
    const said: string[] = [], kept = new Map<string, string>(), pers = rollPersonality(new Rng(3), {});
    try {
      def.fresh?.();
      const run: Run = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.ai) },
        { seed: 7, show: { secs: 120, size: 1 }, store: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } }, say: { push: (t) => said.push(t), flash: (t) => said.push(t) } });
      def.intro?.(run);
      const { w, me } = run;
      if (me.model !== model || w.cars.filter((c) => c.isPlayer).length !== 1) wrong.push(`${model.name}: the player is not on the grid`);
      for (let a = 0; a < w.cars.length; a++) for (let b = 0; b < a; b++) if (Math.hypot(w.cars[a].pos.x - w.cars[b].pos.x, w.cars[a].pos.y - w.cars[b].pos.y) < 1.5) wrong.push(`${model.name}: ${w.cars[a].name} starts inside ${w.cars[b].name}`);
      for (let i = 0; i < secs * 60 && !w.finished; i++) {
        w.step(1 / 60, new Map(run.controllers.map((c) => [c.carId, c.update(w, 1 / 60)])));
        for (const e of w.events.splice(0)) def.news?.(e, run);
        def.tick?.(run);
      }
      if (w.cars.some((c) => !Number.isFinite(c.pos.x + c.pos.y + c.z))) wrong.push(`${model.name}: something has gone nowhere`);
      const hint = typeof def.hint === 'string' ? def.hint : def.hint(me);
      if (!hint) wrong.push('no hint');
      // events with rules of their own only have results once those say it is over
      if (!w.event || w.event.done) { const r = (def.results ?? lastStandingResults)(run); if (r !== 'again' && !(r.title && r.table)) wrong.push(`${model.name}: empty results`); }
    } catch (e) { wrong.push(`${model.name}: ${e}`); }
  }
  console.log(`${wrong.length ? 'BAD ' : 'ok  '} ${def.label}, ${picks.length} vehicle${picks.length > 1 ? 's' : ''}${wrong.length ? '\n  ' + wrong.join('\n  ') : ''}`);
  bad += wrong.length;
}
process.exitCode = bad ? 1 : 0;
