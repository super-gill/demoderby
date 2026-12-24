import { PlayerController, type Keyboard } from '../src/game/controllers';
import { ALL_PLACES } from '../src/game/events/places';
import { Car } from '../src/sim/car';
import { modelHandling } from '../src/sim/data';
import { EVERYTHING } from '../src/sim/garage';
import { World } from '../src/sim/world';

/**
 * The same as `assist`, for somebody on a controller: an analogue stick and trigger, a fifth of a second behind what they see,
 * with more or less of the counter steer help. `catches` is how much of a slide they steer into themselves: 0 for somebody who
 * only ever points the stick where they want to go.
 * Slow (a couple of minutes a vehicle). The differences are small beside the luck of a run, so do not read much into one line.
 *   node checks/go.mjs stick Gnat rallycross
 */
const [, , who = 'Gnat', where = 'rallycross'] = process.argv;
const model = EVERYTHING.find((m) => m.name.includes(who))!, place = ALL_PLACES.find((p) => p.id === where)!;
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const POLICIES: [string, (stick: number) => number][] = [['all of it', () => 1], ['70%', () => 0.7], ['half', () => 0.5], ['30%', () => 0.3], ['none', () => 0], ['fades as the stick moves', (s) => 1 - Math.abs(s)], ['half, fading', (s) => 1 - 0.7 * Math.abs(s)]];
for (const catches of [0, 0.5, 1]) for (const [name, help] of POLICIES) {
  const sum = { laps: 0, spins: 0, fetched: 0, against: 0, slip: 0 };
  for (const seed of [5, 6, 7]) {
    const arena = place.arena({ secs: 120, size: 1 }), w = new World(arena, 'track', seed), s = arena.spawns[0], line = arena.centerline!, n = line.length;
    const c = new Car(model, 'You', '#fff', 7, s.p, s.angle, undefined, modelHandling(model));
    c.isPlayer = true; w.cars.push(c); w.raceLaps = 0; w.stand(); w.countdown = 0; w.invincible.add(c.id);
    const kb = { has: () => false } as unknown as Keyboard, now = { throttle: 0, brake: 0, steer: 0, handbrake: false, help: 1 }, me = new PlayerController(c.id, kb, { drive: () => now });
    const seen: { off: number; slip: number }[] = [];
    let spun = false, idle = 0, t = 0;
    const look = 0.33 + seed * 0.01;
    for (; t < 90; t += 1 / 60) {
      const i = c.trackIdx, ahead = line[(i + Math.round(4 + c.speed * look)) % n], off = near(Math.atan2(ahead.y - c.pos.y, ahead.x - c.pos.x) - c.angle), f = c.forward, r = c.right;
      const slip = c.speed > 3 ? Math.atan2(c.vel.x * r.x + c.vel.y * r.y, c.vel.x * f.x + c.vel.y * f.y) : 0;
      seen.push({ off, slip });
      const was = seen[Math.max(0, seen.length - 12)];
      const want = clamp(was.off * 2.2 + was.slip * catches * 1.4, -1, 1);
      now.steer += clamp(want - now.steer, -8 / 60, 8 / 60);
      now.throttle = clamp(1.3 - Math.abs(was.off) * 1.6 - Math.abs(was.slip) * 0.6, c.speed < 6 ? 0.6 : 0, 1);
      now.brake = Math.abs(was.off) > 0.9 && c.speed > 8 ? 0.7 : 0;
      now.help = help(now.steer);
      const input = me.update(w, 1 / 60);
      w.step(1 / 60, new Map([[c.id, input]])); w.events = [];
      if (Math.abs(slip) > 1.1) { if (!spun) sum.spins++; spun = true; } else if (Math.abs(slip) < 0.4) spun = false;
      if (Math.abs(slip) > 0.35) sum.slip++;
      if (Math.abs(input.steer) > 0.15 && c.steerAngle * input.steer < -0.02) sum.against++;
      idle = c.speed < 1.5 || c.rig.over ? idle + 1 / 60 : 0;
      if (idle > 1.5) { w.putBack(c); idle = 0; sum.fetched++; }
    }
    sum.laps += c.laps + c.trackIdx / n;
  }
  console.log(`${model.name}, driver catches ${catches}, help ${name.padEnd(25)} ${(sum.laps / 3).toFixed(2)} laps, ${sum.spins} spins, ${sum.fetched} put back, tail out ${(sum.slip / 162).toFixed(0)}%, wheels against the stick ${(sum.against / 162).toFixed(0)}%`);
}
