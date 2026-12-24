import { Car } from '../src/sim/car';
import * as DATA from '../src/sim/data';
import { pool } from '../src/sim/pool';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Two of a kind touching at speed: nose to tail, side by side and clipping corners, on dry ground and skimming over water.
 * How high and how far over it throws either of them, and whether the two together ever come out with more than they went
 * in with and their engines could have given them since. node checks/go.mjs rub [id] [what to show]
 */

const id = process.argv[2] || 'gladys', show = process.argv[3] ?? '', model = (Object.values(DATA).flat() as DATA.CarModel[]).find((m) => m?.id === id && !!m.handling)!, G = 9.81, dt = 1 / 60;
const L = model.monster ? model.monster.halfL * 2 : model.length, W = model.monster ? model.monster.halfW * 2 : model.width, k = L / 5.1;
/** all it has by moving, turning, being up in the air, and squeezed up on its springs, J */
const energy = (c: Car) => {
  const b = c.rig.body, w = b.into(b.w), gear = c.rig.gear;
  let e = 0.5 / b.invMass * (b.v[0] ** 2 + b.v[1] ** 2 + b.v[2] ** 2) + b.p[2] * G / b.invMass;
  for (let i = 0; i < 3; i++) e += 0.5 * w[i] ** 2 / b.invI[i];
  gear.comp.forEach((q, i) => { const a = gear.spec.axles[i >> 1], f = Math.max(0, a.load + a.spring * q); e += f * f / 2 / a.spring; });
  return e;
};
interface Case { name: string; x: number; y: number; angle: number; va: number; vb: number; steer?: number; gas?: [number, number] }
const cases: Case[] = [];
for (const d of [3, 8, 15, 25]) for (const y of [0, 0.35, 0.8]) cases.push({ name: `tail ${d} off ${y}`, x: L + 1, y: W * y, angle: 0, va: 28, vb: 28 - d });
for (const d of [0, 3, 8]) for (const a of [2, 6, 12, 20, 35]) for (const x of [0, 0.5, 0.9]) cases.push({ name: `side ${d} at ${a} deg, ${x} ahead`, x: L * x, y: W + 0.4, angle: -a * Math.PI / 180, va: 28, vb: 28 - d });
for (const a of [60, 90, 120, 180]) for (const x of [0, 0.5]) cases.push({ name: `across ${a} off ${x}`, x: L * 1.6 , y: a === 180 ? W * x * 1.4 : 5 * k * (0.6 + x), angle: -a * Math.PI / 180, va: 20, vb: 12 });
for (const wet of [false, true]) {
  const out: { name: string; made: number; up: number; tip: number; dv: number; over: number }[] = [];
  for (const q of cases) {
    const arena = { ...openGround(), ...(wet && { pools: [pool('water', [[-60, -60], [400, -60], [400, 60], [-60, 60]].map(([x, y]) => ({ x, y })), 0.9)] }) };
    const w = new World(arena as never, 'sandbox', 3), a = new Car(model, 'A', '#fff', 1, { x: 0, y: 0 }, 0), b = new Car(model, 'B', '#fff', 2, { x: q.x, y: q.y }, q.angle);
    w.cars.push(a, b); w.stand();
    for (const [c, v] of [[a, q.va], [b, q.vb]] as [Car, number][]) { const g = c.angle; c.rig.body.v = [Math.cos(g) * v, Math.sin(g) * v, 0]; c.rig.gear.tread.fill(v); if (wet) c.rig.body.p[2] += 0.75; }
    const P = model.handling.enginePower! * 1000 * 2, hist: number[] = []; let made = 0, up = 0, tip = 0, dv = 0, over = 0, met = false;
    const z0 = Math.max(a.rig.body.p[2], b.rig.body.p[2]);
    for (let i = 0; i < 150; i++) {
      const was = [a, b].map((c) => [...c.rig.body.v]);
      w.step(dt, new Map([[a.id, { ...NO_INPUT, throttle: 1 }], [b.id, { ...NO_INPUT, throttle: 1 }]])); w.events = [];
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y) < L * 1.15) met = true;
      hist.push(energy(a) + energy(b));
      if (met) for (let j = 1; j <= 18 && j < hist.length; j++) made = Math.max(made, hist[i] - hist[i - j] - P * j * dt);
      [a, b].forEach((c, n) => {
        const v = c.rig.body.v, d = v[2] - was[n][2]; if (met) dv = Math.max(dv, d);
        up = Math.max(up, c.rig.body.p[2] - z0); tip = Math.max(tip, Math.acos(Math.max(-1, Math.min(1, c.rig.body.Z[2]))) * 57.3);
      });
      if (show && q.name.includes(show)) console.log(wet, i, [a, b].map((c) => `x ${c.pos.x.toFixed(1)} y ${c.pos.y.toFixed(1)} z ${c.rig.body.p[2].toFixed(2)} vz ${c.rig.body.v[2].toFixed(1)} v ${c.speed.toFixed(1)} roll ${(c.roll * 57).toFixed(0)} pitch ${(c.pitch * 57).toFixed(0)} on ${c.rig.gear.on.filter(Boolean).length} E ${(energy(c) / 1e3).toFixed(0)}`).join(' | '));
    }
    over = [a, b].filter((c) => c.rig.body.Z[2] < 0.5).length;
    out.push({ name: q.name, made, up, tip, dv, over });
  }
  const M = model.handling.mass!;
  console.log(`\n${model.name}, ${wet ? 'skimming' : 'dry'}: over ${out.reduce((s, o) => s + o.over, 0)} of ${out.length * 2}, energy from nowhere in ${out.filter((o) => o.made / M > 5).length} of ${out.length}`);
  for (const o of [...out].sort((p, q) => q.up - p.up).slice(0, 14)) console.log(`${o.name.padEnd(30)} up ${o.up.toFixed(1)} m, tipped ${o.tip.toFixed(0)}, worst kick up ${o.dv.toFixed(1)} m/s a frame, made ${(o.made / M).toFixed(0)} J/kg${o.over ? ', over ' + o.over : ''}`);
  console.log(' most made: ' + [...out].sort((p, q) => q.made - p.made).slice(0, 5).map((o) => `${o.name} ${(o.made / M).toFixed(0)}`).join('; '));
}
