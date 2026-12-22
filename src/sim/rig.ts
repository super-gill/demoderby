import { Body, V3, dot3 } from './body';
import type { Car } from './car';
import { Land, Patch } from './land';
import { Solid, Touch, boxesOf, groundTouches, vehicleTouches, wallTouches, settle } from './solid';
import { carTop } from './squash';
import { clamp } from './vec';
import { Under, Wheels, chassisOf } from './wheels';

const G = 9.81;
/** upright enough to be driving, as the height of its own up direction: about 60 degrees over */
const OVER = 0.5;
/** how firmly the nose is brought level in the air, and how much its swing is damped, per kg */
const STEADY = [1.2, 1.4];

/**
 * A vehicle on the one physics engine: a rigid body, whatever it stands on, and how solid it is. It is the same thing
 * driving, flying, on its side and on its roof; nothing takes over from anything else. `Car` keeps the flat view of it
 * (heading, speed, lean) that rivals, scoring and the camera read.
 */
export class Rig implements Solid {
  body = new Body();
  gear = new Wheels();
  boxes: Solid['boxes'] = [];
  reach = 0;
  /** seconds spent over on its side or roof, and lying still like that */
  overFor = 0;
  still = 0;
  /** touching anything at all */
  touching = false;
  private tuned = '';
  /** the loudest thump lately, fading, and how long since one was heard */
  private din = 0;
  private quiet = 9;
  /** seconds until the same part can be hurt by the ground again: a slide along the roof is one injury, not two hundred */
  private sore = new Map<number, number>();

  constructor(public car: Car) { this.fit(); this.place(0); }

  /** take up the car's handling, dents and weight; called when any of those has changed */
  fit() {
    const c = this.car;
    this.gear.spec = chassisOf(c);
    this.body.invMass = c.invMass;
    this.body.invI = this.gear.spec.invI;
    this.reach = Math.hypot(c.model.length / 2, c.model.width / 2, c.model.rideHeight + c.model.bodyHeight + c.model.cabinHeight - c.handling.cgHeight) + 0.1;
    if (this.gear.comp.length !== this.gear.spec.axles.length * 2) this.gear.reset();
    this.dent();
  }
  dent() { this.boxes = boxesOf(this.car); }

  /** stand it upright where the car says it is, on ground at height `floor`, moving as the car is */
  place(floor: number) {
    const c = this.car, b = this.body;
    b.p = [c.pos.x, c.pos.y, floor + c.handling.cgHeight];
    b.v = [c.vel.x, c.vel.y, 0];
    b.w = [0, 0, c.angVel];
    b.aim(c.angle, 0, 0);
    this.gear.reset();
    // already rolling, not starting from locked wheels
    this.gear.tread.fill(dot3(b.v, b.F));
    this.overFor = this.still = 0;
    this.show();
  }

  /** put it back on its wheels where it lies */
  right(land: Land) {
    const c = this.car, b = this.body;
    c.vel = { x: 0, y: 0 }; c.angVel = 0;
    this.place(land.height(b.p[0], b.p[1], b.p[2], land.patch(b.p[0], b.p[1], this.reach)) + 0.25);
  }

  /** off this engine and back on the old one, flat on the floor */
  leave() {
    const c = this.car;
    c.z = c.vz = c.air = c.airPitch = c.roll = c.pitch = c.rollRate = c.pitchRate = 0;
    c.rig = undefined;
  }

  get over() { return this.body.Z[2] < OVER; }
  /** on its side or roof and going nowhere */
  get settled() { return this.over && this.still > 0.4; }

  /** how loud a knock should be, 0 for not worth a sound: the first of a roll is a slam, the rest duller and spaced out */
  thump(hit: number) {
    const slam = this.quiet > 0.18 && hit > this.din * 1.3 + 0.6, loud = slam ? 1 : this.quiet > 0.38 ? clamp(0.12 + hit * 0.05, 0.2, 0.45) : 0;
    this.din = Math.max(this.din, hit);
    if (loud) this.quiet = 0;
    return loud;
  }

  /** may this part (a wheel, or -1 for the bodywork) be hurt by a knock now? */
  bruise(part: number) {
    if ((this.sore.get(part) ?? 0) > 0) return false;
    this.sore.set(part, 0.15);
    return true;
  }

  /** engine, tyres, springs and gravity for one substep */
  drive(dt: number, land: Land, others: Rig[], surface: number) {
    const c = this.car, b = this.body, h = c.handling;
    // the tuning panel and prep change these live
    const key = `${c.mass}|${Object.values(h).join()}`;
    if (key !== this.tuned) { this.tuned = key; this.fit(); }
    const p = b.p, was: V3 = [b.v[0], b.v[1], b.v[2]];
    const near = (this.near = land.patch(p[0], p[1], this.reach + 0.6));
    const below = others.filter((o) => o !== this && Math.hypot(o.body.p[0] - p[0], o.body.p[1] - p[1]) < o.reach + this.reach);
    const flat = !below.length && near.bare;
    const under: Under = {
      on: null,
      height(x, y, z) {
        this.on = null;
        if (flat) return 0;
        let h = land.height(x, y, z, near);
        for (const o of below) {
          // wheels can stand on a roof or a bonnet, if they came down on it from above
          if (o.body.Z[2] < 0.9) continue;
          const l = o.car.toLocal({ x, y }), top = carTop(o.car, l.x, l.y);
          if (top > h && z > top - 0.5) { h = top; this.on = o; }
        }
        return h;
      },
      slope: (x, y, z, on) => (on ? on.body.Z : land.slope(x, y, z, near)),
    };
    this.gear.step(c, b, dt, under, flat, surface);
    const speed = Math.hypot(b.v[0], b.v[1], b.v[2]);
    if (speed > 0.05) {
      const j = -Math.min(c.mass, (h.drag * speed + (this.gear.down ? h.rolling / speed : 0)) * dt);
      // felt at the road, so holding a car at speed against the wind does not lift its nose
      b.push([b.v[0] * j, b.v[1] * j, b.v[2] * j], this.gear.down ? [-b.Z[0] * h.cgHeight, -b.Z[1] * h.cgHeight, -b.Z[2] * h.cgHeight] : [0, 0, 0]);
    }
    c.aLong = ((b.v[0] - was[0]) * b.F[0] + (b.v[1] - was[1]) * b.F[1]) / dt;
    c.aLat = ((b.v[0] - was[0]) * b.Y[0] + (b.v[1] - was[1]) * b.Y[1]) / dt;
    if (speed < 1 && this.gear.down) b.w[2] *= 1 - 3 * dt;
    b.v[2] -= G * dt;
    if (!this.gear.down && !this.touching && b.Z[2] > OVER) {
      // off a jump it noses over gently instead of diving onto its bumper. Which way it is rolling is left alone
      const rate = dot3(b.w, b.Y), ease = (b.F[2] * STEADY[0] - rate * STEADY[1]) * b.invI[1] * c.mass * dt;
      for (let k = 0; k < 3; k++) b.w[k] += b.Y[k] * ease;
    }
  }
  near: Patch = { tops: [], humps: [], bare: true };

  /** after everything has pushed on it: move, and bring the car's flat view up to date */
  move(dt: number) {
    const b = this.body, c = this.car;
    b.move(dt);
    c.air = this.touching || this.gear.down ? 0 : c.air + dt;
    this.overFor = this.over ? this.overFor + dt : 0;
    const quiet = Math.hypot(b.v[0], b.v[1], b.v[2]) < 1 && Math.hypot(b.w[0], b.w[1], b.w[2]) < 0.7;
    this.still = this.over && quiet ? this.still + dt : 0;
    this.din *= Math.exp(-dt / 3);
    this.quiet += dt;
    for (const [k, t] of this.sore) this.sore.set(k, t - dt);
    this.show();
  }

  private show() {
    const b = this.body, c = this.car;
    c.pos.x = b.p[0]; c.pos.y = b.p[1]; c.z = b.p[2] - c.handling.cgHeight;
    c.vel.x = b.v[0]; c.vel.y = b.v[1]; c.vz = b.v[2]; c.angVel = b.w[2];
    // pointing straight up it has no heading, so keep the last one
    if (Math.hypot(b.F[0], b.F[1]) > 0.3) c.angle += Math.atan2(Math.sin(Math.atan2(b.F[1], b.F[0]) - c.angle), Math.cos(Math.atan2(b.F[1], b.F[0]) - c.angle));
    c.pitch = Math.asin(Math.max(-1, Math.min(1, b.F[2])));
    c.roll = Math.atan2(b.Y[2], b.Z[2]);
    c.rollRate = dot3(b.w, b.F); c.pitchRate = -dot3(b.w, b.Y);
  }
}

/** One substep for every vehicle in a world. Returns everything that touched, for the damage to be worked out from. */
export function stepRigs(rigs: Rig[], dt: number, land: Land, surface: (c: Car) => number): Touch[] {
  for (const r of rigs) r.drive(dt, land, rigs, surface(r.car));
  const all: Touch[] = [];
  rigs.forEach((r, i) => {
    for (let j = i + 1; j < rigs.length; j++) vehicleTouches(r, rigs[j], all);
    groundTouches(r, land, r.near, r.gear.stops, all);
    wallTouches(r, land, r.near, all);
  });
  settle(all);
  for (const r of rigs) r.touching = false;
  for (const t of all) { (t.a as Rig).touching = true; if (t.b) (t.b as Rig).touching = true; }
  for (const r of rigs) r.move(dt);
  return all;
}
