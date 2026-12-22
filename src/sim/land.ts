import { Arena, Jump, WALL_STEP, WallTop, BANK, humpAt, overTop, postTop } from './arena';
import { V3, UP, unit3 } from './body';
import { Vec } from './vec';

/** What is under a point: how high, and which way is straight out of it. */
export interface Floor { h: number; n: V3 }

/** The part of a place one vehicle can reach this step, picked out first so that each wheel only has to ask about that. */
export interface Patch { tops: WallTop[]; humps: Jump[]; /** level ground at height 0 and nothing else */ bare: boolean }

/**
 * Everything about a place that vehicles can touch, the same for every vehicle and every kind of event: the ground,
 * its ramps, and walls and posts that are solid with real tops. Built once from the arena.
 */
export class Land {
  readonly tops: WallTop[];
  /** closed wall loops have a top: a bank behind an outer wall, solid all over inside an island. Any other wall has none and is endlessly tall */
  private loops: WallTop[] = [];
  /** walls with no known top */
  readonly sheer: Arena['walls'] = [];
  private boxes: [number, number, number, number][];
  private topBoxes: [number, number, number, number][];
  private sheerBoxes: [number, number, number, number][];

  constructor(readonly arena: Arena) {
    const left = new Set(arena.walls);
    for (const w of arena.walls) {
      if (!left.has(w)) continue;
      const run = [w]; left.delete(w);
      for (let on = true; on;) { on = false; for (const q of left) if (q.a === run[run.length - 1].b) { run.push(q); left.delete(q); on = true; break; } }
      if (run[run.length - 1].b !== w.a) this.sheer.push(...run);
      else this.loops.push({ poly: run.map((q) => q.a), height: Math.min(...run.map((q) => q.height)), bank: w.outer ? BANK : undefined });
    }
    this.tops = [...this.loops, ...arena.posts.map(postTop)];
    const boxOf = (pts: Vec[], pad: number): [number, number, number, number] => [Math.min(...pts.map((p) => p.x)) - pad, Math.min(...pts.map((p) => p.y)) - pad, Math.max(...pts.map((p) => p.x)) + pad, Math.max(...pts.map((p) => p.y)) + pad];
    this.topBoxes = this.tops.map((t) => boxOf(t.poly, 0));
    this.sheerBoxes = this.sheer.map((w) => boxOf([w.a, w.b], 2.5));
    this.boxes = (arena.jumps ?? []).map((j) => {
      const s = j.side ? j.height / j.side : 0, far = Math.max(j.up, (j.flat ?? 0) + j.down) + j.width / 2 + s;
      return [j.p.x - far, j.p.y - far, j.p.x + far, j.p.y + far];
    });
  }

  patch(x: number, y: number, r: number): Patch {
    const tops = this.nearTops(x, y, r), humps = (this.arena.jumps ?? []).filter((_, i) => { const b = this.boxes[i]; return x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r; });
    return { tops, humps, bare: !this.arena.terrain && !tops.length && !humps.length };
  }

  /** walls without a top that are within reach */
  nearSheer(x: number, y: number, r: number) {
    return this.sheer.filter((_, i) => { const b = this.sheerBoxes[i]; return x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r; });
  }

  /** walls and posts within reach of here */
  private nearTops(x: number, y: number, r: number): WallTop[] {
    return this.tops.filter((t, i) => {
      const b = this.topBoxes[i];
      if (!t.bank) return x > b[0] - r && y > b[1] - r && x < b[2] + r && y < b[3] + r;
      // a fence: near it is anywhere not well inside
      const o = overTop(t, { x, y });
      if (o) return true;
      for (let k = 0; k < t.poly.length; k++) {
        const p = t.poly[k], q = t.poly[(k + 1) % t.poly.length], ex = q.x - p.x, ey = q.y - p.y, u = Math.max(0, Math.min(1, ((x - p.x) * ex + (y - p.y) * ey) / (ex * ex + ey * ey || 1)));
        if (Math.hypot(p.x + ex * u - x, p.y + ey * u - y) < r) return true;
      }
      return false;
    });
  }

  /** height of the ground, or of a wall's top, under a point at height `z` */
  height(x: number, y: number, z: number, near: Patch) {
    const p = { x, y };
    let h = this.arena.terrain ? this.arena.terrain.at(x, y) : 0;
    for (const j of near.humps) { const g = humpAt(j, p); if (g > h && (j.side || z >= g - 0.7)) h = g; }
    for (const t of near.tops) {
      if (t.sheer || t.height <= h) continue;
      const o = overTop(t, p);
      // further in than it is down: it is lying on top, not up against the side
      if (o && (z > t.height - WALL_STEP || o.d > t.height - z)) h = t.height;
    }
    return h;
  }

  /** straight out of the ground there */
  slope(x: number, y: number, z: number, near: Patch): V3 {
    if (near.bare) return UP;
    const e = 0.12;
    const gx = (this.height(x + e, y, z, near) - this.height(x - e, y, z, near)) / (2 * e), gy = (this.height(x, y + e, z, near) - this.height(x, y - e, z, near)) / (2 * e);
    // the edge of something sheer is not a slope
    return (!gx && !gy) || Math.hypot(gx, gy) > 1.8 ? UP : unit3([-gx, -gy, 1]);
  }
}

const made = new WeakMap<Arena, Land>();
export const landOf = (a: Arena) => { let l = made.get(a); if (!l) made.set(a, l = new Land(a)); return l; };
