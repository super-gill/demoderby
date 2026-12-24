import { SPRINT, sprintTrack } from '../../sim/arena';
import { Car } from '../../sim/car';
import { CAR_MODELS, CarModel, DRIVER_NAMES } from '../../sim/data';
import type { Loadout } from '../../sim/damage';
import { Sprint } from '../../sim/events';
import { RaceProfile } from '../ai/race';
import { TruckRacer } from '../ai/truck';
import { EventDef, GREEN, Judged, RED, Run, YELLOW, scrapNews } from './event';
import { MINE, head, row } from './results';
import { handlingOf, otherPaints } from './start';

/** the knockout: which round, and how good each round's opponent is */
const ROUNDS = ['QUARTER FINAL', 'SEMI FINAL', 'FINAL'], SKILL = [0, 0.4, 1];
let round = 0;

/** somebody against the player, in the other lane. `skill` is how good, 0 to 1 */
function against({ w, seed, controllers }: Run, model: CarModel, name: string, color: string, number: number, skill: number, loadout?: Loadout) {
  const s = w.arena.spawns[1], rival = new Car(model, name, color, number, s.p, s.angle, loadout, loadout && handlingOf(model, loadout));
  w.cars.push(rival);
  controllers.push(new TruckRacer(rival.id, seed, skill, Math.sign(s.p.y)));
  w.event = new Sprint(w, SPRINT.postX, SPRINT.postY, SPRINT.startX + 4);
}
/** what it is worth to be home in that time, or not at all */
const HOME = (t: number | undefined) => (t === undefined ? -Infinity : -t);
const CLOCK: Judged = {
  what: 'Time',
  mine: ({ w, me }) => HOME((w.event as Sprint).times.get(me.id)),
  seen: ({ w }, name) => { const c = w.racers.find((q) => !q.isPlayer && q.name === name); return c && HOME((w.event as Sprint).times.get(c.id)); },
  theirs: (skill, rng) => -(30 - 4.6 * skill + (rng.next() + rng.next() - 1) * 1.1 + (rng.next() < 0.22 * (1 - skill) ? 3 + rng.next() * 6 : 0)),
  say: (n) => `${(-n).toFixed(2)}s`,
};

export const SPRINT_RACE: EventDef = {
  id: 'sprint', label: 'SIDE BY SIDE SPRINT', mode: 'event', arena: ({ size }) => sprintTrack(size, 1), rivals: { count: 0 }, ai: RaceProfile,
  hint: 'R rights it once it stops · T tune · Z/X zoom · Esc menu',
  fresh: () => { round = 0; },
  judged: CLOCK,
  setup: (run) => {
    const { def, rng, paint } = run;
    against(run, rng.pick(def.rivals!.models ?? CAR_MODELS), rng.pick(DRIVER_NAMES), rng.pick(otherPaints(paint)), rng.int(10, 98), SKILL[round]);
  },
  intro: ({ say }) => say.push(`${ROUNDS[round]}: out, right around the tyres, and back over the line`, YELLOW),
  news: (e, run) => {
    if (e.t !== 'finish') return scrapNews(e, run);
    const won = e.car === run.me.id;
    if (e.pos === 1) run.say.flash(won ? 'YOU WIN!' : 'BEATEN', 2.5, won ? GREEN : RED);
    return true;
  },
  results: ({ w, me }) => {
    const { winner, times } = w.event as Sprint, won = winner === me, champion = won && round === ROUNDS.length - 1;
    const rows = w.racers.sort((a, b) => (times.get(a.id) ?? 999) - (times.get(b.id) ?? 999));
    const title = champion ? 'SPRINT CHAMPION!' : won ? `THROUGH TO THE ${ROUNDS[round + 1]}` : `KNOCKED OUT: ${ROUNDS[round]}`;
    round = won && !champion ? round + 1 : 0;
    return {
      title, again: champion ? 'DEFEND THE TITLE' : won ? 'NEXT ROUND' : 'START AGAIN',
      table: head('Driver', 'Time') + rows.map((c) => row(c.isPlayer ? MINE : '', c.name, times.has(c.id) ? times.get(c.id)!.toFixed(2) + 's' : 'Did not finish')).join(''),
    };
  },
};

/** One heat of it against somebody in particular */
export const heatAgainst = (r: { name: string; model: CarModel; color: string; number: number; loadout: Loadout; pers?: { skill: number } }, level: number, called: string): EventDef => ({
  ...SPRINT_RACE,
  setup: (run) => against(run, r.model, r.name, r.color, r.number, Math.min(1, (r.pers?.skill ?? 0.5) * level), r.loadout),
  intro: ({ say }) => { say.push(called, YELLOW); say.push(`In the other lane: ${r.name}, ${r.model.name}`); },
});
