import { Arena, Spawn, loop } from './arena';
import { boundsOf, pointInPoly, roundedRect, softFloor } from './ground';
import type { Vec } from './vec';

/** The pitches, side by side along the bottom hedge and open at the top: how wide, where the first is, and how deep they go */
export const PITCH = 8, PITCHES = 8, PITCH_AT = { top: 9, bottom: 25 };
/** the middle of the nth one */
export const pitchAt = (n: number): Vec => ({ x: (n - (PITCHES - 1) / 2) * PITCH, y: 19 });
/** the one that is always free */
export const FREE = 4;

/** A field with hedges round it, a row of pitches along one side and a swimming pool with nothing in it */
export function campsite(soft = 0): Arena {
  const outer = roundedRect(92, 54, 8, 5), box = (x: number, y: number, w: number, h: number) => [{ x: x - w, y: y - h }, { x: x + w, y: y - h }, { x: x + w, y: y + h }, { x: x - w, y: y + h }];
  const hedges = Array.from({ length: PITCHES + 1 }, (_, i) => box((i - PITCHES / 2) * PITCH, (PITCH_AT.top + 1 + PITCH_AT.bottom) / 2, 0.45, (PITCH_AT.bottom - PITCH_AT.top - 1) / 2)), block = box(0, -19, 6, 2.6);
  const free = pitchAt(FREE), side = PITCH / 2 - 1.1;
  const up: Spawn[] = [{ p: { x: -20, y: -4 }, angle: 0 }, { p: { x: 20, y: -4 }, angle: Math.PI }, { p: { x: -30, y: -18 }, angle: 0.5 }, { p: { x: 30, y: -18 }, angle: Math.PI - 0.5 }, { p: { x: 36, y: 3 }, angle: Math.PI }, { p: { x: -36, y: 3 }, angle: 0 }, { p: { x: -13, y: -19 }, angle: 1.4 }, { p: { x: 13, y: -19 }, angle: 1.7 }];
  return {
    id: 'campsite', name: 'The Campsite',
    walls: [...loop(outer, true, 1.5, ['#47632f', '#3f5a2b']), ...hedges.flatMap((h) => loop(h, false, 1.1, ['#4b6832'])), ...loop(block, false, 2.4, ['#d6cfbb', '#c9c1aa'])],
    posts: [], spawns: up, floor: outer, bounds: boundsOf(outer), surfaceGrip: 0.84, floorColor: '#66793f',
    terrain: softFloor(outer, [], soft, [...hedges, block]), pads: [],
    lines: [{ a: { x: free.x - side, y: PITCH_AT.top + 0.9 }, b: { x: free.x + side, y: PITCH_AT.top + 0.9 } }],
    inside: (p, m) => pointInPoly(p, outer) && Math.abs(p.x) < 46 - m && Math.abs(p.y) < 27 - m && !hedges.some((h) => Math.abs(p.x - h[0].x - 0.45) < 0.45 + m && p.y > PITCH_AT.top + 1 - m) && !(Math.abs(p.x) < 6 + m && Math.abs(p.y + 19) < 2.6 + m),
  };
}
