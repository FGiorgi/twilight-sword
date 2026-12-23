/**
 * GM relay over the system socket (`system.twilight-sword`): players may only update documents they own, so changes to
 * a GM's chat card (a Champion took the damage) go through the active GM.
 *
 * One window per GM does the GM's work: a GM may have Foundry open in two windows (same user, so both are the
 * "active GM" and both see their own changes as theirs). Windows of the same user say hello / beat / bye on the socket;
 * the oldest live one leads (`isLeadGM`; for a player, the window that answers the GM's requests: `isLeadWindow`). Hooks for a change this user made run only in the window that made it
 * (`byMe`: the change carries this window's id from its pre-hook).
 */
import { SYSTEM_ID } from "./config.mjs";

export const SOCKET = `system.${SYSTEM_ID}`;
const handlers = new Map();
const userHandlers = new Map();

/** This window. */
export const CLIENT = foundry.utils.randomID(16);
const BORN = Date.now();
const SETTLE = 1500;      // a new window waits this long to hear older ones before it may lead
const GONE = 45000;       // a window not heard from for this long is gone
const BEAT = 15000;
const peers = new Map();  // other windows of this user: client → { born, seen }

const older = (id, p) => p.born < BORN || (p.born === BORN && id < CLIENT);
/** Is this the oldest live window of this user? */
export function isLeadWindow() {
  const now = Date.now();
  if (now - BORN < SETTLE) return false;
  for (const [id, p] of peers) if (now - p.seen < GONE && older(id, p)) return false;
  return true;
}
/** Is this the window that does the GM's work? (the active GM, and its oldest live window) */
export const isLeadGM = () => !!game.user?.isActiveGM && isLeadWindow();

/** Did this window make the change (create / update / delete) the hook reports? */
export const byMe = (options, userId) => userId === game.user.id && options?.twsClient === CLIENT;

function hello(op) { game.socket.emit(SOCKET, { type: "_win", op, client: CLIENT, born: BORN }); }

/** Register what a client does when the GM asks this user (`toUser`). */
export function onUser(type, fn) { userHandlers.set(type, fn); }

/** GM → one user: run that user's handler (directly if it is this user). */
export function toUser(userId, type, payload = {}) {
  if (userId === game.user.id) return userHandlers.get(type)?.(payload);
  game.socket.emit(SOCKET, { type, payload, to: userId });
}

/** Register what the GM does for a request type. */
export function onGM(type, fn) { handlers.set(type, fn); }

export function registerSocket() {
  // senderId comes from the Foundry server: a user id written inside the message could be anyone's
  game.socket.on(SOCKET, async (data, senderId) => {
    try {
      if (!data?.type || !senderId) return;
      if (data.type === "_win") {
        if (senderId !== game.user.id || data.client === CLIENT) return;
        if (data.op === "bye") peers.delete(data.client);
        else peers.set(data.client, { born: Number(data.born) || 0, seen: Date.now() });
        if (data.op === "hello") hello("beat");
        return;
      }
      if (data.to) {
        if (data.to === game.user.id && game.users.get(senderId)?.isGM && isLeadWindow()) await userHandlers.get(data.type)?.(data.payload ?? {});
        return;
      }
      if (!isLeadGM()) return;
      await handlers.get(data.type)?.(data.payload ?? {}, senderId);
    } catch (err) { console.error("twilight-sword | socket", err); }
  });
  // windows of the same user
  hello("hello");
  setInterval(() => { try { hello("beat"); } catch { /* offline */ } }, BEAT);
  window.addEventListener("beforeunload", () => { try { hello("bye"); } catch { /* closing */ } });
  // tag the changes this window makes
  const tag = (doc, data, options) => { if (options && typeof options === "object") options.twsClient = CLIENT; };
  for (const h of ["preCreateItem", "preDeleteItem", "preUpdateActor", "preUpdateCombatant"]) Hooks.on(h, tag);
}

function queue() {
  let tail = Promise.resolve();
  return task => {
    const run = tail.then(task);
    tail = run.catch(() => {});
    return run;
  };
}
/**
 * One read-then-write at a time: without it two requests read the same value and one overwrites the other.
 * Never wait inside a task for a pop-up or for another request that queues (it would block everything behind it).
 * shortcut: one queue in one window; a second GM writing from another screen is not covered.
 * shortcut: with Foundry's manual dice the queue waits while the GM types a die; roll outside it if that bothers.
 */
export const inTurn = queue();
/** The GM's requests that open a pop-up on a player's screen: a second pop-up would close the first. */
export const askInTurn = queue();
/** onGM for handlers that read a value and write it back: they run one after another. */
export const onGMInTurn = (type, fn) => onGM(type, (payload, userId) => inTurn(() => fn(payload, userId)));

/** Run as the GM: directly if this user is a GM, else ask the active GM. */
export async function asGM(type, payload = {}) {
  if (game.user.isGM) return handlers.get(type)?.(payload, game.user.id);
  if (!game.users.activeGM) return ui.notifications.warn("TWS.Socket.noGM", { localize: true });
  game.socket.emit(SOCKET, { type, payload });
}

/** GM side: may this user act for this actor? */
export function owns(userId, actor) {
  const user = game.users.get(userId);
  return !!user && (user.isGM || !!actor?.testUserPermission?.(user, "OWNER"));
}
