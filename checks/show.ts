import { stadium } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, COACH, MONSTER_TRUCK } from '../src/sim/data';
import { poseOf, setUpright } from '../src/sim/pose';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * Hits on the ramps of the Dirt Dome, a bit crooked and flat out, on the old physics and the new: how often it goes over, comes
 * back round, gets saved, and what it scores. node checks/go.mjs show [hits] [first] [throttle in the air]
 */
const hits = +(process.argv[2] ?? 60), first = +(process.argv[3] ?? 0), gas = +(process.argv[4] ?? 1), secs = 9;
for (const neu of [false, true]) {
  const seen: Record<string, number> = {};
  let score = 0, over = 0, down = 0, tipped = 0, air = 0, lost = 0, stands = 0;
  for (let k = first; k < first + hits; k++) {
    const arena = stadium(), w = new World(arena, 'freestyle', k + 1, secs), rng = new Rng(k * 77 + 5), j = arena.jumps![k % arena.jumps!.length];
    // from in front of the ramp, off line and at an angle
    const run = j.up + rng.range(6, 14), off = rng.range(-3.5, 3.5), a = Math.atan2(j.dir.y, j.dir.x) + rng.range(-0.25, 0.25), v = rng.range(12, 21);
    const c = new Car(MONSTER_TRUCK, 'You', '#fff', 7, { x: j.p.x - j.dir.x * run - j.dir.y * off, y: j.p.y - j.dir.y * run + j.dir.x * off }, a);
    c.isPlayer = true; w.cars.push(c); c.mon!.settle(c, arena);
    for (const q of arena.parked!) if (Math.hypot(q.p.x - j.p.x, q.p.y - j.p.y) < 45) w.cars.push(new Car(q.kind === 'coach' ? COACH : CAR_MODELS.find((m) => m.cls === q.kind) ?? rng.pick(CAR_MODELS), 'Scrap', '#888', 9, q.p, q.angle));
    for (const o of w.cars) if (o !== c) o.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    c.vel = { x: Math.cos(a) * v, y: Math.sin(a) * v };
    if (neu) w.useRigs();
    w.startShow(); w.countdown = 0;
    let was = false;
    for (let i = 0; i < secs * 60; i++) {
      const at = poseOf(c), steer = at.tipped && Math.abs(c.roll) > 0.35 ? -Math.sign(c.roll) : 0;
      const throttle = at.stand > 0 && at.F > 0.8 ? 0 : c.air > 0 ? gas : 1;
      if (at.settled) { down++; setUpright(c, arena, w.cars); w.show!.helped(); }
      if (at.tipped) tipped += 1 / 60;
      if (at.tipped && !was) stands++;
      was = at.tipped;
      if (c.air > 0) air += 1 / 60;
      w.step(1 / 60, new Map([[c.id, { throttle, brake: 0, steer, handbrake: false }]]));
      for (const e of w.events) { if (e.t === 'over' && e.car === c.id) over++; if (e.t === 'points') { const n = e.reason.replace(/ x[\d.]+$|[\d.]+m?s?| \d+m|FLATTENED.*/g, (q) => (q.startsWith('FLAT') ? 'FLATTENED' : '')).trim(); seen[n] = (seen[n] ?? 0) + 1; } }
      w.events = [];
    }
    score += w.show!.score; lost += 1 - c.damage.chassis;
  }
  console.log(neu ? 'NEW' : 'OLD', `score ${(score / hits).toFixed(0)}, tipped up ${stands} times for ${(tipped / hits).toFixed(1)}s, over ${over}, stayed down ${down}, air ${(air / hits).toFixed(1)}s, chassis lost ${((lost / hits) * 100).toFixed(1)}%`);
  console.log('   ', Object.entries(seen).filter(([n]) => !n.startsWith('FIRST')).sort((a, b) => b[1] - a[1]).map(([n, q]) => `${n} ${q}`).join(', '));
}
