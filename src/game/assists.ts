import type { CarModel } from '../sim/data';
import { modelHandling } from '../sim/data';
import type { Handling } from '../sim/types';
import type { TunePanel } from './tune';

/** What helps the driver, rather than changing the vehicle. The career lets these be set and nothing else: the rest is bought */
export interface Assist { key: 'counterSteer' | 'steerSpeed' | 'steerHighSpeed'; label: string; hint: string; lo: number; hi: number; step: number; say(v: number): string }
const pct = (v: number) => `${Math.round(v * 100)}%`;
export const ASSISTS: Assist[] = [
  { key: 'counterSteer', label: 'Counter steer', hint: 'Turns the wheels into a slide for you. Less, and the tail is yours to catch. More, and it fights you when you want it sideways.', lo: 0, hi: 1, step: 0.05, say: (v) => (v ? pct(v) : 'Off') },
  { key: 'steerSpeed', label: 'Steering quickness', hint: 'How fast the wheels turn when you press a key. Lower is calmer, higher is sharper.', lo: 0.8, hi: 8, step: 0.1, say: (v) => v.toFixed(1) },
  { key: 'steerHighSpeed', label: 'Steering at speed', hint: 'How much of the steering is left flat out. Lower is steadier on the straights, higher turns in harder and spins sooner.', lo: 0.15, hi: 1, step: 0.05, say: pct },
];
/** the ones that do something in it: tracks steer in their own way */
export const helps = (m: CarModel) => !m.monster?.tracks && modelHandling(m).steerMax > 0;
/** only those out of everything that has been changed on a vehicle */
export function assistsOnly(h: Partial<Handling> | undefined): Partial<Handling> | undefined {
  return h && Object.fromEntries(ASSISTS.filter((a) => h[a.key] !== undefined).map((a) => [a.key, h[a.key]]));
}

/** The sliders. The numbers are kept with those of the tuning panel, so what was set in free play is already set here, and the other way about */
export function assistPanel(el: HTMLElement, tune: TunePanel, m: CarModel, changed: (key: Assist['key'], v: number) => void) {
  const own = modelHandling(m), now = { ...own, ...tune.saved(m) };
  if (!helps(m)) { el.innerHTML = `<p>${m.name} steers in its own way, so there is nothing to set here.</p>`; return; }
  el.innerHTML = `<p>How much help you get with ${m.name}. It costs nothing, changes at once and is remembered.</p>` + ASSISTS.map((a) => `<div class="card"><h3>${a.label}<i id="as_${a.key}">${a.say(now[a.key])}</i></h3><small>${a.hint} As standard: ${a.say(own[a.key])}.</small><input type="range" data-as="${a.key}" aria-label="${a.label}" min="${a.lo}" max="${a.hi}" step="${a.step}" value="${now[a.key]}"></div>`).join('')
    + '<div class="row"><button data-as-all>SAME COUNTER STEER ON EVERYTHING</button><button data-as-own>ALL AS STANDARD</button></div>';
  const set = (a: Assist, v: number) => { tune.keep(m, { [a.key]: v }); changed(a.key, v); el.querySelector(`#as_${a.key}`)!.textContent = a.say(v); };
  el.querySelectorAll<HTMLInputElement>('input[data-as]').forEach((i) => {
    i.oninput = () => set(ASSISTS.find((a) => a.key === i.dataset.as)!, +i.value);
    i.onchange = () => i.blur();
  });
  const all = el.querySelector<HTMLButtonElement>('[data-as-all]')!;
  all.onclick = () => { all.blur(); tune.keepAll('counterSteer', { ...own, ...tune.saved(m) }.counterSteer); all.textContent = 'DONE'; };
  el.querySelector<HTMLButtonElement>('[data-as-own]')!.onclick = () => { for (const a of ASSISTS) set(a, own[a.key]); assistPanel(el, tune, m, changed); };
}
