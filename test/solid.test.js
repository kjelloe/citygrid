// The triangle sink every hand-rolled form in the renderer builds into.
//
// `client/render/solid.js` is pure — no three, no DOM, no colour — and it had
// **no test of its own**, which is how S24/CG90 was true for the life of the
// project: `box()`'s comment says "a box, closed, with outward normals" and all
// six of its quads were wound INWARD. `tri` takes the normal from the winding
// (deliberately: E3 shipped a road that was lit correctly and backface-culled
// because only the normal was flipped), so every box in the game had six
// normals pointing at its own middle. With front-side materials the faces
// towards the camera are culled and the far inside faces are drawn, lit as
// facing away — the floor bands, posts, fences, roof parts, civic and trade
// masses, forty-eight call sites.
//
// fastengine found it from the other end: the inner bottom face of a facade's
// floor band is a 0.05 px sliver in front of the wall, and their anti-aliasing
// sampled it where ours did not (#222).
//
// So the law here is the one the comment claims: **a closed convex form's
// normals point away from its own centre**, which is a statement about the
// winding and about the normals at once and cannot be satisfied by flipping one
// of them.

import test from "node:test";
import assert from "node:assert/strict";
import { sink } from "../client/render/solid.js";

/** Every triangle of a mesh, as `{ a, b, c, normal, centroid }`. */
function triangles(mesh) {
  const out = [];
  for (let t = 0; t < mesh.triangles; t += 1) {
    const at = (i) => [
      mesh.position[(t * 3 + i) * 3], mesh.position[(t * 3 + i) * 3 + 1], mesh.position[(t * 3 + i) * 3 + 2],
    ];
    const a = at(0); const b = at(1); const c = at(2);
    out.push({
      a, b, c,
      normal: [mesh.normal[t * 9], mesh.normal[t * 9 + 1], mesh.normal[t * 9 + 2]],
      centroid: [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3),
    });
  }
  return out;
}

const cross = (u, v) => [
  u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0],
];
const minus = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];

const BOXES = [
  { what: "a unit box at the origin", at: [0, 0, 0, 1, 1, 1] },
  { what: "a box away from the origin", at: [4, 2, -6, 7, 9, -1] },
  { what: "a floor band: wide, deep, 5 cm tall", at: [-2, 0.3, -2, 2, 0.35, 2] },
  { what: "a post: thin, thin, tall", at: [0.9, 0, 0.9, 1, 3, 1] },
  { what: "a box across zero in every axis", at: [-1.5, -0.5, -2.5, 0.5, 1.5, 0.5] },
];

test("every triangle's normal is the one its own winding gives (S24)", () => {
  // The invariant `tri` exists for, asked of the sink rather than assumed: a
  // normal that disagrees with the winding is a face that is lit one way and
  // culled the other, which is E3's defect and the reason the normal is not an
  // argument here.
  const s = sink();
  s.box(...BOXES[1].at);
  for (const { a, b, c, normal } of triangles(s.done())) {
    const wound = cross(minus(b, a), minus(c, a));
    const length = Math.hypot(...wound);
    const unit = wound.map((k) => k / length);
    for (let k = 0; k < 3; k += 1) {
      assert.ok(Math.abs(unit[k] - normal[k]) < 1e-6,
        `the winding gives ${unit.map((n) => n.toFixed(3))} and the normal is ${normal}`);
    }
  }
});

test("a box's faces point AWAY from the box (S24/CG90)", () => {
  // The claim in `box`'s own comment. Away from the centre is the test that
  // catches all six faces at once and that no single flip can fake: before the
  // fix every one of the twelve triangles pointed inward, including the top,
  // whose normal read (0, -1, 0).
  for (const { what, at } of BOXES) {
    const s = sink();
    s.box(...at);
    const mesh = s.done();
    assert.equal(mesh.triangles, 12, `${what}: ${mesh.triangles} triangles for six quads`);
    const middle = [(at[0] + at[3]) / 2, (at[1] + at[4]) / 2, (at[2] + at[5]) / 2];
    const inward = [];
    for (const { normal, centroid } of triangles(mesh)) {
      if (dot(normal, minus(centroid, middle)) <= 0) inward.push(normal.join(","));
    }
    assert.deepEqual(inward, [], `${what}: ${inward.length} of 12 faces point inward (${inward.join(" | ")})`);
  }
});

test("and all six faces are there, one normal each (S24)", () => {
  // A fix that reversed only some of the quads would leave the law above
  // broken; a fix that reversed the whole BOX (swapping y0/y1, say) would
  // satisfy it with the box in the wrong place. So: the six axis normals,
  // exactly, and the extents unchanged.
  const s = sink();
  s.box(0, 0, 0, 2, 3, 4);
  const mesh = s.done();
  const seen = new Set(triangles(mesh).map(({ normal }) => normal.map(Math.round).join(",")));
  assert.deepEqual([...seen].sort(),
    ["-1,0,0", "0,-1,0", "0,0,-1", "0,0,1", "0,1,0", "1,0,0"],
    `the six faces are ${[...seen].sort().join(" ")}`);
  const xs = [...mesh.position].filter((unused, i) => i % 3 === 0);
  const ys = [...mesh.position].filter((unused, i) => i % 3 === 1);
  const zs = [...mesh.position].filter((unused, i) => i % 3 === 2);
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [0, 2]);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [0, 3]);
  assert.deepEqual([Math.min(...zs), Math.max(...zs)], [0, 4]);
});

test("a degenerate triangle is dropped rather than written with a NaN normal", () => {
  // The guard `tri` already has, kept: a zero-length cross product normalises
  // to NaN, and a NaN in a position buffer draws as a shard through the city.
  const s = sink();
  s.tri([0, 0, 0], [1, 0, 0], [2, 0, 0]);
  assert.equal(s.triangles, 0);
  const mesh = s.done();
  assert.equal(mesh.position.length, 0);
});

test("the sink grows without dropping or reordering a vertex", () => {
  // It sizes by pushing rather than by counting, because every form has a
  // different triangle count and an off-by-one in a count is a buffer of zeroes
  // that draws as a shard. 768 floats is 256 vertices, so 30 boxes crosses it
  // twice.
  const s = sink();
  for (let i = 0; i < 30; i += 1) s.box(i, 0, 0, i + 1, 1, 1);
  const mesh = s.done();
  assert.equal(mesh.triangles, 30 * 12);
  assert.equal(mesh.position.length, 30 * 12 * 9);
  // The last box is where it was put, which a bad copy on growth would lose.
  const xs = [...mesh.position].filter((unused, i) => i % 3 === 0);
  assert.equal(Math.max(...xs), 30);
});
