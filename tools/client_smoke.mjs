// Client smoke: does the real client render a real city without complaining?
//
// A separate layer from the unit suite on purpose (plan.md §11): it needs a
// browser, it is slow, and it catches a different class of fault — a module
// that throws on load, a shader that fails to compile, a renderer that draws
// nothing. None of those are visible to `node --test`.
//
// SwiftShader, so frame times mean nothing here. Correctness only.
//
// Usage: node tools/client_smoke.mjs

import { shoot } from "./screenshot.mjs";
import { pixdiff, describeDiff } from "./lib/pixdiff.mjs";
import { CIVIC_DEFS } from "../client/world/civic-spec.js";

/** Draw calls that are not one of the civic pools: the terrain, the water, the
 * sky, the markings, the wires and the zoned-lot pools.
 *
 * Measured at T2 as 69 and restated at H3/H8 as **73**. The city grew two kinds
 * of thing it had never contained: era 17 taught the deputy to plant **parks**
 * and build **police stations**, so a twelve-year city now has park furniture in
 * it and B3b's **patrol cars** on a beat — pools that only exist when the
 * buildings that need them do. The ceiling was 97 and the frame draws 101.
 *
 * **74 at S13**, and this one is a pool rather than a city: a bridge's deck
 * cannot be a colour of the terrain mesh the way every other road is, because
 * under a deck the terrain is the riverbed (ruling 047). One more pool, one
 * more draw, whether or not the city has a crossing in it.
 *
 * **75 at A114**, the same way: a fire's smoke is denser and more opaque than a
 * chimney's, and both numbers are compiled into the shader — so "louder for a
 * fire only" is a second material, and a second material is a second pool.
 *
 * **76 at A115**, the rain's pool. It is empty from the city camera — the
 * streaks are drawn on foot, where they can be seen — and an empty pool is
 * hidden rather than drawn, so this costs a draw only in the rain at street
 * level. The ceiling counts the pool either way.
 *
 * This is the contents of a city changing, not instancing breaking, which is
 * what the message below would otherwise be telling somebody at two in the
 * morning. */
const DRAW_BASE = 76;

// Declared here rather than imported: client/render/* imports the bare
// specifier "three", which only the browser's importmap resolves. A Node tool
// that reaches into the renderer would need a loader, and the point of this
// script is to drive the client from outside, as a browser does.
const CHECKS = [
  { style: "plain", span: 0, post: false },
  { style: "plain", span: 9, post: false },
  { style: "pixel", span: 9, post: true },
  { style: "painted", span: 9, post: false },
];

/** **What the outline actually changes** (CG77, fastengine's review).
 *
 * The edge test compared the centre's sRGB-ENCODED luma with the raw LINEAR
 * luma of its right and upper neighbours, so on a flat region the "edge" was
 * `abs(luma(encode(x)) - luma(x))` — 0.13 at a linear 0.02, 0.25 at 0.1, 0.285
 * at 0.2 and 0.3 — and `smoothstep(0.14, 0.30, edge) * 0.3` mixed **every flat
 * mid-tone** 9 to 29% toward `c * 0.45`. The whole picture came out 5 to 16%
 * darker, with no edge anywhere near most of it.
 *
 * Measured by removing the thing: the same frame with `uOutline` set to zero,
 * and the share of pixels that differ. An outline draws silhouettes, so it
 * should touch a minority of the frame; before the fix it touched nearly all of
 * it. The uniform is reached through the renderer's own `post` getter, which
 * exists for exactly this.
 */
const INK_OFF = `(state, view) => {
  const u = view.post?.material?.uniforms?.uOutline;
  const was = u ? u.value : -1;
  if (u) u.value = 0;
  view.draw({ dt: 0 });
  return { was, now: u ? u.value : -1 };
}`;

let failures = 0;

for (const check of CHECKS) {
  const label = `${check.style} @ span ${check.span || "default"}`;
  const result = await shoot({
    out: `reports/smoke-${check.style}-${check.span}.png`,
    seed: 1003, years: 12, style: check.style, span: check.span,
    width: 800, height: 450,
  });

  const problems = [...result.problems];
  const report = result.report ?? {};

  // A render that produced nothing is a pass by every other measure.
  if (!(report.drawCalls > 0)) problems.push("no draw calls");
  if (!(report.buildings > 0)) problems.push("the fixture city grew nothing");
  if (!(report.instances > 0)) problems.push("no instances were placed");
  if (report.chunksRebuilt !== 16) problems.push(`rebuilt ${report.chunksRebuilt} chunks, expected 16`);
  // Every category builds a DISTINCT silhouette per variant (slice V6). A
  // variant the kit forgot falls through to another branch and comes out
  // identical — a city of clones with a green suite, and node cannot see it
  // because `building-kit.js` imports three.
  for (const [kind, counts] of Object.entries(report.kit ?? {})) {
    // Civic has one silhouette per DEFINITION since S1 — twelve, not the six
    // hashed variants every other category has. The count it must match is the
    // catalogue's, and the reason this is here rather than in a unit test is
    // the same as ever: `building-kit.js` imports three.
    const want = kind === "civic" ? (report.civicDefs ?? report.variants) : report.variants;
    if (counts.length !== want) {
      problems.push(`${kind} builds ${counts.length} variants, not ${want}`);
    }
    const distinct = new Set(counts).size;
    if (distinct < counts.length) {
      problems.push(`${kind} has ${counts.length - distinct} duplicate silhouette(s): ${counts.join(", ")}`);
    }
    if (counts.some((n) => !(n > 0))) problems.push(`${kind} has an empty variant`);
  }
  // The whole point of instancing: a city of hundreds of buildings must not be
  // hundreds of draw calls.
  //
  // Two checks, because the first one was a literal 80 and every civic
  // definition is an instanced pool of its own — T2's rail station took the
  // count from 81 to 82 and failed a gate that was measuring the CATALOGUE
  // rather than the instancing. `DRAW_BASE` is what is left when the pools are
  // taken out, measured at T2: 82 draws with 13 civic definitions.
  const ceiling = DRAW_BASE + CIVIC_DEFS.length;
  if (!check.post && report.drawCalls > ceiling) {
    problems.push(`${report.drawCalls} draw calls against a ceiling of ${ceiling} — instancing is not working`);
  }
  // And the sentence above, asserted as itself — but only on a city big enough
  // for it to mean anything. The first cut of this check was a bare ratio, and
  // A82's deputy change gave the fixture 113 buildings instead of 246: 74
  // draws is two thirds of a draw per building and nothing at all is wrong,
  // because a draw call is a function of the POOL count and not of the city.
  // A ratio against a number the fixture chooses is the same defect as the
  // literal 80 it replaced.
  if (!check.post && report.buildings >= 200 && report.drawCalls > report.buildings / 2) {
    problems.push(`${report.drawCalls} draw calls for ${report.buildings} buildings — that is a draw per building`);
  }

  if (problems.length > 0) {
    failures += 1;
    console.log(`FAIL  ${label}`);
    for (const problem of problems) console.log(`        ${problem}`);
  } else {
    console.log(`ok    ${label.padEnd(26)} ${report.drawCalls} draws, ${report.triangles} tris, ${report.buildings} buildings`);
    if (check.span === 0) {
      for (const [kind, counts] of Object.entries(report.kit ?? {})) {
        console.log(`        ${kind.padEnd(12)} ${new Set(counts).size} distinct silhouettes of ${counts.length}`);
      }
    }
  }
}

// A pipe is underground (S3, A80): none is drawn with the overlay off — while
// the city it is looking at has them, or the check passes on a dry town.
{
  const r = await shoot({
    out: "reports/.smoke-pipes.png", seed: 1003, years: 12, style: "plain", span: 9, width: 480, height: 270, frames: 10,
    extra: { __ask: `(state, view) => ({
      piped: state.tiles.pipe.filter((p) => (p & 16) !== 0).length,
      drawn: Object.keys(view.pools ?? {}).filter((k) => k.startsWith("pipe"))
        .reduce((n, k) => n + (view.pools[k].count ?? 0), 0),
    })` },
  });
  const a = r.answer ?? {};
  if (a.piped > 0 && a.drawn === 0) console.log(`ok    no pipe drawn with the overlay off (${a.piped} piped tiles)`);
  else {
    failures += 1;
    console.log(`FAIL  pipes with the overlay off: ${JSON.stringify(a)}`);
  }
}

// **A baked part keeps its own matrix** (CG11, fastengine's port audit). The
// baker kept `matrix.elements` BY REFERENCE and every caller reuses one
// `Matrix4` — `bakeWires` makes one and calls `makeTranslation` per pole and per
// arm — so every part in a bucket shared the LAST translation: one pole and one
// arm per chunk of street, however long it was.
//
// Asserted in the PAGE, because `baker.js` imports three and node cannot load
// it (the project's oldest renderer lesson). Two boxes, one reused matrix, two
// translations — and the merged geometry has to hold two boxes in two places.
// A unit claim, run where the unit lives.
{
  const r = await shoot({
    out: "reports/.smoke-baker.png", seed: 1003, years: 2, style: "plain", span: 20,
    width: 320, height: 200, frames: 2,
    extra: { __ask: `async () => {
      const THREE = await import("/vendor/three.module.js");
      const { createBaker } = await import("/client/render/baker.js");
      const baker = createBaker();
      const box = new THREE.BoxGeometry(1, 1, 1);
      const matrix = new THREE.Matrix4();
      matrix.makeTranslation(0, 0, 0);
      baker.add(box, matrix, "#ffffff");
      matrix.makeTranslation(100, 0, 0);
      baker.add(box, matrix, "#ffffff");
      // build() merges each bucket and returns the group: one mesh per
      // signature, and these two boxes share one.
      const group = baker.build();
      const mesh = group.children.find((c) => c.geometry?.getAttribute?.("position"));
      const position = mesh?.geometry.getAttribute("position");
      if (!position) return { reason: "the baker gave no geometry", children: group.children.length };
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < position.count; i += 1) {
        min = Math.min(min, position.getX(i));
        max = Math.max(max, position.getX(i));
      }
      return { min: Math.round(min), max: Math.round(max), vertices: position.count };
    }` },
  });
  const a = r.answer ?? {};
  // Two unit boxes a hundred metres apart span about 101 along x; one box
  // merged twice at the same place spans 1.
  if (a.max - a.min > 90) {
    console.log(`ok    a baked part keeps its own matrix (x spans ${a.min}..${a.max}, ${a.vertices} vertices)`);
  } else {
    failures += 1;
    console.log(`FAIL  two parts merged at one place: ${JSON.stringify(a)}`);
  }
}

// Frozen is frozen: two shots of one city under `?life=0` are the same BYTES.
// S6's item calls this "V1's gate, kept", and no tool had ever checked it —
// `motion_shots.mjs` did, and it is too slow for any set. Here it costs two
// small shots, in the set every slice runs.
//
// **Both shots are warm, and that is load-bearing** (S24's round, 2026-11-15).
// `motion_shots` asked this question FIRST in its run and its pair differed
// every time on a slower machine: each shot is its own page, the chunk baker
// slices by wall clock, and a warm page bakes more of the far city in the same
// number of frames than a cold one. This block runs after every check above it,
// so neither of its shots is the process's first — do not move it to the top of
// the file without a warm-up shot in front of it.
{
  const { readFileSync } = await import("node:fs");
  const { createHash } = await import("node:crypto");
  const hashes = [];
  for (const k of [1, 2]) {
    const out = `reports/.smoke-frozen-${k}.png`;
    await shoot({ out, seed: 1003, years: 12, style: "plain", span: 9, width: 480, height: 270, frames: 20 });
    hashes.push(createHash("sha256").update(readFileSync(out)).digest("hex").slice(0, 16));
  }
  if (hashes[0] === hashes[1]) console.log(`ok    two frozen shots are the same bytes (${hashes[0]})`);
  else {
    failures += 1;
    // How much and where, not just "they differ": a band in one corner is the
    // baker still working and a change spread over the frame is something that
    // actually moves with life off, and the two want opposite responses.
    const { pixdiff, describeDiff } = await import("./lib/pixdiff.mjs");
    const diff = await pixdiff("reports/.smoke-frozen-1.png", "reports/.smoke-frozen-2.png");
    console.log(`FAIL  two frozen shots differ: ${hashes.join(" and ")} — ${describeDiff(diff)}`);
  }
}


// --- CG77: the outline must not darken the whole picture ---------------------
{
  const inkOn = "reports/smoke-CG77-ink.png";
  const inkOff = "reports/smoke-CG77-noink.png";
  const base = { seed: 1003, years: 12, style: "pixel", span: 9, width: 800, height: 450 };
  const a = await shoot({ ...base, out: inkOn });
  const b = await shoot({ ...base, out: inkOff, extra: { __ask: INK_OFF } });
  const diff = await pixdiff(inkOn, inkOff, { tolerance: 3 });
  console.log(`\nCG77: the outline changes ${describeDiff(diff)} (uOutline was ${b.answer?.was})`);
  if (!(a.ok && b.ok)) failures += 1;
  if (!(b.answer?.was > 0)) {
    console.log("FAIL  the pixel style has no outline to measure");
    failures += 1;
  } else if (!(diff.share < 0.25)) {
    console.log(`FAIL  the outline touches ${(diff.share * 100).toFixed(1)}% of the frame — `
      + "it is darkening flat regions, not drawing silhouettes (CG77)");
    failures += 1;
  } else if (diff.changed === 0) {
    console.log("FAIL  the outline changes nothing at all — the comparison proves nothing");
    failures += 1;
  }
}

console.log(failures === 0 ? "\nclient smoke ok" : `\nCLIENT SMOKE FAILED — ${failures} of ${CHECKS.length + 2}`);
if (failures > 0) process.exit(1);
