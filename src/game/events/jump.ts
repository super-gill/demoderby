import { JUMP_LIP, JUMP_ZONE, bigJump, jumpSafe } from '../../sim/arena';
import { MONSTER_TRUCK } from '../../sim/data';
import { JumpTry } from '../../sim/events';
import { RaceProfile } from '../ai/race';
import { EventDef, GREEN, RED, WHITE, YELLOW, scrapNews } from './event';
import { headline, row } from './results';

const FIRST_CARS = 6, MISSES = 3;
/** so far: how many cars are out there, misses, and the best cleared */
const start = () => ({ cars: FIRST_CARS, misses: 0, best: 0, far: 0 });
let jump = start();

/** Three misses and it is over; clear them and more cars go in */
export const BIG_JUMP: EventDef = {
  id: 'jump', label: 'BIG JUMP', tone: 'main', mode: 'event', arena: ({ size }) => bigJump(jump.cars, size, 1), vehicle: MONSTER_TRUCK, ai: RaceProfile,
  hint: 'R rights it once it stops · T tune · Z/X zoom · Esc menu',
  fresh: () => { jump = start(); },
  setup: ({ w, me }) => { w.event = new JumpTry(w, me, jump.cars, JUMP_LIP, jumpSafe(jump.cars) - 1.5, JUMP_ZONE + 1.5); w.countdown = 1; },
  intro: ({ say }) => { const left = MISSES - jump.misses; say.push(`${jump.cars} CARS. ${left} ${left === 1 ? 'MISS' : 'MISSES'} LEFT. Land on the far ramp`, YELLOW); },
  news: scrapNews,
  ended: ({ w, say }) => {
    const r = (w.event as JumpTry).result!;
    say.flash(r.why, 2.3, r.clear ? GREEN : RED);
    if (r.dist) say.push(`${r.dist.toFixed(0)} m, took off at ${Math.round(r.launch * 3.6)} km/h`, WHITE);
  },
  results: ({ w, store }) => {
    const t = w.event as JumpTry, r = t.result!;
    if (r.clear) { jump.best = t.cars; jump.far = Math.max(jump.far, r.dist); jump.cars += t.cars < 12 ? 2 : 1; } else jump.misses++;
    if (jump.misses < MISSES) return 'again';
    const key = 'demoderby.jump.best', best = +(store.get(key) ?? 0) || 0, { best: cleared, far } = jump;
    if (cleared > best) store.set(key, String(cleared));
    jump = start();
    return {
      title: cleared > best ? 'NEW RECORD' : 'THREE MISSES',
      table: headline('Cars cleared', cleared) + row('', 'Longest clean jump', `${far.toFixed(0)} m`) + row('', 'Record', `${Math.max(best, cleared)} cars`),
    };
  },
};
