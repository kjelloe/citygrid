// Saves. The round trip must be exact: a reloaded city is the same city, or
// the save system is worse than useless because the difference is invisible
// until much later.

import test from "node:test";
import assert from "node:assert/strict";
import { createState, hashState } from "../engine/state.js";
import { defaultOptions } from "../engine/options.js";
import { generateWorld } from "../engine/worldgen.js";
import { apply } from "../engine/reducer.js";
import "../engine/build-commands.js";
import "../engine/development.js";
import "../engine/utilities.js";
import "../engine/economy.js";
import { toSave, fromSave, encodeLayer, decodeLayer, saveSize, registerMigration } from "../engine/save.js";
import { SAVE_VERSION } from "../shared/protocol.js";
import { CMD_JOIN, CMD_TICK, CMD_PLACE_ROAD, CMD_PAINT_ZONE, CMD_PLACE_WIRE, CMD_PLACE_PIPE, CMD_PLACE_BUILDING } from "../engine/commands.js";
import { tileAt, encodeRuns } from "../shared/grid.js";
import { ZONE_RESIDENTIAL, FLAG_RUINED } from "../engine/constants.js";
import { markDerelict, derelictSince } from "../engine/requests.js";
import { u8 } from "../shared/arrays.js";

function livedInCity() {
  const world = generateWorld(defaultOptions({ seed: 44, width: 32, height: 32, seats: 2 }));
  assert.ok(world.ok, world.reason);
  const state = world.state;
  apply(state, { type: CMD_JOIN, actor: 1, seat: 1, name: "Ada" });
  apply(state, { type: CMD_JOIN, actor: 2, seat: 2, name: "Bo" });
  const road = [];
  for (let x = 4; x < 20; x += 1) road.push(tileAt(32, x, 10));
  apply(state, { type: CMD_PLACE_ROAD, actor: 1, runs: encodeRuns(road) });
  // Nothing develops where nothing can be supplied, so the fixture needs
  // utilities as well as tarmac.
  state.players[0].treasury = 500000;
  apply(state, { type: CMD_PLACE_WIRE, actor: 1, runs: encodeRuns(road) });
  apply(state, { type: CMD_PLACE_PIPE, actor: 1, runs: encodeRuns(road) });
  apply(state, { type: CMD_PLACE_BUILDING, actor: 1, def: "coalPlant", x: 21, y: 9 });
  apply(state, { type: CMD_PLACE_BUILDING, actor: 1, def: "groundwaterPump", x: 21, y: 13 });
  const spine = [];
  for (let y = 9; y <= 14; y += 1) spine.push(tileAt(32, 20, y));
  apply(state, { type: CMD_PLACE_WIRE, actor: 1, runs: encodeRuns(spine) });
  apply(state, { type: CMD_PLACE_PIPE, actor: 1, runs: encodeRuns(spine) });
  const zone = [];
  for (let x = 4; x < 20; x += 1) zone.push(tileAt(32, x, 9));
  apply(state, { type: CMD_PAINT_ZONE, actor: 1, runs: encodeRuns(zone), zone: ZONE_RESIDENTIAL });
  for (let i = 0; i < 400; i += 1) apply(state, { type: CMD_TICK });
  return state;
}

test("run-length coding round-trips a layer exactly", () => {
  const source = u8(100);
  for (let i = 0; i < 100; i += 1) source[i] = i < 40 ? 1 : i < 90 ? 7 : 3;
  const target = u8(100);
  assert.equal(decodeLayer(encodeLayer(source), target), 100);
  assert.deepEqual([...target], [...source]);
});

test("run-length coding handles the degenerate shapes", () => {
  assert.deepEqual(encodeLayer(u8(0)), []);
  const single = u8(1);
  single[0] = 5;
  assert.deepEqual(encodeLayer(single), [5, 1]);
  const alternating = u8(4);
  alternating.set([1, 2, 1, 2]);
  assert.deepEqual(encodeLayer(alternating), [1, 1, 2, 1, 1, 1, 2, 1]);
});

test("a lived-in city survives the round trip byte for byte", () => {
  const state = livedInCity();
  const before = hashState(state);
  assert.ok(state.buildings.length > 0, "the fixture should have grown something");

  const loaded = fromSave(JSON.parse(JSON.stringify(toSave(state))));
  assert.ok(loaded.ok, loaded.reason);
  assert.equal(hashState(loaded.state), before);
});

test("a reloaded city continues identically", () => {
  // The real test of a save is not that it loads — it is that the future is
  // the same afterwards.
  const state = livedInCity();
  const loaded = fromSave(toSave(state));
  assert.ok(loaded.ok, loaded.reason);
  for (let i = 0; i < 200; i += 1) {
    apply(state, { type: CMD_TICK });
    apply(loaded.state, { type: CMD_TICK });
  }
  assert.equal(hashState(loaded.state), hashState(state), "the futures diverged");
});

test("players, buildings and money all come back", () => {
  const state = livedInCity();
  const loaded = fromSave(toSave(state)).state;
  assert.equal(loaded.players.length, state.players.length);
  assert.equal(loaded.players[0].name, "Ada");
  assert.equal(loaded.players[0].treasury, state.players[0].treasury);
  assert.equal(loaded.buildings.length, state.buildings.length);
  assert.equal(loaded.population, state.population);
});

test("a tampered save is refused rather than quietly loaded", () => {
  const state = livedInCity();
  const save = toSave(state);
  save.treasury += 1000000;
  const loaded = fromSave(save);
  assert.equal(loaded.ok, false);
  assert.match(loaded.reason, /hash/);
});

test("a save from a newer build is refused with a clear reason", () => {
  const save = toSave(createState(defaultOptions({ width: 8, height: 8 })));
  save.v = SAVE_VERSION + 5;
  const loaded = fromSave(save);
  assert.equal(loaded.ok, false);
  assert.match(loaded.reason, /newer build/);
});

test("a save from an unknown older version is refused, not guessed at", () => {
  const save = toSave(createState(defaultOptions({ width: 8, height: 8 })));
  save.v = 0;
  const loaded = fromSave(save);
  assert.equal(loaded.ok, false);
  assert.match(loaded.reason, /no migration/);
});

test("a registered migration is applied", () => {
  // Proves the path works before there is anything to migrate, so the first
  // real schema change is a one-line addition rather than a design problem.
  registerMigration(0, (data) => ({ ...data, v: 1, tax: data.tax === undefined ? 7 : data.tax }));
  const state = createState(defaultOptions({ width: 8, height: 8 }));
  const save = toSave(state);
  const old = { ...save, v: 0 };
  delete old.tax;
  const loaded = fromSave(old);
  assert.ok(loaded.ok, loaded.reason);
  assert.equal(loaded.state.tax, 7);
});

test("junk is refused without throwing", () => {
  for (const junk of [undefined, "", 42, [], {}, { v: "one" }]) {
    const loaded = fromSave(junk);
    assert.equal(loaded.ok, false, `${JSON.stringify(junk)} was accepted`);
    assert.ok(typeof loaded.reason === "string");
  }
});

test("an option added since the save was written gets its default", () => {
  // Otherwise it becomes undefined, reaches the hash, and produces a subtly
  // different city from the one that was saved.
  const state = createState(defaultOptions({ width: 8, height: 8 }));
  const save = toSave(state);
  delete save.options.seasonYears;
  delete save.hash;
  const loaded = fromSave(save);
  assert.ok(loaded.ok, loaded.reason);
  assert.equal(loaded.state.options.seasonYears, 25);
});

test("a truncated tile layer is refused", () => {
  const state = createState(defaultOptions({ width: 8, height: 8 }));
  const save = toSave(state);
  save.tiles.terrain = [0, 4];
  const loaded = fromSave(save);
  assert.equal(loaded.ok, false);
  assert.match(loaded.reason, /wrong size/);
});

test("a save of a large region stays a sensible size", () => {
  // The storage budget: a persistent room checkpoints yearly, so a save that
  // is megabytes would make room history unaffordable.
  const world = generateWorld(defaultOptions({ seed: 9, width: 128, height: 128, seats: 16 }));
  assert.ok(world.ok, world.reason);
  const size = saveSize(toSave(world.state));
  assert.ok(size < 400000, `a fresh 128x128 save is ${size} bytes`);
});

test("a save from before the rail layer loads, and loses only its checksum", () => {
  // T2 appended a tile layer, so a version-1 save's `hash` was taken over a
  // field list that no longer exists. The migration drops it rather than
  // recomputing a digest that would prove nothing about the old bytes.
  const state = livedInCity();
  const save = toSave(state);
  assert.equal(save.v, SAVE_VERSION);

  const old = { ...save, v: 1, hash: "a-digest-from-a-build-without-rail" };
  delete old.tiles.rail;
  const loaded = fromSave(old);
  assert.equal(loaded.ok, true, loaded.reason);
  assert.equal(loaded.state.tiles.rail.length, state.tiles.rail.length);
  for (const value of loaded.state.tiles.rail) assert.equal(value, 0, "rail appeared from nowhere");
  // And the version it came back as is this build's, so it is saved with a
  // checksum from here on.
  assert.equal(toSave(loaded.state).v, SAVE_VERSION);
});

test("the ruins and their clocks round-trip", () => {
  // X3c put a list in state, so the save has a fifth shape to carry.
  const state = livedInCity();
  state.tiles.flags[tileAt(32, 6, 9)] |= FLAG_RUINED;
  markDerelict(state, tileAt(32, 6, 9));
  state.tiles.flags[tileAt(32, 7, 9)] |= FLAG_RUINED;
  markDerelict(state, tileAt(32, 7, 9));

  const loaded = fromSave(toSave(state));
  assert.equal(loaded.ok, true, loaded.reason);
  assert.deepEqual(loaded.state.derelicts, state.derelicts);
  assert.equal(loaded.hash, hashState(state), "the clocks are not in the hash");
});

test("a save from before the derelict clock starts its ruins at the tick it loads", () => {
  // The honest default (X3c): a version-4 save has ruins and no record of how
  // long they have stood, so a neighbour waits the full `derelictYears` from
  // here rather than inheriting a right nobody can prove.
  const state = livedInCity();
  const index = tileAt(32, 8, 9);
  state.tiles.flags[index] |= FLAG_RUINED;
  const save = toSave(state);
  const old = { ...save, v: 4, hash: "a-digest-from-a-build-without-the-clock" };
  delete old.derelicts;

  const loaded = fromSave(old);
  assert.equal(loaded.ok, true, loaded.reason);
  assert.deepEqual(loaded.state.derelicts, [{ tile: index, sinceTick: loaded.state.tick }]);
  assert.equal(derelictSince(loaded.state, index), loaded.state.tick,
    "a migrated ruin has no clock, so it could never be cleared by a neighbour");
  assert.equal(toSave(loaded.state).v, SAVE_VERSION);
});

test("a version 7 save naming a shared treasury loads as an equal split (A142)", () => {
  // Era 31 measured the two as the same arithmetic — +416 across a whole region
  // over 200 games, which is the rounding remainder — so this is a rename and
  // not a rule change, and the city a player comes back to is the city they
  // left. `splitRule` is set explicitly rather than left to the default,
  // because a save from before era 31 never had one and the default of a LATER
  // build is not what it was playing.
  const state = createState(defaultOptions({ width: 16, height: 16, seats: 2 }));
  const old = toSave(state);
  old.v = 7;
  old.options = { ...old.options, treasury: "shared" };
  delete old.options.splitRule;
  delete old.hash;

  const back = fromSave(old);
  assert.equal(back.ok, true, back.reason);
  assert.equal(back.state.options.treasury, "split");
  assert.equal(back.state.options.splitRule, "equal");
});

test("a version 7 save that was already split is left alone (A142)", () => {
  const state = createState(defaultOptions({ width: 16, height: 16, seats: 2 }));
  const old = toSave(state);
  old.v = 7;
  old.options = { ...old.options, treasury: "split", splitRule: "population" };
  delete old.hash;
  const back = fromSave(old);
  assert.equal(back.ok, true, back.reason);
  assert.equal(back.state.options.splitRule, "population",
    "the migration overwrote a rule the save had chosen");
});

// --- CG65: a city whose own name made its save unloadable -------------------

test("a city named at the cap loads from its own save (CG65)", () => {
  // **The audit's repro.** `sanitiseText` trimmed and THEN cut at 24 bytes, so
  // a cut that landed on a space left the trailing space in the name — and
  // `fromSave` rebuilds the options through `defaultOptions`, which sanitises
  // again, trims again, and hands `createState` a different name. The name is
  // hashed state, so the city's own save was refused as "save does not match
  // its own hash": the slot, the export, the import, `create {save}` and the
  // autosave that Continue offers, all of them, for a city called "The Great
  // Metropolis of X".
  //
  // Driven through `generateWorld` rather than `createState` because that is
  // the audit's own line, and because a world with a region in it is the thing
  // a player actually saves.
  for (const wanted of ["The Great Metropolis of X", "A B C D E F G H I J K L M",
    "Ålesund Åsgårdstrand Åsane", "Portmeirion-by-the-Sea Town"]) {
    const world = generateWorld(defaultOptions({ seed: 5, width: 32, height: 32, cityName: wanted }));
    assert.ok(world.ok, world.reason);
    const state = world.state;
    const name = state.options.cityName;
    assert.equal(name, name.trim(), `the city was founded as "${name}"`);

    const back = fromSave(toSave(state));
    assert.equal(back.ok, true, `"${wanted}" → ${back.reason}`);
    assert.equal(back.state.options.cityName, name, "the name changed on the way back");
    assert.equal(hashState(back.state), hashState(state),
      `"${wanted}" is a different city after a round trip`);
  }
});

test("and the name it kept is still the name, not an empty string (CG65)", () => {
  // The fix that would pass the row above and ruin the feature: cut harder.
  const world = generateWorld(defaultOptions({
    seed: 5, width: 32, height: 32, cityName: "The Great Metropolis of X",
  }));
  assert.ok(world.ok, world.reason);
  assert.equal(world.state.options.cityName, "The Great Metropolis of");
});
