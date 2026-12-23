import type { Car } from './car';
import { poseOf, setUpright } from './pose';
import type { World } from './world';

/** The rules of an event that has its own: when it is over, and what the scoreboard says. The world steps it; the HUD reads `board`. */
export interface EventRules {
  done: boolean;
  step(dt: number): void;
  /** big line, small line, and rows underneath */
  board(): { title: string; right: string; rows: string[] };
}

export type JumpResult = { clear: boolean; dist: number; launch: number; why: string };

/** One go at the big jump: over the cars, onto the landing ramp, and still on its wheels at the end. */
export class JumpTry implements EventRules {
  done = false;
  result: JumpResult | null = null;
  private x0 = 0;
  private launch = 0;
  private dist = 0;
  private flying = false;
  private landed = -1;
  private still = 0;

  /** `lip` and `safe` are where the ramp ends and where the landing starts, `zone` how much of it counts */
  constructor(private w: World, private car: Car, readonly cars: number, private lip: number, private safe: number, private zone: number) {}

  private end(clear: boolean, why: string) {
    this.done = true;
    this.result = { clear, dist: this.dist, launch: this.launch, why };
  }

  step(dt: number) {
    const c = this.car, x = c.pos.x, at = poseOf(c);
    if (this.done) return;
    if (c.wrecked) return this.end(false, 'BROKE THE TRUCK');
    if (this.landed >= 0) {
      this.landed += dt;
      if (at.settled || at.overFor > 1.5) return this.end(false, 'OVER IT WENT');
      if (this.landed > 1.4 && !at.tipped && c.air === 0) this.end(true, `${this.cars} CARS CLEARED`);
      return;
    }
    if (this.flying) {
      this.dist = Math.max(this.dist, x - this.x0);
      if (c.air > 0) return;
      this.flying = false;
      // the back wheels skipping off the lip after the front ones is not a landing
      if (x < this.lip + 4) { this.dist = 0; return; }
      if (x > this.safe + this.zone) this.end(false, 'WENT TOO FAR');
      else if (x > this.safe) this.landed = 0;
      else this.end(false, 'CAME UP SHORT');
      return;
    }
    if (x > this.lip - 1.5 && c.air > 0) { this.flying = true; this.x0 = x; this.launch = c.speed; return; }
    if (x > this.lip + 4) return this.end(false, 'NEVER GOT OFF THE GROUND');
    if (at.settled) return this.end(false, 'OVER IT WENT');
    this.still = x > this.lip - 12 && c.speed < 0.5 ? this.still + dt : 0;
    if (this.still > 3) this.end(false, 'BALKED AT IT');
  }

  board() {
    return {
      title: `${this.cars} CARS`, right: this.dist ? `${this.dist.toFixed(0)} m` : '',
      rows: [this.launch ? `Took off at ${Math.round(this.launch * 3.6)} km/h` : 'Pick your speed, land on the far ramp'],
    };
  }
}

/** seconds a rival lies there before its crew gets it back on its wheels */
const RIGHTING = 1.2;

/** Two trucks, mirrored lanes: out, round the tyres at the end, and back over the line. */
export class Sprint implements EventRules {
  done = false;
  winner: Car | null = null;
  times = new Map<number, number>();
  /** who has been round the far end */
  turned = new Set<number>();
  private lying = new Map<number, number>();
  private after = 0;

  constructor(private w: World, readonly turnX: number, readonly turnY: number, readonly finishX: number) {}

  step(dt: number) {
    for (const c of this.w.cars) {
      if (!c.truck || this.times.has(c.id)) continue;
      if (!this.turned.has(c.id) && c.pos.x > this.turnX && Math.abs(c.pos.y) > this.turnY) this.turned.add(c.id);
      if (this.turned.has(c.id) && c.pos.x < this.finishX && Math.abs(c.pos.y) > this.turnY - 4) {
        this.times.set(c.id, this.w.time);
        this.winner ??= c;
        this.w.events.push({ t: 'finish', car: c.id, pos: this.times.size, time: this.w.time });
      }
      if (c.isPlayer) continue;
      const t = poseOf(c).settled ? (this.lying.get(c.id) ?? 0) + dt : 0;
      this.lying.set(c.id, t);
      if (t > RIGHTING) setUpright(c, this.w.arena, this.w.cars);
    }
    const running = this.w.cars.filter((c) => c.truck && !c.wrecked && !this.times.has(c.id));
    if (this.winner) this.after += dt;
    this.done = !running.length || this.after > 6 || this.w.time > 120;
  }

  board() {
    const f = (c: Car) => (this.times.has(c.id) ? this.times.get(c.id)!.toFixed(2) + 's' : c.wrecked ? 'out' : this.turned.has(c.id) ? 'coming back' : 'going out');
    return { title: this.w.time.toFixed(1), right: 'SPRINT', rows: this.w.cars.filter((c) => c.truck).map((c) => `${c.name}: ${f(c)}`) };
  }
}
