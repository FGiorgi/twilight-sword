/**
 * Import (phase 0.4; approved mock-up import v1). GM only.
 * - Import content (Compendiums tab): the converted content file (tools/convert-content.mjs) → world compendiums
 *   "tws-<lang>-<kind>", replaced on every run; the Rule tables setting points at the imported tables (GM's language).
 * - Import actors (Actors tab): Foundry "Export Data" files from the old Custom System Builder world (or the export
 *   macro's file) → Champions, NPCs, Monsters, Party. Items are taken from the compendiums by English name, keeping the
 *   actor's own values. An actor imported before (same old id) is updated, not copied.
 * Each import posts a report to the GM only.
 */
import { SYSTEM_ID } from "../config.mjs";
import { popup } from "../party/party.mjs";
import { cardHTML } from "../dice/card.mjs";
import { templateOf, actorFromCsb, itemFromCsb, legacyKey, ownValues, LEGACY_FLAG, importedBefore } from "./csb-map.mjs";
import { lineNeedsChoice } from "../data/fx.mjs";
import { ruleTables, saveRuleTables } from "../tables/rule-tables.mjs";
import { SLOT_IDS } from "../tables/rule-tables-math.mjs";
import { startingGear, saveStartingGear } from "../creator/starting-gear.mjs";
import * as SG from "../creator/gear-math.mjs";
import { contentLang, CONTENT_LANGS } from "../content-lang.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
// the world's content language (system.md §11.33): imports and lookups use only it
const myLang = () => contentLang();
const CC = () => foundry.documents.collections.CompendiumCollection;
const ACTOR_TPL = ["Champion", "NPC", "Monster", "Party"];
const TYPE_ICON = { champion: "fa-user", npc: "fa-user-tie", monster: "fa-dragon", party: "fa-people-group" };

/** Read the chosen files as JSON: [{ name, data }] (unreadable files are skipped with a warning). */
async function readFiles(input) {
  const out = [];
  for (const f of input.files ?? []) {
    try { out.push({ name: f.name, data: JSON.parse(await f.text()) }); }
    catch { ui.notifications.warn(F("TWS.Import.badFile", { name: f.name })); }
  }
  return out;
}

/** A file row: the hidden file input, the names, the Choose button. */
const fileRow = (multi, text, has) => `<div class="tws-imp-file${has ? " tws-has" : ""}" data-imp-file>${I(has ? "fa-file-code" : "fa-file-arrow-up")}<span>${esc(text)}</span>`
  + `<button type="button" data-imp-choose>${esc(L(multi ? "TWS.Import.chooseMany" : "TWS.Import.choose"))}</button>`
  + `<input type="file" accept=".json,application/json" hidden${multi ? " multiple" : ""}></div>`;
function wireFile(pop, multi, onFiles) {
  const input = pop.querySelector("[data-imp-file] input");
  pop.querySelector("[data-imp-choose]").addEventListener("click", ev => { ev.stopPropagation(); input.click(); });
  input.addEventListener("change", async () => {
    const files = await readFiles(input);
    const names = files.map(f => f.name);
    const row = pop.querySelector("[data-imp-file]");
    row.classList.toggle("tws-has", names.length > 0);
    row.querySelector("span").textContent = names.length ? (names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(", ")) : L("TWS.Import.noFile");
    row.querySelector("svg, i")?.setAttribute("data-icon", names.length ? "file-code" : "file-arrow-up");
    onFiles(files);
  });
}

/** Keep a pop-up on screen after it grew (file read, list drawn). */
function fit(pop) {
  const r = pop.getBoundingClientRect();
  if (r.bottom > window.innerHeight - 8) pop.style.top = `${Math.max(8, window.innerHeight - r.height - 8)}px`;
}

/** GM report card. */
function report(title, icon, sub, imp) {
  const whisper = game.users.filter(u => u.isGM).map(u => u.id);
  const system = { kind: "import", extra: { action: "import", title, sub, icon, imp } };
  return ChatMessage.create({ type: "roll", system, speaker: { alias: game.user.name }, whisper, content: cardHTML(system) });
}

/* ---------------------------------------- content */

export async function importContent(event = null) {
  if (!game.user.isGM) return;
  const st = { data: null };
  const body = fileRow(false, L("TWS.Import.noFile"), false) + `<div data-imp-read></div>`;
  const drawRead = pop => {
    const box = pop.querySelector("[data-imp-read]");
    if (!st.data) { box.innerHTML = ""; return; }
    // both languages always (the Content language setting picks the one in use); the counts in the world's language
    const langs = CONTENT_LANGS.filter(l => st.data.packs.some(p => p.lang === l));
    const lang = langs.includes(myLang()) ? myLang() : langs[0];
    const shown = st.data.packs.filter(p => p.lang === lang);
    box.innerHTML = `<div class="tws-imp-counts">${shown.map(p => `<span>${esc(p.label)}</span><b>${p.docs.length}</b>`).join("")}</div>`
      + `<div class="tws-imp-langs"><span>${esc(langs.map(l => L(`TWS.Import.${l}`)).join(" + "))}</span></div>`
      + `<div class="tws-fc-count">${esc(L("TWS.Import.replace"))}</div>`;
  };
  const pick = await popup({
    title: L("TWS.Import.content"), icon: "fa-book-atlas", event, body, cls: "tws-imp", outside: false,
    wire: (pop, refresh) => {
      wireFile(pop, false, files => {
        const d = files[0]?.data;
        st.data = d?.format === "tws-content" && Array.isArray(d.packs) ? d : null;
        if (files[0] && !st.data) ui.notifications.warn(F("TWS.Import.badFile", { name: files[0].name }));
        drawRead(pop);
        refresh();
        fit(pop);
      });
    },
    go: () => L("TWS.Import.import"),
    ok: () => !!st.data && st.data.packs.length > 0,
    read: () => ({ data: st.data })
  });
  if (!pick) return;
  try { await runContentImport(pick.data); }
  catch (err) { console.error("twilight-sword | import content", err); ui.notifications.error(F("TWS.Import.failed", { error: err.message })); }
}

/** Fill (or refill) the world compendiums from a converted content file. */
export async function runContentImport(data) {
  const langs = CONTENT_LANGS.filter(l => data.packs.some(p => p.lang === l));
  const note = ui.notifications.info(L("TWS.Import.working"), { permanent: true });
  let packs = 0, docs = 0;
  try {
    for (const p of data.packs.filter(x => langs.includes(x.lang))) {
      let coll = game.packs.get(`world.${p.name}`);
      if (coll) {
        if (coll.locked) await coll.configure({ locked: false });
        const ids = (await coll.getIndex()).map(e => e._id);
        if (ids.length) await coll.documentClass.deleteDocuments(ids, { pack: coll.collection });
        const fids = coll.folders.map(f => f.id);
        if (fids.length) await Folder.deleteDocuments(fids, { pack: coll.collection });
      } else {
        coll = await CC().createCompendium({ label: p.label, name: p.name, type: p.type, packageType: "world" });
      }
      // folders by name
      const names = [...new Set(p.docs.map(d => d.folder).filter(Boolean))];
      const folders = names.length ? await Folder.createDocuments(names.map((name, i) => ({ name, type: p.type, sorting: "a", sort: i })), { pack: coll.collection }) : [];
      const fid = Object.fromEntries(folders.map(f => [f.name, f.id]));
      const list = p.docs.map(d => {
        const out = foundry.utils.deepClone(d);
        out.folder = fid[d.folder] ?? null;
        return out;
      });
      for (let i = 0; i < list.length; i += 100) {
        await coll.documentClass.createDocuments(list.slice(i, i + 100), { pack: coll.collection, keepId: true, keepEmbeddedIds: true, twsImport: true });
      }
      packs++; docs += list.length;
    }
    await fillRuleTables(data.ruleTables, langs);
    await fillStartingGear(data.startingGear, langs);
  } finally { note?.remove?.(); }
  const text = data.textOnly?.[langs.includes(myLang()) ? myLang() : langs[0]] ?? [];
  return report("TWS.Import.rContent", "fa-book-atlas", [langs.map(l => l.toUpperCase()).join(" + ")], { mode: "content", packs, docs, text });
}

/**
 * Point the Rule tables setting at the imported tables of the world's content language.
 * A slot the GM set to another table keeps it; the region list keeps the GM's own tables after the imported ones.
 */
async function fillRuleTables(byLang, langs) {
  const lang = langs.includes(myLang()) ? myLang() : langs[0];
  const rt = byLang?.[lang];
  if (!rt) return;
  const imported = u => /^Compendium.world.tws-(?:en|it)-tables./.test(String(u ?? ""));
  const cur = ruleTables(), next = { ...cur };
  for (const id of SLOT_IDS) if (rt[id] && (!cur[id] || imported(cur[id]))) next[id] = rt[id];
  next.regions = [...(rt.regions ?? []), ...cur.regions.filter(u => !imported(u))];
  await saveRuleTables(next);
}

/**
 * Fill the Starting gear setting (Champion creator) in the world's content language. A Way the GM set up with their own
 * items keeps it; a Way that is empty or only holds imported items takes the imported kit.
 */
async function fillStartingGear(byLang, langs) {
  const lang = langs.includes(myLang()) ? myLang() : langs[0];
  const sg = byLang?.[lang];
  if (!sg) return;
  const imported = u => /^Compendium.world.tws-(?:en|it)-/.test(String(u ?? ""));
  const cur = startingGear(), next = { ...cur };
  for (const [way, w] of Object.entries(sg)) {
    const have = SG.uuidsOf({ [way]: cur[way] });
    if (!SG.hasGear(cur[way]) || have.every(imported)) next[way] = w;
  }
  await saveStartingGear(next);
}

/* ---------------------------------------- actors */

/** Old actor documents inside the chosen files: Foundry exports (one actor), arrays, or { actors: [...] }. */
export function actorsInFiles(files) {
  const out = [];
  const take = d => { if (d && typeof d === "object" && ACTOR_TPL.includes(templateOf(d))) out.push(d); };
  for (const { data } of files) {
    if (Array.isArray(data)) data.forEach(take);
    else if (Array.isArray(data?.actors)) data.actors.forEach(take);
    else take(data);
  }
  return out;
}

const existingFor = doc => importedBefore(doc._id, game.actors);

export async function importActors(event = null) {
  if (!game.user.isGM) return;
  const st = { docs: [], on: new Set() };
  const body = fileRow(true, L("TWS.Import.noFile"), false) + `<div class="tws-adv-list" data-imp-list hidden></div>`;
  const drawList = pop => {
    const box = pop.querySelector("[data-imp-list]");
    box.hidden = !st.docs.length;
    box.innerHTML = st.docs.map((d, i) => {
      const type = { Champion: "champion", NPC: "npc", Monster: "monster", Party: "party" }[templateOf(d)];
      const isNew = !existingFor(d);
      return `<label class="tws-imp-row"><input type="checkbox" class="tws-imp-tick" data-imp-i="${i}"${st.on.has(i) ? " checked" : ""}>`
        + `<span class="tws-imp-pic">${I(TYPE_ICON[type])}</span><span class="tws-adv-txt"><span class="tws-adv-name">${esc(d.name)}</span>`
        + `<span class="tws-adv-desc">${esc(L(`TYPES.Actor.${type}`))}</span></span>`
        + `<span class="tws-imp-tag${isNew ? " tws-new" : ""}">${esc(L(isNew ? "TWS.Import.isNew" : "TWS.Import.update"))}</span></label>`;
    }).join("");
  };
  const pick = await popup({
    title: L("TWS.Import.actors"), icon: "fa-file-import", event, body, cls: "tws-imp", outside: false,
    wire: (pop, refresh) => {
      wireFile(pop, true, files => {
        st.docs = actorsInFiles(files);
        // already imported actors start unticked: updating one replaces its items and values
        st.on = new Set(st.docs.flatMap((d, i) => existingFor(d) ? [] : [i]));
        if (files.length && !st.docs.length) ui.notifications.warn(L("TWS.Import.noActors"));
        drawList(pop);
        refresh();
        fit(pop);
      });
      pop.addEventListener("change", ev => {
        const i = ev.target.dataset?.impI;
        if (i === undefined) return;
        ev.target.checked ? st.on.add(Number(i)) : st.on.delete(Number(i));
        refresh();
      });
    },
    go: () => F("TWS.Import.importN", { n: st.on.size }),
    ok: () => st.on.size > 0,
    read: () => st.docs.filter((d, i) => st.on.has(i))
  });
  if (!pick?.length) return;
  try { await runActorImport(pick); }
  catch (err) { console.error("twilight-sword | import actors", err); ui.notifications.error(F("TWS.Import.failed", { error: err.message })); }
}

/** English key → uuid for the imported compendiums of a document type, in the world's content language only. */
async function compendiumKeys(type, lang) {
  const map = new Map();
  const order = [lang];
  for (const l of order) {
    for (const pack of game.packs) {
      if (pack.metadata.packageType !== "world" || pack.documentName !== type || !pack.metadata.name.startsWith(`tws-${l}-`)) continue;
      const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
      for (const e of idx) {
        const k = String(foundry.utils.getProperty(e, `flags.${SYSTEM_ID}.key`) ?? e.name).toLowerCase();
        if (!map.has(`${e.type}|${k}`)) map.set(`${e.type}|${k}`, e.uuid);
      }
    }
  }
  return map;
}

/** An old embedded item → new item data: the compendium copy (with the actor's own values) or a plain conversion. */
async function itemFor(old, keys, lang, notFound, owner, bonus) {
  const m = itemFromCsb(old, { lang });
  if (!m) return null;
  delete m.folder;
  const uuid = keys.get(`${m.type}|${legacyKey(old).toLowerCase()}`);
  if (!uuid) { notFound.push(`${owner} · ${m.name}`); return m; }
  const src = await fromUuid(uuid);
  if (!src) { notFound.push(`${owner} · ${m.name}`); return m; }
  const data = src.toObject();
  delete data._id;
  foundry.utils.mergeObject(data.system, ownValues(m));
  foundry.utils.setProperty(data, "_stats.compendiumSource", uuid);
  if (data.type === "feat") {
    // the old world already applied abilities and learned spells: mark them chosen; alternatives from the old flags
    const added = old.flags?.[LEGACY_FLAG]?.added ?? {};
    for (const l of data.system.fx ?? []) {
      if ((l.kind === "ability" || l.kind === "learn") && lineNeedsChoice(l)) l.chosen = "?";
      if (l.alt && Number(added.hearts) > 0) l.picked = l.kind === "maxHearts";
      if (l.alt && Number(added.stamina) > 0) l.picked = l.kind === "maxStamina";
    }
    // a bonus the old sheet kept in its Bonuses for this choice is now on the feat
    if (Number(added.hearts) > 0 && bonus.hearts >= Number(added.hearts)) bonus.hearts -= Number(added.hearts);
    if (Number(added.stamina) > 0 && bonus.stamina >= Number(added.stamina)) bonus.stamina -= Number(added.stamina);
  }
  return data;
}

/** Import the chosen old actors. Parties last (their members are linked to the new actors). */
export async function runActorImport(docs) {
  const lang = myLang();
  const itemKeys = await compendiumKeys("Item", lang), actorKeys = await compendiumKeys("Actor", lang);
  const rows = [], notFound = [], byOld = new Map();
  const ordered = [...docs.filter(d => templateOf(d) !== "Party"), ...docs.filter(d => templateOf(d) === "Party")];
  for (const doc of ordered) {
    const a = actorFromCsb(doc, { lang });
    if (!a) continue;
    let items = [], after = {};
    if (a.type === "monster") {
      // the compendium Monster's feats carry the automation; else the old feats as text. Its loot / body part too.
      const uuid = actorKeys.get(`monster|${a.key.toLowerCase()}`);
      const src = uuid ? await fromUuid(uuid) : null;
      items = src ? src.items.map(i => { const d = i.toObject(); delete d._id; return d; }) : a.featItems;
      for (const k of ["loot", "noParts", "partOf"]) { const v = src?.getFlag(SYSTEM_ID, k); if (v !== undefined) after[k] = foundry.utils.deepClone(v); }
    } else if (a.type !== "party") {
      const bonus = { hearts: a.system.hearts?.bonus ?? 0, stamina: a.system.stamina?.bonus ?? 0 };
      for (const old of a.items) { const d = await itemFor(old, itemKeys, lang, notFound, a.name, bonus); if (d) items.push(d); }
      if (a.system.hearts) a.system.hearts.bonus = bonus.hearts;
      if (a.system.stamina) a.system.stamina.bonus = bonus.stamina;
    }
    if (a.type === "party") a.system.members = a.members.map(id => byOld.get(id) ?? game.actors.find(x => x.getFlag(SYSTEM_ID, "legacyId") === id)?.uuid).filter(Boolean);
    const t = a.prototypeToken ?? {};
    const prototypeToken = { name: t.name ?? a.name, actorLink: a.type === "monster" ? false : (t.actorLink ?? a.type === "champion"),
      disposition: t.disposition ?? (a.type === "monster" ? -1 : 1), width: t.width ?? 1, height: t.height ?? 1, ...(t.texture?.src ? { texture: { src: t.texture.src } } : {}) };
    const data = { name: a.name, type: a.type, img: a.img, system: a.system, prototypeToken,
      flags: { [SYSTEM_ID]: { legacyId: a.legacyId, key: a.key, ...after } } };
    let actor = existingFor(doc);
    const updated = !!actor, ids = actor?.items.map(i => i.id) ?? [];
    if (actor) {
      for (const e of actor.effects.filter(e => e.statuses?.size)) await e.delete();
      await actor.update({ name: data.name, img: data.img, system: data.system, prototypeToken: data.prototypeToken, flags: data.flags }, { twsNoDefeat: true });
    } else actor = await Actor.create(data, { twsImport: true });
    const made = items.length ? await actor.createEmbeddedDocuments("Item", items, { twsImport: true }) : [];
    // new first, old after: a failure here never leaves the actor without items (an Origin is refused by design)
    if (updated && made.length < items.filter(i => i.type !== "origin").length) {
      if (made.length) await actor.deleteEmbeddedDocuments("Item", made.map(i => i.id), { twsImport: true });
      ui.notifications.error(game.i18n.format("TWS.Import.itemsFailed", { name: actor.name }), { permanent: true });
    } else if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids, { twsImport: true });
    for (const s of a.statuses) await actor.toggleStatusEffect(s, { active: true });
    byOld.set(a.legacyId, actor.uuid);
    rows.push({ name: actor.name, type: actor.type, items: actor.items.size, updated });
  }
  return report("TWS.Import.rActors", "fa-file-import", [String(rows.length)], { mode: "actors", rows, notFound });
}

/* ---------------------------------------- sidebar buttons */

function addButton(html, label, icon, fn) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector("[data-tws-import]")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.twsImport = "";
  btn.className = "tws-imp-side";
  btn.innerHTML = `${I(icon)} ${esc(label)}`;
  btn.addEventListener("click", ev => fn(ev));
  const footer = root.querySelector(".directory-footer");
  if (footer) footer.append(btn); else root.append(btn);
}

export function registerImport() {
  Hooks.on("renderActorDirectory", (app, html) => {
    try { if (game.user.isGM) addButton(html, L("TWS.Import.actors"), "fa-file-import", importActors); } catch (err) { console.error("twilight-sword | import button", err); }
  });
  Hooks.on("renderCompendiumDirectory", (app, html) => {
    try { if (game.user.isGM) addButton(html, L("TWS.Import.content"), "fa-book-atlas", importContent); } catch (err) { console.error("twilight-sword | import button", err); }
  });
}
