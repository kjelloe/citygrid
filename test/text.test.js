// The one sanitiser every piece of player-authored text passes through.
//
// `sanitiseText(value, maxBytes)` in `engine/validate.js` is what a city name,
// a player name, a request title, a request reason and a line of chat are all
// cleaned by — "cap it, sanitise it, canonicalise its bytes" from CLAUDE.md's
// multiplayer invariants, one rule because two rules for one idea are two that
// can disagree.
//
// It had **no test of its own** until CG65, which is how the following could be
// true for the life of the project: the function was not IDEMPOTENT. It trimmed
// and then cut at a byte budget, so a cut that landed on a space left the
// trailing space in — and `fromSave` rebuilds a save's options through
// `defaultOptions`, which sanitises again, trims again, and produces a
// different name. The city's own save was then refused as *"save does not match
// its own hash"*: the slot, the export, the import, `create {save}` and the
// autosave Continue offers, all of them, for any city whose name happened to be
// cut on a space (fastengine's CG65, found in node on
// `fromSave(toSave(generateWorld(defaultOptions({cityName: "The Great Metropolis of X"}))))`).
//
// So the law this file holds is **`f(f(x)) === f(x)`**, over the shapes that can
// break it: a cut on a space, a cut between the halves of a multi-byte
// character, control characters, and text that is nothing but whitespace.

import test from "node:test";
import assert from "node:assert/strict";
import { sanitiseText } from "../engine/validate.js";
import { LIMITS } from "../shared/protocol.js";

const bytes = (text) => Buffer.byteLength(text, "utf8");

/** Names that make the cut land in an interesting place at 24 bytes, plus the
 * one from the audit's repro. Each is tested as a value AND as its own output,
 * which is the whole point. */
const NAMES = [
  "The Great Metropolis of X",     // the repro: 25 bytes, cut lands on the space
  "The Great Metropolis of  X",    // two spaces, collapsed to one before the cut
  "A B C D E F G H I J K L M",     // a space every other byte
  "Portmeirion-by-the-Sea Town",   // cut lands mid-word, nothing to trim
  "Ålesund Åsgårdstrand Åsane",    // two bytes per Å, so the cut can split a pair
  "𝔊𝔬𝔱𝔥𝔞𝔪 𝔆𝔦𝔱𝔶",                   // four bytes each: a surrogate pair at the cut
  "  leading and trailing  ",
  "   ",
  "\u0000\u0007 bell \u001b",
  "",
];

test("the sanitiser is idempotent: cleaning clean text changes nothing (CG65)", () => {
  // The law. `fromSave` sanitises a name that was sanitised when the city was
  // founded, and a function that is not idempotent makes that round trip a
  // different city — which is a hash mismatch, which is a save that will not
  // load.
  for (const name of NAMES) {
    const once = sanitiseText(name, LIMITS.NAME_BYTES);
    const twice = sanitiseText(once, LIMITS.NAME_BYTES);
    assert.equal(twice, once, `"${name}" → "${once}" → "${twice}"`);
  }
});

test("and idempotent at every budget a cut could land on (CG65)", () => {
  // The space in "The Great Metropolis of X" is at byte 24 because NAME_BYTES
  // is 24; a title is capped at 64 and a reason at 240, and the same defect is
  // one differently-placed space away. So the law is asked at every budget from
  // 1 to the length of the text rather than at the three the protocol happens
  // to use.
  for (const name of NAMES) {
    for (let cap = 1; cap <= bytes(name) + 2; cap += 1) {
      const once = sanitiseText(name, cap);
      assert.equal(sanitiseText(once, cap), once,
        `"${name}" at ${cap} bytes: "${once}" → "${sanitiseText(once, cap)}"`);
    }
  }
});

test("no output ends or begins with whitespace (CG65)", () => {
  // The same claim stated as a property of the output rather than as a round
  // trip, because this is the one a reader can check by eye: a name with a
  // trailing space is also a name that looks wrong in the top bar.
  for (const name of NAMES) {
    for (let cap = 1; cap <= bytes(name) + 2; cap += 1) {
      const out = sanitiseText(name, cap);
      assert.equal(out, out.trim(), `"${name}" at ${cap} bytes gave "${out}"`);
    }
  }
});

test("the cut is still by byte and still on a character boundary", () => {
  // The guarantees the function already made, kept: nothing over the budget,
  // and never half of a multi-byte character — a lone surrogate hashes
  // differently depending on how the runtime repairs it.
  for (const name of NAMES) {
    for (let cap = 1; cap <= bytes(name) + 2; cap += 1) {
      const out = sanitiseText(name, cap);
      assert.ok(bytes(out) <= cap, `"${out}" is ${bytes(out)} bytes of a ${cap} cap`);
      assert.equal(out, [...out].join(""), `"${out}" was cut inside a character`);
      assert.ok(/[\uD800-\uDBFF]$/.test(out) === false, `"${out}" ends in a lone high surrogate`);
    }
  }
});

test("control characters become spaces and collapse, not holes", () => {
  assert.equal(sanitiseText("one\ntwo\u0000three", 64), "one two three");
  assert.equal(sanitiseText(" a ", 64), "a");
  assert.equal(sanitiseText("   ", 64), "");
  assert.equal(sanitiseText(undefined, 64), "");
  assert.equal(sanitiseText(7, 64), "");
});

test("the repro's own name survives the cap with words in it (CG65)", () => {
  // Not just "it is idempotent": the name a player typed must still be a name.
  // A fix that returned "" for anything it had to cut would pass every law
  // above.
  const name = sanitiseText("The Great Metropolis of X", LIMITS.NAME_BYTES);
  assert.equal(name, "The Great Metropolis of");
  assert.ok(bytes(name) <= LIMITS.NAME_BYTES);
});
