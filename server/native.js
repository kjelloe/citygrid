// Where a desktop player gets the native client (CG8).
//
// fastengine (`~/GIT/fastengine`) builds Linux and Windows clients against this
// **unchanged** server, so a browser and a native player share one room
// (CLAUDE.md 10). The builds have to reach a player from the page they are
// already on: one setting says where they are, `/native.json` says what is on
// offer, and `/native/<file>` streams one.
//
//   NATIVE_DOWNLOADS=            nothing on offer, and no link on the lobby
//   NATIVE_DOWNLOADS=dist        a folder, relative to the repository
//   NATIVE_DOWNLOADS=/mnt/builds an absolute folder
//   NATIVE_DOWNLOADS=file:///…   the same, as a URL
//   NATIVE_DOWNLOADS=https://…   linked as it stands: a release page, a LAN box
//
// A folder is served BY THIS PROCESS rather than linked, because the box's
// owner may tunnel a remote disk onto it: the files reach a player without ever
// being copied anywhere public. It is read **on every request**, not at boot,
// so a disk that mounts after the server started still counts and one that goes
// away just makes the link disappear.
//
// Ported from CarrierDominion's `server/native.js` (the audit's own instruction
// in CG8), with this game's name, this project's quoting, and its allowlist
// kept exactly: `package.sh` writes `<product>-<version>-<target>.zip` into one
// shared `dist/` for every game in the family, and a folder that also holds
// another game's zips must not offer them here.
//
// Nothing in this module throws. A mistyped setting is no link, not a server
// that will not start — the same posture `makeStatic` takes for a missing file.

import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PRODUCT = "citygrid";

/** A plain file name: no separators, no leading dot, nothing to decode. Only a
 * name that passes this AND is in the folder's own listing is ever opened —
 * two checks, because the listing is what proves the file is one of ours and
 * the pattern is what stops the name being a path at all. */
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** What the setting points at. `root` is the repository, for a relative one. */
export function nativeSource(value, root) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text === "") return { kind: "none" };
  if (/^https?:\/\//i.test(text)) {
    try {
      return { kind: "url", url: new URL(text).href };
    } catch {
      return { kind: "none" };
    }
  }
  if (/^file:/i.test(text)) {
    try {
      return { kind: "folder", dir: fileURLToPath(text) };
    } catch {
      return { kind: "none" };
    }
  }
  return { kind: "folder", dir: isAbsolute(text) ? text : resolve(root, text) };
}

/** Is this a build of THIS game, named in a way that is a name? */
export function isOffered(name) {
  return SAFE_NAME.test(name) && name.toLowerCase().startsWith(PRODUCT);
}

/** The files on offer right now, newest first. A folder that is missing or
 * unreadable lists as nothing, and the page then shows no link. */
async function listFolder(dir) {
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files = [];
  for (const name of names) {
    if (!isOffered(name)) continue;
    try {
      const info = await stat(join(dir, name));
      if (info.isFile()) files.push({ name, size: info.size, mtimeMs: info.mtimeMs });
    } catch {
      // Gone between the listing and the stat: not on offer.
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs || (a.name < b.name ? -1 : 1));
  return files.map((file) => ({ name: file.name, size: file.size, url: `/native/${file.name}` }));
}

/** What the page should show. A folder with nothing in it is `none`, so the
 * page has ONE case for "no link" rather than two. */
export async function nativeListing(source) {
  if (source?.kind === "url") return { kind: "url", url: source.url };
  if (source?.kind !== "folder") return { kind: "none" };
  const files = await listFolder(source.dir);
  return files.length === 0 ? { kind: "none" } : { kind: "folder", files };
}

/** One `bytes=` range, or 0 for the whole file, or -1 for one that cannot be
 * served. A build is a single large zip over a tunnel and a download cut at
 * 90 % should not start again from nothing; multipart ranges are refused
 * rather than half-answered, because a resumed download that starts at the
 * wrong byte is a corrupt zip the player blames on the build. */
export function byteRange(header, size) {
  if (typeof header !== "string" || header === "") return 0;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null || (match[1] === "" && match[2] === "")) return -1;
  let start;
  let end;
  if (match[1] === "") {
    const tail = Number(match[2]);
    if (tail === 0) return -1;
    start = Math.max(0, size - tail);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  if (start >= size || start > end) return -1;
  return { start, end };
}

function sendJson(req, res, body) {
  const text = JSON.stringify(body);
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "cache-control": "no-cache",
  });
  res.end(req.method === "HEAD" ? undefined : text);
}

function refuse(res, status) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(status === 404 ? "not found" : "method not allowed");
}

/**
 * Answers `/native.json` and `/native/<file>`; returns whether it answered.
 *
 * `/native.json` answers on every box, configured or not, because the lobby
 * asks once and `{kind:"none"}` is an answer — a 404 there would be a fetch
 * error in the console of every development build.
 */
export async function serveNative(req, res, source, asked) {
  // The PATH comes from the caller that already decoded it, and `req` is the
  // request **itself, never a copy**. Spreading a node `IncomingMessage` to
  // overwrite its `url` drops `headers` and `method`, which live on the
  // prototype: the first cut of this did exactly that, read `undefined.range`,
  // threw inside the handler and left the socket open until the client gave
  // up. A hung request is worse than a 500.
  const path = typeof asked === "string" ? asked : String(req.url ?? "").split("?")[0];
  if (path !== "/native.json" && !path.startsWith("/native/")) return false;
  if (req.method !== "GET" && req.method !== "HEAD") {
    refuse(res, 405);
    return true;
  }
  if (path === "/native.json") {
    sendJson(req, res, await nativeListing(source));
    return true;
  }
  if (source?.kind !== "folder") {
    refuse(res, 404);
    return true;
  }
  const name = path.slice("/native/".length);
  const offered = (await listFolder(source.dir)).find((file) => file.name === name);
  if (offered === undefined) {
    refuse(res, 404);
    return true;
  }
  const range = byteRange(req.headers?.range, offered.size);
  if (range === -1) {
    res.writeHead(416, { "content-range": `bytes */${offered.size}` });
    res.end();
    return true;
  }
  const headers = {
    "content-type": name.toLowerCase().endsWith(".zip") ? "application/zip" : "application/octet-stream",
    "content-disposition": `attachment; filename="${name}"`,
    "accept-ranges": "bytes",
    "cache-control": "no-cache",
  };
  if (range === 0) {
    headers["content-length"] = offered.size;
    res.writeHead(200, headers);
  } else {
    headers["content-length"] = range.end - range.start + 1;
    headers["content-range"] = `bytes ${range.start}-${range.end}/${offered.size}`;
    res.writeHead(206, headers);
  }
  if (req.method === "HEAD") {
    res.end();
    return true;
  }
  const stream = createReadStream(join(source.dir, name), range === 0 ? {} : { start: range.start, end: range.end });
  // A tunnelled disk can drop mid-file. That ends this one download, cut short
  // where the length header will show it, and nothing else.
  stream.on("error", () => res.destroy());
  stream.pipe(res);
  return true;
}
