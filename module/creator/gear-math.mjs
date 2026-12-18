/**
 * Starting gear (Champion creator, system.md §11.38; approved mock-up mockups/creator.html v2.1). Pure, tested.
 * The world setting `startingGear` = { <way>: { kits: [rows, rows?], green: "3D6", blue: 0 } }. A row:
 *   { id, kind: "item" | "oneOf" | "old", items: [uuid…], qty }
 *   item  = that item; oneOf = the player picks one of items; old = any weapon with Old weapon ticked.
 * The book gives every Way one kit and its Zin (core p. 23–33); a second kit is "this or that" (the Way of Light).
 */

export const WAY_IDS = ["blade", "magic", "light", "wild", "shadow", "song", "hammer", "shield"];
export const ROW_KINDS = ["item", "oneOf", "old"];
/** The rule's own Zin (core p. 23–33: every Way 3D6 Green Zin). Blue Zin is per Way (the import fills it). */
export const DEFAULT_GREEN = "3D6";

const int = v => Math.trunc(Number(v) || 0);
const str = v => (typeof v === "string" ? v : "");
const rid = () => Math.random().toString(36).slice(2, 12);

export function cleanRow(r = {}) {
  const kind = ROW_KINDS.includes(r?.kind) ? r.kind : "item";
  const items = kind === "old" ? [] : [...new Set((Array.isArray(r?.items) ? r.items : []).map(str).filter(Boolean))];
  return { id: str(r?.id) || rid(), kind, items: kind === "item" ? items.slice(0, 1) : items, qty: Math.max(1, Math.min(99, int(r?.qty) || 1)) };
}

/** Dice text the way Foundry reads it: "3d6", "2d6+1", "10" ("" = none). */
export function cleanDice(v) {
  const s = str(v).trim().replace(/\s+/g, "").toLowerCase();
  return /^(\d+d\d+|\d+)([+-](\d+d\d+|\d+))*$/.test(s) ? s.toUpperCase() : "";
}

export function cleanWay(w = {}) {
  const kits = (Array.isArray(w?.kits) ? w.kits : []).slice(0, 2).map(k => (Array.isArray(k) ? k : []).map(cleanRow));
  if (!kits.length) kits.push([]);
  return { kits, green: w?.green === undefined ? DEFAULT_GREEN : cleanDice(w.green), blue: Math.max(0, int(w?.blue)) };
}

/** The whole setting, every Way present. */
export function normalize(v = {}) {
  return Object.fromEntries(WAY_IDS.map(w => [w, cleanWay(v?.[w])]));
}

/** Rows that give something (an item row with its item, a oneOf with items, an old weapon). */
export const rowReady = r => r.kind === "old" || r.items.length > 0;

/** How many things a Way gives (for the Ways list): rows × quantity, both kits. */
export const itemCount = w => (w?.kits ?? []).flat().filter(rowReady).reduce((n, r) => n + r.qty, 0);

/** Is a Way set at all? */
export const hasGear = w => itemCount(w) > 0;

/** Every uuid the setting points at (for the language switch and the window's look-ups). */
export const uuidsOf = v => Object.values(v ?? {}).flatMap(w => (w?.kits ?? []).flat().flatMap(r => r?.items ?? []));

/** The same setting with every uuid passed through map(uuid) → uuid. */
export function mapUuids(v, map) {
  const out = normalize(v);
  for (const w of Object.values(out)) for (const kit of w.kits) for (const r of kit) r.items = r.items.map(u => map(u) || u);
  return out;
}

/**
 * What a kit gives once the player has chosen: [{ uuid, qty }] in kit order, or null while a choice is missing.
 * picks = { <rowId>: uuid } for oneOf and old rows (an old row with qty 2 = picks <rowId>, <rowId>#2…).
 */
export function kitItems(kit = [], picks = {}) {
  const out = [];
  for (const r of kit.filter(rowReady)) {
    if (r.kind === "item") { out.push({ uuid: r.items[0], qty: r.qty }); continue; }
    if (r.kind === "oneOf") {
      const p = r.items.length === 1 ? r.items[0] : picks[r.id];
      if (!p || !r.items.includes(p)) return null;
      out.push({ uuid: p, qty: r.qty });
      continue;
    }
    for (let k = 1; k <= r.qty; k++) {
      const p = picks[k === 1 ? r.id : `${r.id}#${k}`];
      if (!p) return null;
      out.push({ uuid: p, qty: 1 });
    }
  }
  return out;
}

/** The choices a kit still asks for: [{ key, row }] (oneOf with two or more items; old rows once per quantity). */
export function kitChoices(kit = []) {
  const out = [];
  for (const r of kit.filter(rowReady)) {
    if (r.kind === "oneOf" && r.items.length > 1) out.push({ key: r.id, row: r });
    if (r.kind === "old") for (let k = 1; k <= r.qty; k++) out.push({ key: k === 1 ? r.id : `${r.id}#${k}`, row: r, n: k });
  }
  return out;
}

/**
 * Where a starting item goes (mock-up: armor worn, weapons equipped up to 3, the rest carried).
 * items = [{ type, heavy, category }] in order → ["worn" | "equipped" | "carried"]. A heavy weapon counts 2 (core p. 62);
 * only the first armor is worn.
 */
export function placeItems(items = [], max = 3) {
  let used = 0, worn = false;
  return items.map(i => {
    if (i.type === "armor") { if (worn) return "carried"; worn = true; return "worn"; }
    if (i.type === "weapon") {
      const n = i.heavy ? 2 : 1;
      if (used + n > max) return "carried";
      used += n;
      return "equipped";
    }
    return "carried";
  });
}
