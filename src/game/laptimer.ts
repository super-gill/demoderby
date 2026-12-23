import { distToLine } from '../sim/arena';
import type { Car } from '../sim/car';
import type { World } from '../sim/world';

interface Bests { lap: number; sections: (number | null)[] }
interface Store { get(k: string): string | null; set(k: string, v: string): void }

const HOME: Record<string, string> = { rattlesnake: 'dustdevil', proving: 'gladys' };

/** seconds spent off the course before it says anything about it */
const LOST_AFTER = 1.2;

/** Times each named stretch of a course as well as the lap, against the best ever driven there. */
export class LapTimer {
  readonly names: string[];
  /** which stretch it is on, and the time each has taken this lap */
  now = 0;
  times: (number | null)[];
  /** what each stretch was up on the best before it, once driven this lap; null with nothing to beat */
  gains: (number | null)[];
  bests: Bests;
  /** the clock waits for the start line the first time */
  running = false;
  /** seconds spent away from the course, where nothing counts */
  lost = 0;
  private began = 0;
  private prev = -1;
  private key: string;

  constructor(private w: World, private c: Car, private store: Store) {
    const s = w.arena.sections!;
    this.names = s.map((q) => q.name);
    this.times = s.map(() => null);
    this.gains = s.map(() => null);
    // the times set in what each course was built for came first, and are still where they were
    this.key = `demoderby.best.${w.arena.id}${HOME[w.arena.id] === c.model.id ? '' : '.' + c.model.id}.v1`;
    let old: Partial<Bests> = {};
    try { old = JSON.parse(store.get(this.key) || '{}') ?? {}; } catch { /* not ours to read, start again */ }
    this.bests = { lap: old.lap || 0, sections: s.map((_, i) => old.sections?.[i] || null) };
    c.bestLap = this.bests.lap;
  }

  /** time so far on the stretch it is on */
  get current() { return this.running ? this.w.time - this.began : 0; }

  /** once per step, after the world has moved. Returns a stretch that has just been finished */
  step(dt: number): { name: string; time: number; gain: number | null } | null {
    const { w, c } = this, { sections, centerline, trackWidth } = w.arena, n = centerline!.length, i = c.trackIdx, was = this.prev;
    this.prev = i;
    this.lost = distToLine(centerline!, c.pos).d > trackWidth! * 1.4 || c.wrecked ? this.lost + dt : 0;
    if (!this.running) {
      c.lapStart = w.time;
      if (was > n * 0.8 && i < n * 0.2) { this.running = true; this.began = w.time; }
      return null;
    }
    const k = this.now, next = (k + 1) % this.names.length;
    let at = 0;
    sections!.forEach((s, j) => { if (i >= s.from) at = j; });
    if (at !== next) return null; // still on it, or gone backwards
    if (k === 0) { this.times.fill(null); this.gains.fill(null); }
    const time = w.time - this.began, best = this.bests.sections[k], gain = best ? time - best : null;
    this.times[k] = time;
    this.gains[k] = gain;
    if (!best || time < best) this.bests.sections[k] = time;
    if (next === 0 && c.bestLap && (!this.bests.lap || c.bestLap < this.bests.lap)) this.bests.lap = c.bestLap;
    this.store.set(this.key, JSON.stringify(this.bests));
    this.now = next;
    this.began = w.time;
    return { name: this.names[k], time, gain };
  }

  get offCourse() { return this.lost > LOST_AFTER && !this.c.wrecked; }
}
