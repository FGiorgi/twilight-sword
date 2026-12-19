/**
 * Magic items (core p. 101; approved mock-up magic-items v1.2, 2026-12-19). Pure rules, no Foundry calls.
 * A spell inside an item is a "cast" effect line (spell = the spell's uuid).
 * - Scrolls (consumables): reading one casts its spell, no roll, and uses the scroll up. No attunement.
 * - Weapons and gear: each spell once between Rests (line.spent), no roll; only the one attuned Champion casts.
 */

/** Item types that can hold spells. */
export const HOLDS_SPELLS = ["weapon", "gear", "consumable"];
/** Item types that need attunement and recharge on a Rest. */
export const ATTUNES = ["weapon", "gear"];

/** The spell lines of an item: [{ i (index in fx), line }]. */
export function spellLines(item) {
  if (!HOLDS_SPELLS.includes(item?.type)) return [];
  return (item.system?.fx ?? []).map((line, i) => ({ i, line })).filter(x => x.line.kind === "cast" && (x.line.spell || x.line.data));
}

/** Attunement of a weapon/gear for an actor: "none" (nobody yet), "self", "other". Others never need it. */
export function attunement(item, actorUuid) {
  if (!ATTUNES.includes(item?.type)) return "self";
  const to = item.system?.attunedTo ?? "";
  return !to ? "none" : to === actorUuid ? "self" : "other";
}

/** Can this line be cast now by this actor? */
export function canCastLine(item, line, actorUuid) {
  if (!line || line.kind !== "cast" || !(line.spell || line.data)) return false;
  if (item.type === "consumable") return true;
  return attunement(item, actorUuid) === "self" && !line.spent;
}

/** A new "cast" line for a dropped spell (used when the item is used). */
export function castLine(spellUuid) {
  return { when: "used", kind: "cast", spell: spellUuid, spent: false };
}

/** Rest: the fx updates that make spent spell lines ready again: [{ _id, "system.fx": [...] }]. */
export function rechargeSpells(items) {
  const out = [];
  for (const it of items) {
    if (!ATTUNES.includes(it.type)) continue;
    const fx = it.system?.fx ?? [];
    if (!fx.some(l => l.kind === "cast" && l.spent)) continue;
    out.push({ _id: it._id ?? it.id, name: it.name, "system.fx": fx.map(l => (l.kind === "cast" && l.spent ? { ...l, spent: false } : l)) });
  }
  return out;
}
