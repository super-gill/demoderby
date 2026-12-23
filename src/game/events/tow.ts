import { testYard } from '../../sim/arena';
import { CARAVAN, MONSTER_TRUCK } from '../../sim/data';
import { DerbyProfile } from '../ai/derby';
import { EventDef, GREEN, YELLOW } from './event';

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
