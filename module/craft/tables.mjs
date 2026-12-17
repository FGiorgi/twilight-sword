/**
 * Table rows and item stacking for foraging, cooking, brewing and Monster parts. Which table a rule rolls on comes from
 * the Rule tables setting (module/tables/rule-tables.mjs); the items a row gives are its linked (Document) results.
 */
import { SYSTEM_ID } from "../config.mjs";
import * as C from "./craft-math.mjs";
import { tableFor } from "../tables/rule-tables.mjs";
export { tableFor };

const myLang = () => (game.i18n.lang?.startsWith("it") ? "it" : "en");
const langs = () => (myLang() === "it" ? ["it", "en"] : ["en", "it"]);
const keyOf = e => String(foundry.utils.getProperty(e, `flags.${SYSTEM_ID}.key`) ?? e.name ?? "").toLowerCase();

function packsOf(type, id) {
  const out = [];
  for (const l of langs()) for (const p of game.packs) {
    if (p.metadata.packageType === "world" && p.documentName === type && p.metadata.name === `tws-${l}-${id}`) out.push(p);
  }
  return out;
}

/**
 * Monster loot only (chest tables and imported items by key): replaced by uuids when the converter changes
 * (system.md §11.30 #9). Nothing else may find content by name or key.
 */
export async function findTable(key) {
  const k = String(key).toLowerCase();
  const own = game.tables?.find(t => keyOf(t) === k);
  if (own) return own;
  for (const pack of packsOf("RollTable", "tables")) {
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
    const e = idx.find(x => keyOf(x) === k);
    if (e) return pack.getDocument(e._id);
  }
  return null;
}

/** Plain rows of a table: { range, text, fx, uuid } (uuid = the item a linked row gives, "" for a text row). */
export function rowsOf(table) {
  return (table?.results?.contents ?? []).map(r => {
    const desc = String(r.description ?? "").replace(/<[^>]*>/g, "").trim();
    return { range: r.range, text: desc || String(r.name ?? "").trim(), fx: r.getFlag?.(SYSTEM_ID, "fx") ?? [],
      uuid: r.type === "document" ? String(r.documentUuid ?? "") : "" };
  });
}

/** Roll a table's formula and pick the row: { n, row }. */
export async function drawRow(table) {
  const roll = await new Roll(table?.formula || "1d20").evaluate();
  return { n: roll.total, row: C.rowFor(rowsOf(table), roll.total), roll };
}

/** "Where" lines for the Forage pop-up, from each kind's table description: { kind: text }. */
export async function whereLines(ids = C.FORAGE_KEYS) {
  const out = {};
  for (const kind of ids) {
    const t = await tableFor(kind);
    out[kind] = t ? C.whereOf(t.description) : "";
  }
  return out;
}

/** The item a linked row gives, as item data ready to add, or null (not an item, or gone). */
export async function rowItemData(row) {
  if (!row?.uuid) return null;
  let doc = null;
  try { doc = await fromUuid(row.uuid); } catch { doc = null; }
  if (doc?.documentName !== "Item") return null;
  const data = doc.toObject();
  for (const k of ["_id", "folder", "sort", "ownership"]) delete data[k];
  return data;
}

/** Add n of an item to an actor: same type and name stack, else a new item. Returns the item's name. */
export async function addStack(actor, data, n) {
  const same = actor.items.find(i => i.type === data.type && i.name === data.name);
  if (same) { await same.update({ "system.quantity": (Number(same.system.quantity) || 0) + n }); return same.name; }
  const d = foundry.utils.deepClone(data);
  d.system = { ...(d.system ?? {}), quantity: n };
  await actor.createEmbeddedDocuments("Item", [d]);
  return d.name;
}

/** Monster loot only (see findTable): an imported item by pack id and English key, { uuid, name, img } or null. */
export async function itemRef(id, key) {
  const k = String(key).toLowerCase();
  for (const pack of packsOf("Item", id)) {
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`, "img"] });
    const e = idx.find(x => keyOf(x) === k);
    if (e) return { uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, img: e.img ?? "" };
  }
  return null;
}
