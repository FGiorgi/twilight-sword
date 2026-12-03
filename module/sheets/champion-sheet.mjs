/**
 * Champion sheet (ActorSheetV2 + Handlebars). Spec: the approved mock-up `mockups/champion-sheet.html` (v4.5.1).
 * Layout: a 24-column grid. The header rows are fixed; the section frame and the Favourites column take the
 * remaining height, so a bigger window shows longer lists (user decision 2026-12-03).
 * The section ribbons sit outside the window on the right: the window look is drawn on a ::before layer and the
 * ribbons go one layer below it (see styles/tws.css).
 */
import { SYSTEM_ID, ABILITY_KEYS, KINS, WAYS, STATUS_KEYS, HELPER_STATUS_KEYS } from "../config.mjs";
import { medalSVG, cornerSVG, FLOURISH, SMALLFL } from "./art.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** Section ribbons, in order. */
export const SECTIONS = {
  combat: "fa-khanda", inventory: "fa-sack-xmark", spells: "fa-wand-sparkles", feats: "fa-medal", notes: "fa-feather-pointed"
};

/** Status chip icons; "good" statuses are drawn teal, the others red. */
const STATUS_ICON = {
  poison: "fa-skull-crossbones", stun: "fa-star-half-stroke", confusion: "fa-spiral", wound: "fa-droplet", fear: "fa-ghost",
  freeze: "fa-snowflake", blind: "fa-eye-slash", silence: "fa-comment-slash", burn: "fa-fire", ko: "fa-bed", prone: "fa-person-falling",
  favor: "fa-feather", invisible: "fa-user-secret", aim: "fa-crosshairs", dead: "fa-skull"
};
const GOOD_STATUSES = new Set(["favor", "invisible", "aim"]);

let MEDAL = null;
const CORNERS = {};

export class ChampionSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-champion"],
    position: { width: 900, height: 884 },
    window: { resizable: true, icon: "fa-solid fa-user-shield" },
    form: { submitOnChange: true },
    actions: {
      section: ChampionSheet.#onSection,
      toggleEdit: ChampionSheet.#onToggleEdit,
      adjust: ChampionSheet.#onAdjust,
      rollAbility: { handler: ChampionSheet.#onRollAbility, buttons: [0] },
      addStatus: ChampionSheet.#onAddStatus,
      removeStatus: ChampionSheet.#onRemoveStatus,
      combat: ChampionSheet.#onCombatButton,
      collapseFavourites: ChampionSheet.#onCollapseFavourites
    }
  };

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/actor/champion.hbs` }
  };

  /** Active section ribbon. */
  section = "combat";

  /** Edit mode: fields become inputs; clicks no longer roll. */
  editing = false;

  /** Window title: just the Champion name (the mock-up has no type prefix). */
  get title() {
    return this.actor.name;
  }

  /** The look ("hud" | "wood") from the per-player setting. */
  get look() {
    return game.settings.get(SYSTEM_ID, "sheetLook") === "wood" ? "wood" : "hud";
  }

  /* ---------------------------------------- frame */

  /** Title with flourishes, an edit-mode button, and the ribbons outside the window. */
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
    const nav = document.createElement("nav");
    nav.className = "tws-ribbons";
    nav.setAttribute("role", "tablist");
    nav.setAttribute("aria-label", game.i18n.localize("TWS.Sheet.sections"));
    frame.append(nav);
    return frame;
  }

  /** Keep the custom title in sync when the name changes. */
  _updateFrame(options) {
    super._updateFrame(options);
    const t = this.element?.querySelector(".tws-wt-text");
    if (t) t.textContent = this.title;
  }

  /* ---------------------------------------- data */

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor, sys = actor.system, i18n = game.i18n;
    const look = this.look;
    MEDAL ??= medalSVG("");
    CORNERS[look] ??= cornerSVG(look === "wood");

    const abilities = ABILITY_KEYS.map(key => {
      const a = sys.abilities[key];
      const src = list => list.map(k => i18n.localize(k)).join(", ");
      return {
        key, value: a.value, abbr: i18n.localize(`TWS.Ability.${key}.abbr`), long: i18n.localize(`TWS.Ability.${key}.long`),
        adv: a.adv > 0, dis: a.dis > 0,
        advTip: a.adv ? `${i18n.localize("TWS.Roll.advantage")}: ${src(a.advSources)}` : "",
        disTip: a.dis ? `${i18n.localize("TWS.Roll.disadvantage")}: ${src(a.disSources)}` : ""
      };
    });

    const statuses = [];
    for (const effect of actor.effects) {
      if (effect.disabled) continue;
      for (const id of effect.statuses) {
        if (!STATUS_ICON[id]) continue;
        const d = effect.duration ?? {};
        const rounds = d.units === "rounds" && d.value ? d.value : (d.rounds || 0);
        statuses.push({ id, label: i18n.localize(`TWS.Status.${id}`), icon: STATUS_ICON[id], good: GOOD_STATUSES.has(id),
          rounds: rounds ? i18n.format("TWS.Sheet.rounds", { n: rounds }) : "" });
      }
    }

    const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "", { secrets: actor.isOwner, relativeTo: actor });
    const slotsPct = sys.slots.max ? Math.min(100, Math.round(100 * sys.slots.used / sys.slots.max)) : 0;
    const stamina = Array.from({ length: sys.stamina.max }, (_, i) => ({ on: i < sys.stamina.value }));
    const tab = this.section;

    Object.assign(context, {
      look, editing: this.editing && this.isEditable, owner: this.isEditable,
      medal: MEDAL, corner: CORNERS[look], flourish: FLOURISH,
      corners: ["tl", "tr", "bl", "br"],
      sys, abilities, statuses, stamina,
      kinLabel: i18n.localize(KINS[sys.kin] ?? ""),
      waysLabel: [sys.ways.primary, sys.ways.secondary].filter(Boolean).map(w => i18n.localize(WAYS[w])).join(" · "),
      kinOptions: Object.fromEntries(Object.entries(KINS).map(([k, v]) => [k, i18n.localize(v)])),
      wayOptions: Object.fromEntries(Object.entries(WAYS).map(([k, v]) => [k, i18n.localize(v)])),
      advReady: (sys.advancement?.pending ?? 0) > 0,
      section: tab, sectionTitle: i18n.localize(`TWS.Sheet.section.${tab}`),
      slotsPct, bioHTML: await enrich(sys.biography), notesHTML: await enrich(sys.notes),
      collapsed: !!actor.getFlag(SYSTEM_ID, "favouritesCollapsed")
    });
    return context;
  }

  /* ---------------------------------------- render */

  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    el.classList.toggle("tws-look-hud", context.look === "hud");
    el.classList.toggle("tws-look-wood", context.look === "wood");
    el.classList.toggle("tws-editing", context.editing);

    // Edit toggle icon
    const lock = el.querySelector(".tws-edit-toggle");
    if (lock) {
      lock.classList.toggle("fa-lock", !context.editing);
      lock.classList.toggle("fa-lock-open", context.editing);
      const tip = game.i18n.localize(context.editing ? "TWS.Sheet.editOff" : "TWS.Sheet.editOn");
      lock.dataset.tooltip = tip;
      lock.setAttribute("aria-label", tip);
      lock.setAttribute("aria-pressed", String(context.editing));
    }

    // Ribbons (outside the window content, so they are rebuilt here)
    const nav = el.querySelector(".tws-ribbons");
    if (nav) {
      nav.replaceChildren(...Object.entries(SECTIONS).map(([key, icon]) => {
        const b = document.createElement("button");
        const label = game.i18n.localize(`TWS.Sheet.section.${key}`);
        b.type = "button";
        b.className = "tws-rib";
        b.dataset.action = "section";
        b.dataset.section = key;
        b.dataset.tooltip = label;
        b.dataset.tooltipDirection = "RIGHT";
        b.setAttribute("role", "tab");
        b.setAttribute("aria-label", label);
        b.setAttribute("aria-selected", String(key === this.section));
        b.innerHTML = `<i class="fa-solid ${icon}" inert></i>`;
        return b;
      }));
    }
  }

  /** Re-render on look change (setting onChange calls this for open sheets). */
  static refreshAll() {
    for (const app of foundry.applications.instances.values()) if (app instanceof ChampionSheet && app.rendered) app.render();
  }

  /* ---------------------------------------- actions */

  static #onSection(event, target) {
    const key = target.dataset.section;
    if (!key || key === this.section) return;
    this.section = key;
    this.render();
  }

  static #onToggleEdit() {
    this.editing = !this.editing;
    this.render();
  }

  /** +/− buttons: data-path, data-delta; clamps to 0..max (data-max path optional). */
  static async #onAdjust(event, target) {
    if (!this.isEditable) return;
    const path = target.dataset.path, delta = Number(target.dataset.delta) || 0;
    const cur = Number(foundry.utils.getProperty(this.actor, path)) || 0;
    const maxPath = target.dataset.max;
    const max = maxPath ? Number(foundry.utils.getProperty(this.actor, maxPath)) : Infinity;
    const next = Math.max(0, Math.min(Number.isFinite(max) ? max : Infinity, cur + delta));
    if (next !== cur) await this.actor.update({ [path]: next });
  }

  static async #onRollAbility(event, target) {
    if (this.editing) return;
    const key = target.closest("[data-ability]")?.dataset.ability;
    if (!key) return;
    if (typeof this.actor.rollCheck === "function") return this.actor.rollCheck(key, { dialog: event.shiftKey });
    ui.notifications.info("TWS.Sheet.rollsSoon", { localize: true });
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
      b.className = GOOD_STATUSES.has(id) ? "good" : "bad";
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
    const id = target.dataset.status;
    if (id) await this.actor.toggleStatusEffect(id, { active: false });
  }

  /** Combat buttons. Initiative/Unarmed/Dodge/Parry arrive with the roll engine; the others are later phases. */
  static #onCombatButton(event, target) {
    if (target.disabled) return;
    const kind = target.dataset.kind;
    const actor = this.actor;
    if (kind === "dodge" && typeof actor.rollCheck === "function") return actor.rollCheck("agl", { dialog: event.shiftKey, reason: "dodge" });
    if (kind === "parry" && typeof actor.rollCheck === "function") return actor.rollCheck("str", { dialog: event.shiftKey, reason: "parry" });
    ui.notifications.info("TWS.Sheet.rollsSoon", { localize: true });
  }

  static async #onCollapseFavourites() {
    const cur = !!this.actor.getFlag(SYSTEM_ID, "favouritesCollapsed");
    if (this.isEditable) await this.actor.setFlag(SYSTEM_ID, "favouritesCollapsed", !cur);
  }
}
