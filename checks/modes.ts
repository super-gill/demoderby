import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { GAMES, SETUPS, eventFor, fill, usualCrowd } from '../src/game/events/arcade';
import type { Run } from '../src/game/events/event';
import { ALL_PLACES } from '../src/game/events/places';
import { lastStandingResults } from '../src/game/events/results';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * Everything the menu can come to: every vehicle, at every place, doing everything that can be done there, with and
 * without caravans. Does it start, with everybody on the ground and clear of each other, run, say something and give results?
 * node checks/go.mjs modes [place, or all] [part of a vehicle's name, or all] [game, or all] [seconds of each]
 */
const [, , where = 'all', who = 'all', what = 'all', secs = '2'] = process.argv;
let bad = 0, tried = 0;
for (const at of ALL_PLACES) for (const model of EVERYTHING) for (const game of GAMES) for (const towing of game.tows ? [false, true] : [false]) {
  if ((where !== 'all' && at.id !== where) || (who !== 'all' && !model.name.includes(who)) || (what !== 'all' && game.id !== what) || game.needs?.(at)) continue;
  const wrong: string[] = [], said: string[] = [], kept = new Map<string, string>(), pers = rollPersonality(new Rng(3), {});
  tried++;
  try {
    const def = eventFor({ model, at, game, crowd: usualCrowd(model), towing });
    def.fresh?.();
    const run: Run = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.aiFor?.(model) ?? def.ai) },
      { seed: 7, show: { secs: 120, size: 1 }, store: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); } }, say: { push: (t) => said.push(t), flash: (t) => said.push(t) } });
    def.intro?.(run);
    const { w, me } = run;
    if (me.model !== model || w.cars.filter((c) => c.isPlayer).length !== 1) wrong.push('the player is not there');
    if (def.rivals?.count && w.racers.length !== def.rivals.count + 1) wrong.push(`only ${w.racers.length} turned up`);
    if (towing && w.racers.some((c) => !c.towing)) wrong.push('somebody has no caravan');
    if (!said.length) wrong.push('nothing said');
    for (const c of w.cars) if (!w.arena.inside(c.pos, 0) && !c.scrap) wrong.push(`${c.name} starts outside`);
    // standing still, nothing should be shoving anything
    const from = w.cars.map((c) => ({ ...c.pos })), held = w.countdown;
    w.countdown = 1;
    for (let i = 0; i < 40; i++) w.step(1 / 60, new Map());
    w.cars.forEach((c, i) => { const d = Math.hypot(c.pos.x - from[i].x, c.pos.y - from[i].y); if (d > 0.5 && !c.scrap) wrong.push(`${c.name} is shoved ${d.toFixed(1)} m before it starts`); });
    w.events = []; w.countdown = Math.min(held, 0.1);
    for (let i = 0; i < +secs * 60 && !w.finished; i++) {
      w.step(1 / 60, new Map(run.controllers.map((c) => [c.carId, c.update(w, 1 / 60)])));
      for (const e of w.events.splice(0)) def.news?.(e, run);
      def.tick?.(run);
    }
    if (w.cars.some((c) => !Number.isFinite(c.pos.x + c.pos.y + c.z))) wrong.push('something has gone nowhere');
    if (!(typeof def.hint === 'string' ? def.hint : def.hint(me))) wrong.push('no hint');
    // events with rules of their own only have results once those say it is over
    if (!w.event || w.event.done) { const r = (def.results ?? lastStandingResults)(run); if (r !== 'again' && !(r.title && r.table)) wrong.push('empty results'); }
  } catch (e) { wrong.push(String(e)); }
  if (wrong.length) console.log(`BAD  ${model.name} · ${at.title} · ${game.title}${towing ? ' · caravans' : ''}\n  ${[...new Set(wrong)].slice(0, 6).join('\n  ')}`);
  bad += wrong.length;
}
for (const s of SETUPS) if (s.game.needs?.(s.at) || fill(s, EVERYTHING[0]).at !== s.at) { console.log(`BAD  ${s.title} cannot be played where it is`); bad++; }
console.log(`${tried} combinations, ${bad ? bad + ' things wrong' : 'all fine'}`);
process.exitCode = bad ? 1 : 0;
