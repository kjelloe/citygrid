// What every browser gate does before it can ask anything: launch, wait for the
// city, and put the first-run card away.
//
// CG47's card is a dialog over the HUD that swallows the next click, and a gate
// that opens the game meets it every time: a gate's browser context is always a
// fresh profile. **Forty-two copies of `#controls-dismiss` had grown across
// fourteen gate files** by 2026-11-18, and `room_smoke` — which had SIX of them
// — was still red for three days, because the card is up before a gate's first
// click and none of its six covered the contexts that mattered.
//
// So there are two shapes here and the first is the one to reach for:
//
// - `cardOff(context)` writes the SETTING before any page in that context
//   loads, so the card never exists. One call covers every page the context
//   will ever open, which is what a gate with many contexts needs.
// - `dismissCard(page)` clicks it away on a page that is already open, which is
//   what a gate wants when it has just loaded one page and wants the card gone
//   from this point on — or when the card's own dismissal is the subject.
//
// A gate that MEANS to see the card simply calls neither: `play_smoke` has a row
// that must meet it, and `reach_smoke` and `a11y_smoke` measure it.

/** The key `client/ui/settings.js` stores preferences under. Written here as a
 * literal because a gate is a separate process from the page and importing the
 * client's module for one string would pull the DOM in with it. */
const SETTINGS_KEY = "citygrid.settings";

/** One Chromium, launched the way this project measures (M17).
 *
 * There were **25 `chromium.launch` calls in four shapes**: fourteen pinned
 * `--use-gl=swiftshader --enable-unsafe-swiftshader`, **five passed only
 * `--no-sandbox`** (`compare_sheet`, `palette_compare`, `street_shots`,
 * `sun_shots`, `style-sheet` — five of the tools that take PICTURES), one added
 * `--disable-dev-shm-usage`, and `screenshot.mjs` had its own list. Every frame
 * time and every picture this project argues from is SwiftShader's, and the
 * tools did not all say so.
 *
 * **Measured before it was fixed, because the five are the part that would
 * matter**: both launches get the same rasteriser on this box —
 * `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader
 * driver)` with the flags and without them. So this is one place for the flags
 * when Chromium's defaults move, not five pictures off another rasteriser.
 *
 * `--no-sandbox` and `--disable-dev-shm-usage` are here for everybody: a gate
 * does not care, and the two tools that needed them were the two that ran in a
 * container. `extra` is for a flag one gate genuinely needs. */
export function launchArgs(extra = []) {
  return [
    "--use-gl=swiftshader", "--enable-unsafe-swiftshader",
    "--disable-dev-shm-usage", "--no-sandbox",
    ...extra,
  ];
}

/** `chromium.launch` with those args. Takes the `chromium` object rather than
 * importing playwright, so `tools/lib/` keeps no dependency of its own and a
 * tool that already imported it passes what it has. */
export async function launchBrowser(chromium, { args = [], ...rest } = {}) {
  return chromium.launch({ args: launchArgs(args), ...rest });
}

/** Turns the card off for every page this context will open, before any of them
 * loads. Call it on the context, not the page. */
export async function cardOff(context) {
  await context.addInitScript((key) => {
    try {
      const was = JSON.parse(globalThis.localStorage.getItem(key) ?? "{}");
      globalThis.localStorage.setItem(key, JSON.stringify({ ...was, controlsCard: false }));
    } catch { /* a context that cannot remember is a context with no card */ }
  }, SETTINGS_KEY);
  return context;
}

/** Waits for the game to exist on the page.
 *
 * `page.waitForFunction(() => globalThis.CITY !== undefined, …)` was written out
 * **34 times across 14 gate files** (M17), in three shapes: 24 at a 60 s
 * timeout, 9 at 90 s, and one spelled `60_000`. It is the first thing every
 * browser gate does and it is the one line that decides what a gate SAYS when
 * the page does not boot — which, copied 34 times, was three different things.
 *
 * The default is 60 s; the callers that need longer say so (`budget_gate`'s
 * saturated city, `street_proof`'s other worktree). */
export async function waitForCity(page, timeout = 60_000) {
  await page.waitForFunction(() => globalThis.CITY !== undefined, undefined, { timeout });
  return page;
}

/** Waits for the game, then puts the first-run card away: what almost every
 * gate wants, in the order it wants it. The two are one function because the
 * card is up from the moment the city is, and a gate that waits and then
 * clicks something else is a gate one click from M16's three days.
 *
 * **Two gates had already invented this function privately** — `a11y_smoke`
 * ("this gate opens the game four times and the card was dismissed on one of
 * them, so the other three met a dialog sitting over the interface they were
 * about to click", K3/A58) and `lobby_smoke` ("because this gate opens the game
 * eight times") — which is as good an argument for the name and the shape as
 * any. Their copies are gone. */
export async function started(page, timeout = 60_000) {
  await waitForCity(page, timeout);
  await dismissCard(page);
  return page;
}

/** Clicks the card away on an open page. Silent when it is not there — a page
 * that has already dismissed it, or a context `cardOff` has been called on. */
export async function dismissCard(page) {
  await page.evaluate(() => document.querySelector("#controls-dismiss")?.click());
}
