import { AIDriver } from '../src/game/ai/driver';
import { DerbyProfile } from '../src/game/ai/derby';
import { rollPersonality } from '../src/game/ai/personality';
import { Figure8Profile, RaceProfile } from '../src/game/ai/race';
import { CARAVAN_OVAL } from '../src/game/events/race';
import { bring, makeRoom } from '../src/game/events/start';
import { NIGHT_EVENTS, Night, restBetweenEvents } from '../src/game/night';
import { bowl, figureEight, oval } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { DRIVEN_COACH, CAR_MODELS } from '../src/sim/data';
import { Damage, Loadout } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/** Whole banger nights, damage and pit work carried through, with a rival's brain in the player's seat: node checks/go.mjs night [nights] [duchess] [soft: 1 for ground that ruts] [first night: 1] */
const nights = +(process.argv[2] ?? 3), coach = process.argv[3] === 'duchess', soft = +(process.argv[4] ?? 0);
const plain = { bullBar: false, radiator: 'stock', cage: 'none', tyres: 'street', engineTune: 'stock', fuelCell: false } as Loadout;
const sums = NIGHT_EVENTS.map(() => ({ out: 0, chassis: 0, over: 0, secs: 0, mine: 0, place: 0 }));
// (a night of its own for each number from here on, so several can be run at once)
const first = +(process.argv[5] ?? 1);
for (let seed = first; seed < first + nights; seed++) {
  const rng = new Rng(seed * 7), night = new Night({ model: coach ? DRIVEN_COACH : CAR_MODELS[1], color: '#fff', loadout: plain }, seed);
  const me = rollPersonality(rng, {});
  while (!night.done) {
    const ev = night.event, arena = ev.venue === 'pit' ? bowl(soft) : ev.venue === 'figure8' ? figureEight(soft) : oval(soft), w = new World(arena, ev.venue === 'pit' ? 'lcs' : 'track', seed + night.idx), ai: AIDriver[] = [];
    const tow = ev.venue === 'caravans' ? CARAVAN_OVAL.tow : undefined;
    if (coach || tow) makeRoom(arena, coach ? 0 : undefined, !!tow);
    w.mustTow = !!tow;
    night.entrants.forEach((e, i) => {
      restBetweenEvents(e.damage);
      const c = new Car(e.model, e.name, e.color, i, arena.spawns[i].p, arena.spawns[i].angle, e.loadout);
      c.damage = e.damage; c.updateExtents(); c.applyHandling();
      w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, e.pers ?? me, ev.venue === 'pit' ? DerbyProfile : ev.venue === 'figure8' ? Figure8Profile : RaceProfile));
      if (tow) bring(w, c, tow);
    });
    if (ev.laps) w.raceLaps = ev.laps;
    w.stand();
    const s = sums[night.idx], was = new Set<Car>();
    while (!w.finished && w.time < 300) {
      w.step(1 / 60, new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)]))); w.events = [];
      for (const c of w.cars) if (c.rig.over) { if (!was.has(c)) { was.add(c); s.over++; } } else was.delete(c);
    }
    const order = w.raceLaps ? w.standings() : w.racers.sort((a, b) => (a.wrecked !== b.wrecked ? (a.wrecked ? 1 : -1) : a.wrecked ? b.wreckedAt - a.wreckedAt : b.score - a.score));
    s.out += w.racers.filter((c) => c.wrecked).length; s.secs += w.time; s.chassis += w.racers.reduce((t, c) => t + Math.max(0, c.damage.chassis), 0) / 8;
    s.mine += Math.max(0, w.cars[0].damage.chassis); s.place += order.indexOf(w.cars[0]) + 1;
    night.record(order.map((c) => w.racers.indexOf(c)), new Set());
    night.pitRivals(rng);
    // the player's own crew, bodging the frame
    const d: Damage = night.entrants[0].damage; d.chassis = Math.min(1, Math.max(0, d.chassis) + 0.4); d.engine = Math.max(0.6, d.engine);
    for (let i = 0; i < 4; i++) if (d.wheelOff[i]) { d.wheelOff[i] = false; d.wheels[i] = 0.55; }
  }
}
console.log(`${coach ? 'in Duchess: ' : ''}` + sums.map((s, i) => `${NIGHT_EVENTS[i].name.toLowerCase()} ${(s.secs / nights).toFixed(0)} s, ${(s.out / nights).toFixed(1)} wrecked, ${(s.over / nights).toFixed(1)} rolled, frames left at ${((s.chassis / nights) * 100).toFixed(0)}, first car P${(s.place / nights).toFixed(1)} with ${((s.mine / nights) * 100).toFixed(0)}`).join(' | '));
