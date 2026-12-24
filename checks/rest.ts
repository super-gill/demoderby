import { softFloor } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { ControlInput, NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Soft ground against hard: does every vehicle come fully to rest in its own ruts and in Big Doris's, and does bodywork
 * slide over ruts as it does over a hard floor? node checks/go.mjs rest [still|slide|tyres] [part of a vehicle's name]
 */
const part = process.argv[2] ?? '', only = process.argv[3] ?? '', ALL = [MONSTER_TRUCK, TROPHY_TRUCK, ...TANKS, ...RACING_TANKS, DRIVEN_COACH, ...CAR_MODELS].filter((m) => m.name.includes(only));
const S = 120, world = (soft: number) => { const a = openGround(); if (soft) a.terrain = softFloor([{ x: -S, y: -S / 2 }, { x: S, y: -S / 2 }, { x: S, y: S / 2 }, { x: -S, y: S / 2 }], [], soft); return new World(a, 'sandbox', 5); };
const n = (x: number, d = 1) => x.toFixed(d);
let bad = false;
function put(w: World, m: CarModel, x: number, y: number, a: number, v = 0) {
  const c = new Car(m, 'You', '#fff', 1, { x, y }, a);
  c.isPlayer = true; c.vel = { x: Math.cos(a) * v, y: Math.sin(a) * v }; w.cars = [c]; w.invincible.add(c.id); w.stand();
  return c;
}
const run = (w: World, c: Car, secs: number, keys: (t: number) => Partial<ControlInput>, each?: (t: number) => void) => { for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, ...keys(i / 60) }]])); w.events = []; each?.(i / 60); } };
/** crossing tracks all over the middle */
const churn = (w: World) => { for (let q = 0; q < 8; q++) run(w, put(w, MONSTER_TRUCK, -25 + (q % 4) * 12, q % 2 ? 14 : -14, q % 2 ? -1.1 : 1.1, 10), 2.5, () => ({ throttle: 1, steer: q % 3 - 1 })); };

if ('still'.includes(part)) for (const m of ALL) {
  // stop it every way a player would, then hands off: how much is it still moving after three seconds?
  const out = [0, 1, 2].map((k) => {
    let roll = 0, creep = 0, bads = 0, count = 0;
    for (let q = 0; q < 10; q++) {
      const w = world(k ? 1 : 0); if (k === 2) churn(w);
      const c = put(w, m, -10 + q * 2, (q % 5) * 2 - 4, q * 0.7, 9), ahead = () => c.vel.x * Math.cos(c.angle) + c.vel.y * Math.sin(c.angle) > 0.8, hold = [{}, { handbrake: true }][(q >> 1) % 2];
      let done = false;
      run(w, c, 9, (t) => (t < 1 ? { throttle: 1, steer: [1, -1, 0][q % 3] } : (done ||= c.speed < 1) ? hold : q % 2 || !ahead() ? { handbrake: true } : { brake: 1 }));
      if (c.rig.over) continue;
      let r = 0; const p = { ...c.pos };
      run(w, c, 6, () => hold, (t) => { if (t > 3) r = Math.max(r, Math.abs(c.rollRate), Math.abs(c.pitchRate)); });
      count++; roll = Math.max(roll, r); creep = Math.max(creep, Math.hypot(c.pos.x - p.x, c.pos.y - p.y)); if (r > 0.02) bads++;
    }
    if (k && bads) bad = true;
    return `${n(roll * 57.3, 2)} deg/s, creeps ${n(creep * 100, 0)} cm, ${bads} of ${count} rocking`;
  });
  console.log(`${m.name} at rest:`.padEnd(20), out.join('  |  '));
}
if ('slide'.includes(part)) for (const m of ALL) for (const [name, roll] of [['roof', Math.PI], ['side', Math.PI / 2], ['belly', 0]] as const) {
  if (!name) continue;
  // set down on its bodywork, sliding
  const out = [0, 1, 2].map((k) => {
    let far = 0, jolt = 0, spun = 0, count = 0, deep = 0, high = 0;
    for (let q = 0; q < 8; q++) {
      const w = world(k ? 1 : 0); if (k === 2) churn(w);
      const a = q * 0.8, c = put(w, m, -10, (q % 4) * 3 - 4, a, 0), b = c.rig.body;
      b.aim(a, name === 'belly' ? -0.35 : 0, roll); b.p[2] = name === 'side' ? c.halfW + 0.25 : name === 'roof' ? 1.4 : c.handling.cgHeight + 0.4; if (m.monster && name === 'side') b.p[2] = c.halfW + 0.8;
      b.v = [12, 0, -1]; b.w = [0, 0, 0];
      const x = b.p[0]; let was = [...b.v];
      run(w, c, 4, () => ({}), () => { const s = Math.hypot(b.v[0] - was[0], b.v[1] - was[1]); jolt = Math.max(jolt, s); was = [...b.v]; spun = Math.max(spun, Math.hypot(b.w[0], b.w[1], b.w[2])); });
      far += b.p[0] - x; count++;
      if (k === 1) for (const h of w.arena.terrain!.h) { deep = Math.min(deep, h); high = Math.max(high, h); }
    }
    return `${n(far / count)} m, worst jolt ${n(jolt)} m/s, spin ${n(spun)}${k === 1 ? `, gouged ${n(-deep * 100, 0)} cm, heaped ${n(high * 100, 0)} cm` : ''}`;
  });
  console.log(`${m.name} ${name}:`.padEnd(20), out.join('  |  '));
}
if ('tyres'.includes(part)) for (const m of ALL) for (const [name, skid] of [['rolling', 0], ['sliding', 1]] as const) {
  // over old ruts at every angle, on its wheels, coasting, on the power and braking: the most that one frame takes off its speed along the ground
  const out = [0, 1, 2].map((k) => {
    let worst = 0, sum = 0, hard = 0, count = 0, over = 0;
    for (let q = 0; q < 16; q++) {
      const w = world(k ? 1 : 0); if (k === 2) churn(w);
      const a = q * 0.39, v = 8 + (q % 4) * 4, c = put(w, m, -Math.cos(a) * 14 - 5, -Math.sin(a) * 14, a, v), b = c.rig.body;
      if (skid) { b.aim(a + [1.2, -1.2, 1.57, 0.8][q >> 2], 0, 0); b.v = [Math.cos(a) * v, Math.sin(a) * v, 0]; }
      let was = [...b.v], top = 0;
      run(w, c, 3, () => (skid ? {} : [{}, { throttle: 1 }, { brake: 1 }][q % 3]), () => { if (!c.rig.over && !c.rig.scraping) top = Math.max(top, Math.hypot(b.v[0] - was[0], b.v[1] - was[1])); was = [...b.v]; });
      worst = Math.max(worst, top); sum += top; count++; if (top > 0.7) hard++; if (c.rig.over) over++;
      if (k && !skid && (c.rig.over || top > 0.7)) bad = true;
    }
    return `worst jolt ${n(worst, 2)} m/s, usual ${n(sum / count, 2)}, ${hard} hard, ${over} over`;
  });
  console.log(`${m.name} ${name}:`.padEnd(20), out.join('  |  '));
}
if (bad) process.exitCode = 1;
