import { Damage, DEFAULT_LOADOUT, Loadout, PANELS, PanelId } from '../../sim/damage';
import type { CarModel } from '../../sim/data';
import { Squash } from '../../sim/squash';

/**
 * Damage as something that can be written down and read back. Dents are kept as how far each point has moved, so a model whose
 * shape is touched up in an update keeps them. Anything that no longer fits is left as new.
 */
export interface PackedDamage {
  engine: number; radiator: number; coolant: number; steering: number; pull: number; fuel: number; chassis: number;
  wheels: number[]; off: number[]; toe: number[]; shift: number[];
  panel: Partial<Record<PanelId, number>>;
  /** x and y of each point of the outline, moved so far */
  dents: number[]; sag: number[];
  squash?: { cabin: number[]; body: number[]; flat: boolean };
  spilt?: number;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000 || 0;
const pairs = (ps: { x: number; y: number }[]) => ps.flatMap((p) => [r3(p.x), r3(p.y)]);

export function packDamage(d: Damage): PackedDamage {
  const { base, cur, sag } = d.deform;
  return {
    engine: r3(d.engine), radiator: r3(d.radiator), coolant: r3(d.coolant), steering: r3(d.steering), pull: d.steerPull, fuel: r3(d.fuelTank), chassis: r3(d.chassis),
    wheels: d.wheels.map(r3), off: d.wheelOff.map(Number), toe: d.toe.map(r3), shift: pairs(d.wheelShift),
    panel: Object.fromEntries(PANELS.filter((p) => d.panel[p] < 1).map((p) => [p, r3(d.panel[p])])),
    dents: pairs(cur.map((c, i) => ({ x: c.x - base[i].x, y: c.y - base[i].y }))), sag: sag.map(r3),
    ...(d.squash && { squash: { cabin: d.squash.cabin.map(r3), body: d.squash.body.map(r3), flat: d.squash.flat } }),
    ...(d.spilt && { spilt: d.spilt }),
  };
}

/** every one of them a number, and as many as there should be */
const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));

export function unpackDamage(p: Partial<PackedDamage>, loadout: Loadout, m: CarModel): Damage {
  const d = new Damage({ ...DEFAULT_LOADOUT, ...loadout }, m), n = d.wheels.length, { base, cur } = d.deform, num = (v: unknown, or: number) => (Number.isFinite(v) ? (v as number) : or);
  d.engine = num(p.engine, 1); d.radiator = num(p.radiator, 1); d.coolant = num(p.coolant, 1); d.steering = num(p.steering, 1);
  d.steerPull = num(p.pull, 0); d.fuelTank = num(p.fuel, 1); d.chassis = num(p.chassis, 1); d.spilt = num(p.spilt, 0);
  if (numbers(p.wheels, n)) d.wheels = [...p.wheels];
  if (numbers(p.off, n)) d.wheelOff = p.off.map(Boolean);
  if (numbers(p.toe, n)) d.toe = [...p.toe];
  if (numbers(p.shift, n * 2)) d.wheelShift = d.wheelShift.map((_, i) => ({ x: p.shift![i * 2], y: p.shift![i * 2 + 1] }));
  for (const id of PANELS) if (Number.isFinite(p.panel?.[id])) d.panel[id] = Math.min(d.panel[id], p.panel![id]!);
  if (numbers(p.dents, base.length * 2)) base.forEach((b, i) => { cur[i] = { x: b.x + p.dents![i * 2], y: b.y + p.dents![i * 2 + 1] }; });
  if (numbers(p.sag, base.length)) d.deform.sag = [...p.sag];
  if (p.squash) {
    const s = new Squash(m.length / 2, m.width / 2);
    if (numbers(p.squash.cabin, s.cabin.length) && numbers(p.squash.body, s.body.length)) { s.cabin = [...p.squash.cabin]; s.body = [...p.squash.body]; s.flat = !!p.squash.flat; d.squash = s; }
  }
  d.updateCrush();
  return d;
}

/** the same dents, with something else bolted on */
export const refit = (d: Damage, loadout: Loadout) => unpackDamage(packDamage(d), loadout, d.model);
