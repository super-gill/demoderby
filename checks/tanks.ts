import { rollPersonality } from '../src/game/ai/personality';
import { MILL_POND, SCRAP_METAL, TRACK_RECORD, UP_AND_OVER } from '../src/game/events/challenges';
import { startEvent } from '../src/game/events/start';
import { DOT, RACING_DOT, RACING_TANKS, TANKS } from '../src/sim/data';
import { DEFAULT_LOADOUT } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';
import { botFor } from './bots';

/**
 * What a simple computer driver gets out of the things tanks do on their own: flattening the Crush Yard, crossing the Mill Pond, and two laps
 * of the quarry, in each tank there is.
 *   node checks/go.mjs tanks [scrap|all|pond|quarry] [runs]
 */
const [, , only = '', n = '2'] = process.argv, store = { get: () => null, set: () => {} }, say = { push: () => {}, flash: () => {} };

for (const [id, def, models] of [['scrap', SCRAP_METAL, TANKS], ['all', UP_AND_OVER, TANKS], ['pond', MILL_POND, RACING_TANKS], ['pond', MILL_POND, TANKS], ['quarry', TRACK_RECORD, RACING_TANKS]] as const) if (!only || only === id)
  for (const skill of [0.5, 0.95]) console.log(`${def.label}, a driver at ${skill}: ` + models.filter((m) => m !== DOT && m !== RACING_DOT).map((model) => `${model.name} ${Array.from({ length: +n }, (_, k) => {
    const pers = rollPersonality(new Rng(k + 1), { skill }), run = startEvent(def, { model, paint: '#fff', loadout: DEFAULT_LOADOUT, tuned: () => undefined, driver: (c) => botFor(def, c, pers, k + 1) }, { seed: k + 1, show: { secs: 60, size: 1 }, store, say }), { w } = run;
    while (!w.finished && w.time < 200) { w.step(1 / 60, new Map(run.controllers.map((q) => [q.carId, q.update(w, 1 / 60)]))); w.events = []; }
    return (w.event as unknown as { outcome(): [string, string] }).outcome()[1];
  }).join(' ')}`).join(', '));
