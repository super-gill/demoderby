import { FREE, PITCHES, pitchAt } from '../../sim/campsite';
import { Car } from '../../sim/car';
import type { Rng } from '../../sim/vec';
import { BIG_CARAVAN, CARAVANS, TANK, CARAVAN } from '../../sim/data';
import { bigJump } from '../../sim/arena';
import { inPool } from '../../sim/pool';
import type { EventRules, JumpTry } from '../../sim/events';
import { poseOf } from '../../sim/pose';
import type { World } from '../../sim/world';
import { DERBY } from './derby';
import { EventDef, RED, Run, WHITE, YELLOW } from './event';
import { drive } from './drive';
import { BIG_JUMP, jumpOver } from './jump';
import { CAMPSITE, CRUSH, EIGHT, JUMP, LOOP, PIT_BOWL, PROVING, Place, QUARRY, RALLY, RATTLESNAKE } from './places';
import { race } from './race';
import { fmtLap, headline, row } from './results';
import { bring } from './start';

/** 1 to 3, as places are. Anything after that goes home without */
export const MEDALS = ['GOLD', 'SILVER', 'BRONZE'], NONE = 4;
/** what it takes: gold, silver, bronze */
type Marks = [gold: number, silver: number, bronze: number];
const COLOR = [YELLOW, '#d8dde2', '#d08a4e'], short = (t: number) => (t < 60 ? `${t.toFixed(1)}s` : fmtLap(t).slice(0, -1));
/** the best medal that `t` is quick enough for */
const under = (t: number, marks: Marks) => { const i = marks.findIndex((m) => t <= m); return i < 0 ? NONE : i + 1; };

/** You against a clock. The world steps it, and what it is worth so far is always there to be asked for */
abstract class Challenge implements EventRules {
  done = false;
  medal = NONE;
  /** what to say next, and in what colour */
  news: [text: string, color: string][] = [];
  constructor(protected w: World, protected me: Car) {}
  abstract step(dt: number): void;
  abstract board(): { title: string; right: string; rows: string[] };
  /** for the results: what was measured, and how it came out */
  abstract outcome(): [string, string];
  protected won(m: number, how = '') { if (m >= this.medal) return; this.medal = m; this.news.push([`${MEDALS[m - 1]}${how}`, COLOR[m - 1]]); }
}

/** still running after so many seconds, with everybody else trying to stop it */
class Survive extends Challenge {
  private marks: Marks;
  /** `hunted`: by something slow, where staying out of its way is the whole idea */
  constructor(w: World, me: Car, marks: Marks, private hunted = false) { super(w, me); this.marks = marks; }
  step() {
    const { w, me, marks } = this;
    if (this.hunted) for (const c of w.cars) c.sinceCarHit = 0;
    // nobody left to be afraid of
    if (!me.wrecked) this.won(w.alive.length < 2 ? 1 : NONE - marks.filter((m) => w.time >= m).length);
    this.done = me.wrecked || this.medal === 1;
  }
  private get lasted() { return this.me.wrecked ? this.me.wreckedAt : this.w.time; }
  board() { return { title: short(this.lasted), right: this.medal < NONE ? MEDALS[this.medal - 1] : '', rows: this.marks.map((m, i) => `${MEDALS[i]} at ${m} seconds`) }; }
  outcome(): [string, string] { return ['Lasted', short(this.lasted)]; }
}

/** round and home before the clock says so */
class Beat extends Challenge {
  constructor(w: World, me: Car, private marks: Marks) { super(w, me); }
  step() {
    const { me, w, marks } = this;
    if (me.finished) { this.won(under(me.finishTime, marks)); this.done = true; }
    else if (me.wrecked) this.done = true;
    else if (w.time > marks[2]) { this.done = true; this.news.push(['OUT OF TIME', RED]); }
  }
  private get time() { return this.me.finished ? this.me.finishTime : this.w.time; }
  board() { return { title: short(this.time), right: this.me.finished ? 'HOME' : `LAP ${Math.min(this.me.laps + 1, this.w.raceLaps)}/${this.w.raceLaps}`, rows: this.marks.map((m, i) => `${this.time > m ? 'gone: ' : ''}${MEDALS[i]} ${short(m)}`) }; }
  outcome(): [string, string] { return ['Time', this.me.finished ? fmtLap(this.me.finishTime) : 'Not home']; }
}

/** one lap of somewhere in sections, of which the best is what counts */
class Hunt extends Challenge {
  private now = -1; private began = 0;
  private times: (number | null)[]; private best = '';
  /** `gold`: what each section has to be done in, s. Silver and bronze are so much slower */
  constructor(w: World, me: Car, private gold: number[], private slack: [number, number]) { super(w, me); this.times = gold.map(() => null); }
  private marks(i: number): Marks { return [this.gold[i], this.gold[i] * this.slack[0], this.gold[i] * this.slack[1]]; }
  step() {
    const { w, me, times } = this, s = w.arena.sections!, n = w.arena.centerline!.length;
    if (me.wrecked) { this.done = true; return; }
    let at = 0;
    s.forEach((q, j) => { if (me.trackIdx >= q.from) at = j; });
    if (this.now < 0) { if (at === 0 && me.trackIdx < n * 0.1 && w.progress(me) >= 0) { this.now = 0; this.began = w.time; } return; }
    // (still on it, or gone backwards)
    if (at !== (this.now + 1) % s.length) return;
    const time = (times[this.now] = w.time - this.began), m = under(time, this.marks(this.now)), { name } = s[this.now];
    if (m < this.medal) this.best = name;
    this.won(m, `: ${name}`);
    if (m === NONE) this.news.push([`${name} ${short(time)}: ${short(time - this.marks(this.now)[2])} too slow`, WHITE]);
    this.now = at; this.began = w.time;
    if (at === 0 || this.medal === 1) this.done = true;
  }
  board() {
    const i = Math.max(0, this.now), m = this.marks(i);
    return { title: this.now < 0 ? 'READY' : short(this.w.time - this.began), right: this.medal < NONE ? MEDALS[this.medal - 1] : '',
      rows: [`${this.w.arena.sections![i].name}: gold ${short(m[0])}, bronze ${short(m[2])}`, ...this.times.flatMap((t, j) => (t === null ? [] : `${this.w.arena.sections![j].name} ${short(t)}${under(t, this.marks(j)) < NONE ? ' ' + MEDALS[under(t, this.marks(j)) - 1] : ''}`))] };
  }
  outcome(): [string, string] { return ['Best section', this.best || 'None']; }
}

/** up on two side wheels, all at once: the longest go is the one that counts */
class OnEdge extends Challenge {
  best = 0; private now = 0; private gap = 0;
  /** with no `marks` there is no being good enough: it is the longest in the time there is */
  constructor(w: World, me: Car, private marks: Marks | [], private secs: number) { super(w, me); }
  step(dt: number) {
    const { me, w, marks } = this, [fl, fr, rl, rr] = poseOf(me).load, up = me.air === 0 && me.speed > 1 && Math.abs(me.roll) > 0.35 && !poseOf(me).settled && fl + fr + rl + rr > 0 && (fl + rl === 0 || fr + rr === 0);
    if (up) { this.now += dt; this.gap = 0; } else if ((this.gap += dt) > 0.3) this.now = 0;
    this.best = Math.max(this.best, this.now);
    if (marks.length) this.won(NONE - marks.filter((m) => this.best >= m).length);
    this.done = me.wrecked || this.medal === 1 || (w.time >= this.secs && !up);
  }
  board() { return { title: `${this.now.toFixed(1)}s`, right: `${Math.max(0, Math.ceil(this.secs - this.w.time))} left`, rows: [`Best ${this.best.toFixed(1)}s`, ...this.marks.map((m, i) => `${MEDALS[i]} for ${m} seconds`)] }; }
  outcome(): [string, string] { return ['Longest on two wheels', `${this.best.toFixed(1)}s`]; }
}

/** round and home with a caravan, and what is still in it at the end is what counts */
class Crockery extends Challenge {
  constructor(w: World, me: Car, private marks: Marks) { super(w, me); }
  private get left() { const t = this.me.towing; return t ? t.model.trailer!.aboard.length - t.damage.spilt : 0; }
  step() {
    const { me, marks } = this;
    if (me.finished) this.won(NONE - marks.filter((m) => this.left >= m).length);
    else if (!me.wrecked && !me.towing) this.news.push(['THERE GOES THE LOT', RED]);
    this.done = me.finished || me.wrecked || !me.towing;
  }
  board() { return { title: `${this.left} left`, right: this.me.finished ? 'HOME' : `LAP ${Math.min(this.me.laps + 1, this.w.raceLaps)}/${this.w.raceLaps}`, rows: this.marks.map((m, i) => `${this.left < m ? 'gone: ' : ''}${MEDALS[i]} for ${m} things`) }; }
  outcome(): [string, string] { return ['Still in the caravan', `${this.left}`]; }
}

/** a caravan backed on to its pitch, against the clock. What belongs to the neighbours costs time */
class Pitched extends Challenge {
  private still = 0; private hit = new Set<Car>(); private stopped = 0;
  constructor(w: World, me: Car, private marks: Marks) { super(w, me); }
  private get time() { return (this.stopped || this.w.time) + this.hit.size * RUDE; }
  step(dt: number) {
    const { w, me, marks } = this, t = me.towing, at = pitchAt(FREE);
    for (const c of w.cars) if (c.scrap && !this.hit.has(c) && w.time > 1 && c.speed > 0.5) { this.hit.add(c); this.news.push([`${c.name.toUpperCase()} SAW THAT: +${RUDE} SECONDS`, RED]); }
    if (!t || me.wrecked) { this.done = true; if (!t) this.news.push(['NOTHING LEFT TO PARK', RED]); return; }
    // in the middle of it, square to it, nose out, and staying there
    const F = { x: Math.cos(t.angle), y: Math.sin(t.angle) }, inside = Math.abs(t.pos.x - at.x) < 1.6 && t.pos.y > at.y - 2 && F.y < -0.965 && t.speed < 0.4;
    this.still = inside ? this.still + dt : 0;
    if (this.still > 0.7) { this.stopped = w.time; this.won(under(this.time, marks)); this.done = true; }
    else if (this.time > marks[2]) { this.done = true; this.news.push(['OUT OF TIME', RED]); }
  }
  board() { return { title: short(this.time), right: this.stopped ? 'PITCHED' : this.still ? 'HOLD IT THERE' : '', rows: this.marks.map((m, i) => `${this.time > m ? 'gone: ' : ''}${MEDALS[i]} ${short(m)}`) }; }
  outcome(): [string, string] { return ['Time', this.stopped ? short(this.time) : 'Still in the road']; }
}
/** s for driving into somebody else's caravan */
const RUDE = 5;

/** cars flattened: all there are against the clock, or as many as there is time for */
export class Flatten extends Challenge {
  private stopped = 0;
  /** with no `marks` it goes on for `secs`. With them, until the last one is flat or it is too late for a medal */
  constructor(w: World, me: Car, private marks: Marks | [], private secs: number) { super(w, me); }
  private get scrap() { return this.w.cars.filter((c) => c.scrap); }
  get flat() { return this.scrap.filter((c) => c.damage.squash?.flat).length; }
  private get left() { return this.scrap.length - this.flat; }
  step() {
    const { w, me, marks, secs } = this;
    if (!this.left) { this.stopped = w.time; if (marks.length) this.won(under(w.time, marks as Marks)); }
    this.done = me.wrecked || !this.left || w.time >= secs;
    if (this.done && marks.length && this.left) this.news.push([`${this.left} STILL STANDING`, RED]);
  }
  board() {
    const { w, marks, secs } = this;
    return { title: `${this.flat} flat`, right: marks.length ? short(this.stopped || w.time) : `${Math.max(0, Math.ceil(secs - w.time))} left`, rows: marks.length ? [`${this.left} to go`, ...marks.map((m, i) => `${w.time > m ? 'gone: ' : ''}${MEDALS[i]} ${short(m)}`)] : [`${this.left} still standing`] };
  }
  outcome(): [string, string] { return this.marks.length && this.stopped ? ['Time', short(this.stopped)] : ['Flattened', `${this.flat} of ${this.scrap.length}`]; }
}

/** the first water on the course, and how fast it was crossed. There is a line at each side and nobody minds about the rest */
export class Skim extends Challenge {
  best = 0; private inIt = false;
  constructor(w: World, me: Car, private marks: Marks | []) { super(w, me); }
  step() {
    const { w, me, marks } = this, q = w.arena.pools!.find((p) => p.of === 'water')!, wet = inPool(q, me.pos.x, me.pos.y), kmh = me.speed * 3.6;
    // what it leaves with is what it gets: going in fast and stopping is only getting wet
    if (this.inIt && !wet) { this.best = kmh; if (marks.length) this.won(NONE - marks.filter((m) => kmh >= m).length); this.done = true; }
    this.inIt = wet;
    if (me.wrecked || w.time > 60) this.done = true;
  }
  board() { return { title: `${Math.round(this.best || this.me.speed * 3.6)} km/h`, right: this.best ? 'ACROSS' : this.inIt ? 'IN IT' : '', rows: this.marks.map((m, i) => `${MEDALS[i]} at ${m} km/h`) }; }
  outcome(): [string, string] { return ['Out the other side at', this.best ? `${Math.round(this.best)} km/h` : 'Still in there']; }
}

const rules = (run: Run) => run.w.event as Challenge;
/** what they all have in common. `takes` is what has to be done, on the board and as it starts */
const challenge = (base: EventDef, id: string, label: string, takes: string, make: (w: World, me: Car) => Challenge): EventDef => ({
  ...base, id, label, spectate: false,
  setup: ({ w, me }) => { w.event = make(w, me); },
  intro: ({ say }) => say.push(takes, YELLOW),
  // there is no winning it, only being good enough
  news: (e) => e.t === 'finish',
  tick: (run) => { const c = rules(run); for (const [text, color] of c.news.splice(0)) { run.say.push(text, color); if (color !== WHITE) run.say.flash(text.split(':')[0], 1.6, color); } },
  medal: (run) => (run.me.left ? NONE : rules(run).medal),
  results: (run) => {
    const c = rules(run), won = MEDALS[c.medal - 1], [what, much] = c.outcome();
    return { title: won ? `${won}!` : run.me.wrecked ? 'WRECKED OUT' : 'NO MEDAL THIS TIME', table: headline(what, much) + c.board().rows.map((r) => row('', r, '')).join(''), again: c.medal === 1 ? 'DO IT AGAIN' : 'TRY AGAIN' };
  },
});
/** a course to yourself */
const alone = (at: Place, laps: number): EventDef => ({ ...race(at), laps, rivals: undefined, hint: 'R back on track · T tune · Esc menu' });

/** Two minutes in The Pit */
export const TWO_MINUTES = challenge({ ...DERBY, arena: PIT_BOWL.arena } as EventDef, 'twominutes', 'TWO MINUTES', 'STAY RUNNING FOR TWO MINUTES. HIDING DOES NOT WORK', (w, me) => new Survive(w, me, [120, 75, 40]));

const three = challenge(alone(EIGHT, 2), 'getmehome', 'GET ME HOME', 'TWO LAPS ON THREE WHEELS. THE FOURTH IS IN THE BOOT', (w, me) => new Beat(w, me, [60, 67, 80]));
/** Round the figure 8 with a front wheel missing */
export const GET_ME_HOME: EventDef = {
  ...three,
  setup: (run) => { const { damage } = run.me; if (damage.wheels.length > 2) { damage.wheelOff[1] = true; damage.updateCrush(); run.me.applyHandling(); } three.setup!(run); },
};
/** The desert loop, with nobody in the way */
export const EGG_TIMER = challenge(alone(LOOP, 2), 'eggtimer', 'EGG TIMER', 'TWO LAPS OF THE DESERT AGAINST THE CLOCK', (w, me) => new Beat(w, me, [98, 107, 120]));
/** Any one section of Rattlesnake Run */
export const SECTION_HUNTER = challenge(alone(RATTLESNAKE, 1), 'sectionhunter', 'SECTION HUNTER', 'ONE LAP, SIX SECTIONS. YOUR BEST ONE IS THE ONE THAT COUNTS', (w, me) => new Hunt(w, me, [19.8, 16.4, 24, 20.4, 20.8, 25.8], [1.05, 1.15]));

/** The Pit, with tanks in it */
export const BERYLS_COMING = challenge({ ...DERBY, arena: PIT_BOWL.arena, id: '', label: '', rivals: { count: 2, models: [TANK], driver: () => ({ skill: 0.9, aggression: 1 }), level: 1 } }, 'berylscoming', "BERYL'S COMING", 'THERE ARE TWO OF HER. KEEP MOVING', (w, me) => new Survive(w, me, [75, 50, 25], true));
/** Rattlesnake Run, once round */
export const RATTLE_TRIAL = challenge(alone(RATTLESNAKE, 1), 'rattletrial', 'SNAKE CHARMER', 'ONE LAP OF RATTLESNAKE RUN AGAINST THE CLOCK', (w, me) => new Beat(w, me, [130, 138, 155]));

const EDGE_YARD: EventDef = { ...drive(CRUSH, true), reset: 'start', hint: 'R rights it once it stops, or back to the start if stuck · T tune · Z/X zoom · Esc menu' };
/** The Crush Yard, on two of the four wheels */
export const ON_EDGE = challenge(EDGE_YARD, 'onedge', 'HALF A TRUCK', 'ONE SIDE UP A RAMP, THEN KEEP YOUR FOOT DOWN AND THE WHEEL STRAIGHT', (w, me) => new OnEdge(w, me, [10, 6, 3], 90));
/** The same with somebody to beat: a minute of it, and the longest anybody stays up is what counts. Nobody is brought down by the bell */
export const TIPTOE: EventDef = {
  ...challenge(EDGE_YARD, 'tiptoe', 'ON TIPTOE', 'A MINUTE TO STAY UP ON TWO SIDE WHEELS FOR AS LONG AS YOU CAN', (w, me) => new OnEdge(w, me, [], 60)),
  medal: undefined,
  judged: {
    what: 'On two wheels', mine: (run) => (rules(run) as OnEdge).best, say: (n) => `${n.toFixed(1)}s`,
    theirs: (skill, rng) => Math.max(0, 0.5 + 8 * skill * skill + (rng.next() + rng.next() - 1) * 4),
  },
  results: (run) => { const c = rules(run); return { title: run.me.wrecked ? 'BROKE IT' : "TIME'S UP", table: headline(...c.outcome()) }; },
};

const crockery = challenge({ ...race(EIGHT), laps: 2, rivals: { count: 7, level: 0.7, playerSlot: 7 }, hint: 'R back on track · T tune · Esc menu' }, 'crockery', 'MIND THE CROCKERY', 'TWO LAPS WITH A CARAVAN ON. WHAT IS STILL IN IT IS WHAT COUNTS', (w, me) => new Crockery(w, me, [12, 9, 5]));
/** The figure 8 with somebody's home on the back, and nobody else has one */
export const CROCKERY: EventDef = { ...crockery, setup: (run) => { bring(run.w, run.me, CARAVAN); crockery.setup!(run); } };
const NEIGHBOURS = ['Mr Prendergast', 'Mrs Ogle', 'The Hendersons', 'Uncle Clive', 'The Dawkins family', 'Miss Tibbs', 'Colonel Strang'];
const pitched = challenge({ ...drive(CAMPSITE, true), tow: CARAVAN, one: undefined, reset: 'start', wreckedHint: undefined, hint: 'S to back up · R back to the gate if stuck · T tune · Z/X zoom · Esc menu' }, 'pitched', 'PITCH PERFECT', 'BACK IT ON TO THE PITCH WITH THE LINE ACROSS. DO NOT TOUCH THE NEIGHBOURS', (w, me) => new Pitched(w, me, [40, 65, 120]));
/** The Campsite, and one pitch left */
export const PITCHED: EventDef = {
  ...pitched,
  setup: (run) => {
    let k = 0;
    for (let i = 0; i < PITCHES; i++) if (i !== FREE) {
      const c = new Car(CARAVANS[i % CARAVANS.length], NEIGHBOURS[k], ['#c9d4c0', '#d8c9a8', '#b9c8d6'][k % 3], 10 + k++, { x: pitchAt(i).x, y: pitchAt(i).y + 0.5 }, -Math.PI / 2);
      c.scrap = true;
      run.w.cars.push(c);
    }
    pitched.setup!(run);
  },
};
/** Two laps of the rallycross with the long one on, and a boat that will not wait */
export const FERRY = challenge({ ...alone(RALLY, 2), tow: BIG_CARAVAN }, 'ferry', 'THE LAST FERRY', 'TWO LAPS WITH SIX METRES OF CARAVAN, AND IT SAILS ON TIME', (w, me) => new Beat(w, me, [74, 81, 95]));

/** what they have in common, done one at a time with everybody's scores beside each other */
const inTurn = (def: EventDef, what: string, mine: (c: Challenge) => number, say: (n: number) => string, theirs: (skill: number, rng: Rng) => number): EventDef => ({
  ...def, medal: undefined, judged: { what, mine: (run) => mine(rules(run)), say, theirs },
  results: (run) => { const c = rules(run); return { title: run.me.wrecked ? 'BROKE IT' : "THAT'S IT", table: headline(...c.outcome()) }; },
});
/** two throws of a dice, from -1 to 1 and mostly in the middle */
const luck = (rng: Rng) => rng.next() + rng.next() - 1;

/** The Crush Yard, and everything in it flat */
export const UP_AND_OVER = challenge(EDGE_YARD, 'upandover', 'UP AND OVER', 'NINETEEN CARS. LEAVE NONE OF THEM STANDING', (w, me) => new Flatten(w, me, [75, 95, 130], 130));
/** the same for a league: so long, and as many as you can */
export const SCRAP_METAL = inTurn(challenge(EDGE_YARD, 'scrapmetal', 'SCRAP METAL', 'FORTY SECONDS. FLATTEN AS MANY AS YOU CAN', (w, me) => new Flatten(w, me, [], 40)), 'Flattened', (c) => (c as Flatten).flat, (n) => String(n), (skill, rng) => Math.round(Math.max(1, Math.min(19, 3 + 8 * skill * skill + 2 * luck(rng)))));

const POND: EventDef = { ...drive(PROVING, true), one: undefined, reset: 'start', wreckedHint: undefined, hint: 'R back to the start if stuck · T tune · Z/X zoom · Esc menu' };
/** Straight across the Mill Pond, and how fast it comes out is what counts */
export const MILL_POND = challenge(POND, 'millpond', 'FLAT OUT ACROSS THE MILL POND', 'STRAIGHT AHEAD AND DO NOT LIFT. YOUR SPEED AS YOU LEAVE THE WATER IS WHAT COUNTS', (w, me) => new Skim(w, me, [70, 64, 55]));
export const SKIMMING = inTurn(challenge(POND, 'skimming', 'SKIMMING STONES', 'STRAIGHT ACROSS THE POND. YOUR SPEED AS YOU LEAVE THE WATER IS WHAT COUNTS', (w, me) => new Skim(w, me, [])), 'Off the water at', (c) => (c as Skim).best, (n) => `${n.toFixed(1)} km/h`, (skill, rng) => 50 + 22 * skill + 4 * luck(rng));
/** Two laps of the sand quarry in something on tracks */
export const TRACK_RECORD = challenge(alone(QUARRY, 2), 'trackrecord', 'TRACK RECORD', 'TWO LAPS OF THE SAND QUARRY AGAINST THE CLOCK', (w, me) => new Beat(w, me, [82, 88, 100]));

const TRIES = 3;
/** how many have been and gone, and which one this is */
let tries = 0, nth = 1;
/** The big jump, eight cars, and three goes at it. The sooner the better */
export const CLEAR_EIGHT: EventDef = {
  ...BIG_JUMP, id: 'cleareight', label: 'CLEAR EIGHT', arena: () => bigJump(8, 1, 1), judged: undefined,
  fresh: () => { tries = 0; },
  setup: ({ w, me }) => { nth = tries + 1; w.event = jumpOver(w, me, 8); w.countdown = 1; },
  intro: ({ say }) => say.push(`8 CARS. ${tries ? `${TRIES - tries} ${TRIES - tries === 1 ? 'GO' : 'GOES'} LEFT` : 'THREE GOES AT IT, GOLD FOR DOING IT FIRST TIME'}`, YELLOW),
  medal: ({ w, me }) => (!me.left && (w.event as JumpTry).result?.clear ? nth : NONE),
  results: (run) => {
    const { w, me } = run, r = (w.event as JumpTry).result, m = MEDALS[CLEAR_EIGHT.medal!(run) - 1];
    if (!r?.clear && !me.left && !me.wrecked && nth < TRIES) { tries++; return 'again'; }
    tries = 0;
    return { title: m ? `${m}!` : me.wrecked ? 'BROKE IT' : 'NO MEDAL THIS TIME', table: headline(m ? 'Cleared on go' : 'Goes', nth) + (r ? row('', 'Last jump', `${r.dist.toFixed(0)} m`) : ''), again: nth === 1 && m ? 'DO IT AGAIN' : 'TRY AGAIN' };
  },
};

/** and where each is held */
export const CHALLENGES: { def: EventDef; at: Place; blurb: string }[] = [
  { def: TWO_MINUTES, at: PIT_BOWL, blurb: 'Stay running that long with everybody after you' },
  { def: GET_ME_HOME, at: EIGHT, blurb: 'Two laps against the clock with a front wheel missing' },
  { def: EGG_TIMER, at: LOOP, blurb: 'Two laps against the clock, on your own' },
  { def: SECTION_HUNTER, at: RATTLESNAKE, blurb: 'One lap, and only your best section counts' },
  { def: BERYLS_COMING, at: PIT_BOWL, blurb: 'Two tanks want a word. Stay running' },
  { def: CLEAR_EIGHT, at: JUMP, blurb: 'Eight cars, three goes' },
  { def: ON_EDGE, at: CRUSH, blurb: 'Stay up on two side wheels' },
  { def: RATTLE_TRIAL, at: RATTLESNAKE, blurb: 'One lap against the clock, on your own' },
  { def: CROCKERY, at: EIGHT, blurb: 'Two laps with a caravan on. Keep the furniture in it' },
  { def: PITCHED, at: CAMPSITE, blurb: 'Back a caravan on to the last pitch' },
  { def: UP_AND_OVER, at: CRUSH, blurb: 'Nineteen cars, and none of them left standing' },
  { def: MILL_POND, at: PROVING, blurb: 'How fast can you leave the water at the far side?' },
  { def: TRACK_RECORD, at: QUARRY, blurb: 'Two laps against the clock, on your own' },
  { def: FERRY, at: RALLY, blurb: 'Two laps against the clock with six metres of caravan' },
];
