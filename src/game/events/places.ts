import { Arena, bigJump, bowl, cloverleaf, crushYard, figureEight, oval, rallycross, sprintTrack, stadium, testCircuit, testYard } from '../../sim/arena';
import { campsite } from '../../sim/campsite';
import { desertLoop } from '../../sim/desert';
import { provingGround } from '../../sim/proving';
import { quarryPit, sandQuarry } from '../../sim/quarry';
import { rattlesnakeRun } from '../../sim/rattlesnake';
import { shortCourse } from '../../sim/shortcourse';
import type { ShowSettings } from './event';

/** Somewhere to drive. Any vehicle can go to any of them, and any game that has what it needs there can be played on it */
export interface Place {
  id: string;
  title: string;
  /** what is there, in the menu */
  blurb: string;
  arena(show: ShowSettings): Arena;
  /** laps of a race on it, and with a caravan on. Left out, there is no track here to race round */
  laps?: number; towLaps?: number;
  /** the track crosses itself, so drivers have to look out for each other in the middle */
  crosses?: boolean;
  /** too big or too fast to drive from above: starts in the chase camera */
  chase?: boolean;
  /** what it says to somebody just driving about */
  tip: string;
}

export const YARD: Place = { id: 'yard', title: 'TEST YARD', blurb: 'Open dirt, a slalom, a ramp that rolls you and five cars to wake up', arena: () => testYard(1), tip: 'The ramp by the top fence rolls it' };
export const PIT_BOWL: Place = { id: 'pit', title: 'THE PIT', blurb: 'A walled bowl. Nowhere to hide', arena: () => bowl(1), tip: 'Walls all round and nowhere to go' };
export const QUARRY_PIT: Place = { id: 'quarrypit', title: 'QUARRY PIT', blurb: 'A ledge to be shoved off, and ramps that roll you over', arena: () => quarryPit(1), tip: 'Catch them sideways on the ledge and they go over' };
export const CAMPSITE: Place = { id: 'campsite', title: 'THE CAMPSITE', blurb: 'Hedges, pitches and an empty swimming pool. Please drive slowly', arena: () => campsite(1), tip: 'One pitch is free. The one with the line across it' };
export const CRUSH: Place = { id: 'crush', title: 'CRUSH YARD', blurb: 'Two ramps and rows of scrap to drive over', arena: () => crushYard(1), tip: 'Drive over things' };
export const DOME: Place = { id: 'dome', title: 'DIRT DOME', blurb: 'The stadium: flip ramp, big table, coaches to jump', arena: ({ size }) => stadium(size, 1), tip: 'Off the flip ramp: hold accelerate to backflip, brake to front flip, let go to land' };
export const JUMP: Place = { id: 'jump', title: 'BIG JUMP', blurb: 'One long run-up, one big ramp, a row of cars', arena: ({ size }) => bigJump(6, size, 1), tip: 'Pick your speed, land on the far ramp' };
export const SPRINT_LANES: Place = { id: 'sprint', title: 'SPRINT LANES', blurb: 'Two mirrored lanes of humps and scrap, out and back', arena: ({ size }) => sprintTrack(size, 1), tip: 'Out, round the tyres, and back over the line' };
export const OVAL_TRACK: Place = { id: 'oval', title: 'OVAL', blurb: 'Two straights, two bends, three abreast', arena: () => oval(1), laps: 6, towLaps: 5, tip: 'The clock starts at the line' };
export const EIGHT: Place = { id: 'figure8', title: 'FIGURE 8', blurb: 'A track that crosses itself. So does the traffic', arena: () => figureEight(1), laps: 5, towLaps: 4, crosses: true, tip: 'Mind the middle' };
export const CLOVER: Place = { id: 'cloverleaf', title: 'CLOVERLEAF', blurb: 'Crosses itself three times, so six goes at each other a lap', arena: () => cloverleaf(1), laps: 4, towLaps: 3, crosses: true, tip: 'Three middles to mind, and they all come up fast' };
export const CIRCUIT: Place = { id: 'circuit', title: 'TEST CIRCUIT', blurb: 'A sweeper, a hairpin and an esse, on dirt', arena: () => testCircuit(1), laps: 6, tip: 'The clock starts at the line' };
export const RALLY: Place = { id: 'rallycross', title: 'RALLYCROSS', blurb: 'Tarmac and dirt, with a crest to jump', arena: () => rallycross(1), laps: 4, tip: 'The clock starts at the line' };
export const SHORT: Place = { id: 'shortcourse', title: 'STADIUM SHORT COURSE', blurb: 'Jumps and tight turns inside the Dirt Dome', arena: () => shortCourse(1), laps: 5, chase: true, tip: 'Slow in, straight over the jumps, and the crowd will do the rest' };
export const LOOP: Place = { id: 'desert', title: 'DESERT LOOP', blurb: 'Whoops, jumps and a banked turn, under a minute round', arena: () => desertLoop(1), laps: 3, chase: true, tip: 'Find the speed that floats the whoops, and lift where a jump would throw you too far' };
export const QUARRY: Place = { id: 'quarry', title: 'SAND QUARRY', blurb: 'Short and never flat: whoops, a table, and two ledges to drop off', arena: () => sandQuarry(1), laps: 4, chase: true, tip: 'Land straight off the ledges. The turn after them comes up quickly' };
export const RATTLESNAKE: Place = { id: 'rattlesnake', title: 'RATTLESNAKE RUN', blurb: '2.4 km of desert in six timed sections', arena: () => rattlesnakeRun(1), laps: 2, chase: true, tip: 'The clock starts at the line. Six sections, each with its own rhythm to find' };
export const PROVING: Place = { id: 'proving', title: 'PROVING GROUND', blurb: 'Wet moor: deep water, thick mud, three big jumps', arena: () => provingGround(1), laps: 3, chase: true, tip: 'Hit the water flat out and it holds you up. Slow down in it and you sink' };

/** Every place, as the menu shows them */
export const PLACES: { title: string; places: Place[] }[] = [
  { title: 'YARDS AND ARENAS', places: [YARD, PIT_BOWL, QUARRY_PIT, CAMPSITE, CRUSH, DOME, JUMP, SPRINT_LANES] },
  { title: 'TRACKS', places: [OVAL_TRACK, EIGHT, CLOVER, CIRCUIT, RALLY, SHORT] },
  { title: 'WIDE OPEN', places: [LOOP, QUARRY, RATTLESNAKE, PROVING] },
];
export const ALL_PLACES: Place[] = PLACES.flatMap((g) => g.places);
