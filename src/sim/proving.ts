import { Arena, BANK, Post, boundsOf, distToLine, loop, postTop, roundedRect, softSand } from './arena';
import { Corner, Lake, layCourse, row, table } from './course';
import { kicker, swell } from './desert';
import { inPool } from './pool';
import { Rng } from './vec';

const HALF_X = 215, HALF_Y = 152, ROUND = 60, WIDTH = 22;
/** no water this near anything solid, m */
const DRY = 0.2;

const COURSE: Corner[] = [
  // a straight long enough to be skimming by the time the water starts, and a jump to spend it on
  [-180, -114, 42, 0.5, { name: 'THE MILL POND', dips: [{ of: 'water', from: -62, to: -6, deep: 0.95 }], bumps: (x) => table(x, 76, 1, 20, 10, 30, 3.2, 1.6) }],
  [180, -114, 38, 1],
  // the big one: everything the bend will let you carry, and out over the top
  [180, -38, 38, 1, { name: 'THE LONG DROP', bumps: (x) => table(x, 58, -1, 26, 12, 38, 4.8, 1.6) + swell(x, -28, 26) }],
  [-90, -38, 38, 0.7],
  // the thickest of it, straight out of a bend
  [-90, 38, 38, 0.6, { name: 'THE GLUE POT', dips: [{ of: 'mud', from: -38, to: 14, deep: 0.85 }], bumps: (x) => row(x, 42, 15, 5, () => 0.8) }],
  [180, 38, 38, 0.9],
  // off the lip and down into the water
  [180, 114, 38, 0.9, { name: 'THE PLUNGE', dips: [{ of: 'water', from: 18, to: 68, deep: 1, ramp: 7 }, { of: 'mud', from: -134, to: -74, deep: 0.65 }], bumps: (x) => kicker(x, 80, -1, 18, 10, 2.7, 1.6) + table(x, -14, -1, 18, 8, 26, 2.6, 1.6) }],
  [-180, 114, 42, 0.5, { name: 'THE FORD', dips: [{ of: 'water', from: -6, to: 18, deep: 0.6, ramp: 6 }], bumps: (y) => 1.2 * swell(y, 44, 26) + 1.2 * swell(y, -34, 26) }],
];

/** off the course, past the Ford: deep enough to float anything on big tyres, with banks it can climb out of */
const LAKE: Lake = { of: 'water', x: -132, y: 4, rx: 21, ry: 40, deep: 1.9, bank: 11 };

/** A proving ground for things on tracks: about 1.5 km of wet earth, with two bogs, three stretches of water and three big jumps */
export function provingGround(soft = 0): Arena {
  const { line, terrain, depth, sections, flags, pools } = layCourse({ corners: COURSE, start: -126, half: [HALF_X, HALF_Y], round: ROUND, width: WIDTH, lakes: [LAKE] }), outer = roundedRect(HALF_X * 2, HALF_Y * 2, ROUND, 8);
  const posts: Post[] = [], rng = new Rng(11);
  for (let k = 0; k < 900 && posts.length < 16; k++) {
    const p = { x: (rng.next() * 2 - 1) * (HALF_X - 14), y: (rng.next() * 2 - 1) * (HALF_Y - 14) }, r = 1.2 + rng.next() * 1.8;
    if (depth(p.x, p.y) > 18 && Math.hypot((p.x - LAKE.x) / (LAKE.rx + 9), (p.y - LAKE.y) / (LAKE.ry + 9)) > 1 && distToLine(line, p).d > WIDTH / 2 + 9 + r && posts.every((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) > o.r + r + 14)) posts.push({ p, r, kind: 'rock' });
  }
  // the bottom of a pond is stones: nothing to rut, and nobody could see it if it did
  const clear = (x: number, y: number) => (pools.some((q) => q.of === 'water' && inPool(q, x, y)) ? 0 : posts.reduce((d, q) => Math.min(d, Math.hypot(q.p.x - x, q.p.y - y) - q.r - DRY), depth(x, y) - DRY));
  return {
    id: 'proving', name: 'The Proving Ground', walls: loop(outer, true, 1.1, ['#6b6558', '#5f5a4e']), tops: [{ poly: outer, height: 1.1, bank: BANK }, ...posts.map(postTop)], posts, parked: [],
    terrain: softSand(terrain, line, WIDTH, soft, clear), pools, desert: true, moor: true, course: true, sections, centerline: line, trackWidth: WIDTH, flags,
    spawns: [{ p: { x: -134, y: COURSE[0][1] }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.8, floorColor: '#7b7a52',
    inside: (p, m) => depth(p.x, p.y) > m,
  };
}
