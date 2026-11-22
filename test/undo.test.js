// Undo belongs to the city, not to the process (CG1, fastengine's audit).
//
// `engine/build-commands.js` kept the last undoable action in a module global —
// `var LAST = {}` — which one server process shares between all 64 rooms it can
// host. The audit reproduced the consequence with two rooms on one local
// server: **an undo in room B replayed room A's road in room B.** It was also
// lost on a restart, a resync and a late join, so a seat that came back
// disagreed with the room about what undo does, which is a desync for browser
// clients too.
//
// The record is hashed state now: one per seat, in `state.undo`, saved and
// migrated. What this file holds is the two things the audit asked for and the
// bound that makes it affordable.

import test from "node:test";
import assert from "node:assert/strict";
import { createRoom } from "../server/room.js";
import { apply } from "../engine/reducer.js";
import { generateWorld } from "../engine/worldgen.js";
import { defaultOptions } from "../engine/options.js";
import { toSave, fromSave } from "../engine/save.js";
import { hashState } from "../engine/state.js";
import {
  CMD_JOIN, CMD_PLACE_ROAD, CMD_UNDO, CMD_PAINT_ZONE, CMD_DEZONE, CMD_PLACE_BUILDING,
  CMD_REQUEST_DEMOLITION, CMD_RESOLVE_REQUEST,
} from "../engine/commands.js";
import { ZONE_RESIDENTIAL } from "../engine/constants.js";
import { encodeRuns, decodeRuns } from "../shared/grid.js";
import { RESULT, LIMITS, SAVE_VERSION } from "../shared/protocol.js";
import { loadSystems } from "../tools/fixtures.mjs";

await loadSystems();

const OPTIONS = { seed: 1003, width: 48, height: 48, seats: 2 };

/** A city with one seat in it and money to spend. */
function city(seed = OPTIONS.seed) {
  const world = generateWorld(defaultOptions({ ...OPTIONS, seed }));
  assert.equal(world.ok, true, world.reason);
  const state = world.state;
  apply(state, { type: CMD_JOIN, actor: 1, seat: 1, name: "One" });
  state.players.find((p) => p.seat === 1).treasury = 900000;
  return state;
}

/** Dry ground for a road of `length` tiles, asked of the city rather than
 * remembered: three of the first four coordinates on this seed are water. */
function road(state, actor, length = 6) {
  for (let z = 6; z < state.height - 3; z += 1) {
    for (let x = 3; x + length < state.width - 3; x += 1) {
      const cells = Array.from({ length }, (unused, i) => z * state.width + x + i);
      const clear = cells.every((i) => state.tiles.terrain[i] !== 3 && state.tiles.terrain[i] !== 4
        && state.tiles.road[i] === 0 && state.tiles.buildingId[i] === 0);
      if (clear) return { type: CMD_PLACE_ROAD, actor, runs: encodeRuns(cells) };
    }
  }
  throw new Error("no dry ground on this map");
}

const roadTiles = (state) => state.tiles.road.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);

const zonedTiles = (state) => state.tiles.zone.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);

/** Paints a zoning stroke the city ACCEPTS, asked of the city rather than
 * predicted: zoning refuses a slope over `development.maxZoneSlope`, so the
 * candidate is tried and the next one taken if it is refused. */
function paint(state, actor, length = 4) {
  for (let z = 6; z < state.height - 3; z += 1) {
    for (let x = 3; x + length < state.width - 3; x += 1) {
      const cells = Array.from({ length }, (unused, i) => z * state.width + x + i);
      const clear = cells.every((i) => state.tiles.terrain[i] !== 3 && state.tiles.terrain[i] !== 4
        && state.tiles.road[i] === 0 && state.tiles.zone[i] === 0 && state.tiles.buildingId[i] === 0);
      if (!clear) continue;
      const command = { type: CMD_PAINT_ZONE, actor, zone: ZONE_RESIDENTIAL, runs: encodeRuns(cells) };
      if (apply(state, command).result === RESULT.OK) return cells;
    }
  }
  throw new Error("nowhere to zone on this map");
}

/** Places a coal plant somewhere the city accepts one, for the same reason. */
function plant(state, actor) {
  for (let y = 6; y < state.height - 8; y += 1) {
    for (let x = 3; x < state.width - 8; x += 1) {
      if (apply(state, { type: CMD_PLACE_BUILDING, actor, def: "coalPlant", x, y }).result === RESULT.OK) {
        return { x, y };
      }
    }
  }
  throw new Error("nowhere to put a coal plant on this map");
}

test("two rooms in one process do not share an undo", () => {
  // The audit's first accept criterion, and the bug exactly: build in A, undo
  // in B, and B must be untouched.
  const a = createRoom({ options: OPTIONS, code: "AAA111" });
  const b = createRoom({ options: OPTIONS, code: "BBB222" });
  for (const room of [a, b]) {
    apply(room.state, { type: CMD_JOIN, actor: 1, seat: 1, name: "One" });
    room.state.players.find((p) => p.seat === 1).treasury = 900000;
  }
  const built = apply(a.state, road(a.state, 1));
  assert.equal(built.result, RESULT.OK, "the road in room A was refused");
  const beforeB = roadTiles(b.state);
  const undone = apply(b.state, { type: CMD_UNDO, actor: 1 });
  assert.equal(undone.result, RESULT.INVALID,
    "room B had something to undo, and the only build was in room A");
  assert.equal(roadTiles(b.state), beforeB, "room A's road was rewound in room B");
  // And room A can still undo its own.
  assert.equal(apply(a.state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
});

test("a city that was saved and restored agrees about what undo does", () => {
  // The audit's second: a seat that resyncs — which is a re-join from the save —
  // and then undoes must end on the room's hash. The record travelled nowhere
  // before this, so the client did nothing and the server rewound a road.
  const state = city();
  assert.equal(apply(state, road(state, 1)).result, RESULT.OK);

  const restored = fromSave(toSave(state));
  assert.equal(restored.ok, true, restored.reason);
  assert.equal(hashState(restored.state), hashState(state),
    "the save does not carry the undo record, so two clients disagree about it");

  const here = apply(state, { type: CMD_UNDO, actor: 1 });
  const there = apply(restored.state, { type: CMD_UNDO, actor: 1 });
  assert.equal(here.result, there.result, "one of them could undo and the other could not");
  assert.equal(hashState(restored.state), hashState(state),
    "the same undo on two clients left two different cities");
});

test("an undo is spent once, and a seat only undoes its own", () => {
  const state = city();
  apply(state, { type: CMD_JOIN, actor: 2, seat: 2, name: "Two" });
  state.players.find((p) => p.seat === 2).treasury = 900000;
  assert.equal(apply(state, road(state, 1)).result, RESULT.OK);
  // Seat 2 has built nothing and has nothing to undo, whatever seat 1 did.
  assert.equal(apply(state, { type: CMD_UNDO, actor: 2 }).result, RESULT.INVALID);
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  // One deep: the second undo has nothing left.
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.INVALID);
});

test("an action too big to record offers no undo, and the bound is reachable", () => {
  // The record is hashed state and a save carries it, so it cannot be
  // unbounded: `CELLS_PER_COMMAND` is 4,096 and a tile stages two to four
  // writes, which would be a quarter of a megabyte per seat in every save —
  // and CG4 is already open about saves being over the `create` cap.
  // `UNDO_WRITES` is the bound; beyond it the build stands and there is no way
  // back, which is honest and visible rather than a save nobody can host.
  //
  // **Measured, not predicted**: the block is painted and then the record is
  // read, because how many writes a tile stages is the network code's business
  // and not this test's.
  assert.ok(LIMITS.UNDO_WRITES > 0 && LIMITS.UNDO_WRITES <= LIMITS.CELLS_PER_COMMAND * 4,
    `UNDO_WRITES is ${LIMITS.UNDO_WRITES}`);
  const world = generateWorld(defaultOptions({ seed: 1003, width: 128, height: 128, seats: 2 }));
  assert.equal(world.ok, true, world.reason);
  const state = world.state;
  apply(state, { type: CMD_JOIN, actor: 1, seat: 1, name: "One" });
  state.players.find((p) => p.seat === 1).treasury = 90000000;

  // Dry ground, asked of the city rather than drawn as a square: a road command
  // is all-or-nothing, and a 40x40 block on this seed includes water, which
  // refuses the lot (the first version of this test did exactly that). The
  // tiles need not touch — a road is a bit per tile.
  const cells = [];
  for (let i = 0; i < state.tiles.terrain.length && cells.length < 1400; i += 1) {
    if (state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4) continue;   // water, rock
    if (state.tiles.road[i] !== 0 || state.tiles.buildingId[i] !== 0) continue;
    if (state.tiles.zone[i] !== 0) continue;
    cells.push(i);
  }
  assert.ok(cells.length > 1200, `only ${cells.length} tiles of dry ground`);
  const out = apply(state, { type: CMD_PLACE_ROAD, actor: 1, runs: encodeRuns(cells) });
  assert.equal(out.result, RESULT.OK, `the block was refused: ${out.result}`);
  const record = state.undo.find((r) => r.seat === 1);
  if (record === undefined) {
    // The bound did its work: nothing to undo, and the city keeps the block.
    assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.INVALID);
  } else {
    assert.ok(record.indices.length <= LIMITS.UNDO_WRITES,
      `a record of ${record.indices.length} writes was kept over a bound of ${LIMITS.UNDO_WRITES}`);
  }
  // And the bound is reachable at all, or it is decoration: 1,600 tiles stage
  // more writes than any undo record may hold.
  assert.ok(cells.length * 2 > LIMITS.UNDO_WRITES,
    `${cells.length} tiles cannot exceed a bound of ${LIMITS.UNDO_WRITES}`);
});

test("the record is one per seat, sorted, and carries no floats", () => {
  // Canonical serialisation never depends on key order (CLAUDE.md), and
  // `state.undo` is hashed, so it is a list sorted by seat with integers in it.
  const state = city();
  apply(state, { type: CMD_JOIN, actor: 2, seat: 2, name: "Two" });
  state.players.find((p) => p.seat === 2).treasury = 900000;
  assert.equal(apply(state, road(state, 2)).result, RESULT.OK);
  assert.equal(apply(state, road(state, 1)).result, RESULT.OK);
  const seats = state.undo.map((r) => r.seat);
  assert.deepEqual(seats, [...seats].sort((x, y) => x - y), "the records are not sorted by seat");
  assert.equal(new Set(seats).size, seats.length, "two records for one seat");
  for (const record of state.undo) {
    for (const value of [record.seat, record.refund, ...record.indices, ...record.layers, ...record.previous]) {
      assert.equal(Number.isInteger(value), true, `${value} is not an integer`);
    }
    assert.equal(record.indices.length, record.layers.length);
    assert.equal(record.indices.length, record.previous.length);
  }
});

// --- CG63: the record names the LAST action -------------------------------
//
// `runArea` kept `outcome.undo` for roads, wire, pipe, rail and bulldoze, and
// the two zoning commands THREW THEIRS AWAY — so a zone painted after a road
// left the road as the one undoable action, and Undo rewound the road under
// the player's feet while the zone they had just painted stayed.

test("a zone painted after a road is what undo takes back (CG63)", () => {
  const state = city();
  assert.equal(apply(state, road(state, 1)).result, RESULT.OK);
  const roads = roadTiles(state);
  const cells = paint(state, 1);
  assert.equal(zonedTiles(state), cells.length, "the zone was not painted");

  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(zonedTiles(state), 0, "the zone painted last survived its own undo");
  assert.equal(roadTiles(state), roads, "undo reached past the zone and rewound the road");
});

test("undo after a dezone puts the zone back (CG63)", () => {
  const state = city();
  const cells = paint(state, 1);
  assert.equal(apply(state, { type: CMD_DEZONE, actor: 1, runs: encodeRuns(cells) }).result, RESULT.OK);
  assert.equal(zonedTiles(state), 0, "the dezone did not clear the zone");

  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(zonedTiles(state), cells.length, "the dezone was not what undo took back");
});

test("a building placed after a road is what undo takes back (CG63, CG63b)", () => {
  // CG63 made a placement CLEAR the record, and this row asserted the
  // limitation: "nothing to take back". CG63b carries a building id in the
  // record, so the rule is now the same one the zone has — **the last action**
  // — and the row asserts that instead. A row that pins a compromise outlives
  // the compromise.
  const state = city();
  assert.equal(apply(state, road(state, 1)).result, RESULT.OK);
  const roads = roadTiles(state);
  plant(state, 1);
  assert.equal(state.buildings.length, 1, "the coal plant was not placed");
  const treasury = state.players.find((p) => p.seat === 1).treasury;

  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(state.buildings.length, 0, "undo left the building standing");
  assert.equal(roadTiles(state), roads, "undo reached past the building and rewound the road");
  assert.ok(state.players.find((p) => p.seat === 1).treasury > treasury,
    "undoing a placement did not refund it");
});

// --- CG63b: a placement is undoable -----------------------------------------
//
// CG63 made a placement CLEAR the record, because the rewind writes tile layers
// and the building is a record in `state.buildings` pushed outside the
// transaction. The honest answer then was "nothing to take back". It cost a
// building id in the record to do better, which is a field on a hashed nested
// record — `SAVE_VERSION` 10, the four places, and a fixture re-pin.

test("undo takes back a building, its ground and its money (CG63b)", () => {
  const state = city();
  const before = state.players.find((p) => p.seat === 1).treasury;
  const where = plant(state, 1);
  const spent = before - state.players.find((p) => p.seat === 1).treasury;
  assert.ok(spent > 0, "the coal plant was free");
  assert.equal(state.buildings.length, 1);

  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(state.buildings.length, 0, "the building record outlived its undo");
  const def = state.buildings.length;
  assert.equal(def, 0);
  for (let dy = 0; dy < 3; dy += 1) {
    for (let dx = 0; dx < 3; dx += 1) {
      const i = (where.y + dy) * state.width + where.x + dx;
      assert.equal(state.tiles.buildingId[i], 0, "a tile still points at the undone building");
    }
  }
  assert.equal(state.players.find((p) => p.seat === 1).treasury, before,
    "the money did not come back");
  // One deep, as ever.
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.INVALID);
});

test("a placement undone gives the zoning back (CG63b)", () => {
  // `placeBuilding` stages `zone: NONE` over its footprint, so the rewind has
  // to put the player's zoning back as well as the ground.
  const state = city();
  const cells = paint(state, 1, 4);
  assert.equal(zonedTiles(state), cells.length);
  const x = cells[0] % state.width;
  const y = Math.floor(cells[0] / state.width);
  const placed = apply(state, { type: CMD_PLACE_BUILDING, actor: 1, def: "park", x, y });
  assert.equal(placed.result, RESULT.OK, `the park was refused: ${placed.result}`);
  assert.equal(zonedTiles(state), cells.length - 1, "the park did not clear its own zoning");

  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(zonedTiles(state), cells.length, "the zoning under the park never came back");
  assert.equal(state.buildings.length, 0);
});

// --- CG63c: a record that no longer describes the ground --------------------

test("a rewind whose tiles changed under it is refused (CG63c)", () => {
  // Nobody else touched the OWNER of this ground, which is the only staleness
  // `undoLast` could see before: seat 2 asked for seat 1's road to go, seat 1
  // agreed, and seat 2 paid for it. Seat 1's undo record still named those
  // tiles — so the rewind would write the pre-road values back over ground that
  // is already clear and refund a road somebody else has already paid to remove.
  const state = city();
  apply(state, { type: CMD_JOIN, actor: 2, seat: 2, name: "Two" });
  state.players.find((p) => p.seat === 2).treasury = 900000;
  const built = road(state, 1);
  assert.equal(apply(state, built).result, RESULT.OK);
  const cells = decodeRuns(built.runs);

  assert.equal(apply(state, {
    type: CMD_REQUEST_DEMOLITION, actor: 2, runs: built.runs,
    title: "Your road blocks my pipe", reason: "It runs through my water main", offer: 0,
  }).result, RESULT.OK);
  const id = state.requests[0].id;
  assert.equal(apply(state, { type: CMD_RESOLVE_REQUEST, actor: 1, id, approve: true }).result,
    RESULT.OK, "the owner could not agree to the demolition");
  assert.equal(state.tiles.road[cells[0]], 0, "the approval did not clear the road");

  const purse = state.players.find((p) => p.seat === 1).treasury;
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.CHANGED,
    "undo rewound a record that no longer describes the ground");
  assert.equal(state.players.find((p) => p.seat === 1).treasury, purse,
    "a refused undo paid a refund");
  // And it is spent: a record that cannot be applied is not left to be tried
  // again every time the player presses the key.
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.INVALID);
});

test("the record carries what it wrote, and a save at version 10 keeps it", () => {
  assert.equal(SAVE_VERSION, 10);
  const state = city();
  plant(state, 1);
  const record = state.undo.find((r) => r.seat === 1);
  assert.ok(record, "a placement left no record");
  assert.equal(record.values.length, record.indices.length, "values is not parallel");
  assert.ok(record.building > 0, "the record does not say which building");
  for (const value of [record.building, ...record.values]) {
    assert.equal(Number.isInteger(value), true, `${value} is not an integer`);
  }

  const restored = fromSave(toSave(state));
  assert.equal(restored.ok, true, restored.reason);
  assert.equal(hashState(restored.state), hashState(state), "the new fields do not survive a save");
  assert.equal(apply(restored.state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(apply(state, { type: CMD_UNDO, actor: 1 }).result, RESULT.OK);
  assert.equal(hashState(restored.state), hashState(state),
    "the same undo on two clients left two different cities");
});
