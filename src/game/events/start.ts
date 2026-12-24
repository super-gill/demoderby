import { Arena, Spawn, distToLine, grid } from '../../sim/arena';
import { Car } from '../../sim/car';
import { CAR_MODELS, CarModel, COACH, DRIVER_NAMES, PAINTS, modelHandling } from '../../sim/data';
import { DEFAULT_LOADOUT, Loadout } from '../../sim/damage';
import { DirtFeel, SoftGround } from '../../sim/dirt';
import type { Handling } from '../../sim/types';
import { Rng, Vec } from '../../sim/vec';
import { World } from '../../sim/world';
import { AIDriver, LEVEL } from '../ai/driver';
import { describe, rollPersonality } from '../ai/personality';
import { driven } from '../career/parts';
import type { Controller } from '../controllers';
import type { EventDef, Run, Say, Series, ShowSettings, Store } from './event';

/** What the player brings to it */
export interface Entry {
  /** picked in the menu */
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
export function field({ def, w, rng, seed, controllers }: Omit<Run, 'me'>, entry: Entry): Car {
  const { arena } = w, { model } = entry, tuned = entry.tuned(model), r = def.rivals, mine = r?.playerSlot ?? 0;
  const theirs = Array.from({ length: r?.count ?? 0 }, (_, i) => (r!.drivers ? r!.drivers[i].model : r!.models ? rng.pick(r!.models) : null)), all = [...theirs];
  all.splice(mine, 0, model);
  lineUp(arena, all, def);
  const at = arena.spawns[mine];
  const me = new Car(model, 'You', entry.paint, 7, at.p, at.angle, entry.loadout, tuned ? { ...modelHandling(model), ...tuned } : undefined);
  me.isPlayer = true;
  w.cars.push(me);
  controllers.push(entry.driver(me));
  if (def.tow) bring(w, me, def.tow);
  const names = [...DRIVER_NAMES].sort(() => rng.next() - 0.5), paints = otherPaints(entry.paint);
  const numbers = Array.from({ length: 89 }, (_, i) => i + 10).filter((x) => x !== 7).sort(() => rng.next() - 0.5);
  for (let i = 0; i < (r?.count ?? 0); i++) {
    const s = arena.spawns[i + (i >= mine ? 1 : 0)];
    const m = theirs[i] ?? rng.pick(CAR_MODELS), who = r!.drivers?.[i];
    const lo: Loadout = who ? who.loadout : theirs[i] ? DEFAULT_LOADOUT : {
      bullBar: rng.next() < 0.3, radiator: rng.pick(['stock', 'stock', 'heavy', 'relocated']), cage: rng.pick(['none', 'half', 'full']),
      tyres: rng.pick(['street', 'dirt', 'reinforced']), engineTune: rng.pick(['stock', 'stock', 'hot']), fuelCell: rng.next() < 0.4,
    };
    const c = new Car(m, who?.name ?? names[i], who?.color ?? paints[i % paints.length], who?.number ?? numbers[i], s.p, s.angle, lo, handlingOf(m, lo));
    w.cars.push(c);
    if (def.tow) bring(w, c, def.tow);
    const pers = who?.pers ?? rollPersonality(rng, r!.driver?.(i) ?? {}), ai = new AIDriver(c.id, seed + i * 77, pers, def.aiFor?.(m) ?? def.ai);
    c.tag = describe(pers);
    ai.level = r!.level ?? LEVEL;
    ai.passive = !!r!.parked;
    controllers.push(ai);
  }
  return me;
}

/** samples of the centre line from one row of the grid to the next, for cars and for cars with something on the back */
const TOWING = 7;

/** how much road one of them takes up on the grid, m, and what is left clear in front of it */
const lengthOf = (m: CarModel | null, tow?: CarModel) => (m?.length ?? 5) + (tow ? tow.length + tow.trailer!.bar : 0), CLEAR = 3;
/** how far from anything solid or on wheels somebody starts, where there is no grid, m */
const ELBOW = 5;

/** Somewhere to start for each of them (null is any ordinary car), wherever this is and however big they are */
export function lineUp(arena: Arena, all: (CarModel | null)[], { tow, lineUp: way, mode }: EventDef) {
  const n = all.length, line = arena.centerline, long = Math.max(...all.map((m) => lengthOf(m, tow))), plain = all.every((m) => !m || CAR_MODELS.includes(m));
  if (line) {
    // alone, it starts where the place says
    if (n === 1 && !tow && !all[0]!.bus) return;
    if (way === 'facing') { arena.spawns = joust(line, n, long); return; }
    // rows are counted in points of the line, 2 m apart
    if (plain) makeRoom(arena, undefined, !!tow);
    else if (n === 1 || (all.filter((m) => m?.bus).length === 1 && all.every((m) => !m || m.bus || CAR_MODELS.includes(m)))) makeRoom(arena, all.findIndex((m) => m?.bus), !!tow);
    else arena.spawns = grid(line, arena.trackWidth!, Infinity, Math.max(4, Math.ceil((long + CLEAR) / 2)), 5.5);
    return;
  }
  // (alone, there is room enough where it says)
  if (arena.spawns.length < n || (n > 1 && (tow || !plain))) arena.spawns = spread(arena, n, long, mode === 'lcs');
}

/** Single file down the track, the front half turned round to meet the rest */
function joust(line: Vec[], n: number, long: number): Spawn[] {
  const m = line.length, gap = Math.ceil((long + CLEAR) / 2);
  return Array.from({ length: n }, (_, i) => {
    // near ones first, one from each side in turn, so that the player is in the middle of it
    const back = i % 2 ? 1 : -1, k = (m + back * (5 + (i >> 1) * gap)) % m, p = line[k], q = line[(k + 1) % m];
    return { p: { ...p }, angle: Math.atan2(q.y - p.y, q.x - p.x) + (back > 0 ? Math.PI : 0) };
  });
}

/** As far apart as they will go, starting from where the place says, each with room behind for all of itself */
function spread(arena: Arena, n: number, long: number, inwards: boolean): Spawn[] {
  const { minX, minY, maxX, maxY } = arena.bounds, first = arena.spawns[0], mid = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, free: Spawn[] = [];
  const clear = (p: Vec) => arena.inside(p, 3) && arena.posts.every((q) => Math.hypot(q.p.x - p.x, q.p.y - p.y) > q.r + 3) && !(arena.parked ?? []).some((q) => Math.hypot(q.p.x - p.x, q.p.y - p.y) < ELBOW)
    && !(arena.jumps ?? []).some((j) => { const s = (p.x - j.p.x) * j.dir.x + (p.y - j.p.y) * j.dir.y, o = Math.abs((p.y - j.p.y) * j.dir.x - (p.x - j.p.x) * j.dir.y); return s > -j.up - 2 && s < (j.flat ?? 0) + j.down + 2 && o < j.width / 2 + (j.side ? j.height / j.side : 0) + 2; })
    && arena.walls.every((q) => q.outer || distToLine([q.a, q.b], p).d > 3);
  // the front of it is half an ordinary car ahead, and the rest is behind
  const fits = ({ p, angle }: Spawn) => [2.5, 0, -0.5, -1].every((k) => { const s = k > 0 ? k : k * (long - 2.5); return clear({ x: p.x + Math.cos(angle) * s, y: p.y + Math.sin(angle) * s }); });
  for (let x = minX + 3; x < maxX; x += 2.5) for (let y = minY + 3; y < maxY; y += 2.5) {
    const at = { p: { x, y }, angle: Math.atan2(mid.y - y, mid.x - x) };
    if (fits(at)) free.push(at);
  }
  // (with something behind, a place up against the wall will not do even there)
  const far = ({ p }: Spawn) => Math.hypot(p.x - first.p.x, p.y - first.p.y), nearest = free.reduce((a, b) => (far(b) < far(a) ? b : a), free[0] ?? first);
  const out: Spawn[] = [(inwards && long < 8) || fits(first) ? first : nearest], gapTo = free.map(() => Infinity);
  while (out.length < n && free.length) {
    const last = out[out.length - 1];
    let best = 0;
    free.forEach(({ p }, i) => { gapTo[i] = Math.min(gapTo[i], Math.hypot(p.x - last.p.x, p.y - last.p.y)); if (gapTo[i] > gapTo[best]) best = i; });
    out.push(free[best]);
  }
  return out;
}

/** what a rival's vehicle drives like with the parts on it, or nothing if they change nothing */
export const handlingOf = (m: CarModel, l: Loadout) => (l.fitted ? { ...modelHandling(m), ...driven(m, l) } : undefined);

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
    c.scrap = true;
    c.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    w.cars.push(c);
  });
}

/** clear the wreckage and line up a new lot, but never drop one on the player */
export function freshCars(run: Run, seed: number) {
  const { w, me } = run;
  w.cars = w.cars.filter((c) => !c.scrap);
  parkCars(run, new Rng(seed));
  w.cars = w.cars.filter((c) => !c.scrap || Math.hypot(c.pos.x - me.pos.x, c.pos.y - me.pos.y) > 6);
  w.stand();
}
