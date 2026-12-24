import { clamp } from './vec';
import { Deform } from './deform';
import { Structure } from './build';
import { type CarModel, type Layout, wheelCount } from './model';
import type { Squash } from './squash';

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
  plating?: 'none' | 'doors' | 'full'; // steel welded to the outside: over the doors, or all the way round
  stripped?: boolean; // interior out: lighter, but less in the doors
  /** better parts, bought in the career: 0 is what it came with, 3 the best there is. What each does to the driving is in game/career/parts.ts */
  fitted?: Partial<Record<PartSlot, number>>;
}
export type PartSlot = 'power' | 'grip' | 'springs' | 'brakes' | 'strength' | 'cooling' | 'skids';
export const DEFAULT_LOADOUT: Loadout = {
  bullBar: false, radiator: 'stock', cage: 'none', tyres: 'street', engineTune: 'stock', fuelCell: false, plating: 'none',
};
export const loadoutMass = (l: Loadout) =>
  (l.bullBar ? 70 : 0) + (l.radiator === 'heavy' ? 15 : 0) + (l.cage === 'half' ? 55 : l.cage === 'full' ? 110 : 0) + (l.fuelCell ? 20 : 0) + (l.plating === 'doors' ? 50 : l.plating === 'full' ? 160 : 0) - (l.stripped ? 60 : 0);

/** Bolt-on panels that can be knocked off. A roof only comes off where it is a cover over tubes; on a car it is part of the shell. The structure (frame, cage, engine, wheel mounts) stays. */
export type PanelId = 'bonnet' | 'boot' | 'wingL' | 'wingR' | 'doorL' | 'doorR' | 'bumperF' | 'bumperR' | 'roof';
export const PANELS: PanelId[] = ['bonnet', 'boot', 'wingL', 'wingR', 'doorL', 'doorR', 'bumperF', 'bumperR', 'roof'];
export const PANEL_NAMES: Record<PanelId, string> = {
  bonnet: 'BONNET', boot: 'BOOT LID', wingL: 'LEFT WING', wingR: 'RIGHT WING', doorL: 'LEFT DOOR', doorR: 'RIGHT DOOR', bumperF: 'FRONT BUMPER', bumperR: 'REAR BUMPER', roof: 'ROOF',
};
/** the same bolts on a tank hold these */
const TANK_NAMES: Partial<Record<PanelId, string>> = { bonnet: 'SPARE TRACK LINKS', boot: 'ENGINE COVER', wingL: 'LEFT MUDGUARD', wingR: 'RIGHT MUDGUARD', doorL: 'LEFT SKIRTS', doorR: 'RIGHT SKIRTS', bumperF: 'NOSE PLATE', bumperR: 'STOWAGE BOX' };
const RACING_NAMES: Partial<Record<PanelId, string>> = { ...TANK_NAMES, bonnet: 'NOSE PANEL', boot: 'AIR SCOOP', doorL: 'LEFT SIDE PANEL', doorR: 'RIGHT SIDE PANEL', bumperF: 'NUDGE BAR', bumperR: 'BACK BAR' };
/** and on a caravan they hold the walls up */
export const CARAVAN_NAMES: Record<PanelId, string> = { bonnet: 'FRONT WALL', boot: 'BACK WALL', wingL: 'LEFT FRONT WALL', wingR: 'RIGHT FRONT WALL', doorL: 'LEFT BACK WALL', doorR: 'RIGHT BACK WALL', bumperF: 'GAS BOTTLES', bumperR: 'BACK BUMPER', roof: 'ROOF' };
/** the panels that hold up the roof of a hollow box */
export const WALLS: PanelId[] = ['bonnet', 'boot', 'wingL', 'wingR', 'doorL', 'doorR'];
/** J of work that tears each panel off a hollow box, before how it is fixed */
const TEAR: Record<PanelId, number> = { bonnet: 4000, boot: 4000, wingL: 3500, wingR: 3500, doorL: 3500, doorR: 3500, bumperF: 3500, bumperR: 3500, roof: 4500 };
export const panelName = (p: PanelId, m: CarModel) => (m.trailer ? CARAVAN_NAMES[p] : (m.cls === 'tank' && (m.open ? RACING_NAMES : TANK_NAMES)[p]) || (p === 'boot' && m.bus ? 'ENGINE COVER' : p === 'boot' && m.cls === 'trophy' ? 'REAR BODYWORK' : PANEL_NAMES[p]));
/** how much crush a panel takes before its hinges or bolts let go (bigger = tougher) */
const PANEL_TOUGH: Record<PanelId, number> = { bonnet: 3.2, boot: 2.8, wingL: 2.0, wingR: 2.0, doorL: 3.0, doorR: 3.0, bumperF: 2.3, bumperR: 2.3, roof: 3 };

/** Health values are 0..1 (1 = perfect). Zone crush is 0..100 (100 = fully crushed). */
export class Damage {
  crush: Record<Zone, number> = { front: 0, rear: 0, left: 0, right: 0 };
  engine = 1;
  radiator = 1;
  coolant = 1;
  steering = 1;
  fuelTank = 1;
  chassis = 1;
  /** left then right on each axle, front to back */
  wheels: number[];
  wheelOff: boolean[];
  /** toe angle per wheel from bent suspension, rad */
  toe: number[];
  deform: Deform;
  /** flattening from being driven over; only exists once that has happened */
  squash?: Squash;
  temp = 70; // engine temperature, C
  fire = 0; // seconds of fire left
  steerPull = 0; // -1..1, which way a bent rack pulls
  sputter = 0; // seconds of misfire left
  /** 0..1 per panel; at 0 it falls off */
  panel: Record<PanelId, number> = { bonnet: 1, boot: 1, wingL: 1, wingR: 1, doorL: 1, doorR: 1, bumperF: 1, bumperR: 1, roof: 1 };
  /** how far each wheel's mount has been shoved by crushed structure, car-local m */
  wheelShift: { x: number; y: number }[];

  static forModel(loadout: Loadout, m: CarModel) {
    return new Damage(loadout, m);
  }

  readonly cab: { front: number; rear: number; door: number };
  readonly bus: boolean;
  readonly layout: Layout;
  constructor(public loadout: Loadout, readonly model: CarModel) {
    const m = model, n = wheelCount(m);
    this.wheels = new Array(n).fill(1); this.wheelOff = new Array(n).fill(false); this.toe = new Array(n).fill(0);
    this.wheelShift = Array.from({ length: n }, () => ({ x: 0, y: 0 }));
    for (const p of m.without ?? []) this.panel[p] = 0;
    // doors run from the windscreen back; a panel van only has doors on the cab
    this.cab = { front: m.cabinFront, rear: m.cabinRear, door: m.cabinRear + (m.cabinFront - m.cabinRear) * m.doorFrom };
    this.bus = !!m.bus;
    this.layout = m.layout ?? 'nose';
    this.deform = new Deform(m.length / 2, m.width / 2, m.bus ? 72 : 40);
    // the cabin cell stops side intrusion; whatever has been welded in brings that wall closer to the skin
    const side = new Structure(m, DEFAULT_LOADOUT).part.middle / this.structure.part.middle;
    const df = this.deform;
    for (let i = 0; i < df.base.length; i++) if (Math.abs(df.base[i].x) / df.hl <= 0.6) df.limit[i] *= side;
  }

  /** what gets through to it of a hard landing: skid plates take the worst of it */
  get under() { return 1 - 0.1 * (this.loadout.fitted?.skids ?? 0); }

  private built?: { for: Loadout; as: Structure };
  /** how strong it is and where. The loadout can be swapped from the tuning panel */
  get structure(): Structure {
    if (this.built?.for !== this.loadout) this.built = { for: this.loadout, as: new Structure(this.model, this.loadout) };
    return this.built!.as;
  }

  /** what is left standing of a hollow box, as shares of its half length and half width, or null once there is nothing but the chassis */
  get shell(): { x0: number; x1: number; y0: number; y1: number } | null {
    const s = { x0: 1, x1: -1, y0: 1, y1: -1 }, wall = (id: PanelId, x0: number, x1: number, y0: number, y1: number) => {
      if (this.attached(id)) { s.x0 = Math.min(s.x0, x0); s.x1 = Math.max(s.x1, x1); s.y0 = Math.min(s.y0, y0); s.y1 = Math.max(s.y1, y1); }
    };
    wall('bonnet', 0.94, 1, -1, 1); wall('boot', -1, -0.94, -1, 1);
    wall('wingL', 0, 1, -1, -0.9); wall('doorL', -1, 0, -1, -0.9); wall('wingR', 0, 1, 0.9, 1); wall('doorR', -1, 0, 0.9, 1);
    return s.x1 < s.x0 ? null : s;
  }
  /** is there anything above the body? Always, unless it was a hollow box and the walls have gone */
  get stands() { return !this.structure.hollow || WALLS.some((w) => this.attached(w)) ? 1 : 0; }

  /** which part of a hollow box a push lands on: where, and which way it goes, in its own axes */
  private wallAt(x: number, y: number, n: readonly number[]): PanelId {
    if (n[2] < -0.6) return 'roof';
    const { hl, hw } = this.deform, end = Math.abs(n[0]) > 0.7 || (Math.abs(n[1]) < 0.7 && Math.abs(x) / hl > Math.abs(y) / hw);
    return end ? (x > 0 ? 'bonnet' : 'boot') : (((x > 0 ? 'wing' : 'door') + (y < 0 ? 'L' : 'R')) as PanelId);
  }

  /**
   * Work done on a hollow box at a point, J: it tears whatever is there off its fixings and shakes the rest. `low` is a hit
   * down at the chassis. Returns what came off.
   */
  tear(work: number, x: number, y: number, n: readonly number[], low: boolean, rnd: () => number): PanelId[] {
    const off: PanelId[] = [], hit = (id: PanelId, J: number) => {
      if (!this.attached(id) || J <= 0) return;
      // walls lean on the roof and on each other
      const loose = id !== 'roof' && !this.attached('roof') ? 1.6 : 1;
      this.panel[id] = Math.max(0, this.panel[id] - (J * loose * (0.7 + rnd() * 0.6)) / (TEAR[id] * this.structure.skin.fixings));
      if (!this.attached(id)) off.push(id);
    };
    const at = this.wallAt(x, y, n), cover: PanelId | null = low && (at === 'bonnet' || at === 'boot') ? (at === 'bonnet' ? 'bumperF' : 'bumperR') : null, bare = !cover || !this.attached(cover);
    if (cover) hit(cover, work * 0.7);
    hit(at, work * (bare ? 0.75 : 0.35));
    for (const id of WALLS) if (id !== at) hit(id, work * 0.05);
    hit('roof', work * (at === 'roof' ? 0 : 0.1));
    if (this.attached('roof') && WALLS.filter((w) => this.attached(w)).length < 3) { this.panel.roof = 0; off.push('roof'); }
    return off;
  }
  /** how many of the things that were in it have fallen out */
  spilt = 0;

  attached(p: PanelId) { return this.panel[p] > 0; }

  /** which panel a body-outline vertex belongs to (side panels and the ends) */
  panelAt(x: number, y: number): PanelId | null {
    const { hl, hw } = this.deform;
    if (Math.abs(y) > hw * 0.8) {
      const s = y < 0 ? 'L' : 'R';
      if (x > this.cab.front + 0.05 && x < hl - 0.25) return ('wing' + s) as PanelId;
      if (x > this.cab.door && x <= this.cab.front + 0.05) return ('door' + s) as PanelId;
      return null;
    }
    if (x > hl * 0.85) return 'bumperF';
    if (x < -hl * 0.85) return 'bumperR';
    return null;
  }

  get wrecked() { return this.engine <= 0 || this.chassis <= 0; }

  /** Overall condition 0..1 for HUD bars. */
  get condition() { return clamp(Math.min(this.engine, this.chassis), 0, 1); }

  wheelGrip(i: number) {
    // a battered car should stay drivable: damage takes the edge off, it does not take the car away
    if (this.wheelOff[i]) return 0.45;
    return 0.8 + 0.2 * this.wheels[i];
  }

  /** Engine power multiplier from health and heat. */
  powerFactor() {
    let p = 0.62 + 0.38 * clamp(this.engine, 0, 1);
    if (this.temp > 130) p *= 0.82;
    if (this.sputter > 0) p *= 0.45;
    return p;
  }

  steerLockFactor() { return 0.75 + 0.25 * this.steering; }

  coolingCapacity() {
    const base = this.loadout.radiator === 'heavy' ? 1.4 : this.loadout.radiator === 'relocated' ? 1.1 : 1.2;
    return base * (1 + 0.1 * (this.loadout.fitted?.cooling ?? 0)) * (0.18 + 0.82 * Math.pow(clamp(this.radiator, 0, 1), 0.7) * this.coolant);
  }

  /** Continuous system simulation: heat, coolant loss, fire, misfires. Returns events. */
  update(dt: number, throttle: number, speed: number, rnd: () => number): string[] {
    const ev: string[] = [];
    const heatGen = this.loadout.engineTune === 'hot' ? 1.35 : 1;
    const heat = 3 + 19 * throttle * heatGen + (1 - this.engine) * 5 + (this.fire > 0 ? 25 : 0);
    const cool = this.coolingCapacity() * (0.3 + 0.012 * speed) * (this.temp - 40);
    this.temp = clamp(this.temp + (heat - cool) * dt, 20, 200);
    if (this.radiator < 0.75) this.coolant = Math.max(0, this.coolant - (0.75 - this.radiator) * 0.008 * (1 - 0.2 * (this.loadout.fitted?.cooling ?? 0)) * dt);
    if (this.temp > 120) this.engine -= Math.min(this.temp - 120, 40) * 0.00015 * dt;
    if (this.fire > 0) {
      this.fire -= dt;
      this.chassis -= 0.01 * dt;
      this.engine -= 0.006 * dt;
      if (this.fire <= 0) ev.push('fireout');
    }
    if (this.sputter > 0) this.sputter -= dt;
    else if (this.engine < 0.3 && throttle > 0.3 && rnd() < (0.3 - this.engine) * 0.8 * dt) {
      this.sputter = 0.15 + rnd() * 0.4;
      ev.push('misfire');
    }
    return ev;
  }

  /** Component positions in car-local coords, for "has the crush reached it yet" checks. */
  components() {
    const { hl } = this.deform;
    const L = this.loadout;
    if (this.layout === 'middle') return { radiator: { x: -0.95, y: 0 }, engine: { x: -0.2, y: 0 }, steering: { x: 0.5, y: 0 }, fuel: { x: -0.6, y: 0 } };
    if (this.layout === 'tail') return {
      radiator: L.radiator === 'relocated' ? { x: -hl * 0.25, y: 0 } : { x: -hl + 0.45, y: 0 },
      engine: { x: -hl + 1.05, y: 0 },
      steering: { x: hl - 0.85, y: 0 },
      fuel: L.fuelCell ? { x: 0, y: 0 } : { x: hl * 0.2, y: 0 },
    };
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
  /** scale: arena derbies hit harder than races, so a last-car-standing final can actually end */
  applyImpact(impactSpeed: number, massFactor: number, lx: number, ly: number, dx: number, dy: number, wheelPos: { x: number; y: number }[], rnd: () => number, wheelR = 0.35, scale = 1) {
    const ev: string[] = [];
    const over = impactSpeed - 1.8;
    if (over <= 0) return { dmg: 0, zone: 'front' as Zone, ev };
    const df = this.deform;
    const zone: Zone = Math.abs(lx) / df.hl >= Math.abs(ly) / df.hw ? (lx > 0 ? 'front' : 'rear') : ly > 0 ? 'right' : 'left';
    const L = this.loadout;
    let blow = 0.71 * scale * Math.pow(over, 1.3) * massFactor;
    if (zone === 'front' && L.bullBar) blow *= 0.6;
    // a missing bumper leaves nothing to soak up the first few centimetres
    if ((zone === 'front' && !this.attached('bumperF')) || (zone === 'rear' && !this.attached('bumperR'))) blow *= 1.15;
    // the outside dents by what it is made of, and what is underneath is hurt by how strong the structure is there
    const st = this.structure, share = lx / df.hl, skin = st.dent(share), d = blow / st.side(share), sheltered = skin / st.side(share);
    const crease = blow / skin;
    const added = df.dent({ x: lx, y: ly }, { x: dx, y: dy }, crease * 0.03, 0.55 + Math.min(0.9, crease * 0.025));
    this.chassis -= (d / 100) * 0.5;
    // once a zone is folded up to the frame, the energy goes into the frame instead of the crumple zone
    this.chassis -= Math.min(0.2, df.blocked * 0.12 * sheltered);

    // a component takes damage from new intrusion weighted by how close the bent metal now is to it
    const reach = (c: { x: number; y: number }, r = 0.75) => {
      let s = 0;
      for (let i = 0; i < added.length; i++) {
        if (!added[i]) continue;
        const v = df.cur[i];
        const dist = Math.hypot(v.x - c.x, v.y - c.y);
        s += added[i] * Math.exp(-(dist * dist) / (r * r));
      }
      return s * sheltered;
    };
    const comp = this.components();
    const radShield = L.bullBar && L.radiator !== 'relocated' && this.layout === 'nose' ? 0.5 : 1;
    // one hit can hurt a part badly but not delete it outright
    const bare = this.layout === 'middle' || this.attached(this.layout === 'tail' ? 'boot' : 'bonnet') ? 1 : 1.25; // no bonnet, nothing between the hit and the engine bay
    this.radiator -= Math.min(0.55, reach(comp.radiator) * 0.25 * radShield * bare);
    this.engine -= Math.min(0.3, reach(comp.engine, 0.7) * 0.2 * bare);
    this.steering -= reach(comp.steering, 0.8) * 0.17;
    this.fuelTank -= reach(comp.fuel, 0.7) * (L.fuelCell ? 0.12 : 0.3);
    // side hits behind the front wheels fold the doors into the driver: extra chassis damage
    if (zone === 'left' || zone === 'right') {
      const door = this.attached(zone === 'left' ? 'doorL' : 'doorR') ? 1 : 1.5;
      this.chassis -= (d / 100) * 0.12 * door;
    }

    for (const pid of this.shed(added, () => 0.75 + rnd() * 0.5)) ev.push('panel:' + pid);

    const dur = L.tyres === 'reinforced' ? 1.6 : L.tyres === 'dirt' ? 0.9 : 1;
    this.pushMounts(wheelPos, wheelR);
    for (let i = 0; i < this.wheels.length; i++) {
      if (this.wheelOff[i]) continue;
      // a mount shoved this far has torn the suspension off the frame
      if (Math.hypot(this.wheelShift[i].x, this.wheelShift[i].y) > 0.38) this.wheels[i] = 0;
      const hit = reach({ x: wheelPos[i].x + this.wheelShift[i].x, y: wheelPos[i].y + this.wheelShift[i].y }, 0.7);
      if (hit <= 0.001) continue;
      this.wheels[i] -= (hit * 0.28) / dur;
      // bent suspension: wheel toes in the direction it was shoved
      this.toe[i] = clamp(this.toe[i] + dy * hit * 0.06 * (wheelPos[i].x > 0 ? 1 : 0.6), -0.12, 0.12);
      if (wheelPos[i].x > 0) this.steering -= hit * 0.06;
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

  /** panels: each one soaks the crush that lands on it until its bolts or hinges give. Returns the ones that came off */
  private shed(added: number[], luck: () => number) {
    const df = this.deform, off: PanelId[] = [];
    const hit: Partial<Record<PanelId, number>> = {};
    for (let i = 0; i < added.length; i++) {
      if (!added[i]) continue;
      const b = df.base[i];
      const pid = this.panelAt(b.x, b.y);
      if (pid) hit[pid] = (hit[pid] ?? 0) + added[i];
      // the bonnet and boot lid buckle when either end folds
      if (b.x > this.cab.front + 0.3) hit.bonnet = (hit.bonnet ?? 0) + added[i] * 0.45;
      if (b.x < (this.bus ? -df.hl * 0.85 : this.cab.rear - 0.3)) hit.boot = (hit.boot ?? 0) + added[i] * 0.45;
    }
    for (const pid of PANELS) {
      const h = hit[pid];
      if (!h || !this.attached(pid)) continue;
      this.panel[pid] -= (h * luck()) / (PANEL_TOUGH[pid] * this.structure.skin.fixings);
      if (this.panel[pid] <= 0) { this.panel[pid] = 0; off.push(pid); }
    }
    return off;
  }

  /** a dent that is only skin deep: bends the body and shakes panels off, and hurts nothing underneath */
  dentSkin(speed: number, lx: number, ly: number, dx: number, dy: number) {
    const d = 1.4 * Math.pow(Math.max(0, speed - 1.8), 1.3);
    const off = this.shed(this.deform.dent({ x: lx, y: ly }, { x: dx, y: dy }, d * 0.03, 0.55 + Math.min(0.9, d * 0.025)), () => 1);
    this.updateCrush();
    return off;
  }

  /**
   * Wheels hang off the frame, not the skin. Wherever crushed metal reaches into a wheel's
   * space, the mount is shoved with it, so a wheel can never be left standing outside the body.
   */
  pushMounts(wheelBase: { x: number; y: number }[], R = 0.35) {
    const df = this.deform;
    for (let w = 0; w < this.wheels.length; w++) {
      if (this.wheelOff[w]) continue;
      const sh = this.wheelShift[w];
      const cx = wheelBase[w].x + sh.x, cy = wheelBase[w].y + sh.y;
      const hx = R + 0.04, hy = 0.12; // half size of the space the wheel needs, with a little arch clearance
      let px = 0, py = 0;
      for (let i = 0; i < df.cur.length; i++) {
        const v = df.cur[i], b = df.base[i];
        if (Math.hypot(v.x - b.x, v.y - b.y) < 0.02) continue;
        const n = df.inward[i];
        // how far past the near face of the wheel box this vertex has been pushed, along its inward normal
        const reachN = Math.abs(n.x) * hx + Math.abs(n.y) * hy;
        const t = (cx - v.x) * n.x + (cy - v.y) * n.y;
        const lat = Math.abs((cx - v.x) * -n.y + (cy - v.y) * n.x);
        const latR = Math.abs(n.y) * hx + Math.abs(n.x) * hy;
        if (lat > latR + 0.1) continue;
        const pen = reachN - t;
        if (pen <= 0 || t < -0.2) continue;
        if (Math.abs(n.x * pen) > Math.abs(px)) px = n.x * pen;
        if (Math.abs(n.y * pen) > Math.abs(py)) py = n.y * pen;
      }
      sh.x += px; sh.y += py;
    }
  }

  updateCrush() {
    const { hl, hw } = this.deform;
    this.crush.front = this.deform.crushWhere((p) => p.x > hl * 0.6) * 100;
    this.crush.rear = this.deform.crushWhere((p) => p.x < -hl * 0.6) * 100;
    this.crush.left = this.deform.crushWhere((p) => p.y < -hw * 0.8 && Math.abs(p.x) < hl * 0.7) * 100;
    this.crush.right = this.deform.crushWhere((p) => p.y > hw * 0.8 && Math.abs(p.x) < hl * 0.7) * 100;
  }
}
