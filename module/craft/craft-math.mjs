/**
 * Foraging, cooking and brewing (core p. 74–85; approved mock-up mockups/forage-craft.html v3, 2026-12-14): pure rules,
 * no Foundry globals, shared by the pop-ups, the cards and the unit tests.
 */

/** What can be foraged: ability, amount, the table (its English name = flags key) and, for Meat & Eggs, which result item. */
export const FORAGE = {
  fruit:    { ability: "per", amount: "1d6", table: "Foraging — Fruit & Vegetables", icon: "fa-apple-whole" },
  meat:     { ability: "per", amount: "1d8", table: "Foraging — Meat & Eggs", pick: 0, icon: "fa-drumstick-bite" },
  eggs:     { ability: "per", amount: "1d8", table: "Foraging — Meat & Eggs", pick: 1, icon: "fa-egg" },
  fish:     { ability: "agl", amount: "1d6", table: "Foraging — Fish", rod: true, icon: "fa-fish" },
  mush:     { ability: "kno", amount: "2d6", table: "Foraging — Mushrooms", icon: "fa-seedling" },
  critters: { ability: "per", amount: "2d4", table: "Foraging — Critters", icon: "fa-bug" }
};
export const FORAGE_KEYS = Object.keys(FORAGE);

/** Effect tables by property, and the brewing mishaps (English names = flags key). */
export const PROPERTY_TABLES = {
  healthy: "Cooking & Brewing — Healthy", invigorating: "Cooking & Brewing — Invigorating",
  spicy: "Cooking & Brewing — Spicy", refreshing: "Cooking & Brewing — Refreshing"
};
export const MISHAP_TABLE = "Brewing Mishaps";
export const PROPERTIES = Object.keys(PROPERTY_TABLES);

/** The fishing rod (gear), by its English key. */
export const ROD_KEY = "fishing rod";
export const hasRod = (items = []) => items.some(i => i.type === "gear" && String(i.key ?? i.name ?? "").toLowerCase() === ROD_KEY);

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const SIDES = { d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20 };

/** The result row of a table for a roll (ranges [low, high]); the last row catches anything higher. */
export function rowFor(results = [], n) {
  const v = Math.trunc(num(n));
  const hit = results.find(r => Array.isArray(r.range) && v >= num(r.range[0]) && v <= num(r.range[1]));
  if (hit) return hit;
  const sorted = [...results].filter(r => Array.isArray(r.range)).sort((a, b) => num(a.range[1]) - num(b.range[1]));
  if (!sorted.length) return null;
  return v > num(sorted.at(-1).range[1]) ? sorted.at(-1) : sorted[0];
}

/** The text before ":" of a table description ("At an orchard…: Perception roll…" → "At an orchard…"). */
export const whereOf = description => String(description ?? "").replace(/<[^>]*>/g, "").split(":")[0].trim();

/* ---------------------------------------- ingredients */

/** Can it be a main ingredient (cook) / main component (brew)? Side-only things have no die. */
export function canBeMain(item, brew) {
  const s = item?.system ?? {};
  if (item?.type !== "ingredient" || s.die === "side" || !SIDES[s.die]) return false;
  return brew ? s.category === "component" : s.category === "ingredient";
}

/** Can it be a side? Cooking: side ingredients plus any fruit, vegetable or mushroom; brewing: any component (p. 79). */
export function canBeSide(item, brew) {
  const s = item?.system ?? {};
  if (item?.type !== "ingredient") return false;
  if (brew) return s.category === "component";
  return s.category === "ingredient" && (s.die === "side" || ["fruit", "vegetable", "mushroom"].includes(s.group));
}

/** Brewing base: any component (it gives no die and does not count, p. 84). */
export const canBeBase = item => item?.type === "ingredient" && item.system?.category === "component";

/** Raw fruit and vegetables can be eaten: 1 Heart (p. 76). Side-only ones (rice, herbs) can't. */
export const canEatRaw = item => item?.type === "ingredient" && item.system?.category === "ingredient"
  && ["fruit", "vegetable"].includes(item.system?.group) && item.system?.die !== "side";

/* ---------------------------------------- the pool */

/**
 * The pool: up to 5 units of each of 2 mains (1 die each, their chosen property), plus 1 per side (max 5).
 * @param {{die:string, n:number, prop:string}[]} mains
 * @returns {{dice:number[], flat:number, props:string[], formula:string}} dice = faces of each die
 */
export function poolOf(mains = [], sides = 0) {
  const dice = [], props = [];
  for (const m of mains) {
    const faces = SIDES[m?.die];
    const n = Math.max(0, Math.min(5, Math.trunc(num(m?.n))));
    if (!faces || !n) continue;
    for (let i = 0; i < n; i++) dice.push(faces);
    if (m.prop && !props.includes(m.prop)) props.push(m.prop);
  }
  const flat = Math.max(0, Math.min(5, Math.trunc(num(sides))));
  return { dice, flat, props, formula: formulaOf(dice, flat) };
}

/** "3D4+2D6+2" from die faces (in order of first appearance) and a flat bonus. */
export function formulaOf(dice = [], flat = 0) {
  const groups = [];
  for (const f of dice) {
    const g = groups.find(x => x.f === f);
    if (g) g.n++; else groups.push({ f, n: 1 });
  }
  const parts = groups.map(g => `${g.n}D${g.f}`);
  if (flat) parts.push(String(flat));
  return parts.join("+") || "0";
}

/**
 * After the CHA (cook) / KNO (brew) roll (p. 81, 85): success keeps the pool, a critical adds +10, a failure removes half
 * the dice (rounded up; the smallest go first). Cooking: 0 dice left or a critical failure = slop. Brewing: a critical
 * failure = mishap, 0 dice left = nothing made (user decision, 2026-12-14).
 * @returns {{result:"ok"|"slop"|"mishap"|"nothing", dice:number[], flat:number, bonus:number, removed:number, formula:string}}
 */
export function afterCheck(pool, outcome, { brew = false } = {}) {
  let dice = [...(pool?.dice ?? [])];
  const flat = num(pool?.flat);
  let removed = 0, bonus = 0;
  if (outcome === "fumble") return { result: brew ? "mishap" : "slop", dice: [], flat, bonus, removed: dice.length, formula: "0" };
  if (outcome === "critical") bonus = 10;
  if (outcome === "failure") {
    removed = Math.ceil(dice.length / 2);
    const sorted = dice.map((f, i) => ({ f, i })).sort((a, b) => a.f - b.f || b.i - a.i);
    const gone = new Set(sorted.slice(0, removed).map(x => x.i));
    dice = dice.filter((f, i) => !gone.has(i));
  }
  if (!dice.length) return { result: brew ? "nothing" : "slop", dice: [], flat, bonus, removed, formula: "0" };
  return { result: "ok", dice, flat, bonus, removed, formula: formulaOf(dice, flat + bonus) };
}

/** The value looked up on the tables: with two properties, half the total rounded up, on both tables (p. 81). */
export const lookupValue = (total, props = []) => (props.length > 1 ? Math.ceil(num(total) / 2) : num(total));

/* ---------------------------------------- what is made */

/** Potion colour by property (p. 85): one property → its colour, two → purple. */
export const POTION_COLOR = { healthy: "red", invigorating: "green", spicy: "yellow", refreshing: "blue" };
export const potionColor = (props = []) => (props.length === 1 ? POTION_COLOR[props[0]] ?? "purple" : "purple");
export const POTION_IMG = c => `icons/consumables/potions/bottle-round-label-cork-${c}.webp`;
export const FOOD_IMG = "icons/consumables/food/bowl-stew-brown.webp";
export const SLOP_IMG = "icons/consumables/food/bowl-stew-tofu-potato-brown.webp";

/** Table-row effect lines → the made item's lines: used, on yourself. */
export function madeLines(rows = []) {
  const out = [];
  for (const r of rows) for (const l of r?.fx ?? []) out.push({ ...l, when: "used", who: "self" });
  return out;
}

/** "3 Sunny Cap, 2 River Bass": the units used, by name. */
export function usedText(list = []) {
  const m = new Map();
  for (const u of list) if (u?.name && num(u.n) > 0) m.set(u.name, (m.get(u.name) ?? 0) + num(u.n));
  return [...m].map(([name, n]) => `${n} ${name}`).join(", ");
}

/* ---------------------------------------- eating and drinking */

/** Kinds of line that last (a food or potion effect, one at a time: p. 74). */
export const LASTING = new Set(["adv", "dis", "rollBonus", "weaponDamage", "slots", "maxHearts", "maxStamina", "armor", "reactions",
  "ability", "hot", "cold", "resist", "immune", "giveStatus"]);
/** Does using these lines start a lasting food or potion effect? */
export const startsLasting = (lines = []) => lines.some(l => LASTING.has(l.kind) && l.kind !== "giveStatus" && l.dur !== "instant");

/** Statuses a "remove a status" line may take: any (not K.O. when it says so). */
export function removableFor(line, statuses = [], keys = []) {
  const have = [...statuses].filter(s => keys.includes(s));
  if (line?.status === "anyNotKo" || line?.status === "allNotKo") return have.filter(s => s !== "ko");
  if (line?.status === "any" || line?.status === "all") return have;
  return have.includes(line?.status) ? [line.status] : [];
}
export const removesAll = line => line?.status === "all" || line?.status === "allNotKo";
export const SPECIAL_REMOVE = ["anyNotKo", "any", "allNotKo", "all"];

/** Hearts after healing: "max" fills up; never above max (temporary Hearts are separate). */
export function healTo(cur, max, amount) {
  const c = num(cur), m = num(max);
  if (amount === "max") return Math.max(c, m);
  return Math.max(c, Math.min(m, c + num(amount)));
}
