import { bowl } from '../../sim/arena';
import { CARAVAN, CarModel } from '../../sim/data';
import { DerbyProfile } from '../ai/derby';
import { EventDef, WHITE, YELLOW } from './event';
import type { Place } from './places';
import { lastStandingResults, rankLcs } from './results';

/** Last one running, wherever it is held */
export const DERBY = {
  mode: 'lcs', rivals: { count: 7 }, ai: DerbyProfile, spectate: true, lineUp: 'facing',
  hint: (me) => (me.wrecked ? 'You are out. Spectating. Esc for menu' : 'R flips it upright once it stops · Esc menu · M mute'),
  intro: ({ say }) => { say.push('LAST ONE RUNNING WINS', YELLOW); say.push('Go a minute without hitting anybody and you are out', WHITE); },
  results: lastStandingResults,
} satisfies Partial<EventDef>;
export const PIT: EventDef = { ...DERBY, id: 'pit', label: 'THE PIT: LAST CAR STANDING', arena: () => bowl(1) };

/** what a coupling holds in a derby, of what it does on the road: they have been in a few */
const LOOSE = 0.5;

/** The same with something on the back, and out the moment it is lost. Nobody has to keep the walls on */
export const caravanDerby = (at: Place, tow: CarModel = CARAVAN): EventDef => ({
  ...DERBY, id: 'caravanderby', label: `CARAVAN DERBY: ${at.title}`, arena: at.arena, chase: at.chase, tow: { ...tow, trailer: { ...tow.trailer!, holds: tow.trailer!.holds * LOOSE } },
  setup: ({ w }) => { w.mustTow = true; },
  intro: ({ say }) => { say.push('LAST ONE STILL TOWING WINS', YELLOW); say.push('Lose your caravan and you are out. Go for theirs', WHITE); },
  results: (run) => { const r = lastStandingResults(run), won = rankLcs(run.w)[0].isPlayer; return won ? { ...r, title: 'LAST ONE TOWING!' } : r; },
});

/** For things that do not break: two minutes of it, and whoever has hit hardest wins */
export const TANK_DERBY: EventDef = {
  ...PIT, id: 'tankpit', label: 'THE PIT: TWO MINUTES', timeLimit: () => 120,
  intro: ({ say }) => { say.push('TWO MINUTES. POINTS FOR HITTING PEOPLE', YELLOW); say.push('Go a minute without hitting anybody and you are out', WHITE); },
};
