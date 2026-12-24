import type { CarModel } from '../../sim/data';
import type { Rng } from '../../sim/vec';
import type { Personality } from '../ai/personality';
import type { Judged, Run } from './event';
import { MINE, head, row } from './results';

/** Somebody's go at something that is done one at a time */
export interface Mark { name: string; model: CarModel; tag?: string; score: number; mine?: boolean }
type Rival = { name: string; model: CarModel; tag?: string; pers?: Personality };

/** What the others got, before the player has had a go. `level` is how good they all are, as in a race */
export const othersAt = (j: Judged, who: Rival[], level: number, rng: Rng): Mark[] =>
  who.map((r) => ({ name: r.name, model: r.model, tag: r.tag, score: j.theirs(Math.max(0, Math.min(1, (r.pers?.skill ?? 0.5) * level)), rng) })).sort((a, b) => b.score - a.score);

/** everybody, best first. Walking out of it counts for nothing, and on level scores the player is ahead */
export function ranked(j: Judged, run: Run, others: Mark[]): Mark[] {
  const { me } = run, all = others.map((o) => { const seen = j.seen?.(run, o.name); return seen === undefined ? o : { ...o, score: seen }; });
  return [{ name: me.name, model: me.model, score: me.left ? -Infinity : j.mine(run), mine: true }, ...all].sort((a, b) => b.score - a.score || +!!b.mine - +!!a.mine);
}
export const said = (j: Judged, m: Mark) => (Number.isFinite(m.score) ? j.say(m.score) : 'None');

/** `more` is another column on the end */
export const judgedTable = (j: Judged, order: Mark[], more?: [title: string, of: (m: Mark, i: number) => string | number]) =>
  head('Pos', 'Driver', 'Vehicle', j.what, ...(more ? [more[0]] : [])) + order.map((m, i) => row(m.mine ? MINE : '', i + 1, m.tag ? `${m.name} <small style="opacity:.6">${m.tag}</small>` : m.name, m.model.name, said(j, m), ...(more ? [more[1](m, i)] : []))).join('');
