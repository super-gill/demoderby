import type { CarModel } from './data';
import type { Loadout } from './damage';
import { clamp } from './vec';

/**
 * How vehicles are put together. Every vehicle has one construction, and every kind of hit asks it the same question:
 * how much does the structure take, just there, before it bends? Crashes, things landing on it, rolls onto its own
 * roof and hard landings all read these numbers and nothing else.
 */

/** Parts of a vehicle that are not equally strong */
export type Part = 'nose' | 'middle' | 'tail' | 'roof';

/** What the outside is made of. In a road car the shell is the structure; over a frame of tubes it is only a cover */
export interface Skin {
  /** how much it takes to dent, against a road car's steel */
  hold: number;
  /** how much it takes to pull a panel off its fixings, against the same */
  fixings: number;
}
export const SKINS = {
  steel: { hold: 1, fixings: 1 },
  /** one-piece show bodywork on a monster truck */
  fibreglass: { hold: 1.6, fixings: 0.35 },
  /** thicker panels bolted to the tubes, as on desert racers and buggies */
  composite: { hold: 1.9, fixings: 1.2 },
  /** thick plate, with what hangs on the outside of it bolted through */
  armour: { hold: 9, fixings: 3 },
  /** thin aluminium on a stick frame, stapled together */
  board: { hold: 0.2, fixings: 0.3 },
} satisfies Record<string, Skin>;

/** What being a frame of stiff tubes with bodywork over it changes about how a vehicle touches things */
export interface Tubes {
  /** m of bodywork that squashes and springs back when it comes down on something, and how hard it pushes while it does, m/s2 */
  skin: number; give: number;
  /** grip of the bodywork against the ground: smooth tubes and panels slide where torn sheet metal digs in */
  slide: number;
}

export interface Construction {
  name: string;
  /**
   * Strength of each part for the vehicle's own weight, a plain road car's middle being about 1. Two vehicles built the
   * same way hurt each other the same whatever they weigh; a heavier one hurts a lighter one more, and is hurt less.
   */
  strength: Record<Part, number>;
  skin: Skin;
  /** the outside stands over something that does not fold: how far it can be pushed in before it meets that, as a share of what an ordinary car's would fold */
  stiff?: number;
  tubes?: Tubes;
  /** a box of thin walls stood on a flat chassis, with nothing inside holding it up: whatever drives into it goes through, and with the walls gone there is only the chassis left */
  hollow?: boolean;
}
const TUBES: Tubes = { skin: 0.15, give: 260, slide: 0.35 };

export const CONSTRUCTIONS = {
  /** road car: the shell is the structure. Ends made to fold, a stiff cell round the driver */
  unibody: { name: 'Unibody', strength: { nose: 0.95, middle: 1.05, tail: 0.93, roof: 1 }, skin: SKINS.steel },
  /** body bolted to two steel rails: tough end to end, but the cab only sits on top */
  ladder: { name: 'Ladder chassis', strength: { nose: 1.15, middle: 1.05, tail: 1.15, roof: 0.9 }, skin: SKINS.steel },
  /** a light skeleton of thin posts and a great deal of weight for it to hold up */
  coach: { name: 'Coach frame', strength: { nose: 0.52, middle: 0.52, tail: 0.5, roof: 0.2 }, skin: SKINS.steel },
  /** tubes all round under a show body: a brick in a plastic shell */
  monster: { name: 'Tubular chassis, plastic shell', strength: { nose: 2.6, middle: 3, tail: 2.6, roof: 3 }, skin: SKINS.fibreglass, stiff: 0.35, tubes: TUBES },
  /** the same idea, smaller, with panels that are worth something: trophy trucks, truggies, buggies */
  tubular: { name: 'Tubular chassis', strength: { nose: 2.3, middle: 2.8, tail: 2.3, roof: 2.8 }, skin: SKINS.composite, stiff: 0.35, tubes: TUBES },
  /** a box of thick welded plate that is its own frame, thickest where it faces what it is driven at and thinnest on top */
  hull: { name: 'Armoured hull', strength: { nose: 6, middle: 4.5, tail: 3.5, roof: 3.5 }, skin: SKINS.armour, stiff: 0.12 },
  /** one moulded tub of glass fibre with foam in it, and a fat skirt all the way round to bounce off things with */
  tub: { name: 'Moulded tub', strength: { nose: 3, middle: 3, tail: 2.6, roof: 1.6 }, skin: SKINS.fibreglass },
  /** caravans: a light steel frame with a wooden box on it, held together by habit */
  caravan: { name: 'Plywood box on a chassis', strength: { nose: 0.2, middle: 0.16, tail: 0.18, roof: 0.1 }, skin: SKINS.board, hollow: true },
} satisfies Record<string, Construction>;
export type Build = keyof typeof CONSTRUCTIONS;
export const constructionOf = (m: CarModel): Construction => CONSTRUCTIONS[m.build];

/** What gets welded or bolted in before an event, as extra strength for each part */
function reinforcement(l: Loadout): Record<Part, number> {
  const r = { nose: 1, middle: 1, tail: 1, roof: 1 };
  if (l.cage !== 'none') {
    // tubes round the driver, tied into the shell, so the ends have something firmer behind them too
    const full = l.cage === 'full';
    r.middle *= full ? 1.7 : 1.3; r.roof *= full ? 2 : 1.5;
    r.nose *= full ? 1.45 : 1.2; r.tail *= full ? 1.45 : 1.2;
  }
  if (l.plating === 'doors') r.middle *= 1.3;
  if (l.plating === 'full') {
    // a skeleton on the outside: rails from end to end. It does little for the roof
    r.nose *= 1.4; r.tail *= 1.4; r.middle *= 1.5; r.roof *= 1.1;
  }
  if (l.stripped) r.middle *= 0.92;
  return r;
}

/** The strength of one vehicle as it stands: its construction, the thickness of its metal, and what has been added to it. */
export class Structure {
  readonly part: Record<Part, number>;
  readonly skin: Skin;
  readonly stiff?: number;
  readonly tubes?: Tubes;
  readonly hollow: boolean;
  constructor(m: CarModel, l: Loadout) {
    const c = constructionOf(m), r = reinforcement(l), g = m.gauge ?? 1;
    this.part = { nose: c.strength.nose * r.nose * g, middle: c.strength.middle * r.middle * g, tail: c.strength.tail * r.tail * g, roof: c.strength.roof * r.roof * g };
    this.skin = c.skin;
    this.stiff = c.stiff;
    this.tubes = c.tubes;
    this.hollow = !!c.hollow;
    this.weight = (m.handling.mass ?? 1500) * 9.81;
  }
  /** N */
  readonly weight: number;

  /** strength at a point of the outline, as a share of its half length from the middle: the cell gives way to the ends over a little distance */
  side(share: number) {
    const { nose, middle, tail } = this.part, k = clamp((Math.abs(share) - 0.45) / 0.3, 0, 1);
    return middle + ((share > 0 ? nose : tail) - middle) * k;
  }
  /** how much it takes to dent the outside there. A road car's skin is its structure */
  dent(share: number) { return this.tubes ? this.skin.hold : this.side(share); }

  /** share of the cab's height that rolling onto its own roof never takes: the stronger the roof, the more */
  get keeps() { return clamp(1 - 0.45 / this.part.roof, 0.45, 0.85); }
  /** weight on one spot that the cab holds before it starts to fold, and the same for its flank when it lies on the other one, and for the body below the cab, N */
  get cabHolds() { return ROOF * this.weight * this.part.roof; }
  get sideHolds() { return ROOF * this.weight * this.part.middle; }
  get bodyHolds() { return BODY * this.weight * this.part.middle; }
}
/** what one spot of a plain road car carries, in its own weights */
const ROOF = 0.37, BODY = 0.42;

/**
 * How hard a vehicle takes a hit from another: 1 between equal weights, more from something heavier, less from
 * something lighter. Both are pushed equally hard, so the lighter one's speed changes more.
 */
export const heft = (mine: number, theirs: number) => clamp(Math.pow((2 * theirs) / (mine + theirs), 1.3), 0.15, 2.3);
