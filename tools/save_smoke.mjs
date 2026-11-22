// The N5 gate.
//
// "A city survives close-and-reopen, and the migration corpus still passes."
//
// The first half cannot be tested in node: it needs a real IndexedDB, a real
// page unload, and a real second page load against the same origin. So this
// builds a city, saves it, closes the PAGE (not the browser context, which
// would take the database with it), opens a fresh one, loads, and compares
// state hashes.
//
// The hash is the whole assertion. A city that loads and merely looks similar
// is not a save.

import { chromium } from "playwright";
import { makeStatic } from "../server/static.js";
import { createServer } from "node:http";
import { launchBrowser, started} from "./lib/browser.mjs";

function serve() {
  return createServer(makeStatic());
}

const problems = [];
const checks = [];
function check(name, condition, detail = "") {
  checks.push({ name, ok: Boolean(condition), detail });
  if (!condition) problems.push(`${name}${detail ? ` — ${detail}` : ""}`);
}

/** Build something with enough in it that a dropped field would show up in the
 * hash: roads, all three zones, utilities, buildings, money spent, time passed. */
const BUILD = async () => {
  const { state, renderer } = globalThis.CITY;
  const c = await import("/engine/commands.js");
  // Through the SEAM (W2). The reducer is on the other side of it — a worker
  // thread unless the browser says otherwise — and `CITY.state` is the mirror,
  // so a command applied here would change a copy and leave the simulation
  // playing a different city. The money comes from `?funds=`, for the same
  // reason: it has to be part of the city, not a poke at the copy.
  const apply = (unused, command) => globalThis.CITY.apply(command);
  globalThis.CITY.pause();
  const W = state.width;
  let row = -1;
  for (let y = 12; y < state.height - 10 && row < 0; y += 1) {
    let clear = true;
    for (let x = 8; x < 34; x += 1) {
      for (let dy = -6; dy <= 7; dy += 1) {
        const i = (y + dy) * W + x;
        if (state.tiles.terrain[i] === 3 || state.tiles.terrain[i] === 4) clear = false;
      }
    }
    if (clear) row = y;
  }
  if (row < 0) return { reason: "no dry ground" };
  await apply(state, { type: c.CMD_PLACE_ROAD, actor: 1, runs: [row * W + 8, 26] });
  await apply(state, { type: c.CMD_PLACE_ROAD, actor: 1, runs: [(row + 4) * W + 8, 26] });
  const band = (y0, y1, zone) => {
    const runs = [];
    for (let y = y0; y <= y1; y += 1) runs.push(y * W + 8, 26);
    return apply(state, { type: c.CMD_PAINT_ZONE, actor: 1, runs, zone });
  };
  await band(row + 1, row + 3, 1);
  await band(row - 3, row - 1, 2);
  await band(row + 5, row + 6, 3);
  await apply(state, { type: c.CMD_PLACE_BUILDING, actor: 1, def: "coalPlant", x: 11, y: row - 6 });
  await apply(state, { type: c.CMD_PLACE_BUILDING, actor: 1, def: "groundwaterPump", x: 23, y: row - 6 });
  const wire = [];
  const pipe = [];
  // Beside the plant, never through it (G1, ruling 046): the coal plant is 3x3
  // at (11, row-6), so col 13 is inside it for rows row-6..row-4 — and since a
  // network refuses a building, a run that crosses one is refused WHOLE. That
  // left this city with no power at all: 2 buildings and nobody in it, which
  // only `gates.mjs all` could see.
  for (const spine of [13, 23]) {
    const from = spine === 13 ? row - 3 : row - 5;
    for (let y = from; y <= row + 7; y += 1) { wire.push(y * W + spine, 1); pipe.push(y * W + spine, 1); }
  }
  for (let x = 13; x <= 23; x += 1) { wire.push((row - 3) * W + x, 1); pipe.push((row - 3) * W + x, 1); }
  await apply(state, { type: c.CMD_PLACE_WIRE, actor: 1, runs: wire });
  await apply(state, { type: c.CMD_PLACE_PIPE, actor: 1, runs: pipe });
  // One message for four hundred ticks: the seam takes a count, so a fixture
  // city costs one round trip rather than four hundred.
  await globalThis.CITY.tick(400);
  renderer.worldChanged();
  const { hashState } = await import("/engine/state.js");
  return { row, hash: hashState(state), buildings: state.buildings.length, population: state.population, tick: state.tick };
};

const server = serve();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const browser = await launchBrowser(chromium);
// `?funds=` buys the fixture city: the treasury is part of the city now rather
// than a write to the state object this page holds (W2).
// **Named at the cap, deliberately** (CG65). `city=` is the link's city name
// (`options-model.js`), and "The Great Metropolis of X" is 25 bytes against a
// 24-byte cap whose cut lands on a space: `sanitiseText` trimmed BEFORE the cut
// and left the space in, `fromSave` sanitised the stored options again and
// trimmed again, and the city's own save was refused as "save does not match
// its own hash". So every row below — save, load, export, import, the slot
// buttons — now runs on the city that could not be loaded, and the name is
// asserted on arrival so that a future edit to this URL cannot quietly remove
// the coverage.
const CITY_NAME = "The Great Metropolis of X";
const url = `http://127.0.0.1:${port}/index.html?seed=1003&size=64&lock=0&funds=9000000`
  + `&city=${encodeURIComponent(CITY_NAME)}`;

try {
  // One CONTEXT throughout: it owns the origin's storage. Closing the context
  // would take IndexedDB with it and the test would prove nothing.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });

  // --- session one: build and save -----------------------------------------
  const first = await context.newPage();
  first.on("pageerror", (e) => problems.push(`session 1 — ${e.message}`));
  await first.goto(url);
  await started(first);

  const named = await first.evaluate(() => globalThis.CITY.state.options.cityName);
  check("the city was founded with the name the link asked for, cut and trimmed (CG65)",
    named === "The Great Metropolis of" && named === named.trim(), `"${named}"`);

  const built = await first.evaluate(BUILD);
  check("the fixture city is worth saving", !built.reason && built.buildings > 2,
    built.reason ?? `${built.buildings} buildings, pop ${built.population}, tick ${built.tick}`);

  const storageOk = await first.evaluate(async () => {
    const { available } = await import("/client/storage/db.js");
    return available();
  });
  check("IndexedDB is available to the page", storageOk);

  const saved = await first.evaluate(() => globalThis.CITY.save("slot1"));
  check("saving reports success", saved === true, String(saved));

  const exported = await first.evaluate(() => globalThis.CITY.exportSave());
  check("export produces a file with something in it", exported.length > 500, `${exported.length} bytes`);

  // Close the PAGE. This is the "closed tab" the gate is about.
  await first.close();

  // --- session two: a fresh page, same origin -------------------------------
  const second = await context.newPage();
  second.on("pageerror", (e) => problems.push(`session 2 — ${e.message}`));
  await second.goto(url);
  await started(second);

  // Stop the clock FIRST. Every hash below is compared against one taken in
  // another session, and a tick landing between a load and its hash makes this
  // gate fail for a reason that has nothing to do with saving.
  await second.evaluate(() => globalThis.CITY.pause());
  const freshHash = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  check("a fresh session starts a different city", freshHash !== built.hash,
    "the new session already had the saved city, so the load below proves nothing");

  // --- CG68: a new session does not take the city you were playing ----------
  //
  // Session one ticked 400, so there is an autosave on disk and it is city A's.
  // This session is a FRESH city on the same link — exactly "Start this city" —
  // and before the fix its first change wrote the autosave slot, because
  // `lastAutosaveTick` began undefined and `shouldAutosave` read that as "yes".
  // Continue then offered a city with nothing in it. Measured as the slot's own
  // summary, before and after the first ticks of the new session.
  const autoBefore = await second.evaluate(async () => {
    const { getSave } = await import("/client/storage/db.js");
    const record = await getSave("autosave");
    return record ? { tick: record.summary.tick, pop: record.summary.population } : undefined;
  });
  check("session one left an autosave for this one to leave alone (CG68)",
    autoBefore !== undefined && autoBefore.tick >= 144, JSON.stringify(autoBefore));
  const autoAfter = await second.evaluate(async () => {
    await globalThis.CITY.tick(3);
    await new Promise((done) => setTimeout(done, 600));
    const { getSave } = await import("/client/storage/db.js");
    const record = await getSave("autosave");
    return record ? { tick: record.summary.tick, pop: record.summary.population } : undefined;
  });
  check("a fresh session's first ticks do not overwrite the previous city's autosave (CG68)",
    autoAfter !== undefined && autoAfter.tick === autoBefore?.tick,
    `${JSON.stringify(autoBefore)} → ${JSON.stringify(autoAfter)}`);

  // --- CG68b: and hiding the tab writes one ---------------------------------
  //
  // `specs/plan.md` §2.7 has promised an autosave "on visibility loss" since
  // the plan was written and no client has ever listened for it. CG68 (above)
  // is why that matters: a session's first autosave waits a game YEAR on
  // purpose, so the tab closed inside that year took everything with it.
  //
  // The hide is SYNTHETIC — `document.visibilityState` is read-only and there
  // is no way to make a headless tab genuinely hidden from here — so the
  // property is redefined and the real event dispatched. What that does and
  // does not prove is worth being exact about: it proves the listener exists,
  // reads the state, applies CG68's rule and writes the record. It does not
  // prove the browser fires the event, which is the one part no gate can test
  // and the spec can.
  const hidden = await second.evaluate(async () => {
    const { getSave } = await import("/client/storage/db.js");
    const before = (await getSave("autosave"))?.summary?.tick ?? -1;
    // Something to lose: a few ticks since the session's baseline.
    await globalThis.CITY.tick(7);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 700));
    const after = (await getSave("autosave"))?.summary?.tick ?? -1;
    const city = globalThis.CITY.state.tick;
    // And back, so the rest of this gate runs on a visible page.
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    return { before, after, city };
  });
  // **And it is CG68's rule that decides, not the departure.** This session is
  // a FRESH city and the slot holds session one's four-hundred-tick city, so
  // hiding the tab must write NOTHING — the first cut of this wrote eleven
  // ticks of nothing over it, which is CG68 re-opened at the door, and this row
  // is the one that caught it.
  check("hiding a fresh tab does not take the long city's autosave (CG68b)",
    hidden.after === hidden.before,
    `autosave at ${hidden.before} → ${hidden.after}, city at ${hidden.city}`);

  // **And the city whose slot it IS gets its departure autosave.** Session one's
  // city is loaded back (the slot holds it, at tick 402), played a little, and
  // hidden: now the record is ours to update and the tab's departure is what
  // writes it — which is the whole promise of §2.7 and the case the game-year
  // clock cannot cover.
  const ours = await second.evaluate(async () => {
    const { getSave } = await import("/client/storage/db.js");
    await globalThis.CITY.load("autosave");
    const before = (await getSave("autosave"))?.summary?.tick ?? -1;
    await globalThis.CITY.tick(9);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 700));
    const after = (await getSave("autosave"))?.summary?.tick ?? -1;
    const city = globalThis.CITY.state.tick;
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    return { before, after, city };
  });
  check("hiding the tab writes the autosave of the city whose slot it is (CG68b)",
    ours.after === ours.city && ours.after > ours.before,
    `autosave at ${ours.before} → ${ours.after}, city at ${ours.city}`);

  // And twice over: a player who alt-tabs with nothing played in between must
  // not rewrite the record, which is the same rule the clock keeps.
  const again = await second.evaluate(async () => {
    const { getSave } = await import("/client/storage/db.js");
    const was = await getSave("autosave");
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 500));
    const now = await getSave("autosave");
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    return { was: was?.savedAt ?? 0, now: now?.savedAt ?? 0 };
  });
  check("and hiding it again with nothing played writes nothing (CG68b)",
    again.now === again.was, `savedAt ${again.was} → ${again.now}`);

  const listed = await second.evaluate(async () => {
    const { listSaves } = await import("/client/storage/db.js");
    return (await listSaves()).map((r) => r.slot);
  });
  check("the save survived the closed tab", listed.includes("slot1"), `slots: ${listed.join(", ") || "none"}`);

  const loaded = await second.evaluate(() => globalThis.CITY.load("slot1"));
  const loadedHash = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  check("loading reports success", loaded === true, String(loaded));
  check("the loaded city is the SAME city, hash for hash", loadedHash === built.hash,
    `${built.hash} → ${loadedHash}`);

  const after = await second.evaluate(() => ({
    buildings: globalThis.CITY.state.buildings.length,
    population: globalThis.CITY.state.population,
    tick: globalThis.CITY.state.tick,
  }));
  check("the loaded city has the buildings back", after.buildings === built.buildings,
    `${built.buildings} → ${after.buildings}`);
  check("the loaded city is at the right date", after.tick === built.tick, `${built.tick} → ${after.tick}`);

  // --- the renderer must be looking at the NEW city -------------------------
  // A load that updates state but leaves the renderer drawing the old one is
  // the bug this catches: the numbers are right and the picture is wrong.
  const drawn = await second.evaluate(() => {
    globalThis.CITY.renderer.draw({});
    return globalThis.CITY.renderer.stats.instances;
  });
  check("the renderer redraws the loaded city", drawn > 20, `${drawn} instances`);

  // --- import ---------------------------------------------------------------
  const importedOk = await second.evaluate((text) => globalThis.CITY.importSave(text), exported);
  const importedHash = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  check("an exported file imports back to the same city", importedOk === true && importedHash === built.hash,
    `${built.hash} → ${importedHash}`);

  const refused = await second.evaluate(() => globalThis.CITY.importSave('{"game":"something-else"}'));
  check("import refuses a foreign file", refused === false);

  // --- autosave -------------------------------------------------------------
  const auto = await second.evaluate(async () => {
    globalThis.CITY.resume();
    // Run a game year's worth of ticks by hand so the autosave interval passes
    // without waiting a real minute for the clock — through the seam, which is
    // where the simulation is (W2).
    await globalThis.CITY.tick(200);
    await new Promise((r) => setTimeout(r, 1200));
    const { listSaves } = await import("/client/storage/db.js");
    return (await listSaves()).map((r) => r.slot);
  });
  check("the autosave takes its own slot and not a manual one", auto.includes("autosave"),
    `slots: ${auto.join(", ")}`);
  check("the autosave did not overwrite slot1", auto.includes("slot1"), `slots: ${auto.join(", ")}`);

  // --- and through the BUTTONS, with no keyboard (K7) ------------------------
  //
  // Everything above drives `CITY.save` and `CITY.load` — the seam — and that
  // is why nobody noticed that loading a slot was `shift`-click for four
  // waves: a phone can save to a slot and could never load one, and no gate
  // ever pressed the controls a player presses. This block does, with the
  // mouse alone: Save to · Slot 2, then Load from · Slot 2, and the city that
  // comes back has to be the one that went in.
  /** The saves drawer, open — and not toggled shut if it already is. The first
   * cut of this block clicked the rail twice and spent 43 retries waiting for a
   * button inside a drawer it had just closed. */
  const openSaves = () => second.evaluate(() => {
    const open = document.querySelector("#rail-saves")?.getAttribute("aria-expanded") === "true";
    if (!open) document.querySelector("#rail-saves")?.click();
  });
  await openSaves();
  const rows = await second.evaluate(() => ({
    save: document.querySelectorAll(".saves-save .slot").length,
    load: document.querySelectorAll(".saves-load .slot").length,
    modifier: /shiftKey/.test(document.querySelector("#rail-saves")?.outerHTML ?? ""),
    emptyDisabled: [...document.querySelectorAll(".saves-load .slot")]
      .filter((b) => b.disabled).map((b) => b.dataset.slot),
    // **The other arm of CG66.** In a room the load row and Import are locked
    // (`data-locked="room"`, asked in `room_smoke`), and "locked in a room" is
    // only a finding if the same controls are free everywhere else — a flag
    // read from the wrong place would lock a singleplayer city's drawer and
    // every other row here would still pass.
    locked: [...document.querySelectorAll(".hud-saves [data-locked]")]
      .map((b) => b.id || b.className),
  }));
  check("the saves drawer has a row to save to and a row to load from",
    rows.save >= 3 && rows.load >= 4, JSON.stringify(rows));
  check("and an empty slot is disabled on the load row, not missing from it",
    rows.emptyDisabled.length > 0, `disabled: ${rows.emptyDisabled.join(", ") || "none"}`);
  check("and nothing in a singleplayer drawer is locked to a room (CG66)",
    rows.locked.length === 0, rows.locked.join(", ") || "none");

  // --- and the three slots are three cities, by hand ------------------------
  //
  // **Slot 3 had never been pressed** (the control census, 2026-11-19): this
  // gate drove `slot1` and the autosave, and `SLOTS.manual` has had three
  // members since the drawer was built. A player who keeps three cities is the
  // reason there are three, and the question a single slot cannot ask is
  // whether they are SEPARATE: the first cut of the drawer keyed every button
  // to one record would pass every check above.
  //
  // Through the drawer's own buttons, not `CITY.save(...)`: the id is
  // `save-<slot>`, which is the one thing a hand and a gate must agree about.
  //
  // **After the empty-slot claim above, and that is not an accident**: filling
  // slots 2 and 3 leaves no empty slot for *"an empty slot is disabled on the
  // load row"* to find, and the first cut of this block — two hundred lines
  // earlier — turned that row red. A step that changes the city changes what
  // the steps after it can ask (`measurement-steps-must-not-inherit`).
  const threeSlots = await second.evaluate(async () => {
    const { listSaves } = await import("/client/storage/db.js");
    const seat = 1;
    const treasury = () => globalThis.CITY.state.players.find((p) => p.seat === seat).treasury;
    const open = () => {
      const rail = document.querySelector("#rail-saves");
      if (rail?.getAttribute("aria-expanded") !== "true") rail?.click();
    };
    const out = { pressed: [], ticks: {} };
    for (const slot of ["slot2", "slot3"]) {
      // A different city in each: ticks move the clock, which is in the hash.
      await globalThis.CITY.tick(5);
      open();
      const button = document.querySelector(`#save-${slot}`);
      if (!button) { out.pressed.push(`${slot}: no button`); continue; }
      button.click();
      await new Promise((r) => setTimeout(r, 300));
      out.pressed.push(`${slot}: pressed`);
      out.ticks[slot] = globalThis.CITY.state.tick;
    }
    const records = await listSaves();
    out.slots = records.map((r) => r.slot).sort();
    out.treasury = treasury();
    return out;
  });
  check("the drawer's own buttons write slot 2 and slot 3",
    ["slot1", "slot2", "slot3"].every((s) => threeSlots.slots?.includes(s)),
    `${threeSlots.pressed.join(", ")} → slots ${threeSlots.slots?.join(", ")}`);

  // And they are three DIFFERENT cities: slot 3 was saved five ticks after
  // slot 2, so a drawer that wrote one record under three names reads the same
  // tick back from both.
  const slotTicks = await second.evaluate(async () => {
    const { getSave } = await import("/client/storage/db.js");
    const out = {};
    for (const slot of ["slot2", "slot3"]) {
      const record = await getSave(slot);
      out[slot] = record?.save?.tick ?? record?.tick ?? -1;
    }
    return out;
  });
  check("and slot 2 and slot 3 are two cities, not one record twice",
    slotTicks.slot2 > 0 && slotTicks.slot3 > slotTicks.slot2,
    `slot2 at tick ${slotTicks.slot2}, slot3 at ${slotTicks.slot3}`);

  // A city worth telling apart from the one in slot1.
  await second.evaluate(() => globalThis.CITY.resume());
  await second.waitForTimeout(600);
  await second.evaluate(() => globalThis.CITY.pause());
  const beforeSave = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  await second.click("#save-slot2");
  // **Wait for the LOAD button to come alive**, which is the save landing in
  // the browser's store and the drawer hearing about it — a fixed pause here
  // was a gate waiting on a write it had not asked about.
  await second.waitForSelector("#load-slot2:not([disabled])", { timeout: 15000 });
  // Change the city again, so loading has something to undo.
  await second.evaluate(() => globalThis.CITY.resume());
  await second.waitForTimeout(900);
  await second.evaluate(() => globalThis.CITY.pause());
  const drifted = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  check("the city moved on after the save, so the load has something to prove",
    drifted !== beforeSave, `${beforeSave} → ${drifted}`);
  await openSaves();
  await second.click("#load-slot2");
  await second.waitForTimeout(600);
  const afterLoad = await second.evaluate(async () => {
    const { hashState } = await import("/engine/state.js");
    return hashState(globalThis.CITY.state);
  });
  check("the Load button brings back the city the Save button put there, with no keyboard",
    afterLoad === beforeSave, `saved ${beforeSave}, loaded ${afterLoad}`);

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
console.log(`\n${checks.length} checks — save smoke ok`);
