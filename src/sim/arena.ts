import { Vec } from './vec';

export interface Wall { a: Vec; b: Vec; n: Vec; /** visual */ height: number; color: string; kind: 'barrier' | 'tyres'; /** perimeter fence (grandstands may go behind it) */ outer?: boolean }
export interface Post { p: Vec; r: number; kind: 'tyres' | 'pillar' }
export interface Spawn { p: Vec; angle: number }

export interface Arena {
  id: string;
  name: string;
  walls: Wall[];
  posts: Post[];
  spawns: Spawn[];
  floor: Vec[]; // drivable polygon for the floor texture
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  surfaceGrip: number;
  floorColor: string;
  /** race tracks: closed centre line (sampled every ~2 m) and drivable width */
  centerline?: Vec[];
  trackWidth?: number;
  /** true if a point is inside the drivable area (used by AI) */
  inside(p: Vec, margin: number): boolean;
}

/** Build closed wall loop. If `facingIn`, normals point into the polygon (outer fence); else outward (island). */
function loop(pts: Vec[], facingIn: boolean, height: number, colors: string[], kind: Wall['kind'] = 'barrier'): Wall[] {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  const ccw = area > 0;
  const walls: Wall[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    // left normal for ccw polygon points inside
    let n = { x: -dy / l, y: dx / l };
    if (!ccw) n = { x: -n.x, y: -n.y };
    if (!facingIn) n = { x: -n.x, y: -n.y };
    walls.push({ a, b, n, height, color: colors[i % colors.length], kind, outer: facingIn });
  }
  return walls;
}

function ellipse(cx: number, cy: number, rx: number, ry: number, n: number): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry });
  }
  return pts;
}

function roundedRect(w: number, h: number, r: number, seg = 4): Vec[] {
  const pts: Vec[] = [];
  const cs = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]];
  for (const [cx, cy, q] of cs) {
    for (let i = 0; i <= seg; i++) {
      const t = (q * Math.PI) / 2 + (i / seg) * (Math.PI / 2);
      pts.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r });
    }
  }
  return pts;
}

function pointInPoly(p: Vec, poly: Vec[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function boundsOf(pts: Vec[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  return { minX, minY, maxX, maxY };
}

const BARRIER = ['#cfc8b8', '#b8342a'];

/** Driving sandbox: big yard, concrete island, tyre stacks to practise on. */
export function testYard(): Arena {
  const outer = roundedRect(110, 80, 14, 5);
  const island = [{ x: -8, y: -5 }, { x: 8, y: -5 }, { x: 8, y: 5 }, { x: -8, y: 5 }];
  const walls = [...loop(outer, true, 1.1, BARRIER), ...loop(island, false, 0.9, ['#9a958a'])];
  const posts: Post[] = [];
  // slalom line of tyre stacks
  for (let i = 0; i < 6; i++) posts.push({ p: { x: -35 + i * 12, y: -26 }, r: 0.9, kind: 'tyres' });
  posts.push({ p: { x: 30, y: 22 }, r: 1.2, kind: 'pillar' });
  posts.push({ p: { x: -30, y: 22 }, r: 1.2, kind: 'pillar' });
  const spawns: Spawn[] = [
    { p: { x: -40, y: 10 }, angle: 0 },
    { p: { x: 20, y: 12 }, angle: Math.PI },
    { p: { x: 25, y: 16 }, angle: Math.PI * 0.9 },
    { p: { x: 12, y: -14 }, angle: 0.4 },
    { p: { x: -10, y: 16 }, angle: 2.4 },
    { p: { x: 40, y: -10 }, angle: 2 },
  ];
  return {
    id: 'yard', name: 'Test Yard', walls, posts, spawns, floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.85, floorColor: '#8a6a4a',
    inside: (p, m) => pointInPoly(p, outer) && !(Math.abs(p.x) < 8 + m && Math.abs(p.y) < 5 + m) && Math.abs(p.x) < 55 - m && Math.abs(p.y) < 40 - m,
  };
}

/** Last car standing bowl. */
export function bowl(): Arena {
  const rx = 36, ry = 26;
  const outer = ellipse(0, 0, rx, ry, 56);
  const walls = loop(outer, true, 1.1, BARRIER);
  const spawns: Spawn[] = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2 + 0.2;
    const p = { x: Math.cos(t) * rx * 0.72, y: Math.sin(t) * ry * 0.72 };
    spawns.push({ p, angle: Math.atan2(-p.y, -p.x) + Math.PI / 2 * 0.6 });
  }
  return {
    id: 'bowl', name: 'The Pit', walls, posts: [], spawns, floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.82, floorColor: '#7d5f44',
    inside: (p, m) => (p.x * p.x) / ((rx - m) * (rx - m)) + (p.y * p.y) / ((ry - m) * (ry - m)) < 1,
  };
}

/** Catmull-Rom through closed control points, sampled roughly every `step` metres. */
function spline(ctrl: Vec[], step: number): Vec[] {
  const out: Vec[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    const segs = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step));
    for (let k = 0; k < segs; k++) {
      const t = k / segs, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

export function offsetLine(line: Vec[], d: number): Vec[] {
  const n = line.length;
  return line.map((p, i) => {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n];
    const tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
    return { x: p.x - (ty / l) * d, y: p.y + (tx / l) * d };
  });
}

function decimate(line: Vec[], every: number): Vec[] {
  return line.filter((_, i) => i % every === 0);
}

export function distToLine(line: Vec[], p: Vec) {
  let best = Infinity, idx = 0;
  for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[(i + 1) % line.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const t = clamp01(((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1));
    const d = Math.hypot(a.x + ex * t - p.x, a.y + ey * t - p.y);
    if (d < best) { best = d; idx = i; }
  }
  return { d: best, idx };
}
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Small test circuit: a start straight, a sweeper, a hairpin and an esse. Dirt, full contact. */
export function testCircuit(): Arena {
  const ctrl = [
    { x: -40, y: -26 }, { x: 0, y: -28 }, { x: 34, y: -24 }, { x: 52, y: -6 }, { x: 44, y: 14 },
    { x: 22, y: 12 }, { x: 8, y: 26 }, { x: -14, y: 34 }, { x: -40, y: 28 }, { x: -56, y: 4 },
  ];
  const line = spline(ctrl, 2);
  const width = 15;
  const left = decimate(offsetLine(line, -width / 2), 2);
  const right = decimate(offsetLine(line, width / 2), 2);
  const area = (pts: Vec[]) => pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;
  const [outer, inner] = Math.abs(area(left)) > Math.abs(area(right)) ? [left, right] : [right, left];
  const walls = [...loop(outer, true, 1.0, BARRIER), ...loop(inner, false, 0.8, ['#26262a', '#36363a'], 'tyres')];
  // start grid on the opening straight
  const spawns: Spawn[] = [];
  const dir = Math.atan2(line[4].y - line[0].y, line[4].x - line[0].x);
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2), col = i % 2 ? 1 : -1;
    const base = line[(line.length - 2 - row * 4 + line.length) % line.length];
    const nx = -Math.sin(dir), ny = Math.cos(dir);
    spawns.push({ p: { x: base.x + nx * col * 3.2 - Math.cos(dir) * (i % 2) * 2, y: base.y + ny * col * 3.2 - Math.sin(dir) * (i % 2) * 2 }, angle: dir });
  }
  return {
    id: 'circuit', name: 'Test Circuit', walls, posts: [], spawns, floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.85, floorColor: '#8a6a4a',
    centerline: line, trackWidth: width,
    inside: (p, m) => distToLine(line, p).d < width / 2 - m,
  };
}
