import { bowl, crushYard, figureEight, oval, rallycross, sprintTrack, stadium, testYard } from '../src/sim/arena';
import { provingGround } from '../src/sim/proving';
import { desertLoop } from '../src/sim/desert';
import { Car } from '../src/sim/car';
import { CAR_MODELS, COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * Hunts for moments when the physics freaks out. A truck is thrown round each venue by a driver mashing keys, and
 * every frame is checked against what its engine, gravity and the ground could really have done to it.
 * node checks/go.mjs freak [doris|dustdevil|beryl|gladys] [proving|dome|ruts|crush|softcrush|sprint|softsprint|yard|pit|oval|figure8|rallycross|desert|softdesert] [minutes]
 */
const model = [TROPHY_TRUCK, ...TANKS, ...RACING_TANKS].find((m) => m.id === process.argv[2]) ?? MONSTER_TRUCK, only = process.argv[3] ?? 'all', minutes = +(process.argv[4] ?? 6);
const VENUES = { proving: () => provingGround(1), dome: () => stadium(), ruts: () => stadium(1, 1), crush: () => crushYard(), softcrush: () => crushYard(1), sprint: () => sprintTrack(), softsprint: () => sprintTrack(1, 1), yard: () => testYard(1), pit: () => bowl(1), oval: () => oval(1), figure8: () => figureEight(1), rallycross: () => rallycross(1), desert: () => desertLoop(), softdesert: () => desertLoop(1) };
let bad = false;
for (const [name, make] of Object.entries(VENUES)) {
  if (only !== 'all' && only !== name) continue;
  const worst: Record<string, { v: number; n: number; at: string }> = {};
  const note = (what: string, v: number, limit: number, at: string) => { const w = (worst[what] ??= { v: 0, n: 0, at: '' }); if (v > limit) w.n++; if (v > w.v) { w.v = v; w.at = at; } };
  for (let run = 0; run < minutes * 2; run++) {
    const arena = make(), w = new World(arena, 'sandbox', run + 1), rng = new Rng(run * 71 + 9), s = arena.spawns[0], c = new Car(model, 'You', '#fff', 7, s.p, s.angle);
    c.isPlayer = true; w.cars.push(c); w.invincible.add(c.id);
    for (const q of arena.parked ?? []) { const p = new Car(q.kind === 'coach' ? COACH : CAR_MODELS.find((m) => m.cls === q.kind) ?? rng.pick(CAR_MODELS), 'Scrap', '#888', 1, q.p, q.angle); p.scrap = true; p.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true }; w.cars.push(p); }
    w.stand();
    let keys = { throttle: 1, brake: 0, steer: 0, handbrake: false }, until = 0, stuck = 0;
    const m = c.mass, power = c.handling.enginePower * 1000;
    for (let i = 0; i < 1800; i++) {
      const t = i / 60;
      if (t > until) { until = t + rng.range(0.2, 1.8); const g = rng.next(); keys = { throttle: g < 0.75 ? 1 : 0, brake: g > 0.85 ? 1 : 0, steer: rng.pick([-1, 0, 0, 0, 1]), handbrake: rng.next() < 0.06 }; }
      const b = c.rig.body, was = { p: [...b.p], v: [...b.v], w: [...b.w] }, seen = c.air;
      const E = () => { const r = c.rig, k = r.body, I = r.gear.spec.invI, a = [k.w[0] * k.F[0] + k.w[1] * k.F[1] + k.w[2] * k.F[2], k.w[0] * k.Y[0] + k.w[1] * k.Y[1] + k.w[2] * k.Y[2], k.w[0] * k.Z[0] + k.w[1] * k.Z[1] + k.w[2] * k.Z[2]]; return (k.v[0] ** 2 + k.v[1] ** 2 + k.v[2] ** 2) / 2 + 9.81 * k.p[2] + (a[0] ** 2 / I[0] + a[1] ** 2 / I[1] + a[2] ** 2 / I[2]) / 2 / m; };
      const sprung = () => { const g = c.rig.gear; return g.comp.reduce((q, x, k) => { const ax = g.spec.axles[k >> 1], past = Math.max(0, x - g.spec.rubber); return q + (ax.load * x + 0.5 * ax.spring * x * x + 3.5 * ax.spring * past * past) / m; }, 0); };
      const spun = () => { const g = c.rig.gear; return g.tread.reduce((q, x) => q + 0.5 * g.spec.flywheel * x * x, 0); };
      const e0 = E(), s0 = sprung(), r0 = spun();
      w.step(1 / 60, new Map([[c.id, keys]])); w.events = [];
      const at = `run ${run} at ${t.toFixed(2)} s, ${was.v.map((q) => q.toFixed(1)).join('/')} to ${b.v.map((q) => q.toFixed(1)).join('/')} m/s, turning ${Math.hypot(was.w[0], was.w[1], was.w[2]).toFixed(1)} to ${Math.hypot(b.w[0], b.w[1], b.w[2]).toFixed(1)}, ${(b.Z[2]).toFixed(2)} upright, air ${c.air.toFixed(1)}`;
      const dv = Math.hypot(b.v[0] - was.v[0], b.v[1] - was.v[1], b.v[2] - was.v[2] + 9.81 / 60), dw = Math.hypot(b.w[0] - was.w[0], b.w[1] - was.w[1], b.w[2] - was.w[2]), go = Math.hypot(b.p[0] - was.p[0] - (b.v[0] + was.v[0]) / 120, b.p[1] - was.p[1] - (b.v[1] + was.v[1]) / 120, b.p[2] - was.p[2] - (b.v[2] + was.v[2]) / 120);
      // a wreck it has just shunted along can hand some back
      note('energy from nowhere, J/kg', E() - e0 - Math.max(0, s0 - sprung()) - Math.max(0, r0 - spun()) - power / m / 60, 6, at);
      // (it can have changed speed at either end of the frame)
      note('moved without the speed for it, cm', Math.max(0, go * 100 - (dv / 120) * 100), 8, at);
      note('speed change in a frame, m/s', dv, 14, at);
      note('spin change in a frame, rad/s', dw, 7, at);
      if (seen > 0.05 && c.air > seen) { note('push in mid air, m/s', dv, 0.15, at); note('twist in mid air, rad/s', dw, 0.3, at); }
      note('spinning, rad/s', Math.hypot(b.w[0], b.w[1], b.w[2]), 9, at);
      note('climbing, m/s', b.v[2], 16, at);
      if (c.speed < 0.6 && Math.abs(c.vz) < 0.5) stuck += 1 / 60; else stuck = 0;
      if (stuck > 2.5) { stuck = 0; w.putBack(c); }
    }
  }
  for (const [what, v] of Object.entries(worst)) { if (v.n) bad = true; console.log(`${v.n ? 'LOOK' : 'ok  '} ${name}: ${what}: worst ${v.v.toFixed(2)}, ${v.n} frames over${v.n ? ` (${v.at})` : ''}`); }
}
if (bad) process.exitCode = 1;
