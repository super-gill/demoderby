import { dot3 } from './body';
import { OFF_ROAD, OffRoad } from './model';
import type { Rig } from './rig';
import { clamp, lerp } from './vec';
import type { Pedals } from './wheels';

/** up on one axle with a pedal down: how fast the driver lets the light end climb, and how fast to bring it back once off the pedal, rad/s */
const RISE = 0.5, DROP = 0.7;
/** up past here it is standing on its end, held up whether or not the bodywork touches, rad */
const ON_END = 1.4;
/** how fast the driver can turn it over off a steep ramp, rad/s */
const FLIP_RATE = 2.9;
/** up on two side wheels: how far over it has to be before the driver works at keeping it there, rad, and how fast it can be rolling and still be caught, rad/s */
const EDGED = 0.55, CAUGHT = 2.5;
/** how hard the driver pulls it back to where it balances, per rad and per rad/s of roll, and laid right over on its sidewalls. The hardest sideways that takes. All as m/s2 */
const PULL = 7, STILL = 9, PULL_LAID = 10, STILL_LAID = 11.5, HARD = 60;
/** how tight the driver turns up there with the wheel hard over, m/s2: away from the side it is up on, towards it, and laid over */
const ROUND_OUT = 2.4, ROUND_IN = 1.8, ROUND_LAID = 4;
/** off the pedal, how far short of balancing it is leaned to bring it down, rad */
const LET = 0.9;
/** leaned less than this it is left to drop back onto its wheels, and past it the driver picks it up to where it balances, rad */
const MOST_UP = 0.75;
/** the speeds the pedals are eased to: straight on, with the wheel hard over, and laid over. Over what range, and how much of a dab of brake if that is not enough, m/s */
const FAST = 10, SPIN = 4, LAID = 2.2, EASE = 1.5, DAB = 0.15;
/** what turns in this much room is laid over at that speed, and what needs more has to go round faster to be held up, m */
const ROOM = 3.8;
/** slow enough to be laid over straight from a fall, m/s, and how long it has to have been balanced otherwise, s */
const SLOW = 5, HELD = 0.4;
/** slowest it counts on for its steering, m/s. Least of its lock used in catching a fall, however far over */
const CRAWL = 3, LEAST = 0.25;
/** the faster it goes, the more of its steering goes on making the tyres bite and the less on going round: over what speeds, m/s, and how much of that goes on at the front, and at the back, which turns the same way for it */
const QUICK = [8, 14], BITE = 3, BITE_REAR = 1.5;
/** wheel held this far towards the side it is falling to is a driver who wants it back on four wheels */
const DOWN = 0.75;

/**
 * What the driver of a truck does with its pedals beyond on and off: easing the power to keep a wheelie or a nose stand
 * balanced, and feeding it in gently when up on two side wheels, where
 * the driver's hands help as well (`steady`). It is only ever the pedals and the wheel. Grip, power, brakes and weight do the lifting. The one exception is flips off a steep ramp in a show, which get a push (`act`).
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

  reset() { this.stand = this.standT = this.slip = this.from = this.sure = this.held = 0; this.laid = false; this.resting = false; this.flipT = -1; }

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
    if (!up) {
      if (!this.how.stunts || !loaded || dead || Math.abs(Y[2]) <= 0.4) { this.sure = this.held = 0; this.laid = false; return undefined; }
      const out: Pedals = { throttle: 1, brake: 1, along: dot3(b.v, F), feather: 0.6 };
      this.edge(r, down, out, dt);
      return out;
    }
    this.sure = this.held = 0; this.laid = false;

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

  /**
   * Up on the two wheels of one side with the power on: the small corrections at the wheel that keep it there. To hold it, the tyres have
   * to be driven under its weight the way it is falling. To turn as well it leans a little less, or a little more, as anything on two
   * wheels does. Off the power it is steered back down onto its wheels
   */
  private edge(r: Rig, down: boolean[], out: Pedals, dt: number) {
    const c = r.car, b = r.body, { gear } = r, h = c.handling, ctl = c.controls, { axles } = gear.spec;
    const over = Math.atan2(b.Y[2], b.Z[2]) - r.slope.roll, s = Math.sign(over), lean = Math.abs(over), rate = s * dot3(b.w, b.F);
    const low = s > 0 ? 0 : 1, side = down.every((q, i) => (i % 2 === low ? q : !q)), stick = ctl.steer * s;
    // Once it is balanced, or when it is slow, the wheel put hard over the way it is leaning lays it down further and it goes round on its sidewalls, held up by that alone.
    // Falling at speed, the same thing throws it back onto its wheels, and that is left alone
    const laid = (this.laid = ctl.throttle > 0 && stick < (this.laid ? -0.4 : -0.6) && (this.laid || this.held > HELD || (lean > 0.95 && out.along < SLOW)));
    const save = ctl.throttle > 0 && stick < -DOWN && !laid;
    const on = h.steady > 0 && !gear.spec.belt && side && !r.scraping && lean > EDGED && (ctl.throttle > 0 || this.sure > 0) && !save && !ctl.brake && !ctl.handbrake && out.along > 0.3;
    // it is taken in hand once it is up there, and not while it is being thrown over
    if (!on) this.sure = Math.max(0, this.sure - dt * 6);
    else if (this.sure || Math.abs(rate) < CAUGHT) this.sure = Math.min(1, this.sure + dt * 15);
    // falling, and steering after it: as much lock as the tyres can use at that angle, and no more, or they only skid
    if (save && h.steady && side && lean > EDGED) { const q = Math.atan(Math.tan(h.steerMax) * Math.max(b.Z[2] ** 2, LEAST)) * -s; out.hands = [q, -q * -axles[axles.length - 1].steer * gear.astern, h.steady]; }
    this.held = !on ? 0 : Math.abs(rate) > 0.7 ? this.held : this.held + dt;
    if (!on || !this.sure) { if (!on) this.laid = false; return; }
    // where it balances: its weight right over the edge of the tyres it is on
    const foot = [0, 1, 2].map((k) => axles.reduce((q, _, i) => q + r.stand(i * 2 + low)[k], 0) / axles.length), across = [b.Y[0], b.Y[1]], flat = Math.hypot(across[0], across[1]) || 1;
    const aside = (s * (-foot[0] * across[0] - foot[1] * across[1])) / flat, off = -Math.atan2(aside, -foot[2]);
    const v = Math.max(CRAWL, out.along), turn = stick > 0 ? stick * ROUND_OUT : laid ? stick * ROUND_LAID : stick * ROUND_IN, want = ctl.throttle ? -Math.atan(turn / 9.81) : -LET;
    const pull = clamp(-9.81 * Math.tan(clamp(off, -1, 1)) - (laid ? PULL_LAID : PULL) * (off - want) - (laid ? STILL_LAID : STILL) * rate, -HARD, HARD);
    // how far the wheels go round for that. Leaning over, every bit of lock turns it more
    const rear = -axles[axles.length - 1].steer * gear.astern, lock = h.steerMax, q = h.steady * this.sure;
    const hand = clamp(Math.atan((pull * h.wheelbase * Math.max(0.3, b.Z[2])) / (v * v * (1 + rear))), -lock, lock);
    // and how far askew the tyres have to run to pull that hard
    const askew = clamp(pull / (9.81 * h.gripFront), -1.5, 1.5 * (this.held > HELD ? 1 : clamp((lean - MOST_UP) / 0.1, 0, 1))) * h.peakSlip * Math.max(0.3, b.Z[2]) * clamp((out.along - QUICK[0]) / (QUICK[1] - QUICK[0]), 0, 1);
    out.hands = [clamp(hand + askew * BITE, -lock, lock) * s, clamp(askew * BITE_REAR - hand * rear, -lock * rear, lock * rear) * s, q];
    // no faster than it can be steered: the tighter the turn, the slower, with a dab of brake if easing the power is not enough
    const fast = out.along - (laid ? LAID * Math.sqrt(h.wheelbase / (Math.tan(lock) * (1 + rear)) / ROOM) : lerp(FAST, SPIN, Math.min(1, Math.abs(stick))));
    out.throttle = 1 - q * clamp(fast / EASE, 0, 1);
    out.dab = q * clamp((fast - EASE) / 4, 0, 1) * DAB;
  }
  /** how firmly the driver has it in hand up on two side wheels, 0 to 1, for how long it has been balanced there, s, and whether it is laid right over */
  private sure = 0;
  private held = 0;
  private laid = false;

  /** the one push that is not a real one: turning it over in the air off a steep ramp. Throttle takes the nose up and over, brake brings it back down */
  act(r: Rig, dt: number) {
    const c = r.car, b = r.body, { F, Y } = b, way = c.controls.throttle - c.controls.brake;
    if (this.slip <= 0 || this.flipT < 0 || !way || c.wrecked) return;
    this.flipT += dt;
    const twist = clamp((way * (FLIP_RATE + 0.8 * this.flipT) + dot3(b.w, Y)) * 14, -26, 26) * c.mass * dt, roll = clamp(-Y[2] * 5 - dot3(b.w, F) * 3, -7, 7) * c.mass * dt;
    b.twist([F[0] * roll - Y[0] * twist, F[1] * roll - Y[1] * twist, F[2] * roll - Y[2] * twist]);
  }
}
