import { Arena, BANK, Jump, Post, boundsOf, distToLine, ellipse, loop, postTop, roundedRect, softOver, softSand } from './arena';
import { Corner, layCourse, row, table } from './course';
import { ease, hills, kicker, swell } from './desert';
import { Terrain } from './terrain';
import { Rng, clamp } from './vec';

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

/** the derby bowl: how big, and the edge that the ground round the outside climbs to before it drops to the floor in the middle */
const PIT = { rx: 40, ry: 30, ex: 23, ey: 15.5, high: 1.15 };
/** how long the drop is at each point round it: a face you fall off, but for a broad way up at each end */
const face = (a: number) => 2.3 + 6 * ease((Math.cos(2 * a) - 0.7) / 0.25);

/** The Quarry Pit: a ledge all round the middle to be shoved off, and ramps for one side of the car only. Made to turn things over, and nowhere in it that a car cannot get out of. */
export function quarryPit(soft = 0): Arena {
  const { rx, ry, ex, ey, high } = PIT, outer = ellipse(0, 0, rx, ry, 60), cell = 0.5;
  const base = new Terrain(-rx, -ry, Math.ceil((rx * 2) / cell) + 1, Math.ceil((ry * 2) / cell) + 1, cell, (x, y) => {
    const a = Math.atan2(y / ey, x / ex), in1 = Math.hypot(x / ex, y / ey), out = (in1 - 1) * Math.hypot(Math.cos(a) * ex, Math.sin(a) * ey), wall = 1 - Math.hypot(x / rx, y / ry);
    return out < 0 ? high * ease(1 + out / face(a)) : high * ease(wall / 0.36);
  });
  const ramp = (x: number, y: number, a: number): Jump => ({ name: 'ROLL RAMP', p: { x, y }, dir: { x: Math.cos(a), y: Math.sin(a) }, width: 2, up: 6, down: 3, height: 1.4 });
  const jumps = [ramp(2, -5.5, 0), ramp(-2, 5.5, Math.PI)];
  return {
    id: 'quarrypit', name: 'The Quarry Pit', walls: loop(outer, true, 1.1, ['#8d8778', '#7f796c']), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], jumps,
    terrain: softOver(base, jumps, soft, (x, y) => (1 - Math.hypot(x / rx, y / ry)) * ry - 0.2),
    spawns: Array.from({ length: 8 }, (_, i) => { /* (the first with room behind for a caravan) */ const t = (i / 8) * Math.PI * 2 + 0.39, off = i ? 0 : 4.5, p = { x: Math.cos(t) * (rx - 7 - off), y: Math.sin(t) * (ry - 6 - off) }; return { p, angle: Math.atan2(-p.y, -p.x) + 0.35 }; }),
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.82, floorColor: '#b3925f',
    inside: (p, m) => (p.x / (rx - m)) ** 2 + (p.y / (ry - m)) ** 2 < 1,
  };
}
