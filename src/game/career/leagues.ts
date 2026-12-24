import { AGATHA, BEACH_BUGGY, BIG_CARAVAN, BIG_MONSTERS, CARAVAN, BUGGIES, CAR_MODELS, CarModel, DOT, DRIVEN_COACH, FARM_MONSTER, HEARSE, HEAVY_MONSTER, LIGHT_MONSTER, LIGHT_TROPHY, MABEL, OLD_MONSTER, PAINTS, RACING_DOT, RACING_MABEL, RACING_TANKS, RAID_TRUCK, SMALL_CARAVAN, TANKS, TROPHIES, TRUGGIES, TRUGGY, OLGA, STATE_CAR } from '../../sim/data';
import { DEFAULT_LOADOUT, Loadout, PartSlot } from '../../sim/damage';
import { Rng } from '../../sim/vec';
import { rollPersonality } from '../ai/personality';
import type { Regular } from '../events/event';
import { BERYLS_COMING, CLEAR_EIGHT, CROCKERY, EGG_TIMER, FERRY, GET_ME_HOME, ON_EDGE, PITCHED, MILL_POND, RATTLE_TRIAL, SCRAP_METAL, SECTION_HUNTER, SKIMMING, TIPTOE, TRACK_RECORD, TWO_MINUTES, UP_AND_OVER } from '../events/challenges';
import { DERBY, PIT, TANK_DERBY, caravanDerby } from '../events/derby';
import { CRUSH_SHOW, DOME_SHOW, showFor } from '../events/freestyle';
import { BIG_JUMP, jumpFrom } from '../events/jump';
import { SPRINT_RACE } from '../events/sprint';
import { CIRCUIT, CLOVER, CRUSH, DOME, EIGHT, LOOP, OVAL_TRACK, PIT_BOWL, PROVING, QUARRY, QUARRY_PIT, RALLY, RATTLESNAKE, SHORT } from '../events/places';
import { CARAVAN_OVAL, FIGURE8, FINE, OVAL, caravanRace, race } from '../events/race';
import type { EventDef } from '../events/event';
import { BANGER_NIGHT, NightEvent, POINTS, Program } from '../night';
import { rivalPrep } from '../prep';

/**
 * The leagues. A season is six weeks, the same six for every discipline, and there is one event a week: what is not gone to is
 * missed, and the others score without you. The last week is the championships, for double points. The top three go up.
 */
export type Discipline = 'bangers' | 'offroad' | 'monsters' | 'caravans' | 'tanks';
export const DISCIPLINES: Discipline[] = ['bangers', 'offroad', 'monsters', 'caravans', 'tanks'];
export const NAMES: Record<Discipline, string> = { bangers: 'BANGERS', offroad: 'OFF-ROAD', monsters: 'MONSTER TRUCKS', caravans: 'CARAVANS', tanks: 'TANKS' };
/** not every discipline has all of them yet */
export const TIERS = ['LOCAL', 'REGIONAL', 'NATIONAL', 'MINISTRY'];
export const ROUNDS = 6, GOING_UP = 3;
export const YOU = 'You';

/** Something to enter, on the board. With a `program` it is several events in one, with the pits between them */
export interface Poster {
  /** also what it is saved as */
  id: string; title: string; blurb: string; wants: Wants; purse: number; def?: EventDef; program?: Program;
  /** whose league it counts for, and which. Neither: anybody's, for the money */
  disc?: Discipline; tier: number;
  /** done alone, for medals rather than places. It scores nothing in any league */
  medals?: boolean;
  /** one against one, for what they are driving, and how good they are at it (0 to 1; left out, as good as anybody) */
  against?: Regular; level?: number;
  /** a duel for somebody who has got as far as this league. Left out, for whoever has won the Ministry one */
  from?: number;
  /** which round of the Mud Games it is, counted from 0. It is played on its own, and none of it counts until the last */
  games?: number;
  /** eight of them, two at a time, and the loser goes home */
  knockout?: boolean;
  /** the first win brings a buggy home */
  buggy?: boolean;
}
export type Wants = 'banger' | 'buggy' | 'truggy' | 'trophy' | 'monster' | /** a banger, with a caravan found for it */ 'tower' | 'tank' | /** a tank with most of it left off */ 'racer';
/** what may be taken to it */
export const SUITS: Record<Wants, { models: CarModel[]; /** won, not bought, and allowed in all the same */ also?: CarModel[]; name: string; /** what is lent to anybody without one */ loan: CarModel }> = {
  banger: { models: CAR_MODELS, also: [HEARSE], name: 'bangers', loan: CAR_MODELS.find((m) => m.id === 'mule')! },
  buggy: { models: BUGGIES, name: 'buggies', loan: BEACH_BUGGY },
  truggy: { models: TRUGGIES, name: 'truggies and stadium trucks', loan: TRUGGY },
  trophy: { models: TROPHIES, also: [RAID_TRUCK], name: 'trophy trucks', loan: LIGHT_TROPHY },
  monster: { models: BIG_MONSTERS, also: [LIGHT_MONSTER, OLD_MONSTER, HEAVY_MONSTER], name: 'monster trucks', loan: FARM_MONSTER },
  tower: { models: CAR_MODELS, also: [HEARSE, DRIVEN_COACH], name: 'bangers with a tow bar', loan: CAR_MODELS.find((m) => m.id === 'mule')! },
  // (the tiny ones stay out of it: the others would tread on them)
  tank: { models: TANKS.filter((m) => m !== DOT && m !== AGATHA), also: [AGATHA], name: 'full tanks', loan: MABEL },
  racer: { models: RACING_TANKS.filter((m) => m !== RACING_DOT), name: 'racing tanks', loan: RACING_MABEL },
};

const called = (def: EventDef, id: string, label: string, laps?: number): EventDef => ({ ...def, id: 'career-' + id, label, ...(laps ? { laps } : {}) });
/** all of them turn up to everything, so nobody misses out on points for want of room */
const REGULARS = 7;
type Row = [id: string, title: string, blurb: string, def: EventDef, laps?: number];
const singles = (disc: Discipline, tier: number, wants: Wants, purse: number, rows: Row[]): Poster[] => rows.map(([id, title, blurb, def, laps]) => ({ id, title, blurb, wants, purse, disc, tier, def: { ...called(def, id, title, laps), rivals: { ...def.rivals, count: REGULARS } } }));

const QUARRY_DERBY: EventDef = { ...DERBY, id: 'quarrypit', label: 'QUARRY PIT', arena: QUARRY_PIT.arena };
const SANDPIT: Program = { name: 'SANDPIT SERIES', minutes: 30, events: [
  { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 2, mul: 1 }, { venue: 'circuit', title: 'TEST CIRCUIT', name: 'Circuit', laps: 3, mul: 1 }, { venue: 'desert', title: 'FINAL: DESERT LOOP', name: 'Desert', laps: 2, mul: 1 }] };
const RUST_BUCKET: Program = { name: 'RUST BUCKET SERIES', minutes: 15, events: [
  { venue: 'oval', title: 'SPEEDWAY OVAL', name: 'Oval', laps: 4, mul: 1 }, { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 2, mul: 1 }, { venue: 'cloverleaf', title: 'CLOVERLEAF', name: 'Cloverleaf', laps: 3, mul: 1 }, { venue: 'quarrypit', title: 'FINAL: THE QUARRY PIT', name: 'Final', laps: 0, mul: 2 }] };
const DUST_UP: Program = { name: 'DUST-UP TROPHY', minutes: 20, events: [
  { venue: 'quarry', title: 'SAND QUARRY', name: 'Quarry', laps: 3, mul: 1 }, { venue: 'desert', title: 'DESERT LOOP', name: 'Desert', laps: 2, mul: 1 }, { venue: 'shortcourse', title: 'FINAL: STADIUM SHORT COURSE', name: 'Stadium', laps: 5, mul: 2 }] };
const SCRAPHEAP: Program = { name: 'SCRAPHEAP OPEN', minutes: 20, events: [
  { venue: 'oval', title: 'SPEEDWAY OVAL', name: 'Oval', laps: 4, mul: 1 }, { venue: 'cloverleaf', title: 'CLOVERLEAF', name: 'Cloverleaf', laps: 3, mul: 1 }, { venue: 'pit', title: 'FIRST NIGHT: THE PIT', name: 'The Pit', laps: 0, mul: 2 },
  { venue: 'figure8', title: 'FIGURE 8', name: 'Figure 8', laps: 4, mul: 1 }, { venue: 'caravans', title: 'CARAVAN RACE: BRING IT HOME', name: 'Caravans', laps: 3, mul: 1 }, { venue: 'quarrypit', title: 'SECOND NIGHT: THE QUARRY PIT', name: 'Quarry Pit', laps: 0, mul: 2 }] };
const BIG_SHUNT: Program = { name: 'THE BIG SHUNT', minutes: 30, stops: [3], events: [
  { venue: 'circuit', title: 'TEST CIRCUIT', name: 'Circuit', laps: 4, mul: 1 }, { venue: 'figure8', title: 'FIGURE 8', name: 'Figure 8', laps: 4, mul: 1 }, { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 3, mul: 1 },
  { venue: 'cloverleaf', title: 'CLOVERLEAF', name: 'Cloverleaf', laps: 4, mul: 1 }, { venue: 'quarrypit', title: 'FINAL: THE QUARRY PIT', name: 'Quarry Pit', laps: 0, mul: 2 }] };
const CLASSIC: Program = { name: 'RATTLESNAKE CLASSIC', minutes: 15, events: [
  { venue: 'rattlesnake', title: 'FIRST HALF', name: 'First half', laps: 2, mul: 1 }, { venue: 'rattlesnake', title: 'SECOND HALF', name: 'Second half', laps: 2, mul: 2 }] };
const LONG_WAY: Program = { name: 'THE LONG WAY ROUND', minutes: 0, stops: [], events: [
  { venue: 'desert', title: 'DESERT LOOP', name: 'Desert', laps: 2, mul: 1 }, { venue: 'rattlesnake', title: 'RATTLESNAKE RUN', name: 'Rattlesnake', laps: 1, mul: 1 }, { venue: 'proving', title: 'PROVING GROUND', name: 'Proving Ground', laps: 2, mul: 2 }] };
const COUNTY_SHOW: Program = { name: 'THE COUNTY SHOW', minutes: 20, events: [
  { venue: 'crushshow', title: 'CAR CRUSHING', name: 'Crushing', laps: 0, mul: 1 }, { venue: 'lanes', title: 'SIDE BY SIDE SPRINT', name: 'Sprint', laps: 0, mul: 1 }, { venue: 'domeshow', title: 'FINAL: ONE MINUTE OF FREESTYLE', name: 'Freestyle', laps: 0, mul: 2 }] };
const DOME_NIGHTS: Program = { name: 'DOME NIGHTS', minutes: 20, events: [
  { venue: 'lanes', title: 'FRIDAY: SIDE BY SIDE SPRINT', name: 'Sprint', laps: 0, mul: 1 }, { venue: 'bigjump', title: 'SATURDAY: BIG JUMP', name: 'Big Jump', laps: 0, mul: 1 }, { venue: 'domeshow', title: 'SATURDAY NIGHT: FREESTYLE', name: 'Freestyle', laps: 0, mul: 2 }] };
const TALL_STORIES: Program = { name: 'TALL STORIES', minutes: 15, events: [
  { venue: 'lanes', title: 'SIDE BY SIDE SPRINT', name: 'Sprint', laps: 0, mul: 1 }, { venue: 'tiptoe', title: 'ON TIPTOE', name: 'Tiptoe', laps: 0, mul: 1 }, { venue: 'crushshow', title: 'CAR CRUSHING', name: 'Crushing', laps: 0, mul: 1 },
  { venue: 'domeshow', title: 'FINAL: FREESTYLE', name: 'Freestyle', laps: 0, mul: 2 }] };
const HEAVY_WEATHER: Program = { name: 'HEAVY WEATHER', minutes: 30, stops: [3], events: [
  { venue: 'crushshow', title: 'CAR CRUSHING', name: 'Crushing', laps: 0, mul: 1 }, { venue: 'tiptoe', title: 'ON TIPTOE', name: 'Tiptoe', laps: 0, mul: 1 }, { venue: 'biggerjump', title: 'BIG JUMP, FROM TEN', name: 'Big Jump', laps: 0, mul: 1 },
  { venue: 'lanes', title: 'SIDE BY SIDE SPRINT', name: 'Sprint', laps: 0, mul: 1 }, { venue: 'domeshow', title: 'FINAL: FREESTYLE', name: 'Freestyle', laps: 0, mul: 2 }] };
const WEEKENDER: Program = { name: 'BANK HOLIDAY WEEKEND', minutes: 20, events: [
  { venue: 'caravans', title: 'SATURDAY: THE OVAL', name: 'Oval', laps: 4, mul: 1 }, { venue: 'toweight', title: 'SUNDAY: THE FIGURE 8', name: 'Figure 8', laps: 3, mul: 1 }, { venue: 'towpit', title: 'MONDAY: LAST ONE TOWING', name: 'The Pit', laps: 0, mul: 2 }] };
const LAY_BY: Program = { name: 'LAY-BY TROPHY', minutes: 20, events: [
  { venue: 'laycircuit', title: 'TEST CIRCUIT, EVERY WALL COUNTS', name: 'Circuit', laps: 4, mul: 1 }, { venue: 'layrally', title: 'RALLYCROSS, EVERY WALL COUNTS', name: 'Rallycross', laps: 3, mul: 1 }, { venue: 'layquarrypit', title: 'FINAL: LAST ONE TOWING', name: 'Quarry Pit', laps: 0, mul: 2 }] };
const TAILBACK: Program = { name: 'THE GREAT TAILBACK', minutes: 20, events: [
  { venue: 'bigoval', title: 'NORTHBOUND: THE OVAL', name: 'Oval', laps: 5, mul: 1 }, { venue: 'bigrally', title: 'DIVERSION: RALLYCROSS', name: 'Rallycross', laps: 3, mul: 1 }, { venue: 'bigeight', title: 'SOUTHBOUND: THE FIGURE 8', name: 'Figure 8', laps: 3, mul: 1 }, { venue: 'bigpit', title: 'STANDSTILL: LAST ONE TOWING', name: 'The Pit', laps: 0, mul: 2 }] };
const DUNROAMIN: Program = { name: 'THE DUNROAMIN CUP', minutes: 30, stops: [3], events: [
  { venue: 'laycircuit', title: 'TEST CIRCUIT, EVERY WALL COUNTS', name: 'Circuit', laps: 5, mul: 1 }, { venue: 'toweight', title: 'THE FIGURE 8', name: 'Figure 8', laps: 4, mul: 1 }, { venue: 'layquarrypit', title: 'THE QUARRY PIT: LAST ONE TOWING', name: 'Quarry Pit', laps: 0, mul: 1 },
  { venue: 'bigrally', title: 'RALLYCROSS, EVERY WALL COUNTS', name: 'Rallycross', laps: 3, mul: 1 }, { venue: 'towpit', title: 'FINAL: LAST ONE TOWING', name: 'The Pit', laps: 0, mul: 2 }] };
const SURPLUS: Program = { name: 'SURPLUS SUNDAY', minutes: 20, events: [
  { venue: 'scrapmetal', title: 'SCRAP METAL', name: 'Scrap', laps: 0, mul: 1 }, { venue: 'circuit', title: 'TEST CIRCUIT', name: 'Circuit', laps: 3, mul: 1 }, { venue: 'tankpit', title: 'FINAL: TWO MINUTES IN THE PIT', name: 'The Pit', laps: 0, mul: 2 }] };
const TRACK_ATTACK: Program = { name: 'TRACK ATTACK', minutes: 20, events: [
  { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 3, mul: 1 }, { venue: 'shortcourse', title: 'STADIUM SHORT COURSE', name: 'Stadium', laps: 4, mul: 1 }, { venue: 'desert', title: 'FINAL: DESERT LOOP', name: 'Desert', laps: 3, mul: 2 }] };
const GRAND_PRIX: Program = { name: 'PROVING GROUND GRAND PRIX', minutes: 15, events: [
  { venue: 'skimming', title: 'SKIMMING STONES', name: 'The pond', laps: 0, mul: 1 }, { venue: 'rattlesnake', title: 'RATTLESNAKE RUN', name: 'Rattlesnake', laps: 1, mul: 1 }, { venue: 'proving', title: 'FINAL: THE PROVING GROUND', name: 'Proving Ground', laps: 3, mul: 2 }] };
const HEAVY_BRIGADE: Program = { name: 'THE HEAVY BRIGADE', minutes: 30, stops: [3], events: [
  { venue: 'scrapmetal', title: 'SCRAP METAL', name: 'Scrap', laps: 0, mul: 1 }, { venue: 'oval', title: 'THE OVAL', name: 'Oval', laps: 4, mul: 1 }, { venue: 'figure8', title: 'THE FIGURE 8', name: 'Figure 8', laps: 3, mul: 1 },
  { venue: 'proving', title: 'THE PROVING GROUND', name: 'Proving Ground', laps: 2, mul: 1 }, { venue: 'tankpit', title: 'FINAL: TWO MINUTES IN THE PIT', name: 'The Pit', laps: 0, mul: 2 }] };
/** the best of three things for one truck against another */
const bestOf = (name: string, ...events: [venue: NightEvent['venue'], title: string, laps?: number][]): Program => ({ name, minutes: 15, first: 2, events: events.map(([venue, title, laps = 0], i) => ({ venue, title: `${['ROUND ONE', 'ROUND TWO', 'DECIDER'][i]}: ${title}`, name: title[0] + title.slice(1).toLowerCase(), laps, mul: 1 })) });
const LAST_RIDE: Program = { name: 'THE LAST RIDE', minutes: 15, first: 2, events: ['ROUND ONE', 'ROUND TWO', 'DECIDER'].map((title): NightEvent => ({ venue: 'pit', title, name: title[0] + title.slice(1).toLowerCase(), laps: 0, mul: 1 })) };

export interface League {
  /** in turn over the season, then the championship */
  rounds: Poster[]; final: Poster;
  /** the seven to beat. Sal and Ozzie turn up in all of them */
  names: string[]; models: CarModel[]; skill: [number, number]; level: number;
  /** the best grade of parts anybody there has */
  grade: number;
}
export const LEAGUES: Record<Discipline, League[]> = {
  bangers: [{
    rounds: singles('bangers', 0, 'banger', 250, [
      ['eight', 'CROSSED PATHS', 'Four laps of the figure 8. Mind the middle.', FIGURE8, 4],
      ['smash', 'LAST ORDERS', 'A derby in The Pit. Last one running wins, and it is hard on cars.', PIT],
      ['heat', 'THE SATURDAY HEAT', 'Four laps of the oval. First over the line.', OVAL, 4],
      ['caravans', 'BANK HOLIDAY GETAWAY', 'Three laps with a caravan on. Bring it home. The caravan is theirs.', CARAVAN_OVAL, 3],
      ['circuit', 'THE LONG WAY ROUND', 'Four laps of the test circuit: a sweeper, a hairpin and an esse.', race(CIRCUIT), 4],
    ]),
    final: { id: 'nightFinal', title: 'BANGER NIGHT', blurb: 'The championship night. One car, four events, thirty minutes in the pits between them.', wants: 'banger', purse: 600, program: BANGER_NIGHT, disc: 'bangers', tier: 0, buggy: true },
    names: ['Sal Brannigan', 'Hank Tully', 'Nobby Clegg', 'Maureen Tripp', 'Gaz Pickering', 'Shirley Knott', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.5, 0.85], level: 0.7, grade: 0,
  }, {
    rounds: singles('bangers', 1, 'banger', 600, [
      ['reg-rally', 'MUD AND TARMAC', 'Three laps of the rallycross, with a crest to jump.', race(RALLY), 3],
      ['reg-oval', 'THE LONG SATURDAY', 'Six laps of the oval. Look after it.', OVAL, 6],
      ['reg-smash', 'CLOSING TIME', 'The Pit again, with people who know what they are doing.', PIT],
      ['reg-circuit', 'THE COUNTY CIRCUIT', 'Five laps of the test circuit.', race(CIRCUIT), 5],
      ['clover', 'CROSS WORDS', 'Four laps of the cloverleaf, which crosses itself three times. So will you.', race(CLOVER), 4],
      ['reg-quarry', 'ROCK BOTTOM', 'A derby in the Quarry Pit. The ledge is for shoving people off.', QUARRY_DERBY],
    ]),
    final: { id: 'rust', title: 'RUST BUCKET SERIES', blurb: 'Three races and the Quarry Pit in one car, with only fifteen minutes in the pits each time.', wants: 'banger', purse: 1500, program: RUST_BUCKET, disc: 'bangers', tier: 1 },
    names: ['Sal Brannigan', 'Knuckles Moran', 'Pearl Hemsley', 'Terry Rust', 'Brenda Crank', 'Stan Girdle', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.68, 0.95], level: 0.9, grade: 1,
  }, {
    rounds: singles('bangers', 2, 'banger', 1500, [
      ['nat-circuit', 'GRAND DESIGNS', 'Six laps of the test circuit, against people who have won things.', race(CIRCUIT), 6],
      ['nat-smash', 'NO SURVIVORS', 'The Quarry Pit. Somebody will go home upside down.', QUARRY_DERBY],
      ['nat-clover', 'THREE LEAF CURSE', 'Six laps of the cloverleaf.', race(CLOVER), 6],
      ['nat-rally', 'THE BIG DIPPER', 'Five laps of the rallycross.', race(RALLY), 5],
      ['nat-eight', 'CROSS PURPOSES', 'Seven laps of the figure 8.', FIGURE8, 7],
    ]),
    final: { id: 'scrapheap', title: 'SCRAPHEAP OPEN', blurb: 'Two nights back to back in the same car: four races, The Pit and the Quarry Pit, with twenty minutes in the pits each time.', wants: 'banger', purse: 4000, program: SCRAPHEAP, disc: 'bangers', tier: 2 },
    names: ['Sal Brannigan', 'Duke Hobnail', 'Winnie Ratchet', 'Colin Gasket', 'Bev Sprocket', 'Mick Tappet', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.78, 0.97], level: 0.95, grade: 2,
  }, {
    rounds: singles('bangers', 3, 'banger', 4000, [
      ['min-clover', 'THE FOUR HUNDRED', 'Seven laps of the cloverleaf, with champions coming the other way.', race(CLOVER), 7],
      ['min-smash', 'QUESTIONS IN THE HOUSE', 'The Pit, and everybody in it has won it before.', PIT],
      ['min-circuit', 'DUE PROCESS', 'Eight laps of the test circuit.', race(CIRCUIT), 8],
      ['min-quarry', 'THE SELECT COMMITTEE', 'The Quarry Pit, ledge, ramps and all.', QUARRY_DERBY],
      ['min-oval', 'ORDER, ORDER', 'Ten laps of the oval.', OVAL, 10],
    ]),
    final: { id: 'bigshunt', title: 'THE BIG SHUNT', blurb: 'Five events in one car and one visit to the pits, after the third. What you break, you drive.', wants: 'banger', purse: 10000, program: BIG_SHUNT, disc: 'bangers', tier: 3 },
    names: ['Big Lenny', 'Sal Brannigan', 'Vera Clutch', 'Barney Flange', 'Nettie Cog', 'Reg Slipstream', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.86, 1], level: 1, grade: 3,
  }],
  offroad: [{
    rounds: singles('offroad', 0, 'buggy', 250, [
      ['rally', 'THE BUGGY SCRAMBLE', 'Three laps of the rallycross, buggies only.', race(RALLY), 3],
      ['dunes', 'SAND IN EVERYTHING', 'Two laps of the desert loop, buggies only.', race(LOOP), 2],
      ['bug-circuit', 'DUST TO DUST', 'Four laps of the test circuit, buggies only.', race(CIRCUIT), 4],
      ['bug-quarry', 'GRIT YOUR TEETH', 'Three laps of the sand quarry, buggies only. None of it is flat.', race(QUARRY), 3],
      ['bug-short', 'INDOOR VOICES', 'Four laps of the short course inside the Dirt Dome, buggies only.', race(SHORT), 4],
      ['bug-oval', 'ROUND THE HOUSES', 'Five laps of the oval, buggies only.', race(OVAL_TRACK), 5],
    ]),
    final: { id: 'sandpit', title: 'SANDPIT SERIES', blurb: 'Three short races in one buggy, with thirty minutes in the pits between them.', wants: 'buggy', purse: 600, program: SANDPIT, disc: 'offroad', tier: 0 },
    names: ['Sal Brannigan', 'Sandy Banks', 'Cliff Edge', 'Dale Furrow', 'Fern Gulley', 'Rocky Ledge', 'Ozzie Fenn'], models: SUITS.buggy.models, skill: [0.58, 0.9], level: 0.8, grade: 0,
  }, {
    rounds: singles('offroad', 1, 'truggy', 600, [
      ['reg-dunes', 'BIGGER DUNES', 'Three laps of the desert loop, in something with a bit more under it.', race(LOOP), 3],
      ['trug-oval', 'LEFT TURN CLUB', 'Six laps of the oval, truggies and stadium trucks.', race(OVAL_TRACK), 6],
      ['trug-rally', 'CREST FALLEN', 'Four laps of the rallycross, truggies and stadium trucks.', race(RALLY), 4],
      ['trug-quarry', 'SPRING CLEANING', 'Four laps of the sand quarry, off both ledges every time.', race(QUARRY), 4],
      ['trug-short', 'PLAYING TO THE CROWD', 'Five laps of the short course inside the Dirt Dome.', race(SHORT), 5],
      ['trug-circuit', 'THE HAIRPIN SOCIETY', 'Five laps of the test circuit.', race(CIRCUIT), 5],
    ]),
    final: { id: 'dustup', title: 'DUST-UP TROPHY', blurb: 'Two races and a final for double points, in one truck, with twenty minutes in the pits between them.', wants: 'truggy', purse: 1500, program: DUST_UP, disc: 'offroad', tier: 1 },
    names: ['Sal Brannigan', 'Gail Force', 'Heath Barrow', 'Misty Moor', 'Brook Waters', 'Pete Bogg', 'Ozzie Fenn'], models: SUITS.truggy.models, skill: [0.68, 0.95], level: 0.9, grade: 1,
  }, {
    rounds: singles('offroad', 2, 'trophy', 1500, [
      ['nat-dunes', 'DUNE ROAMING', 'Four laps of the desert loop, trophy trucks only.', race(LOOP), 4],
      ['nat-rattle', 'SNAKES ALIVE', 'Two laps of Rattlesnake Run, all 2.4 km of it.', race(RATTLESNAKE), 2],
      ['nat-short', 'TOO BIG FOR INDOORS', 'Six laps of the short course, in something that barely fits.', race(SHORT), 6],
      ['nat-proving', 'MOOR THE MERRIER', 'Two laps of the Proving Ground: deep water, thick mud, three big jumps.', race(PROVING), 2],
      ['nat-quarry', 'HARDCORE', 'Five laps of the sand quarry.', race(QUARRY), 5],
    ]),
    final: { id: 'classic', title: 'RATTLESNAKE CLASSIC', blurb: 'Four laps of Rattlesnake Run with one stop, half way, for fifteen minutes of repairs. The second half is for double points.', wants: 'trophy', purse: 4000, program: CLASSIC, disc: 'offroad', tier: 2 },
    names: ['Sal Brannigan', 'Sierra Stone', 'Buck Wheeler', 'Wanda Ridge', 'Glen Ravine', 'Marsha Dune', 'Ozzie Fenn'], models: TROPHIES, skill: [0.78, 0.97], level: 0.95, grade: 2,
  }, {
    // any of them, so it is as well to have kept the old ones
    rounds: [
      ...singles('offroad', 3, 'trophy', 4000, [['min-rattle', 'VENOM', 'Two laps of Rattlesnake Run in trophy trucks.', race(RATTLESNAKE), 2]]),
      ...singles('offroad', 3, 'truggy', 4000, [['min-short', 'THE COMMAND PERFORMANCE', 'Eight laps of the short course, truggies and stadium trucks.', race(SHORT), 8]]),
      ...singles('offroad', 3, 'buggy', 4000, [['min-quarry-bug', 'MINISTRY OF SILLY ROCKS', 'Five laps of the sand quarry, back in a buggy.', race(QUARRY), 5]]),
      ...singles('offroad', 3, 'trophy', 4000, [['min-proving', 'THE MUDDY MILE', 'Three laps of the Proving Ground in trophy trucks.', race(PROVING), 3]]),
      ...singles('offroad', 3, 'truggy', 4000, [['min-dunes', 'WHITE PAPER, RED SAND', 'Four laps of the desert loop, truggies and stadium trucks.', race(LOOP), 4]]),
    ],
    final: { id: 'longway', title: 'THE LONG WAY ROUND', blurb: 'The Desert Loop, Rattlesnake Run and the Proving Ground, one after another in one truck. There are no pits.', wants: 'trophy', purse: 10000, program: LONG_WAY, disc: 'offroad', tier: 3 },
    names: ['Dusty Rhoads', 'Sal Brannigan', 'Clay Banks', 'Heather Moorland', 'Flint Harrow', 'Savanna Trail', 'Ozzie Fenn'], models: TROPHIES, skill: [0.86, 1], level: 1, grade: 3,
  }],
  monsters: [{
    rounds: [
      ...singles('monsters', 0, 'monster', 400, [
        ['mon-crush', 'FLAT PACK', 'A minute in the Crush Yard. Points for flattening, flying and falling over nicely.', showFor(CRUSH, 60, CRUSH_SHOW)],
        ['mon-sprint', 'TWO BY TWO', 'Eight trucks, side by side, out round the tyres and home. Lose and you are out.', SPRINT_RACE],
        ['mon-jump', 'MIND THE GAP', 'Clear six cars and they add two more. Three misses and you are done.', BIG_JUMP],
        ['mon-dome', 'SHOWING OFF', 'A minute of freestyle in the Dirt Dome.', showFor(DOME, 60, DOME_SHOW)],
        ['mon-sprint2', 'NECK AND NECK', 'The knockout again: quarter final, semi final, final.', SPRINT_RACE],
      ]),
    ],
    final: { id: 'countyshow', title: 'THE COUNTY SHOW', blurb: 'Crushing, a sprint and one minute of freestyle, in one truck, between the marrows and the sheepdogs. Twenty minutes in the pits each time.', wants: 'monster', purse: 1000, program: COUNTY_SHOW, disc: 'monsters', tier: 0 },
    names: ['Sal Brannigan', 'Barb Dwyer', 'Max Torque', 'Ella Vation', 'Gil Tee', 'Daisy Cutter', 'Ozzie Fenn'], models: BIG_MONSTERS, skill: [0.5, 0.88], level: 0.8, grade: 0,
  }, {
    rounds: singles('monsters', 1, 'monster', 900, [
      ['mon-reg-dome', 'THE BIG TOP', 'A minute and a half of freestyle in the Dirt Dome, in front of people who have seen it done well.', showFor(DOME, 90, DOME_SHOW * 1.4)],
      ['mon-reg-sprint', 'SUDDEN DEATH', 'The knockout, with better people in the other lane.', SPRINT_RACE],
      ['mon-reg-jump', 'BUS LANE CLOSED', 'The big jump. They will clear twelve, some of them.', BIG_JUMP],
      ['mon-reg-crush', 'HEAVY HANDED', 'A minute and a half in the Crush Yard.', showFor(CRUSH, 90, CRUSH_SHOW * 1.4)],
      ['mon-reg-sprint2', 'PHOTO FINISH', 'The knockout once more.', SPRINT_RACE],
    ]),
    final: { id: 'domenights', title: 'DOME NIGHTS', blurb: 'Two nights: the sprint, the big jump, and freestyle for double points, with twenty minutes in the pits each time.', wants: 'monster', purse: 2250, program: DOME_NIGHTS, disc: 'monsters', tier: 1 },
    names: ['Rosa Vega', 'Sal Brannigan', 'Walter Wall', 'Anna Conda', 'Phil Potts', 'Tess Tosterone', 'Ozzie Fenn'], models: BIG_MONSTERS, skill: [0.68, 0.96], level: 0.92, grade: 1,
  }, {
    rounds: singles('monsters', 2, 'monster', 2250, [
      ['mon-nat-moor', 'PUDDLE JUMPING', 'Two laps of the Proving Ground, all of you at once. The deep water is not deep for you.', race(PROVING), 2],
      ['mon-nat-tiptoe', 'ON TIPTOE', 'A minute in the Crush Yard, and whoever stays up on two side wheels the longest wins.', TIPTOE],
      ['mon-nat-jump', 'START AT TEN', 'The big jump, with ten cars out there to begin with.', jumpFrom(10)],
      ['mon-nat-crush', 'SCRAP VALUE', 'Two minutes in the Crush Yard. Leave nothing taller than a kerb.', showFor(CRUSH, 120, CRUSH_SHOW * 1.8)],
      ['mon-nat-sprint', 'ELBOWS IN', 'The knockout, and nobody here gets round those tyres slowly.', SPRINT_RACE],
    ]),
    final: { id: 'tallstories', title: 'TALL STORIES', blurb: 'A sprint, two wheels, crushing, and freestyle for double points, in one truck, with fifteen minutes in the pits each time.', wants: 'monster', purse: 6000, program: TALL_STORIES, disc: 'monsters', tier: 2 },
    names: ['Rosa Vega', 'Sal Brannigan', 'Justin Case', 'Paige Turner', 'Miles High', 'Rhoda Wave', 'Ozzie Fenn'], models: BIG_MONSTERS, skill: [0.78, 0.98], level: 0.96, grade: 2,
  }, {
    rounds: singles('monsters', 3, 'monster', 6000, [
      ['mon-min-dome', 'ROYAL VARIETY', 'Two minutes of freestyle in the Dirt Dome. They have seen a backflip. Do something else as well.', showFor(DOME, 120, DOME_SHOW * 1.8)],
      ['mon-min-rally', 'WIDE LOAD', 'Three laps of the rallycross, eight trucks on a track made for cars.', race(RALLY), 3],
      ['mon-min-tiptoe', 'A DELICATE BALANCE', 'Two side wheels for as long as you can, against people who can.', TIPTOE],
      ['mon-min-sprint', 'STANDING ORDERS', 'The knockout. All of them have won it.', SPRINT_RACE],
      ['mon-min-jump', 'THE CROSS BENCHES', 'The big jump, and it starts at twelve.', jumpFrom(12)],
    ]),
    final: { id: 'heavyweather', title: 'HEAVY WEATHER', blurb: 'All five of them, crushing, two wheels, the big jump, a sprint and freestyle, with one visit to the pits, after the third.', wants: 'monster', purse: 15000, program: HEAVY_WEATHER, disc: 'monsters', tier: 3 },
    names: ['Frank Furter', 'Sal Brannigan', 'Arthur Itis', 'Dinah Mite', 'Iona Truck', 'Stan Still', 'Ozzie Fenn'], models: BIG_MONSTERS, skill: [0.86, 1], level: 1, grade: 3,
  }],
  // which caravan it is goes with the league, and the last one has all three
  caravans: [{
    rounds: singles('caravans', 0, 'tower', 250, [
      ['tow-oval', 'BANK HOLIDAY TRAFFIC', 'Four laps of the oval, everybody with a four-berth on. What is left of it will do, as long as you bring it home.', caravanRace(OVAL_TRACK), 4],
      ['tow-pit', 'NO VACANCIES', 'The Pit, and the last one still towing wins. Lose your caravan and you are out, so go for theirs.', caravanDerby(PIT_BOWL)],
      ['tow-circuit', 'ARE WE NEARLY THERE YET', 'Three laps of the test circuit with a caravan on.', caravanRace(CIRCUIT), 3],
      ['tow-eight', 'CROSS COUNTRY', 'Three laps of the figure 8. They are longer than you think, and they stick out in the middle.', caravanRace(EIGHT), 3],
      ['tow-rally', 'THE SCENIC ROUTE', 'Three laps of the rallycross, and the crest will find out what is not tied down.', caravanRace(RALLY), 3],
    ]),
    final: { id: 'weekender', title: 'BANK HOLIDAY WEEKEND', blurb: 'The oval, the figure 8 and a caravan derby for double points, in one banger, with twenty minutes in the pits each time. A fresh caravan every day.', wants: 'tower', purse: 600, program: WEEKENDER, disc: 'caravans', tier: 0 },
    names: ['Sal Brannigan', 'Carrie Van', 'Wayne Bow', 'Holly Day', 'Otto Route', 'Annie Versary', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.5, 0.86], level: 0.75, grade: 0,
  }, {
    rounds: singles('caravans', 1, 'tower', 600, [
      ['tow-reg-circuit', 'NO CLAIMS BONUS', 'Four laps of the test circuit with a little teardrop on. Five seconds on your time for every wall that does not come home.', caravanRace(CIRCUIT, SMALL_CARAVAN, FINE), 4],
      ['tow-reg-quarry', 'ROUGH CAMPING', 'The Quarry Pit. The last one still towing wins, and the ledge does not care.', caravanDerby(QUARRY_PIT, SMALL_CARAVAN)],
      ['tow-reg-clover', 'JUNCTION SEVENTEEN', 'Three laps of the cloverleaf, with a caravan and three crossroads.', caravanRace(CLOVER, SMALL_CARAVAN), 3],
      ['tow-reg-rally', 'HANDLE WITH CARE', 'Three laps of the rallycross, five seconds a wall.', caravanRace(RALLY, SMALL_CARAVAN, FINE), 3],
      ['tow-reg-short', 'INDOOR POOL', 'Four laps of the short course. Nobody has ever got a whole caravan round it.', caravanRace(SHORT, SMALL_CARAVAN), 4],
    ]),
    final: { id: 'layby', title: 'LAY-BY TROPHY', blurb: 'Two races where every missing wall is five seconds, then the Quarry Pit for double points. Twenty minutes in the pits each time.', wants: 'tower', purse: 1500, program: LAY_BY, disc: 'caravans', tier: 1 },
    names: ['Sal Brannigan', 'Ray Diator', 'Belle Vue', 'Al Fresco', 'Bill Board', 'Penny Farthing', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.68, 0.95], level: 0.9, grade: 1,
  }, {
    rounds: singles('caravans', 2, 'tower', 1500, [
      ['tow-nat-oval', 'LONG VEHICLE', 'Five laps of the oval with six metres of caravan. It has two axles and its own ideas.', caravanRace(OVAL_TRACK, BIG_CARAVAN), 5],
      ['tow-nat-pit', 'ROOM AT THE INN', 'The Pit, in the big ones. The last one still towing wins.', caravanDerby(PIT_BOWL, BIG_CARAVAN)],
      ['tow-nat-circuit', 'CONTRAFLOW', 'Four laps of the test circuit, and the hairpin is not as wide as it was.', caravanRace(CIRCUIT, BIG_CARAVAN), 4],
      ['tow-nat-eight', 'GIVE WAY', 'Three laps of the figure 8 with six metres of caravan. Nobody will.', caravanRace(EIGHT, BIG_CARAVAN), 3],
      ['tow-nat-rally', 'CONTENTS MAY HAVE SETTLED', 'Three laps of the rallycross, five seconds a wall.', caravanRace(RALLY, BIG_CARAVAN, FINE), 3],
    ]),
    final: { id: 'tailback', title: 'THE GREAT TAILBACK', blurb: 'Three races with six metres of caravan on, then a derby in them for double points. Twenty minutes in the pits each time.', wants: 'tower', purse: 4000, program: TAILBACK, disc: 'caravans', tier: 2 },
    names: ['June Petrov', 'Sal Brannigan', 'Miles Behind', 'Dee Tour', 'Roland Butter', 'Laine Closure', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.78, 0.97], level: 0.95, grade: 2,
  }, {
    rounds: singles('caravans', 3, 'tower', 4000, [
      ['tow-min-clover', 'MINISTRY OF TRANSPORT', 'Four laps of the cloverleaf, five seconds a wall.', caravanRace(CLOVER, CARAVAN, FINE), 4],
      ['tow-min-pit', 'SECOND HOMES', 'The Pit, in the big ones, with the people who have won it.', caravanDerby(PIT_BOWL, BIG_CARAVAN)],
      ['tow-min-quarry', 'OFF THE BEATEN TRACK', 'Three laps of the sand quarry with a teardrop on. Both ledges, every time.', caravanRace(QUARRY, SMALL_CARAVAN), 3],
      ['tow-min-rally', 'THE WHITE LINE', 'Four laps of the rallycross with six metres of caravan, five seconds a wall.', caravanRace(RALLY, BIG_CARAVAN, FINE), 4],
      ['tow-min-ledge', 'PLANNING PERMISSION', 'The Quarry Pit with a four-berth on. Last one still towing.', caravanDerby(QUARRY_PIT)],
    ]),
    final: { id: 'dunroamincup', title: 'THE DUNROAMIN CUP', blurb: 'Three races and two derbies, all three kinds of caravan, one banger, and one visit to the pits, after the third.', wants: 'tower', purse: 10000, program: DUNROAMIN, disc: 'caravans', tier: 3 },
    names: ['June Petrov', 'Sal Brannigan', 'Norman Conquest', 'Crystal Clear', 'Rhoda Works', 'Hugo First', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.86, 1], level: 1, grade: 3,
  }],
  // full ones, then the racing ones, and both at the top
  tanks: [{
    rounds: singles('tanks', 0, 'tank', 500, [
      ['tank-circuit', 'THIN END OF THE WEDGE', 'Three laps of the test circuit in forty tonnes. Brake for the hairpin on the lap before.', race(CIRCUIT), 3],
      ['tank-scrap', 'SCRAP METAL', 'Forty seconds in the Crush Yard, one at a time. Whoever flattens the most cars wins.', SCRAP_METAL],
      ['tank-eight', 'RIGHT OF WAY', 'Three laps of the figure 8. In the middle, the heavier one has it.', FIGURE8, 3],
      ['tank-pit', 'BULL IN A CHINA SHOP', 'Two minutes in The Pit. Nothing here breaks easily, so it goes on points for hitting people.', TANK_DERBY],
      ['tank-oval', 'ROLLING STOCK', 'Four laps of the oval.', OVAL, 4],
    ]),
    final: { id: 'surplus', title: 'SURPLUS SUNDAY', blurb: 'Scrap metal, a race and two minutes in The Pit for double points, in one tank, with twenty minutes in the pits each time. Bring a flask.', wants: 'tank', purse: 1250, program: SURPLUS, disc: 'tanks', tier: 0 },
    names: ['Sal Brannigan', 'Doug Trench', 'Art Tillery', 'Barry Cade', 'Tanya Treadwell', 'Major Racket', 'Ozzie Fenn'], models: SUITS.tank.models, skill: [0.5, 0.86], level: 0.8, grade: 0,
  }, {
    rounds: singles('tanks', 1, 'racer', 1200, [
      ['tank-reg-rally', 'LOST THE TURRET', 'Four laps of the rallycross, racing tanks only. They go round corners sideways, mostly on purpose.', race(RALLY), 4],
      ['tank-reg-dunes', 'DESERT RATTLE', 'Three laps of the desert loop, racing tanks only.', race(LOOP), 3],
      ['tank-reg-quarry', 'GRAVEL AND GRAVITY', 'Four laps of the sand quarry, both ledges every time.', race(QUARRY), 4],
      ['tank-reg-short', 'MIND THE SEATS', 'Four laps of the short course inside the Dirt Dome.', race(SHORT), 4],
      ['tank-reg-oval', 'ALL IN A SPIN', 'Six laps of the oval.', race(OVAL_TRACK), 6],
    ]),
    final: { id: 'trackattack', title: 'TRACK ATTACK', blurb: 'Rallycross, the short course, and the desert for double points, in one racing tank, with twenty minutes in the pits each time.', wants: 'racer', purse: 3000, program: TRACK_ATTACK, disc: 'tanks', tier: 1 },
    names: ['Sal Brannigan', 'Gerry Canning', 'Ray Dar', 'Clare Voyant', 'Bridget Layer', 'Phil Trench', 'Ozzie Fenn'], models: SUITS.racer.models, skill: [0.68, 0.95], level: 0.9, grade: 1,
  }, {
    rounds: singles('tanks', 2, 'racer', 3000, [
      ['tank-nat-proving', 'WET WEATHER GEAR', 'Three laps of the Proving Ground, which was built for this.', race(PROVING), 3],
      ['tank-nat-pond', 'SKIMMING STONES', 'Straight across the Mill Pond, one at a time. The fastest out of the water wins, and slow ones sink.', SKIMMING],
      ['tank-nat-rattle', 'SLOW WORM', 'Two laps of Rattlesnake Run on tracks.', race(RATTLESNAKE), 2],
      ['tank-nat-quarry', 'OPEN CAST', 'Five laps of the sand quarry.', race(QUARRY), 5],
      ['tank-nat-dunes', 'DRY RUN', 'Four laps of the desert loop.', race(LOOP), 4],
    ]),
    final: { id: 'grandprix', title: 'PROVING GROUND GRAND PRIX', blurb: 'The pond, a lap of Rattlesnake Run, then three laps of the Proving Ground for double points, with fifteen minutes in the pits each time.', wants: 'racer', purse: 8000, program: GRAND_PRIX, disc: 'tanks', tier: 2 },
    names: ['Mags Kowal', 'Sal Brannigan', 'Ira Pair', 'Rusty Bolt', 'Trudy Bogg', 'Lou Snutts', 'Ozzie Fenn'], models: SUITS.racer.models, skill: [0.78, 0.97], level: 0.95, grade: 2,
  }, {
    // one of each, so it is as well to have kept the old one
    rounds: [
      ...singles('tanks', 3, 'racer', 8000, [['tank-min-proving', 'THE WATER BOARD', 'Four laps of the Proving Ground in racing tanks.', race(PROVING), 4]]),
      ...singles('tanks', 3, 'tank', 8000, [['tank-min-pit', 'ROBUST DISCUSSION', 'Two minutes in The Pit in full tanks. Points for hitting people.', TANK_DERBY]]),
      ...singles('tanks', 3, 'racer', 8000, [['tank-min-rattle', 'A LONG STORY', 'Two laps of Rattlesnake Run in racing tanks.', race(RATTLESNAKE), 2]]),
      ...singles('tanks', 3, 'tank', 8000, [['tank-min-scrap', 'PUBLIC SPENDING CUTS', 'Forty seconds in the Crush Yard in full tanks, one at a time. The most cars flattened wins.', SCRAP_METAL]]),
      ...singles('tanks', 3, 'racer', 8000, [['tank-min-rally', 'THE DEFENCE REVIEW', 'Five laps of the rallycross in racing tanks.', race(RALLY), 5]]),
    ],
    final: { id: 'heavybrigade', title: 'THE HEAVY BRIGADE', blurb: 'Five events in one full tank: scrap, the oval, the figure 8, the Proving Ground and The Pit, with one visit to the pits, after the third.', wants: 'tank', purse: 20000, program: HEAVY_BRIGADE, disc: 'tanks', tier: 3 },
    names: ['Mags Kowal', 'Sal Brannigan', 'General Mayhem', 'Helmut Strapp', 'Vi Bration', 'Morty Crewe', 'Ozzie Fenn'], models: SUITS.tank.models, skill: [0.86, 1], level: 1, grade: 3,
  }],
};
for (const l of LEAGUES.monsters) for (const p of l.rounds) if (p.def!.id.includes('sprint')) p.knockout = true;
/** Against the clock, for medals: one for each league. They pay like its events do, and score nothing */
const alone = (tier: number, wants: Wants, purse: number, def: EventDef, blurb: string): Poster => ({ id: def.id, title: def.label, blurb, wants, purse, tier, medals: true, def: { ...def, id: 'career-' + def.id } });
export const CHALLENGES: Record<Discipline, Poster[]> = {
  bangers: [
    alone(0, 'banger', 250, TWO_MINUTES, 'The Pit, and seven people after you. Bronze for 40 seconds, silver for 75, gold for two minutes. Hiding does not work.'),
    alone(1, 'banger', 600, GET_ME_HOME, 'Two laps of the figure 8 with a front wheel missing. Bronze under 1:20, silver under 1:07, gold under a minute. They give you the wheel back.'),
    alone(2, 'banger', 1500, BERYLS_COMING, 'The Pit, and two tanks. Bronze for 25 seconds, silver for 50, gold for 75.'),
  ],
  offroad: [
    alone(0, 'buggy', 250, EGG_TIMER, 'Two laps of the desert loop on your own. Bronze under 2:00, silver under 1:47, gold under 1:38.'),
    alone(1, 'truggy', 600, SECTION_HUNTER, 'One lap of Rattlesnake Run in six timed sections. Only your best one counts.'),
    alone(2, 'trophy', 1500, RATTLE_TRIAL, 'One lap of Rattlesnake Run on your own. Bronze under 2:35, silver under 2:18, gold under 2:10.'),
  ],
  monsters: [
    alone(0, 'monster', 400, CLEAR_EIGHT, 'Eight cars and three goes at them. Gold for clearing them first time, silver for the second, bronze for the third.'),
    alone(1, 'monster', 900, ON_EDGE, 'The Crush Yard, on two side wheels. Bronze for staying up 3 seconds, silver for 6, gold for 10, and 90 seconds to do it in.'),
  ],
  caravans: [
    alone(0, 'tower', 250, CROCKERY, 'Two laps of the figure 8 with a caravan on, and seven people without one. Bronze for 5 things still in it, silver for 9, gold for all 12.'),
    alone(1, 'tower', 600, PITCHED, 'The Campsite has one pitch left. Back a caravan on to it in 2 minutes for bronze, 65 seconds for silver, 40 for gold. Five seconds for every neighbour you hit.'),
    alone(2, 'tower', 1500, FERRY, 'Two laps of the rallycross with six metres of caravan on. Bronze under 1:35, silver under 1:21, gold under 1:14.'),
  ],
  tanks: [
    alone(0, 'tank', 500, UP_AND_OVER, 'The Crush Yard, and nineteen cars in it. Flatten all of them in 2:10 for bronze, 1:35 for silver, 1:15 for gold.'),
    alone(1, 'racer', 1200, TRACK_RECORD, 'Two laps of the sand quarry on your own. Bronze under 1:40, silver under 1:28, gold under 1:22.'),
    alone(2, 'racer', 3000, MILL_POND, 'Straight across the Mill Pond and out the other side. Bronze for leaving it at 55 km/h, silver 64, gold 70.'),
  ],
};
const champion = (name: string, model: CarModel, color: string, number: number, loadout: Partial<Loadout> = {}): Regular => ({ name, model, color, number, loadout: { ...DEFAULT_LOADOUT, ...loadout }, pers: rollPersonality(new Rng(number), { skill: 0.97, aggression: 0.85, consistency: 0.95 }) });
const LENNY = champion('Big Lenny', HEARSE, '#17171b', 13, { fitted: { power: 1 } }), DUSTY = champion('Dusty Rhoads', RAID_TRUCK, '#d9a066', 99, { fitted: { power: 1, brakes: 2 } });
const ROSA = champion('Rosa Vega', LIGHT_MONSTER, '#e84393', 21, { fitted: { grip: 1 } }), ARTHUR = champion('Arthur Itis', OLD_MONSTER, '#5b7f95', 74, { fitted: { power: 2, springs: 1 } }), FRANK = champion('Frank Furter', HEAVY_MONSTER, '#d8322a', 57, { fitted: { power: 2, brakes: 1 } });
const MAGS = champion('Mags Kowal', AGATHA, '#5d6b3f', 16, { fitted: { power: 3, grip: 2 } });
const JUNE = champion('June Petrov', DRIVEN_COACH, '#2f6f73', 52);
/** One against one, for what the other one drives. Mostly with the champion, for whoever has won the Ministry league. Won once, and never lost again */
export const DUELS: Record<Discipline, Poster[]> = {
  bangers: [{ id: 'lastride', title: 'THE LAST RIDE', blurb: 'Big Lenny wants a word. One against one in The Pit, first to win two, with fifteen minutes in the pits between.', wants: 'banger', purse: 5000, tier: 3, program: LAST_RIDE, against: LENNY }],
  offroad: [{ id: 'camelduel', title: "THE CAMEL'S BACK", blurb: 'Dusty Rhoads in eight tonnes of Dromedary, one lap of Rattlesnake Run, first one home.', wants: 'trophy', purse: 5000, tier: 3, def: { ...called(race(RATTLESNAKE), 'camelduel', "THE CAMEL'S BACK", 1), rivals: { count: 1, drivers: [DUSTY], level: 1, playerSlot: 0 } }, against: DUSTY }],
  // monster trucks have three, one for getting to each of the last two leagues and one for winning
  monsters: [
    { id: 'noraduel', title: 'SMALL BUT RUDE', blurb: 'Rosa Vega thinks that Nippy Nora is quicker than anything you own. The sprint, first to win two, with fifteen minutes in the pits between.', wants: 'monster', purse: 2500, tier: 2, from: 2, level: 0.9, program: bestOf('SMALL BUT RUDE', ['lanes', 'SPRINT'], ['lanes', 'SPRINT'], ['lanes', 'SPRINT']), against: ROSA },
    { id: 'grandadduel', title: 'RESPECT YOUR ELDERS', blurb: 'Arthur Itis and Grandad were doing this before you were born. Two wheels, the big jump and freestyle. First to win two.', wants: 'monster', purse: 5000, tier: 3, from: 3, level: 0.95, program: bestOf('RESPECT YOUR ELDERS', ['tiptoe', 'TIPTOE'], ['bigjump', 'JUMP'], ['domeshow', 'FREESTYLE']), against: ARTHUR },
    { id: 'barryduel', title: 'LAST ORDERS AT THE VAN', blurb: 'Frank Furter has shut the hatch and started Fat Barry. Crushing, a sprint and more crushing. First to win two.', wants: 'monster', purse: 7500, tier: 3, level: 1, program: bestOf('LAST ORDERS AT THE VAN', ['crushshow', 'CRUSHING'], ['lanes', 'SPRINT'], ['crushshow', 'CRUSHING']), against: FRANK },
  ],
  caravans: [{ id: 'duchessduel', title: 'NO HANGERS ON', blurb: 'June Petrov tows a caravan behind a coach called Duchess, and has never lost either. A derby, a race round the oval, a derby. First to win two.', wants: 'tower', purse: 5000, tier: 3, level: 1, program: bestOf('NO HANGERS ON', ['towpit', 'LAST ONE TOWING'], ['caravans', 'THE OVAL', 3], ['towpit', 'LAST ONE TOWING']), against: JUNE }],
  tanks: [{ id: 'agathaduel', title: 'OLDER AND WIDER', blurb: 'Mags Kowal has something over a hundred years old and as long as a bus, and says it still crushes. Scrap metal, a lap of the oval in each other\'s way, and scrap metal again. First to win two.', wants: 'tank', purse: 10000, tier: 3, level: 0.9, program: bestOf('OLDER AND WIDER', ['scrapmetal', 'SCRAP METAL'], ['oval', 'THE OVAL', 2], ['scrapmetal', 'SCRAP METAL']), against: MAGS }],
};

/**
 * The Mud Games: The Minister, one round in each discipline, for whoever has won all five of the Ministry leagues. The last
 * one is what decides it, and the four before it decide who gets away first.
 */
const minister = (model: CarModel, loadout: Partial<Loadout> = {}) => champion('The Minister', model, '#17171b', 1, loadout);
const SUIT_AND_TIE: Partial<Loadout> = { cage: 'full', bullBar: true, plating: 'doors', radiator: 'relocated', fitted: { power: 3, grip: 2, strength: 2 } };
const round = (games: number, wants: Wants, title: string, blurb: string, def: EventDef, against: Regular, laps?: number): Poster => ({ id: 'games-' + games, title, blurb, wants, purse: GAMES_PURSE, tier: 3, level: 1, games, against, def: { ...called(def, 'games-' + games, title, laps), ...(def.judged ? {} : { rivals: { count: 1, drivers: [against], level: 1, playerSlot: 1 } }) } });
export const GAMES_PURSE = 50000, GAMES_LOST = 1000;
const named = (id: string) => CAR_MODELS.find((m) => m.id === id)!;
export const GAMES: Poster[] = [
  round(0, 'banger', 'QUESTION TIME', 'Bangers, in The Pit. Two of you go in and one of you drives out.', PIT, minister(named('bison'), SUIT_AND_TIE)),
  round(1, 'tower', 'SECOND HOMES', 'Caravans, three laps of the figure 8. The Minister has several, and will not miss one.', caravanRace(EIGHT), minister(named('longhorn'), { fitted: { power: 3, grip: 2 } }), 3),
  round(2, 'trophy', 'FIELD VISIT', 'Off-road, two laps of the desert loop. The Minister is getting out and meeting people, at speed.', race(LOOP), minister(TROPHIES[0], { fitted: { power: 2, grip: 1 } }), 2),
  round(3, 'tank', 'DEFENCE BUDGET', 'Tanks, and a yard full of cars. Forty seconds each, and whoever flattens the most.', SCRAP_METAL, minister(OLGA, { fitted: { power: 2, grip: 2 } })),
  round(4, 'monster', 'THE HANDOVER', 'Monster trucks, two laps of the Proving Ground, against the state limousine. Whoever wins this one is the Minister.', race(PROVING), minister(STATE_CAR), 2),
];
/** s: what each round won or lost is worth at the start of the last one */
export const HEAD_START = 2.5;
export const headStart = (won: boolean[]) => won.reduce((s, w) => s + (w ? HEAD_START : -HEAD_START), 0);
/** nobody can buy the one that goes with the job, and nobody can keep it out of anything */
for (const w of ['banger', 'buggy', 'truggy', 'trophy', 'monster', 'tank', 'racer'] as Wants[]) SUITS[w].also = [...(SUITS[w].also ?? []), STATE_CAR];
export const LEGENDS = [...DISCIPLINES.flatMap((d) => DUELS[d].map((p) => p.against!.model)), STATE_CAR];
export const LEAGUE_POSTERS = DISCIPLINES.flatMap((d) => LEAGUES[d].flatMap((l) => [...l.rounds, l.final]));

/** The seven regulars of a league: the same drivers in the same vehicles all season, and as good as they were last time */
export function regulars(seed: number, disc: Discipline, tier: number): Regular[] {
  const l = LEAGUES[disc][tier], rng = new Rng(seed + DISCIPLINES.indexOf(disc) * 5003 + tier * 401), [lo, hi] = l.skill, last = l.names.length - 1;
  const paints = [...PAINTS].sort(() => rng.next() - 0.5), numbers = Array.from({ length: 89 }, (_, i) => i + 10).sort(() => rng.next() - 0.5);
  return l.names.map((name, i) => {
    // Sal is the one to beat, and off-road that takes the right thing to do it in. Ozzie is happy to be there
    const skill = i === 0 ? hi : i === last ? lo : lo + (hi - lo) * rng.next(), pers = rollPersonality(rng, { skill }), any = rng.pick(l.models), model = i === 0 && disc === 'offroad' ? l.models[0] : any;
    let loadout: Loadout = l.models === CAR_MODELS ? rivalPrep(pers, rng) : { ...DEFAULT_LOADOUT };
    if (l.grade && i !== last) {
      const fitted: Loadout['fitted'] = {}, slots: PartSlot[] = ['power', 'grip', 'springs', 'brakes', 'strength'];
      for (const s of slots) if (rng.next() < 0.6) fitted[s] = rng.int(1, l.grade);
      loadout = { ...loadout, fitted };
    }
    return { name, model, color: paints[i % paints.length], number: numbers[i], loadout, pers };
  });
}

/** how one discipline stands: which league, and everybody's points this season by name */
export interface Table { tier: number; points: Record<string, number> }
/** how a season came out, until it has been read */
export interface SeasonEnd { disc: Discipline; tier: number; rows: [name: string, points: number][]; place: number; up: boolean }

/** everybody in it, best first. On level points the player is ahead, because it is their career */
export function standings(t: Table, disc: Discipline): [name: string, points: number][] {
  return [YOU, ...LEAGUES[disc][t.tier].names].map((n): [string, number] => [n, t.points[n] ?? 0]).sort((a, b) => b[1] - a[1]);
}
export const placeIn = (t: Table, disc: Discipline) => standings(t, disc).findIndex(([n]) => n === YOU) + 1;

/** points for an event, from who came where */
export function score(t: Table, order: string[], final: boolean) {
  order.forEach((n, i) => { t.points[n] = (t.points[n] ?? 0) + (POINTS[i] ?? 0) * (final ? 2 : 1); });
}
/** how it went for the rest of them when nobody saw it. The good ones do better, but not every time */
export const unseen = (who: Regular[], rng: Rng) => who.map((r) => ({ n: r.name, s: r.pers.skill + rng.next() * 0.5 })).sort((a, b) => b.s - a.s).map((r) => r.n);
