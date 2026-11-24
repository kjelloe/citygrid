// Input, wired up.
//
// The thin half. Everything hard about input lives in `gestures.js` and
// `runs.js`, both pure and both tested; this attaches listeners, converts
// screen pixels to tiles, and turns finished gestures into commands.
//
// Two rules it does not get to break:
//   - it never decides whether an action is allowed. It issues the command and
//     reports what the reducer said. A check that exists only here is not a
//     rule, it is a suggestion.
//   - a drag becomes ONE command with run-length encoded tiles, never one per
//     tile crossed.

import { price } from "../../engine/build-commands.js";
import { CMD_UNDO } from "../../engine/commands.js";
import { footprintAt, isOrientable } from "../ui/build-model.js";
import { RESULT } from "../../shared/protocol.js";
import { pickTile, groundPoint } from "../render/picking.js";
import { panBy, zoomBy, rotate, setYawStep, yawBy, pitchBy, clampToMap, applyPose, focusOn } from "../render/camera.js";
import { CAMERA_BUTTONS } from "../ui/camera-model.js";
import { buttonsToIntent, looksNow, INTENT } from "./buttons.js";
import { edgeScroll, isBorderPull, EDGE_SECONDS } from "./edge.js";
import {
  heldFor, panStep, turnStep, zoomFactor, turnMode, nearestYawStep, wheelZoom, TAP_SECONDS,
} from "./held.js";
import { editing, ownsArrows } from "./focus.js";
import { fitBounds, sameView } from "../world/fit.js";
import { createGestures, down, move, up, cancel, abandon, looked } from "./gestures.js";
import { lineTiles, rectTiles, toRuns, tileIndex, runsLength } from "./runs.js";
import { TOOLS, DRAG, buildCommand, toolForKey } from "./tools.js";

/** Screen pixels to world tiles for a pan. An orthographic camera shows
 * `span` tiles down the canvas height, so this ratio is exact rather than
 * tuned — the map moves precisely with the finger at any zoom.
 *
 * Under perspective there IS no such ratio: the same drag moves the ground a
 * long way at the horizon and barely at all under the eye. That case is handled
 * by `panToGrab` instead, which is exact for a different reason. */
function pixelsToTiles(view, canvasHeight, pixels) {
  return (pixels / canvasHeight) * view.span;
}

export function createController(canvas, session, renderer, options = {}) {
  // The seam, not the state (W1): the controller reads the city and asks the
  // session to change it. `session.state` never changes identity — loading a
  // save copies field by field — so this is the same object everything else
  // holds.
  const state = session.state;
  const actor = options.actor ?? 1;
  /** A watcher is in the room without a seat (X4e), so there is nothing it
   * could build — and a command it posts is DROPPED by the room rather than
   * refused, so the post waits for ever (CG18). One answer, in `setTool`. */
  const watching = options.watching === true;
  const onChange = options.onChange ?? (() => {});
  const onPreview = options.onPreview ?? (() => {});
  const onResult = options.onResult ?? (() => {});

  const ui = {
    tool: undefined,
    def: undefined,
    /** Which way the pending building faces, for the one definition with an
     * axis (T5). 0 or 1; the reducer validates it and swaps the footprint. */
    orientation: 0,
    /** Tiles the current stroke has touched, in order. */
    trail: [],
    start: undefined,
    hover: undefined,
  };

  const gestures = createGestures({ building: () => ui.tool !== undefined });

  const treasury = () => state.players.find((p) => p.seat === actor)?.treasury ?? 0;

  // The model comes from the renderer rather than being held: it is rebuilt
  // whole on `worldChanged`, and a picker holding the old one would march a
  // height field the city no longer has.
  const tileAtPixel = (x, y) => pickTile(
    renderer.view, x, y, canvas.clientWidth, canvas.clientHeight, state.width, state.height,
    renderer.model,
  );

  function tilesForStroke() {
    const tool = TOOLS[ui.tool];
    if (!tool || !ui.start) return [];
    const last = ui.trail[ui.trail.length - 1] ?? ui.start;
    // A building is anchored at its top-left tile and grows right and down, so
    // the ghost has to show the whole footprint the reducer will test. Showing
    // one tile for a 3x3 plant teaches the footprint by refusal.
    if (tool.drag === DRAG.POINT) {
      return ui.def ? footprintAt(last.x, last.y, ui.def, undefined, ui.orientation) : [last];
    }
    if (tool.drag === DRAG.RECT) return rectTiles(ui.start.x, ui.start.y, last.x, last.y);
    return ui.trail;
  }

  /** What the stroke would cost, asked of the engine rather than guessed.
   *
   * `price` runs the same staging the real command would and throws the
   * transaction away. A cost preview computed from a table in the client is a
   * second implementation of the pricing rules, and the two would drift. */
  function preview() {
    const tiles = tilesForStroke();
    if (tiles.length === 0) {
      renderer.hideGhost();
      onPreview(undefined);
      return;
    }
    const tool = TOOLS[ui.tool];
    const indices = tiles.map((t) => tileIndex(t.x, t.y, state.width));
    const runs = toRuns(indices);
    let quote;
    if (tool.priceKind) {
      // **The command the click would send, quoted** — assembled by the same
      // helper `commit()` uses, so the thing priced and the thing sent cannot
      // be different shapes. A building is aimed and an area tool is dragged;
      // the zone and the kind ride along because `buildCommand` puts them
      // there, and a zone quote without one is an INVALID the ghost would paint
      // red for the wrong reason (J1).
      const asked = tool.drag === DRAG.POINT
        ? buildCommand(ui.tool, actor, {
          x: tiles[0].x, y: tiles[0].y, def: ui.def, orientation: ui.orientation,
        })
        : buildCommand(ui.tool, actor, { runs });
      if (asked) quote = price(state, asked, tool.priceKind);
    }
    const cost = quote?.cost;
    // A HINT, not a rule. The reducer still decides and the click still goes
    // through — this only colours the ghost and names the likely reason, so the
    // player learns before committing rather than being told "0 tiles" after.
    // A UI check that REFUSED here would be inventing a rule nobody enforces.
    let result = quote?.result;
    if (result === undefined && cost !== undefined && cost > treasury()) result = RESULT.NO_FUNDS;
    renderer.showGhostTiles(tiles, result === undefined || result === RESULT.OK);
    // `at` is the stroke's tile indices, for a refusal that has to NAME
    // somebody (X5 item 1): `tiles` is a count and the HUD cannot ask whose
    // ground it is from a count. Already derived above, so this carries it
    // rather than deriving it twice.
    onPreview({ tiles: runsLength(runs), cost, result, at: indices });
  }

  /** The ghost for a building under the pointer, coloured by the QUOTE.
   *
   * Both hover paths tested `buildingCost(...) <= treasury()` and nothing else,
   * so a footprint on a neighbour's land, over a road, on a locked definition
   * or on a slope too steep was GREEN until the click came back refused — the
   * CG21 class on the one tool whose preview never ran `price()`. `preview()`
   * cannot do this job: it hides the ghost when no stroke is open, which is
   * every hover.
   *
   * The readout goes with the colour, because a ghost that turns red without
   * words is a refusal the player has to guess at.
   */
  function hoverBuilding(tile) {
    const tool = TOOLS[ui.tool];
    const asked = buildCommand(ui.tool, actor, {
      x: tile.x, y: tile.y, def: ui.def, orientation: ui.orientation,
    });
    const quote = asked && tool.priceKind ? price(state, asked, tool.priceKind) : undefined;
    const tiles = footprintAt(tile.x, tile.y, ui.def, undefined, ui.orientation);
    const refused = quote !== undefined && quote.result !== RESULT.OK;
    renderer.showGhostTiles(tiles, !refused);
    onPreview({
      tiles: tiles.length,
      cost: quote?.cost,
      result: quote?.result,
      at: tiles.map((t) => tileIndex(t.x, t.y, state.width)),
    });
  }

  function extendTo(pixelX, pixelY) {
    const tile = tileAtPixel(pixelX, pixelY);
    if (!tile) return;
    const last = ui.trail[ui.trail.length - 1];
    if (last && last.x === tile.x && last.y === tile.y) return;
    // Fill in the tiles between samples. Without this a fast drag leaves a road
    // with holes in it that the player cannot see until traffic will not flow.
    if (last) for (const step of lineTiles(last.x, last.y, tile.x, tile.y).slice(1)) ui.trail.push(step);
    else ui.trail.push(tile);
    preview();
  }

  function commit() {
    const tiles = tilesForStroke();
    ui.trail = [];
    ui.start = undefined;
    renderer.hideGhost();
    onPreview(undefined);
    if (tiles.length === 0) return;

    const tool = TOOLS[ui.tool];
    const command = tool.drag === DRAG.POINT
      ? buildCommand(ui.tool, actor, { x: tiles[0].x, y: tiles[0].y, def: ui.def, orientation: ui.orientation })
      : buildCommand(ui.tool, actor, { runs: toRuns(tiles.map((t) => tileIndex(t.x, t.y, state.width))) });
    if (!command) return;

    // The seam answers when the simulation has done it, which with the worker
    // running is a round trip (W2). Nothing waits on screen: the ghost is
    // already hidden and the optimistic trail is cleared above, so what arrives
    // late is the RESULT — the toast, the model rebuild and the HUD refresh.
    session.apply(command).then((outcome) => {
      onResult(outcome.result, command);
      if (outcome.result === RESULT.OK) {
        renderer.worldChanged();
        onChange();
      }
    });
  }

  /** The ground point the drag started on, in tile coordinates. Under
   * perspective a pan is "keep this point under the pointer" rather than "move
   * the camera by so many tiles", because the conversion is not a constant
   * (slice V5). Exact by construction, and it is what makes a drag near the
   * horizon feel like dragging the ground rather than nudging the camera. */
  let grabbed;

  function grabAt(x, y) {
    const view = renderer.view;
    if (view.mode !== "city") { grabbed = undefined; return; }
    const tile = groundAtPixel(x, y);
    grabbed = tile ? { ...tile, px: x, py: y } : undefined;
  }

  /** Where the pointer is on the ground, in TILE coordinates and unrounded —
   * `pickTile` floors to a tile and a pan needs the fraction. One ray builder
   * for both projections, in `picking.js`. */
  const groundAtPixel = (px, py) => groundPoint(
    renderer.view, px, py, canvas.clientWidth, canvas.clientHeight,
    renderer.model, state.width, state.height,
  );

  /** Moves the camera so the grabbed ground point sits under the pointer. */
  function panToGrab(px, py) {
    if (!grabbed) return false;
    const now = groundAtPixel(px, py);
    if (!now) return false;
    renderer.view.targetX += grabbed.x - now.x;
    renderer.view.targetZ += grabbed.z - now.z;
    applyPose(renderer.view);
    clampToMap(renderer.view, state.width, state.height);
    return true;
  }

  /**
   * Street mode's input (slice E4, spec §8.1).
   *
   * The keys are held rather than pressed, so the walker is driven from the
   * frame loop by a set the key handler maintains — a keypress repeat rate is
   * the operating system's business and has nothing to do with how fast a
   * person walks. `move` is read once a frame by `game.js`.
   */
  const held = new Set();
  const WALK_KEYS = {
    w: "forward", s: "back", a: "left", d: "right",
    ArrowUp: "forward", ArrowDown: "back", ArrowLeft: "left", ArrowRight: "right",
  };
  const walkKey = (key) => WALK_KEYS[key] ?? WALK_KEYS[key?.toLowerCase?.()];
  const street = () => renderer.view.mode === "street";
  const photo = () => renderer.view.mode === "photo";
  /** The two modes where the eye is its own and WASD moves it. One predicate,
   * so a branch that means "free look" cannot come to mean "street" (F1). */
  const freeLook = () => street() || photo();

  /** Pointer Lock, and the drag-look that stands in for it (K3, A58).
   *
   * Kjell: *"freelook without buttons, best practice"* — so in the street and
   * in photo mode the pointer is taken, the mouse looks with nothing held, and
   * the walk is on the buttons. Where the browser refuses — it needs a user
   * gesture, and a cross-origin frame is denied outright, which is why Q43
   * chose drag-look in the first place — `locked` simply stays false and the
   * drag path below is what a player gets. Neither branch knows which one it
   * is; `looksNow()` does, and both are gated.
   *
   * The request is made from inside the gesture that entered the mode, because
   * a request made a frame later is not a gesture any more and is refused. */
  let locked = false;
  const lockable = () => options.pointerLock !== false
    && typeof canvas.requestPointerLock === "function";
  function requestLook() {
    if (!lockable()) return;
    // Chrome returns a promise and rejects it when the gesture has gone stale.
    // A rejection here is the fallback working, not an error worth a console.
    try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* refused */ }
  }
  function releaseLook() {
    if (locked) globalThis.document?.exitPointerLock?.();
    locked = false;
  }
  const onLockChange = () => {
    const was = locked;
    locked = globalThis.document?.pointerLockElement === canvas;
    // Escape releases the lock without telling anyone, and a player who has
    // just done that is looking at a street they can no longer turn in. Falling
    // back is enough: the drag still looks, and the mode is theirs to leave.
    if (was && !locked) { pointerWalk = { forward: 0, run: false }; onChange(); }
  };
  globalThis.document?.addEventListener?.("pointerlockchange", onLockChange);
  // A refusal is silent otherwise, and "the mouse does nothing" would be the
  // only symptom of a page served into a frame.
  const onLockError = () => { locked = false; };
  globalThis.document?.addEventListener?.("pointerlockerror", onLockError);

  /** Enters street mode over a tile, or over the middle of the view. */
  function enterStreet(tile) {
    if (street()) return false;
    // The tile under the pointer first, the middle of the view second. A key
    // pressed with the pointer over a field would otherwise refuse, which
    // reads as the key being broken rather than as that field having no
    // pavement in it.
    const middle = { x: Math.round(renderer.view.targetX - 0.5), y: Math.round(renderer.view.targetZ - 0.5) };
    const entered = (tile && renderer.enterStreet?.(tile.x, tile.y))
      || renderer.enterStreet?.(middle.x, middle.y);
    if (entered) { setTool(undefined); options.onMode?.("street"); requestLook(); onChange(); }
    return entered === true;
  }

  function leaveStreet() {
    if (!street()) return false;
    held.clear();
    releaseLook();
    renderer.leaveStreet?.();
    options.onMode?.("city");
    onChange();
    return true;
  }

  /** Into photo mode, from anywhere (F1, ruling 027: the P key has a button).
   *
   * Unlike the street there is nowhere it can refuse: a photo camera needs no
   * pavement, so this always succeeds and the caller never has to explain why
   * it did not. */
  function enterPhoto() {
    if (photo()) return false;
    renderer.enterPhoto?.();
    setTool(undefined);
    held.clear();
    options.onMode?.("photo");
    requestLook();
    onChange();
    return true;
  }

  function leavePhoto() {
    if (!photo()) return false;
    held.clear();
    releaseLook();
    renderer.leavePhoto?.();
    options.onMode?.(renderer.view.mode);
    onChange();
    return true;
  }

  function handle(intents) {
    for (const intent of intents) {
      // A touch drag that STARTED at the border pans, whatever is in hand
      // (A59). Without this a finger has no way to pan with a tool selected —
      // the same gap the hand fills for a mouse, and the reason Kjell asked
      // for "pull and drag from the border" rather than an edge band a finger
      // cannot rest against.
      if (borderPull && intent.type.startsWith("paint")) {
        if (intent.type === "paintStart") { pullFrom = { x: intent.x, y: intent.y }; continue; }
        if (intent.type === "paintEnd") { pullFrom = undefined; continue; }
        if (!pullFrom) continue;
        panBy(renderer.view,
          -pixelsToTiles(renderer.view, canvas.clientHeight, intent.x - pullFrom.x),
          -pixelsToTiles(renderer.view, canvas.clientHeight, intent.y - pullFrom.y));
        clampToMap(renderer.view, state.width, state.height);
        pullFrom = { x: intent.x, y: intent.y };
        onChange();
        continue;
      }
      switch (intent.type) {
        case "panBy":
          // Negated: dragging the map right must move the CITY right, which
          // means moving the camera left.
          if (renderer.view.mode === "city") {
            if (!grabbed) grabAt(intent.x - intent.dx, intent.y - intent.dy);
            if (panToGrab(intent.x, intent.y)) break;
          }
          panBy(renderer.view,
            -pixelsToTiles(renderer.view, canvas.clientHeight, intent.dx),
            -pixelsToTiles(renderer.view, canvas.clientHeight, intent.dy));
          clampToMap(renderer.view, state.width, state.height);
          break;
        case "zoomBy":
          zoomStep(1 / intent.factor);
          break;
        case "rotate":
          rotate(renderer.view, intent.direction);
          break;
        case "paintStart": {
          const tile = tileAtPixel(intent.x, intent.y);
          if (!tile) break;
          ui.start = tile;
          ui.trail = [tile];
          preview();
          break;
        }
        case "paintTo":
          extendTo(intent.x, intent.y);
          break;
        case "paintEnd":
          commit();
          break;
        case "hover": {
          const tile = tileAtPixel(intent.x, intent.y);
          ui.hover = tile;
          // Red before the press, not after — and for every reason the reducer
          // has, not only the purse (the CG21 class).
          if (tile && ui.tool && ui.def) hoverBuilding(tile);
          else if (tile && ui.tool) renderer.showGhost(tile.x, tile.y, true);
          else renderer.hideGhost();
          break;
        }
        case "tap": {
          if (street()) {
            // Touch has no keyboard and a stick on a phone is a thumb over the
            // thing you are looking at: a tap on the ground is where to walk.
            const at = groundAtPixel(intent.x, intent.y);
            if (at) renderer.walker?.seek(at.x * renderer.model.tileM, at.z * renderer.model.tileM);
            break;
          }
          options.onTap?.(tileAtPixel(intent.x, intent.y));
          break;
        }
        default:
          break;
      }
    }
  }

  const point = (event) => ({ id: event.pointerId, x: event.offsetX, y: event.offsetY });

  /** The three buttons, settled at the second playtest (P34):
   *
   *   left    — the tool, or a pan when no tool is held
   *   middle  — pan
   *   right   — ORBIT: sideways turns the camera, up and down tilts it
   *
   * Three slices to get here. N21 recorded right and middle as panning while
   * `onPointerDown` returned early on both and they did nothing at all; N27
   * woke them up and put snapped rotation on the right button, which is not
   * what was asked for and reads from the hand as nothing happening and then
   * the world flipping; N28 made it pan, which the playtest then reported as
   * indistinguishable from the left button. It is an orbit.
   *
   * Free, not snapped, and this is the amendment to ruling 006: the four
   * comfortable angles are what Q and E give — and pressing one from anywhere
   * lands back on them — while the mouse may sit between them. The pitch moves
   * too, between the horizon and almost straight down, because "can we only
   * view the city from above" was asked twice.
   *
   * All of it works with a tool in hand, which is the whole point: these are
   * the desktop equivalent of the second finger. */
  const drag = { button: -1, buttons: 0, x: 0, y: 0 };

  /** The hand: while it is down, the left button pans even with a tool
   * selected, and the tool does not fire (ruling 042 §2). `Space` held is its
   * key and the cluster has a toggle; the ghost hides while it is on, because a
   * ghost that follows a pan reads as a build about to happen. */
  let hand = false;

  /** What the mouse buttons are asking for in the free-look modes, kept between
   * events the way the held keys are: `get move()` reads both. */
  let pointerWalk = { forward: 0, run: false };
  /** Radians per pixel dragged. A quarter turn across ~315px sideways, and the
   * whole tilt range across ~470px, which is most of a canvas either way: the
   * camera has to be steerable without the pointer leaving the window. */
  const YAW_PER_PIXEL = 0.005;
  const PITCH_PER_PIXEL = 0.0026;
  /** Doublings of span per pixel dragged with both buttons. The whole zoom
   * range across about 300px, which is the same hand movement the orbit uses. */
  const DOLLY_PER_PIXEL = 0.006;

  /** What the buttons currently held mean here. One table, asked by every
   * pointer handler, rather than a nest of conditions in each (K3). */
  const intentNow = (buttons) => buttonsToIntent(renderer.view.mode, buttons, {
    hasTool: ui.tool !== undefined, hand,
  });

  const onPointerDown = (event) => {
    canvas.setPointerCapture?.(event.pointerId);
    drag.buttons = event.buttons;
    // Decided once, at the start of the gesture (A59).
    borderPull = event.pointerType === "touch" && !freeLook()
      && isBorderPull(event.offsetX, event.offsetY, canvas.clientWidth, canvas.clientHeight);
    const asked = intentNow(event.buttons);
    if (freeLook()) {
      // A click is a user gesture, which is the only moment the lock can be
      // asked for — so a player who pressed Escape gets it back by clicking,
      // the way every first-person page does it.
      if (!locked && event.pointerType !== "touch") requestLook();
      // Every button looks, and the gesture recogniser still runs so a TAP on
      // a touch screen comes through as one (A34).
      drag.button = event.button;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      // Left walks forward, right back, both run — the thing Kjell asked for by
      // name, and the reason a mouse-only player can now move down there at all.
      pointerWalk = { forward: asked.forward, run: asked.run };
      handle(down(gestures, point(event)));
      return;
    }
    if (asked.intent === INTENT.dolly || asked.intent === INTENT.orbit
      || (asked.intent === INTENT.pan && event.button !== 0)) {
      drag.button = event.button;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      return;
    }
    // The hand turns the left button into a pan without the tool firing, so it
    // takes the drag path rather than the gesture one.
    if (hand && event.button === 0) {
      drag.button = 0;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      renderer.hideGhost();
      return;
    }
    handle(down(gestures, point(event)));
  };
  const onPointerMove = (event) => {
    drag.buttons = event.buttons;
    // Only a fine pointer hovers; a finger is always either down or gone, so
    // edge scrolling would fire on every tap.
    if (event.pointerType !== "touch") hover = { x: event.offsetX, y: event.offsetY };
    if (freeLook()) {
      // The walk follows whatever is held right now: pressing the second button
      // mid-drag has to become a run without a fresh `pointerdown`.
      if (event.buttons !== 0) {
        const asked = intentNow(event.buttons);
        pointerWalk = { forward: asked.forward, run: asked.run };
      }
      // Unlocked, a look is a DRAG, and a drag needs the press that started it
      // — without that the first move after entering the mode would turn by
      // however far the pointer had travelled since the last one.
      if (!looksNow(renderer.view.mode, event.buttons, { locked })) return;
      if (!locked && drag.button < 0) return;
      // Locked, the pointer has no position — `offsetX` freezes and only
      // `movementX` moves. Unlocked, it is the difference from the last event,
      // which is the drag-look. One expression, so the two paths cannot drift
      // apart in what a turn feels like.
      const dx = locked ? (event.movementX ?? 0) : event.offsetX - drag.x;
      const dy = locked ? (event.movementY ?? 0) : event.offsetY - drag.y;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      // Drag-look, the way the city camera's orbit reads: the hand is on the
      // world. Dragging right turns you left, so the street swings right.
      // Photo mode looks through the renderer because there is no walker to
      // ask — the same gesture, a different thing being turned (F1).
      if (photo()) renderer.lookPhoto?.(-dx * YAW_PER_PIXEL, -dy * PITCH_PER_PIXEL);
      else renderer.walker?.look(-dx * YAW_PER_PIXEL, -dy * PITCH_PER_PIXEL);
      // **The recogniser has to know this happened** (CG50). This branch
      // returns before `move(gestures, ...)`, so `moved` stayed false and every
      // release down here was a `tap` — which the street turns into
      // `walker.seek(groundAtPixel)`. Letting go of a look-drag walked the
      // player to whatever was under the pointer, and under pointer lock, where
      // `offsetX` is frozen where the lock began, every click of the walk
      // buttons ended with a seek toward that one spot. The deltas are passed
      // because locked there is no position to measure from.
      looked(gestures, dx, dy);
      onChange();
      return;
    }
    // **A second button pressed while one is already down arrives as a
    // `pointermove`, not a `pointerdown`.** That is the Pointer Events spec for
    // a chorded mouse press, and it is why the dolly did nothing when it was
    // first wired: the branch that started it lived in `onPointerDown`, which
    // the browser never calls for the second button. Measured, not guessed —
    // the event list for a left-then-right press is
    // `pointerdown(0,1)`, `pointermove(2,3)`, `pointermove(-1,3)`…
    const chord = intentNow(event.buttons);
    // The chord BREAKING is also a move, not an up: releasing the right button
    // while the left is still down leaves `drag.button` at 2, and the next
    // move would orbit with it. A gesture that changes shape ends here and the
    // remaining button starts whatever it means on its own.
    if (drag.button === 2 && event.buttons !== 0 && chord.intent !== INTENT.dolly
      && chord.intent !== INTENT.orbit && chord.intent !== INTENT.pan) {
      drag.button = -1;
      return;
    }
    if (chord.intent === INTENT.dolly && drag.button < 0) {
      // Adopt the drag here and take this move as the baseline, or the first
      // frame of the dolly jumps by however far the pointer had already come.
      drag.button = 2;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      return;
    }
    if (drag.button >= 0) {
      const dx = event.offsetX - drag.x;
      const dy = event.offsetY - drag.y;
      drag.x = event.offsetX;
      drag.y = event.offsetY;
      const asked = intentNow(event.buttons);
      if (asked.intent === INTENT.dolly) {
        // Both buttons: up flies toward the ground under the cursor, down away
        // from it — span-scaled, so it means the same thing at every zoom, and
        // anchored the same way the wheel is, so the two gestures agree. The
        // zoom a wheel-less trackpad never had (ruling 042 §2).
        zoomAt(Math.pow(2, dy * DOLLY_PER_PIXEL), event.offsetX, event.offsetY);
        return;
      }
      if (drag.button === 2) {
        // Dragging right turns the city to the right, which means turning the
        // camera the other way — the same inversion the pan needs, and for the
        // same reason: the hand is on the world, not on the tripod.
        yawBy(renderer.view, -dx * YAW_PER_PIXEL);
        // Dragging DOWN lowers the camera towards the ground. Pulling the far
        // edge of the map towards you is what tipping a model on a table feels
        // like; the other way round reads as a stuck control.
        pitchBy(renderer.view, -dy * PITCH_PER_PIXEL);
      } else {
        panBy(renderer.view,
          -pixelsToTiles(renderer.view, canvas.clientHeight, dx),
          -pixelsToTiles(renderer.view, canvas.clientHeight, dy));
        clampToMap(renderer.view, state.width, state.height);
      }
      onChange();
      return;
    }
    handle(move(gestures, point(event)));
  };
  const onPointerUp = (event) => {
    canvas.releasePointerCapture?.(event.pointerId);
    borderPull = false;
    pullFrom = undefined;
    grabbed = undefined;
    drag.buttons = event.buttons;
    // Releasing one of two buttons keeps walking on the other, rather than
    // stopping dead until the hand presses again.
    const stillHeld = event.buttons === 0 ? undefined : intentNow(event.buttons);
    pointerWalk = stillHeld
      ? { forward: stillHeld.forward, run: stillHeld.run }
      : { forward: 0, run: false };
    // In street mode the drag IS the gesture, so the recogniser still has to
    // see the release — otherwise a tap never completes and touch cannot walk.
    if (drag.button >= 0 && !freeLook()) { drag.button = -1; return; }
    drag.button = -1;
    handle(up(gestures, point(event)));
  };
  const onPointerLeave = () => { hover = undefined; };
  const onPointerCancel = () => {
    drag.button = -1;
    borderPull = false;
    pullFrom = undefined;
    drag.buttons = 0;
    pointerWalk = { forward: 0, run: false };
    grabbed = undefined;
    handle(cancel(gestures));
  };
  /** The minimum span, and the pitch below which zooming past it steps out of
   * the car and onto the pavement (spec §8.1). Both match `camera.js`: the
   * zoom stops at 8 tiles, so "past the minimum" is a zoom-in that would not
   * move. */
  const MIN_SPAN = 8;
  const STREET_PITCH = 25 * (Math.PI / 180);

  /** Where the pointer last was on the canvas, for edge scrolling (K3, A59).
   * `undefined` once it has left, so a city does not pan itself while the
   * player is in another application. */
  let hover = undefined;

  /** Whether this touch drag began at the border and is therefore a pan (A59).
   * Decided once, at the start, so it cannot steal a drag-paint that happens to
   * pass near the frame. */
  let borderPull = false;
  /** The last point of a border pull, so the pan can be a difference. The
   * recogniser's paint intents carry a position and not a delta, because they
   * are about a tile rather than a distance. */
  let pullFrom = undefined;

  /** One frame of edge scrolling. Called by the frame loop beside
   * `stepCamera`, so it is a rate per second like everything else that is held
   * (ruling 042 §3). */
  function stepEdge(dt) {
    if (!options.edgeScroll?.() || !hover || !(dt > 0)) return false;
    if (freeLook() || drag.button >= 0 || grabbed) return false;
    const lean = edgeScroll(hover.x, hover.y, canvas.clientWidth, canvas.clientHeight);
    if (lean.x === 0 && lean.y === 0) return false;
    const step = (renderer.view.span / EDGE_SECONDS) * dt;
    panBy(renderer.view, lean.x * step, lean.y * step);
    clampToMap(renderer.view, state.width, state.height);
    onChange();
    return true;
  }

  /** The hand, on or off, from the key or the cluster's toggle. The ghost goes
   * while it is on: a ghost that follows a pan reads as a build about to
   * happen, and the whole point of the hand is that nothing is built. */
  function setHand(on) {
    if (hand === on) return;
    hand = on;
    if (on) renderer.hideGhost();
    options.onHand?.(on);
    onChange();
  }

  /** Camera buttons (or keys, from K2) held down right now, by button id.
   *
   * Ruling 042 §3: held is a RATE, per second, scaled by the caller's delta —
   * so a button held for a second moves the same distance at any frame rate.
   * The frame loop calls `stepCamera(dt)`; nothing here reads a clock. */
  const cameraHold = new Map();

  /** Starts or stops a held camera intent. The cluster and the keyboard both
   * come through here, which is what makes ruling 042 §1's "a button that does
   * something a key cannot is a defect" true by construction. */
  /** One hold per DIRECTION, not per intent (CG19, fastengine's port audit).
   *
   * All four arrows — and all four pad buttons — are the one `pan` button with
   * an axis, and this Map was keyed by the button's id. So holding Up and then
   * Right replaced the Up axis with Right's (**no diagonal pan existed at
   * all**) and releasing either key deleted the single entry, so the other,
   * still held, stopped too. The handle is the id AND the axis now, which makes
   * two directions two holds and the same direction from a key and from a
   * button one — and both callers pass the axis on release for the same
   * reason. */
  const holdHandle = (id, axis) => (axis ? `${id}:${axis.x},${axis.y}` : id);

  function holdCamera(id, on, axis) {
    const handle = holdHandle(id, axis);
    if (!on) { cameraHold.delete(handle); return; }
    const button = CAMERA_BUTTONS.find((b) => b.id === id);
    if (button) cameraHold.set(handle, { button, axis });
  }

  /** What the camera pad is asking for, as a walk (CG70).
   *
   * The pad's held entries carry a screen-space axis — `y` is down the screen —
   * and in a free-look mode "up the screen" is forward and "right" is a strafe,
   * which is what the arrows draw. Summed over everything held, so two buttons
   * under two fingers work the way two arrow keys do (CG19).
   */
  function padAxis() {
    let forward = 0;
    let strafe = 0;
    for (const { button, axis } of cameraHold.values()) {
      if (button.intent !== "pan" || !axis) continue;
      forward -= axis.y ?? 0;
      strafe += axis.x ?? 0;
    }
    return {
      forward: Math.max(-1, Math.min(1, forward)),
      strafe: Math.max(-1, Math.min(1, strafe)),
    };
  }

  /** One frame of whatever is held.
   *
   * `fast` is `Shift`, which is a hurry-up rather than a second speed (K2). It
   * multiplies the rate, never the number of frames — the whole point of a rate
   * is that the distance is the same at 15 fps and 144. */
  function stepCamera(dt) {
    if (!(dt > 0)) return false;
    const turning = stepFreeTurn(dt);
    if (cameraHold.size === 0) return turning;
    // **The pans are SUMMED** (CG19): two arrows held are one pan along the
    // diagonal, normalised so that a diagonal is not √2 times faster than a
    // straight one, and two opposite arrows cancel — which is what a player
    // holding both expects and what the old one-entry Map could never do.
    // Everything else (tilt, zoom) is applied as it comes.
    let panButton;
    let panX = 0;
    let panY = 0;
    for (const { button, axis } of cameraHold.values()) {
      if (button.intent === "pan" && axis) {
        panButton = button;
        panX += axis.x;
        panY += axis.y;
        continue;
      }
      applyCamera(button, axis, dt);
    }
    if (panButton && (panX !== 0 || panY !== 0)) {
      const length = Math.hypot(panX, panY);
      applyCamera(panButton, { x: panX / length, y: panY / length }, dt);
    }
    return true;
  }

  /** `dt` seconds of one camera intent. Shared by the frame loop and by the tap
   * floor, so a press and a hold cannot come to mean different things. */
  function applyCamera(button, axis, dt) {
    const view = renderer.view;
    if (button.intent === "pan") {
      if (freeLook()) return;   // the pad walks or flies there, through `move`
      const step = panStep(view.span, dt, fast);
      panBy(view, (axis?.x ?? 0) * step, (axis?.y ?? 0) * step);
      clampToMap(view, state.width, state.height);
    } else if (button.intent === "rotate") {
      yawBy(view, button.direction * turnStep(dt, fast));
    } else if (button.intent === "tilt") {
      const by = button.direction * turnStep(dt, fast);
      if (photo()) renderer.lookPhoto?.(0, by);
      else if (street()) renderer.walker?.look(0, by);
      else pitchBy(view, by);
    } else if (button.intent === "zoom") {
      zoomBy(view, zoomFactor(button.direction, dt, fast));
    }
    onChange();
  }

  /** `Shift`, held. Tracked here rather than read off an event, because the key
   * that started a hold is not the event that moves it. */
  let fast = false;

  /** `Q` or `E` held: how long, and which way (K2, ruling 006 as amended).
   *
   * A tap snaps one step, which is what the ruling has always promised. Past
   * `FREE_TURN_SECONDS` the same key turns freely and releasing lands on the
   * nearest of the four — so the player who wants to look behind a building
   * does not have to know they asked for a different control. */
  let turn = undefined;

  function startTurn(direction) {
    if (turn) return;
    turn = { direction, elapsed: 0 };
  }

  /** One frame of a held `Q`/`E`, if it has become a free turn. */
  function stepFreeTurn(dt) {
    if (!turn) return false;
    turn.elapsed += dt;
    if (turnMode(turn.elapsed) !== "free") return false;
    yawBy(renderer.view, turn.direction * turnStep(dt, fast));
    onChange();
    return true;
  }

  /** The key came up: a tap snaps a step, a free turn lands on the nearest. */
  function endTurn() {
    if (!turn) return;
    const { direction, elapsed } = turn;
    turn = undefined;
    if (turnMode(elapsed) === "free") setYawStep(renderer.view, nearestYawStep(renderer.view.yaw));
    else rotate(renderer.view, direction);
    onChange();
  }

  /**
   * The whole city, in view (ruling 042, the cluster's Home button).
   *
   * A camera that has wandered is the commonest way a player gets lost, and
   * until now the only way back was to zoom out by hand until something looked
   * familiar. Leaves any free-look mode first: "fit the city" from the pavement
   * means standing up, not flying the walker into the sky.
   */
  /** The view Home left, so a second press can give it back (K4). Kept as
   * plain numbers rather than a reference: the view object is mutated in
   * place, and a reference to it would remember wherever the camera ended up. */
  let beforeHome = undefined;

  /**
   * Home: frame the city, or go back to where you were.
   *
   * It fitted the whole MAP until K4 — on a 128×128 with a town in one corner
   * that is a green rectangle with a smudge in it, which is a way of losing the
   * city rather than finding it. `fitBounds` frames what has been BUILT.
   *
   * Pressing it again returns to the view it interrupted, because "show me
   * everything" and "put me back" are the same question asked twice, and a
   * player who pressed Home to get their bearings should not have to find their
   * district again by hand. There is no timer on it (the item suggested three
   * seconds): a clock in the controller is a clock the tests cannot hold still,
   * and "is the camera still where Home put it" answers the same question
   * without one.
   */
  function fitCity() {
    if (photo()) leavePhoto();
    if (street()) leaveStreet();
    const view = renderer.view;
    const here = { targetX: view.targetX, targetZ: view.targetZ, span: view.span };
    const fit = fitBounds(state);
    if (beforeHome && sameView(here, fit)) {
      focusOn(view, beforeHome.targetX, beforeHome.targetZ);
      zoomBy(view, beforeHome.span / view.span);
      clampToMap(view, state.width, state.height);
      beforeHome = undefined;
      onChange();
      return;
    }
    beforeHome = here;
    // `focusOn` takes the target in tiles and sets it as given — the fit's
    // answer is already the centre of the box in those units.
    focusOn(view, fit.targetX, fit.targetZ);
    zoomBy(view, fit.span / view.span);
    clampToMap(view, state.width, state.height);
    onChange();
  }

  /** One notch of zoom, and the two mode changes it can cause. */
  function zoomStep(factor) {
    const view = renderer.view;
    if (street()) {
      // Zooming out is the way back, which is the same gesture that brought
      // you here run backwards.
      if (factor > 1) leaveStreet();
      return;
    }
    // In photo mode the zoom is the flight speed, not the way out: the span
    // scales how fast the camera crosses what it can see (`photoSpeed`), so a
    // wheel notch is "move about the city faster" and Escape is the way back.
    if (photo()) { zoomBy(view, factor); return; }
    const wouldStick = view.span <= MIN_SPAN + 1e-9 && factor < 1;
    if (wouldStick && view.mode === "city" && (view.pitch ?? 1) <= STREET_PITCH) {
      if (enterStreet(ui.hover)) return;
    }
    zoomBy(view, factor);
  }

  /**
   * Zooms while keeping the ground under the pointer where it is (K3).
   *
   * The work item says the wheel does this today "under perspective — assert
   * it". It does not: `zoomBy` changes the span and `applyPose` re-orbits
   * around an unchanged target, so the point under the cursor drifts toward the
   * middle of the screen and only a cursor at the centre stays put. Checked
   * rather than asserted, which is the difference between a test that protects
   * a behaviour and a test that invents one.
   *
   * So it is built: grab the ground point, zoom, and pan the target by however
   * far that point moved. The same `groundAtPixel` the drag-pan uses, so the
   * two cannot disagree about where the ground is.
   */
  function zoomAt(factor, px, py) {
    const view = renderer.view;
    const before = px === undefined ? undefined : groundAtPixel(px, py);
    zoomStep(factor);
    // `zoomStep` can change the MODE — one notch past the minimum steps into
    // the street — and a mode change has no ground point to preserve.
    if (!before || view.mode !== "city") return;
    const after = groundAtPixel(px, py);
    if (!after) return;
    view.targetX += before.x - after.x;
    view.targetZ += before.z - after.z;
    clampToMap(view, state.width, state.height);
    onChange();
  }

  const onWheel = (event) => {
    event.preventDefault();
    // **The wheel's own distance** (CG20): a flat 1.12 per event is right for a
    // mouse notch and wrong by two orders of magnitude for a trackpad, which
    // sends dozens of small events a second. `wheelZoom` reads `deltaY` in the
    // units `deltaMode` names and caps the result.
    zoomAt(wheelZoom(event.deltaY, event.deltaMode), event.offsetX, event.offsetY);
  };
  const onContextMenu = (event) => event.preventDefault();

  // gamedesign.md §13.4: "Double-click: focus selected object." The tile under
  // the pointer is the object; there is no selection model to consult.
  const onDoubleClick = (event) => {
    // In the street a double-click WALKS there — the phone's tap-to-walk (A34),
    // given to the mouse, because down there a click on the ground already
    // means "that place" and the camera is the walker's head (K4).
    if (street()) {
      const at = groundAtPixel(event.offsetX, event.offsetY);
      if (at) renderer.walker?.seek(at.x * renderer.model.tileM, at.z * renderer.model.tileM);
      return;
    }
    if (photo()) return;   // the photo camera is flown, not aimed
    const tile = tileAtPixel(event.offsetX, event.offsetY);
    if (!tile) return;
    options.onFocusTile?.(tile);
    onChange();
  };

  /** Typing somewhere that wants the key. There are no text fields yet, but the
   * tax slider is a range input and the arrows belong to it. */

  /** A camera key going down (K2, ruling 042 §3).
   *
   * The keyboard reaches the SAME intents the cluster's buttons hold, so a key
   * and a button cannot mean different things or move at different speeds. The
   * mode list on the button decides where each key applies: `zoom` is not a
   * street control, which is why a wheel does nothing down there either, and
   * the arrows are the walk keys in the two free-look modes.
   *
   * Returns true when the key was taken, so `onKey` can stop. */
  /** A camera intent BEGINS — from a key or from a button, through one door
   * (CG42, fastengine's review; ruling 042 §1).
   *
   * The two paths had drifted in three ways. A key press was worth
   * `TAP_SECONDS` of holding up front and a BUTTON press was worth nothing, so
   * a press and release between two frames moved the camera by nothing at all.
   * `Q`/`E` snapped a quarter turn on a tap and landed on the nearest angle
   * after a free turn, while Turn left and Turn right only added `yawBy` while
   * held and never snapped — so a short press left the compass between two
   * points. (The third was the pad's four directions sharing one hold entry,
   * which CG19 fixed.)
   *
   * "A button that does something a key cannot, or the reverse, is a defect" is
   * only true by construction if there is one path, so this is it: the keyboard
   * calls it, and so does `camera-cluster.js`.
   */
  function beginCamera(id, axis) {
    const button = CAMERA_BUTTONS.find((b) => b.id === id);
    if (!button?.modes.includes(renderer.view.mode)) return false;
    if (button.intent === "rotate") { startTurn(button.direction); return true; }
    holdCamera(id, true, axis);
    // A press is worth a moment of holding, or a tap moves by nothing at all
    // and reads as a dead control: the gap between down and up is shorter than
    // a frame.
    applyCamera(button, axis, TAP_SECONDS);
    return true;
  }

  /** And it ENDS the same way: a rotate tap snaps, everything else stops. */
  function endCamera(id, axis) {
    const button = CAMERA_BUTTONS.find((b) => b.id === id);
    if (button?.intent === "rotate") { endTurn(); return; }
    holdCamera(id, false, axis);
  }

  function startHeldCamera(event) {
    const spec = heldFor(event.key);
    if (!spec) return false;
    if (freeLook() && walkKey(event.key)) return false;
    const button = CAMERA_BUTTONS.find((b) => b.id === spec.id);
    if (!button?.modes.includes(renderer.view.mode)) return false;
    // The pad and the tilt are the MAP's unless the focus owns the arrows:
    // inside a toolbar they move between controls and `PageUp` pages a list,
    // and stealing either would break what `role="toolbar"` promises (ruling
    // 028). `ownsArrows` says why this is not `=== canvas` (CG101).
    if ((spec.axis || button.intent === "tilt") && ownsArrows(event.target)) return false;
    // The operating system's key repeat is not a second press: the rate is
    // ours, and honouring the repeat would add a second one on top of it.
    if (event.repeat) return true;
    return beginCamera(spec.id, spec.axis);
  }

  const onKey = (event) => {
    if (editing(event.target)) return;
    // A modal is open: it owns the keyboard until it closes.
    if (document.querySelector?.("dialog[open]")) return;

    const modified = event.ctrlKey || event.metaKey || event.altKey;
    // Shift is a hurry-up for every held camera key (K2). Tracked before the
    // mode branches, because the street's `run` and the city's fast pan are the
    // same finger on the same key.
    if (event.key === "Shift") fast = true;
    if (!modified && startHeldCamera(event)) { event.preventDefault(); return; }
    // Home, before the mode branches: it is a camera button in every mode
    // (`CAMERA_BUTTONS`), and the street's branch owns the keyboard from here
    // down — so leaving it below meant Home did nothing at all in the street,
    // which is the one place a player most needs a way out (K4).
    if (!modified && event.key === "Home" && !ownsArrows(event.target)) {
      event.preventDefault();
      fitCity();
      return;
    }

    // Street mode owns the keyboard: WASD walks, Shift runs, Escape leaves. The
    // build tools are not merely ignored, they are gone — a street is for
    // looking at (ruling 034), and a zoning drag from eye height would be a
    // player painting a district they cannot see.
    if (street() && !modified) {
      if (event.key === "Escape") { event.preventDefault(); leaveStreet(); return; }
      const walk = walkKey(event.key);
      if (walk) { event.preventDefault(); held.add(walk); return; }
      if (event.key === "Shift") { held.add("run"); return; }
      if (event.key === "f" || event.key === "F") { event.preventDefault(); leaveStreet(); return; }
      if (event.key === "c" || event.key === "C") { event.preventDefault(); enterPhoto(); return; }
      return;
    }
    // Photo mode owns the keyboard for the same reason street mode does, and
    // more so: it is a camera, and a build tool reached from it would paint a
    // district from an angle no player could check (F1).
    if (photo() && !modified) {
      if (event.key === "Escape") { event.preventDefault(); leavePhoto(); return; }
      if (event.key === "c" || event.key === "C") { event.preventDefault(); leavePhoto(); return; }
      const fly = walkKey(event.key);
      if (fly) { event.preventDefault(); held.add(fly); return; }
      if (event.key === "Shift") { held.add("run"); return; }
      return;
    }
    // The key that gets you there. It has a button too (ruling 027).
    //
    // `C` for camera, and not `P`: `p` is the pipe tool's shortcut, F1 took it,
    // and the pipe silently stopped being selectable by keyboard. Nothing
    // caught it — `test/keyboard.test.js` compares the tools only with each
    // other. `client/ui/camera-model.js` holds every key the camera claims now
    // and `test/camera-model.test.js` fails on a collision (K1).
    if (!modified && (event.key === "c" || event.key === "C")) {
      event.preventDefault();
      enterPhoto();
      return;
    }
    // The key that gets you there. It has a button too (ruling 027).
    if (!modified && (event.key === "f" || event.key === "F")) {
      event.preventDefault();
      if (!enterStreet(ui.hover)) options.onStatus?.("street.noStreet");
      return;
    }

    if (modified && (event.key === "z" || event.key === "Z")) {
      event.preventDefault();
      undo();
      onChange();
      return;
    }

    // The hand, held (K3, ruling 042 §2). `h` rather than the `Space` the item
    // asked for: Space toggles the game speed and is the most-used key there
    // is. Held rather than toggled, because it is a modifier on the drag the
    // player is about to make, and a mode they can forget they are in is a mode
    // that eats their next click.
    if (!modified && (event.key === "h" || event.key === "H")) {
      event.preventDefault();
      setHand(true);
      return;
    }
    // Tilt and fit, which the cluster has buttons for — so the keys do the same
    // thing (ruling 042 §1: a button that does something a key cannot, or the
    // reverse, is a defect). `PageUp`/`PageDown` were in ruling 042's list and
    // bound nowhere; `Home` fits the city, which K4 builds "go there" on top of.

    if (!modified && event.key === "?") {
      event.preventDefault();
      options.onHelp?.();
      return;
    }

    // Q, E, the arrows, the tilt and the zoom keys are all HELD now, and were
    // taken by `startHeldCamera` above (K2).
    // T turns the pending building. Only a building with an axis has one, so
    // the key is inert the rest of the time rather than bound to nothing — and
    // it is on the controls card, because a control the player is not told
    // about is a control they do not have (ruling 027).
    if (!modified && (event.key === "t" || event.key === "T")) {
      event.preventDefault();
      turnBuilding();
      return;
    }
    // `setTool` abandons the stroke itself now (CG17), so Escape does not need
    // a second cancel — and the second one was the half that committed.
    if (event.key === "Escape") setTool(undefined);
    else if (!modified && event.key === " ") {
      event.preventDefault();
      options.onSpeedToggle?.();
      return;
    } else {
      const tool = toolForKey(event.key, modified);
      if (tool === undefined) return;
      // The same toggle the toolbar button does, so the two agree.
      setTool(ui.tool === tool ? undefined : tool);
      return;
    }
    onChange();
  };

  const onKeyUp = (event) => {
    const walk = walkKey(event.key);
    if (walk) held.delete(walk);
    if (event.key === "Shift") { held.delete("run"); fast = false; }
    if (event.key === "h" || event.key === "H") setHand(false);
    // The camera keys stop where they were released (K2). `Q` and `E` decide
    // here whether they were a tap or a turn.
    const spec = heldFor(event.key);
    if (!spec) return;
    // The axis names the hold (CG19); the rotate branch lives in `endCamera`
    // now, so the key and the button end the same way too (CG42).
    endCamera(spec.id, spec.axis);
  };
  // A key held while the window loses focus is a key that never comes up, and
  // the walker walks into a wall for as long as the tab is in the background.
  // The hand goes with them, for the same reason and a worse consequence: a
  // hand left down is a build tool that has stopped building.
  // Every held camera key goes too: a key held while the window loses focus is
  // a key that never comes up, and a camera that pans forever is worse than a
  // walker that walks into a wall, because there is nothing on screen to say
  // why (K2).
  const onBlur = () => {
    held.clear();
    setHand(false);
    pointerWalk = { forward: 0, run: false };
    cameraHold.clear();
    turn = undefined;
    fast = false;
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("dblclick", onDoubleClick);
  globalThis.addEventListener?.("keydown", onKey);
  globalThis.addEventListener?.("keyup", onKeyUp);
  globalThis.addEventListener?.("blur", onBlur);

  function setTool(name, def) {
    if (watching) return;
    // **A tool change DROPS the stroke** (CG17, fastengine's port audit). This
    // was `handle(cancel(gestures))`, and `cancel` ends an open stroke with a
    // `paintEnd`, which is `commit()` — so changing tool or pressing Escape in
    // the middle of a drag built the stroke with the tool that was in hand.
    // Escape reads as "cancel" and it BUILT. `paintEnd` belongs to the release
    // that earns it; a tool change throws the trail away and hides the ghost.
    abandon(gestures);
    ui.trail = [];
    ui.start = undefined;
    onPreview(undefined);
    ui.tool = TOOLS[name] ? name : undefined;
    ui.def = def;
    // A new tool faces the way the catalogue drew it. Carrying the last
    // orientation over would make the ghost depend on what the player built
    // before, which is the sort of state nobody can see and everybody blames.
    ui.orientation = 0;
    renderer.hideGhost();
    onChange();
  }

  /** Turns the pending building through its two orientations. Nothing else in
   * the catalogue has an axis, so this is a no-op for every other tool — and it
   * redraws the ghost, because the footprint has changed under the pointer. */
  function turnBuilding() {
    if (!ui.def || !isOrientable(ui.def)) return;
    ui.orientation = ui.orientation === 1 ? 0 : 1;
    // A stroke in progress re-prices itself through `preview()`. A pointer that
    // is only HOVERING must not: `preview()` HIDES the ghost when no stroke is
    // open, so the first cut turned the footprint and then left the player with
    // no ghost at all until they moved the mouse.
    if (ui.start) preview();
    else if (ui.hover) hoverBuilding(ui.hover);
    onChange();
  }

  function undo() {
    // A command like any other since W4 (Q147): the seam used to carry a member
    // for it, which is how a change to the city that could not cross a wire hid
    // in plain sight.
    return session.apply({ type: CMD_UNDO, actor }).then(({ result }) => {
      onResult(result, { type: "undo", actor });
      if (result === RESULT.OK) {
        renderer.worldChanged();
        onChange();
      }
      return result;
    });
  }

  return {
    setTool,
    turnBuilding,
    undo,
    enterStreet,
    leaveStreet,
    enterPhoto,
    leavePhoto,
    fitCity,
    // The cluster's buttons come through the same door as the keys (CG42).
    beginCamera,
    endCamera,
    stepCamera,
    stepEdge,
    setHand,
    get hand() { return hand; },
    /** Whether the pointer is locked. The gate reads it to tell the two look
     * paths apart — a browser that grants the lock and one that refuses it must
     * both be able to turn, and a single assertion on "did the view turn" would
     * pass while one of them was dead (A58). */
    get pointerLocked() { return locked; },
    /** What a camera button does when it is pressed rather than held.
     *
     * `home` only. The cluster's Street and Photo buttons go through the HUD's
     * own callbacks instead, because the HUD is what says "there is no street
     * here to stand on" — and a branch here for them would be a handler nothing
     * reaches, which is ruling 026's defect exactly. */
    cameraAction(id) {
      if (id === "home") { fitCity(); return true; }
      return false;
    },
    /** What the walker or the photo camera should do this frame. Read by the
     * frame loop; empty in every mode but the two free-look ones. */
    get move() {
      if (!freeLook()) return undefined;
      // The keys and the mouse buttons add: a player holding W and the left
      // button is asking for one thing, not two, and a mouse-only player moves
      // on the buttons alone (K3, ruling 042 §2).
      // **And the PAD**, which is labelled Walk down here and Fly in photo mode
      // and did nothing at all (CG70): a held pad button puts `pan` in
      // `cameraHold`, `applyCamera` returns straight away for a free-look mode,
      // and this getter was built from the keys and the mouse only. The cluster
      // relabels those four buttons for the mode, so the label was a promise
      // the camera never kept — measured at 1.5 s held in photo mode and 1.2 s
      // in the street for no movement at all, against 3 tiles for a second of
      // W. The axis is the screen's: up the screen is forward, which is what
      // the arrow draws.
      const pad = padAxis();
      const keyForward = (held.has("forward") ? 1 : 0) - (held.has("back") ? 1 : 0);
      const forward = Math.max(-1, Math.min(1, keyForward + pointerWalk.forward + pad.forward));
      const strafe = Math.max(-1, Math.min(1,
        (held.has("right") ? 1 : 0) - (held.has("left") ? 1 : 0) + pad.strafe));
      // `run` for the walker and `fast` for the photo camera: the same key, and
      // the two modules name it for what it means to each of them.
      const running = held.has("run") || pointerWalk.run;
      // Two buttons together mean a run FORWARD: on the forward axis they
      // cancel, so the run is what carries the meaning (K3).
      const both = pointerWalk.run && forward === 0 ? 1 : forward;
      return { forward: both, strafe, run: running, fast: running };
    },
    get tool() { return ui.tool; },
    /** Which building the building tool is holding. The toolbar needs it to
     * tell two pressed buttons apart. */
    get def() { return ui.def; },
    get orientation() { return ui.orientation; },
    dispose() {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("dblclick", onDoubleClick);
      globalThis.removeEventListener?.("keydown", onKey);
      globalThis.removeEventListener?.("keyup", onKeyUp);
      globalThis.removeEventListener?.("blur", onBlur);
      globalThis.document?.removeEventListener?.("pointerlockchange", onLockChange);
      globalThis.document?.removeEventListener?.("pointerlockerror", onLockError);
      releaseLook();
    },
  };
}
