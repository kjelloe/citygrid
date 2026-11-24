// Every string in the catalogue can be reached by the interface.
//
// The reachability sweep from the `review-round` skill, as a test instead of a
// grep somebody has to remember to run. It has found something every time it
// has been run by hand:
//
//   - twelve buildings with no toolbar button (slice N11)
//   - `CMD_SET_TAX` with no control to send it (slice N11)
//   - three balanced difficulties with no screen to pick them (slice N12)
//   - twenty-five `region.*` names nothing ever rendered (slice N12)
//   - seven `result.*` reasons a refused build never showed (this slice)
//
// A key with nothing to show it is a promise the interface does not keep, and
// nothing goes red when it happens — a missing screen throws no error.
//
/** The defs a DEVELOPED lot carries, read off the engine's own line. */
function lotDefs() {
  const line = readFileSync(join(repoRoot, "engine", "development.js"), "utf8")
    .split("\n").find((l) => l.includes("def: zone ==="));
  if (!line) throw new Error("the lot's def is no longer decided on one line — reread this");
  return [...line.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
}

// Keys built at runtime (`building.${def}`) cannot be found by scanning source,
// so the generators below construct exactly what the code constructs.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot, jsFilesIn, stripCommentsAndStrings } from "./helpers/sources.js";
import { readQuests } from "./helpers/content.js";
import { catalogue } from "../engine/catalogue.js";
import { DISASTER_NAMES } from "../engine/disasters.js";
import { RESULT } from "../shared/protocol.js";
import { FUNDING_SERVICES } from "../engine/constants.js";
import { OVERLAYS, OVERLAY_NAMES } from "../client/ui/overlays.js";
import { alertKeys } from "../client/ui/alerts-model.js";
import { inspectorKeys } from "../client/ui/inspector-model.js";
import { CATEGORY_ORDER, buildMenu } from "../client/ui/build-model.js";
import { ROWS as LOBBY_ROWS } from "../client/lobby/options-model.js";
import { SETTING_ROWS, SETTING_GROUPS } from "../client/ui/settings-model.js";

/** Keys that exist for a screen nobody has built yet. Each names the slice
 * that will use it, so this list is a plan rather than a pile. Anything that
 * lands here without a reason is a key that should have been deleted. */
const NOT_YET = {
  "menu.singleplayer": "slice 5.2 — beside 'Play together' in the lobby",
  "menu.multiplayer": "slice 5.2",
  "menu.about": "no about screen; slice 4.5 polish",
  "lobby.privacy.private": "slice 5.2",
  "lobby.privacy.public": "slice 5.2",
  "settings.volume.master": "no master fader: the mixer runs master at full and the two bus levels are the controls",
  "settings.volume.music": "there is no composed music, so a slider for it would control silence",
  "settings.advisor": "slice 4.2 personas, Q18",
  // `status.afk` and `tool.request` are GONE from both catalogues (2026-10-09).
  // Both were waiting for a slice that has since shipped and chosen other
  // words: X4's roster says "I'm away" and "away" (`roster.away`,
  // `roster.status.away`), and X3b made the REFUSAL the door rather than adding
  // a Request tool to the rail — "no new tool, and the player is already
  // looking at the ground in question". This list says a key here without a
  // reason is one that should have been deleted, and a reason naming a slice
  // that is done is no reason.
  // **The nine `refused.*` keys left this list on 2026-10-09 (X2d).** X1b wrote
  // the words the door needs before there was a door to read them from, and
  // they sat here through X1c, X2a, X2b and X2c while a refused join landed in
  // `main.js`'s generic "the city failed to start" — a full room, a mistyped
  // code and a client two versions behind all reading the same, and the two
  // that say RELOAD THE PAGE being the ones a player most needs. The lobby
  // reopens with the door's own sentence now, and `REFUSAL_LABELS` in
  // `client/lobby/join-model.js` spells every key as a literal so this scan can
  // see them. A refusal with no words is the kind nobody notices until a player
  // is standing in front of it (ruling 027).
};

const catalogues = Object.fromEntries(
  readdirSync(join(repoRoot, "data", "i18n"))
    .filter((n) => n.endsWith(".json"))
    .map((n) => [n.replace(".json", ""), JSON.parse(readFileSync(join(repoRoot, "data", "i18n", n), "utf8"))]),
);

function clientSource() {
  const parts = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".js")) parts.push(readFileSync(path, "utf8"));
    }
  };
  walk(join(repoRoot, "client"));
  parts.push(readFileSync(join(repoRoot, "index.html"), "utf8"));
  return parts.join("\n");
}

/** Every key the interface can put on screen. */
function reachable() {
  const source = clientSource();
  const keys = new Set();

  // Any double-quoted string in the client that IS a key. Broader than
  // scanning for `t("...")` on purpose: keys arrive as `labelKey:` fields in
  // tables, as arguments to helpers, and inside ternaries
  // (`t(x ? "inspect.yes" : "inspect.no")`), and a scanner that only understood
  // one shape reported a dozen live keys as dead.
  const known = new Set(Object.keys(catalogues.en));
  for (const m of source.matchAll(/"([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9-]+)+)"/g)) {
    if (known.has(m[1])) keys.add(m[1]);
  }
  // **And `plural("key", n)` reaches `key.one` too** (M11). The key itself is
  // a literal and the loop above finds it; the singular is the one form a
  // scan cannot see, and it is the form the whole item exists to add. Without
  // this, six live sentences read as dead the moment they learned to say "one
  // resident" — `a-key-assembled-at-runtime-is-invisible`, one call deeper.
  // Every quoted key inside a `plural(...)` call, because the first argument
  // is as often a ternary as a literal — `plural(mine ? "sent" : "waiting", n)`
  // is two keys and two singulars.
  for (const call of source.matchAll(/\bplural\(([^)]*)\)/g)) {
    for (const found of call[1].matchAll(/"([^"]+)"/g)) {
      if (known.has(`${found[1]}.one`)) keys.add(`${found[1]}.one`);
    }
  }

  // Built at runtime. Each generator mirrors the expression in the code, and
  // the comment names where.
  for (const def of Object.keys(catalogue())) keys.add(`building.${def}`);   // hud.js, build-model.js
  // **And the three the catalogue does NOT hold** (CG40): a grown lot's `def`
  // is invented in `engine/development.js` — `res`, `com`, `ind` — so the one
  // building a player taps most often had no title at all and the card read
  // `building.res — 32, 28`. Derived from that line rather than listed here,
  // so a fourth zone cannot slip past either direction's census.
  for (const def of lotDefs()) keys.add(`building.${def}`);                  // hud.js showInspection
  // **Every verdict, and its singular** (CG45/CG46). `statistics.js` renders
  // `t(plural(reading.verdictKey, reading.months), …)`, so the key on screen is
  // assembled from a model's field and a count — invisible to a source scan,
  // like `building.${def}` above it. `started` is the sentence a series that
  // grew out of nothing gets, which the catalogue had no words for at all.
  for (const name of ["tooSoon", "steady", "rising", "falling", "better", "worse", "started"]) {
    keys.add(`stat.verdict.${name}`);                                       // statistics.js
    if (known.has(`stat.verdict.${name}.one`)) keys.add(`stat.verdict.${name}.one`);
  }
  for (const category of CATEGORY_ORDER) keys.add(`category.${category}`);   // build-model.js
  for (const group of buildMenu()) for (const item of group.items) keys.add(item.labelKey);
  for (const name of DISASTER_NAMES) keys.add(`disaster.${name}`);           // alerts-model.js
  for (const key of alertKeys()) keys.add(key);                              // hud.js renderAlerts
  for (const key of inspectorKeys()) keys.add(key);                          // hud.js showInspection
  for (const name of OVERLAY_NAMES) {                                        // hud.js overlay bar
    keys.add(OVERLAYS[name].labelKey);
    for (const entry of OVERLAYS[name].legend) keys.add(entry.textKey);
  }
  for (const group of SETTING_GROUPS) keys.add(group.labelKey);              // settings.js (CG100)
  for (const row of [...LOBBY_ROWS, ...SETTING_ROWS]) {                      // the two screens
    keys.add(row.labelKey);
    for (const choice of row.choices) {
      if (choice.labelKey) keys.add(choice.labelKey);
      if (choice.hintKey) keys.add(choice.hintKey);
    }
  }
  for (const code of Object.values(RESULT)) keys.add(`result.${code}`);      // hud.js setResult
  // hud.js's budget row builds `funding.<service>` and the three step labels.
  for (const service of FUNDING_SERVICES) keys.add(`funding.${service}`);
  for (const step of ["lean", "normal", "generous"]) keys.add(`funding.${step}`);
  for (const quest of readQuests().all) {                                    // hud.js renderAdvisor
    keys.add(quest.titleKey);
    keys.add(quest.textKey);
    for (const choice of quest.choices ?? []) keys.add(choice.textKey);
  }
  // engine/region-name.js builds `region.<shape>.<feature>`; the ladder there
  // is the authority for which combinations exist.
  for (const shape of ["plain", "archipelago", "islands", "coast", "valley"]) {
    for (const feature of ["open", "wooded", "rocky", "sandy", "watered"]) {
      keys.add(`region.${shape}.${feature}`);
    }
  }
  return keys;
}

test("every string in the catalogue can be reached by the interface", () => {
  const shown = reachable();
  const orphans = Object.keys(catalogues.en)
    .filter((key) => !shown.has(key))
    .filter((key) => !Object.hasOwn(NOT_YET, key));
  assert.deepEqual(orphans, [],
    `keys nothing can show, and no entry in NOT_YET: ${orphans.join(", ")}`);
});

test("nothing on the not-yet list is already being shown", () => {
  // The other direction, and the one that rots. A key that gains a screen must
  // leave the list in the same commit, or the list stops describing the game.
  const shown = reachable();
  const built = Object.keys(NOT_YET).filter((key) => shown.has(key));
  assert.deepEqual(built, [], `these are reachable now and should leave NOT_YET: ${built.join(", ")}`);
});

test("the not-yet list has no entries for keys that no longer exist", () => {
  const missing = Object.keys(NOT_YET).filter((key) => !Object.hasOwn(catalogues.en, key));
  assert.deepEqual(missing, [], `NOT_YET names keys that are gone: ${missing.join(", ")}`);
});

test("every reason the reducer can give has words in both locales", () => {
  // Eight RESULT codes. Seven had strings and none was ever rendered; the
  // eighth had no string at all.
  for (const [name, catalogue_] of Object.entries(catalogues)) {
    for (const code of Object.values(RESULT)) {
      assert.ok(Object.hasOwn(catalogue_, `result.${code}`),
        `${name} cannot say why a command failed with '${code}'`);
    }
  }
});

// --- a dismissable panel must not dismiss a decision (P32, ruling 027) -------

test("the advisor's × is withheld while a card is asking a question", () => {
  const source = readFileSync(join(repoRoot, "client", "ui", "hud.js"), "utf8");
  const advisor = source.slice(source.indexOf("function renderAdvisor"), source.indexOf("function showInspection"));
  assert.match(advisor, /const decision = Boolean\(definition\.choices\) && entry\.choice < 0;/);
  assert.match(advisor, /if \(!decision\) \{\s*\n\s*advisor\.append\(closeButton/,
    "the close button is added whether or not the card is a decision");
});

test("dismissing is per quest, so the next one is news again", () => {
  const source = readFileSync(join(repoRoot, "client", "ui", "hud.js"), "utf8");
  assert.match(source, /dismissed\.add\(definition\.id\)/, "dismissal is not keyed by quest");
  assert.match(source, /active\.filter\(\(q\) => !dismissed\.has\(q\.id\)\)/,
    "the advisor does not consult what was dismissed");
});

test("every panel with a close button has a label for it", () => {
  // A bare × is a control with no name in a screen reader (ruling 028).
  const source = readFileSync(join(repoRoot, "client", "ui", "hud.js"), "utf8");
  assert.match(source, /setAttribute\("aria-label", t\(labelKey\)\)/);
  for (const key of ["hud.dismiss", "hud.close"]) {
    assert.ok(catalogues.en[key], `${key} is not in the catalogue`);
    assert.ok(catalogues.no[key], `${key} is not translated`);
  }
});

// --- a control a finger cannot issue (the omissions round after K6a) ---------
//
// Ruling 027 says a control needs a screen. This is the same claim one step
// further on: a control needs a way to be ISSUED on the device the player has.
// Loading a save slot is `shift`-click, and a phone has no shift — so a phone
// player can save to a slot and can never load one, and the only thing that
// says so is a `title`, which a touchscreen never shows.

/** Click handlers that read a modifier key, with what a touch player does
 * instead. An entry with no answer is a control a phone cannot reach.
 *
 * **Empty since K7** (2026-10-12), which is the point of it: `hud.js` loaded a
 * save slot on `shift`-click, so a phone could save to a slot and never load
 * one, and this list is what turned that from a note into work. The saves
 * drawer is two rows now — Save to, Load from — one tap each on every device. */
const MODIFIER_ONLY = {};

test("no control is issued only with a modifier key", () => {
  const found = [];
  for (const file of jsFilesIn("client")) {
    const code = stripCommentsAndStrings(file.source);
    // Inside the input layer a modifier is a legitimate chord on a keyboard
    // (`ctrl`-Z, a run key); on a BUTTON it is the only way to press it.
    if (file.path.includes("client/input/")) continue;
    if (!/\b(shiftKey|ctrlKey|metaKey|altKey)\b/.test(code)) continue;
    found.push(file.path);
  }
  const unexplained = found.filter((path) => !Object.hasOwn(MODIFIER_ONLY, path));
  assert.deepEqual(unexplained, [],
    `a control only a keyboard can issue: ${unexplained.join(", ")} — give it a touch path, `
    + "or list it in MODIFIER_ONLY with what a phone player does instead");
  const stale = Object.keys(MODIFIER_ONLY).filter((path) => !found.includes(path));
  assert.deepEqual(stale, [], `MODIFIER_ONLY names files that no longer read a modifier: ${stale.join(", ")}`);
});
