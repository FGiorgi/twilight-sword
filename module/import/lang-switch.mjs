/**
 * Switch the world's content language live (system.md §11.34). The GM changes "Content language" → are-you-sure
 * pop-up → the GM's window swaps the texts of imported content everywhere in the world to the other language's twin
 * (same `flags.twilight-sword.key`): actors (Monster/NPC names, notes, action rows), their items, world items, tokens
 * (unlinked tokens through their own data), Rule tables links, world tables' links. State is never touched; texts the
 * GM edited stay (see lang-swap-math.mjs). Chat cards keep what they say.
 */
import { SYSTEM_ID } from "../config.mjs";
import { popup } from "../party/party.mjs";
import { postNotice } from "../monster/notice.mjs";
import { ruleTables, saveRuleTables } from "../tables/rule-tables.mjs";
import { startingGear, saveStartingGear } from "../creator/starting-gear.mjs";
import * as SG from "../creator/gear-math.mjs";
import { CONTENT_LANGS, contentLang } from "../content-lang.mjs";
import { isLeadWindow } from "../socket.mjs";
import { itemSwap, actorSwap, pickText } from "./lang-swap-math.mjs";

const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const KEY_FIELD = `flags.${SYSTEM_ID}.key`;
const keyOfData = d => foundry.utils.getProperty(d ?? {}, KEY_FIELD) ?? null;

/** Both languages' imported compendiums, loaded: twins by key and a uuid → twin uuid map. */
async function catalogue() {
  const byKey = { en: new Map(), it: new Map() };   // "Item|feat|key" → { data, uuid }
  const info = new Map();                           // uuid → "Item|feat|key"
  for (const pack of game.packs) {
    const m = /^tws-(en|it)-/.exec(pack.metadata.name);
    if (!m || pack.metadata.packageType !== "world") continue;
    const lang = m[1], dn = pack.documentName;
    if (dn === "Item" || dn === "Actor") {
      for (const doc of await pack.getDocuments()) {
        const k = keyOfData(doc);
        if (!k) continue;
        const id = `${dn}|${doc.type}|${String(k).toLowerCase()}`;
        if (!byKey[lang].has(id)) byKey[lang].set(id, { data: doc.toObject(), uuid: doc.uuid });
        info.set(doc.uuid, id);
      }
    } else {
      for (const e of await pack.getIndex({ fields: [KEY_FIELD] })) {
        const k = keyOfData(e) ?? e.name;
        const id = `${dn}|${e.type ?? "base"}|${String(k).toLowerCase()}`;
        if (!byKey[lang].has(id)) byKey[lang].set(id, { data: e, uuid: e.uuid });
        info.set(e.uuid, id);
      }
    }
  }
  return { byKey, info };
}

export async function switchContent(to) {
  if (!game.user.isGM || !CONTENT_LANGS.includes(to)) return null;
  const note = ui.notifications.info(L("TWS.LangSwitch.working"), { permanent: true });
  const count = { actors: 0, items: 0, tokens: 0, links: 0 };
  try {
    const { byKey, info } = await catalogue();
    const twinsOf = id => ({ en: byKey.en.get(id)?.data, it: byKey.it.get(id)?.data });
    const mapUuid = u => { const id = info.get(u); return (id && byKey[to].get(id)?.uuid) || u; };
    // "Body part of" holds the main Monster's name in either language
    const monsterNames = new Map();
    for (const [id, v] of byKey.en) if (id.startsWith("Actor|monster|")) monsterNames.set(String(v.data.name).toLowerCase(), id);
    for (const [id, v] of byKey.it) if (id.startsWith("Actor|monster|")) monsterNames.set(String(v.data.name).toLowerCase(), id);
    const partOf = name => { const id = monsterNames.get(String(name).toLowerCase()); return id ? byKey[to].get(id)?.data.name : undefined; };

    const docKey = (doc, dn) => {
      const k = doc.getFlag?.(SYSTEM_ID, "key") ?? keyOfData(doc);
      if (k) return `${dn}|${doc.type}|${String(k).toLowerCase()}`;
      const src = doc._stats?.compendiumSource;
      return src ? info.get(src) ?? null : null;
    };
    const itemUpdates = (items, ownerTwins) => {
      const ups = [];
      for (const it of items) {
        const k = it.getFlag?.(SYSTEM_ID, "key");
        // a Monster's own feats: its twin's feat with the same key first, then the item compendiums
        let tw = null;
        if (k && ownerTwins) {
          const find = d => (d?.items ?? []).find(x => keyOfData(x)?.toLowerCase?.() === String(k).toLowerCase() && x.type === it.type);
          const t = { en: find(ownerTwins.en), it: find(ownerTwins.it) };
          if (t.en || t.it) tw = t;
        }
        if (!tw) { const id = docKey(it, "Item"); if (id) tw = twinsOf(id); }
        if (!tw?.en && !tw?.it) continue;
        const up = itemSwap(it.toObject(), tw, to, { mapUuid });
        if (up) ups.push({ _id: it.id, ...up });
      }
      return ups;
    };
    const swapActor = async (actor, { token = null } = {}) => {
      const id = docKey(actor, "Actor");
      const tw = id ? twinsOf(id) : null;
      const up = tw && (tw.en || tw.it) ? actorSwap(actor.toObject(), tw, to, { mapUuid, partOf }) : null;
      // the actor's own loot links and "Body part of" even when it has no twin (made by the GM)
      const own = !up && !tw?.en && !tw?.it ? actorSwap({ ...actor.toObject(), system: {} }, {}, to, { mapUuid, partOf }) : null;
      const change = up ?? own;
      if (change) {
        if (!token) {
          const pn = tw ? pickText(actor.prototypeToken?.name, { en: tw.en?.name, it: tw.it?.name }, to) : undefined;
          if (pn !== undefined && ["monster", "npc"].includes(actor.type)) change["prototypeToken.name"] = pn;
        }
        await actor.update(change, { twsLangSwitch: true });
        count.actors++;
      }
      const ups = itemUpdates(actor.items, tw);
      if (ups.length) { await actor.updateEmbeddedDocuments("Item", ups, { twsLangSwitch: true }); count.items += ups.length; }
      return tw;
    };

    // world actors and their items
    const actorTwins = new Map();
    for (const actor of game.actors) actorTwins.set(actor.id, await swapActor(actor));
    // world items
    const wups = itemUpdates(game.items, null);
    if (wups.length) { await Item.updateDocuments(wups, { twsLangSwitch: true }); count.items += wups.length; }
    // tokens on every scene: unlinked ones carry their own data; names follow the twins'
    for (const scene of game.scenes) {
      const tups = [];
      for (const td of scene.tokens) {
        const actor = td.actor;
        if (!actor) continue;
        const tw = td.actorLink ? actorTwins.get(actor.id) : await swapActor(actor, { token: td });
        if (tw && ["monster", "npc"].includes(actor.type)) {
          const n = pickText(td.name, { en: tw.en?.name, it: tw.it?.name }, to);
          if (n !== undefined) tups.push({ _id: td.id, name: n });
        }
      }
      if (tups.length) { await scene.updateEmbeddedDocuments("Token", tups, { twsLangSwitch: true }); count.tokens += tups.length; }
    }
    // Rule tables (slots and regions) point at the new language's tables
    const rt = ruleTables(), next = foundry.utils.deepClone(rt);
    let rtChanged = false;
    for (const [k, v] of Object.entries(rt)) {
      if (typeof v === "string") { const u = mapUuid(v); if (u !== v) { next[k] = u; rtChanged = true; count.links++; } }
      else if (Array.isArray(v)) next[k] = v.map(x => { const u = typeof x === "string" ? mapUuid(x) : x; if (u !== x) { rtChanged = true; count.links++; } return u; });
    }
    if (rtChanged) await saveRuleTables(next);
    // Starting gear (Champion creator) points at the new language's items
    const sg = startingGear();
    if (SG.uuidsOf(sg).some(u => mapUuid(u) !== u)) { count.links += SG.uuidsOf(sg).filter(u => mapUuid(u) !== u).length; await saveStartingGear(SG.mapUuids(sg, mapUuid)); }
    // the GM's own tables: results linked to imported documents follow them
    for (const table of game.tables) {
      const ups = [];
      for (const r of table.results) {
        const u = r.documentUuid;
        if (!u || !info.has(u)) continue;
        const nu = mapUuid(u);
        if (nu === u) continue;
        const tw = twinsOf(info.get(u));
        const n = pickText(r.name, { en: tw.en?.name, it: tw.it?.name }, to);
        ups.push({ _id: r.id, documentUuid: nu, ...(n !== undefined ? { name: n } : {}) });
      }
      if (ups.length) { await table.updateEmbeddedDocuments("TableResult", ups); count.links += ups.length; }
    }
  } catch (err) {
    console.error(`${SYSTEM_ID} | content language switch`, err);
    ui.notifications.error(F("TWS.Import.failed", { error: err.message }));
    return null; // no "done" card after a switch that stopped half-way
  } finally { note?.remove?.(); }
  await postNotice({
    title: "TWS.LangSwitch.title", icon: "fa-language", sub: [L(`TWS.Import.${to}`)],
    lines: [{ icon: "fa-language", key: "TWS.LangSwitch.done", data: { actors: String(count.actors), items: String(count.items), tokens: String(count.tokens), links: String(count.links) } }]
  });
  return count;
}

/** The are-you-sure pop-up: true to switch. */
export async function confirmSwitch(to, event = null) {
  const pick = await popup({
    title: L("TWS.LangSwitch.title"), icon: "fa-language", event,
    body: `<div class="tws-xp-what">${esc(F("TWS.LangSwitch.ask", { lang: L(`TWS.Import.${to}`) }))}</div>`,
    go: () => L("TWS.LangSwitch.go"), read: () => true
  });
  return pick === true;
}

/** Settings window: changing the select asks first; Yes switches at once, No puts the select back. */
export function registerLangSwitch() {
  Hooks.on("renderSettingsConfig", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html?.[0];
      const sel = root?.querySelector(`select[name="${SYSTEM_ID}.contentLang"]`);
      if (!sel || sel.dataset.twsWired) return;
      sel.dataset.twsWired = "1";
      sel.addEventListener("change", async ev => {
        const to = sel.value, from = contentLang();
        if (to === from) return;
        sel.disabled = true;
        const ok = await confirmSwitch(to, ev);
        sel.disabled = false;
        if (!ok) { sel.value = from; return; }
        await game.settings.set(SYSTEM_ID, "contentLang", to);
      });
    } catch (err) { console.error(`${SYSTEM_ID} | content language select`, err); }
  });
}

/** The setting's onChange: the GM who changed it swaps the world (not on the first automatic set). */
export function onContentLangChange(value, options = {}, userId = null) {
  try {
    if (options?.twsNoSwap || !game.user?.isGM || (userId && userId !== game.user.id) || !isLeadWindow()) return;
    switchContent(value);
  } catch (err) { console.error(`${SYSTEM_ID} | content language`, err); }
}
