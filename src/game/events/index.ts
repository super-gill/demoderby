import type { CarModel } from '../../sim/data';
import { kindOf } from '../../sim/garage';
import { PIT } from './derby';
import type { EventDef } from './event';
import { FREESTYLE, FREESTYLE_PRACTICE } from './freestyle';
import { BIG_JUMP } from './jump';
import { CIRCUIT, DESERT_RACE, FIGURE8, OVAL, RALLYCROSS, TANK_RACE } from './race';
import { TRUCK_SPRINT } from './sprint';
import { CARAVAN_8, CARAVAN_OVAL, TOW_YARD } from './tow';
import { CRUSH_YARD, DESERT_LOOP, PROVING, RATTLESNAKE, TEST_YARD } from './yards';

/** Every event, under the headings the menu shows them by */
export const MENU: { title: string; events: EventDef[] }[] = [
  { title: 'RACES', events: [FIGURE8, OVAL, RALLYCROSS, CIRCUIT, DESERT_RACE, CARAVAN_8, CARAVAN_OVAL, TANK_RACE] },
  { title: 'SHOWS AND SMASHES', events: [PIT, FREESTYLE, BIG_JUMP, TRUCK_SPRINT] },
  { title: 'AGAINST THE CLOCK', events: [RATTLESNAKE] },
  { title: 'PLAY ABOUT', events: [TEST_YARD, CRUSH_YARD, FREESTYLE_PRACTICE, DESERT_LOOP, PROVING, TOW_YARD] },
];
export const suits = (def: EventDef, m: CarModel) => !def.suits || def.suits.includes(kindOf(m));
