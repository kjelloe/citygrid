// Where a desktop player gets the native client (CG8).
//
// fastengine builds Linux and Windows clients against this unchanged server
// (CLAUDE.md 10). They have to be downloadable from the page a browser player
// is already on, and the audit asked for CarrierDominion's `server/native.js`
// ported: one setting says where the builds are, `/native.json` says what is on
// offer, and `/native/<file>` streams one.
//
// Everything here is the half that needs no socket: what the setting means,
// which names are offered, what a `Range` header asks for. The routes
// themselves are driven over a real server in `test/static.test.js`, and the
// link on the lobby is `lobby_smoke`'s.
//
// The failures worth guarding are a path traversal through a file name, a
// folder of a DIFFERENT game's builds being offered as this one's (the family
// shares one `dist/`), and a range header that a download manager sends and
// this server answers wrongly — a resumed download that silently starts from
// the wrong byte is a corrupt zip the player blames on the build.

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { nativeSource, nativeListing, byteRange, isOffered, PRODUCT } from "../server/native.js";

const root = "/srv/citygrid";

test("the setting says where the builds are, in four shapes (CG8)", () => {
  assert.deepEqual(nativeSource("", root), { kind: "none" });
  assert.deepEqual(nativeSource(undefined, root), { kind: "none" });
  assert.deepEqual(nativeSource("   ", root), { kind: "none" });

  // A release page or a LAN box: linked as it stands, never fetched here.
  assert.deepEqual(nativeSource("https://example.com/builds", root),
    { kind: "url", url: "https://example.com/builds" });

  // A folder, absolute or relative to the repository.
  assert.deepEqual(nativeSource("/mnt/builds", root), { kind: "folder", dir: "/mnt/builds" });
  assert.deepEqual(nativeSource("dist", root), { kind: "folder", dir: `${root}/dist` });

  // A `file://` URL is the same folder said another way.
  assert.deepEqual(nativeSource(pathToFileURL("/mnt/builds").href, root),
    { kind: "folder", dir: "/mnt/builds" });
});

test("a setting that cannot be read is no link, not a server that will not start (CG8)", () => {
  // The whole point of this module is that it never throws: a box with a
  // mistyped setting serves the game and shows no download link.
  assert.deepEqual(nativeSource("http://[not a url", root), { kind: "none" });
  assert.deepEqual(nativeSource(7, root), { kind: "none" });
});

test("only this game's builds are offered (CG8)", () => {
  // `package.sh` writes `<product>-<version>-<target>.zip` into one shared
  // `dist/` for every game in the family: a folder that also holds another
  // game's zips must not offer them here.
  assert.equal(isOffered(`${PRODUCT}-1.0.0-linux.zip`), true);
  assert.equal(isOffered(`${PRODUCT.toUpperCase()}-1.0.0-win.zip`), true, "the prefix is case-insensitive");
  assert.equal(isOffered("CarrierDominion-1.0.0-linux.zip"), false);
  assert.equal(isOffered("boombrawl-2.1-win.zip"), false);
});

test("a file name is a plain name, and nothing else (CG8)", () => {
  // The name arrives in a URL. Every one of these is a path, and a path is how
  // a download route becomes a way to read the disk.
  for (const name of ["../../etc/passwd", "citygrid/../../etc/passwd", "citygrid-1.0/../x.zip",
    ".citygrid-secret.zip", "citygrid 1.0.zip", "citygrid\\win.zip", "", "citygrid%2F..%2Fx"]) {
    assert.equal(isOffered(name), false, `"${name}" was offered`);
  }
});

test("a range is one range, or none, or refused (CG8)", () => {
  // A build is a single large zip over a tunnel, and a download cut at 90 %
  // must not start again from nothing. One range is what browsers and download
  // managers send; a multipart range is refused rather than answered wrongly.
  assert.equal(byteRange(undefined, 1000), 0, "no header is the whole file");
  assert.equal(byteRange("", 1000), 0);
  assert.deepEqual(byteRange("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(byteRange("bytes=100-", 1000), { start: 100, end: 999 });
  assert.deepEqual(byteRange("bytes=-100", 1000), { start: 900, end: 999 }, "a suffix is the last N bytes");
  assert.deepEqual(byteRange("bytes=0-99999", 1000), { start: 0, end: 999 }, "an end past the file is the file");

  assert.equal(byteRange("bytes=1000-", 1000), -1, "a start at the size is unsatisfiable");
  assert.equal(byteRange("bytes=500-100", 1000), -1, "backwards");
  assert.equal(byteRange("bytes=-0", 1000), -1, "the last zero bytes");
  assert.equal(byteRange("bytes=0-10,20-30", 1000), -1, "multipart is refused, not half-answered");
  assert.equal(byteRange("items=0-10", 1000), -1);
  assert.equal(byteRange("bytes=-", 1000), -1);
});

test("the listing is what is there NOW, newest first (CG8)", async () => {
  // Read per request rather than at boot: the owner tunnels a remote disk onto
  // the box, so a disk that mounts after the server started still counts and
  // one that goes away just makes the link disappear.
  const dir = await mkdtemp(join(tmpdir(), "citygrid-native-"));
  try {
    const source = nativeSource(dir, root);
    assert.deepEqual(await nativeListing(source), { kind: "none" },
      "an empty folder is 'none', so the page has one case for no link");

    await writeFile(join(dir, `${PRODUCT}-1.0.0-linux.zip`), "a".repeat(11));
    await writeFile(join(dir, "CarrierDominion-1.0.0-linux.zip"), "b".repeat(22));
    await writeFile(join(dir, ".hidden.zip"), "c");
    await mkdir(join(dir, `${PRODUCT}-folder`));

    const listing = await nativeListing(source);
    assert.equal(listing.kind, "folder");
    assert.deepEqual(listing.files.map((f) => f.name), [`${PRODUCT}-1.0.0-linux.zip`],
      "another game's zip, a dot file or a directory were offered");
    assert.equal(listing.files[0].size, 11);
    assert.equal(listing.files[0].url, `/native/${PRODUCT}-1.0.0-linux.zip`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a folder that is not there lists as nothing (CG8)", async () => {
  assert.deepEqual(await nativeListing(nativeSource("/nowhere/at/all", root)), { kind: "none" });
  assert.deepEqual(await nativeListing({ kind: "none" }), { kind: "none" });
  assert.deepEqual(await nativeListing(nativeSource("https://example.com/b", root)),
    { kind: "url", url: "https://example.com/b" });
});
