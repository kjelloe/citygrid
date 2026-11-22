// The gate that was missing: does the game work on the server a PLAYER uses?
//
// Every other gate stands up its own throwaway static server inside the test
// file. That is convenient and it meant **eight gates all passed while
// `./run.sh` was broken**: `tools/serve.mjs` sends a Content-Security-Policy
// with `default-src 'self'` and no `script-src`, which blocks inline scripts —
// including `<script type="importmap">`. Without the importmap,
// `import ... from "three"` cannot resolve and the game dies at boot with
// "Failed to resolve module specifier".
//
// So this one starts the server as a child process, exactly as `run.sh` does,
// and loads `http://localhost:<port>` — the bare origin a person types, not
// `/index.html`.
//
// **It is `server/index.js` since M12**, and `tools/serve.mjs` is gone. Two
// servers for one tree is two chances to be wrong about one tree, and this gate
// was the proof: the CSP that broke the page was on the one `run.sh` ran and
// not on the one the other gates stood up. The deployed server is now the only
// server, so every browser gate that spawns one spawns the real thing.
//
//   node tools/serve_smoke.mjs

import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser, started} from "./lib/browser.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8199;

let failures = 0;
function check(name, ok, detail = "") {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

const server = spawn(process.execPath, [join(root, "server", "index.js"), String(PORT)], {
  cwd: root, stdio: ["ignore", "pipe", "pipe"],
});
const serverLog = [];
server.stdout.on("data", (d) => serverLog.push(String(d)));
server.stderr.on("data", (d) => serverLog.push(String(d)));

// Wait for it to answer rather than sleeping a fixed time.
const base = `http://localhost:${PORT}`;
for (let attempt = 0; attempt < 50; attempt += 1) {
  try {
    const response = await fetch(`${base}/index.html`);
    if (response.ok) break;
  } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 100));
}

const browser = await launchBrowser(chromium);
const problems = [];

try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => problems.push(`page error — ${e.message}`));
  // Console errors matter here more than anywhere else: a CSP violation is
  // reported to the console and NOT as a page error, which is the specific
  // reason this failure was invisible.
  page.on("console", (m) => { if (m.type() === "error") problems.push(`console — ${m.text()}`); });

  // The bare origin, with no path and no query — what a person types.
  await page.goto(base);
  await page.waitForSelector(".lobby", { timeout: 60000 });
  check("the bare origin serves the new-game screen", true);

  const csp = (await (await fetch(`${base}/`)).headers.get("content-security-policy")) ?? "";
  check("the policy permits the page's own inline scripts",
    /script-src[^;]*sha256-/.test(csp), csp);
  check("the policy still refuses anything from elsewhere",
    csp.includes("default-src 'self'") && !csp.includes("unsafe-inline'; script")
    && !/script-src[^;]*'unsafe-inline'/.test(csp),
    "hashes, not unsafe-inline");

  // Start a city and play, so this covers module resolution all the way down
  // rather than only the shell.
  await page.click("#start");
  await started(page);
  const city = await page.evaluate(() => ({
    width: globalThis.CITY.state.width,
    three: Boolean(globalThis.CITY.renderer),
  }));
  check("a city starts, so the importmap resolved and three.js loaded",
    city.width > 0 && city.three, JSON.stringify(city));

  // Every content type the page depends on, from the real server.
  for (const [path, type] of [
    ["/client/main.js", "text/javascript"],
    ["/vendor/three.module.js", "text/javascript"],
    ["/data/i18n/en.json", "application/json"],
    ["/manifest.webmanifest", "application/manifest+json"],
    ["/client/icon.svg", "image/svg+xml"],
    ["/sw.js", "text/javascript"],
  ]) {
    const response = await fetch(base + path);
    const got = response.headers.get("content-type") ?? "";
    check(`${path} is served as ${type}`, response.ok && got.startsWith(type), `${response.status} ${got}`);
  }

  // **What the unit, nginx and a person read** (M12). Both paths, because
  // `/healthz` is the shared box's convention and `/health` is what the
  // sibling deploy scripts curl — and the deploy guard is only a guard if the
  // thing it curls exists.
  for (const path of ["/health", "/healthz"]) {
    const response = await fetch(base + path);
    const body = await response.json().catch(() => undefined);
    check(`${path} answers with the numbers a restart policy needs`,
      response.ok && body?.ok === true && typeof body.rssMb === "number"
      && typeof body.rooms === "number" && typeof body.uptimeSeconds === "number"
      && body.resyncs === 0 && typeof body.build === "string",
      JSON.stringify(body));
  }
  // And it is not cached, or a sweep reads an old answer for ever.
  const health = await fetch(`${base}/healthz`);
  check("health is never cached", (health.headers.get("cache-control") ?? "").includes("no-store"),
    health.headers.get("cache-control") ?? "(none)");

  // --- `?debug=1`, which nobody had ever driven -----------------------------
  //
  // **The developer's own switch, in the boot path** (the lever census,
  // 2026-11-19): of the seventeen URL levers, `?debug=1` was the one no gate
  // touched — and `main.js` AWAITS `runDebugChecks()` inside `boot()`, so a
  // throw in that 75-line module does not spoil a report, it stops the city
  // opening. The first thing anybody reaches for when the game misbehaves is
  // the switch that was never tested.
  //
  // It is also a check of its own: the report carries `hashStable` (the highest
  // value alarm this project has) and the untranslated strings on screen.
  const debugPage = await context.newPage();
  const debugProblems = [];
  debugPage.on("pageerror", (error) => debugProblems.push(`pageerror: ${error.message}`));
  debugPage.on("console", (m) => { if (m.type() === "error") debugProblems.push(`console: ${m.text()}`); });
  await debugPage.goto(`${base}/index.html?seed=1003&size=48&life=0&paused=1&debug=1`);
  await started(debugPage);
  const report = await debugPage.evaluate(async () => {
    for (let n = 0; n < 100 && globalThis.CITY_DEBUG === undefined; n += 1) {
      await new Promise((r) => setTimeout(r, 50));
    }
    return globalThis.CITY_DEBUG;
  });
  check("?debug=1 boots the city and reports on it",
    report !== undefined && report.hash?.length > 0 && report.size === "48×48",
    JSON.stringify(report));
  check("and the report says the hash is stable, which is what it is for",
    report?.hashStable === true, String(report?.hashStable));
  check("and nothing on screen is an untranslated key",
    (report?.missingStrings?.length ?? 1) === 0,
    (report?.missingStrings ?? []).slice(0, 4).join(", "));
  check("?debug=1 reported no page or console errors", debugProblems.length === 0,
    debugProblems.slice(0, 3).join(" | "));
  await debugPage.close();

  check("no console or page errors", problems.length === 0, problems.join(" | "));
  await context.close();
} finally {
  await browser.close();
  server.kill();
}

if (failures > 0 && serverLog.length > 0) console.log(`\nserver said: ${serverLog.join("").trim()}`);
console.log(failures === 0 ? "\nserve smoke ok" : `\n${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
