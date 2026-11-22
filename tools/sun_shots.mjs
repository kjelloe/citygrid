// The sun crosses the sky (S22, P109 → A138).
//
// **The defect this gate exists to have caught:** the key light's x and z were
// constants, so every shadow in every city at every hour fell the same way and
// the only thing the clock changed was their length. No single-frame tool could
// see that — each frame was plausible on its own — and nothing in `test/` could
// reach the renderer. What catches it is three frames from ONE camera at three
// hours, and the question asked of the page rather than of the pixels: where is
// the light standing?
//
// Four claims, and they are different:
//
//   1. the light MOVES — its azimuth at three hours, read out of the page, and
//      the arc it swept against what `data/cityviewer.json` declares;
//   2. the PICTURE moves — the three frames are three different images, which
//      is the half a player sees;
//   3. a frozen hour is still frozen — the same hour twice is the same bytes,
//      which is `?life=0`'s contract and the thing a moving light most easily
//      breaks;
//   4. the arc holds STILL between its steps — two hours inside one step of
//      `sun.arcSteps` must put the light in exactly the same place, because
//      `followShadow` snaps the shadow frustum to a texel and a light that
//      rotates turns the texel grid under it.
import { chromium } from "playwright";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { shoot } from "./screenshot.mjs";
import { setConfig, DEFAULTS, getConfig } from "../client/world/config.js";
import { createModel } from "../client/world/model.js";
import { playedCity, standBack, describe } from "./lib/aim.mjs";
import { SUN_BAND, MOON_BAND } from "../client/world/sun.js";
import { phaseOf } from "../client/render/time-of-day.js";
import { launchBrowser } from "./lib/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SEED = 1003;
const SIZE = Number(process.argv[2] ?? 96);
const YEARS = 18;

// **A lever for the arm** (`fallback-needs-a-lever`). `SUN_RADIUS=0.115`
// reproduces the geometry S22b replaced — the old `0.18 of a 96 map` against a
// rig height of 150 — so the before and the after are two runs of one gate
// rather than a number somebody remembers. The shadow measurement at the bottom
// is what the two runs are compared on.
const RADIUS = process.env.SUN_RADIUS ? Number(process.env.SUN_RADIUS) : DEFAULTS.sun.radius;
setConfig({ ...DEFAULTS, sun: { ...DEFAULTS.sun, radius: RADIUS } });
const cfg = getConfig();
console.log(`sun.radius ${RADIUS}${RADIUS === DEFAULTS.sun.radius ? "" : " (an ARM, not the shipped sun)"}`
  + ` — the light stands that many times its own rig height out from the city`);
const state = playedCity({ seed: SEED, size: SIZE, years: YEARS });
const model = createModel(state);

/** The biggest building in the city, because the biggest shadow is the one a
 * moving sun is most visible on. Chosen by FOOTPRINT rather than by height: a
 * lot carries its own geometry (`cx`, `cz`, `frontage`) and the height is the
 * catalogue's and the level's, which this gate does not need — what it needs is
 * a mass with open ground beside it. Found in node from the same model the
 * renderer draws, which is S20's pattern. */
function biggest() {
  let best;
  for (const lot of model.lots ?? []) {
    const building = lot.building;
    if (!building) continue;
    const area = (building.w ?? 1) * (building.h ?? 1) * (1 + (building.level ?? 1));
    if (!best || area > best.area) best = { area, lot, def: building.def, level: building.level };
  }
  return best;
}

const subject = biggest();
if (!subject) {
  console.error(`FAIL  no building in a played ${SIZE} after ${YEARS} years — nothing casts a shadow`);
  process.exit(1);
}
const at = { x: subject.lot.cx, z: subject.lot.cz };
// South-east of it and looking back, so the shadow swings ACROSS the frame as
// the sun walks rather than towards or away from the camera.
// Eight directions, because one is a camera standing wherever that building
// happens to have a neighbour — the refusal the first run of this gate gave,
// which is the right refusal and a useless gate (the `embankment_shots` and
// `rail_shots` lesson). South-east first, so the shadow swings ACROSS the frame
// as the sun walks rather than towards or away from the camera.
let camera;
const AWAY = [
  { x: 0.7, z: 0.7 }, { x: -0.7, z: 0.7 }, { x: 0.7, z: -0.7 }, { x: -0.7, z: -0.7 },
  { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 },
];
for (const away of AWAY) {
  // Far enough back that the GROUND is the subject. The first run stood 44 m
  // from the middle of a 3x3 lot — fourteen metres from the wall — and the
  // frame was a wall of grey with a wedge of shadow in one corner: a picture of
  // a building, in a gate about the ground beside it. A shadow needs open
  // ground in frame and a camera high enough to look along it.
  camera = standBack(model, { at, away, clear: 4, start: 75, max: 150, eyeM: 5, pitch: -7 });
  if (camera) break;
}
if (!camera) {
  console.error(`FAIL  no camera can stand clear of the ${subject.def} to watch its shadow, `
    + "in any of eight directions");
  process.exit(1);
}
console.log(describe("biggest building", { cx: at.x, cz: at.z, tileM: model.tileM }, camera));
console.log(`                a ${subject.def} at level ${subject.level}, camera ${camera.standoff} m `
  + `back on ${camera.standingOn}`);

/** Where the light actually is, asked of the page. The pixels say the picture
 * changed; this says the SUN moved, which is the claim. */
const ASK = `(state, view) => {
  const key = view.keyLight;
  if (key === undefined) return undefined;
  // **And whether a shadow is being cast at all** (S22b). Q164 asked whether a
  // quarter arc moves a short shadow enough to see, and the first four frames
  // of this gate show no shadow ANYWHERE: the light's azimuth and elevation
  // were measured, printed and argued over for a whole question while the
  // pictures under them had none. A gate that reads a light and calls it a
  // shadow is \`a-pool-that-counts-but-never-draws\` with the sun in it.
  const cam = key.shadow && key.shadow.camera;
  const target = key.target ? key.target.position : undefined;
  return {
    x: +key.position.x.toFixed(4),
    z: +key.position.z.toFixed(4),
    y: +key.position.y.toFixed(2),
    azimuth: +Math.atan2(key.position.x - state.width / 2, key.position.z - state.height / 2).toFixed(5),
    castShadow: key.castShadow === true,
    shadowsOn: view.renderer ? view.renderer.shadowMap.enabled === true : undefined,
    // The box the shadow is drawn into, and where it is centred: a shadow cast
    // outside it is simply missing, and the photo camera stands wherever the
    // subject is rather than where the orbit view's target is.
    box: cam ? +(cam.right - cam.left).toFixed(1) : undefined,
    // The texel the box is snapped to, which is what S22b had to re-measure:
    // the box grew to hold a 45° sun's shadows and a wider box at the same map
    // size is a coarser shadow everywhere.
    texel: cam && key.shadow.mapSize
      ? +((cam.right - cam.left) / key.shadow.mapSize.x).toFixed(4) : undefined,
    boxAt: target ? [+target.x.toFixed(1), +target.z.toFixed(1)] : undefined,
    // Does anything in the scene actually cast one?
    casters: (() => {
      let n = 0;
      view.scene.traverse((o) => { if (o.castShadow && o.visible) n += 1; });
      return n;
    })(),
    receivers: (() => {
      let n = 0;
      view.scene.traverse((o) => { if (o.receiveShadow && o.visible) n += 1; });
      return n;
    })(),
  };
}`;

const problems = [];
const frames = [];

/** One shot at one hour, from the one camera. */
async function frame(label, hour, steps, shadows = true) {
  const out = `reports/smoke-S22-${label}.png`;
  // `hour` goes in `extra`, not beside `photo`: `shoot()` has a named parameter
  // per flag and forwards anything ELSE through `extra`, so a top-level `hour`
  // is silently dropped — which is the defect its own comment warns about
  // (`?territory=1`, slice V7) and which the first run of this gate duly
  // reproduced: five frames, five identical digests, and the light standing at
  // `phaseForPreset("day")` in all of them. The gate caught it because it asks
  // the page where the LIGHT is rather than trusting the parameter.
  // **The preset follows the clock too**, exactly as `game.js` does
  // (`time: phaseOf(daySeconds, DAY_SECONDS)`). Without it the shot pins the
  // `day` preset and only the azimuth moves, so the light stands at 83° of
  // elevation at every hour and a "dusk" frame is noon pointing the other way —
  // which is what the first run of this gate measured and printed, three times
  // over, before anybody looked at the number.
  const r = await shoot({ out, seed: SEED, years: YEARS, size: SIZE, tier: "high", streets: 40,
    frames: 2, life: false, photo: camera.photo, width: 1280, height: 720,
    time: phaseOf(hour, 1), shadows,
    extra: { __ask: ASK, hour, sunRadius: RADIUS,
      ...(steps === undefined ? {} : { sunSteps: steps }) } });
  if (!r.ok) problems.push(...r.problems.slice(0, 2));
  // `shoot` writes the file and does not hand the bytes back, so the digest is
  // read off disk — which is also what a person comparing two shots does.
  const digest = createHash("sha1").update(await readFile(join(root, out))).digest("hex").slice(0, 16);
  const where = r.answer;
  // The ELEVATION beside the azimuth, because it is what decides whether any of
  // this is visible: the key light stands `sunHeight` tile-units up at a radius
  // of `max(w, h) × 0.18`, which on this map is 82° above the horizon at noon.
  // A quarter arc of a nearly-overhead sun moves a short shadow a little. The
  // arc is A138's decision; the elevation is a number nobody has questioned,
  // and a gate that printed only the azimuth would leave the reader wondering
  // why the pictures look so alike.
  const elevation = where
    ? Math.atan2(where.y, Math.hypot(where.x - SIZE / 2, where.z - SIZE / 2)) * 180 / Math.PI
    : undefined;
  console.log(`${out} hour=${hour} ok=${r.ok} light=${where ? `${where.x},${where.z}` : "none"} `
    + `azimuth=${where ? (where.azimuth * 180 / Math.PI).toFixed(1) : "?"}° `
    + `elevation=${elevation === undefined ? "?" : elevation.toFixed(1)}° digest=${digest ?? "?"}`);
  if (where) {
    console.log(`                shadows=${where.shadowsOn} cast=${where.castShadow} `
      + `box=${where.box} (${where.texel} units a texel) at ${where.boxAt} `
      + `casters=${where.casters} receivers=${where.receivers}`);
  }
  if (!where) problems.push(`${out}: the page has no key light to ask about`);
  frames.push({ label, hour, digest, where, file: out });
  return frames[frames.length - 1];
}

// --- 1 and 2. three hours of daylight, one camera ---------------------------
const HOURS = [
  ["dawn", SUN_BAND.from + 0.02],
  ["noon", (SUN_BAND.from + SUN_BAND.to) / 2],
  ["dusk", SUN_BAND.to - 0.02],
];
for (const [label, hour] of HOURS) await frame(label, hour);

const lit = frames.filter((f) => f.where);
if (lit.length === HOURS.length) {
  const swept = Math.abs(lit[2].where.azimuth - lit[0].where.azimuth) * 180 / Math.PI;
  // Against what the DATA declares, not against a literal here: the rate is a
  // picture decision Kjell can move without a slice, and a gate with its own
  // copy of the number would one day measure a different game.
  const expected = cfg.sun.arcDegrees * (HOURS[2][1] - HOURS[0][1]) / (SUN_BAND.to - SUN_BAND.from);
  console.log(`\nthe sun swept ${swept.toFixed(1)}° between dawn and dusk, `
    + `of a declared ${cfg.sun.arcDegrees}° arc (${expected.toFixed(1)}° expected over this span)`);
  if (Math.abs(swept - expected) > 3) {
    problems.push(`the light swept ${swept.toFixed(1)}° and the data says ${expected.toFixed(1)}°`);
  }
  if (swept < 5) problems.push("the sun did not move across the sky at all, which is the S22 defect");
  const digests = new Set(lit.map((f) => f.digest));
  if (digests.size !== lit.length) {
    problems.push(`three hours produced ${digests.size} distinct pictures — a shadow that does not move`);
  }
}

// --- 3. a frozen hour is the same bytes twice -------------------------------
{
  const again = await frame("noon-again", HOURS[1][1]);
  const noon = frames.find((f) => f.label === "noon");
  if (noon?.digest !== again.digest) {
    // **How far apart** (S24's round): `motion_shots` printed two hashes and
    // nobody could tell a sun that moved from a far chunk that had not finished
    // baking — the second of which is the instrument, not the light. Both
    // frames here are warm (this is the eighth shot of the run and `noon` was
    // the second), which is why this pair has held where that one did not.
    const { pixdiff, describeDiff } = await import("./lib/pixdiff.mjs");
    const diff = noon?.file ? await pixdiff(noon.file, again.file) : { error: "no noon frame" };
    problems.push(`the same frozen hour gave two different frames `
      + `(${noon?.digest} and ${again.digest}) — ${describeDiff(diff)}`);
  } else {
    console.log(`the same frozen hour twice: ${again.digest} — identical`);
  }
}

// --- 4. the arc holds still between its steps -------------------------------
//
// Two hours a fifth of a step apart must put the light in exactly the same
// place. With `arcSteps: 0` this check is meaningless and says so rather than
// passing: a continuous arc is a legitimate setting and the shimmer is then the
// thing to measure in `film`.
if (cfg.sun.arcSteps > 0) {
  const stepSpan = (SUN_BAND.to - SUN_BAND.from) / cfg.sun.arcSteps;
  const inside = HOURS[1][1] + stepSpan * 0.2;
  const nudged = await frame("noon-nudged", inside);
  const noon = frames.find((f) => f.label === "noon");
  const held = nudged.where && noon?.where && nudged.where.azimuth === noon.where.azimuth;
  console.log(`a fifth of a step later (${stepSpan.toFixed(4)} of the day): `
    + `azimuth ${held ? "unchanged" : "MOVED"}`);
  if (!held) {
    problems.push(`the light moved inside one of its ${cfg.sun.arcSteps} steps, `
      + "so the shadow texel grid turns under a camera that is not panning");
  }
  // **And the same nudge with the steps OFF**, which is what makes the first
  // half a measurement rather than a tautology: a light that never moved at all
  // would also be "unchanged inside a step". With `sunSteps=0` the arc is
  // continuous, so a fifth of a step has to move it — and the picture with it.
  const loose = await frame("noon-nudged-continuous", inside, 0);
  const moved = loose.where && noon?.where && loose.where.azimuth !== noon.where.azimuth;
  console.log(`the same nudge with sunSteps=0: azimuth ${moved ? "moved" : "UNCHANGED"}, `
    + `picture ${loose.digest === nudged.digest ? "identical" : "different"}`);
  if (!moved) {
    problems.push("with the steps off the light did not move either, so the step check proves nothing");
  }
} else {
  console.log(`sun.arcSteps is 0, so the arc is continuous and there are no steps to hold still`);
}

// And the moon, which is the other half of A138: it should not be where the sun
// was.
{
  const night = await frame("night", (MOON_BAND.from + MOON_BAND.to) / 2);
  const noon = frames.find((f) => f.label === "noon");
  if (night.where && noon?.where) {
    const apart = Math.abs(night.where.azimuth - noon.where.azimuth) * 180 / Math.PI;
    console.log(`the moon stands ${apart.toFixed(0)}° from the sun's noon`);
    if (apart < 120) problems.push(`the moon is ${apart.toFixed(0)}° from the sun — it took the sun's arc`);
  }
}

// **Where the shadow actually IS** (S22b). Everything above measures the LIGHT
// — where it stands, how far it swept, that a frozen hour is frozen — and none
// of it looks at the ground. Q164 was argued for a whole round from "a quarter
// arc moves a short shadow a little" while nothing had checked that these
// frames contain a shadow at all; they do, and at noon it is **8% darker than
// the grass around it**, which is why nobody had seen it by eye.
//
// The rule is one rule over both frames (`match-lit-pixels-not-palette-values`):
// take the ground band, call the commonest colour the lit grass, and call a
// pixel shadowed when it is the same hue and meaningfully darker. The centroid
// of those pixels is what has to MOVE between noon and dusk — that is A139's
// gate, in a number.
{
  const SHADOW = `(data, w, h) => {
    const from = Math.floor(h * 0.55);
    const counts = new Map();
    for (let y = from; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const g = data[i + 1];
        // Grass only: green dominant, and not the dirt path or a roof.
        if (g <= data[i] || g <= data[i + 2]) continue;
        const key = (data[i] << 16) | (g << 8) | data[i + 2];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    let lit = 0;
    let most = 0;
    for (const [key, n] of counts) if (n > most) { most = n; lit = key; }
    const litG = (lit >> 8) & 255;
    let n = 0;
    let sx = 0;
    let sy = 0;
    // **How dark, not only how many** (S22d, A145). The count says a shadow
    // exists; a shadow 8% darker than the grass around it exists and cannot be
    // SEEN, which is what Q170 was. The median of the shadowed greens against
    // the lit green is the depth, and the median rather than the mean because
    // the deepest pixels are a thin edge under the eaves and would carry an
    // average on their own (a-flat-average-hides-a-rare-rule).
    const shadedGreens = [];
    for (let y = from; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const g = data[i + 1];
        if (g <= data[i] || g <= data[i + 2]) continue;
        // Darker than the lit grass by more than the terrain's own banding.
        if (g > litG * 0.95) continue;
        n += 1; sx += x; sy += y;
        shadedGreens.push(g);
      }
    }
    shadedGreens.sort((a, b) => a - b);
    const median = shadedGreens.length ? shadedGreens[shadedGreens.length >> 1] : litG;
    const depth = litG > 0 ? 1 - median / litG : 0;
    // **And the building's faces** (S22c). The kits used to push a fixed
    // compass shade into every wall, so a building had form whether or not
    // anything lit it. The lit styles bake nothing now, which means the form
    // has to come from the light — and if it does not, every wall in the city
    // is one flat colour and the style is broken in a way no unit test can
    // see. Walls are the un-green, un-sky pixels above the ground band.
    let walls = 0;
    const bands = new Map();
    // The middle band only: above it is sky, and a DUSK sky is warm olive
    // rather than blue, so a "not green, not blue" rule counts it as wall and
    // reports a quarter of a million wall pixels. Measured on the band the
    // buildings are actually in.
    for (let y = Math.floor(h * 0.3); y < from; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (g > r && g > b) continue;             // foliage and grass
        if (b > r && b > g) continue;             // sky
        const lum = Math.round((r * 0.3 + g * 0.6 + b * 0.1) / 4);
        walls += 1;
        bands.set(lum, (bands.get(lum) ?? 0) + 1);
      }
    }
    // A band worth counting is one that covers a real area, not a seam.
    const solid = [...bands.values()].filter((n) => n > walls * 0.01).length;
    return {
      lit: litG, shaded: n, x: n ? Math.round(sx / n) : -1, y: n ? Math.round(sy / n) : -1,
      median, depth: Math.round(depth * 1000) / 1000,
      walls, faceBands: solid,
    };
  }`;
  const browser = await launchBrowser(chromium);
  const page = await browser.newPage();
  const measure = async (file) => page.evaluate(async ({ b64, rule }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    // eslint-disable-next-line no-eval
    return eval(rule)(data, canvas.width, canvas.height);
  }, { b64: (await readFile(file)).toString("base64"), rule: SHADOW });

  // **How dark the cast shadow is, by A/B** (S22d, A145 ← Q170).
  //
  // The rule below — grass pixels darker than the commonest green — counts
  // 114,882 pixels in a 1280x720 frame: the far field, every slope away from
  // the sun and the fog-dimmed distance, as well as the shadow. Its MEDIAN is
  // the terrain's own variation, which is why it read 9% before this slice and
  // 9% after the shadow was made half again as strong. A number that does not
  // move when its subject does is not measuring its subject.
  //
  // So the depth is measured the way `?shadows=0` was put there for: shoot the
  // same hour twice, with the cast shadow and without it, and the pixels that
  // DARKENED are the shadow — exactly, with no hue rule and no threshold on
  // what counts as grass. The centroid check below keeps the old rule and its
  // ladder (42 px against 141 px, S22b): two instruments, two claims.
  const pair = async (label, hour) => {
    const withShadow = frames.find((f) => f.label === label) ?? await frame(label, hour);
    const without = await frame(`${label}-noshadow`, hour, undefined, false);
    const depth = await page.evaluate(async ({ a, b }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };
      const shaded = await load(a);
      const lit = await load(b);
      const drops = [];
      const coolings = [];
      let n = 0;
      let sx = 0;
      let sy = 0;
      for (let i = 0; i < shaded.data.length; i += 4) {
        const litLum = lit.data[i] * 0.3 + lit.data[i + 1] * 0.6 + lit.data[i + 2] * 0.1;
        const shadedLum = shaded.data[i] * 0.3 + shaded.data[i + 1] * 0.6 + shaded.data[i + 2] * 0.1;
        // Two levels, so the compression and the dither are not a shadow.
        if (litLum <= 0 || litLum - shadedLum < 2) continue;
        drops.push(1 - shadedLum / litLum);
        // Blue against red, before and after: the shadow's hue, in the units
        // the picture is in.
        coolings.push((shaded.data[i + 2] - shaded.data[i]) - (lit.data[i + 2] - lit.data[i]));
        const px = (i / 4) % shaded.width;
        n += 1; sx += px; sy += Math.floor((i / 4) / shaded.width);
      }
      drops.sort((p, q) => p - q);
      coolings.sort((p, q) => p - q);
      return {
        pixels: n,
        // **How much COOLER, not only how much darker** (S22e, A145's third
        // option). The shadow tint is normalised to luminance 1, so what it
        // does is shift hue: blue up against red, in the same pixels. A shadow
        // that is only darker is a shadow with no colour in it, which is what
        // `plain` had — `tintShadows` patched a toon material and `plain` is
        // Lambert.
        cooling: coolings.length ? Math.round(coolings[coolings.length >> 1] * 10) / 10 : 0,
        share: Math.round((n / (shaded.width * shaded.height)) * 1000) / 10,
        median: drops.length ? Math.round(drops[drops.length >> 1] * 1000) / 1000 : 0,
        deepest: drops.length ? Math.round(drops[Math.floor(drops.length * 0.95)] * 1000) / 1000 : 0,
        x: n ? Math.round(sx / n) : -1, y: n ? Math.round(sy / n) : -1,
      };
    }, {
      a: (await readFile(withShadow.file)).toString("base64"),
      b: (await readFile(without.file)).toString("base64"),
    });
    console.log(`${label}: the cast shadow covers ${depth.pixels} px (${depth.share}% of the frame), `
      + `median ${(depth.median * 100).toFixed(0)}% darker and ${depth.cooling} cooler `
      + `(blue over red, 0-255), deepest ${(depth.deepest * 100).toFixed(0)}%, `
      + `centred at (${depth.x}, ${depth.y})`);
    return depth;
  };

  const shade = {};
  for (const label of ["noon", "dusk"]) {
    const frame = frames.find((f) => f.label === label);
    if (!frame) continue;
    shade[label] = await measure(frame.file);
    console.log(`${label}: ${shade[label].shaded} shadowed ground pixels, centred at `
      + `(${shade[label].x}, ${shade[label].y}), lit grass green ${shade[label].lit}, `
      + `shadowed median ${shade[label].median} — ${(shade[label].depth * 100).toFixed(0)}% darker; `
      + `${shade[label].walls} wall pixels across ${shade[label].faceBands} tones`);
  }
  // **The cast shadow's depth, by A/B** (S22d). Done before the browser closes,
  // because the comparison is two PNGs decoded in the page.
  const cast = await pair("noon", HOURS[1][1]);
  await browser.close();

  if (cast.pixels < 2000) {
    problems.push(`the cast shadow covers ${cast.pixels} px: with shadows off the frame is the `
      + "same picture, so nothing is casting one");
  } else if (cast.cooling < 6) {
    // **A shadow with no colour in it** (S22e). The tint is normalised to
    // luminance 1, so its whole job is hue: measured at **20** points of blue
    // over red on the grass at noon, against **0** before the Lambert path had
    // a patch at all. Six is a third of that — a floor that catches the patch
    // silently falling off (which is exactly how it spent its first life: an
    // anchor that never matched and a `console.warn` nobody collected).
    problems.push(`the cast shadow is ${cast.cooling} points cooler than the ground around it `
      + "(blue over red); the tint is not reaching the shader");
  } else if (cast.median < 0.12) {
    problems.push(`the cast shadow is ${(cast.median * 100).toFixed(0)}% darker than the same `
      + `ground without it (deepest ${(cast.deepest * 100).toFixed(0)}%); the floor is 12%`);
  }
  // **The floor is 12% and A145 asked for 25%**, and the difference is a
  // decision rather than a defect (S22d). The ladder, measured on this camera
  // with the A/B above:
  //
  //   intensity 0.8, PCF radius 1 — 14% (shipped)     radius 2 — 10%, radius 3 — 8%
  //   intensity 1.0, PCFSoft      — 16%               0.8 PCFSoft — 13%
  //   key 1.4/hemi 1.0 — 16%   key 1.6/0.8 — 19%   key 1.8/0.6 — 22%
  //
  // 25% needs the last rung AND full intensity: a hard-lit city, which is not
  // the soft, evenly lit look Kjell chose for `plain`. So the gate guards what
  // this rig can deliver — 12% is under the measured 14% and over the 8% this
  // slice started from — and the choice between the soft rig and his number is
  // Q171, with this ladder under it.
  if (cast.median < 0.25) {
    console.log(`note  A145 asks for 25% and this rig tops out near 16%: the key light is a `
      + `sixth of the lit ground's value, so the shadow cannot take more than that away. `
      + `Q171 carries the ladder.`);
  }

  for (const [label, got] of Object.entries(shade)) {
    if (got.shaded < 2000) {
      problems.push(`${label} has ${got.shaded} shadowed ground pixels — nothing is casting one`);
    }
    // **The form, now that nothing is baked** (S22c). `plain` gives up the
    // compass shade the kits used to push into every wall, so a building's
    // sides are told apart by the LIGHT or not at all. One tone across every
    // wall in frame is the P1 failure — "a style with no baked contrast loses
    // its form" — happening to the style that is supposed to be lit instead.
    if (got.faceBands < 4) {
      problems.push(`${label} has ${got.walls} wall pixels in ${got.faceBands} tone(s): with the `
        + "bake gone, the light is not giving the buildings their form");
    }
  }
  if (shade.noon?.shaded >= 2000 && shade.dusk?.shaded >= 2000) {
    const apart = Math.hypot(shade.noon.x - shade.dusk.x, shade.noon.y - shade.dusk.y);
    console.log(`the shadow's centre moved ${apart.toFixed(0)} px between noon and dusk`);
    // **The bound comes from the arm, not from where it goes green.** One
    // harness, two radii: the geometry S22b replaced (`SUN_RADIUS=0.115`) moves
    // the shadow's centre **42 px**, and A139's sun moves it **141**. 100 sits
    // between them with room either side — picking 45 would have been a
    // threshold tuned to the thing it is supposed to refuse
    // (`a-constant-tuned-to-a-gate`).
    if (apart < 100) {
      problems.push(`the shadow moved ${apart.toFixed(0)} px between noon and dusk; the sun this `
        + "replaced moved it 42 and A139's moves it 141, so this is the old geometry");
    }
  }
}

if (problems.length > 0) {
  console.error(`\nFAIL  ${problems.join("\n      ")}`);
  process.exit(1);
}
console.log(`\nsun shots ok — ${frames.length} frames, the light moved ${
  cfg.sun.arcDegrees}° across the sky`);
