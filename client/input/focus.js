// Who owns the keyboard right now (CG101, 2026-11-13).
//
// Two questions the controller has always asked and asked badly in one place:
// is the player TYPING, and is the focus inside a widget that uses the arrows
// itself? The second was `event.target !== canvas` — "only the map may pan" —
// and the map is not focused at load, so the arrows, `PageUp`, `PageDown` and
// `Home` that `help-model.js` advertises did nothing at all until somebody
// clicked the city, and clicking any HUD button turned them off again. Four keys
// the camera cluster promises, dead on arrival for the life of K2, found by
// fastengine porting the keyboard rather than by any gate here.
//
// Pure of the DOM on purpose: both take anything with a `tagName` and a
// `closest`, which is what makes them testable in node (`test/input.test.js`)
// rather than only through a browser.

/** Elements whose own keys the camera must never steal. A toolbar is ONE tab
 * stop whose arrows move between its buttons and a list pages with `PageUp`
 * (ruling 028), so those are the widgets that own them — not "everything that
 * is not the canvas". */
const ARROW_OWNERS = '[role="toolbar"], [role="listbox"], [role="menu"]';

/** Is the player typing? Then every key is theirs. */
export function editing(target) {
  if (!target || !target.tagName) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable === true;
}

/** Does the focused element use the arrows itself? */
export function ownsArrows(target) {
  if (!target || typeof target.closest !== "function") return false;
  return target.closest(ARROW_OWNERS) !== null;
}
