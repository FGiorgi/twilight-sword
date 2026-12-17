/**
 * Rule tables (system.md §11.30, approved mock-up mockups/rule-tables.html v1.1): which world or compendium table the
 * rules roll on for each job. Pure data and helpers, no Foundry globals (unit tests).
 */

/** One slot per job the rules roll a table for. group = section of the window; die = what the rule rolls. */
export const SLOTS = [
  { id: "travel", group: "travel", die: 12, icon: "fa-route", label: "TWS.RuleTables.travel" },
  { id: "fruit", group: "forage", die: 20, icon: "fa-apple-whole", label: "TWS.Forage.k.fruit" },
  { id: "meat", group: "forage", die: 20, icon: "fa-drumstick-bite", label: "TWS.Forage.k.meat" },
  { id: "eggs", group: "forage", die: 20, icon: "fa-egg", label: "TWS.Forage.k.eggs" },
  { id: "fish", group: "forage", die: 20, icon: "fa-fish", label: "TWS.Forage.k.fish" },
  { id: "mush", group: "forage", die: 20, icon: "fa-seedling", label: "TWS.Forage.k.mush" },
  { id: "critters", group: "forage", die: 20, icon: "fa-bug", label: "TWS.Forage.k.critters" },
  { id: "healthy", group: "craft", die: 100, icon: "fa-leaf", label: "TWS.IngredientProperty.healthy" },
  { id: "invigorating", group: "craft", die: 100, icon: "fa-bolt", label: "TWS.IngredientProperty.invigorating" },
  { id: "spicy", group: "craft", die: 100, icon: "fa-pepper-hot", label: "TWS.IngredientProperty.spicy" },
  { id: "refreshing", group: "craft", die: 100, icon: "fa-snowflake", label: "TWS.IngredientProperty.refreshing" },
  { id: "mishap", group: "craft", die: 12, icon: "fa-flask", label: "TWS.RuleTables.mishap" },
  { id: "parts", group: "fight", die: 20, icon: "fa-paw", label: "TWS.RuleTables.parts" }
];
export const SLOT_IDS = SLOTS.map(s => s.id);
export const GROUPS = ["travel", "forage", "craft", "fight"];
/** Region tables (a list under Travel): rolled like the travel table. */
export const REGION_DIE = 12;
/** Slots whose rows make something new: only these get the Row effects button. */
export const FX_SLOTS = ["healthy", "invigorating", "spicy", "refreshing", "mishap"];

const str = v => (typeof v === "string" ? v.trim() : "");

/** The stored setting, cleaned: every slot a uuid string ("" = none), regions a list without blanks or repeats. */
export function normalize(value) {
  const v = value && typeof value === "object" ? value : {};
  const out = {};
  for (const id of SLOT_IDS) out[id] = str(v[id]);
  out.regions = [...new Set((Array.isArray(v.regions) ? v.regions : []).map(str).filter(Boolean))];
  return out;
}

/** The die of a simple "1dN" formula, else null. */
export function dieOf(formula) {
  const m = /^\s*1?\s*d\s*(\d+)\s*$/i.exec(String(formula ?? ""));
  return m ? Number(m[1]) : null;
}

/**
 * A slot's state: "none" (no table), "ok", or "warn" (another die: still used).
 * @param {{formula?:string}|null} table
 * @param {number} die
 */
export function statusOf(table, die) {
  if (!table) return "none";
  return dieOf(table.formula) === die ? "ok" : "warn";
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
