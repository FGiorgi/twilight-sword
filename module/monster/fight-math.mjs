/**
 * When a fight starts (approved mock-up automation v2, 2026-12-16): Threat X = number of Champions, Hearts per Champion,
 * and turn order for the Monsters whose card says so (no initiative, first Turns, a Turn after every Champion, always
 * last, a Turn when it takes damage). Pure rules, no Foundry.
 *
 * Feat lines: { kind: "mThreatX" } · { kind: "mHearts", amount: per Champion, base: "" = the card's Hearts | number }
 *             { kind: "mTurn", amount: first Turns, opts: "afterEach last onDamage" (any of them) }
 */

const num = v => Number(v) || 0;
const words = s => String(s ?? "").split(/\s+/).filter(Boolean);

/** What a Monster's feats set when a fight starts, or null. items: plain { type, system }. */
export function setupOf(items) {
  let threatX = false, hearts = null, order = null;
  for (const item of items ?? []) {
    if (item?.type !== "feat") continue;
    for (const l of item.system?.fx ?? []) {
      if (l?.kind === "mThreatX") threatX = true;
      else if (l?.kind === "mHearts" && num(l.amount) > 0) hearts = { per: num(l.amount), base: String(l.base ?? "").trim() === "" ? null : num(l.base) };
      else if (l?.kind === "mTurn") {
        const o = words(l.opts), first = Math.max(0, Math.trunc(num(l.amount)));
        order = { first, afterEach: o.includes("afterEach"), last: o.includes("last"), onDamage: o.includes("onDamage") };
        order.noInit = order.first > 0 || order.afterEach || order.onDamage;
      }
    }
  }
  return threatX || hearts || order ? { threatX, hearts, order } : null;
}

/** Hearts for n Champions: the base (or the card's Hearts) + per × n. */
export const heartsFor = (h, n, cardMax) => (h.base ?? num(cardMax)) + h.per * Math.max(0, num(n));

/** Fixed initiatives: before any D12 (lowest goes first), and after every possible roll. */
export const FIRST_INIT = -1, LAST_INIT = 99;

/**
 * The tracker entries a Monster with a turn order needs. champs: [{ id, init }] (init null = not rolled yet).
 * threat = its Threat (entries for "always last" without fixed Turns).
 * @returns {{role: "first"|"after"|"last"|"skip", champ?: string, init: number|null}[]} or null = roll as usual
 */
export function orderPlan(order, champs, threat = 1) {
  if (!order) return null;
  const out = [];
  for (let k = 0; k < order.first; k++) out.push({ role: "first", init: FIRST_INIT });
  if (order.afterEach) for (const c of champs ?? []) out.push({ role: "after", champ: c.id, init: Number.isFinite(c.init) ? c.init : null });
  if (order.onDamage && !out.length) out.push({ role: "skip", init: LAST_INIT });
  if (order.last && !order.noInit) for (let k = 0; k < Math.max(1, num(threat)); k++) out.push({ role: "last", init: LAST_INIT });
  return out.length ? out : null;
}
