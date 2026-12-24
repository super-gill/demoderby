import { WALLS } from '../../sim/damage';
import type { Car } from '../../sim/car';
import type { Pattern, Spot, Sticker } from '../../sim/livery';
import type { SimEvent, World } from '../../sim/world';
import type { Discipline } from './leagues';

/**
 * People who pay to have their name on something that is about to be driven into something else. None of them is anybody real.
 * Each pays for one thing, wants so much of it over so many events, and only pays while the sticker is there to be read.
 */

/** everything any of them would pay for, counted while the player drives */
export interface Tally {
  /** cars hit, hard */ hits: number;
  /** events seen through to the end */ home: number;
  /** caravan walls still up at the end */ walls: number;
  /** s off the ground, in jumps worth the name */ air: number;
  /** times into water */ pools: number;
  /** cars flattened */ flats: number;
  /** s going sideways */ slide: number;
  /** finishes in the first three */ podium: number;
}
export const nothing = (): Tally => ({ hits: 0, home: 0, walls: 0, air: 0, pools: 0, flats: 0, slide: 0, podium: 0 });

export interface Sponsor {
  /** also what it is saved as, so never change one */
  id: string;
  sticker: Sticker;
  /** what they pay for, and what one of those is called, and more than one */
  wants: keyof Tally; says: string; one: string; many: string;
  /** £ for each in a Local league, how many they will pay for in one event, and what they want over a whole deal */
  rate: number; most: number; target: number;
  /** £ on top for getting there */
  bonus: number;
  /** they only know people in these. Left out, they know everybody */
  knows?: Discipline[];
  /** and only from this league of it up */
  from?: number;
}
const sponsor = (id: string, name: string, line: string, icon: Sticker['icon'], paper: string, ink: string, rest: Omit<Sponsor, 'id' | 'sticker'>): Sponsor => ({ id, sticker: { id, name, line, icon, paper, ink }, ...rest });
export const SPONSORS: Sponsor[] = [
  sponsor('oil', "SLIPP'S OIL", 'GOES EVERYWHERE', 'drop', '#17171a', '#ffd23a', { wants: 'home', says: 'Get to the end of things. Nobody buys oil from somebody at the side of the road.', one: 'event finished', many: 'events finished', rate: 25, most: 6, target: 6, bonus: 120 }),
  sponsor('pies', "GRISTLE'S PIES", 'MOSTLY MEAT', 'pie', '#9c2f1c', '#fff3d0', { wants: 'hits', says: 'Hit other cars, hard. It is the crunch that people remember.', one: 'big hit', many: 'big hits', rate: 6, most: 25, target: 24, bonus: 150 }),
  sponsor('carpets', "COLIN'S CARPETS", 'WE LAY ANYTHING', 'carpet', '#6b2f7a', '#ffe9a8', { wants: 'slide', says: 'Go sideways. Colin likes to see a floor being used.', one: 'second sideways', many: 'seconds sideways', rate: 4, most: 40, target: 36, bonus: 150 }),
  sponsor('cups', 'GRIMSDITCH', 'TROPHIES & KEYS CUT', 'cup', '#e9dfc4', '#7a1f1f', { wants: 'podium', says: 'Come in the first three. They have a van full of cups and nowhere to put them.', one: 'top three', many: 'top threes', rate: 60, most: 4, target: 3, bonus: 200 }),
  sponsor('nan', "NAN'S CARAVAN", 'INSURANCE', 'caravan', '#f7d3dd', '#5a2a63', { wants: 'walls', says: 'Bring your caravan home with its walls on. Nan has paid out enough already.', one: 'wall still up', many: 'walls still up', rate: 14, most: 24, target: 22, bonus: 250, knows: ['caravans'] }),
  sponsor('ladders', 'WOBBLY LADDERS', 'UP TO YOU', 'ladder', '#f2c230', '#1d2a44', { wants: 'air', says: 'Get off the ground, and stay off it for as long as you can.', one: 'second in the air', many: 'seconds in the air', rate: 7, most: 25, target: 36, bonus: 180, knows: ['offroad', 'monsters', 'tanks'] }),
  sponsor('dog', 'DAMP DOG', 'SHAMPOO', 'paw', '#a8e0ec', '#123c5a', { wants: 'pools', says: 'Go through water, and come out worse.', one: 'splash', many: 'splashes', rate: 12, most: 12, target: 14, bonus: 180, knows: ['offroad', 'monsters', 'tanks'], from: 2 }),
  sponsor('burgers', "BARRY'S BURGERS", 'FLAT AND PROUD', 'burger', '#d8452a', '#ffe08a', { wants: 'flats', says: 'Flatten cars. As thin as his patties, or thinner.', one: 'car flattened', many: 'cars flattened', rate: 6, most: 25, target: 18, bonus: 180, knows: ['monsters', 'tanks'] }),
];
export const sponsorOf = (id: string) => SPONSORS.find((s) => s.id === id);

/** how many events a deal goes on for */
export const TERM = 6;
/** weeks before somebody who was let down will talk again */
export const SULK = 4;
/** what the same thing is worth where more people are watching, by league */
const CROWD = [1, 2, 4, 8];
/** how far a sponsor who keeps getting what they want can be talked up, and by how much each time */
export const KEEN = 3, MORE = 0.4, HARDER = 0.2;
/** the big one is worth double, and the first thing to come off */
export const SPOTS: { id: Spot; name: string; pays: number; says: string }[] = [
  { id: 'bonnet', name: 'BONNET', pays: 2, says: 'Pays double, and is the first thing to come off' },
  { id: 'sides', name: 'DOORS', pays: 1, says: 'One each side, for half the money each' },
  { id: 'tail', name: 'TAIL', pays: 1, says: 'Across the back, for whoever is behind you' },
];
export const paysFor = (spot: Spot) => SPOTS.find((s) => s.id === spot)!.pays;

/** one that has been signed */
export interface Deal { id: string; spot: Spot; /** events left */ left: number; /** what they have had of what they want */ got: number; /** how many deals they have been happy with before this */ keen: number }
export const rateOf = (s: Sponsor, keen: number, tier: number) => s.rate * (1 + MORE * keen) * CROWD[tier];
export const targetOf = (s: Sponsor, keen: number) => Math.round(s.target * (1 + HARDER * keen));
export const bonusOf = (s: Sponsor, keen: number, tier: number) => Math.round((s.bonus * (1 + MORE * keen) * CROWD[tier]) / 10) * 10;
export const amount = (s: Sponsor, n: number) => { const q = Number.isInteger(n) ? String(n) : n.toFixed(1); return `${q} ${n === 1 ? s.one : s.many}`; };

/** what one of them made of an event */
/** `on`: how much of the sticker came home */
export interface Paid { id: string; /** of what they pay for */ n: number; paid: number; /** the sticker did not come home, or not all of it */ off?: number; /** how the deal ended, if it has */ ended?: 'happy' | 'gone'; bonus?: number }

/** m/s: what counts as a hit. s: what counts as a jump, and how long before the same water counts again */
const HARD = 5, HOP = 0.35, DRY = 1.5;
/** keeps the tally while an event is on. Asked once a frame, with everything that has happened since the last time */
export class Watcher {
  private time = -1; private dry = 99; private air = 0; private last = new Map<number, number>();
  constructor(private tally: Tally) {}
  see(w: World, me: Car, events: SimEvent[]) {
    const t = this.tally, dt = this.time < 0 ? 0 : Math.max(0, w.time - this.time);
    this.time = w.time;
    if (w.countdown > 0 || me.wrecked) return;
    for (const e of events) {
      if (e.t === 'impact' && e.b >= 0 && e.s > HARD && (e.a === me.id || e.b === me.id)) {
        const other = e.a === me.id ? e.b : e.a, was = this.last.get(other) ?? -9;
        // (what is on the back does not count, and nor does the same crash twice)
        if (w.car(other)?.owner !== me && w.time - was > 1) { t.hits++; this.last.set(other, w.time); }
      }
      if (e.t === 'flat' && e.by === me.id) t.flats++;
    }
    if (!dt) return;
    if (me.air > 0) this.air = me.air; else { if (this.air > HOP) t.air += this.air; this.air = 0; }
    if (me.rig.soak) { if (this.dry > DRY) t.pools++; this.dry = 0; } else this.dry += dt;
    const speed = Math.hypot(me.vel.x, me.vel.y), off = Math.abs(Math.atan2(Math.sin(Math.atan2(me.vel.y, me.vel.x) - me.angle), Math.cos(Math.atan2(me.vel.y, me.vel.x) - me.angle)));
    if (speed > 5 && !me.air && off > 0.3 && off < 1.9) t.slide += dt;
  }
  /** it is over. `place` is where they came, if anybody was counting */
  end(me: Car, van: Car | null, place: number) {
    const t = this.tally;
    if (me.left) return;
    if (!me.wrecked) t.home++;
    if (place <= 3) t.podium++;
    if (van) t.walls += WALLS.filter((p) => van.damage.attached(p)).length;
  }
}

/** how the player has everything of theirs done up */
export interface Team { name: string; number: number; trim: string; pattern: Pattern }
export const PATTERNS: { id: Pattern; name: string }[] = [{ id: 'none', name: 'PLAIN' }, { id: 'stripes', name: 'STRIPES' }, { id: 'flash', name: 'FLASH' }, { id: 'checks', name: 'CHECKS' }];
export const TRIMS = ['#f4f0e6', '#17171a', '#ffd23a', '#d8452a', '#2f6fb0', '#3f9a4e', '#ef8a2c', '#e87aa8'];
export const LONGEST = 16;
export const freshTeam = (): Team => ({ name: '', number: 7, trim: TRIMS[0], pattern: 'none' });
/** whatever was typed, as it can go on the side of something */
export const teamName = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9 '!?&.-]/g, '').replace(/\s+/g, ' ').trimStart().slice(0, LONGEST);
export function goodTeam(t: Partial<Team> | undefined): Team {
  const f = freshTeam(), n = Math.round(Number(t?.number));
  return { name: teamName(t?.name).trim(), number: n >= 1 && n <= 99 ? n : f.number, trim: TRIMS.includes(t?.trim ?? '') ? t!.trim! : f.trim, pattern: PATTERNS.some((p) => p.id === t?.pattern) ? t!.pattern! : f.pattern };
}
/** their own name, for the doors when nobody has paid to be there */
export const ownSticker = (t: Team): Sticker | undefined => (t.name ? { id: 'team', name: t.name, ink: t.trim === '#17171a' ? '#f4f0e6' : '#17171a', paper: t.trim } : undefined);
