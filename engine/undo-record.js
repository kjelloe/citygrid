// The one undoable action per seat, and the rules for keeping it.
//
// It lives here rather than in `build-commands.js` because three modules write
// it — networks and bulldoze there, zoning in `development.js`, and
// `utilities.js` CLEARS it when it places a building — and `build-commands.js`
// already imports `priceZone` from `development.js`, so the obvious import
// would be a cycle (CG63). Lowest common module instead.

import { LIMITS } from "../shared/protocol.js";
import { TILE_LAYERS } from "./state.js";

/** Undo is one deep, per player, and only for their own last action. Deeper
 * undo would need the whole world's history, and in a shared region another
 * player may already have built on top of what you are trying to rewind.
 *
 * **It lives in the STATE** (CG1, 2026-11-14). It was `var LAST = {}` in
 * `build-commands.js` — a module global, which one server process shares
 * between all 64 rooms it can host: fastengine's audit reproduced an undo in
 * room B replaying room A's road. And nothing carried it, so a restart, a
 * resync or a late join left a seat disagreeing with the room about what undo
 * does, which is a desync and not merely a lost convenience. State is hashed,
 * saved and replayed, which is the whole of the fix; `LIMITS.UNDO_WRITES` is
 * what keeps it affordable. */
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
 * seat, because a hash reads a list in order.
 *
 * Every committed action of a seat ends in this function or in `clearUndo`:
 * the record names the LAST action, and a build that cannot be rewound has to
 * drop the older one rather than leave it standing as the answer (CG63). */
export function rememberUndo(state, actor, record, building) {
  clearUndo(state, actor);
  if (!record || record.indices.length > LIMITS.UNDO_WRITES) return;
  var kept = {
    seat: actor,
    indices: [],
    layers: [],
    previous: [],
    // What the action WROTE, parallel to `previous` (CG63c). `previous` says
    // what to put back; `values` says what the ground must still look like for
    // putting it back to mean anything. Without it the only staleness the
    // rewind could see was a change of OWNER, and the ground changes without
    // changing hands — a fire, a flood, a demolition this seat agreed to.
    values: [],
    // The building this action placed, or 0 (CG63b). A building is a record in
    // `state.buildings`, not a tile write, so the rewind cannot carry it; one
    // id is enough to take it away again, which is the direction that works.
    // The other direction — putting a demolished building BACK — would need its
    // level, condition, occupancy and age, and those are gone.
    building: building === undefined ? 0 : building,
    refund: record.refund,
  };
  for (var i = 0; i < record.indices.length; i += 1) {
    var id = layerId(record.layers[i]);
    if (id < 0) return;                        // a layer the table does not know
    kept.indices.push(record.indices[i]);
    kept.layers.push(id);
    kept.previous.push(record.previous[i]);
    kept.values.push(state.tiles[record.layers[i]][record.indices[i]]);
  }
  var at = 0;
  while (at < state.undo.length && state.undo[at].seat < actor) at += 1;
  state.undo.splice(at, 0, kept);
}
