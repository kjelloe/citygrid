// The HUD models.
//
// `plan.md` §7.1 asks for a model/view split: pure, unit-tested `*_model.js`
// feeding a thin DOM layer. This is the pure half — everything the HUD says,
// decided without a browser.
//
// The failures worth testing for are all about the HUD lying quietly: a date
// that is off by a month, an alert queue that floods and hides the one alert
// that matters, a treasury trend that reports growth while the city drains, an
// inspector that describes the tile under the last click rather than this one.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { topBar, formatMoney, cityDate, advanceTrend, panelSignature } from "../client/ui/hud-model.js";
import { rciBars } from "../client/ui/rci-model.js";
import { jsFilesIn } from "./helpers/sources.js";
import { pushAlerts, createAlerts, visibleAlerts, SEVERITY, alertKeys, alertKinds,
  CLIENT_KINDS } from "../client/ui/alerts-model.js";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
import { ownerLine } from "../client/ui/inspector-model.js";

/** A city with the named seats in it, for the ownership rows below. The state
 * is a plain record rather than a generated city: `ownerLine` reads `players`
 * and nothing else, and generating a region to ask whose a tile is would be
 * testing worldgen. */
function cityWith(names) {
  return { state: { players: names.map((name, i) => ({ seat: i + 1, name })) } };
}
import { inspect, inspectorKeys } from "../client/ui/inspector-model.js";
import { buildMenu, menuDefs, footprintAt, CATEGORY_ORDER } from "../client/ui/build-model.js";
import { budgetPanel, clampRate, taxRange } from "../client/ui/budget-model.js";
import { OVERLAYS, OVERLAY_NAMES } from "../client/ui/overlays.js";
import { catalogue } from "../engine/catalogue.js";
import { repoRoot } from "./helpers/sources.js";
import { createState } from "../engine/state.js";
import { defaultOptions } from "../engine/options.js";
import { TICKS_PER_YEAR, ZONE_RESIDENTIAL, FLAG_POWERED, TERRAIN_WATER } from "../engine/constants.js";
import { NET_PRESENT, NET_AVENUE } from "../engine/network.js";

function blank() {
  const state = createState(defaultOptions({ seed: 3, width: 8, height: 8, seats: 1 }));
  state.players.push({ seat: 1, name: "Mayor", treasury: 20000, status: 0 });
  return state;
}

// --- top bar ----------------------------------------------------------------

test("the city date starts in year 1, not year 0", () => {
  // Off-by-one in the very first thing the player reads.
  const state = blank();
  assert.equal(cityDate(state).year, 1);
  state.tick = TICKS_PER_YEAR - 1;
  assert.equal(cityDate(state).year, 1, "the last tick of year 1 is still year 1");
  state.tick = TICKS_PER_YEAR;
  assert.equal(cityDate(state).year, 2);
});

test("the city date runs through twelve months and no more", () => {
  const state = blank();
  const months = new Set();
  for (let tick = 0; tick < TICKS_PER_YEAR; tick += 1) {
    state.tick = tick;
    const { month } = cityDate(state);
    assert.ok(month >= 1 && month <= 12, `month ${month} at tick ${tick}`);
    months.add(month);
  }
  assert.equal(months.size, 12, "a year should visit all twelve months");
});

test("money is formatted without lying about the sign", () => {
  // The separator is a thin space (U+2009), so match any whitespace rather
  // than pinning the exact character — that is typography, not behaviour.
  assert.match(formatMoney(1500), /1\s?500/);
  assert.match(formatMoney(-1500), /^-|−/, "a debt must read as a debt");
  assert.equal(formatMoney(0).includes("-"), false);
});

test("the treasury trend reports the direction the money is going", () => {
  const state = blank();
  const rising = topBar(state, 1, { lastTreasury: 18000 });
  assert.equal(rising.trend, 1, "gaining money should trend up");
  const falling = topBar(state, 1, { lastTreasury: 22000 });
  assert.equal(falling.trend, -1);
  const flat = topBar(state, 1, { lastTreasury: 20000 });
  assert.equal(flat.trend, 0);
});

test("the top bar reads the player's own treasury, not the region's", () => {
  // Two numbers that look alike and are not: `state.treasury` is the region's
  // and `player.treasury` is this seat's. Showing the wrong one is invisible in
  // singleplayer and wrong the moment a second seat joins.
  const state = blank();
  state.treasury = 999999;
  state.players[0].treasury = 4200;
  assert.equal(topBar(state, 1).treasury, 4200);
});

test("the top bar survives a seat that is not seated", () => {
  const state = blank();
  const bar = topBar(state, 7);
  assert.equal(bar.treasury, 0, "an unknown seat has no money, and must not crash the HUD");
});

// --- RCI --------------------------------------------------------------------

test("RCI bars are clamped and signed", () => {
  const state = blank();
  state.demand = { residential: 400, commercial: -400, industrial: 0 };
  const bars = rciBars(state);
  assert.equal(bars.length, 3);
  for (const bar of bars) {
    assert.ok(bar.value >= -1 && bar.value <= 1, `${bar.key} is ${bar.value}, outside -1..1`);
    assert.ok(bar.labelKey, `${bar.key} has no label key`);
  }
  assert.ok(bars[0].value > 0, "positive demand should read positive");
  assert.ok(bars[1].value < 0, "negative demand should read negative");
  assert.equal(bars[2].value, 0);
});

test("RCI bars keep their order R, C, I", () => {
  // The bars are read by shape and position as much as by colour. Reordering
  // them silently would make every screenshot in the design docs wrong.
  const state = blank();
  assert.deepEqual(rciBars(state).map((b) => b.key), ["residential", "commercial", "industrial"]);
});

// --- alerts -----------------------------------------------------------------

test("repeated events collapse into one alert with a count", () => {
  // 59 powerShortfall events in one run is normal. Fifty-nine alerts is a HUD
  // that has hidden everything else it had to say.
  const alerts = createAlerts();
  const events = Array.from({ length: 59 }, () => ({ kind: "powerShortfall" }));
  pushAlerts(alerts, events, 100);
  const shown = visibleAlerts(alerts);
  assert.equal(shown.length, 1, `expected one collapsed alert, got ${shown.length}`);
  assert.equal(shown[0].count, 59);
});

test("the alert queue is capped and keeps the worst, not the newest", () => {
  const alerts = createAlerts();
  pushAlerts(alerts, [{ kind: "fireStarted" }], 1);
  const chatter = Array.from({ length: 40 }, (_, i) => ({ kind: `noise${i}` }));
  pushAlerts(alerts, chatter, 2);
  const shown = visibleAlerts(alerts);
  assert.ok(shown.length <= 6, `${shown.length} alerts on screen is a wall, not a HUD`);
  assert.ok(shown.some((a) => a.kind === "fireStarted"),
    "a fire must not be pushed off the list by unknown chatter");
});

test("known events are classified by severity, unknown ones are not invented", () => {
  const alerts = createAlerts();
  pushAlerts(alerts, [
    { kind: "fireStarted" }, { kind: "powerShortfall" }, { kind: "developed" },
  ], 5);
  const byKind = Object.fromEntries(visibleAlerts(alerts).map((a) => [a.kind, a]));
  assert.equal(byKind.fireStarted.severity, SEVERITY.URGENT);
  assert.equal(byKind.powerShortfall.severity, SEVERITY.WARNING);
  assert.equal(byKind.developed, undefined,
    "routine growth is not an alert — the design reserves the alert area for problems");
});

test("alerts carry the tick they happened on", () => {
  const alerts = createAlerts();
  pushAlerts(alerts, [{ kind: "fireStarted" }], 77);
  assert.equal(visibleAlerts(alerts)[0].tick, 77);
});

test("a disaster alert can be jumped to, because the engine says where (CG30)", () => {
  // **No disaster alert had a jump button.** `at` is what makes a row
  // clickable — the camera flies there — and it was built from `event.x` and
  // **`event.z`**. Only a ping carries `z`: the HUD renames a tile's `y` to `z`
  // on the way into `CMD_PING` (`onPing({ x: report.x, z: report.y })`), and
  // every event the ENGINE emits spells it `y`:
  // `{ kind: "burntDown", id, x: building.x, y: building.y }`. Two names for
  // one idea, and the model knew one of them — so the alert a player most wants
  // to fly to was the one row that could not.
  const alerts = createAlerts();
  const kinds = ["fireStarted", "fireSpread", "fireOut", "burntDown", "wrecked", "abandoned"];
  pushAlerts(alerts, kinds.map((kind, i) => ({ kind, x: 10 + i, y: 20 + i })), 42);
  const shown = visibleAlerts(alerts);
  for (const kind of kinds) {
    const row = shown.find((a) => a.kind === kind);
    if (!row) continue;          // capped off the list is a different claim
    assert.ok(row.at, `${kind} has nowhere to jump to`);
    assert.equal(row.at.y, 20 + kinds.indexOf(kind), `${kind} jumps to the wrong row`);
  }
  // And the ping's spelling still works, because that is the one the wire uses.
  const pinged = createAlerts();
  pushAlerts(pinged, [{ kind: "ping", x: 3, z: 7, message: "look" }], 1);
  assert.deepEqual(visibleAlerts(pinged)[0].at, { x: 3, y: 7 });
});

test("and no engine event spells its place `z`, which is what makes that safe (CG30)", () => {
  // The assumption above, pinned: the model reads `z` first and falls back to
  // `y`, which is only correct while the ENGINE never emits a `z`. If one ever
  // does, in different units, this says so before a camera flies into the sea.
  const offenders = [];
  for (const file of jsFilesIn("engine")) {
    for (const line of file.source.split("\n")) {
      if (!line.includes("kind:")) continue;
      // The ping is the known exception and the reason the model reads `z`
      // first: the HUD renames a tile's `y` to `z` on the way into the command
      // (`onPing({ x: report.x, z: report.y })`) and the event carries the
      // command's own spelling. Renaming it would change what the frame carries
      // and the native client reads, for a cosmetic gain.
      if (/kind:\s*"ping"/.test(line)) continue;
      if (/\bz:/.test(line)) offenders.push(`${file.path}: ${line.trim().slice(0, 70)}`);
    }
  }
  assert.deepEqual(offenders, [],
    `an engine event other than the ping carries a z, in units nobody has checked: ${offenders.join(" | ")}`);
});

test("two different warnings do not collapse into one another's words (CG31)", () => {
  // Repeats collapse by KIND and the row keeps the first event's words, so a
  // flood warning followed by a wildfire warning read "Flood warning ×2" — the
  // count was right and the sentence was somebody else's. The named disaster
  // is part of what makes two alerts the same alert.
  const alerts = createAlerts();
  pushAlerts(alerts, [
    { kind: "disasterWarning", disaster: "flood" },
    { kind: "disasterWarning", disaster: "wildfire" },
    { kind: "disasterWarning", disaster: "flood" },
  ], 9);
  const shown = visibleAlerts(alerts).filter((a) => a.kind === "disasterWarning");
  assert.equal(shown.length, 2, `${shown.length} rows: ${JSON.stringify(shown.map((a) => a.disasterKey))}`);
  const flood = shown.find((a) => a.disasterKey === "disaster.flood");
  const fire = shown.find((a) => a.disasterKey === "disaster.wildfire");
  assert.ok(flood && fire, JSON.stringify(shown.map((a) => a.disasterKey)));
  assert.equal(flood.count, 2, "the two floods did not collapse");
  assert.equal(fire.count, 1);
});

test("a panel's signature covers every field its rows carry (CG34, CG37)", () => {
  // **Both hand-written signatures left something out.** The chronicle's was
  // `tick:textKey:name:other` with no PLACE, so a row whose place changed kept
  // its old jump target; the inbox's was counts and `id:status`, so
  // `expiresInMonths` never moved and a request read "12 months left" from
  // arrival until it was answered. The guard is needed — a row rebuilt under
  // the cursor cannot be pressed — but it has to notice everything the row
  // DRAWS.
  //
  // This is the class, not the two instances: for a row of any shape, changing
  // ANY field must change the signature.
  const row = {
    tick: 12, textKey: "chronicle.built", name: "Mayor 1", other: undefined,
    at: { x: 4, y: 9 }, expiresInMonths: 12, status: "pending", id: 3,
  };
  const base = panelSignature([row]);
  for (const field of Object.keys(row)) {
    const moved = { ...row, [field]: field === "at" ? { x: 5, y: 9 } : 99 };
    assert.notEqual(panelSignature([moved]), base,
      `a row whose ${field} changed has the same signature as before`);
  }
  // And it must NOT change when nothing has: a signature that always differs is
  // a panel that always rebuilds, which is the defect this guard exists for.
  assert.equal(panelSignature([{ ...row }]), base);
  assert.notEqual(panelSignature([row, row]), base, "a second row is a change");
});

// --- inspector --------------------------------------------------------------

test("the inspector describes the tile it was asked about", () => {
  const state = blank();
  const index = 3 * state.width + 2;
  state.tiles.zone[index] = ZONE_RESIDENTIAL;
  state.tiles.wire[index] = NET_PRESENT;
  state.tiles.flags[index] |= FLAG_POWERED;
  state.tiles.landValue[index] = 180;

  const report = inspect(state, 2, 3);
  assert.equal(report.x, 2);
  assert.equal(report.y, 3);
  assert.equal(report.zoneKey, "zone.residential");
  assert.equal(report.powered, true);
  assert.equal(report.watered, false);
  assert.ok(report.rows.some((r) => r.labelKey === "inspect.landValue"), "land value should be reported");
});

test("the inspector tells a road from an avenue (T1)", () => {
  // The kind bit costs more, carries more and is drawn wider. A player who
  // cannot find out which one they are looking at has to count lanes.
  const state = blank();
  const street = 3 * state.width + 2;
  const avenue = 3 * state.width + 3;
  state.tiles.road[street] = NET_PRESENT;
  state.tiles.road[avenue] = NET_PRESENT | NET_AVENUE;
  assert.equal(inspect(state, 2, 3).road, true);
  assert.equal(inspect(state, 2, 3).avenue, false);
  assert.equal(inspect(state, 3, 3).avenue, true);
  assert.equal(inspect(state, 4, 3).road, false);
  assert.equal(inspect(state, 4, 3).avenue, false);
});

test("the inspector refuses a tile off the map rather than reading past the array", () => {
  const state = blank();
  assert.equal(inspect(state, -1, 0), undefined);
  assert.equal(inspect(state, 0, 99), undefined);
});

test("the inspector names water as water", () => {
  const state = blank();
  state.tiles.terrain[0] = TERRAIN_WATER;
  assert.equal(inspect(state, 0, 0).terrainKey, "terrain.water");
});

test("the inspector reports the building on the tile, by id", () => {
  const state = blank();
  const index = 4 * state.width + 4;
  state.buildings.push({ id: 9, def: "coalPlant", zone: 0, x: 4, y: 4, w: 1, h: 1, level: 1, occupancy: 0, condition: 88 });
  state.tiles.buildingId[index] = 9;
  const report = inspect(state, 4, 4);
  assert.equal(report.building?.def, "coalPlant");
  assert.equal(report.building?.condition, 88);
});

// --- the build menu ---------------------------------------------------------

test("every building in the catalogue is reachable from the build menu", () => {
  // The omission this slice exists to fix: the toolbar offered zones, roads,
  // wires, pipes and the bulldozer and nothing else. Development needs power
  // AND water, and the only sources of either are buildings — so a human player
  // could zone and pave forever and nothing would ever develop. The engine
  // could place a plant; the game could not.
  const offered = new Set(menuDefs());
  const missing = Object.keys(catalogue()).filter((def) => !offered.has(def));
  assert.deepEqual(missing, [], `unreachable from the interface: ${missing.join(", ")}`);
});

test("the build menu offers a power source and a water source", () => {
  // The two the city cannot grow without. Named separately from the coverage
  // test above so that deleting a plant from the catalogue fails with the
  // reason rather than with a diff.
  const groups = Object.fromEntries(buildMenu().map((g) => [g.category, g.items]));
  assert.ok(groups.power?.length > 0, "no way to build a power source");
  assert.ok(groups.water?.length > 0, "no way to build a water source");
});

test("the build menu is ordered, and the same order every time", () => {
  const groups = buildMenu();
  const order = groups.map((g) => g.category);
  assert.deepEqual(order, CATEGORY_ORDER.filter((c) => order.includes(c)));
  for (const group of groups) {
    const costs = group.items.map((i) => i.cost);
    assert.deepEqual([...costs].sort((a, b) => a - b), costs,
      `${group.category} is not cheapest-first`);
  }
  // A toolbar that reorders itself between builds makes every UI gate flaky.
  assert.deepEqual(menuDefs(), menuDefs());
});

test("a building's ghost covers the tiles the reducer will test", () => {
  // A 3x3 plant anchored at the pointer grows right and down. A one-tile ghost
  // teaches the footprint by refusal.
  const tiles = footprintAt(10, 20, "coalPlant");
  assert.equal(tiles.length, 9);
  assert.deepEqual(tiles[0], { x: 10, y: 20 });
  assert.deepEqual(tiles[8], { x: 12, y: 22 });
  assert.deepEqual(footprintAt(4, 4, "waterPump"), [{ x: 4, y: 4 }]);
  assert.deepEqual(footprintAt(4, 4, "nonesuch"), [{ x: 4, y: 4 }],
    "an unknown building must not crash the ghost");
});

// --- the budget -------------------------------------------------------------

test("the budget panel reports the rate the city is actually charging", () => {
  // Not the slider's position. If the reducer refused the command, the slider
  // is showing a rate nobody is being taxed at.
  const state = blank();
  state.tax = 11;
  assert.equal(budgetPanel(state, 1).rate, 11);
});

test("the tax slider cannot aim outside the range the reducer accepts", () => {
  const { min, max } = taxRange();
  assert.equal(clampRate(max + 5), max);
  assert.equal(clampRate(min - 5), min);
  assert.equal(clampRate(1.5), taxRange().fallback, "a fraction is not a rate");
});

test("the budget's net is its income minus its expenses", () => {
  const state = blank();
  const panel = budgetPanel(state, 1);
  assert.equal(panel.net, panel.income - panel.expenses);
});

// --- ruling 008: every string the player reads is in both catalogues ---------

const catalogues = Object.fromEntries(
  readdirSync(join(repoRoot, "data", "i18n"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => [
      name.replace(".json", ""),
      JSON.parse(readFileSync(join(repoRoot, "data", "i18n", name), "utf8")),
    ]),
);

/** Every key the pure models can hand the view. */
function modelKeys() {
  const keys = [...alertKeys(), ...inspectorKeys()];
  for (const name of OVERLAY_NAMES) {
    keys.push(OVERLAYS[name].labelKey);
    for (const entry of OVERLAYS[name].legend) keys.push(entry.textKey);
  }
  for (const bar of rciBars(blank())) keys.push(bar.labelKey);
  for (const group of buildMenu()) {
    keys.push(group.labelKey);
    for (const item of group.items) keys.push(item.labelKey);
  }
  return keys;
}

/** Every `t("literal")` in the client. The view's own strings — toolbar groups,
 * the top bar, status messages — live here and nowhere a model can report them. */
function sourceKeys() {
  const keys = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      if (!entry.name.endsWith(".js")) continue;
      for (const match of readFileSync(path, "utf8").matchAll(/\bt\(\s*"([^"]+)"/g)) {
        keys.push(match[1]);
      }
    }
  };
  walk(join(repoRoot, "client"));
  return keys;
}

test("every key the interface asks for exists in every locale", () => {
  // Ruling 008 and answer A4: localisation from the first string. `t()` returns
  // the KEY when it misses, so without this test a missing translation ships as
  // a literal `alert.congestion` in the alert area and nobody notices until a
  // Norwegian player opens the game.
  const wanted = [...new Set([...modelKeys(), ...sourceKeys()])].sort();
  assert.ok(wanted.length > 100, `only found ${wanted.length} keys — the scan is broken`);
  for (const [name, catalogue] of Object.entries(catalogues)) {
    const missing = wanted.filter((key) => !Object.hasOwn(catalogue, key));
    assert.deepEqual(missing, [], `${name} is missing: ${missing.join(", ")}`);
  }
});

test("no user-facing English is left hardcoded in the HUD", () => {
  // The narrow, checkable form of the rule: no string literal handed to
  // `textContent`, `title` or `aria-label` outside a `t()` call. Anything the
  // player reads has to come through the catalogue.
  const source = readFileSync(join(repoRoot, "client", "ui", "hud.js"), "utf8");
  const offenders = [...source.matchAll(/(?:textContent|\.title)\s*=\s*"([^"]+)"/g)]
    .map((m) => m[1])
    .filter((text) => /[a-z]{3}/.test(text));
  assert.deepEqual(offenders, [], `hardcoded strings in hud.js: ${offenders.join(", ")}`);
});

// --- pings (X3b) -------------------------------------------------------------

test("two pings in two places are two alerts, because a place is the information", () => {
  // Every other kind COLLAPSES — "fifty-nine copies are not information" — and
  // for a ping that rule is exactly wrong: the second one is somewhere else,
  // and merging them would leave the player a camera jump to a tile nobody
  // pointed at.
  const alerts = createAlerts();
  pushAlerts(alerts, [
    { kind: "ping", actor: 1, x: 3, z: 4, message: "look" },
    { kind: "ping", actor: 2, x: 30, z: 40, message: "help" },
  ], 10);
  const pings = alerts.items.filter((a) => a.kind === "ping");
  assert.equal(pings.length, 2, `${pings.length} alerts for two pings`);
  assert.deepEqual(pings.map((p) => p.at), [{ x: 3, y: 4 }, { x: 30, y: 40 }]);
  assert.deepEqual(pings.map((p) => p.by), [1, 2]);
  // The message is carried as a KEY: the model does not read the catalogue, the
  // same rule `disasterKey` follows.
  assert.deepEqual(pings.map((p) => p.messageKey), ["ping.look", "ping.help"]);
  assert.ok(pings.every((p) => p.count === 1), "a ping was collapsed into another");
});

test("the same place pinged twice is still two, and an ordinary alert still collapses", () => {
  // Deliberately not deduplicated by position either: pinging the same corner
  // twice is somebody saying it twice, and the list expires on its own clock.
  // The point of this test is the CONTRAST — the next assertion is what every
  // other kind does.
  const alerts = createAlerts();
  pushAlerts(alerts, [
    { kind: "ping", actor: 1, x: 3, z: 4, message: "look" },
    { kind: "ping", actor: 1, x: 3, z: 4, message: "look" },
  ], 10);
  assert.equal(alerts.items.filter((a) => a.kind === "ping").length, 2);

  const ordinary = createAlerts();
  pushAlerts(ordinary, [{ kind: "wrecked" }, { kind: "wrecked" }, { kind: "wrecked" }], 10);
  const wrecked = ordinary.items.filter((a) => a.kind === "wrecked");
  assert.equal(wrecked.length, 1, "the collapsing rule changed for everything else too");
  assert.equal(wrecked[0].count, 3);
});

// --- whose is this? (X3b) ----------------------------------------------------

test("the inspector says whose ground it is, and only when that is a question", () => {
  // `inspect()` has carried `owner` since the inspector was written and
  // **nothing has ever shown it** — a field read into a report and dropped,
  // which is the shape of every dead field this project keeps finding. X3b asks
  // for "per-seat gates, ranks and city halls shown as whose they are".
  //
  // Only when there is more than one seat, because "whose is this?" is not a
  // question in a city with one answer: a row reading "Ada" on every tile of a
  // singleplayer game is noise, and noise in an inspector is what teaches a
  // player to stop reading it.
  const alone = cityWith(["Ada"]);
  assert.equal(ownerLine(alone.state, { owner: 1 }), undefined,
    "a single-seat city is told whose its own ground is");

  const shared = cityWith(["Ada", "Grace"]);
  assert.deepEqual(ownerLine(shared.state, { owner: 2 }), { seat: 2, name: "Grace" });
  assert.deepEqual(ownerLine(shared.state, { owner: 1 }), { seat: 1, name: "Ada" });

  // Nature and the commons are not seats, and naming them would promise a
  // player somebody to talk to.
  assert.equal(ownerLine(shared.state, { owner: 0 }), undefined, "nature was named as an owner");
  assert.equal(ownerLine(shared.state, { owner: 255 }), undefined, "the commons was named as an owner");
  assert.equal(ownerLine(shared.state, {}), undefined);

  // A building's owner wins over the ground's: a seat may build on the
  // commons, and what the player is asking about is the thing they clicked.
  assert.deepEqual(ownerLine(shared.state, { owner: 255, building: { owner: 2 } }),
    { seat: 2, name: "Grace" });
});

// --- X6: a resync is news, and it does not come from the reducer -------------

test("the alert list can carry news the ENGINE did not produce (X6)", () => {
  // `session.js` has counted desyncs and asked the transport to resync since
  // X1c, and the screen has said nothing about either. A room re-sending the
  // whole city is the most alarming thing that can happen to a player's
  // session and the only trace of it was a `console.error`.
  //
  // It is not an engine event and must not become one: the reducer is
  // deterministic and every client runs it, while a resync happens to ONE
  // client on one socket. So the alert list grows a second source, and
  // `CLIENT_KINDS` is the list of what the page may raise itself — which is
  // also what stops `test/omissions.test.js`'s orphan check from calling it a
  // translation nobody will read.
  assert.ok(CLIENT_KINDS.includes("resynced"), "a resync has no alert kind");
  assert.ok(alertKinds().includes("resynced"), "the alert table has no row for it");

  const alerts = createAlerts();
  pushAlerts(alerts, [{ kind: "resynced" }], 120);
  const shown = visibleAlerts(alerts, 120);
  assert.equal(shown.length, 1, "the resync raised no alert");
  assert.equal(shown[0].textKey, "status.resynced");
  assert.equal(shown[0].severity, SEVERITY.WARNING,
    "a room re-sending the city is not an aside");

  // And it collapses, because a client that is resyncing repeatedly is one
  // story and not fifty.
  pushAlerts(alerts, [{ kind: "resynced" }, { kind: "resynced" }], 121);
  assert.equal(visibleAlerts(alerts, 121).length, 1, "three resyncs are three rows");
  assert.equal(visibleAlerts(alerts, 121)[0].count, 3);
});

test("every client-raised kind is actually raised somewhere in the client (X6)", () => {
  // The same rule the engine's events get: a kind nobody produces is a
  // translation nobody will read. The page is the producer here, so the page
  // is where to look.
  const sources = ["game.js", "session.js", "ui/hud.js"]
    .map((f) => readFileSync(join(root, "client", f), "utf8")).join("\n");
  for (const kind of CLIENT_KINDS) {
    assert.ok(sources.includes(`"${kind}"`), `nothing in the client raises ${kind}`);
  }
});

// --- CG28: the arrow that went flat at the first mouse move -----------------

test("the trend baseline is the tick BEFORE this one (CG28)", () => {
  // `topBar` compares the treasury with `previous.lastTreasury`, and the HUD
  // set that to the CURRENT treasury straight after drawing: the arrow was
  // right for the instant of the tick and a dash from the next `refresh()` on
  // — and `refresh()` runs on every tool, view and camera change, on a resync,
  // on a load, and since CG29 on every command's own answer. The arrow beside
  // the money was a dash for all but a few frames a second.
  //
  // Two values, not one. The baseline a refresh reads is the OLDER of them.
  let memory = {};
  memory = advanceTrend(memory, 1000);          // the first tick a session sees
  assert.equal(memory.lastTreasury, undefined, "a session's first tick has nothing to compare with");
  assert.equal(memory.atLastTick, 1000);

  memory = advanceTrend(memory, 1200);          // the city earned 200
  assert.equal(memory.lastTreasury, 1000, "the baseline is not the tick before");
  assert.equal(memory.atLastTick, 1200);

  memory = advanceTrend(memory, 900);
  assert.equal(memory.lastTreasury, 1200);
});

test("so the arrow says the same thing until the next tick (CG28)", () => {
  // The symptom, stated as the sequence that produced it: tick, draw, draw,
  // draw. Every draw between two ticks must read the same direction.
  const state = blank();
  state.players[0].treasury = 1200;
  let memory = advanceTrend(advanceTrend({}, 1000), 1200);
  const first = topBar(state, 1, memory);
  assert.equal(first.trend, 1, "the tick that earned 200 drew no arrow");
  // Three more refreshes with nothing happening in between — a tool change, a
  // camera move, a command's own answer.
  for (let i = 0; i < 3; i += 1) {
    assert.equal(topBar(state, 1, memory).trend, 1, `refresh ${i + 1} lost the arrow`);
  }
  // And the next tick moves it along rather than forgetting it.
  memory = advanceTrend(memory, 1200);
  assert.equal(topBar(state, 1, memory).trend, 0, "a tick that changed nothing still drew an arrow");
});
