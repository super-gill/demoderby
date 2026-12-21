import { Arena, Wall } from '../sim/arena';
import { Car } from '../sim/car';
import { Rng, Vec } from '../sim/vec';
import { SimEvent, World } from '../sim/world';
import { css, mix, rgb, RGB } from './color';
import { Iso } from './iso';

type PKind = 'spark' | 'smoke' | 'steam' | 'fire' | 'dust' | 'debris' | 'glass';
interface Particle { k: PKind; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; c: RGB }
interface LooseWheel { x: number; y: number; vx: number; vy: number; z: number; vz: number; ang: number; spin: number }
interface Drawable { key: number; draw: () => void }

const FLOOR_RES = 12; // px per metre on the floor texture
const MARGIN = 26;

export class Renderer {
  ctx: CanvasRenderingContext2D;
  iso = new Iso();
  cam = { x: 0, y: 0 };
  followId = -1;
  shake = 0;
  zoomMul = 1;
  private parts: Particle[] = [];
  private loose: LooseWheel[] = [];
  private floor!: HTMLCanvasElement;
  private fctx!: CanvasRenderingContext2D;
  private fb = { minX: 0, minY: 0 };
  private wallChunks: Wall[] = [];
  private prevWheels = new Map<number, Vec[]>();
  private crowd: { x: number; y: number; z: number; c: string; ph: number }[] = [];
  private stands: { pts: Vec[]; z0: number; z1: number; tier: number; key: number }[] = [];
  private excitement = 0;
  private arena!: Arena;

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
    this.prevWheels.clear();
    this.buildFloor(arena);
    // chunk walls so depth sorting works for long straights
    this.wallChunks = [];
    for (const w of arena.walls) {
      const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
      const n = Math.max(1, Math.ceil(l / 3.5));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        this.wallChunks.push({ ...w, a: { x: w.a.x + (w.b.x - w.a.x) * t0, y: w.a.y + (w.b.y - w.a.y) * t0 }, b: { x: w.a.x + (w.b.x - w.a.x) * t1, y: w.a.y + (w.b.y - w.a.y) * t1 } });
      }
    }
    // grandstands behind the far fences only, so they never hide the action
    this.stands = [];
    this.crowd = [];
    const rng = new Rng(99);
    const shirts = ['#d8d2c4', '#c33', '#36c', '#ec3', '#3a3', '#222', '#f80', '#a4c', '#eee'];
    for (const w of arena.walls) {
      if (!w.outer || w.n.x + w.n.y < 0.25) continue;
      for (let tier = 0; tier < 4; tier++) {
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

  private buildFloor(a: Arena) {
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
    // dirt
    g.beginPath();
    a.floor.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
    const base = rgb(a.floorColor);
    g.fillStyle = css(base);
    g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 9000; i++) {
      const x = b.minX + rng.next() * (b.maxX - b.minX), y = b.minY + rng.next() * (b.maxY - b.minY);
      const f = 0.75 + rng.next() * 0.45;
      g.fillStyle = css(base, f, 0.35);
      const r = 0.1 + rng.next() * 0.9;
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rng.next()), rng.next() * 3, 0, 6.29); g.fill();
    }
    // old ruts
    g.lineWidth = 0.35;
    for (let i = 0; i < 40; i++) {
      g.strokeStyle = css(base, 0.6, 0.18);
      const cx = b.minX + rng.next() * (b.maxX - b.minX), cy = b.minY + rng.next() * (b.maxY - b.minY);
      const r = 5 + rng.next() * 20, a0 = rng.next() * 6.28;
      g.beginPath(); g.arc(cx, cy, r, a0, a0 + 1 + rng.next() * 2); g.stroke();
    }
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
  private stamp(fn: (g: CanvasRenderingContext2D) => void) {
    const g = this.fctx;
    g.setTransform(FLOOR_RES, 0, 0, FLOOR_RES, -this.fb.minX * FLOOR_RES, -this.fb.minY * FLOOR_RES);
    fn(g);
  }

  private emit(k: PKind, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: RGB) {
    if (this.parts.length > 1800) this.parts.shift();
    this.parts.push({ k, x, y, z, vx, vy, vz, life, max: life, size, c });
  }

  handleEvents(world: World, events: SimEvent[], playerId: number) {
    const me = world.car(playerId);
    for (const e of events) {
      if (e.t === 'impact') {
        const s = e.s;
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
      } else if (e.t === 'wreck') {
        const c = world.car(e.car);
        if (!c) continue;
        for (let i = 0; i < 30; i++) this.emit('smoke', c.pos.x, c.pos.y, 1, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 1.5, 3, 1.5, [40, 38, 36]);
        this.excitement = 1;
      }
    }
  }

  /** Per-frame continuous effects: skids, smoke, steam, fire, leaks. */
  private carEffects(c: Car, dt: number) {
    const prev = this.prevWheels.get(c.id);
    const cur = c.wheels.map((w) => ({ x: w.x, y: w.y }));
    const d = c.damage;
    if (prev) {
      this.stamp((g) => {
        g.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const w = c.wheels[i];
          const off = d.wheelOff[i];
          const mark = Math.max(w.slip * 0.6, w.spin);
          if ((mark > 0.12 || off) && c.speed > 1) {
            g.strokeStyle = off ? 'rgba(200,190,170,0.35)' : `rgba(35,25,15,${Math.min(0.32, mark * 0.3)})`;
            g.lineWidth = off ? 0.12 : 0.28;
            g.beginPath(); g.moveTo(prev[i].x, prev[i].y); g.lineTo(cur[i].x, cur[i].y); g.stroke();
          }
        }
      });
      for (let i = 0; i < 4; i++) {
        const w = c.wheels[i];
        if ((w.slip > 0.4 || w.spin > 0.3) && Math.random() < 0.35 * Math.min(1.5, w.slip + w.spin) && c.speed > 3)
          this.emit('dust', w.x, w.y, 0.2, -c.vel.x * 0.1 + (Math.random() - 0.5), -c.vel.y * 0.1 + (Math.random() - 0.5), 0.8, 1 + Math.random(), 0.7, [150, 120, 90]);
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
      this.stamp((g) => { g.fillStyle = 'rgba(40,70,40,0.25)'; g.beginPath(); g.arc(front.x, front.y, 0.25 + Math.random() * 0.3, 0, 6.29); g.fill(); });
  }

  render(world: World, dt: number, time: number) {
    const ctx = this.ctx, iso = this.iso;
    const follow = world.car(this.followId) ?? world.cars[0];
    // camera
    const baseZoom = Math.max(14, Math.min(40, Math.min(iso.W, iso.H) / 34)) * this.zoomMul;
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
    // shadows
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (const c of world.cars) {
      ctx.save();
      ctx.translate(c.pos.x + 0.25, c.pos.y + 0.15);
      ctx.rotate(c.angle);
      ctx.fillRect(-c.ext.rear - 0.1, -c.ext.left - 0.05, c.ext.rear + c.ext.front + 0.2, c.ext.left + c.ext.right + 0.1);
      ctx.restore();
    }

    // stands
    iso.screen(ctx);
    let ci = 0;
    for (let i = 0; i < this.stands.length; i++) {
      const s = this.stands[i];
      this.prism(s.pts, s.z0, s.z1, rgb('#5d5f66'), rgb('#74767d'));
      const next = this.stands[i + 1];
      if (next && next.tier === s.tier) continue;
      // crowd for the tier just finished
      for (; ci < this.crowd.length && this.crowd[ci].z >= s.z1 - 0.01; ci++) {
        const p = this.crowd[ci];
      const bob = this.excitement > 0.1 ? Math.max(0, Math.sin(time * 14 + p.ph)) * this.excitement * 0.35 : 0;
      const x = iso.px(p.x, p.y), y = iso.py(p.x, p.y, p.z + bob);
      const s = iso.zm * 0.32;
      ctx.fillStyle = p.c;
      ctx.fillRect(x - s / 2, y - s * 1.6, s, s * 1.3);
      ctx.fillStyle = '#d9b38c';
      ctx.fillRect(x - s / 3, y - s * 2.3, s * 0.66, s * 0.66);
      }
    }

    // sorted scene
    const list: Drawable[] = [];
    for (const w of this.wallChunks) {
      list.push({ key: (w.a.x + w.b.x) / 2 + (w.a.y + w.b.y) / 2 - 0.3, draw: () => this.drawWall(w) });
    }
    for (const p of this.arena.posts) list.push({ key: p.p.x + p.p.y, draw: () => this.drawPost(p.p, p.r, p.kind) });
    for (const c of world.cars) list.push({ key: c.pos.x + c.pos.y, draw: () => this.drawCar(c, time) });
    for (const w of this.loose) {
      this.updateLoose(w, dt);
      list.push({ key: w.x + w.y, draw: () => this.drawLooseWheel(w) });
    }
    list.sort((a, b) => a.key - b.key);
    for (const d of list) d.draw();

    this.updateParticles(dt);
    this.drawParticles();
  }

  /** Extruded convex-ish polygon. pts in world coords. */
  private prism(pts: Vec[], z0: number, z1: number, side: RGB, top: RGB, alpha = 1) {
    const ctx = this.ctx, iso = this.iso;
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p.x; cy += p.y; }
    cx /= pts.length; cy /= pts.length;
    const faces: { k: number; i: number; s: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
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

  private drawWall(w: Wall) {
    const t = 0.7;
    const pts = [w.a, w.b, { x: w.b.x - w.n.x * t, y: w.b.y - w.n.y * t }, { x: w.a.x - w.n.x * t, y: w.a.y - w.n.y * t }];
    const near = w.n.x + w.n.y < -0.3; // fence between camera and arena: draw it lighter so cars stay readable
    const c = rgb(w.color);
    this.prism(pts, 0, w.height, c, mix(c, [255, 255, 255], 0.15), near ? 0.85 : 1);
  }

  private drawPost(p: Vec, r: number, kind: 'tyres' | 'pillar') {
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

  private updateLoose(w: LooseWheel, dt: number) {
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

  private drawLooseWheel(w: LooseWheel) {
    const c = Math.cos(w.ang), s = Math.sin(w.ang);
    const pts = [[0.36, 0.14], [0.36, -0.14], [-0.36, -0.14], [-0.36, 0.14]].map(([x, y]) => ({ x: w.x + x * c - y * s, y: w.y + x * s + y * c }));
    this.prism(pts, w.z, w.z + 0.7, [25, 25, 27], [60, 60, 62]);
  }

  /** Extruded polygon with per-vertex heights and per-edge side colours (for leaning, dented bodies). */
  private prismZ(pts: Vec[], z0: number[], z1: number[], sides: RGB[], top: RGB | null) {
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

  private drawCar(c: Car, time: number) {
    const ctx = this.ctx, iso = this.iso;
    const d = c.damage;
    const df = d.deform;
    const m = c.model;
    const wear = 1 - Math.min(d.chassis, 1);
    let body = mix(rgb(c.color), [45, 38, 32], wear * 0.4);
    if (c.wrecked) body = mix(body, [25, 22, 20], 0.6);
    const metal: RGB = c.wrecked ? [40, 36, 34] : [128, 122, 116];
    const toW = (p: Vec) => c.toWorld(p.x, p.y);
    const A = c.pitch * Renderer.ROLL_VIS, B = c.roll * Renderer.ROLL_VIS; // z = z0 + A*x + B*y
    const tilt = (p: Vec) => A * p.x + B * p.y;

    // wheels are unsprung: they stay flat while the body leans over them
    for (let i = 0; i < 4; i++) {
      if (d.wheelOff[i]) continue;
      const wl = c.wheelLocal(i);
      const ang = (i < 2 ? c.steerAngle : 0) + d.toe[i];
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const pts = [[0.36, 0.13], [0.36, -0.13], [-0.36, -0.13], [-0.36, 0.13]].map(([x, y]) => toW({ x: wl.x + x * ca - y * sa, y: wl.y + (wl.y > 0 ? 0.08 : -0.08) + x * sa + y * ca }));
      this.prism(pts, 0, 0.66, [22, 22, 24], [50, 50, 52]);
    }

    // body: the deformable outline, raised on its springs
    const shape = df.cur;
    const z0b = 0.32, hb = m.bodyHeight;
    const intr = shape.map((_, i) => df.intrusion(i));
    const z0 = shape.map((p) => z0b + tilt(p));
    // crushed ends tent upward (bonnet/boot fold), crushed sides sag in
    const fold = df.base.map((b0) => (Math.abs(b0.x) > df.hl * 0.6 ? -1.3 : 1));
    const z1 = shape.map((p, i) => z0b + hb - df.sag[i] * fold[i] + tilt(p));
    const sides = shape.map((_, i) => {
      const e = Math.max(intr[i], intr[(i + 1) % shape.length]);
      return e > 0.04 ? mix(body, metal, Math.min(0.75, e * 1.6)) : body;
    });
    this.prismZ(shape.map(toW), z0, z1, sides, null);

    // top face on the tilted plane, with stripes and creases, clipped to the dented outline
    const avgSag = df.sag.reduce((a, b) => a + b, 0) / df.sag.length;
    // fill the true (sagging) top surface in screen space, clip to it, then draw decals on the tilted plane
    ctx.save();
    ctx.beginPath();
    shape.forEach((p, i) => {
      const w = toW(p);
      const sx = iso.px(w.x, w.y), sy = iso.py(w.x, w.y, z1[i]);
      i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
    });
    ctx.closePath();
    ctx.fillStyle = css(body);
    ctx.fill();
    ctx.clip();
    iso.tiltPlane(ctx, c.pos.x, c.pos.y, c.angle, z0b + hb - avgSag, A, B);
    ctx.fillStyle = c.wrecked ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.75)';
    ctx.fillRect(-c.halfL, -0.22, c.halfL * 2, 0.16);
    ctx.fillRect(-c.halfL, 0.06, c.halfL * 2, 0.16);
    // crumpled metal: zig-zag fold lines following the dent, a band as deep as the crush
    for (let band = 0; band < 3; band++) {
      const n = shape.length;
      let open = false;
      ctx.beginPath();
      for (let k = 0; k <= n; k++) {
        const i = k % n;
        if (intr[i] < 0.05) { open = false; continue; }
        const p = shape[i], b0 = df.base[i];
        // inward direction = toward the car's centre line
        const ix = -b0.x * 0.2, iy = -b0.y, il = Math.hypot(ix, iy) || 1;
        const depth = Math.min(intr[i], 0.9) * (0.25 + band * 0.3);
        const zig = ((k + band) % 2 ? 1 : -1) * Math.min(0.12, intr[i] * 0.3);
        const x = p.x + (ix / il) * (depth + zig), y = p.y + (iy / il) * (depth + zig);
        if (!open) { ctx.moveTo(x, y); open = true; } else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 0.07;
      ctx.strokeStyle = band === 1 ? 'rgba(255,255,255,0.22)' : 'rgba(15,12,10,0.5)';
      ctx.stroke();
    }
    // scraped paint near the damage
    for (let i = 0; i < shape.length; i++) {
      if (intr[i] < 0.12) continue;
      ctx.fillStyle = css(metal, 1, Math.min(0.5, intr[i] * 0.6));
      ctx.beginPath(); ctx.arc(shape[i].x, shape[i].y, Math.min(0.35, intr[i] * 0.5), 0, 6.29); ctx.fill();
    }
    if (!c.wrecked) {
      // lamps sit on the outline, so a smashed corner loses its light
      const lamp = (bx: number, by: number, col: string) => {
        let best = 0, bd = 1e9;
        for (let i = 0; i < df.base.length; i++) { const q = df.base[i]; const dd = (q.x - bx) ** 2 + (q.y - by) ** 2; if (dd < bd) { bd = dd; best = i; } }
        if (intr[best] > 0.15) return;
        const p = shape[best];
        ctx.fillStyle = col;
        ctx.fillRect(p.x - (bx > 0 ? 0.25 : -0.05) - 0.1, p.y - 0.17, 0.2, 0.34);
      };
      const hl = df.hl, hw = df.hw;
      lamp(hl, -hw * 0.65, '#fff6c8'); lamp(hl, hw * 0.65, '#fff6c8');
      const tail = c.controls.brake > 0 ? '#ff3020' : '#8a1a12';
      lamp(-hl, -hw * 0.65, tail); lamp(-hl, hw * 0.65, tail);
    }
    ctx.restore();
    iso.screen(ctx);

    // cabin: corners get shoved by nearby body dents
    const inset = m.cabinInset;
    const cabBase = [{ x: m.cabinFront, y: -df.hw + inset }, { x: m.cabinFront, y: df.hw - inset }, { x: m.cabinRear, y: df.hw - inset }, { x: m.cabinRear, y: -df.hw + inset }];
    const shove = (q: Vec): Vec => {
      let sx = 0, sy = 0, sw = 0;
      for (let i = 0; i < shape.length; i++) {
        if (intr[i] < 0.02) continue;
        const b0 = df.base[i];
        const dist = Math.hypot(b0.x - q.x, b0.y - q.y);
        const w = Math.exp(-(dist * dist) / 0.7);
        sx += (shape[i].x - b0.x) * w; sy += (shape[i].y - b0.y) * w; sw += w;
      }
      const k = sw > 0 ? Math.min(1, sw) / sw * 0.75 : 0;
      return { x: q.x + sx * k, y: q.y + sy * k };
    };
    const cab = cabBase.map(shove);
    const roof = 0.18;
    const topBase = [{ x: m.cabinFront - 0.35, y: -df.hw + inset + roof }, { x: m.cabinFront - 0.35, y: df.hw - inset - roof }, { x: m.cabinRear + 0.15, y: df.hw - inset - roof }, { x: m.cabinRear + 0.15, y: -df.hw + inset + roof }];
    const top = topBase.map(shove);
    const ch = m.cabinHeight * (0.62 + 0.38 * Math.max(0, d.chassis));
    const zc0 = z0b + hb - avgSag;
    const glass: RGB = c.wrecked ? [30, 30, 30] : [55, 75, 95];
    this.prismZ(cab.map(toW), cab.map((p) => zc0 + tilt(p)), cab.map((p) => zc0 + ch * 0.75 + tilt(p)), cab.map(() => glass), glass);
    this.prismZ(top.map(toW), top.map((p) => zc0 + ch * 0.75 + tilt(p)), top.map((p) => zc0 + ch + tilt(p)), top.map(() => body), mix(body, [255, 255, 255], 0.06));
    // roof number roundel, leaning with the roof
    iso.tiltPlane(ctx, c.pos.x, c.pos.y, c.angle, zc0 + ch + 0.002, A, B);
    ctx.save();
    const rcx = (top[0].x + top[2].x) / 2, rcy = (top[0].y + top[2].y) / 2;
    ctx.translate(rcx, rcy);
    const rw = Math.abs(top[1].y - top[0].y);
    ctx.fillStyle = c.wrecked ? '#444' : '#f4f0e6';
    ctx.beginPath(); ctx.arc(0, 0, Math.max(0.2, Math.min(0.55, rw / 2 - 0.08)), 0, 6.29); ctx.fill();
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = '#111';
    ctx.font = 'bold 0.7px Impact, Arial Black, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(c.number), 0, 0.03);
    ctx.restore();
    iso.screen(ctx);

    if (c.isPlayer && !c.wrecked) {
      const x = iso.px(c.pos.x, c.pos.y), y = iso.py(c.pos.x, c.pos.y, 2.6 + Math.sin(time * 5) * 0.1);
      ctx.fillStyle = '#ffd23a';
      ctx.beginPath(); ctx.moveTo(x - 7, y - 9); ctx.lineTo(x + 7, y - 9); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
    }
  }

  private updateParticles(dt: number) {
    const keep: Particle[] = [];
    for (const p of this.parts) {
      p.life -= dt;
      const settled = (p.k === 'debris' || p.k === 'glass') && p.z <= 0.02;
      if (settled) { if (p.life > -14) keep.push(p); else this.stamp((g) => { g.fillStyle = css(p.c, 0.7, 0.8); g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.7); }); continue; }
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

  private drawParticles() {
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
