# City Grid — what this is, at this commit

*Written for two readers: somebody about to play it, and somebody about to work on it. Every
other document in this repository says what the game is meant to be. This one says what was
measured when somebody last looked, which is a different claim and the only one you can check.*

- **Commit:** `229dbf1` on `dev_night`, after **the whole of v1.0 bar the evening, and the whole
  of fastengine's audit bar one half of one item**. Re-stamped 2026-11-15 from `4d4bacd`, which this
  page had named since 2026-10-13 and which was 51 commits behind — `test/docs.test.js` is what
  said so, at the fifty it fails past. What landed in between: **every P1 and every P2 of the
  native-client audit** (CG1–CG8, CG25, CG29, CG47, CG65–CG68), the menu and keyboard review
  (CG95–CG102), and S24/CG90, which found every box in the renderer wound inside out. The claims
  below were re-read against this commit; the balance era is untouched, because none of those items
  changed a rule the deputy plays by. **Since then (2026-11-15 to 11-20) the P3 tail has been coming
  down as well**: CG9–CG18, CG63–CG64, CG10 and G6/G7 — undo that takes back the last thing you did,
  a bulldozer that removes a building, a deputy that asks the city what it owns (era 32), service
  vehicles that stop re-searching routes that do not exist, three renderer bugs the native port
  copied, trains and boats culled on one axis, a ferry that no longer starts its day waiting, and an
  Escape that no longer builds the road it was cancelling. What `4d4bacd` was, and still is under it: the room a
  player can host, join and play in (X0–X4i), the deployed server and its gates (M12, K6d), **the
  phone before the evening** (K6a–d, K7, K8 — gestures instead of key names, one rail, Copy link,
  a save a finger can load, every control at 44 px), a shadow you can see (S22d), and the rules a
  region plays by on a screen (X8). **`main` is the release and `dev_night` carries what has landed
  since.** `main` was pushed again since and stands at **`856b67c`** — `dev_night` minus the eleven
  commits after it (M12b and the rounds since), and **pushed without the v1.0 tag**, which is M7b's
  and waits for the evening. This page named a commit **129
  behind** until 2026-10-04, with every number on it measured against a game that no longer
  existed, so `test/docs.test.js` fails past fifty commits of drift rather than printing a note
  nobody reads (M7).
- **Date:** 2026-11-20 (the claims above; the balance era below is era 32's, 2026-11-17)
- **Balance era:** era 32 (`reports/balance-era32.md`), measured 2026-11-17. G7: what the deputy
  owns is asked of the city, not of a tally — `deputy.stations`, `marinas` and `terminals` were
  one-shot gates on counters nothing decrements, so a rail station, marina or ferry terminal a fire,
  a flood or a bulldozer took was **never rebuilt**, and a deputy new to a city (every regency,
  every room restart) built a **second** one. The move tracks how often a city loses one:
  demanding-64, with 901 disasters over 200 games, gains **+4.6% population at p25** (1444 → 1511),
  +7.9% at p75 and **+6.9% treasury at p25**; relaxed +2.3%; steady flat on population and +1.4% on
  p25 treasury. The no-disasters arm moved by a tenth of a percent, which is the honest part:
  `options.disasters` turns off `disasters.js` and not `fire.js`, so a station can still burn down
  there. The deputy spends more and ends richer, because a station and a terminal are gates — the
  railway it refused to rebuild was costing its city about five percent of its people and its money.
  Every arm still ends **200 of 200 living cities**, 0 emptied. The null arm is the soak: three
  forty-year cities that never lose one of the three hash byte-for-byte across the slice. A fourth
  gate of the same shape — the one trunk avenue — is derived too, and the sweep was run **twice** to
  attribute the move: with the three buildings alone and with all four, byte-identical in every row,
  so the whole of the move is the buildings and the avenue is correctness no 800-game sweep can see.
  **And the four-seat re-measure is done** (`reports/region-era32.md`, 2026-11-26, 2,000 games in
  fifty minutes on the first quiet box in a week): the era's claim holds at four seats and the
  disaster-prone arms move most — demanding-64's default population 3905 → **4046** (+3.6%) — with
  `no-mutual-aid` the largest move on both configurations (steady 4087 → **4265**, +4.4%), because
  with aid off a seat depends entirely on its own stations, which is what this era gives back.
  Fairness is unchanged: treasury spread 66% and 64% on steady for the two money arms against 1% for
  the default, and 200 of 200 living cities with 0 seats holding nobody in every arm. Era 31's
  region report stays on disk as era 31's record.
- **Era 31** (`reports/balance-era31.md` and `reports/region-era31.md`), measured
  2026-10-09. X4g made the three multiplayer options that divide a region into rules — `splitRule`,
  `mutualAid`, `disasterAid` — which **no single-seat sweep could have measured**, because at one
  seat all three are arithmetic identities. So the era brought a second instrument: four seats,
  four deputies, five arms, 200 games each. `splitRule: population` takes the treasury spread
  between seats from 1% to 70%; withholding mutual aid costs the region **10.5% of its money and
  4.1% of its people** and leaves it less fair as well as poorer; `disasterAid` pays relief 43
  times against 13 and changes nothing else at all. Singleplayer is **byte-identical to era 30** in
  every population and treasury quantile, bar five relief payments of 200 demanding games.
  **Re-run on 2026-10-12** (D11) with the firing rates in the report: one of the five arms turned
  out to be the null arm with another name, because A142 had made a split divided equally the
  default. It measures a **separate** treasury now — a purse per seat, 101% spread against 2%, and
  four times the relief payments — and the lobby still offers a row for none of these rules (X8).
  Era 30 was L2 and D8b, with **two arms beside it** (`balance-era30-arm-{bulldoze,quests}`)
  because two rules moved at once. Era 30 is L2's price for clearing ground — a bulldoze costs 5 before
  difficulty scaling, so **relaxed 3, steady 4, demanding 6**, where it was 0, 0 and 1 — and D8b's
  quests, which the tools had never loaded. Both are **economically invisible to the deputy's city**:
  population 1811 / 1710 / 1543 / 1572 against era 29's 1811 / 1710 / 1545 / 1572, and a treasury
  13,600 to 17,500 higher on four to five million, which is the quests' reward money. With disasters
  off the price changes **nothing at all** — the deputy only bulldozes to clear a ruin.
  **Before it, B14 changed what the deputy builds** — it refuses a street where one already runs
  within `deputy.blockTiles` of most of the run — so every number in the project moved and era 28's
  are void rather than roughly comparable. Median population 1,710 and treasury 3.95M on
  `steady-64`; the paved share of a played 64 falls from 31–40% to 19–34% and the side-by-side
  street pairs roughly halve, which is what the item was about. Numbers from an earlier era are void — and the frame
  numbers further down are renderer measurements, which belong to no balance era. This line said
  "era 1" until P91, five eras after the data stopped agreeing with it, because the doc test was
  pinning the words rather than reading `data/balance.json`.
- **412 commits**, one per slice, no squash and no merge commits. Twenty-two of them were
  reconstructed in one sitting from two days of uncommitted work, which is a thing this page records
  rather than hides: see `dev-log.md`, "The two days, committed".
- **2,318 tests**, green twice in a row on every slice (`./test.sh`), and **seventeen gate sets** —
  `quick`, `screens`, `hands`, `access`, `render`, `lanes`, `budget`, `shots`, `transport`, `kits`,
  `sim`, `sweep`, `region`, `release`, `film`, `room` and `wire` — every one of their budgets
  re-measured on a quiet machine at
  era 30 (M9), most of them downwards. `region` is era 31's: a four-seat city played five ways,
  because the options that divide a region's money cannot be measured at one seat. `release` is
  X7's: eight scripted clients on one region, which is the wave's own gate.

## Running it

```sh
./run.sh            # then open the printed URL — it boots straight into a playable city
./test.sh           # the suite, twice; a slice is not done until it is green both times
```

Build a road, zone beside it, place a power plant and a pump, and watch it grow. One finger
paints when a tool is selected and pans when none is; two fingers are always the camera. Tap
with no tool to inspect a tile. Press **F** in the street, or zoom past the closest span, to
stand in it.

There is no build step, no bundler and no runtime dependency in the game itself. `three.js` is
vendored and pinned; `ws` is the server's only dependency.

## What works

- **The singleplayer MVP.** All thirteen of `specs/gamedesign.md` §24's acceptance criteria pass
  as a script, driven by real pointer events on the real page, on desktop and on a 390×844 phone
  (`node tools/mvp_acceptance.mjs`).
- **A deterministic engine.** `apply(state, command) → state`; integer state, a seeded PRNG
  inside it, no I/O and no clocks. One hash function is the save checksum, the desync detector,
  the replay verifier and the multiplayer acceptance gate at once.
- **Offline.** A service worker precaches every file the game is made of, and a returning player
  gets the new build (`offline_smoke`, `update_smoke`).
- **The renderer**, rebuilt over twenty slices as *cityviewer*: three styles, two projections, a
  street camera you can walk in, baked street chunks at eye level with facades, shopfronts,
  props, pedestrians, traffic, signals, water and a time of day.
- **And the sun crosses the sky** (S22). It did not until 2026-10-08: the key light's x and z were
  constants, so every shadow in every city at every hour fell the same way and only their length
  changed. The azimuth now rides the same wall clock the four composed presets do, over a quarter of
  the sky, in steps small enough that the shadow texel grid holds still between them — and a moon
  takes the night on its own arc, half a turn away, so a night shade falls the other way.
  `tools/sun_shots.mjs` reads the light's position out of the page at three hours rather than
  judging by pixels: 125.7°, 146.3°, 166.9°.
- **The simulation is off the render thread.** `worker/sim-worker.js` owns the state and the page
  holds a mirror patched from the tile layers that changed; `tools/worker_smoke.mjs` plays the same
  46 commands and 200 ticks on both arms for the same hash, and `?worker=0` is the lever that
  forces the local one. Every change to the city is a command — undo included, since W4.
- **A multiplayer room a player can play in** (X0 through X4e, 2026-10-06/08 — A125 was lifted on
  2026-10-07 as A131). A player hosts from the new-game screen and sends somebody the address bar;
  the guest joins by a six-character code or watches without taking a seat. On screen: whose ground
  is whose, the territory overlay with a legend that names each seat, an inbox for the neighbour who
  asks to clear your road, a standing answer so the month can answer for you, a ping, chat, a
  roster, and a seat that is still yours for two minutes after you close the tab — then the deputy
  plays it, then the ground goes to the commons. A room nobody is in stops playing.
  `tools/room_smoke.mjs` drives **eight browsers** through all of it on the real server, one of
  them a 390x844 phone (X7), and since CG9 a burst of **twenty-five commands in one second** —
  every post answered, nineteen `ok` and six `rateLimited` against a limit of twenty, nothing left
  pending, which is the only place a real page, the real transport and the room's own limiter meet;
  `tools/room_soak.mjs` plays **five city years with two real `ws` clients and ends on one hash**,
  checked every sim-month, and `room_churn` takes a seat away and gives it back over 5,586 frames
  with nobody diverging. A demolition request is state, a command and a hash; a room survives a
  restart.
- **A build action costs 28.6 ms** of derivation instead of 98.3 (W6a, W6b), and the city no longer
  blinks through it: every car, person, train, boat and aircraft keeps its place across a build
  (B11), because a derived thing's identity is its geometry rather than its index in an array.
- **And since `main` was pushed** (on `dev_night`, measured but not released): a road crosses water
  on a deck with clearance for a boat under it, the shore is a bank rather than a quay, a street's
  verges are green from the air, rain falls at street level, a railway cuts and embanks instead of
  following the ground, the deputy will seek a river crossing when its own bank runs out, a street
  that stands a storey above the water has a faced wall with a coping, there are people on the
  pavements outside shops and schools at last (every non-residential building asked for nobody until
  B10), the whole thing can be rendered as a sixty-second film from a shot list, an ambulance
  answers a sick block and the traffic pulls over for it, a storm throws lightning and a downpour
  floods a stretched water network, and a city in trouble can borrow against its rank and pay it
  back.

## The numbers

Every number below is from this commit on **SwiftShader**, which is software rendering. Nothing
here has run on a phone, and the frame-time governor exists for phones — see "what is missing".

**The triangle budget** (`data/cityviewer.json`, ruling 040 — the tier changes rendering only,
never the simulation):

| Tier | Triangles | Frame target | Street chunks | Cars | People (near / from the air) | Lamps | Post |
|---|---|---|---|---|---|---|---|
| Low | 40,000 | 40 ms | none | 60 | 0 / 0 | 0 | — |
| Medium | 140,000 | 40 ms | 4 | 200 | 40 / 200 | 5 | pixel |
| High | 400,000 | 20 ms | 9 | uncapped | 120 / 600 | 8 | pixel, ink |

The frame targets are thresholds with headroom, not refresh intervals: 20 ms is 60 fps with a fifth
of a frame of room, 40 ms is 30 fps with the same. They were the intervals themselves until D5,
which is what made the governor spend its whole ladder on a machine hitting 60 fps exactly.

**The gates**, all green, through the runner (`node tools/gates.mjs <set>`):

Measured 2026-10-08 at this commit, on SwiftShader, **one set at a time with nothing else
running** — a set measured beside another measures the machine, and three reds in one day were
exactly that, so the runner prints `NOT ALONE` when another node process is alive (M9). A gate time
is only comparable within an era.

| Set | Gates | Time | Budget | What it is |
|---|---|---|---|---|
| `quick` | 8 | **150 s** | 240 s | does it boot, keep a city and come back — eight cheap smokes and the §24 script (M14), and three save slots that are three cities (M18) |
| `screens` | 1 | **240 checks** | 300 s | the interface driven: `ui_smoke` — every button hit-tested, every overlay rendered, **every funding dial turned and both sides of every camera pair pressed** (M18). Split from the played half at CG63b |
| `hands` | 1 | **104 s** | 210 s | the interface PLAYED: `play_smoke` on a mouse viewport and a phone — a road, a zone, an avenue, a building, the bulldozer and undo, all by pointer |
| `access` | 2 | **152 s** | 360 s | the interface audited: `reach_smoke`, `a11y_smoke` (M14) |
| `render` | 3 | **6 s** | 60 s | the two walks and `passability` |
| `lanes` | 1 | **39 s** | 240 s | `lanes_dump` — 211 s at era 28; B14 shrank the hilly city under it |
| `budget` | 1 | **277 s** | 330 s | `budget_gate` — three tiers, two projections, four spans, two viewports |
| `shots` | 9 | **303 s** | 390 s | the world lane's picture gates, each counting what it photographed |
| `transport` | 4 | **268 s** | 330 s | T1–T4's pictures |
| `kits` | 6 | **395 s** | 480 s | one picture per catalogue definition, per kit, per role, per street |
| `film` | 1 | **116 s** | 180 s | the sixty-second storyboard, every frame counted for triangles and for life |
| `sim` | 2 | **354 s** | 450 s | `disaster_soak` and `traffic_gate` |
| `sweep` | 1 | **628 s** | 780 s | the 200-game balance sweep, which is the only gate that writes a report |
| `region` | 1 | **146 s** | 300 s | four seats, five arms: the sample that says every multiplayer rule still reaches a city (X4g) |
| `room` | 1 | **167 s** | 240 s | eight browsers in one room, one of them a phone — the room as a PAGE (X8's split) |
| `wire` | 2 | **106 s** | 180 s | `room_soak` and `room_churn`: one order, one hash, a seat left and taken back — **re-run 2026-10-30 on the new `ws`: 107 s, green** |
| `release` | 1 | **60 s** | 180 s | `room_soak --eight`: the scripted eight on one hash, the half of V4 that proves the HASH (X7) |

**`room` was re-run on 2026-10-30** (the `ws` bump — a dependency the suite's socket double cannot
speak for) and **passed**. It read **352 s**, and that number is **not a measurement**: the machine
was at load average **42.9**, with two other games and four `rustc` processes on it, and eight
Chromium browsers are the first thing to suffer there — `wire`, which is node clients and little
CPU, came back at 107 s against 106. The 167 s above stands until somebody reads it on a quiet
machine; nothing about this set's budget should be concluded from 352. *A gate run is exclusive*,
and this is the third time that rule has caught its own author.

**The first three rows are 2026-10-11 and the rest are era 30.** `quick` had reached **560 s of
600** — four phone rows in `play_smoke` and a help-sheet check beside them — so **M14** split it
three ways, each set a question, and re-measured those three one at a time. The rest of the table
is still era 30's run; a whole-table re-measure is its own chore, and numbers from two eras in one
column would be worse than one stale table (`every measured number belongs to an era`).

Every budget on that table was re-measured at era 30 and **most of them came down** — `kits` by
half, `film` to a third, `room` to a half. `sim` was split from `sweep` because one gate was two
thirds of the set, which is M2's rule for the fifth time. The slowest single gate is `sim_sweep` at
**628 s** (439 when it was first measured, and the growth is thirty balance eras of a bigger city,
not the code: timed with the quests off and on it is 587 s and 586 s). Then `budget_gate` 277,
`ui_smoke` 179 and `traffic_gate` 175. Each run writes `reports/gates-<date>.json`.

`quick` was 375 s when M2 measured it and set the budget as "the measurement plus room". By
2026-09-10 it had reached **477 s of 480** — three seconds of headroom — because the measurement
lane bought real coverage with time. M2's rule is that a gate which grows past its share is a
finding rather than a fact of life, so the budget was not raised: **`budget_gate` moved to
`render`** (**A64**), and in B3a out of `render` too, into a set of its own — the same rule firing
twice. `shots` is the newest set and the one to watch: five picture tools were 166 s, and T1b's
`avenue_shots` took it to 305 of 360.

**A frame at High** — and *which* frame is the whole of it, because two views of the same city
differ by a factor of two. `budget_gate`'s street-zoom night row is **289,446 triangles of
320,000** with eight baked street chunks; D5's `city 40t` night is **130,936**, which is exactly
what its day frame costs, because at that span the ladder has already dropped the chunks and the
night's lamps and lit windows live inside them. A chunk is 33.7k triangles and bakes in 9 ms on
the 4090 (13 on SwiftShader) against an 8 ms budget. A person is 42 triangles and a car 76.

**The city under it**: a build action costs **28.6 ms of derivation on the render thread** (median of
twenty, best run 20.3) on a played 96, down from 98.3 ms warm this morning — a door search that
compared every lot against every pavement, a `heightAt` that walked every node in the network per
call, junction boxes recomputed for all 1,402 junctions, and finally the dirty set itself, which
reuses **1,401 corridors of 1,402 and 7,611 nav edges of 7,678**. The older figure of 115 ms is void: it was `createModel` timed on its first run in the process
beside a nav graph nothing had warmed. A build no longer resets the city's traffic either (B11).
What is left (W6c) is not an algorithm: both graphs still allocate 8,896 link objects and 7,678 edge
records every time, because ids are array indices, and garbage collection is 5 ms of the 28. Previously measured as
`createModel` 49.6 ms and `deriveNav` 64.5 beside it, which nothing had ever timed until
W3 (`tools/model_cost.mjs`). The worker took the month tick off that thread (3.6 ms) and left this,
which is Q60 standing where it has stood since R1 and is now W6: **one build action changes 0.07% of
the model** — 1 corridor of 1,402, 2 lanes of 8,896 — and the whole thing is rebuilt because ids are
array indices. The steepest street is 18.8% against a 15% limit on `rolling`, with no
corridor that grading cannot fix. On a 128 `hilly` it is **42.7% with 205 of 929 ungradeable corridors
and 4 cliffs**, down from 500% with 218 of 612 and 25 cliffs before J3 (era 22) stopped the deputy
paving up a 30% hillside — and that gate could not be run at all until S11 taught the fixture that a
network refuses rock. It is a tool rather than a gate: it was green at era 22 and red at era 23 with
no change to the rule, because its criteria are absolute and the hilly city moves with every balance
era (Q142). **Since A119 it is a gate again**, and green: a cliff on a corridor no grading can
flatten is counted as terrain and a lot the walker stands on top of is a building buried in the hill
(Q144), so what the criteria test is what is left over — which is nothing.

## What is missing, and known to be

**A hundred and two items somebody else found** (2026-11-12 to 2026-11-14). fastengine builds
native clients against this server **unchanged**, and porting City Grid's client made somebody read
it as a stranger: `~/GIT/fastengine/specs/handoff/citygrid.md` is CG1–CG102, each with `file:line`
and a repro.

**All three P1s are fixed.** **CG2** — the room took `actor` off the wire, so one seat could act as
another, and four more things it believed a client about (ruling 048) — **CG3** — one malformed GET
ended the process with every room in it — and **CG1**, the only one that could desync a live room:
the undo record was a module global shared by all 64 rooms in a process, and is `state.undo` now,
hashed, saved at `SAVE_VERSION` 9.

**And the three that would have ended an evening are fixed too**: **CG6** (a host who closed their
tab left a room nobody could start or re-speed, for ever), **CG25** (a reload names no seat, so the
returning player was renumbered into a chair with none of their city) and **CG5** (the browser
stored the room's monthly hash and never compared it). **CG7** is three-quarters done — the
forwarded address, the map-size cap at the door and the `resync` throttle — with the served repo
root left for the deploy's own allowlist. The menu and keyboard review, **CG95–CG102**, is closed.
**CG4 is fixed too** (2026-11-14): a grown city's save is over half a megabyte — re-measured
here at **402 KB for a one-seat 128² at twenty years and 1,022 KB for a sixteen-seat one at
forty**, against a figure of 89 KB from an era when nobody had played the cities being measured —
so hosting a continued city closed the socket before the server saw it. There are two caps now: a
save's (4 MB, the transport's own ceiling) and a command's (128 KB, derived from the biggest command
a client can send, 37,283 bytes), and the door picks between them by whether the socket already has
a seat. **CG66 is fixed as well** (2026-11-14), and it was the last of the evening-breakers: the
Load button was offered inside a room, and pressing it posted an `init` the transport read as the
next welcome's — so the socket's door shut and every command, ready, start, speed, kick, chat and
resync was held until a reconnect, and the load then answered with the room's city instead of the
save's. In a room the city is the room's: Save and Export still work, Load and Import are locked
with a sentence, and the seam has no `load` at all. **And CG65** (2026-11-15): a city name trimmed
and then cut at 24 bytes could end in a space, `fromSave` sanitises a save's options again and
trimmed it away, and the name is hashed — so the city's own save, export, import and autosave were
all refused as *"save does not match its own hash"* for a city called "The Great Metropolis of X".
One call of the sanitiser is the same as two now, and the function that every piece of
player-authored text passes through has tests of its own for the first time. **CG68** went with it:
the autosave clock belongs to the session, so starting a new city no longer overwrote the autosave
of the city you were playing at its first tick. **CG29** (2026-11-15): the frame that answers one of
your own commands is neither a tick nor another seat's frame, and the page dropped it whole — every
event on it, so the seat that pressed Ping was the only one in the room who never saw it, and a
player who builds every few seconds saw almost no alert. **S24/CG90** (2026-11-15): every box in the
renderer was wound inside out — `box()` promised outward normals and gave six inward ones at
forty-eight call sites, so with front-side materials the near faces were culled and the far inside
faces drawn. The clinic and the coal plant were open shells you could see through; they are closed
buildings now — **and two defects it had been hiding came out with it**: every shop sign in the city sat eight centimetres inside the shelf above it, and the fix for that put its bottom edge sixteen centimetres behind the awning below. A fascia board is what fits between the two, and both bounds are read from the modules that draw them now. **And CG47 and CG8** (2026-11-15): the first-run card was unreadable — its key column was sized around `ArrowUp ArrowDown ArrowLeft ArrowRight` and left the explanations 56 px of a 440 px card, where the help dialog beside it had drawn `↑ ↓ ← →` and read well the whole time — and there was no way to download the native client at all. There is one now: `NATIVE_DOWNLOADS` points at a folder, a `file://` URL or a release page, `/native.json` says what is on offer and `/native/<file>` streams a build as a resumable attachment, with one quiet line on the lobby. **Open:** CG7's served root, which wants the deploy's own allowlist, and the P3/P4 tail — all filed in `workitems-multiplayer.md`'s status block and audit section.

None of them was visible from inside: 2,188 tests, sixteen gate sets and a 200-game sweep ask
whether the game does what this project meant, and a second implementation asks what the server
promises somebody who did not write it. Two of this week's own instrument gaps say the same thing
from the other end — `reach_smoke` ran at one viewport and never opened a dialog, and `a11y_smoke`'s
skin check sampled the HUD only.

**0 open questions** are on the list (`dev-questions.md`, bottom section). The last one was raised
and answered inside two days: **Q171** asked whether to keep the soft light or re-balance it for
A145's 25% shadow, and **A148** (2026-10-12) keeps the soft rig — the cast shadow reads **14%
darker** where it read 8%, `sun_shots` holds a floor of 12%, and the ladder that prices the
alternative is in the gate.

The four before it left the list the same week, and what happened to each is the honest version of
"nothing is blocked":

- **Q169** — the advisor's message cut off mid-sentence on a phone — answered **A146** and **built
  in K6a** (2026-10-11). It was not a cap: a `top: 3.2rem` left over from an older layout moved
  the card's paint inside a column that clips, so 51 px of it were cut away.
- **Q167** — sixteen tools serving the tree their own way — **built** (2026-10-10, P116): one
  handler, `server/static.js`, and all sixteen browser tools call it.
- **Q170** — the sun's shadow invisible at 8% darker than the ground — answered **A145** and
  scheduled as **S22d**, before V5.
- **Q168** — the compare sheet's terrace row photographing a region rather than a facade —
  answered **A147** and scheduled as **S8b**.

**Q161–Q166 were answered on 2026-10-09 as A139–A144** (P114) and the work is done or scheduled:
the sun stands further out (**S22b**, built — and the frames it was argued from turned out to have
no shadow anybody could see), the lit styles give up their baked compass shade (**S22c**, built),
the wall stays at two metres, the re-seated pedestrian stays where the geometry puts it (W6d
closed), room codes are read off the disk at boot (**A143**, built in M12), and the treasury option
loses its redundant value (X2d's row).

The seven the week raised were answered on 2026-10-08 as **A132–A138** (P111), and what each one
left behind is work rather than a question:

- **Q154 → A132: the wall at two metres. Built 2026-10-08 as `slice-S18c`** — and the ladder it was
  chosen from is **void**. A132 picked 2 m over 3 m on 264 faced shoulders against 130; those are
  era 28's numbers, reproduced at B14's parent commit, and era 29's city reads **24 / 5 / 2** at
  1.2 / 2 / 3 m on a hilly 128 and **17 / 4 / 3** on a rolling 96. B14 paves a fifth of the city
  instead of a third, so the parallel streets on a hillside that made the shoulders are gone; on
  gentle ground the few that are left run closer to the water, so a rolling 96 went from none to
  three. The direction holds and 2 m is shipped; whether it is still the right rung is **Q162**.
  Both instruments print the ladder every run now.
- **Q155 → A133: clearing ground costs five.** A bulldoze cost **nothing** at two of the three
  difficulties, because the price was 1 and `idiv(1 × 90, 100)` is 0. Five, not the floor of one —
  so it is a balance era with a sweep and a report, and **D8b** (A136) folds into the same one:
  `tools/` will load `data/quests/`, with three arms (null, bulldoze 5, quests alone) and one
  fixture re-pin naming both. **L2.**
- **Q156 → A134: the stall stays, and W6c is held.** A build action costs 28.6 ms of derivation
  against a 16.7 ms frame, and the rest is allocation rather than algorithm. Held until the room is
  played and the hitch is felt, or a client's frame p95 in `room_smoke` crosses 33 ms during a build
  burst — the first change where the renderer, the traffic, the crowd and the gates would have to
  agree about one structure's identity at once.
- **Q157 → A135: the deputy keeps three tiles between its streets.** Era 29 bought 7% more people
  (1,602 → 1,710 on the steady-64 sweep) with a quarter less road, and the price is homes with no
  frontage: 4 a city → 14 of about 250. `deputy.blockTiles` stays at 3, and the cost is recorded in
  `reports/balance-era29.md` rather than tuned away.
- **Q158 → A136: quests go into the tools, at the next era.** Every measured number in this file is
  a city with **no quests in it** — nothing in `tools/` loads the catalogue, so `soak`, the balance
  sweep and the fixtures run a city where no quest can fire while a browser has 21 of them. Found in
  X1c, when two browsers and a room came out on three different hashes at one tick for the same
  reason on the server's side. Folded into L2's era above.
- **Q159 → A137: the classic skin stays as built.** `clean`, `retro` and `dark` have been in the
  settings panel since N24, `a11y_smoke` proves each one repaints, and `tools/skin_shots.mjs` takes
  all three on one city (`reports/skin-{clean,retro,dark}.png`). M10 is closed.
- **Q160 → A138: the sun crosses a quarter of the sky, at a rate in the data.** The key light's x
  and z are constants, so it rises and falls on one azimuth and every shadow in every city falls the
  same way at every hour. `sun.arcDegrees` and `sun.moonArcDegrees` go into `data/cityviewer.json`
  with the mirror, the moon gets an arc of its own, the presets are untouched, and the baked face
  tints give up to the real light. **S22** has the analysis and the gates.

Everything else on this list has been answered and built; the seven above replaced nine answered on
2026-10-03 (A113–A121) and four more on 2026-10-04 (A125–A130). What a reader should still know:

- **One real device has been measured, and no phone has.** `?perf=1` runs a nine-step frame sweep
  on whatever device the page is open on and ends with a **Copy** button; every card in
  `reports/perf/` is folded into `reports/perf/README.md`. The RTX 4090 card holds a flat 16.7 ms
  p50 across the whole sweep, and **finding that took four minutes to expose a defect eight months
  of software rendering could not**: the frame-time governor was giving up its entire quality
  ladder on any machine locked to its refresh rate, because each tier's target was the refresh
  interval rather than a threshold above it. Fixed, and the card taken after the fix has the
  governor **idle on seven of nine rows** — the before and after sit side by side in
  `reports/perf/README.md`. What is still missing is a phone: the tier budgets and the governor's
  trigger are both set against a machine that has never struggled
  (`workitems-measurement.md` D2, D3, D5).
- **The simulation is off the render thread** (W1, W2, 2026-10-04). `worker/sim-worker.js` owns the
  state; the page holds a mirror patched from the tile layers that changed, and
  `tools/worker_smoke.mjs` plays the same 46 commands and 200 ticks on both arms for the same
  hash. `?worker=0` keeps it on this thread, which is the fallback's lever and what a browser
  without `Worker` gets. **What has NOT moved is the expensive half**: the model rebuild of
  53.3 ms on 96×96 — 184.7 ms on 256×256 — is cityviewer's, it is on the render thread still, and
  it dwarfs the 4 ms tick that moved (Q60, D6). That measurement is W3, and it is the item that
  said what the worker actually bought. **Answered since**: W6a gave every derived thing an identity
  made of geometry, W6b made the rebuild a dirty set — 1,401 corridors of 1,402 and 7,611 nav edges
  of 7,678 reused — and a build action is **28.6 ms**, down from a warm 98.3. What is left is W6c:
  the last 28 ms is allocation rather than algorithm, because both graphs still build 8,896 link
  objects every time.
- **Multiplayer is built and has never been PLAYED.** Twenty of Wave 5's twenty-two items are
  done, and what is left is two: `splitRule`, `mutualAid` and `disasterAid`, which change what a
  city earns and are therefore a balance era; and the lobby's remaining rows (the QR code, ready,
  joining a room that has started). Since 2026-10-09 a room hibernates to the disk and wakes when
  somebody types its code (X4f), the city keeps a history that outlives the alert list (X4h), and
  the host holds the clock and the door (X2d). The gap is not code — it is that **eight browsers on
  one machine driven by a gate is not eight people on an evening**, and the release gate for the
  wave says eight clients for an hour with a desync count of zero. That evening is Kjell's.
  Ruling 003 is unmoved either way: singleplayer opens no socket and `offline_smoke` asserts it.
- **Norwegian is reviewed** (A21, closed 2026-09-08). Key parity is enforced by test and so is the
  harder question — no Norwegian string may be byte-identical to its English without a reason on a
  list — and the 414 strings have now been read by a Norwegian and passed with no corrections.
  `node tools/i18n_review.mjs` regenerates the table whenever a slice adds more.
- **Treasuries run away** — median 1.9M by year 25. Accepted with numbers rather than tuned away;
  the two attempts to fix it with upkeep both bankrupted weak cities without touching rich ones.
- Smaller ones, each with a note: the estimate's floor at the bottom of the LOD ladder (Q32), the
  two hidden faces of a building (Q39), how deep a cutting a junction may have now that one may move
  at all (Q134, which is what Q64 became when S11 answered it),
  and a night frame spending 93% of its budget on eight baked chunks at the close zoom (Q68).
  The water surface (Q66) and the chunk bake time (Q71) were closed by measurement on 2026-09-09.

## Where everything is

| File | What it is authoritative for |
|---|---|
| `specs/gamedesign.md` | what the game is |
| `specs/plan.md`, `specs/engine/` | how it is built; the renderer |
| `plan-v1.md`, `workitems-*.md` | what to do next |
| `specs/rulings/` | why a decision was made — 46 of them, one per file |
| `dev-log.md` | what actually happened, slice by slice, including the dead ends |
| `CLAUDE.md` | the working rules, and they are not suggestions |

## How it looks against the target

`reports/compare-transport-worlds.png` puts three City Grid captures beside the reference shots
they are aimed at — a lakeside, a town from above, a residential street — with the camera and the
triangle count on each. It is judged by eye, and the reading is in `dev-log.md` under `slice-D4`:
ground colour is the largest difference, the town has no edge against the countryside, and the
water is the one row where the two halves are close. `node tools/compare_sheet.mjs` rebuilds it.

`dev-log.md` is the most useful of these to a new developer: every entry carries the numbers its
gate produced and a "what failed on the way" section, and the failures are the part worth reading.
