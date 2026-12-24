import { Arena, distToLine, distToLineNear } from './arena';
import { Car } from './car';
import { ControlInput } from './types';
import { Engine, type EngineEvent } from './engine';
import type { EventRules } from './events';
import { Freestyle } from './freestyle';
import { WALLS } from './damage';
import { landOf } from './land';
import { inPool } from './pool';
import { type Vec } from './vec';

/** what the game has to say, on top of what the engine does (`EngineEvent`) */
export type GameEvent =
  | { t: 'points'; car: number; pts: number; reason: string }
  | { t: 'lap'; car: number; time: number; best: boolean }
  | { t: 'finish'; car: number; pos: number; time: number };
export type SimEvent = EngineEvent | GameEvent;

/** seconds a derby car may go without touching another car before it is ruled out */
export const NO_HIT_LIMIT = 60;

/** seconds a derby car or truck may lie on its side or roof before it is ruled out */
export const OVER_LIMIT = 10;

/** being put back on the course: how near the last time counts as the same spot and how far on it is towed, in points of the centre line, and how long it has to have tried in between, s */
const NEAR = 10, TOWED = 8, A_GO = 3;

export type Mode = 'sandbox' | 'lcs' | 'track' | 'freestyle' | 'event';

/**
 * The game on top of the engine: a countdown, laps and places, what scores, who is out, and putting things back on the course.
 * Nothing in here moves or hurts a vehicle by itself; that is all `Engine`.
 */
export class World extends Engine<Arena, GameEvent> {
  countdown: number;
  /** anybody who sets off after the rest, and at what time, s */
  held = new Map<number, number>();
  finished = false;
  private spinCooldown = new Map<number, number>();
  /** races: laps to run (0 = open practice), finishing order, when the leader took the flag */
  raceLaps = 0;
  finishOrder: number[] = [];
  /** a rule for towing: whoever has lost what they were towing is placed behind everybody who has not, and in a derby is out */
  mustTow = false;
  /** and another: s added at the finish for every wall that has not come home */
  fine = 0;
  /** walls missing from what it set off with */
  wallsOff(c: Car) { const t = c.towing; return t ? WALLS.filter((p) => !t.damage.attached(p)).length : WALLS.length; }
  /** out of the placings for losing it. Once over the line with it, nothing after that counts */
  short(c: Car) { return this.mustTow && !(c.finished ? c.brought : c.towing); }
  flagAt = -1;
  /** freestyle: the run being scored, and how long the crowd gives it (Infinity = practice) */
  show: Freestyle | null = null;
  /** big jump or sprint: decides for itself when it is over */
  event: EventRules | null = null;
  /** per car: time it passed each 10-sample checkpoint of race distance, for live gaps */
  private splits = new Map<number, number[]>();

  constructor(arena: Arena, public mode: Mode, seed = 1234, public timeLimit = 300) {
    super(arena, seed);
    this.countdown = mode === 'sandbox' ? 0 : 3.5;
  }

  /** everything with a driver, and so not what they are towing, nor scrap */
  get racers() { return this.cars.filter((c) => !c.model.trailer && !c.scrap); }
  get alive() { return this.racers.filter((c) => !c.wrecked); }

  /** the same, with nobody off before their time */
  private holding(inputs: Map<number, ControlInput>) {
    const out = new Map(inputs);
    for (const [id, until] of this.held) { if (this.time < until) out.set(id, { throttle: 0, brake: 0, steer: inputs.get(id)?.steer ?? 0, handbrake: true }); else this.held.delete(id); }
    return out;
  }

  step(dt: number, inputs: Map<number, ControlInput>) {
    if (this.finished) return;
    this.stand();
    if (this.countdown > 0) {
      this.countdown -= dt;
      for (const c of this.cars) { const i = inputs.get(c.id); c.controls = { throttle: 0, brake: 0, steer: i?.steer ?? 0, handbrake: true, frontOnly: i?.frontOnly }; }
    } else {
      this.drive(this.held.size ? this.holding(inputs) : inputs);
      this.time += dt;
    }
    const rnd = () => this.rng.next();
    this.move(dt, rnd);

    this.rightRivals(dt);
    for (const c of this.cars) {
      c.sinceContact += dt;
      if (c.model.trailer) { this.shake(c, dt, rnd); continue; }
      if (c.wrecked) continue;
      if (this.mode === 'lcs' && this.countdown <= 0 && !c.scrap) {
        if (c.rig.overFor > OVER_LIMIT) { this.wreck(c, 'over'); continue; }
        if (this.mustTow && !c.towing) { this.wreck(c, 'caravan'); continue; }
        c.sinceCarHit += dt;
        // derby rule: make contact with another car every so often or you're out. stops two lame cars hiding forever
        if (c.sinceCarHit > NO_HIT_LIMIT && this.alive.length > 1) {
          // with two left neither has hit the other, so it is the one in the worse state that goes
          const { alive } = this, other = alive.length === 2 ? alive[alive[0] === c ? 1 : 0] : null;
          if (!other || other.sinceCarHit < NO_HIT_LIMIT - 1 || c.damage.condition <= other.damage.condition) { this.wreck(c, 'nohit'); continue; }
        }
      }
      this.wear(c, dt, rnd);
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
        if (c.model.trailer) { c.trackIdx = idx; continue; }
        const keepBest = c.finished ? c.bestLap : -1;
        const lapped = c.trackProgress(idx, line.length, this.time);
        if (keepBest >= 0) c.bestLap = keepBest; // laps after the flag are a cool-down, not race laps
        if (lapped && keepBest < 0) {
          this.events.push({ t: 'lap', car: c.id, time: c.lastLap, best: !prevBest || c.lastLap < prevBest });
          if (this.raceLaps && !c.finished && c.laps >= this.raceLaps) {
            c.finished = true;
            c.finishTime = this.time + this.fine * this.wallsOff(c);
            c.brought = !!c.towing;
            this.finishOrder.push(c.id);
            this.events.push({ t: 'finish', car: c.id, pos: this.mustTow ? this.standings().indexOf(c) + 1 : this.finishOrder.length, time: c.finishTime });
          }
        }
        if (this.raceLaps && !c.finished) {
          const cp = Math.floor(this.progress(c) / 10);
          const sp = this.splits.get(c.id) ?? this.splits.set(c.id, []).get(c.id)!;
          while (cp >= 0 && sp.length <= cp) sp.push(this.time);
        }
      }
      // the flag is for the winner: somebody home without what they were towing has not won while anyone still can
      if (this.flagAt < 0 && this.finishOrder.some((id) => !this.short(this.car(id)!) || !this.racers.some((c) => !c.wrecked && !this.short(c)))) this.flagAt = this.time;
      if (this.raceLaps && this.flagAt >= 0) {
        const running = this.racers.filter((c) => !c.wrecked && !c.finished);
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
  putBack(c: Car, onward = true) {
    c.vel = { x: 0, y: 0 };
    c.z = 0; c.vz = 0; c.air = 0;
    c.angVel = 0;
    c.roll = c.pitch = c.rollRate = c.pitchRate = 0;
    const line = this.arena.centerline;
    if (line) {
      const n = line.length, tail = c.towing ? c.model.length / 2 + c.towing.model.length : 0;
      // not on top of anything, and nor is whatever it is towing: a little further back until there is room, round behind the start line if need be
      const free = (at: Vec) => !this.cars.some((o) => o !== c && o !== c.towing && Math.hypot(o.pos.x - at.x, o.pos.y - at.y) < 6);
      // (nor standing in the middle of a bog that it needed a run at)
      const dry = (at: Vec) => !this.arena.pools?.some((q) => inPool(q, at.x, at.y));
      const room = (i: number) => { const p = line[i], q = line[(i + 2) % n], d = Math.hypot(q.x - p.x, q.y - p.y) || 1; return free(p) && dry(p) && (!tail || free({ x: p.x - ((q.x - p.x) / d) * tail, y: p.y - ((q.y - p.y) / d) * tail })); };
      let idx = c.trackIdx;
      // it has had a go at this and got nowhere: towed on past what stopped it, further each time, and right out of a bog
      const last = c.putBackAt, off = Math.abs(idx - last.idx), beaten = onward && Math.min(off, n - off) < NEAR && this.time - last.time > A_GO;
      const goes = beaten ? last.goes + 1 : 0;
      if (beaten) {
        idx = (idx + goes * TOWED) % n;
        for (let k = 0; k < n && !room(idx); k++) idx = (idx + 1) % n;
        c.trackIdx = idx;
      }
      c.putBackAt = { time: this.time, idx, goes };
      for (let k = 0; k * 4 < n && !room(idx); k++) idx = (idx - 4 + n) % n;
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
    return this.racers.sort((a, b) => {
      if (a.left !== b.left) return a.left ? 1 : -1;
      if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
      if (a.wrecked) return this.progress(b) - this.progress(a);
      if (this.short(a) !== this.short(b)) return this.short(a) ? 1 : -1;
      const fa = fin(a), fb = fin(b);
      if (fa >= 0 || fb >= 0) return fa < 0 ? 1 : fb < 0 ? -1 : this.fine ? a.finishTime - b.finishTime : fa - fb;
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

  protected gripFor(c: Car) { return this.arena.gripAt ? this.arena.gripAt(c.trackIdx) : this.arena.surfaceGrip; }
  /** derbies are over sooner than they would be in life */
  protected get harm() { return this.mode === 'lcs' ? 1.35 : 1; }

  /** let go of whatever is hitched on behind, and remember the lap it was lost on */
  unhook(car: Car) {
    if (car.towing) car.parted = car.laps + 1;
    super.unhook(car);
  }

  protected onWreck(c: Car, by: Car) { this.award(by, 1000, 'WRECKED ' + c.name.toUpperCase()); }
  protected onWall(c: Car, by: Car) {
    if (!by.wrecked && this.countdown <= 0) this.award(by, c.damage.stands ? 100 : 500, (c.damage.stands ? 'WALL OFF ' : 'FLATTENED ') + c.name.toUpperCase());
  }
  protected onFlat(c: Car, by: Car) {
    if (this.show && this.countdown <= 0) this.show.flattened(c.model.name, c.model.cls === 'coach');
    else if (!by.wrecked && this.countdown <= 0) this.award(by, 500, 'FLATTENED ' + c.name.toUpperCase());
  }
  protected onHit(c: Car, by: Car, dmg: number) {
    if (by.wrecked || this.countdown > 0) return;
    const pts = Math.round(dmg * 10);
    if (!this.show) by.score += pts;
    if (pts >= 120 && !this.show && !this.event) this.events.push({ t: 'points', car: by.id, pts, reason: pts >= 300 ? 'MONSTER HIT' : 'BIG HIT' });
    const cd = this.spinCooldown.get(c.id) ?? 0;
    if (Math.abs(c.angVel) > 3.2 && cd <= 0) {
      this.spinCooldown.set(c.id, 2.5);
      this.award(by, 150, 'SPUN ' + c.name.toUpperCase());
    }
  }

  /** start scoring the first car's run */
  startShow() { this.show = new Freestyle(this, this.cars[0]); }

  private award(c: Car, pts: number, reason: string) {
    if (this.show || this.event) return; // these keep their own score
    c.score += pts;
    this.events.push({ t: 'points', car: c.id, pts, reason });
  }

  /** seconds a rival lies still on its side or roof before its crew has it back on its wheels */
  static readonly RIGHTING = 3;
  /** seconds a rival can get nowhere in a race, or be off the course, before somebody fetches it */
  static readonly FETCH = 10;
  static readonly OFF = 5;
  /** how far it has to get by itself before being fetched again counts as another matter, in points of the centre line, and how many times it is fetched for the same one */
  static readonly AWAY = 40;
  static readonly HELP = 2;
  /**
   * Fetch a rival and put it back where it left the course, or a little before: it never gets round by being carried. One that
   * has two wheels off, or that is no better for having been fetched, is out. False if it is. On a long course in the rough it is towed on past what stopped it, as the player is.
   */
  fetch(c: Car): boolean {
    const r = c.rig, at = this.progress(c), off = c.damage.wheelOff.filter(Boolean).length;
    if (Math.abs(at - r.helpedAt) > World.AWAY) { r.helpedAt = at; r.helped = 0; }
    if (off * 2 >= c.damage.wheels.length && off || r.helped >= (this.arena.course ? 5 : World.HELP)) { this.wreck(c, 'stuck'); return false; }
    r.helped++;
    this.putBack(c, !!this.arena.course);
    return true;
  }
  private rightRivals(dt: number) {
    const line = this.arena.centerline;
    for (const c of this.cars) {
      const r = c.rig;
      if (c.isPlayer || c.model.trailer || c.wrecked || c.scrap || this.event || (this.arena.desert && this.raceLaps) || (this.mode === 'sandbox' && (this.arena.parked || this.arena.desert))) continue;
      // up on the bank beside a track: nothing to race on up there
      r.lost = line && !this.arena.inside(c.pos, 0) ? r.lost + dt : 0;
      // or wedged in a heap that nobody in it can drive out of
      if (Math.hypot(c.pos.x - r.mark.x, c.pos.y - r.mark.y) > 8) { r.mark = { ...c.pos }; r.idle = 0; }
      else if (this.raceLaps && !c.finished && this.countdown <= 0 && !this.held.has(c.id)) r.idle += dt;
      if (r.lost > World.OFF || r.idle > World.FETCH) { r.lost = r.idle = 0; if (this.raceLaps && !c.finished) this.fetch(c); else this.putBack(c, false); r.mark = { ...c.pos }; continue; }
      if (r.still <= World.RIGHTING) continue;
      if (line) { const a = line[c.trackIdx], b = line[(c.trackIdx + 2) % line.length]; c.angle = Math.atan2(b.y - a.y, b.x - a.x); }
      r.right(landOf(this.arena));
      this.events.push({ t: 'righted', car: c.id });
    }
  }
}
