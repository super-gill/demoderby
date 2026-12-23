import { PIT, TRUCK_PIT } from './derby';
import type { EventDef } from './event';
import { FREESTYLE, FREESTYLE_PRACTICE } from './freestyle';
import { BIG_JUMP } from './jump';
import { CIRCUIT, DESERT_RACE, FIGURE8, OVAL, RALLYCROSS } from './race';
import { TRUCK_SPRINT } from './sprint';
import { TANK_8, TANK_CRUSH, TANK_DESERT, TANK_PIT, TANK_SHOW, TANK_YARD } from './tank';
import { CARAVAN_8, CARAVAN_OVAL, TOW_BIG, TOW_YARD } from './tow';
import { CRUSH_YARD, DESERT_LOOP, RATTLESNAKE, TEST_YARD } from './yards';

/** Every event, in the rows the menu shows them in */
export const MENU: EventDef[][] = [
  [FREESTYLE, FREESTYLE_PRACTICE, BIG_JUMP, TRUCK_SPRINT, CRUSH_YARD, TRUCK_PIT],
  [CARAVAN_8, CARAVAN_OVAL, TOW_YARD, TOW_BIG],
  [TANK_CRUSH, TANK_YARD, TANK_SHOW, TANK_PIT, TANK_8, TANK_DESERT],
  [RATTLESNAKE, DESERT_RACE, DESERT_LOOP],
  [TEST_YARD, CIRCUIT, FIGURE8, OVAL, RALLYCROSS, PIT],
];
