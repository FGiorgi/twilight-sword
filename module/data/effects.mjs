/**
 * Generic Advantage / Disadvantage from Active Effects. The system ships no such effects (they are content:
 * spells, Way abilities…); it only reads them. See rules.mjs for the target keys.
 */
import { parseTargets } from "../dice/rules.mjs";

export const EDGE_CHANGE_TYPES = { twsAdvantage: "adv", twsDisadvantage: "dis" };

/** Register the two change types in Foundry's effect editor (they change no data: the roll code reads them). */
export function registerEdgeChangeTypes() {
  CONFIG.ActiveEffect.changeTypes.twsAdvantage = { label: "TWS.Effect.advantage", defaultPriority: 0, handler: () => {} };
  CONFIG.ActiveEffect.changeTypes.twsDisadvantage = { label: "TWS.Effect.disadvantage", defaultPriority: 0, handler: () => {} };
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
