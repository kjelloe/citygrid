// Ruling 008 — localisation from the first string.
//
// A missing key in one locale must be a red suite, not a runtime fallback.
// Fallbacks hide exactly the strings nobody looks at: error messages and
// edge-case tooltips, which is where a missing translation is most visible
// when it finally appears.

import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { repoRoot, jsFilesIn, stripComments, stripCommentsAndStrings } from "./helpers/sources.js";
import { RESULT, REFUSAL } from "../shared/protocol.js";
import { plural } from "../client/i18n.js";
import { DISASTER_NAMES } from "../engine/disasters.js";

const dir = join(repoRoot, "data", "i18n");
const locales = Object.fromEntries(
  readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => [name.replace(".json", ""), JSON.parse(readFileSync(join(dir, name), "utf8"))]),
);

const names = Object.keys(locales);

// --- every refusal the reducer can give has words for it (P98) ---------------

test("every RESULT code has a string in every catalogue", () => {
  // `t()` returns its own argument on a miss, so a refusal with no string shows
  // the player the literal `result.tooSteep` — and `setResult` in `hud.js`
  // renders whatever the reducer answered, whether or not anybody wrote words
  // for it. H6 added `TOO_STEEP` and nothing in the suite would have noticed if
  // its two strings had been forgotten; the comment in `hud.js` still says
  // "the seven result.* strings", and there are ten.
  for (const code of Object.values(RESULT)) {
    for (const [name, catalogue] of Object.entries(locales)) {
      assert.ok(Object.hasOwn(catalogue, `result.${code}`),
        `${name} has no words for RESULT ${code} — a player refused for this reason reads "result.${code}"`);
    }
  }
});

test("every result.* string is a code the reducer can actually give", () => {
  // The other direction: a string for a result that no longer exists is a
  // translation somebody paid for and nobody will ever see.
  const codes = new Set(Object.values(RESULT));
  for (const [name, catalogue] of Object.entries(locales)) {
    const orphans = Object.keys(catalogue)
      .filter((key) => key.startsWith("result."))
      .map((key) => key.slice("result.".length))
      .filter((code) => !codes.has(code));
    assert.deepEqual(orphans, [], `${name} has words for results the reducer cannot give: ${orphans.join(", ")}`);
  }
});

/** A refusal code that NOTHING can produce, with the reason it is still
 * declared. The same shape as `UNREAD_RULES` in `test/rules.test.js` and
 * `NOT_IN_QUICK` in `test/gates.test.js`: an allowlist where every entry says
 * why, never a way to make the test green.
 *
 * Found by CG63b's round, which added a code and then asked what would have
 * caught a code declared, translated and never returned: both census tests
 * above are about the SENTENCE, and they were green for a code no code path
 * can give. */
const UNREACHABLE_RESULTS = {
  modeForbidden: "Wave 6.1's refusal, declared in slice 1.3 with the rest and still waiting for "
    + "the commands it is for. `claimSector`, `openBorder`, `mutualAid`, `offerContract` and "
    + "`resolveContract` are constants with no handler yet (`data/modes.json` is the lane), and a "
    + "mode that forbids a command is what this says. `specs/plan.md` §2.1 lists it beside the "
    + "seven that work, which is why nobody noticed it cannot happen.",
};

test("every result code the reducer declares is one something can give", () => {
  // The third direction, and the one neither census above can see: a code with
  // words in both catalogues that no `return` or `fail` in the game can produce
  // is a sentence nobody will ever read — a dead field and a dead command, in
  // one declaration.
  // **And `client/transport/`**, which is the one place outside the reducer that
  // PRODUCES a result: the room refuses a throttled command as a soft
  // `REFUSAL.RATE_LIMIT` and the socket resolves the waiting post with
  // `RESULT.RATE_LIMITED`. Adding `INBOX_FULL` for the request cap (2026-11-23)
  // took the engine's last `RATE_LIMITED` away and this census declared it
  // dead — correctly, for the three directories it was reading, and wrongly
  // about the game. A census is only as wide as its source list
  // (`a-census-reads-one-table`, again).
  const sources = [...jsFilesIn("engine"), ...jsFilesIn("server"),
    ...jsFilesIn("shared"), ...jsFilesIn("worker"), ...jsFilesIn("client/transport")];
  const dead = [];
  for (const [name, code] of Object.entries(RESULT)) {
    if (code === RESULT.OK) continue;
    let produced = 0;
    for (const file of sources) {
      const text = stripCommentsAndStrings(file.source);
      produced += (text.match(new RegExp(`RESULT\\.${name}\\b`, "g")) ?? []).length;
    }
    if (produced === 0 && !Object.hasOwn(UNREACHABLE_RESULTS, code)) dead.push(code);
  }
  assert.deepEqual(dead, [], `no code path can give: ${dead.join(", ")}`);
});

/** The same excuse list, for the room's refusals. Empty, and that is the
 * point: CG27 found `ROOM_CLOSED` dead and the fix was to send it. */
const UNREACHABLE_REFUSALS = {};

test("every building a tap can name has a title in every catalogue (CG40)", () => {
  // **A tap on a house showed `building.res`.** The inspector's title is
  // `t("building." + def)`, and the catalogues have words for every building in
  // the CATALOGUE — which the three developed lots are not: a grown house,
  // shop or works carries the def `res`, `com` or `ind`, invented in
  // `engine/development.js` rather than listed in `data/catalogue.json`. So the
  // one building a player taps most often was the one with no name, and `t()`
  // returning its own argument is what that looks like on screen.
  //
  // Derived from the engine's own line, so a fourth zone cannot slip past:
  // whatever `development.js` can write as a lot's `def` must have a title.
  const line = readFileSync(join(repoRoot, "engine", "development.js"), "utf8")
    .split("\n").find((l) => l.includes("def: zone ==="));
  assert.ok(line, "the lot's def is no longer decided on one line — reread this test");
  const defs = [...line.matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
  assert.equal(defs.length, 3, `expected three zone defs, found ${defs.join(", ")}`);
  for (const def of defs) {
    for (const [name, catalogue] of Object.entries(locales)) {
      assert.ok(Object.hasOwn(catalogue, `building.${def}`),
        `${name} has no title for a developed ${def} lot (building.${def})`);
    }
  }
});

test("every REFUSAL code the room declares is one something can give (CG27)", () => {
  // **The census read one table of two.** The reachability sweep above covers
  // `RESULT`, the reducer's codes; `REFUSAL` — the door's — was checked for
  // STRINGS in both catalogues and never for a sender. `ROOM_CLOSED` had words
  // in two languages and no `send` anywhere in the server for the life of the
  // project: a reaped room was a socket that closed in silence.
  //
  // `shared/` is in the sources because two of these are returned by
  // `compatible()` rather than by the door itself — a sweep of `server/` alone
  // would have called `VERSION_MISMATCH` and `BUILD_MISMATCH` dead as well,
  // which is the mistake that found this one.
  const sources = [...jsFilesIn("server"), ...jsFilesIn("shared"), ...jsFilesIn("worker")];
  const dead = [];
  for (const [name, code] of Object.entries(REFUSAL)) {
    let produced = 0;
    for (const file of sources) {
      if (file.path.endsWith("shared/protocol.js")) {
        // The declaration itself does not count as a sender — but a function
        // in the same file that RETURNS one does, so only the table is skipped.
        const body = file.source.slice(file.source.indexOf("export function"));
        produced += (stripCommentsAndStrings(body).match(new RegExp(`REFUSAL\\.${name}\\b`, "g")) ?? []).length;
        continue;
      }
      const text = stripCommentsAndStrings(file.source);
      produced += (text.match(new RegExp(`REFUSAL\\.${name}\\b`, "g")) ?? []).length;
    }
    if (produced === 0 && !Object.hasOwn(UNREACHABLE_REFUSALS, code)) dead.push(code);
  }
  assert.deepEqual(dead, [], `nothing can refuse with: ${dead.join(", ")}`);
});

test("an excused result code is still unreachable, so the excuse cannot go stale", () => {
  // The other way this list lies: an excuse for a code that IS produced now.
  const sources = [...jsFilesIn("engine"), ...jsFilesIn("server"),
    ...jsFilesIn("shared"), ...jsFilesIn("worker")];
  for (const code of Object.keys(UNREACHABLE_RESULTS)) {
    const name = Object.entries(RESULT).find(([, value]) => value === code)?.[0];
    assert.ok(name, `${code} is excused and is not a RESULT code at all`);
    let produced = 0;
    for (const file of sources) {
      const text = stripCommentsAndStrings(file.source);
      produced += (text.match(new RegExp(`RESULT\\.${name}\\b`, "g")) ?? []).length;
    }
    assert.equal(produced, 0, `${code} is excused as unreachable and ${produced} path(s) give it`);
  }
});

test("the result-code census catches a planted dead code", () => {
  // The instrument, verified on sources of its own rather than by editing
  // `shared/protocol.js` and putting it back: the count must see a code that is
  // returned and miss one that is only declared — and it must not be fooled by
  // the declaration itself (`PLANTED: "planted"` is not `RESULT.PLANTED`) or by
  // a mention in a comment or a string.
  const planted = [
    { path: "engine/planted.js", source:
      'export const RESULT = { LIVE: "live", PLANTED: "planted" };\n'
      + 'function f() { return RESULT.LIVE; }\n'
      + '// RESULT.PLANTED is named here in a comment only\n'
      + 'const message = "RESULT.PLANTED";\n' },
  ];
  const count = (name) => planted
    .map((file) => (stripCommentsAndStrings(file.source).match(new RegExp(`RESULT\\.${name}\\b`, "g")) ?? []).length)
    .reduce((a, b) => a + b, 0);
  assert.equal(count("LIVE"), 1, "the census cannot see a code that IS returned");
  assert.equal(count("PLANTED"), 0, "a comment and a string counted as a code path");
});

// --- and every way the DOOR can say no (X1b, ruling 027) ---------------------

test("every REFUSAL code has a string in every catalogue", () => {
  // The same claim as the one above, for the seven — now eight — ways a room
  // can turn a client away, and it was simply never made: `RESULT` was covered
  // after P98 and `REFUSAL` was added to the protocol in the same wave with
  // nothing watching it. Two of these are the only thing between a stale client
  // and a silent desync (plan §3.9), so what the player reads has to be
  // "reload", not "refused".
  for (const code of Object.values(REFUSAL)) {
    for (const [name, catalogue] of Object.entries(locales)) {
      assert.ok(Object.hasOwn(catalogue, `refused.${code}`),
        `${name} has no words for REFUSAL ${code} — a player turned away for this reason reads "refused.${code}"`);
    }
  }
});

test("every refused.* string is a code the door can actually give", () => {
  const codes = new Set(Object.values(REFUSAL));
  for (const [name, catalogue] of Object.entries(locales)) {
    const orphans = Object.keys(catalogue)
      .filter((key) => key.startsWith("refused."))
      .map((key) => key.slice("refused.".length))
      .filter((code) => !codes.has(code));
    assert.deepEqual(orphans, [], `${name} has words for refusals the door cannot give: ${orphans.join(", ")}`);
  }
});

test("the two mismatch refusals tell the player to reload", () => {
  // Not decoration: a client one deploy behind is refused precisely so that it
  // does not diverge silently, and a refusal the player cannot act on wastes
  // the only thing the handshake bought.
  for (const [name, catalogue] of Object.entries(locales)) {
    for (const code of [REFUSAL.VERSION_MISMATCH, REFUSAL.BUILD_MISMATCH]) {
      const words = catalogue[`refused.${code}`] ?? "";
      assert.match(words, /reload|last inn|oppdater/i,
        `${name}: "${words}" does not tell the player to reload (${code})`);
    }
  }
});

test("both launch locales exist", () => {
  assert.ok(names.includes("en"), "English catalogue missing");
  assert.ok(names.includes("no"), "Norwegian catalogue missing");
});

test("locale catalogues have identical key sets", () => {
  const reference = Object.keys(locales.en).sort();
  for (const name of names) {
    const keys = Object.keys(locales[name]).sort();
    const missing = reference.filter((key) => !keys.includes(key));
    const extra = keys.filter((key) => !reference.includes(key));
    assert.deepEqual(missing, [], `${name} is missing: ${missing.join(", ")}`);
    assert.deepEqual(extra, [], `${name} has keys en does not: ${extra.join(", ")}`);
  }
});

test("no catalogue value is empty", () => {
  for (const name of names) {
    for (const [key, value] of Object.entries(locales[name])) {
      assert.equal(typeof value, "string", `${name}:${key} is not a string`);
      assert.ok(value.trim().length > 0, `${name}:${key} is empty`);
    }
  }
});

test("interpolation tokens match across locales", () => {
  const tokensOf = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(locales.en)) {
    const reference = tokensOf(locales.en[key]);
    for (const name of names) {
      assert.deepEqual(
        tokensOf(locales[name][key]),
        reference,
        `${name}:${key} has different interpolation tokens than en`,
      );
    }
  }
});

test("keys are namespaced, so the catalogue stays navigable as it grows", () => {
  // Hyphens are allowed after the first segment because content ids are
  // kebab-case — `quest.first-road.title`. Renaming those ids to fit a key
  // scheme is not an option: `state.quests.completed` holds them and is hashed,
  // so a rename would move every save's checksum.
  for (const key of Object.keys(locales.en)) {
    assert.match(key, /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)+$/, `${key} is not a dotted key`);
  }
});

/**
 * Keys whose Norwegian is deliberately the same as its English.
 *
 * Each one is a word a Norwegian has looked at and kept, with the reason. This
 * is not somewhere to put a string that has not been translated yet: the whole
 * point of the check below is that "the catalogue is complete" and "the
 * catalogue is Norwegian" are different claims, and the first one has been true
 * since slice 4.2 while the second has not (A21).
 */
const SAME_IN_BOTH = {
  "app.title": "the game's name, a proper noun",
  "alert.ping": "a template with no words in it — \"{name}: {message}\" — because both halves are "
    + "themselves already translated (X3b)",
  "lobby.join.code.hint": "an example join code, so it is the same six characters in every language "
    + "— and it has to LOOK like what the host is reading out (X2b)",
  "lobby.size.standard": "Standard is the same word in Norwegian",
  "lobby.size.region": "Region is the same word in Norwegian",
  "lobby.seedIs": "Region again, and the rest of the line is a token",
  "building.park": "Park is the same word in Norwegian",
  "category.transport": "Transport is the same word in Norwegian",
  "disaster.storm": "Storm is the same word in Norwegian",
  "overlay.auto": "Auto is the same word in Norwegian",
  "hud.slot.auto": "Auto again",
  "skin.retro": "Retro is the same word in Norwegian",
  "alert.disasterStruck.named": "the whole string is one interpolation token",
  "camera.pad.fly": "Fly is the same word in Norwegian",
  // The compass. N and S are the same letter in both, and a compass that says
  // something else in Norwegian would be a compass that lies (K4).
  "compass.n": "Nord and North both start with N",
  "compass.s": "Sør and South both start with S",
};

// --- the Norwegian pass (slice M4) -------------------------------------------
//
// Key parity has been enforced since slice 4.2, and it is the wrong question on
// its own: `t()` returns its own argument on a miss, so a catalogue can be
// complete and still be English. A21 has said "Norwegian is drafted, not
// reviewed" since N12, and nothing could see it.
//
// A value byte-identical to its English is either a word that is the same in
// both languages or a line nobody translated, and only a person can tell those
// apart — so the allow-list is the list of words a Norwegian has looked at and
// kept. It is not a way to make this test green.

test("no Norwegian string is its English twin, except where that was chosen", () => {
  const en = locales.en;
  const no = locales.no;
  const same = Object.keys(en).filter((key) => en[key] === no[key]);
  const unexplained = same.filter((key) => !Object.hasOwn(SAME_IN_BOTH, key));
  assert.deepEqual(unexplained, [],
    `untranslated, or the same word in both — say which in SAME_IN_BOTH: ${unexplained.join(", ")}`);
});

test("the allow-list has no entries for strings that have since been translated", () => {
  // The direction that rots. A key translated later must leave the list in the
  // same commit, or the list stops describing the catalogue.
  const stale = Object.keys(SAME_IN_BOTH).filter((key) => locales.en[key] !== locales.no[key]);
  assert.deepEqual(stale, [], `translated now, and still on the list: ${stale.join(", ")}`);
});

test("the allow-list has no entries for keys that are gone", () => {
  const missing = Object.keys(SAME_IN_BOTH).filter((key) => !Object.hasOwn(locales.en, key));
  assert.deepEqual(missing, [], `SAME_IN_BOTH names keys that no longer exist: ${missing.join(", ")}`);
});

test("every entry on the allow-list says why", () => {
  for (const [key, why] of Object.entries(SAME_IN_BOTH)) {
    assert.ok(typeof why === "string" && why.length > 8, `${key} has no reason on it`);
  }
});

test("the shop names are two different lists, not one copied twice", () => {
  // `data/names.json` is not in the i18n catalogue — R2 gave it `{en, no}` (A40)
  // and nothing checks it. A shop called the same thing in both languages is a
  // shop nobody named.
  const names = JSON.parse(readFileSync(join(repoRoot, "data", "names.json"), "utf8"));
  assert.equal(names.shops.en.length, names.shops.no.length, "the two lists are different lengths");
  const identical = names.shops.en.filter((name, i) => name === names.shops.no[i]);
  assert.ok(identical.length < names.shops.en.length / 3,
    `${identical.length} of ${names.shops.en.length} shop names are the same in both: ${identical.join(", ")}`);
});

test("every disaster the engine can name has words in every catalogue (B13)", () => {
  // The alerts' `namedKey` renders `disaster.<name>`: "Flood warning" tells a
  // player something and "disaster.downpour warning" does not. B13 added the
  // eighth kind and the suite was green with no string for it in either
  // locale — the RESULT and REFUSAL codes have had this test for a while and
  // the disasters never did.
  for (const name of DISASTER_NAMES) {
    if (name === "none") continue;
    for (const [locale, catalogue] of Object.entries(locales)) {
      assert.ok(Object.hasOwn(catalogue, `disaster.${name}`),
        `${locale} cannot name a ${name}`);
    }
  }
});

test("every disaster.* string is a disaster the engine can cause (B13)", () => {
  const known = new Set(DISASTER_NAMES);
  for (const [locale, catalogue] of Object.entries(locales)) {
    const orphans = Object.keys(catalogue)
      .filter((key) => key.startsWith("disaster."))
      .map((key) => key.slice("disaster.".length))
      .filter((name) => !known.has(name));
    assert.deepEqual(orphans, [], `${locale} names disasters the engine cannot cause: ${orphans.join(", ")}`);
  }
});

// --- a template that reaches the screen with its brace in it (X5, ruling 027)

/**
 * Every templated key whose NAME is assembled where it is rendered or carried
 * by a model, and the tokens whoever renders it fills.
 *
 * `t()` substitutes what it is given and leaves an unfilled token in the output
 * by design, so a templated key rendered through `t(key)` with no values shows
 * the player the template. `result.notOwner` reached a screenshot reading
 * *"That belongs to {player}"* exactly that way: `hud.js` renders every answer
 * the reducer gives through ``t(`result.${result}`)``, so the key is nowhere in
 * the sources for a scan to find and nobody was reading the catalogue either.
 *
 * The scan below catches the easy half — a literal key with a token and no
 * values beside it. A key assembled at runtime is invisible to that, so each
 * one is declared here with the tokens its caller passes. The fix when this
 * goes red is to pass the values or to write the string without the token;
 * adding a line here for a token nobody fills is how this test stops being one.
 */
const FILLED_BY_ITS_RENDERER = {
  // `client/ui/alerts-model.js` hands the alert list a `namedKey`.
  "alert.disasterWarning.named": ["disaster"],
  "alert.disasterStruck.named": ["disaster"],
  "alert.disasterOver.named": ["disaster"],
  "alert.ping": ["message", "name"],
  // `client/ui/ask-model.js` → `whatKey`, filled by the HUD's ask panel (X3b).
  "ask.what": ["name", "tiles"],
  "ask.what.one": ["name"],
  // `client/ui/inbox-model.js` → one `textKey` per row, filled by the drawer.
  "inbox.waiting.demolition": ["name", "tiles"],
  "inbox.waiting.demolition.one": ["name"],
  "inbox.waiting.nuisance": ["name", "tiles"],
  "inbox.waiting.nuisance.one": ["name"],
  "inbox.sent.demolition": ["name", "tiles"],
  "inbox.sent.demolition.one": ["name"],
  "inbox.sent.nuisance": ["name"],
  "inbox.settled.theyApproved": ["name"],
  "inbox.settled.theyDeclined": ["name"],
  "inbox.settled.theyWithdrew": ["name"],
  "inbox.settled.theyNoted": ["name"],
  "inbox.settled.wasCleared": ["name"],
  "inbox.settled.youCleared": ["name"],
  // `client/ui/budget-model.js` → `labelKey` on a funding step and a loan size.
  "funding.lean": ["percent"],
  "funding.normal": ["percent"],
  "funding.generous": ["percent"],
  "loan.quarter": ["amount"],
  "loan.half": ["amount"],
  "loan.all": ["amount"],
  // `client/ui/statistics-model.js` → `verdictKey`, filled in `statistics.js`.
  // Each with its singular, since CG45 made the window a real count: a
  // two-month-old city reads "over the last month".
  "stat.verdict.steady": ["months"],
  "stat.verdict.rising": ["change", "months"],
  "stat.verdict.falling": ["change", "months"],
  "stat.verdict.better": ["change", "months"],
  "stat.verdict.worse": ["change", "months"],
  "stat.verdict.started": ["to", "months"],
  "stat.verdict.rising.one": ["change"],
  "stat.verdict.falling.one": ["change"],
  "stat.verdict.better.one": ["change"],
  "stat.verdict.worse.one": ["change"],
  "stat.verdict.started.one": ["to"],
  // `client/ui/chronicle-model.js` → a `textKey` per row (X4h), filled by the
  // history panel. The seat names are resolved in the model and the sentence is
  // a key, which is the alert list's division and the same one.
  "chronicle.seatJoined": ["name"],
  "chronicle.seatLeft": ["name"],
  "chronicle.statusActive": ["name"],
  "chronicle.statusAway": ["name"],
  "chronicle.statusRegent": ["name"],
  "chronicle.statusGone": ["name"],
  "chronicle.requestFiled": ["name", "other"],
  "chronicle.reportFiled": ["name", "other"],
  "chronicle.requestResolved": ["name", "other"],
  "chronicle.approved": ["name"],
  "chronicle.declined": ["name"],
  "chronicle.acknowledged": ["name", "other"],
  "chronicle.withdrawn": ["name", "other"],
  // The one the reviewer found. `hud.js` assembles `result.<code>` for every
  // answer the reducer gives, and this is the only one of the eleven with a
  // token in it — which is why it was the only one that could show a brace.
  "result.notOwner": ["player"],
  // `client/storage/saves.js` → `slotLabel(slot)`, filled by the drawer's own
  // buttons and by the status line (CG67). It used to be a literal in `hud.js`
  // and the status line had no name for a slot at all, so it printed the
  // storage key: `Saved to slot1` beside a button marked `Slot 1`. One rule,
  // two readers, and the key is assembled at the call now.
  "hud.slot.numbered": ["number"],
};

const tokensOf = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
const templatedKeys = () => Object.keys(locales.en).filter((key) => tokensOf(locales.en[key]).length > 0);

test("a templated key called by its own name is called with values", () => {
  // The easy half, and the half a scan can see: `t("hud.tiles")` with no second
  // argument renders "{count} tiles" to the screen.
  const sources = [...jsFilesIn("client"), ...jsFilesIn("tools")];
  const bare = [];
  for (const key of templatedKeys()) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const called = new RegExp(`\\bt\\(\\s*["'\`]${escaped}["'\`]\\s*\\)`);
    for (const { path, source } of sources) {
      if (called.test(stripComments(source))) bare.push(`${path}: t("${key}")`);
    }
  }
  assert.deepEqual(bare, [],
    `these render a template with nothing to fill it: ${bare.join(", ")}`);
});

/** Does anything call `t()` on this key by name, with values beside it? */
function calledWithValues(key, sources) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Two shapes: `t("key", { … })` and `t(plural("key", n), { … })` (M11). The
  // second is still a literal — that is the rule a runtime-assembled key broke
  // three times — but the key is one call deeper, and a scan that only knew
  // the first reported three live readouts as unfilled the moment they learned
  // to say "one resident".
  const direct = new RegExp(`\\bt\\(\\s*["'\`]${escaped}["'\`]\\s*,`);
  const pluralised = new RegExp(`\\bt\\(\\s*plural\\(\\s*["'\`]${escaped}["'\`]`);
  return sources.some((source) => direct.test(source) || pluralised.test(source));
}

test("a templated key is either filled where it is named or declared here", () => {
  // A key that reaches `t()` through a variable — `textKey`, `labelKey`,
  // `verdictKey`, or `result.<code>` assembled from the reducer's answer — is
  // spelled as a literal somewhere (that is the rule a runtime-assembled key
  // broke three times) but never beside its values, so no scan can say whether
  // anybody fills it. Those are the ones that have to be declared.
  const sources = jsFilesIn("client").map(({ source }) => stripComments(source));
  const undeclared = templatedKeys()
    .filter((key) => !Object.hasOwn(FILLED_BY_ITS_RENDERER, key))
    .filter((key) => !calledWithValues(key, sources));
  assert.deepEqual(undeclared, [],
    "templated, and nothing fills them where they are named — say who does in "
    + `FILLED_BY_ITS_RENDERER: ${undeclared.join(", ")}`);
});

test("what a renderer says it fills is what the string actually has", () => {
  for (const [key, tokens] of Object.entries(FILLED_BY_ITS_RENDERER)) {
    assert.ok(Object.hasOwn(locales.en, key), `FILLED_BY_ITS_RENDERER names ${key}, which is gone`);
    assert.deepEqual([...tokensOf(locales.en[key])].sort(), [...tokens].sort(),
      `${key} is declared as filling ${tokens.join(", ")} and its string wants `
      + `${tokensOf(locales.en[key]).join(", ")}`);
  }
});

test("a declared key is one no scan could have checked", () => {
  // The direction that rots. A key that becomes a literal call with values is a
  // key the scan above covers, and leaving it declared here means the next
  // reader trusts a note instead of the code.
  const sources = jsFilesIn("client").map(({ source }) => stripComments(source));
  const covered = Object.keys(FILLED_BY_ITS_RENDERER).filter((key) => calledWithValues(key, sources));
  assert.deepEqual(covered, [],
    `filled at a named call site after all, so the declaration is stale: ${covered.join(", ")}`);
});

// --- M11: a sentence with a number in it reads correctly at every number -----

/**
 * Counted strings that have NO singular form, each with the reason.
 *
 * The list is the decision. A key that carries a count and reads "1 residents"
 * is a blemish on a readout and sloppiness at a decision point — X3b found
 * *"Ask them to clear 1 tiles?"* in a sentence the player is asked to act on —
 * so the default is that a counted string has two forms, and anything that
 * does not says why here.
 */
const NO_SINGULAR = {
  // A number beside a label rather than inside a sentence: "Year 12, 1
  // residents" is the same shape, but this one is a summary line on a save
  // slot where the count never reaches 1 in practice — a city with one
  // resident has not been saved. Listed rather than fixed so the next reader
  // sees it was considered.
  "hud.slot.summary": "a save-slot summary; a city with one resident is not a city anybody saved",
  // **The verdicts' window used to be a constant, and these five were excused
  // here for it**: "`statistics.js` fills these with `WINDOW`, which is 12 and
  // has been since the reading was written… a `.one` here would be a string no
  // screen can ever show." CG45 made it a real count — the months the reading
  // actually compared — so a two-month-old city can read "over the last month",
  // and all five (and `started`) have a singular now. The excuse is gone
  // rather than updated, which is what makes this list worth having.
};

/**
 * Tokens that are filled with TEXT, so the word after them is a verb rather
 * than a counted noun: `{name} reports a nuisance`, `{name} is playing again`.
 *
 * A list of nine rather than a list of verbs, because the verbs are endless
 * and these are the whole set of text tokens the catalogue has — and a tenth
 * added later fails loudly here rather than quietly reporting a sentence as
 * counted.
 */
const TEXT_TOKENS = new Set([
  "name", "other", "player", "disaster", "reason", "message", "facing", "slot", "seed",
]);

/**
 * Every key whose English puts a token in front of a counted noun.
 *
 * **Derived, not a list of token names.** The first version of this looked for
 * `{count}`, `{tiles}` and `{n}` — and missed `{months} months left`, which is
 * on a request row a player reads before deciding, and five statistics
 * verdicts. A token's NAME is a choice somebody made; a token followed by a
 * plural noun is the thing that actually reads wrong at one.
 */
function countedKeys(catalogue) {
  return Object.entries(catalogue)
    .filter(([key]) => !key.endsWith(".one"))
    .filter(([, text]) => {
      for (const match of text.matchAll(/\{(\w+)\}\s+([A-Za-z]{4,}s)\b/g)) {
        if (!TEXT_TOKENS.has(match[1])) return true;
      }
      return false;
    })
    .map(([key]) => key);
}

test("every counted string has a singular, or says why it has none (M11)", () => {
  // The catalogue has no plural machinery: `t()` substitutes `{token}` and
  // nothing else. `plural()` picks between `key` and `key.one`, which is the
  // whole of the rule — Norwegian's 1-vs-many matches English's, and a second
  // rule for the rest of the game to disagree with is worse than two strings.
  const counted = countedKeys(locales.en);
  assert.ok(counted.length >= 8, `only ${counted.length} counted strings — this is scanning nothing`);

  const missing = counted
    .filter((key) => !Object.hasOwn(NO_SINGULAR, key))
    .filter((key) => !Object.hasOwn(locales.en, `${key}.one`));
  assert.deepEqual(missing, [],
    `counted and with no singular: ${missing.join(", ")} — add a \`.one\` or list it in NO_SINGULAR`);

  // And the list cannot outlive what it exempts.
  const stale = Object.keys(NO_SINGULAR).filter((key) => !counted.includes(key));
  assert.deepEqual(stale, [], `NO_SINGULAR names strings that are not counted: ${stale.join(", ")}`);
});

test("a singular form exists in every catalogue, and says ONE rather than {count} (M11)", () => {
  for (const [name, catalogue] of Object.entries(locales)) {
    for (const key of Object.keys(locales.en).filter((k) => k.endsWith(".one"))) {
      assert.ok(typeof catalogue[key] === "string" && catalogue[key].length > 0,
        `${name} has no ${key}`);
      // A singular that still counts is a singular in name only: the whole
      // point is that the sentence reads naturally at one.
      assert.equal(countedKeys({ [key.slice(0, -4)]: catalogue[key] }).length, 0,
        `${name}'s ${key} still reads as a plural: "${catalogue[key]}"`);
    }
  }
});

test("plural() picks the singular at one and the plural everywhere else (M11)", () => {
  // Including zero, which English counts as plural ("0 residents"), and which
  // is the number a readout spends most of its first minute showing.
  // The catalogue is passed in: these are the files on disk, where a browser's
  // `fetch` cannot reach and where the decision actually has to be right.
  for (const [name, catalogue] of Object.entries(locales)) {
    assert.equal(plural("hud.residents", 1, catalogue), "hud.residents.one", name);
    for (const n of [0, 2, 11, 100]) {
      assert.equal(plural("hud.residents", n, catalogue), "hud.residents", `${name}: ${n} chose the singular`);
    }
    // A key with no singular at all falls back to itself rather than to a
    // missing string — `t()` renders a missing key as the key, which on screen
    // is "hud.slot.summary".
    assert.equal(plural("hud.slot.summary", 1, catalogue), "hud.slot.summary", name);
    assert.equal(plural("nothing.here", 1, catalogue), "nothing.here", name);
    // And a count that is not a number is not a singular: `undefined` reads as
    // "many" rather than throwing or picking "one".
    for (const odd of [undefined, null, NaN, "1"]) {
      assert.equal(plural("hud.residents", odd, catalogue), "hud.residents",
        `${name}: ${String(odd)} chose the singular`);
    }
  }
});
