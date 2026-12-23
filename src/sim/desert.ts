import { Arena, BANK, boundsOf, loop, offsetLine, resample, roundedRect, softSand } from './arena';
import { Terrain } from './terrain';
import { Vec, clamp, lerp } from './vec';

/** Desert loop: two long straights at `y` either side of the middle, joined by turns of the same radius. */
export const LOOP = { x: 125, y: 32, width: 16 };
const HALF_X = 195, HALF_Y = 62, CORNER = 44;

export const ease = (u: number) => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t); };
/** a smooth hump or hollow `long` metres from foot to foot */
export const swell = (x: number, mid: number, long: number) => { const u = (x - mid) / long; return Math.abs(u) < 0.5 ? 0.5 + 0.5 * Math.cos(u * Math.PI * 2) : 0; };
/** a take-off: a curved run-up ending in a lip at `lip`, then a drop. `way` is the direction it is meant to be driven */
export const kicker = (x: number, lip: number, way: number, run: number, drop: number, high: number, bend = 1.4) => {
  const s = (x - lip) * way;
  return s < -run ? 0 : s <= 0 ? high * Math.pow(1 + s / run, bend) : high * (1 - ease(s / drop));
};

/** out: whoops that get deeper, then a double (clear the gap or land on the face of the far side) */
function outward(x: number) {
  let h = 0;
  for (let i = 0; i < 9; i++) h += (0.5 + 0.045 * i) * swell(x, -84 + i * 7.5, 7.5);
  h += kicker(x, 32, 1, 18, 7, 2.2);
  h += x > 43 && x < 80 ? 1.9 * (x < 53 ? ease((x - 43) / 10) : 1 - ease((x - 53) / 27)) : 0;
  return h;
}
/** back: long rollers, a blind crest with a ledge behind it, two dips and a kicker */
function homeward(x: number) {
  let h = 0;
  for (let i = 0; i < 3; i++) h += 1.3 * swell(x, 88 - i * 26, 26);
  h += kicker(x, -11, -1, 24, 11, 2.4, 1.1);
  h -= 0.75 * swell(x, -36, 13) + 0.75 * swell(x, -49, 13);
  h += kicker(x, -66, -1, 11, 14, 1.3, 1.25);
  return h;
}

export const hills = (x: number, y: number) => 1.1 + 0.8 * Math.sin(x * 0.13 + 1.1 * Math.sin(y * 0.11)) + 0.7 * Math.sin(y * 0.21 + 0.09 * x + 2) * Math.cos(x * 0.07) + 0.35 * Math.sin(x * 0.31 - y * 0.27);

function height(x: number, y: number): number {
  // how far in from the fence, which stands on level ground
  const qx = Math.abs(x) - (HALF_X - CORNER), qy = Math.abs(y) - (HALF_Y - CORNER);
  const inside = CORNER - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0));
  const land = ease((inside - 3) / 11);
  if (!land) return 0;
  // where that is on the loop: `d` metres outside its centre line
  const end = Math.max(0, Math.abs(x) - LOOP.x), d = Math.hypot(end, y) - LOOP.y;
  const on = 1 - ease((Math.abs(d) - LOOP.width / 2 - 0.5) / 5);
  let track = Math.abs(x) <= LOOP.x ? (y < 0 ? outward(x) : homeward(x)) : 0;
  // chop: never quite smooth, and rougher through the flat turn
  track += 0.045 * Math.sin(x * 1.9 + y * 0.6) * Math.sin(y * 1.3 - x * 0.4) * (x < -LOOP.x ? 1.6 : 1);
  // the middle: hills, and one very big jump down the centre of it
  const lane = 1 - ease((Math.abs(y) - 5) / 5), out = d > 0;
  const table = x < -10 ? 3.8 * Math.pow(clamp((x + 34) / 24, 0, 1), 1.25) : x < 2 ? 3.8 : 3.8 * (1 - ease((x - 2) / 30));
  const wild = out ? 0.75 * hills(x, y) : lerp(1.15 * hills(x, y), Math.abs(x) < 90 ? table : 0, Math.abs(x) < 110 ? lane : 0);
  // the east turn is banked: packed dirt that gets steeper towards the top, falling away behind
  const bank = ease((x - 100) / 32), u = clamp(d + 9, 0, 19), rise = u * (0.15 + 0.012 * u) * (1 - ease((d - 10.5) / 16));
  return land * (1.7 + lerp(wild, track, on) * (d > 0 ? 1 - bank * (1 - on) : 1) + bank * rise);
}

/** Test loop for the trophy truck: a bit of everything rough, once round in under a minute. */
export function desertLoop(soft = 0): Arena {
  const outer = roundedRect(HALF_X * 2, HALF_Y * 2, CORNER, 8), { x: X, y: Y, width } = LOOP;
  const pts: Vec[] = [];
  for (let x = -110; x < X; x++) pts.push({ x, y: -Y });
  for (let k = 0; k <= 60; k++) { const t = -Math.PI / 2 + (k / 60) * Math.PI; pts.push({ x: X + Math.cos(t) * Y, y: Math.sin(t) * Y }); }
  for (let x = X; x > -X; x--) pts.push({ x, y: Y });
  for (let k = 0; k <= 60; k++) { const t = Math.PI / 2 + (k / 60) * Math.PI; pts.push({ x: -X + Math.cos(t) * Y, y: Math.sin(t) * Y }); }
  for (let x = -X; x < -110; x++) pts.push({ x, y: -Y });
  const line = resample(pts, 2), cell = 0.8;
  const terrain = new Terrain(-HALF_X, -HALF_Y, Math.ceil((HALF_X * 2) / cell) + 1, Math.ceil((HALF_Y * 2) / cell) + 1, cell, height);
  const depth = (p: Vec) => { const qx = Math.abs(p.x) - (HALF_X - CORNER), qy = Math.abs(p.y) - (HALF_Y - CORNER); return CORNER - (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0)); };
  return {
    id: 'desert', name: 'Desert Loop', walls: loop(outer, true, 1.1, ['#a9774a', '#a17044']), tops: [{ poly: outer, height: 1.1, bank: BANK }], posts: [], parked: [],
    terrain: softSand(terrain, line, width, soft, (x, y) => depth({ x, y }) - 0.2), desert: true, centerline: line, trackWidth: width,
    flags: [width / 2 + 1, -width / 2 - 1].flatMap((d) => offsetLine(line, d).filter((_, i) => i % 9 === 4)),
    spawns: [{ p: { x: -120, y: -Y }, angle: 0 }],
    floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.8, floorColor: '#b98a58',
    inside: (p, m) => depth(p) > m,
  };
}
