import { AIDriver } from '../src/game/ai/driver';
import { rollPersonality } from '../src/game/ai/personality';
import { RoughProfile } from '../src/game/ai/rough';
import { MENU } from '../src/game/events';
import { startEvent } from '../src/game/events/start';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { landOf } from '../src/sim/land';
import { EVERYTHING } from '../src/sim/garage';
import { Rng } from '../src/sim/vec';

/**
 * One vehicle on every map there is, driven by a rival's brain for a while: does it get about, stay inside, and last?
 *   node checks/go.mjs anywhere [part of a vehicle's name] [seconds]
 */
const who = process.argv[2] ?? '', secs = +(process.argv[3] ?? 40);
for (const model of EVERYTHING.filter((m) => m.name.includes(who))) {
  const seen = new Set<string>();
  for (const def of MENU.flatMap((g) => g.events)) {
    const name = def.arena({ secs: 120, size: 1 }).name;
    if (seen.has(name)) continue;
    seen.add(name);
    const run = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => new AIDriver(c.id, 5, rollPersonality(new Rng(3), { skill: 0.7 }), def.ai) },
      { seed: 7, show: { secs: 120, size: 1 }, store: { get: () => null, set: () => {} }, say: { push: () => {}, flash: () => {} } });
    const { w, me } = run, keys = new Rng(5), idle = (def.mode !== 'track' && def.mode !== 'lcs') || (def.ai === RoughProfile && !me.truck);
    let far = 0, over = 0, out = 0, top = 0, odd = '', was = false, t = 0, steer = 0;
    for (; t < secs && !w.finished && !me.wrecked; t += 1 / 60) {
      const { x, y } = me.pos, inputs = new Map(run.controllers.map((c) => [c.carId, c.update(w, 1 / 60)]));
      // nowhere to race to: just drive about
      if (idle) { if (keys.next() < 0.03) steer = Math.floor(keys.next() * 3) - 1; inputs.set(me.id, { throttle: t % 7 < 5.5 ? 1 : 0, brake: t % 7 < 5.5 ? 0 : 1, steer, handbrake: false }); }
      w.step(1 / 60, inputs);
      const d = Math.hypot(me.pos.x - x, me.pos.y - y);
      if (!Number.isFinite(d)) { odd = 'LOST'; break; }
      far += d; top = Math.max(top, me.speed);
      if (!w.arena.inside(me.pos, 0)) out += 1 / 60;
      if (me.rig.over && !was) over++;
      was = me.rig.over;
      if (me.rig.settled) me.rig.right(landOf(w.arena));
    }
    if (far / t < 1.5) odd ||= 'HARDLY MOVED';
    console.log(`${model.name.padEnd(11)} ${name.padEnd(20)} ${(far / t * 3.6).toFixed(0).padStart(4)} km/h usual, ${(top * 3.6).toFixed(0).padStart(4)} top, over ${over}, outside ${out.toFixed(1)} s, chassis ${(Math.max(0, me.damage.chassis) * 100).toFixed(0)}${me.wrecked ? `, wrecked at ${t.toFixed(0)} s` : ''} ${odd}`);
  }
}
