import { softFloor } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, DRIVEN_COACH } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Cars that have lost a wheel: can they still get going, stop, turn away and back out, in the ruts they dig doing it?
 * Metres covered each time, on hard ground and on soft. Fails if one gets nowhere on soft ground that gets away on hard.
 * node checks/go.mjs limp [part of a vehicle's name]
 */
const S = 60, field = [{ x: -S, y: -S }, { x: S, y: -S }, { x: S, y: S }, { x: -S, y: S }];
let bad = false;
for (const m of [...CAR_MODELS, DRIVEN_COACH].filter((q) => q.name.includes(process.argv[2] ?? ''))) {
  const row = ([['whole', []], ['front left', [0]], ['front right', [1]], ['rear left', [2]], ['rear right', [3]]] as [string, number[]][]).map(([name, off]) => {
    const [hard, soft] = [0, 1].map((k) => {
      const a = openGround(); a.terrain = softFloor(field, [], k);
      const w = new World(a, 'sandbox', 1), c = new Car(m, 'You', '#fff', 1, { x: 0, y: 0 }, 0);
      c.isPlayer = true; w.invincible.add(c.id); w.cars = [c];
      for (const i of off) { c.damage.wheelOff[i] = true; c.damage.wheels[i] = 0; }
      c.applyHandling(); w.stand();
      const go = (keys: object, secs: number) => {
        const from = { ...c.pos }; let far = 0;
        for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys }]])); w.events = []; far = Math.max(far, Math.hypot(c.pos.x - from.x, c.pos.y - from.y)); }
        return far;
      };
      const out = [go({ throttle: 1 }, 4)];
      go({ brake: 1 }, 1); go({ handbrake: true }, 2); out.push(go({ throttle: 0.5, steer: 0.5 }, 4)); go({ handbrake: true }, 2); out.push(go({ brake: 1 }, 4));
      return out;
    });
    if (soft.some((q, i) => q < 1 && hard[i] > 2)) bad = true;
    return `${name} ${hard.map((q) => q.toFixed(0)).join('/')} > ${soft.map((q) => q.toFixed(0)).join('/')}`;
  });
  console.log(m.name.padEnd(9), row.join('   '));
}
if (bad) process.exitCode = 1;
