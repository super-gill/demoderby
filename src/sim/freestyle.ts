import { humpAt } from './arena';
import type { Car } from './car';
import type { World } from './world';

/** What every trick is worth. All of it is meant to be fiddled with. */
export const TRICKS = {
  /** points for a second in the air; longer flights are worth more per second */
  air: 130, airPower: 1.6, minAir: 0.7,
  backflip: 1000, frontflip: 1200, roll: 1500,
  /** per second, growing the longer it is held */
  wheelie: 130, noseStand: 260, twoWheels: 280, holdGrowth: 0.25, minHold: 0.7,
  /** seconds after which the crowd has seen enough of a balance, and what each second earns from then on */
  holdPeak: 4, holdAfter: 0.35,
  /** per full turn */
  donut: 160,
  save: 600,
  /** dug in, went right over off the ground and drove away: paid instead of a save, half as much again for each extra turn */
  crashFlip: 1500,
  flatten: 200, flattenBig: 450,
  /** the first time over each obstacle, and for getting round the lot */
  fresh: 150, fullHouse: 1500,
  /** share paid for a flight that ends in a heap */
  crashShare: 0.4,
  /** how much a trick is still worth each time it is repeated in one run */
  repeats: [1, 0.8, 0.6, 0.45, 0.35, 0.25],
  /** seconds to start something else before a combo lapses, what each different trick adds, and the most it reaches */
  comboWindow: 3.5, comboStep: 0.5, comboMax: 4,
};

const TAU = Math.PI * 2;
/** seconds on its wheels before a landing counts as ridden out */
const CLEAN = 0.5;
/** longest a run goes on past the clock to let a trick finish */
const OVERTIME = 4;

export interface Trick { name: string; pts: number; mult: number }

/** Watches a truck through a timed freestyle run and scores what it does. */
export class Freestyle {
  score = 0;
  log: Trick[] = [];
  /** something still going on, with what it is worth so far */
  live: { name: string; pts: number } | null = null;
  /** what the crowd remembers of the run */
  bestAir = 0;
  bestDrop = 0;
  flips = 0;
  crushed = 0;
  /** different tricks in the current combo, and how long it has left */
  chain = new Set<string>();
  chainT = 0;
  seen = new Set<string>();
  readonly names: string[];
  private counts = new Map<string, number>();
  /** the ramp it last had its wheels on */
  private from = '';
  private flight: { air: number; high: number; x: number; y: number; dist: number; pitch: number; roll: number; from: string } | null = null;
  private down = 0;
  private hold: { key: string; name: string; rate: number; t: number; gap: number } | null = null;
  private turn = 0;
  private turnGap = 0;
  /** how far it has turned since it was last driving, in the air or along the ground, and whole turns already paid for */
  private spin = { pitch: 0, roll: 0, paid: 0, calm: 0 };
  /** it has been over past saving on its own */
  private danger = false;

  constructor(private w: World, private car: Car) {
    this.names = [...new Set((w.arena.jumps ?? []).map((j) => j.name ?? ''))].filter(Boolean);
  }

  get mult() { return Math.min(TRICKS.comboMax, 1 + TRICKS.comboStep * Math.max(0, this.chain.size - 1)); }

  /** true while something is still in progress, so the clock running out does not cut it short */
  busy(over: number) {
    return over < OVERTIME && !this.car.wrecked && !!(this.flight || this.hold || this.crashFlips() || this.danger && !this.car.mon!.tumble?.settled);
  }

  /** out of 10, the way a judge would hold it up */
  get rating() { return Math.min(10, Math.round(100 * (1 - Math.exp(-this.score / 12000))) / 10); }

  private pay(key: string, name: string, base: number) {
    const n = this.counts.get(key) ?? 0;
    this.counts.set(key, n + 1);
    this.chain.add(key);
    this.chainT = TRICKS.comboWindow;
    const mult = this.mult;
    const pts = Math.round((base * TRICKS.repeats[Math.min(n, TRICKS.repeats.length - 1)] * mult) / 10) * 10;
    if (pts <= 0) return;
    this.score += pts;
    this.car.score = this.score;
    this.log.push({ name, pts, mult });
    this.w.events.push({ t: 'points', car: this.car.id, pts, reason: mult > 1 ? `${name}  x${mult}` : name });
  }

  flattened(name: string, big: boolean) {
    this.crushed++;
    this.pay('crush', 'FLATTENED ' + name.toUpperCase(), big ? TRICKS.flattenBig : TRICKS.flatten);
  }

  /** whole turns, letting a landing be a little short */
  private static turns(a: number) { return Math.floor((Math.abs(a) + 1.3) / TAU); }

  /** whole turns since it was last driving that were not flown clean */
  private crashFlips() {
    const f = this.flight, own = f ? Math.max(Freestyle.turns(f.pitch), Freestyle.turns(f.roll)) : 0;
    return Math.max(0, Math.max(Freestyle.turns(this.spin.pitch), Freestyle.turns(this.spin.roll)) - this.spin.paid - own);
  }

  /** it had to be put back on its wheels: no save, no landing, no combo */
  helped() { this.lose(); this.danger = false; }

  private lose() {
    this.chain.clear();
    this.chainT = 0;
    this.flight = null;
    this.hold = null;
    this.turn = 0;
    this.spin = { pitch: 0, roll: 0, paid: 0, calm: 0 };
  }

  step(dt: number) {
    const c = this.car, mon = c.mon!, tb = mon.tumble;
    this.live = null;
    if (c.wrecked) return this.lose();
    const flying = c.air > 0;
    // --- which obstacle it is on ---
    if (!flying) for (const j of this.w.arena.jumps ?? []) {
      if (!j.name || humpAt(j, c.pos) < Math.min(0.5, j.height * 0.5)) continue;
      this.from = j.name;
      if (this.seen.has(j.name)) continue;
      this.seen.add(j.name);
      this.pay('new:' + j.name, 'FIRST TIME: ' + j.name, TRICKS.fresh);
      if (this.seen.size === this.names.length) this.pay('all', 'THE WHOLE FLOOR', TRICKS.fullHouse);
    }

    const w = tb?.w;
    const pitching = tb && w ? -(w[0] * tb.Y[0] + w[1] * tb.Y[1] + w[2] * tb.Y[2]) : c.pitchRate;
    const rolling = tb && w ? w[0] * tb.F[0] + w[1] * tb.F[1] + w[2] * tb.F[2] : c.rollRate;
    this.spin.pitch += pitching * dt;
    this.spin.roll += rolling * dt;

    // --- air, flips and rolls: banked once it has landed and driven away ---
    const lean = tb ? tb.upright : Math.cos(c.pitch) * Math.cos(c.roll);
    if (flying) {
      if (!this.flight && c.air > 0.15) this.flight = { air: c.air, high: 0, x: c.pos.x, y: c.pos.y, dist: 0, pitch: 0, roll: 0, from: this.from };
      const f = this.flight;
      if (f) {
        f.air += dt;
        f.high = Math.max(f.high, c.z);
        f.pitch += pitching * dt;
        f.roll += rolling * dt;
        f.dist = Math.hypot(c.pos.x - f.x, c.pos.y - f.y);
      }
      this.down = 0;
    } else if (this.flight) {
      this.down += dt;
      const f = this.flight, crashed = tb ? lean < 0.15 || mon.overFor > 0 : false;
      if (crashed || (!tb && this.down > CLEAN)) {
        const base = TRICKS.air * Math.pow(f.air, TRICKS.airPower);
        const flips = Freestyle.turns(f.pitch), rolls = Freestyle.turns(f.roll);
        this.flight = null;
        if (f.air >= TRICKS.minAir) {
          this.bestAir = Math.max(this.bestAir, f.air);
          this.bestDrop = Math.max(this.bestDrop, f.high);
          const what = `${f.air > 2 ? 'HUGE AIR' : f.air > 1.3 ? 'BIG AIR' : 'AIR'} ${f.air.toFixed(1)}s ${Math.round(f.dist)}m`;
          this.pay('air:' + f.from, crashed ? 'CRASH LANDING' : what, crashed ? base * TRICKS.crashShare : base);
        }
        if (!crashed) {
          const times = (n: number) => (n > 2 ? `${n}x ` : n === 2 ? 'DOUBLE ' : '');
          this.spin.paid += Math.max(flips, rolls);
          if (flips) { this.flips += flips; const back = f.pitch > 0; this.pay(back ? 'back' : 'front', times(flips) + (back ? 'BACKFLIP' : 'FRONT FLIP'), (back ? TRICKS.backflip : TRICKS.frontflip) * flips * flips); }
          if (rolls) { this.flips += rolls; this.pay('roll', times(rolls) + 'BARREL ROLL', TRICKS.roll * rolls * rolls); }
        }
      }
    }

    // --- held balances ---
    const stand = tb ? tb.stand : mon.stand;
    const [fl, fr, rl, rr] = mon.load, tilted = !tb && Math.abs(c.roll) > 0.2 && (fl + rl === 0 || fr + rr === 0) && fl + fr + rl + rr > 0;
    const onEdge = !flying && c.speed > 2 && (tilted || (!!tb && !stand && tb.touching <= 2 && lean > 0.35 && Math.abs(tb.Y[2]) > 0.3 && Math.abs(tb.F[2]) < 0.35));
    const what = stand > 0 ? ['wheelie', tb && tb.F[2] > 0.93 ? 'SKY WHEELIE' : 'WHEELIE', TRICKS.wheelie] : stand < 0 ? ['nose', 'NOSE STAND', TRICKS.noseStand] : onEdge ? ['edge', 'TWO WHEELS', TRICKS.twoWheels] : null;
    if (what) {
      const [key, name, rate] = what as [string, string, number];
      if (this.hold?.key !== key) { this.endHold(); this.hold = { key, name, rate, t: 0, gap: 0 }; }
      this.hold!.t += dt; this.hold!.gap = 0;
      if (name.startsWith('SKY')) this.hold!.name = name;
    } else if (this.hold && (this.hold.gap += dt) > 0.3) this.endHold();

    // --- donuts ---
    if (!tb && !flying && Math.abs(c.angVel) > 1.1 && c.speed < 10) {
      if (this.turn * c.angVel < 0) this.turn = 0;
      this.turn += c.angVel * dt; this.turnGap = 0;
    } else if ((this.turnGap += dt) > 0.5) this.endDonut();

    // --- saves ---
    if (tb && !flying && !tb.stand && lean < 0.4) this.danger = true;
    if (this.danger && !tb && !flying) { this.danger = false; if (!this.crashFlips()) this.pay('save', 'WHAT A SAVE', TRICKS.save); }
    // went over off the ground and came back round: worth it only once it is driving again
    this.spin.calm = tb || flying ? 0 : this.spin.calm + dt;
    if (this.spin.calm > CLEAN) {
      const n = this.crashFlips();
      if (n) { this.flips += n; this.pay('crashflip', (n > 2 ? `${n}x ` : n === 2 ? 'DOUBLE ' : '') + 'CRASH FLIP', TRICKS.crashFlip * (0.5 + 0.5 * n)); }
      this.spin = { pitch: 0, roll: 0, paid: 0, calm: 0 };
    }
    if (mon.overFor > 1.5 && tb?.settled) this.lose();

    // --- what to show while it is happening ---
    if (this.flight && this.flight.air > 0.5) {
      const f = this.flight, fl2 = Math.floor((Math.abs(f.pitch) + 1.3) / TAU);
      this.live = { name: fl2 ? (f.pitch > 0 ? 'BACKFLIP' : 'FRONT FLIP') + '...LAND IT' : `AIR ${f.air.toFixed(1)}s`, pts: TRICKS.air * Math.pow(f.air, TRICKS.airPower) + fl2 * TRICKS.backflip };
    } else if (this.hold && this.hold.t > 0.4) this.live = { name: `${this.hold.name} ${this.hold.t.toFixed(1)}s`, pts: this.held() };
    else if (Math.abs(this.turn) > Math.PI) this.live = { name: `DONUT x${(Math.abs(this.turn) / TAU).toFixed(1)}`, pts: Math.floor(Math.abs(this.turn) / TAU) * TRICKS.donut };

    const stale = !!this.hold && this.hold.t > TRICKS.holdPeak;
    if ((!this.live || stale) && !this.danger && this.chain.size && (this.chainT -= dt) <= 0) this.chain.clear();
  }

  private held() {
    const h = this.hold!;
    const t = Math.min(h.t, TRICKS.holdPeak);
    return h.rate * (t * (1 + TRICKS.holdGrowth * t) + (h.t - t) * TRICKS.holdAfter);
  }
  private endHold() {
    const h = this.hold;
    if (h && h.t >= TRICKS.minHold) this.pay(h.key, `${h.name} ${h.t.toFixed(1)}s`, this.held());
    this.hold = null;
  }
  private endDonut() {
    const n = Math.floor((Math.abs(this.turn) + 0.4) / TAU);
    this.turn = 0;
    if (n > 0) this.pay('donut', n > 1 ? `${n} DONUTS` : 'DONUT', TRICKS.donut * n * (1 + 0.15 * (n - 1)));
  }
  /** the clock has gone: bank anything still being held */
  finish() { this.endHold(); this.endDonut(); this.live = null; }
}
