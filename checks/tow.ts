import { Car } from '../src/sim/car';
import { CARAVANS, CarModel, MONSTER_TRUCK, PLAYER_MODELS } from '../src/sim/data';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Towing, on level ground, with everything that can be driven: does it pull away and stop, does the trailer follow it
 * round a bend, swing out, fold up in reverse, settle down after a shove, and stay hitched through all of that? And the
 * coupling itself: ball and cup may never come apart by more than a hand's width, nor put speed in from nowhere.
 * node checks/go.mjs tow [vehicle] [caravan]
 */
const only = process.argv[2] ?? 'all', CARAVAN = CARAVANS.find((c) => c.id === process.argv[3]) ?? CARAVANS[0];
let bad = 0;
const fail = (m: string) => { bad++; console.log('  FAIL', m); };
function pair(m: CarModel, t = CARAVAN) {
  const w = new World(openGround(), 'sandbox', 5), a = new Car(m, 'A', '#fff', 1, { x: 0, y: 0 }, 0), b = new Car(t, 'B', '#fff', 2, { x: -9, y: 0 }, 0);
  w.cars.push(a, b); w.hook(a, b); w.stand();
  let gap = 0;
  const run = (s: number, throttle: number, brake: number, steer: number, each?: () => void, handbrake = false) => {
    for (let i = 0; i < s * 60; i++) {
      w.step(1 / 60, new Map([[a.id, { throttle, brake, steer, handbrake }]]));
      if (a.rig.tow) gap = Math.max(gap, a.rig.tow.gap);
      each?.();
    }
  };
  return { w, a, b, run, gap: () => gap, bend: () => (a.rig.tow?.angle ?? 0) * 57.3 };
}
for (const m of [...PLAYER_MODELS, MONSTER_TRUCK].filter((q, i, all) => all.indexOf(q) === i)) {
  if (only !== 'all' && only !== m.id) continue;
  const out: string[] = [];
  let p = pair(m), peak = 0;
  p.run(5, 0, 0, 0); if (p.a.speed > 0.05) fail(`${m.id}: creeps off by itself at ${p.a.speed.toFixed(2)}`);
  out.push(`nose ${(p.b.pitch * 57.3).toFixed(1)}°`);
  p.run(8, 1, 0, 0, () => { peak = Math.max(peak, Math.abs(p.bend())); });
  const v = p.a.speed; out.push(`8 s to ${v.toFixed(1)} m/s, straying ${peak.toFixed(1)}°`);
  let t = 0; while (p.a.speed > 0.5 && t < 8) { p.run(1 / 60, 0, 1, 0); t += 1 / 60; } out.push(`stops in ${t.toFixed(1)} s at ${Math.abs(p.bend()).toFixed(0)}°`);
  if (!p.a.rig.tow) fail(`${m.id}: lost it just driving`);
  // a steady bend, and then flicked the other way
  p = pair(m); p.run(4, 0.8, 0, 0); let most = 0, over = 0;
  p.run(3, 0.5, 0, 0.5, () => { most = Math.max(most, Math.abs(p.bend())); over = Math.max(over, Math.abs(p.b.roll) * 57.3); });
  const bend = most; p.run(1, 0.5, 0, -1, () => { most = Math.max(most, Math.abs(p.bend())); over = Math.max(over, Math.abs(p.b.roll) * 57.3); }); p.run(3, 0.3, 0, 0, () => { over = Math.max(over, Math.abs(p.b.roll) * 57.3); });
  out.push(`bend ${bend.toFixed(0)}°, flick ${most.toFixed(0)}°, leans ${over.toFixed(0)}° ${p.a.rig.tow ? '' : 'PARTED'}`);
  // a shove at speed: it wags and dies away
  p = pair(m); p.run(5, 0.8, 0, 0); p.b.rig.body.w[2] += 1.2; const swings: number[] = []; let last = 0, hi = 0;
  p.run(5, 0.4, 0, 0, () => { const q = p.bend(); if (Math.sign(q) !== last) { if (hi > 0.5) swings.push(hi); hi = 0; last = Math.sign(q); } hi = Math.max(hi, Math.abs(q)); });
  out.push(`sway ${swings.map((q) => q.toFixed(0)).join(' ')}`);
  // backing up round a corner folds it
  p = pair(m); p.run(1, 0, 0, 0); let fold = 0; p.run(6, 0, 1, 0.5, () => { fold = Math.max(fold, Math.abs(p.bend())); }); out.push(`backwards ${fold.toFixed(0)}° ${p.a.rig.tow ? '' : 'PARTED'}`);
  // handbrake turn
  p = pair(m); p.run(5, 1, 0, 0); let jack = 0; p.run(3, 0, 0, 1, () => { jack = Math.max(jack, Math.abs(p.bend())); }, true); out.push(`handbrake ${jack.toFixed(0)}° ${p.a.rig.tow ? '' : 'PARTED'}`);
  out.push(`gap ${(p.gap() * 100).toFixed(0)} cm, coupling ${((p.a.rig.tow?.health ?? 0) * 100).toFixed(0)}%, walls ${Object.values(p.b.damage.panel).filter((q) => q > 0).length}/9`);
  if (p.gap() > 0.12) fail(`${m.id}: coupling came apart by ${p.gap().toFixed(2)} m`);
  console.log(m.id.padEnd(12), out.join(' | '));
}
if (only === 'all' || only === 'knocks') {
  // what it takes to bring the walls down, and to part them
  const left = (b: Car) => `${Object.values(b.damage.panel).filter((q) => q > 0).length}/9 panels, ${b.damage.spilt} things out, ${b.damage.wheelOff.filter(Boolean).length} wheels off, ${b.mass.toFixed(0)} kg`;
  for (const v of [4, 8, 14, 20]) {
    // another car into its side, into its tail, and it into somebody parked across its path
    for (const [name, at, ang, go] of [['its flank', { x: -5, y: 12 }, -Math.PI / 2, 1], ['its tail', { x: -20, y: 0.4 }, 0, 1], ['a parked car', { x: 12, y: 0 }, Math.PI / 2, 0]] as const) {
      const p = pair(PLAYER_MODELS[1]), c = new Car(PLAYER_MODELS[2], 'C', '#fff', 3, at, ang);
      if (go) c.vel = { x: Math.cos(ang) * v, y: Math.sin(ang) * v }; else { p.a.rig.body.v[0] = p.b.rig.body.v[0] = v; }
      p.w.cars.push(c); p.w.stand();
      let fast = 0; p.run(go ? Math.min(6, 16 / v + 1.5) : 12 / v + 1.5, 0, 0, 0, () => { for (const q of p.w.cars) fast = Math.max(fast, q.speed); });
      if (fast > v * 1.35) fail(`speed from nowhere: ${fast.toFixed(1)} from ${v}`);
      console.log(`${v} m/s, ${name}:`.padEnd(24), left(p.b), p.a.rig.tow ? `coupling ${(p.a.rig.tow.health * 100).toFixed(0)}%` : 'PARTED', `hitter chassis ${c.damage.chassis.toFixed(2)}, tower ${p.a.damage.chassis.toFixed(2)}`);
    }
  }
}
console.log(bad ? `${bad} FAILED` : 'towing ok');
process.exitCode = bad ? 1 : 0;
