import { Arena, BANK, Post, boundsOf, distToLine, loop, postTop, roundedRect, softSand } from './arena';
import { Corner, layCourse, row, table } from './course';
import { ease, kicker, swell } from './desert';
import { Rng } from './vec';

const HALF_X = 230, HALF_Y = 150, CORNER = 60, WIDTH = 16, START = -128;

const MESA = 6.5;
const COURSE: Corner[] = [
  // whoops that start gently and get deeper, down the longest straight
  [-200, -122, 35, 0.35, { name: 'WASHBOARD', bumps: (x) => row(x, -62, 7.5, 14, (i) => 0.4 + 0.035 * i) + 1.3 * swell(x, 82, 30) }],
  // two tables: roll the first or clear it, and the second wants everything the straight can give
  [200, -122, 27, 1],
  [200, -68, 27, 1, { name: 'THE TABLES', bumps: (x) => table(x, 128, -1, 13, 9, 15, 1.7) + table(x, 52, -1, 20, 20, 26, 2.9) + row(x, -26, 20, 2, () => 0.9) }],
  [-100, -68, 27, 0],
  // even humps, a beat to find: one at a time, or two at a time with more nerve
  [-100, -14, 27, 0, { name: 'THE RATTLE', bumps: (x) => row(x, -42, 17, 7, (i) => (i % 2 ? 0.75 : 0.95)) + kicker(x, 122, 1, 18, 26, 1.8) }],
  // up on to the mesa
  [200, -14, 33, 0.7, { base: (y) => MESA * ease((y - 12) / 72) }],
  [200, 118, 33, 0.7, { name: 'THE MESA', base: (x) => (x > 34 ? MESA : MESA * (1 - ease((34 - x) / 46))), bumps: (x) => 0.7 * swell(x, 120, 24) + 0.7 * swell(x, 92, 24) + kicker(x, 34, -1, 16, 9, 1.1, 1.2) + row(x, -112, 27, 3, () => 1.25) }],
  [-200, 118, 23, 0.5],
  // a dry river bed, winding between its banks
  [-200, 72, 23, 0.5, { name: 'DRY WASH', sunk: 1 }],
  [-150, 72, 40, 0, { sunk: 1 }], [-105, 85, 45, 0, { sunk: 1 }], [-50, 60, 45, 0, { sunk: 1 }], [5, 85, 45, 0, { sunk: 1 }], [55, 65, 45, 0, { sunk: 1 }], [85, 72, 40, 0],
  [118, 72, 22, 1],
  // the big one, then long swells to settle on
  [118, 28, 22, 1, { name: 'THE LONG JUMP', bumps: (x) => table(x, 16, -1, 24, 20, 34, 3.6, 1.35) + row(x, -84, 24, 3, () => 1) }],
  [-200, 28, 30, 0.4, { bumps: (y) => -0.8 * swell(y, -28, 18) - 0.8 * swell(y, -50, 18) }],
];

/** The full course: about 2.3 km, each stretch with its own beat to learn. */
export function rattlesnakeRun(soft = 0): Arena {
  const { line, terrain, depth, sections, flags } = layCourse({ corners: COURSE, start: START, half: [HALF_X, HALF_Y], round: CORNER, width: WIDTH }), outer = roundedRect(HALF_X * 2, HALF_Y * 2, CORNER, 8);

  // two great buttes to steer by, and smaller rocks well clear of the course
  const posts: Post[] = [{ p: { x: 163, y: 50 }, r: 12, kind: 'rock' }, { p: { x: -160, y: -44 }, r: 10, kind: 'rock' }], rng = new Rng(5);
  for (let k = 0; k < 900 && posts.length < 26; k++) {
    const p = { x: (rng.next() * 2 - 1) * (HALF_X - 14), y: (rng.next() * 2 - 1) * (HALF_Y - 14) }, r = 1.4 + rng.next() * 2;
    if (depth(p.x, p.y) > 22 && distToLine(line, p).d > WIDTH / 2 + 9 + r && posts.every((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) > o.r + r + 16)) posts.push({ p, r, kind: 'rock' });
  }
  return {
    id: 'rattlesnake', name: 'Rattlesnake Run', walls: loop(outer, true, 1.1, ['#a9774a', '#a17044']), tops: [{ poly: outer, height: 1.1, bank: BANK }, ...posts.map(postTop)], posts, parked: [],
    terrain: softSand(terrain, line, WIDTH, soft, (x, y) => posts.reduce((d, q) => Math.min(d, Math.hypot(q.p.x - x, q.p.y - y) - q.r - 0.2), depth(x, y) - 0.2)), desert: true, course: true, sections, centerline: line, trackWidth: WIDTH,
    flags,
    spawns: [{ p: { x: START - 6, y: COURSE[0][1] }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.8, floorColor: '#bd8452',
    inside: (p, m) => depth(p.x, p.y) > m,
  };
}
