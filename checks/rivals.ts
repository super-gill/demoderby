import { BangerNight, VENUES } from '../src/game/banger';
import { AIDriver } from '../src/game/ai/driver';
import { DerbyProfile } from '../src/game/ai/derby';
import { Figure8Profile, RaceProfile } from '../src/game/ai/race';
import { OVAL } from '../src/game/events/race';
import { Car } from '../src/sim/car';
import { World } from '../src/sim/world';
import { driven, sensible } from '../src/game/career/parts';
import { startEvent } from '../src/game/events/start';
import { Night, PIT_MINUTES, jobsFor } from '../src/game/night';
import { CAR_MODELS } from '../src/sim/data';
import { Rng } from '../src/sim/vec';

/**
 * How much of a race the banger night rivals give a very good driver, in a car as standard or with parts on it: where everybody
 * comes, how far behind the slowest of them is, and what state they come out of the pits in.
 *   node checks/go.mjs rivals [nights] [standard|upgraded] [first night] [level, 0 to 1]
 *   node checks/go.mjs rivals broken    one that cannot drive: does it get anywhere by being fetched, and do the pits get a wreck running again?
 */
const [, , nights = '1', car = 'standard', first = '1', level = ''] = process.argv;
const loadout = sensible(car === 'upgraded' ? { bullBar: true, cage: 'half', fitted: { power: 2, grip: 2, springs: 2, brakes: 2, strength: 2, cooling: 2 } } : {}), model = CAR_MODELS.find((m) => m.id === 'longhorn')!;
const none = () => {}, store = { get: () => null, set: none }, say = { push: none, flash: none }, home = { keep: none, over: () => ({ rows: '' }), back: none };
if (nights === 'broken') {
  let bad = 0;
  // two, three and all four wheels gone, half way round the oval, and the same against the wall
  for (const gone of [[2, 3], [0, 1, 2], [0, 1, 2, 3], [2]]) for (const wide of [0, 10]) {
    const arena = OVAL.arena({ secs: 120, size: 1 }), w = new World(arena, 'track', 1), line = arena.centerline!, n = line.length, i = n >> 1, q = line[i], c = new Car(model, 'Lame', '#fff', 1, { x: q.x, y: q.y + wide }, Math.PI);
    const ok = new Car(model, 'Fine', '#fff', 2, line[5], 0), ai = [c, ok];
    w.cars.push(c, ok); w.raceLaps = 9; w.stand(); w.countdown = 0;
    const d = ai.map((v) => new AIDriver(v.id, 3, { skill: 0.6, aggression: 0.5, caution: 0.5, consistency: 0.8 }, RaceProfile));
    for (const k of gone) { c.damage.wheelOff[k] = true; c.damage.wheels[k] = 0; }
    c.trackIdx = i;
    let carried = 0, times = 0; const back = w.putBack.bind(w);
    w.putBack = (v, onward) => { const was = v.trackIdx, at = { ...v.pos }; back(v, onward); if (v !== c) return; times++; const f = line[was], t = line[(was + 1) % n]; carried += Math.max(0, (v.pos.x - at.x) * (t.x - f.x) / 2 + (v.pos.y - at.y) * (t.y - f.y) / 2); };
    while (w.time < 120 && !c.wrecked) { w.step(1 / 60, new Map(d.map((a) => [a.carId, a.update(w, 1 / 60)]))); w.events = []; }
    if (carried > 12) bad++;
    console.log(`${gone.length} wheels off${wide ? ' by the wall' : ''}: fetched ${times} times, carried ${carried.toFixed(0)} m on, ${c.wrecked ? `out after ${c.wreckedAt.toFixed(0)} s` : `still going after 2 minutes, ${((w.progress(c) - i) * 2).toFixed(0)} m by itself`}`);
  }
  let lame = 0, all = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const night = new Night({ model, color: '#fff', loadout }, seed), rng = new Rng(seed);
    for (const e of night.entrants) { const d = e.damage; d.engine = rng.next() < 0.5 ? 0 : 0.5; d.chassis = rng.next() < 0.5 ? -0.05 : 0.5; d.wheels.forEach((_, k) => { if (rng.next() < 0.4) { d.wheels[k] = 0; d.wheelOff[k] = true; } }); d.radiator = 0.3; }
    night.pitRivals(rng);
    for (const e of night.entrants.slice(1)) { all++; if (e.damage.wrecked || e.damage.wheelOff.some(Boolean)) lame++; }
  }
  console.log(`${lame} of ${all} smashed rivals leave the pits unable to race`);
  process.exitCode = bad || lame ? 1 : 0;
} else for (let seed = +first; seed < +first + +nights; seed++) {
  const night = new Night({ model, color: '#fff', loadout }, seed), b = new BangerNight({ store, launch: none, menu: none, another: none, tuned: (m) => driven(m, loadout) }, night, home);
  while (!night.done) {
    if (night.idx) {
      let left = PIT_MINUTES;
      for (const j of jobsFor(night.player.damage).sort((x, y) => y.urgency - x.urgency)) { const f = [j.fix, j.bodge].find((q) => q && q.mins <= left); if (f) { f.apply(night.player.damage); left -= f.mins; } }
      night.pitRivals(new Rng(seed + night.idx));
    }
    const { title } = night.event, def = VENUES[night.event.venue], profile = def.ai === DerbyProfile ? DerbyProfile : def.ai === Figure8Profile ? Figure8Profile : RaceProfile;
    const run = startEvent(def, { model, paint: '#fff', loadout, tuned: () => undefined, driver: (v) => Object.assign(new AIDriver(v.id, 5, { skill: 1, aggression: 0.5, caution: 0.4, consistency: 1 }, profile), { level: 1 }) }, { seed: seed * 31 + night.idx, show: { secs: 120, size: 1 }, store, say, series: b });
    const { w, me } = run, lame = w.racers.filter((c) => c !== me && (c.damage.wrecked || c.damage.wheelOff.some(Boolean) || c.damage.engine < 0.35)).length;
    if (level) for (const q of run.controllers) if (q instanceof AIDriver && q.carId !== me.id) q.level = +level;
    const back = w.putBack.bind(w), fetched = new Map<string, number>();
    w.putBack = (c, onward) => { fetched.set(c.name, (fetched.get(c.name) ?? 0) + 1); back(c, onward); };
    let lapped = 0;
    while (!w.finished && w.time < 300) {
      w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); w.events = []; def.tick?.(run);
      if (w.raceLaps && !me.finished) lapped = w.racers.filter((c) => c !== me && !c.wrecked && w.lapsDown(c, me) > 0).length;
    }
    const order = w.raceLaps ? w.standings() : [], n = w.arena.centerline?.length ?? 1, laps = (c: typeof me) => (c.finished ? `${(c.finishTime - me.finishTime).toFixed(0)}s` : c.wrecked ? 'out' : `${(w.raceLaps - w.progress(c) / n).toFixed(1)} laps short`);
    console.log(`night ${seed} ${title}: ${lame} rivals start lame, ${order.length ? `P${order.indexOf(me) + 1} in ${me.finishTime.toFixed(0)} s, ${lapped} lapped. Behind or ahead of it: ${order.filter((c) => c !== me).map(laps).join(', ')}` : `${w.racers.filter((c) => c.wrecked).length} wrecked in ${w.time.toFixed(0)} s, ${me.wrecked ? `out after ${me.wreckedAt.toFixed(0)}` : 'still running'}`}${fetched.size ? `. Fetched ${[...fetched].map(([a, k]) => `${a} ${k}`).join(', ')}` : ''}`);
    b.results(run);
  }
}
