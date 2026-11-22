// Level of detail, driven by a configurable triangle budget.
//
// The budget is a NUMBER YOU SET, not a constant baked into the renderer:
// `setBudget(80000)` is the default, and a phone, a debug view or the perf
// harness can each ask for a different one. Everything else here is the policy
// that spends it.
//
// The camera is orthographic, which changes the usual LOD question. There is no
// perspective foreshortening, so distance from the camera means nothing — every
// building is the same size on screen whatever its depth. What decides whether
// detail is visible is ZOOM: how many pixels a tile covers. Below about a dozen
// pixels a tile, a window sill is smaller than a pixel and drawing one is pure
// cost.
//
// So the policy is: work out how big a tile is on screen, pick the coarsest
// tier whose estimated cost fits the budget, and never draw detail nobody can
// see.

import { eyeOf, verticalSpan } from "../world/orbit.js";
import { civicShape, parkHasPond } from "../world/civic-spec.js";
import { vergeAt } from "../world/ground-colour.js";
import { MOTION } from "../world/motion.js";
import { getConfig } from "../world/config.js";
import { TICKS_PER_YEAR } from "../constants-mirror.js";

/** Tiers, coarsest last. Each names what it keeps. */
export const TIER = {
  FULL: 2,   // windows, sills, doors, roof clutter, fences, props, trees
  SHAPE: 1,  // silhouette only: walls, roofs, chimneys. No surface detail.
  BLOCK: 0,  // a box with a roof colour. For when a building is a few pixels.
};

/** Measured triangle cost of one instance at each tier. These come from the
 * geometry itself at startup (see measureCosts) rather than being guessed —
 * a guessed cost budget is not a budget. */
const DEFAULT_COSTS = {
  // S2's ground detail, priced as what it is rather than as an average prop
  // (90): a kerb is a flat quad, a stone five faces. Measured by
  // `createInstances` like everything else here.
  kerb: 2,
  groundProp: 12,
  building: { 2: 620, 1: 190, 0: 36 },
  // A tier-0 tree is a stump and a canopy, not nothing. Pricing it at zero
  // hid 18,000 triangles from a budget that was supposed to be counting them.
  tree: { 2: 150, 1: 44, 0: 20 },
  prop: { 2: 90, 1: 0, 0: 0 },
  // The ground costs are MEASURED and passed in by `createInstances`, like
  // buildings and trees. They were remembered instead until P35, and the
  // memory went stale the moment N28 turned a road into a skirted box: the
  // table still said `road: 2, // one upward quad` while the renderer drew
  // twelve. The planner believed 79,068 triangles against an 80,000 budget
  // while three drew 97,500 — with the whole sacrifice ladder already spent.
  road: 0,      // painted into the terrain mesh since N30; free
  car: 76,      // measured from the car pool by `createInstances`
  ped: 36,      // measured from the pedestrian pool by `createInstances` (E7)
  pedCity: 12,  // the figure seen from the air, `client/world/figure.js` (B7)
  marking: 2,
  // A bridge's deck: a box a tile, measured in `instances.js` like the rest.
  deck: 12,
  // A verged road tile is three bands instead of one quad (A113): four
  // triangles more, and arithmetic rather than a measurement.
  verge: 4,
  // A rain streak: two crossed quads, eight triangles (Q112, A115).
  rain: 8,
  pole: 12,     // a box; vertical, so it cannot be flattened
  wireHub: 2,
  wireArm: 2,
  // The railway (T2's L2 line and T3's train). Two flat quads for a rail tile
  // and its arms, and a box for a carriage — small, and small is not the
  // point: a term missing from the estimate is a term the budget cannot trade
  // away, which is the note above `road: 0` and the third time this project
  // has written it (P35, V5, here).
  railHub: 2,
  railArm: 2,
  carriage: 12,
  // A hull and its wake (T4b). Priced the moment the pools existed, because
  // P81's round found three that were not and the note above `road: 0` is
  // about exactly this.
  hull: 12,
  wake: 2,
  // An airliner (T5b). Five boxes: fuselage, nose, wings, tailplane, fin. One
  // at a time at each airport, so this term is tiny — and it is here because a
  // pool with no term is a pool the budget cannot trade away, which is the
  // fourth time this note has been written. The RADAR is a pool as well, and
  // its head is sixty triangles that turn: it rides in on `planes` rather than
  // a term of its own, because an airport has exactly one of each.
  plane: 136,
  // An overlay's mark, one flat quad a tile with something to say (V4). Fed
  // from what the pools held LAST frame rather than counted here: `countScene`
  // would have to call `bandAt` on every visible tile to know, which is the
  // overlay pass done twice. Measured at P89: 1,446 marks with `pollution` on
  // a played 64x64, and `budget_gate`'s overlay row was 1,884 triangles under
  // — which is this, and only this.
  overlayMark: 2,
};

/** One terrain chunk is 16x16 tiles at two triangles each. Terrain is not
 * optional and has no tiers — it is the ground — so it comes off the top of
 * the budget rather than being traded against. */
const CHUNK_TRIANGLES = 16 * 16 * 2;

let budget = 80000;
let costs = DEFAULT_COSTS;

/** The whole point of the slice: the budget is configurable. */
export function setBudget(triangles) {
  budget = Math.max(1000, Math.floor(triangles));
}

export function getBudget() {
  return budget;
}

/** Replaces the estimated per-instance costs with measured ones. Called once
 * the geometry exists, so the policy spends a real budget rather than a
 * remembered one. */
export function setCosts(measured) {
  costs = { ...DEFAULT_COSTS, ...measured };
}

export function getCosts() {
  return costs;
}

/** How many screen pixels one world tile covers.
 *
 * With an orthographic camera the vertical span is `view.span` tiles over the
 * canvas height, and every tile is that size — one number for the frame.
 *
 * A perspective camera puts every tile at a different size, so the quantity
 * becomes **per chunk** (slice V5, spec §8.2): the tile's own size in pixels at
 * the distance from the eye to the chunk's centre. Pass a `{ x, z }` in tile
 * coordinates to ask about a chunk; ask without one and you get the value at
 * the orbit target, which is where the two projections agree by construction —
 * the eye distance is derived from `span` for exactly that reason.
 */
/**
 * Where the perspective eye is and which way it looks, in TILE units.
 *
 * Two modes share it. In city mode the eye is on the orbit at a distance
 * derived from `span`, and the forward direction is toward the target. In
 * street mode the walker IS the eye and the look direction comes from its own
 * yaw and pitch — so the budget, the bounds and the per-chunk plan all measure
 * from where the player actually is rather than from an orbit that is no
 * longer there (slice E4).
 */
export function tilePixels(view, canvasHeight, chunk) {
  if (!view || !canvasHeight || !view.span) return 0;
  // Anything that is not a perspective mode is orthographic, including a bare
  // `{ span }` a test hands in.
  //
  // The VERTICAL extent, not `span` (A32, fixed in V7). `span` is tiles across
  // the shorter axis, so on a portrait phone it is the WIDTH and a tile covers
  // `canvasHeight / (span / aspect)` pixels — fewer than `canvasHeight / span`.
  // Reporting the larger number kept more detail on the device least able to
  // afford it, which is the wrong direction to be wrong in.
  // Every PERSPECTIVE mode prices a tile from where the eye actually is. Only
  // the orthographic camera can use the span alone, because only it has no
  // distance. A mode that falls through to this by omission is priced as though
  // it were on the orbit — which for a photo camera two metres off the ground
  // is out by a factor of twenty (F1).
  if (!PERSPECTIVE.has(view.mode)) return canvasHeight / verticalSpan(view);

  const focalPx = canvasHeight / (2 * Math.tan(((view.fov ?? 50) * Math.PI) / 360));
  const eye = eyeOf(view);   // one arithmetic, shared with `camera.js` (R1.6)
  const eyeX = eye.x;
  const eyeY = eye.y;
  const eyeZ = eye.z;
  const px = chunk ? chunk.x : view.targetX;
  const pz = chunk ? chunk.z : view.targetZ;
  // Never smaller than the near plane: a chunk at the eye would otherwise
  // report an unbounded size, and a chunk BEHIND the eye is simply far away —
  // the distance is unsigned, which is what stops it coming back as the finest
  // detail in the frame.
  const range = Math.max(0.5, Math.hypot(px - eyeX, eyeY - eye.ground, pz - eyeZ));
  return focalPx / range;
}

/** The modes with a perspective camera, which is every mode but one.
 *
 * Named rather than listed at each branch: three separate places ask "is this
 * a wedge or a box?", and a fourth mode added to two of them is a mode that is
 * priced one way and culled another (ruling 034, F1). */
const PERSPECTIVE = new Set(["city", "street", "photo"]);

/** Whether the renderer draws each CHUNK at its own plan in this mode.
 *
 * A different question from `PERSPECTIVE`, and the distinction cost a gate:
 * `instances.js` applies a per-chunk plan only in `city`, and F1 first taught
 * the estimate to do it in every perspective mode — so in street mode the
 * estimate priced distant chunks cheaply while the renderer drew them in full,
 * the ladder stopped stepping down, and the street frame came back empty. The
 * estimate has to price the frame the way the renderer draws it (P35), so the
 * two read this and neither carries a list of its own. */
export function usesChunkPlans(mode) {
  return mode === "city" || mode === "photo";
}

/** The resolvability thresholds, in pixels per tile. One table, read by the
 * frame plan and by every chunk plan, so the two can never disagree.
 *
 * Exported since D8: `l3` is a threshold the GATE's own viewport sits on the
 * wrong side of, and a test that hard-codes 160 to say so is the stale-model
 * defect this project keeps finding. */
export const RESOLVE = {
  props: 42, cars: 18, markings: 20, poles: 14, networks: 12,
  // A person is 0.085 of a tile tall — a THIRD of a car's length. Below about
  // fifty pixels a tile they are two pixels of a colour that is already on the
  // pavement, and there may be a hundred of them (slice E7).
  peds: 50,
  // The same person from the air (B7): a 12-triangle figure drawn from thirty
  // pixels a tile, so the city camera sees a crowd. Below that it is two
  // pixels of a colour already on the pavement.
  pedsCity: 30,
  shape: 30, shadows: 16, block: 13, trees: 8,
  // Above this a chunk is worth BAKING rather than instancing (slice E2, spec
  // §8.2): 160 px a tile at TILE_M = 20 is a chunk within about 40–60 m of the
  // camera, which is the range at which a wall stops being a silhouette.
  l3: 160,
};

/** A chunk's own plan: the frame's plan with whatever this chunk's zoom cannot
 * resolve taken away.
 *
 * Only ever coarser. The frame plan is what the budget bought and a chunk may
 * give more up but never take anything back — otherwise a distant chunk could
 * come out finer than the one under the cursor, which is the exact failure a
 * per-chunk policy is supposed to prevent. */
export function planForChunk(plan, px) {
  const out = { ...plan };
  // The one thing a chunk plan may ADD, and only when the frame allows any
  // street chunks at all: L3 is per chunk by definition — it is the answer to
  // "is this chunk close enough to be worth baking".
  out.l3 = plan.streetChunks > 0 && px >= RESOLVE.l3;
  if (px < RESOLVE.props) out.props = false;
  if (px < RESOLVE.cars) out.cars = false;
  if (px < RESOLVE.peds) out.peds = false;
  if (px < RESOLVE.pedsCity) out.pedsCity = false;
  if (px < RESOLVE.markings) out.markings = false;
  if (px < RESOLVE.poles) out.poles = false;
  if (px < RESOLVE.networks) out.networks = false;
  if (px < RESOLVE.shadows) out.shadows = false;
  if (px < RESOLVE.shape) {
    out.buildings = Math.min(out.buildings, TIER.SHAPE);
    out.treeDetail = Math.min(out.treeDetail, TIER.SHAPE);
  }
  if (px < RESOLVE.block) out.buildings = Math.min(out.buildings, TIER.BLOCK);
  if (px < RESOLVE.trees) out.trees = false;
  return out;
}

/** Estimated triangles for a given plan.
 *
 * `planFor(cx, cz)` makes it per chunk (slice V5). Under perspective most
 * chunks draw at a coarser plan than the frame's, so pricing them all at the
 * frame's plan over-charges — 77% over at close zoom, measured — and an
 * over-charging estimate silently sacrifices detail the frame had room for
 * (P35). Without it, the frame's own plan prices everything, which is exactly
 * right for an orthographic camera. */
export function estimate(counts, plan, planFor) {
  if (planFor && counts.chunks) {
    // The whole-frame terms go in once: terrain is counted against the frustum
    // footprint, the baked street chunks are a count around the camera rather
    // than a property of any one chunk, and the overlay's marks are a count of
    // what the last frame drew — none of the three is split per chunk, and a
    // term that lives only on the top-level counts is a term this path drops
    // silently (P89: the overlay's 2,892 triangles were priced in `estimate`
    // and never reached a perspective frame).
    let total = counts.groundChunks * CHUNK_TRIANGLES + streetCost(counts, plan)
      + (counts.overlayMarks ?? 0) * costs.overlayMark;
    for (const [key, part] of counts.chunks) {
      const cz = Math.floor(key / 4096);
      const cx = key - cz * 4096;
      // A BAKED chunk draws its buildings, trees, props, markings and wires in
      // its own mesh, which `streetCost` charges at what it measured, and the
      // instanced pass skips them there. Priced again here, S5's lot trees put
      // city span 10 at 98,496 estimated against 78,053 drawn.
      const looseShare = counts.bakedKeys?.has(key) ? 0 : 1;
      total += estimateOne({ ...part, groundChunks: 0, streetPerChunk: 0, looseShare }, planFor(cx, cz));
    }
    return total;
  }
  return estimateOne(counts, plan);
}

/** The baked street chunks, at what they MEASURED last frame (slice E3).
 *
 * The estimate cannot know what a chunk will hold before it is baked, and
 * guessing from the corridor count would be a remembered cost — the exact thing
 * P35 was about. So it is fed the average of what the cache is actually
 * holding; on the first frame that is zero and the estimate is low once, which
 * is what the render-and-measure loop is for.
 */
function streetCost(counts, plan) {
  // What the cache is holding AND the camera can see, never more than the plan
  // wants. `groundChunks` was the first cap and it is the wrong one: it counts
  // terrain chunks in the footprint whether or not a street was ever baked
  // there, which at close zoom charged for six blocks of facades that did not
  // exist and put the estimate 51% over (slice E5).
  const held = Math.min(plan.streetChunks ?? 0, counts.bakedChunks ?? 0);
  return held * (counts.streetPerChunk ?? 0);
}

/**
 * How much of the frame's instanced street furniture the baked chunks have
 * taken over.
 *
 * A baked chunk draws its own markings, poles and wires, so the instanced pass
 * skips those tiles — and an estimate that still charges for them is not merely
 * pessimistic, it drives the ladder down. At ortho medium span 40 the nine
 * baked chunks covered half a 64-tile city: the estimate read 78,776 against an
 * actual of 37,504, and the ladder threw away the trees to pay for triangles
 * nothing was drawing (slice E3).
 */
function bakedShare(counts) {
  const chunks = counts.groundChunks ?? 0;
  if (chunks <= 0) return 0;
  return Math.min(counts.bakedChunks ?? 0, chunks) / chunks;
}

function estimateOne(counts, plan) {
  const b = costs.building[plan.buildings] ?? 0;
  const t = plan.trees ? (costs.tree[plan.treeDetail] ?? 0) : 0;
  const p = plan.props ? costs.prop[2] : 0;

  // What the baked chunks have taken over is not drawn by the instanced pass:
  // exactly, for one chunk priced on its own (`looseShare`), and as a share of
  // the frame otherwise. Buildings, trees and props too — the instanced pass
  // skips a baked lot's box, a baked chunk's trees and its lamps.
  const loose = counts.looseShare ?? 1 - bakedShare(counts);
  const casters = (counts.buildings * b + counts.trees * t + counts.props * p) * loose;
  const flat = counts.roads * costs.road
    + (plan.cars !== false ? counts.cars * costs.car : 0)
    + (plan.peds !== false ? counts.peds * costs.ped : 0)
    // S2's ground detail rides the props rung, at its own measured cost.
    + (plan.props ? (counts.kerbs ?? 0) * costs.kerb + (counts.groundProps ?? 0) * costs.groundProp : 0)
    // The city crowd (B7): the figure from the air where it is drawn, and E7's
    // person where the same people are close enough to be drawn as one.
    + (plan.pedsCity !== false
      ? (counts.pedsCity ?? 0) * costs.pedCity + (counts.pedsCityNear ?? 0) * costs.ped
      : 0)
    + (plan.markings ? counts.markArms * costs.marking * loose : 0)
    + (counts.decks ?? 0) * costs.deck
    + (counts.verges ?? 0) * costs.verge
    + (counts.rain ?? 0) * costs.rain
    // Every network the renderer draws has a term here. Wire had none, and
    // `counts.poles` was computed and then never read — a term missing from
    // the estimate is a term the budget cannot trade away (P35). A pipe is not
    // drawn at all since S3 (A80): the water overlay's texture shows it.
    + (plan.networks !== false
      ? (counts.wireTiles * costs.wireHub + counts.wireArms * costs.wireArm
        + (counts.railTiles ?? 0) * costs.railHub + (counts.railArms ?? 0) * costs.railArm) * loose
      : 0)
    // The train rides the CARS rung: it is the same kind of thing the ladder
    // sacrifices first, and a line with three carriages on it is a rounding
    // error beside the traffic (T3).
    + (plan.cars !== false ? (counts.carriages ?? 0) * costs.carriage : 0)
    // The boats ride the cars rung too: they are the same kind of thing the
    // ladder sacrifices first.
    + (plan.cars !== false ? (counts.hulls ?? 0) * costs.hull + (counts.wakes ?? 0) * costs.wake : 0)
    // The aircraft and its radar ride the cars rung for the same reason (T5b).
    + (plan.cars !== false ? (counts.planes ?? 0) * costs.plane : 0)
    + (counts.overlayMarks ?? 0) * costs.overlayMark
    + (plan.poles !== false ? Math.round(counts.poles / 3) * costs.pole * loose : 0)
    // The baked street chunks, at what they MEASURED last frame (slice E3).
    //
    // The estimate cannot know what a chunk will hold before it is baked, and
    // guessing from the corridor count would be a remembered cost — the exact
    // thing P35 was about. So it is fed the average of what the cache is
    // actually holding; on the first frame that is zero and the estimate is
    // low once, which is what the render-and-measure loop is for.
    // Never more of them than there are ground chunks in view: a baked chunk
    // outside the frustum is culled like anything else, and charging all nine
    // at a close zoom that only sees two put the estimate 28% over.
    + streetCost(counts, plan)
    + counts.groundChunks * CHUNK_TRIANGLES
    // The water's surface, at two triangles a tile (E8). Off the top like the
    // terrain: it is the ground, and a term missing from the estimate is a term
    // the budget cannot trade away (P35).
    + counts.waterTiles * 2;

  // Casters count ONCE, and this used to be twice.
  //
  // A shadow pass does redraw every caster, and when that was found the actual
  // was 2× the estimate (ruling 019). It is not any more: measured on the real
  // page, toggling `shadowMap.enabled` moves `info.render.triangles` by exactly
  // zero — three resets the counter after the shadow pass, so the number this
  // budget is DEFINED by never sees it. Charging twice against a measurement
  // that only ever counts once put the estimate 92% over the truth at close
  // zoom, and the ladder dropped the props you zoomed in to look at (P35).
  //
  // The shadow pass still costs the GPU real work; that is a frame-time
  // question, and the ladder still sacrifices shadows before building detail.
  // It is not a triangle-budget question, because the triangle budget cannot
  // see it.
  return casters + flat;
}

/** The order in which detail is sacrificed. Deliberate: small props first,
 * then road markings, poles, shadows, then building surface detail, then
 * trees. Buildings are the city; grass tufts are not.
 *
 * One ladder, used twice — once by the estimate and once by the measurement —
 * so a plan cannot mean two different things depending on which gate produced
 * it. */
const LADDER = [
  // The farthest baked street chunk goes FIRST: it is the most expensive thing
  // in the frame and the one the player is least likely to be looking at
  // (spec §8.2, slice E2).
  // **Down to `KEEP_STREET_CHUNKS`, not to zero** (CG16, fastengine's port
  // audit). This read `> 0`, and `AGAIN` below only decides whether the rung
  // REPEATS — so a plan that already asked for one chunk dropped it at the
  // first `stepDown` and `chunkCeiling` then remembered 0 for that view. The
  // comment on `KEEP_STREET_CHUNKS` says the chunk under the camera is never
  // given up; this is the line that has to agree with it. A view too far out
  // for baked streets at all is still 0, by the resolvability gate below —
  // which is a different question from the budget's.
  (p) => (p.streetChunks > KEEP_STREET_CHUNKS
    ? ((p.streetChunks -= 1), "street chunk dropped")
    : ""),
  (p) => (p.props ? ((p.props = false), "props dropped") : ""),
  // Cars go late, between props and markings: they are the thing that was
  // asked for, and a city with no traffic reads as a model rather than a place.
  (p) => (p.cars ? ((p.cars = false), "cars dropped") : ""),
  // People go last of the three living things, and for the reason above turned
  // up: a street with nobody on it reads as a model, and the whole crowd is
  // 5,040 triangles of a 320,000 budget — 1.6%, measured, against the 24,000 a
  // car pool can reach. Sacrificing them buys almost nothing (slice E7).
  (p) => (p.peds ? ((p.peds = false), "people dropped") : ""),
  // The crowd from the air goes straight after the one on the pavement, and
  // for the same reason: six hundred of them at twelve triangles is 7,200 of a
  // 400,000 frame (B7).
  (p) => (p.pedsCity ? ((p.pedsCity = false), "city crowd dropped") : ""),
  (p) => (p.markings ? ((p.markings = false), "markings dropped") : ""),
  (p) => (p.poles ? ((p.poles = false), "poles dropped") : ""),
  (p) => (p.networks ? ((p.networks = false), "networks dropped") : ""),
  (p) => (p.shadows ? ((p.shadows = false), "shadows dropped") : ""),
  (p) => (p.buildings > TIER.SHAPE ? ((p.buildings = TIER.SHAPE), (p.treeDetail = TIER.SHAPE), "detail dropped") : ""),
  (p) => (p.treeDetail > TIER.BLOCK ? ((p.treeDetail = TIER.BLOCK), "trees simplified") : ""),
  (p) => (p.buildings > TIER.BLOCK ? ((p.buildings = TIER.BLOCK), "silhouettes only") : ""),
  (p) => (p.trees ? ((p.trees = false), "trees dropped") : ""),
];

/** Takes one step down the ladder. Returns false when there is nothing left to
 * give — at which point the city is boxes on ground and the budget is simply
 * too small for the map. */
/** The chunk the walker is standing in is never given up: it is the ground
 * under the camera, and a street view of unbaked instanced boxes is not a
 * cheaper picture of the same place, it is a different place (S1b).
 *
 * Read by the ladder's first rung AND by `AGAIN` — one number, two readers, as
 * of CG16. It is declared after `LADDER` because that is where it reads, and
 * the rung is a closure that runs long after this module is initialised. */
const KEEP_STREET_CHUNKS = 1;

/** Rungs that may be taken more than once, and the test for whether there is
 * still something on them worth having.
 *
 * Only the baked street chunks. The rung was walked past after ONE chunk, and
 * measured on a played city at street level that one chunk was 38,700
 * triangles while the entire rest of the ladder — props, cars, people,
 * markings, poles, networks, shadows, building detail, trees — came to 25,000.
 * So the frame gave up every car and every person in the street to save a
 * fifth of what the next chunk would have, and no street screenshot this
 * project has ever taken had a moving car in it (B4). */
const AGAIN = { 0: (plan) => (plan.streetChunks ?? 0) > KEEP_STREET_CHUNKS };

export function stepDown(plan) {
  while (plan.step < LADDER.length) {
    const note = LADDER[plan.step](plan);
    if (!(note && AGAIN[plan.step]?.(plan))) plan.step += 1;
    if (note) {
      plan.reason = note + " for budget";
      return true;
    }
  }
  return false;
}

export function ladderLength() {
  return LADDER.length;
}

/**
 * Chooses what to draw.
 *
 * Two gates, in order:
 *
 *   1. **Resolvability.** Below a few pixels a tile, detail is invisible, so it
 *      is dropped whether or not the budget allows it. Drawing a window sill
 *      smaller than a pixel is not a trade-off, it is waste.
 *   2. **Budget.** Whatever survives is stepped down until the estimate fits,
 *      and then stepped down again once per unit of measured overshoot. The
 *      order of sacrifice is deliberate: small props first, then markings,
 *      poles, shadows, then building detail. Buildings are the city; grass
 *      tufts are not.
 */
export function choosePlan(counts, view, canvasHeight, options = {}) {
  const px = options.tilePixels ?? tilePixels(view, canvasHeight);
  const cap = options.budget ?? budget;
  // Under perspective the renderer draws each chunk at its own plan, so the
  // estimate has to price them the same way or it over-charges (P35).
  const CHUNK = 16;
  const planFor = usesChunkPlans(view?.mode) && canvasHeight
    ? (base) => (cx, cz) => planForChunk(
      base, tilePixels(view, canvasHeight, { x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK }),
    )
    : undefined;

  // Gate one: what is resolvable at this zoom.
  let plan = {
    buildings: TIER.FULL,
    treeDetail: TIER.FULL,
    trees: true,
    props: true,
    markings: true,
    poles: true,
    networks: true,
    cars: true,
    peds: true,
    pedsCity: true,
    // How many chunks of baked street the tier allows around the camera. Set
    // by the caller from the tier (ruling 040); 0 means none at all.
    streetChunks: options.streetChunks ?? 0,
    l3: false,
    shadows: true,
    reason: "full",
    tilePixels: Math.round(px),
    step: 0,
  };
  if (px < RESOLVE.props) { plan.props = false; plan.reason = "props not resolvable"; }
  // A car is 0.22 of a tile long. Below about eighteen pixels a tile it is
  // four pixels of a colour that is already on the road, and there may be
  // hundreds of them (slice V1).
  if (px < RESOLVE.cars) { plan.cars = false; plan.reason = "cars not resolvable"; }
  if (px < RESOLVE.peds) { plan.peds = false; plan.reason = "people not resolvable"; }
  // Not under perspective. There the frame's `px` is the zoom at the view
  // TARGET, and the city crowd is already decided per spot (`figureAt` in
  // scene.js): cut here, a city camera at 40 tiles across read 27 px at the
  // target and dropped the whole crowd, while the foreground it was looking
  // over was well above 30 and the counter reported 167 people nobody drew
  // (B7). The ladder can still drop it for budget.
  if (px < RESOLVE.pedsCity && !planFor) { plan.pedsCity = false; plan.reason = "city crowd not resolvable"; }
  if (px < RESOLVE.markings) { plan.markings = false; plan.reason = "markings not resolvable"; }
  if (px < RESOLVE.poles) { plan.poles = false; plan.reason = "poles not resolvable"; }
  // A wire ribbon is 0.09 of a tile wide since S3 (A80; it was 0.16, and the
  // pipe main beside it 0.28), so below about twelve pixels a tile it is a line
  // about a pixel wide — and on a wired city the networks were the single
  // largest thing on screen: 13,476 instances and 43% of the frame at the
  // default span on a 64x64 (slice V2). The power and water overlays still say
  // where the network reaches.
  if (px < RESOLVE.networks) { plan.networks = false; plan.reason = "networks not resolvable"; }
  // L3 is a ZOOM, not a tier setting. The cache was baking its tier's quota at
  // every span, so a city-zoom frame paid for kerbs a third of a pixel wide and
  // the ladder sold the trees to afford them (slice E3). Half the per-chunk
  // threshold, because the frame's pixels are measured at the orbit target and
  // the chunks under the eye are nearer than that.
  if (px < RESOLVE.l3 / 2) { plan.streetChunks = 0; plan.reason = "street detail not resolvable"; }
  if (px < RESOLVE.shape) { plan.buildings = TIER.SHAPE; plan.treeDetail = TIER.SHAPE; plan.reason = "detail not resolvable"; }
  if (px < RESOLVE.shadows) { plan.shadows = false; plan.reason = "shadows not resolvable"; }
  if (px < RESOLVE.block) { plan.buildings = TIER.BLOCK; plan.reason = "silhouette only"; }
  if (px < RESOLVE.trees) { plan.trees = false; plan.reason = "buildings only"; }

  // Gate two: spend down to the budget, by estimate.
  while (plan.step < LADDER.length && estimate(counts, plan, planFor?.(plan)) > cap) stepDown(plan);

  plan.estimate = estimate(counts, plan, planFor?.(plan));
  plan.budget = cap;
  plan.overBudget = plan.estimate > cap;
  return plan;
}

/** The world-space rectangle the camera can actually see, plus a margin so a
 * building at the edge does not pop as it enters.
 *
 * This is what makes the budget mean anything. Counting the whole city when
 * only a twentieth of it is on screen made a zoomed-in view drop the very
 * detail it had the most room for. */
export function visibleBounds(view, aspect, margin = 3) {
  const halfY = view.span / 2;
  const halfX = halfY * Math.max(1, aspect);
  const pitch = view.pitch ?? Math.atan(1 / Math.SQRT2);

  if (PERSPECTIVE.has(view.mode)) {
    // A perspective frustum is a WEDGE, not a box: it opens out toward the
    // horizon, so a symmetric reach either cuts the distance off or pays for a
    // huge area behind the eye. The four corner rays are intersected with the
    // ground and the box is drawn round what they hit — with a ray that escapes
    // over the horizon clamped to the far plane, which is the only thing that
    // stops the answer running to infinity at a low pitch (slice V5), and the
    // reason street mode pulls its far plane in to where the fog already is.
    const fov = ((view.fov ?? 50) * Math.PI) / 180;
    const eye = eyeOf({ ...view, aspect });
    const eyeX = eye.x;
    const eyeY = eye.y;
    const eyeZ = eye.z;

    // Camera basis: forward from the eye, right and up from it.
    const f = [eye.fx, eye.fy, eye.fz];
    // right = normalise(f × up), up' = right × f
    const r = [f[2], 0, -f[0]];
    const rlen = Math.hypot(r[0], r[2]) || 1;
    r[0] /= rlen; r[2] /= rlen;
    const u = [
      r[1] * f[2] - r[2] * f[1],
      r[2] * f[0] - r[0] * f[2],
      r[0] * f[1] - r[1] * f[0],
    ];

    const tanY = Math.tan(fov / 2);
    const tanX = tanY * Math.max(aspect, 1e-3);
    const far = view.persp?.far ?? 4000;
    let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
    const corners = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      {
        const dx = f[0] + r[0] * sx * tanX + u[0] * sy * tanY;
        const dy = f[1] + r[1] * sx * tanX + u[1] * sy * tanY;
        const dz = f[2] + r[2] * sx * tanX + u[2] * sy * tanY;
        const len = Math.hypot(dx, dy, dz) || 1;
        // Where this corner ray meets the ground, or the far plane if it never
        // does. `t` is in world units along the normalised ray.
        const ny = dy / len;
        const t = ny < -1e-6 ? Math.min(far, eyeY / -ny) : far;
        const hx = eyeX + (dx / len) * t;
        const hz = eyeZ + (dz / len) * t;
        if (hx < x0) x0 = hx; if (hx > x1) x1 = hx;
        if (hz < z0) z0 = hz; if (hz > z1) z1 = hz;
        corners.push({ x: hx, z: hz });
      }
    }
    // The eye's own ground position too: at a high pitch the four corners can
    // all land beyond the tile the camera is directly over.
    if (eyeX < x0) x0 = eyeX; if (eyeX > x1) x1 = eyeX;
    if (eyeZ < z0) z0 = eyeZ; if (eyeZ > z1) z1 = eyeZ;
    // The FOOTPRINT as well as its box. The box of a wedge holds far more
    // ground than the wedge does, and terrain is frustum-culled by three — so
    // charging the budget for every chunk in the box over-charged it by a
    // quarter at a wide zoom (slice V5, and the same shape as N30's "charged
    // 49k for ground never drawn").
    return { x0: x0 - margin, x1: x1 + margin, y0: z0 - margin, y1: z1 + margin, footprint: corners };
  }

  // A rotated orthographic view sweeps a larger axis-aligned box than its own
  // rectangle; the diagonal covers every yaw without a per-angle special case.
  //
  // And a TILTED one sweeps further still. The screen's vertical half-extent
  // lands on the ground stretched by 1/sin(pitch) — at 20° that is nearly three
  // times as far — so a camera dropped towards the horizon (P34) sees a long
  // way up the map. Bounds that ignore it cull the distance away and the city
  // ends at a straight line across the screen.
  const reach = Math.hypot(halfX, halfY / Math.max(Math.sin(pitch), 0.15)) + margin;
  return {
    x0: view.targetX - reach, x1: view.targetX + reach,
    y0: view.targetZ - reach, y1: view.targetZ + reach,
  };
}

export function inBounds(bounds, x, y) {
  return !bounds || (x >= bounds.x0 && x <= bounds.x1 && y >= bounds.y0 && y <= bounds.y1);
}

/** Is a point inside the frustum's ground footprint?
 *
 * Four corner rays in order round the quad, so the sign of the cross product
 * with each edge is the same for every point inside it. The quad can be
 * non-convex only if the camera is upside down, which the pitch clamp forbids.
 */
export function inFootprint(bounds, x, z) {
  const quad = bounds?.footprint;
  if (!quad || quad.length !== 4) return true;
  let sign = 0;
  for (let i = 0; i < 4; i += 1) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    const cross = (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
    if (cross === 0) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** How many prop instances a tile draws on average, from the renderer's own
 * rules in `instances.js`: a paved tile gets a lamp above a hash of 0.72 and a
 * parked car above 0.44, and an open field gets two tufts above 0.55 and one
 * below. Averages rather than a per-tile hash, because the planner is deciding
 * what to draw and cannot afford to draw it first. */
const PROPS_PER_PAVED = 0.56;
const PROPS_PER_FIELD = 1.45;

/** How many marking instances one road tile draws, from its connection mask.
 *
 * The renderer's own rule (`roadMarkings` in `instances.js`), kept here so the
 * planner charges for what is actually drawn: nothing on a stub, one dash on a
 * straight run, and one arm per approach at a corner or a junction. Charging
 * one a tile understates a downtown grid by most of its markings.
 */
export function markingInstances(mask) {
  let bits = 0;
  for (let d = 0; d < 4; d += 1) if (mask & (1 << d)) bits += 1;
  if (bits < 2) return 0;
  return (mask === 5 || mask === 10) ? 1 : bits;
}

/** How many small instances the instanced pass poses with one building (S5,
 * S6) — the same rules `instances.js` uses, counted without the geometry. */
function extrasOf(b, tick) {
  let n = 0;
  const def = b.def ?? "";
  if (b.zone === 0 && def) {
    const shape = civicShape(def);
    if (shape.hub) n += 1;
    n += (shape.emits?.length ?? 0) * MOTION.smoke.puffs;
    if (shape.flag) n += 1;
    if (def === "park") n += 3 + (parkHasPond(b) ? 1 : 0);
  }
  if (b.zone === 1 && (b.level ?? 0) <= 2) n += 1.5;
  if (Number.isFinite(tick) && tick - (b.builtTick ?? 0) < TICKS_PER_YEAR / 2) n += 1;
  // A burning building (FLAG_BURNING): its column is denser than a chimney's
  // since A114 — `MOTION.fire.puffs` rather than `MOTION.smoke.puffs` — and the
  // estimate charges what the renderer actually pushes.
  if ((b.flags & 4) !== 0) n += MOTION.fire.puffs;
  return n;
}

/** Counts the renderer needs before it can plan. Cheap: no geometry touched. */
export function countScene(state, bounds, country = undefined, forest = undefined, street = undefined) {
  let trees = 0;
  let props = 0;
  let kerbs = 0;
  let groundProps = 0;
  let roads = 0;
  let poles = 0;
  let markArms = 0;
  // Road tiles standing on water: each is a deck slab, which is the only road
  // surface a crossing has — the rest of a road is painted into the terrain
  // mesh, and under a bridge the terrain is the riverbed (S13, ruling 047).
  let decks = 0;
  // Road tiles that keep their verges: the terrain mesh splits each into three
  // bands, which is four triangles more than a plain tile (A113).
  let verges = 0;
  let wireTiles = 0;
  let wireArms = 0;
  let railTiles = 0;
  let railArms = 0;
  // The same counts, split by 16x16 chunk, so a perspective frame can price
  // each chunk at its own plan (slice V5). One extra Map entry per chunk; the
  // per-tile work is the same walk it always was.
  const chunks = new Map();
  const CHUNK = 16;
  const blank = () => ({
    buildings: 0, trees: 0, props: 0, roads: 0, poles: 0, groundChunks: 0,
    markArms: 0, decks: 0, verges: 0, wireTiles: 0, wireArms: 0, railTiles: 0, railArms: 0, cars: 0, peds: 0,
    waterTiles: 0, kerbs: 0, groundProps: 0,
  });
  const chunkAt = (x, y) => {
    const key = ((y / CHUNK) | 0) * 4096 + ((x / CHUNK) | 0);
    let part = chunks.get(key);
    if (!part) { part = blank(); chunks.set(key, part); }
    return part;
  };
  const NET = 16;
  const FOREST = 2;
  const GRASS = 0;
  const ROCK = 5;
  const DIRT = 1;
  // Read once, and optional: a hand-built state with no zone layer is simply
  // unzoned (S2's plot kerbs are the first thing here to read it).
  const zones = state.tiles.zone;
  const cfg = getConfig();
  const MARSH = 7;
  const WATER = 3;
  const SHALLOW = 4;
  let waterTiles = 0;
  const width = state.width;
  // The water's surface is ONE mesh for the whole map (E8) — three cannot cull
  // half of it — so it is counted over the whole map rather than over what is
  // on screen. The opposite of N30's "charged 49k for ground never drawn": here
  // it really is all drawn, and pretending otherwise would under-charge.
  for (let i = 0; i < state.tiles.terrain.length; i += 1) {
    const t = state.tiles.terrain[i];
    if (t === WATER || t === SHALLOW) waterTiles += 1;
  }
  for (let i = 0; i < state.tiles.terrain.length; i += 1) {
    if (bounds && !inBounds(bounds, i % width, (i - (i % width)) / width)) continue;
    const x = i % width;
    const y = (i - x) / width;
    const part = chunkAt(x, y);
    const paved = (state.tiles.road[i] & NET) !== 0;
    if (paved) {
      roads += 1;
      part.roads += 1;
      const arms = markingInstances(state.tiles.road[i] & 15);
      markArms += arms;
      part.markArms += arms;
      const wet = state.tiles.terrain[i] === WATER || state.tiles.terrain[i] === SHALLOW;
      if (wet) { decks += 1; part.decks += 1; }
      if (vergeAt(state.tiles.road[i], cfg) !== undefined) { verges += 1; part.verges += 1; }
    }
    if ((state.tiles.wire[i] & NET) !== 0) {
      poles += 1;
      wireTiles += 1;
      part.poles += 1;
      part.wireTiles += 1;
      for (let d = 0; d < 4; d += 1) {
        if (state.tiles.wire[i] & (1 << d)) { wireArms += 1; part.wireArms += 1; }
      }
    }
    // The L2 rail line, the same shape as the wire (T2). A baked chunk draws
    // the real track instead, which `loose` already accounts for.
    if (state.tiles.rail && (state.tiles.rail[i] & NET) !== 0) {
      railTiles += 1;
      part.railTiles += 1;
      for (let d = 0; d < 4; d += 1) {
        if (state.tiles.rail[i] & (1 << d)) { railArms += 1; part.railArms += 1; }
      }
    }
    if (state.tiles.terrain[i] === WATER || state.tiles.terrain[i] === SHALLOW) part.waterTiles += 1;
    // From the city's tree list when there is one (S5: street trees, orchards,
    // a park's ring and shore willows are not forest tiles), else the forest.
    if (!forest && state.tiles.terrain[i] === FOREST && state.tiles.buildingId[i] === 0 && !paved) {
      trees += 1;
      part.trees += 1;
    }
    // Props, at the rate the renderer actually places them rather than one a
    // tile. Charging every paved tile and every field for a full prop put the
    // estimate over the budget at close zoom on a frame using a fifth of it,
    // and the ladder dropped props — the detail you zoomed in to see (P35).
    if (paved) { props += PROPS_PER_PAVED; part.props += PROPS_PER_PAVED; }
    else if (state.tiles.buildingId[i] === 0
      && (state.tiles.terrain[i] === GRASS || state.tiles.terrain[i] === MARSH)) {
      props += PROPS_PER_FIELD;
      part.props += PROPS_PER_FIELD;
    }
    // The ground's matter (S2), at the rates `instances.js` places it: stones
    // on rock (one or two) and dirt (six in ten), undergrowth in a wood, reeds
    // in a marsh; an empty plot's kerbs exactly, one per edge it does not share
    // with the same plot, and a sign on a quarter; and each hedgerow once,
    // from the same countryside the renderer asks.
    if (!paved && state.tiles.buildingId[i] === 0) {
      const t = state.tiles.terrain[i];
      let extra = t === ROCK ? 1.5 : t === DIRT ? 0.6 : (t === FOREST || t === MARSH) ? 1 : 0;
      let kerb = 0;
      const W = state.width;
      const tx = i % W;
      const ty = (i - tx) / W;
      const zone = zones ? zones[i] : 0;
      if (zone !== 0) {
        const same = (nx, ny) => nx >= 0 && ny >= 0 && nx < W && ny < state.height
          && zones[ny * W + nx] === zone && state.tiles.buildingId[ny * W + nx] === 0
          && (state.tiles.road[ny * W + nx] & 16) === 0;
        kerb = (same(tx, ty - 1) ? 0 : 1) + (same(tx, ty + 1) ? 0 : 1)
          + (same(tx - 1, ty) ? 0 : 1) + (same(tx + 1, ty) ? 0 : 1);
        extra += 0.25;
      }
      if (country) {
        const field = country.at(tx, ty);
        if (field) extra += (field.hedge[1] ? 1 : 0) + (field.hedge[2] ? 1 : 0);
      }
      // Their own counts, priced at their own cost: charged as props (90
      // triangles each) the close zoom's estimate went 31% over what was drawn.
      groundProps += extra;
      part.groundProps += extra;
      kerbs += kerb;
      part.kerbs += kerb;
    }
  }
  // NOT rounded: `props` is an expectation (0.56 a paved tile, 1.45 a field),
  // and rounding the total while the per-chunk parts stay fractional makes the
  // two disagree — which under perspective means the budget is spent against a
  // slightly different city from the one drawn.
  if (forest) {
    for (const t of forest.list) {
      const tx = Math.floor(t.x / forest.tileM);
      const ty = Math.floor(t.z / forest.tileM);
      if (!inBounds(bounds, tx, ty)) continue;
      trees += 1;
      chunkAt(tx, ty).trees += 1;
    }
  }
  // Parked cars in the shops' bays (S3), at a prop's measured price like the
  // random ones they replace.
  if (street) {
    for (const bay of street.bays) {
      const tx = Math.floor(bay.x / street.tileM);
      const ty = Math.floor(bay.z / street.tileM);
      if (!inBounds(bounds, tx, ty)) continue;
      props += 1;
      chunkAt(tx, ty).props += 1;
    }
  }
  let buildings = 0;
  for (const b of state.buildings) {
    if (!inBounds(bounds, b.x, b.y)) continue;
    buildings += 1;
    const part = chunkAt(b.x, b.y);
    part.buildings += 1;
    // What the instanced pass poses WITH a building, beyond its box: S6's
    // rotor, smoke and flag, a crane on a site, smoke off a fire; S5's benches
    // and pond in a park, and a house's bed and shed. Small, and still a cost
    // the estimate should know, at the ground props' measured price.
    const extra = extrasOf(b, state.tick);
    groundProps += extra;
    part.groundProps += extra;
  }
  // Only the chunks the camera can see. Terrain chunks are frustum-culled by
  // three.js, so counting the whole map charged the budget for ground that is
  // never drawn — 49k triangles of it on a 64x64 region, which is most of an
  // 80k budget spent on nothing.
  const chunksX = Math.ceil(state.width / 16);
  const chunksY = Math.ceil(state.height / 16);
  let groundChunks = chunksX * chunksY;
  if (bounds) {
    const cx0 = Math.max(0, Math.floor(bounds.x0 / 16));
    const cx1 = Math.min(chunksX - 1, Math.floor(bounds.x1 / 16));
    const cy0 = Math.max(0, Math.floor(bounds.y0 / 16));
    const cy1 = Math.min(chunksY - 1, Math.floor(bounds.y1 / 16));
    if (bounds.footprint) {
      // Against the footprint, not its box: three frustum-culls the terrain,
      // and the box of a wedge holds far more chunks than the wedge (V5).
      // A chunk counts if ANY of its corners or its centre is inside. Three
      // culls by bounding sphere, so a chunk that merely touches the frustum is
      // still drawn; testing the centre alone under-counted by 40% at a wide
      // zoom, which is the more dangerous direction — the measurement loop
      // corrects an over-estimate by stepping down and cannot see the other.
      groundChunks = 0;
      for (let cy = cy0; cy <= cy1; cy += 1) {
        for (let cx = cx0; cx <= cx1; cx += 1) {
          const x0 = cx * 16;
          const z0 = cy * 16;
          const touches = inFootprint(bounds, x0 + 8, z0 + 8)
            || inFootprint(bounds, x0, z0) || inFootprint(bounds, x0 + 16, z0)
            || inFootprint(bounds, x0, z0 + 16) || inFootprint(bounds, x0 + 16, z0 + 16);
          if (touches) groundChunks += 1;
        }
      }
    } else {
      groundChunks = Math.max(0, (cx1 - cx0 + 1)) * Math.max(0, (cy1 - cy0 + 1));
    }
  }
  return {
    buildings, trees, props, roads, poles, groundChunks, waterTiles,
    markArms, decks, verges, wireTiles, wireArms, railTiles, railArms, chunks, kerbs, groundProps,
    // Filled in by the caller from what the street cache measured last frame.
    streetPerChunk: 0,
    // Filled in by the caller from the traffic system's live count: the number
    // of cars is not a function of the tiles, it is a function of how long the
    // road has been busy.
    cars: 0,
    // ...and neither is the number of people, for the same reason.
    peds: 0,
    // ...nor the carriages on the line (T3), nor the boats on the water (T4b).
    carriages: 0,
    hulls: 0,
    wakes: 0,
    planes: 0,
    // ...nor the overlay's marks, which are a function of the bands the tiles
    // happen to be in and of whether an overlay is on at all.
    overlayMarks: 0,
  };
}

/**
 * How many baked street chunks the plan has said fit this view (B7, ruling
 * 019).
 *
 * The estimate charges the chunks that are baked, so it can only price the
 * ninth while the ninth IS baked. On `budget_gate`'s street view, with it
 * baked the estimate came to about 405,000 and shed it; after its two-second
 * grace it was evicted; the estimate, now charging eight, came to 380,134 and
 * asked for it back; rebake — every two seconds with the camera and the city
 * standing still, logged draw by draw. The shed made while the chunk could be
 * priced is the informed answer, so once a plan — estimated or measured — has
 * shed chunks at a view, that count is the ceiling until the view, the budget
 * or the world changes: hysteresis, which is what a threshold with feedback on
 * both sides of it needs.
 *
 * Pure, so the rule is tested; `scene.js` supplies the key and the counts.
 */
export function createChunkCeiling() {
  let key = "";
  let ceiling = Infinity;
  return {
    /** The most chunks a plan at this view may ask for. */
    cap(viewKey, wanted) {
      if (viewKey !== key) { key = viewKey; ceiling = Infinity; }
      return Math.min(wanted, ceiling);
    },
    /** After the measured loop: if it shed chunks, remember where it stopped. */
    settle(viewKey, before, after) {
      if (viewKey !== key) { key = viewKey; ceiling = Infinity; }
      if (after < before) ceiling = Math.min(ceiling, after);
    },
  };
}
