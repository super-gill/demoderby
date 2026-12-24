import { Arena, BANK, Post, boundsOf, distToLine, loop, postTop, roundedRect, softSand } from './arena';
import { Corner, layCourse, row, table } from './course';
import { ease, hills, kicker, swell } from './desert';
import { Rng } from './vec';

const HALF_X = 96, HALF_Y = 72, CORNER = 40, WIDTH = 13, START = -34;
/** how high the shelf is that the far side of the track runs along, and where the two drops off it are */
const SHELF = 4.2, LEDGES = [22, -14];

const COURSE: Corner[] = [
  // whoops down the start straight, close together and not quite even
  [-68, -46, 16, 0.5, { bumps: (x) => row(x, -14, 7, 8, (i) => 0.42 + 0.12 * (i % 3)) }],
  [68, -46, 15, 1],
  // back along the floor over a table
  [68, -15, 15, 0.6, { bumps: (x) => table(x, 36, -1, 12, 7, 13, 1.5) }],
  [-12, -15, 14, 0.4],
  // up the haul road on to the shelf
  [-12, 15, 14, 0.4, { base: (x) => SHELF * ease((x + 2) / 44), bumps: (x) => 0.7 * swell(x, 46, 12) }],
  [68, 15, 15, 0.7, { base: () => SHELF }],
  // and down again, off one ledge and then another
  [68, 46, 15, 0.7, { base: (x) => (x > LEDGES[0] ? SHELF : x > LEDGES[1] ? SHELF / 2 : 0), bumps: (x) => kicker(x, LEDGES[0], -1, 9, 7, 0.5, 1.2) + kicker(x, LEDGES[1], -1, 9, 7, 0.5, 1.2) }],
  // a banked turn, then lumps all the way home
  [-68, 46, 20, 1, { bumps: (y) => row(y, 22, 9, 6, (i) => (i % 2 ? 0.7 : 0.5)) }],
];

const STUMP = { x: -41, y: 0 };
/** what nobody dug: one tall stump of it in steps, and spoil tipped in heaps everywhere else */
const stump = (x: number, y: number) => {
  const d = Math.hypot((x - STUMP.x) / 1.15, y - STUMP.y) + 1.2 * Math.sin(Math.atan2(y - STUMP.y, x - STUMP.x) * 5);
  return [18, 13, 8].reduce((h, r) => h + 2.6 * ease((r - d) / 1.6), 0);
};

/** Sand quarry: short, tight and never flat. Three quarters of a minute round, down one side of the pit and back along a shelf cut in the other. */
export function sandQuarry(soft = 0): Arena {
  const { line, terrain, depth, flags } = layCourse({ corners: COURSE, start: START, half: [HALF_X, HALF_Y], round: CORNER, width: WIDTH, open: (x, y) => 0.7 * hills(x, y) + stump(x, y) }), outer = roundedRect(HALF_X * 2, HALF_Y * 2, CORNER, 8);
  const posts: Post[] = [], rng = new Rng(11);
  for (let k = 0; k < 600 && posts.length < 12; k++) {
    const p = { x: (rng.next() * 2 - 1) * (HALF_X - 10), y: (rng.next() * 2 - 1) * (HALF_Y - 10) }, r = 0.9 + rng.next() * 1.1;
    if (depth(p.x, p.y) > 9 && stump(p.x, p.y) < 0.1 && distToLine(line, p).d > WIDTH / 2 + 4 + r && posts.every((o) => Math.hypot(o.p.x - p.x, o.p.y - p.y) > o.r + r + 9)) posts.push({ p, r, kind: 'rock' });
  }
  return {
    id: 'quarry', name: 'Sand Quarry', walls: loop(outer, true, 1.1, ['#8d8778', '#7f796c']), tops: [{ poly: outer, height: 1.1, bank: BANK }, ...posts.map(postTop)], posts, parked: [],
    terrain: softSand(terrain, line, WIDTH, soft, (x, y) => posts.reduce((d, q) => Math.min(d, Math.hypot(q.p.x - x, q.p.y - y) - q.r - 0.2), depth(x, y) - 0.2)), desert: true, dug: STUMP, centerline: line, trackWidth: WIDTH, flags,
    spawns: [{ p: { x: START - 6, y: COURSE[0][1] }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.82, floorColor: '#cda766',
    inside: (p, m) => depth(p.x, p.y) > m,
  };
}
