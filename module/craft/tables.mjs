/**
 * The imported roll tables and ingredients (world compendiums tws-<lang>-tables / -ingredients), found by their
 * English key, in the user's language first. Book text never ships with the system: without the import there is
 * no "where" line and foraging finds nothing (the card says so).
 */
import { SYSTEM_ID } from "../config.mjs";
import * as C from "./craft-math.mjs";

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

const tableCache = new Map();
/** A RollTable by English key: the world's own tables first, then the imported compendium. */
export async function findTable(key) {
  const k = String(key).toLowerCase();
  const own = game.tables?.find(t => keyOf(t) === k);
  if (own) return own;
  const id = `${myLang()}|${k}`;
  if (tableCache.has(id)) return tableCache.get(id);
  for (const pack of packsOf("RollTable", "tables")) {
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
    const e = idx.find(x => keyOf(x) === k);
    if (e) { const t = await pack.getDocument(e._id); tableCache.set(id, t); return t; }
  }
  return null;
}
export const clearTableCache = () => tableCache.clear();

/** Plain rows of a table: { range, text, fx, items }. */
export function rowsOf(table) {
  return (table?.results?.contents ?? []).map(r => ({
    range: r.range, text: String(r.description ?? r.text ?? r.name ?? "").replace(/<[^>]*>/g, "").trim(),
    fx: r.getFlag?.(SYSTEM_ID, "fx") ?? [], items: r.getFlag?.(SYSTEM_ID, "items") ?? []
  }));
}

/** Roll a table's formula and pick the row: { n, row }. */
export async function drawRow(table) {
  const roll = await new Roll(table?.formula || "1d20").evaluate();
  return { n: roll.total, row: C.rowFor(rowsOf(table), roll.total), roll };
}

/** "Where" lines for the Forage pop-up: { kind: text } (empty without the import). */
export async function whereLines() {
  const out = {};
  for (const [kind, f] of Object.entries(C.FORAGE)) {
    const t = await findTable(f.table);
    out[kind] = t ? C.whereOf(t.description) : "";
  }
  return out;
}

/** An imported ingredient by English key (as item data, ready to add), or null. */
export async function ingredientData(key) {
  const k = String(key).toLowerCase();
  for (const pack of packsOf("Item", "ingredients")) {
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
    const e = idx.find(x => keyOf(x) === k);
    if (e) { const doc = await pack.getDocument(e._id); const data = doc.toObject(); delete data._id; delete data.folder; delete data.sort; return data; }
  }
  return null;
}

/** Add n of an item to an actor: same key and type stack, else a new item. Returns the item's name. */
export async function addStack(actor, data, n) {
  const key = String(data.flags?.[SYSTEM_ID]?.key ?? data.name).toLowerCase();
  const same = actor.items.find(i => i.type === data.type && String(i.getFlag(SYSTEM_ID, "key") ?? i.name).toLowerCase() === key && i.name === data.name);
  if (same) { await same.update({ "system.quantity": (Number(same.system.quantity) || 0) + n }); return same.name; }
  const d = foundry.utils.deepClone(data);
  d.system = { ...(d.system ?? {}), quantity: n };
  await actor.createEmbeddedDocuments("Item", [d]);
  return d.name;
}

/** An imported item by pack id and English key, for a chip to drag: { uuid, name, img } or null (user's language first). */
export async function itemRef(id, key) {
  const k = String(key).toLowerCase();
  for (const pack of packsOf("Item", id)) {
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`, "img"] });
    const e = idx.find(x => keyOf(x) === k);
    if (e) return { uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, img: e.img ?? "" };
  }
  return null;
}
