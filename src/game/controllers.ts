import { Car } from '../sim/car';
import { ControlInput, NO_INPUT } from '../sim/types';
import { World } from '../sim/world';
import { clamp, wrapAngle, Rng } from '../sim/vec';

export interface Controller {
  carId: number;
  update(world: World, dt: number): ControlInput;
}

export class Keyboard {
  down = new Set<string>();
  pressed = new Set<string>();
  constructor() {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }
  has(...codes: string[]) { return codes.some((c) => this.down.has(c)); }
  /** consume a single press */
  hit(code: string) { const h = this.pressed.has(code); this.pressed.delete(code); return h; }
  endFrame() { this.pressed.clear(); }
}

export class PlayerController implements Controller {
  private steer = 0;
  constructor(public carId: number, private kb: Keyboard) {}
  update(_w: World, dt: number): ControlInput {
    const k = this.kb;
    const left = k.has('ArrowLeft', 'KeyA'), right = k.has('ArrowRight', 'KeyD');
    // keyboard steering ramps in rather than snapping, which is what makes a keyboard feel analogue
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 7 : Math.sign(target) !== Math.sign(this.steer) && this.steer !== 0 ? 9 : 4.5;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    return {
      throttle: k.has('ArrowUp', 'KeyW') ? 1 : 0,
      brake: k.has('ArrowDown', 'KeyS') ? 1 : 0,
      steer: this.steer,
      handbrake: k.has('Space'),
    };
  }
}

/** Derby AI: picks a victim, leads its aim, rams. Backs in with the rear once its own front is smashed (a real derby tactic). */
export class AIController implements Controller {
  targetId = -1;
  private retarget = 0;
  private stuck = 0;
  private unstick = 0;
  private unstickSteer = 0;
  private rng: Rng;
  passive = false;
  /** follow the track instead of hunting cars */
  race = false;
  constructor(public carId: number, seed: number, public aggression = 0.8) {
    this.rng = new Rng(seed);
  }

  update(w: World, dt: number): ControlInput {
    const me = w.car(this.carId);
    if (!me || me.wrecked || this.passive) return NO_INPUT;
    if (this.race && w.arena.centerline) return this.raceLine(w, me, dt);
    this.retarget -= dt;
    let target = this.targetId >= 0 ? w.car(this.targetId) : undefined;
    if (!target || target.wrecked || this.retarget <= 0) {
      target = this.pickTarget(w, me);
      this.targetId = target ? target.id : -1;
      this.retarget = 3 + this.rng.next() * 4;
    }
    if (!target) return NO_INPUT;

    const speed = me.speed;
    const f = me.forward;
    const vF = me.vel.x * f.x + me.vel.y * f.y;
    const d = me.damage;
    const reverseRam = d.crush.front > 60 || (d.loadout.radiator !== 'relocated' && d.radiator < 0.35) || d.temp > 118;

    // unstick manoeuvre
    if (this.unstick > 0) {
      this.unstick -= dt;
      return reverseRam
        ? { throttle: 1, brake: 0, steer: this.unstickSteer, handbrake: false }
        : { throttle: 0, brake: 1, steer: this.unstickSteer, handbrake: false };
    }
    const tryingToMove = Math.abs(vF) < 1.0;
    this.stuck = tryingToMove ? this.stuck + dt : 0;
    if (this.stuck > 1.3) {
      this.stuck = 0;
      this.unstick = 0.8 + this.rng.next() * 0.6;
      this.unstickSteer = this.rng.next() < 0.5 ? -1 : 1;
    }

    const dist = Math.hypot(target.pos.x - me.pos.x, target.pos.y - me.pos.y);
    const lead = clamp(dist / Math.max(speed + 6, 8), 0, 1.4);
    const tx = target.pos.x + target.vel.x * lead, ty = target.pos.y + target.vel.y * lead;
    const want = Math.atan2(ty - me.pos.y, tx - me.pos.x);
    const wobble = (this.rng.next() - 0.5) * 0.3 * (1 - this.aggression);

    if (reverseRam) {
      const diff = wrapAngle(want + Math.PI - me.angle);
      // in reverse, steering is mirrored
      let steer = clamp(-diff * 2.2 + wobble, -1, 1);
      if (!w.arena.inside({ x: me.pos.x - f.x * 7, y: me.pos.y - f.y * 7 }, 2)) steer = clamp(steer * 0.3 + (this.rng.next() < 0.5 ? 0.6 : -0.6), -1, 1);
      return { throttle: 0, brake: Math.abs(diff) > 2.4 ? 0.5 : 1, steer, handbrake: false };
    }

    const diff = wrapAngle(want - me.angle);
    let steer = clamp(diff * 2.0 + wobble, -1, 1);
    let throttle = this.aggression * (d.temp > 112 ? 0.65 : 1);
    let brake = 0;
    let handbrake = false;
    if (Math.abs(diff) > 1.3 && speed > 12) { throttle = 0.3; handbrake = Math.abs(diff) > 1.8 && this.rng.next() < 0.5; }
    // target behind us and close: back up and swing round
    if (Math.abs(diff) > 2.3 && dist < 10 && speed < 6) { throttle = 0; brake = 1; steer = -Math.sign(diff); }
    // avoid driving nose first into the fence at speed
    const ahead = { x: me.pos.x + me.vel.x * 0.9, y: me.pos.y + me.vel.y * 0.9 };
    if (speed > 10 && !w.arena.inside(ahead, 1.5) && dist > 12) { brake = 0.6; throttle = 0; }
    return { throttle, brake, steer, handbrake };
  }

  private raceLine(w: World, me: Car, dt: number): ControlInput {
    const line = w.arena.centerline!;
    const n = line.length;
    const speed = me.speed;
    const f = me.forward;
    const vF = me.vel.x * f.x + me.vel.y * f.y;
    if (this.unstick > 0) { this.unstick -= dt; return { throttle: 0, brake: 1, steer: this.unstickSteer, handbrake: false }; }
    this.stuck = Math.abs(vF) < 1 ? this.stuck + dt : 0;
    if (this.stuck > 1.5) { this.stuck = 0; this.unstick = 1.0; this.unstickSteer = this.rng.next() < 0.5 ? -1 : 1; }
    const ahead = line[(me.trackIdx + 4 + Math.floor(speed * 0.55)) % n];
    const want = Math.atan2(ahead.y - me.pos.y, ahead.x - me.pos.x);
    const diff = wrapAngle(want - me.angle);
    // look further ahead to judge the corner coming up
    const far = line[(me.trackIdx + 10 + Math.floor(speed * 1.1)) % n];
    const bend = Math.abs(wrapAngle(Math.atan2(far.y - ahead.y, far.x - ahead.x) - me.angle));
    const target = Math.max(9, 27 - bend * 16 * (1.2 - this.aggression * 0.4));
    let throttle = speed < target ? 1 : 0.2, brake = speed > target + 4 ? 0.8 : 0;
    if (Math.abs(diff) > 1.2) { throttle = 0.4; brake = 0; }
    return { throttle, brake, steer: clamp(diff * 2.2, -1, 1), handbrake: false };
  }

  private pickTarget(w: World, me: Car) {
    let best: Car | undefined, bestScore = Infinity;
    for (const c of w.cars) {
      if (c === me || c.wrecked) continue;
      const d = Math.hypot(c.pos.x - me.pos.x, c.pos.y - me.pos.y);
      let s = d * (0.7 + this.rng.next() * 0.6);
      if (c.isPlayer) s *= 0.8; // the crowd came to see you get hit
      s *= 0.6 + 0.4 * c.damage.condition; // smell blood
      if (s < bestScore) { bestScore = s; best = c; }
    }
    return best;
  }
}
