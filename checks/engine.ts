import { spawnSync } from 'child_process';
import { readFileSync, readdirSync } from 'fs';
import { dirname, join, normalize } from 'path';
import { Farm, farmhand } from '../examples/farm/farm';

/**
 * The engine has to be usable for something that is not this game.
 *   node checks/go.mjs engine
 * Everything in src/sim is the engine unless it is in GAME, so a new file there is held to the rule without being added to
 * anything. Then examples/farm, which is built on the engine alone, has to work.
 */

/** the part of src/sim that is this game: its vehicles, its places and its rules. Nothing in the engine may import these */
const GAME = ['arena', 'campsite', 'course', 'data', 'desert', 'events', 'freestyle', 'garage', 'proving', 'quarry', 'rattlesnake', 'room', 'shortcourse', 'world'];
/** these would tie it to a page, or stop the same inputs from coming to the same thing */
const BANNED = /\b(Math\.random|Date\.now|new Date|performance\.now|localStorage|requestAnimationFrame|document|window)\b/;

const bad: string[] = [];
const code = (file: string) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g, (c) => c.replace(/[^\n]/g, ' '));
const importsOf = (file: string) => [...code(file).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"]+)\1/g)].map((m) => ({ to: m[2], line: code(file).slice(0, m.index).split('\n').length }));
const engine = readdirSync('src/sim').filter((f) => f.endsWith('.ts') && !GAME.includes(f.slice(0, -3))).map((f) => `src/sim/${f}`);

for (const file of engine) {
  for (const { to, line } of importsOf(file)) {
    const at = to.startsWith('.') ? normalize(join(dirname(file), to)) + '.ts' : to;
    if (!engine.includes(at)) bad.push(`${file}:${line} is part of the engine and imports ${at}, which is not`);
  }
  code(file).split('\n').forEach((l, i) => { const m = BANNED.exec(l); if (m) bad.push(`${file}:${i + 1} is part of the engine and uses ${m[1]}`); });
}
for (const f of readdirSync('examples/farm').filter((q) => q.endsWith('.ts'))) for (const { to, line } of importsOf(`examples/farm/${f}`)) {
  if (to !== '../../src/sim/engine' && to !== './farm') bad.push(`examples/farm/${f}:${line} imports ${to}: an example only has src/sim/engine`);
}
console.log(`${engine.length} engine files: ${bad.length ? `${bad.length} reach outside it` : 'none reaches into the game or the page'}`);

// it has to make sense to TypeScript with no browser there at all
const tsc = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'checks/engine.tsconfig.json'], { encoding: 'utf8' });
if (tsc.status !== 0) bad.push('it does not compile without a browser:\n' + (tsc.stdout || tsc.stderr || String(tsc.error)));

const run = () => {
  const farm = new Farm(), driver = farmhand();
  let wet = false, top = 0;
  while (farm.time < 60 && !farm.delivered) { farm.tick(1 / 60, driver(farm)); wet ||= !!farm.tractor.rig.soak; top = Math.max(top, farm.tractor.z); }
  return { delivered: farm.delivered, bales: farm.bales, time: farm.time, wet, top, towing: !!farm.tractor.towing, end: JSON.stringify(farm.cars.map((c) => [c.pos, c.z, c.angle])) };
};
const a = run(), b = run();
if (!a.delivered || !a.towing || a.bales < 10) bad.push(`the farm: ${a.delivered ? `only ${a.bales} bales got there` : 'the hay never got to the barn'}`);
if (!a.wet || a.top < 4) bad.push('the farm: it missed the stream or the hill');
if (a.end !== b.end) bad.push('the farm: the same drive twice did not end the same');
console.log(`The farm, on the engine alone: ${a.bales} bales over the hill and through the stream in ${a.time.toFixed(0)} s`);

if (bad.length) console.log(bad.map((s) => '  ' + s).join('\n'));
process.exitCode = bad.length ? 1 : 0;
