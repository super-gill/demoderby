import { Arena, Jump, Wall, distToLine, groundAt, profileOf } from '../sim/arena';
import { Car } from '../sim/car';
import { Rng, Vec } from '../sim/vec';
import { SimEvent, World } from '../sim/world';
import { css, mix, rgb, RGB } from './color';
import { Iso } from './iso';

type PKind = 'spark' | 'smoke' | 'steam' | 'fire' | 'dust' | 'debris' | 'glass';
export interface Particle { k: PKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; c: RGB }
interface LoosePanel { x: number; y: number; z: number; vx: number; vy: number; vz: number; ang: number; spin: number; flip: number; flipRate: number; l: number; w: number; col: RGB; rest: number }
interface LooseWheel { x: number; y: number; vx: number; vy: number; z: number; vz: number; ang: number; spin: number }
/** an axle as drawn: hub centre, which way it runs across the truck, which way is up from it, and the truck's own forward */
export interface Axle { o: number[]; L: number[]; U: number[]; F: number[] }
/** drawn suspension state of a monster truck, eased so wheels swing rather than jump */
interface Rig { travel: number[]; tilt: number[]; spin: number[]; rate: number[] }
interface Drawable { key: number; draw: () => void }

export const FLOOR_RES = 12; // px per metre on the floor texture
const MARGIN = 26;

/** smallest convex outline round a set of points */
function hull(pts: Vec[]): Vec[] {
  const ps = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), out: Vec[] = [];
  for (const line of [ps, [...ps].reverse()]) {
    const from = out.length;
    for (const p of line) {
      while (out.length > from + 1) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
  }
  return out;
}

/** Order humps so that none is drawn over one standing in front of it. */
function sortHumps(js: Jump[]): Jump[] {
  const foot = (j: Jump) => {
    const e = j.width / 2 + (j.side ? j.height / j.side : 0), far = (j.flat ?? 0) + j.down;
    return [[-j.up, -e], [-j.up, e], [far, e], [far, -e]].map(([s, t]) => ({ x: j.p.x + j.dir.x * s - j.dir.y * t, y: j.p.y + j.dir.y * s + j.dir.x * t }));
  };
  const feet = js.map(foot);
  const span = (ps: Vec[], x: number, y: number) => { const d = ps.map((p) => p.x * x + p.y * y); return [Math.min(...d), Math.max(...d)]; };
  /** a line between them with `a` on the far side of it */
  const before = (a: number, b: number) => [...js[a] === js[b] ? [] : [js[a].dir, js[b].dir]].some((d) => [[d.x, d.y], [-d.y, d.x]].some(([x, y]) => {
    if (x + y < 0) { x = -x; y = -y; }
    return x + y > 0.05 && span(feet[a], x, y)[1] <= span(feet[b], x, y)[0] + 0.01;
  }));
  const left = js.map((_, i) => i).sort((a, b) => js[a].p.x + js[a].p.y - js[b].p.x - js[b].p.y), out: Jump[] = [];
  while (left.length) {
    // the first with nothing still waiting that has to go before it
    const k = Math.max(0, left.findIndex((a) => !left.some((b) => b !== a && before(b, a) && !before(a, b))));
    out.push(js[left.splice(k, 1)[0]]);
  }
  return out;
}

/** how thick the walls are drawn, m */
export const WALL_DEEP = 0.7;
/** a short length of wall: its outline, and which of its four sides can be seen */
export interface Block extends Wall { pts: Vec[]; open: boolean[] }

export class Renderer {
  ctx: CanvasRenderingContext2D;
  iso = new Iso();
  cam = { x: 0, y: 0 };
  followId = -1;
  shake = 0;
  zoomMul = 1;
  protected parts: Particle[] = [];
  protected loose: LooseWheel[] = [];
  protected panels: LoosePanel[] = [];
  protected floor!: HTMLCanvasElement;
  protected fctx!: CanvasRenderingContext2D;
  protected fb = { minX: 0, minY: 0 };
  protected wallChunks: Block[] = [];
  protected prevWheels = new Map<number, Vec[]>();
  protected crowd: { x: number; y: number; z: number; c: string; ph: number }[] = [];
  protected stands: { pts: Vec[]; z0: number; z1: number; tier: number; key: number }[] = [];
  protected excitement = 0;
  protected rigs = new Map<number, Rig>();
  protected frameDt = 0;
  /** drawing something that may be lying at any angle, so faces are hidden by the camera's exact direction */
  protected anyWayUp = false;
  protected arena!: Arena;
  /** humps in drawing order, far to near, and the faces of each that can be seen */
  protected humps: Jump[] = [];
  protected faces = new WeakMap<Jump, { q: number[][]; w: number[][]; g: [number, number]; kind: 'top' | 'side' | 'wall'; f: number }[]>();

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const d = Math.min(devicePixelRatio || 1, 2);
    this.iso.dpr = d;
    this.iso.W = innerWidth;
    this.iso.H = innerHeight;
    this.canvas.width = innerWidth * d;
    this.canvas.height = innerHeight * d;
    this.canvas.style.width = innerWidth + 'px';
    this.canvas.style.height = innerHeight + 'px';
  }

  setArena(arena: Arena) {
    this.arena = arena;
    this.parts = [];
    this.loose = [];
    this.panels = [];
    this.prevWheels.clear();
    this.rigs.clear();
    this.humps = sortHumps(arena.jumps ?? []);
    this.buildFloor(arena);
    // chunk walls so depth sorting works for long straights
    this.wallChunks = [];
    const same = (p: Vec, q: Vec) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01;
    // where two lengths of wall meet at an angle their backs are cut to the same corner, so there is no gap or overlap
    const back = (w: Wall, o: Wall | undefined, p: Vec) => {
      const k = o ? WALL_DEEP / Math.max(0.3, 1 + w.n.x * o.n.x + w.n.y * o.n.y) : WALL_DEEP;
      return { x: p.x - (w.n.x + (o ? o.n.x : 0)) * k, y: p.y - (w.n.y + (o ? o.n.y : 0)) * k };
    };
    const lerp = (p: Vec, q: Vec, t: number) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    for (const w of arena.walls) {
      const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const before = arena.walls.find((o) => o !== w && same(o.b, w.a)), after = arena.walls.find((o) => o !== w && same(o.a, w.b));
      const ba = back(w, before, w.a), bb = back(w, after, w.b);
      const n = Math.max(1, Math.ceil(l / 3.5));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const a = lerp(w.a, w.b, t0), b = lerp(w.a, w.b, t1);
        this.wallChunks.push({
          ...w, a, b, pts: [a, b, lerp(ba, bb, t1), lerp(ba, bb, t0)],
          // ends that butt up against the next block are never seen
          open: [true, i === n - 1 && !after, true, i === 0 && !before],
        });
      }
    }
    this.wallChunks.sort((p, q) => p.a.x + p.b.x + p.a.y + p.b.y - (q.a.x + q.b.x + q.a.y + q.b.y));
    // grandstands behind the far fences only, so they never hide the action
    this.stands = [];
    this.crowd = [];
    const rng = new Rng(99);
    const shirts = ['#d8d2c4', '#c33', '#36c', '#ec3', '#3a3', '#222', '#f80', '#a4c', '#eee'];
    for (const w of arena.walls) {
      if (!w.outer || w.n.x + w.n.y < 0.25) continue;
      for (let tier = 0; tier < (arena.tiers ?? 4); tier++) {
        const d0 = 2.2 + tier * 2.4, d1 = d0 + 2.4;
        const pts = [
          { x: w.a.x - w.n.x * d0, y: w.a.y - w.n.y * d0 }, { x: w.b.x - w.n.x * d0, y: w.b.y - w.n.y * d0 },
          { x: w.b.x - w.n.x * d1, y: w.b.y - w.n.y * d1 }, { x: w.a.x - w.n.x * d1, y: w.a.y - w.n.y * d1 },
        ];
        const z1 = 0.9 + tier * 0.9;
        this.stands.push({ pts, z0: 0, z1, tier, key: (pts[0].x + pts[1].x + pts[0].y + pts[1].y) / 2 });
        const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
        const count = Math.floor(len * 1.3);
        for (let i = 0; i < count; i++) {
          if (rng.next() < 0.25) continue;
          const t = rng.next(), dd = d0 + 0.5 + rng.next() * 1.4;
          this.crowd.push({ x: w.a.x + (w.b.x - w.a.x) * t - w.n.x * dd, y: w.a.y + (w.b.y - w.a.y) * t - w.n.y * dd, z: z1, c: rng.pick(shirts), ph: rng.next() * 6.28 });
        }
      }
    }
    // back tiers first, then by depth, so the bowl of seating reads as one solid ring
    this.stands.sort((a, b) => b.tier - a.tier || a.key - b.key);
    this.crowd.sort((a, b) => b.z - a.z || a.x + a.y - (b.x + b.y));
  }

  protected buildFloor(a: Arena) {
    const b = a.bounds;
    const minX = b.minX - MARGIN, minY = b.minY - MARGIN;
    const w = (b.maxX - b.minX + MARGIN * 2) * FLOOR_RES, h = (b.maxY - b.minY + MARGIN * 2) * FLOOR_RES;
    this.fb = { minX, minY };
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    this.floor = c; this.fctx = g;
    const rng = new Rng(7);
    g.fillStyle = '#2f3428';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `rgba(${rng.int(30, 70)},${rng.int(40, 70)},${rng.int(25, 45)},0.35)`;
      g.fillRect(rng.next() * w, rng.next() * h, 6 + rng.next() * 20, 6 + rng.next() * 20);
    }
    g.setTransform(FLOOR_RES, 0, 0, FLOOR_RES, -minX * FLOOR_RES, -minY * FLOOR_RES);
    // concrete apron
    g.beginPath();
    a.floor.forEach((p, i) => {
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1;
      const q = { x: p.x + (dx / l) * 9, y: p.y + (dy / l) * 9 };
      i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y);
    });
    g.closePath();
    g.fillStyle = '#5b5852';
    g.fill();
    const base = rgb(a.floorColor);
    g.beginPath();
    a.floor.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    if (a.centerline && a.trackWidth) {
      // race track: grass infield, dirt band between the two edges
      g.fillStyle = '#4d5c33';
      g.fill();
      for (let i = 0; i < 3000; i++) {
        g.fillStyle = `rgba(${rng.int(50, 90)},${rng.int(70, 100)},${rng.int(30, 50)},0.35)`;
        g.fillRect(b.minX + rng.next() * (b.maxX - b.minX), b.minY + rng.next() * (b.maxY - b.minY), 0.6 + rng.next(), 0.6 + rng.next());
      }
      // the dirt band is the centre line stroked at track width (works where the track crosses itself)
      const line = a.centerline;
      const band = new Path2D();
      line.forEach((p, i) => (i ? band.lineTo(p.x, p.y) : band.moveTo(p.x, p.y)));
      band.closePath();
      g.lineJoin = 'round';
      g.lineWidth = a.trackWidth + 1.2;
      g.strokeStyle = css(base);
      g.stroke(band);
      for (const [i0, i1] of a.tarmac ?? []) {
        const seg = new Path2D();
        const n = line.length;
        for (let k = 0, i = i0; k <= (i1 - i0 + n) % n; k++, i = (i + 1) % n) (k ? seg.lineTo(line[i].x, line[i].y) : seg.moveTo(line[i].x, line[i].y));
        g.lineCap = 'butt';
        g.lineWidth = a.trackWidth + 0.4;
        g.strokeStyle = '#4a4a4c';
        g.stroke(seg);
      }
      g.save();

    } else {
      g.fillStyle = css(base);
      g.fill();
      g.save();
      g.clip();
    }
    const n0 = a.centerline?.length ?? 1;
    const tarIdx = (i: number) => !!a.tarmac?.some(([p, q]) => (p <= q ? i >= p && i <= q : i >= p || i <= q));
    const surf = a.centerline ? (x: number, y: number) => { const r = distToLine(a.centerline!, { x, y }); return r.d >= a.trackWidth! / 2 ? 0 : tarIdx(r.idx % n0) ? 2 : 1; } : () => 1;
    const asphalt: RGB = [74, 74, 76];
    for (let i = 0; i < 9000; i++) {
      const x = b.minX + rng.next() * (b.maxX - b.minX), y = b.minY + rng.next() * (b.maxY - b.minY);
      const k = surf(x, y);
      if (!k) continue;
      const f = 0.75 + rng.next() * 0.45;
      g.fillStyle = css(k === 2 ? asphalt : base, k === 2 ? 0.85 + rng.next() * 0.2 : f, k === 2 ? 0.25 : 0.35);
      const r = 0.1 + rng.next() * 0.9;
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rng.next()), rng.next() * 3, 0, 6.29); g.fill();
    }
    // old ruts
    g.lineWidth = 0.35;
    for (let i = 0; i < (a.centerline ? 0 : 40); i++) {
      g.strokeStyle = css(base, 0.6, 0.18);
      const cx = b.minX + rng.next() * (b.maxX - b.minX), cy = b.minY + rng.next() * (b.maxY - b.minY);
      const r = 5 + rng.next() * 20, a0 = rng.next() * 6.28;
      g.beginPath(); g.arc(cx, cy, r, a0, a0 + 1 + rng.next() * 2); g.stroke();
    }
    if (a.centerline && a.trackWidth) {
      // start / finish line
      const p0 = a.centerline[0], p1 = a.centerline[1];
      const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      g.save();
      g.translate(p0.x, p0.y); g.rotate(ang);
      for (let k = 0; k < 16; k++) for (let r = 0; r < 2; r++) {
        g.fillStyle = (k + r) % 2 ? 'rgba(20,20,20,0.6)' : 'rgba(240,235,220,0.7)';
        g.fillRect(r * 0.9, -a.trackWidth / 2 + k * (a.trackWidth / 16), 0.9, a.trackWidth / 16);
      }
      g.restore();
      g.restore();
      return;
    }
    for (const { p, r } of a.pads ?? []) {
      g.strokeStyle = 'rgba(240,235,220,0.35)';
      g.lineWidth = 0.5;
      g.beginPath(); g.arc(p.x, p.y, r, 0, 6.29); g.stroke();
      g.fillStyle = css(base, 0.8, 0.5);
      g.beginPath(); g.arc(p.x, p.y, r * 0.75, 0, 6.29); g.arc(p.x, p.y, r * 0.45, 0, 6.29, true); g.fill();
    }
    for (const { a: p, b: q } of a.lines ?? []) {
      const l = Math.hypot(q.x - p.x, q.y - p.y), n = Math.round(l / 0.9);
      g.save();
      g.translate(p.x, p.y); g.rotate(Math.atan2(q.y - p.y, q.x - p.x));
      for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) {
        g.fillStyle = (k + r) % 2 ? 'rgba(20,20,20,0.6)' : 'rgba(240,235,220,0.7)';
        g.fillRect((k * l) / n, r * 0.9 - 0.9, l / n, 0.9);
      }
      g.restore();
    }
    if (a.pads) { g.restore(); return; }
    // painted centre logo
    g.strokeStyle = 'rgba(240,235,220,0.25)';
    g.lineWidth = 0.6;
    g.beginPath(); g.arc(0, 0, 7, 0, 6.29); g.stroke();
    g.fillStyle = 'rgba(240,235,220,0.22)';
    g.font = 'bold 4px Impact, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(a.id === 'yard' ? 'TEST' : 'DERBY', 0, 0.2);
    g.restore();
  }

  /** stamp something onto the permanent floor layer (skids, oil, debris) */
  protected stamp(fn: (g: CanvasRenderingContext2D) => void) {
    const g = this.fctx;
    g.setTransform(FLOOR_RES, 0, 0, FLOOR_RES, -this.fb.minX * FLOOR_RES, -this.fb.minY * FLOOR_RES);
    fn(g);
  }

  /** a length of tyre mark or scrape; `ramp` when it is up on a hump rather than on the flat floor */
  protected skid(a: Vec, b: Vec, width: number, c: RGB, alpha: number, ramp: boolean) {
    if (ramp) return; // humps are drawn over the floor here
    this.stamp((g) => {
      g.lineCap = 'round'; g.strokeStyle = css(c, 1, alpha); g.lineWidth = width;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    });
  }
  /** a round stain */
  protected blot(p: Vec, r: number, c: RGB, alpha: number) {
    this.stamp((g) => { g.fillStyle = css(c, 1, alpha); g.beginPath(); g.arc(p.x, p.y, r, 0, 6.29); g.fill(); });
  }
  /** a flake of paint or glass left lying */
  protected chip(p: Vec, size: number, c: RGB) {
    this.stamp((g) => { g.fillStyle = css(c, 0.7, 0.8); g.fillRect(p.x - size / 2, p.y - size / 2, size, size * 0.7); });
  }

  protected emit(k: PKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: RGB) {
    if (this.parts.length > 1800) this.parts.shift();
    this.parts.push({ k, x, y, z, vx, vy, vz, life, max: life, size, c });
  }

  handleEvents(world: World, events: SimEvent[], playerId: number) {
    const me = world.car(playerId);
    for (const e of events) {
      if (e.t === 'impact') {
        const s = e.s * e.loud;
        const n = Math.min(40, Math.floor(s * 2));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, sp = 3 + Math.random() * s * 0.9;
          this.emit('spark', e.x, e.y, 0.5 + Math.random() * 0.4, Math.cos(a) * sp, Math.sin(a) * sp, 1 + Math.random() * 4, 0.25 + Math.random() * 0.3, 1, [255, 210, 90]);
        }
        if (s > 6) {
          const cars = [world.car(e.a), e.b >= 0 ? world.car(e.b) : undefined].filter(Boolean) as Car[];
          for (const c of cars) {
            const k = Math.min(10, Math.floor((s - 5) / 1.5));
            for (let i = 0; i < k; i++) {
              const a = Math.random() * 6.28, sp = 1 + Math.random() * 5;
              this.emit(Math.random() < 0.4 ? 'glass' : 'debris', e.x, e.y, 0.7, Math.cos(a) * sp + c.vel.x * 0.4, Math.sin(a) * sp + c.vel.y * 0.4, 2 + Math.random() * 4, 6, 0.15 + Math.random() * 0.25, Math.random() < 0.4 ? [190, 225, 235] : rgb(c.color));
            }
            for (let i = 0; i < 4; i++) this.emit('dust', e.x, e.y, 0.3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.6, 1.2, 1.2, [150, 125, 95]);
          }
          this.excitement = Math.min(1, this.excitement + s / 30);
        }
        if (me && (e.a === playerId || e.b === playerId)) this.shake = Math.max(this.shake, Math.min(22, s * 0.9));
        else if (me) {
          const d = Math.hypot(e.x - me.pos.x, e.y - me.pos.y);
          this.shake = Math.max(this.shake, Math.min(8, (s * 6) / (d + 4)));
        }
      } else if (e.t === 'scrape') {
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * 6.28;
          this.emit('spark', e.x, e.y, 0.4, Math.cos(a) * 4, Math.sin(a) * 4, 2, 0.2, 1, [255, 200, 80]);
        }
      } else if (e.t === 'wheeloff') {
        const c = world.car(e.car);
        if (!c) continue;
        const wl = c.wheelLocal(e.i);
        const p = c.toWorld(wl.x, wl.y * 1.3);
        const r = c.right, side = e.i % 2 === 0 ? -1 : 1;
        this.loose.push({ x: p.x, y: p.y, vx: c.vel.x * 0.8 + r.x * side * 4, vy: c.vel.y * 0.8 + r.y * side * 4, z: 0.4, vz: 4, ang: c.angle, spin: (Math.random() - 0.5) * 8 });
        if (this.loose.length > 30) this.loose.shift();
      } else if (e.t === 'panel') {
        const c = world.car(e.car);
        if (!c) continue;
        const m = c.model, hl = m.length / 2, hw = m.width / 2;
        const cf = m.cabinFront, cr = m.cabinRear;
        const spec: Record<string, [number, number, number, number]> = {
          bonnet: [(cf + hl) / 2, 0, hl - cf, hw * 2 - 0.3], boot: [(cr - hl) / 2, 0, Math.max(0.5, cr + hl), hw * 2 - 0.3],
          wingL: [hl - 0.7, -hw, 0.95, 0.45], wingR: [hl - 0.7, hw, 0.95, 0.45],
          doorL: [(cf + cr) / 2 + 0.2, -hw, 1.1, 0.6], doorR: [(cf + cr) / 2 + 0.2, hw, 1.1, 0.6],
          bumperF: [hl, 0, 0.22, hw * 2 - 0.2], bumperR: [-hl, 0, 0.22, hw * 2 - 0.2],
        };
        const [lx, ly, l, w] = spec[e.panel];
        const p = c.toWorld(lx, ly);
        const ox = p.x - c.pos.x, oy = p.y - c.pos.y, ol = Math.hypot(ox, oy) || 1;
        const bumper = e.panel.startsWith('bumper');
        const col: RGB = bumper ? (m.bumper === 'chrome' ? [196, 196, 200] : [50, 50, 54]) : rgb(c.color);
        this.panels.push({ x: p.x, y: p.y, z: m.rideHeight + m.bodyHeight * 0.7, vx: c.vel.x * 0.7 + (ox / ol) * 3, vy: c.vel.y * 0.7 + (oy / ol) * 3, vz: 3 + Math.random() * 2,
          ang: c.angle, spin: (Math.random() - 0.5) * 6, flip: 0, flipRate: (Math.random() - 0.5) * 14, l, w, col, rest: 0 });
        if (this.panels.length > 40) this.panels.shift();
        for (let i = 0; i < 6; i++) this.emit('debris', p.x, p.y, 0.8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 3, 0.7, 0.8, col);
      } else if (e.t === 'crush') {
        // metal folding under a wheel: glass, paint flakes, dust squeezed out sideways
        const c = world.car(e.car);
        if (!c) continue;
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * 6.28, sp = 2 + Math.random() * 4;
          this.emit(i < 3 ? 'glass' : 'debris', e.x, e.y, 0.8, Math.cos(a) * sp, Math.sin(a) * sp, 1 + Math.random() * 3, 6, 0.12 + Math.random() * 0.2, i < 3 ? [190, 225, 235] : rgb(c.color));
        }
        for (let i = 0; i < 3; i++) this.emit('dust', e.x, e.y, 0.2, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 0.5, 1, 1, [150, 125, 95]);
        this.excitement = Math.min(1, this.excitement + 0.12);
        if (e.by === playerId || e.car === playerId) this.shake = Math.max(this.shake, Math.min(9, 2 + e.s));
      } else if (e.t === 'land') {
        for (let i = 0; i < 26 * e.loud * e.loud; i++) {
          const a = Math.random() * 6.28, sp = (2 + Math.random() * 5) * (0.4 + 0.6 * e.loud);
          this.emit('dust', e.x + Math.cos(a) * 1.8, e.y + Math.sin(a) * 1.8, 0.2 + groundAt(this.arena, e), Math.cos(a) * sp, Math.sin(a) * sp, 0.8, 1.3, 1.5, [150, 120, 90]);
        }
        this.excitement = Math.min(1, this.excitement + e.air * 0.6);
        if (e.car === playerId) this.shake = Math.max(this.shake, Math.min(18, e.s * 2.2) * e.loud);
      } else if (e.t === 'flat') this.excitement = 1;
      else if (e.t === 'wreck') {
        const c = world.car(e.car);
        if (!c) continue;
        for (let i = 0; i < 30; i++) this.emit('smoke', c.pos.x, c.pos.y, 1, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 1.5, 3, 1.5, [40, 38, 36]);
        this.excitement = 1;
      }
    }
  }

  /** Per-frame continuous effects: skids, smoke, steam, fire, leaks. */
  protected carEffects(c: Car, dt: number) {
    const prev = this.prevWheels.get(c.id);
    const cur = c.wheels.map((w) => ({ x: w.x, y: w.y }));
    const d = c.damage;
    if (prev) {
      for (let i = 0; i < 4; i++) {
        const w = c.wheels[i];
        const off = d.wheelOff[i];
        const mark = Math.max(w.slip * 0.6, w.spin);
        const up = c.mon ? c.mon.wz[i] : 0;
        if ((mark > 0.12 || off) && c.speed > 1 && !(up > 0.1 && up - groundAt(this.arena, w) > 0.1))
          this.skid(prev[i], cur[i], off ? 0.12 : c.mon ? 0.8 : 0.28, off ? [200, 190, 170] : [35, 25, 15], off ? 0.35 : Math.min(0.32, mark * 0.3), up > 0.1);
      }
      for (let i = 0; i < 4; i++) {
        const w = c.wheels[i];
        if ((w.slip > 0.4 || w.spin > 0.3) && Math.random() < 0.35 * Math.min(1.5, w.slip + w.spin) && c.speed > 3)
          this.emit('dust', w.x, w.y, 0.2 + (c.mon ? c.mon.wz[i] : c.z), -c.vel.x * 0.1 + (Math.random() - 0.5), -c.vel.y * 0.1 + (Math.random() - 0.5), 0.8, 1 + Math.random(), 0.7, [150, 120, 90]);
        if (d.wheelOff[i] && c.speed > 3 && Math.random() < 0.6)
          this.emit('spark', w.x, w.y, 0.05, -c.vel.x * 0.3 + (Math.random() - 0.5) * 3, -c.vel.y * 0.3 + (Math.random() - 0.5) * 3, 1.5, 0.2, 1, [255, 210, 120]);
      }
    }
    this.prevWheels.set(c.id, cur);

    const front = c.toWorld(c.halfL * 0.65, 0);
    const rear = c.toWorld(-c.halfL * 0.7, 0);
    if (c.wrecked) {
      if (Math.random() < dt * 12) this.emit('smoke', front.x, front.y, 1, (Math.random() - 0.5), (Math.random() - 0.5), 1.8, 3.5, 1.2, [35, 33, 32]);
      return;
    }
    if (d.engine < 0.6 && Math.random() < dt * (0.6 - d.engine) * 25)
      this.emit('smoke', front.x, front.y, 0.9, (Math.random() - 0.5), (Math.random() - 0.5), 1.4, 2.5, 0.7, d.engine < 0.3 ? [30, 30, 30] : [80, 80, 80]);
    if ((d.temp > 114 || d.radiator < 0.55) && Math.random() < dt * (d.temp > 114 ? 30 : 10))
      this.emit('steam', front.x, front.y, 1.0, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, 2.2, 1.2, 0.5, [235, 240, 245]);
    if (d.fire > 0) {
      for (let i = 0; i < 2; i++) this.emit('fire', rear.x + (Math.random() - 0.5), rear.y + (Math.random() - 0.5), 0.9, (Math.random() - 0.5), (Math.random() - 0.5), 2.5, 0.5, 0.6, [255, 140, 30]);
      if (Math.random() < dt * 15) this.emit('smoke', rear.x, rear.y, 1.4, 0, 0, 1.8, 3, 1, [25, 25, 25]);
    }
    if (d.radiator < 0.75 && d.coolant > 0.02 && Math.random() < dt * 4)
      this.blot(front, 0.25 + Math.random() * 0.3, [40, 70, 40], 0.25);
  }

  /** move the camera on and let every car leave its marks, smoke and dust */
  protected advance(world: World, dt: number) {
    const iso = this.iso;
    this.frameDt = dt;
    const follow = world.car(this.followId) ?? world.cars[0];
    // camera
    const baseZoom = Math.max(14, Math.min(40, Math.min(iso.W, iso.H) / 34)) * this.zoomMul * (follow?.mon ? 0.86 : 1);
    iso.zm += (baseZoom - iso.zm) * Math.min(1, dt * 4);
    if (follow) {
      const tx = follow.pos.x + follow.vel.x * 0.35, ty = follow.pos.y + follow.vel.y * 0.35;
      const k = Math.min(1, dt * 4);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
    }
    this.shake = Math.max(0, this.shake - dt * 40);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    iso.setCamera(this.cam.x, this.cam.y, sx, sy);
    this.excitement = Math.max(0, this.excitement - dt * 0.4);

    for (const c of world.cars) this.carEffects(c, dt);
  }

  render(world: World, dt: number, time: number) {
    const ctx = this.ctx, iso = this.iso;
    this.advance(world, dt);

    iso.screen(ctx);
    ctx.fillStyle = '#1c201a';
    ctx.fillRect(0, 0, iso.W, iso.H);

    iso.plane(ctx, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.floor, this.fb.minX, this.fb.minY, this.floor.width / FLOOR_RES, this.floor.height / FLOOR_RES);

    // settled debris
    for (const p of this.parts) if ((p.k === 'debris' || p.k === 'glass') && p.z <= 0.02) {
      ctx.fillStyle = css(p.c, 0.8);
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.7);
    }
    // shadows fall on the flat floor first; ramps then cover that, and carry their own
    this.carShadows(world.cars);

    // stands
    iso.screen(ctx);
    let ci = 0;
    for (let i = 0; i < this.stands.length; i++) {
      const s = this.stands[i];
      if (this.crosses(s.pts, s.z1)) this.prism(s.pts, s.z0, s.z1, rgb('#5d5f66'), rgb('#74767d'));
      const next = this.stands[i + 1];
      if (next && next.tier === s.tier) continue;
      // crowd for the tier just finished
      for (; ci < this.crowd.length && this.crowd[ci].z >= s.z1 - 0.01; ci++) {
        const p = this.crowd[ci];
      const bob = this.excitement > 0.1 ? Math.max(0, Math.sin(time * 14 + p.ph)) * this.excitement * 0.35 : 0;
      const x = iso.px(p.x, p.y), y = iso.py(p.x, p.y, p.z + bob);
      if (x < -20 || x > iso.W + 20 || y < -20 || y > iso.H + 40) continue;
      const s = iso.zm * 0.32;
      ctx.fillStyle = p.c;
      ctx.fillRect(x - s / 2, y - s * 1.6, s, s * 1.3);
      ctx.fillStyle = '#d9b38c';
      ctx.fillRect(x - s / 3, y - s * 2.3, s * 0.66, s * 0.66);
      }
    }

    // a fence round the far side is behind everything inside it, tall humps included
    const ringed = !this.arena.centerline;
    const far = (w: Block) => ringed && w.outer && w.n.x + w.n.y > 0;
    for (const w of this.wallChunks) if (far(w)) this.drawWall(w);
    for (const j of this.humps) { this.drawJump(j); this.rampShadows(j, world); }
    iso.screen(ctx);

    // sorted scene
    const list: Drawable[] = [];
    for (const w of this.wallChunks) {
      if (far(w)) continue;
      list.push({ key: (w.a.x + w.b.x) / 2 + (w.a.y + w.b.y) / 2 - 0.3, draw: () => this.drawWall(w) });
    }
    for (const p of this.arena.posts) list.push({ key: p.p.x + p.p.y, draw: () => this.drawPost(p.p, p.r, p.kind) });
    for (const c of world.cars) if (this.near(c.pos.x, c.pos.y, 9 + c.z)) list.push({ key: c.mon ? this.monsterKey(c, world) : c.pos.x + c.pos.y, draw: () => this.behindRamps(c.corners(), c.z + 4.5, () => this.drawCar(c, time)) });
    for (const w of this.loose) {
      this.updateLoose(w, dt);
      list.push({ key: w.x + w.y, draw: () => this.drawLooseWheel(w) });
    }
    for (const p of this.panels) {
      this.updatePanel(p, dt);
      list.push({ key: p.x + p.y - 0.2, draw: () => this.drawPanel(p) });
    }
    list.sort((a, b) => a.key - b.key);
    for (const d of list) d.draw();

    this.updateParticles(dt);
    this.drawParticles();
  }

  /** Extruded convex-ish polygon. pts in world coords. `open` marks which sides can be seen at all. */
  protected prism(pts: Vec[], z0: number, z1: number, side: RGB, top: RGB, alpha = 1, open?: boolean[]) {
    const ctx = this.ctx, iso = this.iso;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length; cy /= pts.length;
    const faces: { k: number; i: number; s: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      if (open && !open[i]) continue;
      const a = pts[i], b = pts[(i + 1) % pts.length];
      let nx = b.y - a.y, ny = -(b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      if (nx + ny > 0) faces.push({ k: mx + my, i, s: 0.66 + 0.22 * (nx - ny) / 1.414 });
    }
    faces.sort((a, b) => a.k - b.k);
    for (const f of faces) {
      const a = pts[f.i], b = pts[(f.i + 1) % pts.length];
      ctx.fillStyle = css(side, f.s, alpha);
      ctx.beginPath();
      ctx.moveTo(iso.px(a.x, a.y), iso.py(a.x, a.y, z0));
      ctx.lineTo(iso.px(b.x, b.y), iso.py(b.x, b.y, z0));
      ctx.lineTo(iso.px(b.x, b.y), iso.py(b.x, b.y, z1));
      ctx.lineTo(iso.px(a.x, a.y), iso.py(a.x, a.y, z1));
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = css(top, 1, alpha);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(iso.px(p.x, p.y), iso.py(p.x, p.y, z1)) : ctx.moveTo(iso.px(p.x, p.y), iso.py(p.x, p.y, z1))));
    ctx.closePath();
    ctx.fill();
  }

  protected drawWall(w: Block) {
    const near = w.n.x + w.n.y < -0.3; // fence between camera and arena: draw it lighter so cars stay readable
    const c = rgb(w.color);
    this.prism(w.pts, 0, w.height, c, mix(c, [255, 255, 255], 0.15), near ? 0.85 : 1, w.open);
  }

  protected drawPost(p: Vec, r: number, kind: 'tyres' | 'pillar') {
    const oct = (rad: number) => Array.from({ length: 8 }, (_, i) => ({ x: p.x + Math.cos((i / 8) * 6.283) * rad, y: p.y + Math.sin((i / 8) * 6.283) * rad }));
    if (kind === 'tyres') {
      for (let i = 0; i < 4; i++) this.prism(oct(r), i * 0.28, i * 0.28 + 0.26, [28, 28, 30], [45, 45, 48]);
      const ctx = this.ctx, iso = this.iso;
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.ellipse(iso.px(p.x, p.y), iso.py(p.x, p.y, 1.1), r * 0.5 * iso.zm * 0.7, r * 0.25 * iso.zm * 0.7, 0, 0, 6.29);
      ctx.fill();
    } else {
      this.prism(oct(r), 0, 2.2, [170, 165, 155], [200, 195, 185]);
      this.prism(oct(r * 1.01), 1.2, 1.6, [200, 160, 20], [220, 180, 30]);
    }
  }

  protected updateLoose(w: LooseWheel, dt: number) {
    w.vz -= 18 * dt;
    w.z += w.vz * dt;
    if (w.z < 0) { w.z = 0; w.vz = -w.vz * 0.35; }
    const f = Math.max(0, 1 - dt * 0.8);
    w.vx *= f; w.vy *= f;
    const nx = w.x + w.vx * dt, ny = w.y + w.vy * dt;
    if (!this.arena.inside({ x: nx, y: ny }, 0.4)) { w.vx *= -0.4; w.vy *= -0.4; }
    else { w.x = nx; w.y = ny; }
    w.ang += w.spin * dt * Math.min(1, Math.hypot(w.vx, w.vy) / 3);
  }

  /** a point on or above a hump, from its own along/across/up */
  protected static onHump(j: Jump, s: number, t: number, z: number) {
    return [j.p.x + j.dir.x * s - j.dir.y * t, j.p.y + j.dir.y * s + j.dir.x * t, z];
  }

  /**
   * The faces of a hump turned towards the camera, far ones first. `q` runs along/across/up.
   * A sloped side is one more face per band; a sheer side is an upright wall.
   */
  protected humpFaces(j: Jump) {
    let out = this.faces.get(j);
    if (out) return out;
    const pr = profileOf(j), hw = j.width / 2, k = j.side, cam = 0.862;
    const along = j.dir.x + j.dir.y, across = j.dir.x - j.dir.y;
    const bands: { i: number; q: number[][]; g: [number, number]; kind: 'top' | 'side' | 'wall'; f: number }[] = [];
    out = [];
    for (let i = 0; i < pr.length - 1; i++) {
      const [s0, z0] = pr[i], [s1, z1] = pr[i + 1], rise = (z1 - z0) / (s1 - s0);
      const add = (q: number[][], gs: number, gt: number, kind: 'top' | 'side') => {
        if (cam - gs * along - gt * across <= 0) return; // turned away
        // gradient in world directions, and the light on it
        const gx = gs * j.dir.x - gt * j.dir.y, gy = gs * j.dir.y + gt * j.dir.x, l = Math.hypot(gx, gy, 1);
        bands.push({ i, q, g: [gx, gy], kind, f: Renderer.shadeN(-gx / l, -gy / l, 1 / l) });
      };
      add([[s0, -hw, z0], [s1, -hw, z1], [s1, hw, z1], [s0, hw, z0]], rise, 0, 'top');
      for (const e of [-1, 1]) {
        if (k) add([[s0, e * hw, z0], [s1, e * hw, z1], [s1, e * (hw + z1 / k), 0], [s0, e * (hw + z0 / k), 0]], rise, -e * k, 'side');
        else if (across * e > 0) bands.push({ i, q: [[s0, e * hw, 0], [s0, e * hw, z0], [s1, e * hw, z1], [s1, e * hw, 0]], g: [0, 0], kind: 'wall', f: 0.6 });
      }
    }
    const depth = (b: (typeof bands)[0]) => b.q.reduce((n, p) => n + p[0] * along + p[1] * across, 0);
    bands.sort((p, q) => depth(p) - depth(q));
    for (const b of bands) out.push({ ...b, w: b.q.map(([s, t, z]) => Renderer.onHump(j, s, t, z)) });
    this.faces.set(j, out);
    return out;
  }

  /** a dirt hump: run-up, crest, landing slope, and banked or sheer sides */
  protected drawJump(j: Jump) {
    const iso = this.iso, ctx = this.ctx;
    if (!this.onScreen(j)) return;
    const dirt = rgb(this.arena.floorColor), hw = j.width / 2, two = (j.flat ?? 0) > 0 && j.down > j.up * 0.6;
    for (const b of this.humpFaces(j)) {
      const col = b.kind === 'wall' ? mix(dirt, [0, 0, 0], 0.1) : b.kind === 'side' ? mix(dirt, [40, 26, 14], 0.16) : mix(dirt, [255, 236, 200], j.side ? 0.12 : 0.26);
      ctx.strokeStyle = css(col, b.f);
      ctx.lineWidth = 0.8;
      this.polyFill(b.w, col, b.f);
      ctx.stroke();
      if (b.kind !== 'top') continue;
      // packed tracks where trucks have run up it
      const at = (u: number, t: number) => { const [p, q] = [b.q[0], b.q[1]]; return Renderer.onHump(j, p[0] + (q[0] - p[0]) * u, t, p[2] + (q[2] - p[2]) * u); };
      for (const t of [-1.2, 1.2]) this.polyFill([at(0, t - 0.5), at(1, t - 0.5), at(1, t + 0.5), at(0, t + 0.5)], mix(col, [50, 34, 20], 0.22), b.f);
      // hazard stripes along each lip that gets launched from
      const lips: [number, number][] = [];
      if (b.q[1][0] === 0) lips.push([1 - Math.min(0.9, 0.9 / (b.q[1][0] - b.q[0][0])), 1]);
      if (two && b.q[0][0] === j.flat) lips.push([0, 0.9 / j.down]);
      for (const [u0, u1] of lips) for (let k = 0; k < 10; k++) {
        const t0 = -hw + (k / 10) * j.width, t1 = t0 + j.width / 10;
        this.polyFill([at(u0, t0), at(u0, t1), at(u1, t1), at(u1, t0)], k % 2 ? [30, 28, 26] : [235, 190, 40]);
      }
    }
    if (this.humpFaces(j).some((b) => b.kind === 'top')) {
      const a = Renderer.onHump(j, 0, -hw, j.height), b = Renderer.onHump(j, 0, hw, j.height);
      ctx.strokeStyle = 'rgba(240,235,220,0.6)';
      ctx.lineWidth = Math.max(1, iso.zm * 0.12);
      ctx.beginPath(); ctx.moveTo(iso.px(a[0], a[1]), iso.py(a[0], a[1], a[2])); ctx.lineTo(iso.px(b[0], b[1]), iso.py(b[0], b[1], b[2])); ctx.stroke();
    }
  }

  /** whether any of a long thing's outline could be in view; its corners may all be off screen */
  protected crosses(pts: Vec[], top: number) {
    const iso = this.iso, xs = pts.map((p) => iso.px(p.x, p.y)), ys = pts.map((p) => iso.py(p.x, p.y));
    return Math.max(...xs) > 0 && Math.min(...xs) < iso.W && Math.max(...ys) > 0 && Math.min(...ys) - top * iso.zm < iso.H;
  }

  /** whether something within `r` metres of a point could be in view */
  protected near(x: number, y: number, r: number) {
    const iso = this.iso, m = r * iso.zm, sx = iso.px(x, y), sy = iso.py(x, y);
    return sx > -m && sx < iso.W + m && sy > -m && sy < iso.H + m;
  }

  protected onScreen(j: Jump) {
    const iso = this.iso, r = (Math.max(j.up, (j.flat ?? 0) + j.down) + j.width / 2 + j.height * 2) * iso.zm;
    const x = iso.px(j.p.x, j.p.y), y = iso.py(j.p.x, j.p.y);
    return x > -r && x < iso.W + r && y > -r && y < iso.H + r;
  }

  /**
   * Draw something with whatever a hump hides of it cut away. The part of a hump on the camera's side of the
   * thing's whole footprint is in front of it however high either of them is, so that part's outline is taken out.
   */
  protected behindRamps(pts: Vec[], lift: number, draw: () => void) {
    const ctx = this.ctx, iso = this.iso;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { const x = iso.px(p.x, p.y), y = iso.py(p.x, p.y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // how far it can stick out past its footprint on screen; `lift` is how high its top is
    const room = iso.zm * 1.2;
    x0 -= room; x1 += room; y1 += room; y0 -= lift * iso.zm;
    const cuts: Vec[][] = [];
    for (const j of this.arena.jumps ?? []) {
      // only humps that reach the thing on screen; one far below it cannot be drawn up over it
      const r = (Math.max(j.up, (j.flat ?? 0) + j.down) + j.width / 2 + j.height * 2) * iso.zm;
      const jx = iso.px(j.p.x, j.p.y), jy = iso.py(j.p.x, j.p.y);
      if (jx + r < x0 || jx - r > x1 || jy + r < y0 || jy - r > y1) continue;
      let sLo = Infinity, sHi = -Infinity, tLo = Infinity, tHi = -Infinity;
      for (const p of pts) {
        const dx = p.x - j.p.x, dy = p.y - j.p.y, s = dx * j.dir.x + dy * j.dir.y, t = -dx * j.dir.y + dy * j.dir.x;
        sLo = Math.min(sLo, s); sHi = Math.max(sHi, s); tLo = Math.min(tLo, t); tHi = Math.max(tHi, t);
      }
      const along = j.dir.x + j.dir.y, across = j.dir.x - j.dir.y, pr = profileOf(j), hw = j.width / 2, k = j.side ?? Infinity;
      const windows: [number, number, number, number][] = [];
      if (across > 0.05) windows.push([-Infinity, Infinity, tHi, Infinity]);
      if (across < -0.05) windows.push([-Infinity, Infinity, -Infinity, tLo]);
      if (along > 0.05) windows.push([sHi, Infinity, -Infinity, Infinity]);
      if (along < -0.05) windows.push([-Infinity, sLo, -Infinity, Infinity]);
      for (const [s0, s1, t0, t1] of windows) for (let i = 0; i < pr.length - 1; i++) {
        const a = Math.max(s0, pr[i][0]), b = Math.min(s1, pr[i + 1][0]);
        if (a >= b) continue;
        const out: Vec[] = [];
        for (const s of [a, b]) {
          const z = pr[i][1] + ((pr[i + 1][1] - pr[i][1]) * (s - pr[i][0])) / (pr[i + 1][0] - pr[i][0]);
          const foot = hw + z / k, lo = Math.max(t0, -foot), hi = Math.min(t1, foot);
          if (lo >= hi) continue;
          for (const t of [lo, Math.min(hi, Math.max(lo, -hw)), Math.max(lo, Math.min(hi, hw)), hi]) {
            const over = Math.abs(t) - hw, h = over > 1e-6 ? z - over * k : z, q = Renderer.onHump(j, s, t, 0);
            out.push({ x: iso.px(q[0], q[1]), y: iso.py(q[0], q[1], Math.max(0, h)) }, { x: iso.px(q[0], q[1]), y: iso.py(q[0], q[1], 0) });
          }
        }
        const over = (f: (p: Vec) => number, lo: number, hi: number) => out.some((p) => f(p) > lo) && out.some((p) => f(p) < hi);
        if (out.length > 2 && over((p) => p.x, x0, x1) && over((p) => p.y, y0, y1)) cuts.push(hull(out));
      }
    }
    if (!cuts.length) return draw();
    ctx.save();
    iso.screen(ctx);
    for (const f of cuts) {
      if (f.length < 3) continue;
      ctx.beginPath();
      ctx.rect(-50, -50, iso.W + 100, iso.H + 100);
      f.forEach((q, n) => (n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
      ctx.clip('evenodd');
    }
    draw();
    ctx.restore();
  }

  protected carShadows(cars: Car[]) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (const c of cars) {
      const tb = c.mon?.tumble;
      if (tb) {
        // lying at any angle: the outline of the body and wheels seen from straight above
        const hl = c.model.length / 2, hw = c.model.width / 2, top = c.model.rideHeight + c.model.bodyHeight - c.handling.cgHeight;
        const pts: Vec[] = [];
        const add = (x: number, y: number, z: number) => pts.push({
          x: c.pos.x + 0.25 + tb.F[0] * x + tb.Y[0] * y + tb.Z[0] * z, y: c.pos.y + 0.15 + tb.F[1] * x + tb.Y[1] * y + tb.Z[1] * z,
        });
        for (const x of [-hl, hl]) for (const y of [-hw, hw]) for (const z of [top - 0.6, top]) add(x, y, z);
        for (const x of [-0.9, 0.5]) for (const y of [-0.6, 0.6]) add(x, y, top + c.model.cabinHeight);
        const R = c.model.wheelRadius, lift = R - c.handling.cgHeight;
        for (let i = 0; i < 4; i++) {
          const b = c.wheelBase(i), y = b.y + Math.sign(b.y) * c.model.monster!.tyreWidth / 2;
          for (let k = 0; k < 8; k++) add(b.x + Math.cos(k * Math.PI / 4) * R, y, lift + Math.sin(k * Math.PI / 4) * R);
        }
        ctx.beginPath();
        hull(pts).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fill();
        continue;
      }
      ctx.save();
      ctx.translate(c.pos.x + 0.25, c.pos.y + 0.15);
      ctx.rotate(c.angle);
      ctx.beginPath();
      ctx.roundRect(-c.ext.rear - 0.15, -c.ext.left - 0.1, c.ext.rear + c.ext.front + 0.3, c.ext.left + c.ext.right + 0.2, 0.5);
      ctx.fill();
      ctx.restore();
    }
  }

  /** the same shadows again, lying on the two slopes of a ramp and cut off at its edges */
  protected rampShadows(j: Jump, world: World) {
    const reach = Math.max(j.up, (j.flat ?? 0) + j.down) + j.width / 2 + j.height + 3;
    const near = world.cars.filter((c) => Math.hypot(c.pos.x - j.p.x, c.pos.y - j.p.y) < reach + c.halfL);
    if (!near.length || !this.onScreen(j)) return;
    const ctx = this.ctx;
    for (const b of this.humpFaces(j)) {
      if (b.kind === 'wall') continue;
      const xs = b.w.map((p) => p[0]), ys = b.w.map((p) => p[1]);
      const x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
      const on = near.filter((c) => c.pos.x > x0 - c.halfL && c.pos.x < x1 + c.halfL && c.pos.y > y0 - c.halfL && c.pos.y < y1 + c.halfL);
      if (!on.length) continue;
      const o = b.w[0], z = (x: number, y: number) => o[2] + (x - o[0]) * b.g[0] + (y - o[1]) * b.g[1];
      ctx.save();
      this.iso.plane3(ctx, [0, 0, z(0, 0)], [1, 0, z(1, 0)], [0, 1, z(0, 1)]);
      ctx.beginPath();
      b.w.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.clip();
      this.carShadows(on);
      ctx.restore();
    }
  }

  protected updatePanel(p: LoosePanel, dt: number) {
    if (p.rest > 0.5) return;
    p.vz -= 18 * dt;
    p.z += p.vz * dt;
    if (p.z < 0.02) { p.z = 0.02; p.vz = -p.vz * 0.25; p.flipRate *= 0.5; p.vx *= 0.6; p.vy *= 0.6; p.spin *= 0.6; }
    p.flip += p.flipRate * dt;
    // flat on the ground once it stops bouncing
    if (p.z <= 0.03 && Math.abs(p.vz) < 0.6) { p.flip *= 0.85; p.rest += dt * (Math.hypot(p.vx, p.vy) < 0.3 ? 1 : 0); }
    const f = Math.max(0, 1 - dt * 1.5);
    p.vx *= f; p.vy *= f;
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    if (!this.arena.inside({ x: nx, y: ny }, 0.3)) { p.vx *= -0.3; p.vy *= -0.3; } else { p.x = nx; p.y = ny; }
    p.ang += p.spin * dt;
  }

  protected drawPanel(p: LoosePanel) {
    const c = Math.cos(p.ang), s = Math.sin(p.ang), fl = Math.sin(p.flip), fc = Math.cos(p.flip);
    const pts = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => {
      const lx = (a * p.l) / 2 * fc, ly = (b * p.w) / 2, lz = Math.abs((a * p.l) / 2 * fl);
      return [p.x + lx * c - ly * s, p.y + lx * s + ly * c, p.z + lz];
    });
    this.polyFill(pts, p.col, fc > 0 ? 0.95 : 0.55);
    const ctx = this.ctx, iso = this.iso;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    pts.forEach((q, k) => (k ? ctx.lineTo(iso.px(q[0], q[1]), iso.py(q[0], q[1], q[2])) : ctx.moveTo(iso.px(q[0], q[1]), iso.py(q[0], q[1], q[2]))));
    ctx.closePath();
    ctx.stroke();
  }

  protected drawLooseWheel(w: LooseWheel) {
    const c = Math.cos(w.ang), s = Math.sin(w.ang);
    const pts = [[0.36, 0.14], [0.36, -0.14], [-0.36, -0.14], [-0.36, 0.14]].map(([x, y]) => ({ x: w.x + x * c - y * s, y: w.y + x * s + y * c }));
    this.prism(pts, w.z, w.z + 0.7, [25, 25, 27], [60, 60, 62]);
  }

  /** Extruded polygon with per-vertex heights and per-edge side colours (for leaning, dented bodies). */
  protected prismZ(pts: Vec[], z0: number[], z1: number[], sides: RGB[], top: RGB | null) {
    const ctx = this.ctx, iso = this.iso;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length; cy /= pts.length;
    const n = pts.length;
    const faces: { k: number; i: number; s: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      let nx = b.y - a.y, ny = -(b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      if (nx + ny > -0.05) faces.push({ k: mx + my, i, s: 0.66 + 0.22 * (nx - ny) / 1.414 });
    }
    faces.sort((a, b) => a.k - b.k);
    for (const f of faces) {
      const i = f.i, j = (i + 1) % n, a = pts[i], b = pts[j];
      ctx.fillStyle = css(sides[i], f.s);
      ctx.beginPath();
      ctx.moveTo(iso.px(a.x, a.y), iso.py(a.x, a.y, z0[i]));
      ctx.lineTo(iso.px(b.x, b.y), iso.py(b.x, b.y, z0[j]));
      ctx.lineTo(iso.px(b.x, b.y), iso.py(b.x, b.y, z1[j]));
      ctx.lineTo(iso.px(a.x, a.y), iso.py(a.x, a.y, z1[i]));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = css(sides[i], f.s);
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
    if (top) {
      ctx.fillStyle = css(top);
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(iso.px(p.x, p.y), iso.py(p.x, p.y, z1[i])) : ctx.moveTo(iso.px(p.x, p.y), iso.py(p.x, p.y, z1[i]))));
      ctx.closePath();
      ctx.fill();
    }
  }

  /** visual exaggeration of suspension movement so it reads at iso distance */
  static ROLL_VIS = 1.8;

  /** shade for a face with unit normal (nx, ny, nz): top faces full, camera-facing sides lit like before */
  protected static shadeN(nx: number, ny: number, nz: number) {
    return 0.66 + (0.22 * (nx - ny)) / 1.414 * (1 - Math.abs(nz)) + 0.34 * nz;
  }

  /**
   * Draw the band of quads between two rings of 3D points (same vertex count). Used for sloped,
   * rounded surfaces: shoulders, windscreens, tyre treads.
   */
  protected loft(A: number[][], B: number[][], col: (i: number) => RGB, closed = true) {
    const ctx = this.ctx, iso = this.iso;
    const n = A.length;
    let cx = 0, cy = 0, cz = 0;
    for (const p of A) { cx += p[0]; cy += p[1]; cz += p[2]; }
    for (const p of B) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= 2 * n; cy /= 2 * n; cz /= 2 * n;
    const quads: { k: number; i: number; f: number }[] = [];
    const m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n;
      const a = A[i], b = A[j], d = B[i];
      const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
      const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2];
      let nx = ey * uz - ez * uy, ny = ez * ux - ex * uz, nz = ex * uy - ey * ux;
      const mx = (a[0] + b[0] + d[0] + B[j][0]) / 4, my = (a[1] + b[1] + d[1] + B[j][1]) / 4, mz = (a[2] + b[2] + d[2] + B[j][2]) / 4;
      if (nx * (mx - cx) + ny * (my - cy) + nz * (mz - cz) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      if (this.anyWayUp ? nx + ny + nz * 0.862 < 0 : (nx + ny) * 0.55 + nz * 0.85 < -0.08) continue; // faces away from the camera
      quads.push({ k: mx + my + mz * 0.5, i, f: Renderer.shadeN(nx, ny, nz) });
    }
    quads.sort((p, q) => p.k - q.k);
    for (const q of quads) {
      const i = q.i, j = (i + 1) % n;
      const P = [A[i], A[j], B[j], B[i]];
      const c = css(col(i), q.f);
      ctx.fillStyle = c;
      ctx.strokeStyle = c;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      P.forEach((p, k) => (k ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  protected polyFill(R: number[][], col: RGB, f = 1) {
    const ctx = this.ctx, iso = this.iso;
    ctx.fillStyle = css(col, f);
    ctx.beginPath();
    R.forEach((p, k) => (k ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
    ctx.closePath();
    ctx.fill();
  }

  /** a truck standing on cars is drawn after every one of them, wherever their centres are */
  protected monsterKey(c: Car, world: World) {
    let k = c.pos.x + c.pos.y;
    for (const o of world.cars) {
      if (o === c) continue;
      const over = c.mon!.on.some((ids) => ids.includes(o.id));
      const l = c.toLocal(o.pos);
      const above = c.z > 0.6 && Math.abs(l.x) < c.ext.front + o.halfL && Math.abs(l.y) < c.ext.right + o.halfL;
      if (over || above) k = Math.max(k, o.pos.x + o.pos.y + 0.01);
    }
    return k;
  }

  protected stroke3(pts: number[][], col: RGB, w: number) {
    const ctx = this.ctx, iso = this.iso;
    ctx.strokeStyle = css(col);
    ctx.lineWidth = Math.max(1, iso.zm * w);
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, k) => (k ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
    ctx.stroke();
  }

  /**
   * Where each solid axle sits. The simulation gives every wheel its own height; here the pair on an axle is
   * tied together: the axle slides up and down with the suspension and tips from side to side, but it always
   * stays its own length and under its own end of the truck.
   */
  protected axles(c: Car, W: (x: number, y: number, z: number) => number[]): Axle[] {
    const mon = c.mon!, R = c.model.wheelRadius, wy = c.model.monster!.wheelY;
    let rig = this.rigs.get(c.id);
    const fresh = !rig;
    if (!rig) this.rigs.set(c.id, rig = { travel: [R, R], tilt: [0, 0], spin: [...mon.spin], rate: [0, 0, 0, 0] });
    const dt = this.frameDt, ease = fresh ? 1 : 1 - Math.exp(-dt * 22);
    if (dt > 0) for (let i = 0; i < 4; i++) {
      rig.rate[i] += (Math.abs(mon.spin[i] - rig.spin[i]) / dt - rig.rate[i]) * Math.min(1, dt * 10);
      rig.spin[i] = mon.spin[i];
    }
    const o0 = W(0, 0, 0);
    const unit = (p: number[]) => p.map((q, k) => q - o0[k]);
    const F = unit(W(1, 0, 0)), Y = unit(W(0, 1, 0)), Z = unit(W(0, 0, 1));
    const lim = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
    return [0, 1].map((a) => {
      const x = c.wheelBase(a * 2).x, l = mon.wz[a * 2], r = mon.wz[a * 2 + 1], tb = mon.tumble;
      const base = W(x, 0, 0);
      // tumbling, the hubs just hang from the body or get pushed up into it, whichever way up it is
      const travel = lim(tb ? R - 0.3 + (tb.comp[a * 2] + tb.comp[a * 2 + 1]) / 2 : ((l + r) / 2 + R - base[2]) / Z[2], R - 0.42, R + 0.55);
      const tilt = tb ? lim((tb.comp[a * 2 + 1] - tb.comp[a * 2]) / (2 * wy), -0.42, 0.42) : lim(Math.asin(lim((r - l) / (2 * wy), -0.9, 0.9)) - Math.asin(lim(Y[2], -1, 1)), -0.42, 0.42);
      rig!.travel[a] += (travel - rig!.travel[a]) * ease;
      rig!.tilt[a] += (tilt - rig!.tilt[a]) * ease;
      const ca = Math.cos(rig!.tilt[a]), sa = Math.sin(rig!.tilt[a]);
      return { o: base.map((q, k) => q + Z[k] * rig!.travel[a]), L: Y.map((q, k) => q * ca + Z[k] * sa), U: Z.map((q, k) => q * ca - Y[k] * sa), F };
    });
  }

  /** how much a direction points at the camera */
  protected static toCamera(n: number[]) { return n[0] + n[1] + n[2] * 0.862; }

  /**
   * A monster truck tyre: fat, lugged, and turning. With `outer`, only the part that sticks out past the
   * bodywork, which is redrawn over the body on the near side.
   */
  protected drawBigWheel(c: Car, i: number, ax: Axle, outer = false) {
    const m = c.model, mon = c.mon!, R = m.wheelRadius, tw = m.monster!.tyreWidth, wy = m.monster!.wheelY;
    const side = i % 2 ? 1 : -1;
    const ang = i < 2 ? c.steerAngle : mon.rearSteer;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const F = ax.F.map((q, k) => q * ca + ax.L[k] * sa), L = ax.L.map((q, k) => q * ca - ax.F[k] * sa);
    const O = ax.o.map((q, k) => q + ax.L[k] * wy * side);
    const N = 24, turn = mon.spin[i], rate = this.rigs.get(c.id)!.rate[i];
    /** y runs outwards from the middle of the tyre */
    const ring = (y: number, rad: number, phase = 0) => Array.from({ length: N }, (_, k) => {
      const t = (k / N) * Math.PI * 2 - turn + phase, f = Math.cos(t) * rad, u = Math.sin(t) * rad;
      return O.map((q, j) => q + F[j] * f + ax.U[j] * u + L[j] * y * side);
    });
    const h = tw / 2;
    // rounded shoulders with chevron lugs running into the middle
    const prof: [number, number, number][] = [[-h, R * 0.86, 0.13], [-h * 0.72, R, 0.13], [0, R, 0], [h * 0.72, R, 0.13], [h, R * 0.86, 0.13]];
    if (outer) prof.splice(0, 2, [m.width / 2 - wy, R, 0.07]);
    const rings = prof.map(([y, rad, ph]) => ring(y, rad, ph));
    // past the speed where the eye (and the frame rate) can follow the lugs they smear together, instead of strobing backwards
    const smear = Math.max(0, Math.min(1, (rate - 6) / 6)), spokeSmear = Math.max(0, Math.min(1, (rate - 11) / 8));
    const mid: RGB = [41, 40, 40];
    const lug = mix([58, 56, 54], mid, smear), gap = mix([24, 24, 26], mid, smear);
    const outFacing = Renderer.toCamera(L) * side > 0;
    const order = rings.slice(1).map((_, k) => k);
    if (!outFacing) order.reverse();
    for (const q of order) this.loft(rings[q], rings[q + 1], (k) => (k % 2 ? lug : gap));
    if (outer && !outFacing) return;
    const face = outFacing ? h : -h;
    const silver: RGB = c.wrecked ? [60, 55, 50] : [205, 205, 208];
    this.polyFill(ring(face, R * 0.86), [36, 36, 38]);
    this.polyFill(ring(face, R * 0.54), silver, 0.95);
    this.polyFill(ring(face, R * 0.42), mix([70, 70, 76], [122, 122, 127], spokeSmear));
    if (spokeSmear < 1) {
      const rim = ring(face, R * 0.45), hub = ring(face, R * 0.12), col = mix(silver, [122, 122, 127], spokeSmear);
      for (let k = 0; k < N; k += 4) this.stroke3([hub[k], rim[k]], col, 0.09);
    }
    this.polyFill(ring(face, R * 0.16), rgb(c.color));
  }

  /** the ground a big tyre covers, so a ramp can hide just what is behind it */
  protected tyrePrint(c: Car, ax: Axle, y: number): Vec[] {
    const R = c.model.wheelRadius * 0.75, h = c.model.monster!.tyreWidth / 2;
    const out: Vec[] = [];
    for (const a of [-R, R]) for (const b of [-h, h]) out.push({ x: ax.o[0] + ax.L[0] * (y + b) + ax.F[0] * a, y: ax.o[1] + ax.L[1] * (y + b) + ax.F[1] * a });
    return out;
  }

  /** ladder frame, axles, links and shocks between the body and the wheels */
  protected drawUndercarriage(c: Car, W: (x: number, y: number, z: number) => number[], axles: Axle[]) {
    const wy = c.model.monster!.wheelY;
    const on = (a: number, y: number) => axles[a].o.map((q, k) => q + axles[a].L[k] * y);
    const tube: RGB = c.wrecked ? [40, 38, 36] : [214, 176, 52];
    const steel: RGB = [92, 92, 98];
    for (const a of [1, 0]) { this.stroke3([on(a, -wy), on(a, wy)], [48, 48, 52], 0.3); this.stroke3([on(a, 0), on(a, 0)], [70, 70, 76], 0.52); }
    for (const y of [-0.5, 0.5]) {
      this.stroke3([W(2.1, y, 1.52), W(-2.2, y, 1.52)], tube, 0.12);
      this.stroke3([W(1.3, y, 1.05), W(-1.4, y, 1.05)], tube, 0.12);
      for (const x of [1.3, 0, -1.4]) this.stroke3([W(x, y, 1.05), W(x + (x > 1 ? 0.5 : x < -1 ? -0.5 : 0), y, 1.52)], tube, 0.1);
    }
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1, a = i < 2 ? 0 : 1, h = on(a, s * wy * 0.55);
      this.stroke3([W(a ? -0.45 : 0.35, s * 0.5, 1.05), h], steel, 0.1);
      const top = W(c.wheelBase(i).x + (a ? 0.35 : -0.35), s * 0.72, 1.75);
      this.stroke3([top, h], [225, 225, 228], 0.08);
      const at = (t: number) => [0, 1, 2].map((q) => top[q] + (h[q] - top[q]) * t);
      this.stroke3([at(0.1), at(0.6)], c.wrecked ? [60, 50, 46] : [214, 52, 40], 0.18);
    }
  }

  /** a tyre as a short cylinder lying on its side */
  protected drawWheel(c: Car, i: number) {
    const d = c.damage, m = c.model;
    const wl = c.wheelLocal(i);
    const R = m.wheelRadius, W = 0.27;
    const side = wl.y > 0 ? 1 : -1;
    const ox = wl.x, oy = wl.y + side * 0.06;
    const ang = (i < 2 ? c.steerAngle : 0) + d.toe[i];
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const N = 12;
    // a flattened car sits down over its own wheels
    const flat = d.squash ? d.squash.bodyAt(wl.x, wl.y) : 1;
    const ring = (y: number) => {
      const out: number[][] = [];
      for (let k = 0; k < N; k++) {
        const t = (k / N) * Math.PI * 2;
        const lx = Math.cos(t) * R, lz = (R + Math.sin(t) * R) * flat;
        const wx = ox + lx * ca - y * sa;
        const p = c.toWorld(wx, oy + lx * sa + y * ca);
        // in the air the wheels hang a little below the body
        out.push([p.x, p.y, lz + c.z + c.airPitch * wx - (c.grounded ? 0 : 0.06)]);
      }
      return out;
    };
    const inner = ring(-side * W / 2), outer = ring(side * W / 2);
    const tyre: RGB = [26, 26, 28];
    this.loft(inner, outer, () => tyre);
    // the face toward the camera gets the rim
    const r = c.right;
    const facing = (r.x + r.y) * side > 0 ? outer : inner;
    this.polyFill(facing, [34, 34, 36]);
    const hub = facing.map((p, k) => {
      const q = facing[(k + N / 2) % N];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, mz = (p[2] + q[2]) / 2;
      return [mx + (p[0] - mx) * 0.58, my + (p[1] - my) * 0.58, mz + (p[2] - mz) * 0.58];
    });
    this.polyFill(hub, c.wrecked ? [60, 55, 50] : [150, 150, 155], 0.9);
  }

  /** contiguous run of outline vertex indices matching a filter, in ring order (handles wrap-around) */
  static run(n: number, f: (i: number) => boolean) {
    let start = -1;
    for (let i = 0; i < n; i++) if (f(i) && !f((i + n - 1) % n)) { start = i; break; }
    const out: number[] = [];
    if (start < 0) return out;
    for (let k = 0; k < n; k++) { const i = (start + k) % n; if (!f(i)) break; out.push(i); }
    return out;
  }

  /** axis-aligned box in car-local coordinates, leaning with the body */
  protected box(W: (x: number, y: number, z: number) => number[], x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: RGB) {
    const rect = (z: number) => [W(x1, y0, z), W(x1, y1, z), W(x0, y1, z), W(x0, y0, z)];
    const top = rect(z1);
    this.loft(rect(z0), top, () => col);
    this.polyFill(top, col, 1.05);
  }

  protected drawCar(c: Car, time: number) {
    const ctx = this.ctx, iso = this.iso;
    const d = c.damage;
    const df = d.deform;
    const m = c.model;
    const hl = df.hl, hw = df.hw;
    const wear = 1 - Math.min(d.chassis, 1);
    let body = mix(rgb(c.color), [45, 38, 32], wear * 0.4);
    if (c.wrecked) body = mix(body, [25, 22, 20], 0.6);
    const metal: RGB = c.wrecked ? [40, 36, 34] : [128, 122, 116];
    const glass: RGB = c.wrecked ? [30, 30, 30] : [58, 80, 102];
    const inner: RGB = c.wrecked ? [26, 24, 22] : [62, 58, 54]; // bare inner skin where a panel came off
    const cabinDark: RGB = [24, 23, 24];
    const A = c.pitch * Renderer.ROLL_VIS + c.airPitch, B = c.roll * Renderer.ROLL_VIS;
    const tilt = (x: number, y: number) => A * x + B * y;
    const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
    const cz = c.z;
    const sq = d.squash, waist = m.rideHeight + m.bodyHeight;
    const flat = (x: number, y: number, z: number) => [c.pos.x + x * cs - y * sn, c.pos.y + x * sn + y * cs, (sq ? sq.warp(x, y, z, waist) : z) + cz + tilt(x, y)];
    // ordinary cars only lean a little, so their tilt is a shear; a monster truck really rotates about its middle
    const cgH = c.handling.cgHeight, sp = Math.sin(c.pitch), cp = Math.cos(c.pitch), sr = Math.sin(c.roll), cr0 = Math.cos(c.roll);
    const tb = c.mon?.tumble;
    const turned = tb ? (x: number, y: number, z: number) => {
      const dz = z - cgH, p = [0, 1, 2].map((k) => tb.F[k] * x + tb.Y[k] * y + tb.Z[k] * dz);
      return [c.pos.x + p[0], c.pos.y + p[1], cgH + p[2] + cz];
    } : (x: number, y: number, z: number) => {
      const dz = z - cgH;
      const y1 = y * cr0 - dz * sr, z1 = dz * cr0 + y * sr;
      const x1 = x * cp - z1 * sp;
      return [c.pos.x + x1 * cs - y1 * sn, c.pos.y + x1 * sn + y1 * cs, cgH + z1 * cp + x * sp + cz];
    };
    const W = c.mon ? turned : flat;
    // which of its own faces a monster truck is showing the camera
    const o0 = W(0, 0, 0), showing = (x: number, y: number, z: number) => Renderer.toCamera(W(x, y, z).map((q, k) => q - o0[k]));
    const under = !!c.mon && showing(0, 0, 1) < 0;
    this.anyWayUp = !!c.mon;
    /** draw flat on the body at height z, over a patch centred on local x */
    const onBody = (x: number, z: number) => {
      const o = W(x, 0, z), a = W(x + 0.5, 0, z), b = W(x - 0.5, 0, z), p = W(x, 0.5, z), q = W(x, -0.5, z);
      const X = [0, 1, 2].map((k) => a[k] - b[k]), Y = [0, 1, 2].map((k) => p[k] - q[k]);
      const O = [0, 1, 2].map((k) => o[k] - X[k] * x);
      iso.plane3(ctx, O, [0, 1, 2].map((k) => O[k] + X[k]), [0, 1, 2].map((k) => O[k] + Y[k]));
    };
    const r = c.right, f = { x: cs, y: sn };
    // how squarely a side faces the camera; near zero it is edge-on and its arches are not drawn
    const sideVisible = (side: number) => (c.mon ? showing(0, side, 0) > 0.05 : (r.x + r.y) * side > 0.25);
    const cf = m.cabinFront, cr = m.cabinRear;

    // far-side wheels sit behind the body; near-side ones are drawn later inside their arches
    // every wheel is drawn before the body, so the body always hides what it should; the near-side
    // wheels are then shown again only through their arch openings
    let bigWheels: (() => void) | null = null;
    if (c.mon) {
      // far pair, then the frame and axles, then the near pair; the body covers whatever sits under it, and the part
      // of the near wheels that stands out past its side goes on last. Splitting the tyre at the body's side means
      // nothing changes places as the truck turns through the view
      const axles = this.axles(c, W);
      const nearIs = showing(0, 1, 0) > 0 ? 1 : 0;
      const pair = (odd: number) => [odd, odd + 2].sort((a, b) => Renderer.toCamera(axles[a >> 1].o) - Renderer.toCamera(axles[b >> 1].o));
      const wheel = (i: number, outer = false) => {
        const ax = axles[i >> 1], s = (i % 2 ? 1 : -1) * m.monster!.wheelY;
        this.behindRamps(this.tyrePrint(c, ax, s), ax.o[2] + 1.5, () => this.drawBigWheel(c, i, ax, outer));
      };
      const below = () => {
        for (const i of pair(1 - nearIs)) wheel(i);
        this.drawUndercarriage(c, W, axles);
        for (const i of pair(nearIs)) wheel(i);
      };
      // from underneath, the running gear is the nearest thing and goes over the body instead
      if (under) bigWheels = below;
      else { below(); bigWheels = () => { for (const i of pair(nearIs)) wheel(i, true); }; }
    } else for (let i = 0; i < 4; i++) if (!d.wheelOff[i]) this.drawWheel(c, i);

    const shape = df.cur;
    const n = shape.length;
    const intr = shape.map((_, i) => df.intrusion(i));
    const nrm = df.inward;
    const drop = (x: number) => (x > hl * 0.4 ? m.noseDrop * Math.pow((x - hl * 0.4) / (hl * 0.6), 1.4) : x < -hl * 0.5 ? m.tailDrop * Math.pow((-x - hl * 0.5) / (hl * 0.5), 1.4) : 0);
    // crushed ends tent upward like a folded bonnet, crushed sides sag
    const fold = df.base.map((b0) => (Math.abs(b0.x) > hl * 0.6 ? -1.3 : 1));
    const zs = m.rideHeight, zt = m.rideHeight + m.bodyHeight;
    const inset = (i: number, amt: number) => ({ x: shape[i].x + nrm[i].x * amt, y: shape[i].y + nrm[i].y * amt });
    const ring0 = shape.map((_, i) => { const p = inset(i, 0.07); return W(p.x, p.y, zs); });
    const ring1 = shape.map((p) => W(p.x, p.y, zs + 0.1));
    const ring2 = shape.map((p, i) => W(p.x, p.y, zt - m.shoulder - drop(p.x) - df.sag[i] * fold[i]));
    const topPts = shape.map((_, i) => inset(i, m.shoulder));
    const ring3 = topPts.map((p, i) => W(p.x, p.y, zt - drop(p.x) - df.sag[i] * fold[i]));
    const hatch = !m.bed && cr - -hl < 0.6; // tailgate rather than a boot lid
    const quadMid = (i: number) => { const a = df.base[i], b = df.base[(i + 1) % n]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const panelCol = (i: number, lower: boolean): RGB => {
      const q = quadMid(i);
      const pid = d.panelAt(q.x, q.y);
      if (pid && pid.startsWith('door') && !d.attached(pid)) return cabinDark;
      if (pid && pid.startsWith('wing') && !d.attached(pid)) return inner;
      if (hatch && q.x < -hl * 0.85 && Math.abs(q.y) < hw * 0.8 && !d.attached('boot')) return cabinDark;
      const e = Math.max(intr[i], intr[(i + 1) % n]);
      if (lower && q.x > hl * 0.88 && Math.abs(q.y) < hw * m.grille && e < 0.2) return c.wrecked ? [20, 20, 20] : [36, 36, 38];
      return e > 0.04 ? mix(body, metal, Math.min(0.75, e * 1.6)) : body;
    };
    const dark = mix(body, [0, 0, 0], 0.45);
    const cwh = hw - m.shoulder - m.cabinInset;
    const roofF = cf - m.rakeFront, roofR = cr + m.rakeRear;
    const caged = d.loadout.cage === 'full' ? 0.85 : d.loadout.cage === 'half' ? 0.75 : 0.62;
    const ch = m.cabinHeight * (caged + (1 - caged) * Math.max(0, d.chassis));
    const zr = zt + ch;
    // glasshouse: rounded footprint lofted up to a roof pulled in by the screen rakes
    const drawCab = () => {
      const shove = (q: Vec): Vec => {
        let sx = 0, sy = 0, sw = 0;
        for (let i = 0; i < n; i++) {
          if (intr[i] < 0.02) continue;
          const b0 = df.base[i];
          const dist = Math.hypot(b0.x - q.x, b0.y - q.y);
          const w = Math.exp(-(dist * dist) / 0.7);
          sx += (shape[i].x - b0.x) * w; sy += (shape[i].y - b0.y) * w; sw += w;
        }
        const k = sw > 0 ? (Math.min(1, sw) / sw) * 0.75 : 0;
        return { x: q.x + sx * k, y: q.y + sy * k };
      };
      const rad = Math.min(0.3, (cf - cr) / 4);
      const foot: Vec[] = [];
      const corners: [number, number, number][] = [[cf - rad, -cwh + rad, -Math.PI / 2], [cf - rad, cwh - rad, 0], [cr + rad, cwh - rad, Math.PI / 2], [cr + rad, -cwh + rad, Math.PI]];
      const steps = Math.max(2, Math.ceil((cf - cr - 2 * rad) / 0.1));
      corners.forEach(([qx, qy, a0], ci) => {
        for (let k = 0; k <= 3; k++) { const t = a0 + (k / 3) * (Math.PI / 2); foot.push({ x: qx + Math.cos(t) * rad, y: qy + Math.sin(t) * rad }); }
        // long sides get extra points so pillars and door openings can be coloured
        if (ci === 1) for (let s = 1; s < steps; s++) foot.push({ x: cf - rad - ((cf - cr - 2 * rad) * s) / steps, y: cwh });
        if (ci === 3) for (let s = 1; s < steps; s++) foot.push({ x: cr + rad + ((cf - cr - 2 * rad) * s) / steps, y: -cwh });
      });
      const roofPt = (p: Vec): Vec => ({ x: roofR + ((p.x - cr) / (cf - cr)) * (roofF - roofR), y: p.y * (1 - m.tumble / cwh) });
      const zb = (x: number) => zt - drop(x) - 0.02;
      const cabBase = foot.map(shove);
      const cabRoof = foot.map((p) => shove(roofPt(p)));
      const g0 = cabBase.map((p) => W(p.x, p.y, zb(p.x)));
      const g1 = cabRoof.map((p) => W(p.x, p.y, zr - 0.07));
      const g2 = cabRoof.map((p) => W(p.x, p.y, zr));
      const fn = foot.length;
      const pillarW = 0.09;
      const glassCol = (i: number): RGB => {
        const a = foot[i], b = foot[(i + 1) % fn];
        const onSide = Math.abs(a.y) > cwh - 1e-3 && Math.abs(b.y) > cwh - 1e-3;
        if (!onSide) return !d.attached('boot') && hatch && a.x < cr + rad && b.x < cr + rad ? cabinDark : glass;
        const mx = (a.x + b.x) / 2, frac = (mx - cr) / (cf - cr);
        const side = a.y < 0 ? 'doorL' : 'doorR';
        if (!d.attached(side) && mx > d.cab.door) return cabinDark;
        if (m.glassFrom !== undefined && frac < m.glassFrom) return body;
        if (m.glassFrom !== undefined && Math.abs(frac - m.glassFrom) * (cf - cr) < pillarW) return body;
        for (const p of m.pillars ?? []) if (Math.abs(frac - p) * (cf - cr) < pillarW) return body;
        return glass;
      };
      this.loft(g0, g1, glassCol);
      this.loft(g1, g2, () => body);
      if (!under) this.polyFill(g2, mix(body, [255, 255, 255], 0.06));
    };
    if (under) drawCab(); // the roof is the far side of it now
    this.loft(ring0, ring1, () => dark);
    this.loft(ring1, ring2, (i) => panelCol(i, true));
    this.loft(ring2, ring3, (i) => panelCol(i, false));
    if (under) this.polyFill(ring0, [44, 41, 39]);

    // bumpers: their own bolt-on strip at each end, gone once knocked off
    const bumperCol: RGB = c.wrecked ? [30, 30, 30] : m.bumper === 'chrome' ? [196, 196, 200] : m.bumper === 'bar' ? [72, 72, 76] : [40, 40, 43];
    for (const end of [1, -1]) {
      if (!d.attached(end > 0 ? 'bumperF' : 'bumperR')) continue;
      const ids = Renderer.run(n, (i) => df.base[i].x * end > hl * 0.8);
      if (ids.length < 2) continue;
      const bar = end > 0 && d.loadout.bullBar;
      const out = bar ? 0.16 : m.bumper === 'bar' ? 0.07 : 0.045;
      const z0 = zs + 0.02, z1 = zs + (bar ? 0.45 : m.bumper === 'bar' ? 0.26 : 0.2);
      const pt = (i: number, o: number, z: number) => { const p = inset(i, -o); return W(p.x, p.y, z); };
      const lo = ids.map((i) => pt(i, out, z0)), hi = ids.map((i) => pt(i, out, z1)), back = ids.map((i) => pt(i, 0, z1));
      const col = bar ? [80, 80, 84] as RGB : bumperCol;
      this.loft(lo, hi, () => col, false);
      this.loft(back, hi, () => col, false);
    }

    // wheel arches and the near-side wheels
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1;
      if (c.mon || !sideVisible(side)) continue;
      const wl = c.wheelLocal(i), wb = c.wheelBase(i);
      let k = 0, bd = 1e9;
      for (let j = 0; j < n; j++) { const q = df.base[j]; const dd = (q.x - wb.x) ** 2 + (q.y - side * hw) ** 2; if (dd < bd) { bd = dd; k = j; } }
      const sy = shape[k].y + side * 0.012;
      const R = m.wheelRadius + 0.07;
      const zTop = zt - m.shoulder - 0.06;
      const arc: number[][] = [];
      for (let s = 0; s <= 12; s++) {
        const t = (s / 12) * Math.PI;
        const z = Math.min(zTop, Math.max(zs, m.wheelRadius + Math.sin(t) * R));
        arc.push(W(wl.x + Math.cos(t) * R, sy, z));
      }
      this.polyFill(arc, [16, 15, 15]);
      if (!d.wheelOff[i]) {
        ctx.save();
        ctx.beginPath();
        arc.forEach((p, s2) => (s2 ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
        ctx.closePath();
        ctx.clip();
        this.drawWheel(c, i);
        ctx.restore();
      }
      // lip of the arch
      ctx.strokeStyle = css(mix(body, [0, 0, 0], 0.3));
      ctx.lineWidth = Math.max(1, iso.zm * 0.05);
      ctx.beginPath();
      arc.forEach((p, s) => (s ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
      ctx.stroke();
    }

    // rollcage door bars show through an open door hole
    if (d.loadout.cage !== 'none') {
      for (const side of [-1, 1]) {
        if (!sideVisible(side) || d.attached(side < 0 ? 'doorL' : 'doorR')) continue;
        // the bars sit just inside whatever is left of the side, dents included
        const sideY = (x: number) => {
          let k = 0, bd = 1e9;
          for (let j = 0; j < n; j++) { const q = df.base[j]; if (q.y * side < hw * 0.7) continue; const dd = Math.abs(q.x - x); if (dd < bd) { bd = dd; k = j; } }
          return shape[k].y - side * 0.1;
        };
        const P = (x: number, z: number) => { const p = W(x, sideY(x), z); return [iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])]; };
        ctx.strokeStyle = css([170, 170, 168]);
        ctx.lineWidth = Math.max(1.5, iso.zm * 0.07);
        ctx.beginPath();
        const x0 = d.cab.door + 0.1, x1 = cf - 0.05;
        const seg = (xa: number, za: number, xb: number, zb2: number) => {
          for (let s = 0; s <= 6; s++) { const t = s / 6; const q = P(xa + (xb - xa) * t, za + (zb2 - za) * t); if (s) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
        };
        seg(x0, zs + 0.2, x1, zs + 0.2); seg(x0, zt - 0.12, x1, zt - 0.12);
        if (d.loadout.cage === 'full') { seg(x0, zs + 0.2, x1, zt - 0.12); seg(x0, zt - 0.12, x1, zs + 0.2); }
        ctx.stroke();
      }
    }

    const bonnetOff = !d.attached('bonnet');
    if (!under) {
    // top surface: fill the true outline, clip, then paint decals on the tilted plane
    ctx.save();
    ctx.beginPath();
    ring3.forEach((p, k) => (k ? ctx.lineTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2])) : ctx.moveTo(iso.px(p[0], p[1]), iso.py(p[0], p[1], p[2]))));
    ctx.closePath();
    ctx.fillStyle = css(body);
    ctx.fill();
    ctx.clip();
    if (sq || c.mon) onBody(0, zt - 0.03); else iso.tiltPlane(ctx, c.pos.x, c.pos.y, c.angle, zt - 0.03 + cz, A, B);
    if (m.bed) {
      // open load bed behind the cab, with its inner walls
      ctx.fillStyle = css(body, 0.42);
      ctx.fillRect(-hl + 0.16, -hw + 0.18, cr - 0.1 + hl - 0.16, hw * 2 - 0.36);
      ctx.fillStyle = css(body, 0.62);
      ctx.fillRect(-hl + 0.16, -hw + 0.18, cr - 0.1 + hl - 0.16, 0.1);
      ctx.fillRect(cr - 0.2, -hw + 0.18, 0.1, hw * 2 - 0.36);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.05;
      for (let x = -hl + 0.5; x < cr - 0.3; x += 0.36) { ctx.beginPath(); ctx.moveTo(x, -hw + 0.3); ctx.lineTo(x, hw - 0.3); ctx.stroke(); }
      if (!d.attached('boot')) { ctx.fillStyle = css(cabinDark); ctx.fillRect(-hl - 0.05, -hw + 0.18, 0.22, hw * 2 - 0.36); }
    }
    ctx.fillStyle = c.wrecked ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.75)';
    const stripeEnd = m.bed ? cr : -hl;
    const stripeStart = bonnetOff ? cf + 0.1 : hl;
    if (stripeStart > stripeEnd) {
      ctx.fillRect(stripeEnd, -0.22, stripeStart - stripeEnd, 0.15);
      ctx.fillRect(stripeEnd, 0.07, stripeStart - stripeEnd, 0.15);
    }
    // panel shut lines: bonnet, and the boot lid on three-box cars
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 0.035;
    ctx.beginPath(); ctx.moveTo(cf + 0.1, -hw + 0.3); ctx.lineTo(cf + 0.1, hw - 0.3); ctx.stroke();
    const bootDeck = !m.bed && !hatch;
    if (bootDeck) { ctx.beginPath(); ctx.moveTo(cr - 0.1, -hw + 0.3); ctx.lineTo(cr - 0.1, hw - 0.3); ctx.stroke(); }
    // hot-tuned engines get an air scoop cut into the bonnet
    if (d.loadout.engineTune === 'hot' && !bonnetOff && hl - cf > 0.7) {
      const sx = cf + (hl - cf) * 0.3, sl = Math.min(0.7, (hl - cf) * 0.45);
      ctx.fillStyle = '#1c1c1e'; ctx.fillRect(sx, -0.28, sl, 0.56);
      ctx.fillStyle = css(body, 0.8); ctx.fillRect(sx, -0.28, 0.08, 0.56);
    }
    // engine bay and boot well where those lids came off
    if (bonnetOff) { ctx.fillStyle = css(cabinDark); ctx.fillRect(cf + 0.12, -hw + 0.2, hl - cf - 0.24, hw * 2 - 0.4); }
    if (bootDeck && !d.attached('boot')) {
      ctx.fillStyle = css(cabinDark); ctx.fillRect(-hl + 0.14, -hw + 0.22, cr - 0.12 + hl - 0.14, hw * 2 - 0.44);
      ctx.strokeStyle = '#2c2c2e'; ctx.lineWidth = 0.14;
      ctx.beginPath(); ctx.arc((cr - hl) / 2, 0, Math.min(0.3, (cr + hl) / 2 - 0.25), 0, 6.29); ctx.stroke();
    }
    // crumpled metal: zig-zag fold lines following the dent
    for (let band = 0; band < 3; band++) {
      let open = false;
      ctx.beginPath();
      for (let k = 0; k <= n; k++) {
        const i = k % n;
        if (intr[i] < 0.05) { open = false; continue; }
        const p = topPts[i];
        const depth = Math.min(intr[i], 0.9) * (0.25 + band * 0.3);
        const zig = ((k + band) % 2 ? 1 : -1) * Math.min(0.12, intr[i] * 0.3);
        const x = p.x + nrm[i].x * (depth + zig), y = p.y + nrm[i].y * (depth + zig);
        if (!open) { ctx.moveTo(x, y); open = true; } else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = band === 1 ? 'rgba(255,255,255,0.22)' : 'rgba(15,12,10,0.5)';
      ctx.stroke();
    }
    for (let i = 0; i < n; i++) {
      if (intr[i] < 0.12) continue;
      ctx.fillStyle = css(metal, 1, Math.min(0.5, intr[i] * 0.6));
      ctx.beginPath(); ctx.arc(topPts[i].x, topPts[i].y, Math.min(0.35, intr[i] * 0.5), 0, 6.29); ctx.fill();
    }
    if (!c.wrecked) {
      const lamp = (bx: number, by: number, col: string) => {
        let best = 0, bd = 1e9;
        for (let i = 0; i < n; i++) { const q = df.base[i]; const dd = (q.x - bx) ** 2 + (q.y - by) ** 2; if (dd < bd) { bd = dd; best = i; } }
        if (intr[best] > 0.15) return;
        const p = topPts[best];
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(p.x - Math.sign(bx) * 0.1, p.y, 0.1, 0.17, 0, 0, 6.29);
        ctx.fill();
      };
      lamp(hl, -hw * 0.62, '#fff6c8'); lamp(hl, hw * 0.62, '#fff6c8');
      const tail = c.controls.brake > 0 ? '#ff3020' : '#8a1a12';
      lamp(-hl, -hw * 0.62, tail); lamp(-hl, hw * 0.62, tail);
    }
    ctx.restore();
    iso.screen(ctx);
    }

    // what sits under the bonnet
    if (bonnetOff && !under) {
      // the bay is only as long as what is left of the nose: everything in it gets shoved back toward the firewall
      let nose = hl;
      for (let i = 0; i < n; i++) if (df.base[i].x > 0 && Math.abs(shape[i].y) < 0.6) nose = Math.min(nose, shape[i].x);
      const x0 = cf + 0.2, x1 = Math.max(x0 + 0.25, Math.min(hl - 0.3, nose - 0.2));
      const len = x1 - x0;
      const blockL = Math.min(0.85, len * 0.62, len - 0.1);
      const ex = x0 + blockL / 2 + 0.02;
      const burnt = 1 - Math.max(0, d.engine);
      const eng: RGB = d.fire > 0 ? [190, 90, 30] : mix([122, 120, 116], [42, 32, 26], burnt);
      if (d.loadout.radiator !== 'relocated' && x1 - (ex + blockL / 2) > 0.1) {
        const rc: RGB = mix([168, 118, 62], [60, 44, 30], 1 - d.radiator);
        this.box(W, x1 - 0.08, x1, -hw + 0.32, hw - 0.32, zt - 0.38, zt - 0.06, rc);
      }
      this.box(W, ex - blockL / 2, ex + blockL / 2, -0.34, 0.34, zt - 0.34, zt - 0.02, eng);
      this.box(W, ex - blockL * 0.3, ex + blockL * 0.3, -0.18, 0.18, zt - 0.02, zt + 0.06, mix(eng, [0, 0, 0], 0.3));
    }

    // spare wheel on the tailgate
    if (m.spare && d.attached('boot') && -f.x - f.y > 0.25) {
      let k = 0, bd = 1e9;
      for (let j = 0; j < n; j++) { const q = df.base[j]; const dd = (q.x + hl) ** 2 + q.y ** 2; if (dd < bd) { bd = dd; k = j; } }
      const rr = m.wheelRadius, bx = shape[k].x - 0.14, zc = Math.max(zs + rr * 0.8, zs + m.bodyHeight * 0.5);
      const disc = (rad: number) => Array.from({ length: 14 }, (_, s) => { const t = (s / 14) * Math.PI * 2; return W(bx, Math.cos(t) * rad, zc + Math.sin(t) * rad); });
      this.polyFill(disc(rr), [26, 26, 28]);
      this.polyFill(disc(rr * 0.55), [120, 120, 124]);
    }

    if (!under) drawCab();
    const rw = cwh - m.tumble;
    if (m.roofRails) {
      ctx.strokeStyle = css(c.wrecked ? [30, 30, 30] : [44, 44, 46]);
      ctx.lineWidth = Math.max(1.2, iso.zm * 0.06);
      ctx.beginPath();
      for (const side of [-1, 1]) {
        const a = W(roofR + 0.15, side * (rw - 0.1), zr + 0.07), b = W(roofF - 0.15, side * (rw - 0.1), zr + 0.07);
        ctx.moveTo(iso.px(a[0], a[1]), iso.py(a[0], a[1], a[2])); ctx.lineTo(iso.px(b[0], b[1]), iso.py(b[0], b[1], b[2]));
      }
      ctx.stroke();
    }
    if (!under) {
    // roof number
    if (sq || c.mon) onBody((roofF + roofR) / 2, zr + 0.002); else iso.tiltPlane(ctx, c.pos.x, c.pos.y, c.angle, zr + 0.002 + cz, A, B);
    ctx.save();
    const rcx = (roofF + roofR) / 2;
    ctx.translate(rcx, 0);
    ctx.fillStyle = c.wrecked ? '#444' : '#f4f0e6';
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.2, Math.min(0.5, rw - 0.15, (roofF - roofR) / 2 - 0.05)), 0, 6.29); ctx.fill();
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 0.62px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(c.number), 0, 0.03);
    ctx.restore();
    iso.screen(ctx);
    }

    if (c.mon) {
      // roof lamps, exhaust stacks behind the cab, jagged stripe down the side
      if (!c.wrecked && !under) for (const y of [-0.6, -0.2, 0.2, 0.6]) this.box(W, roofF - 0.22, roofF - 0.05, y - 0.13, y + 0.13, zr, zr + 0.2, [255, 232, 140]);
      if (!under) for (const y of [-0.62, 0.62]) this.stroke3([W(cr - 0.2, y, zt - 0.1), W(cr - 0.2, y, zr + 0.25), W(cr - 0.38, y, zr + 0.4)], [190, 190, 196], 0.13);
      for (const side of [-1, 1]) {
        if (!sideVisible(side)) continue;
        const pts: number[][] = [], y = side * (hw + 0.015), teeth = 9, x0 = hl - 0.4, x1 = -hl + 0.3;
        for (let k = 0; k <= teeth * 2; k++) pts.push(W(x0 + ((x1 - x0) * k) / (teeth * 2), y, zs + (k % 2 ? 0.42 : 0.2)));
        pts.push(W(x1, y, zs + 0.08), W(x0, y, zs + 0.08));
        this.polyFill(pts, c.wrecked ? [50, 46, 42] : [245, 236, 214], 0.92);
      }
      bigWheels!();
    }

    this.anyWayUp = false;
    if (c.isPlayer && !c.wrecked) {
      const x = iso.px(c.pos.x, c.pos.y), y = iso.py(c.pos.x, c.pos.y, (tb ? cgH + 2.3 : zr + 1.1) + cz + Math.sin(time * 5) * 0.1);
      ctx.fillStyle = '#ffd23a';
      ctx.beginPath(); ctx.moveTo(x - 7, y - 9); ctx.lineTo(x + 7, y - 9); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
    }
  }

  protected updateParticles(dt: number) {
    const keep: Particle[] = [];
    for (const p of this.parts) {
      p.life -= dt;
      const settled = (p.k === 'debris' || p.k === 'glass') && p.z <= 0.02;
      if (settled) { if (p.life > -14) keep.push(p); else this.chip(p, p.size, p.c); continue; }
      if (p.life <= 0 && !(p.k === 'debris' || p.k === 'glass')) continue;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      switch (p.k) {
        case 'spark': p.vz -= 14 * dt; if (p.z < 0) { p.z = 0; p.vz *= -0.3; } break;
        case 'debris': case 'glass':
          p.vz -= 16 * dt; if (p.z <= 0) { p.z = 0; p.vx *= 0.3; p.vy *= 0.3; p.vz = Math.abs(p.vz) > 1.5 ? -p.vz * 0.25 : 0; if (p.vz === 0) { p.vx = p.vy = 0; p.life = 0; } } break;
        case 'smoke': case 'steam': p.vx *= 0.98; p.vy *= 0.98; p.size += dt * (p.k === 'smoke' ? 1.2 : 0.8); break;
        case 'fire': p.size *= 1 - dt * 1.5; break;
        case 'dust': p.vx *= 0.95; p.vy *= 0.95; p.size += dt * 0.9; break;
      }
      keep.push(p);
    }
    this.parts = keep;
  }

  protected drawParticles() {
    const ctx = this.ctx, iso = this.iso;
    for (const p of this.parts) {
      const t = Math.max(0, p.life / p.max);
      const x = iso.px(p.x, p.y), y = iso.py(p.x, p.y, p.z);
      switch (p.k) {
        case 'spark': {
          ctx.strokeStyle = `rgba(255,${180 + 70 * t | 0},${60 + 120 * t | 0},${t})`;
          ctx.lineWidth = 1.6;
          const x2 = iso.px(p.x - p.vx * 0.03, p.y - p.vy * 0.03), y2 = iso.py(p.x - p.vx * 0.03, p.y - p.vy * 0.03, p.z - p.vz * 0.03);
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
          break;
        }
        case 'smoke': case 'steam': case 'dust': {
          const a = p.k === 'steam' ? 0.45 * t : p.k === 'dust' ? 0.3 * t : 0.55 * t;
          ctx.fillStyle = css(p.c, 1, a);
          ctx.beginPath(); ctx.arc(x, y, p.size * iso.zm * 0.5, 0, 6.29); ctx.fill();
          break;
        }
        case 'fire': {
          ctx.fillStyle = `rgba(255,${120 + 120 * t | 0},30,${0.85 * t})`;
          ctx.beginPath(); ctx.arc(x, y, p.size * iso.zm * 0.5, 0, 6.29); ctx.fill();
          break;
        }
        case 'debris': case 'glass': {
          if (p.z <= 0.02) break;
          ctx.fillStyle = css(p.c);
          const s = p.size * iso.zm;
          ctx.fillRect(x - s / 2, y - s / 2, s, s * 0.6);
          break;
        }
      }
    }
  }
}
