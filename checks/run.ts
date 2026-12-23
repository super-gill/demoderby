import { existsSync, readFileSync, writeFileSync } from 'fs';
import { COLUMNS, Run, VEHICLES, run } from './drives';

/**
 * Drives every vehicle through the same scripted key presses and compares it with how it drove when it was last recorded.
 *   npm run check                    has anything about how they drive changed?
 *   npm run check -- --record [id]   yes, on purpose: keep the new drives (all vehicles, or one)
 */
const args = process.argv.slice(2), record = args.includes('--record'), only = args.find((a) => !a.startsWith('--'));
/** differences smaller than this are rounding, in the units of each column */
const SLACK = 0.002;
let bad = 0;
for (const { model, drives } of VEHICLES) {
  if (only && only !== model.id) continue;
  const file = `checks/recorded/${model.id}.json`, was: Record<string, Run> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}, now: Record<string, Run> = {};
  const changed: string[] = [];
  for (const d of drives) {
    const r = (now[d.name] = run(model, d)), o = was[d.name];
    if (!o) { if (!record) changed.push(`  ${d.name}: never recorded`); continue; }
    let worst = 0, col = 0, at = 0;
    r.trace.forEach((s, i) => s.forEach((x, k) => { const e = Math.abs(x - (o.trace[i]?.[k] ?? Infinity)); if (e > worst) { worst = e; col = k; at = i; } }));
    if (worst > SLACK) changed.push(`  ${d.name}: ${COLUMNS[col]} was ${o.trace[at]?.[col]}, now ${r.trace[at][col]} after ${(at / 5).toFixed(1)} s`);
  }
  if (record) writeFileSync(file, '{\n' + Object.entries(now).map(([k, r]) => `${JSON.stringify(k)}: ${JSON.stringify(r)}`).join(',\n') + '\n}\n');
  console.log(`${model.name}: ${changed.length ? `${changed.length} of ${drives.length} drives changed` : record ? `${drives.length} drives recorded` : `${drives.length} drives as recorded`}`);
  if (changed.length && !record) { bad++; console.log(changed.join('\n')); }
}
process.exitCode = bad ? 1 : 0;
