# Ministry of Mud

An original demolition derby game in the spirit of 1990s console derby games. Crash physics, per-system damage, keyboard or controller.

## Run it

```
npm install
npm run build
```

Open `index.html` in a browser. The build is one self-contained HTML file, written to `dist/` and to the repo root, where GitHub Pages serves it: https://super-gill.github.io/demoderby/

Run `npm run build` and commit `index.html` along with source changes so the live page stays current.

## Layout

- `src/sim/` deterministic simulation: vehicle dynamics, tyres and suspension, collisions, deformable bodies, damage. Driven only by per-car `ControlInput`, so it can run in lockstep or on a server for multiplayer later. Most of it is the engine, which knows nothing about this game (see The engine); this game's vehicles, places and rules are in there beside it.
- `src/render/` WebGL2 renderer, no library. `scene.ts` follows the action and throws off dust, sparks and loose parts, `renderer.ts` draws it, `carmesh.ts` builds the cars, `gl.ts` holds the WebGL helpers. The HUD is a 2D canvas on top.
- `src/game/` keyboard and AI controllers, synthesised audio, live tuning panel, the events (`src/game/events/`) and the career (`src/game/career/`).
- `src/main.ts` the page itself: menu, keys, the frame loop and the messages every event shares. It knows nothing about any particular event.

## The engine

**The rule: the engine must be usable for a different purpose.** It moves vehicles over ground and works out what they do to it and to each other. It never knows what for.

`src/sim/engine.ts` is the way in, and `Engine` there is the whole of it: give it a `Ground`, put `Car`s in it, call `step`, read `events`. Everything another project needs is exported from that one file.

- **Everything in `src/sim` is the engine**, except this game's vehicles (`data`, `garage`), places (`arena`, `course`, `desert`, `quarry`, `rattlesnake`, `proving`, `shortcourse`, `room`) and rules (`world`, `events`, `freestyle`). The engine never imports those, nor anything outside `src/sim`, nor touches the page.
- **Vehicles** are a `CarModel` (`model.ts`), numbers only. `build` can be one of the constructions in `build.ts` or one of its own.
- **Ground** (`ground.ts`) is what a vehicle can feel of a place. An `Arena` is that plus what there is to see and race round.
- **Rules** go on top, by extending `Engine`, as `World` does. `onHit`, `onFlat`, `onWall` and `onWreck` say who did what to whom, `gripFor` and `harm` can be changed, and it can send events of its own. If something in the engine needs to ask what game it is, give it one of these instead.

`examples/farm` is something else built on it: a tractor, a hay cart, a hill and a stream, with nothing from this game. `node examples/farm/build.mjs` makes a page of it. `node checks/go.mjs engine` checks all of this, and is the first thing `npm run check` does.

Things it takes for granted: gravity is the Earth's, ground is one height for every point (no bridges or tunnels), air only slows things down, and a `Car` carries lap and score fields that only this game uses.

## Events

The menu is three lists, and anything on one goes with anything on the others:

- **Vehicles** are `GARAGE` in `src/sim/garage.ts`. A new one goes in there and is then in the menu, on every map and in every game. `tip` in its data is what it says to somebody new to it.
- **Maps** are `PLACES` in `src/game/events/places.ts`. One with `laps` can be raced on.
- **Games** are `GAMES` in `src/game/events/arcade.ts`: what there is to do at a place, against whom, with or without a caravan. `needs` says what is missing where one cannot be played, which is only ever for want of something like a track, not for being a daft idea. `home` is for one made for a single place. `SETUPS`, the row on top, are ready-made choices of all three.

`eventFor` turns a choice into one `EventDef` (`src/game/events/event.ts`): its arena, rivals, what R and 1 do, what it says and its results. `lineUp` in `start.ts` finds room for everybody, however long they are: a grid on a track, two lines facing each other for a derby on one, and spread out anywhere else. After adding to any of the lists run `node checks/go.mjs modes`, and `node checks/go.mjs field` to see whether rivals can drive it.

Anybody put back on a course (`World.putBack`) at a spot that has already beaten them is towed on past it, further each time, and right out of a bog. That is what gets a coach through the desert and a hatchback round the Proving Ground.

If it needs rules of its own, give it `mode: 'event'` and set `w.event` in `setup` to something with `step`, `done` and `board` (`EventRules` in `src/sim/events.ts`): the world steps it and the scoreboard draws `board`. `fresh` is for forgetting rounds or misses when it is started from the menu, and `results` can return `'again'` to go straight into another go.

A `Series` strings events together and carries something between them. It puts its own field on the grid, borrows the events' definitions as they are, and has its own results. `BangerNight` (`src/game/banger.ts`) is the only one so far; its rules are in `src/game/night.ts`: heat, figure 8, caravan race, final. Everybody gets a fresh caravan for the caravan race and nobody keeps it; only the car's damage carries on.

## Driver's seat

A trial, in the Longhorn only (`Renderer.hasSeat`). It is a camera and nothing else: `fromSeat` in `renderer.ts` rides on the car as it is drawn, held a little nearer level than the car and a moment behind it, and thrown about slightly by hits. `eyesOf` in `src/render/seat.ts` finds where the eyes go from the bodywork as it is, dents and all: the driver ducks and leans clear of anything pushed in at them, and once nobody could see out over the dash it is the chase camera until the car is repaired. To give another car the view, add it to `hasSeat`, then run the `seat` check on it and look round inside.

## Beyond the stands

`src/render/backdrop.ts`. Places with stands have a sky, hills and something in between, seen from the chase camera and the driver's seat (from above there is only the dark round the edge, as before). `SETTINGS` says which: fields and a village (`country`, and any new place until it is put in there), an industrial estate (`works`), the rest of the quarry, or a town in the evening under floodlights. The desert places and the moor have land of their own, so they only get the sky and clouds (`OPEN`, `MOOR`), and the garage is indoors. It is built once when a place is loaded, in colours that are already right, and drawn in two goes with a shader that does no lighting, after everything else, so only what shows is painted. Hills, clouds and sky move along with the camera; everything nearer stays put. Nothing in it is solid.

## Controller

`src/game/pad.ts` reads a pad once a frame (PS5, or anything a browser calls a standard gamepad). Keys and pad both work all the time: whichever was touched last (`inUse`) is what the prompts name, and `PlayerController` mixes the two. Steering, throttle and brake are analogue; every other button in an event is turned into the key that does the same (`PAD_KEYS` in `main.ts`), so a new key only needs a button there. There are fewer buttons than keys, so OPTIONS opens a pause with the rest.

- Every line that names a key goes through `Pad.say`, which puts the pad's name for it instead. Write hints for the keyboard, and add any new key to its list.
- `src/game/padnav.ts` works every menu by moving the page's focus to the nearest button, slider or list in that direction. A new screen made of ordinary buttons needs a line in `LAYERS` and nothing else.
- `ControlInput.help` is how much of a vehicle's counter steer is wanted, for a stick that can catch a slide itself. It is all of it unless turned down: `node checks/go.mjs stick Gnat rallycross` tries the choices with a computer driver, and less was no better.
- Rumble (`Pad.feel`) goes by the same events as the sound, where the browser offers it for that pad.

## Career

`src/game/career/`. The menu is free play and stays as it is; the career is its own thing, behind the tab beside it.

- `career.ts` is the rules, and knows nothing about the page: what is owned, the board (`posters`), purses, what the crew mends for nothing (`crewFix`: whatever would slow it down), what is paid for (`homeJobs`), the scrapyard, and what becomes of a broken frame. Bangers are gone for half their price, anything else comes home to be rebuilt.
- `save.ts` turns damage into something that can be written down and back. Dents are kept as how far each point moved, and whatever no longer fits after an update is left as new. Everything that changes anything saves at once, with a version (`v`). An event is written down as entered before it starts, so closing the page on one is coming last in it, and a banger night is picked up in the pits.
- `parts.ts` is everything that can be bought and who sells it: six slots of three grades for each family of vehicles (bangers, off-road, monster trucks and tanks), which are simply better, and what banger crews do to a car (`prep.ts`), each with a downside. All of it is kept in the car's `loadout`, the grades under `fitted`. `driven` turns power, grip, springs and brakes into handling numbers; strength, cooling, skid plates and what tyres do under better brakes are in the sim. A lost or scrapped car leaves whatever unbolts on the shelf. The third grade is only sold to somebody who has won a banger night, until there are leagues to do that. A part's `id` is what is saved, so never change one.
- `leagues.ts` is the two disciplines, each with four leagues: their events (`Poster`), their seven regulars and the points. A season is six weeks shared by both, with one event a week. A league scores whether the player was there or not (`scoreWeek`), the last week is championships for double points, and the top three go up (`endSeason`). Nobody goes down. A track that crosses itself (`crosses` on a place: the Figure 8 and the Cloverleaf) has drivers who look out for what is coming the other way. Everything about a regular comes from the career's seed, so only the points are saved. The championships are a `Program` for a `Night` (`night.ts`): several events in one vehicle with so many minutes in the pits. `eventOf` puts the right people in an event and the leaders at the back of the grid. How good they are is `level` and `skill`, and higher up they have parts on (`grade`), which work for them exactly as they do for the player.
- Two more leagues sit above those, National and Ministry. A `Program` can have fewer visits to the pits (`stops`) or end as soon as somebody has won enough (`first`). In the Ministry off-road league each event has its own class, and everybody has one of each. Winning a Ministry league outright (`crowns`) puts the champion's duel on the board (`DUELS`): one against one for what they drive. A duel with `from` is there as soon as that league is reached instead, and they come one at a time (`duel` in `career.ts`). Those (`LEGENDS`) are not sold anywhere, can go to anything their class goes to (`also`), and cannot be scrapped.
- Monster trucks have four leagues too, for the five in `BIG_MONSTERS` and whichever of Nora, Grandad and Barry has been won, open to anybody who has seen a season out or owns one. Most of what they do is done one at a time, so an event can be `judged`: what the player got, what a driver of some skill gets on the day (`theirs`), and how it is written. `events/judged.ts` puts them in order. The sprint is a `knockout` (`Knockout` in `mode.ts`): eight of them, and the pairs without the player in are settled by skill.
- `GARAGES` are the places to keep it all: three bays, then six (`longer` in `src/sim/room.ts` makes the second out of the first).
- Caravans have four leagues as well, for any banger, open to anybody who has had one on or been a whole season without. Each league has its own: Dunroamin, the little Crumpet, the long Belvedere, and then all three (`CARAVANS` in `data.ts`). Beside races (`caravanRace`) there are ones where every missing wall is five seconds (`World.fine`) and derbies for the last one still towing (`caravanDerby`), where couplings hold half of what they do on the road.
- Tanks have four: full ones in Local, racing ones (`racer`) in Regional and National, and both in the Ministry, open to anybody who has got to a Regional league in anything. Besides races there are `SCRAP_METAL` (how many cars can be flattened in the time) and `SKIMMING` (speed off the far side of the Mill Pond), done one at a time and `judged`, and `TANK_DERBY`, which goes on points because tanks do not break. What the others get in those is set beside what `node checks/go.mjs tanks` gets.
- `CHALLENGES` in `leagues.ts` is one event a league to be done for a medal, one on the board each week from the disciplines in turn. The challenges themselves are in `src/game/events/challenges.ts`, and in free play at the one place each is held: a `Challenge` is the world's `event`, so it is stepped with it and drawn as its `board`. An event with `medal` counts that as its place: 1 to 3 pay all, half and a quarter, 4 is petrol money, and the leagues never hear of it. The best of each is saved (`medals`).
- `sponsors.ts` is who pays for what: made-up brands only, each with a rate, a target over six events and a bonus. A `Watcher` keeps the `Tally` while an event is on (`Series.watch`), and `Career.settle` pays from it at the end, as long as the panel the sticker is on is still there (`showing` in `src/sim/livery.ts`). The team's name, number and colours are in there too. `src/render/livery.ts` draws all of it on any vehicle by looking at the finished body from above, the side and behind, so a new vehicle needs nothing: `career` checks that there is room on every one. Where there is nothing flat it stands a board there.
- The final boss is `GAMES` in `leagues.ts`, the Mud Games: The Minister, one round in each discipline, on the board for whoever holds all five Ministry leagues (`Career.atTheTop`). Each round is an ordinary event started from the board, with the garage in between and nothing else on until the last (`Career.games`, saved, a mark for each round). The first four only decide the start of the last one: 2.5 seconds each way for every round, through `World.held`, which keeps a car on the line for longer than the rest. Winning the last one makes the player the Minister and gives them the Right Honourable, which `SUITS` lets into everything that does not tow. `node checks/go.mjs career games 1 2` has a computer play all of it.
- `mode.ts` is the garage on foot and the lists to do things with. An `Outing` is a `Series` of one event in the player's own car. A banger night is the same `BangerNight` as in free play with a `Home` to answer to, except that the car comes as it stands in the garage: there is no £400 of parts, and the pits only repair. A series with `career` set has no tuning panel, and Esc twice pulls out of it.
- `src/game/assists.ts` is what helps the driver rather than changing the vehicle: counter steer and how the steering answers. Those are free, reached from the garage or with T in an event, and kept with the tuning panel's numbers so that free play and the career share them. Everything else that changes a vehicle is bought.
- `src/game/store.ts` is the only thing that touches the browser's storage, so an app could keep files instead.
- `src/sim/room.ts` is the garage as a plan: bays, a lift, a pit, things to walk up to. A bigger one is another `RoomPlan`; `src/render/room.ts` draws whatever the plan says, with the signs painted on a strip of the floor's texture. Every maker on the walls is made up.

## Monster truck

Kept out of `CAR_MODELS`, so bangers and banger night rivals never use it. Big sprung wheels roll over whatever is under them; `src/sim/squash.ts` holds how far each car has been flattened, which both the wheels and the renderer read. In The Pit, 10 seconds without getting back on its wheels is out (`OVER_LIMIT`). R rights it: any time in Crush Yard, only once it has come to rest in The Pit.

The Quarry Pit (`quarryPit` in `src/sim/quarry.ts`) is a derby bowl with a raised ledge to be shoved off and two ramps that lift one side. The ground cannot go below 0 along the walls, so the ledge is built up rather than the middle dug out. Derby drivers back off anything they are hung up on where there are ramps.

## Coach

`DRIVEN_COACH` in `src/sim/data.ts` is on the car menu through `PLAYER_MODELS`, and out of `CAR_MODELS`, so a field of bangers never has one. It shares its body with `COACH`, the parked scenery, which is left alone. `bus` marks what is different: walls and ramps felt along its whole length, a longer slot on the start grid. `Car.extra` and `Car.nearest` let the AI steer round something that long, and derby drivers go for its tail.

## Trophy truck and rolling ground

`TROPHY_TRUCK` in `src/sim/data.ts` is kept out of `CAR_MODELS`. Like the monster truck it has an `OffRoad` spec for what differs from a car (travel, droop, wheel weight, damping, anti-roll bar, squat). `OFF_ROAD` is the monster truck, so a new off-road vehicle is a new set of numbers. `stunts` off means the pedals never hold it up on one axle, `dig` is how readily a sideways landing rolls it, and `fragile` is what rolls and hard landings hurt (`KNOCK` in `src/sim/engine.ts`); the monster truck takes them on its bodywork only, dents and lost panels that change nothing about how it drives.

An arena can carry a `Terrain` (`src/sim/terrain.ts`), a grid of heights read by `groundAt`. Wheels, rollovers, shadows, tyre marks, dust, the camera and the drawn mesh all use that one grid. Keep it level at 0 along the walls. `desertLoop()` in `src/sim/desert.ts` lays out the first one: whoops, jumps, rollers, a ledge, a banked turn and hills in the middle. `src/render/desert.ts` draws it.

`rattlesnakeRun()` in `src/sim/rattlesnake.ts` is the full course: 2.4 km in six named sections. `COURSE` is a table of corners, each with its radius, its banking and the leg out of it (how high the land is and what bumps are on it). `course: true` on an arena means it has to be followed: cutting across to another part does not count, and R goes back to where the course was left. `sections` turns on the section clock (`src/game/laptimer.ts`), which keeps the best lap and best sections in the browser. Posts of kind `rock` are solid and too tall to land on.

Rivals on rolling ground are `RoughProfile` in `src/game/ai/rough.ts`. It reads the terrain along the course once: corner speed from grip, and over every crest the fastest take-off whose landing is not too hard, then the braking for both. Skill moves those limits, consistency sets how often one is misjudged. It rights itself after a roll and is put back on the course if lost, no quicker than a driver with an R key. The race on Rattlesnake Run is two laps against five of them (`race` in `src/game/events/race.ts`). How each kind of vehicle likes to be driven is a `Manner`: on tracks they keep the power on in a slide, take harder landings and ease the steering at a crawl, so they can pull themselves out of a bog.

On tracks they go round bends sideways (`slideTo`). `sweep` finds the line with the gentlest bends that fits on the road. From the speed and the bend it works out how hard the tank has to be pulled round, points the nose that far inside with the power on, and slows before the bend, not in it. `Manner.slides` is how hard the least and the most skilled dare to be pulled, in g.

## Tank

`TANK` in `src/sim/data.ts` (Beryl) is kept out of `CAR_MODELS`. It has no working gun. Nothing in the physics knows it is a tank: it is an `OffRoad` vehicle whose spec has two more things in it, which any vehicle can have.

- `tracks`: a row of sprung wheels on each side (a raised one at each end, `rollers` between) that share one tread, so the row lies over whatever is under it. The engine drives and the brakes hold each side separately. Steering asks for a difference in speed over the ground between the two sides and pushes one forward and the other back to get it (`Wheels.steerTracks`): on the spot with no pedal, round an arc with one, and gently at speed. Reversing steers as a car does. The handbrake with steer holds only the inside track. `bite` is how tall a thing its cleats climb. The tread touches with its whole outline (`Axle.skin`), so the sloped run up to the front and back wheels bears on a ledge and pulls, and it crawls up steep ramp ends either way round. A sheer face much over half a metre is still a wall. A track climbs what it runs into, within about 60 degrees of square on (`SQUARE` in `rig.ts`), and slides along anything it meets more sideways than that. Two tracks can't both be on top of each other.
- `bow`: the hull slopes up to its nose and tail, so it bears down on what is lower than that and rides over it (`overBow` in `solid.ts`). The same slope meets the ground, so the nose does not catch on what the tracks are climbing.

Its weight does the flattening, through the same `crush` as everything else, and its strength is the `hull` construction in `build.ts`. `src/render/tank.ts` draws it, laying each track link by link round the wheels where their springs have them.

`RACING_TANK` (Gladys) is a second set of numbers on the same tracks. What makes it slide where Beryl grips is that `corner` asks for harder turning than `scrub` leaves its tracks able to hold, so with the power on it settles into a drift, and `counterSteer` keeps that from winding up into a spin. More `corner` or less `scrub` is looser. `open` leaves the driver out in a roll cage (`src/render/racingtank.ts`), and `pipes` are open exhausts, which are louder and spit flame on any vehicle that has them. The tank race is five racing tanks of any make against you for three laps of the Proving Ground (`kinOf` in `arcade.ts`). Between walls on the narrower tracks, rivals in tanks hold back (`walled` in `rough.ts`): there is no room there to run wide.

There are six pairs, a full tank (`TANKS`) and the racer cut down from it (`RACING_TANKS`): `make` says which, and `PAIRS` in `src/render/pairs.ts` draws both, on the running gear in `GEAR`. A new pair is two entries in `data.ts` and one in `PAIRS`. The shapes are only roughly like the real ones, and the names are made up. `node checks/go.mjs turns` compares how they all drive. Turrets are drawn turned by `Car.aim`, which nothing sets yet.

## Towing

A trailer is an ordinary `Car` whose model has a `trailer` (`src/sim/data.ts`): no engine, any number of axles, and a drawbar. So it collides, sinks into ruts, rolls and gets damaged like everything else. `World.hook(car, trailer)` joins it to the back of anything else, and `World.racers` is everything that has a driver.

- **The coupling** (`src/sim/hitch.ts`) is a ball joint, worked out in the same passes as everything that is touching (`settle`), so a knock at one end is felt at the other. It lets the trailer swing, up to where the drawbar meets the bumper, and wears out and lets go when it is overloaded. `holds` is how strong it is, `rub` how much it calms a sway, `overrun` how hard the trailer brakes itself.
- **Another trailer** is numbers in `data.ts` plus a body. `CarModel.hitch` moves the ball, for something like a lorry's fifth wheel. Trailers can be hitched behind trailers, though nothing does that yet.
- **The caravan** is a `hollow` construction (`build.ts`): thin walls on a flat chassis, with nothing behind them. Things go through the walls, and what that takes tears them off (`Damage.tear`, `Engine.torn`). The solid block above the chassis is only as big as the walls still standing. `src/render/caravan.ts` draws it, and what is in it.
- **An event** gives everybody one with `tow`. `World.mustTow` is the caravan race's rule: anyone who has lost theirs is placed behind everyone who has not, and in a derby is out. The walls of the drawing (`src/render/caravan.ts`) are scaled to whichever caravan it is.

`node checks/go.mjs tow [vehicle] [caravan]` tows a caravan with every vehicle, then crashes into one. `node checks/go.mjs caravans race|derby [place] [caravan]` runs whole events, and `caravans medals` the three challenges, one of them by backing on to a pitch.

## Freestyle arena

`stadium()` in `src/sim/arena.ts` lays out the dirt and scrap: humps can have flat tops, sloped sides and curved run-ups. `src/sim/freestyle.ts` watches the truck and scores the run; every value is in `TRICKS`. A truck with `stunts` can be turned over by its driver off a steep enough ramp, on any map. Run length and ramp height are in the tuning panel (T).

Both tracks are joined by a diff locked solid, so they turn together until the driver steers. The steering goes by speed over the ground, except when the tank is hung up with one track in the air or its belly on something: then it goes by the treads themselves, and whichever has hold gets all of the engine (`steerTracks`).

## Water and mud

An arena can have `pools`: hollows with water or mud standing in them (`src/sim/pool.ts`). `wade` pushes on every wheel, stretch of track and piece of belly that is under the surface: it floats a little, is held back by the front it shows, is lifted by what it skims on, and is paddled along by its treads. Nothing in it knows one vehicle from another. Whether something skims, ploughs or bogs down is its weight against the size of what it rides on, and grip goes because the weight has come off the wheels. Every number is in `WATER` and `MUD`. Any vehicle can meet a pool on any map.

What pushes up on a wheel goes through its spring (`Wheels.buoy`), so the suspension carries it, works over the chop and throws the body back up after a landing. A tyre is round and full of air. It floats on what it holds (`SEALED`), and until it is in up to its axle its front slopes, so what it hits is thrown down as much as forwards: it rides up and skips instead of digging in. Its push is felt at the axle. Steered wheels paddle and drag the way they point, so a truck that floats can be driven: Big Doris floats in about 1.2 m. `Soak.slap` is how hard it is being hit, and `Rig.splash` turns each hit into one splash with a size.

The surface is only for show (`src/render/pools.ts`): a sheet of points with waves in water and slow-closing furrows in mud. Splashes, clods and mud sticking to paintwork are in `scene.ts`.

Courses over rolling country are laid out by `layCourse` (`src/sim/course.ts`) from a table of corners and what lies between them: Rattlesnake Run, the Sand Quarry (`src/sim/quarry.ts`: short, with cut stone round it because of `dug`, and `open` for the land between), the Stadium Short Course (`src/sim/shortcourse.ts`: the same thing inside the Dirt Dome), and the Proving Ground (`src/sim/proving.ts`), which has the water, the bogs and the big jumps. A leg's `dips` are its pools. `lakes` lie away from the course: the one inside the first bend is 1.9 m deep, enough to float Big Doris. Anything put back on the track is put back on dry ground, not in the middle of a bog it needed a run at.

## Soft ground

`SoftGround` in `src/sim/dirt.ts` is a `Terrain` that tyres change: it is only heights, so a rut is felt and drawn like any other shape. Every wheel of every vehicle works it (`press`), by its weight, its tyres and how much they slip, pushing dirt up at the sides, out behind a spinning tyre and ahead of a sliding one. Any arena can have it: give it `terrain: softFloor(floor, jumps, soft)`, as `stadium()` does. Ramps are packed hard, and the floor firms up towards them and the walls. No tyre digs deeper than a share of its own radius (`REACH`), so nothing can bury itself. `lie` is how a rut catches a tyre from the side: hardly at all in an ordinary corner, hard when thrown at it sideways (`EASY`, `CATCH`, `SLOW`, `FAST`). It leans on the tyre gently at first and packs up over a quarter of a second (`PACK`), and a tyre beds in over its whole width, so it settles and stays put. Bodywork works the ground too: it rides on the general lie of the dirt (`bed`, `skin`), shoves loose edges along (`scrape`), and digs by the work it does, so landings leave dents and rolls leave a trail (`gouge`, `STRENGTH`). No black tyre marks are drawn where the ground ruts. Ground nothing has touched counts as level, so it drives as a hard floor does and costs next to nothing.

Every dirt arena and track has it; tarmac stays hard. In the desert (`softSand`) the ruts are dug into the shape of the land (`base`), and the course itself is packed firmer than the sand beside it.

Ground that can be dug goes below 0, and a block's `top` is 0 where the block is not over that point. Always test for that 0 before comparing heights, or a wheel down in a rut hits a wall that is not there.

How deep it goes, how much weight matters to that and how hard it drags are one setting for every arena (`DIRT`), with sliders in the tuning panel (T).

## Every other vehicle

`src/sim/garage.ts` lists everything the player can drive, by kind (`EVERYTHING`, `kindOf`). A new vehicle is a `CarModel` in `src/sim/data.ts` and a place in there; the menu, events and checks read the list. `cls` or `id` picks what is bolted on over the plain body, in `TRIMS` in `src/render/offroad.ts`.

On a model, `pairs` is what differs between the front and back wheels (how far out, how big, how fat), and `y: 0` is a single wheel in the middle, which does nothing against leaning. `without` is bodywork it never had, `dome` rounds the roof, `tip` is said when it is first driven. An `OffRoad` spec with `light: true` is anything too light to climb over cars; `layout: 'tail'` on one also gives each back wheel its own arm.

`BUGGIES` and `TRUGGIES` are the two classes that race each other in the career. Midge, Earwig, Jackdaw and Bodger are there to fill them out: each is close to one that was there already, and `classes` below shows that none is quickest everywhere.

Something with `rearSteer` steers with all four wheels until its driver presses C (`ControlInput.frontOnly`). The back wheels ease across over `ASTERN` in `src/sim/wheels.ts`. They do all of their steering up to the first speed in `rearFade` and none by the second: a higher first number turns tighter on the power, and spins sooner off it.

## Big jump and sprint

`src/sim/events.ts` holds both. Big jump: clear the row of cars and touch down between the painted lines on the landing ramp, more cars after each clean one, three misses and it is over. Sprint: mirrored lanes out, round the tyres and back, a three round knockout against `src/game/ai/truck.ts`, which eases off for the cars and humps ahead of it (`PACE`). Its `skill` sets how quick it is, and how often it arrives at something too fast.

## Physics

One engine runs every sit-in vehicle on every map. `src/sim/rig.ts` is a vehicle as the physics sees it, one per `Car`; `Car` itself keeps a flat view of it (place, heading, lean) for rivals, scoring and the camera. `World.stand` puts new vehicles on the ground. A new vehicle is a new entry in `data.ts` plus testing.

- `body.ts` one rigid body, the same model whichever way up it is.
- `wheels.ts` what touches the ground: axles of sprung wheels, each spinning at its own speed, joined by front, rear and centre diffs (`diffFront`, `diffRear`, `diffCentre`: 0 open, 1 welded). Tracks are rows of the same wheels (see Tank). `revs` is how far the wheels can spin past road speed before the engine gives up, and `brace` keeps tall vehicles from tripping over their own tyres. A tyre grips with its tread and only scrapes with its sidewall (`treadOf`), and `Rig.standsOn` decides whether it can get up on another vehicle: only from above, or by rolling its tread up an edge no higher than its axle. The suspension settings (`rollGain`, `rollFreq` and so on) are turned into springs, bars and inertias in `chassisOf`.
- `land.ts` the ground under a point: humps, terrain, and the tops of walls, worked out from the walls themselves on any arena.
- `balance.ts` what a truck's driver does with the pedals beyond on and off: easing the power to hold a wheelie or a nose stand, and feeding it in gently on two side wheels, where it steers to keep it balanced as well (`steady`, on every monster truck; tyres with a `round` shoulder make it steadier). A small tilt it leaves to drop back. It never pushes on the body; grip, power, brakes and weight do the lifting. The one exception is the driver's flips off a steep ramp. In the air a truck is turned only by its own wheels speeding up and slowing down (`flywheel`). With `steady` in its handling, the driver also balances it at the wheel once it is up on two side wheels with the pedal down (`Balance.edge`): straight on it holds, the wheel put hard over the way it is leaning lays it down and spins it on its sidewalls, and off the pedal it is steered back down. `round` in `monster` is how round the shoulders of its tyres are. A vehicle with that rolls out onto its sidewalls and steers as far as a leaning wheel really does; without it, it stands on a square edge as before.
- `pose.ts` how a vehicle is lying or standing.
- `solid.ts` body and cab as 3D boxes against the ground, walls and each other. For each thing a vehicle touches there is one decision for the whole vehicle: out over the top, or back out of the side it came in by. Big tyres and tube frames give when they hit a wall (`TYRE`, `FRAME`), so a truck stops over a few frames; cars stop at once. A tubular construction (`Tubes` in build.ts) is stiff tubes with the bodywork as a skin over them, so dents and rolls hardly change the shape it lands on.

### How vehicles are built

`build.ts` is the one place that says how strong anything is. A model names its construction (`build` in `data.ts`): `unibody`, `ladder` (pickups, big 4x4s), `coach`, `monster` (tubes in a plastic shell), `tubular` (trophy trucks, and later buggies and truggies) or `hull` (welded armour plate). Each has a strength for its nose, middle, tail and roof, for its own weight, and a skin. `gauge` is thicker or thinner metal than others of its kind. Whatever is fitted in the pits multiplies those strengths (`reinforcement`), and `Structure` is the result for one vehicle.

What is drawn follows it: `src/render/inside.ts` puts the seats, wheel, dash, cage and frame of tubes inside the body, bent by the same dents and flattening. Over tubes a lost panel is a gap you see the frame through, and the roof is a panel too. `fixings` is how readily a skin tears off. The frame does not follow the skin: `settled` and `jointAt` in `src/sim/squash.ts` say where each is drawn. Bodywork goes down as far as the tubes, towards the floor of the vehicle and not the ground, and the joints only move after that. `tube` in `inside.ts` keeps each tube straight between its joints; one that would have to get much shorter kinks in the middle, then snaps, and bracing under folded bodywork snaps once the chassis has worn. None of this is felt in driving.

Every kind of hit reads it. A crash (`Damage.applyImpact`) is shared out by weight (`heft`), dents the skin by what that is made of, and hurts the frame and what is inside by the strength of the structure there. Something on top (`crush` in `squash.ts`) folds what is under it once it presses harder than that holds: weight standing there, or the work done stopping something that came down on it. Rolls and landings (`Engine.knocked`) use the same numbers. Nothing is indestructible, so never put a floor under a strength.

`layout` says where the engine, radiator, tank and steering gear are for damage, smoke and the HUD: `nose`, `tail` (the coach) or `middle` (Big Doris, all of it low down inside the frame). Weight balance is separate, in `handling`.

Getting back up: in a derby R rights a car once it has stopped, `OVER_LIMIT` seconds over and it is out, and rivals right themselves (`World.rightRivals`). In a race R puts it back on the track; rivals that are wedged (10 seconds) or up on the bank (5 seconds) are fetched by `World.fetch`: put back where they left the course, never further on. One with half its wheels gone, or that has been fetched twice without getting anywhere, is out. Between heats `pitRivals` mends whatever would stop a rival's car running before anything else.

How good rivals are on a track is `AIDriver.level`, from 0 to 1 (`LEVEL` in `src/game/ai/driver.ts` unless an event's `rivals.level` says otherwise). It is how near they drive to what their tyres can do on the best way round (`racingLine` and `pace` in `ai/race.ts`), never extra speed. Going for more than 0.96 of the grip is slower, so nobody does.

Nothing in it may depend on the game mode or the venue. Put differences in the vehicle's data or in the ground.

## Checks

`npm run check` makes sure the engine still knows nothing about the game, then drives every vehicle through scripted key presses and says if anything drives differently from `checks/recorded`. `npm run check -- --record` keeps a deliberate change. The rest:

- `node checks/go.mjs catch [vehicle ids] [bumpy] [front] [number=value]` how it lets go in a corner at speed, on and off the power, and whether letting go of the wheel or steering into it brings it back. `bumpy` is on the Proving Ground.
- `node checks/go.mjs spins [vehicle ids] [goes] [hard] [dry] [flat] [front] [why]` laps of the Proving Ground on keys: spins and rolls a km, and what came before each. Counts vary by a few either way, so give it 20 goes or more.
- `node checks/go.mjs push [vehicle ids] [how far over the stick is] [grip] [soft]` whether the front runs wide under power: full steer holding a speed and then flat out, on front wheels only and on all four.
- `node checks/go.mjs engine` the engine reaches into nothing of the game, compiles without a browser, and runs `examples/farm`.
- `node checks/go.mjs balance` grip and balance as a keyboard drives: full lock, pedals all or nothing, on dirt and tarmac. Fails if a car corners, turns or slides differently from `checks/recorded/balance.json`, grips differently beside a wall, or tips itself over. Run it after any change to `wheels.ts` or the handling numbers (`balance longhorn all` lists every test, `balance all --record` keeps a deliberate change).
- `node checks/go.mjs shows` compares the scores that rivals are given for showing off, the big jump and the sprint with what a simple computer driver really gets. `checks/bots.ts` has those drivers.
- `node checks/go.mjs career` saves every vehicle with damage and reads it back, and goes through the career's rules: money, wrecks, prizes, walking out. `career play 3 1` has a computer drive three weeks of it and says what it earns. `career night 4 1` has it do nothing but banger nights and spend what it earns on parts (slow, minutes). `career season 1 1 offroad 1` drives a whole season in one league (`bangers` or `offroad`, 0 for Local and 1 for Regional) and prints the table every week. `career parts` measures what each part does.
- `node checks/go.mjs assist Gnat rallycross` a clumsy keyboard driver with different amounts of counter steer help: laps, spins and how often the wheels go against the key.
- `node checks/go.mjs modes` everything the menu can come to: every vehicle, on every map, doing everything there is to do there, with and without caravans. Does it start with room for everybody, run, and give results? Slow; name a map, a vehicle or a game to run just those, such as `modes oval Pip race`. Run it after adding to any of the menu's lists.
- `node checks/go.mjs climb` cars driven into and leant on each other: none may ride up. A car dropped on a roof must stay there, and a tall enough wheel must still climb over one.
- `node checks/go.mjs hits` every car driven badly into every ramp face, wall, edge and corner, from all round. No hit may add energy or move a car out of nowhere. Name a car to run just that one.
- `node checks/go.mjs edges` every car half on and half off ramps, walls and fences: no shove sideways, nothing solid showing through the bodywork or tyres.
- `node checks/go.mjs sound` rolls, landings, resting and eight cars at once on every kind of map. Slow; name a part, such as `sound ramp`, to run just that.
- `node checks/go.mjs feel Gnat` what each vehicle is like in a few numbers, side by side: speed, how it turns and slides, how often it rolls.
- `node checks/go.mjs anywhere Gnat 25` one vehicle on every map: does it get about, stay inside, and last?
- `node checks/go.mjs derby 6` rounds of The Pit between rivals.
- `node checks/go.mjs race oval 3` whole races between rivals (`oval`, `figure8`, `circuit`, `rallycross` or `all`).
- `node checks/go.mjs rivals 2 upgraded 1 0.7` whole banger nights with a very good computer driver in the player's car, standard or upgraded: where it comes, who gets lapped, who starts lame or is fetched. The last two are the first night and the rivals' level. `rivals broken` is what becomes of cars that cannot drive, on the track and in the pits.
- `node checks/go.mjs side doris` (or any other monster truck) up on two side wheels: holding it, turning, spinning on the sidewalls, coming back down, and getting up there off a ramp (add `soft` for ground that ruts).
- `node checks/go.mjs truck doris` what the trucks are loved for: wheelies, nose stands, saving a roll on the tyre edges, landings, and crawling over a crest (`dustdevil` for the trophy truck; add part of a test's name to run just that).
- `node checks/go.mjs crush` Big Doris driven at parked cars from every angle, and at cars on their side or roof: does she get over, and are they flattened? (`crush bison list` for one car, naming the bad ones; `crush beryl` or `crush gladys` for a tank).
- `node checks/go.mjs crawl` both tanks at steep ramp ends and sheer walls from a near standstill, both ways round: it has to climb the first and refuse the second.
- `node checks/go.mjs weight` every weight and build of vehicle dropped on every other from three heights: how flat, how hurt and how often wrecked is each? Slow; name some to run just those, such as `weight doris longhorn,full` (the one on top, then the ones underneath; `half` and `full` are a Longhorn with a cage).
- `node checks/go.mjs show 20` crooked ramp hits in the Dirt Dome, scored: tips, saves, crash flips.
- `node checks/go.mjs events` rivals in the sprint and the desert race, and the big jump at five speeds (`events sprint 6` for one of them).
- `node checks/go.mjs freak doris dome 5` minutes of a truck thrown about at random, flagging any frame where speed, spin, place or energy changes by more than something real could do.
- `node checks/go.mjs rub gladys` two of a kind touching at speed, nose to tail, side by side and head on, dry and skimming: how far it throws them, and whether they ever come out with more energy than went in.
- `node checks/go.mjs barge Gladys` tank races with a menace in the player's seat, barging everybody on the way into the water (`barge Gladys proving 4 1 block` stops dead in it every lap): who gets home, what wrecked the rest and where.
- `node checks/go.mjs mount beryl x` tanks driven at parked cars, crushed cars and other tanks, forwards and backwards: how many they get up on and over, and at what angle to another tank's side they climb it instead of rubbing along it.
- `node checks/go.mjs beached` both tanks set down on top of a car at every sort of angle: do both tracks turn, and do they get themselves off?
- `node checks/go.mjs pace figure8 Beryl same 60` how long the physics takes to work out each step of a race, and a fingerprint of where everything ended up. A change meant only to make things quicker must leave the fingerprint alone.
- `node checks/go.mjs field race proving Gladys same 3` whole races or derbies between rivals in any vehicle on any map: who gets home, lap times, and how often they go over, are fetched back or stand still. `same`, `kind`, `cars` or `any` is who they are up against, then how many, then `tow` for caravans. `all` for every map or vehicle, which takes an hour or so.
- `node checks/go.mjs classes buggy` how close the vehicles of one class are (`banger`, `buggy` or `truggy`): seconds a lap for each on its own, on every track or the one named, against the average. A few minutes for all of them.
- `node checks/go.mjs wade` every vehicle through a trough of water and one of mud, at different speeds: how much of its weight is still on the ground, what it comes out doing, whether it sticks or rolls. `wade gladys 0.5` is one vehicle, half a metre deep.
- `node checks/go.mjs skip` the big ones driven and dropped into deep water and mud at speed: whether they skip, how hard the springs work, how they pitch, and how much of each floats at rest.
- `node checks/go.mjs ruts` soft ground: how deep each vehicle digs, how it drives there against hard ground, whether anything gets stuck in a hole, and whether the same run comes out the same twice. Slow; name a part, such as `ruts driven`. The ground is hard in the other checks unless asked: `freak doris ruts` (or `softcrush`, `pit`, `oval` and others), `show 40 0 1 1`, `truck doris wheelie soft`, `derby 6 1`, `race oval 3 1`, `events sprint 6 1`, `night 3 me 1`.
- `node checks/go.mjs rest` soft ground against hard: does everything come fully to rest in its own ruts (`rest still`), does bodywork slide over them without digging in (`rest slide`), and do tyres cross them without a jolt (`rest tyres`)? Add part of a vehicle's name to run just that. Fails if anything rocks, or is stopped short or tipped over driving straight.
- `node checks/go.mjs idle Doris` lets go of everything at random moments on a churned dome floor and waits: no pedals, so nothing may set it moving.
- `node checks/go.mjs limp` cars with a wheel gone, on hard ground and soft: they must still get away, turn and back out of their own ruts.
- `node checks/go.mjs worn figure8 duchess 4` what the ground alone does to a vehicle driving round by itself, minute by minute, soft next to hard: damage, knocks and jolts.
- `node checks/go.mjs wrecks figure8 5 1` what wears cars out in whole races (cars, walls, the ground, heat or fire) and what finished off every wreck, on soft ground or hard.
- `node checks/go.mjs ramps Longhorn` round every ramp of the dome as the ground there gets churned: nothing may knock it back that does not on a hard floor.
- `node checks/go.mjs seat longhorn 1 3` the view from the driver's seat through a whole derby (rounds, then which to start at; odd ones have Big Doris in): how near any metal comes to the driver's eyes, and how often the cab is too flat to see out of.
- `node checks/go.mjs long 1 1` five minutes on one dome floor as the ruts build up (soft or hard, then a seed).
- `node checks/go.mjs night 3` whole banger nights with the damage and pit work carried through (`night 3 duchess` with the coach in them; a fourth number picks the first night, so several can run side by side: `night 1 x 1 2`). About two minutes a night.

## Controls

Arrows or WASD to drive, Space handbrake, T tuning panel, R repair (test modes), 1 wake/park the other cars, Z/X zoom, V camera (from above, chase, and the driver's seat in the Longhorn), C four-wheel steering on and off (monster trucks), M mute, Esc menu. In the test yard L changes the diff. R also flips a vehicle back over once it has stopped.

Commit `bba2a0f` is the last version with the old flat renderer, `da8560e` the last with the old car and truck physics.
