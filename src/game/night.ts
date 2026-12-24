import { CAR_MODELS, CarModel, DRIVER_NAMES, PAINTS } from '../sim/data';
import { Damage, Loadout, PANELS, Zone, panelName } from '../sim/damage';
import { rivalPrep } from './prep';
import { Rng } from '../sim/vec';
import type { Regular } from './events/event';
import { Personality, rollPersonality, describe } from './ai/personality';

/**
 * A banger night: one car, four events, damage carried all the way through.
 * Between events there is only so much time in the pits, so every problem is a choice:
 * fix it properly, bodge it, or leave it and drive round it.
 */
export type NightVenue = 'oval' | 'figure8' | 'caravans' | 'pit' | 'rallycross' | 'circuit' | 'desert' | 'cloverleaf' | 'quarry' | 'shortcourse' | 'quarrypit' | 'rattlesnake' | 'proving' | 'crushshow' | 'domeshow' | 'lanes' | 'bigjump' | 'biggerjump' | 'tiptoe'
  // with something on the back, which of the three it is after the place
  | 'toweight' | 'towpit' | 'layrally' | 'laycircuit' | 'layquarrypit' | 'bigoval' | 'bigeight' | 'bigpit' | 'bigrally'
  // for tanks
  | 'scrapmetal' | 'tankpit' | 'skimming';
export interface NightEvent { venue: NightVenue; title: string; /** what the results call it */ name: string; laps: number; mul: number }
export const NIGHT_EVENTS: NightEvent[] = [
  { venue: 'oval', title: 'HEAT: SPEEDWAY OVAL', name: 'Heat', laps: 4, mul: 1 },
  { venue: 'figure8', title: 'FIGURE 8', name: 'Figure 8', laps: 4, mul: 1 },
  // everybody gets a caravan off the scrap pile for this one, and leaves what is left of it behind
  { venue: 'caravans', title: 'CARAVAN RACE: BRING IT HOME', name: 'Caravans', laps: 3, mul: 1 },
  { venue: 'pit', title: 'FINAL: LAST CAR STANDING', name: 'Final', laps: 0, mul: 2 },
];
export const PIT_MINUTES = 30;
/** several events in one vehicle, and how long there is in the pits between them */
export interface Program { name: string; events: NightEvent[]; minutes: number; /** which events the pits come before, counted from 0. Left out, all of them but the first */ stops?: number[]; /** over as soon as somebody has won this many */ first?: number }
export const BANGER_NIGHT: Program = { name: 'BANGER NIGHT', events: NIGHT_EVENTS, minutes: PIT_MINUTES };
export const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

export interface Entrant {
  name: string; model: CarModel; color: string; number: number; loadout: Loadout; damage: Damage;
  pers?: Personality; tag?: string; isPlayer: boolean; points: number; places: string[];
}

export class Night {
  idx = 0;
  /** how good the rivals are, 0 to 1. Left out, as good as anywhere */
  level?: number;
  entrants: Entrant[] = [];
  /** what the rivals did in the pits, for the pit screen */
  rivalNotes: string[] = [];
  /** `crew` are the ones who turn up. Left out, any seven */
  constructor(player: { model: CarModel; color: string; loadout: Loadout }, seed: number, readonly program: Program = BANGER_NIGHT, crew?: Regular[]) {
    const rng = new Rng(seed);
    this.entrants.push({ name: 'You', model: player.model, color: player.color, number: 7, loadout: player.loadout, damage: Damage.forModel(player.loadout, player.model), isPlayer: true, points: 0, places: [] });
    if (crew) {
      for (const r of crew) this.entrants.push({ ...r, damage: Damage.forModel(r.loadout, r.model), tag: describe(r.pers), isPlayer: false, points: 0, places: [] });
      return;
    }
    const names = [...DRIVER_NAMES].sort(() => rng.next() - 0.5);
    const paints = PAINTS.filter((p) => p !== player.color);
    const numbers = Array.from({ length: 89 }, (_, i) => i + 10).filter((x) => x !== 7).sort(() => rng.next() - 0.5);
    for (let i = 0; i < 7; i++) {
      const m = rng.pick(CAR_MODELS);
      const pers = rollPersonality(rng);
      const lo: Loadout = rivalPrep(pers, rng);
      this.entrants.push({ name: names[i], model: m, color: paints[i % paints.length], number: numbers[i], loadout: lo, damage: Damage.forModel(lo, m), pers, tag: describe(pers), isPlayer: false, points: 0, places: [] });
    }
  }
  /** one that was put down part way through */
  static resume(entrants: Entrant[], idx: number, program: Program): Night { return Object.assign(Object.create(Night.prototype) as Night, { entrants, idx, program, rivalNotes: [] }); }
  get event() { return this.program.events[this.idx]; }
  get done() { const { events, first } = this.program; return this.idx >= events.length || (!!first && this.entrants.some((e) => e.places.filter((p) => /^P1\b/.test(p)).length >= first)); }
  /** is there a visit to the pits before the next one? */
  get pitting() { const { stops } = this.program; return this.idx > 0 && (!stops || stops.includes(this.idx)); }
  get player() { return this.entrants[0]; }
  /** the player's prep, chosen before the first event */
  setPlayerPrep(lo: Loadout) {
    const p = this.entrants[0];
    p.loadout = lo; p.damage = Damage.forModel(lo, p.model);
  }

  /** record an event's finishing order (entrant indices), award points, move on */
  record(order: number[], out: Set<number>) {
    const ev = this.event;
    order.forEach((ei, pos) => {
      const e = this.entrants[ei];
      const pts = (POINTS[pos] ?? 0) * ev.mul;
      e.points += pts;
      e.places.push(out.has(ei) ? `P${pos + 1} (wrecked)` : `P${pos + 1}`);
    });
    this.idx++;
  }

  standings() { return [...this.entrants].sort((a, b) => b.points - a.points); }

  /** rivals spend their own pit time, worst problems first */
  pitRivals(rng: Rng) {
    this.rivalNotes = [];
    for (const e of this.entrants) {
      if (e.isPlayer) continue;
      let mins = this.program.minutes;
      const done: string[] = [];
      const jobs = jobsFor(e.damage).sort((a, b) => b.urgency - a.urgency);
      // whatever would stop it running comes first, and nobody spends so long on one of those that the next has to be left
      const must = (j: Job) => (j.id === 'engine' && e.damage.engine <= 0.15) || (j.id === 'chassis' && e.damage.chassis <= 0.15) || (j.id.startsWith('wheel') && e.damage.wheelOff[+j.id.slice(5)]);
      const vital = jobs.filter(must), least = (j: Job) => Math.min(j.fix!.mins, j.bodge?.mins ?? Infinity);
      let kept = vital.reduce((s, j) => s + least(j), 0);
      for (const j of [...vital, ...jobs.filter((q) => !vital.includes(q))]) {
        if (vital.includes(j)) kept -= least(j);
        // careful crews fix properly, scrappy ones bodge to get more done
        const careful = (e.pers?.caution ?? 0.5) > rng.next();
        const pick = careful && j.fix && j.fix.mins <= mins - kept ? j.fix : j.bodge && j.bodge.mins <= mins - kept ? j.bodge : j.fix && j.fix.mins <= mins - kept ? j.fix : null;
        if (!pick) continue;
        pick.apply(e.damage);
        mins -= pick.mins;
        done.push(`${pick === j.bodge ? 'bodged' : 'fixed'} ${j.label.toLowerCase()}`);
      }
      e.damage.updateCrush();
      if (done.length) this.rivalNotes.push(`${e.name}: ${done.slice(0, 3).join(', ')}${done.length > 3 ? '…' : ''}`);
    }
  }
}

export interface Fix { label: string; mins: number; apply: (d: Damage) => void }
export interface Job { id: string; label: string; state: string; hint: string; urgency: number; fix?: Fix; bodge?: Fix }

const pct = (v: number) => `${Math.round(Math.max(0, v) * 100)}%`;
const WHEEL = ['FRONT LEFT', 'FRONT RIGHT', 'REAR LEFT', 'REAR RIGHT'];

/** pull the body back out in one zone: k = how much of the crush comes out */
export function pullOut(d: Damage, f: (x: number, y: number) => boolean, k: number) {
  const df = d.deform;
  for (let i = 0; i < df.base.length; i++) {
    const b = df.base[i];
    if (!f(b.x, b.y)) continue;
    const c = df.cur[i];
    df.cur[i] = { x: b.x + (c.x - b.x) * (1 - k), y: b.y + (c.y - b.y) * (1 - k) };
    df.sag[i] *= 1 - k;
  }
  d.updateCrush();
}

/** which part of the outline each end and side is */
export function zoneOf({ deform: { hl, hw } }: Damage): Record<Zone, (x: number, y: number) => boolean> {
  return { front: (x) => x > hl * 0.6, rear: (x) => x < -hl * 0.6, left: (x, y) => y < -hw * 0.6 && Math.abs(x) < hl * 0.75, right: (x, y) => y > hw * 0.6 && Math.abs(x) < hl * 0.75 };
}

/** Everything wrong with a car that the pits could deal with. */
export function jobsFor(d: Damage): Job[] {
  const jobs: Job[] = [], zone = zoneOf(d);
  if (d.engine < 0.97) {
    const e = d.engine;
    jobs.push({
      id: 'engine', label: 'Engine', state: e <= 0 ? 'DEAD' : pct(e), urgency: e <= 0 ? 10 : 3 * (1 - e),
      hint: e <= 0 ? "Won't start. No engine, no next event." : e < 0.4 ? 'Misfiring and well down on power.' : `Down on power (${Math.round((1 - (0.25 + 0.75 * e)) * 100)}%).`,
      fix: { label: 'Rebuild', mins: Math.round(6 + 22 * (1 - Math.max(0, e))), apply: (x) => { x.engine = 1; } },
      bodge: { label: 'Patch it up', mins: 6, apply: (x) => { x.engine = Math.min(1, Math.max(x.engine, 0) + 0.3); } },
    });
  }
  if (d.radiator < 0.97 || d.coolant < 0.97) {
    const leaking = d.radiator < 0.75;
    jobs.push({
      id: 'cooling', label: 'Radiator', state: `${pct(d.radiator)} · coolant ${pct(d.coolant)}`, urgency: leaking ? 4 + (0.75 - d.radiator) * 6 : 1 - d.coolant,
      hint: leaking ? 'Leaking. It will run hot and start cooking the engine.' : d.coolant < 0.9 ? 'Low on coolant, runs warm.' : 'Dented but holding.',
      fix: { label: 'New radiator', mins: 12, apply: (x) => { x.radiator = 1; x.coolant = 1; } },
      bodge: { label: 'Egg in the rad + top up', mins: 3, apply: (x) => { x.coolant = 1; x.radiator = Math.max(x.radiator, 0.62); } },
    });
  }
  if (d.steering < 0.97 || d.steerPull) {
    jobs.push({
      id: 'steering', label: 'Steering', state: pct(d.steering), urgency: 2 * (1 - d.steering) + (d.steerPull ? 0.5 : 0),
      hint: `${d.steering < 0.6 ? 'Lost a lot of lock. ' : ''}${d.steerPull ? `Pulls to the ${d.steerPull > 0 ? 'right' : 'left'}.` : ''}`.trim() || 'Sloppy.',
      fix: { label: 'New rack', mins: 10, apply: (x) => { x.steering = 1; x.steerPull = 0; } },
      bodge: { label: 'Bash it straight', mins: 3, apply: (x) => { x.steering = Math.min(0.85, x.steering + 0.3); } },
    });
  }
  const toe = d.toe.reduce((s, t) => s + Math.abs(t), 0);
  if (toe > 0.02) {
    jobs.push({
      id: 'align', label: d.wheels.length > 4 ? 'Track alignment' : 'Wheel alignment', state: `${(toe * 57).toFixed(0)}° out`, urgency: toe * 8,
      hint: 'Bent suspension: the car wanders and scrubs speed.',
      fix: { label: 'Straighten and align', mins: 6, apply: (x) => { x.toe.fill(0); } },
      bodge: { label: 'Kick the wheels', mins: 2, apply: (x) => { x.toe = x.toe.map((t) => t * 0.5); } },
    });
  }
  for (let i = 0; i < 4; i++) {
    const shift = Math.hypot(d.wheelShift[i].x, d.wheelShift[i].y);
    if (!d.wheelOff[i] && d.wheels[i] > 0.85 && shift < 0.08) continue;
    jobs.push({
      id: 'wheel' + i, label: d.wheels.length > 4 ? `${i % 2 ? 'RIGHT' : 'LEFT'} road wheel ${(i >> 1) + 1}` : `${WHEEL[i]} wheel`, state: d.wheelOff[i] ? 'MISSING' : pct(d.wheels[i]), urgency: d.wheelOff[i] ? 8 : 2 * (1 - d.wheels[i]) + shift * 4,
      hint: d.wheelOff[i] ? d.wheels.length > 4 ? 'Gone. The track is not what it was without it.' : 'Gone. Three wheels and a lot of sparks.' : shift > 0.08 ? 'Hub pushed in by the crush. Less grip on that corner.' : 'Damaged tyre and rim. Less grip.',
      fix: { label: d.wheelOff[i] ? 'New wheel and hub' : 'New wheel, reset hub', mins: d.wheelOff[i] ? 6 : 4, apply: (x) => { x.wheels[i] = 1; x.wheelOff[i] = false; x.wheelShift[i] = { x: 0, y: 0 }; x.toe[i] = 0; } },
      bodge: d.wheelOff[i] ? { label: 'Bolt on the spare', mins: 3, apply: (x) => { x.wheels[i] = 0.55; x.wheelOff[i] = false; } } : undefined,
    });
  }
  const zones: [Zone, string, number, string][] = [
    ['front', 'Front end', d.crush.front, d.bus ? 'Crumple zone used up: the next hit goes into the steering and the frame.' : 'Crumple zone used up: the next hit goes straight into the radiator and engine.'],
    ['rear', 'Rear end', d.crush.rear, d.bus ? 'Tail is crushed: the next hit goes straight into the radiator and engine.' : 'Boot is crushed: the next hit reaches the fuel tank.'],
    ['left', 'Left side', d.crush.left, 'Doors pushed in: side hits go straight to the driver and frame.'],
    ['right', 'Right side', d.crush.right, 'Doors pushed in: side hits go straight to the driver and frame.'],
  ];
  for (const [id, label, crush, hint] of zones) {
    if (crush < 12) continue;
    jobs.push({
      id: 'body-' + id, label, state: `${Math.round(crush)}% crushed`, urgency: crush / 40,
      hint,
      fix: { label: 'Pull it out on the frame', mins: 9, apply: (x) => pullOut(x, zone[id], 0.85) },
      bodge: { label: 'Chain it to a post', mins: 3, apply: (x) => pullOut(x, zone[id], 0.4) },
    });
  }
  if (d.chassis < 0.92) {
    jobs.push({
      id: 'chassis', label: 'Frame', state: d.chassis <= 0 ? 'BROKEN' : pct(d.chassis), urgency: d.chassis <= 0 ? 10 : 4 * (1 - d.chassis),
      hint: d.chassis <= 0 ? "Frame's folded. Won't run until it's welded." : d.chassis < 0.4 ? 'Weak. A couple of big hits and you are out.' : 'Tired but straight.',
      fix: { label: 'Weld in new rails', mins: 15, apply: (x) => { x.chassis = Math.min(1, Math.max(x.chassis, 0) + 0.4); } },
      bodge: { label: 'Tack weld the cracks', mins: 5, apply: (x) => { x.chassis = Math.min(1, Math.max(x.chassis, 0) + 0.15); } },
    });
  }
  if (d.fuelTank < 0.8) {
    jobs.push({
      id: 'fuel', label: 'Fuel tank', state: pct(d.fuelTank), urgency: 2 * (1 - d.fuelTank),
      hint: 'Split. Real chance of a fire if it is hit again.',
      fix: { label: 'New tank', mins: 6, apply: (x) => { x.fuelTank = 1; } },
      bodge: { label: 'Soap and a patch', mins: 2, apply: (x) => { x.fuelTank = Math.min(1, x.fuelTank + 0.3); } },
    });
  }
  const missing = PANELS.filter((p) => !d.attached(p));
  if (missing.length) {
    jobs.push({
      id: 'panels', label: 'Missing panels', state: missing.map((p) => panelName(p, d.model).toLowerCase()).join(', '), urgency: missing.length * 0.3,
      hint: `${!d.attached(d.bus ? 'boot' : 'bonnet') ? `No ${d.bus ? 'engine cover' : 'bonnet'}: engine takes more from every hit. ` : ''}${!d.attached('doorL') || !d.attached('doorR') ? 'No door: side hits hurt more. ' : ''}${!d.attached('bumperF') || !d.attached('bumperR') ? 'No bumper: that end crumples sooner.' : ''}`.trim() || 'Cosmetic, mostly.',
      fix: { label: 'Refit them', mins: 2 * missing.length, apply: (x) => { for (const p of missing) x.panel[p] = 1; } },
    });
  }
  return jobs;
}

/** reset what cools off or burns out between events; damage stays */
export function restBetweenEvents(d: Damage) {
  d.temp = 70; d.fire = 0; d.sputter = 0;
}
