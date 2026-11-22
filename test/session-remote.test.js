// The seam against a transport that is not a worker (W4).
//
// Ruling 003 put the session seam in from day one so that "no UI module ever
// learns whether a socket exists". That was a claim, not a fact, for the life
// of the project: every `apply()` ran on the render thread until W1, and W2's
// mirror could only be built over a `Worker`, which node cannot construct.
//
// Since W4 the transport is an argument. `client/transport/echo.js` runs the
// simulation where it stands and answers with a sequence number — what a room's
// frame carries — so this file drives the real mirror session, in node, in
// milliseconds, and checks the three things the drop-in claim rests on: the
// same hashes, a refusal that changes nothing, and one API across all three
// sessions.

import test from "node:test";
import assert from "node:assert/strict";
import { openMirrorSession } from "../client/session.js";
import { openLocalSession } from "../client/session-local.js";
import { createEchoTransport } from "../client/transport/echo.js";
import { hashState } from "../engine/state.js";
import { toSave } from "../engine/save.js";
import { CMD_JOIN, CMD_PLACE_ROAD, CMD_UNDO, CMD_SET_TAX } from "../engine/commands.js";
import { encodeRuns } from "../shared/grid.js";
import { RESULT } from "../shared/protocol.js";
import { TICKS_PER_MONTH } from "../engine/constants.js";
import { loadSystems, readFixture, fixtureNames } from "../tools/fixtures.mjs";

await loadSystems();

const OPTIONS = { seed: 11, width: 48, height: 48, seats: 1 };
const road = (actor, x, z, length, width = 48) => ({
  type: CMD_PLACE_ROAD, actor,
  runs: encodeRuns(Array.from({ length }, (unused, i) => z * width + x + i)),
});

test("the echo transport and the local seam play the same city, hash for hash", async () => {
  const remote = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  const local = await openLocalSession({ options: OPTIONS });
  const script = [
    { type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" },
    road(1, 8, 8, 10),
    { type: CMD_SET_TAX, actor: 1, rate: 8 },
  ];
  for (const command of script) {
    const a = await remote.apply({ ...command });
    const b = await local.apply({ ...command });
    assert.equal(a.result, b.result, command.type);
    assert.equal(await remote.hash(), await local.hash(), `${command.type}: the hash moved`);
  }
  await remote.tick(60);
  await local.tick(60);
  assert.equal(await remote.hash(), await local.hash(), "sixty ticks apart");
  assert.equal(hashState(remote.state), await local.hash(), "the mirror is not the city");
  remote.dispose();
  local.dispose();
});

test("a batch of ticks is ONE change on both seams, with every tick's events (CG64)", async () => {
  // fastengine's CG64: `tick(12)` was twelve notifications in the page and one
  // on the worker's mirror — which is the seam the browser actually plays on,
  // and the one the native client follows. The two are meant to be member for
  // member the same, and a listener cannot be written against both if a batch
  // means different things to each: `game.js` advances the trend arrow's
  // baseline and pushes alerts on every change it is handed (CG28, CG29), so a
  // 400-tick catch-up did that work four hundred times on one side and once on
  // the other.
  const remote = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  const local = await openLocalSession({ options: OPTIONS });
  const seen = { remote: [], local: [] };
  remote.onChange((change) => seen.remote.push(change));
  local.onChange((change) => seen.local.push(change));

  const a = await remote.tick(12);
  const b = await local.tick(12);
  assert.equal(seen.remote.length, 1, `${seen.remote.length} announcements on the mirror`);
  assert.equal(seen.local.length, 1, `${seen.local.length} announcements in the page`);

  // And the same change, member for member — which is the claim, not just the
  // count.
  assert.equal(seen.local[0].command.type, seen.remote[0].command.type, "a different command");
  assert.equal(seen.local[0].result, seen.remote[0].result, "a different result");
  assert.equal(seen.local[0].tick, seen.remote[0].tick, "a different tick");
  assert.equal(seen.local[0].events.length, seen.remote[0].events.length,
    `${seen.local[0].events.length} events in the page against ${seen.remote[0].events.length}`);
  assert.deepEqual(seen.local[0].events, seen.remote[0].events, "different events");
  // The returned outcome carries every tick's events too, which is what the
  // batch is for: the gates read it.
  assert.equal(a.events.length, b.events.length, "the returned events differ");
  assert.equal(await remote.hash(), await local.hash(), "twelve ticks apart");

  remote.dispose();
  local.dispose();
});

test("a rejected command is a toast, not a rollback: nothing changes", async () => {
  const transport = createEchoTransport();
  const remote = await openMirrorSession({ options: OPTIONS }, transport);
  await remote.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  const before = await remote.hash();
  const heard = [];
  remote.onChange((change) => heard.push(change));

  // A seat that does not exist, which is the shape every illegal command has on
  // the wire: refused identically by client and server (plan.md §3.2).
  const refused = await remote.apply(road(99, 2, 2, 3));
  assert.notEqual(refused.result, RESULT.OK);
  assert.equal(await remote.hash(), before, "a refusal changed the city");
  assert.deepEqual(heard, [], "a refusal was announced as a change");
  remote.dispose();
});

test("every accepted command comes back with a sequence number", async () => {
  // Not a server — but the shape of one. `(tick, seq)` is what every client
  // applies in, and a transport that could not carry a seq would not be a
  // stand-in for the thing Wave 5 replaces it with.
  const transport = createEchoTransport();
  const remote = await openMirrorSession({ options: OPTIONS }, transport);
  await remote.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  await remote.apply(road(1, 6, 6, 4));
  const seqs = transport.frames.map((f) => f.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b), "the frames are out of order");
  assert.equal(new Set(seqs).size, seqs.length, "a sequence number was reused");
  remote.dispose();
});

test("undo crosses the transport, because it is a command now (Q147)", async () => {
  const remote = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  await remote.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  const before = await remote.hash();
  const built = await remote.apply(road(1, 8, 8, 5));
  assert.equal(built.result, RESULT.OK, "the road was refused; this test proves nothing");
  assert.notEqual(await remote.hash(), before);
  assert.equal(await remote.undo(1), RESULT.OK);
  assert.equal(await remote.hash(), before, "undo did not reach the simulation");
  // And it is a command on the wire, not a member of its own.
  assert.ok(await remote.apply({ type: CMD_UNDO, actor: 1 }));
  remote.dispose();
});

test("all three sessions are the same session (the drop-in claim)", async () => {
  const local = await openLocalSession({ options: OPTIONS });
  const remote = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  // A member list is the API. Two sessions that differ by one member are two
  // APIs, and the difference will be found by a UI module rather than by a test.
  const members = (session) => Object.keys(session).sort();
  assert.deepEqual(members(local), members(remote),
    "the local seam and the mirror disagree about what a session is");
  for (const name of ["state", "apply", "undo", "tick", "setSpeed", "load", "onChange", "hash",
    "dispose", "pending", "local", "desyncs", "desyncChecks"]) {
    assert.ok(members(local).includes(name), `the local session has no ${name}`);
  }
  local.dispose();
  remote.dispose();
});

test("the session owns the clock, and stops owning it when it is disposed", async () => {
  // `game.js` owned a `setInterval` until W4. A remote session cannot: the
  // server owns the clock and the frame carries the tick count, so a client
  // running its own interval would run the world twice (plan.md §3.4).
  for (const open of [
    () => openLocalSession({ options: OPTIONS }),
    () => openMirrorSession({ options: OPTIONS }, createEchoTransport()),
  ]) {
    const session = await open();
    assert.equal(session.state.tick, 0);
    session.setSpeed(5);
    await new Promise((resolve) => setTimeout(resolve, 60));
    const ticked = session.state.tick;
    assert.ok(ticked > 0, "a speed was set and nothing ticked");
    session.setSpeed(0);
    const stopped = session.state.tick;
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(session.state.tick, stopped, "speed 0 kept ticking");
    session.setSpeed(5);
    session.dispose();
    const disposed = session.state.tick;
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(session.state.tick, disposed, "a disposed session is still playing the city");
  }
});

// --- the fixtures, through a transport ---------------------------------------

const names = await fixtureNames();

for (const name of names) {
  test(`fixture ${name} replays through the transport with every pinned hash`, async (t) => {
    const fixture = await readFixture(name);
    if (fixture.generate === false) return t.skip("not a generated world");
    const remote = await openMirrorSession({ options: fixture.options }, createEchoTransport());
    const problems = [];
    for (let i = 0; i < fixture.steps.length; i += 1) {
      const step = fixture.steps[i];
      let outcome;
      for (let n = 0; n < (step.repeat ?? 1); n += 1) outcome = await remote.apply({ ...step.command });
      const hash = await remote.hash();
      const at = `${name} step ${i} (${step.command.type})`;
      if (step.result !== undefined && step.result !== outcome.result) {
        problems.push(`${at}: result ${outcome.result}, pinned ${step.result}`);
      }
      if (step.hash !== undefined && step.hash !== hash) {
        problems.push(`${at}: hash ${hash}, pinned ${step.hash}`);
        break;
      }
    }
    remote.dispose();
    assert.deepEqual(problems, [], `\n  ${problems.join("\n  ")}`);
  });
}

// --- the pushed half (X1c) ---------------------------------------------------

/** A transport that pushes, which is the half `createEchoTransport` cannot be:
 * a room broadcasts a frame carrying another seat's command, and nothing above
 * the seam has a promise waiting for it (the X1 review, item 1). */
function pushingTransport() {
  const echo = createEchoTransport();
  let listener;
  return {
    ...echo,
    get pending() { return echo.pending; },
    post: (message, transfer) => echo.post(message, transfer),
    onMessage(handler) { listener = handler; },
    /** A reply nobody asked for, exactly as given — for driving the detector,
     * which needs a hash that is wrong rather than a city that is different. */
    pushRaw(reply) { listener?.(reply); },
    /** The room speaking: whatever the simulation did, as a reply nobody asked
     * for. Built by posting through the echo and relabelling the answer, so the
     * patch is a real one. */
    async push(command) {
      const reply = await echo.post({ type: "apply", command });
      listener?.({ ...reply, pushed: true });
      return reply;
    },
    roomClock: true,
    /** **And the city is the room's** (CG66). Beside `roomClock`, and read by
     * the session for the same reason: a page in a room owns neither the clock
     * nor the city, so it offers no load. */
    roomCity: true,
  };
}

test("a pushed frame patches the mirror and is announced (X1c)", async () => {
  const transport = pushingTransport();
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  // A seat first: every other test in this file joins before it builds, because
  // a command from a player the city does not have is `invalid` and an
  // assertion about whether the mirror moved would then pass either way.
  await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  const changes = [];
  session.onChange((change) => changes.push(change));
  const before = hashState(session.state);
  const result = await transport.push(road(1, 4, 4, 6));
  assert.equal(result.result, RESULT.OK, "the pushed command was refused; the test proves nothing");

  // The mirror moved, and the UI was told. A pushed frame that patched nothing
  // is another seat's city nobody can see; one that patched silently is a
  // minimap and an advisor that never notice (ruling 028's shape).
  assert.notEqual(hashState(session.state), before, "another seat's command never reached the mirror");
  assert.equal(changes.length, 1, `${changes.length} announcements for one pushed frame`);
  assert.equal(changes[0].pushed, true, "a pushed change is indistinguishable from this seat's own");
  session.dispose();
});

test("in a room the session keeps no clock of its own (X1c)", async () => {
  // **The server owns the clock** (plan.md §3.6, CLAUDE.md). The tick count
  // rides the frame, so a session that also kept an interval would tick a city
  // the room never ticked — and because the socket transport answers a `tick`
  // post with a no-op, the defect would be invisible: the right number of
  // announcements, none of them a tick.
  const transport = pushingTransport();
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  // `finally`, because an interval that outlives a FAILED assertion keeps node
  // alive: planting this defect made the file hang rather than go red, and a
  // test that hangs is worse than one that fails.
  try {
    session.setSpeed(10);
    assert.equal(session.clocked, false, "the session started an interval in a room");
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(transport.frames.filter((f) => f.type === "tick").length, 0,
      "the session ticked a city whose clock belongs to the room");
  } finally {
    session.dispose();
  }
});

test("singleplayer still keeps its own clock (the other arm)", async () => {
  // The same assertion from the other side, because "no clock in a room" is
  // only a finding if the clock exists everywhere else.
  const session = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  try {
    session.setSpeed(10);
    assert.equal(session.clocked, true, "singleplayer lost its clock");
  } finally {
    session.dispose();
  }
  assert.equal(session.clocked, false, "a disposed session is still ticking");
});

test("a detected desync ASKS to be put back, rather than only saying so (X1c)", async () => {
  // `check()` has printed `DESYNC` and done nothing else since W2. In
  // singleplayer there is nothing to ask — the worker is the authority and a
  // mirror that disagrees with it is a bug in the patch, not a divergence — but
  // in a ROOM the authority is somewhere else and it has answered
  // `C2S.RESYNC_REQUEST` since X1a. Nobody had ever sent one from a page.
  const transport = pushingTransport();
  const asks = [];
  transport.resync = () => asks.push(Date.now());
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });

  // A reply whose hash is not the mirror's, at a new month, which is the one
  // moment the detector looks. The hash is deliberately wrong rather than the
  // city deliberately different: what is under test is the DETECTOR's response.
  const monthly = { type: "result", result: RESULT.OK, events: [],
    tick: TICKS_PER_MONTH * 3, hash: "0000000000000000" };
  session.onChange(() => {});
  transport.pushRaw(monthly);
  assert.equal(session.desyncs, 1, `the detector did not fire: ${session.desyncs} desync(s)`);
  assert.equal(asks.length, 1, `the detector fired and asked ${asks.length} times`);
  session.dispose();
});

test("a resync reaches the page as a change it can say something about (X6)", async () => {
  // The transport has marked its snapshot reply `resynced` since X1c and the
  // session dropped the flag on the way through, so the page could not tell an
  // ordinary frame from the room re-sending the entire city — and said nothing
  // about either. `client/game.js` raises the `resynced` alert off this.
  //
  // Driven through `onMessage`, which is the path a room's pushed frames and
  // its snapshots both take; the echo transport never calls it, so the double
  // here is the smallest thing that can.
  const echo = createEchoTransport();
  let push;
  const transport = { ...echo, onMessage(handler) { push = handler; } };
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  const changes = [];
  session.onChange((change) => changes.push(change));

  const frame = { result: RESULT.OK, events: [], tick: 1 };
  push({ ...frame, resynced: true });
  assert.equal(changes.filter((c) => c.resynced === true).length, 1,
    `${changes.length} change(s) and none of them said resynced`);

  // And an ordinary frame does NOT claim to be one, or the alert fires on every
  // command another seat sends.
  push({ ...frame, tick: 2 });
  assert.equal(changes.filter((c) => c.resynced === true).length, 1,
    "an ordinary frame was announced as a resync");
  assert.equal(changes.length, 2, "a pushed frame was dropped");
});

// --- CG5: the room's hash, compared rather than stored ----------------------

/** The echo transport with a ROOM behind it that may disagree.
 *
 * `room` is the field a real socket fills from `frame.hash` — the room's own
 * state once a sim-month (plan.md §3.7.9) — and until 2026-11-14 the page
 * stored it and compared nothing. `wrongAfter` makes the room disagree from a
 * given reply onwards, which is what a divergence looks like from the page's
 * side: the simulation is fine and the authority says otherwise. */
function roomEcho(inner, { wrongAfter = Infinity } = {}) {
  let replies = 0;
  const resyncs = [];
  return {
    get frames() { return inner.frames; },
    get pending() { return inner.pending; },
    get resyncs() { return resyncs.length; },
    async post(message) {
      const reply = await inner.post(message);
      replies += 1;
      return { ...reply, room: replies >= wrongAfter ? "0000deadbeef" : reply.hash };
    },
    resync() { resyncs.push(Date.now()); },
    dispose() { inner.dispose(); },
  };
}

test("a room that disagrees with the page is a desync the page notices", async () => {
  // CG5. The frame carries the room's hash once a month and the page kept it in
  // a field: a divergence — CG1 was one source — went unnoticed in play, and
  // `tools/room_soak.mjs` was the only thing in the project that compared.
  const transport = roomEcho(createEchoTransport(), { wrongAfter: 2 });
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  assert.equal(session.roomDesyncs, 0, "a room that agreed was reported as a desync");

  // Past a month, so the check runs, and with the room now disagreeing.
  await session.tick(TICKS_PER_MONTH + 1);
  assert.equal(session.roomDesyncs > 0, true, "the room disagreed and the page did not notice");
  assert.equal(transport.resyncs, 1, "the page did not ask to be put back");
});

test("a page that always disagrees asks to be put back once, not every month", async () => {
  // The limit the item asks for: a client whose simulation is permanently
  // elsewhere must not ask for a full save every sim-month for ever — that is
  // the room paying for one broken page, and `resync` sends the whole city
  // (CG7's own throttle is the other half of this, on the server's side).
  const transport = roomEcho(createEchoTransport(), { wrongAfter: 1 });
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
  for (let month = 0; month < 4; month += 1) await session.tick(TICKS_PER_MONTH + 1);
  assert.ok(session.roomDesyncs >= 4, `only ${session.roomDesyncs} months were checked`);
  assert.equal(transport.resyncs, 1,
    `the page asked for ${transport.resyncs} resyncs in four sim-months`);
});

// --- CG66: a room's city is not this page's to replace ----------------------

test("in a room the session offers no load at all (CG66)", async () => {
  // `session.load` posted `{type: "init"}`, and the socket transport read any
  // init as the next welcome's: the door shut, every command was held until a
  // reconnect, and the load answered then with the ROOM's city in it. The
  // transport refuses the post now (`test/socket-transport.test.js`), and this
  // is the half above it — the capability is ABSENT, which is how every other
  // thing a transport cannot do is said here (`say`, `kick`, `setRoomSpeed`)
  // and what lets the saves drawer know before it draws a button rather than
  // after a player presses one.
  const session = await openMirrorSession({ options: OPTIONS }, pushingTransport());
  try {
    assert.equal(session.load, undefined, "a room offered to replace its own city");
  } finally {
    session.dispose();
  }
});

test("outside a room a load replaces the city, through the seam (CG66)", async () => {
  // The other arm, and the first test this project has ever had of
  // `session.load`: the item was about a load in a room, and the load itself
  // was only ever driven by a browser gate. A load that answered `ok` and left
  // the simulation on the old city would read exactly the same from here
  // without the hash.
  const other = await openMirrorSession({ options: { ...OPTIONS, seed: 77 } }, createEchoTransport());
  const save = toSave(other.state);
  const wanted = await other.hash();
  other.dispose();

  const session = await openMirrorSession({ options: OPTIONS }, createEchoTransport());
  try {
    const before = await session.hash();
    assert.notEqual(before, wanted, "the two cities are the same; the test proves nothing");
    const done = await session.load(save);
    assert.equal(done.ok, true, done.reason);
    assert.equal(await session.hash(), wanted, "the load answered ok and the city did not change");
  } finally {
    session.dispose();
  }
});

// --- CG29: a frame that answers your own post is still a frame --------------

/** A transport that answers an `apply` the way a ROOM does: with the whole
 * frame, including events that are nothing to do with the command it is
 * answering — and, when asked, with a refusal for the command itself. */
function framingTransport({ result, events = [] } = {}) {
  const echo = createEchoTransport();
  return {
    ...echo,
    get pending() { return echo.pending; },
    async post(message, transfer) {
      const reply = await echo.post(message, transfer);
      if (message.type !== "apply") return reply;
      // `result` is the ROOM's answer to my command when the test names one;
      // left out, the reducer's own answer stands — which is what makes the
      // null arm below a real refusal rather than an overridden one.
      return {
        ...reply,
        result: result ?? reply.result,
        events: [...(reply.events ?? []), ...events],
      };
    },
    onMessage() {},
    roomClock: true,
    roomCity: true,
  };
}

test("the events on a frame that answers my own post are announced (CG29)", async () => {
  // The city has already moved when this reply arrives — the mirror is patched
  // before the caller is answered — so an announcement that never happens is
  // news lost rather than state lost. In a room those events are other seats'
  // commands and the ticks the room owed, which is why "a seat that builds
  // every few seconds sees almost no alert".
  const transport = framingTransport({ events: [{ kind: "ping", seat: 2, x: 3, z: 4 }] });
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  try {
    await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
    const heard = [];
    session.onChange((change) => heard.push(change));
    const done = await session.apply({ type: CMD_SET_TAX, actor: 1, rate: 9 });
    assert.equal(done.result, RESULT.OK);
    assert.equal(heard.length, 1, `${heard.length} announcements for one frame`);
    assert.ok(heard[0].events.some((event) => event.kind === "ping"),
      `the frame's own events never reached the page: ${JSON.stringify(heard[0].events)}`);
  } finally {
    session.dispose();
  }
});

test("and a REFUSED post's frame is announced too, when it carries events (CG29)", async () => {
  // The half that is easy to miss: the transport resolves my pending post with
  // the frame, and if my command was the one the room refused, announcing only
  // on `ok` threw the whole frame away. A refusal is still a toast and still
  // changes nothing — the row below this one keeps that claim where it is true.
  const transport = framingTransport({
    result: RESULT.NOT_OWNER, events: [{ kind: "fireStarted", x: 5, y: 6 }],
  });
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  try {
    await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
    const heard = [];
    session.onChange((change) => heard.push(change));
    const refused = await session.apply({ type: CMD_SET_TAX, actor: 1, rate: 11 });
    assert.notEqual(refused.result, RESULT.OK);
    assert.equal(heard.length, 1, "a refused post's frame was dropped with its events in it");
    assert.equal(heard[0].result, RESULT.NOT_OWNER, "the refusal did not travel with the change");
    assert.ok(heard[0].events.some((event) => event.kind === "fireStarted"),
      `the frame's events were lost: ${JSON.stringify(heard[0].events)}`);
  } finally {
    session.dispose();
  }
});

test("a refusal with nothing in its frame is still announced to nobody (CG29)", async () => {
  // The other arm, and the one the older test states for singleplayer: on a
  // transport with no room behind it a refusal carries no events, so there is
  // nothing to say and nothing is said. Without this the fix above would be
  // indistinguishable from "announce every refusal".
  // The refusal comes from the REDUCER here (a seat that does not exist, the
  // shape every illegal command has on the wire) rather than from an override,
  // so the reply is empty for the same reason a real one would be — a command
  // the room refuses produces no events. An override would have left the
  // accepted command's own events in the reply and proved nothing.
  const transport = framingTransport();
  const session = await openMirrorSession({ options: OPTIONS }, transport);
  try {
    await session.apply({ type: CMD_JOIN, actor: 1, seat: 1, name: "Mayor" });
    const heard = [];
    session.onChange((change) => heard.push(change));
    const refused = await session.apply(road(99, 2, 2, 3));
    assert.notEqual(refused.result, RESULT.OK, "the command was accepted; the arm proves nothing");
    assert.deepEqual(heard, [], "a refusal with no news was announced anyway");
  } finally {
    session.dispose();
  }
});
