import type { RGB } from './color';

export type P3 = number[];
/** column-major 4x4 */
export type Mat = Float32Array;

/** what `aux.x` on a vertex means when it is not a texture coordinate */
export const PLAIN = -1, CROWD = -2, GLOW = -3;
/** a colour that means: leave this face out, there is nothing there */
export const NONE = -1;
const STRIDE = 7;

/** A growing list of coloured triangles. No normals: faces are lit flat, from their own slope, on the graphics card. */
export class Tris {
  f = new Float32Array(STRIDE * 3 * 256);
  u = new Uint32Array(this.f.buffer);
  /** vertices so far */
  n = 0;
  reset() { this.n = 0; }

  vert(p: P3, col: number, ax = PLAIN, ay = 0, az = 0) {
    let o = this.n * STRIDE;
    if (o + STRIDE > this.f.length) {
      const f = new Float32Array(this.f.length * 2);
      f.set(this.f);
      this.f = f;
      this.u = new Uint32Array(f.buffer);
    }
    const f = this.f;
    f[o++] = p[0]; f[o++] = p[1]; f[o++] = p[2];
    this.u[o++] = col;
    f[o++] = ax; f[o++] = ay; f[o] = az;
    this.n++;
  }
  static pack(c: RGB, k = 1, a = 1) {
    const q = (x: number) => Math.max(0, Math.min(255, x)) | 0;
    return ((q(a * 255) << 24) | (q(c[2] * k) << 16) | (q(c[1] * k) << 8) | q(c[0] * k)) >>> 0;
  }
  tri(a: P3, b: P3, c: P3, col: number, kind = PLAIN, extra = 0) { this.vert(a, col, kind, extra); this.vert(b, col, kind, extra); this.vert(c, col, kind, extra); }
  quad(a: P3, b: P3, c: P3, d: P3, col: number, kind = PLAIN, extra = 0) { this.tri(a, b, c, col, kind, extra); this.tri(a, c, d, col, kind, extra); }
  /** a flat, roughly round outline, filled from its middle */
  fan(ps: P3[], col: number, kind = PLAIN) {
    const m = [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length);
    ps.forEach((p, i) => this.tri(m, p, ps[(i + 1) % ps.length], col, kind));
  }
  /** the band of faces between two outlines with the same number of points */
  loft(A: P3[], B: P3[], col: (i: number) => number, closed = true) {
    const n = A.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n, c = col(i); if (c !== NONE) this.quad(A[i], A[j], B[j], B[i], c); }
  }
  /** upright block over a ground outline */
  prism(pts: { x: number; y: number }[], z0: number, z1: number, side: number, top: number) {
    const lo = pts.map((p) => [p.x, p.y, z0]), hi = pts.map((p) => [p.x, p.y, z1]);
    this.loft(lo, hi, () => side);
    this.fan(hi, top);
  }
  /** box in some frame of its own; W turns a local point into where it goes */
  box(W: (x: number, y: number, z: number) => P3, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: number, kind = PLAIN) {
    const r = (z: number) => [W(x1, y0, z), W(x1, y1, z), W(x0, y1, z), W(x0, y0, z)];
    const a = r(z0), b = r(z1);
    for (let i = 0; i < 4; i++) this.quad(a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i], col, kind);
    this.quad(b[0], b[1], b[2], b[3], col, kind);
    this.quad(a[0], a[1], a[2], a[3], col, kind);
  }
  /** a six-sided bar; one with no length is a lump of that width */
  rod(a: P3, b: P3, width: number, col: number) {
    const r = width / 2;
    let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let l = Math.hypot(d[0], d[1], d[2]);
    if (l < 0.01) { a = [a[0], a[1], a[2] - r * 0.8]; b = [b[0], b[1], b[2] + r * 0.8]; d = [0, 0, 1]; l = 1; }
    d = d.map((q) => q / l);
    const s = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let u = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    const ul = Math.hypot(u[0], u[1], u[2]);
    u = u.map((q) => q / ul);
    const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const ring = (p: P3) => Array.from({ length: 6 }, (_, k) => { const c = Math.cos(k * 1.0472) * r, q = Math.sin(k * 1.0472) * r; return [0, 1, 2].map((i) => p[i] + u[i] * c + v[i] * q); });
    const A = ring(a), B = ring(b);
    this.loft(A, B, () => col);
    this.fan(A, col); this.fan(B, col);
  }
}

/** triangles living on the graphics card */
export class Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n = 0;
  private room = 0;
  constructor(private gl: WebGL2RenderingContext) {
    this.vao = gl.createVertexArray()!;
    this.buf = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, STRIDE * 4, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE * 4, 16);
    gl.bindVertexArray(null);
  }
  set(t: Tris) {
    const gl = this.gl, data = t.f.subarray(0, t.n * STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    if (data.length > this.room) { this.room = Math.ceil(data.length * 1.3); gl.bufferData(gl.ARRAY_BUFFER, this.room * 4, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    this.n = t.n;
    return this;
  }
  draw(from = 0, n = this.n) {
    if (!n) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawArrays(this.gl.TRIANGLES, from, n);
  }
  free() { this.gl.deleteBuffer(this.buf); this.gl.deleteVertexArray(this.vao); }
}

/** a compiled shader pair with its uniforms looked up once */
export class Program {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation> = {};
  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string) {
    const p = (this.p = gl.createProgram()!);
    for (const [kind, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\n' + src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    ['aPos', 'aCol', 'aAux'].forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i)!; this.u[name] = gl.getUniformLocation(p, name)!; }
  }
  use() { this.gl.useProgram(this.p); return this.u; }
}

export const IDENTITY: Mat = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/** matrix taking local axes to the given world vectors */
export const frame = (x: P3, y: P3, z: P3, o: P3): Mat => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]);

/** where a camera stands and the way it faces */
export interface Eye { p: P3; right: P3; up: P3; fwd: P3 }
const dot3 = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** look along `fwd` with the horizon level */
export function eyeAt(p: P3, fwd: P3): Eye {
  const l = Math.hypot(fwd[0], fwd[1], fwd[2]), f = fwd.map((q) => q / l), g = Math.hypot(f[0], f[1]);
  // x runs right and y runs towards the viewer on this floor, so "right" is the mirror of the usual
  const right = [-f[1] / g, f[0] / g, 0];
  return { p, right, up: [-f[2] * f[0] / g, -f[2] * f[1] / g, g], fwd: f };
}
/** no perspective: `hw` by `hh` metres either side of the middle */
export function ortho(e: Eye, hw: number, hh: number, near: number, far: number): Mat {
  const m = new Float32Array(16), d = 2 / (far - near);
  for (let k = 0; k < 3; k++) { m[k * 4] = e.right[k] / hw; m[k * 4 + 1] = e.up[k] / hh; m[k * 4 + 2] = e.fwd[k] * d; }
  m[12] = -dot3(e.right, e.p) / hw; m[13] = -dot3(e.up, e.p) / hh; m[14] = (-dot3(e.fwd, e.p) - near) * d - 1; m[15] = 1;
  return m;
}
export function perspective(e: Eye, tanX: number, tanY: number, near: number, far: number): Mat {
  const m = new Float32Array(16), a = (far + near) / (far - near), b = (-2 * far * near) / (far - near);
  for (let k = 0; k < 3; k++) { m[k * 4] = e.right[k] / tanX; m[k * 4 + 1] = e.up[k] / tanY; m[k * 4 + 2] = e.fwd[k] * a; m[k * 4 + 3] = e.fwd[k]; }
  const z = -dot3(e.fwd, e.p);
  m[12] = -dot3(e.right, e.p) / tanX; m[13] = -dot3(e.up, e.p) / tanY; m[14] = z * a + b; m[15] = z;
  return m;
}
/** screen position, -1..1 each way, or null if it is behind the camera */
export function toScreen(m: Mat, p: P3) {
  const q = [0, 1, 3].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
  return q[2] > 0 ? { x: q[0] / q[2], y: q[1] / q[2] } : null;
}
