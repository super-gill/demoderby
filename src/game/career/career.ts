import { BIG_MONSTERS, BUGGY, CAR_MODELS, CarModel, PAINTS } from '../../sim/data';
import { DEFAULT_LOADOUT, Damage, Loadout, PANELS } from '../../sim/damage';
import { EVERYTHING, kindOf } from '../../sim/garage';
import { LOCKUP, RoomPlan, UNIT } from '../../sim/room';
import { Rng } from '../../sim/vec';
import type { Personality } from '../ai/personality';
import type { EventDef, Store } from '../events/event';
import { OVAL } from '../events/race';
import { BANGER_NIGHT, Entrant, Night, jobsFor, pullOut, restBetweenEvents, zoneOf } from '../night';
import { NONE } from '../events/challenges';
import { CHALLENGES, DISCIPLINES, DUELS, Discipline, GAMES, GAMES_LOST, GAMES_PURSE, headStart, GOING_UP, LEAGUES, LEAGUE_POSTERS, LEGENDS, Poster, ROUNDS, SUITS, SeasonEnd, TIERS, Table, YOU, placeIn, regulars, score, standings, unseen } from './leagues';
import { FAMILIES, Part, SHOPS, SlotId, familyOf, fits, inSlot, partById, sensible, without, withPart } from './parts';
import type { SimEvent, World } from '../../sim/world';
import type { Car } from '../../sim/car';
import { Livery, Spot, showing } from '../../sim/livery';
import { Deal, KEEN, Paid, SPONSORS, SPOTS, SULK, Sponsor, TERM, Tally, Team, Watcher, bonusOf, freshTeam, goodTeam, nothing, ownSticker, paysFor, rateOf, sponsorOf, targetOf } from './sponsors';
import { PackedDamage, packDamage, refit, unpackDamage } from './save';

/** Something of the player's, standing in the garage */
export interface Owned { key: number; model: CarModel; paint: string; loadout: Loadout; damage: Damage; /** what it is worth in one piece, £ */ worth: number; /** kept out of the team colours, or put in them. Left alone, only the legends are kept out */ plain?: boolean }

/** what an event came to, for the results */
export interface Report { place: number; prize: number; borrowed: boolean; /** the place is a medal */ medal?: boolean; lost?: { name: string; back: number; saved: number }; folded?: string; won?: Owned; rank?: string; /** in a league: points for it, and where that leaves them */ points?: number; standing?: number; /** what each of the sponsors made of it */ sponsors?: Paid[]; /** in the Mud Games: the rounds so far, won or not. `job`: that was the last of them, and it is theirs or it is not */ games?: boolean[]; job?: boolean }

interface SavedCar { key: number; model: string; paint: string; loadout: Loadout; damage: PackedDamage; worth: number; plain?: boolean }
interface SavedEntrant { name: string; model: string; color: string; number: number; loadout: Loadout; damage: PackedDamage; pers?: Personality; tag?: string; isPlayer: boolean; points: number; places: string[] }
interface SavedNight { /** which of them, or in old saves the open one */ poster?: string; idx: number; live: boolean; car: number | null; entrants: SavedEntrant[] }
interface Saved {
  v: 1; seed: number; week: number; cash: number; cars: SavedCar[]; /** parts lying about, by id. Not in the oldest saves */ shelf?: string[]; pick: number; next: number; sold: number[]; wins: number; nights: number;
  log: Went[];
  /** the best medal from each challenge. Not in older saves */
  medals?: Record<string, number>;
  /** the leagues won outright, and which garage it is. Not in older saves */
  crowns?: Discipline[]; home?: number;
  /** the sponsors: who is on it, how much each has been let please, who is not talking until which week, and what has been counted so far today. None of it in older saves */
  deals?: Deal[]; keen?: Record<string, number>; sulk?: Record<string, number>; tally?: Tally; team?: Team;
  /** entered and not finished */
  out?: { poster: string; car: number | null };
  night?: SavedNight;
  /** the Mud Games: which rounds have been won so far, if they are in the middle of them, and whether they have the job */
  games?: boolean[]; minister?: boolean;
  /** the leagues. Not in the oldest saves, whose first season starts when they are next opened */
  start?: number; season?: number; tables?: Partial<Record<Discipline, Table>>; ended?: SeasonEnd[];
}

/** an event that has been and gone. `medal`: the place is one of those */
export interface Went { week: number; what: string; place: number; prize: number; medal?: boolean }

export const CAREER_KEY = 'demoderby.career.v1';
const START_CASH = 400, NIGHT_PURSE = 600, FIRST_PURSE = 250;
/** where they could live, and what moving there costs, £ */
export const GARAGES: { plan: RoomPlan; cost: number }[] = [{ plan: LOCKUP, cost: 0 }, { plan: UNIT, cost: 2000 }];
/** the events for ordinary bangers that have a caravan in them somewhere */
const TOWED = ['BANK HOLIDAY GETAWAY', 'BANGER NIGHT', 'SCRAPHEAP OPEN'];
/** for a duel there is not much for coming second */
const DUEL_LOST = 0.1;
/** not among the first three of anything */
const NOWHERE = 99;
/** share of the purse for coming in there, and for anybody after that */
const SHARE = [1, 0.6, 0.4, 0.3, 0.25], REST = 0.2;
/** what a medal pays, and petrol money for going home without one */
const MEDAL_SHARE = [1, 0.5, 0.25], NO_MEDAL = 0.1;
/** the same for a banger night, where last just about covers the car it cost */
const NIGHT_SHARE = [1, 0.65, 0.5, 0.42, 0.36], NIGHT_REST = 0.3;
/** £ a minute of the crew's time, at home where it is not free */
const RATE = 2;
/** least a frame is left at by the crew, who will not send anybody out in something that folds at a touch */
const SOUND = 0.3;

/** what each is worth second hand, £. Bangers are common, and gone once the frame breaks. Anything else can be rebuilt */
const WORTH: Record<string, number> = { pip: 220, jackal: 300, longhorn: 280, mule: 290, hauler: 310, ox: 360, bison: 380, gnat: 900 };
const RUSTY = ['#8d5a44', '#7c7d5e', '#5f7480', '#9a8f78', '#7a5a68', '#85452f', '#4f5d4a', '#a88a4e'];
const [PIP, LONGHORN, OLD_MULE] = ['pip', 'longhorn', 'mule'].map((id) => CAR_MODELS.find((m) => m.id === id)!);

/** on every week but the last of a season, for the money. It is the championship then */
const NIGHT: Poster = { id: 'night', title: 'BANGER NIGHT', wants: 'banger', purse: NIGHT_PURSE, tier: 0, program: BANGER_NIGHT, buggy: true, blurb: 'One car, four events, thirty minutes in the pits between them. It races as it stands in your garage, and the other crews have all been at theirs with a welder.' };
const FIRST: Poster = { id: 'first', title: 'THE SATURDAY HEAT', wants: 'banger', purse: FIRST_PURSE, tier: 0, blurb: 'Four laps of the oval. First over the line.', def: { ...OVAL, id: 'career-first', label: 'THE SATURDAY HEAT', laps: 4 } };
const POSTERS = [NIGHT, FIRST, ...LEAGUE_POSTERS, ...DISCIPLINES.flatMap((d) => [...CHALLENGES[d], ...DUELS[d]]), ...GAMES];
const TRACKED = [...SUITS.tank.models, ...SUITS.racer.models];
const OFFROAD = [...SUITS.buggy.models, ...SUITS.truggy.models, ...SUITS.trophy.models];

export const RANKS = ['SUNDAY DRIVER', 'PUDDLE JUMPER', 'LOCAL NUISANCE', 'REGIONAL MENACE', 'NATIONAL DISGRACE', 'MINISTRY APPROVED', 'THE MINISTER'];
export const isBanger = (m: CarModel) => kindOf(m) === 'car' && !m.bus;
const suits = (m: CarModel, p: Poster) => SUITS[p.wants].models.includes(m) || !!SUITS[p.wants].also?.includes(m);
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
  night?: { poster: Poster; night: Night; /** out on the track, not in the pits */ live: boolean; /** null: borrowed */ car: number | null };
  /** came back to find it had been left part way through an event */
  missed?: Report & { title: string };
  /** the week this season began, and how many there have been */
  start = 2; season = 1;
  tables: Partial<Record<Discipline, Table>> = { bangers: { tier: 0, points: {} } };
  /** how the last one came out, until it has been read */
  ended?: SeasonEnd[];
  /** disciplines whose Ministry league they have won: there is nobody left above them */
  crowns: Discipline[] = [];
  /** the rounds of the Mud Games they have had, while they are in the middle of them; and whether they won */
  games?: boolean[]; minister = false;
  /** which of the garages it all happens in */
  home = 0;
  get room() { return GARAGES[this.home].plan; }
  /** the next one up, if there is one */
  get bigger() { return GARAGES[this.home + 1]; }
  move() { const g = this.bigger; if (!g || !this.pay(g.cost)) return false; this.home++; this.save(); return true; }
  /** the best medal from each challenge, by its poster */
  medals: Record<string, number> = {};
  /** what is on everything they own */
  team: Team = freshTeam();
  deals: Deal[] = [];
  private keen: Record<string, number> = {}; private sulk: Record<string, number> = {};
  /** what the sponsors have seen today */
  tally = nothing();
  private eyes?: { w: World; see: Watcher };
  /** how the last event went */
  last?: Report;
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
      Object.assign(c, { week: s.week, cash: s.cash, wins: s.wins || 0, nights: s.nights || 0, log: s.log ?? [], shelf: (s.shelf ?? []).flatMap((id) => partById(id) ?? []), next: s.next, sold: s.sold ?? [], out: s.out, pick: s.pick, start: s.start ?? Math.max(2, s.week), season: s.season ?? 1, ended: s.ended, medals: { ...s.medals }, crowns: DISCIPLINES.filter((d) => s.crowns?.includes(d)), minister: !!s.minister, games: Array.isArray(s.games) && s.games.length < GAMES.length ? s.games.map(Boolean) : undefined, home: GARAGES[s.home ?? 0] ? s.home ?? 0 : 0 });
      c.team = goodTeam(s.team); c.keen = { ...s.keen }; c.sulk = { ...s.sulk }; c.tally = { ...nothing(), ...s.tally };
      c.deals = (s.deals ?? []).filter((q, i, all) => sponsorOf(q.id) && SPOTS.some((p) => p.id === q.spot) && all.findIndex((o) => o.spot === q.spot) === i && q.left > 0).map((q) => ({ id: q.id, spot: q.spot, left: q.left, got: q.got || 0, keen: q.keen || 0 }));
      for (const d of DISCIPLINES) { const t = s.tables?.[d]; if (t && LEAGUES[d][t.tier]) c.tables[d] = { tier: t.tier, points: { ...t.points } }; }
      for (const o of s.cars) {
        const model = find(o.model), loadout = sensible(o.loadout);
        // a vehicle that is no longer in the game is paid for
        if (model) c.cars.push({ key: o.key, model, paint: o.paint, loadout, damage: unpackDamage(o.damage ?? {}, loadout, model), worth: o.worth, ...(o.plain !== undefined && { plain: o.plain }) });
        else c.cash += o.worth || 0;
      }
      if (s.night) {
        const n = s.night, entrants = n.entrants.map((e): Entrant => { const model = find(e.model) ?? OLD_MULE, loadout = { ...DEFAULT_LOADOUT, ...e.loadout }; return { ...e, model, loadout, damage: unpackDamage(e.damage, loadout, model) }; });
        const poster = POSTERS.find((q) => q.id === n.poster && q.program) ?? NIGHT;
        c.night = { poster, night: Night.resume(entrants, n.idx, poster.program!), live: n.live, car: n.car };
        c.night.night.level = c.levelOf(poster);
      }
      c.openUp();
      c.catchUp();
    } catch { return null; }
    return c;
  }

  /** walking out of an event is coming last in it, and so is closing the page on one */
  private catchUp() {
    const o = this.out, p = o && POSTERS.find((q) => q.id === o.poster), n = this.night;
    if (p) this.missed = { title: p.title, ...this.finish(p, o!.car, p.medals ? NONE : p.against ? 2 : 1 + p.def!.rivals!.count, this.car(o!.car)?.damage ?? null) };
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
      cars: this.cars.map((c) => ({ key: c.key, model: c.model.id, paint: c.paint, loadout: c.loadout, damage: packDamage(c.damage), worth: c.worth, plain: c.plain })),
      start: this.start, season: this.season, tables: this.tables, ended: this.ended, medals: this.medals, crowns: this.crowns, home: this.home, games: this.games, minister: this.minister || undefined, team: this.team, deals: this.deals, keen: this.keen, sulk: this.sulk, tally: this.out || n ? this.tally : undefined,
      night: n && { poster: n.poster.id, idx: n.night.idx, live: n.live, car: n.car, entrants: n.night.entrants.map((e) => ({ ...e, model: e.model.id, damage: packDamage(e.damage) })) },
    };
    return JSON.stringify(s);
  }
  /** false if the browser is not keeping it */
  save() { const t = this.text(); this.store.set(CAREER_KEY, t); return this.store.get(CAREER_KEY) === t; }

  /** all five Ministry leagues won: nobody else gets to ask */
  get atTheTop() { return DISCIPLINES.every((d) => this.crowns.includes(d)); }
  get rank() { return RANKS[this.minister ? 6 : this.atTheTop ? 5 : this.best ? this.best + 1 : this.nights ? 1 : 0]; }
  /** the highest league reached in anything */
  private get best() { return Math.max(...DISCIPLINES.map((d) => this.tables[d]?.tier ?? 0)); }
  car(key: number | null | undefined) { return this.cars.find((c) => c.key === key); }
  get picked(): Owned | undefined { return this.car(this.pick) ?? this.cars[0]; }
  get full() { return this.cars.length >= this.room.bays.length; }

  // --- the first morning ---
  /** nothing owned yet and nothing driven: one of three is theirs */
  get choosing() { return !this.cars.length && this.week === 1 && !this.log.length; }
  private offers?: Owned[];
  first() { return (this.offers ??= [PIP, LONGHORN, OLD_MULE].map((m, i) => banger(-1 - i, m, new Rng(this.seed + i * 31)))); }
  choose(i: number) { this.take(this.first()[i]); this.save(); }

  private take(c: Owned) { const o = { ...c, key: this.next++ }; this.cars.push(o); this.pick = o.key; return o; }

  // --- the board ---
  /** which week of the season it is, from 0. The last is the championships */
  get round() { return Math.max(0, Math.min(ROUNDS - 1, this.week - this.start)); }
  /** what one discipline has on this week */
  leagueEvent(d: Discipline): Poster | null { const t = this.tables[d]; if (!t) return null; const { rounds, final } = LEAGUES[d][t.tier]; return this.round === ROUNDS - 1 ? final : rounds[(this.round + (this.season - 1) * 2) % rounds.length]; }
  /** the off-road league is there once there is something to take to it */
  private openUp() {
    if (!this.tables.offroad && this.cars.some((c) => OFFROAD.includes(c.model))) this.tables.offroad = { tier: 0, points: {} };
    // anybody who has had a caravan on once is known to the caravan people
    if (!this.tables.caravans && this.towed) this.tables.caravans = { tier: 0, points: {} };
    // tanks are for people somebody has heard of, or who have turned up in one
    if (!this.tables.tanks && (this.best > 0 || this.cars.some((c) => TRACKED.includes(c.model)))) this.tables.tanks = { tier: 0, points: {} };
    // the monster trucks take anybody who has seen a season out, in something borrowed if need be
    if (!this.tables.monsters && (this.season > 1 || this.cars.some((c) => BIG_MONSTERS.includes(c.model)))) this.tables.monsters = { tier: 0, points: {} };
  }
  /** whether they have ever had a caravan on, or been a whole season without */
  private get towed() { return this.season > 1 || this.nights > 0 || this.log.some((w) => TOWED.includes(w.what)); }
  levelOf(p: Poster) { return p.level ?? (p.disc && LEAGUES[p.disc][p.tier].level); }
  /** who turns up for one of them. There is not always room for all seven, and they take it in turns */
  crew(p: Poster) {
    if (p.against) return [p.against];
    // (in the league that goes to everything, they have one of each)
    const { models } = SUITS[p.wants], { names } = LEAGUES[p.disc!][p.tier], all = regulars(this.seed, p.disc!, p.tier).map((r) => (models.includes(r.model) ? r : { ...r, model: models[names.indexOf(r.name) % models.length] })), n = p.def?.rivals?.count ?? all.length, k = n < all.length ? this.week % all.length : 0; 
    return [...all.slice(k), ...all.slice(0, k)].slice(0, n);
  }
  /** the event itself, with the right people in it. On a track whoever leads the league starts at the back. With no points yet the player is in the middle */
  eventOf(p: Poster): EventDef {
    if (p.games === GAMES.length - 1) return this.handover(p.def!);
    if (!p.disc) return p.def!;
    // (one at a time, there is nobody else to line up)
    if (p.def!.judged) return { ...p.def!, rivals: undefined };
    const { points } = this.tables[p.disc]!, has = (n: string) => points[n] ?? 0, drivers = this.crew(p).sort((a, b) => has(a.name) - has(b.name)), any = Object.keys(points).length;
    const grid = p.def!.mode === 'track' ? { playerSlot: any ? drivers.filter((d) => has(d.name) <= has(YOU)).length : drivers.length >> 1 } : {};
    return { ...p.def!, rivals: { ...p.def!.rivals!, ...grid, drivers, level: this.levelOf(p) } };
  }
  /** the last round of the Mud Games: whoever did better in the others is let go first */
  private handover(def: EventDef): EventDef {
    const lead = headStart(this.games ?? []);
    return { ...def, setup: (run) => { def.setup?.(run); const late = lead > 0 ? run.w.racers.find((c) => c !== run.me) : run.me; if (lead && late) run.w.held.set(late.id, Math.abs(lead)); } };
  }
  /** what is on this week. The very first is one short heat and nothing to think about */
  posters(): Poster[] {
    if (!this.log.length) return [FIRST];
    // one long day: there is nothing else until it is over
    if (this.games) return [GAMES[this.games.length]];
    const top = this.atTheTop && !this.minister && this.round < ROUNDS - 1 ? [GAMES[0]] : [];
    return [...top, ...DISCIPLINES.flatMap((d) => this.leagueEvent(d) ?? []), ...(this.round < ROUNDS - 1 ? [NIGHT, this.challenge()] : [])];
  }
  /** who wants a word with them in that discipline, if anybody does */
  duel(d: Discipline) { const tier = this.tables[d]?.tier ?? 0; return DUELS[d].find((p) => !this.medals[p.id] && (p.from === undefined ? this.crowns.includes(d) : tier >= p.from)); }
  /** something to do alone, from one discipline and then another, for whichever league the player is in. While anybody wants a word, that is every other week */
  private challenge(): Poster {
    const open = DISCIPLINES.filter((d) => this.tables[d]), due = open.flatMap((d) => this.duel(d) ?? []), turn = due.length ? this.week >> 1 : this.week;
    if (due.length && this.week % 2) return due[turn % due.length];
    const d = open[turn % open.length], { tier } = this.tables[d]!;
    return CHALLENGES[d][Math.min(tier, CHALLENGES[d].length - 1)];
  }
  /** what could be taken to it, best first: the one last used, then the rest. Folded ones stay at home */
  entries(p: Poster) { return this.cars.filter((c) => suits(c.model, p) && c.damage.chassis > 0).sort((a, b) => +(b.key === this.pick) - +(a.key === this.pick)); }
  loan(p: Poster): Owned { const o = banger(0, SUITS[p.wants].loan, new Rng(this.seed + this.week)); o.paint = '#e8e2d0'; return o; }
  prize(p: Poster, place: number, borrowed: boolean) { const share = p.against ? (place === 1 ? 1 : DUEL_LOST) : p.medals ? MEDAL_SHARE[place - 1] ?? NO_MEDAL : p.program && (p.wants === 'banger' || p.wants === 'tower') ? NIGHT_SHARE[place - 1] ?? NIGHT_REST : SHARE[place - 1] ?? REST; return round5(p.purse * share * (borrowed ? 0.5 : 1)); }

  /** off to it, in something of theirs or something borrowed */
  enter(p: Poster, car: Owned | null) {
    if (car) this.pick = car.key;
    this.missed = undefined; this.tally = nothing(); this.eyes = undefined;
    if (p.def) this.out = { poster: p.id, car: car?.key ?? null };
    else {
      const c = car ?? this.loan(p);
      this.night = { poster: p, night: new Night({ model: c.model, color: c.paint, loadout: c.loadout }, (this.seed + this.week * 977) | 0, p.program, p.disc || p.against ? this.crew(p) : undefined), live: false, car: car?.key ?? null };
      this.night.night.level = this.levelOf(p);
      this.night.night.entrants[0].damage = refit(c.damage, c.loadout);
    }
    this.save();
  }
  /** how it went. `d` is what is left of what they drove, unless it was borrowed, and `order` who came where, if anybody saw */
  finish(p: Poster, key: number | null, place: number, d: Damage | null, order?: string[]): Report {
    const c = this.car(key), out: Report = { place, prize: this.prize(p, place, !c), borrowed: !c, medal: p.medals };
    if (c) out.sponsors = this.settle(c, d, p.tier);
    if (c && d) {
      c.damage = refit(d, c.loadout);
      if (c.damage.chassis > 0) crewFix(c.damage);
      else if (isBanger(c.model)) { out.lost = { name: c.model.name, back: round5(c.worth / 2), saved: this.salvage(c) }; this.cash += out.lost.back; this.cars = this.cars.filter((o) => o !== c); }
      else out.folded = c.model.name;
    }
    if (p.games !== undefined) {
      const won = place === 1, all = out.games = [...(this.games ?? []), won];
      out.prize = 0; out.borrowed = false;
      if (all.length < GAMES.length) { this.games = all; this.out = undefined; this.last = out; this.save(); return out; }
      this.games = undefined; out.job = won; out.prize = won ? GAMES_PURSE : GAMES_LOST;
      if (won) this.minister = true;
    }
    this.cash += out.prize;
    if (place === 1) this.wins++;
    if (p.medals && place < NONE) this.medals[p.id] = Math.min(place, this.medals[p.id] ?? NONE);
    if (p.buggy && place === 1 && !this.nights++) { out.won = this.winBuggy(); if (!this.best) out.rank = this.rank; }
    if (p.against && place === 1) { const { model, color } = p.against; this.medals[p.id] = 1; out.won = this.take({ key: 0, model, paint: color, loadout: DEFAULT_LOADOUT, damage: new Damage(DEFAULT_LOADOUT, model), worth: 6000 }); }
    if (p.program) this.night = undefined;
    this.log.push({ week: this.week, what: p.games === undefined ? p.title : 'THE MUD GAMES', place, prize: out.prize, ...(p.medals && { medal: true }) });
    if (this.log.length > 1) this.scoreWeek(p, place, order, out);
    this.week++; this.sold = []; this.out = undefined;
    if (this.week - this.start >= ROUNDS) this.endSeason();
    this.openUp();
    this.last = out;
    this.save();
    return out;
  }
  // --- the sponsors ---
  /** somebody is always counting. Once a frame, with whatever has happened since the last time */
  watch(w: World, me: Car, events: SimEvent[]) { if (this.eyes?.w !== w) this.eyes = { w, see: new Watcher(this.tally) }; this.eyes.see.see(w, me, events); }
  /** one event over, of however many there are in it, and where they came */
  saw(me: Car, place: number, p?: Poster) { (this.eyes?.see ?? new Watcher(this.tally)).end(me, me.towing, p?.against ? NOWHERE : place); this.eyes = undefined; }
  /** how many places there are to sell: one to begin with, another after a banger night win or a whole season, and all of them from a Regional league up */
  get places() { return !this.log.length ? 0 : this.best ? 3 : this.nights || this.season > 1 ? 2 : 1; }
  /** everybody who might pay, given what they do */
  get callers() { return SPONSORS.filter((s) => !s.knows || s.knows.some((d) => (this.tables[d]?.tier ?? -1) >= (s.from ?? 0))); }
  /** what somebody would offer today, or how many weeks they are not talking for */
  offer(s: Sponsor) { const keen = this.keen[s.id] ?? 0; return { keen, weeks: Math.max(0, (this.sulk[s.id] ?? 0) - this.week), rate: rateOf(s, keen, this.best), target: targetOf(s, keen), bonus: bonusOf(s, keen, this.best) }; }
  dealOn(spot: Spot) { return this.deals.find((d) => d.spot === spot); }
  sign(id: string, spot: Spot) {
    const s = sponsorOf(id);
    if (!s || !this.callers.includes(s) || this.offer(s).weeks || this.dealOn(spot) || this.deals.some((d) => d.id === id) || this.deals.length >= this.places) return false;
    this.deals.push({ id, spot, left: TERM, got: 0, keen: this.keen[id] ?? 0 }); this.save();
    return true;
  }
  /** torn up early, or not kept to. Either way they take it badly */
  drop(id: string) { const d = this.deals.find((q) => q.id === id); if (!d) return; this.deals = this.deals.filter((q) => q !== d); this.keen[id] = Math.max(0, d.keen - 1); this.sulk[id] = this.week + SULK; this.save(); }
  /** everybody on it pays for what they saw, as long as they could be read at the end of it */
  private settle(c: Owned, d: Damage | null, tier: number): Paid[] {
    return [...this.deals].map((q) => {
      const s = sponsorOf(q.id)!, on = d ? showing(c.model, d, q.spot) : 0, n = on ? Math.min(s.most, Math.round(this.tally[s.wants] * 10) / 10) : 0, out: Paid = { id: q.id, n, paid: round5(n * rateOf(s, q.keen, tier) * paysFor(q.spot) * on), ...(on < 1 && { off: 1 - on }) };
      q.got = Math.round((q.got + n) * 10) / 10; q.left--;
      if (q.got >= targetOf(s, q.keen)) {
        // they stay, and there is more in it next time
        out.ended = 'happy'; out.bonus = bonusOf(s, q.keen, this.best) * paysFor(q.spot);
        q.keen = this.keen[q.id] = Math.min(KEEN, q.keen + 1); q.got = 0; q.left = TERM;
      } else if (q.left <= 0) { out.ended = 'gone'; this.drop(q.id); }
      this.cash += out.paid + (out.bonus ?? 0);
      return out;
    });
  }
  /** what goes on something of theirs */
  isPlain(c: Owned) { return c.plain ?? this.keeps(c); }
  liveryOf(c: Owned): Livery {
    const plain = this.isPlain(c), own = plain ? undefined : ownSticker(this.team);
    return { pattern: plain ? 'none' : this.team.pattern, trim: this.team.trim, stickers: { ...(own && { sides: own }), ...Object.fromEntries(this.deals.map((d) => [d.spot, sponsorOf(d.id)!.sticker])) } };
  }
  /** done up to go out, or to stand about in the garage. Nothing goes on what is only borrowed but the number */
  dress(v: Car, c: Owned | null | undefined) { v.number = this.team.number; v.livery = c ? this.liveryOf(c) : undefined; }
  brand(t: Partial<Team>) { this.team = goodTeam({ ...this.team, ...t }); this.save(); }

  finishNight() { const { poster, night, car } = this.night!, all = night.standings(); return this.finish(poster, car, all.findIndex((e) => e.isPlayer) + 1, night.player.damage, all.map((e) => e.name)); }

  /** every league has its event, whether the player was at it or not */
  private scoreWeek(p: Poster, place: number, order: string[] | undefined, out: Report) {
    const final = this.round === ROUNDS - 1;
    for (const d of DISCIPLINES) {
      const t = this.tables[d];
      if (!t) continue;
      const mine = p.disc === d;
      let who = mine ? order : undefined;
      if (!who) {
        who = unseen(mine ? this.crew(p) : regulars(this.seed, d, t.tier), new Rng(this.seed + this.week * 577 + DISCIPLINES.indexOf(d)));
        if (mine) who.splice(place - 1, 0, YOU);
      }
      const had = t.points[YOU] ?? 0;
      score(t, who, final);
      if (mine) { out.points = (t.points[YOU] ?? 0) - had; out.standing = placeIn(t, d); }
    }
  }
  private endSeason() {
    this.ended = DISCIPLINES.flatMap((disc) => {
      const t = this.tables[disc];
      if (!t) return [];
      const rows = standings(t, disc), place = placeIn(t, disc), up = place <= GOING_UP && !!t.points[YOU] && t.tier + 1 < LEAGUES[disc].length;
      if (place === 1 && t.points[YOU] && t.tier === TIERS.length - 1 && !this.crowns.includes(disc)) this.crowns.push(disc);
      this.tables[disc] = { tier: t.tier + (up ? 1 : 0), points: {} };
      return [{ disc, tier: t.tier, rows, place, up }];
    });
    this.start = this.week; this.season++;
  }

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
  locked(p: Part) { return p.grade === 3 && !this.nights && !this.best; }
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
    this.openUp();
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
  /** won, and not for parting with */
  keeps(c: Owned) { return LEGENDS.includes(c.model); }
  scrap(c: Owned) { if (this.keeps(c)) return; this.salvage(c); this.cash += this.scrapValue(c); this.cars = this.cars.filter((o) => o !== c); this.save(); }
}
