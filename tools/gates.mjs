// The gate runner (slice M2).
//
//   node tools/gates.mjs [quick|render|sim|all] [--list]
//
// One command runs the gates a slice needs, and the full set has a known cost.
// Before this, "run the gates" was a thing somebody had to remember, and the
// README's list had not named `walkthrough`, `passability`, `lanes_dump` or the
// budget gate's flags for the whole of the cityviewer lane.
//
// **A budget per set, not just a list.** A gate that grows past its share is a
// finding rather than a fact of life: `walkthrough` walks 161 km and
// `passability` samples 32,659 points, and both of those numbers were chosen
// once and never revisited. The budgets below are from the first measured run
// on SwiftShader (era `476c69c`, 2026-09-08) — every number in this project is
// SwiftShader until somebody runs it on a phone, which is the measurement
// lane's first item.
//
// **Every gate closes its browser.** Three headless-chromium trees from
// 2026-09-06 were still alive during the V8 review, so some gate's failure path
// leaks one. The runner counts what is left behind after a set and says so;
// finding which gate it is needs the count to exist first.

import { spawn } from "node:child_process";
import { roomTarget } from "./lib/room-url.mjs";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const run = promisify(execFile);

/** How each gate is run. `args` is argv after `node`. */
export const GATES = {
  a11y_smoke: { args: ["tools/a11y_smoke.mjs"], what: "keyboard, contrast, reduced motion, the overlays at night" },
  client_smoke: { args: ["tools/client_smoke.mjs"], what: "the renderer, all three styles" },
  lobby_smoke: { args: ["tools/lobby_smoke.mjs"], what: "the start screen, three cities in one page" },
  offline_smoke: { args: ["tools/offline_smoke.mjs"], what: "the game runs with the network off" },
  play_smoke: { args: ["tools/play_smoke.mjs"], what: "input on a mouse viewport and a phone one" },
  reach_smoke: { args: ["tools/reach_smoke.mjs"], what: "every control clickable, nothing eating the map" },
  save_smoke: { args: ["tools/save_smoke.mjs"], what: "a city survives a closed tab, hash for hash" },
  serve_smoke: { args: ["tools/serve_smoke.mjs"], what: "the REAL server, so a CSP that blocks the importmap goes red" },
  room_smoke: { args: ["tools/room_smoke.mjs"], what: "eight browsers in one room, one of them a phone, on one hash — and the invitation copied, shared and opened" },
  skin_shots: { args: ["tools/skin_shots.mjs"], what: "the three interface skins, one city, for somebody to open" },
  ui_smoke: { args: ["tools/ui_smoke.mjs"], what: "every button hit-tested, every overlay rendered, every funding dial turned and both sides of every camera pair pressed" },
  update_smoke: { args: ["tools/update_smoke.mjs"], what: "a new build reaches a returning player" },
  worker_smoke: { args: ["tools/worker_smoke.mjs"], what: "the same city played on the worker and on this thread, hash for hash (W2)" },
  mvp_acceptance: { args: ["tools/mvp_acceptance.mjs"], what: "all thirteen §24 criteria, desktop and phone" },
  budget_gate: { args: ["tools/budget_gate.mjs"], what: "3 tiers × 2 projections × 4 spans, plus every added row" },

  // The picture tools that check themselves (P75). Each counts what it
  // photographed — smoke over the fire, walls on the burnt plot, streaks, an
  // engine out — and exits non-zero when the count is wrong, which is what
  // makes them gates rather than screenshots.
  water_shots: { args: ["tools/water_shots.mjs"], what: "the river's trough and its bank, measured before they are called a river" },
  disaster_shot: { args: ["tools/disaster_shot.mjs"], what: "a building alight and the ground it leaves, at both zooms" },
  service_shots: { args: ["tools/service_shots.mjs"], what: "an engine answering a fire, a patrol on its beat, vans off the industry" },
  window_shots: { args: ["tools/window_shots.mjs"], what: "what is behind a window, day and night, from the pavement" },
  rain_shots: { args: ["tools/rain_shots.mjs"], what: "the overcast hour, from the street and from the air" },
  avenue_shots: { args: ["tools/avenue_shots.mjs"], what: "the deputy's own avenue: its width, its median and its two lanes each way" },
  rail_shots: { args: ["tools/rail_shots.mjs"], what: "the track, a level crossing and a train that is actually posed on the line" },
  harbour_shots: { args: ["tools/harbour_shots.mjs"], what: "boats at a marina, a ferry with a wake, and a port with its ship" },
  bridge_shots: { args: ["tools/bridge_shots.mjs"], what: "a crossing from the bank, from the deck and side on, with the deck, the water and the bed measured beside each" },
  embankment_shots: { args: ["tools/embankment_shots.mjs"], what: "a street's faced shoulder from the water, before and after, with the baked chunk count that is the point (S18, A128)" },
  airport_shots: { args: ["tools/airport_shots.mjs"], what: "a runway with its markings, an apron lit at night, and an aircraft on the ground" },
  civic_shots: { args: ["tools/civic_shots.mjs"], what: "one street-level picture per catalogue definition, counting that the reducer accepted each one" },
  foliage_shots: { args: ["tools/foliage_shots.mjs"], what: "trees, gardens and a park, counted before they are called a picture" },
  motion_shots: { args: ["tools/motion_shots.mjs"], what: "the things that move at rest and in motion — rotor, flag, crane, smoke" },
  role_shots: { args: ["tools/role_shots.mjs"], what: "a building per role, told apart" },
  street_shots: { args: ["tools/street_shots.mjs"], what: "a street at eye height, with what S3 put on it counted" },
  trade_shots: { args: ["tools/trade_shots.mjs"], what: "the widest shop lot and the widest works lot, ladder on and off from one harness (S16a)" },
  film: { args: ["tools/film.mjs"], what: "the sixty-second shot list, a frame a second, each one counted for triangles and for life" },

  walkthrough: { args: ["tools/walkthrough.mjs"], what: "the walker walks every corridor, and the steepest street" },
  // The same walk on the terrain S11 and J3 are about. It could not be RUN at
  // all until S11 taught the fixture that a network refuses rock, and J3 took it
  // from 25 cliffs and 218 of 612 ungradeable corridors to 0 and 20 of 177.
  //
  // Out of every set between era 23 and A119, and the reason was a lesson rather
  // than a defect: its criteria were absolute (no cliff, nothing walked into) and
  // the hilly city changes with every balance era. It was green at era 22 and red
  // at era 23 with no change to the rule, because the economy moved what the
  // deputy builds and `maxRoadSlope` had been chosen at the rung that made THIS
  // gate pass on THAT city.
  //
  // **Back in at A119**, and not by loosening a number: the counts are
  // ATTRIBUTED. A cliff on a corridor no grading can flatten is terrain and is
  // counted under its own name, exactly as a steep refusal already was; a lot
  // the walker stands on top of is a building buried in a hillside (Q144), not a
  // wall it walked through. What is left over is a defect wherever it happens,
  // which is a criterion a moving city cannot drift through.
  walkthrough_hilly: { args: ["tools/walkthrough.mjs", "128", "hilly"], what: "the same walk on a hilly 128, where the terrain is attributed rather than counted (A119)" },
  passability: { args: ["tools/passability.mjs"], what: "a lane wide enough for a walker, everywhere" },
  lanes_dump: { args: ["tools/lanes_dump.mjs"], what: "the lane graph, its height error and its step time" },

  disaster_soak: { args: ["tools/disaster_soak.mjs", "200", "25"], what: "every disaster fires, no unrepairable cities" },
  traffic_gate: { args: ["tools/traffic_gate.mjs", "200", "25"], what: "routing fits the month tick" },
  sim_sweep: { args: ["tools/sim_sweep.mjs", "200", "25"], what: "200 games × 4 configs → reports/balance-eraN.md" },
  // **A sample, not the era report** (X4g). The full run is 200 games × 5 arms
  // × 2 configs of a FOUR-SEAT city — 2,000 games and an hour — which is not a
  // gate, it is an era. The tool writes no report under 200 games and fails on
  // an arm that changed nothing at all, which is the tripwire worth having
  // between eras: three of these options were declared and unread for five
  // waves, and a rule wired to something no city reaches is that state again
  // with extra steps.
  region_sweep: { args: ["tools/region_sweep.mjs", "10", "25"], what: "four seats, five arms: every arm still reaches a city (X4g)" },

  // The room (X1). Two real `ws` clients on a real HTTP server, each running
  // the same `worker/sim-host.js` the game runs, for five city years — and the
  // hash compared every sim-month rather than at the end, because a divergence
  // at month two found at year five does not say which command caused it.
  sun_shots: { args: ["tools/sun_shots.mjs"], what: "the sun crosses the sky: three hours from one camera, the light's azimuth read out of the page, and a frozen hour still frozen (S22)" },
  room_soak: { args: ["tools/room_soak.mjs", "5"], what: "two clients, one room, five city years: one order, one hash, and the pump's jitter beside it" },
  room_churn: { args: ["tools/room_soak.mjs", "5", "--churn"], what: "a seat left to the deputy and taken back, and a HOST who leaves handed on (X4b, CG6)" },
  // **The release gate at eight** (X7, v1.0's V4). Eight scripted clients on
  // one region for five city years, each running the real `worker/sim-host.js`
  // — one hash, requests both ways round the ring, and plan §3.8's second
  // measured row (the pump's p99 and the bytes a client costs).
  room_eight: { args: ["tools/room_soak.mjs", "5", "--eight"], what: "eight clients, one region, one hash — the wave's release gate (X7)" },
};

/** What a slice runs. `quick` after any change, `render` for a renderer slice,
 * `sim` for a gameplay one — the slice-workflow skill's step 5 names these. */
export const SETS = {
  // **`room_smoke` is NOT here** (X5 item 2). It was, by M2's own rule that a
  // smoke driving the real page is the cheapest thing that can see a blank one
  // — and it is not cheap: eight browsers (one of them a phone, X7), a real `ws` server and a
  // room pumped
  // for city years is 81 s, which took `quick` to 578 s of a 540 s budget. M2's
  // rule is split rather than raise, and this is the split. It is in `room`,
  // beside the two soaks that need the same server.
  // **Split three ways at M14** (2026-10-11), the sixth time M2's split-rather-
  // than-raise rule has fired. `quick` measured **560 s of its 600** — K6a and
  // the omissions round after it added four phone rows to `play_smoke` and a
  // help-sheet check beside them — and M9 had already raised this one from 540
  // to 600, which is the move the rule forbids twice.
  //
  // The line is the QUESTION each gate asks, and there are three of them:
  //
  //   quick   — does it boot, keep a city, and come back?   114 s
  //   screens — does the interface work when it is driven?  276 s
  //             (split at CG63b: `hands` is the played half)
  //   access  — can everything be reached and read?         122 s
  //
  // Three rather than two on purpose: putting all four heavy gates in one set
  // leaves 461 s of a 540 budget, which is the same trip one slice later. The
  // second line was already there — driving the page and auditing it are
  // different questions, and `reach_smoke` and `a11y_smoke` both census the
  // whole interface rather than playing it.
  quick: [
    "client_smoke", "serve_smoke", "offline_smoke", "update_smoke",
    "worker_smoke", "save_smoke", "lobby_smoke", "mvp_acceptance",
  ],
  // The interface, driven: every button hit-tested, every overlay rendered,
  // the pointer and the camera and the street. An interface slice runs this.
  // **Split at CG63b (2026-11-17), the fifth time M2's rule has fired.** The
  // pair read **365 s of a 360 s budget** — over, and the set was already at
  // 99% at CG28 and 98% at G6. `play_smoke` is the gate that grew, and it grew
  // because it asks more: CG63's undo block (five rows), G6's build menu,
  // bulldozer and camera restore, and CG63b's undo-and-place-again. Raising the
  // budget to fit is what the rule forbids, and these two were always two
  // questions — the comment above `quick` says it of `reach_smoke`, and it is
  // truer here: `ui_smoke` asks whether every control does what it claims,
  // `play_smoke` asks whether a person can play, on a mouse AND on a phone.
  screens: ["ui_smoke"],
  hands: ["play_smoke"],
  // The interface, audited: every control clickable with nothing eating the
  // map, 200% text, contrast, reduced motion, and a room's panels on a phone.
  access: ["reach_smoke", "a11y_smoke"],
  // `budget_gate` moved here from `quick` in K1 (Q79 → A64). It is a renderer
  // MEASUREMENT — three tiers, two projections, four spans, and since D8 a
  // second viewport at a real desktop's pixel count — and it belongs with the
  // other renderer measurements rather than in the set every slice runs. It
  // was 102 s when M2 set the budgets and 151 s after D8; leaving it in `quick`
  // put that set at 477 s of 480, where the next slice to add a check trips it.
  // `budget_gate` moved OUT again in B3a, which is M2's own rule doing what it
  // was written for: the `render` set reached **298 s of its 300 s budget**
  // (budget_gate 235, lanes_dump 60), so the next slice would have had to
  // raise the budget to fit — which the rule forbids. It is a set of its own
  // now, and `render` is restated from what is left in it.
  // **Split at S18**, for the fourth time M2's rule has fired. The reviewer read
  // `render` at 248 s of 240 with `lanes_dump` at 239 of it; this machine reads
  // 220 with `lanes_dump` at 211. Both are the same finding: one gate is 95% of
  // the set, it grows with every era's city, and raising the budget to fit is
  // what the rule forbids. What is left is nine seconds — a set any slice can
  // afford to run, which is what `render` was for.
  render: ["walkthrough", "walkthrough_hilly", "passability"],
  lanes: ["lanes_dump"],
  budget: ["budget_gate"],
  // The picture tools that CHECK themselves (P75's omissions round): each one
  // counts what it photographed and exits non-zero when the count is wrong, and
  // until now nothing ran them. They are slow and they are pictures, so they
  // are a set of their own rather than part of `render`.
  //
  // **Split at T4b**, for the third time M2's rule has fired: seven tools came
  // to 397 s of a 360 s budget, and raising the budget to fit is what the rule
  // forbids. The line is the lane — `shots` is the world and behaviour lanes'
  // pictures, `transport` is T1–T4's — so a slice runs the set its own lane
  // owns and the two halves stay honest about what they cost.
  shots: ["water_shots", "bridge_shots", "embankment_shots", "disaster_shot", "service_shots",
    "window_shots", "rain_shots", "skin_shots", "sun_shots"],
  transport: ["avenue_shots", "rail_shots", "harbour_shots", "airport_shots"],
  // Its own set (M2's rule: split rather than raise). One picture per catalogue
  // definition is twenty-eight shots and seven minutes, which no other set can
  // absorb — and it is a gate rather than a tool since T7 taught it to exit
  // non-zero when the reducer refused what it was photographing.
  kits: ["civic_shots", "foliage_shots", "motion_shots", "role_shots", "street_shots", "trade_shots"],
  // **Split at M9** (2026-10-08), the fifth time M2's rule has fired. Measured
  // quiet, `sim` was **982 s of a 900 s budget** with `sim_sweep` 628 s of it —
  // one gate at two thirds of the set, growing with the city rather than with
  // the code, and raising the budget to fit is what the rule forbids. So the
  // sweep is its own set: a gameplay slice runs the two soaks in six minutes
  // and takes the ten-minute sweep when it wants a REPORT, which is the same
  // line `budget_gate` and `lanes_dump` were split on.
  sim: ["disaster_soak", "traffic_gate"],
  // The balance report, and the only gate that writes one. It is `sim_sweep`
  // alone because it is ten minutes and because an era is a deliberate act —
  // see `.claude/skills/sim-gate/SKILL.md` for the arms an era with two rules
  // in it needs.
  sweep: ["sim_sweep"],
  // The multiplayer arms (X4g). Its own set rather than in `sweep`, by M2's
  // split-rather-than-raise rule: `sweep` is ten minutes of one tool and this
  // is a four-seat city played five ways. A gameplay slice that touches
  // anything a SEAT owns runs it; an era runs the tool by hand at 200 games.
  region: ["region_sweep"],
  // **The wave's release gate** (X7), and its own set by M2's rule rather than
  // in `room`: that set is 259 s of 300 with the eight BROWSERS inside
  // `room_smoke`, and the scripted eight is another minute. They answer
  // different halves — the browsers prove the page, the scripts prove the
  // hash — and a release is a deliberate act, like an era.
  release: ["room_eight"],
  // The storyboard (F2). A set of its own for the same reason `kits` is one: it
  // is 61 frames of a played 96-tile city on SwiftShader and nothing else can
  // absorb five minutes. It is also the only gate that renders the game as a
  // film — every other picture tool shoots one frame and this one shoots a
  // minute, which is how a shot that is right on its own and wrong after the
  // one before it is seen at all.
  film: ["film"],
  // The room (X0, declared empty; filled by X1's `room_soak`). Declared before
  // it had a gate because a set that appears with its first gate is a set whose
  // budget was chosen to fit that gate — and because `gates.mjs --list` is
  // where somebody looks to find out what this project can check.
  //
  // `room_smoke` is here and nowhere else since X5: see `quick` above for why
  // it left, and `test/gates.test.js`'s `NOT_IN_QUICK` for the rule that keeps
  // the exception honest.
  // **Split at X8** (2026-10-13), the seventh time M2's rule has fired. The set
  // reached **305 s of a 300 s budget** the moment X8 added three clicks and
  // two reads to `room_smoke` — 186 s of it alone, re-measured — and raising
  // the budget to fit is what the rule forbids.
  //
  // The line is the question again: `room` is the room in BROWSERS, which is
  // what a player's page does in one, and `wire` is the room over TIME with
  // scripted clients — one order, one hash, a seat left and taken back. A
  // multiplayer slice runs both; a slice that touches the page runs `room`.
  room: ["room_smoke"],
  wire: ["room_soak", "room_churn"],
};
// Deduped because a gate in two sets would pay for itself twice in `all` and
// report two rows. No gate is in two sets today — the X4 review read the code
// as paying twice and it never did — but the set list is a thing people add to,
// and this is one line.
SETS.all = [...new Set([...SETS.quick, ...SETS.screens, ...SETS.hands, ...SETS.access, ...SETS.render,
  ...SETS.lanes, ...SETS.budget, ...SETS.sim, ...SETS.sweep, ...SETS.region, ...SETS.shots,
  ...SETS.transport, ...SETS.kits, ...SETS.film, ...SETS.room, ...SETS.wire, ...SETS.release])];

/**
 * The first measured run, era `476c69c` on SwiftShader, 2026-09-08.
 *
 *   quick   375 s — budget_gate 102, ui_smoke 66, a11y_smoke 45, reach 43, play 40
 *   render    3 s — walkthrough 2.3, lanes_dump 0.5, passability 0.2
 *   sim     595 s — sim_sweep 439, traffic_gate 80, disaster_soak 76
 *
 * The budgets are the measurement plus room, not a wish. M2's own item guessed
 * "quick ≤ 5 min" and the measurement says 6.25, which is the point of
 * measuring. A set that grows past its budget prints a warning; the gate that
 * grew is a finding, not a fact of life.
 *
 * **Re-measured 2026-09-10 (K1, Q79 → A64), and the sets were rearranged rather
 * than the numbers raised.** `quick` had reached 477 s of 480 — the measurement
 * lane bought real coverage with time (D1's perf card put 26 s into `ui_smoke`,
 * D8's desktop viewport 49 s into `budget_gate`) and K1 added seven more checks.
 * Raising the budget to fit is what M2's rule forbids, so `budget_gate` moved to
 * `render` where it belongs: it is a renderer measurement, not a smoke test, and
 * `render` was 17 s of a 120 s budget with nothing else to spend it on.
 *
 *   quick   326 s — ui_smoke 112, play_smoke 45, a11y_smoke 45, reach 42
 *   render  166 s — budget_gate 151, lanes_dump 13, walkthrough 2
 *
 * `render`'s budget is restated from its new contents rather than kept at a
 * number set when the set took three seconds.
 */
/**
 * **Re-measured 2026-10-08 at era 30 (M9), one set at a time on a quiet
 * machine** — the measurement M9 asked for, and the first one taken with that
 * discipline enforced: `gates.mjs` prints `NOT ALONE` now, because three reds
 * in one day were contention and all three were green alone.
 *
 *   set        gates  measured   was    now    what moved
 *   quick        12    522 s     540    600    room_smoke left it (X5); 3% of room was why it kept tripping
 *   render        3      6 s     120     60    the walks are seconds; lanes_dump left at S18
 *   lanes         1     39 s     360    240    211 s at era 28 - B14 shrank the hilly city under it
 *   budget        1    277 s     360    330
 *   shots         9    303 s     420    390    gained sun_shots (23 s) at S22
 *   transport     4    268 s     300    330    rail and harbour both grew with their read-backs
 *   kits          6    395 s     960    480    the budget was set before the set was ever measured
 *   sim           2    354 s     900    450    SPLIT: disaster_soak 150, traffic_gate 204
 *   sweep         1    628 s      -     780    sim_sweep alone; 586 s on a second run, so the spread is real
 *   film          1    116 s     480    180    291 s at F2 - the city is smaller since B14
 *   room          3    187 s     600    300    room_soak 48, room_churn 58, room_smoke 82
 *   room          1    292 s     240    360    room_smoke alone, 2026-11-14: 228 s before CG6 and CG25
 *   wire          2    113 s     180    180    room_soak 51, room_churn 62
 *
 * **Most of these come DOWN**, which is the instrument getting tighter: `kits`
 * by half, `film` to a third, `room` to a half. Two go up and both say why.
 *
 * **The one that grew is `sim_sweep`: 439 s when M2 first measured it, 586-628 s
 * now - and it is the CITY, not the code.** Timed on this machine with the
 * quests off and on: **587 s and 586 s**, so D8b (era 30, which put the quest
 * catalogue into the tools for the first time) costs the sweep nothing at all.
 * What it is, is thirty balance eras of a bigger city, played 200 times for 25
 * years. A sweep tracks the simulation, so its budget wants the room its own
 * growth takes - and the 7% between two quiet runs of the same code is in it.
 */
export const BUDGET_MS = {
  // **Restated at S13 from a measured run: 490 s.** Not a gate that grew — the
  // FIXTURE under one did, which is the same restatement `render` took at H7.
  // `ui_smoke` carries the perf card, the card measures `saturatedCity`, and
  // that recipe has been a played city since H7: eras 17 to 24 gave it parks,
  // police stations, a bigger population and (here) a bridge, and the card's
  // nine steps are nine views of whatever it has become. Measured today:
  // ui_smoke 197 s against about 110 at P96, play_smoke 91, reach_smoke 62.
  // 540 s, and `worker_smoke` (7 s, W2) fits inside it: the set was measured at
  // 494 s with the seam in place, which is 46 s of headroom and the reason this
  // gate went here rather than into a set of its own.
  // **M14, measured 2026-10-11 on a quiet machine, one set at a time.** The
  // eight that are left: lobby_smoke 38, mvp_acceptance 21, client_smoke 16,
  // offline_smoke 12, save_smoke 9, worker_smoke 8, update_smoke 7,
  // serve_smoke 3 — **114 s**. At two minutes this is the set every slice can
  // afford to run, which is what `quick` was for and had stopped being.
  //
  // **Restated to 4 min on 2026-11-15, and the reason is the MACHINE, not a
  // gate.** Three readings this round, all eight gates green in each:
  //   - 2026-11-14 23:0x, alone: **177 s** — lobby 63, mvp 36, client 22,
  //     save 17, offline 16, worker 10, update 9, serve 4
  //   - 2026-11-15 03:2x, alone: **186 s** — lobby 69, mvp 33, client 25,
  //     save 20, offline 17, worker 10, update 8, serve 5
  //   - 2026-11-15 03:4x, NOT ALONE (2): 211 s — mvp alone went 33 → 53, which
  //     is what that warning is for; the number is not a reading
  // Every gate is 1.4× to 1.8× its M14 figure, **including `serve_smoke`** (3 →
  // 4.3), which serves a file and which nobody has touched since. Eight
  // independent gates do not grow by the same factor at once: that is a slower
  // or busier box, and a budget tuned to one afternoon's machine is a budget
  // that goes red for the weather. Two of this round's slices did add rows to
  // `save_smoke` (CG65's name at the cap, CG68's autosave summaries), worth
  // about 2 s of its 3 s rise.
  // 240 s is 1.29× the highest clean reading and above the sum of the per-gate
  // maxima (69 + 36 + 25 + 21 + 20 + 11 + 9 + 5 = 196). It stays the set every
  // slice can afford to run.
  quick: 4 * 60 * 1000,
  // ui_smoke 175, play_smoke 101 — **276 s** when the two were one set.
  //
  // **Split and both restated on 2026-11-17** (CG63b), from this machine's own
  // readings over the four slices that grew them. `ui_smoke` alone: 247, 197,
  // 181, 216 — no new rows since CG28's two, so that spread is the box, and
  // 300 s is 1.2× its highest. `play_smoke` alone: 111, 119, 112, **149** —
  // and that last one IS content, three blocks over two days (CG63's undo,
  // G6's bulldozer, CG63b's undo-and-place-again, each × four configurations).
  // 210 s is 1.4× its highest, which is the room the next interface slice needs
  // and which the old shared budget no longer had.
  //
  // **`screens` restated on 2026-11-28, from the quiet-box pass**: 263 s alone,
  // against 193 s on 11-20 — and the whole of the +70 s is four new browser
  // contexts in `ui_smoke` (7 → 11, about 17 s each). They are CG21's two
  // `?funds=` arms, the building-and-dezone page, the young city (CG45/CG46)
  // and the muted page (CG60), and every one of them exists because a SHARED
  // page cannot carry its claim: a page that has had an audio context since its
  // first click cannot show CG60, and a 34-sample city cannot show what a
  // three-month-old city is told. Merging them would recover perhaps 25 s and
  // reintroduce shared state between claims, which is what produced four
  // vacuous rows this month — so the time buys isolation and the budget pays
  // for it. **330 s is 1.25× the honest reading**, which is the room one more
  // interface slice needs; 300 s left 37.
  screens: 5.5 * 60 * 1000,
  hands: 3.5 * 60 * 1000,
  // reach_smoke 70, a11y_smoke 52 — **122 s**. Both read higher inside the old
  // `quick` (82 and 82): twelve gates in a row is a warmer machine than two.
  //
  // **Restated to 6 min on 2026-11-15, and here the gate really did grow.**
  // Two readings an hour apart, both all-green: **296 s** on a loaded box
  // (reach_smoke 200, a11y_smoke 96) and **169 s** on a quiet one (101 and 68).
  // Unlike `quick` and `kits` the same night this is not only the box:
  // `reach_smoke` has taken on four new claims since that 70 s — the
  // short-window pass (CG95/CG101), the three dialogs it had never opened
  // (CG100), the room's own panels, and the first-run card at two viewports
  // (CG47) — each of which is a page load or a second browser context. A gate
  // that grew because it asks MORE is the one case M2's rule allows a
  // restatement from the contents.
  // 360 s is 2.1× the quiet reading and 1.2× the loaded one; the pair is also
  // this machine's own spread, which is the finding that restated `quick` and
  // `kits` the same night.
  access: 6 * 60 * 1000,
  // Measured after the split (B3a): walkthrough 2, passability 0, lanes_dump 60.
  // Restated at H7, when the FIXTURE changed: `saturatedCity` plays the deputy
  // now, so the lane graph is 7,694 links against 2,436 and the walk is 405 real
  // buildings against 1,129 copies of one. Measured: lanes_dump 150 s,
  // walkthrough 4, passability 1. That is the set's contents changing under it
  // rather than a gate that grew (M2's rule), and the fixture was chosen at ONE
  // mayor and twenty years for exactly this reason — at four mayors lanes_dump
  // had not finished in thirteen minutes.
  render: 1 * 60 * 1000,
  // `lanes_dump` alone: 211 s here, 239 s on the reviewer's machine, and it
  // derives a model per size and terrain — so it tracks the city, not the code.
  lanes: 4 * 60 * 1000,
  // `budget_gate` alone, 235 s at B3a with three tiers, two projections, four
  // spans and the desktop viewport D8 added.
  budget: 5.5 * 60 * 1000,
  // Measured at P75, all five in one run: water 23 s, damage 29, services 50,
  // windows 36, rain 28 — 166 s. The first guess was 20 minutes, from timings
  // taken while probing interactively rather than from the tools themselves.
  // Restated at T4b's split from what is left in it: 210 s measured.
  // `embankment_shots` joined at S18 (six photo frames of a played hilly 128,
  // about 90 s): restated from the contents rather than raised to fit.
  shots: 6.5 * 60 * 1000,
  // The transport lane's pictures, measured at T4b in one run: avenue 38 s,
  // rail 76, harbour 73 — 187 s.
  transport: 5.5 * 60 * 1000,
  // **Restated to 12 min on 2026-11-15, from two measured runs.** Twice in one
  // night, every gate green: 561 s (civic 122, trade 155, motion 148, foliage
  // 59, street 57, role 18) and **583 s** (civic 132, motion 168, trade 139,
  // foliage 68, street 57, role 19). Two causes, and only one of them is a gate
  // that grew: `motion_shots` takes a **warm-up shot** since S24 — the first of
  // its two frozen shots was colder than the second and they differed every
  // time on this machine — which is about 20 s of its rise and bought a gate
  // that stops lying about why it is red. The rest is the box: the same
  // uniform 1.4×–1.8× that restated `quick` the same night, measured there on a
  // gate nobody has touched (`serve_smoke`, 3 s → 4.3).
  // 720 s is 1.23× the higher reading, the ratio `sweep` and `room` carry.
  kits: 12 * 60 * 1000,
  sim: 7.5 * 60 * 1000,
  // `sim_sweep` alone, and the budget carries its own spread: 628 s in the set
  // run and 586 s standing on its own, the same code both times.
  sweep: 13 * 60 * 1000,
  // The four-seat arms (X4g). Measured at 40 games: **400 games in 11 minutes**
  // — 1.65 s a game, which is four deputies and four seats' worth of monthly
  // passes rather than one. The gate runs 12 games (120 games, ~200 s); the era
  // report is 200 games and an hour, run by hand, which is what an era is.
  region: 5 * 60 * 1000,
  // Eight clients for five city years at the soak's hurried speed: measured at
  // **60 s**, of which 45 is the city years themselves.
  release: 3 * 60 * 1000,
  // The storyboard, measured at F2: 61 frames in 291 s at 960×540, of which the
  // two walk shots are half — a street frame on SwiftShader is a quarter of a
  // second and the film settles the street cache at every one of them.
  film: 3 * 60 * 1000,
  // Written before X1 had a gate, so the first measurement is read against
  // something: 10 minutes for `room_soak` plus the `room_smoke` that X3b owes.
  // Measured at X1a: **room_soak 5 s** — 466 beats at a 10 ms pump, two
  // clients, two simulations of their own and a hash every sim-month. It is
  // wall-clock rather than work (the beat is a timer, so the gate cannot
  // outrun the years it plays), and the only reason it is seconds is that the
  // soak's pump runs at 10 ms where a real room's is 100. `room_smoke` joined
  // it at X1c and brings two browsers with it — measured at 41 s, so the
  // budget is unchanged.
  // **X8's split.** Measured alone on 2026-10-13, one set at a time:
  // `room` 167 s, `wire` 106 s — and 305 s together in the run that tripped
  // the budget, which is `a-gate-run-is-exclusive` showing up inside a set for
  // the second time this week (M14 saw it in `access`).
  //
  // **Restated 2026-11-14, from a measured pair: 228 s → 292 s.** `OVER BUDGET
  // by 11s` is what the runner printed on the CG4 round, and the first guess
  // was that CG6's and CG25's new blocks cost about 25 s. They cost **64**:
  // timed back to back, directly, the file before this round is 228 s and the
  // file after it is 292 s. Three more page loads is what that is — the
  // handover block boots two browsers in a room of its own (the handover waits
  // for a seat's HOLD, and this gate's room holds for the real two minutes),
  // and the reload row boots a third.
  //
  // **It was already at 95% before the round**, which is why it tripped at all,
  // and the same code read 224 s and 251 s through the runner twenty minutes
  // apart — so a 240 s budget was inside the spread of its own gate. 360 s is
  // 1.23x the measurement, which is the ratio `sweep` carries, and 23% of
  // headroom over a gate whose own spread is 12%. This is a restatement from
  // the contents and not a raise to fit (M2): the set is ONE gate, and that
  // gate is now twelve browser contexts — two clients in a room, eight in one
  // region, a phone, a reload, and two in a second room — a hibernation and a
  // wake, a stale build, a kick, a speed, a desync pair and a host handed on.
  // If it grows again, the cheap end is the three new page loads: they need a
  // HUD and not a city, and nothing has measured what `&quality=low` would
  // save them.
  room: 6 * 60 * 1000,
  wire: 3 * 60 * 1000,
  // Measured at T4b: quick 411 s, render 62, budget 274, sim 628, shots 210,
  // transport 187 — which is where 35 minutes came from, and `kits` (365 s) was
  // added to `all` in P94 without it. Restated from the contents at P96, the
  // first full run since: **2,467 s** — quick 396, render 113, budget 277,
  // sim 768, shots 385, transport 181, kits 347. That is a restatement, not a
  // raise to fit a gate that grew (M2's rule): the set gained a member and the
  // number it was measured from no longer described it.
  // Restated again at F2, which added `film` (291 s) to the contents: a set
  // gained a member, so the number is restated from what is in it rather than
  // raised to fit a gate that grew (M2's rule).
  //
  // **Restated a third time at M7 (2026-10-05), and the run that said so was 82
  // seconds over.** The full set on the merged tree is **3,082 s**: quick 505,
  // render 8, lanes 211, budget 258, shots 379, transport 245, kits 319, sim
  // 845, film 294, room 5. `room` is new since X1a and `sim` grew by 90 s with
  // B13's eighth disaster in the roll — both are members the number was never
  // measured with, which is the restatement M2's rule asks for rather than a
  // raise to fit a gate that grew. Every individual set is still inside its own
  // budget, which is the half that would have been a finding.
  // **Restated at M9 from the quiet run above**: the sets measure 3,095 s between
  // them, one at a time, and `all` runs each gate once. 57 minutes was the old
  // number and the last full run came in at 3,005 s contended; 60 gives the
  // sweep's own 7% spread somewhere to go without hiding a gate that grew.
  all: 60 * 60 * 1000,
};

export function gatesIn(set) {
  const names = SETS[set];
  if (!names) throw new Error(`unknown gate set "${set}" — one of ${Object.keys(SETS).join(", ")}`);
  return names;
}

/** How many headless-chromium processes are alive right now.
 *
 * Not a hard failure: the count is the finding. Something's failure path leaks
 * one and nobody knows which, and a number after every run is how that gets
 * narrowed down.
 */
/** How many OTHER node processes are running, not counting this one and its
 * children (S22, and the third time in one day).
 *
 * A gate run is exclusive. `motion_shots` reported "two frozen shots differ" and
 * was byte-identical alone — **and at S24 it failed alone too, every time, with
 * the same two hashes**: that one was never contention at all, it was the first
 * of its two shots being colder than the second, and it is fixed in the gate
 * with a warm-up shot. A contended run is one reason a determinism check goes
 * red; "the two sides were not equally warm" is another, and the counterfactual
 * (stash the change, run it again) is what tells them apart; `sim_sweep` read 604 s and 628 s on the same code;
 * `budget_gate` failed "a cold build inside a frame" at **23 ms** and read
 * **8.7** when nothing else was running — all three because something else of
 * mine was running beside them, twice a node suite and once three browser
 * gates. The rule was written into `workitems-measurement.md` after the first
 * and broken twice more, so it is an instrument now rather than a sentence:
 * a timing or determinism red from a contended run is not a finding until it
 * has been seen alone.
 */
export function otherPidsIn(stdout, self) {
  return stdout.split("\n").filter(Boolean).map(Number).filter((pid) => pid !== self);
}

async function othersRunning() {
  try {
    // `-x node`, matching the process NAME, not `-f` against the whole command
    // line: the first cut used `-f "node tools/"` and matched the SHELL that
    // had been asked to run `node tools/gates.mjs`, so every run warned about
    // itself. A process list is a text search like any other, and a pattern
    // that matches the command that launched you counts you twice
    // (`a-grep-that-counts-a-comment`, in process form).
    const { stdout } = await run("pgrep", ["-x", "node"]);
    return otherPidsIn(stdout, process.pid).length;
  } catch {
    return 0;   // pgrep exits 1 when nothing matches
  }
}

async function browserPids() {
  try {
    const { stdout } = await run("pgrep", ["-f", "chrome-headless-shell|headless_shell"]);
    return new Set(stdout.split("\n").map((line) => line.trim()).filter(Boolean));
  } catch {
    return new Set();   // pgrep exits 1 when nothing matches
  }
}

/** Which browsers this run leaked: the ones that are NEW and STILL THERE.
 *
 * Pure, and a function of three samples, because the count this replaced could
 * not tell a leak from a neighbour (2026-11-12). `release` runs node clients and
 * opens no browser at all, and it printed **LEAKED 12**: twelve of somebody
 * else's were alive for the few seconds around the `after` sample and gone
 * twenty seconds later. A browser mid-teardown vanishes; a leak stays. It still
 * cannot prove a persisting stranger is ours — nothing on a shared machine can —
 * so the message says so rather than accusing a gate. */
export function leakedFrom(before, after, later) {
  const leaked = [];
  for (const pid of after) {
    if (!before.has(pid) && later.has(pid)) leaked.push(pid);
  }
  return leaked;
}

/** How many dev-log entries the working tree has that `HEAD` does not (X5
 * item 4).
 *
 * The most expensive finding of the X4 review was not in the code: seventy-one
 * files and fourteen dev-log entries were uncommitted, two days after the last
 * commit, and `main` cannot be fast-forwarded to a tree that is not in the
 * history. One entry ahead is the slice in flight; two is a habit, and a habit
 * nobody could see — so the runner says so, every time, in the place a slice
 * already looks.
 *
 * Not a failure. The gates answer questions about the game, and this is a
 * question about the repository — but the gate run is where somebody is
 * already reading output, which is the whole reason it is cheap enough to be
 * worth having.
 */
export function devLogEntriesIn(diff) {
  // A heading ADDED, which in a diff is a `+` and a `## `. `+++ b/dev-log.md`
  // is not one, and neither is a heading the diff only quotes as context — the
  // instrument has to be the thing that is checked here, because the reading it
  // produces is one nobody can verify by eye.
  return diff.split("\n").filter((line) => line.startsWith("+## ")).length;
}

async function devLogEntriesAhead() {
  try {
    const { stdout } = await run("git", ["diff", "HEAD", "--", "dev-log.md"]);
    return devLogEntriesIn(stdout);
  } catch {
    return 0;   // not a git worktree, or no dev-log: not this tool's business
  }
}

/** Gates that take `--url <origin>` and run against a server somebody else is
 * running (K6d). The runner passes it through rather than guessing: a flag
 * handed to a gate that does not read it is a green run of the gate's own
 * server, which is exactly the thing v1.0's V4 is trying to stop. */
const TAKES_URL = new Set(["room_soak", "room_churn", "room_eight", "room_smoke"]);

function runGate(name, extra = []) {
  const gate = GATES[name];
  const args = TAKES_URL.has(name) ? [...gate.args, ...extra] : gate.args;
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    // ALL of it, kept, and written to a file per gate. The tail alone lost a
    // `budget_gate` failure after S2: twelve lines printed, piped through a
    // `tail` by the caller, and which check had failed was gone for good.
    let output = "";
    const keep = (chunk) => { output += chunk; };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("close", (code) => {
      // **2 is "not applicable here"** (K6d): a gate pointed at a box that can
      // only answer part of its question says so with that code rather than
      // failing, and the runner prints it as skipped. Anything else is a fail.
      resolve({
        name, ok: code === 0, skipped: code === 2, ms: Date.now() - started,
        tail: output.slice(-4000), output,
      });
    });
  });
}

/** Everything below runs only when this file IS the command.
 *
 * `test/gates.test.js` imports the tables above to check that every gate is in
 * a set; without this guard that import runs every gate, which is a unit test
 * that takes an hour and hangs the suite. */
if (import.meta.url === `file://${process.argv[1]}`) {
  const set = process.argv[2] ?? "quick";

  if (process.argv.includes("--list")) {
    for (const [name, gate] of Object.entries(GATES)) {
      const sets = Object.entries(SETS).filter(([k, v]) => k !== "all" && v.includes(name)).map(([k]) => k);
      console.log(`${name.padEnd(16)} ${sets.join(",").padEnd(14)} ${gate.what}`);
    }
    process.exit(0);
  }

  const names = gatesIn(set);
  // **`--url <origin>`, passed through** (K6d): `gates.mjs release --url https://…`
  // is the command behind v1.0's V4. `roomTarget` validates it here as well as
  // in the gate, so a typo fails before anything is spawned.
  const urlAt = process.argv.indexOf("--url");
  const extra = urlAt < 0 ? [] : ["--url", process.argv[urlAt + 1]];
  if (urlAt >= 0) {
    // Validated here as well as in the gate, so a typo fails before anything
    // is spawned — and as a MESSAGE rather than as a stack, because a release
    // gate pointed at a box is run by somebody reading the terminal.
    let target;
    try {
      target = roomTarget(process.argv);
    } catch (error) {
      console.log(error.message);
      process.exit(2);
    }
    const takers = names.filter((n) => TAKES_URL.has(n));
    if (takers.length === 0) {
      console.log(`--url is for the room gates; "${set}" has none of them`);
      process.exit(2);
    }
    console.log(`pointed at ${target.origin}: ${takers.join(", ")}`);
  }
  const before = await browserPids();
  console.log(`gates: ${set} — ${names.length} of them, budget ${(BUDGET_MS[set] / 60000).toFixed(0)} min`);
  const others = await othersRunning();
  if (others > 0) {
    console.log(`NOT ALONE: ${others} other node process(es) are running — a gate run is exclusive, `
      + "and a timing or determinism red from here is not a finding until it is seen alone");
  }
  const ahead = await devLogEntriesAhead();
  if (ahead > 1) {
    console.log(`UNCOMMITTED: ${ahead} dev-log entries are in the tree and not in HEAD — `
      + `one commit per slice (CLAUDE.md §the slice ritual), or a bad checkout loses all of them`);
  }
  console.log("");

  const logs = join(root, "reports", "gates");
  await mkdir(logs, { recursive: true });
  const day = new Date().toISOString().slice(0, 10);
  const results = [];
  for (const name of names) {
    process.stdout.write(`  ${name.padEnd(16)} `);
    const result = await runGate(name, extra);
    results.push(result);
    console.log(`${result.ok ? "ok  " : result.skipped ? "n/a " : "FAIL"} ${(result.ms / 1000).toFixed(1)}s`
      + (result.skipped ? `  ${result.output.trim().split("\n")[0]}` : ""));
    const log = join(logs, `${day}-${name}.log`);
    await writeFile(log, result.output);
    if (!result.ok && !result.skipped) {
      // Every FAIL line first — the checks that failed, by name — then where
      // the whole run is.
      const fails = result.output.split("\n").filter((l) => /^\s*FAIL\b/.test(l));
      for (const line of fails.slice(0, 12)) console.log(`      ${line.trim()}`);
      console.log(`      full output: ${log.slice(root.length + 1)}`);
      // The tail of the gate's own output, because "FAIL" alone sends the reader
      // back to run it again by hand — which is what the runner is for.
      console.log(result.tail.split("\n").slice(-12).map((l) => `      ${l}`).join("\n"));
    }
  }

  const total = results.reduce((a, r) => a + r.ms, 0);
  const failed = results.filter((r) => !r.ok && !r.skipped);
  const slowest = [...results].sort((a, b) => b.ms - a.ms).slice(0, 3);

  console.log(`\ntotal ${(total / 1000).toFixed(0)}s of a ${(BUDGET_MS[set] / 1000).toFixed(0)}s budget`);
  console.log(`slowest: ${slowest.map((r) => `${r.name} ${(r.ms / 1000).toFixed(0)}s`).join(", ")}`);
  if (total > BUDGET_MS[set]) {
    console.log(`OVER BUDGET by ${((total - BUDGET_MS[set]) / 1000).toFixed(0)}s — `
      + `the gate that grew is a finding, not a fact of life`);
  }

  // **The third sample has to WAIT for a teardown, and three seconds did not**
  // (2026-11-14). Three runs in a row printed `LEAKED 6` with the same PIDs and
  // not one of them was alive a minute later: Chromium's shutdown outlives a
  // 3 s nap, so the detector reported its own gates' browsers mid-exit. It
  // polls until the candidates are gone now, up to 20 seconds, and costs
  // nothing on the common path where there are none.
  const after = await browserPids();
  let leaked = leakedFrom(before, after, after);
  for (let waited = 0; leaked.length > 0 && waited < 20000; waited += 2000) {
    await new Promise((done) => setTimeout(done, 2000));
    leaked = leakedFrom(before, after, await browserPids());
  }
  if (leaked.length > 0) {
    console.log(`LEAKED ${leaked.length} headless browser(s) (${leaked.join(", ")}) — a gate that does not `
      + "close its own on a failure path, or a neighbour's run on this machine");
  }

  await mkdir(join(root, "reports"), { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  await writeFile(join(root, "reports", `gates-${stamp}.json`), `${JSON.stringify({
    set, total, budget: BUDGET_MS[set], leaked: leaked.length,
    gates: results.map(({ name, ok, ms }) => ({ name, ok, ms })),
  }, null, 2)}\n`);

  if (failed.length > 0) {
    console.log(`\n${failed.length} gate(s) FAILED: ${failed.map((r) => r.name).join(", ")}`);
    process.exit(1);
  }
  console.log(`\n${set} gates ok`);
}
