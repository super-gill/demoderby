import { provingGround } from '../src/sim/proving';
import { Car } from '../src/sim/car';
import { EVERYTHING } from '../src/sim/garage';
import { ControlInput } from '../src/sim/types';
import { Rng, clamp, wrapAngle } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * Laps of the Proving Ground on keys, as a person drives it: foot down, steering in stabs, lifting off only for what they can see is too tight.
 * How often the tail comes right round or it goes over, and what it was doing just before. node checks/go.mjs spins [vehicle ids] [goes] [hard] [front] [why]
 */
const args = process.argv.slice(2), ids = (args[0] ?? 'doris,nora,barry,grandad').split(','), goes = +(args[1] ?? 12), hard = args.includes('hard'), front = args.includes('front'), why = args.includes('why');
const SECS = 60, place = () => { const a = provingGround(hard ? 0 : 1); if (args.includes('dry') || args.includes('flat')) a.pools = undefined; if (args.includes('flat')) a.terrain = undefined; return a; };
const tweak = args.filter((q) => q.includes('=')).map((q) => q.split('='));
for (const id of ids) {
  const model = EVERYTHING.find((m) => m.id === id)!;
  let spins = 0, rolls = 0, dist = 0, time = 0; const before = { flew: 0, tailUp: 0, grounded: 0 }, slips: number[] = [], list: string[] = [], legs: Record<string, number> = {};
  for (let seed = 1; seed <= goes; seed++) {
    const a = place(), w = new World(a, 'sandbox', seed), r = new Rng(seed * 31 + 7), line = a.centerline!, n = line.length;
    let at = Math.floor((seed / goes) * n);
    const head = (i: number) => { const p = line[i % n], q = line[(i + 2) % n]; return Math.atan2(q.y - p.y, q.x - p.x); };
    const c = new Car(model, 'x', '#fff', 1, line[at], head(at)); c.isPlayer = true; for (const [k, v] of tweak) if (k in c.handling) (c.handling as any)[k] = +v; else (c.model.monster as any)[k] = +v; w.cars.push(c); w.stand();
    const nerve = r.range(0.75, 1.1), aim = r.range(0.7, 1.1); let steer = 0, key = 0, look = 0, spun = 0, calm = 9, over = false, log: string[] = [], lift = false, up = 9, air = 0, flew = 9;
    for (let i = 0; i < SECS * 60; i++) {
      let best = 1e9; const from = at; for (let k = -4; k < 14; k++) { const q = line[(from + k + n) % n], d = Math.hypot(q.x - c.pos.x, q.y - c.pos.y); if (d < best) { best = d; at = (from + k + n) % n; } }
      if (best > 26 || (c.speed < 1.5 && (look += 0) === 0 && calm > 4 && i > 240)) { at = (at + 8) % n; c.pos = { ...line[at] }; c.angle = head(at); c.vel = { x: 0, y: 0 }; c.angVel = 0; ((c.rig.placed = false), w.stand()); calm = 0; over = false; steer = 0; continue; }
      if (i % 9 === 0) {
        // decides a few times a second, as people do
        const ahead = Math.round((5 + c.speed * 0.75) / 2 * aim), t = line[(at + ahead) % n], err = wrapAngle(Math.atan2(t.y - c.pos.y, t.x - c.pos.x) - c.angle) - c.angVel * 0.22 - (c.speed > 4 ? 0.5 * Math.atan2(c.vel.y * c.forward.x - c.vel.x * c.forward.y, c.vel.x * c.forward.x + c.vel.y * c.forward.y) : 0);
        key = Math.abs(err) < 0.09 ? 0 : Math.sign(err);
        let want = 40; for (let k = 4; k < 30; k += 2) { const bend = Math.abs(wrapAngle(head((at + k + 6) % n) - head((at + k) % n))) / 12; if (bend > 0.01) want = Math.min(want, Math.sqrt((9.5 * nerve) / bend) + k * 0.25); }
        lift = c.speed > want || Math.abs(Math.atan2(c.vel.y * c.forward.x - c.vel.x * c.forward.y, c.vel.x * c.forward.x + c.vel.y * c.forward.y)) > 0.5;
      }
      const rate = !key ? 7 : Math.sign(key) !== Math.sign(steer) && steer ? 9 : 4.5; steer += clamp(key - steer, -rate / 60, rate / 60);
      const input: ControlInput = { throttle: lift ? 0 : 1, brake: 0, steer, handbrake: false, frontOnly: front };
      w.step(1 / 60, new Map([[c.id, input]])); w.events = [];
      const f = c.forward, vF = c.vel.x * f.x + c.vel.y * f.y, vR = c.vel.y * f.x - c.vel.x * f.y, slip = c.speed > 6 ? Math.atan2(vR, vF) * 57.3 : 0, g = c.rig.gear;
      dist += c.speed / 60; time += 1 / 60; calm += 1 / 60; up = g.load[2] + g.load[3] < c.mass * 0.7 ? 0 : up + 1 / 60; air = g.down ? 0 : air + 1 / 60; flew = air > 0.2 ? 0 : flew + 1 / 60;
      const note = () => { if (flew < 1.5) before.flew++; else if (up < 1.2) before.tailUp++; else before.grounded++; };
      if (c.speed > 6 && !c.rig.over) slips.push(Math.abs(slip));
      if (why) log.push(`${(i / 60).toFixed(2)} v${c.speed.toFixed(0)} slip${slip.toFixed(0)} yaw${(c.angVel * 57.3).toFixed(0)} key${steer.toFixed(1)} lk${(g.steered[0] * 57.3).toFixed(0)}/${(g.steered[2] * 57.3).toFixed(0)} ${lift ? 'off' : 'ON '} load ${g.load.map((q) => (q / 1000).toFixed(0)).join(' ')} wet ${g.buoy.map((q) => (q / 1000).toFixed(0)).join(' ')} roll${(c.roll * 57.3).toFixed(0)} spin${g.tread.map((q) => (q - vF).toFixed(0)).join(' ')}`);
      const name = () => { let s = ''; for (const q of a.sections ?? []) if (at >= q.from) s = q.name; return s; };
      if (Math.abs(slip) > 60 && calm > 3 && !c.rig.over) { spins++; note(); calm = 0; legs[name()] = (legs[name()] ?? 0) + 1; if (why) list.push(`SPIN ${id} go ${seed} ${name()}\n` + log.slice(-96).filter((_, k) => k % 8 === 0).join('\n')); }
      if (c.rig.over && !over) { rolls++; over = true; calm = 0; legs[name()] = (legs[name()] ?? 0) + 1; if (why) list.push(`ROLL ${id} go ${seed} ${name()}\n` + log.slice(-96).filter((_, k) => k % 8 === 0).join('\n')); }
      if (over) { spun += 1 / 60; if (spun > 2.5) { spun = 0; if (c.rig.over) { at = (at + 4) % n; c.pos = { ...line[at] }; c.angle = head(at); c.vel = { x: 0, y: 0 }; c.angVel = 0; ((c.rig.placed = false), w.stand()); } over = false; calm = 0; } }
    }
  }
  slips.sort((x, y) => x - y);
  if (why) console.log(list.join('\n\n'));
  const pc = (q: number) => slips[Math.floor(slips.length * q)]?.toFixed(0);
  console.log(`${id.padEnd(9)} ${(dist / 1000).toFixed(1)} km at ${((dist / time) * 3.6).toFixed(0)} km/h: ${(spins / dist * 1000).toFixed(2)} spins, ${(rolls / dist * 1000).toFixed(2)} rolls a km (${spins}, ${rolls}). slip half ${pc(0.5)} most ${pc(0.9)} worst ${pc(0.98)}  before ${JSON.stringify(before)}`);
}
