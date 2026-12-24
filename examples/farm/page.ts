import { clamp, inPool, landOf } from '../../src/sim/engine';
import { BARN, BOUNDS, Farm, farmhand } from './farm';

/** The farm from above, on a plain 2D canvas. Drives itself until a key is touched */
const canvas = document.querySelector('canvas')!, g = canvas.getContext('2d')!, line = document.getElementById('line')!;
const W = BOUNDS.maxX - BOUNDS.minX, H = BOUNDS.maxY - BOUNDS.minY, FINE = 4;
let farm = new Farm(), hand = farmhand(), mine = false, message = '';
const keys = new Set<string>();

/** the land, lit from one side so that the hill shows */
const map = document.createElement('canvas');
map.width = W * FINE; map.height = H * FINE;
{
  const m = map.getContext('2d')!, img = m.createImageData(map.width, map.height), land = landOf(farm.arena), water = farm.arena.pools![0];
  for (let j = 0; j < map.height; j++) for (let i = 0; i < map.width; i++) {
    const x = BOUNDS.minX + i / FINE, y = BOUNDS.minY + j / FINE, z = land.floor(x, y), lit = 1 + (land.floor(x + 0.5, y + 0.5) - land.floor(x - 0.5, y - 0.5)) * 0.55, k = (j * map.width + i) * 4;
    const wet = z < water.level && inPool(water, x, y), stripe = Math.floor(y / 3) % 2 ? 4 : 0;
    const c = wet ? [70, 120, 150] : [112 + z * 9 + stripe, 138 + z * 5 + stripe, 66];
    for (let q = 0; q < 3; q++) img.data[k + q] = c[q] * (wet ? 1 - (water.level - z) * 0.25 : lit);
    img.data[k + 3] = 255;
  }
  m.putImageData(img, 0, 0);
}

function restart(driver: boolean) { farm = new Farm(); hand = farmhand(); mine = driver; message = ''; }
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'r') return restart(true);
  if (!/^(arrow|[wasd]$| $)/.test(k)) return;
  e.preventDefault();
  if (!mine) restart(true);
  keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const held = (...k: string[]) => (k.some((q) => keys.has(q)) ? 1 : 0);
const driven = () => ({ throttle: held('w', 'arrowup'), brake: held('s', 'arrowdown'), steer: held('d', 'arrowright') - held('a', 'arrowleft'), handbrake: !!held(' ') });

function draw() {
  const dpr = devicePixelRatio || 1;
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  // all of it if there is room, otherwise follow the tractor
  const s = Math.max(Math.min(canvas.width / W, canvas.height / H), 7 * dpr), at = farm.tractor.pos;
  const mid = (p: number, room: number, all: number) => (room >= all ? 0 : clamp(p, -(all - room) / 2, (all - room) / 2));
  g.setTransform(s, 0, 0, s, canvas.width / 2 - s * mid(at.x, canvas.width / s, W), canvas.height / 2 - s * mid(at.y, canvas.height / s, H));
  g.drawImage(map, BOUNDS.minX, BOUNDS.minY, W, H);
  g.lineWidth = 0.5; g.strokeStyle = '#5b4630';
  for (const w of farm.arena.walls) { g.beginPath(); g.moveTo(w.a.x, w.a.y); g.lineTo(w.b.x, w.b.y); g.stroke(); }
  g.fillStyle = '#7d7f7a';
  for (const p of farm.arena.posts) { g.beginPath(); g.arc(p.p.x, p.p.y, p.r, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(160,50,35,0.55)'; g.fillRect(BARN.x - BARN.r, BARN.y - BARN.r, BARN.r * 2, BARN.r * 2);
  g.fillStyle = '#fff'; g.font = '2.6px system-ui'; g.textAlign = 'center'; g.fillText('BARN', BARN.x, BARN.y - BARN.r - 1);
  const bale = (x: number, y: number) => { g.fillStyle = '#e2c25a'; g.fillRect(x - 0.45, y - 0.3, 0.9, 0.6); };
  for (const b of farm.dropped) bale(b.x, b.y);
  for (const c of farm.cars) {
    g.save(); g.translate(c.pos.x, c.pos.y); g.rotate(c.angle);
    g.fillStyle = '#222';
    c.wheels.forEach((_, i) => {
      const w = c.wheelLocal(i), pair = c.model.pairs?.[i >> 1], r = pair?.radius ?? c.model.wheelRadius, wide = pair?.width ?? 0.24;
      g.save(); g.translate(w.x, w.y); if (i < 2) g.rotate(c.steerAngle); g.fillRect(-r, -wide / 2, r * 2, wide); g.restore();
    });
    const { length: l, width: wd } = c.model, cart = c === farm.cart;
    g.fillStyle = c.color;
    if (cart) { g.fillRect(-l / 2, -wd / 2, l, wd); g.fillRect(l / 2, -0.08, 1.1, 0.16); for (let i = 0; i < farm.bales; i++) bale(-1.6 + (i % 4) * 1.05, -0.65 + Math.floor(i / 4) * 0.65); }
    else { g.fillRect(-l / 2, -wd * 0.3, l, wd * 0.6); g.fillStyle = '#dfe6df'; g.fillRect(-1.5, -0.55, 1.2, 1.1); }
    g.restore();
  }
}

let last = 0, spare = 0, rest = 0;
function frame(now: number) {
  spare = Math.min(0.1, spare + (now - last) / 1000); last = now;
  for (; spare >= 1 / 60; spare -= 1 / 60) {
    farm.tick(1 / 60, mine ? driven() : hand(farm));
    for (const e of farm.events) {
      if (e.t === 'delivered') message = `Delivered: ${e.bales} of 12 bales`;
      if (e.t === 'unhitched') message = 'The cart has come off. R to start again';
    }
    farm.events.length = 0;
    rest = farm.delivered ? rest + 1 / 60 : 0;
    if (!mine && rest > 4) restart(false);
  }
  draw();
  line.textContent = message || `${farm.bales} bales on the cart, ${Math.round(farm.tractor.speed * 3.6)} km/h. ${mine ? 'Get them to the barn. Corners shake them off. R starts again' : 'Driving itself. Arrow keys or WASD to take over'}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
