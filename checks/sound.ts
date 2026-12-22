import { bowl, crushYard, figureEight, rallycross, stadium, testYard } from '../src/sim/arena';
import { rattlesnakeRun } from '../src/sim/rattlesnake';
import { CAR_MODELS, DRIVEN_COACH, CarModel } from '../src/sim/data';
import { Car } from '../src/sim/car';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/** The one engine has to hold together whatever is done to it: node checks/go.mjs sound */
let bad = 0;
const check = (name: string, ok: boolean, note = '') => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'BAD '} ${name}${note ? ': ' + note : ''}`); };
const only = process.argv[2], part = (name: string, f: () => void) => { if (!only || only === name) f(); };
const all: CarModel[] = [...CAR_MODELS, DRIVEN_COACH];
const world = (arena = openGround()) => new World(arena, 'sandbox', 5);
const put = (w: World, m: CarModel, x = 0, y = 0, angle = 0) => { const c = new Car(m, 'T', '#fff', w.cars.length, { x, y }, angle); w.cars.push(c); return c; };
const go = (w: World, secs: number, each?: (t: number) => void, keys = { throttle: 0, brake: 0, steer: 0, handbrake: false }) => {
  for (let i = 0; i < secs * 60; i++) { w.step(1 / 60, new Map(w.cars.map((c) => [c.id, keys]))); each?.(i / 60); }
};
const deg = (r: number) => (r * 180) / Math.PI;

part('rest', () => { for (const m of all) {
  const w = world(), c = put(w, m); w.useRigs();
  go(w, 5);
  check(`${m.name} stands still`, c.speed < 0.01 && Math.abs(c.z) < 0.02 && Math.abs(c.roll) + Math.abs(c.pitch) < 0.01, `height ${c.z.toFixed(3)}, moving ${c.speed.toFixed(4)}`);
}
for (const m of all) for (const [name, roll] of [['side', Math.PI / 2], ['roof', Math.PI]] as const) {
  const w = world(), c = put(w, m); w.useRigs();
  c.rig!.body.aim(0, 0, roll + 0.05); c.rig!.body.p[2] = 2.5;
  let t0 = -1; go(w, 8, (t) => { if (c.rig!.settled && t0 < 0) t0 = t; });
  const s = Math.hypot(...c.rig!.body.v) + Math.hypot(...c.rig!.body.w);
  check(`${m.name} dropped on its ${name}`, s < 0.05 && c.rig!.body.p[2] > 0.3, `ends ${deg(c.roll).toFixed(0)} over, middle ${c.rig!.body.p[2].toFixed(2)} m up, still after ${t0.toFixed(1)} s, chassis ${(c.damage.chassis * 100).toFixed(0)}`);
}
for (const m of CAR_MODELS) {
  const w = world(), a = put(w, m), b = put(w, CAR_MODELS[1]); w.useRigs();
  a.rig!.body.p[2] = 3; a.rig!.body.p[0] = 0.4;
  // handbrake on, or a roof that slopes lets it roll off, as it should
  go(w, 6, undefined, { throttle: 0, brake: 0, steer: 0, handbrake: true });
  check(`${m.name} dropped onto a Longhorn`, Math.hypot(...a.rig!.body.v) < 0.1 && a.rig!.body.p[2] > 0.9, `rests ${a.z.toFixed(2)} up, ${deg(a.roll).toFixed(0)} over, moving ${Math.hypot(...a.rig!.body.v).toFixed(3)}`);
} });
part('steer', () => {
  // nobody rolls a car just by steering it on level dirt
  for (const m of all) {
    let most = 0;
    for (const v of [10, 16, 22, 28]) for (const f of [0.5, 0.9, 1.4]) {
      const w = world(), c = put(w, m); c.vel.x = v; w.useRigs();
      for (let i = 0; i < 300; i++) { const t = i / 60; w.step(1 / 60, new Map([[c.id, { throttle: 1, brake: 0, steer: Math.floor(t / f) % 2 ? 1 : -1, handbrake: t % 2 > 1.7 }]])); most = Math.max(most, Math.abs(c.roll)); }
    }
    check(`${m.name} thrown about on the flat`, most < 0.5, `most lean ${deg(most).toFixed(0)}`);
  }
});
part('ramp', () => { for (const m of CAR_MODELS) {
  const w = world(testYard(true)), c = put(w, m, -30, 32 + m.width / 2); c.vel.x = 17; w.useRigs();
  let far = 0, was = 0, turned = 0;
  go(w, 6, (t) => { let d = c.roll - was; d = Math.atan2(Math.sin(d), Math.cos(d)); was = c.roll; turned += d; far = Math.max(far, Math.abs(turned)); }, { throttle: 0.6, brake: 0, steer: 0, handbrake: false });
  check(`${m.name} up the roll ramp`, Number.isFinite(c.pos.x), `turned ${deg(far).toFixed(0)}, ends ${deg(c.roll).toFixed(0)}, chassis ${(c.damage.chassis * 100).toFixed(0)}, engine ${(c.damage.engine * 100).toFixed(0)}`);
} });
// eight at once, mashing the pedals, on every kind of ground there is
for (const [name, make] of Object.entries({ yard: () => testYard(true), pit: bowl, 'figure 8': figureEight, rallycross, 'crush yard': crushYard, dome: stadium, desert: rattlesnakeRun })) part(name, () => {
  const play = () => {
    const arena = make(), w = world(arena), rng = new Rng(3), sp = arena.spawns[0];
    for (let i = 0; i < 8; i++) { const s = arena.spawns[i % arena.spawns.length], k = Math.floor(i / arena.spawns.length); put(w, all[i], s.p.x + Math.cos(sp.angle) * k * (all[i].bus ? 9 : 7), s.p.y + Math.sin(sp.angle) * k * (all[i].bus ? 9 : 7), s.angle); }
    w.useRigs();
    for (const c of w.cars) { c.rig!.place(arena.terrain?.at(c.pos.x, c.pos.y) ?? 0); w.invincible.add(c.id); }
    let low = 0, fast = 0, slow = 0, spent = 0;
    const keys = w.cars.map(() => ({ throttle: 1, brake: 0, steer: 0, handbrake: false }));
    for (let i = 0; i < 40 * 60; i++) {
      if (i % 40 === 0) keys.forEach((k) => { k.steer = rng.range(-1, 1); const back = rng.next() < 0.3; k.throttle = back ? 0 : 1; k.brake = back ? 1 : 0; });
      const t = performance.now(); w.step(1 / 60, new Map(w.cars.map((c, j) => [c.id, keys[j]]))); const d = performance.now() - t; spent += d; slow = Math.max(slow, d);
      for (const c of w.cars) { const b = c.rig!.body; low = Math.min(low, b.p[2] - (arena.terrain?.at(b.p[0], b.p[1]) ?? 0)); fast = Math.max(fast, Math.hypot(...b.v)); }
    }
    return { low, fast, slow, spent: spent / 2400, end: w.cars.map((c) => c.pos.x + c.angle + c.z).join() , over: w.cars.filter((c) => c.rig!.over).length, out: w.cars.filter((c) => !arena.inside({ x: c.pos.x * 0.92, y: c.pos.y * 0.88 }, -7)).length };
  };
  const a = play(), b = play();
  check(`eight in the ${name}`, a.low > -0.2 && a.fast < 60 && a.end === b.end && !a.end.includes('NaN') && !a.out, `${a.spent.toFixed(2)} ms a frame, worst ${a.slow.toFixed(1)}; top speed ${a.fast.toFixed(0)}, lowest ${a.low.toFixed(2)}, ${a.over} over, ${a.out} got out, ${a.end === b.end ? 'same twice' : 'DIFFERENT TWICE'}`);
});
process.exitCode = bad ? 1 : 0;
