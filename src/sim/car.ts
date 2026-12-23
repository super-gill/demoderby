import { CarModel, modelHandling } from './data';
import { Damage, Loadout, DEFAULT_LOADOUT, loadoutMass } from './damage';
import { Monster } from './monster';
import { Rig } from './rig';
import { ControlInput, Handling, NO_INPUT } from './types';
import { Vec, clamp, lerp } from './vec';

const G = 9.81;
const DEG = Math.PI / 180;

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
  /** AI personality label for display */
  tag = '';
  color: string;
  number: number;
  model: CarModel;
  handling: Handling;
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

  /** set on vehicles standing on four separately sprung wheels */
  mon?: Monster;
  /** set on vehicles running on the one physics engine (rig.ts), which will be all of them */
  rig?: Rig;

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
  private fy = [0, 0, 0, 0];
  wheels: WheelState[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, slip: 0, spin: 0, load: 1 }));

  score = 0;
  lastHitBy = -1;
  lastHitTime = -99;
  wreckedAt = -1;
  sinceContact = 0;
  /** seconds since this car hit, or was hit by, another car (derby no-contact rule) */
  sinceCarHit = 0;
  /** race tracks: nearest centre-line index, laps done, lap timing */
  trackIdx = 0;
  /** height above the flat floor, vertical speed, time off the ground, ground height last step */
  z = 0;
  vz = 0;
  air = 0;
  gPrev = 0;
  /** visual pitch from ramps and flight (slope, + = nose up) */
  airPitch = 0;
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
    if (model.monster) this.mon = new Monster(this.mass, model.monster);
  }

  applyHandling() {
    const h = this.handling;
    this.mass = h.mass + loadoutMass(this.damage.loadout);
    this.invMass = 1 / this.mass;
    const L = this.model.length, W = this.model.width;
    this.invInertia = 1 / ((this.mass * (L * L + W * W)) / 12 * h.inertiaScale);
  }

  updateExtents() {
    // a monster truck meets the world with its wheels, not its bodywork
    const f = this.model.monster;
    this.ext = f ? { front: f.halfL, rear: f.halfL, left: f.halfW, right: f.halfW } : this.damage.deform.extents();
    this.rig?.dent();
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
  corners(): Vec[] {
    const e = this.ext;
    return [this.toWorld(e.front, -e.left), this.toWorld(e.front, e.right), this.toWorld(-e.rear, e.right), this.toWorld(-e.rear, -e.left)];
  }
  insideLocal(l: Vec, pad = 0) {
    const e = this.ext;
    return l.x <= e.front + pad && l.x >= -e.rear - pad && l.y <= e.right + pad && l.y >= -e.left - pad;
  }

  /** Wheel positions in local coords: FL FR RL RR */
  /** wheel position with any shove from crushed structure */
  wheelLocal(i: number): Vec {
    const b = this.wheelBase(i), s = this.damage.wheelShift[i];
    return { x: b.x + s.x, y: b.y + s.y };
  }

  /** where the wheel is mounted on an undamaged frame */
  wheelBase(i: number): Vec {
    const h = this.handling;
    const a = h.wheelbase * (1 - h.cgFront);
    const b = h.wheelbase * h.cgFront;
    const x = i < 2 ? a : -b;
    const y = (i % 2 === 0 ? -1 : 1) * (this.model.monster?.wheelY ?? this.halfW - 0.22);
    return { x, y };
  }

  applyImpulse(px: number, py: number, rx: number, ry: number) {
    this.vel.x += px * this.invMass;
    this.vel.y += py * this.invMass;
    this.angVel += (rx * py - ry * px) * this.invInertia;
    if (this.mon) return; // its body moves on its own suspension
    // a shove rocks the body on its springs
    const f = this.forward;
    const dvF = (px * f.x + py * f.y) * this.invMass, dvR = (-px * f.y + py * f.x) * this.invMass;
    this.rollRate = clamp(this.rollRate + dvR * 0.06, -3, 3);
    this.pitchRate = clamp(this.pitchRate + dvF * 0.04, -3, 3);
  }

  /** One physics substep of driving dynamics. */
  step(dt: number, surfaceGrip: number) {
    if (this.mon?.tumble) return; // not driving, tumbling: see tumble.ts
    const h = this.handling;
    const dmg = this.damage;
    const ctl = this.wrecked ? NO_INPUT : this.controls;
    const fx = Math.cos(this.angle), fy = Math.sin(this.angle);
    const rx = -fy, ry = fx;
    const vF = this.vel.x * fx + this.vel.y * fy;
    const vR = this.vel.x * rx + this.vel.y * ry;
    const speed = Math.hypot(this.vel.x, this.vel.y);

    // --- suspension: body angles chase the measured acceleration through a damped spring ---
    // (a monster truck works its own out, wheel by wheel, in monster.ts)
    const rg = (h.rollGain * DEG) / G, pg = (h.pitchGain * DEG) / G;
    const wr = 2 * Math.PI * h.rollFreq, wp = 2 * Math.PI * h.pitchFreq;
    if (!this.mon) {
    this.rollRate += (-wr * wr * (this.roll - this.aLat * rg) - 2 * h.rollDamping * wr * this.rollRate) * dt;
    this.roll = clamp(this.roll + this.rollRate * dt, -0.2, 0.2);
    this.pitchRate += (-wp * wp * (this.pitch - this.aLong * pg) - 2 * h.pitchDamping * wp * this.pitchRate) * dt;
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -0.15, 0.15);
    }
    // load transfer follows the body, not the instantaneous force: that lag is what lets a car be flicked
    const ayEff = rg > 1e-6 ? this.roll / rg : this.aLat;
    const axEff = pg > 1e-6 ? this.pitch / pg : this.aLong;

    // --- steering ---
    const lock = h.steerMax * lerp(1, h.steerHighSpeed, clamp(speed / 30, 0, 1)) * dmg.steerLockFactor();
    let target = ctl.steer * lock;
    if (vF > 3 && h.counterSteer > 0) {
      const beta = Math.atan2(vR, vF);
      target += clamp(beta * h.counterSteer * 1.6, -lock, lock);
    }
    target = clamp(target, -h.steerMax, h.steerMax);
    target += (1 - dmg.steering) * dmg.steerPull * 0.07;
    const ds = h.steerSpeed * dt;
    this.steerAngle += clamp(target - this.steerAngle, -ds, ds);

    // --- drive & brake demand ---
    const power = h.enginePower * 1000 * dmg.powerFactor() * (dmg.loadout.engineTune === 'hot' ? 1.15 : 1);
    let driveForce = 0;
    let brake = 0;
    if (ctl.throttle > 0) {
      if (vF < -0.5) brake = ctl.throttle;
      else driveForce = Math.min(h.maxDriveForce, power / Math.max(Math.abs(vF), 1)) * ctl.throttle;
    }
    if (ctl.brake > 0) {
      if (vF > 0.8) brake = Math.max(brake, ctl.brake);
      else driveForce -= Math.min(h.reverseForce, power / Math.max(Math.abs(vF), 1)) * ctl.brake * dmg.powerFactor();
    }
    const driven = h.drive === 'RWD' ? [2, 3] : h.drive === 'FWD' ? [0, 1] : [0, 1, 2, 3];
    const perDrive = driveForce / driven.length;

    // --- wheel loads ---
    const track = this.halfW * 2 - 0.44;
    const staticF = (this.mass * G * h.cgFront) / 2, staticR = (this.mass * G * (1 - h.cgFront)) / 2;
    const longT = (this.mass * axEff * h.cgHeight) / h.wheelbase / 2;
    const latT = (this.mass * ayEff * h.cgHeight) / track;
    const loads = this.mon ? this.mon.load : [
      staticF - longT + latT * h.rollBalance, staticF - longT - latT * h.rollBalance,
      staticR + longT + latT * (1 - h.rollBalance), staticR + longT - latT * (1 - h.rollBalance),
    ].map((n) => (this.grounded ? Math.max(0, n) : 0));

    let sumF = 0, sumR = 0;
    for (let i = 0; i < 4; i++) {
      const wl = this.wheelLocal(i);
      const front = i < 2;
      const wrx = wl.x * fx - wl.y * fy, wry = wl.x * fy + wl.y * fx;
      const ws = this.wheels[i];
      ws.x = this.pos.x + wrx; ws.y = this.pos.y + wry;
      // wheel heading: steering on the fronts, plus toe from bent suspension
      const toe = dmg.toe[i] * 0.45 + (this.mon && !front ? this.mon.rearSteer : 0); // bent suspension is felt, not crippling
      let dx: number, dy: number;
      if (front) {
        const c2 = Math.cos(this.steerAngle + toe), s2 = Math.sin(this.steerAngle + toe);
        dx = fx * c2 - fy * s2; dy = fx * s2 + fy * c2;
      } else if (toe) {
        const c2 = Math.cos(toe), s2 = Math.sin(toe);
        dx = fx * c2 - fy * s2; dy = fx * s2 + fy * c2;
      } else { dx = fx; dy = fy; }
      const lx = -dy, ly = dx;
      const pvx = this.vel.x - this.angVel * wry;
      const pvy = this.vel.y + this.angVel * wrx;
      const vLong = pvx * dx + pvy * dy;
      const vLat = pvx * lx + pvy * ly;

      const N = loads[i];
      const Nst = front ? staticF : staticR;
      ws.load = N / Nst;
      // load sensitivity: a tyre carrying double weight does not give double grip
      const sens = clamp(1 - h.loadSensitivity * (N / Nst - 1), 0.5, 1.35);
      let mu = (front ? h.gripFront : h.gripRear) * dmg.wheelGrip(i) * surfaceGrip * sens;
      if (dmg.loadout.tyres === 'dirt') mu *= 1.06;
      if (dmg.loadout.tyres === 'reinforced') mu *= 0.96;
      const handbrake = ctl.handbrake && !front;
      if (handbrake) mu *= h.handbrakeGrip;
      const maxF = mu * N;

      // longitudinal
      let Fx = driven.includes(i) ? perDrive : 0;
      if (this.mon?.stand) Fx *= 1 + Math.abs(this.mon.stand); // two wheels in the air: the other two get all of it
      let lockup = 0;
      // (a dead coach is left rolling: with its brakes on, nothing in a race could shift it out of the way)
      if (brake > 0 || handbrake || this.wrecked) {
        const bf = this.wrecked ? maxF * (this.model.bus ? 0.12 : 0.7) : handbrake ? Math.max(maxF * 0.9, 1500) : (h.brakeForce / 4) * brake * (front ? 1.15 : 0.85);
        const stopF = (Math.abs(vLong) * this.mass * 0.25) / dt;
        Fx -= Math.sign(vLong) * Math.min(bf, stopF);
        if (bf > maxF) lockup = 1;
      }
      if (dmg.wheelOff[i]) Fx -= Math.sign(vLong) * Math.min(N * 0.6 + 800, (Math.abs(vLong) * this.mass * 0.25) / dt);

      // lateral, from slip angle, built up over the tyre's relaxation length
      const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 1.5));
      const s = Math.abs(slip) / h.peakSlip;
      const curve = s < 1 ? Math.sin((s * Math.PI) / 2) : Math.max(h.slideGrip, 1 - (1 - h.slideGrip) * Math.min(1, (s - 1) / 1.5));
      const FyT = -Math.sign(slip) * curve * maxF;
      const wheelSpeed = Math.hypot(pvx, pvy);
      const k = Math.min(1, (wheelSpeed * dt) / Math.max(0.05, h.relaxLength) + dt * 4);
      this.fy[i] += (FyT - this.fy[i]) * k;
      let Fy = this.fy[i];
      // friction circle: wheelspin and braking eat into cornering grip
      const tot = Math.hypot(Fx, Fy);
      let spin = lockup;
      if (tot > maxF && tot > 0) {
        const kk = maxF / tot;
        if (Math.abs(Fx) > maxF * 0.5) spin = Math.max(spin, 1 - kk);
        Fx *= kk; Fy *= kk;
      }
      // never push past zero lateral velocity in one step (stops jitter at low speed)
      const rn = wrx * ly - wry * lx;
      const kEff = this.invMass + rn * rn * this.invInertia;
      const maxImp = Math.abs(vLat) / kEff;
      if (Math.abs(Fy * dt) > maxImp) { Fy = Math.sign(Fy) * maxImp / dt; this.fy[i] = Fy; }

      const Fwx = dx * Fx + lx * Fy, Fwy = dy * Fx + ly * Fy;
      this.vel.x += Fwx * this.invMass * dt;
      this.vel.y += Fwy * this.invMass * dt;
      this.angVel += (wrx * Fwy - wry * Fwx) * this.invInertia * dt;
      sumF += Fwx * fx + Fwy * fy;
      sumR += Fwx * rx + Fwy * ry;
      ws.slip = s > 1 ? Math.min(2, s - 0.7) : 0;
      ws.spin = spin;
    }

    // aero drag and rolling resistance
    if (speed > 0.05) {
      const drag = h.drag * speed * speed + h.rolling;
      const dv = Math.min(speed, (drag * this.invMass) * dt);
      this.vel.x -= (this.vel.x / speed) * dv;
      this.vel.y -= (this.vel.y / speed) * dv;
      sumF -= (vF / speed) * drag;
    }
    if (speed < 1) this.angVel *= 1 - 3 * dt;

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.angle += this.angVel * dt;

    // measured body-frame acceleration (what the springs feel)
    this.aLong = clamp(sumF * this.invMass, -25, 25);
    this.aLat = clamp(sumR * this.invMass, -25, 25);
  }
}
