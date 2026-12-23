import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH } from '../src/sim/data';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Cars driven into the sides, corners and ends of other cars on level ground, and leant on them. Nothing may ride up:
 * wheels stay on the ground unless something really came down on top. And the other way about: treads have to go on
 * holding up a car dropped on a roof, and rolling a tall enough wheel up over one.
 * node checks/go.mjs climb [car]
 */
const only = process.argv[2] ?? 'all';
/** where the other car stands and points, how fast each is going, what the driver does with the wheel */
interface Meeting { name: string; at: (m: CarModel, o: CarModel) => { x: number; y: number; angle: number }; other: number; steer: number }
const MEETINGS: Meeting[] = [
  { name: 'leaning on its side', at: (m, o) => ({ x: 1, y: (m.width + o.width) / 2 + 0.15, angle: 0 }), other: 1, steer: 0.5 },
  { name: 'rubbing past, head on', at: (m, o) => ({ x: 9, y: (m.width + o.width) / 2 - 0.15, angle: Math.PI }), other: 0.7, steer: 0.1 },
  { name: 'into its flank', at: (m, o) => ({ x: m.length / 2 + 6, y: 0.4, angle: Math.PI / 2 }), other: 0, steer: 0 },
  { name: 'corner to corner', at: (m, o) => ({ x: m.length / 2 + o.length / 2 + 4, y: o.width * 0.7, angle: Math.PI - 0.5 }), other: 0.6, steer: 0 },
  { name: 'cutting across its nose', at: (m, o) => ({ x: 3, y: 4, angle: -0.7 }), other: 1, steer: 0.4 },
  { name: 'up its tail', at: (m, o) => ({ x: m.length / 2 + o.length / 2 + 3, y: 0.5, angle: 0.1 }), other: 0.2, steer: 0.2 },
];
let bad = 0;
for (const m of [...CAR_MODELS, DRIVEN_COACH]) {
  if (only !== 'all' && only !== m.id) continue;
  const worst = { rise: 0, lean: 0 }, where = { rise: '', lean: '' }, by: string[] = [];
  let runs = 0, up = 0, tipped = 0;
  for (const q of MEETINGS) {
    let mine = 0, most = 0;
    for (const o of [CAR_MODELS[0], CAR_MODELS[1], CAR_MODELS[4], CAR_MODELS[6]]) for (const v of [6, 12, 18]) {
      const w = new World(openGround(), 'sandbox', 5), a = new Car(m, 'A', '#fff', 1, { x: 0, y: 0 }, 0), s = q.at(m, o), b = new Car(o, 'B', '#fff', 2, s, s.angle);
      a.vel = { x: v, y: 0 }; b.vel = { x: Math.cos(s.angle) * v * q.other, y: Math.sin(s.angle) * v * q.other };
      w.cars.push(a, b); w.useRigs();
      let rise = 0, lean = 0, held = 0, longest = 0;
      for (let i = 0; i < 180; i++) {
        w.step(1 / 60, new Map([[a.id, { throttle: 1, brake: 0, steer: q.steer, handbrake: false }], [b.id, { throttle: q.other ? 0.6 : 0, brake: 0, steer: 0, handbrake: !q.other }]]));
        for (const c of w.cars) { rise = Math.max(rise, c.z); lean = Math.max(lean, Math.abs(c.roll) * 57.3); }
        // hopping off the ground from the blow is fair, staying up there is not
        held = w.cars.some((c) => c.z > 0.15) ? held + 1 / 60 : 0; longest = Math.max(longest, held);
      }
      const said = `${q.name} of ${o.name} at ${v} m/s`;
      runs++; if (longest > 0.6) { up++; mine++; } if (lean > 60) tipped++;
      most = Math.max(most, rise);
      if (rise > worst.rise) { worst.rise = rise; where.rise = said; }
      if (lean > worst.lean) { worst.lean = lean; where.lean = said; }
    }
    by.push(`${q.name} ${mine} (${most.toFixed(2)} m)`);
  }
  const ok = !up && !tipped;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${m.name}: ${up} of ${runs} rode up, ${tipped} went over. Highest ${worst.rise.toFixed(2)} m (${where.rise}), most lean ${worst.lean.toFixed(0)} (${where.lean})`);
  if (!ok) console.log(`       ${by.join(', ')}`);
}
// --- what treads must still do ---
const say = (ok: boolean, text: string) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${text}`); };
if (only === 'all') {
  for (const m of [CAR_MODELS[0], CAR_MODELS[1], CAR_MODELS[4]]) {
    const w = new World(openGround(), 'sandbox', 5), a = new Car(m, 'A', '#fff', 1, { x: 0, y: 0 }, 0), b = new Car(CAR_MODELS[1], 'B', '#fff', 2, { x: 0.3, y: 0 }, Math.PI / 2);
    w.cars.push(b, a); w.useRigs(); a.rig!.place(1.7);
    for (let i = 0; i < 120; i++) w.step(1 / 60, new Map([a, b].map((c) => [c.id, { throttle: 0, brake: 0, steer: 0, handbrake: true }])));
    say(a.z > 0.3, `${m.name} dropped on a roof stays up there: ${a.z.toFixed(2)} m`);
  }
  // an ordinary car on wheels as tall as a monster truck's
  const m = CAR_MODELS[1], tall: CarModel = { ...m, wheelRadius: 0.95, rideHeight: 1.6, handling: { ...m.handling, cgHeight: 1.3, drive: 'AWD', maxDriveForce: 14000 } };
  for (const [name, x, y, angle, steer] of [['nose first into a flank', 7, 0.3, Math.PI / 2, 0], ['leaning on its side', 1, m.width + 0.2, 0, 0.4]] as const) for (const v of [4, 8]) {
    const w = new World(openGround(), 'sandbox', 5), a = new Car(tall, 'A', '#fff', 1, { x: 0, y: 0 }, 0), b = new Car(CAR_MODELS[0], 'B', '#fff', 2, { x, y }, angle);
    w.cars.push(a, b); a.vel = { x: v, y: 0 }; if (steer) b.vel = { x: v, y: 0 }; w.useRigs();
    let rise = 0;
    for (let i = 0; i < 150; i++) { w.step(1 / 60, new Map([[a.id, { throttle: 0.7, brake: 0, steer, handbrake: false }], [b.id, { throttle: steer ? 0.7 : 0, brake: 0, steer: 0, handbrake: !steer }]])); rise = Math.max(rise, a.z); }
    say(steer ? rise < 0.3 : rise > 0.35, `Tall wheels ${name} at ${v} m/s: up ${rise.toFixed(2)} m, ${steer ? 'should stay down' : 'should climb'}`);
  }
}
process.exitCode = bad ? 1 : 0;
