/**
 * The spell inside a weapon, gear or scroll (user, 2026-12-19): each item keeps its own copy in the "cast" line
 * (line.data), so it can be changed for that item only. Lines from before (imported scrolls) only point at a spell
 * (line.spell); their copy is made the first time the spell is opened.
 */
const open = new Map();   // "<item uuid>|<index>" → the open copy

/** A spell's data as an item's copy: no id, folder, sort or stats; ready, not a favourite. */
export function spellCopy(spell) {
  const d = spell.toObject();
  for (const k of ["_id", "folder", "sort", "ownership", "_stats"]) delete d[k];
  if (d.system) { d.system.expended = false; d.system.favorite = false; }
  return d;
}

/** The line's spell name without loading anything. */
export function lineSpellName(line) {
  if (line?.data?.name) return line.data.name;
  try { return fromUuidSync(line.spell, { strict: false })?.name ?? line.text ?? "?"; } catch { return line?.text || "?"; }
}

/** The line's spell as a document: the item's copy (not saved anywhere), else the spell it points at. */
export async function lineSpell(item, index) {
  const line = item?.system.fx?.[index];
  if (!line) return null;
  if (line.data) return new Item.implementation(foundry.utils.deepClone(line.data));
  try { const s = await fromUuid(line.spell); return s?.type === "spell" ? s : null; } catch { return null; }
}

/**
 * Open the item's copy of a spell. Changes made in its sheet go into the item's line (the item must be editable by the
 * user; otherwise the sheet is read-only).
 */
export async function openLineSpell(item, index) {
  const line = item?.system.fx?.[index];
  if (!line) return null;
  const key = `${item.uuid}|${index}`;
  const had = open.get(key);
  if (had?.sheet?.rendered) return had.sheet.bringToFront?.() ?? had.sheet.render({ force: true });
  let data = line.data;
  if (!data) {
    let src = null;
    try { src = await fromUuid(line.spell); } catch { src = null; }
    if (src?.type !== "spell") return ui.notifications.warn("TWS.Magic.noSpell", { localize: true });
    data = spellCopy(src);
  }
  const lvl = item.isOwner ? CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER : CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
  const doc = new Item.implementation({ ...foundry.utils.deepClone(data), _id: foundry.utils.randomID(), ownership: { default: 0, [game.user.id]: lvl } });
  // the sheet saves through update(): write into the item's line instead of the database
  doc.update = async (changes = {}) => {
    doc.updateSource(changes);
    const fx = foundry.utils.deepClone(item._source.system.fx ?? []);
    if (!fx[index]) return doc;
    const copy = doc.toObject();
    for (const k of ["_id", "folder", "sort", "ownership", "_stats"]) delete copy[k];
    fx[index].data = copy;
    fx[index].text = copy.name;
    await item.update({ "system.fx": fx });
    doc.sheet?.render();
    return doc;
  };
  open.set(key, doc);
  // the form saves a document that is in no collection: send it to update() above, never create a world item
  const sheet = doc.sheet;
  sheet._processSubmitData = async (event, form, submitData) => { await doc.update(submitData); return {}; };
  return sheet.render({ force: true });
}
