import { CARAVAN, CarModel, DOT, MONSTER_TRUCK, PLAYER_MODELS, RACING_DOT, RACING_TANK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../../sim/data';
import { EVERYTHING, Kind, kindOf } from '../../sim/garage';
import { CHALLENGES } from './challenges';
import { DERBY, caravanDerby } from './derby';
import { drive } from './drive';
import type { EventDef } from './event';
import { show } from './freestyle';
import { BIG_JUMP } from './jump';
import { CRUSH, DOME, EIGHT, JUMP, PROVING, Place, RATTLESNAKE, SPRINT_LANES } from './places';
import { caravanRace, race } from './race';
import { SPRINT_RACE } from './sprint';

/** Who turns up against you */
export type Crowd = 'cars' | 'same' | 'kind' | 'any';

/** Something to do, once there is somewhere to do it. New ones go in `GAMES` */
export interface Game {
  id: string;
  title: string;
  blurb: string;
  /** what is missing here, if it cannot be played at a place. Being a daft idea there is no reason */
  needs?(at: Place): string | null;
  /** the one place it is played, if it is made for that */
  home?: Place;
  /** nobody else is in it, or everybody can have a caravan on */
  alone?: boolean;
  tows?: boolean;
  event(at: Place, towing: boolean): EventDef;
}

const SCRAP = [CRUSH, DOME, JUMP, SPRINT_LANES], scrap = (at: Place) => SCRAP.includes(at);
const only = (home: Place) => ({ home, needs: (at: Place) => (at === home ? null : `Only at ${home.title}`) });

export const DRIVE: Game = { id: 'drive', title: 'JUST DRIVE', blurb: 'No rules, no clock. R makes it as new', tows: true, event: (at) => drive(at, scrap(at)) };
export const RACE: Game = { id: 'race', title: 'RACE', blurb: 'First over the line', needs: (at) => (at.laps ? null : 'Needs a track'), tows: true, event: (at, towing) => (towing ? caravanRace(at) : race(at)) };
export const LAST: Game = { id: 'derby', title: 'DERBY', blurb: 'Last one running wins, or still towing', tows: true, event: (at, towing) => (towing ? caravanDerby(at) : { ...DERBY, id: 'derby', label: `DERBY: ${at.title}`, arena: at.arena, chase: at.chase }) };
export const SHOW: Game = { id: 'show', title: 'STUNT SHOW', blurb: 'Air, flips and wheelies for points, against the clock', alone: true, tows: true, event: (at) => show(at, scrap(at)) };
export const LEAP: Game = { id: 'jump', title: 'BIG JUMP', blurb: 'Clear the cars and more go in. Three misses and you are out', ...only(JUMP), alone: true, event: () => BIG_JUMP };
export const DASH: Game = { id: 'sprint', title: 'SPRINT', blurb: 'Side by side, three rounds to the title', ...only(SPRINT_LANES), event: () => SPRINT_RACE };
export const GAMES: Game[] = [DRIVE, RACE, LAST, SHOW, LEAP, DASH, ...CHALLENGES.map(({ def, at, blurb }): Game => ({ id: def.id, title: def.label, blurb, ...only(at), alone: !def.rivals, event: () => def }))];

export interface Choice { model: CarModel; at: Place; game: Game; crowd: Crowd; towing: boolean }

/** what fills in the crowd until somebody chooses: bangers for bangers and oddities, and a mixed field of its own sort for a truck or a tank */
const USUAL: Record<Kind, Crowd> = { car: 'cars', odd: 'cars', offroad: 'kind', monster: 'kind', tank: 'kind' };
export const usualCrowd = (m: CarModel): Crowd => USUAL[kindOf(m)];
/** more of its own sort. Racing tanks keep to themselves, being so far apart from the full ones, and the tiny ones stay out of it: the others would tread on them */
const kinOf = (m: CarModel) => (kindOf(m) !== 'tank' ? EVERYTHING.filter((o) => kindOf(o) === kindOf(m)) : (RACING_TANKS.includes(m) ? RACING_TANKS : TANKS).filter((o) => o !== DOT && o !== RACING_DOT));
const fieldOf = (crowd: Crowd, m: CarModel) => ({ cars: undefined, same: [m], kind: kinOf(m), any: EVERYTHING })[crowd];

/** The event that a choice comes to */
export function eventFor({ model, at, game, crowd, towing }: Choice): EventDef {
  const tow = towing && !!game.tows, def = game.event(at, tow), models = fieldOf(crowd, model);
  return { ...def, tow: def.tow ?? (tow ? CARAVAN : undefined), rivals: def.rivals && { ...def.rivals, models } };
}

/** The games that are more than the sum of their parts: one press fills in the rest. Yours is kept if it is the right kind of thing */
export interface Setup { id: string; title: string; model: CarModel; at: Place; game: Game; towing?: boolean }
export const SETUPS: Setup[] = [
  { id: 'freestyle', title: 'FREESTYLE', model: MONSTER_TRUCK, at: DOME, game: SHOW },
  { id: 'jump', title: 'BIG JUMP', model: MONSTER_TRUCK, at: JUMP, game: LEAP },
  { id: 'sprint', title: 'SPRINT', model: MONSTER_TRUCK, at: SPRINT_LANES, game: DASH },
  { id: 'caravans', title: 'CARAVAN RACE', model: PLAYER_MODELS[1], at: EIGHT, game: RACE, towing: true },
  { id: 'desert', title: 'DESERT RACE', model: TROPHY_TRUCK, at: RATTLESNAKE, game: RACE },
  { id: 'tanks', title: 'TANK RACE', model: RACING_TANK, at: PROVING, game: RACE },
];
export const fill = (s: Setup, mine: CarModel): Choice => { const model = kindOf(mine) === kindOf(s.model) ? mine : s.model; return { model, at: s.at, game: s.game, crowd: usualCrowd(model), towing: !!s.towing }; };
