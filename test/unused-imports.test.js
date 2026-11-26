// A name imported and never used (the omissions round, 2026-10-05).
//
// `streets-l3.js` kept `import { houseLots }` after S16a moved the question to
// `unitsOf`, and nothing noticed: the suite was green, the page was right, and
// the file said it still asked the residential ladder what was on a lot. That
// is the shape this project keeps finding from the other end — a module
// imported and never called is a claim the code no longer makes.
//
// So the whole repo, pinned at zero. It is cheap to keep and it says something
// true: every import is a dependency somebody can follow.
//
// The stripper is this file's own, because `stripCommentsAndStrings` removes a
// template literal WHOLE — and `${t("ready")}` is a use of `t`. Strings and
// comments go; what is inside `${}` stays.
//
// **A property is not a use** (M13). `rows.join(", ")` kept
// `import { join } from "node:path"` alive in six tools, which is
// `a-grep-that-counts-a-comment` one layer in: the scan was asking whether the
// NAME appears, and a method call of the same name always makes it appear. The
// match is rejected when a `.` comes before it — with one correction, because
// `...name` has a dot in front of it and IS a use. Measured on the tree
// (2026-10-11): without the spread correction the stricter rule reports 15
// findings of which 9 are spreads; with it, 6 findings and no false ones.

import test from "node:test";
import assert from "node:assert/strict";
import { jsFilesIn, stripButKeepInterpolations, stripCommentsAndStrings } from "./helpers/sources.js";

/** Code with the spread operator flattened, so `...name` cannot be mistaken for
 * a property access by the rule below. Three dots, not one. */
function withoutSpread(code) {
  return code.replace(/\.\.\./g, " ");
}

/** Whether `name` is READ anywhere in this code — a mention after a `.` is a
 * property of something else and not this binding (M13). */
function reads(code, name) {
  return new RegExp(`(?<![.\\w$])\\b${name}\\b`).test(code);
}

/** The local names an import statement binds. */
function boundNames(clause) {
  const names = [];
  const braced = clause.match(/\{([^}]*)\}/);
  if (braced) {
    for (const part of braced[1].split(",")) {
      const bit = part.trim();
      if (bit) names.push((bit.split(/\s+as\s+/).pop() ?? bit).trim());
    }
  }
  for (const part of clause.replace(/\{[^}]*\}/, "").replace(/\*\s+as\s+(\w+)/, "$1").split(",")) {
    const bit = part.trim();
    if (bit) names.push(bit);
  }
  return names.filter((name) => /^[A-Za-z_$][\w$]*$/.test(name));
}

test("no module imports a name it never uses", () => {
  const unused = [];
  for (const dir of ["engine", "client", "shared", "worker", "server", "tools"]) {
    for (const file of jsFilesIn(dir)) {
      const code = withoutSpread(stripButKeepInterpolations(file.source));
      const re = /import\s+([^"';]+?)\s+from\s*["'][^"']*["']/g;
      let m;
      while ((m = re.exec(code)) !== null) {
        const rest = code.slice(0, m.index) + code.slice(m.index + m[0].length);
        for (const name of boundNames(m[1])) {
          if (!reads(rest, name)) unused.push(`${file.path}: ${name}`);
        }
      }
    }
  }
  assert.deepEqual(unused, [],
    `${unused.length} name(s) imported and never used — delete the import, or call it`);
});

/**
 * The same question one line down: a module constant declared and never read.
 *
 * `building-kit.js` kept `TOP = 1.0` after the roof stopped multiplying by it,
 * and nine tools kept `const root = …` after Q167 moved serving the tree into
 * `server/static.js` — where it did something worse than nothing: it kept
 * `join`, `dirname` and `fileURLToPath` LOOKED-AT, so the import census above
 * passed over three dead imports per file.
 *
 * Top-level only, and `const` only. A local in a 200-line function is a
 * different question with a different answer, and `let` is often written to
 * before it is read.
 */
test("no module declares a top-level const it never reads", () => {
  const dead = [];
  for (const dir of ["engine", "client", "shared", "worker", "server", "tools"]) {
    for (const file of jsFilesIn(dir)) {
      const code = withoutSpread(stripButKeepInterpolations(file.source));
      const re = /^const\s+([A-Za-z_$][\w$]*)\s*=/gm;
      let m;
      while ((m = re.exec(code)) !== null) {
        const rest = code.slice(0, m.index) + code.slice(m.index + m[0].length);
        if (!reads(rest, m[1])) dead.push(`${file.path}: ${m[1]}`);
      }
    }
  }
  assert.deepEqual(dead, [],
    `${dead.length} constant(s) declared and never read — delete them, or read them`);
});

/** Options a caller is allowed never to pass, keyed by the FILE that reads one.
 *
 * Each is a knob whose default is the right answer for every caller in the
 * game; a tool, a test or a probe may still set it. Keyed by file and name
 * because a bare name is meaningless — `height` is a city's size in
 * `game.js`, a parapet's in `bridge.js` and the walker's body here, and a test
 * that matches a word rather than a thing reports the wrong file (it did).
 */
const OPTIONAL_BY_DESIGN = {
  "client/life/walker.js: height": "the walker's own body, overridden only by a probe",
  "client/life/walker.js: radius": "the walker's own body, overridden only by a probe",
  "client/world/raymarch.js: far": "the ray's own reach, a library default",
  "client/world/raymarch.js: step": "the ray's own step, a library default",
};

/** Every `options.X ??` read in the three per-frame client layers. */
function defaultedReads() {
  const out = [];
  for (const file of [...jsFilesIn("client/render"), ...jsFilesIn("client/life"),
    ...jsFilesIn("client/world")]) {
    const text = stripCommentsAndStrings(file.source);
    for (const found of text.matchAll(/options\.([A-Za-z][A-Za-z0-9]*)\s*\?\?/g)) {
      out.push({ key: `${file.path}: ${found[1]}`, name: found[1] });
    }
  }
  return out;
}

/** Does anything in `client/` or `tools/` PASS this option? */
function hasWriter(name) {
  return [...jsFilesIn("client"), ...jsFilesIn("tools")].some((w) => {
    // `name:` as a property, or the SHORTHAND `{ name, ... }` — which is how
    // `scene.js` passes `plan`, and the first version of this produced its one
    // false positive by missing it. A read of `options.name` is not a writer.
    const body = stripCommentsAndStrings(w.source).replaceAll(`options.${name}`, "");
    return new RegExp(`\\b${name}\\s*:`).test(body)
      || new RegExp(`[{,]\\s*${name}\\s*[,}]`).test(body);
  });
}

test("an option with a default has somebody who passes it (CG91)", () => {
  // **The rain did not fall for the life of the feature**, because
  // `streaksAround(eye, (options.now ?? 0) / 1000, RAIN)` was called with a
  // `now` nobody ever set: the `?? 0` turned "nobody told me" into a valid
  // time, and the function went on working beautifully on it. Nothing was
  // wrong anywhere; one argument was simply never supplied.
  //
  // So this asks that of every defaulted option in the three client layers
  // that run per frame. A knob with a default and no writer is either dead or
  // a defect waiting for somebody to notice the picture is still.
  const unwritten = defaultedReads()
    .filter((r) => !Object.hasOwn(OPTIONAL_BY_DESIGN, r.key))
    .filter((r) => !hasWriter(r.name))
    .map((r) => r.key);
  assert.deepEqual([...new Set(unwritten)], [],
    `read with a default and never written: ${[...new Set(unwritten)].join(", ")}`);
});

test("and an excused option is still read, so the excuse cannot go stale (CG91)", () => {
  // The list lies the other way round too: an excuse for an option nobody
  // reads any more is a line that outlives its subject, which is the shape
  // `an-excuse-that-stops-being-true` is about.
  const read = new Set(defaultedReads().map((r) => r.key));
  for (const [key, why] of Object.entries(OPTIONAL_BY_DESIGN)) {
    assert.ok(read.has(key), `${key} is excused as "${why}" and nothing reads it any more`);
  }
});
