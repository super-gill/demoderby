import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { CROCKERY, FERRY, PITCHED } from '../src/game/events/challenges';
import type { Controller } from '../src/game/controllers';
import { FREE, pitchAt } from '../src/sim/campsite';
import type { ControlInput } from '../src/sim/types';
import type { World } from '../src/sim/world';
import { caravanDerby } from '../src/game/events/derby';
import { ALL_PLACES } from '../src/game/events/places';
import { caravanRace } from '../src/game/events/race';
import { startEvent } from '../src/game/events/start';
import { CARAVANS, CAR_MODELS } from '../src/sim/data';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { Rng, clamp } from '../src/sim/vec';

/**
 * Whole caravan races and derbies between computer drivers in bangers: how many get home, how many of those still have a caravan
 * and what is left of it, and how long it takes.
 *   node checks/go.mjs caravans race|derby [place] [caravan] [runs]
 * or the three for medals, the pitch with something that knows how to back a trailer:
 *   node checks/go.mjs caravans medals [runs] [pitched|crockery|ferry]
 */
const [, , what = 'race', at = 'all', which = 'all', n = '2'] = process.argv, say = { push: () => {}, flash: () => {} }, store = { get: () => null, set: () => {} };
/** backs a caravan on to the pitch at so many m/s: out past it, stop, and then steer the caravan by the angle of the hitch */
class Backer implements Controller {
  private back = false; private stuck = 0; private lineUp = false;
  constructor(readonly carId: number, private pace: number) {}
  update(w: World, dt: number): ControlInput {
    const c = w.car(this.carId)!, t = c.towing!, at = pitchAt(FREE), stop = { throttle: 0, brake: 0, steer: 0, handbrake: true }, along = c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle);
    if (!t) return stop;
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), hitch = wrap(c.angle - t.angle), ex = t.pos.x - at.x;
    if (!this.back) {
      const to = { x: this.lineUp ? at.x + 2 : at.x + 17, y: this.lineUp ? -8 : -7 }, turn = wrap(Math.atan2(to.y - c.pos.y, to.x - c.pos.x) - c.angle);
      if (Math.hypot(to.x - c.pos.x, to.y - c.pos.y) < 2.5) { this.back = true; this.stuck = 0; }
      return { throttle: along < this.pace * 1.6 ? 0.5 : 0, brake: 0, steer: clamp(turn * 2, -1, 1), handbrake: false };
    }
    if (along > 0.4) return { ...stop, brake: 1, handbrake: false };
    if (t.pos.y > at.y - 0.5) return stop;
    const want = -Math.PI / 2 + clamp((ex - (t.pos.y < 6 ? 0.5 : 0)) * 0.16, -1.2, 1.2), off = wrap(want - t.angle), lean = clamp(-off * 1.2, -0.42, 0.42);
    // folded up, or about to touch something: pull forward and have another go
    this.stuck = Math.abs(hitch) > 1.1 || Math.abs(along) < 0.2 ? this.stuck + dt : 0;
    if (this.stuck > 1.5) { this.back = false; this.lineUp = true; }
    return { throttle: 0, brake: along > -this.pace ? 0.6 : 0, steer: clamp((hitch - lean) * 4, -1, 1), handbrake: false };
  }
}
if (what === 'medals') for (const def of [PITCHED, CROCKERY, FERRY].filter((d) => !process.argv[4] || d.id === process.argv[4])) for (let k = 1; k <= +(process.argv[3] ?? 4); k++) {
  const pers = rollPersonality(new Rng(k), { skill: 0.4 + 0.15 * (k % 5) });
  const heard: string[] = [], run = startEvent(def, { model: CAR_MODELS[k % CAR_MODELS.length], paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => (def === PITCHED ? new Backer(c.id, 1.4 + 0.4 * (k % 5)) : new AIDriver(c.id, k, pers, def.ai)) }, { seed: k, show: { secs: 60, size: 1 }, store, say: { push: (t: string) => { heard.push(t); }, flash: () => {} } }), { w, me } = run;
  while (!w.finished && w.time < 300) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); w.events = []; if (process.env.TRACE && Math.round(w.time * 60) % 60 === 0) console.log(w.time.toFixed(0), me.pos.x.toFixed(1), me.pos.y.toFixed(1), me.angle.toFixed(2), '|', me.towing?.pos.x.toFixed(1), me.towing?.pos.y.toFixed(1), me.towing?.angle.toFixed(2)); }
  console.log(`${def.label}, ${me.model.name}: medal ${def.medal!(run)}, ${(w.event as any).outcome().join(' ')}, walls gone ${w.wallsOff(me)}, ${w.time.toFixed(0)} s`);
}
else for (const p of ALL_PLACES) {
  if ((at !== 'all' && p.id !== at) || (what === 'race' && !p.laps)) continue;
  for (const tow of CARAVANS) {
    if (which !== 'all' && tow.id !== which) continue;
    const out: string[] = [];
    for (let k = 1; k <= +n; k++) {
      const base = what === 'race' ? caravanRace(p, tow, 5) : caravanDerby(p, tow), def = { ...base, rivals: { count: 7, level: 0.9 } }, pers = rollPersonality(new Rng(k), { skill: 0.8 });
      const run = startEvent(def, { model: CAR_MODELS[k % CAR_MODELS.length], paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, k, pers, def.ai) }, { seed: k, show: { secs: 60, size: 1 }, store, say }), { w } = run;
      const walls = new Map<number, number>(), whys: string[] = [];
      while (!w.finished && w.time < (what === 'race' ? 600 : 240)) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); for (const e of w.events) if (e.t === 'finish') walls.set(e.car, w.wallsOff(w.car(e.car)!)); else if (e.t === 'wreck') whys.push(`${e.why ?? 'damage'}@${w.time.toFixed(0)}`); w.events = []; }
      const home = w.racers.filter((c) => c.finished), kept = home.filter((c) => c.brought);
      out.push(what === 'race' ? `${w.time.toFixed(0)} s, ${home.length}/8 home, ${kept.length} with it, walls gone ${[...walls.values()].join('')}, out ${whys.join(' ')}` : `${w.time.toFixed(0)} s, ${w.alive.length} left, ${w.racers.filter((c) => c.wrecked && !c.towing).length} lost it, ${whys.join(' ')}`);
    }
    console.log(`${p.id.padEnd(12)}${tow.name.padEnd(10)} ${out.join(' | ')}`);
  }
}
