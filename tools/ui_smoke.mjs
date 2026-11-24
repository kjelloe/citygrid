// The N4 gate.
//
// "UI acceptance passes: every toolbar button does what it claims, hit-tested;
// every overlay renders in one pass and is readable in a screenshot diff."
//
// So, three questions, each answered by driving the real page:
//
//   1. Does every button do what its label says? Clicked by coordinate, not by
//      calling the handler — a button under another element, or one too small
//      to hit on a phone, passes an API test and fails a person.
//   2. Does each of the thirteen overlays render, in a bounded number of draw
//      calls that does not depend on which overlay it is?
//   3. Is each overlay actually DIFFERENT on screen? An overlay that renders a
//      plausible picture of the wrong field is the failure mode that matters,
//      and the cheap half of catching it is noticing two overlays that produce
//      an identical image.

import { chromium } from "playwright";
import { makeStatic } from "../server/static.js";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { settle } from "./lib/settle.mjs";
import { createHash } from "node:crypto";
import { SWEEP } from "../client/debug/perf-sweep.js";
import { OVERLAY_CHOICES } from "../client/ui/overlays.js";
import { launchBrowser, started, waitForCity} from "./lib/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function serve() {
  return createServer(makeStatic());
}

const problems = [];
const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) problems.push(`${name}${detail ? ` — ${detail}` : ""}`);
}

/** Build a city worth looking at: roads, all three zones, utilities, and
 * enough ticks that pollution, crime and land value are not all zero. An
 * overlay sweep over an empty map proves only that grey renders. */
async function buildCity(page) {
  return page.evaluate(async () => {
    const { state, renderer } = globalThis.CITY;
    const c = await import("/engine/commands.js");
    // Through the SEAM (W2): the reducer is on the other side of it and
    // `CITY.state` is a mirror, so a command applied here would change a copy.
    // The money is `?funds=` in the URL for the same reason.
    const apply = (unused, command) => globalThis.CITY.apply(command);
    globalThis.CITY.pause();

    let row = -1;
    for (let y = 12; y < state.height - 10 && row < 0; y += 1) {
      let clear = true;
      for (let x = 8; x < 34; x += 1) {
        for (let dy = -6; dy <= 6; dy += 1) {
          const i = (y + dy) * state.width + x;
          if (state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4) clear = false;
        }
      }
      if (clear) row = y;
    }
    if (row < 0) return { reason: "no dry ground on this map" };

    const W = state.width;
    await apply(state, { type: c.CMD_PLACE_ROAD, actor: 1, runs: [row * W + 8, 26] });
    await apply(state, { type: c.CMD_PLACE_ROAD, actor: 1, runs: [(row + 4) * W + 8, 26] });
    const band = (y0, y1, zone) => {
      const runs = [];
      for (let y = y0; y <= y1; y += 1) runs.push(y * W + 8, 26);
      return apply(state, { type: c.CMD_PAINT_ZONE, actor: 1, runs, zone });
    };
    await band(row + 1, row + 3, 1);      // residential between the two roads
    await band(row - 3, row - 1, 2);      // commercial above
    await band(row + 5, row + 6, 3);      // industry below, so pollution has a source

    await apply(state, { type: c.CMD_PLACE_BUILDING, actor: 1, def: "coalPlant", x: 11, y: row - 6 });
    // ON the spine, not near it. The pump is 1x1; at x=21 with the pipe at
    // x=23 it was two tiles short of its own network, so the water side had no
    // source at all and nothing could develop. The coal plant is 3x3 and
    // reached its spine by accident of size, which is what made the failure
    // look like a power problem when it was a water one.
    await apply(state, { type: c.CMD_PLACE_BUILDING, actor: 1, def: "groundwaterPump", x: 23, y: row - 6 });
    // Both networks down BOTH spines. supplyReach is 4 and a lot needs power
    // AND water within that, so running the wire at x=10 and the pipe at x=20
    // left no tile in reach of both and nothing could ever develop — the city
    // stayed at two buildings and the overlay sweep photographed an empty map.
    const wire = [];
    const pipe = [];
    for (const spine of [13, 23]) {
      for (let y = (spine === 13 ? row - 3 : row - 5); y <= row + 7; y += 1) {
        wire.push(y * W + spine, 1);
        pipe.push(y * W + spine, 1);
      }
    }
    // Join the two spines, or each network is TWO components: one holding the
    // plant and no water, one holding the pump and no power, and not a single
    // lot in the city sees both. The engine says so plainly — `state.supply`
    // reported components: 2, served: 1, starved: 1 — which is worth reading
    // before blaming the reach.
    for (let x = 13; x <= 23; x += 1) {
      wire.push((row - 3) * W + x, 1);
      pipe.push((row - 3) * W + x, 1);
    }
    await apply(state, { type: c.CMD_PLACE_WIRE, actor: 1, runs: wire });
    await apply(state, { type: c.CMD_PLACE_PIPE, actor: 1, runs: pipe });

    // One message for four hundred ticks (W2).
    await globalThis.CITY.tick(400);
    renderer.worldChanged();

    const { focusOn } = await import("/client/render/camera.js");
    focusOn(renderer.view, 20, row + 1);
    renderer.view.span = 34;

    // What the overlays have to work with. If these are all zero the sweep
    // below is measuring nothing and should say so.
    let pollution = 0;
    let crime = 0;
    let powered = 0;
    let watered = 0;
    for (let i = 0; i < state.tiles.terrain.length; i += 1) {
      if (state.tiles.pollution[i] > 0) pollution += 1;
      if (state.tiles.crime[i] > 0) crime += 1;
      if (state.tiles.flags[i] & 1) powered += 1;
      if (state.tiles.flags[i] & 2) watered += 1;
    }
    return { row, buildings: state.buildings.length, population: state.population, pollution, crime, powered, watered };
  });
}

const server = serve();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const browser = await launchBrowser(chromium);
/** Waits until the renderer is drawing the same number of things twice running.
 *
 * `settle()` waits for the SIMULATION — commands posted and unanswered — and
 * turning an overlay on posts nothing. What it starts is a rebake: the chunk
 * baker runs one phase a frame, `territory` changes every chunk's hash, and the
 * chunks come back one at a time. A draw-call count read in the middle of that
 * is a count of a city with a chunk missing, which is how the territory overlay
 * came to report ONE FEWER draw call than the frame with no overlay at all.
 *
 * Not a sleep: it returns as soon as two consecutive samples agree, and throws
 * if the renderer never stops moving — which would itself be the finding.
 */
async function drawn(page, timeout = 8000) {
  await page.evaluate(() => { delete globalThis.__lastCalls; });
  await page.waitForFunction(() => {
    const now = globalThis.CITY?.renderer?.renderer?.info?.render?.calls ?? 0;
    const was = globalThis.__lastCalls;
    globalThis.__lastCalls = now;
    return was !== undefined && was === now;
  }, undefined, { timeout, polling: 120 });
}

await mkdir(join(root, "reports", "overlays"), { recursive: true });

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`page error — ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0&funds=9000000`);
  await started(page);

  const city = await buildCity(page);
  check("the fixture city is worth photographing", !city.reason && city.buildings > 2,
    city.reason ?? `${city.buildings} buildings, pop ${city.population}, ${city.pollution} polluted, ${city.powered} powered, ${city.watered} watered`);

  // --- CG28: the arrow beside the money, after the first mouse move --------
  //
  // `topBar` compares the treasury with the HUD's remembered one, and the HUD
  // used to set that to the CURRENT treasury straight after drawing — so the
  // arrow was right for the instant of a tick and a dash from the next
  // `refresh()` on. `refresh()` runs on every tool, view and camera change, on
  // a resync, on a load, and since CG29 on every command's own answer, so what
  // a player actually saw was a dash. **No node test can see this**: the
  // baseline is `hud.js`'s own variable, and putting the old line back leaves
  // `test/hud.test.js` green (it was tried).
  const arrow = await page.evaluate(async () => {
    const read = () => document.querySelector(".hud-trend")?.textContent ?? "";
    globalThis.CITY.pause();
    // A tick that moves the money: a city this size is earning.
    await globalThis.CITY.tick(12);
    const afterTick = read();
    // Now a refresh with no tick in it — the controller calls one on every tool
    // change, which is the first thing a player does after watching a tick.
    // A tool button is identified by what it arms, not by an id.
    const road = document.querySelector('.tool[data-tool="road"]');
    road?.click();
    await new Promise((done) => setTimeout(done, 60));
    const afterTool = read();
    road?.click();
    globalThis.CITY.hud.refresh();
    const afterRefresh = read();
    return { afterTick, afterTool, afterRefresh };
  });
  check("the money's arrow points somewhere after a tick (CG28)",
    arrow.afterTick === "▲" || arrow.afterTick === "▼",
    `"${arrow.afterTick}" — a dash here means the city earned and spent exactly nothing`);
  check("and it is still pointing after a refresh that is not a tick (CG28)",
    arrow.afterTool === arrow.afterTick && arrow.afterRefresh === arrow.afterTick,
    `tick "${arrow.afterTick}" → tool "${arrow.afterTool}" → refresh "${arrow.afterRefresh}"`);

  // --- 0. the minimap and the statistics screen ----------------------------
  //
  // Both are read-only views of state, so the thing worth checking is that they
  // read the RIGHT state: a minimap of the wrong region and a graph of the
  // wrong series look exactly like a working one.
  const minimap = await page.evaluate(() => {
    const canvas = document.getElementById("minimap");
    if (!canvas) return { missing: true };
    const context = canvas.getContext("2d");
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const seen = new Set();
    let opaque = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] === 255) opaque += 1;
      seen.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
    }
    return { size: canvas.width, opaque, colours: seen.size, total: pixels.length / 4 };
  });
  check("the minimap paints every pixel of the region",
    !minimap.missing && minimap.opaque === minimap.total,
    minimap.missing ? "no minimap" : `${minimap.opaque} of ${minimap.total}`);
  check("the minimap shows more than one thing",
    !minimap.missing && minimap.colours >= 4,
    minimap.missing ? "no minimap" : `${minimap.colours} distinct colours`);

  // Clicking the minimap moves the camera THERE, not just somewhere.
  const jumped = await page.evaluate(() => {
    const canvas = document.getElementById("minimap");
    const box = canvas.getBoundingClientRect();
    const before = { x: globalThis.CITY.renderer.view.targetX, y: globalThis.CITY.renderer.view.targetZ };
    return { before, box: { x: box.left, y: box.top, w: box.width, h: box.height } };
  });
  // Aim at three quarters across and down: a spot far from where the camera
  // starts, so "did not move" and "moved to the middle" both fail.
  await page.mouse.click(jumped.box.x + jumped.box.w * 0.75, jumped.box.y + jumped.box.h * 0.75);
  const after = await page.evaluate(() => ({
    x: globalThis.CITY.renderer.view.targetX,
    y: globalThis.CITY.renderer.view.targetZ,
    width: globalThis.CITY.state.width,
  }));
  const wanted = Math.floor(after.width * 0.75);
  check("clicking the minimap moves the camera to that tile",
    Math.abs(after.x - wanted) <= 2 && Math.abs(after.y - wanted) <= 2,
    `(${jumped.before.x}, ${jumped.before.y}) → (${after.x}, ${after.y}), wanted about ${wanted}`);

  // The minimap caches its picture, so it has to be TOLD the world moved. It
  // was told only when the player built through the controller, so a city that
  // grew, burned or flooded showed the old world until the player laid a road.
  const followed = await page.evaluate(async () => {
    const { state } = globalThis.CITY;
    const { apply } = await import("/engine/reducer.js");
    const c = await import("/engine/commands.js");
    const canvas = document.getElementById("minimap");
    const shot = () => {
      const d = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 97) h = (h * 31 + d[i]) >>> 0;
      return h;
    };
    const before = shot();
    // A change the simulation could have made, followed by the tick that in the
    // real game always accompanies one.
    // Along the bottom edge, clear of the rows the undo check uses further
    // down this file — a gate that quietly paints over another gate's fixture
    // makes the second one fail for a reason that has nothing to do with it.
    const runs = [];
    for (let y = state.height - 7; y < state.height - 1; y += 1) {
      runs.push(y * state.width + 2, Math.min(30, state.width - 4));
    }
    apply(state, { type: c.CMD_PLACE_ROAD, actor: 1, runs });
    apply(state, { type: c.CMD_TICK });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { before, after: shot() };
  });
  check("the minimap follows changes the player did not make",
    followed.before !== followed.after, `${followed.before} → ${followed.after}`);

  const toggled = await page.evaluate(() => {
    document.getElementById("minimap-toggle").click();
    const hidden = document.getElementById("minimap").hidden;
    document.getElementById("minimap-toggle").click();
    return { hidden, shownAgain: !document.getElementById("minimap").hidden };
  });
  check("the minimap is optional, and comes back", toggled.hidden && toggled.shownAgain);

  // Ruling 028: a role that misdescribes is a defect. `role="img"` announces a
  // static picture, so the minimap must not be a tab stop or take keys — the
  // keyboard path to the same job is the map's own arrow-key panning, which
  // aims properly instead of jumping to the middle.
  const mapRole = await page.evaluate(() => {
    const c = document.getElementById("minimap");
    return { role: c.getAttribute("role"), tabIndex: c.tabIndex, label: c.getAttribute("aria-label") };
  });
  check("the minimap describes itself honestly",
    mapRole.role === "img" && mapRole.tabIndex < 0 && (mapRole.label ?? "").length > 10,
    JSON.stringify(mapRole));

  await page.click("#statistics");
  await page.waitForSelector("dialog.stats[open]", { timeout: 10000 });
  const stats = await page.evaluate(async () => {
    const { SERIES } = await import("/client/ui/statistics-model.js");
    const rows = [...document.querySelectorAll(".stat")];
    return {
      rows: rows.length,
      series: SERIES.length,
      fields: rows.map((r) => r.dataset.field),
      // §30: every statistic carries a plain-language interpretation, and
      // every chart carries the same sentence as its text alternative.
      explained: rows.filter((r) => (r.querySelector(".stat-about")?.textContent ?? "").length > 40).length,
      labelled: rows.filter((r) => (r.querySelector("svg")?.getAttribute("aria-label") ?? "").length > 10).length,
      keys: rows.filter((r) => /stat\.|\bverdict\b/.test(r.textContent ?? "")).length,
      atTop: document.querySelector(".stats-body")?.scrollTop ?? 0,
    };
  });
  check("every series has a row on the statistics screen",
    stats.rows === stats.series, `${stats.rows} of ${stats.series}`);
  check("every statistic carries a plain-language explanation",
    stats.explained === stats.rows, `${stats.explained} of ${stats.rows}`);
  check("every chart carries a text alternative",
    stats.labelled === stats.rows, `${stats.labelled} of ${stats.rows}`);
  check("no statistic is showing a raw i18n key", stats.keys === 0);
  check("the statistics screen opens at the top", stats.atTop === 0, `scrollTop ${stats.atTop}`);

  // --- CG45 and CG46: the sentence has to be true of THIS city ---------------
  //
  // Every verdict ended "over the last 12 months", because the view
  // interpolated the constant `WINDOW` while `changeOver` starts at
  // `samples[max(0, length - 13)]` — so a three-month-old city was compared
  // over two months and told "12". And a window that STARTS at zero reports a
  // change of 0 (integer division cannot say infinity), which the noise floor
  // turns into "Steady": a city that grew from nothing to 1,400 residents read
  // **"Steady over the last 12 months."**
  //
  // Read off the screen, in the language the player is reading, and compared
  // with the number of samples the city actually has.
  const said = await page.evaluate(async () => {
    const { statistics } = await import("/client/ui/statistics-model.js");
    const city = globalThis.CITY;
    const rows = statistics(city.state);
    const months = Math.min(12, (city.state.history?.samples?.length ?? 0) - 1);
    return {
      months,
      samples: city.state.history?.samples?.length ?? 0,
      sentences: [...document.querySelectorAll(".stat-verdict")].map((p) => p.textContent?.trim() ?? ""),
      readings: rows.map((r) => ({ key: r.reading.verdictKey, months: r.reading.months })),
    };
  });
  // Nothing may claim more months than the city has lived.
  const overclaimed = said.sentences.filter((line) => {
    const found = line.match(/(\d+)\s+month/);
    return found !== null && Number(found[1]) > said.months;
  });
  check("no verdict claims more months than the city has (CG45)",
    said.months > 0 && overclaimed.length === 0,
    `${said.samples} samples → ${said.months} months; ${overclaimed.length} overclaimed`
    + (overclaimed.length > 0 ? `: "${overclaimed[0]}"` : "")
    + `; readings ${JSON.stringify(said.readings.slice(0, 3))}`);
  // And every reading agrees with the model about the window it used, so the
  // sentence and the arrow cannot drift apart.
  check("and every reading reports the window it measured (CG45)",
    said.readings.every((r) => r.months === said.months || r.key === "stat.verdict.tooSoon"),
    JSON.stringify(said.readings));
  await page.keyboard.press("Escape");

  // **And a YOUNG city, which is the one the defect was about.** This page has
  // 34 months of history, so twelve is twelve and the row above cannot tell the
  // constant from the count. A city three months old can: it is compared over
  // two months and used to say "12".
  const young = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const youngPage = await young.newPage();
  youngPage.on("pageerror", (error) => problems.push(`young page error — ${error.message}`));
  await youngPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=32&life=0&paused=1&funds=200000`);
  await started(youngPage);
  // Three months: `TICKS_PER_MONTH` is 12 and the history samples the month as
  // it ENDS, so this is three samples and a two-month window.
  await youngPage.evaluate(async () => {
    for (let n = 0; n < 36; n += 1) await globalThis.CITY.tick(1);
  });
  await settle(youngPage);
  await youngPage.click("#statistics");
  await youngPage.waitForSelector("dialog.stats[open]", { timeout: 10000 });
  const infant = await youngPage.evaluate(async () => {
    const { statistics } = await import("/client/ui/statistics-model.js");
    const city = globalThis.CITY;
    return {
      samples: city.state.history?.samples?.length ?? 0,
      sentences: [...document.querySelectorAll(".stat-verdict")].map((p) => p.textContent?.trim() ?? ""),
      readings: statistics(city.state).map((r) => r.reading.months),
    };
  });
  const claimed = infant.sentences
    .map((line) => Number((line.match(/(\d+)\s+month/) ?? [])[1]))
    .filter((n) => Number.isFinite(n));
  check("a three-month-old city is not told about twelve months (CG45)",
    infant.samples >= 2 && infant.samples <= 5
    && claimed.every((n) => n <= infant.samples - 1)
    && infant.readings.every((m) => m === infant.samples - 1),
    `${infant.samples} samples; months claimed ${[...new Set(claimed)].join(",") || "none"}; `
    + `readings ${[...new Set(infant.readings)].join(",")}; "${infant.sentences[0] ?? ""}"`);
  await youngPage.keyboard.press("Escape");

  // **CG46 needs a city that grew out of nothing**, which the three-month city
  // above is not: every one of its samples is zero, and `to === 0` is not a
  // start. So: build a city and run it a few months, while the window still
  // reaches back to the empty months. That is a player's first year, and the
  // sentence it used to get was "Steady over the last 12 months" for a city
  // that had gone from nobody to hundreds.
  await buildCity(youngPage);
  // **Ticked to the moment, not for a guessed number of months.** The first
  // attempt ran 96 ticks after the build and arrived at 44 samples with 568
  // residents — by then the twelve-month window no longer reached back to the
  // empty months, so nothing had "started" and the row failed for the one
  // reason it is not about. This advances a month at a time until the model
  // says some series grew out of nothing, and says so if none ever does.
  const found = await youngPage.evaluate(async () => {
    const { statistics } = await import("/client/ui/statistics-model.js");
    const city = globalThis.CITY;
    for (let month = 0; month < 14; month += 1) {
      for (let n = 0; n < 12; n += 1) await city.tick(1);
      const started = statistics(city.state)
        .filter((r) => r.reading.verdictKey === "stat.verdict.started");
      if (started.length > 0) {
        return { month, started: started.map((r) => `${r.field}→${r.reading.to}`) };
      }
    }
    return { month: -1, started: [] };
  });
  await settle(youngPage);
  await youngPage.click("#statistics");
  await youngPage.waitForSelector("dialog.stats[open]", { timeout: 10000 });
  const grown = await youngPage.evaluate(async () => {
    const { statistics } = await import("/client/ui/statistics-model.js");
    const city = globalThis.CITY;
    const samples = city.state.history?.samples ?? [];
    const rows = statistics(city.state);
    return {
      samples: samples.length,
      residents: samples.length > 0 ? samples[samples.length - 1].population : 0,
      sentences: [...document.querySelectorAll(".stat-verdict")].map((p) => p.textContent?.trim() ?? ""),
      started: rows.filter((r) => r.reading.verdictKey === "stat.verdict.started")
        .map((r) => `${r.field}→${r.reading.to}`),
    };
  });
  check("a series that grew from nothing says so rather than Steady (CG46)",
    found.month >= 0 && grown.started.length > 0
    && grown.sentences.some((line) => /nothing/i.test(line)),
    `${grown.samples} samples, ${grown.residents} residents; the model said started at month `
    + `${found.month} (${found.started.join(", ") || "never"}); on screen: `
    + `${grown.started.join(", ") || "none"}; "${grown.sentences.find((l) => /nothing/i.test(l)) ?? grown.sentences[0] ?? ""}"`);
  await young.close();

  // --- 1. every toolbar button does what it claims --------------------------
  // Keyed on `data-id`, which is unique: every building shares the `building`
  // tool and is told apart by its `data-def`, so `data-tool` alone matches
  // twelve buttons.
  await page.evaluate(() => {
    const b = document.getElementById("build");
    if (b.getAttribute("aria-expanded") !== "true") b.click();
  });
  // --- CG22 and CG23: the popover a player cannot reach the end of ----------
  //
  // **It is one row of 28 buildings, 3,270 px wide, in a panel 1,254 px wide**
  // (fastengine's review, at this very viewport). Ten are in view at 1280 px
  // and the ferry terminal, the rail station, the airport, the city hall and
  // the stadium are past the fold — reachable with Shift and a wheel, or a
  // scroll bar that is 0 px wide at 520 px and below, and nothing says so.
  // A reachability sweep could not see it either: `locator.click()` scrolls
  // the thing into view first, which is exactly what a player cannot do by
  // accident. So this reads GEOMETRY.
  const popover = await page.evaluate(() => {
    const bar = document.getElementById("build-menu");
    const rect = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll("button[data-def]")];
    const outside = buttons.filter((b) => {
      const r = b.getBoundingClientRect();
      return r.right > rect.right + 1 || r.left < rect.left - 1
        || r.bottom > rect.bottom + 1 || r.top < rect.top - 1;
    });
    return {
      buttons: buttons.length,
      scrollWidth: bar.scrollWidth,
      clientWidth: bar.clientWidth,
      scrollHeight: bar.scrollHeight,
      clientHeight: bar.clientHeight,
      outside: outside.map((b) => b.dataset.def),
      viewport: window.innerWidth,
    };
  });
  check("every building in the popover is inside the popover (CG22)",
    popover.buttons > 20 && popover.outside.length === 0,
    `${popover.outside.length} of ${popover.buttons} past the edge: ${popover.outside.slice(0, 6).join(", ")}`);
  check("and the popover does not scroll sideways (CG22)",
    popover.scrollWidth <= popover.clientWidth + 1,
    `${popover.scrollWidth} wide inside ${popover.clientWidth} at a ${popover.viewport}px viewport`);

  // CG23: it opened and closed through the Build button and nothing else, so
  // Escape put the tool down and left it covering the map, the rail and the
  // advisor, and a click on the city did not close it either.
  const isOpen = () => page.evaluate(() =>
    document.getElementById("build").getAttribute("aria-expanded") === "true");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(80);
  check("Escape closes the build popover (CG23)", (await isOpen()) === false);
  await page.evaluate(() => {
    const b = document.getElementById("build");
    if (b.getAttribute("aria-expanded") !== "true") b.click();
  });
  const cityBox = await page.evaluate(() => {
    const r = document.getElementById("city").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await page.mouse.click(cityBox.x + cityBox.w * 0.5, cityBox.y + cityBox.h * 0.2);
  await page.waitForTimeout(80);
  check("and a press on the city closes it (CG23)", (await isOpen()) === false);
  await page.evaluate(() => {
    const b = document.getElementById("build");
    if (b.getAttribute("aria-expanded") !== "true") b.click();
  });

  // Both rows: the tool row and the building popover, which is open by now.
  const tools = await page.$$eval("#tools button[data-tool], #build-menu button[data-tool]", (nodes) =>
    nodes.filter((n) => n.dataset.tool).map((n) => ({
      id: n.dataset.id, tool: n.dataset.tool, def: n.dataset.def,
      // A building the seat has not earned yet is in the menu, greyed, with the
      // rank it wants where its price goes (T5, A69). It is a button that must
      // NOT arm a tool, which is the opposite of every other row here.
      locked: n.dataset.locked === "true",
      price: n.querySelector("small")?.textContent ?? "",
    })));
  check("the build menu greys what the seat has not earned",
    tools.some((t) => t.locked), "every building is unlocked at rank 0, so the check proves nothing");
  for (const { id, tool, def, locked, price } of tools) {
    // Buildings are behind the Build button now (P29): open the popover before
    // reaching for one, exactly as a player does.
    if (def) {
      await page.evaluate(() => {
        const b = document.getElementById("build");
        if (b.getAttribute("aria-expanded") !== "true") b.click();
      });
    }
    const button = page.locator(`#tools button[data-id="${id}"], #build-menu button[data-id="${id}"]`);
    const box = await button.boundingBox();
    check(`the ${id} button is big enough to hit on a phone`,
      box && box.height >= 44, box ? `${Math.round(box.width)}×${Math.round(box.height)}` : "no box");
    // Clicked by coordinate: this is a hit test, not a handler call.
    await button.click();
    if (locked) {
      const after = await page.evaluate(() => ({
        tool: globalThis.CITY.controller.tool,
        result: document.querySelector(".hud-readout")?.dataset.result ?? "",
        said: document.querySelector(".hud-readout")?.textContent ?? "",
      }));
      check(`the locked ${id} button arms nothing`, after.tool === undefined, `armed ${after.tool}`);
      check(`the locked ${id} button says why`, after.result === "locked" && after.said.length > 4,
        `${after.result}: ${after.said}`);
      check(`the locked ${id} button names the rank instead of a price`, /\d/.test(price),
        `its price line says "${price}"`);
      // And close the popover, which picking a building does on its way out.
      // Left open it covers the side rail, and the next block's click times out
      // half a screen away from anything this one touched.
      await page.evaluate(() => {
        const b = document.getElementById("build");
        if (b.getAttribute("aria-expanded") === "true") b.click();
      });
      continue;
    }
    const held = await page.evaluate(() => [globalThis.CITY.controller.tool, globalThis.CITY.controller.def]);
    check(`the ${id} button selects the ${id} tool`,
      held[0] === tool && (def === undefined || held[1] === def), `selected ${held.join("/")}`);
    const pressed = await button.getAttribute("aria-pressed");
    check(`the ${id} button reports its own state`, pressed === "true", `aria-pressed=${pressed}`);
    // Picking a building CLOSES the popover, so the button that would toggle it
    // off is no longer on screen. Escape puts the tool down instead, which is
    // the binding the controls card advertises anyway.
    if (def) await page.keyboard.press("Escape");
    else await button.click();
  }

  // --- the turn button, which is only there while a building has an axis ----
  //
  // The airport is rank-locked, so its BUTTON cannot arm the tool at rank 0 —
  // which is the check above. The control is armed through the controller here,
  // the way the keyboard does, because what is under test is the button: it has
  // to appear, it has to turn the footprint, and it has to go away again.
  const turned = await page.evaluate(() => {
    const { controller } = globalThis.CITY;
    const out = { idle: document.getElementById("turn") !== null };
    controller.setTool("building", "coalPlant");
    out.square = document.getElementById("turn") !== null;
    controller.setTool("building", "airport");
    out.shown = document.getElementById("turn") !== null;
    out.before = controller.orientation;
    return out;
  });
  check("no turn button until something can be turned",
    turned.idle === false && turned.square === false && turned.shown === true, JSON.stringify(turned));
  // Hovering over the map first, because the thing that has to survive a turn is
  // the GHOST: the footprint under the pointer, still there after it changes
  // shape. The first cut called `preview()`, which hides the ghost when no drag
  // is open, so a turn left the player with nothing under the pointer.
  await page.mouse.move(400, 300);
  const hovering = await page.evaluate(() =>
    globalThis.CITY.renderer.scene.getObjectByName("ghostArea")?.count ?? -1);
  check("a held building shows its footprint under the pointer", hovering === 24, `${hovering} tiles`);
  await page.click("#turn");
  const stillThere = await page.evaluate(() => {
    const area = globalThis.CITY.renderer.scene.getObjectByName("ghostArea");
    return { count: area?.count ?? -1, visible: area?.visible === true };
  });
  check("and the ghost survives the turn", stillThere.count === 24 && stillThere.visible,
    JSON.stringify(stillThere));
  const turnedTo = await page.evaluate(async () => {
    const { controller } = globalThis.CITY;
    const { footprintAt } = await import("/client/ui/build-model.js");
    const tiles = footprintAt(10, 10, "airport", undefined, controller.orientation);
    const w = Math.max(...tiles.map((t) => t.x)) - Math.min(...tiles.map((t) => t.x)) + 1;
    const h = Math.max(...tiles.map((t) => t.y)) - Math.min(...tiles.map((t) => t.y)) + 1;
    return { orientation: controller.orientation, w, h };
  });
  check("the turn button turns the footprint the reducer will claim",
    turnedTo.orientation !== turned.before && turnedTo.w === 4 && turnedTo.h === 6,
    `orientation ${turned.before} → ${turnedTo.orientation}, footprint ${turnedTo.w}×${turnedTo.h}`);
  await page.keyboard.press("Escape");

  // A ZONING stroke says what it will cost, on the real page (J1, A108). The
  // three zone tools carried `priceKind: null` until now, so a drag showed
  // neither its price nor the reason it was about to be refused — which stopped
  // being free the moment era 20 gave zoning a refusal (a slope a street could
  // not climb) that a player meets constantly on a hilly map.
  await page.click('#tools button[data-id="zoneResidential"]');
  await page.mouse.move(400, 300);
  await page.mouse.down();
  await page.mouse.move(460, 340, { steps: 4 });
  const quoted = await page.evaluate(() => ({
    said: document.querySelector(".hud-readout")?.textContent ?? "",
    result: document.querySelector(".hud-readout")?.dataset.result ?? "",
  }));
  await page.mouse.up();
  await page.keyboard.press("Escape");
  check("a zoning drag says what it will cost",
    /\d/.test(quoted.said) && quoted.result === "", JSON.stringify(quoted));

  const goneAfter = await page.evaluate(() => ({
    turn: document.getElementById("turn") !== null,
    tool: globalThis.CITY.controller.tool,
  }));
  check("and it leaves with the tool", goneAfter.turn === false && goneAfter.tool === undefined,
    JSON.stringify(goneAfter));

  // Undo and speed are buttons that do something other than pick a tool.
  await page.click('#tools button[data-tool="road"]');
  await page.evaluate(async () => {
    const { state } = globalThis.CITY;
    const c = await import("/engine/commands.js");
    globalThis.UNDO_ROW = 4;
    // Through the seam, and the undo below goes through it too (W2): an undo
    // applied to the mirror would leave the simulation holding the road.
    await globalThis.CITY.apply({ type: c.CMD_PLACE_ROAD, actor: 1, runs: [4 * state.width + 4, 6] });
  });
  const beforeUndo = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let n = 0;
    for (let x = 0; x < state.width; x += 1) if (state.tiles.road[4 * state.width + x] & 16) n += 1;
    return n;
  });
  await page.click("#undo");
  await settle(page);
  const afterUndo = await page.evaluate(() => {
    const { state } = globalThis.CITY;
    let n = 0;
    for (let x = 0; x < state.width; x += 1) if (state.tiles.road[4 * state.width + x] & 16) n += 1;
    return n;
  });
  check("the undo button undoes", beforeUndo > 0 && afterUndo === 0, `${beforeUndo} → ${afterUndo} tiles`);

  // --- CG32: the status line clears itself -----------------------------------
  //
  // **It was written once and never cleared or timed.** "Saved to auto" or
  // "There is no street here to stand on" stayed on screen until another
  // status happened to replace it — minutes later, or for the rest of the
  // session. A player who presses undo twice is the cheapest way to raise one:
  // undo is one deep per player, so the second press is `INVALID` and the HUD
  // says there is nothing to undo.
  await page.click("#undo");
  await settle(page);
  const raised = await page.evaluate(() =>
    document.querySelector(".hud-status")?.textContent?.trim() ?? "");
  check("pressing undo with nothing to undo says so", raised.length > 8, `"${raised}"`);
  await page.waitForTimeout(7000);
  const faded = await page.evaluate(() =>
    document.querySelector(".hud-status")?.textContent?.trim() ?? "");
  check("and the status line clears itself (CG32)", faded === "", `"${faded}" is still up`);

  const speedBefore = await page.textContent("#speed");
  await page.click("#speed");
  const speedAfter = await page.textContent("#speed");
  check("the speed button changes speed", speedBefore !== speedAfter, `${speedBefore} → ${speedAfter}`);

  // --- 2 and 3. every overlay renders, and renders differently --------------
  await page.evaluate(() => globalThis.CITY.pause());
  await page.click("#rail-overlays");
  const overlayNames = await page.$$eval(".hud-overlays button", (nodes) =>
    nodes.map((n) => n.dataset.overlay).filter((n) => n !== "auto"));
  // The LIST comes from the model, not a literal here and not a count either: a
  // gate with its own copy of a number will one day measure a different game,
  // and a gate that compares two LENGTHS cannot say which of the two is wrong.
  // X3b added `territory`, which is a choice the player has and deliberately
  // not a row in `OVERLAYS` — it colours buildings by owner instead of banding
  // every tile — so the count went 13 against 14 and the gate's message could
  // only say so. `OVERLAY_CHOICES` is the one list both the rail and this read.
  const missing = OVERLAY_CHOICES.filter((name) => !overlayNames.includes(name));
  const extra = overlayNames.filter((name) => !OVERLAY_CHOICES.includes(name));
  check("every overlay the model offers has a button, and no button offers more",
    missing.length === 0 && extra.length === 0,
    `${overlayNames.length} buttons for ${OVERLAY_CHOICES.length} choices`
    + `${missing.length > 0 ? `; no button for ${missing.join(", ")}` : ""}`
    + `${extra.length > 0 ? `; a button for ${extra.join(", ")}` : ""}`);

  // "Auto" is selected by default (P29), so the baseline has to switch it off —
  // otherwise the no-overlay frame is not a no-overlay frame.
  await page.evaluate(() => {
    const auto = document.querySelector('.hud-overlays button[data-overlay="auto"]');
    if (auto?.getAttribute("aria-pressed") === "true") auto.click();
  });
  await page.waitForTimeout(140);

  const shots = new Map();
  let baselineCalls = 0;
  for (const name of ["", ...overlayNames]) {
    if (name) await page.click(`.hud-overlays button[data-overlay="${name}"]`);
    await page.waitForTimeout(140);
    await drawn(page);
    const stats = await page.evaluate(() => ({
      calls: globalThis.CITY.renderer.renderer.info.render.calls,
      triangles: globalThis.CITY.renderer.renderer.info.render.triangles,
      active: globalThis.CITY.overlay,
    }));
    const shot = await page.locator("#city").screenshot();
    const digest = createHash("sha1").update(shot).digest("hex");

    if (!name) {
      baselineCalls = stats.calls;
    } else {
      check(`the ${name} overlay is the one showing`, stats.active === name, `active=${stats.active}`);
      // One pass: the overlay adds a bounded, constant number of draw calls —
      // the tint plus three mark pools — whichever overlay it is. A per-tile
      // or per-band mesh would show up here as a number that grows.
      // One pass, as a MAGNITUDE. The claim is that an overlay costs a bounded,
      // constant number of draw calls whichever one it is — a per-tile or
      // per-band mesh would show up as a number that grows — and `>= 0` read
      // that claim as a cost, which it never was: an overlay that turned a pass
      // OFF would have satisfied the old bound by failing it.
      //
      // `territory` read −1 before `drawn()` was added above, and reads **0**
      // with it: the −1 was a frame counted while the rebake was still one
      // chunk behind, not a pass the overlay removes. Measured 2026-10-08,
      // era 29, all fourteen between 0 and 3.
      const added = stats.calls - baselineCalls;
      check(`the ${name} overlay renders in one pass`, Math.abs(added) <= 4,
        `${added} draw calls against the no-overlay frame`);
      await writeFile(join(root, "reports", "overlays", `${name}.png`), shot);
      shots.set(name, digest);
      await page.click(`.hud-overlays button[data-overlay="${name}"]`);  // off
    }
  }

  // Readable in a diff: no two overlays may produce the same image.
  const byDigest = new Map();
  for (const [name, digest] of shots) {
    if (byDigest.has(digest)) problems.push(`${name} renders identically to ${byDigest.get(digest)}`);
    byDigest.set(digest, name);
  }
  check("no two overlays render the same picture", byDigest.size === shots.size,
    `${shots.size} overlays, ${byDigest.size} distinct images`);

  // --- CG33: the wash follows the city, not the last build -------------------
  //
  // The overlay is a byte plane uploaded when it changes (ruling 041), and it
  // was refilled **only when a terrain chunk had been rebuilt** — which only
  // this seat's own build, undo or load does. So a month's patch (pollution
  // spreading, crime following desirability, traffic filling and emptying, a
  // plant burning down) or another seat's road left the wash saying what it
  // said at the last build, while the MARKS beside it are `bandAt` every
  // frame. A screenshot cannot tell the two apart — the buildings move under
  // the wash as well — so the plane's own bytes are what is read, through
  // `overlaySignature()`.
  // Chosen through its own button, like a player: the overlay is the HUD's and
  // `CITY.overlay` is a getter, not a setter.
  // **Traffic, not pollution.** The first cut showed the pollution overlay and
  // failed with the plane unchanged — and the instrument said why: in this
  // city's 24 ticks the pollution layer does not move at all (1150 → 1150)
  // while traffic does (645 → 599). The subject has to be something the month
  // actually changes, or the row measures the wrong stillness.
  await page.click('.hud-overlays button[data-overlay="traffic"]');
  const washed = await page.evaluate(async () => {
    const { fillOverlayPlane } = await import("/client/render/overlay-texture.js");
    const city = globalThis.CITY;
    // **What the city says now**, computed the same way the renderer computes
    // it, so the claim is "the wash is current" rather than "the wash moved".
    // The sums alone cannot carry the claim: traffic fell 645 → 599 across the
    // whole map and left every tile in the SAME BAND, so a signature that did
    // not move was honest. A band is coarse on purpose.
    const expectation = () => {
      const plane = new Uint8Array(city.state.width * city.state.height);
      fillOverlayPlane(plane, city.state, city.overlay);
      let sum = 0;
      for (let n = 0; n < plane.length; n += 1) sum = (sum + plane[n] * (n + 1)) % 2147483647;
      return sum;
    };
    await new Promise((r) => requestAnimationFrame(r));
    const before = {
      drawn: city.renderer.overlaySignature(), says: expectation(),
      tick: city.state.tick, showing: city.overlay,
    };
    // Ticks only: no build, no undo, no load — nothing that rebuilds a chunk,
    // which is the only thing that used to refill the plane.
    for (let n = 0; n < 60; n += 1) await city.tick(1);
    await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));
    return {
      before,
      after: {
        drawn: city.renderer.overlaySignature(), says: expectation(), tick: city.state.tick,
      },
    };
  });
  check("the overlay's wash says what the city says now (CG33)",
    washed.before.showing === "traffic"
    && washed.after.says !== washed.before.says
    && washed.after.drawn === washed.after.says,
    `tick ${washed.before.tick} → ${washed.after.tick}; the city says `
    + `${washed.before.says} → ${washed.after.says}, the wash draws `
    + `${washed.before.drawn} → ${washed.after.drawn}`);

  // --- the inspector --------------------------------------------------------
  await page.evaluate(() => globalThis.CITY.controller.setTool(undefined));
  const centre = await page.evaluate(() => {
    const canvas = document.getElementById("city");
    return { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
  });
  // **Over a building, not over grass.** The click below is a real tap at the
  // canvas centre, so the camera has to be standing somewhere worth tapping:
  // the overlay block above leaves it wherever it finished, and the first cut
  // of the CG41 row bulldozed tile 48,47 — grass at the map's edge — where
  // nothing changed and the card was right not to move.
  const aimed = await page.evaluate(async () => {
    const { focusOn, applyZoom } = await import("/client/render/camera.js");
    const city = globalThis.CITY;
    const building = city.state.buildings.find((b) => b.def === "res" || b.w === 1) ?? city.state.buildings[0];
    if (!building) return { why: "the city has no buildings" };
    const view = city.renderer.view;
    view.span = 14;
    applyZoom(view, view.aspect);
    focusOn(view, building.x + building.w / 2, building.y + building.h / 2);
    return { x: building.x, y: building.y, def: building.def };
  });
  await settle(page);
  await page.mouse.click(centre.x, centre.y);
  const inspectorShown = await page.evaluate(() => {
    const node = document.querySelector(".hud-inspector");
    return { hidden: node.hidden, text: node.textContent.slice(0, 80) };
  });
  check("tapping with no tool opens the inspector", !inspectorShown.hidden,
    `${aimed.why ?? `aimed at ${aimed.def} ${aimed.x},${aimed.y}`}: ${inspectorShown.text}`);

  // **And the card follows the city** (CG41). It was built once, on the tap,
  // and nothing redrew it — not a tick, not a build or a bulldoze on that very
  // tile, so a demolished building went on being described until the next tap.
  // The tile under the card is bulldozed through the SEAM here, which is the
  // case the audit names and the one a player meets: they tap a house to read
  // it, then clear it.
  // The HEADING is the claim: "Groundwater pump — 23, 36" must become
  // "Ground — 23, 36". Comparing the whole card would pass on any row moving,
  // and comparing a row's words would depend on the language.
  const cardBefore = await page.evaluate(() =>
    document.querySelector(".hud-inspector h2")?.textContent?.trim() ?? "");
  // **The card says which tile it is about** — "House — 32, 28" — so the
  // bulldozer is aimed at its own subject rather than at a guess. (The
  // controller does not expose `ui`, and a probe that assumed it does threw.)
  const razed = await page.evaluate(async () => {
    const c = await import("/engine/commands.js");
    const city = globalThis.CITY;
    const heading = document.querySelector(".hud-inspector h2")?.textContent ?? "";
    const found = heading.match(/(\d+),\s*(\d+)\s*$/);
    if (!found) return { result: "no heading", heading };
    const tile = { x: Number(found[1]), y: Number(found[2]) };
    const index = tile.y * city.state.width + tile.x;
    const outcome = await city.apply({ type: c.CMD_BULLDOZE, actor: 1, runs: [index, 1] });
    return { result: outcome.result, tile, heading };
  });
  await settle(page);
  await page.waitForTimeout(150);
  const cardAfter = await page.evaluate(() =>
    document.querySelector(".hud-inspector h2")?.textContent?.trim() ?? "");
  check("and the inspector card follows the city it describes (CG41)",
    razed.result === "ok" && cardBefore.length > 0 && cardAfter !== cardBefore,
    `bulldoze ${razed.result} at ${razed.tile?.x},${razed.tile?.y}: "${cardBefore.slice(0, 60)}" -> "${cardAfter.slice(0, 60)}"`);

  // --- the quality tier (slice V2, ruling 040) ------------------------------
  //
  // Hit-tested, not asserted on the DOM: the row is only real if clicking it
  // moves the renderer. A settings row that stores a preference nothing reads
  // is the exact failure ruling 026 exists for, and the reducedEffects string
  // it replaces sat in the catalogue for four slices doing precisely that.
  // --- the loan, driven through its own control (L1) -------------------------
  //
  // `CMD_TAKE_LOAN` had a constant and no handler since the first commit, and
  // the lesson of N11 is that a command nobody can send is a feature nobody
  // has: this drives the drawer's own `<select>` and reads the city back.
  {
    await page.click("#rail-budget");
    const borrowed = await page.evaluate(async () => {
      const seat = 1;
      const purse = () => globalThis.CITY.state.players.find((p) => p.seat === seat);
      const select = document.getElementById("loan-borrow");
      if (!select) return { reason: "no borrow control" };
      const options = [...select.options].filter((o) => o.value !== "");
      if (options.length === 0) return { reason: "the borrow control offers nothing" };
      const before = { treasury: purse().treasury, debt: purse().debt ?? 0 };
      select.value = options[options.length - 1].value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      while (globalThis.CITY.pending > 0) await new Promise((r) => setTimeout(r, 4));
      const after = { treasury: purse().treasury, debt: purse().debt ?? 0 };

      // And back: a debt you cannot pay down is a trap, so the drawer has the
      // other half of it.
      const repay = document.getElementById("loan-repay");
      const repayOptions = [...repay.options].filter((o) => o.value !== "");
      let repaid;
      if (repayOptions.length > 0) {
        repay.value = repayOptions[repayOptions.length - 1].value;
        repay.dispatchEvent(new Event("change", { bubbles: true }));
        while (globalThis.CITY.pending > 0) await new Promise((r) => setTimeout(r, 4));
        repaid = { treasury: purse().treasury, debt: purse().debt ?? 0 };
      }
      return { before, after, repaid, asked: Number(options[options.length - 1].value) };
    });
    check("the budget drawer can borrow, and the city is told",
      borrowed.after && borrowed.after.debt === borrowed.asked
        && borrowed.after.treasury === borrowed.before.treasury + borrowed.asked,
      borrowed.reason ?? `debt ${borrowed.before.debt} → ${borrowed.after.debt}, `
        + `treasury ${borrowed.before.treasury} → ${borrowed.after.treasury}`);
    check("and it can pay the loan back",
      borrowed.repaid !== undefined && borrowed.repaid.debt === 0,
      borrowed.repaid ? `debt ${borrowed.after?.debt} → ${borrowed.repaid.debt}` : "no repay step offered");
  }

  // --- the funding levels, driven through their own controls -----------------
  //
  // **Five `<select>`s no gate had ever changed** (the control census,
  // 2026-11-19). `CMD_SET_FUNDING` has its own tests in the suite and the
  // budget drawer has offered a Lean/Normal/Generous dial per service since
  // T6 — and nothing had ever turned one. That is the half of the budget a
  // player spends every game, and the half this project has learnt to distrust:
  // a control that is wired to nothing looks exactly like one that is wired
  // (ruling 026, and `an-option-the-engine-obeys-and-no-screen-offers` from the
  // other side).
  //
  // Driven through the DOM's own `change` event, as the loan above is, because
  // `select.value = x` alone fires nothing — which is the trap a hand-written
  // version of this would fall into first.
  {
    // **Opened, not toggled.** `#rail-budget` is
    // `openDrawer(openKey === key ? undefined : key)`, so a click when the
    // drawer is already open CLOSES it — and the rows below this one found
    // their selects anyway, because they dispatch `change` on the elements
    // directly rather than clicking them. The CG36 rows at the end of this
    // block do need the panel on screen, and spent two runs reading
    // `drawerHidden: true` and a 0×0 slider to learn it.
    const openBudget = async () => {
      await page.evaluate(() => {
        const button = document.getElementById("rail-budget");
        if (button?.getAttribute("aria-expanded") !== "true") button?.click();
      });
      await page.waitForTimeout(80);
    };
    await openBudget();
    const funded = await page.evaluate(async () => {
      const seat = 1;
      const city = () => globalThis.CITY.state.funding;
      const out = { turned: [], refused: [] };
      for (const select of document.querySelectorAll("select[data-service]")) {
        const service = select.dataset.service;
        const options = [...select.options].map((o) => Number(o.value)).sort((a, b) => a - b);
        const was = city()[service];
        // The lowest step that is not the current one: a change event that
        // picks the value already there changes nothing and proves nothing.
        const want = options.find((v) => v !== was) ?? options[0];
        select.value = String(want);
        select.dispatchEvent(new Event("change", { bubbles: true }));
        while (globalThis.CITY.pending > 0) await new Promise((r) => setTimeout(r, 4));
        const now = city()[service];
        (now === want ? out.turned : out.refused).push(`${service} ${was}→${now} (asked ${want})`);
      }
      out.services = Object.keys(city()).length;
      return out;
    });
    check("every funding dial in the drawer reaches the city",
      funded.refused.length === 0 && funded.turned.length === funded.services,
      `${funded.turned.length} of ${funded.services} turned`
        + (funded.refused.length > 0 ? `; refused: ${funded.refused.join(", ")}` : ""));
    const readBack = await page.evaluate(() => [...document.querySelectorAll("select[data-service]")]
      .map((s) => `${s.dataset.service}:${s.value}/${globalThis.CITY.state.funding[s.dataset.service]}`));
    check("and the drawer shows what the city now says",
      readBack.every((pair) => pair.split(":")[1].split("/")[0] === pair.split("/")[1]),
      readBack.join(" "));

    // --- CG36: the thumb the panel dragged back ------------------------------
    //
    // The range posted `setTax` on every `input` — every pointer move of a drag
    // — and then called `refresh()`, which writes the STATE's rate back into
    // the control. The command is async, so the state still held the old rate:
    // **the thumb fell back at every move**, each further move posted another
    // `setTax`, and a fast drag could pass a room's twenty commands a second.
    //
    // **Driven with the keyboard**, which is a player's other hand on this
    // control and reproduces the defect exactly: one `input` and one `change`
    // per press, so the old code posted and then wrote the city's old rate
    // back between presses. (A pointer drag across the track moved the value
    // not at all in this drawer — `7 → 7 → 7 → 7` — and a row that cannot move
    // its own subject proves nothing either way, so this drives the half that
    // does.)
    await openBudget();
    const taxStart = await page.evaluate(() => {
      const range = document.getElementById("tax");
      if (!range) return undefined;
      range.focus();
      globalThis.TAX_KEYS = [];
      range.addEventListener("keydown", (e) => globalThis.TAX_KEYS.push(
        `${e.key}${e.defaultPrevented ? " (prevented)" : ""}`), true);
      const box = range.getBoundingClientRect();
      return {
        value: Number(range.value), max: Number(range.max), city: globalThis.CITY.state.tax,
        focused: document.activeElement?.id ?? document.activeElement?.tagName,
        hiddenParent: range.offsetParent === null,
        disabled: range.disabled, tabIndex: range.tabIndex,
        box: `${Math.round(box.width)}×${Math.round(box.height)} at ${Math.round(box.x)},${Math.round(box.y)}`,
        inDrawer: range.closest(".hud-drawer") !== null,
        drawerHidden: document.querySelector(".hud-drawer")?.hidden,
      };
    });
    check("the budget drawer has a tax slider the keyboard can reach",
      taxStart !== undefined && taxStart.value === taxStart.city,
      JSON.stringify(taxStart));
    const seen = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press("ArrowRight");
      // **Read at once.** The old code posted inside `input` and called
      // `refresh()` synchronously, which wrote the city's not-yet-updated rate
      // back into the control — so the thumb was already one behind before this
      // line could run. Waiting first hid the whole defect: the answer landed,
      // a later refresh wrote the new rate, and both arms read the same number.
      seen.push(await page.evaluate(() => Number(document.getElementById("tax").value)));
      await page.waitForTimeout(120);
    }
    await settle(page);
    await page.waitForTimeout(150);
    const landed = await page.evaluate(() => ({
      thumb: Number(document.getElementById("tax").value),
      city: globalThis.CITY.state.tax,
      said: document.querySelector(".budget-rate")?.textContent?.trim() ?? "",
    }));
    // What a player feels: the number goes up and never falls back.
    const keys = await page.evaluate(() => globalThis.TAX_KEYS ?? []);
    check("the keyboard moves the tax rate at all",
      seen.every((v, i) => v === taxStart.value + i + 1),
      `from ${taxStart.value}: ${seen.join(" → ")}; focus ${taxStart.focused}; keys ${keys.join(", ")}; ${JSON.stringify(taxStart)}`);
    check("and the city charges what the control ended on",
      landed.city === landed.thumb && landed.city === taxStart.value + 5
      && landed.said.includes(String(landed.city)),
      `thumb ${landed.thumb}, city ${landed.city}, readout "${landed.said}"`);

    // **And now the drag, which is where the defect lived** (CG36). A drag is
    // `input` at 60 Hz — far faster than the seam's round trip — and the old
    // handler posted on every one of them and then called `refresh()`, which
    // wrote the city's not-yet-updated rate straight back into the control.
    //
    // Dispatched rather than dragged, and that is a deliberate exception to
    // this project's "drive the real page" rule, said out loud: a real pointer
    // drag across this range moved its value not at all (`7 → 7 → 7 → 7`), and
    // the real KEYBOARD cannot show it either — each press is one event and the
    // worker answers between presses, so both arms read the same number. An
    // `input` burst in one task is exactly what a drag delivers to this
    // handler, and it is the only form that is faster than the answer.
    const burst = await page.evaluate(() => {
      const range = document.getElementById("tax");
      const was = globalThis.CITY.state.tax;
      const from = Number(range.value);
      for (let step = 1; step <= 6; step += 1) {
        range.value = String(from + step);
        range.dispatchEvent(new Event("input", { bubbles: true }));
      }
      // `pending` is the seam's own count of posts awaiting an answer: six
      // during this burst under the old handler, none under the new one. The
      // city's own rate cannot carry this claim — it is still the old number in
      // both arms, because nothing has answered yet, which is exactly why the
      // first cut of this row passed against the defect.
      return {
        was, from, held: Number(range.value), city: globalThis.CITY.state.tax,
        posted: globalThis.CITY.pending,
      };
    });
    check("a drag leaves the thumb where the hand put it (CG36)",
      burst.held === burst.from + 6,
      `dragged ${burst.from} → ${burst.from + 6}, the control shows ${burst.held}`);
    // And the city was not asked once per move: the rate is still what it was
    // until the hand lets go.
    check("and the city is not asked once per move (CG36)",
      burst.posted === 0,
      `${burst.posted} command(s) in flight after six moves of one drag`);
    const released = await page.evaluate(async () => {
      const range = document.getElementById("tax");
      range.dispatchEvent(new Event("change", { bubbles: true }));
      while (globalThis.CITY.pending > 0) await new Promise((r) => setTimeout(r, 4));
      await new Promise((r) => setTimeout(r, 60));
      return { thumb: Number(range.value), city: globalThis.CITY.state.tax };
    });
    check("and letting go posts it once (CG36)",
      released.city === burst.held && released.thumb === burst.held,
      `thumb ${released.thumb}, city ${released.city}, expected ${burst.held}`);
  }

  await page.click("#settings");
  await page.waitForSelector("dialog.settings[open]");
  // The hour (slice E6). A setting that stores a value and never reaches the
  // renderer is the failure ruling 026 is about, and this one is three clicks
  // from a picture that looks broken if it half-arrives.
  const timeRow = await page.locator('.settings-choice[data-field="time"]').count();
  // Five since B6: day, sunset, night, the overcast hour and `auto`.
  check("the settings panel offers a time of day", timeRow === 5, `${timeRow} choices`);
  for (const hour of ["night", "sunset", "rain", "auto", "day"]) {
    await page.click(`.settings-choice[data-field="time"][data-value="${hour}"]`);
    const applied = await page.evaluate(async () => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return {
        time: globalThis.CITY.time,
        night: globalThis.CITY.renderer.night,
        stored: JSON.parse(globalThis.localStorage.getItem("citygrid.settings") ?? "{}").time,
      };
    });
    check(`choosing ${hour} reaches the renderer`, applied.time === hour && applied.stored === hour,
      JSON.stringify(applied));
    if (hour === "night") {
      // **The fade's SHAPE is proved in node**, where the clock is an argument:
      // `test/time-of-day.test.js` has "setting a preset arrives at it, over
      // about a second", that a second `set` does not restart it, that no time
      // passing moves nothing, and that a new target continues from where it
      // is. This check used to ask the PAGE for the same thing — `night`
      // strictly between 0 and 1, two animation frames after the click — and
      // under SwiftShader two frames can be most of a second, so the fade was
      // simply over and the gate failed about a thing that was right. It failed
      // identically on the parent commit, which is how that was settled (M9).
      //
      // What the page can say, and node cannot, is that the fade RUNS here at
      // all: the renderer has a clock, the frame loop feeds it, and the hour
      // arrives. So it is waited for rather than sampled.
      const arrived = await page.waitForFunction(
        () => globalThis.CITY.renderer.night >= 1, undefined, { timeout: 5000 },
      ).then(() => true).catch(() => false);
      check("the hour arrives, over a clock the page actually runs",
        arrived, `night stopped at ${await page.evaluate(() => globalThis.CITY.renderer.night)}`);
    }
  }

  // The render style (R2). Ruling 033 names `painted` as the target and nothing
  // in the interface selected it until now; a change rebuilds the renderer, so
  // this drives the row and then waits for a live one on the other side.
  const styleRow = await page.locator('.settings-choice[data-field="style"]').count();
  check("the settings panel offers a render style", styleRow === 3, `${styleRow} choices`);
  for (const look of ["pixel", "painted", "plain"]) {
    await page.click(`.settings-choice[data-field="style"][data-value="${look}"]`);
    await page.waitForFunction(
      (want) => globalThis.CITY?.style === want && globalThis.CITY.renderer?.stats?.frames >= 0,
      look, { timeout: 30000 },
    ).catch(() => {});
    const applied = await page.evaluate(() => ({
      style: globalThis.CITY?.style,
      drawn: globalThis.CITY?.renderer?.style?.name,
      stored: JSON.parse(globalThis.localStorage.getItem("citygrid.settings") ?? "{}").style,
    }));
    check(`choosing ${look} reaches the renderer`,
      applied.style === look && applied.drawn === look && applied.stored === look,
      JSON.stringify(applied));
  }

  const qualityRow = await page.locator('.settings-choice[data-field="quality"]').count();
  check("the settings panel offers a quality tier", qualityRow === 3, `${qualityRow} choices`);
  // From the DATA, not from a copy of it. Three tier budgets written into this
  // gate went stale the moment L3 facades made a street frame cost more than
  // the old High tier allowed (slice E5) — a gate that carries its own copy of
  // a number is a gate that eventually measures the wrong game.
  const tiers = JSON.parse(await readFile(new URL("../data/cityviewer.json", import.meta.url), "utf8")).tiers;
  for (const tier of ["low", "high", "medium"]) {
    const budget = tiers[tier].budget;
    await page.click(`.settings-choice[data-field="quality"][data-value="${tier}"]`);
    const applied = await page.evaluate(async () => {
      globalThis.CITY.renderer.draw({});
      return {
        tier: globalThis.CITY.renderer.tier,
        budget: globalThis.CITY.renderer.stats.budget,
        stored: JSON.parse(globalThis.localStorage.getItem("citygrid.settings") ?? "{}").quality,
      };
    });
    check(`choosing ${tier} reaches the renderer`, applied.tier === tier && applied.budget === budget,
      JSON.stringify(applied));
    check(`choosing ${tier} is remembered`, applied.stored === tier, String(applied.stored));
  }

  // --- the two volume rows, pressed (the lobby control census, 2026-11-19) ---
  //
  // **Six buttons no gate had ever pressed.** The mixer's own model is pure and
  // tested and the Sound on/off toggle is driven (CG60, CG61) — and the levels a
  // player actually sets, Quiet/Normal/Loud for effects and for ambience, had
  // nothing on them at all. A level that is stored and never reaches the mixer
  // is ruling 026's failure with a volume knob on it.
  // The choices come from the model rather than from a count written in here —
  // the lesson two blocks up, and the reason the first cut of this row said
  // three where `LEVELS` has four (Off, Quiet, Normal, Loud). Off is a real
  // choice: a player who wants the city quiet but the clicks audible turns ONE
  // bus off.
  const { LEVELS } = await import("../client/ui/settings-model.js");
  for (const field of ["volumeEffects", "volumeAmbience"]) {
    const offered = await page.locator(`.settings-choice[data-field="${field}"]`).count();
    check(`the settings panel offers ${field}`, offered === LEVELS.length,
      `${offered} choices of ${LEVELS.length}`);
    for (const value of ["0", "35", "100", "70"]) {
      await page.click(`.settings-choice[data-field="${field}"][data-value="${value}"]`);
      const applied = await page.evaluate((key) => ({
        stored: JSON.parse(globalThis.localStorage.getItem("citygrid.settings") ?? "{}")[key],
        // What the MIXER is running at, not what the page remembered: a level
        // stored and never passed on is the whole failure this row is for.
        mixer: globalThis.CITY.audio?.levels?.[key],
      }), field);
      check(`${field} ${value} is remembered and reaches the mixer`,
        String(applied.stored) === value && String(applied.mixer) === value,
        JSON.stringify(applied));
    }
  }

  // --- CG60 and CG61: sound turned on, in a city that is not running --------
  //
  // **A player whose saved setting is Sound off heard nothing when they turned
  // it on.** The context is built by `unlock`, which returns false while Sound
  // is off and builds nothing — and the click that chose "On" ran its own
  // `pointerdown` handler (`unlock`) FIRST, with sound still off, so `update`
  // then ended at `if (current.sound && !context) return;`. Only the next
  // click or key built anything. And the drone's level is set from the seam's
  // tick path, so a PAUSED city never started it, and turning sound off aimed
  // it at 0.0001 with nothing to aim it back.
  //
  // Driven exactly as a player does it, on a paused page: choose Off, then
  // choose On, and ask the mixer what it is actually doing.
  await page.evaluate(() => globalThis.CITY.pause());
  await page.click('.settings-choice[data-field="sound"][data-value="false"]');
  await page.waitForTimeout(80);
  const silenced = await page.evaluate(() => ({ ...globalThis.CITY.audio.levels, running: globalThis.CITY.audio.running }));
  check("choosing Sound off stops the mixer", silenced.sound === false, JSON.stringify(silenced));
  await page.click('.settings-choice[data-field="sound"][data-value="true"]');
  await page.waitForTimeout(120);
  const sounded = await page.evaluate(() => ({
    ...globalThis.CITY.audio.levels,
    running: globalThis.CITY.audio.running,
    paused: globalThis.CITY.state.tick,
  }));
  check("choosing Sound on starts it again, with no tick to do it (CG61)",
    sounded.sound === true && sounded.running === true
    && sounded.droning === true && sounded.ambience > 0,
    `aimed at ${sounded.ambience}, drone built: ${sounded.droning}, ${JSON.stringify(sounded)}`);

  // **And the case CG60 is actually about: a player whose SAVED setting is
  // off.** This page has had a context since its first click, so the row above
  // cannot see `build()` being reached from `update` — it was green against the
  // defect. A page that boots with Sound off never builds one: every click
  // runs `unlock()`, which returns false while sound is off, so the context
  // does not exist when the player finally chooses On.
  const mute = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  await mute.addInitScript(() => {
    globalThis.localStorage.setItem("citygrid.settings", JSON.stringify({ sound: false }));
  });
  const mutePage = await mute.newPage();
  mutePage.on("pageerror", (error) => problems.push(`muted page error — ${error.message}`));
  await mutePage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=32&life=0&paused=1`);
  await started(mutePage);
  // A city with somebody in it, or the drone is correctly aimed at zero and the
  // row below proves nothing: `ambienceFor` is population and congestion, and
  // an empty map is silent. The building clicks also exercise the half of CG60
  // that matters — every one of them runs `unlock()`, which returns false while
  // Sound is off and builds nothing at all.
  await buildCity(mutePage);
  const asBooted = await mutePage.evaluate(() => ({
    ...globalThis.CITY.audio.levels, running: globalThis.CITY.audio.running,
  }));
  check("a city that boots with Sound off builds no audio context",
    asBooted.sound === false && asBooted.running === false, JSON.stringify(asBooted));
  await mutePage.click("#settings");
  await mutePage.waitForSelector("dialog.settings[open]", { timeout: 10000 });
  await mutePage.click('.settings-choice[data-field="sound"][data-value="true"]');
  await mutePage.waitForTimeout(150);
  const turnedOn = await mutePage.evaluate(() => ({
    ...globalThis.CITY.audio.levels, running: globalThis.CITY.audio.running,
  }));
  check("and choosing Sound on builds it in that very click (CG60)",
    turnedOn.sound === true && turnedOn.running === true,
    JSON.stringify(turnedOn));
  check("and the drone starts, in a city that is not running (CG61)",
    turnedOn.droning === true && turnedOn.ambience > 0,
    `aimed at ${turnedOn.ambience}, drone built: ${turnedOn.droning}`);
  await mute.close();

  await page.keyboard.press("Escape");

  // --- CG21: the ghost of a stroke nobody can pay for -----------------------
  //
  // **It was GREEN.** `commit` tests `treasury < cost` and answers `noFunds`;
  // the quote returned whether the staging worked, which is OK for anything
  // that staged — and the preview's own purse test ran only
  // `if (result === undefined)`, which a staged stroke never is. So a player
  // dragged a road across a city they could not pay for and the hint said yes
  // the whole way, until the click came back refused.
  //
  // Two arms on one city: the same twelve-tile drag, once with money and once
  // without. One arm alone would prove the colour, not the rule — and the arms
  // differ in nothing but `?funds=`.
  for (const [funds, want, why] of [
    [9000000, "valid", "a city that can pay"],
    // 20 is below the price of a single tile of road, so the whole stroke is
    // unaffordable however many tiles the drag covers — the first cut used 120
    // and the drag covered six tiles, which cost less than that and was green
    // for the correct reason.
    [20, "invalid", "a city that cannot"],
  ]) {
    const purse = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const poorPage = await purse.newPage();
    poorPage.on("pageerror", (error) => problems.push(`ghost page error — ${error.message}`));
    await poorPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=48&life=0&paused=1&funds=${funds}`);
    await started(poorPage);
    await poorPage.evaluate(() => document.getElementById("city")?.focus());
    await poorPage.click('#tools button[data-tool="road"]');
    const rect = await poorPage.evaluate(() => {
      const r = document.getElementById("city").getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    // A drag, not a hover: one tile of road is affordable at any price, and the
    // defect needs a stroke long enough to cost more than the purse.
    const y = rect.y + rect.h * 0.55;
    await poorPage.mouse.move(rect.x + rect.w * 0.3, y);
    await poorPage.mouse.down();
    for (let i = 1; i <= 12; i += 1) {
      await poorPage.mouse.move(rect.x + rect.w * 0.3 + i * 12, y);
    }
    await poorPage.waitForTimeout(120);
    const ghostNow = await poorPage.evaluate(async () => {
      const { UI } = await import("/client/render/palette.js");
      const mesh = globalThis.CITY.renderer.scene.getObjectByName("ghostArea");
      return {
        count: mesh?.count ?? 0,
        colour: mesh?.material?.color?.getHex(),
        valid: UI.ghostValid, invalid: UI.ghostInvalid,
        treasury: globalThis.CITY.state.players[0].treasury,
      };
    });
    // **Escape, which since CG17 abandons the stroke** rather than committing
    // it — so this block builds nothing and the next arm is a fresh city anyway.
    await poorPage.keyboard.press("Escape");
    await poorPage.mouse.up();
    check(`the ghost of a 12-tile road is ${want} in ${why} (CG21)`,
      ghostNow.count > 1
      && ghostNow.colour === (want === "valid" ? ghostNow.valid : ghostNow.invalid),
      `${ghostNow.count} tiles, colour #${ghostNow.colour?.toString(16)} against valid #${ghostNow.valid.toString(16)} / invalid #${ghostNow.invalid.toString(16)}, treasury ${ghostNow.treasury}`);
    await purse.close();
  }

  // --- the class, not the instance: a building's ghost and a dezone's --------
  //
  // CG21 was the quote lying. Two tools had **no quote at all**
  // (`priceKind: null`), so a building's ghost went green on a neighbour's land
  // and on ground that needs bulldozing, and a dezone showed neither a price
  // nor a refusal although it costs 2 a tile. Both are quoted now, by the same
  // `price()` the strokes use, and this drives the two a player meets.
  const classContext = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const classPage = await classContext.newPage();
  classPage.on("pageerror", (error) => problems.push(`class page error — ${error.message}`));
  await classPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=48&life=0&paused=1&funds=400000`);
  await started(classPage);
  const classRect = await classPage.evaluate(() => {
    const r = document.getElementById("city").getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const readGhost = () => classPage.evaluate(async () => {
    const { UI } = await import("/client/render/palette.js");
    const area = globalThis.CITY.renderer.scene.getObjectByName("ghostArea");
    const colour = area?.material?.color?.getHex();
    return {
      count: area?.count ?? 0,
      red: colour === UI.ghostInvalid,
      green: colour === UI.ghostValid,
    };
  });

  // The building tool, aimed at clear ground.
  const picked = await classPage.evaluate(() => {
    const button = document.querySelector('#build-menu button, .hud-build button');
    if (!button) return "no build menu";
    button.click();
    return button.getAttribute("data-def") ?? button.textContent?.trim() ?? "?";
  });
  const aimAt = { x: classRect.x + classRect.w * 0.5, y: classRect.y + classRect.h * 0.45 };
  await classPage.mouse.move(aimAt.x, aimAt.y);
  await classPage.waitForTimeout(150);
  const clear = await readGhost();
  check(`a building's ghost is green on clear ground (${picked})`,
    clear.count > 0 && clear.green, JSON.stringify(clear));

  // **Then put a road under THAT tile**, read off the ghost itself rather than
  // guessed from pixels: a first cut aimed at where a drawn road ought to have
  // been on screen, the ghost stayed green, and the green was correct — the
  // footprint was simply not over the road. The ghost's own instance matrix
  // says which tile it is on, so the road goes exactly there.
  const under = await classPage.evaluate(() => {
    const area = globalThis.CITY.renderer.scene.getObjectByName("ghostArea");
    const m = area?.instanceMatrix?.array;
    if (!m) return undefined;
    return { x: Math.floor(m[12]), y: Math.floor(m[14]) };
  });
  const laid = await classPage.evaluate(async (tile) => {
    const c = await import("/engine/commands.js");
    const state = globalThis.CITY.state;
    const index = tile.y * state.width + tile.x;
    const outcome = await globalThis.CITY.apply({
      type: c.CMD_PLACE_ROAD, actor: 1, runs: [index, 1],
    });
    return { result: outcome.result, index };
  }, under);
  await settle(classPage);
  // Move away and back, because the hover ghost is redrawn on a MOVE.
  await classPage.mouse.move(aimAt.x + 120, aimAt.y + 90);
  await classPage.waitForTimeout(80);
  await classPage.mouse.move(aimAt.x, aimAt.y);
  await classPage.waitForTimeout(150);
  const onRoad = await readGhost();
  // The HUD's readout is the second half of the instrument: it carries
  // `data-result` when the preview is a refusal, so a miss fails with "one
  // tile" in the message rather than looking like a defect in the game.
  const aim = await classPage.evaluate(() => {
    const readout = document.querySelector(".hud-readout");
    return { result: readout?.dataset?.result ?? "", text: readout?.textContent?.trim() ?? "" };
  });
  check("and RED over the road it would have to bulldoze (the CG21 class)",
    onRoad.count > 0 && onRoad.red && aim.result === "needsBulldoze",
    `${JSON.stringify(onRoad)} on ${under?.x},${under?.y} (road laid: ${laid.result}), readout "${aim.text}" (data-result "${aim.result}")`);

  // And the dezone stroke, which had no quote at all: the HUD's readout is the
  // proof, because the cost comes from the quote and there was none.
  await classPage.keyboard.press("Escape");
  await classPage.evaluate(() => document.getElementById("city")?.focus());
  await classPage.click('#tools button[data-tool="zoneResidential"]');
  await classPage.mouse.move(classRect.x + classRect.w * 0.6, classRect.y + classRect.h * 0.7);
  await classPage.mouse.down();
  await classPage.mouse.move(classRect.x + classRect.w * 0.68, classRect.y + classRect.h * 0.78);
  await classPage.mouse.up();
  await settle(classPage);
  await classPage.click('#tools button[data-tool="dezone"]');
  await classPage.mouse.move(classRect.x + classRect.w * 0.6, classRect.y + classRect.h * 0.7);
  await classPage.mouse.down();
  await classPage.mouse.move(classRect.x + classRect.w * 0.68, classRect.y + classRect.h * 0.78);
  await classPage.waitForTimeout(120);
  const dezoneQuote = await classPage.evaluate(() => ({
    hud: document.querySelector(".hud-readout")?.textContent?.trim() ?? "",
    ghost: globalThis.CITY.renderer.scene.getObjectByName("ghostArea")?.count ?? 0,
  }));
  await classPage.keyboard.press("Escape");
  await classPage.mouse.up();
  // **The PRICE, not a digit.** The first cut tested `/\d/` against the readout
  // and passed against the defect, because the readout says "9 tiles" with no
  // price at all and a tile count is digits too. The money is what dezone never
  // had: `9 tiles · -§9`.
  check("a dezone stroke is quoted a price (the CG21 class)",
    /·\s*-?§\s?\d/.test(dezoneQuote.hud) && dezoneQuote.ghost > 0,
    `"${dezoneQuote.hud}" over ${dezoneQuote.ghost} ghost tiles`);
  await classContext.close();

  // --- the phone layout -----------------------------------------------------
  await context.close();
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const phonePage = await phone.newPage();
  phonePage.on("pageerror", (error) => problems.push(`phone page error — ${error.message}`));
  await phonePage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0&funds=9000000`);
  await started(phonePage);
  await buildCity(phonePage);
  await phonePage.waitForTimeout(200);
  const fits = await phonePage.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
    // Top bar AND bottom bar: the old check measured only the panel, which is
    // how the top bar reached 138px without anything going red (P29).
    panel: document.querySelector(".hud-bottom").getBoundingClientRect().height
      + document.querySelector(".hud-top").getBoundingClientRect().height,
    viewport: window.innerHeight,
  }));
  check("the phone layout does not scroll sideways",
    fits.scrollWidth <= fits.clientWidth + 1, `${fits.scrollWidth} > ${fits.clientWidth}`);
  check("the HUD leaves most of the phone screen for the city",
    fits.panel < fits.viewport * 0.45, `panel ${Math.round(fits.panel)}px of ${fits.viewport}px`);
  await phonePage.screenshot({ path: join(root, "reports", "hud-phone.png") });

  // --- the player turns the phone sideways ----------------------------------
  //
  // **A scenario with no test** (the omissions sweep, 2026-11-20). `game.js`
  // listens for `resize` and answers with `fit()` and `renderer.resize(...)`,
  // and nothing had ever driven it: every gate picks a viewport at the start
  // and keeps it. An orientation change is the common case — and a window
  // dragged to a second monitor is the same event with a different `dpr`.
  //
  // Four claims, because they fail separately: the backing store follows the
  // CSS size, the camera's aspect follows it too (a stale aspect is a stretched
  // city), the renderer is still DRAWING afterwards, and the layout still fits
  // sideways — 390×844 has a tall rail, 844×390 has 390 px of height for it,
  // which is where `reach_smoke` found the rail overflowing in a room.
  const uprightView = await phonePage.evaluate(() => {
    const c = document.getElementById("city");
    return { w: c.width, h: c.height, aspect: globalThis.CITY.renderer.view.aspect };
  });
  await phonePage.setViewportSize({ width: 844, height: 390 });
  await settle(phonePage);
  await phonePage.waitForTimeout(250);
  const sideways = await phonePage.evaluate(async () => {
    const c = document.getElementById("city");
    const rect = c.getBoundingClientRect();
    const city = globalThis.CITY;
    const before = city.renderer.renderer?.info?.render?.calls ?? -1;
    await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(r));
    return {
      w: c.width, h: c.height, dpr: globalThis.devicePixelRatio,
      cssW: Math.round(rect.width), cssH: Math.round(rect.height),
      aspect: city.renderer.view.aspect,
      calls: city.renderer.renderer?.info?.render?.calls ?? -1, before,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
  check("turning the phone sideways resizes the canvas",
    Math.abs(sideways.w - sideways.cssW * sideways.dpr) <= 2
    && Math.abs(sideways.h - sideways.cssH * sideways.dpr) <= 2,
    `${sideways.w}×${sideways.h} backing for ${sideways.cssW}×${sideways.cssH} css at dpr ${sideways.dpr}`);
  check("and the camera's aspect follows the new shape",
    sideways.aspect > 1 && Math.abs(sideways.aspect - sideways.cssW / sideways.cssH) < 0.1,
    `aspect ${uprightView.aspect?.toFixed(3)} -> ${sideways.aspect?.toFixed(3)} for ${sideways.cssW}×${sideways.cssH}`);
  check("and the city is still being drawn after the turn", sideways.calls > 0,
    `${sideways.calls} draw calls`);
  check("and the landscape layout does not scroll sideways",
    sideways.scrollWidth <= sideways.clientWidth + 1, `${sideways.scrollWidth} > ${sideways.clientWidth}`);
  await phone.close();

  // --- the theme the player PICKED, and what the browser draws for it --------
  //
  // CG98 (fastengine's menu review, 2026-11-14): `index.html` declares
  // `color-scheme: light dark`, which lets the OS choose — and a player who
  // picks dark on a light system got a dark page with the UA's LIGHT
  // scrollbars, selects and fields on it, because nothing told the browser.
  // Driven on a light system on purpose: that is the case that was broken, and
  // the one a check matching the OS cannot see.
  const themed = await browser.newContext({ viewport: { width: 1000, height: 700 }, colorScheme: "light" });
  const themePage = await themed.newPage();
  await themePage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=48&lock=0`);
  await waitForCity(themePage, 90_000);
  for (const [theme, want] of [["dark", "dark"], ["light", "light"]]) {
    const scheme = await themePage.evaluate((pick) => {
      document.documentElement.setAttribute("data-theme", pick);
      return getComputedStyle(document.documentElement).colorScheme;
    }, theme);
    check(`the ${theme} theme tells the browser which widgets to draw`,
      scheme.includes(want), `color-scheme: ${scheme}`);
  }
  await themed.close();

  // --- the camera cluster (slice K1, ruling 042) -----------------------------
  //
  // "Assert the effect, not the setting" — the lane says so in its header and
  // this project has paid for it twice (a high-contrast attribute that themed
  // nothing, a city name that reached the URL and nowhere else). So every
  // button is pressed on the real page and the VIEW is read afterwards: the
  // target for a pan, the yaw for a rotate, the pitch for a tilt, the span for
  // a zoom. A button that exists and moves nothing is the defect.
  const clusterContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const clusterPage = await clusterContext.newPage();
  clusterPage.on("pageerror", (error) => problems.push(`cluster: ${error.message}`));
  await clusterPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0`);
  await started(clusterPage, 90_000);

  const readView = () => clusterPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ, yaw: v.yaw, pitch: v.pitch, span: v.span, mode: v.mode };
  });
  /** Holds a button for `ms` and reports what moved. Held rather than clicked,
   * because these repeat at a rate (ruling 042 §3) — a click is a rounding
   * error at 60 fps and would make a working button look broken. */
  const press = async (selector, ms = 350) => {
    const before = await readView();
    const box = await clusterPage.locator(selector).boundingBox();
    if (!box) return { before, after: before, missing: true };
    await clusterPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await clusterPage.mouse.down();
    await clusterPage.waitForTimeout(ms);
    await clusterPage.mouse.up();
    await clusterPage.waitForTimeout(60);
    return { before, after: await readView() };
  };

  // **Both of every pair** (the control census, 2026-11-19). This list had five
  // buttons on it and the cluster has eleven: `pad-left` and `pad-down` were
  // driven and `pad-up` and `pad-right` were not, `rotate-left` and not
  // `rotate-right`, `tilt-up` and not `tilt-down`, `zoom-out` and not
  // `zoom-in`, and the hand never at all. A pair where one side is driven is a
  // pair that can ship with the other side's sign inverted — which is the
  // shape of CG42, in this very cluster — so the mirrors are here with the
  // direction asserted, not just the movement.
  // Signed quarter turns between two yaws, wrapped: the compass is modular, so
  // "turned left by one step" is `-1` and not `-1` or `+3` depending on where
  // it started.
  const quarters = (delta) => {
    const full = Math.PI * 2;
    const wrapped = ((delta % full) + full + Math.PI) % full - Math.PI;
    return wrapped / (Math.PI / 2);
  };
  for (const [selector, what, moved, hold = 350] of [
    [".camera-pad-left", "the pad pans", (a, b) => Math.hypot(b.x - a.x, b.z - a.z) > 0.5],
    [".camera-pad-down", "the pad pans the other way", (a, b) => Math.hypot(b.x - a.x, b.z - a.z) > 0.5],
    [".camera-pad-up", "the pad pans up the screen", (a, b) => Math.hypot(b.x - a.x, b.z - a.z) > 0.5],
    [".camera-pad-right", "the pad pans right", (a, b) => Math.hypot(b.x - a.x, b.z - a.z) > 0.5],
    // **A quarter turn, from a SHORT press** (CG42). These held for the
    // standard 350 ms, which is now the one duration with no definite outcome:
    // past `FREE_TURN_SECONDS` the hold turns freely and lands on the NEAREST
    // comfortable angle, so a 350 ms press turns about 20° and snaps back to
    // where it started — correct by ruling 006 and unmeasurable. Before CG42
    // the buttons never snapped at all, which is why the row used to pass. A
    // tap is the unambiguous half, and it is also the half a player makes.
    ["#camera-rotate-left", "rotate turns the city a quarter",
      (a, b) => Math.abs(quarters(b.yaw - a.yaw) + 1) < 0.01, 60],
    ["#camera-rotate-right", "and rotate right turns it the OTHER way",
      (a, b) => Math.abs(quarters(b.yaw - a.yaw) - 1) < 0.01, 60],
    ["#camera-tilt-up", "tilt moves the pitch", (a, b) => Math.abs(b.pitch - a.pitch) > 0.02],
    ["#camera-tilt-down", "and tilt down moves it DOWN", (a, b) => b.pitch < a.pitch - 0.02],
    ["#camera-zoom-out", "zoom changes the span", (a, b) => Math.abs(b.span - a.span) > 0.5],
    ["#camera-zoom-in", "and zoom in makes it SMALLER", (a, b) => b.span < a.span - 0.5],
  ]) {
    const r = await press(selector, hold);
    check(`the cluster: ${what}`, !r.missing && moved(r.before, r.after),
      `${JSON.stringify(r.before)} -> ${JSON.stringify(r.after)}`);
  }

  // **The hand is a LATCH, not a mover** (the control census, 2026-11-19): it
  // is the eleventh button on the cluster and no gate had ever pressed it. A
  // row that asked whether the camera moved would have passed on a button that
  // does nothing at all, so the claim is the one the button makes — the latch
  // flips, the control says so to a screen reader, and pressing it again puts
  // it back.
  const handState = () => clusterPage.evaluate(() => ({
    hand: globalThis.CITY.controller.hand === true,
    pressed: document.querySelector("#camera-hand")?.getAttribute("aria-pressed"),
  }));
  const handWas = await handState();
  await clusterPage.click("#camera-hand");
  const handOn = await handState();
  await clusterPage.click("#camera-hand");
  const handOff = await handState();
  check("the cluster: the hand latches on and off",
    handOn.hand !== handWas.hand && handOff.hand === handWas.hand,
    `${handWas.hand} → ${handOn.hand} → ${handOff.hand}`);
  check("and it says so to a screen reader (ruling 028)",
    handOn.pressed === String(handOn.hand) && handOff.pressed === String(handOff.hand),
    `aria-pressed ${handWas.pressed} → ${handOn.pressed} → ${handOff.pressed}`);

  // **And the same buttons answer the KEYBOARD** (CG102, 2026-11-14). They held
  // on `pointerdown` alone, so Enter or Space on a focused one did nothing: a
  // control a player can tab to and not use. Driven with real key events on the
  // focused button, because `click()` would prove the mouse's path twice.
  for (const [selector, what] of [
    [".camera-pad-left", "the pad pans from the keyboard"],
    ["#camera-zoom-out", "zoom answers the keyboard"],
  ]) {
    const before = await readView();
    await clusterPage.focus(selector);
    await clusterPage.keyboard.down("Enter");
    await clusterPage.waitForTimeout(220);
    await clusterPage.keyboard.up("Enter");
    await clusterPage.waitForTimeout(80);
    const after = await readView();
    const moved = Math.hypot(after.x - before.x, after.z - before.z) > 0.5
      || Math.abs(after.span - before.span) > 0.5;
    check(`the cluster: ${what}`, moved, `${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
    // And it stops when the key comes up, or a camera keeps panning after the
    // hand has gone — the worst bug this control can have (`holdable` says so).
    const resting = await readView();
    await clusterPage.waitForTimeout(260);
    const later = await readView();
    check(`the cluster: ${what} stops on keyup`,
      Math.hypot(later.x - resting.x, later.z - resting.z) < 0.01
      && Math.abs(later.span - resting.span) < 0.01,
      `${JSON.stringify(resting)} -> ${JSON.stringify(later)}`);
  }

  // --- CG19: two arrows are a diagonal, and one release is one release ------
  //
  // All four arrows are the ONE `pan` button with an axis, and the hold map was
  // keyed by the button's id: holding Up and then Right replaced the Up axis
  // with Right's — **there was no diagonal pan by keyboard at all** — and
  // releasing either key deleted the single entry, so the other, still held,
  // stopped too. Two claims, because they fail separately.
  await clusterPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    v.targetX = 32; v.targetZ = 32; v.yaw = 0;
    document.getElementById("city")?.focus();
  });
  await clusterPage.keyboard.down("ArrowUp");
  await clusterPage.keyboard.down("ArrowRight");
  // **Both samples are taken while both keys are DOWN**, which is the whole
  // discrimination: each keydown also applies a tap (`TAP_SECONDS`, so a press
  // shorter than a frame still moves), and the Up tap moved z even on the
  // broken build — so a row that measured from before the presses passed
  // against the defect. From here on, only the HOLD is moving anything.
  await clusterPage.waitForTimeout(150);
  const diagonalFrom = await readView();
  await clusterPage.waitForTimeout(300);
  const diagonal = await readView();
  check("the arrows pan on BOTH axes at once (CG19)",
    Math.abs(diagonal.x - diagonalFrom.x) > 0.2 && Math.abs(diagonal.z - diagonalFrom.z) > 0.2,
    `${JSON.stringify(diagonalFrom)} -> ${JSON.stringify(diagonal)}`);

  // Now let ONE of them go: the other is still down and must still be panning.
  await clusterPage.keyboard.up("ArrowRight");
  const afterOneUp = await readView();
  await clusterPage.waitForTimeout(260);
  const stillGoing = await readView();
  check("and releasing one arrow does not stop the other (CG19)",
    Math.abs(stillGoing.z - afterOneUp.z) > 0.2,
    `${JSON.stringify(afterOneUp)} -> ${JSON.stringify(stillGoing)}`);
  await clusterPage.keyboard.up("ArrowUp");
  await clusterPage.waitForTimeout(80);
  const bothUp = await readView();
  await clusterPage.waitForTimeout(260);
  const resting = await readView();
  check("and both released stops the camera (CG19)",
    Math.hypot(resting.x - bothUp.x, resting.z - bothUp.z) < 0.01,
    `${JSON.stringify(bothUp)} -> ${JSON.stringify(resting)}`);

  // --- the player alt-tabs away with a key held -----------------------------
  //
  // **The last environment handler no gate drove** (the omissions sweep,
  // 2026-11-20). `onBlur` exists because "a key held while the window loses
  // focus is a key that never comes up, and the walker walks into a wall for as
  // long as the tab is in the background" — and nothing had ever taken the
  // focus away mid-hold. It matters more since CG19: the hold map is keyed by
  // id AND axis now, and a handler that deleted by id would have been left
  // behind by that change. `cameraHold.clear()` is wholesale, which is what
  // makes it safe; this is the row that says so.
  await clusterPage.evaluate(() => document.getElementById("city")?.focus());
  await clusterPage.keyboard.down("ArrowLeft");
  await clusterPage.waitForTimeout(150);
  const heldAway = await readView();
  await clusterPage.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
  await clusterPage.waitForTimeout(80);
  const atBlur = await readView();
  await clusterPage.waitForTimeout(300);
  const afterBlur = await readView();
  check("a held key stops when the window loses focus",
    Math.abs(heldAway.x - atBlur.x) > 0.05
    && Math.hypot(afterBlur.x - atBlur.x, afterBlur.z - atBlur.z) < 0.01,
    `panning ${(heldAway.x - atBlur.x).toFixed(2)}, then ${Math.hypot(afterBlur.x - atBlur.x, afterBlur.z - atBlur.z).toFixed(3)} after blur`);
  await clusterPage.keyboard.up("ArrowLeft");

  // --- CG42: a button and its key must not disagree -------------------------
  //
  // Ruling 042 §1 says a button that does something a key cannot is a defect,
  // and they had drifted in three ways. A key press was worth `TAP_SECONDS` of
  // holding up front and a BUTTON press was worth nothing — a press and release
  // between two frames moved the camera by nothing at all. `Q`/`E` snapped a
  // quarter turn on a tap; Turn left and Turn right only added `yawBy` while
  // held, so a short press left the compass between two points. (The third was
  // the pad's shared hold entry, fixed by CG19 above.)
  //
  // Driven through `press` with real mouse events: a dispatched `PointerEvent`
  // carries a pointer id the browser has no record of, and `holdable` calls
  // `setPointerCapture` before it starts the intent — the same trap documented
  // in `play_smoke`'s border pull, and it cost a run here.
  await clusterPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    v.targetX = 32; v.targetZ = 32; v.yaw = 0;
  });
  // **Down and up in ONE task**, which is the only way to be shorter than a
  // frame: `press(selector, 0)` sends two CDP messages and a frame fits between
  // them, so the hold moved the camera and the row passed against the defect.
  // The pointer id is **1** and a real `mouse.move` comes first, because
  // `holdable` calls `setPointerCapture(event.pointerId)` and that throws on an
  // id the browser has no record of — taking the handler with it, which is how
  // an earlier version of this row measured nothing at all.
  const padBox = await clusterPage.locator(".camera-pad-left").boundingBox();
  await clusterPage.mouse.move(padBox.x + padBox.width / 2, padBox.y + padBox.height / 2);
  const tapBefore = await readView();
  await clusterPage.evaluate(() => {
    const pad = document.querySelector(".camera-pad-left");
    const box = pad.getBoundingClientRect();
    const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2, pointerId: 1 };
    pad.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, ...at }));
    pad.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, ...at }));
  });
  await clusterPage.waitForTimeout(120);
  const tapAfter = await readView();
  check("a press and release inside one frame still pans (CG42)",
    Math.hypot(tapAfter.x - tapBefore.x, tapAfter.z - tapBefore.z) > 0.05,
    `${JSON.stringify(tapBefore)} -> ${JSON.stringify(tapAfter)}`);

  // And the turn buttons snap a quarter, exactly as `Q` and `E` do.
  const snap = await press("#camera-rotate-left", 0);
  check("and a tap on Turn left lands a quarter turn, like the key (CG42)",
    !snap.missing && Math.abs(quarters(snap.after.yaw - snap.before.yaw) + 1) < 0.01,
    `yaw ${snap.before.yaw.toFixed(4)} → ${snap.after.yaw.toFixed(4)}`
    + ` (${quarters(snap.after.yaw - snap.before.yaw).toFixed(3)} quarters)`);

  // Home is a press, not a hold, and its promise is the whole city.
  await clusterPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    v.targetX = 4; v.targetZ = 4; v.span = 12;
  });
  await clusterPage.click("#camera-home");
  await clusterPage.waitForTimeout(80);
  const home = await readView();
  check("the cluster: Home fits the city", home.span > 40 && Math.abs(home.x - 32) < 8,
    JSON.stringify(home));

  // And releasing stops it. A camera that keeps moving after the hand has gone
  // is the worst bug this control can have, and a pointer that leaves a button
  // before it lifts never sends `pointerup` to it.
  const box = await clusterPage.locator(".camera-pad-right").boundingBox();
  await clusterPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await clusterPage.mouse.down();
  await clusterPage.waitForTimeout(200);
  await clusterPage.mouse.move(box.x + 400, box.y + 400);   // slide off, then lift
  await clusterPage.mouse.up();
  await clusterPage.waitForTimeout(120);
  const settled = await readView();
  await clusterPage.waitForTimeout(300);
  const later = await readView();
  check("the cluster: letting go stops the camera",
    Math.hypot(later.x - settled.x, later.z - settled.z) < 0.1,
    `${JSON.stringify(settled)} -> ${JSON.stringify(later)}`);

  await clusterContext.close();

  // --- the cluster on a phone (slice K5, ruling 042 §5) ----------------------
  //
  // One button until it is opened, and it closes again by itself — the open
  // cluster covers a sixth of a 390×844 screen, and chrome that stays is chrome
  // that grew. The desktop block above proves the buttons DO things; this one
  // proves a phone can reach them and then get its map back.
  const phoneCluster = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  });
  const phoneClusterPage = await phoneCluster.newPage();
  phoneClusterPage.on("pageerror", (error) => problems.push(`phone cluster: ${error.message}`));
  await phoneClusterPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0`);
  await started(phoneClusterPage, 90_000);

  const clusterState = () => phoneClusterPage.evaluate(() => {
    const cluster = document.getElementById("camera-cluster");
    const opener = document.getElementById("camera-open");
    const body = cluster?.querySelector(".camera-body");
    const rect = cluster?.getBoundingClientRect();
    return {
      open: cluster?.dataset.open === "true",
      opener: opener ? getComputedStyle(opener).display !== "none" : false,
      bodyShown: body ? getComputedStyle(body).display !== "none" : false,
      area: rect ? Math.round(rect.width * rect.height) : 0,
      screen: window.innerWidth * window.innerHeight,
      facing: opener?.querySelector(".camera-rose")?.textContent,
    };
  });

  const closed = await clusterState();
  check("phone: the cluster is one button until it is opened",
    closed.opener && !closed.bodyShown && closed.area < 60 * 60,
    JSON.stringify(closed));
  check("phone: and that button is the compass", (closed.facing ?? "").length > 0,
    `the closed cluster reads "${closed.facing}"`);

  await phoneClusterPage.tap("#camera-open");
  await phoneClusterPage.waitForTimeout(80);
  const opened = await clusterState();
  check("phone: tapping it opens the pad and the buttons", opened.open && opened.bodyShown,
    JSON.stringify(opened));

  // The buttons work under a finger, not only under a mouse.
  const phoneView = () => phoneClusterPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ, yaw: v.yaw };
  });
  const holdTouch = async (selector, ms = 350) => {
    const box = await phoneClusterPage.locator(selector).boundingBox();
    if (!box) return false;
    const cdp = await phoneClusterPage.context().newCDPSession(phoneClusterPage);
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...at, id: 1 }] });
    await phoneClusterPage.waitForTimeout(ms);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await phoneClusterPage.waitForTimeout(60);
    return true;
  };
  const beforePad = await phoneView();
  await holdTouch(".camera-pad-left");
  const afterPad = await phoneView();
  check("phone: the pad pans under a finger",
    Math.hypot(afterPad.x - beforePad.x, afterPad.z - beforePad.z) > 0.5,
    `${JSON.stringify(beforePad)} -> ${JSON.stringify(afterPad)}`);
  // **A TAP under the finger** (CG42). 350 ms is past `FREE_TURN_SECONDS`, so a
  // held turn goes free and lands back on the nearest comfortable angle —
  // about 20° and then a snap to where it started, which is correct by ruling
  // 006 and unmeasurable. Since CG42 these buttons obey that ruling as the keys
  // do, so the measurable half is the tap, which is also what a thumb does.
  const beforeTurn = await phoneView();
  await holdTouch("#camera-rotate-left", 40);
  const afterTurn = await phoneView();
  const turnedBy = Math.atan2(
    Math.sin(afterTurn.yaw - beforeTurn.yaw), Math.cos(afterTurn.yaw - beforeTurn.yaw),
  ) / (Math.PI / 2);
  check("phone: a tap on rotate turns the city a quarter under a finger",
    Math.abs(turnedBy + 1) < 0.01,
    `yaw ${beforeTurn.yaw.toFixed(3)} -> ${afterTurn.yaw.toFixed(3)} (${turnedBy.toFixed(3)} quarters)`);

  // Open, it may not take more of the screen than the ceiling allows.
  const openShare = await phoneClusterPage.evaluate(() => {
    // The UNION, not the sum: chrome share is how much of the screen is not
    // map, and two panels that overlap cover their overlap once. Sampled on a
    // 10 px grid, which is exact enough for a percentage and cannot be fooled
    // by a rectangle that sticks out past the viewport.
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
    return { pct: (100 * covered) / total, seen };
  });
  // **Open is a transient, and the ceiling is the resting state.** Ruling 042
  // §5's 41% is what a player looks at while they play; the cluster they opened
  // on purpose closes on a tap outside and after five seconds, which the two
  // checks below prove. What matters here is that opening it does not take the
  // screen — and the number goes in the dev-log beside the closed one.
  check("phone: the OPEN cluster still leaves most of the map",
    openShare.pct <= 50, `${openShare.pct.toFixed(0)}% — ${openShare.seen.join(", ")}`);

  // A tap anywhere else puts it away, which is what every sheet on a phone does.
  await phoneClusterPage.touchscreen.tap(60, 400);
  await phoneClusterPage.waitForTimeout(120);
  const afterOutside = await clusterState();
  check("phone: a tap outside closes it", !afterOutside.open && !afterOutside.bodyShown,
    JSON.stringify(afterOutside));

  // And it closes on its own, so a player who opened it and looked away gets
  // the map back without having to ask.
  await phoneClusterPage.tap("#camera-open");
  await phoneClusterPage.waitForTimeout(100);
  const stillOpen = await clusterState();
  await phoneClusterPage.waitForTimeout(5400);
  const idled = await clusterState();
  check("phone: and it closes itself when nothing is touching it",
    stillOpen.open && !idled.open, `open ${stillOpen.open} -> open ${idled.open} after 5.4 s`);

  await phoneCluster.close();

  // --- photo mode saves a picture (slice F1) --------------------------------
  //
  // The one export the game has. `preserveDrawingBuffer` is off in play, so the
  // frame is drawn once more into a render target and read back — which is a
  // path that either works or silently hands back a blank, and a blank PNG is
  // the same size on disk as a real one. So the check is the DOWNLOAD event and
  // the bytes: a PNG header, and a file big enough to be a picture of a city.
  const photoContext = await browser.newContext({
    viewport: { width: 1280, height: 800 }, acceptDownloads: true,
  });
  const photoPage = await photoContext.newPage();
  photoPage.on("pageerror", (error) => problems.push(`photo: ${error.message}`));
  await photoPage.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0`);
  await started(photoPage, 90_000);
  await photoPage.click("#camera-photo");
  const inPhoto = await photoPage.evaluate(() => ({
    mode: globalThis.CITY.renderer.view.mode,
    // The way out has to be on screen, or Escape is the only exit and a player
    // who does not know it is stuck (the same rule street mode follows).
    exitVisible: (() => {
      const r = document.querySelector("#camera-photo")?.getBoundingClientRect();
      return Boolean(r && r.width > 0 && r.height > 0);
    })(),
    barVisible: !document.querySelector("#photobar").hidden,
    hudHidden: getComputedStyle(document.querySelector(".hud-bottom")).display === "none",
  }));
  check("the photo button enters photo mode", inPhoto.mode === "photo", JSON.stringify(inPhoto));
  check("and the way out stays on screen", inPhoto.exitVisible === true, JSON.stringify(inPhoto));
  check("and the HUD gets out of the way of the picture",
    inPhoto.barVisible && inPhoto.hudHidden, JSON.stringify(inPhoto));

  // **Stopped before the shutter** (CG74's row). The file is named after the
  // city and its TICK, and this page's clock was running: the first version of
  // that row compared `city-9.png` with a stem computed one read later and
  // found `city-10.png`. A paused city also makes the picture itself the same
  // picture twice.
  await photoPage.evaluate(() => globalThis.CITY.pause());
  const download = await Promise.all([
    photoPage.waitForEvent("download", { timeout: 60000 }),
    photoPage.click("#photo-save"),
  ]).then(([d]) => d).catch(() => undefined);
  check("Save PNG hands the player a file", download !== undefined,
    download ? download.suggestedFilename() : "no download event");
  if (download) {
    const saved = join(root, "reports", ".photo-smoke.png");
    await download.saveAs(saved);
    const bytes = await readFile(saved);
    check("and it is a PNG", bytes.length > 8
      && bytes[0] === 0x89 && bytes.toString("latin1", 1, 4) === "PNG",
      bytes.toString("hex", 0, 8));
    // A blank frame compresses to almost nothing. A city does not.
    check("and it is a picture of something", bytes.length > 20000, `${bytes.length} bytes`);
    // **Named after the CITY** (CG74). This row has existed since photo mode
    // landed and asserted `/\.png$/` — the extension, not the name — so it
    // could not fail for its own claim: `savePhoto` read `state.cityName`,
    // which does not exist (the name lives in `state.options.cityName`, where
    // the top bar reads it), and every picture anybody ever saved was
    // `city-<tick>.png`. A city named Alder Bay downloaded `city-2880.png`.
    const called = await photoPage.evaluate(() => ({
      name: globalThis.CITY.state.options?.cityName ?? "",
      tick: globalThis.CITY.state.tick,
    }));
    // This page boots straight from a URL, so its city has no name — and
    // `city-<tick>.png` is the honest answer for one. The claim here is
    // therefore that the file is named after the city's own TICK and the
    // fallback stem, computed by the same helper the client uses; the names
    // themselves (and the punctuation a player can type into one) are three
    // pure tests in `test/storage.test.js`, which is where that decision lives.
    const expected = await photoPage.evaluate(async () => {
      const { cityFileStem } = await import("/client/storage/saves.js");
      return cityFileStem(globalThis.CITY.state);
    });
    check("and it is named after the city (CG74)",
      download.suggestedFilename() === `${expected}.png`,
      `"${download.suggestedFilename()}" against "${expected}.png" `
      + `for a city called "${called.name}" at tick ${called.tick}`);

    // **And the player was told it happened** (CG71). "Picture saved." is set
    // on the status line, which lives in `.hud-bottom` — and photo mode hides
    // `.hud-bottom`, so the one mode that produces that sentence was the one
    // mode that could not show it. The message goes to the photo bar now,
    // which is the chrome that IS on screen down here.
    const told = await photoPage.evaluate(() => {
      const note = document.querySelector("#photo-note");
      const box = note?.getBoundingClientRect();
      return {
        said: note?.textContent?.trim() ?? "",
        onScreen: Boolean(box && box.width > 0 && box.height > 0),
        bottomHidden: getComputedStyle(document.querySelector(".hud-bottom")).display === "none",
      };
    });
    check("and the player is told, where they can see it (CG71)",
      told.said.length > 5 && told.onScreen === true && told.bottomHidden === true,
      JSON.stringify(told));
  }

  // --- CG73: C from the flat view opened 1,200 tiles out ---------------------
  //
  // `eyeOf` answers an ORTHOGRAPHIC camera with an eye at `ORTHO_DISTANCE`,
  // which exists only to keep the map inside the near and far planes. So C from
  // the flat view opened the photo camera at 32, 694.6, 1011.8 over a 64-tile
  // map — the city a speck in the middle of the frame, and `span / 6` tiles a
  // second to fly back. The hint says the mode opens "on the shot they had".
  await photoPage.keyboard.press("Escape");
  await settle(photoPage);
  await photoPage.evaluate(async () => {
    const { setMode } = await import("/client/render/camera.js");
    setMode(globalThis.CITY.renderer.view, "ortho");
  });
  await settle(photoPage);
  await photoPage.click("#camera-photo");
  await settle(photoPage);
  const fromFlat = await photoPage.evaluate(async () => {
    const { eyeDistance } = await import("/client/world/orbit.js");
    const v = globalThis.CITY.renderer.view;
    return {
      mode: v.mode,
      height: v.eye?.y ?? 0,
      away: Math.hypot((v.eye?.x ?? 0) - v.targetX, (v.eye?.z ?? 0) - v.targetZ),
      // What a perspective camera's eye would be at this span: the shot they
      // had, which is what the mode promises to open on.
      perspective: eyeDistance({ ...v, mode: "city" }),
      map: globalThis.CITY.state.width,
    };
  });
  check("C from the flat view opens on the shot they had (CG73)",
    fromFlat.mode === "photo" && fromFlat.height < fromFlat.map * 2
    && fromFlat.away < fromFlat.perspective * 1.5,
    `eye ${fromFlat.height.toFixed(1)} up and ${fromFlat.away.toFixed(1)} away on a `
    + `${fromFlat.map}-tile map; a perspective eye would be ${fromFlat.perspective.toFixed(1)} out`);
  await photoPage.keyboard.press("Escape");
  await settle(photoPage);
  await photoPage.evaluate(async () => {
    const { setMode } = await import("/client/render/camera.js");
    setMode(globalThis.CITY.renderer.view, "city");
  });
  await settle(photoPage);

  // --- CG69: C then Escape gives back the view you came from -----------------
  //
  // `photo.leave.hint` says "Back to the view you came from (Escape)" and it
  // did not: `enterPhoto` sets `targetX/Z` to the EYE, which on the orbit is
  // above and behind the target, and `leavePhoto` came back over the eye's
  // ground position — from the opening camera that is a jump of 24.5 tiles. It
  // also took `abs(pitch)`, so a camera that looked UP came back looking down
  // by the same angle.
  //
  // Driven twice, because the two cases are different promises: pressing C and
  // Escape without touching anything must give the view back exactly, and
  // FLYING somewhere must come back over what was found.
  await photoPage.keyboard.press("Escape");
  await settle(photoPage);
  const beforeTrip = await photoPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ, yaw: v.yaw, pitch: v.pitch ?? 0, mode: v.mode, span: v.span };
  });
  await photoPage.click("#camera-photo");
  await settle(photoPage);
  await photoPage.keyboard.press("Escape");
  await settle(photoPage);
  const afterTrip = await photoPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ, yaw: v.yaw, pitch: v.pitch ?? 0, mode: v.mode, span: v.span };
  });
  check("C then Escape gives back the view you came from (CG69)",
    afterTrip.mode === beforeTrip.mode
    && Math.hypot(afterTrip.x - beforeTrip.x, afterTrip.z - beforeTrip.z) < 0.5
    && Math.abs(afterTrip.pitch - beforeTrip.pitch) < 0.01
    && Math.abs(afterTrip.yaw - beforeTrip.yaw) < 0.01,
    `${JSON.stringify(beforeTrip)} -> ${JSON.stringify(afterTrip)}`);

  // And a flight comes back over what it found, with the camera's own angle.
  await photoPage.click("#camera-photo");
  await settle(photoPage);
  await photoPage.evaluate(() => document.getElementById("city").focus());
  for (let n = 0; n < 24; n += 1) await photoPage.keyboard.press("w");
  await settle(photoPage);
  const flewTo = await photoPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.eye?.x ?? v.targetX, z: v.eye?.z ?? v.targetZ };
  });
  await photoPage.keyboard.press("Escape");
  await settle(photoPage);
  const landed = await photoPage.evaluate(() => {
    const v = globalThis.CITY.renderer.view;
    return { x: v.targetX, z: v.targetZ, pitch: v.pitch ?? 0, mode: v.mode };
  });
  const travelled = Math.hypot(flewTo.x - beforeTrip.x, flewTo.z - beforeTrip.z);
  check("and a flight comes back over what it found (CG69)",
    travelled > 1
    && Math.hypot(landed.x - flewTo.x, landed.z - flewTo.z) < 2
    && Math.abs(landed.pitch - beforeTrip.pitch) < 0.01,
    `flew ${travelled.toFixed(1)} tiles to ${flewTo.x.toFixed(1)},${flewTo.z.toFixed(1)}; `
    + `landed ${JSON.stringify(landed)} against the camera's own pitch ${beforeTrip.pitch.toFixed(3)}`);

  // Escape leaves, and the mode it returns to is the one it came from.
  await photoPage.click("#camera-photo");
  await settle(photoPage);
  await photoPage.keyboard.press("Escape");
  const left = await photoPage.evaluate(() => globalThis.CITY.renderer.view.mode);
  check("Escape leaves photo mode", left !== "photo", left);
  await photoContext.close();

  // --- the performance card (D1) -------------------------------------------
  // `?perf=1` is a button the player is asked to press and paste the result of,
  // so the thing that has to work is the paste. `?perfHold=1` shortens every
  // step to a second: this gate is checking the card, not measuring anything —
  // `tools/perf_card.mjs` is what measures.
  const cardContext = await browser.newContext({
    viewport: { width: 900, height: 600 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const cardPage = await cardContext.newPage();
  cardPage.on("pageerror", (error) => problems.push(`perf card page error — ${error.message}`));
  await cardPage.goto(`http://127.0.0.1:${port}/index.html?perf=1&perfHold=1`);
  await cardPage.waitForFunction(() => globalThis.PERF_CARD !== undefined, undefined, { timeout: 300000 });
  await cardPage.click("#perf-copy");
  const pasted = await cardPage.evaluate(() => navigator.clipboard.readText());
  let parsed;
  try { parsed = JSON.parse(pasted); } catch (error) { parsed = { error: error.message }; }
  check("the Copy button puts the card on the clipboard as JSON",
    parsed?.kind === "citygrid-perf-card", String(parsed?.error ?? parsed?.kind));
  check("the card carries a row per sweep step",
    Array.isArray(parsed?.steps) && parsed.steps.length === SWEEP.length,
    `${parsed?.steps?.length} of ${SWEEP.length}`);
  // **No row prints a percentile it has no sample for** (D10). The card flagged
  // `thinSample` and printed the p95 anyway, in the same column as a p95 over
  // hundreds of frames: two runs of the street step minutes apart on one commit
  // read 3,966 ms and 467 ms from 39 samples with one 3.3-second bake in them.
  // A pure check on the JSON — it needs no second run.
  const thinWithP95 = (parsed?.steps ?? [])
    .filter((row) => row.thinSample && row.p95 !== undefined)
    .map((row) => `${row.step} (${row.frames} frames)`);
  check("no row carries a p95 over a sample too thin to have one",
    thinWithP95.length === 0, thinWithP95.join(", "));
  // And a row that walked says where it walked, or two cards cannot be put
  // side by side at all.
  const walked = (parsed?.steps ?? []).filter((row) => row.wantedM > 0);
  check("a walking row records where the leg started and ended",
    walked.length > 0 && walked.every((row) => row.walkFrom && row.walkTo),
    walked.map((row) => `${row.step}: ${row.walkFrom ?? "?"} → ${row.walkTo ?? "?"}`).join("; "));

  check("the card names the machine, not only the numbers",
    Boolean(parsed?.machine?.userAgent && parsed?.machine?.deviceClass && parsed?.machine?.tier),
    JSON.stringify(parsed?.machine ?? {}).slice(0, 60));
  // The whole ROW for a step that drew nothing, not its name: "street walk 60m"
  // is the label of a failure whose cause is `entered: false`, or no frames, or
  // a walk that went nowhere — three different problems with one message.
  //
  // And a HELD card is not asked for two frames. This gate drives `?perfHold=1`
  // to shorten a nine-step sweep to one second a step, and the street step on
  // SwiftShader draws a frame every two seconds: `frames: 0` with 156k
  // triangles on the screen is the hold doing its job, not a step that drew
  // nothing. The check that means what its name says is the triangle count.
  const held = (parsed?.heldSeconds ?? 0) > 0;
  const drew = (row) => row.triangles > 0 && (held || row.frames > 1);
  check("the card says whether its steps were held short", parsed?.heldSeconds === 1,
    `heldSeconds ${parsed?.heldSeconds}`);
  // The step COUNT first: `every` is true of no steps, so a card that reported
  // an empty sweep would pass this and say nothing about any frame. Nine is
  // what `perf-sweep.js` runs.
  check("the card has a step for every one the sweep runs",
    (parsed?.steps?.length ?? 0) >= 9, `${parsed?.steps?.length ?? 0} step(s)`);
  check("every step drew something",
    parsed?.steps?.every(drew) === true,
    (parsed?.steps ?? []).filter((r) => !drew(r)).map((r) => JSON.stringify(r)).join(" | "));
  await cardContext.close();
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
console.log(`\n${checks.length} checks — ui smoke ok`);
