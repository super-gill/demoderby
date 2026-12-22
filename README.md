# Demo Derby

An original isometric demolition derby game in the spirit of 1990s console derby games. Crash physics, per-system damage, keyboard controls.

## Run it

```
npm install
npm run build
```

Open `index.html` in a browser. The build is one self-contained HTML file, written to `dist/` and to the repo root, where GitHub Pages serves it: https://super-gill.github.io/demoderby/

Run `npm run build` and commit `index.html` along with source changes so the live page stays current.

## Layout

- `src/sim/` deterministic simulation: car dynamics, tyres and suspension, collisions, deformable bodies, damage systems, arenas. Driven only by per-car `ControlInput`, so it can run in lockstep or on a server for multiplayer later.
- `src/render/` canvas isometric renderer and HUD.
- `src/game/` keyboard and AI controllers, synthesised audio, live tuning panel.

## Monster truck (experiment)

Has its own menu buttons and is kept out of `CAR_MODELS`, so rivals and banger night never use it. `src/sim/monster.ts` gives it four independently sprung wheels that roll over whatever is under them; `src/sim/squash.ts` holds how far each car has been flattened, which both the wheels and the renderer read. Past the point of tipping, `src/sim/tumble.ts` takes over: a full 3D rigid body with contact points all over it, until it is level again. In The Pit, 10 seconds without getting back on its wheels is out (`OVER_LIMIT`). R rights it: any time in Crush Yard, only once it has come to rest in The Pit.

## Freestyle arena

`stadium()` in `src/sim/arena.ts` lays out the dirt and scrap: humps can have flat tops, sloped sides and curved run-ups. `src/sim/freestyle.ts` watches the truck and scores the run; every value is in `TRICKS`. An arena with `flips` set lets the driver turn the truck over off a steep ramp (the freestyle arena only). `bigAir` gives firmer trim in the air and softens the rebound of very big landings (all three truck events). Other arenas are untouched by that. Run length and ramp height are in the tuning panel (T).

## Big jump and sprint

`src/sim/events.ts` holds both. Big jump: clear the row of cars and touch down between the painted lines on the landing ramp, more cars after each clean one, three misses and it is over. Sprint: mirrored lanes out, round the tyres and back, a three round knockout against `src/game/ai/truck.ts`, whose `skill` sets how brave it is. Centre walls need to be at least 5 m thick (`carVsWorld` tests 2.5 m behind each face, so a truck jams in anything thinner).

## Controls

Arrows or WASD to drive, Space handbrake, T tuning panel, R repair (test modes), 1 wake/park the other cars, Z/X zoom, M mute, Esc menu.

## 3D view (trial)

`src/render/renderer3d.ts` draws the same simulation in WebGL2 with no library. It extends the flat renderer and
shares its camera following, particles, loose parts and floor marks. `carmesh.ts` builds the cars, `gl.ts` holds the
WebGL helpers. In the game: G swaps old and new views, V fixed or chase camera, Q/E turn the view.
