// The planning documents are load-bearing, so they are tested like code.
//
// The failure this prevents: an answered question left sitting in the open
// list, a ruling with no reasoning, a document referenced everywhere and
// present nowhere. Drift in the record is harder to notice than drift in code
// and costs more, because every later decision is taken against it.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { readDoc, docExists, repoRoot } from "./helpers/sources.js";
import { SETS } from "../tools/gates.mjs";
import { PALETTES } from "../client/render/palettes.js";
import { PLAYER_COLOURS } from "../client/render/palette.js";

const REQUIRED_DOCS = [
  "README.md",
  "CLAUDE.md",
  "dev-log.md",
  "plan-v1.md",
  "specs/gamedesign.md",
  "specs/plan.md",
  "specs/referencedata.md",
  "specs/art-direction.md",
  "specs/engine/README.md",
  "workitems-cityviewer.md",
  "workitems-mainline.md",
  "workitems-measurement.md",
  "workitems-film.md",
  "workitems-worker.md",
  // The three lanes P59 added (2026-09-10). Listed here for the reason the
  // others are: a plan nothing points at is a plan that quietly stops being
  // true, and `plan-v1.md` names all seven.
  "workitems-navigation.md",
  "workitems-world.md",
  "workitems-behaviour.md",
  // The three lanes and the study this list had missed (M7, 2026-10-04). They
  // exist, `plan-v1.md` names them, and a plan nothing points at quietly stops
  // being true — which is the whole reason this list is a test.
  "workitems-transport.md",
  "workitems-rules.md",
  "workitems-multiplayer.md",
  // The milestones (P113, 2026-10-09): v1.0 is the Multiplayer MVP deployed and
  // played once, v1.1 the details and balance, v1.2 scale and operations. It
  // owns the definition of done and the order; every item in it points at a
  // lane file for its tests and gates. This list is what noticed it existed.
  "workitems-v1.md",
  // The box (M12, 2026-10-09). A playbook that goes stale is a box that will
  // not start, and `test/deploy.test.js` holds its table against the variables
  // `server/config.js` actually reads.
  "DEPLOYING.md",
  "specs/transport-and-landmarks.md",
];

/** cityviewer's specification (ruling 032). The README is its index and every
 * file has to be listed there, or a document exists that nothing points at. */
const ENGINE_DIR = "specs/engine";

/** `dev-prompts.md` and `dev-questions.md` are LOCAL, by Kjell's decision
 * (P24): they are in `.gitignore` and untracked, so a fresh clone does not have
 * them. The checks below are still the ones that keep the decision record
 * honest, so they run wherever the files are — and skip, loudly, where they are
 * not, rather than turning a clean clone's suite red. */
const LOCAL_DOCS = ["dev-prompts.md", "dev-questions.md"];
const haveLocalDocs = LOCAL_DOCS.every((doc) => docExists(doc));

test("the local documents stay out of git", () => {
  // Kjell's call (P24, reaffirmed P28): these are working notes and the repo is
  // public. `.gitignore` lists them, but gitignore does not untrack — they were
  // committed for the life of the project before anyone noticed, and a
  // `git add -f`, a new clone with a stale ignore file, or a rename would put
  // them back just as quietly.
  //
  // A rule nobody enforces is a suggestion, so this enforces it.
  if (!existsSync(join(repoRoot, ".git"))) return;   // a tarball, not a checkout
  const tracked = execFileSync("git", ["ls-files", "--", ...LOCAL_DOCS], {
    cwd: repoRoot, encoding: "utf8",
  }).split("\n").filter(Boolean);
  assert.deepEqual(tracked, [],
    `these are tracked and must not be: ${tracked.join(", ")}. `
    + "Untrack with: git rm --cached <file>  (the file stays on disk)");

  const ignored = readFileSync(join(repoRoot, ".gitignore"), "utf8");
  for (const doc of LOCAL_DOCS) {
    assert.ok(ignored.split("\n").some((line) => line.trim() === doc),
      `${doc} is not in .gitignore, so the next 'git add -A' takes it`);
  }
});

/** Working files under `reports/` that a reviewer or a probe produced and
 * nobody meant to keep: gate transcripts and the scratch captures a slice takes
 * while it is looking at something. The artefacts a slice DELIVERS — the perf
 * cards, the compare sheet, the overlay shots, `i18n-review.md` — stay. */
const SCRATCH = ["reports/review*.log", "reports/tmp/", "tmp/"];

test("the reviewer's scratch stays out of git", () => {
  // Same argument as the local documents above and a different shape of leak:
  // `reports/review3-*.log` is seven gate transcripts and `reports/tmp/` four
  // PNGs a probe wrote while somebody was looking at a bug, all committed by a
  // `git add -A` at the end of a long session (M5). Patterns rather than names,
  // because the next review round writes `review4-` and would slip through a
  // list.
  //
  // **`tmp/` was added in M12b's sweep, and it had four more PNGs in it.** The
  // guard named `reports/tmp/` — the place the leak had been found — and the
  // same probe output one directory up was tracked for eleven days (committed
  // with `slice-S20`). A pattern list that describes WHERE is a list that
  // catches the leak it already caught.
  if (!existsSync(join(repoRoot, ".git"))) return;   // a tarball, not a checkout
  const tracked = execFileSync("git", ["ls-files", "--", ...SCRATCH], {
    cwd: repoRoot, encoding: "utf8",
  }).split("\n").filter(Boolean);
  assert.deepEqual(tracked, [],
    `scratch is tracked and must not be: ${tracked.join(", ")}. `
    + "Untrack with: git rm --cached <path>  (the file stays on disk)");

  const ignored = readFileSync(join(repoRoot, ".gitignore"), "utf8").split("\n").map((l) => l.trim());
  for (const pattern of SCRATCH) {
    assert.ok(ignored.includes(pattern),
      `${pattern} is not in .gitignore, so the next 'git add -A' takes it`);
  }
});

test("every required document exists", () => {
  const missing = REQUIRED_DOCS.filter((doc) => !docExists(doc));
  assert.deepEqual(missing, [], `missing documents: ${missing.join(", ")}`);
});

// Rows are `| Q7 | ...` in plan-v1.md and `| **Q7** | ...` in dev-questions.md.
function questionIds(markdown) {
  const ids = new Set();
  for (const match of markdown.matchAll(/^\|\s*\*{0,2}(Q\d+)\*{0,2}\s*\|/gm)) ids.add(match[1]);
  return ids;
}

test("open questions agree between plan-v1.md and dev-questions.md", { skip: haveLocalDocs ? false : "dev-questions.md is local and not in this checkout" }, () => {
  const planQuestions = questionIds(readDoc("plan-v1.md").split("## Open questions")[1] ?? "");
  const openSection = readDoc("dev-questions.md").split("# OPEN QUESTIONS")[1];
  assert.ok(openSection, "dev-questions.md must have an OPEN QUESTIONS section at the bottom");
  const openQuestions = questionIds(openSection);

  const onlyInPlan = [...planQuestions].filter((id) => !openQuestions.has(id));
  const onlyInQuestions = [...openQuestions].filter((id) => !planQuestions.has(id));

  assert.deepEqual(onlyInPlan, [], `open in plan-v1.md but not in dev-questions.md: ${onlyInPlan}`);
  assert.deepEqual(onlyInQuestions, [], `open in dev-questions.md but not in plan-v1.md: ${onlyInQuestions}`);
  // Empty is a legitimate state — P100 answered all nine at once — but only when
  // it SAYS so. The thing this guards against is the section being emptied or
  // deleted by accident, which looks exactly the same from here.
  assert.ok(openQuestions.size > 0 || /deliberately empty/i.test(openSection),
    "the open list is empty and does not say it is deliberately empty");
});

test("answered questions have left the open section", { skip: haveLocalDocs ? false : "dev-questions.md is local and not in this checkout" }, () => {
  const doc = readDoc("dev-questions.md");
  const [answered, open] = doc.split("# OPEN QUESTIONS");
  assert.ok(/^### A\d+/m.test(answered), "answered rulings live above the open section");
  assert.ok(!/\bCHOSEN\b/.test(open), "an answered question is still sitting in the open section");
});

test("every ruling carries its source, status and enforcement", () => {
  const dir = join(repoRoot, "specs", "rulings");
  const files = readdirSync(dir).filter((name) => name.endsWith(".md"));
  assert.ok(files.length > 0, "there should be at least one ruling");

  for (const name of files) {
    const body = readDoc(join("specs", "rulings", name));
    assert.match(body, /^# Ruling \d+ —/m, `${name} needs a "# Ruling NNN — title" heading`);
    assert.match(body, /\*\*Date:\*\*/, `${name} needs a date`);
    assert.match(body, /\*\*Source:\*\*/, `${name} needs a source prompt`);
    assert.match(body, /\*\*Status:\*\*/, `${name} needs a status`);
    assert.match(body, /^## Why$/m, `${name} needs its reasoning — a ruling without why cannot be revisited`);
    assert.match(body, /^## Enforced by$/m, `${name} must say where it is enforced`);
  }
});

test("ruling filenames and headings agree on the number", () => {
  const dir = join(repoRoot, "specs", "rulings");
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".md"))) {
    const fromName = name.slice(0, 3);
    const body = readDoc(join("specs", "rulings", name));
    const fromHeading = body.match(/^# Ruling (\d+)/m)[1];
    assert.equal(fromHeading, fromName, `${name} heading says ruling ${fromHeading}`);
  }
});

test("dev-prompts.md numbers its prompts without gaps", { skip: haveLocalDocs ? false : "dev-prompts.md is local and not in this checkout" }, () => {
  const ids = [...readDoc("dev-prompts.md").matchAll(/^## P(\d+) —/gm)].map((m) => Number(m[1]));
  assert.ok(ids.length > 0, "there should be at least one recorded prompt");
  assert.deepEqual(ids, ids.map((_, i) => i + 1), `prompt numbering has a gap: ${ids}`);
});

test("the chosen style is specified, not merely named", () => {
  // Replaces the gate that used to block the content lane. §3 was empty until
  // the probe reported; now that it is written, what matters is that it says
  // enough to build content against.
  const art = readDoc("specs/art-direction.md");
  assert.match(art, /^## 3\. The chosen style/m, "art-direction §3 must exist");
  assert.doesNotMatch(art, /Empty until probe/, "§3 is settled — ruling 022");
  for (const heading of ["Palette", "Lighting rig", "Silhouette rules", "Ladders"]) {
    assert.ok(art.includes(heading), `§3 must specify the ${heading.toLowerCase()}`);
  }
});

test("the documented palette matches the code", () => {
  // A palette written down in one place and implemented in another is two
  // palettes. Every hex the art direction quotes has to be a hex the renderer
  // actually uses, or the content lane builds against a document that lies.
  const art = readDoc("specs/art-direction.md");
  const section = art.slice(art.indexOf("### 3.1 Palette"), art.indexOf("### 3.2"));
  const quoted = new Set([...section.matchAll(/`(0x[0-9a-f]{6})`/g)].map((m) => m[1]));
  assert.ok(quoted.size > 20, `only ${quoted.size} colours documented — §3.1 looks truncated`);

  const plain = PALETTES.plain;
  const real = new Set([
    plain.sky, plain.road, plain.roadMark, plain.wire, plain.lamp, plain.tree,
    plain.lawn, plain.civic,
    ...plain.terrain, ...plain.zone.slice(1),
    ...plain.roof.house, ...plain.roof.flat,
    ...PLAYER_COLOURS.slice(1),
  ].map((v) => `0x${v.toString(16).padStart(6, "0")}`));

  const stale = [...quoted].filter((hex) => !real.has(hex));
  assert.deepEqual(stale, [], `art-direction quotes colours the renderer does not use: ${stale}`);
});

// --- cityviewer ---------------------------------------------------------------

function engineDocs() {
  return readdirSync(join(repoRoot, ENGINE_DIR)).filter((n) => n.endsWith(".md") && n !== "README.md");
}

test("every cityviewer document is indexed by the engine README", () => {
  const index = readDoc(join(ENGINE_DIR, "README.md"));
  const unlisted = engineDocs().filter((name) => !index.includes("`" + name + "`"));
  assert.deepEqual(unlisted, [], `specs/engine documents missing from the README index: ${unlisted}`);
  assert.ok(engineDocs().length >= 12, "the specification is twelve documents plus the index");
});

test("every decision cityviewer settled names a ruling that exists", () => {
  // 12-decisions.md carries a table of choice → ruling number. A number in
  // that table with no file behind it is a decision taken and not written down
  // — the drift rulings exist to prevent.
  const decisions = readDoc(join(ENGINE_DIR, "12-decisions.md"));
  const table = decisions.slice(decisions.indexOf("| Decision |"), decisions.indexOf("The sections below"));
  const cited = new Set([...table.matchAll(/\| (\d{3})(?: \(amends \d{3}\))? \|$/gm)].map((m) => m[1]));
  assert.ok(cited.size >= 9, `only ${cited.size} rulings cited — the settled table looks truncated`);
  const files = readdirSync(join(repoRoot, "specs", "rulings"));
  const missing = [...cited].filter((n) => !files.some((f) => f.startsWith(n + "-")));
  assert.deepEqual(missing, [], `rulings cited by 12-decisions.md with no file: ${missing}`);
});

test("a recent ruling points back at the specification it came from", () => {
  // 032 onward were written from specs/engine; a later edit that drops the
  // pointer leaves a ruling nobody can trace to its design. 045 is the first
  // ruling past 032 that is the SIMULATION's rather than the renderer's, so
  // the requirement is "cite the document that specifies you" and only a
  // renderer ruling has to cite specs/engine/ in particular.
  const files = readdirSync(join(repoRoot, "specs", "rulings")).filter((f) => Number(f.slice(0, 3)) >= 32);
  assert.ok(files.length >= 9, "rulings 032-040 should exist");
  for (const name of files) {
    const body = readDoc(join("specs", "rulings", name));
    assert.match(body, /specs\/[a-z0-9-]/, `${name} cites no specification at all`);
    if (!/client\/(world|render|life)\//.test(body)) continue;
    assert.ok(body.includes("specs/engine/"), `${name} is the renderer's and does not cite specs/engine/`);
  }
});

test("plan-v1 carries the cityviewer lane the roadmap describes", () => {
  const plan = readDoc("plan-v1.md");
  const roadmap = readDoc(join(ENGINE_DIR, "11-roadmap.md"));
  const slices = new Set([...roadmap.matchAll(/^\| \*\*([EPV]\d)\*\* \|/gm)].map((m) => m[1]));
  assert.ok(slices.size >= 14, `roadmap lists ${slices.size} slices — expected the E, V and P series`);
  const missing = [...slices].filter((id) => !new RegExp("^\\| \\*\\*" + id + "\\*\\* \\|", "m").test(plan));
  assert.deepEqual(missing, [], `slices in the roadmap with no row in plan-v1.md: ${missing}`);
});

test("cityviewer's settled constants agree across the specification", () => {
  // The frame (04), the decisions table (12) and ruling 035 all state the tile
  // size; the relief step is in 12 and ruling 038. One number, three places.
  const model = readDoc(join(ENGINE_DIR, "04-city-model.md"));
  const decisions = readDoc(join(ENGINE_DIR, "12-decisions.md"));
  assert.match(model, /20 m is settled/, "04-city-model must record the settled tile size");
  assert.match(decisions, /\| D2 tile \| 20 m \|/, "12-decisions must settle D2 at 20 m");
  assert.match(readDoc("specs/rulings/035-a-tile-is-twenty-metres.md"), /TILE_M = 20/);
  assert.match(decisions, /\| D7 relief \| 0\.5 m per elevation step/);
  assert.match(readDoc("specs/rulings/038-relief-is-half-a-metre-a-step.md"), /RELIEF_M = 0\.5/);
});

test("every cityviewer work item is a slice in plan-v1", () => {
  // The hand-off names slices by id; an id with no row in the plan is work
  // nobody scheduled and nobody will tick.
  const items = [...readDoc("workitems-cityviewer.md").matchAll(/^### ([EPV]\d) —/gm)].map((m) => m[1]);
  assert.ok(items.length >= 12, `only ${items.length} work items`);
  const plan = readDoc("plan-v1.md");
  const missing = items.filter((id) => !new RegExp("^\\| \\*\\*" + id + "\\*\\* \\|", "m").test(plan));
  assert.deepEqual(missing, [], `work items with no plan-v1 row: ${missing}`);
});

test("ruling 040's tier table is the one in the data (R2)", () => {
  // The ruling said 200k/80k for two slices after E5 measured them at
  // 320k/140k. A table in a document describing numbers in a file is the same
  // defect class as a cost table describing code elsewhere — nothing goes red
  // when the file moves under it.
  const ruling = readdirSync(join(repoRoot, "specs", "rulings"))
    .filter((n) => n.startsWith("040"))
    .map((n) => readFileSync(join(repoRoot, "specs", "rulings", n), "utf8"))
    .join("\n");
  const data = JSON.parse(readFileSync(join(repoRoot, "data", "cityviewer.json"), "utf8")).tiers;
  const thousands = (n) => `${Math.round(n / 1000)}k`;
  for (const [name, tier] of Object.entries(data)) {
    const row = ruling.split("\n").find((l) => l.trim().startsWith(`| ${name[0].toUpperCase()}${name.slice(1)} |`));
    assert.ok(row, `ruling 040 has no row for the ${name} tier`);
    assert.ok(row.includes(thousands(tier.budget)),
      `ruling 040's ${name} row does not say ${thousands(tier.budget)}: ${row.trim()}`);
    const chunks = tier.streetChunks === 0 ? "none" : String(tier.streetChunks);
    assert.ok(row.includes(chunks),
      `ruling 040's ${name} row does not say ${chunks} street chunks: ${row.trim()}`);
    // The frame target, added to the table in D5. It was in the data file and
    // in no document at all, which is how it stayed at the refresh interval —
    // 16 ms against a 16.666 ms frame — for the life of the governor, giving up
    // the whole ladder on a machine at a locked 60 fps.
    assert.ok(row.includes(`${tier.frameMs} ms`),
      `ruling 040's ${name} row does not say its ${tier.frameMs} ms frame target: ${row.trim()}`);
  }
});

test("no tier aims at the refresh interval it is trying to hit", () => {
  // The defect D5 fixed, guarded where the number lives rather than only where
  // the governor reads it. `p95 <= target` is the whole test and a 60 Hz
  // display delivers 16.666 ms, so a target of 16 is unmeetable — and silent,
  // because the picture degrades while the frame time stays perfect.
  const tiers = JSON.parse(readFileSync(join(repoRoot, "data", "cityviewer.json"), "utf8")).tiers;
  for (const [name, tier] of Object.entries(tiers)) {
    for (const hz of [30, 60, 120, 144]) {
      const interval = 1000 / hz;
      assert.ok(Math.abs(tier.frameMs - interval) > 0.5,
        `the ${name} tier's ${tier.frameMs} ms target is the ${hz} Hz interval (${interval.toFixed(2)} ms)`);
    }
  }
});

test("the README names every gate a slice has to run", () => {
  const readme = readDoc("README.md");
  for (const gate of [
    "budget_gate", "walkthrough", "passability", "lanes_dump",
    "a11y_smoke", "lobby_smoke", "serve_smoke", "offline_smoke", "update_smoke",
  ]) {
    assert.match(readme, new RegExp(`tools/${gate}`), `the README does not name ${gate}`);
  }
});

// --- the release page (slice M3) ---------------------------------------------
//
// A page that says what the game IS at this commit, for a player and for the
// next developer. The rest of the documents say what it is meant to be; this one
// says what was true when somebody last looked, which is a different claim and
// the only one a reader can check.

test("RELEASE.md exists and names the commit it describes", () => {
  assert.ok(docExists("RELEASE.md"), "there is no release page");
  const release = readDoc("RELEASE.md");
  assert.match(release, /^- \*\*Commit:\*\* `[0-9a-f]{7,40}`/m,
    "the release page does not name a commit");
});

test("the release page's commit is a commit that exists", () => {
  // Not "is HEAD": the page is written at the release commit and every commit
  // after it makes the page one older, which is normal and not a failure. What
  // would be a lie is a SHA that is not in the history at all.
  const sha = /^- \*\*Commit:\*\* `([0-9a-f]{7,40})`/m.exec(readDoc("RELEASE.md"))[1];
  const known = execFileSync("git", ["cat-file", "-t", sha], { cwd: repoRoot, encoding: "utf8" }).trim();
  assert.equal(known, "commit", `${sha} is a ${known}, not a commit`);
});

const STALE_AT = 50;

test("the release page says how far behind HEAD it is, and is not a hundred commits stale", () => {
  // A warning up to `STALE_AT`, a FAILURE past it (M7). M3 asked for a note
  // rather than a failure, and it was right: a release page is stale the moment
  // the next slice lands, and a test that goes red for one commit would be
  // re-dated rather than read. But the note is only a note while somebody is
  // reading it — this page described a commit **122 behind HEAD**, through
  // twenty-five balance eras, and every number on it was from a game that no
  // longer existed.
  const sha = /^- \*\*Commit:\*\* `([0-9a-f]{7,40})`/m.exec(readDoc("RELEASE.md"))[1];
  const behind = Number(execFileSync("git", ["rev-list", "--count", `${sha}..HEAD`],
    { cwd: repoRoot, encoding: "utf8" }).trim());
  if (behind > 0) {
    console.log(`      note: RELEASE.md describes ${sha}, ${behind} commit(s) behind HEAD`);
  }
  assert.ok(behind <= STALE_AT,
    `RELEASE.md describes ${sha}, ${behind} commits behind HEAD — re-measure it and name this commit`);
});

test("every lane file on disk is one this list knows about", () => {
  // The direction that rots. `REQUIRED_DOCS` proves the documents it names
  // exist; nothing proved it NAMES the documents that exist, and the list has
  // been three lanes short twice — P59 added three and M7 found them missing
  // five slices later. A lane file nothing points at is a plan that quietly
  // stops being true, which is the whole reason the list is a test.
  const lanes = readdirSync(repoRoot).filter((name) => /^workitems-.*\.md$/.test(name)).sort();
  assert.ok(lanes.length > 8, `only ${lanes.length} lane files — this is scanning nothing`);
  const unlisted = lanes.filter((name) => !REQUIRED_DOCS.includes(name));
  assert.deepEqual(unlisted, [],
    `these lanes exist and REQUIRED_DOCS does not name them: ${unlisted.join(", ")}`);
});

test("a declared licence has its text, and the text names a holder", () => {
  // `package.json` has carried `"license": "MIT"` since the first commit;
  // `README.md` said the text would arrive "with the first code" and it never
  // did — for the life of the project, with v1.0 about to be a public release.
  // A licence field with no file is a claim with nothing behind it, which is the
  // same shape as a port three files agreed on and nobody had claimed.
  const manifest = JSON.parse(readDoc("package.json"));
  assert.ok(manifest.license, "package.json declares no licence");
  const text = readDoc("LICENSE");
  assert.ok(text.includes(manifest.license),
    `package.json says ${manifest.license} and LICENSE does not mention it`);
  assert.match(text, /Copyright \(c\) \d{4} \S/, "the licence names no copyright holder");
  assert.ok(readDoc("README.md").includes("LICENSE"), "the README does not point at the licence");
});

test("every lane file says where it stands, and names open items it actually has", () => {
  // Written 2026-10-14. A lane file is between 180 and 1,500 lines and the
  // status of an item is in its HEADING, so the question a reader actually
  // arrives with — is anything open in here, and what — could only be answered
  // by scanning the whole file. Each lane now opens with a status block; this
  // keeps the convention alive (`an-authored-convention-needs-a-test`) and
  // checks the one thing in it that can rot silently: an open item named in the
  // block but not in the file, which is how an item quietly moves lane.
  const lanes = readdirSync(repoRoot).filter((name) => /^workitems-.*\.md$/.test(name)).sort();
  for (const lane of lanes) {
    const text = readDoc(lane);
    const block = /^\*\*Status (\d{4}-\d{2}-\d{2})[^\n]*\n([\s\S]*?)(?=\n## )/m.exec(text);
    assert.ok(block, `${lane} has no "**Status <date>" block above its first item`);
    assert.ok(block.index < text.indexOf("\n## "),
      `${lane}'s status block is not above the first item`);
    // `workitems-v1.md` is the milestone index: its rows are V-numbers that live
    // in a table rather than in headings, and cityviewer's lane is closed.
    if (lane === "workitems-v1.md") continue;
    const rows = block[2].split("\n").filter((line) => line.startsWith("| **"));
    for (const row of rows) {
      const id = /^\| \*\*([A-Z]{1,2}\d+[a-z]?)\*\*/.exec(row);
      assert.ok(id, `${lane}: an open row does not start with an item id: ${row.slice(0, 60)}`);
      // **An audit's items have their page in the audit** (2026-11-13).
      // `CG1`–`CG94` are fastengine's, each with `file:line`, a repro and a
      // suggested fix in their own doc; this project points at that doc rather
      // than copying ninety-four items into a lane file, so what is asserted
      // for a `CG` id is that the lane says where to read it. Anything else —
      // every id this project wrote — keeps the heading rule.
      if (/^CG\d+$/.test(id[1])) {
        assert.match(text, /fastengine\/specs\/handoff\/citygrid\.md/,
          `${lane} lists ${id[1]} as open and never says where the audit's page is`);
        continue;
      }
      assert.match(text, new RegExp(`^#+ ~{0,2}${id[1]}[~ ]`, "m"),
        `${lane} lists ${id[1]} as open and has no heading for it`);
    }
  }
});

test("the documents count the gate sets the runner actually has", () => {
  // Prose that carries a NUMBER about the code is prose that goes stale in
  // silence: `RELEASE.md` and `README.md` both said "ten gate sets" an hour
  // after M9 split `sim` into `sim` and `sweep`, and nothing could see it. The
  // count comes from `SETS` rather than from a literal here, so this says so
  // the next time a set is added as well.
  const sets = Object.keys(SETS).filter((name) => name !== "all");
  const words = ["one", "two", "three", "four", "five", "six", "seven", "eight",
    "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
    "seventeen", "eighteen", "nineteen", "twenty"];
  const spelled = words[sets.length - 1];
  assert.ok(spelled, `${sets.length} sets, and nobody wrote a word for that many`);
  for (const doc of ["RELEASE.md", "README.md"]) {
    const text = readDoc(doc);
    const claimed = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\s+(?:gate\s+)?sets\b/i
      .exec(text);
    assert.ok(claimed, `${doc} does not say how many gate sets there are`);
    assert.equal(claimed[1].toLowerCase(), spelled,
      `${doc} says "${claimed[1]} sets" and the runner has ${sets.length}: ${sets.join(", ")}`);
  }
});

test("a balance report's two halves agree with each other", () => {
  // **They did not, for era 29, and nothing checked.** `sim_sweep` writes
  // `reports/balance-era<N>.md` and `.json` from one run, two `writeFile` calls
  // apart — and `1f13ee7` committed an `.md` whose medians were the slice's
  // after-arm beside a `.json` whose medians were the arm BEFORE it (steady-64
  // 1,710 against 1,602, which is era 28's number). The prose half was the one
  // every document quotes, so the project was right by luck for two days; a
  // `gates.mjs all` run rewrote the `.json` and that is how it came out.
  //
  // The era in the filename is not enough to tell them apart, because the era is
  // bumped before the measuring arm runs. So: the two files are one
  // measurement, and this is the only thing that says so.
  const files = readdirSync(join(repoRoot, "reports"))
    .filter((name) => /^balance-era\d+\.json$/.test(name)).sort();
  assert.ok(files.length > 10, `only ${files.length} balance reports — this is scanning nothing`);
  const problems = [];
  for (const name of files) {
    const report = JSON.parse(readFileSync(join(repoRoot, "reports", name), "utf8"));
    const prose = name.replace(/\.json$/, ".md");
    const md = readFileSync(join(repoRoot, "reports", prose), "utf8");
    for (const [config, entry] of Object.entries(report.configs ?? {})) {
      const row = new RegExp(`## ${config}\\b[\\s\\S]*?\\| population \\| (\\d+) \\| (\\d+) \\| (\\d+) \\|`).exec(md);
      if (!row) { problems.push(`${prose} has no population row for ${config}`); continue; }
      const said = row.slice(1, 4).map(Number);
      const held = entry.summary?.population ?? [];
      if (said.join() !== held.join()) {
        problems.push(`${name} ${config}: the table says ${said.join("/")} and the data says ${held.join("/")}`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join("; "));
});

test("a region report's two halves agree with each other too (X4g)", () => {
  // The same rule for the four-seat sweep, written at the same time as the
  // sweep rather than after an era got it wrong. Its table is one row per ARM
  // rather than one block per configuration, and the column held against the
  // data is the treasury spread — the measure the whole sweep exists for, so a
  // prose half that drifted from it would be the one number worth catching.
  const files = readdirSync(join(repoRoot, "reports"))
    .filter((name) => /^region-era\d+\.json$/.test(name)).sort();
  const problems = [];
  for (const name of files) {
    const report = JSON.parse(readFileSync(join(repoRoot, "reports", name), "utf8"));
    const md = readFileSync(join(repoRoot, "reports", name.replace(/\.json$/, ".md")), "utf8");
    for (const [key, entry] of Object.entries(report.configs ?? {})) {
      const [config, arm] = key.split("/");
      const block = new RegExp(`## ${config}\\b[\\s\\S]*?(?=\\n## |$)`).exec(md);
      if (!block) { problems.push(`${name}: no ${config} block in the prose`); continue; }
      const row = new RegExp(`\\| \`${arm}\` \\|[^|]*\\|[^|]*\\|[^|]*\\| (\\d+)% \\|`).exec(block[0]);
      if (!row) { problems.push(`${name}: no ${arm} row under ${config}`); continue; }
      if (Number(row[1]) !== entry.summary.treasurySpread) {
        problems.push(`${name} ${key}: the table says ${row[1]}% and the data says `
          + `${entry.summary.treasurySpread}%`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join("; "));
});

test("the release page carries the numbers a reader would otherwise have to run", () => {
  const release = readDoc("RELEASE.md");
  // The ERA comes from the data, not from a literal here. This test carried
  // `"era 1"` for five eras and the page carried it with them: a test written
  // as a transcription of a line protects whatever the line got wrong (P91).
  const era = JSON.parse(readFileSync(join(repoRoot, "data", "balance.json"), "utf8")).era;
  for (const wanted of ["./run.sh", "./test.sh", "gates.mjs", `era ${era}`, "dev-log.md"]) {
    assert.ok(release.includes(wanted) || release.includes(wanted.replace("./", "")),
      `the release page never mentions ${wanted}`);
  }
  // The tier budgets, which are the numbers every other measurement is against.
  const tiers = JSON.parse(readFileSync(join(repoRoot, "data", "cityviewer.json"), "utf8")).tiers;
  for (const [name, tier] of Object.entries(tiers)) {
    assert.ok(release.includes(tier.budget.toLocaleString("en-GB")) || release.includes(String(tier.budget)),
      `the release page does not carry the ${name} tier's budget of ${tier.budget}`);
    assert.ok(release.includes(`${tier.frameMs} ms`),
      `the release page does not carry the ${name} tier's ${tier.frameMs} ms frame target`);
  }
});

test("the release page's open-question count matches dev-questions.md",
  { skip: haveLocalDocs ? false : "dev-questions.md is local and not in this checkout" }, () => {
  // The one number on the page that rots silently: "what is known to be
  // missing" is a count of the open list, and the open list grows every slice.
  const open = (readDoc("dev-questions.md").split("# OPEN QUESTIONS")[1]
    .match(/^\| \*\*Q\d+\*\*/gm) ?? []).length;
  // "No open questions" is a count too, and it is the one the page will carry
  // least often — the regex that only reads digits made an empty list unsayable.
  const page = readDoc("RELEASE.md");
  // "1 open question" is a count as well, and the list reaches one more often
  // than it reaches none.
  const claimed = /(\d+)\s+open questions?/i.exec(page)
    ?? (/\bno\s+open\s+questions\b/i.test(page) ? [null, "0"] : undefined);
  assert.ok(claimed, "the release page does not say how many questions are open");
  assert.equal(Number(claimed[1]), open,
    `the page says ${claimed[1]} open questions and dev-questions.md has ${open}`);
});
