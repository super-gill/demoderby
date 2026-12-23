import { RaceProfile } from '../ai/race';
import { EventDef, Run, Results, WHITE, YELLOW, scrapNews } from './event';
import { DOME, Place } from './places';
import { head, headline, row } from './results';

/** the judges' card: score, how it was made up, and whether it beats the best so far. Practice does not count */
function card({ w, me, store }: Run, counts: boolean): Results {
  const s = w.show!, key = `demoderby.freestyle.best${w.arena.id === 'stadium' && me.model.cls === 'monster' ? '' : `.${w.arena.id}.${me.model.id}`}`, best = +(store.get(key) ?? 0) || 0, n = (x: number) => x.toLocaleString('en-GB');
  const record = s.score > best && counts;
  if (record) store.set(key, String(s.score));
  const top = [...s.log].sort((a, b) => b.pts - a.pts).slice(0, 7);
  return {
    title: me.wrecked ? 'BROKE IT' : record ? 'NEW BEST RUN' : 'RUN OVER',
    table: headline(`${n(s.score)} points`, `${s.rating.toFixed(1)} / 10`)
      + row('', 'Best run', n(Math.max(best, counts ? s.score : 0)))
      + row('', 'Obstacles used', `${s.seen.size} of ${s.names.length}`)
      + row('', 'Longest air · highest', `${s.bestAir.toFixed(1)}s · ${s.bestDrop.toFixed(1)}m`)
      + row('', 'Flips landed · cars flattened', `${s.flips} · ${s.crushed}`)
      + (top.length ? head('Best moments', '') : '') + top.map((t) => row('', `${t.name}${t.mult > 1 ? ` <small style="opacity:.6">x${t.mult} combo</small>` : ''}`, `+${n(t.pts)}`)).join(''),
  };
}

/** Tricks for points, anywhere: ramps are better, but wheelies, two wheels and donuts need nothing but ground */
export const show = (at: Place, scrap: boolean, counts = true): EventDef => ({
  id: counts ? 'show' : 'practice', label: counts ? 'STUNT SHOW' : 'PRACTICE',
  mode: 'freestyle', arena: at.arena, ai: RaceProfile, reset: 'start', one: scrap ? 'fresh' : undefined,
  hint: `R rights it once it stops, or back to the start if stuck${scrap ? ' · 1 fresh cars' : ''} · T tune · Z/X zoom · Esc menu`,
  timeLimit: ({ secs }) => (counts ? secs : Infinity),
  setup: ({ w }) => w.startShow(),
  intro: ({ w, say }) => {
    if (at === DOME) say.push(at.tip, WHITE);
    say.push(counts ? `${w.timeLimit} SECONDS. PUT ON A SHOW` : 'PRACTICE: no clock, ride it as long as you like', YELLOW);
  },
  // getting back on its wheels is scored as a save instead
  news: (e, run) => e.t === 'righted' || scrapNews(e, run),
  results: (run) => card(run, counts),
});
