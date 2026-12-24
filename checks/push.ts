import { softFloor } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { EVERYTHING } from '../src/sim/garage';
import { ControlInput } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Does the front run wide under power? Full steer from a steady speed, holding that speed and then flat out, on front wheels only and on all
 * four. node checks/go.mjs push [vehicle ids, comma between] [stick: how far over, 0 to 1] [grip of the ground] [soft]
 */
const ids = (process.argv[2] ?? 'doris,nora,barry,grandad').split(','), stick = +(process.argv[3] ?? 1), grip = +(process.argv[4] ?? 0.88), soft = process.argv[5] === 'soft';
const ground = () => { const a = { ...openGround(), surfaceGrip: grip }, q = 150; if (soft) a.terrain = softFloor([{ x: -q, y: -q }, { x: q, y: -q }, { x: q, y: q }, { x: -q, y: q }], [], 1); return a; };

/** `way`: 1 holding its speed, 2 flat out */
function turn(id: string, v: number, way: number, frontOnly: boolean, secs = 3) {
  const m = EVERYTHING.find((q) => q.id === id)!, w = new World(ground(), 'sandbox', 3), c = new Car(m, 'x', '#fff', 1, { x: -60, y: 0 }, 0), h = c.handling;
  const a = h.wheelbase * (1 - h.cgFront), b = h.wheelbase * h.cgFront;
  w.cars.push(c); c.vel = { x: v, y: 0 }; w.stand();
  let steer = 0, held = 0, turned = 0, was = 0, path = 0, len = 0, n = 0, yaw90 = 0, last = { ...c.vel };
  const t = { front: 0, back: 0, lock: 0, fLoad: 0, spinF: 0, spinB: 0 };
  for (let i = 0; i < secs * 60; i++) {
    steer = Math.min(stick, steer + 4.5 / 60);
    held = Math.max(0, Math.min(1, held + (v - c.speed) * 0.04));
    const input: ControlInput = { throttle: way === 2 ? 1 : Math.min(1, held + Math.max(0, v - c.speed) * 0.5), brake: 0, steer, handbrake: false, frontOnly };
    w.step(1 / 60, new Map([[c.id, input]]));
    turned += Math.atan2(Math.sin(c.angle - was), Math.cos(c.angle - was)); was = c.angle;
    if (!yaw90 && Math.abs(turned) > Math.PI / 2) yaw90 = i / 60;
    if (i >= 45) {
      const f = c.forward, vF = Math.max(1.5, c.vel.x * f.x + c.vel.y * f.y), vR = c.vel.y * f.x - c.vel.x * f.y, wh: any = c.rig.gear, st = wh.steered;
      path += Math.atan2(last.x * c.vel.y - last.y * c.vel.x, last.x * c.vel.x + last.y * c.vel.y); len += c.speed / 60;
      t.front += Math.abs(Math.atan2(vR + c.angVel * a, vF) - st[0]) * 57.3; t.back += Math.abs(Math.atan2(vR - c.angVel * b, vF) - st[2]) * 57.3;
      t.lock += Math.abs(c.steerAngle) * 57.3; t.fLoad += (wh.load[0] + wh.load[1]) / (wh.load.reduce((q: number, x: number) => q + x, 0) || 1); t.spinF += Math.max(wh.tread[0], wh.tread[1]) - vF; t.spinB += Math.max(wh.tread[2], wh.tread[3]) - vF; n++;
    }
    last = { ...c.vel };
  }
  const k = (q: number) => q / n;
  return { radius: len / Math.abs(path), g: (Math.abs(path) / (n / 60)) * (len / (n / 60)) / 9.81, turned: Math.abs(turned) * 57.3, yaw90, end: c.speed, front: k(t.front), back: k(t.back), lock: k(t.lock), fLoad: k(t.fLoad), spinF: k(t.spinF), spinB: k(t.spinB), over: c.rig.over };
}
const f = (x: number, d = 0, w = 5) => x.toFixed(d).padStart(w);
for (const id of ids) {
  console.log(`\n${id}: stick ${stick}, grip ${grip}${soft ? ', soft' : ''}\n from pedal   steer |radius    g turned  90deg  end | front/back slip, lock | front load  spin front back`);
  for (const v of [6, 10, 14, 18, 24]) for (const way of [1, 2]) for (const fo of [false, true]) {
    const q = turn(id, v, way, fo);
    console.log(`${f(v, 0, 4)}  ${way === 2 ? 'flat ' : 'hold '} ${fo ? 'front' : 'all 4'} |${f(q.radius, 1, 6)} ${f(q.g, 2)} ${f(q.turned)} ${f(q.yaw90, 2, 7)} ${f(q.end, 1)} |${f(q.front)} ${f(q.back)} ${f(q.lock)} |${f(q.fLoad * 100)}% ${f(q.spinF, 1)} ${f(q.spinB, 1)}${q.over ? ' OVER' : ''}`);
  }
}
