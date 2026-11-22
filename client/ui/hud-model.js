// The top bar, as data.
//
// Pure (plan.md §7.1). Everything the bar says is decided here and rendered by
// a thin DOM layer, so the awkward parts — a date that is off by a month, a
// treasury trend that reports growth while the city drains, the difference
// between the region's money and this seat's — are testable without a browser.

import { TICKS_PER_YEAR } from "../constants-mirror.js";

const MONTHS_PER_YEAR = 12;

/** Year and month from the tick count.
 *
 * Year 1, month 1 is the first tick. Starting at zero would be correct
 * arithmetic and wrong for a player, who has never lived through a year 0. */
export function cityDate(state) {
  const year = Math.floor(state.tick / TICKS_PER_YEAR) + 1;
  const within = state.tick % TICKS_PER_YEAR;
  const month = Math.floor((within * MONTHS_PER_YEAR) / TICKS_PER_YEAR) + 1;
  return { year, month };
}

/** Money with thin spaces between thousands, and a real minus sign for a debt.
 * Grouping is done by hand rather than by `toLocaleString` so the HUD reads the
 * same in every locale the game ships in — the currency here is not a real one
 * and does not want a locale's opinion about it. */
export function formatMoney(amount) {
  const negative = amount < 0;
  const digits = String(Math.abs(Math.round(amount)));
  let grouped = "";
  for (let i = 0; i < digits.length; i += 1) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += " ";
    grouped += digits[i];
  }
  return `${negative ? "-" : ""}§${grouped}`;
}

function seatOf(state, seat) {
  return state.players.find((p) => p.seat === seat);
}

/**
 * @param previous optional `{ lastTreasury }` from the last time the bar was
 *   built, which is what turns a balance into a trend. Held by the caller
 *   rather than by the model, because a model that remembered would be state.
 */
/** The trend arrow's memory, advanced one tick (CG28).
 *
 * `topBar` compares the treasury with `previous.lastTreasury`, and the HUD used
 * to set that to the CURRENT treasury straight after drawing — so the arrow was
 * right for the instant of the tick and flat from the next `refresh()` on, which
 * the controller calls on every tool, view and camera change, `game.js` calls on
 * a resync and a load, and (since CG29) every command's own answer reaches too.
 * The arrow beside the money was a dash for all but a few frames a second.
 *
 * Two values, not one: what the treasury was at the last tick, and what it was
 * at the tick before. The baseline a refresh reads is the OLDER of them, so the
 * arrow says "since the tick before this one" and keeps saying it until the next
 * tick moves both along.
 */
export function advanceTrend(memory, treasury) {
  return { lastTreasury: memory.atLastTick, atLastTick: treasury };
}

export function topBar(state, seat, previous = {}) {
  const player = seatOf(state, seat);
  // The SEAT's money, not `state.treasury`. The two look alike, and picking the
  // wrong one is invisible in singleplayer and wrong the moment anyone joins.
  const treasury = player?.treasury ?? 0;
  const last = previous.lastTreasury;
  const trend = last === undefined || treasury === last ? 0 : (treasury > last ? 1 : -1);
  const { year, month } = cityDate(state);
  return {
    treasury,
    money: formatMoney(treasury),
    trend,
    population: state.population,
    year,
    month,
    tick: state.tick,
  };
}

/** A signature for a panel's rows: rebuild only when this changes (CG34, CG37).
 *
 * Every list panel in the HUD guards its rebuild, because `refresh()` runs
 * twice a second in a room and **a row rebuilt under the cursor cannot be
 * pressed** — `room_smoke` once reported "47 × element was detached from the
 * DOM, retrying". The guards were hand-written lists of fields, and both of
 * them left something out:
 *
 * - the chronicle's signature was `tick:textKey:name:other`, with no PLACE, so
 *   a row whose place changed kept its old jump target (CG34);
 * - the inbox's was counts plus `id:status`, so `expiresInMonths` never moved:
 *   a request said "12 months left" from the moment it arrived until it was
 *   answered or expired (CG37).
 *
 * So the signature is no longer a list of fields somebody has to remember to
 * extend. It is everything the model returned, which is by construction
 * everything the view can draw. Key order is stable because one function builds
 * these rows — this is a change detector for a DOM panel, not a canonical hash
 * of state, and `shared/statehash.js` remains the only thing that has to be
 * canonical.
 */
export function panelSignature(rows) {
  return JSON.stringify(rows);
}
