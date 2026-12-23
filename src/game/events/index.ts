import { PIT, TRUCK_PIT } from './derby';
import type { EventDef } from './event';
import { FREESTYLE, FREESTYLE_PRACTICE } from './freestyle';
import { BIG_JUMP } from './jump';
import { CIRCUIT, DESERT_RACE, FIGURE8, OVAL, RALLYCROSS } from './race';
import { TRUCK_SPRINT } from './sprint';
import { TANK_8, TANK_CRUSH, TANK_DESERT, TANK_PIT, TANK_SHOW, TANK_YARD } from './tank';
import { CRUSH_YARD, DESERT_LOOP, RATTLESNAKE, TEST_YARD } from './yards';

/** Every event, in the rows the menu shows them in */
export const MENU: EventDef[][] = [
  [FREESTYLE, FREESTYLE_PRACTICE, BIG_JUMP, TRUCK_SPRINT, CRUSH_YARD, TRUCK_PIT],
  [TANK_CRUSH, TANK_YARD, TANK_SHOW, TANK_PIT, TANK_8, TANK_DESERT],
  [RATTLESNAKE, DESERT_RACE, DESERT_LOOP],
  [TEST_YARD, CIRCUIT, FIGURE8, OVAL, RALLYCROSS, PIT],
];
