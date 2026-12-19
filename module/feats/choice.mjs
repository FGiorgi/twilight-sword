/**
 * Feat choices (phase 0.4; approved mock-up import v1, "Feat choice"): when a feat that needs a choice lands on a
 * Champion or NPC, a pop-up asks for it: +1 to one ability, one of two bonuses, a weapon family, spells to learn.
 * The choice is saved on the feat's effect lines (chosen / picked). Ability bonuses go on the actor's scores and come
 * off again when the feat is deleted; learned spells are copied to the actor.
 */
import { SYSTEM_ID, TWS, ABILITY_KEYS } from "../config.mjs";
import { isLeadGM, byMe } from "../socket.mjs";
import { popup } from "../party/party.mjs";
import { lineNeedsChoice, altPending, needsChoice, regenAmount, spellFits } from "../data/fx.mjs";
import { DEFAULT_IMGS } from "../sheets/item-view.mjs";
import { packInLang } from "../content-lang.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? ""); return (d.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160); };
const isFamilyLine = l => ["weaponDamage", "critRange", "critMult"].includes(l.kind) && String(l.weapon ?? "").split(/\s+/).includes("family");
const n0 = v => Math.trunc(Number(v) || 0);

/** Spells in the world and in every Item compendium, of a category ("any" = all). One per name.
 *  Common spells count as both arcane and blessings (core p. 98; user, 2026-12-19). */
export async function allSpells(cat) {
  const out = new Map();
  const add = (s, uuid) => {
    if (s.type !== "spell") return;
    if (!spellFits(s.system?.category, cat)) return;
    const k = s.name.toLowerCase();
    const y = s.system ?? {};
    if (!out.has(k)) out.set(k, { uuid, name: s.name, img: s.img, desc: plain(y.effect || y.description),
      category: y.category ?? "", homebrew: !!y.homebrew, ability: y.ability ?? "", range: y.range ?? "", dur: y.dur ?? "", durN: y.durN ?? "", effect: y.effect || y.description || "" });
  };
  for (const i of game.items) add(i, i.uuid);
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || !pack.visible || !packInLang(pack)) continue;
    try {
      const idx = await pack.getIndex({ fields: ["system.category", "system.effect", "system.description", "system.ability", "system.range", "system.dur", "system.durN", "system.homebrew"] });
      for (const e of idx) add(e, e.uuid);
    } catch (err) { console.warn("twilight-sword | choice: could not read", pack.collection, err); }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/** "+3 Max Hearts" for an alternative line. */
export function altLabel(l) {
  const v = n0(l.amount);
  const icon = { maxHearts: "fa-heart", maxStamina: "fa-bolt", slots: "fa-box", armor: "fa-shield-halved" }[l.kind] ?? "fa-star";
  return `${I(icon)} <b>${v > 0 ? "+" : ""}${esc(v || l.amount)}</b> ${esc(L(`TWS.FxKind.${l.kind}`))}`;
}

/**
 * The open choices of a feat's lines (also used inline by the Champion creator):
 * [{ type: "abil" | "learn" | "fam" | "alt", i (line index), line, g, idx }]. Spells are loaded by loadSpells().
 */
export function choiceSections(fx = []) {
  const secs = [];
  fx.forEach((l, i) => {
    if (!lineNeedsChoice(l)) return;
    if (l.kind === "ability") secs.push({ type: "abil", i, line: l });
    else if (l.kind === "learn") secs.push({ type: "learn", i, line: l });
    else if (isFamilyLine(l)) secs.push({ type: "fam", i, line: l });
  });
  for (const g of altPending(fx)) secs.push({ type: "alt", g, idx: fx.map((l, i) => (l.alt === g ? i : -1)).filter(i => i >= 0) });
  return secs;
}
export async function loadSpells(secs) { for (const s of secs) if (s.type === "learn") s.spells = await allSpells(s.line.opts || "any"); return secs; }
/** Ability keys an "abil" section offers. */
export const abilOptions = s => { const keys = String(s.line.opts || "").split(/[\s,]+/).filter(x => ABILITY_KEYS.includes(x)); return keys.length ? keys : ABILITY_KEYS; };
/** Family keys a "fam" section offers. */
export const famOptions = s => { const all = Object.keys(TWS.WEAPON_FAMILIES); const o = String(s.line.opts || "").split(/[\s,]+/).filter(x => all.includes(x)); return o.length ? o : all; };
/** "learn 2 arcane spells", "+1 to one ability"… */
export function sectionLabel(s) {
  if (s.type === "abil") return F("TWS.Choice.abil", { n: n0(s.line.amount) || 1 });
  if (s.type === "alt") return L("TWS.Choice.opt");
  if (s.type === "fam") return L("TWS.Choice.fam");
  const n = n0(s.line.amount) || 1, cat = s.line.opts || "any";
  return F("TWS.Choice.learn", { n, what: L(`TWS.${n === 1 ? "FxSpellCat1" : "FxSpellCat"}.${cat}`) });
}
/** How many picks a section needs (learn: its number, or fewer if there are fewer spells to learn). */
export const sectionNeed = (s, known = new Set()) => (s.type === "learn" ? Math.min(n0(s.line.amount) || 1, (s.spells ?? []).filter(sp => !known.has(sp.name.toLowerCase())).length) : 1);
/** The lines with the choices made: values[k] = ability key / family key / line index (alt) / spell uuids (learn). */
export function resolveChoices(fx0, secs, values) {
  const fx = foundry.utils.deepClone(fx0), abilities = {}, spells = [];
  secs.forEach((s, k) => {
    const v = values[k] ?? (s.type === "learn" ? [] : "");
    if (s.type === "abil") { fx[s.i].chosen = v; abilities[v] = (abilities[v] ?? 0) + (n0(s.line.amount) || 1); }
    else if (s.type === "fam") fx[s.i].chosen = v;
    else if (s.type === "alt") for (const i of s.idx) fx[i].picked = String(i) === String(v);
    else { spells.push(...v); fx[s.i].chosen = v.map(u => s.spells.find(sp => sp.uuid === u)?.name ?? "").filter(Boolean).join(", "); }
  });
  return { lines: fx, abilities, spells };
}

/**
 * Ask for every open choice of a feat. Resolves { lines (new fx array), abilities {key: n}, spells [uuid] } or null.
 */
async function ask(actor, item, event) {
  const fx = foundry.utils.deepClone(item.system.fx ?? []);
  const secs = choiceSections(fx), st = {};
  if (!secs.length) return null;

  const known = new Set(actor.items.filter(i => i.type === "spell").map(i => i.name.toLowerCase()));
  await loadSpells(secs);

  const summary = sectionLabel;
  const sec = (s, k) => {
    if (s.type === "abil") {
      return `<div class="tws-fc-abils">${abilOptions(s).map(a =>
        `<button type="button" class="tws-adv-chip" data-fc="${k}" data-v="${a}" aria-pressed="false">${esc(L(`TWS.Ability.${a}.abbr`))}</button>`).join("")}</div>`;
    }
    if (s.type === "alt") return `<div class="tws-rs-opts">${s.idx.map(i =>
      `<label class="tws-rs-opt"><input type="radio" name="tws-fc-${k}" data-fc="${k}" value="${i}"><span>${altLabel(fx[i])}</span></label>`).join("")}</div>`;
    if (s.type === "fam") {
      return `<label class="tws-rs-pick">${esc(L("TWS.Choice.family"))}<select data-fc="${k}"><option value=""></option>${famOptions(s).map(f =>
        `<option value="${f}">${esc(L(TWS.WEAPON_FAMILIES[f]))}</option>`).join("")}</select></label>`;
    }
    const rows = s.spells.map(sp => {
      const kn = known.has(sp.name.toLowerCase());
      return `<label class="tws-adv-feat${kn ? " tws-taken" : ""}">${kn ? "<span></span>" : `<input type="checkbox" class="tws-imp-tick" data-fc="${k}" value="${esc(sp.uuid)}">`}`
        + `<span class="tws-adv-ico">${sp.img && !DEFAULT_IMGS.has(sp.img) ? `<img src="${esc(sp.img)}" alt="">` : I("fa-wand-sparkles")}</span>`
        + `<span class="tws-adv-txt"><span class="tws-adv-name">${esc(sp.name)}${kn ? `<span class="tws-adv-tag">${esc(L("TWS.Choice.known"))}</span>` : ""}`
        + `${sp.category === "common" && s.line.opts !== "common" ? `<span class="tws-adv-tag">${esc(L(TWS.SPELL_CATEGORIES.common))}</span>` : ""}</span>`
        + `${sp.desc ? `<span class="tws-adv-desc">${esc(sp.desc)}</span>` : ""}</span></label>`;
    }).join("");
    return `<div class="tws-adv-list">${rows || `<div class="tws-adv-none">${esc(L("TWS.Choice.noSpells"))}</div>`}</div><div class="tws-fc-count" data-fc-count="${k}"></div>`;
  };
  const head = secs.length === 1
    ? `<div class="tws-xp-what"><b>${esc(item.name)}</b> · ${esc(summary(secs[0]))}</div>`
    : `<div class="tws-xp-what"><b>${esc(item.name)}</b></div>`;
  const body = head + secs.map((s, k) => (secs.length > 1 ? `<div class="tws-fc-count">${esc(summary(s))}</div>` : "") + sec(s, k)).join("");

  const need = s => sectionNeed(s, known);
  const value = k => st[k] ?? (secs[k].type === "learn" ? [] : "");
  const done = k => (secs[k].type === "learn" ? value(k).length === need(secs[k]) : !!value(k));

  return popup({
    title: L("TWS.Choice.title"), icon: "fa-hand-sparkles", event, body, cls: "tws-fc", outside: false,
    wire: (pop, refresh) => {
      pop.addEventListener("click", ev => {
        const b = ev.target.closest("button[data-fc]");
        if (!b) return;
        st[b.dataset.fc] = b.dataset.v;
        for (const x of pop.querySelectorAll(`button[data-fc="${b.dataset.fc}"]`)) x.setAttribute("aria-pressed", String(x === b));
        refresh();
      });
      pop.addEventListener("change", ev => {
        const t = ev.target, k = t.dataset?.fc;
        if (k === undefined) return;
        if (secs[k].type === "learn") {
          const on = [...pop.querySelectorAll(`input[data-fc="${k}"]:checked`)].map(x => x.value);
          if (on.length > need(secs[k])) { t.checked = false; on.splice(on.indexOf(t.value), 1); }
          st[k] = on;
        } else st[k] = t.value;
        refresh();
      });
    },
    go: pop => {
      for (const o of pop.querySelectorAll(".tws-rs-opt, .tws-adv-feat")) o.classList.toggle("tws-on", !!o.querySelector("input")?.checked);
      secs.forEach((s, k) => {
        const c = pop.querySelector(`[data-fc-count="${k}"]`);
        if (c) c.innerHTML = F("TWS.Choice.count", { n: `<b>${value(k).length}</b>`, m: need(s) });
      });
      return L("TWS.Choice.ok");
    },
    ok: () => secs.every((s, k) => done(k)),
    read: () => resolveChoices(fx, secs, secs.map((x, k) => value(k)))
  });
}

/** Open the choice pop-up for a feat on an actor (owner or GM) and apply what was chosen. */
export async function chooseForFeat(item, { event = null } = {}) {
  const actor = item?.parent;
  if (!actor?.isOwner || item.type !== "feat" || !needsChoice(item.system.fx)) return;
  const res = await ask(actor, item, event);
  if (!res) return;
  await item.update({ "system.fx": res.lines });
  if (Object.keys(res.abilities).length) {
    const upd = {}, applied = { ...(item.getFlag(SYSTEM_ID, "applied")?.abilities ?? {}) };
    for (const [k, n] of Object.entries(res.abilities)) {
      upd[`system.abilities.${k}.value`] = (Number(actor.system.abilities?.[k]?.value) || 0) + n;
      applied[k] = (applied[k] ?? 0) + n;
    }
    await actor.update(upd);
    await item.setFlag(SYSTEM_ID, "applied", { abilities: applied });
  }
  if (res.spells.length) {
    const docs = [];
    for (const uuid of res.spells) {
      const sp = await fromUuid(uuid);
      if (!sp) continue;
      const d = sp.toObject(); delete d._id;
      if (sp.pack) foundry.utils.setProperty(d, "_stats.compendiumSource", sp.uuid);
      docs.push(d);
    }
    if (docs.length) await actor.createEmbeddedDocuments("Item", docs);
  }
}

/** Hooks: choices on new feats, abilities back on delete, "can't be knocked prone", regeneration at turn start. */
export function registerFeatHooks() {
  Hooks.on("createItem", (item, options, userId) => {
    try {
      if (!byMe(options, userId) || options?.twsImport || item.type !== "feat") return;
      if (!["champion", "npc"].includes(item.parent?.type) || !needsChoice(item.system.fx)) return;
      setTimeout(() => chooseForFeat(item).catch(err => console.error("twilight-sword | feat choice", err)), 50);
    } catch (err) { console.error("twilight-sword | feat choice", err); }
  });
  Hooks.on("deleteItem", (item, options, userId) => {
    try {
      if (!byMe(options, userId) || item.type !== "feat" || options?.twsImport) return;
      const ab = item.getFlag(SYSTEM_ID, "applied")?.abilities, actor = item.parent;
      if (!ab || !actor?.isOwner) return;
      const upd = {};
      for (const [k, n] of Object.entries(ab)) upd[`system.abilities.${k}.value`] = Math.max(0, (Number(actor.system.abilities?.[k]?.value) || 0) - n0(n));
      if (Object.keys(upd).length) actor.update(upd);
    } catch (err) { console.error("twilight-sword | feat delete", err); }
  });
  // "can't be knocked prone" (feat rule noProne)
  Hooks.on("preCreateActiveEffect", effect => {
    try {
      const actor = effect.parent;
      if (actor?.documentName !== "Actor" || !actor.system?.rules?.has?.("noProne")) return;
      if (!effect.statuses?.has?.("prone")) return;
      ui.notifications.info(F("TWS.Choice.noProne", { name: actor.name }));
      return false;
    } catch (err) { console.error("twilight-sword | noProne", err); }
  });
  // regeneration: at the start of its Turn a creature recovers Hearts (GM)
  Hooks.on("combatTurnChange", (combat, prior, current) => {
    try {
      if (!isLeadGM()) return;
      const actor = combat.combatants.get(current?.combatantId)?.actor;
      if (!actor?.system?.hearts) return;
      const n = regenAmount(actor.items.contents.map(i => ({ type: i.type, name: i.name, system: i.system })));
      const h = actor.system.hearts, max = Number(h.max) || 0, now = Number(h.value) || 0;
      if (n > 0 && now > 0 && now < max) actor.update({ "system.hearts.value": Math.min(max, now + n) }).catch(err => console.error("twilight-sword | regen", err));
    } catch (err) { console.error("twilight-sword | regen", err); }
  });
}
