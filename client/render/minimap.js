// The minimap (slice 4.1's last piece, gamedesign.md §13.3).
//
// A 2D canvas, deliberately not three.js: it is a picture of the tile arrays,
// and asking the GPU to draw a second scene to show where the first one is
// would cost more than the map does.
//
// Two layers with very different costs, so they are drawn on different clocks:
//
//   - the WORLD (terrain, zoning, buildings, roads) changes when the player
//     builds. Painted once into an offscreen `ImageData` and blitted.
//   - the VIEWPORT box changes every frame the camera moves. Drawn on top.
//
// Repainting 16,384 pixels every frame at 60fps for a box that moves is the
// obvious version of this and the wrong one.
//
// The renderer never writes to state (CLAUDE.md). This reads `state.tiles` and
// `renderer.view`, and the only thing it produces is a callback saying which
// tile was clicked.
//
// It is a PICTURE, and says so: `role="img"`, not focusable, no key handling.
// It was briefly focusable with Enter jumping to the middle of the map, which
// is ruling 028's own defect in miniature — `role="img"` announces a static
// image, and an image that takes keys is lying about what it is. Keyboard users
// pan with the arrow keys on the map itself, which aims properly and is
// strictly better than jumping to the centre.

import { PALETTES } from "./palettes.js";
import { TERRAIN_WATER, TERRAIN_SHALLOW, NET_PRESENT, NET_AVENUE } from "../constants-mirror.js";
import { pixelToTile, viewportShape, walkerMark, roadShade } from "./minimap-model.js";

/** Big enough to make out a district, small enough to leave the city the
 * screen. A 128-region maps to a little over one pixel a tile. */
export const MINIMAP_SIZE = 160;

function rgb(hex) {
  return [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
}

export function createMinimap(canvas, state, view, { style = "plain", onJump, size: wanted } = {}) {
  const palette = PALETTES[style] ?? PALETTES.plain;
  const context = canvas.getContext("2d");
  /** `MINIMAP_SIZE` unless the caller asks for less (CG97's neighbour,
   * 2026-11-14): on a short window the rail and this map met — 17,367 px² of
   * one drawn over the other at 480 px high — and the map is the thing that can
   * give way, because the rail is controls. The caller decides, since the
   * window is the page's business and not the renderer's. */
  const size = wanted && wanted > 0 ? Math.round(wanted) : MINIMAP_SIZE;
  canvas.width = size;
  canvas.height = size;
  // The displayed size follows the constant rather than being repeated in the
  // stylesheet, where it would drift the first time either was changed.
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const terrain = palette.terrain.map(rgb);
  const zones = palette.zone.map(rgb);
  const roadColour = rgb(palette.road);
  const avenueColour = roadShade(NET_PRESENT | NET_AVENUE, roadColour, NET_AVENUE);
  const civicColour = rgb(palette.civic);

  const world = context.createImageData(size, size);
  let painted = false;
  /** The tick the cached picture was painted from, or -1 for never.
   *
   * The 3D renderer rebuilds its instances every frame, so it shows growth,
   * fires and disasters for free. This one caches an image, so it needs to be
   * told — and `worldChanged()` is only called when the PLAYER builds. A city
   * that grew, burned or flooded left the minimap showing the old world until
   * the player happened to lay a road. Anything the simulation does happens on
   * a tick, so the tick is the exact signal, and repainting at most once a tick
   * costs 25,600 pixel writes about eight times a second at fast speed. */
  let paintedTick = -1;

  /** One pass over the tiles, nearest-neighbour into the minimap square.
   *
   * Sampled per minimap PIXEL rather than per tile: a 48-tile region on a
   * 160-pixel map would otherwise leave two thirds of the pixels untouched
   * and transparent. */
  function paintWorld() {
    const { width, height, tiles } = state;
    const span = Math.max(width, height);
    const data = world.data;
    for (let py = 0; py < size; py += 1) {
      const ty = Math.min(height - 1, Math.floor((py * span) / size));
      for (let px = 0; px < size; px += 1) {
        const tx = Math.min(width - 1, Math.floor((px * span) / size));
        const index = ty * width + tx;
        let colour;
        const ground = tiles.terrain[index];
        if (ground === TERRAIN_WATER || ground === TERRAIN_SHALLOW) {
          colour = terrain[ground];
        } else if (tiles.buildingId[index] !== 0) {
          // A developed lot takes its zone's colour; a plant or a station has
          // no zone and takes the civic colour, which is how the player finds
          // the thing they are looking for on a map this small.
          const zone = tiles.zone[index];
          colour = zone === 0 ? civicColour : zones[zone];
        } else if ((tiles.road[index] & NET_PRESENT) !== 0) {
          // An avenue is a lighter grey (A117), so the arterial is findable.
          colour = (tiles.road[index] & NET_AVENUE) !== 0 ? avenueColour : roadColour;
        } else if (tiles.zone[index] !== 0) {
          // Zoned but empty: the zone colour, dimmed, so a district the player
          // has drawn and not yet filled still reads as theirs.
          const z = zones[tiles.zone[index]];
          colour = [(z[0] + 255) >> 1, (z[1] + 255) >> 1, (z[2] + 255) >> 1];
        } else {
          colour = terrain[ground] ?? terrain[0];
        }
        const at = (py * size + px) * 4;
        data[at] = colour[0];
        data[at + 1] = colour[1];
        data[at + 2] = colour[2];
        data[at + 3] = 255;
      }
    }
    painted = true;
    paintedTick = state.tick;
  }

  /** Traces the viewport shape, whatever shape it is. */
  function outline(points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
    context.closePath();
  }

  function draw(aspect) {
    if (!painted || paintedTick !== state.tick) paintWorld();
    context.putImageData(world, 0, 0);

    // The FOOTPRINT under perspective, not a box round it (V8). A frustum at a
    // low pitch is a wedge that opens out towards the horizon, and the box
    // round it holds several times the ground the player can see — so the box
    // said "you can see all of this" about a great deal you cannot.
    const shape = viewportShape(view, aspect, size, state.width, state.height);
    if (shape.kind !== "none") {
      // White under dark, dark over white: one of the two is always visible
      // whatever the minimap looks like underneath.
      outline(shape.points);
      context.lineWidth = 3;
      context.strokeStyle = "rgba(255,255,255,0.85)";
      context.stroke();
      context.lineWidth = 1;
      context.strokeStyle = "rgba(0,0,0,0.85)";
      context.stroke();
    }

    // And where the walker is standing, which the minimap has never known
    // (V8). A dot with a nose on it, so it says which way they are facing as
    // well as where they are.
    const mark = walkerMark(view, size, state.width, state.height);
    if (mark) {
      const nose = 6;
      context.beginPath();
      context.arc(mark.x, mark.y, 3.5, 0, Math.PI * 2);
      context.fillStyle = "rgba(255,255,255,0.95)";
      context.fill();
      context.lineWidth = 1;
      context.strokeStyle = "rgba(0,0,0,0.9)";
      context.stroke();
      // The walker's forward is `(-sin yaw, -cos yaw)`, the same convention
      // `walker.js` uses — a nose pointing the wrong way is worse than none.
      context.beginPath();
      context.moveTo(mark.x, mark.y);
      context.lineTo(mark.x - Math.sin(mark.yaw) * nose, mark.y - Math.cos(mark.yaw) * nose);
      context.lineWidth = 2;
      context.strokeStyle = "rgba(255,255,255,0.95)";
      context.stroke();
      context.lineWidth = 1;
      context.strokeStyle = "rgba(0,0,0,0.9)";
      context.stroke();
    }
  }

  function jumpTo(event) {
    const box = canvas.getBoundingClientRect();
    // Through the CSS size, not the backing-store size — they differ whenever
    // the minimap is scaled, which it is at 200% text.
    const px = ((event.clientX - box.left) / box.width) * size;
    const py = ((event.clientY - box.top) / box.height) * size;
    onJump?.(pixelToTile(px, py, size, state.width, state.height));
  }

  const onPointerDown = (event) => {
    canvas.setPointerCapture?.(event.pointerId);
    jumpTo(event);
  };
  // Held down, the minimap drags the camera around, which is how everyone
  // expects a minimap to behave.
  const onPointerMove = (event) => {
    if (event.buttons !== 0) jumpTo(event);
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);

  return {
    draw,
    /** The world changed: repaint on the next draw rather than now, so a
     * hundred tiles placed in one drag cost one repaint. */
    worldChanged() { painted = false; },
    dispose() {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
    },
  };
}
