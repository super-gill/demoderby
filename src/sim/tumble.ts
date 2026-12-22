import { Arena, WALL_STEP, groundAt, overTop } from './arena';
import type { Car } from './car';
import { type CrushFn, SOAK } from './monster';
import { carTop } from './squash';
import { clamp } from './vec';
import type { SimEvent } from './world';

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const G = 9.81;
/** lean past which the truck stops being a driving model and becomes a loose 3D body, rad */
export const TIP_ROLL = 0.6, TIP_PITCH = 0.78;
/** and how level it has to be again before it drives off, rad */
const LEVEL = 0.42;
/** angle where the truck balances on one axle, rad: less and it wants to drop, more and it wants to go over */
const BALANCE = 0.8;
/** `rise` and `drop`: how fast the raised end climbs on the pedal and comes down off it, rad/s; past `gone` there is
 * no saving it. All of that starts once it has been up for `after` seconds, so tipping over the lip of a ramp is no wheelie. */
export const STAND = { rise: 0.5, drop: 0.7, gone: 1.45, after: 0.4 };
/**
 * What the driver does up on one axle, as a twist per kg that raises the light end. `up` is how far that end
 * is off level, `rate` how fast it is rising, `pedal` the throttle in a wheelie or the brake in a nose stand, `t` how long it has been up.
 * There is no angle it stops at: on the pedal it keeps climbing, right over in the end, and off it the end
 * comes back down unless it is already as good as over. Limited, so a big hit still throws it.
 */
export const holdUp = (up: number, rate: number, pedal: number, t: number) => {
  const riding = t > STAND.after;
  if (pedal) return pedal * clamp(15 * (Math.max(2 * (BALANCE - up), riding ? STAND.rise : -Infinity) - rate), -15, 15);
  return riding && up > BALANCE && up < STAND.gone ? clamp(15 * (-STAND.drop - rate), -15, 0) * clamp((up - BALANCE) / 0.15, 0, 1) : 0;
};
/** how well the monster truck's tyres drive on their edges, as a share of flat on their tread, and how much of the steering reaches them there */
export const EDGE = { drive: 0.8, steer: 0.65 };
const RIM = Array.from({ length: 12 }, (_, i) => [Math.cos((i / 12) * Math.PI * 2), Math.sin((i / 12) * Math.PI * 2)]);

/**
 * The truck once it has gone too far over to be driving: one rigid body with one orientation, wheels and all.
 * Wheels, roof, bonnet and sides all touch the ground, so it lands, slides and rocks on whatever part is
 * underneath. Upright driving never comes through here.
 */
export class Tumble {
  /** the truck's own forward, right and up in world space */
  F: V3 = [1, 0, 0];
  Y: V3 = [0, 1, 0];
  Z: V3 = [0, 0, 1];
  /** spin, world space, rad/s */
  w: V3 = [0, 0, 0];
  /** how far each hub is pushed up from full droop, m */
  comp = [0, 0, 0, 0];
  /** how much of that was there already when it went over: long-travel wheels ease back out instead of springing out against the ground */
  private tuck = [0, 0, 0, 0];
  /** parts of the truck resting on something */
  touching = 0;
  /** cars something other than a side-on shove is resting on */
  on: number[] = [];
  /** cars it came down on or flew into above bumper height: it is pushed off these bit by bit, not shoved clear like a side-on hit */
  over = new Set<number>();
  /** some of it is inside one of those and still being pushed out */
  private wedged = false;
  /** balanced on one axle: 1 the rear (wheelie), -1 the front (nose stand), 0 neither */
  stand = 0;
  /** up on one axle and resting on the bodywork at that end as well */
  private resting = false;
  /** seconds the pedal has been held down like that, and since anything last touched */
  private lean = 0;
  private slip = 0;
  /** wheels with their tread on something */
  private treads = 0;
  /** it has come to rest, so it can be flipped back over in a round */
  settled = false;
  private calm = 0;
  private downFor = 0;
  /** height of the wall top some part of it is lying on, or was a moment ago, 0 if none */
  bank = 0;
  private bankFor = 0;
  /** its outline: corners of the bodywork and round the wheels */
  points: { x: number; y: number; z: number }[] = [];
  private body: V3[];
  /** the bodywork as two solid boxes, lower body and cab: back, front, half width, bottom, top */
  private hull: number[][];
  private yaw = 0;
  private thud = 0;

  constructor(t: Car, private base = 0, tucked = [0, 0, 0, 0]) {
    this.tuck = tucked.map((q) => Math.max(0, q));
    const m = t.model, H = t.handling.cgHeight, hl = m.length / 2 - 0.01, hw = m.width / 2 - 0.05;
    const roof = m.rideHeight + m.bodyHeight + m.cabinHeight - H, waist = m.rideHeight + m.bodyHeight - H, sill = m.rideHeight - H;
    const rf = m.cabinFront - m.rakeFront, rr = m.cabinRear + m.rakeRear, rw = hw - 0.27;
    this.body = [];
    for (const s of [-1, 1]) {
      this.body.push([hl + 0.07, s * hw, sill + 0.02], [-hl - 0.07, s * hw, sill + 0.02], [hl + 0.07, s * hw, sill + 0.26], [-hl - 0.07, s * hw, sill + 0.26], [hl, s * hw, waist - m.noseDrop], [-hl, s * hw, waist], [rf, s * rw, roof], [rr, s * rw, roof], [0, s * hw, waist]);
    }
    this.hull = [[-hl, hl, hw, sill, waist], [rr, rf, rw, waist, roof]];
    const cp = Math.cos(t.pitch), sp = Math.sin(t.pitch), cr = Math.cos(t.roll), sr = Math.sin(t.roll), c = Math.cos(t.angle), s = Math.sin(t.angle);
    this.F = [c * cp, s * cp, sp];
    this.Y = [-s * cr - c * sp * sr, c * cr - s * sp * sr, cp * sr];
    this.Z = cross(this.F, this.Y);
    // roll turns about forward; nose-up turns about the left-hand side
    this.w = [t.rollRate * this.F[0] + t.pitchRate * s, t.rollRate * this.F[1] - t.pitchRate * c, t.angVel + t.rollRate * this.F[2]];
    this.yaw = t.angVel;
    const e = t.ext;
    this.footprint(t);
    t.ext = e; this.low = 0;
  }

  /** 1 = on its wheels, 0 = on its side, -1 = on its roof */
  get upright() { return this.Z[2]; }

  /** one substep; true once it is back on its wheels and can drive again */
  step(t: Car, dt: number, arena: Arena, cars: Car[], events: SimEvent[], rnd: () => number, crush: CrushFn, lean: (u: Car, x: number, y: number, N: number) => void): boolean {
    const h = t.handling, m = t.mass, H = h.cgHeight, mt = t.model.monster!, R = t.model.wheelRadius;
    const { F, Y, Z, w } = this;
    // a car ramming it changed its yaw and speed since last time
    w[2] += t.angVel - this.yaw;
    const cz = t.z + H;
    const ctl = t.controls, dead = t.wrecked;
    const thr = dead ? 0 : ctl.throttle, brk = dead ? 0 : ctl.brake, steer = dead ? 0 : ctl.steer;
    const force: V3 = [0, 0, -m * G], tq: V3 = [0, 0, 0];
    let touching = 0, hardest = 0, wheelHit = -1, hx = 0, hy = 0;
    const { travel, spread } = t.mon!.sus, soak = t.mon!.sus.bounce ?? (arena.bigAir ? SOAK : 1);
    this.base = t.mon!.floor;
    this.on = [];
    if ((this.bankFor -= dt) < 0) this.bank = 0;
    this.wedged = false;
    const near = cars.filter((c) => c !== t && Math.hypot(c.pos.x - t.pos.x, c.pos.y - t.pos.y) < 4.5 + c.halfL);

    /** which way a slope pushes: nothing on the flat or on a car */
    const slope = (x: number, y: number, z: number, who: Car | null): [number, number] => {
      if (who || (!arena.terrain && groundAt(arena, { x, y }, z) <= 0)) return [0, 0];
      const e = 0.15, at = (a: number, b: number) => groundAt(arena, { x: a, y: b }, z);
      return [clamp((at(x + e, y) - at(x - e, y)) / (2 * e), -1.6, 1.6), clamp((at(x, y + e) - at(x, y - e)) / (2 * e), -1.6, 1.6)];
    };
    /** the same for a car's own shape: down its windscreen, off the edge of its roof */
    const lie = (x: number, y: number, c: Car): [number, number] => {
      const l = c.toLocal({ x, y }), e = 0.12, f = c.forward, r = c.right;
      const a = clamp((carTop(c, l.x + e, l.y) - carTop(c, l.x - e, l.y)) / (2 * e), -1, 1), b = clamp((carTop(c, l.x, l.y + e) - carTop(c, l.x, l.y - e)) / (2 * e), -1, 1);
      return [f.x * a + r.x * b, f.y * a + r.y * b];
    };
    /** how far inside a car's sides a point is */
    const inset = (c: Car, x: number, y: number) => Math.min(c.ext.front - x, x + c.ext.rear, c.ext.right - y, y + c.ext.left);
    /** a point that is inside a car, not on top of it: how deep and the way out through the nearest side */
    const inside = (x: number, y: number, z: number) => {
      for (const c of near) {
        const l = c.toLocal({ x, y }), d = inset(c, l.x, l.y);
        if (d <= 0) continue;
        const under = carTop(c, l.x, l.y) - z;
        if (under < 0.45) continue;
        if (this.low - this.base > 0.9) this.over.add(c.id);
        if (!this.over.has(c.id) || under < d) continue;
        const e = c.ext, f = c.forward, r = c.right;
        const n = d === e.front - l.x ? f : d === l.x + e.rear ? { x: -f.x, y: -f.y } : d === e.right - l.y ? r : { x: -r.x, y: -r.y };
        return { c, d, n };
      }
      return null;
    };
    /** what is under a point: the ground, a ramp, or a car if the point came down on it from above */
    const floor = (x: number, y: number, z: number): [number, Car | null] => {
      let g = groundAt(arena, { x, y }, z), who: Car | null = null;
      for (const q of arena.tops ?? []) {
        if (q.height <= g || q.height < z) continue;
        const o = overTop(q, { x, y });
        if (o && (q.height - z < WALL_STEP || q.height - z <= o.d)) { g = this.bank = q.height; this.bankFor = 0.5; }
      }
      for (const c of near) {
        const l = c.toLocal({ x, y }), top = carTop(c, l.x, l.y);
        if (top > g && (z > top - 0.45 || (this.over.has(c.id) && top - z < inset(c, l.x, l.y)))) { g = top; who = c; }
      }
      return [g, who];
    };
    const apply = (r: V3, f: V3) => {
      for (let k = 0; k < 3; k++) force[k] += f[k];
      const q = cross(r, f);
      for (let k = 0; k < 3; k++) tq[k] += q[k];
    };
    const velAt = (r: V3): V3 => { const q = cross(w, r); return [t.vel.x + q[0], t.vel.y + q[1], t.vz + q[2]]; };
    const world = (b: V3): V3 => [0, 1, 2].map((k) => F[k] * b[0] + Y[k] * b[1] + Z[k] * b[2]) as V3;
    /** push it out sideways at a point that is inside a car, and the car the other way */
    const shove = (r: V3, hit: { c: Car; d: number; n: { x: number; y: number } }) => {
      const { c, d, n } = hit, v = velAt(r), out = (v[0] - c.vel.x) * n.x + (v[1] - c.vel.y) * n.y;
      this.wedged = true;
      const N = clamp(m * 60 * Math.min(d, 0.4) - m * 8 * out, 0, m * G * 2);
      apply(r, [n.x * N, n.y * N, 0]);
      c.vel.x -= (n.x * N * dt) / c.mass; c.vel.y -= (n.y * N * dt) / c.mass;
      return -out;
    };
    const rub = (v: number) => clamp(v / 0.5, -1, 1);

    // --- wheels: springy along the truck's own up, just fat rubber any other way ---
    const w0 = 2 * Math.PI * h.pitchFreq, kSpring = (m * w0 * w0) / 4, sag = (m * G) / 4 / kSpring;
    const treadsWere = Math.max(1, this.treads), stand = this.stand;
    const heading = Math.hypot(F[0], F[1]) > 0.35 ? Math.atan2(F[1], F[0]) : t.angle;
    const along = t.vel.x * Math.cos(heading) + t.vel.y * Math.sin(heading);
    // how far the light end is up, right past vertical, and how fast it is rising
    const tilt = stand * Math.atan2(F[2], Z[2]), rising = -stand * dot(w, Y), hold = stand > 0 ? thr : brk;
    const drive = Math.min(h.maxDriveForce, (h.enginePower * 1000 * t.damage.powerFactor()) / Math.max(1, Math.abs(along)));
    const riding = t.mon!.standT > STAND.after;
    // ease off as it comes up to the balance point, or full power just throws it on its back
    const ease = this.resting ? 1 : stand ? clamp(1 - (tilt - BALANCE) / 0.45, riding ? 0.35 : 0, 1) : 1;
    const loaded: number[] = [];
    this.treads = 0;
    const up = Math.max(0, Z[2]), soft = up * up, kRub = m * 90;
    for (let i = 0; i < 4; i++) {
      const wb = t.wheelBase(i), side = i % 2 ? 1 : -1;
      const tuck = (this.tuck[i] = Math.max(0, this.tuck[i] - dt * 0.9)), hub: V3 = [wb.x, wb.y, R - H - sag + tuck];
      let deep = 0, sum = 0, who: Car | null = null;
      const at: V3 = [0, 0, 0];
      let stuck: ReturnType<typeof inside> = null, stuckAt = at;
      for (const [c, s] of RIM) for (const e of [-1, 1]) {
        const r = world([hub[0] + c * R, hub[1] + e * mt.tyreWidth * 0.45, hub[2] + s * R]);
        const z = cz + r[2], [g, u] = floor(t.pos.x + r[0], t.pos.y + r[1], z), pen = g - z;
        const q = inside(t.pos.x + r[0], t.pos.y + r[1], z);
        if (q && q.d > (stuck?.d ?? 0)) { stuck = q; stuckAt = r; }
        if (pen <= 0) continue;
        if (pen > deep) { deep = pen; who = u; }
        sum += pen;
        for (let k = 0; k < 3; k++) at[k] += r[k] * pen;
      }
      if (stuck) hardest = Math.max(hardest, shove(stuckAt, stuck) * 0.6);
      let N = 0;
      if (sum > 0) {
        const r = at.map((q) => q / sum) as V3, v = velAt(r);
        const k = kSpring * soft + kRub * (1 - soft);
        const [gx, gy] = slope(t.pos.x + r[0], t.pos.y + r[1], cz + r[2], who);
        N = k * deep + kSpring * soft * tuck - (0.3 * soft + 0.55 * (1 - soft)) * Math.sqrt(k * m) * (v[2] - gx * v[0] - gy * v[1]);
        if (soft > 0.3 && deep > travel) N += kSpring * 7 * (deep - travel) * (v[2] - gx * v[0] - gy * v[1] > 0 ? soak : 1);
        N = clamp(N, 0, m * G * 3);
        if (N > 0) {
          touching++;
          if (-v[2] * 0.6 > hardest) { hardest = -v[2] * 0.6; wheelHit = i; }
          hx = r[0]; hy = r[1];
          // it still rolls along its tread, but drags on its sidewall
          const st = i < 2 && !stand ? t.steerAngle * EDGE.steer : 0, cs = Math.cos(st), ss = Math.sin(st);
          // a wheel pushes square to its axle whichever way the truck is pointing, straight up included
          const ax = Y[0] * cs - F[0] * ss, ay = Y[1] * cs - F[1] * ss, dl = Math.hypot(ax, ay);
          const dx = dl > 0.2 ? ay / dl : 1, dy = dl > 0.2 ? -ax / dl : 0;
          const tread = (1 - Math.abs(Y[2])) * (dl > 0.2 ? 1 : 0);
          if (tread > 0.4) { this.treads++; loaded.push(i); }
          const vl = v[0] * dx + v[1] * dy, vs = -v[0] * dy + v[1] * dx, mu = 0.8 * N;
          const slowing = dead || (brk && vl > 0.5) ? (stand < 0 && !dead ? 0.6 * ease : 1) : 0;
          // tipped onto its edge a tyre still drives on its shoulder and sidewall lugs, until the truck is down on its side
          const edge = clamp((Math.abs(Y[2]) - 0.45) / 0.3, 0, 1) * clamp((dl - 0.2) / 0.15, 0, 1) * clamp((Z[2] + 0.1) / 0.2, 0, 1), bite = Math.max(tread, EDGE.drive * edge);
          const pedal = dead ? 0 : Math.max(thr, vl < 0.5 ? brk : 0);
          let fl = -mu * rub(vl) * clamp((1 - tread) * (1 - edge * pedal) + slowing, 0, 1);
          // the engine's whole output goes to whichever wheels are down
          fl += bite * Math.min(mu, drive / treadsWere) * (thr * (stand > 0 ? ease : 1) - (vl < 0.5 ? brk * (stand < 0 ? ease : 0.7) : 0));
          const fs = -mu * rub(vs);
          apply(r, [dx * fl - dy * fs - gx * N, dy * fl + dx * fs - gy * N, N]);
          if (who) { this.on.push(who.id); lean(who, t.pos.x + r[0], t.pos.y + r[1], N); }
        }
      }
      this.comp[i] = clamp(tuck + (N > 0 ? deep * up : 0), 0, Math.max(0.8, travel));
      const free = (thr * 22 - brk * 8) / R;
      t.mon!.spin[i] += (N > 0 && up > 0.5 ? (t.vel.x * F[0] + t.vel.y * F[1]) / R : free) * dt;
      const p = world([hub[0], hub[1], hub[2]]);
      t.wheels[i].x = t.pos.x + p[0]; t.wheels[i].y = t.pos.y + p[1]; t.wheels[i].slip = t.wheels[i].spin = 0;
    }

    // --- bodywork: hard, slides, takes damage ---
    let bang = 0, struck: V3 | null = null;
    for (const b of this.body) {
      const r = world(b), z = cz + r[2], [g, who] = floor(t.pos.x + r[0], t.pos.y + r[1], z), pen = g - z;
      const stuck = inside(t.pos.x + r[0], t.pos.y + r[1], z);
      if (stuck) bang = Math.max(bang, shove(r, stuck));
      if (pen <= 0) continue;
      // on top of something moving it is that it slides against, not the ground
      const v = velAt(r);
      if (who) { v[0] -= who.vel.x; v[1] -= who.vel.y; }
      const [gx, gy] = who ? lie(t.pos.x + r[0], t.pos.y + r[1], who) : slope(t.pos.x + r[0], t.pos.y + r[1], z, who), into = v[2] - gx * v[0] - gy * v[1];
      // set down gently from a wheelie or nose stand it settles; thrown down it hits hard
      const easy = this.stand && into > -2.5;
      const N = clamp(m * (easy ? 260 : 520) * pen - m * (easy ? 24 : 15) * into, 0, m * G * 4);
      if (N <= 0) continue;
      touching++;
      if (-into > bang) { bang = -into; hx = r[0]; hy = r[1]; struck = b; }
      const rough = easy ? 0.2 : 0.5;
      apply(r, [-rough * N * rub(v[0]) - gx * N, -rough * N * rub(v[1]) - gy * N, N]);
      if (who) { this.on.push(who.id); lean(who, t.pos.x + r[0], t.pos.y + r[1], N); }
    }
    // and the other way about: roofs, bonnets and corners of cars digging into the flat of its sides, roof or belly
    for (const c of near) {
      const e = c.ext, digs: { r: V3; n: V3; d: number }[] = [], nx = Math.ceil((e.front + e.rear) / 0.6);
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= 4; j++) {
        const lx = -e.rear + 0.1 + ((e.front + e.rear - 0.2) * i) / nx, ly = -e.left + 0.1 + ((e.left + e.right - 0.2) * j) / 4, p = c.toWorld(lx, ly);
        const r: V3 = [p.x - t.pos.x, p.y - t.pos.y, carTop(c, lx, ly) - cz], x = dot(r, F), y = dot(r, Y), q = dot(r, Z);
        for (const [back, front, half, low, top] of this.hull) {
          const out = [front - x, x - back, half - y, half + y, top - q, q - low], d = Math.min(...out);
          if (d <= 0.02) continue;
          const k = out.indexOf(d), a = [F, Y, Z][k >> 1], s = k % 2 ? 1 : -1, n: V3 = [a[0] * s, a[1] * s, a[2] * s];
          // a car never pulls the truck down onto itself
          if (n[2] > -0.2) digs.push({ r, n, d });
        }
      }
      if (!digs.length) continue;
      touching++;
      const share = Math.min(1, 3 / digs.length);
      for (const { r, n, d } of digs) {
        const v = velAt(r), into = (v[0] - c.vel.x) * n[0] + (v[1] - c.vel.y) * n[1] + v[2] * n[2];
        const N = share * clamp(m * 400 * d - m * 14 * into, 0, m * G * 3);
        if (N <= 0) continue;
        if (-into > bang) { bang = -into; hx = r[0]; hy = r[1]; }
        const flat = Math.max(0, n[2]);
        apply(r, [n[0] * N - 0.4 * flat * N * rub(v[0] - c.vel.x), n[1] * N - 0.4 * flat * N * rub(v[1] - c.vel.y), n[2] * N]);
        c.vel.x -= (n[0] * N * dt) / c.mass; c.vel.y -= (n[1] * N * dt) / c.mass;
        if (flat > 0.3) { this.on.push(c.id); lean(c, t.pos.x + r[0], t.pos.y + r[1], N * flat); }
      }
    }
    this.touching = touching;
    for (const id of this.on) this.over.add(id);
    if (!touching && t.air === 0) t.mon!.leave(t, arena, F[2]);
    // up on one axle, whether or not that end of the body is scraping along with it
    const end = Math.atan2(F[2], Z[2]), way = Math.sign(end), scraping = touching > loaded.length;
    // it takes tyres to get up there, but once up the body can carry it by itself
    const leant = !dead && t.mon!.sus.stunts && Math.abs(Y[2]) < 0.45 && Math.abs(end) > (scraping ? 1.2 : 0.3) && Math.abs(end) < (scraping ? 2.3 : 1.9);
    this.slip = touching ? 0 : this.slip + dt;
    this.stand = leant && ((loaded.length && loaded.every((i) => (way > 0 ? i > 1 : i < 2))) || (this.resting && this.stand === way && !loaded.length && this.slip < 0.15)) ? way : 0;
    this.resting = !!this.stand && scraping;
    t.mon!.standT = this.stand ? t.mon!.standT + dt : Math.max(0, t.mon!.standT - dt * 3);

    // --- driver: balance it on one axle, trim it in the air. Lying down, the controls only turn the wheels ---
    // lain still a moment. Rivals can keep nudging it, so after a few seconds nearly still will do.
    const pace = Math.hypot(t.vel.x, t.vel.y, t.vz), turning = Math.hypot(w[0], w[1], w[2]);
    this.downFor = this.stand ? 0 : this.downFor + dt;
    this.calm = touching && (!this.stand || (this.resting && !thr && !brk)) && pace < 1 && turning < 0.7 ? this.calm + dt : 0;
    // parked on its nose or tail with nobody on the pedals is as good as over
    this.settled = this.calm > (this.stand ? 2 : 0.4) || (this.downFor > 3 && pace < 3 && turning < 2);
    if (this.stand) {
      // up on one axle: throttle holds a wheelie, brake and reverse hold a nose stand, steering turns it
      // resting on its nose or tail it stays put and drives along, unless the pedal is kept down to push it on over.
      // A dab leans it back on its tyres so they bite
      this.lean = this.resting && hold ? this.lean + dt : this.resting ? 0 : Math.max(0, this.lean - dt);
      const back = stand > 0 ? brk : thr, tip = clamp((this.lean - 0.5) / 0.7, 0, 1);
      const push = back && tilt > BALANCE ? back * clamp(15 * (-STAND.drop - rising), -15, 0) : this.resting ? tip * clamp(22 * (1.2 - rising), 0, 30) - (1 - tip) * clamp(15 * rising + (hold ? 5 : 0), -15, 15) : holdUp(tilt, rising, hold, t.mon!.standT);
      const nose = push * this.stand * m;
      const roll = clamp(-Y[2] * 14 - dot(w, F) * 4, -7, 7) * m;
      const yaw = steer * Math.min(1, 6 / Math.max(1, Math.abs(along))) * clamp(along / 3, -1, 1);
      for (let k = 0; k < 3; k++) tq[k] += F[k] * roll - Y[k] * nose;
      if (loaded.length) tq[2] += clamp((yaw - w[2]) * 12, -9, 9) * m;
    } else if (!touching && t.mon!.flipT >= 0 && (thr || brk)) {
      const twist = t.mon!.flipTwist(thr, brk, -dot(w, Y), Z[2], dt) * m, roll = clamp(-Y[2] * 5 - dot(w, F) * 3, -7, 7) * m;
      for (let k = 0; k < 3; k++) tq[k] += F[k] * roll - Y[k] * twist;
    } else if (!touching && Z[2] > 0.2) {
      const steady = t.mon!.flipTwist(0, 0, -dot(w, Y), Z[2], dt) * m;
      for (let k = 0; k < 3; k++) tq[k] -= Y[k] * steady;
      const nose = (thr * 0.9 - brk * 1.3) * m * 1.6 * (arena.bigAir && t.mon!.flipT < 0 ? 2 : 1), level = cross(Z, [0, 0, 1]);
      for (let k = 0; k < 3; k++) tq[k] += -Y[k] * nose + level[k] * m * 1.6 - w[k] * m * 0.8;
    }

    // --- one rigid body ---
    t.vel.x += (force[0] / m) * dt; t.vel.y += (force[1] / m) * dt; t.vz += (force[2] / m) * dt;
    t.pos.x += t.vel.x * dt; t.pos.y += t.vel.y * dt; t.z += t.vz * dt;
    const I: V3 = [m * spread[1], m * spread[0], 1 / t.invInertia];
    const wb: V3 = [dot(w, F), dot(w, Y), dot(w, Z)], tb: V3 = [dot(tq, F), dot(tq, Y), dot(tq, Z)];
    const gy = cross(wb, [wb[0] * I[0], wb[1] * I[1], wb[2] * I[2]]);
    for (let k = 0; k < 3; k++) wb[k] = clamp(wb[k] + ((tb[k] - gy[k]) / I[k]) * dt, -6, 6) * (touching ? 1 - 0.5 * dt : 1);
    for (let k = 0; k < 3; k++) w[k] = F[k] * wb[0] + Y[k] * wb[1] + Z[k] * wb[2];
    const turn = (a: V3): V3 => { const q = cross(w, a); return [a[0] + q[0] * dt, a[1] + q[1] * dt, a[2] + q[2] * dt]; };
    const f2 = unit(turn(F)), y1 = turn(Y), d = dot(f2, y1);
    this.F = f2; this.Y = unit([y1[0] - f2[0] * d, y1[1] - f2[1] * d, y1[2] - f2[2] * d]); this.Z = cross(this.F, this.Y);

    // --- keep the flat view of it (heading, footprint) in step for everything else in the game ---
    if (Math.hypot(this.F[0], this.F[1]) > 0.35) t.angle += Math.atan2(Math.sin(Math.atan2(this.F[1], this.F[0]) - t.angle), Math.cos(Math.atan2(this.F[1], this.F[0]) - t.angle));
    t.angVel = this.yaw = w[2];
    t.pitch = Math.asin(clamp(this.F[2], -1, 1));
    t.roll = Math.atan2(this.Y[2], this.Z[2]);
    t.aLong = t.aLat = 0;
    t.steerAngle += clamp(steer * h.steerMax - t.steerAngle, -h.steerSpeed * dt, h.steerSpeed * dt);
    this.footprint(t);

    this.thud -= dt;
    const hit = Math.max(bang, hardest);
    if (hit > 1.6 && this.thud <= 0) {
      this.thud = 0.18;
      const loud = t.mon!.thump(hit);
      if (loud) events.push({ t: 'land', car: t.id, x: t.pos.x + hx, y: t.pos.y + hy, s: hit, air: t.air, loud });
      // the ground pushes straight up, whichever way up the truck is
      if (struck && bang >= hardest) t.mon!.knocks.push({ speed: bang, x: struck[0], y: struck[1], n: [F[2], Y[2], Z[2]] });
      if (t.mon!.sus.fragile === 'all') {
        if (wheelHit >= 0 && !(struck && bang >= hardest)) t.mon!.knocks.push({ speed: hardest / 0.6, wheel: wheelHit, x: 0, y: 0, n: [F[2], Y[2], Z[2]] });
      } else if (bang > 2.5 && !dead) t.damage.chassis -= (bang - 2.5) * 0.012;
    }
    t.air = touching ? 0 : t.air + dt;
    const under = arena.terrain ? t.mon!.lie(t, arena.terrain) : { pitch: 0, roll: 0 };
    return touching >= 2 && !this.wedged && Math.abs(t.roll - under.roll) < LEVEL && Math.abs(t.pitch - under.pitch) < LEVEL && Math.abs(wb[0]) < 2.5 && Math.abs(wb[1]) < 2.5;
  }

  /**
   * A hit from the side at height `z` that changed the truck's speed by `dv`: caught low down it is tripped and
   * goes over, and so keeps some of its speed. Returns the share of `dv` left once some has gone into the spin.
   */
  trip(t: Car, dv: { x: number; y: number }, z: number) {
    const r: V3 = [0, 0, z - t.z - t.handling.cgHeight], q = cross(r, [dv.x, dv.y, 0]);
    const [pitch, roll] = t.mon!.sus.spread, a = dot(q, this.F) / roll, b = dot(q, this.Y) / pitch;
    const spun = cross(this.F.map((f, k) => f * a + this.Y[k] * b) as V3, r), v2 = dv.x * dv.x + dv.y * dv.y;
    const share = v2 > 0 ? 1 / (1 + Math.max(0, spun[0] * dv.x + spun[1] * dv.y) / v2) : 1;
    for (let k = 0; k < 3; k++) this.w[k] += (this.F[k] * a + this.Y[k] * b) * share;
    return share;
  }

  /** the box other cars meet: whatever of the truck is low enough to be in their way */
  private footprint(t: Car) {
    const e = { front: 0.6, rear: 0.6, left: 0.6, right: 0.6 }, f = t.forward, r = t.right, cz = t.z + t.handling.cgHeight, m = t.model;
    let low = Infinity;
    this.points = [];
    const add = (b: V3) => {
      const p = [0, 1, 2].map((k) => this.F[k] * b[0] + this.Y[k] * b[1] + this.Z[k] * b[2]);
      low = Math.min(low, cz + p[2]);
      this.points.push({ x: t.pos.x + p[0], y: t.pos.y + p[1], z: cz + p[2] });
      if (cz + p[2] - this.base > 1.7) return;
      const x = p[0] * f.x + p[1] * f.y, y = p[0] * r.x + p[1] * r.y;
      e.front = Math.max(e.front, x); e.rear = Math.max(e.rear, -x); e.right = Math.max(e.right, y); e.left = Math.max(e.left, -y);
    };
    for (const b of this.body) add(b);
    const R = m.wheelRadius, H = t.handling.cgHeight;
    for (let i = 0; i < 4; i++) { const wb = t.wheelBase(i); for (const x of [-R, R]) for (const z of [0, 2 * R]) for (const y of [-0.4, 0.4]) add([wb.x + x * 0.8, wb.y + y, z - H]); }
    t.ext = e;
    this.low = low;
  }
  /** height of its lowest point */
  low = 0;
}
