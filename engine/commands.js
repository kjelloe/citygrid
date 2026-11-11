// The command vocabulary. A replay is seed + options + this list, so every
// command must be describable in integers, strings and booleans.

export var CMD_TICK = "tick";
export var CMD_JOIN = "join";
export var CMD_LEAVE = "leave";
export var CMD_SET_STATUS = "setStatus";
export var CMD_PAINT_ZONE = "paintZone";
export var CMD_DEZONE = "dezone";
export var CMD_PLACE_ROAD = "placeRoad";
export var CMD_PLACE_WIRE = "placeWire";
export var CMD_PLACE_PIPE = "placePipe";
export var CMD_PLACE_RAIL = "placeRail";
export var CMD_PLACE_BUILDING = "placeBuilding";
export var CMD_BULLDOZE = "bulldoze";
/** Undo of the actor's own last action (Q147). A command, because everything
 * that changes the city has to be one: it used to be a direct call into the
 * reducer's module, which worked on one thread and would have undone a copy on
 * a worker and desynced a room (plan.md §3.2). */
export var CMD_UNDO = "undo";
export var CMD_SET_TAX = "setTax";
export var CMD_SET_FUNDING = "setFunding";
export var CMD_TAKE_LOAN = "takeLoan";
/** L1: a debt you cannot pay down is a trap, not a loan (A130). */
export var CMD_REPAY_LOAN = "repayLoan";
export var CMD_TRANSFER_FUNDS = "transferFunds";
export var CMD_REQUEST_DEMOLITION = "requestDemolition";
export var CMD_RESOLVE_REQUEST = "resolveRequest";
export var CMD_WITHDRAW_REQUEST = "withdrawRequest";
export var CMD_SET_REQUEST_POLICY = "setRequestPolicy";
export var CMD_REPORT_NUISANCE = "reportNuisance";
export var CMD_CLAIM_SECTOR = "claimSector";
export var CMD_OPEN_BORDER = "openBorder";
export var CMD_MUTUAL_AID = "mutualAid";
export var CMD_OFFER_CONTRACT = "offerContract";
export var CMD_RESOLVE_CONTRACT = "resolveContract";
export var CMD_PING = "ping";
export var CMD_QUEST_CHOICE = "questChoice";

/** Commands a SEATED PLAYER may issue, which is what a socket is allowed to
 * send (CG2, fastengine's audit 2026-11-12). Everything not on this list is the
 * room's own or the clock's: `tick` advances the simulation, and `join`, `leave`
 * and `setStatus` are how a room tells the city who is present — issued in the
 * room's order, beside a socket's traffic. A seat that could send those could
 * run the clock, seat somebody who is not connected, or mark a neighbour gone.
 *
 * **An allowlist, because an exclude list fails open**: the one in the deploy's
 * rsync is there for the same reason, and `test/room-security.test.js` asserts
 * that every command the engine has is on exactly one of the two lists, so a
 * command added later cannot be left off both in silence.
 *
 * The six Wave 5 commands that are declared ahead of their mechanics are ON it,
 * deliberately: the reducer answers `invalid` to each today, and the day one is
 * built the room must not be the thing that silently refuses it — a feature
 * with no way to reach it is this project's favourite defect. */
export var SEAT_COMMANDS = [
  CMD_PAINT_ZONE, CMD_DEZONE, CMD_PLACE_ROAD, CMD_PLACE_WIRE, CMD_PLACE_PIPE,
  CMD_PLACE_RAIL, CMD_PLACE_BUILDING, CMD_BULLDOZE, CMD_UNDO,
  CMD_SET_TAX, CMD_SET_FUNDING, CMD_TAKE_LOAN, CMD_REPAY_LOAN, CMD_TRANSFER_FUNDS,
  CMD_REQUEST_DEMOLITION, CMD_RESOLVE_REQUEST, CMD_WITHDRAW_REQUEST,
  CMD_SET_REQUEST_POLICY, CMD_REPORT_NUISANCE,
  CMD_CLAIM_SECTOR, CMD_OPEN_BORDER, CMD_MUTUAL_AID,
  CMD_OFFER_CONTRACT, CMD_RESOLVE_CONTRACT,
  CMD_PING, CMD_QUEST_CHOICE,
];

export function isSeatCommand(type) {
  for (var i = 0; i < SEAT_COMMANDS.length; i += 1) {
    if (SEAT_COMMANDS[i] === type) return true;
  }
  return false;
}

/** Commands that paint over a set of tiles. These carry `runs` — a run-length
 * encoded cell list — never one command per tile crossed. That single rule is
 * the biggest multiplayer load lever there is. */
export var AREA_COMMANDS = [
  CMD_PAINT_ZONE, CMD_DEZONE, CMD_PLACE_ROAD, CMD_PLACE_WIRE,
  CMD_PLACE_PIPE, CMD_PLACE_RAIL, CMD_BULLDOZE, CMD_REQUEST_DEMOLITION, CMD_REPORT_NUISANCE,
];

export function isAreaCommand(type) {
  for (var i = 0; i < AREA_COMMANDS.length; i += 1) {
    if (AREA_COMMANDS[i] === type) return true;
  }
  return false;
}

/** Commands the clock issues; they carry no actor. */
export function isSystemCommand(type) {
  return type === CMD_TICK;
}
