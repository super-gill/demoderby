import { V3, cross3, dot3, unit3 } from './body';
import type { Trailer } from './model';
import type { Land } from './land';
import type { Rig } from './rig';
import { clamp } from './vec';

/** s over which a jerk is felt: less than this and the metal just rings */
const FELT = 0.04;
/** share of a gap in the coupling closed in one substep, and the quickest that is done, m/s */
const CLOSE = 0.12, SNAP = 1.5;
/** share of what it holds that a coupling takes for ever, and how quickly anything over that wears it out, per second at its full strength */
const EASY = 0.45, WEARS = 2.2;
/** a worn one still holds this share of what a new one does */
const WORN = 0.35;
/** how hard the coupling pushes back once it is over as far as it goes, N m, as a share of what tears it off at one metre */
const LEVER = 0.5;

/**
 * A ball coupling between two vehicles: the ball on the tail of `front`, the cup on the drawbar of `back`. It holds the two
 * points together and leaves both free to turn, up to where the drawbar meets the bumper. It is worked out along with
 * everything else that is touching (`settle`), so what one of them hits, the other one feels. What the trailer is like is in
 * its data (`Trailer`). A trailer can itself have something hitched behind it.
 */
export class Hitch {
  /** 1 as new, 0 hanging by a thread */
  health = 1;
  /** N, as felt by the metal */
  strain = 0;
  /** how far it is swung round, rad: 0 straight behind, more than 0 with the trailer's tail out to the left */
  angle = 0;
  /** how hard the trailer is shoving the vehicle in front, N, less than 0 while it is being pulled */
  shove = 0;
  broken = false;
  private push: V3 = [0, 0, 0];
  private twist = 0;
  private bind = 0;
  private stops: { n: V3; over: number; lean: boolean }[] = [];
  private readonly t: Trailer;

  constructor(public front: Rig, public back: Rig) {
    this.t = back.car.model.trailer!;
    front.tow = this;
    back.tug = this;
    this.follow(null);
  }

  /** the ball, from the middle of the vehicle in front, and the cup, from the middle of the trailer. World space */
  private ball(): V3 { const { car, body } = this.front, h = car.model.hitch; return body.out(h ? h.x : -car.model.length / 2 - 0.12, 0, (h ? h.z : this.t.high) - car.handling.cgHeight); }
  private cup(): V3 { const { car, body } = this.back; return body.out(car.model.length / 2 + this.t.bar, 0, this.t.high - car.handling.cgHeight); }

  /** how far apart ball and cup have been pulled, m: next to nothing, if it is doing its job */
  get gap() { const a = this.front.body.p, b = this.back.body.p, p = this.ball(), q = this.cup(); return Math.hypot(a[0] + p[0] - b[0] - q[0], a[1] + p[1] - b[1] - q[1], a[2] + p[2] - b[2] - q[2]); }

  /** put the trailer straight behind, standing on the ground there if there is any yet */
  follow(land: Land | null) {
    const a = this.front.car, b = this.back.car, back = -(a.model.hitch?.x ?? -a.model.length / 2 - 0.12) + b.model.length / 2 + this.t.bar;
    b.pos = a.toWorld(-back, 0); b.angle = a.angle; b.vel = { ...a.vel }; b.angVel = 0;
    this.push = [0, 0, 0]; this.strain = this.shove = this.angle = 0;
    if (land) this.back.set(land);
  }

  /** overrun brakes: the trailer leaning on the coupling is what puts them on */
  brake() {
    const c = this.back.car, on = clamp((this.shove / (c.mass * 9.81)) * this.t.overrun, 0, 1);
    c.controls = { throttle: 0, brake: on, steer: 0, handbrake: false };
  }

  /** before a round of pushing things apart: how far it is swung, and what it is up against */
  begin() {
    const A = this.front.body, B = this.back.body;
    this.push = [0, 0, 0]; this.twist = this.bind = 0; this.stops = [];
    this.angle = Math.atan2(dot3(B.F, A.Y), dot3(B.F, A.F));
    // drawbar against bumper
    const past = Math.abs(this.angle) - this.t.swing;
    if (past > 0) { const s = Math.sign(this.angle); this.stops.push({ n: [-A.Z[0] * s, -A.Z[1] * s, -A.Z[2] * s], over: past, lean: false }); }
    // tipped over further than the ball can turn in its cup
    const lean = Math.acos(clamp(dot3(A.Z, B.Z), -1, 1)) - this.t.tilt;
    if (lean > 0) { const n = cross3(B.Z, A.Z); if (Math.hypot(...n) > 0.05) this.stops.push({ n: unit3(n), over: lean, lean: true }); }
  }

  /** one pass: whatever it takes to keep ball and cup moving as one */
  solve(dt: number) {
    const A = this.front.body, B = this.back.body, ra = this.ball(), rb = this.cup();
    // three pushes at once, square to each other
    const K = [0, 1, 2].map((k) => { const n: V3 = [0, 0, 0]; n[k] = 1; const p = A.moves(ra, n), q = B.moves(rb, n); return [p[0] + q[0], p[1] + q[1], p[2] + q[2]] as V3; });
    const v = A.at(ra), u = B.at(rb), want = [0, 1, 2].map((k) => clamp(((B.p[k] + rb[k] - A.p[k] - ra[k]) * CLOSE) / dt, -SNAP, SNAP) - (v[k] - u[k])) as V3;
    // (the same both ways round, so rows will do for columns)
    const c0 = cross3(K[1], K[2]), det = dot3(K[0], c0), j: V3 = [dot3(want, c0) / det, dot3(K[0], cross3(want, K[2])) / det, dot3(K[0], cross3(K[1], want)) / det];
    A.push(j, ra); B.push([-j[0], -j[1], -j[2]], rb);
    for (let k = 0; k < 3; k++) this.push[k] += j[k];
    const turn = (n: V3, q: number) => { B.twist([n[0] * q, n[1] * q, n[2] * q]); A.twist([-n[0] * q, -n[1] * q, -n[2] * q]); };
    const rate = (n: V3) => dot3(B.w, n) - dot3(A.w, n), gives = (n: V3) => A.turns(n) + B.turns(n);
    for (const s of this.stops) {
      const most = this.holds * LEVER * dt * (s.lean ? 0.12 : 1), was = this.bind;
      this.bind = clamp(was + (Math.min(1, (s.over * CLOSE) / dt) - rate(s.n)) / gives(s.n), 0, most);
      turn(s.n, this.bind - was);
    }
    // and the friction pads on the ball, which are what calms a sway
    const was = this.twist, pads = this.t.rub * dt;
    this.twist = clamp(was - rate(A.Z) / gives(A.Z), -pads, pads);
    turn(A.Z, this.twist - was);
  }

  /** N it stands up to as it is now */
  get holds() { return this.t.holds * (WORN + (1 - WORN) * this.health); }

  /** after it: what that did to the coupling */
  after(dt: number) {
    const N = Math.hypot(...this.push) / dt + this.bind / dt, F = this.back.body.F, k = Math.min(1, dt / FELT);
    this.strain += (N - this.strain) * k;
    this.shove += (dot3(this.push, F) / dt - this.shove) * k;
    const share = this.strain / this.holds;
    if (share > EASY) this.health = Math.max(0, this.health - (share - EASY) * WEARS * dt);
    if (share > 1) this.broken = true;
  }

  /** let go */
  part() { this.front.tow = null; this.back.tug = null; this.back.car.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }; }
}
