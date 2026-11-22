// One room is one city (X1, slice 5.1).
//
// Descends from `../CarrierDominion/server/app.js` — one authoritative state, a
// queue drained on a beat, a frame broadcast to every connection — and from its
// `doorman.js` for the shape of a refusal with a reason. It is not that code:
// that game hosts one war per process and this one hosts rooms, its state is
// units and this one's is a city, and the whole of its wire is snapshots while
// this one's is commands (plan.md §3.6 says why).
//
// **Commands cross the wire, not state.** The room holds the only authoritative
// city; every client runs the same reducer over the same accepted commands in
// `(tick, seq)` order and compares hashes once a sim-month. There is no fog in a
// city builder, so one frame serves every socket.
//
// No sockets in this file. A connection is anything with `send(message)`, which
// is what lets `test/room.test.js` run a whole room in node — and what makes the
// socket in `server/index.js` a detail rather than the design.

import { apply } from "../engine/reducer.js";
import { hashState } from "../engine/state.js";
import { generateWorld } from "../engine/worldgen.js";
import { defaultOptions } from "../engine/options.js";
import { toSave, fromSave } from "../engine/save.js";
import { CMD_TICK, CMD_JOIN, CMD_LEAVE, CMD_SET_STATUS, isSeatCommand } from "../engine/commands.js";
import { TICKS_PER_MONTH, PLAYER_ACTIVE, PLAYER_REGENT } from "../engine/constants.js";
import { C2S, S2C, REFUSAL, PROTOCOL_VERSION, compatible, LIMITS } from "../shared/protocol.js";
import { makeRoomCode, normaliseRoomCode } from "../shared/roomcode.js";
import { makeDeputy, deputyTurn } from "../engine/deputy.js";
import { buildHash } from "../shared/build-hash.js";
import { randomBytes } from "node:crypto";
import "../engine/build-commands.js";
import "../engine/development.js";
import "../engine/utilities.js";
import "../engine/economy.js";
import "../engine/civic.js";
import "../engine/fire.js";
import "../engine/disasters.js";
import "../engine/traffic.js";
import "../engine/history.js";
import "../engine/chronicle.js";
import "../engine/quests.js";
import "../engine/requests.js";

/** Ticks a room owes **per SECOND** at each speed (plan.md §3.6): 1× is two
 * fast ticks a second, which is one sim-month every six seconds. Speed 0 is a
 * room whose clock a test drives by hand.
 *
 * **These were applied per BEAT until X1d**, and a beat is 100 ms — so a room
 * ran at 20 ticks a second where singleplayer's play speed is 2.5 (one tick
 * every 400 ms), and a city in a room aged **eight times faster** than the same
 * city on one machine. `room_smoke` measured it as soon as a browser could join
 * one: tick 364 at 18.259 s of room time, 19.9 ticks a second. The spec says
 * both things in one paragraph — "1× = 2 fast ticks/s (one sim-month per 6 s)"
 * and then "a pump does at most ~2 fast ticks" — and so did the test, whose
 * comment read "two fast ticks a second" above an assertion of 24 ticks in
 * 1.2 seconds. Singleplayer is the tie-breaker: a room is the same game. */
export const TICKS_PER_SECOND = [0, 2, 6, 16];

/** The token that proves a returning player is the one who left (X4a, ruling 048).
 * It was `seat-<counter>-<ms % 1e6>` — a counter and a millisecond, which
 * anybody can produce, and the token is the whole of what a held seat asks for.
 * 16 random bytes, from the same source the room code uses. */
const nextToken = () => randomBytes(16).toString("hex");

/** How long a seat somebody has left stays theirs (X4a). Held for ever is a
 * room that fills up with ghosts; let go at once is a player whose train went
 * into a tunnel losing a city to whoever typed the code next. */
const HELD_FOR_MS = 2 * 60 * 1000;

/** How long a seat is empty before the deputy takes it over (X4b).
 *
 * Longer than the hold, and deliberately a different clock: letting SOMEBODY
 * ELSE take the seat and handing the city to a deputy are two different
 * decisions, and a player whose train has gone into a tunnel is not absent yet.
 * Fifteen minutes — long enough that a reconnect beats it, short enough that a
 * city is not left standing still for an evening. */
const REGENCY_AFTER_MS = 15 * 60 * 1000;

/**
 * A room over one city.
 *
 * `given` is `{ options }` to generate one or `{ save }` to host one that was
 * saved — hosting from a save is §3.3's "the world never pauses", seen from the
 * other end. `given.code` is the join code; a room that is not told one mints
 * its own, because a room with no code is one anybody who finds the socket is
 * in (X2a).
 */
export function createRoom(given = {}) {
  // A room is generated, or RESTORED. The first cut of this had the save branch
  // return `{ ok: true, state: undefined }` — a room with no city in it, which
  // looked supported and was not; nothing called it, so nothing said so.
  // `fromSave` is the same function the client restores through, checksum and
  // migrations included (X3a made that version 3).
  const world = given.save === undefined
    ? generateWorld(defaultOptions(given.options))
    : fromSave(given.save);
  if (!world.ok) throw new Error(`a room could not start: ${world.reason}`);
  const state = world.state;
  // The room's own name, as six characters a player can read out
  // (`shared/roomcode.js`). A room restored from the store is given the code it
  // had, because the code is what the people who were in it still have.
  const code = normaliseRoomCode(given.code) || makeRoomCode(randomBytes(6));
  const seats = new Map();
  /** Connections watching without playing (X4e). They take no seat — so a full
   * room is still watchable — get no token, because there is nothing to come
   * back to, and receive every frame, because watching a still picture is not
   * watching. They are **not** counted as somebody for the hibernation rule:
   * a city nobody is steering should not run because a tab is open on it. */
  const watchers = new Set();
  /** Seats whose player has gone, by seat: `{ token, since }`. **The token has
   * been handed out in every WELCOME since X1a and nothing has ever checked
   * one** — so a player whose connection dropped lost their treasury, their
   * land and their city to whoever asked next. It is checked here, and the
   * seat is held rather than freed (X4a). */
  const held = new Map();
  const heldForMs = given.heldForMs ?? HELD_FOR_MS;
  /** **The room's own clock, injected rather than read** (CG2). Every default
   * `at` below comes from here, so a test can drive a two-minute hold in a
   * millisecond — which is what `hello.at` was doing until it turned out a
   * client could send it and free somebody else's seat by claiming the time.
   * The seam the tests needed was never the client's to provide. */
  const now = given.now ?? (() => Date.now());
  const regencyAfterMs = given.regencyAfterMs ?? REGENCY_AFTER_MS;
  /** Deputies for the seats nobody is sitting in, by seat. **Not in state**:
   * the cursor and the doctrine are the SERVER's, the deputy draws from its own
   * stream (era 8), and every client learns what it did from the commands that
   * ride the frame rather than by running one of its own. A second simulation
   * is a second answer. */
  const regents = new Map();
  /** When each empty seat was last sat in, by the same clock the hold uses. */
  const emptySince = new Map();
  const queue = [];
  let seq = 0;
  let lastHashedMonth = -1;
  /** Milliseconds this room has PLAYED — the hour every seat shares (X1c, A63).
   *
   * Not the tick, which A41 rejected with a measurement: at the play speed a
   * tick is 400 ms, so the sun raced whenever the game sped up, and the light
   * is scenery rather than simulation. Not each client's own wall clock either,
   * because a late joiner's noon would be somebody else's night. The room's
   * wall clock is the only one that is both slow and shared.
   *
   * It stops while the room is paused, because a paused city is a held moment
   * (A41) — and the PUMP does not stop, which is CLAUDE.md's "degrade the game
   * clock, never the pump". It is never hashed: scenery is not state. */
  let playedMs = 0;
  /** Thousandths of a tick owed and not yet taken. Integer, so no float enters
   * the count, and carried rather than dropped — a slow beat must not lose the
   * time it took, or a room under load runs slower than the clock says. */
  let tickCredit = 0;
  let speed = given.speed === undefined ? 1 : given.speed;
  /**
   * Whether the room has started (X2d).
   *
   * A room has always begun playing the moment it was created, which is right
   * for the process's own room and wrong for one a host made for friends who
   * have not arrived: the city is twelve years old before the second player
   * types the code. `started: false` is the lobby's room — the clock holds
   * until the host says go.
   *
   * It defaults to TRUE, because every room this project made before X2d
   * started at once and `room_soak`, `room_churn` and the restored room all
   * depend on that. The lobby is what passes `false`.
   */
  let started = given.started !== false;
  /** Which seats have said they are ready (X2d). ROOM metadata, like `speed`
   * and `host`, and deliberately not hashed state: it is about the people in
   * the lobby and never about the city, and putting it in the reducer would
   * make a decision about who pressed a button part of the replay contract. */
  const readySeats = new Set();
  /** Whoever got here first (X2d). See `host()` below for why it is not 1. */
  let hostSeat = 0;

  const broadcast = (message) => {
    for (const { connection } of seats.values()) connection.send(message);
    for (const connection of watchers) connection.send(message);
  };

  /**
   * What the empty seats did this beat (X4b).
   *
   * Two clocks, deliberately: `heldForMs` is how long a seat stays ITS OWN —
   * the token is what opens it — and `regencyAfterMs` is how long before the
   * city is handed to a deputy. A player whose train has gone into a tunnel is
   * not absent yet, and letting somebody else sit down is a different decision
   * from letting a deputy build.
   *
   * Everything here is applied through `apply` and returned as a command, so a
   * client replaying the frame reaches the same city.
   */
  function regencyWork(at) {
    const work = [];
    for (let seat = 1; seat <= state.options.seats; seat += 1) {
      const player = state.players.find((p) => p.seat === seat);
      if (!player) continue;
      const sitting = seats.has(seat);
      if (sitting) {
        emptySince.delete(seat);
        // Back at the keys: the deputy stands down, and the status says so.
        if (player.status === PLAYER_REGENT) {
          regents.delete(seat);
          work.push(setStatusFor(seat, PLAYER_ACTIVE));
        }
        continue;
      }
      // Normally stamped by `leave` — the seat became empty when they left, not
      // when the next beat noticed — but a room restored from the disk has
      // seats nobody has ever sat in, and those start their clock here.
      if (!emptySince.has(seat)) emptySince.set(seat, at);
      if (player.status === PLAYER_REGENT) {
        const deputy = regents.get(seat);
        if (deputy) {
          // **Every command the turn issued, not the first.** One `deputyTurn`
          // a beat is what keeps a regency from out-building a person; a turn
          // itself may be several commands — a wire run and then the thing it
          // powers — and the deputy has already APPLIED all of them to this
          // state. Reporting one would leave every client short of the rest,
          // which is what the replay assertion in `test/room.test.js` caught.
          deputyTurn(state, deputy, (outcome, command) => {
            if (command !== undefined) work.push({ seat, command, result: outcome.result });
          });
        }
        continue;
      }
      if (at - emptySince.get(seat) < regencyAfterMs) continue;
      regents.set(seat, makeDeputy(seat, state.options.doctrine));
      work.push(setStatusFor(seat, PLAYER_REGENT));
    }
    return work;
  }

  /** Applied here and returned as a command, because the room is issuing it on
   * a seat's behalf and every client has to apply the same one. */
  function setStatusFor(seat, status) {
    const command = { type: CMD_SET_STATUS, actor: seat, status };
    const outcome = apply(state, command);
    return { seat, command, result: outcome.result };
  }

  /** The lowest seat nobody is sitting in, or 0 when the room is full. Lowest
   * rather than next, so a room whose middle seat has been left is filled
   * before its last one. */
  function firstFreeSeat(at) {
    for (let seat = 1; seat <= state.options.seats; seat += 1) {
      if (!seats.has(seat) && !isHeld(seat, at)) return seat;
    }
    return 0;
  }

  /** The seat a token is still holding, or 0 (CG25, 2026-11-14).
   *
   * **A reloading page names no seat.** The address bar is rewritten to
   * `?join=<code>` the moment a session opens (`client/main.js`, X2c), because
   * the code is the invitation a host copies — so a reload asks for ANY seat
   * and offers the token it kept per tab. "Any" is `firstFreeSeat`, which skips
   * held seats on purpose, so the player who was held came back as a stranger
   * in the next chair while their own city waited for the deputy. plan.md §3.3
   * has said since Wave 0 that a reconnect by token resumes ownership; it only
   * did when the client named the number.
   *
   * Answered here rather than by having the client remember its seat: the token
   * is already the whole of what a held seat asks for, and a rule in the room
   * is one every client gets, including the native one.
   */
  function seatHeldByToken(token, at) {
    if (typeof token !== "string" || token === "") return 0;
    for (const [seat, hold] of held) {
      if (hold.token === token && isHeld(seat, at)) return seat;
    }
    return 0;
  }

  /** **A host who leaves leaves a room nobody can start** (CG6, 2026-11-14).
   *
   * `hostSeat` is set once, by whoever got here first, and nothing moved it:
   * only the host may Start a room or turn its clock, so a host who closed
   * their tab left a room that could do neither, for ever — and before Start
   * that is the whole room.
   *
   * Two clocks again, the same two as the regency. While the seat is HELD the
   * host is still the host: a reloaded tab comes back with the token and the
   * room with it. When the hold runs out the room goes to the lowest seat
   * somebody is sitting in, and to 0 when that is nobody, so a room everybody
   * left is hosted by whoever types the code next. It does not come back — the
   * room has a host again, and taking it off them because the first one
   * returned is the same stop one beat later.
   *
   * Called from the beat rather than from `leave`, so every way a seat empties
   * reaches it: a drop, a kick, a hold that expired, and the next one somebody
   * adds.
   */
  function handOverHost(at) {
    if (hostSeat === 0) return;
    if (seats.has(hostSeat) || isHeld(hostSeat, at)) return;
    const seated = [...seats.keys()].sort((a2, b2) => a2 - b2);
    hostSeat = seated.length > 0 ? seated[0] : 0;
  }

  /** Is this seat still its last player's? The clock is an argument for the
   * same reason the pump's is: a hold that read the clock itself could not be
   * tested in a millisecond. */
  function isHeld(seat, at = now()) {
    const hold = held.get(seat);
    if (hold === undefined) return false;
    if (at - hold.since < heldForMs) return true;
    held.delete(seat);
    return false;
  }

  /**
   * A client at the door (plan.md §3.9). The handshake is the whole of it: a
   * client one deploy behind is refused with a reason it can show, rather than
   * admitted to diverge silently.
   */
  function join(connection, hello) {
    const refuse = (reason) => {
      connection.send({ type: S2C.REFUSED, reason });
      return reason;
    };
    if (!hello || hello.type !== C2S.HELLO) return refuse(REFUSAL.MALFORMED);
    // **Which room?** (X2a.) Normalised HERE and not only in the lobby: the
    // decision belongs where the door is, or the lobby is the only client that
    // can ever open one. A hello that names no room is refused like one that
    // names the wrong room — before X2a the door asked nothing at all.
    if (normaliseRoomCode(hello.room) !== code) return refuse(REFUSAL.BAD_CODE);
    const mismatch = compatible(hello.version, hello.build, buildHash());
    if (mismatch) return refuse(mismatch);

    // **Watching, not playing** (X4e). Before the seat arithmetic, because a
    // watcher takes no seat: a room refusing one because every seat is taken
    // would be a rule about the wrong thing.
    if (hello.spectate === true) {
      watchers.add(connection);
      connection.send({
        type: S2C.WELCOME,
        seat: 0,
        host: hostSeat,
        speed,
        protocol: PROTOCOL_VERSION,
        build: buildHash(),
        tick: state.tick,
        hash: hashState(state),
        room: code,
        save: JSON.parse(JSON.stringify(toSave(state))),
      });
      return "";
    }
    // **No seat named means "any"** (X2b). A player who types a join code cannot
    // know which seats are taken and the door is the only thing that does; this
    // used to default to seat 1, so the second person to join by code was
    // refused `SEAT_TAKEN` and had to guess. A seat asked for BY NUMBER is
    // still honoured, which is what lets somebody come back to their own.
    const asked = Number(hello.seat) || 0;
    // **A seat the room does not have** (ruling 048). `options.seats` is what the
    // lobby offered and what the region was generated sectors for; a hello
    // naming seat 9 of two was admitted and the city grew a player nobody had
    // land for. `ROOM_FULL` rather than a refusal of its own: to the asker
    // there is no such seat to sit in, and a new RESULT code is three files in
    // three layers for a sentence that would say the same thing.
    if (asked > state.options.seats) return refuse(REFUSAL.ROOM_FULL);
    // **The room's clock, never the client's** (ruling 048). This read
    // `hello.at` when the client sent one, so a hello carrying a time an hour
    // from now made every held seat look expired and freed it — somebody
    // else's seat, taken by saying what time it is. Nothing ever sent the
    // field: a test drives holds through `heldForMs`, which is the room's own
    // knob, so it was an attack surface and nothing else.
    const at = now();
    // A seat asked for by number wins; then the seat this token is holding
    // (CG25); then any free one.
    const seat = asked > 0 ? asked : (seatHeldByToken(hello.token, at) || firstFreeSeat(at));
    // **`lateJoin: false` refuses a seat that has never played** (X2d). The
    // option has been declared and unread since Wave 0, and what it cannot
    // mean is "nobody may join after the clock starts": a player whose train
    // went into a tunnel is not a late joiner, and X4a holds their seat for two
    // minutes on purpose. A player record in the city is what tells them apart.
    if (state.options.lateJoin === false && started
      && seat > 0 && !state.players.some((p) => p.seat === seat)) {
      return refuse(REFUSAL.ROOM_STARTED);
    }
    if (seat === 0) return refuse(REFUSAL.ROOM_FULL);
    // `SEAT_TAKEN`, not `ROOM_FULL` (X1b): the room may have three seats free.
    if (seats.has(seat)) return refuse(REFUSAL.SEAT_TAKEN);
    // **A seat somebody left is theirs for a while, and the token proves it**
    // (X4a). Refused as `SEAT_TAKEN` rather than with a reason of its own: to
    // everybody but its owner a held seat is simply occupied, and a refusal
    // that said "held" would tell a stranger exactly how long to wait.
    if (isHeld(seat, at) && held.get(seat).token !== hello.token) return refuse(REFUSAL.SEAT_TAKEN);
    held.delete(seat);
    if (seats.size >= state.options.seats) return refuse(REFUSAL.ROOM_FULL);

    // **A seat joining is a COMMAND, not a side effect.** `CMD_JOIN` adds a
    // player and touches `lastSeenTick`, which is hashed — so a room that
    // applied it here would change the city without telling the clients that
    // were already in it, and every one of them would diverge at the next
    // monthly hash. `test/room.test.js` caught exactly that. It is queued like
    // anything else, and the WELCOME below is the city BEFORE it: the joiner
    // applies its own arrival from the next frame, in the same order everybody
    // else does.
    //
    // A reconnecting seat is not a new player and must not re-join: the command
    // would move a hashed field for nothing (the same reason `game.js` skips it
    // for a restored save).
    if (!state.players.some((p) => p.seat === seat)) {
      issue(seat, { type: CMD_JOIN, actor: seat, seat, name: hello.name || `Mayor ${seat}` });
    }
    const token = nextToken();
    if (hostSeat === 0) hostSeat = seat;
    seats.set(seat, { connection, token, seat });
    connection.send({
      type: S2C.WELCOME,
      seat,
      // A joiner's lobby is empty until the first frame without these (X2d).
      started,
      ready: [...readySeats].sort((a, b) => a - b),
      token,
      room: code,
      // Who may turn the clock, and where it is now (X2d). Both on the WELCOME
      // so a client knows before its first frame whether to offer the control
      // at all — a button that appears a second late is a button a player has
      // already decided is not there.
      host: hostSeat,
      speed,
      protocol: PROTOCOL_VERSION,
      build: buildHash(),
      tick: state.tick,
      hash: hashState(state),
      // The city as BYTES, copied. `toSave` aliases the live state — `disaster`,
      // `quests`, `requests` and the players are references into it — so a save
      // handed out and held is a window into the room: it stopped matching its
      // own hash the moment the next seat joined, which is how this was found.
      // A socket serialises it anyway; doing it here means the in-process room
      // behaves the same as the wire one.
      save: JSON.parse(JSON.stringify(toSave(state))),
    });
    return "";
  }

  /** A command from a seat, queued for the next beat. Never applied here: the
   * order commands are applied in is the pump's, and it is the same order on
   * every machine (plan.md §3.2). */
  /** **The room's own hand.** `join`, `leave` and `setStatus` are commands the
   * room issues on a seat's behalf, in its own order, and a recorded history
   * replayed by the fixture harness is that same list — neither is a socket
   * speaking. `submit` is this with a player's vocabulary enforced in front of
   * it, and `server/index.js` calls `submit` and nothing else, which
   * `test/room-security.test.js` holds: a guard the door can route around is
   * not a guard. */
  function issue(seat, command) {
    queue.push({ seat, command });
  }

  function submit(seat, command) {
    // Seat 0 is nature, and a watcher's seat is 0 (X4e). The door in
    // `server/index.js` never lets a seatless connection this far; this is the
    // room's own guard, so a later caller cannot route around it.
    if (!(seat > 0)) return false;
    // **Only a player's own vocabulary** (ruling 048). A socket could send `tick`,
    // `join`, `leave` and `setStatus` — the clock's and the room's — and so run
    // the simulation on, seat somebody who is not connected, or mark a
    // neighbour gone. The allowlist is `engine/commands.js`'s `SEAT_COMMANDS`,
    // beside the vocabulary itself rather than here, because the list that
    // decides this has to be the one a reader of the engine sees.
    if (!isSeatCommand(command?.type)) return false;
    if (queue.length >= LIMITS.CELLS_PER_COMMAND) return false;
    issue(seat, command);
    return true;
  }

  /** One beat: drain, sequence, validate, advance, broadcast. `elapsedMs` is
   * the real gap the pump already measures for its jitter ring. */
  function beat(elapsedMs = 0, at = now()) {
    const cmds = [];
    // **The regency, before anything else in the beat** (X4b). Deterministic
    // for every client because what it produces are COMMANDS: they are
    // sequenced into this frame like a player's and replayed in the same order
    // everywhere. A deputy that mutated the server's state without telling
    // anybody would be a desync at the next monthly hash.
    for (const entry of regencyWork(at)) {
      seq += 1;
      cmds.push({ seq, seat: entry.seat, command: entry.command, result: entry.result });
    }
    handOverHost(at);
    for (const { seat, command } of queue.splice(0)) {
      seq += 1;
      // Validated through the same reducer every client runs. A refusal rides
      // the frame too: a client that did not hear about it would be one command
      // ahead of the room for ever.
      // **The actor is the seat that sent it** (ruling 048, CG2). This took `actor` from
      // the client when the client named one: seat 2 sent
      // `{type:'setTax', actor:1}` and the frame recorded it as seat 1's,
      // result `ok` — so any seat could spend another's treasury, resolve their
      // requests or set their tax, and every client replayed it as the truth.
      // The room is the only thing that knows which socket this came from.
      const owned = { ...command, actor: seat };
      const outcome = apply(state, owned);
      cmds.push({ seq, seat, command: owned, result: outcome.result });
    }
    // **A room nobody is in does not play** (X4d). The pump keeps beating —
    // "degrade the game clock, never the pump" — and the CITY stands still,
    // which is what hibernation is: reversible, free to undo, and so it can
    // happen at once where dropping the room has to wait five minutes for a
    // reconnect. A regency is somebody: a seat handed to a deputy is being
    // played, and its city must not freeze under it.
    // Watchers are deliberately not counted: watching is not playing, and an
    // abandoned room with one idle tab open would otherwise tick for ever.
    const awake = seats.size > 0 || regents.size > 0;
    // A room that has not started does not play, whatever its dial says: the
    // host's Start is what sets the clock going, and until then the lobby is
    // the room.
    const rate = awake && started ? (TICKS_PER_SECOND[speed] ?? 0) : 0;
    const ran = Math.max(0, elapsedMs);
    tickCredit += ran * rate;
    const ticks = Math.floor(tickCredit / 1000);
    tickCredit -= ticks * 1000;
    for (let n = 0; n < ticks; n += 1) apply(state, { type: CMD_TICK });
    // The played clock follows the SPEED, not the tick count: a beat that owes
    // no whole tick yet is still time the room spent running, and the hour has
    // to advance through it (X1c).
    if (rate > 0) playedMs += ran;

    const frame = {
      type: S2C.FRAME, tick: state.tick, seq, cmds, ticks, at: playedMs, speed,
      // The same path `speed` and `host` take (X2d): a client that had to ask
      // would be a client whose lobby is a frame behind. **`host` was the one
      // of the four that rode the WELCOME only** (CG6): it could not change,
      // until it could.
      started, host: hostSeat, ready: [...readySeats].sort((a, b) => a - b),
    };
    // The hash rides the frame once a sim-month (plan.md §3.7.9): often enough
    // that a drift cannot reach a save, rare enough that it is not the cost the
    // room is paying to avoid.
    const month = Math.floor(state.tick / TICKS_PER_MONTH);
    if (month !== lastHashedMonth) {
      lastHashedMonth = month;
      frame.hash = hashState(state);
    }
    broadcast(frame);
    return frame;
  }

  /**
   * The city as it stands, for a client whose hash disagreed. Loud by
   * construction: nothing asks for one unless something was wrong.
   *
   * **A resync is a re-join, and carries a SAVE rather than a patch.** The
   * first cut sent `snapshotOf(state)` — the same `{layers, rest}` the worker
   * sends — and `tools/room_soak.mjs` found it healed nothing: a patch rebuilds
   * the client's MIRROR, and the client's own simulation, which is the thing
   * that had diverged, writes over it at the very next frame (the mirror is
   * overwritten by the next patch). What a diverged client needs is the city as
   * bytes, to start its reducer again from — which is exactly what WELCOME
   * already carries, so there is one shape for both and not two.
   */
  /** How many times this room has been asked to resend its city (M12). The
   * server cannot count DESYNCS — the monthly hash is compared on the client,
   * which is the only place that knows both numbers — but a resync request is
   * what a client sends WHEN it finds one, so this is the server-side shadow of
   * the same event and the one a `/health` sweep can read. */
  var resyncs = 0;
  /** Asks this room refused because the seat had just had one (CG7). Counted
   * rather than dropped: telemetry must record failure (CLAUDE.md), and a room
   * that refused a hundred is a client in a loop, which a sweep reading only
   * `resyncs` would see as a quiet room. */
  var resyncsRefused = 0;
  /** When each seat was last put back. */
  const resyncedAt = new Map();

  /** **A resync is not free** (CG7, 2026-11-14). It serialises the whole city —
   * `toSave` through a deep clone, with a `hashState` beside it — which for a
   * grown 128x128 city is 640 KB a request, on the one thread every room in the
   * process shares. Nothing throttled it, so a socket sending
   * `C2S.RESYNC_REQUEST` in a loop was a denial of service with no attacker
   * required. CG5 put a ten-second floor in the client on the same day; a
   * hostile client has no floor, so this is the half that counts, and it lives
   * with the state it protects (ruling 048). Five seconds per seat: looser than
   * the client's ten so an honest re-ask after a failed heal still gets through,
   * tighter than anything a loop could use. */
  const RESYNC_GAP_MS = 5000;

  function resync(connection, seat) {
    const at = now();
    const last = resyncedAt.get(seat);
    if (last !== undefined && at - last < RESYNC_GAP_MS) {
      resyncsRefused += 1;
      // Soft, like the per-seat command rate limit (§3.7.3): a refusal with
      // words rather than a dropped socket, because a client that asked twice
      // in a second is usually one that has just started and is catching up.
      // **`of: "resync"`, and the field is the point.** A soft refusal spends
      // the client's oldest PENDING COMMAND (`client/transport/socket.js`
      // resolves it `rateLimited`), which is right for the per-seat command
      // limit and wrong here: a player whose road was accepted would read "too
      // many messages at once" because the room declined to re-send the city.
      // A reload-reload inside five seconds is enough to reach it. One field
      // rather than a new RESULT code in three layers (`a-refusal-needs-words-
      // and-a-warning` cuts both ways: the words have to be about the right
      // thing).
      connection.send({ type: S2C.REFUSED, reason: REFUSAL.RATE_LIMIT, soft: true, of: "resync" });
      return undefined;
    }
    resyncedAt.set(seat, at);
    resyncs += 1;
    const message = {
      type: S2C.SNAPSHOT, seat, tick: state.tick, hash: hashState(state),
      save: JSON.parse(JSON.stringify(toSave(state))),
    };
    connection.send(message);
    return message;
  }

  return {
    state,
    code: () => code,
    /** Say something to every seat in the room (X3b). Not a command and not a
     * frame: chat never reaches the reducer, so it rides its own message and a
     * client that misses one has not diverged. */
    broadcast,
    join,
    submit,
    /** The room's own hand, for a caller that is not a socket: the fixture
     * harness replaying a recorded history, which includes the `join` and
     * `leave` the room itself issues. `test/room-security.test.js` asserts that
     * `server/index.js` reaches `submit` and never this. */
    issue,
    beat,
    resync,
    resyncs: () => resyncs,
    resyncsRefused: () => resyncsRefused,
    hash: () => hashState(state),
    tick: () => state.tick,
    /** The city as bytes a store or a joiner can keep — copied, because
     * `toSave` aliases the live state (see `join`). */
    save: () => JSON.parse(JSON.stringify(toSave(state))),
    seats: () => [...seats.values()].map(({ seat, token }) => ({ seat, token })),
    /** The host's seat, or 0 before anybody has joined (X2d).
     *
     * The FIRST seat to join, not seat 1: a room restored from a save can have
     * seat 1 already in its player list and nobody behind it, and X4a holds a
     * seat for two minutes after its socket drops — so "seat 1" and "the person
     * who started this" are not the same claim. */
    host: () => hostSeat,
    speed: () => speed,
    started: () => started,
    /** Which seats have said they are ready, lowest first (X2d). */
    ready: () => [...readySeats].sort((a, b) => a - b),
    /** A seat says it is ready, or takes it back. Only a seat that is IN the
     * room: a watcher has nothing to be ready for, and a seat that has left
     * takes its readiness with it or the host waits for somebody who is not
     * there. */
    setReady(seat, value) {
      if (!seats.has(seat)) return false;
      if (value) readySeats.add(seat);
      else readySeats.delete(seat);
      return true;
    },
    /**
     * The host starts the room (X2d). Returns whether anything changed, so the
     * door can tell "not allowed" from "already going" without a second call.
     *
     * Only the host, for the same reason only the host sets the speed: a room
     * where anybody can start the clock is a room where the person still
     * reading the lobby loses the argument.
     */
    start(by) {
      if (by !== hostSeat || started) return false;
      started = true;
      return true;
    },
    /**
     * The room's clock. `by` is the seat asking, and only the host may turn it
     * — a shared clock that anybody can change is four people fighting over one
     * dial. A refusal is silent and returns the speed unchanged: there is no
     * control to refuse on a client that is not the host, so a message from one
     * is a bug in this repository rather than something to tell a player about.
     */
    setSpeed(next, by) {
      if (by !== undefined && by !== hostSeat) return speed;
      speed = Math.max(0, Math.min(TICKS_PER_SECOND.length - 1, Math.floor(next)));
      return speed;
    },
    /** A player's connection has gone. The seat is HELD, not freed (X4a): their
     * city is still theirs for `heldForMs`, and the token in their last WELCOME
     * is what gets them back into it. */
    /** A watcher's connection has gone. Separate from `leave`, because there is
     * no seat to hold and nothing to come back to. */
    stopWatching(connection) { watchers.delete(connection); },
    /** **A word before the door shuts** (CG27). `REFUSAL.ROOM_CLOSED` was in
     * the protocol with a sentence in every catalogue and **no sender at all**:
     * a reaped or shut-down room was a socket that closed with nothing before
     * it, which a player reads as their own network.
     *
     * Returns the connections, so the caller closes the sockets it is the only
     * one holding — `kick` already works this way.
     *
     * Watchers matter most here: a watcher takes no seat (X4e), so a room with
     * watchers and no players is EMPTY to the reaper, and they are exactly the
     * people still looking at it when it goes.
     */
    closing() {
      const leaving = [];
      for (const { connection } of seats.values()) leaving.push(connection);
      for (const connection of watchers) leaving.push(connection);
      for (const connection of leaving) {
        connection.send({ type: S2C.REFUSED, reason: REFUSAL.ROOM_CLOSED });
      }
      return leaving;
    },
    /**
     * The host removes a seat (X2d).
     *
     * **Nothing is held.** `leave` keeps a seat warm for `heldForMs` because a
     * dropped socket is an accident (X4a); a kick is a decision, and holding
     * the seat would be the player walking back in with the token from their
     * last WELCOME. The seat is freed at once and the regency clock starts, so
     * the deputy takes it on the same terms as any other empty chair.
     *
     * **And it is not a ban.** There is no identity to ban — no accounts, and a
     * token is this room's and regenerated — so somebody with the code can type
     * it again and get a free seat. The refusal the door sends says what just
     * happened, not what will happen next; a list keyed to an address would ban
     * a household behind one router to stop one person.
     *
     * @returns the kicked connection, so the caller can close the socket it is
     *   the only one holding — or `undefined` when nothing happened.
     */
    kick(seat, by, at = now()) {
      if (!(by > 0) || by !== hostSeat) return undefined;
      if (seat === hostSeat) return undefined;
      const sitting = seats.get(seat);
      if (!sitting) return undefined;
      seats.delete(seat);
      held.delete(seat);
      emptySince.set(seat, at);
      // The city hears about it as a command, in the frame, in order — the same
      // shape regency uses. A room that only closed the socket would leave
      // every other client's roster showing somebody who is not there.
      issue(seat, { type: CMD_LEAVE, actor: seat });
      sitting.connection.send({ type: S2C.REFUSED, reason: REFUSAL.BANNED });
      return sitting.connection;
    },
    leave(seat, at = now()) {
      const sitting = seats.get(seat);
      seats.delete(seat);
      // Readiness leaves with the seat (X2d), or the host waits on somebody
      // who is not in the room.
      readySeats.delete(seat);
      if (sitting) held.set(seat, { token: sitting.token, since: at });
      // The regency clock starts HERE, not at the next beat: the seat became
      // empty when they left, and starting it a beat later would make the
      // window depend on the pump's phase.
      if (sitting) emptySince.set(seat, at);
    },
  };
}
