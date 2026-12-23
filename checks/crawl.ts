import { crushYard, testYard } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { RACING_TANKS, TANKS } from '../src/sim/data';
import { World } from '../src/sim/world';

/**
 * Tracks at things too steep to roll up, from nearly a standstill, forwards and backwards, on hard ground and soft.
 * The tread has to pull it up wherever it touches, round the front and back as well as underneath, and still refuse a wall.
 *   node checks/go.mjs crawl
 */
interface Place { name: string; make: (soft?: number) => ReturnType<typeof testYard>; x: number; y: number; deg: number; from: number; climbs: boolean }
const PLACES: Place[] = [
  { name: 'steep end of the crush yard ramp', make: crushYard, x: -14, y: 0, deg: 180, from: 7, climbs: true },
  { name: 'the same at an angle', make: crushYard, x: -14, y: 0, deg: 150, from: 7, climbs: true },
  { name: 'over the test yard crest', make: testYard, x: 0, y: -34, deg: 90, from: 7, climbs: true },
  { name: 'sheer side of the crush yard ramp', make: crushYard, x: -16, y: 0, deg: 90, from: 7, climbs: false },
  { name: 'sheer side of the tall ramp', make: crushYard, x: 34, y: -25, deg: 90, from: 15, climbs: false },
  { name: 'the box in the test yard', make: testYard, x: 0, y: 0, deg: 90, from: 13, climbs: false },
];
let bad = 0;
for (const m of [...TANKS, ...RACING_TANKS]) for (const p of PLACES) {
  const said: string[] = [];
  for (const soft of [0, 1]) for (const back of [false, true]) {
    const a = (p.deg * Math.PI) / 180, w = new World(p.make(soft), 'sandbox', 5);
    const c = new Car(m, 'Tank', '#fff', 1, { x: p.x - Math.cos(a) * p.from, y: p.y - Math.sin(a) * p.from }, back ? a + Math.PI : a);
    w.cars.push(c);
    w.stand();
    let past = 0, over = false;
    for (let i = 0; i < 540 && !past; i++) {
      w.step(1 / 60, new Map([[c.id, { throttle: back ? 0 : 1, brake: back ? 1 : 0, steer: 0, handbrake: false }]]));
      w.events = [];
      over ||= c.rig.upright < 0.3;
      if ((c.pos.x - p.x) * Math.cos(a) + (c.pos.y - p.y) * Math.sin(a) > 1) past = i / 60;
    }
    const ok = !!past === p.climbs && !over;
    if (!ok) bad++;
    said.push(`${soft ? 'soft' : 'hard'} ${back ? 'backwards' : 'forwards'} ${past ? `over in ${past.toFixed(1)} s` : 'stopped'}${over ? ', rolled over' : ''}${ok ? '' : ' WRONG'}`);
  }
  console.log(`${m.name}, ${p.name}: ${said.join(', ')}`);
}
console.log(bad ? `${bad} wrong` : 'all as they should be');
process.exitCode = bad ? 1 : 0;
