# Ministry of Mud

An original demolition derby game in the spirit of 1990s console derby games. Crash physics, per-system damage, keyboard controls.

## Run it

```
npm install
npm run build
```

Open `index.html` in a browser. The build is one self-contained HTML file, written to `dist/` and to the repo root, where GitHub Pages serves it: https://super-gill.github.io/demoderby/

Run `npm run build` and commit `index.html` along with source changes so the live page stays current.

## Layout

- `src/sim/` deterministic simulation: car dynamics, tyres and suspension, collisions, deformable bodies, damage systems, arenas. Driven only by per-car `ControlInput`, so it can run in lockstep or on a server for multiplayer later.
- `src/render/` WebGL2 renderer, no library. `scene.ts` follows the action and throws off dust, sparks and loose parts, `renderer.ts` draws it, `carmesh.ts` builds the cars, `gl.ts` holds the WebGL helpers. The HUD is a 2D canvas on top.
- `src/game/` keyboard and AI controllers, synthesised audio, live tuning panel, and the events (`src/game/events/`).
- `src/main.ts` the page itself: menu, keys, the frame loop and the messages every event shares. It knows nothing about any particular event.

## Events

An event is one `EventDef` (`src/game/events/event.ts`): its button, arena, vehicle, rivals, what R and 1 do, what it says and its results. To add one, write a definition and put it in `MENU` in `src/game/events/index.ts`; nothing else changes. Spread a similar one and change what differs, as the races do from `RACE`. Then run `node checks/go.mjs modes`.

If it needs rules of its own, give it `mode: 'event'` and set `w.event` in `setup` to something with `step`, `done` and `board` (`EventRules` in `src/sim/events.ts`): the world steps it and the scoreboard draws `board`. `fresh` is for forgetting rounds or misses when it is picked from the menu, and `results` can return `'again'` to go straight into another go.

A `Series` strings events together and carries something between them. It puts its own field on the grid, borrows the events' definitions as they are, and has its own results. `BangerNight` (`src/game/banger.ts`) is the only one so far; its rules are in `src/game/night.ts`: heat, figure 8, caravan race, final. Everybody gets a fresh caravan for the caravan race and nobody keeps it; only the car's damage carries on. A career would be another.

## Monster truck

Has its own menu buttons and is kept out of `CAR_MODELS`, so rivals and banger night never use it. Big sprung wheels roll over whatever is under them; `src/sim/squash.ts` holds how far each car has been flattened, which both the wheels and the renderer read. In The Pit, 10 seconds without getting back on its wheels is out (`OVER_LIMIT`). R rights it: any time in Crush Yard, only once it has come to rest in The Pit.

## Coach

`DRIVEN_COACH` in `src/sim/data.ts` is on the car menu through `PLAYER_MODELS`, and out of `CAR_MODELS`, so rivals never pick it. It shares its body with `COACH`, the parked scenery, which is left alone. `bus` marks what is different: walls and ramps felt along its whole length, a longer slot on the start grid. `Car.extra` and `Car.nearest` let the AI steer round something that long, and derby drivers go for its tail.

## Trophy truck and rolling ground

`TROPHY_TRUCK` in `src/sim/data.ts` has its own menu button and is kept out of `CAR_MODELS`. Like the monster truck it has an `OffRoad` spec for what differs from a car (travel, droop, wheel weight, damping, anti-roll bar, squat). `OFF_ROAD` is the monster truck, so a new off-road vehicle is a new set of numbers. `stunts` off means the pedals never hold it up on one axle, `dig` is how readily a sideways landing rolls it, and `fragile` is what rolls and hard landings hurt (`KNOCK` in `src/sim/world.ts`); the monster truck takes them on its bodywork only, dents and lost panels that change nothing about how it drives.

An arena can carry a `Terrain` (`src/sim/terrain.ts`), a grid of heights read by `groundAt`. Wheels, rollovers, shadows, tyre marks, dust, the camera and the drawn mesh all use that one grid. Keep it level at 0 along the walls. `desertLoop()` in `src/sim/desert.ts` lays out the first one: whoops, jumps, rollers, a ledge, a banked turn and hills in the middle. `src/render/desert.ts` draws it.

`rattlesnakeRun()` in `src/sim/rattlesnake.ts` is the full course: 2.4 km in six named sections. `COURSE` is a table of corners, each with its radius, its banking and the leg out of it (how high the land is and what bumps are on it). `course: true` on an arena means it has to be followed: cutting across to another part does not count, and R goes back to where the course was left. `sections` turns on the section clock (`src/game/laptimer.ts`), which keeps the best lap and best sections in the browser. Posts of kind `rock` are solid and too tall to land on.

Rivals on rolling ground are `RoughProfile` in `src/game/ai/rough.ts`. It reads the terrain along the course once: corner speed from grip, and over every crest the fastest take-off whose landing is not too hard, then the braking for both. Skill moves those limits, consistency sets how often one is misjudged. It rights itself after a roll and is put back on the course if lost, no quicker than a driver with an R key. The race on Rattlesnake Run is two laps against five of them (`DESERT_RACE` in `src/game/events/race.ts`). How each kind of vehicle likes to be driven is a `Manner`: on tracks they keep the power on in a slide, take harder landings and ease the steering at a crawl, so they can pull themselves out of a bog.

On tracks they go round bends sideways (`slideTo`). `sweep` finds the line with the gentlest bends that fits on the road. From the speed and the bend it works out how hard the tank has to be pulled round, points the nose that far inside with the power on, and slows before the bend, not in it. `Manner.slides` is how hard the least and the most skilled dare to be pulled, in g.

## Tank

`TANK` in `src/sim/data.ts` (Beryl) has its own menu buttons and is kept out of `CAR_MODELS`. It has no working gun. Nothing in the physics knows it is a tank: it is an `OffRoad` vehicle whose spec has two more things in it, which any vehicle can have.

- `tracks`: a row of sprung wheels on each side (a raised one at each end, `rollers` between) that share one tread, so the row lies over whatever is under it. The engine drives and the brakes hold each side separately. Steering asks for a difference in speed over the ground between the two sides and pushes one forward and the other back to get it (`Wheels.steerTracks`): on the spot with no pedal, round an arc with one, and gently at speed. Reversing steers as a car does. The handbrake with steer holds only the inside track. `bite` is how tall a thing its cleats climb. The tread touches with its whole outline (`Axle.skin`), so the sloped run up to the front and back wheels bears on a ledge and pulls, and it crawls up steep ramp ends either way round. A sheer face much over half a metre is still a wall.
- `bow`: the hull slopes up to its nose and tail, so it bears down on what is lower than that and rides over it (`overBow` in `solid.ts`). The same slope meets the ground, so the nose does not catch on what the tracks are climbing.

Its weight does the flattening, through the same `crush` as everything else, and its strength is the `hull` construction in `build.ts`. `src/render/tank.ts` draws it, laying each track link by link round the wheels where their springs have them.

`RACING_TANK` (Gladys) is a second set of numbers on the same tracks, with its own menu row. What makes it slide where Beryl grips is that `corner` asks for harder turning than `scrub` leaves its tracks able to hold, so with the power on it settles into a drift, and `counterSteer` keeps that from winding up into a spin. More `corner` or less `scrub` is looser. `open` leaves the driver out in a roll cage (`src/render/racingtank.ts`), and `pipes` are open exhausts, which are louder and spit flame on any vehicle that has them. `TANK_RACE` puts five more of them against you for three laps of the Proving Ground; its other races are the ordinary ones, against cars.

There are six pairs, a full tank (`TANKS`) and the racer cut down from it (`RACING_TANKS`): `make` says which, and `PAIRS` in `src/render/pairs.ts` draws both, on the running gear in `GEAR`. A new pair is two entries in `data.ts` and one in `PAIRS`. The shapes are only roughly like the real ones, and the names are made up. `node checks/go.mjs turns` compares how they all drive. Turrets are drawn turned by `Car.aim`, which nothing sets yet.

## Towing

A trailer is an ordinary `Car` whose model has a `trailer` (`src/sim/data.ts`): no engine, any number of axles, and a drawbar. So it collides, sinks into ruts, rolls and gets damaged like everything else. `World.hook(car, trailer)` joins it to the back of anything else, and `World.racers` is everything that has a driver.

- **The coupling** (`src/sim/hitch.ts`) is a ball joint, worked out in the same passes as everything that is touching (`settle`), so a knock at one end is felt at the other. It lets the trailer swing, up to where the drawbar meets the bumper, and wears out and lets go when it is overloaded. `holds` is how strong it is, `rub` how much it calms a sway, `overrun` how hard the trailer brakes itself.
- **Another trailer** is numbers in `data.ts` plus a body. `CarModel.hitch` moves the ball, for something like a lorry's fifth wheel. Trailers can be hitched behind trailers, though nothing does that yet.
- **The caravan** is a `hollow` construction (`build.ts`): thin walls on a flat chassis, with nothing behind them. Things go through the walls, and what that takes tears them off (`Damage.tear`, `World.torn`). The solid block above the chassis is only as big as the walls still standing. `src/render/caravan.ts` draws it, and what is in it.
- **An event** gives everybody one with `tow`. `World.mustTow` is the caravan race's rule: anyone who has lost theirs is placed behind everyone who has not.

`node checks/go.mjs tow` tows a caravan with every vehicle, then crashes into one.

## Freestyle arena

`stadium()` in `src/sim/arena.ts` lays out the dirt and scrap: humps can have flat tops, sloped sides and curved run-ups. `src/sim/freestyle.ts` watches the truck and scores the run; every value is in `TRICKS`. A truck with `stunts` can be turned over by its driver off a steep enough ramp, on any map. Run length and ramp height are in the tuning panel (T).

Both tracks are joined by a diff locked solid, so they turn together until the driver steers. The steering goes by speed over the ground, except when the tank is hung up with one track in the air or its belly on something: then it goes by the treads themselves, and whichever has hold gets all of the engine (`steerTracks`).

## Water and mud

An arena can have `pools`: hollows with water or mud standing in them (`src/sim/pool.ts`). `wade` pushes on every wheel, stretch of track and piece of belly that is under the surface: it floats a little, is held back by the front it shows, is lifted by what it skims on, and is paddled along by its treads. Nothing in it knows one vehicle from another. Whether something skims, ploughs or bogs down is its weight against the size of what it rides on, and grip goes because the weight has come off the wheels. Every number is in `WATER` and `MUD`. Any vehicle can meet a pool on any map.

What pushes up on a wheel goes through its spring (`Wheels.buoy`), so the suspension carries it, works over the chop and throws the body back up after a landing. A tyre is round and full of air. It floats on what it holds (`SEALED`), and until it is in up to its axle its front slopes, so what it hits is thrown down as much as forwards: it rides up and skips instead of digging in. Its push is felt at the axle. Steered wheels paddle and drag the way they point, so a truck that floats can be driven: Big Doris floats in about 1.2 m. `Soak.slap` is how hard it is being hit, and `Rig.splash` turns each hit into one splash with a size.

The surface is only for show (`src/render/pools.ts`): a sheet of points with waves in water and slow-closing furrows in mud. Splashes, clods and mud sticking to paintwork are in `scene.ts`.

Courses over rolling country are laid out by `layCourse` (`src/sim/course.ts`) from a table of corners and what lies between them: Rattlesnake Run, and the Proving Ground (`src/sim/proving.ts`), which has the water, the bogs and the big jumps. A leg's `dips` are its pools. `lakes` lie away from the course: the one inside the first bend is 1.9 m deep, enough to float Big Doris. Anything put back on the track is put back on dry ground, not in the middle of a bog it needed a run at.

## Soft ground

`SoftGround` in `src/sim/dirt.ts` is a `Terrain` that tyres change: it is only heights, so a rut is felt and drawn like any other shape. Every wheel of every vehicle works it (`press`), by its weight, its tyres and how much they slip, pushing dirt up at the sides, out behind a spinning tyre and ahead of a sliding one. Any arena can have it: give it `terrain: softFloor(floor, jumps, soft)`, as `stadium()` does. Ramps are packed hard, and the floor firms up towards them and the walls. No tyre digs deeper than a share of its own radius (`REACH`), so nothing can bury itself. `lie` is how a rut catches a tyre from the side: hardly at all in an ordinary corner, hard when thrown at it sideways (`EASY`, `CATCH`, `SLOW`, `FAST`). It leans on the tyre gently at first and packs up over a quarter of a second (`PACK`), and a tyre beds in over its whole width, so it settles and stays put. Bodywork works the ground too: it rides on the general lie of the dirt (`bed`, `skin`), shoves loose edges along (`scrape`), and digs by the work it does, so landings leave dents and rolls leave a trail (`gouge`, `STRENGTH`). No black tyre marks are drawn where the ground ruts. Ground nothing has touched counts as level, so it drives as a hard floor does and costs next to nothing.

Every dirt arena and track has it; tarmac stays hard. In the desert (`softSand`) the ruts are dug into the shape of the land (`base`), and the course itself is packed firmer than the sand beside it.

Ground that can be dug goes below 0, and a block's `top` is 0 where the block is not over that point. Always test for that 0 before comparing heights, or a wheel down in a rut hits a wall that is not there.

How deep it goes, how much weight matters to that and how hard it drags are one setting for every arena (`DIRT`), with sliders in the tuning panel (T).

## Big jump and sprint

`src/sim/events.ts` holds both. Big jump: clear the row of cars and touch down between the painted lines on the landing ramp, more cars after each clean one, three misses and it is over. Sprint: mirrored lanes out, round the tyres and back, a three round knockout against `src/game/ai/truck.ts`, which eases off for the cars and humps ahead of it (`PACE`). Its `skill` sets how quick it is, and how often it arrives at something too fast.

## Physics

One engine runs every sit-in vehicle on every map. `src/sim/rig.ts` is a vehicle as the physics sees it, one per `Car`; `Car` itself keeps a flat view of it (place, heading, lean) for rivals, scoring and the camera. `World.stand` puts new vehicles on the ground. A new vehicle is a new entry in `data.ts` plus testing.

- `body.ts` one rigid body, the same model whichever way up it is.
- `wheels.ts` what touches the ground: axles of sprung wheels, each spinning at its own speed, joined by front, rear and centre diffs (`diffFront`, `diffRear`, `diffCentre`: 0 open, 1 welded). Tracks are rows of the same wheels (see Tank). `revs` is how far the wheels can spin past road speed before the engine gives up, and `brace` keeps tall vehicles from tripping over their own tyres. A tyre grips with its tread and only scrapes with its sidewall (`treadOf`), and `Rig.standsOn` decides whether it can get up on another vehicle: only from above, or by rolling its tread up an edge no higher than its axle. The suspension settings (`rollGain`, `rollFreq` and so on) are turned into springs, bars and inertias in `chassisOf`.
- `land.ts` the ground under a point: humps, terrain, and the tops of walls, worked out from the walls themselves on any arena.
- `balance.ts` what a truck's driver does with the pedals beyond on and off: easing the power to hold a wheelie or a nose stand, and feeding it in gently on two side wheels. It never pushes on the body; grip, power, brakes and weight do the lifting. The one exception is the driver's flips off a steep ramp. In the air a truck is turned only by its own wheels speeding up and slowing down (`flywheel`).
- `pose.ts` how a vehicle is lying or standing.
- `solid.ts` body and cab as 3D boxes against the ground, walls and each other. For each thing a vehicle touches there is one decision for the whole vehicle: out over the top, or back out of the side it came in by. Big tyres and tube frames give when they hit a wall (`TYRE`, `FRAME`), so a truck stops over a few frames; cars stop at once. A tubular construction (`Tubes` in build.ts) is stiff tubes with the bodywork as a skin over them, so dents and rolls hardly change the shape it lands on.

### How vehicles are built

`build.ts` is the one place that says how strong anything is. A model names its construction (`build` in `data.ts`): `unibody`, `ladder` (pickups, big 4x4s), `coach`, `monster` (tubes in a plastic shell), `tubular` (trophy trucks, and later buggies and truggies) or `hull` (welded armour plate). Each has a strength for its nose, middle, tail and roof, for its own weight, and a skin. `gauge` is thicker or thinner metal than others of its kind. Whatever is fitted in the pits multiplies those strengths (`reinforcement`), and `Structure` is the result for one vehicle.

What is drawn follows it: `src/render/inside.ts` puts the seats, wheel, dash, cage and frame of tubes inside the body, bent by the same dents and flattening. Over tubes a lost panel is a gap you see the frame through, and the roof is a panel too. `fixings` is how readily a skin tears off.

Every kind of hit reads it. A crash (`Damage.applyImpact`) is shared out by weight (`heft`), dents the skin by what that is made of, and hurts the frame and what is inside by the strength of the structure there. Something on top (`crush` in `squash.ts`) folds what is under it once it presses harder than that holds: weight standing there, or the work done stopping something that came down on it. Rolls and landings (`World.knocked`) use the same numbers. Nothing is indestructible, so never put a floor under a strength.

`layout` says where the engine, radiator, tank and steering gear are for damage, smoke and the HUD: `nose`, `tail` (the coach) or `middle` (Big Doris, all of it low down inside the frame). Weight balance is separate, in `handling`.

Getting back up: in a derby R rights a car once it has stopped, `OVER_LIMIT` seconds over and it is out, and rivals right themselves (`World.rightRivals`). In a race R puts it back on the track; rivals that are wedged or up on the bank are fetched.

Nothing in it may depend on the game mode or the venue. Put differences in the vehicle's data or in the ground.

## Checks

`npm run check` drives every vehicle through scripted key presses and says if anything drives differently from `checks/recorded`. `npm run check -- --record` keeps a deliberate change. The rest:

- `node checks/go.mjs balance` grip and balance as a keyboard drives: full lock, pedals all or nothing, on dirt and tarmac. Fails if a car corners, turns or slides differently from `checks/recorded/balance.json`, grips differently beside a wall, or tips itself over. Run it after any change to `wheels.ts` or the handling numbers (`balance longhorn all` lists every test, `balance all --record` keeps a deliberate change).
- `node checks/go.mjs modes` every event in the menu, in every vehicle it lets you pick: does it start, run, and give results? Slow; name one by its id, such as `modes sprint`. Run it after adding or changing an event.
- `node checks/go.mjs climb` cars driven into and leant on each other: none may ride up. A car dropped on a roof must stay there, and a tall enough wheel must still climb over one.
- `node checks/go.mjs hits` every car driven badly into every ramp face, wall, edge and corner, from all round. No hit may add energy or move a car out of nowhere. Name a car to run just that one.
- `node checks/go.mjs edges` every car half on and half off ramps, walls and fences: no shove sideways, nothing solid showing through the bodywork or tyres.
- `node checks/go.mjs sound` rolls, landings, resting and eight cars at once on every kind of map. Slow; name a part, such as `sound ramp`, to run just that.
- `node checks/go.mjs derby 6` rounds of The Pit between rivals.
- `node checks/go.mjs race oval 3` whole races between rivals (`oval`, `figure8`, `circuit`, `rallycross` or `all`).
- `node checks/go.mjs truck doris` what the trucks are loved for: wheelies, nose stands, saving a roll on the tyre edges, landings, and crawling over a crest (`dustdevil` for the trophy truck; add part of a test's name to run just that).
- `node checks/go.mjs crush` Big Doris driven at parked cars from every angle, and at cars on their side or roof: does she get over, and are they flattened? (`crush bison list` for one car, naming the bad ones; `crush beryl` or `crush gladys` for a tank).
- `node checks/go.mjs crawl` both tanks at steep ramp ends and sheer walls from a near standstill, both ways round: it has to climb the first and refuse the second.
- `node checks/go.mjs weight` every weight and build of vehicle dropped on every other from three heights: how flat, how hurt and how often wrecked is each? Slow; name some to run just those, such as `weight doris longhorn,full` (the one on top, then the ones underneath; `half` and `full` are a Longhorn with a cage).
- `node checks/go.mjs show 20` crooked ramp hits in the Dirt Dome, scored: tips, saves, crash flips.
- `node checks/go.mjs events` rivals in the sprint and the desert race, and the big jump at five speeds (`events sprint 6` for one of them).
- `node checks/go.mjs freak doris dome 5` minutes of a truck thrown about at random, flagging any frame where speed, spin, place or energy changes by more than something real could do.
- `node checks/go.mjs beached` both tanks set down on top of a car at every sort of angle: do both tracks turn, and do they get themselves off?
- `node checks/go.mjs tanks` whole races between racing tanks: lap times by skill, how often each goes over or is fetched back, and who gets home (`tanks baja 1` for the trophy trucks, `tanks truckProving 1 0.6` for Big Doris alone on the Proving Ground, `tanks tankRace 1 0.95` for one driver alone).
- `node checks/go.mjs wade` every vehicle through a trough of water and one of mud, at different speeds: how much of its weight is still on the ground, what it comes out doing, whether it sticks or rolls. `wade gladys 0.5` is one vehicle, half a metre deep.
- `node checks/go.mjs skip` the big ones driven and dropped into deep water and mud at speed: whether they skip, how hard the springs work, how they pitch, and how much of each floats at rest.
- `node checks/go.mjs ruts` soft ground: how deep each vehicle digs, how it drives there against hard ground, whether anything gets stuck in a hole, and whether the same run comes out the same twice. Slow; name a part, such as `ruts driven`. The ground is hard in the other checks unless asked: `freak doris ruts` (or `softcrush`, `pit`, `oval` and others), `show 40 0 1 1`, `truck doris wheelie soft`, `derby 6 1`, `race oval 3 1`, `events sprint 6 1`, `night 3 me 1`.
- `node checks/go.mjs rest` soft ground against hard: does everything come fully to rest in its own ruts (`rest still`), does bodywork slide over them without digging in (`rest slide`), and do tyres cross them without a jolt (`rest tyres`)? Add part of a vehicle's name to run just that. Fails if anything rocks, or is stopped short or tipped over driving straight.
- `node checks/go.mjs idle Doris` lets go of everything at random moments on a churned dome floor and waits: no pedals, so nothing may set it moving.
- `node checks/go.mjs limp` cars with a wheel gone, on hard ground and soft: they must still get away, turn and back out of their own ruts.
- `node checks/go.mjs worn figure8 duchess 4` what the ground alone does to a vehicle driving round by itself, minute by minute, soft next to hard: damage, knocks and jolts.
- `node checks/go.mjs wrecks figure8 5 1` what wears cars out in whole races (cars, walls, the ground, heat or fire) and what finished off every wreck, on soft ground or hard.
- `node checks/go.mjs ramps Longhorn` round every ramp of the dome as the ground there gets churned: nothing may knock it back that does not on a hard floor.
- `node checks/go.mjs long 1 1` five minutes on one dome floor as the ruts build up (soft or hard, then a seed).
- `node checks/go.mjs night 3` whole banger nights with the damage and pit work carried through (`night 3 duchess` with the coach in them; a fourth number picks the first night, so several can run side by side: `night 1 x 1 2`). About two minutes a night.

## Controls

Arrows or WASD to drive, Space handbrake, T tuning panel, R repair (test modes), 1 wake/park the other cars, Z/X zoom, M mute, Esc menu. In the test yard L changes the diff. R also flips a vehicle back over once it has stopped.

Commit `bba2a0f` is the last version with the old flat renderer, `da8560e` the last with the old car and truck physics.
