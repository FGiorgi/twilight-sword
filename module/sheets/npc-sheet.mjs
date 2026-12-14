/**
 * NPC sheet (approved mock-up mockups/npc-party.html v3, batch G 2026-12-10): compact, following the book's NPC rules
 * (core p. 117–121): 8 abilities from 48 points (each 4 to 8), up to 4 items and 2 feats (counters only, never blocking),
 * Hearts stop at 0, reactions like a Champion's. No HOPE, BOON, Ways, slots or Zin.
 */
import { typedValue } from "../defeat/defeat-math.mjs";
import { SYSTEM_ID, ABILITY_KEYS, KINS, DISPOSITIONS, STATUS_KEYS, HELPER_STATUS_KEYS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "./art.mjs";
import { bigPicture } from "./monster-sheet-html.mjs";
import { itemView, durabilityOn, bySort } from "./item-view.mjs";
import { STATUS_ICON } from "./champion-sheet.mjs";
import { shortRest, longRest } from "../rest/rest.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** Book NPC limits (core p. 117–118). */
export const NPC_RULES = { points: 48, min: 4, max: 8, items: 4, feats: 2 };
const DISP_ICON = { friendly: "fa-handshake", neutral: "fa-scale-balanced", hostile: "fa-hand-fist" };

export class NpcSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-ms", "tws-npc"],
    position: { width: 560, height: 760 },
    window: { resizable: true, icon: "fa-solid fa-user-shield" },
    form: { submitOnChange: true },
    actions: {
      toggleEdit: NpcSheet.#onToggleEdit,
      adjust: NpcSheet.#onAdjust,
      rollAbility: { handler: NpcSheet.#onRollAbility, buttons: [0] },
      combat: NpcSheet.#onCombat,
      reaction: NpcSheet.#onReaction,
      addStatus: NpcSheet.#onAddStatus,
      removeStatus: NpcSheet.#onRemoveStatus,
      useItem: NpcSheet.#onUseItem,
      equip: NpcSheet.#onEquip,
      unequip: NpcSheet.#onUnequip,
      editItem: NpcSheet.#onEditItem,
      deleteItem: NpcSheet.#onDeleteItem,
      expand: NpcSheet.#onExpand
    }
  };

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/actor/npc.hbs`, scrollable: [".tws-ms-body"] }
  };

  editing = false;
  open = new Set();

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  /** Title with the flourishes, and the lock (edit mode), like the Monster sheet. */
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
    return frame;
  }

  close(options = {}) { return super.close({ ...options, animate: false }); }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor, sys = actor.system, i18n = game.i18n;
    const editing = this.editing && this.isEditable;
    const src = list => (list ?? []).map(s => (i18n.has(s) ? i18n.localize(s) : s)).join(", ");
    const abilities = ABILITY_KEYS.map(key => {
      const a = sys.abilities[key];
      return { key, value: a.value, abbr: i18n.localize(`TWS.Ability.${key}.abbr`), long: i18n.localize(`TWS.Ability.${key}.long`),
        adv: a.adv > 0, dis: a.dis > 0,
        advTip: a.adv ? `${i18n.localize("TWS.Roll.advantage")}: ${src(a.advSources)}` : "",
        disTip: a.dis ? `${i18n.localize("TWS.Roll.disadvantage")}: ${src(a.disSources)}` : "" };
    });
    const sum = abilities.reduce((t, a) => t + (Number(a.value) || 0), 0);
    const inRange = abilities.every(a => a.value >= NPC_RULES.min && a.value <= NPC_RULES.max);

    const statuses = [];
    for (const effect of actor.effects) {
      if (effect.disabled) continue;
      const ids = [...effect.statuses].filter(id => STATUS_ICON[id]);
      for (const id of ids) statuses.push({ id, label: i18n.localize(`TWS.Status.${id}`), icon: STATUS_ICON[id] });
      if (!ids.length && effect.active && effect.isTemporary) statuses.push({ effectId: effect.id, label: effect.name, img: effect.img });
    }

    const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "", { secrets: actor.isOwner, relativeTo: actor });
    const dura = durabilityOn();
    const views = [];
    for (const item of [...actor.items].sort(bySort)) views.push(await itemView(item, { open: this.open, dura, enrich }));
    const items = views.filter(v => !["feat", "spell"].includes(v.type));
    const feats = views.filter(v => v.type === "feat"), spells = views.filter(v => v.type === "spell");
    const disp = sys.disposition in DISPOSITIONS ? sys.disposition : "neutral";
    const opts = map => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, i18n.localize(v)]));

    Object.assign(context, {
      sys, editing, owner: this.isEditable, invContext: true, npcName: actor.name,
      picture: bigPicture(actor, { owner: this.isEditable }),
      kinLabel: i18n.localize(KINS[sys.kin] ?? ""), kinOptions: opts(KINS), dispOptions: opts(DISPOSITIONS),
      disp: { cls: `tws-np-${disp}`, icon: DISP_ICON[disp], label: i18n.localize(DISPOSITIONS[disp]) },
      stamina: Array.from({ length: Math.max(0, Number(sys.stamina.max) || 0) }, (_, k) => ({ on: k < sys.stamina.value })),
      abilities,
      points: { text: i18n.format("TWS.Npc.points", { n: sum, total: NPC_RULES.points, min: NPC_RULES.min, max: NPC_RULES.max }),
        ok: sum === NPC_RULES.points && inRange },
      statuses, items, feats, spells,
      itemsN: { n: items.length, max: NPC_RULES.items, over: items.length > NPC_RULES.items },
      featsN: { n: feats.length, max: NPC_RULES.feats, over: feats.length > NPC_RULES.feats },
      notesHTML: await enrich(sys.notes)
    });
    return context;
  }

  /** Typed Hearts stop between 0 (NPCs are K.O. at 0, core p. 117) and the max. */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    delete data.img; // the picture button's data-edit="img" (changed only through the file picker)
    // batch I (user, 2026-12-10): "-2" takes 2 away, "+2" adds 2, "5" sets 5
    const v = data.system?.hearts?.value;
    if (v !== undefined) {
      const cur = Number(this.actor.system.hearts?.value) || 0;
      const t = String(v).trim() === String(cur) ? cur : typedValue(v, cur);
      if (t === null) delete data.system.hearts.value;
      else {
        const max = Number(this.actor.system.hearts?.max);
        const n = Math.max(0, t);
        data.system.hearts.value = Number.isFinite(max) ? Math.min(max, n) : n;
      }
    }
    return data;
  }

  static #onToggleEdit() { this.editing = !this.editing; this.render(); }

  static async #onAdjust(event, target) {
    if (!this.isEditable) return;
    const path = target.dataset.path, delta = Number(target.dataset.delta) || 0;
    const cur = Number(foundry.utils.getProperty(this.actor, path)) || 0;
    const max = target.dataset.max ? Number(foundry.utils.getProperty(this.actor, target.dataset.max)) : Infinity;
    const next = Math.max(0, Math.min(Number.isFinite(max) ? max : Infinity, cur + delta));
    if (next !== cur) await this.actor.update({ [path]: next });
  }

  static async #onRollAbility(event, target) {
    if (this.editing) return;
    const key = target.closest("[data-ability]")?.dataset.ability;
    if (key) return this.actor.rollCheck(key, { dialog: event.shiftKey, event });
  }

  static #onCombat(event, target) {
    const o = { dialog: event.shiftKey, event };
    const kind = target.dataset.kind;
    if (kind === "initiative") return this.actor.rollInitiativeCard();
    if (kind === "dodge") return this.actor.rollCheck("agl", { ...o, reason: "dodge" });
    if (kind === "parry") return this.actor.rollCheck("str", { ...o, reason: "parry" });
    if (kind === "shortRest") return shortRest(this.actor, { event });
    if (kind === "rest") return longRest(this.actor, { event });
  }

  /** Reaction pip: a click uses one; with none left it gives them all back (as on the Champion sheet). */
  static async #onReaction() {
    if (!this.isEditable) return;
    const r = this.actor.system.reactions ?? {};
    await this.actor.update({ "system.reactions.used": (Number(r.value) || 0) > 0 ? (Number(r.used) || 0) + 1 : 0 });
  }

  static #onAddStatus(event, target) {
    if (!this.isEditable) return;
    const active = this.actor.statuses;
    const menu = document.createElement("div");
    menu.className = "tws-status-menu";
    menu.setAttribute("role", "menu");
    for (const id of [...STATUS_KEYS, ...HELPER_STATUS_KEYS]) {
      if (active.has(id)) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.className = "bad";
      b.innerHTML = `<i class="fa-solid ${STATUS_ICON[id]}" inert></i>`;
      b.append(game.i18n.localize(`TWS.Status.${id}`));
      b.addEventListener("click", async ev => {
        ev.stopPropagation();
        menu.remove();
        await this.actor.toggleStatusEffect(id, { active: true });
      });
      menu.append(b);
    }
    this.element.querySelector(".tws-status-menu")?.remove();
    target.after(menu);
    const close = ev => {
      if (menu.contains(ev.target)) return;
      menu.remove();
      document.removeEventListener("pointerdown", close, true);
    };
    document.addEventListener("pointerdown", close, true);
  }

  static async #onRemoveStatus(event, target) {
    if (!this.isEditable) return;
    if (target.dataset.effect) return this.actor.effects.get(target.dataset.effect)?.delete();
    if (target.dataset.status) await this.actor.toggleStatusEffect(target.dataset.status, { active: false });
  }

  #itemFrom(target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    return id ? this.actor.items.get(id) : null;
  }

  static async #onUseItem(event, target) {
    return this.#itemFrom(target)?.use({ dialog: event.shiftKey, event });
  }

  /** Wear an armor (the one worn before comes off) or equip a weapon/gear; NPCs have no slot limit. */
  static async #onEquip(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    if (item.type === "armor") {
      const others = this.actor.items.filter(i => i.type === "armor" && i.system.worn && i.id !== item.id).map(i => ({ _id: i.id, "system.worn": false }));
      return this.actor.updateEmbeddedDocuments("Item", [...others, { _id: item.id, "system.worn": true }]);
    }
    return item.update({ "system.equipped": true });
  }

  static async #onUnequip(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    await item.update(item.type === "armor" ? { "system.worn": false } : { "system.equipped": false });
  }

  static #onEditItem(event, target) { this.#itemFrom(target)?.sheet.render({ force: true }); }

  static async #onDeleteItem(event, target) {
    const item = this.#itemFrom(target);
    if (item && this.isEditable) await item.deleteDialog();
  }

  static #onExpand(event, target) {
    if (target.classList.contains("tws-row") && event.target.closest(".tws-rdesc, a, input, select, textarea")) return;
    const item = this.#itemFrom(target);
    if (!item) return;
    if (this.open.has(item.id)) this.open.delete(item.id); else this.open.add(item.id);
    this.render();
  }
}
