---
name: sim-gate
description: Run and interpret City Grid's headless simulation gates — soak, event census, and the balance sweep. The standard verification for any gameplay slice. Use after changing growth, economy, services, traffic, disasters, demand or AI mayor doctrine, or when asked whether a balance change is safe.
---

# The simulation gate

The unit suite alone has never been enough for gameplay. AI mayors playing headless cities are what
stand in for playtesting at scale, and every gameplay slice ends here.

## The three instruments

| Instrument | Command | Answers |
|---|---|---|
| **Soak** | `node tools/soak.mjs [years] [seeds…]` | Does it survive? Five pinned seeds × N city years with invariants and checkpoint hashes |
| **Event census** | `node debugging/dbg_systems.mjs [years] [seed]` | Did it actually *fire*? Per-event-kind counts and the year each was first seen |
| **Chaos** | `node tools/chaos.mjs [commands] [seed]` | Can it be broken? Random legal and illegal commands against two engines |
| **Map sweep** | `node tools/mapsweep.mjs [count] [size] [seats]` | Is generation fair? Acceptance rate and district spread. `MODE=`, `WATER=`, `STYLE=` |
| **Client smoke** | `node tools/client_smoke.mjs` | Does the real client draw a real city? Page errors, draw calls, instancing |
| **Screenshot** | `STYLE=… SPAN=… node tools/screenshot.mjs out.png [seed] [years]` | What does the renderer look like? |
| **Play gate** | `node tools/gates.mjs hands` (`play_smoke`) | Can a person actually build, on a mouse AND on a phone? A set of its own since CG63b: it and `ui_smoke` went over the shared 360 s budget, and they were always two questions |
| **UI gate** | `node tools/gates.mjs screens` (`ui_smoke`) | Does every button do what it claims, hit-tested? Does every overlay render, and render *differently*? |
| **Save gate** | `node tools/save_smoke.mjs` | Does a city survive a closed tab, hash for hash? |
| **MVP acceptance** | `node tools/mvp_acceptance.mjs` | All thirteen §24 criteria, desktop and phone |
| **Disaster soak** | `node tools/disaster_soak.mjs [games] [years]` | Does every disaster fire, and leave a repairable city? |
| **Traffic gate** | `node tools/traffic_gate.mjs [games] [years]` | Does routing fit the month tick? Does congestion track the city (people-per-road, population or driving demand) or the dice? |
| **Balance sweep** | `node tools/sim_sweep.mjs [games] [years]` | 200 games × 4 configurations; writes reports/balance-eraN.md |
| **The release gate** | `node tools/gates.mjs release` (`room_soak 5 --eight`) | Eight scripted clients on one region for five city years: one hash, requests both ways round the ring, and plan §3.8's second measured row — the pump's p99 and the bytes a client costs. The BROWSER half is eight contexts inside `room_smoke`, one of them a phone |
| **Region sweep** | `node tools/region_sweep.mjs [games] [years]` | FOUR seats, four deputies, five arms: the multiplayer rules, which do nothing at one seat. Writes reports/region-eraN.md at 200+ games and **nothing below that**, so the gate's sample cannot overwrite the era's report |
| **Play shot** | `node tools/play_shot.mjs` | What does the real page look like, both viewports? |
| **Style sheet** | `MODE=city node tools/style-sheet.mjs` | All three styles from one city, side by side. `MODE=city` shoots them through the perspective camera: a style is geometry, shading and palette, and none of those should change with the projection |
| **Where is it?** | `ZONE=residential node tools/where.mjs` | The densest window of a zone, the zone mix, the paved fraction |
| **Server gate** | `node tools/serve_smoke.mjs` | Does the game work on the server `run.sh` starts, at the bare origin? |
| **Reach gate** | `node tools/reach_smoke.mjs` | Can every control be brought on screen and clicked — and does the map still take a click? |
| **Access gate** | `node tools/a11y_smoke.mjs` | Keyboard only, 200% text, high contrast and each skin repainting real colours |
| **Lobby gate** | `node tools/lobby_smoke.mjs` | New game, settings, Continue — hash for hash |
| **Offline gate** | `node tools/offline_smoke.mjs` | Network off: does it open, start, build and save? |
| **Update gate** | `node tools/update_smoke.mjs` | Does a NEW build ever reach a player who already has the app? |
| **Budget gate** | `node tools/gates.mjs budget` — a set of its own since B3a, when `render` reached 298 s of its 300 s budget and M2's rule says split rather than raise. `render` is walkthrough, passability and lanes_dump now (55 s of 120); `budget` is 231 s of 360 | Is the frame inside its triangle budget on a SATURATED city, at **both projections**, every tier and the opening span — and does the planner's estimate still match what three drew? |
| **Picture gates** | `node tools/gates.mjs shots` and `node tools/gates.mjs transport` | Tools that COUNT what they photographed before calling it a river, a fire, a ruin, a patrol, a window, rain, an avenue, a railway or a harbour. They existed as hand-run scripts until P75's omissions round found that nothing ran them, and T4b SPLIT them along the lane when the one set reached 397 s of a 360 s budget: `shots` is the world and behaviour lanes (211 s), `transport` is T1-T4's (187 s) |
| **Lane dump** | `node tools/lanes_dump.mjs [size]` | What did the lane graph come out as? Link, node, turn and signal counts, the shortest link against a car's length, **and what the services step costs** — mean/p95/max over 120 warm frames with the route searches and the skips beside it, over a 1.5 ms budget (CG10). No browser: the model is pure, which is why this is the one frame cost in the project that is not SwiftShader's |

**Read the era report before choosing a threshold.** Any rule keyed on a simulation quantity —
`civic.pollutionAverage`, `crimeAverage`, `landValueAverage`, population, congested tiles — has a
distribution printed in `reports/balance-era*.md` after every sweep. T7 guessed that a waste
facility should be built when pollution over developed land passes **24**; the report says **1 to
2** in every configuration, so the rule could only ever fire in a village — where it bankrupted the
town, which peaked at sixty people against 1,260 without it. Grep the latest report for the
quantity, pick from what it says, and prove it with a one-seed worktree probe (the tree with the
rule and the tree without, side by side) before the 200-game sweep.

**And `n * per < others` is true the moment a town has one building of anything.** A rule meant as
"one per thirty buildings" buys its first at one. `(n + 1) * per <= others` is the form that means
what it says. Both halves of this were in the same turn.

**Twelve browser gates, and they are cheap to run all of them.** Do:

```
for g in serve_smoke reach_smoke ui_smoke a11y_smoke lobby_smoke \
         mvp_acceptance save_smoke play_smoke offline_smoke update_smoke \
         budget_gate client_smoke; do
  printf "%-16s " "$g"; node tools/$g.mjs 2>&1 | tail -1
done
```

### Half the renderer is invisible to `node --test`

`node` cannot resolve `three` — the vendored copy is reached through the page's
importmap — so **every module that imports it is invisible to the unit suite**.
Three real defects in the cityviewer lane lived exactly there:

- `MARK_LIFT` used and never defined, on a branch only taken below 20 px a tile;
- picking building an orthographic ray, exact at the centre of the frame;
- `export { CHUNK } from "…"`, which re-exports without binding the name, so
  every use of it in that module was `undefined` and the page threw on load.

All three passed a green suite. So the split is deliberate: **decisions go in a
module node can load; what imports three is plumbing**. `merge.js`, `ramps.js`,
`streaming.js`, `lod.js`, `governor.js` and everything in `client/world/` are on
the node side, and `test/purity.test.js` holds the list of what is not — so it
cannot grow by accident.

When something IS in the plumbing, the browser gates are the only instrument.
Run `client_smoke` after any change to a three-importing module, before the
suite feels like enough.

### A gate that counts containers passes on an empty city

E2's first street-chunk check reported "9 chunks live" and passed — on nine
chunks holding **zero triangles**, because the gate's city has roads and zoning
but no buildings (nothing develops without power and water) and there were no
lots to bake. Count the contents, not the containers: triangles, not chunks;
tiles paved, not commands accepted.

### A gate that drives one configuration proves one configuration

City Grid now has two projections, three quality tiers, two viewports and a
height field, and the same code path behaves differently in each. Three bugs
this lane were invisible to a single-configuration gate:

- **picking built an orthographic ray** — exact at the centre of the frame and
  wrong at its edges, so a gate that clicks the middle passes it;
- **`span` means tiles across the shorter axis**, so a perspective eye distance
  derived from it as if it were the vertical extent is right in landscape and
  wrong on a portrait phone;
- **markings are not drawn below 20 px a tile**, so a `ReferenceError` on that
  branch survived the default-span screenshot and 639 source-reading tests.

So `play_smoke` runs four viewport/projection combinations and `budget_gate`
runs two projections × three tiers × four spans. When a gate goes red in one
combination and green in another, **the pair names the cause** — desktop
perspective green beside phone perspective red said "portrait", not "perspective".

**Freeze the life before you measure or shoot.** `?life=0` (and `life: false` to
`screenshot.mjs`) stops the traffic where it settled. Without it two shots of one city differ by
however far the cars moved between them, and every picture gate becomes a flake.

**A browser gate also needs the first-run card put away, and in the CONTEXT.** CG47's controls
card is a dialog over the HUD that swallows the next click, and six gates now dismiss it — five of
them learned on the day it shipped and `room_smoke` was missed, so it was **red for three days and
five slices** and nobody saw it, because `room` is not in the set a slice runs. Clicking
`#controls-dismiss` after the load is not enough where a gate opens many contexts (thirteen in
`room_smoke`, several outside its own helper), so there are two shapes in **`tools/lib/browser.mjs`**
and the first is the one to reach for: `cardOff(context)` writes the setting before any page in that
context loads, and `dismissCard(page)` clicks it away on a page already open. Nothing else may do it
— `test/tools.test.js` holds both directions (no gate inlines either idiom, and no gate that clicks
forgets the card), because the hand-written version had grown to **42 copies across 14 gates**
before anyone counted.

**That module is where the rest of a gate's opening belongs too** (M17): `launchBrowser(chromium)`
is the one Chromium — 25 launches in four shapes, five of the picture tools missing the SwiftShader
flags the others pinned — and `started(page)` waits for the city and puts the card away in one call,
which is what 28 of the 34 hand-written waits wanted. `waitForCity(page)` is the wait alone, for a
gate whose subject IS the card. Four guards hold the four shapes. **And run `room` after a slice that touches the HUD**, not only after one that
touches a room: a dialog that covers the page is a HUD change that only the room gate can see.

**And freeze the CLOCK before you play a scripted city: `?paused=1`.** `CITY.pause()` from inside
the page is one tick too late — the clock has been running at 400 ms a tick since boot, so whether
a tick landed before the pause depends on how busy the box is. `worker_smoke` compares its two arms
tick for tick and read **201 vs 202** on a loaded machine: a gate going red for the weather, and
three runs alone to prove it was the weather and not the slice (which is what
`a-gate-run-is-exclusive` costs every time). With the lever both arms are exactly 200. Any gate
that scripts commands and then batches ticks wants it.

### A cost model is a memory, and memories go stale

The triangle budget is enforced by measurement (ruling 019) — and for four
slices nothing compared the planner's *estimate* with what three actually drew.
N28 turned a road into a twelve-triangle skirted box while the cost table still
said "one upward quad": the planner believed 79,068 triangles, the renderer drew
97,500, and a saturated city rendered with no trees and no markings and was over
budget anyway. Twelve gates, a green suite, and plausible screenshots throughout.

Two rules fall out of it:

- **Price a new cost AND measure it.** `createInstances` measures every pool's
  real geometry and passes it to `setCosts`. A constant in a table is a claim
  about code somewhere else.
- **Measure before you optimise, and delete what does not pay.** Three optimisations were
  attempted on the model's `heightAt` in E1. A corridor-box index took the rebuild from 123 ms
  to 75; a segment-level index on top of it measured **worse** and was reverted; taking a
  connector's end heights from the links it joins took it to 35.7. Two of the three guesses
  about where the time went were wrong, and only the measurement said which.
- **An over-charging model is as damaging as an under-charging one.** The
  correction loop only steps DOWN, so an estimate that is too high silently
  sacrifices detail the frame had room for and nothing gives it back. The shadow
  pass doubling cost the props at close zoom for exactly this reason — and the
  doubling was measured and true when it was written.

### Green gates say nothing if the player is running a different build

Two of the three items in the P33 playtest were reports about code that had
shipped three days earlier, been gated ten ways, and **never reached a
browser**: the service worker served cache-first and only ever installed once,
because a browser re-installs a worker when the WORKER'S OWN bytes change and
sw.js is static (ruling 031). Every gate was green the whole time, because every
gate opens a clean profile.

So: **when a playtest reports behaviour that the code says is impossible, check
delivery before you check the code.** Correct code plus a user who disagrees is
the shape of a delivery problem. `update_smoke` is the standing answer — it is
the only gate that opens the app twice with a deploy in between — and any
capability that is only ever exercised on a clean profile is untested by
definition.

### A browser gate is a program that can be wrong about the game

More than half of the failures these gates have reported were **the gate's own**,
and each one looked exactly like a real defect until it was chased. The four
that have actually happened, as rules:

- **Re-resolve, never hold a handle.** A panel that rebuilds its innerHTML — the
  advisor does, on every refresh — throws away any marker attached to its
  children. A walk that tagged once reported a working button as missing.
- **Put the state back after every step.** A gate that opens a panel and leaves
  it open reports collisions no player meets; one that injects a card to test a
  rule then measures that card as furniture.
- **Hash before the await.** `pause()` does not stop a tick already on its way;
  it lands during the next `await`, and the city hashes one month ahead of the
  bytes it just saved. One run in four, and it looks like a save bug.
- **Start from a known state, not from wherever the last step left things.** A
  toggle test that begins open measures the opposite of what it claims.
- **Measure a delta, not an absolute.** "Right drag does not build" failed at 13
  paved tiles that four checks earlier had deliberately laid down. Ask what
  changed across the step, not what the world contains.
- **Retry through a navigation the gate itself provoked.** `update_smoke` asked
  the page a question while the page was reloading — which is the behaviour it
  exists to prove — and got `Execution context was destroyed`.

Before believing a gate's red, ask what the gate did to the game.

**A long-run soak measures whoever played it.** If a gate runs the deputy for
25 years and reports the end state, it is measuring the deputy — an "expand"
heuristic that will not rebuild a lost power plant. Say whose competence a
measurement is about, and when a slow decline follows a shock, run the same seed
with the shock switched OFF before blaming it (ruling 025).

**And a gate's proxy can lean on how the deputy plays.** B9 changed only the deputy's road rule and
`traffic_gate` went red: congestion against people-per-road fell from r 0.55 to 0.07. The traffic
model was untouched. The old deputy paved about 2,060 tiles in every game, so people-per-road was
population over a constant. Congestion against driving demand (cars × routed commute) was 0.87
before and 0.92 after, and the gate reads that now, alongside the old two. When a deputy change turns
a gate red, ask what the gate's measure divides by, and whether the old deputy held it fixed, before
blaming the system.

Frame the shot with `tools/where.mjs` first. Four screenshots were once taken at
spots with no buildings in them, which proves nothing and wastes a round.

**Plain is the shipping style** (ruling 022) — check it first and always; `pixel`
and `painted` are the seam and only need to still render.

Anything visual ends with a screenshot **that you then look at**. Four rendering
bugs in slice 1.2 — a backface-culled ground, terrain seams, pipes drawn above
ground, and a missing colour-space conversion — were all invisible to every
test and obvious in the picture. The reports were correct in each case.

To measure on seeds the change was **not** tuned against — which is the whole
point — call `soak({years, seeds})` from a one-liner with a different seed
block, as the dev-log entries do. Tuning until the five gate seeds pass and
then reporting that the gate passes is not a measurement.

## Order of use

1. **Soak first.** If invariants break or a hash moves, nothing else matters yet.
2. **Event census second.** A system that never fires passes every soak. This is the step that
   catches a feature which silently does nothing — the most common way a slice looks done and
   is not. It has already earned this position twice: it found that half the event kinds never
   fired (a probe defect), and then that the city was abandoning almost exactly as many buildings
   as it developed (a real one).
3. **Chaos third**, for anything that touches the command surface or permissions.
4. **Sweep last**, and only for balance questions.

## Reading the results

**Never tune on five seeds.** Five seeds tell you a system fires. Only 200+ games tell you what is
fair. A lean that looks decisive at n=30 is regularly geometry at n=600.

**Verify the instrument before believing the reading.** A probe filtering on the wrong event field
reports zero of something in a world full of it, and telemetry that only records success will
present a dead subsystem as a live one. If a number looks impossible, check the probe first.

**When a probe and a sweep disagree, check the config plumbing first.** `=== true` versus
`!== false` on a config flag once meant the served game and the sweeps were running different
games for days. This is the single most expensive class of bug in the reference project.

**Sandbox traps.** Before diagnosing an "engine bug", check the fixture: a test city with whole-map
utilities, one road, or a single seat produces fake verdicts.

## Era discipline

Every number belongs to an era — a coordinate change, a balance pass, a demand-model change all
start new ones. Record the **commit** and the **era** with every measurement. Numbers from a
previous era are void, not "roughly comparable". Multiplayer rows never mix into singleplayer
baselines. Constants inherited from `specs/referencedata.md` are `era 0, untuned` until a sweep
says otherwise (ruling 007).

## What to report

Not "the gate passed". Report:

- Seeds, games, era, commit.
- The invariants that held and any that were close.
- Which systems fired and which did not.
- The distribution, not just the mean — a fair average hiding a bimodal outcome is not fair.
- For multiplayer sweeps: per-seat land share and score spread, because regional demand
  (ruling 001) makes snowballing the named risk.

Then write it into `dev-log.md`, and into `reports/` if it pins a new era. Four things must agree
before the era is finished, and three of them are tested:

- `data/balance.json`'s `era` and its `note`, which must name the era and `sim_sweep`
  (`test/rules.test.js`);
- `reports/balance-era<N>.md` and `.json` — **the same run**, which they were not for era 29
  (`test/docs.test.js`);
- the mirror in `engine/rules.js` (the drift test);
- `RELEASE.md`'s era line, and whichever lane file carries the item.

## The deputy's randomness (A82, era 8)

The deputy draws from **its own** stream — `(seed, tick, seat, index within the turn)`, reset every
turn — not from `state.rng`. Before era 8 it shared the world's stream with `development.js`,
`fire.js` and `disasters.js`, so one extra deputy action shifted every later fire and every later
growth roll, and a sweep comparing two eras compared two worlds rather than two rules.

What that buys, and what it does not:

- A rule change that does **not** alter what the deputy builds is now cleanly measurable — the sea
  gate's terms came out monotonic in all three quantiles at thirty seeds, where the same sweep had
  never been monotonic before.
- A change that **does** alter what it builds still moves the trajectory. That is real, not an
  artefact. Report it as "the feature changes the city, and here is by how much", and run the null
  arm anyway.
- **Still run the null arm.** An arm that does the same thing with the feature removed is the only
  way to tell a mechanism from a sequence, and it is cheap.

## A new column has no "before" (G2, era 14)

When a slice adds a measure to `sim_sweep.mjs` — G2 added the power grid's component count and the
count of dark buildings — the previous era's report **cannot** carry it, so there is nothing to
compare the new number against and the temptation is to report it alone.

The fix costs one worktree: `git worktree add <dir> <previous commit>`, copy the **new**
`tools/sim_sweep.mjs` into it, and run both sweeps at the same 200 games. The old code measured on
the new instrument is the before. G2's came out as 8 components and a median of 10 dark buildings
a city (p95 184) against 1 component and 0 dark — a figure no era-13 report could have contained.

Two things to keep straight when doing it:

- The arm's `data/balance.json` still says the old era, so it writes `balance-era13.md` **inside
  the worktree**. That is correct and it must not be copied into `reports/` — the era's report is
  the one the era shipped. Quote the arm's numbers in the dev-log and say they came from an arm.
- Run the two sweeps in parallel. They are single-threaded and there are twenty cores.

## A rule that does nothing at one seat (X4g, era 31)

`sim_sweep` plays **one seat**, and three of this project's options divide a region between
several: `splitRule` divides its money, `mutualAid` decides whether a station covers a
NEIGHBOUR's street, `disasterAid` decides whether relief reaches the seats a disaster reached or
all of them. At one seat all three are identities — not "small", not "hard to see", but
arithmetically the same city — so no number from `sim_sweep` could ever have moved, and running it
to decide them would have produced a flat table and the wrong conclusion.

`tools/region_sweep.mjs` is their sweep: four seats, four deputies, one map, no socket. Three
things in its shape are the reusable part.

- **Measure the SPREAD, not the total.** Population and treasury totals answer "is the region
  alive". The gap between the best and worst seat, as a percentage of the mean, answers "is it
  fair" — and fairness is the whole of what these rules are for. A rule that moves the total and
  not the spread has not done the thing it was turned on for. Relative rather than absolute,
  because an absolute gap grows with the city and would call every era less fair than the last
  (A119).
- **One arm per rule.** There WAS a `split-equal` arm between the null and `split-population`, and
  it proved the baseline until A142 made a split divided equally the default — at which point it
  became the null arm with another name and nobody noticed for three days. Era 31's re-run (D11)
  caught it: both arms returned **3,905 residents and §6,181,849** on demanding-64, byte for byte.
  It measures `treasury: "separate"` now — a purse per seat, **101% treasury spread against 2%**,
  and four times the relief payments — which no arm, gate or lobby control had ever touched.
- **Check the arms before spending fifty minutes on them.** `test/sweep-arms.test.js` resolves each
  arm's options through `defaultOptions` and asserts they differ, that the null arm carries none,
  and that every other arm moves exactly one field. The 200-game run is what FOUND the identity
  arm; a unit test is what stops the next one, and it costs a millisecond.
- **An arm that changes nothing fails the gate.** The tool compares every arm against the null on
  eight measures and exits non-zero if one moved none of them. Three of these options were
  declared and unread for five waves; a rule wired to something no city reaches is that state
  again with extra steps, and the only instrument that can see it is an arm.
- **And ask who can CHOOSE the rule an arm measures.** Era 31 priced three region rules at 200
  games an arm and the lobby offers a row for none of them (X8): the reducer reading an option is
  the half a census can see, and the control is a different layer. `test/omissions.test.js` has
  both halves since 2026-10-13.

## The sweep is its own set (M9, 2026-10-08)

`node tools/gates.mjs sweep` is `sim_sweep` alone, 586-628 s; `sim` is the two soaks,
`disaster_soak` and `traffic_gate`, 354 s. They were one set at 982 s of a 900 s budget, with the
sweep two thirds of it — so a gameplay slice can run the soaks in six minutes and take the sweep
when it wants a REPORT. Which is also the honest division: the sweep is the only gate that WRITES
one, and an era is a deliberate act.

## Two rules in one era: an arm each, and keep them (era 30)

L2 raised the price of clearing ground and D8b put the quests into the tools, and A133/A136 asked for
them together. One sweep would have said "the treasury moved by fifteen thousand" and been unable to
say which rule did it — which is the attribution A82 bought and that combining eras gives straight
back.

So: **one arm per rule, and the arms are kept beside the report**, as
`reports/balance-era30-arm-{bulldoze,quests}.{md,json}`. Each arm is the era's tree with one of the
two changes turned off, measured at the same 200 games and 25 years. Era 29's report is the null.

Two mechanics make it cheap:

- **A lever for each change**, so an arm is an environment variable rather than a worktree where
  possible — `QUESTS=0` is D8b's, and it is also the only way to reproduce an older era's numbers on
  this commit. A change nothing can switch off needs the data put back for one run; do it in a
  script with an assertion on what it expects to find, and restore it in a `finally`.
- **`sim_sweep` writes `balance-era<N>.{md,json}` from `rules().era`**, so an arm overwrites the
  canonical report. Run the arms FIRST and move each pair aside as it lands; run the era itself
  LAST, so the file left standing is the one the era shipped.

The payoff here was a clean null: the price arm's treasury is byte-identical to the null with
disasters off — the deputy only bulldozes to clear a ruin — and the quests pay 13,600 to 17,500 into
four to five million without moving a single population median outside demanding. A null result
measured three ways is worth more than a combined number nobody can take apart.

## A short sweep run overwrites the era's report

`node tools/sim_sweep.mjs 2 25` — the obvious way to smoke-test a change to the tool — writes
`reports/balance-era<N>.md` and `.json` from those two games, over the 200-game report the era
shipped. It happened once in era 16's round and was caught by `git status` rather than by anything
else, because a two-game report looks exactly like a real one.

Bump the era FIRST, or smoke the tool in a worktree. And read `git status` before committing a
slice: a report whose era is not this slice's has no business in the diff.

**Bumping the era makes the suite red until the sweep has run**, which is the tripwire that stops
an era from existing without a measurement: `test/rules.test.js` holds *every balance era has a
sweep report that justifies it*, so `data/balance.json`'s `era` and `engine/rules.js`'s mirror both
go up, the suite goes red, and it comes back green when `reports/balance-era<N>.md` lands. Both
places, as ever — the drift test compares every section but the note.

## The null arm for a deputy-decision change (CG1b, G6, G7)

CLAUDE.md: *a change to what the deputy DECIDES voids every sweep number, including a change that
keeps every rule* — and the pinned fixtures cannot see it, because they are built from explicit
commands and never run a deputy. The cheap, decisive instrument is the **soak run on both trees,
back to back**:

```
cp engine/deputy.js /tmp/new.js && git show HEAD:engine/deputy.js > engine/deputy.js
node tools/soak.mjs 40 1001 1002 1003        # before
cp /tmp/new.js engine/deputy.js
node tools/soak.mjs 40 1001 1002 1003        # after
```

Identical hashes mean the change is invisible to a city that never meets the case, which is the
**null arm** and is what lets a refactor land without an era (CG1b's two module globals, G6's
bulldozer). Different hashes mean it IS an era, and then the 200-game sweep decides what moved
(G7: the deputy rebuilding a station a disaster took).

**Verify the arm can see the subject before believing it.** The soak's three cities report
`fires 0`, so they never lose a building — exactly the case G7 is about. One probe printed what
those cities build (`marina 1, ferryTerminal 1, railStation 1` on two of the three), which is what
made the identical hashes mean something rather than nothing.

## A rule the sweep cannot see (G3, era 16)

Before running the gate, ask **does the deputy build the thing this rule is about?** G3 gave
`def.landValueBonus` a mechanism; the deputy builds exactly three buildings that carry one — a rail
station, a marina and a ferry terminal, one each a city — and has never built a park. So the 200-game
sweep could only ever say "this costs nothing", and reporting that alone would read as "the rule does
nothing".

The pair that answers it:

- the **sweep** for the cost, over the cities the project actually measures;
- a **scripted two-arm probe** for the mechanism — the same town built by command, 40 seeds, with
  and without the thing. G3's said a park was worth +33 land value before and +55 after, with crime
  13.3 → 6.7.

Run the probe against a worktree at the previous commit as well, or the arm measures the rule
against *nothing* rather than against the behaviour it replaced.

And file the gap: "the mayor never builds X" is a question (Q133), not a footnote. It is the third
time this project has found one — the fire station before B1a, the school before T6, the park now.

## Measuring one rule, now that it is possible (A83)

`tools/fire_arms.mjs` is the shape: the SAME build, the SAME seeds, one constant changed, the
sweep's own recipe so the numbers sit beside `reports/balance-era*`. It is not a gate — it answers
a question and then it is a record.

Two things it does that a sweep does not, and both are why it could answer Q105 when six eras of
sweeps could not:

- **It changes a rule, not a build.** An era-to-era comparison changes everything at once; an arm
  changes one constant. Since A82 that is enough, because the deputy no longer re-rolls the world.
- **It prints the mechanism beside the outcome.** "Fires spread 136 tiles a city against 6.9" is
  what says the rule is actually doing something; without it, a flat population row could mean the
  rule does nothing OR that the arm never fired. Always print the thing the rule acts on.

Its answer was that B1a's fire costs a demanding city **nothing** (+1.1%) and is worth **+10.4%**
on steady — the opposite of the reading the era-4 sweep had carried for two months.

## A per-frame search whose inputs cannot change is a cache you have not written (CG10)

The service vehicles re-ran **64 Dijkstra searches a frame** for routes that did not exist — an
outbreak no clinic can drive to, a beat on a road island — because a failure looks like "nothing
happened" and costs exactly what a success costs. The lane graph is fixed for a `createServices`
object's life (`scene.js` builds a new one on `worldChanged`), so the failures are as cacheable as
the answers: **7.654 ms → 0.104 ms mean** on the saturated 96, with an identical fleet.

Two rules came out of it:

- **Keep both counters.** `searches` and `skipped` are printed side by side, because a time with no
  `skipped` beside it cannot say whether the city under test has the case in it at all.
- **Set the threshold so it fails the OLD code.** 1.5 ms mean here, against 2.006 before and 0.391
  after — the only way to know a tripwire would have caught the thing it was written for.

## A determinism check compares two things — were they equally warm?

`motion_shots` asserts that two `?life=0` screenshots are the same bytes. It had been red on and
off for a month and the dev-log wrote it off as contention, because it had once been green alone.
At S24 it failed **alone**, every time, with the same two hashes — which is not a flake and not the
scene: each shot opens its own page and draws thirty frames, the chunk baker slices by wall clock,
and the second page is warmer than the first, so it bakes more of the far city in the same thirty
frames. 13,860 px of difference, all in the band where the far streets are.

A throwaway shot before the pair makes them identical.

So, for any gate that compares two runs: **warm the instrument first**, and when it still differs,
say how much and where — `tools/lib/pixdiff.mjs` prints the count, the share and the box, because
"they differ" sends the reader back to measure it by hand, which is what happened both times this
fired. And before believing a determinism red, ask the counterfactual: stash the change and run it
again. That took four minutes here and moved the finding from "the slice broke the gate" to "the
gate was measuring the machine".

## A gate that drives a point must ask what is under it

`page.click(selector)` is protected: Playwright resolves the element, waits for it and complains if
it is covered. **A wheel, a hover, a pointer-lock drag and a CDP touch have no such protection** —
they deliver to whatever is topmost at those coordinates at that moment.

This has cost real time twice:

- the street-leaving wheel at the centre of `#city` went to `#bands`, because entering the street
  on a phone-width viewport brings up the rail and the inspector over the middle of the canvas. The
  row read `still "street"` as though the game had refused. The ENTRY at the same coordinates had
  worked: the layout changed between the gate's two wheels;
- and `boundingBox()` hangs under pointer lock, which is why the rect is read inside the page.

So: resolve the point through `document.elementFromPoint(x, y)` and assert what owns it, re-resolve
after anything that can change the layout (a mode change, a panel, a dialog), and fail loudly when
no candidate point belongs to the thing you meant to drive.

## A viewport is a configuration, and a gate that keeps one proves one

Every gate picks a viewport at the start and keeps it — which is why `resize` went undriven from the
renderer's first day to 2026-11-20, although `game.js` had always answered it. `page.setViewportSize`
mid-run is the orientation change a phone player makes, and the monitor a window is dragged to; the
claims are the backing store (CSS size × `devicePixelRatio`), the camera's **aspect** (a stale one
is a stretched city), that the renderer is still drawing, and that the new shape does not scroll.
`ui_smoke`'s phone block has them. The same thinking applies to any other configuration a gate
freezes: a projection, a quality tier, a `devicePixelRatio`, a colour scheme.

## Two preferences that can both be on are a third configuration

"A gate that drives one configuration proves one configuration" is in CLAUDE.md about projections
and quality tiers. It applies to PREFERENCES too, and there the pair is the configuration nobody
drives: `a11y_smoke` had asserted high contrast, and asserted each skin, since P30 — and a skin
cancelled high contrast outright for two waves, because both write the same five custom properties
and the skins are written later in the stylesheet (CG49).

So when two settings can be on at once — contrast and skin, reduced motion and life, a quality tier
and a projection, a language and a layout direction — drive the combination and assert which one
wins. And in CSS, make the winner win by specificity: anything decided by source order is a rule the
next addition rewrites in silence.

## Open a panel idempotently, and beware a defect faster than the answer

Two traps that cost five runs on one row (CG36):

- **A toggle is not an open.** The rail buttons are
  `openDrawer(openKey === key ? undefined : key)`, so `page.click("#rail-budget")` CLOSES the drawer
  an earlier block left open. Write an `openX()` that checks `aria-expanded` first. And note what
  hid it: the rows above drove their `<select>`s by dispatching `change` on the elements, which works
  on an invisible control — those rows prove the wiring, not the reach, which is why the
  reachability sweep is a separate gate.
- **A race with a round trip cannot be driven one step at a time.** The defect was a handler that
  posted on every `input` of a drag and wrote the city's stale rate back. Real key presses passed
  against the defect, because the worker answers between presses, and so did an immediate read. Only
  an `input` burst in one task — what a 60 Hz drag delivers — is faster than the answer. Say in the
  row why the real path could not carry the claim.

And when a row means "nothing was posted", count the posts (`CITY.pending`), never read the state:
the state is the old value in both arms, because nothing has answered yet.

## A claim about a duration shorter than a frame needs one task

`press(selector, 0)` — mouse down, mouse up, no wait — is not a press shorter than a frame: those
are two CDP messages and a frame fits between them, so a held intent moves the camera and the row
passes against the defect (CG42). Only `pointerdown` and `pointerup` dispatched in ONE page task are
shorter than a frame. Use `pointerId: 1` and a real `mouse.move` first, because a handler that calls
`setPointerCapture(event.pointerId)` throws on an id the browser has no record of — and that throw
takes the handler with it, so the row measures nothing and looks like a defect.

The mirror of this: when a fix makes a control start obeying a ruling it had been ignoring, re-read
every existing row that drives it. Two rotate rows here had been passing on the buttons' wrong
behaviour, and a 350 ms press became the one duration with no definite outcome.

## A shader cannot run in node, so measure it by removing it

Two claims about GLSL landed on 2026-11-24 and they needed two different instruments:

- **CG77** (the outline compared encoded luma with linear luma, darkening flat mid-tones): measured
  by setting `uOutline` to zero and diffing the same frame — the share of pixels the effect changes
  IS the claim. It touched **86.8%** of the frame with the defect and **9.23%** with it fixed. The
  renderer grew a read-only `post` getter so a gate can reach the uniform; without such a lever the
  claim cannot be made at all (`fallback-needs-a-lever`).
- **CG78** (a `mix` weight that was the light's intensity, so it extrapolated): a SOURCE assertion
  about the shape — the weight must be clamped, named, and used by both halves — with the measured
  numbers in the test's comment. A source assertion is usually a smell
  (`a-test-that-transcribes-a-line`); it is right here because the shape is exactly what was wrong
  and no frame diff can isolate one light's band.

And the GLSL lives inside a JS template literal: **a backtick in a comment closes the string**, which
`node --check` reports as a syntax error inside the shader.
