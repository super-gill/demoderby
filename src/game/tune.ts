import { Car } from '../sim/car';
import { CarModel, HANDLING_PRESETS, modelHandling } from '../sim/data';
import { Loadout } from '../sim/damage';
import { DIRT, DirtFeel } from '../sim/dirt';
import { DriveType, Handling } from '../sim/types';

type Range = [keyof Handling, string, number, number, number, string];

const GROUPS: [string, Range[]][] = [
  ['Weight', [
    ['mass', 'Mass (kg)', 700, 2600, 10, 'Heavier hits harder, turns lazier'],
    ['inertiaScale', 'Rotational inertia', 0.5, 2, 0.05, 'Lower spins up faster'],
    ['cgFront', 'Weight on front', 0.35, 0.7, 0.01, 'Higher = nose heavy, more understeer'],
    ['cgHeight', 'CG height (m)', 0.2, 1.2, 0.05, 'Weight transfer under brake/throttle'],
    ['wheelbase', 'Wheelbase (m)', 2.0, 3.6, 0.05, 'Shorter = twitchier'],
  ]],
  ['Engine & brakes', [
    ['enginePower', 'Power (kW)', 50, 350, 5, ''],
    ['maxDriveForce', 'Traction force (N)', 3000, 20000, 250, 'Caps launch shove'],
    ['drag', 'Aero drag', 0.5, 6, 0.05, 'Sets top speed'],
    ['rolling', 'Rolling resist (N)', 0, 800, 10, 'Coast-down'],
    ['brakeForce', 'Brakes (N)', 4000, 25000, 250, ''],
    ['reverseForce', 'Reverse (N)', 2000, 12000, 250, 'Reverse ramming power'],
  ]],
  ['Tyres', [
    ['gripFront', 'Front grip', 0.4, 1.8, 0.01, ''],
    ['gripRear', 'Rear grip', 0.4, 1.8, 0.01, 'Lower than front = oversteer'],
    ['peakSlip', 'Peak slip angle', 0.05, 0.4, 0.01, 'Higher = progressive, lower = snappy'],
    ['slideGrip', 'Sliding grip', 0.3, 1.0, 0.01, 'Grip left once sliding; low = drifty'],
    ['handbrakeGrip', 'Handbrake grip', 0.05, 1.0, 0.01, 'Rear grip with handbrake'],
    ['loadSensitivity', 'Load sensitivity', 0, 0.6, 0.01, 'Grip lost on an overloaded tyre; more = weight transfer matters more'],
    ['relaxLength', 'Tyre lag (m)', 0.1, 3, 0.05, 'Distance before a tyre builds full grip. Higher = floaty and loose, lower = darty and on rails'],
  ]],
  ['Suspension', [
    ['rollGain', 'Body roll (deg/g)', 0, 12, 0.1, 'How far the body leans in corners'],
    ['rollFreq', 'Roll stiffness (Hz)', 0.6, 3.5, 0.05, 'Higher = weight shifts quicker'],
    ['rollDamping', 'Roll damping', 0.1, 1.2, 0.01, 'Low = wobbly, rocks after a flick'],
    ['rollBalance', 'Roll balance (front)', 0.25, 0.8, 0.01, 'More front = understeer, more rear = oversteer'],
    ['pitchGain', 'Dive/squat (deg/g)', 0, 8, 0.1, 'Nose dive under brakes, squat on throttle'],
    ['pitchFreq', 'Pitch stiffness (Hz)', 0.6, 3.5, 0.05, ''],
    ['pitchDamping', 'Pitch damping', 0.1, 1.2, 0.01, ''],
  ]],
  ['Steering', [
    ['steerMax', 'Steering lock', 0.2, 1.0, 0.01, 'rad'],
    ['steerSpeed', 'Steer speed', 0.8, 8, 0.1, 'rad/s'],
    ['steerHighSpeed', 'Lock at speed', 0.15, 1, 0.01, 'Fraction of lock left at 108 km/h'],
    ['counterSteer', 'Countersteer assist', 0, 1, 0.01, 'Catches slides for you'],
  ]],
  ['Diffs', [
    ['diffFront', 'Front diff', 0, 1, 0.05, '0 open: each wheel turns as it likes. 1 locked: both turn together, better drive but it pushes wide'],
    ['diffRear', 'Rear diff', 0, 1, 0.05, '0 open, 1 locked (welded). In between is limited slip'],
    ['diffCentre', 'Centre diff', 0, 1, 0.05, 'Between the front and back wheels of a four-wheel drive'],
    ['revs', 'Wheelspin limit (m/s)', 3, 90, 1, 'How far the wheels can spin past road speed before the engine runs out of revs. Low = bogs down once they spin'],
    ['brace', 'Tip-over brace (m)', 0, 0.6, 0.05, 'How much wider it stands once it leans further than a corner makes it. Keeps tall vehicles off their side'],
  ]],
  ['Crashes', [
    ['restitution', 'Bounciness', 0, 0.8, 0.01, ''],
  ]],
];

const DIRT_RANGES: [keyof DirtFeel, string, number, number, number, string][] = [
  ['depth', 'How deep tyres sink', 0, 2, 0.05, '0 is packed hard, 2 is twice as deep. A tyre can only go so far down for its size, so cars stop getting deeper first'],
  ['weight', 'How much weight matters', 0, 1.5, 0.05, '0: every vehicle sinks about the same. 1.5: cars barely mark it and Big Doris goes a little deeper'],
  ['drag', 'How much the dirt drags', 0, 12, 0.5, 'How hard fresh dirt slows a tyre ploughing through it. Old ruts drag less'],
];

/** what only wheels have: tracks are joined for good, and only the steering parts them */
const WHEELED: (keyof Handling)[] = ['diffFront', 'diffRear', 'diffCentre'];
/** and those that mean nothing with no wheels at all */
const TYRED: (keyof Handling)[] = ['gripFront', 'gripRear', 'peakSlip', 'slideGrip', 'handbrakeGrip', 'loadSensitivity', 'relaxLength', 'brakeForce', 'rollGain', 'rollFreq', 'rollDamping', 'rollBalance', 'pitchGain', 'pitchFreq', 'pitchDamping', 'wheelbase', 'revs', 'steerHighSpeed', 'counterSteer'];

const STORE = 'demoderby.handling.v1', DIRT_STORE = 'demoderby.dirt.v1';

/** Defaults a car used to have. The panel once saved every value, not just the ones that were changed, so these are how to tell them apart */
const PAST: Record<string, Partial<Handling>[]> = {
  dustdevil: [
    { cgHeight: 0.85, gripFront: 1.12, gripRear: 1.26, peakSlip: 0.24, slideGrip: 0.92, inertiaScale: 1.2, counterSteer: 0.65, relaxLength: 1, loadSensitivity: 0.12 },
    { gripFront: 1 },
  ],
  doris: [{ enginePower: 620, maxDriveForce: 36000, gripFront: 1, gripRear: 0.96 }],
};

export class TunePanel {
  el = document.getElementById('tune')!;
  car?: Car;
  applyAll = false;
  others: Car[] = [];
  invincible = false;

  /** freestyle set-up: how long a run is and how big the ramps are */
  show = { secs: 120, size: 1, ...(() => { try { return JSON.parse(localStorage.getItem('demoderby.show.v1') || '{}'); } catch { return {}; } })() };
  inShow = false;
  /** what the dirt is like. One object for good: the ground reads it as it is driven on */
  readonly dirt: DirtFeel = { ...DIRT, ...(() => { try { return JSON.parse(localStorage.getItem(DIRT_STORE) || '{}'); } catch { return {}; } })() };
  /** on ground that can rut */
  inDirt = false;

  get visible() { return !this.el.classList.contains('hidden'); }
  toggle() { this.el.classList.toggle('hidden'); if (this.visible) this.build(); }

  /** what the player has changed on a car; anything they left alone follows the car's own defaults */
  saved(model: CarModel): Partial<Handling> | undefined {
    try {
      const all = JSON.parse(localStorage.getItem(STORE) || '{}')[model.id];
      return all && this.changed(model, all);
    } catch { return undefined; }
  }
  private changed(model: CarModel, h: Partial<Handling>): Partial<Handling> {
    const olds = [modelHandling(model), ...(PAST[model.id] ?? [])];
    return Object.fromEntries(Object.entries(h).filter(([k, v]) => !olds.some((o) => o[k as keyof Handling] === v)));
  }
  private save() {
    if (!this.car) return;
    let all: Record<string, Partial<Handling>> = {};
    try { all = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { /* ignore */ }
    all[this.car.model.id] = this.changed(this.car.model, this.car.handling);
    try { localStorage.setItem(STORE, JSON.stringify(all)); } catch { /* ignore */ }
  }

  attach(car: Car, others: Car[]) { this.car = car; this.others = others; if (this.visible) this.build(); }

  private set<K extends keyof Handling>(k: K, val: Handling[K]) {
    const cars = this.applyAll ? [this.car!, ...this.others] : [this.car!];
    for (const c of cars) { c.handling[k] = val; c.applyHandling(); }
    this.save();
  }

  build() {
    const c = this.car;
    if (!c) return;
    const h = c.handling;
    let html = `<h3>HANDLING: ${c.model.name.toUpperCase()}</h3><div class="hint">Changes apply live and are saved per car.</div>`;
    html += `<label>Preset<select id="tPreset" style="grid-column: span 2">${Object.keys(HANDLING_PRESETS).map((p) => `<option>${p}</option>`).join('')}</select></label>`;
    const tracks = c.model.monster?.tracks;
    if (!tracks && !c.model.afloat) html += `<label>Drive<select id="tDrive" style="grid-column: span 2">${['RWD', 'FWD', 'AWD'].map((d) => `<option ${h.drive === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label>`;
    const slider = (of: 'show' | 'dirt', k: string, label: string, lo: number, hi: number, step: number, value: number, hint = '') =>
      `<label title="${hint}">${label}<input type="range" data-${of}="${k}" min="${lo}" max="${hi}" step="${step}" value="${value}"><span class="v">${value}</span></label>`;
    if (this.inShow) {
      html += `<h3>Truck events</h3><div class="hint">Takes effect on the next run.</div>`;
      for (const [k, label, lo, hi, step] of [['secs', 'Freestyle run (s)', 45, 240, 5], ['size', 'Ramp height', 0.6, 1.4, 0.05]] as const) html += slider('show', k, label, lo, hi, step, this.show[k]);
    }
    if (this.inDirt) {
      html += `<h3>Dirt</h3><div class="hint">The same in every arena. Changes what you dig from now on; restart for fresh ground.</div>`;
      for (const [k, label, lo, hi, step, hint] of DIRT_RANGES) html += slider('dirt', k, label, lo, hi, step, this.dirt[k], hint) + `<div class="hint">${hint}</div>`;
      html += `<button id="tDirt">Dirt defaults</button>`;
    }
    for (const [g, ranges] of GROUPS) {
      if (c.model.afloat && ranges.every(([k]) => WHEELED.includes(k) || TYRED.includes(k))) continue;
      html += `<h3>${g}</h3>`;
      for (const [k, label, lo, hi, step, hint] of ranges) {
        const stock = +modelHandling(c.model)[k];
        if ((tracks || c.model.afloat) && WHEELED.includes(k)) continue;
        if (c.model.afloat && TYRED.includes(k)) continue;
        html += `<label title="${hint}">${label}<input type="range" data-k="${k}" min="${stock < lo ? stock * 0.5 : lo}" max="${Math.max(hi, stock * 1.5)}" step="${step}" value="${h[k]}"><span class="v" id="v_${k}">${(+h[k]).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}</span></label>`;
      }
    }
    const L = c.damage.loadout;
    const sel = (k: keyof Loadout, opts: [string, string][]) => `<label>${k === 'bullBar' ? 'Bull bar' : k === 'fuelCell' ? 'Fuel cell' : k === 'engineTune' ? 'Engine' : k[0].toUpperCase() + k.slice(1)}<select data-l="${k}" style="grid-column: span 2">${opts.map(([v, t]) => `<option value="${v}" ${String(L[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
    html += `<h3>Derby prep (damage)</h3><div class="hint">Trade-offs feed the damage model. Press R to apply to a fresh car.</div>`;
    html += sel('bullBar', [['false', 'None'], ['true', 'Bull bar (+70kg, shields front)']]);
    html += sel('radiator', [['stock', c.model.bus ? 'Stock, rear' : 'Stock, front'], ['heavy', c.model.bus ? 'Heavy duty, rear' : 'Heavy duty, front'], ['relocated', c.model.bus ? 'Moved to the aisle' : 'Relocated to rear seat']]);
    html += sel('cage', [['none', 'None'], ['half', 'Half cage (+55kg)'], ['full', 'Full cage (+110kg)']]);
    html += sel('plating', [['none', 'None'], ['doors', 'Door plates (+50kg)'], ['full', 'Steel exoskeleton (+160kg)']]);
    html += sel('tyres', [['street', 'Street'], ['dirt', 'Dirt (grip+, fragile)'], ['reinforced', 'Reinforced (tough)']]);
    html += sel('engineTune', [['stock', 'Stock'], ['hot', 'Hot tune (+15% power, runs hot)']]);
    html += sel('fuelCell', [['false', 'Stock tank'], ['true', 'Protected fuel cell']]);
    html += `<h3>Options</h3>`;
    html += `<label><span style="grid-column: span 2">Apply handling to all cars</span><input type="checkbox" id="tAll" ${this.applyAll ? 'checked' : ''}></label>`;
    html += `<label><span style="grid-column: span 2">Invincible (no damage to you)</span><input type="checkbox" id="tInv" ${this.invincible ? 'checked' : ''}></label>`;
    html += `<button id="tReset">Model default</button><button id="tCopy">Copy JSON</button>`;
    html += `<div id="telemetry"></div>`;
    this.el.innerHTML = html;

    this.el.querySelectorAll<HTMLInputElement>('input[data-show]').forEach((inp) => {
      inp.oninput = () => {
        this.show[inp.dataset.show as 'secs' | 'size'] = parseFloat(inp.value);
        inp.nextElementSibling!.textContent = inp.value;
        try { localStorage.setItem('demoderby.show.v1', JSON.stringify(this.show)); } catch { /* ignore */ }
      };
    });
    // only what was changed is kept, so that the rest follows the game's own defaults
    const keepDirt = () => { try { localStorage.setItem(DIRT_STORE, JSON.stringify(Object.fromEntries(Object.entries(this.dirt).filter(([k, v]) => v !== DIRT[k as keyof DirtFeel])))); } catch { /* ignore */ } };
    this.el.querySelectorAll<HTMLInputElement>('input[data-dirt]').forEach((inp) => {
      inp.oninput = () => { this.dirt[inp.dataset.dirt as keyof DirtFeel] = parseFloat(inp.value); inp.nextElementSibling!.textContent = inp.value; keepDirt(); };
    });
    const plain = document.getElementById('tDirt');
    if (plain) plain.onclick = () => { Object.assign(this.dirt, DIRT); keepDirt(); this.build(); };
    this.el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((inp) => {
      inp.oninput = () => {
        const k = inp.dataset.k as keyof Handling;
        const val = parseFloat(inp.value);
        this.set(k, val as never);
        const step = parseFloat(inp.step);
        document.getElementById('v_' + k)!.textContent = val.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0);
      };
    });
    this.el.querySelectorAll<HTMLSelectElement>('select[data-l]').forEach((s) => {
      s.onchange = () => {
        const k = s.dataset.l as keyof Loadout;
        const v = s.value === 'true' ? true : s.value === 'false' ? false : s.value;
        c.damage.loadout = { ...c.damage.loadout, [k]: v } as Loadout;
        c.applyHandling(); c.rig.fit();
        try { localStorage.setItem('demoderby.loadout.v1', JSON.stringify(c.damage.loadout)); } catch { /* ignore */ }
      };
    });
    const drive = document.getElementById('tDrive') as HTMLSelectElement | null;
    if (drive) drive.onchange = (e) => this.set('drive', (e.target as HTMLSelectElement).value as DriveType);
    (document.getElementById('tPreset') as HTMLSelectElement).onchange = (e) => {
      const p = HANDLING_PRESETS[(e.target as HTMLSelectElement).value];
      const base = { ...modelHandling(c.model), ...p };
      for (const k of Object.keys(base) as (keyof Handling)[]) this.set(k, base[k] as never);
      this.build();
    };
    (document.getElementById('tAll') as HTMLInputElement).onchange = (e) => (this.applyAll = (e.target as HTMLInputElement).checked);
    (document.getElementById('tInv') as HTMLInputElement).onchange = (e) => (this.invincible = (e.target as HTMLInputElement).checked);
    document.getElementById('tReset')!.onclick = () => {
      const base = modelHandling(c.model);
      for (const k of Object.keys(base) as (keyof Handling)[]) this.set(k, base[k] as never);
      this.build();
    };
    document.getElementById('tCopy')!.onclick = () => navigator.clipboard?.writeText(JSON.stringify({ model: c.model.id, handling: c.handling, loadout: c.damage.loadout, dirt: this.dirt }, null, 2));
    // keep keyboard driving working while sliders have focus
    this.el.querySelectorAll('input,select').forEach((x) => x.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).code; if (k.startsWith('Arrow') || k === 'Space') (e.target as HTMLElement).blur(); }));
  }

  telemetry(c: Car) {
    const t = document.getElementById('telemetry');
    if (!t || !this.visible) return;
    const f = c.forward, r = c.right;
    const vF = c.vel.x * f.x + c.vel.y * f.y, vR = c.vel.x * r.x + c.vel.y * r.y;
    const beta = Math.abs(vF) > 1 ? (Math.atan2(vR, Math.abs(vF)) * 180) / Math.PI : 0;
    // a long row of wheels goes on two lines, one for each side
    const rows = (say: (w: Car['wheels'][number]) => string, gap: string) => (c.wheels.length > 4 ? [0, 1].map((s) => c.wheels.filter((_, i) => i % 2 === s).map(say).join(gap)).join('\n        ') : c.wheels.map(say).join(gap));
    t.textContent =
      `speed   ${(c.speed * 3.6).toFixed(0).padStart(4)} km/h\n` +
      `slip    ${beta.toFixed(1).padStart(6)} deg\n` +
      `yaw     ${((c.angVel * 180) / Math.PI).toFixed(0).padStart(6)} deg/s\n` +
      `steer   ${((c.steerAngle * 180) / Math.PI).toFixed(1).padStart(6)} deg\n` +
      `g long  ${(c.aLong / 9.81).toFixed(2).padStart(6)}   lat ${(c.aLat / 9.81).toFixed(2)}\n` +
      `roll    ${((c.roll * 180) / Math.PI).toFixed(1).padStart(6)} deg  pitch ${((c.pitch * 180) / Math.PI).toFixed(1)}\n` +
      `load    ${rows((w) => w.load.toFixed(2), ' ')}\n` +
      `tyres   ${rows((w) => (w.slip > 0 ? 'S' : w.spin > 0.1 ? 'W' : '.'), '')}  (S slide, W spin/lock)\n` +
      `mass    ${c.mass.toFixed(0)} kg`;
  }
}
