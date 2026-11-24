// The night light pool (slice E6; spec §7.3).
//
// Eight point lights for a city of a thousand lamps, so which eight is the
// whole question. Two things go wrong and neither throws: the pool churns as
// the player walks, which is a strobe, or the same lamp is handed out twice,
// which is a light that is quietly double strength.

import test from "node:test";
import assert from "node:assert/strict";
import {
  nearestLamps, lampsOf, lampIntensity, LAMP_NIGHT_FROM, LAMP_PEAK,
} from "../client/render/night-lights.js";

const line = (n, spacing = 10) => Array.from({ length: n }, (_, i) => ({ id: i, x: i * spacing, y: 0, z: 0 }));

test("the nearest lamps come back, nearest first", () => {
  const chosen = nearestLamps(line(20), { x: 55, y: 2, z: 0 }, 3);
  assert.deepEqual(chosen.map((l) => l.id), [5, 6, 4]);
});

test("the cap is a cap, and zero means none", () => {
  assert.equal(nearestLamps(line(20), { x: 0, z: 0 }, 8).length, 8);
  assert.equal(nearestLamps(line(3), { x: 0, z: 0 }, 8).length, 3);
  assert.deepEqual(nearestLamps(line(20), { x: 0, z: 0 }, 0), []);
  assert.deepEqual(nearestLamps([], { x: 0, z: 0 }, 8), []);
});

test("no lamp is handed out twice", () => {
  const chosen = nearestLamps(line(40), { x: 130, y: 2, z: 0 }, 8);
  assert.equal(new Set(chosen.map((l) => l.id)).size, chosen.length);
});

test("a lamp already lit is not dropped for one a metre nearer", () => {
  const lamps = line(20);
  const eye = { x: 24, y: 2, z: 0 };
  const held = nearestLamps(lamps, eye, 2);
  // Walk a step; without hysteresis the pool would swap on this move.
  const after = nearestLamps(lamps, { x: 26, y: 2, z: 0 }, 2, held);
  assert.deepEqual(after.map((l) => l.id).sort(), held.map((l) => l.id).sort());
});

test("but it is dropped once the player has really walked past it", () => {
  const lamps = line(20);
  const held = nearestLamps(lamps, { x: 24, y: 2, z: 0 }, 2);
  const after = nearestLamps(lamps, { x: 74, y: 2, z: 0 }, 2, held);
  assert.notDeepEqual(after.map((l) => l.id).sort(), held.map((l) => l.id).sort());
  assert.deepEqual(after.map((l) => l.id), [7, 8]);
});

test("the choice is stable: same input, same answer", () => {
  const lamps = line(20);
  const eye = { x: 33, y: 2, z: 0 };
  assert.deepEqual(nearestLamps(lamps, eye, 4), nearestLamps(lamps, eye, 4));
  // Even when two lamps are exactly the same distance away.
  const tied = [{ id: 2, x: -5, y: 0, z: 0 }, { id: 1, x: 5, y: 0, z: 0 }];
  assert.deepEqual(nearestLamps(tied, { x: 0, z: 0 }, 1)[0].id, 1);
});

test("lamps are gathered from the chunks that hold them", () => {
  const entries = [{ lamps: [{ id: 1 }, { id: 2 }] }, {}, { lamps: [{ id: 3 }] }];
  assert.deepEqual(lampsOf(entries).map((l) => l.id), [1, 2, 3]);
  assert.deepEqual(lampsOf([]), []);
});

// --- CG75: the lamps fade in -------------------------------------------------

test("the lamps come on from nothing, not from a third of full (CG75)", () => {
  // The pool was empty while `night <= 0.35` and the intensity was
  // `0.7 * night`, so the first frame past the threshold lit every lamp at
  // 0.245 — a third of full strength out of nothing. The hour fades over a
  // second, so day → sunset and day → night both crossed it: the measured
  // frames were 0 at `night 0.337` and **0.333** at 0.476.
  assert.equal(lampIntensity(0), 0);
  assert.equal(lampIntensity(LAMP_NIGHT_FROM), 0, "the threshold itself is still dark");
  assert.ok(lampIntensity(LAMP_NIGHT_FROM + 0.001) < 0.01,
    `the first frame past the threshold was ${lampIntensity(LAMP_NIGHT_FROM + 0.001)}`);
  assert.ok(Math.abs(lampIntensity(1) - LAMP_PEAK) < 1e-9, "full night is full strength");
});

test("and the ramp never goes backwards (CG75)", () => {
  // A ramp that dips is a flicker, and the hour walks `night` up and down a
  // hundred times a session.
  let last = -1;
  for (let n = 0; n <= 100; n += 1) {
    const got = lampIntensity(n / 100);
    assert.ok(got >= last - 1e-12, `${n / 100} gave ${got} after ${last}`);
    assert.ok(got >= 0 && got <= LAMP_PEAK, `${got} is outside 0..${LAMP_PEAK}`);
    last = got;
  }
});

test("and the old formula is what it is being measured against (CG75)", () => {
  // The defect in one line, so the next reader can see the size of it: at the
  // measured frame `night 0.476` the old intensity was a third of full and the
  // new one is a tenth of it.
  const old = LAMP_PEAK * 0.476;
  assert.ok(Math.abs(old - 0.333) < 0.001, `the old formula gave ${old}`);
  assert.ok(lampIntensity(0.476) < old / 3,
    `${lampIntensity(0.476)} against the old ${old}`);
});
