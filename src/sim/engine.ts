import { heft } from './build';
import { Car } from './car';
import { type PanelId, WALLS } from './damage';
import type { Ground } from './ground';
import { Hitch } from './hitch';
import { landOf } from './land';
import { type Rig, stepRigs } from './rig';
import type { Touch } from './solid';
import { SHELL, Squash } from './squash';
import { ControlInput } from './types';
import { Rng, clamp } from './vec';

/*
 * The engine, whole: vehicles, the ground they are on, and what they do to it and to each other. This file and everything it
 * reaches knows nothing about this game, so that it can be used for something else. `World` (world.ts) is the game's own rules on
 * top of it, and examples/farm is something quite different built on the same thing. `node checks/go.mjs engine` keeps it that way.
 */
export * from './ground';
export * from './model';
export * from './types';
export * from './vec';
export { type Construction, CONSTRUCTIONS, SKINS } from './build';
export { Car } from './car';
export { type Loadout, DEFAULT_LOADOUT } from './damage';
export { DIRT, SoftGround } from './dirt';
export { Hitch } from './hitch';
export { Land, landOf } from './land';
export { type Pool, MUD, WATER, inPool, pool } from './pool';
export { type Pose, footOf, poseOf, setUpright } from './pose';
export { Terrain } from './terrain';

/** Something that happened in a step, for whoever makes the noise, throws the sparks or keeps the score. `loud` 0..1 */
export type EngineEvent =
  // `loud` 0..1: under 1 is one more thump in a roll that has already had its big hit
  | { t: 'impact'; x: number; y: number; s: number; a: number; b: number; dmg: number; loud: number }
  | { t: 'scrape'; x: number; y: number; s: number; a: number }
  | { t: 'wheeloff'; car: number; i: number }
  | { t: 'panel'; car: number; panel: PanelId }
  /** something fell out of it, from there */
  | { t: 'spill'; car: number; what: string; x: number; y: number; z: number }
  | { t: 'unhitched'; car: number; trailer: number }
  | { t: 'fire'; car: number }
  | { t: 'crush'; car: number; by: number; x: number; y: number; s: number }
  | { t: 'flat'; car: number; by: number }
  | { t: 'land'; car: number; x: number; y: number; s: number; air: number; loud: number }
  /** into water or mud, or hitting it hard once in. `s`: 1 is a big one */
  | { t: 'splash'; car: number; of: 'water' | 'mud'; x: number; y: number; z: number; s: number }
  | { t: 'misfire'; car: number }
  | { t: 'wreck'; car: number; by: number; why?: string }
  | { t: 'over'; car: number }
  | { t: 'righted'; car: number };

/** one part of a vehicle hitting something other than side on: how hard, which wheel if it was one, where on it, and which way it was pushed (its own axes) */
interface Knock { speed: number; wheel?: number; x: number; y: number; n: [number, number, number];
  /** something came down on it there, and has its own way of folding what is under it (`flatten`) */
  under?: boolean }

/** what a roll or a landing does to a truck that can be hurt by one: speeds below which nothing bends, m/s, and how much is always left */
const KNOCK = { wheel: 6.5, body: 2.2, dent: 1.7, wheelLeft: 0.4 };

/** share of the work done on a hollow box that its walls take, rather than its chassis: something driven into them, the chassis hit, sliding along on its side, and a wheel at the end of its travel */
const TORN = { wall: 1, chassis: 0.45, slide: 0.05, jolt: 0.12 };
/** how much less running into one hurts than running into a car */
const FLIMSY = 0.35;

/**
 * Everything that moves, on one piece of ground. Pure and deterministic: the same vehicles, controls and seed always come to the same
 * thing, so it can run in lockstep or on a server. `Own` is whatever other events somebody building on it wants to send.
 */
export class Engine<G extends Ground = Ground, Own = never> {
  cars: Car[] = [];
  /** s since it started */
  time = 0;
  /** what has happened. Nothing empties it but whoever reads it */
  events: (EngineEvent | Own)[] = [];
  rng: Rng;
  readonly substeps = 4;
  /** ids of anything that takes no damage */
  invincible = new Set<number>();

  constructor(public arena: G, seed = 1234) { this.rng = new Rng(seed); }

  car(id: number) { return this.cars.find((c) => c.id === id); }
  hitches: Hitch[] = [];
  /** couple a trailer that is in this world to the back of something else in it, straight behind */
  hook(car: Car, trailer: Car) {
    const h = new Hitch(car.rig, trailer.rig);
    trailer.owner = car.owner;
    this.hitches.push(h);
    return h;
  }
  /** let go of whatever is hitched on behind */
  unhook(car: Car) {
    const h = car.rig.tow;
    if (!h) return;
    h.part();
    this.hitches = this.hitches.filter((o) => o !== h);
    this.events.push({ t: 'unhitched', car: car.id, trailer: h.back.car.id });
  }

  /** Move everything on by `dt` s, a sixtieth or so. `inputs` is what each driver is doing, by the vehicle's id; one left out keeps doing what it was */
  step(dt: number, inputs: Map<number, ControlInput>) {
    this.stand();
    this.drive(inputs);
    this.time += dt;
    const rnd = () => this.rng.next();
    this.move(dt, rnd);
    for (const c of this.cars) {
      c.sinceContact += dt;
      if (c.model.trailer) this.shake(c, dt, rnd);
      else if (!c.wrecked) this.wear(c, dt, rnd);
    }
  }

  protected drive(inputs: Map<number, ControlInput>) {
    for (const c of this.cars) {
      const i = inputs.get(c.id);
      if (i) c.controls = i;
    }
  }

  /** the physics of a step: everything moves, touches whatever it touches, and is hurt by it */
  protected move(dt: number, rnd: () => number) {
    const h = dt / this.substeps;
    const rigs = this.cars.map((c) => c.rig), land = landOf(this.arena);
    for (let s = 0; s < this.substeps; s++) {
      for (const t of stepRigs(rigs, h, land, (c) => this.gripFor(c), this.hitches)) this.touched(t, rnd);
      for (const x of this.hitches) if (x.broken) this.unhook(x.front.car);
      for (const r of rigs) this.after(r, h, rnd);
    }
  }

  /** what damage it already has goes on doing to it: heat, leaks, misfires and fire */
  protected wear(c: Car, dt: number, rnd: () => number) {
    const ev = c.damage.update(dt, c.controls.throttle, c.speed, rnd);
    for (const e of ev) if (e === 'misfire') this.events.push({ t: 'misfire', car: c.id });
    if (c.damage.wrecked) this.wreck(c);
  }

  // For whoever builds on it to say more about. On its own the engine has no opinion on any of these

  /** grip of the ground that one vehicle is on */
  protected gripFor(_c: Car) { return this.arena.surfaceGrip; }
  /** how much more than life a crash hurts */
  protected get harm() { return 1; }
  /** one hurt another, by so much. A trailer's doing is put down to whoever brought it */
  protected onHit(_c: Car, _by: Car, _dmg: number) {}
  /** one has just been squashed flat by another */
  protected onFlat(_c: Car, _by: Car) {}
  /** somebody knocked a wall off somebody else's trailer */
  protected onWall(_c: Car, _by: Car) {}
  /** one is finished, and another did it */
  protected onWreck(_c: Car, _by: Car) {}

  /** stand every vehicle that is new here on the ground. A step does it too; call it to have them drawn right before the first one */
  stand() { for (const c of this.cars) if (!c.rig.placed) c.rig.set(landOf(this.arena)); }

  /** that is the end of it. `why` if it was not from being hit */
  protected wreck(c: Car, why?: string) {
    c.wreckedAt = this.time;
    const by = why ? -1 : this.time - c.lastHitTime < 8 ? c.lastHitBy : -1;
    this.events.push({ t: 'wreck', car: c.id, by, why });
    const k = by >= 0 ? this.car(by) : undefined;
    if (k && !k.wrecked) this.onWreck(c, k);
  }

  /** what else a substep did to one vehicle: landings, wheels on their stops, and what it has crushed */
  private after(r: Rig, dt: number, rnd: () => number) {
    const c = r.car;
    const hit = r.splash(dt);
    if (hit && r.soak) this.events.push({ t: 'splash', car: c.id, of: r.soak.pool.of, x: c.pos.x, y: c.pos.y, z: r.soak.pool.level, s: hit });
    if (r.landed) {
      this.events.push({ t: 'land', car: c.id, x: c.pos.x, y: c.pos.y, s: r.landed.hit, air: r.landed.air, loud: r.thump(r.landed.hit) || 0.4 });
      r.landed = null;
    }
    if (c.model.monster?.fragile === 'all') for (const s of r.gear.slams) { const w = c.wheelLocal(s.wheel); this.knocked(c, { speed: s.speed * c.damage.under, wheel: s.wheel, x: w.x, y: w.y, n: [0, 0, 1] }, rnd); }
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
    for (const [s, way] of [[t.a, 1], [t.b, -1]] as const) if (s?.car.damage.structure.hollow) this.torn(t, s as Rig, way, rnd);
    // walls that something is going through do nothing to it
    if (t.folds?.car.damage.structure.hollow) return;
    const rolling = (c: Car | null) => (c?.rig.over ? c.rig : null);
    if (!b && up) {
      // the ground: a wheel at the end of its travel, or bodywork coming down
      if (t.hit < (t.wheel === undefined ? 1.6 : 3)) return;
      const loud = t.a.car.rig.thump(t.hit * 0.8);
      if (loud) this.events.push(rolling(a) || t.hit > 3 ? { t: 'land', car: a.id, x, y, s: t.hit * 0.8, air: a.air, loud } : { t: 'impact', x, y, s: t.hit * 0.6, a: a.id, b: -1, dmg: 0, loud });
      const body = t.a.body, l = body.into([t.p[0] - body.p[0], t.p[1] - body.p[1], t.p[2] - body.p[2]]), n = body.into(t.n);
      if (a.rig.bruise(t.wheel ?? -1)) this.knocked(a, { speed: t.hit * a.damage.under, wheel: t.wheel, x: l[0], y: l[1], n }, rnd);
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
      dmg = this.damageCar(a, p, n, t.hit, b ? heft(a.mass, b.mass) * (b.damage.structure.hollow ? FLIMSY : 1) : 1.15, rnd, b);
      if (b) dmg += this.damageCar(b, p, { x: -n.x, y: -n.y }, t.hit, heft(b.mass, a.mass) * (a.damage.structure.hollow ? FLIMSY : 1), rnd, a);
    }
    const r = rolling(a) ?? rolling(b), loud = r ? r.thump(t.hit * 0.6) : 1;
    if (loud) this.events.push({ t: 'impact', x, y, s: t.hit, a: a.id, b: b ? b.id : -1, dmg, loud });
  }

  /** what a touch does to a box of thin walls: all of it is a matter of how much work was done on them */
  private torn(t: Touch, r: Rig, way: number, rnd: () => number) {
    const c = r.car, b = r.body;
    if (this.invincible.has(c.id) || !t.push) return;
    const l = b.into([t.p[0] - b.p[0], t.p[1] - b.p[1], t.p[2] - b.p[2]]), n = b.into([t.n[0] * way, t.n[1] * way, t.n[2] * way]), low = l[2] < r.boxes[0].hi[2] + 0.02, by = t.a === r ? t.b?.car : t.a.car;
    const blow = t.hit > 1.5 ? (t.push * t.hit) / 2 : 0, walls = t.folds === r;
    const work = walls ? t.push * t.hit * TORN.wall : t.wheel !== undefined ? (t.hit > 2.5 ? blow * TORN.jolt : 0) : blow * (low ? TORN.chassis : TORN.wall * 0.5) + (low || t.rub < 2 ? 0 : t.push * t.grip * t.rub * TORN.slide);
    if (work <= 0) return;
    if (by && t.hit > 1.8) { c.sinceContact = 0; if (by.owner !== c.owner) by.owner.sinceCarHit = c.owner.sinceCarHit = 0; }
    if (walls && t.hit > 1.5 && r.crunch()) this.events.push({ t: 'impact', x: t.p[0], y: t.p[1], s: Math.min(6, t.hit), a: t.a.car.id, b: t.b?.car.id ?? -1, dmg: 0, loud: 0.5 });
    // a wheel only comes off when something hits it, hard
    if (low && t.wheel === undefined && blow > 9000) c.wheels.forEach((_, i) => {
      const w = c.wheelBase(i), d = c.damage;
      if (d.wheelOff[i] || Math.hypot(w.x - l[0], w.y - l[1]) > 1.1) return;
      d.wheels[i] -= (blow - 9000) / 30000;
      if (d.wheels[i] <= 0) { d.wheels[i] = 0; d.wheelOff[i] = true; this.events.push({ t: 'wheeloff', car: c.id, i }); }
    });
    this.gone(c, c.damage.tear(work, l[0], l[1], n, low, rnd), by ?? null, rnd);
  }
  /** panels that have just come off a trailer, and whatever they were keeping in */
  private gone(c: Car, off: PanelId[], by: Car | null, rnd: () => number) {
    if (!off.length) return;
    for (const panel of off) this.events.push({ t: 'panel', car: c.id, panel });
    const walls = off.filter((p) => WALLS.includes(p)).length, who = by?.owner;
    for (let i = 0; i < walls; i++) this.spill(c, rnd);
    if (walls && who && who !== c.owner) this.onWall(c, who);
    c.applyHandling();
    c.rig.dent();
  }
  private spill(c: Car, rnd: () => number) {
    const d = c.damage, all = c.model.trailer!.aboard;
    if (d.spilt >= all.length) return;
    // out of whichever wall has gone
    const open = WALLS.filter((w) => !d.attached(w)), w = open[Math.floor(rnd() * open.length)] ?? 'boot', { hl, hw } = d.deform;
    const p = w === 'bonnet' ? [hl, 0] : w === 'boot' ? [-hl, 0] : [(w.startsWith('wing') ? 0.5 : -0.5) * hl, (w.endsWith('L') ? -1 : 1) * hw], q = c.toWorld(p[0], p[1]);
    this.events.push({ t: 'spill', car: c.id, what: all[d.spilt++], x: q.x, y: q.y, z: c.z + c.model.rideHeight + 0.5 });
  }
  /** things sliding about in a trailer with a wall gone find the way out */
  protected shake(c: Car, dt: number, rnd: () => number) {
    const d = c.damage, open = WALLS.filter((w) => !d.attached(w)).length;
    if (!open || d.spilt >= c.model.trailer!.aboard.length || this.invincible.has(c.id)) return;
    const thrown = clamp((Math.hypot(c.aLong, c.aLat) - 4) / 10, 0, 1) + (c.rig.over ? 1 : 0);
    if (rnd() < thrown * open * 0.12 * dt) { this.spill(c, rnd); c.applyHandling(); }
  }

  /** something standing on a car, folding it up from above */
  private flatten(by: Car, c: Car, lost: { cabin: number; body: number }, lx: number, ly: number, rnd: () => number) {
    if (by.truck) by.sinceContact = c.sinceContact = by.sinceCarHit = c.sinceCarHit = 0;
    const d = c.damage;
    if (by.rig.crunch()) {
      const p = c.toWorld(lx, ly);
      this.events.push({ t: 'crush', car: c.id, by: by.id, x: p.x, y: p.y, s: Math.max(...by.rig.gear.load) / 9000 });
    }
    if (d.structure.hollow) { this.gone(c, d.tear(lost.cabin * 60000, lx, ly, [0, 0, -1], false, rnd).concat(d.attached('roof') ? [] : d.tear(lost.cabin * 60000, lx, ly, [0, 0, 0], false, rnd)), by, rnd); return; }
    const pop = (id: PanelId) => {
      if (!d.attached(id)) return;
      d.panel[id] = Math.max(0, d.panel[id] - (lost.cabin * 14 + lost.body * 20) * (0.6 + rnd() * 0.8));
      if (!d.attached(id)) this.events.push({ t: 'panel', car: c.id, panel: id });
    };
    pop(d.structure.tubes && lx <= c.model.cabinFront && lx >= c.model.cabinRear ? 'roof' : lx > c.model.cabinFront ? 'bonnet' : lx < c.model.cabinRear ? 'boot' : ly < 0 ? 'doorL' : 'doorR');
    if (d.squash && d.squash.amount > 0.45 && !d.squash.flat) {
      d.squash.flat = true;
      this.events.push({ t: 'flat', car: c.id, by: by.id });
      this.onFlat(c, by);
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
    if (c.wrecked || c.damage.structure.hollow || this.invincible.has(c.id)) return;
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
    if (c.wrecked || c.damage.structure.hollow || this.invincible.has(c.id)) return 0;
    const l = c.toLocal(p);
    // n pushes `a` away from `b`; for the car being dented, the push direction is into its body
    const ca = Math.cos(c.angle), sa = Math.sin(c.angle);
    const dl = { x: pushDir.x * ca + pushDir.y * sa, y: -pushDir.x * sa + pushDir.y * ca };
    // snap the contact point onto the body outline so the dent starts at the skin
    const E = c.ext;
    const lp = c.truck ? { x: clamp(l.x, -c.halfL, c.halfL), y: clamp(l.y, -c.halfW, c.halfW) } : { x: clamp(l.x, -E.rear, E.front), y: clamp(l.y, -E.left, E.right) };
    const wheels = c.wheels.map((_, i) => c.wheelBase(i));
    const res = c.damage.applyImpact(speed, massFactor, lp.x, lp.y, dl.x, dl.y, wheels, rnd, c.model.wheelRadius, this.harm);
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
    // what somebody's trailer does is down to them
    other = other?.owner ?? null;
    if (other && other !== c && res.dmg > 0.5) {
      c.lastHitBy = other.id;
      c.lastHitTime = this.time;
      this.onHit(c, other, res.dmg);
    }
    if (c.damage.wrecked && !c.wrecked) this.wreck(c);
    return res.dmg;
  }
}
