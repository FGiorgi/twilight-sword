#!/usr/bin/env node
/**
 * Content converter (phase 0.4). Reads the PRIVATE old content file and the PRIVATE automation list, writes a PRIVATE
 * file that the system's "Import content" button turns into world compendiums. Nothing it reads or writes is committed.
 *
 *   node tools/convert-content.mjs [private/twilight-sword-content.json] [private/automation.json] [private/tws-content.json]
 *
 * English documents are converted; each Italian twin (same English key) takes the English structure and keeps its own
 * texts (name, descriptions, effects, notes, action and feat names). Monster feats get effect lines from plain English
 * patterns ("melee attacks against … have Disadvantage", "heavy weapons deal +2 damage", …).
 *
 * The output holds the same data the sheets and windows write (step 4, system.md §11.30): foraging and Monster parts rows
 * are linked (Document) results, dish / potion / mishap rows carry Row effects, the Fishing rod tick, At N Hearts,
 * Monster loot as uuids, partOf as the main Monster's name, and the Rule tables setting per language (ruleTables).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { itemFromCsb, actorFromCsb, fxLine, stableId, legacyKey, monsterFeatLines, travelCheckLines } from "../module/import/csb-map.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [srcPath, autoPath, outPath] = [
  process.argv[2] ?? path.join(root, "private/twilight-sword-content.json"),
  process.argv[3] ?? path.join(root, "private/automation.json"),
  process.argv[4] ?? path.join(root, "private/tws-content.json")
];
const src = JSON.parse(fs.readFileSync(srcPath, "utf8"));
const auto = fs.existsSync(autoPath) ? JSON.parse(fs.readFileSync(autoPath, "utf8")) : {};
// region travel tables (private, optional): private/travel-tables.json { en: [...], it: [...] }
const travelPath = path.join(root, "private/travel-tables.json");
const travel = fs.existsSync(travelPath) ? JSON.parse(fs.readFileSync(travelPath, "utf8")) : {};
if (src.format !== "twilight-sword-content") throw new Error(`${srcPath}: not a twilight-sword-content file`);

const clone = o => JSON.parse(JSON.stringify(o));
const packName = (lang, id) => `tws-${lang}-${id}`;
const textOnly = { en: [], it: [] };
const LABELS = { gear: { en: "Gear & Consumables", it: "Equipaggiamento e Consumabili" }, ingredients: { en: "Ingredients & Components", it: "Ingredienti e Componenti" },
  origins: { en: "Origins", it: "Origini" } };

/* ---------------------------------------- automation */

/** Spell references "@Name" → the converted spell's uuid in the same language. */
const spellIds = { en: new Map(), it: new Map() };
function resolveSpell(ref, lang) {
  if (!String(ref).startsWith("@")) return ref;
  const id = spellIds[lang].get(ref.slice(1).toLowerCase()) ?? spellIds.en.get(ref.slice(1).toLowerCase());
  return id ? `Compendium.world.${packName(lang, "spells")}.Item.${id}` : "";
}

/** Apply a private automation entry to a converted item (system), and note what stays text. */
function automate(item, entry, lang) {
  const s = item.system;
  if (!entry) return;
  const lines = l => fxLine({ ...l, ...(l.kind === "cast" ? { spell: resolveSpell(l.spell, lang) } : {}) });
  if (entry.fx) s.fx = entry.fx.map(lines);
  if (entry.patch && s.fx[0]) Object.assign(s.fx[0], entry.patch);
  if (entry.add) s.fx.push(...entry.add.map(lines));
  if (entry.mode) s.mode = entry.mode;
  if (entry.activation) s.activation = entry.activation[lang] ?? entry.activation.en ?? "";
  if (entry.uses) s.uses = { ...s.uses, ...entry.uses };
  if (entry.kin) s.kin = entry.kin;               // kin feats: which Kin (creator, 2026-12-18)
  if (entry.onePerParty) s.onePerParty = true;
}
/** Converted documents by English key, per language: items "key" → { uuid, name, pack }, tables "key" → uuid. */
const itemsBy = { en: new Map(), it: new Map() }, tablesBy = { en: new Map(), it: new Map() };
const uuidOf = (lang, pack, type, id) => `Compendium.world.${packName(lang, pack)}.${type}.${id}`;
const keyFlag = d => String(d.flags?.["twilight-sword"]?.key ?? d.name).toLowerCase();
function register(lang, pack, docs) {
  for (const d of docs) if (!itemsBy[lang].has(keyFlag(d))) itemsBy[lang].set(keyFlag(d), { uuid: uuidOf(lang, pack, "Item", d._id), name: d.name, pack });
}

const isText = (entry, item) => entry?.text || entry?.rest || (!entry && !item.system.fx?.length);

/* ---------------------------------------- conversion */

const P = src.packs;
const out = { format: "tws-content", version: 1, built: new Date().toISOString().slice(0, 10), packs: [], textOnly };
const itemKinds = { weapons: "weapons", armor: "armor", gear: "gear", spells: "spells", feats: "feats" };
const autoFor = { weapons: null, armor: auto.armor, gear: auto.gear, spells: auto.spells, feats: auto.feats };

function convertItems(id, lang) {
  const docs = P[`${lang === "it" ? "it-" : ""}${id}`]?.docs ?? [];
  const enDocs = P[id]?.docs ?? [];
  const byKey = new Map(enDocs.map(d => [legacyKey(d).toLowerCase(), d]));
  const res = [];
  for (const doc of docs) {
    const key = legacyKey(doc);
    const en = byKey.get(key.toLowerCase()) ?? doc;
    const base = itemFromCsb(en, { lang: "en" });
    if (!base) continue;
    const entry = autoFor[id]?.[key];
    automate(base, entry, lang);
    if (id === "weapons" && auto.weapons?.[key]) base.system.family = auto.weapons[key];
    if (id === "gear" && base.type === "gear" && key.toLowerCase() === "fishing rod") base.system.rod = true;
    let item = base;
    if (lang === "it" && en !== doc) {
      // keep the Italian texts on the English structure
      const own = itemFromCsb(doc, { lang: "it" });
      item = clone(base);
      item.name = own.name;
      item.folder = own.folder;
      for (const k of ["description", "effect", "failure", "critFailure", "range", "activation"]) if (k in own.system && own.system[k] !== undefined && (k !== "activation" || !entry?.activation)) item.system[k] = own.system[k];
      if (item.type === "feat" && entry?.activation) item.system.activation = entry.activation.it ?? item.system.activation;
    }
    item._id = stableId(`${lang}|${id}|${key}`);
    if (isText(entry, base) && ["feats", "spells", "armor", "gear"].includes(id) && entry) textOnly[lang].push(item.name);
    res.push(item);
  }
  return res;
}

function convertActors(id, lang) {
  const docs = P[`${lang === "it" ? "it-" : ""}${id}`]?.docs ?? [];
  const enDocs = P[id]?.docs ?? [];
  const byKey = new Map(enDocs.map(d => [legacyKey(d).toLowerCase(), d]));
  const res = [];
  for (const doc of docs) {
    const key = legacyKey(doc);
    const en = byKey.get(key.toLowerCase()) ?? doc;
    const a = actorFromCsb(doc, { lang });
    if (!a) continue;
    const aId = stableId(`${lang}|${id}|${key}`);
    const items = [];
    if (a.type === "monster") {
      const enFeats = Object.values(en.props?.mfeats ?? {}).filter(r => r && !r.$deleted && String(r.f_name ?? "").trim());
      a.featItems.forEach((f, i) => {
        // "At 44 Hearts …" (boss ruin effects) happen at a moment: not a lasting line
        // a private override (auto.monsters[key].feats[feat name], 2026-12-16) wins: lines the text can't give
        const ov = auto.monsters?.[key]?.feats?.[enFeats[i]?.f_name ?? ""];
        const at = /^at (\d+)\s/i.exec(enFeats[i]?.f_name ?? "");
        const lines = Array.isArray(ov) ? ov.map(l => fxLine(l))
          : at ? [] : monsterFeatLines(enFeats[i]?.f_text ?? "", enFeats[i]?.f_name ?? "");
        f.system.fx = lines;
        if (at) f.system.atHearts = Number(at[1]);
        f._id = stableId(`${aId}|feat|${i}`);
        f.flags = { "twilight-sword": { key: enFeats[i]?.f_name ?? f.name } };
        if (!lines.length) textOnly[lang].push(`${a.name} · ${f.name}`);
        items.push(f);
      });
      a.system.actions.forEach((r, i) => { r.id = r.id || stableId(`${aId}|a|${i}`); });
      a.system.specials.forEach((r, i) => { r.id = r.id || stableId(`${aId}|s|${i}`); });
    } else {
      for (const [i, it] of (doc.items ?? []).entries()) {
        const m = itemFromCsb(it, { lang });
        if (!m) continue;
        delete m.folder;
        m._id = stableId(`${aId}|item|${i}`);
        items.push(m);
      }
    }
    // after-fight loot (GM only) and body parts that give no Monster parts (auto.monsters, private, 2026-12-16)
    const mAuto = a.type === "monster" ? auto.monsters?.[key] : null;
    const loot = (mAuto?.loot ?? []).map(l => lootRef(l, lang, a.name)).filter(Boolean);
    const flags = { key, ...(loot.length ? { loot } : {}), ...(mAuto?.noParts ? { noParts: true } : {}), ...(mAuto?.partOf ? { partOf: mAuto.partOf } : {}) };
    res.push({ _id: aId, name: a.name, type: a.type, img: a.img, folder: doc.folder ?? null, system: a.system, items,
      prototypeToken: { actorLink: false }, flags: { "twilight-sword": flags } });
  }
  // body part lines ("when the Tail is defeated"): the part Monster's name in this language, as a GM would type it
  const K = d => String(d.flags["twilight-sword"].key ?? "").toLowerCase();
  for (const d of res) {
    const parts = res.filter(x => String(x.flags["twilight-sword"].partOf ?? "").toLowerCase() === K(d));
    for (const it of d.items) for (const l of it.system?.fx ?? []) {
      if (l.kind !== "mPart") continue;
      const part = parts.find(x => K(x).includes(String(l.text ?? "").toLowerCase()));
      if (part) l.text = part.name; else warn(`${lang} ${d.name} · ${it.name}: no body part "${l.text}"`);
    }
  }
  // partOf: the main Monster's name in this language (the sheet's choice), not its English key
  const nameBy = new Map(res.map(d => [String(d.flags["twilight-sword"].key).toLowerCase(), d.name]));
  for (const d of res) {
    const f = d.flags["twilight-sword"];
    if (f.partOf) f.partOf = nameBy.get(String(f.partOf).toLowerCase()) ?? warn(`${lang} ${d.name}: partOf ${f.partOf} not found`, f.partOf);
  }
  return res;
}

const warnings = [];
function warn(text, value = null) { warnings.push(text); return value; }

/** A Monster loot entry → { uuid, n? } like a sheet drop: an item by pack and English key, or a table by English name. */
function lootRef(l, lang, who) {
  if (l.table) {
    const uuid = tablesBy[lang].get(String(l.table).toLowerCase());
    return uuid ? { uuid } : warn(`${lang} ${who}: loot table ${l.table} not found`);
  }
  const it = itemsBy[lang].get(String(l.key ?? "").toLowerCase());
  return it ? { uuid: it.uuid, ...(l.n ? { n: l.n } : {}) } : warn(`${lang} ${who}: loot ${l.pack}/${l.key} not found`);
}

/**
 * Roll tables, in Foundry's own form. Each table keeps its English name as flags key (bookkeeping; the Italian ones match
 * the English ones by position).
 * - Foraging and Monster Parts rows are linked (Document) results: the ingredient the row gives (name before ":"), the rest
 *   of the text as the row's description. The old "Meat & Eggs" table becomes two tables, Meat and Eggs ("Meat/Egg").
 * - Cooking, brewing and mishap rows carry Row effects (flags fx) from the private automation list.
 * - Each rule table fills its Rule tables slot; the region travel tables fill the region list.
 */
const SLOT_OF = {
  "Foraging — Fruit & Vegetables": "fruit", "Foraging — Fish": "fish", "Foraging — Mushrooms": "mush", "Foraging — Critters": "critters",
  "Monster Parts": "parts", "Cooking & Brewing — Healthy": "healthy", "Cooking & Brewing — Invigorating": "invigorating",
  "Cooking & Brewing — Spicy": "spicy", "Cooking & Brewing — Refreshing": "refreshing", "Brewing Mishaps": "mishap", "Travel Events": "travel"
};
const MEAT_EGGS = "Foraging — Meat & Eggs";
const SPLIT = [{ slot: "meat", name: { en: "Foraging — Meat", it: "Foraggiare — Carne" } }, { slot: "eggs", name: { en: "Foraging — Eggs", it: "Foraggiare — Uova" } }];
const ruleTables = { en: { regions: [] }, it: { regions: [] } };

/** The ingredient names a foraging / parts row gives (English): "Big Meat/Egg" → Big Meat, Big Egg. */
function rowItems(text) {
  const name = String(text).split(":")[0].trim();
  const [first, second] = name.split("/").map(x => x.trim());
  return second ? [first, first.includes(" ") ? `${first.split(" ").slice(0, -1).join(" ")} ${second}` : second] : [first];
}
const afterColon = t => (String(t).includes(":") ? String(t).slice(String(t).indexOf(":") + 1).trim() : "");
const weightOf = range => Math.max(1, (range?.[1] ?? 1) - (range?.[0] ?? 1) + 1);

/** One row: a linked result (gives), else a text row; with its Row effects. */
function resultOf(enT, t, j, lang, pick = null) {
  const r = t.results[j], en = enT?.results?.[j];
  const base = { range: r.range, weight: weightOf(r.range), drawn: false };
  const lines = auto.tables?.[enT?.name]?.[j];
  const fx = lines ? { flags: { "twilight-sword": { fx: lines.map(l => fxLine({ when: "used", who: "self", ...l })) } } } : {};
  if (en && /^Foraging|^Monster Parts/.test(enT.name)) {
    const names = rowItems(en.text);
    const key = pick === null ? (names.length === 1 ? names[0] : null) : names[pick] ?? names[0];
    const it = key ? itemsBy[lang].get(key.toLowerCase()) : null;
    if (it) return { ...base, type: "document", documentUuid: it.uuid, name: it.name, img: null, description: afterColon(r.text), ...fx };
    warn(`${lang} ${t.name} row ${j + 1}: no item for "${en.text}"`);
  }
  return { ...base, type: "text", name: "", description: String(r.text ?? ""), ...fx };
}

/** Adds the "Roll (ability)" lines of an English travel row to a row (either language). */
function withChecks(row, enText) {
  const lines = enText ? travelCheckLines(enText) : [];
  if (lines.length) row.flags = { ...(row.flags ?? {}), "twilight-sword": { ...(row.flags?.["twilight-sword"] ?? {}), fx: lines } };
  return row;
}

function convertTables(lang) {
  const docs = P[`${lang === "it" ? "it-" : ""}tables`]?.docs ?? [];
  const en = P.tables?.docs ?? [];
  const out = [];
  const add = (d, slot) => {
    out.push(d);
    tablesBy[lang].set(String(d.flags["twilight-sword"].key).toLowerCase(), uuidOf(lang, "tables", "RollTable", d._id));
    if (slot) ruleTables[lang][slot] = uuidOf(lang, "tables", "RollTable", d._id);
  };
  docs.forEach((t, i) => {
    const enT = en[i], key = enT?.name ?? t.name;
    const common = { folder: t.folder ?? null, formula: t.formula, description: t.description ?? "" };
    if (key === MEAT_EGGS) {
      SPLIT.forEach((sp, k) => add({ _id: stableId(`${lang}|tables|${i}|${sp.slot}`), name: sp.name[lang], ...common,
        flags: { "twilight-sword": { key: sp.name.en } }, results: t.results.map((r, j) => resultOf(enT, t, j, lang, k)) }, sp.slot));
      return;
    }
    const results = (t.results ?? []).map((r, j) => resultOf(enT, t, j, lang));
    // travel events that ask for a roll: "Roll (ability)" lines from the English text (2026-12-18)
    if (SLOT_OF[key] === "travel") results.forEach((r, j) => withChecks(r, enT?.results?.[j]?.text));
    add({ _id: stableId(`${lang}|tables|${i}|${t.name}`), name: t.name, ...common, flags: { "twilight-sword": { key } }, results }, SLOT_OF[key]);
  });
  for (const t of travel[lang] ?? []) {
    const enT = (travel.en ?? []).find(x => x.key === t.key);
    const d = { _id: stableId(`${lang}|travel|${t.key}`), name: t.name, folder: null, formula: t.formula || "1d12", description: "",
      flags: { "twilight-sword": { key: t.key } }, results: (t.results ?? []).map((r, j) => withChecks({ range: r.range, weight: weightOf(r.range), drawn: false, type: "text", name: "", description: r.text }, enT?.results?.[j]?.text)) };
    add(d, null);
    ruleTables[lang].regions.push(uuidOf(lang, "tables", "RollTable", d._id));
  }
  return out;
}

for (const lang of ["en", "it"]) {
  // spells first: cast lines elsewhere point at them
  const spells = convertItems("spells", lang);
  for (const s of spells) spellIds[lang].set(String(s.flags["twilight-sword"].key).toLowerCase(), s._id);
}
for (const lang of ["en", "it"]) {
  const L = id => P[`${lang === "it" ? "it-" : ""}${id}`]?.label ?? id;
  const push = (id, type, label, docs) => out.packs.push({ id, lang, type, name: packName(lang, id), label, docs });
  // items first (tables and Monster loot link them), then tables (loot links them), then actors
  const weapons = convertItems("weapons", lang), armor = convertItems("armor", lang), gearAll = convertItems("gear", lang);
  const gear = gearAll.filter(d => d.type !== "ingredient"), ingredients = gearAll.filter(d => d.type === "ingredient");
  const spells = convertItems("spells", lang), feats = convertItems("feats", lang);
  register(lang, "ingredients", ingredients); register(lang, "gear", gear); register(lang, "weapons", weapons);
  register(lang, "armor", armor); register(lang, "spells", spells); register(lang, "feats", feats);
  const tables = convertTables(lang);
  push("weapons", "Item", L("weapons"), weapons);
  push("armor", "Item", L("armor"), armor);
  push("gear", "Item", LABELS.gear[lang], gear);
  push("ingredients", "Item", LABELS.ingredients[lang], ingredients);
  push("spells", "Item", L("spells"), spells);
  push("feats", "Item", L("feats"), feats);
  // Origins (core p. 11; user, 2026-12-19): private/origins.json, same order in both languages = twins by the English name
  const orPath = path.join(root, "private/origins.json");
  if (fs.existsSync(orPath)) {
    const or = JSON.parse(fs.readFileSync(orPath, "utf8"));
    push("origins", "Item", LABELS.origins[lang], (or[lang] ?? []).map((o, i) => ({ _id: stableId(`${lang}|origins|${i}`), name: o.name, type: "origin",
      img: "icons/svg/item-bag.svg", system: { description: `<p>${o.text}</p>`, homebrew: false }, flags: { "twilight-sword": { key: or.en[i]?.name ?? o.name } } })));
  }
  push("monsters", "Actor", L("monsters"), convertActors("monsters", lang));
  push("npcs", "Actor", L("npcs"), convertActors("npcs", lang));
  push("tables", "RollTable", L("tables"), tables);
}
out.ruleTables = ruleTables;

// starting gear per Way (Champion creator, 2026-12-18): private/starting-gear.json by English item key → uuids per language
const sgPath = path.join(root, "private/starting-gear.json");
if (fs.existsSync(sgPath)) {
  const sg = JSON.parse(fs.readFileSync(sgPath, "utf8"));
  const uuidOfItem = (lang, n) => { const it = itemsBy[lang].get(String(n).toLowerCase()); if (!it) warn(`${lang} starting gear: no item "${n}"`); return it?.uuid ?? ""; };
  out.startingGear = Object.fromEntries(["en", "it"].map(lang => [lang, Object.fromEntries(Object.entries(sg).filter(([k]) => !k.startsWith("_")).map(([way, w]) => [way, {
    green: w.green ?? "3D6", blue: w.blue ?? 0,
    kits: (w.kits ?? []).map((kit, k) => kit.map((r, i) => ({ id: `${way}-${k}-${i}`, kind: r.kind, qty: r.qty ?? 1, items: (r.items ?? []).map(n => uuidOfItem(lang, n)).filter(Boolean) })))
  }]))]));
}

fs.writeFileSync(outPath, JSON.stringify(out));
for (const p of out.packs) console.log(`${p.name.padEnd(22)} ${String(p.docs.length).padStart(4)}  ${p.label}`);
for (const l of ["en", "it"]) console.log(`rule tables ${l}: ${Object.keys(ruleTables[l]).filter(k => k !== "regions").length} slots, ${ruleTables[l].regions.length} regions`);
console.log(`text only: en ${textOnly.en.length}, it ${textOnly.it.length}`);
if (out.startingGear) console.log(`starting gear: ${Object.keys(out.startingGear.en).length} Ways`);
if (warnings.length) console.log(`warnings (${warnings.length}):\n  ${warnings.join("\n  ")}`);
console.log(`→ ${outPath}`);
