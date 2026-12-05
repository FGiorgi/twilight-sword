/**
 * Effects section of the Champion sheet (approved mock-up `mockups/effects-tab.html` v1, 2026-12-05): pure rules,
 * no Foundry globals, shared by the sheet and the unit tests.
 */
import { LIMITS } from "../config.mjs";
import { lineActive, passiveBonuses } from "./fx.mjs";

/** Effect-line kinds that are in force while the item is held (the ones the derived data reads). */
export const SHOWN_LINE_KINDS = ["maxHearts", "maxStamina", "slots", "armor", "adv", "dis"];

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Group of an Active Effect: "status" | "items" | "temp" | "lasting". */
export function effectGroup({ statuses = [], fromItem = false, temporary = false }, statusKeys = []) {
  if (statuses.some(s => statusKeys.includes(s))) return "status";
  if (fromItem) return "items";
  return temporary ? "temp" : "lasting";
}

/**
 * Which caps of the book (core p. 19) cut the Champion's bonuses: Max Hearts 35, Max Stamina 8.
 * @param {object} p { vit, heartsBonus, staminaBonus } (the actor's own extra bonuses, besides the item lines)
 * @returns {{hearts:number|null, stamina:number|null}} the cap that applies, or null when the total is under it
 */
export function cappedAt(items, { vit = 0, heartsBonus = 0, staminaBonus = 0 } = {}) {
  const b = passiveBonuses(items);
  const hearts = LIMITS.heartsBase + num(vit) + b.hearts + num(heartsBonus);
  const stamina = LIMITS.staminaBase + b.stamina + num(staminaBonus);
  return { hearts: hearts > LIMITS.heartsCap ? LIMITS.heartsCap : null, stamina: stamina > LIMITS.staminaCap ? LIMITS.staminaCap : null };
}

/**
 * Effect lines in force now (passive bonuses from items and feats), one row each.
 * @returns {{itemId:string, name:string, img:string, type:string, kind:string, amount:string, on:string, when:string, cap:number|null}[]}
 */
export function lineRows(items, caps = { hearts: null, stamina: null }) {
  const out = [];
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (!SHOWN_LINE_KINDS.includes(line.kind) || !lineActive(item, line)) continue;
    const adv = line.kind === "adv" || line.kind === "dis";
    if (!adv && !num(line.amount)) continue;
    out.push({ itemId: item.id, name: item.name, img: item.img, type: item.type, kind: line.kind,
      amount: adv ? "" : String(num(line.amount)), on: adv ? (line.on || "all") : "", when: line.when,
      cap: line.kind === "maxHearts" ? caps.hearts : line.kind === "maxStamina" ? caps.stamina : null });
  }
  return out;
}
