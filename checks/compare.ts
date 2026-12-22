import { CAR_MODELS, DRIVEN_COACH } from '../src/sim/data';
import { DRIVES, Run, run } from './drives';

/** Old physics against new, drive by drive: node checks/go.mjs compare [car id] [part of a drive's name] */
const [id = 'longhorn', part = ''] = process.argv.slice(2);
const at = (r: Run, s: number) => r.trace[Math.min(r.trace.length - 1, Math.round(s * 5))];
for (const model of [...CAR_MODELS, DRIVEN_COACH].filter((m) => id === 'all' || m.id === id)) {
  console.log(`\n${model.name}`.padEnd(18) + 'speed half, end     turned half, end    peak yaw       peak slip      lean           distance       chassis');
  for (const d of DRIVES) {
    if (!d.name.includes(part)) continue;
    const a = run(model, d), b = run(model, d, (_, w) => w.useRigs());
    const pair = (x: number, y: number, k = 1) => `${(x * k).toFixed(k > 1 ? 0 : 1)}>${(y * k).toFixed(k > 1 ? 0 : 1)}`.padEnd(k > 1 ? 10 : 11);
    const h = d.secs / 2, e = d.secs, deg = 180 / Math.PI;
    console.log(d.name.padEnd(17), pair(at(a, h)[3], at(b, h)[3]), pair(at(a, e)[3], at(b, e)[3]), pair(at(a, h)[2], at(b, h)[2], deg), pair(at(a, e)[2], at(b, e)[2], deg), pair(a.peak.yaw, b.peak.yaw, deg), pair(a.peak.slip, b.peak.slip, deg), pair(a.peak.lean, b.peak.lean, deg), pair(a.dist, b.dist), pair(a.chassis * 100, b.chassis * 100));
  }
}
