import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { RoughProfile } from '../src/game/ai/rough';
import { TruckRacer } from '../src/game/ai/truck';
import { JUMP_LIP, JUMP_ZONE, SPRINT, bigJump, grid, jumpSafe, sprintTrack } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { DESERT_RACE } from '../src/game/events/race';
import { CAR_MODELS, MONSTER_TRUCK } from '../src/sim/data';
import { EVERYTHING } from '../src/sim/garage';
import { JumpTry, Sprint } from '../src/sim/events';
import { rattlesnakeRun } from '../src/sim/rattlesnake';
import { NO_INPUT } from '../src/sim/types';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/** The truck events: node checks/go.mjs events [sprint|jump|baja] [how many] [soft: 1 for ground that ruts] [vehicle, instead of the usual] */
const only = process.argv[2] ?? 'all', many = +(process.argv[3] ?? 0), soft = +(process.argv[4] ?? 0);
const who = process.argv[5] ? EVERYTHING.find((m) => m.name.includes(process.argv[5])) : undefined, field = who ? [who] : DESERT_RACE.rivals!.models!;
const f = (x: number, d = 1) => x.toFixed(d);
const on = (name: string, go: () => string) => { if (only === 'all' || only === name) console.log(`${name}: ${go()}`); };

// how quick rivals of each round are, and whether they get home
on('sprint', () => [0, 0.4, 1].map((skill) => {
  const times: number[] = []; let lost = 0, over = 0;
  for (let seed = 1; seed <= (many || 6); seed++) {
    const arena = sprintTrack(1, soft), w = new World(arena, 'event', seed), ai = [0, 1].map((k) => {
      const s = arena.spawns[k], c = new Car(who ?? MONSTER_TRUCK, 'R' + k, '#fff', k, s.p, s.angle);
      w.cars.push(c);
      return new TruckRacer(c.id, seed + k * 50, skill, Math.sign(s.p.y));
    });
    // the scrap they drive over, which is half the race
    const rng = new Rng(seed);
    for (const q of arena.parked!) { const u = new Car(rng.pick(CAR_MODELS), 'Scrap', '#888', 1, q.p, q.angle); u.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true }; w.cars.push(u); }
    const race = (w.event = new Sprint(w, SPRINT.postX, SPRINT.postY, SPRINT.startX + 4));
    w.stand();
    while (!w.finished && w.time < 125) { w.step(1 / 60, new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)]))); over += w.events.splice(0).filter((e) => e.t === 'over').length; }
    times.push(...race.times.values()); lost += 2 - race.times.size;
  }
  return `skill ${skill} ${f(times.reduce((a, b) => a + b, 0) / times.length)} s (${f(Math.min(...times))} to ${f(Math.max(...times))}), ${lost} not home, ${over} rolls`;
}).join(' | '));

// flat out from further and further back along the run-up: how far it flies, and which of them count
on('jump', () => [6, 10, 14].map((cars) => `${cars} cars ` + [14, 18, 22, 26, 40].map((lift) => {
  const arena = bigJump(cars, 1, soft), w = new World(arena, 'event', 3), rng = new Rng(4), s = arena.spawns[0], c = new Car(who ?? MONSTER_TRUCK, 'You', '#fff', 7, s.p, s.angle);
  c.isPlayer = true; w.cars.push(c);
  for (const q of arena.parked!) { const p = new Car(rng.pick(CAR_MODELS), 'Scrapper', '#888', 1, q.p, q.angle); p.controls = { ...NO_INPUT, handbrake: true }; w.cars.push(p); }
  const e = new JumpTry(w, c, cars, JUMP_LIP, jumpSafe(cars) - 1.5, JUMP_ZONE + 1.5);
  w.event = e;
  w.stand();
  while (!w.finished && w.time < 40) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: c.speed < lift && c.air === 0 ? 1 : 0 }]])); w.events = []; }
  const r = e.result;
  return r ? `${f(r.launch, 0)}m/s ${f(r.dist, 0)}m ${r.why.replace(/^\d+ CARS /, '').toLowerCase()}` : 'no result';
}).join(', ')).join(' | '));

// the desert race
on('baja', () => {
  const t = { best: [] as number[], home: 0, wrecked: 0, over: 0, chassis: 0, win: 0, ms: 0, n: 0 }, runs = many || 1;
  for (let seed = 1; seed <= runs; seed++) {
    const arena = rattlesnakeRun(soft), w = new World(arena, 'track', seed), rng = new Rng(seed * 31), ai: AIDriver[] = [];
    arena.spawns = grid(arena.centerline!, arena.trackWidth!);
    w.raceLaps = 2;
    [0.95, 0.8, 0.6, 0.4, 0.2].forEach((skill, i) => {
      const s = arena.spawns[i], c = new Car(field[i % field.length], 'D' + i, '#fff', i, s.p, s.angle);
      w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, rollPersonality(rng, { skill }), RoughProfile));
    });
    w.stand();
    while (!w.finished && w.time < 420) {
      const keys = new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)])), at = performance.now();
      w.step(1 / 60, keys); t.ms += performance.now() - at; t.n++;
      t.over += w.events.splice(0).filter((e) => e.t === 'over').length;
    }
    w.cars.forEach((c, i) => { t.best[i] = (t.best[i] ?? 0) + (c.bestLap || NaN) / runs; t.chassis += (Math.max(0, c.damage.chassis) * 100) / 5 / runs; });
    t.win += w.flagAt / runs; t.home += w.finishOrder.length / runs; t.wrecked += w.cars.filter((c) => c.wrecked).length / runs;
  }
  return `best laps ${t.best.map((b) => f(b)).join(' ')}, won in ${f(t.win, 0)} s, ${f(t.home)} of 5 home, ${f(t.wrecked)} wrecked, ${t.over} rolls, chassis ${f(t.chassis, 0)}, ${f(t.ms / t.n, 2)} ms a frame`;
});
