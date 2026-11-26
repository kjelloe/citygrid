# measurement — work items

*Written 2026-09-06. Every performance number cityviewer has produced came from SwiftShader
in headless Chromium: right about triangles and draw calls, meaningless about frame time. The
governor, the tiers and the 320k/140k/40k budgets were designed for a phone and an RTX 4090
and neither has drawn a frame. This lane puts real numbers under those decisions and adds the
one gate the lane started from and never built: the picture beside the reference shots. Same
rules as `workitems-cityviewer.md` §0. Do it after `workitems-mainline.md`.*

**Status 2026-10-14 — 12 items, 8 built, 4 open.** D1, D4, D6, D7, D8, D9, D10 and D11 are built,
with the desktop halves of D2 and D5. **Every open item here either needs a phone or moves every
number in `reports/`.**

| Open | What it is | Waiting on |
| --- | --- | --- |
| **D2** | the phone performance card — two desktop cards are in, no phone has ever run this game | Kjell's hardware |
| **D3** | the tiers re-tuned from the cards | D2 |
| **D5**, the phone half | the governor validated on a device that is not a 4090 | D2 |
| **D8b**, what is left | the picture tools still build quest-free cities (`playedCity` and every `_shots` gate through it, named in `test/tools.test.js`'s `QUEST_FREE`), and **D8c** — no fixture pins a quest in a city that grows | v1.1; the first is its own re-shoot, the second its own fixture |

*How to read this file: a built item keeps two headings — the outcome first, the item as written
below it. Every number belongs to the era named beside it, and a set measured beside another
measures the machine.*

## D1 — The performance card (S) — **done 2026-09-08 as `slice-D1`**

`?perf=1` boots the real page into the sweep and ends with a JSON card and a Copy button;
`tools/perf_card.mjs` drives the same list under Playwright in **70 s** and writes
`reports/perf/swiftshader.json` (build `9efa0c0e4cc6`). The sweep is nine steps —
20/40/80/120-tile spans, a 14° pitch, ortho, night, `painted`, and a 60 m run in street mode —
and the SwiftShader row is **83.2 to 350.1 ms p50**, which is 3 to 12 fps and is the honest name
for what every earlier performance claim in this repository was about. `ui_smoke` presses Copy
and parses the clipboard (122 checks, 92 s, up from 66); `test/perf-sweep.test.js` argues about
the shape of the measurement in node.

**Two changes the sweep forced, both of them findings.** The fixture had no cars in it —
`saturatedCity` seeds buildings with no zoning demand behind them, so `tiles.traffic` was zero
and three gates have been measuring an empty road network (**Q70**); it takes a `traffic` option
now. And each step needs its own session, because the traffic sim never empties a link it has
filled and the steps were inheriting each other's cars — the night row read 700 ms because it
had six times the day row's traffic (**Q69**). The bake is measured on *arrival* in street mode,
not over the walk, because a chunk is 320 m and the leg is 60: **one chunk, 13 ms, against an
8 ms budget** (**Q71**).

**Goal.** A player, or Kjell, opens the game on a device, presses one thing, and gets a block
of numbers to paste.

**Do.**
- `?perf=1` (URL config, beside `?debug=1`): the game boots into a scripted sweep on the
  saturated 96×96 fixture — four spans in city mode at the default pitch, one at 20°, one from
  the pavement in street mode, one at night, one in `painted` — holding each for five seconds
  and recording the frame p50/p95, draw calls, triangles, the ladder's reason, the governor's
  sacrifices and the tier. The walker walks a fixed 60 m leg in the street shot so the bake
  path is exercised.
- The card is a JSON block rendered into a `<pre>` with a **Copy** button, plus
  `navigator.userAgent`, `devicePixelRatio`, `deviceClass()`, screen size, and the tier the
  boot chose. Nothing leaves the device; the player pastes it.
- The same sweep runs under Playwright as `tools/perf_card.mjs` so the SwiftShader numbers sit
  in the same shape as the real ones and the difference is visible.

**Tests.** The sweep script is pure data (`client/debug/perf-sweep.js`: a list of
`{ mode, span, pitch, time, style, seconds }`), tested for having every mode and every style
once. `ui_smoke` presses Copy and reads the clipboard text as JSON.

**Done when** `reports/perf/swiftshader.json` exists from the tool, and the card renders on the
real page.

## D2 — Real devices (S, needs Kjell's hardware) — **two desktop cards are in; the phone is not**

`reports/perf/desktop-4090.json` — RTX 4090, Windows, Chrome 152, 2560×1440 at DPR 1.5, tier
`high`, build `cbbd27806158` (commit `2f26532`, the same tree as the SwiftShader baseline).
`node tools/perf_report.mjs` folds every card into `reports/perf/README.md`, one table per map,
with a column for what the governor gave up and a column for whether the row drew enough frames to
have tested it.

**The first real device found a defect in four minutes that eight months of SwiftShader could
not.** The card is a flat **p50 of 16.7 ms on all nine steps** — a locked 60 fps, a machine with
nothing to complain about — and it reports `pixel,ink,shadows,supersample` given up on every one
of them. The whole ladder, four seconds after the city loaded, permanently. `high.frameMs` was
**16** and a 60 Hz display delivers 16.666, so `p95 <= target` was false forever. Fixed in the same
slice (D5); the card is kept as collected, with a note, because it is the evidence.

**And a second finding that only a real screen could produce (Q77).** At the closest city zoom the
4090 draws **eight live street chunks — 258,536 of 289,086 triangles, 90% of the High budget**.
Every headless gate runs 1280×720 at DPR 1, where the ladder finds them unresolvable and draws
none, on any of the three maps. The most expensive thing this renderer builds has never appeared
in a city-zoom measurement.

**Still open:** the phone. D3 and D5 both want it, and a laptop without a discrete GPU would make
`deviceClass()`'s three-way split checkable.

**Goal.** One card each from the RTX 4090 desktop, a mid-range phone, and (if there is one) a
laptop without a discrete GPU.

**Do.**
- Kjell runs `?perf=1` on each; the cards go in `reports/perf/<device>.json` with the commit
  SHA in the filename or the file. The card already carries `build` — `client/precache.json`'s
  version, which is the hash of every file the game is made of, and needs no build step.
- `tools/perf_report.mjs` folds every card into `reports/perf/README.md`: one table per device,
  one row per sweep step, the governor's sacrifices in a column of their own. The table is the
  era for every tier number from then on (CLAUDE.md, measurement discipline).

**Done when** three cards are in the repo and the report exists. This item cannot be finished
by the coding ally alone.

## D3 — The tiers, re-tuned from the cards (M) — **blocked on the phone card (D2)**

One card is not a range. The 4090 sits at a flat 16.7 ms with the frame never near 20 and the
triangle count never near 320,000 except in the one view no headless gate has ever drawn — so
everything this item would do to High is "raise it", with nothing to say how far, and everything
it would do to Medium and Low is guesswork about a device that has never run the game. **Do not
start this until a phone card exists.** Tuning the tiers on the machine with headroom is exactly
how `high.frameMs` came to be 16 ms in the first place (D5).

Two things are ready for it when it does start: `reports/perf/README.md` folds every card into one
table per map, and **Q77** names the `budget_gate` row that has to exist first — a viewport at a
real desktop's pixel count, where the street chunks become resolvable at city zoom.

**Goal.** The tier table in `data/cityviewer.json` says what the devices measured, not what V2
guessed.

**Do.**
- For each device: which tier `deviceClass()` chose, whether the p95 met the tier's `frameMs`
  at every sweep step, and what the governor gave up to get there. A tier that meets its
  target only after sacrifices is mis-set: the sacrifice is a safety net, not the plan.
- **Start from Kjell's card, not from V8's prediction.** The one view a real machine draws in full
  — `city 20t`, eight live street chunks — is **289,086 of 320,000, 90% of the budget**, and it is
  a view no headless gate has ever produced (Q77). Everything else on that card sits between
  158k and 173k with the frame at a flat 16.7 ms, so High has headroom it is not using. The older
  framing, still worth reading: a night frame is **289,446 of 320,000** with the ladder run to
  "silhouettes only" because eight baked chunks at 33.7k each are 93% of the budget (Q68). The
  lever is `streetChunks` (9 at High, 4 at Medium) — one chunk fewer buys 33.7k — not the detail
  inside a chunk. If Medium's `carCap` of 200 binds on the phone, the cars want the crowd's
  nearest-eye helper (A49).
- Adjust `budget`, `streetChunks`, `carCap`, `pedCap`, `lamps`, `pixelRatio` and `post` per
  tier until the phone's Medium and the desktop's High meet `frameMs` at p95 with the governor
  idle on the daytime sweep and at most one sacrifice at night. Every change is a row in the
  dev-log with the card that motivated it. `deviceClass()` itself may need a third signal
  (`gpu` from `WEBGL_debug_renderer_info` when present) if the 4090 and the laptop land in the
  same class.
- The budget gate's `--tier` rows re-baseline; ruling 040's table is amended a second time
  with "measured on `<device>` at `<sha>`".

**Tests.** `test/settings.test.js`: the device-to-tier mapping for the three real cards;
`test/world.test.js`: the mirror still matches the file.

**Done when** the report shows every device inside its tier's target at p95 and the dev-log
names the numbers before and after.

## D4 — The reference compare sheet (S) — **done 2026-09-08 as `slice-D4`**

`node tools/compare_sheet.mjs` writes `reports/compare-transport-worlds.png`: each of the three
references beside a City Grid capture at the same aspect, with camera and counts in the caption.
Read by eye, and what it says is in the dev-log — ground colour is the largest difference, our
town has no edge, roofs are low-chroma, streets are wide for the houses, and the water is the one
row where the two halves are close.

**Two defects it found on the way.** `?life=1` did nothing in every screenshot this project has
ever taken: `tools/shoot.html` passed no `dt` and no `frameMs`, so `client/life/` never advanced
and there was never a moving car in a shot. And the saturated fixture turns out to be 1,129 copies
of one `res` definition (**Q72**), so the sheet shoots a played city — forty deputy years on
64×64, 294 buildings across five kinds — and says why in the file. Looking at the result then
found a third thing no test can (**Q73**): three-quarters of a played city's zoned ground is
empty, and empty zoning reads as a slab of asphalt.

**Goal.** The gate the lane started from: City Grid beside the Transport Worlds shots, from the
same kind of view, in one image.

**Do.**
- `tools/compare_sheet.mjs`: for each reference in `debugging/transport-world-*.png`, a
  matching City Grid capture — a low-pitch perspective view over a road with cars, a
  lakeside, a hill with a road up it — from the saturated fixture, at the reference's aspect,
  stitched side by side with the reference and a caption (seed, span, pitch, tier, style,
  commit). The composition is an HTML page rendered by Playwright, the way `style-sheet.mjs`
  already stitches its three; no `pixelmatch`, no dependency.
- A `compare` section in `reports/README.md` (or `RELEASE.md`) that shows the latest sheet.
  Judged by eye, on purpose: it is a picture of how far the target is, not a pass/fail.
- The references are Kjell's uploads and stay in `debugging/`; the sheet never redistributes
  them beyond the repo they are already in.

**Tests.** The camera specs for the three captures are data, tested for validity (pitch in
range, span in range). Nothing else is testable, and the item says so.

**Done when** `reports/compare-transport-worlds.png` exists and is linked from the release page.

## D5 — The governor, validated on the real thing (S, after D2) — **the desktop half is done, 2026-09-08 as `slice-D5`; the phone half is not**

**It was not acting within its patience window — it was acting on a machine with nothing wrong.**
`frameMs` was the refresh *interval* rather than a threshold above it: 16 ms at High against a
16.666 ms frame, 33 at Low and Medium against 33.33. Any machine locked to its refresh rate failed
the test forever and spent the entire ladder in four seconds, silently, because the frame time
stayed perfect the whole time — the sacrifice made no difference, so nothing complained. Now 20 ms
and 40 ms: 60 fps and 30 fps, each with a fifth of a frame of room, and one interval late still
costs a pass. `test/governor.test.js` fails if a tier's target ever drops back to its interval.

**And the reason nothing caught it:** the SwiftShader baseline drew **5 to 26 frames in a
five-second hold**. The governor ignores its first 10 samples and its window is 60, so no
measurement this project ever made exercised it at all. The card marks a thin row now.

**Still open, and it needs the phone:** whether p95 over 60 frames is the right trigger at all
(**Q75** — the 4090 drops one frame in twenty on two of the nine steps, which against a 20 ms
target still costs a rung).

**Goal.** The governor's one-second patience, its p95 window and its sacrifice order were
chosen by reasoning. The phone card says whether they were right.

**Do.**
- From the phone card: does the governor act within the patience window, does it stop after
  one sacrifice or run to the bottom, and does the picture change style at random when a chunk
  bakes (the failure PATIENCE_MS exists to prevent)? Adjust `PATIENCE_MS`, the window and
  `MIN_SAMPLES` with the card as the era; a chunk bake should never trip it.
- If a bake does trip it: the bake phases (E5 split them in two) split again, or the tier's
  `streetChunks` drops on the phone.

**Done when** the phone card shows the governor idle on the daytime sweep at Medium. The desktop
card shows it idle at High as of 2026-09-08; the phone is what is left.

## D6 — The big map and the steep map (S) — **done 2026-09-08 as `slice-D6`**

Three cards (`reports/perf/swiftshader{,-steep,-big}.json`) and the three gates re-run on each.
`saturatedCity` takes a `terrain` now, `walkthrough`/`passability`/`lanes_dump` take `<size>
<terrain>`, and the card takes `?perfMap=big|steep`. The numbers are in the dev-log; the short
version:

- **Q66 is answered.** The unculled water mesh is **3,556 triangles on 256×256 — 1.11% of the High
  budget**. It never becomes a problem at a size a player can start. (Caveat: a `river` fixture; a
  `coastal` map is mostly water.)
- **Q68 has a shape** — corrected the same evening under D5's era, because D6's first pass settled
  the city in seconds and reached a different city on a fast machine than a slow one. Re-measured:
  the night frame is **exactly what the day frame costs**, on all three maps, with the same ladder
  reason. At span 40 the chunks are already dropped and the night lives inside them. Where the
  night does bite is the close zoom on real hardware — **Q77**.
- **Q64 is answered, and terrain is the only variable.** Ungradeable corridors: 1.0% on 96
  `rolling`, 1.3% on 128, 0.8% on 256 — and **33% on a 128 `hilly`**, steepest street 59.3%.
- **New: Q74.** `walkthrough` **fails** on `hilly` — 80 cliffs where the ground rises over a metre
  in two. The gate had only ever run on `rolling`.
- **For the worker lane:** the model rebuild is **184.7 ms on 256×256**, 108.7 of it the lane
  graph. Q60 called 53.7 ms the number to beat.

*The traffic-independent findings above — water, corridors, grades, cliffs, rebuild times — are
unaffected by D5's re-measurement and stand as first written.*

**Goal.** Every cityviewer number was taken on a 96×96 `rolling` city and a few on a 128×128.
Three open questions say "measure it on a bigger or steeper map first", so this item is that
measurement and nothing else: no fix is started here.

**Do.**
- Add a 256×256 saturated row and a 128×128 `hilly` row to D1's sweep (`tools/lib/saturated.mjs`
  takes `size`; the terrain style needs an option). Record per row: model derivation time and its
  split (`lanes_dump`), `counts.waterTiles` and the water mesh's triangles (Q66: one unculled mesh
  for the whole map — on a 256 river map, how much of the frame is it?), the night frame at High
  and the ladder's reason (Q68), and `walkthrough`'s ungradeable-corridor count and steepest street
  (Q64: 934 of 2,161 corridors on `hilly` cannot make 15% at `reliefM` 0.5).
- Each number goes into the question it answers in `dev-questions.md`, with the fix it points at
  named but not built: a water mesh per region of chunks (Q66); one chunk fewer at High or a
  measured `streetChunks` per device (Q68); node heights allowed to move a few metres, or worldgen
  refusing to zone ground that steep (Q64 — the second half is a worldgen decision for Kjell).

**Done when** the three questions carry a number from a map bigger than the one they were asked
on, and `reports/perf/` has the two extra rows.

## Review after D5 (2026-09-09)

*Read on `dev_night` at `3dc1a22` (`main` is two commits behind it, both docs). Re-run by the
reviewer: the suite twice (green), `gates.mjs quick` **411 s of 480, 12 of 12** (budget_gate 102 s,
ui_smoke 101, a11y_smoke 45) and `gates.mjs render` **3 s of 120, 3 of 3** — all green. R4, T1, M1–M4, D1, D4, D6 and the desktop halves of D2 and D5 are **accepted**. R4's
fix is the right one (the lane reads R3's graded profile by arc length and `lanes_dump` fails over
0.3 m); T1's rule lives in one function and its null `traffic_gate` result is written up as what it
is; D5's governor finding is the best thing a measurement has produced in this project and the
frame target is now guarded in three places. Reading found one small defect and some housekeeping,
which are **M5** in `workitems-mainline.md`; the two real defects D1 and D5 found in the traffic
sim (Q69, Q76) and the missing `budget_gate` viewport (Q77) are **D7** and **D8** below, and
neither needs a phone.*

- **`traffic.busyAt(corridor, node)` ignores the node** (`void node`). It reports a crossing busy
  when any car on EITHER of the corridor's two block links is within the gap of the end of its
  link — and one of those links arrives at the far node, so a car that has already passed this
  crossing and is approaching the next one holds the pedestrians here. Over-cautious, not unsafe:
  crowds stand at give-way kerbs longer than the cars justify. Filter on `link.to === node`. → M5.
- **Review logs and a `reports/tmp/` directory are tracked.** `reports/review3-*.log` (the
  reviewer's own scratch, never meant for git) and `reports/tmp/r4-*.png` were committed in R4.
  → M5.
- **`RELEASE.md` is one measurement behind on three lines**: the frame at High quotes V8's
  289,446 (still `budget_gate`'s street-zoom night row, but D5's re-measured `city 40t` night is
  130,936 and the sentence should say which view it means); the model rebuild quotes 53.7 ms on a
  128 `rolling` where D6 has 68.3 on a 128 `hilly` and 184.7 on 256; and "`main` … one slice
  behind" is two. → M5, and the next release note.
- **Q66 and Q71 are closed** (A52, A53): both were answered by numbers and neither wants a slice.
  **Q64 and Q74 want Kjell**: is `hilly` a playable map or scenery? The recommendation is in Q64.

## D9 — The card after the fixes (S) — **done 2026-09-10 as `slice-D9`**

Kjell ran `?perf=1` on the 4090 at build `167b733c86ca` (D8's tree). It closes two things and opens
one.

**D5 is confirmed on real hardware.** The governor is **idle on seven of nine rows** where the
pre-fix card gave up all four rungs on all nine. `reports/perf/README.md` shows the two cards side
by side — the before column is `pixel,ink,shadows,supersample` the whole way down, the after column
is `none`. The pre-fix card is kept as `desktop-4090-before-d5.json`, because a fix with no before
is a claim.

**D7's card gate is met.** With both machines carrying `simulatedS`, the rows that lived comparable
amounts of city agree to **0%**: 4,578 cars against 4,590, 4,585, 4,583, and 8,914 against 8,927 in
the street step. The rows that disagree are all in the direction their clocks predict. That is a
software rasteriser and an RTX 4090 reporting the same city.

**And it opened a small one.** The street step walked **18 m of 60** where SwiftShader walks the
whole leg, and the card could not say why. The walker's model is not the cause — measured in node
over twelve starts on the saturated fixture it covers 60.0 m at 60 fps and 60.4 at 10 — so the card
now records `walkSpeed`, `walkBlocked` and `walkFrames`, which tell the three candidates apart:
never got the keys (0 m), walked rather than ran (1.6 m/s, 24 m), or spent the leg against
something. `tools/perf_card.mjs` prints which. The next card answers it; nothing is guessed here.

**Also:** `test/tools.test.js` runs `node --check` over `tools/`. Nothing imports a gate, so a
syntax error in one is invisible to the suite until somebody runs it — `perf_report.mjs` was the
third edit to close its template literal early on a backtick in the prose.

## D7 — Traffic that is a function of the roads (S) — Q69, Q76 — **done 2026-09-09 as `slice-D7`**

**One of the two defects was real.** Q76 is fixed: the density control spends a credit of cars per
*second* now, and `lanes_dump` settles the saturated 96×96 at **9,436 cars at 60 fps and 9,462 at
15 — 0.3% apart** over 140 simulated seconds, with a hard fail over 10%.

**Q69 was diagnosed wrongly and this slice closes it as such (A54).** The item below says cars are
spawned only on screen and never removed when the link leaves it. They are not: `update(dt)` takes
no bounds at all, and `onScreen` is read by `pose`, `poseLights` and `count` and by nothing else —
the density control has always run over every block link in the city. The 1,546 → 9,222 evidence
was one session filling toward its own equilibrium over time, which is the same 9,436 `lanes_dump`
now reports **with no camera in the process at all**.

So the second bullet was not built, deliberately: it would have made the population a function of
the camera, and ruling 037 says the traffic is local and derived from state, so two clients on one
city must show one city. `test/cars.test.js` asserts the invariant instead — two sims posed with
different bounds hold the same number of cars.

**And one thing the fix does not reach (Q78, new):** `update` clamps its delta to 1/15 s, so a
machine below 15 fps lives through less simulated time per second than a fast one. SwiftShader at
3 fps experiences time five times slower and still cannot reach the 4090's city inside a
fifteen-second warm-up. The equilibrium is the same on every machine now; the time to reach it is
not.

**Goal.** The renderer-local traffic sim gives the same city on every machine and does not remember
where the camera has been. Two defects, one rule.

**Do.**
- **Density by time, not by frame.** `client/life/traffic.js` fills a link at one car per link per
  step; a 4090 at 60 fps reaches 4,590 cars on the fixture where SwiftShader reaches 1,546 in the
  same warm-up (Q76). Spawn and despawn become a rate per second scaled by `dt` (the delta the
  module already takes and ignores for density), so the equilibrium is a property of the load and
  the cap, not of the frame rate.
- **A link that leaves the view empties.** Cars are spawned only on screen (`onScreen`) and never
  removed when the link leaves it, so a session that pans across a city carries every car it has
  ever looked at: 1,546 → 9,222 across one sweep (Q69). Despawn off-screen links toward their
  load-derived density with a grace of a few seconds, the same shape as the street cache's
  `GRACE_MS`; on screen, nothing changes.
- The cap stays a cap; `?life=0` still freezes; A45's yields are untouched.

**Tests first.** `test/cars.test.js`: two runs of the same city at `dt = 1/60` and `dt = 1/10` for
the same simulated seconds land within 10% of the same car count; a link that was on screen and is
not for five seconds falls to its off-screen density; the total never exceeds the cap.

**Gate.** `lanes_dump` prints the settled count at two step sizes. `tools/perf_card.mjs` re-run on
SwiftShader: the `settled` column is true on more than three rows and the car count is within 10%
of the 4090 card's on every row — that is the whole point. Every gate that counts cars
re-baselines (`budget_gate`'s three car rows, the crowd row, the night row) and the dev-log carries
before and after.

**What the gate actually said.** `lanes_dump` is the one that answers: **0.3% apart** at 60 and 15
fps over 140 simulated seconds, and it fails over 10%. The card half of the gate **cannot be met as
written**, for two reasons that are both findings rather than failures: the 4090's card was
collected before this fix, so the comparison spans two eras; and neither card's warm-up reaches
equilibrium, which needs about 120 simulated seconds where a warm-up buys fifteen at best. Where
SwiftShader did get comparable simulated time the two agree to a tenth of a per cent — `city 20t`
4,590 against 4,590, `street walk` 8,922 against 8,920. **The card now carries `simulatedS`** (the
traffic's own clamped clock) on every row and `reports/perf/README.md` tabulates it, so "did these
two rows live through the same amount of city?" is a question the table answers instead of one a
reader has to infer. **A card from the 4090 at this build would close the gate properly** — one
line for Kjell whenever it suits.

**Must not change:** `engine/traffic.js`, any fixture hash, the IDM constants.

## D8 — The desktop viewport in `budget_gate` (S) — Q77 — **done 2026-09-09 as `slice-D8`**

`budget_gate` measures two city-mode spans at the 4090's own canvas height (1,305 CSS at a ratio of
1.5 = 1,957 device pixels): **8 live chunks at span 10** (69,444 of 106,059 triangles, 65%) and
**9 at span 20** (76,228 of 132,379, 58%), both with the ladder at "full" and 29 and 32 draw calls
of a cap of 80. Between half and two thirds of the frame is street chunks in the one view a real
machine draws in full, and no gate could see any of it before.

`test/lod.test.js` carries the threshold as three assertions: at 720 px of canvas the nearest chunk
resolves 124 px a tile at span 10 and 62 at span 20, both under `RESOLVE.l3`; at 1,957 px it is 336
and **168, over by 5%**; and the two are in exactly the ratio of their canvases, so the pair cannot
be read as a claim about the camera. `RESOLVE` is exported rather than the number copied.

**Two departures from the item, both stated rather than quiet.** The width is 1,440 rather than
2,560 — `tilePixels` depends on the canvas height alone above an aspect of one, so this reproduces
the threshold at half the fill rate. And the draw-call cap is checked in `budget_gate` rather than
`client_smoke`, because the big-viewport page already exists there and standing up a second one on
SwiftShader costs a minute to assert the same number.

**Cost:** the rows added 100 s at a 96-tile map, over the minute the item allows itself, so they
were trimmed (64 tiles, 240 ticks, 30 settle frames) rather than moved to `render`. `budget_gate`
goes 101 s → 150 s.

**Goal.** The most expensive thing the renderer builds appears in a city-zoom measurement on
SwiftShader, so a regression in it goes red before a person sees it.

**Do.**
- `budget_gate` gains a second viewport for the city-mode rows: 2560×1440 at DPR 1.5 (the 4090's
  configuration, where `tilePixels` makes the street chunks resolvable at span 20) beside the
  existing 1280×720 at DPR 1. Only the High tier at spans 10 and 20 need the big viewport — four
  rows, not thirty-two — because that is where the chunks live.
- The expected numbers are already known from the card: eight live chunks, about 258k of 289k
  triangles at `city 20t`. The row asserts chunks > 0 and the frame inside budget, and prints the
  chunk share.
- `client_smoke`'s draw-call cap (80) is checked at the big viewport too, once.

**Tests.** `test/gates.test.js` unchanged; `test/lod.test.js`: `tilePixels` at 1440 px of canvas
height and span 20 is above `RESOLVE.l3`, and at 720 px it is not — the two sides of the threshold
Q77 names, as one assertion each.

**Gate.** `budget_gate` green with the new rows; the `quick` set's time recorded (the big viewport
on SwiftShader will be slow — if it adds more than a minute, the rows go to the `render` set).

## D8b — Every number in `reports/` is a city with no quests in it (M, measurement + a balance era) — found in X1c, 2026-10-07 — **decided 2026-10-08 (A136): built inside L2's era**, see `workitems-rules.md`

**Goal.** The city the sweep measures is the city a player plays.

**Analysis, measured.** `engine/quests.js` has **no mirror** — `var CATALOGUE = []` until somebody
calls `setQuests` — and `setQuests` has exactly four callers: `client/content.js` (the page),
`worker/sim-host.js` (from the init message's content), `test/quests.test.js`, and
`server/content.js` since X1c. **Nothing in `tools/` calls it.** `tools/fixtures.mjs`'s
`loadSystems()` imports the engine's systems for their side effects and loads no data at all, so
`soak`, the balance sweep, the event census and every pinned fixture run a city in which **no quest
can ever fire**, while a browser has twenty-one of them. Quest progress is hashed state and quests
pay rewards on their conditions, which a deputy city meets like any other.

Found in X1c: `tools/room_smoke.mjs`'s first run put two browsers and a room on three different
hashes at one tick with zero desyncs anywhere, because the server had no content adapter either.
The server's half is fixed; the tools' half is this item, and it is bigger than a fix.

**Why it is not a one-line change.** Loading the catalogue into the sweep would move **every number
in the project** — it is a change to what the simulated city DOES, so it voids era 29 exactly as a
deputy change does, and the pinned fixtures would drift because quest progress is hashed. That is a
balance era with its own report, not a tidy-up. It is also possible the right answer is the other
one: a deputy does not choose quests, so measuring without them may be the honest baseline — in
which case what is missing is the sentence saying so, in `plan-v1.md` and in every era report.
**Q158** asks which.

**Do, once Q158 is answered.** If quests belong in the sweep: one loader in `tools/fixtures.mjs`
beside `loadSystems`, `/fixture-repin` with the reason, a fresh era with its own report, and the
two arms measured against each other on the same seeds so the cost of quests to a deputy city is a
number rather than a guess. If they do not: the sentence, in both places, and a test that refuses a
tool which loads them by accident.

**Gate.** `soak` on three seeds with the quest count printed beside the population — the instrument
first, since a probe that cannot see a quest fire would report zeros either way.

## ~~D10 — The street row is a percentile over 39 frames (S, measurement)~~ — found 2026-10-11, **built 2026-10-12**

**What the card says about itself.** `reports/perf/swiftshader.json`, street walk 60 m:
`frames: 39`, `thinSample: true`, `settled: false` after 31 frames and 15.1 s, `p50: 399.9`,
`p95: 466.7`, `worst: 3349.9`. Two runs on the same commit, same machine, minutes apart, read
**p95 3966 ms at 393k triangles** and **p95 467 ms at 226k**. The row already carries every flag
needed to know why — a percentile over 39 numbers, one of which is a 3.3-second bake, on a city
that had not finished filling — and it prints the p95 anyway, in the same column as the other
steps' p95 over hundreds of frames.

**It is not the walk wandering.** The fixture is seed 1003 at 400 ticks and `streetTile()` aims at
the corridor nearest the camera target, so the leg starts in the same place every run; the step
stops at `wantedM: 60` and reported `walkedM: 68`. What moves is how much the baker got through
inside the hold, which is `the-instrument-shares-a-budget-with-the-subject` in one row.

**Do, in this order.**

1. **Stop printing a percentile of a thin sample.** When `frames < 60` — the governor's own window
   — the row prints `p50`, `worst` and the flag, and the p95 column reads `—`. A number that is
   not a measurement should not be in the table at all
   (`a-gate-number-can-move-because-the-picture-improved`).
2. **Say where the walk was**, which no field records: the start tile, the end pose and the chunks
   baked during the leg, beside the triangles. Two cards 167k triangles apart cannot be compared
   today without them, and this is the cheap half.
3. **Then decide whether to hold longer.** 60 frames at 400 ms is 24 s for that one step — a real
   cost on a 70 s card — so the choice is the reader's: `?perfHold=` already exists, and the row
   can say "held for N, sampled M" rather than the card silently taking a minute more.

**Tests first.** `ui_smoke`'s perf-card row asserts the card parses and has a row per step; it
gains the claim that **no row prints a p95 it does not have the sample for**, which is a pure
check on the JSON and needs no second run.

## ~~D11 — `reports/region-era31.md` predates the firing table (XS, chore)~~ — found 2026-10-11, **done 2026-10-12** — and it found an inert arm

Commit `7d7a279` taught `region_sweep` to print the rules that fired beside the city they fired in
— the fix for era 30's report having held the answer to a question a whole round was argued over.
The era-31 region report was written **before** that commit (2026-10-09 14:26 against 2026-10-10
01:55), so its numbers are era 31 and valid and its arms have no firing rates: the thing that stops
an arm being read as inert is missing from the one report that most needs it.

**The cost, measured 2026-10-11:** four games take **59 s**, so 200 games per arm per
configuration is about **50 minutes** on this machine. That is the whole of the chore — the tool
and the numbers are unchanged.

**Do.** Re-run `node tools/region_sweep.mjs` (defaults: 200 games, 25 years) in a quiet hour, let
it overwrite `reports/region-era31.{md,json}`, and check the two agree
(`a-report-written-in-two-places`). If era 32 is near, do it as part of that era instead and say so
here — a report re-run for a table alone is still an era's worth of machine time.

**Done 2026-10-12, and it paid for itself.** The run tripped the sweep's own inert-arm check:
`split-equal` was the null arm spelled out (A142 made a split divided equally the default), so two
of five arms were one arm. It measures `treasury: "separate"` now — **101% treasury spread against
2%, and 179 relief payments against 43** on demanding-64 — a rule nothing had ever measured. The
larger finding is **X8**: the lobby offers no control for any of the three region rules.

## ~~D12 — the four-seat report under era 32~~ — found 2026-11-17, **done 2026-11-26**

Era 32 (G7, the deputy asking the city what it owns) moved every single-seat configuration, so
`reports/region-era31.md` was void the moment it landed — and era 32's own note refused to guess,
filing the re-measure as an item: 2,000 games, about an hour.

**Run 2026-11-26 at load average 1.2**, the first clear window in a week (`a-gate-run-is-exclusive`:
every set reading taken beside a neighbour's build this month was void, and this is a fifty-minute
sweep). `node tools/region_sweep.mjs 200 25` → `reports/region-era32.{md,json}`.

**What it found.** The era's claim holds at four seats, and the move is where the disasters are:
demanding-64's default population 3905 → **4046** (+3.6%), treasury +1.5%, relief 43 → **55**. And
`no-mutual-aid` is the largest move on BOTH configurations — steady 4087 → **4265** (+4.4%),
demanding 3834 → **3957** (+3.2%) — for a reason only four seats can show: with aid off a seat's
station stops at its neighbour's border, so each seat depends entirely on its OWN stations, which is
exactly what this era gives back.

**What it did not change.** Fairness: treasury spread 66% (`separate`) and 64% (`split-population`)
on steady against 1% for the default, 99% and 77% on demanding; `no-mutual-aid` still costs the
region about 8% of its treasury while slightly raising population; 200 of 200 living cities with 0
seats holding nobody, in every arm of both configurations.

**Two things the comparison cannot say**, rather than fudged: era 31's report has no "rules that
fired" table (the row was added after it was measured — D11), so disaster counts are not comparable
era over era; and the levy column is new, so `disaster-aid`'s 122 levies for 48,869 on demanding have
no era-31 counterpart.

## Order

**Where this lane stands, 2026-10-14.** **D10** (the street row's percentile over 39 frames) and
**D11** (the era-31 re-run, which found an inert arm and raised X8) were found and built on
2026-10-11/12. Everything else is as the paragraph below leaves it.

**Where it stood on 2026-10-08.** D1, D4, D6, D7 and D8 are built, with the desktop halves of
D2 and D5. **Everything still open in this lane needs a phone** — D3 and the rest of D5 — except
~~**D8b**~~ (Q158 → A136), **built 2026-10-08 as part of era 30**: nothing in `tools/` had ever
loaded the quest catalogue, so every era number in `reports/` was a city where no quest could fire
while a player's has 21. `tools/lib/content.mjs` re-exports the server's adapter and the four
measurement tools and the fixture runner call it; `QUESTS=0` is the lever, and the era report has an
arm measured with it. Quests pay money and set `rank`, so it is a rule change and not a tidy-up —
which is why it rode in a balance era with the bulldoze price rather than landing as a fix.

**What is left of it, in two pieces, both named in tests rather than in prose alone.**

- **The picture tools still build quest-free cities** (`tools/lib/aim.mjs`'s `playedCity` and every
  `_shots` gate through it). Loading quests there moves every photograph in the project, so it is
  its own slice with its own re-shoot. `test/tools.test.js`'s `QUEST_FREE` names all ten, each with
  what it would cost to move, and the fix when the list shortens is to delete an entry.
- **D8c — no fixture pins a quest in a city that grows.** `founding.json` and `two_player.json`
  carry `"quests": false`, which is the fixture rule working as intended — a fixture that does not
  name a system must not have it running, or a change to quest tuning would move a fixture that is
  about roads. So the only fixture a quest can fire in is `empty.json`, a 16x16 region being ticked,
  where era 30 duly produced a `questOffered` on the eleventh tick. **A fourth fixture whose subject
  IS the quest ladder** would pin what a player actually meets: the offer, the condition coming
  true, the reward paid, the rank set, and a choice taken. Small, and it is the piece of the
  tripwire that D8b proved was missing — the sweep was blind to quests and so, still, is the replay.

**One discipline this lane owns, broken by the person who wrote it (2026-10-08).** "A set measured
beside another measures the machine" is on `RELEASE.md`'s gate table in those words. During a
`gates.mjs all` run I ran a worktree's `ui_smoke`, `client_smoke` and `reach_smoke`, a re-run of
`harbour_shots` and a 1,956-test node suite beside it, to save wall clock. `motion_shots` reported
**two frozen shots differ** — same stats, different pixels — and run alone afterwards it is
byte-identical twice. The same contention makes `sim_sweep`'s 604 s from that run unusable as a
budget. **A gate run is exclusive**: nothing else that renders or forks runs beside it, and a timing
or determinism red from a contended run is not a finding until it has been seen alone. This is M9's
own lesson one level up, and it is cheap to obey and expensive to forget.

**Written here, then broken twice more the same day**, which is what turned it into an instrument.
`sim_sweep` read 604 s beside a suite and 628 s alone; `budget_gate` failed *"a cold build inside a
frame"* at **23 ms** beside a `node --test`, and read **8.7 ms** alone — measured as two arms with
`wallMinDrop` at 2 and 3, because the obvious suspect was S18c and the obvious suspect was wrong.
`tools/gates.mjs` now prints `NOT ALONE: n other node process(es) are running` before it starts.
A rule that has to be remembered three times in one day is a rule that wants a line of code.

D1 → D2 → D4 (needs only D1's harness and the fixture) → D6 → D3 → D5. D2 and D3 wait on Kjell;
D4 does not and is the quickest visible result; D6 is a morning with the harness D1 built.

**After the review of 2026-09-09:** M5 (`workitems-mainline.md`) → **D7 → D8** → then
`workitems-film.md` F1 while the phone card is awaited. D3 and the rest of D5 start the day a phone
card lands, and D7 must land before that card is compared with the desktop one.

**Where this lane stands, 2026-09-10.** **D1, D4, D6, D7 and D8 are done**, along with the desktop
halves of D2 and D5. The review's three items are closed: the traffic fills per second (D7), the
gate has a viewport that can see a street chunk (D8), and M5's four fixes landed before them.

**Everything still open in this lane needs a phone.** D3 cannot start — one card is not a range,
and tuning the tiers on the machine with the headroom is how `frameMs` came to be 16 ms. The rest
of D5 (Q75, the percentile) reads the same missing card. D2 wants a phone and, if there is one, a
laptop without a discrete GPU.

**The 4090 card arrived on 2026-09-10 (D9) and closed D7's card gate.** What is left is **the phone
card**, and it unblocks D3 and the rest of D5. One ask, not three.

*The earlier note, kept for its ordering advice:* **2026-09-08 (evening).** **D1, D4, D6 and the desktop half of D2 and D5
are done.** The first real-device card found that the frame-time governor was giving up its entire
ladder on an RTX 4090 at a locked 60 fps, because every tier's target was its refresh interval
rather than a threshold above it — fixed, tested, and the reason no earlier measurement saw it is
that SwiftShader never drew enough frames to exercise the governor at all. **What is left wants a
phone**: D3 (re-tune the tiers) and the rest of D5 (Q75, the percentile) both read a Medium card
from a device that struggles, and there is no such card. `tools/perf_report.mjs` puts every card
that arrives into `reports/perf/README.md`.

*The earlier note, kept because its ordering advice still holds:* **D1, D4 and D6 are done** (`slice-D1`, `slice-D4`,
`slice-D6`): the card, the compare sheet, the SwiftShader baseline and the big/steep rows are all
in, and Q64, Q66 and Q68 now carry numbers from maps bigger and steeper than the ones they were
asked on. **What is left in this lane needs Kjell.** D2 is `?perf=1` on the 4090 desktop and on a
phone, with the cards saved into `reports/perf/<device>.json`; D3 (re-tune the tiers) and D5
(validate the governor) both read those cards and cannot start without them. Nothing here is
blocked on the coding ally.
