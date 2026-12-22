/** Isometric projection. World x,y on the ground in metres, z up. Classic 2:1 iso. */
export const K = 0.7071;
export const HZ = 0.82;

export class Iso {
  zm = 26; // px per metre
  ox = 0;
  oy = 0;
  dpr = 1;
  W = 0;
  H = 0;

  setCamera(cx: number, cy: number, shakeX = 0, shakeY = 0) {
    this.ox = this.W / 2 - (cx - cy) * K * this.zm + shakeX;
    this.oy = this.H / 2 - (cx + cy) * K * 0.5 * this.zm + shakeY;
  }
  px(x: number, y: number, z = 0) { return (x - y) * K * this.zm + this.ox; }
  py(x: number, y: number, z = 0) { return (x + y) * K * 0.5 * this.zm - z * HZ * this.zm + this.oy; }
  /** Set ctx so that drawing in world x,y lands on the ground plane at height z. */
  plane(ctx: CanvasRenderingContext2D, z: number) {
    const d = this.dpr, k = K * this.zm;
    ctx.setTransform(d * k, d * 0.5 * k, -d * k, d * 0.5 * k, d * this.ox, d * (this.oy - z * HZ * this.zm));
  }
  /**
   * Plane in a car's local frame (x forward, y right) at height z = z0 + A*x + B*y.
   * A tilted plane still projects affinely, so decals and roof numbers lean with the body.
   */
  tiltPlane(ctx: CanvasRenderingContext2D, px: number, py: number, ang: number, z0: number, A: number, B: number) {
    const c = Math.cos(ang), s = Math.sin(ang), k = K * this.zm, hz = HZ * this.zm, d = this.dpr;
    const e = (px - py) * k + this.ox;
    const f = (px + py) * 0.5 * k - z0 * hz + this.oy;
    ctx.setTransform(d * k * (c - s), d * (0.5 * k * (c + s) - hz * A), d * -k * (s + c), d * (0.5 * k * (c - s) - hz * B), d * e, d * f);
  }
  /** Plane through three 3D points: the origin, one metre along local x, one metre along local y. */
  plane3(ctx: CanvasRenderingContext2D, o: number[], x: number[], y: number[]) {
    const d = this.dpr;
    const e = this.px(o[0], o[1]), f = this.py(o[0], o[1], o[2]);
    ctx.setTransform(d * (this.px(x[0], x[1]) - e), d * (this.py(x[0], x[1], x[2]) - f), d * (this.px(y[0], y[1]) - e), d * (this.py(y[0], y[1], y[2]) - f), d * e, d * f);
  }
  screen(ctx: CanvasRenderingContext2D) { ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }
  /** inverse for the ground plane */
  toWorld(sx: number, sy: number) {
    const a = (sx - this.ox) / (K * this.zm); // x - y
    const b = (sy - this.oy) / (K * 0.5 * this.zm); // x + y
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }
}
