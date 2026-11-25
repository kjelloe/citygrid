# multiplayer — work items

*Written 2026-10-04 from Kjell's P102: "and multiplayer as discussed." This is Wave 5 of
`plan-v1.md` — slices 5.1 to 5.4 — rewritten as work items against what is actually built now,
which is not what the wave was planned against in August. `specs/plan.md` §3 is the architecture
and stays the authority; this file is the order and the done-whens. Same rules as
`workitems-cityviewer.md` §0, plus CLAUDE.md's determinism machinery: **the server and every
client run one reducer and must agree on one hash**, and a divergence that survives a week of
investigation is a stop-and-re-plan condition (`plan-v1.md`).*

**Ruling 003 holds Wave 5 behind the singleplayer MVP being accepted, and acceptance is Kjell's,
not a green suite. A125 (Kjell, 2026-10-04): the headless room is built now — X0 and X1's room
half — because it adds a directory and a dependency and changes nothing a singleplayer player
touches. X1's client half, X2, X3 and X4 wait for the playtest.** W6's second half runs beside
X1 and lands before X3 (A126).

**Status 2026-11-13 (evening) — every item this project wrote is built; the lane is open because
somebody else read the server.** fastengine's audit is CG1–CG102 and still growing: **CG2 and CG3**
(ruling 048), **CG7's two live halves**, **CG95** and **CG101** are fixed; **CG1 is the next slice**
and moves hashed state; the P2s and a long P3/P4 tail are filed. The status block below described the lane for a day after that stopped being true —
which is what these blocks are for, so it is corrected rather than deleted.

**Status 2026-11-15.** CG1, CG4, CG5, CG6, CG7b, CG8, CG25, CG28, CG29, CG47, CG65, CG66, CG67, CG68, CG90, CG96–CG100 and CG102 are
built on top of that: every P1 is closed, the whole menu-and-keyboard review is closed, and what is
left of the audit in this lane is **CG7's last half** (the repo root is served, which wants the
deploy's own allowlist) and the P3/P4 tail. **Every P1 and every P2 is built.** **CG6 was the
one that could end an evening**: only the host may Start a room or turn its clock, and a host who
closed their tab left a room that could do neither, for ever. **CG66 was the last of them**: the
Load button inside a room shut the socket's door and held every command until a reconnect.

| Open | What it is | Waiting on |
| --- | --- | --- |
| ~~**CG1**~~ | ~~undo is a module global shared by every room in a process~~ — **built 2026-11-14**: `state.undo`, one record per seat, hashed, saved at `SAVE_VERSION` 9, bounded by `LIMITS.UNDO_WRITES` (2,048 writes; a 40-tile road is 158). Both of the audit's accept criteria are tests, the fixtures were re-pinned, and the record FILLS in them — 14 of founding's 15 steps hold one | — |
| ~~**CG1b**~~ | ~~the engine kept two more values between calls~~ — **built 2026-11-15**, and it is CG1's class asked of the whole of `engine/`: `deputy.js` held `lastSpot` (the tile the last utility went on, read by the harbour step to lay the terminal's road — so room B's road ran toward room A's power station) and `bodyCache` (the water bodies keyed on the tick and the width, a key two rooms of one size share, so room B's harbour search ran against room A's water). `placeUtility` answers the tile; the bodies are derived per search. **The guard is the deliverable** — `test/subset.test.js` refuses any module-level `var` in `engine/` written after its declaration, with an allowlist of seven tables and a reason each. Decision-neutral: the soak on both versions gave identical hashes for three forty-year cities, two of which reach a harbour | — |
| ~~**CG63b/CG63c**~~ | ~~a placement cannot be undone, and a record can go stale without its owner acting~~ — **built 2026-11-17** as one slice, because one `SAVE_VERSION` bump (10) pays for both fields: `building` (the id a placement made) and `values` (what the action wrote). Undo takes a building back — ground, zoning and money — and refuses with **`RESULT.CHANGED`** when a tile no longer holds what the action left, which is the case the owner check could never see: seat 2 pays to have seat 1's road removed through the request lifecycle, and seat 1's undo used to refund it. Undoing a DEMOLITION stays refused and the asymmetry is written down. Fixtures re-pinned (14 of 15, 11 of 13), no event drift | — |
| ~~**CG64**~~ | ~~a batch of ticks notifies once on the worker's session and once per tick in the page~~ — **built 2026-11-17**: `session-local.js` calls the reducer directly in the loop and announces once after it, with every tick's events and the final tick, which is what the mirror session does. Filed as a P4 because nothing shows it to a player — and it stopped being cosmetic two slices earlier, when CG29 made `game.js` push alerts on every change and CG28 made it advance the trend arrow's baseline on every tick: a 400-tick catch-up did that four hundred times on one seam and once on the other. The test asserts the item's own claim, not a count — both seams, one change, same command, result, tick, events and hash. **Its sweep found a gate going red for the weather**: `worker_smoke` compares its arms tick for tick and `CITY.pause()` is one tick late, so `?paused=1` starts the clock stopped and the arms read exactly 200 | — |
| ~~**CG9**~~ | ~~a soft refusal resolves the OLDEST waiting post, so the refused command waits for ever~~ — **built 2026-11-18**: the client puts an `id` on each posted command (beside it, never inside it — what is inside a command reaches the reducer) and the room echoes it on `refused{soft, of:"command"}`. A refusal that names no post answers none and is counted, the way `of:"resync"` has been since CG7. No `PROTOCOL_VERSION` bump: the field is additive on a message both sides of one build agree about. **The end-to-end gate did not exist** — the unit tests run on a double and `room_soak`'s clients are hand-rolled sockets with no posts — so `room_smoke` now bursts 25 commands in a second from a real page: every post answered, 19 ok and 6 rateLimited against a limit of 20, nothing left pending. Its sweep found `room_smoke` itself **red since 2026-11-15**, when CG47's first-run card started swallowing the gate's clicks | — |
| ~~**CG10**~~ | ~~service vehicles search for the same missing route every frame~~ — **built 2026-11-18**, and **`client/life/` is one of the four paths the native client mirrors**, so this is one for fastengine to follow (they found it and did it first). Two sets inside `createServices` — `noLeg` by the two link ids, `noErrand` by the two points — sound because the lane graph is fixed for that object's life. **Measured the same city back to back**: saturated 96, mean **7.654 → 0.104 ms**, p95 9.874 → 0.381, max 17.866 → 0.665, with an identical fleet (1 engine, 11 patrols, 2 ambulances); `lanes_dump`'s deputy 64, **2.006 → 0.391 ms**. The ladder is in `lanes_dump` now with a 1.5 ms budget that **fails the old code** | — |
| ~~**CG17/CG18**~~ | ~~Escape in the middle of a drag builds the stroke; a watcher's tool keys post a command nothing answers~~ — **both built 2026-11-20**: `abandon` throws a stroke away where `cancel` ends one (and Escape was calling both, the second being the half that committed), and `watching` reaches the controller so `setTool` is one answer for the keys, the toolbar and a console. The CG18 row was **vacuous until it was run against the old code** — the keys need `#city` focused, because the controller ignores keys the focus owns | — |
| ~~**CG19/CG20**~~ | ~~the four arrows are one held button, so there is no diagonal pan and releasing either stops both; the wheel zooms 12% per event whatever the delta~~ — **both built 2026-11-20**: a hold is named by its id AND its axis (so the cluster's pad gets it too, where two fingers can hold two directions) and the pans are summed and normalised; `wheelZoom` reads `deltaY`/`deltaMode` and caps at three steps. Measured: ten 10 px deltas were **×3.106** against a notch's ×1.120. **The CG19 row passed against the defect until both samples were taken while both keys were down** — each keydown applies a tap, and the first arrow's tap moves the other axis | — |
| ~~**CG21**~~ | ~~an unaffordable stroke has a green ghost: the quote is `ok` for anything that staged, and the preview's purse test only runs when there is no quote~~ — **built 2026-11-21**: `priceOnly` runs `commit`'s two lines, so the quote is the commit's answer for a network stroke, a bulldoze and a zone alike | — |
| ~~**CG22/CG23/CG24**~~ | ~~the build popover is one row 3,270 px wide with five buildings past the fold; it closes only through its own button; the roster rows have no styles~~ — **answered 2026-11-21**: it wraps (18 of 28 were off the edge, now 0), closes on Escape and on an outside press, and the camera cluster hides with the rail because its pad was taking the press on `waterTreatment`. CG24 was already fixed by CG96 — what was missing was a gate, and `room_smoke` now measures the gap in pixels | — |
| ~~**CG26/CG27**~~ | ~~the chat log and form have no CSS; `REFUSAL.ROOM_CLOSED` has no sender~~ — **both fixed 2026-11-21**: `room.closing()` tells every seat and watcher before a reap or a shutdown (the client had the branch and the sentence all along), and the chat log is a flex log rather than a numbered list. The REFUSAL half of the result-code census is what should have found it, and does now | — |
| ~~**CG30/CG31/CG32/CG49**~~ | ~~no disaster alert has a jump button; two warnings collapse into one another's words; the status line is never cleared; a skin cancels high contrast~~ — **all four fixed 2026-11-22**: the alerts model reads `y` as well as `z` (only a ping carries `z`, and a test pins that), the collapse matches the named disaster, the line clears after six seconds, and high contrast wins by specificity. CG29, CG38 and CG44 were already done | — |
| ~~**CG34/CG37/CG40/CG41**~~ | ~~the chronicle's signature leaves the place out; the inbox's freezes the months left; a tap on a house shows `building.res`; the inspector card is built once and never redrawn~~ — **all four fixed 2026-11-22**: one `panelSignature(rows)` derived from the model's own output, the card remembers its tile and redraws in `refresh()`, and the three lot titles are in both catalogues with both censuses deriving the set from the engine's line | — |
| ~~**CG33**~~ | ~~the overlay's wash goes stale between the player's own builds~~ — **fixed 2026-11-23**: the plane is refilled when the seam says the tiles moved, coalesced to one upload a frame. The gate reads the plane itself (`overlaySignature()`) and compares it with a fresh fill, because traffic can fall 46 across the map without any tile changing band | — |
| ~~**CG35/CG36**~~ | ~~the books line is cut off in the drawer; the tax thumb jumps back at every move and posts a command per move~~ — **CG36 fixed 2026-11-23** (`input` says, `change` posts, and the value is held until the city answers), **CG35 already fixed** by CG99 and watched by `reach_smoke` | — |
| ~~**CG39**~~ | ~~the ask panel closes before the room answers, so a refused request disappears without a word~~ — **fixed 2026-11-23**: the panel waits, a refusal keeps it open with the reason inside it, and the refusal itself got its own code — the inbox cap had been saying "slow down", which is the room throttle's advice | — |
| ~~**CG42/CG43**~~ | ~~a button and its key disagree three ways; the rail's last buttons sit over the minimap~~ — **CG42 fixed 2026-11-23** (`beginCamera`/`endCamera`, one door, and `holdCamera` off the surface), **CG43 already fixed** by CG97 and watched by the panel scan | — |
| ~~**CG50/CG51**~~ | ~~a release in street mode is always a tap that walks; leaving the street keeps the walker's pitch and yaw~~ — **both fixed 2026-11-24**: the free-look branch feeds the recogniser through `looked()` so a look-drag is not a tap (1.13 m walked, with the defect), and `leaveStreet` gives the city camera back the angles it had | — |
| ~~**CG45/CG46**~~ | ~~every statistics sentence says "over the last 12 months" whatever the history holds; a series that grew from zero reads "Steady"~~ — **both fixed 2026-11-24**: the reading carries the months it measured, `stat.verdict.started` says where a series got to, and five sentences gained singulars because the window became a real count | — |
| ~~**CG48/CG60/CG61/CG62**~~ | ~~the help card's bullets are bold; sound turned on in Settings stays silent; the drone never starts in a paused city; the street's ambience contradicts its own comment~~ — **all four answered 2026-11-24**: a class for the bullet, a context built in the click that asks for it, a remembered level re-aimed from `unlock` and `update`, and a comment corrected to BASE because the test carried the argument | — |
| ~~**CG71/CG72/CG74**~~ | ~~"Picture saved." is set on a status line photo mode hides; a release in photo mode is a tap that inspects; every picture is named `city-<tick>.png`~~ — **CG71 and CG74 fixed 2026-11-24**, and **CG72 was closed by CG50** the same day (the `looked()` call is in the free-look branch, which photo mode shares). The naming is one helper now, shared with the exported save | — |
| ~~**CG69/CG70/CG73**~~ | ~~C then Escape does not give back the view you came from; the pad is labelled Walk and Fly and does nothing; C from the flat view opens 1,200 tiles out~~ — **all three fixed 2026-11-24**: one remembered camera for both visits, the pad summed into the walk, and the photo camera entered at the perspective eye | — |
| ~~**CG75–CG78**~~ | ~~the lamps switch on in one frame; the street-name boards never glow; the pixel pass's outline darkens flat regions; the toon tint's mix weight is not a fraction~~ — **all four fixed 2026-11-24**: a smoothstep ramp node can test, boards marked like fascias, both sides of the edge test encoded (86.8% of the frame → 9.23%), and a clamped named weight | — |
| ~~**CG91–CG94**~~ | ~~the rain never falls, has no rain where a walker looks, appears in one frame and leans nowhere~~ — **all four fixed 2026-11-25**: the motion clock, the ground under the eye, a derived `rainBlend` the opacity follows, and a lean about Z. **This empties the audit's P3/P4 tail** | — |
| **CG7** | hardening, **three halves built** — two on 2026-11-13 (the forwarded address is nginx's appended entry; a room's size is clamped at the registry's door — measured 777 ms at 1024² and **13.9 s at 4096²** on the thread every room shares). and the `resync` throttle on 2026-11-14 (five seconds per seat, refusals counted and on `/healthz`, and the refusal says `of: "resync"` so it stops spending the client's pending command). **Open:** the repo root is served, which wants the deploy's own allowlist | v1.1 |
| ~~**CG102**~~ | ~~Enter and Space do nothing on a focused camera-cluster button~~ — **built 2026-11-14**: `keydown`/`keyup` hold and release, `blur` releases, and `ui_smoke` asserts both that it moves and that it stops | — |
| ~~**CG4**~~ | ~~a grown city's save is over the 512 KB `create` cap, so hosting one closes the socket at 1009~~ — **built 2026-11-14**: two caps, `SAVE_BYTES` (4 MB, which is the transport's `maxPayload`) and `MESSAGE_BYTES` (128 KB, **derived** from the biggest command a client can send — 37,283 bytes, built in `test/protocol.test.js` so a bigger `CELLS_PER_COMMAND` fails a test), and `messageCap(seated)` picks between them at the door, because only the door knows whether this socket has a seat. **The era behind the old number was void**: 89 KB for a 128² was measured on a city nobody had played, and the same city at twenty years is 402 KB — re-measured ladder in `LIMITS`. The build hash moves, so every client re-pins | — |
| ~~**CG25**~~ | ~~a reloaded tab never gets its held seat back~~ — **built 2026-11-14**: the room matches a `hello`'s token against its HELD seats before falling back to "any". **The half that was missing was not the one the item named**: the client has kept the token per tab since X4a and offers it every time, and a reload names NO seat because the address bar is `?join=<code>` — so "any" ran `firstFreeSeat`, which skips held seats on purpose, and the returning player was renumbered into a chair with none of their city. `room_smoke` navigates without the seat, which is what a player's reload actually sends | — |
| ~~**CG6**~~ | ~~a host who leaves is never replaced, so the room cannot be started or have its speed changed~~ — **built 2026-11-14**: the room is handed to the lowest seated player when the host's HOLD expires (not when their socket drops — a reloaded tab comes back with its token and the room with it), to nobody in an empty room, and never back. `host` rides every frame beside `speed`, `started` and `ready`; it was the one of the four on the WELCOME alone. **The client half nearly shipped half-fixed**: `canSetSpeed` and `host` were read once, when the HUD was built, so a guest handed the room kept a page that could not start it | — |
| ~~**CG28**~~ | ~~the trend arrow is flat after the first mouse move~~ — **built 2026-11-15**: the HUD advanced its baseline to the CURRENT treasury straight after drawing, so the arrow was right for the instant of a tick and a dash from the next `refresh()` on — which the controller calls on every tool, view and camera change, and CG29 made every command's answer reach too. `advanceTrend` keeps the treasury at the last tick and the one before; the baseline a refresh reads is the older. **No node test can see the wiring** — putting the old line back leaves the suite green — so the pure laws are in `test/hud.test.js` and two rows in `ui_smoke` watch the arrow survive a tool change | — |
| ~~**CG8**~~ | ~~no native download pages~~ — **built 2026-11-15**: `server/native.js`, ported from CarrierDominion as the item asked. `NATIVE_DOWNLOADS` takes a folder, a `file://` URL or an `http(s)://` page; `/native.json` says what is on offer and `/native/<file>` streams a build as a resumable attachment. The folder is read per REQUEST, so a tunnelled disk that mounts later counts. Two allowlists — a name that is a name, and the folder's own listing, which is what keeps another game's zips out of a shared `dist/`. The route is in `server/static.js` because that is the handler every browser tool shares. On the lobby it is one quiet line, hidden on a touch device | — |
| ~~**CG47**~~ | ~~the controls card is unreadable~~ — **built 2026-11-15**: the key column was `auto` and `nowrap`, so the pad's `ArrowUp ArrowDown ArrowLeft ArrowRight` took 392 px of a 440 px card and the explanations ran down it a word a line, cut off at the edge. **The help dialog had read well the whole time** — it kept a private glyph map — so the fix is one rule in `camera-model.js` that both screens read, plus a column bounded at `fit-content(40%)` so the next long key list cannot do it again. `reach_smoke` measures the two columns at 1280×800 and 1024×480, before the dismissal | — |
| ~~**CG29**~~ | ~~a frame answering your own post drops its events, alerts included~~ — **built 2026-11-15**: one line in `client/game.js` returned for any change that was neither a tick nor a pushed frame, so the frame that ANSWERS this seat's post went nowhere with every event on it — other seats' commands, the ticks the room owed, the alerts and the cues. A ping is a command, so the player who pressed the button was the only one in the room who never saw it; `room_smoke` asserts the sender's own alert now, beside the row for the other seat. The refused half too: `session.apply` announced only on `ok`, and in a room the frame carrying my refused command carries everything else in it. `hud.notice` is a new entry point so a command's answer does not advance the trend arrow's baseline, which is CG28, built the same day | — |
| ~~**CG65**~~ | ~~a city name cut at 24 bytes can end in a space, so its own save fails its hash~~ — **built 2026-11-15**: `sanitiseText` trimmed and THEN cut, so a cut that landed on a space kept it, and `fromSave` — which rebuilds options through `defaultOptions` on purpose — sanitised and trimmed again, producing a different name in hashed state. The slot, the export, the import, `create {save}` and the autosave Continue offers all failed with *"save does not match its own hash"* for a city called "The Great Metropolis of X". One call of the sanitiser is the same as two now, and **the function had no test of its own** — `test/text.test.js` holds `f(f(x)) === f(x)` at every budget from 1 byte up, over cuts on a space, cuts between the halves of a multi-byte character, control characters and whitespace-only text. `save_smoke`'s own URL names the city at the cap, so every row it already had runs on the city that could not be loaded | — |
| ~~**CG66**~~ | ~~Load or Import inside a room jams the socket until a reconnect~~ — **built 2026-11-14**: in a room the city is the ROOM's, so the seam has no `load` at all (`roomCity`, beside `roomClock`), the drawer locks Load, the autosave and Import with a sentence rather than hiding them, and the socket transport refuses a second `init` outright — any init was read as the next welcome's, which shut `sendOrHold` on every command, ready, start, speed, kick, chat and resync until a reconnect, and then answered the load with the room's city rather than the save's. Save and Export stay: a copy of the evening costs the room nothing, and `CREATE {save}` is how you play it with other people. **`session.load` had no test in the project at all** before this, and `CITY.load` is reachable from a console and from three gates, so the refusal is in `adopt` too and not only in the drawer | — |
| ~~**CG68**~~ | ~~the first change of a session autosaves, so Start this city overwrites the previous city's autosave~~ — **built 2026-11-15**: the autosave clock belongs to the SESSION and starts at the tick the session opened on, so a new city's first autosave lands a game year in and the city you were playing is still there until it does; `shouldAutosave` reads an undefined baseline as *wait*, not *write*. `save_smoke` reads the slot's own summary before and after a fresh session's first ticks. **The sweep on it found `specs/plan.md` §2.7 wrong for the life of the project**: "three rotating autosave slots plus five manual" where the game has three manual and one autosave, and "on visibility loss" where the client has no `visibilitychange` listener at all — the paragraph was corrected and the listener filed as a work item | — |
| ~~**CG67**~~ | ~~the status line names a slot by its storage key~~ — **built 2026-11-14**, beside CG66 because it is in the same two functions: `Saved to slot1` and `Loaded autosave` beside buttons marked `Slot 1` and `Auto`. `slotLabel` in `client/storage/saves.js` is the one rule and the drawer and the status line both read it; the key is assembled at the call now, so `test/i18n.test.js` declares it as one no scan can see | — |
| ~~**CG63**~~ | ~~undo takes back the last AREA build, so a zone or a building placed after a road rewinds the road~~ — **built 2026-11-15**: `commit()` already returned an undo record for zoning and for a placement, and both threw it away, so the record went on naming an older road — pave a street, zone the row beside it, press Ctrl+Z, and the zone stays while the street disappears. Zoning and dezoning keep theirs; **a placement CLEARS the seat's record**, because the rewind writes tile layers back while the building is pushed into `state.buildings` outside the transaction, so rewinding its commit would leave the building standing on ground just handed back. Undoing a placement wants a building id in the record — a hashed nested field, so a `SAVE_VERSION` bump — and is filed as **CG63b** with **CG63c**, the record that goes stale when a fire or somebody else's approved demolition changes the tiles it names. The three functions moved to `engine/undo-record.js` to keep the imports acyclic, hashed state moved (fixtures re-pinned, era 31, no event drift), and the refusal has words of its own: *Nothing to take back*, where `result.invalid` said "That cannot go there" to Ctrl+Z. `play_smoke` drives two tools in one block in four configurations, which is the only shape of gate that could ever have seen it | — |
| ~~**CG5**~~ | ~~the browser stores `frame.hash` and never compares it~~ — **built 2026-11-14**: `client/session.js` compares the room's hash with its own simulation's every sim-month, asks for a resync at most once in ten seconds, and counts both the disagreements and the resyncs the gap swallowed. `room_smoke` reads `roomDesyncs` beside `desyncs` — two questions, and the second is the one a room exists for | — |

**CG95–CG102 — the menu and keyboard review — are all built**, CG100 last (2026-11-14), and they
are the reason `reach_smoke` drives a short window and opens a dialog at all. The gate's own find on
the way: **statistics scrolled worse than either dialog the item named** (1,684 px of content, 24%
of it visible at 1024×480) and nobody had filed it — see the audit section below. One row per item is the rule these blocks keep, so the
rest of the P2s are a sentence rather than a row: **CG8** (**built 2026-11-15**: `NATIVE_DOWNLOADS`, `/native.json`, `/native/<file>`, and a link on the lobby), ~~**CG25**~~ (**built 2026-11-14**, and it was
nearly dismissed as stale: the client HAS stored the token per tab and offered it since X4a, and
that is not the half that was missing — a reload names no seat, "any" skips held seats, and the room
never matched the token against them), ~~**CG29**~~ (**built 2026-11-15**: the frame that answers your own post is still a frame, and
every event on it now reaches the alerts and the cues), ~~**CG47**~~ (**built 2026-11-15**: one key-naming rule for the card and the
help sheet, and a key column that cannot eat the card), ~~**CG65**~~ (**built 2026-11-15**: the sanitiser trimmed before the cut, so a name
cut on a space kept it and the city's own save was refused by its own hash) and ~~**CG66**~~ (**built 2026-11-14**: a room's city is the room's, so a page in one offers no
load — and the load it did offer shut the socket's door until a reconnect) — each a line in
the audit section below and a page in their doc.

**What was true on 2026-10-14, and still is of this project's own items.** X0–X4i, X5, X6, X7,
X2d and X8: a room a player can host and join by code or QR, ownership and territory on screen,
requests both ways with an inbox and standing answers, regency and the abandonment sweep,
spectators, hibernation to disk and the history that outlives the alert list, era 31's money and
aid rules, and a lobby that can now ask for them. The stale client is refused and told to reload
(X6); the release gate runs at eight (X7) as two sets — `room` (browsers, 167 s of 240) and `wire`
(the scripted soaks, 106 s of 180).

**What is left of multiplayer is not an item in this file.** It is **V5** — one real evening on the
deployed server with real people — and then **M7b**, the tag. Both are in `workitems-v1.md`.
`privacy` is the one option still unread, and it cannot mean anything until there is a room list
(v1.2).

*How to read this file: a built item keeps two headings — the outcome first, the item as written
below it. The dated review and omissions sections are kept as they were written; their numbers
belong to the day and the era they name.*

## Review after X4e (2026-10-08) — P110

*Read on `dev_night` with the committed tree at `1f13ee7` (B14, 2026-10-06) and the working tree
two days ahead of it. The node suite is green on the committed tree (1,662 at HEAD's own count) and
green on the working tree (**1,939 of 1,942, 3 skipped, 0 failed**); the `quick` set was running
while this was written and its result is below. Everything since the last review is **accepted**:
the world lane through S21b, behaviour through B14, L1, M7 and M8, W6a and W6b, and the multiplayer
lane from X0 to X4e — a room a player can host, join by code, build in, ask a neighbour in, leave
and come back to. The quality of the finding-writing held through it: X1d's eight-times-too-fast
room, X1c's three hashes from a server with no quests, X2c's one-seat room, each caught by the gate
the item asked for. Looked at by the reviewer: the territory overlay with three seats, the three
skins, the water as one sheet, the shops from the air, the train. They are what the items say.*

**Measured by the reviewer on the working tree, 2026-10-08 11:20.** `quick` **578 s of 540 — over
budget by 38 s** (ui_smoke 172, play_smoke 105, room_smoke 81; M9 is this), 11 of 12 green, and
`ui_smoke` red on two checks that are the uncommitted X3b: *every overlay the model offers has a
button* (**14 buttons for 13 overlays**) and *the territory overlay renders in one pass* (−1 draw
calls). Either a button exists for an overlay the model does not list, or the territory row was
added twice; the draw-call check moving by exactly one says the same thing from the other side.
It is the slice in flight and not the committed tree — which cannot run this gate at all, because
the room is not in it. → X5 item 0, before anything else is committed.

**The one finding that matters is not in the code.** Every multiplayer slice from X1b to X4e —
71 files, 5,152 lines, three fixture re-pins, `SAVE_VERSION` 5 → 6, a `PROTOCOL_VERSION` bump and
the whole rewrite of the lane files for an architect — is **uncommitted**. The last commit is B14 on
2026-10-06; the dev-log has fourteen entries after it. §0's rule is one commit per slice, and the
reason is not tidiness: a crash, a bad `git checkout --`, or the reviewer's own worktree habit loses
two days, and `main` cannot be fast-forwarded to a tree that is not in the history. **Commit now,
one `slice-<id>` per dev-log entry in the order the entries were written**, with the fixture re-pin
in X3b's commit where its `why` says it is. Then `tools/gates.mjs all` on the committed tree, and
M7's merge note updated — `main` is at era 26's release and the game is at era 29.

**Small findings, from looking.**
- **A refusal shows its template.** `smoke-X3b-territory.png`: the status line reads *"That belongs
  to {player}"*. `result.notOwner` is the one `result.*` string with a token, `hud.js` renders every
  result through `t(\`result.${result}\`)` with no values, and `t()` leaves an unfilled token in
  the output by design. Pass the owner's name (the roster has it since X3b) — and `test/i18n.test.js`
  gains the assertion that no string reaches the screen with a brace in it, which is the ruling 027
  shape of this defect. → **X5** item 1.
- **`room_smoke` is in two sets**, `quick` and `room`; a run of `all` pays its 41 s twice and M9's
  budget arithmetic counts it twice. One set, and `room` is the one.
  *(Half wrong, read in the code 2026-10-08: `SETS.all` has deduped since the day it was written and
  `gates.mjs --list` already prints each gate once with its sets joined, so `all` never paid twice.
  The budget half is real — 81 s inside a 540 s `quick` that measured 578 — and that is why the move
  happened. A review finding's premise is a claim too; the `review-round` skill now says so.)*
- **The train is a box with a roof, and the car behind it is two slabs** (`smoke-T3-train-close.png`,
  re-taken after S17). S17's `vehicle-spec.js` has the cabin and the wheels; either the train shot
  is of the L2 pool or the kit is not reached on that page. Say which with the pool read-back the
  rail gate already does (`rail_shots: the second reader of the train pools`). → X5 item 3.

**Q154–Q160 are seven questions for Kjell**, and the reviewer's reading is that none of them is
blocked on anything but his eye and two minutes with the shots each names. S22's analysis (the sun
never moves across the sky — the key light's x and z are constants) is correct and complete; the
reviewer adds one gate to it below.

### X5 — Review fixes after X4e (S) — **BUILT 2026-10-08** as `slice-X5`

*As built, with what each item turned out to be. Three of the five had a cause other than the one
the symptom named, and `gates.mjs all` found two more reds nobody had filed — `dev-log.md`, "X5 —
the review fixes after X4e", has the whole account.*

- **0.** The rail and the gate now read one list, `OVERLAY_CHOICES`, with `TERRITORY` defined beside
  it in `overlays.js` and re-exported by `territory-model.js`; the gate asserts the **set
  difference** and names the missing and extra members, because "14 buttons for 13 overlays" cannot
  say which side is wrong. The territory overlay's −1 draw call was **not** the overlay: `settle()`
  waits for posted commands and turning an overlay on posts none, so the read landed mid-rebake.
  `drawn(page)` waits for two equal draw-call samples; all fourteen read 0 to 3, territory at 0.
- **1.** `otherOwnerName` in `seats.js`, filled in one place in the HUD (`valuesFor`) because every
  `result.*` string is rendered through two lines. On the commons it names the BUILDING's owner,
  which is the second way `canDemolish` refuses. The **hover** is fixed too — `price()` runs
  `canDemolish` for the ghost, so the preview was the earlier brace — and the preview now carries
  the stroke's tile indices, since a count cannot answer whose ground this is. `test/i18n.test.js`
  declares all 52 templated keys and who fills the 30 whose names are assembled; `room_smoke` checks
  the name and the absence of a brace as two separate claims, before and after the press.
- **2.** Done, and **the premise was a third wrong**: `all` never paid twice (`SETS.all` has always
  deduped, `--list` has always printed each gate once). The budget half was real and
  `test/gates.test.js`'s `NOT_IN_QUICK` now governs the exception.
- **3.** The read-back reports posed count and triangles per pool against
  `moverCost(moverSpec(kind, 1, DEFAULTS))` computed in node — **72** for both the carriage and the
  locomotive, 12 for a slab.
- **4.** `UNCOMMITTED: n dev-log entries are in the tree and not in HEAD`, with the counting in a
  tested pure function because nobody checks a count of headings by eye.

### X5 — Review fixes after X4e (S) — the item as written

0. **The overlay button count** (above): one overlay model, one button each, the territory
   overlay drawn once; `ui_smoke` green on the committed tree before the slices after it land.
1. **The owner's name in the refusal** (above). `test/i18n.test.js`: every rendered string is
   brace-free; `ui_smoke`: the status line after a refused build on another seat's ground names
   the seat.
2. **`room_smoke` in one set** (`room`), and `tools/gates.mjs --list` shows each gate once.
3. **The train close-up names its pool**: the rail gate's read-back says whether the L3 kit was
   posed in `smoke-T3-train-close.png`, and if not, the shot stands where it is.
4. **The commit discipline, as a check**: `tools/gates.mjs` prints a warning when the working tree
   has more than one dev-log entry since `HEAD` — the cheapest instrument for the finding above.

## Review after X4g (2026-10-09) — P113

*Read on `dev_night` at `9f8fc4e` with era 31 (X4g) in the working tree. On a clean checkout of
that commit the node suite is red on **two docs checks only** — Q166 in the local questions file
and not in `plan-v1.md`, and the release count — both already fixed in the uncommitted tree; every
code test is green (2,020 at the last entry). **Everything since the last review is accepted**: X5,
S18c, L2 with D8b as era 30, S22, M9, M7 (`main` merged to `28b7800`, the push is Kjell's), X2d's
four pieces, X4h, X4i's deletion and X4f. The commit discipline is restored — twenty-two commits for
the two reconstructed days, one per entry since. The findings along the way are the right kind:
X1d's eight-times-too-fast room, X2d's frame that killed the server and the half-megabyte limit it
produced, X4h's chronicler that was never registered in the fixture builder.*

**Measured by the reviewer on a clean checkout of `9f8fc4e`:** `room` **217 s of 300**, 3 of 3
(room_smoke 112, room_churn 58, room_soak 48); `quick` **535 s of 600**, 12 of 12 (ui_smoke 191,
play_smoke 97, reach_smoke 71). Nothing else was running.

**Three small things, none of them code.**
- **`README.md` and `server/index.js`'s header still say A125** — "no `?room=`, no socket in the
  page and no lobby until the client half is built". A131 lifted that on 2026-10-07 and the lobby
  has hosted rooms since X2c. The README's running section should lead with how to host a room;
  the header should say what the file does now. → V6 in `workitems-v1.md`, or the next docs pass.
- **The open questions Q161–Q166** are six picture and judgement calls for Kjell and none blocks a
  slice. They go into v1.1's list rather than being asked now.
- **Nothing deploys.** The whole lane runs on a laptop with `node server/index.js`; there is no
  `HOST`, no unit, no nginx block, no deploy script and no `DEPLOYING.md`, where both sibling games
  have all five. That is the gap between "built" and "ready to play", and it is V1 in
  `workitems-v1.md`.

### X6 — The stale client reloads (S) — v1.0's V2

**Goal.** The first deploy after v1.0 does not desync every phone that cached the old build.

**Also in X6:** a resync is told to the player — one status line in both catalogues when the
room re-sends the city, because today `session.js` counts it and the screen says nothing.

**Do.** `compatible()` already refuses `BUILD_MISMATCH` and the join screen has the words (X1b);
what is missing is the ACTION. On that refusal the page asks the service worker to `skipWaiting`
and reloads — only then, never mid-room (plan §3.9), and never for a `dev` build. `update_smoke`
gains the row: a client on an old build is refused, reloads, and joins on the new one.

### ~~X7~~ — The release gate at eight (S) — v1.0's V4 — **built 2026-10-09**, bar the deployed server

**Goal.** The gate `plan-v1.md` has named since August is run as named.

**Do.** `room_soak` with **eight** scripted clients for five city years, one hash; `room_smoke`
with eight browser contexts (or the most the gate machine holds, written down), across a disconnect
and a reconnect, a request filed and approved in both directions. The pump's p99 and the frame
bytes per client go in the dev-log as plan §3.8's second measured row. Run on the deployed server
(V1), not only on the laptop.

## What is already there (plan.md §3.9b, checked 2026-10-04)

- **The seam** (W1, W2, W4): `openMirrorSession(given, transport)` takes anything with
  `post(message, transfer) → Promise<reply>`. `client/transport/worker.js` is the thread,
  `client/transport/echo.js` answers with a sequence number, and `test/session-remote.test.js`
  plays both fixtures through it hash for hash. **The socket is the third transport and nothing
  above the seam has to know.**
- **The client's local engine copy is the worker.** A remote session replaces where commands come
  from, not the worker or the mirror.
- **Everything that changes the city is a command**, including undo (`CMD_UNDO`, A123).
- **The session owns the clock** (`session.setSpeed`), so a remote session can tick when a frame
  says to.
- `shared/protocol.js`: `C2S`, `S2C`, `REFUSAL`, `LIMITS`, `compatible()` — written, no caller.
- The reducer keeps seats and ownership, and `test/fixtures/two_player.json` pins two joins, a
  cross-border build attempt, a bulldoze and a tax change. **It does not pin a demolition request
  and its approval, and it could not**: see the omissions pass below. `state.requests` and
  `state.contracts` are empty arrays nothing writes.
- Thirteen options declared and read by nothing, pinned by `test/omissions.test.js` (A124). Each
  item below says which of them it finally reads — the test goes red in the right direction.

## What has changed since the wave was planned, and matters

1. **A build action costs every client 115 ms and resets its traffic.** **(void since slice-W6b part, 2026-10-04: that number was `createModel` timed COLD plus a nav graph nobody had warmed. Warm, a build action was 98.3 ms and is 58.9 ms now — and life survives a build since B11.)** W6 measured it: a model
   rebuild plus `deriveNav` on every accepted command, and `worldChanged` throws away the cars,
   the crowd, the trains and the boats each time. In singleplayer that is one hitch per action
   the player chose to take. **In a room it is one hitch per action anybody takes** — eight
   mayors building is a client that never stops stalling and a street whose traffic never
   settles. W6's second half (stable identity, a dirty set, life that survives a rebuild) is
   therefore a prerequisite of a playable room, not a nicety. It runs beside X1 and must land
   before X3.
2. **The hour is the room's** (A63): the light, the rush hour (B4) and the crowd's roles (B5)
   follow each client's own clock today. In a room they follow the room's tick, within a game hour.
3. **Life is renderer-local and must agree anyway.** D7's invariants — a rate per second, never a
   function of the camera — are what let two clients show the same street. The room gate checks
   it: two clients, one city, car counts within 10% after a settle.
4. **The deputy has its own PRNG stream** (era 8). In a room the deputy runs on the SERVER only,
   as commands in the frame like anybody's, so regency cannot desync a client.
5. **Gates, ranks and the Outside are per seat** (T2, T5): a station, an airport and a city hall
   belong to a seat, and a neighbour's is reachable over the shared road graph. The fixtures do
   not cover it; X3 does.
6. **`BUILD_HASH` is `"dev"`.** There is no build step and there must not be one (CLAUDE.md). The
   precache already computes a hash of every shipped file; the handshake's hash is that mechanism
   restricted to `engine/`, `shared/` and `data/`.

## Omissions pass (2026-10-04, after P103) — what the lane had wrong

*Checked against the code rather than against the plan's description of it.*

1. **Thirteen commands have a constant and no handler**, and `test/omissions.test.js` has listed
   them honestly all along: `requestDemolition`, `resolveRequest`, `withdrawRequest`,
   `reportNuisance`, `ping` (slice 5.3), `setRequestPolicy` (5.4), `claimSector`, `openBorder`,
   `mutualAid`, `offerContract`, `resolveContract`, `transferFunds` (6.1) and `takeLoan`
   (singleplayer, gamedesign §9.5). **X3 was written as if the request system existed and only
   needed a screen. It is engine work**: handlers, hashed state, the permission matrix, a
   `copyState` test, a fixture — and `specs/plan.md` §2.5 and §3.9b said the two-player fixture
   pinned "a demolition request and its approval", which it never has (corrected). X3 is split
   below.
2. **Rank is one number for the whole city — and that is the ruling for the MVP (A129).**
   Shared City has one ladder; rank becomes per seat in slice 6.2. Each seat places its own rank
   buildings: `onePerSeat` is already checked against the actor, so X3a adds the two-seat test
   (both mayors build a city hall, neither a second) and X3b shows whose each one is. **Done in
   X3a** (`test/unlock.test.js`): a seat that has completed nothing places the rank-2 building,
   because the CITY earned it, and gets exactly one.
3. **There is no speed command and there should not be one.** The tick count rides the frame, so
   speed is the room's, not the state's: a `C2S` message, host-only at the MVP, with the majority
   vote of plan §3.4 adapted from `../CarrierDominion/server/vote.js` afterwards. X2.
4. **The seven `REFUSAL` codes have no words** in either catalogue (ruling 027; a refusal needs
   words and a warning). X1's client half.
5. **Not written down at all until now:** hosting a room from a save (X2); the seat token kept in
   `localStorage` and what a second tab on the same token gets (X1 client half: the newer socket
   wins and the older one is told why); a service-worker update arriving mid-room (plan §3.9 —
   the handshake refuses, the client says reload, a room is never swapped under a player); what
   singleplayer controls mean in a room (Space is a personal pause of the VIEW, speed keys are a
   request to the host, import-save is refused); and socket hardening the siblings learned —
   `maxPayload` from `LIMITS`, an origin check, per-IP connection caps, frames validated against
   an allowlist before they reach the queue (X1 room half).
6. **A watchdog.** `../CarrierDominion/server/watch.js` records the first tick the state goes
   somewhere it should not; a room's soak wants the same — negative funds, a tile owned by a seat
   that does not exist, a building on a network — as invariants checked every month in
   `room_soak`, not only at the end.

## X0 — The ground under the server (S) — **done 2026-10-04 as `slice-X0`**

`ws` 8.18.0 pinned exact — **"the siblings' version" was wrong about the siblings** (found
2026-10-30): Fireline, Carrier Dominion, boombrawl and RetroMultiCiv all carry `^8.18.0`, a caret,
so City Grid was the one game with an exact pin and the sentence had it backwards from the day it
was written. Kjell moved it to **`^8.22.0`** on 2026-10-27 (`5821119`, "Node dep fix"), which is the
house style and the newer floor; `npm ci --omit=dev` on the box still installs exactly what
`package-lock.json` holds, which is what makes a deploy reproducible whatever the range says.
`test/purity.test.js` kept `ws` out of everything the browser ships from the start, and since
2026-10-30 also holds the invariant nothing was holding: **one** runtime dependency, resolved by the
lockfile to **one** concrete version, with the installed tree and the current-claim documents
agreeing with it. `shared/build-hash.js` holds the build hash with a setter — the shape
`engine/rules.js` has, since that module may not do I/O — computed by `tools/make_precache.mjs` over
`engine/`, `shared/` and `data/` only, written into `client/precache.json` beside the cache version
and read by `client/main.js` at boot. `BUILD_HASH` the literal is gone. `test/pwa.test.js`
demonstrates the boundary (drop `data/balance.json` from the list and the hash moves; drop
`client/style.css` and it does not), and `test/protocol.test.js` — the first test this protocol has
ever had — asserts what `compatible()` does with a version mismatch, a build mismatch and a dev
build on either side. The `room` set exists in the runner, empty, with its budget written before its
first gate. `test/session-worker.test.js` asserts the snapshot and the save restore one city.

Ancestry, as A127 asks: read `../CarrierDominion/server/{static,clock,save,reconnect,doorman,lobby,
vote,watch}.js` and `../Fireline/server/metrics.js` before writing anything; X1's modules name which
of them each descends from.

## X0 — The ground under the server (S) — the item as written

**Goal.** Everything the server needs that is not the server.

**Do.**
- `ws` as the server's one runtime dependency, **set up as the sibling games have it** (A127):
  the version `../Fireline` and `../CarrierDominion` both pin, attached to the one HTTP server
  that serves the client, no web framework. The client still has no dependency;
  `test/purity.test.js` asserts nothing under `client/`, `engine/`, `shared/` or `worker/`
  imports it.
- **Read `../CarrierDominion/server/` before writing `server/`** — `static.js`, `clock.js`,
  `save.js`, `reconnect.js`, `doorman.js`, `lobby.js`, `vote.js`, `watch.js` — and
  `../Fireline/server/metrics.js` for the jitter ring. They are the shape to adapt, rewritten
  against this engine and this protocol, never copied in: that game hosts one war per server
  and this one hosts rooms. Say in the dev-log which module each of ours descends from.
- `shared/build-hash.js`: the hash of `engine/`, `shared/` and `data/` as shipped, computed by
  `tools/make_precache.mjs` into `client/precache.json` beside the version and read at boot — no
  build step. `BUILD_HASH` stops being a literal. `test/pwa.test.js`: a changed balance file is a
  new build hash; a changed stylesheet is not.
- `tools/gates.mjs` gains a `room` set, empty until X1, with a budget.
- `worker/sim-host.js`'s `snapshot` reply and the save format are asserted to be one shape
  (`test/session-worker.test.js`), because the join snapshot is that shape.

## Review before X1 (2026-10-04, after X0)

*Read against the seam as built, not against the plan's description of it.*

1. **The transport contract is request/response and a room PUSHES.** `openMirrorSession(given,
   transport)` takes `post(message) → Promise<reply>` and nothing else — which is all a worker or
   the echo stub ever needs, and is why W4 did not notice. A room broadcasts frames: a frame
   carrying **another seat's** command has no promise waiting for it, so with today's contract the
   mirror would never hear about it. **The contract gains one member** — `onMessage(handler)`, which
   the worker transport never calls and the socket transport calls per frame — and the session
   treats a pushed message as an apply it did not ask for: feed the local worker, patch the mirror,
   announce. Settled here because X1's ROOM half decides the frame shape, and a frame shaped for a
   reply is a frame that cannot be pushed.
2. **The server needs the content the way the worker did.** W2's first `worker_smoke` had the two
   arms 5,300 apart in the treasury because the worker ran on `engine/rules.js`'s mirrors with no
   quests. The server imports `engine/` the same way and may do I/O, so it loads `data/` at startup
   — and the room's content is what the build hash is OF, which is what the handshake compares.
   A room whose content differs from a client's is the same defect wearing a socket.
3. **`keepForDays` leaves the unread list** when `server/store.js` reads it, and
   `test/omissions.test.js` will go red in the direction that means somebody did the work (A124).
   Twelve left after that.
4. **Nothing in `server/` is precached.** `tools/make_precache.mjs`'s roots are `client`, `engine`,
   `shared`, `worker`, `data`, `vendor` — the server is not shipped to a browser and must not be.
5. **The two walks and `passability` are a nine-second set now** (S18's split): a room slice can run
   `render` as cheaply as the suite, and `lanes` only when the model changes.

## X1d — A room runs at the game's speed (S) — **BUILT 2026-10-07**, found by `room_smoke`

*`SPEEDS = [0, 2, 6, 16]` was applied once per 100 ms beat, so a room ran at 20 ticks a second
where singleplayer's play speed is 2.5 — a city in a room aged **eight times faster** than the same
city on one machine, for the whole life of the room half. `room_smoke` measured 19.9 ticks a second
the moment a browser could join. Now `TICKS_PER_SECOND`, with the remainder carried in integer
thousandths so a slow beat does not lose the time it took.*

**Three sources, two of which said both things.** `specs/plan.md` §3.6: "1× = 2 fast ticks/s (one
sim-month per 6 s)" — self-consistent — and then "so a pump does at most ~2 fast ticks", which is
the arithmetic of the defect. `test/room.test.js`: the rule in a comment ("two fast ticks a second")
above the defect in an assertion (24 ticks in 1.2 s). Nothing compares a comment with the number
below it, and singleplayer was the tie-breaker.

**The instruments moved with it.** The rate test asserts a RATE now, including that the carried
remainder is not dropped. The monthly-resync test needed sixty beats rather than twelve, landing
exactly on the boundary — the monthly hash is the city AT the frame that carried it. `room_soak`
plays the five city years it claims again: 45 s of wall clock rather than four, with its command
intervals derived from the length so it still files ~63 builds a seat. And its ten-times-longer run
took the worst warm beat from 13.85 to 22.25 ms with nothing about the work having changed, so the
pump reports a `costDigest` of what the beat costs and the budget is checked at the p99:
**p50 0.10 ms, p99 1.78, worst warm 15.89 over 3,000 beats, worst cold 44.26**, against §3.8's 20.

## X1c — The client half (L) — **BUILT 2026-10-07**, A131 lifted A125

*`client/transport/socket.js`, the third transport: the contract's new `onMessage(handler)` (this
lane's review item 1), a sim host driven by frames, nothing applied at post time, FIFO matching of
frames to pending posts **by command and not by seat** — a frame carries my own `CMD_JOIN`, which I
never posted — and **by value, not by reference**, because the frame crossed a wire and a road's
`runs` is a different array with the same numbers. `?join=<code>` opens the socket and skips the
lobby; `?seat=` goes with it until X2 picks one. Every command in `game.js` takes the session's seat
rather than the module constant 1, which seat two would have been spending seat one's money with.
The room's hour is the room's PLAYED milliseconds, stamped on each frame, never hashed and held
while paused — A63's own reading (derive it from the tick) is the one A41 rejected with a
measurement.*

**The gate found what the soak cannot.** `tools/room_smoke.mjs` — two browsers on the real server,
in `quick` and in `room` — put the two clients and the room on **three different hashes at one
tick with zero desyncs anywhere** on its first run: the server had no content adapter, so the room
ran with no quests while every browser had 21, and quest progress is hashed state. `room_soak`
could not see it because its scripted clients share the server's own process and mirrors. This
lane's review filed it as item 2 on 2026-10-04. `server/content.js` fixes it, fatally rather than
with a fallback. It then cost the pump its 20 ms budget honestly — 11.35 → 36.68 ms worst beat —
and the attribution is 10 ms of monthly quest pass, of which the overrun is the FIRST run of it:
**13.85 ms warm over 471 beats against 32.77 ms cold**, so the pump reports both and the gate
checks the warm one.

**Measured:** both browsers on one hash (`a3096376bd197a6c`) at tick 364, seat two saw seat one's
road 6 of 6 tiles, one shared hour (18.259 s on both, unmoved after 500 ms of pause), no page or
console errors, 41 s. Suite 1,862 green twice.

**Still X1's and not built:** a resync driven from the page (the transport handles `S2C.SNAPSHOT`
and `test/socket-transport.test.js` drives it, but no browser gate has been made to diverge), and
`C2S.LATENCY`, `S2C.ROSTER`, `S2C.PONG` and `S2C.CHAT`, which are the lobby's and X3b's.

## X1 — Server and relay (L) — plan-v1 slice 5.1

**Goal.** Two real clients play one city, hash for hash, through a real socket.

**The room half is BUILT (slice-X1a, 2026-10-04).** `server/{room,pump,store,index}.js`,
`worker/patch.js`, `test/room.test.js` (11 tests), `test/store.test.js` (6, added in the round after — the store had
none, which is why `prune` was never called by anybody), `tools/room_soak.mjs` in a `room` gate set
that is now a set with a member in it. Measured: five city years, 480 beats, **no divergence and
one hash for all three** (room, both clients), monthly checks 79 of 79, **worst beat 9.81 ms of a
20 ms budget**, jitter p50 10 / p99 11 / late 0%. Each module names its ancestor in its header
(A127) and the dev-log entry lists them. Two findings came out of it and are written where they
can be read: **a seat joining is a COMMAND, not a side effect** (`server/room.js`), and **a
resync is a re-join, not a patch** (`server/room.js`, plan.md §3.2). What is left of X1 is the
client half below, which waits for the playtest (A125).

**Do — the room, headless first.**
- `server/room.js`: one room is one state and one reducer. The pump (`server/pump.js`, an
  injectable clock, 100 ms): drain the inbound queue, assign `seq`, validate through `apply`,
  advance the ticks the speed owes, broadcast one frame `{tick, seq, cmds[]}` serialised once,
  record the gap in a jitter ring (plan §3.6). The state hash rides the frame once a sim-month.
- `server/index.js`: the static client as well as the rooms — **one server, not two**, which M12 finally made true by deleting `tools/serve.mjs`
  plus `/ws`. `HELLO` → `compatible()` → `WELCOME` with seat, token and snapshot, or `REFUSED`
  with the reason; allowlist-validated inbound frames; `LIMITS` enforced; per-seat rate limits as
  a `RATE_LIMITED` result, never a disconnect.
- `server/store.js`: a room persists as state plus command log, written off the pump; a restart
  resumes it. `keepForDays` is read here — and **`prune` is called** (startup and daily from
  `server/index.js`), which it was not when it was written: an option read by a sweep nobody runs is
  the `setRules` shape with a different name.
- Resync: a client whose monthly hash differs gets a snapshot and the divergent `seq` is written
  to a replay artifact. Loud, never silent.

**Do — the client.**
- `client/transport/socket.js`: the third transport. `post(apply)` sends `COMMAND` and resolves
  when the frame carrying it (or its refusal) arrives; frames carrying other seats' commands are
  fed to the worker in `(tick, seq)` order through the contract's **`onMessage`** (see the review
  above — a reply-only transport cannot carry somebody else's command); the tick count in a frame
  drives the worker's clock.
- `client/session-remote.js` is `openMirrorSession(given, socketTransport)` and nothing else — if
  it needs to be more, the seam was wrong and that is the finding.
- The optimistic ghost stays a ghost until its frame arrives; a refusal is the existing toast.
- `?room=<code>` boots into a room; without it nothing opens a socket (ruling 003: singleplayer
  makes no network call — `offline_smoke` already asserts it and keeps asserting it).
- **The room's hour** (A63): `phaseOf` takes the room's tick in a room and the wall clock in
  singleplayer; B4's rush and B5's roles read the same phase.

**Tests first.** `test/room.test.js` (node, no sockets — the pump driven by an injected clock and
an in-process transport): two clients' command streams interleave into one `(tick, seq)` order and
both end on the server's hash; a refused command changes nobody; a late joiner's snapshot plus the
frames after it equals the state of a client that was there from the start; a corrupted client is
detected at the next monthly hash and resynced; a mismatched build is refused. Both generated
fixtures replay through a room against their pinned hashes. The permission matrix runs unchanged.

**Gate.** `tools/room_soak.mjs` (the `room` set): the real server, two real `ws` clients,
**five city years, identical hashes every month**; one client's state is corrupted on
purpose and is resynced; a client with a different build hash is refused with the reload reason.
All of that is green at X1a with two amendments, both written in the tool: the clients are
**scripted rather than deputies** (`deputyTurn` applies to a state rather than emitting commands,
so a deputy client is X4's regency work, not this gate's), and the corruption is of a client's
**simulation** rather than its mirror — a mirror edited by hand is overwritten by the next patch,
so the first cut of that check passed with no resync having happened at all.
`tools/room_smoke.mjs`: two browser contexts on the real page — one builds a road, the other sees
it within two frames, and both light clocks are within a game hour. Pump time and frame bytes go
in the dev-log as the first measured row of plan §3.8.

**Must not change:** any fixture hash; `offline_smoke`; the worker's message shapes.

## X1b — The door has words (S) — **BUILT 2026-10-04** as `slice-X1b`

*As built: eight `REFUSAL` codes including `SEAT_TAKEN`, which `server/room.js` gives when the seat
is taken and keeps `ROOM_FULL` for when the room actually is (`room.js:90–92`, `test/room.test.js`
drives both). `refused.<code>` in both catalogues — eight keys each — and `test/i18n.test.js` has
the same pair of assertions it makes for `RESULT`, plus a third that the two mismatch strings say
reload in both languages. The review round of 2026-10-06 listed this item as open: it read the
header, which had never been ticked, rather than the code.*

## X1b — the item as written, 2026-10-04

**Goal.** Every way the door can say no is a sentence a player can read, in both catalogues, before
anybody is standing at it.

**Analysis.** `shared/protocol.js` has seven `REFUSAL` codes and **not one of them has words**, in
either locale. `RESULT` codes are covered — `test/i18n.test.js` asserts both directions, and P98
built that after H6's `TOO_STEEP` nearly shipped mute — and the refusals were simply never added to
the same test, so the gap is invisible rather than known. Two of them are load-bearing in a way the
others are not: `versionMismatch` and `buildMismatch` are the *only* thing standing between a stale
client and a silent desync (plan §3.9), and what the player must read is **reload**, not "refused".

And a defect found while reading them: **a taken seat is refused as `ROOM_FULL`**
(`server/room.js`). A room with one of four seats taken is not full, and a player told "the room is
full" will not try another seat. `REFUSAL.SEAT_TAKEN` is the eighth code.

**Do.**
- `REFUSAL.SEAT_TAKEN`, used where `join` means it.
- `refused.<code>` in `data/i18n/en.json` and `no.json` — eight keys each. The two mismatch strings
  say **reload**; `rateLimit` borrows the register of `result.rateLimited`, which already exists.
- `test/i18n.test.js` gains the same pair of assertions it makes for `RESULT`: every code has words
  in every catalogue, and every `refused.*` string is a code the protocol can actually give.

**Not in this item.** Showing them. The join screen is X2's and the toast is X1's client half; this
is the half that can be done now and the half that is cheapest to forget once a screen exists.

**Done when** the suite refuses to go green with a wordless refusal code, in either direction.

## X3c — The derelict override (M) — gamedesign §25.4, found in X3a

**BUILT (slice-X3c, 2026-10-05).** `state.derelicts` is the clock the analysis below said did not
exist: five places plus a save migration (4 → 5) that starts an old save's ruins at the tick it
loads, because nobody can prove how long they have stood. `RESULT.NOT_DERELICT` with words in both
catalogues. The deputy reads the list instead of sweeping 4,096 tiles, and the swap was **proved
free rather than assumed free**: six 25-year deputy cities with disasters on, byte-identical state
hashes and identical `cleared` counts in both arms, so no sweep was voided and era 28 stands.
`test/disasters.test.js` derives the ruins both ways and compares, which is the invariant the
deputy's new reader rests on — and `test/deputy.test.js` had to pair its own two writes, because a
fixture that sets `FLAG_RUINED` by hand was making state the engine never makes. Gate:
`disaster_soak` 200 × 25, all eight kinds fired, 0 cities ended empty. Still open: X3b's half, the
visible mark and an inbox — the client cannot reach the request channel at all yet.

**Goal.** A ruin left to rot against a neighbour's park can be removed on the neighbour's request,
against the owner's wishes, after `derelictYears`.

**Analysis — the clock does not exist.** §25.4 says "a building abandoned for longer than a set
number of years may have its demolition approved on a neighbour's request". The engine knows a tile
is a ruin (`FLAG_RUINED`, set by `fire.js` and `disasters.js`) and it knows when every *building*
went up (`builtTick`), and **nothing records when a tile became a ruin** — a ruin is not a building
record at all, it is a flag on a tile whose building is already gone. So the rule cannot be written
without new hashed state. Four shapes were considered:

| shape | cost | verdict |
| --- | --- | --- |
| a `since` tile layer (u16 months) | a new `TILE_LAYERS` entry: the RLE save, the hash, `copyState`, the patch, 32 KB at 128² before compression | rejected — a whole layer for a few dozen tiles |
| `ruinedTick` on the building record | ruins have no building record | impossible |
| derive it from `state.history` | city-wide samples, not per tile | impossible |
| **a `derelicts` list in state** | the same shape `requests` and `contracts` already have: five places, sparse, canonical by tile order | **chosen** |

A list also answers a second question for free: **B1a's deputy scans the map for ruins** to clear
them, and a list is what it should be reading.

**Do.**
- `state.derelicts: [{ tile, sinceTick }]`, kept sorted by tile — written where `FLAG_RUINED` is
  set, removed where it is cleared (`bulldozeInto`, and whatever rebuilds on the tile).
- The five places, every time: `createState`, `copyState`, `writeState`, `HASHED_FIELDS` in
  `test/fixture.test.js`, and the save with a **`SAVE_VERSION` bump** and a migration that starts an
  old save's ruins at its own tick (the honest default: nobody can prove how long they have stood).
- `resolveRequest`: the **requester** may approve their own demolition request when every target tile
  is in `derelicts` and `state.tick - sinceTick >= derelictYears * TICKS_PER_YEAR`. The owner keeps
  every earlier answer they have today; this is an extra door, not a replacement.
- The deputy reads the list instead of scanning (B1a's `keepClear`), and the sweep says whether that
  changes what it does — **a change to what the deputy decides voids every sweep number** (CLAUDE.md),
  so it is the same slice or a stated era bump.
- "Derelict buildings are visibly marked" (§25.4) is the renderer's half and belongs with X3b.

**Tests first.** `test/requests.test.js`: a ruin younger than `derelictYears` cannot be force-approved
and the refusal says which (`NOT_OWNER` is wrong here — the ground is not the reason, the clock is,
so this wants its own `RESULT` code and therefore words in both catalogues, three layers, ruling 027);
an older one can; bulldozing clears the entry; two ruins of different ages in one request take the
younger one's answer. `test/save.test.js`: the list round-trips and an old save migrates.
**Gate.** `disaster_soak` (ruins are what it makes) and the `sim` set with the deputy's new reader.

**Done when** a neighbour can clear a five-year ruin, a four-year one is refused with a reason that
names the clock, and the sweep says what the deputy's new reader did to the city.

## X3d — Districts refuses a building and not a road (S) — **BUILT 2026-10-06** as `slice-X3d`

**Decided: option (b).** A network crosses a district with consent (`openBorders` or the holder's
`openTo`); a building never may. `districtAllows(state, actor, index, consent)` in
`engine/permissions.js` is the one question `canBuildOn` and `canConnectAcross` both ask, through
`ownershipPartitions(mode)` — the predicate that had no caller is the rule now. The pinned rows in
`test/build.test.js` flipped from "road: OK" to `outOfSector`, with two new rows for consent and for
one's own district. The `room_soak` two-seat Districts gate still waits on X2.

## X3d — the item as written, 2026-10-05

**Goal.** One question about whose ground this is, asked by everything that touches ground.

**Analysis.** `canBuildOn` carries the Districts rule — "unclaimed land inside somebody's district
is theirs to develop; only your own district is open to you" — and has **exactly one caller**,
`placeBuilding` in `engine/utilities.js`. Roads, wires, pipes and rails go through
`canConnectAcross`, which returns OK for `OWNER_NATURE` without looking at the district at all. So
in Districts mode a seat **may pave, wire and pipe straight across another seat's district** and may
not put a hut on it.

Nothing played today can see it: Shared City is the default and has no districts, and Wave 5 is
headless. It was found by writing a reader for `ownershipPartitions` and `isCooperative` — two
exported predicates that state exactly this rule and that **nothing has ever called**, which is why
the two halves could disagree for the life of the project. `test/build.test.js` pins both directions
now, so the day this is fixed the test says which half changed.

**Do.** Decide the rule first, because it is a design question rather than a bug to patch: a road
across a neighbour's district is either (a) the same trespass a building is, (b) allowed because a
network legitimately crosses a border with consent (`openBorders`, `openTo`) — in which case
Districts needs its own consent for the district as well as for the owner — or (c) allowed and the
building rule is the one that is wrong. §25 and `specs/plan.md` §2.5 describe (b) for borders and
say nothing about districts.

Then make it ONE question: `canConnectAcross` and `canBuildOn` both ask `ownershipPartitions(mode)`
and the district layer, instead of each carrying its own copy of a mode test.

**Tests first.** The rows in `test/build.test.js` flip from "road: OK" to whatever is decided, and
the matrix gains a district dimension. **Gate.** `room_soak` with two seats in Districts, once X2
can start one.

## X2a — The door asks which room (S) — **BUILT 2026-10-06**

*The headless half of slice 5.2, which is the half A125 allows. `shared/roomcode.js`: Crockford
base32, six characters, `I`/`L`/`O`/`U` out and the first three read back as `1`/`1`/`0`; the
caller owns the randomness, so the server passes `randomBytes(6)` and `shared/` stays generator-free.
A typed code is untrusted input — capped at 32 characters before it is walked, separators removed,
anything else `""` and never stripped. `createRoom({ code })` mints one when not told; `join`
refuses `BAD_CODE` for another room's code AND for none at all, normalising at the door rather than
only in the lobby; `WELCOME` names the room; the store keeps the code beside the save so a restart
is the same room. `REFUSAL.MALFORMED` is the eighth code, because `BAD_CODE` was also what a
message that is not a hello got — X1b's lying refusal one door along. `PROTOCOL_VERSION` 2 → 3: a
required field is a wire change. Gate `room_soak` green with three new rows, worst beat 11.35 ms of
20.*

**Two tests earned their keep by being planted.** The bad-input list could not tell a stripping
normaliser from a refusing one — every string in it had too few or too many alphabet characters —
so the discriminating cases (`"<ABCDEF>"`, `"!ABCDEF!"`, `"ABCDEF;--"`) were added and the plant
fires. And the alphabet's size is asserted by COUNTING: each of the 32 characters comes from
exactly 8 of the 256 byte values, which 31 would break silently.

## X2c — Hosting a room (M) — **BUILT 2026-10-07**

*`server/rooms.js`: a registry of rooms by code, one pump each, a cap of 64 refused as
`RATE_LIMIT`, and a five-minute reaper that leaves the process's own `keep` room alone. `C2S.CREATE`
is the one message that arrives with no room — the server makes one and the same socket joins it, so
the answer is that room's `WELCOME` and the client has one code path for hosting and joining. No
version bump: a message only a newer client sends is additive. A **Host a room** button beside
Start, and the host's address bar becomes `?join=<code>`, so the URL a host copies is the
invitation.*

**Three findings from the tests and one from the gate.** The reaper mixed `Date.now()` with its
injected clock (immortal or reaped at once); the reaper test's "busy" room had nobody in it because
the test's hello was refused and nothing read the result; `server/index.js` could no longer learn
the seat the door gave, since X2b lets a hello name none — it reads it off the `WELCOME`. And the
gate found what none of them could: `optionsFor` defaults to **`seats: 1`**, so a hosted room had
one seat and the first guest was refused `ROOM_FULL`. `hostOptions` takes `seatsForSize` — the
engine's own cap per map size, 48 → 4 up to 128 → 16 — rather than a new constant.

**Measured:** `room_smoke` runs five browsers now. The lobby hosts `CWWB8E` (not the server's own
room), the host takes seat 1, a guest types `cww-b8e` and is given seat 2, and all three are on one
hash with the clock stopped.

**Not in it:** the QR (Q5), ready, spectate, the host's controls (start, kick, speed as a `C2S`
message), hosting from a save, and joining a room that has started. The code is shown in the
address bar and nowhere else yet — the panel that should show it is X3b's roster.

## X2b — The join screen (M) — **BUILT 2026-10-07**

*A code field, a name and a Join button on the new-game screen, below the options because every
option there belongs to the city you START and none to one you JOIN. `client/lobby/join-model.js`
holds the decisions: the normalisation, the cap, and two refusals told apart (`needCode` vs
`badCode`). Strings in both catalogues, with the example code `ABC-123` in `SAME_IN_BOTH` because
it has to look like what the host is reading out.*

**The door picks the seat.** A player who typed a code cannot know which are free, so seat 0 — or
no seat — means "any" and the room gives out the lowest free one. That is what let the screen be a
code and a name rather than a seat-picking exercise, and it kept the roster in X3b where it belongs.

**`room_smoke` found the layer that undid it.** A third browser joining through the lobby came back
`seatTaken`: the transport was defaulting seat 0 to 1 before sending the hello. Two tests and the
server change had all passed; the end-to-end arm is what saw it. Now green — `zx7-cwk` typed into
the field joins `ZX7CWK` and is given **seat 3**, with a bad code refused on the lobby in words and
the screen still up.

**Not in it:** hosting (that is the registry and a create message — X2c), the QR, ready, spectate,
and the host's controls.

## X2 — The lobby (M) — slice 5.2 — **the join half is X2b; hosting is X2c**

**Goal.** Four people configure and start a room without a URL parameter.

**Do.** The new-game screen (N12) gains **Host a room** and **Join a room**: room creation with
the options record hashed into the initial state, a human-typeable join code and its QR (Q5),
the seed preview and regenerate (the diorama, already built), seats and names, ready, spectate,
host controls (start, kick, **speed as a `C2S` message — the tick count rides the frame, so speed
is the room's and never the state's**), **hosting a room from a save**, and joining a room that
has started. Reads `lateJoin` and
`privacy`. Every string in both catalogues; the join code field is the game's first text input,
so `a11y_smoke` and the sanitiser (`LIMITS.NAME_BYTES`) get it.

**Tests first.** `test/lobby-model.test.js`: the room's options and seed reproduce one region on
every client (the hash of the generated state); a full room refuses; a code is case- and
confusable-insensitive. **Gate.** `room_smoke` with four contexts: configure, ready, start, all on
one hash; `reach_smoke` and `ui_smoke` cover the two new screens.

**What X2a already did of that list (2026-10-06):** the code is case- and confusable-insensitive
(`test/roomcode.test.js`), and a full room refuses — with `SEAT_TAKEN` and `ROOM_FULL` told apart
since X1b (`test/room.test.js`). **What is left is the screen**, plus two things it implies and
X2a deliberately did not build: the client socket transport (X1's client half) and a **multi-room
registry** — one process still hosts one room, addressed by `roomId` for the store and by its code
at the door, and a lobby that creates rooms needs both a registry and a create message on the wire.
All of it is behind A125.

## X3a — Requests in the engine (L) — slice 5.3, the half the plan thought was built

**BUILT (slice-X3a, 2026-10-04; tests and omissions round the same day).** `engine/requests.js`:
five handlers, one record with two kinds,
a monthly pass for the clock and the quiet endings. `test/requests.test.js` (14 tests), the
permission matrix's request rows, A129's two-seat city-hall proof in `test/unlock.test.js`, the
two-player fixture extended to the request and its approval and re-pinned, and `room_soak` now
files nine requests over the wire and answers them from the owner's inbox. Save version 2 → 3 with
a migration, because a request gained a `kind`. Three things came out of it: **a bulldoze is free
at two of three difficulties** (Q155 — `idiv(1 × 90, 100)` is 0, which is how the money assertion
found it), **`toSave` aliased the live state** and now builds off `copyState`, and the omissions
option-scan **could not see `server/`**, so the X0 review's claim that `keepForDays` would leave
the unread list was wrong until the scan was widened. Found in the round after: **`C2S.PING` and `CMD_PING` were the same string** — a latency probe and
a camera gesture with one name on one wire, which nothing would have caught until somebody sent the
command type at the top level and got a `pong`. The probe is `C2S.LATENCY` now, `PROTOCOL_VERSION`
is **2** (a message name is the wire, and a rename is free only while nobody outside the repo speaks
it), and `test/protocol.test.js` pins the two namespaces as disjoint. Also: X3a's three events are
invisible to the player, which is correct until X3b builds the inbox and is now *declared* in
`test/omissions.test.js`'s event census rather than merely true.

What is NOT built, deliberately:
`setRequestPolicy` (5.4, X4's regency). §25.4's **derelict override** was not built here either —
a neighbour approving the demolition of a ruin against its owner's wishes needs a clock the
building record does not have (`builtTick` is when it went up, not when it was abandoned), and
inventing one is a hashed field in five places and a re-pin of every fixture — and that is exactly
what **X3c did on 2026-10-05**, including the five places and the three re-pins.

**Goal.** A demolition request is state, a command and a hash.

**Do.** Handlers for `requestDemolition`, `resolveRequest`, `withdrawRequest`, `reportNuisance`
and `ping`, in `engine/requests.js`, registered like every other: a request is a record in
`state.requests` (id, from, to, target, reason, tick, status), resolved by the owner or by their
standing policy, expiring after `requestExpiryMonths`, moot when its target burns down; an
approved one executes the bulldoze and moves the compensation between treasuries in one
transaction. `ping` writes nothing hashed and is refused by the reducer as a no-op with `OK` — it
is a frame for the other clients' cameras. The hashed-field list changes in both places; the
permission matrix gains a row per command per relation per mode; `copyState` deep-copies the
records; **the two-player fixture is extended to the request and its approval it was always
described as pinning, and re-pinned through `/fixture-repin` with that reason.** The deputy
answers by policy (X4 builds the policy command; here it approves nothing).

**Tests first.** `test/requests.test.js`; the matrix; the fixture. **Gate.** the `sim` set
(`disaster_soak` with requests in play); `room_soak` issues requests between its two clients —
scripted, not deputies, for the reason the gate's own header gives.

**Measured at X3a.** `room_soak` five years: 124 commands accepted and **none refused**, 9 requests
filed and 9 approved over the wire, one hash on all three machines with the clock stopped, worst
beat 11.63 ms. Two of those numbers are new instruments rather than new behaviour, and both found
something: the gate used to count the commands it **sent** (on seed 1003 one seat's rows are water,
so a whole seat built nothing for five years while the gate reported a busy city), and it used to
compare the three hashes **while the pump was still beating**, which read one client a frame behind
and called it a divergence. It now reads the room's own result code for every command, and stops
the clock before comparing.

## X3b — Ownership in play, on the screen (L) — slice 5.3 — **two pieces built 2026-10-07**

**Built: the territory overlay's control (Q61).** A row in the overlay rail, last and deliberately
not in `OVERLAYS` — it is not a band overlay, it colours BUILDINGS by owner. `game.js` turns the
name into `draw({ territory: true })` with the band overlay off, from one exported name so the two
cannot disagree. `client/ui/territory-model.js` holds §16's other half: a legend that NAMES each
seat beside its swatch, in seat order, with the colour read from `PLAYER_COLOURS`, nature excluded,
and a nameless seat falling back to `Mayor <n>`. `room_smoke` drives it (open `#rail-overlays`
first — the rail is a drawer and its buttons are in the DOM while it is shut) and checks the row
count against the ROOM's own player list.

*Still open in the overlay's gate line:* **a picture of two seats' buildings in two colours.**
`reports/smoke-X3b-territory.png` shows the control and the legend; the room is three months old and
has no buildings, so the map shows nothing coloured — a city with nothing to show makes a green
picture of a right overlay (V7's wash). It needs a played multi-seat city.

**Built: the request that outlives its owner.** This item inherited "either move it when ownership
moves or resolve it `moot`" from X3c, with a fixture re-pin priced in. Neither was needed: `moot` is
what the code has always done through `anythingToRemove`'s owner check, and it is the right answer —
the offer was made to somebody who no longer owns the ground. `specs/plan.md` §25.3's promise that
it "transfers to the new owner with the clock reset" is corrected, and `test/requests.test.js` makes
the behaviour a decision rather than a side effect. No hashed field, no re-pin.

**Built 2026-10-07: `resolvedBy`, and the inbox.** The agreed-vs-forced question was decided with
the inbox's words in front of it, exactly as the item said: a resolved request now records the seat
that ANSWERED it, which is the only thing that tells an owner's approval from a neighbour's derelict
override. Four places and a `SAVE_VERSION` 5 → 6 migration; `two_player.json` re-pinned, 5 of 13
hashes from the `requestDemolition` step onward, the other two fixtures untouched.
`client/ui/inbox-model.js` decides the rows, the sentences and the actions, `hud.js` draws a drawer
that is absent in singleplayer rather than empty, and the rail carries the waiting count — which is
why the three `request*` events stay out of the alert list and the event census now says so as a
decision. `room_smoke` runs the item's own gate line end to end: direct path `notOwner`, request
filed, row drawn in words, **Agree clicked in the panel**, ground cleared on the other client, owner
paid 19 938 → 19 978.

**Also already built, found by reading rather than assumed:** undo refused once somebody else owns
the ground (A123) — `engine/build-commands.js`'s `undoLast`, pinned at `test/build.test.js:213`.

**Built 2026-10-08: the hand that files one.** The door is the refusal — a demolish on somebody
else's ground is answered `notOwner` and the game offers to ask, with the owner named. No new tool.
`client/ui/ask-model.js` says only what the dialog needs (who owns it, how much of it is theirs, and
which of two sentences the tile count wants); the rule stays in the reducer. The panel is built only
in a room, like the inbox drawer — `reach_smoke` reported its five controls as unreachable in
singleplayer, which is ruling 029 working. `room_smoke` drives it through the HAND now, with
`play_smoke`'s `tilePixel`: a command posted through the seam never reaches `onResult`, so the first
cut waited for a panel nothing had opened.

**And the lifecycle did not take the building down until 2026-11-16 (G6).** `approveRequest` runs
its own `begin`/`bulldozeInto`/`commit`, and `bulldozeInto` cleared networks, zoning, forest and
ruins — never a building. So the owner agreed, the requester paid the bill AND the offer, the roads
and the zoning went, and **the building stayed**: the one thing this whole lifecycle exists to do.
Every row above is about the request and the money, which is why none of them saw it; the derelict
override looked right because a ruin is a tile flag whose building record is already gone. The fix
is in `workitems-rules.md` as G6 — one exported `dropRazed` called by both commit paths — and
`test/requests.test.js` now asks the question in the lifecycle's own words: *an approved request
takes the BUILDING down, not just the ground under it*.

**Built 2026-10-08: reports and pings — all five mute commands are reachable.** A nuisance report
is the ask panel's other button, with the offer dropped whatever was typed. A ping carries one of
**seven** canned messages from a closed list (`PING_MESSAGES` in `engine/requests.js`), sent from
the inspector — already open on the tile — and received as an alert that is a button the camera
follows. `test/omissions.test.js`'s no-control list is down to `leave` and `setStatus`, both X4's.

*Three defects the gate found:* another seat's events were **dropped on the floor**
(`sim.onChange` returned on anything that was not a `CMD_TICK`, which is right in singleplayer and
wrong in a room); the inbox **rebuilt its rows on every pushed frame**, so the Agree button was
detached under the cursor 47 times and no hand could have pressed it either; and the alert list had
the same fragility, which had never mattered while every row was text.

**Built 2026-10-08: the inspector says whose.** `inspect()` has carried `owner` since it was
written and nothing ever showed it. The row is first, and absent in a city with one seat — a row
with one possible answer is noise. A building's owner wins over the ground's.

**Built 2026-10-08: standing answers.** `player.requestPolicy` was a dead field in hashed state
and `CMD_SET_REQUEST_POLICY` a constant with no handler — two halves of one missing feature. Three
closed policies (`manual`, `approve`, `decline`), set from the inbox, applied by the monthly pass,
with `approveRequest` shared by the command and the pass so there is one copy of "bulldoze, bill,
pay". A policy that cannot be honoured leaves the request exactly as it was, and a standing
"approve" acknowledges a nuisance rather than demolishing for it. No era moved and no fixture
re-pinned. **This list had it filed as slice 5.4 and the item was right** — the policy is set by a
player here and only USED by the deputy, which is X4's regency.

**The activity feed, decided 2026-10-08 — it already exists, under another name.** The item asked
for one when the alert list could not show another seat's events at all: `sim.onChange` dropped
everything that did not arrive on a tick, so every event any other player produced went nowhere
(found and fixed with the pings). With that fixed, the alert list IS the feed — it carries other
seats' requests, resolutions, builds and pings, each with a severity, and a ping row is a button
that takes the camera there.

What a separate feed would add is **persistence**: alerts expire after `LIFETIME` (288 ticks, two
sim-years) and are capped, so a player who was away misses what happened. That is a real thing to
want and it is **X4's**, not this item's — it is the same question as "what did the deputy do while
I was gone", and answering it in two places would be two histories that can disagree. Filed there
rather than built here.

**Built 2026-10-08: chat, and the item is finished.** Deliberately **not a command** — it never
reaches the reducer, so a line cannot desync a city and a client that misses one has not diverged.
`server/chat.js` sanitises with the same helper a request title goes through, caps in bytes, and has
its own rate budget (four lines a second against twenty commands) so talking and building do not
share a purse. `chatEnabled` is off by default and the panel is **absent** when it is, not empty.
The panel renders `textContent` and never markup, which the gate checks by saying `<b>not bold</b>`
and looking for the element. (Was: standing policies (`CMD_SET_REQUEST_POLICY`, which
`test/omissions.test.js` lists as slice 5.4); nuisance reports and pings; the activity feed; chat; and
per-seat attribution in the inspector — all but the first two of which are now built.)

## X3b — the item as written, slice 5.3

**Goal.** Nothing you did not build is yours to destroy, and the way to ask is on the screen.

**Do.** The territory overlay gets its control at last (Q61 — the baked half has honoured it
since V7): a button, an i18n key, colour and pattern and label per seat (never colour alone). The
request inbox; `REQUEST_DEMOLITION` end to end with compensation; standing policies
(`CMD_SET_REQUEST_POLICY`); nuisance reports; pings that jump the camera; an activity feed; names
and reasons sanitised; chat behind `chatEnabled` and `freeTextReasons`. `requestExpiryMonths` is
read. Per-seat gates, ranks and city halls (T2, T5) shown as whose they are in the inspector.
Undo in a room: yours, refused once somebody else owns the ground (A123) — the toast says why.

**Found in X3c (two).** `specs/plan.md` promises that a request whose land changes hands
"transfers to the new owner with the clock reset"; `request.to` is written at filing and never
moves, so today it sits in the former owner's inbox and the new owner never sees it. Either move it
when ownership moves or resolve it `moot` — and `request.to` is hashed state, so whichever it is
costs a fixture re-pin.

The inbox also has to be able to tell a demolition the owner **agreed** to from one
cleared over their head on the derelict rule: both end as `requestResolved` with status `APPROVED`
and the only difference in state is that `request.from === request.to`'s answerer was the requester.
Either the event says so (`forced`, which re-pins every fixture that holds a resolution) or the
inbox derives it from the record; decide it with the inbox's words in front of you, and also decide
what the OWNER is told, because being outvoted silently is the grief move in the other direction.
`derelictYears` is read now; `absenceYears` and `abandonYears` are X4's.

**Tests first.** The permission matrix gains the multi-seat rows it has only had at the reducer;
`test/requests.test.js`: a request whose target burns down resolves as moot. **Gate.** `room_smoke`
multi-client acceptance: request → approve → the demolition executes and is paid for; the direct
path is refused with `NOT_OWNER`; the overlay shows two seats in two patterns at night
(`a11y_smoke`'s contrast row).

**Needs first:** W6's second half. See "what has changed", 1.

## X4a — A seat you left is yours for a while (S) — **BUILT 2026-10-07**

*X4's first sentence, and a safety hole open since X1a: every WELCOME has carried a token and
**nothing has ever checked one**, so `leave` freed the seat and a player whose connection dropped
lost their city to whoever typed the code next. `leave` holds the seat with its token now; `join`
lets it go only to a hello carrying that token, and after two minutes to anybody. Refused as
`SEAT_TAKEN` rather than with a reason of its own — a refusal that said "held" would tell a stranger
how long to wait. X2b's any-free-seat door skips a held seat, which is the same hole through the
door the slice before it opened. A seat somebody is SITTING in is still `SEAT_TAKEN` even with the
right token. The clock is an argument, as the pump's is.*

**The page remembers**, per TAB — two tabs are two players — and offers the token only for the room
it belongs to. Storage reads and writes are wrapped: a tab that cannot remember still plays, and the
test plants a storage that throws from both methods.

**Interaction:** a room is reaped after five minutes empty and a seat is held for two, so a held
seat always outlives its hold before its room can go. The numbers are the right way round by a
factor of two.

**Built 2026-10-08: the roster, and the last two mute commands.** `CMD_LEAVE` and
`CMD_SET_STATUS` had handlers since Wave 0 and no control; their events were declared invisible
"pending the roster". A rail drawer lists every seat with its colour, name and one of four words —
playing, away, run by the deputy, gone — built from `state.players` rather than from `S2C.ROSTER`,
because seat, name and status are hashed state already on every client and a second source for one
fact is two that can disagree. Live connection state is the only thing the panel cannot read off
the city, and that belongs with regency; the wire census says so now instead of calling the message
a gap. **`test/omissions.test.js`'s no-control list is empty.**

**Built 2026-10-08: regency.** The room hands a seat nobody has come back to to a deputy by
issuing `CMD_SET_STATUS` — the server decides and says so as a command, so the status is hashed
state every client applies in order, no second clock lives in the engine and no fixture moved. Two
clocks, deliberately different: `heldForMs` keeps a seat its owner's, `regencyAfterMs` hands the
city over. The deputy runs on the server and **its commands ride the frame**, replayed everywhere in
order; the deputy record stays out of state. `deputy.sink` carries the command as well as the
outcome now, and every command of a turn is reported rather than the first — a turn is often several
and the server had applied them all. Gate: **`room_churn`**, status 0 → 2 → 0 with 0 divergences
over 5,586 frames.

*Still owed by regency:* answering requests by the standing policy. The policy is set and the
monthly pass applies it (X3b), which covers a regent seat too — but the deputy does not yet CHOOSE
one, so a seat handed over keeps whatever its player left.

**Built 2026-10-08: the abandonment sweep.** A seat in regency for `abandonYears` city years is
given up and its ground goes to the commons — the city stands, only the owner byte changes. It reads
the REGENCY rather than `lastSeenTick` alone, because an active player's clock is old the moment
they stop typing. Two clocks for two facts: a person's absence is wall time (X4b), a city standing
unclaimed is city years. That pairing is also why `absenceYears` stays unread — superseded by a
decision, not forgotten.

**Built 2026-10-08: a room nobody is in does not play.** The pump beats and the city stands still —
reversible and free to undo, which is why it happens at once where the reaper waits five minutes. A
regency counts as somebody, so a seat handed to a deputy does not freeze under it. Three tests went
red and all three were right to: two beat rooms with nobody in them, and the third mixed clocks
(`leave(seat, 0)` against a `Date.now()` beat), so `rooms.beat` forwards `at` now.

**Built 2026-10-08: spectators.** A watcher takes no seat (so a full room is watchable), gets no
token (nothing to come back to), receives every frame, and **does not keep the room awake** —
watching is not playing. Three guards in three places: the door welcomes a `spectate` hello before
the seat arithmetic, `submit` refuses seat 0 so a later caller cannot route around the door, and
`server/index.js` gates everything after the handshake on having a seat. The toolbar and build bar
are **not built at all** for a watcher — absent rather than inert (ruling 029) — while everything
that reads the city stays: the gate counts 15 overlays and 0 tool buttons. `?watch=1` beside
`?join=`, and a **Just watch** button beside Join in the lobby.

**Still to build in X4:**
spectators and a room that ticks at 1× when every seat is in regency. ~~Hibernating when empty~~
was X4d's standstill and X4f's disk, and ~~`splitRule`/`mutualAid`/`disasterAid`~~ were **era 31**
(X4g) — all 2026-10-09. ~~A history
that outlives the alert list~~ was X4h, 2026-10-09.

## X4 — Drop-in and absence (L) — slice 5.4

**Goal.** Leaving is safe, coming back is easy, and a city nobody is watching is still there.

**Do.** Leave and rejoin by seat token inside a grace window; **regency** — the deputy runs an
absent seat on the server under the doctrine the player set and answers demolition requests by
their standing policy (`absenceYears`); the abandonment sweep (`abandonYears`) and the derelict
rule (built in X3c — what is left here is the deputy ANSWERING a request by a standing policy, and
the absent seat's own ruins ageing while nobody is watching); spectators (tokenless, no commands); a room where every seat is in regency
ticks at 1× and an empty one hibernates to disk. `splitRule`, `mutualAid` and `disasterAid` are
read where income, coverage and repair are shared (A19/A20's answers are the rules).

**Tests first.** `test/regency.test.js`: an absent seat's city neither collapses nor is destroyed
over forty years; a returning player finds treasury and land as the rules say. **Gate.**
`room_soak` in churn mode: seats join and leave at random ticks for forty city years, no
divergence, no orphaned land, with the deputy on the server only.

## ~~X8 — The three region rules have no control (S)~~ — found 2026-10-12, **built 2026-10-13**

**What the sweep found by being re-run.** D11's 200-game re-run of the region sweep tripped its own
inert-arm check: `null` and `split-equal` came back **byte-identical on both configurations** —
3,905 residents and §6,181,849 each — because `defaultOptions` reads anything that is not
`separate` as a split and anything that is not `population` as equal, so the arm was the null arm
spelled out. Fixing the arm (it measures `treasury: "separate"` now, which nothing had ever
measured) led to the larger question: **who chooses any of this?**

**Nobody.** `splitRule`, `mutualAid`, `disasterAid` and `treasury` are read by the reducer — which
is why they left `test/omissions.test.js`'s unread-options list in X4g — and `client/lobby/`
mentions none of them. `hostOptions(choices)` builds a `CREATE` from the lobby's own rows, so a
host cannot pick a money rule, cannot turn mutual aid off, and cannot turn disaster aid on. Era 31
measured three rules a player has no way to ask for: *the no-control list is empty*, one layer
along — the engine obeys an option and no screen offers it.

**Do.** Three rows in the new-game screen's **Shared city** block, visible only when seats > 1:
the money rule (equal / by residents / separate), mutual aid (on / off), disaster aid (off / on).
Strings in both catalogues, and the defaults are what `defaultOptions` already says so a host who
touches nothing gets the city era 31 measured.

**Tests first.** `test/omissions.test.js` gains the other half of the options census — *every
option the reducer reads is either on a screen or on a list that says why not* — which is the test
that would have caught this at X4g. `test/lobby-model.test.js`: the three rows round-trip through
`hostOptions`. `room_smoke`: a room hosted with the money rule set to `separate` reaches the seats
as `separate` (the option crosses the wire and the city plays it).

**Size.** S, and it is the half of X4g that makes the other half reachable. Before V5 if the
evening is meant to try a money rule; after it otherwise — the defaults are the measured ones.

**Built 2026-10-13.** A "Playing together" block that says when it applies, because the rules are
identities at one seat. The money rule is one question with three answers — `sets: ["treasury",
"splitRule"]` is how the census sees a row that decides a field that is not its own name — and the
four entries left `NO_LOBBY_ROW`. `room_smoke` presses the rows, hosts, and reads the ROOM's
options off the server, because a screen that collected three choices and sent none would look the
same from the lobby's end. Three gate findings came with it: `room` went over budget and split into
`room` (browsers) and `wire` (the scripted soaks), two gates were counting the lobby's rows against
a literal 5, and the choice strip that is right for chips hangs a sentence off the edge of a
phone.

## The fastengine audit (2026-11-12) — a second client reading this server

*`~/GIT/fastengine` builds native Linux and Windows clients against this server
**unchanged**, so a browser and a native player share one room. Porting City
Grid's client through every milestone made it read the server the way nobody
here had: as a stranger. The write-up is
`~/GIT/fastengine/specs/handoff/citygrid.md` — **CG1–CG51, CG60–CG78, CG90–CG94,
each with `file:line`, how it was confirmed and a suggested fix** — and it is the
item list; this section is the order and the status, not a copy of it. The native
client copies each defect so the two clients stay identical and follows the fix
once it lands (CLAUDE.md 10).*

**Fixed 2026-11-12, as `slice-CG2-CG3`** — both reproduced against a running
server by the ally's own script before anything was written, and the same script
is what shows them gone:

| | What it was | What it is |
|---|---|---|
| **CG2** (P1) | `actor` came off the wire, so seat 2 sent `{type:'setTax', actor:1}` and the frame recorded it as **seat 1's**, result `ok`; a socket could send `tick`, `join`, `leave` and `setStatus`; `hello.at` set the clock a hold is measured against; tokens were `seat-<counter>-<ms % 1e6>`; a seat past `options.seats` was admitted | the actor is the seat that sent it; `SEAT_COMMANDS` is the allowlist and the room's own hand is `issue`, which nothing under `server/` reaches; the clock is `createRoom({ now })`; tokens are 16 random bytes; a seat past the cap is `ROOM_FULL` |
| | **and the item was half wrong about two of them** (`421fa30`, the same day): `leave` and `setStatus` are **a seat's**, not the room's — the roster's away/back button and Leave the room. Refusing them broke the away button and `room_smoke` is what caught it, after `wire` had been green on the same tree. They are safe to accept because the actor is forced to the sender. `test/room-security.test.js` derives the allowlist's lower bound from the client's own source now, so the next narrowing fails in the suite | the split is `tick` and `join`; everything else is a seat's |
| **CG3** (P1) | `GET /%E0%A4%A` threw `URIError` out of `decodeURIComponent`, uncaught — **the process exited with every room in it**, on one request anybody can send | a 400, with five shapes of malformed escape in `test/static.test.js` |

~~**Next, and it is a slice of its own: CG1 — undo is shared across rooms**~~ — **built
2026-11-14**, and the write-up is below. As filed (P1,
desync). `engine/build-commands.js:22`'s `var LAST = {}` is a module global, so
all 64 rooms in a process share it: an undo in room B replayed room A's road in
room B. It is also lost on a restart, a resync and a late join, so a seat that
rejoined disagrees with the room about what undo does — a desync for browser
clients too. The fix is **hashed state**: the last action per seat, in the state,
which is the five places CLAUDE.md names (`copyState`, both hash functions, the
save migration with a `SAVE_VERSION` bump, the snapshot projection) plus a
fixture re-pin through `/fixture-repin`. Not bundled with the security fixes
because it moves the hash and they do not. **Accept when** two rooms in one
process are independent and a seat that resyncs and then undoes agrees with the
room's hash.

**The P2s, as the ally ranked them** — each one a line here and a page there:
~~CG4~~ (**built 2026-11-14**: two caps — a save's and a
command's — and the door picks by whether the socket has a seat; the item's 640 KB
is 565 KB at this era and 1,022 KB at sixteen seats); ~~CG5~~ (**built 2026-11-14**: compared every sim-month, with a
ten-second floor under the resync it asks for); ~~CG6~~ (**built 2026-11-14**: the room is handed on when the host's hold expires, `host` rides every frame, and the HUD is rebuilt for it — the client half was the one that could have shipped half-fixed); ~~CG7's two
live halves~~ (**built 2026-11-13**: the forwarded address is nginx's appended
entry, and a room's size is clamped at the registry's door — the repo root and
the `resync` throttle are what is left of the item); ~~CG8~~ (**built 2026-11-15**:
`NATIVE_DOWNLOADS`, a listing and a resumable stream from the shared handler, and
one quiet line on the lobby); ~~CG25~~ (**built 2026-11-14**: a reload names no seat, so the
room matches the token against its held ones); ~~CG29~~ (**built 2026-11-15**:
every frame's events reach the page, a refused post's included); ~~CG47~~
(**built 2026-11-15**: one key-naming rule for the card and the help sheet); ~~CG65~~ (**built 2026-11-15**: one call of the
sanitiser is the same as two, and it had no test of its own); ~~CG66~~ (**built 2026-11-14**: no load in a room,
and the transport refuses a second `init` rather than shutting its own door).

**CG95–CG100, the menus** (handed over 2026-11-13, from native shots at 1280×720 and 800×480 beside
the browser's own — *"the shot pairs agree to within glyph anti-aliasing"*, so they are ours and
confirmed by two renderings). ~~**CG95**~~ is **built**: the rail had no overflow rule, and it took
a ROOM to see — singleplayer's rail is seven buttons ending at 423 px of a 480 px window, a room's
is nine and **Settings sat at 522**. It scrolls now, the way the phone's row does one media query
down. ~~**CG96**~~ (the inbox, history, roster, chat and photo panels had no CSS rule at all, so
they were Chromium's grey defaults) is **built 2026-11-14**: one rule set in `.drawer-close`'s
shape, the retro skin's own selector list extended with the five, and `reach_smoke` asking whether
every visible HUD button has the page's font and a corner radius — twice, once in singleplayer and
once with a room's panels open, because that is where the five live. The shots said two things the
item did not: the roster read "Mayor 1playing", and the first fix ellipsised my own seat to "M…".
~~**CG97**~~ is **built 2026-11-14** — measured first (33,792 px² at 1280×720), the card moved out
of the cluster's column, and `reach_smoke` gained *no panel is drawn on top of another*, which the
old covered-CONTROL check could never have seen. It then found a second overlap in the other corner
(the rail over the minimap, 17,367 px²), fixed the same way: one value published by the page, two
readers. ~~**CG98**~~ and ~~**CG99**~~ are **built 2026-11-14**: both explicit themes declare their
`color-scheme` (the item named dark-on-light; light-on-dark is the same bug) and the books row wraps
in the drawer — 310 px in a 286 px block, which took four readings to measure and is written up in
the dev-log as *a check that measures the wrong box is a check that passes*. The same round caught a
phone regression CG97 had shipped: the explicit `--cluster-width` turned the phone's one-button
compass into 52% of the screen. ~~**CG100**~~ is **built 2026-11-14**, and it closes the review:
Settings is four groups (Look, Play, Sound, Language) and all three dialogs take two columns where
there is width for two — 1,304 → 817 px of content for settings, 1,287 → 831 for help, and
**1,684 → 979 for statistics, which the item never named and which was the worst of the three**.
Two things only a measurement says: `max-width` does nothing to a `<dialog>` (it is
`width: fit-content`, and a shrink-to-fit multi-column box uses ONE column — the panel stayed 553 px
wide until the rule said `width`), and the bar cannot be a percentage, because no CSS shows 60% of
thirty help rows in a 480 px window. The gate asserts *a dialog that has to scroll uses the window
first* and prints the percentages at both sizes.

**CG101–CG102, the keyboard** (handed over 2026-11-13). ~~**CG101**~~ is **built**: the camera keys
asked `event.target !== canvas`, and nothing is focused at load, so the arrows, `PageUp`, `PageDown`
and `Home` — four keys `help-model.js` advertises — did nothing until the city was clicked, and
clicking any HUD button turned them off again. `client/input/focus.js` asks ruling 028's real
question instead (does the focus OWN the arrows: a toolbar, a listbox, a menu), and it is pure of
the DOM so `test/input.test.js` drives it. **CG102** is open: Enter and Space do nothing on a
focused cluster button.

**And the instrument's own gap, which is why neither could be seen here.** `reach_smoke` — the gate
whose whole claim is that every control can be reached — **ran at 1280×800 and nowhere else**: the
phone row is `play_smoke`'s 390×844, tall and narrow, and `a11y_smoke`'s 640×400 context is a shoot
page rather than the HUD. It drives a short window now (every control inside it once its container
has scrolled, the camera keys before anything is clicked, and a room's rail at 800×480), and the
first version of that check **reported three toolbar buttons as off the right edge** — a row a
player scrolls. Scroll first, then judge, which the walk above it had said for a year.

**Six of the P3/P4 tail are built anyway**, because each was one function and
each was something a player meets every session — or, in CG64's case, something
a LISTENER meets: ~~**CG67**~~ and ~~**CG68**~~
(2026-11-14 and 2026-11-15, the slot's name and the autosave that took the
city), ~~**CG28**~~ (2026-11-15, the money's trend arrow went flat at the first
mouse move) and ~~**CG63**~~ (2026-11-15, **undo took back the last area build**
— a zone painted beside a road left the road as the one undoable action, so
Ctrl+Z kept the zone and removed the street). CG63 is the only one of the four
that moved hashed state: zoning and dezoning keep their undo record now, a
placement CLEARS it, and undoing a placement is filed as **CG63b** with its cost
named — and paid two days later with CG63c, which needed the same bump, so the
two shipped as one slice at `SAVE_VERSION` 10. ~~**CG64**~~ followed
(2026-11-17): one call, one change, on both seams.

**The rest** ( CG42–CG46, CG48–CG51, CG60–CG62,
CG69–CG78, CG91–CG94) are P3/P4: renderer details, HUD styling, the alerts,
statistics wording, sound, photo mode, lamps, the pixel outline and toon tint,
and rain. **CG90 is in `workitems-world.md`** — it is the renderer's and it is
confirmed.

## The release gate — Multiplayer MVP

Eight players build one Shared City region together across a session that spans a disconnect and
a reconnect, with requests resolved both ways (`plan-v1.md`). Run as `room_soak` with eight
deputy clients and as one real evening with real people — the second is Kjell's, like the
singleplayer playtest was.

## Order

**Everything in this lane is built.** X2d's last rows landed on 2026-10-09, X6 and X7 with them,
and X8 on 2026-10-13. In the order it happened:

~~X0~~ → ~~X1's room half~~ → ~~X1b~~ → ~~X3a~~ → ~~X3c~~ → ~~X3d~~ → ~~X2a~~ → ~~X1c~~ →
~~X1d~~ → ~~X2b~~ → ~~X2c~~ → ~~X3b~~ → ~~X4a~~ → ~~X4b~~ → ~~X4c~~ → ~~X4d~~ → ~~X4e~~ →
~~X5~~ (the review fixes, and two reds `all` found that the review had not) → ~~X4h~~ →
~~X4i~~ (a deletion, riding X4h's migration) → ~~X4f~~ → ~~X4g~~ (**era 31**, measured on a new
four-seat sweep).

**And it is all in the history now.** The whole lane was uncommitted on 2026-10-08 — seventy-one
files, two days, thirty dev-log entries behind `1f13ee7`. Twenty-two commits, one per slice in the
order the entries were written; `dev-log.md`, "The two days, committed", says how the lines were
attributed and what a reconstructed history cannot claim.

A125 held everything player-facing behind Kjell's singleplayer playtest and **A131 lifted it on
2026-10-07**. Ruling 003 did not move: singleplayer still opens no socket and `offline_smoke` still
asserts it.

### What a reader can do with it today

Host a room from the new-game screen, send somebody the address bar, have them join by typing the
code or watch without taking a seat. Build, ask a neighbour to clear their ground or report a
nuisance, answer from an inbox or set a standing answer and let the month do it, point at a tile
with one of seven phrases, chat if the room has it on, see who is in the room and say you are away.
Leave, and the city keeps going: the seat is yours for two minutes, then a deputy plays it, then
after `abandonYears` the ground goes to the commons. The lobby's money and aid rows are rules now
(era 31): a split treasury can be divided by the residents each seat houses, mutual aid can be
withheld so a station stops at a neighbour's border, and emergency relief either reaches the seats
a disaster was on or the whole region. A room nobody is in stops playing, and five
minutes later it is written to the disk and dropped — type its code tomorrow and the door reads it
back, with the roads where you left them. Come back
an hour later with the page long closed and the **history** panel still says what happened while
you were away — who came and went, who was handed to a deputy, what was asked of you and how it
ended, and what the weather did. It is in the save and in the hash, so both browsers read the same
rows.

What it deliberately does not keep is what anybody BUILT. A regent deputy lays a hundred streets
in a year, and a log of them would be the city written twice: the city is already the record of
what was built, and it is on screen.

### What is left

**Nothing in this lane.** The table below is kept as the record of the last two items that were.

| | What | How it ended |
|---|---|---|
| ~~**X2d**~~ | The lobby's remaining rows | ~~the door's refusals in words~~ · ~~spectate as a lobby choice~~ (X4e) · ~~the host's speed~~ (2026-10-09: `C2S.SPEED`, the host is the first seat in, the guest gets no button) · ~~the host's kick~~ (2026-10-09, with the session-ended path nothing had) · ~~hosting from a save~~ (2026-10-09 — one line at the door, and it found a frame size that killed the server) · ~~the QR (Q5)~~ (2026-10-09: hand-rolled in `shared/qr.js`, byte mode at level M, verified by a decoder written from the spec plus the Reed-Solomon syndromes — and `reports/lobby-qr.png` for a real phone) · ~~ready~~ (2026-10-09: the roster IS the lobby before the clock runs, and `started` is room metadata like `speed`) · ~~joining a room that has started~~ (2026-10-09: `lateJoin: false` refuses a seat that has NEVER played, because a player whose train went into a tunnel is not a late joiner — `REFUSAL.ROOM_STARTED`, its own sentence) · ~~the treasury's redundant value~~ (A142, `SAVE_VERSION` 7 → 8). One unread option is left of its two: `privacy`, which cannot mean anything until there is a room list (v1.2). `lateJoin` got its mechanism on 2026-10-09 |
| ~~**X4i**~~ | ~~`absenceYears`, which X4b superseded~~ — **deleted 2026-10-09**, riding X4h's `SAVE_VERSION` 6 → 7 | A decision that lived in a test comment, which is nowhere: X4b built regency on a WALL clock (`regencyAfterMs`) because a person's absence is real time, not sim time, so `absenceYears` was not merely unread but **answered in the other direction**. It was never free — `options` is a hashed field and `OPTION_FIELDS` is its field list — which is why it waited for a migration rather than being its own slice |

Wave 6 (modes, seasons, scale to sixteen, operations) is not in this file and does not start until
the release gate above is met. W6's second half runs beside all of it — different files.

### What the gates say about this lane, 2026-10-08

`gates.mjs all` on the committed tree: **42 gates, 3,005 s of a 3,420 s budget.** Nothing in this
lane was red. The four that were: two the X4 review had predicted (`ui_smoke`, both X3b's), one a
constant tuned to a gate two eras ago (`lanes_dump`), one a berth search that ranked by water and
never asked the reducer (`harbour_shots`) — and a fifth that was **my own contention**, three
browser gates and a node suite running beside the gate run, which is M9's finding happening to the
person who wrote it down.

### The release gate, measured so far

**As of 2026-10-13.** `room_soak` plays five city years with two clients on one hash; `room_churn`
takes a seat away, gives it to a deputy and gives it back with **0 divergences over 5,586 frames**;
`room_smoke` drives **eight browsers** — one of them a 390×844 phone — through hosting, joining by
code and by QR, watching, the inbox, pings, chat, the roster, the money rule and the share sheet,
and `release` holds **eight scripted clients on one hash** (49 s; the browsers 79 s). The sets split
in X8's round: `room` is the browsers (167 s of 240), `wire` the scripted soaks (106 s of 180).

What the gate still asks for and nobody has done: the same two sets **against the deployed server**,
and **one real evening with real people**. Both are V5, and V5 is Kjell's, as the singleplayer
playtest was.
