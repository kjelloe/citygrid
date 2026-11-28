// Every function a player has can be reached (P31).
//
// Slice N24 moved forty of the interface's sixty controls behind a rail, three
// drawers and a popover. That is the right trade for a map you can see, and it
// is also exactly how a control goes missing: nothing errors, nothing goes red,
// the button is simply somewhere nobody finds.
//
// So this walks the HUD, and for every control it:
//
//   1. works out what it is behind, from the DOM rather than from a list here
//   2. opens that, by clicking the same thing a player clicks
//   3. asserts the control is visible AND that a click at its centre actually
//      lands on it — a control under a panel is as unreachable as a hidden one
//
// Written as a discovery walk on purpose. A hard-coded inventory would pass
// forever after someone deleted a button.
//
//   node tools/reach_smoke.mjs

import { chromium } from "playwright";
import { settle } from "./lib/settle.mjs";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {dismissCard, launchBrowser, waitForCity} from "./lib/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8196;

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

/** **The walk below never opens a dialog** (CG100, 2026-11-14).
 *
 * Everything this gate scans is inside `#hud`, and `settings.js`, `help.js` and
 * `statistics.js` each append their `<dialog>` to `document.body` — so three
 * screens, and the thirteen rows of preferences in one of them, sat outside the
 * one gate whose whole claim is that every control can be reached. A `<dialog>`
 * is `overflow: auto` and `max-height: calc(100% - 6px - 2em)` in the UA sheet,
 * so nothing is ever CLIPPED: it scrolls, silently, with no scrollbar a player
 * is looking for. How much of itself it shows is the number.
 */
async function scanDialogs(page, where) {
  const seen = {};
  for (const [button, selector, name] of [["#settings", "dialog.settings", "settings"],
    ["#help", "dialog.help", "help"], ["#statistics", "dialog.stats", "statistics"]]) {
    await page.click(button).catch(() => {});
    await page.waitForSelector(`${selector}[open]`, { timeout: 10000 }).catch(() => {});
    const out = await page.evaluate((sel) => {
      const dialog = document.querySelector(sel);
      if (!dialog) return undefined;
      const shown = Math.round((dialog.clientHeight / dialog.scrollHeight) * 100);
      // How many columns the content is laid out in, read off the blocks' own
      // left edges rather than from the stylesheet: a `columns: 2` the browser
      // declined to honour reads as one here, which is the question.
      const lefts = new Set();
      for (const block of dialog.querySelectorAll(".settings-group, .help-section, .stat")) {
        lefts.add(Math.round(block.getBoundingClientRect().left));
      }
      const offscreen = [];
      for (const el of dialog.querySelectorAll("button")) {
        const r0 = el.getBoundingClientRect();
        if (r0.width === 0 || r0.height === 0) continue;
        // Scroll first, then judge — the same rule as the HUD walk: a dialog
        // that scrolls to its own Close button is a dialog, not a defect.
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        const r = el.getBoundingClientRect();
        const below = Math.round(r.bottom - window.innerHeight);
        const right = Math.round(r.right - window.innerWidth);
        if (below > 1 || right > 1 || r.top < -1 || r.left < -1) {
          offscreen.push(`${el.id || el.textContent.trim().slice(0, 16)}`
            + `${below > 1 ? ` ${below}px below` : ""}${right > 1 ? ` ${right}px right` : ""}`
            + `${r.top < -1 ? ` ${Math.round(-r.top)}px above` : ""}`);
        }
      }
      return { shown, columns: lefts.size, offscreen,
        height: dialog.scrollHeight, box: dialog.clientHeight, width: dialog.clientWidth,
        window: { w: window.innerWidth, h: window.innerHeight } };
    }, selector);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    if (!out) { check(`${name} opens at ${where}`, false, "no dialog"); continue; }
    seen[name] = out;
    check(`every control in ${name} is inside a ${where} window`,
      out.offscreen.length === 0, out.offscreen.slice(0, 5).join(", "));
    // **A dialog that has to scroll must use the window first.** The percentage
    // alone is not the rule: in a 480 px window nothing can show 60% of thirty
    // help rows, and a phone has one column by design. What was wrong with all
    // three was that they scrolled while 760 px of window went unused. The
    // number is printed at every size whether it passes or not — it is the
    // ladder this slice was argued from, and that belongs in a gate.
    const scrolls = out.height > out.box + 1;
    const usesHeight = out.box >= out.window.h * 0.8;
    const usesWidth = out.columns >= 2 || out.width >= out.window.w * 0.6;
    check(`${name} uses the window before it scrolls at ${where}`,
      !scrolls || (usesHeight && usesWidth),
      `${out.shown}% — ${out.box}px of ${out.height}px, ${out.columns} column(s),`
      + ` box ${out.width}x${out.box} in ${out.window.w}x${out.window.h}`);
  }
  return seen;
}

const server = spawn(process.execPath, [join(root, "server", "index.js"), String(PORT)], {
  cwd: root, stdio: ["ignore", "pipe", "pipe"],
});
// **The room's code, off the server's own stdout** (X7). The room's panels —
// the roster, the inbox, the chat, the history — have never been under this
// sweep, because every gate here opens singleplayer and singleplayer has none
// of them. The server prints the code it booted with, which is the only way
// in without a lobby.
let roomCode = "";
server.stdout.on("data", (chunk) => {
  const found = /room code: ([A-Z0-9-]+)/.exec(String(chunk));
  if (found) roomCode = found[1].replace("-", "");
});
server.stderr.on("data", () => {});
const base = `http://localhost:${PORT}/index.html`;
for (let attempt = 0; attempt < 60; attempt += 1) {
  try { if ((await fetch(base)).ok) break; } catch { /* not up */ }
  await new Promise((r) => setTimeout(r, 100));
}

const browser = await launchBrowser(chromium);
const problems = [];

/** **The first screen a new player sees** (CG47). The card is a two-column
 * list: the keys on the left, what they do on the right. Its key column was
 * `auto` and its `dt` was `nowrap`, so the pad's row — `ArrowUp ArrowDown
 * ArrowLeft ArrowRight` before the glyphs — took 392 px of a 440 px card and
 * every sentence beside it ran down the card a word a line with its last word
 * cut off by the edge. fastengine's menu review called it their worst screen.
 *
 * Three questions, and they fail separately: the explanations have room, no row
 * is cut off, and the card does not run off the window. Measured BEFORE the
 * dismissal, at whichever viewport the caller is at — this is a layout that was
 * only wrong at some of them. */
async function scanControlsCard(page, where) {
  const out = await page.evaluate(() => {
    const card = document.querySelector(".controls-card");
    if (!card) return { there: false };
    const box = card.getBoundingClientRect();
    const style = getComputedStyle(card);
    const inner = box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const rows = [];
    const keys = [...card.querySelectorAll("dt")];
    const says = [...card.querySelectorAll("dd")];
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i].getBoundingClientRect();
      const d = says[i]?.getBoundingClientRect() ?? { width: 0, right: 0 };
      rows.push({
        key: keys[i].textContent.trim(),
        keyWidth: Math.round(k.width),
        saysWidth: Math.round(d.width),
        // Cut off: the text is wider than the box it is drawn in, or it reaches
        // past the card's own padding edge.
        cut: says[i] ? says[i].scrollWidth > says[i].clientWidth + 1
          || d.right > box.right - parseFloat(style.paddingRight) + 1 : false,
      });
    }
    return {
      there: true,
      inner: Math.round(inner),
      cardW: Math.round(box.width), cardH: Math.round(box.height),
      // What it would take if nothing clipped it, and how many key/explanation
      // pairs it has put on a row — the two numbers the dialogs' own rule is
      // written in (`scanDialogs`).
      contentH: card.scrollHeight,
      columns: new Set(keys.map((k) => Math.round(k.getBoundingClientRect().left))).size,
      window: { w: window.innerWidth, h: window.innerHeight },
      offWindow: box.right > window.innerWidth + 1 || box.left < -1
        || box.bottom > window.innerHeight + 1 || box.top < -1,
      overflows: card.scrollWidth > card.clientWidth + 1,
      rows,
    };
  });
  if (!out.there) {
    check(`the controls card is on screen for a new player at ${where}`, false, "no card");
    return out;
  }
  const widest = out.rows.reduce((w, r) => Math.max(w, r.keyWidth), 0);
  const narrowest = out.rows.reduce((w, r) => Math.min(w, r.saysWidth), Infinity);
  // **Per PAIR, not per card.** The first cut of this asked whether the
  // narrowest explanation was 45 % of the card's content box, which quietly
  // assumed one key/explanation pair to a row — and went red the moment the
  // card took two of them in a wide window, with the layout better than it had
  // ever been (221 px of explanation beside 158 px of keys, in a half of 397).
  // The claim that does not depend on the column count is the one a reader
  // makes anyway: **the sentence gets at least as much room as the keys beside
  // it.** At the defect it was 56 px against 392.
  const tightest = out.rows.reduce(
    (worst, r) => Math.min(worst, r.saysWidth / Math.max(1, r.keyWidth + r.saysWidth)), 1);
  check(`the controls card leaves its explanations room at ${where}`,
    tightest >= 0.45,
    `keys up to ${widest}px, explanations down to ${narrowest}px `
    + `(the tightest row gives its sentence ${Math.round(tightest * 100)}% of the pair) `
    + `in a ${out.inner}px card`);
  check(`and no row of it is cut off at ${where}`,
    out.rows.every((r) => !r.cut) && !out.overflows,
    out.rows.filter((r) => r.cut).map((r) => r.key).join(" | ") || `overflows: ${out.overflows}`);
  check(`and the card itself is inside the window at ${where}`,
    !out.offWindow, `${out.cardW}x${out.cardH} in ${out.window.w}x${out.window.h}`);
  // **And it uses the window before it scrolls** — the rule the three dialogs
  // next door already answer to (CG100), rather than one invented for this
  // card. It was 480x384 at 1024x480 and 480x640 at 1280x800: 80 % of the
  // height either way, in a 480 px column, with the rest of the window empty.
  // A first cut of this check asked for 70 % of the height instead and was
  // wrong twice over — it failed a card that had just been fixed, and it would
  // have passed a narrow one that scrolled for ever.
  const scrolls = out.contentH > out.cardH + 1;
  const usesWidth = out.columns >= 2 || out.cardW >= out.window.w * 0.6;
  check(`and the card uses the window before it scrolls at ${where}`,
    !scrolls || usesWidth,
    `${out.cardW}x${out.cardH} of ${out.contentH}px of content, ${out.columns} column(s), `
    + `in ${out.window.w}x${out.window.h} `
    + `(${Math.round((out.cardH / out.window.h) * 100)}% of the height)`);
  return out;
}

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`page error — ${e.message}`));
  // `?funds=` buys the toolbar's affordances: a write into `CITY.state` would
  // change the mirror and leave the simulation poor (W2).
  await page.goto(`${base}?seed=1003&size=48&lock=0&funds=900000`);
  await waitForCity(page);
  await scanControlsCard(page, "1280x800");
  await dismissCard(page);

  // A city with a quest running and money to spend, so the advisor is on screen
  // and nothing is disabled for lack of funds.
  await page.evaluate(async () => {
    globalThis.CITY.pause();
    // Through the seam (W2), which is where the simulation is. The HUD hears
    // the events the same way it does from the clock.
    const outcome = await globalThis.CITY.tick(24);
    globalThis.CITY.hud.tick(outcome.events);
  });
  await page.waitForTimeout(300);

  // --- 1. what exists, and what it is behind --------------------------------
  //
  // Tagging is a function the walk calls again before every look, not something
  // done once. Panels rebuild: the advisor replaces its own innerHTML on any
  // refresh, which throws its children away and takes the marker with them. A
  // walk holding a stale handle reports a control that is on screen, clickable
  // and working as missing — so it re-resolves, every time.
  await page.evaluate(() => {
    globalThis.__reachTag = () => {
      // A file input is deliberately `display: none` behind a visible <label>:
      // that is the standard way to style one, and the LABEL is the control.
      const controls = [...document.querySelectorAll("#hud button, #hud input, #hud select, #hud label.slot")]
        .filter((el) => !(el.tagName === "INPUT" && el.type === "file"));
      controls.forEach((el, index) => { el.dataset.reachId = String(index); });
      return controls;
    };
  });
  const retag = () => page.evaluate(() => globalThis.__reachTag().length);

  const inventory = await page.evaluate(() => {
    return globalThis.__reachTag().map((el, index) => {
      // The nearest hidden ancestor is what has to be opened.
      let hidden = null;
      for (let n = el; n && n !== document.body; n = n.parentElement) {
        if (n.hidden) { hidden = n.id || n.className; break; }
      }
      return {
        index,
        name: el.id || el.dataset.id || el.dataset.overlay || el.dataset.drawer
          || el.dataset.slot || (el.textContent || "").trim().slice(0, 20) || el.tagName.toLowerCase(),
        hidden,
      };
    });
  });
  check("the HUD has a meaningful number of controls",
    inventory.length > 40, `${inventory.length} found`);

  // The opener for each container, by what a player clicks.
  const OPENERS = {
    "hud-overlays": "#rail-overlays",
    "hud-budget": "#rail-budget",
    "hud-saves": "#rail-saves",
    "hud-drawer": "#rail-overlays",
    "build-menu": "#build",
    "hud-toolbar hud-build": "#build",
    // Photo mode's slim bar (F1). Its opener is the camera cluster's photo
    // button, which stays on screen IN photo mode — the same rule street mode
    // follows, and this gate is why: an opener that hides itself cannot be a
    // toggle, and a player who cannot find Escape would have no way out they
    // can see. K1 moved it out of the top bar so the camera has one home.
    photobar: "#camera-photo",
  };
  const containers = [...new Set(inventory.map((c) => c.hidden).filter(Boolean))];
  const unknown = containers.filter((c) => !OPENERS[c]);
  check("every container that hides controls has a known opener",
    unknown.length === 0, unknown.join(", ") || containers.join(" / "));

  // --- 2. open it, and check the control is really there --------------------
  const unreachable = [];
  const covered = [];
  for (const control of inventory) {
    await retag();
    if (control.hidden) {
      const opener = OPENERS[control.hidden];
      if (!opener) { unreachable.push(`${control.name} (no opener)`); continue; }
      // Only if it is CLOSED. These openers toggle, so clicking once per
      // control shut the panel again for every second one — the walk was
      // reporting alternating controls as unreachable because of itself.
      const closed = await page.evaluate((index) => {
        const el = document.querySelector(`[data-reach-id="${index}"]`);
        const r = el?.getBoundingClientRect();
        return !r || r.width === 0 || r.height === 0;
      }, control.index);
      if (closed) await page.click(opener);
    }
    // A control you have to scroll to is still reachable — the toolbars and the
    // popover scroll on purpose. Bring it into view the way a player does
    // before asking whether anything is on top of it.
    const stable = await retag();
    if (stable !== inventory.length) problems.push(`the control set changed mid-walk (${stable} vs ${inventory.length})`);
    await page.locator(`[data-reach-id="${control.index}"]`).scrollIntoViewIfNeeded().catch(() => {});
    const verdict = await page.evaluate((index) => {
      const el = document.querySelector(`[data-reach-id="${index}"]`);
      if (!el) return { found: false };
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return { found: true, visible: false };
      // A click at the centre must land on this control or something inside it.
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const own = at === el || el.contains(at);
      return {
        found: true, visible: true, own,
        blocker: own ? null : (at ? (at.id || at.className || at.tagName) : "nothing"),
        height: Math.round(r.height),
      };
    }, control.index);
    if (!verdict.found || !verdict.visible) unreachable.push(control.name);
    else if (!verdict.own) covered.push(`${control.name} under ${verdict.blocker}`);

    // Close it again, so the next control is judged with only its OWN
    // container open. Leaving them open made a later drawer cover an earlier
    // panel and reported that as a collision the player would never meet.
    if (control.hidden) await page.click(OPENERS[control.hidden]);
  }
  check("every control can be brought on screen", unreachable.length === 0, unreachable.join(", "));
  check("no control is covered by something else once open", covered.length === 0, covered.join(", "));

  // --- 3. the openers themselves close again --------------------------------
  const toggles = await page.evaluate(async () => {
    // From a known-closed state: the walk above may have left something open,
    // and a toggle test that starts open measures the opposite of what it says.
    for (const q of [".hud-drawer", "#build-menu"]) {
      const panel = document.querySelector(q);
      if (!panel.hidden) {
        document.querySelector(q === "#build-menu" ? "#build" : "#drawer-close").click();
      }
    }
    const out = {};
    const state = (q) => !document.querySelector(q).hidden;
    for (const [button, panel] of [["#rail-overlays", ".hud-drawer"], ["#rail-budget", ".hud-drawer"],
      ["#rail-saves", ".hud-drawer"], ["#build", "#build-menu"]]) {
      const before = state(panel);
      document.querySelector(button).click();
      const opened = state(panel);
      document.querySelector(button).click();
      out[button] = { opened: opened || before, closedAgain: !state(panel) };
    }
    return out;
  });
  const stuck = Object.entries(toggles).filter(([, v]) => !v.opened || !v.closedAgain).map(([k]) => k);
  check("every panel opens and closes from its own button", stuck.length === 0, stuck.join(", "));

  // --- 4. the controls that are easy to orphan ------------------------------
  //
  // Each of these is a function with exactly one way in. `[hidden]` silently
  // did nothing until N24, and the minimap's toggle had never worked.
  const minimap = await page.evaluate(() => {
    const canvas = document.getElementById("minimap");
    const before = !canvas.hidden;
    document.getElementById("minimap-toggle").click();
    const after = !canvas.hidden;
    document.getElementById("minimap-toggle").click();
    return { before, after, restored: !canvas.hidden };
  });
  check("the minimap toggle actually hides the minimap",
    minimap.before && !minimap.after && minimap.restored, JSON.stringify(minimap));

  // A card the player closed stays closed (P32). The advisor rebuilds on every
  // refresh, so a dismissal that lives only in the DOM comes back within the
  // month — it has to be remembered beside the advice, not in the markup.
  const dismiss = await page.evaluate(() => {
    const card = document.querySelector(".hud-advisor");
    const before = { shown: !card.hidden, title: card.querySelector("h2")?.textContent };
    card.querySelector(".panel-close").click();
    const closed = !card.hidden;
    globalThis.CITY.hud.refresh();
    return { before, closed, afterRefresh: !card.hidden, title: card.querySelector("h2")?.textContent };
  });
  check("an advisor card can be dismissed, and stays dismissed",
    dismiss.before.shown && !dismiss.closed && !dismiss.afterRefresh, JSON.stringify(dismiss));

  // ...but a card asking a QUESTION has no × at all. Closing it would take the
  // only two buttons that answer it off the screen for good (ruling 027).
  const decision = await page.evaluate(async () => {
    const card = document.querySelector(".hud-advisor");
    const { questCatalogue } = await import("/engine/quests.js");
    const quest = questCatalogue().find((q) => q.choices);
    if (!quest) return { skipped: true };
    // Put it in front of the player rather than waiting for the city to earn
    // it: a gate that only checks the case it happens to meet checks nothing.
    const was = globalThis.CITY.state.quests.active;
    globalThis.CITY.state.quests.active = [{ id: quest.id, startedTick: 0, choice: -1 }];
    globalThis.CITY.hud.refresh();
    const asking = card.querySelector(".choices") !== null;
    const out = { asking, closable: card.querySelector(".panel-close") !== null, shown: !card.hidden };
    // Put the city back. A card this gate invented is a card the later map
    // sampling would measure as furniture the player never asked for.
    globalThis.CITY.state.quests.active = was;
    globalThis.CITY.hud.refresh();
    return out;
  });
  check("a card waiting for a decision cannot be dismissed",
    decision.skipped || !decision.asking || !decision.closable, JSON.stringify(decision));

  const speed = await page.evaluate(() => {
    const b = document.getElementById("speed");
    const first = b.textContent;
    b.click();
    const second = b.textContent;
    return { first, second };
  });
  check("the speed button changes speed", speed.first !== speed.second, `${speed.first} → ${speed.second}`);

  // Every dialog opens from its rail button and closes with Escape.
  for (const [button, selector] of [["#help", "dialog.help"], ["#statistics", "dialog.stats"],
    ["#settings", "dialog.settings"]]) {
    await page.click(button);
    await page.waitForSelector(`${selector}[open]`, { timeout: 10000 }).catch(() => {});
    const opened = await page.locator(`${selector}[open]`).count();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const closed = await page.locator(`${selector}[open]`).count();
    check(`${button} opens its dialog, and Escape closes it`,
      opened === 1 && closed === 0, `opened ${opened}, still open ${closed}`);
  }

  // And then the same three dialogs MEASURED (CG100, 2026-11-14): how much of
  // itself each one shows, and in how many columns. The help card is one
  // 520 px column of thirty rows beside 760 px of unused window here.
  const wideDialogs = await scanDialogs(page, "1280x800");
  check("the help card uses the width a wide window gives it",
    (wideDialogs.help?.columns ?? 0) >= 2, `${wideDialogs.help?.columns ?? 0} column(s)`);

  // --- 5. the MAP is reachable too ------------------------------------------
  //
  // The other half of "nothing is hidden", and the half that actually broke:
  // `#hud > *` sets `pointer-events: auto` and out-specifies a class selector,
  // so `.hud-side { pointer-events: none }` never applied. The two invisible
  // columns swallowed **101 of 403** sampled clicks — a quarter of the map,
  // including the whole right-hand third, where nothing is drawn at all.
  const reach = await page.evaluate(() => {
    const out = { canvas: 0, blocked: {} };
    for (let y = 80; y < window.innerHeight - 200; y += 40) {
      for (let x = 20; x < window.innerWidth - 20; x += 40) {
        const at = document.elementFromPoint(x, y);
        if (at && at.id === "city") out.canvas += 1;
        else {
          const key = at ? (at.id || at.className || at.tagName) : "nothing";
          out.blocked[key] = (out.blocked[key] || 0) + 1;
        }
      }
    }
    return out;
  });
  const sampled = reach.canvas + Object.values(reach.blocked).reduce((a, b) => a + b, 0);
  // Only real controls may block: a container with no pixels must not.
  const invisibleBlockers = Object.keys(reach.blocked)
    .filter((k) => /hud-(side|aside|drawer|bottom|top)$/.test(k) || k === "nothing");
  check("most of the map takes a click",
    reach.canvas / sampled > 0.85, `${reach.canvas} of ${sampled} sampled points`);
  check("nothing invisible is swallowing clicks on the map",
    invisibleBlockers.length === 0,
    invisibleBlockers.map((k) => `${k}×${reach.blocked[k]}`).join(", ") || JSON.stringify(reach.blocked));

  // --- 6. and nothing needs a mouse -----------------------------------------
  const tabbable = await page.evaluate(() => {
    const reachable = [...document.querySelectorAll("#hud button, #hud input, #hud select")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
    // A toolbar is ONE tab stop by design (ruling 028), so what matters is that
    // nothing visible is removed from the tab order entirely.
    return reachable.filter((el) => el.tabIndex < -1 || el.disabled).map((el) => el.id || el.textContent.trim());
  });
  check("no visible control is removed from the keyboard's reach",
    tabbable.length === 0, tabbable.join(", "));

  // **And no panel sits on another** (CG97, 2026-11-14). The check above asks
  // whether a CONTROL is clickable, which is what caught the cluster's first
  // placement sitting on four build buttons (`.camera-cluster`'s own comment
  // says so) — and it is blind to a control sitting on CONTENT. The camera pad
  // was drawn over the inspector's value column for the life of K1: 33,792 px²
  // at 1280x720 and 35,328 at 800x480, with "Land value 0 … Traffic 0" and half
  // the summary behind the buttons, and every control still perfectly
  // clickable. Panels are boxes; boxes either overlap or they do not.
  const PANEL_SCAN = () => {
    const names = [".hud-rail", ".hud-inspector", ".hud-advisor", ".camera-cluster",
      ".hud-minimap", ".hud-toolbar", ".hud-build", ".hud-top"];
    const boxes = [];
    for (const name of names) {
      const el = document.querySelector(name);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      boxes.push({ name, r });
    }
    const out = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i].r; const b = boxes[j].r;
        const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        // A pixel of rounding is not an overlap; a hundred is a panel on a panel.
        if (dx > 2 && dy > 2) out.push(`${boxes[i].name} over ${boxes[j].name} (${Math.round(dx * dy)}px²)`);
      }
    }
    return out;
  };
  // **And nothing hangs out of its own panel** (CG99, 2026-11-14). The budget's
  // books row is `white-space: nowrap`, which is right in the wide bottom panel
  // it was written for: in a 280 px drawer it grew to 310 and hung 24 px out of
  // the side. A scrolling container is not an overflow — the rail, the aside
  // and the toolbars scroll on purpose (CG95) — so an element inside one is
  // skipped on that axis.
  // Opened first, and with a grown city's numbers in it: a drawer that is shut
  // has no box, and a year-one budget reads "Income §0 · Upkeep §0 · Net §0",
  // which fits anything. The first version of this check ran on a closed
  // drawer and reported nothing while the defect was still there.
  await page.click("#rail-budget").catch(() => {});
  await settle(page);
  await page.evaluate(() => {
    const books = document.querySelector(".hud-drawer .budget-books");
    if (books) books.textContent = "Income §12 480 · Upkeep §9 310 · Net §3 170";
  });
  const spilling = await page.evaluate(() => {
    // **Wider than the panel that holds it.** Measured against the drawer's
    // own visible width, because that is what a player sees: the books row is
    // 310 px in a 286 px block inside a 320 px drawer, and the drawer scrolls
    // with `scrollbar-width: none` — content reachable only by a gesture
    // nobody knows is there.
    //
    // The deliberate scrollers are NAMED rather than inferred: the toolbars,
    // the build bar, the rail and the overlay strip scroll sideways on
    // purpose (CG95 and the phone's row), and an earlier version of this check
    // inferred "it scrolls, so it is fine" from the first `overflow-x: auto`
    // above the element — which is the drawer itself, so every defect inside
    // one was skipped and the check passed with CG99 in place.
    const BY_DESIGN = [".hud-toolbar", ".hud-build", ".hud-rail", ".hud-overlays"];
    const out = [];
    for (const panel of document.querySelectorAll(".hud-drawer")) {
      if (panel.clientWidth < 2) continue;
      for (const el of panel.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (BY_DESIGN.some((sel) => el.closest(sel))) continue;
        // Against the CONTENT width of the box it sits in: the drawer's own
        // 320 includes its padding, and the row that hangs out is 310 inside a
        // 286 px block. Comparing with the panel let the padding hide it.
        const holder = el.parentElement.clientWidth;
        if (holder < 2) continue;
        const over = Math.round(r.width - holder);
        if (over > 1) out.push(`${el.className || el.tagName} by ${over}px`);
      }
    }
    return [...new Set(out)];
  });
  check("nothing hangs out of the panel it is in", spilling.length === 0, spilling.slice(0, 5).join(", "));
  await page.click("#rail-budget").catch(() => {});

  const stacked = await page.evaluate(PANEL_SCAN);
  check("no panel is drawn on top of another", stacked.length === 0, stacked.join(", "));

  // **Every control in a drawer has a rule** (CG96, 2026-11-14). The inbox, the
  // roster, the history, the chat and the photo-save had no rule in
  // `style.css` at all, so they drew as Chromium's grey default buttons butted
  // together — found by somebody shooting the menus, not by any gate here.
  // What is asserted is the shape of the defect rather than a colour: a UA
  // default button does not inherit the page's font and has square corners, so
  // a control with the body's font and a radius is one this project styled.
  const unstyled = await page.evaluate(() => {
    const body = getComputedStyle(document.body).fontFamily;
    const out = [];
    for (const el of document.querySelectorAll("#hud button")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.fontFamily === body && parseFloat(style.borderTopLeftRadius) > 0) continue;
      out.push(`${el.id || el.className || el.textContent.trim().slice(0, 14)}`
        + ` (font ${style.fontFamily === body ? "ok" : "default"},`
        + ` radius ${Math.round(parseFloat(style.borderTopLeftRadius))})`);
    }
    return out;
  });
  check("every control the HUD shows has a style of its own",
    unstyled.length === 0, unstyled.slice(0, 6).join(", "));

  check("no page errors", problems.length === 0, problems.join(" | "));
  await context.close();

  // --- 7. a SHORT window, and the keys before anything is clicked ------------
  //
  // **This gate ran at 1280x800 and nowhere else** (found 2026-11-13, sweeping
  // fastengine's CG95): the phone row lives in `play_smoke` at 390x844 — tall and
  // narrow — and `a11y_smoke`'s 640x400 context is a shoot page, not the HUD. So
  // the one claim this gate makes, that every control can be reached, had never
  // been asked of a SHORT window: a laptop with two toolbars, or a browser at
  // 800x480. CLAUDE.md's own rule, in the direction of the gate's own promise.
  //
  // Two questions, both of which the walk above would answer at this size if it
  // ran here — running the whole walk at a second viewport is the bigger version
  // of this and wants the gate restructured around a loop; this is the pass that
  // answers today's two findings.
  const shortCtx = await browser.newContext({ viewport: { width: 1024, height: 480 } });
  const shortPage = await shortCtx.newPage();
  const shortProblems = [];
  shortPage.on("pageerror", (e) => shortProblems.push(`short window page error — ${e.message}`));
  await shortPage.goto(`${base}?seed=1003&size=48&lock=0&funds=900000`);
  await waitForCity(shortPage);
  // The short window is where the card's height was the complaint as well: 80 %
  // of 480 px, over the top bar and most of the city.
  const shortCard = await scanControlsCard(shortPage, "1024x480");
  if (shortCard.there) {
    console.log(`      the card is ${shortCard.cardW}x${shortCard.cardH} `
      + `(${Math.round((shortCard.cardH / shortCard.window.h) * 100)}% of a ${shortCard.window.h}px window)`);
  }
  await dismissCard(shortPage);
  await settle(shortPage);

  // CG95: the rail is a column of ten 44 px buttons and the window is 480 tall.
  const offscreen = await shortPage.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("#hud button")) {
      const r0 = el.getBoundingClientRect();
      if (r0.width === 0 || r0.height === 0) continue;          // hidden is not off-screen
      // **Scroll first, then judge** — the toolbars and the rail scroll on
      // purpose, and the walk above says so where it uses
      // `scrollIntoViewIfNeeded`. The first version of this check skipped that
      // and reported three toolbar buttons as 87-228 px off the right edge at
      // 1024 wide, which is a row a player scrolls, not a control they cannot
      // reach. A container that CANNOT scroll to it is the defect.
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = el.getBoundingClientRect();
      const below = Math.round(r.bottom - window.innerHeight);
      const right = Math.round(r.right - window.innerWidth);
      if (below > 1 || right > 1 || r.top < -1 || r.left < -1) {
        const name = el.id || el.getAttribute("data-overlay") || el.title || el.textContent.trim().slice(0, 18);
        out.push(`${name}${below > 1 ? ` ${below}px below` : ""}${right > 1 ? ` ${right}px right` : ""}`
          + `${r.top < -1 ? ` ${Math.round(-r.top)}px above` : ""}`);
      }
    }
    return out;
  });
  const shortStacked = await shortPage.evaluate(PANEL_SCAN);
  check("no panel is drawn on top of another in a short window",
    shortStacked.length === 0, shortStacked.join(", "));

  check("no control is outside a short window, or its container scrolls to it",
    offscreen.length === 0, offscreen.slice(0, 6).join(", "));

  // CG101: nothing is focused at load, and the arrows listen on the canvas, so
  // the camera keys the help card advertises did nothing until the map was
  // clicked — and clicking any HUD button turned them off again.
  const keys = await shortPage.evaluate(async () => {
    const view = globalThis.CITY.renderer.view;
    const where = () => ({ x: Math.round(view.targetX), z: Math.round(view.targetZ) });
    const before = where();
    const press = async (key) => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await new Promise((done) => setTimeout(done, 220));
      document.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
      await new Promise((done) => setTimeout(done, 60));
    };
    await press("ArrowRight");
    const moved = where();
    // And again after a HUD button has taken the focus, which is the half that
    // broke the keys a second time.
    document.querySelector("#rail-overlays")?.click();
    document.querySelector("#rail-overlays")?.focus();
    await press("ArrowLeft");
    const after = where();
    return { before, moved, after };
  });
  const movedAtLoad = keys.before.x !== keys.moved.x || keys.before.z !== keys.moved.z;
  const movedWithFocusElsewhere = keys.moved.x !== keys.after.x || keys.moved.z !== keys.after.z;
  check("an arrow key moves the camera before anything has been clicked",
    movedAtLoad, JSON.stringify(keys));
  check("and still moves it once a HUD button has the focus",
    movedWithFocusElsewhere, JSON.stringify(keys));
  // CG100: thirteen ungrouped preference rows in a window 480 px tall.
  const shortDialogs = await scanDialogs(shortPage, "1024x480");
  check("the settings panel uses more than one column in a short window",
    (shortDialogs.settings?.columns ?? 0) >= 2, `${shortDialogs.settings?.columns ?? 0} column(s)`);

  check("the short window reported no page errors", shortProblems.length === 0,
    shortProblems.slice(0, 3).join(" | "));
  await shortCtx.close();

  // --- 7. and the same questions IN A ROOM (X7) -----------------------------
  //
  // Everything above opens singleplayer, which has no roster, no inbox, no
  // chat and no history — so the four panels a multiplayer evening lives in
  // have never been asked whether they can be reached at all. v1.0's V4 is
  // where that stops being acceptable.
  if (roomCode) {
    const roomCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const roomPage = await roomCtx.newPage();
    const roomProblems = [];
    roomPage.on("pageerror", (e) => roomProblems.push(`page error — ${e.message}`));
    await roomPage.goto(`http://localhost:${PORT}/index.html?join=${roomCode}&life=0&lock=0`);
    const inRoom = await roomPage.waitForFunction(() => globalThis.CITY?.room !== undefined,
      undefined, { timeout: 30_000 }).then(() => true).catch(() => false);
    check("a room opens at all, which is what the rest of this block needs", inRoom, roomCode);
    // The first-run card, as a player dismisses it: it is a dialog over the
    // middle of the screen and on a phone it covers the rail entirely.
    await dismissCard(roomPage);

    if (inRoom) {
      // Every drawer the room adds, opened and measured. A panel whose button
      // exists and whose body never appears is the shape of `a-control-that-
      // is-present-but-inert`, and in a room there are four more of them.
      const drawers = await roomPage.evaluate(() => [...document.querySelectorAll(".rail-button")]
        .map((b) => b.dataset.drawer).filter(Boolean));
      check("the room's rail carries the panels a multiplayer city needs",
        ["roster", "inbox", "chronicle"].every((key) => drawers.includes(key)), drawers.join(", "));

      const opened = [];
      for (const key of drawers) {
        await roomPage.click(`#rail-${key}`);
        const body = await roomPage.evaluate((want) => {
          const drawer = document.querySelector(".hud-drawer");
          const shown = drawer && !drawer.hidden;
          const panel = document.querySelector(`.hud-${want}`);
          const rect = panel?.getBoundingClientRect();
          const box = drawer?.getBoundingClientRect();
          // **A panel inside a SCROLLING drawer is allowed to be taller than
          // the window** (2026-11-28). This asked that the panel's whole box fit
          // the viewport, and a child of a scrolled container legitimately
          // extends past it: a room's history reached 41 rows and 1,465 px, in
          // a drawer correctly capped at 275 and scrolling. The row went red for
          // the one reason it is not about, while the rail row two blocks down
          // has always allowed "or scrolls to what it cannot show".
          //
          // So the claim is the one a player can act on: the panel BEGINS on
          // screen, and whatever hangs below is reachable because the drawer
          // scrolls. A panel overflowing a container that does NOT scroll still
          // fails, which is the defect this row exists for.
          const scrolls = Boolean(drawer && drawer.scrollHeight > drawer.clientHeight + 1);
          const startsOnScreen = Boolean(rect && rect.right <= window.innerWidth + 1
            && rect.top >= -1 && rect.top <= window.innerHeight - 1);
          const fits = Boolean(rect && rect.bottom <= window.innerHeight + 1);
          const inDrawer = Boolean(rect && box && rect.bottom <= box.bottom + 1);
          return {
            shown: Boolean(shown), visible: Boolean(rect && rect.width > 0 && rect.height > 0),
            onScreen: startsOnScreen && (fits || inDrawer || scrolls),
            tall: rect && box ? Math.round(rect.bottom - box.bottom) : 0,
            scrolls,
          };
        }, key);
        opened.push({ key, ...body });
      }
      const broken = opened.filter((d) => !d.shown || !d.visible || !d.onScreen);
      check("every panel in a room opens, and opens on screen or scrolls to the rest",
        broken.length === 0, JSON.stringify(broken.length > 0 ? broken : opened.map(
          (d) => `${d.key}${d.tall > 0 ? ` +${d.tall}px scrolled` : ""}`)));

      // And the keyboard, which is the other half of this file's claim.
      const unreachable = await roomPage.evaluate(() => [...document.querySelectorAll("#hud button")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (el.tabIndex < -1 || el.disabled);
        }).map((el) => el.id || el.textContent.trim()));
      check("no control in a room is removed from the keyboard's reach",
        unreachable.length === 0, unreachable.join(", "));

      // **A short window, with the rail a ROOM fills** (CG95, 2026-11-13). The
      // singleplayer pass above is green at 480 px high because the rail holds
      // SEVEN buttons there and ends at 423. A room's rail carries ten — the
      // roster, the inbox and the history as well — and the audit's shots were
      // of a room, which is why the item reproduces for them and not for the
      // first pass of this gate. `a-fixture-the-gate-cannot-see-it-in`: the
      // subject needs the city that has it.
      await roomPage.setViewportSize({ width: 800, height: 480 });
      await settle(roomPage);
      const tall = await roomPage.evaluate(() => {
        const rail = document.querySelector(".hud-rail");
        const out = { count: 0, below: [], scrolls: false };
        if (!rail) return out;
        out.scrolls = rail.scrollHeight > rail.clientHeight + 1;
        for (const el of rail.querySelectorAll("button")) {
          const r0 = el.getBoundingClientRect();
          if (r0.width === 0 || r0.height === 0) continue;
          out.count += 1;
          el.scrollIntoView({ block: "nearest" });
          const r = el.getBoundingClientRect();
          if (r.bottom - window.innerHeight > 1 || r.top < -1) {
            out.below.push(`${el.id || el.textContent.trim().slice(0, 12)} @${Math.round(r.bottom)}`);
          }
        }
        return out;
      });
      // The five panels CG96 is about are a ROOM's — the roster, the inbox and
      // the history — so the question has to be asked with them open, where
      // the singleplayer pass above cannot see them.
      const roomUnstyled = [];
      for (const key of drawers) {
        await roomPage.click(`#rail-${key}`);
        await settle(roomPage);
        for (const one of await roomPage.evaluate(() => {
          const body = getComputedStyle(document.body).fontFamily;
          const out = [];
          for (const el of document.querySelectorAll(".hud-drawer button")) {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const style = getComputedStyle(el);
            if (style.fontFamily === body && parseFloat(style.borderTopLeftRadius) > 0) continue;
            out.push(el.className || el.textContent.trim().slice(0, 14));
          }
          return out;
        })) roomUnstyled.push(`${key}: ${one}`);
        await roomPage.click(`#rail-${key}`);
      }
      check("every control in a room's panels has a style of its own",
        roomUnstyled.length === 0, [...new Set(roomUnstyled)].slice(0, 6).join(", "));

      check("a room's rail fits a short window, or scrolls to what it cannot show",
        tall.below.length === 0,
        `${tall.count} buttons, scrolls=${tall.scrolls}, out: ${tall.below.join(", ")}`);
      check("the room reported no page errors", roomProblems.length === 0,
        roomProblems.slice(0, 3).join(" | "));
    }
    await roomCtx.close();
  } else {
    check("the server said which room it booted with", false, "no room code on stdout");
  }
} finally {
  await browser.close();
  server.kill();
}

console.log(failures === 0 ? "\nreach smoke ok" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
