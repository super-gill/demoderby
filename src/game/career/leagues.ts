import { BEACH_BUGGY, BUGGIES, CAR_MODELS, CarModel, PAINTS, TRUGGIES, TRUGGY } from '../../sim/data';
import { DEFAULT_LOADOUT, Loadout, PartSlot } from '../../sim/damage';
import { Rng } from '../../sim/vec';
import { rollPersonality } from '../ai/personality';
import type { Regular } from '../events/event';
import { EGG_TIMER, GET_ME_HOME, SECTION_HUNTER, TWO_MINUTES } from '../events/challenges';
import { DERBY, PIT } from '../events/derby';
import { CIRCUIT, CLOVER, LOOP, OVAL_TRACK, QUARRY, QUARRY_PIT, RALLY, SHORT } from '../events/places';
import { CARAVAN_OVAL, FIGURE8, OVAL, race } from '../events/race';
import type { EventDef } from '../events/event';
import { BANGER_NIGHT, POINTS, Program } from '../night';
import { rivalPrep } from '../prep';

/**
 * The leagues. A season is six weeks, the same six for every discipline, and there is one event a week: what is not gone to is
 * missed, and the others score without you. The last week is the championships, for double points. The top three go up.
 */
export type Discipline = 'bangers' | 'offroad';
export const DISCIPLINES: Discipline[] = ['bangers', 'offroad'];
export const NAMES: Record<Discipline, string> = { bangers: 'BANGERS', offroad: 'OFF-ROAD' };
/** as many as there are so far */
export const TIERS = ['LOCAL', 'REGIONAL'];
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
  /** the first win brings a buggy home */
  buggy?: boolean;
}
export type Wants = 'banger' | 'buggy' | 'truggy';
/** what may be taken to it */
export const SUITS: Record<Wants, { models: CarModel[]; name: string; /** what is lent to anybody without one */ loan: CarModel }> = {
  banger: { models: CAR_MODELS, name: 'bangers', loan: CAR_MODELS.find((m) => m.id === 'mule')! },
  buggy: { models: BUGGIES, name: 'buggies', loan: BEACH_BUGGY },
  truggy: { models: TRUGGIES, name: 'truggies and stadium trucks', loan: TRUGGY },
};

const called = (def: EventDef, id: string, label: string, laps?: number): EventDef => ({ ...def, id: 'career-' + id, label, ...(laps ? { laps } : {}) });
type Row = [id: string, title: string, blurb: string, def: EventDef, laps?: number];
const singles = (disc: Discipline, tier: number, wants: Wants, purse: number, rows: Row[]): Poster[] => rows.map(([id, title, blurb, def, laps]) => ({ id, title, blurb, wants, purse, disc, tier, def: called(def, id, title, laps) }));

const SANDPIT: Program = { name: 'SANDPIT SERIES', minutes: 30, events: [
  { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 2, mul: 1 }, { venue: 'circuit', title: 'TEST CIRCUIT', name: 'Circuit', laps: 3, mul: 1 }, { venue: 'desert', title: 'FINAL: DESERT LOOP', name: 'Desert', laps: 2, mul: 1 }] };
const RUST_BUCKET: Program = { name: 'RUST BUCKET SERIES', minutes: 15, events: [
  { venue: 'oval', title: 'SPEEDWAY OVAL', name: 'Oval', laps: 4, mul: 1 }, { venue: 'rallycross', title: 'RALLYCROSS', name: 'Rallycross', laps: 2, mul: 1 }, { venue: 'cloverleaf', title: 'CLOVERLEAF', name: 'Cloverleaf', laps: 3, mul: 1 }, { venue: 'quarrypit', title: 'FINAL: THE QUARRY PIT', name: 'Final', laps: 0, mul: 2 }] };
const DUST_UP: Program = { name: 'DUST-UP TROPHY', minutes: 20, events: [
  { venue: 'quarry', title: 'SAND QUARRY', name: 'Quarry', laps: 3, mul: 1 }, { venue: 'desert', title: 'DESERT LOOP', name: 'Desert', laps: 2, mul: 1 }, { venue: 'shortcourse', title: 'FINAL: STADIUM SHORT COURSE', name: 'Stadium', laps: 5, mul: 2 }] };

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
      ['reg-quarry', 'ROCK BOTTOM', 'A derby in the Quarry Pit. The ledge is for shoving people off.', { ...DERBY, id: 'quarrypit', label: 'QUARRY PIT', arena: QUARRY_PIT.arena }],
    ]),
    final: { id: 'rust', title: 'RUST BUCKET SERIES', blurb: 'Three races and the Quarry Pit in one car, with only fifteen minutes in the pits each time.', wants: 'banger', purse: 1500, program: RUST_BUCKET, disc: 'bangers', tier: 1 },
    names: ['Sal Brannigan', 'Knuckles Moran', 'Pearl Hemsley', 'Terry Rust', 'Brenda Crank', 'Stan Girdle', 'Ozzie Fenn'], models: CAR_MODELS, skill: [0.68, 0.95], level: 0.9, grade: 1,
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
  }],
};
/** Against the clock, for medals: one for each league. They pay like its events do, and score nothing */
const alone = (tier: number, wants: Wants, purse: number, def: EventDef, blurb: string): Poster => ({ id: def.id, title: def.label, blurb, wants, purse, tier, medals: true, def: { ...def, id: 'career-' + def.id } });
export const CHALLENGES: Record<Discipline, Poster[]> = {
  bangers: [
    alone(0, 'banger', 250, TWO_MINUTES, 'The Pit, and seven people after you. Bronze for 40 seconds, silver for 75, gold for two minutes. Hiding does not work.'),
    alone(1, 'banger', 600, GET_ME_HOME, 'Two laps of the figure 8 with a front wheel missing. Bronze under 1:20, silver under 1:07, gold under a minute. They give you the wheel back.'),
  ],
  offroad: [
    alone(0, 'buggy', 250, EGG_TIMER, 'Two laps of the desert loop on your own. Bronze under 2:00, silver under 1:47, gold under 1:38.'),
    alone(1, 'truggy', 600, SECTION_HUNTER, 'One lap of Rattlesnake Run in six timed sections. Only your best one counts.'),
  ],
};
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
