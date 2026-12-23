import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as cfg from "../module/config.mjs";

const load = l => JSON.parse(fs.readFileSync(new URL(`../lang/${l}.json`, import.meta.url), "utf8"));
const flat = (o, p = "", out = {}) => {
  for (const [k, v] of Object.entries(o)) typeof v === "object" ? flat(v, `${p}${k}.`, out) : (out[`${p}${k}`] = v);
  return out;
};
const en = flat(load("en")), it = flat(load("it"));

test("EN and IT have exactly the same keys", () => {
  assert.deepEqual(Object.keys(it).filter(k => !(k in en)), [], "keys only in IT");
  assert.deepEqual(Object.keys(en).filter(k => !(k in it)), [], "keys only in EN");
});

test("every CONFIG label key exists in both languages", () => {
  const keys = [];
  const walk = v => {
    if (typeof v === "string" && v.startsWith("TWS.")) keys.push(v);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(cfg.TWS);
  for (const k of keys) {
    assert.ok(k in en, `missing in en: ${k}`);
    assert.ok(k in it, `missing in it: ${k}`);
  }
});

test("Italian has no untranslated English leftovers (same text as EN)", () => {
  // Words that are legitimately identical in both languages.
  const same = new Set(["Homebrew", "Huma", "Kedi", "Pengu", "Strix", "Toluna", "Aura", "Groda", "Dero", "K.O.", "Boomerang",
    "Versatile", "Elementale", "Kin", "Stamina", "VIT", "PER", "AGL", "per {x}", "{n} slot", "D4", "D6", "D8", "D10", "D12", "—", "Auto", "Bonus", "1 round", "BOON: no", "{n} Stamina", "Status", "English", "Italiano", "Round", "Base", "No", "{z} Zin", "Zin", "Boss"]);
  const leftovers = Object.keys(en).filter(k => en[k] === it[k] && !same.has(en[k]));
  assert.deepEqual(leftovers, []);
});

test("every TWS.* key written in code and templates exists", () => {
  const root = new URL("../", import.meta.url);
  const missing = [];
  for (const dir of ["module", "templates"]) {
    for (const f of fs.readdirSync(new URL(dir, root), { recursive: true })) {
      if (!/\.(mjs|hbs|html)$/.test(f)) continue;
      const src = fs.readFileSync(new URL(`${dir}/${f.replaceAll("\\", "/")}`, root), "utf8")
        .replace(/^.*LOCALIZATION_PREFIXES.*$/gm, ""); // Foundry field-label prefixes, not keys
      // A quoted key, or the fixed start of a built one (`TWS.a.${x}`, "TWS.a." + x).
      for (const [, key, end] of src.matchAll(/["'`](TWS\.[\w.-]*)(\$\{|\{\{|["'`])/g)) {
        const built = end.length > 1 || key.endsWith(".");
        const found = built ? Object.keys(en).some(k => k.startsWith(key)) : key in en;
        if (!found) missing.push(`${dir}/${f}: ${key}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});
