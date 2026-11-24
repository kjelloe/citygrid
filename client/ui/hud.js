// The HUD, as DOM.
//
// The thin half of the model/view split (`plan.md` §7.1). Everything it says is
// decided by `hud-model.js`, `rci-model.js`, `alerts-model.js`,
// `inspector-model.js`, `build-model.js`, `budget-model.js` and `overlays.js`,
// all pure and all tested; this turns those objects into elements and does
// nothing else. In particular it holds no opinion about whether an action is
// allowed — that is the reducer's, and a button that greys itself out on a rule
// it invented is a rule nobody else enforces.
//
// Ruling 008: every string a player reads comes from `t()`. The models hand
// over KEYS; this file is the only place that turns a key into words.
//
// Layout follows gamedesign.md §13.1: top bar, demand indicator, alert area,
// build toolbar, budget. §13.2's mobile layout is the same DOM with a different
// stylesheet, not a fork.

import { topBar, formatMoney, advanceTrend, panelSignature } from "./hud-model.js";
import { rciBars } from "./rci-model.js";
import { createAlerts, pushAlerts, expireAlerts, visibleAlerts, SEVERITY } from "./alerts-model.js";
import { inspect, ownerLine } from "./inspector-model.js";
import { OVERLAY_CHOICES, OVERLAYS, legendFor, BAND } from "./overlays.js";
import { buildMenu, isOrientable } from "./build-model.js";
import { budgetPanel, fundingRows, fundingSteps, loanSteps, repaySteps } from "./budget-model.js";
import { TOOLS } from "../input/tools.js";
import { buildingCost } from "../../engine/utilities.js";
import { rankOf } from "../../engine/unlock.js";
import { t, plural } from "../i18n.js";
import { makeRoving } from "./roving.js";
import { createCameraCluster } from "./camera-cluster.js";
import { createControlsCard } from "./controls-card.js";
import { AUTO, resolveOverlay, autoTarget } from "./auto-overlay.js";
import { TERRITORY, territoryLegend } from "./territory-model.js";
import { inboxFor, ACTIONS, ACTION_LABELS, policyChoices } from "./inbox-model.js";
import { askTargetFor, defaultOffer } from "./ask-model.js";
import { seatName, otherOwnerName } from "./seats.js";
import { rosterFor, ROSTER_ACTIONS, ROSTER_LABELS, canStart } from "./roster-model.js";
import { formatRoomCode } from "../../shared/roomcode.js";
import { qrMatrix } from "../../shared/qr.js";
import { chronicleRows } from "./chronicle-model.js";
import { PLAYER_ACTIVE, PLAYER_AFK } from "../../engine/constants.js";
import { PING_MESSAGES, PING_LABELS } from "./ping-model.js";
import { RESULT } from "../../shared/protocol.js";
import { slotLabel, cityFileStem } from "../storage/saves.js";

/** How long a status line stays up (CG32). Long enough to read a sentence
 * twice, short enough that it is gone before the player wonders whether it
 * still applies. */
const STATUS_SECONDS = 6;

const BAND_CLASS = ["good", "fair", "severe", "none"];

/** The build toolbar, grouped as §13.1 lists it. `inspect` is not a build tool
 * — it is the absence of one — so it carries no command. The building groups
 * are appended after these, generated from the catalogue. */
const GROUPS = [
  { labelKey: "group.inspect", items: [{ tool: undefined, id: "inspect", labelKey: "tool.inspect" }] },
  {
    labelKey: "group.zones",
    items: [
      { tool: "zoneResidential", labelKey: "zone.residential" },
      { tool: "zoneCommercial", labelKey: "zone.commercial" },
      { tool: "zoneIndustrial", labelKey: "zone.industrial" },
      { tool: "dezone", labelKey: "tool.dezone" },
    ],
  },
  {
    labelKey: "group.roads",
    items: [
      { tool: "road", labelKey: "tool.road" },
      { tool: "avenue", labelKey: "tool.avenue" },
    ],
  },
  { labelKey: "group.rail", items: [{ tool: "rail", labelKey: "tool.rail" }] },
  { labelKey: "group.electricity", items: [{ tool: "wire", labelKey: "tool.wire" }] },
  { labelKey: "group.water", items: [{ tool: "pipe", labelKey: "tool.pipe" }] },
  { labelKey: "group.bulldoze", items: [{ tool: "bulldoze", labelKey: "tool.bulldoze" }] },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createHud(root, {
  state, seat, controller, onOverlay, onSpeed, onUndo,
  onSave, onLoad, onExport, onImport, slots, canLoad = true,
  onQuestChoice, quests, onTax, onFunding, onLoan, onNewCity, onSettings, onStatistics, onHelp, minimap,
  onResolveRequest, onWithdrawRequest, onFileRequest, onFocusTile, onPing, onSetPolicy,
  onSetStatus, onLeaveRoom, onSay, onKick, onReady, onStart, room = undefined,
  host = 0, watching = false, canSetSpeed = true,
  onStreet, onLeaveStreet, onPhoto, onLeavePhoto, onSavePhoto,
  showControlsCard = false, onDismissControlsCard,
}) {
  root.innerHTML = "";
  const alerts = createAlerts();
  let previous = {};   // { lastTreasury, atLastTick } — CG28's two values
  /** What the player picked from the overlay menu — a name, `AUTO`, or nothing.
   * What is DRAWN is `activeOverlay()`, which is the same thing unless Auto is
   * chosen, in which case it follows the tool. */
  let chosen = AUTO;
  const activeOverlay = () => resolveOverlay(chosen, controller.tool);

  // --- top bar --------------------------------------------------------------
  const top = el("div", "hud-top");
  // §5.1: the player names their city, so the city says its name back.
  const cityName = el("strong", "hud-city", state.options.cityName);
  cityName.hidden = state.options.cityName.length === 0;
  const money = el("span", "hud-money");
  const trend = el("span", "hud-trend");
  const pop = el("span", "hud-pop");
  const date = el("span", "hud-date");
  const speedButton = el("button", "hud-speed", t("speed.paused"));
  speedButton.type = "button";
  speedButton.id = "speed";
  speedButton.addEventListener("click", () => onSpeed?.());
  // Street mode (slice E4, ruling 027: the F key must have a screen). One
  // button, two labels: it is the way in and the way back, and in street mode
  // it is the ONLY interface control left — the build rail is hidden, so a
  // player who cannot find Escape still has a way out that they can see.

  // Photo mode (slice F1, ruling 027: the P key must have a screen). The same
  // shape as the street button and for the same reason — one button, two
  // labels, and in photo mode it is the way back out of a HUD that has hidden
  // itself.
  // Street and Photo are NOT here. They are camera movements and they live on
  // the camera cluster with the rest of them (K1, ruling 042: "the mode buttons
  // moved in from the top bar so the camera has one home"). Leaving a copy in
  // the top bar would be two controls for one thing — and on a phone the bar
  // was wrapping to three rows to hold them.
  // **The speed button only where the clock is this player's** (X2d, ruling
  // 029). In a room the clock belongs to the host, so a guest's button could
  // only ever change its own label — which is what it did for the whole of X1
  // through X4: a control that is present but inert, and the rule for one of
  // those is to mark it or REMOVE it from the DOM. Hiding it will not do —
  // `reach_smoke` counts a hidden control as unreachable and `aria-disabled`
  // stops a gate clicking it (ruling 029).
  top.append(cityName, money, trend, pop, date);
  if (canSetSpeed) top.append(speedButton);

  /** The slim bar photo mode leaves behind.
   *
   * One button, because the way OUT is the same button that brought the player
   * in and it stays on screen — street mode's rule, and ruling 042 §5's "the
   * chrome does not grow". Two exits would be two things to read while framing
   * a shot. */
  const photoBar = el("div", "hud-photobar");
  photoBar.id = "photobar";
  photoBar.setAttribute("role", "toolbar");
  photoBar.setAttribute("aria-label", t("photo.bar"));
  photoBar.hidden = true;
  const photoSave = el("button", "hud-photosave", t("photo.save"));
  photoSave.type = "button";
  photoSave.id = "photo-save";
  photoSave.title = t("photo.save.hint");
  photoSave.addEventListener("click", () => onSavePhoto?.());
  /** Where a status line goes while the camera is in photo mode (CG71).
   *
   * "Picture saved." and "The picture could not be saved." are set on the
   * status line, which lives in `.hud-bottom` — and
   * `#hud[data-camera="photo"] .hud-bottom { display: none }`. So the one mode
   * that produces those two sentences is the one mode that cannot show them:
   * the player pressed Save and got silence either way. The photo bar is the
   * chrome that IS on screen down here, so the message goes where the player is
   * looking. `role="status"`, like the invite's "Copied". */
  const photoNote = el("p", "photo-note");
  photoNote.id = "photo-note";
  photoNote.setAttribute("role", "status");
  photoBar.append(photoSave, photoNote);

  // The first-run controls card (K3, A58). Shown once, dismissed for good, and
  // brought back from Settings — a free look has no button to put on a screen,
  // so being told once is what stands in for one.
  let controlsCard = createControlsCard(root, {
    shown: showControlsCard,
    onDismiss: () => onDismissControlsCard?.(),
  });

  // The camera cluster (K1, ruling 042): every camera movement on the screen,
  // in one place, in every mode. Built here so it lives and dies with the HUD
  // and is relocalised with it.
  const cluster = createCameraCluster(root, {
    controller,
    // The cluster's Street and Photo buttons are the only ones now, so they
    // come back through the HUD's own callbacks rather than straight to the
    // controller: the HUD is what says "there is no street here to stand on".
    onMode: (id) => {
      if (id === "street") {
        if (root.dataset.camera === "street") onLeaveStreet?.();
        else onStreet?.();
      } else if (id === "photo") {
        if (root.dataset.camera === "photo") onLeavePhoto?.();
        else onPhoto?.();
      }
    },
  });
  root.append(photoBar);
  // Leaving a city is how you start another one. Without it the only way to
  // play a second region was to edit the address bar (P18 audit).
  if (onNewCity) {
    const newCity = el("button", "hud-newcity", t("menu.newCity"));
    newCity.type = "button";
    newCity.id = "new-city";
    newCity.addEventListener("click", () => {
      // Confirmed, because it throws away everything since the last save and
      // the button sits next to the one that pauses.
      if (globalThis.confirm?.(t("menu.newCity.confirm")) === false) return;
      onNewCity();
    });
    top.append(newCity);
  }
  // Help, Statistics and Settings all open a panel, which is exactly what the
  // rail is for — and on a 390px phone the top bar wrapped to 138px carrying
  // them. They are built here and appended to the rail below.
  const railExtras = [
    { id: "help", labelKey: "menu.help", run: onHelp },
    { id: "statistics", labelKey: "menu.statistics", run: onStatistics },
    { id: "settings", labelKey: "menu.settings", run: onSettings },
  ].filter((entry) => entry.run);

  // --- demand ---------------------------------------------------------------
  const rci = el("div", "hud-rci");
  rci.setAttribute("aria-label", t("hud.demand"));
  const bars = new Map();
  for (const bar of rciBars(state)) {
    const wrap = el("div", "rci-bar");
    wrap.dataset.key = bar.key;
    const fill = el("i");
    const tag = el("span", undefined, bar.short);
    wrap.append(fill, tag);
    wrap.title = t(bar.labelKey);
    bars.set(bar.key, { wrap, fill });
    rci.append(wrap);
  }

  // --- alerts ---------------------------------------------------------------
  const alertList = el("ul", "hud-alerts");
  alertList.setAttribute("aria-live", "polite");
  alertList.setAttribute("aria-label", t("hud.alerts"));

  // --- toolbar --------------------------------------------------------------
  const toolbar = el("div", "hud-toolbar hud-tools");
  toolbar.id = "tools";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", t("hud.tools"));
  const buttons = [];

  function addToolButton(wrap, { tool, def, id, labelKey, cost, size }) {
    const button = el("button", def ? "tool build" : "tool");
    button.type = "button";
    button.dataset.tool = tool ?? "";
    button.dataset.id = id ?? def ?? tool;
    if (def) button.dataset.def = def;
    button.append(el("span", undefined, t(labelKey)));
    if (cost !== undefined) {
      button.append(el("small", undefined, formatMoney(cost)));
      button.title = `${t(labelKey)} · ${formatMoney(cost)} · ${size}`;
    }
    button.addEventListener("click", () => {
      // A locked building names the reason rather than arming a tool that the
      // reducer will refuse on the first tile. Not a rule of its own: the same
      // refusal, said before the click on the map instead of after it.
      if (button.dataset.locked === "true") { setResult(RESULT.LOCKED); return; }
      // Clicking the tool that is already held puts it down. With a building
      // tool the DEF has to match too, or picking a second plant would look
      // like a toggle and clear the toolbar instead.
      const same = controller.tool === tool && (def === undefined || controller.def === def);
      controller.setTool(same ? undefined : tool, def);
      // Picking a building closes the menu; it has done its job and it is
      // covering the map.
      if (def !== undefined) setBuildMenu(false);
      refresh();
    });
    buttons.push(button);
    wrap.append(button);
    return button;
  }

  for (const group of GROUPS) {
    const wrap = el("div", "tool-group");
    wrap.setAttribute("aria-label", t(group.labelKey));
    for (const item of group.items) {
      if (item.tool !== undefined && !TOOLS[item.tool]) continue;
      addToolButton(wrap, item);
    }
    toolbar.append(wrap);
  }

  const buildToggle = el("button", "tool tool-build", t("group.build"));
  buildToggle.type = "button";
  buildToggle.id = "build";
  buildToggle.setAttribute("aria-expanded", "false");
  buildToggle.setAttribute("aria-controls", "build-menu");
  buildToggle.addEventListener("click", () => setBuildMenu(buildBar.hidden));
  toolbar.append(buildToggle);

  const undoButton = el("button", "tool", t("hud.undo"));
  undoButton.type = "button";
  undoButton.id = "undo";
  // The seam answers asynchronously (W2), so the refresh waits for the city to
  // have actually changed rather than redrawing the one that was on screen.
  undoButton.addEventListener("click", () => { Promise.resolve(onUndo?.()).then(() => refresh()); });
  toolbar.append(undoButton);

  // Turning a building has a key (T), and a key is nothing on a phone — §13.2's
  // layout is this DOM with a different stylesheet, so a control that exists
  // only on the keyboard is a control half the players do not have.
  //
  // It is ADDED AND REMOVED rather than hidden. A `hidden` control has to live
  // in a container with an opener a player can click, which `reach_smoke`
  // checks and this one cannot satisfy: what brings it on screen is holding a
  // building that has an axis, not a panel. Hidden in place it was also a dead
  // stop in the roving toolbar's arrow order (`a11y_smoke`).
  const turnButton = el("button", "tool", t("hud.turn"));
  turnButton.type = "button";
  turnButton.id = "turn";
  turnButton.addEventListener("click", () => { controller.turnBuilding(); refresh(); });

  // The buildings live in a popover above the bar, opened by one button (P29).
  // They were a permanent second row of twelve, which is most of why the panel
  // had grown to half the screen.
  //
  // It carries the `hud-toolbar` class too, so a selector written against the
  // toolbar covers the buildings as well.
  const buildBar = el("div", "hud-toolbar hud-build");
  buildBar.setAttribute("role", "toolbar");
  buildBar.setAttribute("aria-label", t("group.build"));
  buildBar.id = "build-menu";
  buildBar.hidden = true;
  // Every building, at every rank: a locked one is greyed with the rank it
  // wants rather than left out (T5, A69). `refresh` is what keeps that current,
  // because the rank arrives mid-game as a quest reward.
  const lockables = [];
  for (const group of buildMenu()) {
    const wrap = el("div", "tool-group build-group");
    wrap.setAttribute("aria-label", t(group.labelKey));
    wrap.dataset.category = group.category;
    for (const item of group.items) {
      const button = addToolButton(wrap, {
        tool: "building",
        def: item.def,
        labelKey: item.labelKey,
        // Quoted at the difficulty this game is played on, not at the list
        // price, so the button and the reducer agree.
        cost: buildingCost(state, item.def),
        size: `${item.w}×${item.h}`,
      });
      if (item.unlock > 0) lockables.push({ button, item });
    }
    buildBar.append(wrap);
  }

  // --- overlays -------------------------------------------------------------
  const overlayBar = el("div", "hud-overlays");
  overlayBar.setAttribute("role", "toolbar");
  overlayBar.setAttribute("aria-label", t("hud.overlays"));
  const overlayButtons = [];
  // Auto first, and it is the default: a player who has just picked the wire
  // tool wants to see what is supplied, and should not have to ask.
  // **Territory last** (X3b, Q61): it is not one of §16's band overlays — it
  // colours buildings by their OWNER rather than giving every tile a band — so
  // it has its own label and its own legend, and `OVERLAYS` has no entry for
  // it. It is in this rail rather than beside the camera because to a player it
  // is the same question as every other overlay: what is this showing me?
  const overlayChoices = [AUTO, ...OVERLAY_CHOICES];
  for (const name of overlayChoices) {
    const button = el("button", "overlay",
      name === AUTO ? t("overlay.auto")
        : name === TERRITORY ? t("overlay.territory")
          : t(OVERLAYS[name].labelKey));
    button.type = "button";
    button.dataset.overlay = name;
    if (name === AUTO) button.append(el("small", "overlay-auto-target", ""));
    button.addEventListener("click", () => {
      chosen = chosen === name ? undefined : name;
      onOverlay?.(activeOverlay());
      refresh();
    });
    overlayButtons.push(button);
    overlayBar.append(button);
  }

  // --- budget ---------------------------------------------------------------
  //
  // §13.1's budget, reduced to the one control that matters: the rate. The
  // command has existed since the economy slice with nothing to send it, so
  // until now the tax rate was a constant the player could read about in the
  // design document and never touch.
  const budgetBar = el("div", "hud-budget");
  const opening = budgetPanel(state, seat);
  const taxLabel = el("label", "budget-label", t("budget.tax"));
  taxLabel.htmlFor = "tax";
  const taxInput = el("input");
  taxInput.type = "range";
  taxInput.id = "tax";
  taxInput.min = String(opening.min);
  taxInput.max = String(opening.max);
  taxInput.step = "1";
  taxInput.value = String(opening.rate);
  const taxValue = el("output", "budget-rate");
  taxValue.htmlFor = "tax";
  const books = el("span", "budget-books");
  /** The rate the hand is showing, while the hand is on the slider (CG36).
   *
   * This posted `setTax` on every `input` — every pointer move of a drag — and
   * then called `refresh()`, which writes the STATE's rate back into the range.
   * The command is async, so the state still held the old rate: **the thumb
   * jumped back at every move**, each further move posted another `setTax`, and
   * a fast drag could pass the room's twenty commands a second.
   *
   * So the two events are given their two jobs: `input` is the hand moving and
   * only says the number, `change` is the hand deciding and posts it once —
   * and the posted value stays on the control until the city answers.
   * `renderBudget` leaves the range alone while `taxShown` is set, which is the
   * whole of the fix — a panel must not write into the control a player is
   * holding.
   */
  let taxShown;
  taxInput.addEventListener("input", () => {
    taxShown = Number(taxInput.value);
    taxValue.textContent = t("budget.rate", { rate: taxShown });
  });
  taxInput.addEventListener("change", () => {
    const rate = Number(taxInput.value);
    // **Held until the ANSWER**, not until the release. The command is async;
    // a `refresh()` landing in between would write the city's old rate back
    // into the control and the thumb would fall back anyway — slower than
    // before, and in a room `refresh()` runs twice a second. The same shape as
    // the ping's `Promise.resolve(onPing(...)).then(() => refresh())`, and
    // bounded by the promise, so a REFUSED rate does not strand the thumb.
    taxShown = rate;
    Promise.resolve(onTax?.(rate)).then(() => {
      taxShown = undefined;
      refresh();
    });
  });
  budgetBar.append(taxLabel, taxInput, taxValue, books);

  // §9.4. A `<select>` per department rather than nine buttons: it is compact,
  // it is a native keyboard control, and it scales at 200% text without the
  // budget row becoming a second toolbar.
  const fundingSelects = new Map();
  if (onFunding) {
    for (const row of fundingRows(state)) {
      const wrap = el("label", "budget-funding");
      wrap.append(el("span", undefined, t(row.labelKey)));
      const select = document.createElement("select");
      select.dataset.service = row.service;
      select.id = `funding-${row.service}`;
      for (const step of fundingSteps()) {
        const option = document.createElement("option");
        option.value = String(step.value);
        option.textContent = t(step.labelKey, { percent: step.value });
        select.append(option);
      }
      select.value = String(row.percent);
      select.addEventListener("change", () => {
        onFunding(row.service, Number(select.value));
        refresh();
      });
      fundingSelects.set(row.service, select);
      wrap.append(select);
      budgetBar.append(wrap);
    }
  }

  // §9.5's loan (L1). Two `<select>`s and nothing else: the debt, the ceiling
  // and the month's interest are a line of text, and the decision is "how
  // much" in three steps — the same argument the funding rows make about a
  // slider, and the same keyboard target.
  const debtLine = el("span", "budget-debt");
  const loanSelects = new Map();
  if (onLoan) {
    budgetBar.append(debtLine);
    for (const [action, labelKey] of [["borrow", "budget.borrow"], ["repay", "budget.repay"]]) {
      const wrap = el("label", "budget-loan");
      wrap.append(el("span", undefined, t(labelKey)));
      const select = document.createElement("select");
      select.id = `loan-${action}`;
      select.dataset.loan = action;
      select.addEventListener("change", () => {
        const amount = Number(select.value);
        if (amount > 0) onLoan(action, amount);
        select.value = "";
        refresh();
      });
      loanSelects.set(action, select);
      wrap.append(select);
      budgetBar.append(wrap);
    }
  }

  // --- saving ---------------------------------------------------------------
  //
  // Three manual slots and the autosave, in two rows: Save to, Load from (K7).
  // It was one row of buttons that saved on click and loaded on SHIFT-click,
  // which is a control a phone does not have. Still deliberately plain: a save
  // dialog is a screen the player has to learn, and slice N5's job is that a
  // session survives a closed tab, not that it has a file manager.
  const saveBar = el("div", "hud-saves");
  saveBar.setAttribute("role", "toolbar");
  saveBar.setAttribute("aria-label", t("hud.saves"));
  const slotButtons = [];

  /** One row of slots, with what pressing one does (K7).
   *
   * **It was one row and a modifier**: a tap saved and a `shift`-click loaded,
   * so a phone could save to a slot and never load one — the lobby's
   * **Continue** reaches the autosave and nothing else — and the only thing
   * that said so was the button's `title`, which a touchscreen never shows.
   * Ruling 027 says a control needs a screen; this is the same claim one step
   * on, and `test/reachability.test.js` holds it now: no control is issued only
   * with a modifier key.
   *
   * Two rows, one tap each, the same on every device. The load row's empty
   * slots are `disabled` and say why rather than hidden: a hidden control fails
   * `reach_smoke` and an `aria-disabled` one cannot be clicked by a gate at all
   * (`a-control-that-is-present-but-inert`).
   */
  function slotRow(kind, wanted) {
    const row = el("div", `saves-row saves-${kind}`);
    row.append(el("span", "saves-label", t(kind === "save" ? "hud.saveTo" : "hud.loadFrom")));
    for (const slot of wanted) {
      const label = slotLabel(slot);
      const button = el("button", "slot", t(label.key, label.params));
      button.type = "button";
      button.dataset.slot = slot;
      button.dataset.kind = kind;
      button.id = `${kind}-${slot}`;
      button.addEventListener("click", () => (kind === "save" ? onSave?.(slot) : onLoad?.(slot)));
      slotButtons.push(button);
      row.append(button);
    }
    return row;
  }

  // The autosave is on the LOAD row only: it is written by the clock and
  // saving over it by hand would be a player taking the game's own backup away
  // from it.
  const manual = [...(slots?.manual ?? [])].filter(Boolean);
  if (manual.length > 0) saveBar.append(slotRow("save", manual));
  saveBar.append(slotRow("load", [...manual, slots?.auto].filter(Boolean)));
  /** **In a room, Load and Import are locked and say why** (CG66).
   *
   * The city is the room's: a load restarts this page's reducer and the room
   * is never told, so the page would play the save and the room would go on
   * sequencing commands into the city it has — a divergence whose only witness
   * is the monthly hash. Pressing the button used to shut the socket's door
   * instead, holding every command until a reconnect.
   *
   * Locked rather than removed, because an empty load slot is already
   * `disabled` with a reason on it (K7) and a control that vanishes is one a
   * player cannot find again; `data-locked` is what a gate reads, because
   * `disabled` alone cannot tell "the room owns this" from "nothing saved
   * here". Save and Export stay: a copy of the room's city costs the room
   * nothing. */
  function lockForRoom(node) {
    node.disabled = true;
    node.dataset.locked = "room";
    node.title = t("hud.roomOwnsCity");
  }
  // At build time as well as in `setSlots`: the summaries are read from
  // IndexedDB and arrive a microtask or two after the drawer exists, and a
  // button that is pressable for that long is pressable.
  if (!canLoad) {
    for (const button of slotButtons) {
      if (button.dataset.kind === "load") lockForRoom(button);
    }
  }
  const exportButton = el("button", "slot", t("hud.export"));
  exportButton.type = "button";
  exportButton.id = "export";
  exportButton.addEventListener("click", () => {
    const text = onExport?.();
    if (!text) return;
    // A data: URL rather than a Blob, so this works in a sandboxed frame too.
    const link = document.createElement("a");
    link.href = `data:application/json;charset=utf-8,${encodeURIComponent(text)}`;
    // **Named after the city, like the picture** (CG74's other end). This was
    // `citygrid-<epoch ms>.json`: unique, and no help at all to a player with
    // three cities trying to find the right file. One helper, so the save and
    // the photo cannot disagree about what a city is called.
    link.download = `${cityFileStem(state, { prefix: "citygrid-" })}.json`;
    link.click();
  });
  const importInput = el("input");
  importInput.type = "file";
  importInput.accept = "application/json,.json";
  importInput.id = "import";
  importInput.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    onImport?.(await file.text());
    importInput.value = "";
  });
  const importLabel = el("label", "slot", t("hud.import"));
  importLabel.append(importInput);
  if (!canLoad) {
    lockForRoom(importInput);
    // The label is what a player presses; a `<label>` has no `disabled`, so it
    // carries the reason and the class the stylesheet greys out.
    importLabel.dataset.locked = "room";
    importLabel.title = t("hud.roomOwnsCity");
  }
  saveBar.append(exportButton, importLabel);

  // --- the advisor ----------------------------------------------------------
  //
  // §11.2: short dialogue panels rather than scenes that interrupt play. So the
  // advisor is a card that sits in the corner saying one thing, with the
  // objective under it — never a modal, never something to dismiss before you
  // can build again.
  const advisor = el("div", "hud-advisor");
  advisor.hidden = true;
  // Quests the player has waved away. Kept here rather than in state: which
  // cards you have read is about you, not about the city, and hashing it would
  // make two players disagree about the world (P32).
  const dismissed = new Set();

  const status = el("div", "hud-status");
  status.setAttribute("aria-live", "polite");

  const legend = el("div", "hud-legend");
  const readout = el("div", "hud-readout");
  readout.setAttribute("aria-live", "polite");

  // --- inspector ------------------------------------------------------------
  const inspector = el("div", "hud-inspector");
  inspector.hidden = true;

  /** The X. Every panel that appears on its own has to be dismissable by the
   * player who did not ask for it (P32). */
  function closeButton(labelKey, onClose) {
    const button = el("button", "panel-close", "×");
    button.type = "button";
    button.setAttribute("aria-label", t(labelKey));
    button.addEventListener("click", onClose);
    return button;
  }

  // The minimap (§13.3, "optional minimap" — so it toggles, and remembers).
  const minimapBox = el("div", "hud-minimap");
  let minimapCanvas;
  if (minimap) {
    minimapCanvas = el("canvas", "minimap-canvas");
    minimapCanvas.id = "minimap";
    // A picture, so it is not a tab stop and handles no keys (ruling 028).
    minimapCanvas.setAttribute("role", "img");
    minimapCanvas.setAttribute("aria-label", t("hud.minimap"));
    const toggle = el("button", "minimap-toggle", t("hud.minimap.hide"));
    toggle.type = "button";
    toggle.id = "minimap-toggle";
    toggle.setAttribute("aria-expanded", "true");
    toggle.addEventListener("click", () => {
      const showing = minimapCanvas.hidden;
      minimapCanvas.hidden = !showing;
      toggle.textContent = t(showing ? "hud.minimap.hide" : "hud.minimap.show");
      toggle.setAttribute("aria-expanded", String(showing));
    });
    minimapBox.append(minimapCanvas, toggle);
  }

  // --- the left rail and its drawers ---------------------------------------
  //
  // Overlays, the budget and saving were three permanent rows in the bottom
  // panel; the panel had grown to 55% of a phone screen (P29, and Q21 in
  // dev-questions.md). Each is now a button on a rail with a drawer behind it:
  // one is open at a time, and none is open by default.
  const rail = el("div", "hud-rail");
  rail.setAttribute("role", "toolbar");
  rail.setAttribute("aria-label", t("hud.rail"));
  const drawer = el("div", "hud-drawer");
  drawer.hidden = true;
  const drawerTitle = el("h2", "drawer-title");
  const drawerBody = el("div", "drawer-body");
  const drawerClose = el("button", "drawer-close", t("hud.close"));
  drawerClose.type = "button";
  drawerClose.id = "drawer-close";
  drawerClose.addEventListener("click", () => openDrawer(undefined));
  drawer.append(drawerTitle, drawerBody, drawerClose);

  // --- the request inbox (X3b) ----------------------------------------------
  //
  // Five commands have had handlers since X3a and no way for a player to issue
  // them. This is the control for three of them. It is a drawer like the others
  // rather than a dialog, because a player answers a request while looking at
  // the ground it is about.
  const inboxBar = el("div", "hud-inbox");

  // --- chat (X3b) -----------------------------------------------------------
  //
  // Not the city: a line never reaches the reducer, so it is held here, in the
  // panel, and a player who reloads starts with an empty one. That is the right
  // trade for something that cannot desync anybody.
  const chatBar = el("div", "hud-chat");
  const chatLog = el("ol", "chat-log");
  const chatForm = el("form", "chat-say");
  const chatField = document.createElement("input");
  chatField.type = "text";
  chatField.id = "chat-text";
  chatField.maxLength = 240;
  chatField.autocomplete = "off";
  const chatSend = el("button", "chat-send", t("chat.send"));
  chatSend.type = "submit";
  chatSend.id = "chat-send";
  chatForm.append(chatField, chatSend);
  chatBar.append(chatLog, chatForm);
  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = chatField.value;
    chatField.value = "";
    if (text.trim().length > 0) onSay?.(text);
  });

  /** A line somebody said. **`textContent`, never markup** — the server caps
   * and sanitises on the way in and this is the other half of that promise
   * (CLAUDE.md: render player text as plain text). Appended rather than
   * redrawn, so nothing is detached under a cursor. */
  function addChatLine({ seat: from, text }) {
    const line = el("li", "chat-line");
    line.append(el("span", "chat-who", seatName(state, from)), el("span", "chat-text", text));
    chatLog.append(line);
    while (chatLog.childElementCount > 60) chatLog.firstElementChild.remove();
    chatLog.scrollTop = chatLog.scrollHeight;
  }

  // --- who is in the room (X4) ----------------------------------------------
  //
  // The last two commands with handlers and no control, and the home of the two
  // events the census has been holding "pending the roster". Built from
  // `state.players`, which every client already has identically.
  const rosterBar = el("div", "hud-roster");
  let rosterSignature;

  /** The join link as a canvas, or `undefined` when there is nothing to draw —
   * which a caller shows as the code in words alone rather than as a broken
   * picture (X2d). A canvas rather than 841 elements: a module is a filled
   * rectangle and the whole code is one node. */
  function qrPicture(url, pixel) {
    const code = url ? qrMatrix(url) : undefined;
    if (!code) return undefined;
    const quiet = 4;                                  // the standard's margin
    const span = (code.size + quiet * 2) * pixel;
    const canvas = el("canvas", "roster-qr");
    canvas.width = span;
    canvas.height = span;
    canvas.dataset.modules = String(code.size);
    // A label, because a canvas is invisible to a screen reader and the code
    // in words is the same information.
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", t("roster.qr"));
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    // Light first and dark on top: the quiet margin is part of the code, and a
    // transparent canvas on a dark skin is a QR nothing can read.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, span, span);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < code.size; r += 1) {
      for (let c = 0; c < code.size; c += 1) {
        if (code.modules[r * code.size + c]) {
          ctx.fillRect((c + quiet) * pixel, (r + quiet) * pixel, pixel, pixel);
        }
      }
    }
    return canvas;
  }

  /**
   * The code, a way to hand it over, and (in the lobby) the QR (X2d, K6b).
   *
   * **Copy link** is K6b: the address bar has been the invitation since X2c and
   * nothing copied it, which on a phone is the hardest thing on the screen to
   * do by hand. `navigator.share` where the browser has it — that is the sheet
   * a phone opens, with the messaging apps in it — and the clipboard otherwise.
   * The confirmation is `role="status"` so a screen reader hears it happen
   * (ruling 028), and it goes back to the label after two seconds because a
   * button stuck on "Copied" cannot be pressed again with any confidence.
   *
   * Shown after the room starts too, where there used to be nothing: a host
   * with `lateJoin` on can still invite somebody, and the code was only ever on
   * screen before the start.
   */
  function inviteBlock(lobby, { qr = false } = {}) {
    const invite = el("div", "roster-invite");
    invite.append(el("p", "roster-code", formatRoomCode(lobby.code)));
    if (lobby.join) {
      const copy = el("button", "roster-copy", t("roster.copy"));
      copy.type = "button";
      copy.id = "roster-copy";
      copy.dataset.url = lobby.join;
      const said = el("p", "roster-copied");
      said.setAttribute("role", "status");
      let saidTimer;
      copy.addEventListener("click", async () => {
        const shared = await share(lobby.join);
        said.textContent = t(shared ? "roster.shared" : "roster.copied");
        globalThis.clearTimeout(saidTimer);
        saidTimer = globalThis.setTimeout(() => { said.textContent = ""; }, 2000);
      });
      invite.append(copy, said);
    }
    if (qr) {
      const picture = qrPicture(lobby.join, 4);
      if (picture) invite.append(picture);
    }
    return invite;
  }

  /** Hands a URL to whatever this device uses to pass things on. Returns
   * whether the share sheet took it, so the words can say which happened — and
   * swallows the cancel, because a player who closed the sheet has not hit an
   * error. */
  async function share(url) {
    try {
      if (navigator.share) { await navigator.share({ url }); return true; }
      await navigator.clipboard?.writeText(url);
    } catch { /* cancelled, or no permission: the code is still on screen */ }
    return false;
  }

  function renderRoster() {
    if (!onSetStatus) return;
    const lobby = room?.();
    const rows = rosterFor(state, seat, host, lobby);
    const starting = canStart(seat, host, lobby);
    // The same guard the inbox and the alert list have: `refresh()` runs twice
    // a second in a room, and a row rebuilt under the cursor cannot be pressed.
    const signature = `${starting}|${lobby?.started}|`
      + rows.map((r) => `${r.seat}:${r.status}:${r.name}:${r.ready}:${r.actions.join(",")}`).join("|");
    if (signature === rosterSignature) return;
    rosterSignature = signature;
    rosterBar.innerHTML = "";
    // **Before the room starts, the roster is the lobby** (X2d). The host's
    // start goes above the seats because it is the one thing that ends the
    // waiting; everybody else is told what they are waiting for, which is the
    // half a player with no button needs.
    if (lobby?.started === false) {
      // **The code, and a QR of the link** (X2d, Q5 → A11). The code has only
      // ever been in the address bar, which is where a host finds it to send —
      // and the person standing next to them with a phone cannot be sent
      // anything. The QR is hand-rolled (`shared/qr.js`) because the client has
      // no runtime dependencies and will not grow one for a picture.
      if (lobby.code) rosterBar.append(inviteBlock(lobby, { qr: true }));
      if (starting) {
        const go = el("button", "roster-start", t("roster.start"));
        go.type = "button";
        go.addEventListener("click", () => Promise.resolve(onStart?.()).then(() => refresh()));
        rosterBar.append(go);
      } else {
        rosterBar.append(el("p", "roster-waiting", t("roster.waiting")));
      }
    } else if (lobby?.code) {
      // The room is running, and a host with `lateJoin` on can still invite
      // somebody. The QR is the lobby's — it is 150 px of a drawer — but the
      // code and the link belong on the roster for as long as the room does.
      rosterBar.append(inviteBlock(lobby));
    }
    for (const row of rows) {
      const item = el("div", `roster-row${row.you ? " you" : ""}`);
      item.dataset.seat = String(row.seat);
      const swatch = el("i", "swatch");
      swatch.style.background = `#${row.colour.toString(16).padStart(6, "0")}`;
      item.append(swatch, el("span", "roster-name", row.name),
        el("span", "roster-status", row.ready ? t("roster.ready") : t(row.statusKey)));
      for (const action of row.actions) {
        const button = el("button", `roster-${action}`, t(ROSTER_LABELS[action]));
        button.type = "button";
        button.dataset.action = action;
        button.addEventListener("click", () => {
          const done = action === ROSTER_ACTIONS.LEAVE ? onLeaveRoom?.()
            : action === ROSTER_ACTIONS.REMOVE ? onKick?.(row.seat)
              : action === ROSTER_ACTIONS.READY ? onReady?.(true)
                : action === ROSTER_ACTIONS.NOT_READY ? onReady?.(false)
                  : onSetStatus?.(action === ROSTER_ACTIONS.AWAY ? PLAYER_AFK : PLAYER_ACTIVE);
          Promise.resolve(done).then(() => refresh());
        });
        item.append(button);
      }
      rosterBar.append(item);
    }
  }

  // **What happened while you were away** (X4h). Built from `state.chronicle`,
  // which is hashed state and therefore the same on every client — the alert
  // list is the feed and this is the RECORD, and the difference is that a
  // player who closed the tab still has this one.
  const chronicleBar = el("div", "hud-chronicle");
  let chronicleSignature;

  function renderChronicle() {
    const rows = chronicleRows(state);
    // The same guard the inbox, the roster and the alert list have: `refresh()`
    // runs twice a second in a room, and a row rebuilt under the cursor cannot
    // be pressed.
    // **Everything the row draws** (CG34). This was `tick:textKey:name:other`,
    // which leaves the PLACE out — so a row whose place changed kept its old
    // jump target and took the camera somewhere it no longer meant.
    const signature = panelSignature(rows);
    if (signature === chronicleSignature) return;
    chronicleSignature = signature;
    chronicleBar.innerHTML = "";
    if (rows.length === 0) {
      chronicleBar.append(el("p", "chronicle-empty", t("chronicle.empty")));
      return;
    }
    for (const row of rows) {
      const line = el("div", "chronicle-row");
      const words = t(row.textKey, { name: row.name, other: row.other ?? "" });
      if (row.at && onFocusTile) {
        // A row with a place is a button that takes the camera there, which is
        // the shape a ping row already has in the alert list.
        const go = el("button", "chronicle-at", words);
        go.type = "button";
        go.addEventListener("click", () => onFocusTile(row.at));
        line.append(go);
      } else {
        line.append(el("span", undefined, words));
      }
      chronicleBar.append(line);
    }
  }

  const DRAWERS = [
    { key: "overlays", labelKey: "hud.overlays", body: overlayBar },
    { key: "budget", labelKey: "budget.tax", body: budgetBar },
    { key: "saves", labelKey: "hud.saves", body: saveBar },
  ];
  // Only when there is somebody to exchange requests WITH. In singleplayer the
  // inbox can never have a row in it, and a drawer that is always empty is a
  // control that teaches the player to ignore the rail.
  if (onResolveRequest) {
    DRAWERS.push({ key: "inbox", labelKey: "hud.inbox", body: inboxBar });
  }
  if (onSetStatus) {
    DRAWERS.push({ key: "roster", labelKey: "hud.roster", body: rosterBar });
  }
  // Only when the ROOM has chat on: `chatEnabled` is off by default, which is
  // the right default for a room anybody can join with a code, and a panel that
  // can never carry anything is a control that teaches the player to ignore the
  // rail.
  if (onSay) {
    DRAWERS.push({ key: "chat", labelKey: "hud.chat", body: chatBar });
  }
  // Always: a singleplayer city has a history too — disasters, and the seat
  // joining at the start — and a record that only existed in a room would be
  // the one a returning player is most likely to be without.
  //
  // One word, like every other rail label. The rail is a flex COLUMN and its
  // width is the widest button's, so "What happened" widened the whole strip
  // from one sampled column to two and took `reach_smoke` from 351 to 331 of
  // 403 — the chrome share is shared, which is `chrome-share-is-a-union` from
  // the other end.
  DRAWERS.push({ key: "chronicle", labelKey: "hud.chronicle", body: chronicleBar });
  let openKey;
  const railButtons = [];
  for (const entry of DRAWERS) {
    const button = el("button", "rail-button", t(entry.labelKey));
    button.type = "button";
    button.dataset.drawer = entry.key;
    button.id = `rail-${entry.key}`;
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => openDrawer(openKey === entry.key ? undefined : entry.key));
    railButtons.push(button);
    rail.append(button);
  }

  // Every body is mounted once and hidden, never detached. Emptying the drawer
  // removed `#tax` and the save slots from the document, so `refresh()` and
  // anything else holding a reference was writing to orphans.
  for (const entry of DRAWERS) {
    entry.body.hidden = true;
    drawerBody.append(entry.body);
  }

  // The dialogs, after a rule. They open a modal rather than a drawer, so they
  // are marked as a separate group rather than pretending to be drawers.
  if (railExtras.length > 0) {
    const extras = el("div", "rail-extras");
    for (const entry of railExtras) {
      const button = el("button", "rail-button", t(entry.labelKey));
      button.type = "button";
      button.id = entry.id;
      button.addEventListener("click", () => entry.run());
      extras.append(button);
    }
    rail.append(extras);
  }

  function openDrawer(key) {
    openKey = key;
    const entry = DRAWERS.find((d) => d.key === key);
    drawer.hidden = entry === undefined;
    for (const other of DRAWERS) other.body.hidden = other !== entry;
    if (entry) drawerTitle.textContent = t(entry.labelKey);
    for (const button of railButtons) {
      button.setAttribute("aria-expanded", String(button.dataset.drawer === key));
    }
    refresh();
  }

  /** Closes the popover on Escape and on a press anywhere outside it (CG23).
   *
   * It opened and closed through the Build button and nothing else, and picking
   * a building closed it — so Escape put the TOOL down and left the popover
   * covering the map, with the rail and the advisor hidden behind it
   * (`side.hidden`, `aside.hidden`), until the player found the one button that
   * would take it away. A press on the city did nothing either.
   *
   * Escape is not `preventDefault`ed: the controller's own Escape puts the tool
   * down, which is what a player pressing it expects to happen as well.
   */
  const onBuildMenuEscape = (event) => {
    if (event.key !== "Escape" || buildBar.hidden) return;
    setBuildMenu(false);
    buildToggle.focus();
  };
  const onPressOutsideBuildMenu = (event) => {
    if (buildBar.hidden) return;
    const target = event.target;
    if (buildBar.contains(target) || buildToggle.contains(target)) return;
    setBuildMenu(false);
  };
  globalThis.document?.addEventListener?.("keydown", onBuildMenuEscape);
  globalThis.document?.addEventListener?.("pointerdown", onPressOutsideBuildMenu);

  function setBuildMenu(open) {
    buildBar.hidden = !open;
    buildToggle.setAttribute("aria-expanded", String(open));
    // The rail and the advisor column both reach down into the band the popover
    // opens into — the rail over its first buildings, the advisor over its
    // last. Both are transient chrome and only one is wanted at a time, so both
    // step aside; otherwise those buildings cannot be clicked at all.
    side.hidden = open;
    aside.hidden = open;
    // **And the camera cluster, which nobody knew reached into it** (CG22).
    // While the popover was one row 3,359 px wide this never came up; wrapped,
    // it is as tall as the catalogue and the pad sits on top of its bottom
    // right. `waterTreatment` could not be clicked at all — the pad took the
    // press. The same argument as the rail's: transient chrome, one at a time.
    cluster.node.hidden = open;
    if (open) openDrawer(undefined);
  }

  const bottom = el("div", "hud-bottom");
  // **A watcher gets no tools** (X4e). Absent rather than inert: a watcher who
  // clicked Road would be refused by the reducer — correctly, since seat 0 is
  // nature — and a toolbar that only ever says no is the "present but inert"
  // control ruling 029 is about. Everything that READS the city stays: the
  // overlays, the minimap, the inspector, the alerts and the roster.
  bottom.append(rci, alertList, readout);
  if (!watching) bottom.append(toolbar, buildBar);
  bottom.append(legend, status);
  // Rail and drawer side by side in one strip: the drawer used to be laid over
  // the same left edge, so opening one covered the buttons that open them.
  const side = el("div", "hud-side");
  side.append(rail, drawer);

  // The advisor and the inspector share the right-hand column, stacked. The
  // advisor was at the top of the LEFT edge, which is exactly where the rail
  // went — so the tutorial guide, the first thing a new player reads, ended up
  // underneath the overlay buttons.
  const aside = el("div", "hud-aside");
  aside.append(advisor, inspector);
  // --- asking, when a demolish is refused (X3b) -----------------------------
  //
  // The door is the refusal itself: a player drags Demolish across ground they
  // do not own, the reducer says `notOwner`, and instead of only a toast the
  // game offers to ask. No new tool, and the player is already looking at the
  // ground in question. Hidden until there is something to offer, and it is
  // the only panel in the HUD that appears by itself — so it closes on its own
  // button and on the next refusal that is not this one.
  const askPanel = el("div", "hud-ask");
  askPanel.hidden = true;
  askPanel.id = "ask";
  const askWhat = el("p", "ask-what");
  const askFields = el("div", "ask-fields");
  const askTitle = document.createElement("input");
  const askReason = document.createElement("input");
  const askOffer = document.createElement("input");
  askTitle.type = "text";
  askTitle.id = "ask-title";
  askTitle.maxLength = 64;
  askReason.type = "text";
  askReason.id = "ask-reason";
  askReason.maxLength = 240;
  askOffer.type = "number";
  askOffer.id = "ask-offer";
  askOffer.min = "0";
  askOffer.step = "10";
  for (const [input, labelKey] of [[askTitle, "ask.title"], [askReason, "ask.reason"], [askOffer, "ask.offer"]]) {
    const wrap = el("label", "ask-field");
    wrap.append(el("span", undefined, t(labelKey)));
    wrap.append(input);
    askFields.append(wrap);
  }
  const askSend = el("button", "ask-send", t("ask.send"));
  askSend.type = "button";
  askSend.id = "ask-send";
  // **The other thing a player might want** (§25.4): not everything somebody
  // else built is in the way. A report tells them and asks for nothing, which
  // is the civil outlet the design names — and the same panel files it, because
  // it arrives at the same moment and already knows whose ground it is.
  const askReport = el("button", "ask-report", t("ask.report"));
  askReport.type = "button";
  askReport.id = "ask-report";
  const askCancel = el("button", "ask-cancel", t("ask.cancel"));
  askCancel.type = "button";
  askCancel.id = "ask-cancel";
  const askDifference = el("p", "ask-difference", t("ask.difference"));
  /** Why the room would not take it (CG39). `role="alert"`, because it appears
   * in answer to a press the player has just made and they are looking at the
   * panel, not at the status line. */
  const askProblem = el("p", "ask-problem");
  askProblem.id = "ask-problem";
  askProblem.setAttribute("role", "alert");
  askProblem.hidden = true;
  askPanel.append(askWhat, askFields, el("div", "ask-actions"), askProblem, askDifference);
  askPanel.querySelector(".ask-actions").append(askSend, askReport, askCancel);
  let asking;

  function closeAsk() {
    asking = undefined;
    askPanel.hidden = true;
    askProblem.hidden = true;
    askProblem.textContent = "";
    delete askProblem.dataset.result;
    askSend.disabled = false;
    askReport.disabled = false;
  }
  askCancel.addEventListener("click", () => closeAsk());

  function fileAsk(kind) {
    if (!asking) return;
    const sent = onFileRequest?.({
      kind,
      runs: asking.runs,
      title: askTitle.value,
      reason: askReason.value,
      // The reducer caps and sanitises all three; this only carries what was
      // typed (CLAUDE.md's multiplayer invariants).
      //
      // **A report offers nothing**, whatever is in the field: nobody is paying
      // somebody to be told about a smell, and a number carried into a record
      // that cannot spend it would show up in the owner's inbox as an offer
      // they can never take.
      offer: kind === "nuisance" ? 0 : Math.max(0, Math.floor(Number(askOffer.value) || 0)),
    });
    // **The panel stays until the room answers** (CG39). It used to close here,
    // one line before the answer arrived, and the answer was thrown away — so a
    // request the room REFUSED (`rateLimited` at three pending between one
    // pair, or `invalid`) disappeared without a word and the player believed it
    // had been sent. A refusal is the one outcome this panel exists to report.
    askProblem.hidden = true;
    askSend.disabled = true;
    askReport.disabled = true;
    Promise.resolve(sent).then((outcome) => {
      askSend.disabled = false;
      askReport.disabled = false;
      const result = outcome?.result;
      if (result === undefined || result === RESULT.OK) {
        closeAsk();
        refresh();
        return;
      }
      askProblem.textContent = t(`result.${result}`, valuesFor(result, asking?.tiles));
      askProblem.dataset.result = result;
      askProblem.hidden = false;
      refresh();
    });
  }
  askSend.addEventListener("click", () => fileAsk("demolition"));
  askReport.addEventListener("click", () => fileAsk("nuisance"));

  /** Offered after a refusal, with the tiles the command was about. Returns
   * whether anything was offered, so the caller can leave the plain toast up
   * when there was not. */
  function offerAsk(tiles, runs) {
    if (!onFileRequest) return false;
    const target = askTargetFor(state, tiles, seat);
    if (!target.ok) return false;
    // The tile INDICES travel with the runs, because a refusal that names an
    // owner reads them (`valuesFor`) and runs are run-length pairs, not tiles.
    asking = { runs, tiles, to: target.to };
    askWhat.textContent = t(target.whatKey, { name: target.toName, tiles: target.tiles });
    askTitle.value = "";
    askReason.value = "";
    askOffer.value = String(defaultOffer());
    askPanel.hidden = false;
    askTitle.focus();
    return true;
  }

  root.append(top, side, aside, minimapBox, bottom);
  // **Only in a room**, like the inbox drawer. In singleplayer there is nobody
  // to ask, so `offerAsk` could never open it and the panel would be hidden DOM
  // that no opener can reach — which `reach_smoke` duly reported as five
  // controls with no way to them (ruling 029). A control that cannot be opened
  // is not a control.
  if (onFileRequest) root.append(askPanel);
  const panel = bottom;

  function renderAdvisor() {
    if (!quests) { advisor.hidden = true; return; }
    const active = quests.active();
    const catalogue = quests.catalogue();
    if (active.length === 0) { advisor.hidden = true; return; }
    // The oldest active quest is the one being spoken about. A panel that
    // switched every time a background quest appeared would be unreadable.
    const waiting = active.filter((q) => !dismissed.has(q.id));
    if (waiting.length === 0) { advisor.hidden = true; return; }
    const entry = waiting.reduce((a, b) => (a.startedTick <= b.startedTick ? a : b));
    const definition = catalogue.find((q) => q.id === entry.id);
    if (!definition) { advisor.hidden = true; return; }
    advisor.hidden = false;
    advisor.innerHTML = "";
    // Dismissing hides THIS quest's card, not the advisor for ever: the next
    // quest is news again. A card the player must ANSWER has no ×, because the
    // choice buttons are the only place that decision can be made and a card
    // you can close is a decision you can lose (ruling 027).
    const decision = Boolean(definition.choices) && entry.choice < 0;
    if (!decision) {
      advisor.append(closeButton("hud.dismiss", () => { dismissed.add(definition.id); renderAdvisor(); }));
    }
    advisor.append(el("h2", undefined, t(definition.titleKey)));
    advisor.append(el("p", "says", t(definition.textKey)));
    if (definition.choices && entry.choice < 0) {
      const options = el("div", "choices");
      definition.choices.forEach((choice, index) => {
        const button = el("button", "choice", t(choice.textKey));
        button.type = "button";
        button.dataset.choice = String(index);
        button.addEventListener("click", () => { onQuestChoice?.(definition.id, index); });
        options.append(button);
      });
      advisor.append(options);
    }
    if (waiting.length > 1) {
      advisor.append(el("p", "tracker", t(plural("advisor.more", waiting.length - 1), { count: waiting.length - 1 })));
    }
  }

  function renderLegend() {
    legend.innerHTML = "";
    // The legend belongs to whatever is DRAWN, which under Auto is the tool's
    // layer rather than the menu selection.
    const showing = activeOverlay();
    if (!showing) return;
    // **Whose city is which** (X3b). One row per seat, named: sixteen seats
    // cannot be told apart by hue by a player who cannot see hue, and territory
    // colours buildings rather than tiles so there is no band pattern to lean
    // on. The label is what carries the non-colour half of §16's rule.
    if (showing === TERRITORY) {
      for (const seat of territoryLegend(state)) {
        const item = el("span", "legend legend-seat");
        const swatch = el("i", "swatch");
        swatch.style.background = `#${seat.colour.toString(16).padStart(6, "0")}`;
        item.append(swatch, el("span", undefined, seat.name));
        legend.append(item);
      }
      if (legend.childElementCount === 0) legend.append(el("span", "legend", t("overlay.territory.alone")));
      return;
    }
    for (const entry of legendFor(showing)) {
      const item = el("span", `legend ${BAND_CLASS[entry.band]}`);
      // Colour AND a mark AND the word. Any one of the three is enough to read
      // the map, which is the point of all three being here.
      item.append(el("i", `swatch mark-${BAND_CLASS[entry.band]}`), el("span", undefined, t(entry.textKey)));
      legend.append(item);
    }
  }

  let alertSignature;

  function renderAlerts() {
    expireAlerts(alerts, state.tick);
    // **Only when the list has changed**, for the reason the inbox has the same
    // guard: `refresh()` runs every tick and, in a room, every pushed frame, so
    // rebuilding replaced a row under the player's cursor two or three times a
    // second. It never mattered while every row was text; X3b made a ping row a
    // BUTTON, and `room_smoke` could not press one — "46 × locator resolved…
    // element was detached from the DOM". The list has always been rebuilt this
    // often; what changed is that something in it is now worth clicking.
    const showing = visibleAlerts(alerts);
    const signature = showing
      .map((a) => `${a.kind}:${a.count}:${a.tick}:${a.at ? `${a.at.x},${a.at.y}` : ""}`)
      .join("|");
    if (signature === alertSignature) return;
    alertSignature = signature;
    alertList.innerHTML = "";
    for (const alert of showing) {
      const item = el("li", alert.severity === SEVERITY.URGENT ? "urgent" : alert.severity === SEVERITY.WARNING ? "warning" : "info");
      const text = t(alert.textKey, alert.disasterKey
        ? { disaster: t(alert.disasterKey) }
        : alert.messageKey
          ? { name: seatName(state, alert.by), message: t(alert.messageKey) }
          : undefined);
      const label = alert.count > 1 ? `${text} ×${alert.count}` : text;
      // **An alert with somewhere to go is a button** (X3b): a ping names a
      // tile, and the only useful thing to do with it is look. Everything else
      // stays a plain row, because a control that does nothing when pressed is
      // worse than text.
      if (alert.at && onFocusTile) {
        const go = el("button", "alert-go", label);
        go.type = "button";
        go.dataset.ping = `${alert.at.x},${alert.at.y}`;
        go.addEventListener("click", () => onFocusTile(alert.at));
        item.append(go);
      } else {
        item.textContent = label;
      }
      alertList.append(item);
    }
  }

  function renderBudget() {
    const budget = budgetPanel(state, seat);
    // Read the rate back from state rather than from the slider: if the reducer
    // refused the command the slider is showing a rate the city is not
    // charging. **Unless the player is holding it** (CG36): writing into a
    // range mid-drag drags the thumb out from under the hand.
    if (taxShown === undefined) {
      taxInput.value = String(budget.rate);
      taxValue.textContent = t("budget.rate", { rate: budget.rate });
    }
    books.textContent = t("budget.books", {
      income: formatMoney(budget.income),
      expenses: formatMoney(budget.expenses),
      net: formatMoney(budget.net),
    });
    if (onLoan) {
      debtLine.textContent = t("budget.debt", {
        debt: formatMoney(budget.debt),
        ceiling: formatMoney(budget.ceiling),
        interest: formatMoney(budget.interest),
      });
      // Rebuilt from what the city can actually do right now: a step that would
      // be refused is a control that lies, and "borrow all of it" at the
      // ceiling is no step at all.
      for (const [action, select] of loanSelects) {
        const steps = action === "borrow" ? loanSteps(state, seat) : repaySteps(state, seat);
        select.replaceChildren();
        const blank = document.createElement("option");
        blank.value = "";
        blank.textContent = t(action === "borrow" ? "budget.borrow" : "budget.repay");
        select.append(blank);
        for (const step of steps) {
          const option = document.createElement("option");
          option.value = String(step.amount);
          option.textContent = t(step.labelKey, { amount: formatMoney(step.amount) });
          select.append(option);
        }
        select.disabled = steps.length === 0;
        select.value = "";
      }
    }
    books.dataset.sign = budget.net > 0 ? "positive" : budget.net < 0 ? "negative" : "flat";
    // Read back from state, like the tax rate: if the reducer refused, the
    // control must not keep showing a level the city is not funding.
    for (const row of fundingRows(state)) {
      const select = fundingSelects.get(row.service);
      if (select) select.value = String(row.percent);
    }
  }

  /** The inbox, redrawn from the state every refresh. No local copy: a row that
   * remembered its own status would be a second place for the answer to live,
   * and the answer is the reducer's. */
  let inboxSignature;

  function renderInbox() {
    if (!onResolveRequest) return;
    const inbox = inboxFor(state, seat);
    // **Only when it has changed.** `refresh()` runs on every tick and, in a
    // room, on every frame another seat's commands arrive in — two a second —
    // and rebuilding the list each time replaces the Agree button under the
    // player's cursor. `room_smoke` could not click one: "47 × locator
    // resolved… element was detached from the DOM, retrying". A panel that
    // rebuilds itself continuously cannot be used, by a gate or by a hand.
    //
    // The signature is the thing the rows are DERIVED from, not the rows: id,
    // status and the counts, which is everything that changes what is drawn.
    // **Everything the rows carry** (CG37). This was the counts and
    // `id:status`, so anything else a row says was frozen at its first build:
    // `expiresInMonths` never counted down — a request read "12 months left"
    // from the moment it arrived until it was answered or expired — and a
    // seat's name was never refreshed when it changed. A month's tick changes
    // the words, so it has to change the signature.
    const signature = panelSignature([
      inbox.waiting, inbox.sent, inbox.settled.slice(0, 6),
    ]);
    const policies = policyChoices(state, seat);
    const chosen = policies.find((c) => c.chosen)?.policy ?? "manual";
    if (`${signature}#${chosen}` === inboxSignature) return;
    inboxSignature = `${signature}#${chosen}`;
    inboxBar.innerHTML = "";

    // **The standing answer** (X3b), above the rows, because it is about every
    // row that will ever appear here rather than about any of the ones that
    // have. `aria-pressed` rather than a disabled button: the project's rule is
    // that a control is pressable and says what happened (ruling 029).
    if (onSetPolicy) {
      const box = el("section", "inbox-policy");
      box.append(el("h3", undefined, t("inbox.policy")));
      for (const choice of policies) {
        const button = el("button", "policy-choice", t(choice.labelKey));
        button.type = "button";
        button.dataset.policy = choice.policy;
        button.setAttribute("aria-pressed", choice.chosen ? "true" : "false");
        button.addEventListener("click", () => {
          Promise.resolve(onSetPolicy(choice.policy)).then(() => refresh());
        });
        box.append(button);
      }
      inboxBar.append(box);
    }
    const sections = [
      ["inbox.waiting", inbox.waiting],
      ["inbox.sent", inbox.sent],
      ["inbox.settled", inbox.settled.slice(0, 6)],
    ];
    let rows = 0;
    for (const [labelKey, list] of sections) {
      if (list.length === 0) continue;
      const box = el("section", "inbox-group");
      box.append(el("h3", undefined, t(labelKey)));
      for (const row of list) {
        rows += 1;
        const item = el("article", `inbox-row${row.forced ? " forced" : ""}`);
        item.dataset.request = String(row.id);
        item.append(el("p", "inbox-what", t(row.textKey, {
          name: row.otherName, tiles: row.tiles, offer: row.offer,
        })));
        if (row.title) item.append(el("p", "inbox-title", row.title));
        if (row.reason) item.append(el("p", "inbox-reason", row.reason));
        const facts = [];
        if (row.offer > 0) facts.push(t("inbox.offer", { offer: row.offer }));
        if (row.actions.length > 0) facts.push(t(plural("inbox.expires", row.expiresInMonths), { months: row.expiresInMonths }));
        if (facts.length > 0) item.append(el("p", "inbox-facts", facts.join(" · ")));
        if (row.actions.length > 0) {
          const buttons = el("div", "inbox-actions");
          for (const action of row.actions) {
            const button = el("button", `inbox-${action}`, t(ACTION_LABELS[action]));
            button.type = "button";
            button.dataset.action = action;
            button.dataset.request = String(row.id);
            button.addEventListener("click", () => {
              const done = action === ACTIONS.WITHDRAW
                ? onWithdrawRequest?.(row.id)
                : onResolveRequest?.(row.id, action === ACTIONS.APPROVE);
              Promise.resolve(done).then(() => refresh());
            });
            buttons.append(button);
          }
          item.append(buttons);
        }
        box.append(item);
      }
      inboxBar.append(box);
    }
    if (rows === 0) inboxBar.append(el("p", "inbox-empty", t("inbox.empty")));
    const button = railButtons.find((b) => b.dataset.drawer === "inbox");
    // The count on the rail, because a request nobody opens the drawer to see
    // is a request nobody answers.
    if (button) {
      const waiting = inbox.waiting.length;
      button.textContent = waiting > 0 ? `${t("hud.inbox")} (${waiting})` : t("hud.inbox");
    }
  }

  function refresh() {
    renderInbox();
    renderRoster();
    // The open card follows the city (CG41).
    if (inspecting && !inspector.hidden) showInspection(inspecting, { keepOpen: true });
    renderChronicle();
    const bar = topBar(state, seat, previous);
    money.textContent = bar.money;
    trend.textContent = bar.trend > 0 ? "▲" : bar.trend < 0 ? "▼" : "—";
    trend.className = `hud-trend ${bar.trend > 0 ? "up" : bar.trend < 0 ? "down" : "flat"}`;
    pop.textContent = t(plural("hud.residents", bar.population), { count: bar.population });
    date.textContent = t("hud.date", { year: bar.year, month: bar.month });

    for (const b of rciBars(state)) {
      const node = bars.get(b.key);
      node.fill.style.height = `${Math.abs(b.value) * 100}%`;
      node.wrap.dataset.sign = b.value >= 0 ? "positive" : "negative";
      node.wrap.title = `${t(b.labelKey)}: ${b.raw}`;
    }

    for (const button of buttons) {
      const sameTool = (button.dataset.tool || undefined) === controller.tool;
      const held = sameTool && (button.dataset.def === undefined || button.dataset.def === controller.def);
      button.setAttribute("aria-pressed", String(held));
    }
    const target = autoTarget(controller.tool);
    const autoNote = overlayBar.querySelector(".overlay-auto-target");
    if (autoNote) {
      autoNote.textContent = target ? t(OVERLAYS[target].labelKey) : t("overlay.auto.idle");
    }
    for (const button of overlayButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.overlay === chosen));
    }
    const turnable = controller.def !== undefined && isOrientable(controller.def);
    if (turnable && !turnButton.isConnected) undoButton.after(turnButton);
    else if (!turnable && turnButton.isConnected) turnButton.remove();
    const rank = rankOf(state);
    for (const { button, item } of lockables) {
      const locked = item.unlock > rank;
      button.dataset.locked = String(locked);
      // NOT `aria-disabled`: the button still answers, with the reason. A
      // control that responds and claims to be disabled lies to everything that
      // reads the tree — including Playwright, which refuses to click it, so the
      // gate could not press the one button whose behaviour is new.
      const price = button.querySelector("small");
      price.textContent = locked
        ? t("build.locked", { rank: item.unlock })
        : formatMoney(buildingCost(state, item.def));
      button.title = `${t(item.labelKey)} · ${price.textContent} · ${item.w}×${item.h}`;
    }
    renderAlerts();
    renderLegend();
    renderBudget();
    renderAdvisor();
  }

  /** The inspector card, which **redraws** (CG41).
   *
   * It was built once, on the tap, and nothing rebuilt it: not a tick, not a
   * build or a bulldoze on that very tile — a demolished building went on being
   * described until the next tap — and not the `refresh()` after a ping. Every
   * row, the gate line and the bands read as they were at the moment the player
   * tapped, which is the one thing a card about a live city must not do.
   *
   * `refresh()` calls this with the remembered tile, so the card follows the
   * city for as long as it is open; the signature keeps it from being rebuilt
   * under the player's own cursor twice a second, which is the guard every
   * other panel here has (`panelSignature`, CG34/CG37).
   */
  let inspecting;
  let inspectorSignature;
  function showInspection(tile, { keepOpen = false } = {}) {
    if (tile) inspecting = tile;
    if (!keepOpen) inspectorSignature = undefined;
    if (!tile) {
      inspector.hidden = true;
      inspecting = undefined;
      inspectorSignature = undefined;
      return;
    }
    const report = inspect(state, tile.x, tile.y);
    if (!report) { inspector.hidden = true; inspecting = undefined; return; }
    const signature = panelSignature(report);
    if (signature === inspectorSignature) return;
    inspectorSignature = signature;
    inspector.hidden = false;
    inspector.innerHTML = "";
    inspector.append(closeButton("hud.close", () => {
      // Forgotten, not just hidden: `refresh()` redraws the remembered tile.
      inspector.hidden = true;
      inspecting = undefined;
      inspectorSignature = undefined;
    }));
    const title = report.building
      ? t(`building.${report.building.def}`)
      : t(report.zoneKey ?? report.terrainKey);
    inspector.append(el("h2", undefined, `${title} — ${report.x}, ${report.y}`));
    const list = el("dl");
    const add = (label, value) => { list.append(el("dt", undefined, label), el("dd", undefined, String(value))); };
    const yesNo = (value) => t(value ? "inspect.yes" : "inspect.no");
    // **Whose** (X3b), first, because in a room it is the question that decides
    // whether any of the rest is yours to change. Absent in a city with one
    // seat: a row with one possible answer is noise.
    const whose = ownerLine(state, report);
    if (whose) add(t("inspect.owner"), whose.name);
    add(t("inspect.terrain"), t(report.terrainKey));
    if (report.zoneKey) add(t("inspect.zone"), t(report.zoneKey));
    add(t("inspect.road"), report.avenue ? t("inspect.avenue") : yesNo(report.road));
    if (report.rail) add(t("inspect.rail"), t("inspect.yes"));
    add(t("inspect.power"), t(report.wire ? (report.powered ? "inspect.supplied" : "inspect.unsupplied") : "inspect.noWire"));
    add(t("inspect.water"), t(report.pipe ? (report.watered ? "inspect.supplied" : "inspect.dry") : "inspect.noPipe"));
    if (report.building) {
      if (report.building.gate) add(t("inspect.gate"), t(report.building.gate.reasonKey));
      add(t("inspect.level"), report.building.level);
      add(t("inspect.condition"), report.building.condition);
      if (report.building.occupancy !== undefined) add(t("inspect.occupancy"), report.building.occupancy);
    }
    for (const row of report.rows) add(t(row.labelKey), row.value);
    inspector.append(list);
    // The bands in words, so the inspector answers the same question the
    // overlay does for anyone who cannot separate the two shades.
    const words = el("p", "bands");
    words.textContent = report.bands
      .filter((b) => b.band !== BAND.NONE)
      .map((b) => `${t(b.labelKey)}: ${t(b.wordKey)}`)
      .join(" · ");
    inspector.append(words);

    // **Pointing at it** (X3b), and only in a room. The inspector is already
    // open on the tile the player is talking about, which is the whole reason
    // the control is here rather than in a tool of its own — the same argument
    // the ask panel makes from the other end.
    //
    // Seven canned phrases from a CLOSED list (`engine/requests.js`): an open
    // one in a message that reaches every client is a way to put somebody
    // else's words through all of them, and these have had translations since
    // X3a with no way to send one.
    if (onPing) {
      const pings = el("div", "inspect-pings");
      pings.append(el("span", undefined, t("ping.label")));
      for (const message of PING_MESSAGES) {
        const say = el("button", "ping-say", t(PING_LABELS[message]));
        say.type = "button";
        say.dataset.ping = message;
        say.addEventListener("click", () => {
          Promise.resolve(onPing({ x: report.x, z: report.y, message })).then(() => refresh());
        });
        pings.append(say);
      }
      inspector.append(pings);
    }
  }

  /** What the stroke would do, or why it will not.
   *
   * The `result.*` strings were in both catalogues from the first commit and
   * nothing ever rendered one: a refused build showed the player "0 tiles" and
   * no reason, which is the most common feedback moment in the game saying
   * nothing at all. There were seven then and there are eleven now (H6 added
   * `tooSteep`); `test/i18n.test.js` checks the two lists against each other,
   * because `t()` returns its own argument on a miss and a forgotten string
   * shows the player a key. */
  function setPreview(preview) {
    if (!preview) { readout.textContent = ""; delete readout.dataset.result; return; }
    const cost = preview.cost === undefined ? "" : ` · ${formatMoney(-preview.cost)}`;
    const refused = preview.result !== undefined && preview.result !== RESULT.OK;
    readout.textContent = refused
      ? `${t(`result.${preview.result}`, valuesFor(preview.result, preview.at))}${cost}`
      : `${t(plural("hud.tiles", preview.tiles), { count: preview.tiles })}${cost}`;
    if (refused) readout.dataset.result = preview.result;
    else delete readout.dataset.result;
  }

  /** What a refusal needs filling in — nothing, for ten of the eleven.
   *
   * Here rather than at the call sites because every `result.*` string in the
   * game is rendered through the two lines above and below this one, and a
   * caller that had to know which codes take which values is a caller that
   * will one day not know (X5 item 1). The owner is named from the stroke the
   * refusal is about, and `otherOwnerName` is what knows the two ways ground
   * can belong to somebody.
   */
  function valuesFor(result, tiles) {
    if (result !== RESULT.NOT_OWNER) return undefined;
    // **No fallback word.** The first version filled an unnamed owner with
    // "somebody else", and that is a line nothing in the project can reach: the
    // reducer answers `notOwner` only where a SEAT owns the ground or the
    // building on it, and `test/seats.test.js` drives all three of those paths
    // through the engine and asserts there is always somebody to name. A
    // fallback nothing can force is a fallback no gate measures
    // (`fallback-needs-a-lever`), and `String(undefined)` on a token would put
    // the word "undefined" on the screen — worse than the brace it replaced.
    const player = otherOwnerName(state, tiles, seat);
    return player === undefined ? undefined : { player };
  }

  /** The reducer's answer to a command that was actually issued. Kept until the
   * next stroke, rather than faded on a timer, so a refusal that happens while
   * the player is looking elsewhere is still there when they look back. */
  function setResult(result, tiles) {
    if (result === RESULT.OK) { closeAsk(); return; }
    readout.textContent = t(`result.${result}`, valuesFor(result, tiles));
    readout.dataset.result = result;
  }

  /** **News, without a tick** (CG29). Every frame a room sends carries events —
   * other seats' commands and the ticks it owes — and a frame that answers one
   * of THIS seat's posts used to reach nothing: `game.js` filtered it out, so a
   * player who builds every few seconds saw almost no alert. The events belong
   * in the list whatever kind of change brought them.
   *
   * Separate from `tick` because `tick` also advances the trend arrow's
   * baseline, and a command's own answer is not a tick: moving the baseline on
   * one would make the arrow beside the money compare a treasury with itself,
   * which is CG28 and still open. */
  function notice(events) {
    pushAlerts(alerts, events, state.tick);
    refresh();
  }

  function tick(events) {
    // **Advanced BEFORE the refresh, by one tick** (CG28). This used to set the
    // baseline to the current treasury after drawing, so the arrow was right
    // for the instant of the tick and a dash from the next `refresh()` on — and
    // `refresh()` runs on every tool, view and camera change, on a resync, on a
    // load, and on every command's own answer since CG29. `advanceTrend` keeps
    // the treasury at the last tick AND the one before it, and the arrow reads
    // the older, so it says the same thing until the next tick.
    previous = advanceTrend(previous, topBar(state, seat).treasury);
    notice(events);
  }

  /** The status line, which clears itself (CG32).
   *
   * It was written once and never cleared or timed, so "Saved to auto" or
   * "There is no street here to stand on" stayed on screen until the next
   * status happened to replace it — minutes later, or never. A line that
   * outlives the thing it describes is a line a player stops reading.
   *
   * `STATUS_SECONDS` is a wall clock, which is correct here and only here: this
   * is a notice about something that just happened in the PAGE, not a fact
   * about the city, and it must fade whether the city is paused or running.
   */
  let statusTimer;
  /** Whichever line is on screen (CG71): in photo mode the bottom panel is
   * hidden, so the status belongs to the photo bar. One message, routed — not
   * two places that can disagree. */
  const statusNode = () => (root.dataset.camera === "photo" ? photoNote : status);
  function setStatus(text) {
    status.textContent = "";
    photoNote.textContent = "";
    statusNode().textContent = text ?? "";
    globalThis.clearTimeout?.(statusTimer);
    statusTimer = undefined;
    if (!text) return;
    statusTimer = globalThis.setTimeout?.(() => {
      status.textContent = "";
      photoNote.textContent = "";
      statusTimer = undefined;
    }, STATUS_SECONDS * 1000);
  }

  function setSlots(summaries) {
    for (const button of slotButtons) {
      const summary = summaries.find((s) => s?.slot === button.dataset.slot);
      const what = summary
        ? t("hud.slot.summary", { year: summary.year, count: summary.population })
        : t("hud.slot.empty");
      button.dataset.used = String(Boolean(summary));
      // **An empty slot cannot be loaded, and says so** (K7). `disabled`, not
      // `aria-disabled`: the second is a label on a button that still works,
      // and a gate cannot tell a player's experience from it.
      if (button.dataset.kind === "load" && !canLoad) {
        // **The room's lock outlives a refresh** (CG66). `refreshSlots` runs at
        // boot, after every save and after a HUD rebuild, and a lock that was
        // applied once and then overwritten by the next summary would be a
        // button that quietly came back.
        lockForRoom(button);
        button.setAttribute("aria-label",
          `${t("hud.loadFrom")} ${button.textContent} — ${button.title}`);
      } else if (button.dataset.kind === "load") {
        button.disabled = !summary;
        button.title = summary ? what : t("hud.slot.loadEmpty");
        button.setAttribute("aria-label",
          `${t("hud.loadFrom")} ${button.textContent} — ${button.title}`);
      } else {
        button.title = what;
        button.setAttribute("aria-label", `${t("hud.saveTo")} ${button.textContent} — ${what}`);
      }
    }
  }

  // `role="toolbar"` promises one tab stop and arrow-key navigation. It has
  // been on these rows since slice N4 and neither was true.
  const roving = [toolbar, buildBar, overlayBar, saveBar, rail].map(makeRoving);

  // The minimap sits above the panel, and the panel's height changes with its
  // contents and with the language. Published as a custom property rather than
  // guessed at in the stylesheet, because a guess is wrong in Norwegian.
  /** Which end of the rail has more on it (K6c), as a data attribute the
   * stylesheet fades against. A phone's rail is one scrolling strip, and a
   * fade that is always there dims the last button of a rail that fits. */
  function markRailOverflow() {
    const slack = rail.scrollWidth - rail.clientWidth;
    if (slack <= 1) { delete rail.dataset.more; return; }
    const atStart = rail.scrollLeft <= 1;
    const atEnd = rail.scrollLeft >= slack - 1;
    rail.dataset.more = atStart ? "end" : atEnd ? "start" : "both";
  }
  rail.addEventListener("scroll", markRailOverflow, { passive: true });

  let panelWatch;
  if (globalThis.ResizeObserver) {
    panelWatch = new globalThis.ResizeObserver(() => {
      markRailOverflow();
      root.style.setProperty("--panel-height", `${panel.getBoundingClientRect().height}px`);
      // The top bar wraps — to three lines at 200% text on a phone — and the
      // rail hangs below it. A fixed offset put the rail inside the top bar and
      // over its buttons.
      root.style.setProperty("--top-height", `${top.getBoundingClientRect().height}px`);
      // On a phone the rail is a horizontal strip above the bottom bar, and the
      // advisor column has to stop above it.
      root.style.setProperty("--side-height", `${side.getBoundingClientRect().height}px`);
    });
    panelWatch.observe(panel);
    panelWatch.observe(top);
    panelWatch.observe(side);
    panelWatch.observe(rail);
  }
  markRailOverflow();

  refresh();
  return {
    refresh, tick, notice, showInspection, setPreview, setResult, setStatus, setSlots, offerAsk,
    /** A line from the room, for `game.js` to hand on. */
    addChatLine,
    dispose() {
      globalThis.clearTimeout?.(statusTimer);
      for (const r of roving) r.dispose();
      globalThis.document?.removeEventListener?.("keydown", onBuildMenuEscape);
      globalThis.document?.removeEventListener?.("pointerdown", onPressOutsideBuildMenu);
      panelWatch?.disconnect();
      cluster.dispose();
      controlsCard?.dispose();
    },
    get minimapCanvas() { return minimapCanvas; },
    /** The draw loop skips a hidden minimap rather than drawing under a
     * `hidden` attribute; the toggle is the HUD's, the drawing is the
     * renderer's, and neither owns the other. */
    get minimapVisible() { return Boolean(minimapCanvas) && !minimapCanvas.hidden; },
    setSpeedLabel(key) { speedButton.textContent = t(key); },
    /** Street mode dresses the whole HUD: `[data-camera="street"]` hides the
     * build rail and the overlays in `style.css`, and the one button that is
     * left says what it now does. */
    setCameraMode(mode) {
      root.dataset.camera = mode;
      const inPhoto = mode === "photo";
      // Hidden rather than merely styled away: the bar carries a toolbar role
      // and two buttons, and a toolbar nobody can see but a screen reader can
      // reach is worse than no toolbar (ruling 028).
      photoBar.hidden = !inPhoto;
      cluster.setMode(mode);
    },
    /** The hand toggled from the keyboard. One state, one appearance. */
    setHand(on) { cluster.setHand(on); },
    /** Which way the view faces, for the cluster's compass (K4). Pushed rather
     * than read, because the HUD does not hold the view and must not learn to. */
    setFacing(yaw) { cluster.setFacing(yaw); },
    /** Bring the first-run card back from the settings panel (K3, A58).
     *
     * A method rather than a HUD rebuild: rebuilding to show one card would
     * throw away the dialog the player is standing in, which is where the row
     * that asks for it lives. */
    showControlsCard() {
      if (document.getElementById("controls-card")) return;
      controlsCard = createControlsCard(root, {
        shown: true,
        onDismiss: () => onDismissControlsCard?.(),
      });
    },
    /** What is actually drawn — Auto resolved against the tool in hand. */
    get overlay() { return activeOverlay(); },
    /** What the player picked from the menu. */
    get chosenOverlay() { return chosen; },
  };
}
