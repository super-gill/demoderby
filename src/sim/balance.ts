import { dot3 } from './body';
import { OFF_ROAD, OffRoad } from './model';
import type { Rig } from './rig';
import { clamp } from './vec';
import type { Pedals } from './wheels';

/** up on one axle with a pedal down: how fast the driver lets the light end climb, and how fast to bring it back once off the pedal, rad/s */
const RISE = 0.5, DROP = 0.7;
/** up past here it is standing on its end, held up whether or not the bodywork touches, rad */
const ON_END = 1.4;
/** how fast the driver can turn it over off a steep ramp, rad/s */
const FLIP_RATE = 2.9;

/**
 * What the driver of a truck does with its pedals beyond on and off: easing the power to keep a wheelie or a nose stand
 * balanced, and feeding it in gently when up on two side wheels. It is only ever pedals. Grip, power, brakes and
 * weight do the lifting. The one exception is flips off a steep ramp in a show, which get a push (`act`).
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
  /** seconds since anything last touched */
  private slip = 0;
  /** it left a steep ramp nose-high, so the driver can flip it: seconds spent turning it so far, -1 = not that kind of jump */
  flipT = -1;

  constructor(spec: OffRoad) { this.how = { ...OFF_ROAD, ...spec }; }

  reset() { this.stand = this.standT = this.slip = this.from = 0; this.resting = false; this.flipT = -1; }

  /** how it is standing, from what touched last step: before the wheels turn. Returns what is to be done with the pedals, if anything */
  look(r: Rig, dt: number): Pedals | undefined {
    const c = r.car, b = r.body, { gear } = r, { F, Y, Z } = b, dead = c.wrecked, m = c.mass, h = c.handling;
    const down = gear.load.map((q, i) => q > 0 || gear.pressed[i] > 0), loaded = down.some((q) => q), ahead = gear.spec.axles.map((ax) => ax.x > 0), front = down.some((q, i) => q && ahead[i >> 1]), back = down.some((q, i) => q && !ahead[i >> 1]);
    if (!r.touching && !loaded) {
      // leaving the ground: is this a jump it can be flipped off? Only if it was thrown up steeply, nose first
      if (this.slip === 0) this.flipT = this.how.stunts && F[2] > 0.3 && b.v[2] > 5 && b.v[2] > c.speed * 0.6 ? 0 : -1;
      this.slip += dt;
    } else this.slip = 0;
    // against the ground it is on, not the horizon
    const end = Math.atan2(F[2], Z[2]) - r.slope.pitch, way = Math.sign(end), high = Math.abs(end), scraping = r.scraping;
    // up a slope it has to come up off the slope. Dropping in on one end out of the air is another matter
    if (front && back) this.from = end;
    else if (this.slip > 0.25) this.from = 0;
    // (at any speed the driver keeps the power on over the lip, which is what throws it into a flip)
    const risen = this.stand ? high : high - Math.max(0, way * this.from) * clamp((6 - c.speed) / 3, 0, 1);
    // it takes tyres to get up there, but once up the body can carry it by itself
    const one = loaded ? (way > 0 ? back && !front : front && !back) : this.resting && Math.sign(this.stand) === way && this.slip < 0.15;
    const up = !dead && this.how.stunts && Math.abs(Y[2]) < 0.45 && (scraping ? high > 1.2 : risen > 0.32) && high < (scraping ? 2.3 : 1.9) && one;
    this.stand = up ? way * clamp((high - 0.32) / 0.15, 0.01, 1) : 0;
    this.resting = up && (scraping || high > ON_END);
    this.standT = up ? this.standT + dt : Math.max(0, this.standT - dt * 3);
    if (!up) return this.how.stunts && Math.abs(Y[2]) > 0.4 && loaded && !dead ? { throttle: 1, brake: 1, along: dot3(b.v, F), feather: 0.6 } : undefined;

    const along = c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle), out: Pedals = { throttle: 1, brake: 1, along };
    const hold = way > 0 ? c.controls.throttle : c.controls.brake, other = way > 0 ? c.controls.brake : c.controls.throttle;
    if (this.resting || other) return out;
    // the axle it is up on: how far below the middle of its weight it touches the ground, and how far behind
    const ax = gear.spec.axles[way > 0 ? gear.spec.axles.length - 1 : 0], hub = b.out(ax.x, 0, ax.radius - h.cgHeight), flat = Math.hypot(F[0], F[1]) || 1;
    const tall = Math.max(0.5, ax.radius - hub[2]), arm = (-way * (hub[0] * F[0] + hub[1] * F[1])) / flat, rate = -way * dot3(b.w, Y);
    const need = (want: number) => ((m * this.how.spread[0] + m * arm * arm) * clamp(8 * (want - rate), -6, 6) + m * 9.81 * arm) / tall;
    if (hold) {
      const braking = way < 0 && along > 0.5, most = braking ? h.brakeForce * ax.brake : Math.min(way > 0 ? h.maxDriveForce : h.reverseForce, (h.enginePower * 1000) / Math.max(1, Math.abs(along)));
      const share = clamp(need(RISE) / most, 0, 1);
      if (way > 0) out.throttle = share; else out.brake = share;
    } else if (arm < 0.35) {
      // off the pedal and nearly over: a dab of brake (or in a nose stand, of drive) brings it back down
      const F0 = -need(-DROP);
      if (F0 > 0 && way * along > 0.5) out.dab = clamp(F0 / (h.brakeForce * ax.brake), 0, 1);
    }
    return out;
  }

  /** the one push that is not a real one: turning it over in the air off a steep ramp. Throttle takes the nose up and over, brake brings it back down */
  act(r: Rig, dt: number) {
    const c = r.car, b = r.body, { F, Y } = b, way = c.controls.throttle - c.controls.brake;
    if (this.slip <= 0 || this.flipT < 0 || !way || c.wrecked) return;
    this.flipT += dt;
    const twist = clamp((way * (FLIP_RATE + 0.8 * this.flipT) + dot3(b.w, Y)) * 14, -26, 26) * c.mass * dt, roll = clamp(-Y[2] * 5 - dot3(b.w, F) * 3, -7, 7) * c.mass * dt;
    b.twist([F[0] * roll - Y[0] * twist, F[1] * roll - Y[1] * twist, F[2] * roll - Y[2] * twist]);
  }
}
