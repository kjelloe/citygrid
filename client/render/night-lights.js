// Which lamps actually light the street (slice E6; spec §7.3).
//
// A city at night has a thousand lamps and a GPU can afford eight. Union
// Square's answer is the one taken here: a capped set of point lights nearest
// the camera, and every other lamp is emissive geometry that glows without
// lighting anything. The choosing is arithmetic over positions, so it is pure
// and it is tested — a light pool that flickers as the player walks, or that
// hands the same lamp out twice, is exactly the kind of thing that looks like
// a driver bug from the inside.

/**
 * The `cap` lamps nearest `eye`, nearest first.
 *
 * `hysteresis` is what stops the pool churning. A lamp on the boundary of the
 * cap swaps in and out on alternate frames as the player walks, and a point
 * light appearing and vanishing at 60 Hz is a strobe: a lamp already in the
 * pool has to be beaten by this margin, in metres, before it is dropped.
 */
export function nearestLamps(lamps, eye, cap, held = [], hysteresis = 6) {
  if (cap <= 0 || !lamps || lamps.length === 0) return [];
  const heldIds = new Set(held.map((l) => l.id));
  const scored = lamps.map((lamp) => ({
    lamp,
    // Squared would be cheaper and wrong: the hysteresis is a distance.
    d: Math.hypot(lamp.x - eye.x, (lamp.y ?? 0) - (eye.y ?? 0), lamp.z - eye.z)
      - (heldIds.has(lamp.id) ? hysteresis : 0),
  }));
  scored.sort((a, b) => (a.d - b.d) || (a.lamp.id - b.lamp.id));
  return scored.slice(0, cap).map((s) => s.lamp);
}

/** Every lamp in a set of baked chunks, as one flat list. */
export function lampsOf(entries) {
  const out = [];
  for (const entry of entries) {
    for (const lamp of entry.lamps ?? []) out.push(lamp);
  }
  return out;
}

/** The lamps' point-light strength at a given `night`, 0..1 → 0..`LAMP_PEAK`.
 *
 * **They used to switch on in one frame** (CG75, fastengine's review). The pool
 * was empty while `night <= 0.35` and the intensity was `LAMP_PEAK * night`, so
 * the first frame past the threshold lit every lamp at 0.245 of 0.7 — a third of
 * full strength out of nothing — and they never faded in at all. The hour fades
 * over a second, so day → sunset and day → night both crossed it: the frames
 * measured 0 at `night 0.337` and 0.333 at 0.476.
 *
 * So the ramp starts where the lamps start. At the threshold it is zero, at
 * `night === 1` it is `LAMP_PEAK`, and in between it is smooth — `smoothstep`
 * rather than linear, because the eye reads the start of a linear ramp as a
 * step anyway.
 *
 * Pure, and here rather than in `scene.js`, because this is the decision and
 * `scene.js` only has to apply it (the renderer's own rule: decisions live where
 * node can read them).
 */
export const LAMP_NIGHT_FROM = 0.35;
export const LAMP_PEAK = 0.7;

export function lampIntensity(night) {
  if (!(night > LAMP_NIGHT_FROM)) return 0;
  const t = Math.min(1, (night - LAMP_NIGHT_FROM) / (1 - LAMP_NIGHT_FROM));
  return LAMP_PEAK * t * t * (3 - 2 * t);
}
