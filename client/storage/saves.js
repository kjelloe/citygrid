// Saving, from the client's side.
//
// `engine/save.js` owns what a save CONTAINS and is verified by the state hash.
// This owns where it goes and when: slots, the autosave policy, and the file
// format for export. Pure, so the only untested part left is IndexedDB itself,
// which is a dozen lines of `put` and `get` in `db.js`.

import { SAVE_VERSION } from "../../shared/protocol.js";
import { TICKS_PER_YEAR } from "../constants-mirror.js";

/** Three manual slots and one autosave.
 *
 * The autosave has its own slot and never touches a manual one. A game that
 * overwrites the city you saved deliberately, with the one you were idly
 * playing, has taken something from you that it cannot give back. */
/** Three manual slots and an autosave — and **no delete**: a slot is freed by
 * saving over it (M6). `db.js` had a `deleteSave` nothing called and nothing
 * could reach. */
export const SLOTS = {
  manual: ["slot1", "slot2", "slot3"],
  auto: "autosave",
};

/** What a slot is CALLED, as a key and its parameters (CG67).
 *
 * The status line said `Saved to slot1`, `Loaded autosave`, `Nothing in slot2`
 * where the buttons on the same panel said `Slot 1` and `Auto`: the key a save
 * is filed under was handed to the player as the name of the place it went.
 * Two readers — the drawer's buttons and the status line — so the rule lives
 * here and neither of them keeps one of its own.
 *
 * It returns the key rather than a sentence because this module has no `t`:
 * nothing under `storage/` may reach the catalogue, and a module that returned
 * English would be one the Norwegian build quietly disagreed with.
 */
export function slotLabel(slot) {
  if (slot === SLOTS.auto) return { key: "hud.slot.auto", params: {} };
  return { key: "hud.slot.numbered", params: { number: String(slot).replace("slot", "") } };
}

/** One game year between autosaves. In TICKS, not milliseconds: a paused game
 * should never autosave, and a game on fast-forward should not autosave four
 * times as often for the same amount of play. */
export const AUTOSAVE_TICKS = TICKS_PER_YEAR;

/** Is it time? `lastSavedTick` is where this session's autosave clock stands:
 * the tick of the last autosave, or — when the session has only just opened —
 * the tick it opened on.
 *
 * **No baseline means WAIT, not write** (CG68). This returned `true` for an
 * undefined baseline, and `client/game.js` opened every session with one: the
 * first change of a session overwrote the autosave slot, so "Start this city"
 * took the city you were playing and left an empty new one in its place, and
 * Continue then offered the empty one. A Continue, a Load and an Import each
 * did it again at their next tick. The slot's own comment says it holds the
 * game you were playing. */
export function shouldAutosave(tick, lastSavedTick) {
  if (lastSavedTick === undefined) return false;
  // A tick BEFORE the last save means the player loaded an older game. Without
  // this the subtraction stays negative forever and autosave silently stops for
  // the rest of the session.
  if (tick < lastSavedTick) return true;
  return tick - lastSavedTick >= AUTOSAVE_TICKS;
}

/** Is it worth autosaving because the player is LEAVING? (CG68b)
 *
 * `specs/plan.md` §2.7 has promised an autosave "on visibility loss" since the
 * plan was written and no client has ever listened for it. The interval above
 * is a game year, and CG68 made a session's first autosave wait that long on
 * purpose — so the tab closed inside that year took the city with it, which is
 * the exact case the promise was for.
 *
 * The question a departure asks is different from the one the clock asks: not
 * "has a year passed" but "has anything happened at all since the last
 * autosave". And the CG68 rule holds as it stands: **no baseline means wait**,
 * so a city that has just been started or just been loaded and then hidden
 * writes nothing — which is what protects the autosave the player chose to
 * keep.
 */
export function shouldAutosaveOnLeaving(tick, lastSavedTick) {
  if (lastSavedTick === undefined) return false;
  return tick !== lastSavedTick;
}

/** Is the autosave on disk THIS city's to overwrite? (CG68b)
 *
 * The first cut of the departure autosave answered "has anything happened"
 * and wrote — and `save_smoke` caught it re-opening CG68 at the door: a fresh
 * city hidden after seven ticks replaced a four-hundred-tick autosave with
 * eleven ticks of nothing. The risk is not symmetric. Losing a long city is a
 * disaster and losing a city you poked at for thirty seconds is not, so a
 * departure UPDATES this city's autosave and never CLAIMS the slot from
 * another one.
 *
 * Identity, as cheaply as it can honestly be had: an empty slot is anybody's,
 * a different seed or a different map size is somebody else's city, and a
 * record further on than we are is a longer game than ours — which also covers
 * the same seed played twice, in the safe direction. */
export function autosaveIsThisCity(summary, state) {
  if (!summary) return true;
  if (summary.seed !== state.options.seed) return false;
  if (summary.size !== state.width) return false;
  return summary.tick <= state.tick;
}

/** Enough to choose between two cities without loading either. */
export function slotSummary(state, slot, savedAt) {
  return {
    slot,
    savedAt,
    tick: state.tick,
    year: Math.floor(state.tick / TICKS_PER_YEAR) + 1,
    population: state.population,
    size: state.width,
    seed: state.options.seed,
    name: state.players[0]?.name ?? "",
  };
}

/** Newest first; slots that hold nothing sink to the bottom. */
export function sortSlots(summaries) {
  return [...summaries].sort((a, b) => (b.savedAt ?? -1) - (a.savedAt ?? -1));
}

/** The export file. Wrapped rather than bare so a file on a disk says what it
 * is — a bare save is an anonymous blob of JSON, and the first thing a player
 * does with an export is lose track of which one it was. */
export function packExport(save) {
  return JSON.stringify({
    game: "citygrid",
    v: SAVE_VERSION,
    exportedTick: save.tick,
    save,
  }, undefined, 0);
}

export function unpackImport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not a file this game wrote" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "not a file this game wrote" };
  }
  if (parsed.game !== "citygrid") return { ok: false, reason: "not a City Grid save" };
  if (typeof parsed.v !== "number") return { ok: false, reason: "no version" };
  if (!parsed.save || typeof parsed.save !== "object") return { ok: false, reason: "no save in the file" };
  // Everything else — version migration, field checks — is `fromSave`'s job,
  // and it refuses before building any state. Duplicating those checks here
  // would be a second implementation of the save format.
  return { ok: true, data: parsed.save };
}

/** A file name a player can tell one city's file from another's (CG74).
 *
 * `savePhoto` built this inline from `state.cityName`, **which does not
 * exist** — the name lives in `state.options.cityName`, where the top bar reads
 * it — so every picture anybody ever saved was `city-<tick>.png`: a city called
 * Alder Bay downloaded `city-2880.png`. The exported save had the same shape of
 * problem from the other end, `citygrid-<epoch ms>.json`, which is unique and
 * tells a player with three cities nothing about which is which.
 *
 * Here because it is the only pure decision in either path, and because one
 * function means the picture and the save cannot disagree about what a city is
 * called. The name is player-authored text and already capped and sanitised in
 * hashed state; this strips it down to what a file system is happy with and
 * falls back to "city" when there is no name at all, which a city booted
 * straight from a URL has.
 */
export function cityFileStem(state, { prefix = "" } = {}) {
  const named = state?.options?.cityName || "city";
  const stem = `${prefix}${named}-${state?.tick ?? 0}`;
  return stem.replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}
