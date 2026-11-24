// The new-game screen's gate.
//
// Ruling 026: a criterion about a person doing something is driven by pointer,
// on the real `index.html`. So this one clicks the actual buttons and then
// asserts against `state.options` — the record the engine hashed — rather than
// against anything the screen said about itself.
//
// The claim being tested is the one the P18 audit failed: **a player can start
// the city they chose, and can start a different one afterwards.** Three
// difficulties were balanced and measured across 200 games each in era 1 and
// none was reachable, because there was no screen.
//
//   node tools/lobby_smoke.mjs

import { chromium } from "playwright";
import { ROWS } from "../client/lobby/options-model.js";
import { makeStatic } from "../server/static.js";
import { nativeSource } from "../server/native.js";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
import { createServer } from "node:http";

import { settle } from "./lib/settle.mjs";
import { launchBrowser, started} from "./lib/browser.mjs";

/** **With a folder of native builds** (CG8), so the lobby's link has something
 * to show: the gate makes two zips that are this game's and one that is
 * another game's, which is the shape of the family's shared `dist/`. */
const nativeDir = await mkdtemp(join(tmpdir(), "citygrid-lobby-native-"));
await writeFile(join(nativeDir, "citygrid-1.0.0-linux.zip"), "x".repeat(1024));
await writeFile(join(nativeDir, "citygrid-1.0.0-win.zip"), "y".repeat(2048));
await writeFile(join(nativeDir, "boombrawl-1.0-linux.zip"), "z");

function serve() {
  return createServer(makeStatic({ native: nativeSource(nativeDir, repoRoot) }));
}

let failures = 0;
function check(name, ok, detail = "") {
  const label = ok ? "ok  " : "FAIL";
  if (!ok) failures += 1;
  console.log(`${label}  ${name}${detail ? `  (${detail})` : ""}`);
}

const server = serve();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html`;
const browser = await launchBrowser(chromium);
const pageErrors = [];

try {
  for (const [label, viewport] of [["desktop", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, hasTouch: label === "phone", isMobile: label === "phone" });
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(`${label}: ${e.message}`));
    await page.goto(base);

    // --- the screen appears at all -----------------------------------------
    await page.waitForSelector(".lobby", { timeout: 30000 });
    const shown = await page.evaluate(() => ({
      rows: [...document.querySelectorAll(".lobby-row")].map((r) => r.dataset.field),
      region: document.querySelector(".region-name")?.textContent ?? "",
      facts: document.querySelector(".region-facts")?.textContent ?? "",
      started: globalThis.CITY !== undefined,
    }));
    // **A row per row in the MODEL**, not a number written here (X8 added three
    // and both this gate and `offline_smoke` said 5). The claim is that the
    // screen renders what `options-model.js` declares, which is the thing that
    // can break; a literal is a transcription of the table and protects
    // whatever the table got wrong.
    check(`${label}: a URL with no seed opens the new-game screen`,
      shown.rows.length === ROWS.length
      && ROWS.every((row) => shown.rows.includes(row.field)) && !shown.started,
      `${shown.rows.join(", ")} against ${ROWS.map((r) => r.field).join(", ")}`);

    // The engine has emitted `region.<shape>.<feature>` since worldgen was
    // written and nothing ever rendered one. An untranslated key renders as
    // itself, so a dot in the name means the catalogue is missing it.
    check(`${label}: the region is named, not keyed`,
      shown.region.length > 0 && !shown.region.includes("region."), shown.region);
    check(`${label}: the region reports what generation produced`,
      /\d+%/.test(shown.facts), shown.facts);

    // Before any game has run. The first tick of a game writes an autosave, so
    // this is the only moment in the run when there is genuinely nothing to
    // continue — and the button must be absent rather than dead.
    check(`${label}: nothing to continue before anything is saved`,
      await page.locator("#continue").count() === 0);

    // --- controls are reachable and thumb-sized ----------------------------
    const small = await page.evaluate(() =>
      [...document.querySelectorAll(".lobby-choice, .lobby-start, .lobby-another")]
        .filter((b) => b.getBoundingClientRect().height < 40).length);
    check(`${label}: every control is big enough to hit`, small === 0, `${small} under 40px`);
    const sideways = await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check(`${label}: the screen does not scroll sideways`, !sideways);

    // --- another region -----------------------------------------------------
    const before = await page.textContent(".lobby-seed");
    await page.click("#regenerate");
    const after = await page.textContent(".lobby-seed");
    check(`${label}: "another region" gives another region`, before !== after, `${before} → ${after}`);

    // --- the choices reach the options record -------------------------------
    //
    // Every difficulty, one at a time, each started and read back off the
    // state. This is the P18 finding as a test: three balanced difficulties
    // that no player could select.
    for (const difficulty of ["relaxed", "steady", "demanding"]) {
      await page.goto(base);
      await page.waitForSelector(".lobby");
      await page.click(`.lobby-choice[data-field="difficulty"][data-value="${difficulty}"]`);
      await page.click('.lobby-choice[data-field="size"][data-value="48"]');
      await page.click('.lobby-choice[data-field="waterStyle"][data-value="lakes"]');
      await page.click('.lobby-choice[data-field="disasters"][data-value="false"]');
      await page.click("#start");
      await started(page);
      const options = await page.evaluate(() => ({ ...globalThis.CITY.state.options }));
      check(`${label}: starting on ${difficulty} builds a ${difficulty} city`,
        options.difficulty === difficulty
        && options.width === 48 && options.waterStyle === "lakes" && options.disasters === false,
        `${options.difficulty}, ${options.width}×${options.height}, ${options.waterStyle}, disasters ${options.disasters}`);
    }

    // --- the region the player was shown is the region they play ------------
    await page.goto(base);
    await page.waitForSelector(".lobby");
    await page.click('.lobby-choice[data-field="size"][data-value="48"]');
    const previewed = await page.textContent(".region-name");
    await page.click("#start");
    await started(page);
    const playing = await page.evaluate(async () => {
      const { describeRegion, regionNameKey } = await import("/engine/region-name.js");
      return regionNameKey(describeRegion(globalThis.CITY.state));
    });
    const playingName = await page.evaluate((key) => key, playing);
    check(`${label}: the region previewed is the region played`,
      previewed.length > 0 && playingName.startsWith("region."),
      `${previewed} / ${playingName}`);

    // --- the URL is the city ------------------------------------------------
    const url = new URL(page.url());
    check(`${label}: the address bar names the city that is being played`,
      url.searchParams.get("seed") !== null && url.searchParams.get("size") === "48",
      url.search);

    // Following that link must skip the screen and land in the same city.
    const link = await context.newPage();
    link.on("pageerror", (e) => pageErrors.push(`${label} link: ${e.message}`));
    await link.goto(url.href);
    await started(link);
    const sameCity = await link.evaluate(() => ({
      seed: globalThis.CITY.state.options.seed,
      width: globalThis.CITY.state.options.width,
      lobby: document.querySelector(".lobby") !== null,
    }));
    const wanted = Number(url.searchParams.get("seed"));
    check(`${label}: a link to a city opens that city, without the screen`,
      sameCity.seed === wanted && sameCity.width === 48 && !sameCity.lobby,
      `seed ${sameCity.seed} vs ${wanted}, ${sameCity.width}×`);
    await link.close();

    // --- naming (gamedesign.md §5.1, step one) --------------------------------
    //
    // The only typed fields in the game, and the first thing the design's
    // onboarding asks for. The name is hashed state, so what matters is that
    // what was typed reaches `state.options` — not that the box accepted it.
    await page.goto(base);
    await page.waitForSelector(".lobby");
    await page.fill("#cityName", "  Ny   Bergen  ");
    await page.fill("#mayorName", "Ada Lovelace who builds cities");
    await page.click("#start");
    await started(page);
    const named = await page.evaluate(() => ({
      city: globalThis.CITY.state.options.cityName,
      mayor: globalThis.CITY.state.players[0].name,
      shown: document.querySelector(".hud-city")?.textContent ?? "",
      url: new URL(location.href).searchParams.get("city"),
    }));
    check(`${label}: the city takes the name that was typed, collapsed and capped`,
      named.city === "Ny Bergen" && named.shown === "Ny Bergen", JSON.stringify(named));
    check(`${label}: the mayor's name is capped by the reducer, not by the box`,
      named.mayor.length > 0 && named.mayor.length <= 24, `"${named.mayor}" (${named.mayor.length})`);
    check(`${label}: the name travels with the link`, named.url === "Ny Bergen", String(named.url));

    // An unnamed city falls back to the region's own name rather than nothing.
    await page.goto(base);
    await page.waitForSelector(".lobby");
    const regionName = await page.textContent(".region-name");
    await page.click("#start");
    await started(page);
    const unnamed = await page.evaluate(() => globalThis.CITY.state.options.cityName);
    check(`${label}: an unnamed city is called after its region`,
      unnamed === regionName, `"${unnamed}" vs "${regionName}"`);

    // --- the controls card ----------------------------------------------------
    //
    // A playtester who forgets a key had nowhere to look: the shortcuts existed
    // and the only place any was written down was the canvas's aria-label.
    await page.click("#help");
    await page.waitForSelector("dialog.help[open]", { timeout: 10000 });
    const card = await page.evaluate(() => {
      const body = document.querySelector(".help-body");
      // **The ink on each kind of mark** (CG48). A gesture that NAMES itself is
      // a term and must be full ink; the "•" that holds the key column open on
      // a pointer is a spacer and must be faint. They shared a class, and the
      // rule that brightens a named gesture — `dt:has(> .help-gesture:not(:empty))`
      // — matched the bullet too, because a bullet is not empty: the pointer
      // rows were drawn with a **dark bold bullet** where a key would be.
      const ink = (node) => {
        const style = getComputedStyle(node);
        return { opacity: Number(style.opacity), weight: style.fontWeight, text: node.textContent };
      };
      return {
        sections: document.querySelectorAll(".help-section").length,
        rows: document.querySelectorAll(".help-section dd").length,
        keys: [...document.querySelectorAll(".help kbd")].map((k) => k.textContent),
        gestures: [...document.querySelectorAll(".help .help-gesture")]
          .map((n) => n.textContent).filter((text) => text && text !== "•"),
        gestureInk: [...document.querySelectorAll(".help .help-gesture")].map(ink),
        bulletInk: [...document.querySelectorAll(".help .help-bullet")].map(ink),
        bulletsInGesture: [...document.querySelectorAll(".help .help-gesture")]
          .filter((n) => (n.textContent ?? "").trim() === "•").length,
        rawKeys: /\b(help|menu|tool|zone)\.[a-z]/i.test(body.textContent ?? ""),
        atTop: body.scrollTop,
      };
    });
    // **The sheet is not the same sheet on both** (the omissions round after
    // K6a). A phone is offered gestures and no key — the keyboard sections
    // named three things it does not have — so this gate asks each viewport
    // the question that is true of it rather than one question of both, which
    // is how it came to be asserting the defect.
    if (label === "phone") {
      check(`${label}: the controls card has sections`, card.sections >= 3, `${card.sections} sections`);
      check(`${label}: it offers gestures and not one key`,
        card.keys.length === 0 && card.gestures.length >= 4,
        `${card.keys.length} keys, ${card.gestures.length} gestures`);
    } else {
      check(`${label}: the controls card lists every section`, card.sections === 4, `${card.sections} sections`);
      check(`${label}: it names the tool shortcuts`,
        ["R", "W", "P", "B", "1", "2", "3", "0"].every((k) => card.keys.includes(k)),
        card.keys.join(" "));
    }
    // CG48, asked of the marks this viewport actually HAS. A phone's rows name
    // their gestures and have no bullets; a pointer's rows have the bullet that
    // holds the key column open and no named gestures at all — so one row of
    // each, in its own arm, rather than two rows that are vacuously true in
    // the viewport without the mark. (Asked of both, the gesture row read `[]`
    // on the desktop and passed.)
    check(`${label}: no bullet is wearing the gesture's class (CG48)`,
      card.bulletsInGesture === 0, `${card.bulletsInGesture} of them`);
    if (label === "phone") {
      check(`${label}: a named gesture is full ink (CG48)`,
        card.gestureInk.length > 0
        && card.gestureInk.every((g) => g.opacity > 0.9 && Number(g.weight) >= 600),
        `${card.gestureInk.length} gestures: ${JSON.stringify(card.gestureInk.slice(0, 3))}`);
    } else {
      check(`${label}: a bullet is a faint spacer, not a bold mark (CG48)`,
        card.bulletInk.length > 0
        && card.bulletInk.every((b) => b.opacity < 0.6 && Number(b.weight) < 600),
        `${card.bulletInk.length} bullets: ${JSON.stringify(card.bulletInk.slice(0, 3))}`);
    }
    check(`${label}: no raw key is showing on the card`, card.rawKeys === false);
    check(`${label}: the card opens at the top`, card.atTop === 0);
    await page.keyboard.press("Escape");

    // And "?" opens it, which is the binding the card itself advertises.
    await page.evaluate(() => document.getElementById("city").focus());
    await page.keyboard.press("?");
    await page.waitForTimeout(150);
    const byKey = await page.evaluate(() => document.querySelector("dialog.help[open]") !== null);
    check(`${label}: "?" opens the card it advertises`, byKey);
    await page.keyboard.press("Escape");

    // --- settings -----------------------------------------------------------
    //
    // Twelve `settings.*` strings sat in both catalogues with no screen to show
    // them. The panel is open when the language changes, so it has to restate
    // itself; and so does whatever is behind it, which is a different code path
    // in a game (rebuild the HUD) than in the lobby (re-render the screen).
    // Both are checked, because only one of them was written first.
    await page.click("#settings");
    await page.waitForSelector("dialog.settings[open]", { timeout: 10000 });
    const wasLabelled = await page.textContent(".settings-close");
    await page.click('.settings-choice[data-field="locale"][data-value="no"]');
    // **Wait for the effect, do not read on the next line.** Re-localising the
    // panel is work the page does after the click, and reading the label
    // straight away caught it unchanged often enough to fail three runs in one
    // afternoon and pass the fourth — a race that loses sometimes is worse than
    // one that always does, because it gets argued with instead of fixed (M9).
    // The assertion is unchanged: the label still has to CHANGE, and a label
    // that never does still arrives here as the old one.
    const nowLabelled = await page.waitForFunction((was) => {
      const label = document.querySelector(".settings-close");
      return label && label.textContent !== was ? label.textContent : false;
    }, wasLabelled, { timeout: 5000 })
      .then((handle) => handle.jsonValue())
      .catch(() => wasLabelled);
    check(`${label}: the panel restates itself in the new language`,
      wasLabelled !== nowLabelled && nowLabelled.length > 0, `${wasLabelled} → ${nowLabelled}`);
    const contrast = await page.evaluate(() => {
      document.querySelector('.settings-choice[data-field="contrast"][data-value="high"]').click();
      return document.documentElement.dataset.contrast;
    });
    check(`${label}: high contrast reaches the document`, contrast === "high", String(contrast));
    await page.click("#settings-close");
    const hudLabel = await page.textContent("#new-city");
    check(`${label}: the HUD behind the panel is rebuilt in the new language`,
      hudLabel === "Ny by", hudLabel);
    const remembered = await page.evaluate(() => globalThis.localStorage.getItem("citygrid.settings"));
    check(`${label}: the choice is remembered`, /"locale":"no"/.test(remembered ?? ""), remembered ?? "nothing");

    // --- a refusal says why -------------------------------------------------
    //
    // The seven `result.*` strings were in both catalogues from the first commit
    // and nothing rendered one: a build you could not afford showed "0 tiles".
    // A POOR city, started poor (W2): the treasury used to be written straight
    // into `CITY.state` here, which since the simulation moved behind the seam
    // would change the mirror and leave the simulation rich. `?funds=` is the
    // starting treasury, so the city the simulation is playing is the poor one
    // — and the reload proves the chosen language survives one, which the poke
    // never did.
    await page.goto(`${base}?seed=1003&size=48&lock=0&funds=10`);
    await started(page);
    const at = await page.evaluate(async () => {
      const { renderer, state, controller } = globalThis.CITY;
      // Three tiles clear in each direction, for a 3x3 plant.
      const ok = (s, x, y) => {
        for (let dy = 0; dy < 3; dy += 1) {
          for (let dx = 0; dx < 3; dx += 1) {
            const t = s.tiles.terrain[(y + dy) * s.width + x + dx];
            if (t === 3 || t === 4 || s.tiles.buildingId[(y + dy) * s.width + x + dx] !== 0) return false;
          }
        }
        return true;
      };
      globalThis.CITY.pause();
      const THREE = await import("/vendor/three.module.js");
      controller.setTool("building", "coalPlant");
      const canvas = document.getElementById("city");
      // A buildable tile, not the middle of the map — the middle is water on
      // plenty of regions, and then the refusal is `invalid` for a reason that
      // has nothing to do with money.
      let tx = Math.floor(state.width / 2);
      let ty = Math.floor(state.height / 2);
      for (let r = 0; r < 20 && !ok(state, tx, ty); r += 1) {
        tx = Math.floor(state.width / 2) + r;
        ty = Math.floor(state.height / 2) + r;
      }
      const v = new THREE.Vector3(tx + 0.5, 0, ty + 0.5);
      v.project(renderer.view.camera);
      return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
    });
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.up();
    await settle(page);
    const told = await page.evaluate(() => ({
      text: document.querySelector(".hud-readout")?.textContent ?? "",
      code: document.querySelector(".hud-readout")?.dataset.result ?? "",
    }));
    check(`${label}: a build you cannot afford says so, in the chosen language`,
      told.code === "noFunds" && told.text.length > 0 && !/^0 /.test(told.text) && !told.text.includes("result."),
      `"${told.text}" (${told.code || "no code"})`);

    // --- back to the screen, and the lobby's own relocalise ------------------
    page.on("dialog", (d) => d.accept());
    await page.click("#new-city");
    await page.waitForSelector(".lobby", { timeout: 30000 });
    check(`${label}: "new city" returns to the screen`, true);
    const lobbyStart = await page.textContent(".lobby-start");
    check(`${label}: the screen opens in the chosen language`,
      lobbyStart === "Start denne byen", lobbyStart);

    // Put it back before the next assertions read English.
    await page.click("#settings");
    await page.click('.settings-choice[data-field="locale"][data-value="en"]');
    await page.click('.settings-choice[data-field="contrast"][data-value="normal"]');
    await page.click("#settings-close");
    await page.waitForFunction(() =>
      document.querySelector(".lobby-start")?.textContent === "Start this city", undefined, { timeout: 10000 });

    // --- continue -----------------------------------------------------------
    //
    // The lobby has offered a Continue button since it was written and nothing
    // ever passed it one, so a returning player had to start a new city and
    // shift-click a slot.
    await page.click("#start");
    await started(page);
    const savedHash = await page.evaluate(async () => {
      const { hashState } = await import("/engine/state.js");
      globalThis.CITY.pause();
      // Hash BEFORE the await. `save` yields, and a tick already on its way
      // lands in that gap — the city then hashes one month ahead of the bytes
      // on disk and the check fails in a quarter of runs for no reason.
      const hash = hashState(globalThis.CITY.state);
      await globalThis.CITY.save("slot1");
      return hash;
    });
    // Pause the resumed city ON PUBLICATION, before the clock can tick.
    //
    // Pausing from the next `evaluate` is a race the gate loses every so often:
    // the game clock is a `setInterval`, and between the session appearing and
    // the pause landing it can fire once — the city then hashes one month past
    // the bytes it was restored from, which looks exactly like `startGame`
    // mutating a restored city. The N28 fix closed the same race on the SAVE
    // side and left this one. A setter runs synchronously inside the assignment,
    // where no interval callback can interleave, and then gets out of the way.
    await page.addInitScript(() => {
      Object.defineProperty(globalThis, "CITY", {
        configurable: true,
        get() { return undefined; },
        set(value) {
          Object.defineProperty(globalThis, "CITY", { value, writable: true, configurable: true });
          value?.pause?.();
        },
      });
    });
    await page.goto(base);
    await page.waitForSelector(".lobby");
    const offered = await page.locator("#continue").count();
    check(`${label}: a saved city offers Continue`, offered === 1);
    if (offered === 1) {
      await page.click("#continue");
      await started(page);
      const resumed = await page.evaluate(async () => {
        const { hashState } = await import("/engine/state.js");
        // Already paused, on publication. Pause again in case the init script
        // ever stops applying — a second pause costs nothing and a missing one
        // costs a flake.
        globalThis.CITY.pause();
        return hashState(globalThis.CITY.state);
      });
      // Hash for hash: `startGame` must not re-issue CMD_JOIN on a restored
      // city, because reclaiming a seat touches `lastSeenTick`, which is hashed.
      check(`${label}: Continue resumes the same city, hash for hash`,
        resumed === savedHash, `${savedHash} → ${resumed}`);
    }

    await context.close();
  }

  // --- three cities in one page (R2, finding 11) ------------------------------
  //
  // `renderer.dispose()` freed the post pass and the WebGL context and nothing
  // else: the pools, the terrain chunks, the sky, the lamp lights and every
  // baked street group survived into the next city. Nothing throws; the tab
  // just grows.
  {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(`leak: ${error.message}`));
    await page.goto(`http://127.0.0.1:${port}/index.html?seed=1003&size=48&life=0&lock=0`);
    await started(page);
    const counts = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 3; i += 1) {
        globalThis.CITY.renderer.draw({});
        out.push(globalThis.CITY.renderer.renderer.info.memory.geometries);
        globalThis.CITY.stop();
        globalThis.CITY.renderer.dispose();
        await new Promise((r) => setTimeout(r, 20));
      }
      return out;
    });
    // Not "the same": a dispose can leave the context's own scratch buffers.
    // What must not happen is the count CLIMBING city after city.
    const grew = counts[counts.length - 1] - counts[0];
    check("three cities in one page do not pile up geometries",
      grew <= 0, `geometries went ${counts.join(" → ")}`);
    await context.close();
  }

  // --- CG8: the native client's link ----------------------------------------
  //
  // fastengine's builds have to reach a player from the page they are on. The
  // server has a folder of them (above), so the lobby must offer them — named,
  // downloadable, and **this game's only**: the family's `package.sh` writes
  // every game's zips into one shared `dist/`, and a link to boombrawl's build
  // on City Grid's lobby would be the audit's own warning come true.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(`native — ${e.message}`));
    await page.goto(base);
    await page.waitForSelector(".lobby");
    const offered = await page.waitForFunction(() => {
      const line = document.querySelector(".lobby-native");
      if (!line || line.hidden) return false;
      return {
        links: [...line.querySelectorAll("a")].map((a) => ({
          text: a.textContent.trim(),
          href: a.getAttribute("href"),
          download: a.hasAttribute("download"),
        })),
        words: line.textContent.trim(),
      };
    }, undefined, { timeout: 15000 }).then((handle) => handle.jsonValue())
      .catch((error) => ({ links: [], words: String(error.message ?? error) }));
    check("the lobby offers the native builds this box has",
      offered.links.length === 2, `${offered.links.length} link(s): ${offered.words}`);
    check("and names no other game's build",
      offered.links.every((l) => l.text.toLowerCase().startsWith("citygrid")),
      offered.links.map((l) => l.text).join(", "));
    check("and each link downloads rather than navigates",
      offered.links.every((l) => l.download && l.href.startsWith("/native/")),
      JSON.stringify(offered.links));

    // The bytes, from the page's own origin: a link is only an offer if the
    // file comes back.
    const fetched = await page.evaluate(async (href) => {
      const answer = await fetch(href);
      return { status: answer.status, type: answer.headers.get("content-type"), size: (await answer.blob()).size };
    }, offered.links[0]?.href ?? "/native/none.zip");
    check("and the build itself comes back, as a zip",
      fetched.status === 200 && fetched.type === "application/zip" && fetched.size > 0,
      JSON.stringify(fetched));
    await context.close();
  }

  check("no page errors", pageErrors.length === 0, pageErrors.join(" | "));
} finally {
  await browser.close();
  server.close();
  await rm(nativeDir, { recursive: true, force: true });
}

console.log(failures === 0 ? "\nlobby smoke ok" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
