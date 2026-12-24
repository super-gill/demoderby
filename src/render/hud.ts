import { steersAllRound } from '../sim/data';
import type { LapTimer } from '../game/laptimer';
import { Car } from '../sim/car';
import { PanelId, WALLS } from '../sim/damage';
import { TRICKS } from '../sim/freestyle';
import { poseOf, rolling } from '../sim/pose';
import { World, NO_HIT_LIMIT, OVER_LIMIT } from '../sim/world';

interface Feed { text: string; t: number; color: string }

const bar = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, v: number, label: string, warn = 0.35) => {
  v = Math.max(0, Math.min(1, v));
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(x, y, w, 7);
  ctx.fillStyle = v < warn ? '#ff4a32' : v < 0.65 ? '#f2b630' : '#58d16a';
  ctx.fillRect(x, y, w * v, 7);
  ctx.fillStyle = '#e8e2d0';
  ctx.font = '11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 3);
};

const zoneColor = (crush: number) => (crush > 70 ? '#ff3b2a' : crush > 40 ? '#ff9a2a' : crush > 15 ? '#f4d04a' : '#4fcf63');

export class Hud {
  feed: Feed[] = [];
  big = '';
  bigT = 0;
  bigColor = '#ffd23a';

  push(text: string, color = '#ffd23a') {
    this.feed.unshift({ text, t: 4, color });
    if (this.feed.length > 6) this.feed.pop();
  }
  flash(text: string, secs = 1.5, color = '#ffd23a') { this.big = text; this.bigT = secs; this.bigColor = color; }

  /** each stretch of the course: the time this lap and how that compares, or the best to beat */
  private drawSections(ctx: CanvasRenderingContext2D, t: LapTimer, x: number) {
    ctx.font = '12px "Trebuchet MS", sans-serif';
    t.names.forEach((name, i) => {
      const y = 78 + i * 18, on = i === t.now, time = on ? t.current : t.times[i], gain = on ? null : t.gains[i], best = t.bests.sections[i];
      if (on) { ctx.fillStyle = 'rgba(255,210,58,0.16)'; ctx.fillRect(x - 6, y - 13, 212, 18); }
      ctx.fillStyle = on ? '#ffd23a' : time === null ? 'rgba(232,226,208,0.6)' : '#e8e2d0';
      ctx.textAlign = 'left';
      ctx.fillText(name, x, y);
      ctx.textAlign = 'right';
      ctx.fillText(time !== null ? time.toFixed(1) : best ? best.toFixed(1) : '-', x + 160, y);
      if (gain !== null) { ctx.fillStyle = gain < 0 ? '#58d16a' : '#ff8a6a'; ctx.fillText(`${gain < 0 ? '' : '+'}${gain.toFixed(1)}`, x + 200, y); }
      else if (on && best) { ctx.fillStyle = 'rgba(232,226,208,0.6)'; ctx.fillText(best.toFixed(1), x + 200, y); }
    });
    ctx.textAlign = 'left';
  }

  draw(ctx: CanvasRenderingContext2D, W: number, H: number, w: World, me: Car | undefined, dt: number, time: number, extra: string, rightInset = 0, timer: LapTimer | null = null) {
    ctx.save();
    ctx.lineJoin = 'round';
    if (me) this.drawCarPanel(ctx, me, time);
    const mine = me && w.cars.find((c) => c.model.trailer && c.owner === me);
    if (me && mine) this.drawTrailer(ctx, me, mine);
    // right side
    const x = W - 220 - rightInset;
    ctx.fillStyle = 'rgba(10,10,12,0.6)';
    // a yard of parked scrap needs a tally, not a leaderboard
    const show = w.show, board = w.event?.board();
    const left = w.mode === 'sandbox' ? w.cars.filter((c) => c.scrap) : [], scrap = left.length ? left : null;
    ctx.fillRect(x - 10, 10, 220, show ? 84 : board ? 56 + board.rows.length * 17 : timer && w.mode === 'sandbox' ? 74 + timer.names.length * 18 : scrap ? 56 : 46 + w.racers.length * 18);
    ctx.fillStyle = '#ffd23a';
    ctx.font = 'bold 18px Impact, sans-serif';
    ctx.textAlign = 'left';
    if (show) this.drawShow(ctx, W, w, x, time);
    else if (board) {
      ctx.font = 'bold 28px Impact, sans-serif';
      ctx.fillText(board.title, x, 42);
      ctx.textAlign = 'right';
      ctx.font = 'bold 20px Impact, sans-serif';
      ctx.fillText(board.right, x + 200, 40);
      ctx.textAlign = 'left';
      ctx.font = '12px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#e8e2d0';
      board.rows.forEach((r, i) => ctx.fillText(r, x, 64 + i * 17));
    } else if (w.mode === 'lcs') {
      const left = Math.max(0, w.timeLimit - w.time);
      ctx.fillText(`${w.alive.length}/${w.racers.length} LEFT   ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, x, 34);
    } else if (w.mode === 'track' && me) {
      const f = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
      const order = w.standings();
      const pos = order.indexOf(me) + 1;
      if (w.raceLaps) {
        const lap = Math.min(me.laps + 1, w.raceLaps);
        ctx.fillText(me.finished ? `FINISHED P${pos}` : `P${pos}/${w.racers.length}   LAP ${lap}/${w.raceLaps}`, x, 34);
      } else ctx.fillText(`LAP ${me.laps + 1}  ${f(w.time - me.lapStart)}`, x, 34);
      ctx.font = '12px "Trebuchet MS", sans-serif';
      ctx.fillStyle = '#e8e2d0';
      ctx.textAlign = 'right';
      ctx.fillText(me.finished ? f(me.finishTime) : f(w.time - me.lapStart), x + 200, 30);
      ctx.fillStyle = 'rgba(232,226,208,0.6)';
      ctx.fillText(me.bestLap ? `best ${f(me.bestLap)}` : 'no lap yet', x + 200, 44);
      ctx.textAlign = 'left';
    } else if (w.mode === 'sandbox' && w.arena.centerline && me) {
      const f = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
      ctx.fillText(`LAP ${me.laps + 1}  ${f(w.time - me.lapStart)}`, x, 34);
      ctx.font = '12px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#e8e2d0';
      ctx.fillText(me.bestLap ? `best ${f(me.bestLap)}   last ${f(me.lastLap)}` : 'no lap yet', x, 54);
      if (timer) this.drawSections(ctx, timer, x);
    } else ctx.fillText(scrap ? `FLATTENED ${scrap.filter((c) => c.damage.squash?.flat).length}/${scrap.length}` : w.arena.name.toUpperCase(), x, 34);
    if (scrap && me && !show && !board && !w.arena.centerline) { ctx.font = '12px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#e8e2d0'; ctx.fillText(`${me.score} points`, x, 54); }
    const racing = w.mode === 'track' && w.raceLaps > 0;
    const sorted = scrap || show || board ? [] : racing ? w.standings() : w.racers.sort((a, b) => b.score - a.score);
    const leader = sorted[0];
    ctx.font = '12px "Trebuchet MS", sans-serif';
    sorted.forEach((c, i) => {
      const y = 62 + i * 18;
      ctx.fillStyle = c.wrecked ? '#7a7066' : c.isPlayer ? '#ffd23a' : '#e8e2d0';
      ctx.fillText(racing ? `${c.wrecked ? '  ' : String(i + 1).padStart(2, ' ')}  #${c.number} ${c.name}` : `#${c.number} ${c.name}`, x, y);
      ctx.textAlign = 'right';
      let right = String(c.score);
      if (racing) {
        if (c.wrecked) right = 'OUT';
        else if (w.short(c)) right = 'NO CARAVAN';
        else if (c.finished) right = c === leader ? 'FLAG' : `+${(c.finishTime - leader.finishTime).toFixed(1)}`;
        else if (i === 0) right = 'LEADER';
        else {
          const down = w.lapsDown(c, leader);
          const g = w.gapToLeader(c, leader);
          right = down >= 1 ? `+${down} LAP` : isNaN(g) ? '-' : `+${g.toFixed(1)}`;
        }
      }
      ctx.fillText(right, x + 200, y);
      ctx.textAlign = 'left';
      if (c.wrecked) { ctx.fillRect(x, y - 4, 130, 1); }
      else {
        ctx.fillStyle = c.color;
        ctx.fillRect(x - 8, y - 9, 4, 10);
        if (!racing) {
          ctx.fillStyle = 'rgba(255,255,255,0.15)';
          ctx.fillRect(x + 120, y - 7, 40, 4);
          const v = c.damage.condition;
          ctx.fillStyle = v < 0.35 ? '#ff4a32' : v < 0.65 ? '#f2b630' : '#58d16a';
          ctx.fillRect(x + 120, y - 7, 40 * v, 4);
        }
      }
    });
    // feed
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px Impact, sans-serif';
    this.feed = this.feed.filter((f) => (f.t -= dt) > 0);
    this.feed.forEach((f, i) => {
      ctx.fillStyle = f.color;
      ctx.globalAlpha = Math.min(1, f.t);
      ctx.fillText(f.text, W / 2, H - 120 - i * 22);
    });
    ctx.globalAlpha = 1;
    if (timer?.offCourse && !(me && rolling(me))) {
      ctx.font = 'bold 26px Impact, sans-serif';
      ctx.fillStyle = '#ffd23a';
      ctx.fillText('OFF COURSE: R puts you back', W / 2, 96);
    }
    // derby no-contact rule: warn the player before they get ruled out
    if (w.mode === 'lcs' && me && !me.wrecked && w.alive.length > 1 && me.sinceCarHit > NO_HIT_LIMIT - 15) {
      const left = Math.ceil(NO_HIT_LIMIT - me.sinceCarHit);
      ctx.font = 'bold 26px Impact, sans-serif';
      ctx.fillStyle = Math.floor(me.sinceCarHit * 3) % 2 ? '#ff4a32' : '#ffd23a';
      ctx.fillText(`HIT SOMEONE OR YOU'RE OUT  ${left}`, W / 2, 96);
    }
    // on its side or roof: R rights it, in a round only once it has stopped and before time runs out
    const lying = me && rolling(me) ? (me.truck ? poseOf(me) : me.rig) : null;
    if (me && lying && !me.wrecked && lying.overFor > 0.8) {
      ctx.font = 'bold 26px Impact, sans-serif';
      ctx.fillStyle = Math.floor(time * 3) % 2 ? '#ff4a32' : '#ffd23a';
      const left = Math.max(0, Math.ceil(OVER_LIMIT - lying.overFor));
      const say = w.raceLaps ? 'PRESS R TO GET BACK ON TRACK' : w.mode === 'sandbox' ? 'PRESS R TO FLIP IT UPRIGHT' : show || board ? (lying.settled ? 'PRESS R TO FLIP IT UPRIGHT' : 'STILL MOVING') : lying.settled ? `PRESS R TO FLIP IT UPRIGHT  ${left}` : `STILL MOVING  ${left}`;
      const tw = ctx.measureText(say).width, ink = ctx.fillStyle;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(W / 2 - tw / 2 - 14, 70, tw + 28, 36);
      ctx.fillStyle = ink;
      ctx.fillText(say, W / 2, 97);
    }
    if (this.bigT > 0) {
      this.bigT -= dt;
      ctx.font = 'bold 64px Impact, sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#000';
      ctx.strokeText(this.big, W / 2, H * 0.32);
      ctx.fillStyle = this.bigColor;
      ctx.fillText(this.big, W / 2, H * 0.32);
    }
    if (extra) {
      ctx.font = '13px "Trebuchet MS", sans-serif';
      ctx.fillStyle = 'rgba(232,226,208,0.7)';
      ctx.fillText(extra, W / 2, H - 18);
    }
    ctx.restore();
  }

  /** freestyle: clock and score on the right, the trick in progress and the combo at the top */
  private drawShow(ctx: CanvasRenderingContext2D, W: number, w: World, x: number, time: number) {
    const s = w.show!, left = Math.max(0, w.timeLimit - w.time), free = !isFinite(left);
    const clock = free ? 'PRACTICE' : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    ctx.font = 'bold 30px Impact, sans-serif';
    ctx.fillStyle = '#e8e2d0';
    ctx.fillText(s.score.toLocaleString('en-GB'), x, 42);
    ctx.textAlign = 'right';
    ctx.font = `bold ${free ? 16 : 24}px Impact, sans-serif`;
    ctx.fillStyle = left < 10 && Math.floor(time * 4) % 2 ? '#ff4a32' : '#ffd23a';
    ctx.fillText(clock, x + 200, 40);
    ctx.textAlign = 'left';
    ctx.font = '12px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#e8e2d0';
    ctx.fillText(`Obstacles used ${s.seen.size}/${s.names.length}`, x, 64);
    s.names.forEach((n, i) => { ctx.fillStyle = s.seen.has(n) ? '#58d16a' : 'rgba(255,255,255,0.18)'; ctx.fillRect(x + i * (200 / s.names.length), 74, 200 / s.names.length - 4, 6); });
    ctx.textAlign = 'center';
    if (s.live) {
      ctx.font = 'bold 30px Impact, sans-serif';
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const say = `${s.live.name}   +${Math.round(s.live.pts / 10) * 10}`;
      ctx.strokeText(say, W / 2, 46);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(say, W / 2, 46);
    }
    if (s.chain.size > 1) {
      ctx.font = 'bold 22px Impact, sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      ctx.strokeText(`COMBO x${s.mult}`, W / 2, 128);
      ctx.fillStyle = '#ffd23a';
      ctx.fillText(`COMBO x${s.mult}`, W / 2, 128);
      ctx.fillRect(W / 2 - 60, 136, 120 * Math.max(0, Math.min(1, s.chainT / TRICKS.comboWindow)), 5);
    }
    ctx.textAlign = 'left';
  }

  /** what is left of what you are towing: its walls from above, and how the coupling is holding */
  private drawTrailer(ctx: CanvasRenderingContext2D, me: Car, c: Car) {
    const d = c.damage, h = me.rig.tow, y = 292 + 46, on = h && h.back.car === c ? h : null;
    const col = (p: PanelId) => (d.attached(p) ? zoneColor((1 - d.panel[p]) * 100) : 'rgba(255,255,255,0.1)');
    ctx.fillStyle = 'rgba(10,10,12,0.6)'; ctx.fillRect(10, 330, 250, 92);
    ctx.fillStyle = d.attached('roof') ? '#5a564c' : '#26262a'; ctx.fillRect(36, y + 14, 48, 62);
    for (const [p, x, yy, w, l] of [['bonnet', 36, 14, 48, 6], ['boot', 36, 70, 48, 6], ['wingL', 32, 14, 6, 30], ['doorL', 32, 46, 6, 30], ['wingR', 82, 14, 6, 30], ['doorR', 82, 46, 6, 30]] as const) { ctx.fillStyle = col(p); ctx.fillRect(x, y + yy, w, l); }
    c.wheels.forEach((_, i) => { ctx.fillStyle = d.wheelOff[i] ? '#ff3b2a' : '#111'; ctx.fillRect(i % 2 ? 90 : 24, y + 34, 6, 20); });
    ctx.strokeStyle = on ? zoneColor((1 - on.health) * 100) : '#ff3b2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(42, y + 14); ctx.lineTo(60, y + 1); ctx.lineTo(78, y + 14); ctx.stroke();
    const walls = WALLS.filter((p) => d.attached(p)).length, left = 1 - d.spilt / c.model.trailer!.aboard.length;
    bar(ctx, 112, 356, 135, (walls + +d.attached('roof')) / 7, 'CARAVAN');
    bar(ctx, 112, 382, 135, left, 'WHAT IS IN IT');
    bar(ctx, 112, 408, 135, on ? on.health : 0, on ? 'HITCH' : 'HITCH: GONE');
  }

  private drawCarPanel(ctx: CanvasRenderingContext2D, c: Car, time: number) {
    const d = c.damage;
    ctx.fillStyle = 'rgba(10,10,12,0.6)';
    ctx.fillRect(10, 10, 250, 268 + Math.max(0, [d.temp > 115, d.fire > 0, d.wheelOff.some(Boolean), d.steering < 0.5, d.sputter > 0, c.wrecked].filter(Boolean).length - 3) * 15);
    // top-down damage diagram
    const cx = 60, cy = 120, L = 150, Wd = 62;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#26262a';
    ctx.fillRect(-Wd / 2, -L / 2, Wd, L);
    const zones: [keyof typeof d.crush, number, number, number, number][] = [
      ['front', -Wd / 2, -L / 2, Wd, 26], ['rear', -Wd / 2, L / 2 - 26, Wd, 26], ['left', -Wd / 2, -L / 2 + 28, 14, L - 56], ['right', Wd / 2 - 14, -L / 2 + 28, 14, L - 56],
    ];
    for (const [z, x, y, w, h] of zones) { ctx.fillStyle = zoneColor(d.crush[z]); ctx.fillRect(x, y, w, h); }
    // wheels: FL FR RL RR, or a track down each side
    const { tracks } = c.model.monster ?? {};
    const wp = [[-Wd / 2 - 9, -L / 2 + 22], [Wd / 2 + 1, -L / 2 + 22], [-Wd / 2 - 9, L / 2 - 52], [Wd / 2 + 1, L / 2 - 52]];
    if (tracks) [-Wd / 2 - 13, Wd / 2 + 1].forEach((x, side) => {
      // each roller, lit as it is damaged
      const n = d.wheels.length / 2, h = (L + 10) / n;
      for (let k = 0; k < n; k++) { const i = k * 2 + side; ctx.fillStyle = d.wheelOff[i] ? '#ff3b2a' : zoneColor((1 - d.wheels[i]) * 100); ctx.fillRect(x, -L / 2 - 5 + k * h, 12, h - 2); }
    });
    else if (c.model.cushion && !d.wheels.length) {
      // the skirt, as full as it is
      ctx.strokeStyle = zoneColor((1 - c.rig.air.full) * 100); ctx.lineWidth = 6; ctx.strokeRect(-Wd / 2 - 6, -L / 2 - 6, Wd + 12, L + 12);
    } else wp.slice(0, d.wheels.length).forEach(([x, y], i) => {
      if (d.wheelOff[i]) {
        ctx.strokeStyle = '#ff3b2a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 8, y + 30); ctx.moveTo(x + 8, y); ctx.lineTo(x, y + 30); ctx.stroke();
      } else { ctx.fillStyle = zoneColor((1 - d.wheels[i]) * 100); ctx.fillRect(x, y, 8, 30); }
    });
    // engine + radiator markers
    const radY = d.layout === 'middle' ? 12 : d.layout === 'tail' ? (d.loadout.radiator === 'relocated' ? 20 : L / 2 - 16) : d.loadout.radiator === 'relocated' ? L / 2 - 40 : -L / 2 + 8;
    ctx.fillStyle = '#111'; ctx.fillRect(-14, radY, 28, 8);
    ctx.fillStyle = d.radiator > 0.5 ? '#5ab4ff' : '#ff4a32'; ctx.fillRect(-13, radY + 1, 26 * d.radiator, 6);
    if (d.fire > 0 && Math.sin(time * 20) > 0) { ctx.fillStyle = '#ff8a1a'; ctx.beginPath(); ctx.arc(0, d.layout === 'middle' ? 0 : L / 2 - 14, 10, 0, 6.29); ctx.fill(); }
    ctx.restore();
    // bars
    const bx = 112, bw = 135;
    bar(ctx, bx, 34, bw, d.engine, 'ENGINE');
    bar(ctx, bx, 62, bw, d.radiator, 'RADIATOR');
    bar(ctx, bx, 90, bw, d.coolant, 'COOLANT');
    bar(ctx, bx, 118, bw, d.steering, 'STEERING');
    bar(ctx, bx, 146, bw, d.fuelTank, 'FUEL TANK');
    bar(ctx, bx, 174, bw, d.chassis, 'CHASSIS');
    // temperature gauge
    const t = d.temp;
    ctx.fillStyle = '#e8e2d0';
    ctx.font = '11px "Trebuchet MS", sans-serif';
    ctx.fillText('TEMP', bx, 199);
    const tw = Math.max(0, Math.min(1, (t - 40) / 100));
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    g.addColorStop(0, '#3a8cff'); g.addColorStop(0.55, '#58d16a'); g.addColorStop(0.75, '#f2b630'); g.addColorStop(1, '#ff3b2a');
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(bx, 202, bw, 7);
    ctx.fillStyle = g; ctx.fillRect(bx, 202, bw * tw, 7);
    ctx.fillStyle = '#e8e2d0';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(t)}°C`, bx + bw, 199);
    ctx.textAlign = 'left';
    // which wheels steer, for a driver with the choice
    if (steersAllRound(c.model)) {
      const on = !c.controls.frontOnly;
      ctx.fillStyle = on ? '#58d16a' : '#f2b630';
      ctx.fillText('4-WHEEL STEER', 18, 212); ctx.fillText(on ? 'ON (C)' : 'OFF (C)', 18, 225);
    }
    // speed
    ctx.font = 'bold 30px Impact, sans-serif';
    ctx.fillStyle = '#ffd23a';
    ctx.fillText(String(Math.round(c.speed * 3.6)).padStart(3, ' '), 22, 256);
    ctx.font = '12px "Trebuchet MS", sans-serif';
    ctx.fillText('KM/H', 72, 256);
    // warnings
    const warns: string[] = [];
    if (d.temp > 115) warns.push('OVERHEATING');
    if (d.fire > 0) warns.push('ON FIRE');
    if (d.wheelOff.some(Boolean)) warns.push('WHEEL LOST');
    if (d.steering < 0.5) warns.push('STEERING BENT');
    if (d.sputter > 0) warns.push('MISFIRE');
    if (c.wrecked) warns.push('WRECKED');
    ctx.font = 'bold 13px Impact, sans-serif';
    warns.forEach((w, i) => {
      if (Math.sin(time * 9 + i) > -0.3) { ctx.fillStyle = '#ff4a32'; ctx.fillText(w, bx, 226 + i * 15); }
    });
  }
}
