/**
 * Item sheet (approved mock-up v5, 2026-12-05): one clean page per item type with the shared effect editor.
 * The HTML is built in item-sheet-html.mjs; this class handles the form, the clickable choices and the effect lines.
 */
import { SYSTEM_ID } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "./art.mjs";
import { itemSheetHTML } from "./item-sheet-html.mjs";
import { newLine } from "../data/fx.mjs";
import { packInLang } from "../content-lang.mjs";
import { HOLDS_SPELLS, spellLines, castLine } from "../data/magic-item.mjs";
import { lineSpell, openLineSpell, spellCopy } from "../data/item-spell.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/** Spells the GM has made: world items and every Item compendium (uuid → name). */
async function spellChoices() {
  const out = {};
  try {
    for (const it of game.items?.filter(i => i.type === "spell") ?? []) out[it.uuid] = foundry.utils.escapeHTML(it.name);
    for (const pack of game.packs?.filter(p => p.documentName === "Item" && packInLang(p)) ?? []) {
      const index = await pack.getIndex({ fields: ["type"] });
      for (const e of index) if (e.type === "spell") out[e.uuid] = `${foundry.utils.escapeHTML(e.name)} · ${foundry.utils.escapeHTML(pack.metadata.label)}`;
    }
  } catch (err) { console.error("twilight-sword | spell list", err); }
  return out;
}

export class TwsItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet"],
    position: { width: 540, height: 720 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      setField: TwsItemSheet.#onSetField,
      toggleSet: TwsItemSheet.#onToggleSet,
      toggleExpended: TwsItemSheet.#onToggleExpended,
      addFx: TwsItemSheet.#onAddFx,
      delFx: TwsItemSheet.#onDelFx,
      chooseFx: TwsItemSheet.#onChooseFx,
      duraStep: TwsItemSheet.#onDuraStep,
      attuneTick: TwsItemSheet.#onAttuneTick,
      openSpell: TwsItemSheet.#onOpenSpell
    }
  };

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/item/item-sheet.hbs`, scrollable: [""] }
  };

  /** "More options" stays open across re-renders while the sheet is open. */
  #moreOpen = false;

  /** The player's System theme setting wins over Foundry's (see module/theme.mjs). */
  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    if (o.document?.type === "origin") o.position = { ...o.position, height: 420 };   // a name and a text
    return o;
  }

  /** Title with the same flourishes as the Champion sheet. */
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

  /** Closing animates the window's height to 0; skip it (instant, no ghost frame), like the Champion sheet. */
  close(options = {}) {
    return super.close({ ...options, animate: false });
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;
    const descriptionHTML = await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description ?? "", {
      secrets: item.isOwner, relativeTo: item
    });
    const needsSpells = !HOLDS_SPELLS.includes(item.type) && (item.system.fx ?? []).some(l => l.kind === "cast");
    // spells inside a weapon, gear or scroll: name and "Arcane · KNO · Far" (magic items, 2026-12-19)
    const spellRows = [];
    for (const { i, line } of spellLines(item)) {
      const sp = await lineSpell(item, i);
      const ss = sp?.system ?? {};
      const meta = sp ? [game.i18n.localize(`TWS.SpellCategory.${ss.category}`), ss.ability ? game.i18n.localize(`TWS.Ability.${ss.ability}.abbr`) : "", ss.range ?? ""].filter(Boolean).join(" · ") : "";
      spellRows.push({ i, name: sp?.name ?? line.text ?? "?", meta, spent: !!line.spent });
    }
    context.html = itemSheetHTML(item, {
      editable: this.isEditable, descriptionHTML, moreOpen: this.#moreOpen,
      spells: needsSpells ? await spellChoices() : {}, spellRows
    });
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector(".tws-is-more")?.addEventListener("toggle", ev => { this.#moreOpen = ev.target.open; });
  }

  /** A spell dropped on a weapon, gear or consumable becomes a "cast" line (magic items, 2026-12-19). */
  async _onDropDocument(event, document) {
    if (document?.documentName !== "Item" || !HOLDS_SPELLS.includes(this.item.type)) return super._onDropDocument(event, document);
    if (!this.isEditable) return null;
    if (document.type !== "spell") { ui.notifications.warn("TWS.Magic.onlySpells", { localize: true }); return null; }
    return this.#addSpell(document);
  }

  async #addSpell(spell) {
    // a spell on an actor's sheet is a copy: point at the world or compendium spell it came from when known
    const uuid = spell.parent ? (spell._stats?.compendiumSource || spell.uuid) : spell.uuid;
    // the item keeps its own copy, changed from here without touching the spell (user, 2026-12-19)
    const fx = [...foundry.utils.deepClone(this.item._source.system.fx ?? []), { ...castLine(uuid), text: spell.name, data: spellCopy(spell) }];
    const update = { "system.fx": fx };
    // a weapon with a spell is a magic weapon (user, 2026-12-19)
    if (this.item.type === "weapon" && !this.item.system.traits.has("magic")) update["system.traits"] = [...this.item.system.traits, "magic"];
    return this.item.update(update);
  }

  /** A spell row's name: open the item's copy of the spell. */
  static async #onOpenSpell(event, target) {
    return openLineSpell(this.item, Number(target.dataset.index));
  }

  /** Attuned tick (a Champion's weapon or gear): on by hand; only the GM takes it off. */
  static async #onAttuneTick(event, target) {
    const item = this.item, actor = item.parent;
    if (!this.isEditable) return;
    const to = item.system.attunedTo ?? "";
    if (to && !game.user.isGM) { target.checked = true; return; }
    if (!to && actor?.type !== "champion") { target.checked = false; return; }
    await item.update({ "system.attunedTo": to ? "" : actor.uuid });
  }

  /**
   * Effect lines arrive as { "0": {...}, "1": {...} } and only with the boxes on screen. Merge them into the stored
   * lines so the boxes a line doesn't show (e.g. "within" for Yourself) keep their values.
   */
  /** A Feat drafted in the Monster creator is in no collection: its changes go to its own `update`. */
  async _processSubmitData(event, form, submitData, options) {
    if (!this.item.twsDraft) return super._processSubmitData(event, form, submitData, options);
    await this.item.update(submitData);
    return { updated: this.item };
  }

  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    // The picture button carries data-edit="img" for Foundry's editImage action; the form reader would take its
    // inner HTML as the image path. The picture is only ever changed through the file picker.
    delete data.img;
    const fx = data.system?.fx;
    if (fx && typeof fx === "object") {
      const base = foundry.utils.deepClone(this.item._source.system.fx ?? []);
      for (const [i, v] of Object.entries(fx)) {
        if (!base[i]) continue;
        Object.assign(base[i], v);
        // card button "after a hit only" is a tick: unticked posts nothing (phase 0.4 batch 2)
        if (base[i].kind === "cardBtn") base[i].need = v.need === true || v.need === "hit" ? "hit" : "";
        // "Ends on a critical hit" (After / until it happens lines)
        if ("crit" in v) { if (v.crit) base[i].need = "crit"; else if (base[i].need === "crit") base[i].need = ""; delete base[i].crit; }
      }
      data.system.fx = base;
    }
    return data;
  }

  /* ---------------------------------------- actions */

  /** Weapon durability − / +: stays 0 … max (12 without one); an empty one starts from its max. */
  static async #onDuraStep(event, target) {
    if (!this.isEditable) return;
    const d = this.item.system.durability ?? {}, top = d.max ?? 12, step = Number(target.dataset.d) || 0;
    const from = d.value ?? (step > 0 ? top - 1 : null);
    if (from == null) return;
    const v = Math.max(0, Math.min(top, from + step));
    if (v !== d.value) await this.item.update({ "system.durability.value": v });
  }

  static async #onSetField(event, target) {
    if (!this.isEditable) return;
    await this.item.update({ [target.dataset.field]: target.dataset.value });
  }

  static async #onToggleSet(event, target) {
    if (!this.isEditable) return;
    const field = target.dataset.field, value = target.dataset.value;
    const set = new Set(foundry.utils.getProperty(this.item, field) ?? []);
    set.has(value) ? set.delete(value) : set.add(value);
    await this.item.update({ [field]: [...set] });
  }

  static async #onToggleExpended() {
    if (!this.isEditable) return;
    await this.item.update({ "system.expended": !this.item.system.expended });
  }

  static async #onAddFx() {
    if (!this.isEditable) return;
    const fx = [...(this.item._source.system.fx ?? []), newLine(this.item.type, this.item.system)];
    await this.item.update({ "system.fx": fx });
  }

  /** A feat on an actor that still waits for a choice (phase 0.4). */
  static async #onChooseFx(event) {
    const { chooseForFeat } = await import("../feats/choice.mjs");
    return chooseForFeat(this.item, { event });
  }

  static async #onDelFx(event, target) {
    if (!this.isEditable) return;
    const fx = [...(this.item._source.system.fx ?? [])];
    fx.splice(Number(target.dataset.index), 1);
    await this.item.update({ "system.fx": fx });
  }
}
