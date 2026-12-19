/**
 * Champion sheet (ActorSheetV2 + Handlebars). Spec: the approved mock-up `mockups/champion-sheet.html` (v4.5.1).
 * Layout: a 24-column grid. The header rows are fixed; the section frame and the Favourites column take the
 * remaining height, so a bigger window shows longer lists (user decision 2026-12-03).
 * The section ribbons sit outside the window on the right: the window look is drawn on a ::before layer and the
 * ribbons go one layer below it (see styles/tws.css).
 */
import { typedValue } from "../defeat/defeat-math.mjs";
import { SYSTEM_ID, ABILITY_KEYS, KINS, WAYS, STATUS_KEYS, HELPER_STATUS_KEYS } from "../config.mjs";
import { medalSVG, cornerSVG, ringSVG, FLOURISH, SMALLFL } from "./art.mjs";
import { itemView, durabilityOn, bySort, ammoOf } from "./item-view.mjs";
import { testDurability } from "../dice/roll.mjs";
import { equippedCount } from "../data/derive.mjs";
import { themeClasses, themeCls } from "../theme.mjs";
import { effectsView } from "./effects-tab.mjs";
import { shortRest, longRest } from "../rest/rest.mjs";
import { forage } from "../craft/forage.mjs";
import { craft } from "../craft/craft.mjs";
import { advance } from "../advance/advance.mjs";
import { openCreator, isBlankChampion } from "../creator/creator.mjs";
import { takeLootQty } from "../parts/parts.mjs";
import { endureSources } from "../journey/weather.mjs";
import { openItemMenu, closeItemMenu } from "./item-menu.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** Section ribbons, in order. */
export const SECTIONS = {
  combat: "fa-khanda", inventory: "fa-sack-xmark", spells: "fa-wand-sparkles", feats: "fa-medal", effects: "fa-hand-sparkles", notes: "fa-feather-pointed"
};

/** Status chip icons; "good" statuses are drawn teal, the others red. */
export const STATUS_ICON = {
  poison: "fa-skull-crossbones", stun: "fa-star-half-stroke", confusion: "fa-spiral", wound: "fa-droplet", fear: "fa-ghost",
  freeze: "fa-snowflake", blind: "fa-eye-slash", silence: "fa-comment-slash", burn: "fa-fire", ko: "fa-bed", prone: "fa-person-falling",
  dead: "fa-skull"
};

let MEDAL = null;
let CORNER = null;
const RINGS = {};

/** Handlebars partials used by the sheet (registered once at init). */
export const SHEET_PARTIALS = {
  "tws-item-row": `systems/${SYSTEM_ID}/templates/actor/parts/item-row.hbs`,
  "tws-item-icon": `systems/${SYSTEM_ID}/templates/actor/parts/item-icon.hbs`,
  "tws-eq-card": `systems/${SYSTEM_ID}/templates/actor/parts/eq-card.hbs`,
  "tws-ammo-pill": `systems/${SYSTEM_ID}/templates/actor/parts/ammo-pill.hbs`
};

export class ChampionSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-champion", "tws-look-hud"],
    position: { width: 710, height: 750 },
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
      collapseFavourites: ChampionSheet.#onCollapseFavourites,
      favourite: ChampionSheet.#onFavourite,
      useItem: ChampionSheet.#onUseItem,
      attune: ChampionSheet.#onAttune,
      castItemSpell: ChampionSheet.#onCastItemSpell,
      unequip: ChampionSheet.#onUnequip,
      equip: ChampionSheet.#onEquip,
      durability: ChampionSheet.#onDurability,
      twoHands: ChampionSheet.#onTwoHands,
      ammo: ChampionSheet.#onAmmo,
      editItem: ChampionSheet.#onEditItem,
      deleteItem: ChampionSheet.#onDeleteItem,
      expand: ChampionSheet.#onExpand,
      boon: ChampionSheet.#onBoon,
      fxToggle: ChampionSheet.#onFxToggle,
      fxEdit: ChampionSheet.#onFxEdit,
      fxDelete: ChampionSheet.#onFxDelete,
      fxNew: ChampionSheet.#onFxNew,
      reaction: ChampionSheet.#onReaction,
      advance: ChampionSheet.#onAdvance
    }
  };

  /** The player's System theme setting wins over Foundry's (see module/theme.mjs). */
  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/actor/champion.hbs` }
  };

  /** Active section ribbon. */
  section = "combat";

  /** Edit mode: fields become inputs; clicks no longer roll. */
  editing = false;

  /** Item ids whose description row is expanded. */
  open = new Set();

  /** True while a Favourites entry is being dragged (dropping it elsewhere on the sheet unpins it). */
  #dragFromFav = false;

  /** Window title: just the Champion name (the mock-up has no type prefix). */
  /**
   * Shrink to fit when the sheet opens (user, 2026-12-04): if the full-size sheet doesn't fit the screen,
   * the whole window is scaled down (position.scale), never below 60% and never above 100%.
   * Measured like Foundry's own hotbar/chat: viewport ÷ Interface Scale, leaving the sidebar and a margin free.
   */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    // every time the sheet opens (the sheet object is reused between openings)
    if (options.isFirstRender) {
      try {
        // opens at the normal size, scaled down to fit; a manual resize lasts until the sheet is closed
        const { width, height } = this.constructor.DEFAULT_OPTIONS.position;
        const pos = options.position ?? (options.position = {});
        Object.assign(pos, { width, height, left: undefined, top: undefined, scale: ChampionSheet.fitScale(width, height) });
      } catch (err) { console.error("twilight-sword | sheet scale", err); }
    }
  }

  /** Scale (0.6–1) at which a width × height window fits the free part of the screen. */
  static fitScale(width, height) {
    const ui0 = game.settings.get("core", "uiConfig")?.uiScale || 1;
    const sidebar = (ui.sidebar?.element?.getBoundingClientRect?.().width ?? 0) / ui0;
    const freeW = window.innerWidth / ui0 - sidebar - 24;
    const freeH = window.innerHeight / ui0 - 24;
    const s = Math.min(1, freeW / (Number(width) || 710), freeH / (Number(height) || 750));
    return Math.round(Math.max(0.6, s) * 100) / 100;
  }

  get title() {
    return this.actor.name;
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
    MEDAL ??= medalSVG("");
    CORNER ??= cornerSVG();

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
        statuses.push({ id, label: i18n.localize(`TWS.Status.${id}`), icon: STATUS_ICON[id], good: false,
          rounds: rounds ? i18n.format("TWS.Sheet.rounds", { n: rounds }) : "" });
      }
    }
    // other effects on the Champion (content: spells, Way abilities…) show as chips too; teal when they only help
    const edges = sys.edges ?? [];
    for (const effect of actor.effects) {
      if (!effect.active || [...effect.statuses].some(id => STATUS_ICON[id])) continue;
      const mine = edges.filter(e => e.uuid === effect.uuid);
      if (!effect.isTemporary && !mine.length) continue;
      const d = effect.duration ?? {};
      const rounds = d.units === "rounds" && d.value ? d.value : (d.rounds || 0);
      statuses.push({ effectId: effect.id, label: effect.name, img: effect.img, good: mine.length > 0 && mine.every(e => e.type === "adv"),
        rounds: rounds ? i18n.format("TWS.Sheet.rounds", { n: rounds }) : "" });
    }

    // Endure HOT / COLD at the end of the Statuses row (approved mock-up sheet-extras v1, 2026-12-19)
    const endure = [];
    {
      const src = endureSources(actor);
      for (const k of ["hot", "cold"]) {
        const from = src.filter(s => (Number(s[k]) || 0) > 0);
        const n = from.reduce((t, s) => t + (Number(s[k]) || 0), 0);
        if (n > 0) endure.push({ k, n, icon: k === "hot" ? "fa-fire" : "fa-snowflake", label: i18n.localize(`TWS.Endure.${k}`),
          tip: from.map(s => `${s.name} ${s[k]}`).join(" · ") });
      }
    }

    const enrich = html => foundry.applications.ux.TextEditor.implementation.enrichHTML(html ?? "", { secrets: actor.isOwner, relativeTo: actor });
    const slotsPct = sys.slots.max ? Math.min(100, Math.round(100 * sys.slots.used / sys.slots.max)) : 0;
    const stamina = Array.from({ length: sys.stamina.max }, (_, i) => ({ on: i < sys.stamina.value }));
    const tab = this.section;

    // items
    const dura = durabilityOn();
    const views = new Map();
    for (const item of [...actor.items].sort(bySort)) views.set(item.id, await itemView(item, { open: this.open, dura, enrich }));
    const of = (...types) => [...views.values()].filter(v => types.includes(v.type));
    const lists = {
      worn: of("armor").filter(v => v.worn),
      spells: of("spell"), feats: of("feat")
    };
    // the Champion's Equip slots (3 by default), 3 cards per row (approved mock-up batch-b, 2026-12-04):
    // a heavy weapon takes two slots; two identical small weapons share one slot as a split card (book p. 62)
    const maxSlots = Number(sys.equipSlots) || 3;
    const eq = [...actor.items].filter(i => (i.type === "weapon" || i.type === "gear") && i.system.equipped).sort(bySort);
    const eqSlots = [], waiting = new Map();
    let unit = 0;
    const ringOf = kind => RINGS[kind] ??= ringSVG(kind);
    for (const it of eq) {
      const item = views.get(it.id);
      if (!item) continue;
      const small = it.type === "weapon" && it.system.traits?.has?.("small");
      const key = String(it.name ?? "").toLowerCase();
      const mate = small ? waiting.get(key) : null;
      if (mate) { mate.pair = [mate.item, item]; mate.item = null; mate.cls = ""; waiting.delete(key); continue; }
      const width = item.heavy ? 2 : 1;
      if (unit + width > maxSlots) continue;
      const card = { item, ring: ringOf(item.ring ?? "day"), cls: width > 1 ? "tws-eq-heavy" : "" };
      eqSlots.push(card);
      if (small) waiting.set(key, card);
      unit += width;
    }
    for (; unit < maxSlots; unit++) eqSlots.push({ item: null, cls: "", ring: "" });
    const invGroups = [
      { title: i18n.localize("TWS.Sheet.weapArmor"), kind: "tws-night", items: of("weapon", "armor") },
      { title: i18n.localize("TWS.Sheet.gear"), kind: "tws-day", items: of("gear") },
      { title: i18n.localize("TWS.Sheet.consumables"), kind: "tws-day", items: of("consumable") },
      { title: i18n.localize("TWS.Sheet.ingredients"), kind: "tws-night", items: of("ingredient"), note: i18n.localize("TWS.Sheet.noSlots") }
    ];
    const favourites = [...actor.items].filter(i => i.system.favorite)
      .sort((a, b) => (a.system.favoriteSort - b.system.favoriteSort) || bySort(a, b)).map(i => views.get(i.id));

    Object.assign(context, {
      editing: this.editing && this.isEditable, owner: this.isEditable, heartsNeg: (Number(this.actor.system.hearts?.value) || 0) < 0,
      reaction: (() => {
        const max = Math.max(1, Number(sys.reactions?.max) || 1), left = Math.min(max, Number(sys.reactions?.value) || 0);
        return { left, pips: Array.from({ length: max }, (_, k) => k < left),
          tip: i18n.format(left > 0 ? "TWS.Sheet.reactionOn" : "TWS.Sheet.reactionOff", { n: left, max }) };
      })(),
      boonLabel: i18n.format("TWS.Boon.open", { n: Number(sys.boon?.value) || 0 }),
      medal: MEDAL, corner: CORNER, flourish: FLOURISH,
      corners: ["tl", "tr", "bl", "br"],
      sys, abilities, statuses, stamina, endure,
      kinLabel: i18n.localize(KINS[sys.kin] ?? ""),
      waysLabel: [sys.ways.primary, sys.ways.secondary].filter(Boolean).map(w => i18n.localize(WAYS[w])).join(" · "),
      kinOptions: Object.fromEntries(Object.entries(KINS).map(([k, v]) => [k, i18n.localize(v)])),
      wayOptions: Object.fromEntries(Object.entries(WAYS).map(([k, v]) => [k, i18n.localize(v)])),
      advReady: (sys.advancement?.pending ?? 0) > 0,
      section: tab, sectionTitle: i18n.localize(`TWS.Sheet.section.${tab}`),
      lists, eqSlots, invGroups, favourites, invContext: tab === "inventory",
      slotsPct, bioHTML: await enrich(sys.biography), notesHTML: await enrich(sys.notes),
      collapsed: !!actor.getFlag(SYSTEM_ID, "favouritesCollapsed"),
      fx: tab === "effects" ? this.#effectsView() : null
    });
    return context;
  }

  /**
   * Effects section (approved mock-up `mockups/effects-tab.html` v1, 2026-12-05): every Active Effect on the Champion
   * (statuses, temporary, lasting, from items) plus the effect lines in force, with the book's caps.
   */
  #effectsView() {
    return effectsView(this.actor, { caps: true });
  }

  /* ---------------------------------------- render */

  /** Right-click a magic item's spell chip: open the item's copy of the spell (left-click casts; user, 2026-12-19). */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("contextmenu", ev => {
      const chip = ev.target.closest?.(".tws-mi-chips .tws-is-chip[data-index]");
      const item = chip ? this.#itemFrom(chip) : null;
      if (item) {
        ev.preventDefault();
        ev.stopPropagation();
        import("../data/item-spell.mjs").then(m => m.openLineSpell(item, Number(chip.dataset.index))).catch(err => console.error("twilight-sword | open spell", err));
        return;
      }
      this.#itemMenu(ev);
    });
  }

  /** Right-click any item (row, equipped card, favourite): its pills as a menu (approved mock-up sheet-extras v1). */
  #itemMenu(ev) {
    try {
      if (ev.target.closest?.("input, textarea, select, a, .tws-rdesc")) return;
      const holder = ev.target.closest?.("[data-item-id]");
      const item = holder ? this.#itemFrom(holder) : null;
      if (!item) return;
      ev.preventDefault();
      ev.stopPropagation();
      openItemMenu(item, { x: ev.clientX, y: ev.clientY }, {
        owner: this.isEditable, open: this.open.has(item.id),
        run: (action, click) => {
          const a = this.options.actions?.[action];
          const fn = typeof a === "function" ? a : a?.handler;
          return fn?.call(this, click, holder);
        }
      });
    } catch (err) { console.error("twilight-sword | item menu", err); }
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#shownSection = this.section;
    const el = this.element;
    el.classList.toggle("tws-editing", context.editing);

    // an empty Champion: the creator fills it (system.md §11.38)
    el.querySelector(".tws-mk-blank")?.remove();
    if (isBlankChampion(this.actor)) {
      const wc = el.querySelector(".window-content");
      wc?.insertAdjacentHTML("afterbegin", `<div class="tws-mk-blank"><button type="button" class="tws-mk-next"><i class="fa-solid fa-wand-magic-sparkles" inert></i>${foundry.utils.escapeHTML(game.i18n.localize("TWS.Creator.openCreator"))}</button></div>`);
      wc?.querySelector(".tws-mk-blank button")?.addEventListener("click", () => openCreator(this.actor));
    }

    // Edit toggle icon
    const lock = el.querySelector(".tws-edit-toggle");
    if (lock) {
      lock.classList.toggle("fa-lock", !context.editing);
      lock.classList.toggle("fa-lock-open", context.editing);
      const tip = game.i18n.localize(context.editing ? "TWS.Sheet.editOff" : "TWS.Sheet.editOn");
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

    // an open BOON pop-up follows the new values
    this.#drawBoon();
  }

  /* ---------------------------------------- BOON pop-up (approved mock-up batch2 v3.1)
     Frameless panel under the BOON box, kept on the window (outside the re-rendered content).
     − / + give or take BOON (max 1); "Use BOON: recover all Stamina". Click outside or Esc closes. */

  #boonOpen = false;
  #boonOutside = null;
  #boonKeys = null;

  /** Draw (or remove) the BOON pop-up to match #boonOpen. Never throws. */
  #drawBoon() {
    try {
      const el = this.element;
      el?.querySelector(":scope > .tws-boonpop")?.remove();
      const anchor = el?.querySelector(".tws-boonbtn");
      if (!this.#boonOpen || !anchor || !this.isEditable) { this.#unbindBoon(); return; }
      anchor.setAttribute("aria-expanded", "true");
      const L = k => game.i18n.localize(k);
      const boon = Number(this.actor.system.boon?.value) || 0;
      const p = document.createElement("div");
      p.className = "tws-boonpop tws-skin tws-look-hud";
      p.setAttribute("role", "dialog");
      p.setAttribute("aria-label", L("TWS.Boon.title"));
      p.innerHTML = `<div class="tws-bp"><div class="tws-bp-ribw"><div class="tws-bp-rib"><span><i class="fa-solid fa-clover" inert></i>${L("TWS.Boon.title")}</span></div></div>
        <div class="tws-bp-row">
          <button type="button" class="tws-rnd tws-minus" data-bp="remove" aria-label="${L("TWS.Boon.remove")}"${boon < 1 ? " disabled" : ""}>−</button>
          <span class="tws-bp-val"><i class="fa-solid fa-clover" inert></i>${boon}<small>/ 1</small></span>
          <button type="button" class="tws-rnd tws-plus" data-bp="give" aria-label="${L("TWS.Boon.give")}"${boon >= 1 ? " disabled" : ""}>+</button></div>
        <span class="tws-bp-who">${L("TWS.Boon.who")}</span><hr>
        <button type="button" class="tws-bp-use" data-bp="stamina"${boon < 1 ? " disabled" : ""}><i class="fa-solid fa-bolt" inert></i><span>${L("TWS.Boon.useA")} <b>${L("TWS.Boon.useB")}</b></span></button>
        <p class="tws-bp-hint" style="margin:0"><i class="fa-solid fa-dice-d20" inert></i><span>${L("TWS.Boon.hintA")} <b><i class="fa-solid fa-clover" inert></i></b> ${L("TWS.Boon.hintB")}</span></p></div>`;
      // under the BOON box, centred; the window may be scaled (shrink-to-fit)
      const scale = this.position?.scale || 1;
      const er = el.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
      p.style.left = `${(ar.left + ar.width / 2 - er.left) / scale - 143}px`;
      p.style.top = `${(ar.bottom - er.top) / scale + 2}px`;
      el.append(p);
      p.addEventListener("click", ev => this.#onBoonPopClick(ev));
      if (!this.#boonOutside) {
        this.#boonOutside = ev => { if (!ev.target.closest?.(".tws-boonpop, .tws-boonbtn")) this.#closeBoon(); };
        this.#boonKeys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); this.#closeBoon(); } };
        document.addEventListener("pointerdown", this.#boonOutside, true);
        document.addEventListener("keydown", this.#boonKeys, true);
      }
    } catch (err) { console.error("twilight-sword | BOON pop-up", err); }
  }

  #closeBoon() {
    this.#boonOpen = false;
    closeItemMenu();
    this.element?.querySelector(".tws-boonbtn")?.setAttribute("aria-expanded", "false");
    this.#drawBoon();
  }

  #unbindBoon() {
    if (this.#boonOutside) document.removeEventListener("pointerdown", this.#boonOutside, true);
    if (this.#boonKeys) document.removeEventListener("keydown", this.#boonKeys, true);
    this.#boonOutside = this.#boonKeys = null;
  }

  async #onBoonPopClick(ev) {
    const b = ev.target.closest("button[data-bp]");
    if (!b || b.disabled || !this.isEditable) return;
    const sys = this.actor.system;
    const boon = Number(sys.boon?.value) || 0;
    switch (b.dataset.bp) {
      case "give": if (boon < 1) await this.actor.update({ "system.boon.value": 1 }); break;
      case "remove": if (boon > 0) await this.actor.update({ "system.boon.value": 0 }); break;
      case "stamina":
        if (boon < 1) return ui.notifications.warn("TWS.Boon.none", { localize: true });
        await this.actor.update({ "system.boon.value": 0, "system.stamina.value": Number(sys.stamina?.max) || 0 });
        ui.notifications.info("TWS.Boon.staminaDone", { localize: true });
        this.#closeBoon();
        break;
    }
  }

  static #onBoon() {
    if (!this.isEditable) return;
    this.#boonOpen = !this.#boonOpen;
    this.#drawBoon();
  }

  /* ---------------------------------------- keep every list where it was on re-render */

  /** Scrolling lists inside the sheet (several share a class, so Foundry's `scrollable` can't cover them). */
  /** The section the sheet showed at its last render. */
  #shownSection = null;

  static SCROLLERS = ".tws-rows, .tws-invcol, .tws-favs, .tws-parch, .tws-tab-combat";

  _preSyncPartState(partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state);
    try { state.twsSection = this.#shownSection; state.twsScroll = [...priorElement.querySelectorAll(ChampionSheet.SCROLLERS)].map(el => [el.className, el.scrollTop]); }
    catch (err) { state.twsScroll = []; }
  }

  _syncPartState(partId, newElement, priorElement, state) {
    super._syncPartState(partId, newElement, priorElement, state);
    try {
      const same = state.twsSection === this.section;
      this.#shownSection = this.section;
      if (!same) return; // a new section opens at the top
      const now = [...newElement.querySelectorAll(ChampionSheet.SCROLLERS)];
      (state.twsScroll ?? []).forEach(([cls, top], i) => { const el = now[i]; if (el && el.className === cls && top) el.scrollTop = top; });
    } catch (err) { console.error("twilight-sword | keep scroll", err); }
  }

  /**
   * Close at once (user, 2026-12-04). Foundry's close animation measures the scaled window, sets that as its size and
   * waits up to 1 s for a max-height transition the sheet's minimum size blocks: a shrunken empty frame lingered.
   */
  close(options = {}) {
    return super.close({ ...options, animate: false });
  }

  _onClose(options) {
    this.#boonOpen = false;
    closeItemMenu();
    this.#unbindBoon();
    super._onClose(options);
  }

  /** Re-render open sheets (world setting onChange). */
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

  /** Advance! tag on HOPE: the Advancement pop-up. */
  static #onAdvance(event) {
    return advance(this.document, { event });
  }

  /** Reaction pip: uses one while any is left; with none left, gives them all back. */
  static async #onReaction() {
    if (!this.isEditable) return;
    const sys = this.actor.system;
    const used = Number(sys.reactions?.used) || 0, left = Number(sys.reactions?.value) || 0;
    await this.actor.update({ "system.reactions.used": left > 0 ? used + 1 : 0 });
  }

  static #onToggleEdit() {
    this.editing = !this.editing;
    this.render();
  }

  /** +/− buttons: data-path, data-delta; clamps to 0..max (data-max path optional). */
  /**
   * Typed Hearts (batch E): no lower limit (core p. 49), never above the maximum. Batch I (user, 2026-12-10): "-2" takes 2
   * away, "+2" adds 2, "5" sets 5; an unchanged box keeps the current value.
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const v = data.system?.hearts?.value;
    if (v !== undefined) {
      const cur = Number(this.actor.system.hearts?.value) || 0;
      const n = String(v).trim() === String(cur) ? cur : typedValue(v, cur);
      if (n === null) delete data.system.hearts.value;
      else {
        const max = Number(this.actor.system.hearts?.max);
        data.system.hearts.value = Number.isFinite(max) ? Math.min(max, n) : n;
      }
    }
    return data;
  }

  static async #onAdjust(event, target) {
    if (!this.isEditable) return;
    const path = target.dataset.path, delta = Number(target.dataset.delta) || 0;
    const cur = Number(foundry.utils.getProperty(this.actor, path)) || 0;
    const maxPath = target.dataset.max;
    const max = maxPath ? Number(foundry.utils.getProperty(this.actor, maxPath)) : Infinity;
    // Hearts may go below 0 (data-neg, core p. 49); everything else stops at 0
    const floor = target.dataset.neg ? -Infinity : 0;
    const next = Math.max(floor, Math.min(Number.isFinite(max) ? max : Infinity, cur + delta));
    if (next !== cur) await this.actor.update({ [path]: next });
  }

  static async #onRollAbility(event, target) {
    if (this.editing) return;
    const key = target.closest("[data-ability]")?.dataset.ability;
    if (!key) return;
    return this.actor.rollCheck(key, { dialog: event.shiftKey, event });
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
    const id = target.dataset.status;
    if (id) await this.actor.toggleStatusEffect(id, { active: false });
  }

  /* Effects section: on/off, edit (Foundry's own effect editor), delete, new. Owners only (no GM relay needed). */
  static async #onFxToggle(event, target) {
    if (!this.isEditable) return;
    const e = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid ?? "");
    if (e) await e.update({ disabled: !e.disabled });
  }

  static async #onFxEdit(event, target) {
    const e = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid ?? "");
    e?.sheet?.render({ force: true });
  }

  static async #onFxDelete(event, target) {
    if (!this.isEditable) return;
    const e = await fromUuid(target.closest("[data-uuid]")?.dataset.uuid ?? "");
    if (e) await e.deleteDialog();
  }

  static async #onFxNew() {
    if (!this.isEditable) return;
    const [e] = await this.actor.createEmbeddedDocuments("ActiveEffect", [{ name: game.i18n.localize("TWS.FxList.newName"), img: "icons/svg/aura.svg" }]);
    e?.sheet?.render({ force: true });
  }

  /** Combat buttons: Initiative, Unarmed, Dodge (AGL), Parry (STR), Short Rest, Rest, Forage, Craft. */
  static #onCombatButton(event, target) {
    if (target.disabled) return;
    const kind = target.dataset.kind;
    const actor = this.actor;
    const o = { dialog: event.shiftKey, event };
    if (kind === "initiative") return actor.rollInitiativeCard();
    if (kind === "unarmed") return actor.rollUnarmed(o);
    if (kind === "dodge") return actor.rollCheck("agl", { ...o, reason: "dodge" });
    if (kind === "parry") return actor.rollCheck("str", { ...o, reason: "parry" });
    if (kind === "shortRest") return shortRest(actor, { event });
    if (kind === "rest") return longRest(actor, { event });
    if (kind === "forage") return forage(actor, { event });
    if (kind === "craft") return craft(actor, { event });
  }

  /* ---------------------------------------- item actions */

  /** The item of the row/card/favourite the event came from. */
  #itemFrom(target) {
    const id = target.closest("[data-item-id]")?.dataset.itemId;
    return id ? this.actor.items.get(id) : null;
  }

  static async #onFavourite(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    const on = !item.system.favorite;
    const last = Math.max(0, ...this.actor.items.filter(i => i.system.favorite).map(i => i.system.favoriteSort));
    await item.update({ "system.favorite": on, ...(on ? { "system.favoriteSort": last + 1 } : {}) });
  }

  /** Clicking an item's icon uses it: weapons attack, spells are cast, feats and gear post their description. */
  static async #onUseItem(event, target) {
    const item = this.#itemFrom(target);
    if (!item) return;
    return item.use({ dialog: event.shiftKey, event });
  }

  /**
   * Attune to a magic weapon or gear (core p. 101): by hand only, one Champion per item. Once on, only the GM can
   * take it off or move it to another Champion.
   */
  static async #onAttune(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    const to = item.system.attunedTo ?? "", me = this.actor.uuid;
    if (to && !game.user.isGM) return ui.notifications.warn(to === me ? "TWS.Magic.gmUntick" : "TWS.Magic.otherAttuned", { localize: true });
    return item.update({ "system.attunedTo": to === me ? "" : me });
  }

  /** A spell chip under a magic item: cast it (no roll, no Stamina), once until a Rest. */
  static async #onCastItemSpell(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    const { castFromItem } = await import("../dice/roll.mjs");
    return castFromItem(this.actor, item, Number(target.dataset.index));
  }

  static async #onUnequip(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    await item.update(item.type === "armor" ? { "system.worn": false } : { "system.equipped": false });
  }

  /** Equip a weapon/gear (max 3, else a warning) or wear an armor (the one worn before comes off). */
  static async #onEquip(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    return this.#equip(item);
  }

  /** Shared by the Equip button and drops on the equipped slots / Armor worn. */
  async #equip(item) {
    if (item.type === "armor") {
      const others = this.actor.items.filter(i => i.type === "armor" && i.system.worn && i.id !== item.id).map(i => ({ _id: i.id, "system.worn": false }));
      return this.actor.updateEmbeddedDocuments("Item", [...others, { _id: item.id, "system.worn": true }]);
    }
    if (!["weapon", "gear"].includes(item.type)) return ui.notifications.warn("TWS.Sheet.onlyWeapons", { localize: true });
    if (item.system.equipped) return null;
    // book rule: a heavy weapon counts as two equipped weapons, two identical small weapons as one
    const after = equippedCount([...this.actor.items.filter(i => i.id !== item.id).map(i => ({ type: i.type, name: i.name, key: i.flags?.["twilight-sword"]?.key, system: i.system })),
      { type: item.type, name: item.name, key: item.flags?.["twilight-sword"]?.key, system: { ...item.system, traits: item.system.traits, equipped: true } }], this.actor.system.equipSlots);
    if (after.over) return ui.notifications.warn(game.i18n.format("TWS.Sheet.slotsFull", { n: after.max }));
    return item.update({ "system.equipped": true });
  }

  /** Versatile weapon: hold it in one or both hands (core p. 62). */
  static async #onTwoHands(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    return item.update({ "system.twoHands": !item.system.twoHands });
  }

  /** Durability test (optional rule, p. 73): D12 above the durability breaks the weapon, otherwise −1. */
  static async #onDurability(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    return testDurability(this.actor, item);
  }

  /**
   * Ammunition list under the pill (approved mock-up batch-b, 2026-12-04): the Champion's Gear of category Ammunition
   * with quantities, and "None". Appended to <body> so scrolling lists and the scaled window can't clip it.
   */
  static #onAmmo(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    document.querySelector(".tws-ammo-pop")?.remove();
    const L = k => game.i18n.localize(k);
    const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
    const cur = ammoOf(item)?.id ?? null;
    const kinds = this.actor.items.filter(i => i.type === "gear" && i.system.category === "ammunition").sort(bySort);
    const pop = document.createElement("div");
    pop.className = `tws-app tws-skin tws-look-hud tws-ammo-pop${themeCls()}`;
    const opt = i => { const n = Number(i.system.quantity) || 0;
      return `<button type="button" role="menuitemradio" data-ammo="${i.id}" aria-checked="${cur === i.id}"${n ? "" : ' class="tws-empty-ammo"'}><i class="fa-solid ${cur === i.id ? "fa-circle-dot" : "fa-circle"}" inert></i>${esc(i.name)}<b>×${n}</b></button>`; };
    pop.innerHTML = `<div class="tws-status-menu tws-ammo-menu" role="menu" aria-label="${esc(L("TWS.Ammo.label"))}">${kinds.map(opt).join("")}`
      + (kinds.length ? "" : `<p class="tws-ammo-hint">${esc(L("TWS.Ammo.noneOwned"))}</p>`)
      + `<button type="button" role="menuitemradio" data-ammo="" aria-checked="${cur == null}" class="tws-ammo-none"><i class="fa-solid fa-ban" inert></i>${esc(L("TWS.Ammo.none"))}</button></div>`;
    const r = target.getBoundingClientRect();
    Object.assign(pop.style, { position: "fixed", left: `${Math.max(8, Math.min(window.innerWidth - 216, r.left))}px`, top: `${r.bottom}px`, zIndex: 9000 });
    document.body.append(pop);
    const menu = pop.firstElementChild;
    if (r.bottom + menu.offsetHeight + 12 > window.innerHeight) pop.style.top = `${Math.max(8, r.top - menu.offsetHeight - 8)}px`;
    target.setAttribute("aria-expanded", "true");
    const close = () => {
      pop.remove();
      target.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
    };
    const outside = ev => { if (!pop.contains(ev.target)) close(); };
    const keys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); } };
    pop.addEventListener("click", async ev => {
      const b = ev.target.closest("button[data-ammo]");
      if (!b) return;
      close();
      await item.update({ "system.ammo.itemId": b.dataset.ammo });
    });
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector("button"))?.focus();
  }

  static #onEditItem(event, target) {
    this.#itemFrom(target)?.sheet.render({ force: true });
  }

  static async #onDeleteItem(event, target) {
    const item = this.#itemFrom(target);
    if (!item || !this.isEditable) return;
    await item.deleteDialog();
  }

  static #onExpand(event, target) {
    // row click: leave the open description alone (text selection, links)
    if (target.classList.contains("tws-row") && event.target.closest(".tws-rdesc, a, input, select, textarea")) return;
    const item = this.#itemFrom(target);
    if (!item) return;
    if (this.open.has(item.id)) this.open.delete(item.id); else this.open.add(item.id);
    this.render();
  }

  /* ---------------------------------------- drag & drop */

  async _onDragStart(event) {
    this.#dragFromFav = !!event.currentTarget.closest?.("[data-fav]");
    return super._onDragStart(event);
  }

  /**
   * Drops of this Champion's own items:
   * Favourites column → pin (and reorder); equipped slot → equip; Armor worn → wear;
   * a Favourite dropped anywhere else on the sheet → unpin. Items from elsewhere are created as usual.
   */
  async _onDropItem(event, item) {
    if (!this.actor.isOwner || !this.isEditable) return null;
    const own = item.parent?.uuid === this.actor.uuid;
    const zone = event.target.closest?.("[data-drop-zone], [data-eq-slot]");
    const fromFav = this.#dragFromFav;
    this.#dragFromFav = false;
    if (!own) {
      // a weapon's origin (Monster loot / bought at a shop, p. 73): before its durability is rolled
      const { weaponOrigin, originData } = await import("../data/weapon-origin.mjs");
      const origin = await weaponOrigin(item, event);
      let created;
      if (origin) {
        const keepId = !this.actor.items.has(item.id);
        created = await Item.implementation.create(originData(item, origin, { keepId }), { parent: this.actor, keepId });
      } else created = await super._onDropItem(event, item);
      // a loot chip from the Monster parts card carries its rolled quantity (1D8 arrows)
      const qty = await takeLootQty(item.uuid);
      const made = Array.isArray(created) ? created[0] : created;
      if (qty && made?.update) await made.update({ "system.quantity": qty });
      if (created && zone) await this.#applyZone(zone, created, event);
      return created;
    }
    if (zone) return this.#applyZone(zone, item, event);
    if (fromFav) return item.update({ "system.favorite": false });
    return super._onDropItem(event, item);
  }

  async #applyZone(zone, item, event) {
    if (zone.dataset.dropZone === "favs") {
      const favs = this.actor.items.filter(i => i.system.favorite && i.id !== item.id)
        .sort((a, b) => (a.system.favoriteSort - b.system.favoriteSort) || bySort(a, b));
      const overId = event.target.closest?.("[data-fav]")?.dataset.itemId;
      const at = overId ? favs.findIndex(i => i.id === overId) : favs.length;
      favs.splice(at < 0 ? favs.length : at, 0, item);
      const updates = favs.map((i, n) => ({ _id: i.id, "system.favorite": true, "system.favoriteSort": n + 1 }));
      return this.actor.updateEmbeddedDocuments("Item", updates);
    }
    if (zone.dataset.dropZone === "armor") {
      if (item.type !== "armor") return ui.notifications.warn("TWS.Sheet.onlyArmor", { localize: true });
      return this.#equip(item);
    }
    if ("eqSlot" in zone.dataset) {
      if (!["weapon", "gear"].includes(item.type)) return ui.notifications.warn("TWS.Sheet.onlyWeapons", { localize: true });
      return this.#equip(item);
    }
    return null;
  }

  static async #onCollapseFavourites() {
    const cur = !!this.actor.getFlag(SYSTEM_ID, "favouritesCollapsed");
    if (this.isEditable) await this.actor.setFlag(SYSTEM_ID, "favouritesCollapsed", !cur);
  }
}
