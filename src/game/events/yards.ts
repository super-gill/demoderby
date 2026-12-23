import { crushYard, testYard } from '../../sim/arena';
import { MONSTER_TRUCK, TROPHY_TRUCK } from '../../sim/data';
import { desertLoop } from '../../sim/desert';
import { provingGround } from '../../sim/proving';
import { rattlesnakeRun } from '../../sim/rattlesnake';
import { DerbyProfile } from '../ai/derby';
import { EventDef, GREEN, YELLOW } from './event';

/** Places to drive about in: no rules, no end, and R makes it as new */
const YARD = { mode: 'sandbox', ai: DerbyProfile, reset: 'repair' } satisfies Partial<EventDef>;

export const TEST_YARD: EventDef = {
  ...YARD, id: 'yard', label: 'TEST YARD', arena: () => testYard(1), rivals: { count: 5, driver: () => ({ aggression: 0.5 }), parked: true }, one: 'wake',
  hint: 'L diff · R repair or flip · 1 wake/park cars · T tune · Esc menu',
  intro: ({ say }) => { say.push('The ramp by the top fence rolls it. Press 1 to wake the others', YELLOW); say.push('L changes the diff', GREEN); },
};

export const CRUSH_YARD: EventDef = {
  ...YARD, id: 'crush', label: 'CRUSH YARD', tone: 'practice', arena: () => crushYard(1), vehicle: MONSTER_TRUCK, one: 'fresh',
  hint: 'R repair and reset · 1 fresh cars · T tune · Z/X zoom · Esc menu',
  intro: ({ say }) => say.push('Drive over things. 1 brings in fresh cars', YELLOW),
};

const DESERT = {
  ...YARD, vehicle: TROPHY_TRUCK, chase: true, wreckedHint: 'Press R for a fresh truck',
  hint: 'R flip it upright, or back on course if stuck · T tune · Z/X zoom · Esc menu',
} satisfies Partial<EventDef>;
const camera = 'CHASE CAMERA: move the mouse to look around, V to change';

export const RATTLESNAKE: EventDef = {
  ...DESERT, id: 'rattlesnake', label: 'TROPHY TRUCK: RATTLESNAKE RUN', tone: 'main', arena: () => rattlesnakeRun(1),
  intro: ({ say }) => { say.push('The clock starts at the line. Six sections, each with its own rhythm to find', YELLOW); say.push(camera, GREEN); },
};
export const DESERT_LOOP: EventDef = {
  ...DESERT, id: 'desert', label: 'DESERT TEST LOOP', tone: 'practice', arena: () => desertLoop(1),
  intro: ({ say }) => { say.push('Follow the flags. Find the speed that floats the whoops, and lift where a jump would throw you too far', YELLOW); say.push(camera, GREEN); },
};
export const PROVING: EventDef = {
  ...DESERT, id: 'proving', label: 'PROVING GROUND', tone: 'practice', arena: () => provingGround(1),
  intro: ({ say }) => { say.push('Hit the water flat out and it holds you up. Slow down in it and you sink', YELLOW); say.push(camera, GREEN); },
};

/** The same course in Big Doris */
export const TRUCK_PROVING: EventDef = { ...PROVING, id: 'truckProving', vehicle: MONSTER_TRUCK };
