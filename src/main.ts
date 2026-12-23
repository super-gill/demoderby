import { Car } from './sim/car';
import { CarModel, PAINTS, PLAYER_MODELS, modelHandling, steersAllRound } from './sim/data';
import { EVERYTHING, GARAGE, kindOf } from './sim/garage';
import { Damage, DEFAULT_LOADOUT, Loadout, panelName } from './sim/damage';
import { SoftGround } from './sim/dirt';
import { landOf } from './sim/land';
import { poseOf, rolling, setUpright } from './sim/pose';
import { LapTimer } from './game/laptimer';
import { ControlInput } from './sim/types';
import { SimEvent, World } from './sim/world';
import { Keyboard, PlayerController } from './game/controllers';
import { MouseLook } from './game/mouse';
import { AIDriver } from './game/ai/driver';
import { Audio } from './game/audio';
import { BangerNight, Host } from './game/banger';
import { MENU, suits } from './game/events';
import { EventDef, GREEN, RED, Run, Series, WHITE, YELLOW } from './game/events/event';
import { fmtLap, lastStandingResults } from './game/events/results';
import { freshCars, startEvent } from './game/events/start';
import { TunePanel } from './game/tune';
import { Renderer } from './render/renderer';
import { Hud } from './render/hud';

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
/** what they are driving. It used to be kept as a place in the list of cars */
let model: CarModel = EVERYTHING.find((m) => m.id === store.get('demoderby.vehicle')) ?? PLAYER_MODELS[+(store.get('demoderby.model') ?? 1)] ?? PLAYER_MODELS[1];
let paint = store.get('demoderby.paint') ?? PAINTS[0];
const loadLoadout = (): Loadout => { try { return { ...DEFAULT_LOADOUT, ...JSON.parse(store.get('demoderby.loadout.v1') || '{}') }; } catch { return DEFAULT_LOADOUT; } };

/** the event being driven, if there is one */
let run: Run | null = null;
let paused = true;
/** the chase camera is on because the event asked for it, not the driver */
let lentChase = false;
/** section and lap times, on a course that has them */
let timer: LapTimer | null = null;

/** pick a kind of vehicle, then which, and the events that suit it are underneath */
function buildMenu() {
  const pick = (m: CarModel) => { model = m; store.set('demoderby.vehicle', m.id); buildMenu(); };
  $('kinds').replaceChildren(...GARAGE.map((g) => {
    const b = document.createElement('button');
    b.id = 'kind-' + g.kind;
    b.className = 'tab' + (g.kind === kindOf(model) ? ' sel' : '');
    b.textContent = g.title;
    b.onclick = () => { if (g.kind !== kindOf(model)) pick(g.models.find((m) => m.id === store.get('demoderby.last.' + g.kind)) ?? g.models[0]); };
    return b;
  }));
  store.set('demoderby.last.' + kindOf(model), model.id);
  const cars = $('cars');
  cars.innerHTML = '';
  GARAGE.find((g) => g.kind === kindOf(model))!.models.forEach((m) => {
    const h = modelHandling(m);
    const d = document.createElement('div');
    d.className = 'card' + (m === model ? ' sel' : '');
    d.innerHTML = `<small style="margin:0 0 2px;letter-spacing:1px">${m.cls.toUpperCase()}</small><b>${m.name.toUpperCase()}</b><small>${m.blurb}</small><small>${h.mass} kg · ${h.enginePower} kW · ${h.drive}</small>`;
    d.id = 'pick-' + m.id;
    d.onclick = () => pick(m);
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
  buildEvents();
}

/** one button for each event that suits what they picked, under its heading */
function buildEvents() {
  const night = $('playNight') as HTMLButtonElement, car = kindOf(model) === 'car';
  night.disabled = !car;
  night.textContent = car ? 'BANGER NIGHT: HEAT · FIGURE 8 · CARAVANS · FINAL' : 'BANGER NIGHT: CARS ONLY';
  $('events').replaceChildren(...MENU.map((g) => ({ ...g, events: g.events.filter((e) => suits(e, model)) })).filter((g) => g.events.length).map(({ title, events }) => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = `<div class="heading">${title}</div>`;
    for (const def of events) {
      const b = document.createElement('button');
      b.id = 'play-' + def.id;
      b.className = def.tone ?? '';
      b.textContent = def.label;
      b.onclick = () => { def.fresh?.(); launch(def); };
      row.appendChild(b);
    }
    return row;
  }));
}

const SCREENS = ['menu', 'results', 'pits', 'prep'];
const hideScreens = () => SCREENS.forEach((s) => $(s).classList.add('hidden'));

/** into an event, on its own or as part of a series */
function launch(def: EventDef, series: Series | null = null) {
  audio.init();
  const r = run = startEvent(def, { model, paint, loadout: loadLoadout(), tuned: (m) => tune.saved(m), driver: (c) => new PlayerController(c.id, kb) },
    { seed: (Math.random() * 1e9) | 0, show: tune.show, dirt: tune.dirt, store, say: hud, series });
  const { w, me } = r, { arena } = w;
  timer = arena.sections ? new LapTimer(w, me, store) : null;
  renderer.setArena(arena);
  renderer.followId = me.id;
  renderer.cam = { ...me.pos, z: me.z };
  if (def.chase && !renderer.chase) renderer.chase = lentChase = true;
  else if (!def.chase && lentChase) renderer.chase = lentChase = false;
  tune.inDirt = arena.terrain instanceof SoftGround;
  tune.inShow = !!w.show || !!w.event;
  tune.attach(me, w.racers.filter((c) => c !== me));
  if (tune.invincible) w.invincible.add(me.id);
  hideScreens();
  paused = false;
  if (w.countdown > 0) hud.flash('READY', 1.2);
  def.intro?.(r);
  if (model.tip && !series) hud.push(model.tip, GREEN);
  series?.intro(r);
}

function toMenu() {
  mouse.release();
  paused = true;
  run = null;
  hideScreens();
  $('menu').classList.remove('hidden');
  tune.el.classList.add('hidden');
  buildMenu();
}

function showResults(r: Run) {
  paused = true;
  const res = r.series ? r.series.results(r) : (r.def.results ?? lastStandingResults)(r);
  if (res === 'again') return launch(r.def);
  $('resTitle').textContent = res.title;
  $('resTable').innerHTML = res.table;
  $('again').textContent = res.again ?? 'RUN IT BACK';
  $('toMenu').textContent = res.menu ?? 'MENU';
  $('results').classList.remove('hidden');
}

const host: Host = { store, launch, menu: toMenu, another: () => startNight(), tuned: (m) => tune.saved(m) };
const startNight = () => new BangerNight(host, model, paint).prep();
$('playNight').onclick = startNight;
$('again').onclick = () => { if (run!.series) run!.series.next(); else launch(run!.def); };
$('toMenu').onclick = toMenu;
buildMenu();

/** as new, where it stands */
function repair(c: Car) {
  c.damage = Damage.forModel(c.damage.loadout, c.model);
  c.applyHandling();
  c.updateExtents();
  c.wreckedAt = -1;
}
/** and whatever it came with on the back, hitched up again */
function repairAll(w: World, c: Car) {
  repair(c);
  for (const t of w.cars) if (t.owner === c && t !== c) { repair(t); if (!t.towedBy) w.hook(c, t).follow(landOf(w.arena)); }
}

const DIFFS: [string, number | null][] = [['OPEN: each wheel turns as it likes', 0], ['WELDED: both wheels always turn together', 1], ['AS STANDARD', null]];
let diff = 2;
function nextDiff(c: Car) {
  if (c.model.monster?.tracks) { hud.push('TRACKS: no diff to change, both always turn together until you steer', '#58d16a'); return; }
  diff = (diff + 1) % DIFFS.length;
  const end = c.handling.drive === 'FWD' ? 'diffFront' : 'diffRear';
  c.handling[end] = DIFFS[diff][1] ?? modelHandling(c.model)[end];
  hud.push(`${end === 'diffFront' ? 'FRONT' : 'BACK'} DIFF ${DIFFS[diff][0]}`, '#58d16a');
}

/** C: on something that steers with all four wheels, only the front ones, and back again. It stays that way from one go to the next */
let frontOnly = false;
function toggleRearSteer(c: Car) {
  if (!steersAllRound(c.model)) { hud.push('Only the front wheels steer on this one', WHITE); return; }
  frontOnly = !frontOnly;
  hud.push(frontOnly ? 'FOUR-WHEEL STEERING OFF: front wheels only' : 'FOUR-WHEEL STEERING ON', GREEN);
}

/** R: back on its wheels if it is over, otherwise whatever the event has it do */
function pressR({ def, w, me }: Run) {
  const free = def.reset === 'repair', lying = rolling(me);
  if (me.truck && lying && !me.wrecked && (free || poseOf(me).settled)) {
    setUpright(me, w.arena, w.cars);
    w.show?.helped();
    hud.push(me.model.monster!.tracks ? 'Back on its tracks' : 'Back on its wheels', GREEN);
  } else if (!me.truck && me.rig.over && !me.wrecked && def.reset !== 'track' && (free || me.rig.settled)) {
    // over in a derby, it has to stop rolling first; in a race R puts it back on the track, below
    me.rig.right(landOf(w.arena));
    hud.push('Back on its wheels', GREEN);
  } else if (def.reset === 'start') {
    if (w.finished || me.wrecked || lying || me.speed >= 3) return;
    // stuck on something: back to the gate, damage and clock carry on
    w.putBack(me);
    w.show?.helped();
    hud.push('Back to the start', WHITE);
  } else if (def.reset === 'track' && !me.wrecked) {
    w.putBack(me);
    hud.push('Back on track', GREEN);
  } else if (free && (!me.wrecked || def.wreckedHint)) {
    repairAll(w, me);
    w.putBack(me);
    hud.push('Car repaired', GREEN);
  }
}

/** 1: more to drive over, or wake and park the rivals */
function pressOne(r: Run) {
  if (r.def.one === 'fresh') {
    freshCars(r, (Math.random() * 1e9) | 0);
    hud.push('Fresh cars', GREEN);
  } else if (r.def.one === 'wake') {
    const ais = r.controllers.filter((c): c is AIDriver => c instanceof AIDriver);
    const wake = ais.some((a) => a.passive);
    ais.forEach((a) => (a.passive = !wake));
    for (const c of r.w.cars) if (c !== r.me && c.owner === c && (c.wrecked || r.def.tow)) repairAll(r.w, c);
    hud.push(wake ? 'They are coming for you' : 'Yard cars parked', wake ? '#ff6a4a' : WHITE);
  }
}

/** says what happened, unless the event has its own way of putting it */
function announce(e: SimEvent, r: Run) {
  const { def, w, me } = r;
  if (def.news?.(e, r)) return;
  if (e.t === 'wreck') {
    const c = w.car(e.car)!, by = w.car(e.by), color = c.isPlayer ? RED : YELLOW, name = c.name.toUpperCase();
    if (e.why === 'over') hud.push(`${name} OUT: LEFT ON ITS ROOF`, color);
    else if (e.why === 'nohit') hud.push(`${name} OUT: NO CONTACT`, color);
    else hud.push(`${name} ${by ? 'WRECKED BY ' + by.name.toUpperCase() : c.damage.engine <= 0 ? 'OUT: ENGINE BLEW' : 'OUT: FRAME GAVE WAY'}`, color);
    if (c.isPlayer) hud.flash(e.why === 'nohit' ? 'OUT: NO CONTACT' : e.why === 'over' ? 'OUT: STUCK ON ITS ROOF' : 'WRECKED', 2, RED);
    if (c.isPlayer && def.wreckedHint) hud.push(def.wreckedHint, WHITE);
  } else if (e.t === 'finish') {
    const c = w.car(e.car)!;
    if (c.isPlayer) { hud.flash(e.pos === 1 ? 'YOU WIN!' : `P${e.pos}`, 2.5, e.pos === 1 ? GREEN : YELLOW); hud.push(`FINISHED P${e.pos}  ${fmtLap(e.time)}`, GREEN); }
    else if (e.pos === 1) hud.push(`CHEQUERED FLAG: ${c.name.toUpperCase()} WINS`, '#ffffff');
  } else if (!('car' in e)) return;
  else if (e.car !== me.id) {
    if (w.car(e.car)?.owner !== me) return;
    if (e.t === 'panel') hud.push(`THE CARAVAN LOST ITS ${panelName(e.panel, w.car(e.car)!.model)}`, '#ffb24a');
    else if (e.t === 'spill' && e.what !== 'cushions') hud.push(`THERE GO${e.what === 'curtains' ? '' : 'ES'} THE ${e.what.toUpperCase()}`, WHITE);
    else if (e.t === 'wheeloff') hud.push('THE CARAVAN LOST A WHEEL', '#ff6a4a');
    else if (e.t === 'over') hud.push('THE CARAVAN IS OVER', '#ff6a4a');
  } else if (e.t === 'unhitched') hud.flash('CARAVAN LOST', 1.6, RED);
  else if (e.t === 'points') hud.push(`${e.reason} +${e.pts}`);
  else if (e.t === 'over') hud.push('OVER SHE GOES', '#ff6a4a');
  else if (e.t === 'righted') hud.push('BACK ON ITS WHEELS', GREEN);
  else if (e.t === 'wheeloff') hud.push('LOST A WHEEL', '#ff6a4a');
  else if (e.t === 'panel') hud.push(`LOST THE ${panelName(e.panel, me.model)}`, '#ffb24a');
  else if (e.t === 'fire') hud.push('FUEL FIRE!', '#ff8a1a');
  else if (e.t === 'lap') {
    const of = w.raceLaps ? ` ${Math.min(me.laps, w.raceLaps)}/${w.raceLaps}` : '';
    hud.push(`LAP${of}  ${fmtLap(e.time)}${e.best ? '  BEST' : ''}`, e.best ? GREEN : YELLOW);
    if (w.raceLaps && me.laps === w.raceLaps - 1) hud.flash('FINAL LAP', 1.6, '#ffffff');
  }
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
  if (!run) return;
  const r = run, { def, w, me } = r;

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
  if (kb.hit('KeyR')) pressR(r);
  if (kb.hit('KeyL')) nextDiff(me);
  if (kb.hit('KeyC')) toggleRearSteer(me);
  for (const c of r.controllers) if (c instanceof PlayerController) c.frontOnly = frontOnly;
  if (kb.hit('Digit1')) pressOne(r);
  if (tune.invincible) w.invincible.add(me.id); else w.invincible.delete(me.id);

  if (!paused) {
    acc += dt;
    while (acc >= STEP) {
      const inputs = new Map<number, ControlInput>();
      for (const c of r.controllers) inputs.set(c.carId, c.update(w, STEP));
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
  renderer.handleEvents(w, events, me.id);
  audio.events(events, w.car(renderer.followId) ?? me);
  for (const e of events) announce(e, r);
  // spectate when wrecked
  if (def.spectate && me.wrecked) {
    const f = w.car(renderer.followId);
    if (!f || f.wrecked) { const next = w.alive[0]; if (next) renderer.followId = next.id; }
  }
  renderer.render(w, paused ? 0 : dt, time);
  audio.update(w.car(renderer.followId), renderer.excitement);
  const hint = typeof def.hint === 'string' ? def.hint : def.hint(me);
  const views = 'V camera' + (renderer.chase ? ' · Mouse look, click to hold it' : ' · Q/E turn view') + ' · ';
  hud.draw(renderer.ctx, renderer.W, renderer.H, w, me, paused ? 0 : dt, time, views + (steersAllRound(me.model) ? 'C four-wheel steering · ' : '') + hint, tune.visible ? 300 : 0, timer);
  tune.telemetry(me);

  def.tick?.(r);
  if (w.finished && !paused) {
    if (!ended) def.ended?.(r);
    ended += dt;
    if (ended > 2.5) { ended = 0; showResults(r); }
  }
  kb.endFrame();
}
if (renderer.works) requestAnimationFrame(frame);
else $('menu').innerHTML = '<div class="menu"><h1>MINISTRY OF MUD</h1><div class="sub">This browser can\'t draw 3D graphics (WebGL 2). Try an up to date Chrome, Edge or Firefox, with hardware acceleration switched on.</div></div>';

// expose for debugging and automated tests
(window as unknown as Record<string, unknown>).__derby = { get world() { return run?.w; }, get player() { return run?.me; }, launch, events: MENU.flatMap((g) => g.events), renderer, models: EVERYTHING, drive: (id: string) => { model = EVERYTHING.find((m) => m.id === id)!; } };
