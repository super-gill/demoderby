import type { SimEvent } from '../sim/world';
import type { Car } from '../sim/car';
import { read, store } from './store';

/** what the driver is doing with it. `help` is how much of the counter steer they want on top */
export interface PadDrive { throttle: number; brake: number; steer: number; handbrake: boolean; help: number }

/** the buttons, in the order every browser gives them for a pad it knows */
export const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;
type Name = keyof typeof B;
const SONY: Record<Name, string> = { cross: '✕', circle: '○', square: '□', triangle: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', create: 'CREATE', options: 'OPTIONS', l3: 'L3', r3: 'R3', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right' };
const OTHER: Record<Name, string> = { ...SONY, cross: 'A', circle: 'B', square: 'X', triangle: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', create: 'VIEW', options: 'MENU', l3: 'LS', r3: 'RS' };

const KEEP = 'demoderby.pad.v1';
/** how far a stick moves before it counts, and how much finer it is near the middle */
const DEAD = 0.09, FINE = 1.5;
/** a stick as pushed: nothing in the middle, all of it a little before the edge, since few sticks get right there */
function stick(x: number, y: number, fine = FINE): { x: number; y: number } {
  const l = Math.hypot(x, y), out = Math.min(1, Math.max(0, (l - DEAD) / (0.96 - DEAD)));
  return l ? { x: (x / l) * out ** fine, y: (y / l) * out ** fine } : { x: 0, y: 0 };
}
/** steering only has one direction, so a thumb that is also pushed up loses none of it */
const across = (x: number) => Math.sign(x) * Math.min(1, Math.max(0, (Math.abs(x) - DEAD) / (0.96 - DEAD))) ** FINE;
const pull = (v: number) => Math.min(1, Math.max(0, (v - 0.04) / 0.92));

/** A controller. It is only ever read once a frame, here; what it means is up to whoever asks */
export class Pad {
  /** the last thing touched was the controller, not the keys or the mouse */
  inUse = false;
  /** the page is not allowed to look for one */
  blocked = false;
  /** there is one, but the browser does not know which button is which */
  strange = '';
  sony = true;
  /** something on the screen is taking the buttons, or the left stick */
  menu = false;
  stickTaken = false;
  /** told when the controller takes over from the keys, and back; and when it goes missing while in use */
  onSwap: () => void = () => {};
  onLost: () => void = () => {};
  readonly set = { help: 1, rumble: true, ...read<Partial<{ help: number; rumble: boolean }>>(KEEP, {}) };

  private now: number[] = [];
  private was: number[] = [];
  private axes: number[] = [0, 0, 0, 0];
  /** held since it did something on a menu, so not to be taken for the handbrake as well */
  private spent = new Set<number>();
  private id = -1;
  private rest: number[] | null = null;
  private buzzing = { strong: 0, weak: 0, until: 0 };

  constructor() {
    const keys = () => { if (this.inUse) this.swap(false); this.rest = null; };
    addEventListener('keydown', keys, true);
    addEventListener('mousedown', keys, true);
  }
  private swap(on: boolean) { this.inUse = on; document.body.classList.toggle('pad', on); this.onSwap(); }
  keep() { store.set(KEEP, JSON.stringify(this.set)); }

  private all(): Gamepad[] {
    try { const p = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected); this.blocked = false; return p; } catch { this.blocked = true; return []; }
  }

  /** once a frame, before anything asks */
  poll() {
    const all = this.all(), known = all.filter((g) => g.mapping === 'standard');
    this.strange = !known.length && all.length ? all[0].id : '';
    // with more than one about, whichever was pressed last
    const busy = known.find((g) => g.index !== this.id && g.buttons.some((b) => b.pressed)), g = busy ?? known.find((q) => q.index === this.id) ?? known[0];
    this.was = this.now;
    if (!g) {
      const had = this.id >= 0;
      this.id = -1; this.now = []; this.axes = [0, 0, 0, 0]; this.rest = null; this.spent.clear();
      if (had && this.inUse) { this.swap(false); this.onLost(); }
      return;
    }
    if (g.index !== this.id) { this.id = g.index; this.rest = null; this.was = g.buttons.map((b) => b.value); }
    this.now = g.buttons.map((b) => (b.pressed ? Math.max(b.value, 0.5) : b.value));
    this.axes = [0, 1, 2, 3].map((i) => g.axes[i] ?? 0);
    const sony = !/xbox|xinput|045e/i.test(g.id);
    this.sony = sony;
    for (const b of this.spent) if (!this.down(b)) this.spent.delete(b);
    // moved from wherever it was lying: a stick that never quite centres should not take over from the keys
    const at = [...this.axes, this.now[B.l2] ?? 0, this.now[B.r2] ?? 0];
    this.rest ??= at;
    if (!this.inUse && (this.now.some((v, i) => v > 0.5 && !((this.was[i] ?? 0) > 0.5)) || at.some((v, i) => Math.abs(v - this.rest![i]) > 0.3))) {
      // the press that picks it up does nothing else: nobody has seen yet what it would do
      this.now.forEach((_, i) => { if (this.down(i)) this.spent.add(i); });
      this.swap(true);
    }
  }

  private down(b: number) { return (this.now[b] ?? 0) > 0.3; }
  held(b: Name) { return this.down(B[b]) && !this.spent.has(B[b]); }
  /** pressed since the last frame. Only told once */
  hit(b: Name) {
    const i = B[b];
    if (!this.inUse || !this.down(i) || (this.was[i] ?? 0) > 0.3 || this.spent.has(i)) return false;
    this.was[i] = 1;
    return true;
  }
  /** it did something on a menu: nothing more from it until it is let go */
  spend(b: Name) { this.spent.add(B[b]); }

  /** null while the keys are being used */
  drive(): PadDrive | null {
    if (!this.inUse) return null;
    return { throttle: pull(this.now[B.r2] ?? 0), brake: pull(this.now[B.l2] ?? 0), steer: this.stickTaken ? 0 : across(this.axes[0]), handbrake: this.held('r1') || (!this.menu && this.held('cross')), help: this.set.help };
  }
  /** the left stick for walking, or for moving about a menu */
  get left() { return this.inUse ? stick(this.axes[0], this.axes[1], 1) : { x: 0, y: 0 }; }
  get walk() { return this.stickTaken ? { x: 0, y: 0 } : this.left; }
  /** the right stick, for looking about */
  get right() { return this.inUse ? stick(this.axes[2], this.axes[3], 1.7) : { x: 0, y: 0 }; }

  label(b: Name) { return (this.sony ? SONY : OTHER)[b]; }

  /** a line that names keys, for whichever is in use. Every line like that goes through here on its way to the screen */
  say(text: string): string {
    if (!this.inUse) return text;
    const L = (b: Name) => this.label(b), swaps: [RegExp, string][] = [
      [/ · M mute\b/g, ''], [/\bZ\/X zoom\b/g, 'D-pad up/down zoom'], [/\bMouse look, click to hold it\b/g, 'Right stick look, ' + L('r3') + ' straightens it'], [/\bQ\/E turn view\b/g, 'Right stick turn view'],
      [/: move the mouse to look around, wheel to zoom\b/g, ': right stick to look around'], [/\bmove the mouse to look around, V to change\b/g, `right stick to look around, ${L('square')} to change`],
      [/\bV camera\b/g, L('square') + ' camera'], [/\bC four-wheel steering\b/g, L('circle') + ' four-wheel steering'], [/\bT (tune|driving help)\b/g, L('create') + ' $1'], [/\bL diff\b/g, 'D-pad left diff'],
      [/\b1 (fresh|wake)/g, 'D-pad right $1'], [/\bPress 1\b/g, 'Press D-pad right'], [/\bPress R\b/g, 'Press ' + L('triangle')], [/(^|· )R /g, `$1${L('triangle')} `], [/\bEsc (menu|pull out)\b/g, L('options') + ' pause'], [/\bEsc\b/g, L('options')], [/\bSPACE\b/g, L('r1')],
    ];
    return swaps.reduce((s, [from, to]) => s.replace(from, to), text);
  }

  /** what happened to the driver, through the handles, where the browser and the pad can do it */
  feel(events: SimEvent[], me: Car) {
    if (!this.inUse || !this.set.rumble || !events.length) return;
    let strong = 0, weak = 0, ms = 0;
    const add = (s: number, w: number, t: number) => { strong = Math.max(strong, Math.min(1, s)); weak = Math.max(weak, Math.min(1, w)); ms = Math.max(ms, t); };
    for (const e of events) {
      if (e.t === 'impact' && (e.a === me.id || e.b === me.id) && e.s > 1.5) add((e.s / 14) * e.loud, (e.s / 9) * e.loud, 90 + Math.min(260, e.s * 18));
      else if (!('car' in e) || e.car !== me.id) continue;
      else if (e.t === 'land') add((0.15 + e.s * 0.08) * e.loud, 0.1 + e.s * 0.05, 120 + Math.min(180, e.s * 15));
      else if (e.t === 'splash') add(0.1 + e.s * 0.25, 0.25 + e.s * 0.3, 160);
      else if (e.t === 'wheeloff' || e.t === 'fire' || e.t === 'wreck') add(0.9, 0.9, 420);
      else if (e.t === 'panel') add(0.2, 0.5, 110);
    }
    if (ms) this.buzz(strong, weak, ms);
  }
  buzz(strong: number, weak: number, ms: number) {
    const t = performance.now(), on = this.buzzing;
    // a new one cuts the last one off, so a little knock must not end a big hit
    if (strong + weak < 0.08 || (t < on.until && strong + weak <= on.strong + on.weak)) return;
    const g = this.all().find((q) => q.index === this.id), m = g?.vibrationActuator;
    if (!m?.playEffect) return;
    this.buzzing = { strong, weak, until: t + ms };
    try { void m.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {}); } catch { /* not this one */ }
  }
  get canRumble() { return !!this.all().find((q) => q.index === this.id)?.vibrationActuator; }
}
