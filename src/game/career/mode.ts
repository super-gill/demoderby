import { Car } from '../../sim/car';
import { BUGGY, PAINTS } from '../../sim/data';
import { kindOf } from '../../sim/garage';
import { Bay, SpotId, roomArena, solidIn } from '../../sim/room';
import { World } from '../../sim/world';
import type { Renderer } from '../../render/renderer';
import { BangerNight, Home, Host } from '../banger';
import type { Controller, Keyboard } from '../controllers';
import { MEDALS } from '../events/challenges';
import type { EventDef, Regular, Results, Run, Series } from '../events/event';
import { Mark, judgedTable, othersAt, ranked } from '../events/judged';
import { heatAgainst } from '../events/sprint';
import type { Sprint } from '../../sim/events';
import type { Damage } from '../../sim/damage';
import { Rng } from '../../sim/vec';
import { MINE, head, lastStandingResults, rankLcs, row } from '../events/results';
import { field } from '../events/start';
import { assistPanel, helps, padPanel } from '../assists';
import type { Pad } from '../pad';
import type { TunePanel } from '../tune';
import type { MouseLook } from '../mouse';
import { Career, Owned, Report, crewFix, homeJobs, isBanger } from './career';
import { DISCIPLINES, Discipline, LEAGUES, NAMES, Poster, ROUNDS, SUITS, SeasonEnd, TIERS, YOU, standings, GAMES, GAMES_PURSE, HEAD_START, headStart } from './leagues';
import { FAMILIES, Part, SHOPS, Shop, driven, familyOf, fits, partById } from './parts';
import { refit } from './save';
import { LONGEST, PATTERNS, Paid, SPOTS, SULK, TERM, TRIMS, amount, ownSticker, sponsorOf, targetOf, teamName } from './sponsors';
import { Spot, Sticker, showing } from '../../sim/livery';
import { paintSticker } from '../../render/livery';

const $ = (id: string) => document.getElementById(id)!;
const NTH = ['1st', '2nd', '3rd'], nth = (n: number) => NTH[n - 1] ?? `${n}th`;
const medalOf = (n: number) => { const m = MEDALS[n - 1]; return m ? m[0] + m.slice(1).toLowerCase() : 'No medal'; };
const pct = (v: number) => `${Math.round(Math.max(0, v) * 100)}%`;

/** m/s on foot, and in a hurry; how high the eyes are and how wide somebody is, m */
const WALK = 3.1, RUN = 5.4, EYES = 1.68, WIDE = 0.32;
/** how near something has to be to be used, m */
const REACH = 2.1;

/** how far off the floor it stands. A monster truck is up there already, and would not go under the top of the lift */
const liftOf = ({ o, bay }: { o: Owned; bay: Bay }) => (kindOf(o.model) === 'monster' ? 0 : bay.up ?? 0);

export interface Around extends Host { tune: TunePanel; renderer: Renderer; kb: Keyboard; pad: Pad; mouse: MouseLook; hide(): void }
type Panel = 'choose' | 'board' | 'work' | 'yard' | 'papers' | 'help' | 'leagues' | 'team' | 'news';
/** in the order of the row of buttons, and of the number keys */
const JOBS: Panel[] = ['board', 'work', 'yard', 'papers', 'help', 'leagues', 'team'];
interface Pose { x: number; y: number; yaw: number; pitch: number }

/** what one of them made of it, in a line */
function paidLine(p: Paid): string {
  const s = sponsorOf(p.id)!, name = s.sticker.name;
  const what = p.off === 1 ? 'the sticker fell off, so nothing' : `${p.n ? amount(s, p.n) : `no ${s.many}`}${p.paid ? `, £${p.paid}` : ''}${p.off ? ' (half the sticker is missing)' : ''}`;
  return `${name}: ${what}.${p.ended === 'happy' ? ` <b>Target met, £${p.bonus} on top. They are staying, for more money.</b>` : p.ended === 'gone' ? ' That is not what they paid for, and they have gone.' : ''}`;
}
/** a sticker, as it looks on the side of something */
const pictures = new Map<string, string>();
function picture(s: Sticker) {
  const key = JSON.stringify(s);
  if (!pictures.has(key)) { const c = document.createElement('canvas'); c.width = 512; c.height = 160; paintSticker(c.getContext('2d')!, s); pictures.set(key, c.toDataURL()); }
  return `<img class="sticker" src="${pictures.get(key)}" alt="${s.name}">`;
}

/** the Mud Games so far, a mark for each round */
const marks = (won: boolean[]) => `<span class="rounds">${GAMES.map((_, i) => (i >= won.length ? '&#9675;' : won[i] ? '<b>&#9679;</b>' : '<i>&#9679;</i>')).join(' ')}</span>`;
/** what that does to the start of the last one */
function lead(won: boolean[]) { const s = headStart(won); return s ? `${s > 0 ? 'You get' : 'The Minister gets'} away ${Math.abs(s)} seconds before ${s > 0 ? 'The Minister' : 'you'}` : 'You both get away together'; }
function gamesRows(r: Report, line: (text: string, bad?: boolean) => string) {
  const won = r.games!, n = won.length, left = GAMES.length - n;
  if (r.job !== undefined) return line(r.job ? `THE MUD GAMES ARE YOURS, WITH £${r.prize}` : `NOT THIS TIME. £${r.prize} FOR YOUR TROUBLE`);
  return line(`ROUND ${n} OF ${GAMES.length}: ${won[n - 1] ? 'YOURS' : 'THE MINISTER\'S'} ${marks(won)}`, !won[n - 1]) + line(left > 1 ? `As it stands: ${lead(won).toLowerCase().replace('the minister', 'The Minister')} in the last round.` : `${lead(won)} in the last round, and the last round is for the job.`, headStart(won) < 0);
}

/** rows on top of the results: what it paid, and what became of the car */
function takings(r: Report): string {
  const line = (text: string, bad = false) => `<tr class="takings${bad ? ' bad' : ''}"><td colspan="6">${text}</td></tr>`;
  return (r.games ? gamesRows(r, line) : line(`${r.medal ? medalOf(r.place).toUpperCase() : `${nth(r.place)} PLACE`} PAYS £${r.prize}${r.borrowed ? ' (HALF, FOR A BORROWED CAR)' : ''}`))
    + (r.points !== undefined ? line(`${r.points} LEAGUE POINTS: ${nth(r.standing!).toUpperCase()} IN THE TABLE`) : '')
    + (r.sponsors ?? []).map((p) => `<tr class="takings sponsor${p.ended === 'gone' || p.off === 1 ? ' bad' : ''}"><td colspan="6">${paidLine(p)}</td></tr>`).join('')
    + (r.won ? line(`AND ${r.job ? 'THE ' : ''}${r.won.model.name.toUpperCase()}, WHICH IS YOURS NOW`) : '') + (r.rank ? line(`YOU ARE NOW A ${r.rank}`) : '')
    + (r.lost ? line(`${r.lost.name}'s frame has gone, and with it ${r.lost.name}. The scrapyard gave you £${r.lost.back}${r.lost.saved ? `, and the crew got ${r.lost.saved === 1 ? 'one part' : `${r.lost.saved} parts`} off first` : ''}.`, true) : '')
    + (r.folded ? line(`${r.folded} came home folded. It needs rebuilding before it goes anywhere.`, true) : '');
}

/** One event for the career, in the player's own car with whatever is still wrong with it, or in a borrowed one */
export class Outing implements Series {
  readonly career = true;
  /** for something done one at a time: what the others got, and the state it is in for another go */
  private others: Mark[] = [];
  protected worn?: Damage;
  constructor(protected mode: Pick<CareerMode, 'career' | 'garage'>, protected poster: Poster, private car: Owned | null, private drives: Owned, private tuned: Host['tuned'] = () => undefined) {}
  get laps() { return this.poster.def!.laps; }
  field(run: Omit<Run, 'me'>, driver: (c: Car) => Controller): Car {
    const { model, paint, loadout } = this.drives, damage = this.worn ?? this.drives.damage, me = field(run, { model, paint, loadout, tuned: (m) => ({ ...driven(m, loadout), ...this.tuned(m) }), driver });
    // a copy: the one in the garage changes once this is over
    me.damage = refit(damage, loadout);
    me.updateExtents(); me.applyHandling();
    this.mode.career!.dress(me, this.car);
    const { career } = this.mode, j = run.def.judged;
    if (j && !this.others.length) this.others = othersAt(j, career!.crew(this.poster), career!.levelOf(this.poster) ?? 1, run.rng);
    return me;
  }
  watch({ w, me }: Run, events: Run['w']['events']) { this.mode.career!.watch(w, me, events); }
  /** it is over, for whoever pays by what happens */
  protected seen(me: Car, place: number) { this.mode.career!.saw(me, place, this.poster); }
  intro({ say, def }: Run) {
    if (this.poster.games !== undefined) { const last = this.poster.games === GAMES.length - 1; say.push(`THE MUD GAMES, ROUND ${this.poster.games + 1}: ${this.poster.title}`, '#ffd23a'); if (last) say.push(`${lead(this.mode.career!.games ?? []).toUpperCase()}`, '#ffd23a'); }
    else say.push(`${this.poster.title}: £${this.poster.purse} TO WIN`, '#ffd23a');
    if (def.judged && this.others[0]) say.push(`BEST SO FAR: ${this.others[0].name}, ${def.judged.say(this.others[0].score)}`);
  }
  results(run: Run): Results | 'again' {
    const res = (run.def.results ?? lastStandingResults)(run), { w, me } = run, j = run.def.judged;
    // the same truck again, as it landed
    if (res === 'again') { this.wear(me); return res; }
    if (j) {
      const marks = ranked(j, run, this.others), place = marks.findIndex((m) => m.mine) + 1;
      this.seen(me, place);
      return { title: me.left ? 'PULLED OUT' : place === 1 ? this.poster.games !== undefined ? 'THE ROUND IS YOURS!' : 'NOBODY DID BETTER!' : `${nth(place).toUpperCase()} PLACE`, table: takings(this.over(place, me.damage, marks.map((m) => m.name))) + judgedTable(j, marks), again: 'TO THE GARAGE' };
    }
    const order = w.raceLaps ? w.standings() : rankLcs(w);
    const place = run.def.medal?.(run) ?? order.indexOf(me) + 1;
    this.seen(me, place);
    const r = this.over(place, me.damage, order.map((c) => c.name));
    return { title: me.left ? 'PULLED OUT' : r.job ? 'YOU ARE THE MINISTER!' : r.games && r.place === 1 ? 'THE ROUND IS YOURS!' : res.title, table: takings(r) + res.table, again: 'TO THE GARAGE' };
  }
  /** what it goes out in next time: the crew has a minute with it, and no more */
  protected wear(me: Car) { this.worn = me.damage; crewFix(me.damage); }
  protected over(place: number, d: Damage, order: string[]) { return this.mode.career!.finish(this.poster, this.car?.key ?? null, place, d, order); }
  next() { this.mode.garage(); }
}

const STAGES = ['QUARTER FINAL', 'SEMI FINAL', 'FINAL'];
/** Eight of them, side by side, two at a time. The other pairs are settled out of sight, and mostly by who is better */
export class Knockout extends Outing {
  private stage = 0;
  private left: string[];
  /** who went out in each */
  private gone: string[][] = [];
  private winner = '';
  private crew: Regular[];
  private rng: Rng;
  constructor(mode: Pick<CareerMode, 'career' | 'garage'>, poster: Poster, car: Owned | null, drives: Owned, private launch: (def: EventDef, series: Series) => void, seed: number, tuned?: Host['tuned']) {
    super(mode, poster, car, drives, tuned);
    this.rng = new Rng(seed);
    this.crew = mode.career!.crew(poster);
    this.left = [YOU, ...this.crew.map((r) => r.name)].map((n) => ({ n, k: this.rng.next() })).sort((a, b) => a.k - b.k).map((q) => q.n);
  }
  private who(name: string) { return this.crew.find((r) => r.name === name)!; }
  private get pairs() { return Array.from({ length: this.left.length / 2 }, (_, i) => this.left.slice(i * 2, i * 2 + 2)); }
  /** the heat the player is in */
  get def(): EventDef { const them = this.pairs.find((p) => p.includes(YOU))!.find((n) => n !== YOU)!; return heatAgainst(this.who(them), this.mode.career!.levelOf(this.poster) ?? 1, `${STAGES[this.stage]}: out, right around the tyres, and back over the line`); }
  go() { this.launch(this.def, this); }
  intro({ say }: Run) { if (!this.stage) say.push(`${this.poster.title}: £${this.poster.purse} TO WIN`, '#ffd23a'); }

  /** one round of it, given whether the player won theirs */
  private settle(won: boolean) {
    const through = this.pairs.map(([a, b]) => { if (a === YOU || b === YOU) return (a === YOU) === won ? a : b; return this.who(a).pers.skill + this.rng.next() * 0.5 > this.who(b).pers.skill + this.rng.next() * 0.5 ? a : b; });
    this.gone.push(this.left.filter((n) => !through.includes(n)).sort((a, b) => +(b === YOU) - +(a === YOU)));
    this.left = through;
    this.stage++;
  }
  results(run: Run): Results {
    const { w, me } = run, race = w.event as Sprint, won = !me.left && race.winner === me, them = w.racers.find((c) => c !== me)!, was = STAGES[this.stage];
    const time = (c: Car) => (race.times.has(c.id) ? `${race.times.get(c.id)!.toFixed(2)}s` : 'Did not finish');
    const heat = head('Driver', 'Truck', 'Time') + [me, them].sort((a, b) => (race.times.get(a.id) ?? 999) - (race.times.get(b.id) ?? 999)).map((c) => row(c === me ? MINE : '', c.name, c.model.name, time(c))).join('');
    this.settle(won);
    // (out in the semi final is third)
    this.seen(me, this.left.length === 1 || (!won && this.left.length < 4) ? 1 : 99);
    if (won) this.wear(me);
    if (won && this.left.length > 1) {
      const next = STAGES[this.stage];
      return { title: `THROUGH TO THE ${next}`, again: `ON TO THE ${next}`, menu: 'PULL OUT', table: heat + head(next, '', '') + this.pairs.map(([a, b]) => row(a === YOU || b === YOU ? MINE : '', a, 'against', b)).join('') };
    }
    while (this.left.length > 1) this.settle(false);
    this.winner = this.left[0];
    const order = [this.winner, ...this.gone.reverse().flat()], place = order.indexOf(YOU) + 1;
    return {
      title: won ? 'LAST TRUCK STANDING!' : me.left ? 'PULLED OUT' : `OUT IN THE ${was}`, again: 'TO THE GARAGE',
      table: takings(this.over(place, me.damage, order)) + heat + head('Pos', 'Driver', 'Truck') + order.map((n, i) => row(n === YOU ? MINE : '', i + 1, n, n === YOU ? me.model.name : this.who(n).model.name)).join(''),
    };
  }
  next() { if (this.left.length > 1) this.go(); else super.next(); }
}

/**
 * The career as it is played: a garage to walk round, a few things to do in it, and the way out to the events. The rules are
 * all in career.ts. Everything can be got at from the row of buttons or the number keys, without walking anywhere.
 */
export class CareerMode {
  career: Career | null = null;
  /** in the garage, rather than out at an event */
  here = false;
  private world!: World;
  private me: Pose = { x: 0, y: 0, yaw: 0, pitch: 0 };
  /** being taken somewhere, rather than walking */
  private to: Pose | null = null;
  private panel: Panel | null = null;
  private news = '';
  private choice = new Map<string, number>();
  /** the website that is open, or the scrapyard's */
  private site: Shop | null = null;
  private sure = '';
  private note = '';
  private kept = true;
  private near: { label: string; use(): void } | null = null;

  constructor(private at: Around) {
    $('desk').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-do]');
      if (b && !b.disabled) { b.blur(); this.act(b.dataset.do!, b.dataset.a ?? '', b.dataset.b ?? ''); }
    });
    $('desk').addEventListener('keydown', (e) => { if ((e.target as HTMLElement).id === 'teamName') { if (e.key === 'Enter') this.act('name'); else if (e.key === 'Escape') (e.target as HTMLElement).blur(); } });
    $('use').onclick = () => { ($('use') as HTMLButtonElement).blur(); this.near?.use(); };
  }

  /** what the menu says of it */
  label() { const c = Career.saved(this.at.store) ? Career.load({ get: this.at.store.get, set: () => {} }) : null; return c ? `CAREER: WEEK ${c.week}, £${c.cash}` : 'CAREER'; }

  get any() { return Career.saved(this.at.store); }
  /** a new one. The driving help is kept somewhere else, and stays as it was */
  wipe() { this.career = Career.begin(this.at.store); this.career.save(); }

  /** from the menu: to wherever it was left */
  open() {
    this.career = Career.load(this.at.store) ?? Career.begin(this.at.store);
    this.kept = this.career.save();
    if (!this.career.night) return this.garage();
    this.at.hide();
    this.resume();
  }

  /** a banger night that is under way: prep, the pits, or nothing left of it but the prizes */
  private resume() {
    const c = this.career!, n = c.night!, night = this.evening();
    if (n.night.done) { const r = c.finishNight(); this.garage(); this.tell('THE NIGHT IS OVER', `<table>${takings(r)}</table>`); }
    else if (n.night.idx) night.next(); else night.go();
  }
  private evening() {
    const c = this.career!, { night, poster } = c.night!, { model, loadout } = night.player;
    const home: Home = {
      keep: (live) => { c.night!.live = live; c.save(); },
      over: () => { const { name } = night.program, r = c.finishNight(); return { title: r.place === 1 ? (poster.against ? `YOU BEAT ${poster.against.name.toUpperCase()}!` : name === 'BANGER NIGHT' ? 'YOU WON THE NIGHT!' : `YOU WON ${name.startsWith('THE ') ? '' : 'THE '}${name}!`) : undefined, rows: takings(r) }; },
      dress: (v) => c.dress(v, c.car(c.night!.car)),
      watch: ({ w, me }, events) => c.watch(w, me, events),
      saw: (me, place) => c.saw(me, place, poster),
      back: () => this.garage(),
    };
    return new BangerNight({ ...this.at, tuned: (m) => ({ ...driven(model, loadout), ...this.at.tuned(m) }) }, night, home);
  }

  // --- being there ---
  garage() {
    const c = this.career!, { renderer } = this.at;
    this.at.hide();
    this.here = true;
    renderer.walker = { x: 0, y: 0, z: EYES, yaw: 0, pitch: 0 };
    renderer.setArena(roomArena(c.room, c.wins));
    this.me = { ...c.room.start, yaw: c.room.yaw + (c.choosing && innerWidth > 900 ? 0.36 : 0), pitch: -0.12 };
    this.to = null;
    this.stock();
    $('garage').classList.remove('hidden');
    const m = c.missed, won = c.cars.find((o) => o.model === BUGGY);
    c.missed = undefined;
    if (c.choosing) this.show('choose');
    else if (m) this.tell('YOU LEFT EARLY', `<p>You walked out of ${m.title}, so ${m.medal ? 'there is no medal' : 'it counts as last'}.</p><table>${takings(m)}</table>`);
    else if (won && c.log[c.log.length - 1]?.what === 'BANGER NIGHT' && c.nights === 1 && c.log[c.log.length - 1].place === 1) {
      this.tell('SHE\'S ALL YOURS', '<p>The Gnat: a seat, an engine and some scaffolding. The off-road league is open to you from now on, with something for buggies every week.</p><p>She is no banger, so if you fold her she comes home and can be rebuilt.</p>');
      this.goTo(this.beside(won));
    } else if (c.last?.job !== undefined) {
      const { job } = c.last, limo = c.cars.find((o) => o.model === GAMES[GAMES.length - 1].against!.model); c.last = undefined;
      if (job) { this.tell('THE NEW MINISTER', `<p>The old one has handed over the keys, the hat and a drawer full of letters about noise. The Ministry of Mud is yours. There is nobody left above you.</p><p>The Right Honourable comes with the job. Nobody can buy one, nobody can take it off you, and nobody dares tell you where you cannot drive it: it may be entered in anything that does not need a caravan.</p>`); if (limo) this.goTo(this.beside(limo)); }
      else this.tell('THE MINISTER STAYS', '<p>Close, but the hat stays where it is. You can ask again as soon as you like, and nobody else can.</p>');
    } else if (c.games) { this.show('board'); }
    else if (c.last?.won && c.keeps(c.last.won)) {
      const { won: mine } = c.last; c.last = undefined;
      this.tell('IT IS YOURS', `<p>${mine.model.name}. There is only one, nobody can buy it, and nobody can take it off you: if you fold it, it comes home and waits to be rebuilt.</p>`);
      this.goTo(this.beside(mine));
    } else if (c.ended) this.season();
    else this.shut();
  }
  leave() {
    this.here = false;
    this.panel = null;
    this.at.renderer.walker = null;
    this.at.mouse.release();
    $('garage').classList.add('hidden'); $('desk').classList.add('hidden');
  }

  /** who stands in which bay */
  private get parked(): { o: Owned; bay: Bay }[] {
    const c = this.career!, all = c.choosing ? c.first() : c.cars;
    return all.map((o, i) => ({ o, bay: c.room.bays[i] ?? c.room.spare }));
  }
  /** the vehicles as they are now, every dent of them */
  private stock() {
    const { room } = this.career!, w = (this.world = new World(roomArena(room), 'sandbox', 1));
    for (const { o, bay } of this.parked) {
      const v = new Car(o.model, o.model.name, o.paint, 7, bay.p, bay.angle, o.loadout);
      v.damage = o.damage;
      v.updateExtents(); v.applyHandling();
      v.controls.handbrake = true;
      if (!this.career!.choosing) this.career!.dress(v, o);
      w.cars.push(v);
    }
    w.stand();
    this.parked.forEach((q, i) => { w.cars[i].rig.body.p[2] += liftOf(q); });
    const c = this.career!;
    $('cash').textContent = `£${c.cash}`;
    $('standing').textContent = `${c.rank} · WEEK ${c.week}`;
  }

  private blocked(x: number, y: number) {
    const { room } = this.career!;
    if (x < WIDE || y < WIDE || x > room.w - WIDE || y > room.d - WIDE) return true;
    if (solidIn(room).some(([x0, y0, x1, y1]) => x > x0 - WIDE && x < x1 + WIDE && y > y0 - WIDE && y < y1 + WIDE)) return true;
    return this.world.cars.some((c) => { const l = c.toLocal({ x, y }); return Math.abs(l.x) < c.halfL + WIDE && Math.abs(l.y) < c.halfW + WIDE; });
  }
  /** in front of one of them, looking at it, with room beside it for a list of jobs */
  private beside(o: Owned): Pose {
    const { bay } = this.parked.find((q) => q.o === o) ?? this.parked[0], f = { x: Math.cos(bay.angle), y: Math.sin(bay.angle) }, back = kindOf(o.model) === 'monster' ? 7.2 : 5.4, x = bay.p.x + f.x * back + f.y * 1, y = bay.p.y + f.y * back - f.x * 1;
    // (the list covers the right of the page, so look a little to the right of it)
    return { x: Math.min(x, this.career!.room.w - 0.5), y, yaw: Math.atan2(bay.p.y + f.y * 0.6 - y, bay.p.x + f.x * 0.6 - x) + (innerWidth > 900 ? 0.3 : 0), pitch: -0.2 };
  }
  /** off to one side, where what is on its bonnet and its doors can be read */
  private corner(o: Owned): Pose {
    const p = this.beside(o), { bay } = this.parked.find((q) => q.o === o) ?? this.parked[0], big = kindOf(o.model) === 'monster' || o.model.length > 6 ? 1.35 : 1, x = Math.min(bay.p.x + 2.9 * big, this.career!.room.w - 0.4), y = bay.p.y + 3.3 * big;
    return bay.angle ? { x, y, yaw: Math.atan2(bay.p.y - y, bay.p.x - x) + (innerWidth > 900 ? 0.3 : 0), pitch: -0.2 } : p;
  }
  private spotAt(id: SpotId): Pose { const s = this.career!.room.spots.find((q) => q.id === id)!; return { ...s.stand, yaw: s.yaw + (innerWidth > 900 ? 0.25 : 0), pitch: id === 'computer' ? -0.25 : id === 'bench' ? -0.1 : 0 }; }
  private goTo(p: Pose) { this.to = p; }

  /** once a frame, whenever they are in the garage */
  frame(dt: number, time: number) {
    const { kb, pad, mouse, renderer } = this.at, { me } = this, stick = pad.walk, at = document.activeElement, typing = at?.tagName === 'TEXTAREA' || (at instanceof HTMLInputElement && at.type === 'text');
    const hand = mouse.take(), eyes = this.panel && !this.career!.choosing ? { x: 0, y: 0 } : pad.right, m = { x: hand.x + eyes.x * dt * 1000, y: hand.y + eyes.y * dt * 750 }, key = (...k: string[]) => !typing && kb.has(...k), fresh = this.career!.choosing;
    if (this.panel) mouse.release();
    const fwd = +key('KeyW', 'ArrowUp') - +key('KeyS', 'ArrowDown') - stick.y, side = +key('KeyD') - +key('KeyA') + stick.x, turn = +key('ArrowRight') - +key('ArrowLeft');
    // setting off puts away whatever was being looked at
    if ((fwd || side || turn) && this.panel && !fresh) this.shut();
    if (fwd || side || turn || ((m.x || m.y) && !this.panel)) this.to = null;
    if (!this.panel || fresh) { me.yaw += m.x * 0.0028; me.pitch = Math.max(-1.2, Math.min(1.1, me.pitch - m.y * 0.0024)); }
    me.yaw += turn * dt * 2.1;
    const go = (key('ShiftLeft', 'ShiftRight') || pad.held('r2') ? RUN : WALK) * dt / Math.max(1, Math.hypot(fwd, side)), c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    const dx = (c * fwd - s * side) * go, dy = (s * fwd + c * side) * go;
    if (dx || dy) {
      // along whatever is in the way. Anybody who is somehow inside something can walk out of it
      const stuck = this.blocked(me.x, me.y);
      if (stuck || !this.blocked(me.x + dx, me.y)) me.x += dx;
      if (stuck || !this.blocked(me.x, me.y + dy)) me.y += dy;
      const { room } = this.career!;
      me.x = Math.max(WIDE, Math.min(room.w - WIDE, me.x)); me.y = Math.max(WIDE, Math.min(room.d - WIDE, me.y));
    }
    if (this.to) {
      const k = 1 - Math.exp(-dt * 9), t = this.to, near = Math.atan2(Math.sin(t.yaw - me.yaw), Math.cos(t.yaw - me.yaw));
      me.x += (t.x - me.x) * k; me.y += (t.y - me.y) * k; me.yaw += near * k; me.pitch += (t.pitch - me.pitch) * k;
      if (Math.hypot(t.x - me.x, t.y - me.y) + Math.abs(near) < 0.01) this.to = null;
    }
    const bob = dx || dy ? Math.sin(time * 11) * 0.018 : 0;
    Object.assign(renderer.walker!, me, { z: EYES + bob });

    this.lookAbout();
    if (!typing) {
      if (kb.hit('Escape')) { if (this.panel && !fresh) this.shut(); else return this.at.menu(); }
      if (kb.hit('KeyE') && !this.panel) this.near?.use();
      if (kb.hit('Enter') && document.activeElement?.tagName !== 'BUTTON') { if (this.panel) $('desk').querySelector<HTMLButtonElement>('button.go:not(:disabled)')?.click(); else this.near?.use(); }
      if (kb.hit('KeyT') && !fresh) this.toggle('help');
      if ((!this.panel || fresh) && pad.hit('cross')) { pad.spend('cross'); this.near?.use(); }
      if (!this.here) return;
      if (pad.hit('options')) return this.at.menu();
      // from one job to the next, and out of the last one
      const by = +pad.hit('r1') - +pad.hit('l1');
      if (by && !fresh) { const at = JOBS.indexOf(this.panel as Panel); this.show(JOBS[at < 0 ? (by > 0 ? 0 : JOBS.length - 1) : (at + by + JOBS.length) % JOBS.length]); }
      if (pad.hit('create') && !fresh) this.toggle('help');
      JOBS.forEach((p, i) => { if (kb.hit('Digit' + (i + 1)) && !fresh) this.toggle(p); });
    }
    if (!this.here) return;
    renderer.render(this.world, dt, time);
    this.names();
  }

  /** what is within reach and in front of them */
  private lookAbout() {
    const { me } = this, c = this.career!, facing = (x: number, y: number) => { const a = Math.atan2(y - me.y, x - me.x) - me.yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
    let best = Infinity;
    this.near = null;
    const see = (label: string, x: number, y: number, far: number, use: () => void) => { const d = Math.hypot(x - me.x, y - me.y), a = facing(x, y); if (d < far && (a < 0.9 || d < 0.6) && d + a < best) { best = d + a; this.near = { label, use }; } };
    const does: Record<SpotId, [string, () => void]> = { board: ['See what is on', () => this.show('board')], computer: ['Go shopping', () => this.show('yard')], bench: ['Get to work', () => this.show('work')], papers: ['Look at the paperwork', () => this.show('papers')], door: ['Call it a day: back to the menu', this.at.menu] };
    if (!c.choosing) for (const s of c.room.spots) see(does[s.id][0], s.at[0], s.at[1], REACH + 0.6, does[s.id][1]);
    this.parked.forEach(({ o }, i) => {
      const v = this.world.cars[i], l = v.toLocal(me), p = v.toWorld(Math.max(-v.halfL, Math.min(v.halfL, l.x)), Math.max(-v.halfW, Math.min(v.halfW, l.y)));
      see(c.choosing ? `Take ${o.model.name}` : `Work on ${o.model.name}`, p.x, p.y, REACH, () => (c.choosing ? this.act('choose', String(i)) : this.workOn(o)));
    });
    const b = $('use'), n = this.near as { label: string } | null;
    b.classList.toggle('hidden', !n || (!!this.panel && !c.choosing));
    const text = n ? `${this.at.pad.inUse ? this.at.pad.label('cross') : 'E'} · ${n.label}` : '';
    if (n && b.textContent !== text) b.textContent = text;
  }

  /** names hanging over everything there is to use */
  private names() {
    const { renderer } = this.at, { ctx } = renderer, c = this.career!, wide = this.panel ? renderer.W - Math.min(500, renderer.W) : renderer.W;
    const name = (text: string, under: string, p: number[]) => {
      const d = Math.hypot(p[0] - this.me.x, p[1] - this.me.y), q = renderer.onPage(p);
      if (!q || q.x < 0 || q.x > wide) return;
      ctx.globalAlpha = Math.max(0.35, Math.min(1, 1.5 - d / 11));
      ctx.textAlign = 'center'; ctx.font = '17px Impact, sans-serif';
      const w = Math.max(ctx.measureText(text).width, under ? 90 : 0) + 18;
      ctx.fillStyle = 'rgba(12,12,14,0.78)'; ctx.fillRect(q.x - w / 2, q.y - 15, w, under ? 38 : 23);
      ctx.fillStyle = '#ffd23a'; ctx.fillText(text, q.x, q.y + 3);
      if (under) { ctx.font = '12px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#e8e2d0'; ctx.fillText(under, q.x, q.y + 18); }
      ctx.globalAlpha = 1;
    };
    if (!c.choosing) for (const s of c.room.spots) name(s.label, '', s.at);
    this.parked.forEach(({ o, bay }) => { const m = o.model; name(m.name.toUpperCase(), o.damage.chassis <= 0 ? 'folded' : `frame ${pct(o.damage.chassis)}`, [bay.p.x, bay.p.y, liftOf({ o, bay }) + m.rideHeight + m.bodyHeight + m.cabinHeight + 0.45]); });
  }

  // --- things to do ---
  private show(p: Panel) {
    const c = this.career!;
    if (p !== this.panel) { this.sure = ''; this.note = ''; }
    this.panel = p;
    if (p === 'board' || p === 'leagues') this.goTo(this.spotAt('board'));
    else if (p === 'yard') this.goTo(this.spotAt('computer'));
    else if (p === 'papers') this.goTo(this.spotAt('papers'));
    else if ((p === 'work' || p === 'help') && c.picked) this.goTo(this.beside(c.picked));
    else if (p === 'team' && c.picked) this.goTo(this.corner(c.picked));
    this.draw();
  }
  private toggle(p: Panel) { if (this.panel === p) this.shut(); else this.show(p); }
  private shut() { this.panel = null; this.note = this.sure = ''; $('desk').classList.add('hidden'); this.buttons(); }
  private tell(title: string, html: string) { this.news = `<h2>${title}</h2>${html}<div class="row"><button class="go" data-do="shut">RIGHT THEN</button></div>`; this.show('news'); }
  /** what a season came to, once */
  private season() {
    const c = this.career!, ends = c.ended!;
    c.ended = undefined; c.save();
    const said = (e: SeasonEnd) => (e.up ? `<b style="color:#ffd23a">${nth(e.place)}, so you go up. It is the ${TIERS[e.tier + 1]} league from now on: better drivers, better parts, and more money.${this.wanted(e.disc) ? ` And ${this.wanted(e.disc)}.` : ''}</b>` : e.place <= 3 && e.rows.some(([n, pts]) => n === YOU && pts) ? `${nth(e.place)}. There is nothing above the ${TIERS[e.tier]} league${e.tier + 1 < TIERS.length ? ' yet' : ''}. ${this.next(e)}` : `${nth(e.place)}. The top three go up, and there is always next season.`);
    this.tell('THE SEASON IS OVER', ends.map((e) => `<h3>${TIERS[e.tier]} ${NAMES[e.disc]}</h3><p>${said(e)}</p>${this.tableOf(e.rows)}`).join(''));
  }
  /** who is waiting for them there */
  private wanted(d: Discipline) { const p = this.career!.duel(d); return p && `${p.against!.name} wants a word: look for ${p.title} on the board`; }
  /** what there is to do for somebody who is at the top of one of them */
  private next(e: SeasonEnd) {
    const c = this.career!, word = this.wanted(e.disc);
    return e.place === 1 ? `You are the champion${word ? `, and ${word}` : ', and there is nobody left to beat'}.` : c.crowns.includes(e.disc) ? 'There is always the title to get back.' : 'Win it, and the champion will want a word.';
  }
  private tableOf(rows: [string, number][]) { return `<table>${rows.map(([n, pts], i) => `<tr class="${n === YOU ? 'mine' : ''}"><td>${i + 1}</td><td>${n}</td><td>${pts}</td></tr>`).join('')}</table>`; }
  private leaguesHtml() {
    const c = this.career!;
    return `<h2>SEASON ${c.season}</h2><p>Six weeks, one event a week, and every league scores whether you turn up or not. The last week is the championships, for double points. The top three go up. In a race the leaders start at the back.${c.minister ? '' : c.atTheTop ? ' <b style="color:#ffd23a">You have won all five. Look for the Mud Games on the board.</b>' : ` Win all five Ministry leagues and you may challenge The Minister${c.crowns.length ? `: that is ${c.crowns.length} so far` : ''}.`}${c.log.length ? ` This is week ${c.round + 1} of ${ROUNDS}.` : ' It starts next week.'}</p>`
      + DISCIPLINES.map((d) => {
        const t = c.tables[d];
        if (!t) return `<div class="card"><h3>${NAMES[d]}</h3><small>${d === 'caravans' ? 'Get a caravan round a track once, at the Bank Holiday Getaway or a banger night, and they will be in touch. Bangers welcome, caravans provided.' : d === 'tanks' ? 'Get up to a Regional league in anything, or turn up in a tank. They will lend you one, and they will want it back.' : d === 'monsters' ? 'Open to anybody who has seen a whole season out, or turns up with a truck of their own. They will lend you one.' : 'Get hold of a buggy and you are in. There is one for your first win at a banger night.'}</small></div>`;
        return `<div class="card top"><h3>${TIERS[t.tier]} ${NAMES[d]}${c.crowns.includes(d) ? ' &#9733;' : ''}<small>For ${SUITS[LEAGUES[d][t.tier].final.wants].name}</small></h3>${this.tableOf(standings(t, d))}</div>`;
      }).join('');
  }
  private workOn(o: Owned) { this.career!.pick = o.key; this.show('work'); }

  /** from the keys to the controller, or back */
  swapped() { if (this.here) { if (this.panel) this.draw(); else this.buttons(); } }

  private buttons() {
    $('garage').classList.toggle('desked', !!this.panel);
    const c = this.career!, all: [string, string, () => void, boolean][] = c.choosing ? [] : [
      ['1', "WHAT'S ON", () => this.toggle('board'), this.panel === 'board'], ['2', 'WORKSHOP', () => this.toggle('work'), this.panel === 'work'],
      ['3', 'SHOPS', () => this.toggle('yard'), this.panel === 'yard'], ['4', 'PAPERWORK', () => this.toggle('papers'), this.panel === 'papers'], ['5', 'DRIVING HELP', () => this.toggle('help'), this.panel === 'help'], ['6', 'LEAGUES', () => this.toggle('leagues'), this.panel === 'leagues'], ['7', 'TEAM', () => this.toggle('team'), this.panel === 'team']];
    all.push([this.at.pad.inUse ? this.at.pad.label('options') : 'Esc', 'MENU', () => this.at.menu(), false]);
    $('jobs').replaceChildren(...all.map(([key, text, go, on]) => { const b = document.createElement('button'); b.className = on ? 'hot' : ''; b.innerHTML = `${this.at.pad.inUse && text !== 'MENU' ? '' : `<kbd>${key}</kbd>`}${text}`; b.onclick = () => { b.blur(); go(); }; return b; }));
    if (this.at.pad.inUse && all.length > 1) for (const [side, name] of [['prepend', 'l1'], ['append', 'r1']] as const) { const k = document.createElement('kbd'); k.textContent = this.at.pad.label(name); $('jobs')[side](k); }
  }

  private draw() {
    const html = { choose: () => this.chooseHtml(), board: () => this.boardHtml(), work: () => this.workHtml(), yard: () => this.yardHtml(), papers: () => this.papersHtml(), help: () => this.helpHtml(), leagues: () => this.leaguesHtml(), team: () => this.teamHtml(), news: () => this.news }[this.panel!]();
    const d = $('desk'), was = d.scrollTop;
    d.innerHTML = (this.career!.choosing ? '' : '<button class="shut" data-do="shut" aria-label="Close">X</button>') + html + (this.note ? `<p style="color:#ff8a6a">${this.note}</p>` : '');
    d.classList.remove('hidden');
    const m = this.career!.picked?.model;
    if (this.panel === 'help' && m) { assistPanel($('helps'), this.at.tune, m, () => {}); padPanel($('helps'), this.at.pad); }
    d.scrollTop = was;
    this.buttons();
  }

  private act(what: string, a = '', b = '') {
    const c = this.career!, o = c.car(+a);
    // anything that cannot be undone is asked for twice
    const sure = (id: string) => { if (this.sure === id) { this.sure = ''; return true; } this.sure = id; return false; };
    this.note = '';
    // whatever has been typed for a name counts, whichever button was pressed after it
    const typed = this.panel === 'team' && (document.getElementById('teamName') as HTMLInputElement | null);
    if (typed && teamName(typed.value).trim() !== c.team.name) c.brand({ name: typed.value });
    if (what === 'shut') return this.shut();
    if (what === 'choose') { c.choose(+a); this.stock(); this.show('board'); return; }
    if (what === 'with') this.choice.set(a, +b);
    if (what === 'yard' || what === 'team') return this.show(what);
    if (what === 'enter') return this.enter(c.posters().find((p) => p.id === a)!);
    if (what === 'pick' && o) { c.pick = +a; if (b === 'yard') return this.draw(); return this.show(b === 'help' ? 'help' : 'work'); }
    if (what === 'job' && o) { const [id, how] = b.split('|'); if (!c.work(o, id, how as 'fix' | 'bodge')) this.note = 'Not enough money for that.'; }
    if (what === 'all' && o && !c.fixAll(o)) this.note = 'Not enough money for that.';
    if (what === 'paint' && o) c.repaint(o, b);
    if (what === 'sign') { if (c.sign(a, b as Spot)) this.note = ''; }
    if (what === 'drop' && sure('drop' + a)) c.drop(a);
    if (what === 'trim') c.brand({ trim: a });
    if (what === 'pattern') c.brand({ pattern: a as typeof c.team.pattern });
    if (what === 'number') c.brand({ number: ((c.team.number + +a + 98) % 99) + 1 });
    if (what === 'plain' && o) { o.plain = !c.isPlain(o); c.save(); }
    if (what === 'scrap' && o && sure('scrap' + a)) c.scrap(o);
    if (what === 'buy') { const n = c.buy(+a); if (n) { this.stock(); return this.workOn(n); } }
    if (what === 'site') { this.site = SHOPS.find((q) => q.id === a) ?? null; $('desk').scrollTop = 0; }
    if (what === 'new') { const n = c.buyNew(a); if (n) { this.stock(); return this.workOn(n); } }
    if (what === 'odd') c.buyOdd();
    // (a part, and what it is for: whatever is being worked on)
    const part = partById(a), on = c.picked;
    if (part && on) { if (what === 'part') c.buyPart(part, on); if (what === 'fit') c.fit(part, on); if (what === 'off' && (!part.welded || sure('off' + a))) c.takeOff(on, part); }
    if (part && what === 'sell') c.sellPart(part);
    if (what === 'copy') { const t = $('saveText') as HTMLTextAreaElement; t.select(); void navigator.clipboard?.writeText(t.value).catch(() => {}); this.note = 'Copied. Paste it somewhere safe.'; }
    if (what === 'file') { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([c.text()], { type: 'application/json' })); l.download = `ministry-of-mud-career-week-${c.week}.json`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 5000); }
    if (what === 'load') {
      const got = Career.load(this.at.store, ($('saveText') as HTMLTextAreaElement).value);
      if (!got) this.note = 'That does not look like a career.';
      else if (sure('load')) { this.career = got; got.save(); return got.night ? (this.leave(), this.at.hide(), this.resume()) : this.garage(); }
      else { this.note = 'Press it again to swap this career for that one.'; $('desk').querySelector('p:last-child')?.remove(); const p = document.createElement('p'); p.style.color = '#ff8a6a'; p.textContent = this.note; $('desk').append(p); return; }
    }
    if (what === 'move' && c.move()) { this.garage(); return this.tell(c.room.name, `<p>${c.room.bays.length} bays. Have a walk round.</p>`); }
    if (what === 'again' && sure('again')) { this.wipe(); return this.garage(); }
    this.stock();
    this.draw();
  }

  private enter(p: Poster) {
    const c = this.career!, { car } = this.going(p), drives = car ?? c.loan(p);
    c.enter(p, car);
    this.leave();
    if (p.knockout) new Knockout(this, p, car, drives, this.at.launch, Math.random() * 1e9, this.at.tuned).go();
    else if (p.def) { const def = c.eventOf(p); def.fresh?.(); this.at.launch(def, new Outing(this, p, car, drives, this.at.tuned)); }
    else this.evening().go();
  }
  /** what is being taken to it: the last one asked for, or the best there is, or else a borrowed one */
  private going(p: Poster) { const fit = this.career!.entries(p), key = this.choice.get(p.id); return { fit, car: key === 0 ? null : fit.find((o) => o.key === key) ?? fit[0] ?? null }; }

  private chooseHtml() {
    return `<h2>THREE IN THE YARD</h2><p>Your uncle has left you the keys to a lock-up, £${this.career!.cash} in a biscuit tin and three old bangers. One of them is yours. The scrapyard wants the other two.</p><p>Walk round them if you like: ${this.at.pad.inUse ? 'left stick to walk, right stick to look, D-pad for this list' : 'W A S D and the mouse, or the arrow keys'}. What you see is what you get, dents and all.</p>`
      + this.career!.first().map((o, i) => `<div class="card top"><h3>${o.model.name.toUpperCase()}</h3><small>${o.model.blurb}<br>Frame ${pct(o.damage.chassis)}</small><div class="row"><button class="go" data-do="choose" data-a="${i}">TAKE ${o.model.name.toUpperCase()}</button></div></div>`).join('');
  }
  /** the one that everything has been leading up to, a round at a time */
  private gamesHtml(p: Poster) {
    const c = this.career!, won = c.games ?? [], { fit, car } = this.going(p), last = p.games === GAMES.length - 1;
    const who = [...fit.map((o) => `<button class="${o === car ? 'on' : ''}" data-do="with" data-a="${p.id}" data-b="${o.key}">${o.model.name.toUpperCase()} · FRAME ${pct(o.damage.chassis)}</button>`), `<button class="${car ? '' : 'on'}" data-do="with" data-a="${p.id}" data-b="0">BORROW ${c.loan(p).model.name.toUpperCase()}</button>`].join('');
    return `<div class="card top games"><h3>THE MUD GAMES<i>£${GAMES_PURSE}</i></h3><small>${won.length ? '' : 'You have won everything there is to win, so you may challenge The Minister. Win, and you are The Minister. '}One round in each discipline. The last one decides it, and every round before that is worth ${HEAD_START} seconds at the start of it.${won.length ? '' : ' You come back here between rounds, and nothing else is on until it is over.'}</small><p>${marks(won)}</p><h3>${p.title}<small>Round ${p.games! + 1} of ${GAMES.length}</small></h3><small>${p.blurb} The Minister brings ${p.against!.model.name === 'Right Honourable' ? 'the Right Honourable' : p.against!.model.name}.${last || won.length ? `<br><b>${lead(won)}${last ? '' : ', as it stands'}.</b>` : ''}</small><div class="row">${who}</div><div class="row"><button class="go" data-do="enter" data-a="${p.id}">${won.length ? 'GO' : 'CHALLENGE THE MINISTER'}</button></div></div>`;
  }
  private boardHtml() {
    const c = this.career!;
    if (c.games) return `<h2>THE MUD GAMES</h2><p>Mend what needs mending, then come back for the next one.</p>${this.gamesHtml(c.posters()[0])}`;
    return `<h2>WEEK ${c.week}</h2><p>${c.log.length ? `${c.round === ROUNDS - 1 ? 'Championship week, for double points.' : `Week ${c.round + 1} of ${ROUNDS} in the season.`} One event a week, so pick. What you do not go to, you miss.` : 'One short race to start with. No need to win it, but it pays better if you do.'}</p>`
      + c.posters().map((p, i) => {
        if (p.games !== undefined) return this.gamesHtml(p);
        const { fit, car } = this.going(p), pay = [1, 2, 3, 4, 99].map((n) => `£${c.prize(p, n, !car)}`), win = p.buggy && !c.nights, t = p.disc && c.tables[p.disc], me = t && standings(t, p.disc!).findIndex(([n]) => n === YOU) + 1, scored = t && t.points[YOU];
        const league = !p.disc ? (p.against ? 'A DUEL, NO LEAGUE POINTS' : p.medals ? 'CHALLENGE FOR A MEDAL, NO LEAGUE POINTS' : c.log.length ? 'OPEN EVENT, NO LEAGUE POINTS' : 'LOCAL') : `${TIERS[p.tier]} ${NAMES[p.disc]}${p.program ? ' CHAMPIONSHIP, DOUBLE POINTS' : ''}${scored ? `, YOU ARE ${nth(me as number).toUpperCase()}` : ''}`;
        const who = [...fit.map((o) => `<button class="${o === car ? 'on' : ''}" data-do="with" data-a="${p.id}" data-b="${o.key}">${o.model.name.toUpperCase()} · FRAME ${pct(o.damage.chassis)}</button>`), `<button class="${car ? '' : 'on'}" data-do="with" data-a="${p.id}" data-b="0">BORROW ${c.loan(p).model.name.toUpperCase()} · HALF PAY</button>`].join('');
        return `<div class="card${i ? '' : ' top'}"><h3>${p.title}<i>£${p.purse}</i></h3><small>${league} · ${p.blurb}<br>${p.against ? `Win, and it is yours to keep, with ${pay[0]}. Lose, and it is ${pay[4]} for turning up.` : p.medals ? `Gold pays ${pay[0]}, silver ${pay[1]}, bronze ${pay[2]}, and ${pay[4]} for turning up.${c.medals[p.id] ? ` Your best is ${medalOf(c.medals[p.id]).toLowerCase()}.` : ''}` : `Pays ${pay[0]}, ${pay[1]}, ${pay[2]}, ${pay[3]}, down to ${pay[4]} for turning up.`}${win ? ' <b style="color:#ffd23a">Win it and take home a Gnat buggy.</b>' : ''}</small><div class="row">${who}</div><div class="row"><button class="go" data-do="enter" data-a="${p.id}">GO</button></div></div>`;
      }).join('') + '<p><small>A banger with a broken frame is gone for good, for half its price. You always come home with something running, or somebody lends you a car.</small></p>';
  }
  private workHtml() {
    const c = this.career!, o = c.picked;
    if (!o) return '<h2>WORKSHOP</h2><p>Nothing in the garage to work on. There is always something at the scrapyard, or you can borrow a car for half pay.</p><div class="row"><button class="go" data-do="yard">SHOPS</button></div>' + this.shelfHtml();
    const jobs = homeJobs(o), bill = c.billFor(o), folded = o.damage.chassis <= 0, name = o.model.name.toUpperCase();
    const tabs = c.cars.length > 1 ? `<div class="row" style="margin-bottom:10px">${c.cars.map((q) => `<button class="${q === o ? 'on' : ''}" data-do="pick" data-a="${q.key}">${q.model.name.toUpperCase()}</button>`).join('')}</div>` : '';
    const btn = (id: string, how: 'fix' | 'bodge', f?: { label: string; cost: number }) => (f ? `<button data-do="job" data-a="${o.key}" data-b="${id}|${how}" ${f.cost > c.cash ? 'disabled' : ''}>${f.label} · £${f.cost}</button>` : '');
    return `<h2>${name}</h2>${tabs}<p>${folded ? 'Folded. It is not going anywhere like this.' : `The crew has it running and driving straight, for nothing. What is left makes it easier to wreck, never slower.${isBanger(o.model) ? ' Break the frame and it is gone.' : ''}`}</p>`
      + (jobs.length > 1 ? `<div class="row" style="margin-bottom:10px"><button class="go" data-do="all" data-a="${o.key}" ${bill > c.cash ? 'disabled' : ''}>MAKE IT AS NEW · £${bill}</button></div>` : '')
      + (jobs.length ? jobs.map((j) => `<div class="card"><h3>${j.label}<small>${j.state}</small></h3><small>${j.hint}</small><div class="row">${btn(j.id, 'fix', j.fix)}${btn(j.id, 'bodge', j.bodge)}</div></div>`).join('') : '<div class="card"><h3>As good as new</h3></div>')
      + this.partsHtml(o) + this.shelfHtml(o)
      + `<div class="card"><h3>Paint<small>On the house</small></h3><div class="row">${PAINTS.map((p) => `<button class="swatch ${p === o.paint ? 'on' : ''}" style="background:${p}" aria-label="Paint ${p}" data-do="paint" data-a="${o.key}" data-b="${p}"></button>`).join('')}</div><div class="row"><button data-do="plain" data-a="${o.key}">${c.isPlain(o) ? 'PUT IT IN TEAM COLOURS' : 'LEAVE IT PLAIN'}</button><button data-do="team">TEAM AND SPONSORS</button></div></div>`
      + (c.keeps(o) ? '' : `<div class="row"><button data-do="scrap" data-a="${o.key}">${this.sure === 'scrap' + o.key ? `SURE? ${name} GOES FOR GOOD` : `SELL FOR SCRAP · £${c.scrapValue(o)}`}</button></div>`);
  }
  /** who is paying to be on it, who would like to, and how it is all done up */
  private teamHtml() {
    const c = this.career!, o = c.picked, { team } = c, free = c.places - c.deals.length;
    const signed = SPOTS.map((p) => {
      const d = c.dealOn(p.id);
      if (!d) return '';
      const s = sponsorOf(d.id)!, target = targetOf(s, d.keen), { bonus } = c.offer(s), off = o && !showing(o.model, o.damage, p.id);
      return `<div class="card top">${picture(s.sticker)}<h3>On the ${p.name.toLowerCase()}<i>£${bonus * p.pays}</i></h3><small>${amount(s, d.got)} so far. They want ${target}, and you have ${d.left} ${d.left === 1 ? 'event' : 'events'} left. The £${bonus * p.pays} is for getting there.${off ? `<br><b style="color:#ff8a6a">It has come off ${o.model.name}, so nobody can read it. Put the panel back in the workshop.</b>` : ''}</small><div class="meter"><i style="width:${Math.min(100, (d.got / target) * 100)}%"></i></div><div class="row"><button data-do="drop" data-a="${s.id}">${this.sure === 'drop' + s.id ? `SURE? THEY WILL SULK FOR ${SULK} WEEKS` : 'PEEL IT OFF'}</button></div></div>`;
    }).join('');
    const offers = c.callers.filter((s) => !c.deals.some((d) => d.id === s.id)).map((s) => {
      const f = c.offer(s), buttons = f.weeks ? `<button disabled>NOT TALKING TO YOU FOR ${f.weeks} ${f.weeks === 1 ? 'WEEK' : 'WEEKS'}</button>` : SPOTS.map((p) => `<button data-do="sign" data-a="${s.id}" data-b="${p.id}" ${free > 0 && !c.dealOn(p.id) ? '' : 'disabled'}>${p.name}</button>`).join('');
      return `<div class="card">${picture(s.sticker)}<small>${s.says}<br><b>£${Math.round(f.rate * 10) / 10}</b> for every ${s.one}, and <b>£${f.bonus}</b> for ${amount(s, f.target)} in ${TERM} events.${f.keen ? ' They like you.' : ''}</small><div class="row">${buttons}</div></div>`;
    }).join('');
    const own = ownSticker(team);
    return `<h2>${team.name || 'YOUR TEAM'}</h2>`
      + `<div class="card top"><h3>Colours<small>On everything you own</small></h3><div class="row"><input id="teamName" type="text" maxlength="${LONGEST}" placeholder="TEAM NAME" aria-label="Team name" value="${team.name.replace(/&/g, '&amp;')}" autocomplete="off" spellcheck="false"><button class="go" data-do="name">PAINT IT ON</button></div>`
      + `<div class="row"><button data-do="number" data-a="-1" aria-label="Number down">-</button><b class="number">${team.number}</b><button data-do="number" data-a="1" aria-label="Number up">+</button>${PATTERNS.map((p) => `<button class="${p.id === team.pattern ? 'on' : ''}" data-do="pattern" data-a="${p.id}">${p.name}</button>`).join('')}</div>`
      + `<div class="row">${TRIMS.map((t) => `<button class="swatch ${t === team.trim ? 'on' : ''}" style="background:${t}" aria-label="Second colour ${t}" data-do="trim" data-a="${t}"></button>`).join('')}</div>${own ? `<small>Your name goes on the doors, unless somebody has paid to be there.</small>` : ''}${o && c.isPlain(o) ? `<small>${o.model.name} is being left as it is. That can be changed in the workshop, next to its paint.</small>` : ''}</div>`
      + `<h2>SPONSORS</h2><p>${!c.places ? 'Nobody has heard of you yet. Drive in something first.' : `They pay for what you do in your own cars, never in a borrowed one, and only if their sticker makes it home. Lose the bonnet and you lose whoever was on it. ${c.places === 1 ? 'You can have one for now, two once you have won a banger night or seen out a season, and three from a Regional league up.' : c.places === 2 ? 'You can have two for now, and three from a Regional league up.' : 'You can have three.'}`}</p>`
      + (c.places ? `<p>${SPOTS.map((p) => `<b>${p.name}</b>: ${p.says.toLowerCase()}.`).join('<br>')}</p>` + signed + (offers ? `<h3 class="line">${free > 0 ? 'Would like a word: pick where they go' : 'Waiting for a space'}</h3>${offers}` : '') : '');
  }
  private helpKey() { return this.at.pad.inUse ? this.at.pad.label('create') : 'T'; }
  private helpHtml() {
    const c = this.career!, o = c.picked;
    if (!o) return '<h2>DRIVING HELP</h2><p>Nothing in the garage to set up. In an event, press ' + this.helpKey() + '.</p>';
    const row = c.cars.filter((q) => helps(q.model)).map((q) => `<button class="${q === o ? 'on' : ''}" data-do="pick" data-a="${q.key}" data-b="help">${q.model.name.toUpperCase()}</button>`).join('');
    return `<h2>DRIVING HELP</h2><div class="row" style="margin-bottom:10px">${row}</div><div id="helps"></div><p>Press ${this.helpKey()} in the middle of an event to change it there.</p>`;
  }
  /** the slots of one vehicle and what is in them */
  private partsHtml(o: Owned) {
    const c = this.career!, family = familyOf(o.model);
    if (!family) return '';
    const row = (label: string, p: Part | undefined, graded: boolean) => `<div class="slot"><b>${label}</b><span>${graded ? `<i class="pips">${[1, 2, 3].map((n) => (n <= (p?.grade ?? 0) ? '&#9632;' : '&#9633;')).join('')}</i> ` : ''}${p ? p.name : '<em>as standard</em>'}</span>${p ? `<button data-do="off" data-a="${p.id}">${p.welded ? (this.sure === 'off' + p.id ? 'SURE? IT IS SCRAP' : 'CUT IT OUT') : 'TAKE OFF'}</button>` : ''}</div>`;
    const { slots } = FAMILIES[family], better = slots.filter((s) => s.graded), rest = slots.filter((s) => !s.graded && c.on(o, s.id));
    return `<div class="card top"><h3>Parts<small>${better.filter((s) => c.on(o, s.id)).length} of ${better.length} upgraded</small></h3>${[...better, ...rest].map((s) => row(s.label, c.on(o, s.id), s.graded)).join('')}<div class="row"><button class="go" data-do="yard">BUY PARTS</button></div></div>`;
  }
  /** what is lying about, and whether it would go on this one */
  private shelfHtml(o?: Owned) {
    const c = this.career!;
    if (!c.shelf.length) return '';
    return `<div class="card"><h3>On the shelf</h3>${[...new Set(c.shelf)].map((p) => { const n = c.shelf.filter((q) => q === p).length; return `<div class="slot"><b>${p.name}${n > 1 ? ` x${n}` : ''}</b><span>${p.grade ? `Grade ${p.grade}, ` : ''}${FAMILIES[p.family].name}</span>${o && fits(p, o.model) ? `<button data-do="fit" data-a="${p.id}" ${c.on(o, p.slot) === p ? 'disabled' : ''}>FIT</button>` : ''}<button data-do="sell" data-a="${p.id}">SELL · £${Math.round(p.cost / 10) * 5}</button></div>`; }).join('')}</div>`;
  }

  /** the computer: a row of bookmarks, and whichever site is open */
  private yardHtml() {
    const site = this.site, tab = (id: string, name: string) => `<button class="${(site?.id ?? 'yard') === id ? 'on' : ''}" data-do="site" data-a="${id}">${name}</button>`;
    return `<h2>SHOPS</h2><div class="browser"><div class="marks">${tab('yard', 'Scrapyard')}${SHOPS.map((s) => tab(s.id, s.name)).join('')}</div><div class="address">http://${site?.address ?? 'members.freewebspace.mud/~tranter/index2'}</div><div class="site ${site?.look ?? 'yard'}">${site ? this.shopHtml(site) : this.scrapHtml()}</div></div>`;
  }
  private shopHtml(s: Shop) {
    const c = this.career!, o = c.picked, family = s.parts[0].family, can = o && fits(s.parts[0], o.model);
    const mine = c.cars.filter((q) => fits(s.parts[0], q.model)), forIt = mine.length ? `<div class="row">${mine.map((q) => `<button class="${q === o ? 'on' : ''}" data-do="pick" data-a="${q.key}" data-b="yard">FOR ${q.model.name.toUpperCase()}</button>`).join('')}</div>` : `<p><b>You have nothing these fit. They are for ${FAMILIES[family].name}.</b></p>`;
    const item = (p: Part) => {
      const has = can && c.on(o, p.slot) === p, spare = c.shelf.includes(p), lock = c.locked(p);
      const b = has ? '<button disabled>FITTED</button>' : !can ? '' : spare ? `<button class="go" data-do="fit" data-a="${p.id}">FIT THE ONE ON THE SHELF</button>` : lock ? '<button disabled>WIN A BANGER NIGHT FIRST</button>' : `<button class="go" data-do="part" data-a="${p.id}" ${p.cost > c.cash ? 'disabled' : ''}>BUY AND FIT</button>`;
      return `<div class="item"><div><b>${p.name}</b><i>£${p.cost}</i></div><small>${p.grade ? `<span class="pips">${'&#9632;'.repeat(p.grade)}${'&#9633;'.repeat(3 - p.grade)}</span> ` : ''}${p.hint}${p.welded ? ' It stays with the car if you lose it.' : ''}</small>${b}</div>`;
    };
    return `<h3>${s.name}</h3><p>${s.line}</p>${forIt}`
      + FAMILIES[family].slots.filter((q) => s.parts.some((p) => p.slot === q.id)).map((q) => `<h4>${q.label}</h4>${s.parts.filter((p) => p.slot === q.id).map(item).join('')}`).join('')
      + `<h4>New vehicles</h4>${c.full ? '<p><b>Your garage is full.</b></p>' : ''}${s.sells.map((v) => `<div class="item"><div><b><span style="color:${v.paint}">&#9632;</span> ${v.model.name}</b><i>£${v.price}</i></div><small>${v.model.blurb} Brand new.</small><button class="go" data-do="new" data-a="${v.model.id}" ${c.full || v.price > c.cash ? 'disabled' : ''}>BUY</button></div>`).join('')}`;
  }
  private scrapHtml() {
    const c = this.career!, odd = c.oddPart();
    return `<h3>Tranter's Scrapyard</h3><p>New stock every week. Sold as seen, no refunds, mind the dog. You are visitor number ${4100 + c.week * 7}.${c.full ? '<br><b>Your garage is full. Something has to go before anything comes in.</b>' : ''}</p>`
      + c.lot().map(({ car: o, sold }, i) => `<div class="item"><div><b><span style="color:${o.paint}">&#9632;</span> ${o.model.name}</b><i>£${o.worth}</i></div><small>${o.model.blurb}<br>Frame ${pct(o.damage.chassis)} · making it as new would be £${c.billFor(o)} more</small><button class="go" data-do="buy" data-a="${i}" ${sold || c.full || o.worth > c.cash ? 'disabled' : ''}>${sold ? 'SOLD' : 'BUY'}</button></div>`).join('')
      + `<h4>Off a wreck this week</h4><div class="item"><div><b>${odd.part.name}</b><i>£${odd.cost}</i></div><small><span class="pips">${'&#9632;'.repeat(odd.part.grade!)}${'&#9633;'.repeat(3 - odd.part.grade!)}</span> For ${FAMILIES[odd.part.family].name}. ${odd.part.hint} £${odd.part.cost} new. Do not ask. It goes on your shelf.</small><button class="go" data-do="odd" ${odd.sold || odd.cost > c.cash ? 'disabled' : ''}>${odd.sold ? 'SOLD' : 'BUY'}</button></div>`;
  }
  private papersHtml() {
    const c = this.career!;
    return `<h2>${c.rank}</h2><p>${c.nights ? 'Winner of a banger night.' : 'Win a banger night to be taken seriously.'} ${c.wins} ${c.wins === 1 ? 'win' : 'wins'} from ${c.log.length} ${c.log.length === 1 ? 'event' : 'events'}.</p>`
      + (c.log.length ? `<table>${[...c.log].reverse().slice(0, 8).map((l) => `<tr><td>Week ${l.week}</td><td>${l.what}</td><td>${l.medal ? medalOf(l.place) : nth(l.place)}</td><td>£${l.prize}</td></tr>`).join('')}</table>` : '')
      + (c.bigger ? `<div class="card"><h3>A bigger place<small>£${c.bigger.cost}</small></h3><small>${c.room.bays.length} bays now, ${c.bigger.plan.bays.length} there. Everything comes with you.</small><div class="row"><button data-do="move" ${c.bigger.cost > c.cash ? 'disabled' : ''}>MOVE IN</button></div></div>` : '')
      + `<div class="card"><h3>Your save</h3><small>${this.kept ? 'It saves itself after everything you do, in this browser. For safe keeping, or to move it to another one, copy this text. To bring one back, paste it in here and press LOAD.' : '<b style="color:#ff8a6a">This browser is not keeping saves, so copy this before you close the page.</b>'}</small><textarea id="saveText" spellcheck="false" aria-label="Save">${c.text().replace(/&/g, '&amp;')}</textarea><div class="row"><button data-do="copy">COPY</button>${window.top === window ? '<button data-do="file">KEEP A FILE</button>' : ''}<button data-do="load">LOAD</button></div></div>`
      + `<div class="card"><h3>Reset career</h3><small>Back to week 1 with three bangers to choose from. Your driving help stays as you set it.</small><div class="row"><button class="${this.sure === 'again' ? 'go' : ''}" data-do="again">${this.sure === 'again' ? 'SURE? IT ALL GOES' : 'RESET CAREER'}</button></div></div>`;
  }
}
