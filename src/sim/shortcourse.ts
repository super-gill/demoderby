import { Arena, BANK, boundsOf, loop, roundedRect, softSand } from './arena';
import { Corner, layCourse, row, table } from './course';
import { swell } from './desert';

const HALF_X = 78, HALF_Y = 50, CORNER = 18, WIDTH = 12, START = -34;

const COURSE: Corner[] = [
  // the straight in front of the big stand, with a table in the middle of it
  [-58, -31, 13, 0.5, { bumps: (x) => table(x, 10, 1, 10, 6, 11, 1.7) }],
  // the far end: a steeper one
  [58, -31, 14, 0.8, { bumps: (y) => table(y, -5, 1, 9, 3, 9, 1.6) }],
  // whoops
  [58, 31, 14, 0.8, { bumps: (x) => row(x, 26, 6.5, 4, (i) => 0.5 + 0.05 * i) }],
  // in and out of the middle, with a hump each way
  [10, 31, 13, 0.5, { bumps: (y) => 0.8 * swell(y, 14, 12) }],
  [10, -2, 12, 0.6],
  [-28, -2, 12, 0.6, { bumps: (y) => 0.8 * swell(y, 14, 12) }],
  [-28, 31, 12, 0.5],
  // and one more on the way back
  [-58, 31, 13, 0.7, { bumps: (y) => table(y, 5, -1, 9, 5, 11, 1.5) }],
];

/** Stadium short course: a dirt track built inside the Dirt Dome for a weekend. No straight long enough to rest on, and a jump on most of them. */
export function shortCourse(soft = 0): Arena {
  const { line, terrain, depth, flags } = layCourse({ corners: COURSE, start: START, half: [HALF_X, HALF_Y], round: CORNER, width: WIDTH, open: () => 0.25 }), outer = roundedRect(HALF_X * 2, HALF_Y * 2, CORNER, 6);
  return {
    id: 'shortcourse', name: 'Stadium Short Course', walls: loop(outer, true, 1.1, ['#cfc8b8', '#b8342a']), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], parked: [], tiers: 7,
    terrain: softSand(terrain, line, WIDTH, soft, (x, y) => depth(x, y) - 0.2), centerline: line, trackWidth: WIDTH, flags,
    spawns: [{ p: { x: START - 6, y: COURSE[0][1] }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.88, floorColor: '#86613f',
    inside: (p, m) => depth(p.x, p.y) > m,
  };
}
