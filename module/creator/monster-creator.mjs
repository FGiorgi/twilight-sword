/**
 * The Monster creator (docs/system.md §11.44; approved mock-up mockups/monster-creator.html). GM only.
 * Base → Values → Actions → Feats → Loot and finish. Start from zero, from a copy of a Monster or as a variant of one.
 * Nothing is made until Create: the draft is plain data plus in-memory Feat items, and the sheet's own action rows,
 * effect editor and feat sheets work on it (their `update` is redirected to the draft).
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "../sheets/art.mjs";
import { DEFAULT_IMGS } from "../sheets/item-view.mjs";
import { edRow, edHead, featRow, afterHTML } from "../sheets/monster-sheet-html.mjs";
import { ActionFxEditor } from "../sheets/action-fx.mjs";
import { newLine } from "../data/fx.mjs";
import { packInLang } from "../content-lang.mjs";
import { lootChips } from "../parts/parts.mjs";
import { cleanCopy, computeVariant, blockedReason, isThreatX, perChampion, heartsBase, VARIANT_COLORS } from "./monster-math.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const loc = k => game.i18n.localize(k);
const L = k => esc(loc(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const T = k => L(`TWS.Moc.${k}`);
const M = k => L(`TWS.Monster.${k}`);
const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const n0 = v => Math.trunc(Number(v) || 0);
const clone = v => foundry.utils.deepClone(v);
const PAGES = ["base", "vals", "acts", "feats", "end"];
const opts = (entries, cur) => entries.map(([k, n]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(n)}</option>`).join("");

/** Every Monster in the world and in the visible Actor compendiums (content language). */
async function allMonsters() {
  const out = [];
  const threatOf = (items, n) => isThreatX({ items }) ? "X" : n;
  for (const a of game.actors) if (a.type === "monster") out.push({ uuid: a.uuid, name: a.name, threat: threatOf(a.items.contents, a.system.threat), hearts: a.system.hearts?.max, world: true });
  for (const pack of game.packs) {
    if (pack.documentName !== "Actor" || !pack.visible || !packInLang(pack)) continue;
    try {
      for (const e of await pack.getIndex({ fields: ["system.threat", "system.hearts.max", "items.type", "items.system.fx"] })) {
        if (e.type === "monster") out.push({ uuid: e.uuid, name: e.name, threat: threatOf(e.items, e.system?.threat), hearts: e.system?.hearts?.max, world: false });
      }
    } catch (err) { console.warn("twilight-sword | monster creator: could not read", pack.collection, err); }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/** Boss: a Monster with cards per Champion or with other Monsters as its parts. */
function isBoss(data) {
  if (!data) return false;
  if (isThreatX(data) || perChampion(data)) return true;
  if ((data.items ?? []).some(i => (i.system?.fx ?? []).some(l => l?.kind === "mPart"))) return true;
  const name = String(data.name ?? "").toLowerCase();
  return !!name && game.actors.some(a => String(a.getFlag(SYSTEM_ID, "partOf") ?? "").toLowerCase() === name);
}

/**
 * An actor-like view of the draft. A class instance on purpose: an application deep-clones plain objects in its
 * options, and the editor would then work on a copy.
 */
class DraftActor {
  apps = {};
  isOwner = true;
  #data;
  #redraw;
  constructor(uuid, data, redraw) { this.uuid = uuid; this.#data = data; this.#redraw = redraw; }
  get system() { return this.#data.system; }
  get _source() { return { system: this.#data.system }; }
  async update(changes) {
    for (const [k, v] of Object.entries(changes)) foundry.utils.setProperty(this.#data, k, v);
    for (const app of Object.values(this.apps)) app.render();
    this.#redraw();
  }
}

export class MonsterCreator extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-mk-app"],
    position: { width: 780, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-skull" },
    actions: {
      mkStep: MonsterCreator.#onStep, mkMove: MonsterCreator.#onMove, mkCreate: MonsterCreator.#onCreate,
      mkMode: MonsterCreator.#onMode, mkMon: MonsterCreator.#onMon, mkColor: MonsterCreator.#onColor, mkDefend: MonsterCreator.#onDefend,
      addAction: MonsterCreator.#onAddAction, addSpecial: MonsterCreator.#onAddSpecial, delAction: MonsterCreator.#onDelAction, editFx: MonsterCreator.#onEditFx,
      mkCopy: MonsterCreator.#onCopyOpen, mkCopyFrom: MonsterCreator.#onCopyFrom, mkCopyAdd: MonsterCreator.#onCopyAdd,
      addFeat: MonsterCreator.#onAddFeat, editItem: MonsterCreator.#onEditItem, deleteItem: MonsterCreator.#onDeleteItem,
      delLoot: MonsterCreator.#onDelLoot
    }
  };

  #s = { page: "base", mode: "new", color: "none", elemental: false, element: "fire", defend: "dodge", name: "", custom: false,
    folder: "", search: "", copyOpen: false, copySearch: "", copyFrom: null, picks: new Set() };
  /** The picked Monster (toObject) and its uuid. */
  #src = null;
  #srcUuid = "";
  get sourceUuid() { return this.#srcUuid; }
  /** The clean base (old values) and the draft: actor data without items, plus its Feat items. */
  #base = null;
  #data = null;
  #feats = [];
  #marks = { rows: new Map(), feats: new Set(), added: "" };
  #shim = null;
  #gen = 0;
  #list = null;
  #busy = false;

  constructor(options = {}) {
    super(options);
    if (options.source) {
      this.#src = options.source.toObject();
      this.#srcUuid = options.source.uuid;
      this.#s.mode = "variant";
    }
    this.#rebuild();
  }

  get title() { return loc("TWS.Moc.title"); }

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const title = frame.querySelector(".window-title");
    if (title) {
      title.classList.add("tws-wt");
      title.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
      title.querySelector(".tws-wt-text").textContent = this.title;
    }
    return frame;
  }

  _onClose(options) {
    super._onClose?.(options);
    this.#closeEditors();
  }

  /* ---------------------------------------------------------------- the draft */

  /** The draft from the start chosen: always computed again from the clean base, never from itself. */
  #rebuild() {
    const s = this.#s;
    this.#closeEditors();
    this.#gen++;
    let data = null, marks = null;
    if (s.mode === "new" || !this.#src) {
      const o = new Actor.implementation({ name: "-", type: "monster" }).toObject();
      this.#base = null;
      data = { type: "monster", img: o.img, system: o.system, flags: {}, items: [] };
    } else {
      const variant = s.mode === "variant";
      this.#base = cleanCopy(this.#src, { variant });
      if (variant) {
        ({ data, marks } = computeVariant(this.#base, { color: s.color, element: s.elemental ? s.element : "", defend: s.defend,
          defendName: loc(`TWS.Sheet.${s.defend === "parry" ? "parry" : "dodge"}`) }));
      } else data = clone(this.#base);
    }
    data.flags ??= {};
    data.flags[SYSTEM_ID] ??= {};
    for (const list of ["actions", "specials"]) data.system[list] = (data.system[list] ?? []).map(a => ({ ...a, id: a.id || foundry.utils.randomID() }));
    this.#feats = (data.items ?? []).map(i => this.#makeItem(i));
    delete data.items;
    this.#data = data;
    this.#marks = { rows: new Map(), feats: new Set((marks?.feats ?? []).map(i => this.#feats[i]?.id)), added: marks?.added != null ? this.#feats[marks.added]?.id : "" };
    for (const list of ["actions", "specials"]) {
      for (const [i, mark] of Object.entries(marks?.[list] ?? {})) if (data.system[list][i]) this.#marks.rows.set(data.system[list][i].id, mark);
    }
    this.#shim = this.#makeShim();
    if (!s.custom) s.name = this.#autoName();
  }

  #autoName() {
    const s = this.#s, base = this.#src?.name ?? "";
    if (s.mode === "new" || !base) return "";
    if (s.mode === "copy") return game.i18n.format("TWS.Moc.copyName", { name: base });
    const bits = [];
    if (s.color !== "none") bits.push(loc(`TWS.Moc.color.${s.color}`));
    if (s.elemental) bits.push(game.i18n.format("TWS.Moc.ofElement", { element: loc(TWS.ELEMENTS[s.element]) }));
    return bits.length ? `${base} (${bits.join(", ")})` : base;
  }

  /** An in-memory Feat item: its sheet's changes stay in the draft. */
  #makeItem(data) {
    const item = new Item.implementation({ ...data, _id: foundry.utils.randomID() });
    item.twsDraft = true; // the item sheet saves it through `update` below
    item.update = async changes => {
      item.updateSource(changes);
      for (const app of Object.values(item.apps)) app.render();
      this.render();
      return item;
    };
    return item;
  }

  /** What the action effect editor needs of an actor, over the draft rows. */
  #makeShim() {
    return new DraftActor(`tws-moc-${this.id}-${this.#gen}`, this.#data, () => this.render());
  }

  #closeEditors() {
    for (const app of [...Object.values(this.#shim?.apps ?? {}), ...this.#feats.flatMap(i => Object.values(i.apps))]) app.close();
  }

  /** The draft as actor data with its items (also for the pure rules). */
  #full() { return { ...this.#data, name: this.#s.name, items: this.#feats.map(i => i.toObject()) }; }

  #why() {
    const s = this.#s;
    const r = blockedReason({ mode: s.mode, name: s.name, baseName: this.#src?.name ?? "", color: s.color, elemental: s.elemental });
    return r ? loc(`TWS.Moc.why.${r}`) : "";
  }

  /* ---------------------------------------------------------------- HTML */

  async _renderHTML() {
    this.#list ??= await allMonsters();
    const s = this.#s, i = PAGES.indexOf(s.page);
    const rail = `<div class="tws-mk-rail">${PAGES.map((p, k) => `<button type="button" class="tws-mk-step${k < i ? " tws-done" : ""}" data-action="mkStep" data-p="${p}"${k === i ? ' aria-current="step"' : ""}>`
      + `<span class="tws-mk-n">${k < i ? CI("fa-check") : k + 1}</span>${T(`page.${p}`)}</button>`).join("")}</div>`;
    let page = "";
    if (s.page === "base") page = this.#basePage();
    else if (s.page === "vals") page = this.#valsPage();
    else if (s.page === "acts") page = await this.#actsPage();
    else if (s.page === "feats") page = await this.#featsPage();
    else page = await this.#endPage();
    const why = this.#why(), last = i === PAGES.length - 1;
    const foot = `<div class="tws-mk-foot"><button type="button" class="tws-mk-back" data-action="mkMove" data-d="-1"${i ? "" : " disabled"}>${L("TWS.Creator.back")}</button>`
      + `<span class="tws-mk-why">${s.page === "base" || last ? esc(why) : ""}</span><span class="tws-mk-of">${F("TWS.Creator.of", { a: i + 1, b: PAGES.length })}</span>`
      + (last ? `<button type="button" class="tws-mk-next" data-action="mkCreate"${why || this.#busy ? " disabled" : ""}>${CI("fa-skull")} ${T("create")}</button>`
        : `<button type="button" class="tws-mk-next" data-action="mkMove" data-d="1"${s.page === "base" && why ? " disabled" : ""}>${L("TWS.Creator.next")}</button>`)
      + `</div>`;
    return `<div class="tws-mk-root tws-moc-root">${rail}${this.#summary()}<div class="tws-mk-page">${page}</div>${foot}</div>`;
  }

  _replaceHTML(result, content) {
    const page = content.querySelector(".tws-mk-page"), samePage = page?.dataset.p === this.#s.page;
    const top = page?.scrollTop ?? 0;
    const scrolls = [".tws-moc-scroll", ".tws-moc-list"].map(q => [q, content.querySelector(q)?.scrollTop ?? 0]);
    content.innerHTML = result;
    const now = content.querySelector(".tws-mk-page");
    if (now) now.dataset.p = this.#s.page;
    if (!samePage) return;
    if (now) now.scrollTop = top;
    for (const [q, v] of scrolls) { const el = content.querySelector(q); if (el) el.scrollTop = v; }
  }

  /** The stats shown, new and old. */
  #stats(data) {
    if (!data) return null;
    const x = isThreatX(data);
    return { threat: x ? "X" : n0(data.system.threat), hearts: x ? heartsBase(data) : n0(data.system.hearts?.max), armor: n0(data.system.armor?.value), stamina: n0(data.system.stamina?.max),
      die: String(data.system.actionMode ?? "d4"), element: data.system.affinity || "none", per: perChampion(data) };
  }

  #summary() {
    const s = this.#s, d = this.#full(), now = this.#stats(d), old = s.mode === "new" ? null : this.#stats(this.#base);
    const img = d.img && !DEFAULT_IMGS.has(d.img) && !/mystery-man/.test(d.img) ? `<img src="${esc(d.img)}" alt="">` : CI("fa-dragon");
    const line = s.mode === "new" || !this.#src ? L("TYPES.Actor.monster") : F(`TWS.Moc.${s.mode}Of`, { name: this.#src.name });
    const stat = (k, icon, cls, label) => {
      const v = s.mode === "new" && !now[k] ? "—" : now[k];
      return `<div class="tws-mk-stat"><i class="fa-solid ${icon} ${cls}" inert></i><b>${esc(v)}</b><small>${label}</small>`
        + (old && old[k] !== now[k] ? `<span class="tws-moc-was">${F("TWS.Moc.was", { n: old[k] })}</span>` : "") + `</div>`;
    };
    const li = (icon, html) => `<li>${CI(icon)}<span>${html}</span></li>`;
    const na = d.system.actions.length, ns = d.system.specials.length, nf = this.#feats.length;
    const count = (key, n) => F(`TWS.Moc.${key}${n === 1 ? "One" : ""}`, { n });
    const acts = na || ns ? [na ? count("nActions", na) : "", ns ? count("nSpecials", ns) : ""].filter(Boolean).join(", ") : `<span class="tws-mk-soft">${T("noActions")}</span>`;
    return `<aside class="tws-mk-sum"><div class="tws-mk-pic">${img}</div>`
      + `<div class="tws-mk-sname${s.name.trim() ? "" : " tws-mk-none"}">${s.name.trim() ? esc(s.name) : T("noName")}</div><div class="tws-mk-sline">${line}</div>`
      + `<div class="tws-mk-stats">${stat("threat", "fa-skull", "tws-mk-a", M("threat"))}${stat("hearts", "fa-heart", "tws-mk-h", L("TWS.Sheet.hearts"))}`
      + `${stat("armor", "fa-shield", "tws-mk-a", T("armorShort"))}${stat("stamina", "fa-bolt", "tws-mk-s", L("TWS.Sheet.stamina"))}</div>`
      + `<ul class="tws-mk-slist">${li("fa-dice", F("TWS.Moc.dieLine", { die: now.die.toUpperCase() }))}`
      + (now.element !== "none" ? li("fa-fire", F("TWS.Moc.elementLine", { element: loc(TWS.ELEMENTS[now.element] ?? "TWS.Element.none") })) : "")
      + (isThreatX(d) ? li("fa-heart", F("TWS.Moc.perLine", { base: now.hearts, n: now.per })) : "")
      + li("fa-list-ol", acts) + (nf ? li("fa-medal", count("nFeats", nf)) : "") + `</ul></aside>`;
  }

  #monButtons(action, search, pressed) {
    const q = search.trim().toLowerCase();
    const list = this.#list.filter(m => !q || m.name.toLowerCase().includes(q));
    if (!list.length) return `<p class="tws-is-note">${T("noMonsters")}</p>`;
    return list.map(m => {
      const actor = m.world ? fromUuidSync(m.uuid) : null;
      const boss = actor && isBoss(actor.toObject());
      return `<button type="button" class="tws-moc-mon" data-action="${action}" data-uuid="${esc(m.uuid)}" aria-pressed="${m.uuid === pressed}"><span class="tws-mk-ico">${CI("fa-dragon")}</span>`
        + `<span><b>${esc(m.name)}</b>${boss ? ` <span class="tws-mk-tag">${T("boss")}</span>` : ""}</span>`
        + `<small>${F("TWS.Moc.monLine", { threat: m.threat ?? "?", hearts: m.hearts ?? "?" })}</small><small>${T(m.world ? "world" : "pack")}</small></button>`;
    }).join("");
  }

  #basePage() {
    const s = this.#s;
    const card = (v, icon) => `<button type="button" class="tws-mk-card" data-action="mkMode" data-v="${v}" aria-pressed="${s.mode === v}">${CI(icon)}<b>${T(`mode.${v}`)}</b><small>${T(`mode.${v}Sub`)}</small></button>`;
    const chip = (label, on, action, v) => `<button type="button" class="tws-is-chip" data-action="${action}" data-v="${v}" aria-pressed="${on}">${CI(on ? "fa-check" : "fa-plus")}${label}</button>`;
    let html = `<div class="tws-mk-cards tws-moc-three">${card("new", "fa-file")}${card("copy", "fa-copy")}${card("variant", "fa-code-branch")}</div>`;
    if (s.mode !== "new") {
      html += `<input type="search" class="tws-moc-search" data-mk="search" value="${esc(s.search)}" placeholder="${T("search")}" aria-label="${T("search")}">`
        + `<div class="tws-mk-list tws-moc-list">${this.#monButtons("mkMon", s.search, this.#srcUuid)}</div>`;
    }
    if (s.mode === "variant") {
      const elements = Object.entries(TWS.ELEMENTS).filter(([k]) => k !== "none").map(([k, v]) => [k, loc(v)]);
      html += `<div class="tws-mk-row">${VARIANT_COLORS.map(c => chip(T(`color.${c === "none" ? "noColor" : c}`), s.color === c, "mkColor", c)).join("")}</div>`
        + `<div class="tws-mk-row"><label class="tws-is-tick"><input type="checkbox" data-mk="elemental"${s.elemental ? " checked" : ""}>${T("elemental")}</label>`
        + `<select data-mk="element" aria-label="${L("TWS.Field.element")}" class="tws-moc-elsel"${s.elemental ? "" : " disabled"}>${opts(elements, s.element)}</select></div>`;
      if (s.color === "black") {
        html += `<div class="tws-mk-row"><span class="tws-moc-sub">${T("oncePerRound")}</span>`
          + ["parry", "dodge"].map(v => chip(`${L(`TWS.Sheet.${v}`)} [8]`, s.defend === v, "mkDefend", v)).join("") + `</div>`;
      }
    }
    html += `<div class="tws-mk-name"><span class="tws-moc-sub">${M("name")}</span><input type="text" data-mk="name" value="${esc(s.name)}" placeholder="${T("namePh")}" aria-label="${T("namePh")}"></div>`;
    return html;
  }

  /** The Values page fields; `old` = the base value when it differs. */
  #valFields() {
    const s = this.#s, d = this.#full(), now = this.#stats(d), x = isThreatX(d), color = s.mode === "variant" ? s.color : "none";
    const baseThreat = n0(this.#base?.system?.threat);
    const whyHearts = x ? (color === "black" ? T("double") : "") : color === "blue" ? F("TWS.Moc.timesThreat", { n: 3, threat: baseThreat }) : color === "red" ? F("TWS.Moc.timesThreat", { n: 5, threat: baseThreat }) : color === "black" ? T("double") : "";
    const num = (k, v, min = 0) => ({ k, value: v, input: `<input type="number" data-moc="${k}" value="${esc(v)}" min="${min}">` });
    const die = Object.keys(TWS.MONSTER_ACTION_MODES).map(k => [k, k.toUpperCase()]);
    const elements = Object.entries(TWS.ELEMENTS).map(([k, v]) => [k, loc(v)]);
    return [
      { ...(x ? { k: "threat", value: "X", input: `<input type="text" data-moc="threat" value="X" readonly>` } : num("threat", now.threat, 1)), label: M("threat"),
        why: color === "black" ? (x ? T("xSame") : "+1") : "" },
      { ...num("hearts", now.hearts), label: L("TWS.Sheet.hearts"), why: whyHearts },
      ...(x ? [{ ...num("per", now.per), label: T("per"), why: color === "blue" ? F("TWS.Moc.perChamp", { n: 3 }) : color === "red" ? F("TWS.Moc.perChamp", { n: 5 }) : color === "black" ? T("double") : "" }] : []),
      { ...num("armor", now.armor), label: L("TWS.Sheet.armor"), why: ["red", "black"].includes(color) ? "+1" : "" },
      { ...num("stamina", now.stamina), label: L("TWS.Sheet.stamina"), why: "" },
      { k: "die", value: now.die, input: `<select data-moc="die">${opts(die, now.die)}</select>`, label: M("die"), why: "" },
      { k: "element", value: now.element, input: `<select data-moc="element">${opts(elements, now.element)}</select>`, label: L("TWS.Field.element"), why: s.mode === "variant" && s.elemental ? T("elemental") : "" }
    ];
  }

  #valsPage() {
    const old = this.#s.mode === "variant" ? this.#stats(this.#base) : null;
    const shown = (k, v) => (k === "die" ? v.toUpperCase() : k === "element" ? loc(TWS.ELEMENTS[v] ?? "TWS.Element.none") : v);
    return `<div class="tws-moc-vals">${this.#valFields().map(f => {
      const changed = old && old[f.k] !== f.value;
      const field = f.input.replace(/^<(input|select)/, `<$1 aria-label="${f.label}"${changed ? ' class="tws-moc-new"' : ""}`);
      return old ? `<div class="tws-moc-val"><b>${f.label}</b><span class="tws-moc-old">${esc(shown(f.k, old[f.k]))}</span><span class="tws-moc-arrow">${CI("fa-arrow-right")}</span>${field}<span class="tws-moc-why">${f.why}</span></div>`
        : `<div class="tws-moc-val tws-moc-plain"><b>${f.label}</b>${field}<span></span></div>`;
    }).join("")}</div>`;
  }

  async #actsPage() {
    const s = this.#s, sys = this.#data.system;
    const die = sys.actionMode === "d6" ? 6 : 4, n = sys.actions.length;
    const rows = (list, sp) => (sys[list].length ? `<div class="tws-ms-acts">${edHead(sp)}${sys[list].map((a, i) => edRow(a, i, list)).join("")}</div>` : "");
    const add = (action, label, icon = "fa-plus", extra = "") => `<button type="button" class="tws-is-add" data-action="${action}"${extra}>${CI(icon)}${label}</button>`;
    let copy = "";
    if (s.copyOpen) {
      const from = s.copyFrom;
      let ticks = "";
      if (from) {
        const all = ["actions", "specials"].flatMap(list => (from.system[list] ?? []).map((a, i) => ({ key: `${list}:${i}`, a, sp: list === "specials" })));
        ticks = `<div class="tws-mk-row">${all.map(x => `<label class="tws-is-tick"><input type="checkbox" data-pick="${x.key}"${s.picks.has(x.key) ? " checked" : ""}>${x.sp ? CI("fa-star") : ""}${esc(x.a.name || "?")}</label>`).join("")}</div>`
          + add("mkCopyAdd", T("add"), "fa-check", s.picks.size ? "" : " disabled");
      }
      copy = `<div class="tws-moc-copy"><input type="search" class="tws-moc-search" data-mk="copySearch" value="${esc(s.copySearch)}" placeholder="${T("search")}" aria-label="${T("copySearch")}">`
        + `<div class="tws-mk-list tws-moc-list">${this.#monButtons("mkCopyFrom", s.copySearch, from?.uuid)}</div>${ticks}</div>`;
    }
    return `<div class="tws-moc-scroll"><h3 class="tws-is-h">${M("actions")}</h3>`
      + (n && n !== die ? `<div class="tws-mk-warn">${CI("fa-triangle-exclamation")}${F("TWS.Moc.dieWarn", { n, die: `D${die}` })}</div>` : "")
      + (n ? rows("actions", false) : `<div class="tws-mk-none">${T("noAction")}</div>`)
      + `<div class="tws-moc-addrow">${add("addAction", M("addAction"))}${add("mkCopy", T("copyActions"), "fa-copy", ` aria-expanded="${s.copyOpen}"`)}</div>${copy}`
      + `<h3 class="tws-is-h">${M("specials")}</h3>${rows("specials", true)}<div class="tws-moc-addrow">${add("addSpecial", M("addSpecial"))}</div></div>`;
  }

  async #featsPage() {
    const enrich = t => foundry.applications.ux.TextEditor.implementation.enrichHTML(t ?? "", { secrets: true });
    const rows = [];
    for (const i of this.#feats) rows.push(featRow({ id: i.id, name: i.name, img: i.img, html: await enrich(i.system.description), fx: i.system.fx ?? [] }, true));
    return `<h3 class="tws-is-h">${M("feats")}</h3>` + (rows.length ? `<div class="tws-ms-feats">${rows.join("")}</div>` : `<div class="tws-mk-none">${M("noFeats")}</div>`)
      + `<button type="button" class="tws-is-add" data-action="addFeat">${CI("fa-plus")}${M("addFeat")}</button>`
      + `<div class="tws-mk-drop" data-feat-drop>${CI("fa-arrow-down")}${M("dropFeat")}</div>`;
  }

  async #endPage() {
    const s = this.#s, flags = this.#data.flags[SYSTEM_ID];
    const names = new Set(game.actors.filter(a => a.type === "monster" && !a.getFlag(SYSTEM_ID, "partOf")).map(a => a.name));
    const mains = [...names].sort((a, b) => a.localeCompare(b, game.i18n.lang)).map(name => ({ key: name, name }));
    const chest = s.mode === "variant" && ["red", "black"].includes(s.color) && isBoss(this.#src)
      ? `<div class="tws-mk-warn">${CI("fa-triangle-exclamation")}${T(s.color === "red" ? "chestRed" : "chestBlack")}</div>` : "";
    const folders = game.folders.filter(f => f.type === "Actor").map(f => [f.id, f.ancestors.map(p => p.name).reverse().concat(f.name).join(" / ")])
      .sort((a, b) => a[1].localeCompare(b[1], game.i18n.lang));
    const folder = `<h3 class="tws-is-h">${T("folder")}</h3><select data-mk="folder" class="tws-moc-folder" aria-label="${T("folder")}">${opts([["", loc("TWS.Moc.noFolder")], ...folders], s.folder)}</select>`;
    return afterHTML({ loot: await lootChips(flags.loot ?? []), noParts: !!flags.noParts, partOf: flags.partOf ?? "", mains }, { before: chest, more: folder });
  }

  /* ---------------------------------------------------------------- listeners */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element.querySelector(".window-content");
    if (!el.dataset.mkWired) {
      el.dataset.mkWired = "1";
      el.addEventListener("change", ev => this.#onChange(ev.target));
      el.addEventListener("input", ev => this.#onInput(ev.target));
      el.addEventListener("dragover", ev => { if (ev.target.closest("[data-feat-drop],[data-loot-drop],.tws-ms-feats")) ev.preventDefault(); });
      el.addEventListener("drop", ev => this.#onDropHere(ev).catch(err => console.error("twilight-sword | monster creator drop", err)));
    }
    this.#paintMarks(el);
  }

  /** What the variant changed in the action rows and feats, and what to check by hand. */
  #paintMarks(el) {
    const span = (cls, html) => { const s = document.createElement("span"); s.className = cls; s.innerHTML = html; return s; };
    for (const list of ["actions", "specials"]) {
      this.#data.system[list].forEach((a, i) => {
        const mark = this.#marks.rows.get(a.id), dmg = el.querySelector(`[name="system.${list}.${i}.damage"]`);
        if (!mark || !dmg) return;
        const fxr = dmg.closest(".tws-ms-ed")?.querySelector(".tws-ms-fxr");
        if (mark.was != null && mark.was !== false) {
          dmg.classList.add("tws-moc-new");
          dmg.closest(".tws-ms-ed")?.querySelector("textarea")?.classList.add("tws-moc-new");
          fxr?.append(span("tws-moc-was", F("TWS.Moc.dmgWas", { n: String(mark.was).toUpperCase() })));
        }
        if (mark.check) fxr?.append(span("tws-moc-flag", `${CI("fa-triangle-exclamation")}${T("checkDmg")}`));
      });
    }
    for (const row of el.querySelectorAll(".tws-ms-fr")) {
      const id = row.dataset.itemId;
      if (this.#marks.feats.has(id)) row.append(span("tws-moc-flag", `${CI("fa-triangle-exclamation")}${T("checkFeat")}`));
      if (this.#marks.added === id) row.querySelector(".tws-ms-fn")?.after(span("tws-mk-tag", T("fromVariant")));
    }
  }

  /** Redraw only the summary and the footer: typing and tabbing keep their place, a click in progress is not lost. */
  #refresh() {
    const el = this.element;
    const sum = el.querySelector(".tws-mk-sum");
    if (sum) sum.outerHTML = this.#summary();
    const why = this.#why(), page = this.#s.page;
    const line = el.querySelector(".tws-mk-why");
    if (line) line.textContent = page === "base" || page === "end" ? why : "";
    const next = el.querySelector(".tws-mk-next");
    if (next) next.disabled = (page === "base" || page === "end") && !!why;
    const old = this.#s.mode === "variant" ? this.#stats(this.#base) : null, now = this.#stats(this.#full());
    if (old) for (const input of el.querySelectorAll("[data-moc]")) input.classList.toggle("tws-moc-new", old[input.dataset.moc] !== now[input.dataset.moc]);
  }

  #onInput(t) {
    const s = this.#s, k = t.dataset.mk;
    if (k === "name") { s.name = t.value; s.custom = true; this.#refresh(); }
    else if (k === "search" || k === "copySearch") {
      s[k] = t.value;
      const list = t.parentElement.querySelector(".tws-moc-list");
      if (list) list.innerHTML = this.#monButtons(k === "search" ? "mkMon" : "mkCopyFrom", t.value, k === "search" ? this.#srcUuid : s.copyFrom?.uuid);
    }
  }

  #onChange(t) {
    const s = this.#s, data = this.#data;
    if (t.dataset.mk === "elemental") { s.elemental = t.checked; s.custom = false; this.#rebuild(); return this.render(); }
    if (t.dataset.mk === "element") { s.element = t.value; s.custom = false; this.#rebuild(); return this.render(); }
    if (t.dataset.mk === "folder") { s.folder = t.value; return; }
    if (t.dataset.pick) { s.picks[t.checked ? "add" : "delete"](t.dataset.pick); return this.render(); }
    if (t.dataset.moc) return this.#setValue(t.dataset.moc, t.value);
    const m = /^system\.(actions|specials)\.(\d+)\.(\w+)$/.exec(t.name ?? "");
    if (m) {
      const row = data.system[m[1]][Number(m[2])];
      if (!row) return;
      row[m[3]] = t.type === "checkbox" ? t.checked : t.type === "number" ? Math.max(0, n0(t.value)) : t.value;
      return this.#refresh();
    }
    if (t.name?.startsWith(`flags.${SYSTEM_ID}.`)) data.flags[SYSTEM_ID][t.name.split(".").pop()] = t.type === "checkbox" ? t.checked : t.value;
  }

  #setValue(k, value) {
    const sys = this.#data.system, n = Math.max(0, n0(value));
    if (k === "threat") sys.threat = Math.max(1, n);
    else if (k === "armor") sys.armor = { ...sys.armor, value: n };
    else if (k === "stamina") sys.stamina = { ...sys.stamina, value: n, max: n };
    else if (k === "die") sys.actionMode = value;
    else if (k === "element") sys.affinity = value;
    else if (k === "hearts") {
      sys.hearts = { ...sys.hearts, value: n, max: n };
      // a fixed base on the per-Champion line is the card's Hearts too
      this.#editLines(l => (l.kind === "mHearts" && l.base !== "" && l.base != null ? { ...l, base: String(n) } : l));
    } else if (k === "per") {
      let found = false;
      this.#editLines(l => (l.kind === "mHearts" ? (found = true, { ...l, amount: String(n) }) : l));
      const item = this.#feats.find(i => (i.system.fx ?? []).some(l => l.kind === "mThreatX"));
      if (!found && item) item.updateSource({ "system.fx": [...item.toObject().system.fx, { ...newLine("feat"), when: "always", whose: "self", kind: "mHearts", amount: String(n), base: "" }] });
    }
    this.#refresh();
  }

  #editLines(change) {
    for (const item of this.#feats) {
      const fx = item.toObject().system.fx ?? [], next = fx.map(change);
      if (next.some((l, i) => l !== fx[i])) item.updateSource({ "system.fx": next });
    }
  }

  async #onDropHere(event) {
    const zone = event.target.closest("[data-feat-drop],[data-loot-drop],.tws-ms-feats");
    if (!zone) return;
    event.preventDefault(); event.stopPropagation();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (!data?.uuid) return;
    const loot = zone.hasAttribute("data-loot-drop");
    if (!(loot ? ["Item", "RollTable"] : ["Item"]).includes(data.type)) return;
    const doc = await fromUuid(data.uuid);
    if (!doc) return;
    if (loot) {
      const flags = this.#data.flags[SYSTEM_ID];
      flags.loot = [...(flags.loot ?? []), { uuid: doc.uuid }];
    } else {
      if (doc.type !== "feat") return ui.notifications.warn("TWS.Monster.onlyFeats", { localize: true });
      const [item] = cleanCopy({ system: {}, items: [doc.toObject()] }).items;
      this.#feats.push(this.#makeItem(item));
    }
    this.render();
  }

  /* ---------------------------------------------------------------- buttons */

  static #onStep(ev, el) { this.#s.page = el.dataset.p; this.render(); }
  static #onMove(ev, el) {
    const i = PAGES.indexOf(this.#s.page) + Number(el.dataset.d);
    if (PAGES[i]) this.#s.page = PAGES[i];
    this.render();
  }
  /** A new start (mode, Monster, colour, element, defence) computes the draft again. */
  #restart(change) {
    Object.assign(this.#s, change);
    this.#rebuild();
    this.render();
  }
  static #onMode(ev, el) { if (el.dataset.v !== this.#s.mode) this.#restart({ mode: el.dataset.v, custom: false }); }
  static async #onMon(ev, el) {
    if (el.dataset.uuid === this.#srcUuid) return;
    const actor = await fromUuid(el.dataset.uuid);
    if (!actor) return;
    this.#src = actor.toObject();
    this.#srcUuid = actor.uuid;
    this.#restart({ custom: false });
  }
  static #onColor(ev, el) { if (el.dataset.v !== this.#s.color) this.#restart({ color: el.dataset.v, custom: false }); }
  static #onDefend(ev, el) { if (el.dataset.v !== this.#s.defend) this.#restart({ defend: el.dataset.v }); }

  #addRow(list, row = {}) {
    const rows = this.#data.system[list];
    rows.push({ name: "", toHit: 0, damage: "", kind: "normal", element: "monster", effect: "", stamina: list === "specials" ? 1 : 0, fx: [],
      ...row, id: foundry.utils.randomID(), ...(list === "actions" ? { num: rows.length + 1 } : {}) });
  }
  static #onAddAction() { this.#addRow("actions"); this.render(); }
  static #onAddSpecial() { this.#addRow("specials"); this.render(); }
  static #onDelAction(ev, el) {
    for (const app of Object.values(this.#shim.apps)) app.close();
    this.#data.system[el.dataset.list]?.splice(Number(el.dataset.index), 1);
    this.render();
  }
  static #onEditFx(ev, el) {
    const list = el.dataset.list === "specials" ? "specials" : "actions", index = Number(el.dataset.index) || 0;
    const row = this.#data.system[list][index];
    if (!row) return;
    if (el.dataset.add) { row.fx = [...(row.fx ?? []), newLine("action")]; this.render(); }
    ActionFxEditor.open(this.#shim, list, index);
  }

  static #onCopyOpen() { this.#s.copyOpen = !this.#s.copyOpen; this.#s.copyFrom = null; this.#s.picks.clear(); this.render(); }
  static async #onCopyFrom(ev, el) {
    const actor = await fromUuid(el.dataset.uuid);
    if (!actor) return;
    this.#s.copyFrom = { uuid: actor.uuid, system: actor.toObject().system };
    this.#s.picks.clear();
    this.render();
  }
  static #onCopyAdd() {
    const s = this.#s;
    for (const list of ["actions", "specials"]) {
      (s.copyFrom?.system[list] ?? []).forEach((a, i) => { if (s.picks.has(`${list}:${i}`)) this.#addRow(list, clone(a)); });
    }
    Object.assign(s, { copyOpen: false, copyFrom: null });
    s.picks.clear();
    this.render();
  }

  static #onAddFeat() {
    const item = this.#makeItem({ type: "feat", name: loc("TWS.Monster.newFeat"), system: { mode: "passive", source: "other" } });
    this.#feats.push(item);
    this.render();
    item.sheet?.render({ force: true });
  }
  #featOf(el) { return this.#feats.find(i => i.id === el.closest("[data-item-id]")?.dataset.itemId); }
  static #onEditItem(ev, el) { this.#featOf(el)?.sheet?.render({ force: true }); }
  static #onDeleteItem(ev, el) {
    const item = this.#featOf(el);
    if (!item) return;
    for (const app of Object.values(item.apps)) app.close();
    this.#feats.splice(this.#feats.indexOf(item), 1);
    this.render();
  }
  static #onDelLoot(ev, el) {
    const flags = this.#data.flags[SYSTEM_ID];
    flags.loot = (flags.loot ?? []).filter((_, i) => i !== Number(el.dataset.index));
    this.render();
  }

  static async #onCreate() {
    if (!game.user.isGM || this.#busy || this.#why()) return;
    this.#busy = true; this.render();
    try {
      const data = clone(this.#data), name = this.#s.name.trim();
      data.name = name;
      data.folder = this.#s.folder || null;
      data.items = this.#feats.map(i => { const o = i.toObject(); delete o._id; return o; });
      data.prototypeToken = { ...data.prototypeToken, name };
      const actor = await Actor.create(data);
      if (!actor) throw new Error("no actor");
      this.close();
      actor.sheet?.render(true);
    } catch (err) {
      console.error("twilight-sword | monster creator", err);
      ui.notifications.error("TWS.Moc.failed", { localize: true });
      this.#busy = false; this.render();
    }
  }
}

/* ---------------------------------------------------------------- entry points */

/** GM only. source = an existing Monster ("Create variant"): a token's Monster gives its sidebar actor. */
export function openMonsterCreator(source = null) {
  if (!game.user.isGM) return null;
  if (source?.isToken) source = game.actors.get(source.id) ?? source;
  const id = `tws-moc-${source?.uuid.replaceAll(".", "-") ?? "new"}`;
  let open = foundry.applications.instances.get(id);
  // the window's source was changed inside it: leave that draft alone and open another one
  if (open && source && open.sourceUuid !== source.uuid) return new MonsterCreator({ id: `${id}-${foundry.utils.randomID(4)}`, source }).render(true);
  if (open) return open.bringToFront?.() ?? open.render(true);
  return new MonsterCreator({ id, source }).render(true);
}

/** Actors sidebar: "Monster creator" (GM). */
export function registerMonsterCreatorButton() {
  Hooks.on("renderActorDirectory", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html?.[0];
      if (!game.user.isGM || !root || root.querySelector("[data-tws-moc]")) return;
      const btn = document.createElement("button");
      btn.type = "button"; btn.dataset.twsMoc = ""; btn.className = "tws-mk-newc";
      btn.innerHTML = `${CI("fa-skull")} <span>${T("title")}</span>`;
      btn.addEventListener("click", () => openMonsterCreator());
      const where = root.querySelector(".header-actions") ?? root.querySelector(".directory-header") ?? root;
      where.append(btn);
    } catch (err) { console.error("twilight-sword | monster creator button", err); }
  });
}
