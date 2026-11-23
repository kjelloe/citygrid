// Input: tile trails, run-length coalescing, and the gesture state machine.
//
// All three are pure, which is deliberate. The DOM half of input is a dozen
// lines of `addEventListener`; everything that can be wrong — a road with holes
// in it, a drag that sends four hundred commands, a pinch that also pans, a tap
// that registers as a drag — is here, and can be tested without a browser.

import test from "node:test";
import assert from "node:assert/strict";
import { tileIndex, lineTiles, rectTiles, toRuns, runsLength } from "../client/input/runs.js";
import { createGestures, down, move, up, cancel, abandon, looked } from "../client/input/gestures.js";
import { editing, ownsArrows } from "../client/input/focus.js";
import { TOOLS, toolCommand, isAreaTool, buildCommand } from "../client/input/tools.js";
import { createState } from "../engine/state.js";
import { defaultOptions } from "../engine/options.js";
import { apply } from "../engine/reducer.js";
import { price } from "../engine/build-commands.js";
import { buildCost } from "../engine/rules.js";
import { RESULT } from "../shared/protocol.js";
import { NET_AVENUE } from "../client/constants-mirror.js";
import "../engine/build-commands.js";
import {
  HELD_KEYS, heldFor, panStep, turnStep, zoomFactor, turnMode, nearestYawStep,
  wheelZoom, WHEEL_STEP, WHEEL_MAX_STEPS,
  FAST_MULTIPLIER, FREE_TURN_SECONDS,
} from "../client/input/held.js";
import { CAMERA_BUTTONS, PAN_SECONDS, TURN_PER_SECOND } from "../client/ui/camera-model.js";
import { AREA_COMMANDS, isAreaCommand, CMD_JOIN } from "../engine/commands.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot } from "./helpers/sources.js";
import { tileAt, encodeRuns } from "../shared/grid.js";

// --- tile trails ------------------------------------------------------------

test("a diagonal drag leaves no holes", () => {
  // Pointer events are SAMPLED. At speed a drag reports tiles five apart, and
  // a road built from the reported tiles alone has gaps in it that the player
  // did not ask for and cannot see until the traffic will not flow.
  const tiles = lineTiles(0, 0, 5, 3);
  assert.equal(tiles[0].x, 0);
  assert.equal(tiles[0].y, 0);
  assert.deepEqual(tiles[tiles.length - 1], { x: 5, y: 3 });
  for (let i = 1; i < tiles.length; i += 1) {
    const step = Math.abs(tiles[i].x - tiles[i - 1].x) + Math.abs(tiles[i].y - tiles[i - 1].y);
    assert.ok(step <= 2, `jumped from ${JSON.stringify(tiles[i - 1])} to ${JSON.stringify(tiles[i])}`);
  }
});

test("a line to itself is one tile, not zero", () => {
  assert.deepEqual(lineTiles(4, 4, 4, 4), [{ x: 4, y: 4 }]);
});

test("lines are symmetric", () => {
  const forward = lineTiles(1, 2, 7, 9).map((t) => `${t.x},${t.y}`).sort();
  const back = lineTiles(7, 9, 1, 2).map((t) => `${t.x},${t.y}`).sort();
  assert.deepEqual(forward, back);
});

test("a rectangle covers its corners whichever way it is dragged", () => {
  const a = rectTiles(5, 5, 3, 2);
  const b = rectTiles(3, 2, 5, 5);
  assert.equal(a.length, 3 * 4);
  assert.deepEqual(a.map((t) => `${t.x},${t.y}`).sort(), b.map((t) => `${t.x},${t.y}`).sort());
});

// --- run-length coalescing --------------------------------------------------

test("a straight horizontal drag is ONE run", () => {
  // The whole point. CLAUDE.md: drag-paint is coalesced into one run-length
  // encoded command, never one per tile crossed. A 40-tile road across the wire
  // is two numbers.
  const width = 128;
  const indices = [];
  for (let x = 10; x < 50; x += 1) indices.push(tileIndex(x, 7, width));
  const runs = toRuns(indices);
  assert.deepEqual(runs, [tileIndex(10, 7, width), 40]);
});

test("runs are sorted and deduplicated", () => {
  // A drag doubles back on itself constantly — the pointer wobbles, and the
  // same tile arrives many times. Sending it twice would charge for it twice.
  const runs = toRuns([9, 7, 8, 7, 7, 10]);
  assert.deepEqual(runs, [7, 4]);
});

test("a gap becomes a second run rather than being papered over", () => {
  const runs = toRuns([3, 4, 5, 20, 21]);
  assert.deepEqual(runs, [3, 3, 20, 2]);
});

test("an empty trail produces no runs", () => {
  assert.deepEqual(toRuns([]), []);
});

test("runs always come in start/length pairs the engine will accept", () => {
  // cellsFromRuns rejects an odd-length array or a run of length <= 0. A client
  // that can emit one has a bug the engine will only report as INVALID.
  const messy = [5, 5, 6, 100, 99, 98, 3];
  const runs = toRuns(messy);
  assert.equal(runs.length % 2, 0, "runs must be pairs");
  for (let i = 1; i < runs.length; i += 2) assert.ok(runs[i] > 0, "a run must have length");
  assert.equal(runsLength(runs), new Set(messy).size, "every distinct tile must survive");
});

test("a vertical drag is one run per row, not one run", () => {
  // Honest failure: indices are row-major, so a vertical line is NOT contiguous
  // and cannot be coalesced. Better that the test says so than that someone
  // later assumes every drag is cheap.
  const width = 64;
  const indices = [];
  for (let y = 0; y < 5; y += 1) indices.push(tileIndex(3, y, width));
  assert.equal(toRuns(indices).length, 10);
});

// --- tools ------------------------------------------------------------------

test("every tool maps to a command the engine actually has", () => {
  for (const [name, tool] of Object.entries(TOOLS)) {
    assert.ok(tool.command, `${name} has no command`);
    assert.equal(typeof tool.command, "string");
  }
});

test("area tools and area commands agree", () => {
  // Two lists that must not drift: a tool marked as area-painting whose command
  // takes a single tile sends runs to something that will not read them.
  for (const [name, tool] of Object.entries(TOOLS)) {
    if (tool.command === undefined) continue;
    assert.equal(isAreaTool(name), isAreaCommand(tool.command),
      `${name} is ${isAreaTool(name) ? "" : "not "}an area tool but its command is ${isAreaCommand(tool.command) ? "" : "not "}an area command`);
  }
});

test("there is a tool for every area command the design exposes", () => {
  const covered = new Set(Object.values(TOOLS).map((t) => t.command));
  const missing = AREA_COMMANDS.filter((c) => !covered.has(c));
  // Demolition requests and nuisance reports are multiplayer tools and arrive
  // with the multiplayer lane; everything a solo player needs is here.
  assert.deepEqual(missing, ["requestDemolition", "reportNuisance"]);
});

test("the road tool builds a road", () => {
  assert.equal(toolCommand("road"), "placeRoad");
  assert.equal(toolCommand("nonsense"), undefined);
});

// --- gestures ---------------------------------------------------------------

const P = (id, x, y) => ({ id, x, y });
const types = (intents) => intents.map((i) => i.type);

test("one pointer with a build tool paints, and a tap builds one tile", () => {
  const g = createGestures({ building: () => true });
  assert.deepEqual(types(down(g, P(1, 100, 100))), ["paintStart"]);
  assert.deepEqual(types(up(g, P(1, 100, 100))), ["paintEnd"]);
});

test("a drag with a build tool paints a trail, not a pan", () => {
  const g = createGestures({ building: () => true });
  down(g, P(1, 100, 100));
  const moved = move(g, P(1, 140, 100));
  assert.deepEqual(types(moved), ["paintTo"]);
  assert.equal(moved[0].x, 140);
  assert.deepEqual(types(up(g, P(1, 140, 100))), ["paintEnd"]);
});

test("one pointer with no build tool pans, and only after the slop", () => {
  // A hand resting on a phone moves a pixel or two. Panning on that makes the
  // map feel like it is sliding away from the player.
  const g = createGestures({ building: () => false, slop: 6 });
  down(g, P(1, 100, 100));
  assert.deepEqual(types(move(g, P(1, 102, 101))), [], "inside the slop nothing happens");
  const panned = move(g, P(1, 120, 100));
  assert.deepEqual(types(panned), ["panBy"]);
  assert.equal(panned[0].dx, 18, "the pan starts from where the slop was broken, not from the press");
});

test("a press and release without movement is a tap, not a pan", () => {
  const g = createGestures({ building: () => false });
  down(g, P(1, 100, 100));
  move(g, P(1, 101, 100));
  assert.deepEqual(types(up(g, P(1, 101, 100))), ["tap"]);
});

test("a second pointer ends painting rather than painting two lines", () => {
  // Pinching to zoom while a build tool is selected must not leave a stray
  // stroke behind, and must not send half a command.
  const g = createGestures({ building: () => true });
  down(g, P(1, 100, 100));
  assert.deepEqual(types(down(g, P(2, 200, 100))), ["paintEnd"]);
});

test("two pointers spreading apart zoom in", () => {
  const g = createGestures({ building: () => false });
  down(g, P(1, 100, 100));
  down(g, P(2, 200, 100));
  const intents = move(g, P(2, 300, 100));
  const zoom = intents.find((i) => i.type === "zoomBy");
  assert.ok(zoom, `expected a zoom, got ${types(intents)}`);
  assert.ok(zoom.factor > 1, "spreading apart should zoom in");
});

test("two pointers twisting past the threshold rotate exactly one step", () => {
  // The camera has four snapped yaw angles (ruling 006), so a twist is a
  // discrete event. Emitting one per frame would spin the world.
  const g = createGestures({ building: () => false, twist: Math.PI / 4 });
  down(g, P(1, 0, 0));
  down(g, P(2, 100, 0));
  const half = move(g, P(2, 71, 71));   // 45 degrees
  const rotations = half.filter((i) => i.type === "rotate");
  assert.equal(rotations.length, 1, `expected one rotate, got ${types(half)}`);
  const again = move(g, P(2, 72, 71));  // a hair further
  assert.equal(again.filter((i) => i.type === "rotate").length, 0, "a twist must not rotate every frame");
});

test("lifting one of two pointers does not jump the map", () => {
  // The classic pinch bug: the remaining finger's position is compared against
  // the two-finger centroid and the map leaps by half the pinch width.
  const g = createGestures({ building: () => false, slop: 6 });
  down(g, P(1, 100, 100));
  down(g, P(2, 300, 100));
  move(g, P(2, 320, 100));
  up(g, P(2, 320, 100));
  const after = move(g, P(1, 108, 100));
  const pan = after.find((i) => i.type === "panBy");
  assert.ok(!pan || Math.abs(pan.dx) < 20, `the map jumped by ${pan?.dx}`);
});

test("cancel ends a stroke so a lost pointer cannot leave one open", () => {
  const g = createGestures({ building: () => true });
  down(g, P(1, 100, 100));
  assert.deepEqual(types(cancel(g)), ["paintEnd"]);
  assert.deepEqual(types(cancel(g)), [], "cancelling twice must not end it twice");
});

test("abandon throws a stroke away and says nothing (CG17)", () => {
  // `cancel` ENDS a stroke, and ending one is `paintEnd`, which the controller
  // turns into `commit()`. `setTool` called it before changing the tool — so
  // changing tool or pressing **Escape** in the middle of a drag built the
  // stroke with the tool that was in hand. Escape reads as "cancel" and it
  // built.
  //
  // So a tool change wants the other verb, and the difference between the two
  // is the whole fix: one emits `paintEnd`, the other emits nothing.
  const g = createGestures({ building: () => true });
  down(g, P(1, 100, 100));
  move(g, P(1, 140, 100));
  assert.deepEqual(types(abandon(g)), [], "abandoning a stroke announced something");
  assert.deepEqual(types(up(g, P(1, 140, 100))), [],
    "the release after an abandon still ended a stroke");
  // And the pointers are forgotten, as `cancel` forgets them: a pan that
  // thought a finger was still down would move the map on the next move.
  assert.equal(g.pointers.size, 0);
  assert.equal(g.painting, false);

  // The other verb is unchanged, because a lost pointer still ends its stroke.
  const h = createGestures({ building: () => true });
  down(h, P(1, 100, 100));
  assert.deepEqual(types(cancel(h)), ["paintEnd"], "cancel stopped ending strokes");
});

test("a stroke that never started does not end", () => {
  const g = createGestures({ building: () => false });
  assert.deepEqual(types(up(g, P(9, 5, 5))), [], "an unknown pointer is ignored");
});

// --- the camera is an orbit now (P34) ----------------------------------------
//
// `camera.js` imports three, which node cannot resolve — the vendored copy is
// reached through the page's importmap. So these read the source, and
// `tools/play_smoke.mjs` drags the real mouse across the real canvas.

const camera = readFileSync(join(repoRoot, "client", "render", "camera.js"), "utf8");
const controller = readFileSync(join(repoRoot, "client", "input", "controller.js"), "utf8");

test("the pitch belongs to the view, not to the module", () => {
  // Ruling 006 fixed the pitch at ~35.26°. The playtest asked to be able to
  // drop the camera towards the ground, which is a deliberate amendment: the
  // pitch moves, and the four snapped YAW angles stay on Q and E.
  assert.match(camera, /pitch: PITCH/, "a new view does not start at the isometric angle");
  // `applyPose` delegates the arithmetic to `client/world/orbit.js` since R1.6,
  // so the pitch is read there — and it has to be read from the VIEW in
  // whichever module does it.
  const orbit = readFileSync(join(repoRoot, "client", "world", "orbit.js"), "utf8");
  const eye = orbit.slice(orbit.indexOf("export function eyeOf("));
  const body = eye.slice(0, eye.indexOf("\n}"));
  assert.match(body, /view\.pitch/, "the eye is not posed from the view's own pitch");
  assert.equal(/Math\.(sin|cos)\(PITCH\)(?!\s*\?\?)/.test(body.replace(/view\.pitch \?\? PITCH/g, "")), false,
    "the eye is still posed from the module constant");
});

test("the pitch is clamped at both ends", () => {
  // Straight down is a degenerate lookAt — the up vector and the view direction
  // are parallel — and flat on the ground is a city seen edge-on.
  assert.match(camera, /export function pitchBy\(/);
  assert.match(camera, /MIN_PITCH/);
  assert.match(camera, /MAX_PITCH/);
  const min = /const MIN_PITCH = ([^;]+);/.exec(camera);
  const max = /const MAX_PITCH = ([^;]+);/.exec(camera);
  assert.ok(min && max, "the limits are not readable");
  const value = (expression) => Number(new Function(`return ${expression}`)());
  assert.ok(value(min[1]) > 0, "the camera can reach the horizon");
  assert.ok(value(max[1]) < Math.PI / 2, "the camera can look straight down, which has no up vector");
});

test("the mouse turns the camera freely, the keys still snap", () => {
  // Both, deliberately. Free rotation is what the playtest asked the right
  // button for; the four comfortable angles of ruling 006 are what Q and E are
  // for, and pressing one from any free angle lands back on the grid.
  assert.match(camera, /export function yawBy\(/, "there is no free rotation");
  const rotate = camera.slice(camera.indexOf("export function rotate("));
  assert.match(rotate.slice(0, rotate.indexOf("\n}")), /Math\.round\(/,
    "a key press from a free angle does not land back on the four snapped ones");
});

test("turning past a full circle keeps the yaw finite", () => {
  const yawBy = camera.slice(camera.indexOf("export function yawBy("));
  assert.match(yawBy.slice(0, yawBy.indexOf("\n}")), /Math\.PI \* 2/,
    "the yaw is never wrapped, so it grows without bound");
});

// --- one view, two projections (slice V5; ruling 034) ------------------------

test("the four snapped yaws survive the projection", () => {
  // Ruling 034 amends 006 and keeps the thing 006 was actually about: Q, E and
  // the twist land on the four comfortable angles in every mode. A camera that
  // snapped only in orthographic would make the promise "the same city, the
  // same four angles" false the moment anyone tilted.
  assert.match(camera, /export function setMode\(/, "there is no way to change projection");
  const rotate = camera.slice(camera.indexOf("export function rotate("));
  assert.match(rotate.slice(0, rotate.indexOf("\n}")), /Math\.round\(/,
    "rotate no longer snaps from wherever a drag left the camera");
  // `setYawStep` and `pitchBy` are mode-independent: they set the pose, and
  // `applyPose` is the only thing that knows which camera it is posing.
  const pose = camera.slice(camera.indexOf("export function applyPose("));
  assert.match(pose.slice(0, pose.indexOf("\n}")), /mode/,
    "applyPose does not know which projection it is posing");
});

test("the pitch is clamped in both projections", () => {
  // One clamp, applied in `pitchBy`, which neither camera can get around.
  assert.match(camera, /export function pitchBy\(/);
  const body = camera.slice(camera.indexOf("export function pitchBy("));
  assert.match(body.slice(0, body.indexOf("\n}")), /MIN_PITCH/);
  assert.match(body.slice(0, body.indexOf("\n}")), /MAX_PITCH/);
});

test("zoom means the same thing in both: span", () => {
  // `span` stays the single zoom control. Under perspective the eye distance is
  // derived from it, so switching projection does not jump the view — which is
  // what makes the setting a preference rather than a different game.
  // In `orbit.js` since R1.6, with the rest of the eye arithmetic.
  const orbit = readFileSync(join(repoRoot, "client", "world", "orbit.js"), "utf8");
  assert.match(orbit, /verticalSpan\(view\) \/ \(2 \* Math\.tan/,
    "the eye distance is not derived from span");
  // And `span` keeps its meaning: tiles across the SHORTER axis, which on a
  // portrait phone is the width. Deriving the distance as if it were the
  // vertical extent put the phone's camera at the wrong distance and every
  // drag on it missed (slice V5).
  assert.match(orbit, /export function verticalSpan\(/);
  assert.match(camera, /verticalSpan/, "camera.js no longer speaks of the span at all");
  const zoom = camera.slice(camera.indexOf("export function zoomBy("));
  assert.match(zoom.slice(0, zoom.indexOf("\n}")), /view\.span/);
});

test("a pan keeps the ground under the pointer where the pointer is", () => {
  // Under orthographic, pixels convert to tiles by a constant. Under
  // perspective they do not: the same drag moves the ground a long way at the
  // horizon and barely at all under the eye. The controller picks the tile at
  // the start of the drag and pans so it stays under the pointer.
  assert.match(controller, /grabbed/, "there is no grabbed point for a perspective pan");
  assert.match(controller, /mode === "ortho"|mode !== "city"/,
    "the pan does not distinguish the projections");
});

// --- photo mode (slice F1) ---------------------------------------------------
//
// The fourth mode. Source-read for the same reason as the rest of this section:
// `controller.js` is driven by a browser and `tools/play_smoke.mjs` presses the
// real keys on the real page. What is checked here is the shape of the rules —
// a build tool reachable from a camera mode is the defect, and it is one a
// screenshot cannot see.

test("photo mode is a mode everywhere, not a name in one file", () => {
  // Ruling 034: every mode goes through `client/world/orbit.js`, and a mode
  // half the arithmetic has never heard of is priced one way and drawn another.
  assert.match(camera, /MODES = \[[^\]]*"photo"/, "the camera does not know the mode exists");
  const orbit = readFileSync(join(repoRoot, "client", "world", "orbit.js"), "utf8");
  assert.match(orbit, /"photo"/, "eyeOf has no answer for the photo camera");
  const lod = readFileSync(join(repoRoot, "client", "render", "lod.js"), "utf8");
  assert.match(lod, /"photo"/, "the budget has no answer for the photo camera");
  const atmosphere = readFileSync(join(repoRoot, "client", "render", "atmosphere.js"), "utf8");
  assert.match(atmosphere, /"photo"/, "the fog has no answer for the photo camera");
});

test("photo mode owns the keyboard, so no tool can be reached from it", () => {
  // The same rule street mode has and for a stronger reason: a zoning drag from
  // a camera hanging over a roof is a district painted from an angle the player
  // cannot check. The branch returns before any tool key is read.
  const branch = controller.slice(controller.indexOf("if (photo() && !modified)"));
  const body = branch.slice(0, branch.indexOf("\n    }"));
  assert.ok(body.length > 0, "there is no photo branch in the keyboard handler");
  assert.match(body, /Escape/, "there is no way out with the keyboard");
  assert.match(body, /leavePhoto\(\)/, "Escape does not leave");
  assert.match(body, /walkKey\(/, "WASD does not fly the camera");
  assert.match(body, /return;\s*$/m, "the branch falls through to the build keys");
});

test("entering photo mode drops whatever was in hand", () => {
  const entry = controller.slice(controller.indexOf("function enterPhoto("));
  const body = entry.slice(0, entry.indexOf("\n  }"));
  assert.match(body, /setTool\(undefined\)/, "a tool survives into the camera mode");
  assert.match(body, /held\.clear\(\)/, "a held walk key survives into the camera mode");
});

test("the photo key and the button do the same thing", () => {
  // Ruling 027: a key without a screen is a feature only the manual has. The
  // button is in `client/ui/hud.js` and both call the controller.
  //
  // `C` for camera, and not the `P` this test asked for when it was written:
  // `p` is the pipe tool's shortcut and F1 took it, so the pipe silently stopped
  // being selectable by keyboard. `client/ui/camera-model.js` owns every key the
  // camera claims now, and `test/camera-model.test.js` fails on a collision (K1).
  assert.match(controller, /event\.key === "c" \|\| event\.key === "C"/, "there is no camera key");
  assert.equal(/event\.key === "p" \|\| event\.key === "P"/.test(controller), false,
    "the camera has taken the pipe tool's key again");
  const hud = readFileSync(join(repoRoot, "client", "ui", "hud.js"), "utf8");
  assert.match(hud, /onPhoto\?\.\(\)/, "there is no button");
  assert.match(hud, /onLeavePhoto\?\.\(\)/, "there is no way back on the screen");
  // And the way back has to STAY on the screen. Street mode's rule — the one
  // control left is the one that gets you out — and `reach_smoke` is why it is
  // a rule rather than a preference: an opener that hides itself cannot be the
  // toggle that closes it, and a player who cannot find Escape is stuck.
  //
  // K1 moved the button onto the camera cluster, so the rule moved with it: the
  // cluster is what must survive photo mode, and it is the only interface left.
  const css = readFileSync(join(repoRoot, "client", "style.css"), "utf8");
  assert.equal(/\[data-camera="photo"\][^{]*\.camera-cluster[^{]*\{[^}]*display:\s*none/.test(css), false,
    "photo mode hides the cluster that leaves it");
  const cluster = readFileSync(join(repoRoot, "client", "ui", "camera-model.js"), "utf8");
  assert.match(cluster, /modes: \["city", "ortho", "street", "photo"\][\s\S]*?id: "photo"|id: "photo"[\s\S]*?"photo"\]/,
    "the photo button does not appear in photo mode, so there is no way out of it");
});

test("the four snapped yaws still snap after a mode change", () => {
  // Photo mode leaves a free yaw behind it, the way the mouse does. Q and E
  // have to land back on the four comfortable angles from wherever that is,
  // which is `rotate`'s rounding — asserted above, and asserted here to be
  // reachable from the way photo mode gives the view back.
  const scene = readFileSync(join(repoRoot, "client", "render", "scene.js"), "utf8");
  const leave = scene.slice(scene.indexOf("function leavePhoto("));
  const body = leave.slice(0, leave.indexOf("\n  }"));
  assert.match(body, /setProjection\(/, "leaving photo mode does not restore a projection");
  assert.equal(/setProjection\("street"\)/.test(body), false,
    "leaving photo mode can drop the player into the street they never entered");
});

test("the near plane follows the eye, not the path the eye took", () => {
  // `budget_gate`'s photo row put the eye down at street level directly rather
  // than flying it there, and got the CITY's near plane — half a tile, which
  // clips the pavement the camera is standing on. The planes were being chosen
  // when the zoom changed and when a flight crossed the threshold, so any other
  // way of setting the eye left them stale: a jump, a shot list, a gate. They
  // are chosen in `applyPose` now, which every path goes through.
  const pose = camera.slice(camera.indexOf("export function applyPose("));
  assert.match(pose.slice(0, pose.indexOf("\n}")), /applyPlanes\(view\)/,
    "posing the camera does not choose its planes");
  const scene = readFileSync(join(repoRoot, "client", "render", "scene.js"), "utf8");
  const fly = scene.slice(scene.indexOf("function flyPhoto("));
  assert.equal(/applyZoom/.test(fly.slice(0, fly.indexOf("\n  }"))), false,
    "flying still rebuilds the frustum by hand, so another path can forget to");
});

test("the photo camera is a rate, like everything else that is held", () => {
  // Ruling 042 §3, and D7's lesson applied before it could be made again: a
  // camera that moves per FRAME travels twice as far on a machine twice as
  // fast.
  const photo = readFileSync(join(repoRoot, "client", "world", "photo.js"), "utf8");
  const step = photo.slice(photo.indexOf("export function photoStep("));
  assert.match(step.slice(0, step.indexOf("\n}")), /\* dt/, "the step is not scaled by the delta");
  const scene = readFileSync(join(repoRoot, "client", "render", "scene.js"), "utf8");
  assert.match(scene, /flyPhoto\(drawOptions\.move, dt\)/, "the frame loop does not fly the camera");
});

// --- held keys are a rate (slice K2, ruling 042 §3) --------------------------

test("a held arrow covers the same ground at any frame rate", () => {
  // The defect this slice is about: one nudge per `keydown` moves the camera by
  // whatever the operating system's key repeat happens to be, which is a
  // different distance on every machine and a stutter on all of them. A second
  // of holding has to be a second of holding.
  const span = 40;
  for (const dt of [1 / 60, 1 / 15, 1 / 144]) {
    let moved = 0;
    for (let t = 0; t < 1 - 1e-9; t += dt) moved += panStep(span, dt);
    const want = span / PAN_SECONDS;
    assert.ok(Math.abs(moved - want) / want < 0.01,
      `at dt=${dt.toFixed(4)} a second of holding moved ${moved.toFixed(4)}, wanted ${want}`);
  }
});

test("Shift hurries, and hurries by the same factor everywhere", () => {
  assert.equal(panStep(40, 1 / 60, true), panStep(40, 1 / 60) * FAST_MULTIPLIER);
  assert.equal(turnStep(1 / 60, true), turnStep(1 / 60) * FAST_MULTIPLIER);
  // Zoom is exponential, so "twice as fast" is the exponent doubling, not the
  // factor: two seconds of normal zoom must equal one second of fast zoom.
  const fast = zoomFactor(1, 1, true);
  const twice = zoomFactor(1, 1) ** 2;
  assert.ok(Math.abs(fast - twice) < 1e-9, `${fast} against ${twice}`);
});

test("a held pan is span-scaled, so it feels the same at any zoom", () => {
  assert.equal(panStep(80, 1 / 60) / panStep(40, 1 / 60), 2);
});

test("a tap on Q snaps and a hold turns freely", () => {
  assert.equal(turnMode(0), "snap");
  assert.equal(turnMode(FREE_TURN_SECONDS - 0.001), "snap");
  assert.equal(turnMode(FREE_TURN_SECONDS), "free");
  assert.equal(turnMode(2), "free");
});

test("a free turn lands on the nearest comfortable angle", () => {
  const quarter = Math.PI / 2;
  // Just past a step and just short of the next both land on the one they are
  // nearest, which is what "releasing lands you back on the four" means.
  assert.equal(nearestYawStep(quarter * 1.1), 1);
  assert.equal(nearestYawStep(quarter * 1.9), 2);
  assert.equal(nearestYawStep(0), 0);
  assert.equal(nearestYawStep(quarter * 3.4), 3);
});

test("every held key is a key the camera table already claims", () => {
  // The card, the cluster and the keyboard all read one table (ruling 042 §1).
  // A key that is held here and absent there is a control with no button and no
  // row on the help card — which is how the camera became folklore in the first
  // place.
  const byId = new Map(CAMERA_BUTTONS.map((b) => [b.id, b]));
  for (const [key, spec] of Object.entries(HELD_KEYS)) {
    const button = byId.get(spec.id);
    assert.ok(button, `${key} holds "${spec.id}", which is not a camera button`);
    const claimed = button.keys.map((k) => k.toLowerCase());
    assert.ok(claimed.includes(key.toLowerCase()),
      `${key} is held for ${spec.id}, whose keys are ${button.keys.join(", ")}`);
    assert.ok(button.repeats, `${spec.id} is held by ${key} but does not repeat`);
  }
});

test("every repeating camera button has a key that holds it", () => {
  // The other direction: a button that repeats and cannot be held from the
  // keyboard is ruling 042 §1's defect in reverse.
  for (const button of CAMERA_BUTTONS) {
    if (!button.repeats || button.keys.length === 0) continue;
    const held = button.keys.some((k) => heldFor(k)?.id === button.id);
    assert.ok(held, `${button.id} repeats and no key holds it`);
  }
});

test("the pad's four keys are four directions, not one", () => {
  const axes = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((k) => heldFor(k).axis);
  assert.equal(new Set(axes.map((a) => `${a.x},${a.y}`)).size, 4);
  // Opposites cancel, or one of them is pointing the wrong way.
  assert.equal(heldFor("ArrowLeft").axis.x + heldFor("ArrowRight").axis.x, 0);
  assert.equal(heldFor("ArrowUp").axis.y + heldFor("ArrowDown").axis.y, 0);
});

test("case does not decide whether a key works", () => {
  assert.equal(heldFor("Q").id, "rotate-left");
  assert.equal(heldFor("q").id, "rotate-left");
  assert.equal(heldFor("E").id, "rotate-right");
  assert.equal(heldFor("k"), undefined);
});

// --- the avenue tool (T1b) ---------------------------------------------------

test("the avenue tool sends the same command with a kind, and the reducer widens for it", () => {
  // Ruling 026: a capability with no control is not a feature. T1a gave the
  // engine a second road kind and only the deputy could ask for one.
  const cells = [tileAt(8, 1, 1), tileAt(8, 2, 1), tileAt(8, 3, 1)];
  const command = buildCommand("avenue", 1, { runs: encodeRuns(cells) });
  assert.equal(command.type, toolCommand("road"), "the avenue is not a second command");
  assert.equal(command.kind, "avenue");
  assert.equal(buildCommand("road", 1, { runs: encodeRuns(cells) }).kind, undefined,
    "a plain road carries a kind it did not ask for");

  const state = createState(defaultOptions({ width: 8, height: 8, seed: 3 }));
  apply(state, { type: CMD_JOIN, actor: 1, seat: 1, name: "One" });
  assert.equal(apply(state, command).result, RESULT.OK);
  for (const i of cells) {
    assert.ok((state.tiles.road[i] & NET_AVENUE) !== 0, `tile ${i} is a plain road`);
  }
  // And it is quoted at the avenue's price before it is issued, which is what
  // the toolbar shows while the pointer is down.
  const fresh = encodeRuns([tileAt(8, 1, 3), tileAt(8, 2, 3), tileAt(8, 3, 3)]);
  const quote = price(state, { type: command.type, actor: 1, runs: fresh }, TOOLS.avenue.priceKind);
  assert.equal(quote.cost, 3 * buildCost(state, "avenue"));
  assert.ok(quote.cost > 3 * buildCost(state, "road"), "an avenue quoted at a road's price");
});

// --- who owns the keyboard (CG101) ------------------------------------------

test("the camera keys are the map's unless the focus uses the arrows itself", () => {
  // The defect this closes was one operator: `event.target !== canvas`, so
  // "only the map may pan" — and nothing is focused at load, so the arrows,
  // `PageUp`, `PageDown` and `Home` the help card advertises did nothing until
  // the city was clicked, and clicking any HUD button turned them off again.
  // Found by fastengine porting the keyboard, and `reach_smoke` asks it in a
  // browser now; this is the same question in a millisecond.
  //
  // What ruling 028 protects is a widget that USES those keys, so that is what
  // these fakes stand for — anything with a `closest`.
  const inside = (hit) => ({ tagName: "BUTTON", closest: () => hit });
  assert.equal(ownsArrows(inside({ role: "toolbar" })), true, "a toolbar's arrows were stolen");
  assert.equal(ownsArrows(inside(null)), false, "a plain button blocked the camera");
  // At load there is no focus at all, which is the case that was broken.
  assert.equal(ownsArrows(undefined), false, "nothing focused meant no camera keys");
  assert.equal(ownsArrows(null), false);
  // The document and the body have no `closest` worth asking; neither owns them.
  assert.equal(ownsArrows({ tagName: "BODY" }), false);
});

test("a player who is typing keeps every key", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
    assert.equal(editing({ tagName }), true, `${tagName} lost the keyboard`);
  }
  assert.equal(editing({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(editing({ tagName: "BUTTON" }), false);
  assert.equal(editing(undefined), false);
  assert.equal(editing({}), false, "something with no tag name is not a field");
});

// --- CG20: the wheel's own distance ------------------------------------------

test("a mouse notch is one zoom step (CG20)", () => {
  // A flat 1.12 per event was right for exactly this case and nothing else.
  // 100 px is one notch in `deltaMode: 0`, which is what a mouse sends.
  assert.ok(Math.abs(wheelZoom(100, 0) - WHEEL_STEP) < 1e-9, String(wheelZoom(100, 0)));
  assert.ok(Math.abs(wheelZoom(-100, 0) - 1 / WHEEL_STEP) < 1e-9, String(wheelZoom(-100, 0)));
});

test("a trackpad's small deltas are small steps (CG20)", () => {
  // **Dozens of events a second, each a full notch**: a two-finger scroll
  // crossed the whole zoom range before the hand had moved. Ten pixels is a
  // tenth of a notch, and ten of them are one notch — which is the property
  // that matters, because a trackpad sends the distance in pieces.
  const tenth = wheelZoom(10, 0);
  assert.ok(tenth > 1 && tenth < 1.02, `a tenth of a notch zoomed by ${tenth}`);
  assert.ok(Math.abs(tenth ** 10 - WHEEL_STEP) < 1e-9,
    `ten tenths of a notch are ${tenth ** 10} rather than one notch`);
});

test("and a flung wheel is capped (CG20)", () => {
  // A kinetic trackpad fling, or a `deltaMode: 2` from a browser nobody has
  // tested, would otherwise teleport the camera across the whole range.
  const capped = WHEEL_STEP ** WHEEL_MAX_STEPS;
  assert.ok(Math.abs(wheelZoom(100000, 0) - capped) < 1e-9, String(wheelZoom(100000, 0)));
  assert.ok(Math.abs(wheelZoom(-100000, 0) - 1 / capped) < 1e-9, String(wheelZoom(-100000, 0)));
});

test("the wheel reads the units the event names (CG20)", () => {
  // `deltaMode` 1 is LINES and 2 is PAGES. A line is not a pixel, and treating
  // 3 lines as 3 pixels is a zoom nobody can feel.
  assert.ok(wheelZoom(3, 1) > 1.1, `three lines zoomed by ${wheelZoom(3, 1)}`);
  assert.ok(wheelZoom(1, 2) > 1.1, `one page zoomed by ${wheelZoom(1, 2)}`);
  assert.equal(wheelZoom(0, 0), 1, "no delta, no zoom");
  assert.equal(wheelZoom(Number.NaN, 0), 1, "a NaN delta must not become a NaN span");
});

// --- CG19: the four arrows are four holds ------------------------------------

test("the four arrows carry four different axes, and nothing else does (CG19)", () => {
  // The defect was a Map keyed by the button ID, and all four arrows are the
  // one `pan` button: holding Up then Right REPLACED the Up axis with Right's,
  // so there was no diagonal pan at all, and releasing either key deleted the
  // single entry so the other, still held, stopped too.
  //
  // The controller keys its holds by the id AND the axis now. This is the part
  // of it node can see: the table gives four distinct axes, which is what makes
  // four distinct handles possible.
  const axes = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((key) => heldFor(key));
  assert.equal(new Set(axes.map((a) => a.id)).size, 1, "the four arrows are not one button");
  const handles = axes.map((a) => `${a.id}:${a.axis.x},${a.axis.y}`);
  assert.equal(new Set(handles).size, 4, `four arrows made ${new Set(handles).size} handle(s)`);
  // And opposite arrows sum to nothing, which is what makes "both held" mean
  // "no pan" rather than "the last one pressed".
  const up = heldFor("ArrowUp").axis;
  const down = heldFor("ArrowDown").axis;
  assert.equal(up.x + down.x, 0);
  assert.equal(up.y + down.y, 0);
  // The keys that are NOT a pan carry no axis, so their handle is the id alone
  // and a second press of the same key cannot become a second hold.
  for (const key of ["PageUp", "PageDown", "+", "-", "q", "e"]) {
    assert.equal(heldFor(key).axis, undefined, `${key} carries an axis`);
  }
});

// --- CG50: a look-drag is not a tap -----------------------------------------

test("a look-drag does not end in a tap (CG50)", () => {
  // **Every release in street mode was a tap.** `onPointerMove` handles the
  // turn and returns before the recogniser sees anything, so `moved` stayed
  // false and `up` emitted a `tap` — which the street turns into
  // `walker.seek(groundAtPixel)`. Dragging to look and letting go WALKED the
  // player to whatever was under the pointer; under pointer lock, where
  // `offsetX` is frozen at the point the lock began, every click of the walk
  // buttons ended with a seek toward that one spot.
  const g = createGestures({ building: () => false });
  down(g, { id: 1, x: 100, y: 100, button: 0, buttons: 1 });
  // A look of forty pixels, in the form the locked path has: deltas, no
  // position. The caller has already turned the camera with these.
  for (let n = 0; n < 4; n += 1) looked(g, 10, -4);
  const out = up(g, { id: 1, x: 100, y: 100 });
  assert.equal(out.filter((i) => i.type === "tap").length, 0,
    `a look-drag emitted ${JSON.stringify(out)}`);
});

test("but a still press in the street is still a tap, so tap-to-walk works (CG50)", () => {
  // A34's tap-to-walk is the whole reason the `tap` intent exists down there,
  // and a hand does not hold perfectly still: below the slop it is a tap.
  const g = createGestures({ building: () => false });
  down(g, { id: 1, x: 40, y: 40, button: 0, buttons: 1 });
  looked(g, 1, -1);
  looked(g, 1, 0);
  const out = up(g, { id: 1, x: 40, y: 40 });
  assert.equal(out.filter((i) => i.type === "tap").length, 1,
    `a still press emitted ${JSON.stringify(out)}`);
});

test("and the travel does not carry from one gesture into the next (CG50)", () => {
  // `lookTravel` is per gesture, like `moved` — otherwise the first look of a
  // session would make every later tap a drag.
  const g = createGestures({ building: () => false });
  down(g, { id: 1, x: 10, y: 10, button: 0, buttons: 1 });
  for (let n = 0; n < 4; n += 1) looked(g, 10, 0);
  up(g, { id: 1, x: 10, y: 10 });
  down(g, { id: 2, x: 10, y: 10, button: 0, buttons: 1 });
  const out = up(g, { id: 2, x: 10, y: 10 });
  assert.equal(out.filter((i) => i.type === "tap").length, 1,
    "the previous gesture's look still counted");
});
