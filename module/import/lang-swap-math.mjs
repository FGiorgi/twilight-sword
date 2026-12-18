/**
 * Switching the world's content language (system.md §11.34): pure rules, no Foundry.
 * A text is swapped only while it is still one of the two imported originals (English or Italian twin);
 * a text the GM changed by hand stays. State (Hearts, uses, durability, equipped…) is never touched.
 */

export const ITEM_TEXT = ["description", "effect", "failure", "critFailure", "range", "activation"];
export const ACTOR_TEXT = ["notes", "role"];
const ROW_TEXT = ["name", "effect"];

const same = (a, b) => String(a ?? "") === String(b ?? "");

/**
 * The value to write for one text, or undefined to keep it.
 * twins: { en, it } values of the same field; to: "en" | "it".
 */
export function pickText(cur, twins, to) {
  const want = twins?.[to];
  if (want === undefined || want === null) return undefined;
  if (same(cur, want)) return undefined;
  const from = to === "it" ? "en" : "it";
  return same(cur, twins[from]) ? want : undefined;
}

/** Two twins' values of a path, for pickText. */
const pair = (twins, get) => ({ en: twins.en ? get(twins.en) : undefined, it: twins.it ? get(twins.it) : undefined });

/**
 * Update for one item (plain data) from its two twins (plain data). mapUuid(uuid) → the other language's uuid (or the same).
 * @returns {object|null} a Foundry update ({ name, "system.x": … }) or null
 */
export function itemSwap(item, twins, to, { mapUuid = u => u } = {}) {
  const up = {};
  const s = item.system ?? {};
  const n = pickText(item.name, pair(twins, d => d.name), to);
  if (n !== undefined) up.name = n;
  for (const k of ITEM_TEXT) {
    if (!(k in s)) continue;
    const v = pickText(s[k], pair(twins, d => d.system?.[k]), to);
    if (v !== undefined) up[`system.${k}`] = v;
  }
  // effect lines: the "Other" text by position (same number of lines as the twins), spell links by uuid
  const fx = Array.isArray(s.fx) ? s.fx : null;
  if (fx) {
    const tw = pair(twins, d => d.system?.fx);
    const lined = Array.isArray(tw.en) && Array.isArray(tw.it) && tw.en.length === fx.length && tw.it.length === fx.length;
    let changed = false;
    const next = fx.map((l, i) => {
      const out = { ...l };
      if (lined) {
        const t = pickText(l.text, { en: tw.en[i]?.text, it: tw.it[i]?.text }, to);
        if (t !== undefined) { out.text = t; changed = true; }
      }
      if (l.spell) { const u = mapUuid(l.spell); if (u && u !== l.spell) { out.spell = u; changed = true; } }
      return out;
    });
    if (changed) up["system.fx"] = next;
  }
  return Object.keys(up).length ? up : null;
}

/**
 * Update for one actor's own data (not its items). Monster and NPC names switch; Champions and parties keep theirs.
 * Monster action rows match by position. Loot links (mapUuid) and "Body part of" (partOf(name) → new name) follow.
 */
export function actorSwap(actor, twins, to, { mapUuid = u => u, partOf = null } = {}) {
  const up = {};
  const s = actor.system ?? {};
  if (["monster", "npc"].includes(actor.type)) {
    const n = pickText(actor.name, pair(twins, d => d.name), to);
    if (n !== undefined) up.name = n;
  }
  for (const k of ACTOR_TEXT) {
    if (!(k in s)) continue;
    const v = pickText(s[k], pair(twins, d => d.system?.[k]), to);
    if (v !== undefined) up[`system.${k}`] = v;
  }
  for (const list of ["actions", "specials"]) {
    const rows = Array.isArray(s[list]) ? s[list] : null;
    if (!rows) continue;
    const tw = pair(twins, d => d.system?.[list]);
    if (!Array.isArray(tw.en) || !Array.isArray(tw.it)) continue;
    let changed = false;
    const next = rows.map((r, i) => {
      const out = { ...r };
      for (const k of ROW_TEXT) {
        const v = pickText(r[k], { en: tw.en[i]?.[k], it: tw.it[i]?.[k] }, to);
        if (v !== undefined) { out[k] = v; changed = true; }
      }
      return out;
    });
    if (changed) up[`system.${list}`] = next;
  }
  const flags = actor.flags?.["twilight-sword"] ?? {};
  if (Array.isArray(flags.loot) && flags.loot.length) {
    let changed = false;
    const next = flags.loot.map(l => { const u = mapUuid(l?.uuid); if (u && u !== l?.uuid) { changed = true; return { ...l, uuid: u }; } return l; });
    if (changed) up["flags.twilight-sword.loot"] = next;
  }
  if (flags.partOf && partOf) {
    const v = partOf(flags.partOf);
    if (v && v !== flags.partOf) up["flags.twilight-sword.partOf"] = v;
  }
  return Object.keys(up).length ? up : null;
}

/** A token's name follows its actor's name when it was the old one. */
export function tokenName(tokenName, oldName, newName) {
  return oldName && newName && same(tokenName, oldName) && !same(oldName, newName) ? newName : undefined;
}

