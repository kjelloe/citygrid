// The placement commands. Registered against the reducer rather than living
// inside it, so adding a tool never edits the dispatcher.

import { RESULT, LIMITS } from "../shared/protocol.js";
import { register, ok, fail } from "./reducer.js";
import {
  CMD_PLACE_ROAD, CMD_PLACE_WIRE, CMD_PLACE_PIPE, CMD_PLACE_RAIL, CMD_BULLDOZE, CMD_UNDO,
} from "./commands.js";
import { begin, commit, undo as undoTransaction, stage, charge, reject, peek, failed, priceOnly } from "./transaction.js";
import { placeNetwork, removeNetwork, cellsFromRuns, hasNet, NETWORKS } from "./network.js";
import { priceZone } from "./development.js";
import { canDemolish } from "./permissions.js";
import { buildCost } from "./rules.js";
import { isWater } from "./terrain.js";
import { TERRAIN_FOREST, TERRAIN_GRASS, OWNER_NATURE, OWNER_COMMONS, FLAG_RUINED } from "./constants.js";
import { isIntArray } from "./validate.js";
import { TILE_LAYERS } from "./state.js";
import { forgetClearedRuins } from "./requests.js";

/** Undo is one deep, per player, and only for their own last action. Deeper
 * undo would need the whole world's history, and in a shared region another
 * player may already have built on top of what you are trying to rewind.
 *
 * **It lives in the STATE** (CG1, 2026-11-14). It was `var LAST = {}` here — a
 * module global, which one server process shares between all 64 rooms it can
 * host: fastengine's audit reproduced an undo in room B replaying room A's
 * road. And nothing carried it, so a restart, a resync or a late join left a
 * seat disagreeing with the room about what undo does, which is a desync and
 * not merely a lost convenience. State is hashed, saved and replayed, which is
 * the whole of the fix; `LIMITS.UNDO_WRITES` is what keeps it affordable. */
export function lastUndoFor(state, actor) {
  for (var i = 0; i < state.undo.length; i += 1) {
    if (state.undo[i].seat === actor) return state.undo[i];
  }
  return undefined;
}

export function clearUndo(state, actor) {
  for (var i = 0; i < state.undo.length; i += 1) {
    if (state.undo[i].seat === actor) {
      state.undo.splice(i, 1);
      return;
    }
  }
}

/** The layer a write belongs to, as the integer `TILE_LAYERS` orders it: the
 * record is hashed state, and a layer NAME in it would be a string in a field
 * list of integers. Appending to `TILE_LAYERS` is safe and reordering it is
 * not, which the table says of itself. */
function layerId(name) {
  for (var i = 0; i < TILE_LAYERS.length; i += 1) {
    if (TILE_LAYERS[i].name === name) return i;
  }
  return -1;
}

/** Keeps `outcome.undo` as the one record this seat may rewind, or keeps none
 * at all when the action is too big to carry (`LIMITS.UNDO_WRITES`). Sorted by
 * seat, because a hash reads a list in order. */
function rememberUndo(state, actor, record) {
  clearUndo(state, actor);
  if (!record || record.indices.length > LIMITS.UNDO_WRITES) return;
  var kept = { seat: actor, indices: [], layers: [], previous: [], refund: record.refund };
  for (var i = 0; i < record.indices.length; i += 1) {
    var id = layerId(record.layers[i]);
    if (id < 0) return;                        // a layer the table does not know
    kept.indices.push(record.indices[i]);
    kept.layers.push(id);
    kept.previous.push(record.previous[i]);
  }
  var at = 0;
  while (at < state.undo.length && state.undo[at].seat < actor) at += 1;
  state.undo.splice(at, 0, kept);
}

function runArea(state, command, body) {
  var indices = cellsFromRuns(state, command.runs, LIMITS.CELLS_PER_COMMAND);
  if (!indices) return fail(RESULT.INVALID);
  var tx = begin(state, command.actor);
  body(tx, indices);
  if (failed(tx)) return fail(tx.result);
  var outcome = commit(tx);
  if (outcome.result !== RESULT.OK) return fail(outcome.result);
  // A cleared ruin loses its clock (X3c) — read from the committed tiles rather
  // than staged during the edit, because a transaction that is rejected after
  // staging must leave the list exactly as it found it.
  forgetClearedRuins(state, indices);
  rememberUndo(state, command.actor, outcome.undo);
  return ok([{ kind: "built", actor: command.actor, tiles: outcome.tiles, cost: outcome.cost }]);
}

/** Prices an edit without applying it. The tool preview calls this, so what
 * the player is quoted and what they are charged come from one code path. */
export function price(state, command, kind) {
  var indices = cellsFromRuns(state, command.runs, LIMITS.CELLS_PER_COMMAND);
  if (!indices) return { result: RESULT.INVALID, cost: 0, tiles: 0 };
  // Zoning is priced by the module that owns the rule (J1, A108) — the slope
  // refusal era 20 added lives in `canZone`, and a second copy of it here would
  // be the client's rule rather than the reducer's.
  if (kind === "zone") return priceZone(state, command);
  var tx = begin(state, command.actor);
  if (kind === "bulldoze") bulldozeInto(tx, indices);
  else placeNetwork(tx, kind, indices);
  return priceOnly(tx);
}

function registerNetwork(type, kind, kinds) {
  register(type, function place(state, command) {
    if (!isIntArray(command.runs, LIMITS.CELLS_PER_COMMAND)) return fail(RESULT.INVALID);
    // `kind` on the command picks a SECOND kind of the same network (T1a): a
    // road or an avenue, one command, one permission. A name nobody knows is
    // refused rather than quietly built as the default — a player who asks for
    // an avenue and is charged for a road has been lied to.
    var wanted = kind;
    if (command.kind !== undefined && command.kind !== kind) {
      if (!kinds || kinds.indexOf(command.kind) < 0) return fail(RESULT.INVALID);
      wanted = command.kind;
    }
    return runArea(state, command, function body(tx, indices) {
      placeNetwork(tx, wanted, indices);
    });
  });
}

registerNetwork(CMD_PLACE_ROAD, "road", ["avenue"]);
registerNetwork(CMD_PLACE_WIRE, "wire");
registerNetwork(CMD_PLACE_PIPE, "pipe");
registerNetwork(CMD_PLACE_RAIL, "rail");

/** Bulldoze clears networks, zoning and vegetation from tiles the actor is
 * allowed to touch. What it will never do is remove another player's work —
 * that is what a request is for. */
export function bulldozeInto(tx, indices) {
  var state = tx.state;
  for (var i = 0; i < indices.length; i += 1) {
    var index = indices[i];
    var permitted = canDemolish(state, tx.actor, index);
    if (permitted !== RESULT.OK) {
      reject(tx, permitted);
      return;
    }
    var didSomething = false;

    for (var key in NETWORKS) {
      if (!Object.hasOwn(NETWORKS, key)) continue;
      var layer = NETWORKS[key].layer;
      if (hasNet(peek(tx, index, layer))) {
        stage(tx, index, layer, 0);
        didSomething = true;
      }
    }
    if (peek(tx, index, "zone") !== 0) {
      stage(tx, index, "zone", 0);
      didSomething = true;
    }
    if (state.tiles.terrain[index] === TERRAIN_FOREST) {
      stage(tx, index, "terrain", TERRAIN_GRASS);
      didSomething = true;
    }
    if ((state.tiles.flags[index] & FLAG_RUINED) !== 0) {
      stage(tx, index, "flags", state.tiles.flags[index] & ~FLAG_RUINED);
      didSomething = true;
    }

    if (didSomething) {
      charge(tx, buildCost(state, isWater(state.tiles.terrain[index]) ? "bulldozeWater" : "bulldoze"));
      // Cleared ground the actor owned reverts to nature, so an abandoned
      // plot can be claimed by whoever builds next rather than being fenced
      // off forever by whoever touched it first.
      if (state.tiles.owner[index] === tx.actor) stage(tx, index, "owner", OWNER_NATURE);
    }
  }
  // Neighbours of every cleared tile need their shape recomputed; removing the
  // networks above already staged the tiles, so re-running the network removal
  // gives the reshape for free.
  for (var k in NETWORKS) {
    if (Object.hasOwn(NETWORKS, k)) removeNetwork(tx, k, indices);
  }
}

register(CMD_BULLDOZE, function bulldoze(state, command) {
  if (!isIntArray(command.runs, LIMITS.CELLS_PER_COMMAND)) return fail(RESULT.INVALID);
  return runArea(state, command, bulldozeInto);
});

register(CMD_UNDO, function undo(state, command) {
  return { result: undoLast(state, command.actor), events: [] };
});

/** Undo of the actor's own last committed action. Refused once anyone else has
 * touched the same tiles: in a shared region the world may have moved on, and
 * silently reverting someone else's work would be the very thing ownership
 * exists to prevent. */
export function undoLast(state, actor) {
  var record = lastUndoFor(state, actor);
  if (!record) return RESULT.INVALID;
  for (var i = 0; i < record.indices.length; i += 1) {
    var index = record.indices[i];
    var owner = state.tiles.owner[index];
    if (owner !== actor && owner !== OWNER_NATURE && owner !== OWNER_COMMONS) return RESULT.NOT_OWNER;
  }
  // The transaction's own rewind takes layer NAMES; the record keeps ids
  // because it is hashed. One translation, here, rather than two shapes of
  // record in two modules.
  var named = { actor: actor, indices: record.indices, layers: [], previous: record.previous, refund: record.refund };
  for (var n = 0; n < record.layers.length; n += 1) named.layers.push(TILE_LAYERS[record.layers[n]].name);
  var result = undoTransaction(state, named);
  clearUndo(state, actor);
  return result;
}
