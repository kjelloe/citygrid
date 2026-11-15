// The new-game screen.
//
// The thin half: option rows from `options-model.js`, a region generated from
// the current choices, and a Start button. Everything it shows about a region
// comes from `generateWorld()` — the SAME call `startGame()` would make, and the
// same result is handed on, so the preview is not a picture of a similar place.
// It is the place.
//
// Ruling 011 is the shape of the size row: every size stays selectable, and the
// ones this device will find heavy are MARKED rather than disabled.
//
// Slice 5.2 turns this into the multiplayer lobby by adding rows (seats,
// privacy) and a seat list. It should not need to change anything here.

import { generateWorld } from "../../engine/worldgen.js";
import { defaultOptions } from "../../engine/options.js";
import { sizeAdvice, isCoarsePointer } from "../capabilities.js";
import { t } from "../i18n.js";
import { GROUPS, rowsIn, optionsFor, sanitiseChoices, paramsForChoices, SEED_MAX, NAME_MAX } from "./options-model.js";
import { joinReady, JOIN_FIELD_MAX, hostOptions } from "./join-model.js";
import { createDiorama } from "./diorama.js";
import { prefersReducedMotion } from "../capabilities.js";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A seed nobody chose. `Math.random` is forbidden in `engine/` and `shared/`
 * because the simulation's randomness must come from state; picking which city
 * to generate is not the simulation, and this is client code. */
function randomSeed() {
  const buffer = globalThis.crypto?.getRandomValues?.(new Uint32Array(1));
  if (buffer) return buffer[0] % (SEED_MAX + 1);
  return Math.floor(Math.random() * SEED_MAX);
}

/**
 * @param onStart called with `{ world, options, choices }` — the already
 *   generated region, so the game does not generate a second one.
 * @param onContinue optional; shown only when there is a save to continue.
 */
/** Ask the server what native builds it has, and show a link if any (CG8).
 *
 * Every failure is the same answer — no link. A box with no setting, a fetch
 * that fails, a server too old to know the route: the lobby is the first screen
 * of the game and none of those is worth a word on it.
 */
async function offerNative(into) {
  let listing;
  try {
    const answer = await fetch("/native.json", { headers: { accept: "application/json" } });
    if (!answer.ok) return;
    listing = await answer.json();
  } catch {
    return;
  }
  if (listing?.kind === "url") {
    const link = el("a", "lobby-native-link", t("lobby.native"));
    link.href = listing.url;
    link.rel = "noopener";
    into.append(link);
  } else if (listing?.kind === "folder" && listing.files?.length > 0) {
    into.append(el("span", "lobby-native-label", t("lobby.native")));
    for (const file of listing.files.slice(0, 4)) {
      const link = el("a", "lobby-native-link", file.name);
      link.href = file.url;
      // The server sends `content-disposition: attachment`; this says the same
      // thing to a browser that opens the link in a new tab.
      link.download = file.name;
      link.title = `${Math.round(file.size / (1024 * 1024))} MB`;
      into.append(link);
    }
  } else {
    return;
  }
  into.hidden = false;
}

export function createNewGame(root, { choices: initial, onStart, onContinue, onSettings, onJoin, onHost, onHostSave, refused } = {}) {
  let choices = sanitiseChoices(initial ?? {});
  let world;

  root.innerHTML = "";
  const screen = el("div", "lobby");

  // The region, turning slowly behind everything. `aria-hidden`, because every
  // fact it shows is also in the text beside it and a screen reader announcing
  // a rotating picture of a field would be noise.
  const stage = el("div", "lobby-stage");
  const stageCanvas = el("canvas", "lobby-diorama");
  stageCanvas.setAttribute("aria-hidden", "true");
  stage.append(stageCanvas, el("div", "lobby-scrim"));
  screen.append(stage);

  const sheet = el("div", "lobby-sheet");
  const header = el("header", "lobby-head");
  header.append(el("h1", undefined, t("app.title")), el("p", "tagline", t("app.tagline")));
  if (onSettings) {
    const settings = el("button", "lobby-settings", t("menu.settings"));
    settings.type = "button";
    settings.id = "settings";
    settings.addEventListener("click", () => onSettings());
    header.append(settings);
  }
  sheet.append(header);

  // --- names (§5.1, step one) -----------------------------------------------
  //
  // The only typed fields in the game. Optional: a player who wants to build
  // should not be stopped by a form, and an unnamed city falls back to the
  // region's own name, which the generator already produced.
  const begin = el("section", "lobby-block");
  begin.append(el("h2", undefined, t("lobby.begin")));
  const names = el("div", "lobby-names");
  const nameFields = {};
  for (const [field, labelKey, placeholderKey] of [
    ["cityName", "lobby.cityName", "lobby.cityName.hint"],
    ["mayorName", "lobby.mayorName", "lobby.mayorName.hint"],
  ]) {
    const wrap = el("label", "lobby-name");
    wrap.append(el("span", undefined, t(labelKey)));
    const input = document.createElement("input");
    input.type = "text";
    input.id = field;
    input.maxLength = NAME_MAX;
    input.autocomplete = "off";
    input.placeholder = t(placeholderKey);
    input.value = choices[field];
    input.addEventListener("input", () => {
      // No regenerate: the name does not change the region, and re-running
      // worldgen on every keystroke would be absurd.
      choices = sanitiseChoices({ ...choices, [field]: input.value });
    });
    nameFields[field] = input;
    wrap.append(input);
    names.append(wrap);
  }
  begin.append(names);
  sheet.append(begin);

  // --- option rows ----------------------------------------------------------
  const form = el("div", "lobby-options");
  const buttonsByRow = new Map();
  const groupBoxes = new Map();
  for (const group of GROUPS) {
    const box = el("section", "lobby-block");
    box.dataset.group = group.key;
    box.append(el("h2", undefined, t(group.labelKey)));
    // **A block may say when it applies** (X8): the region rules are identities
    // at one seat, so the block says so rather than the screen hiding it until
    // a decision the player has not made yet.
    if (group.hintKey) box.append(el("p", "lobby-block-hint", t(group.hintKey)));
    groupBoxes.set(group.key, box);
    form.append(box);
  }
  for (const row of GROUPS.flatMap((g) => rowsIn(g.key))) {
    const group = el("div", "lobby-row");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", t(row.labelKey));
    group.dataset.field = row.field;
    group.append(el("h2", undefined, t(row.labelKey)));
    const options = el("div", "lobby-choices");
    const buttons = [];
    for (const choice of row.choices) {
      const button = el("button", "lobby-choice");
      button.type = "button";
      button.dataset.field = row.field;
      button.dataset.value = String(choice.value);
      button.append(el("span", undefined, t(choice.labelKey)));
      if (choice.hintKey) button.append(el("small", undefined, t(choice.hintKey)));
      // Ruling 011: a size above what this device is comfortable with is
      // MARKED, never disabled. Someone on a phone may still want the region.
      //
      // Only the heavy ones carry a note. Writing "recommended for this device"
      // on all four says nothing four times, and trains the player to stop
      // reading the line that matters.
      if (row.field === "size") {
        const advice = sizeAdvice(choice.value);
        button.dataset.advice = advice;
        if (advice === "heavy") button.append(el("small", "advice", t("lobby.size.heavy")));
      }
      button.addEventListener("click", () => {
        choices = sanitiseChoices({ ...choices, [row.field]: choice.value });
        regenerate();
      });
      buttons.push(button);
      options.append(button);
    }
    buttonsByRow.set(row.field, buttons);
    group.append(options);
    groupBoxes.get(row.group).append(group);
  }
  sheet.append(form);

  // --- the region -----------------------------------------------------------
  const preview = el("section", "lobby-preview");
  preview.append(el("h2", "preview-title", t("lobby.regionIs")));
  const regionName = el("p", "region-name");
  const regionFacts = el("p", "region-facts");
  const regionProblem = el("p", "region-problem");
  regionProblem.hidden = true;
  const another = el("button", "lobby-another", t("lobby.regenerate"));
  another.type = "button";
  another.id = "regenerate";
  another.addEventListener("click", () => {
    choices = sanitiseChoices({ ...choices, seed: randomSeed() });
    regenerate();
  });
  preview.append(regionName, regionFacts, regionProblem, another);
  sheet.append(preview);

  // --- joining somebody else's room (X2b, slice 5.2) ------------------------
  //
  // Below the options rather than above them, because every option on this
  // screen belongs to the city you START and none of them to one you JOIN —
  // the region, the size and the difficulty are whoever's room it is.
  //
  // The button is never disabled. `aria-disabled` stops Playwright clicking and
  // a hidden control fails `reach_smoke`, so the project's idiom is a control
  // that is always pressable and says why nothing happened — which is also
  // kinder than a dead button (ruling 029, N13).
  if (onJoin) {
    const joining = el("section", "lobby-block");
    joining.dataset.group = "join";
    joining.append(el("h2", undefined, t("lobby.join")));
    const row = el("div", "lobby-names");
    const wrap = el("label", "lobby-name");
    wrap.append(el("span", undefined, t("lobby.join.code")));
    const codeField = document.createElement("input");
    codeField.type = "text";
    codeField.id = "joinCode";
    codeField.maxLength = JOIN_FIELD_MAX;
    codeField.autocomplete = "off";
    codeField.autocapitalize = "characters";
    codeField.spellcheck = false;
    codeField.placeholder = t("lobby.join.code.hint");
    wrap.append(codeField);
    row.append(wrap);
    joining.append(row);

    const joinProblem = el("p", "lobby-join-problem");
    joinProblem.hidden = true;
    // **The door's own words, on the screen the player was last on** (X2d).
    // `refused` is set when a join was tried and the room said no: the lobby is
    // reopened with the code still in the field and the refusal under it,
    // because "that room is full" and "check the code" ask for different next
    // moves and a generic failure asks for none.
    if (refused?.key) {
      joinProblem.textContent = t(refused.key);
      joinProblem.hidden = false;
      if (refused.code) codeField.value = refused.code;
    }
    // `role="status"`, so a reader hears the refusal rather than finding it
    // (ruling 028: a role that names a behaviour is a promise, and this one is
    // only a promise to announce).
    joinProblem.setAttribute("role", "status");
    const go = el("button", "lobby-join-go", t("lobby.join.go"));
    go.type = "button";
    go.id = "join";
    go.addEventListener("click", () => {
      const ready = joinReady({ code: codeField.value, name: choices.mayorName });
      if (!ready.ok) {
        joinProblem.textContent = t(ready.reasonKey);
        joinProblem.hidden = false;
        codeField.focus();
        return;
      }
      joinProblem.hidden = true;
      // The diorama shares the preview world's tile arrays, exactly as `start`
      // does: let go before the game takes them (R2).
      diorama?.dispose();
      diorama = undefined;
      onJoin({ join: ready.join, mayorName: ready.mayorName });
    });
    // Typing clears a refusal that is no longer about what is in the field.
    codeField.addEventListener("input", () => { joinProblem.hidden = true; });
    // **Watching** (X4e): the same code, no seat. Beside Join rather than
    // anywhere else, because it is the same field and the same decision — the
    // only difference is whether you are playing.
    const watch = el("button", "lobby-join-watch", t("lobby.join.watch"));
    watch.type = "button";
    watch.id = "watch";
    watch.addEventListener("click", () => {
      const ready = joinReady({ code: codeField.value, name: choices.mayorName });
      if (!ready.ok) {
        joinProblem.textContent = t(ready.reasonKey);
        joinProblem.hidden = false;
        codeField.focus();
        return;
      }
      joinProblem.hidden = true;
      diorama?.dispose();
      diorama = undefined;
      onJoin({ join: ready.join, mayorName: ready.mayorName, spectate: true });
    });
    joining.append(go, watch, joinProblem);
    sheet.append(joining);
  }

  // --- start ----------------------------------------------------------------
  const actions = el("div", "lobby-actions");
  const start = el("button", "lobby-start", t("lobby.start"));
  start.type = "button";
  start.id = "start";
  start.addEventListener("click", () => {
    if (!world?.ok) return;
    // The region does not depend on the name, so the name is applied to the
    // already-generated world rather than re-running worldgen on every
    // keystroke. Through `defaultOptions` so it is capped and sanitised by the
    // same path the engine would use — this record is hashed.
    // An unnamed city is called after its region — the generator already named
    // the place, and a city with no name at all leaves the top bar empty.
    const named = defaultOptions(optionsFor(choices)).cityName || t(world.nameKey);
    world.state.options.cityName = named;
    // The diorama shares this world's tile arrays. Let go before the game takes
    // them, or two renderers hold the same region.
    diorama?.dispose();
    diorama = undefined;
    onStart?.({ world, options: optionsFor(choices), choices, cityName: named, mayorName: choices.mayorName });
  });
  actions.append(start);
  // **Host a room** (X2c). The same options as `start`, played in a room
  // instead of on this machine — so it sits beside Start rather than in the
  // join block: what it starts is the city above it, and the only difference
  // is who else can come.
  if (onHost) {
    const host = el("button", "lobby-host", t("lobby.host"));
    host.type = "button";
    host.id = "host";
    host.addEventListener("click", () => {
      if (!world?.ok) return;
      const named = defaultOptions(optionsFor(choices)).cityName || t(world.nameKey);
      // The ROOM generates the city from these options, so the preview's own
      // world is let go rather than handed on — the seed in the record is what
      // makes the room's region the one on screen.
      diorama?.dispose();
      diorama = undefined;
      onHost({ options: { ...hostOptions(choices), cityName: named }, choices, mayorName: choices.mayorName });
    });
    actions.append(host);
  }
  if (onContinue) {
    const resume = el("button", "lobby-continue", t("menu.continue"));
    resume.type = "button";
    resume.id = "continue";
    resume.addEventListener("click", () => onContinue());
    actions.append(resume);
  }
  // **And host the city you were already playing** (X2d). Beside Continue
  // rather than beside Host, because what it opens is the SAVE — the region
  // chosen above has nothing to do with it, and a button that ignored the
  // options it stands under would be the lobby lying about what it does.
  // `createRoom` has taken a save since X1a and the door dropped the field;
  // this is the other end of that one line.
  if (onHostSave) {
    const hostSave = el("button", "lobby-host-save", t("lobby.hostSave"));
    hostSave.type = "button";
    hostSave.id = "host-save";
    hostSave.addEventListener("click", () => {
      diorama?.dispose();
      diorama = undefined;
      onHostSave();
    });
    actions.append(hostSave);
  }
  // **The native client, when this box has one** (CG8). A link rather than a
  // button, because it goes to a file; asked for ONCE, after the screen is up,
  // so a box with nothing to offer costs the lobby nothing and a slow disk
  // never holds the game back. Hidden on a touch device: a phone cannot run a
  // desktop build, and an offer it cannot take is noise on the screen that
  // matters most ([[a-control-offered-where-it-cannot-work]]).
  const native = el("p", "lobby-native");
  native.hidden = true;
  actions.append(native);
  if (!isCoarsePointer()) offerNative(native);

  const seedLine = el("p", "lobby-seed");
  actions.append(seedLine);
  sheet.append(actions);
  screen.append(sheet);
  root.append(screen);

  // ONE state object for the life of the screen. Each new region is copied into
  // it field by field rather than replacing it, so the diorama's renderer keeps
  // its pools and only rebuilds what changed — the same trick `game.js` uses to
  // load a save without reloading the page.
  let previewState;
  let diorama;

  function regenerate() {
    world = generateWorld(defaultOptions(optionsFor(choices)));
    if (world.ok) {
      if (!previewState) {
        previewState = world.state;
        diorama = createDiorama(stageCanvas, previewState, {
          // An explicit choice beats the OS preference; `data-motion` carries
          // whichever won (slice N13).
          motion: document.documentElement.dataset.motion !== "reduced"
            && !(prefersReducedMotion() && !document.documentElement.dataset.motion),
        });
      } else {
        for (const key of Object.keys(previewState)) delete previewState[key];
        Object.assign(previewState, world.state);
        diorama?.regionChanged();
      }
    }
    render();
  }

  function render() {
    for (const [field, buttons] of buttonsByRow) {
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(button.dataset.value === String(choices[field])));
      }
    }
    seedLine.textContent = t("lobby.seedIs", { seed: choices.seed });
    if (!world?.ok) {
      // Worldgen re-rolls the seed several times before giving up, so this is
      // a genuinely impossible combination — every dry style on a water-only
      // request, say — not bad luck.
      regionName.textContent = t("lobby.region.none");
      regionFacts.textContent = "";
      regionProblem.hidden = false;
      regionProblem.textContent = t("lobby.region.problem", { reason: world?.reason ?? "" });
      start.disabled = true;
      return;
    }
    regionProblem.hidden = true;
    start.disabled = false;
    // The engine names the region as a KEY, and always has — nothing had ever
    // rendered it, so the twenty-five `region.*` keys went untranslated until
    // this screen needed them (P18 audit).
    regionName.textContent = t(world.nameKey);
    const d = world.description;
    regionFacts.textContent = t("lobby.region.facts", {
      buildable: d.buildablePercent,
      water: d.waterPercent,
      forest: d.forestPercent,
    });
  }

  regenerate();

  return {
    get choices() { return { ...choices }; },
    get world() { return world; },
    /** The link that reproduces this city, for the address bar. */
    link: () => paramsForChoices(choices),
    dispose() { diorama?.dispose(); diorama = undefined; root.innerHTML = ""; },
  };
}
