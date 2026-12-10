/**
 * Effects of one Monster action (approved mock-up mockups/combat.html v4, batch E 2026-12-10): the same effect editor
 * as the item sheets, in a small window. The lines live in the action row (system.actions[i].fx / specials[i].fx).
 */
import { themeClasses } from "../theme.mjs";
import { kit, fxEditor } from "./item-sheet-html.mjs";
import { newLine } from "../data/fx.mjs";

const { ApplicationV2 } = foundry.applications.api;

export class ActionFxEditor extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-afx"],
    position: { width: 520, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-wand-magic-sparkles" },
    form: { handler: ActionFxEditor.#onSubmit, submitOnChange: true, closeOnSubmit: false },
    actions: { addFx: ActionFxEditor.#onAddFx, delFx: ActionFxEditor.#onDelFx }
  };

  /** Open (or bring forward) the editor for one row. */
  static open(actor, list, index) {
    const id = `tws-afx-${actor.uuid.replaceAll(".", "-")}-${list}-${index}`;
    const open = foundry.applications.instances.get(id);
    if (open) return open.render({ force: true });
    return new ActionFxEditor({ id, actor, list, index }).render({ force: true });
  }

  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.list = options.list === "specials" ? "specials" : "actions";
    this.index = Math.trunc(Number(options.index) || 0);
  }

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  get row() { return this.actor?.system?.[this.list]?.[this.index] ?? null; }

  get title() {
    const name = this.row?.name || game.i18n.localize("TWS.Monster.name");
    return `${name} · ${game.i18n.localize("TWS.Monster.effects")}`;
  }

  /** Redraw with the actor (Foundry re-renders the apps registered on a document). */
  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    if (this.actor) this.actor.apps[this.id] = this;
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.actor) delete this.actor.apps[this.id];
  }

  async _renderHTML() {
    const row = this.row;
    if (!row) return `<div class="tws-is"><p class="tws-is-note">${foundry.utils.escapeHTML(game.i18n.localize("TWS.Monster.noActions"))}</p></div>`;
    const editable = !!this.actor?.isOwner;
    const fake = { type: "action", system: { fx: row.fx ?? [] } };
    return `<div class="tws-is">${fxEditor(kit(!editable), fake, { editable, spells: {} })}</div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
  }

  /** The rows as stored, with this row's lines replaced. */
  async #saveLines(lines) {
    const rows = foundry.utils.deepClone(this.actor._source.system[this.list] ?? []);
    if (!rows[this.index]) return;
    rows[this.index].fx = lines;
    await this.actor.update({ [`system.${this.list}`]: rows });
  }

  static async #onSubmit(event, form, formData) {
    if (!this.actor?.isOwner) return;
    const sent = foundry.utils.expandObject(formData.object)?.system?.fx ?? {};
    const lines = foundry.utils.deepClone(this.actor._source.system[this.list]?.[this.index]?.fx ?? []);
    for (const [i, v] of Object.entries(sent)) if (lines[i]) Object.assign(lines[i], v);
    await this.#saveLines(lines);
  }

  static async #onAddFx() {
    if (!this.actor?.isOwner) return;
    const lines = [...(this.actor._source.system[this.list]?.[this.index]?.fx ?? []), newLine("action")];
    await this.#saveLines(lines);
  }

  static async #onDelFx(event, target) {
    if (!this.actor?.isOwner) return;
    const lines = [...(this.actor._source.system[this.list]?.[this.index]?.fx ?? [])];
    lines.splice(Number(target.dataset.index), 1);
    await this.#saveLines(lines);
  }
}
