/**
 * Generic Advantage / Disadvantage from Active Effects. The system ships no such effects (they are content:
 * spells, Way abilities…); it only reads them. See rules.mjs for the target keys.
 */
import { parseTargets, edgeMatches } from "../dice/rules.mjs";

export const EDGE_CHANGE_TYPES = { twsAdvantage: "adv", twsDisadvantage: "dis" };

/** Register the two change types in Foundry's effect editor (they change no data: the roll code reads them). */
export function registerEdgeChangeTypes() {
  CONFIG.ActiveEffect.changeTypes.twsAdvantage = { label: "TWS.Effect.advantage", defaultPriority: 0, handler: () => {} };
  CONFIG.ActiveEffect.changeTypes.twsDisadvantage = { label: "TWS.Effect.disadvantage", defaultPriority: 0, handler: () => {} };
  // food and potions (2026-12-14): key = targets / element, value = the bonus ("1", "1 once")
  for (const [type, label] of Object.entries(BONUS_CHANGE_TYPES)) CONFIG.ActiveEffect.changeTypes[type] = { label, defaultPriority: 0, handler: () => {} };
}

/** Changes the roll and damage code read (no data change): roll bonus, damage bonus, element resistance and immunity. */
export const BONUS_CHANGE_TYPES = { twsBonus: "TWS.Effect.bonus", twsDamage: "TWS.Effect.damage", twsResist: "TWS.Effect.resist", twsImmune: "TWS.Effect.immune" };

/** Active changes of one of our types: [{ type, key, value, once, label, uuid }]. */
function changesOf(actor, types) {
  const out = [];
  try {
    for (const effect of actor?.allApplicableEffects?.() ?? []) {
      if (!effect.active) continue;
      for (const c of effect.system?.changes ?? effect.changes ?? []) {
        if (!types.includes(c.type)) continue;
        const v = String(c.value ?? "").trim().toLowerCase();
        out.push({ type: c.type, key: String(c.key ?? ""), value: v.replace(/\s*once$/, ""), once: /once$/.test(v), label: effect.name, uuid: effect.uuid });
      }
    }
  } catch (err) { console.error("twilight-sword | effect changes", err); }
  return out;
}

/** Roll bonuses from effects that apply to a roll: { mods: [{value, label}], once: [uuid] }. */
export function effectMods(actor, roll) {
  const mods = [], once = [];
  for (const c of changesOf(actor, ["twsBonus"])) {
    const v = Math.trunc(Number(c.value) || 0);
    if (!v || !edgeMatches(parseTargets(c.key || "all"), roll)) continue;
    mods.push({ value: v, label: c.label });
    if (c.once) once.push(c.uuid);
  }
  return { mods, once };
}

/** Damage bonuses from effects (attacks): [{ value, label }]. */
export const effectDamage = actor => changesOf(actor, ["twsDamage"]).map(c => ({ value: Math.trunc(Number(c.value) || 0), label: c.label })).filter(b => b.value);

/** Elements resisted / ignored thanks to effects: { resist: Set, immune: Set }. */
export function effectElements(actor) {
  const resist = new Set(), immune = new Set();
  for (const c of changesOf(actor, ["twsResist", "twsImmune"])) (c.type === "twsResist" ? resist : immune).add(c.key || "none");
  return { resist, immune };
}

/**
 * Edges from the actor's active effects (its own and those transferred from items).
 * @returns {{type:"adv"|"dis", targets:string[], label:string, once:boolean, uuid:string}[]}
 */
export function collectEdges(actor) {
  const out = [];
  try {
    for (const effect of actor?.allApplicableEffects?.() ?? []) {
      if (!effect.active) continue;
      for (const c of effect.system?.changes ?? effect.changes ?? []) {
        const type = EDGE_CHANGE_TYPES[c.type];
        if (!type) continue;
        const targets = parseTargets(c.key);
        if (targets.length) out.push({ type, targets, label: effect.name, once: String(c.value ?? "").trim().toLowerCase() === "once", uuid: effect.uuid });
      }
    }
  } catch (err) { console.error("twilight-sword | effect edges", err); }
  return out;
}

/** Remove "once" effects after the roll they helped (effects on items are switched off instead). */
export async function consumeOnce(uuids = []) {
  for (const uuid of uuids) {
    const effect = fromUuidSync(uuid);
    if (!effect?.isOwner) continue;
    if (effect.parent?.documentName === "Actor") await effect.delete();
    else await effect.update({ disabled: true });
  }
}
