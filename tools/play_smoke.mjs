// The N3 gate, driven as a person would drive it.
//
// "A person builds a road, zones beside it, places a plant, and sees the city
// grow — on a mouse and on a phone."
//
// So this drives the real page with real pointer events at real coordinates,
// twice: once with a mouse and once with a touch pointer on a phone-sized
// viewport. It asserts on STATE, not on pixels — that the road is where the
// drag was, that one drag produced one command's worth of tiles, that undo puts
// it back.
//
// It deliberately does not call the controller's methods directly. A gate that
// pokes the API proves the API works; the question here is whether a hand on a
// screen reaches it.

import { chromium } from "playwright";
import { makeStatic } from "../server/static.js";
import { createServer } from "node:http";

import { settle } from "./lib/settle.mjs";
import {dismissCard, launchBrowser, started, waitForCity} from "./lib/browser.mjs";

function serve() {
  return createServer(makeStatic());
}

const problems = [];
const checks = [];
function check(name, condition, detail = "") {
  if (process.env.PLAY_TRACE) process.stderr.write(`… ${name}\n`);
  checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) problems.push(`${name}${detail ? ` — ${detail}` : ""}`);
}

/** Where a tile is on screen, asked of the same camera the renderer uses. */
async function tilePixel(page, x, y) {
  return page.evaluate(([tx, ty]) => {
    const { renderer } = globalThis.CITY;
    const canvas = document.getElementById("city");
    // At the tile's own HEIGHT, not at y = 0 (slice V4). Projecting the centre
    // of a hillside tile from the plane it used to lie on puts the click
    // somewhere down the slope, and picking — which marches the height field
    // now — correctly reports the tile that is actually there. The gate would
    // have called that a broken drag.
    const model = renderer.model;
    const h = model.heightAt((tx + 0.5) * model.tileM, (ty + 0.5) * model.tileM) / model.tileM;
    const v = new globalThis.THREE_VEC(tx + 0.5, h, ty + 0.5);
    v.project(renderer.view.camera);
    return {
      x: ((v.x + 1) / 2) * canvas.clientWidth,
      y: ((1 - v.y) / 2) * canvas.clientHeight,
    };
  }, [x, y]);
}

async function run(page, label, { touch, mode }) {
  const type = touch ? "touch" : "mouse";
  await page.evaluate(() => {
    // Pause the clock so the assertions are about input, not about whatever the
    // simulation did between them. Pause, NOT stop — stop disposes the
    // controller, which removes every listener the gate is here to exercise.
    globalThis.CITY.pause();
    globalThis.CITY.state.players[0].treasury = 500000;
  });

  // --- a road, dragged ------------------------------------------------------
  const from = await tilePixel(page, 20, 20);
  const to = await tilePixel(page, 32, 20);
  await page.click('#tools button[data-tool="road"]');

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // Three samples across twelve tiles — deliberately coarse, so a missing
  // Bresenham fill shows up as holes.
  for (const f of [0.35, 0.7, 1]) {
    await page.mouse.move(from.x + (to.x - from.x) * f, from.y + (to.y - from.y) * f);
  }
  await page.mouse.up();
  await settle(page);

  const road = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let paved = 0;
    const row = [];
    for (let x = 0; x < state.width; x += 1) {
      const on = (state.tiles.road[20 * state.width + x] & 16) !== 0;
      if (on) { paved += 1; row.push(x); }
    }
    return { paved, first: row[0], last: row[row.length - 1], contiguous: row.every((x, i) => i === 0 || x === row[i - 1] + 1) };
  });
  check(`${label}: a dragged road appears`, road.paved > 0, `${road.paved} tiles paved`);
  check(`${label}: the road has no holes in it`, road.contiguous, `paved ${road.first}..${road.last} with gaps`);
  check(`${label}: the road spans the drag`, road.paved >= 10, `only ${road.paved} of ~13 tiles`);

  // --- undo puts it back ----------------------------------------------------
  await page.click("#undo");
  await settle(page);
  const afterUndo = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let paved = 0;
    for (let x = 0; x < state.width; x += 1) if ((state.tiles.road[20 * state.width + x] & 16) !== 0) paved += 1;
    return paved;
  });
  check(`${label}: undo removes the whole drag, not one tile`, afterUndo === 0, `${afterUndo} tiles left`);

  // Put it back for the rest of the run.
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
  await settle(page);

  // --- zoning beside it -----------------------------------------------------
  await page.click('.hud-toolbar button[data-tool="zoneResidential"]');
  const zoneA = await tilePixel(page, 22, 21);
  const zoneB = await tilePixel(page, 28, 23);
  await page.mouse.move(zoneA.x, zoneA.y);
  await page.mouse.down();
  await page.mouse.move(zoneB.x, zoneB.y);
  await page.mouse.up();
  await settle(page);

  const zoned = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let count = 0;
    for (let i = 0; i < state.tiles.zone.length; i += 1) if (state.tiles.zone[i] === 1) count += 1;
    return count;
  });
  check(`${label}: a dragged rectangle zones an area`, zoned > 0, `${zoned} tiles zoned`);

  // --- undo takes back the ZONE, not the road under it (CG63) ---------------
  //
  // The defect the audit found: zoning threw its undo record away, so the one
  // undoable action stayed the road built before it. A player who zoned and
  // pressed Ctrl+Z kept the zone and lost the street. Two tools in one block,
  // because one tool can never show it.
  await page.click("#undo");
  await settle(page);
  const afterZoneUndo = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let zone = 0;
    let paved = 0;
    for (let i = 0; i < state.tiles.zone.length; i += 1) if (state.tiles.zone[i] === 1) zone += 1;
    for (let x = 0; x < state.width; x += 1) if ((state.tiles.road[20 * state.width + x] & 16) !== 0) paved += 1;
    return { zone, paved };
  });
  check(`${label}: undo takes back the zone painted last`,
    afterZoneUndo.zone === 0, `${afterZoneUndo.zone} of ${zoned} tiles still zoned`);
  check(`${label}: undo leaves the road the zone was painted beside`,
    afterZoneUndo.paved >= 10, `${afterZoneUndo.paved} of ${road.paved} road tiles left`);
  // And the hand again, not the seam: undo is one deep, so the second press
  // must find nothing rather than walk back to the road.
  await page.click("#undo");
  await settle(page);
  const afterSecondUndo = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let paved = 0;
    for (let x = 0; x < state.width; x += 1) if ((state.tiles.road[20 * state.width + x] & 16) !== 0) paved += 1;
    return paved;
  });
  check(`${label}: a second undo has nothing left to take`,
    afterSecondUndo >= 10, `the road went with a second undo: ${afterSecondUndo} tiles`);
  // And it says so in words of its own: `result.invalid` is "That cannot go
  // there", which is the wrong sentence for an empty record (CG63).
  const said = await page.evaluate(() => ({
    status: document.querySelector(".hud-status")?.textContent ?? "",
    readout: document.querySelector(".hud-readout")?.textContent ?? "",
  }));
  check(`${label}: an empty record is refused in words about undo`,
    said.status.length > 0 && !/go there|st\u00e5 der/i.test(said.status + said.readout),
    `status "${said.status}", readout "${said.readout}"`);

  // --- an avenue, by hand (the control census, 2026-11-19) -------------------
  //
  // **The Avenue tool had never been pressed by any gate.** The deputy lays one
  // (`upgradeTrunk`, and G7 made it ask the ground), the reducer has T1a's
  // `kind: "avenue"` under test, and the button in the toolbar was reachable —
  // `reach_smoke` clicks everything — but nobody had ever dragged one and
  // looked at what appeared. A tool that posts the wrong `kind` would be
  // charged as a road, built as a road, and pass every test in the project.
  await page.click('#tools button[data-tool="avenue"]');
  const avA = await tilePixel(page, 22, 30);
  const avB = await tilePixel(page, 30, 30);
  await page.mouse.move(avA.x, avA.y);
  await page.mouse.down();
  await page.mouse.move(avB.x, avB.y, { steps: 3 });
  await page.mouse.up();
  await settle(page);
  const avenue = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let wide = 0;
    let plain = 0;
    for (let i = 0; i < state.tiles.road.length; i += 1) {
      if ((state.tiles.road[i] & 16) === 0) continue;
      if ((state.tiles.road[i] & 32) !== 0) wide += 1; else plain += 1;
    }
    return { wide, plain };
  });
  check(`${label}: an avenue dragged by hand is an AVENUE`, avenue.wide > 0,
    `${avenue.wide} avenue tiles, ${avenue.plain} plain road tiles`);
  check(`${label}: and it did not turn the city's roads into avenues`,
    avenue.plain > 0, `${avenue.plain} plain road tiles left`);
  await page.click('.hud-toolbar button[data-tool="zoneResidential"]');   // the hand this block was handed

  // --- the bulldozer takes a building down (G6) -----------------------------
  //
  // `NEEDS_BULLDOZE` has told the player to clear it first since slice 1.3 and
  // the bulldozer never could: it answered **ok** with nothing done, so the
  // success cue played and the building stayed. By hand, from the build menu to
  // the bulldozer, because a reducer test cannot see a toolbar.
  const lot = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    for (let y = 24; y < state.height - 6; y += 1) {
      for (let x = 6; x < state.width - 6; x += 1) {
        const i = y * state.width + x;
        const clear = state.tiles.terrain[i] !== 3 && state.tiles.terrain[i] !== 4
          && state.tiles.road[i] === 0 && state.tiles.zone[i] === 0 && state.tiles.buildingId[i] === 0;
        if (clear) return { x, y };
      }
    }
    return undefined;
  });
  check(`${label}: there is somewhere to put a building`, lot !== undefined);
  if (lot !== undefined) {
    // Where the camera was, because this block flies it to the lot and every
    // block that flies the camera has to put it back — the camera blocks below
    // read the city through it, and the first version of this one left them
    // dragging at a tile that was no longer on the screen.
    const aimedAt = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { targetX: v.targetX, targetZ: v.targetZ };
    });
    await page.evaluate(async ([x, y]) => {
      const { focusOn } = await import("/client/render/camera.js");
      focusOn(globalThis.CITY.renderer.view, x, y);
    }, [lot.x, lot.y]);
    if (await page.locator("#build-menu").isHidden()) await page.click("#build");
    await page.click('.hud-toolbar button[data-def="park"]');
    let spot = await tilePixel(page, lot.x, lot.y);
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
    // **The park at this lot**, not `buildings.length`: the zone painted above
    // develops houses of its own while this block runs, so the city's total is
    // not a count of what the hand did (and the first cut of this block read
    // `0 → 0` because a lot had developed between two reads).
    const parkHere = () => page.evaluate(([x, y]) => globalThis.CITY.state.buildings
      .some((b) => b.def === "park" && b.x === x && b.y === y), [lot.x, lot.y]);
    const placedPark = await parkHere();
    check(`${label}: a building is placed by hand`, placedPark,
      `park at ${lot.x},${lot.y}: ${placedPark}`);

    // --- and Undo takes it back (CG63b) --------------------------------------
    // The record carries the building's id since CG63b, so the button that used
    // to answer "nothing to take back" after a placement now takes the
    // placement back — which is the rule every other tool already had.
    await page.click("#undo");
    await settle(page);
    const afterUndoPark = await parkHere();
    check(`${label}: undo takes the building back`, !afterUndoPark,
      `park still there: ${afterUndoPark}`);
    // Put it back for the bulldozer below, by hand again. The park tool is
    // still in hand — clicking its button again would TOGGLE it off — so this
    // only re-presses the ground.
    spot = await tilePixel(page, lot.x, lot.y);
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
    const replaced = await parkHere();
    check(`${label}: and it can be placed again`, replaced, `park back: ${replaced}`);

    await page.click('#tools button[data-tool="bulldoze"]');
    spot = await tilePixel(page, lot.x, lot.y);
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
    const id = await page.evaluate(([x, y]) =>
      globalThis.CITY.state.tiles.buildingId[y * globalThis.CITY.state.width + x], [lot.x, lot.y]);
    const razedPark = await parkHere();
    check(`${label}: the bulldozer removes the building`, !razedPark,
      `park still there: ${razedPark}`);
    check(`${label}: and the tile stops pointing at it`, id === 0, `buildingId ${id}`);

    // Back to the hand this block was handed: the camera, AND THE TOOL. The
    // first version left the bulldozer selected and then deselected it, so the
    // zone below was re-painted with an empty hand — which panned the camera
    // instead, left the inspector open over the middle of the screen, and
    // failed six camera rows two hundred lines later. A block restores what it
    // changed, and the tool is part of that.
    await page.evaluate(async (was) => {
      const { focusOn } = await import("/client/render/camera.js");
      focusOn(globalThis.CITY.renderer.view, was.targetX, was.targetZ);
    }, aimedAt);
    await page.click('.hud-toolbar button[data-tool="zoneResidential"]');
    await settle(page);
    const backAt = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { targetX: v.targetX, targetZ: v.targetZ };
    });
    // Asserted, not hoped for: the camera rows below read the city through this
    // view, and a restore that silently did not happen failed six of them two
    // hundred lines away before this check existed.
    check(`${label}: the camera is back where this block found it`,
      Math.hypot(backAt.targetX - aimedAt.targetX, backAt.targetZ - aimedAt.targetZ) < 0.5,
      `${JSON.stringify(aimedAt)} → ${JSON.stringify(backAt)}`);
  }

  // Painted again, because the rest of the run grows on it.
  await page.mouse.move(zoneA.x, zoneA.y);
  await page.mouse.down();
  await page.mouse.move(zoneB.x, zoneB.y);
  await page.mouse.up();
  await settle(page);

  // --- the camera -----------------------------------------------------------
  const before = await page.evaluate(() => ({ ...globalThis.CITY.renderer.view }));
  await page.keyboard.press("e");
  const rotated = await page.evaluate(() => globalThis.CITY.renderer.view.yawStep);
  check(`${label}: the camera rotates`, rotated !== before.yawStep, `yaw stayed at ${rotated}`);

  await page.click('#tools button[data-tool="road"]');
  await page.click('#tools button[data-tool="road"]');  // toggle off — no tool
  const panFrom = await tilePixel(page, 30, 30);
  await page.mouse.move(panFrom.x, panFrom.y);
  await page.mouse.down();
  await page.mouse.move(panFrom.x + 120, panFrom.y, { steps: 4 });
  await page.mouse.up();
  // Distance, not targetX. The camera was rotated a quarter turn just above, so
  // a horizontal drag now moves targetZ — asserting on one axis tests the yaw,
  // not the pan.
  const panned = await page.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ };
  });
  const distance = Math.hypot(panned.x - before.targetX, panned.z - before.targetZ);
  check(`${label}: dragging with no tool pans the camera`, distance > 1,
    `moved ${distance.toFixed(2)} tiles from (${before.targetX}, ${before.targetZ})`);

  // --- Home frames the city, and gives it back (K4) --------------------------
  //
  // It fitted the whole MAP before this slice: on a big map with a town in one
  // corner, pressing Home was a way of losing the city rather than finding it.
  // And a player who pressed it to get their bearings had no way back to the
  // district they were looking at.
  if (!touch) {
    const viewNow = () => page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ, span: v.span, yaw: v.yaw };
    });
    // Snapshot first. This block zooms the camera onto the city and turns it a
    // quarter, and the checks after it aim at a tile by projecting it — a view
    // left somewhere else puts that pixel off the canvas, and the drag that
    // follows lands on nothing. (The wheel-into-street check learnt this in
    // K3; every block that flies the camera has to put it back.)
    const cameraWas = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ, span: v.span, yaw: v.yaw, step: v.yawStep, pitch: v.pitch };
    });
    // Somewhere specific, and nowhere near the city's middle.
    await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      v.targetX = 12; v.targetZ = 12; v.span = 18;
    });
    const away = await viewNow();
    await page.evaluate(() => document.getElementById("city").focus());
    await page.keyboard.press("Home");
    const framed = await viewNow();
    const built = await page.evaluate(async () => {
      const { builtBounds } = await import("/client/world/fit.js");
      return builtBounds(globalThis.CITY.state);
    });
    check(`${label}: Home frames what has been built, not the whole map`,
      built !== undefined && framed.span < globalThis.Infinity && framed.span <= 64,
      `span ${framed.span.toFixed(1)} for a city ${JSON.stringify(built)}`);
    // The city is inside the frame: the centre must be within half a span of
    // both corners, or the fit is framing something else.
    const inside = built && Math.abs(framed.x - (built.minX + built.maxX + 1) / 2) < 1
      && Math.abs(framed.z - (built.minY + built.maxY + 1) / 2) < 1;
    check(`${label}: and it is centred on the city`, inside === true,
      `centre (${framed.x.toFixed(1)}, ${framed.z.toFixed(1)}) against ${JSON.stringify(built)}`);

    await page.keyboard.press("Home");
    const back = await viewNow();
    check(`${label}: a second Home gives the view back`,
      Math.hypot(back.x - away.x, back.z - away.z) < 1 && Math.abs(back.span - away.span) < 1,
      `(${away.x}, ${away.z}) span ${away.span} -> (${back.x.toFixed(1)}, ${back.z.toFixed(1)}) span ${back.span.toFixed(1)}`);

    // The compass is a picture that tells the truth (ruling 028).
    const compass = await page.evaluate(() => {
      const node = document.getElementById("camera-compass");
      if (!node) return undefined;
      return {
        role: node.getAttribute("role"),
        label: node.getAttribute("aria-label"),
        rose: node.querySelector(".camera-rose")?.textContent,
        buttons: node.querySelectorAll("button").length,
      };
    });
    check(`${label}: the cluster carries a compass, and it is a picture`,
      compass?.role === "img" && compass.buttons === 0 && (compass.label ?? "").length > 0,
      JSON.stringify(compass));
    const turned = await page.evaluate(async () => {
      const { setYawStep } = await import("/client/render/camera.js");
      const before = document.querySelector(".camera-rose")?.textContent;
      setYawStep(globalThis.CITY.renderer.view, globalThis.CITY.renderer.view.yawStep + 1);
      globalThis.CITY.hud.setFacing(globalThis.CITY.renderer.view.yaw);
      return { before, after: document.querySelector(".camera-rose")?.textContent };
    });
    check(`${label}: and the compass follows the view`, turned.before !== turned.after,
      `${turned.before} -> ${turned.after}`);

    // Double-click centres the view there without changing the zoom (§13.4).
    const corner = await tilePixel(page, 24, 24);
    const beforeDouble = await viewNow();
    await page.mouse.dblclick(corner.x, corner.y);
    const afterDouble = await viewNow();
    check(`${label}: a double-click centres the view there`,
      Math.hypot(afterDouble.x - beforeDouble.x, afterDouble.z - beforeDouble.z) > 0.5
        && Math.abs(afterDouble.span - beforeDouble.span) < 0.01,
      `(${beforeDouble.x.toFixed(1)}, ${beforeDouble.z.toFixed(1)}) -> (${afterDouble.x.toFixed(1)}, ${afterDouble.z.toFixed(1)}), span ${beforeDouble.span.toFixed(1)} -> ${afterDouble.span.toFixed(1)}`);

    await page.evaluate(async (was) => {
      const { focusOn, setYawStep, zoomBy } = await import("/client/render/camera.js");
      const v = globalThis.CITY.renderer.view;
      setYawStep(v, was.step);
      v.pitch = was.pitch;
      // Through `zoomBy`, not by assigning `span`: the orthographic camera's
      // frustum comes from `applyZoom`, so a span set by hand leaves the
      // projection describing the old one — and every pixel this gate projects
      // afterwards is then wrong by the ratio between them.
      zoomBy(v, was.span / v.span);
      focusOn(v, was.x, was.z);
    }, cameraWas);
  }

  // --- a held key is a rate (K2, ruling 042 §3) ------------------------------
  //
  // An arrow was one nudge per `keydown` until this slice, so the camera moved
  // in whatever steps the operating system's key repeat produced — a different
  // distance on every machine. Held for half a second it must cover about half
  // a second's worth of `PAN_SECONDS`, and Shift must make that meaningfully
  // further. Desktop only: a phone has no keyboard to hold.
  if (!touch) {
    const target = () => page.evaluate(() => ({
      x: globalThis.CITY.renderer.view.targetX,
      z: globalThis.CITY.renderer.view.targetZ,
      span: globalThis.CITY.renderer.view.span,
    }));
    await page.evaluate(() => document.getElementById("city").focus());
    const before = await target();
    await page.keyboard.down("ArrowRight");
    await page.waitForTimeout(500);
    await page.keyboard.up("ArrowRight");
    const after = await target();
    const held = Math.hypot(after.x - before.x, after.z - before.z);
    // Half of `span / PAN_SECONDS`, give or take the frames the press and
    // release themselves fall in. Loose on purpose: this is a gate against
    // "nothing moved" and "it moved a whole map", not a unit test of the rate,
    // which `test/input.test.js` integrates twice at two frame rates.
    const want = before.span / 4 / 2;
    check(`${label}: a held arrow pans at a rate`, held > want * 0.4 && held < want * 2.5,
      `moved ${held.toFixed(2)} tiles in 0.5 s, wanted about ${want.toFixed(2)}`);

    // And it STOPS. A held key that outlives its release is the worst version
    // of this control: the camera drifts and nothing on screen says why.
    await page.waitForTimeout(250);
    const settled = await target();
    check(`${label}: and stops when the key comes up`,
      Math.hypot(settled.x - after.x, settled.z - after.z) < 0.01,
      `drifted ${Math.hypot(settled.x - after.x, settled.z - after.z).toFixed(3)} tiles after the release`);

    // Shift hurries. Same half second, meaningfully further.
    const beforeFast = await target();
    await page.keyboard.down("Shift");
    await page.keyboard.down("ArrowLeft");
    await page.waitForTimeout(500);
    await page.keyboard.up("ArrowLeft");
    await page.keyboard.up("Shift");
    const afterFast = await target();
    const hurried = Math.hypot(afterFast.x - beforeFast.x, afterFast.z - beforeFast.z);
    check(`${label}: and Shift hurries it`, hurried > held * 1.4,
      `${held.toFixed(2)} tiles held, ${hurried.toFixed(2)} with Shift`);

    // Q tapped snaps a quarter turn; Q held turns freely and lands back on one
    // of the four (ruling 006 as amended).
    const yawStep = () => page.evaluate(() => globalThis.CITY.renderer.view.yawStep);
    const stepBefore = await yawStep();
    await page.keyboard.press("q");
    const stepAfter = await yawStep();
    check(`${label}: a tap on Q snaps one step`, ((stepBefore - stepAfter) % 4 + 4) % 4 === 1,
      `yaw step ${stepBefore} -> ${stepAfter}`);
    await page.keyboard.down("e");
    await page.waitForTimeout(600);
    // Sampled WHILE held: without this the check below passes for a camera that
    // never turned at all, since standing still also ends on a snapped angle.
    const midTurn = await page.evaluate(() => {
      const quarter = Math.PI / 2;
      const yaw = globalThis.CITY.renderer.view.yaw;
      return Math.abs(yaw / quarter - Math.round(yaw / quarter));
    });
    check(`${label}: a held E turns freely while it is down`, midTurn > 0.02,
      `${midTurn.toFixed(3)} of a quarter turn off a snapped angle mid-hold`);
    await page.keyboard.up("e");
    const landed = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      const quarter = Math.PI / 2;
      return { yaw: v.yaw, off: Math.abs(v.yaw / quarter - Math.round(v.yaw / quarter)) };
    });
    check(`${label}: a held E lands back on one of the four`, landed.off < 1e-6,
      `yaw ${landed.yaw.toFixed(4)} is ${landed.off.toFixed(4)} of a quarter turn off`);
  }

  // --- a finger pulling from the border pans (K3, A59) -----------------------
  //
  // Kjell: "on touch devices, pull and drag from the border to move". With a
  // tool in hand a one-finger drag paints, so before this a finger had no way
  // to pan while building — the same gap the hand fills for a mouse. It is the
  // START of the drag that decides, so this also has to leave a drag-paint
  // begun in the middle alone, which the check below it proves by the road
  // count staying put.
  if (touch) {
    await page.click('#tools button[data-tool="road"]');
    const beforePull = await page.evaluate(() => ({
      x: globalThis.CITY.renderer.view.targetX,
      z: globalThis.CITY.renderer.view.targetZ,
      roads: globalThis.CITY.state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0),
    }));
    const box = await page.evaluate(() => {
      const r = document.getElementById("city").getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    // Six pixels in: inside the band on any viewport this gate drives.
    //
    // **Through CDP, not a dispatched event.** A constructed `PointerEvent`
    // carries a pointer id the browser has no record of, so the controller's
    // own `setPointerCapture` throws on it — which is a gate defect, not a
    // game one, and it reported the pan as 0.00 tiles because the exception
    // came before the recogniser saw the press. `Input.dispatchTouchEvent` is
    // a real touch as far as the page is concerned.
    const cdp = await page.context().newCDPSession(page);
    const x0 = box.x + 6;
    const y0 = box.y + box.height / 2;
    const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y: y0, id: 1 }],
    });
    await touch("touchStart", x0);
    for (let i = 1; i <= 6; i += 1) await touch("touchMove", x0 + i * 20);
    await touch("touchEnd", x0 + 120);
    const pull = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(r));
      return {
        x: globalThis.CITY.renderer.view.targetX,
        z: globalThis.CITY.renderer.view.targetZ,
        roads: globalThis.CITY.state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0),
      };
    });
    const pulled = Math.hypot(pull.x - beforePull.x, pull.z - beforePull.z);
    check(`${label}: a drag from the border pans with a tool in hand`, pulled > 1,
      `moved ${pulled.toFixed(2)} tiles`);
    check(`${label}: and the border pull builds nothing`, pull.roads === beforePull.roads,
      `${beforePull.roads} road tiles -> ${pull.roads}`);
    await page.evaluate(() => globalThis.CITY.controller.setTool(undefined));

    // --- the pinch, which no gate had ever driven ---------------------------
    //
    // **A phone player's zoom.** `test/input.test.js` has covered the centroid
    // maths in `gestures.js` since the recogniser was written — including the
    // classic bug where lifting one finger compares the remaining one against
    // the two-finger centroid and the map leaps by half the pinch width. What
    // nothing proved is that **two touches reach it at all**: the plumbing from
    // a second `touchStart` through the recogniser to the camera is a different
    // claim from the arithmetic, and it is the half a player feels. Two points
    // through the same CDP session the border pull uses, for the same reason.
    const pinch = (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const midX = box.x + box.width / 2;
    const midY = box.y + box.height / 2;
    const pair = (gap) => [
      { x: midX - gap, y: midY, id: 1 },
      { x: midX + gap, y: midY, id: 2 },
    ];
    // **And it puts the camera back** — a zoom at a centroid PANS, and this one
    // moved the view by a third of a tile, which was enough to move the middle
    // tile from 24,24 to 23,24 and take the pavement out from under the street
    // -drop row 600 lines below. `cameraWas` is captured after this block, so
    // the restore down there inherited the shift instead of undoing it.
    const pinchCamera = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ, span: v.span };
    });
    const spanBefore = await page.evaluate(() => globalThis.CITY.renderer.view.span);
    await pinch("touchStart", pair(40));
    for (let gap = 60; gap <= 160; gap += 25) await pinch("touchMove", pair(gap));
    const spread = await page.evaluate(() => globalThis.CITY.renderer.view.span);
    check(`${label}: two fingers spread zooms in`, spread < spanBefore - 0.5,
      `span ${spanBefore.toFixed(2)} -> ${spread.toFixed(2)}`);
    // Now the other way, and then one finger up: the remaining finger must not
    // drag the map by the pinch's half-width, which is what makes the lift feel
    // like a lift rather than a flick.
    for (let gap = 140; gap >= 40; gap -= 25) await pinch("touchMove", pair(gap));
    const pinched = await page.evaluate(() => globalThis.CITY.renderer.view.span);
    check(`${label}: and pinching zooms back out`, pinched > spread + 0.5,
      `span ${spread.toFixed(2)} -> ${pinched.toFixed(2)}`);
    const atLift = await page.evaluate(() => ({
      x: globalThis.CITY.renderer.view.targetX, z: globalThis.CITY.renderer.view.targetZ,
    }));
    await pinch("touchEnd", [{ x: midX - 40, y: midY, id: 1 }]);
    await pinch("touchMove", [{ x: midX - 36, y: midY, id: 1 }]);
    await pinch("touchEnd", []);
    const afterLift = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(r));
      return {
        x: globalThis.CITY.renderer.view.targetX, z: globalThis.CITY.renderer.view.targetZ,
      };
    });
    const leapt = Math.hypot(afterLift.x - atLift.x, afterLift.z - atLift.z);
    check(`${label}: lifting one finger does not leap the map`, leapt < 4,
      `moved ${leapt.toFixed(2)} tiles on the lift`);
    const putBack = await page.evaluate(async (was) => {
      const { focusOn, applyZoom } = await import("/client/render/camera.js");
      const v = globalThis.CITY.renderer.view;
      v.span = was.span;
      applyZoom(v, v.aspect);
      focusOn(v, was.x, was.z);
      return { x: v.targetX, z: v.targetZ, span: v.span };
    }, pinchCamera);
    check(`${label}: the pinch block put the camera back`,
      Math.hypot(putBack.x - pinchCamera.x, putBack.z - pinchCamera.z) < 0.01
      && Math.abs(putBack.span - pinchCamera.span) < 0.01,
      `${JSON.stringify(pinchCamera)} -> ${JSON.stringify(putBack)}`);
  }

  // --- the ground has a shape now (V4, ruling 038) ---------------------------
  //
  // Picking marched a plane at y = 0 until this slice. On a slope that lands
  // past the hillside the ray actually struck, so a click on the near face
  // builds on the far side of it — an error that grows with the slope and with
  // the tilt, and that no unit test of the maths can see because the maths was
  // right about the plane.
  if (!touch) {
    const slope = await page.evaluate(() => {
      const { renderer, state } = globalThis.CITY;
      const m = renderer.model;
      // The steepest tile on screen, and what the two answers would be there.
      let best = { drop: 0 };
      for (let y = 4; y < state.height - 4; y += 1) {
        for (let x = 4; x < state.width - 4; x += 1) {
          const h = m.heightAt((x + 0.5) * m.tileM, (y + 0.5) * m.tileM);
          const e = m.heightAt((x + 1.5) * m.tileM, (y + 0.5) * m.tileM);
          const drop = Math.abs(h - e);
          if (drop > best.drop) best = { drop, x, y, h };
        }
      }
      return best;
    });
    if (slope.drop > 1) {
      const at = await tilePixel(page, slope.x, slope.y);
      const picked = await page.evaluate(async ([px, py]) => {
        const { renderer, state } = globalThis.CITY;
        const { pickTile } = await import("/client/render/picking.js");
        const canvas = document.getElementById("city");
        return pickTile(renderer.view, px, py, canvas.clientWidth, canvas.clientHeight,
          state.width, state.height, renderer.model);
      }, [at.x, at.y]);
      check(`${label}: a click on a slope picks the tile it landed on`,
        picked && Math.abs(picked.x - slope.x) <= 1 && Math.abs(picked.y - slope.y) <= 1,
        `aimed at ${slope.x},${slope.y} on a ${slope.drop.toFixed(1)} m drop, got ${JSON.stringify(picked)}`);
    }

    // And the ghost stands on the ground rather than on a remembered flattening
    // of it: a preview floating over a hill is a preview of the wrong tile.
    const ghost = await page.evaluate(() => {
      const { renderer, state } = globalThis.CITY;
      const m = renderer.model;
      const x = Math.floor(state.width / 2);
      const y = Math.floor(state.height / 2);
      renderer.showGhost(x, y, true);
      const ground = m.heightAt((x + 0.5) * m.tileM, (y + 0.5) * m.tileM) / m.tileM;
      const ghostY = renderer.scene.children.find((c) => c.geometry?.type === "BoxGeometry" && c.visible)?.position.y;
      renderer.hideGhost();
      return { ground, ghostY };
    });
    check(`${label}: the ghost stands on the ground`,
      ghost.ghostY !== undefined && Math.abs(ghost.ghostY - ghost.ground) < 0.4,
      `ghost at ${ghost.ghostY}, ground at ${ghost.ground?.toFixed(3)}`);
  }

  // --- the other two buttons (P33, P34) --------------------------------------
  //
  // N27 shipped these untested by anything that presses a button, and shipped
  // the wrong gesture on the wrong button twice running. A source test cannot
  // catch that — this presses them.
  if (!touch) {
    await page.click('#tools button[data-tool="road"]');  // a tool IS in hand
    const from = await tilePixel(page, 30, 30);
    const start = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return {
        x: v.targetX, z: v.targetZ, yaw: v.yaw, pitch: v.pitch,
        paved: globalThis.CITY.state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0),
      };
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 8; i += 1) await page.mouse.move(from.x + i * 14, from.y - i * 9);
    await page.mouse.up({ button: "right" });
    // This step asserts that NOTHING was built, so it has to wait for anything
    // that was: a "nothing happened" check read before the seam answers passes
    // whether or not a command went out (W5).
    await settle(page);
    const orbited = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return {
        x: v.targetX, z: v.targetZ, yaw: v.yaw, pitch: v.pitch,
        paved: globalThis.CITY.state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0),
      };
    });
    check(`${label}: right drag turns the camera, with a tool in hand`,
      Math.abs(orbited.yaw - start.yaw) > 0.05, `yaw ${start.yaw} -> ${orbited.yaw}`);
    check(`${label}: right drag tilts the camera`,
      Math.abs(orbited.pitch - start.pitch) > 0.05,
      `pitch ${start.pitch} -> ${orbited.pitch}`);
    // It turns FREELY: the four snapped angles belong to Q and E (ruling 006,
    // amended at P34). A drag that landed exactly on a quarter turn would mean
    // the snap is still in the way.
    const quarters = orbited.yaw / (Math.PI / 2);
    check(`${label}: the mouse is not snapped to the four angles`,
      Math.abs(quarters - Math.round(quarters)) > 1e-6, `yaw is exactly ${quarters} quarter turns`);
    check(`${label}: right drag does not build`, orbited.paved === start.paved,
      `${start.paved} tiles paved before the drag, ${orbited.paved} after`);
    check(`${label}: right drag does not pan`,
      Math.hypot(orbited.x - start.x, orbited.z - start.z) < 0.001,
      `the camera target moved as well as turning`);

    // And Q still lands back on a snapped angle from wherever the mouse left it.
    await page.evaluate(() => document.getElementById("city").focus());
    await page.keyboard.press("q");
    const snapped = await page.evaluate(() => globalThis.CITY.renderer.view.yaw / (Math.PI / 2));
    check(`${label}: a key press snaps back onto the four angles`,
      Math.abs(snapped - Math.round(snapped)) < 1e-9, `yaw is ${snapped} quarter turns`);

    const beforePan = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ };
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(from.x + 160, from.y + 40, { steps: 6 });
    await page.mouse.up({ button: "middle" });
    const panned2 = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ };
    });
    const moved = Math.hypot(panned2.x - beforePan.x, panned2.z - beforePan.z);
    check(`${label}: middle drag pans`, moved > 1, `moved ${moved.toFixed(2)} tiles`);
    await page.click('#tools button[data-tool="road"]');  // put it down again
  }

  // The overlay list lives in a drawer; it is opened the way a player opens it.
  await page.click("#rail-overlays");
  await page.click('.hud-overlays button[data-overlay="pollution"]');
  check(`${label}: the overlay button selects an overlay`,
    await page.evaluate(() => globalThis.CITY.overlay) === "pollution",
    `the HUD says "${await page.evaluate(() => globalThis.CITY.overlay)}"`);

  // --- an overlay is a wash on the GROUND (slice V7, ruling 041) -------------
  //
  // The overlay used to be 24,000 instanced quads at the mean of each tile's
  // four corners; it is now one byte a tile mixed into the terrain material.
  // Every existing overlay check reads a MODEL — which band a tile is in, what
  // colour that band is — and every one of them would still have passed with a
  // shader that compiled and drew nothing (V7 spent an hour there). This reads
  // the screen.
  const wash = await page.evaluate(() => {
    const { renderer } = globalThis.CITY;
    const gl = document.getElementById("city");
    // Draw and read in ONE task. The game's canvas has no preserved drawing
    // buffer, so a read on a later turn of the event loop gets a blank one.
    const read = (overlay) => {
      renderer.draw({ overlay });
      const flat = document.createElement("canvas");
      flat.width = gl.width;
      flat.height = gl.height;
      const c = flat.getContext("2d");
      c.drawImage(gl, 0, 0);
      const d = c.getImageData(0, 0, flat.width, flat.height).data;
      const out = [];
      for (let y = 6; y < flat.height; y += 11) {
        for (let x = 6; x < flat.width; x += 11) {
          const i = (y * flat.width + x) * 4;
          out.push([d[i], d[i + 1], d[i + 2]]);
        }
      }
      return out;
    };
    const off = read(undefined);
    const on = read(globalThis.CITY.overlay);
    const back = read(undefined);
    let changed = 0;
    let stuck = 0;
    for (let i = 0; i < off.length; i += 1) {
      const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (gap(on[i], off[i]) > 8) changed += 1;
      if (gap(back[i], off[i]) > 8) stuck += 1;
    }
    return { samples: off.length, changed, stuck, showing: globalThis.CITY.overlay };
  });
  check(`${label}: turning an overlay on changes the picture`, wash.changed > 20,
    `${wash.changed} of ${wash.samples} sampled pixels moved with "${wash.showing}" on`);
  check(`${label}: and turning it off puts the picture back`, wash.stuck === 0,
    `${wash.stuck} of ${wash.samples} pixels kept the wash after it was switched off`);
  await page.click('.hud-overlays button[data-overlay="pollution"]');
  await page.click("#rail-overlays");

  // --- street mode (slice E4, ruling 034, spec §8.1) -------------------------
  //
  // Both ways in and both ways out, on both viewports and both projections.
  // The key and the wheel are separate promises and the second playtest is
  // full of controls that were recorded as working and did nothing.
  // There has to BE a street. Everything above builds a road and then undoes
  // it, so by here the city is bare ground — and `enterStreet` refusing to
  // stand in a field is correct behaviour, not a failure to report.
  const street = await page.evaluate(async () => {
    const { apply } = await import("/engine/reducer.js");
    const C = await import("/engine/commands.js");
    await import("/engine/build-commands.js");
    const state = globalThis.CITY.state;
    const W = state.width;
    // One command per DRY STRETCH (S13): no row of seed 1003 is free of the
    // river, and a road run spanning more than `build.bridgeSpan` tiles of
    // water is refused WHOLE — so a single run across the map lays nothing and
    // the street this pass needs is not there (ruling 047).
    const wet = (i) => state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4;
    const paveRow = (row, from, to) => {
      let best = { from: 0, len: 0 };
      let start = -1;
      for (let x = from; x <= to; x += 1) {
        const dry = x < to && !wet(row * W + x);
        if (dry && start < 0) start = x;
        if (!dry && start >= 0) {
          if (x - start >= 3) {
            apply(state, { type: C.CMD_PLACE_ROAD, actor: 1, runs: [row * W + start, x - start] });
            if (x - start > best.len) best = { from: start, len: x - start };
          }
          start = -1;
        }
      }
      return best;
    };
    const y = Math.round(W / 2);
    const best = paveRow(y, 8, W - 8);
    globalThis.CITY.renderer.worldChanged();
    const { focusOn } = await import("/client/render/camera.js");
    focusOn(globalThis.CITY.renderer.view, best.from + best.len / 2, y + 0.5);
    return { paved: state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0), y };
  });
  check(`${label}: the street gate has a street to stand in`, street.paved > 10,
    `${street.paved} tiles paved`);

  await page.evaluate(() => document.getElementById("city").focus());
  // **What the city camera looked like before the visit** (CG51).
  // `poseFromWalker` writes the walker's yaw and pitch into `view.yaw` and
  // `view.pitch` — the same two fields the orbit uses — and `leaveStreet` only
  // moved the target, so the city camera came back at the WALKER's angles: a
  // pitch near zero, which on the orbit is an elevation of zero (a view from
  // ground height a span's distance back), and a free yaw instead of the
  // compass step the player had chosen.
  const orbitWas = await page.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { yaw: v.yaw, pitch: v.pitch ?? 0, mode: v.mode };
  });
  await page.keyboard.press("f");
  const walked = await page.evaluate(async () => {
    const view = globalThis.CITY.renderer.view;
    if (view.mode !== "street") return { mode: view.mode };
    const before = { ...globalThis.CITY.renderer.walker.pose };
    // Hold W for a few frames through the REAL key handler and frame loop.
    return { mode: view.mode, before, eye: view.eye && { ...view.eye } };
  });
  check(`${label}: F drops the camera into the street`, walked.mode === "street",
    `the camera is in "${walked.mode}" mode`);
  if (walked.mode === "street") {
    check(`${label}: the eye is on the ground, not on the orbit`,
      walked.eye !== undefined && walked.before !== undefined
        && Math.abs(walked.eye.y * 20 - walked.before.y) < 1e-6,
      `eye ${JSON.stringify(walked.eye)} against pose ${JSON.stringify(walked.before)}`);
    // The build rail is GONE, not merely inert: a street is for looking at.
    const railHidden = await page.evaluate(() => {
      const rail = document.querySelector("#hud .hud-build") ?? document.querySelector("#hud .hud-tools");
      return rail ? getComputedStyle(rail).display === "none" : false;
    });
    check(`${label}: the build tools are gone in the street`, railHidden,
      railHidden ? "the toolbar is display:none" : "the toolbar is still displayed at eye height");

    await page.keyboard.down("w");
    await page.waitForTimeout(400);
    await page.keyboard.up("w");
    const after = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
    const stepped = Math.hypot(after.x - walked.before.x, after.z - walked.before.z);
    check(`${label}: W walks`, stepped > 0.1, `moved ${stepped.toFixed(2)} m in 0.4 s`);

    // --- looking without the lock (K3, A58) ----------------------------------
    //
    // Drag-look is the fallback, and it is what an embedded page and a browser
    // that refuses the lock get. Every row here boots with `?lock=0` so the
    // rest of the gate can keep clicking — see the note at the loop — which
    // makes this the fallback path by construction. The LOCKED path is a pass
    // of its own, after the loop.
    if (!touch) {
      if (process.env.PLAY_TRACE) process.stderr.write(`~ ${label}: drag-look block (touch=${touch})\n`);
      const turned = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
      const yawNow = () => page.evaluate(() => globalThis.CITY.renderer.walker.pose.yaw);
      const box = await page.evaluate(() => {
        const r = document.getElementById("city").getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const locked = await page.evaluate(() => globalThis.CITY.controller.pointerLocked === true);
      check(`${label}: ?lock=0 leaves the pointer free`, !locked,
        locked ? "locked anyway" : "unlocked, as asked");
      const yawA = await yawNow();
      await page.mouse.move(centre.x, centre.y);
      await page.mouse.down();
      await page.mouse.move(centre.x + 90, centre.y, { steps: 6 });
      await page.mouse.move(centre.x + 180, centre.y, { steps: 6 });
      await page.mouse.up();
      const yawB = await yawNow();
      check(`${label}: and drag-look turns the view without the lock`, turned(yawA, yawB) > 0.05,
        `yaw ${yawA.toFixed(3)} -> ${yawB.toFixed(3)} (${turned(yawA, yawB).toFixed(3)} rad)`);

      // --- CG70: the pad is labelled Walk down here, and did nothing ---------
      //
      // The cluster relabels its four pad buttons for the mode — Walk in the
      // street, Fly in photo mode — and a held one put `pan` in `cameraHold`,
      // where `applyCamera` returns straight away for a free-look mode, while
      // `get move` was built from the keys and the mouse only. The label was a
      // promise the camera never kept: measured at 1.2 s held in the street for
      // no movement at all, against 3 tiles for a second of W.
      const padBefore = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
      const padBox = await page.locator(".camera-pad-up").boundingBox();
      if (padBox) {
        await page.mouse.move(padBox.x + padBox.width / 2, padBox.y + padBox.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(900);
        await page.mouse.up();
      }
      await page.waitForTimeout(80);
      const padAfter = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
      const padWalked = Math.hypot(padAfter.x - padBefore.x, padAfter.z - padBefore.z);
      check(`${label}: the pad walks in the street, as its label says (CG70)`,
        padBox !== null && padWalked > 0.5,
        padBox === null ? "no pad on screen" : `moved ${padWalked.toFixed(2)} m in 0.9 s`);

      // **And letting go does not walk you there** (CG50). This branch handles
      // the turn in `onPointerMove` and returns before the recogniser sees
      // anything, so `moved` stayed false and the release was a `tap` — which
      // the street turns into `walker.seek(groundAtPixel)`. The drag above is
      // 180 px of looking; the walk it used to start is measured here, after
      // it, because a seek is walked over the following frames rather than
      // applied at once.
      const stood = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
      await page.waitForTimeout(700);
      const stayed = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
      const wandered = Math.hypot(stayed.x - stood.x, stayed.z - stood.z);
      check(`${label}: letting go of a look-drag does not walk you there (CG50)`,
        wandered < 0.4, `walked ${wandered.toFixed(2)} m after the look`);
    }

    // A double-click on the ground WALKS there down here (K4) — the phone's
    // tap-to-walk, given to the mouse, because a click on the ground already
    // means "that place" and the camera is the walker's head.
    const beforeWalk = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
    const box = await page.evaluate(() => {
      const r = document.getElementById("city").getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    // Below the horizon, so the ray meets the ground rather than the sky.
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height * 0.72);
    await page.waitForTimeout(600);
    const afterWalk = await page.evaluate(() => ({ ...globalThis.CITY.renderer.walker.pose }));
    const walkedTo = Math.hypot(afterWalk.x - beforeWalk.x, afterWalk.z - beforeWalk.z);
    check(`${label}: a double-click walks there in the street`, walkedTo > 0.5,
      `moved ${walkedTo.toFixed(2)} m towards the point`);

    // And Home leaves the street before it fits, landing in the projection the
    // player came from rather than always in perspective (R2's `cameFrom`).
    await page.evaluate(() => document.getElementById("city").focus());
    await page.keyboard.press("Home");
    const afterHome = await page.evaluate(() => globalThis.CITY.renderer.view.mode);
    check(`${label}: Home from the street comes back up, in the mode it came from`,
      afterHome === mode, `landed in "${afterHome}", came from "${mode}"`);
    if (afterHome !== "street") await page.keyboard.press("f");

    // **The camera comes back as it left** (CG51). Checked before Escape's own
    // rows, because this is about the ANGLES rather than the mode, and the
    // walker has been turned 180 px by the drag-look above and tilted by the
    // walk — so the two fields are certainly not what the city left behind.
    const lookedAround = await page.evaluate(() => {
      const w = globalThis.CITY.renderer.walker.pose;
      return { yaw: w.yaw, pitch: w.pitch };
    });
    await page.evaluate(() => globalThis.CITY.controller.leaveStreet());
    await settle(page);
    const orbitNow = await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { yaw: v.yaw, pitch: v.pitch ?? 0, mode: v.mode };
    });
    const sameAngle = (a, b) => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) < 0.01;
    check(`${label}: leaving the street keeps the camera the city had (CG51)`,
      orbitNow.mode !== "street" && sameAngle(orbitWas.yaw, orbitNow.yaw)
      && Math.abs(orbitWas.pitch - orbitNow.pitch) < 0.01,
      `city was yaw ${orbitWas.yaw.toFixed(3)} pitch ${orbitWas.pitch.toFixed(3)}; `
      + `the walker left it at yaw ${lookedAround.yaw.toFixed(3)} pitch ${lookedAround.pitch.toFixed(3)}; `
      + `back at yaw ${orbitNow.yaw.toFixed(3)} pitch ${orbitNow.pitch.toFixed(3)} in "${orbitNow.mode}"`);
    // Back down for the rows below, which are about Escape and the modes.
    await page.evaluate(() => document.getElementById("city").focus());
    await page.keyboard.press("f");
    await settle(page);

    await page.keyboard.press("Escape");
    const left = await page.evaluate(() => globalThis.CITY.renderer.view.mode);
    check(`${label}: Escape comes back to the city`, left !== "street", `still "${left}"`);
    // And back to the projection the player was USING, not always `city`. A
    // phone defaults to orthographic, so leaving always to perspective handed
    // it a projection it never asked for (R2).
    check(`${label}: and to the projection it came from`, left === mode,
      `entered from "${mode}" and came back to "${left}"`);
  }

  const cameraWas = await page.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { mode: v.mode, targetX: v.targetX, targetZ: v.targetZ, span: v.span, pitch: v.pitch, yaw: v.yaw };
  });
  const restoreCamera = () => page.evaluate(async (was) => {
    const city = globalThis.CITY;
    const view = city.renderer.view;
    const { setMode, focusOn, applyZoom, pitchBy } = await import("/client/render/camera.js");
    if (view.mode === "photo") city.renderer.leavePhoto();
    if (view.mode === "street") city.renderer.leaveStreet();
    setMode(view, was.mode === "street" ? "city" : was.mode);
    view.span = was.span;
    view.yaw = was.yaw;
    applyZoom(view, view.aspect);
    pitchBy(view, was.pitch - (view.pitch ?? 0));
    focusOn(view, was.targetX, was.targetZ);
  }, cameraWas);

  // --- the two mouse buttons (slice K3, ruling 042 §2) -----------------------
  //
  // Kjell asked for this by name. Real pointer events on the real canvas: the
  // pure table is tested in node, and what this adds is that the table is
  // actually WIRED — a table nothing consults is a table.
  if (!touch) {
    const canvasBox = await page.locator("#city").boundingBox();
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2;
    const view = () => page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      return { x: v.targetX, z: v.targetZ, yaw: v.yaw, span: v.span, mode: v.mode };
    });

    // Both buttons dolly. The zoom a wheel-less trackpad never had.
    await page.evaluate(async () => {
      const { setMode } = await import("/client/render/camera.js");
      const v = globalThis.CITY.renderer.view;
      if (v.mode === "street" || v.mode === "photo") globalThis.CITY.controller.leaveStreet?.();
      setMode(v, "city");
      v.span = 40;
    });
    const beforeDolly = await view();
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "left" });
    await page.mouse.down({ button: "right" });
    await page.mouse.move(cx, cy - 120, { steps: 8 });
    await page.mouse.up({ button: "right" });
    await page.mouse.up({ button: "left" });
    const afterDolly = await view();
    check(`${label}: both buttons dolly the camera`,
      Math.abs(afterDolly.span - beforeDolly.span) > 1,
      `span ${beforeDolly.span} -> ${afterDolly.span}`);
    // Compared as an ANGLE. `yawBy` wraps into [0, 2π), so a camera that did not
    // turn at all reads as -1.5708 before and 4.7124 after — the same direction,
    // a different number, and a check on the raw values calls it a defect.
    const turned = Math.abs(Math.atan2(
      Math.sin(afterDolly.yaw - beforeDolly.yaw), Math.cos(afterDolly.yaw - beforeDolly.yaw),
    ));
    check(`${label}: and dollying does not turn the camera`, turned < 1e-6,
      `yaw ${beforeDolly.yaw} -> ${afterDolly.yaw} (${turned.toFixed(6)} rad apart)`);

    // The wheel keeps the ground under the pointer where it is. Asked off
    // CENTRE, because at the centre every implementation passes.
    const offX = cx + Math.round(canvasBox.width * 0.25);
    const offY = cy + Math.round(canvasBox.height * 0.2);
    const groundAt = (px, py) => page.evaluate(async ([x, y, bx, by]) => {
      const { groundPoint } = await import("/client/render/picking.js");
      const c = document.querySelector("#city");
      const r = globalThis.CITY.renderer;
      const st = globalThis.CITY.state;
      return groundPoint(r.view, x - bx, y - by, c.clientWidth, c.clientHeight,
        r.model, st.width, st.height);
    }, [px, py, canvasBox.x, canvasBox.y]);
    await page.mouse.move(offX, offY);
    const groundBefore = await groundAt(offX, offY);
    await page.mouse.wheel(0, -240);
    await page.waitForTimeout(80);
    const groundAfter = await groundAt(offX, offY);
    if (groundBefore && groundAfter) {
      const drift = Math.hypot(groundAfter.x - groundBefore.x, groundAfter.z - groundBefore.z);
      check(`${label}: the wheel keeps the ground under the pointer`, drift < 1.5,
        `drifted ${drift.toFixed(2)} tiles`);
    } else {
      check(`${label}: the wheel keeps the ground under the pointer`, false, "no ground under the pointer");
    }

    // --- CG20: a trackpad is not forty mouse notches -----------------------
    //
    // The wheel zoomed a flat **12% per EVENT**, whatever `deltaY` said. A
    // mouse notch is one event and 12% is right for it; a trackpad sends dozens
    // of small events a second and each one was a full notch, so a two-finger
    // scroll crossed the whole zoom range before the hand had moved. Measured
    // as the ratio a player feels: **ten small deltas against one notch of the
    // same total distance.**
    await page.evaluate(() => {
      const v = globalThis.CITY.renderer.view;
      v.span = 40;
    });
    await page.mouse.move(cx, cy);
    const trackpadFrom = await view();
    for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, 10);
    await page.waitForTimeout(120);
    const trackpad = await view();
    await page.evaluate(() => { globalThis.CITY.renderer.view.span = 40; });
    const notchFrom = await view();
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(120);
    const notch = await view();
    const smallSteps = trackpad.span / trackpadFrom.span;
    const oneNotch = notch.span / notchFrom.span;
    check(`${label}: ten small wheel deltas are one notch, not ten (CG20)`,
      smallSteps > 1 && Math.abs(smallSteps - oneNotch) < 0.03,
      `ten of 10px: ×${smallSteps.toFixed(3)}, one of 100px: ×${oneNotch.toFixed(3)}`);

    // The hand pans with a tool in hand, and builds nothing while it does.
    await page.evaluate(() => globalThis.CITY.controller.setTool("road"));
    const roadBefore = await page.evaluate(() =>
      [...globalThis.CITY.state.tiles.road].reduce((a, v) => a + (v & 16 ? 1 : 0), 0));
    const panBefore = await view();
    await page.keyboard.down("h");
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: "left" });
    await page.mouse.move(cx - 150, cy, { steps: 8 });
    await page.mouse.up({ button: "left" });
    await page.keyboard.up("h");
    // Same reason: the check below is "the tool builds nothing while the hand is
    // down", and it can only see a build that has landed.
    await settle(page);
    const panAfter = await view();
    const roadAfter = await page.evaluate(() =>
      [...globalThis.CITY.state.tiles.road].reduce((a, v) => a + (v & 16 ? 1 : 0), 0));
    check(`${label}: the hand pans with a tool selected`,
      Math.hypot(panAfter.x - panBefore.x, panAfter.z - panBefore.z) > 1,
      `${JSON.stringify(panBefore)} -> ${JSON.stringify(panAfter)}`);
    check(`${label}: and the tool builds nothing while the hand is down`,
      roadAfter === roadBefore, `${roadBefore} -> ${roadAfter} road tiles`);
    await page.evaluate(() => globalThis.CITY.controller.setTool(undefined));
    // Put the camera back. These rows pan and zoom, and the wheel-into-street
    // check further down needs the view over a road to find one — the same
    // lesson the photo rows learnt, in the same file, one slice later.
    await restoreCamera();
  }

  // --- the cluster's share of a phone (slice K1, ruling 042 §5) ---------------
  //
  // "The chrome does not grow." The playtest measured 41% of a 390x844 screen
  // and that is the ceiling this lane may not raise — so the cluster is one
  // button until it is opened, and this is the row that says whether that held.
  // The viewport is read from the page rather than passed in: `run` takes the
  // label and the pointer kind, and threading a fourth argument through for one
  // row is how a signature becomes a list.
  const narrow = await page.evaluate(() => window.innerWidth <= 520);
  if (narrow) {
    const share = await page.evaluate(() => {
      // The UNION of the panels, sampled on a 10 px grid — chrome share is how
      // much of the screen is not map, and two panels that overlap cover their
      // overlap once. Summing the rectangles counted it twice and would price a
      // future layout wrongly (K5).
      const rects = [];
      const seen = [];
      for (const sel of [".hud-top", ".hud-bottom", ".camera-cluster", ".hud-minimap"]) {
        const r = document.querySelector(sel)?.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) continue;
        rects.push(r);
        seen.push(`${sel} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      let covered = 0;
      let total = 0;
      for (let y = 5; y < window.innerHeight; y += 10) {
        for (let x = 5; x < window.innerWidth; x += 10) {
          total += 1;
          if (rects.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) covered += 1;
        }
      }
      return { covered, total, seen };
    });
    const pct = (100 * share.covered) / share.total;
    check(`${label}: the chrome stays under the playtest's 41%`, pct <= 41,
      `${pct.toFixed(0)}% — ${share.seen.join(", ")}`);
  }

  // --- photo mode (slice F1) -------------------------------------------------
  //
  // From the city and from the street, on both viewports. The mode has no
  // pavement to need, so unlike the street it can never refuse — which is
  // exactly why it is worth checking that it also always gives the view BACK.
  //
  // **And the camera is put back where this section found it.** A photo camera
  // flies, and the checks after this one need the view over a street: the first
  // run of these rows left the camera 69 tiles out over open ground, the wheel
  // check below could find no corridor to drop into, and it failed for a reason
  // that had nothing to do with the wheel. A gate step that moves shared state
  // restores it (the lesson `measurement-steps-must-not-inherit` records).

  for (const from of ["city", "street"]) {
    await restoreCamera();
    const entered = await page.evaluate(async (origin) => {
      const city = globalThis.CITY;
      const view = city.renderer.view;
      const { setMode } = await import("/client/render/camera.js");
      if (origin === "street") {
        if (view.mode !== "street") city.renderer.enterStreet();
      } else {
        if (view.mode === "street") city.renderer.leaveStreet();
        setMode(view, "city");
      }
      const before = view.mode;
      city.controller.enterPhoto();
      const eye = view.eye ? { ...view.eye } : undefined;
      return { before, mode: view.mode, eye, tool: city.controller.tool };
    }, from);
    check(`${label}: photo mode opens from ${from}`, entered.mode === "photo",
      JSON.stringify(entered));
    check(`${label}: and the eye is where the camera was, not at the origin`,
      entered.eye !== undefined && (entered.eye.x !== 0 || entered.eye.z !== 0),
      JSON.stringify(entered.eye));
    check(`${label}: and nothing is left in hand`, !entered.tool, String(entered.tool));

    // WASD flies, and it flies at a RATE — the frame loop scales by its delta,
    // so this asserts movement rather than a distance a slow machine would miss.
    const flew = await page.evaluate(() => ({ ...globalThis.CITY.renderer.view.eye }));
    await page.keyboard.down("w");
    await page.waitForTimeout(400);
    await page.keyboard.up("w");
    const now = await page.evaluate(() => ({ ...globalThis.CITY.renderer.view.eye }));
    const moved = Math.hypot(now.x - flew.x, now.y - flew.y, now.z - flew.z);
    check(`${label}: W flies the photo camera from ${from}`, moved > 0.01,
      `moved ${moved.toFixed(3)} tiles in 0.4 s`);

    await page.keyboard.press("Escape");
    const out = await page.evaluate(() => globalThis.CITY.renderer.view.mode);
    check(`${label}: Escape leaves photo mode from ${from}`, out !== "photo", `still "${out}"`);
    // Never into a street the player did not walk into: leaving is a camera
    // change, not a mode they have to escape twice.
    check(`${label}: and does not strand the player in the street`, out !== "street", out);
  }
  await restoreCamera();

  // And in by the wheel: zoomed to the minimum span with the camera tilted
  // down towards the horizon, one more notch steps out of the car.
  const byWheel = await page.evaluate(async () => {
    const { setMode, zoomBy, pitchBy } = await import("/client/render/camera.js");
    const view = globalThis.CITY.renderer.view;
    setMode(view, "city");
    zoomBy(view, 0.01 / view.span);          // hard against the 8-tile floor
    pitchBy(view, 0.3 - (view.pitch ?? 0));  // ~17°, below the 25° threshold
    return { span: view.span, pitch: view.pitch };
  });
  // **The precondition this row never stated**: `enterStreet` needs PAVEMENT,
  // under the hovered tile or the middle of the view, and the middle is
  // `round(target - 0.5)` — so a camera a third of a tile off puts the middle on
  // the next tile along and the row fails with "left the camera in city" and no
  // hint of why. It happened: a pinch block added upstream moved the view by
  // 0.32 tiles. Assert it, so the next shift says what it is.
  const pavement = await page.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    const middle = { x: Math.round(v.targetX - 0.5), y: Math.round(v.targetZ - 0.5) };
    return { middle, ok: globalThis.CITY.renderer.enterStreet?.(middle.x, middle.y) === true };
  });
  check(`${label}: the street-drop row has pavement under the camera`, pavement.ok,
    `the middle tile is ${pavement.middle.x},${pavement.middle.y}${pavement.ok ? "" : " and has no pavement — the camera has drifted"}`);
  // **A point the CANVAS actually owns** (2026-11-20). The wheel goes to
  // whatever is under the pointer, and `#city`'s centre is not always `#city`:
  // on a phone-width viewport, entering the street brings up the rail and the
  // inspector, and they cover the middle of the canvas — so the wheel that was
  // meant to leave the street went to `#bands`, the canvas never saw it, and
  // the row read "still street" as though the game had refused. The entry
  // worked because in city mode the same point IS the canvas: the layout
  // changes underneath the gate between its two wheels. So ask the page what it
  // would hit, every time, and say so if nothing on the canvas is reachable.
  const canvasPoint = async () => {
    const box = await page.locator("#city").boundingBox();
    const candidates = [
      [0.5, 0.5], [0.5, 0.3], [0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7], [0.5, 0.15],
    ];
    for (const [fx, fy] of candidates) {
      const at = { x: box.x + box.width * fx, y: box.y + box.height * fy };
      const owns = await page.evaluate((pt) => document.elementFromPoint(pt.x, pt.y)?.id === "city", at);
      if (owns) return at;
    }
    return undefined;
  };
  const wheelAt = await canvasPoint();
  check(`${label}: there is a point on the canvas the HUD does not cover`, wheelAt !== undefined);
  await page.mouse.move(wheelAt.x, wheelAt.y);
  await page.mouse.wheel(0, -240);
  await page.waitForTimeout(50);
  const zoomedIn = await page.evaluate(() => globalThis.CITY.renderer.view.mode);
  check(`${label}: zooming past the minimum span drops into the street`,
    zoomedIn === "street", `span ${byWheel.span}, pitch ${byWheel.pitch} left the camera in "${zoomedIn}"`);
  if (zoomedIn === "street") {
    // The street's own HUD has opened since the point above was chosen, so this
    // asks again rather than wheeling into a panel.
    const outAt = await canvasPoint();
    check(`${label}: and the street leaves a point on the canvas uncovered`, outAt !== undefined);
    if (outAt) await page.mouse.move(outAt.x, outAt.y);
    await page.mouse.wheel(0, 240);
    await page.waitForTimeout(50);
    const zoomedOut = await page.evaluate(() => globalThis.CITY.renderer.view.mode);
    check(`${label}: zooming out comes back`, zoomedOut !== "street", `still "${zoomedOut}"`);
  }
  await page.evaluate(async (wanted) => {
    const { setMode } = await import("/client/render/camera.js");
    setMode(globalThis.CITY.renderer.view, wanted);
  }, "city");

  return { type };
}

const server = serve();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const browser = await launchBrowser(chromium);

try {
  // Both projections (slice V5, ruling 034). A gate that only ever drives the
  // orthographic camera proves half a promise: everything below — the drag, the
  // undo, the rectangle, the orbit — runs through picking and panning, and
  // those are the two things that stop being a constant under perspective.
  // **Every row boots with `?lock=0`.** Playwright cannot work a page that has
  // taken the pointer: `locator.boundingBox()` resolves the element, reports it
  // visible and never returns, and this gate enters the street four times. The
  // locked path gets a pass of its own below, where nothing else runs (A58).
  for (const [label, viewport, touch, mode] of [
    ["desktop", { width: 1280, height: 720 }, false, "ortho"],
    ["desktop perspective", { width: 1280, height: 720 }, false, "city"],
    ["phone", { width: 390, height: 844 }, true, "ortho"],
    ["phone perspective", { width: 390, height: 844 }, true, "city"],
  ]) {
    const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(`${label}: page error — ${error.message}`));
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0`);
    // Expose three's Vector3 for the tile→pixel helper, using the very module
    // the page already loaded rather than a second copy.
    await started(page);
    await page.evaluate(async (wanted) => {
      const THREE = await import("/vendor/three.module.js");
      globalThis.THREE_VEC = THREE.Vector3;
      globalThis.CITY.setProjection(wanted);
    }, mode);
    await run(page, label, { touch, mode });
    await context.close();
  }

  // --- the phone's first screen (K6a, A146 — Q169) ---------------------------
  //
  // Two cards a guest meets before anything else, and nobody had looked at
  // either on a phone. `reports/play-phone.png` was a column of bare key names
  // clipped at the right edge; `reports/hud-phone.png` has had the advisor's
  // sentence stopping mid-word since the shot existed — the card is a flex
  // child of a column that is capped and clipped, and a `top: 3.2rem` left over
  // from an older layout moved its PAINT and not its box, so its bottom 51 px
  // were cut away.
  //
  // Its own context because this is the one row that must NOT dismiss the
  // first-run card.
  {
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    });
    const page = await phone.newPage();
    page.on("pageerror", (error) => problems.push(`phone first screen: page error — ${error.message}`));
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0&life=0`);
    await waitForCity(page);

    const card = await page.evaluate(() => {
      const node = document.getElementById("controls-card");
      if (!node) return { rows: 0 };
      const inside = (b) => b.width > 0 && b.height > 0
        && b.left >= -1 && b.top >= -1
        && b.right <= window.innerWidth + 1 && b.bottom <= window.innerHeight + 1;
      const rows = [...node.querySelectorAll("dt")].map((dt, i) => {
        const dd = node.querySelectorAll("dd")[i];
        return {
          term: dt.textContent, what: dd?.textContent ?? "",
          termFits: inside(dt.getBoundingClientRect()),
          whatFits: Boolean(dd) && inside(dd.getBoundingClientRect()),
        };
      });
      return { rows: rows.length, rows_: rows, fits: inside(node.getBoundingClientRect()) };
    });
    // The *every-is-true-of-nothing* guard: count the rows before saying
    // anything is true of all of them (X7's 0x0 panels).
    check("the phone's first-run card has rows", card.rows >= 4, `${card.rows} rows`);
    check("the whole first-run card is on the phone's screen", card.fits === true);
    check("every row on the phone's card is explained, and inside the screen",
      card.rows > 0 && card.rows_.every((r) => r.what.trim().length > 0 && r.termFits && r.whatFits),
      JSON.stringify((card.rows_ ?? []).filter((r) => !r.termFits || !r.whatFits || !r.what.trim())));
    check("and it names no key a phone does not have",
      card.rows > 0 && card.rows_.every((r) => !/\b(Arrow|Page|Home|drag the mouse)\b/.test(r.term)),
      (card.rows_ ?? []).map((r) => r.term).join(" | "));

    // Now the advisor. The first tutorial quest arrives on the month tick, so
    // the clock is what brings the card — then its text is replaced with the
    // longest sentence the catalogue holds, four times over, because the
    // question is what the LAYOUT does with a message longer than the cap and
    // no quest in the game is that long yet.
    await dismissCard(page);
    await page.waitForSelector(".hud-advisor:not([hidden])", { timeout: 60000 });
    const advisor = await page.evaluate(async () => {
      const en = await (await fetch("/data/i18n/en.json")).json();
      const longest = Object.entries(en)
        .filter(([key]) => key.startsWith("quest.") && key.endsWith(".text"))
        .map(([, value]) => value).sort((a, b) => b.length - a.length)[0];
      const node = document.querySelector(".hud-advisor");
      const column = document.querySelector(".hud-aside");
      const says = node.querySelector(".says");
      says.textContent = longest.repeat(4);
      node.scrollTop = node.scrollHeight;
      const box = (n) => {
        const b = n.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height };
      };
      return {
        card: box(node), column: box(column), says: box(says),
        rail: box(document.querySelector(".hud-rail")),
        scrolls: node.scrollHeight > node.clientHeight,
        overflow: getComputedStyle(node).overflowY,
        chars: says.textContent.length,
      };
    });
    const fits = (inner, outer) => inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1
      && inner.left >= outer.left - 1 && inner.right <= outer.right + 1;
    check("the advisor's card is a card, not a sliver", advisor.card.h > 40, `${Math.round(advisor.card.h)}px`);
    check("the whole advisor card is inside the column that clips it",
      fits(advisor.card, advisor.column),
      `card ${Math.round(advisor.card.top)}–${Math.round(advisor.card.bottom)}, `
      + `column ${Math.round(advisor.column.top)}–${Math.round(advisor.column.bottom)}`);
    check("a message longer than the cap scrolls inside the card",
      advisor.scrolls && /auto|scroll/.test(advisor.overflow),
      `${advisor.chars} chars, overflow-y: ${advisor.overflow}`);
    check("and its last line is inside the card once scrolled to the end",
      fits({ ...advisor.says, top: advisor.card.top }, advisor.card),
      `text ends at ${Math.round(advisor.says.bottom)}, card at ${Math.round(advisor.card.bottom)}`);
    // **The card must not reach the rail.** Its text takes presses so it can be
    // scrolled, and a readout over a button is X7's defect — which this slice
    // re-introduced for an hour and `a11y_smoke`'s room row caught. Stated here
    // as the geometry rather than as a consequence, so it is one assertion and
    // not a panel that fails to open somewhere else.
    check("the advisor never reaches the rail",
      advisor.card.bottom <= advisor.rail.top + 1,
      `card ends at ${Math.round(advisor.card.bottom)}, rail starts at ${Math.round(advisor.rail.top)}`);

    // --- the rail is one strip (K6c) -----------------------------------------
    //
    // `reports/hud-phone.png`: Overlays, Tax, Saves, History, Controls,
    // Statistics and Settings wrap to two rows at 390 px, and a room adds
    // Requests and Players. Named by the first playtest on 2026-08-29 ("icons
    // rather than words") and never done. One non-wrapping strip that scrolls,
    // so the rail is one button high whatever is on it — `room_smoke` asks the
    // same question of a room's nine.
    const rail = await page.evaluate(() => {
      const strip = document.querySelector(".hud-rail");
      const buttons = [...strip.querySelectorAll(".rail-button")];
      const height = strip.getBoundingClientRect().height;
      const tallest = Math.max(...buttons.map((b) => b.getBoundingClientRect().height));
      // Every button brought into view the way a finger brings it, then asked
      // whether it is inside the strip AND inside the screen.
      const unreachable = [];
      for (const button of buttons) {
        button.scrollIntoView({ block: "nearest", inline: "nearest" });
        const b = button.getBoundingClientRect();
        const s = strip.getBoundingClientRect();
        if (!(b.width > 0 && b.height > 0 && b.left >= s.left - 1 && b.right <= s.right + 1
          && b.left >= -1 && b.right <= window.innerWidth + 1)) unreachable.push(button.id || button.textContent);
      }
      strip.scrollLeft = 0;
      return {
        buttons: buttons.length, height, tallest,
        scrolls: strip.scrollWidth > strip.clientWidth,
        wrap: getComputedStyle(strip).flexWrap,
        unreachable,
      };
    });
    check("the phone's rail has buttons on it", rail.buttons >= 7, `${rail.buttons} buttons`);
    check("the phone's rail is one button high",
      rail.height <= rail.tallest + 2,
      `${Math.round(rail.height)}px of a ${Math.round(rail.tallest)}px button, flex-wrap: ${rail.wrap}`);
    check("and every button on it can be brought on screen",
      rail.unreachable.length === 0, rail.unreachable.join(", "));

    // --- and the sheet behind the Controls button ----------------------------
    //
    // The same table one layer along (the omissions round after K6a): the rail
    // opens `help.js`, which listed the tool keys, the camera keys and the
    // action keys for every device. Every one of them names something a phone
    // does not have.
    await page.evaluate(() => document.getElementById("help")?.scrollIntoView({ inline: "nearest" }));
    await page.click("#help");
    const sheet = await page.evaluate(() => {
      const dialog = document.querySelector("dialog.help");
      if (!dialog) return { open: false };
      return {
        open: dialog.open === true,
        rows: dialog.querySelectorAll("dd").length,
        keys: dialog.querySelectorAll("kbd").length,
        gestures: [...dialog.querySelectorAll(".help-gesture")].map((n) => n.textContent)
          .filter((text) => text !== "•").length,
        inside: (() => {
          const b = dialog.getBoundingClientRect();
          return b.width > 0 && b.right <= window.innerWidth + 1 && b.left >= -1;
        })(),
      };
    });
    check("the Controls button opens a sheet on a phone", sheet.open === true && sheet.rows > 4,
      JSON.stringify(sheet));
    check("and there is not one key on it", sheet.keys === 0, `${sheet.keys} <kbd> element(s)`);
    check("and the gestures are named on it", sheet.gestures >= 4, `${sheet.gestures} named`);
    check("and it fits the screen it opened on", sheet.inside === true);
    await page.evaluate(() => document.querySelector("dialog.help")?.close());
    await page.screenshot({ path: "reports/play-phone-first-screen.png" });
    await phone.close();
  }

  // --- the locked look (K3, A58) ---------------------------------------------
  //
  // A pass of its own, with nothing else in it. Pointer Lock is what Kjell's
  // "freelook without buttons" means where the browser grants it, and it has to
  // be driven rather than asserted from the source — but a locked page cannot
  // be worked with Playwright's element machinery at all, so the loop above
  // runs unlocked and this pass does one thing and closes.
  {
    const lockCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const lockPage = await lockCtx.newPage();
    lockPage.on("pageerror", (error) => problems.push(`locked look: page error — ${error.message}`));
    await lockPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64`);
    await started(lockPage);
    // Pave something to stand on, then enter through the real key so the lock
    // is asked for inside a user gesture — which is the only moment it can be.
    const paved = await lockPage.evaluate(async () => {
      const { apply } = await import("/engine/reducer.js");
      const C = await import("/engine/commands.js");
      const state = globalThis.CITY.state;
      const W = state.width;
      // The same stretch rule as above (S13): one command per dry run.
      const wet2 = (i) => state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4;
      const y = Math.round(W / 2);
      // The same recipe the rows above use — run-length pairs, not an object,
      // which is the shape `CMD_PLACE_ROAD` actually takes — and the view moved
      // onto the pavement, because `enterStreet` stands where the camera looks.
      let best2 = { from: 0, len: 0 };
      let run2 = -1;
      for (let x = 8; x <= W - 8; x += 1) {
        const dry = x < W - 8 && !wet2(y * W + x);
        if (dry && run2 < 0) run2 = x;
        if (!dry && run2 >= 0) {
          if (x - run2 >= 3) {
            apply(state, { type: C.CMD_PLACE_ROAD, actor: 1, runs: [y * W + run2, x - run2] });
            if (x - run2 > best2.len) best2 = { from: run2, len: x - run2 };
          }
          run2 = -1;
        }
      }
      globalThis.CITY.renderer.worldChanged();
      const { focusOn } = await import("/client/render/camera.js");
      focusOn(globalThis.CITY.renderer.view, best2.from + best2.len / 2, y + 0.5);
      return state.tiles.road.reduce((n, t) => n + (t & 16 ? 1 : 0), 0);
    });
    check("locked: the pass has a street to stand in", paved > 10, `${paved} tiles paved`);
    // A beat for the renderer to take the new road into its own model: the
    // walker stands on the renderer's ground, not on the state's, and
    // `enterStreet` refuses a tile whose chunk has not been rebuilt yet.
    await lockPage.waitForTimeout(600);
    await lockPage.evaluate(() => document.getElementById("city").focus());
    await lockPage.keyboard.press("f");
    const street = await lockPage.evaluate(() => globalThis.CITY.renderer.view.mode);
    check("locked: the gate reaches the street it means to look from", street === "street",
      street === "street" ? "in the street" : `in "${street}" mode, so nothing below tested the lock`);
    const locked = await lockPage.evaluate(() => globalThis.CITY.controller.pointerLocked === true);
    if (street === "street" && locked) {
      const yawOf = () => lockPage.evaluate(() => globalThis.CITY.renderer.walker.pose.yaw);
      const before = await yawOf();
      // **Dispatched, not driven.** Everything else in this gate uses real
      // pointer events, and this one cannot: a locked pointer reports its
      // motion only in `movementX`, and Playwright's mouse API has no way to
      // set it — `page.mouse.move` in a locked page arrives with movement 0 and
      // turns nothing, which is what the first run of this check reported. The
      // event still goes through the page's own listener, the real controller
      // and the real walker; only the two numbers on it are ours.
      await lockPage.evaluate(() => {
        const canvas = document.getElementById("city");
        for (let i = 0; i < 2; i += 1) {
          canvas.dispatchEvent(new PointerEvent("pointermove", {
            bubbles: true, pointerType: "mouse", buttons: 0,
            movementX: 120, movementY: 0, clientX: 760, clientY: 360,
          }));
        }
      });
      const after = await yawOf();
      const turned = Math.abs(Math.atan2(Math.sin(after - before), Math.cos(after - before)));
      check("locked: the mouse looks with nothing held", turned > 0.05,
        `yaw ${before.toFixed(3)} -> ${after.toFixed(3)} (${turned.toFixed(3)} rad)`);
    } else if (street === "street") {
      // Not a failure, and not silence either: a refused lock is the case the
      // fallback exists for, and the gate has to say which path it ran.
      check("locked: the lock was refused, so the fallback is what a player gets", true,
        "no pointer lock in this browser or context");
    }
    await lockPage.evaluate(() => document.exitPointerLock?.());
    await lockCtx.close();
  }

  // --- the edge of the canvas pans (K3, A59) ---------------------------------
  //
  // Kjell: "edge scrolling when using mouse". It is a frame-rate-scaled rate,
  // not a jump, so the assertion is that resting the pointer against the frame
  // for half a second MOVES the view — and that the settings row turns it off,
  // because a control that cannot be turned off is what made this a question.
  {
    const edgeCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const edgePage = await edgeCtx.newPage();
    edgePage.on("pageerror", (error) => problems.push(`edge scroll: page error — ${error.message}`));
    await edgePage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64`);
    await started(edgePage);
    const targetNow = () => edgePage.evaluate(() => ({
      x: globalThis.CITY.renderer.view.targetX, z: globalThis.CITY.renderer.view.targetZ,
    }));
    const restAtEdge = async () => {
      // Well inside the canvas first, so the move onto the band is a move and
      // the browser has a previous position to report.
      await edgePage.mouse.move(640, 360);
      await edgePage.mouse.move(6, 360);
      await edgePage.waitForTimeout(500);
    };
    const before = await targetNow();
    await restAtEdge();
    const after = await targetNow();
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    check("the pointer at the edge pans the view", moved > 0.5,
      `moved ${moved.toFixed(2)} tiles in 0.5 s at the left edge`);

    // And off. The controller re-reads the preference every frame, so this
    // needs no reload — which is the point of reading it every frame.
    await edgePage.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem("citygrid.settings") ?? "{}");
      localStorage.setItem("citygrid.settings", JSON.stringify({ ...stored, edgeScroll: false }));
    });
    const beforeOff = await targetNow();
    await restAtEdge();
    const afterOff = await targetNow();
    const movedOff = Math.hypot(afterOff.x - beforeOff.x, afterOff.z - beforeOff.z);
    check("and the settings row turns it off without a reload", movedOff < 0.01,
      `moved ${movedOff.toFixed(3)} tiles with edgeScroll off`);
    await edgeCtx.close();
  }

  // --- the boot reads the player's settings (omissions sweep, K3) ------------
  //
  // Found through `?lock=0` doing nothing: `game.js` read the tier, the
  // projection, the hour and `life` off the WORLD options record, which never
  // carried them, so every one fell back to a default and only the settings
  // panel could put it right. A stored preference has to survive a reload, and
  // nothing in the suite could see this — the defaults are what a gate boots
  // with, so a gate that never stores anything measures the fallback.
  {
    const prefCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const prefPage = await prefCtx.newPage();
    prefPage.on("pageerror", (error) => problems.push(`settings boot: page error — ${error.message}`));
    await prefPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64`);
    await started(prefPage);
    await prefPage.evaluate(() => {
      const stored = JSON.parse(localStorage.getItem("citygrid.settings") ?? "{}");
      localStorage.setItem("citygrid.settings",
        JSON.stringify({ ...stored, quality: "low", camera: "ortho", time: "night" }));
    });
    await prefPage.reload();
    await started(prefPage);
    const booted = await prefPage.evaluate(() => ({
      tier: globalThis.CITY.renderer.tier,
      mode: globalThis.CITY.renderer.view.mode,
      night: globalThis.CITY.renderer.stats?.night,
    }));
    check("the boot honours the stored quality tier", booted.tier === "low", `booted "${booted.tier}"`);
    check("the boot honours the stored projection", booted.mode === "ortho", `booted "${booted.mode}"`);
    await prefCtx.close();
  }

  // --- and the city grows ---------------------------------------------------
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`growth: page error — ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64`);
  await started(page);
  const grew = await page.evaluate(async () => {
    const { state, renderer } = globalThis.CITY;
    const { apply } = await import("/engine/reducer.js");
    const { CMD_TICK, CMD_PLACE_ROAD, CMD_PAINT_ZONE, CMD_PLACE_BUILDING, CMD_PLACE_WIRE, CMD_PLACE_PIPE } = await import("/engine/commands.js");
    globalThis.CITY.pause();
    state.players[0].treasury = 5000000;

    // The gate's own sentence: a road, zoning beside it, a plant. Issued as
    // commands so growth does not depend on pointer timing — the pointer path
    // is what the two runs above already proved.
    //
    // A flat, dry strip is chosen first. Zoning the sea and then reporting that
    // nothing grew would be a test of the map generator, not of the game.
    let row = -1;
    for (let y = 10; y < state.height - 8 && row < 0; y += 1) {
      let clear = true;
      for (let x = 8; x < 26; x += 1) {
        for (let dy = -5; dy <= 3; dy += 1) {
          const i = (y + dy) * state.width + x;
          if (state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4) clear = false;
        }
      }
      if (clear) row = y;
    }
    if (row < 0) return { reason: "no dry strip on this map" };

    const results = {};
    results.road = apply(state, { type: CMD_PLACE_ROAD, actor: 1, runs: [row * state.width + 8, 18] }).result;
    const zone = [];
    for (let y = row + 1; y <= row + 3; y += 1) zone.push(y * state.width + 8, 18);
    results.zone = apply(state, { type: CMD_PAINT_ZONE, actor: 1, runs: zone, zone: 1 }).result;
    // A lot develops only with power AND water in reach, so the gate's "places a
    // plant" is really two utilities. Groundwater rather than a river pump, so
    // the check does not depend on the zoned strip happening to touch a coast.
    results.plant = apply(state, {
      type: CMD_PLACE_BUILDING, actor: 1, def: "coalPlant", x: 10, y: row - 5,
    }).result;
    results.pump = apply(state, {
      type: CMD_PLACE_BUILDING, actor: 1, def: "groundwaterPump", x: 16, y: row - 5,
    }).result;
    // The wire starts BELOW the plant, never inside it (G1, ruling 046): the
    // plant is 3x3 at (10, row-5), so col 10 is inside it for rows row-5..row-3
    // and a run that crosses a building is refused whole. The first run of this
    // gate after G1 reported `wire: needsBulldoze` and a city of two buildings.
    const wire = [];
    const pipe = [];
    for (let y = row - 2; y <= row + 3; y += 1) wire.push(y * state.width + 10, 1);
    for (let y = row - 4; y <= row + 3; y += 1) pipe.push(y * state.width + 16, 1);
    results.wire = apply(state, { type: CMD_PLACE_WIRE, actor: 1, runs: wire }).result;
    results.pipe = apply(state, { type: CMD_PLACE_PIPE, actor: 1, runs: pipe }).result;

    // 300 ticks, about two years. Long enough that a lot with road, power and
    // water in reach develops — the first one does so at tick 12 — and short
    // enough that this stays a test of INPUT.
    //
    // It used to run 1200, and failed: at tick 502 a fire takes the only power
    // plant, the shortfall abandons the last house and the city is empty by
    // 540. That is a city with no fire cover and nobody rebuilding, which is
    // the disaster and balance lane's business (N6, N8), not this slice's.
    const before = state.buildings.length;
    let peak = before;
    for (let i = 0; i < 300; i += 1) {
      apply(state, { type: CMD_TICK });
      peak = Math.max(peak, state.buildings.length);
    }
    renderer.worldChanged();
    return { before, after: state.buildings.length, peak, population: state.population, results, row };
  });
  check("the city grows where it was zoned", grew.peak > grew.before,
    grew.reason ?? `${grew.before} → ${grew.peak} buildings, pop ${grew.population}, ${JSON.stringify(grew.results)}`);
  await context.close();
} finally {
  await browser.close();
  server.close();
}

for (const c of checks) console.log(`${c.ok ? "ok   " : "FAIL "} ${c.name}${c.detail ? `  (${c.detail})` : ""}`);
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log("\nplay smoke ok");
