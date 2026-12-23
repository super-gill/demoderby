import { Car } from '../src/sim/car';
import * as DATA from '../src/sim/data';
import { crush } from '../src/sim/squash';
import { NO_INPUT } from '../src/sim/types';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Tanks driven at things that are parked: a car, a car already crushed, one on its roof, and other tanks. Forwards and
 * backwards, from every side, square on and at an angle, slow and quick. How many it gets up on and right over, and how flat
 * they end up. node checks/go.mjs mount [id, or all]
 */
const who = process.argv[2] ?? 'all', every = (Object.values(DATA).flat() as DATA.CarModel[]).filter((m, i, l) => m?.id && !!m.handling && l.findIndex((q) => q?.id === m.id) === i);
const tanks = every.filter((m) => m.monster?.tracks), car = (n: string) => every.find((m) => m.name === n)!;
const things: [string, DATA.CarModel, string][] = [['a car', car('Longhorn'), ''], ['a big car', car('Ox'), ''], ['a crushed car', car('Longhorn'), 'flat'], ['one on its roof', car('Longhorn'), 'roof'], ['Beryl', DATA.TANK, ''], ['Gladys', DATA.RACING_TANK, '']];
for (const m of tanks) if (who === 'all' || m.id === who) for (const [name, what, how] of things) {
  const says: string[] = [];
  for (const back of [false, true]) {
    let on = 0, past = 0, runs = 0, over = 0, flat = 0;
    for (const v of [2, 7, 14]) for (const face of [0, 0.4, 0.8, 1.2, Math.PI / 2, 2.4]) for (const y of [0, 0.9]) {
      if (back && v === 14) continue;
      const w = new World(openGround(), 'sandbox', 4), o = new Car(what, 'Parked', '#393', 2, { x: 0, y: 0 }, face), far = (m.monster!.halfL + (what.monster?.halfL ?? what.length / 2)) + 1.5;
      const c = new Car(m, 'You', '#fff', 1, { x: -far, y }, back ? Math.PI : 0);
      w.cars.push(c, o); w.stand();
      if (how === 'flat') for (let k = 0; k < 400; k++) crush(o, { x: (k % 20) * 0.2 - 2, y: (Math.floor(k / 20) % 8) * 0.2 - 0.7 }, 90000, 1 / 60, 0);
      if (how === 'roof') { o.rig.body.aim(face, 0, Math.PI); o.rig.body.p[2] = 0.9; }
      c.rig.body.v = [v, 0, 0]; c.rig.gear.tread.fill(back ? -v : v);
      let up = false, t = 0; const z0 = c.rig.body.p[2];
      for (; t < 8 * 60; t++) {
        w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: back ? 0 : 1, brake: back ? 1 : 0 }], [o.id, { ...NO_INPUT, handbrake: true }]])); w.events = [];
        if (c.rig.body.p[2] - z0 > 0.12 && c.rig.gear.on.filter(Boolean).length >= 2) up = true;
        const dx = c.pos.x - o.pos.x, dy = c.pos.y - o.pos.y; if (Math.abs(dy) > 5) break;
        if (dx > far - 1) { past++; break; }
      }
      runs++; if (up) on++; if (c.rig.body.Z[2] < 0.5) over++; flat += o.damage.squash ? 1 - o.damage.squash.bodyAt(0, 0) : 0;
    }
    says.push(`${back ? 'backwards' : 'forwards'} up on it ${on}, right over ${past} of ${runs}, flattened ${((flat / runs) * 100).toFixed(0)}%${over ? `, rolled ${over}` : ''}`);
  }
  console.log(`${m.name.padEnd(8)}${name.padEnd(16)} ${says.join(' | ')}`);
}

/** One tank driven at another at every angle to its side, and up its back: which of them it climbs */
const angles = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90];
if (process.argv[3]) for (const m of tanks) if (who === 'all' || m.id === who) for (const what of [DATA.TANK, DATA.RACING_TANK]) {
  const row = angles.map((deg) => {
    let up = 0, runs = 0;
    for (const v of [8, 14]) for (const along of [-1, 0, 1]) {
      const w = new World(openGround(), 'sandbox', 4), a = (deg * Math.PI) / 180, o = new Car(what, 'Parked', '#393', 2, { x: 0, y: 0 }, 0), W = what.monster!.halfW;
      // its nose reaches the side `along` metres from the middle of it
      const L = m.monster!.halfL, H = m.monster!.halfW, c = new Car(m, 'You', '#fff', 1, { x: along - Math.cos(a) * L + Math.sin(a) * H - 0.3 / Math.tan(a), y: -W - 0.3 - Math.sin(a) * L - Math.cos(a) * H }, a);
      w.cars.push(c, o); w.stand(); c.rig.body.v = [Math.cos(a) * v, Math.sin(a) * v, 0]; c.rig.gear.tread.fill(v);
      const z0 = c.rig.body.p[2]; let on = false;
      for (let t = 0; t < 180; t++) { w.step(1 / 60, new Map([[c.id, { ...NO_INPUT, throttle: 1 }], [o.id, { ...NO_INPUT, handbrake: true }]])); w.events = []; if (c.rig.body.p[2] - z0 > 0.2 && c.rig.gear.on.filter(Boolean).length >= 2) on = true; }
      runs++; if (on) up++;
    }
    return `${deg}: ${up}/${runs}`;
  });
  console.log(`${m.name} into the side of ${what.name}, degrees and how often it climbs: ${row.join('  ')}`);
}
