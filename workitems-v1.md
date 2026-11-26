# v1.0, v1.1, v1.2 — the milestones

*Written 2026-10-09 from Kjell's P113: "help local ally come to a ready-to-play multiplayer version,
let's call it v1.0, and then we can gather all the remaining details and balance issue into v1.1
milestone and v1.2 if needed." This re-cuts `plan-v1.md`'s "What Version 1 is": the old Version 1
(sixteen seats for an hour, districts and rivals, a deploy with every room resumed) is now v1.1 and
v1.2; **v1.0 is the Multiplayer MVP, deployed, played once by people**. Every item here points at a
lane file for its tests and gates; this file owns only the definition of done and the order.*

**Status 2026-10-15 — v1.0 is code-complete. Two things are left, and the first one is Kjell's.**

| | What | Who | Where |
|---|---|---|---|
| ~~**M12b**~~ | ~~the ops directory in the box's shape~~ — **built 2026-10-15**: `site.conf` and `citygrid.nginx.conf` pass `box/nginx-site.sh`'s lint and render both forms, `DEPLOYING.md` steps 5–7 are the helpers' commands, and `game-ops` took it in at `ebaa43c`; one command is left there, `git apply citygrid/box-tests-draft-fixture.patch`, because the draft directory it removed was the box suite's own DRAFT fixture (`ops/HANDOVER-M12b.md`) | the ally | `workitems-mainline.md` |
| **V5** | one real evening on the deployed box: DNS, `DEPLOYING.md` steps 1–8, both gate sets against the deployed server, an hour with three or more people and a phone among them, notes into `playtest-notes.md` Part 4 | **Kjell** | the checklist below |
| **M7b** | the release: `RELEASE.md` re-measured, `git tag v1.0`, `main` fast-forwarded and **pushed** | the ally writes it, Kjell pushes | `workitems-mainline.md` |

Everything else in every lane is either built or deliberately in v1.1 — `dev_night` carries the
whole game, the suite is **2,155 tests green twice — on a clean worktree as well as here**, and
there are **seventeen gate sets** (`screens` split into the driven half and the played half at CG63b). The open
items per lane are listed in the status block at the top of each lane file; nothing open is in
v1.0's way. The tables below are kept as written: they are the record of how v1.0 was cut and what
each pass found.

## v1.0 — ready to play

**Definition of done.** Somebody with the address can open it on a phone or a desktop, host a
Shared City room, read the code to a friend across a table or a continent, build together for an
evening with up to the map's seat cap, lose a connection and come back to their seat, ask and
answer a demolition request, and find the room where they left it the next day. Singleplayer is
untouched: no socket, offline as an installed app.

**What is already true** (`workitems-multiplayer.md`, X0–X4h, eras 29–31): the room, the relay, the
door, the lobby's host and join, ownership on screen, requests both ways, regency, the abandonment
sweep, spectators, hibernation to disk, the history, the region's money and aid rules. `room_soak`,
`room_churn` and `room_smoke` (eight browsers, one of them a phone) are green. `main` is merged to `28b7800`.

**What v1.0 still needs**, in order:

| | Item | Where | Size |
|---|---|---|---|
| ~~V1~~ | ~~**The server you can run on a box**~~ — **built 2026-10-09**, bar running the steps on the box itself — plus the omissions below: an `Origin` check, `X-Forwarded-For` behind a trusted proxy, and `server/index.js` as the one server the smokes drive, **and the hibernated rooms' codes indexed at boot so `freeCode()` never hands one out (A143)** — `HOST` honoured (loopback by default when `NODE_ENV=production`), `PORT`, a data directory for rooms outside the repo, a systemd unit template with `MemoryMax` and `--max-old-space-size` a quarter under it, an nginx server block shipped HTTP-only with its own upgrade map, `tools/ssh-deploy.sh` reading a gitignored `deploy.env` (both **moved into the private ops repo on 2026-10-14**, where the script was re-cut from CarrierDominion's and the port corrected from a neighbour's 8133 to **8136**), and `DEPLOYING.md` — all adapted from `../Fireline/DEPLOYING.md` and `../CarrierDominion/DEPLOYING.md`, with the shared-box rules in `../Fireline/deploy-new-sibling-game-in-box-dos-and-donts.md` followed to the letter (claim a port, bind loopback, `ln … ; nginx -t \|\| rm …`). `/health` with the pump's jitter and the room count, because the unit's restart policy needs something to read | `workitems-mainline.md` **M12** | M |
| ~~V2~~ | ~~**The stale client is told to reload**~~ — **built 2026-10-09 as X6**, with the gate row in `room_smoke` (the path needs a real room to be refused by) and `?build=` as the lever that makes a client stale. `compatible()` refuses a build mismatch and the join screen has the words; the page must then actually update — `skipWaiting` on the explicit reload, never mid-room (plan §3.9) — and `update_smoke` proves a client on the old build is refused, reloads, and joins. Without this the first deploy after v1.0 desyncs every cached phone | `workitems-multiplayer.md` **X6** | S |
| ~~V3~~ | ~~**The lobby's last rows**~~ — **done 2026-10-09**: ~~ready~~, ~~joining a started room~~, ~~`lateJoin`~~ and ~~the treasury value~~ all built 2026-10-09; ~~**the QR**~~ built 2026-10-09 — **V3 is done**, bar a phone actually scanning `reports/lobby-qr.png` at V5: the join code as a QR (Q5, a hand-rolled encoder under `shared/`, no dependency), *ready* before the host starts, joining a room that has started, and `lateJoin` meaning something. `privacy` stays unread until a room list exists (v1.2); **and the treasury option loses its redundant `shared` value (A142)** — the lobby offers an equal split and a split by residents, an old save naming `shared` loads as `equal` | `workitems-multiplayer.md` **X2d** | S |
| ~~V4~~ | ~~**The release gate at eight**~~ — **built 2026-10-09** as two gates (`release` is the scripted eight, `room` holds eight browsers with a phone among them), and the room rows found three phone defects in one run; what is left is running both against the DEPLOYED server, which is V5's evening — plus a 390×844 context in `room_smoke` and a room row in `reach_smoke` and `a11y_smoke`, because no room has ever been seen on a phone: `room_soak` with eight scripted clients and `room_smoke` with eight browsers (or four, if the gate machine cannot hold eight, and the number written down), across a disconnect and a reconnect, requests resolved both ways — the gate `plan-v1.md` has named since August | `workitems-multiplayer.md` **X7** | S |
| V5 | **One real evening.** Kjell and at least three people, on the deployed server, for an hour: a notes file in `playtest-notes.md`'s shape, every refusal they hit, every "what is this", every hitch (A134's trigger for W6c is read here). This is the acceptance; nothing in a gate replaces it | **Kjell** | — |
| V6 | **The release**: `RELEASE.md` re-measured at the tag, `git tag v1.0`, `main` fast-forwarded and **pushed**, and the README leading with how to host a room | `workitems-mainline.md` **M7b** | S |

**Not in v1.0, on purpose:** W6c (A134 — held until V5 says the hitch is felt); Wave 6's modes,
districts and contracts; rivals and seasons; sixteen seats for an hour; the master index and the
room list; a phone performance card; every picture question in Q161–Q166.

## Omissions pass (2026-10-09, after P113) — checked against the code

- ~~**No `Origin` check on the socket.**~~ **Built in M12.** `server/index.js` caps connections per IP and payloads per
  message, and accepts a WebSocket from any page on the internet. On a public hostname that is a
  cross-site socket: a stranger's page can open a room in a visitor's browser. V1 adds the check
  (the page's own origin, or an allowlist from the environment) and refuses the rest at the door.
- ~~**Behind nginx every client is one IP.**~~ **Built in M12** (`TRUST_PROXY=1`, first entry of the chain, capped at 64 characters). The per-IP cap reads `remoteAddress`, which is the
  proxy's; eight players behind TLS are "one address with eight connections" and the ninth is
  refused. V1 reads `X-Forwarded-For` only when a trusted proxy is configured (`TRUST_PROXY=1`).
- ~~**Three smokes drive `tools/serve.mjs`, not the room server.**~~ **Built in M12**: `tools/serve.mjs` is DELETED rather than aliased, and unifying them found a live CSP bug in one run — the policy was computed from `index.html` and sent with every file, so `tools/shoot.html`'s own inline scripts were refused. It is per page now. `serve_smoke`, `reach_smoke` and
  `a11y_smoke` spawn the static server, so the real server's static path and CSP have never been
  under a gate — and plan §3.5 said "one server, not two". V1 makes `server/index.js` the one
  server (`tools/serve.mjs` becomes a thin alias or goes), and the three smokes spawn it.
- ~~**No room has ever been seen on a phone.**~~ **Built in X7** — and it found three defects in one run: the first-run card covers the rail, the advisor's text swallowed the press meant for it, and `max-height` with `overflow: visible` is a decoration. Originally: `room_smoke`'s five contexts are all 1280×800; the
  join screen, the inbox, the roster, the chat and the request panel have no phone row, and
  `reach_smoke` and `a11y_smoke` never open a room, so the room's panels have never been hit-tested
  or contrast-checked. V4 adds a 390×844 context to `room_smoke` and a room row to both sweeps.
- ~~**A resync is silent to the player.**~~ **Built in X6** — `CLIENT_KINDS` is the alert list's second source, because a resync is not an engine event and must not become one. Originally: `session.js` counts desyncs and asks the transport to
  resync; nothing on screen says "the room re-sent the city". A short status line, in both
  catalogues, in X6.
- ~~**`plan-v1.md`'s Wave 5 rows were unticked**~~ while the lane was built; ticked in this pass.
  ~~`specs/gamedesign.md` §34's as-built table has no multiplayer rows~~ — **ten were added the same
  day**, the multiplayer half of §25 and §26 as it was actually built — and ~~`playtest-notes.md`
  still opens with "Wave 5 has not been started"~~, which it no longer does: it opens with the two
  halves it has now, and **Part 4 is where V5's notes go**.
- **Checked and fine:** `wss:` follows the page's protocol (`session.js`); chat, names and reasons
  go through the reducer's sanitiser with `LIMITS`; the host-only speed is enforced on the server;
  the per-seat command rate is enforced; the stale-client reload path exists on `controllerchange`
  and only needs the refusal to trigger it (V2).

**Also in v1.0, from P114:** S22b (the sun stood further out) and S22c (the lit styles take the real
light) — two small world items that make S22 whole; they go after M12 and before X6, because the
evening should be played under the sun as it will ship.

## Review after X7, M11 and Q167 (2026-10-10) — P118

*Read on `dev_night` at `f401088`, the tree clean. On a clean checkout the suite is green twice;
the `room`, `release` and `quick` sets are below. **Everything since the last review is accepted**:
M12 (the box — config, an origin check, the proxy's address, `/healthz`, one static handler,
`DEPLOYING.md` with the first-time steps written as they will be run), S22b and S22c, X6, X2d's
last rows and the hand-rolled QR, X7 (eight scripted clients on one hash with a p99 of 16 ms
against the plan's 150; eight browsers with a phone among them), M11, the unplanned round and
Q167's one static handler under sixteen tools. The instrument findings are the best of the
batch: a gate that passes on zero subjects, a rule that cannot fire in the configuration an arm
measured, and a dead constant that fences dead imports.*

**Measured by the reviewer on a clean checkout of `f401088`:** suite green twice; `room` **262 s of 300**, 3 of 3 (room_smoke 157 — eight browsers with a phone among them — room_churn 58, room_soak 48); `release` **47 s of 180**, `room_eight` green. `quick` was green at 535 s of 600 on the previous checkout and was not re-run.

**V1 to V4 are built. What is left of v1.0 is one phone defect, one evening and one tag.**

- **K6 — the phone's first-run card** (`workitems-navigation.md`), found by looking at
  `reports/play-phone.png`: bare key names with no explanation and no touch row, clipped at the
  edge. It is the first thing a phone player sees at V5. Before V5. ~~**K6a built 2026-10-10**~~ —
  six gesture rows on a coarse pointer, the card one column wide on a phone and opening at its
  first row; K6c, K6b and K6d remain.
- ~~**Q169, the advisor's card cut mid-sentence on a phone**~~ — **built with K6a (A146)**. It was
  not a cap at all: a `top: 3.2rem` left over from an older layout moved the card's PAINT inside a
  column that clips, so 51 px of it were cut away. The card scrolls inside a cap bounded by the
  rail now, and `play_smoke` asserts both.
- ~~**Q170 — the sun's shadow is invisible**~~ (8% darker than the ground, by the gate's own
  number) — **answered A145** and scheduled as **S22d**, before V5. The item is in
  `workitems-world.md`, written on 2026-10-11: it had been named in the order since P120 with no
  entry in any lane, and so had **S8b**.

**Found on 2026-10-12, by re-running the region sweep (D11):**

- ~~**X8 — the three region rules have no control**~~ — **built 2026-10-13**: a "Playing
  together" block on the new-game screen, the money rule as one question with three answers, and
  `room_smoke` reading the hosted room's options off the server. The `room` set split in two on the
  way (`room` for browsers, `wire` for the scripted soaks).

**Found on 2026-10-11, after K6a–K6c** (the omissions sweep on those slices):

- ~~**The help sheet offered a phone three sections of keys**~~ — **fixed the same day.** The rail's
  Controls button opens `help.js`, the same table as the first-run card one layer along; a phone
  gets the gestures and not one `<kbd>` now. `lobby_smoke` had been ASSERTING the defect — it asked
  both viewports for four sections and the tool shortcuts — and asks each its own question now.
- ~~**The share half of Copy link was never driven**~~ — **gated the same day.** `navigator.share`
  is the path every phone at V5 takes and no gate machine has one; `room_smoke` installs it before
  the page loads and asserts the button hands it the invitation.
- ~~**K7 — a phone cannot load a save**~~ — **built 2026-10-12**: two rows, *Save to* and *Load
  from*, no modifier anywhere, and the gate that presses the buttons found that `save()` never
  refreshed the slot list either.
- ~~**K8 — thirty-one controls are smaller than `--touch`**~~ — **built 2026-10-12**: one
  `@media (pointer: coarse)` block at the end of the stylesheet; 79 controls, none under 44 px, and
  the chrome is still 30% of the screen.
- ~~**M13 — the import census cannot tell `path.join` from `Array#join`**~~ — **built 2026-10-11**:
  the lookbehind, the spread corrected for, six dead imports gone.
- ~~**M14 — `quick` is 560 s of 600**~~ — **built 2026-10-11**: three sets, each one a question —
  `quick` 114/180, `screens` 276/360, `access` 122/210.
- ~~**D10 — the street row is a percentile over 39 frames**~~ — **built 2026-10-12**: a thin row
  has no p95 at all now, and a walking row records where it walked.
- ~~**D11 — `reports/region-era31.md` predates the firing table**~~ — **done 2026-10-12**: the
  re-run found `split-equal` reading identically to `null`, and the arm now measures a separate
  treasury (101% spread against 2%). It raised **X8**.

**What the box looks like from outside, measured 2026-10-30** (read-only: `dig`, `curl`,
`openssl s_client` — nothing of ours is deployed yet):

- `citygrid.kjell.today` → **5.75.211.6**, the box, and **no AAAA record**, which `expand-cert.sh`
  would refuse an order for.
- `http://citygrid.kjell.today/` → **200, and the page is `<title>BOOMBRAWL</title>`**. That is the
  box's default vhost answering a name it does not know, and it is the measured reason `site.conf`
  verifies on our own title rather than on a status: a check that accepted a 200 would pass on a
  neighbour's page today.
- `https://citygrid.kjell.today/` → a TLS handshake that completes and **a certificate that does
  not list the name**: the shared lineage `multiciv.kjell.today-0001`, nine names, ours not among
  them. So steps 5 and 6 are untouched.
- **Neither of `nginx-site.sh`'s refusals fires in that state**, which is the thing worth knowing
  before 20:00: it reads `nginx -T`'s own `server_name` directives, and the default vhost answers
  our name without naming it, so `is_served` is false and there is no `sites-available/citygrid` to
  mistake for a TLS one. Step 5 will install.
- **One `game-ops` command comes first** and has not been run: `git apply
  citygrid/box-tests-draft-fixture.patch`. Its suite has been red since 2026-10-15 — re-checked
  2026-10-30, the patch still applies and still takes it to 314 + 138 green.

**V5, as a checklist for Kjell** (everything the ally cannot do):
0. The DNS record for `citygrid.kjell.today` pointing at the box, live before certbot runs. **Done
   — it resolves to the box and has no AAAA record** (checked 2026-10-15 and 2026-10-30).
1. `DEPLOYING.md` "First-time box setup", steps 1–8, run in order on the shared box — the port
   (claimed: 8136), the user and Node, `./ops/ssh-deploy.sh --bootstrap --first`, the loopback
   `/healthz`, then the three `game-ops/box/` commands (vhost, certificate, vhost again, written
   out in steps 5 and 6) and `box/check.sh --outside`, the neighbour sweep, the games index and the
   siblings' `NEIGHBOURS` once the name answers. **One `game-ops` commit comes first**: the box
   suite's fixture patch, which `ops/HANDOVER-M12b.md` spells out — the draft directory's removal
   is already in at `ebaa43c`.
2. `node tools/gates.mjs release --url https://citygrid.kjell.today` and `room --url …` once —
   **built as K6d on 2026-10-11** and measured against a hand-started server: eight clients on one
   hash in 49 s, eight browsers on one hash in 79 s. `room_soak` and `room_churn` print `n/a`
   there on purpose; they read the room inside the gate's own process.
3. Open the address on a phone, scan the QR from a second device, host a room, invite at least
   three people, play an hour at the map's seat cap, lose a connection on purpose and come back,
   file and answer a request both ways, leave the room overnight and open it the next day.
4. Notes into `playtest-notes.md`: every refusal, every "what is this", every hitch — A134's W6c
   trigger is read here — and the top of v1.1 is written from them.

Then **M7b**: the release page re-measured, `git tag v1.0`, `main` fast-forwarded and pushed.

## Omissions pass, second (2026-10-10, after P119) — the evening, rehearsed on paper

*Walked through V5's checklist as a host and as a guest on a phone, against the code and
`reports/hud-phone.png`, before anybody does it for real.*

- ~~**A host cannot copy the invitation.**~~ — **built 2026-10-10 as K6b.** `navigator.share` where
  it exists and the clipboard otherwise, beside the code in the lobby and on the started roster;
  `room_smoke` opens what was copied in a second browser and lands in the room. → K6.
- ~~**The phone's rail wraps to two rows**~~ — **built 2026-10-10 as K6c.** 94 px of a 44 px
  button before, 44 after, with a conditional fade at the edge a button is cut off at; `room_smoke`'s
  phone client measures the nine-button case. Icons are still an art decision and v1.1's. → K6.
- ~~**The deployed half of V4 cannot be run as written.**~~ — **built 2026-10-11 as K6d.**
  `gates.mjs release --url https://…` and `room --url …`, measured against a hand-started server:
  eight clients on one hash in 49 s, eight browsers on one hash in 79 s, and the gates that read
  the room inside this process print `n/a` rather than passing. → K6, done.
- **The DNS record is step zero.** `DEPLOYING.md` assumes `citygrid.kjell.today` resolves; nothing
  says who creates the record or that certbot's challenge needs it live first. → V5's checklist.
- **Checked and fine:** the join screen and roster strings exist in both catalogues (the parity
  test); `ALLOWED_ORIGINS` is documented with the exact-match rule; the release set's scripted
  eight and the room set's eight browsers are two gates on purpose.

## Omissions pass, third (2026-10-14, after P122) — the box, read beside `game-ops/`

*Thirty-one commits since P120 reviewed; everything accepted. **Measured by the reviewer on a clean
worktree of `3247e46`:** `quick` 139 s of 180, `screens` 283 s of 360, `access` 131 s of 210, all
green; the suite 2,141 of 2,156 with one failure (below) and 14 skips. Then the first deploy rehearsed on paper against the private ops repo, for the single
player's installed app and the room alike.*

- **The ops directory is not in the box's shape, and steps 5–7 are the hand-run steps the box
  retired.** `game-ops/box/nginx-site.sh` and `expand-cert.sh` are how every sibling gets its
  vhost and its name on the shared certificate; they want `<game>.nginx.conf` with exactly one
  `listen 80;` and a `site.conf` with a marker only this game serves. `ops/` has `nginx.conf` with
  two `listen` lines and no `site.conf`, and `DEPLOYING.md` step 6 runs `certbot certonly`, which
  writes no 443 block — **the site would have stayed HTTP-only for ever**, which is the finding. The
  second half of the sentence as first written — "with an origin allowlist that only admits `https`"
  — was **measured and is wrong** (M12b's sweep): our vhost forwards `Host $host`, so behind nginx
  the Host IS the public name and `originAllowed`'s same-host rule admits an `http://` origin on our
  own name whatever the allowlist says. A room between steps 5 and 6 works; the site simply never
  reaches TLS. `test/server-config.test.js` pins it. → **M12b**, **built 2026-10-15**.
- **Two directories for one game in `game-ops/`.** `CityGrid/` is the 2026-09-27 draft for the
  static game, still marked `DRAFT`; `citygrid/` is live and the symlink's target; the README's
  mapping names the first. → M12b hands Kjell the `git rm`, **and the patch the box suite needs beside it**: that
  draft directory is the suite's DRAFT and `CSP_FROM` fixture, so removing it alone turns
  `game-ops/test.sh` red and retires the CSP-hash render path. `ops/box-tests-draft-fixture.patch`
  gives the suite a synthetic draft game instead; 314 + 138 green in a copy.
- ~~**`tools/.probe8.mjs` is a committed scratch probe**~~ (S22d's shadow-rig reader). → M12b, deleted.
- **A clean checkout's suite is red by one test.** `dev-questions.md` is untracked (it is Kjell's
  file), and `test/docs.test.js`'s count check reads it unconditionally: on the reviewer's worktree
  of `3247e46` the suite is 2,141 of 2,156 with that one failure and 14 skips. The release
  claims "green twice" from a tree that has the file. → M12b, **done**: it skips the way
  `deploy.test.js` skips without `ops/`, and a clean worktree now runs 2,155 with 17 skips and no
  failures.
- **Checked and fine, for the single player:** every one of the 220 precache entries is under a
  directory the deploy's rsync allowlist carries (`client`, `data`, `engine`, `shared`, `vendor`,
  `worker`, `index.html`, `manifest.webmanifest`); `sw.js` and every file are served `no-cache`
  and `/healthz` `no-store`, so an installed phone revalidates and X6's reload path has something
  to find; the manifest's `scope` and `start_url` are `./`; the service worker registers with the
  precache version and the page works without it.
- **Checked and fine, for the room:** the unit binds loopback under `NODE_ENV=production`, caps
  memory with the heap a quarter under, keeps rooms in `/var/lib/citygrid` with `ProtectSystem=strict`
  and that one path writable, sets `TRUST_PROXY=1` behind nginx's `X-Forwarded-For` and
  `ALLOWED_ORIGINS=https://citygrid.kjell.today` exactly as a browser sends it; the vhost carries
  the upgrade under our own map name; 8136 is claimed in the port ledger with 8137 the next free;
  the deploy script checks DNS before it touches anything, compares the box's build hash with the
  one it just made, and matches the public check on that build rather than on `ok`;
  `test/deploy.test.js` is 11 green on the machine that has `ops/`.

## v1.1 — the remaining details and the balance

**The top of this list is written on the night of V5.** Below it, everything open in every lane,
gathered into one table so nothing has to be found by reading ten files. Cheapest first within each
group; sizes as the lane files have them. **Re-checked 2026-10-14** against each lane's status
block: no row below has been built since it was written, and the three rows marked *(new)* were
noticed in the rounds after 2026-10-10.

| Group | Item | Lane | Size |
|---|---|---|---|
| **Kjell's looks** | Q157/A135 the deputy's spacing, re-read with the evening's notes | behaviour | — |
| **The world** | S19b a station faces its track | world | S |
| | *(new)* the compare sheet's terrace row, re-shot now S23 draws terraces — and `terrace-as-it-was` dropped after one more sheet | world (S8) | XS |
| | S18's shore line | world | XS |
| | S20's subject counts in the picture gates | world | S |
| | S15b the lit response · S15c the road is the largest colour | world | M + M |
| | S14 the embankment (now the wall's job; close or re-scope) | world | S |
| | S11's remaining half: `hilly` as a playable map, the walk green on it | world | M |
| | what is left of D8b — the picture tools still build quest-free cities | measurement | S |
| **Behaviour** | B15 count B14's refusals | behaviour | S |
| | B6's rain (the overcast hour is built; the rain itself is not) | behaviour | M |
| | a single purse if the evening wants a common pot (A142) | multiplayer | M, hashed |
| **The stall** | W6c the graph that is not rebuilt — only if V5 felt the hitch (A134) | worker | L |
| **Modes** (Wave 6.1) | `data/modes.json`, district claiming, the commons band, open borders, supply contracts, shared civic projects, the multi-seat demand allocation | new lane | L |
| **Rivals** (Wave 6.2) | per-seat scoring and per-seat rank (A129), season markers, the recap | new lane | L |
| **The audit** | ~~*(new 2026-11-12)* **fastengine's CG1**~~ — **built 2026-11-14**: the undo record is one per seat in hashed state (`SAVE_VERSION` 9, fixtures re-pinned), so an undo in one room can no longer replay another room's road and a resync or a late join agrees with the room about what undo does. CG2 and CG3 were fixed the same day; the rest of the record's rules followed in **CG63** | multiplayer | — |
| | *(new 2026-11-12)* the audit's P2s — ~~CG4~~, ~~CG5~~, ~~CG6~~, ~~CG25~~, ~~CG65~~, ~~CG66~~, ~~CG67~~, ~~CG68~~ and ~~CG7's three live halves~~ are **built** (two message caps instead of one; the room's hash compared every sim-month; a host who leaves replaced when their hold expires; a reload matched to its held seat by token; a sanitiser that is idempotent, so a city's own name stops breaking its own save; no load in a room, because the city is the room's; one slot-naming rule; an autosave clock that belongs to the session). **Open:** CG7's served root alone — every other P1 and P2 of the audit is built | multiplayer | M–L |
| | ~~*(new 2026-11-13)* **CG95** and **CG101**~~ — **both built 2026-11-13** with the short-window pass in `reach_smoke` that neither could be seen without | multiplayer / navigation | — |
| | ~~*(new 2026-11-13)* **CG102**~~ — **built 2026-11-14**: `keydown`/`keyup` hold and release on the cluster, `blur` releases | navigation | — |
| | ~~*(new 2026-11-13)* CG96–CG100~~ — **all built 2026-11-14**, and the menu review is closed: five panels given a rule set, the cluster moved out of the aside's column, `color-scheme` on both explicit themes, the books row wrapped, Settings grouped into four blocks and all three dialogs laid out in the width the window gives them. `reach_smoke` gained four questions it had never asked — no panel over another, nothing hanging out of its panel, every control styled, and **it now opens a dialog at all** | navigation | — |
| | ~~*(new 2026-11-12)* **S24/CG90**~~ — **built 2026-11-15**: all six quads of `box()` reversed, and `test/solid.test.js` holds the law the comment claimed (every face points away from the form's own centre). Measured in pictures: 0 pixels changed in the aerial and the reference sheet, **14,939 / 17,620 / 17,148** of 921,600 in the three street-level frames | world | — |
| | ~~*(new 2026-11-15)* **the shop fascias read washed out**~~ — **built 2026-11-15, and it was not the material**: `floorBand` is 0.1 m proud and 0.18 m deep, the fascia was 0.06 m proud with its top hard-coded at `groundTop - 0.1`, so eight centimetres of every shop sign — its ascenders — sat inside the shelf above it. Invisible while the boxes were wound inside out, because the shelf's near face was culled. `fasciaQuad` lives beside `floorBand` now and takes its top from it; `test/signs.test.js` holds the law | world | — |
| | ~~*(new 2026-11-11)* **CG63**~~ — **built 2026-11-15**: zoning and dezoning keep the undo record they already computed and threw away, so Ctrl+Z after a zone takes back the zone instead of the road built before it; a placement CLEARS the record, because the rewind writes tile layers and the building is pushed outside the transaction. `state.undo` moves, so the fixtures re-pinned (era 31, no event drift) and the build hash moves with it. `play_smoke` drives the pair in four configurations | multiplayer | — |
| | ~~*(new 2026-11-15)* **CG63b — undo a building placement**~~ — **built 2026-11-17** with CG63c, one `SAVE_VERSION` bump (10) for both: the record carries the building's id and the values it wrote. Undoing a DEMOLITION stays refused — a level, a condition, an occupancy and an age that are gone — and that asymmetry is written down — the record would have to carry a building id, which is a new field on a hashed nested record: its `copy…` helper, `writeState`, a **`SAVE_VERSION` bump** and a fixture re-pin (CLAUDE.md's four places). Today a placement drops the seat's record and Undo answers *Nothing to take back*, which is honest but is not what the button promises. Worth doing with CG63c, below | multiplayer | — |
| | ~~*(new 2026-11-15)* **CG63c — a record can go stale without its owner acting**~~ — **built 2026-11-17**: `values` on the record, compared on the last write to each tile and layer, and refused as `RESULT.CHANGED` with words of its own. Driven end to end through the request lifecycle — seat 2 pays to have seat 1's road removed, and seat 1's undo no longer refunds it — a fire, another seat's approved demolition or a disaster can change the tiles an undo record names, and `undoLast` only checks who OWNS them, so the rewind can write back values nothing wrote and refund a build the city no longer has. The guard wants the values the action WROTE in the record (same cost as CG63b, so one slice) | multiplayer | — |
| | ~~*(new 2026-11-15)* **CG1b — the engine kept two values between calls**~~ — **built 2026-11-15**: CG63's sweep asked CG1's question of the whole of `engine/` and found `deputy.js` holding the tile the last utility went on and a water-body cache keyed on the tick and the width, which two rooms of one size in one process share. `placeUtility` answers the tile; `findSpotFor` derives the bodies per search. The guard is the deliverable: `test/subset.test.js` refuses any module-level `var` in `engine/` written after its declaration, against an allowlist of seven tables with a reason each. Decision-neutral, proved by the soak run on both versions — three cities, forty years, identical hashes, in two cities that do reach a harbour | multiplayer | — |
| | ~~*(new 2026-11-16)* **G6 — the bulldozer could not remove a building**~~ — **built 2026-11-16**: `NEEDS_BULLDOZE` said "clear it first" from slice 1.3 and the bulldozer cleared everything but a building, answering `ok` with `tiles 0` and a `built` event; an approved demolition request did the same, so the X3 lifecycle never took a neighbour's building down. A structure now comes down whole, priced per footprint tile, permission-checked on every tile of it. No era: the deputy only ever bulldozes ruins, and the soak hashes are identical | rules | — |
| | ~~*(new 2026-11-16)* **G7 — the deputy's one-shot tallies**~~ — **built 2026-11-17 as era 32** (demanding-64 +4.6% population at p25 and +6.9% treasury; the no-disasters arm moves too, because fire is not a disaster option; null arm byte-identical) — `stations`, `marinas` and `terminals` are counters nothing decrements, so a station or harbour that burns down, decays or is bulldozed is never rebuilt, and `hubX/hubY` can point at a demolished plant. Derived from `state.buildings` the way `alreadyHas` does, and `hubX`/`hubY` removed with them (dead since G2). The four-seat `region-era31.md` is void under era 32; its re-measure (2,000 games, an hour) is the row below | rules | — |
| | ~~*(new 2026-11-07)* **CG11, CG12, CG13**~~ — **all built 2026-11-19**: the baker kept one matrix by reference (one pole per chunk of street), `trim` ignored its second distance (a kerb cut at a seam, road patches seven times their length), and the coping searched for a copy with `indexOf` and found −1 (the wall had no top). Measured in pictures: 1,126 px on the wall shot, 5,589 on the street corner. `client/world/retaining.js` is a native-mirror path | world | — |
| | ~~*(new 2026-11-07)* **CG14, CG15, CG16**~~ — **all built 2026-11-19**: trains, boats and planes culled on one axis (`bounds.z0` is `undefined`); every ferry sat ten seconds at its dock on the first frame (`dt` is 0 and `at <= 0` is the arrival test); and the ladder dropped the one street chunk it promises to keep. **Two are in `client/life/`, a native-mirror path** | world | — |
| | ~~*(new 2026-11-19)* **the lever nobody pulled**~~ — **built 2026-11-19 as M18d**: of seventeen URL levers, sixteen are driven by some gate and **`?debug=1` by none** — and `main.js` awaits `runDebugChecks()` inside `boot()`, so a throw there stops the city opening. `serve_smoke` pulls it and asserts the report: the city boots, **the hash is stable**, nothing on screen is an untranslated key | measurement | — |
| | ~~*(new 2026-11-09)* **CG17, CG18**~~ — **both built 2026-11-20**: a tool change ABANDONS the stroke instead of ending it (Escape built the road it was cancelling, and did it twice over), and a watcher cannot pick up a tool, so the post that nothing answers is never made. The CG18 gate row passed against the unfixed client until the canvas had focus — **a row that cannot fail is worse than no row** | multiplayer | — |
| | ~~*(new 2026-11-18)* **the quiet-box budget pass**~~ — **done 2026-11-20** at load average 5.9, after three days in which every set reading was taken beside a sibling's build: `quick` 154/240, `hands` 118/210, `screens` 193/300, `access` 148/360, `room` 155/360, `shots` **304/390 against 662 under load**. Nothing restated — every set is inside its budget quiet, which is what the contended numbers could not say. `embankment_shots` 31.7 s against 98 is the contention in one number | measurement | — |
| | ~~*(new 2026-11-09)* **CG19, CG20**~~ — **both built 2026-11-20**: there was no diagonal pan by keyboard at all (four arrows, one hold entry, keyed by the button id) and the wheel gave a trackpad a full notch per event — ten small deltas measured **×3.106** against a notch's ×1.120 | multiplayer | — |
| | ~~*(new 2026-11-20)* **the pinch has no gate**~~ — **closed 2026-11-20**: `test/input.test.js` covered the centroid maths from the start and nothing had ever sent two touches to the page. Three rows in `play_smoke`'s touch arms (spread 28→8, pinch 8→19.7, a lift that moves 0.00 tiles), and writing them found two gate defects: the block borrowed the camera 600 lines upstream of a row that needed pavement, and the street-leaving wheel was landing on `#bands` because the street HUD covers the middle of the canvas on a phone | measurement | — |
| | ~~*(new 2026-11-20)* **a resize has no gate**~~ — **closed 2026-11-20**: `game.js` has answered `resize` with `fit()` and `renderer.resize` since the renderer landed and nothing had ever driven it, because every gate picks a viewport and keeps it. Four rows in `ui_smoke`'s phone block turn 390×844 into 844×390; planting the defect (no listener) reddens the backing-store and aspect rows and leaves the other two green, which is on the record | measurement | — |
| | ~~*(new 2026-11-20)* **the blur has no gate**~~ — **closed 2026-11-20**: nothing had ever taken the focus away mid-hold, and CG19 had just made `onBlur`'s `cameraHold.clear()` load-bearing (a handler that deleted by id would have been left behind). Planted: the camera pans 2.996 tiles after the blur. The four environment handlers are now all driven | measurement | — |
| | ~~*(new 2026-11-21)* **two tools had no quote at all**~~ — **closed 2026-11-21**, found by running CG21's own lesson over the tool table: a building's ghost was green on a neighbour's land, over a road, on a locked definition and on a slope past `maxPlinth`, and dezone showed neither price nor refusal although it costs 2 a tile. `buildingPlan` + `priceBuilding`, `dezoneInto` + `priceDezone`, and one `hoverBuilding` in the client with the reason in the readout | rules | — |
| | ~~*(new 2026-11-10)* **CG22–CG24**~~ — **done 2026-11-21**: the build popover wraps (18 of 28 buildings were past the right edge at 1280 px), closes on Escape and on an outside press, and the camera cluster steps aside with the rail; CG24 was already fixed and is now watched | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG26, CG27**~~ — **done 2026-11-21**: a reaped room and a shutdown say `roomClosed` to every seat and watcher (nothing had ever sent it), and the chat log is no longer a numbered list. The REFUSAL reachability census is the instrument that was missing | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG30–CG32, CG49**~~ — **done 2026-11-22**: six disaster alerts had no jump button because the model read `z` and the engine writes `y`; two warnings shared one sentence; the status line never cleared; and a skin cancelled high contrast, which the accessibility gate could not see because it drove contrast and skins one at a time | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG34, CG37, CG40, CG41**~~ — **done 2026-11-22**: the stale-redraw family. Hand-written redraw signatures left out the place and the months left; the inspector card never redrew at all; and a tap on a house read `building.res` | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG33**~~ — **done 2026-11-23**: a showing overlay's wash followed the geometry rather than the city, so a month of traffic and pollution left it at the last build's answer | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG35, CG36**~~ — **done 2026-11-23**: the tax thumb no longer fights the hand and posts once per value; the books line was already fixed. The row cost five runs and four of them were my own instruments — a toggle that closed the drawer, a drag that moved nothing, keys the worker outran | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG39**~~ — **done 2026-11-23**: a refused request vanished silently; the panel waits for the answer now, and `RESULT.INBOX_FULL` replaces a "slow down" that could not be acted on | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG42, CG43**~~ — **done 2026-11-23**: the camera's keys and buttons go through one door, so ruling 042 §1 holds by construction; two old rows were passing on the buttons' wrong behaviour | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG50, CG51**~~ — **done 2026-11-24**: letting go of a look-drag walked the player away, and coming up from the street left the city camera at ground height with a free yaw | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG45, CG46**~~ — **done 2026-11-24**: a three-month-old city was told about twelve months, and a city that grew from nobody to 1,400 residents was told it was steady | multiplayer | — |
| | ~~*(new 2026-11-10)* **CG48, CG60–CG62**~~ — **done 2026-11-24**: the audit's P3/P4 tail is empty. A dark bold bullet, a sound setting that needed a second click to take effect, a drone that never started in a paused city, and a comment that had been losing an argument to a test since V8 | multiplayer | — |
| | ~~*(new 2026-11-11)* **CG71, CG72, CG74**~~ — **done 2026-11-24**: the photo mode's message had nowhere to appear, its file was named after nothing, and its look-drag inspected a tile (that one fell out of CG50) | multiplayer | — |
| | ~~*(new 2026-11-11)* **CG69, CG70, CG73**~~ — **done 2026-11-24**: photo mode's three broken promises — the view you came from (24.5 tiles away), the pad's own label, and "the shot they had" (694.6 tiles up) | multiplayer | — |
| | ~~*(new 2026-11-11)* **CG75–CG78**~~ — **done 2026-11-24**: the night's two defects and the two post passes' arithmetic. The outline was darkening 86.8% of every pixel-style frame | world | — |
| | ~~*(new 2026-11-11)* **CG91–CG94**~~ — **done 2026-11-25**, and with it **the fastengine audit's whole P3/P4 tail**. The rain did not fall, had none where a walker looks, arrived in one frame and leaned nowhere | world | — |
| | ~~*(new 2026-11-17)* **the four-seat era re-measure**~~ — **done 2026-11-26**: `reports/region-era32.md`, 2,000 games in fifty minutes at load average 1.2. The era's claim holds at four seats; `no-mutual-aid` moves most on both configurations (+4.4% and +3.2% population) because with aid off a seat depends on its own stations. Fairness unchanged, 200 of 200 alive in every arm | measurement | — |
| | ~~*(the row's own reasoning, kept)*~~ **the four-seat era re-measure** — ~~`reports/region-era31.md` is void under era 32 (G7 changes what every deputy rebuilds, and the region sweep plays four of them). It is 200 games × 5 arms × 2 configurations — about an hour — so it is a scheduled run rather than a slice's gate; the 10-game `region` gate is green on era 32. Worth doing beside the next multiplayer era rather than alone~~ — **and it was done alone, 2026-11-26**, because the box went quiet and `region-era31.md` had been the one number in the project known to be wrong | measurement | done |
| | ~~*(new 2026-11-11)* **CG64**~~ — **built 2026-11-17**: one call, one change on both seams. The sweep on it gave the page a `?paused=1` lever, because `worker_smoke` compares its two arms tick for tick and a pause from inside the page is one tick late — 201 vs 202 on a loaded box, 200 and 200 with the lever | multiplayer | — |
| | ~~*(new 2026-11-07)* **CG9**~~ — **built 2026-11-18**: a soft refusal names the post it is about, so the refused command stops waiting for ever. The gate for it had to be written — nothing drove the rate limit over a real wire — and writing it found `room_smoke` **red since CG47's card shipped three days earlier**, because `room` is not in the set a slice runs | multiplayer | — |
| | ~~*(new 2026-11-18)* **a browser gate nobody runs goes stale in silence**~~ — **built 2026-11-18 as M16**: `tools/lib/firstrun.mjs` is the one implementation (`cardOff(context)` before the load, `dismissCard(page)` after it), **42 inline copies across 14 gates** are gone, and two guards in `test/tools.test.js` hold both directions — no gate inlines the dismissal, and no gate that clicks forgets it. The `sim-gate` skill now says to run `room` after a HUD slice. The speed-up it bought exposed a seat race (`closeClient` leaves the room; the gate's server holds a seat for 15 s, not two minutes), and `room` is 148 s against 328. It was red for three days and five slices because the card swallowed its clicks and `room` is not in the set a slice runs; the shared helper is the fix, and `room`'s cadence is now a line in the skill rather than a budget question | measurement | — |
| | *(new 2026-11-17)* **`MODE_FORBIDDEN` is a refusal nothing can give** — declared in slice 1.3, worded in both catalogues, listed in `specs/plan.md` beside the seven that work, and produced by **no code path for the life of the project**. It is Wave 6.1's, waiting for `claimSector`, `openBorder`, `mutualAid`, `offerContract` and `resolveContract` — five command constants with no handler. Allowlisted with that reason in `test/i18n.test.js`'s new reachability census, so it is a stated gap rather than an invisible one; the item is the MODES lane, not the code | new lane | L |
| | ~~*(new 2026-11-15)* **the autosave on visibility loss**~~ — **built 2026-11-19 as CG68b**: a hidden tab writes the autosave when anything has happened since the last one, and **never claims the slot from another city** — the first cut had a fresh city taking a 400-tick autosave after seven ticks, which `save_smoke` caught as CG68 re-opened at the door. `visibilitychange`, not `pagehide`: no browser waits for an async IndexedDB write on unload — `specs/plan.md` §2.7 has claimed it for the life of the project and there is **no `visibilitychange` listener in the client at all** (found while fixing CG68, which made the first autosave of a session wait a game year — so the tab that is closed inside that year is exactly the case this would cover). The plan was corrected to describe what is built; this is the item | saves | S |
| | ~~*(new 2026-11-07)* **CG10**~~ — **built 2026-11-18**: an errand with no route was searched 64 times a frame for an answer that cannot change. Saturated 96: **7.654 → 0.104 ms mean**, identical fleet. The threshold in `lanes_dump` fails the old code, which is how a tripwire earns its number. **A native-mirror path (`client/life/`)**, so it is named in the commit | multiplayer / world | — |
| | ~~*(new 2026-11-18)* **M17 — two more preconditions copied into every gate**~~ — **built 2026-11-19**: `tools/lib/browser.mjs` (renamed from `firstrun.mjs`) holds the launcher, the wait and the card; four guards hold the four shapes. The rewrite's own cost was ten dead imports and a TDZ collision `node --check` cannot see — "wait for the city" is **35 copies across 14 files**, and `chromium.launch` has **20 sites in four shapes**, five of them without the SwiftShader flags the other fourteen pin. Measured first: both launches get the same rasteriser on this box, so it is an inconsistency rather than a defect — one `tools/lib/` launcher and one `started(page)` beside `dismissCard` | measurement | S |
| | ~~*(new 2026-11-19)* **M18 — the controls nobody ever pressed**~~ — **built 2026-11-19**: a census of all 99 controls on the page against every gate's source found **the five funding dials never turned**, six camera buttons that were the untested mirrors of six tested ones, the hand latch, slot 3, and the **Avenue tool never dragged by a hand**. All covered; the census is kept as a tool (it needs a human read) and named in the `review-round` skill | measurement | — |
| | ~~*(new 2026-11-19)* **the census has only seen a singleplayer page**~~ — **built 2026-11-19 as M18b**: `--room` hosts and joins one, 113 controls, and two gaps behind the fourteen a room adds — **two of the three standing answers never pressed** and `#ask-cancel` never pressed at all. The census also learned the attribute-selector form, so it stopped reporting the dials M18 had just covered — `control_census.mjs` opens `index.html` and enumerates 99 controls; **a ROOM adds the roster, the inbox, chat, kick, ready, start, the away button and the ask panel**, and none of those were in the 99. `room_smoke` drives many of them, but "many" is what the census exists to replace with a number. One run with `?join=` beside a real room, same rules | measurement | S |
| **The instruments** | *(new 2026-10-15)* **M15** — City Grid's `ssh-deploy.sh` has no test suite, where the sibling's has 138 checks and its own mutations; everything past the first connection is asserted from source text | mainline | M |
| | *(new)* the gate-set budgets after X8 split `room` from `wire` — `room` was at 97% before it, and every new browser row eats `quick`, `screens` and `access` | measurement | S |
| | *(new)* `a-gate-run-is-exclusive` as a rule the runner enforces rather than a lesson: a set measured beside another reads 10–30% high | measurement | S |
| **Hardware** | D2 a phone card · D3 the tier retune · D5's rest · F3 the film | measurement, film | needs a phone |

## v1.2 — scale and operations, if needed

- **Scale** (Wave 6.3): sixteen seats on 128×128 for an hour with hashes identical and jitter p99
  under 150 ms (eight measured 16 ms at X7); clock degradation under load; checkpointing with log
  truncation; `profile_run` and `host_probe`; plan §3.8's remaining rows measured.
- **Operations** (Wave 6.4): backups and room restore proven by a kill and a restart with every
  live room resumed; `/metrics` beyond `/healthz`; the master index and the server browser, and
  `privacy` with it (the one unread option left).
- **Whatever v1.1's evening ranked below the line.**

## Order

~~V1 → V2 → V3 → V4~~ built 2026-10-09. ~~K6 (a → c → b → d)~~ 2026-10-10/11, ~~S22d~~ and ~~S8b~~
2026-10-11, ~~K7~~ and ~~K8~~ 2026-10-12, ~~X8~~ and ~~S23~~ and ~~S22e~~ 2026-10-13. **What is left
is V5 (Kjell) → M7b**, and then v1.1 from the evening's notes.

~~**M12b**~~ went before V5, as the review after P122 asked — **built 2026-10-15**. P120 (2026-10-10) answered Q168–Q170 as recommended, which is what put S22d and S8b ahead of the
evening; P121's round (2026-10-13) answered Q171 as **A148 — keep the soft rig**, and the ladder
that would price a harder light is in `sun_shots` rather than in a scratch script. **There are no
open questions.**
