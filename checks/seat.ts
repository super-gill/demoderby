import { AIDriver } from '../src/game/ai/driver';
import { DerbyProfile } from '../src/game/ai/derby';
import { rollPersonality } from '../src/game/ai/personality';
import { buildBody, bodyLook } from '../src/render/carmesh';
import { P3, Tris } from '../src/render/gl';
import { TOO_NEAR, clearance, eyesOf } from '../src/render/seat';
import { bowl } from '../src/sim/arena';
import { Car } from '../src/sim/car';
import { CAR_MODELS, MONSTER_TRUCK } from '../src/sim/data';
import { DEFAULT_LOADOUT, Damage } from '../src/sim/damage';
import { Rng } from '../src/sim/vec';
import { World } from '../src/sim/world';

/**
 * The view from the driver's seat, through whole derbies and with Big Doris let loose on everybody: how near does any metal,
 * their own or somebody else's, come to the driver's eyes? Nearer than TOO_NEAR and the camera sees through it.
 * node checks/go.mjs seat [model] [rounds] [first]
 */
const model = CAR_MODELS.find((m) => m.id === (process.argv[2] ?? 'longhorn'))!, rounds = +(process.argv[3] ?? 6), first = +(process.argv[4] ?? 1);
const built = new Map<Car, { look: number; t: Tris; eyes: P3 | null | undefined }>();
function bodyOf(c: Car) {
  const look = bodyLook(c), was = built.get(c);
  if (was?.look === look) return was;
  const t = was?.t ?? new Tris(), now = { look, t, eyes: undefined as P3 | null | undefined };
  t.reset(); buildBody(t, c); built.set(c, now);
  return now;
}
let shut = 0;
const own = { seen: 0, bad: 0, least: 9, at: '' }, other = { seen: 0, bad: 0, least: 9, at: '' };
let low = 9, flat = 1;
for (let seed = first; seed < first + rounds; seed++) {
  const arena = bowl(0), w = new World(arena, 'lcs', seed), rng = new Rng(seed * 31), ai: AIDriver[] = [];
  for (let i = 0; i < 8; i++) {
    const s = arena.spawns[i], c = new Car(i === 7 && seed % 2 ? MONSTER_TRUCK : model, 'D' + i, '#fff', i, s.p, s.angle);
    if (i < 7) { c.damage = Damage.forModel({ ...DEFAULT_LOADOUT, cage: (['none', 'half', 'full'] as const)[i % 3] }, c.model); c.applyHandling(); }
    w.cars.push(c); ai.push(new AIDriver(c.id, seed + i * 77, rollPersonality(rng, {}), DerbyProfile));
  }
  w.stand();
  for (let n = 0; !w.finished && w.time < 200; n++) {
    w.step(1 / 60, new Map(ai.map((a) => [a.carId, a.update(w, 1 / 60)]))); w.events = [];
    if (n % 20) continue;
    for (const c of w.cars) {
      if (c.model !== model) continue;
      const m = bodyOf(c), e = (m.eyes = m.eyes === undefined ? eyesOf(c, m.t) : m.eyes);
      if (!e) { shut++; continue; }
      const H = c.handling.cgHeight, { body } = c.rig, o = body.out(e[0], e[1], e[2] - H).map((q, i) => q + body.p[i]);
      const note = (t: typeof own, d: number, who: string) => { t.seen++; if (d < TOO_NEAR) t.bad++; if (d < t.least) { t.least = d; t.at = `round ${seed}, ${w.time.toFixed(1)} s, ${c.name} (${c.damage.loadout.cage} cage)${who}`; } };
      note(own, clearance(m.t, e), '');
      low = Math.min(low, o[2]); flat = Math.min(flat, c.damage.squash?.cabinAt(e[0], e[1]) ?? 1);
      for (const q of w.cars) if (q !== c && Math.hypot(q.pos.x - c.pos.x, q.pos.y - c.pos.y) < 6) {
        const l = q.rig.body.into(o.map((v, i) => v - q.rig.body.p[i]) as [number, number, number]);
        note(other, clearance(bodyOf(q).t, [l[0], l[1], l[2] + q.handling.cgHeight]), ` against ${q.model.name}`);
      }
    }
  }
}
for (const [name, t] of [['its own', own], ['others', other]] as const) console.log(`${name}: ${t.bad} of ${t.seen} looks nearer than ${TOO_NEAR} m, nearest ${t.least.toFixed(3)} (${t.at})`);
console.log(`${shut} looks with no room left in the cab, lowest ${low.toFixed(2)} m off the ground, flattest cab ${(flat * 100).toFixed(0)}% of its height`);
