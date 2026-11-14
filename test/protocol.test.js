// The wire contract, and the handshake that refuses a stale client (X0).
//
// A PWA caches its own client, so a client one deploy behind meeting an updated
// server is the DEFAULT case, not an edge case — and a mismatched reducer
// desyncs silently, which is the worst way to find out (plan.md §3.9).
// `compatible()` has been written since Wave 0 and had no caller and no test;
// X0 gave it a real build hash to compare, so this is the first time it has been
// asked whether it does what the plan says.

import test from "node:test";
import assert from "node:assert/strict";
import * as COMMANDS from "../engine/commands.js";
import { compatible, PROTOCOL_VERSION, REFUSAL, C2S, S2C, LIMITS, messageCap } from "../shared/protocol.js";
import { encodeRuns } from "../shared/grid.js";
import { CMD_PLACE_ROAD, CMD_REQUEST_DEMOLITION } from "../engine/commands.js";
import { saturatedCity } from "../tools/lib/saturated.mjs";
import { toSave } from "../engine/save.js";
import { TICKS_PER_YEAR } from "../engine/constants.js";
import { buildHash, setBuildHash } from "../shared/build-hash.js";

test("a client and server on the same version and build are compatible", () => {
  assert.equal(compatible(PROTOCOL_VERSION, "abc123abc123", "abc123abc123"), "");
});

test("a different protocol version is refused, whatever the build", () => {
  assert.equal(compatible(PROTOCOL_VERSION + 1, "abc123abc123", "abc123abc123"),
    REFUSAL.VERSION_MISMATCH);
  // The version is checked FIRST: a client two protocols old would otherwise be
  // told its rules are stale, which is true and is not the reason.
  assert.equal(compatible(PROTOCOL_VERSION + 1, "aaa", "bbb"), REFUSAL.VERSION_MISMATCH);
});

test("different rules are refused — that is the whole point of the hash", () => {
  // `engine/`, `shared/` and `data/`: a changed balance file is a different
  // game. The client is told to reload rather than allowed to join and diverge.
  assert.equal(compatible(PROTOCOL_VERSION, "aaaaaaaaaaaa", "bbbbbbbbbbbb"),
    REFUSAL.BUILD_MISMATCH);
});

test("a dev build talks to anything, on either side", () => {
  // A developer's client and server are rebuilt at different moments and
  // blocking that would be theatre — which is also why `buildHash()` defaults
  // to "dev" when nothing has handed one in.
  assert.equal(compatible(PROTOCOL_VERSION, "dev", "bbbbbbbbbbbb"), "");
  assert.equal(compatible(PROTOCOL_VERSION, "aaaaaaaaaaaa", "dev"), "");
  assert.equal(compatible(PROTOCOL_VERSION, "dev", "dev"), "");
});

test("the build hash is a value with a setter, and falls back to dev", () => {
  // `shared/` may not do I/O, so the hash is handed in by whoever read
  // `client/precache.json` — the page at boot, the server at startup. The same
  // shape `engine/rules.js` has, and for the same reason.
  const was = buildHash();
  try {
    assert.equal(setBuildHash("0123456789ab"), "0123456789ab");
    assert.equal(buildHash(), "0123456789ab");
    // Anything that is not a hash leaves it a dev build rather than an empty
    // string that would compare equal to another empty string.
    assert.equal(setBuildHash(""), "dev");
    assert.equal(setBuildHash(undefined), "dev");
    assert.equal(setBuildHash(42), "dev");
    assert.equal(buildHash(), "dev");
  } finally {
    setBuildHash(was);
  }
});

test("every message name is distinct WITHIN its direction", () => {
  // Within, not across. `chat` is deliberately the same name both ways — a
  // player says something and the room repeats it, which is one idea travelling
  // in two directions — while `ping` and `pong` are a pair because the reply
  // carries different fields. Two names for one idea inside one direction is a
  // protocol bug that only shows on a wire that does not exist yet.
  for (const [label, table] of [["C2S", C2S], ["S2C", S2C]]) {
    const names = Object.values(table);
    assert.equal(new Set(names).size, names.length, `duplicate ${label} names: ${names.join(", ")}`);
    for (const name of names) assert.equal(typeof name, "string");
    assert.ok(Object.isFrozen(table), `${label} is not frozen`);
  }
  assert.equal(C2S.CHAT, S2C.CHAT, "chat is one idea in two directions");
});

test("every refusal has a code of its own", () => {
  // The words for these are X1's client half (ruling 027: a refusal needs words
  // and a warning). What this asserts is that the codes exist and are distinct,
  // so that the words can be hung on them.
  const codes = Object.values(REFUSAL);
  assert.ok(codes.length >= 5, `only ${codes.length} refusals`);
  assert.equal(new Set(codes).size, codes.length);
});

test("no message type is also a command type (X3a)", () => {
  // `C2S.PING` was `"ping"` and the engine's camera gesture is `CMD_PING`,
  // which is also `"ping"`: one name on one wire for a latency probe and for a
  // command that rides the ordered stream. Nothing broke — a command travels
  // nested inside `{type: "cmd", command: {...}}` — but a reader cannot tell
  // them apart, and the first person to send the command type at the top level
  // would have had it answered with a `pong`. The probe is `"latency"` now.
  const messages = new Set([...Object.values(C2S), ...Object.values(S2C)]);
  const commands = Object.entries(COMMANDS)
    .filter(([name]) => name.startsWith("CMD_"))
    .map(([, value]) => value);
  const collisions = commands.filter((type) => messages.has(type));
  assert.deepEqual(collisions, [],
    `command types that are also message types: ${collisions.join(", ")}`);
});

// --- CG4: two caps, because a command and a city are not one question --------

test("a message's cap depends on whether the socket has a seat", () => {
  // The one message that carries a city is the `CREATE` a hosting client sends
  // first, before it has a seat; everything a seated socket sends is a command,
  // a chat line or a resync request. One cap for both was 4 MB of `JSON.parse`
  // twenty times a second per socket, or a save that could not get through.
  assert.ok(LIMITS.MESSAGE_BYTES < LIMITS.SAVE_BYTES, "the two caps are one number");
  assert.equal(messageCap(true), LIMITS.MESSAGE_BYTES);
  assert.equal(messageCap(false), LIMITS.SAVE_BYTES);
});

test("the biggest command a client can send fits in a message, with room", () => {
  // Which is where `MESSAGE_BYTES` comes from — derived here rather than
  // asserted as a number, so a bigger `CELLS_PER_COMMAND` or a longer title
  // fails this test instead of silently eating the headroom.
  //
  // The worst case is a drag-paint of `CELLS_PER_COMMAND` tiles that run-length
  // encodes to NOTHING: every other tile, so each cell is its own run of one,
  // and every index is six digits on a 128x128 map.
  const alternating = [];
  for (let n = 0; n < LIMITS.CELLS_PER_COMMAND; n += 1) alternating.push(100000 + n * 2);
  const worst = {
    type: C2S.COMMAND,
    command: {
      type: CMD_PLACE_ROAD, actor: 16, runs: encodeRuns(alternating),
      // A request carries the two longest strings a player can author.
      kind: CMD_REQUEST_DEMOLITION,
      title: "t".repeat(LIMITS.TITLE_BYTES),
      reason: "r".repeat(LIMITS.REASON_BYTES),
    },
  };
  const bytes = Buffer.byteLength(JSON.stringify(worst));
  assert.ok(bytes < LIMITS.MESSAGE_BYTES,
    `the biggest command is ${bytes} bytes and the cap is ${LIMITS.MESSAGE_BYTES}`);
  // Headroom, not a fit: the cap is a ceiling nothing legitimate approaches.
  assert.ok(bytes * 2 < LIMITS.MESSAGE_BYTES,
    `only ${(LIMITS.MESSAGE_BYTES / bytes).toFixed(1)}x headroom over the biggest command`);
});

test("a grown city's save needs the other cap, and fits inside it", () => {
  // **A real city, which costs a second**, because this is the measurement the
  // caps exist for and the era this project pays for is the one where the
  // numbers were taken on cities nobody had played: 14 KB on a 48 and 89 KB on
  // a 128, written in 2026-10 and quoted in `LIMITS` until CG4. A 96 at twenty
  // years is the fixture four gates measure on, and the 128s are in the
  // `SAVE_BYTES` ladder.
  const { state } = saturatedCity({ size: 96, ticks: 20 * TICKS_PER_YEAR });
  const bytes = Buffer.byteLength(JSON.stringify(toSave(state)));
  assert.ok(bytes > LIMITS.MESSAGE_BYTES,
    `a grown 96 save is ${(bytes / 1024).toFixed(0)} KB, which a message's cap would carry`);
  assert.ok(bytes * 2 < LIMITS.SAVE_BYTES,
    `a grown 96 save is ${(bytes / 1024).toFixed(0)} KB against a ${(LIMITS.SAVE_BYTES / 1024).toFixed(0)} KB cap`);
});
