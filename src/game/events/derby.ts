import { bowl } from '../../sim/arena';
import { MONSTER_TRUCK } from '../../sim/data';
import { DerbyProfile } from '../ai/derby';
import type { EventDef } from './event';
import { lastStandingResults } from './results';

export const PIT: EventDef = {
  id: 'pit', label: 'THE PIT: LAST CAR STANDING', mode: 'lcs', arena: () => bowl(1), rivals: { count: 7 }, ai: DerbyProfile, spectate: true,
  hint: (me) => (me.wrecked ? 'You are out. Spectating. Esc for menu' : 'R flips it upright once it stops · Esc menu · M mute'),
  results: lastStandingResults,
};
export const TRUCK_PIT: EventDef = { ...PIT, id: 'truckPit', label: 'TRUCK IN THE PIT', tone: 'practice', vehicle: MONSTER_TRUCK };
