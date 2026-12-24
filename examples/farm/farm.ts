import { Car, type CarModel, type Construction, type ControlInput, Engine, type Ground, Rng, SKINS, Terrain, boundsOf, clamp, fence, pool, roundedRect } from '../../src/sim/engine';

/*
 * A farm: get a trailer of hay from the stack to the barn, over a hill and through a stream, without shaking the bales off.
 * It has nothing to do with the game. It is here to show, and to have checked, that the engine works for something else, so the
 * engine is the only thing it may import (`node checks/go.mjs engine`).
 */

const PAINTED = { shoulder: 0.06, tailDrop: 0, cabinInset: 0.08, rakeFront: 0.1, rakeRear: 0.05, tumble: 0.05, doorFrom: 0, grille: 0.5, bumper: 'black' } as const;

const TRACTOR: CarModel = {
  ...PAINTED, id: 'tractor', cls: 'tractor', name: 'Tractor', blurb: '',
  length: 3.6, width: 1.5, rideHeight: 0.6, bodyHeight: 0.6, noseDrop: 0.05, cabinFront: -0.2, cabinRear: -1.5, cabinHeight: 1, wheelRadius: 0.75,
  // small wheels at the front, big ones at the back
  pairs: [{ y: 0.75, radius: 0.48, width: 0.3 }, { y: 0.85, radius: 0.75, width: 0.5 }],
  build: 'ladder', gauge: 1.6, hitch: { x: -1.95, z: 0.55 },
  handling: {
    mass: 3200, wheelbase: 2.2, cgFront: 0.4, cgHeight: 0.85, enginePower: 75, maxDriveForce: 26000, reverseForce: 14000, brakeForce: 24000, drag: 30, rolling: 500, drive: 'AWD', diffRear: 0.6,
    steerMax: 0.75, steerHighSpeed: 0.5, gripFront: 1.05, gripRear: 1.1, rollGain: 2, rollFreq: 2, pitchGain: 1.5, pitchFreq: 2, restitution: 0.1,
  },
};

/** the engine has no such thing as a hay cart, so this says how one is made */
const TIMBER: Construction = { name: 'Planks on a girder', strength: { nose: 1.2, middle: 1.4, tail: 1.2, roof: 1 }, skin: SKINS.steel };
const HAY_CART: CarModel = {
  ...PAINTED, id: 'cart', cls: 'cart', name: 'Hay cart', blurb: '',
  length: 4.4, width: 2.1, rideHeight: 0.6, bodyHeight: 0.35, noseDrop: 0, cabinFront: 2, cabinRear: -2, cabinHeight: 0.9, wheelRadius: 0.45,
  build: TIMBER,
  trailer: { bar: 1.1, high: 0.55, axles: [0.35, -0.75], holds: 200000, swing: 1.3, tilt: 0.5, rub: 40, overrun: 4, aboard: [] },
  handling: {
    mass: 1900, enginePower: 0, maxDriveForce: 0, reverseForce: 0, brakeForce: 14000, drag: 3, rolling: 200, cgHeight: 0.95, gripFront: 0.95, gripRear: 0.95, steerMax: 0, counterSteer: 0,
    rollGain: 3, rollFreq: 1.8, pitchFreq: 1.8, restitution: 0.05,
  },
};

const EDGE = roundedRect(150, 90, 10);
export const BOUNDS = boundsOf(EDGE);
export const BARN = { x: 58, y: -26, r: 7 };
/** the way there: out of the yard, over the hill, through the ford and round to the barn */
export const ROUTE = [{ x: -40, y: 24 }, { x: -22, y: 14 }, { x: -8, y: 6 }, { x: 6, y: 4 }, { x: 28, y: 6 }, { x: 40, y: 2 }, { x: 48, y: -10 }, { x: 54, y: -20 }, { x: BARN.x, y: BARN.y }];

/** the stream wanders across from one side to the other */
const stream = (y: number) => 24 + 3 * Math.sin(y * 0.09);
function field(): Ground {
  const height = (x: number, y: number) => {
    const edge = clamp(Math.min(75 - Math.abs(x), 45 - Math.abs(y)) / 14, 0, 1), up = edge * edge * (3 - 2 * edge);
    const hill = 4.2 * Math.exp(-((x + 12) ** 2 / 260 + (y - 8) ** 2 / 420)), roll = 0.25 * Math.sin(x * 0.17 + Math.sin(y * 0.12)) * Math.cos(y * 0.15);
    // and has cut itself a bed
    return up * Math.max(0, 1.3 + hill + roll - 0.85 * Math.exp(-(((x - stream(y)) / 3) ** 2)));
  };
  const banks = [-1, 1].flatMap((side) => Array.from({ length: 17 }, (_, i) => { const y = side * (i * 4 - 32); return { x: stream(y) + side * 5, y }; }));
  return {
    surfaceGrip: 0.8,
    walls: [...fence(EDGE, true, 1), ...fence([{ x: -66, y: 30 }, { x: -58, y: 30 }, { x: -58, y: 35 }, { x: -66, y: 35 }], false, 3)],
    posts: [{ p: { x: 2, y: -14 }, r: 0.6, kind: 'rock' }, { p: { x: -30, y: -10 }, r: 0.6, kind: 'rock' }, { p: { x: 44, y: 22 }, r: 0.6, kind: 'rock' }],
    terrain: new Terrain(BOUNDS.minX, BOUNDS.minY, 151, 91, 1, height),
    pools: [pool('water', banks, 0.95)],
  };
}

/** the farm's own events, sent along with the engine's */
export type FarmEvent = { t: 'bale'; x: number; y: number } | { t: 'delivered'; bales: number };

export class Farm extends Engine<Ground, FarmEvent> {
  tractor = new Car(TRACTOR, 'Tractor', '#3d7a35', 1, { x: -52, y: 24 }, 0);
  cart = new Car(HAY_CART, 'Cart', '#9a6b3c', 2, { x: -58, y: 24 }, 0);
  bales = 12;
  dropped: { x: number; y: number }[] = [];
  delivered = false;
  private loose = 0;
  private luck = new Rng(3);

  constructor() {
    super(field());
    this.cars.push(this.tractor, this.cart);
    this.hook(this.tractor, this.cart);
    this.stand();
  }

  tick(dt: number, driver: ControlInput) {
    this.step(dt, new Map([[this.tractor.id, driver]]));
    // sideways pull, and leaning over, work the bales loose
    const c = this.cart, thrown = Math.abs(c.aLat) / 9.81 + Math.max(0, 0.97 - c.rig.upright) * 4;
    this.loose = Math.max(0, this.loose + (thrown - 0.35) * dt * 3);
    if (this.bales && this.loose > 1) {
      this.loose = 0; this.bales--;
      const p = c.toWorld((this.luck.next() - 0.5) * 3, c.aLat > 0 ? -1.8 : 1.8);
      this.dropped.push(p); this.events.push({ t: 'bale', ...p });
    }
    if (!this.delivered && c.speed < 0.5 && Math.hypot(c.pos.x - BARN.x, c.pos.y - BARN.y) < BARN.r + 3) { this.delivered = true; this.events.push({ t: 'delivered', bales: this.bales }); }
  }
}

/** Somebody who knows the way. `pace` is how fast they take it, m/s */
export function farmhand(pace = 6) {
  let next = 0;
  return (f: Farm): ControlInput => {
    const c = f.tractor, last = next === ROUTE.length - 1;
    if (!last && Math.hypot(ROUTE[next].x - c.pos.x, ROUTE[next].y - c.pos.y) < 6) next++;
    const l = c.toLocal(ROUTE[next]), there = last && Math.hypot(l.x, l.y) < 4, want = there ? 0 : pace;
    const ahead = c.vel.x * c.forward.x + c.vel.y * c.forward.y;
    return { throttle: want ? clamp((want - ahead) * 0.6, 0, 1) : 0, brake: ahead > want + 1 || (there && ahead > 0.3) ? 0.6 : 0, steer: there ? 0 : clamp(Math.atan2(l.y, l.x) * 1.6, -1, 1), handbrake: there && ahead < 0.5 };
  };
}
