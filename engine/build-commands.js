// The placement commands. Registered against the reducer rather than living
// inside it, so adding a tool never edits the dispatcher.

import { RESULT, LIMITS } from "../shared/protocol.js";
import { register, ok, fail } from "./reducer.js";
import {
  CMD_PLACE_ROAD, CMD_PLACE_WIRE, CMD_PLACE_PIPE, CMD_PLACE_RAIL, CMD_BULLDOZE, CMD_UNDO,
} from "./commands.js";
import { begin, commit, undo as undoTransaction, stage, charge, reject, peek, failed, priceOnly } from "./transaction.js";
import { placeNetwork, removeNetwork, cellsFromRuns, hasNet, NETWORKS } from "./network.js";
import { priceZone, priceDezone, dropBuildingRecord } from "./development.js";
import { priceBuilding } from "./utilities.js";
import { canDemolish, buildingAt } from "./permissions.js";
import { buildCost } from "./rules.js";
import { isWater } from "./terrain.js";
import {
  TERRAIN_FOREST, TERRAIN_GRASS, OWNER_NATURE, OWNER_COMMONS, FLAG_RUINED, FLAG_ZONE_CENTRE,
} from "./constants.js";
import { isIntArray } from "./validate.js";
import { tileAt } from "../shared/grid.js";
import { TILE_LAYERS } from "./state.js";
import { forgetClearedRuins } from "./requests.js";
import { lastUndoFor, clearUndo, rememberUndo } from "./undo-record.js";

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
  // The buildings this edit took down (G6), after the commit for the same
  // reason `placeBuilding` pushes its record after one: a building is not a
  // tile write, so the transaction cannot carry it.
  dropRazed(state, outcome, tx);
  // And a bulldoze that took a building has nothing to offer undo (CG63): the
  // rewind puts tile layers back, and an empty shell with none of its
  // occupancy, condition or age would be worse than the honest refusal.
  if (tx.razed.length > 0) clearUndo(state, command.actor);
  else rememberUndo(state, command.actor, outcome.undo);
  return ok([{ kind: "built", actor: command.actor, tiles: outcome.tiles, cost: outcome.cost }]);
}

/** Prices an edit without applying it. The tool preview calls this, so what
 * the player is quoted and what they are charged come from one code path. */
export function price(state, command, kind) {
  // A building is aimed, not dragged: it has an x and a y and no runs, so it is
  // answered before the run list is read (the CG21 class).
  if (kind === "building") return priceBuilding(state, command);
  var indices = cellsFromRuns(state, command.runs, LIMITS.CELLS_PER_COMMAND);
  if (!indices) return { result: RESULT.INVALID, cost: 0, tiles: 0 };
  // Zoning is priced by the module that owns the rule (J1, A108) — the slope
  // refusal era 20 added lives in `canZone`, and a second copy of it here would
  // be the client's rule rather than the reducer's.
  if (kind === "zone") return priceZone(state, command);
  if (kind === "dezone") return priceDezone(state, command);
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

/** Drops the records of every building a committed transaction cleared. One
 * function for both commit paths (G6): `runArea` and the approved demolition
 * request in `requests.js`, which runs its own `begin`/`commit` and would
 * otherwise clear a neighbour's ground and leave their building standing —
 * which is what the whole request lifecycle exists to do. */
export function dropRazed(state, outcome, tx) {
  if (outcome.result !== RESULT.OK) return;
  for (var i = 0; i < tx.razed.length; i += 1) dropBuildingRecord(state, tx.razed[i]);
}

/** A structure comes down WHOLE (G6). A building is not a tile, so one tile of
 * the run takes all of it: every tile of the footprint is staged and priced,
 * whichever of them the player clicked, and a second tile of the same building
 * later in the run costs nothing because `peek` reads the staged zero.
 *
 * Every footprint tile is permission-checked, not only the one in the run. */
function razeInto(tx, index) {
  var state = tx.state;
  var building = buildingAt(state, index);
  if (!building) {
    // A tile pointing at a building that is not there: clear the pointer and
    // charge nothing. It cannot happen and it must not survive if it does.
    stage(tx, index, "buildingId", 0);
    return true;
  }
  for (var dy = 0; dy < building.h; dy += 1) {
    for (var dx = 0; dx < building.w; dx += 1) {
      var tile = tileAt(state.width, building.x + dx, building.y + dy);
      var permitted = canDemolish(state, tx.actor, tile);
      if (permitted !== RESULT.OK) {
        reject(tx, permitted);
        return false;
      }
      stage(tx, tile, "buildingId", 0);
      stage(tx, tile, "flags", peek(tx, tile, "flags") & ~FLAG_ZONE_CENTRE);
      // One bulldoze per tile of the footprint, and the ground goes back to
      // nature exactly as a cleared network's does — the whole footprint, not
      // the one tile the player happened to click, which is what makes the
      // price the same wherever they click.
      if (state.tiles.owner[tile] === tx.actor) stage(tx, tile, "owner", OWNER_NATURE);
      charge(tx, buildCost(state, "bulldoze"));
    }
  }
  tx.razed.push(building.id);
  return true;
}

/** Bulldoze clears structures, networks, zoning and vegetation from tiles the
 * actor is allowed to touch. What it will never do is remove another player's
 * work — that is what a request is for. */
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

    // The structure first: `NEEDS_BULLDOZE` has told the player to clear it
    // since slice 1.3 and this is what finally does (G6).
    // `didSomething` is deliberately NOT set: it is what charges one bulldoze
    // for the tile, and `razeInto` has already charged for every tile of the
    // footprint including this one.
    if (peek(tx, index, "buildingId") !== 0 && !razeInto(tx, index)) return;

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
  // **And the ground still has to look like what this action left** (CG63c).
  // The owner check above was the only staleness this could see, and the ground
  // changes without changing hands: a fire, a flood, or a demolition request
  // the seat itself agreed to. Rewinding then writes the pre-action values over
  // ground somebody else has already cleared AND pays a refund for it.
  //
  // Only the LAST write to each tile and layer is compared: a transaction may
  // stage the same pair twice, and the earlier entries' values were never meant
  // to be on the ground at the end.
  for (var v = 0; v < record.indices.length; v += 1) {
    if (lastWriteAt(record, v)) {
      var layer = TILE_LAYERS[record.layers[v]].name;
      if (state.tiles[layer][record.indices[v]] !== record.values[v]) {
        clearUndo(state, actor);
        return RESULT.CHANGED;
      }
    }
  }
  // A building this action placed has to still BE the building it placed
  // (CG63b). If it burned down or was demolished, the record describes a city
  // that is not there any more.
  if (record.building !== 0 && !buildingById(state, record.building)) {
    clearUndo(state, actor);
    return RESULT.CHANGED;
  }
  // The transaction's own rewind takes layer NAMES; the record keeps ids
  // because it is hashed. One translation, here, rather than two shapes of
  // record in two modules.
  var named = { actor: actor, indices: record.indices, layers: [], previous: record.previous, refund: record.refund };
  for (var n = 0; n < record.layers.length; n += 1) named.layers.push(TILE_LAYERS[record.layers[n]].name);
  var result = undoTransaction(state, named);
  if (result === RESULT.OK && record.building !== 0) razeUndone(state, record.building);
  clearUndo(state, actor);
  return result;
}

/** Is entry `at` the last write to its tile and layer in this record? */
function lastWriteAt(record, at) {
  for (var i = at + 1; i < record.indices.length; i += 1) {
    if (record.indices[i] === record.indices[at] && record.layers[i] === record.layers[at]) {
      return false;
    }
  }
  return true;
}

function buildingById(state, id) {
  for (var i = 0; i < state.buildings.length; i += 1) {
    if (state.buildings[i].id === id) return state.buildings[i];
  }
  return undefined;
}

/** Takes away the building a rewound placement put there (CG63b). The tile
 * layers are the transaction's business and have already been put back; what is
 * left is the footprint's `buildingId`, which `placeBuilding` writes AFTER its
 * commit, and the record in `state.buildings`. */
function razeUndone(state, id) {
  var building = buildingById(state, id);
  if (!building) return;
  for (var dy = 0; dy < building.h; dy += 1) {
    for (var dx = 0; dx < building.w; dx += 1) {
      var tile = tileAt(state.width, building.x + dx, building.y + dy);
      state.tiles.buildingId[tile] = 0;
      state.tiles.flags[tile] &= ~FLAG_ZONE_CENTRE;
    }
  }
  dropBuildingRecord(state, id);
}
