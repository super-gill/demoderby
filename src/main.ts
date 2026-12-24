import { Car } from './sim/car';
import { CarModel, PAINTS, PLAYER_MODELS, modelHandling, steersAllRound } from './sim/data';
import { Damage, DEFAULT_LOADOUT, Loadout, panelName } from './sim/damage';
import { SoftGround } from './sim/dirt';
import { EVERYTHING, GARAGE } from './sim/garage';
import { landOf } from './sim/land';
import { poseOf, rolling, setUpright } from './sim/pose';
import { LapTimer } from './game/laptimer';
import { ControlInput } from './sim/types';
import { SimEvent, World } from './sim/world';
import { Keyboard, PlayerController } from './game/controllers';
import { MouseLook } from './game/mouse';
import { Pad } from './game/pad';
import { PadNav } from './game/padnav';
import { AIDriver } from './game/ai/driver';
import { Audio } from './game/audio';
import { BangerNight, Host } from './game/banger';
import { CareerMode } from './game/career/mode';
import { Choice, Crowd, DRIVE, GAMES, Game, SETUPS, eventFor, fill, usualCrowd } from './game/events/arcade';
import { EventDef, GREEN, RED, Run, Series, WHITE, YELLOW } from './game/events/event';
import { fmtLap, lastStandingResults } from './game/events/results';
import { ALL_PLACES, PLACES, Place, YARD } from './game/events/places';
import { freshCars, startEvent } from './game/events/start';
import { store } from './game/store';
import { TunePanel } from './game/tune';
import { assistPanel, assistsOnly, padPanel } from './game/assists';
import { Renderer } from './render/renderer';
import { Hud } from './render/hud';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new Renderer(canvas, document.getElementById('gl') as HTMLCanvasElement);
const hud = new Hud((s) => pad.say(s));
const kb = new Keyboard();
const pad = new Pad();
const padNav = new PadNav(pad);
const audio = new Audio();
const tune = new TunePanel();
tune.extra = (el) => padPanel(el, pad, true);
const mouse = new MouseLook(canvas, () => career.here || (!paused && !tune.visible && renderer.chase));

const $ = (id: string) => document.getElementById(id)!;
/** what they are driving. It used to be kept as a place in the list of cars */
let model: CarModel = EVERYTHING.find((m) => m.id === store.get('demoderby.vehicle')) ?? PLAYER_MODELS[+(store.get('demoderby.model') ?? 1)] ?? PLAYER_MODELS[1];
let paint = store.get('demoderby.paint') ?? PAINTS[0];
const loadLoadout = (): Loadout => { try { return { ...DEFAULT_LOADOUT, ...JSON.parse(store.get('demoderby.loadout.v1') || '{}') }; } catch { return DEFAULT_LOADOUT; } };

const host: Host = { store, launch: (def, series) => launch(def, series), menu: () => toMenu(), another: () => startNight(), tuned: (m) => tune.saved(m) };
const career: CareerMode = new CareerMode({ ...host, tuned: (m) => assistsOnly(tune.saved(m)), tune, renderer, kb, pad, mouse, hide: () => { paused = true; run = null; mouse.release(); audio.hush(); hideScreens(); } });
/** the event being driven, if there is one */
let run: Run | null = null;
let paused = true;
/** when Esc was last pressed in the middle of something that counts, s: the second time means it */
let pullOut = 0;
/** the chase camera is on because the event asked for it, not the driver */
let lentChase = false;
/** section and lap times, on a course that has them */
let timer: LapTimer | null = null;

/** what else is picked in the menu. `game` is what they last asked for: somewhere it cannot be played they just drive, and it is back when they move on */
const kept = (() => { try { return JSON.parse(store.get('demoderby.arcade.v1') || '{}'); } catch { return {}; } })();
let at: Place = ALL_PLACES.find((p) => p.id === kept.at) ?? YARD, game: Game = GAMES.find((g) => g.id === kept.game) ?? DRIVE;
let towing = !!kept.towing, crowd: Crowd | null = (['cars', 'same', 'kind', 'any'] as const).find((c) => c === kept.crowd) ?? null;
const choice = (): Choice => ({ model, at, game: game.needs?.(at) ? DRIVE : game, crowd: crowd ?? usualCrowd(model), towing });

const el = (tag: string, cls = '', html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
/** one line of a list, saying more about itself once it is picked */
function line(id: string, title: string, note: string, more: string, on: boolean, pick: (() => void) | null) {
  const b = el('button', 'pick' + (on ? ' sel' : ''), `<b>${title}</b><i>${note}</i>${on ? `<small>${more}</small>` : ''}`) as HTMLButtonElement;
  b.id = id;
  b.disabled = !pick;
  b.setAttribute('aria-pressed', String(on));
  if (pick) b.onclick = () => { pick(); choose(); $(id).focus(); };
  return b;
}
/** something in the menu has been picked */
function choose() {
  store.set('demoderby.vehicle', model.id);
  store.set('demoderby.arcade.v1', JSON.stringify({ at: at.id, game: game.id, crowd, towing }));
  buildMenu();
}

/** The arcade: the games on top, and under them a vehicle, a map and what to do there, in any combination. All of it is read from the lists of each */
function buildMenu() {
  $('career').textContent = career.label();
  $('wipe').classList.toggle('hidden', !career.any); $('wipe').textContent = 'RESET CAREER'; delete $('wipe').dataset.sure;
  const now = choice(), title = (s: string) => el('h4', '', s);
  $('games').replaceChildren(...[{ id: 'night', title: 'BANGER NIGHT', who: model, go: startNight }, ...SETUPS.map((s) => ({ ...s, who: fill(s, model).model, go: () => { ({ model, at, game, towing } = fill(s, model)); crowd = null; choose(); go(); } }))].map((g) => {
    const b = el('button', 'game', `${g.title}<small>in ${g.who.name}</small>`);
    b.id = 'play-' + g.id;
    b.onclick = g.go;
    return b;
  }));
  $('cars').replaceChildren(...GARAGE.flatMap((g) => [title(g.title), ...g.models.map((m) => {
    const h = modelHandling(m);
    return line('car-' + m.id, m.name.toUpperCase(), m.cls, `${m.blurb}<br>${h.mass} kg · ${h.enginePower} kW${m.monster?.tracks ? '' : ' · ' + h.drive}`, m === model, () => { model = m; });
  })]));
  $('maps').replaceChildren(...PLACES.flatMap((g) => [title(g.title), ...g.places.map((p) => line('map-' + p.id, p.title, '', p.blurb, p === at, () => { at = p; }))]));
  $('modes').replaceChildren(...GAMES.filter((g) => !g.home || g.home === at).map((g) => { const no = g.needs?.(at); return line('mode-' + g.id, g.title, no ?? '', g.blurb, g === now.game, no ? null : () => { game = g; }); }));
  const alone = now.game.alone || (now.game === DRIVE && !!at.chase);
  const option = (id: string, text: string, on: boolean, ok: boolean, pick: () => void) => { const b = el('button', 'opt' + (on ? ' sel' : ''), text) as HTMLButtonElement; b.id = id; b.disabled = !ok; b.setAttribute('aria-pressed', String(on)); b.onclick = () => { pick(); choose(); $(id).focus(); }; return b; };
  $('crowd').replaceChildren(...([['cars', 'BANGERS'], ['same', 'SAME AS MINE'], ['kind', 'SAME SORT'], ['any', 'ANYTHING']] as [Crowd, string][]).map(([c, text]) => option('crowd-' + c, text, !alone && now.crowd === c, !alone, () => { crowd = c; })));
  $('towing').replaceChildren(option('tow', towing ? 'CARAVANS ON' : 'NO CARAVANS', towing && !!now.game.tows, !!now.game.tows, () => { towing = !towing; }));
  $('paints').replaceChildren(...PAINTS.map((p) => { const b = el('button', 'swatch' + (p === paint ? ' sel' : '')); b.style.background = p; b.setAttribute('aria-label', 'Paint ' + p); b.onclick = () => { paint = p; store.set('demoderby.paint', p); buildMenu(); }; return b; }));
  $('picked').textContent = [model.name, at.title, now.game.title].join(' · ').toUpperCase() + (towing && now.game.tows ? ' · CARAVANS' : '');
}
const go = () => { const def = eventFor(choice()); def.fresh?.(); launch(def); };
$('go').onclick = go;
// whatever was clicked last, Enter goes
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('menu').classList.contains('hidden') && !(document.activeElement?.closest('#games'))) { e.preventDefault(); go(); } });

const SCREENS = ['menu', 'results', 'pits', 'prep', 'garage', 'desk', 'pause'];
const hideScreens = () => SCREENS.forEach((s) => $(s).classList.add('hidden'));

/** into an event, on its own or as part of a series */
function launch(def: EventDef, series: Series | null = null) {
  audio.init();
  const r = run = startEvent(def, { model, paint, loadout: loadLoadout(), tuned: series?.career ? (m) => assistsOnly(tune.saved(m)) : host.tuned, driver: (c) => new PlayerController(c.id, kb, pad) },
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
  if (tune.invincible && !series?.career) w.invincible.add(me.id);
  hideScreens();
  pullOut = 0;
  paused = false;
  if (w.countdown > 0) hud.flash('READY', 1.2);
  def.intro?.(r);
  if (model.tip && !series) hud.push(model.tip, GREEN);
  series?.intro(r);
}

/** the help the driver gets, in the middle of something that counts. Everything waits while it is open */
let helping = false;
function showHelp(on: boolean) {
  helping = paused = on;
  $('helpBox').classList.toggle('hidden', !on);
  if (!on || !run) return;
  mouse.release();
  const { me } = run;
  assistPanel($('helpBody'), tune, me.model, (k, v) => { me.handling[k] = v; });
  padPanel($('helpBody'), pad);
}
$('helpDone').onclick = () => showHelp(false);

/** walking out of something that counts is coming last in it, unless it is already over for them */
function pullOutNow({ w, me }: Run) { me.left = !me.wrecked && !me.finished; w.finished = true; ended = 2.5; }

/** A stop in the middle, for the controller: it has not the buttons for everything there is a key for, so the rest is on here */
let resting = false;
function pause(on: boolean) {
  resting = paused = on;
  $('pause').classList.toggle('hidden', !on);
  if (!on || !run) return;
  mouse.release();
  audio.hush();
  $('pauseNote').textContent = '';
  const r = run, counts = !!r.series?.career, item = (id: string, text: string, cls: string, go: (b: HTMLElement) => void) => { const b = el('button', cls, text); b.id = id; b.onclick = () => go(b); return b; };
  const sound = () => (audio.muted ? 'SOUND: OFF' : 'SOUND: ON');
  $('pauseList').replaceChildren(
    item('goOn', 'CARRY ON', '', () => pause(false)),
    ...(r.series ? [] : [item('pauseAgain', 'START AGAIN', 'alt', () => { r.def.fresh?.(); launch(r.def); })]),
    item('pauseHelp', counts ? 'DRIVING HELP' : 'TUNING', 'alt', () => { pause(false); if (counts) showHelp(true); else if (!tune.visible) tune.toggle(); }),
    item('pauseSound', sound(), 'alt', (b) => { audio.toggleMute(); b.textContent = sound(); }),
    item('pauseOut', counts ? 'PULL OUT' : 'MENU', 'alt', (b) => {
      if (!counts) return toMenu();
      if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'SURE? IT COUNTS AS LAST'; return; }
      pause(false); pullOutNow(r);
    }),
  );
  $('pauseKeys').innerHTML = padKeys(!counts);
}
/** what the buttons do, for the menu and the pause */
function padKeys(free = true) {
  const k = (...b: string[]) => b.map((x) => `<kbd>${x}</kbd>`).join(' '), L = pad.label.bind(pad);
  return [[k(L('r2')), 'accelerate'], [k(L('l2')), 'brake, then reverse'], [k('Left stick'), 'steer'], [k(L('cross'), L('r1')), 'handbrake'], [k('Right stick'), `look around, ${k(L('r3'))} straightens it`], [k(L('triangle')), 'reset, or back on its wheels'],
    [k(L('square')), 'camera'], [k(L('circle')), 'four-wheel steering on and off'], [k('D-pad up', 'down'), 'zoom'], ...(free ? [[k('D-pad right'), 'wake or park the others, or fresh scrap'], [k('D-pad left'), 'diff']] : []), [k(L('create')), free ? 'handling tuning panel' : 'driving help'], [k(L('options')), 'pause']].map(([a, b]) => `<div>${a} ${b}</div>`).join('');
}
/** the keys everything is called by, for the buttons that do the same */
const PAD_KEYS = { triangle: 'KeyR', square: 'KeyV', circle: 'KeyC', up: 'KeyZ', down: 'KeyX', right: 'Digit1', left: 'KeyL', create: 'KeyT' } as const;
function padToKeys(r: Run) {
  const open = tune.visible;
  for (const [b, key] of Object.entries(PAD_KEYS) as [keyof typeof PAD_KEYS, string][]) {
    // (the panel has the D-pad while it is open, and circle shuts it)
    if (!pad.hit(b) || (open && ['up', 'down', 'left', 'right'].includes(b))) continue;
    kb.pressed.add(open && b === 'circle' ? 'KeyT' : key);
  }
  if (pad.hit('r3')) renderer.resetView();
  if (pad.hit('options')) { if (r.series?.career && (r.me.wrecked || r.me.finished)) kb.pressed.add('Escape'); else pause(true); }
}
/** the controller has taken over from the keys, or gone back: everything that names a button says the other one */
pad.onSwap = () => { $('padKeys').innerHTML = padKeys(); $('padHow').innerHTML = `<kbd>${pad.label('l1')}</kbd> <kbd>${pad.label('r1')}</kbd> next list · <kbd>${pad.label('cross')}</kbd> pick · <kbd>${pad.label('options')}</kbd> go`; career.swapped(); };
pad.onLost = () => { if (run && !paused) { pause(true); $('pauseNote').textContent = 'The controller has gone. Plug it back in, or carry on with the keyboard.'; } };

function toMenu() {
  if (helping) showHelp(false);
  resting = false;
  career.leave();
  audio.hush();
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
  if (res === 'again') return launch(r.def, r.series);
  $('resTitle').textContent = res.title;
  $('resTable').innerHTML = res.table;
  $('again').textContent = res.again ?? 'RUN IT BACK';
  $('toMenu').textContent = res.menu ?? 'MENU';
  $('results').classList.remove('hidden');
}

const startNight = () => BangerNight.fresh(host, model, paint).prep();
$('career').onclick = () => career.open();
// asked twice, since there is no getting it back
$('wipe').onclick = () => { if ($('wipe').dataset.sure) { career.wipe(); buildMenu(); } else { $('wipe').dataset.sure = '1'; $('wipe').textContent = 'SURE? IT ALL GOES'; } };
$('wipe').onblur = () => buildMenu();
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

/** V: down from above, behind it, and out from the driver's seat where there is one to look from */
function nextCamera(c: Car) {
  const seat = Renderer.hasSeat(c.model);
  lentChase = false;
  if (renderer.chase && seat && !renderer.seated) renderer.seated = true;
  else { renderer.chase = !renderer.chase; renderer.seated = false; }
  renderer.resetView();
  hud.push(!renderer.chase ? 'FIXED CAMERA' : renderer.seated ? "DRIVER'S SEAT: move the mouse to look around, wheel to zoom" : 'CHASE CAMERA: move the mouse to look around, wheel to zoom', GREEN);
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
    hud.push(wake ? 'They are coming for you' : 'The others are parked', wake ? '#ff6a4a' : WHITE);
  }
}

/** says what happened, unless the event has its own way of putting it */
function announce(e: SimEvent, r: Run) {
  const { def, w, me } = r;
  if (def.news?.(e, r)) return;
  if (e.t === 'wreck') {
    const c = w.car(e.car)!, by = w.car(e.by), color = c.isPlayer ? RED : YELLOW, name = c.name.toUpperCase();
    if (e.why === 'over') hud.push(`${name} OUT: LEFT ON ITS ROOF`, color);
    else if (e.why === 'stuck') hud.push(`${name} OUT: CANNOT GO ON`, color);
    else if (e.why === 'nohit') hud.push(`${name} OUT: NO CONTACT`, color);
    else if (e.why === 'caravan') hud.push(`${name} OUT: NO CARAVAN`, color);
    else hud.push(`${name} ${by ? 'WRECKED BY ' + by.name.toUpperCase() : c.damage.engine <= 0 ? 'OUT: ENGINE BLEW' : 'OUT: FRAME GAVE WAY'}`, color);
    if (c.isPlayer) hud.flash(e.why === 'nohit' ? 'OUT: NO CONTACT' : e.why === 'over' ? 'OUT: STUCK ON ITS ROOF' : e.why === 'caravan' ? 'OUT: CARAVAN LOST' : 'WRECKED', 2, RED);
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
let oddPad = '';
let squeezedOut = false;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  pad.poll();
  padNav.frame(dt);
  if (pad.inUse) audio.wake();
  if (pad.strange !== oddPad) { oddPad = pad.strange; $('padOdd').classList.toggle('hidden', !oddPad); }
  if (career.here) { time += dt; if (kb.hit('KeyM')) audio.toggleMute(); career.frame(dt, time); kb.endFrame(); return; }
  if (!run) return;
  const r = run, { def, w, me } = r;

  const counts = !!r.series?.career;
  if (!paused) padToKeys(r);
  if (resting && kb.hit('Escape')) pause(false);
  if (helping && (kb.hit('Escape') || kb.hit('KeyT') || kb.hit('Enter'))) { showHelp(false); kb.endFrame(); }
  if (kb.hit('Escape')) {
    if (!counts || paused) { toMenu(); kb.endFrame(); return; }
    // out of it already, or home: nothing left to wait for. Otherwise walking away is coming last
    if (me.wrecked || me.finished || (pullOut && time - pullOut < 4)) pullOutNow(r);
    else { pullOut = time; hud.flash('ESC AGAIN TO PULL OUT', 2, RED); hud.push('Pulling out counts as last', WHITE); }
  }
  if (kb.hit('KeyT')) { if (!counts) tune.toggle(); else if (!paused) showHelp(true); }
  if (kb.hit('KeyM')) audio.toggleMute();
  if (kb.hit('KeyZ')) renderer.zoomView(1 / 1.2);
  if (kb.hit('KeyX')) renderer.zoomView(1.2);
  if (kb.hit('KeyV')) nextCamera(me);
  const m = mouse.take(), look = pad.right;
  renderer.steerView(((kb.has('KeyE') ? 1 : 0) - (kb.has('KeyQ') ? 1 : 0)) * dt * 1.5 + m.x * 0.0045 + (paused ? 0 : look.x * dt * 2.6), m.y * 0.0035 + (paused ? 0 : look.y * dt * 1.3));
  if (m.wheel) renderer.zoomView(Math.pow(1.12, m.wheel));
  if (paused || tune.visible || !renderer.chase) mouse.release();
  if (kb.hit('KeyR')) pressR(r);
  if (kb.hit('KeyL') && !counts) nextDiff(me);
  if (kb.hit('KeyC')) toggleRearSteer(me);
  for (const c of r.controllers) if (c instanceof PlayerController) c.frontOnly = frontOnly;
  if (kb.hit('Digit1')) pressOne(r);
  if (tune.invincible && !counts) w.invincible.add(me.id); else w.invincible.delete(me.id);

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
        if (a !== b) hud.flash(b > 0 ? String(b) : w.held.has(me.id) ? 'WAIT' : 'GO!', 0.9, b > 0 || w.held.has(me.id) ? '#ffd23a' : '#58d16a');
      } else if (w.held.has(me.id)) {
        // let go later than the others: the same count again, just for them
        const left = w.held.get(me.id)! - w.time, a = Math.ceil(left + STEP), b = Math.ceil(left);
        if (a !== b && b < 4) hud.flash(b > 0 ? String(b) : 'GO!', 0.9, b > 0 ? '#ffd23a' : '#58d16a');
      }
      acc -= STEP;
    }
    time += dt;
  }

  const events = w.events;
  w.events = [];
  renderer.handleEvents(w, events, me.id);
  audio.events(events, w.car(renderer.followId) ?? me);
  pad.feel(events, me);
  r.series?.watch?.(r, events);
  for (const e of events) announce(e, r);
  // spectate when wrecked
  if (def.spectate && me.wrecked) {
    const f = w.car(renderer.followId);
    if (!f || f.wrecked) { const next = w.alive[0]; if (next) renderer.followId = next.id; }
  }
  renderer.render(w, paused ? 0 : dt, time);
  const squeezed = renderer.noRoom(me);
  if (squeezed && !squeezedOut) hud.push('NO ROOM LEFT IN THE CAB: chase camera', YELLOW);
  squeezedOut = squeezed;
  if (!resting) audio.update(w.car(renderer.followId), renderer.excitement);
  const hint = typeof def.hint === 'string' ? def.hint : def.hint(me);
  const views = 'V camera' + (renderer.chase ? ' · Mouse look, click to hold it' : ' · Q/E turn view') + ' · ';
  hud.draw(renderer.ctx, renderer.W, renderer.H, w, me, paused ? 0 : dt, time, pad.say(views + (steersAllRound(me.model) ? 'C four-wheel steering · ' : '') + (counts ? hint.replace(' · T tune', '').replace('Esc', 'T driving help · Esc').replace('Esc menu', me.wrecked || me.finished ? 'Esc skip to the results' : 'Esc pull out').replace('Esc for menu', 'Esc skip to the results') : hint)), tune.visible ? 300 : 0, timer);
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
(window as unknown as Record<string, unknown>).__derby = { get world() { return run?.w; }, get player() { return run?.me; }, launch, renderer, pad, models: EVERYTHING, places: ALL_PLACES, career };
