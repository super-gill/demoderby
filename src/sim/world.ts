import { Arena, distToLine, distToLineNear } from './arena';
import { Car } from './car';
import { ControlInput } from './types';
import { heft } from './build';
import type { PanelId } from './damage';
import type { TruckEvent } from './events';
import { Freestyle } from './freestyle';
import { landOf } from './land';
import { type Rig, stepRigs } from './rig';
import { SHELL, type Touch } from './solid';
import { Squash } from './squash';
import { Rng, clamp } from './vec';

export type SimEvent =
  // `loud` 0..1: under 1 is one more thump in a roll that has already had its big hit
  | { t: 'impact'; x: number; y: number; s: number; a: number; b: number; dmg: number; loud: number }
  | { t: 'scrape'; x: number; y: number; s: number; a: number }
  | { t: 'wheeloff'; car: number; i: number }
  | { t: 'panel'; car: number; panel: PanelId }
  | { t: 'fire'; car: number }
  | { t: 'crush'; car: number; by: number; x: number; y: number; s: number }
  | { t: 'flat'; car: number; by: number }
  | { t: 'land'; car: number; x: number; y: number; s: number; air: number; loud: number }
  | { t: 'misfire'; car: number }
  | { t: 'wreck'; car: number; by: number; why?: 'nohit' | 'over' }
  | { t: 'over'; car: number }
  | { t: 'righted'; car: number }
  | { t: 'points'; car: number; pts: number; reason: string }
  | { t: 'lap'; car: number; time: number; best: boolean }
  | { t: 'finish'; car: number; pos: number; time: number };

/** seconds a derby car may go without touching another car before it is ruled out */
export const NO_HIT_LIMIT = 60;

/** seconds a derby car or truck may lie on its side or roof before it is ruled out */
export const OVER_LIMIT = 10;

/** one part of a vehicle hitting something other than side on: how hard, which wheel if it was one, where on it, and which way it was pushed (its own axes) */
interface Knock { speed: number; wheel?: number; x: number; y: number; n: [number, number, number];
  /** something came down on it there, and has its own way of folding what is under it (`flatten`) */
  under?: boolean }

/** what a roll or a landing does to a truck that can be hurt by one: speeds below which nothing bends, m/s, and how much is always left */
const KNOCK = { wheel: 6.5, body: 2.2, dent: 1.7, wheelLeft: 0.4 };

export type Mode = 'sandbox' | 'lcs' | 'track' | 'freestyle' | 'event';

/**
 * The whole simulation. Pure and deterministic given the same inputs and seed, so a future
 * multiplayer build can run it in lockstep or on a server and send only ControlInputs.
 */
export class World {
  cars: Car[] = [];
  time = 0;
  countdown: number;
  events: SimEvent[] = [];
  rng: Rng;
  finished = false;
  readonly substeps = 4;
  private spinCooldown = new Map<number, number>();
  /** cars that take no damage (sandbox option) */
  invincible = new Set<number>();
  /** races: laps to run (0 = open practice), finishing order, when the leader took the flag */
  raceLaps = 0;
  finishOrder: number[] = [];
  flagAt = -1;
  /** freestyle: the run being scored, and how long the crowd gives it (Infinity = practice) */
  show: Freestyle | null = null;
  /** big jump or sprint: decides for itself when it is over */
  event: TruckEvent | null = null;
  /** per car: time it passed each 10-sample checkpoint of race distance, for live gaps */
  private splits = new Map<number, number[]>();

  constructor(public arena: Arena, public mode: Mode, seed = 1234, public timeLimit = 300) {
    this.rng = new Rng(seed);
    this.countdown = mode === 'sandbox' ? 0 : 3.5;
  }

  car(id: number) { return this.cars.find((c) => c.id === id); }
  get alive() { return this.cars.filter((c) => !c.wrecked); }

  step(dt: number, inputs: Map<number, ControlInput>) {
    if (this.finished) return;
    this.stand();
    if (this.countdown > 0) {
      this.countdown -= dt;
      for (const c of this.cars) c.controls = { throttle: 0, brake: 0, steer: inputs.get(c.id)?.steer ?? 0, handbrake: true };
    } else {
      for (const c of this.cars) {
        const i = inputs.get(c.id);
        if (i) c.controls = i;
      }
      this.time += dt;
    }
    const h = dt / this.substeps;
    const rnd = () => this.rng.next();
    const rigs = this.cars.map((c) => c.rig), land = landOf(this.arena);
    for (let s = 0; s < this.substeps; s++) {
      for (const t of stepRigs(rigs, h, land, (c) => (this.arena.gripAt ? this.arena.gripAt(c.trackIdx) : this.arena.surfaceGrip))) this.touched(t, rnd);
      for (const r of rigs) this.after(r, h, rnd);
    }

    this.rightRivals(dt);
    for (const c of this.cars) {
      c.sinceContact += dt;
      if (c.wrecked) continue;
      if (this.mode === 'lcs' && this.countdown <= 0) {
        if (c.rig.overFor > OVER_LIMIT) { this.wreck(c, 'over'); continue; }
        c.sinceCarHit += dt;
        // derby rule: make contact with another car every so often or you're out. stops two lame cars hiding forever
        if (c.sinceCarHit > NO_HIT_LIMIT && this.alive.length > 1) { this.wreck(c, 'nohit'); continue; }
      }
      const ev = c.damage.update(dt, c.controls.throttle, c.speed, rnd);
      for (const e of ev) if (e === 'misfire') this.events.push({ t: 'misfire', car: c.id });
      if (c.damage.wrecked) this.wreck(c);
    }
    for (const [k, v] of this.spinCooldown) this.spinCooldown.set(k, v - dt);
    const line = this.arena.centerline;
    if (line && this.countdown <= 0) {
      for (const c of this.cars) {
        if (c.wrecked) continue;
        const prevBest = c.bestLap;
        // search near the last known index so a figure 8 crossover cannot teleport progress to the other branch
        const near = distToLineNear(line, c.pos, c.trackIdx);
        const idx = this.arena.course ? (near.d < this.arena.trackWidth! * 1.4 ? near.idx : c.trackIdx) : near.d < (this.arena.trackWidth ?? 15) ? near.idx : distToLine(line, c.pos).idx;
        const keepBest = c.finished ? c.bestLap : -1;
        const lapped = c.trackProgress(idx, line.length, this.time);
        if (keepBest >= 0) c.bestLap = keepBest; // laps after the flag are a cool-down, not race laps
        if (lapped && keepBest < 0) {
          this.events.push({ t: 'lap', car: c.id, time: c.lastLap, best: !prevBest || c.lastLap < prevBest });
          if (this.raceLaps && !c.finished && c.laps >= this.raceLaps) {
            c.finished = true;
            c.finishTime = this.time;
            this.finishOrder.push(c.id);
            if (this.flagAt < 0) this.flagAt = this.time;
            this.events.push({ t: 'finish', car: c.id, pos: this.finishOrder.length, time: this.time });
          }
        }
        if (this.raceLaps && !c.finished) {
          const cp = Math.floor(this.progress(c) / 10);
          const sp = this.splits.get(c.id) ?? this.splits.set(c.id, []).get(c.id)!;
          while (cp >= 0 && sp.length <= cp) sp.push(this.time);
        }
      }
      if (this.raceLaps && this.flagAt >= 0) {
        const running = this.cars.filter((c) => !c.wrecked && !c.finished);
        // everyone still running gets to finish the lap they are on, within reason
        if (!running.length || this.time - this.flagAt > (this.arena.course ? 120 : 40)) this.finished = true;
      }
      if (this.raceLaps && this.alive.length === 0) this.finished = true;
    }

    if (this.event && this.countdown <= 0) {
      this.event.step(dt);
      if (this.event.done) this.finished = true;
    }
    if (this.show && this.countdown <= 0) {
      this.show.step(dt);
      const over = this.time - this.timeLimit;
      if (this.cars[0].wrecked || (over >= 0 && !this.show.busy(over))) { this.show.finish(); this.finished = true; }
    }

    if (this.mode === 'lcs' && this.countdown <= 0) {
      if (this.alive.length <= 1 || this.time >= this.timeLimit) this.finished = true;
    }
  }

  /** put a car back on the course where it left it, pointing the right way, or at the start if there is no course */
  putBack(c: Car) {
    c.vel = { x: 0, y: 0 };
    c.z = 0; c.vz = 0; c.air = 0;
    c.angVel = 0;
    c.roll = c.pitch = c.rollRate = c.pitchRate = 0;
    const line = this.arena.centerline;
    if (line) {
      const n = line.length;
      let idx = c.trackIdx;
      // not on top of another truck: a little further back until there is room
      for (let k = 0; k < 6 && this.cars.some((o) => o !== c && Math.hypot(o.pos.x - line[idx].x, o.pos.y - line[idx].y) < 6); k++) idx = Math.max(0, idx - 4);
      const a = line[idx], b = line[(idx + 2) % n];
      c.pos = { ...a };
      c.angle = Math.atan2(b.y - a.y, b.x - a.x);
    } else {
      const sp = this.arena.spawns[0];
      c.pos = { ...sp.p };
      c.angle = sp.angle;
    }
    c.applyHandling();
    c.rig.set(landOf(this.arena));
  }

  /** race distance in centre-line samples: laps done plus how far round this lap (negative on the grid) */
  progress(c: Car) {
    const n = this.arena.centerline?.length ?? 1;
    if (c.finished) return this.raceLaps * n;
    const i = c.trackIdx;
    return c.laps * n + (i > n * 0.5 && !c.pastHalf ? i - n : i);
  }

  /** current running order: finishers first, then by distance, wrecked cars last */
  standings(): Car[] {
    const fin = (c: Car) => this.finishOrder.indexOf(c.id);
    return [...this.cars].sort((a, b) => {
      if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
      if (a.wrecked) return this.progress(b) - this.progress(a);
      const fa = fin(a), fb = fin(b);
      if (fa >= 0 || fb >= 0) return fa < 0 ? 1 : fb < 0 ? -1 : fa - fb;
      return this.progress(b) - this.progress(a);
    });
  }

  /** seconds behind the leader at the last checkpoint this car passed (Infinity if a lap or more down) */
  gapToLeader(c: Car, leader: Car) {
    if (c === leader) return 0;
    const n = this.arena.centerline?.length ?? 1;
    if (this.progress(leader) - this.progress(c) >= n && !leader.finished) return Infinity;
    const mine = this.splits.get(c.id), theirs = this.splits.get(leader.id);
    if (!mine?.length || !theirs) return NaN;
    const k = mine.length - 1;
    return k < theirs.length ? Math.max(0, mine[k] - theirs[k]) : NaN;
  }

  lapsDown(c: Car, leader: Car) {
    const n = this.arena.centerline?.length ?? 1;
    return Math.floor((this.progress(leader) - this.progress(c)) / n);
  }

  private wreck(c: Car, why?: 'nohit' | 'over') {
    c.wreckedAt = this.time;
    const by = why ? -1 : this.time - c.lastHitTime < 8 ? c.lastHitBy : -1;
    this.events.push({ t: 'wreck', car: c.id, by, why });
    const k = by >= 0 ? this.car(by) : undefined;
    if (k && !k.wrecked) this.award(k, 1000, 'WRECKED ' + c.name.toUpperCase());
  }

  /** start scoring the first car's run */
  startShow() { this.show = new Freestyle(this, this.cars[0]); }

  private award(c: Car, pts: number, reason: string) {
    if (this.show || this.event) return; // these keep their own score
    c.score += pts;
    this.events.push({ t: 'points', car: c.id, pts, reason });
  }

  /** stand every vehicle that is new here on the ground. A step does it too; call it to have them drawn right before the first one */
  stand() { for (const c of this.cars) if (!c.rig.placed) c.rig.set(landOf(this.arena)); }

  /** seconds a rival lies still on its side or roof before its crew has it back on its wheels */
  static readonly RIGHTING = 3;
  /** seconds a rival can get nowhere in a race before it is fetched and put back on the course */
  static readonly FETCH = 10;
  private rightRivals(dt: number) {
    const line = this.arena.centerline;
    for (const c of this.cars) {
      const r = c.rig;
      if (c.isPlayer || c.wrecked || this.arena.parked || this.arena.desert) continue;
      // up on the bank beside a track: nothing to race on up there
      r.lost = line && !this.arena.inside(c.pos, 0) ? r.lost + dt : 0;
      // or wedged in a heap that nobody in it can drive out of
      if (Math.hypot(c.pos.x - r.mark.x, c.pos.y - r.mark.y) > 8) { r.mark = { ...c.pos }; r.idle = r.fetched = 0; }
      else if (this.raceLaps && !c.finished && this.countdown <= 0) r.idle += dt;
      if (r.lost > World.RIGHTING || (r.idle > World.FETCH && r.fetched < 2)) { r.lost = r.idle = 0; this.putBack(c); r.mark = { ...c.pos }; r.fetched++; continue; }
      if (r.still <= World.RIGHTING) continue;
      if (line) { const a = line[c.trackIdx], b = line[(c.trackIdx + 2) % line.length]; c.angle = Math.atan2(b.y - a.y, b.x - a.x); }
      r.right(landOf(this.arena));
      this.events.push({ t: 'righted', car: c.id });
    }
  }

  /** what else a substep did to one vehicle: landings, wheels on their stops, and what it has crushed */
  private after(r: Rig, dt: number, rnd: () => number) {
    const c = r.car;
    if (r.landed) {
      this.events.push({ t: 'land', car: c.id, x: c.pos.x, y: c.pos.y, s: r.landed.hit, air: r.landed.air, loud: r.thump(r.landed.hit) || 0.4 });
      r.landed = null;
    }
    if (c.model.monster?.fragile === 'all') for (const s of r.gear.slams) { const w = c.wheelLocal(s.wheel); this.knocked(c, { speed: s.speed, wheel: s.wheel, x: w.x, y: w.y, n: [0, 0, 1] }, rnd); }
    for (const p of r.presses) {
      const lost = p.on.squash(p.x, p.y, p.N, dt, p.v);
      if (lost) p.on.dent();
      if (lost) this.flatten(c, p.on.car, lost, lost.x, lost.y, rnd);
    }
    if (!r.said && r.overFor > 0) { r.said = true; this.events.push({ t: 'over', car: c.id }); }
    else if (r.said && !r.over && !r.tipped) { r.said = false; this.events.push({ t: 'righted', car: c.id }); }
  }

  /** what one touch between things did: noise, sparks and damage */
  private touched(t: Touch, rnd: () => number) {
    const a = t.a.car, b = t.b?.car ?? null, [x, y] = t.p, up = Math.abs(t.n[2]) > 0.4;
    if (t.rub > 4 && t.hit < 3 && t.wheel === undefined && (t.push * a.invMass > 0.02 || !up)) this.events.push({ t: 'scrape', x, y, s: t.rub * (up ? 0.6 : 1), a: a.id });
    const rolling = (c: Car | null) => (c?.rig.over ? c.rig : null);
    if (!b && up) {
      // the ground: a wheel at the end of its travel, or bodywork coming down
      if (t.hit < (t.wheel === undefined ? 1.6 : 3)) return;
      const loud = t.a.car.rig.thump(t.hit * 0.8);
      if (loud) this.events.push(rolling(a) || t.hit > 3 ? { t: 'land', car: a.id, x, y, s: t.hit * 0.8, air: a.air, loud } : { t: 'impact', x, y, s: t.hit * 0.6, a: a.id, b: -1, dmg: 0, loud });
      const body = t.a.body, l = body.into([t.p[0] - body.p[0], t.p[1] - body.p[1], t.p[2] - body.p[2]]), n = body.into(t.n);
      if (a.rig.bruise(t.wheel ?? -1)) this.knocked(a, { speed: t.hit, wheel: t.wheel, x: l[0], y: l[1], n }, rnd);
      return;
    }
    if (t.hit < 1.8 || (t.wall && t.gives && !a.rig.struck())) return;
    a.sinceContact = 0;
    if (b) { b.sinceContact = 0; if (t.hit > 2.5) a.sinceCarHit = b.sinceCarHit = 0; }
    let dmg = 0;
    if (up && b) {
      // one came down on the other: each takes it on whatever part of it was in the way
      for (const [s, way] of [[t.a, 1], [t.b!, -1]] as const) {
        const q = s.body, r: [number, number, number] = [t.p[0] - q.p[0], t.p[1] - q.p[1], t.p[2] - q.p[2]], l = q.into(r), n = q.into([t.n[0] * way, t.n[1] * way, t.n[2] * way]);
        if (s.car.rig.bruise(-1)) { const o = s === t.a ? b : a; this.knocked(s.car, { speed: (t.hit * 2 * o.mass) / (a.mass + b.mass), x: l[0], y: l[1], n, under: t.n[2] * way < 0 }, rnd); }
      }
    } else {
      const n = { x: t.n[0], y: t.n[1] }, p = { x, y };
      dmg = this.damageCar(a, p, n, t.hit, b ? heft(a.mass, b.mass) : 1.15, rnd, b);
      if (b) dmg += this.damageCar(b, p, { x: -n.x, y: -n.y }, t.hit, heft(b.mass, a.mass), rnd, a);
    }
    const r = rolling(a) ?? rolling(b), loud = r ? r.thump(t.hit * 0.6) : 1;
    if (loud) this.events.push({ t: 'impact', x, y, s: t.hit, a: a.id, b: b ? b.id : -1, dmg, loud });
  }

  /** something standing on a car, folding it up from above */
  private flatten(by: Car, c: Car, lost: { cabin: number; body: number }, lx: number, ly: number, rnd: () => number) {
    if (by.truck) by.sinceContact = c.sinceContact = by.sinceCarHit = c.sinceCarHit = 0;
    const d = c.damage;
    if (by.rig.crunch()) {
      const p = c.toWorld(lx, ly);
      this.events.push({ t: 'crush', car: c.id, by: by.id, x: p.x, y: p.y, s: Math.max(...by.rig.gear.load) / 9000 });
    }
    const pop = (id: PanelId) => {
      if (!d.attached(id)) return;
      d.panel[id] = Math.max(0, d.panel[id] - (lost.cabin * 14 + lost.body * 20) * (0.6 + rnd() * 0.8));
      if (!d.attached(id)) this.events.push({ t: 'panel', car: c.id, panel: id });
    };
    pop(d.structure.tubes && lx <= c.model.cabinFront && lx >= c.model.cabinRear ? 'roof' : lx > c.model.cabinFront ? 'bonnet' : lx < c.model.cabinRear ? 'boot' : ly < 0 ? 'doorL' : 'doorR');
    if (d.squash && d.squash.amount > 0.45 && !d.squash.flat) {
      d.squash.flat = true;
      this.events.push({ t: 'flat', car: c.id, by: by.id });
      if (this.show && this.countdown <= 0) this.show.flattened(c.model.name, c.model.cls === 'coach');
      else if (!by.wrecked && this.countdown <= 0) this.award(by, 500, 'FLATTENED ' + c.name.toUpperCase());
    }
    if (c.wrecked || this.invincible.has(c.id)) return;
    c.lastHitBy = by.id;
    c.lastHitTime = this.time;
    d.chassis -= lost.cabin * 0.9 + lost.body * 2.4;
    // whatever is under the metal that folded
    const parts = d.components(), over = (p: { x: number }) => lost.body * clamp(1.6 - Math.abs(lx - p.x), 0, 1);
    d.engine -= over(parts.engine) * 4;
    d.radiator = Math.max(0, d.radiator - over(parts.radiator) * 7);
    d.steering = Math.max(0, d.steering - over(parts.steering) * 3);
    const tank = over(parts.fuel);
    if (tank) {
      d.fuelTank = Math.max(0, d.fuelTank - tank * 5);
      if (d.fuelTank < 0.4 && d.fire <= 0 && rnd() < tank * 4) { d.fire = 7 + rnd() * 6; this.events.push({ t: 'fire', car: c.id }); }
    }
    if (d.wrecked) this.wreck(c);
  }

  /** a roll or a hard landing (what it hurts depends on `OffRoad.fragile`): bends the suspension, dents whatever met the ground, folds the roof, shakes panels loose */
  private knocked(c: Car, k: Knock, rnd: () => number) {
    if (c.wrecked || this.invincible.has(c.id)) return;
    const d = c.damage;
    if (k.wheel !== undefined) {
      const over = k.speed - KNOCK.wheel, i = k.wheel;
      if (over <= 0) return;
      d.wheels[i] = Math.max(KNOCK.wheelLeft, d.wheels[i] - over * 0.045 * (0.7 + rnd() * 0.6));
      d.toe[i] = clamp(d.toe[i] + (rnd() - 0.5) * over * 0.03, -0.12, 0.12);
      if (c.wheelBase(i).x > 0) {
        d.steering = Math.max(Math.min(d.steering, 0.5), d.steering - over * 0.015);
        if (d.steering < 0.85 && !d.steerPull) d.steerPull = i % 2 ? -1 : 1;
      }
      d.chassis -= over * 0.004;
      // rolling over a corner takes the bodywork round that wheel with it
      if (k.n[2] < 0.6) this.loosen(c, c.wheelBase(i).x < 0 ? 'boot' : i % 2 ? 'wingR' : 'wingL', over * 0.12 * (0.6 + rnd() * 0.8));
      if (d.wrecked) this.wreck(c);
      return;
    }
    if (k.speed <= KNOCK.body) return;
    const [nx, ny, nz] = k.n, flat = Math.hypot(nx, ny);
    // bodywork that only looks hurt: it never costs the truck power, steering or a run
    const looks = !!c.model.monster && c.model.monster.fragile !== 'all';
    if (looks) d.chassis -= (Math.max(0, k.speed - 2.5) * 0.036) / d.structure.part.middle;
    if (flat > 0.35 && looks) {
      for (const id of d.dentSkin(k.speed * flat, k.x, k.y, nx / flat, ny / flat)) this.events.push({ t: 'panel', car: c.id, panel: id });
    } else if (flat > 0.35) {
      const a = c.angle, p = c.toWorld(k.x, k.y), x = nx / flat, y = ny / flat;
      this.damageCar(c, p, { x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) }, k.speed * flat, KNOCK.dent, rnd, null);
    }
    const down = -nz * (k.speed - KNOCK.body);
    if (down <= 0 || c.wrecked) return;
    const m = c.model, sq = (d.squash ??= new Squash(m.length / 2, m.width / 2)), cab = k.x < m.cabinFront && k.x > m.cabinRear;
    // the roof only gives so far under its own weight, and panels over tubes no less for what is beneath them
    const st = d.structure;
    const room = Math.max(0, cab ? sq.cabinAt(k.x, k.y) - st.keeps : sq.bodyAt(k.x, k.y) - SHELL), fold = Math.min(room, (down * (cab ? 0.13 : 0.06) * (looks ? 2.5 : 1)) / (st.tubes ? 1 : cab ? st.part.roof : st.part.middle));
    if (fold > 0 && !k.under) { sq.press(k.x, k.y, cab ? fold : 0, cab ? 0 : fold); c.rig.dent(); }
    if (!looks) d.chassis -= (down * 0.006) / st.part.middle;
    const id: PanelId = k.x > m.cabinFront ? 'bonnet' : k.x < m.cabinRear ? 'boot' : st.tubes ? 'roof' : k.y < 0 ? 'doorL' : 'doorR';
    this.loosen(c, id, down * 0.1 * (looks ? 1 : 0.6 + rnd() * 0.8));
    if (d.wrecked) this.wreck(c);
  }

  /** wear at a panel's fixings until it comes off */
  private loosen(c: Car, id: PanelId, by: number) {
    const d = c.damage;
    if (!d.attached(id)) return;
    d.panel[id] = Math.max(0, d.panel[id] - by / d.structure.skin.fixings);
    if (!d.attached(id)) this.events.push({ t: 'panel', car: c.id, panel: id });
  }

  private damageCar(c: Car, p: { x: number; y: number }, pushDir: { x: number; y: number }, speed: number, massFactor: number, rnd: () => number, other: Car | null) {
    if (c.wrecked || this.invincible.has(c.id)) return 0;
    const l = c.toLocal(p);
    // n pushes `a` away from `b`; for the car being dented, the push direction is into its body
    const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
    const dl = { x: pushDir.x * ca + pushDir.y * sa, y: -pushDir.x * sa + pushDir.y * ca };
    // snap the contact point onto the body outline so the dent starts at the skin
    const E = c.ext;
    const lp = c.truck ? { x: clamp(l.x, -c.halfL, c.halfL), y: clamp(l.y, -c.halfW, c.halfW) } : { x: clamp(l.x, -E.rear, E.front), y: clamp(l.y, -E.left, E.right) };
    const wheels = c.wheels.map((_, i) => c.wheelBase(i));
    const res = c.damage.applyImpact(speed, massFactor, lp.x, lp.y, dl.x, dl.y, wheels, rnd, c.model.wheelRadius, this.mode === 'lcs' ? 1.35 : 1);
    c.updateExtents();
    if (c.truck) {
      // axles like these don't come off
      const d = c.damage;
      for (let i = 0; i < d.wheels.length; i++) { d.wheelOff[i] = false; d.wheels[i] = Math.max(0.4, d.wheels[i]); d.wheelShift[i] = { x: 0, y: 0 }; }
      res.ev = res.ev.filter((e) => !e.startsWith('wheeloff'));
    }
    for (const e of res.ev) {
      if (e.startsWith('wheeloff')) this.events.push({ t: 'wheeloff', car: c.id, i: +e.split(':')[1] });
      if (e === 'fire') this.events.push({ t: 'fire', car: c.id });
      if (e.startsWith('panel:')) this.events.push({ t: 'panel', car: c.id, panel: e.slice(6) as PanelId });
    }
    if (other && res.dmg > 0.5) {
      c.lastHitBy = other.id;
      c.lastHitTime = this.time;
      if (!other.wrecked && this.countdown <= 0) {
        const pts = Math.round(res.dmg * 10);
        if (!this.show) other.score += pts;
        if (pts >= 120 && !this.show && !this.event) this.events.push({ t: 'points', car: other.id, pts, reason: pts >= 300 ? 'MONSTER HIT' : 'BIG HIT' });
        const cd = this.spinCooldown.get(c.id) ?? 0;
        if (Math.abs(c.angVel) > 3.2 && cd <= 0) {
          this.spinCooldown.set(c.id, 2.5);
          this.award(other, 150, 'SPUN ' + c.name.toUpperCase());
        }
      }
    }
    if (c.damage.wrecked && !c.wrecked) this.wreck(c);
    return res.dmg;
  }
}
