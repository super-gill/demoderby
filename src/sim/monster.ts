import { Arena, groundAt, wallTopAt } from './arena';
import type { Car } from './car';
import { OFF_ROAD, OffRoad } from './data';
import { Contact, carVsCar, project } from './collide';
import { Squash, cabinShare, carTop } from './squash';
import type { Terrain } from './terrain';
import { TIP_PITCH, TIP_ROLL, Tumble, holdUp } from './tumble';
import { Vec, clamp } from './vec';
import type { SimEvent } from './world';

const G = 9.81;
/** share of a bottomed-out landing the bump stops give back in a freestyle arena */
export const SOAK = 0.3;
/** how fast the driver can turn it over off a steep ramp, rad/s */
const FLIP_RATE = 2.9;

/** how far a tyre bulges down to stay on ground falling away from it, m */
const SQUISH = 0.05;
const LEVEL_GROUND = { pitch: 0, roll: 0 };

/** something that hurt it from underneath or in a roll: a wheel slammed up (`wheel`), or bodywork meeting the ground at a point on it, pushed along `n`. All in its own frame */
export interface Knock { speed: number; wheel?: number; x: number; y: number; n: [number, number, number] }

export type CrushFn = (victim: Car, lost: { cabin: number; body: number }, lx: number, ly: number) => void;

/** Points round the bottom of a tyre, as fractions of its radius fore (+) and aft (-) of the hub */
const ARC = Array.from({ length: 17 }, (_, i) => ((i - 8) / 8) * 0.97);
const ACROSS = [-0.38, 0, 0.38];

/**
 * Extra state for a vehicle that stands on four sprung wheels: the monster truck and the trophy truck.
 * Ordinary cars are flat boxes that shove each other. Here each wheel has its own height and rolls over
 * whatever is beneath it: dirt, ramps, rough ground or, if it is heavy enough, other cars.
 * Climbing, rearing up, see-sawing over a roof and bouncing on landing all come out of that.
 * `CarModel.monster` says how a particular vehicle is sprung.
 */
export class Monster {
  /** height of the bottom of each tyre */
  wz = [0, 0, 0, 0];
  private surf = [0, 0, 0, 0];
  /** how fast each wheel is moving up or down, where wheels have weight of their own, and how far each is pushed up from hanging free */
  private wv = [0, 0, 0, 0];
  private comp = [0, 0, 0, 0];
  private spring = [0, 0, 0, 0];
  /** wheels with nothing under them */
  private free = [false, false, false, false];
  /** height of the ground under its middle: 0 except on rolling terrain */
  floor = 0;
  readonly sus;
  /** wheels up on a wall, and wheels following them up it: with one axle on top, the other climbs after it */
  atop = [false, false, false, false];
  follow = [false, false, false, false];
  /** vertical force on each tyre, N */
  load: number[];
  /** ids of the cars each wheel is up on */
  on: number[][] = [[], [], [], []];
  spin = [0, 0, 0, 0];
  rearSteer = 0;
  /** 0..1, up on one axle with the other in the air: rear axle positive, front negative */
  stand = 0;
  /** seconds it has been up like that */
  standT = 0;
  /** set while it is too far over to drive */
  tumble: Tumble | null = null;
  /** seconds spent lying on its side or roof */
  overFor = 0;
  /** seconds since it tipped past driving */
  private tipT = 0;
  /** it left a steep ramp nose-high, so the driver can flip it: seconds spent turning it so far, -1 = not that kind of jump */
  flipT = -1;
  /** hardest hit lately, fading, and seconds since one was last reported */
  private din = 0;
  private quiet = 9;
  /** knocks taken since the world last dealt with them; only kept for a vehicle they can hurt */
  knocks: Knock[] = [];
  /** counts down to the next crunch report */
  private crunchT = 0;

  constructor(mass: number, spec: OffRoad) {
    this.sus = { ...OFF_ROAD, ...spec };
    this.load = [0, 1, 2, 3].map(() => (mass * G) / 4);
  }

  /** stand it on the ground where it is */
  settle(t: Car, arena: Arena) {
    this.floor = arena.terrain ? groundAt(arena, t.pos) : 0;
    t.z = this.floor;
    this.reset();
  }

  get riding() { return this.on.some((o) => o.length > 0); }

  reset() {
    this.wz.fill(this.floor); this.surf.fill(this.floor);
    this.wv.fill(0); this.comp.fill(0); this.spring.fill(0);
    this.on = [[], [], [], []];
    this.atop.fill(false); this.follow.fill(false);
    this.tumble = null;
    this.overFor = 0;
    this.stand = this.standT = 0;
    this.flipT = -1;
    this.knocks = [];
  }

  /** leaving the ground: is this a jump it can be flipped off? Only if it was thrown up steeply, nose first */
  leave(t: Car, arena: Arena, nose: number) { this.flipT = arena.flips && nose > 0.3 && t.vz > 5 && t.vz > t.speed * 0.6 ? 0 : -1; }

  /**
   * Twist per kg from the driver while turning it over: throttle takes the nose up and over, brake brings it
   * back down. Letting go steadies it. `rate` is how fast the nose is rising.
   */
  flipTwist(thr: number, brk: number, rate: number, upright: number, dt: number) {
    if (this.flipT < 0) return 0;
    const way = thr - brk;
    if (!way) return upright > 0.3 ? -rate * 4 : 0;
    this.flipT += dt;
    return clamp((way * (FLIP_RATE + 0.8 * this.flipT) - rate) * 14, -26, 26);
  }

  /**
   * How loud a hit on the bodywork should be, 0 for not worth a sound. The first one, or one clearly harder than
   * the last few, is a slam. The rest of a roll is duller thumps with room between them.
   */
  thump(hit: number) {
    const slam = hit > 1.6 && this.quiet > 0.18 && hit > this.din * 1.3 + 0.6;
    const loud = slam ? 1 : hit > 1.6 && this.quiet > 0.38 ? clamp(0.12 + hit * 0.05, 0.2, 0.45) : 0;
    this.din = Math.max(this.din, hit);
    if (loud) this.quiet = 0;
    return loud;
  }

  /** put it back on its wheels where it lies */
  flip(t: Car) {
    t.pitch = t.roll = t.pitchRate = t.rollRate = t.angVel = t.vz = 0;
    t.vel = { x: 0, y: 0 };
    // lying on top of a car it comes up on its wheels up there
    const under = [...(this.tumble?.over ?? [])], low = this.tumble?.low ?? 0, bank = this.tumble?.bank ?? 0;
    this.reset();
    this.on = this.on.map(() => [...under]);
    t.z = Math.max(this.floor + 0.6, under.length ? low + 0.3 : 0, bank && bank + 0.6);
    if (bank) this.wz.fill(bank);
    t.updateExtents();
  }

  /**
   * Sideways contact between the wheels and other cars. A tyre meeting a car roughly head-on climbs it,
   * one that meets it side-on is just a wall of rubber and collides like anything else.
   */
  contacts(t: Car, o: Car, out: Contact[]) {
    if (this.tumble) {
      // lying there it is an obstacle like any other, unless it is on top of them or passing overhead
      const ct = carVsCar(t, o);
      if (!ct) this.tumble.over.delete(o.id);
      // a real side-on hit is caught within a few centimetres. Any deeper and it came from above, or rolled over into them
      else if (this.tumble.low - this.floor > 0.9 || ct.depth > 0.15) this.tumble.over.add(o.id);
      else if (!this.tumble.over.has(o.id)) {
        // a car catches it at door height, well below its middle if it is up on its side
        ct.z = Math.max(this.tumble.low, o.z + (o.model.rideHeight + o.model.bodyHeight) * 0.6);
        out.push(ct);
      }
      return;
    }
    const dx = t.pos.x - o.pos.x, dy = t.pos.y - o.pos.y;
    const reach = t.halfL + t.model.length + o.halfL;
    const far = dx * dx + dy * dy > reach * reach;
    const f = t.forward, r = t.right;
    const R = t.model.wheelRadius, hw = t.model.monster!.tyreWidth / 2;
    const cb = far ? [] : o.corners();
    for (let i = 0; i < 4; i++) {
      const was = this.on[i].indexOf(o.id);
      let best = Infinity, n: Vec = f, hit = !far;
      const c = t.wheels[i];
      if (hit) {
        const box = [[R, hw], [R, -hw], [-R, -hw], [-R, hw]].map(([a, b]) => ({ x: c.x + f.x * a + r.x * b, y: c.y + f.y * a + r.y * b }));
        for (const ax of [f, r, o.forward, o.right]) {
          const [a0, a1] = project(box, ax), [b0, b1] = project(cb, ax);
          const ov = Math.min(a1, b1) - Math.max(a0, b0);
          if (ov <= 0) { hit = false; break; }
          if (ov < best) { best = ov; n = ax; }
        }
      }
      if (!hit) { if (was >= 0) this.on[i].splice(was, 1); continue; }
      if (was >= 0) continue;
      if (n.x * (c.x - o.pos.x) + n.y * (c.y - o.pos.y) < 0) n = { x: -n.x, y: -n.y };
      const headOn = Math.abs(n.x * f.x + n.y * f.y) > 0.6;
      // flying into the side of something tall is a hit, not a landing: it has to be near the top to end up on it
      const l = o.toLocal(c), e = o.ext, top = carTop(o, clamp(l.x, 0.4 - e.rear, e.front - 0.4), clamp(l.y, 0.4 - e.left, e.right - 0.4));
      if ((headOn && !this.sus.light) || (this.wz[i] - this.floor > 0.3 && top - this.wz[i] < 1.2)) this.on[i].push(o.id);
      else out.push({ a: t, b: o, p: { x: c.x - n.x * hw, y: c.y - n.y * hw }, n, depth: best });
    }
  }

  /** One substep of the truck standing, climbing, flying and landing. Runs after its flat driving step. */
  step(t: Car, dt: number, arena: Arena, cars: Car[], events: SimEvent[], rnd: () => number, crush: CrushFn) {
    this.din *= Math.exp(-dt / 3);
    this.quiet += dt;
    if (arena.terrain) this.floor = arena.terrain.at(t.pos.x, t.pos.y);
    if (this.tumble) {
      const upright = this.tumble.step(t, dt, arena, cars, events, rnd, crush, (u, x, y, N) => this.lean(t, u, { x, y }, N, 0, t.forward, dt, crush));
      // propped up against something counts as well, or it could sit there for good
      // riding a wheelie does not
      this.tipT = this.tumble.stand && !this.tumble.settled ? 0 : this.tipT + dt;
      // upside down in mid flip is showing off, not being over
      if ((!arena.bigAir || t.air === 0) && ((this.tumble.upright < 0.4 && this.tipT > 0) || this.tipT > 2)) {
        if (this.overFor === 0) events.push({ t: 'over', car: t.id });
        this.overFor += dt;
      }
      if (upright) this.recover(t, arena, events);
      return;
    }
    const h = t.handling, R = t.model.wheelRadius, sus = this.sus, land = arena.terrain;
    const m = t.mass, H = h.cgHeight;
    const w0 = 2 * Math.PI * h.pitchFreq;
    const k = (m * w0 * w0) / 4, cd = (2 * h.pitchDamping * m * w0) / 4;
    const sag = (m * G) / 4 / k;
    const Ip = m * sus.spread[0], Ir = m * sus.spread[1], soak = sus.bounce ?? (arena.bigAir ? SOAK : 1);
    // a bent corner sits lower and has less left to soak up the next landing
    const weak = (i: number) => (sus.fragile ? 0.55 + 0.45 * t.damage.wheels[i] : 1);
    const f = t.forward, r = t.right;
    const sp = Math.sin(t.pitch), sr = Math.sin(t.roll), cp = Math.cos(t.pitch), cr = Math.cos(t.roll);
    const vF = t.vel.x * f.x + t.vel.y * f.y;

    if (arena.tops) {
      const a = this.atop;
      for (let i = 0; i < 4; i++) a[i] = this.wz[i] > 0.4 && wallTopAt(arena, t.wheels[i], this.wz[i]) > 0;
      for (let i = 0; i < 4; i++) this.follow[i] = a[i ^ 2] && (a[i ^ 3] || a[i ^ 1]);
    }
    let Fz = 0, Tp = 0, Tr = 0, touching = 0, hardest = 0;
    let push = 0, turn = 0, slide = 0;
    const was = sus.bar ? [...this.comp] : this.comp;
    for (let i = 0; i < 4; i++) {
      const wl = t.wheelLocal(i);
      const under = this.on[i].map((id) => cars.find((c) => c.id === id)).filter((c): c is Car => !!c);
      // highest thing the round tyre rests on, and where round the tyre that is
      const high = this.follow[i] || this.wz[i] > 0.4;
      let top = -Infinity, at = 0, who: Car | null = null, wp: Vec = t.pos;
      for (const a of ARC) {
        const lift = R * (1 - Math.sqrt(1 - a * a));
        for (const b of ACROSS) {
          const p = t.toWorld(wl.x + a * R, wl.y + b * (t.model.monster!.tyreWidth));
          let s = Math.max(groundAt(arena, p), high ? wallTopAt(arena, p, this.follow[i] ? Infinity : this.wz[i]) : 0) - lift;
          let c: Car | null = null;
          for (const u of under) {
            const l = u.toLocal(p);
            const s2 = carTop(u, l.x, l.y) - lift;
            if (carTop(u, l.x, l.y) > 0 && s2 > s) { s = s2; c = u; }
          }
          if (s > top + 1e-6) { top = s; at = a; who = c; wp = p; }
        }
      }
      // on rolling ground the lie of the land under the tyre says which way it pushes, uphill, downhill or across
      const lie = land && !who ? land.slope(wp.x, wp.y) : null, rx = f.x * wl.x + r.x * wl.y, ry = f.y * wl.x + r.y * wl.y;
      const rate = lie ? clamp((t.vel.x - t.angVel * ry) * lie.x + (t.vel.y + t.angVel * rx) * lie.y, -15, 15)
        : clamp((top - this.surf[i]) / dt, -5, who ? 3 : arena.bigAir ? 12 : 5); // a soft, fat tyre swallows the sharp edges
      this.surf[i] = top;
      const hang = t.z + wl.x * sp + wl.y * sr;
      const vHang = t.vz + wl.x * cp * t.pitchRate + wl.y * cr * t.rollRate;
      let foot = top, vFoot = rate, down = true;
      if (sus.unsprung) {
        // the wheel has weight: its spring throws it down after the ground, and it only gets there so fast
        this.wv[i] -= (G + this.spring[i] / sus.unsprung) * dt;
        foot = this.wz[i] + this.wv[i] * dt;
        const lowest = hang - sag;
        if (foot < lowest) { foot = lowest; this.wv[i] = vHang; }
        down = foot <= top + SQUISH;
        if (down) { foot = top; this.wv[i] = rate; }
        vFoot = this.wv[i];
      }
      const comp = foot - hang + sag;
      let N = 0;
      if (comp > 0) {
        const vc = vFoot - vHang, vd = sus.blowOff ? vc / (1 + Math.abs(vc) / sus.blowOff) : vc;
        N = k * weak(i) * comp + cd * (vc > 0 ? 0.8 : 1.3) * vd;
        if (sus.bar) N += (k * sus.bar * (comp - Math.max(0, was[i ^ 1]))) / 2;
        if (comp > sus.travel) N += k * 7 * (comp - sus.travel) * (vc < 0 ? soak : 1);
        N = clamp(N, 0, m * G * (who ? 1 : 3));
        if (sus.fragile && down && comp > sus.travel && this.comp[i] <= sus.travel) this.knocks.push({ speed: vc, wheel: i, x: wl.x, y: wl.y, n: [0, 0, 1] });
        if (down) { touching++; hardest = Math.max(hardest, vc); }
      }
      this.comp[i] = comp;
      this.load[i] = this.spring[i] = N;
      this.free[i] = !down;
      this.wz[i] = sus.unsprung ? foot : Math.max(top, hang - sus.droop);
      this.spin[i] += ((N > 0 ? vF : vF * 0.5 + t.controls.throttle * 22 - t.controls.brake * 8) / R) * dt;
      if (N <= 0) continue;
      Fz += N;
      Tp += N * (wl.x * cp + H * sp);
      Tr += N * (wl.y * cr + H * sr);
      if (!down) continue;
      if (lie) {
        const px = -lie.x * N, py = -lie.y * N;
        push += px * f.x + py * f.y; slide += px * r.x + py * r.y;
        turn += rx * py - ry * px;
        continue;
      }
      // resting on the front of the tyre: the same push that lifts the wheel also holds the truck back
      const steep = clamp(at / Math.sqrt(1 - at * at), who ? -0.8 : -1.3, who ? 0.8 : 1.3);
      push -= N * steep;
      turn += N * steep * wl.y;
      if (who) this.lean(t, who, wp, N, steep, f, dt, crush);
    }

    t.vz += (Fz / m - G) * dt;
    t.z += t.vz * dt;
    t.vel.x += (f.x * push / m) * dt; t.vel.y += (f.y * push / m) * dt;
    if (slide) { t.vel.x += (r.x * slide / m) * dt; t.vel.y += (r.y * slide / m) * dt; }
    t.angVel += turn * t.invInertia * dt;

    // tyre forces act down at the ground, well below the middle of a very tall truck
    // the extra squat and dive is only there while both axles are on the ground to feel it, or it would tip the truck up
    const ends = sus.squat === 1 ? 0 : clamp(Math.min(this.load[0] + this.load[1], this.load[2] + this.load[3]) / (m * G * 0.2), 0, 1);
    Tp += m * t.aLong * H * (1 + (sus.squat - 1) * ends) + push * H * (land ? 1 : 0.6);
    Tr += m * t.aLat * H;
    if (slide) Tr += slide * H;
    // how far over it is compared with the ground it stands on
    const lean = land && touching ? this.lie(t, land) : LEVEL_GROUND, nose = t.pitch - lean.pitch;
    const [fl, fr, rl, rr] = this.load, high = clamp((Math.abs(nose) - 0.32) / 0.15, 0, 1);
    this.stand = t.wrecked || !sus.stunts ? 0 : nose > 0 && fl + fr === 0 && rl + rr > 0 ? high : nose < 0 && rl + rr === 0 && fl + fr > 0 ? -high : 0;
    this.standT = this.stand ? this.standT + dt : 0;
    if (this.stand) {
      const s = Math.sign(this.stand), hold = s > 0 ? t.controls.throttle : t.controls.brake;
      // the higher that end goes, the taller the truck and the more its drive lifts it
      Tp += m * t.aLong * Math.abs(sp) * h.wheelbase / 2 * high;
      if (hold) Tp += s * m * high * holdUp(s * nose, s * t.pitchRate, hold, this.standT);
    }
    if (!touching) {
      if (t.air === 0) this.leave(t, arena, Math.sin(t.pitch));
      Tp += this.flipTwist(t.controls.throttle, t.controls.brake, t.pitchRate, 1, dt) * m;
      // wheels spinning up or braking in the air swing the nose the other way
      const trim = arena.bigAir && this.flipT < 0 ? 2 : 1;
      if (trim > 1) Tp -= t.pitchRate * m * 2;
      Tp += (t.controls.throttle * 0.9 - t.controls.brake * 1.3) * m * sus.trim * trim - t.pitch * m * 1.2 * sus.steady - t.pitchRate * m * 0.9 * sus.steady;
      Tr -= (t.roll * m * 2 + t.rollRate * m * 0.8) * sus.steady;
    }
    t.pitchRate = clamp(t.pitchRate + (Tp / Ip) * dt, -5, 5);
    t.rollRate = clamp(t.rollRate + (Tr / Ir) * dt, -5, 5);
    t.pitch += t.pitchRate * dt;
    t.roll += t.rollRate * dt;

    this.crunchT -= dt;
    if (touching) {
      if (t.air > 0.25 && hardest > 3) {
        events.push({ t: 'land', car: t.id, x: t.pos.x, y: t.pos.y, s: hardest, air: t.air, loud: 1 });
        this.din = Math.max(this.din, hardest);
        this.quiet = 0;
        this.crunchT = 0.15;
        const skid = t.vel.x * r.x + t.vel.y * r.y, caught = sus.dig * Math.max(0, Math.abs(skid) - 7) * clamp((hardest - 3) / 3, 0, 1.2);
        if (caught) t.rollRate = clamp(t.rollRate - Math.sign(skid) * caught, -4, 4);
      }
      t.air = 0;
    } else t.air += dt;
    // tyres in the air do not grip, however hard the springs are still pushing on them
    if (sus.unsprung) for (let i = 0; i < 4; i++) if (this.free[i]) this.load[i] = 0;
    if (Math.abs(t.roll - lean.roll) > TIP_ROLL || Math.abs(t.pitch - lean.pitch) > TIP_PITCH) {
      this.on = [[], [], [], []];
      this.tumble = new Tumble(t, this.floor, sus.unsprung ? this.comp : undefined);
      this.tipT = 0;
    }
    this.rearSteer = -t.steerAngle * sus.rearSteer * clamp(1 - Math.abs(vF) / 22, 0, 1);
  }

  /** back on its wheels: hand the lean, spin and suspension over to the driving model */
  private recover(t: Car, arena: Arena, events: SimEvent[]) {
    const w = this.tumble!.w, f = t.forward;
    t.rollRate = w[0] * f.x + w[1] * f.y;
    t.pitchRate = w[0] * f.y - w[1] * f.x;
    if (this.overFor > 0) events.push({ t: 'righted', car: t.id });
    for (let i = 0; i < 4; i++) {
      const wl = t.wheelLocal(i), hang = t.z + wl.x * Math.sin(t.pitch) + wl.y * Math.sin(t.roll);
      const bank = this.tumble!.bank;
      this.surf[i] = this.wz[i] = Math.max(arena.terrain ? groundAt(arena, t.toWorld(wl.x, wl.y)) : 0, hang - this.sus.droop, hang > bank - 0.45 ? bank : 0);
      this.wv[i] = t.vz; this.comp[i] = 0;
      // still standing on whatever it came down on
      this.on[i] = [...this.tumble!.over];
    }
    this.tumble = null;
    this.overFor = 0;
    t.updateExtents();
  }

  /** the tilt of the ground between its wheels, as pitch and roll */
  lie(t: Car, land: Terrain) {
    const h = t.wheels.map((w) => land.at(w.x, w.y)), wb = t.handling.wheelbase, w = this.sus.wheelY * 2;
    return { pitch: Math.atan((h[0] + h[1] - h[2] - h[3]) / 2 / wb), roll: Math.atan((h[1] + h[3] - h[0] - h[2]) / 2 / w) };
  }

  /** a loaded wheel standing on a car: flatten it, shove it, pin it */
  private lean(t: Car, u: Car, p: Vec, N: number, steep: number, f: Vec, dt: number, crush: CrushFn) {
    const l = u.toLocal(p);
    const rx = p.x - u.pos.x, ry = p.y - u.pos.y;
    const s = N * steep * 0.5 * dt;
    u.vel.x += f.x * s * u.invMass; u.vel.y += f.y * s * u.invMass;
    u.angVel += (rx * f.y - ry * f.x) * s * u.invInertia;
    // weight on top pins the car to the ground
    const hold = Math.min(1, (N * 0.35 * dt * u.invMass) / Math.max(0.01, u.speed));
    u.vel.x -= u.vel.x * hold; u.vel.y -= u.vel.y * hold;
    u.angVel -= u.angVel * Math.min(1, hold + dt * 2);
    u.rollRate = clamp(u.rollRate - l.y * N * 2e-4 * dt * 10, -3, 3);
    u.pitchRate = clamp(u.pitchRate + l.x * N * 6e-5 * dt * 10, -3, 3);

    const sq = (u.damage.squash ??= new Squash(u.model.length / 2, u.model.width / 2));
    const cage = u.damage.loadout.cage === 'full' ? 2.2 : u.damage.loadout.cage === 'half' ? 1.5 : 1;
    const cab = cabinShare(u, l.x, l.y), left = sq.cabinAt(l.x, l.y);
    // thin pillars fold first, then the body shell, which gets harder as it packs down
    const inCab = cab > 0.08 && left > 0.16;
    const over = N - (inCab ? 2600 * cage * (1.6 - 0.6 * left) : 4200 * (1 + 2.4 * (1 - sq.bodyAt(l.x, l.y))));
    if (over <= 0) return;
    const sink = Math.min(10, over / 4000) * dt; // m
    const lost = sq.press(l.x, l.y, inCab ? sink / u.model.cabinHeight : sink * 0.4, inCab ? 0 : sink / (u.model.rideHeight + u.model.bodyHeight));
    if (lost.cabin + lost.body > 0) crush(u, lost, l.x, l.y);
  }

  /** true about eight times a second while metal is folding, less in a roll, to pace sound and debris */
  crunch() {
    if (this.crunchT > 0) return false;
    this.crunchT = this.tumble ? 0.35 : 0.12;
    return true;
  }
}
