// Which control does no gate ever press?
//
// The reachability gate asks whether every control can be brought on screen and
// clicked (ruling 026, `reach_smoke`). This asks the next question: **does any
// gate ever press it and look at what happened?** A control that is reachable,
// styled, translated and wired to nothing passes every other instrument this
// project has.
//
// It opens the real page, opens every panel a player can open, lists every
// button, input and select in the DOM, and crosses that against the SOURCE of
// every gate. Run it when a round asks what is not covered:
//
//     node tools/control_census.mjs
//
// **It is a finding tool and not a gate, because it both over- and
// under-reports, and knowing how is the whole skill of reading it.**
//
//  - It reads three shapes of "covered": a literal selector, a value named
//    anywhere, and an attribute selector with no value (`select[data-service]`,
//    which presses every dial in the family). A TEMPLATED selector
//    (`data-slot="${slot}"`) counts only when the gate also names this value,
//    because it proves a gate can press SOME member and not this one.
//  - UNDER-reports: a gate that enumerates a family from the DOM — `ui_smoke`
//    reads the thirteen overlay names off the page and clicks each — names none
//    of them, and a templated selector (`data-slot="${slot}"`) proves a gate
//    can press SOME member, not this one. Both rules are in here, and the
//    second one is why `slot3` showed up at all.
//  - It reads CLASSES too, since the first runs reported the four pad buttons
//    that `ui_smoke` presses as `.camera-pad-left` and friends.
//  - What it still OVER-reports: a family a gate reads off the page and clicks
//    by name — the thirteen overlays, which have neither id nor class of their
//    own. Six of them show up every run and are covered; that is the residue a
//    human reads past.
//
// Its first run (2026-11-19) found 99 controls and four real gaps, each then
// covered in the gate that owns it: the five funding dials (no gate had ever
// turned one), six camera-cluster buttons that were the untested MIRRORS of six
// tested ones, save/load slot 3, and the Avenue tool — never once dragged by a
// hand, in a project where the deputy builds them and the reducer tests them.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser, started } from "./lib/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8231;
const server = spawn("node", [join(root, "server", "index.js")], {
  env: { ...process.env, PORT: String(PORT), ROOMS_DIR: "" }, stdio: "ignore",
});
await new Promise((r) => setTimeout(r, 1500));
/** **A room, when asked for one** (`--room`). The first run of this census saw
 * 99 controls and all of them were a SINGLEPLAYER page's: a room adds the
 * roster, the inbox, chat, kick, ready, start, the away button and the ask
 * panel, and not one of those was in the 99. The room is hosted the way
 * `room_smoke` hosts one — by pressing Host on a page, like a player — because
 * a scripted socket would not give this process a page to enumerate. */
const ROOM = process.argv.includes("--room");
/** **The lobby, when asked for one** (`--lobby`). The third mode a player sees
 * and the only one every player sees: New game, Continue, Host, Join, the
 * difficulty, the size, the seed, the settings and the native-download line.
 * No city is started, so nothing here opens a panel. */
const LOBBY = process.argv.includes("--lobby");
const browser = await launchBrowser(chromium);
try {
  let url = `http://127.0.0.1:${PORT}/index.html?seed=1003&size=48&life=0&paused=1&funds=900000`;
  if (ROOM) {
    const hostPage = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    await hostPage.goto(`http://127.0.0.1:${PORT}/?life=0`);
    await hostPage.waitForSelector("#host", { timeout: 30_000 });
    await hostPage.click("#host");
    await started(hostPage);
    const code = await hostPage.evaluate(() => globalThis.CITY?.room);
    if (!code) throw new Error("the host page never got a room");
    url = `http://127.0.0.1:${PORT}/index.html?join=${code}&life=0`;
    console.log(`room ${code}, hosted in a browser`);
  }
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  if (LOBBY) {
    await page.goto(`http://127.0.0.1:${PORT}/?life=0`);
    await page.waitForSelector("#new-game, #host, .lobby", { timeout: 30_000 });
    await page.waitForTimeout(500);
  } else {
    await page.goto(url);
    await started(page);
  }
  // Open everything a player can open, so the census sees the whole interface.
  for (const sel of LOBBY ? ["#settings"] : ["#build", "#rail-overlays", "#rail-budget", "#rail-saves", "#rail-roster",
    "#rail-inbox", "#rail-chronicle", "#rail-quests", "#rail-advisor", "#settings", "#help",
    "#statistics", "#camera-open", "#rail-chat", "#rail-players", "#rail-requests"]) {
    await page.click(sel).catch(() => {});
    await page.waitForTimeout(80);
  }
  const live = await page.evaluate(() => {
    const out = [];
    for (const node of document.querySelectorAll("button, input, select, [role='button']")) {
      const label = (node.textContent ?? "").trim().slice(0, 28);
      out.push({
        id: node.id || "",
        data: { ...node.dataset },
        classes: [...node.classList],
        label,
        tag: node.tagName.toLowerCase(),
      });
    }
    return out;
  });
  const gates = readdirSync(join(root, "tools")).filter((f) => f.endsWith(".mjs"))
    .map((f) => readFileSync(join(root, "tools", f), "utf8")).join("\n")
    + readdirSync(join(root, "tools", "lib")).filter((f) => f.endsWith(".mjs"))
      .map((f) => readFileSync(join(root, "tools", "lib", f), "utf8")).join("\n");
  // A control counts as driven when a gate names it — by id, by one of its
  // data attributes, or by a TEMPLATED selector on that attribute, which is how
  // `ui_smoke` presses all thirteen overlays without naming one of them. The
  // first cut of this census missed that and reported fourteen false positives.
  const untouched = live.filter((c) => {
    if (c.id && (gates.includes(`#${c.id}`) || gates.includes(`"${c.id}"`))) return false;
    // A gate may name a control by CLASS — `.camera-pad-left` is how `ui_smoke`
    // presses the pad — and a class is as good a handle as an id. This rule was
    // added after the first runs reported the four pad buttons, which have been
    // driven all along.
    for (const name of c.classes ?? []) {
      if (name.length > 4 && gates.includes(`.${name}`)) return false;
    }
    for (const [key, value] of Object.entries(c.data ?? {})) {
      const attr = `data-${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}`;
      // A literal selector, or the value named anywhere (`data-overlay="auto"`
      // is read off the page and clicked by name).
      if (gates.includes(`${attr}="${value}"`) || gates.includes(`"${value}"`)) return false;
      // A TEMPLATED selector only counts when the gate also passes this value
      // somewhere: `data-slot="${slot}"` proves a gate can press SOME slot, not
      // that it ever presses slot 3. That distinction is the difference between
      // a census and a comfort.
      if (gates.includes(`${attr}="\${`) && gates.includes(`'${value}'`)) return false;
      // And an ATTRIBUTE selector with no value at all — `select[data-service]`,
      // which is how M18's own funding block presses every dial there is. A
      // gate that enumerates the family by attribute covers every member of it
      // by construction, which is the opposite of the templated case above.
      if (gates.includes(`[${attr}]`)) return false;
    }
    return true;
  });
  console.log(`${live.length} controls on the page, ${untouched.length} that no gate names:`);
  for (const c of untouched) {
    const data = Object.entries(c.data ?? {}).map(([k, v]) => `${k}=${v}`).join(" ");
    console.log(`  ${c.tag}${c.id ? ` #${c.id}` : ""}${data ? ` ${data}` : ""}  "${c.label}"`);
  }
} finally {
  await browser.close();
  server.kill();
}
