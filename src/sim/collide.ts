import { Car } from './car';
import { Arena, POST_HEIGHT, WALL_STEP, Wall, overTop } from './arena';
import { Vec, clamp } from './vec';

export interface Contact {
  a: Car;
  b: Car | null; // null = static world
  p: Vec; // contact point
  n: Vec; // normal pushing a away from b
  depth: number;
  /** height of the contact, where it matters: a tumbling truck is tripped by a wall that catches it low down */
  z?: number;
}

export function project(c: Vec[], ax: Vec) {
  let lo = Infinity, hi = -Infinity;
  for (const p of c) { const d = p.x * ax.x + p.y * ax.y; if (d < lo) lo = d; if (d > hi) hi = d; }
  return [lo, hi];
}

function pointInCar(car: Car, p: Vec, pad = 0) {
  return car.insideLocal(car.toLocal(p), pad);
}

export function carVsCar(a: Car, b: Car): Contact | null {
  const dx = a.pos.x - b.pos.x, dy = a.pos.y - b.pos.y;
  const reach = a.halfL + b.halfL + 0.5;
  if (dx * dx + dy * dy > reach * reach) return null;
  const ca = a.corners(), cb = b.corners();
  const axes = [a.forward, a.right, b.forward, b.right];
  let best = Infinity;
  let bestAx: Vec = axes[0];
  for (const ax of axes) {
    const [a0, a1] = project(ca, ax), [b0, b1] = project(cb, ax);
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return null;
    if (o < best) { best = o; bestAx = ax; }
  }
  let n = bestAx;
  if (n.x * dx + n.y * dy < 0) n = { x: -n.x, y: -n.y };
  // contact point: average of corners that are inside the other box
  let sx = 0, sy = 0, k = 0;
  for (const p of ca) if (pointInCar(b, p, 0.05)) { sx += p.x; sy += p.y; k++; }
  for (const p of cb) if (pointInCar(a, p, 0.05)) { sx += p.x; sy += p.y; k++; }
  let p: Vec;
  if (k > 0) p = { x: sx / k, y: sy / k };
  else p = { x: (a.pos.x + b.pos.x) / 2, y: (a.pos.y + b.pos.y) / 2 };
  return { a, b, p, n, depth: best };
}

/**
 * Wall vertices that actually stick out into the drivable area (island corners, open wall ends).
 * A vertex shared by two segments of a smooth or concave wall is not a corner to catch on:
 * treating it as one made cars sliding along a curved barrier snag on every seam.
 */
const pokeCache = new WeakMap<Arena, Set<Vec>>();
function pokingVertices(arena: Arena) {
  let set = pokeCache.get(arena);
  if (set) return set;
  set = new Set<Vec>();
  const ending = new Map<Vec, Wall>(), starting = new Map<Vec, Wall>();
  for (const w of arena.walls) { ending.set(w.b, w); starting.set(w.a, w); }
  for (const w of arena.walls) {
    for (const v of [w.a, w.b]) {
      const w1 = ending.get(v), w2 = starting.get(v);
      if (!w1 || !w2) { set.add(v); continue; } // open end
      // does the next segment fold back behind the previous one (a convex corner poking at the track)?
      const behind = (w2.b.x - w1.a.x) * w1.n.x + (w2.b.y - w1.a.y) * w1.n.y;
      const turn = Math.acos(clamp(w1.n.x * w2.n.x + w1.n.y * w2.n.y, -1, 1));
      if (behind < 0 && turn > 0.5) set.add(v);
    }
  }
  pokeCache.set(arena, set);
  return set;
}

export function carVsWorld(car: Car, arena: Arena, out: Contact[]) {
  if (car.mon?.tumble && arena.tops) return tumbleVsWorld(car, arena, out);
  // a truck's wheels can be above a wall: those are over it, not up against it
  const wz = arena.tops && car.mon ? car.mon.wz : null, follow = car.mon?.follow, partly = !!wz && car.mon!.atop.includes(true);
  if (wz) fence(car, arena, car.corners(), out);
  const pokes = pokingVertices(arena);
  const corners = car.corners(), wheel = [0, 1, 3, 2];
  for (const w of arena.walls) {
    // set back on its wheels across a wall, a truck can start out further into it than anything drives
    const reach = wz && w.outer ? 6 : 2.5;
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y;
    const el2 = ex * ex + ey * ey;
    let deepest = 0, dp: Vec | null = null;
    for (let i = 0; i < 4; i++) {
      let c = corners[i];
      const up = wz ? wz[wheel[i]] : 0;
      if (up > w.height - WALL_STEP || follow?.[wheel[i]]) continue;
      if (up > 0.05) c = rounded(car, c, i < 2 ? -1 : 1, w.height - up);
      const t = ((c.x - w.a.x) * ex + (c.y - w.a.y) * ey) / el2;
      if (t < -0.02 || t > 1.02) continue;
      const d = (c.x - w.a.x) * w.n.x + (c.y - w.a.y) * w.n.y;
      if (d < 0 && d > -reach && d < deepest) { deepest = d; dp = c; }
    }
    if (dp) out.push({ a: car, b: null, p: dp, n: w.n, depth: -deepest });
    // wall end point poking into the car (island corners)
    for (const e of [w.a, w.b]) {
      if (!pokes.has(e)) continue;
      const l = car.toLocal(e);
      const E = car.ext;
      const q = (l.x > 0 ? 0 : 2) + (l.y > 0 ? 1 : 0);
      if (wz && (follow![q] || wz[q] > w.height - WALL_STEP)) continue;
      const ox = l.x > 0 ? E.front - l.x : E.rear + l.x, oy = l.y > 0 ? E.right - l.y : E.left + l.y;
      if (ox > 0 && oy > 0) {
        const f = car.forward, r = car.right;
        let n: Vec, depth: number;
        if (ox < oy) { const s = l.x > 0 ? -1 : 1; n = { x: f.x * s, y: f.y * s }; depth = ox; }
        else { const s = l.y > 0 ? -1 : 1; n = { x: r.x * s, y: r.y * s }; depth = oy; }
        out.push({ a: car, b: null, p: e, n, depth });
      }
    }
  }
  if (car.model.bus) flank(car, arena, out);
  if (partly) lowWheels(car, arena, out);
  vsPosts(car, arena, out);
}

/** A long side bows into the inside of a bend with both its corners still clear, so feel for walls along it as well. */
function flank(car: Car, arena: Arena, out: Contact[]) {
  const e = car.ext, n = Math.ceil((e.front + e.rear) / 1.2);
  let best: Contact | null = null;
  for (let i = 1; i < n; i++) for (const y of [-e.left, e.right]) {
    const p = car.toWorld(-e.rear + ((e.front + e.rear) * i) / n, y);
    if (arena.inside(p, 0)) continue;
    // the wall it has just gone through is the nearest one it is behind
    let d = 2.5, w: Wall | null = null;
    for (const q of arena.walls) {
      const ex = q.b.x - q.a.x, ey = q.b.y - q.a.y, t = ((p.x - q.a.x) * ex + (p.y - q.a.y) * ey) / (ex * ex + ey * ey);
      const under = -((p.x - q.a.x) * q.n.x + (p.y - q.a.y) * q.n.y);
      if (t >= -0.02 && t <= 1.02 && under > 0 && under < d) { d = under; w = q; }
    }
    if (w && d > (best?.depth ?? 0)) best = { a: car, b: null, p, n: w.n, depth: d };
  }
  if (best) out.push(best);
}

/** With some wheels up on a wall and others down beside it, the lower ones meet its side with their own edges, not the corners of the truck. */
function lowWheels(car: Car, arena: Arena, out: Contact[]) {
  const { wz, atop, follow } = car.mon!, R = car.model.wheelRadius, hw = car.model.monster!.tyreWidth / 2, f = car.forward, r = car.right;
  for (const w of arena.tops!) {
    let best: Contact | null = null;
    for (let i = 0; i < 4; i++) {
      if (atop[i] || follow[i] || wz[i] > w.height - WALL_STEP) continue;
      const c = car.wheels[i];
      for (const a of [R, -R]) for (const b of [hw, -hw]) {
        const p = rounded(car, { x: c.x + f.x * a + r.x * b, y: c.y + f.y * a + r.y * b }, a > 0 ? -1 : 1, w.height - wz[i]), o = overTop(w, p);
        if (o && o.d > (best?.depth ?? 0)) best = { a: car, b: null, p, n: o.n, depth: Math.min(o.d, 0.4) };
      }
    }
    if (best) out.push(best);
  }
}

/** A tyre is round: once its hub is above a wall, it reaches less far forward at the height of that wall. */
function rounded(car: Car, c: Vec, way: number, below: number): Vec {
  const R = car.model.wheelRadius, k = R - below;
  if (k <= 0) return c;
  const back = way * (R - Math.sqrt(R * R - k * k)), f = car.forward;
  return { x: c.x + f.x * back, y: c.y + f.y * back };
}

/** The catch fence at the back of the bank behind an arena wall. There is no going over this one. */
function fence(car: Car, arena: Arena, pts: Vec[], out: Contact[], at?: (p: Vec) => number) {
  for (const w of arena.tops!) {
    if (!w.bank) continue;
    let best: Contact | null = null;
    for (const p of pts) {
      const o = overTop(w, p);
      if (o && o.d > w.bank && o.d - w.bank > (best?.depth ?? 0)) best = { a: car, b: null, p, n: o.n, depth: o.d - w.bank, z: at?.(p) };
    }
    if (best) out.push(best);
  }
}

/** A truck off its wheels against the walls: it is caught by whichever parts of it are down beside them, not by the parts above. */
function tumbleVsWorld(car: Car, arena: Arena, out: Contact[]) {
  const pts = car.mon!.tumble!.points, height = (p: Vec) => (p as { z?: number }).z ?? 0;
  fence(car, arena, pts, out, height);
  for (const w of arena.tops!) {
    let best: Contact | null = null;
    for (const p of pts) {
      const under = w.height - p.z;
      if (under < WALL_STEP) continue;
      const o = overTop(w, p);
      // nearer the top than the side: it is lying on it
      if (o && o.d < under && o.d > (best?.depth ?? 0)) best = { a: car, b: null, p, n: o.n, depth: o.d, z: p.z };
    }
    if (best) out.push(best);
  }
}

function vsPosts(car: Car, arena: Arena, out: Contact[]) {
  for (const post of arena.posts) {
    const l = car.toLocal(post.p);
    if (arena.tops && car.mon) {
      // over it or climbing it, not up against it
      const q = (l.x > 0 ? 0 : 2) + (l.y > 0 ? 1 : 0);
      if (car.mon.follow[q] || car.mon.wz[q] > POST_HEIGHT[post.kind] - WALL_STEP) continue;
    }
    const qx = clamp(l.x, -car.ext.rear, car.ext.front), qy = clamp(l.y, -car.ext.left, car.ext.right);
    const dx = l.x - qx, dy = l.y - qy;
    const d = Math.hypot(dx, dy);
    if (d < post.r) {
      let nl: Vec, depth: number;
      if (d > 1e-4) { nl = { x: -dx / d, y: -dy / d }; depth = post.r - d; }
      else { nl = l.x > 0 ? { x: -1, y: 0 } : { x: 1, y: 0 }; depth = post.r; }
      const cp = car.toWorld(qx, qy);
      const c = Math.cos(car.angle), s = Math.sin(car.angle);
      out.push({ a: car, b: null, p: cp, n: { x: nl.x * c - nl.y * s, y: nl.x * s + nl.y * c }, depth });
    }
  }
}

export interface ImpactResult { impactSpeed: number; tangentSpeed: number }

/** Impulse response. Returns closing speed along the normal (for damage) and the sliding speed (for sparks). */
export function resolve(ct: Contact, friction = 0.45): ImpactResult {
  const { a, b, p, n } = ct;
  const rax = p.x - a.pos.x, ray = p.y - a.pos.y;
  let vx = a.vel.x - a.angVel * ray, vy = a.vel.y + a.angVel * rax;
  let rbx = 0, rby = 0;
  if (b) {
    rbx = p.x - b.pos.x; rby = p.y - b.pos.y;
    vx -= b.vel.x - b.angVel * rby;
    vy -= b.vel.y + b.angVel * rbx;
  }
  const vn = vx * n.x + vy * n.y;
  // positional correction
  const invA = a.invMass, invB = b ? b.invMass : 0;
  const corr = Math.max(ct.depth - 0.01, 0) * 0.85 / (invA + invB);
  a.pos.x += n.x * corr * invA; a.pos.y += n.y * corr * invA;
  if (b) { b.pos.x -= n.x * corr * invB; b.pos.y -= n.y * corr * invB; }
  const tx = -n.y, ty = n.x;
  const vt = vx * tx + vy * ty;
  if (vn >= 0) return { impactSpeed: 0, tangentSpeed: Math.abs(vt) };

  const e = b ? (a.handling.restitution + b.handling.restitution) / 2 : a.handling.restitution;
  const rnA = rax * n.y - ray * n.x;
  const rnB = rbx * n.y - rby * n.x;
  const kn = invA + rnA * rnA * a.invInertia + (b ? invB + rnB * rnB * b.invInertia : 0);
  const j = (-(1 + e) * vn) / kn;
  a.applyImpulse(n.x * j, n.y * j, rax, ray);
  if (b) b.applyImpulse(-n.x * j, -n.y * j, rbx, rby);

  const rtA = rax * ty - ray * tx;
  const rtB = rbx * ty - rby * tx;
  const kt = invA + rtA * rtA * a.invInertia + (b ? invB + rtB * rtB * b.invInertia : 0);
  const jt = clamp(-vt / kt, -friction * j, friction * j);
  a.applyImpulse(tx * jt, ty * jt, rax, ray);
  if (b) b.applyImpulse(-tx * jt, -ty * jt, rbx, rby);
  return { impactSpeed: -vn, tangentSpeed: Math.abs(vt) };
}
