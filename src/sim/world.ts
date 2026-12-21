import { Arena, distToLine, distToLineNear, groundAt } from './arena';
import { Car } from './car';
import { carVsCar, carVsWorld, Contact, resolve } from './collide';
import { ControlInput } from './types';
import type { PanelId } from './damage';
import { Rng, clamp } from './vec';

export type SimEvent =
  | { t: 'impact'; x: number; y: number; s: number; a: number; b: number; dmg: number }
  | { t: 'scrape'; x: number; y: number; s: number; a: number }
  | { t: 'wheeloff'; car: number; i: number }
  | { t: 'panel'; car: number; panel: PanelId }
  | { t: 'fire'; car: number }
  | { t: 'misfire'; car: number }
  | { t: 'wreck'; car: number; by: number }
  | { t: 'points'; car: number; pts: number; reason: string }
  | { t: 'lap'; car: number; time: number; best: boolean };

export type Mode = 'sandbox' | 'lcs' | 'track';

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

  constructor(public arena: Arena, public mode: Mode, seed = 1234, public timeLimit = 300) {
    this.rng = new Rng(seed);
    this.countdown = mode === 'sandbox' ? 0 : 3.5;
  }

  car(id: number) { return this.cars.find((c) => c.id === id); }
  get alive() { return this.cars.filter((c) => !c.wrecked); }

  step(dt: number, inputs: Map<number, ControlInput>) {
    if (this.finished) return;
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
    for (let s = 0; s < this.substeps; s++) {
      for (const c of this.cars) {
        c.step(h, this.arena.gripAt ? this.arena.gripAt(c.trackIdx) : this.arena.surfaceGrip);
        if (this.arena.jumps?.length) this.vertical(c, h, rnd);
      }
      const contacts: Contact[] = [];
      for (let i = 0; i < this.cars.length; i++) {
        for (let j = i + 1; j < this.cars.length; j++) {
          const ct = carVsCar(this.cars[i], this.cars[j]);
          if (ct) contacts.push(ct);
        }
        carVsWorld(this.cars[i], this.arena, contacts);
      }
      for (const ct of contacts) this.handleContact(ct, rnd);
    }

    for (const c of this.cars) {
      c.sinceContact += dt;
      if (c.wrecked) continue;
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
        const idx = near.d < (this.arena.trackWidth ?? 15) ? near.idx : distToLine(line, c.pos).idx;
        if (c.trackProgress(idx, line.length, this.time))
          this.events.push({ t: 'lap', car: c.id, time: c.lastLap, best: !prevBest || c.lastLap < prevBest });
      }
    }

    if (this.mode === 'lcs' && this.countdown <= 0) {
      if (this.alive.length <= 1 || this.time >= this.timeLimit) this.finished = true;
    }
  }

  private wreck(c: Car) {
    c.wreckedAt = this.time;
    const by = this.time - c.lastHitTime < 8 ? c.lastHitBy : -1;
    this.events.push({ t: 'wreck', car: c.id, by });
    const k = by >= 0 ? this.car(by) : undefined;
    if (k && !k.wrecked) this.award(k, 1000, 'WRECKED ' + c.name.toUpperCase());
  }

  private award(c: Car, pts: number, reason: string) {
    c.score += pts;
    this.events.push({ t: 'points', car: c.id, pts, reason });
  }

  private handleContact(ct: Contact, rnd: () => number) {
    const { a, b } = ct;
    const r = resolve(ct, b ? 0.4 : 0.5);
    if (r.tangentSpeed > 4 && r.impactSpeed < 3) this.events.push({ t: 'scrape', x: ct.p.x, y: ct.p.y, s: r.tangentSpeed, a: a.id });
    if (r.impactSpeed < 1.8) return;
    a.sinceContact = 0;
    if (b) b.sinceContact = 0;
    const dealt = this.damageCar(a, ct.p, ct.n, r.impactSpeed, b ? Math.sqrt(b.mass / a.mass) : 1.15, rnd, b);
    let dealtB = 0;
    if (b) dealtB = this.damageCar(b, ct.p, { x: -ct.n.x, y: -ct.n.y }, r.impactSpeed, Math.sqrt(a.mass / b.mass), rnd, a);
    this.events.push({ t: 'impact', x: ct.p.x, y: ct.p.y, s: r.impactSpeed, a: a.id, b: b ? b.id : -1, dmg: dealt + dealtB });
  }

  /** Ramps and flight: the car rides the ground, leaves it when the ground falls away faster than gravity, and lands hard. */
  private vertical(c: Car, dt: number, rnd: () => number) {
    const gh = groundAt(this.arena, c.pos);
    const groundRate = (gh - c.gPrev) / dt;
    c.vz -= 9.81 * dt;
    c.z += c.vz * dt;
    if (c.z <= gh) {
      const rel = c.vz - groundRate;
      if (c.air > 0.2 && rel < -2.5) {
        this.events.push({ t: 'impact', x: c.pos.x, y: c.pos.y, s: -rel, a: c.id, b: -1, dmg: 0 });
        c.pitchRate -= rel * 0.25;
        const over = -rel - 5;
        if (over > 0 && !c.wrecked && !this.invincible.has(c.id)) {
          const d = c.damage;
          d.chassis -= over * 0.012;
          for (let i = 0; i < 4; i++) {
            if (d.wheelOff[i]) continue;
            d.wheels[i] -= over * (0.03 + rnd() * 0.04);
            d.toe[i] = clamp(d.toe[i] + (rnd() - 0.5) * over * 0.01, -0.12, 0.12);
            if (d.wheels[i] <= 0) { d.wheels[i] = 0; d.wheelOff[i] = true; this.events.push({ t: 'wheeloff', car: c.id, i }); }
          }
          if (d.wrecked) this.wreck(c);
        }
      }
      c.z = gh;
      c.vz = groundRate;
      c.air = 0;
    } else c.air += dt;
    c.gPrev = gh;
    // body follows the slope it sits on, and noses down slowly in the air
    if (c.grounded) {
      const f = c.forward;
      const slope = (groundAt(this.arena, { x: c.pos.x + f.x * 0.8, y: c.pos.y + f.y * 0.8 }) - groundAt(this.arena, { x: c.pos.x - f.x * 0.8, y: c.pos.y - f.y * 0.8 })) / 1.6;
      c.airPitch += (slope - c.airPitch) * Math.min(1, dt * 14);
    } else c.airPitch = Math.max(-0.22, c.airPitch - 0.3 * dt);
  }

  private damageCar(c: Car, p: { x: number; y: number }, pushDir: { x: number; y: number }, speed: number, massFactor: number, rnd: () => number, other: Car | null) {
    if (c.wrecked || this.invincible.has(c.id)) return 0;
    const l = c.toLocal(p);
    // n pushes `a` away from `b`; for the car being dented, the push direction is into its body
    const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
    const dl = { x: pushDir.x * ca + pushDir.y * sa, y: -pushDir.x * sa + pushDir.y * ca };
    // snap the contact point onto the body outline so the dent starts at the skin
    const E = c.ext;
    const lp = { x: clamp(l.x, -E.rear, E.front), y: clamp(l.y, -E.left, E.right) };
    const wheels = [0, 1, 2, 3].map((i) => c.wheelBase(i));
    const res = c.damage.applyImpact(speed, massFactor, lp.x, lp.y, dl.x, dl.y, wheels, rnd, c.model.wheelRadius);
    c.updateExtents();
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
        other.score += pts;
        if (pts >= 120) this.events.push({ t: 'points', car: other.id, pts, reason: pts >= 300 ? 'MONSTER HIT' : 'BIG HIT' });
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
