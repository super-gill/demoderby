import { softFloor } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { MONSTER_TRUCK } from '../src/sim/data';
import { EVERYTHING } from '../src/sim/garage';
import { ControlInput, NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Up on the two wheels of one side: does it stay there with the pedal down, go round on its sidewalls with the wheel put over the way it is
 * leaning, and come back down when the pedal is let go? And does putting one side over a ramp get it up there in the first place?
 * node checks/go.mjs side [vehicle id] [soft: on ground that ruts]
 */
const model = EVERYTHING.find((m) => m.id === process.argv[2]) ?? MONSTER_TRUCK, soft = process.argv[3] === 'soft', DEG = 57.3;
type Keys = (c: Car, t: number) => Partial<ControlInput>;
const ramp = { p: { x: 25, y: 0 }, dir: { x: 1, y: 0 }, width: 6, up: 12, down: 1.5, height: 1.5 };

function go(s: { v: number; roll?: number; y?: number; jump?: boolean }, secs: number, keys: Keys, each: (c: Car, t: number) => boolean | void) {
  const a = openGround(), q = 150;
  if (s.jump) a.jumps = [ramp];
  if (soft) a.terrain = softFloor([{ x: -q, y: -q }, { x: q, y: -q }, { x: q, y: q }, { x: -q, y: q }], a.jumps ?? [], 1);
  const w = new World(a, 'sandbox', 5), c = new Car(model, 'Truck', '#fff', 1, { x: 0, y: s.y ?? 0 }, 0), H = c.handling.cgHeight, R = model.wheelRadius, roll = (s.roll ?? 0) / DEG;
  w.cars.push(c); c.isPlayer = true; c.vel = { x: s.v, y: 0 };
  w.stand();
  if (roll) {
    const b = c.rig.body;
    b.aim(0, 0, roll); c.roll = roll;
    b.p[2] = -Math.min(...[0, 1, 2, 3].map((i) => { const l = c.wheelBase(i); return b.out(l.x, l.y + (i % 2 ? 0.5 : -0.5) * (model.monster?.tyreWidth ?? 0.2), R - H)[2] - R * Math.sqrt(1 - b.Y[2] ** 2); }));
  }
  for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys(c, i / 60) }]])); w.events = []; if (each(c, i / 60)) break; }
}
const f = (x: number, d = 1) => x.toFixed(d), turn = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// Laid over it is too slow to come up by itself, so the wheel is straightened for three seconds first.
// + is the wheel put over away from the side it is up on. Balanced for two seconds first
for (const [name, stick] of [['wheel straight', 0], ['turning away from the low side', 1], ['turning gently towards it', -0.4], ['laid over: hard towards it', -1]] as [string, number][]) {
  let stayed = 0, n = 0, round = 0, lean = 0, frames = 0, down = 0, side = 0, speed = 0;
  for (const side1 of [1, -1]) for (const v of [5, 9, 12]) for (const roll of [50, 54, 58]) for (const throttle of [0.6, 1]) {
    let was = 0, up = 0, landed = false;
    go({ v, roll: roll * side1 }, 18, (_, t) => ({ steer: t > 2 && t < 10 ? stick * side1 : 0, throttle: t < (stick === -1 ? 13 : 10) ? throttle : 0 }), (c, t) => {
      const l = Math.abs(c.roll) * DEG;
      if (t < 10) { if (l < 25 || l > 87) return true; up = t; if (t > 6) { round += Math.abs(turn(c.angle, was)); lean += l; speed += c.speed; frames++; } }
      else if (l < 10) return (landed = true);
      was = c.angle;
    });
    n++;
    if (up > 9.9) { stayed++; if (landed) down++; else side++; }
  }
  console.log(`${name.padEnd(32)} stayed up 10 s: ${stayed} of ${n}${frames ? `, leaning ${f(lean / frames, 0)}, ${f(speed / frames)} m/s, ${f((frames / 60) * 2 * Math.PI / round)} s a turn` : ''}. Pedal let go: ${down} back on their wheels, ${side} on their side`);
}
for (const [name, stick] of [['wheel straight', 0], ['into the fall, then straight', 1]] as [string, number][]) {
  let up = 0, long = 0, over = 0, n = 0;
  for (const v of [7, 9, 11, 13, 15]) for (const y of [2.6, 3, 3.4, 3.8]) for (const throttle of [0.5, 1]) {
    let most = 0, t0 = 0, gone = false, tipped = false;
    // its left side goes up the ramp: it tips to the right
    go({ v, y, jump: true }, 9, (c, t) => ({ throttle, steer: stick && t0 && -c.rollRate > 0.6 && -c.roll * DEG > 35 ? 1 : 0 }), (c, t) => { const l = -c.roll * DEG; if (!t0 && l > 30) t0 = t; if (l > 30 && l < 87 && !gone) most = t - t0; else if (t0) gone = true; if (Math.abs(l) > 87) tipped = true; });
    n++; if (t0) up++; if (t0 && most > 3) long++; if (tipped) over++;
  }
  console.log(`${`one side up a ramp, ${name}`.padEnd(40)} up on two: ${up} of ${n}, for over 3 s: ${long}, over on its side: ${over}`);
}
