// The server's configuration, and the two things a shared box gets wrong (M12).
//
// `server/index.js` took a port on `argv[2]` and nothing else: no host, no data
// directory, no proxy, no origin check. A box that already serves several games
// behind one nginx and one certbot has rules — `../Fireline/
// deploy-new-sibling-game-in-box-dos-and-donts.md` is the list, paid for in
// real breakage — and three of them are decisions this module makes:
//
//   - **bind loopback**, because a `0.0.0.0` bind exposes the raw port through
//     the firewall and bypasses TLS entirely;
//   - **read the proxy's forwarded address only when there IS a proxy**, because
//     an `X-Forwarded-For` header is a string a client sends, and trusting it
//     unconditionally hands every rate limit to anybody who can type;
//   - **check the Origin of a WebSocket upgrade**, because the browser's
//     same-origin policy does not apply to `new WebSocket(...)` and a page on
//     another site can otherwise open a socket as the player.
//
// Pure, and reads an env object rather than `process.env`, so every branch is a
// test rather than a deployment.

import test from "node:test";
import assert from "node:assert/strict";
import { serverConfig, originAllowed, clientAddress } from "../server/config.js";
import { defaultOptions, SIZE_SEATS } from "../engine/options.js";
import { createRooms } from "../server/rooms.js";
import { loadSystems } from "../tools/fixtures.mjs";

test("the defaults are a development machine", () => {
  const config = serverConfig({});
  assert.equal(config.port, 8123);
  assert.equal(config.host, "0.0.0.0", "a dev server a phone on the LAN cannot reach is useless");
  assert.equal(config.roomsDir, "rooms");
  assert.equal(config.keepForDays, 30);
  assert.equal(config.trustProxy, false);
  assert.deepEqual(config.allowedOrigins, []);
});

test("a production server binds loopback, and says so by default rather than by hope", () => {
  // The rule that matters most on a shared box, and the one that cannot be left
  // to a deploy script: nginx is the only public path.
  const config = serverConfig({ NODE_ENV: "production" });
  assert.equal(config.host, "127.0.0.1");

  // An explicit HOST still wins — a single-purpose box with no nginx is a
  // legitimate thing to run, and a config that cannot be overridden gets
  // overridden in a fork instead.
  assert.equal(serverConfig({ NODE_ENV: "production", HOST: "0.0.0.0" }).host, "0.0.0.0");
  assert.equal(serverConfig({ HOST: "127.0.0.1" }).host, "127.0.0.1");
});

test("every value comes from the environment, and nonsense falls back", () => {
  const config = serverConfig({
    PORT: "9001", HOST: "10.0.0.5", ROOMS_DIR: "/srv/citygrid/rooms",
    KEEP_FOR_DAYS: "7", TRUST_PROXY: "1",
    ALLOWED_ORIGINS: "https://city.example, https://www.city.example",
  });
  assert.equal(config.port, 9001);
  assert.equal(config.host, "10.0.0.5");
  assert.equal(config.roomsDir, "/srv/citygrid/rooms");
  assert.equal(config.keepForDays, 7);
  assert.equal(config.trustProxy, true);
  assert.deepEqual(config.allowedOrigins, ["https://city.example", "https://www.city.example"]);

  // A systemd unit with a typo in it must not become a server on port NaN.
  for (const bad of ["", "eight", "0", "-1", "70000", undefined]) {
    assert.equal(serverConfig({ PORT: bad }).port, 8123, `PORT=${String(bad)} was accepted`);
  }
  for (const bad of ["", "soon", "-3", undefined]) {
    assert.equal(serverConfig({ KEEP_FOR_DAYS: bad }).keepForDays, 30);
  }
  // Only `1` and `true` turn the proxy on. "0", "false" and "no" must not.
  for (const off of ["0", "false", "no", "", undefined]) {
    assert.equal(serverConfig({ TRUST_PROXY: off }).trustProxy, false, `TRUST_PROXY=${String(off)}`);
  }
  assert.equal(serverConfig({ TRUST_PROXY: "true" }).trustProxy, true);
});

// --- the Origin check --------------------------------------------------------

test("a socket with no Origin is allowed, because a non-browser has none", () => {
  // `room_soak`, `tools/room_smoke.mjs`'s `ws` clients and any script are
  // originless. Refusing them would be refusing every gate this project has.
  const config = serverConfig({});
  assert.equal(originAllowed(undefined, config, "city.example"), true);
  assert.equal(originAllowed("", config, "city.example"), true);
});

test("a page on another site cannot open a socket as the player", () => {
  // The browser's same-origin policy does not apply to `new WebSocket(...)`:
  // without this, a page the player merely VISITS can join their room, and the
  // cookie-free design does not save them because the room needs no cookie.
  const config = serverConfig({});
  assert.equal(originAllowed("https://city.example", config, "city.example"), true);
  assert.equal(originAllowed("http://city.example:8123", config, "city.example:8123"), true);
  assert.equal(originAllowed("https://evil.example", config, "city.example"), false);
  // The classic near-miss: a prefix match would let `city.example.evil.com` in.
  assert.equal(originAllowed("https://city.example.evil.com", config, "city.example"), false);
});

test("ALLOWED_ORIGINS is the list a proxy needs, and it is exact", () => {
  // Behind nginx the Host the server sees may be `127.0.0.1:8123` while the
  // browser's Origin is the public name, so same-host cannot be the only rule.
  const config = serverConfig({ ALLOWED_ORIGINS: "https://city.example" });
  assert.equal(originAllowed("https://city.example", config, "127.0.0.1:8123"), true);
  assert.equal(originAllowed("http://city.example", config, "127.0.0.1:8123"), false,
    "the scheme is part of an origin");
  assert.equal(originAllowed("https://other.example", config, "127.0.0.1:8123"), false);
  // And the same-host rule still applies, so a direct hit keeps working.
  assert.equal(originAllowed("http://127.0.0.1:8123", config, "127.0.0.1:8123"), true);

  // **The case the box actually produces** (M12b's sweep, 2026-10-15). Our
  // vhost sends `Host $host`, so behind nginx the Host IS the public name — and
  // then the same-host rule admits the origin whatever its scheme, because it
  // compares hosts. Between first-time steps 5 and 6 the site is HTTP-only, and
  // this is why a room still works there: the M12b item assumed an https-only
  // allowlist would "refuse every socket", and it does not. Pinned because the
  // next person to narrow this rule would be changing that answer.
  assert.equal(originAllowed("http://city.example", config, "city.example"), true,
    "behind a proxy that forwards Host, an http page on our own name is same-host");
  assert.equal(originAllowed("https://city.example", config, "city.example"), true);
  assert.equal(originAllowed("http://evil.example", config, "city.example"), false,
    "and nothing else gets in by dropping the scheme");
});

// --- the client's address ----------------------------------------------------

test("the forwarded address is read only when a proxy is trusted", () => {
  const direct = { socket: { remoteAddress: "203.0.113.7" }, headers: { "x-forwarded-for": "1.2.3.4" } };
  assert.equal(clientAddress(direct, serverConfig({})), "203.0.113.7",
    "an untrusted X-Forwarded-For was believed, so every rate limit is a text field");
  assert.equal(clientAddress(direct, serverConfig({ TRUST_PROXY: "1" })), "1.2.3.4");
});

test("a forwarded chain gives the entry the proxy appended, and nonsense falls back", () => {
  // **This test asserted the first entry until 2026-11-12**, and said why in its
  // own name: the chain's first entry is the CLIENT, and a per-client cap wants
  // the client. The intent was right and the trust was wrong — the client is
  // also who writes that entry, so the cap could be fed a new address per
  // request (CG7). The last entry is the one nginx appended. Kept as one test
  // with its old cases, because the fallbacks it pinned are unchanged and the
  // reversal is the point.
  const trusted = serverConfig({ TRUST_PROXY: "1" });
  const chain = (value) => clientAddress(
    { socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": value } }, trusted);
  assert.equal(chain("1.2.3.4, 10.0.0.1, 10.0.0.2"), "10.0.0.2");
  assert.equal(chain("  1.2.3.4  "), "1.2.3.4");
  // An empty or absurd header is not an address, and the socket still knows one.
  assert.equal(chain(""), "127.0.0.1");
  assert.equal(chain(", , "), "127.0.0.1");
  assert.equal(chain("x".repeat(200)), "127.0.0.1", "an unbounded header became a Map key");
  assert.equal(clientAddress({ socket: {}, headers: {} }, trusted), "?",
    "a socket with no address must still give a usable key");
});

// --- CG7: what a header may decide, and how big a room may be ---------------

test("the forwarded address is the one the proxy appended, not the one the client sent", () => {
  // CG7 (fastengine, 2026-11-12). `X-Forwarded-For` is a chain, and the FIRST
  // entry is whatever the client typed: nginx APPENDS, so the last entry is the
  // only one on it this box put there. Reading the first handed the per-address
  // socket cap to anybody who can set a header — one line of curl and the cap
  // counts you as a new client every time.
  //
  // The cost of the last entry is real and smaller: behind a chain of two
  // proxies it is the inner proxy's address, so everybody behind it shares a
  // cap. This box has exactly one (nginx), which `TRUST_PROXY=1` is the
  // statement of, and the cap is per-address rather than per-identity anyway.
  const config = serverConfig({ TRUST_PROXY: "1" });
  const forged = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.7" },
  };
  assert.equal(clientAddress(forged, config), "203.0.113.7",
    "the cap read the entry the client chose");
  // One proxy, one entry: the ordinary case is unchanged.
  assert.equal(clientAddress({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": "203.0.113.7" },
  }, config), "203.0.113.7");
  // A client that sends nonsense gets the socket's own address, as before.
  assert.equal(clientAddress({
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": `${"x".repeat(200)}, ${"y".repeat(200)}` },
  }, config), "127.0.0.1");
  assert.equal(clientAddress({ socket: { remoteAddress: "127.0.0.1" }, headers: { "x-forwarded-for": " , " } },
    config), "127.0.0.1", "a chain of empties is not an address");
});

test("a room is no bigger than the largest size the lobby offers", async () => {
  // CG7's second half, and the cap is at the DOOR (`server/rooms.js`) rather
  // than in `defaultOptions`: a 10x10 world is legitimate in a test or a probe
  // — `test/lanes.test.js` builds one, and capping the engine's constructor
  // broke two of its assertions — while a 1024 room over a wire is not.
  //
  // Measured rather than quoted: **1024x1024 takes 777 ms to generate and
  // 4096x4096 takes 13.9 seconds**, on the one thread every room in the process
  // shares, and 4096's memory is thousands of megabytes against a unit capped at
  // 512 MB. The item said 464 ms; the shape is the same and worse.
  await loadSystems();
  const rooms = createRooms({ tickMs: 100 });
  const largest = SIZE_SEATS[SIZE_SEATS.length - 1].size;
  const huge = rooms.add({ options: { seed: 1, width: 1024, height: 1024, seats: 2 } });
  assert.equal(huge.ok, true, `a big room was refused: ${huge.reason}`);
  assert.equal(huge.room.state.width, largest, "a 1024 region reached the generator");
  assert.equal(huge.room.state.height, largest);

  // Every size the lobby offers is untouched, and so is the default.
  for (const { size } of SIZE_SEATS) {
    const made = rooms.add({ options: { seed: 2, width: size, height: size, seats: 2 } });
    assert.equal(made.ok, true, `${size} was refused: ${made.reason}`);
    assert.equal(made.room.state.width, size);
  }
  // And the engine's own constructor still makes what a probe asks for.
  assert.equal(defaultOptions({ width: 10, height: 10 }).width, 10,
    "the cap leaked into the engine, where a 10x10 world is legitimate");
});
