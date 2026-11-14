// What a player can change about the game, as data.
//
// The pure half of the settings panel, shaped like `lobby/options-model.js`
// because it is the same kind of thing: rows of choices, a sanitiser, and no
// DOM. `test/settings.test.js` walks it.
//
// **Only settings that do something are here.** Sound and its two volumes
// arrived with slice 4.4 and are now real. `settings.style` is not offered
// (ruling 022 settled the style, so the picker would have one entry) and
// neither is `settings.volume.music` — there is no composed music, and a
// volume slider for silence is a control that changes nothing, which is the
// exact failure the P18 audit was about.

import { SKINS, DEFAULT_SKIN, isSkin, skinAttribute } from "./skins.js";
import { TIERS, tierFor } from "../world/config.js";

export { SKINS, TIERS };

export const LANGUAGES = [
  // Named in their own language. A language picker that translates its own
  // options is unusable to the person who needs it: someone stranded in a
  // language they cannot read is looking for the word "Norsk".
  { value: "en", label: "English" },
  { value: "no", label: "Norsk" },
];

export const CONTRAST = [
  { value: "normal", labelKey: "settings.off" },
  { value: "high", labelKey: "settings.on" },
];

/** `auto` leaves it to `prefers-reduced-motion`. The explicit settings exist
 * because the OS preference is a blunt instrument — someone may want the system
 * default everywhere else and full motion here, or the reverse. */
export const MOTION = [
  { value: "auto", labelKey: "settings.auto" },
  { value: "reduced", labelKey: "settings.on" },
  { value: "full", labelKey: "settings.off" },
];

/** Low / Medium / High (ruling 040). Rendering only — the tier never reaches a
 * command, the map size or the simulation, because a tier that changed the sim
 * would be hashed state and two players on different tiers would desync on the
 * first month tick. */
export const QUALITY = [
  { value: "low", labelKey: "settings.quality.low" },
  { value: "medium", labelKey: "settings.quality.medium" },
  { value: "high", labelKey: "settings.quality.high" },
];

/** The projection (ruling 034). Perspective is the play camera; orthographic
 * stays for the phone and for anyone who prefers a diagram. */
export const CAMERA = [
  { value: "city", labelKey: "settings.camera.perspective" },
  { value: "ortho", labelKey: "settings.camera.orthographic" },
];

/** Time of day (E6, spec §7.3). `auto` lets the game clock choose; the other
 * three pin it. Default `day`, because plan.md §6 wants the cycle off until it
 * is stable and a player who has not asked for night should not get it. */
export const TIME = [
  { value: "day", labelKey: "settings.time.day" },
  { value: "sunset", labelKey: "settings.time.sunset" },
  { value: "night", labelKey: "settings.time.night" },
  { value: "rain", labelKey: "settings.time.rain" },
  { value: "auto", labelKey: "settings.time.auto" },
];

/** The render style (ruling 033: painted is the target). It was reachable only
 * through `?style=` until R2 — a capability with no control is not a feature
 * (ruling 026), and two of the three styles were in that state. A change needs
 * a renderer rebuild, because the style decides the materials. */
export const STYLE = [
  { value: "plain", labelKey: "settings.style.plain" },
  { value: "painted", labelKey: "settings.style.painted" },
  { value: "pixel", labelKey: "settings.style.pixel" },
];

export const SOUND = [
  { value: true, labelKey: "settings.sound.on" },
  { value: false, labelKey: "settings.sound.off" },
];

/** Edge scrolling: the pointer at the canvas edge pans (K3, A59).
 *
 * **On by default**, which is Kjell's answer rather than Q82's assumption — he
 * asked for "edge scrolling when using mouse", so the row is an OFF switch for
 * the case that made it a question at all: it fights a trackpad, where the
 * pointer reaches the edge on the way to somewhere else. */
export const EDGE_SCROLL = [
  { value: true, labelKey: "settings.edgeScroll.on" },
  { value: false, labelKey: "settings.edgeScroll.off" },
];

/** The first-run controls overlay (K3, A58). Shown once, dismissed with "don't
 * show this again", and brought back from here — which is the half of Kjell's
 * answer that is easy to leave out and impossible to discover without. */
export const CONTROLS_CARD = [
  { value: true, labelKey: "settings.controlsCard.on" },
  { value: false, labelKey: "settings.controlsCard.off" },
];

/** Four steps rather than a slider: a range input is a poor keyboard target
 * and the difference between 62 and 68 is not a difference anyone hears. */
export const LEVELS = [
  { value: 0, labelKey: "settings.level.off" },
  { value: 35, labelKey: "settings.level.quiet" },
  { value: 70, labelKey: "settings.level.normal" },
  { value: 100, labelKey: "settings.level.loud" },
];

/** The four blocks the rows are read in (CG100).
 *
 * Thirteen ungrouped rows were 1,304 px of content in a 440 px modal — 34% of
 * itself at 1024x480, with the Close button six rows below a fold that has no
 * scrollbar to announce it. A group is also what makes the two-column layout
 * legal: a column may break between groups and must not break between a row
 * and its own choices, which is one `break-inside` rule because the groups are
 * elements.
 *
 * Contrast and motion sit under Look rather than in an accessibility group of
 * their own: they change how the game LOOKS, and a block named for who it is
 * for rather than for what it does is one people skip. */
export const SETTING_GROUPS = [
  { key: "look", labelKey: "settings.group.look" },
  { key: "play", labelKey: "settings.group.play" },
  { key: "sound", labelKey: "settings.group.sound" },
  { key: "language", labelKey: "settings.group.language" },
];

export const SETTING_ROWS = [
  { field: "quality", group: "look", labelKey: "settings.quality", choices: QUALITY },
  { field: "camera", group: "look", labelKey: "settings.camera", choices: CAMERA },
  { field: "time", group: "look", labelKey: "settings.time", choices: TIME },
  { field: "style", group: "look", labelKey: "settings.style", choices: STYLE },
  { field: "skin", group: "look", labelKey: "settings.skin", choices: SKINS },
  { field: "contrast", group: "look", labelKey: "settings.highContrast", choices: CONTRAST },
  { field: "motion", group: "look", labelKey: "settings.reducedMotion", choices: MOTION },
  { field: "edgeScroll", group: "play", labelKey: "settings.edgeScroll", choices: EDGE_SCROLL },
  { field: "controlsCard", group: "play", labelKey: "settings.controlsCard", choices: CONTROLS_CARD },
  { field: "sound", group: "sound", labelKey: "settings.sound", choices: SOUND },
  { field: "volumeEffects", group: "sound", labelKey: "settings.volume.effects", choices: LEVELS },
  { field: "volumeAmbience", group: "sound", labelKey: "settings.volume.ambience", choices: LEVELS },
  { field: "locale", group: "language", labelKey: "settings.language", choices: LANGUAGES },
];

/** The panel's shape: the groups in order, each with its own rows. Derived
 * rather than written twice, so a row whose group nobody declared is a row the
 * panel cannot draw and `test/settings.test.js` names. */
export function settingGroups() {
  return SETTING_GROUPS.map((group) => ({
    ...group,
    rows: SETTING_ROWS.filter((row) => row.group === group.key),
  }));
}

/** `deviceClassName` comes from `capabilities.js`, which touches `navigator`;
 * this module stays pure and is handed the answer. */
export function defaultSettings(locale = "en", deviceClassName = "desktop", coarsePointer = false) {
  return {
    locale: LANGUAGES.some((l) => l.value === locale) ? locale : "en",
    quality: tierFor(deviceClassName),
    // Orthographic on a coarse pointer: a phone is the case ruling 006 was
    // protecting, and a perspective orbit on a small screen with a finger is
    // harder to aim than a diagram.
    camera: coarsePointer ? "ortho" : "city",
    contrast: "normal",
    motion: "auto",
    time: "day",
    // `painted` where there is a machine for it — the ink is two full-screen
    // passes over a depth texture — and `plain` everywhere else.
    style: tierFor(deviceClassName) === "high" ? "painted" : "plain",
    // Sound ON by default, at a level that does not startle. A browser will not
    // let it make a noise until the player interacts anyway, so defaulting it
    // off would mean two decisions before the game says anything.
    sound: true,
    volumeEffects: 70,
    volumeAmbience: 35,
    skin: DEFAULT_SKIN,
    // On for a mouse and off for a finger: a coarse pointer has no hover, so
    // there is nothing to rest against an edge — touch gets the border pull
    // instead, which needs no setting because it is a drag like any other.
    edgeScroll: !coarsePointer,
    // Shown until it is dismissed. `true` means "there is still something to
    // show", so a fresh browser gets the card and a returning player does not.
    controlsCard: true,
  };
}

/** Forces stored settings back inside the legal values.
 *
 * What comes out of `localStorage` was written by an older build, or by hand,
 * or is corrupt. An unrecognised value falls back rather than throwing: a bad
 * preference must never be a game that will not start. */
export function sanitiseSettings(given = {}, locale = "en", deviceClassName = "desktop", coarsePointer = false) {
  const base = defaultSettings(locale, deviceClassName, coarsePointer);
  const pick = (choices, value, fallback) =>
    (choices.some((c) => c.value === value) ? value : fallback);
  return {
    locale: pick(LANGUAGES, given.locale, base.locale),
    quality: pick(QUALITY, given.quality, base.quality),
    camera: pick(CAMERA, given.camera, base.camera),
    time: pick(TIME, given.time, base.time),
    style: pick(STYLE, given.style, base.style),
    contrast: pick(CONTRAST, given.contrast, base.contrast),
    motion: pick(MOTION, given.motion, base.motion),
    sound: pick(SOUND, given.sound, base.sound),
    volumeEffects: pick(LEVELS, given.volumeEffects, base.volumeEffects),
    volumeAmbience: pick(LEVELS, given.volumeAmbience, base.volumeAmbience),
    skin: isSkin(given.skin) ? given.skin : base.skin,
    edgeScroll: pick(EDGE_SCROLL, given.edgeScroll, base.edgeScroll),
    controlsCard: pick(CONTROLS_CARD, given.controlsCard, base.controlsCard),
  };
}

/** What the mixer needs, and nothing else. The mixer is handed values; it never
 * sees the settings object, and it never sees state at all. */
export function mixerSettings(settings) {
  const s = sanitiseSettings(settings);
  return {
    sound: s.sound,
    volumeMaster: 100,
    volumeEffects: s.volumeEffects,
    volumeAmbience: s.volumeAmbience,
  };
}

/** The `data-*` attributes the stylesheet reads. Returned rather than applied,
 * so the decision is testable without a document.
 *
 * An empty string means "remove the attribute", which for motion hands the
 * question back to `prefers-reduced-motion`. */
export function documentAttributes(settings) {
  const s = sanitiseSettings(settings);
  return {
    contrast: s.contrast === "high" ? "high" : "",
    motion: s.motion === "auto" ? "" : s.motion,
    skin: skinAttribute(s.skin),
  };
}
