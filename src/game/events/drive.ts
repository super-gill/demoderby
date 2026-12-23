import { DerbyProfile } from '../ai/derby';
import { EventDef, GREEN, YELLOW } from './event';
import type { Place } from './places';

/** Somewhere to drive about in: no rules, no end, and R makes it as new */
export function drive(at: Place, scrap: boolean): EventDef {
  // on a long course they would only ever be specks
  const rivals = scrap || at.chase ? undefined : { count: 5, driver: () => ({ aggression: 0.5 }), parked: true };
  return {
    id: 'drive', label: 'JUST DRIVE', mode: 'sandbox', ai: DerbyProfile, reset: 'repair', arena: at.arena, chase: at.chase, wreckedHint: 'Press R for a fresh one',
    rivals, one: scrap ? 'fresh' : rivals ? 'wake' : undefined,
    hint: `${at.chase ? 'R flip it upright, or back on course if stuck' : 'R repair or flip'}${scrap ? ' · 1 fresh cars' : rivals ? ' · 1 wake/park cars' : ''} · L diff · T tune · Esc menu`,
    intro: ({ say }) => {
      say.push(at.tip, YELLOW);
      if (rivals) say.push('Press 1 to wake the others', GREEN);
      if (at.chase) say.push('CHASE CAMERA: move the mouse to look around, V to change', GREEN);
    },
  };
}
