/**
 * Rule tables (system.md §11.30, approved mock-up mockups/rule-tables.html v2): the world setting that says which
 * table each rule rolls on, the GM's window to set it, and the extra foraging tables and properties a GM adds.
 * Any world or compendium table; nothing is found by name.
 */
import { SYSTEM_ID } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import * as R from "./rule-tables-math.mjs";
import { SMALLFL } from "../sheets/art.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const CI = c => `<i class="fa-solid ${c}" inert></i>`;

/* ------------------------------------------------------------------ the setting */

/** The setting, cleaned. */
export function ruleTables() {
  try { return R.normalize(game.settings.get(SYSTEM_ID, "ruleTables")); } catch { return R.normalize({}); }
}

async function tableAt(uuid) {
  if (!uuid) return null;
  try { const t = await fromUuid(uuid); return t?.documentName === "RollTable" ? t : null; } catch { return null; }
}

/** The uuid set for a slot, an extra foraging table or an extra property ("" = none). */
function uuidFor(v, id) {
  if (R.SLOT_IDS.includes(id)) return v[id];
  return (v.forageExtra.find(e => e.id === id) ?? v.propExtra.find(e => e.id === id))?.table ?? "";
}

/** The table set for a slot or an extra (by id), or null. */
export const tableFor = id => tableAt(uuidFor(ruleTables(), id));

/** The region tables, in order (missing ones skipped). */
export async function regionTables() {
  const out = [];
  for (const u of ruleTables().regions) { const t = await tableAt(u); if (t) out.push(t); }
  return out;
}

/** Save the setting (GM). */
export const saveRuleTables = value => game.settings.set(SYSTEM_ID, "ruleTables", R.normalize(value));

/* ------------------------------------------------------------------ extras, for the rest of the system */

const BUILT_IN_PROPS = ["healthy", "invigorating", "spicy", "refreshing"];

/** Every ingredient property: the four built-in ones, then the extras. { id, name, colour?, potion? } */
export function properties() {
  return [...BUILT_IN_PROPS.map(id => ({ id, name: game.i18n.localize(`TWS.IngredientProperty.${id}`) })),
    ...ruleTables().propExtra.map(e => ({ id: e.id, name: e.name || game.i18n.localize("TWS.RuleTables.newProp"), colour: e.colour, potion: e.potion }))];
}
export const propertyIds = () => properties().map(p => p.id);
/** A property's name ("" for one that is gone). */
export const propertyName = id => properties().find(p => p.id === id)?.name ?? "";
/** A property's tag: the built-in colours by class, an extra's by its colour. */
export function propertyTag(id) {
  const p = properties().find(x => x.id === id);
  if (!p) return "";
  return p.colour ? `<span class="tws-cr-tag" style="background:${esc(p.colour)}">${esc(p.name)}</span>`
    : `<span class="tws-cr-tag tws-${esc(p.id)}">${esc(p.name)}</span>`;
}
/** The potion colour each extra property makes: { id: colour }. */
export const extraPotions = () => Object.fromEntries(ruleTables().propExtra.map(e => [e.id, e.potion]));

/** The extra foraging tables: { id, name, icon, ability, amount, rod }. */
export const forageExtras = () => ruleTables().forageExtra.map(e => ({ ...e, name: e.name || game.i18n.localize("TWS.RuleTables.newForage") }));

/* ------------------------------------------------------------------ blank tables */

/** Create a blank table for each empty slot and each extra with no table, in a "Rule tables" folder. Returns how many. */
export async function createBlankTables() {
  if (!game.user.isGM) return 0;
  const cur = ruleTables();
  const groupName = g => game.i18n.localize(`TWS.RuleTables.g.${g}`);
  const todo = [
    ...R.emptySlots(cur).map(s => ({ id: s.id, die: s.die,
      name: ["forage", "craft"].includes(s.group) && s.id !== "mishap" ? `${groupName(s.group)} · ${game.i18n.localize(s.label)}` : game.i18n.localize(s.label) })),
    ...cur.forageExtra.filter(e => !e.table).map(e => ({ id: e.id, die: 20, name: `${groupName("forage")} · ${e.name || game.i18n.localize("TWS.RuleTables.newForage")}` })),
    ...cur.propExtra.filter(e => !e.table).map(e => ({ id: e.id, die: R.EXTRA_PROP.die, name: `${groupName("craft")} · ${e.name || game.i18n.localize("TWS.RuleTables.newProp")}` }))
  ];
  if (!todo.length) return 0;
  const folderName = game.i18n.localize("TWS.RuleTables.title");
  const folder = game.folders.find(f => f.type === "RollTable" && f.name === folderName && !f.folder)
    ?? await Folder.create({ name: folderName, type: "RollTable" });
  const made = await RollTable.createDocuments(todo.map(x => ({
    name: x.name, formula: `1d${x.die}`, folder: folder?.id ?? null, replacement: true,
    results: R.blankRanges(x.die).map(range => ({ type: "text", name: "", description: "", range, weight: 1 }))
  })));
  const next = ruleTables();
  todo.forEach((x, i) => {
    const u = made[i]?.uuid;
    if (!u) return;
    if (R.SLOT_IDS.includes(x.id)) next[x.id] = u;
    else for (const e of [...next.forageExtra, ...next.propExtra]) if (e.id === x.id) e.table = u;
  });
  await saveRuleTables(next);
  return made.length;
}

/* ------------------------------------------------------------------ shared window bits */

/** Redraw without jumping back to the top: the list scrolls inside .tws-is. */
function keepScroll(content, redraw) {
  const top = content.querySelector(".tws-is")?.scrollTop ?? 0;
  redraw();
  const el = content.querySelector(".tws-is");
  if (el) el.scrollTop = top;
}

const frameTitle = (frame, title) => {
  const t = frame.querySelector(".window-header .window-title");
  if (!t) return;
  t.classList.add("tws-wt");
  t.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
  t.querySelector(".tws-wt-text").textContent = title;
};

/** Accept a dropped RollTable on an element: calls set(uuid). */
function dropTable(el, set) {
  el.addEventListener("dragover", ev => { ev.preventDefault(); el.classList.add("tws-rt-over"); });
  el.addEventListener("dragleave", () => el.classList.remove("tws-rt-over"));
  el.addEventListener("drop", ev => {
    ev.preventDefault();
    el.classList.remove("tws-rt-over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    if (data?.type !== "RollTable" || !data.uuid) return ui.notifications.warn("TWS.RuleTables.onlyTables", { localize: true });
    set(data.uuid);
  });
}

const worldTables = () => (game.tables?.contents ?? []).map(t => ({ uuid: t.uuid, name: t.name })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
const tableOpts = (list, skip = [], ph = "TWS.RuleTables.pick") => `<option value="">${L(ph)}</option>`
  + list.filter(p => !skip.includes(p.uuid)).map(p => `<option value="${esc(p.uuid)}">${esc(p.name)}</option>`).join("");
const srcOf = u => L(String(u).startsWith("Compendium.") ? "TWS.RuleTables.pack" : "TWS.RuleTables.world");
/** The table slot: its name, or a picker when none is set. */
const slotHTML = (key, u, t, list, label) => t
  ? `<div class="tws-rt-slot" data-drop="${esc(key)}">${CI("fa-table-list")}<span>${esc(t.name)}</span><small>${srcOf(u)}</small></div>`
  : `<div class="tws-rt-slot tws-rt-empty" data-drop="${esc(key)}"><select data-slot="${esc(key)}" aria-label="${esc(label)}">${tableOpts(list)}</select></div>`;
/** A table as the pure status check sees it. */
const summary = t => (t ? { formula: t.formula, ranges: t.results.contents.map(r => r.range) } : null);

/* ------------------------------------------------------------------ the Rule tables window */

export class RuleTablesApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "tws-rule-tables",
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-rt-app"],
    position: { width: 600, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-table-list", title: "TWS.RuleTables.title" },
    actions: {
      rtOpen: RuleTablesApp.#onOpen, rtClear: RuleTablesApp.#onClear, rtBlank: RuleTablesApp.#onBlank,
      rtEdit: RuleTablesApp.#onEdit, rtAddForage: RuleTablesApp.#onAddForage, rtAddProp: RuleTablesApp.#onAddProp
    }
  };

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    frameTitle(frame, this.title);
    return frame;
  }

  /** Every table the slots point at, looked up once per render. */
  async _prepareContext() {
    const v = ruleTables();
    const tables = {};
    const all = [...R.SLOT_IDS.map(id => v[id]), ...v.regions, ...v.forageExtra.map(e => e.table), ...v.propExtra.map(e => e.table)];
    for (const u of all) if (u && !(u in tables)) tables[u] = await tableAt(u);
    return { v, tables, pick: worldTables() };
  }

  async _renderHTML(ctx) {
    const { v, tables, pick } = ctx;
    const btns = (key, u, edit = false) => (edit ? `<button type="button" data-action="rtEdit" data-id="${esc(key)}" aria-label="${L("TWS.RuleTables.edit")}" data-tooltip="${L("TWS.RuleTables.edit")}">${CI("fa-pen")}</button>` : "")
      + (u ? `<button type="button" data-action="rtOpen" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.open")}" data-tooltip="${L("TWS.RuleTables.open")}">${CI("fa-eye")}</button>`
        + `<button type="button" data-action="rtClear" data-slot="${esc(key)}" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.clear")}" data-tooltip="${L("TWS.RuleTables.clear")}">${CI("fa-xmark")}</button>` : "");
    const status = (key, u, t, slot, edit = false) => {
      const st = R.statusOf(summary(t), slot);
      const b = btns(key, t ? u : (u ? u : ""), edit);
      switch (st.state) {
        case "none": return `<div class="tws-rt-st tws-bad">${CI("fa-circle-xmark")}<span>${L(u ? "TWS.RuleTables.lost" : "TWS.RuleTables.none")}</span>${b}</div>`;
        case "gap": return `<div class="tws-rt-st tws-warn">${CI("fa-triangle-exclamation")}<span>${F("TWS.RuleTables.gap", { r: st.a === st.b ? st.a : `${st.a}–${st.b}` })}</span>${b}</div>`;
        case "other": return `<div class="tws-rt-st tws-warn">${CI("fa-triangle-exclamation")}<span>${F("TWS.RuleTables.otherDie", { a: st.a, b: st.b })}</span>${b}</div>`;
        case "stops": return `<div class="tws-rt-st tws-warn">${CI("fa-triangle-exclamation")}<span>${F("TWS.RuleTables.stopsAt", { a: st.a, b: st.b })}</span>${b}</div>`;
        default: return `<div class="tws-rt-st tws-ok">${CI("fa-check")}<span>${F("TWS.RuleTables.rows", { n: t.results.size })}</span>${b}</div>`;
      }
    };
    const rolls = d => F("TWS.RuleTables.rolls", { d: `D${d}` });
    const row = s => {
      const u = v[s.id], t = u ? tables[u] : null;
      return `<div class="tws-rt-row">${CI(s.icon)}<div class="tws-rt-role"><b>${L(s.label)}</b><small>${rolls(s.die)}</small></div>`
        + `${slotHTML(s.id, u, t, pick, game.i18n.localize(s.label))}${status(s.id, u, t, s)}</div>`;
    };
    const ab = k => L(`TWS.Ability.${k}.abbr`);
    const forageRow = e => {
      const t = e.table ? tables[e.table] : null, name = e.name || game.i18n.localize("TWS.RuleTables.newForage");
      const sub = `${ab(e.ability)} · ${esc(e.amount.toUpperCase())}${t ? ` · ${rolls(R.dieLabel(t.formula).replace(/^D/, ""))}` : ""}`;
      return `<div class="tws-rt-row tws-rt-extra">${CI(e.icon)}<div class="tws-rt-role"><b>${esc(name)}</b><small>${sub}</small></div>`
        + `${slotHTML(e.id, e.table, t, pick, name)}${status(e.id, e.table, t, R.EXTRA_FORAGE, true)}</div>`;
    };
    const propRow = e => {
      const t = e.table ? tables[e.table] : null, name = e.name || game.i18n.localize("TWS.RuleTables.newProp");
      return `<div class="tws-rt-row tws-rt-extra"><span class="tws-rt-sw" style="background:${esc(e.colour)}"></span><div class="tws-rt-role"><b>${esc(name)}</b><small>${rolls(R.EXTRA_PROP.die)}</small></div>`
        + `${slotHTML(e.id, e.table, t, pick, name)}${status(e.id, e.table, t, R.EXTRA_PROP, true)}</div>`;
    };
    const addRow = (action, key) => `<div class="tws-rt-row"><span></span><button type="button" class="tws-is-add tws-rt-addrow" data-action="${action}">${CI("fa-plus")}${L(key)}</button></div>`;
    const regions = () => {
      const chips = v.regions.map(u => {
        const t = tables[u];
        const name = t ? esc(t.name) : `<i>${L("TWS.RuleTables.lost")}</i>`;
        return `<span class="tws-rt-chip">${CI("fa-table-list")}${name}<button type="button" data-action="rtClear" data-slot="regions" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.clear")}">${CI("fa-xmark")}</button></span>`;
      }).join("");
      const add = `<span class="tws-rt-chip tws-rt-add" data-drop="regions">${CI("fa-plus")}<select data-slot="regions" aria-label="${L("TWS.RuleTables.regions")}">${tableOpts(pick, v.regions, "TWS.RuleTables.addRegion")}</select></span>`;
      return `<div class="tws-rt-row">${CI("fa-map")}<div class="tws-rt-role"><b>${L("TWS.RuleTables.regions")}</b><small>${rolls(R.REGION_DIE)}</small></div><span></span><span></span></div>`
        + `<div class="tws-rt-row"><span></span><div class="tws-rt-chips">${chips}${add}</div></div>`;
    };
    const secs = R.GROUPS.map(g => {
      let inner = R.SLOTS.filter(s => s.group === g).map(row).join("");
      if (g === "travel") inner += regions();
      if (g === "forage") inner += v.forageExtra.map(forageRow).join("") + addRow("rtAddForage", "TWS.RuleTables.addForage");
      if (g === "craft") {
        // extra properties sit with the four built-in ones, before the mishaps
        const rows = R.SLOTS.filter(s => s.group === g);
        inner = rows.filter(s => s.id !== "mishap").map(row).join("") + v.propExtra.map(propRow).join("") + addRow("rtAddProp", "TWS.RuleTables.addProp")
          + rows.filter(s => s.id === "mishap").map(row).join("");
      }
      return `<section class="tws-is-sec"><h3 class="tws-is-h">${L(`TWS.RuleTables.g.${g}`)}</h3>${inner}</section>`;
    }).join("");
    const n = R.emptySlots(v).length + v.forageExtra.filter(e => !e.table).length + v.propExtra.filter(e => !e.table).length;
    const foot = n ? `<div class="tws-rt-foot"><button type="button" class="tws-is-add" data-action="rtBlank">${CI("fa-table-cells")}${n === 1 ? L("TWS.RuleTables.blank1") : F("TWS.RuleTables.blank", { n })}</button></div>` : "";
    return `<div class="tws-is tws-rt">${secs}${foot}</div>`;
  }

  _replaceHTML(result, content) { keepScroll(content, () => { content.innerHTML = result; }); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    el.querySelectorAll("select[data-slot]").forEach(s => s.addEventListener("change", ev => {
      const u = ev.currentTarget.value;
      if (u) setTableOf(ev.currentTarget.dataset.slot, u);
    }));
    el.querySelectorAll("[data-drop]").forEach(d => dropTable(d, u => setTableOf(d.dataset.drop, u)));
  }

  static async #onOpen(ev, el) { const t = await tableAt(el.dataset.uuid); t?.sheet?.render(true); }

  static async #onClear(ev, el) {
    if (!game.user.isGM) return;
    const v = ruleTables();
    const slot = el.dataset.slot;
    if (slot === "regions") v.regions = v.regions.filter(u => u !== el.dataset.uuid);
    else if (R.SLOT_IDS.includes(slot)) v[slot] = "";
    else for (const e of [...v.forageExtra, ...v.propExtra]) if (e.id === slot) e.table = "";
    await saveRuleTables(v);
  }

  static async #onBlank() { await createBlankTables(); }

  static #onEdit(ev, el) { ExtraEditor.open(el.dataset.id); }

  static async #onAddForage() { await addExtra("forageExtra"); }
  static async #onAddProp() { await addExtra("propExtra"); }
}

/** Set the table of a slot, an extra (by id), or add a region table. */
async function setTableOf(key, uuid) {
  if (!game.user.isGM) return;
  const v = ruleTables();
  if (key === "regions") v.regions = [...v.regions, uuid];
  else if (R.SLOT_IDS.includes(key)) v[key] = uuid;
  else {
    const e = [...v.forageExtra, ...v.propExtra].find(x => x.id === key);
    if (!e) return;
    e.table = uuid;
  }
  await saveRuleTables(v);
}

/** Add an extra foraging table or property and open its editor. */
async function addExtra(list) {
  if (!game.user.isGM) return;
  const v = ruleTables();
  const id = `x${foundry.utils.randomID(10)}`;
  const name = game.i18n.localize(list === "forageExtra" ? "TWS.RuleTables.newForage" : "TWS.RuleTables.newProp");
  v[list] = [...v[list], list === "forageExtra" ? R.cleanForage({ id, name }) : R.cleanProp({ id, name, colour: R.PROP_COLOURS[v.propExtra.length % R.PROP_COLOURS.length] })];
  await saveRuleTables(v);
  ExtraEditor.open(id);
}

/* ------------------------------------------------------------------ the editor of one extra */

export class ExtraEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-rt-app", "tws-rt-edapp"],
    position: { width: 380, height: "auto" },
    window: { resizable: false, icon: "fa-solid fa-pen" },
    actions: { edIcon: ExtraEditor.#onIcon, edColour: ExtraEditor.#onColour, edDel: ExtraEditor.#onDel, edOpen: ExtraEditor.#onOpen, edClear: ExtraEditor.#onClear }
  };

  static open(id) {
    const key = `tws-rt-ed-${id}`;
    const app = foundry.applications.instances.get(key) ?? new ExtraEditor({ id: key, extraId: id });
    return app.render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.extraId = options.extraId;
  }

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  /** { list: "forageExtra" | "propExtra", e } or null. */
  get found() {
    const v = ruleTables();
    for (const list of ["forageExtra", "propExtra"]) { const e = v[list].find(x => x.id === this.extraId); if (e) return { list, e }; }
    return null;
  }

  get title() {
    const f = this.found;
    if (!f) return game.i18n.localize("TWS.RuleTables.title");
    return `${game.i18n.localize(f.list === "forageExtra" ? "TWS.RuleTables.forageT" : "TWS.RuleTables.propT")}: ${f.e.name}`;
  }

  /** A plain centred title (the name changes while the window is open). */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    frame.querySelector(".window-header .window-title")?.classList.add("tws-wt");
    return frame;
  }

  async _prepareContext() {
    const f = this.found;
    return { f, table: f ? await tableAt(f.e.table) : null, pick: worldTables() };
  }

  async _renderHTML({ f, table, pick }) {
    if (!f) return `<div class="tws-is"><p class="tws-is-note">${L("TWS.RuleTables.lost")}</p></div>`;
    const e = f.e;
    const mini = (label, inner, cls = "") => `<label class="tws-is-mini${cls}"><span>${L(label)}</span>${inner}</label>`;
    const field = (label, inner) => `<div class="tws-rt-f"><span>${L(label)}</span>${inner}</div>`;
    const tableField = field("TWS.RuleTables.table", table
      ? `<div class="tws-rt-slot" data-drop="1">${CI("fa-table-list")}<span>${esc(table.name)}</span><small>${srcOf(e.table)}</small>`
        + `<span class="tws-rt-st"><button type="button" data-action="edOpen" aria-label="${L("TWS.RuleTables.open")}">${CI("fa-eye")}</button><button type="button" data-action="edClear" aria-label="${L("TWS.RuleTables.clear")}">${CI("fa-xmark")}</button></span></div>`
      : `<div class="tws-rt-slot tws-rt-empty" data-drop="1"><select data-ed="table" aria-label="${L("TWS.RuleTables.table")}">${tableOpts(pick)}</select></div>`);
    const name = mini("TWS.RuleTables.name", `<input type="text" data-ed="name" value="${esc(e.name)}">`, " tws-is-grow");
    const del = `<div class="tws-rt-edbtns"><button type="button" class="tws-is-add tws-rt-del" data-action="edDel">${CI("fa-trash")}${L("TWS.RuleTables.del")}</button></div>`;
    let body;
    if (f.list === "forageExtra") {
      const icons = `<div class="tws-rt-icons" role="group" aria-label="${L("TWS.RuleTables.icon")}">${R.FORAGE_ICONS.map(c => `<button type="button" data-action="edIcon" data-v="${c}" aria-pressed="${c === e.icon}" aria-label="${c.replace(/^fa-/, "")}">${CI(c)}</button>`).join("")}</div>`;
      const ab = `<select data-ed="ability">${R.ABILITY_IDS.map(k => `<option value="${k}"${k === e.ability ? " selected" : ""}>${L(`TWS.Ability.${k}.long`)}</option>`).join("")}</select>`;
      body = name + field("TWS.RuleTables.icon", icons)
        + `<div class="tws-is-inline">${mini("TWS.RuleTables.ability", ab, " tws-is-sm tws-rt-ab")}${mini("TWS.RuleTables.amount", `<input type="text" data-ed="amount" value="${esc(e.amount.toUpperCase())}">`, " tws-is-xs")}</div>`
        + `<label class="tws-is-tick"><input type="checkbox" data-ed="rod"${e.rod ? " checked" : ""}>${L("TWS.RuleTables.rod")}</label>` + tableField + del;
    } else {
      const sws = `<div class="tws-rt-sws" role="group" aria-label="${L("TWS.RuleTables.colour")}">${R.PROP_COLOURS.map((c, i) => `<button type="button" data-action="edColour" data-v="${c}" aria-pressed="${c === e.colour}" style="background:${c}" aria-label="${L("TWS.RuleTables.colour")} ${i + 1}">${c === e.colour ? CI("fa-check") : ""}</button>`).join("")}</div>`;
      const pot = `<select data-ed="potion">${R.POTIONS.map(c => `<option value="${c}"${c === e.potion ? " selected" : ""}>${L(`TWS.RuleTables.potions.${c}`)}</option>`).join("")}</select>`;
      body = name + field("TWS.RuleTables.colour", `${sws}<span class="tws-cr-tag" style="background:${esc(e.colour)}">${esc(e.name || game.i18n.localize("TWS.RuleTables.newProp"))}</span>`)
        + `<div class="tws-is-inline">${mini("TWS.RuleTables.potion", pot, " tws-is-sm")}</div>` + tableField + del;
    }
    return `<div class="tws-is tws-rt"><div class="tws-rt-ed">${body}</div></div>`;
  }

  _replaceHTML(result, content) { keepScroll(content, () => { content.innerHTML = result; }); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    const wt = el.querySelector(".window-header .window-title");
    if (wt) wt.textContent = this.title;
    el.querySelectorAll("[data-ed]").forEach(i => i.addEventListener("change", ev => {
      const t = ev.currentTarget, k = t.dataset.ed;
      const v = k === "rod" ? t.checked : t.value;
      if (k === "table" && !v) return;
      this.#patch({ [k]: v });
    }));
    el.querySelectorAll("[data-drop]").forEach(d => dropTable(d, u => this.#patch({ table: u })));
  }

  async #patch(change) {
    if (!game.user.isGM) return;
    const v = ruleTables();
    const f = this.found;
    if (!f) return;
    Object.assign(v[f.list].find(x => x.id === this.extraId), change);
    await saveRuleTables(v);
  }

  static #onIcon(ev, el) { return this.#patch({ icon: el.dataset.v }); }
  static #onColour(ev, el) { return this.#patch({ colour: el.dataset.v }); }
  static async #onOpen() { const f = this.found; (await tableAt(f?.e.table))?.sheet?.render(true); }
  static #onClear() { return this.#patch({ table: "" }); }

  static async #onDel() {
    if (!game.user.isGM) return;
    const f = this.found;
    if (!f) return this.close();
    const v = ruleTables();
    v[f.list] = v[f.list].filter(x => x.id !== this.extraId);
    await this.close();
    await saveRuleTables(v);
  }
}

/* ------------------------------------------------------------------ registration */

/** Redraw the open windows (setting change, a table edited, created or deleted). */
function refresh() {
  for (const app of foundry.applications.instances.values()) {
    if (app.rendered && (app instanceof RuleTablesApp || app instanceof ExtraEditor)) {
      if (app instanceof ExtraEditor && !app.found) { app.close(); continue; }
      app.render();
    }
  }
}

export function registerRuleTables() {
  game.settings.register(SYSTEM_ID, "ruleTables", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => {
      refresh();
      try { Hooks.callAll("twsRuleTables"); } catch (err) { console.error(`${SYSTEM_ID} | rule tables`, err); }
    }
  });
  game.settings.registerMenu(SYSTEM_ID, "ruleTablesMenu", {
    name: "TWS.RuleTables.title", label: "TWS.RuleTables.open", hint: "TWS.RuleTables.hint",
    icon: "fa-solid fa-table-list", type: RuleTablesApp, restricted: true
  });
  for (const h of ["createRollTable", "updateRollTable", "deleteRollTable", "createTableResult", "updateTableResult", "deleteTableResult"]) Hooks.on(h, refresh);
}
