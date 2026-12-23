import { figureEight, grid, oval, rallycross, testCircuit } from '../../sim/arena';
import { BAJA_BUG, BUGGY, RACING_TANK, STADIUM_TRUCK, TROPHY_TRUCK, TRUGGY } from '../../sim/data';
import { provingGround } from '../../sim/proving';
import { rattlesnakeRun } from '../../sim/rattlesnake';
import { Figure8Profile, RaceProfile } from '../ai/race';
import { RoughProfile } from '../ai/rough';
import { EventDef, WHITE } from './event';
import { raceResults } from './results';

/** What every race has in common. Laps aim for two to three minutes */
const RACE = {
  mode: 'track', rivals: { count: 7 }, ai: RaceProfile, reset: 'track', spectate: true,
  hint: 'R back on track · T tune · Z/X zoom · Esc menu',
  intro: ({ w, say }) => say.push(`${w.arena.name.toUpperCase()}: ${w.raceLaps} LAPS. GO ON GREEN`, WHITE),
  results: raceResults,
} satisfies Partial<EventDef>;

export const CIRCUIT: EventDef = { ...RACE, id: 'circuit', label: 'TEST CIRCUIT', arena: () => testCircuit(1), laps: 6 };
export const FIGURE8: EventDef = { ...RACE, id: 'figure8', label: 'FIGURE 8', arena: () => figureEight(1), laps: 5, ai: Figure8Profile };
export const OVAL: EventDef = { ...RACE, id: 'oval', label: 'OVAL', arena: () => oval(1), laps: 6 };
export const RALLYCROSS: EventDef = { ...RACE, id: 'rallycross', label: 'RALLYCROSS', arena: () => rallycross(1), laps: 4 };

/** how good each rival in the desert race is, quickest first */
const SKILL = [0.95, 0.8, 0.6, 0.4, 0.2];
export const DESERT_RACE: EventDef = {
  ...RACE, id: 'baja', label: 'RATTLESNAKE RUN: RACE', tone: 'main',
  arena: () => { const a = rattlesnakeRun(1); a.spawns = grid(a.centerline!, a.trackWidth!); return a; },
  laps: 2, suits: ['offroad', 'monster'], chase: true, ai: RoughProfile,
  // a mixed field, the quickest at the front, with you in the middle of them
  rivals: { count: SKILL.length, models: [TROPHY_TRUCK, TRUGGY, STADIUM_TRUCK, BUGGY, BAJA_BUG], driver: (i) => ({ skill: SKILL[i] }), playerSlot: 3 },
  // it is a long course: once you are home there is no waiting for the last of them
  tick: ({ w, me }) => { if (me.finished && w.time - me.finishTime > 5) w.finished = true; },
};

/** Racing tanks, all the same, on the course laid out for them */
export const TANK_RACE: EventDef = {
  ...DESERT_RACE, id: 'tankRace', label: 'RACING TANKS: RACE FIVE RIVALS',
  arena: () => { const a = provingGround(1); a.spawns = grid(a.centerline!, a.trackWidth!, Infinity, 6, 5.5); return a; },
  laps: 3, suits: ['tank', 'offroad', 'monster'],
  rivals: { count: SKILL.length, models: [RACING_TANK], driver: (i) => ({ skill: SKILL[i] }), playerSlot: 3 },
};
