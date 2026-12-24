import type { Car } from '../../sim/car';
import { WALLS } from '../../sim/damage';
import type { World } from '../../sim/world';
import type { Results, Run } from './event';

export const fmtLap = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export const head = (...cols: string[]) => `<tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>`;
export const row = (style: string, ...cells: (string | number)[]) => `<tr${style ? ` style="${style}"` : ''}>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
/** the first line of a card with one big score on it */
export const headline = (what: string, value: string | number) => `<tr style="color:#ffd23a"><th style="font-size:30px">${what}</th><th style="font-size:30px">${value}</th></tr>`;
export const MINE = 'color:#ffd23a', OUT = 'opacity:.6';
export const driver = (c: Car) => `${c.name}${c.tag ? ` <small style="opacity:.6">${c.tag}</small>` : ''}`;

/** last car standing order: survivors by points, then the wrecked, last out first */
export function rankLcs(w: World) {
  return w.racers.sort((a, b) => {
    if (a.left !== b.left) return a.left ? 1 : -1;
    if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
    if (a.wrecked && b.wrecked) return b.wreckedAt - a.wreckedAt;
    return b.score - a.score;
  });
}

export function lastStandingResults({ w }: Run): Results {
  const ranked = rankLcs(w), winner = ranked[0];
  if (!winner.wrecked && !winner.left) winner.score += 2000;
  return {
    title: winner.isPlayer ? 'LAST ONE RUNNING!' : `${winner.name.toUpperCase()} WINS`,
    table: head('#', 'Driver', 'Car', 'Status', 'Points') + ranked.map((c, i) => row(c.isPlayer ? MINE : '', i + 1, driver(c), c.model.name, c.left ? 'Pulled out' : c.wrecked ? 'Wrecked ' + fmt(c.wreckedAt) : 'Running', c.score)).join(''),
  };
}

/** how the caravan somebody set off with came out of it */
export function caravanOf(w: World, c: Car) {
  const t = w.cars.find((o) => o.model.trailer && o.owner === c), d = t?.damage;
  if (!d || w.short(c)) return c.parted ? `Lost on lap ${Math.min(c.parted, w.raceLaps)}` : 'None';
  const walls = WALLS.filter((p) => d.attached(p)).length, left = t.model.trailer!.aboard.length - d.spilt;
  return walls ? `${walls} of ${WALLS.length} walls${d.attached('roof') ? '' : ', no roof'}` : left ? 'Chassis and some furniture' : 'Just the chassis';
}
/** a race where what you were towing has to come home with you */
export const caravanResults = (run: Run): Results => {
  const res = raceResults(run, ['Caravan', (c) => caravanOf(run.w, c)]);
  return run.w.short(run.me) && !run.me.wrecked ? { ...res, title: `NO CARAVAN: P${run.w.standings().indexOf(run.me) + 1}` } : res;
};

/** `last`: what the last column is, the best lap unless it says something else */
export function raceResults({ w, me }: Run, last: [string, (c: Car) => string] = ['Best lap', (c) => (c.bestLap ? fmtLap(c.bestLap) : '-')]): Results {
  const order = w.standings(), leader = order[0], n = w.arena.centerline?.length ?? 1, place = order.indexOf(me) + 1;
  const status = (c: Car) => {
    if (c.left) return 'Pulled out';
    if (c.wrecked) return `DNF, wrecked lap ${Math.min(c.laps + 1, w.raceLaps)}`;
    if (c.finished) return c === leader || w.mustTow ? fmtLap(c.finishTime) : `+${(c.finishTime - leader.finishTime).toFixed(1)}s`;
    if (w.arena.course) return 'Still out there';
    const down = Math.max(1, Math.ceil((w.raceLaps * n - w.progress(c)) / n));
    return `+${down} lap${down > 1 ? 's' : ''}`;
  };
  return {
    title: place === 1 ? 'YOU WIN!' : me.wrecked ? 'WRECKED OUT' : `YOU FINISHED P${place}`,
    table: head('Pos', 'Driver', 'Car', 'Time', last[0])
      + order.map((c, i) => row(c.isPlayer ? MINE : c.wrecked ? OUT : '', c.wrecked ? '-' : i + 1, driver(c), c.model.name, status(c), last[1](c))).join(''),
  };
}
