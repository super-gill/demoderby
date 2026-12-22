import { Body, V3, cross3, dot3, unit3 } from './body';
import { WallTop, overTop } from './arena';
import type { Car } from './car';
import type { Land, Patch } from './land';
import type { Stop } from './wheels';
import { Vec, clamp } from './vec';

/** a solid block of a vehicle, in its own frame, measured from its centre of mass */
export interface Box { lo: V3; hi: V3 }

/** Something solid that can be run into: a body, and the blocks it is made of. */
export interface Solid { car: Car; body: Body; boxes: Box[]; reach: number }

/** Two things touching. `n` pushes `a` away from `b`, or away from the world if there is no `b`. */
export interface Touch {
  a: Solid; b: Solid | null;
  /** where, in the world */
  p: V3; n: V3; deep: number; grip: number; bounce: number;
  /** a wheel at the end of its travel */
  wheel?: number;
  wall?: boolean;
  /** a blow between uprights, from the side: over in an instant, so it is worked out in one go and does not lock them together */
  blow?: boolean;
  /** how fast they were closing along `n`, and sliding across it, before anything pushed back. m/s */
  hit: number; rub: number;
  /** total push so far, N s */
  push: number;
}

/** The vehicle as blocks: body and cab, the size its dents have left them. */
export function boxesOf(c: Car): Box[] {
  const m = c.model, H = c.handling.cgHeight, e = c.ext, sq = c.damage.squash, waist = m.rideHeight + m.bodyHeight;
  const crushed = (x: number) => (sq ? Math.max(0.3, Math.min(sq.cabinAt(x, -0.3), sq.cabinAt(x, 0.3))) : 1);
  const rf = m.cabinFront - m.rakeFront * 0.6, rr = m.cabinRear + m.rakeRear * 0.6, y = m.width / 2 - m.shoulder - m.cabinInset - m.tumble * 0.6;
  return [
    { lo: [-e.rear, -e.left, m.rideHeight - 0.06 - H], hi: [e.front, e.right, waist - H] },
    { lo: [Math.max(rr, -e.rear), -Math.min(y, e.left), waist - H], hi: [Math.min(rf, e.front), Math.min(y, e.right), waist + m.cabinHeight * crushed((rf + rr) / 2) - H] },
  ];
}

const corner = (b: Box, i: number): V3 => [i & 1 ? b.hi[0] : b.lo[0], i & 2 ? b.hi[1] : b.lo[1], i & 4 ? b.hi[2] : b.lo[2]];

/** lowest and highest it reaches, in the world */
const span = (T: Body, b: Box): [number, number] => {
  const z = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const c = corner(b, i); return T.p[2] + T.F[2] * c[0] + T.Y[2] * c[1] + T.Z[2] * c[2]; });
  return [Math.min(...z), Math.max(...z)];
};

/** two blocks: which way apart is shortest, and the points where they overlap. Null if there is daylight between them */
function meet(A: Body, a: Box, B: Body, b: Box): { n: V3; deep: number; pts: V3[] } | null {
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
    if (Math.hypot(n[0], n[1], n[2]) < 0.05) continue;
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

/** Two vehicles, at any angle to each other. */
export function vehicleTouches(a: Solid, b: Solid, out: Touch[]) {
  const dx = a.body.p[0] - b.body.p[0], dy = a.body.p[1] - b.body.p[1], dz = a.body.p[2] - b.body.p[2], r = a.reach + b.reach;
  if (dx * dx + dy * dy + dz * dz > r * r) return;
  const bounce = (a.car.handling.restitution + b.car.handling.restitution) / 2;
  let side: { n: V3; deep: number; pts: V3[] } | null = null, height = 0;
  for (const p of a.boxes) for (const q of b.boxes) {
    const m = meet(a.body, p, b.body, q);
    if (!m) continue;
    if (Math.abs(m.n[2]) < 0.4) {
      // bumper to door: a shove along the ground, however much either of them is leaning
      const l = Math.hypot(m.n[0], m.n[1]);
      m.n = [m.n[0] / l, m.n[1] / l, 0];
      if (!side || m.deep > side.deep) {
        side = m;
        const [l1, h1] = span(a.body, p), [l2, h2] = span(b.body, q);
        height = (Math.max(l1, l2) + Math.min(h1, h2)) / 2;
      }
    } else {
      // one on top of the other: held up at each point
      const pts = m.pts.length > 4 ? m.pts.filter((_, i) => i % 2 === 0) : m.pts;
      for (const pt of pts) out.push({ a, b, p: pt, n: m.n, deep: m.deep, grip: 0.35, bounce: 0.05, hit: 0, rub: 0, push: 0 });
    }
  }
  if (side) {
    const p = [0, 1, 2].map((k) => side!.pts.reduce((s, q) => s + q[k], 0) / side!.pts.length) as V3;
    p[2] = height;
    out.push({ a, b, p, n: side.n, deep: side.deep, grip: 0.4, bounce, blow: true, hit: 0, rub: 0, push: 0 });
  }
}

/** Bodywork, and wheels at the end of their travel, against the ground, ramps and the tops of walls. */
export function groundTouches(s: Solid, land: Land, near: Patch, stops: Stop[], out: Touch[]) {
  const { body } = s;
  for (const q of stops) out.push({ a: s, b: q.on, p: [body.p[0] + q.r[0], body.p[1] + q.r[1], body.p[2] + q.r[2]], n: q.n, deep: q.deep, grip: 0.6, bounce: 0, wheel: q.wheel, hit: 0, rub: 0, push: 0 });
  const add = (l: V3, wheel?: number) => {
    const r = body.out(l[0], l[1], l[2]), x = body.p[0] + r[0], y = body.p[1] + r[1], z = body.p[2] + r[2];
    if (z > 45) return;
    const under = land.height(x, y, z, near) - z;
    if (under <= 0) return;
    const n = land.slope(x, y, z, near);
    out.push({ a: s, b: null, p: [x, y, z], n, deep: under * n[2], grip: wheel === undefined ? 0.45 : 0.7, bounce: 0.12, wheel, hit: 0, rub: 0, push: 0 });
  };
  // well clear of the ground on all four wheels: nothing else can be touching
  const lean = Math.abs(body.Z[2]), low = Math.abs(body.F[2]) * s.car.halfL + Math.abs(body.Y[2]) * s.car.halfW + s.car.handling.cgHeight * Math.max(0, lean);
  if (near.bare && body.Z[2] > 0 && body.p[2] - low + (s.car.model.rideHeight - 0.06) * lean > 0.02) return;
  const [b, cab] = s.boxes;
  for (let i = 0; i < 8; i++) { add(corner(b, i)); if (i & 4) add(corner(cab, i)); }
  for (const x of [-0.5, 0, 0.5]) for (const y of [-1, 1]) add([x * b.hi[0], y * b.hi[1], b.lo[2]]);
  // tyres on their sides
  if (body.Z[2] < 0.6) {
    const c = s.car, R = c.model.wheelRadius, H = c.handling.cgHeight;
    for (let i = 0; i < 4; i++) {
      if (c.damage.wheelOff[i]) continue;
      const w = c.wheelLocal(i), y = w.y + (i % 2 ? 0.12 : -0.12);
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add([w.x + x * R, y, R + z * R - H], i);
    }
  }
}

/** Sides of walls and posts. What is above a wall's top is over it, not up against it. */
export function wallTouches(s: Solid, land: Land, near: Patch, out: Touch[]) {
  const { body, boxes } = s, mid: V3 = body.p, sheer = land.nearSheer(mid[0], mid[1], s.reach);
  if (!near.tops.length && !sheer.length) return;
  const pts = boxes.flatMap((b) => Array.from({ length: 8 }, (_, i) => { const l = corner(b, i), r = body.out(l[0], l[1], l[2]); return [mid[0] + r[0], mid[1] + r[1], mid[2] + r[2]] as V3; }));
  const lowest = Math.min(...pts.map((p) => p[2])), highest = Math.max(...pts.map((p) => p[2])), shoulder = span(body, boxes[0])[1];
  const bounce = s.car.handling.restitution;
  const add = (p: V3, n: Vec, deep: number) => out.push({ a: s, b: null, p, n: [n.x, n.y, 0], deep, grip: 0.5, bounce, wall: true, blow: true, hit: 0, rub: 0, push: 0 });
  /** the same push at several points is one push in the middle of them */
  const gather = (hits: { p: V3; n: Vec; d: number }[], top = Infinity) => {
    while (hits.length) {
      const h = hits.pop()!, same = [h, ...hits.filter((q) => q.n.x * h.n.x + q.n.y * h.n.y > 0.98)];
      hits = hits.filter((q) => !same.includes(q));
      const w = same.reduce((t, q) => t + q.d, 0) || 1, deep = Math.max(...same.map((q) => q.d));
      const p = [0, 1, 2].map((k) => same.reduce((t, q) => t + q.p[k] * q.d, 0) / w) as V3;
      // it meets the wall over as much of its side as there is wall
      if (body.Z[2] > 0.7) p[2] = (lowest + Math.max(lowest, Math.min(top, shoulder))) / 2;
      add(p, h.n, deep);
    }
  };
  for (const t of near.tops) {
    const hits: { p: V3; n: Vec; d: number }[] = [];
    for (const p of pts) {
      const under = t.height - p[2];
      if (under < 0) { if (t.bank) fence(p, t); continue; }
      const o = overTopOf(t, p);
      if (!o) continue;
      if (t.bank && o.d > t.bank) hits.push({ p, n: o.n, d: o.d - t.bank });
      else if (o.d < under || t.sheer) hits.push({ p, n: o.n, d: o.d });
    }
    // the corner of an island, or a post, poking into its side between its corners
    if (!t.bank && lowest < t.height) for (const v of t.poly) poke(v, t.height, hits);
    gather(hits, t.height);
  }
  for (const w of sheer) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, l2 = ex * ex + ey * ey, hits: { p: V3; n: Vec; d: number }[] = [];
    for (const p of pts) {
      const t = ((p[0] - w.a.x) * ex + (p[1] - w.a.y) * ey) / l2, d = -((p[0] - w.a.x) * w.n.x + (p[1] - w.a.y) * w.n.y);
      if (t >= -0.02 && t <= 1.02 && d > 0 && d < 2.5) hits.push({ p, n: w.n, d });
    }
    gather(hits);
  }
  function fence(p: V3, t: WallTop) { const o = overTopOf(t, p); if (o && o.d > t.bank!) add(p, o.n, o.d - t.bank!); }
  function poke(v: Vec, top: number, hits: { p: V3; n: Vec; d: number }[]) {
    const z = clamp((Math.min(top, highest) + Math.max(0, lowest)) / 2, lowest, highest), l = body.into([v.x - mid[0], v.y - mid[1], z - mid[2]]);
    for (const b of boxes) {
      if (l[2] < b.lo[2] || l[2] > b.hi[2]) continue;
      const gaps = [b.hi[0] - l[0], l[0] - b.lo[0], b.hi[1] - l[1], l[1] - b.lo[1]], d = Math.min(...gaps);
      if (d <= 0) continue;
      const k = gaps.indexOf(d), a = k < 2 ? body.F : body.Y, sign = k % 2 ? 1 : -1, n = unit3([a[0] * sign, a[1] * sign, 0]);
      hits.push({ p: [v.x, v.y, z], n: { x: n[0], y: n[1] }, d });
    }
  }
}
const overTopOf = (t: WallTop, p: V3) => overTop(t, { x: p[0], y: p[1] });

const from = (p: V3, b: Body): V3 => [p[0] - b.p[0], p[1] - b.p[1], p[2] - b.p[2]];

/** Push everything that is touching apart. Several passes, so a pile settles instead of sinking into itself. */
export function settle(all: Touch[], passes = 4) {
  for (const t of all) {
    const A = t.a.body, B = t.b?.body, v = A.at(from(t.p, A)), u = B ? B.at(from(t.p, B)) : [0, 0, 0], rel: V3 = [v[0] - u[0], v[1] - u[1], v[2] - u[2]], vn = dot3(rel, t.n);
    t.hit = Math.max(0, -vn);
    t.rub = Math.hypot(rel[0] - t.n[0] * vn, rel[1] - t.n[1] * vn, rel[2] - t.n[2] * vn);
  }
  const slid: V3[] = all.map(() => [0, 0, 0]);
  for (let pass = 0; pass < passes; pass++) all.forEach((t, i) => {
    const A = t.a.body, B = t.b?.body, n = t.n, ra = from(t.p, A), rb = B ? from(t.p, B) : null;
    const slip = (): V3 => { const v = A.at(ra), u = B ? B.at(rb!) : [0, 0, 0]; return [v[0] - u[0], v[1] - u[1], v[2] - u[2]]; };
    const shove = (d: V3, j: number) => { A.push([d[0] * j, d[1] * j, d[2] * j], ra); if (B) B.push([-d[0] * j, -d[1] * j, -d[2] * j], rb!); };
    // only a real blow bounces
    const back = t.hit > 1 ? t.hit * t.bounce : 0;
    if (t.blow && pass) { const v = dot3(slip(), n); if (v >= 0) return; }
    const before = t.blow ? slip() : null;
    let j = (back - dot3(slip(), n)) / (A.give(ra, n) + (B ? B.give(rb!, n) : 0));
    const was = t.push;
    t.push = Math.max(0, was + j); j = t.push - was;
    if (j) shove(n, j);
    if (t.blow && pass) return;
    const v = before ?? slip(), vn = dot3(v, n), across: V3 = [v[0] - n[0] * vn, v[1] - n[1] * vn, v[2] - n[2] * vn], sp = Math.hypot(across[0], across[1], across[2]);
    if (sp < 1e-6) return;
    const d: V3 = [across[0] / sp, across[1] / sp, across[2] / sp], f = -sp / (A.give(ra, d) + (B ? B.give(rb!, d) : 0)), s = slid[i], had = [...s] as V3;
    for (let k = 0; k < 3; k++) s[k] += d[k] * f;
    const l = Math.hypot(s[0], s[1], s[2]), cap = t.grip * t.push;
    if (l > cap) for (let k = 0; k < 3; k++) s[k] *= cap / l;
    const move: V3 = [s[0] - had[0], s[1] - had[1], s[2] - had[2]];
    shove(move, 1);
  });
  // and out of each other, without that counting as speed
  const moved = new Map<string, number>();
  for (const t of all) {
    const key = `${t.a.car.id}|${t.b?.car.id ?? (t.wall ? 'w' : 'g')}`, flat = t.n[2] < 0.4 && t.n[2] > -0.4, soft = flat ? 0.85 : 0.25;
    const deep = Math.max(t.deep - 0.01, 0) * soft, left = deep - (moved.get(key) ?? 0);
    if (left <= 0) continue;
    if (!t.wall) moved.set(key, deep);
    const A = t.a.body, B = t.b?.body, ia = A.invMass, ib = B?.invMass ?? 0, go = Math.min(left, 0.3) / (ia + ib);
    for (let k = 0; k < 3; k++) { A.p[k] += t.n[k] * go * ia; if (B) B.p[k] -= t.n[k] * go * ib; }
  }
}

