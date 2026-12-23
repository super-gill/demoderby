import type { Car } from '../../sim/car';
import { Arena, distToLine } from '../../sim/arena';
import { poseOf, setUpright } from '../../sim/pose';
import type { ControlInput } from '../../sim/types';
import { clamp, lerp, wrapAngle } from '../../sim/vec';
import type { World } from '../../sim/world';
import type { AIDriver, AIProfile } from './driver';

const G = 9.81, STEP = 2, TOP = 34, SLOWEST = 9;

/** How a kind of vehicle likes to be driven. */
interface Manner {
  /** how much harder a landing it will take, and how much gentler it has to be slowed, than a truck */
  nerve: number; slow: number;
  /** how far sideways before the driver lifts, rad, and how eagerly the slide is gathered up */
  loose: number; gather: number;
  /** how quickly it goes back to the line it would like, with nobody in the way: a share of the way each second */
  settle: number;
}
const WHEELS: Manner = { nerve: 1, slow: 1, loose: 0.3, gather: 1, settle: 1.8 };
/** Tracks go round bends sideways with the power on, so a slide is only trouble once it is nearly broadside. */
const TRACKS: Manner = { nerve: 1.3, slow: 0.8, loose: 0.9, gather: 0.5, settle: 0.6 };
/** between walls, how much of that speed they use: a tank that runs wide there is soon on top of the wall, or of another one. On anything as wide as the oval, all of it */
const walled = (width: number) => lerp(0.4, 1, clamp((width - 15) / 3, 0, 1));
const mannerOf = (c: Car) => (c.model.monster?.tracks ? TRACKS : WHEELS);

/** What the course is like, the same for every driver: the line to take and the shape of the ground along it. */
interface Course {
  n: number;
  tx: Float32Array; ty: Float32Array;
  /** curvature, + bends to the left normal */
  bend: Float32Array;
  /** the line to take, metres left (+) of the middle */
  off: Float32Array;
  /** ground under a truck on that line every half metre, averaged over its wheelbase */
  ground: Float32Array;
}
const FINE = 4; // ground samples per centre-line point
const courses = new WeakMap<Arena, Course>();
/** fastest each driver dares to go at each point */
const plans = new WeakMap<AIDriver, { arena: Arena; dare: Float32Array }>();

function survey(arena: Arena): Course {
  const known = courses.get(arena);
  if (known) return known;
  const line = arena.centerline!, n = line.length, tx = new Float32Array(n), ty = new Float32Array(n), turn = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[(i + n - 1) % n], b = line[(i + 1) % n], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tx[i] = (b.x - a.x) / l; ty[i] = (b.y - a.y) / l;
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 3) % n, b = (i + 3) % n;
    turn[i] = wrapAngle(Math.atan2(ty[b], tx[b]) - Math.atan2(ty[a], tx[a])) / (6 * STEP);
  }
  const smooth = (v: Float32Array, r: number) => v.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += v[(i + k + n) % n]; return s / (2 * r + 1); });
  const bend = smooth(turn, 4), off = smooth(bend.map((k) => clamp(k * 60, -1, 1) * 3), 8);
  const m = n * FINE, raw = new Float32Array(m);
  for (let k = 0; k < m; k++) {
    const i = Math.floor(k / FINE), j = (i + 1) % n, u = (k % FINE) / FINE, o = lerp(off[i], off[j], u);
    raw[k] = arena.terrain!.at(lerp(line[i].x, line[j].x, u) - ty[i] * o, lerp(line[i].y, line[j].y, u) + tx[i] * o);
  }
  const ground = raw.map((_, k) => { let s = 0; for (let q = -3; q <= 3; q++) s += raw[(k + q + m) % m]; return s / 7; });
  const course = { n, tx, ty, bend, off, ground };
  courses.set(arena, course);
  return course;
}

/** Take off at sample `k` doing `v`: how hard it comes down, m/s into the ground, and how many samples on. Nothing if it never leaves. */
function flight(c: Course, k: number, v: number): { hit: number; on: number } | null {
  const m = c.ground.length, cell = STEP / FINE, h = (q: number) => c.ground[(q + m) % m];
  const slope = (q: number) => (h(q + 1) - h(q - 1)) / (2 * cell);
  if (v * v * (h(k + 2) - 2 * h(k) + h(k - 2)) / (4 * cell * cell) > -G * 0.9) return null;
  const up = v * slope(k);
  for (let q = 1; q < 200; q++) {
    const t = (q * cell) / v;
    if (h(k) + up * t - (G * t * t) / 2 <= h(k + q)) return q < 3 ? null : { hit: v * slope(k + q) - (up - G * t), on: q };
  }
  return null;
}

/** Reads the whole course once: corners by grip, crests by how hard the landing would be, then the braking for both. */
function plan(arena: Arena, me: Car, skill: number): Float32Array {
  const c = survey(arena), n = c.n, mu = Math.min(me.handling.gripFront, me.handling.gripRear) * arena.surfaceGrip;
  const t = mannerOf(me), tight = arena.desert || t !== TRACKS ? 1 : walled(arena.trackWidth!), lateral = mu * lerp(0.42, 0.68, skill) * tight, nerve = lerp(3.2, 6.4, skill) * t.nerve, top = lerp(21, TOP, skill) * tight, slow = mu * G * lerp(0.35, 0.55, skill) * t.slow;
  const dare = new Float32Array(n), land: { i: number; to: number }[] = [];
  for (let i = 0; i < n; i++) {
    dare[i] = Math.min(top, Math.sqrt((lateral * G) / Math.max(Math.abs(c.bend[i]), 1e-4)));
    for (let v = SLOWEST; v <= dare[i]; v++) {
      let worst = 0, far = 0;
      for (let s = 0; s < FINE; s++) { const f = flight(c, i * FINE + s, v); if (f) { worst = Math.max(worst, f.hit); far = Math.max(far, f.on); } }
      if (worst > nerve) { dare[i] = Math.max(SLOWEST, v - 1); break; }
      // there is no slowing down in the air, so it has to leave at a speed that suits where it lands
      if (far > 6 && v + 1 > dare[i]) land.push({ i, to: (i + Math.ceil(far / FINE)) % n });
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const { i, to } of land) dare[i] = Math.min(dare[i], dare[to] + 1);
    for (let i = n - 1; i >= 0; i--) dare[i] = Math.min(dare[i], Math.sqrt(dare[(i + 1) % n] ** 2 + 2 * slow * STEP));
  }
  return dare;
}

const ahead = (a: number, b: number, n: number) => ((((b - a) % n) + n) % n) * STEP;

/**
 * Racing over rolling ground. The plan reads whoops and jumps off the terrain itself, so it works on any course.
 * Skill sets how close to the limit it is, consistency how often that is misjudged.
 */
export const RoughProfile: AIProfile = {
  id: 'rough',
  drive(d: AIDriver, w: World, me: Car, dt: number): ControlInput {
    const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false }, line = w.arena.centerline;
    if (!line || !w.arena.terrain) return idle;
    if (w.countdown > 0) return idle;
    const { p, mem: m } = d, c = survey(w.arena), n = c.n, i = me.trackIdx;
    let mine = plans.get(d);
    if (mine?.arena !== w.arena) plans.set(d, mine = { arena: w.arena, dare: plan(w.arena, me, p.skill) });

    // over, lost, or going nowhere: do what a driver with an R key would, no quicker
    const pose = poseOf(me), over = pose.tipped;
    m.over = over ? (m.over ?? 0) + dt : 0;
    m.lying = pose.settled ? (m.lying ?? 0) + dt : 0;
    if (m.lying > 0.9 + (1 - p.skill) * 1.5) { setUpright(me, w.arena, w.cars); m.lying = m.over = 0; }
    m.lost = distToLine(line, me.pos).d > w.arena.trackWidth! * 1.4 ? (m.lost ?? 0) + dt : 0;
    if (ahead(m.mark ?? i, i, n) > 6 && ahead(m.mark ?? i, i, n) < n) { m.mark = i; m.idle = 0; } else { m.mark ??= i; m.idle = (m.idle ?? 0) + dt; }
    if (m.over > 7 || m.lost > 2.5 || m.idle > (me.putBackAt.goes ? 5 : 9)) { w.putBack(me); m.over = m.lost = m.idle = m.back = 0; m.mark = me.trackIdx; return idle; }
    if (over) return idle;

    const tracks = !!me.model.monster?.tracks, t = mannerOf(me);
    const f = me.forward, vF = me.vel.x * f.x + me.vel.y * f.y, speed = me.speed;
    const facing = wrapAngle(Math.atan2(c.ty[i], c.tx[i]) - me.angle);
    if (me.air > 0.05) {
      // in the air: bring the nose to the angle of what it is about to come down on. Tracks hardly tip it, and would only land locked
      const on = (i * FINE + Math.round((speed * 0.35) / (STEP / FINE))) % c.ground.length, k = c.ground.length;
      const lie = Math.atan((c.ground[(on + 4) % k] - c.ground[(on + k - 4) % k]) / (8 * (STEP / FINE))), err = me.pitch + me.pitchRate * 0.3 - lie;
      return { throttle: err < 0.05 || tracks ? 1 : 0, brake: err > 0.22 && !tracks ? 1 : 0, steer: 0, handbrake: false };
    }
    if ((m.back ?? 0) > 0) { m.back -= dt; return { ...idle, brake: 1, steer: facing > 0 ? -1 : 1 }; }
    // (two tanks nose to nose would back off and meet again for ever, if they both took as long about it)
    if (d.stuckCheck(me, dt, 1.2) || (Math.abs(facing) > 2 && speed < 6)) m.back = tracks && w.cars.some((o) => o !== me && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y) < 7) ? 1.4 + d.rng.next() * 1.4 : 1.4;

    // --- the others: who is in the way, and who is alongside ---
    const at = (o: Car) => (o.pos.x - line[o.trackIdx].x) * -c.ty[o.trackIdx] + (o.pos.y - line[o.trackIdx].y) * c.tx[o.trackIdx];
    const half = w.arena.trackWidth! / 2 - 1.8, here = at(me);
    let cap = Infinity, shift = 0, nudge = 0;
    for (const o of w.cars) {
      if (o === me) continue;
      const fwd = ahead(i, o.trackIdx, n), back = ahead(o.trackIdx, i, n), lon = fwd <= back ? fwd : -back;
      if (lon < -7 || lon > 30) continue;
      const lat = at(o), gap = lat - here;
      if (Math.abs(lon) < 7 && Math.abs(gap) < 3.6) nudge -= Math.sign(gap || 1) * (3.6 - Math.abs(gap)) * (1.1 - p.aggression * 0.6);
      if (lon < 3 || Math.abs(lat - (c.off[(i + Math.round(lon / STEP)) % n] + (m.lane ?? 0))) > 3) continue;
      const theirs = o.wrecked ? 0 : o.vel.x * c.tx[o.trackIdx] + o.vel.y * c.ty[o.trackIdx];
      if (theirs > speed + 1.5) continue;
      // go round on the side with more room, and hang back until that is done
      const side = lat > 0 ? -1 : 1;
      shift = clamp(lat + side * 4 - c.off[(i + Math.round(lon / STEP)) % n], -half * 1.5, half * 1.5);
      if (Math.abs(gap) < 2.8) cap = Math.min(cap, Math.max(5, theirs + (lon - 6.5 - p.caution * 5) * 0.6));
    }
    // (off the grid they keep to their own side to begin with: tanks that lean on each other climb each other)
    if (tracks) m.lane ??= here - c.off[i];
    m.lane = (m.lane ?? 0) + (shift + nudge - (m.lane ?? 0)) * Math.min(1, dt * (shift || nudge ? 1.8 : t.settle));

    // --- steering: at a point on the line ahead ---
    const j = (i + Math.max(2, Math.round((5 + speed * 0.4) / STEP))) % n, o = clamp(c.off[j] + m.lane, -half, half);
    // (at a crawl, hauling on one track takes the pull off both, and it would never climb out of the water)
    let steer = wrapAngle(Math.atan2(line[j].y + c.tx[j] * o - me.pos.y, line[j].x - c.ty[j] * o - me.pos.x) - me.angle) * (1.7 + p.skill * 0.6) * (tracks ? clamp(speed / 6, 0.35, 1) : 1);
    const slide = Math.atan2(me.vel.y * f.x - me.vel.x * f.y, Math.max(Math.abs(vF), 1));
    if (Math.abs(slide) > 0.22 && speed > 5) steer = lerp(steer, slide * 1.8, clamp((Math.abs(slide) - 0.22) / 0.4, 0, 1) * (0.4 + 0.4 * p.skill) * t.gather);

    // --- speed: what it dares, judged a little differently for every stretch, and now and then badly wrong ---
    if ((m.judge ?? -1) !== Math.floor(i / 60)) { m.judge = Math.floor(i / 60); m.pace = 1 + (d.rng.next() - 0.55) * 0.24 * (1.15 - p.consistency) + (d.rng.next() < 0.03 + 0.1 * (1 - p.consistency) ? 0.28 : 0); }
    let want = Infinity;
    for (let k = 1; k < 5; k++) want = Math.min(want, mine.dare[(i + k) % n]);
    want = Math.min(want * m.pace, cap) * (1 - (1 - me.damage.condition) * p.caution * 0.3);
    const fast = speed - want;
    let throttle = fast < -0.7 ? 1 : fast < 0.6 ? 0.45 : 0;
    if (Math.abs(slide) > t.loose) throttle *= 0.5;
    const hot = me.damage.temp - 104;
    if (hot > 0) throttle *= clamp(1 - hot / 18, 0.3, 1);
    return { throttle, brake: fast > 1.5 ? clamp(fast / 6, 0.2, 1) : 0, steer: clamp(steer, -1, 1), handbrake: false };
  },
};
