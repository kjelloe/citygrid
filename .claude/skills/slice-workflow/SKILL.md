---
name: slice-workflow
description: Deliver a City Grid slice end to end — design check, tests first, implementation, double-run suite, the slice's own gate, dev-log entry, doc sync. Use when implementing any slice from plan-v1.md, or any change substantial enough to need a gate.
---

# Slice workflow

A slice is the unit of work in this project. It is named after its entry in `plan-v1.md`
(`0.2`, `1.3`, `5.4`…). **A slice that cannot state its gate is not a slice yet** — go and find
the gate, or split the work until one exists.

## 1. Orient before touching code

- Read the slice's row in `plan-v1.md`: contents, **depends on**, and **done when**.
- Read the design it implements in `specs/gamedesign.md`, and the architecture in `specs/plan.md`.
  A renderer slice (E-, V- or P-series) is specified in `specs/engine/`; read the document the
  roadmap row names, and `12-decisions.md` for what is already settled.
- Check `specs/rulings/` for anything that constrains it. Rulings are cited in code as
  `// ruling 004`.
- Check the bottom section of `dev-questions.md`. **If the slice depends on an open question, stop
  and ask** rather than guessing — a guessed answer becomes load-bearing before anyone notices.
- Check `dev-log.md` for a previous attempt. Dead ends are recorded with their measurements
  precisely so they are not re-walked.
- **For a cityviewer item, `workitems-cityviewer.md` is the contract** — its "Do", "Tests first",
  "Gate", "Must not change" and "Review will check" lists are what the review re-runs. Read the
  whole item before starting: V1's zero-length right turns were caused by reading past a phrase
  ("short of the node **box**") that the item had already got right.
- **Check whether the file you are about to create already exists.** V1's tests were named
  `test/traffic.test.js` by the hand-off, which is also the ENGINE's traffic test — writing it
  overwrote 124 lines of a passing suite. `ls` first; a name that describes two different things
  is a name that needs two files.

## 2. Tests first

Write the failing tests before the implementation — and **see them fail**. A check that passes and a
check that cannot fail look identical, and everything about writing one (the selector, the event,
the focus, the key names, what is read back) can be wrong in a way that produces a green tick.

When the fix is already in — a gate row added after the fact, or a guard written around existing
code — **run it against the defect**: `git show HEAD:<file> > <file>`, run the check, restore. It is
one run, and in this project it has paid repeatedly: CG18's watcher row passed against the unfixed
client (the keys were dispatched with a BUTTON focused, so the controller ignored them, and the zone
keys are digits rather than `z`), and CG16's ladder clamp and the carried-state guard both needed
the same proof. The fix for a row that cannot fail is cheap; the cost of not knowing is a slice that
believes it is covered.

Pick the layers the slice actually needs:

| Layer | When |
|---|---|
| Unit (`node --test`) | Always |
| Permission matrix | Any new command, or any change to who may do what |
| JSON scenario fixture | Any change to simulation behaviour worth pinning |
| Chaos injection | Any new command surface or request lifecycle |
| Soak | Any change to growth, decay, economy or services |
| Sweep (n ≥ 200) | Any balance-affecting change. **Never tune on five seeds** |
| Server tests | Anything touching `server/` or the protocol |
| UI acceptance | Any new control — buttons must *do* things |
| Perf | Anything touching the renderer or the pump; measured on the **saturated** fixture |

**Check the fixture before you measure it.** A gate that photographs an empty
city, or sweeps overlays over bare grass, proves nothing and looks like a pass.
Assert the fixture is worth measuring — buildings placed, population above zero,
the layers the test reads actually non-zero — as the FIRST check, so a broken
fixture fails as a broken fixture instead of as a broken feature. Three
separate N4 failures were fixture bugs wearing a feature's clothes.

**An authoring convention needs a test in the same commit.** `civic-spec.js` says its masses are
authored with the entrance on `+z`, and `railStation` was authored the other way round — so every
station showed the street its platform and its door the field, from S1 to S19. A rule enforced by
whoever is typing is a rule that breaks silently.

**A fallback needs a check that it is not silently the answer.** `pools.moored ?? pools.boat` keeps
an old renderer drawing something — and would hide `pools.morred` for ever. When you add a default,
add the list, counter or log that would go red if the default were being taken (S17 → S20c).

**A test a construction guarantees is not an assertion.** `test/facade.test.js` checked that "every
triangle is wound the way its normal points" — and `solid.js` computes each normal FROM its winding,
so the check could never fail while half the city's window glass was culled (S21). Before writing an
assertion, ask what would have to be true for it to go red.

**And ask whether the subject is in the fixture at all.** S16a divided every wide trade lot in a
played city — 45 of 61 buildings — and `budget_gate`'s two arms came back identical in all 24 rows,
because that gate paints each zone ONE TILE wide and no lot in it is wide enough to divide. An
unchanged number is the most convincing wrong answer a gate gives, since nobody re-reads a green
one. Count the subject in the GATE's own city before believing its before and after.

**Read `state.supply` before blaming reach or wiring.** It reports `components`,
`served` and `starved` per network. `components: 2` means two disconnected
networks, and a producer in one of them supplies nothing to the other.

**Ask what the gate would still report if the feature were deleted from the
client** (ruling 026). A gate that reaches past the interface into `apply()`
cannot see an interface that is not there — it reports the same green it would
report if everything were fine. `tools/mvp_acceptance.mjs` said *13 of 13* while
the toolbar had no way to place a building, so no human player could power or
water a city. Where a criterion is about a person doing something, the script
clicks the control and then the map.

## 3. Implement

Obey the non-negotiables in `CLAUDE.md`. The ones most often forgotten:

- Purity in `engine/` and `shared/`: no `Math.random`, no clocks, no I/O, no floats, no `null`.
- The restricted subset in `engine/` (ruling 004).
- Permission checks in the reducer, never only in the UI.
- **A command with no control that sends it is not in the game.** `CMD_SET_TAX`
  sat in the reducer for four slices with nothing in the client to issue it, so
  the tax rate was a constant the design document described and the player could
  not touch. Same for a building in `data/buildings.json` with no toolbar button.
- **Every string the player reads goes through `t()`** (ruling 008). Models hand
  the view i18n KEYS; `hud.js` is the only place a key becomes words. Add the key
  to `en.json` and `no.json` in the same commit — `t()` returns the key when it
  misses, so an untranslated string ships as a literal `alert.congestion`.
- **New nested state touches five places**: `copyState` deep copy, both hash functions, the save
  migration, the snapshot projection, the lobby options record.
- **New state that SHADOWS a flag or a tile layer** (X3c's ruin clock) needs more than the five:
  grep every `|=` and `&= ~` of that bit, give the clearing side exactly ONE function and call it
  from every commit path — `resolveRequest` runs its own transaction and does not pass through
  `runArea` — and pin "the shadow is exactly the flag" as a test derived both ways. Tests that set
  the flag by hand are now writing state the engine never makes, and go red first.
- Numbers go in `data/*.json`, never in engine code.
- Drag input coalesces into one run-length-encoded command.

## 4. Green twice

```sh
./test.sh
```

**Read the fail count, not the exit code.** A chained pipeline has hidden failing tests before.

**And a green suite does not mean the page boots.** Nothing in `test/` can import
`client/render/` — those modules import three.js and node cannot load it — so a syntax error there
passes 1,700 tests. `test/purity.test.js` parses every module in `client/`, `worker/`, `server/`,
`shared/` and `engine/` with `node --check` (2.8 s) since W6a, which is what catches it; a renderer
change still wants one browser gate before the commit.

**`client/precache.json` is part of green.** A change under `client/` moves the file hashes and a
change under `engine/`, `shared/` or `data/` moves the BUILD hash (which is what a room's handshake
compares): `node tools/make_precache.mjs`, then run the suite again.

## 5. Run the gate

The gate is whatever the slice's "done when" column names. Run it, and record the *numbers* it
produced — not "passed".

**And the set that matches the slice**, through the runner (M2), which prints each gate's wall
time and writes it to `reports/gates-<date>.json`:

```sh
node tools/gates.mjs quick     # after ANY change — does it boot, keep a city, come back? ~2 min (M14)
node tools/gates.mjs screens   # an INTERFACE slice as well: ui_smoke, every control hit-tested, ~4 min
node tools/gates.mjs hands     # and the PLAYED half: play_smoke on a mouse viewport and a phone, ~2.5 min
node tools/gates.mjs access    # and whether it can be reached and read: reach_smoke, a11y_smoke, ~3 min
node tools/gates.mjs render    # a renderer slice as well: the two walks and passability, ~9 s
node tools/gates.mjs lanes     # the lane graph's own numbers — its own set since S18, ~4 min
node tools/gates.mjs budget    # and the triangle budget — its own set since B3a, ~5 min
node tools/gates.mjs shots     # the world and behaviour lanes' pictures, ~4.5 min
node tools/gates.mjs transport # T1-T4's pictures — avenue, rail, harbour (T4b split them), ~3 min
node tools/gates.mjs sim       # a gameplay slice as well: the two soaks, ~6 min
node tools/gates.mjs sweep     # and the 200-game balance sweep when the slice is an ERA, ~10 min
node tools/gates.mjs region    # four seats, five arms — a multiplayer RULE needs this one (X4g), ~3 min
node tools/gates.mjs kits      # one picture per catalogue definition and per kit, ~6 min
node tools/gates.mjs film      # the sixty-second storyboard, every frame counted, ~5 min (F2)
node tools/gates.mjs room      # the room as a PAGE: twelve browser contexts, one a phone, ~5 min
node tools/gates.mjs wire      # and over time: room_soak and room_churn, one order and one hash, ~2 min
node tools/gates.mjs release   # eight scripted clients on one region, one hash (X7), ~1 min
```

Sixteen sets. **`room` split at X8** (2026-10-13), the seventh time M2's rule has fired: it hit
305 s of a 300 s budget when X8 gave `room_smoke` three more clicks, so the browsers kept the name
and the two scripted soaks became `wire`. **Restated to 6 min on 2026-11-14**, which is the eighth time that rule has fired and the first
time it was restated rather than split: 228 s before CG6 and CG25, **292 s after**, timed back to
back. The accident that measured it is the lesson — the first baseline attempt stashed the gate's
file and read 224 s, the stash was EMPTY because both blocks were already committed, so that run was
the same code as the 251 s one twenty minutes earlier. **A budget inside its own gate's spread
cannot tell growth from noise**; this one was at 95% before the round. **`quick` is two minutes again since M14** — it had grown to 560 s of a 600 s budget,
so the four heavy interface gates left it for `screens` (driven) and `access` (audited). A slice
that touches the HUD, the lobby or the input layer runs `quick` AND `screens` AND `hands` — the
played half is a set of its own since CG63b, when the pair went over its shared budget; one that moves a
control, a label or a colour runs `access` as well. `region` and `release` are the two most often
forgotten: **a rule that divides a region between seats cannot be measured at one seat** (X4g), and
the wave's release claim is eight clients rather than two (X7).

**Do not edit source while a gate is running.** A browser gate reads the module tree as it goes for
two to four minutes: `budget_gate` failed twice through the runner and passed four times standalone,
and both failures were runs started while files were being rewritten. The failure looks like a flake
and is not one.

**And do not RUN anything either — a gate run is exclusive.** Three reds in one day on 2026-10-08,
all three mine and all three green alone: `motion_shots` said "two frozen shots differ" and was
byte-identical; `sim_sweep` read 604 s beside a node suite and 628 s alone; `budget_gate` failed "a
cold build inside a frame" at **23 ms** and read **8.7** alone, which took two arms of the gate to
establish because the obvious suspect was the slice in flight. `gates.mjs` prints
`NOT ALONE: n other node process(es) are running` now, and the rule it states is the one to obey:
**a timing or determinism red from a contended run is not a finding until it has been seen alone.**
That includes `./test.sh`, a second gate set, and a `node --test` of one file while you wait.

`film` is the only gate that renders the game as a MINUTE rather than as a frame, so it is the one
that can see a shot that is right on its own and wrong after the one before it. Run it when a slice
changes the hour, the styles, the camera or what the street looks like at eye height — and **look at
`reports/storyboard/sixty-seconds/index.html`**, which is the whole point of a storyboard.

**The simulation is behind the seam (W2).** `CITY.state` in the page is a MIRROR of the worker's
state: writing into it changes a copy that the next patch overwrites, and nothing throws. A gate
that builds a city in the page calls `CITY.apply(command)` and `CITY.tick(count)`; one that needs
the engine under its own hand takes `?worker=0` and says why; one that clicks waits on
`tools/lib/settle.mjs` rather than reading `CITY.state` in the next line. `?funds=` is the starting
treasury, for the gates that used to poke it.

**`node --test test/docs.test.js` before EVERY commit** (Kjell, P70). It is seconds, and it is the
only thing that catches a question added to `dev-questions.md` and nowhere else, a renderer slice
with no row in `plan-v1.md`, or a palette value the art direction still quotes the old way.

**A picture change needs a camera that can stand there.** S14 built a shoulder facing twice and
reverted it because four shots came back byte-identical: a street camera at a steep shoulder stands
inside the embankment, and a city camera cannot bake L3 street geometry at all. The photo camera
(`photo=<x>,<z>,<eye>,<yaw>,<pitch>` in `tools/shoot.html`) stands anywhere, with its eye above the
SURFACE — over water that is the water. And the shot tool prints how many street chunks baked and
fails at zero, because baked geometry that was never baked looks exactly like a change that was
never made.

A slice that changes what the SEAM costs runs `node tools/seam_cost.mjs [size] [terrain]` (node, no
browser): the reducer, the patch, the desync hash and `createModel`, before and after, on a played
city. It is CPU rather than SwiftShader, so its numbers travel.

A slice that changes what a frame costs also runs `node tools/perf_card.mjs` (70 s) and puts the
table in the dev-log. It is not a gate — it produces numbers, not a pass — and its frame times are
SwiftShader, so quote them as such; the triangles, draw calls and ladder decisions in the same file
are true anywhere.

**A tool nothing imports is a tool the suite cannot see.** `tools/` is scripts that are run, not
required, so a syntax error in one surfaces the moment somebody runs it — usually as the last step
before a commit. `test/tools.test.js` runs `node --check` over the directory; keep it green and
keep new tools in `tools/`, not hidden behind a dot.

**Do not touch the working tree while a browser gate is running against it.**
`tools/make_precache.mjs` rewrites the service worker's version, `client/main.js` reloads the page
once on `controllerchange`, and Playwright's next `evaluate` dies with "Execution context was
destroyed, most likely because of a navigation" — in a section of the gate nowhere near what you
changed. A gate reads the repository as it runs; edit it and you are testing two trees.

**A building placed THIS TICK is a construction site.** T4b's freight-port gate photographed
scaffolding and orange lines, because B2 draws a young building as a site and `placeAt` had just
put one down. `age=<ticks>` backdates every building, which is what B2's own three-age gate does.

**Grep the config file for the block name before you add it.** T4a's harbour rules went in as
`balance.water.marinaMinBody`; `water` was already the utilities' block, a duplicate JSON key keeps
the LAST one, and the mirror in `rules.js` made the same collision — so the two agreed, the drift
test passed, and every water pump in the game silently lost its capacity. `grep -n '"<name>": {'`
costs nothing and the symptom is somewhere else entirely.

**A PHASE of the chunk baker costs a whole frame.** `street-chunks.js` runs one phase of one
chunk per frame, so a chunk takes `PHASES.length + 1` frames however cheap each phase is. T3 added
two and `budget_gate`'s 48-frame window — nine chunks × seven frames is 63 — reported 8 rebakes of
9 about a cache that was working. Merge a pass that cannot exceed a slice's budget into its
neighbour, and derive a frame-counting gate's window from `stats.streets.phases.length` rather
than writing it down.

**A ribbon's triangle count is a function of its POINTS, not its width.** Two attempts to prove
T3's rail pass was running widened the ballast from 4 m to 14 m and read an identical count. The
number that moves is the one that changes how many PIECES there are — the sleeper spacing. Before
concluding a pass does nothing, change something it counts.

**A per-thing triangle budget is meaningless until you multiply it.** S9's item allowed "+300 a
house"; eight baked chunks of thirty houses is 240 houses, so +300 was +80,000 and `budget_gate`
went 50k over. Multiply by things-per-chunk and chunks-per-frame BEFORE building to a per-thing
number, and check the other half of the ratio (the item said a house was 700–1,100 triangles; it is
272). Flat details are quads, not boxes — two triangles where twelve were — and detail that only
reads up close belongs to the nearest N chunks, salted into the chunk hash.

**A gate block that flies the camera must put it back.** `play_smoke` aims at tiles by projecting
them through the live camera, so a block that leaves the view somewhere else puts the next block's
pixels off the canvas and its drags land on nothing — three unrelated checks went red in K4 for
this, and in K3 before it. Snapshot `{targetX, targetZ, span, yawStep, pitch}` and restore at the
end, and restore the span through `zoomBy`, never by assigning `view.span`: the orthographic
frustum comes from `applyZoom`.

**A fallback path needs a lever, or the gate proves the primary one twice.** Where the code
recovers on its own — a click that asks for Pointer Lock back, a retry, a cache that refills — the
alternative branch is unreachable from the outside and a gate written against it silently measures
the happy path. Give it a boot switch the way `?life=0` freezes traffic (`?lock=0` refuses the
lock, K3/A58) and drive one row of the gate with it. "Both paths are gated" has to mean both were
run, not that both exist in the source.

**`locator.boundingBox()` hangs once the page has taken the pointer.** Playwright resolves the
locator, reports it visible, and never returns. `page.evaluate(() => el.getBoundingClientRect())`
is the same number without the actionability machinery. Suspect any Playwright call that waits on
element state after a gate enters a pointer-locked mode.

**An era's verdict is the sweep PLUS the arm that can see the rule.** The sweep says nothing broke;
it does not say what a rule is worth when the rule is conditional on something the world may not
have. Era 26's crossing rule is flat over two hundred games and worth a quarter of a city in the two
seeds of twelve where it fires. Report both, and say which number answers which question.

**The sets get slower because the FIXTURE grows, not because the gates do.** `saturatedCity` has
been a played city since H7, so every era that changes what the deputy builds changes what four
gates measure: `render` was restated at H7 (lanes_dump 60 s → 150) and `quick` at S13 (490 s
measured, ui_smoke 197 s against about 110 at P96, because the perf card's nine steps are nine
views of a city that has grown parks, police stations, people and a bridge). Restating a budget
from a measurement with the cause named is not raising it to fit a gate that grew — M2's rule is
about the gates, and the question to answer first is which of the two it is.

**`budget_gate` is in `render`, not `quick`** (K1, A64). It is a renderer measurement — three
tiers, two projections, four spans, and a second viewport at a real desktop's pixel count — and at
151 s it was most of why `quick` reached 477 s of its 480 s budget. A renderer slice runs both
sets; a slice that cannot touch the renderer does not need it.

Every set has a time budget and the runner says when one is exceeded. A gate that grows past its
share is a finding, not a fact of life. It also reports any headless browser a gate left running —
**one set at a time**, because that check counts every `chrome-headless-shell` on the machine and
two sets at once makes the runner accuse itself of a leak.

If a hash moved unexpectedly, that is the highest-value alarm in the project. Do not re-pin to make
it green; find out why. Deliberate schema changes re-pin through `/fixture-repin`.

## 6. Write the dev-log entry

Newest last, in `dev-log.md`. State:

- What was built.
- **What was measured** — the actual numbers, with the seed count and the era.
- What failed on the way and what the measurement said about it. Dead ends are the most valuable
  content in the file.
- What is next.

## 7. Sync

If the slice changed any of these, update them in the same slice, not later:

- `specs/gamedesign.md` — if behaviour the design describes changed.
- `specs/plan.md` — if architecture or a budget changed.
- `specs/engine/` — if a cityviewer slice changed what its document specifies, or measured a number it predicted.
- `plan-v1.md` — tick the slice, adjust dependents.
- `specs/rulings/` — if a new decision was taken.
- `dev-questions.md` — if a question was answered or a new one appeared.
- `.claude/skills/` — if a workflow changed.
- Memory — if something durable about the project or the user's preferences changed.
- `shared/protocol.js` — a **message name is the wire**: renaming one is a `PROTOCOL_VERSION` bump
  (X3a renamed `C2S.PING` to `LATENCY`, because the engine's own `ping` command had the same string).
- `client/ui/alerts-model.js` — a new engine EVENT either gets words there or a line in
  `test/omissions.test.js`'s silent list saying which slice will surface it. `pushAlerts` skips a
  kind it does not know, so an event the player can never see is silent rather than broken.

- **The four paths a native client mirrors** (CLAUDE.md 10): `client/mirror.js`, `client/world/`,
  `client/life/`, `worker/sim-host.js`. A slice that touches one says so in the dev-log entry and
  the commit message, because fastengine copies them and follows this project's fix. Their audit is
  `~/GIT/fastengine/specs/handoff/citygrid.md`; a fixed item of theirs gets a status row in
  `~/GIT/unityworks/specs/server_change_requests.md` — **and the row names the commit that is
  RIGHT**, which matters when a fix was corrected: #238 pinned `da22e0b`, the one version of CG2
  whose allowlist refused two of this game's controls, twenty hours before `421fa30` fixed it.

## 8. Commit

Prefix `slice-`, e.g. `slice-1.3 roads and the permission gate`. **Commit only when asked.**

**Regenerate `client/precache.json` AFTER the last edit, not before the first.** Step 3 says it is
part of green; the way it goes wrong is a round where the code is finished, the manifest is
regenerated, and then one more comment is written in `engine/` — which moves the build hash and
leaves a red suite for the next person, or a committed manifest that does not match its own tree
(`3834113` fixed exactly that, and the same round-shape has produced it three times since). The
sequence that works: last edit, `node tools/make_precache.mjs`, `./test.sh`, commit.

**Moving a string's spelling is a change to every scanner.** CG67's fix put the slot-naming rule in
one place (`slotLabel` in `client/storage/saves.js`) so the drawer's buttons and the status line
stop disagreeing — and the suite went red on `test/i18n.test.js` the moment the literal left
`hud.js`: the call is `t(label.key, label.params)` now, which no text search can match to a key.
That red is the instrument working. Declare the key as one its caller fills (and say why), rather
than reaching for the scanner's knobs.

**`node --check` a gate script you have edited, before the suite.** A 1,600-line browser gate is one
scope: `const refused` and `const afterLoad` were already taken in `room_smoke.mjs`, and the new
block's duplicate declarations made the whole file a syntax error — a gate that cannot parse is a
gate that cannot run, and the 4½-minute suite is an expensive way to be told. `test/tools.test.js`
is what catches it, which is the same lesson as [[suite-green-page-broken]] one layer out.

**Two machines, one box: read `ps`, not only the runner's warnings.** This round's
`room` runs both printed `NOT ALONE` and the cause was mine — an abandoned
`node --test` from twenty minutes earlier, hung on a test whose promise could
never settle, kept alive for ever by `--test-timeout=0`. The next set printed
`LEAKED 6 headless browser(s)` and the cause was **the fastengine ally's session
taking City Grid shots in its own worktree on the same box**, which is the second
half of that line's own text. Both warnings were right and neither named the
process; `ps -ef | grep -E "[n]ode|[c]hrome"` takes a second and turns "a timing
or determinism red is not a finding" into a sentence you can write down.

**A doc's oldest sentences are the ones nobody re-reads.** The omissions sweep on CG68 went to
`specs/plan.md` §2.7 — the paragraph nearest the slice — and found two claims that had been wrong
for the life of the project: "three rotating autosave slots plus five manual slots" where the game
has three manual and one autosave, and "on visibility loss" where the client has **no
`visibilitychange` listener at all**. Both were written before the feature existed and neither was
ever read against it again.

So: when a slice touches a subsystem, read the paragraph that DESCRIBES that subsystem, sentence by
sentence, against the code — not the paragraph about the slice. Correct what is wrong with the date
on it, and file what is merely unbuilt as a work item, because a plan that claims a behaviour is a
plan nobody will think to build it from ([[an-item-outlives-its-implementation]] from the other
side: there the docs said "to do" for shipped work, here they said "built" for work nobody had done).

**A pure, shared primitive with no test of its own is where the oldest defects live.** Two in one
day, both found by the ally's client and neither visible from any call site: `sanitiseText` trimmed
before its byte cut (a city's own save failed its own hash) and `solid.js`'s `box()` wound all six
faces inward (every box in the game drawn from the inside, forty-eight call sites). The suite had
2,200 tests and every one of them was about a caller.

Both modules carried a comment stating exactly the property that was false — *"a box, closed, with
outward normals"* — which is the tell: **test the claim the comment makes**, as a law rather than an
example (`f(f(x)) === f(x)`; every face points away from the form's own centre). Worth an inventory
rather than waiting for the next audit: list the pure modules with no test file of their own and
write the law for each ([[a-primitive-with-no-test]]).

**A gate check written for a layout is a check that pins that layout.** CG47's first room check asked
whether the narrowest explanation was 45 % of the CARD, which quietly assumed one key/explanation
pair to a row. The moment the card took two pairs a row — the fix — the check went red with the
layout better than it had ever been. The claim a reader actually makes does not mention the card at
all: *the sentence gets at least 45 % of the pair it is in.*

Same round, same gate, the height check: I invented "at most 70 % of the window" for one card when
the three dialogs one screen over already answer *uses the window before it scrolls*. Before writing
a threshold, look for the claim the neighbouring panels are already held to — a second rule for one
idea is two rules that can disagree, in the gate as much as in the code.

**A test that HANGS is a different finding from a test that fails.** CG8's first cut passed a copy
of a node request into the download handler (`{ ...req, url: path }`), which drops `headers` and
`method` — they are on the prototype — so the handler threw inside an unawaited async function and
never wrote a response. The socket stayed open and the whole file timed out with no assertion
output. The same slice hung twice more: node's `fetch` keeps its socket alive, so `server.close()`
waits for it, and a test that opens a real server must `closeAllConnections()` first.

So when a node test hangs, look in this order: a response that was never written, a socket that was
never closed, a promise nobody settles ([[a-request-is-not-an-object-you-copy]]). And isolate it
with a plain script before reaching for the runner — the probe that found this took thirty seconds
and printed the stack the runner was swallowing.

**A geometry fix moves an INTERVAL, and an interval has two ends.** The fascia fix moved a sign's
top out of the shelf above it — and its bottom, 0.52 m lower, landed 16 cm inside the awning that
hangs over the shop window. The same defect, one surface down, inside the fix for the first one; the
sweep caught it the same hour by grepping the renderer for the other literals measured from the same
ground line (`groundTop - …`) and reading the three numbers together.

So after moving any edge, list what is adjacent in that axis and compare the numbers — and when the
answer is "it fits between these two things", say exactly that in code: take both bounds from the
modules that draw them, so the shape cannot grow into either again.

**Say which half of a fix the suite can see.** CG28's defect was one line in `hud.js` — a baseline
advanced after drawing instead of before — and the pure law moved into `hud-model.js` where a node
test can hold it. But the WIRING is a variable inside `createHud`: putting the old line back leaves
the suite green, which was tried rather than assumed. So the slice carries both halves and says so:
three laws in `test/hud.test.js`, two rows in `ui_smoke` watching the arrow survive a tool change.

When a fix lands partly in a module node cannot import, write down what the suite is blind to in the
dev-log entry — the next person to touch it needs to know which green means what
([[suite-green-page-broken]], [[a-baseline-that-advances-too-soon]]).

## A preview is a promise, so check the whole table

Anything that answers "would this work?" before the player commits — a ghost's colour, a quote, a
greyed button, an `aria-disabled`, an inspector hint — is a PROMISE about a decision made elsewhere.
Two rules, both learned the same week:

1. **Run the decision's own test.** `priceOnly` returned whether the staging worked and left the
   purse to the caller, so an unaffordable stroke quoted `ok` and the ghost was green across a city
   the player could not pay for (CG21). The fix is `commit`'s two lines, in the quote.
2. **Then read the table, not just the code.** Two tools carried `priceKind: null` — a building and
   dezone — so their preview could never be anything but green, which no wrong answer anywhere would
   have revealed. A `null` where every other row names something is a feature with no dry run.

And when the preview turns red, say why: `hoverBuilding` writes the refusal into the readout beside
the colour, because a red ghost with no words is a refusal the player has to guess at.
