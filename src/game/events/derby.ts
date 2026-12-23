import { bowl } from '../../sim/arena';
import { DerbyProfile } from '../ai/derby';
import { EventDef, WHITE, YELLOW } from './event';
import { lastStandingResults } from './results';

/** Last one running, wherever it is held */
export const DERBY = {
  mode: 'lcs', rivals: { count: 7 }, ai: DerbyProfile, spectate: true, lineUp: 'facing',
  hint: (me) => (me.wrecked ? 'You are out. Spectating. Esc for menu' : 'R flips it upright once it stops · Esc menu · M mute'),
  intro: ({ say }) => { say.push('LAST ONE RUNNING WINS', YELLOW); say.push('Go a minute without hitting anybody and you are out', WHITE); },
  results: lastStandingResults,
} satisfies Partial<EventDef>;
export const PIT: EventDef = { ...DERBY, id: 'pit', label: 'THE PIT: LAST CAR STANDING', arena: () => bowl(1) };
