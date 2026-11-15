// A shop's name, and the shelf above it (S3, R5, and S24's find).
//
// The fascia is a quad on the lot's street edge, 6 cm proud of the wall. Above
// it is the ground-floor band — `floorBand`, whose own comment calls it "the
// fascia's shelf" — 18 cm deep on a shop and **10 cm proud**, four centimetres
// further out than the sign.
//
// The sign's top edge was a hard-coded `groundTop - 0.1`, which put eight
// centimetres of it INSIDE the shelf's span, and nobody saw it for the life of
// the project because every box in the renderer was wound inside out
// (S24/CG90): the shelf's near face was culled, so the whole sign showed
// through a surface that was not being drawn. With the winding fixed the shelf
// draws, and the top sixth of every shop name in the city went behind it —
// measured in `reports/smoke-S7-day.png` and `reports/smoke-S3-shop.png`, a
// pale cream band with faint lettering under it.
//
// **A defect hidden by another defect**, which is why this file exists: the two
// numbers now live in one module and the sign takes its top from the band.

import test from "node:test";
import assert from "node:assert/strict";
import { fasciaQuad, floorBand } from "../client/render/facade.js";
import { AWNING_TOP_DROP } from "../client/render/trade-parts.js";

/** A shop lot facing north, in the shape `facade-spec.js` hands over. */
function shopSpec(over = {}) {
  return {
    kind: "commercial",
    x0: 10, z0: 20, x1: 18, z1: 28,
    seat: 4, groundH: 3.4, floorH: 3, storeys: 2,
    wall: "#b8b2a4",
    storefronts: [{ from: 0.5, to: 7.5, sign: "Bakery" }],
    // `side` is an INDEX into `EDGES` — 0 north, 1 east, 2 south, 3 west —
    // which is what `facade-spec.js` hands over.
    edges: [{ side: 0, street: true, length: 8 }],
    ...over,
  };
}

const ys = (quad) => quad.corners.map((c) => c[1]);

test("a shop's sign hangs under its shelf, not inside it (S24's find)", () => {
  for (const side of [0, 1, 2, 3]) {
    const spec = shopSpec({ edges: [{ side, street: true, length: 8 }] });
    const band = floorBand(spec, "#efe7d8");
    const groundTop = spec.seat + spec.groundH;
    const quad = fasciaQuad(spec, spec.edges[0], 0.75, 7.25);
    const top = Math.max(...ys(quad));
    assert.ok(top <= groundTop - band.h,
      `side ${side}: the sign's top is ${(groundTop - top).toFixed(3)} m under the ground line `
      + `and the shelf is ${band.h} m deep — `
      + `${(band.h - (groundTop - top)).toFixed(3)} m of the sign is behind it`);
  }
});

test("and it stops where the shopfront's furniture starts (the sweep on the fix)", () => {
  // **The same defect one surface lower, and the fix for the first one made
  // it.** Moving the sign's top down out of the shelf moved its bottom down
  // too — onto the awning line at `groundTop - 0.55`, under a canvas 1.1 m
  // deep, 16 cm of sign behind it. The board is what fits BETWEEN the shelf
  // and the awning, and both numbers now live where the things themselves are
  // measured.
  const spec = shopSpec();
  const groundTop = spec.seat + spec.groundH;
  const bottom = Math.min(...ys(fasciaQuad(spec, spec.edges[0], 0.75, 7.25)));
  assert.ok(bottom >= groundTop - AWNING_TOP_DROP,
    `the sign hangs ${((groundTop - AWNING_TOP_DROP) - bottom).toFixed(3)} m below the awning line`);
});

test("and the sign is still a sign: tall enough, above the pavement", () => {
  // The other way to satisfy the row above is to shrink it to nothing.
  const spec = shopSpec();
  const quad = fasciaQuad(spec, spec.edges[0], 0.75, 7.25);
  const top = Math.max(...ys(quad));
  const bottom = Math.min(...ys(quad));
  // 0.36 m is what fits between the shelf and the awning, which is what a
  // fascia board IS — the 0.52 it asked for never fitted.
  assert.ok(top - bottom > 0.3, `a sign ${(top - bottom).toFixed(2)} m tall is not a sign`);
  assert.ok(bottom > spec.seat + 1.5, "the sign hangs into the shopfront's own glass");
});

test("and it stands in front of the wall but behind the shelf", () => {
  // Pushing the sign proud of the band would satisfy the first row and make a
  // different building: the band is the line the facade is drawn around.
  const spec = shopSpec();
  const band = floorBand(spec, "#efe7d8");
  const quad = fasciaQuad(spec, spec.edges[0], 0.75, 7.25);
  const out = Math.abs(quad.corners[0][2] - spec.z0);   // the north edge runs along x, out along -z
  assert.ok(out > 0.02, `${out} m out will z-fight with the panel behind it`);
  assert.ok(out < band.overhang, `the sign stands ${out} m out and the shelf ${band.overhang} m`);
});

test("the band is the one place its depth is written down", () => {
  // The defect was two numbers for one idea in two files. A shop's shelf is
  // deeper than a house's course, and the sign has to follow whichever it is.
  const shop = floorBand(shopSpec(), "#efe7d8");
  const house = floorBand(shopSpec({ kind: "residential" }), "#efe7d8");
  assert.notEqual(shop.h, house.h, "the two bands are the same depth; this test proves nothing");
  for (const kind of ["commercial", "residential"]) {
    const spec = shopSpec({ kind });
    const band = floorBand(spec, "#efe7d8");
    const top = Math.max(...ys(fasciaQuad(spec, spec.edges[0], 0.75, 7.25)));
    assert.ok(top <= spec.seat + spec.groundH - band.h, `${kind}: the sign is inside its own band`);
  }
});
