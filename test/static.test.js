// The handler sixteen tools and the deployed server share (Q167).
//
// It was `server/index.js`'s private function until Q167 and had never been
// asked anything directly: `serve_smoke` drives it through a browser, which is
// the right gate for "does the page boot" and cannot ask for `/../../etc/passwd`.
// The `403` branch — the one that matters if this is ever on a box — had no
// assertion anywhere in the project.
//
// The fake response is deliberately lossy in the one way that counts: it
// records the status and the headers it was given and nothing else, so a check
// here cannot accidentally be about Node's own plumbing.

import test from "node:test";
import assert from "node:assert/strict";
import { makeStatic, TYPES, contentPolicy } from "../server/static.js";
import { nativeSource } from "../server/native.js";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoRoot } from "./helpers/sources.js";

/** One request. **The double carries a method and headers**, as node's own
 * request does: a stand-in that is missing what the real thing always has is a
 * stand-in that passes for the wrong reason (`a-double-must-be-as-lossy-as-the-real-thing`). */
function ask(handler, url, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve) => {
    let status = 0;
    let sent = {};
    const res = {
      writeHead(code, given) {
        status = code;
        sent = given ?? {};
        return res;
      },
      end(body) {
        resolve({ status, headers: sent, body: body === undefined ? "" : String(body) });
      },
    };
    handler({ url, method, headers }, res);
  });
}

const serve = makeStatic({ root: repoRoot });

test("a directory is served its index, as a document with a policy", async () => {
  const answer = await ask(serve, "/");
  assert.equal(answer.status, 200);
  assert.equal(answer.headers["content-type"], TYPES[".html"]);
  assert.match(answer.headers["content-security-policy"], /script-src[^;]*sha256-/);
  assert.match(answer.body, /<!DOCTYPE html>/i);
});

test("a module is not sent a policy, and carries the type that lets it run", async () => {
  const answer = await ask(serve, "/client/main.js");
  assert.equal(answer.status, 200);
  assert.equal(answer.headers["content-type"], TYPES[".js"]);
  assert.equal(answer.headers["content-security-policy"], undefined);
  // The one header a service worker's correctness depends on (`offline_smoke`).
  assert.equal(answer.headers["cache-control"], "no-cache");
});

test("nothing outside the root is ever served", async () => {
  // The property, not the branch. `new URL()` flattens `..` in the pathname and
  // `normalize()` flattens what percent-decoding puts back, so these arrive at
  // `/etc/passwd` UNDER the root and come back 404 — the `403` is the backstop
  // behind both, and a test that demanded 403 would be asserting which of the
  // three refused rather than that the file is not served.
  for (const url of ["/../../etc/passwd", "/%2e%2e/%2e%2e/etc/passwd",
    "/client/../../etc/passwd", "/..%2f..%2fetc%2fpasswd"]) {
    const answer = await ask(serve, url);
    assert.ok(answer.status === 403 || answer.status === 404, `${url} answered ${answer.status}`);
    assert.doesNotMatch(answer.body, /root:/, `${url} served the file`);
  }
});

test("a path that is not valid percent-encoding is a 400, not the end of the server", async () => {
  // CG3, fastengine's audit 2026-11-12, and it was the whole process:
  // `GET /%E0%A4%A` threw `URIError: URI malformed` out of
  // `decodeURIComponent`, nothing caught it, and node exited 1 — **with every
  // room in it**. Reproduced against a running server before this was written
  // (exit code 1, `URIError` in the log); anyone could send it, and nginx
  // passes such a path straight through.
  //
  // Several shapes, because one malformed escape is a typo and the class is the
  // subject: a truncated sequence, a lone continuation byte, a bad hex digit.
  for (const url of ["/%E0%A4%A", "/%", "/%zz", "/client/%E0%A4%A/main.js", "/%C0%80"]) {
    const answer = await ask(serve, url);
    assert.equal(answer.status, 400, `${url} answered ${answer.status}`);
  }
  // And a path that IS valid encoding still resolves, or the catch swallowed
  // the ordinary case with the broken one.
  assert.equal((await ask(serve, "/client/style.css")).status, 200);
});

test("a request line that names another host decides nothing", async () => {
  // Found beside CG3, and it is **not** a defect — which took measuring rather
  // than reading. `new URL("//evil/x", "http://localhost")` parses `evil` as the
  // HOST, and node hands `//evil/x` over verbatim; but nothing here reads the
  // host, and `normalize()` collapses the slashes, so the file served is the
  // same one either way. The handler parses without a base now so the URL means
  // what the request said, and what this pins is the property that made it
  // harmless: same answer, and no climbing out.
  const doubled = await ask(serve, "//client/style.css");
  const plain = await ask(serve, "/client/style.css");
  assert.equal(doubled.status, plain.status);
  assert.equal(doubled.body, plain.body, "two spellings of one path served different bytes");
  assert.equal(plain.status, 200);
  const climb = await ask(serve, "//../../etc/passwd");
  assert.ok(climb.status === 403 || climb.status === 404, `answered ${climb.status}`);
  assert.doesNotMatch(climb.body, /root:/);
});

test("a file that is not there is a 404, and a query is not part of the path", async () => {
  assert.equal((await ask(serve, "/nothing-here.js")).status, 404);
  assert.equal((await ask(serve, "/index.html?seed=3&size=48")).status, 200);
});

test("health answers only for a caller that has rooms to report", async () => {
  const bare = await ask(serve, "/healthz");
  assert.equal(bare.status, 404, "a picture harness must not claim to be a running server");

  const withRooms = makeStatic({ root: repoRoot, health: () => ({ ok: true, rooms: 2 }) });
  for (const path of ["/health", "/healthz"]) {
    const answer = await ask(withRooms, path);
    assert.equal(answer.status, 200);
    assert.equal(JSON.parse(answer.body).rooms, 2);
    assert.match(answer.headers["cache-control"], /no-store/);
  }
});

test("a page's policy is its own inline scripts, hashed", async () => {
  const index = await contentPolicy(`${repoRoot}/index.html`);
  const shoot = await contentPolicy(`${repoRoot}/tools/shoot.html`);
  assert.notEqual(index, shoot,
    "one policy for two pages is what refused shoot.html's scripts in M12");
  for (const policy of [index, shoot]) {
    assert.match(policy, /default-src 'self'/);
    assert.match(policy, /connect-src 'self'/);
    assert.doesNotMatch(policy, /'unsafe-inline'[^;]*script/);
    assert.doesNotMatch(policy, /script-src[^;]*'unsafe-inline'/);
  }
});

// --- CG8: the native client's download routes -------------------------------

test("/native.json answers on a box with nothing configured (CG8)", async () => {
  // One case for "no link": the lobby asks once at boot, and a 404 here would
  // be a fetch error in the console of every development build.
  const answer = await ask(makeStatic({ root: repoRoot }), "/native.json");
  assert.equal(answer.status, 200);
  assert.equal(answer.headers["content-type"], "application/json; charset=utf-8");
  assert.deepEqual(JSON.parse(answer.body), { kind: "none" });
});

test("a configured page is linked as it stands, and no file route exists (CG8)", async () => {
  const serveUrl = makeStatic({ root: repoRoot, native: nativeSource("https://builds.example/x", repoRoot) });
  assert.deepEqual(JSON.parse((await ask(serveUrl, "/native.json")).body),
    { kind: "url", url: "https://builds.example/x" });
  // Nothing is served from here when the builds are somebody else's page.
  assert.equal((await ask(serveUrl, "/native/citygrid-1.0.0-linux.zip")).status, 404);
});

test("only GET and HEAD reach the download routes (CG8)", async () => {
  const serve404 = makeStatic({ root: repoRoot });
  for (const method of ["POST", "PUT", "DELETE"]) {
    const answer = await ask(serve404, "/native.json", { method });
    assert.equal(answer.status, 405, `${method} was answered`);
  }
});

test("a build is streamed, resumably, and nothing else is (CG8)", async () => {
  // Over a real socket, because the whole of this route is headers and a
  // stream: the fake response above has no `pipe`, and a 206 that writes the
  // wrong bytes would pass every test that only reads a status.
  const dir = await mkdtemp(join(tmpdir(), "citygrid-native-route-"));
  try {
    const name = "citygrid-9.9.9-linux.zip";
    const body = "0123456789abcdef";
    await writeFile(join(dir, name), body);
    await writeFile(join(dir, "boombrawl-1.0-linux.zip"), "not ours");
    const server = createServer(makeStatic({ root: repoRoot, native: nativeSource(dir, repoRoot) }));
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const listing = await (await fetch(`${base}/native.json`)).json();
      assert.deepEqual(listing.files.map((f) => f.name), [name], "another game's zip was offered");

      const whole = await fetch(`${base}/native/${name}`);
      assert.equal(whole.status, 200);
      assert.equal(whole.headers.get("content-type"), "application/zip");
      assert.equal(whole.headers.get("accept-ranges"), "bytes");
      assert.match(whole.headers.get("content-disposition"), /attachment; filename="citygrid-9\.9\.9-linux\.zip"/);
      assert.equal(await whole.text(), body);

      // The resumed half: the bytes have to be the RIGHT bytes, not just a 206.
      const part = await fetch(`${base}/native/${name}`, { headers: { range: "bytes=4-7" } });
      assert.equal(part.status, 206);
      assert.equal(part.headers.get("content-range"), `bytes 4-7/${body.length}`);
      assert.equal(await part.text(), "4567");

      const past = await fetch(`${base}/native/${name}`, { headers: { range: `bytes=${body.length}-` } });
      assert.equal(past.status, 416);
      assert.equal(past.headers.get("content-range"), `bytes */${body.length}`);

      for (const asked of ["boombrawl-1.0-linux.zip", "..%2F..%2Fpackage.json", "nothing.zip"]) {
        assert.equal((await fetch(`${base}/native/${asked}`)).status, 404, `${asked} was served`);
      }
    } finally {
      // **`closeAllConnections` first.** node's `fetch` keeps its socket alive,
      // and `server.close()` waits for idle connections to end — so without
      // this the test hangs at its own cleanup with every assertion passed.
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
