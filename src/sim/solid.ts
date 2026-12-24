import { Body, V3, cross3, dot3 } from './body';
import type { Car } from './car';
import { pairAt } from './model';
import { SoftGround } from './dirt';
import type { Hitch } from './hitch';
import type { Block, Exit, Land, Patch } from './land';
import { STEP_UP, Stop, TYRE_OUT, treadOf } from './wheels';
import { frameTop } from './squash';
import { Vec, clamp, hyp2, hyp3 } from './vec';

/** a solid block of a vehicle, in its own frame, measured from its centre of mass */
export interface Box { lo: V3; hi: V3 }

/** Something solid that can be run into: a body, and the blocks it is made of. */
export interface Solid { car: Car; body: Body; boxes: Box[]; reach: number;
  /** big tyres that stand outside the bodywork, and whether one is up on top of something else and so not up against it */
  tyres: Box[]; standing(on: Solid, wheel: number): boolean;
  /** what it is up against the side of, and so cannot be lifted onto until it has been clear of it */
  beside: Set<Block> }

/** Two things touching. `n` pushes `a` away from `b`, or away from the world if there is no `b`. */
export interface Touch {
  a: Solid; b: Solid | null;
  /** where, in the world */
  p: V3; n: V3; deep: number; grip: number; bounce: number;
  /** a wheel at the end of its travel */
  wheel?: number;
  /** what it rests on through its tread: the tyre does the gripping, so this only holds it up */
  tread?: boolean;
  /** bodywork, or a tyre on its side, on the floor itself */
  ground?: boolean;
  wall?: boolean;
  /** a blow between uprights, from the side: over in an instant, so it is worked out in one go and does not lock them together */
  blow?: boolean;
  /** it gives instead of stopping dead: the hardest it can push, m/s2 on the whole vehicle */
  gives?: number;
  /** whose glasshouse this is folding: thin pillars and glass, which crumple under a truck instead of stopping it */
  folds?: Solid;
  /** it stands on something springy, a big tyre, which sinks in with the weight on it: N per m, and N per m/s */
  spring?: number; damper?: number;
  /** how fast they were closing along `n`, and sliding across it, before anything pushed back. m/s */
  hit: number; rub: number;
  /** total push so far, N s */
  push: number;
}

/** The vehicle as blocks: body and cab, the size its dents have left them. */
export function boxesOf(c: Car): Box[] {
  const m = c.model, H = c.handling.cgHeight, e = c.truck ? c.damage.deform.extents() : c.ext, sq = c.damage.squash, sill = m.rideHeight + m.bodyHeight;
  // flattened by a truck, it is only as tall as what is left
  const left = sq ? Math.max(...[-0.6, -0.2, 0.2, 0.6].flatMap((x) => [-0.4, 0.4].map((y) => sq.bodyAt(x * e.front, y * e.right)))) : 1;
  // (over tubes the first part of that is only bodywork)
  const waist = c.damage.structure.tubes ? frameTop(m, left) : Math.max(m.rideHeight + 0.15, sill * left);
  const crushed = (x: number) => (sq ? Math.max(0.12, Math.min(sq.cabinAt(x, -0.3), sq.cabinAt(x, 0.3))) : 1);
  const rf = m.cabinFront - m.rakeFront * 0.6, rr = m.cabinRear + m.rakeRear * 0.6, y = m.width / 2 - m.shoulder - m.cabinInset - m.tumble * 0.6;
  const t = m.trailer, out: Box[] = [
    { lo: [-e.rear, -e.left, m.rideHeight - 0.06 - H], hi: [e.front, e.right, waist - H] },
    { lo: [Math.max(rr, -e.rear), -Math.min(y, e.left), waist - H], hi: [Math.min(rf, e.front), Math.min(y, e.right), waist + m.cabinHeight * crushed((rf + rr) / 2) * c.damage.stands - H] },
  ];
  const { shell, structure } = c.damage;
  if (structure.hollow) {
    // the walls stand on a chassis that keeps its shape, and take up the room that those still standing do
    out[0] = { lo: [-m.length / 2, -m.width / 2, m.rideHeight - 0.06 - H], hi: [m.length / 2, m.width / 2, sill - H] };
    const s = shell ?? { x0: -1, x1: 1, y0: -1, y1: 1 }, l = m.length / 2 - 0.02, w = m.width / 2 - 0.02;
    out[1] = { lo: [s.x0 * l, s.y0 * w, sill - H], hi: [s.x1 * l, s.y1 * w, sill + (shell ? m.cabinHeight * crushed(((s.x0 + s.x1) / 2) * l) : 0.02) - H] };
  }
  // the drawbar, which is what it comes down on when it is let go
  if (t) out.push({ lo: [m.length / 2 - 0.05, -0.08, t.high - 0.14 - H], hi: [m.length / 2 + t.bar, 0.08, t.high - 0.02 - H] });
  return out;
}

const corner = (b: Box, i: number): V3 => [i & 1 ? b.hi[0] : b.lo[0], i & 2 ? b.hi[1] : b.lo[1], i & 4 ? b.hi[2] : b.lo[2]];

/** lowest and highest it reaches, in the world */
const span = (T: Body, b: Box): [number, number] => {
  const z = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const c = corner(b, i); return T.p[2] + T.F[2] * c[0] + T.Y[2] * c[1] + T.Z[2] * c[2]; });
  return [Math.min(...z), Math.max(...z)];
};

/** `slick`: smooth plate at a slant, which slides over things */
type Meet = { n: V3; deep: number; pts: V3[]; slick?: boolean };
/** two blocks: which way apart is shortest, and the points where they overlap. Null if there is daylight between them */
function meet(A: Body, a: Box, B: Body, b: Box): Meet | null {
  const half = (q: Box): V3 => [(q.hi[0] - q.lo[0]) / 2, (q.hi[1] - q.lo[1]) / 2, (q.hi[2] - q.lo[2]) / 2];
  const mid = (T: Body, q: Box): V3 => { const r = T.out((q.hi[0] + q.lo[0]) / 2, (q.hi[1] + q.lo[1]) / 2, (q.hi[2] + q.lo[2]) / 2); return [T.p[0] + r[0], T.p[1] + r[1], T.p[2] + r[2]]; };
  const ha = half(a), hb = half(b), ca = mid(A, a), cb = mid(B, b), d: V3 = [ca[0] - cb[0], ca[1] - cb[1], ca[2] - cb[2]];
  const ax: V3[] = [A.F, A.Y, A.Z], bx: V3[] = [B.F, B.Y, B.Z];
  const size = (x: V3[], h: V3, n: V3) => Math.abs(dot3(x[0], n)) * h[0] + Math.abs(dot3(x[1], n)) * h[1] + Math.abs(dot3(x[2], n)) * h[2];
  let deep = Infinity, face = 0;
  for (let i = 0; i < 6; i++) {
    const n = i < 3 ? ax[i] : bx[i - 3], o = size(ax, ha, n) + size(bx, hb, n) - Math.abs(dot3(d, n));
    if (o <= 0) return null;
    if (o < deep - 1e-6) { deep = o; face = i; }
  }
  // edge against edge can still leave a gap
  for (const p of ax) for (const q of bx) {
    const n = cross3(p, q);
    if (hyp3(n[0], n[1], n[2]) < 0.05) continue;
    if (size(ax, ha, n) + size(bx, hb, n) < Math.abs(dot3(d, n))) return null;
  }
  const mine = face < 3, axis = face % 3, rx = mine ? ax : bx, rh = mine ? ha : hb, rc = mine ? ca : cb, ox = mine ? bx : ax, oh = mine ? hb : ha, oc = mine ? cb : ca;
  let n = rx[axis];
  if (dot3(n, d) < 0) n = [-n[0], -n[1], -n[2]];
  // the face of the other block that looks at this one, trimmed to where they overlap
  const outward: V3 = mine ? [-n[0], -n[1], -n[2]] : n;
  let k = 0, best = 0;
  for (let i = 0; i < 3; i++) { const q = dot3(ox[i], outward); if (Math.abs(q) > Math.abs(best)) { best = q; k = i; } }
  const s = best > 0 ? -1 : 1, u = (k + 1) % 3, v = (k + 2) % 3;
  let poly: V3[] = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => [0, 1, 2].map((i) => oc[i] + ox[k][i] * s * oh[k] + ox[u][i] * p * oh[u] + ox[v][i] * q * oh[v]) as V3);
  for (const i of [(axis + 1) % 3, (axis + 2) % 3]) for (const side of [1, -1]) {
    const far = (p: V3) => side * ((p[0] - rc[0]) * rx[i][0] + (p[1] - rc[1]) * rx[i][1] + (p[2] - rc[2]) * rx[i][2]) - rh[i], cut: V3[] = [];
    poly.forEach((p, j) => {
      const q = poly[(j + 1) % poly.length], a1 = far(p), b1 = far(q);
      if (a1 <= 0) cut.push(p);
      if (a1 * b1 < 0) { const t = a1 / (a1 - b1); cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
    });
    poly = cut;
  }
  const pts = poly.filter((p) => (p[0] - rc[0]) * outward[0] + (p[1] - rc[1]) * outward[1] + (p[2] - rc[2]) * outward[2] < rh[axis]);
  if (!pts.length) pts.push([(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2, (ca[2] + cb[2]) / 2]);
  return { n, deep, pts };
}

/** is this block the cab of an ordinary car, with some height left to lose, and is what it met built on something that does not fold? */
const pillars = (s: Solid, q: Box, by: Solid) => (s.car.damage.structure.hollow && q === s.boxes[1]) || !!by.car.damage.structure.stiff && !s.car.damage.structure.stiff && q === s.boxes[1] && q.hi[2] - q.lo[2] > s.car.model.cabinHeight * 0.2;
/** what the pillars of a plain road car hold before they fold, N */
const PILLARS = 90000;

/**
 * A hull that slopes up to its nose and tail rides over what is lower than the top of the slope: it bears down on it and is
 * lifted by it, instead of meeting it like a wall. `m` is where the block `p` of `s` meets the block `q` of `o`, taken as
 * square ends, with `m.n` pointing `way` (1 out of `o`, -1 out of `s`). Returns the same for the real shape, or null for daylight.
 */
function overBow(s: Solid, p: Box, o: Solid, q: Box, m: Meet, way: number): Meet | null {
  const { rise, run } = s.car.model.monster!.bow!, { F, Y, Z } = s.body;
  if (Math.abs(dot3(m.n, Y)) > 0.7 || Z[2] < 0.3) return m;
  const at = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const c = corner(q, i), r = o.body.out(c[0], c[1], c[2]); return s.body.into([o.body.p[0] + r[0] - s.body.p[0], o.body.p[1] + r[1] - s.body.p[1], o.body.p[2] + r[2] - s.body.p[2]]); });
  const up = Math.max(...at.map((c) => c[2])) - p.lo[2];
  if (up > rise) return m;
  // how far in from each end it has got
  const nose = p.hi[0] - Math.min(...at.map((c) => c[0])), tail = Math.max(...at.map((c) => c[0])) - p.lo[0], end = nose < tail ? 1 : -1;
  const slope = hyp2(rise, run), deep = ((up - rise) * run + rise * Math.min(nose, tail)) / slope;
  if (deep <= 0) return null;
  if (deep >= up) return m;
  const f = (-end * rise) / slope, u = run / slope, n = [0, 1, 2].map((k) => way * (F[k] * f + Z[k] * u)) as V3;
  // it bears on the edge that is under the slope
  return { n, deep, slick: true, pts: m.pts.map((t) => { const l = s.body.into([t[0] - s.body.p[0], t[1] - s.body.p[1], t[2] - s.body.p[2]]), r = s.body.out(l[0], l[1], p.lo[2] + up); return [s.body.p[0] + r[0], s.body.p[1] + r[1], s.body.p[2] + r[2]] as V3; }) };
}

/** two blocks with this much room between the balls round them are not worth a closer look, m */
const DAYLIGHT = 0.3;
/** Two vehicles, at any angle to each other. */
export function vehicleTouches(a: Solid, b: Solid, out: Touch[]) {
  const dx = a.body.p[0] - b.body.p[0], dy = a.body.p[1] - b.body.p[1], dz = a.body.p[2] - b.body.p[2], r = a.reach + b.reach;
  if (dx * dx + dy * dy + dz * dz > r * r) return;
  const bounce = (a.car.handling.restitution + b.car.handling.restitution) / 2;
  let side: Meet | null = null, height = 0, pane: Touch | null = null;
  // what it is towing hangs on its tail by the drawbar, which is not something it is up against
  const joined = a.car.towing === b.car || b.car.towing === a.car, solid = (s: Solid) => (joined && s.car.model.trailer ? s.boxes.slice(0, 2) : s.boxes);
  const all = (s: Solid, on: Solid) => (s.tyres.length ? [...s.boxes, ...s.tyres.filter((_, i) => !s.standing(on, i))] : solid(s)), theirs = all(b, a);
  const middle = (s: Solid, q: Box) => { const r = s.body.out((q.hi[0] + q.lo[0]) / 2, (q.hi[1] + q.lo[1]) / 2, (q.hi[2] + q.lo[2]) / 2); return [s.body.p[0] + r[0], s.body.p[1] + r[1], s.body.p[2] + r[2], hyp3(q.hi[0] - q.lo[0], q.hi[1] - q.lo[1], q.hi[2] - q.lo[2]) / 2]; };
  const mids = theirs.map((q) => middle(b, q));
  for (const p of all(a, b)) { const c = middle(a, p); for (let k = 0; k < theirs.length; k++) {
    const q = theirs[k], o = mids[k], apart = c[3] + o[3] + DAYLIGHT;
    // (nowhere near each other, which is nearly all of them when both are on tracks)
    if ((c[0] - o[0]) ** 2 + (c[1] - o[1]) ** 2 + (c[2] - o[2]) ** 2 > apart * apart) continue;
    let m = meet(a.body, p, b.body, q);
    if (m && a.car.model.monster?.bow && p === a.boxes[0]) m = overBow(a, p, b, q, m, 1);
    if (m && b.car.model.monster?.bow && q === b.boxes[0]) m = overBow(b, q, a, p, m, -1);
    if (!m) continue;
    const folds = pillars(b, q, a) ? b : pillars(a, p, b) ? a : undefined;
    if (folds) {
      const at = [0, 1, 2].map((k) => m.pts.reduce((s, r) => s + r[k], 0) / m.pts.length) as V3;
      if (!pane || m.deep > pane.deep) pane = { a, b, p: at, n: m.n, deep: m.deep, grip: 0.3, bounce: 0, folds, gives: PILLARS * folds.car.damage.structure.part.roof * a.body.invMass, hit: 0, rub: 0, push: 0 };
      continue;
    }
    if (Math.abs(m.n[2]) < 0.4) {
      // bumper to door: a shove along the ground, however much either of them is leaning
      const l = hyp2(m.n[0], m.n[1]);
      m.n = [m.n[0] / l, m.n[1] / l, 0];
      if (!side || m.deep > side.deep) {
        side = m;
        const [l1, h1] = span(a.body, p), [l2, h2] = span(b.body, q);
        height = (Math.max(l1, l2) + Math.min(h1, h2)) / 2;
      }
    } else {
      // one on top of the other: held up at each point
      // (a sloping plate bears on the middle of the edge under it with all it has, which is what folds it)
      const pts: V3[] = m.slick ? [[0, 1, 2].map((k) => m.pts.reduce((q, r) => q + r[k], 0) / m.pts.length) as V3] : m.pts.length > 4 ? m.pts.filter((_, i) => i % 2 === 0) : m.pts;
      for (const pt of pts) out.push({ a, b, p: pt, n: m.n, deep: m.deep, grip: m.slick ? (a.car.model.monster?.bow && b.car.model.monster?.bow ? 0.5 : 0.1) : 0.35, bounce: 0.05, hit: 0, rub: 0, push: 0 });
    }
  } }
  if (pane) out.push(pane);
  if (side) {
    const p = [0, 1, 2].map((k) => side!.pts.reduce((s, q) => s + q[k], 0) / side!.pts.length) as V3;
    p[2] = height;
    out.push({ a, b, p, n: side.n, deep: side.deep, grip: 0.4, bounce, blow: true, hit: 0, rub: 0, push: 0 });
  }
}

/**
 * A vehicle against the place it is in: the ground, and everything that stands on it. For each thing it is touching
 * there is one question, asked of the whole vehicle at once: is the shortest way out over the top, or back out of the
 * side it came in by? Asking it of each corner separately lets one corner climb while another is pushed away.
 */
export function landTouches(s: Solid, land: Land, near: Patch, stops: Stop[], out: Touch[]) {
  const { body, boxes } = s, frame = s.car.damage.structure.tubes, mid = body.p, [hull, cab] = boxes, bounce = s.car.handling.restitution;
  for (const q of stops) out.push({ a: s, b: q.on, p: [mid[0] + q.r[0], mid[1] + q.r[1], mid[2] + q.r[2]], n: q.n, deep: q.deep, grip: s.tyres.length ? 0 : 0.6, tread: true, bounce: s.tyres.length && body.Z[2] < 0.6 ? BOUNCY : 0, ...(s.tyres.length && q.deep < SQUASH && { spring: AIR * s.car.mass, damper: HISS * s.car.mass }), wheel: q.wheel, hit: 0, rub: 0, push: 0 });
  const big = s.tyres.length > 0;
  const sheer = land.nearSheer(mid[0], mid[1], s.reach);
  // well clear of the ground on all four wheels: nothing else can be touching
  const lean = Math.abs(body.Z[2]), low = Math.abs(body.F[2]) * s.car.halfL + Math.abs(body.Y[2]) * s.car.halfW + s.car.handling.cgHeight * Math.max(0, lean);
  if (near.bare && !sheer.length && body.Z[2] > 0 && mid[2] - low + (s.car.model.rideHeight - 0.06) * lean > 0.02) return;

  // upright it rides on the plates underneath, further over on its bodywork
  const slide = frame ? SKID + (frame.slide - SKID) * clamp((0.9 - body.Z[2]) / 0.4, 0, 1) : big && body.Z[2] > 0.7 ? SKID : 0.45;
  const pts: { p: V3; wheel?: number }[] = [];
  const add = (l: V3, wheel?: number) => { const r = body.out(l[0], l[1], l[2]); pts.push({ p: [mid[0] + r[0], mid[1] + r[1], mid[2] + r[2]], wheel }); };
  // (a hull that slopes up to its ends has its lowest corners further in, and more where the slope stops)
  const bow = s.car.model.monster?.bow, flat = bow ? hull.hi[0] - bow.run : hull.hi[0] * 0.7;
  for (const b of boxes) for (let i = 0; i < 8; i++) {
    const l = corner(b, i);
    if (bow && b === hull && !(i & 4)) { add([l[0] - Math.sign(l[0]) * bow.run, l[1], l[2]]); add([l[0], l[1], l[2] + bow.rise]); } else add(l);
  }
  const solid = pts.length;
  for (const x of [-1, -0.5, 0, 0.5, 1]) for (const y of [-1, 0, 1]) add([x * flat, y * hull.hi[1], hull.lo[2]]);
  // tyres on their sides
  if (body.Z[2] < (big ? 0.35 : 0.6)) {
    const c = s.car, H = c.handling.cgHeight;
    for (let i = 0; i < c.wheels.length; i++) {
      if (c.damage.wheelOff[i]) continue;
      const w = c.wheelLocal(i), { radius: R, width } = pairAt(c.model, i >> 1), half = width / 2, up = s.car.rig.gear.spec.axles[i >> 1].up ?? 0, y = w.y + (i % 2 ? half : -half);
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add([w.x + x * R, y, R + up + z * R - H], i);
    }
  }
  const lowest = Math.min(...pts.slice(0, solid).map((q) => q.p[2])), highest = Math.max(...pts.slice(0, solid).map((q) => q.p[2])), shoulder = span(body, hull)[1];

  type Hit = { p: V3; n: Vec; d: number };
  const side = (p: V3, n: Vec, deep: number, gives: number | undefined = big ? FRAME : undefined) => out.push({ a: s, b: null, p, n: [n.x, n.y, 0], deep, grip: 0.5, bounce, wall: true, blow: !gives, gives, hit: 0, rub: 0, push: 0 });
  /** the same push at several points is one push in the middle of them */
  const gather = (hits: Hit[], top = Infinity) => {
    while (hits.length) {
      const h = hits.pop()!, same = [h, ...hits.filter((q) => q.n.x * h.n.x + q.n.y * h.n.y > 0.98)];
      hits = hits.filter((q) => !same.includes(q));
      const w = same.reduce((t, q) => t + q.d, 0) || 1, deep = Math.max(...same.map((q) => q.d));
      const p = [0, 1, 2].map((k) => same.reduce((t, q) => t + q.p[k] * q.d, 0) / w) as V3;
      // it meets the wall over as much of its side as there is wall
      if (body.Z[2] > 0.7) p[2] = ((big ? Math.min(...s.tyres.map((q) => mid[2] + q.lo[2])) : lowest) + Math.max(lowest, Math.min(top, shoulder))) / 2;
      side(p, h.n, deep);
    }
  };

  const beside = new Set<Block>();
  // the ground, and the tops of what it is on: the highest under each point holds it up
  const dirt = land.arena.terrain instanceof SoftGround && !near.bare ? land.arena.terrain : null;
  const floor = pts.map(({ p }) => ({ h: dirt ? dirt.bed(p[0], p[1], p[2]) : land.floor(p[0], p[1]), b: null as Block | null }));
  for (const b of near.blocks) {
    const inside: number[] = [], ways: Exit[][] = [];
    let rise = 0, tall = 0;
    if (b.near(mid[0], mid[1], s.reach * 1.5 + 1)) pts.forEach(({ p }, i) => {
      const h = b.top(p[0], p[1]);
      if (!h) return;
      if (b.fence !== undefined && p[2] >= h) { const o = b.out(p[0], p[1], p[2])[0]; if (o && o.d > b.fence) side(p, o.n, o.d - b.fence); }
      if (p[2] >= h || p[2] >= 40) return;
      inside.push(i); ways.push(b.out(p[0], p[1], p[2])); rise = Math.max(rise, h - p[2]); tall = Math.max(tall, h);
    });
    let climb = !b.tall;
    const hits: Hit[] = [];
    if (inside.length) {
      // each way out has to clear every corner
      let best = Infinity, face = -1;
      if (b.faces) ways[0].forEach((_, k) => { const d = Math.max(...ways.map((w) => w[k].d)); if (d < best) { best = d; face = k; } });
      else for (const w of ways) best = Math.max(best === Infinity ? 0 : best, w[0]?.d ?? 0);
      // whichever way it came in is the way out, however far in it has been squeezed since
      climb = !b.tall && rise <= Math.min(best, s.beside.has(b) ? 0.05 : LIFT);
      if (climb) s.beside.delete(b); else beside.add(b);
      if (climb) for (const i of inside) { const h = b.top(pts[i].p[0], pts[i].p[1]); if (h > floor[i].h) floor[i] = { h, b }; }
      else {
        // caught by the very corner of it: glance off, whichever face it came in by
        const next = b.faces ? ways[0].reduce((m, w, k) => (Math.abs(w.n.x * ways[0][face].n.x + w.n.y * ways[0][face].n.y) < 0.5 && (m < 0 || Math.max(...ways.map((q) => q[k].d)) < Math.max(...ways.map((q) => q[m].d))) ? k : m), -1) : -1;
        inside.forEach((i, k) => {
          const w = ways[k][Math.max(0, face)];
          if (i >= solid || !w || w.d <= 0) return;
          const g = next < 0 ? w : graze(w, ways[k][next]);
          if (g) hits.push({ p: pts[i].p, n: g.n, d: g.d });
        });
      }
    }
    // and its own edges, where they poke into the vehicle between its corners
    const poke = (p: V3, looks: Vec[], line: V3 | null) => {
      const l = body.into([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]);
      for (const q of boxes) {
        const gaps = [q.hi[0] - l[0], l[0] - q.lo[0], q.hi[1] - l[1], l[1] - q.lo[1], q.hi[2] - l[2], l[2] - q.lo[2]];
        if (Math.min(...gaps) <= 0) continue;
        // body and cab are one piece: there is no way out through where they join
        if (q === cab) gaps[5] = 9; else if (l[0] > cab.lo[0] && l[0] < cab.hi[0] && Math.abs(l[1]) < cab.hi[1]) gaps[4] = 9;
        const ax = [body.F, body.Y, body.Z];
        // under the slope of the nose or the tail it is still outside, and just inside that it bears on the slope
        if (bow && q === hull && Math.min(gaps[0], gaps[1]) < bow.run) {
          const end = gaps[0] < gaps[1] ? 1 : -1, long = hyp2(bow.rise, bow.run), d = (bow.run * gaps[5] - bow.rise * (bow.run - Math.min(gaps[0], gaps[1]))) / long;
          if (d <= 0) continue;
          if (line && d < LIFT && d < gaps[5]) { out.push({ a: s, b: null, p, n: [0, 1, 2].map((k) => (body.Z[k] * bow.run - body.F[k] * end * bow.rise) / long) as V3, deep: d, grip: slide, bounce: 0.05, hit: 0, rub: 0, push: 0 }); continue; }
        }
        // no way out along the edge itself, there is more of it there, nor back through the block it is the edge of
        const way = (k: number) => {
          const a = ax[k >> 1], w = k % 2 ? 1 : -1;
          return (line && (Math.abs(dot3(a, line)) > 0.85 || a[2] * w < (looks.length ? -0.3 : 0.8))) || looks.some((n) => (a[0] * n.x + a[1] * n.y) * w < -0.3) ? 9 : gaps[k];
        };
        let k = 0; for (let j = 1; j < 6; j++) if (way(j) < way(k)) k = j;
        if (way(k) === 9 || (line && ax[k >> 1][2] * (k % 2 ? 1 : -1) > 0.5 && way(k) > (k > 3 ? LIFT : LIFT / 2))) continue;
        const flat = (j: number): Exit => { const a = ax[j >> 1], w = j % 2 ? 1 : -1, z = hyp2(a[0], a[1]) || 1; return { n: { x: (a[0] * w) / z, y: (a[1] * w) / z }, d: way(j) }; };
        if (Math.abs(ax[k >> 1][2]) > 0.5) {
          const w = k % 2 ? 1 : -1;
          if (line) out.push({ a: s, b: null, p, n: [ax[k >> 1][0] * w, ax[k >> 1][1] * w, ax[k >> 1][2] * w], deep: way(k), grip: slide, bounce: 0.05, gives: frame && way(k) < frame.skin ? frame.give : undefined, hit: 0, rub: 0, push: 0 });
        } else if (!line || !inside.length || !climb) {
          const e = flat(k), o = k < 2 ? (way(2) < way(3) ? 2 : 3) : way(0) < way(1) ? 0 : 1, g = Math.abs(ax[o >> 1][2]) < 0.5 ? graze(e, flat(o)) : e;
          if (g) hits.push({ p, ...g });
        }
      }
    };
    // no edge or corner of it that is all further off than this on either axis can matter
    const far = s.reach * 1.5, x0 = mid[0] - far, x1 = mid[0] + far, y0 = mid[1] - far, y1 = mid[1] + far;
    for (const v of b.posts) if (lowest < v.h && v.p.x > x0 && v.p.x < x1 && v.p.y > y0 && v.p.y < y1 && hyp2(v.p.x - mid[0], v.p.y - mid[1]) < s.reach) poke([v.p.x, v.p.y, clamp((Math.min(v.h, highest) + Math.max(0, lowest)) / 2, lowest, highest)], v.n, null);
    if (!b.tall) for (const { a: p, b: q, n } of b.rim) {
      if ((p[0] < x0 && q[0] < x0) || (p[0] > x1 && q[0] > x1) || (p[1] < y0 && q[1] < y0) || (p[1] > y1 && q[1] > y1)) continue;
      const e: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l2 = dot3(e, e), l = Math.sqrt(l2);
      if (!l) continue;
      const u = dot3([mid[0] - p[0], mid[1] - p[1], mid[2] - p[2]], e) / l, off = hyp3(p[0] + (e[0] * u) / l - mid[0], p[1] + (e[1] * u) / l - mid[1], p[2] + (e[2] * u) / l - mid[2]);
      if (off > s.reach) continue;
      for (let k = Math.ceil(Math.max(0, u - s.reach) / RIM); k * RIM <= Math.min(l, u + s.reach); k++) { const t = (k * RIM) / l; poke([p[0] + e[0] * t, p[1] + e[1] * t, p[2] + e[2] * t], n ? [n] : [], [e[0] / l, e[1] / l, e[2] / l]); }
    }
    gather(hits, tall || b.posts[0]?.h || b.rim[0]?.a[2]);
  }
  s.beside = beside;
  if (big) tyreWalls(s, near, side); else tyreSides(s, near, side);
  pts.forEach(({ p, wheel }, i) => {
    const { h, b } = floor[i], under = h - p[2];
    if (dirt && !b) { const v = body.at([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]); dirt.scrape(p[0], p[1], p[2], v[0], v[1]); }
    if (under <= 0 || p[2] > 45) return;
    const n = b ? b.up(p[0], p[1]) : dirt ? dirt.skin(p[0], p[1]) : land.lie(p[0], p[1]);
    out.push({ a: s, b: null, p, n, ground: !b, deep: under * n[2], gives: frame && wheel === undefined && under * n[2] < frame.skin ? frame.give : undefined, grip: wheel === undefined ? slide : 0.7 * treadOf(n, body.Y, s.car.rig!.gear.spec.side), bounce: big ? (frame && wheel === undefined ? BOUNCY / 2 : BOUNCY) : 0.12, wheel, hit: 0, rub: 0, push: 0 });
  });

  // walls with no top
  const rims = [...pts.slice(0, solid).map((q) => q.p), ...(sheer.length ? s.tyres : []).flatMap((q) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const r = body.out(...corner(q, i)); return [mid[0] + r[0], mid[1] + r[1], mid[2] + r[2]] as V3; }))];
  for (const w of sheer) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, l2 = ex * ex + ey * ey, hits: Hit[] = [];
    for (const p of rims) {
      const t = ((p[0] - w.a.x) * ex + (p[1] - w.a.y) * ey) / l2, d = -((p[0] - w.a.x) * w.n.x + (p[1] - w.a.y) * w.n.y);
      if (t >= -0.02 && t <= 1.02 && d > 0 && d < 2.5) hits.push({ p, n: w.n, d });
    }
    gather(hits);
  }
}
/** The flanks of the tyres, hanging beside something too tall for them to climb: up against it, not inside it */
function tyreSides(s: Solid, near: Patch, side: (p: V3, n: Vec, deep: number) => void) {
  const { car: c, body } = s, { gear } = c.rig, { axles, bump } = gear.spec;
  if (!near.blocks.length || body.Z[2] < 0.6) return;
  for (let i = 0; i < axles.length * 2; i++) {
    if (c.damage.wheelOff[i]) continue;
    const ax = axles[i >> 1], w = i % 2 ? 1 : -1, at = (x: number, y: number, z: number) => { const r = body.out(ax.x + x, w * (ax.y + TYRE_OUT) + y, ax.radius - c.handling.cgHeight + gear.comp[i] + z); return [body.p[0] + r[0], body.p[1] + r[1], body.p[2] + r[2]] as V3; };
    const R = ax.radius, foot = at(0, 0, -R)[2], climb = bump - gear.comp[i] + 0.05;
    for (const b of near.blocks) {
      let deep = 0, n: Vec | null = null;
      // (a height of 0 is not being over it at all, which a foot down in a rut must not take for a wall)
      for (const y of [-0.13, 0.13]) for (const [x, z] of [[0, -1], [-0.7, -0.7], [0.7, -0.7]]) {
        const p = at(x * R, y, z * R), h = b.top(p[0], p[1]);
        if (!h || h <= p[2] || h - foot < climb) continue;
        for (const e of b.out(p[0], p[1], p[2])) if (Math.abs(e.n.x * body.Y[0] + e.n.y * body.Y[1]) > 0.7 && e.d > deep && e.d < 0.25) { deep = e.d; n = e.n; }
      }
      if (n) side(at(0, 0, 0), n, deep);
    }
  }
}

/** Big tyres stand clear of the bodywork, so they are what meets a wall: anywhere round them, unless it is low enough to roll up */
function tyreWalls(s: Solid, near: Patch, side: (p: V3, n: Vec, deep: number, gives: number) => void) {
  const { car: c, body } = s, rig = c.rig, { gear } = rig, { axles, bump } = gear.spec;
  if (!near.blocks.length || body.Z[2] < 0.35) return;
  for (let i = 0; i < axles.length * 2; i++) {
    const ax = axles[i >> 1], w = i % 2 ? 1 : -1, R = ax.radius, st = gear.steered[i] ?? 0, cs = Math.cos(st), sn = Math.sin(st), comp = gear.comp[i];
    const hub = body.out(ax.x, w * ax.y, R + (ax.up ?? 0) - c.handling.cgHeight + comp), span = Math.max(R, ax.far ?? 0) + ax.width;
    if (!near.blocks.some((b) => b.near(body.p[0] + hub[0], body.p[1] + hub[1], span))) continue;
    // (inside a track, it is the track that would touch it: along the bottom, and all of the nose)
    const round = ax.skin ? [...ax.skin.map(([f, d]) => [f, -d]), ...(ax.up === undefined ? [] : [[Math.sign(ax.x) * R, 0]])] : [[0, -1], [-0.7, -0.7], [0.7, -0.7], [-1, 0], [1, 0]].map(([x, z]) => [x * R, z * R]);
    // where each of those is, on the inside edge of the tyre and then the outside one. The same for everything it might be up against
    const spots: V3[] = [];
    for (const y of [-ax.width / 2, ax.width / 2]) for (const [x, z] of round) { const r = body.out(ax.x + x * cs - y * sn, w * ax.y + x * sn + y * cs, R + (ax.up ?? 0) - c.handling.cgHeight + comp + z); r[0] += body.p[0]; r[1] += body.p[1]; r[2] += body.p[2]; spots.push(r); }
    // the same reach that decides what it can roll up
    const reach = Math.min(bump, Math.max(0, comp) + STEP_UP) - comp, up = rig.follows(i);
    for (const b of near.blocks) {
      if (up.has(b) || !b.near(body.p[0] + hub[0], body.p[1] + hub[1], span)) continue;
      let deep = 0, n: Vec | null = null, where: V3 | null = null;
      for (const p of spots) {
        const h = b.top(p[0], p[1]);
        if (!h || h <= p[2]) continue;
        const out = b.out(p[0], p[1], p[2]).filter((o) => o.d > 0), gap = h - p[2] - reach;
        if (!out.length || (!b.tall && (gap <= 0 || !out.some((o) => o.d < gap)))) continue;
        const e = out.reduce((q, o) => (o.d < q.d ? o : q));
        if (e.d > deep) { deep = e.d; n = e.n; where = [p[0], p[1], Math.max(p[2], Math.min(h, body.p[2])) ]; }
      }
      if (n) side(where!, n, deep, TYRE);
    }
  }
}

/** Corners are round: out past the nearer of two faces, or off the curve between them. Null if it has not reached the curve */
function graze(a: Exit, b: Exit): Exit | null {
  const p = ROUND - a.d, q = ROUND - b.d;
  if (p <= 0 || q <= 0) return a;
  const l = hyp2(p, q);
  return l < ROUND ? { d: ROUND - l, n: { x: (a.n.x * p + b.n.x * q) / l, y: (a.n.y * p + b.n.y * q) / l } } : null;
}
/** nothing gets further into the top of something than this in one step. Any deeper and it did not come from above, m */
const LIFT = 0.35;
/** share of a fall that something on big soft tyres bounces back with when it lands on anything but its springs */
const BOUNCY = 0.35;
/** how hard a big tyre and a tube frame push back when run into something, m/s2: the rest goes into squashing them. And how briskly they spring out again, m/s for every m */
const TYRE = 260, FRAME = 400, SPRING_BACK = 7;
/** how stiff the air in a big tyre is, how much it damps, and how far it squashes before it is down to the rim: N/m and N per m/s for every kg of truck, m. Two tyres side by side share the weight by how far each is squashed */
const AIR = 600, HISS = 18, SQUASH = 0.25;
/** how much the plates under a truck drag when it slides over the top of something on its belly */
const SKID = 0.15;
/** how round, m */
const ROUND = 0.25;
/** how close together the points tried along an edge are, m */
const RIM = 0.4;

const from = (p: V3, b: Body): V3 => [p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]];

/** Push everything that is touching apart. Several passes, so a pile settles instead of sinking into itself. */
export function settle(all: Touch[], dt: number, passes = 4, hitches: Hitch[] = []) {
  for (const t of all) {
    const A = t.a.body, B = t.b?.body, v = A.at(from(t.p, A)), u = B ? B.at(from(t.p, B)) : [0, 0, 0], rel: V3 = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], vn = dot3(rel, t.n);
    t.hit = Math.max(0, -vn);
    t.rub = hyp3(rel[0] - t.n[0] * vn, rel[1] - t.n[1] * vn, rel[2] - t.n[2] * vn);
  }
  const slid: V3[] = all.map(() => [0, 0, 0]);
  for (const h of hitches) h.begin();
  for (let pass = 0; pass < passes; pass++) { all.forEach((t, i) => {
    const A = t.a.body, B = t.b?.body, n = t.n, ra = from(t.p, A), rb = B ? from(t.p, B) : null;
    const slip = (): V3 => { const v = A.at(ra), u = B ? B.at(rb!) : [0, 0, 0]; return [v[0] - u[0], v[1] - u[1], v[2] - u[2]]; };
    const shove = (d: V3, j: number) => { A.push([d[0] * j, d[1] * j, d[2] * j], ra); if (B) B.push([-d[0] * j, -d[1] * j, -d[2] * j], rb!); };
    // only a real blow bounces
    const back = t.folds ? 0 : t.gives ? Math.min(3, Math.max(0, t.deep - 0.02) * SPRING_BACK) : t.hit > 1 ? t.hit * t.bounce : 0;
    if (t.blow && pass) { const v = dot3(slip(), n); if (v >= 0) return; }
    const before = t.blow ? slip() : null;
    const was = t.push, firm = t.spring && t.damper! + dt * t.spring, soft = firm ? 1 / (dt * firm) : 0;
    const up = firm ? (t.deep * t.spring!) / firm - soft * was : back;
    let j = (up - dot3(slip(), n)) / (A.give(ra, n) + (B ? B.give(rb!, n) : 0) + soft);
    t.push = clamp(was + j, 0, t.gives ? (t.gives * dt) / A.invMass : Infinity); j = t.push - was;
    if (j) shove(n, j);
    if (t.blow && pass) return;
    const v = before ?? slip(), vn = dot3(v, n), across: V3 = [v[0] - n[0] * vn, v[1] - n[1] * vn, v[2] - n[2] * vn], sp = hyp3(across[0], across[1], across[2]);
    if (sp < 1e-6) return;
    const d: V3 = [across[0] / sp, across[1] / sp, across[2] / sp], f = -sp / (A.give(ra, d) + (B ? B.give(rb!, d) : 0)), s = slid[i], had = [...s] as V3;
    for (let k = 0; k < 3; k++) s[k] += d[k] * f;
    const l = hyp3(s[0], s[1], s[2]), cap = t.grip * t.push;
    if (l > cap) for (let k = 0; k < 3; k++) s[k] *= cap / l;
    const move: V3 = [s[0] - had[0], s[1] - had[1], s[2] - had[2]];
    shove(move, 1);
  }); for (const h of hitches) h.solve(dt); }
  for (const h of hitches) h.after(dt);
  // and out of each other a little at a time, without that counting as speed. A deep overlap takes a few steps to undo:
  // correcting it all at once is a jump the driver can see
  const moved = new Map<string, number>(), high = new Map<Body, number>();
  // (not for what is only resting on something: its own weight sinks it, and charged for being put back it could never drag its belly off)
  for (const t of all) if (t.tread || t.hit > RESTS) { high.set(t.a.body, t.a.body.p[2]); if (t.b) high.set(t.b.body, t.b.body.p[2]); }
  for (const t of all) {
    if (t.spring || t.folds || (t.gives && t.deep < 0.7)) continue;
    const flat = Math.abs(t.n[2]) < 0.4, key = `${t.a.car.id}|${t.b?.car.id ?? 'w'}|${flat ? Math.round(Math.atan2(t.n[1], t.n[0]) * 4) : 'g'}`;
    const deep = Math.min(Math.max(t.deep - 0.01, 0) * (flat ? 0.5 : 0.25), OUT), left = deep - (moved.get(key) ?? 0);
    if (left <= 0) continue;
    moved.set(key, deep);
    const A = t.a.body, B = t.b?.body, ia = A.invMass, ib = B?.invMass ?? 0, go = left / (ia + ib);
    for (let k = 0; k < 3; k++) { A.p[k] += t.n[k] * go * ia; if (B) B.p[k] -= t.n[k] * go * ib; }
  }
  // height is not free either: what lifted it comes out of how it was moving
  for (const [b, z] of high) {
    const up = b.p[2] - z;
    if (up <= 0) continue;
    const spin = b.into(b.w), moving = dot3(b.v, b.v) + b.invMass * spin.reduce((e, q, k) => e + (q * q) / b.invI[k], 0), keep = Math.sqrt(Math.max(0, 1 - (2 * 9.81 * up) / (moving || 1)));
    for (let k = 0; k < 3; k++) { b.v[k] *= keep; b.w[k] *= keep; }
  }
}
/** touching slower than this is resting, m/s */
const RESTS = 0.25;
/** most that an overlap is corrected in one substep, m */
const OUT = 0.012;
