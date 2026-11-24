// Client-side saving: slots, autosave policy, export/import.
//
// `engine/save.js` already turns a state into a plain object and back, verified
// against the state hash. What is here is the half the browser owns: which slot
// a save goes in, when an autosave is worth taking, and what an exported file
// looks like — all pure, so IndexedDB is the only untested part and it is a
// dozen lines of `put` and `get`.
//
// The failures worth guarding: an autosave that fires every tick and jams the
// main thread, a slot list sorted by insertion rather than by time so the
// player's newest city is at the bottom, an import that trusts a file, and a
// "save" that silently drops a field because nobody updated the projection.

import test from "node:test";
import assert from "node:assert/strict";
import {
  shouldAutosave, shouldAutosaveOnLeaving, autosaveIsThisCity, slotSummary, sortSlots,
  packExport, unpackImport, slotLabel, SLOTS, cityFileStem,
} from "../client/storage/saves.js";
import { toSave, fromSave } from "../engine/save.js";
import { hashState } from "../engine/state.js";
import { createState } from "../engine/state.js";
import { defaultOptions } from "../engine/options.js";
import { apply } from "../engine/reducer.js";
import { CMD_JOIN, CMD_TICK } from "../engine/commands.js";
import "../engine/build-commands.js";
import "../engine/development.js";
import "../engine/utilities.js";
import "../engine/economy.js";
import "../engine/civic.js";
import "../engine/fire.js";
import "../engine/disasters.js";
import "../engine/traffic.js";
import "../engine/history.js";
import "../engine/requests.js";

function city(ticks = 40) {
  const state = createState(defaultOptions({ seed: 11, width: 16, height: 16, seats: 1 }));
  apply(state, { type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  for (let i = 0; i < ticks; i += 1) apply(state, { type: CMD_TICK });
  return state;
}

// --- autosave policy --------------------------------------------------------

test("autosave fires on its interval and not on every tick", () => {
  // Serialising a 128x128 region on every tick would stall the frame that the
  // renderer is in the middle of. The interval is in TICKS rather than
  // milliseconds so a paused game never autosaves and a fast game does not
  // autosave four times as often for the same amount of play.
  assert.equal(shouldAutosave(1, 0), false);
  assert.equal(shouldAutosave(143, 0), false);
  assert.equal(shouldAutosave(144, 0), true, "a game year later, yes");
  assert.equal(shouldAutosave(145, 144), false);
});

test("leaving the page autosaves whatever the clock says (CG68b)", () => {
  // The promise in `specs/plan.md` §2.7 since the plan was written, with no
  // listener behind it for the whole project: the interval is a game YEAR, and
  // CG68 made a session's first autosave wait that long on purpose — so the tab
  // closed inside that year took everything the player did in it.
  //
  // A departure asks a different question from the clock's: not "has a year
  // passed" but "has anything happened since the last autosave".
  assert.equal(shouldAutosaveOnLeaving(1, 0), true, "a tick of play is worth keeping");
  assert.equal(shouldAutosaveOnLeaving(143, 0), true, "and so is most of a year");
  assert.equal(shouldAutosaveOnLeaving(0, 0), false, "nothing has happened yet");
  assert.equal(shouldAutosaveOnLeaving(144, 144), false, "the clock has just written one");
  // A resync can move the tick backwards (`shouldAutosave` has the same
  // branch): a city that is not the one we autosaved is worth autosaving.
  assert.equal(shouldAutosaveOnLeaving(100, 200), true, "a city at an earlier tick is a new city");
});

test("and CG68's rule still holds at the door (CG68b)", () => {
  // The whole of CG68 in one line: **no baseline means wait, not write.** A
  // city just started or just loaded and then hidden must write nothing, or
  // hiding the tab does exactly what CG68 fixed — takes the city the player
  // chose to keep and puts an empty one in its place.
  assert.equal(shouldAutosaveOnLeaving(0, undefined), false);
  assert.equal(shouldAutosaveOnLeaving(5000, undefined), false,
    "a long-played city with no baseline is a session that has not set one yet");
});

test("a departure never takes another city's autosave slot (CG68b)", () => {
  // **The gate caught this one, not the test.** The first cut of the departure
  // autosave asked "has anything happened" and wrote — and `save_smoke`'s CG68
  // arm read `autosave at 402 → 11`: a fresh city, hidden after seven ticks,
  // had replaced a four-hundred-tick city with eleven ticks of nothing. That is
  // CG68 re-opened at the door, and the risk is not symmetric: losing a long
  // city is a disaster, losing one you poked at for thirty seconds is not.
  const city = { options: { seed: 1003 }, width: 64, tick: 11 };
  assert.equal(autosaveIsThisCity(undefined, city), true, "an empty slot is anybody's");
  assert.equal(autosaveIsThisCity({ seed: 1003, size: 64, tick: 402 }, city), false,
    "a longer game of the same city is not ours to overwrite");
  assert.equal(autosaveIsThisCity({ seed: 1003, size: 64, tick: 11 }, city), true,
    "our own record, at the tick we last wrote it");
  assert.equal(autosaveIsThisCity({ seed: 1003, size: 64, tick: 5 }, city), true,
    "our own record, from earlier in this session");
  assert.equal(autosaveIsThisCity({ seed: 77, size: 64, tick: 5 }, city), false,
    "another seed is another city");
  assert.equal(autosaveIsThisCity({ seed: 1003, size: 96, tick: 5 }, city), false,
    "the same seed at another size is another city");
});

test("a session with no baseline does not autosave at all (CG68)", () => {
  // **It used to return `true`**, and `client/game.js` started every session
  // with `lastAutosaveTick` undefined — so the first change of a session
  // overwrote the autosave slot at once. "Start this city" replaced the city
  // you were playing with an empty new one at its first tick, and Continue
  // then offered that empty city; a Continue, a Load and an Import each did it
  // again at their next tick. The comment on the slot says it holds the game
  // you were playing.
  //
  // So "I have no baseline" is not a reason to write: it is a reason to wait
  // for one. The caller sets the baseline when the session opens, which makes
  // the FIRST autosave of a session land a game year into it, like every other
  // one.
  assert.equal(shouldAutosave(0, undefined), false);
  assert.equal(shouldAutosave(5000, undefined), false,
    "a session that has not set its baseline overwrote the previous city");
});

test("the baseline is a tick, not a flag, so a session starts its own year (CG68)", () => {
  // A session that opens on a city at tick 5,000 — a Continue, a load, a room
  // mid-game — gets its first autosave at 5,144 and not at 5,001.
  assert.equal(shouldAutosave(5001, 5000), false);
  assert.equal(shouldAutosave(5143, 5000), false);
  assert.equal(shouldAutosave(5144, 5000), true);
});

test("autosave never fires backwards after a load", () => {
  // Loading an older save moves the tick BACKWARDS. A naive `tick - last >=
  // interval` is false forever after that, and the player's autosave silently
  // stops for the rest of the session.
  assert.equal(shouldAutosave(10, 5000), true, "a tick before the last save means a new game or a load");
});

// --- slots ------------------------------------------------------------------

test("there are three manual slots and one autosave slot", () => {
  assert.equal(SLOTS.manual.length, 3);
  assert.ok(SLOTS.auto, "an autosave that overwrites a manual slot would be a betrayal");
  assert.equal(SLOTS.manual.includes(SLOTS.auto), false);
});

test("a slot summary says enough to choose between two cities", () => {
  const state = city(200);
  const summary = slotSummary(state, "auto", 1700000000000);
  assert.equal(summary.slot, "auto");
  assert.equal(summary.tick, state.tick);
  assert.ok(summary.year >= 1);
  assert.equal(summary.population, state.population);
  assert.equal(summary.size, 16);
  assert.ok(summary.savedAt > 0, "a save with no timestamp cannot be sorted");
});

test("slots sort newest first, and empty slots sink", () => {
  const sorted = sortSlots([
    { slot: "a", savedAt: 100 },
    { slot: "b", savedAt: undefined },
    { slot: "c", savedAt: 300 },
  ]);
  assert.deepEqual(sorted.map((s) => s.slot), ["c", "a", "b"]);
});

// --- export / import --------------------------------------------------------

test("an exported save round-trips to the same city, hash for hash", () => {
  // The state hash is the contract (CLAUDE.md). If a save round-trips to a
  // different hash it is not a save, it is a similar-looking city.
  const state = city(120);
  const before = hashState(state);
  const text = packExport(toSave(state));
  const parsed = unpackImport(text);
  assert.equal(parsed.ok, true, parsed.reason);
  const restored = fromSave(parsed.data);
  assert.equal(restored.ok, true, restored.reason);
  assert.equal(hashState(restored.state), before, "the round trip changed the city");
});

test("an export names itself so a file on disk is identifiable", () => {
  const state = city(50);
  const text = packExport(toSave(state));
  const parsed = JSON.parse(text);
  assert.equal(parsed.game, "citygrid");
  assert.ok(parsed.v >= 1, "an export with no version cannot be migrated later");
  assert.ok(parsed.save, "the save itself must be in there");
});

test("import refuses rubbish rather than half-loading it", () => {
  // A partially applied import leaves the player in a city that is neither the
  // one they had nor the one they asked for.
  for (const bad of ["", "{", "null", "[]", '{"game":"othergame","v":1,"save":{}}', '{"game":"citygrid"}']) {
    const parsed = unpackImport(bad);
    assert.equal(parsed.ok, false, `accepted ${JSON.stringify(bad)}`);
    assert.ok(parsed.reason, "a refusal must say why");
  }
});

test("import refuses a save from a future version", () => {
  const state = city(10);
  const save = toSave(state);
  save.v = 9999;
  const parsed = unpackImport(packExport(save));
  // Packing does not validate; loading does. The refusal must come before any
  // state is built, not from a crash halfway through.
  if (parsed.ok) {
    const restored = fromSave(parsed.data);
    assert.equal(restored.ok, false, "a newer save must be refused, not guessed at");
  }
});

test("a save carries the nested records that reach the hash", () => {
  // The five-places rule (CLAUDE.md): new nested state touches copyState, both
  // hash functions, the migration and the snapshot projection. This test used
  // to pass with all three of these at their DEFAULTS, which is exactly how
  // disaster, traffic and quests reached the hash without reaching the save —
  // the MVP acceptance script caught it instead, three slices later.
  //
  // So: set every nested record to something that is NOT its default first.
  const state = city(80);
  state.disaster.kind = 3;
  state.disaster.phase = 2;
  state.disaster.x = 7;
  state.disaster.radius = 5;
  state.traffic.commuters = 123;
  state.traffic.congested = 45;
  state.quests.completed.push("first-road");
  state.quests.active.push({ id: "first-zone", startedTick: 12, choice: -1 });
  state.quests.vars.push({ name: "lean", value: 2 });

  const before = hashState(state);
  const restored = fromSave(toSave(state));
  assert.equal(restored.ok, true, restored.reason);
  assert.equal(hashState(restored.state), before, "a nested record did not survive the save");
  assert.deepEqual(restored.state.quests.completed, ["first-road"]);
  assert.equal(restored.state.disaster.kind, 3);
  assert.equal(restored.state.traffic.commuters, 123);
});

test("a save survives a field being added to the projection", () => {
  // The five-places rule (CLAUDE.md): new nested state touches copyState, both
  // hash functions, the migration and the snapshot projection. This test is the
  // tripwire for the one everybody forgets — the save.
  const state = city(80);
  const save = toSave(state);
  const restored = fromSave(save);
  assert.equal(restored.ok, true, restored.reason);
  for (const key of ["tick", "population", "treasury", "tax"]) {
    assert.equal(restored.state[key], state[key], `${key} did not survive the save`);
  }
  assert.equal(restored.state.buildings.length, state.buildings.length);
  assert.equal(hashState(restored.state), hashState(state));
});

// --- CG67: a slot's NAME, and one rule for it -------------------------------

test("a slot's name is the one on its own button (CG67)", () => {
  // The status line said `Saved to slot1` and `Loaded autosave` where the
  // buttons say `Slot 1` and `Auto`: the key the code files a save under was
  // handed to the player as the name of the place it went. Two readers — the
  // drawer's buttons and the status line — so the rule is here and neither of
  // them has one of its own.
  assert.deepEqual(slotLabel("slot1"), { key: "hud.slot.numbered", params: { number: "1" } });
  assert.deepEqual(slotLabel("slot3"), { key: "hud.slot.numbered", params: { number: "3" } });
  assert.deepEqual(slotLabel(SLOTS.auto), { key: "hud.slot.auto", params: {} });
});

test("every slot the game has is a slot the label rule can name (CG67)", () => {
  // The list and the namer in one test, so a fourth slot cannot arrive without
  // a word for it: `slot4` would be named by the rule, and `scratch` would not.
  for (const slot of [...SLOTS.manual, SLOTS.auto]) {
    const label = slotLabel(slot);
    assert.ok(label.key.startsWith("hud.slot."), `${slot} has no name: ${label.key}`);
    if (label.key === "hud.slot.numbered") {
      assert.match(label.params.number, /^[0-9]+$/, `${slot} numbered itself "${label.params.number}"`);
    }
  }
});

// --- CG74: a file a player can tell apart ------------------------------------

test("a saved file is named after the city (CG74)", () => {
  // `savePhoto` read `state.cityName`, which does not exist — the name is in
  // `state.options.cityName` — so every picture was `city-<tick>.png` whatever
  // the place was called.
  assert.equal(cityFileStem({ options: { cityName: "Alder Bay" }, tick: 2880 }), "alder-bay-2880");
  assert.equal(cityFileStem({ options: { cityName: "Alder Bay" }, tick: 2880 }, { prefix: "citygrid-" }),
    "citygrid-alder-bay-2880");
});

test("and a city with no name still gets a file name (CG74)", () => {
  // A city booted straight from a URL has no name at all, and a file called
  // "-2880.png" is worse than one called "city".
  assert.equal(cityFileStem({ options: {}, tick: 2880 }), "city-2880");
  assert.equal(cityFileStem({ tick: 7 }), "city-7");
  assert.equal(cityFileStem({ options: { cityName: "" }, tick: 7 }), "city-7");
});

test("and a name full of punctuation cannot escape into the file system (CG74)", () => {
  // Player-authored text: capped and sanitised in hashed state already, and
  // this is the other half of that promise (CLAUDE.md's multiplayer
  // invariants). No slashes, no dots, no runs of dashes, no leading dash.
  const stem = cityPathSafe("../../etc/passwd");
  assert.ok(!stem.includes("/") && !stem.includes("."), stem);
  assert.ok(!stem.startsWith("-") && !stem.endsWith("-"), stem);
  assert.equal(cityPathSafe("Ålesund"), "lesund-3", "a non-ASCII letter is dropped, not kept raw");
  assert.equal(cityPathSafe("a    b"), "a-b-3", "a run of spaces is one dash");
});

function cityPathSafe(name) {
  return cityFileStem({ options: { cityName: name }, tick: 3 });
}
