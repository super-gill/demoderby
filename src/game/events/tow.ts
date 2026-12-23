import { figureEight, oval, testYard } from '../../sim/arena';
import { CARAVAN, MONSTER_TRUCK } from '../../sim/data';
import { DerbyProfile } from '../ai/derby';
import { Figure8Profile, RaceProfile } from '../ai/race';
import { EventDef, GREEN, WHITE, YELLOW } from './event';
import { caravanResults } from './results';

/** the test yard, with everybody spread out enough to have a caravan behind them */
const yard = () => {
  const a = testYard(1);
  a.spawns = [
    { p: { x: -36, y: 10 }, angle: 0 }, { p: { x: 20, y: 12 }, angle: Math.PI }, { p: { x: 45, y: -8 }, angle: -Math.PI / 2 },
    { p: { x: 20, y: -14 }, angle: 0 }, { p: { x: -22, y: -14 }, angle: Math.PI }, { p: { x: -6, y: 22 }, angle: 0 },
  ];
  return a;
};
const TOW = {
  mode: 'sandbox', ai: DerbyProfile, reset: 'repair', arena: yard, tow: CARAVAN, one: 'wake', chase: true,
  rivals: { count: 5, driver: () => ({ aggression: 0.5 }), parked: true },
  hint: 'R new car and caravan · 1 wake/park the others · T tune · Esc menu',
  intro: ({ say }) => { say.push('Everybody has a caravan on. 1 wakes the others and they come for yours', YELLOW); say.push('R gets you a new one', GREEN); },
} satisfies Partial<EventDef>;

export const TOW_YARD: EventDef = { ...TOW, id: 'tow', label: 'TOW A CARAVAN', tone: 'main' };
export const TOW_BIG: EventDef = { ...TOW, id: 'towbig', label: 'BIG DORIS WITH A CARAVAN', tone: 'practice', vehicle: MONSTER_TRUCK };

/** Towing races: bring your caravan home, or whatever is left of it. Lose it and you can go on, but behind everyone who has not */
const CARAVANS = {
  mode: 'track', rivals: { count: 5, driver: (i) => ({ aggression: [0.95, 0.6, 0.9, 0.7, 0.85][i], caution: [0.1, 0.4, 0.2, 0.3, 0.15][i] }) }, tow: CARAVAN, reset: 'track', spectate: true, chase: true, results: caravanResults,
  hint: 'R back on track · V camera · T tune · Esc menu',
  setup: ({ w }) => { w.mustTow = true; },
  intro: ({ w, say }) => { say.push(`CARAVAN RACE: ${w.raceLaps} LAPS. THE CHASSIS IS ENOUGH, BUT BRING IT HOME`, WHITE); say.push('Lose the hitch and you rank behind everyone still towing', YELLOW); },
} satisfies Partial<EventDef>;
export const CARAVAN_8: EventDef = { ...CARAVANS, id: 'caravan8', label: 'CARAVAN RACE: FIGURE 8', tone: 'main', arena: () => figureEight(1), laps: 4, ai: Figure8Profile };
export const CARAVAN_OVAL: EventDef = { ...CARAVANS, id: 'caravanoval', label: 'CARAVAN RACE: OVAL', tone: 'main', arena: () => oval(1), laps: 5, ai: RaceProfile };
