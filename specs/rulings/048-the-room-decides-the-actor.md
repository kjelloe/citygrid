# Ruling 048 — The room decides the actor, and a socket's vocabulary is an allowlist

- **Date:** 2026-11-12
- **Source:** fastengine's CG2 (`~/GIT/fastengine/specs/handoff/citygrid.md`), reproduced against a
  running server before anything was written: seat 2 sent `{type:'setTax', actor:1, rate:13}` and the
  frame recorded it as **seat 1's**, result `ok`. Built as `da22e0b`, corrected the same day by
  `421fa30` when the first allowlist refused two of the game's own controls.
- **Status:** ruled

*Specified by `specs/plan.md` §3.2b; the vocabulary is `SEAT_COMMANDS` in `engine/commands.js` and
the guards are `server/room.js`'s `submit` and `join`.*

## Question

A command relay (§3.2) takes commands from sockets and applies them through the same reducer every
client runs. **How much of what a client says about itself may the room believe?**

Four answers were wrong at once, and three of them had been since X1: the actor came off the wire
(`actor: command.actor ?? seat`), any command type the reducer answered could be sent (including
`tick`, which advances the simulation), the clock a seat-hold was measured against came from
`hello.at`, and a seat token was `seat-<counter>-<ms % 1e6>`.

## Ruling

**A client is believed about one thing: which command it wants. Everything else is the room's.**

1. **The actor is the seat the socket is on.** The room is the only thing that knows which socket a
   command arrived on, so the room decides. A client may still send `actor` and it is ignored,
   which is why this is not a wire change and needs no `PROTOCOL_VERSION` bump.
2. **The type must be on an allowlist** — `SEAT_COMMANDS`, the player's own vocabulary, beside the
   vocabulary itself rather than in the server. An allowlist because an exclude list fails open.
   `tick` is the clock's and `join` is the arrival the door queues; everything else a player can
   reach is a seat's.
3. **The allowlist's lower bound is derived, not listed.** Every command the client issues must be
   on it, and `test/room-security.test.js` reads `client/` to say so. The first version of this
   ruling listed four internal types from the audit's item and refused two controls — the roster's
   away/back button and Leave the room — which `room_smoke`'s eight browsers caught and `wire` did
   not. **A command a player has a control for is a player's command.**
4. **Every clock in the room is the room's**, injected as `createRoom({ now })` so a test can drive
   a two-minute hold in a millisecond. A seam a test needs is never the client's to provide.
5. **A token is unguessable or it is not a token:** sixteen bytes from `randomBytes`.
6. **A seat past `options.seats` is refused** (`ROOM_FULL`): the cap is what the lobby offered and
   what the region has sectors for.

**And the guard lives with the state it protects.** `server/index.js` reaches `submit`, never the
room's own `issue` — a guard the door can route around is not a guard, which is ruling 006's
argument (permission checks live in the reducer) one layer out.

## Why

Because the alternative is what was there: a relay that believes a client about who it is. The
damage is not a display bug — the frame is the record every client replays, so a forged `actor`
makes the whole room agree that seat 1 raised its own tax. And the four parts failed together for
one reason: **each was a convenience that happened to be reachable from outside.** `actor ?? seat`
was a default for the local path; the open vocabulary was the reducer's own list reused; `hello.at`
was a test's seam; the token was a debugging string. None of them was a decision about trust,
because nobody had written the trust down.

A second implementation is what found it (`a-second-client-is-an-instrument`): 2,156 tests, sixteen
gate sets and a 200-game sweep had nothing to say about any of the four, because every one of them
asks whether the game does what this project meant rather than what the server promises a stranger.

## Enforced by

- `test/room-security.test.js` — the forged actor is applied as the sender's; `tick` and `join` are
  refused; a future `hello.at` frees nothing; a seat past the cap is refused; tokens are hex and
  differ between rooms; **every command the client issues is one a socket may send**, derived from
  `client/`; and `server/index.js` reaches `submit`, never `issue`.
- `tools/room_smoke.mjs` — eight browsers in one room, which is what caught the controls the first
  allowlist refused.
- `~/GIT/fastengine/specs/handoff/citygrid-repro.mjs` — the audit's own repro, which prints
  `applied as actor 2` and `400 ; server exited: null` against a fixed server.

## Consequences

- `leave` and `setStatus` are accepted from a socket **because** (1) holds: a seat can mark only
  itself away and leave only its own seat. Without the forced actor they would have to be refused,
  and two controls would have to move to messages of their own.
- The fixture harness replays a recorded history — `join` included — through `issue`, not `submit`.
  A recorded history is not a socket.
- A command declared ahead of its mechanics stays **on** the allowlist: the reducer answers
  `invalid` today, and the day it is built the room must not be the thing that silently refuses it.
