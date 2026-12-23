import { SPRINT, sprintTrack } from '../../sim/arena';
import { Car } from '../../sim/car';
import { DRIVER_NAMES, MONSTER_TRUCK } from '../../sim/data';
import { Sprint } from '../../sim/events';
import { RaceProfile } from '../ai/race';
import { TruckRacer } from '../ai/truck';
import { EventDef, GREEN, RED, YELLOW, scrapNews } from './event';
import { MINE, head, row } from './results';
import { otherPaints } from './start';

/** the knockout: which round, and how good each round's opponent is */
const ROUNDS = ['QUARTER FINAL', 'SEMI FINAL', 'FINAL'], SKILL = [0, 0.4, 1];
let round = 0;

export const TRUCK_SPRINT: EventDef = {
  id: 'sprint', label: 'SIDE BY SIDE SPRINT', tone: 'main', mode: 'event', arena: ({ size }) => sprintTrack(size, 1), vehicle: MONSTER_TRUCK, ai: RaceProfile,
  hint: 'R rights it once it stops · T tune · Z/X zoom · Esc menu',
  fresh: () => { round = 0; },
  setup: ({ w, rng, seed, paint, controllers }) => {
    const s = w.arena.spawns[1], rival = new Car(MONSTER_TRUCK, rng.pick(DRIVER_NAMES), rng.pick(otherPaints(paint)), rng.int(10, 98), s.p, s.angle);
    w.cars.push(rival);
    controllers.push(new TruckRacer(rival.id, seed, SKILL[round], Math.sign(s.p.y)));
    w.event = new Sprint(w, SPRINT.postX, SPRINT.postY, SPRINT.startX + 4);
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
    const rows = w.cars.filter((c) => c.truck).sort((a, b) => (times.get(a.id) ?? 999) - (times.get(b.id) ?? 999));
    const title = champion ? 'SPRINT CHAMPION!' : won ? `THROUGH TO THE ${ROUNDS[round + 1]}` : `KNOCKED OUT: ${ROUNDS[round]}`;
    round = won && !champion ? round + 1 : 0;
    return {
      title, again: champion ? 'DEFEND THE TITLE' : won ? 'NEXT ROUND' : 'START AGAIN',
      table: head('Driver', 'Time') + rows.map((c) => row(c.isPlayer ? MINE : '', c.name, times.has(c.id) ? times.get(c.id)!.toFixed(2) + 's' : 'Did not finish')).join(''),
    };
  },
};
