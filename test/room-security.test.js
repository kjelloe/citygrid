// What the room refuses from a SOCKET (CG2, CG3 — fastengine's audit, 2026-11-12).
//
// The native-client port audited the server against a browser it does not use,
// and found that the room trusted five things a client says about itself. Three
// of them were reproduced against a running server before anything was written
// here (`~/GIT/fastengine/specs/handoff/citygrid-repro.mjs`): seat 2 sent
// `{type:'setTax', actor:1}` and the frame recorded it as **seat 1's**, result
// `ok`.
//
// The room is the authority, so these are the room's own guards rather than the
// door's — `submit` already says why: a check at the door is a check a later
// caller routes around. No sockets here either; `room_soak` drives the wire.

import test from "node:test";
import assert from "node:assert/strict";
import { createRoom } from "../server/room.js";
import { CMD_SET_TAX, CMD_TICK, CMD_JOIN, CMD_LEAVE, CMD_SET_STATUS, CMD_PING,
  SEAT_COMMANDS, isSeatCommand } from "../engine/commands.js";
import { C2S, PROTOCOL_VERSION } from "../shared/protocol.js";
import { PLAYER_GONE } from "../engine/constants.js";
import { buildHash } from "../shared/build-hash.js";
import { loadSystems } from "../tools/fixtures.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { repoRoot, stripButKeepInterpolations, stripCommentsAndStrings } from "./helpers/sources.js";
import * as COMMANDS from "../engine/commands.js";

await loadSystems();

const OPTIONS = { seed: 31, width: 48, height: 48, seats: 2 };

function wire(name = "client") {
  const sent = [];
  return { name, sent, send: (m) => sent.push(m), last: (t) => [...sent].reverse().find((m) => m.type === t) };
}

const hello = (over) => ({
  type: C2S.HELLO, version: PROTOCOL_VERSION, build: buildHash(), room: "ABC123", ...over,
});

/** A room with two seats taken, and the wires that took them. */
function roomWithTwo(extra = {}) {
  const room = createRoom({ options: OPTIONS, code: "ABC123", ...extra });
  const one = wire("one"); const two = wire("two");
  assert.equal(room.join(one, hello({ seat: 1 })), "");
  assert.equal(room.join(two, hello({ seat: 2 })), "");
  return { room, one, two };
}

test("a command is applied as the seat that sent it, whatever it claims", () => {
  // CG2, the half that was reproduced: `actor` came off the wire, so any seat
  // could spend another seat's treasury, resolve their requests or set their
  // tax. The rate the frame records is the one every client replays, so this
  // was not a display bug — the room really did act as seat 1.
  const { room, two } = roomWithTwo();
  assert.equal(room.submit(2, { type: CMD_SET_TAX, actor: 1, rate: 13 }), true);
  const frame = room.beat(0);
  const entry = frame.cmds.find((c) => c.command.type === CMD_SET_TAX);
  assert.ok(entry, "the tax command never reached a frame");
  assert.equal(entry.seat, 2);
  assert.equal(entry.command.actor, 2,
    "the room applied a command as the actor the client named");
  // And the honest case is unchanged: no actor named, and it is the sender's.
  assert.equal(room.submit(1, { type: CMD_SET_TAX, rate: 9 }), true);
  const second = room.beat(0).cmds.find((c) => c.command.type === CMD_SET_TAX);
  assert.equal(second.command.actor, 1);
});

test("the engine's own command types are refused from a seat", () => {
  // `tick` is the clock's and `join` is the arrival the DOOR queues: a socket
  // that could send either could advance the simulation, or seat a player who
  // is not connected.
  //
  // **`leave` and `setStatus` are not on this list**, and the audit's version
  // had them here. They are two of the game's own controls — the roster's
  // away/back button and Leave the room — and refusing them broke the away
  // button, which `room_smoke` caught and this file had not. They are safe
  // because the actor is forced to the sender (the test above), so a seat can
  // only mark itself away and only leave its own seat.
  const { room } = roomWithTwo();
  for (const type of [CMD_TICK, CMD_JOIN]) {
    assert.equal(room.submit(1, { type }), false, `${type} was accepted from a seat`);
  }
  for (const type of [CMD_LEAVE, CMD_SET_STATUS]) {
    assert.equal(room.submit(1, { type, status: 1 }), true, `${type} is a control and was refused`);
  }
  const frame = room.beat(0);
  assert.deepEqual(frame.cmds.map((c) => c.command.type).filter((t) => t === CMD_TICK), [],
    "a tick from a socket reached a frame");
  // A player command still goes through, or the allowlist is a wall.
  assert.equal(room.submit(1, { type: CMD_PING, at: 0 }), true);
  // And the list is a list, not a guess: an unknown type is refused too.
  assert.equal(room.submit(1, { type: "noSuchCommand" }), false);
  assert.equal(room.submit(1, {}), false, "a command with no type was accepted");
});

test("a seat marks ITSELF away, and cannot mark anybody else", () => {
  // The invariant the away button rests on, and the one that makes accepting
  // `setStatus` from a socket safe at all: the actor is the sender, so the only
  // status a seat can set is its own. `room_smoke` drives the button; this is
  // the same claim in a millisecond, and it is what was missing when the
  // allowlist refused the command outright.
  const { room } = roomWithTwo();
  assert.equal(room.submit(2, { type: CMD_SET_STATUS, actor: 1, status: PLAYER_GONE }), true);
  const entry = room.beat(0).cmds.find((c) => c.command.type === CMD_SET_STATUS);
  assert.equal(entry.command.actor, 2, "seat 2 set another seat's status");
  const status = (seat) => room.state.players.find((p) => p.seat === seat)?.status;
  assert.notEqual(status(1), PLAYER_GONE, "seat 1 was marked by somebody else");
  assert.equal(status(2), PLAYER_GONE, "the sender's own status did not change");
});

test("every command the engine has is either a seat's or named as the room's", () => {
  // An allowlist fails CLOSED, which is why it is one — but it only stays right
  // if a command added later cannot be left off both lists in silence. The
  // engine's own constants are the subject; `isSeatCommand` is what the room
  // asks. (`test/omissions.test.js` holds the other direction: a command with a
  // handler and no control.)
  const internal = [CMD_TICK, CMD_JOIN];
  for (const type of SEAT_COMMANDS) {
    assert.equal(internal.includes(type), false, `${type} is on both lists`);
    assert.ok(isSeatCommand(type));
  }
  for (const type of internal) assert.equal(isSeatCommand(type), false);
});

test("a hold is read on the room's clock, not on one the client sends", () => {
  // CG2's third part. `hello.at` set the clock the hold is measured against, so
  // a hello carrying a time an hour from now made every held seat look expired
  // and freed it — somebody else's seat, taken by saying what time it is.
  // Nothing ever sent it: the tests drive holds through `heldForMs`, which is
  // the room's own knob, so the field was an attack surface and nothing else.
  const { room, one } = roomWithTwo({ heldForMs: 60 * 1000 });
  const token = one.last("welcome")?.token;
  assert.ok(token, "no token to come back with");
  room.leave(1);                                       // seat 1 is now HELD (leave takes the SEAT)
  const thief = wire("thief");
  const refusal = room.join(thief, hello({ seat: 1, at: Date.now() + 3600 * 1000 }));
  assert.notEqual(refusal, "", "a future `at` took a held seat");
  // A thief with the right time and no token is refused; the owner, who has
  // the token, still comes back to their own seat. The hold is what the token
  // is FOR (X4a), so the two halves belong in one assertion pair.
  const owner = wire("owner");
  assert.equal(room.join(owner, hello({ seat: 1, token })), "",
    "the seat's own player could not come back to it");
});

test("a seat beyond the room's own cap is refused", () => {
  // `options.seats` is what the lobby offered and what the city was generated
  // for; a hello naming seat 9 in a two-seat room was admitted, and a player
  // list grew a seat the region has no sector for.
  const room = createRoom({ options: OPTIONS, code: "ABC123" });
  const far = wire("far");
  assert.notEqual(room.join(far, hello({ seat: OPTIONS.seats + 1 })), "",
    "a seat past the cap was admitted");
  assert.notEqual(room.join(far, hello({ seat: 99 })), "");
});

test("a seat token is not guessable", () => {
  // It was `seat-<counter>-<ms % 1e6>`: two numbers anybody can produce. The
  // token is what lets a dropped player back into their own seat (X4a), so a
  // guessable one is somebody else's city.
  const { one, two } = roomWithTwo();
  const a = one.last("welcome")?.token;
  const b = two.last("welcome")?.token;
  for (const token of [a, b]) {
    assert.match(token ?? "", /^[0-9a-f]{32,}$/, `a token reads '${token}'`);
  }
  assert.notEqual(a, b);
  // A fresh room must not restart a counter: two rooms' first tokens differ.
  const other = roomWithTwo();
  assert.notEqual(other.one.last("welcome")?.token, a,
    "two rooms handed out the same first token");
});

test("the door reaches `submit` and never the room's own hand", () => {
  // `submit` is the socket's door, with the player's vocabulary enforced in
  // front of it; `issue` is the room issuing a command on a seat's behalf, and
  // the fixture harness replaying a recorded history. A guard the door can
  // route around is not a guard — the same argument `submit` has carried since
  // X4e for seat 0, one layer along.
  // Every file under `server/`, not only the door: `rooms.js` holds the registry
  // and could reach a room the same way, and the reaper and the store are in
  // there too. `room.js` itself is where `issue` lives and is excluded by name.
  const offenders = [];
  let submits = 0;
  for (const name of readdirSync(join(repoRoot, "server"))) {
    if (!name.endsWith(".js") || name === "room.js") continue;
    const source = stripButKeepInterpolations(readFileSync(join(repoRoot, "server", name), "utf8"));
    if (/\.submit\(/.test(source)) submits += 1;
    if (/\.issue\(/.test(source)) offenders.push(name);
  }
  assert.ok(submits > 0, "nothing under server/ submits — this scan is wrong");
  assert.deepEqual(offenders, [],
    `${offenders.join(", ")} reaches the room's own hand, which skips the seat-command allowlist`);
});

test("every command the client issues is one a socket may send", () => {
  // **The test this round was missing**, and it is the regression from the other
  // side. The allowlist refused `setStatus` and `leave`, and both are controls:
  // the roster's away/back button and Leave the room. The partition test above
  // passed anyway — it asks that the two lists partition, not that either is
  // right — and only `room_smoke`'s eight browsers noticed.
  //
  // Derived rather than listed: the client's own source is what says which
  // commands it issues (`test/omissions.test.js` reads it the same way, for the
  // opposite question — a handler with no control). A command the page names and
  // the room refuses is a control the room cannot hear.
  const sources = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".js")) sources.push(readFileSync(path, "utf8"));
    }
  };
  walk(join(repoRoot, "client"));
  const text = stripCommentsAndStrings(sources.join("\n"));

  /** The two the client names and applies only to its OWN simulation: the clock
   * it runs in singleplayer, and the arrival — which in a ROOM the door queues,
   * because a client that applied its own `CMD_JOIN` would move a hashed field
   * nobody else moved (`client/game.js` says so where it guards on
   * `sim.room === undefined`). */
  const LOCAL_ONLY = {
    tick: "the client's own clock in singleplayer; in a room the frame carries ticks",
    join: "singleplayer only — in a room the DOOR queues it, and a client that applied its own would desync",
  };

  const unheard = [];
  for (const [constant, type] of Object.entries(COMMANDS)) {
    if (!constant.startsWith("CMD_") || typeof type !== "string") continue;
    if (!text.includes(constant)) continue;              // the page never issues it
    if (LOCAL_ONLY[type] !== undefined) {
      assert.equal(isSeatCommand(type), false,
        `${type} is local-only and on the socket's allowlist`);
      continue;
    }
    if (!isSeatCommand(type)) unheard.push(type);
  }
  assert.deepEqual(unheard, [],
    `the page issues ${unheard.join(", ")} and a socket may not send it — a control the room `
    + "cannot hear, which is how the away button broke");
  for (const [type, why] of Object.entries(LOCAL_ONLY)) {
    assert.ok(why.length > 20, `${type}'s reason is too short to be one`);
  }
});

// --- CG7's last live half: a resync is not free ------------------------------

test("a seat may be put back, but not as often as it likes", () => {
  // `resync` serialises the WHOLE city — `toSave` through a `JSON.parse(
  // JSON.stringify(...))` and a `hashState` beside it — which for a grown
  // 128x128 city is 640 KB a request, on the one thread every room in the
  // process shares. Nothing throttled it: a socket that sends
  // `C2S.RESYNC_REQUEST` in a loop is a denial of service with no attacker
  // required, which is the shape `an-error-event-with-no-listener` had.
  //
  // CG5 put a ten-second floor in the CLIENT on 2026-11-14. A hostile client
  // does not have one, so this is the half that matters, and it belongs with
  // the state it protects (ruling 048).
  let clock = 0;
  const { room, one, two } = roomWithTwo({ now: () => clock });
  const sent = (wire) => wire.sent.filter((m) => m.type === "snapshot").length;

  room.resync(one, 1);
  assert.equal(sent(one), 1, "the first ask was not answered");
  room.resync(one, 1);
  assert.equal(sent(one), 1, "a second ask inside the window sent another city");
  const refused = one.last("refused");
  assert.ok(refused, "a refused resync said nothing at all");
  assert.equal(refused.soft, true, "a throttled resync closed the socket");

  // Another seat is not held up by the first one's asking.
  room.resync(two, 2);
  assert.equal(sent(two), 1, "one seat's throttle blocked another's");

  // And past the window the same seat may ask again.
  clock += 60 * 1000;
  room.resync(one, 1);
  assert.equal(sent(one), 2, "the window never opened again");

  // The refusals are counted, because telemetry must record failure
  // (CLAUDE.md): a room that refused a hundred is a client in a loop, and a
  // sweep reading only `resyncs` would see a quiet room.
  assert.equal(room.resyncsRefused(), 1, `${room.resyncsRefused()} refusals counted`);
  assert.equal(room.resyncs(), 3, `${room.resyncs()} resyncs counted`);
});
