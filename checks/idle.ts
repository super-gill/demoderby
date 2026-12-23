import { groundAt, stadium } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, DRIVEN_COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { Rng } from '../src/sim/vec';
import { landOf as landFor } from '../src/sim/land';
import { World } from '../src/sim/world';

/**
 * Let go of everything at a random moment on a dome floor that has been driven on for a while, over and over, and wait:
 * with no pedals a vehicle may roll to a stop or settle down a slope, but nothing may set it moving or turn it.
 * node checks/go.mjs idle [part of a vehicle's name] [seed] [trace]
 */
const only = process.argv[2] ?? '', seed = +(process.argv[3] ?? 1), trace = process.argv[4] === 'trace';
let bad = false;
for (const m of [MONSTER_TRUCK, TROPHY_TRUCK, ...TANKS, ...RACING_TANKS, DRIVEN_COACH, ...CAR_MODELS].filter((q) => q.name.includes(only))) {
  const out = [0, 1].map((soft) => {
    const a = stadium(1, soft), w = new World(a, 'sandbox', seed), s = a.spawns[0], c = new Car(m, 'You', '#fff', 1, s.p, s.angle), r = new Rng(seed * 57 + 3), b = c.rig.body;
    a.parked = []; c.isPlayer = true; w.cars = [c]; w.invincible.add(c.id); w.stand();
    const step = (k: object) => { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...k }]])); w.events = []; };
    let stops = 0, gained = 0, moving = 0, fastest = 0, turned = 0, flips = 0, shown = 0;
    for (let go = 0; go < 24; go++) {
      const secs = r.range(1.5, 6), end = go % 4;
      let until = 0, steer = 0;
      for (let t = 0; t < secs; t += 1 / 60) {
        if (t > until) { until = t + r.range(0.4, 1.4); steer = r.pick([-1, -0.5, 0, 0, 0.5, 1]); }
        step({ throttle: 1, steer });
        if (!a.inside(c.pos, 8)) { const to = Math.atan2(-c.pos.y, -c.pos.x); c.angle = to; c.vel = { x: 0, y: 0 }; c.angVel = 0; w.stand(); c.rig.set(landFor(a)); }
      }
      // let go coasting, after a hard stop, after a spin on the spot, or with the handbrake on
      if (end === 1) for (let i = 0; i < 90 && c.speed > 1 && c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle) > 0.9; i++) step({ brake: 1 });
      if (end === 2) for (let i = 0; i < 80; i++) step({ throttle: 1, steer: 1, handbrake: i < 30 });
      const hold = end === 3 ? { handbrake: true } : {};
      let slowest = 99, still = 0, angle = 0; const hist: string[] = [];
      for (let i = 0; i < 60 * 12; i++) {
        step(hold);
        const flat = c.wheels.every((q) => groundAt(a, q) < 0.2) && !c.rig.over && !c.rig.beside.size && !c.rig.near.blocks.some((q) => c.wheels.some((p) => q.top(p.x, p.y) > 0));
        if (!flat) { slowest = 99; still = 0; continue; }
        if (trace) hist.push(`${(i / 60).toFixed(2)} v ${c.speed.toFixed(2)} yaw ${b.w[2].toFixed(2)} roll ${(c.roll * 57).toFixed(0)} pitch ${(c.pitch * 57).toFixed(0)} load ${c.rig.gear.load.map((x) => (x / 1000).toFixed(0))} tread ${c.rig.gear.tread.map((x) => x.toFixed(1))} at ${c.pos.x.toFixed(1)},${c.pos.y.toFixed(1)}`);
        slowest = Math.min(slowest, c.speed);
        const more = c.speed - slowest;
        if (more > gained && i > 30) { gained = more; if (trace && more > 0.5 && shown++ < 3) console.log(`soft ${soft} go ${go} end ${end}\n` + hist.slice(-40).filter((_, k) => k % 6 === 3).join('\n')); }
        if (c.speed < 0.3) still += 1 / 60;
        if (i > 60 * 8) { fastest = Math.max(fastest, c.speed); angle += Math.abs(b.w[2]) / 60; if (c.speed > 0.1) moving += 1 / 60; }
      }
      turned = Math.max(turned, angle * 57.3); stops++; if (c.rig.over) { flips++; c.rig.right(landFor(a)); }
    }
    return { text: `gained at most ${gained.toFixed(2)} m/s, after 8 s: fastest ${fastest.toFixed(2)} m/s, turned ${turned.toFixed(1)} deg, moving ${moving.toFixed(0)} s, over ${flips} of ${stops}`, gained, fastest };
  });
  if (out[1].gained > Math.max(0.5, out[0].gained * 1.5)) bad = true;
  console.log(`${m.name} let go:`.padEnd(20), out.map((q) => q.text).join('  |  '));
}
if (bad) process.exitCode = 1;
