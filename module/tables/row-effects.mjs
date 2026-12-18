/**
 * Row effects (system.md §11.30 #7, approved mock-up mockups/rule-tables.html v1.1): the effect lines of each row of a
 * table that makes something new: the four property tables, the GM's extra properties and the brewing mishaps.
 * A dish or potion made from a row gets its lines ("When used"); a mishap applies them to the brewer at once.
 * Stored in the row: flags.twilight-sword.fx (the converter writes the same).
 */
import { SYSTEM_ID } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { kit, fxEditor } from "../sheets/item-sheet-html.mjs";
import { newLine } from "../data/fx.mjs";
import { ruleTables } from "./rule-tables.mjs";
import * as R from "./rule-tables-math.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => esc(game.i18n.localize(k));

/** The uuids of the tables whose rows can carry effects. */
export function fxTableUuids() {
  const v = ruleTables();
  return new Set([...R.FX_SLOTS.map(id => v[id]), ...v.propExtra.map(e => e.table), ...travelUuids()].filter(Boolean));
}

/** The travel table and the region tables: their rows carry "Roll (ability)" lines (2026-12-18). */
export function travelUuids() {
  const v = ruleTables();
  return new Set([v.travel, ...(v.regions ?? [])].filter(Boolean));
}

const canEdit = table => !!table && game.user.isGM && table.canUserModify?.(game.user, "update") !== false && !table.compendium?.locked;
const linesOf = r => foundry.utils.deepClone(r.getFlag(SYSTEM_ID, "fx") ?? []);
const sorted = table => [...(table?.results?.contents ?? [])].sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0));
const rangeText = r => (r.range?.[0] === r.range?.[1] ? `${r.range?.[0]}` : `${r.range?.[0]}–${r.range?.[1]}`);
const rowText = r => String(r.description ?? "").replace(/<[^>]*>/g, "").trim() || String(r.name ?? "").trim();

export class RowEffectsApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-re-app"],
    position: { width: 540, height: 640 },
    window: { resizable: true, icon: "fa-solid fa-wand-magic-sparkles" },
    form: { handler: RowEffectsApp.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    actions: { addFx: RowEffectsApp.#onAddFx, delFx: RowEffectsApp.#onDelFx }
  };

  static open(table) {
    const id = `tws-re-${table.uuid.replaceAll(".", "-")}`;
    const app = foundry.applications.instances.get(id) ?? new RowEffectsApp({ id, table });
    return app.render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.table = options.table;
  }

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  get title() { return `${game.i18n.localize("TWS.RowEffects.title")}: ${this.table?.name ?? ""}`; }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    frame.querySelector(".window-header .window-title")?.classList.add("tws-wt");
    return frame;
  }

  /** Redraw with the table (Foundry re-renders the apps registered on a document). */
  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    if (this.table) this.table.apps[this.id] = this;
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.table) delete this.table.apps[this.id];
  }

  async _renderHTML() {
    const table = this.table;
    const editable = canEdit(table);
    const k = kit(!editable);
    const type = travelUuids().has(table?.uuid) ? "travel" : "consumable";
    const rows = sorted(table).map(r => {
      const fake = { type, system: { fx: linesOf(r) } };
      // the item editor's lines, renamed for this row
      const html = fxEditor(k, fake, { editable, spells: {} })
        .replaceAll('name="system.fx.', `name="r.${r.id}.`)
        .replaceAll('data-action="delFx"', `data-action="delFx" data-row="${r.id}"`)
        .replaceAll('data-action="addFx"', `data-action="addFx" data-row="${r.id}"`);
      return `<div class="tws-re-row"><div class="tws-re-top"><span class="tws-re-range">${esc(rangeText(r))}</span><span class="tws-re-text" data-tooltip="${esc(rowText(r))}">${esc(rowText(r)) || "—"}</span></div>${html}</div>`;
    }).join("");
    return `<div class="tws-is tws-re">${rows || `<p class="tws-is-note">${L("TWS.RowEffects.noRows")}</p>`}</div>`;
  }

  _replaceHTML(result, content) {
    const top = content.querySelector(".tws-is")?.scrollTop ?? 0;
    content.innerHTML = result;
    const el = content.querySelector(".tws-is");
    if (el) el.scrollTop = top;
  }

  async #saveRow(id, lines) {
    if (!canEdit(this.table)) return;
    await this.table.updateEmbeddedDocuments("TableResult", [{ _id: id, [`flags.${SYSTEM_ID}.fx`]: lines }]);
  }

  static async #onSubmit(event, form, formData) {
    if (!canEdit(this.table)) return;
    const sent = foundry.utils.expandObject(formData.object)?.r ?? {};
    const updates = [];
    for (const [id, byLine] of Object.entries(sent)) {
      const r = this.table.results.get(id);
      if (!r) continue;
      const lines = linesOf(r);
      for (const [i, v] of Object.entries(byLine ?? {})) if (lines[i]) Object.assign(lines[i], v);
      updates.push({ _id: id, [`flags.${SYSTEM_ID}.fx`]: lines });
    }
    if (updates.length) await this.table.updateEmbeddedDocuments("TableResult", updates);
  }

  static async #onAddFx(event, target) {
    const r = this.table?.results.get(target.dataset.row);
    if (r) await this.#saveRow(r.id, [...linesOf(r), travelUuids().has(this.table.uuid) ? newLine("travel") : newLine("consumable", { category: "food" })]);
  }

  static async #onDelFx(event, target) {
    const r = this.table?.results.get(target.dataset.row);
    if (!r) return;
    const lines = linesOf(r);
    lines.splice(Number(target.dataset.index), 1);
    await this.#saveRow(r.id, lines);
  }
}

/** The Row effects button on the title bar of a table set in a property or mishap slot (GM). */
function addButton(app) {
  try {
    const table = app.document;
    const header = app.element?.querySelector(".window-header");
    if (!header || header.querySelector(".tws-re-btn")) return;
    if (!game.user.isGM || !table || !fxTableUuids().has(table.uuid)) return;
    const label = game.i18n.localize("TWS.RowEffects.title");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "header-control icon fa-solid fa-wand-magic-sparkles tws-re-btn";
    b.dataset.tooltip = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); RowEffectsApp.open(table); });
    const menu = header.querySelector('[data-action="toggleControls"]');
    if (menu) menu.before(b); else header.append(b);
  } catch (err) { console.error(`${SYSTEM_ID} | row effects button`, err); }
}

export function registerRowEffects() {
  Hooks.on("renderRollTableSheet", app => addButton(app));
  // a table set or cleared in a slot while its sheet is open
  Hooks.on("twsRuleTables", () => {
    for (const app of foundry.applications.instances.values()) {
      if (app.document?.documentName !== "RollTable" || !app.rendered) continue;
      const has = fxTableUuids().has(app.document.uuid);
      const btn = app.element?.querySelector(".tws-re-btn");
      if (has && !btn) addButton(app);
      else if (!has && btn) btn.remove();
    }
  });
}
