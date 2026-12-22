import { JUMP_LIP, JUMP_ZONE, SPRINT, bigJump, bowl, crushYard, jumpSafe, sprintTrack, stadium, testYard, testCircuit, figureEight, oval, rallycross, distToLine, grid, Arena } from './sim/arena';
import { desertLoop } from './sim/desert';
import { rattlesnakeRun } from './sim/rattlesnake';
import { Car } from './sim/car';
import { CAR_MODELS, COACH, PLAYER_MODELS, MONSTER_TRUCK, TROPHY_TRUCK, DRIVER_NAMES, PAINTS, modelHandling } from './sim/data';
import { Damage, DEFAULT_LOADOUT, Loadout, panelName } from './sim/damage';
import { PREP_BUDGET, prepSlots, prepCost, prepSummary, setPrep } from './game/prep';
import { JumpTry, Sprint } from './sim/events';
import { landOf } from './sim/land';
import { LapTimer } from './game/laptimer';
import { TruckRacer } from './game/ai/truck';
import { ControlInput } from './sim/types';
import { Rng } from './sim/vec';
import { Mode, World } from './sim/world';
import { Controller, Keyboard, PlayerController } from './game/controllers';
import { MouseLook } from './game/mouse';
import { AIDriver, AIProfile } from './game/ai/driver';
import { DerbyProfile } from './game/ai/derby';
import { RoughProfile } from './game/ai/rough';
import { RaceProfile, Figure8Profile } from './game/ai/race';
import { rollPersonality, describe } from './game/ai/personality';
import { Audio } from './game/audio';
import { TunePanel } from './game/tune';
import { Renderer } from './render/renderer';
import { Hud } from './render/hud';
import { Night, NIGHT_EVENTS, PIT_MINUTES, jobsFor, restBetweenEvents, Job } from './game/night';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new Renderer(canvas, document.getElementById('gl') as HTMLCanvasElement);
const hud = new Hud();
const kb = new Keyboard();
const audio = new Audio();
const tune = new TunePanel();
const mouse = new MouseLook(canvas, () => !paused && !tune.visible && renderer.chase);

const $ = (id: string) => document.getElementById(id)!;
const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
let modelIdx = +(store.get('demoderby.model') ?? PLAYER_MODELS.findIndex((m) => m.id === 'longhorn')) || 0;
let paint = store.get('demoderby.paint') ?? PAINTS[0];
const loadLoadout = (): Loadout => { try { return { ...DEFAULT_LOADOUT, ...JSON.parse(store.get('demoderby.loadout.v1') || '{}') }; } catch { return DEFAULT_LOADOUT; } };

let world: World | null = null;
/** the banger night in progress, and which entrant each car in the current event is */
let night: Night | null = null;
const carEntrant = new Map<number, number>();
let controllers: Controller[] = [];
let player: Car | null = null;
let paused = true;

function buildMenu() {
  const cars = $('cars');
  cars.innerHTML = '';
  PLAYER_MODELS.forEach((m, i) => {
    const h = modelHandling(m);
    const d = document.createElement('div');
    d.className = 'card' + (i === modelIdx ? ' sel' : '');
    d.innerHTML = `<small style="margin:0 0 2px;letter-spacing:1px">${m.cls.toUpperCase()}</small><b>${m.name.toUpperCase()}</b><small>${m.blurb}</small><small>${h.mass} kg · ${h.enginePower} kW · ${h.drive}</small>`;
    d.onclick = () => { modelIdx = i; store.set('demoderby.model', String(i)); buildMenu(); };
    cars.appendChild(d);
  });
  const pp = $('paints');
  pp.innerHTML = '<span style="margin-right:6px">PAINT</span>';
  for (const p of PAINTS) {
    const s = document.createElement('div');
    s.className = 'swatch' + (p === paint ? ' sel' : '');
    s.style.background = p;
    s.onclick = () => { paint = p; store.set('demoderby.paint', p); buildMenu(); };
    pp.appendChild(s);
  }
}

type Venue = 'yard' | 'pit' | 'circuit' | 'figure8' | 'oval' | 'rallycross' | 'crush' | 'stadium' | 'jump' | 'sprint' | 'desert' | 'rattlesnake' | 'baja';
const inDesert = (v: Venue) => v === 'desert' || v === 'rattlesnake' || v === 'baja';
/** race length per track, aiming for two to three minutes */
const RACE_LAPS: Partial<Record<Venue, number>> = { circuit: 6, figure8: 5, oval: 6, rallycross: 4, baja: 2 };
let lastVenue: Venue = 'yard';
/** the monster truck is a test vehicle with its own buttons, not one of the cars on the menu */
let inTruck = false;
/** where the new physics is on trial: everywhere but the truck events. P swaps it for the old */
const TRIAL = new Set<Venue>(['yard', 'pit', 'circuit', 'figure8', 'oval', 'rallycross']);
let onTrial = false;
let newPhysics = true;
/** the cars whose feel on it has been matched to the old one */
const TUNED = new Set(PLAYER_MODELS.map((m) => m.id));
/** freestyle with no clock */
let practice = false;
/** the desert is too fast to drive from above, so it switches to the chase camera; the next venue switches back unless the driver has chosen for themselves */
let lentChase = false;
/** section and lap times, on a course that has them */
let timer: LapTimer | null = null;
/** the big jump so far: how many cars are out there, misses, and the best cleared */
const FIRST_CARS = 6, MISSES = 3;
let jump = { cars: FIRST_CARS, misses: 0, best: 0, far: 0 };
/** sprint knockout: which round, and how good each round's opponent is */
const ROUNDS = ['QUARTER FINAL', 'SEMI FINAL', 'FINAL'], RIVAL_SKILL = [0, 0.4, 1];
let round = 0;
/** how good each rival in the desert race is, quickest first */
const RIVALS = [0.95, 0.8, 0.6, 0.4, 0.2];
/** which AI brain each kind of event uses */
const profileFor = (arena: Arena, mode: Mode): AIProfile =>
  mode === 'lcs' || mode === 'sandbox' ? DerbyProfile : arena.terrain ? RoughProfile : arena.crossings?.length ? Figure8Profile : RaceProfile;

function start(venue: Venue, nightEvent = false, truck = false, free = false) {
  practice = free;
  inTruck = truck && !nightEvent;
  if (!nightEvent) { night = null; lastVenue = venue; }
  carEntrant.clear();
  const mode: Mode = venue === 'yard' || venue === 'crush' || (inDesert(venue) && venue !== 'baja') ? 'sandbox' : venue === 'pit' ? 'lcs' : venue === 'stadium' ? 'freestyle' : venue === 'jump' || venue === 'sprint' ? 'event' : 'track';
  audio.init();
  const arena: Arena = venue === 'yard' ? testYard(true) : venue === 'crush' ? crushYard() : venue === 'desert' ? desertLoop() : venue === 'rattlesnake' || venue === 'baja' ? rattlesnakeRun() : venue === 'stadium' ? stadium(tune.show.size) : venue === 'jump' ? bigJump(jump.cars, tune.show.size) : venue === 'sprint' ? sprintTrack(tune.show.size) : venue === 'circuit' ? testCircuit() : venue === 'figure8' ? figureEight() : venue === 'oval' ? oval() : venue === 'rallycross' ? rallycross() : bowl();
  const seed = (Math.random() * 1e9) | 0;
  const w = new World(arena, mode, seed, venue === 'stadium' ? (practice ? Infinity : tune.show.secs) : undefined);
  const rng = new Rng(seed);
  const model = inDesert(venue) ? TROPHY_TRUCK : inTruck ? MONSTER_TRUCK : PLAYER_MODELS[modelIdx];
  const saved = tune.saved(model);
  let me: Car;
  if (night && nightEvent) {
    // same cars, same dents: rebuild each entrant's car around the damage it brought from the last event
    controllers = [];
    const order = night.idx === 0 ? night.entrants.map((_, i) => i).sort(() => rng.next() - 0.5) : night.standings().reverse().map((e) => night!.entrants.indexOf(e));
    const long = order.findIndex((ei) => night!.entrants[ei].model.bus);
    if (long >= 0) makeRoom(arena, long);
    let player: Car | undefined;
    order.forEach((ei, slot) => {
      const e = night!.entrants[ei];
      const sp = arena.spawns[slot % arena.spawns.length];
      const sv = e.isPlayer ? tune.saved(e.model) : null;
      const c = new Car(e.model, e.name, e.color, e.number, sp.p, sp.angle, e.loadout, sv ? { ...modelHandling(e.model), ...sv } : undefined);
      restBetweenEvents(e.damage);
      c.damage = e.damage;
      c.updateExtents();
      c.applyHandling();
      c.isPlayer = e.isPlayer;
      c.tag = e.tag ?? '';
      w.cars.push(c);
      carEntrant.set(c.id, ei);
      if (e.isPlayer) { player = c; controllers.push(new PlayerController(c.id, kb)); }
      else controllers.push(new AIDriver(c.id, seed + slot * 77, e.pers!, profileFor(arena, mode)));
    });
    me = player!;
  } else {
  if (model.bus) makeRoom(arena, 0);
  // the desert race lines the quickest up at the front, with you in the middle of them
  const rough = venue === 'baja', mySlot = rough ? RIVALS.length / 2 + 0.5 : 0;
  if (rough) arena.spawns = grid(arena.centerline!, arena.trackWidth!);
  const sp = arena.spawns[mySlot];
  me = new Car(model, 'You', paint, 7, sp.p, sp.angle, loadLoadout(), saved ? { ...modelHandling(model), ...saved } : undefined);
  me.isPlayer = true;
  me.mon?.settle(me, arena);
  w.cars.push(me);
  controllers = [new PlayerController(me.id, kb)];
  const names = [...DRIVER_NAMES].sort(() => rng.next() - 0.5);
  const paints = PAINTS.filter((p) => p !== paint);
  const n = rough ? RIVALS.length : arena.parked ? 0 : mode === 'sandbox' ? 5 : 7;
  const numbers = Array.from({ length: 89 }, (_, i) => i + 10).filter((x) => x !== 7).sort(() => rng.next() - 0.5);
  for (let i = 0; i < n; i++) {
    const s = arena.spawns[rough ? i + (i >= mySlot ? 1 : 0) : (i + 1) % arena.spawns.length];
    const m = rough ? TROPHY_TRUCK : rng.pick(CAR_MODELS);
    const lo: Loadout = rough ? DEFAULT_LOADOUT : {
      bullBar: rng.next() < 0.3, radiator: rng.pick(['stock', 'stock', 'heavy', 'relocated']), cage: rng.pick(['none', 'half', 'full']),
      tyres: rng.pick(['street', 'dirt', 'reinforced']), engineTune: rng.pick(['stock', 'stock', 'hot']), fuelCell: rng.next() < 0.4,
    };
    const c = new Car(m, names[i], paints[i % paints.length], numbers[i], s.p, s.angle, lo);
    w.cars.push(c);
    const pers = rollPersonality(rng, mode === 'sandbox' ? { aggression: 0.5 } : rough ? { skill: RIVALS[i] } : {});
    const ai = new AIDriver(c.id, seed + i * 77, pers, profileFor(arena, mode));
    c.tag = describe(pers);
    if (mode === 'sandbox') ai.passive = true;
    controllers.push(ai);
  }
  }
  if (arena.parked) parkCars(w, rng, PAINTS.filter((p) => p !== paint));
  if (mode === 'freestyle') w.startShow();
  if (venue === 'jump') { w.event = new JumpTry(w, me, jump.cars, JUMP_LIP, jumpSafe(jump.cars) - 1.5, JUMP_ZONE + 1.5); w.countdown = 1; }
  if (venue === 'sprint') {
    const s = arena.spawns[1], rival = new Car(MONSTER_TRUCK, rng.pick(DRIVER_NAMES), rng.pick(PAINTS.filter((p) => p !== paint)), rng.int(10, 98), s.p, s.angle);
    w.cars.push(rival);
    controllers.push(new TruckRacer(rival.id, seed, RIVAL_SKILL[round], Math.sign(s.p.y)));
    w.event = new Sprint(w, SPRINT.postX, SPRINT.postY, SPRINT.startX + 4);
  }
  onTrial = TRIAL.has(venue) && !inTruck;
  if (onTrial && newPhysics) w.useRigs();
  world = w;
  player = me;
  timer = arena.sections ? new LapTimer(w, me, store) : null;
  renderer.setArena(arena);
  renderer.followId = me.id;
  renderer.cam = { ...me.pos, z: me.z };
  if (inDesert(venue) && !renderer.chase) renderer.chase = lentChase = true;
  else if (!inDesert(venue) && lentChase) renderer.chase = lentChase = false;
  tune.inShow = !!w.show || !!w.event;
  tune.attach(me, w.cars.filter((c) => c !== me));
  if (tune.invincible) w.invincible.add(me.id);
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('pits').classList.add('hidden');
  $('prep').classList.add('hidden');
  paused = false;
  if (mode !== 'sandbox') hud.flash('READY', 1.2);
  if (mode === 'track') {
    w.raceLaps = night && nightEvent ? night.event.laps : RACE_LAPS[venue] ?? 5;
    hud.push(`${arena.name.toUpperCase()}: ${w.raceLaps} LAPS. GO ON GREEN`, '#e8e2d0');
  }
  if (night && nightEvent) hud.push(`BANGER NIGHT ${night.idx + 1}/${NIGHT_EVENTS.length}: ${night.event.title}`, '#ffd23a');
  else if (w.show) hud.push('Off the flip ramp: hold accelerate to backflip, brake to front flip, let go to land', '#e8e2d0');
  if (w.show) hud.push(practice ? 'PRACTICE: no clock, ride it as long as you like' : `${w.timeLimit} SECONDS. PUT ON A SHOW`, '#ffd23a');
  if (venue === 'jump') hud.push(`${jump.cars} CARS. ${MISSES - jump.misses} ${MISSES - jump.misses === 1 ? 'MISS' : 'MISSES'} LEFT. Land on the far ramp`, '#ffd23a');
  else if (venue === 'sprint') hud.push(`${ROUNDS[round]}: out, right around the tyres, and back over the line`, '#ffd23a');
  else if (mode === 'sandbox' && inDesert(venue)) { hud.push(timer ? 'The clock starts at the line. Six sections, each with its own rhythm to find' : 'Follow the flags. Find the speed that floats the whoops, and lift where a jump would throw you too far', '#ffd23a'); hud.push('CHASE CAMERA: move the mouse to look around, V to change', '#58d16a'); }
  else if (!w.show && arena.parked) hud.push('Drive over things. 1 brings in fresh cars', '#ffd23a');
  else if (me.rig && venue === 'yard') { hud.push(TUNED.has(me.model.id) ? 'NEW PHYSICS. The ramp by the top fence rolls it. Press 1 to wake the others' : `The ${me.model.name} is not tuned for the new physics yet, so it will feel off`, '#ffd23a'); hud.push('P swaps old and new while you drive, L changes the diff', '#58d16a'); }
  else if (mode === 'sandbox') hud.push('Test yard: the other cars are parked. Press 1 to wake them', '#ffd23a');
}

/** a coach on the start grid needs a longer slot than a car */
function makeRoom(arena: Arena, slot: number) {
  if (arena.centerline) arena.spawns = grid(arena.centerline, arena.trackWidth!, slot);
}

/** fill the yard with scrap to drive over */
function parkCars(w: World, rng: Rng, paints: string[]) {
  w.arena.parked!.forEach((s, i) => {
    const body = s.kind === 'coach' ? COACH : CAR_MODELS.find((m) => m.cls === s.kind) ?? rng.pick(CAR_MODELS);
    const c = new Car(body, 'Scrapper', paints[i % paints.length], rng.int(10, 98), s.p, s.angle);
    c.controls = { throttle: 0, brake: 0, steer: 0, handbrake: true };
    w.cars.push(c);
  });
}

function toMenu() {
  mouse.release();
  paused = true;
  world = null;
  night = null;
  $('pits').classList.add('hidden');
  $('prep').classList.add('hidden');
  $('results').classList.add('hidden');
  $('menu').classList.remove('hidden');
  tune.el.classList.add('hidden');
  buildMenu();
}

function showRaceResults(w: World) {
  const order = w.standings();
  const leader = order[0];
  const n = w.arena.centerline?.length ?? 1;
  const status = (c: Car) => {
    if (c.wrecked) return `DNF, wrecked lap ${Math.min(c.laps + 1, w.raceLaps)}`;
    if (c.finished) return c === leader ? fmtLap(c.finishTime) : `+${(c.finishTime - leader.finishTime).toFixed(1)}s`;
    if (w.arena.course) return 'Still out there';
    const down = Math.max(1, Math.ceil((w.raceLaps * n - w.progress(c)) / n));
    return `+${down} lap${down > 1 ? 's' : ''}`;
  };
  const me = order.findIndex((c) => c.isPlayer) + 1;
  $('resTitle').textContent = me === 1 ? 'YOU WIN!' : player?.wrecked ? 'WRECKED OUT' : `YOU FINISHED P${me}`;
  $('resTable').innerHTML = '<tr><th>Pos</th><th>Driver</th><th>Car</th><th>Time</th><th>Best lap</th></tr>' + order.map((c, i) =>
    `<tr style="${c.isPlayer ? 'color:#ffd23a' : c.wrecked ? 'opacity:.6' : ''}"><td>${c.wrecked ? '-' : i + 1}</td><td>${c.name}${c.tag ? ` <small style="opacity:.6">${c.tag}</small>` : ''}</td><td>${c.model.name}</td><td>${status(c)}</td><td>${c.bestLap ? fmtLap(c.bestLap) : '-'}</td></tr>`).join('');
  $('results').classList.remove('hidden');
}

/** three misses and it is over; clear them and more cars go in */
function afterJump(t: JumpTry) {
  const r = t.result!;
  if (r.clear) { jump.best = t.cars; jump.far = Math.max(jump.far, r.dist); jump.cars += t.cars < 12 ? 2 : 1; } else jump.misses++;
  if (jump.misses < MISSES) return start('jump', false, true);
  const key = 'demoderby.jump.best', best = +(store.get(key) ?? 0) || 0;
  if (jump.best > best) store.set(key, String(jump.best));
  $('resTitle').textContent = jump.best > best ? 'NEW RECORD' : 'THREE MISSES';
  $('resTable').innerHTML = `<tr style="color:#ffd23a"><th style="font-size:30px">Cars cleared</th><th style="font-size:30px">${jump.best}</th></tr>`
    + `<tr><td>Longest clean jump</td><td>${jump.far.toFixed(0)} m</td></tr><tr><td>Record</td><td>${Math.max(best, jump.best)} cars</td></tr>`;
  $('results').classList.remove('hidden');
}

function showSprintResults(w: World, s: Sprint) {
  const won = s.winner === player, champion = won && round === ROUNDS.length - 1;
  $('resTitle').textContent = champion ? 'SPRINT CHAMPION!' : won ? `THROUGH TO THE ${ROUNDS[round + 1]}` : `KNOCKED OUT: ${ROUNDS[round]}`;
  const rows = w.cars.filter((c) => c.mon).sort((a, b) => (s.times.get(a.id) ?? 999) - (s.times.get(b.id) ?? 999));
  $('resTable').innerHTML = '<tr><th>Driver</th><th>Time</th></tr>' + rows.map((c) => `<tr style="${c.isPlayer ? 'color:#ffd23a' : ''}"><td>${c.name}</td><td>${s.times.has(c.id) ? s.times.get(c.id)!.toFixed(2) + 's' : 'Did not finish'}</td></tr>`).join('');
  $('again').textContent = champion ? 'DEFEND THE TITLE' : won ? 'NEXT ROUND' : 'START AGAIN';
  round = won && !champion ? round + 1 : 0;
  $('results').classList.remove('hidden');
}

/** the judges' card: score, how it was made up, and whether it beats the best so far */
function showFreestyleResults(w: World) {
  const s = w.show!, key = 'demoderby.freestyle.best', best = +(store.get(key) ?? 0) || 0;
  const record = s.score > best && !practice;
  if (record) store.set(key, String(s.score));
  $('resTitle').textContent = player?.wrecked ? 'BROKE THE TRUCK' : record ? 'NEW BEST RUN' : 'RUN OVER';
  const top = [...s.log].sort((a, b) => b.pts - a.pts).slice(0, 7);
  $('resTable').innerHTML = `<tr style="color:#ffd23a"><th style="font-size:30px">${s.score.toLocaleString('en-GB')} points</th><th style="font-size:30px">${s.rating.toFixed(1)} / 10</th></tr>`
    + `<tr><td>Best run</td><td>${Math.max(best, practice ? 0 : s.score).toLocaleString('en-GB')}</td></tr>`
    + `<tr><td>Obstacles used</td><td>${s.seen.size} of ${s.names.length}</td></tr>`
    + `<tr><td>Longest air · highest</td><td>${s.bestAir.toFixed(1)}s · ${s.bestDrop.toFixed(1)}m</td></tr>`
    + `<tr><td>Flips landed · cars flattened</td><td>${s.flips} · ${s.crushed}</td></tr>`
    + (top.length ? '<tr><th>Best moments</th><th></th></tr>' : '') + top.map((t) => `<tr><td>${t.name}${t.mult > 1 ? ` <small style="opacity:.6">x${t.mult} combo</small>` : ''}</td><td>+${t.pts.toLocaleString('en-GB')}</td></tr>`).join('');
  $('results').classList.remove('hidden');
}

/** last car standing order: survivors by points, then the wrecked, last out first */
function rankLcs(w: World) {
  return [...w.cars].sort((a, b) => {
    if (a.wrecked !== b.wrecked) return a.wrecked ? 1 : -1;
    if (a.wrecked && b.wrecked) return b.wreckedAt - a.wreckedAt;
    return b.score - a.score;
  });
}

function showNightResults(w: World) {
  const n = night!;
  const ev = n.event;
  const order = w.raceLaps ? w.standings() : rankLcs(w);
  const out = new Set(order.filter((c) => c.wrecked).map((c) => carEntrant.get(c.id)!));
  const before = new Map(n.entrants.map((e) => [e, e.points]));
  n.record(order.map((c) => carEntrant.get(c.id)!), out);
  const me = order.findIndex((c) => c.isPlayer) + 1;
  const last = n.done;
  const champ = n.standings()[0];
  $('resTitle').textContent = last ? (champ.isPlayer ? 'YOU WON THE NIGHT!' : `${champ.name.toUpperCase()} TAKES THE NIGHT`) : `${ev.title.split(':')[0]}: P${me}`;
  const evRows = order.map((c, i) => {
    const e = n.entrants[carEntrant.get(c.id)!];
    const got = e.points - before.get(e)!;
    return `<tr style="${c.isPlayer ? 'color:#ffd23a' : c.wrecked ? 'opacity:.6' : ''}"><td>${i + 1}</td><td>${c.name}${c.tag ? ` <small style="opacity:.6">${c.tag}</small>` : ''}</td><td>${c.model.name}</td><td>${c.wrecked ? 'Wrecked' : c.finished || !w.raceLaps ? 'Finished' : 'Running'}</td><td>+${got}</td><td>${e.points}</td></tr>`;
  }).join('');
  const nightRows = n.standings().map((e, i) =>
    `<tr style="${e.isPlayer ? 'color:#ffd23a' : ''}"><td>${i + 1}</td><td>${e.name}</td><td>${e.model.name}</td><td>${e.places.join(' · ')}</td><td></td><td>${e.points}</td></tr>`).join('');
  $('resTable').innerHTML = last
    ? '<tr><th>#</th><th>Driver</th><th>Car</th><th>Heat · Figure 8 · Final</th><th></th><th>Points</th></tr>' + nightRows
    : '<tr><th>Pos</th><th>Driver</th><th>Car</th><th>Status</th><th>Pts</th><th>Night</th></tr>' + evRows;
  $('again').textContent = last ? 'NEW NIGHT' : 'TO THE PITS';
  $('toMenu').textContent = last ? 'MENU' : 'QUIT NIGHT';
  $('results').classList.remove('hidden');
}

function showResults(w: World) {
  paused = true;
  $('again').textContent = 'RUN IT BACK';
  $('toMenu').textContent = 'MENU';
  if (night) return showNightResults(w);
  if (w.show) return showFreestyleResults(w);
  if (w.event instanceof JumpTry) return afterJump(w.event);
  if (w.event instanceof Sprint) return showSprintResults(w, w.event);
  if (w.raceLaps) return showRaceResults(w);
  const ranked = rankLcs(w);
  const winner = ranked[0];
  if (!winner.wrecked) winner.score += 2000;
  $('resTitle').textContent = winner.isPlayer ? 'LAST ONE RUNNING!' : `${winner.name.toUpperCase()} WINS`;
  $('resTable').innerHTML = '<tr><th>#</th><th>Driver</th><th>Car</th><th>Status</th><th>Points</th></tr>' + ranked.map((c, i) =>
    `<tr style="${c.isPlayer ? 'color:#ffd23a' : ''}"><td>${i + 1}</td><td>${c.name}${c.tag ? ` <small style="opacity:.6">${c.tag}</small>` : ''}</td><td>${c.model.name}</td><td>${c.wrecked ? 'Wrecked ' + fmt(c.wreckedAt) : 'Running'}</td><td>${c.score}</td></tr>`).join('');
  $('results').classList.remove('hidden');
}
const fmtLap = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

$('playYard').onclick = () => start('yard');
$('truckShow').onclick = () => start('stadium', false, true);
$('truckPractice').onclick = () => start('stadium', false, true, true);
const newJump = () => { jump = { cars: FIRST_CARS, misses: 0, best: 0, far: 0 }; start('jump', false, true); };
$('truckJump').onclick = newJump;
$('truckSprint').onclick = () => { round = 0; start('sprint', false, true); };
$('truckYard').onclick = () => start('crush', false, true);
$('playRattlesnake').onclick = () => start('rattlesnake');
$('raceRattlesnake').onclick = () => start('baja');
$('playDesert').onclick = () => start('desert');
$('truckPit').onclick = () => start('pit', false, true);
$('playPit').onclick = () => start('pit');
$('playTrack').onclick = () => start('circuit');
$('play8').onclick = () => start('figure8');
$('playOval').onclick = () => start('oval');
$('playRx').onclick = () => start('rallycross');
$('again').onclick = () => {
  if (night && !night.done) return showPits();
  if (night && night.done) return startNight();
  if (lastVenue === 'jump') return newJump();
  start(lastVenue, false, inTruck, practice);
};
$('playNight').onclick = () => startNight();

function startNight() {
  night = new Night({ model: PLAYER_MODELS[modelIdx], color: paint, loadout: DEFAULT_LOADOUT }, (Math.random() * 1e9) | 0);
  showPrep();
}

/** Car prep before the heat: a fixed budget, every mod has a downside, it all has to last the night. */
function showPrep() {
  const n = night!;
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
    start(n.event.venue, true);
  };
  $('prepBack').onclick = toMenu;
  $('menu').classList.add('hidden');
  $('results').classList.add('hidden');
  $('prep').classList.remove('hidden');
}

/** The pits: limited time, every problem is fix, bodge or leave. */
function showPits() {
  const n = night!;
  n.pitRivals(new Rng((Math.random() * 1e9) | 0));
  const d = n.player.damage;
  const jobs = jobsFor(d).sort((a, b) => b.urgency - a.urgency);
  const choice = new Map<string, 'leave' | 'fix' | 'bodge'>(jobs.map((j) => [j.id, 'leave']));
  const used = () => jobs.reduce((s, j) => s + (choice.get(j.id) === 'fix' ? j.fix!.mins : choice.get(j.id) === 'bodge' ? j.bodge!.mins : 0), 0);
  $('pitTitle').textContent = `THE PITS · NEXT: ${n.event.title}`;
  const render = () => {
    const left = PIT_MINUTES - used();
    $('pitClock').textContent = `${left} of ${PIT_MINUTES} minutes left`;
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
    start(n.event.venue, true);
  };
  $('results').classList.add('hidden');
  $('pits').classList.remove('hidden');
}
$('toMenu').onclick = toMenu;
buildMenu();

function repair(c: Car, fix = true) {
  if (fix) {
    c.damage = Damage.forModel(c.damage.loadout, c.model);
    c.updateExtents();
    c.wreckedAt = -1;
  }
  world!.putBack(c);
}

/** the same car, in the same place, at the same speed, on the other physics */
function swapPhysics(w: World) {
  newPhysics = !newPhysics;
  if (newPhysics) { w.useRigs(); hud.push('NEW PHYSICS', '#58d16a'); return; }
  for (const c of w.cars) {
    c.rig?.leave();
    // the old one knows nothing of being up on the bank
    if (!w.arena.inside(c.pos, 0)) { const s = w.arena.spawns[w.cars.indexOf(c) % w.arena.spawns.length]; c.pos = { ...s.p }; c.angle = s.angle; c.vel = { x: 0, y: 0 }; }
  }
  hud.push(`OLD PHYSICS${w.arena.jumps ? '. It cannot take the ramps: they throw it in the air' : ''}`, '#ffb24a');
}

const DIFFS: [string, number | null][] = [['OPEN: each wheel turns as it likes', 0], ['WELDED: both wheels always turn together', 1], ['AS STANDARD', null]];
let diff = 2;
function nextDiff(c: Car) {
  diff = (diff + 1) % DIFFS.length;
  const end = c.handling.drive === 'FWD' ? 'diffFront' : 'diffRear';
  c.handling[end] = DIFFS[diff][1] ?? modelHandling(c.model)[end];
  hud.push(`${end === 'diffFront' ? 'FRONT' : 'BACK'} DIFF ${DIFFS[diff][0]}`, '#58d16a');
}

const STEP = 1 / 60;
let acc = 0;
let last = performance.now();
let time = 0;
let ended = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!world || !player) return;
  const w = world;

  if (kb.hit('Escape')) { toMenu(); kb.endFrame(); return; }
  if (kb.hit('KeyT')) tune.toggle();
  if (kb.hit('KeyM')) audio.toggleMute();
  if (kb.hit('KeyZ')) renderer.zoomView(1 / 1.2);
  if (kb.hit('KeyX')) renderer.zoomView(1.2);
  if (kb.hit('KeyV')) { lentChase = false; renderer.chase = !renderer.chase; renderer.resetView(); hud.push(renderer.chase ? 'CHASE CAMERA: move the mouse to look around, wheel to zoom' : 'FIXED CAMERA', '#58d16a'); }
  const m = mouse.take();
  renderer.steerView(((kb.has('KeyE') ? 1 : 0) - (kb.has('KeyQ') ? 1 : 0)) * dt * 1.5 + m.x * 0.0045, m.y * 0.0035);
  if (m.wheel) renderer.zoomView(Math.pow(1.12, m.wheel));
  if (paused || tune.visible || !renderer.chase) mouse.release();
  if (player.mon?.tumble && !player.wrecked && (w.mode === 'sandbox' || player.mon.tumble.settled) && kb.hit('KeyR')) {
    player.mon.flip(player);
    w.show?.helped();
    hud.push('Back on its wheels', '#58d16a');
  }
  // over in a derby, it has to stop rolling first; in a race R puts it back on the track, below
  if (player.rig?.over && !player.wrecked && !w.raceLaps && (w.mode === 'sandbox' || player.rig.settled) && kb.hit('KeyR')) {
    player.rig.right(landOf(w.arena));
    hud.push('Back on its wheels', '#58d16a');
  }
  if (onTrial && kb.hit('KeyP')) swapPhysics(w);
  if (player.rig && kb.hit('KeyL')) nextDiff(player);
  if (w.show && !w.finished && !player.wrecked && !player.mon?.tumble && player.speed < 3 && kb.hit('KeyR')) {
    // stuck on something: back to the gate, damage and clock carry on
    repair(player, false);
    w.show.helped();
    hud.push('Back to the start', '#e8e2d0');
  }
  if (kb.hit('KeyR') && w.mode !== 'lcs' && !w.show && !w.event && (!player.wrecked || (w.arena.desert && !w.raceLaps))) {
    // in a race R only puts you back on the track; damage stays
    const racing = w.raceLaps > 0;
    repair(player, !racing);
    hud.push(racing ? 'Back on track' : 'Car repaired', '#58d16a');
  }
  if (w.arena.parked?.length && !w.event && kb.hit('Digit1')) {
    // clear the wreckage and line up a new lot, but never drop one on the truck
    w.cars = w.cars.filter((c) => c === player);
    player.mon?.reset();
    parkCars(w, new Rng((Math.random() * 1e9) | 0), PAINTS.filter((p) => p !== paint));
    w.cars = w.cars.filter((c) => c === player || Math.hypot(c.pos.x - player!.pos.x, c.pos.y - player!.pos.y) > 6);
    hud.push('Fresh cars', '#58d16a');
  } else if (kb.hit('Digit1') && w.mode === 'sandbox') {
    const ais = controllers.filter((c): c is AIDriver => c instanceof AIDriver);
    const wake = ais.some((a) => a.passive);
    ais.forEach((a) => (a.passive = !wake));
    for (const c of w.cars) if (c !== player && c.wrecked) repair2(c);
    hud.push(wake ? 'They are coming for you' : 'Yard cars parked', wake ? '#ff6a4a' : '#e8e2d0');
  }
  if (tune.invincible) w.invincible.add(player.id); else w.invincible.delete(player.id);

  if (!paused) {
    acc += dt;
    while (acc >= STEP) {
      const inputs = new Map<number, ControlInput>();
      for (const c of controllers) inputs.set(c.carId, c.update(w, STEP));
      const wasCount = w.countdown;
      w.step(STEP, inputs);
      const split = timer?.step(STEP);
      if (split) hud.push(`${split.name}  ${split.time.toFixed(1)}${split.gain === null ? '' : `  ${split.gain < 0 ? '' : '+'}${split.gain.toFixed(1)}`}`, split.gain !== null && split.gain < 0 ? '#58d16a' : '#e8e2d0');
      if (wasCount > 0) {
        const a = Math.ceil(wasCount), b = Math.ceil(w.countdown);
        if (a !== b) hud.flash(b > 0 ? String(b) : 'GO!', 0.9, b > 0 ? '#ffd23a' : '#58d16a');
      }
      acc -= STEP;
    }
    time += dt;
  }

  const events = w.events;
  w.events = [];
  renderer.handleEvents(w, events, player.id);
  audio.events(events, w.car(renderer.followId) ?? player);
  for (const e of events) {
    if (e.t === 'wreck') {
      const c = w.car(e.car)!, by = w.car(e.by);
      if ((w.show || w.event) && !c.mon) continue; // scrap is there to be wrecked
      if (e.why === 'over') hud.push(`${c.name.toUpperCase()} OUT: LEFT ON ITS ROOF`, c.isPlayer ? '#ff4a32' : '#ffd23a');
      else if (e.why === 'nohit') hud.push(`${c.name.toUpperCase()} OUT: NO CONTACT`, c.isPlayer ? '#ff4a32' : '#ffd23a');
      else hud.push(`${c.name.toUpperCase()} WRECKED${by ? ' BY ' + by.name.toUpperCase() : ''}`, c.isPlayer ? '#ff4a32' : '#ffd23a');
      if (c.isPlayer) hud.flash(e.why === 'nohit' ? 'OUT: NO CONTACT' : e.why === 'over' ? 'OUT: STUCK ON ITS ROOF' : 'WRECKED', 2, '#ff4a32');
      if (c.isPlayer && w.arena.desert && !w.raceLaps) hud.push('Press R for a fresh truck', '#e8e2d0');
    } else if (e.t === 'points' && e.car === player.id) hud.push(`${e.reason} +${e.pts}`);
    else if (e.t === 'righted' && w.show) continue; // scored as a save instead
    else if (e.t === 'over' && e.car === player.id) hud.push('OVER SHE GOES', '#ff6a4a');
    else if (e.t === 'righted' && e.car === player.id) hud.push('BACK ON ITS WHEELS', '#58d16a');
    else if (e.t === 'wheeloff' && e.car === player.id) hud.push('LOST A WHEEL', '#ff6a4a');
    else if (e.t === 'panel' && e.car === player.id) hud.push(`LOST THE ${panelName(e.panel, player.model.bus, player.model.cls === 'trophy')}`, '#ffb24a');
    else if (e.t === 'lap' && e.car === player.id) {
      const of = w.raceLaps ? ` ${Math.min(player.laps, w.raceLaps)}/${w.raceLaps}` : '';
      hud.push(`LAP${of}  ${fmtLap(e.time)}${e.best ? '  BEST' : ''}`, e.best ? '#58d16a' : '#ffd23a');
      if (w.raceLaps && player.laps === w.raceLaps - 1) hud.flash('FINAL LAP', 1.6, '#ffffff');
    } else if (e.t === 'finish' && w.event) {
      if (e.pos === 1) hud.flash(e.car === player.id ? 'YOU WIN!' : 'BEATEN', 2.5, e.car === player.id ? '#58d16a' : '#ff4a32');
    } else if (e.t === 'finish') {
      const c = w.car(e.car)!;
      if (c.isPlayer) { hud.flash(e.pos === 1 ? 'YOU WIN!' : `P${e.pos}`, 2.5, e.pos === 1 ? '#58d16a' : '#ffd23a'); hud.push(`FINISHED P${e.pos}  ${fmtLap(e.time)}`, '#58d16a'); }
      else if (e.pos === 1) hud.push(`CHEQUERED FLAG: ${c.name.toUpperCase()} WINS`, '#ffffff');
    }
    else if (e.t === 'fire' && e.car === player.id) hud.push('FUEL FIRE!', '#ff8a1a');
  }
  // spectate when wrecked
  if (player.wrecked && w.mode !== 'sandbox' && !w.show && !w.event) {
    const f = w.car(renderer.followId);
    if (!f || f.wrecked) { const next = w.alive[0]; if (next) renderer.followId = next.id; }
  }
  renderer.render(w, paused ? 0 : dt, time);
  audio.update(w.car(renderer.followId), renderer.excitement);
  const hint = w.mode === 'track'
    ? `R back on track${onTrial ? ' · P old/new physics' : ''} · T tune · Z/X zoom · Esc menu`
    : w.show
    ? 'R rights it once it stops, or back to the start if stuck · 1 fresh cars · T tune · Z/X zoom · Esc menu'
    : w.event
    ? 'R rights it once it stops · T tune · Z/X zoom · Esc menu'
    : w.arena.terrain
    ? 'R flip it upright, or back on course if stuck · T tune · Z/X zoom · Esc menu'
    : w.arena.parked
    ? 'R repair and reset · 1 fresh cars · T tune · Z/X zoom · Esc menu'
    : onTrial && w.mode === 'sandbox'
    ? `P swaps old and new physics${player.rig ? ' · L diff' : ''} · R repair or flip · 1 wake/park cars · T tune · Esc menu`
    : w.mode !== 'lcs'
    ? 'T tune · R repair · 1 wake/park cars · Z/X zoom · Esc menu'
    : player.wrecked ? 'You are out. Spectating. Esc for menu' : `${player.rig ? 'R flips it upright once it stops · ' : ''}${onTrial ? 'P old/new physics · ' : ''}Esc menu · M mute`;
  const views = 'V camera' + (renderer.chase ? ' · Mouse look, click to hold it' : ' · Q/E turn view') + ' · ';
  hud.draw(renderer.ctx, renderer.W, renderer.H, w, player, paused ? 0 : dt, time, views + hint, tune.visible ? 300 : 0, timer);
  const badge = $('engine'), on = !onTrial ? '' : !player.rig ? 'OLD PHYSICS' : TUNED.has(player.model.id) ? 'NEW PHYSICS' : `NEW PHYSICS: ${player.model.name.toUpperCase()} NOT TUNED`;
  if (badge.textContent !== on) { badge.textContent = on; badge.style.background = !player.rig ? '#b8621b' : TUNED.has(player.model.id) ? '#2f7d4a' : '#8a7a1c'; badge.classList.toggle('hidden', !on); }
  tune.telemetry(player);

  // a long course: once you are home there is no waiting for the last of them
  if (w.raceLaps && w.arena.course && player.finished && w.time - player.finishTime > 5) w.finished = true;

  if (w.finished && !paused) {
    if (!ended && w.event instanceof JumpTry) { const r = w.event.result!; hud.flash(r.why, 2.3, r.clear ? '#58d16a' : '#ff4a32'); if (r.dist) hud.push(`${r.dist.toFixed(0)} m, took off at ${Math.round(r.launch * 3.6)} km/h`, '#e8e2d0'); }
    ended += dt;
    if (ended > 2.5) { ended = 0; showResults(w); }
  }
  kb.endFrame();
}
function repair2(c: Car) {
  c.damage = Damage.forModel(c.damage.loadout, c.model);
  c.updateExtents();
  c.wreckedAt = -1;
}
if (renderer.works) requestAnimationFrame(frame);
else $('menu').innerHTML = '<div class="menu"><h1>MINISTRY OF MUD</h1><div class="sub">This browser can\'t draw 3D graphics (WebGL 2). Try an up to date Chrome, Edge or Firefox, with hardware acceleration switched on.</div></div>';

// expose for debugging and automated tests
(window as unknown as Record<string, unknown>).__derby = { get world() { return world; }, get player() { return player; }, start, renderer, models: PLAYER_MODELS };
