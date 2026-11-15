# Deploying City Grid to a box (M12)

One Node process serves the client over HTTP and the rooms over a WebSocket.
No build step, no database, one runtime dependency (`ws`).

This playbook is adapted from `../Fireline/DEPLOYING.md` and
`../CarrierDominion/DEPLOYING.md`, and it follows
`../Fireline/deploy-new-sibling-game-in-box-dos-and-donts.md` — every rule in
that file was paid for in real breakage on the shared host, and the
one-sentence version is: **the box is a neighbourhood. Every global thing you
touch — nginx, certbot, ports, disk, RAM — is shared, so make each change
self-testing and self-rolling-back, one change at a time.**

## What the server is

`node server/index.js` — the page, `/ws`, and `/healthz`. It is the **only**
server: `run.sh` starts it, and so do `serve_smoke`, `reach_smoke` and
`a11y_smoke`. There used to be a second static server for development, and
that is how `serve_smoke` came to exist at all: eight gates passed while
`./run.sh` was broken, because the server a player used sent a
Content-Security-Policy the others did not.

The static half is `server/static.js` — the type table, the per-page policy and
the handler — and since Q167 every browser tool calls it too. They do not share
the PROCESS, because a picture harness needs no pump and no rooms, but a file
served to a gate now carries the headers it carries to a player. Nothing in
`tools/` serves this tree its own way, and `test/tools.test.js` keeps it that
way.

## Configuration

Everything comes from the environment, and `server/config.js` owns the defaults
and the reasons. `argv[2]` still sets the port, because `./run.sh 8200` is in
every document.

| Variable | Default | What it decides |
|---|---|---|
| `NODE_ENV` | *(unset)* | `production` turns the loopback default on. The unit sets it; nothing else in the game reads it |
| `PORT` | `8123` | The port. Claim one in the box's hosting document first, one per game |
| `HOST` | `0.0.0.0`, or `127.0.0.1` under `NODE_ENV=production` | The bind address. **Loopback on a shared box**: a `0.0.0.0` bind exposes the raw port through the firewall and bypasses TLS entirely |
| `ROOMS_DIR` | `rooms` | Where hibernated rooms live. Point it **outside** the deployed tree so an allowlist rsync can neither skip them nor carry them |
| `KEEP_FOR_DAYS` | `30` | How long a room nobody came back to is kept before `prune` takes it |
| `MAX_SOCKETS_PER_IP` | `16` | How many sockets one address may hold open. It was a literal **8** until K6d — exactly the number of players the release gate claims — so eight people behind one NAT were one short of a room. The default is the room's own seat cap (`LIMITS.SEATS_MAX`), which is the real limit on how many clients a city can hold; set it lower on a box that wants it tighter |
| `TRUST_PROXY` | off | Read `X-Forwarded-For` for the per-address connection cap — **the entry nginx appended, which is the last one** (CG7, 2026-11-13); the entries before it are whatever the client typed, and reading the first handed the cap to anybody who can set a header. Behind nginx every socket's address is `127.0.0.1`, so without it the cap counts the internet as one client — and believed unconditionally it is a limit anybody can type their way around. Set it **only** where a proxy really sets the header |
| `ALLOWED_ORIGINS` | *(empty)* | Comma-separated origins that may open a socket, exactly as a browser sends them. The browser's same-origin policy does **not** apply to `new WebSocket(...)`, so without this a page the player merely visits can open a socket into their room |
| `NATIVE_DOWNLOADS` | *(empty)* | Where the native client's builds are, for the link on the lobby (CG8). A folder — absolute, or relative to the repository — or a `file://` URL, and this process serves them under `/native/` so a **tunnelled disk reaches a player without the files being copied anywhere public**; or an `http(s)://` URL, linked as it stands. The folder is read on every request, so a disk that mounts after the server started still counts and one that goes away makes the link disappear. Only files named `citygrid…` are offered, because the family's `package.sh` writes every game's zips into one shared `dist/` |

A socket with **no** `Origin` is always allowed: `room_soak`, `room_smoke`'s
`ws` clients and any script are originless, and a non-browser client cannot be
tricked by a web page.

## `/healthz`

`/healthz` and `/health` are the same handler. `/healthz` is the box-wide
convention — one path a monitoring sweep hits across every port on the machine.

```json
{ "ok": true, "build": "43879f3c6729", "uptimeSeconds": 412, "rssMb": 83,
  "rooms": 2, "seats": 5,
  "jitter": { "p50Ms": 100, "p99Ms": 102, "maxMs": 104 }, "resyncs": 0,
  "resyncsRefused": 0 }
```

- **`rssMb`** because the box caps this process and a sweep should see the climb
  before the OOM reaper acts.
- **`jitter`** is the **worst** room's, not an average over rooms: one city
  stalling is the thing worth seeing, and averaging it away is how a stall hides.
- **What it does not carry, on purpose:** no room code, no player name, no
  token. `/healthz` is curlable by anyone on the internet, and a room code is a
  seat in somebody's city. `test/deploy.test.js` holds the body against the
  sample above — same keys, and nothing whose name looks private — because the
  deploy script's own tripwire reads it *after* a deploy, which is the wrong end.
- **`resyncsRefused`** is the other half (CG7, 2026-11-14): a resync serialises
  the whole city, so a seat may have one every five seconds and no more. A
  number climbing here is a client asking in a loop — which a box reading
  `resyncs` alone would see as a quiet room.
- **`resyncs` must be 0.** The monthly state hash is compared on the client —
  the only place that holds both numbers — so the server cannot count desyncs;
  a resync request is what a client sends when it finds one, which is the
  server-side shadow of the same event.

## Where the deploy files live

**`ops/` is a symlink to the private ops repo** (`game-ops/citygrid/`), as it is
for every sibling game on this box — `game-ops/README.md` is the mapping. It
holds four files — `citygrid.service`, **`citygrid.nginx.conf`**, **`site.conf`**
and **`ssh-deploy.sh`** — plus its own `README.md`. The vhost and `site.conf` are
what `box/nginx-site.sh` installs; the unit and the script are what the box runs. They
are not in this repo and never should be: between them they carry the host's
identity and they are the only files on a developer's machine that can change a
live box. `ops` is gitignored here, and a clean checkout simply has no `ops/` —
`test/deploy.test.js` skips itself there and runs on the machine that can deploy.

## The templates

`ops/citygrid.service`, `ops/citygrid.nginx.conf` and `ops/site.conf`, each
commented with the reason for every line. Two of those reasons are worth repeating here because they take down
**every** site on the box rather than only this one:

- **`MemoryMax` AND `--max-old-space-size` ~25% under it.** V8 cannot see the
  cgroup, so without the flag the first sign of memory pressure is a SIGKILL
  from the OOM reaper: no GC pressure, no stack trace, possibly mid-write of a
  room's checkpoint. The checkpoint write is atomic (tmp + rename) precisely
  because that kill lands whenever it likes.
- **Link nginx the safe way.**

  ```bash
  sudo ln -s /etc/nginx/sites-available/citygrid /etc/nginx/sites-enabled/citygrid
  sudo nginx -t || sudo rm /etc/nginx/sites-enabled/citygrid
  ```

  `ln -sf` *then* `nginx -t` leaves a broken file live: nginx keeps serving the
  old config from memory so nothing looks wrong, and every future reload on the
  box fails — a neighbour's deploy, certbot's renewal.

And one that is only ours: **our own upgrade map, under our own name**
(`$citygrid_connection_upgrade`). The classic snippet references
`$connection_upgrade`, which may or may not be defined when our file parses —
and redeclaring the shared one is itself a config error.

## First-time box setup

Written as the steps to run, in order. Each one is verifiable before the next.

1. **Claim the port** in the box's hosting document
   (`game-ops/RetroMultiCiv/multi-game-hosting.md`), one row, one port,
   loopback-bound. **City Grid is 8136.** It was written down as 8133 from M12
   until 2026-10-14, and 8133 is Sunset Runner's live port on this same box: the
   first `systemctl start` would have fought a running neighbour for the socket.
   The number had been copied from a sibling's unit rather than claimed in the
   table. `ops/ssh-deploy.sh` now reads the port out of the unit and refuses to
   run when the two disagree — but only this table can catch the wrong row.
2. **Node and a user.** The floor is `package.json`'s `engines.node` (20) and
   the box runs **22**, which is what the deploy script checks against — it reads
   the floor out of the manifest rather than carrying its own number:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
   sudo useradd -r -m -d /opt/citygrid citygrid
   sudo mkdir -p /var/lib/citygrid/rooms && sudo chown -R citygrid: /var/lib/citygrid
   ```
3. **The unit and the first deploy, in one command:**
   ```bash
   cd ~/GIT/citygrid && ./ops/ssh-deploy.sh --bootstrap --first
   ```
   `--bootstrap` creates the system user, `/opt/citygrid`,
   `/var/lib/citygrid/rooms` and their ownership, then installs and **enables**
   (does not start) `/etc/systemd/system/citygrid.service` from
   `ops/citygrid.service` — so step 2's `useradd`/`mkdir` are only there for
   anybody doing it by hand. `--first` says nginx and TLS are not up yet, which
   turns the public check from an error into a note. Add `--dry` to see every
   change first.
4. **Prove the process:** `curl http://127.0.0.1:8136/healthz` **on the box**.
   The script does this itself and fails the deploy if it does not answer; doing
   it by hand once is how you learn what the body looks like.
5. **The vhost, HTTP-only — by the helper, not by hand:**
   ```bash
   cd ~/GIT/game-ops && box/nginx-site.sh citygrid          # --dry first
   ```
   It lints `ops/citygrid.nginx.conf` before it contacts the box (exactly one
   `listen 80;`, nothing on 443, no `http2`, no `default_server`, no bare
   `$connection_upgrade`, `server_name` exactly the host), refuses if another
   vhost already serves the name, shows the diff, backs the old file up, writes,
   runs `nginx -t`, **rolls back byte for byte on a refusal**, and only then
   reloads. Then it checks that `VERIFY_PATH` carries `VERIFY_EXPECT` and that
   every other name the box served before still answers.
6. **TLS:** extend the box's **shared** lineage, again by helper, because the
   `-d` list used to be transcribed by hand and that is the step that kept
   failing:
   ```bash
   box/expand-cert.sh citygrid.kjell.today
   box/nginx-site.sh citygrid              # the SAME command as step 5
   ```
   `expand-cert.sh` refuses unless every name on the order — the existing ones
   included — resolves to the box on both resolvers, and it rehearses against the
   staging CA before placing the real order. The second line is step 5 again on
   purpose: the helper asks the box whether a lineage lists the hostname and
   renders the form that fits, so there is no flag to get wrong and no order in
   which a 443 block can be installed without a certificate.
7. **Verify like you mean it**, from outside, neighbours included — the failure
   mode is that our site is perfect while a neighbour serves the wrong chain:
   ```bash
   box/check.sh --outside        # every name on the shared certificate
   cd ~/GIT/citygrid && ./ops/ssh-deploy.sh --neighbours
   ```
   `check.sh --outside` needs no key: what resolves here, what answers, which
   certificate each name is served and how long it has left — under 21 days means
   renewal has been failing for over a week, which is the warning nothing else
   gives. **A 404 can be a pass**: any HTTP status proves the TLS chain, because
   a bad certificate fails as a curl *error*, not a status code.

   The `ln … ; nginx -t || rm …` form above is still the reason the helper
   exists. `ln -sf` *then* `nginx -t` leaves a broken file live: nginx keeps
   serving the old config from memory so nothing looks wrong, and every future
   reload on the box fails — a neighbour's deploy, certbot's renewal. The helper
   does it in the safe order every time, and `box/SPEC.md` is what it promises.
8. **Record it:** the port row in the hosting document (done — **8136**), City
   Grid's row in the games index (`kjelloe/gamesindex`, whose `games.json` also
   carries the down-alert topic), any new lesson back into the dos-and-donts
   file, and — **once the name answers** — City Grid added to the other games'
   `NEIGHBOURS` arrays in their deploy scripts, so a sibling's deploy notices
   when ours is down. That last one waits for the site to be live: a name listed
   before it answers prints NO ANSWER on every deploy and trains everybody to
   ignore the one line that matters.

## Deploying again

```bash
cd ~/GIT/citygrid && ./ops/ssh-deploy.sh
```

| flag | what it does |
|---|---|
| *(none)* | check, sync, install, restart, verify |
| `--dry` | print what would sync and change nothing, on the box or here |
| `--yes` | skip the prompts: an uncommitted tree, and a city with players in it |
| `--unit` | also install `ops/citygrid.service` when the box's copy differs |
| `--bootstrap` | first run: user, directories, unit (then carries on and deploys) |
| `--first` | nginx/TLS not set up yet — the public check becomes a note. Use it for every deploy between first-time steps 3 and 6, and **drop it the moment step 6 is done**: it is the flag that makes the public check meaningless, and a deploy that cannot see its own public endpoint is the one that needs to |
| `--neighbours` | only curl the other sites on the box; needs no ssh key |

It refreshes `client/precache.json` first, because the build hash the join
handshake compares is read from it — a deploy with a stale manifest refuses
every client that has the new code, and every installed browser keeps the old
cache for ever.

### What it checks, and when it fails

**The exit code is the whole point: 0 only when every check passed.** Anything
that failed is listed under `FAILED` at the end and exits 1, because a deploy
that prints `!!` eight times and exits 0 is a deploy somebody walks away from.

*Before anything is touched, on this machine:* `ssh`, `rsync`, `curl`, `git`,
`node` and `sha1sum` on `PATH`; the deploy key readable (`GAME_SSH_KEY`
overrides the path); `ops/citygrid.service` present, which is how a broken
symlink is caught; **the unit's `PORT`, nginx's `proxy_pass` port and the
script's own port all the same number**; **DNS** — `citygrid.kjell.today` has to
resolve, and to the same address as a live neighbour, because step zero's missing
A record otherwise shows up as the public check failing at the very end of a
deploy and reads like an nginx problem; the branch, the commit and how many
tracked changes are about to become public.

*On the box, while the old process is still serving:* `nginx -t` (a neighbour's
broken config becomes our outage at the next reload); who owns our port, and a
refusal if it is anybody but node; a `0.0.0.0` bind; `node` present and 22+;
`npm` present; `/var/lib/citygrid/rooms` present and writable by the service
user (without it the rooms fall back **inside** the synced tree); disk and
memory headroom; what `/healthz` says is running — build, uptime, rss, rooms,
**seats**, jitter and resyncs — and a prompt if anybody is in a city, because a
restart drops them even though the room is checkpointed and comes back; whether
the installed unit still matches `ops/citygrid.service`.

*After the restart:* `systemctl is-active`, then the loopback `/healthz`, then a
hash of `package.json`, `data/balance.json`, `engine/reducer.js` and
`client/precache.json` on both sides — a half-finished rsync leaves a tree that
serves; then the bind address (loopback only); then **the build hash the box
reports against the one this deploy just made**, which catches an old unit, a
second process and a sync that did not land; then the public endpoint, matched
on **our build** rather than on `ok` (every health endpoint on this box says
ok, so `ok` cannot tell our site from a neighbour answering our name); then
every neighbour on the box.

## Operations

- Logs: `journalctl -u citygrid -f`
- Rooms: `/var/lib/citygrid/rooms/<code>.json`, one file per sleeping room,
  pruned after `KEEP_FOR_DAYS`. A room that is awake is checkpointed every
  thirty beats; one that empties is written out and dropped five minutes later.
- A restart resumes the room the server booted with, and any sleeping room wakes
  when somebody types its code.
- Changing a limit or an origin is a unit edit, `daemon-reload`, restart. No
  code involved.

## What is not here yet

The room list and the master index (ruling 009 — a documented later addition
with inert hooks in place), and a metrics endpoint beyond `/healthz`. The
release gate for the wave is **eight clients and one real evening**
(`workitems-v1.md` V4 and V5), not a green suite.

The scripted half of that gate can be pointed at this box (K6d):

```sh
node tools/gates.mjs release --url https://citygrid.kjell.today   # eight clients, one hash
node tools/gates.mjs room    --url https://citygrid.kjell.today   # eight browsers, one of them a phone
```

Nothing is spawned: the browsers open the origin, the scripted clients dial its
`/ws` (`wss` under `https`), and a room is hosted the way a player hosts one. A
checkout that is not the build the box serves is refused at the door and the
gate says so. `room_soak` and `room_churn` print `n/a` there and mean it — they
read the room inside the gate's own process.
