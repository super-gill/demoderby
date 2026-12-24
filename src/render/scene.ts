import { Arena, Jump, Wall, distToLine, groundAt, wallTopAt } from '../sim/arena';
import { Car } from '../sim/car';
import { OFF_ROAD, pairAt } from '../sim/data';
import { SoftGround } from '../sim/dirt';
import { footOf, rolling } from '../sim/pose';
import { Rng, Vec } from '../sim/vec';
import type { PanelId } from '../sim/damage';
import { SimEvent, World } from '../sim/world';
import { ABOARD, CREAM } from './caravan';
import { css, rgb, RGB } from './color';
import { DUST, paintDesert } from './desert';
import { type Soak, inPool } from '../sim/pool';

type PKind = 'spark' | 'smoke' | 'steam' | 'fire' | 'dust' | 'debris' | 'glass' | 'drop' | 'spray' | 'clod';
interface Particle { k: PKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; c: RGB }
interface LoosePanel { x: number; y: number; z: number; vx: number; vy: number; vz: number; ang: number; spin: number; flip: number; flipRate: number; l: number; w: number; col: RGB; rest: number; /** m thick, if it is more than a sheet, and a stripe across it */ h?: number; band?: RGB }
interface LooseWheel { x: number; y: number; vx: number; vy: number; z: number; vz: number; ang: number; spin: number }
/** an axle as drawn: hub centre, which way it runs across the truck, which way is up from it, and the truck's own forward */
interface Axle { o: number[]; L: number[]; U: number[]; F: number[] }
/** drawn suspension state of a monster truck, eased so wheels swing rather than jump */
interface Rig { travel: number[]; tilt: number[]; hub: number[]; rate: number[] }

/** px per metre on the floor texture; a very big place gets fewer, or it would not fit in memory */
const FLOOR_RES = 12, FLOOR_RES_BIG = 8;
const MARGIN = 26;
/** most bits in the air at once */
const MOST = 3000;
const MUDDY: RGB = [74, 54, 38], FOAM: RGB = [226, 232, 230], MURK: RGB = [150, 152, 138];

/** how thick the walls are drawn, m */
export const WALL_DEEP = 0.7;

/**
 * Everything about the picture that is not drawing: where the camera is following, the dust, sparks and loose parts
 * thrown off by what happens in the simulation, and how the arena floor is painted. The renderer built on it decides
 * how those look.
 */
export abstract class Scene {
  /** the clear sheet over the 3D picture, for the HUD */
  ctx: CanvasRenderingContext2D;
  /** size of the view in CSS pixels, and device pixels to each */
  W = 0;
  H = 0;
  dpr = 1;
  /** pixels per metre in the fixed view */
  zm = 26;
  cam = { x: 0, y: 0, z: 0 };
  followId = -1;
  shake = 0;
  zoomMul = 1;
  protected parts: Particle[] = [];
  protected loose: LooseWheel[] = [];
  protected panels: LoosePanel[] = [];
  protected res = FLOOR_RES;
  protected floor!: HTMLCanvasElement;
  protected fb = { minX: 0, minY: 0 };
  /** each wall and its outline on the ground */
  protected walls: { wall: Wall; pts: Vec[] }[] = [];
  protected prevWheels = new Map<number, Vec[]>();
  /** how hard each engine with open pipes was working last frame */
  private power = new Map<number, number>();
  /** how much mud is stuck to each vehicle, 0 to 1 */
  protected muck = new Map<number, number>();
  /** 0..1, how worked up the crowd is */
  excitement = 0;
  protected rigs = new Map<number, Rig>();
  protected frameDt = 0;
  protected arena!: Arena;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const d = Math.min(devicePixelRatio || 1, 2);
    this.dpr = d;
    this.W = innerWidth;
    this.H = innerHeight;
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
    this.power.clear();
    this.muck.clear();
    this.rigs.clear();
    this.buildFloor(arena);
    const same = (p: Vec, q: Vec) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01;
    // where two lengths of wall meet at an angle their backs are cut to the same corner, so there is no gap or overlap
    const back = (w: Wall, o: Wall | undefined, p: Vec) => {
      const k = o ? WALL_DEEP / Math.max(0.3, 1 + w.n.x * o.n.x + w.n.y * o.n.y) : WALL_DEEP;
      return { x: p.x - (w.n.x + (o ? o.n.x : 0)) * k, y: p.y - (w.n.y + (o ? o.n.y : 0)) * k };
    };
    this.walls = arena.walls.map((w) => {
      const before = arena.walls.find((o) => o !== w && same(o.b, w.a)), after = arena.walls.find((o) => o !== w && same(o.a, w.b));
      return { wall: w, pts: [w.a, w.b, back(w, after, w.b), back(w, before, w.a)] };
    });
  }

  /** a length of tyre mark or scrape */
  protected abstract skid(a: Vec, b: Vec, width: number, c: RGB, alpha: number): void;
  /** a round stain */
  protected abstract blot(p: Vec, r: number, c: RGB, alpha: number): void;
  /** a flake of paint or glass left lying */
  protected abstract chip(p: Vec, size: number, c: RGB): void;
  /** a bar between two points in the world */
  protected abstract bar(a: number[], b: number[], c: RGB, width: number): void;

  protected buildFloor(a: Arena) {
    const b = a.bounds;
    this.res = b.maxX - b.minX > 420 ? FLOOR_RES_BIG : FLOOR_RES;
    const minX = b.minX - MARGIN, minY = b.minY - MARGIN;
    const w = (b.maxX - b.minX + MARGIN * 2) * this.res, h = (b.maxY - b.minY + MARGIN * 2) * this.res;
    this.fb = { minX, minY };
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    this.floor = c;
    const rng = new Rng(7);
    g.fillStyle = '#2f3428';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `rgba(${rng.int(30, 70)},${rng.int(40, 70)},${rng.int(25, 45)},0.35)`;
      g.fillRect(rng.next() * w, rng.next() * h, 6 + rng.next() * 20, 6 + rng.next() * 20);
    }
    g.setTransform(this.res, 0, 0, this.res, -minX * this.res, -minY * this.res);
    if (a.desert) return paintDesert(g, a, minX, minY, w / this.res, h / this.res);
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
    // old ruts, only painted on, so not where the ground can have real ones
    g.lineWidth = 0.35;
    for (let i = 0; i < (a.centerline || a.terrain instanceof SoftGround ? 0 : 40); i++) {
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

  /** the sand, for dust thrown off it */
  private get dirt(): RGB { return this.arena.moor ? DUST.moor : this.arena.desert ? DUST.desert : [150, 120, 90]; }
  /** height of rolling ground, for effects that are placed so far above the floor */
  private under(p: Vec) { return this.arena.terrain ? groundAt(this.arena, p) : 0; }

  protected emit(k: PKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: RGB) {
    if (this.parts.length > MOST) this.parts.shift();
    this.parts.push({ k, x, y, z, vx, vy, vz, life, max: life, size, c });
  }

  handleEvents(world: World, events: SimEvent[], playerId: number) {
    const me = world.car(playerId);
    for (const e of events) {
      const g = 'x' in e ? this.under(e) : 0;
      if (e.t === 'splash') {
        const c = world.car(e.car);
        if (c) this.crown(c, e.of, e.z, e.s);
        if (e.of === 'mud') this.muck.set(e.car, Math.min(1, (this.muck.get(e.car) ?? 0) + 0.35 * e.s));
        this.excitement = Math.min(1, this.excitement + 0.3 * e.s);
        if (e.car === playerId) this.shake = Math.max(this.shake, 7 * e.s);
      } else if (e.t === 'impact') {
        const s = e.s * e.loud;
        const n = Math.min(40, Math.floor(s * 2));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, sp = 3 + Math.random() * s * 0.9;
          this.emit('spark', e.x, e.y, g + 0.5 + Math.random() * 0.4, Math.cos(a) * sp, Math.sin(a) * sp, 1 + Math.random() * 4, 0.25 + Math.random() * 0.3, 1, [255, 210, 90]);
        }
        if (s > 6) {
          const cars = [world.car(e.a), e.b >= 0 ? world.car(e.b) : undefined].filter(Boolean) as Car[];
          for (const c of cars) {
            const k = Math.min(10, Math.floor((s - 5) / 1.5));
            for (let i = 0; i < k; i++) {
              const a = Math.random() * 6.28, sp = 1 + Math.random() * 5;
              this.emit(Math.random() < 0.4 ? 'glass' : 'debris', e.x, e.y, 0.7, Math.cos(a) * sp + c.vel.x * 0.4, Math.sin(a) * sp + c.vel.y * 0.4, 2 + Math.random() * 4, 6, 0.15 + Math.random() * 0.25, Math.random() < 0.4 ? [190, 225, 235] : rgb(c.color));
            }
            for (let i = 0; i < 4; i++) this.emit('dust', e.x, e.y, g + 0.3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.6, 1.2, 1.2, [150, 125, 95]);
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
          this.emit('spark', e.x, e.y, g + 0.4, Math.cos(a) * 4, Math.sin(a) * 4, 2, 0.2, 1, [255, 200, 80]);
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
        if (c.model.trailer) { this.wallOff(c, e.panel); continue; }
        const m = c.model, hl = m.length / 2, hw = m.width / 2;
        const cf = m.cabinFront, cr = m.cabinRear;
        const spec: Record<string, [number, number, number, number]> = {
          bonnet: [(cf + hl) / 2, 0, hl - cf, hw * 2 - 0.3], boot: [(cr - hl) / 2, 0, Math.max(0.5, cr + hl), hw * 2 - 0.3],
          wingL: [hl - 0.7, -hw, 0.95, 0.45], wingR: [hl - 0.7, hw, 0.95, 0.45],
          doorL: [(cf + cr) / 2 + 0.2, -hw, 1.1, 0.6], doorR: [(cf + cr) / 2 + 0.2, hw, 1.1, 0.6],
          bumperF: [hl, 0, 0.22, hw * 2 - 0.2], bumperR: [-hl, 0, 0.22, hw * 2 - 0.2],
          roof: [(cf + cr) / 2, 0, cf - cr - 0.5, hw * 2 - 0.5],
        };
        if (m.bus) {
          spec.boot = [-hl, 0, 0.7, hw * 1.5];
          for (const s of [-1, 1]) spec[s < 0 ? 'doorL' : 'doorR'] = [(c.damage.cab.door + cf) / 2, s * hw, 1.1, 0.9];
        }
        const [lx, ly, l, w] = spec[e.panel];
        const p = c.toWorld(lx, ly);
        const ox = p.x - c.pos.x, oy = p.y - c.pos.y, ol = Math.hypot(ox, oy) || 1;
        const bumper = e.panel.startsWith('bumper');
        const col: RGB = bumper ? (m.bumper === 'chrome' ? [196, 196, 200] : [50, 50, 54]) : rgb(c.color);
        const high = Math.max(0, c.z - groundAt(this.arena, c.pos));
        this.fling({ x: p.x, y: p.y, z: high + m.rideHeight + m.bodyHeight * 0.7, vx: c.vel.x * 0.7 + (ox / ol) * 3, vy: c.vel.y * 0.7 + (oy / ol) * 3, vz: 3 + Math.random() * 2,
          ang: c.angle, spin: (Math.random() - 0.5) * 6, flip: 0, flipRate: (Math.random() - 0.5) * 14, l, w, col, rest: 0 });
        for (let i = 0; i < 6; i++) this.emit('debris', p.x, p.y, 0.8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 3, 0.7, 0.8, col);
      } else if (e.t === 'spill') {
        const c = world.car(e.car), { size: [l, w, h], col } = ABOARD[e.what];
        if (!c) continue;
        const dx = e.x - c.pos.x, dy = e.y - c.pos.y, q = Math.hypot(dx, dy) || 1, out = 1.5 + Math.random() * 2.5;
        this.fling({ x: e.x, y: e.y, z: Math.max(0.1, e.z - groundAt(this.arena, e)), vx: c.vel.x * 0.75 + (dx / q) * out, vy: c.vel.y * 0.75 + (dy / q) * out, vz: 1.5 + Math.random() * 2.5, ang: Math.random() * 6, spin: (Math.random() - 0.5) * 7, flip: 0, flipRate: (Math.random() - 0.5) * 9, l, w, h, col, rest: 0 });
        this.excitement = Math.min(1, this.excitement + 0.1);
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
          this.emit('dust', e.x + Math.cos(a) * 1.8, e.y + Math.sin(a) * 1.8, 0.2 + groundAt(this.arena, e), Math.cos(a) * sp, Math.sin(a) * sp, 0.8, 1.3, 1.5, this.dirt);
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

  private fling(p: LoosePanel) {
    this.panels.push(p);
    if (this.panels.length > 140) this.panels.shift();
  }

  /** a wall of a caravan, or its roof: it goes in one piece, standing up as it was, and falls over */
  private wallOff(c: Car, id: PanelId) {
    const m = c.model, hl = m.length / 2, hw = m.width / 2, H = m.cabinHeight, paint = rgb(c.color), up = Math.PI / 2;
    const [lx, ly, l, w, turn, stands]: [number, number, number, number, number, boolean] = id === 'roof' ? [0, 0, m.length - 0.4, m.width, 0, false] : id === 'bonnet' ? [hl, 0, H, m.width - 0.1, 0, true] : id === 'boot' ? [-hl, 0, H, m.width - 0.1, Math.PI, true]
      : id === 'bumperF' ? [hl + 0.3, 0, 0.6, 0.6, 0, false] : id === 'bumperR' ? [-hl, 0, 0.2, m.width, 0, false] : [(id.startsWith('wing') ? 0.5 : -0.5) * hl, (id.endsWith('L') ? -1 : 1) * hw, H, hl, id.endsWith('L') ? -up : up, true];
    const p = c.toWorld(lx, ly), a = c.angle + turn, away = id === 'roof' ? 0 : 1.2 + Math.random() * 1.8, high = Math.max(0, c.z - groundAt(this.arena, c.pos)) + m.rideHeight + m.bodyHeight;
    this.fling({ x: p.x, y: p.y, z: high + (id === 'roof' ? H : 0), vx: c.vel.x * 0.7 + Math.cos(a) * away, vy: c.vel.y * 0.7 + Math.sin(a) * away, vz: id === 'roof' ? 3.5 : 1.2 + Math.random() * 1.5, ang: a, spin: (Math.random() - 0.5) * 2.5,
      flip: stands ? up : 0, flipRate: stands ? -1.5 - Math.random() * 3 : (Math.random() - 0.5) * 5, l, w, h: id === 'bumperF' ? 0.3 : 0.05, col: id === 'bumperF' ? [58, 104, 176] : CREAM, band: stands ? paint : undefined, rest: 0 });
    // splinters and stuffing
    for (let i = 0; i < 14; i++) this.emit('debris', p.x, p.y, high + Math.random() * 1.2, c.vel.x * 0.5 + (Math.random() - 0.5) * 6, c.vel.y * 0.5 + (Math.random() - 0.5) * 6, 1 + Math.random() * 3, 6, 0.12 + Math.random() * 0.3, Math.random() < 0.5 ? [186, 150, 104] : Math.random() < 0.6 ? CREAM : [244, 226, 120]);
    this.excitement = Math.min(1, this.excitement + 0.25);
  }

  /** a splash: a crown of it thrown out all round, most of it the way the vehicle is going, and a sheet up each side */
  private crown(c: Car, of: 'water' | 'mud', z: number, s: number) {
    const mud = of === 'mud', n = Math.round((mud ? 90 : 210) * Math.min(1.6, s) + 15), f = c.forward, r = c.right;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, x = c.halfL * (1 - Math.random() * 1.7), y = side * c.halfW * (0.7 + Math.random() * 0.4), p = c.toWorld(x, y);
      const out = side * (1.5 + Math.random() * 7) * Math.sqrt(s), on = c.speed * (0.25 + Math.random() * 0.55), up = (2 + Math.random() * 10) * Math.sqrt(s) * (mud ? 0.8 : 1);
      this.sling(mud, p.x, p.y, z + 0.1, f.x * on + r.x * out, f.y * on + r.y * out, up, 0.7 + s * 0.4);
    }
  }
  /** one lump or sheet of it */
  private sling(mud: boolean, x: number, y: number, z: number, vx: number, vy: number, vz: number, big = 1) {
    if (mud) { const k = 0.7 + Math.random() * 0.5; this.emit('clod', x, y, z, vx, vy, vz, 4, (0.08 + Math.random() ** 3 * 0.26) * big, [MUDDY[0] * k, MUDDY[1] * k, MUDDY[2] * k]); return; }
    if (Math.random() < 0.4) this.emit('spray', x, y, z, vx * 0.9, vy * 0.9, vz * 0.9, 0.45 + Math.random() * 0.5, (0.25 + Math.random() * 0.5) * big, Math.random() < 0.6 ? FOAM : MURK);
    else this.emit('drop', x, y, z, vx, vy, vz, 3, (0.05 + Math.random() * 0.09) * big, Math.random() < 0.7 ? FOAM : MURK);
  }
  /** what it throws up as it goes: a bow wave off each side at the front, and whatever its treads pick up out behind */
  private wash(c: Car, soak: Soak, dt: number) {
    const mud = soak.pool.of === 'mud', z = soak.pool.level, f = c.forward, r = c.right, gear = c.rig.gear, n = Math.min(6, (soak.work / 40000 + c.speed * 0.05) * dt * 60);
    for (let i = 0; i < n * 2; i++) if (Math.random() < n * 2 - i) {
      const side = i % 2 ? 1 : -1, p = c.toWorld(c.halfL * (0.9 - Math.random() * 0.9), side * c.halfW), v = c.speed;
      const out = side * (0.8 + Math.random() * 0.34 * v), on = v * (0.35 + Math.random() * 0.4), up = 1 + Math.random() * 0.33 * v;
      this.sling(mud, p.x, p.y, z + 0.05, f.x * on + r.x * out, f.y * on + r.y * out, up, 0.6 + Math.min(1, v / 25));
    }
    const { corners, axles } = gear.spec;
    for (const i of corners.slice(2)) {
      const slip = Math.abs(gear.tread[i]), way = Math.sign(gear.tread[i]), k = slip * dt * 2.2;
      for (let q = 0; q < k; q++) if (Math.random() < k - q) {
        const p = c.toWorld(-way * c.halfL * 0.95, c.wheelLocal(i).y + (Math.random() - 0.5) * axles[i >> 1].width), back = way * slip * (0.1 + Math.random() * 0.35);
        this.sling(mud, p.x, p.y, z + 0.15, c.vel.x * 0.6 - f.x * back + (Math.random() - 0.5) * 2, c.vel.y * 0.6 - f.y * back + (Math.random() - 0.5) * 2, slip * (0.08 + Math.random() * 0.2), 0.7);
      }
    }
  }

  /** the air that gets out from under a cushion takes whatever is lying about with it: spray, or dust */
  private blowOut(c: Car, dt: number) {
    const { air } = c.rig, { over } = air, q = c.model.cushion!, low = air.borne > 0.3;
    if (!low || air.full < 0.3) return;
    const loose = over ? 1 : this.arena.terrain ? 0.5 : 0.16, n = air.full * loose * (26 + c.speed * 2.2) * dt;
    for (let i = 0; i < n; i++) if (Math.random() < n - i) {
      const a = Math.random() * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), k = 1 / Math.max(Math.abs(x), Math.abs(y)), p = c.toWorld((x * k * q.long) / 2 * 1.05, (y * k * q.wide) / 2 * 1.1);
      const f = c.forward, r = c.right, out = 2 + Math.random() * 3.5, vx = (f.x * x + r.x * y) * out + c.vel.x * 0.35, vy = (f.y * x + r.y * y) * out + c.vel.y * 0.35;
      if (over) this.sling(over.of === 'mud', p.x, p.y, over.level + 0.05, vx, vy, 0.8 + Math.random() * 2.4, over.of === 'mud' ? 0.35 : 0.6);
      else this.emit('dust', p.x, p.y, Math.max(0, c.z) + 0.1, vx, vy, 0.4 + Math.random() * 0.7, 0.7 + Math.random() * 0.8, 0.5 + c.speed * 0.015, this.dirt);
    }
  }

  /** Per-frame continuous effects: skids, smoke, steam, fire, leaks. */
  protected carEffects(c: Car, dt: number) {
    const prev = this.prevWheels.get(c.id);
    const cur = c.wheels.map((w) => ({ x: w.x, y: w.y }));
    // a track marks the ground and throws up dirt at its ends
    const d = c.damage, ends = c.rig.gear.spec.corners;
    // mud sticks until it is washed off or has shaken itself loose
    const soak = c.rig.soak, was = this.muck.get(c.id) ?? 0, muddy = soak?.pool.of === 'mud' ? Math.min(1, was + dt * (0.15 + c.speed * 0.05)) : soak ? Math.max(0, was - dt * 0.5) : was - was * dt * 0.012;
    if (was || muddy) this.muck.set(c.id, muddy);
    if (soak) this.wash(c, soak, dt);
    if (c.model.cushion) this.blowOut(c, dt);
    else if (muddy > 0.5 && prev && c.speed > 1 && c.rig.gear.down) for (const i of ends) this.skid(prev[i], cur[i], c.model.monster ? c.model.monster.tyreWidth * 0.9 : 0.24, MUDDY, (muddy - 0.5) * 0.25);
    if (prev && !soak) {
      const dirt = this.arena.terrain instanceof SoftGround ? this.arena.terrain : null;
      for (const i of ends) {
        const w = c.wheels[i];
        // where the ground gives, the rut is the mark
        if (dirt?.ruts(w.x, w.y)) continue;
        const off = d.wheelOff[i];
        const mark = Math.max(w.slip * 0.6, w.spin);
        const up = c.truck ? footOf(c, i) : c.rig.gear.load[i] ? 0 : 9;
        if ((mark > 0.12 || off) && c.speed > 1 && !(up > 0.1 && up - Math.max(groundAt(this.arena, w), wallTopAt(this.arena, w)) > 0.1))
          this.skid(prev[i], cur[i], off ? 0.12 : c.truck ? pairAt(c.model, i >> 1).width * 0.93 : 0.28, off ? [200, 190, 170] : [35, 25, 15], off ? 0.35 : Math.min(0.32, mark * 0.3));
      }
      if (this.arena.desert && c.truck && !rolling(c)) for (const i of ends) {
        // sand takes a track from every tyre that is on it, and the back wheels throw it up behind
        const w = c.wheels[i];
        if (c.speed < 1 || footOf(c, i) - groundAt(this.arena, w) > 0.1) continue;
        if (!dirt?.ruts(w.x, w.y)) this.skid(prev[i], cur[i], pairAt(c.model, i >> 1).width * 0.9, [96, 62, 36], 0.13);
        const side = i % 2 ? 1 : -1, r = c.right;
        if (i >= ends[2] && Math.random() < dt * Math.min(45, c.speed * 1.6) * (this.arena.moor ? 0.25 : 1))
          this.emit('dust', w.x, w.y, 0.2 + footOf(c, i), c.vel.x * 0.12 + r.x * side + (Math.random() - 0.5) * 2, c.vel.y * 0.12 + r.y * side + (Math.random() - 0.5) * 2, 1 + Math.random() * 1.2, 0.9 + Math.random() * 1.3, 0.8 + c.speed * 0.02, this.dirt);
      }
      for (const i of ends) {
        const w = c.wheels[i];
        if ((w.slip > 0.4 || w.spin > 0.3) && Math.random() < 0.35 * Math.min(1.5, w.slip + w.spin) && c.speed > 3)
          this.emit('dust', w.x, w.y, 0.2 + (c.truck ? footOf(c, i) : Math.max(0, c.z)), -c.vel.x * 0.1 + (Math.random() - 0.5), -c.vel.y * 0.1 + (Math.random() - 0.5), 0.8, 1 + Math.random(), 0.7, this.dirt);
        if (d.wheelOff[i] && c.speed > 3 && Math.random() < 0.6)
          this.emit('spark', w.x, w.y, 0.05, -c.vel.x * 0.3 + (Math.random() - 0.5) * 3, -c.vel.y * 0.3 + (Math.random() - 0.5) * 3, 1.5, 0.2, 1, [255, 210, 120]);
      }
    }
    this.prevWheels.set(c.id, cur);

    const mid = d.layout === 'middle', front = c.toWorld(mid ? d.components().engine.x : c.halfL * (d.layout === 'tail' ? -0.85 : 0.65), 0); // where the engine is
    const rear = c.toWorld(mid ? d.components().fuel.x : -c.halfL * 0.7, 0), up = this.under(c.pos) && c.z;
    if (c.wrecked) {
      if (Math.random() < dt * 12) this.emit('smoke', front.x, front.y, up + 1, (Math.random() - 0.5), (Math.random() - 0.5), 1.8, 3.5, 1.2, [35, 33, 32]);
      return;
    }
    // open pipes spit flame, most of all just after the driver lifts off
    if (c.model.pipes) {
      const power = c.controls.throttle, lifted = (this.power.get(c.id) ?? 0) > 0.5 && power < 0.5;
      this.power.set(c.id, power);
      for (const [x, y, z] of c.model.pipes) if (Math.random() < (lifted ? 0.8 : power * dt * 1.5) * d.engine) {
        const { body } = c.rig, r = body.out(x, y, z - c.handling.cgHeight), s = Math.sign(y), v = (k: number) => body.v[k] + body.Y[k] * s * 1.5 + body.Z[k] * 1.5;
        this.emit('fire', body.p[0] + r[0], body.p[1] + r[1], body.p[2] + r[2], v(0), v(1), v(2), 0.14, 0.22, [255, 170, 60]);
      }
    }
    if (d.engine < 0.6 && Math.random() < dt * (0.6 - d.engine) * 25)
      this.emit('smoke', front.x, front.y, up + 0.9, (Math.random() - 0.5), (Math.random() - 0.5), 1.4, 2.5, 0.7, d.engine < 0.3 ? [30, 30, 30] : [80, 80, 80]);
    if ((d.temp > 114 || d.radiator < 0.55) && Math.random() < dt * (d.temp > 114 ? 30 : 10))
      this.emit('steam', front.x, front.y, up + 1.0, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, 2.2, 1.2, 0.5, [235, 240, 245]);
    if (d.fire > 0) {
      for (let i = 0; i < 2; i++) this.emit('fire', rear.x + (Math.random() - 0.5), rear.y + (Math.random() - 0.5), up + 0.9, (Math.random() - 0.5), (Math.random() - 0.5), 2.5, 0.5, 0.6, [255, 140, 30]);
      if (Math.random() < dt * 15) this.emit('smoke', rear.x, rear.y, up + 1.4, 0, 0, 1.8, 3, 1, [25, 25, 25]);
    }
    if (d.radiator < 0.75 && d.coolant > 0.02 && Math.random() < dt * 4)
      this.blot(front, 0.25 + Math.random() * 0.3, [40, 70, 40], 0.25);
  }

  /** move the camera on and let every car leave its marks, smoke and dust */
  protected advance(world: World, dt: number) {
    this.frameDt = dt;
    const follow = world.car(this.followId) ?? world.cars[0];
    // camera
    const baseZoom = Math.max(14, Math.min(40, Math.min(this.W, this.H) / 34)) * this.zoomMul * (follow?.truck || follow?.model.bus ? 0.86 : 1);
    this.zm += (baseZoom - this.zm) * Math.min(1, dt * 4);
    if (follow) {
      const tx = follow.pos.x + follow.vel.x * 0.35, ty = follow.pos.y + follow.vel.y * 0.35;
      const k = Math.min(1, dt * 4);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
      this.cam.z += ((this.arena.terrain ? groundAt(this.arena, follow.pos) : 0) - this.cam.z) * Math.min(1, dt * 2.5);
    }
    this.shake = Math.max(0, this.shake - dt * 40);
    this.excitement = Math.max(0, this.excitement - dt * 0.4);

    for (const c of world.cars) this.carEffects(c, dt);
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

  /** visual exaggeration of suspension movement so it reads from a distance */
  static ROLL_VIS = 1.8;

  /**
   * Where each solid axle sits. The simulation gives every wheel its own height; here the pair on an axle is
   * tied together: the axle slides up and down with the suspension and tips from side to side, but it always
   * stays its own length and under its own end of the truck.
   */
  protected axles(c: Car, W: (x: number, y: number, z: number) => number[]): Axle[] {
    const { gear } = c.rig, pairs = [pairAt(c.model, 0), pairAt(c.model, 1)], radii = pairs.map((p) => p.radius);
    let rig = this.rigs.get(c.id);
    const fresh = !rig;
    if (!rig) this.rigs.set(c.id, rig = { travel: [...radii], tilt: [0, 0], hub: [radii[0], radii[0], radii[1], radii[1]], rate: [0, 0, 0, 0] });
    const dt = this.frameDt, ease = fresh ? 1 : 1 - Math.exp(-dt * 22);
    if (dt > 0) for (let i = 0; i < 4; i++) rig.rate[i] += (Math.abs(gear.tread[i]) / radii[i >> 1] - rig.rate[i]) * Math.min(1, dt * 10);
    const o0 = W(0, 0, 0);
    const unit = (p: number[]) => p.map((q, k) => q - o0[k]);
    const F = unit(W(1, 0, 0)), Y = unit(W(0, 1, 0)), Z = unit(W(0, 0, 1));
    const lim = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
    return [0, 1].map((a) => {
      const { radius: R, y: wy } = pairs[a], base = W(c.wheelBase(a * 2).x, 0, 0), l = gear.comp[a * 2], r = gear.comp[a * 2 + 1];
      const travel = lim(R + (l + r) / 2, R - 0.42, R + 0.55);
      const tilt = lim(Math.asin(lim((r - l) / (2 * wy), -0.9, 0.9)), -0.42, 0.42);
      rig!.travel[a] += (travel - rig!.travel[a]) * ease;
      rig!.tilt[a] += (tilt - rig!.tilt[a]) * ease;
      const ca = Math.cos(rig!.tilt[a]), sa = Math.sin(rig!.tilt[a]);
      return { o: base.map((q, k) => q + Z[k] * rig!.travel[a]), L: Y.map((q, k) => q * ca + Z[k] * sa), U: Z.map((q, k) => q * ca - Y[k] * sa), F };
    });
  }

  /**
   * The same for a trophy truck, one entry per wheel: each front wheel rides up and down on its own arms, the back pair
   * share a solid axle.
   */
  protected hubs(c: Car, W: (x: number, y: number, z: number) => number[]): Axle[] {
    // (with the engine in the tail there is no axle across there, and each back wheel goes its own way too)
    const { droop, travel } = { ...OFF_ROAD, ...c.model.monster! }, apart = c.model.layout === 'tail';
    this.axles(c, W); // keeps the wheels' spin rate
    const rig = this.rigs.get(c.id)!, o = W(0, 0, 0), dir = (p: number[]) => p.map((q, k) => q - o[k]);
    const F = dir(W(1, 0, 0)), Y = dir(W(0, 1, 0)), Z = dir(W(0, 0, 1)), ease = 1 - Math.exp(-this.frameDt * 40);
    for (let i = 0; i < 4; i++) {
      const { radius: R } = pairAt(c.model, i >> 1);
      rig.hub[i] += (Math.max(R - droop, Math.min(R + travel - droop, R + c.rig.gear.comp[i])) - rig.hub[i]) * ease;
    }
    return [0, 1, 2, 3].map((i) => {
      const base = W(c.wheelBase(i).x, 0, 0), own = i < 2 || apart, h = own ? rig.hub[i] : (rig.hub[2] + rig.hub[3]) / 2;
      const t = own ? 0 : Math.asin(Math.max(-0.5, Math.min(0.5, (rig.hub[3] - rig.hub[2]) / (2 * pairAt(c.model, 1).y)))), ca = Math.cos(t), sa = Math.sin(t);
      return { o: base.map((q, k) => q + Z[k] * h), L: Y.map((q, k) => q * ca + Z[k] * sa), U: Z.map((q, k) => q * ca - Y[k] * sa), F };
    });
  }

  /** a trophy truck's arms, back axle and long shocks */
  private linkage(c: Car, W: (x: number, y: number, z: number) => number[], hubs: Axle[]) {
    const m = c.model, z0 = m.rideHeight, zt = z0 + m.bodyHeight, x = c.wheelBase(0).x, xr = c.wheelBase(2).x, wide = m.width / 1.6, back = pairAt(m, 1).y, apart = m.layout === 'tail', tucked = apart || (m.monster!.travel ?? 1) < 0.4; // short springs stay under the bodywork
    const steel: RGB = [98, 98, 104], shock: RGB = [235, 235, 238], coil: RGB = c.wrecked ? [60, 50, 46] : [250, 196, 40];
    const at = (i: number, y: number) => hubs[i].o.map((q, k) => q + hubs[i].L[k] * y);
    const spring = (top: number[], low: number[]) => {
      const p = (t: number) => top.map((q, k) => q + (low[k] - q) * t);
      this.bar(top, low, shock, 0.07); this.bar(p(0.08), p(0.62), coil, 0.16);
    };
    if (!apart) { this.bar(at(2, -back), at(2, back), [52, 52, 56], 0.2); this.bar(at(2, 0), at(2, 0), [74, 74, 80], 0.42); }
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1, wy = pairAt(m, i >> 1).y, hub = at(i, s * (wy - 0.2 * wide));
      if (i < 2) {
        for (const d of [-0.35, 0.35]) this.bar(W(x + d * wide, s * 0.28 * wide, z0 - 0.02), hub, steel, 0.08);
        spring(W(x - 0.25, s * 0.55 * wide, zt + (tucked ? -0.14 : 0.1)), at(i, s * (wy - 0.38 * wide)));
      } else if (apart) {
        // a boxed arm trailing back from under the seat to each hub, and the drive to it out of the gearbox
        this.bar(W(xr + 0.95 * wide, s * 0.4 * wide, z0 + 0.04), hub, steel, 0.11);
        this.bar(W(xr + 0.05, s * 0.12, z0 + 0.12), hub, [52, 52, 56], 0.07);
        spring(W(xr + 0.32, s * 0.5 * wide, zt - 0.04), at(i, s * (wy - 0.3 * wide)));
      } else {
        this.bar(W(xr + Math.min(1.35, m.handling.wheelbase! * 0.42), s * 0.5 * wide, z0 + 0.02), at(i, s * 0.62 * wide), steel, 0.1);
        spring(W(xr + 0.35, s * 0.62 * wide, zt + (tucked ? -0.1 : 0.26)), at(i, s * 0.66 * wide));
      }
    }
  }

  /** ladder frame, axles, links and shocks between the body and the wheels */
  protected undercarriage(c: Car, W: (x: number, y: number, z: number) => number[], axles: Axle[]) {
    if (c.model.monster!.light) return this.linkage(c, W, axles);
    const wy = c.model.monster!.wheelY;
    const on = (a: number, y: number) => axles[a].o.map((q, k) => q + axles[a].L[k] * y);
    const tube: RGB = c.wrecked ? [40, 38, 36] : [214, 176, 52];
    const steel: RGB = [92, 92, 98];
    for (const a of [1, 0]) { this.bar(on(a, -wy), on(a, wy), [48, 48, 52], 0.3); this.bar(on(a, 0), on(a, 0), [70, 70, 76], 0.52); }
    // rails under the body, a lower pair under those, and how much longer or shorter it all is than on Big Doris
    const z0 = c.model.rideHeight, high = z0 - 0.1, low = z0 - 0.57, k = c.model.length / 5;
    for (const y of [-0.5, 0.5]) {
      this.bar(W(2.1 * k, y, high), W(-2.2 * k, y, high), tube, 0.12);
      this.bar(W(1.3 * k, y, low), W(-1.4 * k, y, low), tube, 0.12);
      for (const x of [1.3 * k, 0, -1.4 * k]) this.bar(W(x, y, low), W(x + Math.sign(x) * 0.5 * k, y, high), tube, 0.1);
    }
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1, a = i < 2 ? 0 : 1, h = on(a, s * wy * 0.55);
      this.bar(W((a ? -0.45 : 0.35) * k, s * 0.5, low), h, steel, 0.1);
      const top = W(c.wheelBase(i).x + (a ? 0.35 : -0.35), s * 0.35 * c.model.width, z0 + 0.13);
      this.bar(top, h, [225, 225, 228], 0.08);
      const at = (t: number) => [0, 1, 2].map((q) => top[q] + (h[q] - top[q]) * t);
      this.bar(at(0.1), at(0.6), c.wrecked ? [60, 50, 46] : [214, 52, 40], 0.18);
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
        case 'spark': p.vz -= 14 * dt; if (p.z < this.under(p)) { p.z = this.under(p); p.vz *= -0.3; } break;
        case 'debris': case 'glass':
          p.vz -= 16 * dt; if (p.z <= 0) { p.z = 0; p.vx *= 0.3; p.vy *= 0.3; p.vz = Math.abs(p.vz) > 1.5 ? -p.vz * 0.25 : 0; if (p.vz === 0) { p.vx = p.vy = 0; p.life = 0; } } break;
        case 'drop': case 'clod': case 'spray': {
          p.vz -= 9.81 * dt;
          const slow = 1 - dt * (p.k === 'spray' ? 1.6 : 0.25);
          p.vx *= slow; p.vy *= slow;
          if (p.k === 'spray') p.size += dt * 1.3;
          // back in the pool it is gone; anywhere else it leaves a mark
          const wet = p.vz < 0 && this.arena.pools?.find((q) => p.z < q.level && inPool(q, p.x, p.y));
          if (wet) continue;
          if (p.vz < 0 && p.k !== 'spray' && p.z < this.under(p)) { if (p.k === 'clod' || Math.random() < 0.3) this.blot(p, p.size * (p.k === 'clod' ? 0.9 : 1.6), MUDDY, p.k === 'clod' ? 0.75 : 0.22); continue; }
          break;
        }
        case 'smoke': case 'steam': p.vx *= 0.98; p.vy *= 0.98; p.size += dt * (p.k === 'smoke' ? 1.2 : 0.8); break;
        case 'fire': p.size *= 1 - dt * 1.5; break;
        case 'dust': p.vx *= 0.95; p.vy *= 0.95; p.size += dt * 0.9; break;
      }
      keep.push(p);
    }
    this.parts = keep;
  }
}
