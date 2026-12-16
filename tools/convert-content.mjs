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
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { itemFromCsb, actorFromCsb, fxLine, stableId, legacyKey, monsterFeatLines } from "../module/import/csb-map.mjs";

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
const LABELS = { gear: { en: "Gear & Consumables", it: "Equipaggiamento e Consumabili" }, ingredients: { en: "Ingredients & Components", it: "Ingredienti e Componenti" } };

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
        const lines = Array.isArray(ov) ? ov.map(l => fxLine(l))
          : /^at \d+/i.test(enFeats[i]?.f_name ?? "") ? [] : monsterFeatLines(enFeats[i]?.f_text ?? "", enFeats[i]?.f_name ?? "");
        f.system.fx = lines;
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
    const flags = { key, ...(mAuto?.loot?.length ? { loot: mAuto.loot } : {}), ...(mAuto?.noParts ? { noParts: true } : {}), ...(mAuto?.partOf ? { partOf: mAuto.partOf } : {}) };
    res.push({ _id: aId, name: a.name, type: a.type, img: a.img, folder: doc.folder ?? null, system: a.system, items,
      prototypeToken: { actorLink: false }, flags: { "twilight-sword": flags } });
  }
  return res;
}

/**
 * Roll tables. Each table keeps its English name as flags key (the Italian ones match the English ones by position).
 * Foraging and Monster Parts results name the ingredient they give (English key, "Meat/Egg" = one per choice);
 * cooking and brewing results and the brewing mishaps carry effect lines from the private automation list (tables).
 */
function tableFlags(enTable, i) {
  const r = enTable?.results?.[i];
  if (!r) return {};
  const lines = auto.tables?.[enTable.name]?.[i];
  if (lines) return { fx: lines.map(l => fxLine({ when: "used", who: "self", ...l })) };
  if (/^Foraging|^Monster Parts/.test(enTable.name)) {
    const name = String(r.text).split(":")[0].trim();
    const [first, second] = name.split("/").map(x => x.trim());
    // "Big Meat/Egg" → Big Meat, Big Egg
    const items = second ? [first, first.includes(" ") ? `${first.split(" ").slice(0, -1).join(" ")} ${second}` : second] : [first];
    return { items };
  }
  return {};
}
function convertTables(lang) {
  const docs = P[`${lang === "it" ? "it-" : ""}tables`]?.docs ?? [];
  const en = P.tables?.docs ?? [];
  const extra = (travel[lang] ?? []).map(t => ({ _id: stableId(`${lang}|travel|${t.key}`), name: t.name, folder: null, formula: t.formula || "1d12", description: "",
    flags: { "twilight-sword": { key: t.key } }, results: (t.results ?? []).map(r => ({ range: r.range, text: r.text })) }));
  return [...docs.map((t, i) => ({ _id: stableId(`${lang}|tables|${i}|${t.name}`), name: t.name, folder: t.folder ?? null, formula: t.formula,
    description: t.description ?? "", flags: { "twilight-sword": { key: en[i]?.name ?? t.name } },
    results: (t.results ?? []).map((r, j) => {
      const f = tableFlags(en[i], j);
      return { range: r.range, text: r.text, ...(Object.keys(f).length ? { flags: { "twilight-sword": f } } : {}) };
    }) })), ...extra];
}

for (const lang of ["en", "it"]) {
  // spells first: cast lines elsewhere point at them
  const spells = convertItems("spells", lang);
  for (const s of spells) spellIds[lang].set(String(s.flags["twilight-sword"].key).toLowerCase(), s._id);
}
for (const lang of ["en", "it"]) {
  const L = id => P[`${lang === "it" ? "it-" : ""}${id}`]?.label ?? id;
  const push = (id, type, label, docs) => out.packs.push({ id, lang, type, name: packName(lang, id), label, docs });
  push("weapons", "Item", L("weapons"), convertItems("weapons", lang));
  push("armor", "Item", L("armor"), convertItems("armor", lang));
  const gear = convertItems("gear", lang);
  push("gear", "Item", LABELS.gear[lang], gear.filter(d => d.type !== "ingredient"));
  push("ingredients", "Item", LABELS.ingredients[lang], gear.filter(d => d.type === "ingredient"));
  push("spells", "Item", L("spells"), convertItems("spells", lang));
  push("feats", "Item", L("feats"), convertItems("feats", lang));
  push("monsters", "Actor", L("monsters"), convertActors("monsters", lang));
  push("npcs", "Actor", L("npcs"), convertActors("npcs", lang));
  push("tables", "RollTable", L("tables"), convertTables(lang));
}

fs.writeFileSync(outPath, JSON.stringify(out));
for (const p of out.packs) console.log(`${p.name.padEnd(22)} ${String(p.docs.length).padStart(4)}  ${p.label}`);
console.log(`text only: en ${textOnly.en.length}, it ${textOnly.it.length}`);
console.log(`→ ${outPath}`);
