import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, RACING_TANKS, TANKS } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Tracks with something under the belly: set down across a car at every sort of angle and offset, then driven straight
 * ahead, and back if that does not do it. Joined as they are, both tracks have to turn at the same speed whatever each
 * of them is resting on. How far apart they are, and how often it gets itself off. node checks/go.mjs beached [part of its name] [part of a car's name]
 */
const only = (process.argv[2] ?? '').toLowerCase(), car = (process.argv[3] ?? '').toLowerCase();
for (const m of [...RACING_TANKS, ...TANKS] as CarModel[]) if (m.name.toLowerCase().includes(only)) for (const under of CAR_MODELS.filter((q) => (car ? q.name.toLowerCase().includes(car) : ['longhorn', 'pip', 'ox'].includes(q.name.toLowerCase())))) {
  let off = 0, first = 0, runs = 0, apart = 0, worst = 0, samples = 0; const stuck: string[] = [];
  for (const angle of [0, 0.4, 0.8, 1.2, 1.57]) for (const x of [-1.5, 0, 1.5]) for (const y of [0, 0.5, 1, 1.5]) {
    const w = new World(openGround(), 'sandbox', 5), wreck = new Car(under, 'Wreck', '#393', 2, { x: 0, y: 0 }, angle), c = new Car(m, 'You', '#fff', 1, { x, y }, 0);
    c.isPlayer = true; w.cars.push(wreck, c); w.stand(); c.rig.body.p[2] += 1.6;
    let out = 0;
    for (let i = 0; i < 11 * 60 && !out; i++) {
      const t = i / 60 - 1.5, back = t > 5;
      w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: t > 0 && !back ? 1 : 0, brake: back ? 1 : 0 }], [wreck.id, { ...NO_INPUT, handbrake: true }]])); w.events = [];
      if (t > 0.4) { const d = Math.abs(c.rig.gear.tread[0] - c.rig.gear.tread[1]); if (c.speed < 1.5) { apart += d; samples++; worst = Math.max(worst, d); } }
      if (t > 0 && Math.hypot(c.pos.x - wreck.pos.x, c.pos.y - wreck.pos.y) > 5.5) { out = t; if (!back) first++; }
    }
    runs++; if (out) off++; else stuck.push(`${angle}/${x}/${y}`);
  }
  console.log(`${m.name} on ${under.name}: off it ${off} of ${runs} (${first} without reversing); while going nowhere, tracks ${(apart / (samples || 1)).toFixed(1)} m/s apart, ${worst.toFixed(1)} at most${stuck.length ? `; stuck at ${stuck.join(' ')}` : ''}`);
}
