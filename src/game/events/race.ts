import { CARAVAN, CarModel } from '../../sim/data';
import { Figure8Profile, RaceProfile } from '../ai/race';
import { RoughProfile } from '../ai/rough';
import { EventDef, WHITE, YELLOW } from './event';
import { EIGHT, OVAL_TRACK, Place } from './places';
import { caravanResults, raceResults } from './results';

/** how good each rival is on a long course, quickest first */
const SKILL = [0.95, 0.8, 0.6, 0.4, 0.2];

/** First home over so many laps. Laps aim for two to three minutes on a track, about five on a long course */
export function race(at: Place): EventDef {
  const track: EventDef = {
    id: 'race', label: `RACE: ${at.title}`, mode: 'track', arena: at.arena, laps: at.laps, rivals: { count: 7 }, ai: at.crosses ? Figure8Profile : RaceProfile, aiFor: (m) => (m.monster?.tracks ? RoughProfile : undefined), reset: 'track', spectate: true,
    hint: 'R back on track · T tune · Z/X zoom · Esc menu',
    intro: ({ w, say }) => say.push(`${w.arena.name.toUpperCase()}: ${w.raceLaps} LAPS. GO ON GREEN`, WHITE),
    results: raceResults,
  };
  return !at.chase ? track : {
    ...track, chase: true, ai: RoughProfile,
    // the quickest line up at the front, with you in the middle of them
    rivals: { count: SKILL.length, driver: (i) => ({ skill: SKILL[i] }), playerSlot: 3 },
    // it is a long course: once you are home there is no waiting for the last of them
    tick: ({ w, me }) => { if (me.finished && w.time - me.finishTime > 5) w.finished = true; },
  };
}

/** s for a missing wall, where they count them */
export const FINE = 5;

/** The same, towing: bring your caravan home, or whatever is left of it. Lose it and you can go on, but behind everyone who has not. `fine` is s on your time for every wall that is missing */
export const caravanRace = (at: Place, tow: CarModel = CARAVAN, fine = 0): EventDef => ({
  ...race(at), id: 'caravans', label: `CARAVAN RACE: ${at.title}`, laps: at.towLaps ?? at.laps, tow, chase: true, results: caravanResults,
  rivals: { count: 5, driver: (i) => ({ aggression: [0.95, 0.6, 0.9, 0.7, 0.85][i], caution: [0.1, 0.4, 0.2, 0.3, 0.15][i] }) },
  hint: 'R back on track · T tune · Esc menu',
  setup: ({ w }) => { w.mustTow = true; w.fine = fine; },
  intro: ({ w, say }) => {
    say.push(`CARAVAN RACE: ${w.raceLaps} LAPS. ${fine ? 'BRING ALL OF IT HOME' : 'THE CHASSIS IS ENOUGH, BUT BRING IT HOME'}`, WHITE);
    say.push(fine ? `Every wall you lose is ${fine} seconds on your time` : 'Lose the hitch and you rank behind everyone still towing', YELLOW);
  },
});

export const OVAL = race(OVAL_TRACK), FIGURE8 = race(EIGHT), CARAVAN_OVAL = caravanRace(OVAL_TRACK);
