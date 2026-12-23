import { V3, UP, cross3, dot3 } from './body';
import { OFF_ROAD, OffRoad } from './data';
import type { Rig } from './rig';
import { clamp } from './vec';
import type { Pedals } from './wheels';

/** angle where it balances on one axle, rad: less and it wants to drop, more and it wants to go over */
const BALANCE = 0.8;
/** `rise` and `drop`: how fast the raised end climbs on the pedal and comes down off it, rad/s; past `gone` there is
 * no saving it. All of that starts once it has been up for `after` seconds, so tipping over the lip of a ramp is no wheelie. */
const STAND = { rise: 0.5, drop: 0.7, gone: 1.45, after: 0.4 };
/** how much of the push back from a slope is kept from holding the nose down */
const RAMP = 0.5;
/** up past here it is standing on its end, held up whether or not the bodywork touches, rad */
const ON_END = 1.4;
/** how fast the driver can turn it over off a steep ramp, rad/s */
const FLIP_RATE = 2.9;
/** how much of the steering reaches the tyres once they are up on their edges */
const EDGE_STEER = 0.65;

/**
 * What the driver does up on one axle, as a twist per kg that raises the light end. `up` is how far that end
 * is off level, `rate` how fast it is rising, `pedal` the throttle in a wheelie or the brake in a nose stand, `t` how long it has been up.
 * There is no angle it stops at: on the pedal it keeps climbing, right over in the end, and off it the end
 * comes back down unless it is already as good as over. Limited, so a big hit still throws it.
 */
const holdUp = (up: number, rate: number, pedal: number, t: number) => {
  const riding = t > STAND.after;
  // getting it up there takes most of its weight off its back foot
  const heave = 8.6 * Math.sin(clamp(up, 0, 1)) * clamp((0.95 - up) / 0.2, 0, 1);
  if (pedal) return pedal * (clamp(15 * (Math.max(2 * (BALANCE - up), riding ? STAND.rise : -Infinity) - rate), -15, 15) + heave);
  return riding && up > BALANCE && up < STAND.gone ? clamp(15 * (-STAND.drop - rate), -15, 0) * clamp((up - BALANCE) / 0.15, 0, 1) : 0;
};

/**
 * The driver's own balance, over and above steering and pedals: wheelies and nose stands, trimming it in the air, and
 * flips. All of it is twists on the body, and how much of it a vehicle has is in its `OffRoad` numbers. Lying down there is none.
 */
export class Balance {
  readonly how: OffRoad & typeof OFF_ROAD;
  /** up on one axle with the other in the air: up to 1 on the rear (a wheelie), down to -1 on the front (a nose stand) */
  stand = 0;
  /** seconds it has been up like that */
  standT = 0;
  /** up on one axle and resting on that end of it */
  resting = false;
  /** how far off level it was when that end last had weight on it: the front hanging over the top of a ramp is no wheelie, however steep the ramp */
  private from = 0;
  /** seconds a pedal has been held down like that, and since anything last touched */
  private lean = 0;
  private slip = 0;
  /** it left a steep ramp nose-high, so the driver can flip it: seconds spent turning it so far, -1 = not that kind of jump */
  flipT = -1;

  constructor(spec: OffRoad) { this.how = { ...OFF_ROAD, ...spec }; }

  reset() { this.stand = this.standT = this.lean = this.slip = this.from = 0; this.resting = false; this.flipT = -1; }

  /** how it is standing, from what touched last step: before the wheels turn. Returns what is to be done with the pedals, if anything */
  look(r: Rig, dt: number): Pedals | undefined {
    const c = r.car, b = r.body, { gear } = r, { F, Y, Z } = b, dead = c.wrecked;
    const down = gear.load.map((q, i) => q > 0 || gear.pressed[i] > 0), loaded = down.some((q) => q), front = down.slice(0, 2).some((q) => q), back = down.slice(2).some((q) => q);
    if (!r.touching && !loaded) {
      // leaving the ground: is this a jump it can be flipped off? Only if it was thrown up steeply, nose first
      if (this.slip === 0) this.flipT = this.how.stunts && F[2] > 0.3 && b.v[2] > 5 && b.v[2] > c.speed * 0.6 ? 0 : -1;
      this.slip += dt;
    } else this.slip = 0;
    // against the ground it is on, not the horizon
    const end = Math.atan2(F[2], Z[2]) - r.slope.pitch, way = Math.sign(end), high = Math.abs(end), scraping = r.scraping;
    // up a slope it has to come up off the slope. Dropping in on one end out of the air is another matter
    if (front && back) this.from = Math.atan2(F[2], Z[2]) - r.slope.pitch;
    else if (this.slip > 0.25) this.from = 0;
    // (at any speed the driver keeps the nose up over the lip, which is what throws it into a flip)
    const risen = this.stand ? high : high - Math.max(0, way * this.from) * clamp((6 - c.speed) / 3, 0, 1);
    // it takes tyres to get up there, but once up the body can carry it by itself
    const one = loaded ? (way > 0 ? back && !front : front && !back) : this.resting && Math.sign(this.stand) === way && this.slip < 0.15;
    const up = !dead && this.how.stunts && Math.abs(Y[2]) < 0.45 && (scraping ? high > 1.2 : risen > 0.32) && high < (scraping ? 2.3 : 1.9) && one;
    this.stand = up ? way * clamp((high - 0.32) / 0.15, 0.01, 1) : 0;
    this.resting = up && (scraping || high > ON_END);
    this.standT = up ? this.standT + dt : Math.max(0, this.standT - dt * 3);
    if (!up) return this.how.stunts && Math.abs(Y[2]) > 0.4 && loaded && !dead ? { throttle: 1, brake: 1, along: dot3(b.v, F), feather: 0.6 } : undefined;
    // ease off as it comes up to the balance point, or full power just throws it on its back
    const ease = this.resting ? 1 : clamp(1 - (high - BALANCE) / 0.45, this.standT > STAND.after ? 0.35 : 0, 1), along = c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle);
    return { throttle: way > 0 ? ease : 1, brake: way < 0 ? (along > 0.5 ? 0.6 * ease : ease) : 1, along };
  }

  /** the twists themselves, after the wheels have pushed */
  act(r: Rig, dt: number) {
    const c = r.car, b = r.body, { F, Y, Z, w } = b, m = c.mass, s = this.how, tq: V3 = [0, 0, 0];
    const dead = c.wrecked, thr = dead ? 0 : c.controls.throttle, brk = dead ? 0 : c.controls.brake, steer = dead ? 0 : c.controls.steer;
    const rising = -dot3(w, Y);
    if (this.stand) {
      // throttle holds a wheelie, brake and reverse hold a nose stand, steering turns it. Resting on its nose or tail it
      // stays put and drives along, unless the pedal is kept down to push it on over. A dab leans it back on its tyres so they bite
      const way = Math.sign(this.stand), tilt = way * Math.atan2(F[2], Z[2]), rate = way * rising, hold = way > 0 ? thr : brk, other = way > 0 ? brk : thr;
      this.lean = this.resting && hold ? this.lean + dt : this.resting ? 0 : Math.max(0, this.lean - dt);
      const tip = clamp((this.lean - 0.5) / 0.7, 0, 1), sure = clamp((tilt - 0.45) / 0.3, 0, 1);
      const push = other && tilt > BALANCE ? other * clamp(15 * (-STAND.drop - rate), -15, 0) : this.resting ? tip * clamp(22 * (1.2 - rate), 0, 30) - (1 - tip) * clamp(15 * rate + (hold ? 5 : 0), -15, 15) : holdUp(tilt, rate, hold, this.standT);
      const nose = push * this.stand * m, roll = clamp(-Y[2] * 14 - dot3(w, F) * 4, -7, 7) * m * sure, along = c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle);
      for (let k = 0; k < 3; k++) tq[k] += F[k] * roll - Y[k] * nose;
      const yaw = steer * Math.min(1, 6 / Math.max(1, Math.abs(along))) * clamp(along / 3, -1, 1);
      if (r.gear.down || r.gear.pressed.some((q) => q > 0)) tq[2] += clamp((yaw - w[2]) * 12, -9, 9) * m * sure;
    } else if (s.stunts && r.gear.shove > 0 && !dead) {
      // hitting a ramp the driver lets the nose come up with it. Crawling up one, it is only weight on wheels
      const ram = RAMP * clamp((c.speed - 3) / 3, 0, 1) * r.gear.shove * c.handling.cgHeight;
      for (let k = 0; k < 3; k++) tq[k] -= Y[k] * ram;
    } else if (this.slip > 0 && !dead) {
      const way = thr - brk;
      if (this.flipT >= 0 && way) {
        // throttle takes the nose up and over, brake brings it back down
        this.flipT += dt;
        const twist = clamp((way * (FLIP_RATE + 0.8 * this.flipT) - rising) * 14, -26, 26) * m, roll = clamp(-Y[2] * 5 - dot3(w, F) * 3, -7, 7) * m;
        for (let k = 0; k < 3; k++) tq[k] += F[k] * roll - Y[k] * twist;
      } else if (Z[2] > 0.2) {
        // wheels spinning up or braking in the air swing the nose the other way; letting go steadies it
        const steady = this.flipT >= 0 ? (Z[2] > 0.3 ? -rising * 4 : 0) : -rising * s.hush, nose = ((thr * 0.9 - brk * 1.3) * s.swing + steady) * m, level = cross3(Z, UP);
        for (let k = 0; k < 3; k++) tq[k] += -Y[k] * nose + (level[k] * 1.6 - (w[k] - UP[k] * w[2]) * 0.8) * m * s.steady;
      }
    }
    b.twist([tq[0] * dt, tq[1] * dt, tq[2] * dt]);
  }

  /** what it does with the steering once it is leaning on the edges of its tyres */
  steer(Yz: number) { return 1 - (1 - EDGE_STEER) * clamp((Math.abs(Yz) - 0.4) / 0.2, 0, 1); }
}
