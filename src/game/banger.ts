import { Car } from '../sim/car';
import { BIG_CARAVAN, CAR_MODELS, CarModel, SMALL_CARAVAN, modelHandling } from '../sim/data';
import { DEFAULT_LOADOUT, Loadout } from '../sim/damage';
import type { Handling } from '../sim/types';
import { Rng } from '../sim/vec';
import type { World } from '../sim/world';
import { AIDriver, LEVEL } from './ai/driver';
import type { Controller } from './controllers';
import { CRUSH_SHOW, DOME_SHOW, showFor } from './events/freestyle';
import { Mark, judgedTable, othersAt, ranked } from './events/judged';
import { SCRAP_METAL, SKIMMING, TIPTOE } from './events/challenges';
import { BIG_JUMP, jumpFrom } from './events/jump';
import { DERBY, PIT, TANK_DERBY, caravanDerby } from './events/derby';
import { EventDef, Results, Run, Series, Store, YELLOW } from './events/event';
import { heatAgainst, SPRINT_RACE } from './events/sprint';
import { CIRCUIT, CLOVER, CRUSH, DOME, EIGHT, LOOP, OVAL_TRACK, PIT_BOWL, PROVING, QUARRY, QUARRY_PIT, RALLY, RATTLESNAKE, SHORT } from './events/places';
import { CARAVAN_OVAL, FIGURE8, FINE, OVAL, caravanRace, race } from './events/race';
import { MINE, OUT, caravanOf, driver, head, rankLcs, row } from './events/results';
import { bring, handlingOf, lineUp, makeRoom } from './events/start';
import { Job, Night, NightVenue, jobsFor, restBetweenEvents } from './night';
import { PREP_BUDGET, prepCost, prepSlots, prepSummary, setPrep } from './prep';

export const VENUES: Record<NightVenue, EventDef> = { oval: OVAL, figure8: FIGURE8, caravans: CARAVAN_OVAL, pit: PIT, rallycross: race(RALLY), circuit: race(CIRCUIT), desert: race(LOOP), cloverleaf: race(CLOVER), quarry: race(QUARRY), shortcourse: race(SHORT), rattlesnake: race(RATTLESNAKE), proving: race(PROVING), quarrypit: { ...DERBY, id: 'quarrypit', label: 'QUARRY PIT: LAST CAR STANDING', arena: QUARRY_PIT.arena },
  crushshow: showFor(CRUSH, 60, CRUSH_SHOW), domeshow: showFor(DOME, 60, DOME_SHOW), lanes: SPRINT_RACE, bigjump: BIG_JUMP, biggerjump: jumpFrom(10), tiptoe: TIPTOE,
  toweight: caravanRace(EIGHT), towpit: caravanDerby(PIT_BOWL), layrally: caravanRace(RALLY, SMALL_CARAVAN, FINE), laycircuit: caravanRace(CIRCUIT, SMALL_CARAVAN, FINE), layquarrypit: caravanDerby(QUARRY_PIT, SMALL_CARAVAN),
  bigoval: caravanRace(OVAL_TRACK, BIG_CARAVAN), bigeight: caravanRace(EIGHT, BIG_CARAVAN), bigpit: caravanDerby(PIT_BOWL, BIG_CARAVAN), bigrally: caravanRace(RALLY, BIG_CARAVAN, FINE),
  scrapmetal: SCRAP_METAL, tankpit: TANK_DERBY, skimming: SKIMMING };
const $ = (id: string) => document.getElementById(id)!;

/** What a night needs from the game around it */
export interface Host {
  store: Store;
  launch(def: EventDef, series: Series): void;
  menu(): void;
  /** a new one, once this is over */
  another(): void;
  tuned(m: CarModel): Partial<Handling> | undefined;
}

/** What a night needs from the career, when it is part of one. It is written down as it goes, so it can be put down and picked up */
export interface Home {
  /** something has changed: out on the track, or back in the pits */
  keep(live: boolean): void;
  /** the player's car, to be done up for it; what goes on while it is out; and where it came in each event */
  dress(c: Car): void;
  watch: NonNullable<Series['watch']>;
  saw(me: Car, place: number): void;
  /** it is all over. More rows for the results */
  over(): { title?: string; rows: string };
  /** and back to the garage */
  back(): void;
}

/** The banger night as it is played: prep, four events with the damage carried through, and the pits in between. The rules of it are in night.ts */
export class BangerNight implements Series {
  /** which entrant each car in the current event is */
  private entrant = new Map<number, number>();
  /** for something done one at a time: what the others got */
  private others: Mark[] = [];
  /** and which event that was for */
  private rolled = -1;

  constructor(private host: Host, private night: Night, private home?: Home) {}
  static fresh(host: Host, model: CarModel, color: string) { return new BangerNight(host, new Night({ model, color, loadout: DEFAULT_LOADOUT }, (Math.random() * 1e9) | 0)); }
  get career() { return !!this.home; }

  /** out for the next one. In the career that is all there is to the first: the car comes as it stands in the garage */
  go() { this.home?.keep(true); const def = this.def; def.fresh?.(); this.host.launch(def, this); }
  /** what is next. In the sprint that is a heat against whoever is doing best */
  get def(): EventDef { const { event, level = LEVEL } = this.night, best = this.night.standings().find((e) => !e.isPlayer)!; return event.venue === 'lanes' ? heatAgainst(best, level, 'OUT, RIGHT AROUND THE TYRES, AND HOME. THE TIME IS WHAT COUNTS') : VENUES[event.venue]; }
  next() { if (!this.night.done) { if (this.night.pitting) this.pits(); else this.go(); } else if (this.home) this.home.back(); else this.host.another(); }
  get laps() { return this.night.event.laps; }

  /** same cars, same dents: rebuild each entrant's car around the damage it brought from the last event */
  field({ def, w, rng, seed, controllers }: Omit<Run, 'me'>, drive: (c: Car) => Controller): Car {
    const { night, host } = this, { arena } = w;
    this.entrant.clear();
    if (def.judged) return this.alone(def, w, rng, drive, controllers);
    const order = night.idx === 0 ? night.entrants.map((_, i) => i).sort(() => rng.next() - 0.5) : night.standings().reverse().map((e) => night.entrants.indexOf(e));
    const long = order.findIndex((ei) => night.entrants[ei].model.bus);
    if (night.entrants.some((e) => !e.model.bus && !CAR_MODELS.includes(e.model))) lineUp(arena, order.map((ei) => night.entrants[ei].model), def);
    else if (long >= 0 || def.tow) makeRoom(arena, long >= 0 ? long : undefined, def.tow);
    let player: Car | undefined;
    // two or three of them in a bowl start as far apart as it goes
    const step = arena.centerline ? 1 : Math.max(1, Math.floor(arena.spawns.length / order.length));
    order.forEach((ei, slot) => {
      const e = night.entrants[ei], sp = arena.spawns[(slot * step) % arena.spawns.length], sv = e.isPlayer ? host.tuned(e.model) : null;
      const c = new Car(e.model, e.name, e.color, e.number, sp.p, sp.angle, e.loadout, sv ? { ...modelHandling(e.model), ...sv } : handlingOf(e.model, e.loadout));
      restBetweenEvents(e.damage);
      c.damage = e.damage;
      c.updateExtents();
      c.applyHandling();
      c.isPlayer = e.isPlayer;
      c.tag = e.tag ?? '';
      w.cars.push(c);
      this.entrant.set(c.id, ei);
      if (def.tow) bring(w, c, def.tow);
      if (e.isPlayer) { player = c; this.home?.dress(c); }
      if (e.isPlayer) { controllers.push(drive(c)); return; }
      const ai = new AIDriver(c.id, seed + slot * 77, e.pers!, def.aiFor?.(e.model) ?? def.ai);
      ai.level = night.level ?? def.rivals?.level ?? LEVEL;
      controllers.push(ai);
    });
    return player!;
  }

  /** one at a time: only the player is out there, and the others have had their go */
  private alone(def: EventDef, w: World, rng: Rng, drive: (c: Car) => Controller, controllers: Controller[]) {
    const { night, host } = this, e = night.player, sp = w.arena.spawns[0], c = new Car(e.model, e.name, e.color, e.number, sp.p, sp.angle, e.loadout, { ...modelHandling(e.model), ...host.tuned(e.model) });
    restBetweenEvents(e.damage);
    c.damage = e.damage; c.isPlayer = true; this.home?.dress(c);
    c.updateExtents(); c.applyHandling();
    w.cars.push(c); controllers.push(drive(c));
    // (another go at the same thing does not give them one)
    if (this.rolled !== night.idx) { this.rolled = night.idx; this.others = othersAt(def.judged!, night.entrants.filter((q) => !q.isPlayer), night.level ?? LEVEL, rng); }
    return c;
  }

  watch(run: Run, events: Run['w']['events']) { this.home?.watch(run, events); }

  intro({ say, def }: Run) {
    const best = this.others[0];
    if (def.judged && best && def.judged !== SPRINT_RACE.judged) say.push(`BEST SO FAR: ${best.name}, ${def.judged.say(best.score)}`);
    say.push(`${this.night.program.name} ${this.night.idx + 1}/${this.night.program.events.length}: ${this.night.event.title}`, YELLOW);
  }

  results(run: Run): Results | 'again' {
    const { w, me, def } = run, n = this.night, ev = n.event;
    if (def.judged) return this.judged(run);
    const order = w.raceLaps ? w.standings() : rankLcs(w), who = (c: Car) => this.entrant.get(c.id)!;
    const before = new Map(n.entrants.map((e) => [e, e.points]));
    this.home?.saw(me, order.indexOf(me) + 1);
    n.record(order.map(who), new Set(order.filter((c) => c.wrecked).map(who)));
    return this.after() ?? {
      title: `${ev.title.split(':')[0]}: P${order.indexOf(me) + 1}`, again: n.pitting ? 'TO THE PITS' : 'NO PITS: ON TO THE NEXT', menu: this.home ? 'MENU: IT WILL KEEP' : 'QUIT NIGHT',
      table: head('Pos', 'Driver', 'Car', w.mustTow ? 'Caravan' : 'Status', 'Pts', 'Total') + order.map((c, i) => {
        const e = n.entrants[who(c)];
        return row(c.isPlayer ? MINE : c.wrecked ? OUT : '', i + 1, driver(c), c.model.name, c.left ? 'Pulled out' : c.wrecked ? 'Wrecked' : w.mustTow ? caravanOf(w, c) : c.finished || !w.raceLaps ? 'Finished' : 'Running', `+${e.points - before.get(e)!}`, e.points);
      }).join(''),
    };
  }

  /** it has been written down. If that was the last of it, the results are of the whole thing */
  private after(): Results | null {
    const n = this.night, champ = n.standings()[0], end = n.done ? this.home?.over() : this.home?.keep(false);
    if (n.done) return {
      title: end?.title ? end.title : champ.isPlayer ? 'YOU WON THE NIGHT!' : `${champ.name.toUpperCase()} TAKES THE NIGHT`, again: end ? 'TO THE GARAGE' : 'NEW NIGHT',
      table: (end?.rows ?? '') + head('#', 'Driver', 'Car', n.program.events.map((e) => e.name).join(' · '), '', 'Points') + n.standings().map((e, i) => row(e.isPlayer ? MINE : '', i + 1, e.name, e.model.name, e.places.join(' · '), '', e.points)).join(''),
    };
    return null;
  }
  /** where the player came among people who are not there */
  private judged(run: Run): Results | 'again' {
    const { def, me } = run, j = def.judged!, n = this.night, ev = n.event, own = def.results!(run);
    if (own === 'again') return own;
    const order = ranked(j, run, this.others), who = order.map((m) => n.entrants.findIndex((e) => (m.mine ? e.isPlayer : e.name === m.name)));
    const had = n.entrants.map((e) => e.points);
    this.home?.saw(me, order.findIndex((m) => m.mine) + 1);
    n.record(who, new Set(me.wrecked ? [0] : []));
    return this.after() ?? {
      title: `${ev.title.split(':')[0]}: P${order.findIndex((m) => m.mine) + 1}`, again: n.pitting ? 'TO THE PITS' : 'NO PITS: ON TO THE NEXT', menu: this.home ? 'MENU: IT WILL KEEP' : 'QUIT NIGHT',
      table: judgedTable(j, order, ['Pts', (_, i) => `+${n.entrants[who[i]].points - had[who[i]]}`]),
    };
  }

  /** Car prep before the heat: a fixed budget, every mod has a downside, it all has to last the night. */
  prep() {
    const n = this.night, { store } = this.host;
    let lo: Loadout = (() => { try { const s = JSON.parse(store.get('demoderby.prep.v1') || 'null'); return s && prepCost({ ...DEFAULT_LOADOUT, ...s }) <= PREP_BUDGET ? { ...DEFAULT_LOADOUT, ...s } : { ...DEFAULT_LOADOUT }; } catch { return { ...DEFAULT_LOADOUT }; } })();
    const cur = (k: keyof Loadout) => String(lo[k] ?? false);
    const render = () => {
      const left = PREP_BUDGET - prepCost(lo);
      $('prepCash').textContent = `£${left} of £${PREP_BUDGET} left`;
      $('prepSlots').innerHTML = prepSlots(n.player.model.bus).map((s) => {
        const chosen = s.options.find((o) => o.value === cur(s.key))!;
        const btns = s.options.map((o) => {
          const on = o.value === cur(s.key);
          const afford = on || o.cost - chosen.cost <= left;
          return `<button class="pj${on ? ' on' : ''}" data-k="${s.key}" data-v="${o.value}" ${afford ? '' : 'disabled'}>${o.label}${o.cost ? ' · £' + o.cost : ''}</button>`;
        }).join(' ');
        return `<tr><td><b>${s.label}</b></td><td>${btns}<br><small class="hint">${chosen.hint}</small></td></tr>`;
      }).join('');
      $('prepSlots').querySelectorAll('button.pj').forEach((b) => b.addEventListener('click', () => {
        const el = b as HTMLElement;
        lo = setPrep(lo, el.dataset.k as keyof Loadout, el.dataset.v!);
        render();
      }));
    };
    $('prepRivals').innerHTML = n.entrants.filter((e) => !e.isPlayer).map((e) => `<div><b>${e.name}</b> <small>(${e.tag})</small><br><small>${prepSummary(e.loadout)}</small></div>`).join('');
    render();
    $('prepGo').onclick = () => {
      store.set('demoderby.prep.v1', JSON.stringify(lo));
      n.setPlayerPrep(lo);
      this.go();
    };
    $('prepBack').onclick = this.host.menu;
    $('menu').classList.add('hidden');
    $('results').classList.add('hidden');
    $('prep').classList.remove('hidden');
  }

  /** The pits: limited time, every problem is fix, bodge or leave. */
  pits() {
    const n = this.night;
    n.pitRivals(new Rng((Math.random() * 1e9) | 0));
    const d = n.player.damage;
    const jobs = jobsFor(d).sort((a, b) => b.urgency - a.urgency);
    $('pitMenu').classList.toggle('hidden', !this.home);
    $('pitMenu').onclick = this.host.menu;
    const choice = new Map<string, 'leave' | 'fix' | 'bodge'>(jobs.map((j) => [j.id, 'leave']));
    const used = () => jobs.reduce((s, j) => s + (choice.get(j.id) === 'fix' ? j.fix!.mins : choice.get(j.id) === 'bodge' ? j.bodge!.mins : 0), 0);
    $('pitTitle').textContent = `THE PITS · NEXT: ${n.event.title}`;
    const render = () => {
      const left = n.program.minutes - used();
      $('pitClock').textContent = `${left} of ${n.program.minutes} minutes left`;
      const dead = (d.engine <= 0 && choice.get('engine') === 'leave') || (d.chassis <= 0 && choice.get('chassis') === 'leave');
      $('pitWarn').textContent = dead ? "As it stands the car won't run. You'll be out of the next event." : '';
      const btn = (j: Job, kind: 'fix' | 'bodge') => {
        const f = j[kind];
        if (!f) return '<td></td>';
        const on = choice.get(j.id) === kind;
        const afford = on || f.mins <= left + (choice.get(j.id) !== 'leave' ? (choice.get(j.id) === 'fix' ? j.fix!.mins : j.bodge!.mins) : 0);
        return `<td><button class="pj${on ? ' on' : ''}" data-j="${j.id}" data-k="${kind}" ${afford ? '' : 'disabled'}>${f.label} · ${f.mins}m</button></td>`;
      };
      $('pitJobs').innerHTML = jobs.length
        ? jobs.map((j) => `<tr><td><b>${j.label}</b><br><small>${j.state}</small></td><td class="hint">${j.hint}</td>${btn(j, 'fix')}${btn(j, 'bodge')}</tr>`).join('')
        : '<tr><td>Not a scratch on it. Go racing.</td></tr>';
      $('pitJobs').querySelectorAll('button.pj').forEach((b) => b.addEventListener('click', () => {
        const id = (b as HTMLElement).dataset.j!, k = (b as HTMLElement).dataset.k as 'fix' | 'bodge';
        choice.set(id, choice.get(id) === k ? 'leave' : k);
        render();
      }));
    };
    $('pitRivals').innerHTML = n.rivalNotes.length ? n.rivalNotes.map((t) => `<div>${t}</div>`).join('') : '<div>The other crews are having a smoke.</div>';
    $('pitStand').innerHTML = n.standings().map((e, i) => `<div style="${e.isPlayer ? 'color:#ffd23a' : ''}">${i + 1}. ${e.name} <span style="float:right">${e.points}</span></div>`).join('');
    render();
    $('rollOut').onclick = () => {
      for (const j of jobs) { const c = choice.get(j.id); if (c === 'fix') j.fix!.apply(d); else if (c === 'bodge') j.bodge!.apply(d); }
      d.updateCrush();
      this.go();
    };
    $('menu').classList.add('hidden');
    $('results').classList.add('hidden');
    $('pits').classList.remove('hidden');
  }
}
