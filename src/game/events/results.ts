import type { Car } from '../../sim/car';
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
  return [...w.cars].sort((a, b) => {
    if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
    if (a.wrecked && b.wrecked) return b.wreckedAt - a.wreckedAt;
    return b.score - a.score;
  });
}

export function lastStandingResults({ w }: Run): Results {
  const ranked = rankLcs(w), winner = ranked[0];
  if (!winner.wrecked) winner.score += 2000;
  return {
    title: winner.isPlayer ? 'LAST ONE RUNNING!' : `${winner.name.toUpperCase()} WINS`,
    table: head('#', 'Driver', 'Car', 'Status', 'Points') + ranked.map((c, i) => row(c.isPlayer ? MINE : '', i + 1, driver(c), c.model.name, c.wrecked ? 'Wrecked ' + fmt(c.wreckedAt) : 'Running', c.score)).join(''),
  };
}

export function raceResults({ w, me }: Run): Results {
  const order = w.standings(), leader = order[0], n = w.arena.centerline?.length ?? 1, place = order.indexOf(me) + 1;
  const status = (c: Car) => {
    if (c.wrecked) return `DNF, wrecked lap ${Math.min(c.laps + 1, w.raceLaps)}`;
    if (c.finished) return c === leader ? fmtLap(c.finishTime) : `+${(c.finishTime - leader.finishTime).toFixed(1)}s`;
    if (w.arena.course) return 'Still out there';
    const down = Math.max(1, Math.ceil((w.raceLaps * n - w.progress(c)) / n));
    return `+${down} lap${down > 1 ? 's' : ''}`;
  };
  return {
    title: place === 1 ? 'YOU WIN!' : me.wrecked ? 'WRECKED OUT' : `YOU FINISHED P${place}`,
    table: head('Pos', 'Driver', 'Car', 'Time', 'Best lap')
      + order.map((c, i) => row(c.isPlayer ? MINE : c.wrecked ? OUT : '', c.wrecked ? '-' : i + 1, driver(c), c.model.name, status(c), c.bestLap ? fmtLap(c.bestLap) : '-')).join(''),
  };
}
