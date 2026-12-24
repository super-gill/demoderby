import { BAJA_BUG, BEACH_BUGGY, BIG_MONSTERS, BUGGIES, BUGGY, CAR_MODELS, COLETTE, CarModel, FARM_MONSTER, HEARSE, HEAVY_MONSTER, LIGHT_MONSTER, MONSTER_TRUCK, MUSCLE_MONSTER, OLD_MONSTER, SOFT_MONSTER, WIDE_MONSTER, HEAVY_TROPHY, LIGHT_BUGGY, LIGHT_TROPHY, LONG_BUG, LONG_TROPHY, MABEL, OLGA, RACING_AGATHA, RACING_COLETTE, RACING_MABEL, RACING_OLGA, RACING_TANK, RACING_TANKS, RAID_TRUCK, SHORT_TRUGGY, STADIUM_TRUCK, STIFF_STADIUM, TANK, TANKS, TROPHIES, TROPHY_TRUCK, TRUGGIES, TRUGGY, modelHandling } from '../../sim/data';
import { DEFAULT_LOADOUT, Loadout, PartSlot } from '../../sim/damage';
import type { Handling } from '../../sim/types';
import { PREP_SLOTS } from '../prep';

/**
 * Everything that can be bought for a vehicle in the career. Two sorts: better parts, in six slots of three grades, which are
 * simply better; and what banger crews do to a car (prep.ts), each with something to be said against it. Both are kept in the
 * car's loadout, so they go wherever it goes.
 */
export type Family = 'banger' | 'buggy' | 'monster' | 'tank';
export type SlotId = PartSlot | Exclude<keyof Loadout, 'fitted'>;
export interface Part {
  /** also what it is saved as, so never change one */
  id: string;
  family: Family; slot: SlotId; name: string; cost: number; hint: string;
  /** for the better parts, 1 to 3 */
  grade?: number;
  /** for the rest, what it makes of that part of the loadout */
  value?: string | boolean;
  /** it cannot come out again in one piece, and goes with the car */
  welded?: boolean;
}
export interface Slot { id: SlotId; label: string; graded: boolean }

/** what three grades of something are called, and what they do */
type Range = [slot: PartSlot, label: string, names: [string, string, string], hint: (g: number) => string];
const POWER = (g: number) => `${g * 5}% more power.`, GRIP = (g: number) => `${g * 2}% more grip.`, BRAKES = (g: number) => `Brakes ${g * 5}% harder.`, STRONG = (g: number) => `Every part of the frame takes ${g * 10}% more.`;
const RANGES: Record<Family, Range[]> = {
  banger: [
    ['power', 'Engine', ['New plugs and a prayer', 'Ported head', 'The big one'], POWER],
    ['grip', 'Rubber', ['Part-worns, with tread', 'Soft compound', 'Suspiciously sticky'], GRIP],
    ['springs', 'Springs', ['New dampers', 'Stiff springs', 'Rally struts'], (g) => `Leans ${g * 8}% less in corners and settles sooner.`],
    ['brakes', 'Brakes', ['Pads that are there', 'Bigger discs', 'Van brakes'], BRAKES],
    ['strength', 'Frame rails', ['Seam sealed', 'Boxed rails', 'Railway line'], STRONG],
    ['cooling', 'Cooling', ['Bigger fan', 'Two fans', 'Oil cooler off a bus'], (g) => `Runs ${g * 10}% cooler, and a leak takes longer to matter.`],
  ],
  buggy: [
    ['power', 'Engine', ['Loud pipe', 'Twin carbs', 'Something from a hatchback'], POWER],
    ['grip', 'Tyres', ['Fresh knobblies', 'Paddles', 'Dune claws'], GRIP],
    ['springs', 'Shocks', ['Fresh oil', 'Long travel', 'Remote reservoirs'], (g) => `Stops bouncing ${g * 10}% sooner after a landing.`],
    ['brakes', 'Brakes', ['Braided hoses', 'Four discs', 'Six pots'], BRAKES],
    ['strength', 'Tube frame', ['Gussets', 'Double hoops', 'Aircraft tube'], STRONG],
    ['skids', 'Skid plates', ['Old road sign', 'Alloy tray', 'Full belly armour'], (g) => `Hard landings and rolls hurt ${g * 10}% less.`],
  ],
  monster: [
    ['power', 'Engine', ['Taller stacks', 'Bigger blower', 'Out of a lifeboat'], POWER],
    ['grip', 'Tyres', ['Hand-cut treads', 'Off a combine', 'Off a bigger combine'], GRIP],
    ['springs', 'Shocks', ['Fresh gas', 'Two to a corner', 'Eight of them, chromed'], (g) => `Stops bouncing ${g * 10}% sooner after a landing.`],
    ['brakes', 'Brakes', ['New pads', 'Lorry discs', 'Railway discs'], BRAKES],
    ['strength', 'Chassis', ['Gussets', 'Double rails', 'Bridge girder'], STRONG],
    ['skids', 'Belly', ['Barn door', 'Steel tray', 'Boiler plate'], (g) => `Hard landings and rolls hurt ${g * 10}% less.`],
  ],
  tank: [
    ['power', 'Engine', ['Sweep the birds out', 'Second supercharger', 'Aeroplane engine'], POWER],
    ['grip', 'Tracks', ['Links that match', 'Sharpened cleats', 'Snow teeth, all year'], GRIP],
    ['springs', 'Suspension', ['Greased arms', 'New torsion bars', 'Bars off something heavier'], (g) => `Stops rocking ${g * 10}% sooner after a landing.`],
    ['brakes', 'Brakes', ['Fresh bands', 'Double bands', 'An anchor, more or less'], BRAKES],
    ['strength', 'Hull', ['Weld the old holes up', 'Second skin', 'Battleship offcuts'], STRONG],
    ['skids', 'Belly', ['Bolt it back on', 'Thicker floor', 'Safe door'], (g) => `Hard landings and rolls hurt ${g * 10}% less.`],
  ],
};
/** £ for each grade */
const PRICES: Record<Family, [number, number, number]> = { banger: [60, 120, 240], buggy: [75, 150, 300], monster: [150, 300, 600], tank: [200, 400, 800] };

const better = (family: Family): Part[] => RANGES[family].flatMap(([slot, , names, hint]) => names.map((name, i) => ({ id: `${family}.${slot}.${i + 1}`, family, slot, name, cost: PRICES[family][i], grade: i + 1, hint: hint(i + 1) })));
/** what cannot be unbolted */
const WELDED: (keyof Loadout)[] = ['cage', 'plating', 'stripped'];
const real = (v: string) => (v === 'true' ? true : v);
const prepped: Part[] = PREP_SLOTS.flatMap((s) => s.options.slice(1).map((o) => ({ id: `prep.${s.key}.${o.value}`, family: 'banger' as const, slot: s.key as SlotId, name: o.label, cost: o.cost, hint: o.hint, value: real(o.value), welded: WELDED.includes(s.key) })));
export const PARTS: Part[] = [...better('banger'), ...better('buggy'), ...better('monster'), ...better('tank'), ...prepped];
export const partById = (id: string) => PARTS.find((p) => p.id === id);

/** the pits' names for a few of them would be mistaken for the better parts */
const CALLED: Partial<Record<keyof Loadout, string>> = { radiator: 'Radiator', tyres: 'Wheels', engineTune: 'Tune' };
export const FAMILIES: Record<Family, { name: string; slots: Slot[] }> = {
  banger: { name: 'bangers', slots: [...RANGES.banger.map(([id, label]) => ({ id, label, graded: true })), ...PREP_SLOTS.map((s) => ({ id: s.key as SlotId, label: CALLED[s.key] ?? s.label[0] + s.label.slice(1).toLowerCase(), graded: false }))] },
  buggy: { name: 'off-road vehicles', slots: RANGES.buggy.map(([id, label]) => ({ id, label, graded: true })) },
  monster: { name: 'monster trucks', slots: RANGES.monster.map(([id, label]) => ({ id, label, graded: true })) },
  tank: { name: 'tanks', slots: RANGES.tank.map(([id, label]) => ({ id, label, graded: true })) },
};
/** null: nobody makes anything for it yet */
export const familyOf = (m: CarModel): Family | null => (CAR_MODELS.includes(m) || m === HEARSE ? 'banger' : [...BUGGIES, ...TRUGGIES, ...TROPHIES, RAID_TRUCK].includes(m) ? 'buggy' : [...BIG_MONSTERS, LIGHT_MONSTER, HEAVY_MONSTER, OLD_MONSTER].includes(m) ? 'monster' : TANKS.includes(m) || RACING_TANKS.includes(m) ? 'tank' : null);
export const fits = (p: Part, m: CarModel) => p.family === familyOf(m);

/** what is in a slot now, or nothing if it is as it left the factory */
export function inSlot(l: Loadout, slot: SlotId, family: Family | null): Part | undefined {
  return PARTS.find((p) => p.slot === slot && (p.grade ? p.family === family && l.fitted?.[slot as PartSlot] === p.grade : l[slot as keyof Loadout] === p.value));
}
export const withPart = (l: Loadout, p: Part): Loadout => (p.grade ? { ...l, fitted: { ...l.fitted, [p.slot]: p.grade } } : { ...l, [p.slot]: p.value });
export function without(l: Loadout, slot: SlotId): Loadout {
  if (l.fitted && slot in l.fitted) { const fitted = { ...l.fitted }; delete fitted[slot as PartSlot]; return { ...l, fitted }; }
  return { ...l, [slot]: DEFAULT_LOADOUT[slot as keyof Loadout] };
}
/** one that was read back from a save: only things there are */
export function sensible(l: Partial<Loadout> | undefined): Loadout {
  let out: Loadout = { ...DEFAULT_LOADOUT };
  for (const p of PARTS) if (p.grade ? l?.fitted?.[p.slot as PartSlot] === p.grade : l?.[p.slot as keyof Loadout] === p.value) out = withPart(out, p);
  return out;
}

/** What the better parts do to how it drives. Strength, cooling and skid plates are in the sim, with the damage, and so is what the tyres do under better brakes */
export function driven(m: CarModel, l: Loadout): Partial<Handling> {
  const h = modelHandling(m), g = (s: PartSlot) => l.fitted?.[s] ?? 0, out: Partial<Handling> = {};
  if (g('power')) { const k = 1 + 0.05 * g('power'); out.enginePower = h.enginePower * k; out.maxDriveForce = h.maxDriveForce * k; }
  if (g('grip')) { const k = 1 + 0.02 * g('grip'); out.gripFront = h.gripFront * k; out.gripRear = h.gripRear * k; }
  if (g('brakes')) out.brakeForce = h.brakeForce * (1 + 0.05 * g('brakes'));
  if (g('springs')) {
    const damp = 1 + 0.1 * g('springs'), lean = 1 - 0.08 * g('springs');
    out.rollDamping = h.rollDamping * damp; out.pitchDamping = h.pitchDamping * damp;
    out.rollGain = h.rollGain * lean; out.pitchGain = h.pitchGain * lean;
  }
  return out;
}

export interface Shop {
  id: string; name: string; address: string; line: string;
  /** how the site looks (index.html) */
  look: string;
  /** new ones */
  sells: { model: CarModel; price: number; paint: string }[];
  parts: Part[];
}
const car = (id: string, price: number, paint: string) => ({ model: CAR_MODELS.find((m) => m.id === id)!, price, paint });
const stock = (family: Family | 'prep', ...slots: SlotId[]) => PARTS.filter((p) => p.id.startsWith(family + '.') && slots.includes(p.slot));
/** The websites, apart from the scrapyard's. Every name is made up */
export const SHOPS: Shop[] = [
  { id: 'halfpenny', name: 'Halfpenny Speed Shop', address: 'halfpenny-speed.mud/GO-FASTER', line: '*** WE PUT THE BANG IN BANGER ***', look: 'flames', sells: [car('jackal', 600, '#1d1d22')], parts: [...stock('banger', 'power', 'cooling'), ...stock('prep', 'engineTune', 'radiator')] },
  { id: 'grubb', name: 'Grubb & Daughters', address: 'grubb-and-daughters.mud/trade-counter', line: 'Trade counter. Steel by the yard, advice by the hour.', look: 'trade', sells: [car('ox', 720, '#e8e2d0'), car('bison', 760, '#3fa34d'), car('hauler', 620, '#e8e2d0')], parts: [...stock('banger', 'strength'), ...stock('prep', 'plating', 'cage', 'bullBar', 'fuelCell', 'stripped')] },
  { id: 'plumley', name: 'Plumley Motors', address: 'plumleymotors.mud/family', line: 'Sensible motoring for sensible people since 1961.', look: 'brochure', sells: [car('pip', 450, '#2e6fd8'), car('longhorn', 560, '#e8e2d0'), car('mule', 580, '#1aa3a3')], parts: [...stock('banger', 'grip', 'springs', 'brakes'), ...stock('prep', 'tyres')] },
  { id: 'goblin', name: 'Dune Goblin', address: 'dunegoblin.mud/shed', line: 'back in 10 mins (gone surfing)', look: 'surf', sells: [{ model: BUGGY, price: 1500, paint: '#e8b21c' }, { model: BAJA_BUG, price: 1500, paint: '#3fa34d' }, { model: BEACH_BUGGY, price: 1500, paint: '#c94f8a' }, { model: LIGHT_BUGGY, price: 1500, paint: '#2e6fd8' }, { model: LONG_BUG, price: 1500, paint: '#7a4a2a' }], parts: stock('buggy', 'grip', 'springs', 'skids') },
  { id: 'badpenny', name: 'Bad Penny Racing', address: 'badpennyracing.mud/results', line: 'Second is a word for people without excuses.', look: 'trade', sells: [{ model: TRUGGY, price: 2000, paint: '#c0392b' }, { model: STADIUM_TRUCK, price: 2000, paint: '#e8b21c' }, { model: SHORT_TRUGGY, price: 2000, paint: '#4a4f5c' }, { model: STIFF_STADIUM, price: 2000, paint: '#1aa3a3' }, { model: LIGHT_TROPHY, price: 4000, paint: '#e8e2d0' }, { model: HEAVY_TROPHY, price: 4000, paint: '#3fa34d' }, { model: LONG_TROPHY, price: 4000, paint: '#e8b21c' }, { model: TROPHY_TRUCK, price: 4500, paint: '#c0392b' }], parts: stock('buggy', 'power', 'brakes', 'strength') },
  { id: 'tallorder', name: 'Tall Order Trucks', address: 'tallorder.mud/bring-a-ladder', line: 'If you can see over it, it is not one of ours.', look: 'flames', sells: [{ model: MONSTER_TRUCK, price: 3000, paint: '#3fa34d' }, { model: FARM_MONSTER, price: 3000, paint: '#c0392b' }, { model: MUSCLE_MONSTER, price: 3000, paint: '#1d1d22' }, { model: SOFT_MONSTER, price: 3000, paint: '#2e6fd8' }, { model: WIDE_MONSTER, price: 3000, paint: '#7a4a2a' }], parts: stock('monster', 'power', 'grip', 'springs', 'brakes', 'strength', 'skids') },
  { id: 'surplus', name: 'Surplus & Sons', address: 'surplusandsons.mud/no-questions', line: 'Ex-army. Which army is nobody\'s business.', look: 'trade', sells: [{ model: TANK, price: 4000, paint: '#5d6b3f' }, { model: MABEL, price: 4000, paint: '#a88a4e' }, { model: OLGA, price: 4000, paint: '#3fa34d' }, { model: COLETTE, price: 4000, paint: '#5f7480' }, { model: RACING_TANK, price: 4500, paint: '#c0392b' }, { model: RACING_MABEL, price: 4500, paint: '#e8b21c' }, { model: RACING_OLGA, price: 4500, paint: '#2e6fd8' }, { model: RACING_COLETTE, price: 4500, paint: '#c94f8a' }, { model: RACING_AGATHA, price: 4500, paint: '#1aa3a3' }], parts: stock('tank', 'power', 'grip', 'springs', 'brakes', 'strength', 'skids') },
];
