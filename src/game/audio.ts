import { Car } from '../sim/car';
import { SimEvent } from '../sim/world';

/** All sound is synthesised at runtime: no samples, nothing borrowed. */
export class Audio {
  ctx?: AudioContext;
  master?: GainNode;
  muted = false;
  private eng?: { o1: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode };
  private noise?: AudioBuffer;
  private crowd?: { g: GainNode };
  private fan?: { f: BiquadFilterNode; g: GainNode };

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate * 1.5;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const o1 = ctx.createOscillator(); o1.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; f.Q.value = 4;
    const g = ctx.createGain(); g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    this.eng = { o1, o2, f, g };

    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    const cg = ctx.createGain(); cg.gain.value = 0.02;
    src.connect(bp); bp.connect(cg); cg.connect(this.master); src.start();
    this.crowd = { g: cg };

    // a big fan: the same hiss, chopped up lower down
    const fs = ctx.createBufferSource(); fs.buffer = this.noise; fs.loop = true; fs.playbackRate.value = 0.7;
    const ff = ctx.createBiquadFilter(); ff.type = 'bandpass'; ff.frequency.value = 300; ff.Q.value = 1.1;
    const fg = ctx.createGain(); fg.gain.value = 0;
    fs.connect(ff); ff.connect(fg); fg.connect(this.master); fs.start();
    this.fan = { f: ff, g: fg };
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
  }

  update(c: Car | undefined, excitement: number) {
    if (!this.ctx || !this.eng || !c) return;
    const t = this.ctx.currentTime;
    const sp = c.speed;
    const gear = Math.min(4, Math.floor(sp / 9));
    const frac = (sp - gear * 9) / 9;
    const thr = c.controls.throttle + c.controls.brake * 0.5;
    let base = c.wrecked ? 0 : 38 + frac * 70 + gear * 6 + thr * 18;
    const dmg = 1 - c.damage.engine;
    if (c.damage.sputter > 0) base *= 0.5;
    if (c.model.monster?.light) base *= c.air > 0.15 && thr ? 1.15 : 0.85; // race V8, spinning up with its wheels off the ground
    else if (c.model.pipes) base *= c.air > 0.15 && thr ? 1.25 : 1; // twelve cylinders and no silencers
    else if (c.model.monster?.tracks) base = c.wrecked ? 0 : (base + (c.rig.gear.turning ? 14 : 0)) * 0.42; // a very big diesel, working hard to turn
    else if (c.truck) base *= 0.62; // big lazy V8
    if (c.model.bus) base *= 0.5; // slow-revving diesel
    const { air } = c.rig, blow = c.model.fan ? Math.abs(air.push) / (c.handling.maxDriveForce * c.model.fan.share) : 0;
    // a fan holds its engine to its own speed, whatever the ground is doing
    if (c.model.fan?.share === 1) base = c.wrecked ? 0 : 62 + blow * 95;
    this.fan!.f.frequency.setTargetAtTime(240 + blow * 900 + air.full * 80, t, 0.08);
    this.fan!.g.gain.setTargetAtTime(c.wrecked ? 0 : blow * 0.3 + air.full * (c.model.cushion ? 0.06 : 0), t, 0.08);
    base *= 1 + (Math.random() - 0.5) * dmg * 0.25; // rough running
    this.eng.o1.frequency.setTargetAtTime(base, t, 0.05);
    this.eng.o2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    this.eng.f.frequency.setTargetAtTime((300 + thr * 900 + sp * 15) * (c.model.pipes ? 1.6 : 1), t, 0.08);
    this.eng.g.gain.setTargetAtTime(c.wrecked ? 0 : (0.07 + thr * 0.07) * (c.model.pipes ? 1.5 : 1), t, 0.05);
    this.crowd!.g.gain.setTargetAtTime(0.015 + excitement * 0.06, t, 0.3);
  }

  events(events: SimEvent[], listener: Car | undefined) {
    if (!this.ctx || !this.noise || !listener) return;
    for (const e of events) {
      if ((e.t === 'impact' || e.t === 'land') && e.loud < 1) {
        const d = Math.hypot(e.x - listener.pos.x, e.y - listener.pos.y);
        this.thump(e.loud * Math.min(1, 12 / (d + 4)));
      } else if (e.t === 'impact' && e.s > 2.5) {
        const d = Math.hypot(e.x - listener.pos.x, e.y - listener.pos.y);
        this.crash(Math.min(1, e.s / 18) * Math.min(1, 12 / (d + 4)));
      } else if (e.t === 'crush' || e.t === 'land') {
        const d = Math.hypot(e.x - listener.pos.x, e.y - listener.pos.y);
        this.crash(Math.min(e.t === 'crush' ? 0.5 : 0.8, 0.12 + e.s * 0.08) * Math.min(1, 12 / (d + 4)));
      } else if (e.t === 'splash') this.slosh(Math.min(1, 0.35 + e.s * 0.4) * Math.min(1, 14 / (Math.hypot(e.x - listener.pos.x, e.y - listener.pos.y) + 4)), e.of === 'mud');
      else if (e.t === 'spill') this.thump(0.5 * Math.min(1, 14 / (Math.hypot(e.x - listener.pos.x, e.y - listener.pos.y) + 4)));
      else if (e.t === 'wheeloff' || e.t === 'fire') this.crash(0.4);
    }
  }

  /** bodywork rolling over dirt: a dull knock and a bit of scrape, no two the same, none of the clang of a real hit */
  private thump(vol: number) {
    if (vol < 0.03) return;
    const ctx = this.ctx!, t = ctx.currentTime, long = 0.18 + Math.random() * 0.25;
    const src = ctx.createBufferSource(); src.buffer = this.noise!; src.playbackRate.value = 0.5 + Math.random() * 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260 + Math.random() * 420;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol * 0.6, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + long);
    src.connect(lp); lp.connect(g); g.connect(this.master!);
    src.start(t, Math.random()); src.stop(t + long);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(55 + Math.random() * 35, t); o.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    const og = ctx.createGain(); og.gain.setValueAtTime(vol * 0.6, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(og); og.connect(this.master!); o.start(t); o.stop(t + 0.22);
  }

  /** a splash: a slap, then the hiss of it coming down again. Mud is all slap */
  private slosh(vol: number, mud: boolean) {
    if (vol < 0.03) return;
    const ctx = this.ctx!, t = ctx.currentTime, long = mud ? 0.35 : 1.1;
    const src = ctx.createBufferSource(); src.buffer = this.noise!; src.playbackRate.value = mud ? 0.45 : 0.9;
    const f = ctx.createBiquadFilter(); f.type = mud ? 'lowpass' : 'bandpass'; f.Q.value = 0.5;
    f.frequency.setValueAtTime(mud ? 700 : 900, t); f.frequency.exponentialRampToValueAtTime(mud ? 160 : 3200, t + long);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol * 0.8, t + 0.03); g.gain.exponentialRampToValueAtTime(vol * 0.25, t + long * 0.35); g.gain.exponentialRampToValueAtTime(0.001, t + long);
    src.connect(f); f.connect(g); g.connect(this.master!);
    src.start(t, Math.random()); src.stop(t + long);
    this.thump(vol * 0.7);
  }

  private crash(vol: number) {
    if (vol < 0.03) return;
    const ctx = this.ctx!, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise!;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 400 + Math.random() * 1400; bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol * 0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + vol * 0.5);
    src.connect(bp); bp.connect(g); g.connect(this.master!);
    src.start(t, Math.random()); src.stop(t + 1);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(35, t + 0.25);
    const og = ctx.createGain(); og.gain.setValueAtTime(vol * 0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og); og.connect(this.master!); o.start(t); o.stop(t + 0.35);
    // metallic ring
    const m = ctx.createOscillator(); m.type = 'square'; m.frequency.value = 180 + Math.random() * 300;
    const mg = ctx.createGain(); mg.gain.setValueAtTime(vol * 0.08, t); mg.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    m.connect(mg); mg.connect(this.master!); m.start(t); m.stop(t + 0.45);
  }
}
