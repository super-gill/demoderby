import { Car } from '../../sim/car';
import { ControlInput } from '../../sim/types';
import { Vec, clamp, wrapAngle } from '../../sim/vec';
import { World } from '../../sim/world';
import { AIDriver, AIProfile } from './driver';

/**
 * Arena derby: pick a victim, lead the aim, ram. Cautious drivers protect their radiator and
 * switch to reversing into people once the front is hurt (a real derby tactic).
 */
export const DerbyProfile: AIProfile = {
  id: 'derby',
  drive(d: AIDriver, w: World, me: Car, dt: number): ControlInput {
    const p = d.p, m = d.mem;
    m.retarget = (m.retarget ?? 0) - dt;
    let target = m.target !== undefined ? w.car(m.target) : undefined;
    if (!target || target.wrecked || m.retarget <= 0) {
      target = pickTarget(d, w, me);
      m.target = target ? target.id : -1;
      m.retarget = 3 + d.rng.next() * 4;
    }
    if (!target) return { throttle: 0, brake: 0, steer: 0, handbrake: false };
    const speed = me.speed, f = me.forward;
    const dm = me.damage;
    // which end still has wheels decides which way the car can actually push
    const offF = +dm.wheelOff[0] + +dm.wheelOff[1], offR = +dm.wheelOff[2] + +dm.wheelOff[3];
    // (a coach keeps its engine in the tail, so it never does better backwards)
    const frontHurt = offR > offF ? false : offF > offR ? true : me.model.bus ? false : dm.crush.front > 75 - p.caution * 35 || (dm.loadout.radiator !== 'relocated' && dm.radiator < 0.2 + p.caution * 0.3) || dm.temp > 118;

    const dist = gap(target, me);

    // --- pile-ups: notice being pinned, get out by whichever way is free, then come back with speed ---
    if ((m.escape ?? 0) > 0) {
      m.escape -= dt;
      m.escAng = freeAngle(w, me, m.escAng);
      // gear locked in for the escape; if it isn't working, try the other way
      m.escStill = speed < 0.35 ? (m.escStill ?? 0) + dt : 0;
      if (m.escStill > 0.8) { m.escFwd = m.escFwd ? 0 : 1; m.escStill = 0; m.escape = Math.max(m.escape, 1.2); }
      // keep going until there is real space, not for a fixed time
      const clear = Math.hypot(me.pos.x - m.escX, me.pos.y - m.escY) > 5;
      if (clear && m.escape < 1.5) m.escape = Math.min(m.escape, 0);
      if (m.escape <= 0) m.regroup = 1.5 + d.rng.next() * 1.5 - p.aggression * 0.8;
      return escapeDrive(me, m.escAng, !!m.escFwd);
    }
    const boxed = w.cars.some(o => o !== me && o !== me.towing && gap(o, me) < 7 + me.extra) || !w.arena.inside(me.pos, 3.5);
    // (or hung up on a ramp, where there are any: that takes longer to be sure of)
    const hung = !boxed && !!w.arena.jumps?.length;
    m.pinned = speed < 2.2 && (boxed || hung) ? (m.pinned ?? 0) + dt * (hung ? 0.4 : 1) : Math.max(0, (m.pinned ?? 0) - dt * 2);
    if (m.pinned > 0.6 + p.caution * 0.4 - p.aggression * 0.2) {
      m.pinned = 0;
      m.escAng = freeAngle(w, me, NaN);
      const rel = wrapAngle(m.escAng - me.angle);
      m.escFwd = Math.abs(rel) < Math.PI / 2 ? 1 : 0;
      m.escStill = 0;
      m.escape = 2.6 + d.rng.next() * 0.8;
      m.escX = me.pos.x; m.escY = me.pos.y;
      // and pick someone who isn't buried in the same heap
      m.target = -1; m.retarget = 0;
      const t2 = pickTarget(d, w, me, target.id);
      if (t2) { m.target = t2.id; m.retarget = 3 + d.rng.next() * 4; }
      return escapeDrive(me, m.escAng, !!m.escFwd);
    }
    // regroup: open the gap before turning back in, so the next hit has a run-up
    if (me.sinceCarHit > 40) m.regroup = 0; // clock's ticking on the no-contact rule: just go
    if ((m.regroup ?? 0) > 0) {
      m.regroup -= dt;
      if (dist < 16) {
        const away = freeAngle(w, me, Math.atan2(me.pos.y - target.pos.y, me.pos.x - target.pos.x), 0.5);
        const rel = wrapAngle(away - me.angle);
        return { throttle: Math.abs(rel) > 1.6 ? 0.5 : 0.85, brake: 0, steer: clamp(rel * 2, -1, 1), handbrake: false };
      }
      m.regroup = 0;
    }
    const lead = clamp(dist / Math.max(speed + 6, 8), 0, 1.4) * (0.5 + p.skill * 0.5);
    // a coach is soft at the back, where its engine is: the cannier the driver, the further back they aim
    const tail = target.model.bus ? target.halfL * p.skill : 0, tf = target.forward;
    // where it is the caravans that count, that is what to hit
    const { pos: at } = (w.mustTow && target.towing) || target;
    const tx = at.x + target.vel.x * lead - tf.x * tail, ty = at.y + target.vel.y * lead - tf.y * tail;
    const round = theLongWay(w, me, target), want = round ? Math.atan2(round.y - me.pos.y, round.x - me.pos.x) : Math.atan2(ty - me.pos.y, tx - me.pos.x);
    const wobble = (d.rng.next() - 0.5) * 0.4 * (1 - p.consistency);

    if (frontHurt) {
      const diff = wrapAngle(want + Math.PI - me.angle);
      let steer = clamp(-diff * 2.2 + wobble, -1, 1);
      if (!w.arena.inside({ x: me.pos.x - f.x * 7, y: me.pos.y - f.y * 7 }, 2)) steer = clamp(steer * 0.3 + (d.rng.next() < 0.5 ? 0.6 : -0.6), -1, 1);
      return { throttle: 0, brake: Math.abs(diff) > 2.4 ? 0.5 : 1, steer, handbrake: false };
    }
    const diff = wrapAngle(want - me.angle);
    let steer = clamp(diff * 2.0 + wobble, -1, 1);
    let throttle = (0.6 + p.aggression * 0.4) * (dm.temp > 112 ? 1 - p.caution * 0.5 : 1);
    let brake = 0, handbrake = false;
    if (Math.abs(diff) > 1.3 && speed > 12) { throttle = 0.3; handbrake = Math.abs(diff) > 1.8 && d.rng.next() < p.skill; }
    if (Math.abs(diff) > 2.3 && dist < 10 && speed < 6) { throttle = 0; brake = 1; steer = -Math.sign(diff); }
    // following a track round to them, there are bends to get round first
    if (round && speed > 9 && Math.abs(diff) > 0.35) { throttle = 0; if (speed > 13) brake = 0.5; }
    const ahead = { x: me.pos.x + me.vel.x * 0.9, y: me.pos.y + me.vel.y * 0.9 };
    if (speed > 10 && !w.arena.inside(ahead, 1.5) && dist > 12) { brake = 0.6; throttle = 0; }
    return { throttle, brake, steer, handbrake };
  },
};

/** with a wall between them, on a track, where to head for instead: a little way along it, whichever way round is shorter. Nothing, if it can just go for them */
function theLongWay(w: World, me: Car, o: Car): Vec | null {
  const line = w.arena.centerline, dx = o.pos.x - me.pos.x, dy = o.pos.y - me.pos.y, steps = Math.ceil(Math.hypot(dx, dy) / 3);
  if (!line) return null;
  for (let k = 1; k < steps; k++) if (!w.arena.inside({ x: me.pos.x + (dx * k) / steps, y: me.pos.y + (dy * k) / steps }, 0)) {
    const n = line.length, on = (o.trackIdx - me.trackIdx + n) % n;
    return line[(me.trackIdx + (on < n / 2 ? 5 : n - 5)) % n];
  }
  return null;
}

/** distance between two cars, to the nearest part of a long one */
const gap = (o: Car, me: Car) => { const q = o.nearest(me.pos); return Math.hypot(q.x - me.pos.x, q.y - me.pos.y); };

function pickTarget(d: AIDriver, w: World, me: Car, avoid = -1) {
  let best: Car | undefined, bestScore = Infinity;
  for (const c of w.racers) {
    if (c === me || c.wrecked) continue;
    if (c.id === avoid && d.rng.next() < 0.8) continue;
    const dist = gap(c, me);
    let s = dist * (0.7 + d.rng.next() * 0.6);
    if (c.isPlayer) s *= 0.8;
    if (c.model.bus) s *= 0.65; // everyone wants to be the one who stopped the coach
    // someone already wedged in a heap is a poor target: going in just adds another car to it
    let crowd = 0;
    for (const o of w.cars) if (o !== c && o !== me && o !== c.towing && o !== me.towing && !o.wrecked && Math.hypot(o.pos.x - c.pos.x, o.pos.y - c.pos.y) < 7) crowd++;
    s *= 1 + crowd * 0.45;
    s *= 1 - d.p.aggression * 0.4 * (1 - c.damage.condition); // aggressive drivers finish off the wounded
    if (s < bestScore) { bestScore = s; best = c; }
  }
  return best;
}

/** direction with the most room: away from nearby cars and walls. prev biases toward the last choice so it doesn't dither */
function freeAngle(w: World, me: Car, prev: number, bias = 0.25) {
  let ex = 0, ey = 0;
  for (const o of w.cars) {
    if (o === me || o === me.towing) continue; // wrecks are obstacles too
    const q = o.nearest(me.pos), dx = me.pos.x - q.x, dy = me.pos.y - q.y, dd = Math.hypot(dx, dy);
    if (dd > 10 || dd < 1e-3) continue;
    const k = 1 / (dd * dd);
    ex += dx / dd * k * 10; ey += dy / dd * k * 10;
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, cx = Math.cos(a), cy = Math.sin(a);
    if (!w.arena.inside({ x: me.pos.x + cx * 5, y: me.pos.y + cy * 5 }, 1.5)) { ex -= cx * 0.6; ey -= cy * 0.6; }
    if (!w.arena.inside({ x: me.pos.x + cx * 10, y: me.pos.y + cy * 10 }, 1.5)) { ex -= cx * 0.2; ey -= cy * 0.2; }
  }
  if (Number.isFinite(prev)) { ex += Math.cos(prev) * bias; ey += Math.sin(prev) * bias; }
  if (Math.hypot(ex, ey) < 1e-4) return Number.isFinite(prev) ? prev : me.angle + Math.PI;
  return Math.atan2(ey, ex);
}

function escapeDrive(me: Car, ang: number, fwd: boolean): ControlInput {
  if (fwd) {
    const rel = wrapAngle(ang - me.angle);
    return { throttle: 1, brake: 0, steer: clamp(rel * 2.2, -1, 1), handbrake: false };
  }
  // reversing: point the tail at the gap (steering works the other way round going backwards)
  const rel = wrapAngle(ang - (me.angle + Math.PI));
  return { throttle: 0, brake: 1, steer: clamp(-rel * 2.2, -1, 1), handbrake: false };
}
