import { ControlInput } from '../sim/types';
import { World } from '../sim/world';
import { clamp } from '../sim/vec';

export interface Controller {
  carId: number;
  update(world: World, dt: number): ControlInput;
}

export class Keyboard {
  down = new Set<string>();
  pressed = new Set<string>();
  constructor() {
    addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }
  has(...codes: string[]) { return codes.some((c) => this.down.has(c)); }
  /** consume a single press */
  hit(code: string) { const h = this.pressed.has(code); this.pressed.delete(code); return h; }
  endFrame() { this.pressed.clear(); }
}

export class PlayerController implements Controller {
  private steer = 0;
  /** the back wheels are to stay straight, on something that steers with those too */
  frontOnly = false;
  constructor(public carId: number, private kb: Keyboard) {}
  update(_w: World, dt: number): ControlInput {
    const k = this.kb;
    const left = k.has('ArrowLeft', 'KeyA'), right = k.has('ArrowRight', 'KeyD');
    // keyboard steering ramps in rather than snapping, which is what makes a keyboard feel analogue
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 7 : Math.sign(target) !== Math.sign(this.steer) && this.steer !== 0 ? 9 : 4.5;
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);
    return {
      throttle: k.has('ArrowUp', 'KeyW') ? 1 : 0,
      brake: k.has('ArrowDown', 'KeyS') ? 1 : 0,
      steer: this.steer,
      handbrake: k.has('Space'),
      frontOnly: this.frontOnly,
    };
  }
}

