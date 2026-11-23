// Two browsers, one city (X1c — the gate X1 named for its client half).
//
// `tools/room_soak.mjs` proves the wire with scripted clients in node: five
// city years, one hash, a resync, a refused build. What it cannot prove is that
// the PAGE joins — that `?join=<code>` reaches `openSession`, that the socket
// transport builds a mirror from a room's WELCOME, that another seat's command
// arrives through `onMessage` and redraws, and that the two clients agree about
// what time it is. A feature is not built until it is driven on the real page.
//
// **The real server**, not a static one of this gate's own. Every other browser
// gate stands up its own file server, and that is how a Content-Security-Policy
// that blocked the importmap went unnoticed while eight gates were green — and
// here there is no choice anyway, because the socket lives in
// `server/index.js`. Console errors are listened for as well as `pageerror`: a
// CSP violation is reported to the console and nowhere else.
//
// **The build goes through the seam** (`CITY.apply`), not through a pointer.
// The subject is the wire: whether a command crosses it, is sequenced, comes
// back and reaches the other seat. `play_smoke` owns the question of whether a
// hand on a screen reaches a command, and it owns it on one client — aiming
// this gate at the hand as well would be two subjects and twice the flake.

import { chromium } from "playwright";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "../server/index.js";
import { roomTarget } from "./lib/room-url.mjs";
import { createStore } from "../server/store.js";
import { formatRoomCode } from "../shared/roomcode.js";
import { LIMITS } from "../shared/protocol.js";
import {cardOff, dismissCard, launchBrowser} from "./lib/browser.mjs";

const SIZE = 48;
const problems = [];
function check(name, condition, detail = "") {
  console.log(`${condition ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!condition) problems.push(`${name}${detail ? ` — ${detail}` : ""}`);
}

/** Where a tile is on screen, asked of the same camera the renderer uses — the
 * helper `play_smoke` has, for the same reason: a click has to land on the tile
 * the gate means, and at the tile's own HEIGHT rather than at y = 0 (V4). */
async function tilePixel(page, x, y) {
  return page.evaluate(([tx, ty]) => {
    const { renderer } = globalThis.CITY;
    const canvas = document.getElementById("city");
    const model = renderer.model;
    const h = model.heightAt((tx + 0.5) * model.tileM, (ty + 0.5) * model.tileM) / model.tileM;
    const v = new globalThis.THREE_VEC(tx + 0.5, h, ty + 0.5);
    v.project(renderer.view.camera);
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight };
  }, [x, y]);
}

/** Waits for something to become true in the page, with a reason when it does
 * not — a gate that times out saying "timeout" is a gate nobody can debug. */
async function until(page, what, read, arg, ms = 30_000) {
  const started = Date.now();
  let last;
  while (Date.now() - started < ms) {
    last = await page.evaluate(read, arg).catch((error) => ({ error: String(error.message ?? error) }));
    if (last?.ok) return last;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`${what}: ${JSON.stringify(last)}`);
}

const roomDir = await mkdtemp(join(tmpdir(), "citygrid-room-smoke-"));
/** **A box, or this gate's own server** (K6d). `--url <origin>` is the command
 * behind v1.0's V4 — *the gates against the deployed box once* — and against a
 * box this file runs ONE block: eight browsers, one of them a phone, joining a
 * room hosted over the wire. Everything else here reads `server.room` or
 * `server.rooms` twenty times over, and those are questions about a room
 * inside this process; skipping them quietly would be a release gate that
 * reports green for the half it did not run. */
const TARGET = roomTarget(process.argv);
const OPTIONS = { seed: 1003, width: SIZE, height: SIZE, seats: 8 };
const server = TARGET.spawn
  ? await startServer({
    port: 0,
    store: createStore({ dir: roomDir }),
    fresh: true,
    tickMs: 100,
    roomId: "smoke",
    // **Eight seats** (X7): the release gate `plan-v1.md` has named since
    // August is eight players in one region, and a room with four of them
    // cannot be asked the question.
    options: OPTIONS,
    // **And a short hold, because this gate is one process playing twenty
    // pages.** A closed tab holds its seat for two minutes in a real room —
    // right for a player whose train is in a tunnel — and a gate that opens
    // clients in one block and asks for eight seats in the next cannot wait
    // for that: the eight-browser block went red with *"Every seat in that
    // room is taken"* the moment M16 made this gate faster. The blocks release
    // their seats properly now (`closeClient` LEAVES the room, which is what a
    // player does), and this is the backstop for the ones that close a tab
    // instead. Fifteen seconds still outlives the only thing the hold is
    // ASKED for here — a page reload coming back to its own seat (CG25).
    heldForMs: 15_000,
  })
  : undefined;
const origin = server ? `http://127.0.0.1:${server.port}` : TARGET.origin;
if (!server) console.log(`pointed at ${origin} — nothing spawned`);

const browser = await launchBrowser(chromium);

/** A browser context with the first-run card already put away.
 *
 * **Every page in this gate is a fresh context, so every one of them gets
 * CG47's controls card** — a dialog over the HUD that swallows the next click.
 * It shipped on 2026-11-15, the other five browser gates each learned to
 * dismiss it in their own helper, and this one was missed: the gate has been
 * red ever since and nobody ran it, because `room` is not in the set a slice
 * runs. Dismissing it after the load is not enough either — the card is up
 * before the gate's first click and there are thirteen contexts here, several
 * of them opened outside `openClient`. So the SETTING is written before the
 * page loads, which is the only way that covers all of them.
 */
/** Closes a client the way a PLAYER closes one: leaving the room first.
 *
 * A tab that simply closes holds its seat for two minutes — right for a player
 * whose train is in a tunnel, and a trap for a gate that opens clients in one
 * block and asks for seats in the next. The eight-browser block below went red
 * with *"Every seat in that room is taken"* the moment this gate got faster
 * (M16 took 42 hand-written card dismissals out of it), because the seats five
 * earlier blocks had released were all still held. Leaving is a command, the
 * room frees the seat at once, and no block inherits the one before it.
 */
async function leaveRoom(page) {
  await page.evaluate(async () => {
    const city = globalThis.CITY;
    if (city?.room === undefined) return;
    await city.apply({ type: "leave", actor: city.seat });
  }).catch(() => { /* a page already gone, or never in a room, has nothing to leave */ });
}

async function closeClient(client) {
  await leaveRoom(client.page);
  await client.context.close();
}

async function newContext(options) {
  return cardOff(await browser.newContext(options));
}

/** The room's code. Against this gate's own server it is the one the process
 * booted with; against a box (K6d) **a browser hosts it**, by pressing Host on
 * the page like a player — which is also what keeps the connection count at
 * eight. A scripted socket that hosted would be a ninth connection from this
 * address, and the server caps sockets per address: the first run against a box
 * was refused `rateLimit` on the ninth, with the cap at exactly the eight the
 * release gate claims. That cap is `MAX_SOCKETS_PER_IP` now and defaults to the
 * room's own seat cap, but the gate still hosts the way a player does. */
async function hostInABrowser() {
  const context = await newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  await page.goto(`${origin}/?life=0`);
  await page.waitForSelector("#host", { timeout: 30_000 });
  await page.click("#host");
  const made = await until(page, "the box's lobby never hosted a room", () => {
    const city = globalThis.CITY;
    if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
    return { ok: true, room: city.room, seat: city.seat };
  });
  return { ...made, page, context, errors };
}

const remoteHost = server ? undefined : await hostInABrowser();
const code = server ? server.room.code() : remoteHost.room;
if (!server) console.log(`room ${formatRoomCode(code)} hosted from a browser at ${origin}`);
else console.log(`room ${formatRoomCode(code)} at ${origin}`);

/** One client: its own context, so its storage and its service worker are its
 * own — two seats sharing a profile is one browser pretending to be two. */
async function openClient(seat, viewport = { width: 1280, height: 800 }, where = {}) {
  const at = where.at ?? origin;
  const room = where.room ?? code;
  const context = await newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  await page.goto(`${at}/?join=${room}&seat=${seat}&life=0`);
  const joined = await until(page, `seat ${seat} never joined (${errors.slice(0, 2).join(" | ")})`, () => {
    const city = globalThis.CITY;
    if (!city) {
      const problem = document.querySelector(".lobby-join-problem");
      return { ok: false, why: `no CITY — ${document.querySelector(".lobby") ? "on the lobby" : "no lobby"}`
        + `, problem: ${problem?.hidden === false ? problem.textContent : "(none shown)"}` };
    }
    if (city.room === undefined) return { ok: false, why: "no room on the session" };
    return { ok: true, room: city.room, seat: city.seat, width: city.state?.width };
  });
  return { seat, context, page, errors, joined };
}

// **The deployed half of V4** (K6d), and then nothing else: eight browsers on
// the box, one of them a phone, agreeing with each other.
if (!server) {
  try {
    // Eight browsers, and the HOST is one of them: a room's seats are eight and
    // so are the connections, which is the shape of a real evening.
    const clients = [{ ...remoteHost, joined: { room: remoteHost.room, seat: remoteHost.seat } }];
    for (let n = 1; n < 8; n += 1) {
      clients.push(await openClient(0, n === 7 ? { width: 390, height: 844 } : undefined));
    }
    check("eight browsers joined the box's room",
      clients.every((c) => c.joined.room === code), clients.map((c) => c.joined.room).join(" "));
    check("and every one of them took a seat of its own",
      new Set(clients.map((c) => c.joined.seat)).size === clients.length,
      clients.map((c) => c.joined.seat).join(" "));
    // Long enough for the box's own clock to carry them somewhere together:
    // the speed is the host's and the host here is the socket that made the
    // room, so the gate turns it up the way the page's button does.
    // **A hosted room has not started** (X2d): it waits in the lobby until the
    // host presses Start, which is a button on the roster and not a message
    // the gate may invent. The clock is the host's too, so the speed button is
    // pressed the same way.
    await remoteHost.page.click("#rail-roster");
    await remoteHost.page.click(".roster-start");
    const playing = await until(remoteHost.page, "the box's room never started", () => ({
      ok: globalThis.CITY.state.tick > 0, tick: globalThis.CITY.state.tick,
    }), undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("the host's Start sets the box's clock going", playing.ok === true,
      playing.why ?? JSON.stringify(playing));
    await remoteHost.page.click("#speed");
    await new Promise((resolve) => setTimeout(resolve, 20000));
    const ticks = await Promise.all(clients.map(({ page }) =>
      page.evaluate(() => globalThis.CITY?.state?.tick ?? -1)));
    const settled = Math.min(...ticks);
    for (const { page } of clients) {
      await until(page, "a client never caught up", (want) => {
        const city = globalThis.CITY;
        return { ok: city.state.tick >= want && city.pending === 0, tick: city.state.tick };
      }, settled, 25_000).catch(() => undefined);
    }
    // Back to paused, so the hashes below are compared on a city that has
    // stopped moving (`a-gate-that-counts-what-it-sent`: stop the clock before
    // comparing). The button cycles, so it takes as many presses as the row has.
    for (let n = 0; n < 4; n += 1) {
      const label = await remoteHost.page.textContent("#speed");
      if (/pause/i.test(label ?? "")) break;
      await remoteHost.page.click("#speed");
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const hashes = await Promise.all(clients.map(({ page }) =>
      page.evaluate(async () => ({
        // `hash()` crosses the seam and comes back as a promise; a gate that
        // forgot to await it compared eight copies of "[object Promise]" and
        // called them equal.
        hash: String(await globalThis.CITY?.hash?.() ?? "none"),
        tick: globalThis.CITY.state.tick,
      }))));
    const agreed = hashes.filter((h) => h.tick === hashes[0].tick).map((h) => h.hash);
    check("the box played the room forward", hashes[0].tick > 0, `tick ${hashes[0].tick}`);
    check("and every browser on the same tick is on the same hash",
      new Set(agreed).size === 1 && agreed.length > 1,
      hashes.map((h, i) => `${i + 1}:${h.tick}/${String(h.hash).slice(0, 8)}`).join(" "));
    const phone = clients.at(-1);
    const panels = await phone.page.evaluate(async () => {
      const out = {};
      for (const key of ["roster", "inbox", "chronicle"]) {
        document.querySelector(`#rail-${key}`)?.click();
        const rect = document.querySelector(`.hud-${key}`)?.getBoundingClientRect();
        out[key] = rect ? Math.round(rect.width) : 0;
      }
      return out;
    });
    check("and the phone can open the room's panels on the box",
      Object.values(panels).every((w) => w > 40), JSON.stringify(panels));
    check("no client reported a page error",
      clients.every((c) => c.errors.length === 0),
      clients.flatMap((c) => c.errors).slice(0, 3).join(" | "));
    for (const c of clients) await closeClient(c);
  } finally {
    await browser.close();
    await rm(roomDir, { recursive: true, force: true });
  }
  console.log("\nnote  --url runs the deployed half only: the hibernation, resync, kick, "
    + "speed and stale-build rows all read the room inside this process");
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log("room smoke ok (against " + origin + ")");
  process.exit(0);
}

try {
  const a = await openClient(1);
  const b = await openClient(2);
  check("two browsers joined one room", a.joined.room === code && b.joined.room === code,
    `${a.joined.room} / ${b.joined.room}`);
  check("and took different seats", a.joined.seat === 1 && b.joined.seat === 2,
    `${a.joined.seat} / ${b.joined.seat}`);
  check("each is playing the room's city, not one of its own",
    a.joined.width === SIZE && b.joined.width === SIZE, `${a.joined.width} / ${b.joined.width}`);

  // Both seats' arrivals have to have landed on both clients before anything is
  // compared: a seat joining is a COMMAND and arrives in a frame, so until it
  // does the two cities differ for a reason that is not a defect.
  const players = (page) => until(page, "both seats never arrived", () => {
    const seats = globalThis.CITY.state.players.map((p) => p.seat).sort();
    return { ok: seats.length >= 2, seats };
  });
  const seatsA = await players(a.page);
  const seatsB = await players(b.page);
  check("both arrivals reached both clients", seatsA.seats.length === 2 && seatsB.seats.length === 2,
    `${JSON.stringify(seatsA.seats)} / ${JSON.stringify(seatsB.seats)}`);

  // **Copy link** (K6b): the invitation, handed over.
  //
  // The host's address bar has been the invitation since X2c and the QR has
  // drawn it since X2d; nothing copied it, and on a phone the address bar is
  // the hardest thing on the screen to copy by hand. The gate is the round
  // trip — what the button puts on the clipboard has to be a link that lands
  // somebody in this room.
  {
    const ctx = await newContext({
      viewport: { width: 390, height: 844 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/?join=${code}&life=0`);
    await until(page, "the copier never joined", () => ({ ok: globalThis.CITY?.room !== undefined }));
    await dismissCard(page);
    await page.click("#rail-roster");
    const offered = await page.evaluate(() => {
      const button = document.querySelector("#roster-copy");
      return {
        there: Boolean(button),
        url: button?.dataset.url,
        // Which half of the button this machine measures. `navigator.share` is
        // the phone's path and a headless Linux Chromium has none, so the
        // clipboard is what is asserted below — said out loud rather than
        // assumed, because the gate would otherwise be silent about having
        // measured only one of the two.
        hasShare: typeof navigator.share === "function",
        said: document.querySelector(".roster-copied")?.getAttribute("role"),
      };
    });
    check("the roster offers the invitation", offered.there === true, JSON.stringify(offered));
    check("and the confirmation is a status a screen reader hears",
      offered.said === "status", String(offered.said));
    check("the link is this room's join URL",
      offered.url === `${origin}/?join=${code}`, `${offered.url}`);

    if (offered.hasShare) {
      check("this browser has a share sheet, so the clipboard half is not measured here",
        true, "navigator.share exists");
    } else {
      await page.click("#roster-copy");
      const pasted = await page.evaluate(() => navigator.clipboard.readText());
      check("the button puts the join link on the clipboard", pasted === offered.url, pasted);
      const saidIt = await page.textContent(".roster-copied");
      check("and says so, in words", (saidIt ?? "").trim().length > 0, saidIt ?? "(nothing)");

      // The round trip: a second browser opens what was copied and is in the
      // room. A link that copies cleanly and refuses at the door would pass
      // every check above.
      const guestCtx = await newContext({ viewport: { width: 390, height: 844 } });
      const guest = await guestCtx.newPage();
      await guest.goto(pasted.includes("life=0") ? pasted : `${pasted}&life=0`);
      const landed = await until(guest, "the copied link never joined", () => {
        const city = globalThis.CITY;
        return { ok: city?.room !== undefined, room: city?.room, seat: city?.seat };
      }).catch((error) => ({ room: String(error.message), seat: -1 }));
      check("and somebody opening it lands in this room",
        landed.room === code && landed.seat > 0, JSON.stringify(landed));
      await leaveRoom(guest);
      await guestCtx.close();
    }
    check("the copier reported no page errors", errors.length === 0, errors.slice(0, 2).join(" | "));
    await ctx.close();

    // **The half a phone takes** (`a-fallback-needs-a-lever`). `navigator.share`
    // is the path every phone at V5 will use and no gate machine has it: a
    // headless Linux Chromium has no share sheet, so everything above measured
    // the clipboard. The platform API is installed before the page loads —
    // the PAGE is real, only the sheet is a double — and the question is
    // whether the button calls it with the invitation and leaves the clipboard
    // alone.
    const shareCtx = await newContext({ viewport: { width: 390, height: 844 } });
    await shareCtx.addInitScript(() => {
      globalThis.SHARED = [];
      navigator.share = (data) => { globalThis.SHARED.push(data); return Promise.resolve(); };
    });
    const sharePage = await shareCtx.newPage();
    await sharePage.goto(`${origin}/?join=${code}&life=0`);
    await until(sharePage, "the sharer never joined", () => ({ ok: globalThis.CITY?.room !== undefined }));
    await dismissCard(sharePage);
    await sharePage.click("#rail-roster");
    await sharePage.click("#roster-copy");
    const shared = await sharePage.evaluate(() => ({
      calls: globalThis.SHARED,
      said: document.querySelector(".roster-copied")?.textContent ?? "",
    }));
    check("a device with a share sheet is given the invitation, not the clipboard",
      shared.calls.length === 1 && shared.calls[0]?.url === `${origin}/?join=${code}`,
      JSON.stringify(shared.calls));
    check("and the words say it was shared rather than copied",
      shared.said.trim().length > 0 && shared.said !== "", shared.said || "(nothing)");
    await shareCtx.close();
  }


  // **Seat one builds.** Through the seam, and on dry ground the city picks
  // rather than a tile somebody remembered.
  const built = await a.page.evaluate(async () => {
    const city = globalThis.CITY;
    const { width, height, tiles } = city.state;
    for (let z = 6; z < height - 6; z += 1) {
      for (let x = 4; x + 6 < width - 4; x += 1) {
        const cells = Array.from({ length: 6 }, (unused, i) => z * width + x + i);
        const clear = cells.every((i) => tiles.terrain[i] !== 3 && tiles.terrain[i] !== 4
          && tiles.road[i] === 0 && tiles.buildingId[i] === 0);
        if (!clear) continue;
        const outcome = await city.apply({ type: "placeRoad", actor: city.seat, runs: [cells[0], 6] });
        return { result: outcome.result, cells };
      }
    }
    return { result: "no dry ground" };
  });
  check("seat one's road was accepted by the ROOM", built.result === "ok", String(built.result));

  // **And seat two sees it**, which is the whole claim: a frame carrying
  // somebody else's command, with no promise waiting for it, reaching the
  // mirror through `onMessage`.
  const seen = await until(b.page, "seat two never saw seat one's road", (cells) => {
    const road = globalThis.CITY.state.tiles.road;
    const laid = cells.filter((i) => road[i] !== 0).length;
    return { ok: laid === cells.length, laid, of: cells.length };
  }, built.cells, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the other seat saw it", seen.ok === true, seen.why ?? `${seen.laid} of ${seen.of} tiles`);

  // **The room's clock belongs to the host** (X2d). Until this slice the speed
  // button in a room changed its own label and nothing else: `room.setSpeed`
  // had no caller and there was no message between them, so a guest pressing it
  // watched the city carry on at whatever speed the room was started at. Three
  // claims, and they are different: the guest has no button at all (ruling 029
  // — remove it, do not disable it), the host's press reaches the room, and the
  // guest's LABEL follows without a message of its own.
  const buttons = await Promise.all([a, b].map(({ page }) => page.evaluate(() =>
    ({ speed: Boolean(document.querySelector("#speed")), label: document.querySelector("#speed")?.textContent ?? "" }))));
  check("only the host has a speed button", buttons[0].speed === true
    && buttons.slice(1).every((b) => b.speed === false), JSON.stringify(buttons));
  const was = await b.page.evaluate(() => globalThis.CITY.state.tick);
  await a.page.click("#speed");
  const followed = await until(b.page, "the guest's clock never followed the host's", () => ({
    ok: globalThis.CITY.roomSpeed !== 1,
    speed: globalThis.CITY.roomSpeed,
    tick: globalThis.CITY.state.tick,
  }), undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the host's press reaches the room, and the guest follows",
    followed.ok === true, followed.why ?? JSON.stringify(followed));
  check("and the city kept running while it changed", followed.tick >= was,
    `${was} then ${followed.tick}`);

  // **Stop the clock before comparing three hashes.** The pump never pauses, so
  // a hash read while frames are in flight compares a client to a room that has
  // moved on — and the first run of this gate duly reported three different
  // numbers with no divergence anywhere (`room_soak` learned the same thing).
  // Speed 0 is a room whose city stands still while its frames keep flowing.
  server.room.setSpeed(0);
  const settled = (page) => until(page, "a client never caught up to the stopped room", (want) => {
    const city = globalThis.CITY;
    return { ok: city.state.tick === want && city.pending === 0, tick: city.state.tick, want };
  }, server.room.tick(), 15_000);
  const ticks = await Promise.all([a, b].map(({ page }) => settled(page)))
    .catch((error) => { problems.push(String(error.message ?? error)); return []; });
  check("both clients caught up to the stopped room",
    ticks.length === 2 && ticks.every((t) => t.ok), JSON.stringify(ticks.map((t) => t?.tick)));

  // One city, by the project's own contract (`shared/statehash.js`).
  const hashes = await Promise.all([a, b].map(({ page }) => page.evaluate(() => globalThis.CITY.hash())));
  check("both browsers and the room are on one hash",
    hashes[0] === hashes[1] && hashes[0] === server.room.hash(),
    `${hashes[0]} / ${hashes[1]} / ${server.room.hash()}`);

  // **The same hour** (A63 against A41): the room's played clock, not each
  // page's own. Within one beat of each other, because the two read it from
  // different frames.
  const clocks = await Promise.all([a, b].map(({ page }) => page.evaluate(() => globalThis.CITY.roomSeconds)));
  // And the held moment: a stopped room's sun does not move (A41).
  await new Promise((resolve) => setTimeout(resolve, 500));
  const held = await Promise.all([a, b].map(({ page }) => page.evaluate(() => globalThis.CITY.roomSeconds)));
  check("a paused room holds its hour", held.every((s, i) => s === clocks[i]),
    `${clocks.join(" / ")} then ${held.join(" / ")}`);
  check("both clients take the hour from the room",
    clocks.every((s) => typeof s === "number") && Math.abs(clocks[0] - clocks[1]) < 1,
    `${clocks[0]} / ${clocks[1]}`);
  check("and the room's clock is running", Math.max(...clocks) > 0, `${Math.max(...clocks)} s`);

  // **A third player joins through the LOBBY** (X2b): no `?join=` in the URL,
  // just the code typed into the screen as a player would type it. This is the
  // whole of slice 5.2's join half driven end to end — the field, the
  // normalisation, the door's "any free seat", and the page that comes up.
  const third = await newContext({ viewport: { width: 1280, height: 800 } });
  const lobby = await third.newPage();
  const lobbyErrors = [];
  lobby.on("pageerror", (error) => lobbyErrors.push(`pageerror: ${error.message}`));
  lobby.on("console", (message) => {
    if (message.type() === "error") lobbyErrors.push(`console: ${message.text()}`);
  });
  await lobby.goto(`${origin}/?life=0`);
  await lobby.waitForSelector("#joinCode", { timeout: 30_000 });

  // The refusal first, because a button that always navigates proves nothing
  // about the field. Nonsense stays on the lobby and says why.
  await lobby.fill("#joinCode", "nonsense");
  await lobby.click("#join");
  const refused = await lobby.evaluate(() => {
    const line = document.querySelector(".lobby-join-problem");
    return { shown: line !== null && !line.hidden, words: line?.textContent ?? "", onLobby: Boolean(document.querySelector("#joinCode")) };
  });
  check("a bad code is refused on the lobby, in words", refused.shown && refused.words.length > 10
    && refused.onLobby, JSON.stringify(refused));

  // **And the DOOR's refusal, which is a different thing** (X2d). The check
  // above never leaves the page: `joinReady` rejects "nonsense" before a socket
  // is opened. A code that is well formed and names no room goes all the way to
  // the room registry, which answers `badCode` — and until X2d the page threw
  // that away and showed "the city failed to start", the same sentence a full
  // room, a taken seat and a client two versions behind all got.
  const absent = code === "ZZZZZZ" ? "YYYYYY" : "ZZZZZZ";
  await lobby.fill("#joinCode", absent);
  await lobby.click("#join");
  const fromDoor = await until(lobby, "the door's refusal never reached the lobby", () => {
    const line = document.querySelector(".lobby-join-problem");
    return {
      ok: line !== null && !line.hidden && (line.textContent ?? "").length > 10,
      words: line?.textContent ?? "",
      onLobby: Boolean(document.querySelector("#joinCode")),
      code: document.querySelector("#joinCode")?.value ?? "",
    };
  }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a room that does not exist is refused in the door's own words",
    fromDoor.ok === true && fromDoor.onLobby === true, fromDoor.why ?? JSON.stringify(fromDoor));
  // The two refusals must not read the same: "check what you typed" and "there
  // is no room with that code" ask for different next moves, which is the
  // distinction X1b drew at the door and X2d is about carrying to the screen.
  check("and it does not read like the one the field catches",
    fromDoor.words !== refused.words, `${refused.words} / ${fromDoor.words}`);
  // The code is still in the field, because that is the state the player was in.
  check("the code the player typed is still there", fromDoor.code.length > 0, fromDoor.code);

  // Then the real code, typed the way it is READ OUT — grouped and lower case.
  await lobby.fill("#joinCode", formatRoomCode(code).toLowerCase());
  await lobby.click("#join");
  const joined3 = await until(lobby, "the lobby never joined the room", () => {
    const city = globalThis.CITY;
    if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
    return { ok: true, room: city.room, seat: city.seat };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a code typed into the lobby joins the room", joined3.ok === true && joined3.room === code,
    joined3.why ?? JSON.stringify(joined3));
  // Seats one and two are taken, so the door had to choose — and the player
  // never said which. That is the X2b decision, seen from the furthest end.
  //
  // **Not seat 3 by name** (K6b): the number is incidental and this check is
  // about the door choosing. It read `=== 3` until the copy-link block above
  // joined and left a seat of its own, and the run went red for a reason that
  // was not a defect — a test transcribing a number rather than asserting what
  // it stands for.
  check("the door gave it a seat it never asked for",
    joined3.seat > 0 && joined3.seat !== 1 && joined3.seat !== 2, `seat ${joined3.seat}`);
  check("the lobby join reported no page or console errors", lobbyErrors.length === 0,
    lobbyErrors.slice(0, 3).join(" | "));
  await leaveRoom(lobby);
  await third.close();

  // **The inbox, end to end** (X3b). The item's own gate line: request →
  // approve → the demolition executes and is paid for, and the direct path is
  // refused. Seat two asks about the road seat one built above.
  //
  // Filing goes through the seam because the hand that FILES one is still
  // unbuilt — the inbox answers and withdraws, and asking needs a tool that
  // picks tiles. Answering goes through the PANEL, because that is the half
  // under test.
  // **Through the HAND, not the seam.** The whole claim is that the refusal is
  // the door, and `onResult` is the controller's callback — a command posted
  // through `CITY.apply` never reaches it, so an earlier version of this drove
  // the seam and then waited for a panel nothing had opened. The tool is
  // picked and a tile of the other seat's road is clicked, as a player would.
  await b.page.evaluate(async () => {
    const THREE = await import("/vendor/three.module.js");
    globalThis.THREE_VEC = THREE.Vector3;
  });
  const theirTile = await b.page.evaluate((cell) => {
    const { width } = globalThis.CITY.state;
    return { x: cell % width, y: Math.floor(cell / width) };
  }, built.cells[1]);
  const spot = await tilePixel(b.page, theirTile.x, theirTile.y);
  await b.page.click('#tools button[data-tool="bulldoze"]').catch(async () => {
    await b.page.evaluate(() => globalThis.CITY.controller.setTool("bulldoze"));
  });
  await b.page.mouse.move(spot.x, spot.y);
  await b.page.mouse.down();
  // **While the hand is down, before the command is issued** (X5 item 1).
  // `price()` runs `canDemolish` for the ghost, so the readout says `notOwner`
  // while the stroke is still being painted — and that goes through
  // `setPreview`, a SECOND call site for the same template. A fix that only
  // filled the token after the release would have left the brace on the screen
  // for as long as the player held the button.
  //
  // There is no HOVER preview to check: `tilesForStroke` returns nothing
  // without `ui.start`, deliberately (a pointer that is only passing over the
  // map must not paint a ghost), and this gate's first version asked for one
  // and got an empty readout. The preview is the drag.
  const painted = await until(b.page, "the stroke never previewed a refusal", () => {
    const readout = document.querySelector("[data-result]");
    return { ok: readout?.dataset.result === "notOwner", words: readout?.textContent ?? "" };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the ghost says whose ground it is while the hand is down, with no brace in it",
    painted.ok === true && /Mayor 1\b/.test(painted.words ?? "")
      && !/[{}]/.test(painted.words ?? ""), painted.why ?? painted.words);
  await b.page.mouse.up();
  const direct = await until(b.page, "the demolish was never refused", () => {
    const readout = document.querySelector("[data-result]");
    return {
      ok: readout?.dataset.result === "notOwner",
      said: readout?.dataset.result ?? "nothing",
      words: readout?.textContent ?? "",
    };
  }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the direct path is refused — nothing you did not build is yours to destroy",
    direct.ok === true, direct.why ?? direct.said);
  // **And the refusal says WHOSE** (X5 item 1). `result.notOwner` is the one
  // `result.*` string with a token in it, `hud.js` renders every answer the
  // reducer gives through `t(`result.${result}`)`, and `t()` leaves an unfilled
  // token in the output by design — so `smoke-X3b-territory.png` showed the
  // player *"That belongs to {player}"*. Two checks, because a name and the
  // absence of a brace are different claims: a string could carry the owner's
  // name and still trail an unfilled `{tiles}` from a later edit.
  // Seat one joined without a name here, so the name it is called is the ROOM's
  // fallback — which is the case worth driving: `seats.js` exists because a seat
  // visible on the map must never be nameless in a panel that is about it.
  check("the refusal names the owner rather than its own template",
    /Mayor 1\b/.test(direct.words ?? ""), direct.words ?? "");
  check("no brace reaches the screen", /[{}]/.test(direct.words ?? "") === false, direct.words ?? "");

  // **Filing goes through the HAND now** (X3b, 2026-10-08): the refusal above is
  // the door. Seat two's demolish was refused `notOwner`, so the game offered to
  // ask — the panel is open on their screen with the owner named in it, and all
  // that is left is to fill it in and press Ask. No new tool, and the player is
  // already looking at the ground in question.
  const offered = await until(b.page, "the refusal did not offer to ask", () => {
    const panel = document.querySelector("#ask");
    return { ok: panel !== null && !panel.hidden, words: panel?.querySelector(".ask-what")?.textContent ?? "" };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a refused demolish offers to ask, and names the owner", offered.ok === true,
    offered.why ?? offered.words);

  // **"Leave it" first, because declining to ask is a thing a player does**
  // (the room control census, 2026-11-19: `#ask-cancel` had never been pressed
  // by any gate). The panel has three buttons and two of them were driven; the
  // third is the one that must leave nothing behind — no request filed, and the
  // panel closed rather than hidden-but-armed, because the next refusal opens
  // it again and a stale `asking` would file the OLD tiles.
  const askedBefore = await b.page.evaluate(() => globalThis.CITY.state.requests.length);
  await b.page.fill("#ask-title", "Never mind");
  await b.page.click("#ask-cancel");
  const cancelled = await b.page.evaluate(() => ({
    hidden: document.querySelector("#ask")?.hidden === true,
    requests: globalThis.CITY.state.requests.length,
    title: document.querySelector("#ask-title")?.value ?? "",
  }));
  check("the ask panel can be closed without asking, and files nothing",
    cancelled.hidden === true && cancelled.requests === askedBefore,
    `${askedBefore} → ${cancelled.requests} request(s), hidden ${cancelled.hidden}`);
  // And the door opens again: a cancel that armed nothing is a cancel a player
  // can use twice.
  await b.page.mouse.move(spot.x, spot.y);
  await b.page.mouse.down();
  await b.page.mouse.up();
  const reopened = await until(b.page, "the panel did not open again after a cancel", () => {
    const panel = document.querySelector("#ask");
    return { ok: panel !== null && !panel.hidden };
  }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("and the next refusal offers again", reopened.ok === true, reopened.why ?? "");

  // **The other button first** (§25.4): the same panel files a report, which
  // asks for nothing and ends as an acknowledgement. Filed, read back, and
  // withdrawn again so the demolition below is the only thing in the inbox.
  await b.page.fill("#ask-title", "Your road is noisy");
  await b.page.fill("#ask-reason", "Carts all night");
  await b.page.fill("#ask-offer", "99");
  await b.page.click("#ask-report");
  const reported = await until(b.page, "the report was never filed", () => {
    const nuisance = globalThis.CITY.state.requests.filter((r) => r.kind === "nuisance");
    return { ok: nuisance.length > 0, offer: nuisance[0]?.offer, title: nuisance[0]?.title };
  }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  // **The offer is dropped**, whatever was in the field: nobody pays somebody
  // to be told about a noise, and a number the owner could never take would
  // read as an offer in their inbox.
  check("a report is filed, and offers nothing however much was typed",
    reported.ok === true && reported.offer === 0 && reported.title === "Your road is noisy",
    reported.why ?? JSON.stringify(reported));
  await b.page.evaluate(async () => {
    const city = globalThis.CITY;
    const mine = city.state.requests.find((r) => r.kind === "nuisance" && r.status === "pending");
    if (mine) await city.apply({ type: "withdrawRequest", actor: city.seat, id: mine.id });
  });

  // Then the demolition, through the same door.
  await b.page.mouse.move(spot.x, spot.y);
  await b.page.mouse.down();
  await b.page.mouse.up();
  await until(b.page, "the second refusal did not offer to ask", () => {
    const panel = document.querySelector("#ask");
    return { ok: panel !== null && !panel.hidden };
  }, undefined, 15_000);
  await b.page.fill("#ask-title", "Your road blocks my pipe");
  await b.page.fill("#ask-reason", "It runs through my water main");
  await b.page.fill("#ask-offer", "40");
  await b.page.click("#ask-send");
  const filed = await until(b.page, "the request was never filed", () => {
    const pending = globalThis.CITY.state.requests.filter((r) => r.status === "pending");
    return { ok: pending.length > 0, pending: pending.length,
      offer: pending[0]?.offer, title: pending[0]?.title };
  }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the panel files the request, with what was typed in it",
    filed.ok === true && filed.offer === 40 && filed.title === "Your road blocks my pipe",
    filed.why ?? JSON.stringify(filed));

  // --- CG39: a request the room refuses used to vanish ----------------------
  //
  // `fileAsk` closed the panel one line before the answer arrived and threw
  // the answer away, so a refusal — `rateLimited` at three pending between one
  // pair, or `invalid` — disappeared **without a word** and the player believed
  // it had been sent. A refusal is the one outcome this panel exists to report.
  //
  // The quota is filled through the seam (three pending between this pair is
  // the cap, `LIMITS.PENDING_REQUESTS_PER_PAIR`), because what is being tested
  // is the PANEL's behaviour on a refusal rather than the engine's counting,
  // which `test/requests.test.js` already pins.
  const quota = await b.page.evaluate(async () => {
    const city = globalThis.CITY;
    const tile = city.state.requests.find((r) => r.status === "pending");
    const out = [];
    for (let n = 0; n < 3; n += 1) {
      const outcome = await city.apply({
        type: "requestDemolition", actor: city.seat, runs: tile?.runs ?? [],
        title: `Filler ${n}`, reason: "to fill the quota", offer: 0,
      });
      out.push(outcome.result);
    }
    return {
      results: out,
      pending: city.state.requests.filter((r) => r.status === "pending").length,
    };
  });
  // Then the panel, by hand, exactly as the two filings above: a refused
  // bulldoze offers to ask, and the ask is sent.
  await b.page.mouse.move(spot.x, spot.y);
  await b.page.mouse.down();
  await b.page.mouse.up();
  await until(b.page, "the third refusal did not offer to ask", () => {
    const panel = document.querySelector("#ask");
    return { ok: panel !== null && !panel.hidden };
  }, undefined, 15_000);
  await b.page.fill("#ask-title", "One too many");
  await b.page.fill("#ask-reason", "The quota is full");
  await b.page.click("#ask-send");
  const quotaRefusal = await until(b.page, "the panel neither closed nor said anything", () => {
    const panel = document.querySelector("#ask");
    const problem = document.querySelector("#ask-problem");
    return {
      ok: panel !== null && (!panel.hidden ? problem !== null && !problem.hidden : true),
      open: panel !== null && !panel.hidden,
      said: problem?.textContent?.trim() ?? "",
      code: problem?.dataset?.result ?? "",
    };
  }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a refused request keeps the panel open and says why (CG39)",
    quotaRefusal.open === true && quotaRefusal.code === "inboxFull"
    && quotaRefusal.said.length > 10 && /[{}]/.test(quotaRefusal.said) === false,
    quotaRefusal.why ?? `${quota.pending} pending (${quota.results.join(", ")}); `
      + `open ${quotaRefusal.open}, code "${quotaRefusal.code}", said "${quotaRefusal.said}"`);
  // And the player can still get out of it.
  await b.page.click("#ask-cancel");
  const closed = await b.page.evaluate(() => ({
    open: !document.querySelector("#ask")?.hidden,
    said: document.querySelector("#ask-problem")?.textContent ?? "",
  }));
  check("and Cancel still closes it, with the refusal cleared (CG39)",
    closed.open === false && closed.said === "", JSON.stringify(closed));

  // Seat ONE answers it, in the panel, as a player would.
  const waiting = await until(a.page, "the request never reached the owner's inbox", () => {
    const city = globalThis.CITY;
    const rail = document.querySelector("#rail-inbox");
    return { ok: rail !== null && city.state.requests.some((r) => r.status === "pending"),
      rail: rail !== null, requests: city.state.requests.length };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the owner's inbox exists and has the request in it", waiting.ok === true,
    waiting.why ?? JSON.stringify(waiting));

  await dismissCard(a.page);
  await a.page.click("#rail-inbox");
  const drawn = await until(a.page, "the inbox drawer never drew the row", () => {
    const rows = [...document.querySelectorAll(".inbox-row")].map((el) => el.textContent?.trim());
    const agree = document.querySelector('.inbox-row button[data-action="approve"]');
    return { ok: rows.length > 0 && agree !== null, rows: rows.length,
      words: rows[0]?.slice(0, 60) ?? "" };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the inbox draws the row, in words", drawn.ok === true,
    drawn.why ?? `${drawn.rows} row(s): ${drawn.words}`);

  const purseBefore = await a.page.evaluate(() => globalThis.CITY.state.players
    .find((p) => p.seat === globalThis.CITY.seat).treasury);
  await a.page.click('.inbox-row button[data-action="approve"]');
  // The tile the request was actually ABOUT — one, because the demolish that
  // opened the panel was a single click. An earlier cut waited for all six of
  // seat one's road to go and reported "never cleared" about a request that had
  // been honoured exactly as filed.
  const cleared = await until(b.page, "the tile was never cleared", (cell) => {
    const road = globalThis.CITY.state.tiles.road;
    return { ok: road[cell] === 0, still: road[cell] };
  }, built.cells[1], 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("agreeing in the inbox clears the ground, on the OTHER client",
    cleared.ok === true, cleared.why ?? JSON.stringify(cleared));

  const purseAfter = await a.page.evaluate(() => globalThis.CITY.state.players
    .find((p) => p.seat === globalThis.CITY.seat).treasury);
  check("and the owner was paid the offer", purseAfter - purseBefore === 40,
    `${purseBefore} → ${purseAfter}`);
  await a.page.click("#rail-inbox");

  // **Pointing at something** (X3b). Seven canned phrases from a closed list;
  // the inspector is already open on the tile, which is why the control is
  // there. The receiving seat gets it as an alert that is a BUTTON, and
  // pressing it moves their camera — which is the half the item names.
  const pinged = await a.page.evaluate(async () => {
    const city = globalThis.CITY;
    return (await city.apply({ type: "ping", actor: city.seat, x: 12, z: 14, message: "look" })).result;
  });
  check("a ping is accepted", pinged === "ok", String(pinged));
  const heard = await until(b.page, "the other seat never heard the ping", () => {
    const go = document.querySelector(".alert-go[data-ping]");
    return { ok: go !== null, at: go?.dataset.ping ?? "", words: go?.textContent?.trim() ?? "" };
  }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the other seat sees it, named and placed", heard.ok === true && heard.at === "12,14",
    heard.why ?? JSON.stringify(heard));

  // **And the seat that sent it** (CG29, fastengine's audit). A ping is a
  // command, so the frame carrying it back is the frame that ANSWERS this
  // seat's own post — neither a tick nor a push — and `game.js` filtered that
  // frame out: every event on it went nowhere, so the player who pressed the
  // button was the one person in the room who saw nothing. The same line drops
  // other seats' commands and the room's own ticks whenever this seat has a
  // post in flight, which is what made "a seat that builds every few seconds
  // sees almost no alert".
  const sender = await until(a.page, "the sender never saw their own ping", () => {
    const go = document.querySelector(".alert-go[data-ping]");
    return { ok: go !== null, at: go?.dataset.ping ?? "", words: go?.textContent?.trim() ?? "" };
  }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("and so does the seat that sent it, because its own frame is still a frame",
    sender.ok === true && sender.at === "12,14", sender.why ?? JSON.stringify(sender));

  // And pressing it takes them there.
  const before = await b.page.evaluate(() => ({
    x: globalThis.CITY.renderer.view.targetX, z: globalThis.CITY.renderer.view.targetZ,
  }));
  await b.page.click(".alert-go[data-ping]");
  const after = await until(b.page, "the camera never moved", (was) => {
    const view = globalThis.CITY.renderer.view;
    const moved = Math.abs(view.targetX - was.x) + Math.abs(view.targetZ - was.z);
    return { ok: moved > 0.5, moved: Math.round(moved * 100) / 100, x: view.targetX, z: view.targetZ };
  }, before, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("and pressing it jumps the camera to the tile", after.ok === true,
    after.why ?? JSON.stringify(after));

  // **Chat** (X3b). Off by default, so the room this gate boots has it off and
  // the panel is absent — which is the first thing to check, because a control
  // that can never carry anything is worse than none.
  const noChat = await a.page.evaluate(() => document.querySelector("#rail-chat") === null);
  check("a room with chat off has no chat panel at all", noChat === true, String(noChat));

  // And the ON path, in a room made with chat enabled. Two browsers, because a
  // line one player cannot see the other say proves nothing — and on this
  // server rather than a second one, since the registry can hold both.
  const talkative = server.rooms.add({
    options: { seed: 2024, width: 48, height: 48, seats: 4, chatEnabled: true },
  });
  check("a room can be made with chat on", talkative.ok === true, String(talkative.reason));
  if (talkative.ok) {
    server.rooms.start();
    const chatCode = talkative.room.code();
    const talkers = [];
    for (const seatWanted of [1, 2]) {
      const context = await newContext({ viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
      page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
      await page.goto(`${origin}/?join=${chatCode}&seat=${seatWanted}&life=0`);
      await until(page, `chat seat ${seatWanted} never joined`, () => ({ ok: globalThis.CITY?.room !== undefined }));
      await dismissCard(page);
      talkers.push({ context, page, errors });
    }
    await talkers[0].page.click("#rail-chat");
    await talkers[1].page.click("#rail-chat");
    await talkers[0].page.fill("#chat-text", "  Hello  there  ");
    await talkers[0].page.click("#chat-send");
    const heard = await until(talkers[1].page, "the other seat never heard the line", () => {
      const lines = [...document.querySelectorAll(".chat-line")].map((el) => el.textContent?.trim());
      return { ok: lines.length > 0, lines };
    }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    // Trimmed and collapsed on the way in, by the same sanitiser a request
    // title goes through — and rendered as TEXT, which is why the markup below
    // comes back as characters rather than as an element.
    check("a line reaches the other seat, trimmed", heard.ok === true
      && String(heard.lines?.[0]).includes("Hello there"), heard.why ?? JSON.stringify(heard.lines));

    await talkers[0].page.fill("#chat-text", "<b>not bold</b>");
    await talkers[0].page.click("#chat-send");
    const safe = await until(talkers[1].page, "the second line never arrived", () => {
      const last = [...document.querySelectorAll(".chat-line")].pop();
      return { ok: (last?.textContent ?? "").includes("not bold"),
        bold: last?.querySelector("b") !== null && last?.querySelector("b") !== undefined,
        text: last?.textContent ?? "" };
    }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("and markup arrives as characters, not as markup",
      safe.ok === true && safe.bold === false, safe.why ?? JSON.stringify(safe));
    // **And the log is a log, not a numbered list** (CG26). The panel's CSS
    // stopped at its buttons (CG96), so the `<ol>` kept Chromium's numbering
    // and its marker — "1. Mayor 2hello from native" — with the speaker run
    // into the words, exactly as the roster read "Mayor 1playing". The gate
    // above cannot see any of it: `textContent` is the same string either way,
    // which is why this measures pixels and the list marker.
    const shape = await talkers[1].page.evaluate(() => {
      const line = document.querySelector(".chat-line");
      const who = line?.querySelector(".chat-who");
      const text = line?.querySelector(".chat-text");
      const log = document.querySelector(".chat-log");
      const field = document.querySelector("#chat-text");
      if (!line || !who || !text || !log || !field) return { why: "the chat log has no line spans" };
      const w = who.getBoundingClientRect();
      const x = text.getBoundingClientRect();
      const f = field.getBoundingClientRect();
      return {
        marker: getComputedStyle(log).listStyleType,
        gap: Math.round(x.left - w.right),
        wrapped: x.top >= w.bottom - 1,
        field: Math.round(f.height),
        fits: log.scrollWidth <= log.clientWidth + 1,
      };
    });
    check("the chat log is a log, not a numbered list (CG26)",
      shape.marker === "none" && (shape.wrapped === true || shape.gap >= 3)
      && shape.field >= 32 && shape.fits === true,
      shape.why ?? `marker ${shape.marker}, ${shape.gap}px between the name and the words, field ${shape.field}px tall, fits: ${shape.fits}`);

    check("neither talker reported a page or console error",
      talkers.every((t) => t.errors.length === 0),
      talkers.flatMap((t) => t.errors).slice(0, 3).join(" | "));

    // **The host removes a seat** (X2d). Here rather than in the room above,
    // because a kicked seat is gone and everything after this needs the two
    // seats up there — this room has two of its own and is finished with them.
    //
    // Three claims, and they are different: the host is offered a Remove on
    // everybody else's row and not their own, the guest is offered none;
    // pressing it ends that player's session on the lobby with the door's own
    // sentence; and the CITY hears about it as a `CMD_LEAVE` in the frame, so
    // the host's own roster moves rather than only the kicked page.
    // The roster is behind its own rail button, like the inbox and the chat.
    await talkers[0].page.click("#rail-roster");
    await talkers[1].page.click("#rail-roster");
    const offered = await talkers[0].page.evaluate(() => ({
      onTheirs: Boolean(document.querySelector('.roster-row:not(.you) [data-action="remove"]')),
      onMine: Boolean(document.querySelector('.roster-row.you [data-action="remove"]')),
    }));
    check("the host is offered a removal on somebody else's row and not their own",
      offered.onTheirs === true && offered.onMine === false, JSON.stringify(offered));
    const guestOffered = await talkers[1].page.evaluate(() =>
      document.querySelectorAll('[data-action="remove"]').length);
    check("a guest is offered none", guestOffered === 0, `${guestOffered} remove buttons`);

    await talkers[0].page.click('.roster-row:not(.you) [data-action="remove"]');
    const back = await until(talkers[1].page, "the removed player never left the city", () => ({
      ok: document.querySelector("#joinCode") !== null,
      said: document.querySelector(".lobby-join-problem")?.textContent ?? "",
    }), undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("the removed player is back on the lobby, told why",
      back.ok === true && back.said.length > 10, back.why ?? JSON.stringify(back));
    const told = await until(talkers[0].page, "the host's own city never heard", () => {
      const player = globalThis.CITY.state.players.find((p) => p.seat === 2);
      return { ok: player?.status === 3, status: player?.status };
    }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("and the city knows, in the frame, like everything else",
      told.ok === true, told.why ?? JSON.stringify(told));

    for (const talker of talkers) await closeClient(talker);
  }

  // **What happened while you were away** (X4h). The alert list is the feed and
  // this is the RECORD: it is hashed state, so the two browsers must show the
  // same rows, and it survives a page that was closed — which the alert list,
  // living in the page, cannot. Driven here because by now both seats have
  // joined and a request has been filed and resolved between them, which is
  // most of what the panel is for.
  await a.page.click("#rail-chronicle");
  await b.page.click("#rail-chronicle");
  const histories = await Promise.all([a, b].map(({ page }) => page.evaluate(() => ({
    rows: [...document.querySelectorAll(".chronicle-row")].map((el) => el.textContent?.trim()),
    entries: globalThis.CITY.state.chronicle.entries.length,
  }))));
  check("both seats see the same history, and it is not empty",
    histories[0].entries > 1 && histories[0].rows.length === histories[1].rows.length
    && histories[0].rows.join("|") === histories[1].rows.join("|"),
    JSON.stringify(histories.map((h) => h.rows.length)));
  check("and it says who, in words", histories[0].rows.some((r) => String(r).includes("Mayor 1")),
    histories[0].rows.slice(0, 3).join(" / "));
  // **Nobody is Mayor 0.** The first run of this block read "Mayor 0 agreed to
  // clear the ground": `requestResolved` carried an id and a status, which is
  // all an alert beside the live request needs and not enough for a row read
  // an hour later. Seat 0 is the CITY — the weather's row — and a sentence
  // naming it as a player is the shape that defect takes. Asserted on the
  // words rather than on the state, because the state was correct both times.
  const seatZero = histories[0].rows.filter((r) => String(r).includes("Mayor 0"));
  check("and nobody in it is Mayor 0", seatZero.length === 0, seatZero.join(" / "));

  // **A standing answer** (X3b): what happens to requests while nobody is
  // looking. Seat one sets "always agree", seat two asks about the rest of its
  // road, and the MONTH answers — the request is gone and the ground with it,
  // with nobody having pressed anything.
  await a.page.click("#rail-inbox");
  await a.page.click('.inbox-policy button[data-policy="approve"]');
  const policy = await until(a.page, "the standing answer never took", () => {
    const player = globalThis.CITY.state.players.find((p) => p.seat === globalThis.CITY.seat);
    const pressed = document.querySelector('.inbox-policy button[data-policy="approve"]');
    return { ok: player?.requestPolicy === "approve" && pressed?.getAttribute("aria-pressed") === "true",
      policy: player?.requestPolicy, pressed: pressed?.getAttribute("aria-pressed") };
  }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a standing answer can be set, and the control says so",
    policy.ok === true, policy.why ?? JSON.stringify(policy));

  // **All three answers, not the one this gate needs** (the room control
  // census, 2026-11-19). `approve` was driven and `manual` and `decline` were
  // not, in a set of three closed policies where the OTHER two are the ones a
  // player reaches for when a neighbour is asking too often — "always say no"
  // is the answer this feature exists to make possible without being at the
  // keyboard. Each is pressed, read back off the city, and put back to
  // `approve` so the standing answer below is still the one this block means.
  const policies = await a.page.evaluate(async () => {
    const out = [];
    for (const want of ["decline", "manual", "approve"]) {
      document.querySelector(`.inbox-policy button[data-policy="${want}"]`)?.click();
      for (let n = 0; n < 60 && globalThis.CITY.pending > 0; n += 1) {
        await new Promise((r) => setTimeout(r, 20));
      }
      const city = globalThis.CITY;
      const player = city.state.players.find((p) => p.seat === city.seat);
      const button = document.querySelector(`.inbox-policy button[data-policy="${want}"]`);
      out.push({ want, got: player?.requestPolicy, pressed: button?.getAttribute("aria-pressed") });
    }
    return out;
  });
  check("and every one of the three standing answers reaches the city",
    policies.every((p) => p.got === p.want && p.pressed === "true"),
    policies.map((p) => `${p.want}→${p.got}/${p.pressed}`).join(" "));
  await a.page.click("#rail-inbox");

  const standing = await b.page.evaluate(async (cells) => {
    const city = globalThis.CITY;
    // **The whole original run**, not the tiles that happen to be left. A run
    // is `[start, length]` and the tiles still standing are no longer
    // contiguous — one in the middle went to the demolition above — so
    // `[left[0], left.length]` named a span that included a cleared tile and
    // ran one past the end. The reducer is perfectly happy to be asked about
    // ground that is already bare; it is the gate that cannot invent a run.
    const outcome = await city.apply({
      type: "requestDemolition", actor: city.seat, runs: [cells[0], cells.length],
      title: "The rest of it", reason: "Same pipe", offer: 10,
    });
    return { result: outcome.result, tiles: cells };
  }, built.cells);
  check("a second request is filed against a standing answer", standing.result === "ok",
    JSON.stringify(standing.result));
  // Let the room reach the next month. At the fast speed a sim-month is under a
  // second of wall clock, and the pass is where a standing answer is given.
  server.room.setSpeed(3);
  const answered = await until(b.page, "the standing answer never fired", (tiles) => {
    const road = globalThis.CITY.state.tiles.road;
    const left = (tiles ?? []).filter((i) => road[i] !== 0).length;
    const mine = globalThis.CITY.state.requests.filter((r) => r.status === "pending").length;
    return { ok: left === 0 && mine === 0, left, pending: mine };
  }, standing.tiles, 30_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the month answers it, with nobody pressing anything",
    answered.ok === true, answered.why ?? JSON.stringify(answered));

  // **Watching without playing** (X4e). A third browser joins with `?watch=1`,
  // takes no seat, sees the city — and has no tools at all, because a toolbar
  // that only ever says no is the "present but inert" control ruling 029 is
  // about.
  const seats = server.room.seats().length;
  const watchCtx = await newContext({ viewport: { width: 1280, height: 800 } });
  const watcher = await watchCtx.newPage();
  const watchErrors = [];
  watcher.on("pageerror", (error) => watchErrors.push(`pageerror: ${error.message}`));
  watcher.on("console", (m) => { if (m.type() === "error") watchErrors.push(`console: ${m.text()}`); });
  // **Through the BUTTON, not the URL** (the lobby control census, 2026-11-19):
  // `?watch=1` was covered and `#watch` — "Just watch", beside Join, the only
  // way a player reaches this at all — had never been pressed by anything. The
  // lobby is opened, the code typed in and the button pressed, which is also
  // the one path that proves the button carries the code from the same field
  // Join uses.
  await watcher.goto(`${origin}/?life=0`);
  await watcher.waitForSelector("#joinCode", { timeout: 30_000 });
  await watcher.fill("#joinCode", formatRoomCode(code));
  await watcher.click("#watch");
  const watching = await until(watcher, "the watcher never got a city", () => {
    const city = globalThis.CITY;
    if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
    return { ok: true, seat: city.seat, width: city.state?.width,
      tools: document.querySelectorAll("#tools button").length,
      overlays: document.querySelectorAll(".hud-overlays button").length };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("a watcher sees the city", watching.ok === true && watching.width === SIZE,
    watching.why ?? JSON.stringify(watching));

  // **And its tool keys do nothing** (CG18, fastengine's port audit). The HUD
  // leaves the toolbar out for a watcher and the CONTROLLER was never told, so
  // `r`, `z` and the rest still picked a tool — and a stroke then posted a
  // command the room DROPS rather than refuses (`submit` returns false for seat
  // 0), so that post waited for ever. The keys are pressed here and the answer
  // is read three ways: no tool in hand, nothing pending, and the city
  // unchanged.
  const keys = await watcher.evaluate(async () => {
    const city = globalThis.CITY;
    const before = { pending: city.pending, roads: 0 };
    for (let i = 0; i < city.state.tiles.road.length; i += 1) {
      if ((city.state.tiles.road[i] & 16) !== 0) before.roads += 1;
    }
    // **The canvas has to have the focus first** (ruling 028, CG101): the
    // controller ignores keys the focus owns, and the first cut of this row
    // dispatched them with a BUTTON focused — the card's own dismiss — so it
    // passed against the unfixed code too. A row that cannot fail is worse than
    // no row.
    document.getElementById("city")?.focus();
    // `r`, `a`, `w`, `p`, `l`, `b` are the real tool keys (`TOOLS[*].key`); the
    // zones are 1, 2, 3.
    for (const key of ["r", "a", "w", "p", "l", "b", "1", "2", "3"]) {
      globalThis.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    await new Promise((r) => setTimeout(r, 300));
    let roads = 0;
    for (let i = 0; i < city.state.tiles.road.length; i += 1) {
      if ((city.state.tiles.road[i] & 16) !== 0) roads += 1;
    }
    return { tool: city.controller?.tool, pending: city.pending, before: before.roads, roads };
  });
  check("a watcher's tool keys pick no tool, and nothing waits for an answer (CG18)",
    (keys.tool === undefined || keys.tool === null) && keys.pending === 0
      && keys.roads === keys.before,
    JSON.stringify(keys));
  check("and takes no seat", server.room.seats().length === seats,
    `${seats} seats before, ${server.room.seats().length} after`);
  check("and has no tools at all", watching.tools === 0, `${watching.tools} tool buttons`);
  // Everything that READS the city is still there — this is watching, not a
  // crippled game.
  check("but can still read the city", watching.overlays > 0, `${watching.overlays} overlays`);
  check("the watcher reported no page or console errors", watchErrors.length === 0,
    watchErrors.slice(0, 3).join(" | "));
  await watchCtx.close();

  // **Who is in the room** (X4): the last two commands with handlers and no
  // control, and the home of the two seat events. Built from `state.players`,
  // so every client draws the same list without a wire message.
  await b.page.click("#rail-roster");
  const roster = await until(b.page, "the roster never drew", () => {
    const rows = [...document.querySelectorAll(".roster-row")].map((el) => ({
      seat: el.dataset.seat, you: el.classList.contains("you"),
      text: el.textContent?.trim() ?? "",
    }));
    return { ok: rows.length > 0, rows };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the roster lists every seat in the room",
    roster.ok === true && roster.rows.length === server.room.state.players.length,
    roster.why ?? JSON.stringify(roster.rows?.map((r) => r.seat)));
  check("and marks which one is you", (roster.rows ?? []).filter((r) => r.you).length === 1,
    JSON.stringify(roster.rows?.map((r) => `${r.seat}:${r.you}`)));

  // **And the row is a ROW** (CG24, closed by CG96's CSS and watched by nothing
  // until now). The markup always carried `.roster-row`, `.roster-name` and
  // `.roster-status`; the stylesheet carried no rule for any of them, so the
  // name span and the status span were one word — the audit's shot read
  // "Mayor 1playing". CSS cannot fail a unit test, and the gate that drove this
  // panel read `textContent`, which is the same string either way. So this
  // measures the GAP, in pixels, and allows the wrap the rule also asks for.
  const shape = await b.page.evaluate(() => {
    const row = document.querySelector(".roster-row");
    const name = row?.querySelector(".roster-name");
    const status = row?.querySelector(".roster-status");
    if (!row || !name || !status) return { why: "no name or status span" };
    const r = row.getBoundingClientRect();
    const n = name.getBoundingClientRect();
    const t = status.getBoundingClientRect();
    return {
      height: Math.round(r.height),
      gap: Math.round(t.left - n.right),
      wrapped: t.top >= n.bottom - 1,
      text: row.textContent?.trim() ?? "",
    };
  });
  check("a roster row is laid out, not run together (CG24)",
    shape.height >= 28 && (shape.wrapped === true || shape.gap >= 3),
    shape.why ?? `${shape.height}px tall, ${shape.gap}px between the name and the status${shape.wrapped ? " (wrapped)" : ""}: "${shape.text}"`);

  // Saying you are away reaches every client, because it is hashed state.
  await b.page.click('.roster-row.you button[data-action="away"]');
  const away = await until(a.page, "the other seat never heard about it", (who) => {
    const player = globalThis.CITY.state.players.find((p) => p.seat === who);
    return { ok: player?.status === 1, status: player?.status };
  }, 2, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("away reaches the other client, because a status is hashed state",
    away.ok === true, away.why ?? JSON.stringify(away));
  // And the one control says which way it goes.
  const back = await until(b.page, "the away button never became a back button", () => {
    const button = document.querySelector('.roster-row.you button[data-action="back"]');
    return { ok: button !== null, label: button?.textContent ?? "" };
  }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("and the control now offers the way back", back.ok === true, back.why ?? back.label);
  await b.page.click('.roster-row.you button[data-action="back"]');
  await b.page.click("#rail-roster");

  // **Whose city is which** (X3b, Q61). The territory overlay has coloured
  // buildings by owner since V7 with no control at all; this is the control,
  // driven as a player would, with two seats' work on the map. The legend is
  // the half a gate can assert — §16's "never colour alone", which for
  // territory means a NAMED row per seat — and the picture is saved for
  // somebody to open, because no gate has ever caught a renderer defect of
  // this kind.
  // The first-run controls card covers the map, and a screenshot of a dialog is
  // not a screenshot of an overlay. Dismissed before anything is shot.
  await dismissCard(b.page);
  // `#rail-overlays` first: the rail is a drawer and its buttons are in the DOM
  // while it is shut, so clicking one without opening it waits for ever on a
  // control that is present and not visible (the inert-control lesson).
  await b.page.click("#rail-overlays");
  await b.page.click('.hud-overlays button[data-overlay="territory"]');
  const shown = await until(b.page, "the territory overlay never came on", () => {
    const rows = [...document.querySelectorAll(".legend-seat")]
      .map((el) => el.textContent?.trim()).filter(Boolean);
    return { ok: globalThis.CITY.overlay === "territory" && rows.length > 0, overlay: globalThis.CITY.overlay, rows };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the territory overlay has a control, and it works", shown.ok === true,
    shown.why ?? JSON.stringify(shown));
  // Against the ROOM's own player list, not a literal: by this point the lobby
  // join above has taken a third seat, and the first cut of this asked for two
  // and failed about a legend that was right. The claim is "every seat", so the
  // number comes from the thing that knows.
  const inRoom = server.room.state.players.length;
  check("its legend names every seat in the room", (shown.rows ?? []).length === inRoom,
    `${(shown.rows ?? []).length} rows for ${inRoom} players: ${JSON.stringify(shown.rows)}`);
  // **What this picture is, and is not.** It shows the control and the legend —
  // the half §16 calls "never colour alone", and the half a gate can assert.
  // It does NOT show two seats' buildings in two colours, because territory
  // colours BUILDINGS and this room is three months old with none: a city that
  // has nothing to show makes a green picture of a right overlay (V7's wash,
  // exactly). That half of the item's gate line needs a played multi-seat city
  // and is still open.
  await b.page.screenshot({ path: "reports/smoke-X3b-territory.png" });
  await b.page.click('.hud-overlays button[data-overlay="territory"]');
  await b.page.click("#rail-overlays");

  // **Hosting, through the lobby** (X2c). A browser that nobody gave a code to:
  // it picks its options on the new-game screen, clicks Host, and the room it
  // gets is a NEW one — not the one this gate booted the server with — which is
  // the whole of "four people start a room without a URL parameter".
  const hostCtx = await newContext({ viewport: { width: 1280, height: 800 } });
  const hostPage = await hostCtx.newPage();
  const hostErrors = [];
  hostPage.on("pageerror", (error) => hostErrors.push(`pageerror: ${error.message}`));
  hostPage.on("console", (message) => {
    if (message.type() === "error") hostErrors.push(`console: ${message.text()}`);
  });
  await hostPage.goto(`${origin}/?life=0`);
  await hostPage.waitForSelector("#host", { timeout: 30_000 });
  // **The region rules, chosen the way a host chooses them** (X8). Era 31
  // priced three of them at 200 games an arm and the lobby had a row for none
  // — so this presses the rows, hosts, and asks the ROOM what it is playing.
  // Pressed rather than passed in a URL: the control is the thing that was
  // missing, and `?money=` would prove the parameter and not the screen.
  const regionRows = await hostPage.evaluate(() => ({
    block: document.querySelector('.lobby-block[data-group="region"]') !== null,
    hint: document.querySelector('.lobby-block[data-group="region"] .lobby-block-hint')?.textContent ?? "",
    fields: [...document.querySelectorAll('.lobby-block[data-group="region"] .lobby-row')]
      .map((row) => row.dataset.field),
  }));
  check("the new-game screen offers the rules a region plays by",
    regionRows.block && ["money", "mutualAid", "disasterAid"].every((f) => regionRows.fields.includes(f)),
    JSON.stringify(regionRows));
  check("and says when they apply", regionRows.hint.length > 10, regionRows.hint);
  await hostPage.click('.lobby-choice[data-field="money"][data-value="population"]');
  await hostPage.click('.lobby-choice[data-field="mutualAid"][data-value="false"]');
  await hostPage.click('.lobby-choice[data-field="disasterAid"][data-value="true"]');
  await hostPage.click("#host");
  const hosted = await until(hostPage, "the lobby never hosted a room", () => {
    const city = globalThis.CITY;
    if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
    return { ok: true, room: city.room, seat: city.seat, width: city.state?.width, url: globalThis.location.search };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the lobby hosts a room", hosted.ok === true && typeof hosted.room === "string",
    hosted.why ?? JSON.stringify(hosted));
  check("and it is a NEW room, not the one the server booted with", hosted.room !== code,
    `${hosted.room} vs the server's ${code}`);
  check("the host takes seat one of its own room", hosted.seat === 1, `seat ${hosted.seat}`);
  // The URL is the invitation: `?join=` is the parameter a guest arrives on, so
  // the host can copy the address bar and send it.
  check("the host's address bar carries the code", String(hosted.url).includes(`join=${hosted.room}`),
    String(hosted.url));
  check("the hosting browser reported no page or console errors", hostErrors.length === 0,
    hostErrors.slice(0, 3).join(" | "));

  // **What the ROOM is playing** (X8), read off the server rather than off the
  // page that asked for it: the options cross the wire in a `CREATE`, and a
  // screen that collected three choices and sent none would look identical
  // from the lobby's end.
  const rules = server.rooms.get(hosted.room)?.state?.options;
  check("the room plays the rules the host chose",
    rules?.splitRule === "population" && rules?.mutualAid === false && rules?.disasterAid === true,
    JSON.stringify({ treasury: rules?.treasury, splitRule: rules?.splitRule,
      mutualAid: rules?.mutualAid, disasterAid: rules?.disasterAid }));

  // And somebody joins THAT room by typing its code, which is the pair of
  // slices end to end: X2c made it, X2b gets into it.
  const guestCtx = await newContext({ viewport: { width: 1280, height: 800 } });
  const guest = await guestCtx.newPage();
  const guestErrors = [];
  guest.on("pageerror", (error) => guestErrors.push(`pageerror: ${error.message}`));
  guest.on("console", (message) => {
    if (message.type() === "error") guestErrors.push(`console: ${message.text()}`);
  });
  await guest.goto(`${origin}/?life=0`);
  await guest.waitForSelector("#joinCode", { timeout: 30_000 });
  await guest.fill("#joinCode", formatRoomCode(hosted.room).toLowerCase());
  await guest.click("#join");
  const guestJoined = await until(guest, "the guest never joined the hosted room", () => {
    const city = globalThis.CITY;
    if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
    return { ok: true, room: city.room, seat: city.seat };
  }).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  check("the guest reported no page or console errors", guestErrors.length === 0,
    guestErrors.slice(0, 3).join(" | "));
  check("a guest joins the hosted room by its code",
    guestJoined.ok === true && guestJoined.room === hosted.room,
    guestJoined.why ?? JSON.stringify(guestJoined));
  check("and is given seat two of it", guestJoined.seat === 2, `seat ${guestJoined.seat}`);

  // **The lobby waits, and the host starts it** (X2d's last rows). A hosted
  // room does not play until the host says go, which is the whole point: the
  // city would otherwise be twelve years old before the second person typed the
  // code. The guest is here, so this is the state a real lobby is in.
  {
    const before = server.rooms.get(hosted.room)?.tick() ?? -1;
    await hostPage.click("#rail-roster");
    await guest.click("#rail-roster");
    const waiting = await guest.evaluate(() => ({
      waiting: document.querySelector(".roster-waiting")?.textContent?.trim() ?? "",
      ready: document.querySelectorAll(".roster-ready").length,
      start: document.querySelectorAll(".roster-start").length,
    }));
    check("a guest is told what it is waiting for, and offered the way to be ready",
      waiting.waiting.length > 0 && waiting.ready === 1 && waiting.start === 0,
      JSON.stringify(waiting));
    const hostSees = await hostPage.evaluate(() => ({
      start: document.querySelectorAll(".roster-start").length,
      waiting: document.querySelectorAll(".roster-waiting").length,
    }));
    check("and the host is offered the start, not the waiting", hostSees.start === 1
      && hostSees.waiting === 0, JSON.stringify(hostSees));

    // **The code, and a QR of the link** (Q5 → A11). The code has only ever
    // been in the address bar; the QR is for the person standing next to the
    // host with a phone, who cannot be sent a link. Counted rather than
    // admired: a canvas with no dark modules in it is a white square, which is
    // exactly what a hand-rolled encoder fails as.
    const invite = await hostPage.evaluate(() => {
      const canvas = document.querySelector("canvas.roster-qr");
      if (!canvas) return { ok: false, why: "no QR canvas" };
      const ctx = canvas.getContext("2d");
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 128) dark += 1;
      return {
        ok: true,
        code: document.querySelector(".roster-code")?.textContent?.trim() ?? "",
        modules: Number(canvas.dataset.modules),
        label: canvas.getAttribute("aria-label") ?? "",
        width: canvas.width,
        darkShare: Math.round((dark / (canvas.width * canvas.height)) * 100),
      };
    });
    check("the lobby shows the room's code in words", invite.ok === true
      && invite.code.replace("-", "") === hosted.room, invite.why ?? JSON.stringify(invite));
    // A QR is between a third and a half dark by construction — the mask is
    // CHOSEN to keep it near half — so a blank canvas and a solid one both
    // fail here.
    check("and a QR of the join link, with modules actually drawn in it",
      invite.ok === true && invite.modules >= 21 && invite.width === (invite.modules + 8) * 4
      && invite.darkShare > 20 && invite.darkShare < 55, JSON.stringify(invite));
    check("the QR says in words what it is, for a reader that cannot see it",
      /scan|skann/i.test(invite.label ?? ""), invite.label);
    // **And a picture somebody can point a phone at.** Every check above is
    // this project checking its own arithmetic; the one thing it cannot do is
    // scan. The file is the handover — `reports/lobby-qr.png`, the real panel
    // at the size it is drawn, for V5's evening.
    await hostPage.locator(".roster-invite").screenshot({ path: "reports/lobby-qr.png" })
      .catch(() => {});
    console.log(`      wrote reports/lobby-qr.png — point a phone at it; it should open `
      + `?join=${hosted.room}`);

    // The guest says it is ready, and the HOST's roster hears it — which is
    // the half that proves this rides the frame rather than living in one page.
    await guest.click(".roster-ready");
    const heard = await until(hostPage, "the host never saw the guest get ready", () => {
      const row = [...document.querySelectorAll(".roster-row")]
        .find((r) => r.dataset.seat === "2");
      return { ok: /ready|klar/i.test(row?.textContent ?? ""), said: row?.textContent?.trim() };
    }, undefined, 15_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("a seat that says it is ready says so on every screen", heard.ok === true,
      heard.why ?? heard.said);

    check("and the room is not playing while it waits",
      (server.rooms.get(hosted.room)?.tick() ?? -1) === before,
      `${before} → ${server.rooms.get(hosted.room)?.tick()}`);

    await hostPage.click(".roster-start");
    const playing = await until(hostPage, "the room never started", () => ({
      ok: globalThis.CITY.state.tick > 0, tick: globalThis.CITY.state.tick,
    }), undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("the host's start sets the clock going", playing.ok === true,
      playing.why ?? JSON.stringify(playing));
    // And the controls are gone rather than inert, which is the rule a button
    // that cannot do anything broke in X2d's first round.
    const after = await hostPage.evaluate(() => ({
      start: document.querySelectorAll(".roster-start").length,
      ready: document.querySelectorAll(".roster-ready, .roster-notReady").length,
    }));
    check("a started room offers neither a start nor a ready",
      after.start === 0 && after.ready === 0, JSON.stringify(after));
  }

  // One city, which is the only claim that matters about a room.
  const hostedRoom = server.rooms.get(hosted.room);
  if (hostedRoom) hostedRoom.setSpeed(0);
  const pair = await Promise.all([hostPage, guest].map((page) => until(page,
    "a client never caught up to the hosted room", (want) => {
      const city = globalThis.CITY;
      return { ok: city.state.tick === want && city.pending === 0, tick: city.state.tick, want };
    }, hostedRoom?.tick() ?? -1, 15_000))).catch(() => []);
  check("the host and the guest caught up to their stopped room",
    pair.length === 2 && pair.every((p) => p.ok), JSON.stringify(pair.map((p) => p?.tick)));
  const hostedHashes = await Promise.all([hostPage, guest]
    .map((page) => page.evaluate(() => globalThis.CITY?.hash() ?? "no city").catch((e) => String(e.message ?? e))));
  check("the host, the guest and the hosted room are on one hash",
    hostedHashes[0] === hostedHashes[1] && hostedHashes[0] === hostedRoom?.hash(),
    `${hostedHashes[0]} / ${hostedHashes[1]} / ${hostedRoom?.hash()}`);
  // **And hosting a city that already exists** (X2d). `createRoom` has taken a
  // save since X1a and the door dropped the field, so the only way to host one
  // was to boot the server with it. The discriminator is the TICK: a generated
  // room starts at 0, and a hosted save starts where the city was saved.
  {
    // The tick is read in the SAME turn as the save, after the seam has
    // settled. Pausing stops the clock but not the posts already in flight, so
    // a tick read afterwards was one ahead of the one in the file — "saved at
    // 26, hosted at 25", which is a gate counting what it sent rather than
    // what arrived.
    const savedAt = await hostPage.evaluate(async () => {
      const city = globalThis.CITY;
      city.resume();
      // Somewhere to come back to, and far enough in that the tick is not zero.
      await new Promise((done) => { setTimeout(done, 2500); });
      // **Pausing a ROOM is a round trip** (X2d). `pause()` asks the room to
      // stop and the frames keep arriving until it does — `pending` counts
      // posts, not incoming frames, so a save taken on the next line was a
      // tick behind the page by the time the page was read. Wait for the
      // room's own dial to reach 0, then for the tick to stop moving: two
      // equal samples, which is the same shape `ui_smoke` waits for the
      // renderer with.
      city.pause();
      while (city.roomSpeed !== undefined && city.roomSpeed !== 0) {
        await new Promise((done) => { setTimeout(done, 20); });
      }
      let last = -1;
      while (last !== city.state.tick) {
        last = city.state.tick;
        await new Promise((done) => { setTimeout(done, 200); });
      }
      while (city.pending > 0) await new Promise((done) => { setTimeout(done, 20); });
      await city.save(1);
      return city.state.tick;
    });
    check("the host's city got somewhere to save", savedAt > 0, `tick ${savedAt}`);
    await hostPage.goto(`${origin}/?life=0`);
    await hostPage.waitForSelector("#host-save", { timeout: 30_000 });
    await hostPage.click("#host-save");
    const fromSave = await until(hostPage, "the lobby never hosted the saved city", () => {
      const city = globalThis.CITY;
      if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
      return { ok: true, room: city.room, tick: city.state?.tick };
    }, undefined, 30_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("the lobby hosts a room from a saved city", fromSave.ok === true,
      fromSave.why ?? JSON.stringify(fromSave));
    check("and it is that city, not a new one", fromSave.tick >= savedAt,
      `saved at ${savedAt}, hosted at ${fromSave.tick}`);
    check("hosting from a save reported no page or console errors", hostErrors.length === 0,
      hostErrors.slice(0, 3).join(" | "));
  }
  await leaveRoom(guest);
  await leaveRoom(hostPage);
  await guestCtx.close();
  await hostCtx.close();

  // **Hibernating to disk, and waking up** (X4f). X4d stopped an empty room's
  // clock; the reaper then dropped the room five minutes later and the city with
  // it, as far as anybody holding the code could tell — the checkpoint file stayed
  // on the disk, nothing ever opened it, and `prune` deleted it unread. Driven
  // here rather than in node because the whole point is the DOOR: a player types
  // their own code into the lobby and the room is in a file.
  {
    const ctx = await newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error.message ?? error)));
    await page.goto(`${origin}/?life=0`);
    await page.waitForSelector("#host", { timeout: 30_000 });
    await page.click("#host");
    const hosted = await until(page, "the lobby never hosted a room to hibernate", () => {
      const city = globalThis.CITY;
      if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
      return { ok: true, room: city.room, seat: city.seat };
    }, undefined, 30_000);
    const slept = hosted.room.replace("-", "");
    const road = await page.evaluate(async () => {
      const city = globalThis.CITY;
      const { width, height, tiles } = city.state;
      for (let z = 10; z < height - 6; z += 1) {
        for (let x = 4; x + 6 < width - 4; x += 1) {
          const cells = Array.from({ length: 6 }, (unused, i) => z * width + x + i);
          const clear = cells.every((i) => tiles.terrain[i] !== 3 && tiles.terrain[i] !== 4
            && tiles.road[i] === 0 && tiles.buildingId[i] === 0);
          if (!clear) continue;
          const outcome = await city.apply({ type: "placeRoad", actor: city.seat, runs: [cells[0], 6] });
          return { result: outcome.result, first: cells[0] };
        }
      }
      return { result: "no dry ground" };
    });
    check("the room to be slept has something in it worth keeping", road.result === "ok",
      String(road.result));
    while (await page.evaluate(() => globalThis.CITY.pending > 0)) {
      await new Promise((done) => { setTimeout(done, 20); });
    }

    // Everybody leaves, and the city stands still rather than being dropped —
    // that is X4d, and it is the state the reaper finds.
    await ctx.close();
    const was = { tick: server.rooms.get(slept).tick(), hash: server.rooms.get(slept).hash() };
    while (server.rooms.get(slept).seats().length > 0) {
      await new Promise((done) => { setTimeout(done, 50); });
    }
    // The reaper's own clock, moved on rather than waited out: the first sweep
    // STAMPS the room and the second takes it, and the gap between the two has
    // to be longer than the registry's grace — five minutes by default, so a
    // thousand milliseconds apart reaps nothing and says so ("reaped 0").
    const far = Date.now() + 60 * 60 * 1000;
    server.rooms.reapEmpty(far);
    const reaped = server.rooms.reapEmpty(far + 10 * 60 * 1000);
    check("a room nobody came back to is dropped from memory", reaped >= 1
      && server.rooms.get(slept) === undefined, `reaped ${reaped}`);
    // **Waited for, not stat'ed once.** `reapEmpty` STARTS the write and does
    // not await it — the store is deliberately off the pump — so a gate that
    // reads the directory in the same turn is reading before the rename. It
    // passed alone and failed inside the set, which is the shape of every
    // race: the set is just slower. (`a-gate-that-counts-what-it-sent`.)
    let onDisk = 0;
    for (let attempt = 0; attempt < 50 && onDisk === 0; attempt += 1) {
      onDisk = await stat(join(roomDir, `${slept}.json`)).then((i) => i.size).catch(() => 0);
      if (onDisk === 0) await new Promise((done) => { setTimeout(done, 100); });
    }
    check("and it is on the disk, not gone", onDisk > 0, `${onDisk} bytes`);

    // And a player types their own code into the lobby, as they would an hour
    // later. Before X4f this answered "No room with that code" with the city in
    // a file beside the answer.
    const back = await newContext({ viewport: { width: 1280, height: 800 } });
    const backPage = await back.newPage();
    const backErrors = [];
    backPage.on("pageerror", (error) => backErrors.push(String(error.message ?? error)));
    await backPage.goto(`${origin}/?join=${slept}&life=0`);
    const woke = await until(backPage, "the slept room never woke up", (first) => {
      const city = globalThis.CITY;
      if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
      return {
        ok: true, room: city.room, tick: city.state?.tick, width: city.state?.width,
        road: city.state?.tiles?.road[first] ?? 0,
      };
    }, road.first, 30_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("a code whose room is on the disk still opens it", woke.ok === true,
      woke.why ?? JSON.stringify(woke));
    check("and it is the same city, at the hour it stopped", woke.tick >= was.tick,
      `slept at ${was.tick}, woke at ${woke.tick}`);
    check("and the road the host built is still there", woke.road > 0, `road ${woke.road}`);
    const again = server.rooms.get(slept);
    check("the woken room is registered under the same code, and beating",
      again !== undefined && server.rooms.pumpFor(slept) !== undefined, String(again?.code()));
    check("waking reported no page or console errors",
      errors.length === 0 && backErrors.length === 0,
      [...errors, ...backErrors].slice(0, 3).join(" | "));
    await back.close();
  }

  // **A stale client goes and gets the new build** (X6, v1.0's V2). The door
  // has refused `BUILD_MISMATCH` since X1b and the page has said "reload the
  // page to join" ever since — and a reload of a page served by a cache-first
  // worker fetches the SAME build, so the player reloads, is refused again, and
  // the first deploy after v1.0 does that to every phone that ever opened the
  // game. `?build=` is the lever that makes this drivable at all: every gate
  // otherwise runs the same tree as the server it talks to.
  {
    const ctx = await newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error.message ?? error)));
    let navigations = 0;
    page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations += 1; });
    await page.goto(`${origin}/?join=${code}&build=a-deploy-behind&life=0`);
    const told = await until(page, "the stale client was never told anything", () => {
      const said = document.querySelector("#join-refusal, .join-refusal, [role='status']");
      const text = said?.textContent?.trim() ?? "";
      return { ok: text.length > 0, text, navigations: 0 };
    }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("a client a deploy behind is told the build is old, not that the room is missing",
      told.ok === true && /out of date|utdatert/i.test(told.text), told.why ?? JSON.stringify(told));
    // And it does not sit there: with no new worker to wait for, the page
    // reloads itself, which is the half that was missing. `?build=` is still in
    // the address bar, so it is refused again and goes round — which is why the
    // context is closed rather than waited on. A real client's reload fetches a
    // build that is no longer stale.
    await page.waitForTimeout(2500);
    check("and it goes and fetches the new build rather than waiting to be told twice",
      navigations > 1, `${navigations} navigation(s)`);
    check("the stale client reported no page errors", errors.length === 0,
      errors.slice(0, 3).join(" | "));
    await ctx.close();
  }

  // **The release gate at eight** (X7, v1.0's V4), in browsers. `room_soak
  // --eight` is the scripted half and proves the HASH; this is the half that
  // proves the PAGE, because eight real clients each run the renderer, the
  // HUD and the worker as well as the reducer.
  //
  // **And one of them is a phone.** `plan-v1.md` has named eight since August
  // and every browser in this file has been 1280×800: the join screen, the
  // roster, the inbox and the history had never been opened on a 390×844
  // screen at all, which is how the advisor card came to be swallowing the
  // press meant for the rail (X7, and `a11y_smoke`'s room row found it).
  {
    const extra = [];
    for (let n = 0; n < 6; n += 1) {
      // **Seat 0 is "any"** (X2b): by this point in the run other blocks have
      // taken and released seats, so naming numbers here would be a gate
      // asking for a chair somebody is sitting in. The door hands out the
      // lowest free one, and the check below is that they are all different.
      //
      // The last one is a phone. One rather than eight, because eight Chromium
      // contexts on one machine measure the machine — and the claim is that a
      // phone can be IN the room, not that eight phones can.
      const phone = n === 5;
      extra.push(await openClient(0, phone ? { width: 390, height: 844 } : undefined));
    }
    const everyone = [a, b, ...extra];
    check(`${everyone.length} browsers are in one room`,
      everyone.every((c) => c.joined.room === code), everyone.map((c) => c.joined.room).join(" "));
    check("and every one of them took a seat of its own",
      new Set(everyone.map((c) => c.joined.seat)).size === everyone.length,
      everyone.map((c) => c.joined.seat).join(" "));

    // Settle, then one hash. The room is the authority and eight pages have to
    // agree with it, which is the whole claim of the wave.
    const room = server.rooms.get(code) ?? server.room;
    room.setSpeed(0);
    await Promise.all(everyone.map(({ page }) => until(page, "a client never caught up", (want) => {
      const city = globalThis.CITY;
      return { ok: city.state.tick === want && city.pending === 0, tick: city.state.tick };
    }, room.tick(), 25_000).catch(() => undefined)));
    const hashes = await Promise.all(everyone.map(({ page }) =>
      page.evaluate(() => globalThis.CITY?.hash() ?? "none").catch(() => "error")));
    check("eight browsers and the room are on one hash",
      new Set([...hashes, room.hash()]).size === 1,
      hashes.map((h, i) => `${i + 1}:${String(h).slice(0, 8)}`).join(" "));
    room.setSpeed(2);

    // The phone, specifically: it is in the room and its panels open.
    const onPhone = extra.at(-1);
    const panels = await onPhone.page.evaluate(async () => {
      const out = {};
      for (const key of ["roster", "inbox", "chronicle"]) {
        document.querySelector(`#rail-${key}`)?.click();
        const rect = document.querySelector(`.hud-${key}`)?.getBoundingClientRect();
        out[key] = rect ? Math.round(rect.width) : 0;
      }
      return out;
    });
    check("and the phone can open the room's panels",
      Object.values(panels).every((w) => w > 40), JSON.stringify(panels));

    // **A room's rail is the longest one there is** (K6c): the seven a
    // singleplayer city has plus Requests and Players. It wrapped to two rows
    // at 390 px — which is where the "icons rather than words" note from the
    // first playtest on 2026-08-29 came from — and is one scrolling strip now.
    // Asked here because this is the only gate that has a phone IN a room.
    const strip = await onPhone.page.evaluate(() => {
      const rail = document.querySelector(".hud-rail");
      const buttons = [...rail.querySelectorAll(".rail-button")];
      const unreachable = [];
      for (const button of buttons) {
        button.scrollIntoView({ block: "nearest", inline: "nearest" });
        const b = button.getBoundingClientRect();
        const r = rail.getBoundingClientRect();
        if (!(b.width > 0 && b.left >= r.left - 1 && b.right <= r.right + 1
          && b.right <= window.innerWidth + 1)) unreachable.push(button.id || button.textContent);
      }
      rail.scrollLeft = 0;
      return {
        buttons: buttons.length,
        height: Math.round(rail.getBoundingClientRect().height),
        tallest: Math.round(Math.max(...buttons.map((b) => b.getBoundingClientRect().height))),
        more: rail.dataset.more ?? "none",
        unreachable,
      };
    });
    check("a room's phone rail carries every panel", strip.buttons >= 9, `${strip.buttons} buttons`);
    check("and it is one button high, with nine on it",
      strip.height <= strip.tallest + 2, `${strip.height}px of a ${strip.tallest}px button`);
    check("and says there is more to scroll to", strip.more !== "none", strip.more);
    check("and every one of them can be brought on screen",
      strip.unreachable.length === 0, strip.unreachable.join(", "));
    check("no client in the room reported a page error",
      everyone.every((c) => c.errors.length === 0),
      everyone.flatMap((c) => c.errors).slice(0, 3).join(" | "));

    for (const client of extra) await closeClient(client);
  }

  // The desync detector, which is the one thing that must read zero.
  // **Two questions, and the second one is new** (CG5, 2026-11-14): `desyncs` is
  // the seam inside each page (mirror against its own simulation, W2), and
  // `roomDesyncs` is this page against the ROOM — which is the comparison a
  // room exists for and which the page did not make until the audit asked.
  const desyncs = await Promise.all([a, b].map(({ page }) => page.evaluate(
    () => ({
      desyncs: globalThis.CITY.desyncs, checks: globalThis.CITY.desyncChecks,
      room: globalThis.CITY.roomDesyncs, skipped: globalThis.CITY.resyncsSkipped,
    }))));
  check("neither mirror disagreed with its own simulation",
    desyncs.every((d) => d.desyncs === 0), JSON.stringify(desyncs));
  check("neither client disagreed with the ROOM, and it was asked at all",
    desyncs.every((d) => d.room === 0 && d.checks > 0), JSON.stringify(desyncs));

  for (const client of [a, b]) {
    check(`seat ${client.seat} reported no page or console errors`, client.errors.length === 0,
      client.errors.slice(0, 3).join(" | "));
  }

  // --- CG25: a reload comes back to its own seat ----------------------------
  //
  // **The URL a real reload has.** `b` was opened with `&seat=2`, which is this
  // gate being explicit; the page rewrites the address bar to `?join=<code>`
  // the moment a session opens (X2c), so what a player's reload actually sends
  // is "any seat" plus the token in this tab's `sessionStorage`. That is the
  // case CG25 names, and the gate has to navigate without the seat to be
  // asking it. Done on this room, whose hold is the real two minutes.
  const reloaded = await (async () => {
    await b.page.goto(`${origin}/?join=${code}&life=0`);
    return until(b.page, "the reloaded tab never got back into the room", () => {
      const city = globalThis.CITY;
      if (!city || city.room === undefined) return { ok: false, why: city ? "no room" : "no CITY" };
      return { ok: true, seat: city.seat, room: city.room };
    }, undefined, 30_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
  })();
  check("a reloaded tab comes back to its own seat, naming none",
    reloaded.seat === 2, reloaded.why ?? `seat ${reloaded.seat} of room ${reloaded.room}`);
  check("and the reload reported no page error",
    b.errors.length === 0, b.errors.slice(0, 3).join(" | "));

  // --- CG66: a room's city is the room's ------------------------------------
  //
  // **Pressing Load in a room shut the socket.** `session.load` posted an
  // `init`, the transport read it as the next welcome's, and from that moment
  // every command, ready, start, speed, kick, chat and resync was HELD until a
  // reconnect — and the load answered then, with the room's city in it and not
  // the save's. Load and Import were offered all the same.
  //
  // Three claims, because they fail separately: the drawer locks the two
  // controls and says why, the seam refuses a load asked for behind the
  // drawer's back (`CITY.load` is reachable from a console and from three
  // gates), and **the room still takes a command afterwards**, which is the
  // symptom the item was actually about. Asked on seat one, which is the host,
  // so the saves it writes are its own context's.
  const drawer = await a.page.evaluate(() => {
    const read = (selector) => {
      const node = document.querySelector(selector);
      if (!node) return { there: false, locked: "absent", why: "" };
      return {
        there: true, disabled: node.disabled === true,
        locked: node.dataset.locked ?? "none", why: node.title ?? "",
      };
    };
    // Open if it is not already: a blind click toggles a drawer shut.
    const rail = document.querySelector("#rail-saves");
    if (rail?.getAttribute("aria-expanded") !== "true") rail?.click();
    return {
      save: read("#save-slot1"), load: read("#load-slot1"), auto: read("#load-autosave"),
      exported: read("#export"), imported: read("#import"),
    };
  });
  check("in a room the drawer still offers Save and Export",
    drawer.save.there && drawer.save.disabled === false
      && drawer.exported.there && drawer.exported.disabled === false,
    JSON.stringify({ save: drawer.save, export: drawer.exported }));
  check("and locks Load, the autosave and Import, in words",
    [drawer.load, drawer.auto, drawer.imported].every((c) => c.there && c.disabled
      && c.locked === "room" && c.why.length > 10 && /[{}]/.test(c.why) === false),
    JSON.stringify({ load: drawer.load, auto: drawer.auto, import: drawer.imported }));

  const noLoad = await a.page.evaluate(async () => {
    const city = globalThis.CITY;
    const line = () => document.querySelector(".hud-status")?.textContent ?? "";
    // **A window with no tick in it** (2026-11-23). This compared two hashes
    // across a live room's clock, which is a race: the room keeps ticking and
    // the tick counter is hashed, so a tick landing between the two reads
    // failed the row for the one reason it is not about. It went red once on a
    // loaded box and green on the next run — which is how a racy row looks
    // until somebody believes it. So the window is retried until no tick lands
    // inside it, and `ticked` says so if none ever does.
    let before;
    let after;
    let saved;
    let loaded;
    let afterSave;
    let status;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      before = { hash: await city.hash(), tick: city.state.tick };
      // Save first: a load of an empty slot never reaches the seam at all, so
      // the refusal this measures would be the empty slot's.
      saved = await city.save("slot1");
      afterSave = line();
      loaded = await city.load("slot1");
      status = line();
      after = { hash: await city.hash(), tick: city.state.tick };
      if (after.tick === before.tick) break;
    }
    return {
      saved, loaded, before, afterSave, status, hash: after.hash,
      ticked: after.tick !== before.tick,
    };
  });
  check("a save is still this page's to take in a room", noLoad.saved === true,
    `${noLoad.saved}: ${noLoad.afterSave}`);
  // **Its own sentence, not the one before it.** A status line that did not
  // change would read as "in words" to any length check, and the message a
  // refused load needs is the one thing a player gets instead of a city.
  check("and a load asked for behind the drawer's back is refused, in words",
    noLoad.loaded === false && noLoad.status.length > 10
      && noLoad.status !== noLoad.afterSave && /[{}]/.test(noLoad.status) === false,
    `${noLoad.loaded}: "${noLoad.afterSave}" → "${noLoad.status}"`);
  check("and the city the page is playing did not change",
    noLoad.ticked === false && noLoad.hash === noLoad.before.hash,
    noLoad.ticked
      ? "every window had a tick in it — the room's clock is faster than six attempts"
      : `${noLoad.before.hash} → ${noLoad.hash}`);

  // **The door.** The CG66 symptom: a command posted after the load never
  // reached the room. One road, through the seam, answered by the room.
  const afterRefusal = await a.page.evaluate(async () => {
    const city = globalThis.CITY;
    const { width, height, tiles } = city.state;
    for (let z = height - 12; z > 6; z -= 1) {
      for (let x = 4; x + 6 < width - 4; x += 1) {
        const cells = Array.from({ length: 6 }, (unused, i) => z * width + x + i);
        const clear = cells.every((i) => tiles.terrain[i] !== 3 && tiles.terrain[i] !== 4
          && tiles.road[i] === 0 && tiles.buildingId[i] === 0);
        if (!clear) continue;
        const outcome = await city.apply({ type: "placeRoad", actor: city.seat, runs: [cells[0], 6] });
        return { result: outcome.result, pending: city.pending };
      }
    }
    return { result: "no dry ground" };
  });
  check("and the room still takes a command after a refused load",
    afterRefusal.result === "ok" && afterRefusal.pending === 0, JSON.stringify(afterRefusal));

  // --- CG9: over the rate limit, every post still gets its own answer -------
  //
  // The room refuses the commands over **20 a second** as a RESULT, never a
  // disconnect — and the client used to resolve its OLDEST pending post with
  // that refusal. fastengine captured what that does on a real wire: a joiner
  // sent 27 commands in a second, 7 were refused, posts 2-8 were resolved
  // `rateLimited` for commands the room had APPLIED, and the last post was left
  // pending **for ever**. The refusal names the post now (`id`), and this is
  // the only place that can see the whole of it: a real page, the real
  // transport, a real socket and the room's own limiter. Nothing else in the
  // project drives this path at all — the unit tests run on a double and no
  // other gate sends twenty-five commands in a second.
  const burst = await a.page.evaluate(async () => {
    const city = globalThis.CITY;
    const posted = [];
    for (let i = 0; i < 25; i += 1) {
      posted.push(city.apply({ type: "setTax", actor: city.seat, rate: 6 + (i % 5) })
        .then((reply) => reply.result, (error) => `threw:${error.message}`));
    }
    // A post that never settles is the defect, so it is measured as a race
    // rather than awaited: `Promise.all` would simply hang the gate.
    const answers = await Promise.race([
      Promise.all(posted),
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 6000)),
    ]);
    return { answers, pending: city.pending };
  });
  check("every post in a burst over the limit is answered",
    burst.answers !== "timeout", `${burst.pending} post(s) never answered`);
  if (burst.answers !== "timeout") {
    const limited = burst.answers.filter((r) => r === "rateLimited").length;
    const ok = burst.answers.filter((r) => r === "ok").length;
    // The BOUND rather than a guessed number: the room cannot have applied
    // more than its own limit in that second, every post is accounted for, and
    // at least one was refused or the burst never reached the limiter. (19/6
    // here rather than 20/5, because a command this seat sent just before the
    // burst falls in the same second — which is the limiter being right.)
    check("and the ones over the limit are the ones refused",
      limited >= 1 && ok <= LIMITS.COMMANDS_PER_SECOND && ok + limited === burst.answers.length,
      `${ok} ok, ${limited} rateLimited of ${burst.answers.length}, limit ${LIMITS.COMMANDS_PER_SECOND}`);
    check("and nothing is left pending afterwards", burst.pending === 0, `${burst.pending} pending`);
  }

  // --- CG6: the host closes their tab, and the room is handed on ------------
  //
  // **A room of its own**, because the handover waits for the seat's HOLD to
  // expire and this gate's room holds a seat for two minutes — right for a
  // player whose train is in a tunnel, and not a thing a gate can wait for.
  // 1.2 seconds here, two pages, and the question is the CLIENT's half:
  // `canSetSpeed` decides whether the speed button is in the DOM at all and
  // `host` is what puts Start and the kick buttons on the roster, and both were
  // read ONCE, when the HUD was built. A guest handed the room kept a page
  // that could not start it, which is CG6 with the server's half already fixed.
  const handDir = await mkdtemp(join(tmpdir(), "citygrid-room-hand-"));
  const second = await startServer({
    port: 0,
    store: createStore({ dir: handDir }),
    fresh: true,
    tickMs: 100,
    roomId: "handover",
    options: { seed: 1003, width: SIZE, height: SIZE, seats: 4 },
    heldForMs: 1200,
    // Long enough that the deputy is not what this block is measuring.
    regencyAfterMs: 120_000,
  });
  try {
    const where = { at: `http://127.0.0.1:${second.port}`, room: second.room.code() };
    const leaving = await openClient(1, undefined, where);
    const staying = await openClient(2, undefined, where);
    const before = await staying.page.evaluate(() => ({
      isHost: globalThis.CITY.isHost === true,
      speed: document.querySelector("#speed") !== null,
    }));
    check("the room's clock is the host's, so a guest has no speed button",
      before.isHost === false && before.speed === false, JSON.stringify(before));
    check("and the server agrees about whose room it is",
      second.room.host() === 1, `host ${second.room.host()}`);
    await leaving.context.close();
    const after = await until(staying.page, "the guest was never handed the room", () => {
      const city = globalThis.CITY;
      return {
        ok: city.isHost === true && document.querySelector("#speed") !== null,
        isHost: city.isHost === true, speed: document.querySelector("#speed") !== null,
      };
    }, undefined, 20_000).catch((error) => ({ ok: false, why: String(error.message ?? error) }));
    check("a host who closes their tab hands the room on, and the page is rebuilt for it",
      after.ok === true, after.why ?? JSON.stringify(after));
    // The label, before and after, printed either way: a detail string that
    // only makes sense on a failure is a green line somebody will misread.
    const dial = await staying.page.evaluate(async () => {
      const was = document.querySelector("#speed")?.textContent;
      document.querySelector("#speed")?.click();
      await new Promise((done) => setTimeout(done, 1200));
      return { was, now: document.querySelector("#speed")?.textContent };
    });
    check("and the new host can turn the clock they were given",
      dial.now !== dial.was, `${dial.was} → ${dial.now}`);
    check("and the handover left no page error on the seat that stayed",
      staying.errors.length === 0, staying.errors.slice(0, 3).join(" | "));
    await staying.context.close();
  } finally {
    await second.close();
    await rm(handDir, { recursive: true, force: true });
  }

  await a.context.close();
  await b.context.close();
} finally {
  await browser.close();
  await server.close();
  await rm(roomDir, { recursive: true, force: true });
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log("\nroom smoke ok");
