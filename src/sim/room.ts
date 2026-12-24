import type { Arena } from './arena';
import type { Vec } from './vec';

/** Where a vehicle stands in a garage, and what is there to work on it with. `up` is how high a lift holds it, m */
export interface Bay { p: Vec; angle: number; kind: 'lift' | 'pit' | 'floor'; up?: number }
/** Something to walk up to: where to stand for it, and which way to face, rad */
export type SpotId = 'board' | 'computer' | 'bench' | 'papers' | 'door';
export interface Spot { id: SpotId; label: string; stand: Vec; yaw: number; /** where its name floats */ at: [number, number, number] }

/** A garage as a plan. A bigger one is another of these: what is drawn, what can be walked into and how many vehicles fit all come from it */
export interface RoomPlan {
  id: string; name: string;
  /** m across, deep and high. Vehicles stand along y = 0, the way in is opposite */
  w: number; d: number; h: number;
  bays: Bay[];
  /** where a prize goes when the bays are full */
  spare: Bay;
  spots: Spot[];
  /** where somebody comes in */
  start: Vec; yaw: number;
}

const HALF = Math.PI / 2;
const bay = (x: number, kind: Bay['kind'], up?: number): Bay => ({ p: { x, y: 3.7 }, angle: HALF, kind, up });

/** The one to begin with: three bays, a lift, an inspection pit and not much else */
export const LOCKUP: RoomPlan = {
  id: 'lockup', name: 'THE LOCK-UP', w: 15, d: 12, h: 4.3,
  bays: [bay(3, 'lift', 0.5), bay(7.5, 'pit'), bay(12, 'floor')],
  spare: { p: { x: 9.6, y: 8.6 }, angle: 0, kind: 'floor' },
  spots: [
    { id: 'board', label: 'EVENT BOARD', stand: { x: 2.7, y: 9 }, yaw: Math.PI, at: [0.1, 9, 2.75] },
    { id: 'computer', label: 'COMPUTER', stand: { x: 12.6, y: 8.9 }, yaw: 0, at: [14.4, 8.9, 1.95] },
    { id: 'bench', label: 'WORKBENCH', stand: { x: 13.75, y: 6.6 }, yaw: -0.75, at: [14.5, 4.4, 2.7] },
    { id: 'papers', label: 'PAPERWORK', stand: { x: 12.6, y: 10.8 }, yaw: 0.45, at: [14.4, 11.5, 1.75] },
    { id: 'door', label: 'WAY OUT', stand: { x: 5, y: 10.8 }, yaw: HALF, at: [5, 11.9, 2.4] },
  ],
  start: { x: 7.5, y: 11 }, yaw: -HALF,
};

/** The same place with the end wall knocked through, `more` bays further along */
function longer(from: RoomPlan, more: number, id: string, name: string): RoomPlan {
  const by = more * 4.5, last = from.bays[from.bays.length - 1].p.x, along = <T extends { x: number }>(v: T): T => ({ ...v, x: v.x + by });
  return {
    ...from, id, name, w: from.w + by, bays: [...from.bays, ...Array.from({ length: more }, (_, i) => bay(last + (i + 1) * 4.5, i === 1 ? 'lift' : 'floor', i === 1 ? 0.5 : undefined))],
    // whatever is against the far wall goes with it
    spots: from.spots.map((s) => (s.stand.x < from.w / 2 ? s : { ...s, stand: along(s.stand), at: [s.at[0] + by, s.at[1], s.at[2]] })),
  };
}
/** Six bays and two lifts */
export const UNIT = longer(LOCKUP, 3, 'unit', 'THE UNIT');

/** the pit in the floor of a bay: half its width, and how far it runs each way from where the vehicle stands, m */
export const PIT_HOLE = { half: 0.46, back: 2.3, front: 3.1, deep: 1.5 };

/** What is solid in it, apart from the vehicles: boxes on the floor, x0 y0 x1 y1 */
export function solidIn(r: RoomPlan): [number, number, number, number][] {
  const out: [number, number, number, number][] = [
    [r.w - 0.8, 2.2, r.w, 6.1], // the workbench
    [r.w - 0.8, 8, r.w, 9.8], // the computer
    [r.w - 0.75, 11.1, r.w, r.d], // the cabinet
    [0, 10.7, 1.3, r.d], // the drums
  ];
  for (const { p, kind } of r.bays) {
    if (kind === 'lift') for (const s of [-1, 1]) out.push([p.x + s * 1.62 - 0.17, p.y - 0.25, p.x + s * 1.62 + 0.17, p.y + 0.25]);
    if (kind === 'pit') out.push([p.x - PIT_HOLE.half, p.y - PIT_HOLE.back, p.x + PIT_HOLE.half, p.y + PIT_HOLE.front]);
  }
  return out;
}

/** the same as somewhere for vehicles to stand */
export function roomArena(room: RoomPlan, cups = 0): Arena {
  const { w, d } = room, floor = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
  return {
    id: 'garage', name: room.name, walls: [], posts: [], floor, bounds: { minX: 0, minY: 0, maxX: w, maxY: d }, surfaceGrip: 1, floorColor: '#77746e', room, cups,
    spawns: room.bays.map(({ p, angle }) => ({ p, angle })), inside: (p, m) => p.x > m && p.y > m && p.x < w - m && p.y < d - m,
  };
}
