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
