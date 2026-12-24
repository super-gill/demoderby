import { rollPersonality } from '../src/game/ai/personality';
import { showFor } from '../src/game/events/freestyle';
import { othersAt } from '../src/game/events/judged';
import { TIPTOE } from '../src/game/events/challenges';
import { BIG_JUMP, jumpFrom } from '../src/game/events/jump';
import { CRUSH, DOME } from '../src/game/events/places';
import { SPRINT_RACE } from '../src/game/events/sprint';
import { startEvent } from '../src/game/events/start';
import { CRUSH_SHOW, DOME_SHOW } from '../src/game/events/freestyle';
import { BIG_MONSTERS } from '../src/sim/data';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';
import { botFor } from './bots';

/**
 * Are the scores the rivals are given fair? What a simple computer driver really gets in each truck, next to what the rivals of
 * each league are said to have got.
 *   node checks/go.mjs shows [crush|dome|tiptoe|jump|claims] [runs]
 */
const [, , only = 'all', n = '6', which = ''] = process.argv, say = { push: () => {}, flash: () => {} }, store = { get: () => null, set: () => {} };
const said = (a: number[]) => { const s = [...a].sort((x, y) => x - y), q = (k: number) => s[Math.min(s.length - 1, Math.floor(k * s.length))]; return `middle ${q(0.5).toFixed(0)}, from ${s[0].toFixed(0)} to ${s[s.length - 1].toFixed(0)}`; };
for (const [id, def] of [['crush', showFor(CRUSH, 60, CRUSH_SHOW)], ['dome', showFor(DOME, 60, DOME_SHOW)]] as const) if (only === 'all' || only === id) for (const skill of which ? [+which] : [0.4, 0.9]) {
  const all: number[] = [];
  console.log(`${id}, a driver at ${skill}: ` + BIG_MONSTERS.map((model) => {
    const got = Array.from({ length: +n }, (_, k) => {
      const run = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => botFor(def, c, rollPersonality(new Rng(k), { skill }), k + 1) }, { seed: k + 1, show: { secs: 60, size: 1 }, store, say });
      while (!run.w.finished && run.w.time < 80) { run.w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(run.w, 1 / 60)]))); run.w.events = []; }
      return run.w.show!.score;
    });
    all.push(...got);
    return `${model.name} ${(got.reduce((a, b) => a + b) / got.length).toFixed(0)}`;
  }).join(', ') + `. ${said(all)}`);
}
if (only === 'all' || only === 'tiptoe') for (const skill of [0.4, 0.9]) console.log(`tiptoe, a driver at ${skill}: ` + BIG_MONSTERS.map((model) => `${model.name} ${Array.from({ length: +n }, (_, k) => {
  const run = startEvent(TIPTOE, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => botFor(TIPTOE, c, rollPersonality(new Rng(k), { skill }), k + 1) }, { seed: k + 1, show: { secs: 60, size: 1 }, store, say });
  while (!run.w.finished && run.w.time < 200) { run.w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(run.w, 1 / 60)]))); run.w.events = []; }
  return TIPTOE.judged!.say(TIPTOE.judged!.mine(run));
}).join(' ')}`).join(', '));
if (only === 'all' || only === 'jump') for (const skill of [0.4, 0.9]) console.log(`jump, a driver at ${skill}: ` + BIG_MONSTERS.map((model) => {
  BIG_JUMP.fresh!();
  for (let k = 1; ; k++) {
    const run = startEvent(BIG_JUMP, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => botFor(BIG_JUMP, c, rollPersonality(new Rng(k), { skill }), k) }, { seed: k, show: { secs: 60, size: 1 }, store, say });
    while (!run.w.finished && run.w.time < 40) { run.w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(run.w, 1 / 60)]))); run.w.events = []; }
    if (BIG_JUMP.results!(run) !== 'again') return `${model.name} ${BIG_JUMP.judged!.say(BIG_JUMP.judged!.mine(run))} in ${k} goes`;
  }
}).join('; '));
if (only === 'all' || only === 'claims') for (const [league, lo, hi, level] of [['Local', 0.5, 0.88, 0.8], ['Regional', 0.68, 0.96, 0.92], ['National', 0.78, 0.98, 0.96], ['Ministry', 0.86, 1, 1]] as const) for (const [what, j] of [['crush', showFor(CRUSH, 60, CRUSH_SHOW).judged!], ['dome', showFor(DOME, 60, DOME_SHOW).judged!], ['tiptoe', TIPTOE.judged!], ['jump', BIG_JUMP.judged!], ['jump from 12', jumpFrom(12).judged!], ['sprint', SPRINT_RACE.judged!]] as const) {
  const rng = new Rng(5), who = [hi, lo, ...Array.from({ length: 5 }, () => rng.range(lo, hi))].map((skill, i) => ({ name: String(i), model: BIG_MONSTERS[0], pers: rollPersonality(rng, { skill }) })), days = Array.from({ length: 200 }, () => othersAt(j, who, level, rng));
  const mid = (k: number) => days.map((d) => d[k].score).sort((a, b) => a - b)[100];
  console.log(`${league} ${what}: usually 1st with ${j.say(mid(0))}, 2nd ${j.say(mid(1))}, 4th ${j.say(mid(3))}, last ${j.say(mid(6))}`);
}
