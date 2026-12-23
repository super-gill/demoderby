import { Vec, clamp } from './vec';

/**
 * Deformable body outline. A ring of vertices around the car (local coords, x forward, y right)
 * that get pushed in wherever the car is hit. Everything else (component damage, collision box,
 * the drawn body) is derived from this shape, so dents happen exactly at the impact point.
 */
export class Deform {
  base: Vec[] = [];
  cur: Vec[] = [];
  /** how far each vertex may travel before it hits the hard core of the car (m) */
  limit: number[] = [];
  /** the same for a body with nothing stiffer inside it */
  stock: number[] = [];
  /** extra sag of the top edge at each vertex (bonnet/boot buckling), m */
  sag: number[] = [];
  /** unit normal pointing into the car at each base vertex */
  inward: Vec[] = [];

  /** n: points round the outline; a long body needs more for its dents to be as sharp */
  constructor(public hl: number, public hw: number, n = 40) {
    // rounded rectangle, vertices spaced evenly along the perimeter
    const r = Math.min(0.35, hw * 0.35);
    const path: Vec[] = [];
    const seg = 6;
    const corners = [[hl - r, -hw + r, -Math.PI / 2], [hl - r, hw - r, 0], [-hl + r, hw - r, Math.PI / 2], [-hl + r, -hw + r, Math.PI]];
    for (const [cx, cy, a0] of corners) for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (Math.PI / 2); path.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }); }
    const lens = [0];
    for (let i = 1; i <= path.length; i++) lens.push(lens[i - 1] + Math.hypot(path[i % path.length].x - path[i - 1].x, path[i % path.length].y - path[i - 1].y));
    const total = lens[lens.length - 1];
    let j = 0;
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * total;
      while (lens[j + 1] < t) j++;
      const a = path[j], b = path[(j + 1) % path.length];
      const f = (t - lens[j]) / (lens[j + 1] - lens[j]);
      const p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
      this.base.push(p);
      this.cur.push({ ...p });
      // ends have long crumple zones, the sides are thin (door, then the driver)
      const endness = Math.abs(p.x) / hl;
      this.limit.push(endness > 0.6 ? 1.25 * Math.min(1, (endness - 0.4) * 2) + 0.2 : 0.55);
      this.sag.push(0);
    }
    this.stock = [...this.limit];
    for (let k = 0; k < n; k++) {
      const a = this.base[(k + n - 1) % n], b = this.base[(k + 1) % n];
      let nx = -(b.y - a.y), ny = b.x - a.x;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      if (nx * -this.base[k].x + ny * -this.base[k].y < 0) { nx = -nx; ny = -ny; }
      this.inward.push({ x: nx, y: ny });
    }
  }

  intrusion(i: number) { return Math.hypot(this.cur[i].x - this.base[i].x, this.cur[i].y - this.base[i].y); }

  /**
   * Push the body in around `p` along `dir` (unit, pointing into the car) by `amount` metres.
   * Returns per-vertex added intrusion for component damage.
   */
  /** crush that could not go into the skin because it had already folded up to the hard structure (m, last dent) */
  blocked = 0;

  dent(p: Vec, dir: Vec, amount: number, radius: number): number[] {
    const added: number[] = new Array(this.cur.length).fill(0);
    this.blocked = 0;
    for (let i = 0; i < this.cur.length; i++) {
      const v = this.cur[i];
      const d = Math.hypot(v.x - p.x, v.y - p.y);
      const w = Math.exp(-(d * d) / (radius * radius));
      if (w < 0.03) continue;
      // blend impact direction with a pull toward the car's centre line so panels fold in, not sideways
      const toC = { x: -this.base[i].x * 0.15, y: -this.base[i].y };
      const tl = Math.hypot(toC.x, toC.y) || 1;
      let mx = dir.x * 0.75 + (toC.x / tl) * 0.25, my = dir.y * 0.75 + (toC.y / tl) * 0.25;
      const ml = Math.hypot(mx, my) || 1;
      mx /= ml; my /= ml;
      const before = this.intrusion(i);
      // already crushed metal is stiffer: diminishing returns as it approaches the limit
      const room = Math.max(0, this.limit[i] - before);
      const move = amount * w * (room / this.limit[i]);
      this.blocked += amount * w - move;
      v.x += mx * move; v.y += my * move;
      // never cross the centre line
      v.y = this.base[i].y > 0 ? Math.max(v.y, 0.15) : Math.min(v.y, -0.15);
      const after = this.intrusion(i);
      added[i] = Math.max(0, after - before);
      this.sag[i] = Math.min(0.3, this.sag[i] + added[i] * 0.35);
    }
    // smooth a touch so dents are creases, not spikes
    const n = this.cur.length;
    // smooth the displacement field (not the positions, which would shrink the rounded corners)
    const disp = this.cur.map((v, i) => ({ x: v.x - this.base[i].x, y: v.y - this.base[i].y }));
    const sm = this.cur.map((v, i) => {
      if (added[i] === 0 && added[(i + 1) % n] === 0 && added[(i + n - 1) % n] === 0) return v;
      const a = disp[(i + n - 1) % n], b = disp[(i + 1) % n], c = disp[i];
      return { x: this.base[i].x + c.x * 0.7 + (a.x + b.x) * 0.15, y: this.base[i].y + c.y * 0.7 + (a.y + b.y) * 0.15 };
    });
    this.cur = sm;
    return added;
  }

  /** Average intrusion of vertices whose base position matches a filter, 0..1 of their limit */
  crushWhere(f: (p: Vec) => boolean) {
    let s = 0, k = 0;
    for (let i = 0; i < this.base.length; i++) if (f(this.base[i])) { s += this.intrusion(i) / this.limit[i]; k++; }
    return k ? clamp(s / k, 0, 1) : 0;
  }

  /** Collision extents shrink with the crush (front, rear, left, right as positive distances). */
  extents() {
    const { hl, hw } = this;
    let f = 0, fk = 0, r = 0, rk = 0, l = 0, lk = 0, rt = 0, rtk = 0;
    for (let i = 0; i < this.cur.length; i++) {
      const b = this.base[i], c = this.cur[i];
      // average how far this edge has been pushed in
      if (Math.abs(b.y) < hw * 0.75) {
        if (b.x > 0) { f += b.x - c.x; fk++; } else { r += c.x - b.x; rk++; }
      } else if (Math.abs(b.x) < hl * 0.7) {
        if (b.y < 0) { l += c.y - b.y; lk++; } else { rt += b.y - c.y; rtk++; }
      }
    }
    return {
      front: Math.max(hl * 0.55, hl - (fk ? f / fk : 0) * 0.85),
      rear: Math.max(hl * 0.55, hl - (rk ? r / rk : 0) * 0.85),
      left: Math.max(hw * 0.6, hw - (lk ? l / lk : 0) * 0.85),
      right: Math.max(hw * 0.6, hw - (rtk ? rt / rtk : 0) * 0.85),
    };
  }
}
