import type { Pad } from './pad';

/** something that can be on the screen: what to press to back out of it, and what to press to get on with it */
interface Layer { id: string; back?: string; on?: string; /** the vehicle or the feet still have the sticks, so only the D-pad moves about in it */ live?: () => boolean }
const LAYERS: Layer[] = [
  { id: 'pause', back: '#goOn', on: '#goOn' }, { id: 'helpBox', back: '#helpDone', on: '#helpDone' }, { id: 'tune', live: () => true },
  { id: 'desk', back: '.shut', live: () => !document.querySelector('#desk .shut') },
  { id: 'results', on: '#again' }, { id: 'pits', on: '#rollOut' }, { id: 'prep', back: '#prepBack', on: '#prepGo' }, { id: 'menu', on: '#go' },
];
const CAN = 'button:not(:disabled), input[type=range], input[type=checkbox], select';
type Way = 'up' | 'down' | 'left' | 'right';
const REPEAT = { first: 0.34, next: 0.085 };

const hidden = (id: string) => document.getElementById(id)!.classList.contains('hidden');
const middle = (r: DOMRect) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
/** the nearest thing round it that scrolls */
function scroller(e: Element | null): HTMLElement | null {
  for (let p = e?.parentElement ?? null; p && p !== document.body; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}
/** enough to find the same button again after its list has been written out afresh */
const sameAs = (e: HTMLElement) => e.id || Object.entries(e.dataset).map(([k, v]) => k + '=' + v).join('&');

/**
 * Menus with a controller. It knows no menu in particular: it moves the page's own focus to whatever button or slider is
 * next in that direction, and presses that. So anything made of ordinary buttons works with one as it is.
 */
export class PadNav {
  private layer: Layer | null = null;
  private cur: HTMLElement | null = null;
  private sign = '';
  /** what the page it was on was called */
  private head = '';
  private at = { x: 0, y: 0 };
  private way: Way | null = null;
  private wait = 0;
  constructor(private pad: Pad) {}

  /** once a frame, after the pad has been read and before the game looks at it */
  frame(dt: number) {
    const { pad } = this, layer = LAYERS.find((l) => !hidden(l.id)) ?? null, live = !!layer?.live?.();
    if (layer?.id !== this.layer?.id) { this.drop(); this.layer = layer; }
    pad.menu = !!layer && (!live || !!this.cur); pad.stickTaken = !!layer && !live;
    if (!pad.inUse || !layer) { this.drop(); return; }
    const root = document.getElementById(layer.id)!;
    this.find(root);
    if (!this.cur && !live) this.go(this.first(root, layer));

    const s = pad.left, way: Way | null = pad.held('up') ? 'up' : pad.held('down') ? 'down' : pad.held('left') ? 'left' : pad.held('right') ? 'right'
      : live || Math.hypot(s.x, s.y) < 0.5 ? null : Math.abs(s.x) > Math.abs(s.y) ? (s.x > 0 ? 'right' : 'left') : s.y > 0 ? 'down' : 'up';
    // setting off, in the garage, lets go of the list
    if (live && layer.id === 'desk' && Math.hypot(s.x, s.y) > 0.3) this.drop();
    if (way !== this.way) { this.way = way; this.wait = REPEAT.first; if (way) this.move(root, layer, way); }
    else if (way && (this.wait -= dt) <= 0) { this.wait = REPEAT.next; this.move(root, layer, way); }

    const look = live ? 0 : pad.right.y;
    if (look) (scroller(this.cur) ?? root).scrollTop += look * dt * 1100;

    if (this.cur && pad.hit('cross')) { pad.spend('cross'); this.press(this.cur); }
    else if (layer.back && pad.hit('circle')) { const b = root.querySelector<HTMLElement>(layer.back); if (b) { pad.spend('circle'); this.press(b); } }
    else if (layer.on && pad.hit('options')) { const b = root.querySelector<HTMLButtonElement>(layer.on); if (b && !b.disabled) { pad.spend('options'); this.press(b); } }
    else if (layer.id === 'menu' && (pad.hit('l1') || pad.hit('r1'))) this.column(root, pad.held('r1') ? 1 : -1);
  }

  private press(e: HTMLElement) {
    if (e instanceof HTMLInputElement && e.type === 'range') return;
    if (e instanceof HTMLSelectElement) return this.turn(e, 1);
    e.click();
  }
  private drop() {
    if (!this.cur) return;
    this.cur.classList.remove('padon');
    if (document.activeElement === this.cur) this.cur.blur();
    this.cur = null; this.sign = '';
  }
  private go(e: HTMLElement | null | undefined) {
    if (!e || e === this.cur) return;
    this.cur?.classList.remove('padon');
    this.cur = e; this.sign = sameAs(e); this.head = this.title(document.getElementById(this.layer!.id)!);
    e.classList.add('padon');
    e.focus({ preventScroll: true });
    // (leaving some buttons writes the whole menu out again)
    if (!e.isConnected) { this.cur = null; return; }
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.at = middle(e.getBoundingClientRect());
  }
  private things(root: HTMLElement) { return [...root.querySelectorAll<HTMLElement>(CAN)].filter((e) => e.getClientRects().length && !e.classList.contains('shut')); }
  /** where it was, if the list has been written out again since */
  private find(root: HTMLElement) {
    if (this.cur?.isConnected && root.contains(this.cur) && this.cur.getClientRects().length && !(this.cur as HTMLButtonElement).disabled) {
      if (!this.cur.classList.contains('padon')) this.cur.classList.add('padon');
      return;
    }
    if (!this.sign && !this.cur) return;
    const all = this.things(root), { at, sign } = this, far = (e: HTMLElement) => { const m = middle(e.getBoundingClientRect()); return Math.hypot(m.x - at.x, m.y - at.y); };
    this.cur?.classList.remove('padon');
    this.cur = null;
    const same = sign && all.find((e) => sameAs(e) === sign);
    // gone, and it is a different page: from the top of that, not from wherever this one happened to be
    if (!same && this.title(root) !== this.head) { this.sign = ''; return; }
    this.go(same || all.sort((a, b) => far(a) - far(b))[0]);
  }
  private title(root: HTMLElement) { return root.querySelector('h2')?.textContent ?? ''; }
  private first(root: HTMLElement, layer: Layer) {
    const all = this.things(root);
    return (layer.id === 'menu' ? root.querySelector<HTMLElement>('#cars .sel') : null) ?? (layer.on && ['pause', 'results'].includes(layer.id) ? root.querySelector<HTMLElement>(layer.on) : null) ?? (layer.id === 'helpBox' ? null : all.find((e) => e.classList.contains('go'))) ?? all[0];
  }

  private turn(e: HTMLInputElement | HTMLSelectElement, by: number) {
    if (e instanceof HTMLSelectElement) { const n = e.options.length; e.selectedIndex = (e.selectedIndex + by + n) % n; }
    else { const was = e.value; if (by > 0) e.stepUp(); else e.stepDown(); if (e.value === was) return; e.dispatchEvent(new Event('input', { bubbles: true })); return; }
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private move(root: HTMLElement, layer: Layer, way: Way) {
    const { cur } = this;
    if (!cur) return this.go(this.first(root, layer));
    const side = way === 'left' || way === 'right';
    if (side && ((cur instanceof HTMLInputElement && cur.type === 'range') || cur instanceof HTMLSelectElement)) return this.turn(cur, way === 'right' ? 1 : -1);
    const from = cur.getBoundingClientRect(), list = scroller(cur), sign = way === 'right' || way === 'down' ? 1 : -1;
    const score = (e: HTMLElement) => {
      const r = e.getBoundingClientRect();
      // how far on it is, edge to edge, and how far off to the side
      const on = side ? (sign > 0 ? r.left - from.right : from.left - r.right) : sign > 0 ? r.top - from.bottom : from.top - r.bottom;
      const lead = side ? sign * (middle(r).x - middle(from).x) : sign * (middle(r).y - middle(from).y);
      if (lead < 4 || on < -Math.min(side ? r.width : r.height, side ? from.width : from.height) * 0.4) return Infinity;
      const off = side ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
      const skew = side ? Math.abs(middle(r).y - middle(from).y) : Math.abs(r.left - from.left);
      return Math.max(0, on) + off * 3 + skew * 0.15;
    };
    const inView = (e: HTMLElement) => { const box = scroller(e); if (!box || box === list || box.contains(cur)) return true; const b = box.getBoundingClientRect(), m = middle(e.getBoundingClientRect()); return m.y > b.top && m.y < b.bottom; };
    const best = (of: HTMLElement[]) => { let e: HTMLElement | null = null, low = Infinity; for (const q of of) { const n = score(q); if (n < low) { low = n; e = q; } } return e; };
    const all = this.things(root).filter((e) => e !== cur);
    // along the same list first, up and down; whatever is out of sight in another list is not next to anything
    this.go((!side && list ? best(all.filter((e) => list.contains(e))) : null) ?? best(all.filter(inView)));
  }

  /** the menu is long lists side by side: from one to the next without going all the way down */
  private column(root: HTMLElement, by: number) {
    const stops = ['games', 'cars', 'maps', 'modes', 'crowd'].map((id) => document.getElementById(id)!), i = stops.findIndex((s) => s.contains(this.cur));
    const to = stops[i < 0 ? (by > 0 ? 0 : stops.length - 1) : (i + by + stops.length) % stops.length], all = this.things(to);
    this.go(to.querySelector<HTMLElement>('.sel:not(:disabled)') ?? all[0] ?? this.things(root)[0]);
  }
}
