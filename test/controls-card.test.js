// The first-run controls card, and the two look paths behind it (slice K3, A58).
//
// Kjell asked for "freelook without buttons ... but add overlay for first time
// players". A scheme with no buttons in it has nothing on screen for ruling 027
// to point at, so the card IS the control's screen — and a card that names a
// binding the code does not have is worse than no card at all (the argument
// `test/help.test.js` already makes for the help sheet).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./helpers/sources.js";
import { POINTER_ROWS, GESTURE_ROWS, cardRows } from "../client/ui/controls-card.js";
import { CAMERA_BUTTONS, keyLabel, keysLabel } from "../client/ui/camera-model.js";
import { CAMERA_KEYS } from "../client/ui/help-model.js";
import { SETTING_ROWS, defaultSettings, sanitiseSettings } from "../client/ui/settings-model.js";

const read = (...parts) => readFileSync(join(repoRoot, ...parts), "utf8");
const controller = read("client", "input", "controller.js");
const cluster = read("client", "ui", "camera-cluster.js");
const catalogues = ["en", "no"].map((l) => ({
  locale: l, keys: JSON.parse(read("data", "i18n", `${l}.json`)),
}));

test("every string the card shows is in both catalogues", () => {
  const used = [...POINTER_ROWS, ...GESTURE_ROWS].flatMap((row) => [row.keysKey, row.labelKey])
    .concat(["controls.title", "controls.dismiss", "controls.reopen"]);
  for (const { locale, keys } of catalogues) {
    for (const key of used) {
      assert.equal(typeof keys[key], "string", `${locale} has no "${key}"`);
    }
  }
});

// --- K6a: the card a phone gets (A146, Q169) ---------------------------------
//
// `reports/play-phone.png` was a column of bare key names — ArrowUp, Q, E,
// PageUp, `+ =` — clipped at the right edge, with no explanation visible beside
// any of them and no row about touch. The card built the mouse rows and every
// cluster key for every pointer, and a phone has neither.

test("a coarse pointer is offered gestures, and a fine one keys", () => {
  assert.ok(GESTURE_ROWS.length >= 4, `${GESTURE_ROWS.length} gesture rows`);
  assert.deepEqual(cardRows(true), GESTURE_ROWS);
  assert.deepEqual(cardRows(false), POINTER_ROWS);
});

test("the gesture rows name no key and no mouse button", () => {
  // The whole defect in one assertion: a row that says "Q" or "Left drag" on a
  // screen with neither is a row that teaches a phone player nothing.
  const { keys } = catalogues.find((c) => c.locale === "en");
  for (const row of GESTURE_ROWS) {
    const what = keys[row.keysKey];
    assert.doesNotMatch(what, /\b(key|Arrow|Page|click|mouse|button|drag the mouse)\b/i,
      `"${what}" names something a phone does not have`);
    assert.ok(keys[row.labelKey].length > what.length,
      `"${what}" has no explanation beside it — ${keys[row.labelKey]}`);
  }
});

test("every gesture named is one the recogniser can make", () => {
  // The argument `test/help.test.js` makes for the help sheet: a card that
  // describes controls from memory describes an earlier build's controls.
  const gestures = read("client", "input", "gestures.js");
  const edge = read("client", "input", "edge.js");
  const controller = read("client", "input", "controller.js");
  assert.match(gestures, /type:\s*"zoomBy"/, "nothing pinches to zoom");
  assert.match(gestures, /type:\s*"rotate"/, "nothing twists to turn");
  assert.match(gestures, /type:\s*"panBy"/, "nothing pans");
  assert.match(gestures, /type:\s*"tap"/, "nothing taps");
  assert.match(edge, /borderPull|isBorderPull/, "a drag from the border does not pan");
  assert.match(controller, /walker\?\.seek|walker\.seek/, "a tap in the street does not walk");
});

test("the card can be put away for good and brought back", () => {
  // Both halves of Kjell's answer. The "don't show this again" is easy; the
  // way back is the half that is easy to leave out and impossible to discover
  // without.
  assert.equal(defaultSettings().controlsCard, true, "a fresh browser sees it once");
  assert.equal(sanitiseSettings({ controlsCard: false }).controlsCard, false,
    "a dismissal that does not survive sanitising is a card that comes back forever");
  assert.ok(SETTING_ROWS.some((row) => row.field === "controlsCard"),
    "there is no way back to the card from Settings");
});

test("the controller has both look paths, not one", () => {
  // Pointer Lock where it is granted, drag-look where it is not — and the
  // fallback reachable on purpose, or it could only be argued about.
  assert.match(controller, /requestPointerLock/, "nothing ever asks for the lock");
  assert.match(controller, /looksNow\(/, "the look decision is not the pure one");
  assert.match(controller, /movementX/, "a locked pointer has no offsetX; nothing reads movementX");
  assert.match(controller, /pointerlockchange/, "a lock lost to Escape is never noticed");
});

test("every camera button the cluster draws has a glyph of its own", () => {
  // The hand shipped as "•" for a slice, which is what a missing entry in the
  // glyph map looks like: a button that is on screen, reachable, labelled, and
  // says nothing. Two earlier glyphs rendered as tofu, so the map is where
  // this cluster's mistakes live.
  const map = cluster.slice(cluster.indexOf("const GLYPH = {"), cluster.indexOf("};", cluster.indexOf("const GLYPH = {")));
  for (const button of CAMERA_BUTTONS) {
    if (button.id === "pan") continue;   // the pad has its own four arrows
    assert.match(map, new RegExp(`["']?${button.id}["']?\\s*:`), `${button.id} has no glyph`);
  }
});

// --- CG47: the card and the help sheet name a key the same way --------------

test("the card names a key exactly as the help sheet does (CG47)", () => {
  // **Two readers, two rules.** `help-model.js` kept a private GLYPH map and
  // rendered the pad as `↑ ↓ ← →`; the card did `k.length === 1 ? upper : k`
  // and rendered it as `ArrowUp ArrowDown ArrowLeft ArrowRight` — 392 px of a
  // 440 px card, bold and nowrap, which left the explanation column 56 px and
  // ran every sentence down the card a word a line with its last word cut off
  // (fastengine's CG47, the worst screen in their menu review).
  //
  // One rule now, in `camera-model.js` beside the table itself, and this is the
  // test that keeps the two readers on it.
  for (const button of CAMERA_BUTTONS) {
    if (button.keys.length === 0) continue;
    const onTheSheet = CAMERA_KEYS.find((row) => row.labelKey === button.labelKey);
    assert.ok(onTheSheet, `${button.id} is on the cluster and not on the help sheet`);
    assert.equal(keysLabel(button.keys), onTheSheet.keys.join(" "),
      `${button.id}: the card says "${keysLabel(button.keys)}" and the sheet says "${onTheSheet.keys.join(" ")}"`);
  }
});

test("the pad is four arrows, not four words (CG47)", () => {
  const pad = CAMERA_BUTTONS.find((b) => b.id === "pan");
  assert.deepEqual(pad.keys, ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"],
    "the pad's keys moved; the row below is about the ones it had");
  assert.equal(keysLabel(pad.keys), "↑ ↓ ← →");
  // The point of the glyphs is the WIDTH. 7 characters against 43 is the whole
  // of CG47, and a count is the only part of a layout a node test can hold —
  // the pixels are `reach_smoke`'s.
  assert.ok(keysLabel(pad.keys).length < 10, keysLabel(pad.keys));
});

test("a key that is not an arrow is still itself (CG47)", () => {
  // The fix must not turn every key into a symbol nobody recognises: a letter
  // is upper-cased, a named key keeps its name, and only the four arrows are
  // drawn as arrows.
  assert.equal(keyLabel("q"), "Q");
  assert.equal(keyLabel("PageUp"), "PageUp");
  assert.equal(keyLabel("Home"), "Home");
  assert.equal(keyLabel("ArrowLeft"), "←");
  assert.equal(keysLabel(["PageUp", "PageDown"]), "PageUp PageDown");
});
