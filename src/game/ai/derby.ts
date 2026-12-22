import { Car } from '../../sim/car';
import { ControlInput } from '../../sim/types';
import { clamp, wrapAngle } from '../../sim/vec';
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
    const frontHurt = dm.crush.front > 75 - p.caution * 35 || (dm.loadout.radiator !== 'relocated' && dm.radiator < 0.2 + p.caution * 0.3) || dm.temp > 118;

    if ((m.unstick ?? 0) > 0) {
      m.unstick -= dt;
      return frontHurt ? { throttle: 1, brake: 0, steer: m.unstickSteer, handbrake: false } : { throttle: 0, brake: 1, steer: m.unstickSteer, handbrake: false };
    }
    if (d.stuckCheck(me, dt, 1.3)) { m.unstick = 0.8 + d.rng.next() * 0.6; m.unstickSteer = d.rng.next() < 0.5 ? -1 : 1; }

    const dist = Math.hypot(target.pos.x - me.pos.x, target.pos.y - me.pos.y);
    // don't just shove: when locked against someone, back off and take a run-up
    if ((m.backoff ?? 0) > 0) {
      m.backoff -= dt;
      const room = w.arena.inside({ x: me.pos.x - f.x * 5, y: me.pos.y - f.y * 5 }, 2);
      if (room) return frontHurt ? { throttle: 1, brake: 0, steer: 0, handbrake: false } : { throttle: 0, brake: 1, steer: 0, handbrake: false };
      m.backoff = 0;
    }
    m.shove = dist < 6.5 && speed < 4.5 ? (m.shove ?? 0) + dt : 0;
    if (m.shove > 0.5 - p.aggression * 0.2) { m.shove = 0; m.backoff = 0.9 + d.rng.next() * 0.6; d.mem.stuck = 0; }
    const lead = clamp(dist / Math.max(speed + 6, 8), 0, 1.4) * (0.5 + p.skill * 0.5);
    const tx = target.pos.x + target.vel.x * lead, ty = target.pos.y + target.vel.y * lead;
    const want = Math.atan2(ty - me.pos.y, tx - me.pos.x);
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
    const ahead = { x: me.pos.x + me.vel.x * 0.9, y: me.pos.y + me.vel.y * 0.9 };
    if (speed > 10 && !w.arena.inside(ahead, 1.5) && dist > 12) { brake = 0.6; throttle = 0; }
    return { throttle, brake, steer, handbrake };
  },
};

function pickTarget(d: AIDriver, w: World, me: Car) {
  let best: Car | undefined, bestScore = Infinity;
  for (const c of w.cars) {
    if (c === me || c.wrecked) continue;
    const dist = Math.hypot(c.pos.x - me.pos.x, c.pos.y - me.pos.y);
    let s = dist * (0.7 + d.rng.next() * 0.6);
    if (c.isPlayer) s *= 0.8;
    s *= 1 - d.p.aggression * 0.4 * (1 - c.damage.condition); // aggressive drivers finish off the wounded
    if (s < bestScore) { bestScore = s; best = c; }
  }
  return best;
}
