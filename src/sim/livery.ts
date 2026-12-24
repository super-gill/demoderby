import { DEFAULT_LOADOUT, Damage, PanelId } from './damage';
import type { CarModel } from './model';

/**
 * What is painted and stuck on a vehicle over its own colour. It makes no difference to how anything drives: it is here so
 * that it can go round with the vehicle it is on. `src/render/livery.ts` draws it.
 */

/** where something can be stuck: the bonnet, both sides, and across the back */
export type Spot = 'bonnet' | 'sides' | 'tail';
export type Pattern = 'none' | 'stripes' | 'flash' | 'checks';

/** A sticker. The same `id` always looks the same, except where its words have changed */
export interface Sticker {
  id: string;
  /** the big words, and smaller ones underneath */
  name: string; line?: string;
  ink: string; paper: string;
  /** a little picture beside the words */
  icon?: Icon;
}
export type Icon = 'pie' | 'drop' | 'caravan' | 'ladder' | 'paw' | 'burger' | 'carpet' | 'cup';

export interface Livery { pattern: Pattern; /** the second colour, for the pattern */ trim: string; stickers: Partial<Record<Spot, Sticker>> }

const OUTER: Record<Spot, PanelId[][]> = { bonnet: [['bonnet', 'bumperF']], sides: [['doorL', 'wingL'], ['doorR', 'wingR']], tail: [['boot', 'bumperR']] };
/**
 * The panels a sticker is on, one for each side of a pair. Off with the panel, off with the sticker. Some vehicles never had
 * a panel there: it is on the frame then, says null, and stays on
 */
export function heldBy(m: CarModel, spot: Spot): (PanelId | null)[] {
  const d = new Damage(DEFAULT_LOADOUT, m);
  return OUTER[spot].map((ps) => ps.find((p) => d.attached(p)) ?? null);
}
/** how much of a sticker is still there to be read, 0 to 1 */
export function showing(m: CarModel, d: Damage, spot: Spot) { const on = heldBy(m, spot); return on.filter((p) => !p || d.attached(p)).length / on.length; }
