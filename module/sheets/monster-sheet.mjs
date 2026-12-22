/**
 * Monster sheet (approved mock-up mockups/monster.html v3.1, batch D 2026-12-06). The HTML is built in
 * monster-sheet-html.mjs; this class handles the form, the lock (edit mode), the Turn buttons and the feats.
 */
import { SYSTEM_ID } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "./art.mjs";
import { monsterSheetHTML } from "./monster-sheet-html.mjs";
import * as Turn from "../monster/turn.mjs";
import { ActionFxEditor } from "./action-fx.mjs";
import { openMonsterCreator } from "../creator/monster-creator.mjs";
import { newLine } from "../data/fx.mjs";
import { lootChips } from "../parts/parts.mjs";
import { effectsView, effectsTabHTML, statusRowHTML, fillRibbons, ribbonNav, FX_ACTIONS } from "./effects-tab.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const newAction = (list, n) => ({ id: foundry.utils.randomID(), ...(list === "actions" ? { num: n } : {}), name: "", toHit: 0, damage: "",
  kind: "normal", element: "monster", effect: "", stamina: list === "specials" ? 1 : 0 });

export class MonsterSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-ms"],
    position: { width: 540, height: 780 },
    window: { resizable: true, icon: "fa-solid fa-dragon" },
    form: { submitOnChange: true },
    actions: {
      toggleEdit: MonsterSheet.#onToggleEdit,
      createVariant: MonsterSheet.#onCreateVariant,
      delLoot: MonsterSheet.#onDelLoot,
      adjust: MonsterSheet.#onAdjust,
      act: MonsterSheet.#onAct,
      randomAction: MonsterSheet.#onRandom,
      useAction: MonsterSheet.#onUseAction,
      useSpecial: MonsterSheet.#onUseSpecial,
      initiative: MonsterSheet.#onInitiative,
      stopRotation: MonsterSheet.#onStopRotation,
      addAction: MonsterSheet.#onAddAction,
      addSpecial: MonsterSheet.#onAddSpecial,
      delAction: MonsterSheet.#onDelAction,
      editFx: MonsterSheet.#onEditFx,
      addFeat: MonsterSheet.#onAddFeat,
      editItem: MonsterSheet.#onEditItem,
      deleteItem: MonsterSheet.#onDeleteItem,
      reaction: MonsterSheet.#onReaction,
      ...FX_ACTIONS
    }
  };

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/actor/monster.hbs`, scrollable: [".tws-ms-body"] }
  };

  editing = false;
  /** Side ribbon shown: the sheet ("monster") or "effects" (approved mock-up actor-effects v2). */
  section = "monster";

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  /** Title with the flourishes, and the lock (edit mode) like the Champion sheet. */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const header = frame.querySelector(".window-header");
    const title = header?.querySelector(".window-title");
    if (title) {
      title.classList.add("tws-wt");
      title.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
      title.querySelector(".tws-wt-text").textContent = this.title;
    }
    if (header && this.isEditable) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "header-control icon fa-solid fa-lock tws-edit-toggle";
      btn.dataset.action = "toggleEdit";
      header.querySelector(".window-title")?.after(btn);
    }
    if (header && game.user.isGM) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "header-control icon fa-solid fa-code-branch";
      btn.dataset.action = "createVariant";
      btn.dataset.tooltip = game.i18n.localize("TWS.Moc.createVariant");
      btn.setAttribute("aria-label", btn.dataset.tooltip);
      header.querySelector(".window-title")?.after(btn);
    }
    frame.append(ribbonNav());
    return frame;
  }

  close(options = {}) { return super.close({ ...options, animate: false }); }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const enrich = t => foundry.applications.ux.TextEditor.implementation.enrichHTML(t ?? "", { secrets: actor.isOwner, relativeTo: actor });
    const feats = [];
    for (const i of actor.items.filter(x => x.type === "feat").sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name))) {
      feats.push({ id: i.id, name: i.name, img: i.img, html: await enrich(i.system.description), fx: i.system.fx ?? [] });
    }
    context.html = monsterSheetHTML(actor, {
      editing: this.editing && this.isEditable, owner: this.isEditable, gm: game.user.isGM,
      rotation: Turn.getRotation(actor), group: Turn.groupSize(actor), feats,
      after: this.editing && this.isEditable && this.section !== "effects" ? await this.#afterContext() : null,
      fxHTML: this.section === "effects" ? effectsTabHTML(effectsView(actor, { statuses: false }), { owner: this.isEditable }) : "",
      statusHTML: statusRowHTML(actor, { owner: this.isEditable })
    });
    return context;
  }

  /** The After the fight section: loot chips, the Monsters this one can be a body part of. */
  async #afterContext() {
    const actor = this.actor, f = k => actor.getFlag(SYSTEM_ID, k);
    const mains = new Map();
    for (const a of game.actors) if (a.type === "monster" && a !== actor && !a.getFlag(SYSTEM_ID, "partOf")) mains.set(a.name, a.name);
    return { loot: await lootChips(f("loot") ?? []), noParts: !!f("noParts"), partOf: f("partOf") ?? "",
      mains: [...mains].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name)) };
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // old name + text feats become Feat items (tokens included)
    if (this.actor.system.feats?.length && this.actor.isOwner) Turn.migrateMonsterFeats(this.actor).catch(err => console.error("twilight-sword | monster feats", err));
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    // drag an action row onto another Monster's sheet to copy it there (batch G)
    for (const row of this.element.querySelectorAll("[data-drag-act]")) {
      row.addEventListener("dragstart", ev => {
        const list = row.dataset.dragAct, a = this.actor.system[list]?.[Number(row.dataset.index)];
        if (!a) return;
        ev.stopPropagation();
        ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "TwsMonsterAction", list, actorUuid: this.actor.uuid, action: foundry.utils.deepClone(a) }));
      });
    }
    const editing = this.editing && this.isEditable;
    this.element.classList.toggle("tws-editing", editing);
    fillRibbons(this.element, [["monster", "fa-dragon", game.i18n.localize("TYPES.Actor.monster")], ["effects", "fa-hand-sparkles", game.i18n.localize("TWS.Sheet.section.effects")]], this.section);
    // loot: drop an item or a roll table on the After the fight box
    const drop = this.element.querySelector("[data-loot-drop]");
    if (drop) {
      drop.addEventListener("dragover", ev => ev.preventDefault());
      drop.addEventListener("drop", ev => { ev.preventDefault(); ev.stopPropagation(); this.#dropLoot(ev).catch(err => console.error("twilight-sword | loot", err)); });
    }
    const lock = this.element.querySelector(".tws-edit-toggle");
    if (lock) {
      lock.classList.toggle("fa-lock", !editing);
      lock.classList.toggle("fa-lock-open", editing);
      const tip = game.i18n.localize(editing ? "TWS.Sheet.editOff" : "TWS.Sheet.editOn");
      lock.setAttribute("aria-label", tip);
      lock.dataset.tooltip = tip;
      lock.setAttribute("aria-pressed", String(editing));
    }
  }

  /** Action rows arrive as { "0": {...} }: merge into the stored lists (rows keep fields that have no box). */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    delete data.img; // the picture button's data-edit="img" (changed only through the file picker)
    // typed Hearts: 0 to max (an out-of-range value would make the whole update fail)
    const h = data.system?.hearts;
    if (h && h.value !== undefined && h.value !== null && h.value !== "") {
      const max = Number(h.max ?? this.actor.system.hearts?.max);
      const n = Math.max(0, Math.trunc(Number(h.value) || 0));
      h.value = Number.isFinite(max) ? Math.min(max, n) : n;
    }
    for (const list of ["actions", "specials"]) {
      const rows = data.system?.[list];
      if (!rows || typeof rows !== "object" || Array.isArray(rows)) continue;
      const base = foundry.utils.deepClone(this.actor._source.system[list] ?? []);
      for (const [i, v] of Object.entries(rows)) {
        if (!base[i]) continue;
        if ("toHit" in v) v.toHit = Math.max(0, Math.trunc(Number(v.toHit) || 0));
        Object.assign(base[i], v);
      }
      data.system[list] = base;
    }
    return data;
  }

  /** A Monster action dragged from another Monster's sheet is added at the end of the same list. */
  async _onDrop(event) {
    let data = null;
    try { data = JSON.parse(event.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (data?.type !== "TwsMonsterAction") return super._onDrop(event);
    if (!this.isEditable || data.actorUuid === this.actor.uuid || !data.action) return null;
    const list = data.list === "specials" ? "specials" : "actions";
    const rows = foundry.utils.deepClone(this.actor._source.system[list] ?? []);
    const a = { ...data.action, id: foundry.utils.randomID() };
    if (list === "actions") a.num = rows.length + 1;
    rows.push(a);
    await this.actor.update({ [`system.${list}`]: rows });
    ui.notifications.info(game.i18n.format("TWS.Monster.copied", { name: a.name || "?" }));
    return a;
  }

  /** An item or a roll table dropped on the loot box: kept by uuid. */
  async #dropLoot(event) {
    let data = null;
    try { data = JSON.parse(event.dataTransfer?.getData("text/plain") || "null"); } catch { data = null; }
    if (!data?.uuid || !["Item", "RollTable"].includes(data.type)) return;
    const doc = await fromUuid(data.uuid);
    if (!doc) return;
    const loot = [...(this.actor.getFlag(SYSTEM_ID, "loot") ?? []), { uuid: doc.uuid }];
    await this.actor.setFlag(SYSTEM_ID, "loot", loot);
  }

  static async #onDelLoot(event, target) {
    const loot = [...(this.actor.getFlag(SYSTEM_ID, "loot") ?? [])];
    loot.splice(Number(target.dataset.index), 1);
    await this.actor.setFlag(SYSTEM_ID, "loot", loot);
  }

  /** Only Feats can be dropped on a Monster (its feats). */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner) return null;
    if (item.type !== "feat") return ui.notifications.warn("TWS.Monster.onlyFeats", { localize: true });
    return super._onDropItem(event, item);
  }

  /* ---------------------------------------- actions */

  static #onCreateVariant() { openMonsterCreator(this.actor); }

  static #onToggleEdit() { this.editing = !this.editing; this.render(); }

  /** Reaction pip: a click uses one; with none left it gives them all back (as on the Champion sheet). */
  static async #onReaction() {
    if (!this.isEditable) return;
    const r = this.actor.system.reactions ?? {};
    const used = Number(r.used) || 0, left = Number(r.value) || 0;
    await this.actor.update({ "system.reactions.used": left > 0 ? used + 1 : 0 });
  }

  static async #onAdjust(event, target) {
    if (!this.isEditable) return;
    const path = target.dataset.path, delta = Number(target.dataset.delta) || 0;
    const cur = Number(foundry.utils.getProperty(this.actor, path)) || 0;
    const max = target.dataset.max ? Number(foundry.utils.getProperty(this.actor, target.dataset.max)) : Infinity;
    const next = Math.max(0, Math.min(Number.isFinite(max) && max > 0 ? max : Infinity, cur + delta));
    if (next !== cur) await this.actor.update({ [path]: next });
  }

  static async #onAct() { await Turn.useAction(this.actor, { how: "act" }); this.render(); }
  static async #onRandom() { await Turn.useAction(this.actor, { how: "random" }); }
  static async #onUseAction(event, target) { await Turn.useAction(this.actor, { how: "chosen", index: Number(target.dataset.index) }); }
  static async #onUseSpecial(event, target) { await Turn.useAction(this.actor, { how: "special", index: Number(target.dataset.index) }); this.render(); }
  static async #onInitiative() { await Turn.rollMonsterInitiative(this.actor); }

  static async #onStopRotation() {
    await Turn.setRotation(this.actor, { on: false });
    Turn.refreshMonsterSheets(this.actor);
    this.render();
  }

  static async #addRow(list) {
    if (!this.isEditable) return;
    const rows = [...(this.actor._source.system[list] ?? [])];
    rows.push(newAction(list, rows.length + 1));
    await this.actor.update({ [`system.${list}`]: rows });
  }
  static #onAddAction() { return MonsterSheet.#addRow.call(this, "actions"); }
  static #onAddSpecial() { return MonsterSheet.#addRow.call(this, "specials"); }

  static async #onDelAction(event, target) {
    if (!this.isEditable) return;
    const list = target.dataset.list;
    const rows = [...(this.actor._source.system[list] ?? [])];
    rows.splice(Number(target.dataset.index), 1);
    await this.actor.update({ [`system.${list}`]: rows });
  }

  /** An action's effects (batch E): "+ Effect" adds a line first; both open the effect editor. */
  static async #onEditFx(event, target) {
    if (!this.isEditable) return;
    const list = target.dataset.list === "specials" ? "specials" : "actions", index = Number(target.dataset.index) || 0;
    if (target.dataset.add) {
      const rows = foundry.utils.deepClone(this.actor._source.system[list] ?? []);
      if (!rows[index]) return;
      rows[index].fx = [...(rows[index].fx ?? []), newLine("action")];
      await this.actor.update({ [`system.${list}`]: rows });
    }
    ActionFxEditor.open(this.actor, list, index);
  }

  static async #onAddFeat() {
    if (!this.isEditable) return;
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{ type: "feat", name: game.i18n.localize("TWS.Monster.newFeat"), system: { mode: "passive", source: "other" } }]);
    item?.sheet?.render({ force: true });
  }

  static #onEditItem(event, target) {
    this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId)?.sheet?.render({ force: true });
  }

  static async #onDeleteItem(event, target) {
    if (!this.isEditable) return;
    await this.actor.items.get(target.dataset.itemId)?.deleteDialog();
  }
}
