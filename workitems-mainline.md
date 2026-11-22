# mainline — work items

*Written 2026-09-06, brought current 2026-09-07: the cityviewer lane finished at `ed96699` and
its last review left two short slices, **R4** and **T1** (`workitems-cityviewer.md` §2f) — do
those first, then this lane. The branch, the gates and the release: what has to happen before
`dev_night` is the game rather than a branch of it. Do this lane **first** after R4, because everything else — the measurements, the
film, the worker — should land on `main`. Same rules as the cityviewer hand-off §0: slice
workflow, tests first, green twice, a dev-log entry with numbers, commit as `slice-<id>` only
when asked.*

**Status 2026-11-19 — 22 items, 20 built, 2 open.** M7 merged `main` and Kjell pushed it; M9 and
M14 re-cut the gate sets (seventeen of them now — `screens` split into the driven half and the
played half at CG63b); M10 was closed by A137; M11, M12, M13 are built, **M12b** put the ops
directory in the box's shape on 2026-10-15, and **M16** gave the gates one way to put the first-run
card away on 2026-11-18.

| Open | What it is | Waiting on |
| --- | --- | --- |
| **M15** | the deploy script is read, not driven — `citygrid/tests/run-tests.sh` with the sibling's four fakes, and its mutations. What covers it today is a lint mirror, three driven refusals and source-text assertions for everything past the first connection | **v1.1**, after the tag |
| **M7b** | the v1.0 release — `RELEASE.md` re-measured at the tag, `git tag v1.0`, `main` fast-forwarded and **pushed**, the README leading with how to host a room | **V5**, Kjell's evening on the deployed box (`workitems-v1.md`) |

**What M12b left for Kjell**, because `game-ops` is his to commit — and half of it has landed:
`ebaa43c` removed the 2026-09-27 draft and took in everything prepared under `citygrid/`. The patch
beside it was committed as a **file** and not applied, so `game-ops/test.sh` is red on
`sed: can't read …/games/CityGrid/site.conf` until it is: the box suite used that draft directory as
its DRAFT and `CSP_FROM` fixture. `ops/HANDOVER-M12b.md` is the one command, with the README's
mapping line, which still names the directory the commit removed.

*How to read this file: a built item keeps two headings — the outcome first, the item as written
below it. Every number belongs to the era named beside it.*

## M1 — Merge `dev_night` into `main` (S, needs Kjell) — **done 2026-09-08; pushed**

`main` fast-forwarded from `491f9bf` to `9339ba4`: 55 commits, no squash, no rebase, no merge
commit. `slice-E0` is `04bc793` and `slice-V8`, `slice-R4` and `slice-T1` are all in the history.
`./test.sh` green twice on the merged tree and `gates.mjs quick` **380 s of 480**, no leaked
browsers. **Kjell pushed it on 2026-09-08 (P57).** The item is closed.

**Goal.** `main` is `dev_night`. Nothing is rewritten, nothing is squashed: the per-slice
history is the project's memory and the dev-log cites SHAs.

**Do.**
- `git checkout main && git merge --ff-only dev_night`. It must fast-forward: `main` has had no
  commit of its own since `491f9bf`. If it does not, stop and say so — something landed on
  `main` that nobody knows about.
- Push both. Delete nothing; `dev_night` stays as the working branch or is recreated from
  `main`, Kjell's choice.
- `test/docs.test.js` "the local documents stay out of git" and the precache test run on the
  merged tree.

**Gate.** `./test.sh` twice on `main`; `node tools/gates.mjs quick` (M2) green; `git log
--oneline main | head -3` in the dev-log.

**Review will check:** no squash, no rebase, `main`'s SHA for `slice-E0` is `04bc793`, and
`slice-V8` (`2544c08`), `slice-R4` and `slice-T1` are all in `main`'s history.

## M2 — A gate runner with a time budget (S) — **done 2026-09-08 as `slice-M2`**

**Measured.** `quick` **375 s** over 12 gates (budget_gate 102, ui_smoke 66, a11y_smoke 45),
`render` **3 s** over 3. The item guessed `quick ≤ 5 min` and `render ≤ 15`; the budgets in the
file are the measurement plus room. `test/gates.test.js` fails if a gate file is in no set, if a
set names a gate that does not exist, if `all` is not the union, if a set has no budget, or if
the README stops naming the runner. The `quick` set leaked no browsers, which narrows the V8
review's three stray chromium trees to a FAILURE path.

**Goal.** One command runs the gates a slice needs, and the full set has a known cost.

*Sets as they stand (B3a, 2026-09-24): `quick` 11 browser smokes (394 s of 480), `render`
walkthrough + passability + lanes_dump (55 s of 120), **`budget` on its own** (231 s of 360), `sim`
the three soaks (541 s of 900). `budget_gate` left `quick` in K1 (A64) and left `render` in B3a,
both times because the set reached its budget — which is the rule below working, not failing.*

**Do.**
- `tools/gates.mjs [quick|render|sim|all]`: `quick` is the ten browser smokes (`a11y`, `client`,
  `lobby`, `offline`, `play`, `reach`, `save`, `serve`, `ui`, `update`) plus `budget_gate`; `render`
  adds `walkthrough`, `passability`, `lanes_dump`, `style-sheet`;
  `sim` is the soaks (`disaster_soak`, `traffic_gate`, `sim_sweep`); `all` is everything. Each
  gate's wall time is printed and written to `reports/gates-<date>.json`.
- A budget per set in the file header, from the first measured run: `quick` ≤ 5 min, `render` ≤
  15 min. A gate that grows past its share is a finding, not a fact of life — `walkthrough`
  walks 161 km today and `passability` samples 32,000 points; both can sample. The reviewer's
  serial run of the suite plus seven gates on 2026-09-07 took about six minutes on SwiftShader,
  `play_smoke` the longest; that is the first era for the budget.
- Every gate closes its browser in a `finally`: three headless-chromium trees from 2026-09-06
  were still alive during the V8 review, which means some gate's failure path leaks one. The
  runner reports leftover `chrome-headless-shell` processes after a set.
- `README.md`'s gate list is replaced by the runner's sets, and names every gate that exists
  (it does not name `walkthrough`, `passability`, `lanes_dump` or the budget gate's flags
  today).
- The slice-workflow skill's step 5 says which set a slice runs: renderer slices `render`,
  gameplay slices `sim`, everything `quick`.

**Tests.** `tools/gates.mjs --list` prints every gate file under `tools/` that ends in
`_smoke.mjs`, `_gate.mjs` or is named in the sets, and a test fails if a gate file exists that
no set names.

**Done when** `node tools/gates.mjs quick` is green on `main` and its time is in the dev-log.

## M3 — The release checklist (S) — **done 2026-09-08 as `slice-M3`**

`RELEASE.md` at `36aeefb`: era 1, the tier table, the three gate sets and their measured times,
a frame at High, and what is known to be missing. `test/docs.test.js` gains five checks — the
SHA is a real commit, the drift from `HEAD` is a printed NOTE rather than a failure (as the item
asked), the tier budgets come from `data/cityviewer.json`, and the open-question count has to
equal `dev-questions.md`'s. `plan-v1.md`'s Progress rewritten; `specs/plan.md` §6 and §9 pointed
at it.

**Goal.** A page that says what the game is at this commit, for a player and for the next
developer.

**Do.**
- `RELEASE.md` at the root: the commit, the era, the tier table, the gates that were green
  and their times, what is known to be missing (from `dev-questions.md` open list and the
  omissions pass in `workitems-cityviewer.md` §2e), and how to run it (`./run.sh`).
- `plan-v1.md` "Progress" paragraph rewritten for the merged state: Waves 0–4 and cityviewer
  complete, Wave 5 still gated on playtest acceptance (ruling 003), and the lanes that follow
  (`workitems-measurement.md`, `workitems-film.md`, `workitems-worker.md`).
- `specs/plan.md` §6 and §9 (milestones) get a two-line pointer each rather than a rewrite.

**Done when** `test/docs.test.js` requires `RELEASE.md` and its commit matches `git rev-parse
HEAD` at the time of the release commit (a test that reads the file's SHA and warns, not fails,
when it is stale).

## M4 — The Norwegian pass (S, Kjell reviews) — **done 2026-09-08; Kjell passed the table**

`node tools/i18n_review.mjs` writes `reports/i18n-review.md` — 414 strings with the English, the
Norwegian and the slice that added them (280 from the initial commit, 67 from 0.1, 21 from N21,
the rest across ten more). Kjell edits the Norsk column; `--apply` writes it back and refuses the
whole file rather than applying the rows it could parse. `test/i18n.test.js` holds the other
half: no Norwegian value may equal its English except on an allow-list with a reason each (10
entries, all genuine), and two more checks keep that list from rotting. It also found something
nothing was watching — `data/names.json`'s shop names, which are outside the catalogue entirely.

**Closed 2026-09-08 (P57).** Kjell read the 414 strings and passed them with no corrections, so
A21's "drafted, not reviewed" note is closed and the catalogue is a reviewed translation. The tool
stays, because the next string a slice adds is a draft again — regenerate and re-read the diff.

**Goal.** Every string a Norwegian player reads has been read by a Norwegian.

**Do.**
- A single Markdown table, generated by `tools/i18n_review.mjs`, with every key, the English,
  the Norwegian, and the slice that added it — including the shop names R2 added to
  `data/names.json` (A40) and the street-mode strings E4 added. Kjell marks changes in the
  table; the tool writes them back.
- `test/i18n.test.js` already holds key parity; it gains a check that no `no` value is
  byte-identical to its `en` value except on an allow-list (proper nouns).

**Done when** Kjell has returned the table once and A21's "drafted, not reviewed" note in
`dev-questions.md` is closed.

## M5 — Review fixes after the measurement lane (S) — **done 2026-09-09 as `slice-M5`**

Small, and each names its test. Commit as `slice-M5`.

1. **`traffic.busyAt` answers for the corridor, not the node.** `client/life/traffic.js` walks
   both block links of the corridor and ignores `node`, so a car within the gap of the FAR end —
   already past this crossing — holds the pedestrians at it. Filter on `link.to === node`. Test in
   `test/cars.test.js`: a car near the far end of a corridor leaves the near crossing open, and one
   near the near end closes it. `test/pedestrians.test.js`: the same through `setTraffic`.
2. **Untrack the reviewer's scratch and the tmp captures.** `git rm --cached reports/review3-*.log
   reports/tmp/`, and `.gitignore` gains `reports/review*.log` and `reports/tmp/`. `test/docs.test.js`
   "the local documents stay out of git" gains both patterns.
3. **`RELEASE.md` brought to D5's era**: the frame-at-High sentence names its view (`budget_gate`'s
   street-zoom night row, 289,446) beside D5's `city 40t` night (130,936, the same as day); the
   model rebuild line carries D6's three maps (53.3 / 68.3 / 184.7 ms); the commit line says how
   far `main` is behind and stops saying "one slice". The docs test's drift note is the reminder.
4. **`main` is two docs commits behind `dev_night`.** Kjell's push, or a note in `RELEASE.md` that
   `main` is the release and `dev_night` carries the docs since — say which.

**Done when** the busy-crossing test discriminates (plant the `void node` back and watch it fail),
`git ls-files reports/` lists no log and no `tmp/`, and the docs test is green.

**Done, all four.** `busyAt` filters on `link.to === node`; the discriminating test is the one that
parks every car midway and then brings one to a single stop line — put `void node` back and only
the far-end assertion fails. The scratch is untracked and `.gitignore` and `test/docs.test.js`
guard it **by pattern**, because the next round writes `review4-`. `RELEASE.md` now names which
view each frame number belongs to (`budget_gate`'s street-zoom night 289,446 beside D5's `city 40t`
night 130,936, equal to its own day frame) and carries D6's three rebuild times. `main` is three
commits behind and all three are documents, which the page says rather than the push fixing.
`lanes_dump` unchanged at 400 cars, 76% moving — `busyAt` has one reader and it is the crowd.

## M6 — The tidy-up the omissions sweep asked for (S) — **done 2026-09-24 as `slice-M6`**

*Three decisions, all "remove it and say so" rather than "leave it as a promise": there is **no
save-slot delete** — a slot is freed by saving over it, and the save bar is four buttons a playtest
already called crowded (N24); **`clearRuin` is gone** — clearing a ruin is the bulldoze command's
job, which is what B1a's deputy issues; **`setLocale` is gone** — `loadLocale` sets the active
catalogue itself. Each place carries the reason where the next reader will look.*

**Goal.** Three things the export sweep turned up, one of which is a capability with no control.

**Do.**
- **A save slot cannot be deleted.** `deleteSave(slot)` in `client/storage/db.js` has no caller and
  nothing in the interface offers it: three manual slots, and the only way past a full one is to
  overwrite it. By ruling 026's standard that is a capability with no control. Either give the save
  panel a delete (with a confirm, and a `save_smoke` row that drives it) or delete the function and
  say in `saves.js` that overwriting is the only way — a decision, either way, not an omission.
- **`clearRuin` in `engine/fire.js` has no caller.** Clearing a ruin is what the player's bulldoze
  does inline (`build-commands.js`), so the rule exists twice and only one copy is reachable. B1a's
  deputy uses the command, not this. Delete it, or make bulldoze call it so there is one copy.
- **`setLocale` in `client/i18n.js` is redundant** with `loadLocale`, which sets the active
  catalogue itself. Nothing calls it.

**Tests first.** Whatever the save decision is, `test/reachability.test.js` or `save_smoke` has to
be able to see it — a control that exists and a function that does not, or neither.
**Gate.** `node --test test/omissions.test.js test/reachability.test.js`, and the export sweep in
the review-round skill comes back without these three.

## M7 — The release, again (S, needs Kjell for the push) — **DONE 2026-10-08** (the push is Kjell's)

*Second time: `main` was at `6b89a6f` from 2026-10-05 and `dev_night` 60 commits ahead — the whole
multiplayer lane a player can see, two balance eras, the sun, and M9's budgets. `RELEASE.md`
re-measured at `3d86c6e`; `gates.mjs all` **43 gates, 2,931 s of 3,600, all green**; suite 1,980,
green twice; `main` fast-forwarded, no squash and no merge commit. **The push is Kjell's** — this
machine does not have his credentials and should not.*

*The item's two test bullets were done in the first pass (the drift failure at fifty commits,
`REQUIRED_DOCS` naming all eleven lanes). This pass closed the two directions those tests did not
cover: every `workitems-*.md` on disk must be IN the list, and the set count the documents spell
must equal the runner's.*

## M7 — The release, again (S, needs Kjell for the push) — the item as written

**Goal.** `main` is the game and `RELEASE.md` is true. Neither is, by 122 commits and twenty-five
balance eras: the page names `782e759` from 2026-09-08 and says every commit since is a document.

**Do.**
- `RELEASE.md` rewritten at the head of `dev_night`: the era (26) and its report, the tier table
  with High at 400,000, the gate sets as they are now (eleven sets — `quick`, `budget`, `shots`,
  `transport`, `kits`, `film`, `render`, `sim`) with their measured times, what works (transport,
  gates and the Outside, ranks, leisure and education, the worker), and what is missing (a phone
  card; Wave 5; W6's stall — **58.9 ms warm**, not the 115 ms the page will want to copy: that was
  `createModel` timed cold beside an unwarmed nav graph, and `deriveLanes` is now the 27 ms the dirty
  set is for).
- `git checkout main && git merge --ff-only dev_night`, the suite twice and `gates.mjs all` on the
  merged tree, the three newest commits in the dev-log. **The push is Kjell's.**
- `test/docs.test.js`'s drift note becomes a failure past fifty commits: a release page a hundred
  commits stale is not a note.
- `REQUIRED_DOCS` in the same test names seven lane files and misses three that exist —
  `workitems-transport.md`, `workitems-rules.md`, `workitems-multiplayer.md` — and
  `specs/transport-and-landmarks.md`. A plan nothing points at quietly stops being true; add them.

**Done when** `main` is `dev_night`, the page names its own commit, and Kjell has pushed.

## ~~M11~~ — "1 tiles" (S, i18n) — found in X3b, **built 2026-10-10**

**Goal.** A sentence with a number in it reads correctly at every number.

**Analysis.** The catalogue has **no plural machinery**: `t(key, values)` does a
`{token}` substitution and nothing else, so `"hud.residents": "{count} residents"` says *"1
residents"* and has since slice 4.1. X3b put the same shape into a sentence a player reads **at a
decision point** — *"Ask them to clear 1 tiles?"* — which is where it stops being a blemish and
starts being sloppiness the player is asked to act on. Two keys fixed those two sentences
(`ask.what.one`, `inbox.waiting.demolition.one`, and the sent form), chosen in the model so the rule
is tested; that is deliberately **not** a plural system, because a second rule for the rest of the
game to disagree with is worse than two strings.

**Known instances**, from a grep for `{count}` and `{tiles}` in `data/i18n/en.json`: `hud.residents`
and whatever else carries a bare count — the sweep is part of the item, because the two found in
X3b were found by reading a screenshot rather than by looking.

**The decision is which way to go**, and it is small either way: (a) a `plural(key, n)` helper that
picks `key` or `key.one`, so a string with a count has at most two forms and Norwegian's rules
(which match English's for 1 vs many) are satisfied; or (b) phrase every counted sentence so the
number sits apart from the noun — *"Residents: 1"* — which needs no machinery and changes the tone
of several screens. (a) is the smaller change and the one X3b has already half-built.

**Tests first.** `test/i18n.test.js`: every key whose English contains `{count}` or `{tiles}` has a
`.one` form in both catalogues, or is listed with a reason. That is the shape this project uses for
every other catalogue rule, and it is what stops the next counted string shipping without one.

**Built** as (a): `plural(key, n)` in `client/i18n.js`, with the catalogue as a defaulted parameter
so the test can ask it of the files on disk. Four counted strings had no singular and have one now;
`hud.slot.summary` is listed with its reason. The sweep is the test. And both catalogue censuses
had to learn the new shape in the same commit — `plural()` puts the key one call deeper, so the
filler scan and the reachability scan each lost sight of six live sentences
(`a-key-assembled-at-runtime-is-invisible`, a third time).

## M10 — The three skins, and whether the classic one is the right classic (S) — P108, 2026-10-07 — **closed 2026-10-08 (A137): `retro` stays as built**

**Goal.** Kjell looks at the three and says which is wrong.

**What already exists, checked rather than assumed.** P29 ordered three skins and N24 built them:
`clean` ("Modern clean"), `retro` and `dark`, in `client/ui/skins.js`, offered in the settings panel
under **Interface style**, applied as `data-skin` on `<html>`, and defined entirely as CSS custom
properties in `client/style.css` — chrome only, because P29's own answer was that the world keeps
`plain` and ruling 022 stands. `a11y_smoke` proves each one **repaints**: it samples computed
colours off the bottom bar and a tool button and refuses two skins that come out identical. So
P108's A, B and C map onto `retro`, `clean` and `dark` as built.

**What P108 changes.** The reference for the classic one. P29 said *"Retro like simcity 1"* and the
stylesheet's comment says so too — *"SimCity 1 had no rounded corners and no soft shadows; it had
bevels"*. P108 says **SimCity 2000, greyish**, which is a different machine's look: heavier grey
panels, chunkier bevels, and a chrome that frames the map rather than floating over it. The current
`retro` is `--bg: #b8bcc4` with 2 px outset borders and square corners — the right family, and
nobody has ever checked it against the thing it is now named after.

**What was missing, and is the finding.** **Nobody has looked at any of them.**
`specs/art-direction.md` shows `clean` and does not mention the other two; there was no screenshot
of `retro` or `dark` anywhere in `reports/`; and a computed-colour check is exactly the "measuring
the part instead of the whole" the a11y gate's own comment warns about — three skins can all repaint
and two of them still be ugly. A green suite says nothing about what the game looks like
(ruling 030), and the only instrument is a picture somebody opens.

**Built 2026-10-07:** `tools/skin_shots.mjs`, in the `shots` set. One played city, one camera, one
hour, three files — the only thing that differs between the frames is the attribute on `<html>`,
because three shots of three cities would compare the cities. It checks its own instrument first
(three different paints, `clean` sets no attribute at all) and prints what is behind the chrome, and
its last line says the quiet part: *now open them.* `reports/skin-{clean,retro,dark}.png`.

**Two things its own first runs found, both written into the file:** it shot a bare field, because
nothing builds itself in singleplayer and six hundred ticks of an empty map is chrome over grass;
and the streets it then laid were followed by six `invalid`s, because it had invented a
`zoneResidential` command — the real one is `paintZone` with a `zone` number. The zoned land still
does not GROW, which needs power and water, so that number is printed rather than gated: what this
gate photographs is the chrome.

**Still to do.** (1) Kjell opens the three and says whether `retro` is the SimCity 2000 grey he
means — **Q159**. (2) The camera is wherever the page left it, so the town the tool builds is in the
minimap and not in frame; aim it (the `aim.mjs` pattern) if the pictures are to show chrome over a
CITY. (3) `specs/art-direction.md` gains a skins section whatever the answer is: three looks that
exist and are not in the art document are three looks nothing re-derives.

## M9 — The `quick` set starves its own gates (S, measurement) — found 2026-10-07 — **BUILT 2026-10-08 as `slice-M9`**

*As built: every set re-measured on a quiet machine at era 30, one at a time, with the per-gate
numbers written into `tools/gates.mjs` beside the totals. **Most budgets come DOWN** — `kits` 960 →
480, `film` 480 → 180, `room` 600 → 300, `lanes` 360 → 240 — which is the instrument getting tighter
rather than looser. `quick` goes 540 → 600 because 522 s of 540 is 3% of room and that is why it
kept tripping on noise; `transport` 300 → 330 because two of its gates grew read-backs.*

| set | gates | measured | was | now |
|---|---|---|---|---|
| `quick` | 12 | 522 s | 540 | **600** |
| `render` | 3 | 6 s | 120 | **60** |
| `lanes` | 1 | 39 s | 360 | **240** |
| `budget` | 1 | 277 s | 360 | **330** |
| `shots` | 9 | 303 s | 420 | **390** |
| `transport` | 4 | 268 s | 300 | **330** |
| `kits` | 6 | 395 s | 960 | **480** |
| `sim` | 2 | 354 s | 900 | **450** |
| `sweep` | 1 | 628 s | — | **780** |
| `film` | 1 | 116 s | 480 | **180** |
| `room` | 3 | 187 s | 600 | **300** |
| `all` | 43 | — | 3420 | **3600** |

**`sim` is split, which is M2's rule for the fifth time.** 982 s of a 900 s budget with `sim_sweep`
628 s of it — one gate at two thirds of the set, and raising the budget to fit is what the rule
forbids. `sim` is the two soaks now and `sweep` is the balance sweep, so a gameplay slice runs six
minutes and takes the ten-minute sweep when it wants a report. It is also the honest line: the sweep
is the only gate that WRITES a report.

**And the gate that grew was attributed rather than excused.** `sim_sweep` was 439 s when M2 first
measured it. Timed on this machine with the quests off and on — the lever D8b added in era 30 —
**587 s and 586 s**: the quest catalogue in the tools costs the sweep **nothing**. What it is, is
thirty balance eras of a bigger city played 200 times for 25 years. A sweep tracks the simulation.

**The item's other three bullets.** The three slow gates: `ui_smoke` is 179 s, not the 301 that
started this item, and `play_smoke` 96 and `lobby_smoke` 39 — the two flakes were fixed on 2026-10-07
by waiting for the effect instead of reading on the next line. A timing assumption is now hard to
write: `tools/lib/settle.mjs` waits for the simulation, `ui_smoke`'s `drawn()` waits for the
renderer (S22), and `room_smoke`'s `until(page, why, read)` prints the last value it saw. And the
split the item asked us to "consider" is the one above.

**What was NOT the finding, three times over.** Every red this item was chasing on a loaded machine
was contention: `motion_shots`' "two frozen shots differ", `budget_gate`'s 23 ms cold build, and the
604 s sweep reading. All three are green and stable alone. `gates.mjs` prints `NOT ALONE` before it
starts, which is the instrument that finally states this item's own lesson in code.

## M9 — The `quick` set starves its own gates (S, measurement) — the item as written

**Goal.** A gate set that fails tells you about the code.

**Measured, 2026-10-07:** `node tools/gates.mjs quick` took **986 s against its 540 s budget** and
reported five failures. Run one at a time afterwards, `update_smoke` and `play_smoke` were **green**
— they had failed on timing assumptions (`globalThis.CITY` not yet defined; "W flies the photo
camera, moved 0.000 tiles in 0.4 s"; two arms a single tick apart at 202 vs 201) while thirteen
gates and two browsers fought over twenty cores. `worker_smoke` is green alone too. The slowest
three are `ui_smoke` 301 s, `play_smoke` 175 s, `lobby_smoke` 113 s; the budget was restated from
the set's CONTENTS at P96 and has never been re-measured since the set grew.

**This is the project's own instrument-shares-a-budget lesson, one level up.** A set that takes
twice its budget starves the gates inside it, and a flake reported as a failure costs the next
reader the hour it takes to prove it was the machine — which is the hour this finding cost.

**Do.**
- Re-measure the budget from a run, per gate, and write the per-gate numbers beside the total so
  the next overrun names which gate grew.
- Give the three slow ones a hard look: `ui_smoke` at 301 s is half the budget on its own and it
  drives every overlay at every tier, which is a `render`-set shape rather than a `quick` one.
- Make a timing assumption impossible to write: the gates that flaked both read a global without
  waiting for it. `tools/lib/settle.mjs` exists; `room_smoke`'s `until(page, why, read)` prints the
  last value it saw when it gives up, which is the shape worth sharing.
- Consider splitting: the browser smokes that must stay cheap, and a `pages` set for the long ones.

**Two of its named failures are FIXED (2026-10-07)** — both were instruments rather than defects,
and both are now gates that cannot race: `lobby_smoke` waits for the label to change instead of
reading on the next line, and `ui_smoke` waits for the fade to arrive instead of sampling it two
frames in (the fade's SHAPE is proved in node, where the clock is an argument). What is left of this
item is the budget itself. The history:

**Two failures that are NOT load, measured against a `before` worktree at `1f13ee7`:**
`ui_smoke`'s "the hour changes over a second, not in a frame (night is 1)" fails identically on the
parent commit, so it is pre-existing. The check reads `renderer.night` two animation frames after
choosing night and asks for a value strictly between 0 and 1, while `dt` is `frameMs / 1000` and
uncapped — under SwiftShader two frames can be most of a second and the fade is simply over. The
fade is right; the instrument samples it at a moment it does not control. Either cap the sampled
`dt`, drive the fade a known number of milliseconds, or assert the fade's SHAPE over several frames
rather than its value at one. `lobby_smoke`'s "the panel restates itself in the new language
(Done → Done)" failed identically there as well, on both viewports — and then **passed** on a
later run of the same code, so it is flaky rather than broken: the catalogues are right
(`settings.close` is "Done" / "Ferdig") and the gate clicks the locale row and reads
`.settings-close` on the next line with nothing in between. Both want the same fix as each other —
wait for the effect, or assert it over a span you control — and `worker_smoke`'s one-tick arms
(202 vs 201) are a third of the same kind.

**One of the four is already paid for (X5 item 2, 2026-10-08).** `room_smoke` left `quick` for
`room`: five browsers against a real `ws` server and a room pumped for city years is **81 s**, and
M2's rule is split rather than raise. That takes the set's measured 578 s to about **497 s of 540**
— which is the first time in three re-measurements that `quick` has been inside its budget without
the budget moving. `test/gates.test.js`'s `NOT_IN_QUICK` keeps the exception honest: a smoke excused
from `quick` must say what it costs and must be in some other set.

**`sim` IS over budget, measured quiet: 982 s of 900** (2026-10-08, era 30). `sim_sweep` 628 s,
`traffic_gate` 204 s, `disaster_soak` 150 s. Two candidate causes and this is the item that has to
separate them: era 29's cities are bigger (B14 bought 7% more people) and era 30 added a monthly
pass — the quests — to every one of the 200 × 25-year games. The arms for era 30 were measured with
`QUESTS=0` and without, so the comparison is a re-run of two files that already exist.

**The earlier reading of the same number, and why it could not be used.** In the same `all`
run `sim_sweep` read **604 s** against the 439 s M2 measured, which would put `sim` at about 905 s
of an 845 s budget. **That reading is contended**: a 1,956-test node suite was running beside it,
and a browser gate later in the same run went red for the same reason and was identical when run
alone. It is recorded here as a thing to MEASURE, not as a measurement — this item's own rule is
one set at a time on a quiet machine. What is worth expecting is the direction: B14 (era 29) changed
what the deputy paves, so the sweep's 200 games are bigger cities for 25 years, and a set's budget
is a measurement of a city that every balance era rebuilds. The re-measurement M9 asks for is
therefore a table per set, taken quiet, not a number for `quick`.

**Done when** `quick` and `sim` each fit their stated budget on this machine twice running, the
budgets are a measurement with a date and a per-gate table rather than a prediction, and neither of
those two checks depends on when a frame happened to land.

## M8 — The renderer's numbers are a mirror with no loader (S) — **BUILT 2026-10-05** as `slice-M8`

*As built: `loadRuleset` takes three files, and `["cityviewer.json", setConfig, "cityviewer"]` sits
beside the other two. `test/content.test.js` has the pair the other two already had — a doctored
`road.width` of 99 reaches `getConfig()`, and a file that will not load leaves the mirror standing
and says which file it was. The item's last worry — a shot tool calling `setConfig(DEFAULTS)` by
hand would run different numbers from the page — is closed by `test/world.test.js`'s drift
assertion, which is a strict `deepEqual` between `DEFAULTS` and the file, so the mirror IS the
file's numbers or the suite is red.*

**The review round of 2026-10-06 reported this item as open and was wrong**: the grep behind the
claim looked for `setConfig(` and the call site passes the function by reference
(`["cityviewer.json", setConfig, …]`), while the import line was filtered out by the same command's
`grep -v world/config.js`. The item itself had never been ticked, which is what made the wrong
answer survive a reading. Checking the tick against the code is the point of the ritual's step 2.

## M8 — the item as written, 2026-10-05

**Goal.** Editing `data/cityviewer.json` changes the game.

**Analysis.** It does not. `client/content.js` loads `balance.json` and `buildings.json` — P90's
slice, which found exactly this for the engine's rules — and **nothing loads `cityviewer.json**.
The renderer runs on `client/world/config.js`'s `DEFAULTS`, and `test/world.test.js` keeps the two
identical, which is what makes the situation survivable and what hides it: S15's first two attempts
edited the file, changed nothing on screen, and would have turned the suite red for drift rather
than for being ignored. CLAUDE.md's own rule — "numbers live in `data/*.json`, never in engine
code" — is false for every renderer number today.

**Do.** `loadRuleset` gains a third file and calls `setConfig(loaded)`, exactly as it calls
`setRules` and `setCatalogue`; the mirror stays as the FALLBACK and the drift test stays as the
thing that keeps it honest. The worker needs nothing (it does not render), but `client/content.js`'s
`contentForWorker` and the shot tools' `setConfig(DEFAULTS)` should be checked: a tool that sets the
mirror by hand would then be running different numbers from the page, which is the drift this fixes
pointed the other way.

**Tests first.** `test/content.test.js`: a loaded cityviewer config reaches `getConfig()`; a failed
fetch leaves the mirror in place and says so. **Gate.** `client_smoke` and one `budget_gate` row,
because a config that arrives after the first frame would move what the first frame measured.

## ~~M12~~ — A server you can run on a box (M) — v1.0's V1 — **built 2026-10-09**

**Goal.** `node server/index.js` becomes something a systemd unit on a shared host runs, behind
nginx, with rooms on a disk that survives a redeploy.

**Do.** Adapted from `../Fireline/DEPLOYING.md`, `../Fireline/tools/ssh-deploy.sh` and
`../CarrierDominion/DEPLOYING.md`, following `deploy-new-sibling-game-in-box-dos-and-donts.md`:
- `HOST` (loopback by default under `NODE_ENV=production`), `PORT`, `ROOMS_DIR` outside the repo,
  `KEEP_FOR_DAYS` mapping to the option that `store.js` reads.
- `ops/citygrid.service` template: `MemoryMax=512M`, `--max-old-space-size=384`,
  `Restart=on-failure`, `WorkingDirectory`, the environment above.
- `ops/nginx.conf` template: a server block shipped HTTP-only (certbot adds TLS), its own
  `map $http_upgrade` under a unique name, `proxy_read_timeout` long enough for an idle socket.
- `tools/ssh-deploy.sh`: rsync of an **allowlist** (`client/`, `engine/`, `shared/`, `worker/`,
  `data/`, `vendor/`, `server/`, `package.json`, `package-lock.json`), `npm ci --omit=dev` on the
  box, a health check, and a rollback on a failed `nginx -t`; identity in a gitignored
  `tools/deploy.env`.
- `/health`: room count, seats, the pump's p50/p99 jitter, uptime — what the unit and a person read.
- `DEPLOYING.md` at the root, in the siblings' shape; `README.md`'s running section leads with
  hosting a room.

**Tests.** `test/server-config.test.js`: the defaults, and that a production bind is loopback.
**Gate.** `room_soak` against the deployed server once (V4 reads it), and the first-time box
setup done once by hand with its steps written into `DEPLOYING.md` as they were actually run.

**Built 2026-10-09.** `server/config.js` (pure, reads an env object) owns `HOST`, `PORT`,
`ROOMS_DIR`, `KEEP_FOR_DAYS`, `TRUST_PROXY` and `ALLOWED_ORIGINS`; the Origin check is on the
upgrade and the forwarded address is read only under `TRUST_PROXY=1`. `/healthz` and `/health` are
one handler reporting `rssMb`, the worst room's jitter and `resyncs` — not desyncs, because the
monthly hash is compared on the client and the server cannot count them. **`tools/serve.mjs` is
deleted**: `run.sh`, `serve_smoke`, `reach_smoke` and `a11y_smoke` all spawn `server/index.js`, and
unifying them found a live CSP bug in one run (the policy is per page now). A143's code index is in
(`rooms.claimCodes` from the store's file names at boot). `ops/citygrid.service`, `ops/nginx.conf`
(**renamed `ops/citygrid.nginx.conf` in M12b**, and the two `tools/` files below are deleted — this
paragraph is what M12 built, not what the tree holds today),
`tools/ssh-deploy.sh`, `tools/deploy.env.example` and `DEPLOYING.md`, with `test/deploy.test.js`
parsing all of them — three files one port, the heap cap under the unit cap, the nginx block
HTTP-only with its own upgrade map, no `grep -w ':port'`, and an rsync allowlist **derived from
`client/precache.json`**. What is left is running the steps on the box.

**Still owed by the box, not the code:** the first-time setup run once by hand, and `room_soak`
against the deployed server (V4).

**Re-cut 2026-10-14, when Kjell moved `ops/` into the private ops repo** (`ops` is a symlink to
`game-ops/citygrid/` and is gitignored, as it is for every sibling game on the box). The deploy
script went with it: **`ops/ssh-deploy.sh`**, re-based on the newest sibling's
(`game-ops/CarrierDominion/ssh-deploy.sh`), and `tools/ssh-deploy.sh` and `tools/deploy.env.example`
are deleted — the identity is in the private repo now rather than in a gitignored env file, which is
what every other game does.

**And it found the one thing M12's own test could not see: the port was a neighbour's.** This item
wrote `PORT=8133` into the unit, the nginx block and the script, and `test/deploy.test.js` asserted
all three carried **one** number — they did. 8133 is **Sunset Runner's live port on the same box**:
the first `systemctl start` would have fought a running neighbour for the socket. City Grid is
**8136**, claimed in `game-ops/RetroMultiCiv/multi-game-hosting.md` (next free 8137), and the script
now reads the port out of the unit it deploys and refuses to run when they disagree. The lesson is
its own memory: *agreement is not authority* — a cross-file consistency test measures copying.

The script also gained what the host checks were missing: prerequisites before anything is touched
(six tools, the key, the unit present, the three ports agreeing, **DNS resolving to the same address
as a live neighbour**), node 22+ and npm on the box, the rooms directory present and writable by the
service user, the seat count read before a restart that would drop players, the **build hash
`/healthz` reports compared with the one the deploy just made**, a public check matched on that build
rather than on `ok`, every neighbour curled, and **one exit code** — every non-fatal problem goes
through a collecting `fail()` and the tail exits 1. `test/deploy.test.js` runs the script in a
throwaway repo and drives three of its refusals; the whole file skips where `ops/` is absent.

## ~~M13 — The import census cannot tell `path.join` from `Array#join`~~ (XS, test) — found and **built 2026-10-11**

**What it misses.** `test/unused-imports.test.js` asks whether the file mentions an imported NAME
anywhere, so `rows.join(", ")` keeps `import { join } from "node:path"` alive. Found when
`worker_smoke` kept a dead `join` through a green census on the word alone (Q167's round) — the
same shape as `a-grep-that-counts-a-comment`, one layer in.

**The rule, and it is one line.** Reject a match preceded by a property access:
`(?<![.\w$])\bname\b`. The one correction that matters is the **spread operator** — `...name` has
a dot before it and is a use, not a property — so `...` is normalised away before the test. Run on
the tree on 2026-10-11:

- without the `...` correction: 15 findings, **9 of them false** (`...hostOptions(choices)`,
  `...OVERLAY_CHOICES`, `...buildHouseParts(spec)` and six more spreads);
- with it: **6 findings, 0 false** — a dead `import { join } from "node:path"` in `budget_gate`,
  `lobby_smoke`, `offline_smoke`, `play_smoke`, `save_smoke` and `skin_shots`, every one of them a
  tool Q167 converted, where deleting the dead `const root` left `join` with nothing but
  `Array#join` behind it.

**Do.** The stricter regex in both halves of that file (the import census and the dead-const
census beside it), the six imports deleted, and the measurement above in the test's header so the
next person knows what the lookbehind is for. **Tests first** is the test, so the gate is the
finding list going from 0 to 6 and back to 0.

**Size.** XS, ready to run. It is the kind of thing that should land beside whatever else touches
`tools/`.

## ~~M14 — `quick` is 40 s from its budget, and the line is the question each gate asks~~ (S, measurement) — found and **built 2026-10-11**: `quick` 114/180, `screens` 276/360, `access` 122/210

**Measured on a quiet machine, 2026-10-11**: `quick` is **560 s of 600**. M9 raised it 540 → 600
in October and the set has grown since — K6a and the omissions round added four phone rows to
`play_smoke` and a sheet check beside them — and M2's rule is **split rather than raise**, for the
sixth time.

| gate | s | what it answers |
|---|---|---|
| `ui_smoke` | 193 | the HUD, driven |
| `play_smoke` | 104 | the pointer, the camera, the street |
| `a11y_smoke` | 82 | 200% text, contrast, the room's panels |
| `reach_smoke` | 82 | every control can be clicked |
| `lobby_smoke` | 39 | the new-game screen and the help sheet |
| `mvp_acceptance` | 21 | §24's thirteen criteria |
| `client_smoke` | 16 | the page boots |
| `offline_smoke` | 12 | the worker serves it with the network off |
| `save_smoke` | 9 | a save survives a closed tab |
| `worker_smoke` | 8 | the reducer in its thread |
| `update_smoke` | 7 | a new build reaches a cached phone |
| `serve_smoke` | 3 | the deployed server serves the real page |

**The line.** Three sets, each one a question:

- **`quick`** — *does it boot, keep a city, and come back?* `client_smoke`, `serve_smoke`,
  `offline_smoke`, `update_smoke`, `worker_smoke`, `save_smoke`, `lobby_smoke`, `mvp_acceptance`.
  **115 s measured, budget 150.** This is the set every slice runs, and at two minutes it is
  genuinely quick again — which is what `quick` was for.
- **`screens`** — *does the interface work when it is driven?* `ui_smoke`, `play_smoke`.
  **297 s, budget 345.**
- **`access`** — *can everything be reached and read?* `reach_smoke`, `a11y_smoke`. **164 s,
  budget 195.**

Three rather than two on purpose: a two-way split leaves the interface set at 461 s of a 540
budget, which is the same trip one slice later. The second line was already there to be drawn —
driving the page and auditing it are different questions, and `reach_smoke` and `a11y_smoke`
already share a shape (both census the whole interface rather than playing it).

**What else moves.** `test/gates.test.js`'s `NOT_IN_QUICK` says every browser smoke is in `quick`
unless excused — that rule becomes "in `quick`, `screens` or `access`", and its two tests with it.
`SETS.all` gains the two names. The three skills that tell a slice which set to run
(`slice-workflow`, `review-round`, `sim-gate`) name `quick`; each needs the sentence that an
interface slice also runs `screens`, and a control or contrast slice `access`. `README.md` and
`plan-v1.md`'s gate table list the sets.

**Measure after, not before.** Every budget above is this machine, alone, at this commit. The
split's own gate is `gates.mjs quick`, `screens` and `access` run one at a time with the numbers
written into `tools/gates.mjs` beside the totals, exactly as M9 did it.

## M12b — The box's own shape (S) — before V5 (P122, 2026-10-14) — **built 2026-10-15**

**Built.** `ops/citygrid.nginx.conf` (one `listen 80;`, `X-Forwarded-Proto`, our own map name,
`proxy_pass` to 8136) and `ops/site.conf` (`VERIFY_PATH=/`, `VERIFY_EXPECT='<title>City Grid</title>'`,
no `DRAFT`, no `CSP_FROM` — the server computes the page's policy itself); `ops/nginx.conf` deleted;
`ops/README.md` written, folding what was still true from the draft's; `DEPLOYING.md` steps 5–7 are
the three helper commands plus `box/check.sh --outside` and the neighbour sweep, with the
`ln … ; nginx -t || rm …` prose kept as the reason the helper exists; `tools/.probe8.mjs` deleted;
`test/docs.test.js`'s open-question count skips without `dev-questions.md`, which is what made a
clean worktree's suite red.

**Measured.** `game-ops/test.sh`: every citygrid check green — the lint, both rendered forms, the
TLS form on the lineage path, one loopback port 8136, 8136 against the ledger row, its own upgrade
map. `box/nginx-site.sh citygrid --dry` prints **`lint: ok`** and then stops at the ssh key, which
is on the deploy machine and not this one; the rendering is what the suite proves, both forms, from
the real checked-in source. The suite's only red is **`no other game in the repo claims
citygrid.kjell.today (2 do)`**, twice — `CityGrid/` and `citygrid/` — which is the finding, not a
regression: it goes green the moment the draft directory does, and that is Kjell's `git rm`.

**What the removal costs, found by doing it in a copy.** `box/tests/run-tests.sh` borrows
`CityGrid/` as its DRAFT fixture *and* as the only game with `CSP_FROM`, so `git rm -r CityGrid/`
alone breaks `reset()` outright and silently retires the `@CSP_SCRIPT_HASHES@` render path.
`ops/box-tests-draft-fixture.patch` gives the suite a `DraftGame` of its own instead — a fixture
that is a live game's directory stops being a fixture the day that game ships. **314 + 138 green,
0 failed** with the draft gone and the patch applied. It is not applied here: `box/` is shared
infrastructure, and game-ops's own rules want the half-hour mutation run before a test change is
called done.

**Found by reading `game-ops/` beside `DEPLOYING.md`.** The box has two helpers every game uses
(`game-ops/box/README.md`, `CLAUDE.md`'s "Where things are"): `nginx-site.sh <GameDir>` installs a
vhost with a rollback and renders the TLS half itself once the certificate covers the name, and
`expand-cert.sh <host>` extends the shared lineage from the list the BOX holds. They exist because
the three hand-run steps — write the vhost, transcribe the `-d` list, hand-write the 443 block —
"each broke a deploy at least once". `DEPLOYING.md` steps 5–7 are those three hand-run steps, and
step 6 uses `certbot certonly`, which issues the certificate and writes **no** 443 block: run as
written, **the site stays HTTP-only for ever**. (The item said "and `ALLOWED_ORIGINS=https://…`
refuses every socket" — measured in the sweep afterwards and false: the vhost forwards `Host $host`,
so the Host the server sees is the public name and `originAllowed`'s same-host rule admits an
`http://` origin on our own name. A room between steps 5 and 6 works. The item was right to exist
and wrong about why, which is worth as much as the half it got right.) The
helpers also will not take what `ops/` holds today: `nginx.conf` has two `listen` lines
(`80` and `[::]:80`) where the lint wants exactly `listen 80;`, it is not named
`<game>.nginx.conf`, and there is no `site.conf`. Beside it, `game-ops/CityGrid/` is still the
2026-09-27 **DRAFT** for the static game (its `site.conf` carries `DRAFT=`), and
`game-ops/README.md` names the directory `CityGrid (repo: citygrid)` while the symlink points at
`citygrid/`.

**Do.** In `ops/` (the symlink; Kjell commits `game-ops`, per its `CLAUDE.md`):
- `citygrid.nginx.conf` — the current block with one `listen 80;`, the `[::]:80` line gone (the
  helper's rendered form is the box's convention), `X-Forwarded-Proto` added as the siblings have
  it, the upgrade map under our name kept; `nginx.conf` goes.
- `site.conf` — `SITE=citygrid`, `HOST=citygrid.kjell.today`, `VHOST=citygrid.nginx.conf`,
  `VERIFY_PATH=/` and `VERIFY_EXPECT='<title>City Grid</title>'` (the default vhost answers any
  name with a neighbour's `ok`, so the health body is not a marker; the title is only ours). No
  `DRAFT=` line.
- The draft directory: fold anything still worth keeping from `CityGrid/README.md` into
  `citygrid/`, and hand Kjell the `git mv`/`git rm` to run — the README's mapping line says the
  one name that is left.
- `DEPLOYING.md`: "Where the deploy files live" lists the four files; steps 5–7 become
  `cd ~/GIT/game-ops && box/nginx-site.sh citygrid`, `box/expand-cert.sh citygrid.kjell.today`,
  `box/nginx-site.sh citygrid` again, then `box/check.sh --outside`; the neighbour sweep stays as
  the last line of step 7 because the helper's own exit 4 is that sweep. The dos-and-donts prose
  about `ln … ; nginx -t || rm …` stays as the reason the helper exists.
- `tools/.probe8.mjs` — a scratch probe committed with S22d, deleted.

**Tests first.** `test/deploy.test.js`, where `ops/` is present: `site.conf` sources to those five
values and names a file that exists; the vhost has exactly one `listen` and it is `listen 80;`,
no `443`, no `ssl_certificate`, no `http2` — the helper's lint, mirrored offline so it fails here
and not on the box; `proxy_pass` port equals the unit's. `game-ops/test.sh` green (it is offline).
**Done when** `box/nginx-site.sh citygrid --dry` renders the HTTP form without a complaint, and
`DEPLOYING.md`'s first-time steps are eight commands a person can run in order with nothing
transcribed by hand.

## M16 — Forty-two copies of one precondition (S, instruments) — found by CG9's gate, 2026-11-18 — **BUILT 2026-11-18 as `slice-M16`**

CG47's first-run controls card is a dialog over the HUD that swallows the next click, and a gate's
context is always a fresh profile — so every gate that opens the game meets it. The dismissal had
been copied into **fourteen gate files, forty-two times**, by hand. `room_smoke` had six of them and
was **red for three days and five slices anyway**, because the card is up before a gate's first
click and none of its six covered the contexts that mattered; `room` is not in the set a slice runs,
so nobody saw it.

*As built.* `tools/lib/firstrun.mjs`: `cardOff(context)` writes the setting before any page in that
context loads (one call, every page it will ever open) and `dismissCard(page)` clicks it away on a
page already open. Two guards in `test/tools.test.js` hold both directions — no gate inlines the
click, and no gate that clicks forgets the card — with an allowlist of five whose subject IS the
card. The second guard found a **third** idiom in `tools/street_proof.mjs`, by the button's label,
which is right for a script that photographs other worktrees and is allowlisted saying so.
`sim-gate` now says to run `room` after a HUD slice, not only after a multiplayer one.

**And the speed-up it bought exposed a seat race.** With 42 page round-trips gone, `room_smoke`
reached its eight-browser block before five earlier blocks' seats were free: *"Every seat in that
room is taken"*. `closeClient` leaves the room before closing the context — a command, so the seat
is freed at once, which is what a player does and not what a crashing tab does — and the gate's
server holds a seat for 15 s rather than two minutes, which still outlives the only thing the hold
is asked for here (CG25's reload). `room` is **148 s of 360 with 137 checks**, against 328 s on the
same content the day before.

## M18c — The lobby's census (XS, coverage) — 2026-11-19 — **BUILT 2026-11-19**

The third mode, and the only screen every player sees: **71 controls**, two gaps. **`#watch`** —
"Just watch", beside Join — had never been pressed by anything; `room_smoke` made its watcher from
`?watch=1` in the URL, so the button a player actually uses had no test. And **six volume buttons**
(Off/Quiet/Normal/Loud for effects and for ambience) had never been pressed: the mixer's model is
tested and the Sound toggle is driven, but the levels a player sets reached nothing a gate could
read, so `mixer.levels` is a read-only projection of what `update` was last given and `ui_smoke`
drives all eight. The first cut of that row asserted three choices where `LEVELS` has four — Off is a
real choice — so the count comes from the model now.

## M18b — The census in a room (XS, coverage) — M18's own next step, 2026-11-19 — **BUILT 2026-11-19**

`--room` hosts a room by pressing Host on a page and joins it with another: **113 controls** against
the singleplayer page's 99, and two gaps behind the fourteen a room adds. **Two of the three
standing answers** (`manual`, `decline`) had never been pressed — in a feature whose whole point is
answering while nobody is there — and **`#ask-cancel`** had never been pressed at all, where the
claim worth asserting is not only "nothing was filed" but that the next refusal opens the panel
again. Both are rows in `room_smoke` now (142 checks, green).

The census also learned a third shape of "covered": an attribute selector with no value
(`select[data-service]`), which covers a family by construction — it had been reporting the five
funding dials M18 covered an hour earlier.

## M18 — The controls nobody ever pressed (S, instruments + coverage) — asked for by P123's round, 2026-11-19 — **BUILT 2026-11-19 as `slice-M18`**

The round asked for omissions "including user scenarios not covered by a test", so the sweep got an
instrument: `tools/control_census.mjs` opens the real page, opens every panel, lists every button,
input and select in the DOM, and crosses that against the source of every gate. `reach_smoke` asks
whether a control can be REACHED; this asks whether anything PRESSES it.

**99 controls, four real gaps**, each covered in the gate that owns the screen:

- **the five funding dials**, never turned by any gate — the half of the budget a player spends
  every game (`ui_smoke`: 5 of 5 reach the city, and the drawer reads back what the city holds);
- **six camera buttons that were the untested mirrors of six tested ones**, plus the hand latch
  never pressed at all — and the mirrors assert the DIRECTION, because a pair with one side driven
  can ship with the other side's sign inverted, which is the shape of CG42 in that very cluster;
- **save/load slot 3**, with slot 1 and the autosave covered — and the two slots are read back five
  ticks apart, because the question one slot cannot ask is whether they are separate;
- **the Avenue tool, never dragged by a hand** — the deputy builds them and the reducer tests
  `kind: "avenue"`, so a tool posting the wrong kind would be charged as a road, built as a road,
  and pass every test in the project.

The census is kept as a TOOL and not a gate: it under-reports a family a gate enumerates from the
DOM, over-reports controls driven by class, and a templated selector proves a gate can press some
member of a family rather than this one. All three rules are in its header, and it is named in the
`review-round` skill, which is where the question comes from.

**Measured.** `ui_smoke` alone 240 checks green, `play_smoke` alone green in four configurations,
`save_smoke` alone green. The `screens` and `hands` SET runs are void — a 60 s page-boot timeout at
load average 28.4, with a sibling's `retromulticiv` at 453% CPU and fastengine's own native citygrid
client at 337% on the same box.

## M17 — Two more preconditions copied into every gate (S, instruments) — found by M16's sweep, 2026-11-18 — **BUILT 2026-11-19 as `slice-M17`**

*As built.* `tools/lib/browser.mjs` — **renamed from `firstrun.mjs`**, because a module that launches
Chromium and waits for cities is not "the first-run card" any more, and 27 importers is the cheapest
that rename will ever be. It holds `launchArgs`/`launchBrowser(chromium)`, `waitForCity(page,
timeout?)`, `started(page, timeout?)` (the wait AND the card, which is what 28 of the 34 sites
wanted) and M16's `cardOff`/`dismissCard`. **Two gates had already invented `started` privately** —
`a11y_smoke` and `lobby_smoke`, each with the reason written out — and their copies are gone with the
reason folded into the shared one. Four guards in `test/tools.test.js` hold the four shapes.

**The suite caught two things the rewrite introduced and I did not.** Ten gates were left importing
`dismissCard` and never using it, because every call site became `started(page)` — *no module imports
a name it never uses* went red on my own slice. And `offline_smoke` had a local `const started = await
offline.evaluate(…)` that shadows the import for the whole module, so the call eight lines ABOVE it
hit the temporal dead zone: **`node --check` passed on every file and running the gate is what said
so**. A scan for the same collision across all 27 importers found no others. M16's own guard also had
to learn the new helper: a gate that calls `started(page)` has put the card away without ever naming
`dismissCard`.

**Measured.** Suite 2,271 twice; `quick` 154 s of 240, `access` 152 of 360, `hands` 104 of 210,
`screens` 244 of 300, `room` 153 of 360, `budget` 289 of 330, `lanes`/`render` green. `shots` passed
all nine checks at a **void** 662 s of 390 — another session was building llama.cpp, load average
26.4 — so nothing is restated from it and it wants one run alone.



M16 took 42 copies of one precondition out of fourteen gates. Asking the same question of the rest
of the gate harness found two more, measured rather than guessed:

- **"Wait for the city": 35 copies across 14 files** of
  `page.waitForFunction(() => globalThis.CITY !== undefined)`, with timeouts between 30 s and
  60 s and three different error messages. `lobby_smoke` already wraps it locally as `started(page)`,
  which is the shape — in `tools/lib/` with the dismissal beside it, since every caller wants both.
- **Twenty `chromium.launch` sites in four different shapes.** Fourteen pin
  `--use-gl=swiftshader --enable-unsafe-swiftshader`; **five pass only `--no-sandbox`**
  (`compare_sheet`, `palette_compare`, `street_shots`, `sun_shots`, `style-sheet`); one more adds
  `--disable-dev-shm-usage`; `screenshot.mjs` has its own list. Every frame time and every picture
  this project argues from is SwiftShader's, and five of the tools that take pictures do not say so.

**Measured before filing, because the five are the part that would matter**: both launches get the
same rasteriser on this box — `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)),
SwiftShader driver)` with the flags and without them — so this is an inconsistency rather than a
defect today, and the value is one place for the flags when Chromium's defaults move. That is why it
is an S and not a P2.

## M15 — The deploy script is read, not driven (M, ops) — found 2026-10-15, **v1.1**

**What the sweep after M12b found.** `game-ops/PENDING.md` asked for
"`ssh-deploy.sh` rebuilt on Carrier Dominion's, **with a test suite**". It is
rebuilt; there is no suite. `CarrierDominion/tests/run-tests.sh` drives its own
script entirely offline — fakes for `ssh`, `sudo`, `systemctl` and `curl`, 17
sections, **138 checks** — and `box/tests/mutations.sh carrier` breaks each of its
promises in a copy and expects red: the allowlist failing open, the autosave
shipping, `--dry` carrying on, the unit installed unasked, a public miss passing.

**What covers ours today** is `test/deploy.test.js` in this repo: the helper's
lint mirrored, `site.conf` sourced in a subshell, the allowlist derived from
`client/precache.json`, the health body held against the playbook, and **three
refusals driven** in a throwaway repo (a missing unit, a unit on another port,
the cwd guard). Everything the script does once it has a connection — the
precache refresh and its staleness warning, the seat prompt before a restart that
drops players, the unit-drift hash, the rooms-dir check, the build-hash compare,
the loopback-bind check, the public verdict's four paths, the collecting `fail()`
and the exit code — is **asserted from the source text, not executed**. A
source-text assertion pins the line that is there; it cannot say the branch runs.

**Do.** `citygrid/tests/run-tests.sh` in the ops repo, modelled on the sibling's
(the fakes are the same four, and the box suite's own fakes show the shape), plus
its mutations in `box/tests/mutations.sh`. The first mutations worth writing are
the ones whose failure is silent: `fail()` that does not collect, the exit that
ignores the collection, the build compare that always matches, the allowlist's
final `--exclude '*'` removed.

**Why v1.1 and not before V5.** The evening needs the script to work once, with
Kjell watching it, and the three refusals it can reach without a box are driven.
A suite is what makes the fourth change to it safe, and that is after the tag.

## M7b — The v1.0 release (S) — v1.0's V6

`RELEASE.md` re-measured at the release commit, `git tag v1.0`, `main` fast-forwarded, **pushed by
Kjell**, and the README leading with the room. After V5's evening, not before.

**Two things the tag needs that nothing else will do** (found in the omissions sweep of
2026-10-14):

- **`package.json` says `"version": "0.0.0"`.** It has since the first commit, and a tag called
  v1.0 beside a manifest that says 0.0.0 is two answers to one question. Bump it in the release
  commit, with `RELEASE.md`; nothing reads it at runtime, which is exactly why it was never noticed.
- ~~**No `LICENSE` file**~~ — **added 2026-10-14.** `package.json` declared `"license": "MIT"` from
  the first commit and `README.md` said the text would arrive "with the first code". It did not, for
  the life of the project, and v1.0 is public. `test/docs.test.js` now refuses a declared licence
  with no text and no named holder.
- **The box's registers** are the other half of the release and they are not in this repo: the port
  row (done, 8136), City Grid's row in the games index (`kjelloe/gamesindex`, whose `games.json`
  also carries the down-alert topic), and — **the day the name answers** — City Grid added to the
  other games' `NEIGHBOURS` arrays, so a sibling's deploy notices when ours is down. A name that is
  listed before it is live trains everybody to ignore the one line that matters, which is why that
  one waits for V5.

## Order

**Where this lane stands, 2026-10-14.** Everything is built except **M7b**, which waits on V5 —
the status block at the top of this file is the current truth, and what follows is the record.
M11 (the plural machinery) was built 2026-10-10, M12 (the box) 2026-10-09, M13 (the import census)
and M14 (the three gate sets out of `quick`) 2026-10-11.

**Where it stood on 2026-10-08.** M1–M6, M8 and M9 are built, and **M7 is done bar Kjell's
push** — `main` is fast-forwarded to `dev_night` with all 43 gates green on it. What is open: ~~**M9**~~ (built 2026-10-08: every set re-measured quiet, most budgets DOWN, `sim` split from
`sweep`, and the sweep's growth attributed to the city rather than to the code), **M10** (the three
interface skins exist and nobody has looked at them — **Q159**, answered as **A137**: `retro` stays
as built, so M10 is **closed**), and **M11** ("1 tiles": the catalogue has no plural machinery at
all).

**M7 is done bar the push (2026-10-08).** `main` was 60 commits behind; it is fast-forwarded to
`dev_night` with `RELEASE.md` re-measured and all 43 gates green on the merged tree. What is left is
Kjell typing `git push`. The release gate for the multiplayer lane — eight clients, one real
evening — is a different claim from the suite being green, and it is still open.

R4 → T1 (both cityviewer §2f) → M2 → M1 → M3 → M4. The fix slice and the signal slice before anything merges; the runner first so the merge is gated by one command; the checklist after
the merge because it names the SHA; the Norwegian pass whenever Kjell has an hour.

**This lane is finished.** R4, T1, M2, M3, M4 done on 2026-09-08, M1 merged **and pushed** (P57),
A21 closed, and **M5 done on 2026-09-09** — the four fixes the review after D5 asked for. Nothing
is outstanding here. What follows is `workitems-measurement.md` D7.

What came next was `workitems-measurement.md`, and its first item found what this lane could not:
the frame-time governor, running on a real device for the first time, was giving up its entire
ladder on an RTX 4090 at a locked 60 fps (D2/D5).
