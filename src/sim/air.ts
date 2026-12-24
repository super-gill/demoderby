import { Body, V3, dot3 } from './body';
import type { Car } from './car';
import { LIQUIDS, Pool, chop, inPool } from './pool';
import { clamp } from './vec';

/**
 * Air: a cushion of it that holds a vehicle up, and a fan that pushes it along. Either can be put on anything, with or
 * without wheels, and neither knows what it is on. Sizes and strengths are in the model (`Cushion`, `Fan` in data.ts).
 */
const G = 9.81, AIR = 1.2;

/** how many places the cushion is felt in, front to back and side to side */
const ROWS = 5, COLS = 3;
/** how much harder than its fan a cushion can be squeezed, as a multiple of what it carries at rest */
const MOST = 5;
/** what the skirt itself pushes back with once it is folded right up under the hull, the same way */
const FOLDED = 2.5;
/** how fast the lift fan fills the skirt, and how fast that empties with the fan off, shares a second */
const FILLS = 3, DROPS = 4.5;
/** grip of a skirt that is dragging, and how much faster than it rubs along it goes over loose ground: m/s at which it is dragging properly */
const RUBBER = 0.45, CREEP = 0.5;
/** how much more air gets out under a stretch of skirt whose hull has been pushed in by a metre */
const TORN = 9;
/** how far a rudder turns, and the angle past which air no longer follows it, rad */
const TURNS = 0.55, STALL = 0.42;
/** push of a fin for each radian it is off the air going past it, per square metre and unit of pressure */
const LIFT = 2.6;
/** the share of full power its driver blips the fan with to have some air over the rudders, off the pedals */
const BLIP = 0.3;
/** how much of the engine's work a fan turns into push */
const WORTH = 0.72;

/** What is under a point: how high it is, and whose roof that is if it is another vehicle's */
export type Below = (x: number, y: number, z: number) => { h: number; on: { body: Body } | null };

export class Air {
  /** how full the skirt is, 0 to 1 */
  full = 0;
  /** push of the fan now, N, and how far its blades have turned, rad */
  push = 0;
  turned = 0;
  /** where the rudders are, rad: + swings the nose to the right */
  rudder = 0;
  /** and the flap across the same air, rad: + pushes the tail up and the nose down */
  flap = 0;
  /** places in the cushion that are bearing weight, and the share of the vehicle's weight that it carries */
  down = 0;
  borne = 0;
  /** gap under the skirt at each place, m, front row first, left to right. Below 0 the skirt is folded by that much */
  gap: number[] = [];
  /** the pool it is over, if it is */
  over: Pool | null = null;
  private torn: number[] = new Array(ROWS * COLS).fill(0);
  /** weight on each place last step, N per square metre, which is what dents the water */
  private press: number[] = new Array(ROWS * COLS).fill(0);

  reset() { this.push = this.rudder = this.flap = this.down = this.borne = 0; this.full = 0; this.gap = []; this.press.fill(0); this.over = null; }

  /** where each place is, ahead of the centre of mass and out from the middle, m */
  private static at(c: Car, i: number): [number, number] {
    const q = c.model.cushion!;
    return [q.long * (0.5 - ((i / COLS | 0) + 0.5) / ROWS) + (q.x ?? 0), q.wide * (((i % COLS) + 0.5) / COLS - 0.5)];
  }
  /** its four corners, as wheels count: front left, front right, back left, back right */
  static corners(c: Car) { return [0, COLS - 1, (ROWS - 1) * COLS, ROWS * COLS - 1].map((i) => { const [x, y] = Air.at(c, i); return c.toWorld(x, y); }); }

  /** hull that has been pushed in lets the skirt hang loose there, and the air out under it */
  dent(c: Car) {
    if (!c.model.cushion) return;
    const df = c.damage.deform;
    this.torn = this.torn.map((_, i) => {
      if (i % COLS === 1 && i >= COLS && i < (ROWS - 1) * COLS) return 0;
      const [x, y] = Air.at(c, i);
      let worst = 0;
      df.base.forEach((b, k) => { if (Math.hypot(b.x - x, b.y - y) < 0.9) worst = Math.max(worst, df.intrusion(k)); });
      return worst * TORN;
    });
  }

  step(c: Car, body: Body, dt: number, below: Below, pools: Pool[] | undefined) {
    this.down = this.borne = 0;
    if (c.model.cushion) this.float(c, body, dt, below, pools);
    if (c.model.fan) this.blow(c, body, dt);
  }

  /**
   * The cushion. A fan pumps air in and it gets out through the gap under the skirt: the smaller the gap the higher the
   * pressure, so it finds its own height, and being squeezed or let go changes the pressure too, which is what damps it.
   * All of it pushes square to whatever is underneath, so it floats down hills and is held back by going up them.
   */
  private float(c: Car, body: Body, dt: number, below: Below, pools: Pool[] | undefined) {
    const q = c.model.cushion!, H = c.handling.cgHeight, { F, Y, Z, p } = body, n = ROWS * COLS, area = (q.long * q.wide) / n;
    const on = !c.wrecked && !c.controls.handbrake;
    this.full = clamp(this.full + (on ? FILLS : -DROPS) * dt, 0, 1);
    // what one place carries at rest, and how readily the gap lets the air out from under it
    const each = (c.handling.mass * G) / n, leak = (1 - 1 / q.spare) / q.gap, deep = c.model.rideHeight - 0.06 - q.gap, upright = clamp((Z[2] - 0.2) / 0.4, 0, 1);
    const near = pools?.filter((o) => p[0] > o.box[0] - q.long && p[1] > o.box[1] - q.long && p[0] < o.box[2] + q.long && p[1] < o.box[3] + q.long);
    const high: number[] = [], hem: V3[] = [], whose: ReturnType<Below>['on'][] = [], wet: number[] = [];
    this.over = null;
    for (let i = 0; i < n; i++) {
      const [x, y] = Air.at(c, i), r = body.out(x, y, q.gap - H), X = p[0] + r[0], W = p[1] + r[1], hull = p[2] + r[2] + deep * Z[2], b = below(X, W, hull);
      let h = b.h, on = b.on, sunk = 0;
      const pool = near?.find((o) => inPool(o, X, W));
      if (pool) {
        // it stands on the liquid, pressed down by its own weight: into water, hardly at all into mud, which holds itself up
        const { heavy, stiff } = LIQUIDS[pool.of], top = pool.level + chop(pool, X, W), dent = Math.max(0, this.press[i] - stiff) / (heavy * G);
        if (top > h) { this.over = pool; sunk = Math.min(dent, top - h); h = top - sunk; on = null; }
      }
      high.push(Math.min(h, hull)); hem.push(r); whose.push(on); wet.push(sunk);
    }
    const dx = q.long / ROWS, dy = q.wide / COLS;
    let dented = 0;
    for (let i = 0; i < n; i++) {
      const row = (i / COLS) | 0, col = i % COLS, r = hem[i], v = body.at(r), o = whose[i];
      if (o) { const u = o.body.at([p[0] + r[0] - o.body.p[0], p[1] + r[1] - o.body.p[1], p[2] + r[2] - o.body.p[2]]); for (let k = 0; k < 3; k++) v[k] -= u[k]; }
      const gap = (this.gap[i] = p[2] + r[2] - high[i]);
      // the lie of what is under it, from its neighbours: rise over run along the hull and across it
      const front = row ? i - COLS : i, back = row < ROWS - 1 ? i + COLS : i, left = col ? i - 1 : i, right = col < COLS - 1 ? i + 1 : i;
      const a = clamp((high[front] - high[back]) / (dx * (row && row < ROWS - 1 ? 2 : 1)), -1.5, 1.5), b = clamp((high[right] - high[left]) / (dy * (col === 1 ? 2 : 1)), -1.5, 1.5);
      const sx = a * F[0] + b * Y[0], sy = a * F[1] + b * Y[1], opening = v[2] - v[0] * sx - v[1] * sy;
      // The fan gives less the more it has to move: what gets out through the gap, and what goes to fill the room as that opens
      const k = q.spare * leak * (1 + this.torn[i]) * Math.max(0, gap), room = q.spare * (1 - q.settle * opening), root = (Math.sqrt(k * k + 4 * Math.max(0, room)) - k) / 2;
      const lift = Math.min(MOST, root * root) * this.full * upright;
      // folded up, the skirt itself bears some of it, and drags
      const fold = clamp(-gap / deep, 0, 1) * FOLDED * this.full * upright * (opening < 0 ? 1 : 0.6), N = (lift + fold) * each;
      this.press[i] = N / area; dented += wet[i];
      if (N <= 0) continue;
      if (gap < q.gap * 4) this.down++;
      this.borne += N / (c.mass * G);
      const j: V3 = [-sx * N * dt, -sy * N * dt, N * dt];
      const rubs = fold * each * RUBBER * (wet[i] ? 0.4 : 1), going = Math.hypot(v[0], v[1]);
      if (rubs && going > 1e-3) { const f = Math.min((rubs * going) / (going + CREEP), (going * c.mass) / n / dt * 0.5) * dt / going; j[0] -= v[0] * f; j[1] -= v[1] * f; }
      body.push(j, r);
      if (o) o.body.push([-j[0], -j[1], -j[2]], [p[0] + r[0] - o.body.p[0], p[1] + r[1] - o.body.p[1], p[2] + r[2] - o.body.p[2]]);
    }
    // The dent it makes in the water goes along with it as a wave, and it is always climbing out of that: hardest at the speed
    // whose wave is twice as long as it is, and past that hardly at all
    const speed = Math.hypot(body.v[0], body.v[1]);
    if (dented > 0 && speed > 0.1) {
      const x = (G * q.long) / (speed * speed), climb = ((2 * dented) / n / q.long) * (x < Math.PI ? 1 - Math.cos(x) : 2 * (Math.PI / x) ** 2), f = -Math.min(climb * this.borne * c.mass * G * dt, speed * c.mass * 0.2) / speed;
      body.push([body.v[0] * f, body.v[1] * f, 0], [0, 0, 0]);
    }
  }

  /**
   * The fan, and the rudders in the air behind it. They only bite on air going past them, so there is little steering without
   * power. The fins hold it straight the same way, as far as the air has anything to do with which way that is.
   */
  private blow(c: Car, body: Body, dt: number) {
    const f = c.model.fan!, h = c.handling, d = c.damage, { F, Y, Z } = body, ctl = c.wrecked ? null : c.controls, ahead = dot3(body.v, F);
    const lever = ctl ? c.steerAngle / h.steerMax : 0, power = h.enginePower * 1000 * d.powerFactor() * (d.loadout.engineTune === 'hot' ? 1.15 : 1) * f.share;
    // the driver asks for a rate of turn, and moves the rudders to get it: over the other way to stop one
    const ask = lever * f.spin, rate = dot3(body.w, Z), off = ask - rate;
    const to = ctl ? clamp(off * 0.6, -1, 1) * TURNS * d.steerLockFactor() : 0;
    this.rudder += clamp(to - this.rudder, -h.steerSpeed * dt, h.steerSpeed * dt);
    // The flap is all the rider has to steady it with once it is off the ground. It stops it pitching, it does not level it
    const nod = dot3(body.w, Y), tip = ctl && !this.down ? clamp(-nod * 0.9, -1, 1) * TURNS : 0;
    this.flap += clamp(tip - this.flap, -h.steerSpeed * dt, h.steerSpeed * dt);
    let want = 0;
    if (ctl) {
      want = ctl.throttle * Math.min(h.maxDriveForce * f.share, (WORTH * power) / Math.max(1, ahead)) - ctl.brake * Math.min(h.reverseForce * f.share, (WORTH * power) / Math.max(1, -ahead));
      if (!ctl.throttle && !ctl.brake) want = BLIP * h.maxDriveForce * f.share * clamp(Math.max(Math.abs(off) - 0.15, this.down ? 0 : Math.abs(nod) - 0.15), 0, 1);
    }
    this.push += (want - this.push) * Math.min(1, dt / f.spool);
    const at = body.out(f.x, 0, f.z - h.cgHeight), push = this.push * dt;
    if (push) body.push([F[0] * push, F[1] * push, F[2] * push], at);
    this.turned = (this.turned + (ctl ? 12 + 60 * Math.sqrt(Math.abs(this.push) / (h.maxDriveForce * f.share)) : 0) * dt) % (Math.PI * 2);
    // how much faster the air leaves the fan than it came: from the push, over the size of it. Backwards it is turned round by scoops, and still goes past the rudders
    const v = body.at(at), along = dot3(v, F), side = dot3(v, Y), wash = Math.sqrt(along * along + (2 * Math.abs(this.push)) / (AIR * f.disc)) - Math.abs(along), past = Math.abs(along) + wash;
    if (past < 0.5) return;
    const strength = 0.5 * AIR * f.fin * past * past * LIFT * dt, still = along > -2 ? 1 : 0;
    const bite = (turned: number, across: number) => strength * clamp(turned - still * Math.atan2(across, past), -STALL, STALL);
    const y = bite(-this.rudder, side), z = bite(this.flap, dot3(v, Z));
    body.push([Y[0] * y + Z[0] * z, Y[1] * y + Z[1] * z, Y[2] * y + Z[2] * z], at);
  }
}
