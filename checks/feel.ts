import { desertLoop } from '../src/sim/desert';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';
import { Car } from '../src/sim/car';
import { CarModel } from '../src/sim/data';
import { Drive, VEHICLES, openGround, run } from './drives';

/**
 * What each vehicle is like in a few numbers, side by side, to see that they differ and that none is a handful.
 *   node checks/go.mjs feel [part of a vehicle's name]
 */
const only = process.argv[2] ?? '', deg = (x: number) => Math.round((x * 180) / Math.PI);
const drive = (model: CarModel, d: Partial<Drive>) => run(model, { name: '', secs: 4, keys: () => [0, 0, 0], ...d } as Drive);
const kmh = (v: number) => Math.round(v * 3.6);

/** twenty goes at throwing it about at speed with random keys: how many end with it over */
function rolls(model: CarModel, sand: boolean) {
  let over = 0;
  for (let k = 0; k < 20; k++) {
    const a = sand ? desertLoop() : openGround(), w = new World(a, 'sandbox', k), r = new Rng(k * 7 + 3), s = a.spawns[0], at = s?.p ?? { x: 0, y: 0 }, c = new Car(model, 'T', '#fff', 1, at, s?.angle ?? 0);
    w.cars.push(c); c.vel = { x: Math.cos(c.angle) * 15, y: Math.sin(c.angle) * 15 }; w.stand();
    let keys = { throttle: 1, brake: 0, steer: 0, handbrake: false }, was = false;
    for (let i = 0; i < 20 * 60 && !was; i++) {
      if (i % 30 === 0) keys = { throttle: r.next() < 0.75 ? 1 : 0, brake: r.next() < 0.1 ? 1 : 0, steer: Math.floor(r.next() * 3) - 1, handbrake: r.next() < 0.1 };
      w.step(1 / 60, new Map([[c.id, keys]]));
      was = c.rig.over;
    }
    if (was) over++;
  }
  return over;
}

console.log(['', '0-50', '0-100', 'top km/h', 'lock at 32', 'at 58', 'at 90', 'slide', 'power slide', 'handbrake', 'lean', 'rolls flat', 'rolls sand'].map((s, i) => s.padEnd(i ? 12 : 14)).join(''));
for (const { model } of VEHICLES) {
  if (!model.name.includes(only)) continue;
  const go = drive(model, { secs: 40, keys: () => [1, 0, 0] }), to = (v: number) => { const i = go.trace.findIndex((s) => s[3] >= v / 3.6); return i < 0 ? '-' : (i / 5).toFixed(1); };
  // degrees a second it turns, on full lock with some power on, once it has settled into it
  const turn = (speed: number) => { const t = drive(model, { secs: 2.4, speed, keys: () => [0.4, 0, 1] }).trace; return { rate: deg(t[t.length - 1][2] / 2.4), slip: deg(Math.max(...t.map((s) => Math.abs(s[5])))) }; };
  const a = turn(9), b = turn(16), c = turn(25), power = drive(model, { speed: 12, secs: 4, keys: () => [1, 0, 1] }), hand = drive(model, { speed: 15, secs: 4, keys: (t) => (t < 0.9 ? [0, 0, 1, true] : [1, 0, 0]) });
  const turned = (r: typeof hand) => deg(Math.abs(r.trace[r.trace.length - 1][2]));
  console.log([model.name, to(50), to(100), kmh(Math.max(...go.trace.map((s) => s[3]))), a.rate, b.rate, c.rate, c.slip, `${turned(power)}/${deg(power.peak.slip)}`, turned(hand), deg(c && drive(model, { secs: 3, speed: 16, keys: () => [0.4, 0, 1] }).peak.lean), rolls(model, false), model.monster ? rolls(model, true) : '-'].map((s, i) => String(s).padEnd(i ? 12 : 14)).join(''));
}
