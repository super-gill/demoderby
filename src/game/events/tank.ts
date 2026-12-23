import { TANK } from '../../sim/data';
import { PIT } from './derby';
import { EventDef, GREEN, Run } from './event';
import { FREESTYLE_PRACTICE } from './freestyle';
import { FIGURE8 } from './race';
import { CRUSH_YARD, RATTLESNAKE, TEST_YARD } from './yards';

/** Another event with the tank in it, and a word on how it steers */
const inTank = (def: EventDef, id: string, label: string): EventDef => ({
  ...def, id, label, tone: 'practice', vehicle: TANK,
  intro: (run: Run) => { def.intro?.(run); run.say.push('Steer with no pedal to turn on the spot. SPACE with steer stops the inside track', GREEN); },
});

export const TANK_CRUSH: EventDef = { ...inTank(CRUSH_YARD, 'tankCrush', 'TANK: CRUSH YARD'), tone: 'main' };
export const TANK_YARD = inTank(TEST_YARD, 'tankYard', 'TEST YARD');
export const TANK_SHOW = inTank(FREESTYLE_PRACTICE, 'tankShow', 'STADIUM');
export const TANK_PIT = inTank(PIT, 'tankPit', 'THE PIT');
export const TANK_8 = inTank(FIGURE8, 'tank8', 'FIGURE 8');
export const TANK_DESERT = inTank(RATTLESNAKE, 'tankDesert', 'RATTLESNAKE RUN');
