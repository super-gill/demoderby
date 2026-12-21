import { clamp } from './vec';
import { Deform } from './deform';

export type Zone = 'front' | 'rear' | 'left' | 'right';
export const ZONES: Zone[] = ['front', 'rear', 'left', 'right'];

/** Customisation that feeds the damage model. Modelled on real derby car prep. */
export interface Loadout {
  bullBar: boolean; // protects front + radiator, adds weight
  radiator: 'stock' | 'heavy' | 'relocated'; // relocated = moved to the back seat, like real derby cars
  cage: 'none' | 'half' | 'full';
  tyres: 'street' | 'dirt' | 'reinforced';
  engineTune: 'stock' | 'hot';
  fuelCell: boolean; // relocated, protected tank
}
export const DEFAULT_LOADOUT: Loadout = {
  bullBar: false, radiator: 'stock', cage: 'none', tyres: 'street', engineTune: 'stock', fuelCell: false,
};
export const loadoutMass = (l: Loadout) =>
  (l.bullBar ? 70 : 0) + (l.radiator === 'heavy' ? 15 : 0) + (l.cage === 'half' ? 55 : l.cage === 'full' ? 110 : 0) + (l.fuelCell ? 20 : 0);

/** Health values are 0..1 (1 = perfect). Zone crush is 0..100 (100 = fully crushed). */
export class Damage {
  crush: Record<Zone, number> = { front: 0, rear: 0, left: 0, right: 0 };
  engine = 1;
  radiator = 1;
  coolant = 1;
  steering = 1;
  fuelTank = 1;
  chassis = 1;
  wheels = [1, 1, 1, 1]; // FL FR RL RR
  wheelOff = [false, false, false, false];
  /** toe angle per wheel from bent suspension, rad */
  toe = [0, 0, 0, 0];
  deform: Deform;
  temp = 70; // engine temperature, C
  fire = 0; // seconds of fire left
  steerPull = 0; // -1..1, which way a bent rack pulls
  sputter = 0; // seconds of misfire left

  constructor(public loadout: Loadout = DEFAULT_LOADOUT, public armor = 1, length = 4.6, width = 1.9) {
    this.deform = new Deform(length / 2, width / 2);
  }

  get wrecked() { return this.engine <= 0 || this.chassis <= 0; }

  /** Overall condition 0..1 for HUD bars. */
  get condition() { return clamp(Math.min(this.engine, this.chassis), 0, 1); }

  wheelGrip(i: number) {
    if (this.wheelOff[i]) return 0.25;
    return 0.55 + 0.45 * this.wheels[i];
  }

  /** Engine power multiplier from health and heat. */
  powerFactor() {
    let p = 0.25 + 0.75 * clamp(this.engine, 0, 1);
    if (this.temp > 125) p *= 0.6;
    if (this.sputter > 0) p *= 0.15;
    return p;
  }

  steerLockFactor() { return 0.4 + 0.6 * this.steering; }

  coolingCapacity() {
    const base = this.loadout.radiator === 'heavy' ? 1.4 : this.loadout.radiator === 'relocated' ? 1.1 : 1.2;
    return base * (0.18 + 0.82 * Math.pow(clamp(this.radiator, 0, 1), 0.7) * this.coolant);
  }

  /** Continuous system simulation: heat, coolant loss, fire, misfires. Returns events. */
  update(dt: number, throttle: number, speed: number, rnd: () => number): string[] {
    const ev: string[] = [];
    const heatGen = this.loadout.engineTune === 'hot' ? 1.35 : 1;
    const heat = 3 + 19 * throttle * heatGen + (1 - this.engine) * 5 + (this.fire > 0 ? 25 : 0);
    const cool = this.coolingCapacity() * (0.3 + 0.012 * speed) * (this.temp - 40);
    this.temp = clamp(this.temp + (heat - cool) * dt, 20, 200);
    if (this.radiator < 0.75) this.coolant = Math.max(0, this.coolant - (0.75 - this.radiator) * 0.015 * dt);
    if (this.temp > 115) this.engine -= Math.min(this.temp - 115, 40) * 0.0004 * dt;
    if (this.fire > 0) {
      this.fire -= dt;
      this.chassis -= 0.01 * dt;
      this.engine -= 0.006 * dt;
      if (this.fire <= 0) ev.push('fireout');
    }
    if (this.sputter > 0) this.sputter -= dt;
    else if (this.engine < 0.4 && throttle > 0.3 && rnd() < (0.4 - this.engine) * 1.2 * dt) {
      this.sputter = 0.15 + rnd() * 0.4;
      ev.push('misfire');
    }
    return ev;
  }

  /** Component positions in car-local coords, for "has the crush reached it yet" checks. */
  components() {
    const { hl } = this.deform;
    const L = this.loadout;
    return {
      radiator: L.radiator === 'relocated' ? { x: -hl * 0.25, y: 0 } : { x: hl - 0.3, y: 0 },
      engine: { x: hl - 1.05, y: 0 },
      steering: { x: hl - 0.85, y: 0 },
      fuel: L.fuelCell ? { x: -hl * 0.35, y: 0 } : { x: -hl + 0.5, y: 0 },
    };
  }

  /**
   * Apply one impact at local point (lx, ly) metres, pushing the body along local direction (dx, dy).
   * The dent forms exactly where the hit lands; components are damaged by how close the
   * deformed metal gets to them, so crumple zones soak up the first hits.
   */
  applyImpact(impactSpeed: number, massFactor: number, lx: number, ly: number, dx: number, dy: number, wheelPos: { x: number; y: number }[], rnd: () => number) {
    const ev: string[] = [];
    const over = impactSpeed - 1.8;
    if (over <= 0) return { dmg: 0, zone: 'front' as Zone, ev };
    const df = this.deform;
    const zone: Zone = Math.abs(lx) / df.hl >= Math.abs(ly) / df.hw ? (lx > 0 ? 'front' : 'rear') : ly > 0 ? 'right' : 'left';
    const L = this.loadout;
    let d = (0.85 * Math.pow(over, 1.3) * clamp(massFactor, 0.55, 1.7)) / this.armor;
    if (zone === 'front' && L.bullBar) d *= 0.6;
    const amount = d * 0.03;
    const added = df.dent({ x: lx, y: ly }, { x: dx, y: dy }, amount, 0.55 + Math.min(0.9, d * 0.025));
    const cage = L.cage === 'full' ? 0.6 : L.cage === 'half' ? 0.8 : 1;
    this.chassis -= (d / 100) * 0.3 * cage;

    // a component takes damage from new intrusion weighted by how close the bent metal now is to it
    const reach = (c: { x: number; y: number }, r = 0.75) => {
      let s = 0;
      for (let i = 0; i < added.length; i++) {
        if (!added[i]) continue;
        const v = df.cur[i];
        const dist = Math.hypot(v.x - c.x, v.y - c.y);
        s += added[i] * Math.exp(-(dist * dist) / (r * r));
      }
      return s;
    };
    const comp = this.components();
    const radShield = L.bullBar && L.radiator !== 'relocated' ? 0.5 : 1;
    // one hit can hurt a part badly but not delete it outright
    this.radiator -= Math.min(0.55, reach(comp.radiator) * 0.25 * radShield);
    this.engine -= Math.min(0.3, reach(comp.engine, 0.7) * 0.2);
    this.steering -= reach(comp.steering, 0.8) * 0.17;
    this.fuelTank -= reach(comp.fuel, 0.7) * (L.fuelCell ? 0.12 : 0.3);
    // side hits behind the front wheels fold the doors into the driver: extra chassis damage
    if (zone === 'left' || zone === 'right') this.chassis -= (d / 100) * 0.08 * cage;

    const dur = L.tyres === 'reinforced' ? 1.6 : L.tyres === 'dirt' ? 0.9 : 1;
    for (let i = 0; i < 4; i++) {
      if (this.wheelOff[i]) continue;
      const hit = reach(wheelPos[i], 0.7);
      if (hit <= 0.001) continue;
      this.wheels[i] -= (hit * 0.28) / dur;
      // bent suspension: wheel toes in the direction it was shoved
      this.toe[i] = clamp(this.toe[i] + dy * hit * 0.06 * (i < 2 ? 1 : 0.6), -0.12, 0.12);
      if (i < 2) this.steering -= hit * 0.06;
      if (this.wheels[i] <= 0) { this.wheels[i] = 0; this.wheelOff[i] = true; ev.push('wheeloff:' + i); }
    }
    if (this.steering < 0.85 && this.steerPull === 0) this.steerPull = ly >= 0 ? -1 : 1;
    if (this.fuelTank < 0.4 && this.fire <= 0 && d > 6 && reach(comp.fuel) > 0.1) {
      if (rnd() < (1 - this.fuelTank) * 0.45 * (L.fuelCell ? 0.2 : 1)) { this.fire = 7 + rnd() * 6; ev.push('fire'); }
    }
    this.radiator = Math.max(0, this.radiator);
    this.steering = Math.max(0, this.steering);
    this.fuelTank = Math.max(0, this.fuelTank);
    this.updateCrush();
    return { dmg: d, zone, ev };
  }

  updateCrush() {
    const { hl, hw } = this.deform;
    this.crush.front = this.deform.crushWhere((p) => p.x > hl * 0.6) * 100;
    this.crush.rear = this.deform.crushWhere((p) => p.x < -hl * 0.6) * 100;
    this.crush.left = this.deform.crushWhere((p) => p.y < -hw * 0.8 && Math.abs(p.x) < hl * 0.7) * 100;
    this.crush.right = this.deform.crushWhere((p) => p.y > hw * 0.8 && Math.abs(p.x) < hl * 0.7) * 100;
  }
}
