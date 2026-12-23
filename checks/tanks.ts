import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { RoughProfile } from '../src/game/ai/rough';
import { MENU } from '../src/game/events';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * Whole races over rolling ground, everybody driven by the computer: lap times by skill, and how often each goes over,
 * is fetched back or goes nowhere. node checks/go.mjs tanks [event: tankRace, baja, or a course to drive alone such as proving] [races] [skill, for one alone against the clock, or -] [part of a vehicle's name, if not what the rivals drive]
 */
const def = MENU.flatMap((g) => g.events).find((d) => d.id === (process.argv[2] ?? 'tankRace'))!, races = +(process.argv[3] ?? 2), alone = process.argv[4] === '-' ? undefined : process.argv[4], who = process.argv[5];
const driven = who ? EVERYTHING.find((m) => m.name.includes(who))! : def.rivals?.models?.[0] ?? EVERYTHING.find((m) => m.id === 'gladys')!;
for (let seed = 1; seed <= races; seed++) {
  const pers = rollPersonality(new Rng(seed), { skill: alone ? +alone : 0.7 }), solo = alone ? { ...def, rivals: undefined, laps: 2 } : def;
  const { w, controllers } = startEvent(solo, { model: driven, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, pers, def.rivals ? def.ai : RoughProfile) },
    { seed, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
  const t = new Map(w.cars.map((c) => [c.id, { over: 0, was: false, back: 0, idle: 0, longest: 0, laps: [] as number[], where: [] as string[], top: 0, air: 0 }]));
  const putBack = w.putBack.bind(w); w.putBack = (c) => { const q = t.get(c.id)!; q.back++; q.where.push(`back ${c.pos.x | 0},${c.pos.y | 0}`); putBack(c); };
  let hits = 0;
  while (!w.finished && w.time < 480) {
    w.step(1 / 60, new Map(controllers.map((a) => [a.carId, a.update(w, 1 / 60)])));
    for (const e of w.events.splice(0)) { if (e.t === 'lap') t.get(e.car)!.laps.push(e.time); if (e.t === 'impact' && e.b >= 0) hits++; }
    for (const c of w.cars) {
      const q = t.get(c.id)!;
      if (c.rig.over && !q.was) { q.over++; q.where.push(`over ${c.pos.x | 0},${c.pos.y | 0}`); }
      q.was = c.rig.over; q.top = Math.max(q.top, c.speed); q.air = Math.max(q.air, c.air);
      if (w.countdown <= 0 && !c.finished && !c.wrecked) { q.idle = c.speed > 1.5 ? 0 : q.idle + 1 / 60; q.longest = Math.max(q.longest, q.idle); }
    }
    if (w.finishOrder.length === w.cars.length) break;
  }
  console.log(`race ${seed}: ${w.finishOrder.length} of ${w.cars.length} home, ${w.cars.filter((c) => c.wrecked).length} wrecked, won in ${w.car(w.finishOrder[0])?.finishTime.toFixed(0)} s, ${hits} knocks`);
  for (const c of w.standings()) { const q = t.get(c.id)!, a = controllers.find((k) => k.carId === c.id) as AIDriver; console.log(`  skill ${a.p.skill.toFixed(2)} laps ${q.laps.map((l) => l.toFixed(1)).join(' ')}, top ${(q.top * 3.6).toFixed(0)} km/h, ${q.air.toFixed(1)} s in the air, condition ${c.damage.condition.toFixed(2)}, over ${q.over}, put back ${q.back}, still ${q.longest.toFixed(0)} s  ${q.where.slice(0, 8).join('; ')}`); }
}
