import type { Arena } from '../../sim/arena';
import type { Car } from '../../sim/car';
import type { CarModel } from '../../sim/data';
import type { Kind } from '../../sim/garage';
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

/** Who else turns up */
export interface Rivals {
  count: number;
  /** what they drive, as standard: the nth gets the nth of these, and round again. Left out, any ordinary car with parts picked at random */
  models?: CarModel[];
  /** what is fixed about the driver of the nth, quickest first; the rest of them is rolled */
  driver?(i: number): Partial<Personality>;
  /** parked until somebody wakes them */
  parked?: boolean;
  /** where the player starts among them, counted from the front */
  playerSlot?: number;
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
 * Everything there is to say about one event. The menu, the start, the keys, the messages and the results all read
 * this, so a new event is one of these and a place in `MENU` (index.ts), and nothing about the others changes.
 */
export interface EventDef {
  id: string;
  /** on its button, and what colour that is: the main events and the practice ones stand out from the rest */
  label: string;
  tone?: 'main' | 'practice';

  /** the rules the world itself keeps. An event with rules of its own is `event`, and sets `w.event` in `setup` */
  mode: Mode;
  arena(show: ShowSettings): Arena;
  /** s, for the modes that run against the clock */
  timeLimit?(show: ShowSettings): number;
  /** for a race */
  laps?: number;
  /** the kinds of vehicle it is any good in: the menu offers it to those and no others. Left out, all of them. The player always drives what they picked */
  suits?: Kind[];
  rivals?: Rivals;
  /** what everybody has on the back, the player too */
  tow?: CarModel;
  /** how rivals drive here */
  ai: AIProfile;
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
  /** the results, or `again` to go straight into another go. Left out, whoever is still running by points, then the wrecked */
  results?(run: Run): Results | 'again';
}

/** Several events with something carried from one to the next, like a banger night. It borrows their definitions and says what is different. */
export interface Series {
  /** of the event it is on, if that is a race */
  laps: number;
  /** puts everybody on the grid, and says which is the player */
  field(run: Omit<Run, 'me'>, driver: (c: Car) => Controller): Car;
  intro(run: Run): void;
  results(run: Run): Results;
  /** the big button on the results */
  next(): void;
}

/** for an event where parked cars are there to be wrecked: nobody needs telling */
export const scrapNews = (e: SimEvent, { w }: Run) => e.t === 'wreck' && !w.car(e.car)!.truck;
