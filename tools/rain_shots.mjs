// The rain (slice B6).
//
// A fourth look — OVERCAST — from the street and from the air, and since A115
// the falling STREAKS as well.
//
// What this measures is the light (a grey day is a desaturated one) and, on
// foot, where the rain actually IS. B6's pool drew 1,140 instances the frame
// counted and no camera ever saw: every probe it had reported a COUNT, and a
// count is not a picture. So this one reads back the first instance's MATRIX
// and asks how far it is from the camera — the question that would have found
// it in one run (Q112).
//
//   reports/smoke-B6-street.png   from the pavement, in the rain
//   reports/smoke-B6-city.png     the same city from above
//
//     node tools/rain_shots.mjs

import { shoot } from "./screenshot.mjs";

const SEED = 1003;
const SIZE = 64;
const YEARS = 25;

const ASK = `async (state, view) => {
  const pool = view.pools?.rain;
  const m = pool && pool.count > 0 ? pool.instanceMatrix.array : undefined;
  const v = view.view;
  // Where the camera is, in tiles: the walker's own eye on foot, the target
  // from the air. Both of B6's placements were far from both.
  const eye = v.mode === "street" && v.eye ? v.eye : { x: v.targetX, y: v.groundY ?? 0, z: v.targetZ };
  let near = Infinity;
  let far = 0;
  for (let i = 0; i < (pool ? pool.count : 0); i += 1) {
    const d = Math.hypot(m[i * 16 + 12] - eye.x, m[i * 16 + 14] - eye.z);
    if (d < near) near = d;
    if (d > far) far = d;
  }
  // **What the four CG9x defects looked like from here** (2026-11-25).
  // No backticks in this comment: the whole function is a template literal.
  //   fell    -- the same streak a moment later. The pose read options.now,
  //              which nothing ever passed, so every streak sat at its t = 0
  //              place for ever: the rain followed the eye without falling.
  //   lowest  -- the column was measured from the EYE, so at a walker's eye
  //   highest    there was no rain in the 1.3 m above the pavement, and 0.28 m
  //              of it was below their feet.
  //   leaning -- every streak was vertical: RAIN had no lean and the pose
  //              never read one.
  //   opacity -- all 700 appeared in the first frame of the choice while the
  //              light took a second to arrive.
  let lowest = Infinity;
  let highest = -Infinity;
  let leaning = 0;
  for (let i = 0; i < (pool ? pool.count : 0); i += 1) {
    const y = m[i * 16 + 13];
    if (y < lowest) lowest = y;
    if (y > highest) highest = y;
    // The instance's own matrix: a leaning streak has a non-zero element in
    // the top-left 2x2 off-diagonal, which a vertical one cannot have.
    if (Math.abs(m[i * 16 + 1]) > 1e-6 || Math.abs(m[i * 16 + 4]) > 1e-6) leaning += 1;
  }
  // **The fall, measured without touching the frame.** Posing the column twice
  // through the pure function is the honest way: drawing again would advance
  // the motion clock and change the picture this gate is about to photograph.
  // Counted over every streak rather than the first, because a streak near the
  // bottom WRAPS to the top within the period (0.55 s) and the first version of
  // this read -0.51 tiles and called the rain broken.
  const rain = await import("/client/world/rain.js");
  // The same three arguments the renderer passes, including the ground under
  // the eye — which is the whole of CG92's second half.
  const e = view.view.eye ?? { x: v.targetX, y: v.groundY ?? 0, z: v.targetZ };
  const under = v.mode === "street" || v.mode === "photo"
    ? view.model.heightAt(e.x * view.model.tileM, e.z * view.model.tileM) / view.model.tileM
    : (v.groundY ?? 0);
  const anchor = rain.anchorFor(v, e, under);
  const a0 = rain.streaksAround(anchor, 0, rain.RAIN);
  const a1 = rain.streaksAround(anchor, 0.05, rain.RAIN);
  let fellCount = 0;
  let fellBy = 0;
  for (let i = 0; i < a0.length; i += 1) {
    const d = a0[i].y - a1[i].y;
    if (d > 0) { fellCount += 1; fellBy += d; }
  }
  // **Is the drawn column the t = 0 column?** (CG91.) Nothing ever passed a
  // clock to the pose, so every streak sat at its starting place on every
  // frame: the rain did not fall, it followed the eye. Comparing the POOL with
  // the pure pose at t = 0 is what catches that -- and it needs no second
  // frame, so this gate does not disturb the picture it is about to take.
  // (Measuring the pure function at two different t values proves only that the
  // function works, which it always did: that version passed with the defect
  // planted. No backticks in here -- template literal.)
  let atZero = 0;
  for (let i = 0; i < Math.min(a0.length, pool ? pool.count : 0); i += 1) {
    if (Math.abs(m[i * 16 + 13] - a0[i].y) < 1e-6) atZero += 1;
  }
  return {
    raining: view.stats?.raining === true,
    lod: view.stats?.lod ?? "",
    triangles: view.stats?.triangles ?? 0,
    sky: view.stats?.sky ?? "",
    streaks: pool ? pool.count : -1,
    drawn: pool ? pool.visible : false,
    nearest: pool && pool.count > 0 ? +near.toFixed(2) : -1,
    furthest: pool && pool.count > 0 ? +far.toFixed(2) : -1,
    ground: +(eye.ground ?? 0).toFixed(2),
    eyeY: +(eye.y ?? 0).toFixed(2),
    lowest: pool && pool.count > 0 ? +lowest.toFixed(2) : -1,
    highest: pool && pool.count > 0 ? +highest.toFixed(2) : -1,
    leaning,
    opacity: pool ? +(pool.material?.opacity ?? -1).toFixed(3) : -1,
    fellShare: a0.length > 0 ? +(fellCount / a0.length).toFixed(3) : -1,
    atZero,
    fellBy: fellCount > 0 ? +(fellBy / fellCount).toFixed(4) : 0,
    columnGround: +(anchor.ground ?? 0).toFixed(2),
  };
}`;

const FIND = `(state) => {
  const W = state.width;
  const road = (x, y) => x >= 0 && y >= 0 && x < W && y < state.height && (state.tiles.road[y * W + x] & 16) !== 0;
  const shops = state.buildings.filter((b) => b.zone === 1 && state.tick - b.builtTick > 12)
    .sort((a, c) => Math.hypot(a.x - 32, a.y - 32) - Math.hypot(c.x - 32, c.y - 32));
  for (const b of shops) {
    const sides = [[b.x, b.y - 1], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x - 1, b.y]];
    const f = sides.findIndex(([x, y]) => road(x, y));
    if (f >= 0) return { x: b.x, y: b.y, road: sides[f], frontage: f };
  }
  return undefined;
}`;

const probe = await shoot({ out: "reports/.rain-probe.png", seed: SEED, years: YEARS, size: SIZE,
  width: 320, height: 240, extra: { __ask: FIND } });
const at = probe.answer;
if (!at) throw new Error("no house with a road in front of it");

const problems = [];
async function frame(out, opts, wantRain, rain) {
  const r = await shoot({ out, seed: SEED, years: YEARS, size: SIZE, tier: "high",
    width: 1600, height: 900, streets: 60, frames: 60, life: true, time: "rain",
    ...opts, extra: { __ask: ASK, ...(opts.extra ?? {}) } });
  const a = r.answer ?? {};
  console.log(`${out} ok=${r.ok} raining=${a.raining} triangles=${a.triangles} ladder="${a.lod}"`
    + ` streaks=${a.streaks} drawn=${a.drawn} nearest=${a.nearest} furthest=${a.furthest}`);
  if (!r.ok) for (const p of r.problems.slice(0, 3)) console.log("   ", p);
  if (wantRain && a.raining !== true) problems.push(`${out}: the frame does not know it is overcast`);
  // On foot the streaks have to be THERE, and around the camera: B6's were
  // counted at 1,140 and fell twelve hundred tiles away, and past the map's
  // edge before that.
  if (rain === "street") {
    if (!(a.streaks > 0 && a.drawn)) problems.push(`${out}: ${a.streaks} streaks, drawn=${a.drawn}`);
    if (!(a.nearest >= 0 && a.nearest < 2)) problems.push(`${out}: the nearest streak is ${a.nearest} tiles away`);
    if (!(a.furthest < 4)) problems.push(`${out}: a streak is ${a.furthest} tiles from the camera`);
    // --- the four CG9x claims, each with its own number ---------------------
    console.log(`   fell=${a.fellShare} by=${a.fellBy} column=${a.lowest}..${a.highest} `
      + `ground=${a.columnGround} eye=${a.eyeY} leaning=${a.leaning}/${a.streaks} `
      + `atZero=${a.atZero}/${a.streaks} opacity=${a.opacity}`);
    // CG91: nothing passed `now`, so every streak sat at its t = 0 place and
    // the rain followed the eye without ever falling. Most of the column has to
    // be on its way down at any moment — the rest is wrapping to the top.
    if (!(a.fellShare > 0.8 && a.fellBy > 0.001)) {
      problems.push(`${out}: the column does not fall at all (${a.fellShare} of it moved down in 0.05 s)`);
    }
    // And the DRAWN column is not the t = 0 column, which is what "nothing
    // passes `now`" looks like from outside.
    if (a.atZero === a.streaks) {
      problems.push(`${out}: all ${a.streaks} streaks are at their t = 0 place — the rain is frozen`);
    }
    // CG92: the column was measured from the eye, leaving the 1.3 m above the
    // pavement — the part a walker looks through — with no rain in it, and
    // putting 0.28 m of streak below their feet. **The walker stands INSIDE the
    // column**, which needs no ground reading of its own to state.
    if (!(a.lowest <= a.eyeY && a.highest >= a.eyeY)) {
      problems.push(`${out}: the eye at ${a.eyeY} is outside the column ${a.lowest}..${a.highest}`);
    }
    if (!(a.lowest <= a.columnGround + 0.05)) {
      problems.push(`${out}: the lowest streak is ${(a.lowest - a.columnGround).toFixed(2)} tiles above the ground`);
    }
    // CG94: every streak was vertical, whatever the comment said of a wind.
    if (!(a.leaning === a.streaks)) {
      problems.push(`${out}: ${a.streaks - a.leaning} of ${a.streaks} streaks are vertical`);
    }
    // CG93: the shower arrives with the light rather than in one frame. At a
    // settled "rain" hour the blend is complete, so the pool is at full
    // strength — the fade itself is the unit test's to prove.
    if (!(a.opacity > 0.5)) problems.push(`${out}: the rain is at ${a.opacity} opacity in settled rain`);
  }
  // And from the air there are none: a raindrop at eighteen pixels a tile is
  // nothing, and the weather up there is the light (A115).
  if (rain === "city" && a.streaks > 0) problems.push(`${out}: ${a.streaks} streaks drawn from the city camera`);
}

await frame("reports/smoke-B6-street.png",
  { street: `${at.road[0]},${at.road[1]}`, yaw: (at.frontage + 2) % 4, pitch: -6 }, true, "street");
await frame("reports/smoke-B6-city.png",
  { mode: "city", span: 12, pitch: 30, fx: at.x, fy: at.y }, true, "city");

if (problems.length > 0) {
  for (const p of problems) console.error("FAIL —", p);
  process.exit(1);
}
console.log("\nrain shots ok");
