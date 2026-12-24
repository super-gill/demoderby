import { JUMP_LIP, JUMP_ZONE, bigJump, jumpSafe } from '../../sim/arena';
import type { Car } from '../../sim/car';
import { JumpTry } from '../../sim/events';
import type { World } from '../../sim/world';
import { RaceProfile } from '../ai/race';
import { EventDef, GREEN, Judged, RED, Run, WHITE, YELLOW, scrapNews } from './event';
import { headline, row } from './results';

const FIRST_CARS = 6, MISSES = 3;
/** so far: how many cars are out there, misses, and the best cleared */
const start = (cars = FIRST_CARS) => ({ cars, misses: 0, best: 0, far: 0 });
let jump = start();
/** how the last one ended, for whoever is keeping score */
let ended = start();
/** what a go is worth: the cars, and then how far it was */
const worth = (cars: number, far: number) => (cars ? cars + Math.min(far, 99) / 100 : 0);
/** what is out there each time, starting from six */
const LADDER = [6, 8, 10, 12, 13, 14, 15, 16];

const CARS: Judged = {
  what: 'Cars cleared',
  mine: () => worth(ended.best, ended.far),
  theirs: (skill, rng) => { const k = Math.floor(-0.6 + skill * 5.4 + (rng.next() + rng.next() - 1) * 1.6), cars = LADDER[Math.min(k, LADDER.length - 1)] ?? 0; return worth(cars, 9 + cars * 2.6 + rng.next() * 6); },
  say: (n) => (n < 1 ? 'None' : `${Math.floor(n)}, ${Math.round((n % 1) * 100)} m`),
};

export const jumpOver = (w: World, me: Car, cars: number) => new JumpTry(w, me, cars, JUMP_LIP, jumpSafe(cars) - 1.5, JUMP_ZONE + 1.5);

/** Three misses and it is over; clear them and more cars go in */
export const BIG_JUMP: EventDef = {
  id: 'jump', label: 'BIG JUMP', mode: 'event', arena: ({ size }) => bigJump(jump.cars, size, 1), ai: RaceProfile,
  hint: 'R rights it once it stops · T tune · Z/X zoom · Esc menu',
  judged: CARS,
  fresh: () => { jump = start(); },
  setup: ({ w, me }) => { w.event = jumpOver(w, me, jump.cars); w.countdown = 1; },
  intro: ({ say }) => { const left = MISSES - jump.misses; say.push(`${jump.cars} CARS. ${left} ${left === 1 ? 'MISS' : 'MISSES'} LEFT. Land on the far ramp`, YELLOW); },
  news: scrapNews,
  ended: ({ w, say }) => {
    const r = (w.event as JumpTry).result!;
    say.flash(r.why, 2.3, r.clear ? GREEN : RED);
    if (r.dist) say.push(`${r.dist.toFixed(0)} m, took off at ${Math.round(r.launch * 3.6)} km/h`, WHITE);
  },
  results: ({ w, me, store }: Run) => {
    const t = w.event as JumpTry, r = t.result ?? { clear: false, dist: 0, launch: 0, why: '' };
    if (r.clear) { jump.best = t.cars; jump.far = Math.max(jump.far, r.dist); jump.cars += t.cars < 12 ? 2 : 1; } else jump.misses++;
    // (nothing left to have another go with, or it was walked out of)
    if (jump.misses < MISSES && !me.wrecked && !me.left) return 'again';
    ended = jump;
    const key = 'demoderby.jump.best', best = +(store.get(key) ?? 0) || 0, { best: cleared, far } = jump;
    if (cleared > best) store.set(key, String(cleared));
    jump = start();
    return {
      title: cleared > best ? 'NEW RECORD' : ended.misses < MISSES ? 'BROKE IT' : 'THREE MISSES',
      table: headline('Cars cleared', cleared) + row('', 'Longest clean jump', `${far.toFixed(0)} m`) + row('', 'Record', `${Math.max(best, cleared)} cars`),
    };
  },
};

/** The same, for people who would only yawn at six. Whoever cannot clear the first lot has cleared nothing */
export const jumpFrom = (cars: number): EventDef => ({
  ...BIG_JUMP, id: `jump-${cars}`, fresh: () => { jump = start(cars); },
  judged: { ...CARS, theirs: (skill, rng) => { const n = CARS.theirs(skill, rng); return n < cars ? 0 : n; } },
});
