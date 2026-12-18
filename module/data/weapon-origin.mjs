/**
 * Where a weapon comes from (core p. 73, user 2026-12-18): Monster loot −1, bought at a shop +1 on its starting durability.
 * - dragged from a loot chip (Monster parts card): Monster loot, no question;
 * - dragged from any other chat card (a chest or table draw): neither;
 * - dragged from the sidebar or a compendium onto a sheet, when its durability will be rolled: "Bought in a shop?";
 * - moved from another actor: kept as it is.
 * A future shop tool sets `shop` itself.
 */
import { duraTracked } from "./durability.mjs";

let last = null;
/** Remember where the last drag started (capture phase, before any sheet's own handler). */
export function registerDragSource() {
  document.addEventListener("dragstart", ev => {
    try {
      const el = ev.target instanceof Element ? ev.target : null;
      last = { at: Date.now(), loot: !!el?.closest("[data-tws-loot]"), chat: !!el?.closest(".chat-message, #chat-log, .chat-log") };
    } catch { last = null; }
  }, true);
}
const source = () => (last && Date.now() - last.at < 120000 ? last : {});

/**
 * The origin flags for a dropped item, or null to leave it as it is. Asks only when the weapon's durability will be rolled.
 * @returns {Promise<{loot:boolean, shop:boolean}|null>}
 */
export async function weaponOrigin(item, event = null) {
  if (item?.type !== "weapon") return null;
  const src = source();
  last = null;
  if (src.loot) return { loot: true, shop: false };
  if (src.chat) return { loot: false, shop: false };
  if (item.parent) return null;
  if (!duraTracked(item) || item.system.durability?.value != null) return null;
  const L = k => game.i18n.localize(k), esc = t => foundry.utils.escapeHTML(String(t ?? ""));
  const { popup } = await import("../party/party.mjs");
  const yes = await popup({
    title: L("TWS.Origin.title"), icon: "fa-store", event,
    body: `<div class="tws-xp-what">${esc(game.i18n.format("TWS.Origin.ask", { name: item.name }))}</div>`,
    go: () => L("TWS.Origin.yes"), read: () => true, cancel: L("TWS.Origin.no")
  });
  return { loot: false, shop: yes === true };
}

/** The item's data for creation (as Foundry's own drop does), with the origin flags. */
export function originData(item, origin, { keepId = false } = {}) {
  const data = item.inCompendium ? game.items.fromCompendium(item, { clearFolder: true, keepId }) : item.toObject();
  if (!keepId) delete data._id;
  foundry.utils.setProperty(data, "system.durability.loot", origin.loot);
  foundry.utils.setProperty(data, "system.durability.shop", origin.shop);
  return data;
}
