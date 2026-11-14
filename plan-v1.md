# City Grid — Version 1 Implementation Plan

*Written 2026-08-25. Design of record: `specs/gamedesign.md` (rev 2). Architecture and stack
decisions: `specs/plan.md` (rev 3). Product decisions verbatim: `dev-prompts.md`. Questions asked
and still open: `dev-questions.md`. This file is the authority for **execution order, slice
contents and definitions of done**. History: `dev-log.md`.*

## Rulings that shape this plan

1. **Singleplayer ships first.** Ownership and the session seam are built in from day one, at one
   seat. The server lane starts only once the core loop is proven fun.
2. **Demand is one regional pool** in every mode, allocated by relative attractiveness.
3. **A room is a persistent world**, not a match.
4. **Unlocks are room-level**, never per-player.
5. **`engine/` core is written in the restricted Lua-portable subset**; everything else is
   idiomatic modern JS.
6. **Balance constants start from `specs/referencedata.md` §13 and are tuned by sweep** (Q9).
   They enter `data/balance.json` labelled "era 0, untuned", are never trusted as shipped values,
   and every later number names the era and commit that measured it.
7. **One art style ships at v1**, chosen by probe (1.2b). The renderer is built behind a style
   seam so a second style is additive later, and style is a per-viewer client preference — in
   multiplayer, rendering is local, so two players may view the same region in different styles.
8. **Four-angle camera rotation is a hard requirement** (`gamedesign.md` §13.4). This selects the
   **mesh pipeline** for v1: a drawn-sprite style would need four sprite sets per building state.
   The pixel-art *look* remains available inside that pipeline as a post-process (low-resolution
   render target, nearest upscale, palette quantisation, outline pass), which keeps rotation,
   zoom and procedural asset generation. A true drawn-sprite pipeline is post-v1 and only if an
   artist is funded.

## What Version 1 is

A city builder that runs in a browser and on a phone, playable offline alone, and playable with
up to sixteen people in a persistent shared region where nobody can destroy anyone else's work.

| Acceptance check | Belongs to |
|---|---|
| The thirteen singleplayer criteria in `gamedesign.md` §24, run as an automated script | Singleplayer MVP |
| A city can be built, saved, closed, reloaded and continued, on mouse and on touch | Singleplayer MVP |
| Eight players build one region together, drop in and out, and resolve demolition requests | Multiplayer MVP |
| Eight players build one region together, on a deployed server, across a disconnect and a reconnect, and real people have played one evening | **v1.0** (P113, `workitems-v1.md`) |
| Districts, Region Rivals, mutual aid and contracts all playable and swept for fairness; the balance and picture questions the evening ranked | **v1.1** |
| Sixteen seats on a 128×128 region for one hour: hashes identical, jitter p99 < 150 ms | **v1.2** |
| A deploy, a kill and a restart with every live room resumed; the master index | **v1.2** |

## Ordering principles

1. **Engine before client.** Every mechanic lands headless and soak-verified before its interface,
   so design evaluation never waits on art.
2. **Ownership before the second command exists.** The permission gate lands with the first
   placement tool, not after the command set has grown.
3. **The simulation must be fun alone before it is shared.** Wave 5 does not start until the
   singleplayer MVP is accepted.
4. **Content runs as a parallel lane** from Wave 1 — procedural assets are consumed whenever they
   appear, with no code change.
5. **Tooling lands with the wave that needs it**, never as a retrofit.
6. **Design-blocked items are flagged, not scheduled** (questionnaire at the end).

## Progress

*Rewritten 2026-09-08 at `36aeefb`, the release commit (`RELEASE.md`).*

**`main` is the game, and it is the game again as of 2026-10-08.** `dev_night` fast-forwarded into
it at `28b7800` — 60 commits, one per slice, no squash and no merge commit — with `gates.mjs all`
green on the merged tree (43 gates, 2,931 s of 3,600) and `RELEASE.md` re-measured at `3d86c6e`.
**The push is Kjell's** and is the only part of M7 left; `main` is 213 commits ahead of `origin`
until he types it. This file stays the plan and `RELEASE.md` carries the measured numbers.

**Waves 0–4 are complete**, and so is **cityviewer** — the renderer rebuilt over twenty slices
(`workitems-cityviewer.md`, twenty of twenty done, three review rounds and four fix slices). Era 1
was pinned (`reports/balance-era1.md`, 200 games × 4 configurations); the balance is now **era 30**
(`reports/balance-era30.md`; each era between is one measured rule change, named in `dev-log.md`).
Era 30 is L2's price for clearing ground with D8b's quests folded in, and it is the first era whose
report has **arms beside it** — `balance-era30-arm-{bulldoze,quests}` — because two rules moved at
once and A82's ability to attribute a move to a rule is worth keeping.

**Where the work stands (2026-10-08, era 30).** A125 was lifted on 2026-10-07 (A131) and **the
multiplayer lane is built but for four items.** A player can host a room from the new-game screen,
send somebody the address bar, and have them join by code or watch without taking a seat; ask a
neighbour to clear ground or report a nuisance; answer from an inbox or set a standing answer and
let the month do it; point at a tile; chat; see who is in the room; and leave, after which the seat
is theirs for two minutes, then a deputy plays it, then the ground goes to the commons. A room
nobody is in stops playing. `tools/room_smoke.mjs` drives **eight browsers** through it — one of them a 390x844 phone, since
X7 — and
`room_churn` takes a seat away and gives it back with no divergence.

What is left in that lane: the lobby's remaining rows (the QR, ready, joining a room that has
started). `splitRule`, `mutualAid` and `disasterAid` were **era 31** (X4g), the history that
outlives the alert list was X4h, hibernating to disk was X4f, and the host's controls and hosting
from a save were X2d — all 2026-10-09.
Ruling 003 is unmoved — singleplayer opens no socket and `offline_smoke` asserts it.

**And the lane is committed.** All of it was in the working tree and nowhere else on 2026-10-08:
seventy-one files, two days, thirty dev-log entries past the last commit. It is twenty-two commits
now, one per slice in the order the entries were written. `gates.mjs` prints
`UNCOMMITTED: n dev-log entries are in the tree and not in HEAD` from X5 onwards, which is the
cheapest place to notice it — a slice already runs the gates.

**`gates.mjs all` at the end of the day: 43 gates, 2,931 s of a 3,600 s budget, all green** — on
the tree `main` was fast-forwarded to. The morning's run of the same command had **four red**, every
one of them fixed in X5: two the X4 review predicted, one a threshold tuned to a gate two eras ago
(`lanes_dump`, now derived from the road's own geometry), one a berth search that ranked candidates
by water and never asked the reducer (`harbour_shots`). A fifth red — `motion_shots`, "two frozen
shots differ" — was contention from running other gates beside the run, and is byte-identical alone.
**M9 re-measured every set quiet** and most budgets came down; `gates.mjs` prints `NOT ALONE` now,
because that was the third contended red in one day.

**Before that (2026-10-06, era 29).** Everything P70, P93, P97, P99 and P100 ordered is
built: the world lane through S18b, behaviour through B14, the whole transport lane (T1–T7, eras
5–11), the rules lanes (G1–G5, H1–H8, J1–J4, eras 12–26), the film lane's F1 and F2, and the worker
lane's W1–W5. The balance report is `reports/balance-era29.md`: B14 refuses a deputy street that
runs a block from another, which took the road share of a played 64 from about a third to about a
fifth and is the first era whose cause is what the deputy DECIDES — so every number measured on a
deputy city before it belongs to era 28 and is void rather than comparable.

**No open questions.** P114 (2026-10-09) answered the six the week raised — A139 to A144: the sun
stood further out (S22b), the lit styles take the real light (S22c), the re-seat stays, the treasury
option loses its redundant value, hibernated codes are indexed at boot, and the wall stays at 2 m.

P111 (2026-10-08) answered the seven the week raised — A132 to A138: the wall at 2 m, bulldoze priced at 5 in one era with quests loaded into the tools, the stall left at 28.6 ms with W6c held for the room, block spacing 3, the classic skin kept, and a sun that crosses a quarter of the sky at a rate in data.

**What is unblocked and unbuilt, 2026-10-14**, by lane and cheapest first. **v1.0's code is
done**: V1–V4 are built (`workitems-v1.md`), and what is left of the milestone is V5 — Kjell's
evening on a deployed box — and M7b's tag and push after it. Everything below is v1.1's, and the
top of v1.1 is written on the night rather than here. **Each lane file now opens with its own
status block, and that block is the authority for what is open in it**; this table is the summary.

| Lane | Open |
|---|---|
| **Multiplayer** | **Nothing.** X4f, X4g (era 31), X4h, X4i, X2d's last rows, X6 and X7 built 2026-10-09, and ~~X8~~ (the three region rules had no control) 2026-10-13; `privacy` is the one unread option left and it cannot mean anything until there is a room list (v1.2). What remains is V5's evening and the deployed-server half of V4 |
| **World** | ~~S22~~ · ~~S22b~~ · ~~S22c~~ · ~~S18c~~ · ~~S22d~~ (a shadow you can see) and ~~S8b~~ 2026-10-11 · ~~S23~~ (a street of houses, not a row of sheds) and ~~S22e~~ (a shadow that is cooler) 2026-10-13 · **open:** S19b · S18's shore line · S20's subject counts · S15b · S15c · S14 (close or re-scope) · S8's judgement, which is Kjell's |
| **Behaviour** | B15 · B6's rain |
| **Mainline** | ~~M7~~ (merged; **the push is Kjell's**) · ~~M9~~ · ~~M12~~ (the box) · ~~M11~~ ("1 tiles", built 2026-10-10) · ~~M13~~ and ~~M14~~ (the import census, and three gate sets out of `quick`) 2026-10-11 · ~~M10~~ (closed, A137) · **M7b after V5** |
| **Navigation** | **Nothing.** ~~K6a–K6d~~ (the phone before the evening) 2026-10-10/11, ~~K7~~ (a phone could not load a save) and ~~K8~~ (thirty-one controls under 44 px) 2026-10-12 |
| **Rules / worker / measurement** | ~~L2~~ **with ~~D8b~~ folded in** — built as **era 30** · ~~D10~~ and ~~D11~~ 2026-10-12 · W6c **held** until the room is played (A134) · ~~W6d~~ (closed, A141) · what is left of D8b: the picture tools still build quest-free cities, which is its own re-shoot, and D8c's fixture |
| **Waiting on hardware** | F3, D3, the rest of D5 — all need a phone |

*The older ordering, kept because it says why the world lane is arranged as it is:*

**What is unblocked and unbuilt**, in the order the review of 2026-10-04 set: ~~**S18**~~ (the
camera, the wall, the deck's one profile, the parapet and the piers in S18a, and the water's swell
in S18b — all built; **what is left of it is the pale line where the water meets the shore**), a
re-run of every shot set on the played fixture, **S15** (tone and proportion against the compare
sheet),
**M7** (a true `RELEASE.md` and a merge — `main` is 122 commits behind), then **~~S16a, S16b, S16c~~ (the trade ladder, the shop's
furniture and the works' yard, 2026-10-05/06), ~~S17~~ (movers), S19** and
**B12, B13**. Beside them, on different files: **W6's second half with B11** (stable identity, a
~~dirty set~~ **done as W6b**; ~~life that survives a build~~ **done as B11**; a build action costs **28.6 ms**, down from 98.3 warm, and never the 115 that was a cold reading) and the **headless half
of multiplayer** (`workitems-multiplayer.md` ~~X0~~, ~~X1's room~~, ~~X3a's request commands~~ — all three built 2026-10-04). F3 and the
measurement lane's D3 and D5 still wait on a phone.

**The Singleplayer MVP release gate is met**: the thirteen §24 criteria pass as an automated
script on desktop and on a 390×844 phone.

**Wave 5 has NOT been started, deliberately** — *as it stood before 2026-10-07.* Ruling 003 held it
behind the singleplayer MVP being *accepted*, and acceptance is Kjell's playtest, not a green
suite. **A131 lifted the hold on 2026-10-07** and the lane ran X0 to X8 between then and
2026-10-13; ruling 003 itself did not move, and singleplayer still opens no socket.

**What follows, in order** — the mainline lane first, because everything else should land on
`main`:

| Lane | What it is | Where it stands |
|---|---|---|
| `workitems-mainline.md` | the branch, the gates, the release, the Norwegian pass | **M1–M5 finished 2026-09-08/09** — merged and pushed, the runner and the checklist built, the Norwegian read and passed. **M6 done 2026-09-24** |
| `workitems-measurement.md` | real-device numbers and the reference compare | **D1, D4, D6, D7, D8 done**, plus the desktop halves of D2 and D5. The first real card found the governor giving up its whole ladder at 60 fps. **What is left needs a phone**: D3 and the last of D5 are blocked on that card |
| `workitems-film.md` | photo mode, tours, a demo film | **F1 done 2026-09-10, F2 done 2026-10-04** — photo mode, and a shot list the storyboard tool renders a frame a second (`node tools/gates.mjs film`). F3 (encode, and lead the README with the film) waits on a phone's frame rate, as the lane always said |
| `workitems-worker.md` | the simulation off the render thread | **W1, W2 and W3 done 2026-10-04** — the seam, the worker behind it, and the measurement: the worker took a 3.6 ms month tick off the render thread and a build action still blocks 38.5 ms, all of it `createModel` (W6 is that, priced at last — and re-priced in W6b: that 38.5 was a cold reading, the warm stall was 98.3 ms with the nav graph in it, and it is 58.9 now). **W4 is built** (a transport is an argument, the session owns the clock, and undo is a command at last — Q147 answered) and **W5 is built**: `mvp_acceptance` proves the thirteen release criteria on the shipped configuration again |
| `workitems-navigation.md` | the camera on the screen and on both mouse buttons (P59, ruling 042) | **done 2026-09-11** — K1 the cluster, K3 the mouse and the free look, K2 held keys at a rate, K4 Home and the compass, K5 the phone |
| `workitems-world.md` | the 3D world made detailed (P59, P61, P63, P102) | **S1–S13 built 2026-09-11 → 10-03** (houses, the density ladder, civic kits, ground, streets, water, trees, motion, windows, the bridge, the bank); S14's batter tried and reverted, its retaining wall in flight. **After the review of 2026-10-04: S18, S15 (tone and proportion against the compare sheet), ~~S16~~ (shops and works — built 2026-10-05/06 as S16a/b/c), ~~S17~~ (movers, 2026-10-06), S19** |
| `workitems-behaviour.md` | the simulation made visible and life made realistic (P59, P61, P63, P102) | **B1–B10 built 2026-09-11 → 10-04** (damage, ageing, service vehicles, doors and rush hour, roles, the overcast hour, the crowd from the air, junction conflict zones, the deputy's road reach, the pavement that asks for who a building has). **After the review of 2026-10-04: B11 (life survives a build, with W6), B12 (ambulances, pulling over), B13 (weather causes disasters, A61)** |
| `workitems-transport.md` | the transport lane from `specs/transport-and-landmarks.md` (P61, P62): T1 the avenue; T2–T3 rail and the station; T4 water bodies, marina, ferry and port; T5 ranks, city hall, the airport; ~~T6 leisure and education coverage~~ **built 2026-10-02** (era 10, two hashed layers re-pinned); T7 the cheap catalogue rows | written 2026-09-11, Q87–Q92 answered (A65–A70); **after behaviour** — it is the first lane since cityviewer that moves the hash |
| `workitems-rules.md` | the rules eras the transport lane and the night's measurements asked for (P93–P100) | **G1–G5, H1–H8, J1–J4 built 2026-10-03/04** — eras 12 to 26, each measured alone |
| `workitems-multiplayer.md` | Wave 5 as work items against the seam as built (P102): ~~X0~~ **built 2026-10-04** (ws pinned, the build hash real, the `room` set declared), ~~X1's room half~~ **built 2026-10-04** (slice-X1a: room, pump, store, the socket, `room_soak` at five years with one hash and a 9.81 ms worst beat), X1's client half, X2 the lobby, ~~X3a~~ **built 2026-10-04** (slice-X3a: five handlers, one record with two kinds, the fixture re-pinned, nine requests over the wire), X3b ownership on the screen, X4 drop-in and absence | written 2026-10-04. **A125: the headless room now (X0, X1's room half); everything a player sees waits for Kjell's playtest.** W6's second half runs beside X1 and lands before X3 (A126); `ws` as the sibling games have it (A127) |
| `workitems-v1.md` | **the milestones** (P113, 2026-10-09): v1.0 is the Multiplayer MVP deployed and played once by people — V1 the server on a box, V2 the stale client reloads, V3 the lobby's last rows, V4 the gate at eight, V5 Kjell's evening, V6 the tag; v1.1 the details and the balance; v1.2 scale and operations | written 2026-10-09 |

**The largest gap, stated plainly:** every performance number in this project is SwiftShader.
The frame-time governor exists to decide what a phone gives up and has never run on a phone. D1
built the instrument — `?perf=1` on any device, one Copy button, nothing sent anywhere — and the
gap stays open until somebody presses it on real hardware (D2).

**What the P18 audit found missing from a *playable* game** was closed over N11–N21: the new-game
screen, quest localisation, the settings screen, city and mayor names, and department funding all
exist. What is left of that list is small and each item names its slice in `dev-questions.md`.

**Settled balance debts:** pollution averaging fixed; industrial demand settled by measurement;
**runaway treasuries accepted with numbers**, not tuned away (median 1.9M by year 25). See the N8
row and `playtest-notes.md`.

## The slice ritual

Every slice, without exception: tests written first → implementation → suite double-run green →
the wave's gate → a `dev-log.md` entry naming what was measured → docs and memory synced.
Commit prefix `slice-`. A slice that cannot state its gate is not a slice yet.

---

## Wave 0 — Foundation

No gameplay. This wave exists so that every later slice has a gate to run.

| # | Slice | Depends on | Done when |
|---|---|---|---|
| ✅ 0.1 | **Repo and harness** — layout per `plan.md` §1, importmap, no-build static serve, `run.sh`, `test.sh`, `node --test` wired, `CLAUDE.md` working rules, `dev-log.md` started | — | `./test.sh` runs green twice in a row on an empty suite; the client serves a blank page with no console errors |
| ✅ 0.2 | **Deterministic primitives** — `prng.js` (xorshift32, state in game state), `idiv.js`, `grid.js` (index and neighbour helpers), `canonical.js`, `statehash.js` (FNV-1a 64, rejects float/null/NaN), `protocol.js` (version + build hash) | 0.1 | Pinned test vectors for the PRNG sequence and for three known state hashes; the hash function refuses an illegal value in a test |
| ✅ 0.3 | **State and reducer skeleton** — SoA allocation including `owner` and `district`, `GameOptions` record hashed into initial state, command envelope with `actor`, `TICK`, `copyState` with deep copies, the restricted-subset lint for `engine/` | 0.2 | 1000 empty ticks are hash-stable and allocation-free; the subset lint fails on a planted `class` and a planted `Map` |
| ✅ 0.4 | **Test drivers** — JSON fixture runner, soak driver skeleton, chaos injector skeleton, event-census probe | 0.3 | `test/fixtures/empty.json` passes; the chaos injector fires 10k random malformed commands without corrupting state or throwing. **The fixture half was not actually built until slice N17** — it was marked done with an empty `test/fixtures/` for the life of the project (P22 audit) |

---

## Wave 1 — The city canvas and the core loop

The wave that answers "is this a game". Everything here is singleplayer, one seat, `owner = 1`.

| # | Slice | Depends on | Done when |
|---|---|---|---|
| ✅ 1.1 | **Terrain generation** — seeded, with style (flat/rolling/hilly), water (none/lakes/river/coastal/archipelago) and tree density; district partition following terrain with a fairness score; region identity naming | 0.3 | Same seed and options produce an identical map hash on two runs; a 200-seed sweep reports fairness spread and zero degenerate maps (no buildable land, no water) |
| ✅ 1.2 | **Renderer bootstrap** — vendored three.js, WebGL2 probe with an honest unsupported screen, chunked terrain geometry, orthographic camera with snapped yaw and zoom-to-cursor, grid picking by ray-plane maths, ghost preview, 2D minimap painted from state | 1.1 | A screenshot test renders a known seed identically under SwiftShader; picking returns the correct tile at four zoom levels and all four yaw angles |
| 1.2b | **Style probe** — one pinned 16×16 city block from a real save, rendered through the real renderer in three candidates, all within the mesh pipeline so all four camera angles work: **(a) clean low-poly toy diorama** — flat colour, baked shading, cozy palette; **(b) pixel-art post-process** — the same meshes rendered to a low-resolution target with nearest upscale, palette quantisation, dither and outline, for the look of the reference screenshot with rotation intact; **(c) higher-detail hand-painted atlas** — richer silhouettes and texture, closest to a modern isometric builder | 1.2 | Three candidates × two zoom levels × phone and desktop, screenshotted; draw calls, triangles and frame time measured for each; a written note on cost per building state and on how each survives the territory overlay and sixteen player colours. **Style chosen and `specs/art-direction.md` settled** |
| ✅ 1.3 | **Roads and the permission gate** — `PLACE_ROAD` with path input, auto-connect shape table, instanced road rendering, transactional commit with cost preview, `BULLDOZE`, undo of one transaction, **`engine/permissions.js` with every command routed through it**, `owner` written by every placement | 1.2 | The permission matrix test passes (every command × every ownership relation); a drag of 400 tiles is **one** command; an illegal edit is refused identically by two independent engine instances |
| ✅ 1.4 | **Zoning, lots and development** — zone paint (pencil, rectangle, brush), road-access check, lot aggregation to 1×2 and 2×2, **regional RCI demand pool**, growth and decay scoring, building instancing keyed by category/level/value tier | 1.3 | Soak: five pinned seeds each grow a self-sustaining town of 500 residents within 20 city years with no manual intervention; the demand pool allocates correctly with one seat (the multi-seat path is tested in 6.1) |
| ✅ 1.5 | **Save and load** — IndexedDB, schema v1, three rotating autosaves plus five manual slots, export and import, migration framework and the fixture corpus | 1.4 | Save → reload → hash identical; a planted v0 save migrates and hashes correctly; the corpus test runs on every suite |

**Wave gate:** the soak driver grows five seeds for 40 city years with per-tick invariants green,
and the event census shows every implemented system firing.

---

## Wave 2 — Utilities, money and civic services

| # | Slice | Depends on | Done when |
|---|---|---|---|
| ✅ 2.1 | **Power** — coal, gas, wind and solar plants, wire drawing, union-find components with dirty rebuild, capacity versus demand, brown-outs, power overlay | 1.4 | A 200-building grid rebuilds in under 2 ms after an edit; no phantom outage over 20 city years in soak |
| ✅ 2.2 | **Water** — pumps, treatment, towers, underground pipe network with an automatic underground view, water quality, dry tiles, overlay | 2.1 | Contaminating a source measurably reduces downstream quality and health within a year, verified headlessly |
| ✅ 2.3 | **Economy** — construction and maintenance costs, three tax sliders with lagged effect, department funding, monthly budget, loans, bankruptcy warnings, budget panel | 1.4 | Sweep across difficulty tiers: solvency curves are sane, no tier is unloseable or unwinnable; tax changes take effect over several months, not instantly |
| ✅ 2.4 | **Service coverage** — police and crime, fire risk, hospital and health, coverage deposits and smoothing, funding effects, coverage overlays | 2.3 | Halving a department's funding measurably shrinks coverage and raises the matching problem within two years |
| ✅ 2.5 | **Pollution and land value** — sources, spread, decay, land value inputs and penalties, both overlays | 2.4 | Land value responds to parks, water, pollution and crime in the documented directions, asserted per input |
| ✅ 2.6 | **Fire incidents** — ignition, spread, response vehicles routed over roads, extinguish rate from coverage, ruins and rebuilding | 2.4 | Fires start, spread, are fought, and leave recoverable damage; response time degrades measurably with congestion |

**Wave gate:** event census shows every system firing; a 200-game sweep produces no city that is
unrecoverable through play.

---

## Wave 3 — Events, disasters, traffic and maturity

| # | Slice | Depends on | Done when |
|---|---|---|---|
| 3.1 | **Event system and routine events** — the notification pipeline with three severities, camera jump, the advisory checks from `gamedesign.md` §17, minor events (water-main break, collision, factory closure, festival) | 2.6 | Every advisory fires in a crafted scenario; notifications carry a location and the camera reaches it |
| 3.2 | **Disasters** — wildfire, flood, severe storm, earthquake, industrial accident, large blackout; telegraphing, recovery, disaster state on tiles | 3.1 | Each disaster type fires, spreads, is survivable, and leaves a city that play can repair; disasters can be disabled entirely |
| 3.3 | **Traffic** — monthly commuter flow assignment over the road graph, capacity-aware integer routing on sampled origin–destination pairs, congestion effects, pooled vehicle sampling for display | 2.6 | Assignment for a saturated 128×128 region completes inside the month-tick budget; congestion correlates with density rather than with seed luck across 200 games |
| 3.4 | **Maturity** — building upgrades and downgrades, abandonment, derelict state, 3×3 lots, high-density development | 3.3 | A city left alone for 40 years reaches a stable mature state rather than oscillating or dying; abandonment is reversible through play |

**Wave gate:** sweep n ≥ 200 across difficulties and map sizes; balance report written to
`reports/` and the first balance era pinned.

---

## Wave 4 — The game around the simulation → **Singleplayer MVP**

| # | Slice | Depends on | Done when |
|---|---|---|---|
| 4.1 | **HUD and overlays** — top bar, RCI bars, alert area, build toolbar, inspector, all eleven overlays with pattern and icon encoding, minimap integration | 3.1 | UI acceptance: every toolbar button does what it claims, hit-tested; every overlay renders in one pass and is readable in a screenshot diff |
| 4.2 | **Advisor and quest engine** — dialogue panels, the closed condition DSL, quest tracker, choices and consequences, milestones and mayor rank | 3.1 | Quests are pure data; a crafted quest completes headlessly; a choice changes simulation variables and later dialogue |
| 4.3 | **Tutorial and story content** — ten tutorial quests, five milestone quests, three civic events, one recoverable disaster scenario, the advisor's voice | 4.2 | A scripted player completes the tutorial chain headlessly; a first-time human reaches their first residents within two minutes |
| 4.4 | **Audio** — feedback, notification, ambience and event layers; mixer; first-gesture unlock; pooled voices | 4.1 | Audio is derived from state only: a muted client and a loud one stay hash-identical, asserted in test |
| 4.5 | **Mobile, accessibility and PWA** — touch gestures, portrait and landscape layouts, reduced-effects and reduced-motion modes, high contrast, 200% text, keyboard operation, service worker with the version handshake, offline play | 4.1 | Colour-vision palette test passes; keyboard-only and 200%-text passes; the app installs and plays with the network disabled; native-GPU perf run on the saturated fixture meets budget |
| 4.6 | **Statistics** — history ring buffers, graphs, plain-language interpretation of every headline number | 4.1 | Every statistic has an explanation string; history buffers are bounded and hashed |

**Release gate — Singleplayer MVP:** the thirteen criteria of `gamedesign.md` §24 pass as an
automated acceptance script, on desktop and on a real phone.

---

## Wave 5 — Multiplayer → **Multiplayer MVP**

Does not start until the singleplayer MVP is accepted — **amended 2026-10-04 (A125, ruling 003): the
headless half is built now** (`workitems-multiplayer.md`: X0, X1's room half and X3a's request
commands, all three done 2026-10-04), and nothing a player sees is. The slices below map onto that file as 5.1 = X0 + X1,
5.2 = X2, 5.3 = X3a + X3b, 5.4 = X4.

| # | Slice | Depends on | Done when |
|---|---|---|---|
| ✅ 5.1 | **Server and relay** — `server/` room, seats, store; 10 Hz pump; command relay with sequence numbers; hash verification; snapshot on join; resync; version handshake refusing stale clients | 4.5 | Two real ws clients play five city years with identical hashes; a deliberately corrupted client is detected and resynced; a mismatched build is refused with a reload instruction; the light's hour and the traffic's rush hour follow the room's clock to within one game hour on every client, not each client's own (A63 — B4 built the rush on the local clock because no client plays a room yet) |
| ✅ 5.2 | **Lobby** — room creation, join codes, the options record hashed into initial state, seed preview and regenerate, seats, ready, spectate, host controls, late joining | 5.1 | Four clients configure and start a room end to end; the same options and seed reproduce the same region on every client |
| ✅ 5.3 | **Ownership in play** — territory overlay with colour, pattern and label; request inbox; `REQUEST_DEMOLITION` end to end with compensation; standing policies; nuisance reports; pings; activity feed; name and text sanitisation | 5.2 | Multi-client acceptance: request → approve → demolition executes and is paid for; the direct-destruction path is refused; a request whose target burns down resolves as moot |
| ✅ 5.4 | **Drop-in and absence** — leave and rejoin by seat token, grace window, deputy mayor doctrines answering requests by policy, abandonment sweep, derelict property rule, spectators | 5.3 | Soak: seats join and leave at random ticks for 40 city years with no divergence and no orphaned land; an absent player's city neither collapses nor is destroyed |

**Release gate — Multiplayer MVP:** eight players build one Shared City region together across a
session that spans a disconnect and a reconnect, with requests resolved both ways.

---

## Wave 6 — Modes, scale and operations → **Version 1**

| # | Slice | Depends on | Done when |
|---|---|---|---|
| 6.1 | **Modes and districts** — `data/modes.json`, district claiming, commons band, open borders, supply contracts, mutual aid, shared civic projects; the multi-seat demand allocation | 5.4 | Mode rules are data and unit-tested; sweep across 200 seeds shows district fairness within tolerance and no seat snowballing attributable to geometry |
| 6.2 | **Region Rivals and seasons** — per-seat scoring, season markers every 25 city years, recap generation, room history | 6.1 | A season completes headlessly and produces a ranking and a recap without ending the world |
| 6.3 | **Scale** — sixteen seats on 128×128, per-seat rate limits, room caps, clock degradation under load, empty-room hibernation, checkpointing with log truncation, `profile_run` and `host_probe` | 6.1 | One hour, sixteen simulated clients: hashes stable, memory flat, jitter p99 < 150 ms; the predicted budgets in `plan.md` §3.8 are replaced with measured numbers |
| 6.4 | **Operations** — systemd unit with limits from the measured profile, TLS, allowlist deploy, backups, room restore, master index and server browser, `/health` and `/metrics` | 6.3 | A deploy, a kill and a restart with every live room resumed; a second machine finds and joins the server through the index |

---

## Wave 7 — After v1

Replays and time-lapse; photo mode; seasons and weather; scenario and challenge editor; Scenario
Co-op mode; the region layer connecting several cities; a Luau twin of `engine/` if a Roblox port
is ever wanted — the restricted subset in the engine core is what keeps that door open.

---

## Parallel lanes

**Content lane** — starts at Wave 1, runs continuously.

| Step | Output |
|---|---|
| C0 | `specs/art-direction.md` settled by the 1.2b probe, before the first production asset |
| C1 | Asset bake (`tools/build_assets.mjs`), texture atlas, asset gallery page for screenshot diffing. **Procedural for a 3D style; a hand-drawn sprite style cannot be baked and changes this lane from a tool into a hiring decision** |
| C2 | Buildings by tier as Wave 1–3 needs them; vehicles for 3.3 |
| C3 | Advisor and supporting characters for 4.2–4.3 |
| C4 | Audio bank for 4.4 |
| C5 | Writing: quests, advisories, character voice, English and Norwegian, key-identical and enforced by test |

**Tooling lane** — each tool lands with the wave that first needs it: fixture runner and chaos
injector (0.4), soak driver (1.4), balance sweep and analyser (2.3), event census (2.6), saturated
fixture generator (3.4), UI acceptance (4.1), multi-client harness (5.1), server profiler and host
probe (6.3).

---

## The next ten slices

*Written 2026-08-28, after Waves 0–2 and the renderer. Ordered by dependency and
by what unblocks a decision. Sizes are rough: **S** a sitting, **M** a day,
**L** more than a day.*

| # | Slice | Size | Why now | Done when |
|---|---|---|---|---|
| **N1** | **Level of detail** — configurable triangle budget (`setBudget`, default 80k); resolvability gate drops what cannot be seen, budget gate steps down a fixed ladder | M | The detail pass measured 201k triangles against an 80k budget. This is the one blocking number, and it blocks *every* later visual decision including the style choice | **Done.** Saturated 128×128 sixteen-seat region: 19k–69k triangles across every zoom from span 12 to span 180, against the 80k budget. Enforced against three.js's own counter after an actual render, not against the estimate (ruling 019). `test/lod.test.js`, 13 tests |
| **N2** | **1.2b decision and `art-direction.md` §3** | S | The content lane cannot start until the style is picked, and the probe is rendered and waiting. **User decision, not mine** | **Done.** P13 chose **plain** — soft cool light, bright cosy palette, shadows (ruling 022). §3 written with real hex values, the lighting rig, silhouette rules and the height/value/detail ladders. `test/docs.test.js` compares the documented palette against `palettes.js` so the two cannot drift. **Lane C1 is unblocked** |
| **N3** | **Input and tools** — pointer and touch, camera pan/pinch/twist, drag-paint with RLE coalescing, ghost preview, cost preview, undo | L | The renderer draws a city nobody can touch. This is the first slice where a person can actually play, and everything after it is judged by hand rather than by soak | **Done.** `tools/play_smoke.mjs` drives `index.html` with real pointer events on a 1280×720 mouse viewport and a 390×844 touch one: a dragged road appears with no holes, undo removes the whole drag, a dragged rectangle zones, the camera rotates and pans, and a road + zoning + plant + pump grows the city to pop 16 by tick 300. 15 checks, both viewports. `test/input.test.js`, 24 tests |
| **N4** | **HUD and overlays** (slice 4.1) — top bar, RCI bars, alert area, build toolbar, inspector, the eleven overlays | L | Once N3 exists the simulation is invisible: no money, no demand, no diagnosis. Overlays are also the design's answer to "every action has visible consequences" | **Done.** `tools/ui_smoke.mjs`, 54 checks: every toolbar button hit-tested by coordinate for a 44px target, the tool it selects and the state it reports; undo and speed; all eleven overlays render in ≤4 extra draw calls and produce **eleven distinct images**; the inspector opens on tap; the phone layout does not scroll sideways and leaves 59% of the screen to the city. `test/overlays.test.js` and `test/hud.test.js`, 28 tests |
| **N5** | **Save and load in the client** — IndexedDB, autosave, slots, export/import | M | The engine half is done and tested; the client half is what makes a session survive a closed tab. Also the last piece of the singleplayer MVP that is pure plumbing | **Done.** `tools/save_smoke.mjs`, 15 checks: builds a city, saves, **closes the page**, opens a fresh one in the same origin, loads, and compares state hashes — `fa545978cf5a3b39` both sides. Export/import round-trips to the same hash; a foreign file is refused; the autosave takes its own slot and does not touch a manual one. `test/storage.test.js`, 10 tests |
| **N6** | **Events and disasters** (slice 3.2) — wildfire, flood, storm, quake, industrial accident, blackout; telegraphing and recovery | L | Wave 3's first half. Fire exists; the rest of `gamedesign.md` §12 does not, and disasters are where the civic systems earn their keep | **Done.** All seven majors, one at a time, each telegraphed a month ahead. `tools/disaster_soak.mjs` over 200 games × 25 years: 356 strikes, every type fired (44–55 each), no city left unrepairable at the moment of damage. Three cities declined to nothing afterwards — confirmed disaster-caused by a disasters-off control run, reported as an **economy finding for N8** rather than tuned away. `test/disasters.test.js`, 16 tests |
| **N7** | **Traffic** (slice 3.3) — monthly O/D flow assignment over the road graph, congestion effects, sampled vehicles following real flow | L | The largest missing system, and the one the plan flags as the expensive one. Vehicles are currently parked decoration; they should move because people commute | **Done.** One multi-source BFS distance field from all jobs, then downhill walks per home — O(road tiles + homes × route). `tools/traffic_gate.mjs`: **0.70ms median** on a saturated 128×128 (8,899 road tiles) against an 8ms share of the month tick. Across 200 games congestion correlates with people-per-road **r=0.547** and with the seed **r=-0.075**. `test/traffic.test.js`, 9 tests |
| **N8** | **The balance sweep and era 1** (Wave 3 gate) | L | Everything measured so far is era 0 on 20 seeds. Three debts are already logged | **Done.** `tools/sim_sweep.mjs`, 200 games × 4 configurations. **Era 1 pinned** (`reports/balance-era1.md`). Pollution average fixed (0 → 8, it divided by the region instead of developed land); industrial demand settled by measurement (p95 294 against a cap of 1500); **runaway treasuries accepted, not fixed** — median 1.9M, p95 3.8M, and the obvious lever re-measured the era-0 failure it already recorded |
| **N9** | **Advisor and quest engine** (slice 4.2) | L | With N3 and N4 the game is playable but says nothing | **Done.** Quests are pure JSON over a **closed** condition language, validated at load. 13 authored quests across tutorial, growth, service, environmental and character, including a branch whose choice gates later quests. Advisor panel in the HUD. `test/quests.test.js`, 16 tests |
| **N10** | **Tutorial chain and the MVP acceptance script** (slice 4.3) | M | The thirteen criteria in `gamedesign.md` §24 are the singleplayer MVP definition, and an automated script is the only honest way to claim them | **Done. 13 of 13.** `tools/mvp_acceptance.mjs` drives the real page on desktop and a 390×844 phone viewport, using pointer events at coordinates. Two criteria are honestly partial and say so: whether the loop is *satisfying*, and whether touch is *comfortable* |
| **N11** | **The interface catches up with the engine** (P16, P17) — build menu, tax and budget panel, i18n for the whole HUD, and an acceptance script that drives the interface instead of reaching past it | M | The audit found the toolbar had no way to place a building, so no plant, so no water, so **no human player could grow a city** — while the acceptance script reported 13 of 13 by calling `apply()` for exactly the two criteria that are about the interface | **Done.** Twelve buildings reachable from a build row that quotes the difficulty-adjusted price; footprint ghosts; a tax slider wired to `CMD_SET_TAX`, which had existed since the economy slice with nothing to send it; 227 i18n keys in both locales with the HUD's own strings scanned by test. `tools/mvp_acceptance.mjs` 13 of 13 with criteria 3, 7 and 9 driven by pointer and slider (ruling 026); `tools/ui_smoke.mjs` 90 checks. `test/hud.test.js` refuses a catalogue building the menu cannot reach |

| **N12** | **A city you chose** (P19) — the new-game screen as `client/lobby/`, and slice 4.3's quest content finished and localised | M | The audit found the game could only ever play one city: seed and size were URL parameters, difficulty was not even that, and three difficulties balanced across 200 games each in era 1 were unreachable | **Done.** Size, difficulty, terrain, water, disasters and seed chosen by pointer, with the region named and previewed — and the previewed region is the object handed to `startGame`, not a second generation of the same seed. A URL naming a seed skips the screen, so a city is a link. Quests 13 → **20** (10 tutorial, 5 milestone, 3 civic, 1 disaster, 1 character), every string in both catalogues. `tools/lobby_smoke.mjs` 26 checks; the region namer fixed against 400 measured regions |

| **N13** | **The game says what it is doing** (P20) — refusal feedback, the settings screen, Continue, and the reachability sweep as a test | S | The audit found that **every refused action in the game's history showed "0 tiles" and no reason**: seven `result.*` strings carried in both catalogues since the first commit, handed to a `setPreview` that ignored them | **Done.** Refusals name their reason, before the click as well as after; a build you cannot afford turns the ghost red. Settings panel (language, high contrast, reduced motion) as a native `<dialog>`; Continue resumes the newest save hash for hash. `test/reachability.test.js` (ruling 027) requires every catalogue key to be reachable or listed with its slice. `tools/lobby_smoke.mjs` 46 checks |

| **N14** | **The keyboard half of 4.5** (P21) — real toolbar navigation, tool shortcuts, keyboard panning, 200% text, and the debug hook that never existed | S | `plan-v1.md` names "keyboard-only and 200%-text passes" as 4.5's gate and neither had been measured. Worse, four rows carried `role="toolbar"`, which **announces** a keyboard pattern — so the game was telling assistive technology to press keys that did nothing | **Done.** `tools/a11y_smoke.mjs`, 21 checks: one tab stop per toolbar, arrows walk and wrap, Home and End jump, eight tool shortcuts, arrows pan from the map and not from a toolbar, an open dialog owns the keyboard, and 200% text clips nothing on either screen at either size. Ruling 028. `?debug=1` no longer replaces the game with an error screen |

| **N15** | **Statistics and the minimap** (P22) — slice 4.6 in full, and 4.1's last piece | M | 4.1 asked for "minimap integration" and 4.6 for history with plain-language interpretation; neither existed, and the statistics screen is §30's accessibility answer as much as §15.5's usability one | **Done.** `engine/history.js`: one integer sample a month, oldest first, capped at 240, **hashed and saved**, reaching all five places. Ten series, each with a sparkline, a trend that knows up from better, and an explanation sentence that doubles as the chart's text alternative. Minimap painted once into an `ImageData` and blitted, viewport box on top. `test/history.test.js` (16), `test/minimap.test.js` (7); `ui_smoke` 99 checks |

| **N16** | **Finishing N15** (P23) — the minimap's cache invalidation and its ARIA role | S | An audit of N15's own code: the minimap repainted only when the PLAYER built, so growth, fire and disasters never reached it; and it carried `role="img"` while being focusable and handling keys, which is ruling 028's defect in the slice written after the ruling | **Done.** Repaints when `state.tick` moves — proved stale first (346 road tiles added, image byte-identical), then proved fixed. Now a picture and nothing else; the keyboard path is N14's arrow-key panning, which aims. `ui_smoke` 101 checks |

| **N17** | **The tripwire that was never built** (P24) — slice 0.4's fixture half | M | `test/fixtures/` was empty while 0.4 was marked done, `CLAUDE.md`'s "hashed fields live in two places" described one place, and the `/fixture-repin` skill documented a ritual for artefacts nobody had written. Four slices added hashed state with nothing watching | **Done.** `tools/fixtures.mjs` replays a fixture and checks **every step's** hash, result and event kinds; `tools/repin.mjs` requires a written reason and refuses to re-pin over event drift. Three fixtures: `empty`, `founding` (grown to 156 residents), `two_player`. `test/fixture.test.js` holds the second copy of the hashed-field list, so a hash change is finally the two-file act `CLAUDE.md` promised. Verified by planting a balance change and watching it name the step |

| **N18** | **Audio** (slice 4.4) | M | The last silent thing in the game, and the slice with the sharpest gate: audio must be derived from state only | **Done.** Web Audio oscillators and a noise buffer — no sound files, because zero dependencies and no build step make an audio bank a vendoring decision rather than a slice. Feedback, notification (collapsed, ranked, capped at three a tick) and ambience. The gate as a test: two identical cities ticked 120 times, one with every event fed to the audio model, `hashState` equal. `settings.sound` and the two volume rows became real |
| **N19** | **The PWA half of 4.5** | M | "The app installs and plays with the network disabled" had never been measured, and there is no build step to produce a precache list | **Done.** `manifest.webmanifest`, two SVG icons, and a service worker keeping one versioned cache whose version is a hash of the cached bytes — the handshake without a build step. `test/pwa.test.js` regenerates the precache list and fails when it is stale. `tools/offline_smoke.mjs` turns the network off and then plays: the screen opens with its strings, a city starts, a road is built by pointer, the clock runs, a save round-trips hash for hash. **The version handshake was never triggered** — a browser re-installs a worker only when the worker's own bytes change — so no new build reached a returning player until N28 (ruling 031) |

| **N20** | **Department funding** (gamedesign.md §9.4) | S | The last named gap in the singleplayer design, and the one whose absence a code comment actively denied — `coveragePass` claimed coverage fell off "with distance and with funding" while `strength` was a flat 100 | **Done.** `state.funding` per service, hashed; coverage and upkeep both scale with it; a rate outside 50–150 is refused rather than clamped. Three steps in the budget row. **The first real use of the N17 tripwire**: all three fixtures moved and were re-pinned with a written reason |

| **N21** | **Ready to playtest** (P25) — naming, the controls card, double-click focus | S | Two things a playtest hits in its first minute and neither existed: §5.1's step one is "the player names the city and mayor", and a player who forgot a shortcut had nowhere to look — the only place any key was written down was the map canvas's `aria-label` | **Done.** City and mayor names as the game's only typed fields; the city name is a hashed lobby option, sanitised through the engine's own `sanitiseText` so box, link and checksum agree. An unnamed city takes its region's name. A controls card on `?` whose tool half is **derived from `TOOLS`**, so it cannot advertise a key that does not exist. Double-click focuses (§13.4) |

| **N22** | **`./run.sh` was broken** (P27) — the CSP blocked the importmap | S | Kjell opened localhost and got "Failed to resolve module specifier three". `tools/serve.mjs` sends `default-src 'self'` with no `script-src`, which blocks the inline importmap — and **all eight gates stand up their own server**, so none of them ever ran the one `run.sh` starts | **Done.** The server hashes every inline script in `index.html` at startup and puts those hashes in `script-src` — hashes, not `'unsafe-inline'`, and computed from the file served so the policy cannot drift. `tools/serve_smoke.mjs` spawns the real server, loads the bare origin, listens for **console** errors as well as page errors, and starts a city. **M12 finished it** (2026-10-09): `tools/serve.mjs` is deleted and the three browser smokes spawn `server/index.js`, which found the same defect one layer along — the policy was computed from `index.html` and sent with every file, so `tools/shoot.html`'s own inline scripts were refused. **Q167 closed the rest** (2026-10-10): `server/static.js` holds the handler and all sixteen browser tools call it, so no tool has a type table or a policy of its own any more |

| **N23** | **The map was lying** (P29) — zoning, power lines and water mains were not drawn | S | A playtest: "trying to zone an area, but nothing keeps… only roads work". Three real rendering gaps, not a UI preference | **Done.** Empty zoned lots take a tint that fades once built on; power lines draw on every tile they cover rather than every third (LOD dropped poles below 14px/tile); water mains were behind `options.underground === true`, which **nothing anywhere passed** — they had never been rendered. Verified by pool counts on the real page. The start screen also got §26.3's diorama |
| **N24** | **The interface the playtest asked for** (P29) | M | The bottom panel was seven stacked rows at 55% of a phone screen | **Done.** One bottom bar with a **Build** popover; a **left rail** with drawers for overlays, tax and saves; **Auto** as the default overlay, following the tool; three UI skins as custom properties. Chrome **56% → 32%** on a 1280×720 window. Found on the way: `[hidden]` hid nothing (any class rule setting `display` beats it — the minimap's own toggle had never worked) and 61 rules used system colours `--bg`/`--fg` could not reach, so high contrast had done almost nothing since N13 |
| **N25** | **Docs, and the collisions the restructure left** (P30) | S | Moving four things at once left the advisor under the rail, and two gates checked that an attribute landed rather than that it changed a pixel | **Done.** The advisor and inspector became a right-hand column (the advisor had been at the top of the LEFT edge, exactly where the rail went — the tutorial guide, under the overlay buttons). `a11y_smoke` now asserts high contrast and each skin **repaint** real computed colours. `test/overlay-auto.test.js`. Q21 answered as **A25** |

| **N26** | **Can every function be reached?** (P31) | S | The restructure put 40 of 60 controls behind a rail, three drawers and a popover. That is the right trade and it is also how a control goes missing — nothing errors, the button is simply somewhere nobody finds | **Done.** `tools/reach_smoke.mjs` walks the HUD, works out what each control is behind, opens it the way a player does, and asserts a click at its centre lands on it. Every one is reachable. **Every one inside `#hud`, which is what the selectors say and not what the claim says** — the three `<dialog>` screens are appended to `document.body` and were outside the walk until CG100 added a scan of its own (2026-11-14). It also found the reverse: `#hud > *` sets `pointer-events: auto` and out-specifies a class, so two invisible columns were swallowing **101 of 403** clicks on the map — a quarter of it, including the whole right-hand third (ruling 029) |

| **N27** | **Three things the playtest asked for** (P32) — a × on the right-hand cards, utilities that read as connected runs, and the right mouse button | S | A card that cannot be closed is a card that covers the city for ever; wire and pipe drew one square per tile with a gap at every boundary, so a run of ten read as ten dots; and the right and middle buttons were **dropped by an early `return`** under a comment claiming they panned | **Done.** Wire and pipe draw a hub plus an arm towards each neighbour their connection mask names, so runs close across tile boundaries — thin grey poles and lines, wider blue mains, each in its own style. Right-drag steps the four snapped yaw angles (ruling 006), middle-drag pans, both with a tool still in hand. The advisor and inspector take a labelled ×; a card **waiting for a decision keeps none**, because closing it would take the only two buttons that answer it off the screen (ruling 027). `reach_smoke` gained both cases; a stale-handle bug in that gate is fixed — the advisor rebuilds its innerHTML, so a walk holding a marker reported a working control as missing |
| **N28** | **The build the playtest never received** (P33) — a client that can replace itself, right drag that pans, and ground layers that close up | S | Two of the three items in P33 were reports about code that shipped in N27 and could not arrive: sw.js keys its cache on a manifest version but a browser only re-installs a worker whose OWN bytes change, and sw.js is static, so `install` ran once in the player's first session and the cache-first handler served that build for ever | **Done.** The worker is registered at `./sw.js?v=<version>` and the page reloads once when a new one claims it (ruling 031); `tools/update_smoke.mjs` deploys twice and checks the player is running the second build. Right drag now **pans**, which is what P32 asked for — N27 had put snapped rotation there, which from the hand reads as nothing happening and then the world flipping; rotation keeps the wheel button, and `play_smoke` now presses both. Wire and pipe are one width end to end, cross a road instead of vanishing under it, and every ground layer hangs a skirt below its top face, which closes the green seam roads showed across every slope (ruling 030, amended) |
| **N29** | **The camera is an orbit, and a junction looks like a junction** (P34) | S | The right button had been changed twice and still did what the left one did; and the road markings were one centred dash per tile turned to the tile's axis, so a crossroads got a single stripe pointing one way | **Done.** Right drag orbits — sideways turns freely, up and down tilts between 12° and 82° — and middle drag pans, so the three buttons finally do three things. Ruling 006 amended: the four snapped angles are what Q, E and the two-finger twist give, and `rotate` now snaps from wherever a drag left the camera. `visibleBounds` reads the pitch (1/sin), or a low camera's distance is culled away. Road markings are drawn from the connection mask: a dash on a straight run, two arms meeting at a corner, an arm per approach stopping short of the middle at a T or an X |
| **N30** | **The budget was counting a fiction** (P35, review round) | S | Nothing compared the LOD planner's estimate with what three actually drew, so N28's skirts went unpriced: the planner believed 79,068 triangles while the renderer drew 97,500, over an 80,000 budget with the whole sacrifice ladder already spent | **Done.** A road is painted into the terrain mesh — seamless by construction, and 29,868 triangles lighter; the network ribbons are quads again (−48,600). Ground and prop costs are **measured** like buildings and trees, markings are counted per junction, wire and pipe are in the estimate at all, and casters count once because the shadow pass moves three's counter by exactly zero. Estimate against actual: **1–5%** across four zooms, from 38–92%. `tools/budget_gate.mjs` is the gate that was missing; `lobby_smoke`'s resume-side tick race is closed |

## Proposed lane — The city you can zoom into (P36)

*Written 2026-09-05 from two reference shots the user supplied
(`debugging/transport-world-example.png`, `transport-world-2.png`). **Superseded
the same day by P37**: the lane is now the first third of **cityviewer**, the
renderer rebuilt to match `../fable51-worlds/` — see `specs/engine/` and rulings
032–040. Q24 and Q25 are answered (A26, A27); V4 and V5 below are amended
accordingly. The whole lane is still cosmetic: it changes no rule, no number and
no hash.*

**What the reference has that we do not**, in the order it hits the eye:

1. **Individual moving vehicles**, queueing bumper-to-bumper where a road is
   full. We draw parked cars on 28% of road tiles and nothing that moves.
2. **Ground that does not read as a checkerboard.** Our terrain is one flat
   colour per tile, deliberately ("a city grid wants to read as tiles"); at the
   zoom the reference uses, the patchwork is the first thing you see.
3. **Real relief.** `HEIGHT_SCALE` is 0.02 and elevations span ~8 levels, so a
   whole map has about a sixth of a tile of height in it. The reference has
   hills a city block tall.
4. **Perspective.** The reference converges; we are orthographic by
   construction (ruling 006), which at a low pitch reads as a diagram rather
   than a place.
5. **Richer lots** — front gardens, fences, more silhouettes and colours.

| # | Slice | Size | Why | Done when |
|---|---|---|---|---|
| **V1** | **Traffic you can see** — moving cars driven by `state.tiles.traffic` and the road connection mask | M | The engine has computed a per-tile commuter load since N7, it is hashed state, and the only thing that reads it is an overlay tint and one inspector row. The single largest gap to the reference, and the one that needs no new rules | **Done (slice V1).** `client/life/traffic.js`: cars on the lane graph, density AND speed from `tiles.traffic` — a full byte of load runs at 35% of the limit and settles at 8 cars per 100 m, an empty road at 9.6 m/s and 1.9. Renderer-side, no hash moved. 997 cars on a 64×64 at 0.09 ms a step, 3,660 on a 128×128 at 0.5 ms. A car is 82 measured triangles, so it is a ladder rung between props and markings and a resolvability gate at 18 px. `?life=0` freezes them and two screenshots of one city are byte identical |
| **V2** | **The quality setting** — Low / Medium / High, defaulted from `deviceClass()` | S | `createScene` already takes `pixelRatio`, `antialias`, `shadowMap`, `triangleBudget`, `trees`, `props` and `shadows`, and **nothing sets any of them**; `deviceClass()` has been written and unused since N12; `settings.reducedEffects` is a catalogue string with no screen. The tier is mostly wiring that exists | **Done (slice V2).** Three tiers in `data/cityviewer.json`, defaulted from `deviceClass()`, remembered, applied live without a reload; a pure frame-time governor (p95 over 60 frames, ink → shadows → supersample, never handed back); `budget_gate` at all three tiers plus the opening span. The Low tier did not fit its own budget until the ladder gained a **networks** rung — the two utility ribbons are 43% of the frame on a wired city (Q27). `ui_smoke` hit-tests the row: 101 → 108 checks |
| **V3** | **Ground that is not a checkerboard** | S | See 2 above | **Done (slice V3).** `client/world/ground-colour.js`: a corner blends only when all four tiles meeting it are natural, so a shoreline grades and a road grid stays crisp. Plus a ±6% per-tile mottle and a distance-to-street tone. `ground.blend: 0` reproduces the old picture exactly. 1.4 ms of a 11.6 ms rebuild on a saturated 128×128; triangles unchanged |
| **V4** | **Real relief** (ruling 038) | M | See 3 above. `RELIEF_M = 0.5`; a road is a corridor that owns the ground inside its half-width, so it climbs without breaking | **Done (slice V4).** The mesh, every pool, picking and the ghost read `model.heightAt`; buildings seat on the lowest corner of their lot. Picking marches the height field instead of a plane at y = 0. The **zone tint stopped being a quad** — it is a colour of the mesh like the road, because on a `hilly` slope a flat quad either sinks into the hillside or hovers over it. Full flat-layer audit in spec §5.6; the overlay wash is the one left floating (Q29) |
| **V5** | **Perspective play camera** (ruling 034) | M | See 4 above | **Done (slice V5).** `view` holds both cameras and swaps which one it points at; target, yaw, pitch and span are shared, so switching does not move the city. Perspective is the default on a fine pointer, orthographic on a coarse one (ruling 034). The LOD plan is **per chunk** and the estimate prices each chunk at its own plan — without that it was 77% over at close zoom. A sky dome and a zoom-relative haze, perspective only. Orthographic is byte-identical to V4 |
| **V6** | **Lots with something on them** | L | **Done (slice V6).** Six silhouettes per category instead of four, fourteen house roofs instead of eight, and residential boxes set back so there is a front garden with a hedge on the lot line and a path to the door. `VARIANTS` had been written down twice — in the model and in the kit — and the two had to agree or every building of a new variant would silently stop being drawn; it is written down once now, and `client_smoke` hashes every variant's vertices so a clone cannot pass as a silhouette |

**Sequencing.** Set by `specs/engine/11-roadmap.md`: E0 → V2 → E1 → V1 → V3 →
V4 → V5 → P1 → E2 → E3 → E4 → E5 → E6 → P2, with V6 and E7 when wanted.

## Proposed lane — cityviewer (P37, rulings 032–040)

*The renderer rebuilt to match fable51-worlds, in place, behind the interface
`game.js` already calls. Specification: `specs/engine/`. Sizes and definitions
of done are in `specs/engine/11-roadmap.md`; this table is the index.*

| # | Slice | Size | Depends on |
|---|---|---|---|
| **E0** | **The city model** — `client/world/`: `TILE_M`, `heightAt`, corridors from masks, lots and frontages, the building parameter function; node-tested; gate is a pixel-identical picture. **Done 2026-09-05**: 21 model tests, `instances.js` reads every building through `buildingParams`, both screenshots byte-identical before and after, `client_smoke` green | M | 035 |
| **E1** | **Lane graph** in the model. **Done 2026-09-06**: a link each way per corridor trimmed to the junction box, every non-U-turn connector as a link of the same shape, a signal on every junction offset by a hash of its tile. 5,810 links and 372 signals on a saturated 96×96, shortest link 8.32 m against a 4.5 m car (`tools/lanes_dump.mjs`). The model rebuild went **123 ms → 35.7 ms** on the way: `heightAt` had been walking every corridor per call | S | E0 |
| **E2** | **The baker and the chunk cache** — vertex-colour merge per 16×16 chunk, keyed by content hash, one build a frame | M | **Done (slice E2).** A pure typed-array merge (ruling 039 — the addons are written, not vendored), a baker that buckets by shading signature, a pure chunk hash over the tile layers and the buildings' own records, and a cache that builds one chunk a frame nearest first and disposes two seconds after a chunk leaves. 9 chunks / 9 draw calls / p95 1 ms on the saturated fixture, and an unchanged city rebuilds nothing |
| **E3** | **Ribbons** — carriageway, kerbs, sidewalks, junction boxes, a marking canvas per chunk | M | **Done (slice E3).** A pure ribbon addon — draping, mitred offsets, a crown, kerb faces, sag curves, dashes, chunk clipping and junction trimming — with the three-facing plumbing in `streets-l3.js`. 9 chunks holding 76,294 triangles, build p95 7 ms against 8 ms, `budget_gate` green on every row. `surfaceAt` returns the `y` E4's walker stands on. Three things found by looking rather than by testing: half the ribbons were backface-culled because the normal was flipped and the winding was not, the pipes were a blue staircase down the middle of the road, and the low-pitch camera was underground on any map with hills |
| **E4** | **Street camera and collision** — walk controls, walls from lots, patches from sidewalks, enter and exit; `walkthrough` and `passability` gates | M | **Done (slice E4).** A third camera mode in which the camera IS the walker. The walker and the collision world are both pure and both in node's reach (`client/life/walker.js`, `client/world/collision.js`), so a wall you can walk through is an assertion rather than a walk around the city. 161 km walked over every carriageway and both pavements of a saturated 96×96 with 0 unfinished legs, 1,127 buildings walked into head-on and none entered, and 395,230 steps pushed back — the last number being the one that proves the gate was not measuring a field |
| **E5** | **Street-level facades** — the generated spec, four category grammars, roofs with eaves, openings built outward, signage canvases, emissive buckets | L | **Done (slice E5).** Every lot in a baked chunk built at its real size on its real lot from a generated spec: walls with real holes in them, reveals built outward, a ground band, a stringcourse, five roof forms with eaves, lamps and hedges and a path to the door, and a Canvas2D fascia over every shop. All of it pure except the signs, so a hole in a roof and a window that stretched are assertions. 25.7k triangles a chunk, 2 meshes a group, build p95 6 ms — and the measurement that moved the tier budgets from a V2 prediction to a number |
| **E6** | **Time of day** — presets per rig, clock-driven with an off switch, lit windows, lamp pools, a following snapped shadow frustum | M | **Done (slice E6).** Three presets that scale the rig rather than replace it, interpolated over a second by a pure module that takes its time as a delta. Lit windows and shopfronts come on, the tier's few point lights go to the lamps nearest the eye with hysteresis so the pool does not strobe, and the sky, the fog and the clear colour all move together. A night frame is 266,538 of 320,000 triangles. `auto` is off by default and the clock mapping lives in `game.js`, because a renderer that read `state.tick` could disagree with the reducer about what time it is |
| **E7** | **Pedestrians** — nav graph, commuters and shoppers, signal waiting, a simplified rig | M | E4, E6 |
| **P1** | **Toon shading and the anime rig** — `shading: 'toon'`, ramps, the shadow-tint patch, a painted palette | M | **Done (slice P1).** `painted` is a real style rather than a lighting treatment: toon materials through a ramp, a shadow tint that patches three's own shader and warns if the chunk has changed shape, an anime rig whose cool fill carries the unlit side, and a palette of desaturated ground and warm walls. Two findings on the way — the painted palette collapsed for a deuteranope, and `shadowRadius`/`shadowIntensity` had been in the rig table since it was written with nothing reading them |
| **P2** | **Ink and grade** — depth-texture target, second-difference ink, split-tone grade, FXAA; desktop tier, governor-gated | M | **Done (slice P2).** The finish `painted` was named for. A second difference of linearised depth is zero across any plane at any angle, so the wall of windows an L3 facade puts in front of the camera draws no lines and the roofline draws one — which is why this pass is allowed where P1's luminance outline was not. The grade follows the hour. It also found that the budget had been measuring the full-screen quad, two triangles, for as long as any post pass has existed |
| **R1** | **Review fixes after E3** — cars culled to the view and counted in bounds, car pools visible after the pose, the junction speed lookup, the governor's dead rung, the street cache surviving `worldChanged`, one orbit function for the camera and the budget, a fog that is not reallocated every frame | S | E3 |
| **R2** | **Review fixes after R1** — the style setting (A36), the L2/L3 chunk-membership rule, signs shaded by the style and lit at night, the previous mode restored on leaving the street, a wall-clock day (A41), localised sign names (A40), the model derivation profiled and cut (A37), chunks ordered inside the footprint (A39) | S | R1 |
| **R3** | **Streets graded along their length** (A42) — node heights fixed, corridor profiles smoothed to `road.maxGrade` 0.15, buildings re-seat automatically; then a taller `RELIEF_M` tried and ruled on | M | V7 |
| **E8** | **Water** — a water surface per chunk, a shoreline, the walker kept out of it, a road over water as a causeway (Q58) | M | V7 |
| **V8** | **The street, finished** — trees at eye height, signal heads and crosswalks, headlights, the minimap aware of the walker and the wedge, the lobby diorama on a cheap renderer, street ambience | L | E7 |
| **V7** | **Overlays as a texture on the ground** (ruling 041) — one byte a tile in a `DataTexture` sampled by world x/z in the terrain material; the marks stay instanced; orthographic `tilePixels` fixed on portrait (A32) and the ortho screenshot re-baselined | S | V4 |

**Sequencing note.** N1 and N2 are both small and both unblock everything
visual, so they come first even though N3 is the more interesting work. N8 sits
deliberately after N6 and N7: tuning a balance before disasters and traffic exist
would be tuning the wrong game, and the sweep is expensive enough that it should
be run once against a complete simulation rather than three times against
partial ones.

**What is NOT in the next ten.** The whole multiplayer lane (M1–M6) stays behind
the singleplayer MVP by ruling 003 — the server is expensive and must not be
built on an unproven loop. Audio, accessibility and PWA (slice 4.5) come after
N10 for the same reason: they polish a game that has to be worth polishing first.

## Proposed lanes after cityviewer (2026-09-06)

*Four hand-offs, each its own file, to run in this order once `workitems-cityviewer.md` is
done through V8 — which it is, at `ed96699` on 2026-09-07, with one review slice (R4, §2f) still to
land first. Nothing here is scheduled.*

| Lane | File | What it is for |
|---|---|---|
| mainline | `workitems-mainline.md` | M1 merge `dev_night` into `main`; M2 a gate runner with a time budget; M3 the release page; M4 the Norwegian pass; M5 review fixes after the measurement lane; M6 the tidy-up the omissions sweep asked for |
| measurement | `workitems-measurement.md` | D1 a performance card (`?perf=1`); D2 real devices; D3 the tiers re-tuned from them; D4 the reference-compare sheet against the Transport Worlds shots; D5 the governor validated; D6 the big and steep maps; D7 traffic per second; D8 a viewport that can see a street chunk |
| film | `workitems-film.md` | ~~F1~~ **built** (photo mode, plan.md §10 bonus 4); ~~F2~~ **built 2026-10-04** (a shot list, a tour player and `tools/film.mjs` — the `film` gate set); F3 encode and lead the README with it |
| worker | `workitems-worker.md` | ~~W1~~ **built 2026-10-04** (the session seam on one thread); ~~W2~~ **built 2026-10-04** (the reducer in a Web Worker behind a mirror; `?worker=0` is the lever); ~~W3~~ **measured 2026-10-04** (the worker bought a month tick; a build action still blocks 38.5 ms and `createModel` is 100% of it); ~~W4~~ **built 2026-10-04** (a transport is an argument; undo is a command; the session owns the clock); ~~W5~~ **built 2026-10-04** (the acceptance gate is 13/13 with the worker on; a scenario is a save armed in node); ~~**W6a**~~ **built 2026-10-04** (stable identity: every derived thing has a key made of geometry and engine ids, and B11 rides it — 189 of 189 cars and 400 of 400 people survive a build) and ~~**W6b part**~~ (the instrument: the ~115 ms was `createModel` timed cold, the real stall was 98.3 ms warm and two thirds of it the NAV graph; a door search and a `heightAt` node walk took it to **58.9 ms**). ~~**W6b**~~ **built 2026-10-05** (the dirty set: 1,401 corridors of 1,402 and 7,611 nav edges of 7,678 reused, a build action **28.6 ms median / 20.3 best** against 98.3 warm, equality tested link for link). **W6c** is what a frame would still cost: the last 28 ms is allocation, not algorithm |
| navigation | `workitems-navigation.md` | K1 the camera cluster on screen; K2 held keys at a rate; K3 the two mouse buttons in every mode; K4 Home, double-click and a compass; K5 the phone |
| world | `workitems-world.md` | S1 civic kits per definition; S2 ground and countryside; S3 street detail and widths; S4 river cut and bridges; S5 trees, gardens, parks; S6 ambient motion; S7 windows; S8 the compare sheet row by row; **S11 steep ground — PART BUILT 2026-10-03** (a junction may move within 6 m; `walkthrough 128 hilly` runs at last and is still red, Q134); **S12 a bank, not a quay — BUILT 2026-10-03** (ruling 038 amended); **S13 the bridge — BUILT 2026-10-03** (A84, Q104, ruling 047, era 24); **S20 the shot tools aim themselves** (found 2026-10-04: `street_shots` stands against a wall, and three F2 cameras were proxies); **S14 the embankment — THREE ATTEMPTS, ALL REVERTED 2026-10-04** (Q145: a wider blend drags the streets, a ground floor buries a lot, a stone facing cannot be photographed — the blocker is the camera) |
| behaviour | `workitems-behaviour.md` | ~~B10~~ **built 2026-10-04** (Q146: `occupancy` is residents, so every shop, works and civic building asked for nobody on its pavement); B1 damage you can see; B2 buildings that age; B3 service vehicles; B4 doors and rush hour; B5 people with roles; B6 weather; B7 cars and people from the city camera; B8 cars stop at a junction; B9 the deputy lays roads near the town (engine, era 3) |
| rules | `workitems-rules.md` | ~~G1~~ **built** (A85, era 15 — and it found a third of every city standing on the road); ~~G2~~ **built** (A86, era 14); ~~G3~~ **built** (A88/A91, era 16); ~~G4~~ **built** (A92, era 12, retuned at era 13) | **the lane is complete, 2026-10-03.** Four eras, one at a time, each with its own sweep — which is what let era 15 be attributed to one rule rather than to a night's work. Five questions came out of it: Q130–Q134 |
| transport | `workitems-transport.md` | ~~T1 the avenue~~ **built 2026-09-24** (T1a engine, T1b picture); ~~T2 rail and the station in the engine~~ **built 2026-09-25** (era 6, the shared re-pin); ~~T3 rail drawn~~ **built 2026-09-26**; ~~T4 water bodies, marina, ferry, port~~ **built 2026-09-26** (T4a engine era 7, T4b the water); T3 rail drawn; T4 water bodies, marina, ferry, port; ~~T5 unlock ranks, city hall, airport~~ **built** (T5a the engine 2026-09-27, era 9 — the sweep found P87 had voided era 8; T5b the airfield, the lights and the plane 2026-10-02); T6 leisure and education coverage; ~~T7 cheap catalogue rows and kits~~ **built 2026-10-02** (era 11) — **the transport lane is complete** |

## Open questions

**`dev-questions.md` is the live list** — its bottom section holds everything still open, and its
top section keeps every answered ruling with the reasoning that produced it. The table below
mirrors it; the numbers match. User prompts are recorded verbatim in `dev-prompts.md` and cited
by number from the code they create.

| # | Question | Blocks |
|---|---|---|
| ~~Q171~~ | **Answered A148** (2026-10-12) — the soft rig stays; the cast shadow reads 14% darker where it read 8%, and `sun_shots` holds the floor at 12% |
| ~~Q167~~ | **Built 2026-10-10 under P116** — `server/static.js` is the one handler and all sixteen browser tools call it; the conversion found nine dead `const root` lines fencing dead imports, and the strippers every census reads through blind from the first quote inside a regex literal |
| ~~Q102~~ | **Answered A113** — the verge is ground, not carriageway, from the air; the house grows after, in its own round |
| ~~Q105~~ | **Answered A83** — B1a's fire costs a demanding city nothing (+1.1%) and is worth +10.4% on steady; era 4's −14% was the coupling A82 removed |
| ~~Q107~~ | **Answered A114** — the fire reads as a fire (scale, opacity and puff count up for a FIRE only); the chimney is unchanged |
| ~~Q112~~ | **Answered A115** — one time-boxed slice: something in the pool machinery swallows a pool silently, and the next one will not be rain |
| ~~Q113~~ | **Answered A82** — the deputy drew from the world's PRNG; it has its own stream since era 8, and a deputy-neutral rule change is measurable again |
| ~~Q114~~ | **Answered A116** — a lot carries its corridor id, so every cross-section question is answered from the street it fronts |
| ~~Q115~~ | **Answered A117** — a lighter road colour where `NET_AVENUE` is set, at a modest lift |
| ~~Q120~~ | **Answered A118** — the rail corridor gets its own profile and S13's per-point skirt draws the cutting; the height field does not move |
| ~~Q142~~ | **Answered A119** — relative criteria (cliffs per km, lots as a share), and the same is owed to `walkthrough` on rolling |
| ~~Q143~~ | **Answered A121, built 2026-10-04 (era 26)** — the far bank is worth a quarter of a city where the town is hemmed in by water, and nothing where it is not |
| ~~Q144~~ | **Answered A120** — `lot.maxPlinth` is a reducer rule in the shape of `maxZoneSlope`; the quay as a thing is a later content slice |

## What would make us stop and re-plan

- Wave 1's gate cannot be met: a town does not grow on its own across five seeds. The demand and
  development model is wrong and no amount of later work fixes it.
- Wave 3's traffic assignment cannot meet the month-tick budget at 128×128. Either the map size
  goes, or traffic becomes coarser — decide with numbers, not preference.
- The singleplayer MVP is not fun. Wave 5 is expensive; it must not start on an unproven loop.
- Hash divergence between client and server survives a week of investigation. The whole
  multiplayer design rests on one engine producing one answer.
