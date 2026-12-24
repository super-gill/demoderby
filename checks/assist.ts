import { PlayerController, type Keyboard } from '../src/game/controllers';
import { ALL_PLACES } from '../src/game/events/places';
import { Car } from '../src/sim/car';
import { modelHandling } from '../src/sim/data';
import { EVERYTHING } from '../src/sim/garage';
import { World } from '../src/sim/world';

/**
 * What the counter steer help does for somebody on a keyboard: keys all or nothing, a fifth of a second behind what they see,
 * steering at a point down the road and lifting off when it is too far round. Laps, spins and how far the tail hangs out.
 *   node checks/go.mjs assist Gnat rallycross [km/h it holds, 0 for flat out]
 */
const [, , who = 'Gnat', where = 'rallycross', top = '0'] = process.argv;
const model = EVERYTHING.find((m) => m.name.includes(who))!, place = ALL_PLACES.find((p) => p.id === where)!, own = modelHandling(model).counterSteer;
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
for (const cs of [...new Set([0, 0.15, 0.3, 0.45, own, 1])].sort((a, b) => a - b)) {
  const arena = place.arena({ secs: 120, size: 1 }), w = new World(arena, 'track', 5), s = arena.spawns[0], line = arena.centerline!, n = line.length;
  const c = new Car(model, 'You', '#fff', 7, s.p, s.angle, undefined, { ...modelHandling(model), counterSteer: cs });
  c.isPlayer = true; w.cars.push(c); w.raceLaps = 0; w.stand(); w.countdown = 0; w.invincible.add(c.id);
  const down = new Set<string>(), kb = { has: (...k: string[]) => k.some((q) => down.has(q)) } as unknown as Keyboard, me = new PlayerController(c.id, kb);
  const seen: { off: number; slip: number; v: number }[] = [];
  let spins = 0, spun = false, wide = 0, slipping = 0, t = 0, against = 0, idle = 0, fetched = 0;
  for (; t < 120; t += 1 / 60) {
    const i = c.trackIdx, ahead = line[(i + Math.round(4 + c.speed * 0.35)) % n], off = near(Math.atan2(ahead.y - c.pos.y, ahead.x - c.pos.x) - c.angle), f = c.forward, r = c.right;
    const slip = c.speed > 3 ? Math.atan2(c.vel.x * r.x + c.vel.y * r.y, c.vel.x * f.x + c.vel.y * f.y) : 0;
    seen.push({ off, slip, v: c.speed });
    const was = seen[Math.max(0, seen.length - 12)];
    down.clear();
    if (was.off > 0.07) down.add('KeyD'); else if (was.off < -0.07) down.add('KeyA');
    if ((Math.abs(was.off) < 0.5 || c.speed < 6) && (!+top || c.speed * 3.6 < +top)) down.add('KeyW'); else if (Math.abs(was.off) > 0.9 && c.speed > 8) down.add('KeyS');
    const steer = me.update(w, 1 / 60);
    w.step(1 / 60, new Map([[c.id, steer]])); w.events = [];
    if (Math.abs(slip) > 1.1) { if (!spun) spins++; spun = true; } else if (Math.abs(slip) < 0.4) spun = false;
    if (Math.abs(slip) > 0.35) slipping++;
    if (steer.steer && c.steerAngle * steer.steer < -0.02) against++;
    if (!arena.inside(c.pos, 0)) wide++;
    // against a wall, or over: put back on the track, as R does
    idle = c.speed < 1.5 || c.rig.over ? idle + 1 / 60 : 0;
    if (idle > 1.5) { w.putBack(c); idle = 0; fetched++; }
  }
  console.log(`${model.name} on ${place.title}, help ${cs.toFixed(2)}${cs === own ? ' (as standard)' : ''}: ${(c.laps + c.trackIdx / n).toFixed(1)} laps, best ${c.bestLap.toFixed(1)} s, ${spins} spins, ${fetched} times put back, tail out ${((slipping / t) / 0.6).toFixed(0)}% of the time, wheels turned against the key ${((against / t) / 0.6).toFixed(0)}%, off the track ${((wide / t) / 0.6).toFixed(0)}%`);
}
