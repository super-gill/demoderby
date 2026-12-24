import type { Arena } from '../../sim/arena';
import type { Car } from '../../sim/car';
import type { Loadout } from '../../sim/damage';
import type { CarModel } from '../../sim/data';
import type { Rng } from '../../sim/vec';
import type { Mode, SimEvent, World } from '../../sim/world';
import type { AIProfile } from '../ai/driver';
import type { Personality } from '../ai/personality';
import type { Controller } from '../controllers';

/** Where bests and choices are kept between visits */
export interface Store { get(k: string): string | null; set(k: string, v: string): void }

/** The message feed and the big line in the middle of the screen */
export interface Say { push(text: string, color?: string): void; flash(text: string, secs?: number, color?: string): void }
export const WHITE = '#e8e2d0', YELLOW = '#ffd23a', GREEN = '#58d16a', RED = '#ff4a32';

/** From the tuning panel: how long a freestyle run is, and how big ramps are */
export interface ShowSettings { secs: number; size: number }

/** Somebody who is there every week, in the same vehicle */
export interface Regular { name: string; model: CarModel; color: string; number: number; loadout: Loadout; pers: Personality }

/** Who else turns up */
export interface Rivals {
  count: number;
  /** each of them gets any one of these, as standard. Left out, any ordinary car with parts picked at random */
  models?: CarModel[];
  /** what is fixed about the driver of the nth, quickest first; the rest of them is rolled */
  driver?(i: number): Partial<Personality>;
  /** how good they all are, 0 to 1. Left out, LEVEL in ai/driver.ts */
  level?: number;
  /** these ones, rather than anybody. As many of them as there is room for, in this order */
  drivers?: Regular[];
  /** parked until somebody wakes them */
  parked?: boolean;
  /** where the player starts among them, counted from the front */
  playerSlot?: number;
}

/** Something done one at a time, for a score. The others have been before the player, so nobody has to watch them */
export interface Judged {
  /** what is being counted */
  what: string;
  /** what the player got. More is better, so a time counts down from nothing, and not getting there at all is -Infinity */
  mine(run: Run): number;
  /** what a driver that good (0 to 1) gets on the day */
  theirs(skill: number, rng: Rng): number;
  /** if one of them was out there with the player, what they really got */
  seen?(run: Run, name: string): number | undefined;
  say(score: number): string;
}

export interface Results { title: string; /** rows of the table */ table: string; /** the big button, RUN IT BACK unless it says so */ again?: string; menu?: string }

/** One go at an event, from the grid to the results */
export interface Run {
  def: EventDef;
  w: World;
  me: Car;
  controllers: Controller[];
  /** for setting it up. What happens in it runs on the world's own */
  rng: Rng;
  seed: number;
  paint: string;
  series: Series | null;
  store: Store;
  say: Say;
}

/**
 * Everything there is to say about one event. The start, the keys, the messages and the results all read this.
 * What the menu offers is made into one of these by `eventFor` (arcade.ts).
 */
export interface EventDef {
  id: string;
  /** what it is called */
  label: string;

  /** the rules the world itself keeps. An event with rules of its own is `event`, and sets `w.event` in `setup` */
  mode: Mode;
  arena(show: ShowSettings): Arena;
  /** s, for the modes that run against the clock */
  timeLimit?(show: ShowSettings): number;
  /** for a race */
  laps?: number;
  rivals?: Rivals;
  /** what everybody has on the back, the player too */
  tow?: CarModel;
  /** on a track, everybody starts in two rows behind the line. `facing` has half of them come the other way instead */
  lineUp?: 'facing';
  /** how rivals drive here */
  ai: AIProfile;
  /** and what drives differently from the rest of them, if anything does */
  aiFor?(m: CarModel): AIProfile | undefined;
  /** too fast to drive from above: switches to the chase camera, unless the driver has chosen for themselves */
  chase?: boolean;

  /** what R does besides getting it back on its wheels: `track` puts it back on the course with its damage, `repair` makes it as new, `start` takes it back to the gate if it is stuck */
  reset?: 'track' | 'repair' | 'start';
  /** R still repairs it once it is wrecked, and this is what says so */
  wreckedHint?: string;
  /** what 1 does: a fresh lot of parked cars, or wakes and parks the rivals */
  one?: 'fresh' | 'wake';
  /** once the player is out, watch the others */
  spectate?: boolean;
  /** the line along the bottom of the screen */
  hint: string | ((me: Car) => string);

  /** pressed in the menu, not carried on from the last go: forget rounds, misses and the like */
  fresh?(): void;
  /** everybody is on the grid: add what else it needs */
  setup?(run: Run): void;
  /** what it says as it starts */
  intro?(run: Run): void;
  /** something happened. True if that is all there is to say about it, otherwise it is announced as usual */
  news?(e: SimEvent, run: Run): boolean;
  /** once a frame */
  tick?(run: Run): void;
  /** the moment it is over, a couple of seconds before the results */
  ended?(run: Run): void;
  /** for something done alone: 1 gold, 2 silver, 3 bronze, 4 none */
  medal?(run: Run): number;
  /** in a league, how it is decided who came where, if they are not all in it together */
  judged?: Judged;
  /** the results, or `again` to go straight into another go. Left out, whoever is still running by points, then the wrecked */
  results?(run: Run): Results | 'again';
}

/** Several events with something carried from one to the next, like a banger night. It borrows their definitions and says what is different. */
export interface Series {
  /** of the event it is on, if that is a race */
  laps?: number;
  /** it counts for something: no tuning, and walking out of it is coming last */
  career?: boolean;
  /** puts everybody on the grid, and says which is the player */
  field(run: Omit<Run, 'me'>, driver: (c: Car) => Controller): Car;
  intro(run: Run): void;
  results(run: Run): Results | 'again';
  /** once a frame while it is on, with everything that has happened since the last time */
  watch?(run: Run, events: Run['w']['events']): void;
  /** the big button on the results */
  next(): void;
}

/** for an event where parked cars are there to be wrecked: nobody needs telling */
export const scrapNews = (e: SimEvent, { w }: Run) => e.t === 'wreck' && w.car(e.car)!.scrap;
