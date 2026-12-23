import type { Vec } from './vec';

/**
 * Ground that rolls: one height for every point of a grid, with flat triangles between them. The wheels, the
 * wreckage and the renderer all read this same grid, so what is drawn is exactly what is driven on.
 */
export class Terrain {
  readonly h: Float32Array;

  /** `nx` by `ny` points, `cell` metres apart, the first at (x0, y0) */
  constructor(readonly x0: number, readonly y0: number, readonly nx: number, readonly ny: number, readonly cell: number, height: (x: number, y: number) => number) {
    this.h = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.h[j * nx + i] = height(x0 + i * cell, y0 + j * cell);
  }

  /** height of the ground; off the edge of the grid it is level */
  at(x: number, y: number): number {
    const u = (x - this.x0) / this.cell, v = (y - this.y0) / this.cell, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1) return 0;
    const a = u - i, b = v - j, k = j * this.nx + i, h = this.h, h00 = h[k], h11 = h[k + this.nx + 1];
    // each square is split along the diagonal from its near corner to its far one, as it is drawn
    return a > b ? h00 + (h[k + 1] - h00) * a + (h11 - h[k + 1]) * b : h00 + (h[k + this.nx] - h00) * b + (h11 - h[k + this.nx]) * a;
  }

  /** is all of it within `r` of here dead level at 0? Only ground that keeps track can say so */
  level(_x: number, _y: number, _r: number) { return false; }

  /** which way is uphill and how steeply, rise over run, evened out over about a tyre's width */
  slope(x: number, y: number, e = 0.35): Vec {
    return { x: (this.at(x + e, y) - this.at(x - e, y)) / (2 * e), y: (this.at(x, y + e) - this.at(x, y - e)) / (2 * e) };
  }
}
