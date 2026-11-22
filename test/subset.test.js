// Ruling 004 — engine/ core is the restricted, Lua-portable subset.
//
// The bans are the classic cross-language port killers, and they double as a
// readability constraint on the rules themselves. This guard exists before
// engine/ does: it passes vacuously today and bites on the first line of 0.3.

import test from "node:test";
import assert from "node:assert/strict";
import { jsFilesIn, findViolations, stripCommentsAndStrings } from "./helpers/sources.js";

const engine = () => jsFilesIn("engine");

const BANS = [
  ["class declarations", /\bclass\s+[A-Za-z_$]/],
  ["`this`", /\bthis\b/],
  ["`new`", /\bnew\s+[A-Za-z_$]/],
  ["Map", /\bMap\s*\(/],
  ["Set", /\bSet\s*\(/],
  ["WeakMap/WeakSet", /\bWeak(Map|Set)\b/],
  ["throw", /\bthrow\b/],
  ["try/catch", /\btry\s*\{/],
  ["async", /\basync\b/],
  ["await", /\bawait\b/],
];

for (const [label, pattern] of BANS) {
  test(`engine/ is free of ${label} (ruling 004)`, () => {
    const hits = findViolations(engine(), pattern);
    assert.deepEqual(hits, [], `${label} is not allowed in engine/:\n  ${hits.join("\n  ")}`);
  });
}

test("engine/ divides through idiv(), never bare `/` on integers we care about", () => {
  // A bare `/` is legal JS but produces a float, and floats diverge across
  // languages. We cannot detect intent, so we require that any file using
  // division imports idiv — the reviewable half of the rule.
  const offenders = [];
  for (const file of jsFilesIn("engine")) {
    const code = stripCommentsAndStrings(file.source);
    // A bare `/` between two non-operator characters. Regex literals are the
    // remaining false positive, and engine/ has no reason to contain one.
    const usesDivision = /[\w)\]]\s*\/\s*[\w(]/.test(code);
    const importsIdiv = /idiv/.test(file.source);
    if (usesDivision && !importsIdiv) offenders.push(file.path);
  }
  assert.deepEqual(offenders, [], `division without idiv in:\n  ${offenders.join("\n  ")}`);
});

test("the subset guard actually catches a planted violation", () => {
  const planted = [{ path: "engine/planted.js", source: "class Foo {}\nconst m = new Map();\n" }];
  assert.ok(findViolations(planted, /\bclass\s+[A-Za-z_$]/).length > 0);
  assert.ok(findViolations(planted, /\bMap\s*\(/).length > 0);
});

// --- the engine remembers nothing between calls (CG1b, CG1's class) ----------
//
// CG1 was a module global: `var LAST = {}` in `build-commands.js` held each
// seat's undoable action, and one node process hosts up to 64 rooms, so an
// undo in room B replayed room A's road. Moving that one record into state
// fixed that one record. The sweep for the round after CG63 asked the question
// the item never did — **what else does `engine/` keep between calls?** — and
// found two more in `deputy.js`: the tile the last utility went on, and a
// water-body cache keyed on the TICK AND THE WIDTH, which two rooms of one
// size in one process share outright.
//
// A module-level binding that is written after its declaration is state the
// reducer carries outside `state`, which is three things at once: a leak
// between rooms, a replay that does not reproduce, and a hash the save cannot
// restore. The allowlist below is every one that is allowed to exist, each
// with the reason it is not that: a table filled once at load, or a buffer
// that is re-sized and zeroed on every use.
const CARRIED = {
  "shared/build-hash.js": ["hash"],          // which build this is; `setBuildHash` at boot
  "engine/catalogue.js": ["CATALOGUE"],      // the building table; `setCatalogue` at boot
  "engine/quests.js": ["CATALOGUE"],         // the quest table; loaded from data/ at boot
  "engine/rules.js": ["RULES"],              // the balance numbers; `setRules` at boot
  "engine/reducer.js": ["HANDLERS"],         // the command registrations, written by `register`
  "engine/save.js": ["MIGRATIONS"],          // the migration table, written by `migration`
  "engine/terrain.js": ["STYLE_OCTAVES", "STYLE_RELIEF"],  // lookup tables, filled at load
  "engine/civic.js": ["scratch"],            // re-sized AND zeroed per call (`scratchFor`)
};

test("engine/ and shared/ carry nothing between calls but their tables (CG1b)", () => {
  // **`shared/` as well as `engine/`**, which the first version of this law
  // left out and the sweep the next day caught: non-negotiable 1 names both,
  // the reducer runs over both, and a value kept in `shared/` leaks between
  // rooms exactly as `engine/deputy.js`'s did.
  const offenders = [];
  for (const file of [...jsFilesIn("engine"), ...jsFilesIn("shared")]) {
    const code = stripCommentsAndStrings(file.source);
    const allowed = CARRIED[file.path] ?? [];
    for (const match of code.matchAll(/^(?:export\s+)?(?:var|let)\s+([A-Za-z_$][\w$]*)\s*=/gm)) {
      const name = match[1];
      if (allowed.indexOf(name) >= 0) continue;
      // Written again, anywhere: `name =`, `name.field =` or `name[i] =`.
      const written = new RegExp(
        `^(?!\\s*(?:export\\s+)?(?:var|let|const)\\s)\\s*${name}\\s*(?:=[^=]|\\.[\\w$]+\\s*=[^=]|\\[[^\\]]*\\]\\s*=[^=])`,
        "m",
      );
      if (written.test(code)) offenders.push(`${file.path}: ${name}`);
    }
  }
  assert.deepEqual(offenders, [],
    `engine/ keeps state between calls in:\n  ${offenders.join("\n  ")}\n` +
    "Put it in `state` (hashed, saved, per room) or pass it through the call.");
});

test("the carried-state guard catches a planted global", () => {
  // The instrument, verified: the regex has to see a write that is not the
  // declaration, and must not see the declaration itself as one.
  const planted = [{ path: "engine/planted.js", source: "var LAST = -1;\nfunction f(x) {\n  LAST = x;\n}\n" }];
  const code = stripCommentsAndStrings(planted[0].source);
  assert.match(code, /^\s*LAST\s*=[^=]/m);
  const onlyDeclared = stripCommentsAndStrings("var ONCE = 1;\nfunction g() { return ONCE; }\n");
  assert.doesNotMatch(onlyDeclared, /^(?!\s*(?:export\s+)?(?:var|let|const)\s)\s*ONCE\s*=[^=]/m);
});
