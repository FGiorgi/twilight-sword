/**
 * Pure roll rules (no Foundry globals), shared by the roll code and the unit tests. Core rulebook p. 38–39, 42, 48, 54, 62–63, 90–91.
 * Sources are i18n keys (or plain names for items) so the card can list them.
 */

/** Total modifier is capped at ±3 (p. 38). */
export const MOD_CAP = 3;
export const capMod = m => Math.max(-MOD_CAP, Math.min(MOD_CAP, Math.trunc(Number(m) || 0)));

/**
 * Advantage and Disadvantage never stack (user rule, 2026-12-04): any Advantage together with any Disadvantage = Neutral.
 * @param {string[]} adv  Advantage sources
 * @param {string[]} dis  Disadvantage sources
 * @returns {"advantage"|"disadvantage"|"none"}
 */
export function resolveEdge(adv = [], dis = []) {
  const a = adv.length > 0, d = dis.length > 0;
  if (a && d) return "none";
  return a ? "advantage" : d ? "disadvantage" : "none";
}

/** D12 formula for an edge: Advantage keeps the lower, Disadvantage the higher. */
export const formulaFor = edge => edge === "advantage" ? "2d12kl" : edge === "disadvantage" ? "2d12kh" : "1d12";

/**
 * Outcome of a roll-under D12 check. 1 is always a critical success, 12 always a critical failure;
 * K.O. fails every roll (p. 54).
 */
export function outcomeOf(kept, target, { ko = false, critOn = 1 } = {}) {
  if (ko) return "failure";
  // critOn: a feat may make a 2 a critical hit too (phase 0.4); 12 always fumbles
  if (kept === 1 || (kept <= (Number(critOn) || 1) && kept < 12)) return "critical";
  if (kept === 12) return "fumble";
  return kept <= target ? "success" : "failure";
}
export const isSuccess = outcome => outcome === "success" || outcome === "critical";

/** Remove duplicate sources, keep order. */
export const uniq = list => [...new Set(list)];

/**
 * Extra Advantage/Disadvantage for an action, on top of the ability's own sources (p. 45, 47, 54).
 * @param {"check"|"attack"|"dodge"|"parry"|"cast"} action
 * @param {Set<string>} statuses
 * @param {object} [o]
 */
export function actionSources(action, statuses = new Set()) {
  const adv = [], dis = [];
  if (action === "attack") {
    if (statuses.has("blind")) dis.push("TWS.Status.blind");
    if (statuses.has("prone")) dis.push("TWS.Status.prone");
  }
  if (action === "dodge" && statuses.has("blind")) dis.push("TWS.Status.blind");
  if (action === "parry" && statuses.has("prone")) dis.push("TWS.Status.prone");
  return { adv, dis };
}

/**
 * Advantage / Disadvantage from Active Effects (generic hook; the effects themselves are content).
 * An effect change of type "twsAdvantage" / "twsDisadvantage" names its targets in the key:
 * "all" (every ability roll), an ability key, "attack", "ranged", "dodge", "parry" (several: space or comma).
 * Value "once": the effect is removed after the next roll it applied to.
 */
/** Today's key for Last HOPE (once per Session, core p. 35: one real day = one Session).
 *  The day starts at 5 in the morning, local time: an evening running past midnight stays one Session.
 *  shortcut: each viewer reads their own clock, so a player in another time zone may see the button wrongly (the GM's
 *  check still decides); store the GM's key and time zone if a table ever spans zones. */
export function sessionKey(now = new Date()) {
  const d = new Date(now.getTime() - 5 * 3600000);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
}

export const parseTargets = key => String(key ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);

/**
 * Does an edge with these targets apply to this roll?
 * @param {string[]} targets
 * @param {{ability?:string, action?:string, ranged?:boolean}} roll
 */
export function edgeMatches(targets, { ability = "", action = "check", ranged = false } = {}) {
  const attack = action === "attack" || action === "unarmed";
  return targets.some(t => (t === "all" && !!ability) || (ability && t === ability)
    || (t === "attack" && attack) || (t === "ranged" && attack && ranged) || (t === "melee" && attack && !ranged)
    || (t === "dodge" && action === "dodge") || (t === "parry" && action === "parry")
    || (t === "initiative" && action === "initiative"));
}

/**
 * Effect sources for a roll that are not already counted on the ability (attack / ranged / dodge / parry),
 * plus the uuids of "once" effects that this roll uses up.
 * @param {{type:"adv"|"dis", targets:string[], label:string, once?:boolean, uuid?:string}[]} edges
 */
export function effectSources(edges = [], roll = {}) {
  const adv = [], dis = [], once = [];
  for (const e of edges) {
    if (!edgeMatches(e.targets, roll)) continue;
    if (e.once && e.uuid) once.push(e.uuid);
    // "all" / the rolled ability are already listed on the ability (derive.edgeSources)
    if (roll.ability && e.targets.some(t => t === "all" || t === roll.ability)) continue;
    (e.type === "adv" ? adv : dis).push(e.label);
  }
  return { adv, dis, once: [...new Set(once)] };
}

/**
 * Everything a weapon attack needs (p. 48, 62–63).
 * @param {object} w  { name, system } with system.rollAbility (or ability/category/traits)
 */
export function weaponAttack(w) {
  const s = w.system ?? {};
  const traits = new Set(s.traits ?? []);
  const ability = s.rollAbility ?? (s.ability || (s.category === "ranged" ? "per" : traits.has("finesse") ? "agl" : "str"));
  const mods = traits.has("accurate") ? [{ value: 1, label: "TWS.WeaponTrait.accurate" }] : [];
  const twoHands = traits.has("versatile") && !!s.twoHands; // Versatile in both hands: +1 damage (core p. 62)
  const bonus = Number(s.damageBonus) || 0;
  const damage = (s.damage || "").trim() ? `${s.damage}${bonus ? (bonus > 0 ? ` + ${bonus}` : ` - ${-bonus}`) : ""}` : "";
  return {
    ability, mods, damage, twoHands,
    extraDamage: twoHands ? [{ value: 1, label: "TWS.Weapon.twoHandsMod" }] : [],
    elemental: traits.has("elemental") ? "1d4" : "",
    element: s.element && s.element !== "none" ? s.element : "",
    ranged: s.category === "ranged" || traits.has("thrown")
  };
}

/** Unarmed: STR roll, 1D2 damage, 1D4 with STR 8+ (p. 48). */
export const unarmedDamage = str => (Number(str) >= 8 ? "1d4" : "1d2");

/** Durability test (p. 73): a D12 higher than the durability breaks the weapon; otherwise durability −1. */
export function durabilityResult(roll, value) {
  const v = Number(value) || 0;
  return roll > v ? { broken: true, value: 0 } : { broken: false, value: Math.max(0, v - 1) };
}

/**
 * Starting durability (p. 73): a D12 when the weapon is acquired; −1 small (also old, Monster loot), +1 heavy or shield
 * (also bought at a shop), each side at most 3; the result stays 1–12. The system knows small, heavy and shield;
 * the GM edits the number for the rest.
 */
export function durabilityStart(d12, { small = false, old = false, loot = false, heavy = false, shield = false, shop = false } = {}) {
  const minus = Math.min(3, (small ? 1 : 0) + (old ? 1 : 0) + (loot ? 1 : 0)), plus = Math.min(3, (heavy ? 1 : 0) + (shield ? 1 : 0) + (shop ? 1 : 0));
  return { mod: plus - minus, value: Math.max(1, Math.min(12, Number(d12) + plus - minus)) };
}

/** A blacksmith's repair (p. 73): 50 Green Zin. */
export const REPAIR_COST = 50;
/** Can this weapon be repaired: damaged (below its starting value), not broken, not repaired since it was last damaged. */
export function repairState(d = {}) {
  const v = d.value, max = d.max;
  if (v === 0) return "broken";
  if (v == null || max == null || v >= max) return "";
  return d.repaired ? "repaired" : "can";
}
/** Who pays a repair (Green Zin): the Champion what they can, the party the rest; null when both together can't. */
export function repairPay(own, party, cost = REPAIR_COST) {
  const mine = Math.min(Math.max(0, own), cost), rest = cost - mine;
  return rest > Math.max(0, party) ? null : { own: mine, party: rest };
}

/**
 * Damage a creature takes from an attack (core p. 68, 88): weakness doubles, resistance halves (rounded up), both cancel;
 * then Armor is subtracted. Never below 0.
 * @param {number} damage
 * @param {{element?:string, weak?:Set<string>, resist?:Set<string>, armor?:number}} o   "none" in weak/resist = every element
 * @returns {{taken:number, afterElement:number, armor:number, mult:"weak"|"resist"|"immune"|""}}
 */
export function damageTaken(damage, { element = "", weak = new Set(), resist = new Set(), immune = new Set(), armor = 0 } = {}) {
  let n = Math.max(0, Math.trunc(Number(damage) || 0));
  const el = element && element !== "none" ? element : "";
  const hit = set => !!el && (set.has(el) || set.has("none"));
  // immunity to the element (food and potions, 2026-12-14): no damage
  if (hit(immune)) return { taken: 0, afterElement: 0, armor: Math.max(0, Math.trunc(Number(armor) || 0)), mult: "immune" };
  const w = hit(weak), r = hit(resist);
  let mult = "";
  if (w && !r) { n *= 2; mult = "weak"; }
  else if (r && !w) { n = Math.ceil(n / 2); mult = "resist"; }
  const a = Math.max(0, Math.trunc(Number(armor) || 0));
  return { taken: Math.max(0, n - a), afterElement: n, armor: a, mult };
}

/** Critical hits double the damage of attacks, never of spells (p. 48); a feat may make it triple (mult, phase 0.4). */
export const damageMultiplier = (outcome, kind, mult = 2) => (outcome === "critical" && kind === "attack" ? Math.max(2, Number(mult) || 2) : 1);

/**
 * Initiative order (p. 42): lowest first; on a tie a Champion goes before a Monster; then by id.
 * @param {{initiative:number|null, champion:boolean, id:string}} a
 */
export function compareInitiative(a, b) {
  const na = Number.isFinite(a.initiative) ? a.initiative : Infinity;
  const nb = Number.isFinite(b.initiative) ? b.initiative : Infinity;
  if (na !== nb) return na - nb;
  if (a.champion !== b.champion) return a.champion ? -1 : 1;
  return a.id > b.id ? 1 : -1;
}

/** "Reroll all 1s on damage rolls" (phase 0.4 batch 2): every die term of a formula rerolls a 1 once ("1d6" → "1d6r1"). */
export const rerollOnes = formula => String(formula ?? "").replace(/(\d*d\d+)(?!\d|r)/gi, "$1r1");

/** The wheel of the elements (p. 88): each beats the next; the last beats the first. Light and Darkness beat each other. */
export const WHEEL = ["fire", "ice", "wind", "earth", "thunder", "water"];

/**
 * Elemental affinity (p. 88): immune to its element, weak against the previous one on the wheel, resistant to the next.
 * Light/Darkness: immune to itself, weak against the other.
 * @returns {{immune:Set<string>, weak:Set<string>, resist:Set<string>}}
 */
export function affinityElements(affinity) {
  const out = { immune: new Set(), weak: new Set(), resist: new Set() };
  const a = String(affinity ?? "");
  if (a === "light" || a === "darkness") {
    out.immune.add(a);
    out.weak.add(a === "light" ? "darkness" : "light");
    return out;
  }
  const i = WHEEL.indexOf(a);
  if (i < 0) return out;
  out.immune.add(a);
  out.weak.add(WHEEL[(i + WHEEL.length - 1) % WHEEL.length]);
  out.resist.add(WHEEL[(i + 1) % WHEEL.length]);
  return out;
}
