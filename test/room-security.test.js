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
import { buildHash } from "../shared/build-hash.js";
import { loadSystems } from "../tools/fixtures.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot, stripButKeepInterpolations } from "./helpers/sources.js";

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
  // `tick` is the clock's, and `join`, `leave` and `setStatus` are the ROOM's
  // way of telling the city who is here — issued beside a socket's traffic, in
  // the room's own order. A socket that could send them could advance the
  // simulation, seat a player who is not connected, or mark a neighbour gone.
  const { room } = roomWithTwo();
  for (const type of [CMD_TICK, CMD_JOIN, CMD_LEAVE, CMD_SET_STATUS]) {
    assert.equal(room.submit(1, { type }), false, `${type} was accepted from a seat`);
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

test("every command the engine has is either a seat's or named as the room's", () => {
  // An allowlist fails CLOSED, which is why it is one — but it only stays right
  // if a command added later cannot be left off both lists in silence. The
  // engine's own constants are the subject; `isSeatCommand` is what the room
  // asks. (`test/omissions.test.js` holds the other direction: a command with a
  // handler and no control.)
  const internal = [CMD_TICK, CMD_JOIN, CMD_LEAVE, CMD_SET_STATUS];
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
  const source = stripButKeepInterpolations(readFileSync(join(repoRoot, "server/index.js"), "utf8"));
  assert.match(source, /\.submit\(/, "the door submits nothing — this scan is wrong");
  assert.equal(/\.issue\(/.test(source), false,
    "server/index.js reaches the room's own hand, which skips the seat-command allowlist");
});
