/**
 * Pure derived-data rules (no Foundry globals), shared by the data models and the unit tests.
 * Items are passed as plain objects: { type, name, key?, system }.
 */
import { ABILITY_KEYS, LIMITS, ARMOR_DISADVANTAGE, STATUS_DISADVANTAGE } from "../config.mjs";

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const sum = (arr, fn) => arr.reduce((t, x) => t + num(fn(x)), 0);

/** Bonuses granted by feats (system.bonuses.{hearts,stamina,slots}). */
export function featBonuses(items) {
  const feats = items.filter(i => i.type === "feat");
  return {
    hearts: sum(feats, f => f.system?.bonuses?.hearts),
    stamina: sum(feats, f => f.system?.bonuses?.stamina),
    slots: sum(feats, f => f.system?.bonuses?.slots)
  };
}

/** Max Hearts = 10 + VIT + bonuses, cap 35 (core p. 19). */
export function heartsMax(vit, bonus = 0) {
  return Math.min(LIMITS.heartsCap, LIMITS.heartsBase + num(vit) + num(bonus));
}

/** Max Stamina = 3 + bonuses, cap 8 (core p. 19). */
export function staminaMax(bonus = 0) {
  return Math.min(LIMITS.staminaCap, LIMITS.staminaBase + num(bonus));
}

/** The worn armor item with the highest value, or null. */
export function wornArmor(items) {
  const worn = items.filter(i => i.type === "armor" && i.system?.worn);
  return worn.sort((a, b) => num(b.system.value) - num(a.system.value))[0] ?? null;
}

/** Slots one item stack takes while carried. Ingredients/components take none (core p. 60). */
export function itemSlots(item) {
  const s = item.system ?? {};
  if (item.type === "ingredient") return 0;
  const slots = num(s.slots);
  if (!slots) return 0;
  if (item.type === "gear" || item.type === "consumable") {
    const qty = Math.max(0, num(s.quantity ?? 1));
    const stack = Math.max(1, num(s.stack ?? 1));
    return Math.ceil(qty / stack) * slots;
  }
  return slots;
}

/** Is the item carried in the inventory (not equipped, not worn)? */
export function isCarried(item) {
  const s = item.system ?? {};
  if (item.type === "armor") return !s.worn;
  if (["weapon", "gear", "consumable"].includes(item.type)) return !s.equipped;
  return item.type === "ingredient";
}

/** Inventory slots (core p. 60): max = 2 × STR + bonuses; used = carried items; encumbered when used > max. */
export function slots(str, items, bonus = 0) {
  const max = 2 * num(str) + num(bonus);
  const used = sum(items.filter(isCarried), itemSlots);
  return { max, used, encumbered: used > max };
}

/**
 * Equipped count (core p. 62): max 3 (a Champion's own Equip slots, user 2026-12-04); heavy counts 2; two identical small weapons count 1.
 * "Identical" = same key (English name), falling back to the name.
 */
export function equippedCount(items, max = LIMITS.maxEquipped) {
  const eq = items.filter(i => (i.type === "weapon" || i.type === "gear") && i.system?.equipped);
  let count = 0;
  const smallGroups = new Map();
  for (const i of eq) {
    const traits = new Set(i.system?.traits ?? []);
    if (i.type === "weapon" && traits.has("small")) {
      const k = (i.key ?? i.name ?? "").toLowerCase();
      smallGroups.set(k, (smallGroups.get(k) ?? 0) + 1);
    } else count += traits.has("heavy") ? 2 : 1;
  }
  for (const n of smallGroups.values()) count += Math.ceil(n / 2);
  max = Number(max) || LIMITS.maxEquipped;
  return { count, max, over: count > max };
}

/** Advancement (core p. 21): one every 4 HOPE. */
export function advancement(hope, made) {
  const earned = Math.max(0, Math.floor(num(hope) / LIMITS.hopePerAdvancement));
  return { earned, pending: Math.max(0, earned - num(made)) };
}

/**
 * Advantage / Disadvantage sources per ability. Each source is an i18n key so the roll card can list it.
 * @param {object} p
 * @param {string|null} p.armorCategory  worn armor category
 * @param {boolean} p.encumbered
 * @param {Set<string>} p.statuses       active status ids
 * @param {{type:"adv"|"dis", targets:string[], label:string}[]} [p.edges]  Advantage/Disadvantage from Active Effects
 */
export function edgeSources({ armorCategory = null, encumbered = false, statuses = new Set(), edges = [] } = {}) {
  const out = Object.fromEntries(ABILITY_KEYS.map(k => [k, { adv: [], dis: [] }]));
  for (const k of ARMOR_DISADVANTAGE[armorCategory] ?? []) out[k].dis.push(`TWS.ArmorCategory.${armorCategory}`);
  if (encumbered) for (const k of ABILITY_KEYS) out[k].dis.push("TWS.Derived.encumbered");
  // statuses that give Disadvantage to abilities (core p. 54)
  for (const [status, keys] of Object.entries(STATUS_DISADVANTAGE)) {
    if (statuses.has(status)) for (const k of keys) out[k].dis.push(`TWS.Status.${status}`);
  }
  // Active Effects aimed at "all" abilities or at one ability
  for (const e of edges) {
    const keys = e.targets.includes("all") ? ABILITY_KEYS : ABILITY_KEYS.filter(k => e.targets.includes(k));
    for (const k of keys) out[k][e.type === "adv" ? "adv" : "dis"].push(e.label);
  }
  return out;
}
