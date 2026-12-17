/**
 * Rule tables (system.md §11.30, approved mock-up mockups/rule-tables.html v1.1): which world or compendium table the
 * rules roll on for each job. Pure data and helpers, no Foundry globals (unit tests).
 */

/**
 * One slot per job the rules roll a table for. group = section of the window; die = what the rule rolls.
 * roll "table": the table's own formula is rolled (any die; another one only warns). roll "rule": the number comes from
 * the rules (ingredient dice, the Journey die, the Threat die): totals past the last row take the last row.
 */
export const SLOTS = [
  { id: "travel", roll: "rule", group: "travel", die: 12, icon: "fa-route", label: "TWS.RuleTables.travel" },
  { id: "fruit", roll: "table", group: "forage", die: 20, icon: "fa-apple-whole", label: "TWS.Forage.k.fruit" },
  { id: "meat", roll: "table", group: "forage", die: 20, icon: "fa-drumstick-bite", label: "TWS.Forage.k.meat" },
  { id: "eggs", roll: "table", group: "forage", die: 20, icon: "fa-egg", label: "TWS.Forage.k.eggs" },
  { id: "fish", roll: "table", group: "forage", die: 20, icon: "fa-fish", label: "TWS.Forage.k.fish" },
  { id: "mush", roll: "table", group: "forage", die: 20, icon: "fa-seedling", label: "TWS.Forage.k.mush" },
  { id: "critters", roll: "table", group: "forage", die: 20, icon: "fa-bug", label: "TWS.Forage.k.critters" },
  { id: "healthy", roll: "rule", group: "craft", die: 100, icon: "fa-leaf", label: "TWS.IngredientProperty.healthy" },
  { id: "invigorating", roll: "rule", group: "craft", die: 100, icon: "fa-bolt", label: "TWS.IngredientProperty.invigorating" },
  { id: "spicy", roll: "rule", group: "craft", die: 100, icon: "fa-pepper-hot", label: "TWS.IngredientProperty.spicy" },
  { id: "refreshing", roll: "rule", group: "craft", die: 100, icon: "fa-snowflake", label: "TWS.IngredientProperty.refreshing" },
  { id: "mishap", roll: "table", group: "craft", die: 12, icon: "fa-flask", label: "TWS.RuleTables.mishap" },
  { id: "parts", roll: "rule", group: "fight", die: 20, icon: "fa-paw", label: "TWS.RuleTables.parts" }
];
export const SLOT_IDS = SLOTS.map(s => s.id);
export const GROUPS = ["travel", "forage", "craft", "fight"];
/** Region tables (a list under Travel): rolled like the travel table. */
export const REGION_DIE = 12;
/** Slots whose rows make something new: only these get the Row effects button. */
export const FX_SLOTS = ["healthy", "invigorating", "spicy", "refreshing", "mishap"];

const str = v => (typeof v === "string" ? v.trim() : "");

/** Extra foraging tables and properties (mock-up v2): their choices. */
export const FORAGE_ICONS = ["fa-water", "fa-leaf", "fa-feather", "fa-shrimp", "fa-worm", "fa-carrot", "fa-lemon", "fa-wheat-awn", "fa-spider", "fa-gem"];
export const PROP_COLOURS = ["#0b6d67", "#23407a", "#7a2a5e", "#9b1f60", "#9c3d10", "#6b4423", "#4f5b14", "#3d4a5c"];
export const POTIONS = ["red", "green", "yellow", "blue", "purple"];
export const ABILITY_IDS = ["per", "agl", "kno", "str", "vit", "wil", "cha", "ste"];
/** Extra rows roll like their built-in kin: foraging the table's formula (no set die), properties a rule number up to 100. */
export const EXTRA_FORAGE = { roll: "table", die: null };
export const EXTRA_PROP = { roll: "rule", die: 100 };
const pickOf = (v, list, d) => (list.includes(v) ? v : d);
const AMOUNT = /^\s*\d*\s*d\s*\d+(\s*[+-]\s*\d+)?\s*$|^\s*\d+\s*$/i;

/** One extra foraging table, cleaned. */
export function cleanForage(e) {
  const x = e && typeof e === "object" ? e : {};
  return { id: str(x.id), name: str(x.name), icon: pickOf(x.icon, FORAGE_ICONS, FORAGE_ICONS[0]), ability: pickOf(x.ability, ABILITY_IDS, "per"),
    amount: AMOUNT.test(String(x.amount ?? "")) ? String(x.amount).replace(/\s+/g, "").toLowerCase() : "1d6", rod: !!x.rod, table: str(x.table) };
}
/** One extra property, cleaned. */
export function cleanProp(e) {
  const x = e && typeof e === "object" ? e : {};
  return { id: str(x.id), name: str(x.name), colour: pickOf(x.colour, PROP_COLOURS, PROP_COLOURS[0]), potion: pickOf(x.potion, POTIONS, "purple"), table: str(x.table) };
}

/** The stored setting, cleaned: every slot a uuid string ("" = none), regions a list without blanks or repeats. */
export function normalize(value) {
  const v = value && typeof value === "object" ? value : {};
  const out = {};
  for (const id of SLOT_IDS) out[id] = str(v[id]);
  out.regions = [...new Set((Array.isArray(v.regions) ? v.regions : []).map(str).filter(Boolean))];
  const list = (a, clean) => { const seen = new Set(SLOT_IDS); return (Array.isArray(a) ? a : []).map(clean).filter(e => e.id && !seen.has(e.id) && seen.add(e.id)); };
  out.forageExtra = list(v.forageExtra, cleanForage);
  out.propExtra = list(v.propExtra, cleanProp);
  return out;
}

/** The die of a simple "1dN" formula, else null. */
export function dieOf(formula) {
  const m = /^\s*1?\s*d\s*(\d+)\s*$/i.exec(String(formula ?? ""));
  return m ? Number(m[1]) : null;
}

/**
 * Gaps in a table's rows from 1 to top (numbers no row covers), merged: [[a, b], …].
 * @param {Array<[number, number]>} ranges
 */
export function gapsOf(ranges, top) {
  const t = Math.trunc(Number(top) || 0);
  if (t < 1) return [];
  const hit = new Array(t + 1).fill(false);
  for (const r of ranges ?? []) if (Array.isArray(r)) for (let n = Math.max(1, r[0]); n <= Math.min(t, r[1]); n++) hit[n] = true;
  const out = [];
  for (let n = 1; n <= t; n++) if (!hit[n]) { if (out.length && out.at(-1)[1] === n - 1) out.at(-1)[1] = n; else out.push([n, n]); }
  return out;
}
const endOf = ranges => Math.max(0, ...(ranges ?? []).filter(Array.isArray).map(r => Number(r[1]) || 0));

/**
 * A slot's state, worst first: { state: "none" | "gap" | "other" | "stops" | "ok", a, b }.
 * gap: rows skip a–b. other: the table rolls another die than the rule (it is still rolled). stops: the rows end at a,
 * the rule's number reaches b (higher totals take the last row).
 * @param {{formula?:string, ranges?:Array<[number, number]>}|null} table
 * @param {{roll:"table"|"rule", die:number|null}} slot
 */
export function statusOf(table, slot) {
  if (!table) return { state: "none" };
  const ranges = table.ranges ?? [];
  const end = endOf(ranges);
  if (slot.roll === "table") {
    const d = dieOf(table.formula);
    const gaps = gapsOf(ranges, d ?? end);
    if (gaps.length) return { state: "gap", a: gaps[0][0], b: gaps[0][1] };
    if (slot.die && d !== slot.die) return { state: "other", a: dieLabel(table.formula), b: `D${slot.die}` };
    return { state: "ok" };
  }
  const gaps = gapsOf(ranges, end);
  if (gaps.length) return { state: "gap", a: gaps[0][0], b: gaps[0][1] };
  if (slot.die && end < slot.die) return { state: "stops", a: end, b: slot.die };
  return { state: "ok" };
}

/** How a table's die reads on the warning: "D12", or the formula itself when it is not one die. */
export function dieLabel(formula) {
  const d = dieOf(formula);
  return d ? `D${d}` : String(formula ?? "").toUpperCase() || "—";
}

/**
 * Empty rows for a blank table: one per number up to D20, ten even bands above (D100: 1–10 … 91–100).
 * No book ranges: the GM (or the import) fills them.
 */
export function blankRanges(die) {
  const n = Math.max(1, Math.trunc(Number(die) || 0));
  const step = n > 20 ? Math.ceil(n / 10) : 1;
  const out = [];
  for (let a = 1; a <= n; a += step) out.push([a, Math.min(n, a + step - 1)]);
  return out;
}

/** The slots with no table, in window order. */
export const emptySlots = value => { const v = normalize(value); return SLOTS.filter(s => !v[s.id]); };
