/**
 * GM relay over the system socket (`system.twilight-sword`): players may only update documents they own, so changes to
 * a GM's chat card (a Champion took the damage) go through the active GM.
 */
import { SYSTEM_ID } from "./config.mjs";

export const SOCKET = `system.${SYSTEM_ID}`;
const handlers = new Map();
const userHandlers = new Map();

/** Register what a client does when the GM asks this user (`toUser`). */
export function onUser(type, fn) { userHandlers.set(type, fn); }

/** GM → one user: run that user's handler (directly if it is this user). */
export function toUser(userId, type, payload = {}) {
  if (userId === game.user.id) return userHandlers.get(type)?.(payload);
  game.socket.emit(SOCKET, { type, payload, to: userId, userId: game.user.id });
}

/** Register what the GM does for a request type. */
export function onGM(type, fn) { handlers.set(type, fn); }

export function registerSocket() {
  game.socket.on(SOCKET, async data => {
    try {
      if (!data?.type) return;
      if (data.to) {
        if (data.to === game.user.id && game.users.get(data.userId)?.isGM) await userHandlers.get(data.type)?.(data.payload ?? {});
        return;
      }
      if (!game.user.isActiveGM) return;
      await handlers.get(data.type)?.(data.payload ?? {}, data.userId);
    } catch (err) { console.error("twilight-sword | socket", err); }
  });
}

/** Run as the GM: directly if this user is a GM, else ask the active GM. */
export async function asGM(type, payload = {}) {
  if (game.user.isGM) return handlers.get(type)?.(payload, game.user.id);
  if (!game.users.activeGM) return ui.notifications.warn("TWS.Socket.noGM", { localize: true });
  game.socket.emit(SOCKET, { type, payload, userId: game.user.id });
}
