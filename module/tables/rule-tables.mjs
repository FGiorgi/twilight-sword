/**
 * Rule tables (system.md §11.30, approved mock-up mockups/rule-tables.html v1.1): the world setting that says which
 * table each rule rolls on, and the GM's window to set it. Any world or compendium table; nothing is found by name.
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

/** The setting, cleaned. */
export function ruleTables() {
  try { return R.normalize(game.settings.get(SYSTEM_ID, "ruleTables")); } catch { return R.normalize({}); }
}

async function tableAt(uuid) {
  if (!uuid) return null;
  try { const t = await fromUuid(uuid); return t?.documentName === "RollTable" ? t : null; } catch { return null; }
}

/** The table set for a slot (a SLOTS id), or null. */
export const tableFor = id => tableAt(ruleTables()[id]);

/** The region tables, in order (missing ones skipped). */
export async function regionTables() {
  const out = [];
  for (const u of ruleTables().regions) { const t = await tableAt(u); if (t) out.push(t); }
  return out;
}

/** Save the setting (GM). */
export const saveRuleTables = value => game.settings.set(SYSTEM_ID, "ruleTables", R.normalize(value));

/** Create a blank table for each empty slot, in a "Rule tables" folder, and set the slots. Returns how many. */
export async function createBlankTables() {
  if (!game.user.isGM) return 0;
  const cur = ruleTables();
  const empty = R.emptySlots(cur);
  if (!empty.length) return 0;
  const folderName = game.i18n.localize("TWS.RuleTables.title");
  const folder = game.folders.find(f => f.type === "RollTable" && f.name === folderName && !f.folder)
    ?? await Folder.create({ name: folderName, type: "RollTable" });
  const groupName = g => game.i18n.localize(`TWS.RuleTables.g.${g}`);
  const data = empty.map(s => ({
    name: ["forage", "craft"].includes(s.group) && s.id !== "mishap" ? `${groupName(s.group)} · ${game.i18n.localize(s.label)}` : game.i18n.localize(s.label),
    formula: `1d${s.die}`, folder: folder?.id ?? null, replacement: true,
    results: R.blankRanges(s.die).map(range => ({ type: "text", name: "", description: "", range, weight: 1 }))
  }));
  const made = await RollTable.createDocuments(data);
  const next = { ...cur };
  empty.forEach((s, i) => { if (made[i]) next[s.id] = made[i].uuid; });
  await saveRuleTables(next);
  return made.length;
}

/* ------------------------------------------------------------------ the window */

export class RuleTablesApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "tws-rule-tables",
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-rt-app"],
    position: { width: 600, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-table-list", title: "TWS.RuleTables.title" },
    actions: { rtOpen: RuleTablesApp.#onOpen, rtClear: RuleTablesApp.#onClear, rtBlank: RuleTablesApp.#onBlank }
  };

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  /** Title with the same flourishes as the sheets. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const title = frame.querySelector(".window-header .window-title");
    if (title) {
      title.classList.add("tws-wt");
      title.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
      title.querySelector(".tws-wt-text").textContent = this.title;
    }
    return frame;
  }

  /** Every table the slots point at, looked up once per render. */
  async _prepareContext() {
    const v = ruleTables();
    const tables = {};
    for (const u of [...R.SLOT_IDS.map(id => v[id]), ...v.regions]) if (u && !(u in tables)) tables[u] = await tableAt(u);
    const pick = (game.tables?.contents ?? []).map(t => ({ uuid: t.uuid, name: t.name })).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    return { v, tables, pick };
  }

  async _renderHTML(ctx) {
    const { v, tables, pick } = ctx;
    const opts = (skip, ph = "TWS.RuleTables.pick") => `<option value="">${L(ph)}</option>`
      + pick.filter(p => !skip.includes(p.uuid)).map(p => `<option value="${esc(p.uuid)}">${esc(p.name)}</option>`).join("");
    const src = u => L(String(u).startsWith("Compendium.") ? "TWS.RuleTables.pack" : "TWS.RuleTables.world");
    const btns = (slot, u) => `<button type="button" data-action="rtOpen" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.open")}" data-tooltip="${L("TWS.RuleTables.open")}">${CI("fa-eye")}</button>`
      + `<button type="button" data-action="rtClear" data-slot="${esc(slot)}" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.clear")}" data-tooltip="${L("TWS.RuleTables.clear")}">${CI("fa-xmark")}</button>`;

    const row = s => {
      const u = v[s.id], t = u ? tables[u] : null;
      const st = R.statusOf(t, s.die);
      const slot = t
        ? `<div class="tws-rt-slot" data-drop="${s.id}">${CI("fa-table-list")}<span>${esc(t.name)}</span><small>${src(u)}</small></div>`
        : `<div class="tws-rt-slot tws-rt-empty" data-drop="${s.id}"><select data-slot="${s.id}" aria-label="${L(s.label)}">${opts([])}</select></div>`;
      const stat = st === "none"
        ? `<div class="tws-rt-st tws-bad">${CI("fa-circle-xmark")}<span>${L(u ? "TWS.RuleTables.lost" : "TWS.RuleTables.none")}</span>${u ? btns(s.id, "") : ""}</div>`
        : st === "warn"
          ? `<div class="tws-rt-st tws-warn">${CI("fa-triangle-exclamation")}<span>${F("TWS.RuleTables.otherDie", { a: R.dieLabel(t.formula), b: `D${s.die}` })}</span>${btns(s.id, u)}</div>`
          : `<div class="tws-rt-st tws-ok">${CI("fa-check")}<span>${F("TWS.RuleTables.rows", { n: t.results.size })}</span>${btns(s.id, u)}</div>`;
      return `<div class="tws-rt-row">${CI(s.icon)}<div class="tws-rt-role"><b>${L(s.label)}</b><small>${F("TWS.RuleTables.rolls", { d: `D${s.die}` })}</small></div>${slot}${stat}</div>`;
    };

    const regions = () => {
      const chips = v.regions.map(u => {
        const t = tables[u];
        const name = t ? esc(t.name) : `<i>${L("TWS.RuleTables.lost")}</i>`;
        return `<span class="tws-rt-chip">${CI("fa-table-list")}${name}<button type="button" data-action="rtClear" data-slot="regions" data-uuid="${esc(u)}" aria-label="${L("TWS.RuleTables.clear")}">${CI("fa-xmark")}</button></span>`;
      }).join("");
      const add = `<span class="tws-rt-chip tws-rt-add" data-drop="regions">${CI("fa-plus")}<select data-slot="regions" aria-label="${L("TWS.RuleTables.regions")}">${opts(v.regions, "TWS.RuleTables.addRegion")}</select></span>`;
      return `<div class="tws-rt-row">${CI("fa-map")}<div class="tws-rt-role"><b>${L("TWS.RuleTables.regions")}</b><small>${F("TWS.RuleTables.rolls", { d: `D${R.REGION_DIE}` })}</small></div><span></span><span></span></div>`
        + `<div class="tws-rt-row"><span></span><div class="tws-rt-chips">${chips}${add}</div></div>`;
    };

    const secs = R.GROUPS.map(g => {
      const inner = R.SLOTS.filter(s => s.group === g).map(row).join("") + (g === "travel" ? regions() : "");
      return `<section class="tws-is-sec"><h3 class="tws-is-h">${L(`TWS.RuleTables.g.${g}`)}</h3>${inner}</section>`;
    }).join("");
    const n = R.emptySlots(v).length;
    const foot = n ? `<div class="tws-rt-foot"><button type="button" class="tws-is-add" data-action="rtBlank">${CI("fa-table-cells")}${n === 1 ? L("TWS.RuleTables.blank1") : F("TWS.RuleTables.blank", { n })}</button></div>` : "";
    return `<div class="tws-is tws-rt">${secs}${foot}</div>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    el.querySelectorAll("select[data-slot]").forEach(s => s.addEventListener("change", ev => {
      const u = ev.currentTarget.value;
      if (u) this.#set(ev.currentTarget.dataset.slot, u);
    }));
    el.querySelectorAll("[data-drop]").forEach(d => {
      d.addEventListener("dragover", ev => { ev.preventDefault(); d.classList.add("tws-rt-over"); });
      d.addEventListener("dragleave", () => d.classList.remove("tws-rt-over"));
      d.addEventListener("drop", ev => {
        ev.preventDefault();
        d.classList.remove("tws-rt-over");
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        if (data?.type !== "RollTable" || !data.uuid) return ui.notifications.warn("TWS.RuleTables.onlyTables", { localize: true });
        this.#set(d.dataset.drop, data.uuid);
      });
    });
  }

  async #set(slot, uuid) {
    if (!game.user.isGM) return;
    const v = ruleTables();
    if (slot === "regions") v.regions = [...v.regions, uuid];
    else if (R.SLOT_IDS.includes(slot)) v[slot] = uuid;
    else return;
    await saveRuleTables(v);
  }

  static async #onOpen(ev, el) { const t = await tableAt(el.dataset.uuid); t?.sheet?.render(true); }

  static async #onClear(ev, el) {
    if (!game.user.isGM) return;
    const v = ruleTables();
    const slot = el.dataset.slot;
    if (slot === "regions") v.regions = v.regions.filter(u => u !== el.dataset.uuid);
    else if (R.SLOT_IDS.includes(slot)) v[slot] = "";
    await saveRuleTables(v);
  }

  static async #onBlank() { await createBlankTables(); }
}

/** Redraw the open window (setting change, a table edited, created or deleted). */
function refresh() {
  const app = foundry.applications.instances.get("tws-rule-tables");
  if (app?.rendered) app.render();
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
  for (const h of ["createRollTable", "updateRollTable", "deleteRollTable", "createTableResult", "deleteTableResult"]) Hooks.on(h, refresh);
}
