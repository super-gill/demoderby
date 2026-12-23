import { Car } from '../src/sim/car';
import { CAR_MODELS, CarModel, DRIVEN_COACH, MONSTER_TRUCK, RACING_TANKS, TANKS, TROPHY_TRUCK } from '../src/sim/data';
import { DEFAULT_LOADOUT, Loadout } from '../src/sim/damage';
import { World } from '../src/sim/world';
import { openGround } from './drives';

/**
 * Every weight and build of vehicle dropped on every other: what does it do to the one underneath, and to itself?
 * node checks/go.mjs weight [the one on top] [the one underneath]
 */
const [top = 'all', low = 'all'] = process.argv.slice(2);
const by = (id: string) => CAR_MODELS.find((m) => m.id === id)!;
const cage = (c: Loadout['cage']): Loadout => ({ ...DEFAULT_LOADOUT, cage: c });
const ALL: { id: string; m: CarModel; l?: Loadout }[] = [
  { id: 'pip', m: by('pip') }, { id: 'longhorn', m: by('longhorn') }, { id: 'bison', m: by('bison') },
  { id: 'half', m: by('longhorn'), l: cage('half') }, { id: 'full', m: by('longhorn'), l: cage('full') },
  ...[...TANKS, ...RACING_TANKS].map((m) => ({ id: m.id, m })),
  { id: 'dustdevil', m: TROPHY_TRUCK }, { id: 'doris', m: MONSTER_TRUCK }, { id: 'duchess', m: DRIVEN_COACH },
];
const HEIGHTS = [0.5, 1.5, 3], YAWS = [0, 0.8, 1.57, 2.6], OFF = [[0, 0], [0.7, 0.4]];
const pc = (x: number) => (x * 100).toFixed(0).padStart(3);
console.log('cab and body = flattened %, hurt = share of its chassis lost, wr = wrecked, for the one underneath; then the one on top. Averages over yaw and offset');
for (const t of ALL) for (const u of ALL) {
  if ((top !== 'all' && !top.split(',').includes(t.id)) || (low !== 'all' && !low.split(',').includes(u.id))) continue;
  const cells: string[] = [];
  for (const stays of [false, true]) for (const h of HEIGHTS) {
    let cab = 0, body = 0, hurt = 0, wr = 0, tcab = 0, thurt = 0, twr = 0, n = 0;
    for (const yaw of YAWS) for (const [x, y] of OFF) {
      const w = new World(openGround(), 'sandbox', 5), a = new Car(t.m, 'Top', '#fff', 1, { x, y }, yaw, t.l), b = new Car(u.m, 'Low', '#fff', 2, { x: 0, y: 0 }, 0, u.l);
      w.cars.push(b, a); a.isPlayer = b.isPlayer = true; w.stand();
      a.rig.place(u.m.rideHeight + u.m.bodyHeight + u.m.cabinHeight + h);
      for (let i = 0; i < 300; i++) w.step(1 / 60, new Map([[a.id, { throttle: !stays && i > 45 ? 1 : 0, brake: 0, steer: 0, handbrake: stays }], [b.id, { throttle: 0, brake: 0, steer: 0, handbrake: true }]]));
      const flat = (c: Car, g: 'cabin' | 'body', k: number) => {
        const q = c.damage.squash, m = c.model;
        if (!q) return 0;
        let s = 0, j = 0; for (let f = 0.1; f < 1; f += 0.2) for (const y of [-0.4, 0, 0.4]) { s += 1 - (g === 'cabin' ? q.cabinAt(m.cabinRear + (m.cabinFront - m.cabinRear) * f, y) : q.bodyAt((f * 2 - 1) * c.halfL, y)); j++; }
        return s / j / k;
      };
      n++; cab += flat(b, 'cabin', 1); body += flat(b, 'body', 1); hurt += 1 - Math.max(0, b.damage.chassis); wr += +b.wrecked;
      tcab += flat(a, 'cabin', 1); thurt += 1 - Math.max(0, a.damage.chassis); twr += +a.wrecked;
    }
    cells.push(`${pc(cab / n)}${pc(body / n)}${pc(hurt / n)} ${wr}|${pc(tcab / n)}${pc(thurt / n)} ${twr}`);
  }
  console.log(`${t.id.padEnd(9)} on ${u.id.padEnd(9)} off: ${cells.slice(0, 3).join('  ')}   stays: ${cells.slice(3).join('  ')}`);
}
