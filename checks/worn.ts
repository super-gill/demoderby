import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { Figure8Profile, RaceProfile } from '../src/game/ai/race';
import { bowl, figureEight, oval, rallycross, testCircuit } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, DRIVEN_COACH } from '../src/sim/data';
import { NO_INPUT } from '../src/sim/types';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * What the ground alone does to each vehicle: driven by itself, minute by minute, over dirt that wears as it goes round.
 * Damage, knocks to wheels and bodywork, and how hard it is thrown about (rms of the jolts, m/s2 and rad/s2), next to hard dirt.
 * node checks/go.mjs worn [figure8|oval|circuit|rallycross|pit] [vehicle or all] [minutes]
 */
const place = process.argv[2] ?? 'figure8', who = process.argv[3] ?? 'all', mins = +(process.argv[4] ?? 4);
const make = { figure8: figureEight, oval, circuit: testCircuit, rallycross, pit: bowl }[place]!;
for (const m of [...CAR_MODELS, DRIVEN_COACH].filter((q) => who === 'all' || q.id === who || q.name.toLowerCase() === who)) for (const soft of [0, 1]) {
  const arena = make(soft), w = new World(arena, 'track', 3), s = arena.spawns[0], c = new Car(m, m.name, '#fff', 1, s.p, s.angle);
  c.isPlayer = true; w.cars = [c]; w.raceLaps = 999;
  const ai = new AIDriver(c.id, 5, rollPersonality(new Rng(5), { skill: 0.8 }), arena.crossings?.length ? Figure8Profile : RaceProfile);
  w.stand();
  const spy = w as unknown as Record<string, (...a: any[]) => unknown>, hurt = spy.damageCar.bind(w), knock = spy.knocked.bind(w);
  let wheel = 0, body = 0, hits = 0, falling = false, worst = 0;
  spy.damageCar = (...a: any[]) => { if (!falling) hits++; return hurt(...a); };
  spy.knocked = (q: Car, k: any, ...r: any[]) => { falling = true; if (k.wheel === undefined) body++; else wheel++; worst = Math.max(worst, k.speed); knock(q, k, ...r); falling = false; };
  const out: string[] = [];
  for (let min = 0; min < mins; min++) {
    let up = 0, turn = 0, lean = 0, thumps = 0, scrapes = 0, v = 0, n = 0, light = 0;
    wheel = body = hits = worst = 0;
    for (let i = 0; i < 3600; i++) {
      const b = c.rig.body, z = b.v[2], q = [...b.w], t = i / 60;
      // in the pit: figures of eight at whatever speed the pedal gives
      w.step(1 / 60, new Map([[c.id, c.wrecked ? NO_INPUT : place === 'pit' ? { ...NO_INPUT, throttle: c.speed < 9 ? 1 : 0.2, steer: t % 14 < 7 ? 1 : -1 } : ai.update(w, 1 / 60)]]));
      for (const e of w.events.splice(0)) if (e.t === 'land' && e.loud > 0.4) thumps++;
      up += ((b.v[2] - z) * 60) ** 2; turn += (((b.w[0] - q[0]) * 60) ** 2 + ((b.w[1] - q[1]) * 60) ** 2); lean = Math.max(lean, Math.abs(c.roll)); v += c.speed; n++;
      if (c.rig.scraping) scrapes++; if (c.rig.gear.load.filter((l) => l > 0).length < 4) light++;
    }
    const d = c.damage;
    out.push(`   min ${min + 1}: ${(v / n).toFixed(1)} m/s, jolts ${Math.sqrt(up / n).toFixed(1)} up ${Math.sqrt(turn / n).toFixed(1)} turning, most lean ${(lean * 57.3).toFixed(0)}, a wheel off the ground ${((light / n) * 100).toFixed(0)}%, body touching ${((scrapes / n) * 100).toFixed(1)}%, thumps ${thumps}, knocks: wheel ${wheel} body ${body} wall ${hits} (worst ${worst.toFixed(1)} m/s). Frame ${(d.chassis * 100).toFixed(0)} engine ${(d.engine * 100).toFixed(0)} wheels ${d.wheels.map((x) => (x * 100).toFixed(0)).join('/')} steering ${(d.steering * 100).toFixed(0)}${c.wrecked ? ' WRECKED' : ''}`);
  }
  console.log(`${m.name} on ${soft ? 'soft' : 'hard'} dirt, ${place}\n${out.join('\n')}`);
}
