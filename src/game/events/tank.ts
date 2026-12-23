import { CarModel, RACING_TANK, TANK } from '../../sim/data';
import { PIT } from './derby';
import { EventDef, GREEN, Run } from './event';
import { FREESTYLE_PRACTICE } from './freestyle';
import { CIRCUIT, FIGURE8, OVAL, RALLYCROSS } from './race';
import { CRUSH_YARD, PROVING, RATTLESNAKE, TEST_YARD } from './yards';

/** Another event with a tank in it, and a word on how it steers */
const inTank = (def: EventDef, id: string, label: string, vehicle: CarModel = TANK, how = 'Steer with no pedal to turn on the spot. SPACE with steer stops the inside track'): EventDef => ({
  ...def, id, label, tone: 'practice', vehicle,
  intro: (run: Run) => { def.intro?.(run); run.say.push(how, GREEN); },
});

export const TANK_CRUSH: EventDef = { ...inTank(CRUSH_YARD, 'tankCrush', 'TANK: CRUSH YARD'), tone: 'main' };
export const TANK_YARD = inTank(TEST_YARD, 'tankYard', 'TEST YARD');
export const TANK_SHOW = inTank(FREESTYLE_PRACTICE, 'tankShow', 'STADIUM');
export const TANK_PIT = inTank(PIT, 'tankPit', 'THE PIT');
export const TANK_8 = inTank(FIGURE8, 'tank8', 'FIGURE 8');
export const TANK_DESERT = inTank(RATTLESNAKE, 'tankDesert', 'RATTLESNAKE RUN');

const inRacer = (def: EventDef, id: string, label: string) => inTank(def, id, label, RACING_TANK, 'Turn in with the power on and hold the slide. SPACE as well swings it right round');

/** The races are the ordinary ones, against cars */
export const RACER_YARD = inRacer(TEST_YARD, 'racerYard', 'TEST YARD');
export const RACER_CIRCUIT = inRacer(CIRCUIT, 'racerCircuit', 'TEST CIRCUIT');
export const RACER_OVAL = inRacer(OVAL, 'racerOval', 'OVAL');
export const RACER_RALLYCROSS = inRacer(RALLYCROSS, 'racerRallycross', 'RALLYCROSS');
export const RACER_CRUSH = inRacer(CRUSH_YARD, 'racerCrush', 'CRUSH YARD');
export const RACER_DESERT = inRacer(RATTLESNAKE, 'racerDesert', 'RATTLESNAKE RUN');
export const RACER_PROVING: EventDef = { ...inRacer(PROVING, 'racerProving', 'RACING TANK: PROVING GROUND'), tone: 'main' };
export const TANK_PROVING = inTank(PROVING, 'tankProving', 'PROVING GROUND');
