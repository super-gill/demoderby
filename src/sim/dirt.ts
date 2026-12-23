import { Terrain } from './terrain';
import { V3, unit3 } from './body';
import { clamp } from './vec';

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

/** how deep a tyre carrying 10 kN rolls itself in, m, and how that grows with weight */
const SINK = 0.115, BY_LOAD = 0.7;
/** m a tyre has to move to press the ground most of the way down, and the m/s under which it is standing still and does not sink at all */
const SETTLE = 0.12, STILL = 0.2;
/** m/s that a tyre carrying 10 kN digs down for each m/s its tread slips, and the slip that only scuffs */
const DIG = 0.035, SCUFF = 1.5;
/** no tyre digs deeper than this share of its own radius, so that it can always climb out again */
const REACH = 0.27;
/** highest that loose dirt heaps up, how much of what is pushed out stays as a heap, and how wide that is, m */
const HEAP = 0.15, KEPT = 0.75, BANKS = 0.45;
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
/** cells along the side of the squares it keeps track of */
export const PLOT = 16;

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
  /** the part changed since the renderer last asked: least and most column and row */
  private fresh: [number, number, number, number] | null = null;

  private known: Uint8Array;

  constructor(x0: number, y0: number, nx: number, ny: number, cell: number, private softness: (x: number, y: number) => number) {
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

  /** how soft a square is, worked out when something first drives on it */
  private learn(at: number, i: number, j: number) {
    if (this.known[at]) return;
    this.known[at] = 1;
    for (let b = j * PLOT; b <= Math.min(this.ny - 1, (j + 1) * PLOT); b++) for (let a = i * PLOT; a <= Math.min(this.nx - 1, (i + 1) * PLOT); a++) this.give[b * this.nx + a] = this.softness(this.x0 + a * this.cell, this.y0 + b * this.cell);
  }

  /** is all of it within `r` of here untouched? */
  level(x: number, y: number, r: number) {
    const s = this.cell * PLOT, [w, h] = this.plots;
    for (let j = Math.max(0, Math.floor((y - r - this.y0) / s)); j <= Math.min(h - 1, Math.floor((y + r - this.y0) / s)); j++)
      for (let i = Math.max(0, Math.floor((x - r - this.x0) / s)); i <= Math.min(w - 1, Math.floor((x + r - this.x0) / s)); i++) if (this.worked[j * w + i]) return false;
    return true;
  }

  /**
   * Straight out of the ground as a whole tyre feels it: `ax`, `ay` is the way its axle lies and `slide` how fast it is
   * going sideways, m/s. Loose dirt leans away from a gentle push and packs up against a hard one, so an ordinary corner
   * rides over a rut that catches a truck thrown at it sideways.
   */
  lie(x: number, y: number, width: number, radius: number, ax: number, ay: number, slide: number): V3 {
    const s = this.slope(x, y, Math.max(0.15, width * FEEL)), l = Math.hypot(ax, ay) || 1, X = ax / l, Y = ay / l, most = EASY + (CATCH / radius - EASY) * clamp((Math.abs(slide) - SLOW) / (FAST - SLOW), 0, 1);
    const across = clamp(s.x * X + s.y * Y, -most, most), along = clamp(s.y * X - s.x * Y, -EASY, EASY);
    return unit3([-(across * X - along * Y), -(across * Y + along * X), 1]);
  }

  changes() { const f = this.fresh; this.fresh = null; return f; }

  /** Press, dig and heap up the ground under one tyre. Returns how hard the dirt it is pushing aside pushes back, N */
  press(t: Tread): number {
    const { h, give, nx, ny, cell } = this, tons = t.load / 10000, slip = Math.max(0, Math.hypot(t.spin, t.slide) - SCUFF);
    const most = t.radius * REACH, sink = Math.min(most, SINK * Math.pow(tons, BY_LOAD)), k = 1 - Math.exp(-(t.moved + slip * t.dt) / SETTLE), dig = DIG * slip * Math.min(2.5, tons) * t.dt;
    // a parked car rocking on its springs does not count
    if (t.moved < STILL * t.dt && !slip) return 0;
    const half = t.width / 2, long = Math.max(0.16, Math.sqrt(2 * t.radius * sink)), out = Math.hypot(long + BANKS, half + BANKS) + cell;
    const i0 = Math.max(1, Math.ceil((t.x - out - this.x0) / cell)), i1 = Math.min(nx - 2, Math.floor((t.x + out - this.x0) / cell)), j0 = Math.max(1, Math.ceil((t.y - out - this.y0) / cell)), j1 = Math.min(ny - 2, Math.floor((t.y + out - this.y0) / cell));
    if (i0 > i1 || j0 > j1) return 0;
    this.squares(i0, i1, j0, j1, (at, i, j) => this.learn(at, i, j));
    // the footprint takes the shape of the round tyre
    // and the dirt just ahead gives way before the tyre is on it
    const lead = Math.sign(t.rolled) * Math.min(LEAD, Math.abs(t.rolled) + cell);
    let pressed = 0, dug = 0;
    const heaps: number[] = [];
    let sum = 0;
    // spun dirt flies out behind the tread, and a tyre going sideways pushes it up ahead of itself
    const back = -t.spin / (Math.abs(t.spin) + 3), ahead = t.slide / (Math.abs(t.slide) + 2);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * nx + i, g = give[at];
      if (!g) continue;
      const X = this.x0 + i * cell - t.x, Y = this.y0 + j * cell - t.y, a = X * t.dx + Y * t.dy, b = Y * t.dx - X * t.dy, u = Math.abs(a) - long, v = Math.abs(b) - half;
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
      if (w > 0) { heaps.push(at, w); sum += w; }
    }
    const moved = pressed + dug;
    if (moved < 1e-7) return 0;
    if (sum > 0) for (let q = 0; q < heaps.length; q += 2) h[heaps[q]] = Math.min(HEAP, h[heaps[q]] + (moved * KEPT * heaps[q + 1]) / sum);
    // whatever is left standing too steep slides down
    const steep = REPOSE * cell;
    const slump = (a: number, b: number) => { const d = h[a] - h[b], over = Math.abs(d) - steep; if (over > 0 && give[a] && give[b]) { const m = Math.sign(d) * over * 0.25; h[a] -= m; h[b] += m; } };
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) { const a = j * nx + i; slump(a, a + 1); slump(a, a + nx); }
    this.squares(i0, i1, j0, j1, (at) => { this.worked[at] = 1; });
    const f = this.fresh;
    this.fresh = f ? [Math.min(f[0], i0), Math.max(f[1], i1), Math.min(f[2], j0), Math.max(f[3], j1)] : [i0, i1, j0, j1];
    return t.moved > 1e-4 ? (FIRM * pressed * cell * cell) / Math.max(t.moved, 0.01) : 0;
  }
}
