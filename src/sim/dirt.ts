import { Terrain } from './terrain';
import { V3, unit3 } from './body';
import { Vec, clamp, hyp2 } from './vec';

/** One tyre working the ground for one step. */
export interface Tread {
  /** middle of its footprint */
  x: number; y: number;
  /** the way it rolls, flat along the ground */
  dx: number; dy: number;
  width: number; radius: number;
  /** weight on it, N */
  load: number;
  /** how far it rolled, slid and came down this step, and how far of that it rolled, less than 0 backwards, m */
  moved: number; rolled: number;
  /** its tread over the ground: forwards spin and sideways slide (to the right of the way it rolls), m/s */
  spin: number; slide: number;
  dt: number;
}

/** What the dirt is like, everywhere there is any */
export interface DirtFeel {
  /** how deep tyres press and dig, as a share of what SINK and DIG say. 0 is packed hard */
  depth: number;
  /** how much of that is down to the weight on the tyre: at 0 every vehicle sinks alike, at 1 twice the weight goes twice as deep. A tyre carrying 10 kN stays the same */
  weight: number;
  /** how hard the dirt a tyre pushes out of its way holds it back, as a share of what FIRM says */
  drag: number;
}
export const DIRT: DirtFeel = { depth: 1, weight: 0.7, drag: 1 };
/** how deep a tyre carrying 10 kN rolls itself in, m */
const SINK = 0.115;
/** m a tyre has to move to press the ground most of the way down, and the m/s under which it is standing still and does not sink at all */
const SETTLE = 0.12, STILL = 0.2;
/** m/s that a tyre carrying 10 kN digs down for each m/s its tread slips, and the slip that only scuffs */
const DIG = 0.035, SCUFF = 1.5;
/** no tyre digs deeper than this share of its own radius, so that it can always climb out again */
const REACH = 0.27;
/** and how much more of it for dirt set deeper than usual */
const DEEPER = 0.4;
/** highest that loose dirt heaps up, how much of what is pushed out stays as a heap, and how wide that is, m */
export const HEAP = 0.15;
const KEPT = 0.75, BANKS = 0.45;
/** steepest that loose dirt stands, rise over run */
const REPOSE = 0.65;
/** what it takes to push dirt out of the way, N per square metre */
const FIRM = 4000;
/** most that dirt gives way ahead of a rolling tyre, m */
const LEAD = 0.35;
/** how much of a tyre's width it feels the lie of the ground across, each way */
const FEEL = 0.4;
/**
 * Steepest that loose dirt holds a tyre from the side, rise over run: EASY sliding into it slower than SLOW, m/s, and at
 * FAST as much as CATCH for a wheel of 1 m radius, more for a smaller one, which drops further into a rut
 */
const EASY = 0.03, CATCH = 0.17, SLOW = 8, FAST = 16;
/** seconds it takes sliding like that for dirt to pack up against a tyre, so that a rut drags at it before it holds it */
const PACK = 0.25;
/** how far each way bodywork bridges ground, m, and the steepest that loose dirt stands up to it, rise over run */
const SPAN = 0.4, GIVES = 0.06;
/** how far to each side of where it touches it scrapes loose dirt flat, m, and the share of what is in its way that goes in one step */
const BLADE = 0.5, SCRAPE = 0.35;
/** work it takes to shift dirt, J per cubic metre, and how much of what a slide does goes into that */
const STRENGTH = 90000, SCOUR = 0.45;
/** deepest that bodywork gouges, and the most in one step, m */
const DENT = 0.2, BITE = 0.03;
/** cells along the side of the squares it keeps track of */
export const PLOT = 16;
/** and of the ones it tells the renderer about */
const TILE = 64;
const LEVEL: Vec = { x: 0, y: 0 };
/** where a tyre is heaping dirt up this time and how much of it goes there. One lot for all of them, instead of a new one for every tyre in every step */
const HEAPED: number[] = [], SHARE: number[] = [];

/**
 * Soft ground: a terrain that tyres press ruts into, throwing up loose edges either side. It is only heights, so wheels,
 * bodywork and the renderer feel and show a rut as they do any other shape. `give` is how soft it is from place to place,
 * 0 for packed hard. Anything that drives on it works it, by its weight, its tyres and how much they slip.
 */
export class SoftGround extends Terrain {
  /** squares of ground with any mark in them. The rest is as level as it was laid */
  readonly worked: Uint8Array;
  readonly plots: [number, number];
  readonly give: Float32Array;
  /** which tiles have changed since the renderer last asked */
  private fresh = new Set<number>();

  private known: Uint8Array;
  feel = DIRT;

  /** `base` is the shape the ground was laid in, level if there is none. `h` is only what has been done to it since, up or down from that */
  constructor(x0: number, y0: number, nx: number, ny: number, cell: number, private softness: (x: number, y: number) => number, readonly base?: Terrain) {
    super(x0, y0, nx, ny, cell, () => 0);
    this.give = new Float32Array(nx * ny);
    this.plots = [Math.ceil((nx - 1) / PLOT), Math.ceil((ny - 1) / PLOT)];
    this.worked = new Uint8Array(this.plots[0] * this.plots[1]);
    this.known = new Uint8Array(this.worked.length);
  }

  /** the squares that hold these columns and rows, with the lines between two of them belonging to both */
  private squares(i0: number, i1: number, j0: number, j1: number, f: (at: number, i: number, j: number) => void) {
    const [w, h] = this.plots;
    for (let j = Math.floor((j0 - 1) / PLOT); j <= Math.min(h - 1, Math.floor(j1 / PLOT)); j++) for (let i = Math.floor((i0 - 1) / PLOT); i <= Math.min(w - 1, Math.floor(i1 / PLOT)); i++) f(j * w + i, i, j);
  }

  /** find out how soft all of these are, if anything is driving on them for the first time */
  private ready(i0: number, i1: number, j0: number, j1: number) { this.squares(i0, i1, j0, j1, (at, i, j) => { if (!this.known[at]) this.learn(at, i, j); }); }
  /** how soft a square is, worked out when something first drives on it */
  private learn(at: number, i: number, j: number) {
    this.known[at] = 1;
    for (let b = j * PLOT; b <= Math.min(this.ny - 1, (j + 1) * PLOT); b++) for (let a = i * PLOT; a <= Math.min(this.nx - 1, (i + 1) * PLOT); a++) this.give[b * this.nx + a] = this.softness(this.x0 + a * this.cell, this.y0 + b * this.cell);
  }

  /** does this spot give enough to show a rut, or is it packed hard? */
  ruts(x: number, y: number) { return this.feel.depth > 0 && this.softness(x, y) > 0.25; }

  /** height it was laid at */
  laid(x: number, y: number) { return this.base ? this.base.at(x, y) : 0; }
  at(x: number, y: number) { return this.base ? this.base.at(x, y) + super.at(x, y) : super.at(x, y); }
  /** uphill on it as it was laid, rise over run */
  private hill(x: number, y: number): Vec { return this.base ? this.base.slope(x, y, 0.12) : LEVEL; }
  /** and straight out of that */
  firm(x: number, y: number): V3 { if (!this.base) return [0, 0, 1]; const s = this.hill(x, y); return unit3([-s.x, -s.y, 1]); }
  /** which way the marks in it slope, whatever the hill under them does */
  private marks(x: number, y: number, e: number): Vec {
    return { x: (super.at(x + e, y) - super.at(x - e, y)) / (2 * e), y: (super.at(x, y + e) - super.at(x, y - e)) / (2 * e) };
  }

  /** is all of it within `r` of here untouched, and level? */
  level(x: number, y: number, r: number) {
    if (this.base) return false;
    const s = this.cell * PLOT, [w, h] = this.plots;
    for (let j = Math.max(0, Math.floor((y - r - this.y0) / s)); j <= Math.min(h - 1, Math.floor((y + r - this.y0) / s)); j++)
      for (let i = Math.max(0, Math.floor((x - r - this.x0) / s)); i <= Math.min(w - 1, Math.floor((x + r - this.x0) / s)); i++) if (this.worked[j * w + i]) return false;
    return true;
  }

  /**
   * Straight out of the ground as a whole tyre feels it: `ax`, `ay` is the way its axle lies and `packed` how much dirt
   * has packed up against its side, from 0 to 1. Loose dirt leans away from a gentle push and packs up against a hard one, so an ordinary corner
   * rides over a rut that catches a truck thrown at it sideways.
   */
  lie(x: number, y: number, width: number, radius: number, ax: number, ay: number, packed: number): V3 {
    const s = this.marks(x, y, Math.max(0.15, width * FEEL)), up = this.hill(x, y), l = hyp2(ax, ay) || 1, X = ax / l, Y = ay / l, most = EASY + (CATCH / radius - EASY) * packed;
    const across = clamp(s.x * X + s.y * Y, -most, most), along = clamp(s.y * X - s.x * Y, -EASY, EASY);
    return unit3([-(across * X - along * Y) - up.x, -(across * Y + along * X) - up.y, 1]);
  }

  /** how much is packed up against a tyre going sideways at `slide` m/s, `dt` after it was `was` */
  pack(was: number, slide: number, dt: number) {
    const to = clamp((Math.abs(slide) - SLOW) / (FAST - SLOW), 0, 1);
    return to < was ? to : Math.min(to, was + dt / PACK);
  }

  /**
   * How high the ground holds up bodywork at `z`. A flat panel bridges ruts and shoves loose edges out of the way, so it
   * rides on the general lie of the ground and not on every ridge.
   */
  bed(x: number, y: number, z: number) {
    const laid = this.laid(x, y);
    if (z - laid > HEAP) return laid;
    let sum = 0;
    for (const a of [-SPAN, 0, SPAN]) for (const b of [-SPAN, 0, SPAN]) sum += super.at(x + a, y + b);
    return laid + sum / 9;
  }
  /** and straight out of it there: loose dirt never stands up to a panel like a kerb */
  skin(x: number, y: number): V3 {
    const s = this.marks(x, y, SPAN), up = this.hill(x, y), k = Math.min(1, GIVES / (hyp2(s.x, s.y) || 1));
    return unit3([-s.x * k - up.x, -s.y * k - up.y, 1]);
  }
  /** bodywork moving at `vx`, `vy` through loose dirt at height `z` planes the heaps off, and pushes them along */
  scrape(x: number, y: number, z: number, vx: number, vy: number) {
    const over = z - this.laid(x, y), to = Math.max(0, over);
    if (over >= HEAP) return;
    this.shift(x, y, vx, vy, (h) => (h - to > 0.005 ? (h - to) * SCRAPE : 0));
  }
  /**
   * Bodywork pressed into the ground with an impulse of `push`, N s, while moving over it. The work it does goes into
   * shifting dirt: a landing leaves a dent, a roll a line of them, and a long slide a furrow with a bank at the end.
   */
  gouge(x: number, y: number, vx: number, vy: number, slid: number, down: number, push: number) {
    // lying still it works nothing loose
    const volume = (this.feel.depth * push * (Math.max(0, slid - STILL) * SCOUR + Math.max(0, down - STILL))) / STRENGTH, deep = Math.min(BITE, volume / (BLADE * BLADE * 2));
    if (deep > 1e-5) this.shift(x, y, vx, vy, (h, near, g) => Math.max(0, Math.min(deep * near * g, h + DENT * Math.min(1, this.feel.depth) * g)));
  }
  /** take dirt from around a point, by how high it is there, how near and how soft, and heap it up in front of what took it */
  private shift(x: number, y: number, vx: number, vy: number, take: (h: number, near: number, g: number) => number) {
    const { h, give, nx, ny, cell } = this, out = BLADE + BANKS, v = hyp2(vx, vy), X = vx / (v + 1), Y = vy / (v + 1);
    const i0 = Math.max(1, Math.ceil((x - out - this.x0) / cell)), i1 = Math.min(nx - 2, Math.floor((x + out - this.x0) / cell)), j0 = Math.max(1, Math.ceil((y - out - this.y0) / cell)), j1 = Math.min(ny - 2, Math.floor((y + out - this.y0) / cell));
    if (i0 > i1 || j0 > j1) return;
    this.ready(i0, i1, j0, j1);
    const heaps: number[] = [];
    let moved = 0, sum = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * nx + i, g = give[at], dx = this.x0 + i * cell - x, dy = this.y0 + j * cell - y, d = hyp2(dx, dy);
      if (!g || d >= out) continue;
      if (d < BLADE) { const t = take(h[at], 1 - (d / BLADE) ** 2, g); h[at] -= t; moved += t; continue; }
      const w = (1 - (d - BLADE) / BANKS) * Math.max(0, 1 + (2.5 * (dx * X + dy * Y)) / d) * g * Math.max(0, 1 - h[at] / HEAP);
      if (w > 0) { heaps.push(at, w); sum += w; }
    }
    if (moved < 1e-6) return;
    if (sum) for (let q = 0; q < heaps.length; q += 2) h[heaps[q]] = Math.min(HEAP, h[heaps[q]] + (moved * KEPT * heaps[q + 1]) / sum);
    this.squares(i0, i1, j0, j1, (at) => { this.worked[at] = 1; });
    this.mark(i0, i1, j0, j1);
  }

  private mark(i0: number, i1: number, j0: number, j1: number) {
    for (let j = Math.floor(j0 / TILE); j <= Math.floor(j1 / TILE); j++) for (let i = Math.floor(i0 / TILE); i <= Math.floor(i1 / TILE); i++) this.fresh.add(j * 4096 + i);
  }

  /** the parts of the grid changed since this was last asked, each as its first column and row, and how many of each */
  changes(): [number, number, number, number][] {
    const out = [...this.fresh].map((q): [number, number, number, number] => { const i = (q % 4096) * TILE, j = Math.floor(q / 4096) * TILE; return [i, j, Math.min(TILE, this.nx - i), Math.min(TILE, this.ny - j)]; });
    this.fresh.clear();
    return out;
  }

  /** Press, dig and heap up the ground under one tyre. Returns how hard the dirt it is pushing aside pushes back, N */
  press(t: Tread): number {
    const { h, give, nx, ny, cell } = this, { depth, weight, drag } = this.feel, tons = t.load / 10000, slip = Math.max(0, hyp2(t.spin, t.slide) - SCUFF);
    const most = t.radius * REACH * (1 + Math.max(0, depth - 1) * DEEPER), sink = Math.min(most, SINK * depth * Math.pow(tons, weight)), k = 1 - Math.exp(-(t.moved + slip * t.dt) / SETTLE), dig = DIG * depth * slip * Math.min(2.5, Math.pow(tons, weight / DIRT.weight)) * t.dt;
    // a parked car rocking on its springs does not count
    if (!depth || (t.moved < STILL * t.dt && !slip)) return 0;
    const half = t.width / 2, long = Math.max(0.16, Math.sqrt(2 * t.radius * sink)), out = hyp2(long + BANKS, half + BANKS) + cell;
    const i0 = Math.max(1, Math.ceil((t.x - out - this.x0) / cell)), i1 = Math.min(nx - 2, Math.floor((t.x + out - this.x0) / cell)), j0 = Math.max(1, Math.ceil((t.y - out - this.y0) / cell)), j1 = Math.min(ny - 2, Math.floor((t.y + out - this.y0) / cell));
    if (i0 > i1 || j0 > j1) return 0;
    this.ready(i0, i1, j0, j1);
    // the footprint takes the shape of the round tyre
    // and the dirt just ahead gives way before the tyre is on it
    const lead = Math.sign(t.rolled) * Math.min(LEAD, Math.abs(t.rolled) + cell);
    let pressed = 0, dug = 0;
    let heaps = 0, sum = 0;
    // spun dirt flies out behind the tread, and a tyre going sideways pushes it up ahead of itself
    const back = -t.spin / (Math.abs(t.spin) + 3), ahead = t.slide / (Math.abs(t.slide) + 2);
    const long1 = long + BANKS, half1 = half + BANKS, slack = cell * 0.01;
    for (let j = j0; j <= j1; j++) {
      // the stretch of this row that crosses its footprint and the banks round it
      const Y = this.y0 + j * cell - t.y;
      let from = i0, to = i1;
      if (Math.abs(t.dx) > 0.01) { const m = (-Y * t.dy) / t.dx, w = long1 / Math.abs(t.dx) + slack; from = Math.max(from, Math.ceil((t.x + m - w - this.x0) / cell)); to = Math.min(to, Math.floor((t.x + m + w - this.x0) / cell)); }
      if (Math.abs(t.dy) > 0.01) { const m = (Y * t.dx) / t.dy, w = half1 / Math.abs(t.dy) + slack; from = Math.max(from, Math.ceil((t.x + m - w - this.x0) / cell)); to = Math.min(to, Math.floor((t.x + m + w - this.x0) / cell)); }
      for (let i = from; i <= to; i++) {
        const at = j * nx + i, g = give[at];
        if (!g) continue;
        const X = this.x0 + i * cell - t.x, a = X * t.dx + Y * t.dy, b = Y * t.dx - X * t.dy, u = Math.abs(a) - long, v = Math.abs(b) - half;
        // clear of it altogether
        if (u >= BANKS || v >= BANKS) continue;
        const under = clamp(0.5 - v / cell, 0, 1);
        if (u < 0 && under > 0) {
          const was = h[at], to = -sink * g * under + Math.max(0, a * a - (a * lead > 0 ? lead * lead * 2 : 0)) / (2 * t.radius);
          let now = was > to ? was + (to - was) * k : was;
          pressed += was - now;
          const deep = Math.max(-most * g, now - dig * g * under * (1 - (a / long) ** 2));
          if (deep < now) { dug += now - deep; now = deep; }
          h[at] = now;
        }
        if (under >= 1) { if (u < 0) continue; }
        const side = u < 0 && v > 0 && v < BANKS ? (1 - v / BANKS) * Math.max(0, 1 + 1.6 * ahead * Math.sign(b)) : 0;
        const tail = u >= 0 && u < BANKS && v < BANKS ? (1 - u / BANKS) * Math.max(0, back * Math.sign(a)) * 2 * (v > 0 ? 1 - v / BANKS : 1) : 0;
        const w = (side + tail) * g * Math.max(0, 1 - h[at] / HEAP);
        if (w > 0) { HEAPED[heaps] = at; SHARE[heaps++] = w; sum += w; }
      }
    }
    const moved = pressed + dug;
    if (moved < 1e-7) return 0;
    if (sum > 0) for (let q = 0; q < heaps; q++) h[HEAPED[q]] = Math.min(HEAP, h[HEAPED[q]] + (moved * KEPT * SHARE[q]) / sum);
    // whatever is left standing too steep slides down
    const steep = REPOSE * cell;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) for (let a = j * nx + i, b = a + 1, q = 0; q < 2; q++, b = a + nx) {
      const d = h[a] - h[b], over = Math.abs(d) - steep;
      if (over > 0 && give[a] && give[b]) { const m = Math.sign(d) * over * 0.25; h[a] -= m; h[b] += m; }
    }
    this.squares(i0, i1, j0, j1, (at) => { this.worked[at] = 1; });
    this.mark(i0, i1, j0, j1);
    return t.moved > 1e-4 ? (FIRM * drag * pressed * cell * cell) / Math.max(t.moved, 0.01) : 0;
  }
}
