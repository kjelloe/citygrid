// What a deployed server reads from its environment (M12).
//
// `server/index.js` took a port on `argv[2]` and nothing else. A box that
// already serves several games behind one nginx and one certbot has rules —
// `../Fireline/deploy-new-sibling-game-in-box-dos-and-donts.md` is the list,
// and every line of it was paid for in real breakage — and three of them are
// decisions this module makes rather than a deploy script's:
//
//   - **bind loopback in production**, because a `0.0.0.0` bind exposes the raw
//     port through the firewall and bypasses TLS entirely. A deploy script that
//     remembers to pass `HOST` is a deploy script somebody will copy without
//     it, so the default carries the rule.
//   - **believe `X-Forwarded-For` only when there is a proxy**, because it is a
//     string the client sends. Trusting it unconditionally hands the per-address
//     connection cap to anybody who can type a header.
//   - **check the `Origin` of a WebSocket upgrade**, because the browser's
//     same-origin policy does not apply to `new WebSocket(...)`: without it a
//     page the player merely visits can open a socket into their room, and
//     there is no cookie to be missing because the room needs none.
//
// Pure, and it reads an env OBJECT rather than `process.env`, so every branch
// is a test rather than a deployment (`test/server-config.test.js`).

/** The port `run.sh` and the smokes have always used. */
import { LIMITS } from "../shared/protocol.js";

const DEFAULT_PORT = 8123;
const DEFAULT_KEEP_DAYS = 30;

function intOr(value, fallback, { min = 1, max = 65535 } = {}) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

function flag(value) {
  return value === "1" || value === "true";
}

/**
 * The server's configuration from an environment.
 *
 * @param env `process.env` or a test's object.
 */
export function serverConfig(env = {}) {
  const production = env.NODE_ENV === "production";
  return {
    port: intOr(env.PORT, DEFAULT_PORT),
    // Loopback under production unless something says otherwise. In
    // development the default is every interface on purpose: the phone on the
    // same WiFi is how this project tests a phone at all, and a dev server it
    // cannot reach is a dev server nobody uses.
    host: env.HOST ? env.HOST : (production ? "127.0.0.1" : "0.0.0.0"),
    // Rooms live OUTSIDE the repo on a box: an allowlist rsync would otherwise
    // either skip them (and lose every city on a deploy) or carry them.
    roomsDir: env.ROOMS_DIR ? env.ROOMS_DIR : "rooms",
    keepForDays: intOr(env.KEEP_FOR_DAYS, DEFAULT_KEEP_DAYS, { min: 1, max: 3650 }),
    trustProxy: flag(env.TRUST_PROXY),
    // **Sockets from one address** (K6d). It was a literal 8 in `index.js`, and
    // eight is the number of players the release gate claims — so a household,
    // a café or an office with eight players behind one NAT was one short, and
    // `room_smoke --url` with its own hosting socket was refused on the ninth.
    // The ROOM's seat cap is the real limit on how many clients can be in one
    // city (`LIMITS.SEATS_MAX`), so that is the default here; a box that wants
    // it tighter sets `MAX_SOCKETS_PER_IP`.
    maxSocketsPerIp: intOr(env.MAX_SOCKETS_PER_IP, LIMITS.SEATS_MAX, { min: 1, max: 1024 }),
    allowedOrigins: (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    // **Where the native client's builds are** (CG8). A folder (absolute or
    // relative to the repository), a `file://` URL, or an `http(s)://` page to
    // link as it stands. Empty on a box that has none, which is most of them,
    // and then the lobby shows no link at all. The string is kept rather than
    // resolved here, because `server/native.js` owns what it means and this
    // module is pure of the disk.
    nativeDownloads: typeof env.NATIVE_DOWNLOADS === "string" ? env.NATIVE_DOWNLOADS.trim() : "",
  };
}

/**
 * Whether a WebSocket upgrade's `Origin` may open a socket here.
 *
 * Three rules, in order:
 *
 * - **No origin is allowed.** `room_soak`, `room_smoke`'s `ws` clients and any
 *   script are originless; refusing them would refuse every gate in the
 *   project, and a non-browser client cannot be tricked by a web page anyway.
 * - **An exact entry in `ALLOWED_ORIGINS`.** Behind nginx the `Host` the server
 *   sees is `127.0.0.1:8123` while the browser's `Origin` is the public name,
 *   so same-host cannot be the only rule.
 * - **The same host as the request.** Exact, never a prefix: a prefix match
 *   would admit `city.example.evil.com`.
 */
export function originAllowed(origin, config, host) {
  if (!origin) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  if (!host) return false;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  return originHost === host;
}

/** How long a forwarded address may be before it is nonsense rather than an
 * address. An unbounded header would become an unbounded `Map` key in the
 * per-address cap, which is the cap paying for its own bypass. */
const ADDRESS_MAX = 64;

/**
 * The address to count a connection against.
 *
 * `X-Forwarded-For` is a comma-separated chain, and **the LAST entry is the only
 * one this box put there** (CG7, 2026-11-12): nginx appends the address it saw,
 * and everything before it is whatever the client typed. This read the FIRST
 * entry — the client's own choice — which handed the per-address socket cap to
 * anybody who can set a header: a new "address" per request, and the cap counts
 * nothing.
 *
 * The last entry costs something smaller and real: behind two proxies it is the
 * inner one's address, so everybody behind it shares a cap. This box has exactly
 * one, which `TRUST_PROXY=1` is the statement of — and the cap has always been
 * per address rather than per person anyway.
 *
 * Only read when `TRUST_PROXY` says a proxy put it there; otherwise the socket's
 * own address, which nobody can forge.
 */
export function clientAddress(request, config) {
  const direct = request.socket?.remoteAddress ?? "?";
  if (!config.trustProxy) return direct;
  const header = request.headers?.["x-forwarded-for"];
  if (typeof header !== "string") return direct;
  const chain = header.split(",").map((entry) => entry.trim())
    .filter((entry) => entry.length > 0 && entry.length <= ADDRESS_MAX);
  if (chain.length === 0) return direct;
  return chain[chain.length - 1];
}
