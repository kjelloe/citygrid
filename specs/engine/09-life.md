# 09 - Life

## 9.1 Traffic you can see (V1), from the lane graph

The engine has computed a per-tile commuter load since N7 and only an overlay reads it. The
plan's V1 says: cars stream along a road at a speed that falls with load and bunch up where it
is over capacity, renderer-side, no float in state, no hash moves. Two ways to get there (D6):

**A - hashed time.** Position = `(time × speed(load) + hash(tile)) mod linkLength`. No local
state, perfectly reproducible, two clients agree. Cars never queue; a full road is a fast
conveyor of evenly spaced cars, which is not what the reference shot shows.

**B - a local car-following sim.** Union Square's `Traffic.ts` reduced to what a grid needs:
vehicles on links with IDM following (`S0 = 2 m`, `HEADWAY = 1.2 s`), a target density per link
from `tiles.traffic`, spawn at entry links and at the density deficit, despawn at the surplus,
right turns and straight-through by hash at each node, a stop line at nodes with a signal.
Cars bunch behind a signal and crawl on a link over capacity, which *is* the reference.
Local state: a few numbers per car, thrown away on reload. Seeded from the map seed so a
screenshot is repeatable at a fixed time.

B is the recommendation. It does not touch state, and the deterministic-across-clients argument
does not apply to something two players are not meant to compare.

Vehicles: the existing two `car` variants in `building-kit.js` at L2, plus a van and a bus at L3;
one instanced pool per variant with a per-instance colour from the accent palette; yaw from the
link tangent; wheels not needed below L3. Per-tier cap (8.3) and a ladder rung.

## 9.1a As built (V1, 2026-09-06)

**B**, as recommended, in `client/life/traffic.js` — with one thing the plan had backwards, found
by measuring rather than by reading.

The plan says "a target density per link from `tiles.traffic`" and "a speed factor". Density
first, speed as a modifier. Built that way it produced **the same picture at every load**: 36
cars at 8.6 m/s whether the engine said 40 or 255. Two reasons, both arithmetic:

1. **The density target is never the binding constraint.** At `HEADWAY = 1.2 s` and 11 m/s, free
   flow is 5.7 cars per 100 m. You cannot push more onto a road than that without slowing it
   down, so any `maxDensity` above it is a number the road never reaches.
2. **The entry was a plug.** A car admitted a token gap behind another braked hard, and the slow
   car it became throttled everything behind it — the tail ran at 3.8 m/s while the head ran at
   9.1. A car now arrives at the speed of the traffic and one full headway behind it, or it does
   not arrive at all.

So the coupling is the other way round: **load sets the desired speed, and the density follows
from it.** `LOAD_SLOWS = 0.65` — a fully loaded road wants 35% of the limit — with the density
target kept only as a ceiling, itself capped by what the road physically holds
(`len / (CAR_M + S0)`).

| engine load | cars per 100 m | mean speed |
| --- | --- | --- |
| 40 | 1.9 | 9.6 m/s |
| 128 | 6.1 | 6.0 m/s |
| 255 | 8.0 | 3.2 m/s |

Both numbers track the load, which is the point: a jam has to read as a jam and not as a longer
line of cars going the same speed as an empty street.

Measured: 997 cars on a 64×64 at **0.09 ms** a step, 3,660 on a 128×128 at **0.5 ms**. A car is
82 measured triangles, so cars are a ladder rung between props and markings and a resolvability
gate at 18 px a tile. `?life=0` freezes them where they settled and two `screenshot.mjs` runs of
one city come out byte identical.

## 9.1b As built (B4, 2026-09-12) — the hour, the doors and the lamps

**The hour.** `client/world/rush.js` is a curve over the light cycle's phase: 0.4 at night, about
1.0 by day, 1.3 at the two rushes (phase 0.08 and 0.44). It multiplies the per-link target in
`targetFor`, under the same `jam` cap, so a rush cannot ask for more cars than a road holds. The
phase is handed in (`setPhase`, and `options.phase` at construction so a frozen `?life=0` city
settles at its own hour); `client/life/` still reads no clock (ruling 037). `tideAt` names the
tide: `out` in the morning, `in` in the evening.

**The doors.** A lot's door is the same point the pedestrians use — `doorPoint` on the lot's front
edge — seated on the nearest block lane within 12 m, and never within a car and a gap of either end
of the link. A car spawns at a door that is EMITTING at this hour (homes in the morning, shops and
works in the evening, all of them otherwise), pulling out at half the street's speed with a headway
in front and two of the follower's behind; failing that, at the link's tail as before. A car the
density control wants gone turns in at a RECEIVING door ahead of it, indicating for the last 20 m;
failing that, the car nearest the end goes, as before. **Doors change where a car appears, never how
many** — the item's own words, and the test that holds them to it (a street with lots settles within
10% of the same street without). A first version boosted every link with frontage by 1.35: the
ordinary day went from 295 cars to 412 and the junctions filled.

**The lamps.** Two pools that ride the car bodies, unlit (a lamp shaded by the sun is off at the
hour it exists for) and shadowless. Brakes: decelerating harder than 0.8 m/s², or crawling below
1.5 m/s on a road that wants more than 2 — a queue at a red light is a line of red lamps, and on a
four-junction city only 2.5% of cars decelerate at any instant while 13% are held. Indicators: the
turn already chosen is not the straight one and the car is within 20 m of the end, or it is turning
in at a door; blinking at 1.5 Hz off the traffic clock, and always lit when life is off — a frozen
settle of 240 steps of 1/30 lands at 7.999999999999981 s, on the dark half of the blink, forever.

**Measured**, the 64-tile played city (seed 1003, forty years, 294 buildings), uncapped as at High,
120 s settled: before B4 295 cars, 25% stopped; after, 312 on an ordinary day (25%) and 432 at the
morning rush (36%). `lanes_dump` on the 96-tile city: morning 10,616, sunset 8,023, night 4,706
(night/morning 0.44 — the rush is clipped by `jam`, so the ratio is above the curve's 0.38). Door
derivation: 1.0 ms a rebuild on the 64-tile saturated city, 2.0 ms on the 96.

**Cars through each other in a junction (Q96)** predated B4 and are fixed by B8 (§9.1c).

## 9.1c As built (B8, 2026-09-12) — cars stop at a junction

Kjell, P64: *"Cars have to stop and not drive through."* Every overlap measured before was two
cars in one junction box; the per-link invariant could never see it.

**The geometry first.** A connector's control point was the node's centre, so every curve bowed
toward the middle of the box: two opposing straights came within **2.00 m** there, with car bodies
**2.2 m** wide (the kit's ±0.055 of a tile) — oncoming cars overlapped in every junction. The
control point is now where the two lane lines meet (`cornerOf`); a straight keeps its lane, 4 m
from the oncoming one.

**The conflict table** (`lanes.conflicts`): per junction, the turns whose paths come within 3.0 m
— a car's width and the sweep of its corners on a curve — except turns off one approach (a queue,
kept apart by the following model) and the same two streets driven in opposite directions (a
bend's two curves pinch, but never cross).

**The box rule** (`decideClaims` in `traffic.js`), once a step before anyone moves: the front car
of each approach, within stopping distance of its line and let go by the light and the give-way
rule, asks for its turn; it is let in only if no crossing turn is occupied or granted — including
by a car stopped at the start of its road with its rear still in the box — and the road beyond has
room. Longest-held first; after 4 s a car is owed the box; after 6 s it may queue into it with no
room beyond. A car that has just crossed the line, or is on a sibling turn in the shared start,
is in front of the next one whatever the wall says.

**Gridlock is broken by removal, never by overlap.** Where junctions are a tile apart the link
between them holds one car, and a ring of such links waits on itself. Past 20 s the longest-held
car turns off the street, one a step, and `traffic.cleared` counts it.

**Measured**, played city (64 tiles, forty years), 120 s: bodies overlapping in a box **0** with the
rule, 4–6 without; cleared 12 (day) and 19 (rush); 28–32% of cars stopped against 13–25%.
`lanes_dump` on the 96-tile city: **0 of 10,356** cars overlap and the row is a gate now; settled
9,436 → 9,042. `footprintsOverlap` (a separating-axis test on two 4.4 × 2.2 m bodies) is the one
definition every check uses — the first metric, centres under 2 m apart, counted two cars passing
1.8 m apart round a bend and missed a car sitting on another's rear.

## 9.1d As built (B11, 2026-10-04) — life survives a build

Before this, every accepted build action threw away every car, person, train, boat and aircraft in
the city: each holds an id from a graph that a rebuild renumbers, so `worldChanged` recreated the
lot and the streets refilled over the following seconds. A player saw the traffic blink; in a room
it would have blinked whenever anybody built anything.

Each life system now answers `snapshot()` — its entities keyed by the model's own keys (§4.6b),
with their position and heading — and takes a `carry` on the way back in. The rule, in order:

1. the **key** matches: the same lane at the same metre, the same pavement at the same step;
2. the key is gone (its street was split): re-seated **geometrically** at its own position, on a
   lane heading the way it was heading;
3. nothing near: dropped, which is what "a car whose link is gone leaves" means for a road that is
   really not there any more.

A person's journey is re-planned rather than carried, because a route is a list of node ids in a
graph that no longer exists — and `plan` is deterministic in the person's id, so the same person at
the same hour chooses the same kind of errand again. Their `phase` *is* carried: it is where their
legs are in the walk cycle, and a crowd that re-phases together reads as one object.

**Services are deliberately not carried.** An engine or a patrol holds a route of link ids, and half
a route is a vehicle driving down a street that no longer exists; an engine exists only while its
fire does and a patrol re-routes from its station, so re-dispatching is the correct recovery — and it
is one or two vehicles rather than hundreds.

Measured (`lanes_dump`, the deputy's played town): **189 of 189 cars and 400 of 400 people** across
a tile that extends a street and across a tile that splits one, the split re-seating one person 1.3 m
from where they stood. In the browser (`budget_gate`): 40 of 40 cars over one more road tile.

## 9.2 Signals

Nodes with degree ≥ 3 on a corridor of `road` kind get a two-phase cycle (Union Square:
60 s) with a hashed phase offset. **Narrowed by A51 in T1**: only where two real streets cross —
four arms with a corridor of more than one tile on each axis. Everything else is give-way, and
the through road (the axis with two arms) holds priority. `isSignalled` and `givesWayAt` in
`client/world/signals.js` are the one place both rules live, because the lane graph, the heads
and the pedestrians all have to agree with them. At L2 nothing is drawn; at L3 a signal head per approach with
the lit lamp as an emissive bucket swap. Pedestrian walk phases feed the nav graph.

**Built (V8, 2026-09-07.)** `client/world/signals.js` — pure — decides where a head stands (on
the kerb, on the near right of its arm, back at the junction box where a driver can see it),
where the zebra's bars go, and which of the three lenses is lit. The head's POST and HOUSING are
baked into the chunk with everything else; the LENS is not, because it changes three times a
minute — `baker.signals` records where each one is and `scene.js` poses an instance there
coloured from **the same `phaseAt` the cars read**. Two answers to "which way is green" would be
a car driving through a red one, and it would be visible for exactly the second it took.

The crossing bars are painted only where there is a light: a zebra with nothing to stop the
traffic is a lie about who has right of way (A33). The pedestrians already wait at the same
signal (§9.3), so the light, the queue and the person standing at the kerb are one fact.

Cost, measured on the saturated 96×96 at High: **1,920 triangles a chunk** — four heads and
twelve bars at sixteen junctions — and the lens is an OCTAHEDRON rather than a sphere, because
36 triangles for something two pixels across took the night frame's ladder a rung further down.
Drawing them surfaced something nobody had seen: **every junction on an ordinary city grid was
signalled**, true since E1 and invisible while nothing stood there (Q67). A51 narrowed it in T1 —
on the deputy 64×64 that is 1,126 signalled junctions down to 41 — and an unsignalled junction
keeps its crossing bars and loses only its heads: a zebra is where people cross, a head is what
stops the traffic, and at a give-way junction there is nothing there to stop.

## 9.3 Pedestrians

Union Square's `Pedestrians` is a role state machine over a nav graph with grid-hash separation
and an instanced procedural rig. For a street mode in City Grid the useful subset is:
commuters between a lot door and the map edge, shoppers between commercial doors, waiting at a
signal, sitting on a bench. Density from the building's `occupancy` and level. L3 only, capped
by tier, the rig simplified to a two-part body with a walk-cycle bob.

**Built (E7, 2026-09-07.)** Two modules and a kit piece, all pure and all in the shape the
traffic already has (ruling 037): nothing is state, nothing is saved, and every choice a person
makes is a hash of an integer that is already in state.

`client/world/nav.js` derives the graph. A **walk** edge is one side of one corridor, offset
`road.width / 2 + road.sidewalk / 2` and trimmed a junction box short at each end — the same
`offsetPolyline`/`trim` the lane graph uses, now shared through `client/world/polyline.js`. A
**cross** edge spans the carriageway at a node and carries that node's signal axis, so a person
waits at a red the same light the cars are going through. A **corner** edge joins two corridors'
pavements round a junction. A lot's **door** is a point ON a walk edge — the outer end of E5's
path, projected — rather than a node, because a door node would split every pavement it sat on.

`client/life/pedestrians.js` fills those pavements. **There is no route planner, deliberately**:
a person picks a successor edge at each junction by a hash of their own id, exactly as a car
picks its turn, and the doors decide where people enter and how many (`ped.perOccupant` of a
building's occupancy). That gives crowds outside busy buildings, people waiting at red and
nobody walking through a wall, for the cost of a hash. Roles, benches and real door-to-door
journeys are **Q62** — **built in B5** (§9.3c): the crossers still walk this way; commuters,
shoppers and sitters follow one route search per journey.

Three things the summary above does not say, all of them found by looking at the render:

- **The cap is spent nearest the eye.** It is a budget, and a budget spent off screen buys
  nothing: filling pavements in derivation order put 39 of 120 people more than 250 m away with
  two on the street underfoot. Pavements are sorted by their nearest DOORWAY to the eye — not by
  where the pavement starts, because a corridor is 300 m long and its first point says nothing
  about where its people will be — and each is filled to its own capacity before the next.
- **A fractional demand is hashed, not rounded.** The cars' `here + 0.5 < target` copied over
  meant a pavement outside an ordinary house asked for 0.24 people and got none, so a city of
  houses had nobody on it at all.
- **Cars yield, the walker goes anywhere** (A45). `traffic.yieldTo` takes world points — people
  on crossings, plus the player's own walker in street mode — and `ahead()` treats one as a
  harder wall than a red light. The collision world deliberately never keeps a person off a
  carriageway.

## 9.3b As built (B7, 2026-09-12) — the crowd seen from the air

E7's crowd is 120 people spent nearest the eye and drawn from 50 px a tile, which the city camera
reaches only on a big screen — so from the air a street with people on it had nobody on it.

**Two crowds over one nav graph.** The **city crowd** (`createPedestrians({ spread: true })`) fills
every pavement towards its demand, in an order hashed from the pavements, and never thins for being
off screen: how many exist is a function of the city and `pedCapCity` (Low 0, Medium 200, High
600) and nothing else, and the camera decides only which are drawn (D7). E7's crowd is unchanged
except that it reads the city crowd's count per pavement (`reserve`) and tops a street up to its
demand instead of doubling it. Both walk the same edges at the same pace, and both are handed to
the cars at crossings.

**The figure** is `client/world/figure.js`: twelve triangles — a tapered three-sided body with a
lid and a floor, and a pointed three-sided head in a lighter shade — 1.84 m tall, faceted, never a
billboard. Pure, so node checks the count, the size and that every face winds outwards;
`building-kit.js` only hands the faces to three.

**Which figure, where.** `figureAt(x, z)` in `scene.js` asks what the SPOT resolves — E7's person
from 50 px a tile, the figure from the air from 30 (`RESOLVE.pedsCity`), nobody below — so a person
the camera zooms in on keeps their stride and changes detail. Under perspective the frame plan does
not cut the city crowd at the target's zoom, because the foreground is finer than the target: at
40 tiles across the target read 27 px and the first version dropped all of them while its counter
reported 167. The ladder drops the crowd straight after E7's people.

**Measured**, the 64-tile played city (forty years), High, 1920×1080, city camera at pitch 30:
at 20 tiles across **570 of 600 posed** (297 as the figure from the air, 273 as E7's), and
**1,041 pixels** that are magenta only in the magenta shot; at 40 across **167 posed** and 184
pixels, +2,004 triangles (167 × 12). What that looks like: at 20 across a person is an upright tick
about two pixels by five, at 40 a one- or two-pixel dot strung along a pavement — life on the
street rather than figures, which is what thirty pixels a tile buys.

## 9.3c As built (B5, 2026-09-14) — people with somewhere to go

**Roles.** `roleFor(id, zone, phase)` in `client/life/pedestrians.js` — a function of the person's
id, the kind of door they come out of, and the hour (`tideAt`, the same clock the traffic keeps):
in the morning tide somebody leaving a home is a **commuter** bound for a workplace; in the
evening tide everybody out is a commuter going home; at midday half are **shoppers** (bound for
a shop door, never a house), a fifth **sitters** (bound for a park's middle, where its paths
meet, or a shop's door and its bench) and the rest **crossers**, who walk E7's hashed way — as
does anybody for whom no route exists. Nothing is state (ruling 037).

**Journeys.** A target is chosen by hash among the twelve nearest ends of the right kind, and the
route is **one search per journey** on `nav.js` (shortest by length, cached by its two ends,
refused beyond 700 m), not a choice at every junction. A person follows it — waiting at a red
light as before — and goes indoors at the target door; a sitter sits there 30–90 s first. An
evening commuter asked for by a HOME's pavement walks back to it from a workplace nearby: the
crowd is filled by what doors ask for and a shop asks for nobody, so without this the evening was
98% wanderers and nobody going home.

**The population invariant.** Everybody counts for the pavement whose doors asked for them
(`origin`) until they go, wherever they have walked — the fill, and the `heldOn` another crowd
tops up against. Counted where they stood (E7), a person who walked off their street left it
looking empty, it asked again, and the crowd grew: 24 people for a demand of 24 became 47 in a
minute on the test town, and the played city's night was 259 people, 87% of them wanderers, for
pavements asking for about ninety — the pavements that ask for nobody (crossings, corners,
shopfronts) were absorbing them. That was E7's, not B5's; the journeys made it visible. **So
`ped.perOccupant` is 0.15, not 0.05:** the streets everyone had judged since E7 and B7 held three to
four times what 5% asked for, and held to it the played 64×64 had 86 people and an empty street.

The cap and the nearest-eye fill are E7's, unchanged. Held to its demand, the city crowd (cap 600
at High) covers a played city's whole demand — 86 people on the deputy's 64×64 — so the near crowd
tops up nothing there; near the eye the city crowd's own people are drawn as E7's person (B7), and
`budget_gate`'s street-zoom check counts both crowds. `lanes_dump` prints the roles by hour on the
deputy's 64×64.

## 9.4 Ambient motion

Higashiyama's rule: restrained. Trees sway a little, a flag moves, smoke from an industrial
stack drifts, a crane on a construction site turns. Nothing bounces, nothing pulses. Each is a
per-frame uniform on an instanced pool, not per-instance work.

## 9.4b As built (S6, 2026-09-13) — ambient motion

Restrained movement where the eye expects it, all on one clock and all still when it is:

- **The formulas and numbers** are `client/world/motion.js` (pure, tested): tree sway (4% of the
  tree's height at the crown, a slow sine), a turbine rotor, a flag's ripple, a crane's slew, and
  six-puff smoke columns that rise, drift downwind, grow and fade. Sway, rotor and crane are exactly
  zero at t = 0; smoke and flag hold a rest pose that depends on nothing but the instance.
- **The shader** is `client/render/motion-material.js`: a patch chained onto a pool's existing
  `onBeforeCompile`, its numbers injected from `motion.js`, one shared `uTime`, a program-cache key
  per kind. No per-instance work — the phase comes from where the instance stands, and a puff's
  place in its column from its instance index. It never imports three, so node tests it.
- **The clock** advances in `scene.js` only while life is on. Reduced motion already turns life off
  (`game.js`), so one rule stills both; two `?life=0` shots are the same bytes.
- **What moves:** the instanced trees; a rotor on a wind turbine's hub (its three blades left out
  of the building at both zooms); smoke from the coal and gas plants' stacks and from any burning
  building; a flag on a fire station, a police station and a hospital; a crane on every building
  site. Posed with the building, in the frame it was drawn in — the street builder's for a baked
  lot (`civicPointOnLot`), the instanced kit's otherwise — so the rotor sits on its nacelle at every
  zoom. The first version posed only instanced lots, and at a close city view, where the lots are
  baked, the gate found no rotor and no smoke at all.
- **Corrected (B1b, 2026-09-18): the smoke had never drawn a visible pixel.** Two defects, both
  invisible to a gate that counts instances. (1) The shader's `vMotionRound` was a LENGTH per
  vertex, and every vertex of the two crossed quads is a corner, so all four carried 1.41, the
  fragment interpolated 1.41 everywhere and `smoothstep(0.35, 1.0, 1.41)` took alpha to zero across
  the whole puff — the coal plant's column included, which is why `smoke-S6-smoke-t2.png` has the
  plant dead centre with nothing above it. It carries the VECTOR now and the fragment takes its
  length. (2) A burning building's column was placed at `h + p.height`, which adds a geometry SCALE
  to a height in tile units: 28 m above the roof of a two-storey house, off the top of the frame.
  Both renderers now compute the roof in metres from the same fields the facade is built from. The
  instance scale multiplies the shader's rise and drift as well as the puff, so a fire's column is
  1.6 and not more — 3.5 stood a hundred metres up and drifted over the river.
- **Not moving:** the trees baked into street chunks. They are merged meshes with no per-vertex
  height above their trunk, and giving them one is a baker change the item did not ask for.

`tools/motion_shots.mjs` is the gate: two frozen shots byte-identical, the turbine and the coal
plant alive at two times, and a flag and a crane actually drawn.

## 9.4a Sound, at eye height (V8, 2026-09-07)

`ambienceFor` is a property of the CITY — population and congestion — and it is the right answer
from the city camera. At street level it is the wrong question: a busy arterial and a cul-de-sac
two streets away are the same city and very different places. `streetAmbienceFor` takes the
engine's own `tiles.traffic` under the walker and adds it to a third of the city's level, so the
city is a floor and the road under your feet is what changes. Both numbers are hashed state, so
§9.5's rule holds: a muted client and a loud one stay hash-identical.

## 9.5 What life must never do

- Read anything but `state` and its own local memory. It never issues a command.
- Cost anything when the tier says off: `Config.noLife` in Union Square exists for the QA
  capture; the same flag freezes life for a deterministic screenshot here.
- Enter the hash. `tiles.traffic` is the only coupling and it is one-way.

## 9.6 Review round after E3 (2026-09-06)

- A car in a junction takes the desired speed of the block link it came from. `traffic.js`
  looks it up by `link.from`, which for a turn link is a **node** id in a map keyed by **link**
  ids, so a car in the box gets an unrelated street's speed or the limit (R1: carry the speed
  on the car when it enters a turn).
- The car pools must be marked visible after `pose`, not before: `updateInstances` sets
  `visible = count > 0` and the moving cars are pushed afterwards, so a variant with no parked
  car in view draws no moving cars either (R1).
- Spawning happens at the tail of any under-target block link, which is "out of the last
  junction"; despawning takes the car nearest the end. Both read as plausible at city zoom and
  will not at street level. E7-time question: spawn only on `entry` links and at the map edge
  of the view.

## 9.5 The vehicles with an errand (B3b, 2026-09-24)

The traffic of §9.1 is ambient: a car appears on a link in proportion to its load and leaves at the
end of it, and none of them is going anywhere. `client/life/services.js` is the other kind.

- **A fire engine a fire**, from the nearest station, along a Dijkstra route on the lane graph —
  the one planner this lane builds, run once an errand rather than once a frame. Fires group into
  connected calls: B1a made fires spread, and four tiles of one fire is one thing to drive to.
- **A patrol a police station**, driving the worst crime it can REACH within twelve tiles, then the
  next, as a loop. It continues from where it stands rather than from the station door.
- **Vans by the ground around a link** (`VAN_SHARE`): one in eight anywhere, up to five in eight
  where the tiles beside the lane are industrial. That is the item's "trucks in proportion to the
  industrial share", and it is why a factory street reads differently from a terrace.

**And a route it did not find is remembered** (CG10, 2026-11-18). "Run once an errand" was the
intention and `muster()` runs every frame, so an errand with no route — an outbreak no clinic can
drive to, a beat on an island, a station on the wrong network — was searched again on every frame:
up to eight starts by eight ends is **64 Dijkstra runs of up to 20,000 pops, sixty times a second**,
for an answer that cannot change. Two sets inside `createServices` hold the failures (`noLeg` by the
two link ids, `noErrand` by the two points), which is sound because **the lane graph is fixed for
that object's life** — `scene.js` builds a new one on `worldChanged`. Nothing is remembered about a
journey that succeeded: that answer is the vehicle. Measured on the saturated 96, the same city back
to back: **mean 7.654 ms → 0.104 ms** with an identical fleet, and `lanes_dump` prints the step with
a 1.5 ms budget that fails the old code.

**Routing on this graph needs three habits**, all learned the hard way on a played city: try the
nearest FEW lanes at each end, because the graph is directed and the lane nearest a door may head
away; keep only starts you can drive off (`next`) and ends you can arrive at (`preds`) — the three
lanes nearest one station door were kerbside stubs reaching only themselves; and treat the
destination as a ranked list, because the road network has more than one component (8,426 links in
the main one, ~476 in stubs and islands) and the worst crime in reach may be on an island.

Outside the car cap, and never a function of the camera (D7): what exists is the city's business
and the bounds decide only what is drawn.

## 9.5 The train (T3, 2026-09-26)

`client/life/train.js`. One train a rail corridor, and **not on a lane graph**: a lane is a
direction on a road with a stop line and a junction box, and a train that followed `links` would
need a second graph over the rail corridors to say nothing the polyline does not already say. A
train is an arc length along the corridor and a sign.

- It enters one carriage back from an end, so the first thing a viewer sees is an arrival.
- It stops where a station projects onto the track — the platform is derived, never stored — and
  stands there for `rail.dwell` seconds.
- At the far end it runs off, turns round out of sight and comes back. One train serves a line in
  both directions rather than a second appearing from nowhere.
- `update(dt)` takes its seconds from the caller and nothing in the module asks the machine for the
  time, so `?life=0` freezes it where it stands and a screenshot is deterministic (D7, ruling 037).

All of it is asserted in node (`test/train.test.js`), because the only other instrument is a
screenshot of something moving, and a screenshot of something moving is a screenshot of something
standing still.

## 9.6 Boats (T4b, 2026-09-26)

`client/life/boats.js`. Three kinds, one module, because they are the same arithmetic:

- **Moored**, at a marina: in the water ORTHOGONALLY beside it, two berths a tile, each nudged
  along by a hash. They do not move. The whole ring put hulls diagonally off the building and a
  straight bank came out as a row of white blocks — cargo on a quay, not boats at a pontoon.
- **Sailing**, two or three a body, on water at least `CLEAR_OF_SHORE` tiles from land. A hull looks
  its own LENGTH ahead before it moves and turns through eight headings until one is clear, so it
  turns before its bow is on the beach. A boat in a pocket with no clear heading turns on the spot,
  which is a boat in a pocket.
- **Plying**, a ferry or a cargo ship: a breadth-first walk over the water from the berth beside its
  building to the nearest map edge, travelled by arc length through `sampleLine` — the same
  function the train takes along a rail corridor. NOT a straight line: that refused any terminal
  behind a headland, which is a limitation nobody asked for.

`update(dt)` takes its seconds from the caller and nothing in the module asks the machine for the
time, so `?life=0` freezes every hull where it is (D7, ruling 037). The invariant worth the test is
that a boat never crosses a shore, asserted over ten simulated minutes on a bay with a headland —
a vessel in a field is the most obvious defect this slice could ship, and a screenshot of a still
boat cannot tell you whether the moving one ends up in one.

## 9.7 The movers have shapes (S17, 2026-10-06)

B3a gave the car three bodies, a glazed cabin and round wheels; T5b gave the aircraft a fuselage,
swept wings and a fin. Everything else that moves was built from `slabGeometry`: a marina was a row
of white bricks on the water and a train three grey bricks on the line.

`client/world/mover-spec.js` is the pure half — parts in metres, per kind, with a triangle ceiling
each — and `moverGeometry` in the kit turns a spec into one pool geometry:

| | parts | ceiling |
| --- | --- | --- |
| sailing boat | hull, tapered bow, deck, cabin by hash, mast, sail | 84 |
| moored boat | the same with its sail **furled** | 84 |
| ferry | hull, bow, superstructure, bridge, funnel | 110 |
| cargo ship | hull, bow, bridge aft, funnel, four or five rows of containers by hash | 160 |
| carriage | body, roof, two bogies, a window band each side | 110 |
| locomotive | short body, cab, windscreen, roof | 120 |

**The sizes come from the config.** `boat.hullW` and `boat.hullH` are in `data/cityviewer.json`
because what passes under S13's bridge has to fit under it; a kit that invents its own hull is a kit
that can sail through a deck.

**A pool per shape, not per colour.** A moored boat and a cargo ship were a sailing boat and a ferry
with a different instance colour. `client/life/boats.js` poses into `pools.moored` and `pools.cargo`
now, with `?? pools.boat` behind them — and `test/pools.test.js` checks those names against the
pools `instances.js` makes, because a fallback is exactly what hides a typo.

**And the estimate has to know.** `test/lod.test.js` refused both new pools the moment they existed:
"a term missing from the estimate is a term the budget cannot trade away". They are hulls, and
`counts.hulls` already covers every hull posed.
