import type { Livery } from './livery';
import { CarModel, axlesAt, modelHandling, pairAt, wheelCount } from './model';
import { Damage, Loadout, DEFAULT_LOADOUT, WALLS, loadoutMass } from './damage';
import { Rig } from './rig';
import { ControlInput, Handling, NO_INPUT } from './types';
import { Vec, clamp } from './vec';

export interface WheelState {
  /** world position */
  x: number; y: number;
  slip: number; // 0..1+ how hard the tyre is sliding (for skids, squeal, dust)
  spin: number; // wheelspin / lockup amount
  load: number; // 0..2, load relative to static (for HUD / telemetry)
}

let nextId = 1;

export class Car {
  id: number;
  name: string;
  isPlayer = false;
  /** the driver answerable for it: itself, or for a trailer whoever brought it, still hitched up or not */
  owner: Car = this;
  get towing(): Car | null { return this.rig.tow?.back.car ?? null; }
  get towedBy(): Car | null { return this.rig.tug?.front.car ?? null; }
  /** AI personality label for display */
  tag = '';
  color: string;
  number: number;
  /** what is painted on it, if anything is. Give it a new one to change it */
  livery?: Livery;
  model: CarModel;
  handling: Handling;
  /** which way its turret points, from straight ahead, rad. Nothing turns it yet */
  aim = 0;
  damage: Damage;

  pos: Vec;
  vel: Vec = { x: 0, y: 0 };
  angle: number;
  angVel = 0;

  halfL: number;
  halfW: number;
  /** collision box, shrinks as the body crumples */
  ext = { front: 0, rear: 0, left: 0, right: 0 };
  mass = 1;
  invMass = 1;
  invInertia = 1;

  /** the physics of it: what it is standing on and how it moves. The numbers here are a flat view of that */
  readonly rig: Rig;

  controls: ControlInput = { ...NO_INPUT };
  steerAngle = 0;
  /** body-frame acceleration measured from tyre + drag forces (m/s2) */
  aLong = 0;
  aLat = 0;
  /** suspension state: body roll and pitch (rad) and their rates. Positive roll = left side down; positive pitch = nose up. */
  roll = 0;
  rollRate = 0;
  pitch = 0;
  pitchRate = 0;
  /** left then right on each axle, front to back */
  wheels: WheelState[];

  /** left out to be driven over: nobody is in it, and it is in no race or derby */
  scrap = false;
  score = 0;
  lastHitBy = -1;
  lastHitTime = -99;
  wreckedAt = -1;
  /** its driver walked away from it, which is last whatever anybody else does */
  left = false;
  /** the last time it was put back on the course: when, where on the centre line, and how many goes that is at the same spot */
  putBackAt = { time: -99, idx: -99, goes: 0 };
  sinceContact = 0;
  /** seconds since this car hit, or was hit by, another car (derby no-contact rule) */
  sinceCarHit = 0;
  /** race tracks: nearest centre-line index, laps done, lap timing */
  trackIdx = 0;
  /** height above the flat floor, vertical speed, time off the ground */
  z = 0;
  vz = 0;
  air = 0;
  /** stands on big wheels of its own outside the bodywork: a monster or trophy truck */
  get truck() { return !!this.model.monster; }
  get grounded() { return this.air < 0.06; }
  laps = 0;
  lapStart = 0;
  lastLap = 0;
  bestLap = 0;
  private halfway = false;
  get pastHalf() { return this.halfway; }
  finished = false;
  /** the lap it was on when it lost what it was towing, 0 if it has not, and whether it still had it at the flag */
  parted = 0;
  brought = false;
  finishTime = 0;
  /** advance lap state from the centre-line index; returns true on a completed lap */
  trackProgress(idx: number, n: number, time: number) {
    const prev = this.trackIdx;
    this.trackIdx = idx;
    if (Math.abs(idx - n / 2) < n * 0.15) this.halfway = true;
    if (this.halfway && prev > n * 0.8 && idx < n * 0.2) {
      this.halfway = false;
      this.laps++;
      this.lastLap = time - this.lapStart;
      this.lapStart = time;
      if (!this.bestLap || this.lastLap < this.bestLap) this.bestLap = this.lastLap;
      return true;
    }
    return false;
  }

  constructor(model: CarModel, name: string, color: string, number: number, pos: Vec, angle: number, loadout: Loadout = DEFAULT_LOADOUT, handling?: Handling) {
    this.id = nextId++;
    this.model = model;
    this.wheels = Array.from({ length: wheelCount(model) }, () => ({ x: 0, y: 0, slip: 0, spin: 0, load: 1 }));
    this.name = name;
    this.color = color;
    this.number = number;
    this.pos = { ...pos };
    this.angle = angle;
    this.halfL = model.length / 2;
    this.halfW = model.width / 2;
    this.handling = handling ? { ...handling } : modelHandling(model);
    this.damage = Damage.forModel(loadout, model);
    this.applyHandling();
    this.updateExtents();
    this.rig = new Rig(this);
  }

  applyHandling() {
    const h = this.handling;
    // half of what a caravan weighs is what can fall off or out of it
    const t = this.model.trailer, gone = t ? 0.25 * (this.damage.spilt / Math.max(1, t.aboard.length)) + 0.04 * WALLS.filter((w) => !this.damage.attached(w)).length : 0;
    this.mass = (h.mass + loadoutMass(this.damage.loadout)) * (1 - gone);
    this.invMass = 1 / this.mass;
    const L = this.model.length, W = this.model.width;
    this.invInertia = 1 / ((this.mass * (L * L + W * W)) / 12 * h.inertiaScale);
  }

  updateExtents() {
    // a monster truck meets the world with its wheels, not its bodywork
    const f = this.model.monster;
    this.ext = f ? { front: f.halfL, rear: f.halfL, left: f.halfW, right: f.halfW } : this.damage.deform.extents();
    this.rig?.dent(); // (not there yet the first time)
  }

  /** how much further each end reaches than any ordinary car's: 0 for all of them, 2 m for a coach */
  get extra() { return Math.max(0, this.model.length / 2 - 2.7); }
  /** the point along its middle nearest to p, for steering round something long. An ordinary car counts as its centre */
  nearest(p: Vec): Vec {
    const e = this.extra;
    return e ? this.toWorld(clamp(this.toLocal(p).x, -e, e), 0) : this.pos;
  }

  get wrecked() { return this.wreckedAt >= 0; }
  get speed() { return Math.hypot(this.vel.x, this.vel.y); }
  get forward(): Vec { return { x: Math.cos(this.angle), y: Math.sin(this.angle) }; }
  get right(): Vec { return { x: -Math.sin(this.angle), y: Math.cos(this.angle) }; }

  toWorld(lx: number, ly: number): Vec {
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return { x: this.pos.x + lx * c - ly * s, y: this.pos.y + lx * s + ly * c };
  }
  toLocal(p: Vec): Vec {
    const dx = p.x - this.pos.x, dy = p.y - this.pos.y;
    const c = Math.cos(this.angle), s = Math.sin(this.angle);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
  }

  /** wheel position with any shove from crushed structure */
  wheelLocal(i: number): Vec {
    const b = this.wheelBase(i), s = this.damage.wheelShift[i];
    return { x: b.x + s.x, y: b.y + s.y };
  }

  /** where the wheel is mounted on an undamaged frame */
  wheelBase(i: number): Vec {
    const x = axlesAt(this.model, this.handling)[i >> 1];
    const y = (i % 2 === 0 ? -1 : 1) * pairAt(this.model, i >> 1).y;
    return { x, y };
  }
}
