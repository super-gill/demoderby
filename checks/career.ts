import { botFor } from './bots';
import { rollPersonality } from '../src/game/ai/personality';
import { CAREER_KEY, Career, crewFix, homeJobs, isBanger } from '../src/game/career/career';
import { Knockout, Outing } from '../src/game/career/mode';
import { packDamage, unpackDamage } from '../src/game/career/save';
import { PARTS, driven, familyOf, inSlot, sensible } from '../src/game/career/parts';
import { BangerNight } from '../src/game/banger';
import { CHALLENGES, DISCIPLINES, DUELS, Discipline, LEAGUES, ROUNDS, SUITS, TIERS, standings } from '../src/game/career/leagues';
import { Night, jobsFor } from '../src/game/night';
import { startEvent } from '../src/game/events/start';
import { SPONSORS } from '../src/game/career/sponsors';
import { buildBody } from '../src/render/carmesh';
import { Tris } from '../src/render/gl';
import { stickerPlaces } from '../src/render/livery';
import { DEFAULT_LOADOUT, Damage, PanelId } from '../src/sim/damage';
import { BIG_MONSTERS, CAR_MODELS, modelHandling } from '../src/sim/data';
import { testYard } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { World } from '../src/sim/world';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * The career: is everything still there after it has been saved and read back, do the money and the wrecks add up, and can the
 * events be played? With `play`, whole weeks with a rival's brain in the player's seat: what they earn and what is left of the car.
 *   node checks/go.mjs career            the rules, a few seconds
 *   node checks/go.mjs career play 3 1   three weeks, seed 1
 *   node checks/go.mjs career night 3 1  three weeks of nothing but banger nights, spending what it earns on parts
 *   node checks/go.mjs career season 1 1  one whole season, always at the banger event (or `offroad`, `monsters`, `caravans` or `tanks` as a fourth word), and the table each week
 *   node checks/go.mjs career duels 3 monsters  each duel of a discipline three times
 *   node checks/go.mjs career games 3     the Mud Games three times, borrowing everything and then with the best there is
 *   node checks/go.mjs career parts      what each better part does to a Longhorn and a Gnat on the flat
 */
const [, , how = 'rules', weeks = '3', seed = '1', at = 'bangers', from = '0'] = process.argv;
/** what everything random comes from */
const SEED = +seed || 1;
let bad = 0;
const NATIONAL = LEAGUES.bangers[2].rounds[0];
const nth = (n: number) => ['1st', '2nd', '3rd'][n - 1] ?? `${n}th`;
const ok = (what: string, good: boolean, more: unknown = '') => { if (!good) { bad++; console.log('BAD ', what, more); } };
const shelf = () => { const kept = new Map<string, string>(); return { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => { kept.set(k, v); } }; };

/** the one that is several in one: the championship in the last week, if it is for bangers, and otherwise the open one */
const nightOf = (c: Career) => c.posters().find((p) => p.program && p.wants === 'banger')!;

/** one event, start to finish, driven by a computer. `quit` walks out of it after a second */
function drive(c: Career, which: number, quit = false, secs = 400) {
  const p = c.posters()[which], car = c.entries(p)[0] ?? null, drives = car ?? c.loan(p), pers = rollPersonality(new Rng(SEED), { skill: how === 'duels' || how === 'games' ? 0.95 : 0.75 });
  c.enter(p, car);
  const say = { push: () => {}, flash: () => {} }, knock = p.knockout ? new Knockout({ career: c, garage: () => {} }, p, car, drives, () => {}, SEED + c.week) : null, series = knock ?? new Outing({ career: c, garage: () => {} }, p, car, drives), was = c.cash, before = c.log.length;
  let def = knock?.def ?? c.eventOf(p);
  def.fresh?.();
  // some of them take more than one go
  for (let go = 0; ; go++) {
  const run = startEvent(def, { model: drives.model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (v) => botFor(def, v, pers, 5 + go) }, { seed: SEED + c.week + go * 97, show: { secs: 120, size: 1 }, store: shelf(), say, series });
  const { w, me } = run;
  ok(`${p.title}: the player's own car, as it was`, go > 0 || me.model === drives.model && Math.abs(me.damage.chassis - drives.damage.chassis) < 0.001);
  while (!w.finished && w.time < (quit ? 1 : secs)) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); series.watch(run, w.events); w.events = []; def.tick?.(run); }
  if (quit) me.left = true;
  const res = series.results(run);
  ok(`${p.title}: results`, res === 'again' || (!!res.title && !!res.table));
  // a round of the Mud Games is over without being anything for the log until the last
  const between = p.games !== undefined && !c.out;
  if (c.log.length === before && !between) { ok(`${p.title}: it ends`, go < 12); if (go < 12) { if (knock) def = knock.def; continue; } }
  const l = c.log[c.log.length - 1];
  ok(`${p.title}: paid`, c.log.length === before || c.cash >= was + l.prize);
  return { p, l, out: c.last, name: drives.model.name, frame: me.damage.chassis, field: def.judged ? c.crew(p).length + 1 : w.racers.length };
  }
}

/** a whole banger night, with thirty minutes of pit work between events, worst first */
function wholeNight(c: Career, entry = nightOf(c), seed = SEED) {
  const p = entry, car = c.entries(p)[0] ?? null, pers = rollPersonality(new Rng(seed), { skill: how === 'duels' || how === 'games' ? 0.95 : 0.75 });
  c.enter(p, car);
  const { night } = c.night!, { model, loadout } = night.player, say = { push: () => {}, flash: () => {} };
  const b = new BangerNight({ store: shelf(), launch: () => {}, menu: () => {}, another: () => {}, tuned: (m) => driven(m, loadout) }, night, { keep: () => {}, over: () => ({ rows: '' }), back: () => {}, dress: (v) => c.dress(v, car), watch: ({ w, me }, ev) => c.watch(w, me, ev), saw: (me, place) => c.saw(me, place, p) });
  while (!night.done) {
    if (night.pitting) {
      let left = night.program.minutes;
      for (const j of jobsFor(night.player.damage).sort((x, y) => y.urgency - x.urgency)) { const f = [j.fix, j.bodge].find((q) => q && q.mins <= left); if (f) { f.apply(night.player.damage); left -= f.mins; } }
      night.pitRivals(new Rng(seed + night.idx));
    }
    const def = b.def, at = night.idx;
    def.fresh?.();
    // (the big jump goes on until it is over)
    for (let go = 0; night.idx === at && go < 12; go++) {
    const run = startEvent(def, { model, paint: '#fff', loadout, tuned: () => undefined, driver: (v) => botFor(def, v, pers, 5 + go) }, { seed: seed * 31 + c.week * 7 + night.idx + go * 97, show: { secs: 120, size: 1 }, store: shelf(), say, series: b });
    const { w } = run;
    while (!w.finished && w.time < 300) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); b.watch(run, w.events); w.events = []; def.tick?.(run); }
    b.results(run);
    }
    ok(`${p.title}: event ${at + 1} ends`, night.idx > at);
    if (night.idx === at) break;
  }
  return { places: night.player.places.join(', '), report: c.finishNight(), frame: night.player.damage.chassis, name: model.name };
}

if (how === 'parts') {
  // from a standstill to 80 km/h, on to 115, and back to nothing; then hard round to the left
  for (const id of ['longhorn', 'gnat']) {
    const m = EVERYTHING.find((q) => q.id === id)!;
    const go = (lo = DEFAULT_LOADOUT) => {
      const out: number[] = [];
      for (const turn of [0, 1, 2]) {
        const w = new World({ ...testYard(), walls: [], posts: [], parked: undefined, jumps: [] }, 'sandbox', 1), c = new Car(m, 'x', '#fff', 1, { x: 30, y: 60 }, 0, lo, { ...modelHandling(m), ...driven(m, lo) });
        w.cars.push(c); w.stand(); w.countdown = 0;
        const run = (ctl: Partial<Car['controls']>, until: () => boolean) => { const t = w.time; while (!until() && w.time - t < 15) w.step(1 / 60, new Map([[c.id, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...ctl }]])); return w.time - t; };
        if (!turn) { out.push(run({ throttle: 1 }, () => c.vel.x > 22), run({ throttle: 1 }, () => c.vel.x > 32)); const x = c.pos.x; run({ brake: 1 }, () => c.vel.x < 0.5); out.push(c.pos.x - x); }
        else if (turn === 2) { run({ throttle: 1 }, () => c.vel.x > 22); const y = c.pos.y; run({ brake: 1, steer: -1 }, () => Math.hypot(c.vel.x, c.vel.y) < 1); out.push(Math.abs(c.pos.y - y)); }
        else { run({ throttle: 1 }, () => c.vel.x > 13); const t = w.time; let g = 0, n = 0, lean = 0; run({ throttle: 0.6, steer: -0.5 }, () => { if (w.time - t > 1) { g += Math.abs(c.angVel) * Math.hypot(c.vel.x, c.vel.y) / 9.81; lean = Math.max(lean, Math.acos(Math.min(1, c.rig.body.Z[2])) * 57.3); n++; } return w.time - t > 3; }); out.push(g / n, lean); }
      }
      return `0 to 80 km/h ${out[0].toFixed(2)} s, on to 115 in ${out[1].toFixed(2)} more, stops in ${out[2].toFixed(1)} m, corners at ${out[3].toFixed(2)} g leaning ${out[4].toFixed(1)}, braking and steering from 80 gets it ${out[5].toFixed(1)} m across`;
    };
    console.log(`${m.name} as standard: ${go()}`);
    for (const p of PARTS.filter((q) => q.grade === 3 && q.family === familyOf(m))) console.log(`  ${p.slot}: ${go(sensible({ fitted: { [p.slot]: 3 } }))}`);
  }
} else if (how === 'night') {
  const c = Career.begin(shelf(), SEED);
  c.choose(SEED % 3); drive(c, 0); c.fixAll(c.cars[0]);
  console.log(`£${c.cash} after the heat`);
  for (let i = 0; i < +weeks; i++) {
    if (!c.cars.some((o) => isBanger(o.model))) { const l = c.lot().findIndex((q) => q.car.worth <= c.cash); if (l >= 0) c.buy(l); }
    const o = c.cars.find((q) => isBanger(q.model));
    if (o) {
      if (c.billFor(o) < c.cash) c.fixAll(o);
      for (const p of [...c.shelf]) if (!c.on(o, p.slot)) c.fit(p, o);
      for (const id of ['prep.cage.half', 'prep.bullBar.true', 'banger.strength.1', 'prep.radiator.heavy', 'banger.power.1', 'banger.strength.2', 'banger.power.2', 'prep.plating.full']) { const p = PARTS.find((q) => q.id === id)!; if ((c.on(o, p.slot)?.cost ?? 0) < p.cost && c.cash - p.cost > 150) c.buyPart(p, o); }
    }
    const had = c.cash, r = wholeNight(c);
    console.log(`night ${i + 1} in ${r.name}${o ? ` (${PARTS.filter((p) => inSlot(o.loadout, p.slot, 'banger') === p).map((p) => p.id.replace(/^(prep|banger)./, '')).join(' ') || 'bare'})` : ', borrowed'}: ${r.places}. P${r.report.place}, £${r.report.prize}${r.report.lost ? `, lost it for £${r.report.lost.back}, ${r.report.lost.saved} parts saved` : ''}, £${had} before, £${c.cash} after`);
  }
} else if (how === 'season') {
  const c = Career.begin(shelf(), SEED), d = at as Discipline;
  c.choose(1); drive(c, 0);
  // (as if they had got this far: a car to suit and the money to keep it going)
  if (+from) c.tables.bangers!.tier = +from;
  if (d === 'offroad') { c.cash += 5000; c.scrap(c.cars[0]); c.buyNew(+from > 1 ? 'dustdevil' : +from ? 'magpie' : 'gnat'); c.tables.offroad!.tier = +from; }
  if (d === 'monsters') { c.cash += 5000; c.scrap(c.cars[0]); c.buyNew('ethel'); c.tables.monsters!.tier = +from; }
  if (d === 'tanks') { c.cash += 12000; c.scrap(c.cars[0]); c.move(); c.buyNew('mabel'); c.buyNew('maisie'); c.tables.tanks = { tier: +from, points: {} }; }
  if (d === 'caravans') { c.cash += 5000; c.tables.caravans = { tier: +from, points: {} }; }
  c.cash = 600 * (1 + +from);
  // (a fraction of a season is only the end of it: 0.1 is the championship and nothing else)
  if (+weeks < 1) c.start = c.week - ROUNDS + Math.ceil(+weeks * ROUNDS);
  for (let i = 0; i < +weeks * ROUNDS; i++) {
    const p = c.leagueEvent(d)!, cars = c.cars.filter((o) => SUITS[p.wants].models.includes(o.model));
    if (!cars.length && (p.wants === 'banger' || p.wants === 'tower')) { const l = c.lot().findIndex((q) => q.car.worth <= c.cash); if (l >= 0) c.buy(l); }
    const o = c.entries(p)[0]; if (o && c.billFor(o) < c.cash) c.fixAll(o);
    for (const id of ['strength.1', 'power.1', 'grip.1']) { const q = PARTS.find((x) => x.id === `${{ bangers: 'banger', offroad: 'buggy', monsters: 'monster', caravans: 'banger', tanks: 'tank' }[d]}.${id}`)!; if (o && !c.on(o, q.slot) && c.cash > q.cost + 200) c.buyPart(q, o); }
    const t = c.tables[d]!, name = `${TIERS[t.tier]} ${p.title}`, r = p.program ? wholeNight(c, p).report : drive(c, c.posters().indexOf(p)).out!;
    const rows = c.ended ? c.ended.find((e) => e.disc === d)!.rows : standings(c.tables[d]!, d);
    console.log(`${name}: P${r.place}, £${r.prize}${r.lost ? `, lost ${r.lost.name}` : ''}, £${c.cash} in hand, ${r.points} points, ${nth(r.standing!)}. ${rows.map(([n, q]) => `${n.split(' ')[0]} ${q}`).join(', ')}`);
    if (process.env.TALLY) console.log('   ' + Object.entries(c.tally).map(([k, v]) => `${k} ${Math.round(v * 10) / 10}`).join(', ') + (r.sponsors?.length ? ` | ${JSON.stringify(r.sponsors)}` : ''));
    if (c.ended) { console.log(`   season over: ${c.ended.map((e) => `${e.disc} ${nth(e.place)}${e.up ? ', up' : ''}`).join('; ')}`); c.ended = undefined; }
  }
} else if (how === 'duels') {
  // each of them so many times, as somebody who has got that far
  for (const p of DUELS[seed as Discipline] ?? []) {
    const out: string[] = [];
    for (let k = 1; k <= +weeks; k++) {
      const c = Career.begin(shelf(), k); c.choose(1); c.cash = 1e5; c.move(); c.week = 10 + k;
      const o = p.wants === 'tank' ? c.buyNew('mabel')! : p.wants === 'tower' ? c.cars[0] : c.buyNew(p.wants === 'monster' ? 'doris' : p.wants === 'trophy' ? 'dustdevil' : 'gnat') ?? c.cars[0];
      if (p.wants === 'tower') for (const s of ['power', 'grip', 'strength']) c.buyPart(PARTS.find((q) => q.id === `banger.${s}.2`)!, o);
      if (p.wants === 'tank') for (const s of ['power', 'grip']) c.buyPart(PARTS.find((q) => q.id === `tank.${s}.2`)!, o);
      if (p.wants === 'monster') for (const s of ['power', 'grip', 'strength']) c.buyPart(PARTS.find((q) => q.id === `monster.${s}.2`)!, o);
      if (p.program) { const r = wholeNight(c, p, k); out.push(`${r.places}`); } else out.push('not a night');
    }
    console.log(`${p.title}, against ${p.against!.model.name}: ${out.join(' | ')}`);
  }
} else if (how === 'games') {
  // the final boss, a round at a time: with nothing but what is lent, and with the best of everything
  for (const [name, best] of [['borrowed', false], ['all the parts', true]] as const) for (let k = 1; k <= +weeks; k++) {
    const c = Career.begin(shelf(), k); c.choose(1); c.crowns = [...DISCIPLINES]; c.week = k; c.log.push({ week: 1, what: 'x', place: 1, prize: 0 }); c.nights = 1; c.cash = 1e6; c.move();
    if (best) { for (const id of ['doris', 'olga', 'dustdevil']) c.buyNew(id); for (const o of c.cars) for (const s of ['power', 'grip', 'strength', 'brakes', 'springs']) { const q = PARTS.find((x) => x.id === `${familyOf(o.model)}.${s}.3`); if (q) c.buyPart(q, o); } } else c.cars = [];
    const out: string[] = [];
    for (let i = 0; i < 5; i++) { const { out: r, name: what, p } = drive(c, 0); out.push(`${p.wants} ${what}: ${r!.place === 1 ? 'won' : 'lost'}`); for (const o of c.cars) c.fixAll(o); }
    console.log(`${name}, ${k}: ${out.join(', ')}. ${c.minister ? 'THE NEW MINISTER' : 'the Minister stays'}`);
  }
} else if (how === 'play') {
  const c = Career.begin(shelf(), SEED), out: string[] = [];
  c.choose(SEED % 3);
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
    const pit = unpackDamage(packDamage(d), DEFAULT_LOADOUT, m); pit.toe.fill(0.1);
    for (const j of jobsFor(pit)) { j.bodge?.apply(pit); j.fix?.apply(pit); }
    ok(`${m.name} leaves the pits with everything it had`, pit.toe.length === pit.wheels.length && pit.wheelShift.length === d.wheelShift.length && !jobsFor(pit).some((j) => j.label.includes('undefined')));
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
  ok('walking out is last', q.l.place === q.field && q.l.prize === 50, q.l);
  c.enter(c.posters()[0], c.cars[0]);
  const late = Career.load(store)!;
  ok('closing the page on one is last too', late.week === 3 && late.missed?.place === late.log[1].place && late.log[1].prize === 50, late.log);
  // banger night: put down half way, and won
  late.enter(nightOf(late), late.cars[0]);
  const n = late.night!; n.live = true; n.night.record([0, 1, 2, 3, 4, 5, 6, 7], new Set()); late.save();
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
  // parts: bought, kept, saved, taken off, and what a lost car leaves behind
  const pc = Career.begin(shelf(), 5), part = (id: string) => PARTS.find((q) => q.id === id)!;
  pc.choose(1); pc.cash = 2000;
  const mine = pc.cars[0], dents = JSON.stringify(packDamage(mine.damage).dents);
  ok('parts are paid for and fitted', ['banger.power.1', 'prep.bullBar.true', 'prep.cage.half', 'banger.strength.2'].every((id) => pc.buyPart(part(id), mine)) && pc.cash === 2000 - 60 - 140 - 110 - 120 && mine.loadout.bullBar === true && mine.loadout.fitted?.power === 1, mine.loadout);
  ok('and leave its dents alone', JSON.stringify(packDamage(mine.damage).dents) === dents);
  ok('the best are not for beginners, and nor are buggy parts for bangers', !pc.buyPart(part('banger.power.3'), mine) && !pc.buyPart(part('buggy.power.1'), mine));
  ok('swapping one leaves the old one on the shelf', pc.buyPart(part('banger.power.2'), mine) && pc.shelf.length === 1 && pc.shelf[0].id === 'banger.power.1');
  pc.takeOff(mine, part('prep.bullBar.true'));
  const pl = Career.load(shelf(), pc.text())!;
  ok('all of it is saved', pl.shelf.length === 2 && JSON.stringify(pl.cars[0].loadout) === JSON.stringify(sensible(mine.loadout)) && pl.cars[0].loadout.cage === 'half' && pl.cars[0].loadout.fitted?.power === 2, pl.cars[0].loadout);
  ok('and off the shelf again', pl.fit(part('prep.bullBar.true'), pl.cars[0]) && pl.shelf.length === 1);
  const lostOne = pl.finish(pl.posters()[0], pl.cars[0].key, 8, Object.assign(new Damage(pl.cars[0].loadout, pl.cars[0].model), { chassis: -0.1 }));
  ok('a lost car leaves what unbolts, and keeps its cage', lostOne.lost?.saved === 3 && pl.shelf.length === 4 && !pl.shelf.some((q) => q.slot === 'cage'), pl.shelf.map((q) => q.id));
  const before = pl.cash; pl.sellPart(pl.shelf[0]);
  ok('sold for half', pl.cash - before === 30 && pl.shelf.length === 3);
  pl.cash = 3000;
  const bug = pl.buyNew('shandy')!;
  ok('a new buggy, with something to go to and parts of its own', !!bug && pl.cash === 1500 && pl.posters().some((q) => q.wants === 'buggy' && pl.entries(q).includes(bug)) && pl.buyPart(part('buggy.skids.1'), bug) && pl.on(bug, 'skids')?.id === 'buggy.skids.1');
  ok('an odd part a week', pl.buyOdd() && !pl.buyOdd() && Career.load(shelf(), pl.text())!.oddPart().sold);
  pl.nights = 1;
  ok('winners get the best', pl.buyPart(part('buggy.power.3'), bug));
  const nt = nightOf(pl); pl.enter(nt, null);
  ok('nobody is lent parts for the night', JSON.stringify(pl.night!.night.player.loadout) === JSON.stringify(DEFAULT_LOADOUT));

  // the leagues: points for turning up, the others scoring anyway, double at the end, up for the top three, and all of it saved
  const lc = Career.begin(shelf(), 21); lc.choose(1);
  const go = (p = lc.posters()[0], place = 1) => { const who = lc.crew(p).map((q) => q.name); who.splice(place - 1, 0, 'You'); return lc.finish(p, null, place, null, who); };
  lc.finish(lc.posters()[0], null, 1, null);
  ok('the season starts after the first heat, with a banger league, an open night and a challenge', lc.round === 0 && lc.posters().map((p) => p.disc ?? '-').join() === 'bangers,-,-' && !Object.keys(lc.tables.bangers!.points).length, lc.posters());
  ok('ten for a win', go().points === 10 && lc.tables.bangers!.points['Sal Brannigan'] === 8);
  lc.finish(nightOf(lc), null, 8, null);
  ok('missed is missed, and they score without you', lc.tables.bangers!.points.You === 10 && Object.values(lc.tables.bangers!.points).reduce((x, y) => x + y) === 39 + 38, lc.tables.bangers);
  const lb = Career.load(shelf(), lc.text())!;
  ok('a table is saved', JSON.stringify(lb.tables) === JSON.stringify(lc.tables) && lb.round === 2 && lb.crew(lb.posters()[0])[0].name === 'Sal Brannigan');
  go(); go(); go();
  ok('the last week is only championships', lc.round === 5 && lc.posters().every((p) => p.program && p.disc) && lc.posters()[0].id === 'nightFinal');
  ok('for double points', go(lc.posters()[0], 2).points === 16);
  ok('up for the top three, and a new season', !!lc.ended?.[0].up && lc.tables.bangers!.tier === 1 && lc.season === 2 && lc.round === 0 && lc.rank === 'LOCAL NUISANCE' && lc.posters()[0].purse === 600 && !lc.tables.bangers!.points.You, lc.ended);
  for (let i = 0; i < 6; i++) lc.finish(lc.posters()[0], null, 8, null);
  ok('nobody goes down', lc.tables.bangers!.tier === 1 && lc.ended![0].place > 3 && lc.season === 3);
  // the sponsors: one place to begin with, paid for what was counted, half for half a sticker, nothing once it has come off
  const sc = Career.begin(shelf(), 5); sc.choose(1);
  ok('nobody rings before the first event', sc.places === 0 && !sc.sign('oil', 'tail'));
  sc.finish(sc.posters()[0], null, 1, null);
  ok('one to begin with, and only who they know', sc.places === 1 && sc.sign('pies', 'sides') && !sc.sign('oil', 'tail') && !sc.callers.some((q) => ['ladders', 'dog', 'burgers', 'nan'].includes(q.id)));
  const sp = sc.posters()[0], sv = sc.cars[0], out = (hits: number, off: PanelId[] = [], mine = true) => { sc.enter(sp, mine ? sv : null); sc.tally.hits = hits; const d = unpackDamage(packDamage(sv.damage), sv.loadout, sv.model); for (const p of ['bonnet', 'boot', 'doorL', 'doorR'] as PanelId[]) d.panel[p] = off.includes(p) ? 0 : 1; const was = sc.cash, r = sc.finish(sp, mine ? sv.key : null, 8, mine ? d : null); return { r, more: sc.cash - was - r.prize }; };
  const whole = out(5), half = out(5, ['doorL']), gone = out(5, ['doorL', 'doorR']), lent = out(5, [], false);
  ok('paid by the hit, half for one door, nothing for none, and nothing in a borrowed car', whole.more === 30 && half.more === 15 && gone.more === 0 && gone.r.sponsors![0].off === 1 && lent.more === 0 && !lent.r.sponsors && sc.deals[0].left === 3 && sc.deals[0].got === 10, [whole.more, half.more, gone.more, lent.more, sc.deals]);
  const glad = out(14);
  ok('the target pays on top, and they stay for more', glad.more === 85 + 150 && glad.r.sponsors![0].ended === 'happy' && sc.deals[0].keen === 1 && sc.deals[0].left === 6 && sc.offer(SPONSORS[1]).target === 29, [glad.more, sc.deals]);
  sc.brand({ name: 'Rust <b>& Sons', number: 42, pattern: 'checks', trim: '#d8452a' });
  const sl = Career.load(shelf(), sc.text())!;
  ok('all of it is saved', JSON.stringify([sl.deals, sl.team]) === JSON.stringify([sc.deals, sc.team]) && sl.team.name === 'RUST B& SONS' && sl.liveryOf(sl.cars[0]).stickers.sides?.id === 'pies', sl.team);
  for (let k = 0; k < 6; k++) out(0);
  ok('a target missed is goodbye, for a while', !sc.deals.length && sc.offer(SPONSORS[1]).weeks > 0 && !sc.sign('pies', 'tail') && sc.sign('oil', 'bonnet'));
  ok('the name goes on the doors when nobody has paid for them', sc.liveryOf(sv).stickers.sides?.id === 'team');
  for (const m of EVERYTHING) { const v = new Car(m, '', '#336699', 7, { x: 0, y: 0 }, 0), T = new Tris(); v.livery = sc.liveryOf(sv); buildBody(T, v); const p = stickerPlaces(v, buildBody); ok(`${m.name} has room for a sticker in every place`, !!(p.top && p.left && p.right && p.back) && T.f.subarray(0, T.n * 7).every((q, i) => i % 7 === 3 || Number.isFinite(q)), p); }

  // the Mud Games: for whoever has won all five, a round at a time, nothing else on until it is over, and the last one decides
  const gc = Career.begin(shelf(), 12); gc.choose(1); gc.finish(gc.posters()[0], null, 1, null); gc.nights = 1;
  gc.crowns = DISCIPLINES.slice(1);
  ok('four out of five is not enough', !gc.posters().some((p) => p.games !== undefined) && !gc.atTheTop);
  gc.crowns = [...DISCIPLINES];
  ok('five is', gc.posters()[0].games === 0 && gc.rank === 'MINISTRY APPROVED');
  const day = gc.week, go5 = (won: boolean) => { const p = gc.posters()[0]; gc.enter(p, gc.entries(p)[0] ?? null); return gc.finish(p, null, won ? 1 : 2, null); }, had = gc.cash;
  go5(true); go5(true);
  ok('one at a time, for nothing, and all on the one day', gc.posters().length === 1 && gc.posters()[0].games === 2 && gc.cash === had && gc.week === day && gc.cars.length === 1);
  gc.enter(gc.posters()[0], null);
  const g2 = Career.load(shelf(), gc.text())!;
  ok('closing the page in one loses that round and no more', JSON.stringify(g2.games) === '[true,true,false]' && !!g2.missed?.games && g2.posters()[0].games === 3, g2.games);
  go5(true); go5(true);
  const handover = gc.eventOf(gc.posters()[0]), gr = startEvent(handover, { model: BIG_MONSTERS[0], paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (v) => botFor(handover, v, rollPersonality(new Rng(1)), 5) }, { seed: 1, show: { secs: 120, size: 1 }, store: shelf(), say: { push: () => {}, flash: () => {} } }), them = gr.w.racers.find((q) => q !== gr.me)!;
  ok('four rounds won are ten seconds', gr.w.held.get(them.id) === 10 && them.model.id === 'limousine');
  while (gr.w.time < 9) { gr.w.step(1 / 60, new Map(gr.controllers.map((q) => [q.carId, q.update(gr.w, 1 / 60)]))); gr.w.events = []; }
  ok('and nobody moves before their time', Math.hypot(them.vel.x, them.vel.y) < 0.2 && Math.hypot(gr.me.vel.x, gr.me.vel.y) > 3, [them.vel, gr.me.vel]);
  const end = go5(true), after = Career.load(shelf(), gc.text())!;
  ok('the last one is the job, the money and the limousine', !!end.job && end.prize === 50000 && gc.cars.some((o) => o.model.id === 'limousine') && after.rank === 'THE MINISTER' && after.week === day + 1 && !after.games && !after.posters().some((p) => p.games !== undefined));
  ok('which goes anywhere but behind a caravan', after.posters().every((p) => p.wants === 'tower' || after.entries(p).some((o) => o.model.id === 'limousine')));
  while (g2.games) { const p = g2.posters()[0]; g2.enter(p, null); g2.finish(p, null, 2, null); }
  ok('losing it is not the end of it', !g2.minister && g2.log[g2.log.length - 1].prize === 1000 && (g2.round === 5 || g2.posters()[0].games === 0));

  // a save from before there were leagues
  const old = JSON.parse(lc.text()); for (const k of ['start', 'season', 'tables', 'ended']) delete old[k]; old.week = 9;
  const ol = Career.load(shelf(), JSON.stringify(old))!;
  ok('an old save starts its first season now', ol.round === 0 && ol.season === 1 && ol.posters().length === Object.keys(ol.tables).length + 2 && ol.tables.bangers!.tier === 0);
  // the challenges: a medal is a place that pays its own way, the best one is kept, and no league hears of it
  const mc = Career.begin(shelf(), 8); mc.choose(1); mc.finish(mc.posters()[0], null, 1, null);
  const ch = mc.posters().find((p) => p.medals)!, silver = mc.finish(ch, mc.cars[0].key, 2, mc.cars[0].damage), none = mc.finish(ch, mc.cars[0].key, 4, mc.cars[0].damage);
  ok('silver pays half, nothing at all pays petrol, and neither scores', silver.prize === 125 && none.prize === 25 && !mc.tables.bangers!.points.You && silver.points === undefined, [silver, none]);
  mc.enter(ch, mc.cars[0]);
  const ml = Career.load(shelf(), mc.text())!;
  ok('the best medal is kept, and closing the page on one is no medal', ml.medals[ch.id] === 2 && ml.missed?.place === 4 && !!ml.missed.medal && !!ml.log[ml.log.length - 1].medal, ml.missed);
  for (const d of DISCIPLINES) for (const tier of CHALLENGES[d].keys()) { const x = Career.begin(shelf(), 4); x.choose(1); x.finish(x.posters()[0], null, 1, null); x.tables.offroad = { tier: 0, points: {} }; x.tables[d] = { tier, points: {} }; while (DISCIPLINES.filter((q) => x.tables[q])[x.week % Object.keys(x.tables).length] !== d) x.week++; ok(`${d} ${tier} has its challenge`, x.posters().some((p) => p === CHALLENGES[d][tier])); }

  // the top: winning a Ministry league brings the champion out, and beating them brings home what they drive, for good
  for (const d of DISCIPLINES) for (const p of DUELS[d]) {
    const x = Career.begin(shelf(), 4); x.choose(1); x.finish(x.posters()[0], null, 1, null); x.tables.offroad = { tier: 0, points: {} }; x.tables[d] = { tier: 3, points: {} };
    for (const other of DUELS[d]) if (other !== p) x.medals[other.id] = 1;
    for (let k = 0; k < ROUNDS; k++) { const p = x.leagueEvent(d)!, who = x.crew(p); ok(`${p.id}: everybody has something to drive`, who.every((r) => SUITS[p.wants].models.includes(r.model))); x.finish(p, null, 1, null, ['You', ...who.map((r) => r.name)]); }
    ok(`${d}: champion of the Ministry league`, x.crowns.includes(d) && x.tables[d]!.tier === 3 && x.rank === 'NATIONAL DISGRACE', [x.crowns, x.rank]);
    // they take it in turns to have one
    for (let k = 0; k < 3 && !x.posters().includes(p); k++) x.week++;
    ok(`${d}: the duel is on the board`, x.posters().includes(p));
    x.enter(p, null);
    if (p.program) { const n = x.night!.night; n.record([0, 1], new Set()); ok('first to two', !n.done && n.pitting && n.entrants.length === 2); n.record([1, 0], new Set()); n.record([0, 1], new Set()); ok('and that is that', n.done); }
    const y = Career.load(shelf(), x.text())!, won = p.program ? y.finishNight() : x.finish(p, null, 1, null), z = p.program ? y : x;
    ok(`${d}: won for good`, won.won?.model === p.against!.model && z.cars.some((c) => c.model === p.against!.model) && !z.posters().includes(p) && (z.scrap(z.cars.find((c) => z.keeps(c))!), z.cars.some((c) => z.keeps(c))), won);
    ok(`${d}: and it can be raced`, z.entries(d === 'bangers' ? NATIONAL : LEAGUES[d][d === 'tanks' ? 0 : 2].rounds[0]).some((c) => z.keeps(c)));
    z.cash = 5000; ok('a bigger place', z.move() && z.room.bays.length === 6 && !z.move() && Career.load(shelf(), z.text())!.room.bays.length === 6 && z.crowns.length === 1);
  }
  // the two that come of getting somewhere, one at a time, and not before
  const du = Career.begin(shelf(), 4), who = (tier: number) => { du.tables.monsters = { tier, points: {} }; return du.duel('monsters')?.id; };
  ok('Nora for National, Grandad for the Ministry, Barry for winning it', !who(1) && who(2) === 'noraduel' && who(3) === 'noraduel' && !!(du.medals.noraduel = 1) && !who(2) && who(3) === 'grandadduel' && !!(du.medals.grandadduel = 1) && !who(3) && !!du.crowns.push('monsters') && who(3) === 'barryduel');
  const shunt = new Night({ model: CAR_MODELS[0], color: '#fff', loadout: DEFAULT_LOADOUT }, 1, LEAGUES.bangers[3].final.program), stops: number[] = [];
  while (!shunt.done) { if (shunt.pitting) stops.push(shunt.idx); shunt.record([0, 1, 2, 3, 4, 5, 6, 7], new Set()); }
  ok('one visit to the pits in the Big Shunt', stops.join() === '3', stops);

  // everybody in every league, and room for them
  for (const d of DISCIPLINES) for (const [tier, l] of LEAGUES[d].entries()) for (const q of [...l.rounds, l.final]) { const p = q, c2 = Career.begin(shelf(), 4); c2.choose(1); c2.week = 2; c2.tables[d] = { tier, points: {} }; const n = c2.crew(p); ok(`${p.id} has a crew`, n.length >= 5 && new Set(n.map((q) => q.name)).size === n.length && n.every((q) => SUITS[p.wants].models.includes(q.model))); }

  // every event there is, for a couple of seconds
  again.cash = 5000; again.buy(0);
  const seen = new Set<string>();
  for (const tier of [0, 1, 2, 3]) for (let i = 0; i < 80; i++) { for (const d of DISCIPLINES) again.tables[d] = { tier: Math.min(tier, LEAGUES[d].length - 1), points: again.tables[d]?.points ?? {} }; const k = again.posters().findIndex((p) => p.def && !seen.has(p.id)); if (k < 0) { again.week++; if (again.round === 5) { again.start = again.week; again.season++; } continue; } seen.add(again.posters()[k].id); drive(again, k, false, 2); }
  const all = new Set(DISCIPLINES.flatMap((d) => [...LEAGUES[d].flatMap((l) => l.rounds), ...CHALLENGES[d]]).filter((p) => p.def).map((p) => p.id)), missed = [...all].filter((id) => !seen.has(id));
  ok('all of them seen', !missed.length, missed);
  ok('saved under its own name', !!store.get(CAREER_KEY));
  console.log(bad ? `${bad} things wrong` : `career: all fine (${store.get(CAREER_KEY)!.length} characters saved)`);
}
process.exitCode = bad ? 1 : 0;
