import { TYRE_OUT } from '../sim/wheels';
import { pairAt } from '../sim/data';
import { Arena, Jump, groundAt, profileOf, wallTopAt } from '../sim/arena';
import { Car } from '../sim/car';
import { PLOT, SoftGround } from '../sim/dirt';
import { rolling } from '../sim/pose';
import { PIT_HOLE } from '../sim/room';
import { Rng, Vec } from '../sim/vec';
import type { CarModel } from '../sim/data';
import { World } from '../sim/world';
import { DESERT_SKY, MOOR_SKY, buildBackdrop, settingOf } from './backdrop';
import { DIGITS, SHEET, freshStickers, paintStickers } from './livery';
import { bodyLook, buildBigTyre, buildBody, buildWheel } from './carmesh';
import { mix, rgb, RGB } from './color';
import { LEVEL, buildCliff, buildRock, buildScenery, buildTerrain, shadeTerrain } from './desert';
import { CROWD, Eye, GLOW, IDENTITY, Mat, Mesh, P3, Program, Tris, eyeAt, frame, ortho, perspective, toScreen } from './gl';
import { Pools } from './pools';
import { PICTURE, buildFittings, buildShell } from './room';
import { Scene } from './scene';
import { drawSpokes, eyesOf } from './seat';
import { drawTracks } from './tank';

const pack = Tris.pack;
/** surfaces that show tyre marks: packed dirt, and the arena floor with its painted texture */
const DIRT = -4, FLOOR = -5;
/** towards the sun; nearly overhead, so a truck's shadow sits just about under it and shows where it will land */
const SUN: P3 = [0.26, -0.2, 0.945];
const SHADOW_RES = 2048;
const SKY: RGB = [28, 32, 26];
/** the seat, m up a vehicle: mud flung at it thins out above that */
const CLEAN = 1.6;

const SOLID_VS = `
in vec3 aPos; in vec4 aCol; in vec3 aAux;
uniform mat4 uVP, uM; uniform float uTime, uCheer;
out vec3 vOwn; out vec3 vPos; out vec4 vCol; out vec3 vAux;
void main() {
  vec4 w = uM * vec4(aPos, 1.0);
  if (aAux.x == ${CROWD}.0) w.z += max(0.0, sin(uTime * 14.0 + aAux.y)) * uCheer * 0.35;
  vOwn = aPos; vPos = w.xyz; vCol = aCol; vAux = aAux;
  gl_Position = uVP * w;
}`;
/** soft ground: one square of the grid, put in its place and lifted to the heights in a texture, the same ones the wheels feel */
const DIRT_VS = `
in vec3 aPos; in vec4 aCol; in vec3 aAux;
uniform mat4 uVP; uniform sampler2D uHeights, uBase; uniform vec4 uGrid; uniform vec3 uPlot;
out vec3 vPos; out vec4 vCol; out vec3 vAux; out vec2 vCell; out vec3 vBase;
void main() {
  // squares side by side are drawn in one go
  vec2 c = clamp(aPos.xy * vec2(uPlot.z, 1.0) + uPlot.xy + vec2(gl_InstanceID * ${PLOT}, 0), vec2(0), vec2(textureSize(uHeights, 0) - 1));
  // the hill it lies on, if there is one: height and brightness, on a grid uGrid.w times as coarse
  vec2 lie = vec2(0.0, 1.0);
  if (uGrid.w > 0.0) {
    vec2 q = c / uGrid.w; ivec2 i = min(ivec2(q), textureSize(uBase, 0) - 2); vec2 f = q - vec2(i);
    vec2 a = texelFetch(uBase, i, 0).rg, b = texelFetch(uBase, i + 1, 0).rg, m = texelFetch(uBase, i + (f.x > f.y ? ivec2(1, 0) : ivec2(0, 1)), 0).rg;
    lie = f.x > f.y ? a + (m - a) * f.x + (b - m) * f.y : a + (m - a) * f.y + (b - m) * f.x;
  }
  vBase = vec3(uGrid.xy + c * uGrid.z, lie.x);
  vPos = vBase + vec3(0.0, 0.0, texelFetch(uHeights, ivec2(c), 0).r);
  vCell = c; vCol = vec4(aCol.rgb * lie.y * vec3(1.0, 0.97 + 0.03 * lie.y, 0.9 + 0.1 * lie.y), 1.0); vAux = aAux;
  gl_Position = uVP * vec4(vPos, 1.0);
}`;
const solidFs = (soft: boolean) => `
in vec3 vPos; in vec4 vCol; in vec3 vAux;
uniform sampler2D uFloor, uMarks, uDigits; uniform sampler2DShadow uShadow;
uniform mat4 uSunVP; uniform vec3 uSun, uEye, uFwd; uniform vec4 uArea; uniform float uPersp, uSoft; uniform vec4 uHaze;
${soft ? 'in vec2 vCell; in vec3 vBase; uniform sampler2D uHeights; uniform vec4 uGrid;' : `in vec3 vOwn; uniform float uMuck;
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y), mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + 1.0), f.x), f.y), f.z);
}`}
out vec4 o;
void main() {
  // each face is lit from its own slope, turned to face the viewer
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (dot(n, mix(-uFwd, uEye - vPos, uPersp)) < 0.0) n = -n;
  vec3 c = vCol.rgb;
  float k = floor(vAux.x + 0.5);
  vec2 g = (vPos.xy - uArea.xy) / uArea.zw;
  if (vAux.x >= 0.0) {
    vec4 p = texture(uDigits, vAux.xy * (vAux.z < 0.0 ? vec2(1.0) : vec2(${(DIGITS.w / SHEET.w).toFixed(6)}, ${(DIGITS.h / SHEET.h).toFixed(6)})), -0.8);
    if (vAux.z < 0.0) c = p.rgb * -vAux.z; // a sticker, in its own colours
    else {
      float ink = smoothstep(0.08, 0.5, p.r);
      if (ink < 0.05) discard;
      c = mix(vec3(vAux.z), c, ink); // over the disc behind it, so edges stay smooth
    }
  }
  else {
    if (k == ${FLOOR}.0) c *= texture(uFloor, g).rgb;
    if (k == ${PICTURE}.0) { vec4 p = texture(uFloor, vAux.yz); if (p.a < 0.5) discard; c = p.rgb; }
    else if (k <= ${DIRT}.0) { vec4 m = texture(uMarks, g); c = c * (1.0 - m.a) + m.rgb; }
    ${soft ? `
    // the sun is nearly overhead and shows no shape, so ruts are shaded as if by a low one: the side facing it catches the light
    vec2 t = 1.0 / vec2(textureSize(uHeights, 0)), q = (vCell + 0.5) * t;
    float h = texture(uHeights, q).r, e = 0.7;
    vec2 d = vec2(texture(uHeights, q + vec2(t.x * e, 0)).r - texture(uHeights, q - vec2(t.x * e, 0)).r, texture(uHeights, q + vec2(0, t.y * e)).r - texture(uHeights, q - vec2(0, t.y * e)).r) / (2.0 * e * uGrid.z);
    vec3 hill = normalize(cross(dFdx(vBase), dFdy(vBase)));
    n = normalize(hill * sign(hill.z) + vec3(-d * 0.4, 0.0));
    // turned earth is dark and damp at the bottom, and dries pale where it is heaped up
    c *= clamp(1.0 + d.x * 0.75 - d.y * 0.45, 0.5, 1.45) * mix(vec3(1.0), vec3(0.62, 0.56, 0.52), smoothstep(0.01, 0.17, -h)) * (1.0 + 0.9 * clamp(h, 0.0, 0.2));` : ''}
    if (k == ${GLOW}.0) { o = vec4(c, 1.0); return; }
  }
  ${soft ? '' : `// spattered with mud, thickest low down
  if (uMuck > 0.02) {
    float m = noise(vOwn * 2.3) * 0.55 + noise(vOwn * 7.0) * 0.3 + noise(vOwn * 19.0) * 0.15;
    c = mix(c, vec3(0.31, 0.235, 0.165) * (0.75 + 0.5 * noise(vOwn * 9.0)), 0.94 * smoothstep(0.0, 0.07, uMuck * 1.05 - m - max(0.0, vOwn.z) * ${(0.35 / CLEAN).toFixed(3)}));
  }`}
  float light = 0.66 + 0.1556 * (n.x - n.y) * (1.0 - abs(n.z)) + 0.34 * n.z;
  float facing = smoothstep(0.12, 0.4, dot(n, uSun));
  if (facing > 0.0) {
    vec3 s = (uSunVP * vec4(vPos + n * 0.05 + uSun * 0.05, 1.0)).xyz * 0.5 + 0.5;
    if (all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0)))) {
      float lit = 0.0;
      for (int i = 0; i < 4; i++) lit += texture(uShadow, s + vec3(vec2(i & 1, i >> 1) * 2.0 - 1.0, 0.0) * uSoft) * 0.25;
      light *= 1.0 - 0.34 * (1.0 - lit) * facing;
    }
  }
  // distance fades into the sky, where there is any
  o = vec4(mix(c * light, uHaze.rgb, 1.0 - exp(-uHaze.a * length(uEye - vPos))), 1.0);
}`;
/** beyond the stands: colours as they are, with no light, shadow or haze to work out */
const BEYOND_VS = `
in vec3 aPos; in vec4 aCol; uniform mat4 uVP; uniform vec2 uAt; out vec3 vCol;
void main() { vCol = aCol.rgb; gl_Position = uVP * vec4(aPos.xy + uAt, aPos.z, 1.0); }`;
const BEYOND_FS = 'in vec3 vCol; out vec4 o; void main() { o = vec4(vCol, 1.0); }';
const DEPTH_FS = 'void main() {}';
/** round puffs, sparks and floor marks: `aux` is the place on the disc (0,0 for a plain shape) and the height it fades out at */
const PUFF_VS = `
in vec3 aPos; in vec4 aCol; in vec3 aAux; uniform mat4 uVP;
out vec4 vCol; out vec3 vAux; out float vZ;
void main() { vCol = aCol; vAux = aAux; vZ = aPos.z; gl_Position = uVP * vec4(aPos, 1.0); }`;
const PUFF_FS = `
in vec4 vCol; in vec3 vAux; in float vZ; out vec4 o;
void main() {
  float a = vCol.a * (1.0 - smoothstep(0.72, 1.0, length(vAux.xy))) * smoothstep(0.0, 0.3, vZ - vAux.z);
  o = vec4(vCol.rgb * a, a);
}`;

/** how many of its cells go into one of the hill it lies on */
const ratio = (g: SoftGround) => Math.round(g.base!.cell / g.cell);

/** more than any hill goes up or down across one square of soft ground, m */
const LEDGE = 6;
/** a tank this far out of the picture has none of its tracks in it, nor their shadow, m */
const ROOMY = 7;

/** `eyes`: where its driver looks out from, if anybody is looking */
type Models = { body: Mesh; look: number; eyes?: P3 | null };

/**
 * Draws the scene in 3D with WebGL2. The simulation knows nothing about it. Its canvas sits under a clear one that
 * carries the HUD.
 */
export class Renderer extends Scene {
  /** ride along behind the truck instead of looking down from the corner */
  chase = false;
  /** with the chase camera on, look out from the driver's seat instead, in a vehicle that has the view */
  seated = false;
  /** a trial, on one car for now: what is needed of any other is a cab that looks right from inside */
  static hasSeat = (m: CarModel) => m.id === 'longhorn';
  /** seen from its driver's seat this frame. Not from a cab with no room left in it: that is the chase camera until it is repaired */
  private inSeat(c: Car) { return this.seated && this.chase && c.isPlayer && Renderer.hasSeat(c.model) && !!this.eyes(c); }
  /** they asked for the seat and there is no longer room to sit in it */
  noRoom(c: Car) { return this.works && this.seated && Renderer.hasSeat(c.model) && !this.eyes(c); }
  /** the driver's head: which way it holds up, how far it has been thrown from its place and how fast, and the speed it was last going */
  private head: { at: P3; up: P3; off: P3; rate: P3; vel: P3 } | null = null;
  /** where the driver's eyes are in the world, while the view is from the seat */
  private face: P3 = [0, 0, 0];
  /** how wide the view from the seat is, as a multiple of the usual */
  private lens = 1;
  /** where each car is drawn this frame */
  private placed = new Map<number, Mat>();
  /** somebody on foot, looking out of their own eyes, instead of either camera */
  walker: { x: number; y: number; z: number; yaw: number; pitch: number } | null = null;
  /** seen from down among it all, not from above */
  private get close() { return this.chase || !!this.walker; }
  /** how far the view has been turned from its usual place, and the chase camera tilted, rad */
  turn = 0;
  private tilt = 0;
  /** chase camera distance, as a multiple of the usual */
  private far = 1;
  /** seconds since the driver last moved the camera themselves */
  private leftAlone = 9;
  private gl!: WebGL2RenderingContext;
  private solid!: Program;
  private depth!: Program;
  private ruts!: Program;
  private heights!: WebGLTexture;
  private baseTex!: WebGLTexture;
  /** where in the ground mesh each square of rolling soft ground starts */
  private squares: number[] = [];
  private plot!: Mesh;
  /** how far up or down from its middle a square of it can reach, m */
  private rise = 0;
  private puffs!: Program;
  private backdrop!: Program;
  private pools!: Pools;
  private tris = new Tris();
  private live!: Mesh;
  private air!: Mesh;
  private world3!: Mesh;
  private groundMesh!: Mesh;
  private seats!: Mesh;
  /** what lies beyond the stands, and where in it the part starts that moves with the camera, and the clear sky */
  private beyond!: Mesh;
  private skyFrom = [0, 0];
  private seatRuns: { from: number; n: number; a: Vec; dir: Vec }[] = [];
  private models = new Map<number, Models>();
  private tyres = new Map<string, Mesh>();
  private floorTex!: WebGLTexture;
  private marksTex!: WebGLTexture;
  private marksFbo!: WebGLFramebuffer;
  private digits!: WebGLTexture;
  private sunTex!: WebGLTexture;
  private sunFbo!: WebGLFramebuffer;
  private marks: { a: Vec; b: Vec; w: number; c: RGB; alpha: number; round: boolean; cap?: boolean }[] = [];
  private area = [0, 0, 1, 1];
  private rods = new Tris();
  private heading = 0;
  /** the point the chase camera swings round, trailing the truck slightly */
  private pivot: P3 | null = null;
  /** turn and tilt as drawn, a touch behind the hand so it glides */
  private swing = [0, 0];
  private roll = 0;
  private floorZ = 1;
  private view: Mat = IDENTITY;

  constructor(hud: HTMLCanvasElement, private glCanvas: HTMLCanvasElement) {
    super(hud);
    this.init();
    // the graphics card can be taken away mid-game (sleep, driver update): stop drawing, then pick up where it was
    glCanvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = undefined!; });
    glCanvas.addEventListener('webglcontextrestored', () => { this.init(); if (this.arena) this.load(); });
    this.resize();
  }

  private init() {
    const gl = this.glCanvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return;
    this.gl = gl;
    this.models.clear();
    this.tyres.clear();
    this.solid = new Program(gl, SOLID_VS, solidFs(false));
    this.ruts = new Program(gl, DIRT_VS, solidFs(true));
    this.depth = new Program(gl, SOLID_VS, DEPTH_FS);
    this.puffs = new Program(gl, PUFF_VS, PUFF_FS);
    this.backdrop = new Program(gl, BEYOND_VS, BEYOND_FS);
    this.pools = new Pools(gl);
    [this.live, this.air, this.world3, this.groundMesh, this.seats, this.plot, this.beyond] = Array.from({ length: 7 }, () => new Mesh(gl));
    this.floorTex = gl.createTexture()!; this.marksTex = gl.createTexture()!; this.digits = gl.createTexture()!;
    this.heights = gl.createTexture()!; this.baseTex = gl.createTexture()!;
    this.marksFbo = gl.createFramebuffer()!;
    this.sunTex = gl.createTexture()!; this.sunFbo = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, this.sunTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_RES, SHADOW_RES);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.clampTex(gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sunFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sunTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.buildDigits();
  }

  /** false when the browser has no WebGL2, so nothing can be drawn */
  get works() { return !!this.gl; }

  resize() {
    super.resize();
    if (!this.glCanvas) return; // still being constructed
    const c = this.canvas, g = this.glCanvas;
    g.width = c.width; g.height = c.height; g.style.width = c.style.width; g.style.height = c.style.height;
  }

  private clampTex(min: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** the figures for numbers, with every sticker anybody has on underneath */
  private buildDigits() {
    const c = document.createElement('canvas'), gl = this.gl;
    c.width = SHEET.w; c.height = SHEET.h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    paintStickers(g);
    g.fillStyle = '#fff'; g.font = 'bold 76px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 10; i++) g.fillText(String(i), (i + 0.5) * 51.2, 43, 46);
    gl.bindTexture(gl.TEXTURE_2D, this.digits);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.clampTex(gl.LINEAR_MIPMAP_LINEAR);
  }

  setArena(arena: Arena) {
    super.setArena(arena);
    for (const m of this.models.values()) { m.body.free(); }
    this.models.clear();
    this.marks = [];
    this.resetView();
    if (this.gl) this.load();
  }

  /** put the arena on the graphics card */
  private load() {
    const gl = this.gl, arena = this.arena;
    const w = this.floor.width, h = this.floor.height;
    this.area = [this.fb.minX, this.fb.minY, w / this.res, h / this.res];
    gl.bindTexture(gl.TEXTURE_2D, this.floorTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.floor);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.clampTex(gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.bindTexture(gl.TEXTURE_2D, this.marksTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.clampTex(gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.marksFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.marksTex, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const t = this.tris, [x, y, aw, ah] = this.area;
    t.reset();
    const land = arena.terrain, sheet = (x0: number, y0: number, x1: number, y1: number, k: number) => t.quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], pack([255, 255, 255], k), FLOOR);
    this.squares = [];
    if (land instanceof SoftGround) this.loadDirt(land);
    if (land instanceof SoftGround && !land.base) {
      // the soft floor is drawn on its own, square by square; hard ground all round it
      const x1 = land.x0 + (land.nx - 1) * land.cell, y1 = land.y0 + (land.ny - 1) * land.cell;
      sheet(x, y, x + aw, land.y0, 1); sheet(x, y1, x + aw, y + ah, 1); sheet(x, land.y0, land.x0, y1, 1); sheet(x1, land.y0, x + aw, y1, 1);
    } else if (land) {
      // rolling ground in the middle, level sand round the outside of it
      const x1 = land.x0 + (land.nx - 1) * land.cell, y1 = land.y0 + (land.ny - 1) * land.cell;
      sheet(x, y, x + aw, land.y0, LEVEL); sheet(x, y1, x + aw, y + ah, LEVEL); sheet(x, land.y0, land.x0, y1, LEVEL); sheet(x1, land.y0, x + aw, y1, LEVEL);
      if (land instanceof SoftGround) { const from = t.n; this.squares = buildTerrain(t, land.base!, FLOOR, PLOT / ratio(land)).map((q) => q + from); }
      else buildTerrain(t, land, FLOOR);
    } else if (arena.room) {
      // all but the holes in it
      let from = 0;
      const { w: wide, d: deep, bays } = arena.room, { half, back, front } = PIT_HOLE;
      for (const { p } of bays.filter((b) => b.kind === 'pit')) { sheet(from, 0, p.x - half, deep, 1); sheet(p.x - half, 0, p.x + half, p.y - back, 1); sheet(p.x - half, p.y + front, p.x + half, deep, 1); from = p.x + half; }
      sheet(from, 0, wide, deep, 1);
    } else sheet(x, y, x + aw, y + ah, 1);
    this.groundMesh.set(t);
    t.reset();
    for (const { wall, pts } of this.walls) { const c = rgb(wall.color); t.prism(pts, 0, wall.height, pack(c), pack(mix(c, [255, 255, 255], 0.15))); }
    this.buildBanks(t);
    for (const p of arena.posts) if (p.kind === 'rock') buildRock(t, p.p, p.r, groundAt(arena, p.p), arena.moor, !!arena.dug); else this.buildPost(t, p.p, p.r, p.kind);
    for (const j of arena.jumps ?? []) this.buildHump(t, j);
    if (arena.desert) buildScenery(t, arena);
    if (arena.room) buildFittings(t, arena);
    this.world3.set(t);
    this.buildSeats(t);
    if (arena.room) { buildShell(t, arena, this.area); this.seatRuns = [{ from: 0, n: t.n, a: { x: 0, y: 0 }, dir: { x: 0, y: 0 } }]; }
    this.seats.set(t);
    t.reset();
    if (settingOf(arena)) this.skyFrom = buildBackdrop(t, arena, this.area);
    this.beyond.set(t);
    this.pools.load(arena);
  }

  /** heights of soft ground as a texture, and one square of its grid as a mesh, cut into the same triangles the wheels feel */
  private loadDirt(land: SoftGround) {
    const gl = this.gl, t = new Tris(), g = land.base, white = pack([255, 255, 255]);
    gl.bindTexture(gl.TEXTURE_2D, this.heights);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, land.nx, land.ny, 0, gl.RED, gl.FLOAT, land.h);
    this.clampTex(gl.LINEAR);
    land.changes();
    this.rise = g ? LEDGE : 0;
    if (g) {
      const shade = shadeTerrain(g), both = new Float32Array(g.nx * g.ny * 2);
      for (let i = 0; i < shade.length; i++) { both[i * 2] = g.h[i]; both[i * 2 + 1] = shade[i]; }
      gl.bindTexture(gl.TEXTURE_2D, this.baseTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, g.nx, g.ny, 0, gl.RG, gl.FLOAT, both);
      for (const q of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, q, gl.NEAREST);
    }
    for (let j = 0; j < PLOT; j++) for (let i = 0; i < PLOT; i++) t.quad([i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0], white, FLOOR);
    // and as two triangles, for squares nothing has touched. They reach a little under their neighbours, so that no light shows between
    const e = 0.05, E = PLOT + e;
    t.quad([-e, -e, 0], [E, -e, 0], [E, E, 0], [-e, E, 0], white, FLOOR);
    this.plot.set(t);
  }

  private drawDirt(land: SoftGround, set: (u: Record<string, WebGLUniformLocation>) => void) {
    const gl = this.gl, u = this.ruts.use(), [w, h] = land.plots, whole = 6 * PLOT * PLOT;
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.baseTex);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.heights);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, land.nx);
    for (const [i, j, n, m] of land.changes()) gl.texSubImage2D(gl.TEXTURE_2D, 0, i, j, n, m, gl.RED, gl.FLOAT, land.h, j * land.nx + i);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.activeTexture(gl.TEXTURE0);
    set(u);
    gl.uniform1i(u.uHeights, 4); gl.uniform1i(u.uBase, 5); gl.uniform4f(u.uGrid, land.x0, land.y0, land.cell, land.base ? ratio(land) : 0);
    const side = PLOT * land.cell, seen = (i: number, j: number) => {
      const x = land.x0 + (i + 0.5) * side, y = land.y0 + (j + 0.5) * side;
      return this.inView(x, y, land.laid(x, y), this.rise + side);
    };
    for (let j = 0; j < h; j++) for (let i = 0; i < w;) {
      const mark = land.worked[j * w + i];
      let n = 1;
      if (mark) {
        // as many as there are in a row that are in the picture
        if (!seen(i, j)) { i++; continue; }
        while (i + n < w && land.worked[j * w + i + n] && seen(i + n, j)) n++;
        gl.uniform3f(u.uPlot, i * PLOT, j * PLOT, 1);
        this.plot.draw(0, whole, n);
        i += n;
        continue;
      }
      // a row of untouched squares is one flat strip
      while (i + n < w && !land.worked[j * w + i + n]) n++;
      gl.uniform3f(u.uPlot, i * PLOT, j * PLOT, n);
      // (on a hill, the untouched ones have been drawn with it)
      if (!land.base) this.plot.draw(whole, 6);
      i += n;
    }
  }

  /** the tops of walls trucks can land on: packed dirt behind the fence, or all over an island */
  private buildBanks(t: Tris) {
    const dirt = pack(mix(rgb(this.arena.floorColor), [255, 236, 200], 0.1));
    for (const w of this.arena.tops ?? []) {
      if (w.sheer) continue;
      const n = w.poly.length, z = w.height;
      const area = w.poly.reduce((s, p, i) => { const q = w.poly[(i + 1) % n]; return s + p.x * q.y - q.x * p.y; }, 0);
      if (!w.bank) { t.fan(w.poly.map((p) => [p.x, p.y, z - 0.02]), dirt, DIRT); continue; }
      // corners cut square between the two sides that meet there
      const back = (i: number, d: number) => {
        const o = w.poly[(i + n - 1) % n], p = w.poly[i % n], q = w.poly[(i + 1) % n], s = Math.sign(area);
        const l1 = Math.hypot(p.x - o.x, p.y - o.y), l2 = Math.hypot(q.x - p.x, q.y - p.y);
        const ax = (s * (p.y - o.y)) / l1, ay = (-s * (p.x - o.x)) / l1, bx = (s * (q.y - p.y)) / l2, by = (-s * (q.x - p.x)) / l2, k = d / (1 + ax * bx + ay * by);
        return [p.x + (ax + bx) * k, p.y + (ay + by) * k, z - 0.02];
      };
      for (let i = 0; i < n; i++) t.quad(back(i, 0.6), back(i + 1, 0.6), back(i + 1, w.bank + 0.9), back(i, w.bank + 0.9), dirt, DIRT);
    }
  }

  private buildPost(t: Tris, p: Vec, r: number, kind: 'tyres' | 'pillar') {
    const oct = (rad: number) => Array.from({ length: 8 }, (_, i) => ({ x: p.x + Math.cos((i / 8) * 6.283) * rad, y: p.y + Math.sin((i / 8) * 6.283) * rad }));
    if (kind === 'tyres') {
      for (let i = 0; i < 4; i++) t.prism(oct(r), i * 0.28, i * 0.28 + 0.26, pack([28, 28, 30]), pack([45, 45, 48]));
      t.fan(oct(r * 0.5).map((q) => [q.x, q.y, 1.11]), pack([17, 17, 17]));
    } else {
      t.prism(oct(r), 0, 2.2, pack([170, 165, 155]), pack([200, 195, 185]));
      t.prism(oct(r * 1.02), 1.2, 1.6, pack([200, 160, 20]), pack([220, 180, 30]));
    }
  }

  /** a dirt hump with every side on it: run-up, crest, landing slope, and banked or sheer flanks */
  private buildHump(t: Tris, j: Jump) {
    const pr = profileOf(j), hw = j.width / 2, k = j.side, dirt = rgb(this.arena.floorColor);
    const at = (s: number, u: number, z: number): P3 => Scene.onHump(j, s, u, z);
    const topCol = mix(dirt, [255, 236, 200], k ? 0.12 : 0.26), top = pack(topCol), side = pack(mix(dirt, [40, 26, 14], 0.16)), wall = pack(mix(dirt, [0, 0, 0], 0.1));
    const track = pack(mix(topCol, [50, 34, 20], 0.22)), two = (j.flat ?? 0) > 0 && j.down > j.up * 0.6;
    for (let i = 0; i < pr.length - 1; i++) {
      const [s0, z0] = pr[i], [s1, z1] = pr[i + 1], up = 0.012;
      t.quad(at(s0, -hw, z0), at(s1, -hw, z1), at(s1, hw, z1), at(s0, hw, z0), top, DIRT);
      for (const e of [-1, 1]) {
        if (k) t.quad(at(s0, e * hw, z0), at(s1, e * hw, z1), at(s1, e * (hw + z1 / k), 0), at(s0, e * (hw + z0 / k), 0), side, DIRT);
        else t.quad(at(s0, e * hw, 0), at(s0, e * hw, z0), at(s1, e * hw, z1), at(s1, e * hw, 0), wall);
      }
      const strip = (u0: number, u1: number, a: number, b: number, lift: number, col: number, kind = DIRT) => {
        const z = (u: number) => z0 + (z1 - z0) * u + lift, s = (u: number) => s0 + (s1 - s0) * u;
        t.quad(at(s(u0), a, z(u0)), at(s(u1), a, z(u1)), at(s(u1), b, z(u1)), at(s(u0), b, z(u0)), col, kind);
      };
      // packed tracks where trucks have run up it, and hazard stripes along each lip that gets launched from
      // (never wider than the ramp itself: what is drawn has to be what is solid)
      const lane = Math.min(1.2, hw * 0.6), half = Math.min(0.5, hw * 0.3);
      for (const u of [-lane, lane]) strip(0, 1, u - half, u + half, up, track);
      const lips: [number, number][] = [];
      if (s1 === 0) lips.push([1 - Math.min(0.9, 0.9 / (s1 - s0)), 1]);
      if (two && s0 === j.flat) lips.push([0, 0.9 / j.down]);
      for (const [u0, u1] of lips) for (let q = 0; q < 10; q++) strip(u0, u1, -hw + (q / 10) * j.width, -hw + ((q + 1) / 10) * j.width, up * 2, pack(q % 2 ? [30, 28, 26] : [235, 190, 40]));
    }
  }

  /** seating all the way round; whichever stands are between the camera and the action are left out as it moves */
  private buildSeats(t: Tris) {
    t.reset();
    this.seatRuns = [];
    const walls = this.arena.walls.filter((w) => w.outer), rng = new Rng(99);
    const same = (p: Vec, q: Vec) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01;
    const shirts = ['#d8d2c4', '#c33333', '#3366cc', '#eecc33', '#33aa33', '#222222', '#ff8800', '#aa44cc', '#eeeeee'].map((s) => rgb(s));
    const bank = this.arena.tops?.find((w) => w.bank), deep = bank?.bank ?? 0;
    const side = pack(rgb('#5d5f66')), top = pack(rgb('#74767d')), skin = pack([217, 179, 140]);
    for (const w of walls) {
      const from = t.n, before = walls.find((o) => o !== w && same(o.b, w.a)), after = walls.find((o) => o !== w && same(o.a, w.b));
      /** the corner `d` metres back from the fence, meeting the next stand's */
      const back = (p: Vec, o: typeof w | undefined, d: number) => {
        const k = o ? d / Math.max(0.3, 1 + w.n.x * o.n.x + w.n.y * o.n.y) : d;
        return { x: p.x - (w.n.x + (o ? o.n.x : 0)) * k, y: p.y - (w.n.y + (o ? o.n.y : 0)) * k };
      };
      if (this.arena.desert) {
        const a = (d: number) => back(w.a, before, d), b = (d: number) => back(w.b, after, d);
        buildCliff(t, (d, u) => { const p = a(d), q = b(d); return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }; }, Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), bank!.height, deep, this.arena.moor, !!this.arena.dug);
        this.seatRuns.push({ from, n: t.n - from, a: w.a, dir: w.n });
        continue;
      }
      for (let tier = 0; tier < (this.arena.tiers ?? 4); tier++) {
        const d = (deep ? deep + 0.9 : 2.2) + tier * 2.4, z = (deep ? bank!.height + 0.6 : 0.9) + tier * 0.9;
        const pts = [back(w.a, before, d), back(w.b, after, d), back(w.b, after, d + 2.4), back(w.a, before, d + 2.4)];
        t.prism(pts, 0, z, side, top);
        const count = Math.floor(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) * 1.3);
        for (let i = 0; i < count; i++) {
          if (rng.next() < 0.25) continue;
          const u = rng.next(), dd = d + 0.5 + rng.next() * 1.4, a = back(w.a, before, dd), b = back(w.b, after, dd);
          const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, ph = rng.next() * 6.28;
          const lump = (r: number, z0: number, z1: number, col: number) => {
            const p = [[-r, -r], [r, -r], [r, r], [-r, r]], lo = p.map((q) => [x + q[0], y + q[1], z + z0]), hi = p.map((q) => [x + q[0], y + q[1], z + z1]);
            for (let q = 0; q < 4; q++) t.quad(lo[q], lo[(q + 1) % 4], hi[(q + 1) % 4], hi[q], col, CROWD, ph);
            t.quad(hi[0], hi[1], hi[2], hi[3], col, CROWD, ph);
          };
          lump(0.18, 0, 0.55, pack(rng.pick(shirts)));
          lump(0.12, 0.55, 0.82, skin);
        }
      }
      if (deep) {
        // the catch fence: posts leaning in at the top, strung with wire
        const steel = pack([128, 132, 138]), wire = pack([92, 96, 104]), z = bank!.height, H = 3.6;
        const a = back(w.a, before, deep), b = back(w.b, after, deep), n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 4));
        const at = (u: number, up: number, lean = 0): P3 => [a.x + (b.x - a.x) * u + w.n.x * lean, a.y + (b.y - a.y) * u + w.n.y * lean, z + up];
        for (let i = 0; i < n; i++) { t.rod(at(i / n, 0), at(i / n, H), 0.12, steel); t.rod(at(i / n, H), at(i / n, H + 0.7, 0.7), 0.1, steel); }
        for (let up = 0.45; up <= H; up += 0.45) t.rod(at(0, up), at(1, up), 0.035, wire);
        t.rod(at(0, H + 0.7, 0.7), at(1, H + 0.7, 0.7), 0.05, wire);
      }
      this.seatRuns.push({ from, n: t.n - from, a: w.a, dir: w.n });
    }
  }

  // --- marks on the ground: gathered up here, then laid in one go on a layer that covers floor and ramps alike ---
  protected skid(a: Vec, b: Vec, width: number, c: RGB, alpha: number) {
    this.marks.push({ a, b, w: width, c, alpha, round: false, cap: true });
  }
  protected blot(p: Vec, r: number, c: RGB, alpha: number) {
    this.marks.push({ a: { ...p }, b: { ...p }, w: r * 2, c, alpha, round: true });
  }
  protected chip(p: Vec, size: number, c: RGB) {
    this.marks.push({ a: { x: p.x - size / 2, y: p.y }, b: { x: p.x + size / 2, y: p.y }, w: size * 0.7, c: mix(c, [0, 0, 0], 0.3), alpha: 0.8, round: false });
  }

  private layMarks() {
    if (!this.marks.length) return;
    const gl = this.gl, t = this.tris, [x, y, w, h] = this.area;
    t.reset();
    for (const m of this.marks) {
      const l = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y), r = (m.w / 2) * (m.cap ? 1.16 : 1), col = pack(m.c, 1, m.alpha);
      const ux = l > 1e-4 ? ((m.b.x - m.a.x) / l) * r : r, uy = l > 1e-4 ? ((m.b.y - m.a.y) / l) * r : 0, e = m.round || m.cap ? 1 : 0, disc = m.round ? 1 : 0;
      const p = [[m.a.x - ux * e - uy, m.a.y - uy * e + ux], [m.b.x + ux * e - uy, m.b.y + uy * e + ux], [m.b.x + ux * e + uy, m.b.y + uy * e - ux], [m.a.x - ux * e + uy, m.a.y - uy * e - ux]];
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
      for (const k of [0, 1, 2, 0, 2, 3]) t.vert([p[k][0], p[k][1], 0], col, c[k][0] * disc, c[k][1] * e, -99);
    }
    this.marks = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.marksFbo);
    gl.viewport(0, 0, this.floor.width, this.floor.height);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(this.puffs.use().uVP, false, new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, 0, 0, -1 - (2 * x) / w, -1 - (2 * y) / h, 0, 1]));
    this.air.set(t).draw();
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  protected bar(a: P3, b: P3, c: RGB, width: number) { this.rods.rod(a, b, width, pack(c)); }

  /** how much of its weight is on its wheels, 0 to 1. Eased, so what is drawn never jumps as a wheel leaves the ground */
  private sat(c: Car) {
    const rig = c.rig, over = (x: number, y: number) => rig.near.blocks.some((b) => b.top(x, y) > 0), { F, Y, p } = rig.body, l = c.halfL, w = c.halfW;
    // only on open ground: beside or astride something solid, a bigger lean would put the bodywork through it
    const clear = ![[l, w], [l, -w], [-l, w], [-l, -w], [0, w], [0, -w], [0, 0]].some(([x, y]) => over(p[0] + F[0] * x + Y[0] * y, p[1] + F[1] * x + Y[1] * y));
    const now = rig.gear.down > rig.gear.spec.axles.length && clear ? 1 : 0, was = this.seat.get(c.id) ?? now, v = was + (now - was) * 0.12;
    this.seat.set(c.id, v);
    return v;
  }
  private seat = new Map<number, number>();

  /** where the car's own axes point: x forward, y right, z up from the ground it stands on */
  private place(c: Car): Mat {
    let at = this.placed.get(c.id);
    if (!at) this.placed.set(c.id, at = this.stand(c));
    return at;
  }
  private stand(c: Car): Mat {
    const { F, Y, Z, p } = c.rig.body, H = c.handling.cgHeight;
    if (c.truck) return frame(F, Y, Z, p.map((q, k) => q - Z[k] * H));
    // a trailer is drawn just as it is, or its coupling would not meet the ball
    if (c.model.trailer) return frame(F, Y, Z, p.map((q, k) => q - Z[k] * H));
    // the lean on its springs is drawn larger than life, as it always has been. Slopes and rolls are drawn as they are
    const [l, r, rl, rr] = c.rig.gear.comp, down = this.sat(c) * (Scene.ROLL_VIS - 1);
    const nose = ((rl + rr - l - r) / 2 / c.handling.wheelbase) * down, tip = ((l + rl - r - rr) / 2 / (c.model.width - 0.44)) * down, h = c.model.wheelRadius;
    const sp = Math.sin(nose), cp = Math.cos(nose), sr = Math.sin(tip), cr = Math.cos(tip);
    const on = (x: number, y: number, q: number) => [0, 1, 2].map((k) => F[k] * x + Y[k] * y + Z[k] * q);
    const up = on(-cr * sp, -sr, cr * cp);
    return frame(on(cp, 0, sp), on(-sr * sp, cr, sr * cp), up, [0, 1, 2].map((k) => p[k] + Z[k] * (h - H) - up[k] * h));
  }

  private modelOf(c: Car): Models {
    let m = this.models.get(c.id);
    if (!m) this.models.set(c.id, m = { body: new Mesh(this.gl), look: NaN });
    const look = bodyLook(c), t = this.tris;
    if (look !== m.look) { m.look = look; t.reset(); buildBody(t, c); m.body.set(t); m.eyes = undefined; if (freshStickers()) this.buildDigits(); }
    return m;
  }

  /** where its driver looks out from, found again whenever its shape has changed */
  private eyes(c: Car): P3 | null {
    const m = this.modelOf(c), t = this.tris;
    if (m.eyes === undefined) { t.reset(); buildBody(t, c); m.eyes = eyesOf(c, t); }
    return m.eyes;
  }

  private tyre(c: Car, smear: number, axle: number) {
    const s = Math.round(smear * 6) / 6, key = `${c.color}|${c.wrecked}|${s}|${c.model.id}|${axle}`;
    let m = this.tyres.get(key);
    if (!m) { this.tris.reset(); buildBigTyre(this.tris, c, s, axle); this.tyres.set(key, m = new Mesh(this.gl).set(this.tris)); }
    return m;
  }

  private wheel(c: Car, axle: number) {
    const key = `${c.wrecked}|${pairAt(c.model, axle).radius}`;
    let m = this.tyres.get(key);
    if (!m) { this.tris.reset(); buildWheel(this.tris, c, axle); this.tyres.set(key, m = new Mesh(this.gl).set(this.tris)); }
    return m;
  }

  /** everything solid that moves on its own, as model and place pairs; loose bits go straight into `live` */
  private collect(world: World, dt: number) {
    const out: { m: Mesh; at: Mat; muck?: number }[] = [], bits = this.rods;
    bits.reset();
    const seen = new Set<number>();
    for (const c of world.cars) {
      seen.add(c.id);
      const m = this.modelOf(c), at = this.place(c), muck = this.muck.get(c.id) ?? 0;
      out.push({ m: m.body, at, muck });
      if (!c.truck) {
        const { body, gear } = c.rig, { F, Y, Z } = body;
        if (this.inSeat(c)) drawSpokes(bits, c, (x, y, z) => [0, 1, 2].map((k) => at[k] * x + at[4 + k] * y + at[8 + k] * z + at[12 + k]));
        gear.spec.axles.forEach((ax, k) => [0, 1].forEach((side) => {
          const i = k * 2 + side, s = side ? 1 : -1, sh = c.damage.wheelShift[i];
          if (c.damage.wheelOff[i]) return;
          const o = body.out(ax.x + sh.x, s * (ax.y + ax.out) + sh.y, ax.radius - c.handling.cgHeight + gear.comp[i]);
          const ca = Math.cos(gear.steered[i]), sa = Math.sin(gear.steered[i]), sc = Math.cos(gear.turned[i]), ss = Math.sin(gear.turned[i]);
          const f = F.map((q, j) => q * ca + Y[j] * sa), y = Y.map((q, j) => q * ca - F[j] * sa);
          out.push({ m: this.wheel(c, k), at: frame(f.map((q, j) => q * sc - Z[j] * ss), y, f.map((q, j) => q * ss + Z[j] * sc), o.map((q, j) => q + body.p[j])), muck });
        }));
        continue;
      }
      if (c.model.monster!.tracks) { if (this.inView(c.pos.x, c.pos.y, c.z, ROOMY)) drawTracks(bits, c, at); continue; }
      const W = (x: number, y: number, z: number) => [0, 1, 2].map((k) => at[k] * x + at[4 + k] * y + at[8 + k] * z + at[12 + k]);
      const axles = c.model.monster!.light ? this.hubs(c, W) : this.axles(c, W);
      this.undercarriage(c, W, axles);
      const rate = this.rigs.get(c.id)!.rate;
      for (let i = 0; i < 4; i++) {
        const ax = axles.length > 2 ? axles[i] : axles[i >> 1], a = c.rig.gear.steered[i], ca = Math.cos(a), sa = Math.sin(a), wy = pairAt(c.model, i >> 1).y * (i % 2 ? 1 : -1);
        const F = ax.F.map((q, k) => q * ca + ax.L[k] * sa), L = ax.L.map((q, k) => q * ca - ax.F[k] * sa);
        const turn = c.rig.gear.turned[i], sc = Math.cos(turn), ss = Math.sin(turn);
        out.push({ m: this.tyre(c, Math.max(0, Math.min(1, (rate[i] - 6) / 6)), i >> 1), at: frame(F.map((q, k) => q * sc - ax.U[k] * ss), L, F.map((q, k) => q * ss + ax.U[k] * sc), ax.o.map((q, k) => q + ax.L[k] * wy)), muck });
      }
    }
    for (const [id, m] of this.models) if (!seen.has(id)) { m.body.free(); this.models.delete(id); }

    const lift = (p: Vec) => Math.max(groundAt(this.arena, p), wallTopAt(this.arena, p));
    for (const w of this.loose) {
      this.updateLoose(w, dt);
      const c = Math.cos(w.ang), s = Math.sin(w.ang), O = [w.x, w.y, w.z + 0.35 + lift(w)];
      const ring = (y: number, r: number) => Array.from({ length: 12 }, (_, k) => { const a = k * 0.5236; return [O[0] + c * Math.cos(a) * r - s * y, O[1] + s * Math.cos(a) * r + c * y, O[2] + Math.sin(a) * r]; });
      bits.loft(ring(-0.14, 0.35), ring(0.14, 0.35), () => pack([26, 26, 28]));
      for (const e of [-1, 1]) { bits.fan(ring(e * 0.14, 0.35), pack([36, 36, 38])); bits.fan(ring(e * 0.15, 0.2), pack([150, 150, 155])); }
    }
    for (const p of this.panels) {
      this.updatePanel(p, dt);
      const c = Math.cos(p.ang), s = Math.sin(p.ang), fc = Math.cos(p.flip), fl = Math.sin(p.flip), g = lift(p) + p.z + Math.abs((p.l / 2) * fl);
      // a thin sheet, tumbling end over end
      bits.box((x, y, z) => { const a = x * fc - z * fl; return [p.x + a * c - y * s, p.y + a * s + y * c, g + x * fl + z * fc]; }, -p.l / 2, p.l / 2, -p.w / 2, p.w / 2, 0, p.h ?? 0.05, pack(p.col));
      if (p.band) bits.box((x, y, z) => { const a = x * fc - z * fl; return [p.x + a * c - y * s, p.y + a * s + y * c, g + x * fl + z * fc]; }, -p.l * 0.3, -p.l * 0.2, -p.w / 2, p.w / 2, -0.01, 0.06, pack(p.band));
    }
    // chips and clods, but not the ones that would fill the driver's whole view
    const inFace = (x: number, y: number, z: number) => !!this.head && Math.hypot(x - this.face[0], y - this.face[1], z - this.face[2]) < 0.7;
    for (const p of this.parts) if (p.k === 'debris' || p.k === 'glass') {
      const s = p.size / 2, z = p.z + 0.015 + lift(p), a = p.vx * 7 + p.vy * 3, q = p.z > 0.02 ? Math.sin(a + p.z * 6) * s : 0;
      if (inFace(p.x, p.y, z)) continue;
      bits.quad([p.x - s, p.y - s * 0.7, z + s + q], [p.x + s, p.y - s * 0.7, z + s - q], [p.x + s, p.y + s * 0.7, z + s - q], [p.x - s, p.y + s * 0.7, z + s + q], pack(p.c));
      if (p.z <= 0.02) for (let k = 1; k <= 6; k++) bits.f[(bits.n - k) * 7 + 2] = z;
    }
    for (const p of this.parts) if (p.k === 'clod' && !inFace(p.x, p.y, p.z)) {
      const s = p.size / 2, a = p.life * 9 + p.size * 40, c = Math.cos(a) * s, d = Math.sin(a) * s, col = pack(p.c), low = pack(p.c, 0.6), P = (x: number, y: number, z: number) => [p.x + x, p.y + y, p.z + z];
      const top = P(d * 0.5, 0, s * 1.2), end = P(-d * 0.5, 0, -s * 1.2), ring = [P(c, d, 0), P(-d, c, d * 0.4), P(-c, -d, 0), P(d, -c, -d * 0.4)];
      for (let i = 0; i < 4; i++) { bits.tri(top, ring[i], ring[(i + 1) % 4], col); bits.tri(end, ring[i], ring[(i + 1) % 4], low); }
    }
    if (bits.n) out.push({ m: this.live.set(bits), at: IDENTITY });
    return out;
  }

  private drawPuffs(eye: Eye) {
    const t = this.tris;
    t.reset();
    const R = eye.right, U = eye.up;
    for (const p of this.parts) {
      const k = Math.max(0, p.life / p.max);
      if (p.k === 'debris' || p.k === 'glass' || p.k === 'clod') continue;
      const g = Math.max(groundAt(this.arena, p), wallTopAt(this.arena, p)), at = [p.x, p.y, Math.max(p.z, g)];
      if (p.k === 'spark') {
        // a short streak along the way it is flying, turned flat to the viewer
        const v = [p.vx * 0.03, p.vy * 0.03, p.vz * 0.03], a = v[0] * R[0] + v[1] * R[1] + v[2] * R[2], b = v[0] * U[0] + v[1] * U[1] + v[2] * U[2], l = Math.hypot(a, b) || 1;
        const side = [0, 1, 2].map((q) => ((U[q] * a - R[q] * b) / l) * 0.035), end = at.map((q, i) => q - v[i]), col = pack([255, 180 + 70 * k, 60 + 120 * k], 1, k);
        const c = [at.map((q, i) => q + side[i]), at.map((q, i) => q - side[i]), end.map((q, i) => q - side[i]), end.map((q, i) => q + side[i])];
        for (const i of [0, 1, 2, 0, 2, 3]) t.vert(c[i], col, 0, 0, -99);
        continue;
      }
      if (p.k === 'spray' || p.k === 'drop') {
        // thrown water: torn into streaks the way it is going, thinning as it spreads
        const long = p.k === 'spray' ? 0.035 : 0.022, a = p.vx * R[0] + p.vy * R[1] + p.vz * R[2], b = p.vx * U[0] + p.vy * U[1] + p.vz * U[2], l = Math.hypot(a, b) || 1, w = p.size * (p.k === 'drop' ? 0.35 : 0.5), h = w + l * long;
        const col = pack(p.c, 1, p.k === 'spray' ? 0.34 * Math.min(1, k * 1.5) : 0.7), e = [0, 1, 2].map((q) => ((R[q] * a + U[q] * b) / l) * h), d = [0, 1, 2].map((q) => ((U[q] * a - R[q] * b) / l) * w);
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const i of [0, 1, 2, 0, 2, 3]) t.vert(at.map((q, j) => q + e[j] * c[i][0] + d[j] * c[i][1]), col, c[i][0], c[i][1], p.k === 'drop' ? -99 : g);
        continue;
      }
      // nothing thick right in front of the driver's eyes
      const near = this.head ? Math.max(0, Math.min(1, (Math.hypot(at[0] - eye.p[0], at[1] - eye.p[1], at[2] - eye.p[2]) - 1) / 2.5)) : 1;
      const alpha = near * (p.k === 'steam' ? 0.45 * k : p.k === 'dust' ? 0.3 * k : p.k === 'fire' ? 0.85 * k : 0.55 * k);
      const col = pack(p.k === 'fire' ? [255, 120 + 120 * k, 30] : p.c, 1, alpha), r = p.size * 0.55;
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const i of [0, 1, 2, 0, 2, 3]) t.vert(at.map((q, a) => q + (R[a] * c[i][0] + U[a] * c[i][1]) * r), col, c[i][0], c[i][1], g);
    }
    if (!t.n) return;
    const gl = this.gl;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniformMatrix4fv(this.puffs.use().uVP, false, this.view);
    this.air.set(t).draw();
    gl.depthMask(true); gl.disable(gl.BLEND);
  }

  /** could anything within `r` of a point be in the picture? For leaving out what cannot */
  private inView(x: number, y: number, z: number, r: number) {
    const m = this.view, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    for (let k = 0; k < 2; k++) {
      const q = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
      for (let s = -1; s < 2; s += 2) if (w + s * q < -r * Math.hypot(m[3] + s * m[k], m[7] + s * m[4 + k], m[11] + s * m[8 + k])) return false;
    }
    return true;
  }

  /** where something in the world is on the page as last drawn, px, or null if it is behind the camera */
  onPage(p: P3) { const q = toScreen(this.view, p); return q && { x: ((q.x + 1) / 2) * this.W, y: ((1 - q.y) / 2) * this.H }; }

  resetView() {
    this.pivot = null;
    this.head = null;
    this.train = 0;
    this.turn = this.tilt = 0;
    this.swing = [0, 0];
    this.leftAlone = 9;
  }

  /** the driver moving the camera: rad round, rad up */
  steerView(round: number, up: number) {
    if (!round && !up) return;
    this.turn += round;
    // from skimming the dirt to nearly overhead
    if (this.chase) this.tilt = Math.max(this.head ? -0.6 : -0.28, Math.min(this.head ? 0.6 : 0.95, this.tilt + up));
    // a neck only goes so far
    if (this.head) this.turn = Math.max(-2.7, Math.min(2.7, this.turn));
    this.leftAlone = 0;
  }
  /** more than 1 is further away */
  zoomView(k: number) {
    if (this.head) this.lens = Math.max(0.7, Math.min(1.3, this.lens * k));
    else if (this.chase) this.far = Math.max(0.65, Math.min(2.6, this.far * k));
    else this.zoomMul = Math.max(0.45, Math.min(2.2, this.zoomMul / k));
  }

  /** out from the driver's seat: fixed to the car as it is drawn, with a neck in between that takes the edge off */
  private fromSeat(c: Car, dt: number): Eye {
    const at = this.place(c), F = [at[0], at[1], at[2]], Z = [at[8], at[9], at[10]], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (v: P3) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((q) => q / l); }, vel = [c.vel.x, c.vel.y, c.vz], seat = this.eyes(c)!;
    const h = (this.head ??= { at: seat, up: Z, off: [0, 0, 0], rate: [0, 0, 0], vel });
    const e = h.at = h.at.map((q, i) => q + (seat[i] - q) * (1 - Math.exp(-dt * 25)));
    // people hold their head a bit nearer level than the car, as long as it is the right way up, and it follows a moment late. Never far off, or the cab would swing about
    const level = 0.3 * Math.max(0, Z[2]), want = unit([Z[0], Z[1], Z[2] + level]), k = 1 - Math.exp(-dt * 12);
    let up = unit(h.up.map((q, i) => q + (want[i] - q) * k));
    const off = Math.acos(Math.max(-1, Math.min(1, dot(up, Z)))), most = 0.12;
    if (off > most) { const s = Math.sin(off), a = Math.sin(off - most) / s, b = Math.sin(most) / s; up = s > 0.05 ? unit([0, 1, 2].map((i) => Z[i] * a + up[i] * b)) : Z; }
    h.up = up;
    // a hit throws it the other way, and the neck brings it back
    if (dt > 0) {
      const n = Math.ceil(dt * 120), s = dt / n;
      const kick = vel.map((q, i) => (h.vel[i] - q) * 0.16);
      if (Math.hypot(...kick) < 5) h.rate = h.rate.map((q, i) => q + kick[i]);
      h.vel = vel;
      for (let i = 0; i < n; i++) { h.rate = h.rate.map((q, j) => (q - h.off[j] * 190 * s) * Math.exp(-17 * s)); h.off = h.off.map((q, j) => q + h.rate[j] * s); }
      const far = Math.hypot(...h.off), reach = 0.05;
      if (far > reach) h.off = h.off.map((q) => (q * reach) / far);
    }
    // (y is to the right on this floor, so this cross product is the other way about from the usual)
    const fwd = unit(F.map((q, i) => q - up[i] * dot(F, up))), side = [up[1] * fwd[2] - up[2] * fwd[1], up[2] * fwd[0] - up[0] * fwd[2], up[0] * fwd[1] - up[1] * fwd[0]];
    const ca = Math.cos(this.swing[0]), sa = Math.sin(this.swing[0]), ct = Math.cos(this.swing[1]), st = Math.sin(this.swing[1]);
    const flat = fwd.map((q, i) => q * ca + side[i] * sa), p = [0, 1, 2].map((i) => at[i] * e[0] + at[4 + i] * e[1] + at[8 + i] * e[2] + at[12 + i] + h.off[i]);
    // on its roof with the cab folded, it is still above ground
    p[2] = Math.max(p[2], groundAt(this.arena, { x: p[0], y: p[1] }) + 0.1);
    this.face = p;
    return { p, right: side.map((q, i) => q * ca - fwd[i] * sa), up: up.map((q, i) => q * ct + flat[i] * st), fwd: flat.map((q, i) => q * ct - up[i] * st) };
  }

  /** put the camera in place; returns it, and the patch of ground it is mostly looking at */
  /** m further back it stands to get what is being towed in as well */
  private train = 0;

  private look(c: Car, cars: Car[], dt: number): { eye: Eye; mid: P3; reach: number } {
    const { W, H, zm } = this, jolt = () => ((Math.random() - 0.5) * this.shake) / zm, on = this.walker, room = this.arena.room;
    if (on) {
      const k = Math.cos(on.pitch), eye = eyeAt([on.x, on.y, on.z], [Math.cos(on.yaw) * k, Math.sin(on.yaw) * k, Math.sin(on.pitch)]), tan = Math.max(0.55, (0.8 * H) / W);
      this.view = perspective(eye, (tan * W) / H, tan, 0.08, 120);
      return { eye, mid: room ? [room.w / 2, room.d / 2, 0] : eye.p, reach: room ? Math.hypot(room.w, room.d) / 2 + 1 : 20 };
    }
    if (!this.chase) {
      // looking down from the corner, 30 degrees up, no perspective
      const a = Math.PI / 4 + this.turn, h = Math.cos(Math.PI / 6), f = [-Math.cos(a) * h, -Math.sin(a) * h, -0.5];
      const eye = eyeAt([0, 0, 0], f), sx = jolt(), sy = jolt(), z = this.cam.z;
      eye.p = [0, 1, 2].map((k) => [this.cam.x, this.cam.y, z][k] - eye.fwd[k] * 200 + eye.right[k] * sx + eye.up[k] * sy);
      const hw = W / 2 / zm, hh = H / 2 / zm;
      this.view = ortho(eye, hw, hh, 1, 420);
      return { eye, mid: [this.cam.x, this.cam.y, z], reach: Math.hypot(hw, hh * 2) + 3 };
    }
    // Behind the truck, swinging round after it. Upside down its own heading means nothing, so follow the way it is
    // travelling, and only gently; stopped, stay put.
    const v = c.vel, over = rolling(c), going = Math.atan2(v.y, v.x);
    const near = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
    if (!this.pivot) { this.pivot = [c.pos.x, c.pos.y, c.z]; this.heading = c.angle; }
    // sliding or rolling backwards is no reason to spin round to the front
    const want = !over ? c.angle : c.speed > 5 && Math.abs(near(going - this.heading)) < 1.9 ? going : this.heading;
    this.heading += near(want - this.heading) * (1 - Math.exp(-dt * (over ? 1.2 : 3)));
    // a moment after the mouse goes still, and once moving, ease back to the usual place
    this.leftAlone += dt;
    if (this.leftAlone > 1.6 && c.speed > 3) {
      const k = Math.exp(-dt * 1.8 * Math.min(1, this.leftAlone - 1.6));
      this.turn = near(this.turn) * k; this.tilt *= k;
    }
    const glide = 1 - Math.exp(-dt * 20);
    this.swing[0] += near(this.turn - this.swing[0]) * glide; this.swing[1] += (this.tilt - this.swing[1]) * glide;
    if (this.inSeat(c)) {
      // (the chase camera is ready behind it, for when this one is left)
      this.pivot = [c.pos.x, c.pos.y, c.z]; this.heading = c.angle;
      const eye = this.fromSeat(c, dt), tan = 0.62 * this.lens, a = c.angle + this.swing[0];
      this.view = perspective(eye, (tan * W) / H, tan, 0.05, 500);
      return { eye, mid: [c.pos.x + Math.cos(a) * 22, c.pos.y + Math.sin(a) * 22, this.arena.terrain ? c.z : 0], reach: 42 };
    }
    this.head = null;
    [c.pos.x, c.pos.y, c.z].forEach((q, k) => { this.pivot![k] += (q - this.pivot![k]) * (1 - Math.exp(-dt * (k < 2 ? 9 : 5))); });
    // stand further off a truck on its roof, which fills more of the view with its wheels in the air
    this.train += ((c.towing ? 3.2 : 0) - this.train) * (1 - Math.exp(-dt * 1.5));
    this.roll += ((over ? 1 : 0) - this.roll) * (1 - Math.exp(-dt * 2));
    const a = this.heading + this.swing[0], el = (c.model.monster?.light ? 0.3 : 0.4) + this.train * 0.03 + this.swing[1], back = ((c.model.monster?.light ? 11.5 : 14) + (c.extra + this.train) * 1.5) * Math.max(this.far, 0.65 + 0.4 * this.roll), P = this.pivot;
    const p = [P[0] - Math.cos(a) * Math.cos(el) * back, P[1] - Math.sin(a) * Math.cos(el) * back, P[2] + 1.6 + (c.extra + this.train) * 0.4 + Math.sin(el) * back];
    // never inside a ramp, or a coach
    let low = Math.max(groundAt(this.arena, { x: p[0], y: p[1] }), wallTopAt(this.arena, { x: p[0], y: p[1] })) + 1;
    for (const o of cars) if (o !== c && o !== c.towing && Math.hypot(o.pos.x - p[0], o.pos.y - p[1]) < o.halfL + 1.5) low = Math.max(low, o.z + o.model.rideHeight + o.model.bodyHeight + o.model.cabinHeight + 0.7);
    // over rolling ground, high enough to see the truck past any crest in between
    if (this.arena.terrain) for (let u = 0.15; u < 0.8; u += 0.13) {
      const g = groundAt(this.arena, { x: p[0] + (P[0] - p[0]) * u, y: p[1] + (P[1] - p[1]) * u }) + 0.5;
      low = Math.max(low, (g - (P[2] + 1.2) * u) / (1 - u));
    }
    this.floorZ += (low - this.floorZ) * (1 - Math.exp(-dt * (low > this.floorZ ? 14 : 4)));
    p[2] = Math.max(p[2], this.floorZ);
    const ahead = 3 * Math.cos(this.swing[1]), eye = eyeAt(p, [P[0] + Math.cos(a) * ahead - p[0], P[1] + Math.sin(a) * ahead - p[1], P[2] + 1.8 - p[2]]);
    const sx = jolt() * 0.5, sy = jolt() * 0.5;
    eye.p = eye.p.map((q, k) => q + eye.right[k] * sx + eye.up[k] * sy);
    const tan = 0.55;
    this.view = perspective(eye, (tan * W) / H, tan, 0.5, 500);
    return { eye, mid: [c.pos.x + Math.cos(a) * 22, c.pos.y + Math.sin(a) * 22, this.arena.terrain ? c.z : 0], reach: 42 };
  }

  render(world: World, dt: number, time: number) {
    if (!this.gl) return;
    const gl = this.gl, follow = world.car(this.followId) ?? world.cars[0];
    this.placed.clear();
    this.advance(world, dt);
    const { eye, mid, reach } = this.look(follow, world.cars, dt);
    const things = this.collect(world, dt);
    this.updateParticles(dt);
    this.pools.step(world, dt);
    this.layMarks();

    // --- what the sun can see, for shadows ---
    const sun = eyeAt([0, 0, 0], SUN.map((q) => -q)), step = (2 * reach) / SHADOW_RES;
    // move it in whole texels so shadow edges do not crawl as the camera follows the truck
    const snap = (d: P3) => Math.round((mid[0] * d[0] + mid[1] * d[1] + mid[2] * d[2]) / step) * step;
    const r = snap(sun.right), u = snap(sun.up), f = mid[0] * sun.fwd[0] + mid[1] * sun.fwd[1] + mid[2] * sun.fwd[2];
    sun.p = [0, 1, 2].map((k) => sun.right[k] * r + sun.up[k] * u + sun.fwd[k] * (f - 80));
    const sunVP = ortho(sun, reach, reach, 1, 160);
    gl.enable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sunFbo);
    gl.viewport(0, 0, SHADOW_RES, SHADOW_RES);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const d = this.depth.use();
    gl.uniformMatrix4fv(d.uVP, false, sunVP);
    gl.uniformMatrix4fv(d.uM, false, IDENTITY);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    this.world3.draw();
    for (const t of things) { gl.uniformMatrix4fv(d.uM, false, t.at); t.m.draw(); }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // --- the picture ---
    gl.viewport(0, 0, this.glCanvas.width, this.glCanvas.height);
    // (from above there is only the dark all round it: no sky to see)
    const open = this.chase ? settingOf(this.arena) : null;
    const sky = open ? open.low : this.arena.moor ? MOOR_SKY : this.arena.desert ? DESERT_SKY : SKY;
    gl.clearColor(sky[0] / 255, sky[1] / 255, sky[2] / 255, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const s = this.solid.use();
    [this.floorTex, this.marksTex, this.digits, this.sunTex].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.activeTexture(gl.TEXTURE0);
    const set = (s: Record<string, WebGLUniformLocation>) => {
      gl.uniform1i(s.uFloor, 0); gl.uniform1i(s.uMarks, 1); gl.uniform1i(s.uDigits, 2); gl.uniform1i(s.uShadow, 3);
      gl.uniformMatrix4fv(s.uVP, false, this.view); gl.uniformMatrix4fv(s.uSunVP, false, sunVP); gl.uniformMatrix4fv(s.uM, false, IDENTITY);
      gl.uniform3fv(s.uSun, SUN); gl.uniform3fv(s.uEye, eye.p); gl.uniform3fv(s.uFwd, eye.fwd); gl.uniform4fv(s.uArea, this.area);
      gl.uniform4f(s.uHaze, sky[0] / 255, sky[1] / 255, sky[2] / 255, this.arena.desert && this.chase ? (this.arena.moor ? 0.0036 : 0.0028) : 0);
      gl.uniform1f(s.uPersp, this.close ? 1 : 0); gl.uniform1f(s.uSoft, 0.7 / SHADOW_RES); gl.uniform1f(s.uTime, time); gl.uniform1f(s.uCheer, this.excitement > 0.1 ? this.excitement : 0);
    };
    set(s);
    gl.uniform1f(s.uMuck, 0);
    this.world3.draw();
    for (const t of things) { gl.uniformMatrix4fv(s.uM, false, t.at); gl.uniform1f(s.uMuck, t.muck ?? 0); t.m.draw(); }
    gl.uniform1f(s.uMuck, 0);
    gl.uniformMatrix4fv(s.uM, false, IDENTITY);
    for (const q of this.seatRuns) {
      const inFront = this.close ? (eye.p[0] - q.a.x) * q.dir.x + (eye.p[1] - q.a.y) * q.dir.y > -1.5 : -(q.dir.x * eye.fwd[0] + q.dir.y * eye.fwd[1]) > 0.15;
      if (inFront) this.seats.draw(q.from, q.n);
    }
    const soft = this.arena.terrain instanceof SoftGround ? this.arena.terrain : null;
    if (soft?.base) {
      const at = this.squares;
      this.groundMesh.draw(0, at[0]);
      for (let i = 0; i < soft.worked.length; i++) {
        const from = i;
        while (i < soft.worked.length && !soft.worked[i]) i++;
        this.groundMesh.draw(at[from], at[i] - at[from]);
      }
    } else this.groundMesh.draw();
    if (soft) this.drawDirt(soft, set);
    if (open) {
      // last of what is solid, so only what shows past everything else is painted
      const u = this.backdrop.use(), [far, clear] = this.skyFrom;
      gl.uniformMatrix4fv(u.uVP, false, this.view); gl.uniform2f(u.uAt, 0, 0);
      this.beyond.draw(0, far);
      gl.uniform2f(u.uAt, eye.p[0], eye.p[1]);
      this.beyond.draw(far, clear - far);
      // open country can be further off than the sky is drawn, and still has to be in front of it
      gl.depthRange(1, 1); gl.depthFunc(gl.LEQUAL);
      this.beyond.draw(clear, this.beyond.n - clear);
      gl.depthRange(0, 1); gl.depthFunc(gl.LESS);
    }
    this.pools.draw(sky, set);
    this.drawPuffs(eye);

    // --- the sheet on top: cleared for the HUD, with the marker over the player's truck ---
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    const me = world.cars.find((c) => c.isPlayer);
    if (!me || me.wrecked || (this.chase && me === follow)) return;
    const m = me.model, top = rolling(me) ? me.handling.cgHeight + 2.3 : m.rideHeight + m.bodyHeight + m.cabinHeight + 1.1;
    const q = toScreen(this.view, [me.pos.x, me.pos.y, top + me.z + Math.sin(time * 5) * 0.1]);
    if (!q) return;
    const x = ((q.x + 1) / 2) * this.W, y = ((1 - q.y) / 2) * this.H;
    ctx.fillStyle = '#ffd23a';
    ctx.beginPath(); ctx.moveTo(x - 7, y - 9); ctx.lineTo(x + 7, y - 9); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  }
}
