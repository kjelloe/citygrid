// Purity of engine/ and shared/ — CLAUDE.md non-negotiables 1-3.
//
// Determinism is the whole ballgame: saves, replays, multiplayer, the desync
// detector and the AI soak all rest on `state + commands -> identical state`.
// Every ban here is one way that guarantee has been lost in a sibling project.

import test from "node:test";
import assert from "node:assert/strict";
import { jsFilesIn, findViolations, repoRoot } from "./helpers/sources.js";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const pure = () => [...jsFilesIn("engine"), ...jsFilesIn("shared")];

const BANS = [
  ["Math.random", /\bMath\s*\.\s*random\b/],
  ["Date.now", /\bDate\s*\.\s*now\b/],
  ["new Date", /\bnew\s+Date\b/],
  ["performance.now", /\bperformance\s*\.\s*now\b/],
  ["setTimeout/setInterval", /\bset(Timeout|Interval)\b/],
  ["fetch", /\bfetch\s*\(/],
  // `window` only where it is USED as the global — a facade has windows in
  // it, and a purity check that cannot tell one from the other is a check
  // nobody can keep green (slice E5).
  ["DOM access", /\b(document|localStorage|indexedDB)\b|(?:^|[^.\w])window\s*[.[]|typeof window/],
];

for (const [label, pattern] of BANS) {
  test(`engine/ and shared/ are free of ${label}`, () => {
    const hits = findViolations(pure(), pattern);
    assert.deepEqual(hits, [], `${label} breaks determinism:\n  ${hits.join("\n  ")}`);
  });
}

test("engine/ contains no null literals", () => {
  // The ban is on null *in state*: JSON null becomes nil in Lua and vanishes
  // from tables, which is the nastiest cross-language trap there is.
  // shared/ is exempt because shared/statehash.js has to name null in order to
  // reject it.
  const hits = findViolations(jsFilesIn("engine"), /\bnull\b/);
  assert.deepEqual(hits, [], `null is not allowed in engine/:\n  ${hits.join("\n  ")}`);
});

test("engine/ and shared/ contain no float literals", () => {
  // Integer state only; fixed point at FP = 256 where fractions are needed.
  // Floats drift across languages and across machines.
  const hits = findViolations(pure(), /(?<![\w.])\d+\.\d+(?![\w.])/);
  assert.deepEqual(hits, [], `float literals are not allowed:\n  ${hits.join("\n  ")}`);
});

test("engine/ imports nothing outside engine/ and shared/", () => {
  const offenders = [];
  for (const file of jsFilesIn("engine")) {
    for (const match of file.source.matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = match[1];
      const local = spec.startsWith(".");
      const allowed = local && !/\.\.\/(client|server|worker|vendor|tools)\//.test(spec);
      if (!allowed) offenders.push(`${file.path} -> ${spec}`);
    }
  }
  assert.deepEqual(offenders, [], `engine/ must not depend on adapters:\n  ${offenders.join("\n  ")}`);
});

test("the game has one runtime dependency, and the lockfile says which version", () => {
  // CLAUDE.md 8: **zero runtime dependencies in the game itself**; `three.js` is
  // vendored and pinned, `ws` is the only server one. Nothing tested it, and on
  // 2026-10-27 `ws` went from the exact `8.18.0` to `^8.22.0` with the suite
  // green — a convention held by habit for the life of the project.
  //
  // What is asserted is the invariant rather than the spelling: ONE dependency,
  // and `package-lock.json` resolving it to ONE concrete version, which is what
  // makes `npm ci --omit=dev` on the box reproducible whatever the range says.
  // The range itself is the owner's call — the siblings all carry `^8.18.0`, so
  // a caret is the house style and City Grid was the odd one out.
  const manifest = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const deps = Object.keys(manifest.dependencies ?? {});
  assert.deepEqual(deps, ["ws"], `the game's runtime dependencies are ${deps.join(", ") || "none"}`);

  const lock = JSON.parse(readFileSync(join(repoRoot, "package-lock.json"), "utf8"));
  const locked = lock.packages?.["node_modules/ws"]?.version;
  assert.match(locked ?? "", /^\d+\.\d+\.\d+$/,
    `the lockfile resolves ws to '${locked}', which is not one concrete version`);
  // The range and the lockfile have to be about the same major, or `npm ci`
  // installs something the range would refuse.
  const wanted = manifest.dependencies.ws;
  assert.equal(locked.split(".")[0], wanted.replace(/^[^0-9]*/, "").split(".")[0],
    `package.json wants ${wanted} and the lockfile holds ${locked}`);

  // And the tree this suite is running against, when there is one: a
  // node_modules installed from an older lockfile is how a gate measures a
  // version nobody is shipping.
  const installed = join(repoRoot, "node_modules", "ws", "package.json");
  if (existsSync(installed)) {
    assert.equal(JSON.parse(readFileSync(installed, "utf8")).version, locked,
      "the installed ws is not the one the lockfile pins — run npm ci");
  }

  // A version transcribed into a document is a second answer that goes stale on
  // its own (`citygrid-models-of-code-go-stale`). The record files — `dev-log.md`
  // and the lane files — keep the numbers they were written with; the pages that
  // make a CURRENT claim may name a version only if it is this one.
  for (const doc of ["README.md", "RELEASE.md", "CLAUDE.md", "DEPLOYING.md"]) {
    const text = readFileSync(join(repoRoot, doc), "utf8");
    for (const [, named] of text.matchAll(/\bws[`'"\s(]*[v@]?(\d+\.\d+\.\d+)/g)) {
      assert.equal(named, locked, `${doc} names ws ${named} and the lockfile holds ${locked}`);
    }
  }
});

test("nothing the client ships imports `ws` (X0)", () => {
  // `ws` is the SERVER's one runtime dependency (CLAUDE.md 8, A127, as both
  // sibling games have it). The game in the browser has none, and the way that
  // stays true is a test rather than a habit: a socket transport that reached
  // for `ws` instead of the platform's `WebSocket` would ship a node module to
  // a phone and nobody would notice until the bundle that does not exist failed
  // to build.
  const offenders = [];
  for (const dir of ["client", "engine", "shared", "worker"]) {
    for (const file of jsFilesIn(dir)) {
      if (/from\s+["']ws["']|require\(["']ws["']\)/.test(file.source)) offenders.push(file.path);
    }
  }
  assert.deepEqual(offenders, [], `the client must not depend on ws:\n  ${offenders.join("\n  ")}`);
});

test("worker/ imports nothing outside engine/ and shared/ (W2)", () => {
  // The simulation's thread may not reach for the page: no `client/`, no DOM,
  // no three — and no bare specifier either, because a module worker gets no
  // import map and "three" would simply fail to resolve inside it.
  const offenders = [];
  for (const file of jsFilesIn("worker")) {
    for (const match of file.source.matchAll(/from\s+["']([^"']+)["']/g)) {
      const spec = match[1];
      const local = spec.startsWith(".");
      const allowed = local && !/\.\.\/(client|server|vendor|tools)\//.test(spec);
      if (!allowed) offenders.push(`${file.path} -> ${spec}`);
    }
    for (const pattern of [/\bdocument\b/, /(?:^|[^.\w])window\s*[.[]/, /Math\.random/, /Date\.now/]) {
      if (pattern.test(file.source)) offenders.push(`${file.path}: ${pattern}`);
    }
  }
  assert.deepEqual(offenders, [], `worker/ must be engine and shared only:\n  ${offenders.join("\n  ")}`);
});

test("the purity guard actually catches a planted violation", () => {
  const planted = [{
    path: "engine/planted.js",
    source: "const r = Math.random();\nconst t = Date.now();\nconst f = 0.5;\n",
  }];
  assert.ok(findViolations(planted, /\bMath\s*\.\s*random\b/).length > 0);
  assert.ok(findViolations(planted, /\bDate\s*\.\s*now\b/).length > 0);
  assert.ok(findViolations(planted, /(?<![\w.])\d+\.\d+(?![\w.])/).length > 0);
});

test("banned words in comments and strings do not trip the guard", () => {
  const benign = [{
    path: "engine/benign.js",
    source: '// Math.random is banned here\nconst msg = "Date.now";\nconst n = 1;\n',
  }];
  assert.deepEqual(findViolations(benign, /\bMath\s*\.\s*random\b/), []);
  assert.deepEqual(findViolations(benign, /\bDate\s*\.\s*now\b/), []);
});

// --- the other direction (cityviewer: rulings 032, 037, 040) ----------------
//
// `engine/` may not reach outward, and that has been checked since slice 0.
// The reverse was a habit rather than a rule: the viewer must not reach into
// `engine/` either, because the moment it does, a renderer detail is a
// simulation input and the two can no longer be reasoned about apart. The
// handful of constants the viewer needs are mirrored in
// `client/constants-mirror.js`, which `test/render.test.js` keeps honest.

test("the viewer never imports the engine", () => {
  const offenders = [];
  for (const dir of ["client/world", "client/render", "client/life"]) {
    const root = join(repoRoot, dir);
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      if (!name.endsWith(".js")) continue;
      const source = readFileSync(join(root, name), "utf8");
      for (const line of source.split("\n")) {
        if (!/^\s*import\s/.test(line) && !/\bimport\(/.test(line)) continue;
        if (/["'][^"']*\/engine\//.test(line) || /["']\.\.\/\.\.\/engine\//.test(line)) {
          offenders.push(`${dir}/${name}: ${line.trim()}`);
        }
      }
    }
  }
  assert.deepEqual(offenders, [],
    `the viewer must read state, not the rules that produce it:\n  ${offenders.join("\n  ")}`);
});

/** Source with its comments removed.
 *
 * A purity check reads source text, and source text includes prose. "a window
 * is a window." tripped the DOM rule on a facade module that has never touched
 * a browser (slice E5) — and the answer to a false positive in a rule like this
 * one is never to weaken the rule. */
function code(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
}

test("client/world stays pure: no three, no DOM, no clock", () => {
  // The model is derived and re-derivable (ruling 032). A model that reached
  // for `performance.now` or a canvas would be a model whose value depended on
  // when it was built, and every fixture assertion in test/world.test.js would
  // be measuring the machine.
  const banned = [/from "three"/, /\bdocument\b/, /(?:^|[^.\w])window\s*[.[]/, /typeof window/, /performance\.now/, /Date\.now/, /Math\.random/];
  const offenders = [];
  for (const name of readdirSync(join(repoRoot, "client", "world"))) {
    if (!name.endsWith(".js")) continue;
    const source = code(readFileSync(join(repoRoot, "client", "world", name), "utf8"));
    for (const pattern of banned) {
      if (pattern.test(source)) offenders.push(`client/world/${name}: ${pattern}`);
    }
  }
  assert.deepEqual(offenders, [], offenders.join("\n  "));
});

test("client/world never imports client/render", () => {
  // The model is derived from state and must not depend on how anything is
  // drawn — otherwise the import graph has a cycle waiting in it and a fixture
  // test needs a palette to run. Anything from `render/` that the model needs
  // is HANDED IN: `createGroundColour(state, model, palette)` takes the palette
  // rather than reaching for one.
  const offenders = [];
  for (const name of readdirSync(join(repoRoot, "client", "world"))) {
    if (!name.endsWith(".js")) continue;
    const source = readFileSync(join(repoRoot, "client", "world", name), "utf8");
    for (const line of source.split("\n")) {
      if (/^\s*import\s/.test(line) && /["'][^"']*\/render\//.test(line)) {
        offenders.push(`client/world/${name}: ${line.trim()}`);
      }
    }
  }
  assert.deepEqual(offenders, [], offenders.join("\n  "));
});

test("client/life keeps its own clock and never asks the machine for one", () => {
  // Traffic is renderer-local state (ruling 037) and therefore the one part of
  // cityviewer that remembers something between frames. It is still
  // deterministic: time enters as the delta the caller passes in, which is what
  // makes `?life=0` freeze it and two screenshots identical.
  const source = readFileSync(join(repoRoot, "client", "life", "traffic.js"), "utf8");
  for (const pattern of [/Math\.random/, /performance\.now/, /Date\.now/, /from "three"/]) {
    assert.equal(pattern.test(source), false, `client/life/traffic.js uses ${pattern}`);
  }
});

test("the quality tier never reaches a command (ruling 040)", () => {
  // A tier that changed the simulation would be hashed state, and two players
  // on different tiers would desync on the first month tick.
  const sources = [];
  for (const dir of ["engine", "shared", "worker", "server"]) {
    const root = join(repoRoot, dir);
    if (!existsSync(root)) continue;
    for (const name of readdirSync(root)) {
      if (name.endsWith(".js")) sources.push([`${dir}/${name}`, readFileSync(join(root, name), "utf8")]);
    }
  }
  // Names that can only mean rendering. NOT the bare word "tier": a building's
  // `valueTier` is a game concept and has been since Wave 1, and a test that
  // matches a word rather than a thing fails on the wrong file.
  const banned = /carCap|pedCap|pixelRatio|triangleBudget|shadowMap|antialias|streetChunks|frameMs/;
  const offenders = sources.filter(([, source]) => banned.test(source));
  assert.deepEqual(offenders.map(([n]) => n), [],
    "a rendering preference reached the simulation");

  // And the other half of the promise: the tier is a stored PREFERENCE, so it
  // must not be in the options record either (that is hashed).
  const options = readFileSync(join(repoRoot, "engine", "options.js"), "utf8");
  assert.equal(/quality/.test(options), false, "the quality tier is a game option");
});

test("the modules that node can load are the ones that carry decisions", async () => {
  // Three defects in the cityviewer lane lived where this suite structurally
  // cannot reach: `MARK_LIFT` undefined on a branch below 20 px a tile (V4), an
  // orthographic ray that is exact at the centre of the frame (V5), and an
  // `export … from` that never bound its name (E2). All three were in modules
  // that cannot be loaded here, because node cannot resolve `three`.
  //
  // So the split is deliberate and worth holding: every DECISION lives in a
  // module node can load, and what reaches three is plumbing. This asks the
  // real question — it tries to IMPORT each one — rather than grepping for the
  // import, because a module with no `three` of its own is still unloadable if
  // anything it depends on has one.
  const plumbing = new Set([
    "baker.js", "building-kit.js", "camera.js", "instances.js", "picking.js",
    "scene.js", "sky.js", "street-chunks.js", "streets-l3.js",
  "signs.js",
  // The track (T3): ribbons, a skirt and sleepers. The DECISIONS — where the
  // line is, how wide, where a crossing is — are `client/world/corridors.js`
  // over the rail layer and the rail tiles themselves, both of which node
  // loads and both of which have tests.
  "rails-l3.js",
  // The ink pipeline is three render targets and two materials; the SHADERS
  // and the grade table are in `ink-shaders.js`, which node can read (P2).
  "post-ink.js",
    "style-assets.js", "styles.js", "terrain.js",
  // The surface is a quad a water tile and a transparent material; WHERE the
  // water is, how high and how deep is `client/world/water.js`, which node can
  // load and which is where the tests are (E8).
  "water.js",
  ]);
  const unloadable = [];
  for (const name of readdirSync(join(repoRoot, "client", "render")).sort()) {
    if (!name.endsWith(".js")) continue;
    try {
      await import(`../client/render/${name}`);
    } catch {
      unloadable.push(name);
    }
  }
  const added = unloadable.filter((n) => !plumbing.has(n));
  assert.deepEqual(added, [],
    `these modules can no longer be loaded in node and are now invisible to this suite:\n  ${added.join("\n  ")}`
    + "\n  Move the decision into a module node can load, or add it here deliberately.");
  const gone = [...plumbing].filter((n) => !unloadable.includes(n));
  assert.deepEqual(gone, [], `these load in node now and should leave the list: ${gone.join(", ")}`);
});

test("client/world imports three nowhere at all", () => {
  // The model is derived from state and must be re-derivable in a test, a
  // worker or a tool. One import of three would end that.
  for (const name of readdirSync(join(repoRoot, "client", "world"))) {
    if (!name.endsWith(".js")) continue;
    const source = readFileSync(join(repoRoot, "client", "world", name), "utf8");
    assert.equal(/from "three"/.test(source), false, `client/world/${name} imports three`);
  }
});

test("every module parses, including the ones the suite can never import", () => {
  // **The suite was green with a broken page.** W6a/B11 left a second `const
  // was` in `client/render/scene.js`; nothing in `test/` imports that file,
  // because it imports three.js and node cannot load it — so 1,717 tests
  // passed and the game did not boot. The browser gates caught it, which is
  // forty seconds later and only if one happens to run.
  //
  // `node --check` parses a module without resolving or executing a single
  // import, which is exactly the half that was missing: the renderer's 44
  // files cost 0.65 s to parse and no test can reach them any other way.
  const files = ["client", "worker", "server", "shared", "engine"]
    .flatMap((dir) => jsFilesIn(dir))
    .filter((file) => !file.path.includes("/vendor/"));
  assert.ok(files.length > 100, `only ${files.length} modules found`);
  const broken = [];
  for (const file of files) {
    const result = spawnSync(process.execPath, ["--check", join(repoRoot, file.path)], { encoding: "utf8" });
    if (result.status !== 0) broken.push(`${file.path}: ${(result.stderr ?? "").split("\n")[2] ?? "did not parse"}`);
  }
  assert.deepEqual(broken, [], `modules that do not parse:\n  ${broken.join("\n  ")}`);
});
