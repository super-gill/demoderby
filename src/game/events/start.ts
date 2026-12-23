import { Arena, grid } from '../../sim/arena';
import { Car } from '../../sim/car';
import { CAR_MODELS, CarModel, COACH, DRIVER_NAMES, PAINTS, modelHandling } from '../../sim/data';
import { DEFAULT_LOADOUT, Loadout } from '../../sim/damage';
import { DirtFeel, SoftGround } from '../../sim/dirt';
import type { Handling } from '../../sim/types';
import { Rng } from '../../sim/vec';
import { World } from '../../sim/world';
import { AIDriver } from '../ai/driver';
import { describe, rollPersonality } from '../ai/personality';
import type { Controller } from '../controllers';
import type { EventDef, Run, Say, Series, ShowSettings, Store } from './event';

/** What the player brings to it */
export interface Entry {
  /** picked in the menu, for events that leave it to them */
  model: CarModel;
  paint: string;
  loadout: Loadout;
  /** what they have tuned on a vehicle */
  tuned(m: CarModel): Partial<Handling> | undefined;
  driver(c: Car): Controller;
}
export interface Conditions { seed: number; show: ShowSettings; dirt?: DirtFeel; store: Store; say: Say; series?: Series | null }

/** Gets an event ready to go. Nothing here touches the page, so checks can run events too. */
export function startEvent(def: EventDef, entry: Entry, { seed, show, dirt, store, say, series = null }: Conditions): Run {
  const arena = def.arena(show);
  if (dirt && arena.terrain instanceof SoftGround) arena.terrain.feel = dirt;
  const w = new World(arena, def.mode, seed, def.timeLimit?.(show)), rng = new Rng(seed);
  const run: Omit<Run, 'me'> = { def, w, controllers: [], rng, seed, paint: entry.paint, series, store, say };
  const me = series ? series.field(run, entry.driver) : field(run, entry), full: Run = Object.assign(run, { me });
  if (arena.parked) parkCars(full, rng);
  def.setup?.(full);
  w.stand();
  if (def.mode === 'track') w.raceLaps = series?.laps ?? def.laps ?? 5;
  return full;
}

/** the player and whoever turns up for a single event */
function field({ def, w, rng, seed, controllers }: Omit<Run, 'me'>, entry: Entry): Car {
  const { arena } = w, model = def.vehicle ?? entry.model, tuned = entry.tuned(model), r = def.rivals, mine = r?.playerSlot ?? 0;
  // a trailer needs the slot behind it too
  if (model.bus || def.tow) makeRoom(arena, model.bus ? mine : undefined, !!def.tow);
  const at = arena.spawns[mine];
  const me = new Car(model, 'You', entry.paint, 7, at.p, at.angle, entry.loadout, tuned ? { ...modelHandling(model), ...tuned } : undefined);
  me.isPlayer = true;
  w.cars.push(me);
  controllers.push(entry.driver(me));
  if (def.tow) bring(w, me, def.tow);
  const names = [...DRIVER_NAMES].sort(() => rng.next() - 0.5), paints = otherPaints(entry.paint);
  const numbers = Array.from({ length: 89 }, (_, i) => i + 10).filter((x) => x !== 7).sort(() => rng.next() - 0.5);
  const turn = r?.models ? rng.int(0, r.models.length - 1) : 0;
  for (let i = 0; i < (r?.count ?? 0); i++) {
    const s = arena.spawns[(i + (i >= mine ? 1 : 0)) % arena.spawns.length];
    const m = r!.models ? r!.models[(i + turn) % r!.models.length] : r!.model ?? rng.pick(CAR_MODELS);
    const lo: Loadout = r!.model || r!.models ? DEFAULT_LOADOUT : {
      bullBar: rng.next() < 0.3, radiator: rng.pick(['stock', 'stock', 'heavy', 'relocated']), cage: rng.pick(['none', 'half', 'full']),
      tyres: rng.pick(['street', 'dirt', 'reinforced']), engineTune: rng.pick(['stock', 'stock', 'hot']), fuelCell: rng.next() < 0.4,
    };
    const c = new Car(m, names[i], paints[i % paints.length], numbers[i], s.p, s.angle, lo);
    w.cars.push(c);
    if (def.tow) bring(w, c, def.tow);
    const pers = rollPersonality(rng, r!.driver?.(i) ?? {}), ai = new AIDriver(c.id, seed + i * 77, pers, def.ai);
    c.tag = describe(pers);
    ai.passive = !!r!.parked;
    controllers.push(ai);
  }
  return me;
}

/** samples of the centre line from one row of the grid to the next, for cars and for cars with something on the back */
const TOWING = 7;

/** hitch something new on behind, in the same colours */
export function bring(w: World, c: Car, what: CarModel) {
  const t = new Car(what, `${c.isPlayer ? 'Your' : c.name + "'s"} caravan`, c.color, c.number, c.pos, c.angle);
  w.cars.push(t);
  w.hook(c, t);
  return t;
}

export const otherPaints = (mine: string) => PAINTS.filter((p) => p !== mine);

/** a coach on the start grid needs a longer slot than a car */
export function makeRoom(arena: Arena, slot = Infinity, towing = false) {
  if (arena.centerline) arena.spawns = grid(arena.centerline, arena.trackWidth!, slot, towing ? TOWING : undefined);
}

/** fill the place with scrap to drive over */
function parkCars({ w, paint }: Run, rng: Rng) {
  const paints = otherPaints(paint);
  w.arena.parked!.forEach((s, i) => {
    const body = s.kind === 'coach' ? COACH : CAR_MODELS.find((m) => m.cls === s.kind) ?? rng.pick(CAR_MODELS);
    const c = new Car(body, 'Scrapper', paints[i % paints.length], rng.int(10, 98), s.p, s.angle);
    c.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    w.cars.push(c);
  });
}

/** clear the wreckage and line up a new lot, but never drop one on the player */
export function freshCars(run: Run, seed: number) {
  const { w, me } = run;
  w.cars = w.cars.filter((c) => c === me);
  parkCars(run, new Rng(seed));
  w.cars = w.cars.filter((c) => c === me || Math.hypot(c.pos.x - me.pos.x, c.pos.y - me.pos.y) > 6);
  w.stand();
}
