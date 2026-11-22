// The level-of-detail budget.
//
// The budget is the promise that a phone can draw this city. What is tested
// here is the policy: that detail nobody can see is dropped whatever the
// budget allows, that the budget is honoured when it can be, and that the
// order things are sacrificed in is the one the design chose.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULTS as CONFIG } from "../client/world/config.js";
import { repoRoot } from "./helpers/sources.js";
import { NET_PRESENT } from "../client/constants-mirror.js";
import {
  TIER, choosePlan, estimate, stepDown, ladderLength, tilePixels, createChunkCeiling,
  visibleBounds, inBounds, setBudget, getBudget, setCosts, getCosts,
  countScene, markingInstances, planForChunk, inFootprint, RESOLVE,
} from "../client/render/lod.js";

/** A blank state of `n × n` tiles, enough for `countScene` to walk. */
function blank(n) {
  const cells = n * n;
  return {
    width: n,
    height: n,
    buildings: [],
    tiles: {
      terrain: new Uint8Array(cells),
      road: new Uint8Array(cells),
      wire: new Uint8Array(cells),
      pipe: new Uint8Array(cells),
      rail: new Uint8Array(cells),
      buildingId: new Uint16Array(cells),
      elevation: new Uint8Array(cells),
    },
  };
}

/** A tiny hand-built state, enough for countScene to walk. */
const SAMPLE = {
  width: 4,
  height: 4,
  buildings: [],
  tiles: {
    terrain: new Uint8Array(16),
    road: new Uint8Array(16),
    wire: new Uint8Array(16),
    pipe: new Uint8Array(16),
    buildingId: new Uint16Array(16),
    elevation: new Uint8Array(16),
  },
};

/** A city big enough that the budget actually bites. */
const CITY = {
  buildings: 900, trees: 1200, props: 4000, roads: 4400, poles: 600, groundChunks: 64,
  // A downtown grid: most road tiles are straight, a few hundred are junctions.
  markArms: 5200, wireTiles: 600, wireArms: 1100, pipeTiles: 600, pipeArms: 1100,
  cars: 180, peds: 0, waterTiles: 0,
};

function planAt(px, budget = 80000, counts = CITY) {
  return choosePlan(counts, { span: 1 }, px, { tilePixels: px, budget });
}

test("the budget is configurable and survives a round trip", () => {
  const original = getBudget();
  setBudget(120000);
  assert.equal(getBudget(), 120000);
  setBudget(-5);
  assert.equal(getBudget(), 1000, "a budget below the floor is clamped, not accepted");
  setBudget(original);
});

test("tile pixels come from the span, not from distance", () => {
  // Orthographic: there is no foreshortening, so zoom is the only thing that
  // decides whether detail is resolvable.
  assert.equal(tilePixels({ span: 20 }, 720), 36);
  assert.equal(tilePixels({ span: 40 }, 720), 18);
  assert.equal(tilePixels({ span: 0 }, 720), 0, "a zero span must not divide by zero");
});

test("detail nobody can see is dropped whatever the budget allows", () => {
  // A budget of ten million still must not draw window sills at five pixels a
  // tile. Resolvability is not a trade-off.
  const rich = planAt(5, 10_000_000);
  assert.equal(rich.props, false);
  assert.equal(rich.markings, false);
  assert.equal(rich.trees, false);
  assert.equal(rich.buildings, TIER.BLOCK);
});

test("a generous budget keeps full detail when it is resolvable", () => {
  const plan = planAt(60, 10_000_000);
  assert.equal(plan.buildings, TIER.FULL);
  assert.equal(plan.props, true);
  assert.equal(plan.shadows, true);
});

test("a tight budget is met by stepping down", () => {
  const plan = planAt(60, 120000);
  assert.ok(plan.estimate <= 120000, `estimate ${plan.estimate} exceeds the budget`);
  assert.equal(plan.overBudget, false);
  assert.ok(plan.props === false || plan.buildings < TIER.FULL, "something should have been given up");
});

test("props are sacrificed before buildings", () => {
  // The order is the design's, not an accident: a city of boxes with grass
  // tufts would be the wrong trade. Sized so the budget lands mid-ladder,
  // which is the only place the order is observable.
  const town = {
    buildings: 200, trees: 300, props: 800, roads: 900, poles: 100, groundChunks: 9,
    markArms: 1000, wireTiles: 100, wireArms: 180, pipeTiles: 100, pipeArms: 180, cars: 40, peds: 0, waterTiles: 0,
  };
  const plan = planAt(60, 200000, town);
  assert.equal(plan.props, false, "props go first");
  assert.equal(plan.buildings, TIER.FULL, "buildings keep their detail while props are being dropped");
});

test("terrain sets a floor the ladder cannot go below", () => {
  // Worth stating plainly: ground is not optional and has no tiers, so on a
  // fully built 128x128 region the cheapest possible frame is still tens of
  // thousands of triangles. That is why the default budget is 80k, not 40k.
  //
  // ROADS are no longer part of that floor. They were, at 12 triangles a tile,
  // because N28 gave them a skirt; N30 paints them into the terrain mesh,
  // where they are seamless and free (P35).
  const floor = planAt(60, 1000);
  assert.ok(floor.estimate > 25000, `the floor came out at ${floor.estimate}`);
  assert.equal(floor.overBudget, true);
});

test("the ladder terminates instead of looping forever", () => {
  const plan = planAt(60, 1000);
  let steps = 0;
  while (stepDown(plan)) {
    steps += 1;
    assert.ok(steps <= ladderLength(), "stepDown never returned false");
  }
  assert.equal(plan.trees, false);
  assert.equal(plan.buildings, TIER.BLOCK);
});

test("an impossible budget is reported, not silently missed", () => {
  // Terrain and roads are not optional, so below some budget the city cannot
  // be drawn at all. Saying so is better than pretending.
  const plan = planAt(60, 1000);
  assert.equal(plan.overBudget, true, "an unmeetable budget must be flagged");
});

test("a block tree is not free", () => {
  // It was priced at zero, and 900 trees at zero each is how a 27,000-triangle
  // hole opened between the estimate and what was actually drawn.
  assert.ok(getCosts().tree[TIER.BLOCK] > 0, "a tier-0 tree still has geometry");
});

test("the estimate does NOT charge twice for a shadowed caster (P35)", () => {
  // It did, and that was right when it was written: a shadow pass redraws every
  // caster and the actual came out at 2× the estimate (ruling 019). It is not
  // right now. Measured on the real page, toggling `shadowMap.enabled` moves
  // `renderer.info.render.triangles` by exactly zero — three resets the counter
  // after the shadow pass — and that counter is what the budget IS. Charging
  // twice against a number that only counts once put the estimate 92% over the
  // truth at close zoom, and the ladder dropped the props you zoomed in to see.
  const counts = {
    buildings: 100, trees: 0, props: 0, roads: 0, poles: 0, groundChunks: 0,
    markArms: 0, wireTiles: 0, wireArms: 0, pipeTiles: 0, pipeArms: 0, cars: 0, peds: 0, waterTiles: 0,
  };
  const base = { buildings: TIER.FULL, treeDetail: TIER.FULL, trees: false, props: false, markings: false, poles: false };
  const lit = estimate(counts, { ...base, shadows: false });
  const shadowed = estimate(counts, { ...base, shadows: true });
  assert.equal(shadowed, lit, "the estimate still doubles for a pass the counter cannot see");
});

test("visible bounds cover the view at every yaw", () => {
  // The bounds are axis-aligned but the view rotates, so they have to cover the
  // diagonal or buildings pop in at the corners when the camera turns.
  const view = { span: 40, targetX: 50, targetZ: 50 };
  const bounds = visibleBounds(view, 16 / 9);
  const halfDiagonal = Math.hypot(20 * (16 / 9), 20);
  assert.ok(bounds.x1 - view.targetX >= halfDiagonal, "the bounds must cover a rotated view");
  assert.ok(inBounds(bounds, 50, 50));
  assert.ok(!inBounds(bounds, 500, 500));
});

test("counting only what is on screen is what makes the budget mean anything", () => {
  const wide = choosePlan({ ...CITY, groundChunks: 64 }, { span: 1 }, 60, { tilePixels: 60, budget: 80000 });
  const narrow = choosePlan({ ...CITY, buildings: 20, trees: 10, props: 40, roads: 60, poles: 5, groundChunks: 4 },
    { span: 1 }, 60, { tilePixels: 60, budget: 80000 });
  assert.ok(narrow.estimate < wide.estimate);
  assert.equal(narrow.props, true, "a zoomed-in view has room for the detail it can actually show");
});

test("a low camera sees further, and the bounds have to know it (P34)", () => {
  // The pitch used to be a constant. Now that the right mouse button can drop
  // the camera towards the ground (ruling 006, amended), the ground footprint
  // of an orthographic frustum stretches by 1/sin(pitch) along the view — at
  // 20° that is nearly three times as far. Bounds that ignore it cull the
  // distance away and the city ends at a straight line across the screen.
  const overhead = { span: 40, targetX: 50, targetZ: 50, pitch: Math.PI / 2 };
  const low = { span: 40, targetX: 50, targetZ: 50, pitch: 20 * (Math.PI / 180) };
  const reach = (view) => visibleBounds(view, 16 / 9).x1 - view.targetX;
  assert.ok(reach(low) > reach(overhead) * 1.5,
    `a 20° camera reaches ${reach(low).toFixed(1)} against ${reach(overhead).toFixed(1)} overhead`);
  // A view with no pitch at all still gets the old answer rather than NaN.
  assert.ok(Number.isFinite(reach({ span: 40, targetX: 0, targetZ: 0 })));
});

test("the estimate charges for every network the renderer draws (P35)", () => {
  // `counts.poles` was computed and never used, and wire, pipe and their arms
  // were not counted at all. A term that is missing from the estimate is a
  // term the budget cannot trade away.
  const source = readFileSync(join(repoRoot, "client", "render", "lod.js"), "utf8");
  const body = source.slice(source.indexOf("export function estimate("), source.indexOf("export function stepDown") >= 0
    ? source.indexOf("export function stepDown") : source.length);
  for (const term of ["wireTiles", "wireArms", "markArms"]) {
    assert.ok(body.includes(term), `the estimate ignores ${term}`);
  }
  const counted = countScene(SAMPLE, undefined);
  for (const key of ["wireTiles", "wireArms", "markArms"]) {
    assert.ok(Number.isFinite(counted[key]), `countScene does not report ${key}`);
  }
  // And nothing for a pipe (S3, A80): a water main is drawn only by the water
  // overlay's texture, which costs no triangles. Charged, it was a term the
  // budget traded detail away for with nothing on screen.
  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  assert.equal(estimate({ ...CITY, pipeTiles: 600, pipeArms: 1100 }, plan), estimate({ ...CITY, pipeTiles: 0, pipeArms: 0 }, plan),
    "a pipe still costs something");
});

test("a junction's markings are counted, not assumed to be one", () => {
  // One centred dash on a straight run, two arms at a corner, three or four at
  // a junction (slice N29). Charging one a tile understates a downtown grid by
  // most of its markings.
  assert.equal(markingInstances(0), 0, "a lone road tile draws a marking");
  assert.equal(markingInstances(1), 0, "a dead end draws a marking");
  assert.equal(markingInstances(5), 1, "a straight run is not one dash");
  assert.equal(markingInstances(10), 1, "a straight run is not one dash");
  assert.equal(markingInstances(3), 2, "a corner is not two arms");
  assert.equal(markingInstances(7), 3, "a T junction is not three arms");
  assert.equal(markingInstances(15), 4, "an X junction is not four arms");
});

test("the utility ribbons are a rung and a resolvability gate (V2)", () => {
  // On a wired city they are the largest single thing on screen — 13,476
  // instances and 43% of the frame at the default span on a 64×64 — and below
  // about twelve pixels a tile a 0.16-tile ribbon is thinner than a pixel.
  // Without this rung the Low tier was 42,202 triangles against 40,000 with
  // the whole ladder already spent.
  // A budget big enough that only the resolvability gate is speaking.
  const ROOMY = 5000000;
  assert.equal(planAt(60, ROOMY).networks, true, "a close, rich view gives up the networks");
  assert.equal(planAt(10, ROOMY).networks, false, "a sub-pixel ribbon is still drawn");

  // And it is reclaimable by budget, in order: after poles, before shadows.
  const plan = { ...planAt(60, ROOMY), step: 0 };
  const order = [];
  while (stepDown(plan)) order.push(plan.reason);
  const rungs = order.map((r) => r.replace(" dropped", "").replace(" for budget", ""));
  assert.ok(rungs.indexOf("networks") > rungs.indexOf("poles"), rungs.join(" → "));
  assert.ok(rungs.indexOf("networks") < rungs.indexOf("shadows"), rungs.join(" → "));
});

test("dropping the networks removes them from the estimate", () => {
  // A rung that does not change the estimate is a rung the ladder walks past
  // for nothing — which is how the whole class of P35 bug starts.
  const base = { buildings: TIER.FULL, treeDetail: TIER.FULL, trees: false, props: false,
    markings: false, poles: false, shadows: false };
  const withNetworks = estimate(CITY, { ...base, networks: true });
  const without = estimate(CITY, { ...base, networks: false });
  assert.ok(without < withNetworks, `${without} is not less than ${withNetworks}`);
});

// --- two projections, one policy (slice V5; ruling 034, spec §8.2) -----------
//
// `lod.js` decides by pixels per tile because an orthographic camera puts every
// tile at the same size. A perspective camera does not, so the quantity becomes
// per chunk — and the whole risk of the change is that the two answers drift
// apart, or that a far chunk ends up with MORE detail than a near one.

const CHUNK_M = 16;

/** A view at a given mode, target and span. */
function viewAt(mode, span = 40, pitch = 35 * (Math.PI / 180)) {
  return { mode, span, pitch, yaw: 0, targetX: 50, targetZ: 50, aspect: 16 / 9, fov: 50 };
}

test("orthographic pixels per tile are unchanged", () => {
  // The review checks that ortho is untouched. This is the arithmetic half.
  assert.equal(tilePixels(viewAt("ortho", 40), 720), 18);
  assert.equal(tilePixels(viewAt("ortho", 10), 720), 72);
});

test("at the orbit target the two projections agree", () => {
  // The eye distance is derived from `span` so that switching mode does not
  // jump: at the point the camera is looking at, a tile is the same size in
  // both. Everything nearer is bigger and everything further is smaller.
  const span = 30;
  const canvas = 720;
  const ortho = tilePixels(viewAt("ortho", span), canvas);
  const city = tilePixels(viewAt("city", span), canvas, { x: 50, z: 50 });
  assert.ok(Math.abs(city - ortho) / ortho < 0.02,
    `perspective ${city.toFixed(2)} against orthographic ${ortho.toFixed(2)} at the target`);
});

test("under perspective a far chunk is smaller than a near one", () => {
  const view = viewAt("city", 30);
  const near = tilePixels(view, 720, { x: 50, z: 50 });
  const mid = tilePixels(view, 720, { x: 50 + 20 * CHUNK_M, z: 50 });
  const far = tilePixels(view, 720, { x: 50 + 60 * CHUNK_M, z: 50 });
  assert.ok(mid < near, `${mid.toFixed(2)} is not smaller than ${near.toFixed(2)}`);
  assert.ok(far < mid, `${far.toFixed(2)} is not smaller than ${mid.toFixed(2)}`);
  assert.ok(far > 0, "a far chunk came out at zero or negative pixels");
});

test("a chunk behind the camera does not come back as a huge one", () => {
  // The trap in a distance formula: a signed distance flips and a chunk behind
  // the eye reports the finest detail in the frame.
  const view = viewAt("city", 30);
  const behind = tilePixels(view, 720, { x: 50, z: 50 + 4000 });
  assert.ok(behind >= 0 && behind < tilePixels(view, 720, { x: 50, z: 50 }),
    `a chunk 4 km away reported ${behind}`);
});

test("a chunk's plan is never finer than the frame's", () => {
  // The frame's plan is what the budget bought; a chunk may only give more up.
  const base = planAt(60, 200000);
  for (const px of [200, 60, 30, 15, 6]) {
    const chunk = planForChunk(base, px);
    assert.ok(chunk.buildings <= base.buildings, `buildings finer at ${px} px`);
    assert.ok(chunk.treeDetail <= base.treeDetail, `trees finer at ${px} px`);
    for (const flag of ["props", "markings", "poles", "networks", "cars", "trees"]) {
      assert.ok(!(chunk[flag] && !base[flag]), `${flag} came back at ${px} px`);
    }
  }
});

test("a chunk plan drops what its own zoom cannot resolve", () => {
  const base = planAt(200, 5000000);
  assert.equal(base.props, true, "the frame plan is not the rich one this test needs");
  assert.equal(planForChunk(base, 10).props, false, "props survive at ten pixels a tile");
  assert.equal(planForChunk(base, 10).markings, false, "markings survive at ten pixels a tile");
  assert.equal(planForChunk(base, 200).props, true, "a near chunk lost its props");
});

test("visible bounds under perspective reach further away than behind", () => {
  // Orthographic bounds are a box centred on the target, and that is right: an
  // orthographic frustum is a box. A perspective frustum is a WEDGE — it opens
  // out toward the horizon — so a symmetric box either cuts the distance off or
  // pays for a huge area behind the eye. At yaw 0 the camera sits on +z and
  // looks toward −z, so the ground it sees runs away in −z.
  const view = { ...viewAt("city", 40, 20 * (Math.PI / 180)), targetX: 500, targetZ: 500 };
  const bounds = visibleBounds(view, 16 / 9);
  assert.ok(bounds.x0 <= 500 && bounds.x1 >= 500, "the target is outside its own bounds");
  const ahead = 500 - bounds.y0;      // toward the horizon
  const behind = bounds.y1 - 500;     // behind the eye
  assert.ok(ahead > behind * 1.5,
    `${ahead.toFixed(0)} tiles toward the horizon against ${behind.toFixed(0)} behind — not a wedge`);
  assert.ok(ahead > view.span * 2, `the frustum only reaches ${ahead.toFixed(0)} tiles at span 40`);
});

test("orthographic bounds stay centred on the target", () => {
  // The other half of "ortho is untouched": its box is symmetric because its
  // frustum is.
  const view = { ...viewAt("ortho", 40, 20 * (Math.PI / 180)), targetX: 500, targetZ: 500 };
  const bounds = visibleBounds(view, 16 / 9);
  assert.ok(Math.abs((500 - bounds.y0) - (bounds.y1 - 500)) < 1e-6, "the ortho box moved off centre");
});

test("a camera near the horizon still returns finite bounds", () => {
  // At 12° the frustum's top edge is close to parallel with the ground and the
  // intersection runs away; the far plane is what stops it.
  const view = { ...viewAt("city", 40, 12 * (Math.PI / 180)), targetX: 500, targetZ: 500 };
  const bounds = visibleBounds(view, 16 / 9);
  for (const v of [bounds.x0, bounds.x1, bounds.y0, bounds.y1]) {
    assert.ok(Number.isFinite(v), `bounds ran to ${v}`);
  }
});

// --- the frustum footprint (V5) ----------------------------------------------
//
// `inFootprint` decides how much terrain the budget is charged for, and it was
// wrong in both directions before it was right: testing a chunk's centre alone
// under-counted by 40%, and not testing at all over-counted by a quarter. It is
// four cross products and it is worth pinning.

test("a point inside the footprint is inside it", () => {
  const quad = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }];
  const bounds = { footprint: quad };
  assert.equal(inFootprint(bounds, 5, 5), true);
  assert.equal(inFootprint(bounds, 0.1, 0.1), true);
  assert.equal(inFootprint(bounds, -1, 5), false);
  assert.equal(inFootprint(bounds, 5, 11), false);
});

test("a trapezoid is what a tilted frustum actually lays on the ground", () => {
  // Narrow at the eye, wide at the horizon. A point that a bounding box would
  // accept but the wedge does not is exactly the over-count being avoided.
  const quad = [{ x: 4, z: 0 }, { x: 6, z: 0 }, { x: 20, z: 20 }, { x: -10, z: 20 }];
  const bounds = { footprint: quad };
  assert.equal(inFootprint(bounds, 5, 1), true, "just in front of the eye");
  assert.equal(inFootprint(bounds, 0, 18), true, "wide at the far end");
  assert.equal(inFootprint(bounds, 0, 1), false, "wide at the NEAR end — the box would say yes");
  assert.equal(inFootprint(bounds, 18, 2), false);
});

test("no footprint means everything is inside, which is what ortho wants", () => {
  assert.equal(inFootprint(undefined, 99, 99), true);
  assert.equal(inFootprint({}, 99, 99), true);
  assert.equal(inFootprint({ footprint: [{ x: 0, z: 0 }] }, 99, 99), true, "a degenerate quad excludes nothing");
});

test("winding does not change the answer", () => {
  // The corner rays come out in whichever order the loop produces; a test on
  // the sign of one cross product would depend on that.
  const cw = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }];
  const ccw = [...cw].reverse();
  assert.equal(inFootprint({ footprint: cw }, 5, 5), inFootprint({ footprint: ccw }, 5, 5));
  assert.equal(inFootprint({ footprint: cw }, 15, 5), inFootprint({ footprint: ccw }, 15, 5));
});

// --- per-chunk counting (V5) -------------------------------------------------

test("the per-chunk counts add up to the totals", () => {
  // The estimate sums the chunks; if they do not add up to what the frame
  // contains, the budget is spent against a different city from the one drawn.
  const state = blank(40);
  for (let y = 6; y < 34; y += 3) {
    for (let x = 6; x < 34; x += 1) state.tiles.road[y * 40 + x] = 16 | 10;
  }
  for (let i = 0; i < 200; i += 1) state.tiles.wire[(i * 7) % 1600] = 16 | 5;
  const counts = countScene(state, undefined);
  const summed = { roads: 0, trees: 0, props: 0, wireTiles: 0, markArms: 0, buildings: 0 };
  for (const part of counts.chunks.values()) {
    for (const key of Object.keys(summed)) summed[key] += part[key];
  }
  for (const key of Object.keys(summed)) {
    assert.ok(Math.abs(summed[key] - counts[key]) < 1e-6,
      `${key}: chunks sum to ${summed[key]}, the total says ${counts[key]}`);
  }
  assert.ok(counts.chunks.size > 1, "one chunk is not a per-chunk count");
});

test("pricing per chunk is never more than pricing at the frame's plan", () => {
  // A chunk plan is the frame's plan with things REMOVED, so the sum over
  // chunks can only be smaller. If it were ever larger the ladder would step
  // down under perspective for no reason.
  const state = blank(40);
  for (let y = 6; y < 34; y += 3) {
    for (let x = 6; x < 34; x += 1) state.tiles.road[y * 40 + x] = 16 | 10;
  }
  const counts = countScene(state, undefined);
  const plan = planAt(60, 5000000);
  const whole = estimate(counts, plan);
  const perChunk = estimate(counts, plan, () => planForChunk(plan, 9));
  assert.ok(perChunk <= whole, `${perChunk} priced per chunk against ${whole} for the frame`);
  const same = estimate(counts, plan, () => plan);
  assert.ok(Math.abs(same - whole) < 1e-6,
    `pricing every chunk at the frame's own plan gave ${same}, not ${whole}`);
});

test("street chunks are a zoom, not a tier setting (slice E3)", () => {
  const counts = {
    buildings: 200, trees: 100, props: 50, roads: 400, poles: 60, groundChunks: 16,
    markArms: 200, wireTiles: 100, wireArms: 200, pipeTiles: 100, pipeArms: 200,
    cars: 20, peds: 0, waterTiles: 0, streetPerChunk: 4768,
  };
  const far = { mode: "ortho", span: 40, targetX: 32, targetZ: 32, yaw: 0 };
  const near = { mode: "ortho", span: 4, targetX: 32, targetZ: 32, yaw: 0 };
  assert.equal(choosePlan(counts, far, 720, { budget: 200000, streetChunks: 9 }).streetChunks, 0);
  assert.equal(choosePlan(counts, near, 720, { budget: 200000, streetChunks: 9 }).streetChunks, 9);
});

test("a baked chunk is charged once a frame, and only when it is on screen", () => {
  const counts = {
    buildings: 0, trees: 0, props: 0, roads: 0, poles: 0, groundChunks: 9,
    markArms: 0, wireTiles: 0, wireArms: 0, pipeTiles: 0, pipeArms: 0,
    cars: 0, peds: 0, waterTiles: 0, streetPerChunk: 1000, bakedChunks: 9, chunks: [],
  };
  const plan = { buildings: 0, treeDetail: 0, trees: false, props: false, streetChunks: 4 };
  // Four wanted, nine baked and visible: four are charged, once, plus ground.
  assert.equal(estimate(counts, plan) - counts.groundChunks * 512, 4000);
  // Two baked chunks on screen: two are charged, whatever the plan wants.
  assert.equal(estimate({ ...counts, bakedChunks: 2 }, plan) - 9 * 512, 2000);
  // And a frame whose cache has not caught up yet charges nothing for it,
  // which is what the render-and-measure loop is for.
  assert.equal(estimate({ ...counts, bakedChunks: 0 }, plan) - 9 * 512, 0);
});

test("the camera and the budget ask the same function where the eye is (R1.6)", async () => {
  // `applyPose` orbited `view.groundY` and `tilePixels` orbited `y = 0`, so on
  // a map with fifty metres of relief the frame was priced from a camera that
  // was not where the camera was. Both go through `client/world/orbit.js`.
  const { eyeOf } = await import("../client/world/orbit.js");
  const view = { mode: "city", span: 20, aspect: 16 / 9, fov: 50, yaw: 0, pitch: 0.6, targetX: 30, targetZ: 30, groundY: 4 };
  const eye = eyeOf(view);
  assert.ok(Math.abs(eye.y - (4 + Math.sin(0.6) * (20 / (2 * Math.tan(25 * Math.PI / 180))))) < 1e-9);
  // A tile AT THE TARGET is the same size under both projections whatever the
  // ground does — which is the property that makes switching projection free
  // of a jump, and it held only for `groundY = 0` before R1.6.
  const ortho = tilePixels({ ...view, mode: "ortho" }, 720);
  assert.ok(Math.abs(tilePixels(view, 720) - ortho) < 1e-6,
    `${tilePixels(view, 720)} against ${ortho} at groundY 4`);

  const flat = { ...view, groundY: 0 };
  assert.ok(Math.abs(tilePixels(flat, 720) - tilePixels({ ...flat, mode: "ortho" }, 720)) < 1e-6);
});

test("the eye arithmetic is written down once", async () => {
  const { readFileSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { repoRoot } = await import("./helpers/sources.js");
  for (const file of [["client", "render", "camera.js"], ["client", "render", "lod.js"]]) {
    const source = readFileSync(join(repoRoot, ...file), "utf8");
    assert.match(source, /from "\.\.\/world\/orbit\.js"/, `${file.join("/")} does not use orbit.js`);
    assert.equal(/Math\.sin\(view\.yaw\) \* Math\.cos\(pitch\) \* distance/.test(source), false,
      `${file.join("/")} still has its own copy of the orbit`);
  }
});

test("orthographic tile pixels read the VERTICAL extent, on a portrait screen too (A32)", async () => {
  const { verticalSpan } = await import("../client/world/orbit.js");
  // `span` is tiles across the SHORTER axis, so on a portrait phone the
  // vertical extent is `span / aspect` and a tile is BIGGER on screen than
  // `canvasHeight / span` says. The orthographic branch has returned that
  // since the first renderer, so the device least able to afford detail was
  // the one being told it could not resolve it (V5 left it; V7 fixes it).
  const landscape = { mode: "ortho", span: 20, aspect: 16 / 9 };
  assert.equal(tilePixels(landscape, 720), 720 / 20, "landscape must not move");

  const portrait = { mode: "ortho", span: 20, aspect: 390 / 844 };
  assert.equal(verticalSpan(portrait), 20 / portrait.aspect);
  assert.ok(Math.abs(tilePixels(portrait, 844) - 844 / verticalSpan(portrait)) < 1e-9,
    `${tilePixels(portrait, 844)} against ${844 / verticalSpan(portrait)}`);
  // Which is `canvasHeight × aspect / span`, and SMALLER than the old answer.
  assert.ok(Math.abs(tilePixels(portrait, 844) - (844 * portrait.aspect) / 20) < 1e-9);
  assert.ok(tilePixels(portrait, 844) < 844 / 20,
    "the portrait phone is still being told a tile is bigger than it is");

  // A view with no aspect at all is landscape by default, so a bare `{ span }`
  // in a test keeps meaning what it meant.
  assert.equal(tilePixels({ mode: "ortho", span: 20 }, 720), 36);
});

// --- the viewport is a configuration too (slice D8, Q77) ---------------------
//
// Street chunks are baked only where a tile covers `RESOLVE.l3` pixels, and
// `tilePixels` is a function of the canvas HEIGHT. Every headless gate draws
// 1280×720 at a device pixel ratio of 1; Kjell's desktop draws 2560×1305 at
// 1.5, which is 1,957 device pixels of height. The threshold falls between the
// two — so the most expensive thing this renderer builds, eight live chunks and
// 258,536 of 289,086 triangles, had never once appeared in a city-zoom
// measurement until a real screen drew it.
//
// One assertion per side of that threshold, on the nearest chunk rather than on
// the camera's target: the ground in front of the eye is what bakes first.

const HEADLESS_H = 720;          // 1280×720 at DPR 1 — every gate in tools/
const DESKTOP_H = Math.round(1305 * 1.5);   // the 4090's card, 2560×1305 at DPR 1.5

/** The best pixels-per-tile any chunk near the camera gets, which is what
 * decides whether anything bakes at all. */
function nearestChunkPixels(span, canvasHeight) {
  const view = {
    mode: "city", span, aspect: 16 / 9, fov: 50,
    targetX: 48, targetZ: 48, yaw: 0, pitch: Math.atan(1 / Math.SQRT2), groundY: 0,
  };
  let best = 0;
  for (let dz = -48; dz <= 48; dz += 8) {
    for (let dx = -48; dx <= 48; dx += 8) {
      best = Math.max(best, tilePixels(view, canvasHeight, { x: 48 + dx, z: 48 + dz }));
    }
  }
  return best;
}

test("at the gate's viewport a city zoom can never bake a street chunk", () => {
  // Both of the spans D8 measures at, on the configuration every gate in
  // `tools/` uses. This is the finding, as an assertion.
  for (const span of [10, 20]) {
    const px = nearestChunkPixels(span, HEADLESS_H);
    assert.ok(px < RESOLVE.l3,
      `span ${span} at ${HEADLESS_H}px resolves ${px.toFixed(0)} px a tile, over the ${RESOLVE.l3} threshold`);
  }
});

test("at a real desktop's viewport the same zoom does", () => {
  const px = nearestChunkPixels(20, DESKTOP_H);
  assert.ok(px >= RESOLVE.l3,
    `span 20 at ${DESKTOP_H}px resolves only ${px.toFixed(0)} px a tile, under the ${RESOLVE.l3} threshold`);
  const closer = nearestChunkPixels(10, DESKTOP_H);
  assert.ok(closer > px, "a closer zoom resolved less than a wider one");
});

test("the difference is the canvas height and nothing else", () => {
  // The same view, twice, differing only in how many pixels tall the drawing
  // buffer is — so nobody can read the pair above as a claim about the camera.
  const span = 20;
  const small = nearestChunkPixels(span, HEADLESS_H);
  const big = nearestChunkPixels(span, DESKTOP_H);
  const ratio = big / small;
  assert.ok(Math.abs(ratio - DESKTOP_H / HEADLESS_H) < 1e-9,
    `${small.toFixed(1)} and ${big.toFixed(1)} px are not in the ratio of their canvases`);
});

// --- the expensive rung is not walked past (slice B4) ------------------------

test("the ladder sheds street chunks until one is left, not one and then everything else", () => {
  // What this is about: a baked street chunk measured 38,700 triangles at
  // street level on a played city, and the whole rest of the ladder — props,
  // cars, people, markings, poles, networks, shadows, building detail, trees —
  // came to 25,000. Stepping past the rung after ONE chunk meant the frame
  // gave up every car and every person in the street to save a fifth of what
  // the next chunk would have returned. Every street screenshot this project
  // has taken came back with no moving car in it, for that reason (B4).
  const plan = { ...planAt(60, 5000000), step: 0, streetChunks: 7 };
  const order = [];
  while (stepDown(plan)) order.push(plan.reason);
  const chunks = order.filter((r) => r.startsWith("street chunk dropped")).length;
  assert.equal(chunks, 6, `the rung gave up ${chunks} of 7 chunks`);
  assert.equal(plan.streetChunks, 1, "the chunk under the camera was given up too");
  // And still in order: every chunk it is willing to give goes before the
  // props, because a chunk is worth more than everything after it put together.
  const firstProp = order.findIndex((r) => r.startsWith("props"));
  const lastChunk = order.findLastIndex((r) => r.startsWith("street chunk"));
  assert.ok(lastChunk < firstProp, order.join(" → "));
});

test("the ladder still terminates when a rung repeats", () => {
  const plan = { ...planAt(60, 1000), step: 0, streetChunks: 40 };
  let steps = 0;
  while (stepDown(plan)) {
    steps += 1;
    assert.ok(steps <= ladderLength() + 40, "stepDown never returned false");
  }
  assert.equal(plan.trees, false);
  assert.equal(plan.streetChunks, 1);
});

test("a frame with no baked streets is not held up by the repeating rung", () => {
  // The city zoom has no street chunks at all; the rung must fall through to
  // the props exactly as it did before.
  const plan = { ...planAt(60, 5000000), step: 0, streetChunks: 0 };
  assert.equal(stepDown(plan), true);
  assert.equal(plan.reason, "props dropped for budget");
});

// --- the crowd from the air (slice B7) ----------------------------------------

test("the city crowd resolves below E7's crowd and above nothing", () => {
  assert.ok(RESOLVE.pedsCity < RESOLVE.peds, "the figure from the air must resolve before the close one");
  assert.equal(planAt(RESOLVE.pedsCity - 1, 5000000).pedsCity, false);
  assert.equal(planAt(RESOLVE.pedsCity + 1, 5000000).pedsCity, true);
  assert.equal(planAt(RESOLVE.pedsCity + 1, 5000000).peds, false, "E7's crowd is not resolvable here");
});

test("the estimate charges for the city crowd, and dropping it takes the charge away", () => {
  const counts = { ...CITY, pedsCity: 600, pedsCityNear: 0 };
  const on = estimate(counts, { ...planAt(40, 5000000), pedsCity: true });
  const off = estimate(counts, { ...planAt(40, 5000000), pedsCity: false });
  assert.ok(on - off >= 600 * 12 - 1, `the crowd changed the estimate by ${on - off}`);
});

test("the city crowd goes straight after the people, before the markings", () => {
  const plan = { ...planAt(60, 5000000), step: 0 };
  const order = [];
  while (stepDown(plan)) order.push(plan.reason.replace(" for budget", ""));
  const at = (r) => order.indexOf(r);
  assert.ok(at("city crowd dropped") === at("people dropped") + 1, order.join(" → "));
  assert.ok(at("city crowd dropped") < at("markings dropped"), order.join(" → "));
});

test("under perspective the city crowd is decided per spot, not at the view target", () => {
  // The frame's px is the zoom where the camera is pointed; the foreground of a
  // city camera is finer than that. Cutting the crowd for the whole frame at
  // the target's 27 px left a foreground at 40 px with nobody on it (B7).
  const view = { mode: "city", span: 40, targetX: 32, targetZ: 32, yaw: 0, pitch: 0.5 };
  const perspective = choosePlan(CITY, view, 1080, { tilePixels: RESOLVE.pedsCity - 3, budget: 5000000 });
  assert.equal(perspective.pedsCity, true, "a city camera dropped the crowd at the target's zoom");
  const flat = choosePlan(CITY, { span: 1 }, 1080, { tilePixels: RESOLVE.pedsCity - 3, budget: 5000000 });
  assert.equal(flat.pedsCity, false, "an orthographic frame kept a crowd it cannot resolve anywhere");
});

// --- the measured frame's word on street chunks is kept (slice B7) --------------

test("once the measured frame sheds street chunks at a view, the plan stays there", () => {
  // Without this the estimate — which can only price baked chunks — invited
  // the shed chunk back as soon as it was evicted, and a still camera rebaked
  // it every two seconds (B7).
  const ceiling = createChunkCeiling();
  assert.equal(ceiling.cap("view A", 9), 9, "a new view starts at what the tier allows");
  ceiling.settle("view A", 9, 8);
  assert.equal(ceiling.cap("view A", 9), 8, "the shed chunk was asked for again at the same view");
  ceiling.settle("view A", 8, 8);
  assert.equal(ceiling.cap("view A", 9), 8, "a frame that fitted raised the ceiling on its own");
});

test("the ceiling is forgotten when the view changes, and never raises the tier", () => {
  const ceiling = createChunkCeiling();
  ceiling.cap("view A", 9);
  ceiling.settle("view A", 9, 6);
  assert.equal(ceiling.cap("view B", 9), 9, "a moved camera kept the old view's ceiling");
  assert.equal(ceiling.cap("view B", 4), 4, "the ceiling asked for more than the tier allows");
  ceiling.settle("view B", 4, 4);
  assert.equal(ceiling.cap("view B", 4), 4);
});

// --- the ground's matter is priced (slice S2) --------------------------------------

test("stones, kerbs and hedgerows are priced at the rate they are drawn", async () => {
  // A new kind of instance with no term in the estimate is a cost the ladder
  // cannot trade away (P35) — S2 adds four.
  const { createState } = await import("../engine/state.js");
  const { defaultOptions } = await import("../engine/options.js");
  const { countScene } = await import("../client/render/lod.js");
  const { createCountryside } = await import("../client/world/countryside.js");
  const map = (terrain) => {
    const s = createState(defaultOptions({ width: 24, height: 24, seed: 7 }));
    s.tiles.terrain.fill(terrain);
    return s;
  };
  // Counted apart from the props, because they cost a fraction of one: priced
  // at the average prop's 90 triangles, the close zoom went 31% over.
  const rock = countScene(map(5)).groundProps;
  assert.ok(rock >= 24 * 24 * 1.5 - 1, `a map of rock prices ${rock.toFixed(0)} stones`);
  const plots = map(0);
  for (let x = 4; x < 20; x += 1) plots.tiles.zone[10 * 24 + x] = 1;
  assert.ok(countScene(plots).kerbs >= 16 * 2, "an empty plot's kerbs are not priced");
  const town = map(0);
  town.tiles.road[12 * 24 + 12] = 16;
  const withFields = countScene(town, undefined, createCountryside(town)).groundProps;
  assert.ok(withFields > countScene(town).groundProps, "the hedgerows round the fields are not priced");
  const plan = planAt(60, 5000000);
  const counts = { ...CITY, kerbs: 100, groundProps: 0 };
  assert.ok(estimate(counts, plan) - estimate({ ...CITY, kerbs: 0, groundProps: 0 }, plan) <= 100 * 4,
    "a kerb is priced like a car");
});

// S5: the town's own trees and a building's small extras are priced.
import { createState as newState } from "../engine/state.js";
import { defaultOptions as newOptions } from "../engine/options.js";
import { createModel as newModel } from "../client/world/model.js";
import { treesFor as cityTrees } from "../client/world/foliage.js";
import { countScene as countIt } from "../client/render/lod.js";

test("the trees a lot plants and a park's benches are in the estimate (S5)", () => {
  const state = newState(newOptions({ width: 16, height: 16, seed: 7 }));
  state.tiles.elevation.fill(40);
  for (let x = 1; x < 15; x += 1) state.tiles.road[6 * 16 + x] = 1 << 4 | 10;
  state.buildings.push({ id: 1, def: "park", zone: 0, x: 6, y: 7, w: 2, h: 2, owner: 1, level: 0,
    valueTier: 1, occupancy: 0, condition: 100, builtTick: 0, flags: 0 });
  for (let y = 7; y < 9; y += 1) for (let x = 6; x < 8; x += 1) state.tiles.buildingId[y * 16 + x] = 1;
  const model = newModel(state);
  const bare = countIt(state, undefined);
  const withTrees = countIt(state, undefined, undefined, cityTrees(state, model));
  assert.equal(bare.trees, 0, "trees on a map with no forest");
  assert.ok(withTrees.trees >= 6, `a park's ring priced as ${withTrees.trees} trees`);
  assert.ok(bare.groundProps >= 2, `a park's benches priced as ${bare.groundProps} ground props`);
});

test("a tree a baked chunk already holds is not charged again (S5)", () => {
  // The chunk's measured cost has its trees in it and the instanced pass skips
  // them; charging them as well put the estimate 26% over at city span 10.
  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  const cost = (counts) => estimate(counts, plan) - estimate(counts, { ...plan, trees: false });
  const none = cost({ ...CITY, bakedChunks: 0 });
  const half = cost({ ...CITY, bakedChunks: CITY.groundChunks / 2 });
  const all = cost({ ...CITY, bakedChunks: CITY.groundChunks });
  assert.ok(none > 0, "trees cost nothing with no chunk baked");
  assert.ok(Math.abs(half - none / 2) < 1e-6, `half the chunks baked charged ${half} of ${none}`);
  assert.equal(all, 0, "every chunk baked and the trees still charged");
});

test("a baked chunk priced on its own is charged for none of what it bakes (S5)", () => {
  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  const part = { buildings: 20, trees: 30, props: 40, roads: 50, poles: 12, markArms: 60, wireTiles: 5, wireArms: 9,
    pipeTiles: 5, pipeArms: 9, cars: 0, peds: 0, waterTiles: 0, kerbs: 0, groundProps: 0 };
  const counts = { ...part, groundChunks: 1, chunks: new Map([[0, part], [1, part]]) };
  const loose = estimate({ ...counts, bakedKeys: new Set() }, plan, () => plan);
  const oneBaked = estimate({ ...counts, bakedKeys: new Set([1]) }, plan, () => plan);
  const lone = estimate({ ...counts, bakedKeys: new Set() }, plan, () => plan) - estimate({ ...counts, chunks: new Map([[0, part]]), bakedKeys: new Set() }, plan, () => plan);
  const roadsOnly = part.roads * getCosts().road;
  assert.ok(Math.abs((loose - oneBaked) - (lone - roadsOnly)) < 1e-6,
    `a baked chunk still charged ${(lone - (loose - oneBaked)).toFixed(0)} beyond its road surface`);
});


// --- every pool the renderer draws has a term (T3's review round) -----------

test("the estimate prices the rail line and the train, not only the road", () => {
  // "A term missing from the estimate is a term the budget cannot trade away"
  // (P35, and the note above `road: 0`). T2 added two instanced pools for the
  // L2 rail line and T3 a third for the carriages; none of them was priced,
  // which is the same defect that cost this project a city with no trees.
  const state = blank(32);
  for (let x = 4; x < 28; x += 1) {
    const i = 10 * state.width + x;
    state.tiles.rail[i] = NET_PRESENT | (x > 4 ? 8 : 0) | (x < 27 ? 2 : 0);
  }
  const counts = countScene(state);
  assert.equal(counts.railTiles, 24, "the rail layer was not counted");
  assert.ok(counts.railArms > 40, `${counts.railArms} arms for 24 tiles of line`);

  const plan = { cars: true, networks: true, markings: true, poles: true, props: true };
  const withLine = estimate({ ...counts, carriages: 0 }, plan);
  const withTrain = estimate({ ...counts, carriages: 3 }, plan);
  assert.ok(withTrain > withLine, "three carriages cost the estimate nothing");

  // And a map with no line costs less than one with, by the line's own price.
  const bare = countScene(blank(32));
  assert.ok(estimate(counts, plan) > estimate(bare, plan), "a railway is free to the estimate");
});

/**
 * Pools the estimate does not price, each with the reason it need not.
 *
 * A term missing from the estimate is a term the budget cannot trade away
 * (P35, and the note above `road: 0`). P81's round found three pools with no
 * term at all and P89 a fourth, both by hand — this is the check that makes
 * the fifth a red suite. An entry here is a claim that the pool's triangles
 * reach the estimate some OTHER way, and it has to say which.
 */
const UNPRICED_POOLS = {
  bed: "inside `extrasOf`, which charges a house's extras at the ground props' price",
  bench: "inside `extrasOf` — a park's benches",
  crane: "inside `extrasOf` — a building younger than half a year",
  flag: "inside `extrasOf` — a civic building that flies one",
  hedge: "counted as `props` by `streetProps`",
  kerb: "its own term, `counts.kerbs` at `costs.kerb`",
  lamp: "counted as `props` by `streetProps`",
  lawn: "inside `extrasOf` — a park's lawn",
  mark: "its own term, `counts.markArms` at `costs.marking`",
  path: "inside `extrasOf` — a park's path",
  // T5b. An airport has exactly one aircraft and exactly one radar head, so
  // the `plane` term carries both rather than the estimate counting two pools
  // that can never differ. The head is about sixty triangles against the
  // aircraft's seventy-two, and `costs.plane` is the pair.
  radar: "charged with the aircraft: `counts.planes` at `costs.plane` covers both, one each per airport",
  pedCity: "its own term, `counts.pedsCity` at `costs.pedCity`",
  pond: "inside `extrasOf` — `parkHasPond`",
  rotor: "inside `extrasOf` — a turbine's blades",
  rubble: "baked into the street chunk, which is priced at what it MEASURED (B1b)",
  ruin: "baked into the street chunk, like the rubble",
  ruinWall: "baked into the street chunk, like the rubble",
  shed: "inside `extrasOf` — a house's shed",
  sign: "baked into the street chunk with the facade it stands on",
  smoke: "inside `extrasOf` — `MOTION.smoke.puffs` a plume, for a stack",
  fireSmoke: "inside `extrasOf` — `MOTION.fire.puffs` for a building that is burning (A114)",
  train: "its own term, `counts.carriages` at `costs.carriage`",
  // S17 again: the head of a train is an engine, and `counts.carriages` counts
  // every vehicle on the line whichever pool it is posed into.
  loco: "its own term, `counts.carriages` — the engine is the first carriage (S17)",
  boat: "its own term, `counts.hulls` at `costs.hull`",
  ferry: "its own term, `counts.hulls` — a ferry is a hull",
  // S17 split the hulls by SHAPE, not by number: `boats.js` counts every hull
  // it poses, whichever pool it puts it in, so `counts.hulls` still covers all
  // four. A moored boat has a furled sail and a cargo ship has containers.
  moored: "its own term, `counts.hulls` — a moored boat is a hull with its sail furled (S17)",
  cargo: "its own term, `counts.hulls` — a cargo ship is a hull with containers on it (S17)",
  wake: "its own term, `counts.wakes` at `costs.wake`",
  wire: "the pole, its own term at `costs.pole`",
  ovlGood: "its own term, `counts.overlayMarks` at `costs.overlayMark`",
  ovlFair: "the same term",
  ovlSevere: "the same term",
};

test("every instanced pool reaches the estimate somehow", () => {
  const instances = readFileSync(join(repoRoot, "client", "render", "instances.js"), "utf8");
  const lod = readFileSync(join(repoRoot, "client", "render", "lod.js"), "utf8");
  const pools = [...instances.matchAll(/make\("([a-zA-Z0-9_]+)"/g)].map((m) => m[1]);
  assert.ok(pools.length > 20, `only ${pools.length} pools found — the scan is broken`);

  const missing = [];
  for (const pool of new Set(pools)) {
    if (lod.includes(`${pool}:`) || lod.includes(`costs.${pool}`)) continue;   // named in the table
    if (Object.hasOwn(UNPRICED_POOLS, pool)) continue;                          // explained
    missing.push(pool);
  }
  assert.deepEqual(missing.sort(), [],
    `instanced pools with no term in the estimate and no entry in UNPRICED_POOLS: ${missing.join(", ")}. `
    + "A term missing from the estimate is a term the budget cannot trade away.");

  // And the other way: an entry for a pool that no longer exists is a note
  // about nothing.
  const gone = Object.keys(UNPRICED_POOLS).filter((p) => !pools.includes(p));
  assert.deepEqual(gone, [], `UNPRICED_POOLS names pools that no longer exist: ${gone.join(", ")}`);
});

test("a bridge tile is counted as a deck, and the deck is charged for (S13)", () => {
  // The deck is the one piece of road surface that is GEOMETRY: every other
  // road is a colour of the terrain mesh, and under a crossing the terrain is
  // the riverbed (ruling 047). A term missing from the census is a term the
  // budget cannot trade away — and this one is drawn at every tier.
  const state = blank(8);
  const WATER = 3;
  const SHALLOW = 4;
  for (let x = 1; x <= 6; x += 1) state.tiles.road[2 * 8 + x] = NET_PRESENT;
  const dry = countScene(state, undefined);
  assert.equal(dry.decks, 0, "a road on dry land is not a deck");
  state.tiles.terrain[2 * 8 + 3] = WATER;
  state.tiles.terrain[2 * 8 + 4] = SHALLOW;
  const wet = countScene(state, undefined);
  assert.equal(wet.decks, 2, "both kinds of water under a road are a deck");
  assert.equal(wet.roads, dry.roads, "a crossing is still a road tile as well");
  // Per chunk too, because a perspective frame prices each chunk at its own
  // plan (V5) and a chunk that forgets its decks under-charges its own frame.
  const part = [...wet.chunks.values()].find((c) => c.decks > 0);
  assert.ok(part && part.decks === 2, "the chunk census does not carry the decks");

  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  assert.ok(estimate({ ...CITY, decks: 20 }, plan) > estimate({ ...CITY, decks: 0 }, plan),
    "twenty bridge tiles cost the estimate nothing");
});

test("a verged road tile is three bands, and the estimate knows it (A113)", () => {
  // The terrain mesh splits a straight road tile into grass, carriageway and
  // grass, which is four triangles more than the two a plain tile costs. A term
  // missing from the estimate is a term the budget cannot trade away — and this
  // one is on the ground, which comes off the top of the budget.
  const state = blank(8);
  for (let x = 1; x <= 6; x += 1) state.tiles.road[3 * 8 + x] = NET_PRESENT;
  for (let x = 1; x <= 6; x += 1) {
    let mask = 0;
    if (x > 1) mask |= 8;
    if (x < 6) mask |= 2;
    state.tiles.road[3 * 8 + x] |= mask;
  }
  const counted = countScene(state, undefined);
  assert.equal(counted.roads, 6, "the run is not six tiles");
  assert.equal(counted.verges, 4, "only the four straight tiles keep a verge; the two stubs are paved");
  const part = [...counted.chunks.values()].find((c) => c.verges > 0);
  assert.equal(part.verges, 4, "the chunk census does not carry the verges");

  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  assert.equal(estimate({ ...CITY, verges: 100 }, plan) - estimate({ ...CITY, verges: 0 }, plan), 400,
    "a hundred verged tiles are not four hundred triangles");
});

test("the rain is priced, so a street frame can trade it away (Q112, A115)", () => {
  // B6's pool was taken out partly because a pool that draws nothing is still
  // priced — Q110's defect. The answer is not to leave it unpriced: a term
  // missing from the estimate is a term the budget cannot trade away, and 700
  // streaks at eight triangles is 5,600 of a street frame.
  const plan = { buildings: 2, trees: true, treeDetail: 2, props: true, markings: true, shadows: false, streetChunks: 0 };
  const dry = estimate({ ...CITY, rain: 0 }, plan);
  const wet = estimate({ ...CITY, rain: 700 }, plan);
  assert.equal(wet - dry, 700 * 8, "a column of rain costs the estimate nothing");
});

// --- CG16: the ladder keeps the chunk under the camera -----------------------

test("the ladder never drops the last baked street chunk (CG16)", () => {
  // `KEEP_STREET_CHUNKS = 1` and its comment say the chunk the walker is
  // standing in is never given up — "a street view of unbaked instanced boxes
  // is not a cheaper picture of the same place, it is a different place". The
  // rung read `> 0` and `AGAIN` only decides whether a rung REPEATS, so a plan
  // that already asked for ONE chunk dropped it at the first `stepDown`, and
  // `chunkCeiling` then remembered 0 for that view: at medium over the
  // saturated 64's centre the four chunks shed to 1, then to 0, and the street
  // stayed instanced.
  const plan = { streetChunks: 4, step: 0, props: true, cars: true, peds: true };
  const dropped = [];
  while (stepDown(plan) && dropped.length < 8) dropped.push(plan.reason);
  assert.equal(plan.streetChunks, 1,
    `the ladder walked the chunks down to ${plan.streetChunks}`);

  // And the case the defect was actually about: a plan that arrives at one.
  const one = { streetChunks: 1, step: 0, props: true, cars: true };
  assert.equal(stepDown(one), true, "the ladder gave up with rungs left");
  assert.equal(one.streetChunks, 1, "the last chunk was dropped after all");
  assert.equal(one.reason, "props dropped for budget",
    `the first step was "${one.reason}" rather than the next rung down`);
});

test("and a view too far out for baked streets is still zero (CG16)", () => {
  // The clamp is the BUDGET's rule, not the resolvability gate's: below half
  // the L3 threshold there are no baked chunks at all, and that is a different
  // question from "the frame is too expensive".
  const counts = { buildings: 400, trees: 200, props: 100, bakedChunks: 9 };
  const far = { mode: "ortho", span: 220, targetX: 32, targetZ: 32 };
  assert.equal(choosePlan(counts, far, 720, { budget: 200000, streetChunks: 9 }).streetChunks, 0);
});
