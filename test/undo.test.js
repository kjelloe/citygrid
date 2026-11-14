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
import { CMD_JOIN, CMD_PLACE_ROAD, CMD_UNDO } from "../engine/commands.js";
import { encodeRuns } from "../shared/grid.js";
import { RESULT, LIMITS } from "../shared/protocol.js";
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
