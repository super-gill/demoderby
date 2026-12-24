import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { CAREER_KEY, Career, crewFix, homeJobs, isBanger } from '../src/game/career/career';
import { Outing } from '../src/game/career/mode';
import { packDamage } from '../src/game/career/save';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT, Damage } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * The career: is everything still there after it has been saved and read back, do the money and the wrecks add up, and can the
 * events be played? With `play`, whole weeks with a rival's brain in the player's seat: what they earn and what is left of the car.
 *   node checks/go.mjs career            the rules, a few seconds
 *   node checks/go.mjs career play 3 1   three weeks, seed 1
 */
const [, , how = 'rules', weeks = '3', seed = '1'] = process.argv;
let bad = 0;
const ok = (what: string, good: boolean, more: unknown = '') => { if (!good) { bad++; console.log('BAD ', what, more); } };
const shelf = () => { const kept = new Map<string, string>(); return { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); } }; };

/** one event, start to finish, driven by a computer. `quit` walks out of it after a second */
function drive(c: Career, which: number, quit = false, secs = 400) {
  const p = c.posters()[which], car = c.entries(p)[0] ?? null, drives = car ?? c.loan(p), pers = rollPersonality(new Rng(+seed), { skill: 0.75 });
  c.enter(p, car);
  const say = { push: () => {}, flash: () => {} }, series = new Outing({ career: c, garage: () => {} }, p, car, drives), def = p.def!;
  const run = startEvent(def, { model: drives.model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (v) => new AIDriver(v.id, 5, pers, def.aiFor?.(drives.model) ?? def.ai) }, { seed: +seed + c.week, show: { secs: 120, size: 1 }, store: shelf(), say, series });
  const { w, me } = run;
  ok(`${p.title}: the player's own car, as it was`, me.model === drives.model && Math.abs(me.damage.chassis - drives.damage.chassis) < 0.001);
  while (!w.finished && w.time < (quit ? 1 : secs)) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); w.events = []; def.tick?.(run); }
  if (quit) me.left = true;
  const was = c.cash, res = series.results(run), l = c.log[c.log.length - 1];
  ok(`${p.title}: results`, !!res.title && !!res.table && c.cash >= was + l.prize);
  return { p, l, name: drives.model.name, frame: me.damage.chassis, field: w.racers.length };
}

if (how === 'play') {
  const c = Career.begin(shelf(), +seed), out: string[] = [];
  c.choose(+seed % 3);
  for (let i = 0; i < +weeks; i++) {
    // (the first on the board after the heat is a banger night, which `night` looks after)
    const r = drive(c, c.log.length ? c.posters().length - 1 : 0);
    out.push(`${r.p.title} in ${r.name}: P${r.l.place}, £${r.l.prize}, frame at ${Math.round(r.frame * 100)}, £${c.cash} in hand`);
    for (const o of c.cars) { out.push(`   as new would be £${c.billFor(o)}`); c.fixAll(o); }
    if (!c.cars.some((o) => isBanger(o.model))) { const l = c.lot().findIndex((q) => q.car.worth <= c.cash); if (l >= 0) out.push(`   bought ${c.buy(l)!.model.name}`); }
  }
  console.log(out.join('\n'));
} else {
  // everything that can be wrong with every vehicle
  for (const m of EVERYTHING) {
    const rng = new Rng(9), d = new Damage(DEFAULT_LOADOUT, m), { base, inward } = d.deform;
    for (let i = 0; i < 6; i++) { const k = rng.int(0, base.length - 1); d.dentSkin(8, base[k].x, base[k].y, inward[k].x, inward[k].y); }
    d.engine = 0.4; d.chassis = 0.3; if (d.wheels.length > 1) { d.wheelOff[1] = true; d.wheels[1] = 0; } d.panel.bonnet = 0; d.steerPull = -1; d.updateCrush();
    const c = Career.begin(shelf(), 3);
    c.cars.push({ key: 5, model: m, paint: '#123456', loadout: DEFAULT_LOADOUT, damage: d, worth: 100 });
    c.log.push({ week: 1, what: 'x', place: 1, prize: 0 });
    const back = Career.load(shelf(), c.text());
    ok(`${m.name} saved and read back`, !!back && JSON.stringify(packDamage(back.cars[0].damage)) === JSON.stringify(packDamage(d)) && back.cars[0].model === m);
    crewFix(d);
    ok(`${m.name} runs after the crew has been at it`, d.engine === 1 && !d.wheelOff.some(Boolean) && d.steering === 1 && d.chassis >= 0.3);
    c.cash = 1e5;
    for (let n = 0; n < 20 && homeJobs(c.cars[0]).length; n++) c.work(c.cars[0], homeJobs(c.cars[0])[0].id, 'fix');
    ok(`${m.name} comes out as new, a job at a time`, !homeJobs(c.cars[0]).length, homeJobs(c.cars[0]).map((j) => j.id));
  }
  // nonsense is not a career, and half of one does not break anything
  for (const t of ['', 'x', '{}', '{"v":2}', '{"v":1,"cars":3}', '[]', '{"v":1,"cash":5,"week":1,"cars":[{"key":1,"model":"gone","worth":90}]}']) { const c = Career.load(shelf(), t); ok(`reads ${t}`, t.includes('gone') ? c?.cash === 95 : c === null, c); }
  // the first week, walking out, and closing the page on one
  const store = shelf(), c = Career.begin(store, 11);
  ok('three to choose from, one heat', c.choosing && c.first().length === 3);
  c.choose(0);
  ok('one car, £400, one heat on the board', c.cars.length === 1 && c.cash === 400 && c.posters().length === 1);
  const q = drive(c, 0, true);
  ok('walking out is last', q.l.place === q.field && q.l.prize === 40, q.l);
  c.enter(c.posters()[1], c.cars[0]);
  const late = Career.load(store)!;
  ok('closing the page on one is last too', late.week === 3 && late.missed?.place === late.log[1].place && late.log[1].prize === 40, late.log);
  // banger night: put down half way, and won
  late.enter(late.posters()[0], late.cars[0]);
  const n = late.night!; n.live = true; n.prepped = true; n.night.record([0, 1, 2, 3, 4, 5, 6, 7], new Set()); late.save();
  const again = Career.load(store)!, m = again.night!;
  ok('a night picked up where it was, last in the one left', m.night.idx === 2 && !m.live && m.night.entrants[0].points === 10 + 1 && m.night.entrants[3].damage.chassis === 1, m.night.entrants[0]);
  while (!m.night.done) m.night.record([0, 1, 2, 3, 4, 5, 6, 7], new Set());
  m.night.player.damage.chassis = 0;
  const cash = again.cash, worth = again.cars[0].worth, r = again.finishNight();
  ok('winning it pays, takes the folded banger and brings the buggy', r.place === 1 && r.prize === 600 && !!r.lost && again.cars.length === 1 && again.cars[0].model.id === 'gnat' && again.rank === 'PUDDLE JUMPER' && Math.abs(again.cash - cash - 600 - worth / 2) < 3, r);
  ok('buggies have something to go to', again.posters().some((p) => p.wants === 'buggy' && again.entries(p).length === 1));
  const gnat = again.cars[0], off = again.posters().find((p) => p.wants === 'buggy')!, f = again.finish(off, gnat.key, 3, Object.assign(new Damage(DEFAULT_LOADOUT, gnat.model), { chassis: -0.2 }));
  ok('a folded buggy stays, cannot be entered, and can be rebuilt', !!f.folded && again.cars[0] === gnat && !again.entries(off).length && homeJobs(gnat)[0].fix.cost === 450 && again.work(gnat, 'rebuild', 'fix') && again.entries(off).length === 1);
  const l = again.finish(off, null, 1, null);
  ok('borrowed pays half', l.prize === 125 && l.borrowed);
  // every event there is, for a couple of seconds
  again.cash = 5000; again.buy(0);
  const seen = new Set<string>();
  for (let i = 0; i < 9; i++) for (let k = 1; k < again.posters().length; k++) if (!seen.has(again.posters()[k].id)) { seen.add(again.posters()[k].id); drive(again, k, false, 2); break; }
  ok('all of them seen', seen.size >= 4, [...seen]);
  ok('saved under its own name', !!store.get(CAREER_KEY));
  console.log(bad ? `${bad} things wrong` : `career: all fine (${store.get(CAREER_KEY)!.length} characters saved)`);
}
process.exitCode = bad ? 1 : 0;
