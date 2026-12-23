import { Loadout, DEFAULT_LOADOUT } from '../sim/damage';
import { Rng } from '../sim/vec';
import { Personality } from './ai/personality';

/** Car prep before a banger night: a small budget, real derby mods, each with a downside. */
export const PREP_BUDGET = 400;

export interface PrepOption { value: string; label: string; cost: number; hint: string }
export interface PrepSlot { key: keyof Loadout; label: string; options: PrepOption[] }

export const PREP_SLOTS: PrepSlot[] = [
  { key: 'bullBar', label: 'FRONT', options: [
    { value: 'false', label: 'Stock bumper', cost: 0, hint: '' },
    { value: 'true', label: 'Bull bar', cost: 140, hint: 'Nose hits hurt you 40% less and it guards the radiator. 70 kg on the front.' },
  ] },
  { key: 'radiator', label: 'COOLING', options: [
    { value: 'stock', label: 'Stock radiator', cost: 0, hint: '' },
    { value: 'heavy', label: 'Heavy-duty radiator', cost: 70, hint: 'Runs cooler and holds more coolant. Still sits in the nose.' },
    { value: 'relocated', label: 'Radiator in the back seat', cost: 130, hint: 'Safe from nose hits, but a big hit from behind reaches it, and it runs a bit hotter.' },
  ] },
  { key: 'cage', label: 'CAGE', options: [
    { value: 'none', label: 'No cage', cost: 0, hint: '' },
    { value: 'half', label: 'Half cage', cost: 110, hint: 'Tough: the roof holds half as much again when something lands on you or you roll, and the doors hold better too. 55 kg.' },
    { value: 'full', label: 'Full cage', cost: 220, hint: 'Very tough: the roof holds twice as much, the doors nearly that, and both ends have something firm behind them. 110 kg, so you are slower to get going.' },
  ] },
  { key: 'plating', label: 'WELDING', options: [
    { value: 'none', label: 'Nothing welded', cost: 0, hint: '' },
    { value: 'doors', label: 'Door plates', cost: 80, hint: 'Steel over the doors, so side hits do less. 50 kg.' },
    { value: 'full', label: 'Steel exoskeleton', cost: 240, hint: 'Rails welded right round the outside. Both ends and the doors take far more before they fold, but it does little for the roof. 160 kg, so you are slower.' },
  ] },
  { key: 'tyres', label: 'TYRES', options: [
    { value: 'street', label: 'Street tyres', cost: 0, hint: '' },
    { value: 'dirt', label: 'Dirt tyres', cost: 50, hint: '6% more grip, but the wheels break sooner.' },
    { value: 'reinforced', label: 'Reinforced rims', cost: 70, hint: 'Wheels take 60% more punishment. A little less grip.' },
  ] },
  { key: 'engineTune', label: 'ENGINE', options: [
    { value: 'stock', label: 'Stock engine', cost: 0, hint: '' },
    { value: 'hot', label: 'Hot tune', cost: 140, hint: '15% more power, hits harder. Makes a lot more heat.' },
  ] },
  { key: 'fuelCell', label: 'FUEL', options: [
    { value: 'false', label: 'Stock tank', cost: 0, hint: '' },
    { value: 'true', label: 'Fuel cell', cost: 60, hint: 'Moved inboard and armoured, rarely catches fire. 20 kg.' },
  ] },
  { key: 'stripped', label: 'INTERIOR', options: [
    { value: 'false', label: 'Interior in', cost: 0, hint: '' },
    { value: 'true', label: 'Stripped out', cost: 30, hint: '60 kg lighter and quicker, but the doors fold in further and you hit with less weight.' },
  ] },
];

/** what the player is offered. On a coach the engine and radiator are in the tail, so a few of the jobs buy something different */
export function prepSlots(bus?: boolean): PrepSlot[] {
  if (!bus) return PREP_SLOTS;
  const hints: Record<string, string> = {
    'bullBar:true': 'Nose hits hurt you 40% less, and you will be making plenty. 70 kg on the front.',
    'radiator:heavy': 'Runs cooler and holds more coolant. Still sits in the tail.',
    'radiator:relocated': 'Halfway down the aisle, safe from hits up the back. Runs a bit hotter.',
  };
  return PREP_SLOTS.map((s) => ({ ...s, options: s.options.map((o) => ({ ...o, hint: hints[`${s.key}:${o.value}`] ?? o.hint, label: o.value === 'relocated' ? 'Radiator in the aisle' : o.label })) }));
}

const get = (l: Loadout, k: keyof Loadout) => String(l[k] ?? DEFAULT_LOADOUT[k]);
export function setPrep(l: Loadout, k: keyof Loadout, v: string): Loadout {
  const val = v === 'true' ? true : v === 'false' ? false : v;
  return { ...l, [k]: val } as Loadout;
}
export function prepCost(l: Loadout) {
  let c = 0;
  for (const s of PREP_SLOTS) c += s.options.find((o) => o.value === get(l, s.key))?.cost ?? 0;
  return c;
}
export function prepSummary(l: Loadout) {
  const parts = PREP_SLOTS.map((s) => s.options.find((o) => o.value === get(l, s.key))).filter((o) => o && o.cost > 0).map((o) => o!.label);
  return parts.length ? parts.join(', ') : 'Nothing done, straight off the street';
}

/** A rival crew spends the same budget, by temperament: careful crews armour up, brawlers go for the bar and the tune. */
export function rivalPrep(p: Personality, rng: Rng): Loadout {
  let l: Loadout = { ...DEFAULT_LOADOUT };
  const want: { k: keyof Loadout; v: string; w: number }[] = [
    { k: 'bullBar', v: 'true', w: 0.5 + p.aggression },
    { k: 'radiator', v: 'heavy', w: 0.4 + p.caution * 0.5 },
    { k: 'radiator', v: 'relocated', w: 0.3 + p.caution * 0.8 },
    { k: 'cage', v: 'half', w: 0.4 + p.caution * 0.6 },
    { k: 'cage', v: 'full', w: 0.2 + p.caution * 0.9 },
    { k: 'plating', v: 'doors', w: 0.2 + p.caution * 0.5 },
    { k: 'plating', v: 'full', w: 0.1 + p.caution * 0.3 + p.aggression * 0.3 },
    { k: 'tyres', v: 'dirt', w: 0.2 + p.skill * 0.5 },
    { k: 'tyres', v: 'reinforced', w: 0.3 + p.caution * 0.4 },
    { k: 'engineTune', v: 'hot', w: 0.2 + p.aggression * 0.8 - p.caution * 0.3 },
    { k: 'fuelCell', v: 'true', w: 0.3 + p.caution * 0.4 },
    { k: 'stripped', v: 'true', w: 0.2 + p.skill * 0.4 - p.caution * 0.2 },
  ];
  const taken = new Set<keyof Loadout>();
  // weighted random picks until the money or the wish list runs out
  for (let n = 0; n < 8; n++) {
    const left = PREP_BUDGET - prepCost(l);
    const opts = want.filter((x) => !taken.has(x.k) && x.w > 0 && (PREP_SLOTS.find((s) => s.key === x.k)!.options.find((o) => o.value === x.v)!.cost <= left));
    if (!opts.length) break;
    let r = rng.next() * opts.reduce((s, x) => s + x.w, 0);
    const pick = opts.find((x) => (r -= x.w) <= 0) ?? opts[opts.length - 1];
    l = setPrep(l, pick.k, pick.v); taken.add(pick.k);
  }
  return l;
}
