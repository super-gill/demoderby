import { Body, V3, dot3 } from './body';
import type { Car } from './car';
import { Balance } from './balance';
import type { Hitch } from './hitch';
import { Block, Land, Patch } from './land';
import { Box, Solid, Touch, boxesOf, landTouches, vehicleTouches, settle } from './solid';
import { Soak, slick, wade } from './pool';
import { carTop, crush, sinkOf } from './squash';
import { clamp, hyp2, hyp3 } from './vec';
import { SoftGround } from './dirt';
import { Under, Wheels, chassisOf } from './wheels';

const G = 9.81;
/** upright enough to be driving, as the height of its own up direction: about 60 degrees over */
const OVER = 0.5;
/** how many times its own radius a big lugged tyre can climb by biting into bodywork that folds under it */
const GRAB = 1.6;
/** and up one lying on its side or roof: floor and roof panels are thinner still */
const CLAW = 2.1;
/** this square on its side or roof it lies there and can be driven over. Anything between is still tumbling */
const LYING = 0.85;
/** the edges of a car's bodywork are rounded over this much, m */
const RIM = 0.2;
/** lean past which it is not being driven any more, and how level it has to be again before it is, rad */
const TIP_ROLL = 0.6, TIP_PITCH = 0.78, LEVEL = 0.42;
/** the lean, as a sine, past which the wind is felt lower down, and at the road from twice that on: up on two wheels it is balanced from there */
const UPRIGHT = 0.15;
const NONE: Set<Block> = new Set();
/** least work done on water in throwing it about for anybody to notice, W */
const SPLASH = 40000;
/** and thrown up by this much of its weight it has slapped down on it, however little it has moved */
const SLAP = 1.2;
/** a tyre this little below the top of something still came over the top of it, m */
const SCUFF = 0.12;
/** how squarely a track has to meet the side of something to climb it, not rub along it: 1 is head on */
const SQUARE = 0.5;
/** and how far below the top of it the rest of a track can be and still be pulled up after the part that is on it, m */
const HAULED = 0.8;
/**
 * A vehicle as the physics sees it: a rigid body, whatever it stands on, and how solid it is. It is the same thing
 * driving, flying, on its side and on its roof; nothing takes over from anything else. `Car` keeps the flat view of it
 * (heading, speed, lean) that rivals, scoring and the camera read.
 */
export class Rig implements Solid {
  body = new Body();
  gear = new Wheels();
  boxes: Solid['boxes'] = [];
  reach = 0;
  beside: Solid['beside'] = new Set();
  /** seconds spent over on its side or roof, and lying still like that */
  overFor = 0;
  still = 0;
  /** in a race: seconds spent off the course, seconds since it last got anywhere and from where, how often it has been fetched, and how far round it was the first time */
  lost = 0;
  idle = 0;
  mark = { x: 0, y: 0 };
  helped = 0;
  helpedAt = -1e9;
  /** touching anything at all, and resting on some of its bodywork */
  touching = false;
  scraping = false;
  /** big tyres, where they are now */
  tyres: Box[] = [];
  /** for each wheel: the thing it is standing on, if that is not the ground */
  private stood: (Block | null)[] = [];
  /** how much loose dirt is packed up against the side of each tyre, 0 to 1 */
  private packed: number[] = [];
  /** what the driver does to balance it, for vehicles that can be thrown about like that */
  poise: Balance | null = null;
  /** how the ground under it lies, nose-up and right side up, rad */
  slope = { pitch: 0, roll: 0 };
  /** too far over to be driving, until it is back on its wheels and steady */
  tipped = false;
  private tippedFor = 0;
  /** a landing since this was last looked at: how hard, m/s, and how long it had been in the air */
  landed: { hit: number; air: number } | null = null;
  /** it has been reported as over, and not yet as back up */
  said = false;
  /** weight standing on other vehicles: which, where, N, and how fast it came down there, m/s */
  presses: { on: Rig; x: number; y: number; N: number; v?: number }[] = [];
  /** counts down to the next crunch of folding metal */
  private crunchT = 0;
  private tuned: unknown[] = [];
  /** the loudest thump lately, fading, and how long since one was heard */
  private din = 0;
  private quiet = 9;
  /** seconds until the same part can be hurt by the ground again: a slide along the roof is one injury, not two hundred */
  private sore = new Map<number, number>();

  /** what couples it to something behind it, and to something in front */
  tow: Hitch | null = null;
  tug: Hitch | null = null;

  /** it has been stood on the ground of the world it is in */
  placed = false;

  constructor(public car: Car) {
    if (car.model.monster) this.poise = new Balance(car.model.monster);
    this.fit();
  }

  /** take up the car's handling, dents and weight; called when any of those has changed */
  fit() {
    const c = this.car;
    this.gear.spec = chassisOf(c);
    this.body.invMass = c.invMass;
    this.body.invI = this.gear.spec.invI;
    this.reach = hyp3(c.model.length / 2, c.model.width / 2, c.model.rideHeight + c.model.bodyHeight + c.model.cabinHeight - c.handling.cgHeight) + 0.1;
    if (c.model.trailer) this.reach += c.model.trailer.bar;
    if (this.gear.comp.length !== this.gear.spec.axles.length * 2) this.gear.reset();
    this.tyres = c.truck ? tyresOf(this) : [];
    this.dent();
  }
  dent() {
    // the skin can only be pushed in as far as what is behind it
    const f = this.car.damage.structure.stiff, d = this.car.damage.deform;
    if (f) d.limit = d.stock.map((l) => l * f);
    this.boxes = boxesOf(this.car);
  }

  /** stand it upright on whatever ground is where the car says it is */
  set(land: Land) { this.fit(); this.place(land.arena.terrain && !land.arena.terrain.level(this.car.pos.x, this.car.pos.y, this.reach) ? this.highest(land) + 0.05 : 0); this.placed = true; this.tow?.follow(land); }
  /** the highest bit of ground under its wheels */
  private highest(land: Land) { return Math.max(...this.car.wheels.map((_, i) => { const w = this.car.wheelBase(i), p = this.car.toWorld(w.x, w.y); return land.floor(p.x, p.y); })); }

  /** stand it upright where the car says it is, on ground at height `floor`, moving as the car is */
  place(floor: number) {
    const c = this.car, b = this.body;
    b.p = [c.pos.x, c.pos.y, floor + c.handling.cgHeight];
    b.v = [c.vel.x, c.vel.y, 0];
    b.w = [0, 0, c.angVel];
    b.aim(c.angle, 0, 0);
    this.gear.reset();
    this.aboard.clear();
    this.said = false; this.stood = []; this.packed = []; this.presses = []; this.landed = null;
    this.tipped = this.scraping = false; this.tippedFor = 0;
    this.poise?.reset();
    // already rolling, not starting from locked wheels
    this.gear.tread.fill(dot3(b.v, b.F));
    this.overFor = this.still = 0;
    this.show();
  }

  /** put it back on its wheels where it lies */
  right(land: Land, others: Car[] = []) {
    const c = this.car, b = this.body;
    c.vel = { x: 0, y: 0 }; c.angVel = 0;
    let z = Math.max(land.height(b.p[0], b.p[1], b.p[2], land.patch(b.p[0], b.p[1], this.reach)), land.arena.terrain ? this.highest(land) : 0);
    // lying on top of a car, it comes up on its wheels up there
    if (this.tyres.length) for (const o of others) if (o !== c && hyp2(o.pos.x - c.pos.x, o.pos.y - c.pos.y) < o.rig.reach + this.reach) for (let i = 0; i < c.wheels.length; i++) for (const x of [-0.6, 0, 0.6]) {
      const w = c.wheelBase(i), l = o.toLocal(c.toWorld(w.x + x, w.y));
      z = Math.max(z, carTop(o, l.x, l.y));
    }
    this.place(z + 0.25);
    this.tow?.follow(land);
  }

  /** where a wheel is touching, from the middle of its weight */
  stand(i: number): V3 { const { p } = this.body, w = this.car.wheels[i]; return [w.x - p[0], w.y - p[1], this.gear.foot[i] - p[2]]; }
  get over() { return this.body.Z[2] < OVER && !this.poise?.stand; }
  /** 1 on its wheels, 0 on its side, -1 on its roof */
  get upright() { return this.body.Z[2]; }
  /** on its side or roof and going nowhere */
  get settled() { return this.poise?.stand ? this.poise.resting && this.still > 2 : this.over && (this.still > 0.4 || (this.tippedFor > 3 && this.slow)); }
  /** nudged about by others, but as good as stopped */
  private get slow() { const { v, w } = this.body; return hyp3(v[0], v[1], v[2]) < 3 && hyp3(w[0], w[1], w[2]) < 2; }

  /** how loud a knock should be, 0 for not worth a sound: the first of a roll is a slam, the rest duller and spaced out */
  thump(hit: number) {
    const slam = this.quiet > 0.18 && hit > this.din * 1.3 + 0.6, loud = slam ? 1 : this.quiet > 0.38 ? clamp(0.12 + hit * 0.05, 0.2, 0.45) : 0;
    this.din = Math.max(this.din, hit);
    if (loud) this.quiet = 0;
    return loud;
  }

  /** a wall that gives is hit over several steps: is this still the start of the blow, which is what does the damage? */
  struck() {
    const first = this.sinceWall === 0 || this.sinceWall > 0.25;
    if (first) this.sinceWall = 0;
    return first;
  }
  private sinceWall = 9;

  /** may this part (a wheel, or -1 for the bodywork) be hurt by a knock now? */
  bruise(part: number) {
    if ((this.sore.get(part) ?? 0) > 0) return false;
    this.sore.set(part, 0.15);
    return true;
  }

  /** has any of its handling numbers, or its weight, changed since this was last asked? */
  private retuned(mass: number, h: Car['handling']) {
    let n = 1, changed = this.tuned[0] !== mass;
    this.tuned[0] = mass;
    for (const k in h) { const x = h[k as keyof typeof h]; if (this.tuned[n] !== x) { this.tuned[n] = x; changed = true; } n++; }
    if (this.tuned.length !== n) { this.tuned.length = n; changed = true; }
    return changed;
  }

  /** engine, tyres, springs and gravity for one substep */
  drive(dt: number, land: Land, others: Rig[], surface: number) {
    const c = this.car, b = this.body, h = c.handling;
    // the tuning panel and prep change these live
    if (this.retuned(c.mass, h)) this.fit();
    const p = b.p, was: V3 = [b.v[0], b.v[1], b.v[2]];
    const near = (this.near = land.patch(p[0], p[1], this.reach + 0.6));
    const below = others.filter((o) => o !== this && hyp2(o.body.p[0] - p[0], o.body.p[1] - p[1]) < o.reach + this.reach);
    const flat = !below.length && near.bare;
    for (const o of this.aboard.keys()) if (!below.includes(o)) this.aboard.delete(o);
    /** what is near one tyre, of what is near the vehicle */
    let by = near;
    let decks: Rig[] = [], up = NONE, lift = 0.5, wide = 0, tall = 1, axle: V3 = [0, 1, 0], wheel = 0;
    const under: Under = {
      on: null,
      tyre: (i, foot, along, across, radius, width, x, y, far) => {
        by = { blocks: near.blocks.filter((q) => q.near(x, y, far)), bare: near.bare };
        decks = below.filter((o) => this.standsOn(o, i, foot, along, across, radius, width)); up = this.follows(i); lift = Math.max(0.5, radius * 1.5 * this.bite); wide = width; tall = radius; axle = across; wheel = i;
      },
      height(x, y, z) {
        this.on = null;
        if (flat) return 0;
        let h = land.height(x, y, z, by, up);
        for (const o of decks) {
          const top = o.top(x, y);
          if (top > h && z > top - lift) { h = top; this.on = o; }
        }
        return h;
      },
      slope: (x, y, z, on) => (on ? (on as Rig).lid : land.slope(x, y, z, by, up)),
    };
    const dirt = land.arena.terrain;
    if (dirt instanceof SoftGround) {
      // up on a ramp or a wall it is on something packed hard
      under.press = (t, z) => (land.under(t.x, t.y, z + 0.3, near).b ? 0 : dirt.press(t));
      under.gives = (x, y, z) => (land.under(x, y, z, by, up).b ? null : dirt.firm(x, y));
      const firm = under.slope;
      this.packed = c.wheels.map((_, i) => (this.gear.load[i] > 0 ? dirt.pack(this.packed[i] ?? 0, dot3(b.v, b.Y), dt) : 0));
      under.slope = (x, y, z, on) => (flat || on || !under.gives!(x, y, z) ? firm(x, y, z, on) : dirt.lie(x, y, wide, tall, axle[0], axle[1], this.packed[wheel]));
    }
    if (land.arena.terrain) {
      const g = this.gear.spec.corners.map((i) => land.floor(c.wheels[i].x, c.wheels[i].y));
      this.slope = { pitch: Math.atan((g[0] + g[1] - g[2] - g[3]) / 2 / h.wheelbase), roll: Math.atan((g[1] + g[3] - g[0] - g[2]) / 2 / this.gear.spec.track) };
    }
    this.soak = land.arena.pools ? wade(c, b, this.gear, land.arena.pools, this.reach, dt) : null;
    surface *= slick(this.soak);
    const pedals = this.poise?.look(this, dt);
    this.gear.step(c, b, dt, under, flat, surface, pedals);
    this.poise?.act(this, dt);
    const { spec, load } = this.gear;
    if (spec.squat !== 1) {
      // long soft arms throw more of its weight back under power, and forward under braking, than its height alone would.
      // It is what keeps the trophy truck's tail planted out of a corner
      const ends = clamp(Math.min(load[0] + load[1], load[2] + load[3]) / (c.mass * G * 0.2), 0, 1), t = c.mass * c.aLong * h.cgHeight * (spec.squat - 1) * ends * dt;
      b.twist([-b.Y[0] * t, -b.Y[1] * t, -b.Y[2] * t]);
    }
    this.stood = near.blocks.length ? load.map((n, i) => (n > 0 ? land.under(c.wheels[i].x, c.wheels[i].y, this.gear.foot[i] + 0.3, near).b : null)) : [];
    this.presses = [];
    load.forEach((N, i) => { const on = this.gear.on[i] as Rig | null; if (on && N > 0) this.presses.push({ on, x: c.wheels[i].x, y: c.wheels[i].y, N }); });
    if (this.tyres.length) this.tyres = tyresOf(this);
    const speed = hyp3(b.v[0], b.v[1], b.v[2]);
    if (speed > 0.05) {
      // off the ground its driver has nothing to fight but the wind on its nose, and tumbling not even that
      const free = this.poise && !this.gear.down && !this.touching, up = free ? 0 : 1, on = free && this.tipped ? 0 : 1;
      const wind = h.drag * speed, held = wind + (this.gear.down ? h.rolling / speed : 0), j = -on * Math.min(c.mass, held * dt);
      // Rolling is felt at the road, and the wind further up (`windy`). Felt down there as well, it tips weight off the back wheels,
      // more of it the faster it goes, until something tall with a lot of drag swaps ends in any corner it takes at speed
      const higher = held ? (h.windy * wind * (1 - clamp((Math.abs(b.Y[2]) - UPRIGHT) / UPRIGHT, 0, 1))) / held : 0, low = this.gear.down ? -h.cgHeight * (1 - higher) : 0;
      b.push([b.v[0] * j, b.v[1] * j, b.v[2] * j * up], [b.Z[0] * low, b.Z[1] * low, b.Z[2] * low]);
    }
    c.aLong = ((b.v[0] - was[0]) * b.F[0] + (b.v[1] - was[1]) * b.F[1]) / dt;
    c.aLat = ((b.v[0] - was[0]) * b.Y[0] + (b.v[1] - was[1]) * b.Y[1]) / dt;
    if (speed < 1 && this.gear.down && !this.gear.turning) b.w[2] *= 1 - 3 * dt;
    b.v[2] -= G * dt;
  }
  /** for each vehicle nearby and each wheel: whether it is over that one's bodywork, and if so on top of it or merely beside it */
  private aboard = new Map<Rig, (boolean | undefined)[]>();
  /**
   * Can this tyre stand on that vehicle? Settled once, as it crosses the edge of the bodywork: yes if it came over the
   * top, or if its tread met an edge no higher than its own axle and can roll up it. Its sidewall climbs nothing, so
   * cars leaning on each other stay on the ground. That holds for any size of tyre at any angle.
   */
  private standsOn(o: Rig, i: number, foot: V3, along: V3, across: V3, radius: number, width: number) {
    const c = o.car, e = c.ext, was = this.aboard.get(o) ?? [];
    this.aboard.set(o, was);
    if (o.body.Z[2] < 0.9) { was[i] = this.clambers(o, i, was[i], foot, along, across, radius, width); return !!was[i]; }
    // a big tyre is there before the bottom of it is: the part of it furthest in is the part that counts
    const cs = Math.cos(c.angle), sn = Math.sin(c.angle), at = (x: number, y: number) => { const dx = x - c.pos.x, dy = y - c.pos.y; return { x: dx * cs + dy * sn, y: -dx * sn + dy * cs }; };
    let l = at(foot[0], foot[1]);
    // (too far off for any part of it to be there)
    const far = radius * 1.2 + width + 0.01;
    if (l.x > e.front + far || l.x < -e.rear - far || l.y > e.right + far || l.y < -e.left - far) { was[i] = undefined; return false; }
    if (this.tyres.length) {
      const inside = (q: { x: number; y: number }) => Math.min(e.front - q.x, q.x + e.rear, e.right - q.y, q.y + e.left);
      for (const f of [-1.15, 0, 1.15]) for (const s of [-0.6, 0, 0.6]) {
        const q = at(foot[0] + along[0] * f * radius + across[0] * s * width, foot[1] + along[1] * f * radius + across[1] * s * width);
        if (inside(q) > inside(l)) l = q;
      }
    }
    // how far in it is from each side, and which side is nearest
    const ways: [number, V3][] = [[e.front - l.x, o.body.F], [l.x + e.rear, o.body.F], [e.right - l.y, o.body.Y], [l.y + e.left, o.body.Y]];
    let [deep, face] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
    if (deep <= 0 || o.body.Z[2] < 0.9) { was[i] = undefined; return false; }
    if (was[i] === undefined) {
      if (this.gear.spec.belt) {
        // two tracks side by side only rub, however near the end of one they met: it is the side it has just come in by
        // that counts, not the nearest. And what is already up on it has it pinned down
        if (o.aboard.get(this)?.some((q) => q)) return (was[i] = false);
        const v = this.body.at([foot[0] - this.body.p[0], foot[1] - this.body.p[1], 0]), u = o.body.at([foot[0] - o.body.p[0], foot[1] - o.body.p[1], 0]);
        const since = ways.map(([d, a], k) => { const s = (k % 2 ? 1 : -1) * ((v[0] - u[0]) * a[0] + (v[1] - u[1]) * a[1]); return d / Math.max(s, 0.3); });
        face = ways[since.indexOf(Math.min(...since))][1];
        if (Math.abs(dot3(face, along)) < SQUARE) {
          const top = c.z + (c.model.rideHeight + c.model.bodyHeight) * (c.damage.squash?.bodyAt(clamp(l.x, RIM - e.rear, e.front - RIM), clamp(l.y, RIM - e.left, e.right - RIM)) ?? 1);
          return (was[i] = top - foot[2] < (this.dragged(was, i) ? HAULED : SCUFF));
        }
      }
      const x = clamp(l.x, RIM - e.rear, e.front - RIM), y = clamp(l.y, RIM - e.left, e.right - RIM), m = c.model;
      // a tyre as tall as the car only has to get over its waistline: windows and pillars fold under it
      const top = this.tyres.length ? Math.min(carTop(c, x, y), c.z + (m.rideHeight + m.bodyHeight) * (c.damage.squash?.bodyAt(x, y) ?? 1) + 0.1) : carTop(c, x, y);
      was[i] = this.dragged(was, i) || top - foot[2] < SCUFF + radius * (this.tyres.length ? GRAB * this.bite : 1) * Math.abs(dot3(face, along));
    }
    return was[i]!;
  }
  /** how much better than a lugged tyre its tread bites into bodywork: the cleats of a track dig in and drag it down */
  private get bite() { return this.gear.spec.belt?.bite ?? 1; }
  /** in a track, the rest of the belt follows whichever part of it got up there first */
  private dragged(up: (boolean | undefined)[], i: number) { return !!this.gear.spec.belt && up.some((q, j) => q && j !== i && j % 2 === i % 2); }
  /** the same for a car lying on its side or roof, which only a big tyre gets up on. Undefined while it is clear of it */
  private clambers(o: Rig, i: number, was: boolean | undefined, foot: V3, along: V3, across: V3, radius: number, width: number): boolean | undefined {
    const b = o.body, up = o.lid;
    if (!this.tyres.length || up[2] < LYING) return undefined;
    // (too far off for any part of it to be there)
    if (hyp2(foot[0] - b.p[0], foot[1] - b.p[1]) > o.reach * 1.5 + radius * 1.2 + width) return undefined;
    const inside = (x: number, y: number) => Math.min(...o.edges(x, y).map((q) => q.in));
    let [x, y] = foot;
    for (const f of [-1.15, 0, 1.15]) for (const s of [-0.6, 0, 0.6]) {
      const px = foot[0] + along[0] * f * radius + across[0] * s * width, py = foot[1] + along[1] * f * radius + across[1] * s * width;
      if (inside(px, py) > inside(x, y)) { x = px; y = py; }
    }
    if (inside(x, y) <= 0) return undefined;
    if (was !== undefined) return was;
    if (this.dragged(this.aboard.get(o)!, i)) return true;
    const face = o.edges(x, y).reduce((q, r) => (r.in < q.in ? r : q)).a;
    const top = Math.max(...o.boxes.flatMap((q) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => b.p[2] + b.out(k & 1 ? q.hi[0] : q.lo[0], k & 2 ? q.hi[1] : q.lo[1], k & 4 ? q.hi[2] : q.lo[2])[2])));
    // (on its roof there is only a cab in the way, which cleats drag down. On its side it is as tall as it was wide)
    return top - foot[2] < SCUFF + radius * CLAW * (b.Z[2] < -LYING ? this.bite : 1) * Math.abs(dot3(face, along));
  }
  /** lying over, the two of its axes that are flat on the ground, and how far in from the nearer end of each a point is */
  private edges(x: number, y: number) {
    const b = this.body;
    return [b.F, b.Y, b.Z].flatMap((a, k) => {
      if (Math.abs(a[2]) > 0.6) return [];
      const d = (x - b.p[0]) * a[0] + (y - b.p[1]) * a[1];
      return [{ a, in: Math.min(Math.max(...this.boxes.map((q) => q.hi[k])) - d, d - Math.min(...this.boxes.map((q) => q.lo[k]))) }];
    });
  }
  /** straight out of whichever side of it is uppermost */
  get lid(): V3 {
    const { F, Y, Z } = this.body;
    if (Z[2] >= 0.9) return Z;
    const a = [F, Y, Z].reduce((q, r) => (Math.abs(r[2]) > Math.abs(q[2]) ? r : q)), s = Math.sign(a[2]) || 1;
    return [a[0] * s, a[1] * s, a[2] * s];
  }
  /** weight `N` on it at a point, for `dt`: fold whatever is uppermost, or its cab if it is lying on that. What was lost, and where on it */
  squash(x: number, y: number, N: number, dt: number, v = 0) {
    const { body: b, car: c } = this, l = b.into([x - b.p[0], y - b.p[1], 0]), d = c.damage;
    if (b.Z[2] >= 0.9 || d.structure.tubes) return crush(c, c.toLocal({ x, y }), N, dt, v);
    if (b.Z[2] < -LYING) return crush(c, { x: l[0], y: l[1] }, N, dt, v);
    if (Math.abs(b.Y[2]) < LYING) return null;
    const side = Math.sign(b.Y[2]), sink = sinkOf(N, v, d.structure.sideHolds, dt), was = c.damage.deform.extents();
    if (!sink) return null;
    d.deform.dent({ x: l[0], y: (side * c.model.width) / 2 }, { x: 0, y: -side }, sink, 1.1);
    d.updateCrush(); c.updateExtents();
    const now = d.deform.extents(), lost = side > 0 ? was.right - now.right : was.left - now.left;
    return lost > 1e-5 ? { cabin: 0, body: lost * 0.3, x: l[0], y: (side * c.model.width) / 2 } : null;
  }
  /** is that wheel up on that vehicle, and not up against it? */
  standing(o: Solid, i: number) {
    const up = this.aboard.get(o as Rig)?.[i];
    // not over its edge yet: the square corner of the block got there before the round tyre did
    return up ?? ((o as Rig).lid[2] >= LYING && this.body.Z[2] > 0.35);
  }
  /** things the other axles are already up on, that this wheel's tyre is big enough to be dragged up after them */
  follows(i: number): Set<Block> {
    if (!this.stood.some((b) => b)) return NONE;
    // (a track is one belt: what any of it is on, the rest is pulled up onto)
    const R = this.gear.spec.axles[i >> 1].radius * (this.gear.spec.belt ? 2 : 1);
    return new Set(this.stood.filter((b, j): b is Block => !!b && j >> 1 !== i >> 1 && b.box !== undefined && b.top(this.car.wheels[j].x, this.car.wheels[j].y) < R * 1.3));
  }
  /** how high its bodywork is under a point, tipped as it is; 0 off the side of it */
  private top(x: number, y: number) {
    const c = this.car, l = c.toLocal({ x, y }), { p, F, Y, Z } = this.body;
    if (Z[2] < 0.9) {
      // straight down onto it: where does that come out of each of its blocks?
      const r = this.body.into([x - p[0], y - p[1], 0]), up = [F[2], Y[2], Z[2]];
      let best = 0;
      for (const q of this.boxes) {
        let from = -Infinity, to = Infinity;
        for (let k = 0; k < 3; k++) {
          if (Math.abs(up[k]) < 1e-4) { if (r[k] < q.lo[k] || r[k] > q.hi[k]) to = -Infinity; continue; }
          const a = (q.lo[k] - r[k]) / up[k], b = (q.hi[k] - r[k]) / up[k];
          from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
        }
        if (to > from) best = Math.max(best, p[2] + to);
      }
      // its edges bend down under a tyre
      const e = Math.min(...this.edges(x, y).map((q) => q.in));
      return best * clamp(0.3 + e / 0.6, 0, 1);
    }
    const z = carTop(c, l.x, l.y);
    return z > 0 ? p[2] + l.x * F[2] + l.y * Y[2] + (z - c.z - c.handling.cgHeight) * Z[2] : 0;
  }
  /** true about eight times a second while metal is folding, less in a roll, to pace sound and debris */
  crunch() {
    if (this.crunchT > 0) return false;
    this.crunchT = this.tipped ? 0.35 : 0.12;
    return true;
  }
  /** what it is wading, skimming or bogged down in */
  soak: Soak | null = null;
  /** how hard it has been throwing it about lately, W, and how long until another splash is worth calling one */
  private stirred = 0;
  /** the same for how hard it has been slapping down on it, as a share of its weight */
  private slapped = 0;
  /** the splash it is in the middle of making, and for how long, s */
  private brewing = 0;
  private brewed = 0;
  private calm = 0;
  /** how big a splash it has just made, 0 for none: going in, or coming down much harder than it was a moment ago */
  splash(dt: number) {
    const work = this.soak?.work ?? 0, slap = this.soak?.slap ?? 0, size = Math.min(2, Math.max(Math.sqrt(work / (SPLASH * 12)), slap > SLAP ? slap / 2 : 0));
    const hit = (slap > SLAP && slap > this.slapped * 1.5) || (work > SPLASH && work > this.stirred * 2);
    this.stirred += (work - this.stirred) * Math.min(1, dt * 8);
    this.slapped += (slap - this.slapped) * Math.min(1, dt * 6);
    this.calm -= dt;
    if (!this.brewing && !(hit && this.calm <= 0)) return 0;
    // it takes a moment to go in as hard as it is going to, and there is one splash for that, not one for the first touch
    this.brewing = Math.max(this.brewing, size);
    if (size > this.brewing * 0.85 && (this.brewed += dt) < 0.15) return 0;
    const big = this.brewing;
    this.brewing = this.brewed = 0; this.calm = 0.5;
    return big;
  }
  near: Patch = { blocks: [], bare: true };

  /** after everything has pushed on it: move, and bring the car's flat view up to date */
  move(dt: number) {
    const b = this.body, c = this.car;
    b.move(dt);
    // lying on its side it rocks to a stop: panels give, they do not roll like a barrel
    if (this.over && this.touching && hyp3(b.w[0], b.w[1], b.w[2]) < 1.5) for (let k = 0; k < 3; k++) b.w[k] *= 1 - 2.5 * dt;
    const flying = !this.touching && !this.gear.down && !((this.soak?.borne ?? 0) > 0.3);
    if (!flying && c.air > 0.25 && this.poise) this.land(c.air);
    c.air = flying ? c.air + dt : 0;
    if (flying) this.fall = (b.v[0] * Math.cos(c.angle) + b.v[1] * Math.sin(c.angle)) * Math.tan(this.slope.pitch) - b.v[2];
    // upside down in mid flip is showing off, not being over
    if (!this.over) this.overFor = 0; else if (!flying || !this.poise) this.overFor += dt;
    const lean = Math.abs(c.roll - this.slope.roll), dive = Math.abs(c.pitch - this.slope.pitch);
    if (!this.tipped) this.tipped = lean > TIP_ROLL || dive > TIP_PITCH;
    else if (this.gear.down > 1 && !this.scraping && lean < LEVEL && dive < LEVEL && Math.abs(c.rollRate) < 2.5 && Math.abs(c.pitchRate) < 2.5) this.tipped = false;
    this.tippedFor = this.tipped && !this.poise?.stand ? this.tippedFor + dt : 0;
    this.crunchT -= dt;
    const quiet = hyp3(b.v[0], b.v[1], b.v[2]) < 1 && hyp3(b.w[0], b.w[1], b.w[2]) < 0.7;
    this.still = quiet && (this.over || (this.poise?.resting && !c.controls.throttle && !c.controls.brake)) ? this.still + dt : 0;
    this.din *= Math.exp(-dt / 3);
    this.quiet += dt;
    this.sinceWall += dt;
    for (const [k, t] of this.sore) this.sore.set(k, t - dt);
    this.show();
  }

  /** back on the ground. On loose ground, wheels that come down sideways dig in and trip it */
  private land(air: number) {
    const b = this.body, how = this.poise!.how, skid = dot3(b.v, b.Y), hit = this.fall;
    if (hit < 3) return;
    this.landed = { hit, air };
    const caught = how.dig * Math.max(0, Math.abs(skid) - 7) * clamp((hit - 3) / 3, 0, 1.2) * (this.tipped ? 0 : 1);
    if (caught) for (let k = 0; k < 3; k++) b.w[k] -= b.F[k] * Math.sign(skid) * caught;
  }
  /** how fast it was coming down on the ground beneath it before anything touched, m/s */
  fall = 0;

  private show() {
    const b = this.body, c = this.car;
    c.pos.x = b.p[0]; c.pos.y = b.p[1]; c.z = b.p[2] - c.handling.cgHeight;
    c.vel.x = b.v[0]; c.vel.y = b.v[1]; c.vz = b.v[2]; c.angVel = b.w[2];
    // pointing straight up it has no heading, so keep the last one
    if (hyp2(b.F[0], b.F[1]) > 0.3) c.angle += Math.atan2(Math.sin(Math.atan2(b.F[1], b.F[0]) - c.angle), Math.cos(Math.atan2(b.F[1], b.F[0]) - c.angle));
    c.pitch = Math.asin(Math.max(-1, Math.min(1, b.F[2])));
    c.roll = Math.atan2(b.Y[2], b.Z[2]);
    c.rollRate = dot3(b.w, b.F); c.pitchRate = -dot3(b.w, b.Y);
  }
}

/** One substep for every vehicle in a world. Returns everything that touched, for the damage to be worked out from. */
export function stepRigs(rigs: Rig[], dt: number, land: Land, surface: (c: Car) => number, hitches: Hitch[] = []): Touch[] {
  for (const h of hitches) h.brake();
  for (const r of rigs) r.drive(dt, land, rigs, surface(r.car));
  const all: Touch[] = [];
  rigs.forEach((r, i) => {
    for (let j = i + 1; j < rigs.length; j++) vehicleTouches(r, rigs[j], all);
    landTouches(r, land, r.near, r.gear.stops, all);
  });
  settle(all, dt, 4, hitches);
  for (const r of rigs) { r.touching = r.scraping = false; r.gear.pressed.fill(0); }
  const dirt = land.arena.terrain instanceof SoftGround ? land.arena.terrain : null;
  for (const t of all) {
    const a = t.a as Rig, b = t.b as Rig | null;
    if (dirt && t.ground && t.push) { const v = a.body.at([t.p[0] - a.body.p[0], t.p[1] - a.body.p[1], t.p[2] - a.body.p[2]]); dirt.gouge(t.p[0], t.p[1], v[0], v[1], t.rub, t.hit, t.push); }
    a.touching = true; if (b) b.touching = true;
    if (t.folds && t.push) {
      const on = t.folds as Rig;
      // walls with nothing behind them are torn, not flattened: `World` sees to that
      if (on.car.damage.structure.hollow) continue;
      const m = on.car.model, l = on.body.into([t.p[0] - on.body.p[0], t.p[1] - on.body.p[1], t.p[2] - on.body.p[2]]);
      const q = on.car.toWorld(clamp(l[0], m.cabinRear + 0.2, m.cabinFront - 0.3), clamp(l[1], -0.4, 0.4));
      (on === a ? b! : a).presses.push({ on, x: q.x, y: q.y, N: t.push / dt });
      continue;
    }
    if (t.tread && a.tyres.length) a.gear.pressed[t.wheel!] = t.push / dt;
    if (Math.abs(t.n[2]) < 0.4 || !t.push) continue;
    if (t.wheel === undefined) { a.scraping = true; if (b) b.scraping = true; }
    // the weight of one on the other
    if (b) { const [up, low] = t.n[2] > 0 ? [a, b] : [b, a]; up.presses.push({ on: low, x: t.p[0], y: t.p[1], N: t.push / dt, v: t.hit }); }
  }
  for (const r of rigs) r.move(dt);
  return all;
}

/** Big tyres as blocks, as far up as their springs have let them go. Trimmed at the corners, being round */
function tyresOf(r: Rig): Box[] {
  const H = r.car.handling.cgHeight;
  return r.gear.spec.axles.flatMap((ax, k) => [-1, 1].map((s, j): Box => {
    const z = ax.radius + (ax.up ?? 0) - H + (r.gear.comp[k * 2 + j] ?? 0), R = ax.radius, y = s * ax.y;
    return { lo: [ax.x - R, y - ax.width / 2, z - R * 0.8], hi: [ax.x + R, y + ax.width / 2, z + R * 0.8] };
  }));
}
