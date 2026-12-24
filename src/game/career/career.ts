import { BAJA_BUG, BEACH_BUGGY, BUGGY, CAR_MODELS, CarModel, PAINTS } from '../../sim/data';
import { DEFAULT_LOADOUT, Damage, Loadout, PANELS } from '../../sim/damage';
import { EVERYTHING, kindOf } from '../../sim/garage';
import { LOCKUP } from '../../sim/room';
import { Rng } from '../../sim/vec';
import type { Personality } from '../ai/personality';
import { PIT } from '../events/derby';
import type { EventDef, Store } from '../events/event';
import { LOOP, RALLY } from '../events/places';
import { CARAVAN_OVAL, FIGURE8, OVAL, race } from '../events/race';
import { Entrant, Night, jobsFor, pullOut, restBetweenEvents, zoneOf } from '../night';
import { FAMILIES, Part, SHOPS, SlotId, familyOf, fits, inSlot, partById, sensible, without, withPart } from './parts';
import { PackedDamage, packDamage, refit, unpackDamage } from './save';

/** Something of the player's, standing in the garage */
export interface Owned { key: number; model: CarModel; paint: string; loadout: Loadout; damage: Damage; /** what it is worth in one piece, £ */ worth: number }

/** Something to enter this week, on the board. Without a `def` it is a whole banger night */
export interface Poster { id: string; title: string; blurb: string; league: string; wants: 'banger' | 'buggy'; purse: number; def?: EventDef }

/** what an event came to, for the results */
export interface Report { place: number; prize: number; borrowed: boolean; lost?: { name: string; back: number; saved: number }; folded?: string; won?: Owned; rank?: string }

interface SavedCar { key: number; model: string; paint: string; loadout: Loadout; damage: PackedDamage; worth: number }
interface SavedEntrant { name: string; model: string; color: string; number: number; loadout: Loadout; damage: PackedDamage; pers?: Personality; tag?: string; isPlayer: boolean; points: number; places: string[] }
interface SavedNight { idx: number; live: boolean; car: number | null; entrants: SavedEntrant[] }
interface Saved {
  v: 1; seed: number; week: number; cash: number; cars: SavedCar[]; /** parts lying about, by id. Not in the oldest saves */ shelf?: string[]; pick: number; next: number; sold: number[]; wins: number; nights: number;
  log: { week: number; what: string; place: number; prize: number }[];
  /** entered and not finished */
  out?: { poster: string; car: number | null };
  night?: SavedNight;
}

export const CAREER_KEY = 'demoderby.career.v1';
const START_CASH = 400, NIGHT_PURSE = 600, SINGLE_PURSE = 250;
/** share of the purse for coming in there, and for anybody after that */
const SHARE = [1, 0.6, 0.4, 0.3, 0.25], REST = 0.2;
/** the same for a banger night, where last just about covers the car it cost */
const NIGHT_SHARE = [1, 0.65, 0.5, 0.42, 0.36], NIGHT_REST = 0.3;
/** £ a minute of the crew's time, at home where it is not free */
const RATE = 2;
/** least a frame is left at by the crew, who will not send anybody out in something that folds at a touch */
const SOUND = 0.3;

/** what each is worth second hand, £. Bangers are common, and gone once the frame breaks. Anything else can be rebuilt */
const WORTH: Record<string, number> = { pip: 220, jackal: 300, longhorn: 280, mule: 290, hauler: 310, ox: 360, bison: 380, gnat: 900 };
const RUSTY = ['#8d5a44', '#7c7d5e', '#5f7480', '#9a8f78', '#7a5a68', '#85452f', '#4f5d4a', '#a88a4e'];
const [PIP, LONGHORN, MULE] = ['pip', 'longhorn', 'mule'].map((id) => CAR_MODELS.find((m) => m.id === id)!);

const NIGHT: Poster = { id: 'night', title: 'BANGER NIGHT', league: 'LOCAL CHAMPIONSHIP', wants: 'banger', purse: NIGHT_PURSE, blurb: 'One car, four events, thirty minutes in the pits between them. It races as it stands in your garage, and the other crews have all been at theirs with a welder.' };
const HEAT: Poster = { id: 'heat', title: 'THE SATURDAY HEAT', league: 'LOCAL', wants: 'banger', purse: SINGLE_PURSE, blurb: 'Four laps of the oval. First over the line.', def: { ...OVAL, id: 'career-heat', label: 'THE SATURDAY HEAT', laps: 4 } };
/** one of these is on each week, in turn */
const SINGLES: Poster[] = [
  { id: 'eight', title: 'CROSSED PATHS', league: 'LOCAL', wants: 'banger', purse: SINGLE_PURSE, blurb: 'Four laps of the figure 8. Mind the middle.', def: { ...FIGURE8, id: 'career-eight', label: 'CROSSED PATHS', laps: 4 } },
  { id: 'smash', title: 'LAST ORDERS', league: 'LOCAL', wants: 'banger', purse: SINGLE_PURSE, blurb: 'A derby in The Pit. Last one running wins, and it is hard on cars.', def: { ...PIT, id: 'career-smash', label: 'LAST ORDERS' } },
  HEAT,
  { id: 'caravans', title: 'BANK HOLIDAY GETAWAY', league: 'LOCAL', wants: 'banger', purse: SINGLE_PURSE, blurb: 'Three laps with a caravan on. Bring it home. The caravan is theirs.', def: { ...CARAVAN_OVAL, id: 'career-caravans', label: 'BANK HOLIDAY GETAWAY', laps: 3 } },
];
/** little buggies race each other. The fast trucks are for another league */
const BUGGIES = [BUGGY, BAJA_BUG, BEACH_BUGGY];
const buggies = (def: EventDef): EventDef => ({ ...def, rivals: { ...def.rivals!, models: BUGGIES } });
const SCRAMBLES: Poster[] = [
  { id: 'dunes', title: 'SAND IN EVERYTHING', league: 'LOCAL OFF-ROAD', wants: 'buggy', purse: SINGLE_PURSE, blurb: 'Two laps of the desert loop, buggies only.', def: buggies({ ...race(LOOP), id: 'career-dunes', label: 'SAND IN EVERYTHING', laps: 2 }) },
  { id: 'rally', title: 'THE BUGGY SCRAMBLE', league: 'LOCAL OFF-ROAD', wants: 'buggy', purse: SINGLE_PURSE, blurb: 'Three laps of the rallycross, buggies only.', def: buggies({ ...race(RALLY), id: 'career-rally', label: 'THE BUGGY SCRAMBLE', laps: 3 }) },
];
const POSTERS = [NIGHT, ...SINGLES, ...SCRAMBLES];

export const RANKS = ['SUNDAY DRIVER', 'PUDDLE JUMPER'];
export const isBanger = (m: CarModel) => kindOf(m) === 'car' && !m.bus;
const suits = (m: CarModel, p: Poster) => (p.wants === 'banger' ? isBanger(m) : BUGGIES.includes(m));
/** the odd part, among what has been sold this week. The cars are 0 to 2 */
const ODD = 3;
const round5 = (n: number) => Math.round(n / 5) * 5;

/** a hard life before the player got it: dents, a tired frame, and the odd bit missing. Nothing that slows it */
function rust(d: Damage, rng: Rng) {
  const { base, inward } = d.deform, n = rng.int(4, 7);
  for (let k = 0; k < n; k++) { const i = rng.int(0, base.length - 1); d.dentSkin(3.5 + rng.next() * 4, base[i].x, base[i].y, inward[i].x, inward[i].y); }
  for (const p of PANELS) if (d.attached(p) && p !== 'roof' && rng.next() < 0.1) d.panel[p] = 0;
  d.chassis = 0.62 + rng.next() * 0.3; d.fuelTank = 0.6 + rng.next() * 0.4;
  return d;
}
const banger = (key: number, model: CarModel, rng: Rng): Owned => {
  const damage = rust(new Damage(DEFAULT_LOADOUT, model), rng);
  return { key, model, paint: rng.pick(RUSTY), loadout: DEFAULT_LOADOUT, damage, worth: Math.min(400, Math.max(200, Math.round((WORTH[model.id] * (0.55 + 0.5 * damage.chassis)) / 10) * 10)) };
};

/** Something the crew can do at home, for money */
export interface HomeJob { id: string; label: string; state: string; hint: string; fix: HomeFix; bodge?: HomeFix }
export interface HomeFix { label: string; cost: number; apply(d: Damage): void }

/** What is left for the player to pay for. The rest was put right for nothing (`crewFix`) */
export function homeJobs(c: Owned): HomeJob[] {
  const d = c.damage, dear = isBanger(c.model) ? 1 : 2, cost = (mins: number) => Math.max(2, Math.round(mins * RATE * dear)), zone = zoneOf(d);
  if (d.chassis <= 0) return [{ id: 'rebuild', label: 'Rebuild it', state: 'FOLDED', hint: 'The frame has gone. It stays here until it has a new one, and comes back as new.', fix: { label: 'New frame', cost: round5(c.worth / 2), apply: () => { c.damage = new Damage(c.loadout, c.model); } } }];
  const jobs: HomeJob[] = jobsFor(d).map((j) => {
    const [part, end] = j.id.split('-'), whole = part === 'body' ? (x: Damage) => pullOut(x, zone[end as keyof typeof zone], 1) : j.id === 'chassis' ? (x: Damage) => { x.chassis = 1; } : j.fix!.apply;
    return { id: j.id, label: j.label, state: j.state, hint: j.hint, fix: { label: j.fix!.label, cost: cost(j.fix!.mins), apply: whole }, bodge: j.bodge && { label: j.bodge.label, cost: cost(j.bodge.mins), apply: j.bodge.apply } };
  });
  const sq = d.squash, flat = sq?.amount ?? 0;
  if (sq && flat > 0.02) jobs.push({
    id: 'roof', label: 'Roof', state: `${Math.round(flat * 100)}% flattened`, hint: 'Something came down on it, or it came down on something.',
    fix: { label: 'New roof', cost: cost(5 + 20 * flat), apply: (x) => { x.squash = undefined; } },
    bodge: { label: 'Jack it back up', cost: cost(2 + 5 * flat), apply: (x) => { for (const g of [x.squash!.cabin, x.squash!.body]) g.forEach((v, i) => { g[i] = v + (1 - v) * 0.5; }); } },
  });
  if (!jobs.some((j) => j.id.startsWith('body')) && d.deform.cur.some((_, i) => d.deform.intrusion(i) > 0.02)) jobs.push({ id: 'dents', label: 'Small dents', state: 'Looks only', hint: 'Cosmetic, mostly.', fix: { label: 'Knock them out', cost: cost(5), apply: (x) => pullOut(x, () => true, 1) } });
  return jobs;
}

/** What the crew does for nothing before the next one: whatever would slow it down. Dents, a weak frame and missing panels stay until they are paid for */
export function crewFix(d: Damage) {
  restBetweenEvents(d);
  d.engine = d.radiator = d.coolant = d.steering = 1; d.steerPull = 0;
  d.wheels.fill(1); d.wheelOff.fill(false); d.toe.fill(0);
  d.wheelShift = d.wheelShift.map(() => ({ x: 0, y: 0 }));
  d.chassis = Math.max(SOUND, d.chassis);
}

/**
 * The career: what is owned, what is on this week, and what comes of it. Nothing here touches the page. Everything that changes
 * anything saves it at once, so there is never anything to lose by closing the tab.
 */
export class Career {
  week = 1; cash = START_CASH; cars: Owned[] = []; shelf: Part[] = []; wins = 0; nights = 0;
  log: Saved['log'] = [];
  /** the one last worked on or driven */
  pick = 0;
  night?: { night: Night; /** out on the track, not in the pits */ live: boolean; /** null: borrowed */ car: number | null };
  /** came back to find it had been left part way through an event */
  missed?: Report & { title: string };
  readonly room = LOCKUP;
  private next = 1; private sold: number[] = []; private out?: Saved['out'];
  private constructor(private store: Store, private seed: number) {}

  static begin(store: Store, seed = (Math.random() * 1e9) | 0) { return new Career(store, seed); }
  static saved(store: Store) { return !!store.get(CAREER_KEY); }

  /** back to where it was, or null if there is nothing there or it makes no sense */
  static load(store: Store, text = store.get(CAREER_KEY)): Career | null {
    let s: Saved;
    try { s = JSON.parse((text ?? 'null').replace(/[<>]/g, '')); } catch { return null; }
    if (!s || s.v !== 1 || !Array.isArray(s.cars) || !Number.isFinite(s.cash) || !Number.isFinite(s.week)) return null;
    const c = new Career(store, s.seed || 1), find = (id: string) => EVERYTHING.find((m) => m.id === id);
    try {
      Object.assign(c, { week: s.week, cash: s.cash, wins: s.wins || 0, nights: s.nights || 0, log: s.log ?? [], shelf: (s.shelf ?? []).flatMap((id) => partById(id) ?? []), next: s.next, sold: s.sold ?? [], out: s.out, pick: s.pick });
      for (const o of s.cars) {
        const model = find(o.model), loadout = sensible(o.loadout);
        // a vehicle that is no longer in the game is paid for
        if (model) c.cars.push({ key: o.key, model, paint: o.paint, loadout, damage: unpackDamage(o.damage ?? {}, loadout, model), worth: o.worth });
        else c.cash += o.worth || 0;
      }
      if (s.night) {
        const n = s.night, entrants = n.entrants.map((e): Entrant => { const model = find(e.model) ?? MULE, loadout = { ...DEFAULT_LOADOUT, ...e.loadout }; return { ...e, model, loadout, damage: unpackDamage(e.damage, loadout, model) }; });
        c.night = { night: Night.resume(entrants, n.idx), live: n.live, car: n.car };
      }
      c.catchUp();
    } catch { return null; }
    return c;
  }

  /** walking out of an event is coming last in it, and so is closing the page on one */
  private catchUp() {
    const o = this.out, p = o && POSTERS.find((q) => q.id === o.poster), n = this.night;
    if (p) this.missed = { title: p.title, ...this.finish(p, o!.car, 1 + (p.def!.rivals?.count ?? 7), this.car(o!.car)?.damage ?? null) };
    this.out = undefined;
    if (n?.live) {
      const rng = new Rng(this.seed + this.week + n.night.idx), others = n.night.entrants.map((_, i) => i).slice(1).sort(() => rng.next() - 0.5);
      n.night.record([...others, 0], new Set());
      n.live = false;
    }
  }

  text(): string {
    const n = this.night, s: Saved = {
      v: 1, seed: this.seed, week: this.week, cash: this.cash, pick: this.pick, next: this.next, sold: this.sold, shelf: this.shelf.map((p) => p.id), wins: this.wins, nights: this.nights, log: this.log.slice(-30), out: this.out,
      cars: this.cars.map((c) => ({ key: c.key, model: c.model.id, paint: c.paint, loadout: c.loadout, damage: packDamage(c.damage), worth: c.worth })),
      night: n && { idx: n.night.idx, live: n.live, car: n.car, entrants: n.night.entrants.map((e) => ({ ...e, model: e.model.id, damage: packDamage(e.damage) })) },
    };
    return JSON.stringify(s);
  }
  /** false if the browser is not keeping it */
  save() { const t = this.text(); this.store.set(CAREER_KEY, t); return this.store.get(CAREER_KEY) === t; }

  get rank() { return RANKS[this.nights ? 1 : 0]; }
  car(key: number | null | undefined) { return this.cars.find((c) => c.key === key); }
  get picked(): Owned | undefined { return this.car(this.pick) ?? this.cars[0]; }
  get full() { return this.cars.length >= this.room.bays.length; }

  // --- the first morning ---
  /** nothing owned yet and nothing driven: one of three is theirs */
  get choosing() { return !this.cars.length && this.week === 1 && !this.log.length; }
  private offers?: Owned[];
  first() { return (this.offers ??= [PIP, LONGHORN, MULE].map((m, i) => banger(-1 - i, m, new Rng(this.seed + i * 31)))); }
  choose(i: number) { this.take(this.first()[i]); this.save(); }

  private take(c: Owned) { const o = { ...c, key: this.next++ }; this.cars.push(o); this.pick = o.key; return o; }

  // --- the board ---
  /** what is on this week. The very first is one short heat and nothing to think about */
  posters(): Poster[] {
    if (!this.log.length) return [HEAT];
    return [NIGHT, SINGLES[(this.week - 2) % SINGLES.length], ...(this.cars.some((c) => BUGGIES.includes(c.model)) ? [SCRAMBLES[this.week % SCRAMBLES.length]] : [])];
  }
  /** what could be taken to it, best first: the one last used, then the rest. Folded ones stay at home */
  entries(p: Poster) { return this.cars.filter((c) => suits(c.model, p) && c.damage.chassis > 0).sort((a, b) => +(b.key === this.pick) - +(a.key === this.pick)); }
  loan(p: Poster): Owned { const o = banger(0, p.wants === 'banger' ? MULE : BEACH_BUGGY, new Rng(this.seed + this.week)); o.paint = '#e8e2d0'; return o; }
  prize(p: Poster, place: number, borrowed: boolean) { const share = p === NIGHT ? NIGHT_SHARE[place - 1] ?? NIGHT_REST : SHARE[place - 1] ?? REST; return round5(p.purse * share * (borrowed ? 0.5 : 1)); }

  /** off to it, in something of theirs or something borrowed */
  enter(p: Poster, car: Owned | null) {
    if (car) this.pick = car.key;
    this.missed = undefined;
    if (p.def) this.out = { poster: p.id, car: car?.key ?? null };
    else {
      const c = car ?? this.loan(p);
      this.night = { night: new Night({ model: c.model, color: c.paint, loadout: c.loadout }, (this.seed + this.week * 977) | 0), live: false, car: car?.key ?? null };
      this.night.night.entrants[0].damage = refit(c.damage, c.loadout);
    }
    this.save();
  }
  /** how it went. `d` is what is left of what they drove, unless it was borrowed */
  finish(p: Poster, key: number | null, place: number, d: Damage | null): Report {
    const c = this.car(key), out: Report = { place, prize: this.prize(p, place, !c), borrowed: !c };
    if (c && d) {
      c.damage = refit(d, c.loadout);
      if (c.damage.chassis > 0) crewFix(c.damage);
      else if (isBanger(c.model)) { out.lost = { name: c.model.name, back: round5(c.worth / 2), saved: this.salvage(c) }; this.cash += out.lost.back; this.cars = this.cars.filter((o) => o !== c); }
      else out.folded = c.model.name;
    }
    this.cash += out.prize;
    if (place === 1) this.wins++;
    if (p === NIGHT) {
      if (place === 1 && !this.nights++) { out.won = this.winBuggy(); out.rank = this.rank; }
      this.night = undefined;
    }
    this.log.push({ week: this.week, what: p.title, place, prize: out.prize });
    this.week++; this.sold = []; this.out = undefined;
    this.save();
    return out;
  }
  finishNight() { const { night, car } = this.night!; return this.finish(NIGHT, car, night.standings().findIndex((e) => e.isPlayer) + 1, night.player.damage); }

  /** second hand, but nobody has hit anything with it yet. There is always room made for a prize */
  private winBuggy() {
    return this.take({ key: 0, model: BUGGY, paint: '#e8b21c', loadout: DEFAULT_LOADOUT, damage: new Damage(DEFAULT_LOADOUT, BUGGY), worth: WORTH.gnat });
  }

  // --- spending it ---
  pay(cost: number) { if (cost > this.cash) return false; this.cash -= cost; return true; }
  work(c: Owned, id: string, how: 'fix' | 'bodge') {
    const f = homeJobs(c).find((j) => j.id === id)?.[how];
    if (!f || !this.pay(f.cost)) return false;
    f.apply(c.damage); c.damage.updateCrush();
    this.save();
    return true;
  }
  billFor(c: Owned) { return homeJobs(c).reduce((s, j) => s + j.fix.cost, 0); }
  fixAll(c: Owned) { if (!this.pay(this.billFor(c))) return false; c.damage = new Damage(c.loadout, c.model); this.save(); return true; }
  repaint(c: Owned, paint: string) { if (PAINTS.includes(paint)) { c.paint = paint; this.save(); } }

  // --- parts ---
  /** what it has in one of its slots */
  on(c: Owned, slot: SlotId) { return inSlot(c.loadout, slot, familyOf(c.model)); }
  /** whatever unbolts comes off before it goes, and goes on the shelf. Anything welded in stays in it */
  private salvage(c: Owned) { const family = familyOf(c.model), off = (family ? FAMILIES[family].slots : []).flatMap((s) => this.on(c, s.id) ?? []).filter((p) => !p.welded); this.shelf.push(...off); return off.length; }
  private set(c: Owned, lo: Loadout) { c.loadout = lo; c.damage = refit(c.damage, lo); }
  /** on it goes. What was there goes on the shelf, unless it had to be cut out */
  private mount(c: Owned, p: Part) { const was = this.on(c, p.slot); if (was && !was.welded) this.shelf.push(was); this.set(c, withPart(c.loadout, p)); }
  /** in the shops, but not for just anybody */
  locked(p: Part) { return p.grade === 3 && !this.nights; }
  /** bought, and straight on to it */
  buyPart(p: Part, c: Owned) {
    if (!fits(p, c.model) || this.locked(p) || this.on(c, p.slot) === p || !this.pay(p.cost)) return false;
    this.mount(c, p); this.save();
    return true;
  }
  fit(p: Part, c: Owned) {
    const i = this.shelf.indexOf(p);
    if (i < 0 || !fits(p, c.model) || this.on(c, p.slot) === p) return false;
    this.shelf.splice(i, 1); this.mount(c, p); this.save();
    return true;
  }
  takeOff(c: Owned, p: Part) { if (this.on(c, p.slot) !== p) return; if (!p.welded) this.shelf.push(p); this.set(c, without(c.loadout, p.slot)); this.save(); }
  sellPart(p: Part) { const i = this.shelf.indexOf(p); if (i < 0) return; this.shelf.splice(i, 1); this.cash += round5(p.cost / 2); this.save(); }
  /** something off a wreck at the scrapyard, for half what it costs new and no questions asked: sometimes better than the shops would sell them */
  oddPart(): { part: Part; cost: number; sold: boolean } {
    const rng = new Rng(this.seed + this.week * 733), all = SHOPS.flatMap((s) => s.parts).filter((p) => p.grade && p.grade > 1 && this.cars.some((c) => fits(p, c.model))), part = all.length ? rng.pick(all) : partById('banger.power.2')!;
    return { part, cost: round5(part.cost / 2), sold: this.sold.includes(ODD) };
  }
  buyOdd() { const { part, cost, sold } = this.oddPart(); if (sold || !this.pay(cost)) return false; this.shelf.push(part); this.sold.push(ODD); this.save(); return true; }

  /** never hit anything, for what it costs new */
  buyNew(id: string) {
    const v = SHOPS.flatMap((s) => s.sells).find((q) => q.model.id === id);
    if (!v || this.full || !this.pay(v.price)) return null;
    const o = this.take({ key: 0, model: v.model, paint: v.paint, loadout: DEFAULT_LOADOUT, damage: new Damage(DEFAULT_LOADOUT, v.model), worth: v.price });
    this.save();
    return o;
  }

  /** three at the scrapyard, different ones every week */
  lot(): { car: Owned; sold: boolean }[] {
    const rng = new Rng(this.seed + this.week * 1301), models = [...CAR_MODELS];
    return [0, 1, 2].map((i) => ({ car: banger(-1 - i, models.splice(rng.int(0, models.length - 1), 1)[0], new Rng(this.seed + this.week * 1301 + i * 17)), sold: this.sold.includes(i) }));
  }
  buy(i: number) {
    const { car, sold } = this.lot()[i];
    if (sold || this.full || !this.pay(car.worth)) return null;
    const o = this.take(car);
    this.sold.push(i);
    this.save();
    return o;
  }
  /** what the yard gives for it: half, less if it is folded */
  scrapValue(c: Owned) { return round5(c.worth * (c.damage.chassis > 0 ? 0.5 : 0.2)); }
  scrap(c: Owned) { this.salvage(c); this.cash += this.scrapValue(c); this.cars = this.cars.filter((o) => o !== c); this.save(); }
}
