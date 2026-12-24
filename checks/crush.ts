import { Car } from '../src/sim/car';
import { CAR_MODELS, MONSTER_TRUCK, RACING_TANKS, TANKS } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Big Doris driven at a parked car, power on: does she climb it and flatten it, or does
 * the car stop her or get stood on its side? From every angle, off centre, and at a car already on its side or roof.
 * node checks/go.mjs crush [car id] [list]
 * node checks/go.mjs crush beryl [car id] [list] with the tank instead, or gladys with the racing one
 */
const tank = [...TANKS, ...RACING_TANKS].find((m) => m.id === process.argv[2]), args = process.argv.slice(tank ? 3 : 2), only = args[0];
for (const lies of ['on its wheels', 'on its side', 'on its roof'] as const) for (const v of [5, 10, 16, 22]) {
  let over = 0, stood = 0, n = 0, kept = 0, flat = 0, rolled = 0, secs = 0, tall = 0; const bad: string[] = [];
  for (const id of only ? [only] : ['pip', 'longhorn', 'bison', 'hauler']) for (const deg of [0, 25, 50, 75, 90, 120, 155, 180]) for (const off of [0, 1.1]) {
    const w = new World(openGround(), 'sandbox', 5), c = new Car(tank ?? MONSTER_TRUCK, 'Truck', '#fff', 1, { x: -8, y: 0 }, 0), u = new Car(CAR_MODELS.find((m) => m.id === id)!, 'Scrap', '#888', 1, { x: 0, y: off }, deg / 57.3);
    c.vel.x = v; c.isPlayer = true; u.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true }; w.cars.push(c, u);
    w.stand();
    if (lies !== 'on its wheels') { u.rig.body.aim(deg / 57.3, 0, lies === 'on its side' ? Math.PI / 2 : Math.PI); u.rig.body.p[2] = lies === 'on its side' ? u.model.width / 2 + 0.05 : u.model.rideHeight + u.model.bodyHeight + u.model.cabinHeight - u.handling.cgHeight + 0.05; }
    let past = 0, up = 1, tip = false, high = 0;
    for (let t = 0; t < 5 && !(past && t > past + 1.8); t += 1 / 60) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: 1 }]])); w.events = []; up = Math.min(up, u.rig.body.Z[2]); if (c.rig.over) tip = true; high = Math.max(high, c.z); if (!past && c.pos.x - u.pos.x > 4.5) { past = t; kept += c.vel.x; } }
    n++; tall += high;
    if (past) { over++; secs += past; } if (tip) rolled++;
    if (up < 0.5) stood++; flat += u.damage.squash?.amount ?? 0;
    if (!past || tip || (up < 0.5 && lies === 'on its wheels')) bad.push(`${id} ${deg}/${off}${past ? '' : ' STOPPED'}${tip ? ' ROLLED' : ''}${up < 0.5 && lies === 'on its wheels' ? ' car tipped' : ''}`);
  }
  console.log(`car ${lies.padEnd(13)} ${String(v).padStart(2)} m/s: past it ${over} of ${n} in ${(secs / over).toFixed(2)} s, still doing ${(kept / over).toFixed(1)} m/s, flattened ${((flat / n) * 100).toFixed(0)}%, ${lies === 'on its wheels' ? `car tipped over ${stood}, ` : ''}truck thrown up ${(tall / n).toFixed(1)} m, rolled over ${rolled}${args[1] ? `\n     ${bad.join(', ')}` : ''}`);
}
