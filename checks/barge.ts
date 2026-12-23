import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { GAMES, eventFor } from '../src/game/events/arcade';
import { ALL_PLACES } from '../src/game/events/places';
import { startEvent } from '../src/game/events/start';
import type { Car } from '../src/sim/car';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { EVERYTHING } from '../src/sim/garage';
import { inPool } from '../src/sim/pool';
import type { ControlInput } from '../src/sim/types';
import { Rng, clamp, wrapAngle } from '../src/sim/vec';

/**
 * Races with a menace in the player's seat: quick, but swerving into whoever is near, above all on the way into water, and
 * now and then stopping dead in it. How many rivals get home all the same, what wrecked the others and where, and the pile-ups:
 * three or more within 12 m, nearly stopped. With `block` it is worse: every lap it stops dead in the middle of the first water it
 * comes to, for 20 s. node checks/go.mjs barge [part of a vehicle's name] [place] [how many] [first seed] [block]
 */
const [, , who = 'Gladys', where = 'proving', many = '4', first = '1', block] = process.argv;
const at = ALL_PLACES.find((p) => p.id === where)!, model = EVERYTHING.find((m) => m.name.includes(who))!, race = GAMES.find((g) => g.id === 'race')!;
const sums = { home: 0, field: 0, wrecks: 0, wet: 0, piles: 0, held: 0 };
for (let seed = +first; seed < +first + +many; seed++) {
  const def = eventFor({ model, at, game: race, crowd: 'same', towing: false }), rng = new Rng(seed * 77);
  const { w, controllers } = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, { ...rollPersonality(new Rng(seed), { skill: 0.95 }), skill: 0.95 }, def.aiFor?.(model) ?? def.ai) },
    { seed, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
  const me = w.racers.find((c) => c.isPlayer)!, pools = w.arena.pools ?? [], line = w.arena.centerline!;
  const wet = (x: number, y: number) => pools.findIndex((q) => inPool(q, x, y)), place = (c: Car) => { const k = wet(c.pos.x, c.pos.y); return k < 0 ? 'the track' : `${pools[k].of} ${k + 1}`; };
  const soon = (c: Car) => { for (let k = 0; k < 25; k++) { const p = line[(c.trackIdx + k) % line.length]; if (wet(p.x, p.y) >= 0) return true; } return false; };
  let sat = 0, mood = 0, evil = false, halt = 0, parked = 0, piles = 0, piled = -99, held = 0; const lost: string[] = [], last = new Map<number, string>(), was = new Set<number>();
  while (!w.finished && w.time < 420) {
    const keys = new Map<number, ControlInput>(controllers.map((c) => [c.carId, c.update(w, 1 / 60)]));
    if (!me.wrecked && !me.finished && w.countdown <= 0) {
      if ((mood -= 1 / 60) < 0) { mood = 1 + rng.next() * 3; evil = rng.next() < (soon(me) ? 0.8 : 0.35); if (wet(me.pos.x, me.pos.y) >= 0 && rng.next() < 0.3) halt = 1.5; }
      const near = w.racers.filter((c) => c !== me && !c.wrecked).map((c) => ({ c, d: Math.hypot(c.pos.x - me.pos.x, c.pos.y - me.pos.y), a: wrapAngle(Math.atan2(c.pos.y - me.pos.y, c.pos.x - me.pos.x) - me.angle) })).filter((q) => q.d < 22 && Math.abs(q.a) < 2).sort((p, q) => p.d - q.d)[0];
      if (block) { evil = false; halt = 0; const k = wet(me.pos.x, me.pos.y); if (k >= 0 && sat !== me.laps + 1 && line.some((p) => wet(p.x, p.y) === k && Math.hypot(p.x - me.pos.x, p.y - me.pos.y) < 6 && wet(line[(line.indexOf(p) + 5) % line.length].x, line[(line.indexOf(p) + 5) % line.length].y) !== k)) { sat = me.laps + 1; parked = w.time + 20; } if (w.time < parked) halt = 1; }
      if ((halt -= 1 / 60) > 0) keys.set(me.id, { throttle: 0, brake: me.speed > 1 ? 1 : 0, steer: 0, handbrake: false });
      else if (evil && near && !me.rig.over) keys.set(me.id, { throttle: 1, brake: 0, steer: clamp(near.a * 2.5, -1, 1), handbrake: false });
    }
    w.step(1 / 60, keys);
    for (const e of w.events.splice(0)) if (e.t === 'impact') { const s = `${e.b >= 0 ? (e.a === me.id || e.b === me.id ? 'you' : 'rival') : 'ground'} at ${place(w.cars.find((c) => c.id === e.a)!)}`; last.set(e.a, s); if (e.b >= 0) last.set(e.b, s); }
    const going = w.racers.filter((c) => !c.finished && (!c.wrecked || c.speed < 2));
    for (const c of w.racers) if (c.wrecked && !was.has(c.id)) { was.add(c.id); if (c !== me) { lost.push(`${last.get(c.id) ?? '?'} lap ${c.laps + 1}`); sums.wrecks++; if (wet(c.pos.x, c.pos.y) >= 0) sums.wet++; } }
    if (w.time > 8) {
      const slow = going.filter((c) => c.speed < 3 && !c.wrecked), at = slow.find((c) => slow.filter((o) => Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y) < 12).length >= 3);
      if (at) { if (w.time - piled > 6) piles++; piled = w.time; held += 1 / 60; }
    }
  }
  const rivals = w.racers.filter((c) => c !== me), home = rivals.filter((c) => c.finished).length, bests = rivals.map((c) => c.bestLap).filter(Boolean).sort((a, b) => a - b);
  sums.home += home; sums.field += rivals.length; sums.piles += piles; sums.held += held;
  console.log(`race ${seed}: rivals home ${home} of ${rivals.length}, you ${me.wrecked ? 'wrecked' : me.finished ? 'home' : 'still out'}, best rival laps ${bests.map((b) => b.toFixed(0)).join(' ')}, pile-ups ${piles} lasting ${held.toFixed(0)} s${lost.length ? `\n   lost: ${lost.join('; ')}` : ''}`);
}
console.log(`all: rivals home ${sums.home} of ${sums.field}, wrecked ${sums.wrecks} (${sums.wet} in the wet), pile-ups ${sums.piles} lasting ${sums.held.toFixed(0)} s`);
