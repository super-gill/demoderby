import { Arena, groundAt } from '../sim/arena';
import type { Pool } from '../sim/pool';
import { clamp } from '../sim/vec';
import type { World } from '../sim/world';
import { Mesh, Program, Tris } from './gl';

/** m between points of the surface, and channels kept for each: how far it is off level, how deep it is there, and how much froth is on it */
const CELL = 0.5, KEPT = 4;
/** m/s that ripples run at, and what is left of them after a second */
const RUNS = 3.4, LASTS = 0.42;
/** seconds a furrow in mud takes to close, and how fast it slumps in from the sides, square m/s */
const CLOSES = 7, OOZES = 0.05;
/** furthest it goes from level, m */
const MOST = 0.6;

const VS = `
in vec3 aPos; in vec4 aCol; in vec3 aAux;
uniform mat4 uVP; uniform sampler2D uSurface; uniform vec4 uPlace;
out vec3 vPos; out vec2 vAt;
void main() {
  vAt = (aPos.xy + 0.5) / vec2(textureSize(uSurface, 0));
  vPos = vec3(uPlace.xy + aPos.xy * uPlace.w, uPlace.z + texelFetch(uSurface, ivec2(aPos.xy), 0).r);
  gl_Position = uVP * vec4(vPos, 1.0);
}`;
const FS = `
in vec3 vPos; in vec2 vAt; out vec4 o;
uniform sampler2D uSurface; uniform sampler2DShadow uShadow; uniform mat4 uSunVP;
uniform vec3 uSun, uEye, uFwd, uSky; uniform vec4 uPlace, uHaze; uniform float uTime, uMud, uPersp;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float chop(vec2 p) { return uMud > 0.5 ? noise(p * 1.7) * 0.10 + noise(p * 5.0) * 0.03 : noise(p * 1.3 + uTime * vec2(0.5, 0.3)) * 0.035 + noise(p * 3.1 - uTime * vec2(0.4, 0.7)) * 0.014; }
void main() {
  vec3 at = texture(uSurface, vAt).rgb;
  float deep = at.g + at.r;
  if (deep < 0.0) discard;
  vec2 t = 1.0 / vec2(textureSize(uSurface, 0)); float e = 0.12;
  vec2 g = vec2(texture(uSurface, vAt + vec2(t.x, 0)).r - texture(uSurface, vAt - vec2(t.x, 0)).r, texture(uSurface, vAt + vec2(0, t.y)).r - texture(uSurface, vAt - vec2(0, t.y)).r) / (2.0 * uPlace.w);
  g += vec2(chop(vPos.xy + vec2(e, 0)) - chop(vPos.xy - vec2(e, 0)), chop(vPos.xy + vec2(0, e)) - chop(vPos.xy - vec2(0, e))) / (2.0 * e);
  vec3 n = normalize(vec3(-g, 1.0)), to = normalize(mix(-uFwd, uEye - vPos, uPersp));
  float graze = pow(1.0 - clamp(dot(n, to), 0.0, 1.0), 4.0), lit = 1.0;
  vec3 s = (uSunVP * vec4(vPos + uSun * 0.05, 1.0)).xyz * 0.5 + 0.5;
  if (all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0)))) lit = texture(uShadow, s);
  vec3 low = normalize(vec3(0.75, -0.45, 0.62));
  float glint = pow(max(0.0, dot(n, normalize(low + to))), uMud > 0.5 ? 38.0 : 130.0);
  vec3 c; float a;
  if (uMud > 0.5) {
    // thick, wet and shining: slopes catch the light, furrows are dark, and what has just been turned over is darker still
    c = mix(vec3(0.30, 0.225, 0.155), vec3(0.20, 0.145, 0.10), clamp(at.b + noise(vPos.xy * 0.9) * 0.35, 0.0, 1.0));
    c *= clamp(1.0 + g.x * 0.8 - g.y * 0.5, 0.5, 1.5) * (1.0 + clamp(at.r, -0.5, 0.2) * 0.9);
    c = mix(c, uSky, 0.06 + 0.42 * graze) + glint * 0.38 * lit;
    a = smoothstep(0.0, 0.07, deep);
  } else {
    c = mix(vec3(0.33, 0.31, 0.24), vec3(0.13, 0.155, 0.14), smoothstep(0.0, 0.7, deep));
    c = mix(c, uSky, 0.10 + 0.72 * graze) * (1.0 + g.x * 0.5 - g.y * 0.3) + glint * 0.85 * lit;
    float froth = smoothstep(0.25, 0.8, at.b * 1.15 + (noise(vPos.xy * 3.3) - 0.5) * 0.9 * step(0.02, at.b)) + 0.35 * smoothstep(0.09, 0.0, deep) * noise(vPos.xy * 4.0 + uTime * 0.6);
    c = mix(c, vec3(0.86, 0.89, 0.88), clamp(froth, 0.0, 0.9));
    a = max(clamp(0.25 + deep * 1.5, 0.0, 0.94), froth * 0.9) * smoothstep(0.0, 0.05, deep);
  }
  c *= 1.0 - 0.32 * (1.0 - lit);
  c = mix(c, uHaze.rgb, 1.0 - exp(-uHaze.a * length(uEye - vPos)));
  o = vec4(c * a, a);
}`;

/** The top of one pool: a sheet of points that vehicles push down and heap up. Only for show, the physics takes it as level */
interface Sheet { pool: Pool; nx: number; ny: number; /** the four of each point, as the graphics card wants them, and how fast each is moving */ at: Float32Array; v: Float32Array; tex: WebGLTexture; mesh: Mesh; busy: number }

/** Draws water and mud, and the waves and furrows that whatever is in them makes. */
export class Pools {
  private sheets: Sheet[] = [];
  private look: Program;
  constructor(private gl: WebGL2RenderingContext) { this.look = new Program(gl, VS, FS); }

  load(arena: Arena) {
    const gl = this.gl;
    for (const s of this.sheets) { gl.deleteTexture(s.tex); s.mesh.free(); }
    this.sheets = (arena.pools ?? []).map((pool) => {
      const [x0, y0, x1, y1] = pool.box, nx = Math.ceil((x1 - x0) / CELL) + 1, ny = Math.ceil((y1 - y0) / CELL) + 1, at = new Float32Array(nx * ny * KEPT), t = new Tris();
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) at[(j * nx + i) * KEPT + 1] = pool.level - groundAt(arena, { x: x0 + i * CELL, y: y0 + j * CELL });
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        // nothing to draw where all of it is under the bank
        if ([0, 1, nx, nx + 1].every((k) => at[(j * nx + i + k) * KEPT + 1] < -0.25)) continue;
        t.quad([i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0], 0);
      }
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nx, ny, 0, gl.RGBA, gl.FLOAT, at);
      for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.LINEAR);
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
      return { pool, nx, ny, at, v: new Float32Array(nx * ny), tex, mesh: new Mesh(gl).set(t), busy: 0 };
    });
  }
  get any() { return this.sheets.length > 0; }

  /** what everything in them has done to the surface since the last picture */
  step(world: World, dt: number) {
    for (const s of this.sheets) {
      for (const c of world.cars) if ((c.rig.soak?.pool ?? c.rig.air.over) === s.pool) { this.disturb(s, c, dt); s.busy = 12; }
      // left alone it goes flat, and then costs nothing
      if (s.busy <= 0) continue;
      s.busy -= dt;
      const n = Math.min(4, Math.ceil(dt / (1 / 60) - 0.01));
      for (let k = 0; k < n; k++) this.settle(s, dt / n);
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s.nx, s.ny, gl.RGBA, gl.FLOAT, s.at);
    }
  }

  private disturb(s: Sheet, c: World['cars'][number], dt: number) {
    const { pool, nx, ny, at, v } = s, mud = pool.of === 'mud', { body, gear } = c.rig, H = c.handling.cgHeight, m = c.model, reach = c.halfL + 2.5, f = c.forward, r = c.right, fast = Math.min(1, c.speed / 14);
    // water closes in again round what is only floating there
    const dent = mud ? 1 : fast, churn = Math.min(1, Math.abs(gear.tread[0] ?? 0) / 14);
    // (a cushion presses all of what is under it down, as deep as it stands in it itself)
    const air = !!m.cushion && c.rig.air.borne > 0.3, belly = body.p[2] - H + (air ? 0 : m.rideHeight) - pool.level, foot = body.p[2] - H - pool.level, lane = gear.spec.axles[0], [x0, y0] = pool.box;
    const i0 = Math.max(1, Math.floor((c.pos.x - reach - x0) / CELL)), i1 = Math.min(nx - 2, Math.ceil((c.pos.x + reach - x0) / CELL)), j0 = Math.max(1, Math.floor((c.pos.y - reach - y0) / CELL)), j1 = Math.min(ny - 2, Math.ceil((c.pos.y + reach - y0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = x0 + i * CELL - c.pos.x, dy = y0 + j * CELL - c.pos.y, a = dx * f.x + dy * f.y, b = Math.abs(dx * r.x + dy * r.y), k = j * nx + i, q = k * KEPT;
      if (at[q + 1] < -0.1) continue;
      const beyond = Math.max(Math.abs(a) - c.halfL, b - c.halfW), under = beyond < 0, tread = !!lane && Math.abs(b - lane.y - lane.out) < lane.width / 2 + 0.15;
      if (under) {
        const to = clamp((tread ? foot : belly) * dent, -Math.min(MOST, Math.max(0, at[q + 1]) * 0.9), 0);
        if (to < 0) { const was = at[q]; at[q] = Math.min(was, was + (to - was) * Math.min(1, dt * (mud ? 14 : 9))); v[k] *= 0.5; }
        at[q + 2] = Math.min(1, at[q + 2] + dt * (mud ? 6 : 8 * Math.max(fast, tread ? churn : air ? 0.35 : 0)));
      } else if (beyond < 1.3) {
        // what was pushed out from under it stands up round the outside, most of all at the front
        const w = (1 - beyond / 1.3) * (a > c.halfL * 0.4 ? 1.5 : 0.8) * Math.min(1, c.speed / 5);
        if (mud) at[q] = Math.min(0.2, at[q] + w * dt * (air ? 0.2 : 1.4)); else { v[k] += w * dt * (9 + 16 * fast); at[q + 2] = Math.min(1, at[q + 2] + w * dt * 5 * fast); }
      }
    }
  }

  private settle(s: Sheet, dt: number) {
    const { nx, ny, at, v } = s, mud = s.pool.of === 'mud', run = (RUNS * RUNS * dt) / (CELL * CELL), left = Math.pow(LASTS, dt), ooze = (OOZES * dt) / (CELL * CELL), close = Math.exp(-dt / CLOSES), froth = Math.exp(-dt / (mud ? 9 : 1.6));
    const h = (k: number, me: number) => (at[k * KEPT + 1] < -0.1 ? me : at[k * KEPT]);
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i, q = k * KEPT;
      if (at[q + 1] < -0.1) continue;
      const me = at[q], bend = h(k - 1, me) + h(k + 1, me) + h(k - nx, me) + h(k + nx, me) - 4 * me;
      if (mud) v[k] = bend * ooze; else v[k] = (v[k] + bend * run - me * 1.5 * dt) * left;
      at[q + 2] *= froth;
    }
    for (let k = 0; k < v.length; k++) { const q = k * KEPT; if (v[k] || at[q]) at[q] = clamp(mud ? (at[q] + v[k]) * close : at[q] + v[k] * dt, -MOST, 0.45); }
  }

  /** `set` puts in everything it has in common with the rest of the picture. The sun's shadows are on unit 3 */
  draw(sky: number[], set: (u: Record<string, WebGLUniformLocation>) => void) {
    if (!this.any) return;
    const gl = this.gl, u = this.look.use();
    set(u);
    gl.uniform3f(u.uSky, sky[0] / 255, sky[1] / 255, sky[2] / 255); gl.uniform1i(u.uSurface, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE4);
    for (const s of this.sheets) {
      gl.bindTexture(gl.TEXTURE_2D, s.tex);
      gl.uniform4f(u.uPlace, s.pool.box[0], s.pool.box[1], s.pool.level, CELL); gl.uniform1f(u.uMud, s.pool.of === 'mud' ? 1 : 0);
      s.mesh.draw();
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND);
  }
}
