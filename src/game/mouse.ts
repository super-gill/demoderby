/**
 * Mouse movement for the camera. Moving over the game is enough; a click also captures the pointer, so it never
 * runs out of screen. Where the browser refuses that (some embedded pages do), plain movement carries on working.
 */
export class MouseLook {
  private dx = 0;
  private dy = 0;
  private wheel = 0;
  private lastX = NaN;
  private lastY = NaN;
  constructor(private el: HTMLElement, private wanted: () => boolean) {
    addEventListener('mousemove', (e) => {
      const held = this.captured;
      // worked out from positions when it is free: movementX comes in other units on some screens
      const x = held ? e.movementX : e.clientX - this.lastX, y = held ? e.movementY : e.clientY - this.lastY;
      this.lastX = held ? NaN : e.clientX; this.lastY = held ? NaN : e.clientY;
      if (!(x || y) || Number.isNaN(x + y) || !this.wanted() || (!held && e.target !== el)) return;
      // the odd huge jump is the browser re-centring the pointer, not a hand moving
      if (Math.abs(x) > 300 || Math.abs(y) > 300) return;
      this.dx += x; this.dy += y;
    });
    document.documentElement.addEventListener('mouseleave', () => { this.lastX = this.lastY = NaN; });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
    el.addEventListener('click', () => {
      if (!this.wanted() || this.captured) return;
      try { void Promise.resolve(el.requestPointerLock() as unknown).catch(() => {}); } catch { /* not allowed here */ }
    });
  }
  get captured() { return document.pointerLockElement === this.el; }
  /** give the pointer back whenever there is something to click on */
  release() { if (this.captured) document.exitPointerLock(); }
  /** everything since last asked */
  take() {
    const m = { x: this.dx, y: this.dy, wheel: this.wheel };
    this.dx = this.dy = this.wheel = 0;
    return m;
  }
}
