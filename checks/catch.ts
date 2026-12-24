import { provingGround } from '../src/sim/proving';
import { Car } from '../src/sim/car';
import { EVERYTHING } from '../src/sim/garage';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * How it lets go at speed: turned in hard on or off the power, then whatever a person does about it. Letting go of the wheel, or steering into the slide a
 * fifth of a second after it shows. How many swap ends, and how long the tail takes from 15 to 45 degrees out. node checks/go.mjs catch [vehicle ids] [bumpy] [number=value]
 */
const args = process.argv.slice(2), ids = (args[0] ?? 'doris,nora,barry,grandad').split(','), bumpy = args.includes('bumpy'), front = args.includes('front');
const tweak = args.filter((q) => q.includes('=')).map((q) => q.split('='));
const course = provingGround(0); course.pools = undefined;
const ground = () => (bumpy ? course : { ...openGround(), surfaceGrip: 0.8 });
for (const id of ids) {
  const m = EVERYTHING.find((q) => q.id === id)!, out: Record<string, { n: number; spun: number; over: number; slip: number[]; took: number[]; turned: number }> = {};
  for (const v of [14, 18, 22, 26]) for (const power of [1, 0]) for (const hands of ['let go', 'catch']) for (const stick of [0.6, 1]) for (const held of [0.5, 0.9, 1.3]) for (const s of bumpy ? [0, 1, 2, 3, 4, 5] : [0]) {
    const w = new World(ground(), 'sandbox', 3), line = course.centerline!, k = Math.floor(((s + 0.35) / 6) * line.length), p = bumpy ? line[k] : { x: 0, y: 0 }, q = line[(k + 2) % line.length], a = bumpy ? Math.atan2(q.y - p.y, q.x - p.x) : 0;
    const c = new Car(m, 'x', '#fff', 1, p, a); for (const [k, x] of tweak) if (k in c.handling) (c.handling as any)[k] = +x; else c.model = { ...c.model, monster: { ...c.model.monster!, [k]: x.includes(':') ? x.split(':').map(Number) : +x } };
    c.vel = { x: Math.cos(a) * v, y: Math.sin(a) * v }; w.cars.push(c); w.stand();
    let steer = 0, peak = 0, t15 = 0, t45 = 0, spun = false, over = false, late: number[] = [], turned = 0, was = a;
    for (let i = 0; i < 270 && !over; i++) {
      const f = c.forward, slip = c.speed > 4 ? Math.atan2(c.vel.y * f.x - c.vel.x * f.y, c.vel.x * f.x + c.vel.y * f.y) * 57.3 : 0, t = i / 60;
      late.push(slip); const seen = late[Math.max(0, i - 12)];
      const key = t < held ? stick : hands === 'catch' && Math.abs(seen) > 12 ? Math.sign(seen) : 0, rate = key ? 4.5 : 7;
      steer += Math.max(-rate / 60, Math.min(rate / 60, key - steer));
      w.step(1 / 60, new Map([[c.id, { throttle: power, brake: 0, steer, handbrake: false, frontOnly: front }]])); w.events = [];
      peak = Math.max(peak, Math.abs(slip)); if (!t15 && Math.abs(slip) > 15) t15 = t; if (!t45 && Math.abs(slip) > 45) t45 = t;
      if (t < held) turned += Math.atan2(Math.sin(c.angle - was), Math.cos(c.angle - was)); was = c.angle;
      spun ||= Math.abs(slip) > 75; over = c.rig.over;
    }
    for (const key of [`${v} m/s`, power ? 'power on' : 'power off', hands, 'all']) { const o = (out[key] ??= { n: 0, spun: 0, over: 0, slip: [], took: [], turned: 0 }); o.n++; if (spun) o.spun++; if (over) o.over++; o.slip.push(peak); if (t45) o.took.push(t45 - t15); o.turned += turned * 57.3; }
  }
  const mid = (q: number[]) => (q.length ? q.sort((x, y) => x - y)[q.length >> 1] : NaN);
  console.log(`${id} ${args.slice(1).join(' ')}`.padEnd(34) + ['14 m/s', '18 m/s', '22 m/s', '26 m/s', 'power on', 'power off', 'let go', 'catch', 'all'].map((k) => `${k} ${String(Math.round((out[k].spun / out[k].n) * 100)).padStart(3)}`).join('%, ') + `% | over ${out.all.over}/${out.all.n}, peak slip ${mid(out.all.slip).toFixed(0)}, 15 to 45 in ${mid(out.all.took).toFixed(2)} s, turned ${(out.all.turned / out.all.n).toFixed(0)}`);
}
