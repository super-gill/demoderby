import { stadium } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, DRIVEN_COACH, MONSTER_TRUCK, TROPHY_TRUCK } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';

/**
 * At the same ramp again and again as the ground round it gets churned, from both ends, past either side and across the
 * front, at three speeds: does anything knock it back before it is on the ramp? It hits the ramps themselves now and then,
 * so knocks of more than KNOCK m/s in a frame are counted against the same runs on a hard floor.
 * node checks/go.mjs ramps [part of a vehicle's name] [part of a ramp's name] [trace]
 */
const only = process.argv[2] ?? 'Doris', which = process.argv[3] ?? '', trace = process.argv[4] === 'trace';
const KNOCK = 0.6;
const n = (x: number) => x.toFixed(1), names = stadium().jumps!.map((j) => j.name ?? '');
let bad = false;
for (const m of [MONSTER_TRUCK, TROPHY_TRUCK, DRIVEN_COACH, ...CAR_MODELS].filter((q) => q.name.includes(only))) for (let ji = 0; ji < names.length; ji++) {
  if (!names[ji].includes(which) || names.indexOf(names[ji]) !== ji) continue;
  const out = [0, 1].map((soft) => {
    let worst = 0, back = 0, shoved = 0, passes = 0, at = '';
    for (const line of ['at', 'left', 'right', 'across']) for (const way of [1, -1]) for (const v of [6, 14]) {
      const a = stadium(1, soft), j = a.jumps![ji], w = new World(a, 'sandbox', 5), foot = way > 0 ? j.up : (j.flat ?? 0) + j.down, side = j.width / 2 + j.height / (j.side ?? 9) + m.width / 2 + 1.2;
      const over = line === 'across', dx = (over ? -j.dir.y : j.dir.x) * way, dy = (over ? j.dir.x : j.dir.y) * way, run = over ? side + 10 : foot + 13, past = line === 'left' ? -side : line === 'right' ? side : 0;
      // across the front is a line square to the ramp, clear of its foot
      const mid = over ? { x: j.p.x - j.dir.x * (j.up + m.length / 2 + 1.5), y: j.p.y - j.dir.y * (j.up + m.length / 2 + 1.5) } : j.p;
      a.parked = [];
      for (let pass = 0; pass < 6; pass++) {
        // a little to one side each time, and a little crooked
        const off = past + (((pass * 3) % 5) * 0.6 - (past ? 0 : 1.2)) * (Math.sign(past) || 1), turn = over || past ? 0 : ((pass * 2) % 5) * 0.08 - 0.16, X = dx - dy * turn, Y = dy + dx * turn;
        const c = new Car(m, 'You', '#fff', 1, { x: mid.x - dx * run - dy * off, y: mid.y - dy * run + dx * off }, Math.atan2(Y, X));
        if (!a.inside(c.pos, 3)) continue;
        c.isPlayer = true; c.vel = { x: X * v, y: Y * v }; w.cars = [c]; w.invincible.add(c.id); w.stand(); passes++;
        const b = c.rig.body, hist: string[] = []; let top = 0, low = 99;
        for (let i = 0; i < 240; i++) {
          // that is the arena's own fence it is coming to, not the ramp
          if (c.rig.near?.blocks.some((q) => q.fence !== undefined)) break;
          const was = b.v[0] * dx + b.v[1] * dy;
          w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: 1 }]])); w.events = [];
          const s = (b.p[0] - mid.x) * dx + (b.p[1] - mid.y) * dy + (line === 'at' ? foot : -run), go = b.v[0] * dx + b.v[1] * dy, g = c.rig.gear;
          if (trace) hist.push(`${(i / 60).toFixed(2)} past the foot ${n(s)} going ${go.toFixed(2)} vz ${b.v[2].toFixed(2)} pitch ${(c.pitch * 57).toFixed(0)} z ${c.z.toFixed(2)} comp ${g.comp.map((x) => x.toFixed(2))} load ${g.load.map((x) => (x / 1000).toFixed(0))} pressed ${g.pressed.map((x) => (x / 1000).toFixed(0))} foot ${g.foot.map((x) => x.toFixed(2))} tread ${g.tread.map((x) => x.toFixed(0))} body ${c.rig.scraping} beside ${c.rig.beside.size}`);
          if (was - go > top) { top = was - go; if (top > worst) { worst = top; at = `${line} way ${way} at ${v} pass ${pass}: ${n(s)} m from the foot or the far end\n` + hist.slice(-9).join('\n'); } }
          low = Math.min(low, go);
          if (s > -(line === 'at' ? m.length / 2 + 0.3 : 0) || !a.inside(c.pos, 4)) break;
        }
        if (low < -0.4) back++;
        if (top > KNOCK) shoved++;
      }
    }
    return { text: `worst ${worst.toFixed(2)} m/s in a frame, knocked back on ${shoved}, sent back on ${back} of ${passes}`, worst, back, shoved, at };
  });
  if (out[1].shoved > out[0].shoved + 4 || out[1].back > out[0].back + 2) bad = true;
  console.log(`${m.name}, ${names[ji]}:`.padEnd(26), out.map((q) => q.text).join('  |  '));
  if (trace) console.log(out[1].at);
}
if (bad) process.exitCode = 1;
