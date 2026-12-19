/**
 * View models for item rows, equipped cards and Favourites on the Champion sheet (mock-up v4.3+ rules):
 * clicking an item's icon uses it (attack / cast / use); every row has Edit, Delete and an expand arrow;
 * Favourites show uses left (pips) and a spell's ready/expended pip.
 */
import { SYSTEM_ID } from "../config.mjs";
import { itemSlots } from "../data/derive.mjs";
import { hasUseLines, firstAmount } from "../data/fx.mjs";
import { canEatRaw } from "../craft/craft-math.mjs";
import { propertyName } from "../tables/rule-tables.mjs";
import { spellLines, attunement, canCastLine, ATTUNES } from "../data/magic-item.mjs";

/** A spell line's name: the spell (world or compendium index), else what was stored. */
export function lineSpellName(line) {
  try { return fromUuidSync(line.spell, { strict: false })?.name ?? line.text ?? "?"; } catch { return line.text || "?"; }
}

/** Fallback icon per type when the item still has Foundry's default image. */
export const TYPE_ICON = {
  weapon: "fa-khanda", armor: "fa-shirt", spell: "fa-wand-sparkles", feat: "fa-medal",
  gear: "fa-toolbox", consumable: "fa-flask", ingredient: "fa-seedling", origin: "fa-compass"
};
export const DEFAULT_IMGS = new Set(["icons/svg/item-bag.svg", "icons/svg/mystery-man.svg", ""]);

const L = k => game.i18n.localize(k);
const abbr = key => key ? L(`TWS.Ability.${key}.abbr`) : "";

import { durabilityOn, duraTracked } from "../data/durability.mjs";
export { durabilityOn, duraTracked };

/** The ammunition a weapon has chosen: Gear of category Ammunition carried by the same actor, or null. */
export function ammoOf(item) {
  const id = item?.system?.ammo?.itemId;
  const am = id ? item.actor?.items?.get(id) : null;
  return am?.type === "gear" && am.system.category === "ammunition" ? am : null;
}

/** What clicking the icon does: "attack" | "cast" | "use" | "eat" | null. */
function actionOf(item) {
  const s = item.system;
  switch (item.type) {
    case "weapon": return "attack";
    case "spell": return "cast";
    case "feat": return s.mode === "active" ? "use" : null;
    case "gear": return hasUseLines(s.fx) ? "use" : null;
    case "consumable": return "use";
    case "ingredient": return canEatRaw(item) ? "eat" : null;
    default: return null;
  }
}

/** One short line under the name. */
export function metaOf(item) {
  const s = item.system, parts = [];
  switch (item.type) {
    case "weapon":
      parts.push(L(`TWS.WeaponCategory.${s.category}`));
      if (s.category === "ranged" || s.traits?.has?.("thrown")) parts.push(L(`TWS.Range.${s.range}`));
      parts.push(abbr(s.rollAbility));
      if (s.damage) parts.push(s.damage.toUpperCase() + (s.traits?.has?.("versatile") && s.twoHands ? "+1" : ""));
      break;
    case "armor":
      parts.push(L(`TWS.ArmorCategory.${s.category}`), `${L("TWS.Sheet.armor")} ${s.value}`);
      break;
    case "spell":
      parts.push(L(`TWS.SpellCategory.${s.category}`), ...(s.ability ? [abbr(s.ability)] : []));
      if (s.range) parts.push(s.range);
      if (s.damageFormula) parts.push(s.damageFormula.toUpperCase());
      break;
    case "feat":
      parts.push(L(`TWS.FeatSource.${s.source}`));
      if (s.uses?.max && s.uses.per !== "none") parts.push(game.i18n.format("TWS.Sheet.perX", { x: L(`TWS.UsesPer.${s.uses.per}`) }));
      break;
    case "gear":
    case "consumable": {
      const n = itemSlots({ type: item.type, system: s });
      { const amt = firstAmount(s.fx, ["heal", "stamina", "damage"], "used"); if (amt) parts.push(amt.toUpperCase()); }
      parts.push(game.i18n.format(n === 1 ? "TWS.Sheet.slotOne" : "TWS.Sheet.slotMany", { n }));
      break;
    }
    case "ingredient":
      if (s.die && s.die !== "side") parts.push(L(`TWS.IngredientDie.${s.die}`));
      for (const p of s.properties ?? []) parts.push(propertyName(p));
      if (!parts.length) parts.push(L(`TWS.IngredientGroup.${s.group}`));
      break;
  }
  return parts.filter(Boolean).join(" · ");
}

/** Weapon traits as a short hint for equipped cards (Heavy has its own mark there). */
export function traitsOf(item) {
  return [...(item.system.traits ?? [])].filter(t => t !== "heavy" && t !== "versatile").map(t => L(`TWS.WeaponTrait.${t}`)).join(", ");
}

/**
 * Build the view of one item.
 * @param {Item} item
 * @param {object} opts
 * @param {Set<string>} opts.open  ids of rows whose description is expanded
 * @param {boolean} opts.dura      Durability rule on
 * @param {Function} opts.enrich   async (html) => enriched html
 */
export async function itemView(item, { open, dura, enrich }) {
  const s = item.system, act = actionOf(item);
  const img = DEFAULT_IMGS.has(item.img) ? null : item.img;
  const desc = s.description ? await enrich(s.description) : "";
  const v = {
    id: item.id, uuid: item.uuid, type: item.type, name: item.name, img, icon: TYPE_ICON[item.type] ?? "fa-circle",
    meta: metaOf(item), fav: !!s.favorite, act,
    actLabel: act ? `${L(`TWS.Sheet.act.${act}`)} · ${item.name}` : "",
    desc, open: open.has(item.id),
    qty: ["gear", "consumable", "ingredient"].includes(item.type) ? s.quantity : null,
    equipped: !!s.equipped, worn: !!s.worn,
    canEquip: (item.type === "weapon" || item.type === "gear") && !s.equipped,
    canWear: item.type === "armor" && !s.worn,
    marks: []
  };
  if (item.type === "spell") v.marks.push(s.expended ? { cls: "tws-used", text: L("TWS.Sheet.expended") } : { cls: "tws-ready", text: L("TWS.Sheet.ready") });
  if (item.type === "feat") {
    const active = s.mode === "active";
    v.marks.push({ cls: active ? "tws-active" : "tws-passive", text: L(active ? "TWS.Sheet.active" : "TWS.Sheet.passive") });
  }
  if (item.type === "armor" && ["medium", "heavy"].includes(s.category) && s.worn) {
    v.marks.push({ cls: "tws-warn", text: L(s.category === "heavy" ? "TWS.Sheet.disSteAgl" : "TWS.Sheet.disSte") });
  }
  // uses pips (feats with uses) or ready/expended pip (spells)
  if (item.type === "feat" && s.uses?.max) {
    v.pips = Array.from({ length: Math.min(s.uses.max, 8) }, (_, i) => ({ on: i < s.uses.value }));
    v.pipTip = `${s.uses.value} / ${s.uses.max}${s.uses.per !== "none" ? ` ${game.i18n.format("TWS.Sheet.perX", { x: L(`TWS.UsesPer.${s.uses.per}`) })}` : ""}`;
  } else if (item.type === "spell") {
    v.pips = [{ on: !s.expended }];
    v.pipTip = L(s.expended ? "TWS.Sheet.expended" : "TWS.Sheet.ready");
  }
  if (duraTracked(item)) {
    const val = s.durability.value;
    v.dura = { value: val ?? "?", broken: val === 0, unset: val == null, repaired: val !== 0 && !!item.system.durability?.repaired };
    v.broken = val === 0; // greyed icon (user, 2026-12-10)
  }
  if (item.type === "weapon") {
    v.traits = traitsOf(item);
    v.heavy = !!item.system.traits?.has?.("heavy");
    // Versatile: the Two hands switch on the equipped card (approved mock-up automation v2, 2026-12-16)
    if (item.system.traits?.has?.("versatile")) v.twoHands = { on: !!item.system.twoHands };
    // every quality, shown as tags when the row is expanded (user, 2026-12-04)
    v.traitTags = [...(item.system.traits ?? [])].map(t => L(`TWS.WeaponTrait.${t}`)).sort((a, b) => a.localeCompare(b));
    if (item.system.durability?.old) v.traitTags.push(L("TWS.Field.durability.old")); // so the table knows it's old (user, 2026-12-04)
    v.ring = item.system.category === "shield" ? "day" : "night";
    // ammunition picker (approved mock-up batch-b, 2026-12-04)
    if (item.system.ammo?.uses) {
      const am = ammoOf(item), n = am ? Number(am.system.quantity) || 0 : 0;
      const tip = am ? `${am.name} ×${n}` : L("TWS.Ammo.label");
      v.ammo = { out: !am || n <= 0, label: tip, short: am ? String(n) : "?", tip };
    }
  }
  // magic items (approved mock-up magic-items v1.2): spell chips and the attune switch, on a Champion's weapons and gear
  if (ATTUNES.includes(item.type) && item.parent?.type === "champion") {
    const lines = spellLines(item), who = item.parent.uuid;
    if (lines.length) {
      const att = attunement(item, who);
      v.attune = { on: att === "self", other: att === "other", tip: L(att === "self" ? "TWS.Magic.attuned" : att === "other" ? "TWS.Magic.otherAttuned" : "TWS.Magic.attune") };
      v.spells = lines.map(({ i, line }) => {
        const ok = canCastLine(item, line, who);
        return { i, name: lineSpellName(line), ok, icon: ok ? "fa-wand-sparkles" : att !== "self" ? "fa-lock" : "fa-hourglass-end",
          tip: L(ok ? "TWS.Magic.castTip" : att !== "self" ? "TWS.Magic.notAttuned" : "TWS.Magic.usedTip") };
      });
    }
  }
  // no hover tooltips on the sheet (user, 2026-12-04): the description opens with the row's arrow
  return v;
}

/** Sort helper: Foundry sort order, then name. */
export const bySort = (a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name);
