/**
 * Party sheet (approved mock-up mockups/npc-party.html v3, batch G 2026-12-10): banner with the members (Champions and
 * NPCs dragged in), tabs Inventory | Journal. The party belongs to the GM; players act through the GM relay (party.mjs).
 * The HTML is built here (escaped, localized); the template is just {{{html}}}.
 */
import { SYSTEM_ID, ABILITY_KEYS, KINS, WAYS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "../sheets/art.mjs";
import { itemView, durabilityOn, bySort } from "../sheets/item-view.mjs";
import * as P from "./party.mjs";
import { partyRest } from "../rest/rest.mjs";
import { boonAtRandom } from "../creator/creator.mjs";
import * as JY from "../journey/journey.mjs";
import { rollsPerDay, clampLevel } from "../journey/journey-math.mjs";
import { journeyOn } from "../journey/weather.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const DEFAULT_IMG = /mystery-man|item-bag/;

export class PartySheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-party"],
    position: { width: 680, height: 800 },
    window: { resizable: true, icon: "fa-solid fa-campground" },
    form: { submitOnChange: true },
    actions: {
      ptTab: PartySheet.#onTab,
      partyRest: PartySheet.#onPartyRest,
      partyBoon: PartySheet.#onBoon,
      openMember: PartySheet.#onOpenMember,
      removeMember: PartySheet.#onRemoveMember,
      memberAdjust: PartySheet.#onMemberAdjust,
      memberRoll: { handler: PartySheet.#onMemberRoll, buttons: [0] },
      background: PartySheet.#onBackground,
      takeZin: PartySheet.#onTakeZin,
      split: PartySheet.#onSplit,
      qtyStep: PartySheet.#onQtyStep,
      takeItem: PartySheet.#onTakeItem,
      takeMulti: PartySheet.#onTakeMulti,
      editItem: PartySheet.#onEditItem,
      deleteItem: PartySheet.#onDeleteItem,
      expand: PartySheet.#onExpand,
      jyTravel: PartySheet.#onJyTravel,
      jyCamp: PartySheet.#onJyCamp,
      jyInn: PartySheet.#onJyInn
    }
  };

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/actor/party.hbs`, scrollable: [".tws-pt-body"] }
  };

  tab = "inventory";
  open = new Set();

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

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

  close(options = {}) { return super.close({ ...options, animate: false }); }

  /** The sheet sets its own disabled states (players use it through the GM). */
  _toggleDisabled() {}

  /** Members' sheets and items change elsewhere: re-draw when they do. */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const again = doc => {
      const a = doc?.documentName === "Item" ? doc.parent : doc;
      if (a && this.rendered && this.actor.system.members?.has?.(a.uuid)) this.render();
    };
    this.#hooks = [["updateActor", again], ["updateItem", again], ["createItem", again], ["deleteItem", again]]
      .map(([h, fn]) => [h, Hooks.on(h, fn)]);
  }

  _onClose(options) {
    super._onClose(options);
    for (const [h, id] of this.#hooks) Hooks.off(h, id);
    this.#hooks = [];
  }

  #hooks = [];

  /** Can this viewer change the party (quantities, Take)? GM, or the owner of a member. */
  get partyUser() { return game.user.isGM || P.membersOf(this.actor).some(a => a.isOwner); }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.html = await this.#bodyHTML();
    return context;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    // members' Hearts typed straight in
    for (const input of this.element.querySelectorAll("input[data-member-hearts]")) {
      input.addEventListener("change", async () => {
        const a = this.#member(input);
        if (!a?.isOwner) return;
        const max = Number(a.system.hearts?.max) || 0;
        let v = Math.trunc(Number(input.value) || 0);
        v = Math.min(max, a.type === "champion" ? v : Math.max(0, v));
        await a.update({ "system.hearts.value": v });
      });
    }
    // Journey roles (players: their own characters, through the GM)
    for (const sel of this.element.querySelectorAll("select[data-jy-role]")) {
      sel.addEventListener("change", () => JY.setRole(this.actor, sel.dataset.jyRole, sel.value));
    }
    // party quantities typed
    for (const input of this.element.querySelectorAll("input[data-qty]")) {
      input.addEventListener("change", () => this.#setQty(this.#item(input), Math.trunc(Number(input.value) || 0), input));
    }
  }

  /* ------------------------------------------------------------------ HTML */

  async #bodyHTML() {
    const party = this.actor, sys = party.system, gm = game.user.isGM;
    const members = P.membersOf(party);
    const bg = sys.background;
    const banner = `<div class="tws-pt-banner ${bg ? "tws-pt-img" : "tws-pt-plain"}"${bg ? ` style="--tws-pt-bg:url('${esc(bg)}')"` : ""}>`
      + `<h3 class="tws-pt-title"><i class="fa-solid fa-campground" inert></i><span>${esc(party.name)}</span>`
      + (gm ? `<button type="button" class="tws-tbtn" data-action="background" aria-label="${L("TWS.Party.picture")}" data-tooltip="${L("TWS.Party.picture")}"><i class="fa-solid fa-image" inert></i></button>`
        + `<span class="tws-rs-pbtns"><button type="button" class="tws-ms-btn" data-action="partyRest" data-kind="short"><i class="fa-solid fa-mug-hot" inert></i>${L("TWS.Sheet.shortRest")}</button>`
        + `<button type="button" class="tws-ms-btn" data-action="partyRest" data-kind="rest"><i class="fa-solid fa-campground" inert></i>${L("TWS.Sheet.rest")}</button>`
        + `<button type="button" class="tws-ms-btn" data-action="partyBoon"><i class="fa-solid fa-clover" inert></i>${L("TWS.Creator.boonT")}</button></span>` : "") + `</h3>`
      + `<div class="tws-pt-members">${members.map(a => this.#memberHTML(a)).join("")}`
      + (gm ? `<div class="tws-pt-drop"><i class="fa-solid fa-user-plus" inert></i>${L("TWS.Party.drop")}</div>` : "") + `</div></div>`;
    const tabs = `<div class="tws-pt-tabs" role="tablist">`
      + `<button type="button" class="tws-pt-tab" role="tab" data-action="ptTab" data-tab="inventory" aria-selected="${this.tab === "inventory"}"><i class="fa-solid fa-sack-xmark" inert></i>${L("TWS.Party.inventory")}</button>`
      + `<button type="button" class="tws-pt-tab" role="tab" data-action="ptTab" data-tab="journal" aria-selected="${this.tab === "journal"}"><i class="fa-solid fa-book-open" inert></i>${L("TWS.Party.journal")}</button>`
      + `<button type="button" class="tws-pt-tab" role="tab" data-action="ptTab" data-tab="journey" aria-selected="${this.tab === "journey"}"><i class="fa-solid fa-route" inert></i>${L("TWS.Journey.tab")}</button></div>`;
    const body = this.tab === "journal" ? await this.#journalHTML() : this.tab === "journey" ? this.#journeyHTML() : await this.#inventoryHTML();
    return `<div class="tws-is tws-pt-body">${banner}${tabs}${body}</div>`;
  }

  #memberHTML(a) {
    const s = a.system, can = a.isOwner, dis = can ? "" : " disabled", npc = a.type === "npc";
    const name = esc(a.name);
    const pm = (path, delta, label, max = "") => `<button type="button" class="tws-pm" data-action="memberAdjust" data-path="${path}" data-delta="${delta}"${max ? ` data-max="${max}"` : ""} aria-label="${label} · ${name}"${dis}>${delta < 0 ? "−" : "+"}</button>`;
    const hearts = `<span class="tws-pt-f tws-gold-frame"><span class="tws-pt-sock"><i class="fa-solid fa-heart tws-heart-ic" inert></i></span>`
      + pm("system.hearts.value", -1, L("TWS.Sheet.minusHeart"))
      + `<input type="number" data-member-hearts value="${esc(s.hearts.value)}" aria-label="${L("TWS.Sheet.hearts")} · ${name}"${dis}><small>/ ${esc(s.hearts.max)}</small>`
      + pm("system.hearts.value", 1, L("TWS.Sheet.plusHeart"), "system.hearts.max") + `</span>`;
    const sv = Number(s.stamina.value) || 0, sm = Number(s.stamina.max) || 0;
    const stamina = `<span class="tws-pt-f tws-pt-fs tws-gold-frame"><span class="tws-pt-sock"><i class="fa-solid fa-bolt tws-bolt-ic" inert></i></span>`
      + pm("system.stamina.value", -1, L("TWS.Sheet.minusStamina"))
      + `<span class="tws-dpips" role="img" aria-label="${L("TWS.Sheet.stamina")} ${sv}/${sm} · ${name}">${Array.from({ length: sm }, (_, k) => `<i${k < sv ? ' class="on"' : ""}></i>`).join("")}</span>`
      + pm("system.stamina.value", 1, L("TWS.Sheet.plusStamina"), "system.stamina.max") + `</span>`;
    const kin = L(KINS[s.kin] ?? "");
    const tag = npc ? `${kin} · <b>${L("TYPES.Actor.npc")}</b>${s.role ? ` · ${esc(s.role)}` : ""}`
      : [kin, ...[s.ways?.primary, s.ways?.secondary].filter(Boolean).map(w => L(WAYS[w] ?? ""))].filter(Boolean).join(" · ");
    const boon = (Number(s.boon?.value) || 0) > 0;
    const extra = npc ? `<span class="tws-pt-gap"></span>`
      : `<span class="tws-pt-hope tws-plaque" data-tooltip="${L("TWS.Sheet.hope")}" role="img" aria-label="${L("TWS.Sheet.hope")} ${esc(s.hope?.value ?? 0)}"><i class="fa-solid fa-sun" inert></i>${esc(s.hope?.value ?? 0)}</span>`
        + `<span class="tws-pt-boon tws-plaque${boon ? "" : " tws-pt-no"}" role="img" data-tooltip="${L(boon ? "TWS.Party.boonYes" : "TWS.Party.boonNo")}" aria-label="${L(boon ? "TWS.Party.boonYes" : "TWS.Party.boonNo")}"><i class="fa-solid fa-clover" inert></i></span>`;
    const abil = ABILITY_KEYS.map(k => `<button type="button" class="tws-pt-ab" data-action="memberRoll" data-ability="${k}" aria-label="${L(`TWS.Ability.${k}.long`)} ${esc(s.abilities[k].value)} · ${name}"${dis}>${L(`TWS.Ability.${k}.abbr`)}<b>${esc(s.abilities[k].value)}</b></button>`).join("");
    const z = s.zin ?? {};
    const zin = `<span class="tws-pt-zin tws-zin"><span role="img" aria-label="${L("TWS.Sheet.zinGreen")} ${esc(z.green ?? 0)}"><i class="tws-coin tws-green" inert></i>${esc(z.green ?? 0)}</span>`
      + `<span role="img" aria-label="${L("TWS.Sheet.zinBlue")} ${esc(z.blue ?? 0)}"><i class="tws-coin tws-blue" inert></i>${esc(z.blue ?? 0)}</span>`
      + `<span role="img" aria-label="${L("TWS.Sheet.zinRed")} ${esc(z.red ?? 0)}"><i class="tws-coin tws-red" inert></i>${esc(z.red ?? 0)}</span></span>`;
    const face = DEFAULT_IMG.test(a.img ?? "") ? `<i class="fa-solid ${npc ? "fa-user-shield" : "fa-user"}" inert></i>` : `<img src="${esc(a.img)}" alt="">`;
    return `<div class="tws-pt-mem" data-uuid="${esc(a.uuid)}"><span class="tws-pt-face">${face}</span>`
      + `<div class="tws-pt-l1"><span class="tws-pt-who"><button type="button" class="tws-pt-name" data-action="openMember">${name}</button><span class="tws-pt-tag">${tag}</span></span>`
      + hearts + stamina + extra
      + (game.user.isGM ? `<button type="button" class="tws-tbtn tws-del" data-action="removeMember" aria-label="${L("TWS.Party.remove")} · ${name}" data-tooltip="${L("TWS.Party.remove")}"><i class="fa-solid fa-xmark" inert></i></button>` : "")
      + `</div><div class="tws-pt-l2"><span class="tws-pt-abil">${abil}</span>${npc ? "" : zin}</div></div>`;
  }

  async #inventoryHTML() {
    const party = this.actor, z = party.system.zin ?? {}, gm = game.user.isGM, can = this.partyUser;
    const takers = can && P.receivers(party).length > 0;
    const enrich = h => foundry.applications.ux.TextEditor.implementation.enrichHTML(h ?? "", { secrets: party.isOwner, relativeTo: party });
    const dura = durabilityOn();
    const views = [];
    for (const item of [...party.items].sort(bySort)) views.push(await itemView(item, { open: this.open, dura, enrich }));
    const of = (...types) => views.filter(v => types.includes(v.type));
    const row = v => {
      const nm = esc(v.name);
      const icon = `<span class="tws-ricon"><span>${v.img ? `<img src="${esc(v.img)}" alt="">` : `<i class="fa-solid ${esc(v.icon)}" inert></i>`}</span></span>`;
      const qty = v.qty == null ? "" : `<span class="tws-pt-qty"><button type="button" class="tws-pm" data-action="qtyStep" data-delta="-1" aria-label="${L("TWS.Party.less")} · ${nm}"${can ? "" : " disabled"}>−</button>`
        + `<span class="tws-pt-x">×</span><input type="number" data-qty value="${esc(v.qty)}" min="0" aria-label="${L("TWS.Party.qty")} · ${nm}"${can ? "" : " disabled"}>`
        + `<button type="button" class="tws-pm" data-action="qtyStep" data-delta="1" aria-label="${L("TWS.Party.more")} · ${nm}"${can ? "" : " disabled"}>+</button></span>`;
      const take = takers ? `<button type="button" class="tws-pt-take" data-action="takeItem" aria-label="${L("TWS.Party.take")} · ${nm}" data-tooltip="${L("TWS.Party.take")}"><i class="fa-solid fa-hand-holding" inert></i></button>` : "";
      const tools = gm ? `<span class="tws-rtools"><button type="button" class="tws-tbtn" data-action="editItem" aria-label="${L("TWS.Sheet.edit")} · ${nm}"><i class="fa-solid fa-pen" inert></i></button>`
        + `<button type="button" class="tws-tbtn tws-del" data-action="deleteItem" aria-label="${L("TWS.Sheet.delete")} · ${nm}"><i class="fa-solid fa-trash-can" inert></i></button></span>` : "";
      return `<div class="tws-row draggable" data-item-id="${esc(v.id)}" data-action="expand">${icon}`
        + `<span class="tws-rtext"><span class="tws-rname">${nm}</span><span class="tws-rmeta">${esc(v.meta)}</span></span>${qty}${take}${tools}`
        + `<button type="button" class="tws-xbtn" data-action="expand" aria-expanded="${v.open}" aria-label="${L("TWS.Sheet.details")}"><i class="fa-solid fa-chevron-down" inert></i></button>`
        + (v.open ? `<div class="tws-rdesc">${v.desc || `<em class="tws-nodesc">${L("TWS.Sheet.noDescription")}</em>`}</div>` : "") + `</div>`;
    };
    const grp = (title, kind, items, extra = "") => `<section class="tws-invgroup"><div class="tws-pt-ghead"><div class="tws-lhead ${kind}"><span>${L(title)}</span></div>${extra}</div>`
      + `<div class="tws-rows">${items.length ? items.map(row).join("") : `<p class="tws-is-note">${L("TWS.Party.empty")}</p>`}</div></section>`;
    const ingr = of("ingredient");
    // the GM types the party's Zin; everyone else sees it
    const coin = c => {
      const label = L(`TWS.Sheet.zin${c[0].toUpperCase()}${c.slice(1)}`), n = esc(z[c] ?? 0);
      return gm ? `<label><i class="tws-coin tws-${c}" inert></i><input type="number" name="system.zin.${c}" value="${n}" min="0" aria-label="${label}"></label>`
        : `<span role="img" aria-label="${label} ${n}"><i class="tws-coin tws-${c}" inert></i>${n}</span>`;
    };
    const zinbar = `<div class="tws-pt-zinbar"><div class="tws-zin"><span class="tws-lbl">Zin</span>${coin("green")}${coin("blue")}${coin("red")}</div>`
      + (can ? `<div class="tws-ms-btns">${takers ? `<button type="button" class="tws-ms-btn" data-action="takeZin"><i class="fa-solid fa-hand-holding-dollar" inert></i>${L("TWS.Party.takeZin")}</button>` : ""}`
        + `<button type="button" class="tws-ms-btn" data-action="split"><i class="fa-solid fa-scale-balanced" inert></i>${L("TWS.Party.split")}</button></div>` : "") + `</div>`;
    return zinbar + `<div class="tws-invcol">`
      + grp("TWS.Sheet.weapArmor", "tws-night", of("weapon", "armor"))
      + grp("TWS.Sheet.gear", "tws-day", of("gear"))
      + grp("TWS.Sheet.consumables", "tws-day", of("consumable"))
      + grp("TWS.Sheet.ingredients", "tws-night", ingr, takers && ingr.length ? `<div class="tws-ms-btns"><button type="button" class="tws-ms-btn" data-action="takeMulti"><i class="fa-solid fa-basket-shopping" inert></i>${L("TWS.Party.takeMulti")}</button></div>` : "")
      + `</div>`;
  }

  /** Journey tab (approved mock-up journey v2): roles, the day, the weather as text, Travel roll / Camp / Inn. */
  #journeyHTML() {
    const party = this.actor, j = party.system.journey ?? {}, w = j.weather ?? {}, gm = game.user.isGM;
    const members = P.membersOf(party);
    const can = this.partyUser;
    const holder = uuid => members.find(a => a.uuid === uuid) ?? null;
    const role = (key, pool) => {
      const cur = holder(j[key]);
      // a player: a free role or their own character's; options: their own characters (the GM: anyone)
      const mine = pool.filter(a => gm || a.isOwner);
      const locked = !can || (!gm && cur && !cur.isOwner);
      const opts = [...new Set([...(cur ? [cur] : []), ...mine])];
      return `<select data-jy-role="${key}" aria-label="${L(`TWS.Journey.${key}`)}"${locked ? " disabled" : ""}><option value="">—</option>`
        + opts.map(a => `<option value="${esc(a.uuid)}"${cur === a ? " selected" : ""}>${esc(a.name)}</option>`).join("") + `</select>`;
    };
    const champs = members.filter(a => a.type === "champion");
    const of = rollsPerDay(!!j.guide);
    const wx = w.type
      ? `<span class="tws-jy-pill"><i class="fa-solid ${({ hot: "fa-sun", cold: "fa-snowflake", storm: "fa-cloud-bolt" })[w.type]}" inert></i><b>${L(`TWS.Journey.w.${w.type}`)} ${esc(clampLevel(w.type, w.level))}</b></span>`
        + `<span class="tws-jy-hint">${F(`TWS.Journey.hint.${w.type}${w.type === "storm" ? (clampLevel(w.type, w.level) === 1 ? "1" : "") : clampLevel(w.type, w.level)}`, { n: Math.max(0, clampLevel(w.type, w.level) - 1) })}</span>`
      : `<span class="tws-jy-hint">${L("TWS.Journey.w.none")}</span>`;
    const btn = (act, ic, label) => `<button type="button" class="tws-ms-btn" data-action="${act}"${can ? "" : " disabled"}><i class="fa-solid ${ic}" inert></i>${L(label)}</button>`;
    return `<div class="tws-jy"><section class="tws-jy-sec"><div class="tws-pt-ghead"><div class="tws-lhead tws-night"><span>${L("TWS.Journey.travel")}</span></div></div><div class="tws-jy-grid">`
      + `<span class="tws-jy-lbl">${L("TWS.Journey.leader")}</span><span class="tws-jy-line"><span class="tws-jy-role">${role("leader", champs)}</span>`
      + `<span class="tws-jy-role"><span class="tws-jy-lbl">${L("TWS.Journey.guide")}</span>${role("guide", members)}</span></span>`
      + `<span class="tws-jy-lbl">${L("TWS.Journey.day")}</span><span class="tws-jy-line"><span>${F("TWS.Journey.dayLine", { d: Math.max(1, Number(j.day) || 1), r: Number(j.roll) || 0, n: of }).replace(/^([^·]+)/, "<b>$1</b>")}</span><span>· ${F("TWS.Journey.leftN", { n: Number(j.left) || 0 })}</span></span>`
      + (journeyOn() ? `<span class="tws-jy-lbl">${L("TWS.Journey.weather")}</span><span class="tws-jy-line">${wx}</span>` : "") + `</div>`
      + `<div class="tws-jy-btns">${btn("jyTravel", "fa-dice-d20", "TWS.Journey.travelRoll")}${btn("jyCamp", "fa-campground", "TWS.Journey.camp")}${btn("jyInn", "fa-bed", "TWS.Journey.inn")}</div></section></div>`;
  }

  async #journalHTML() {
    const party = this.actor;
    const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(party.system.journal ?? "", { secrets: party.isOwner, relativeTo: party });
    return party.isOwner
      ? `<prose-mirror class="tws-pt-journal" name="system.journal" value="${esc(party.system.journal ?? "")}" toggled>${html}</prose-mirror>`
      : `<div class="tws-pt-journal">${html || `<p class="tws-is-note">${L("TWS.Party.noJournal")}</p>`}</div>`;
  }

  /* ------------------------------------------------------------------ actions */

  #member(el) {
    const uuid = el.closest("[data-uuid]")?.dataset.uuid;
    return uuid ? P.membersOf(this.actor).find(a => a.uuid === uuid) ?? null : null;
  }
  #item(el) {
    const id = el.closest("[data-item-id]")?.dataset.itemId;
    return id ? this.actor.items.get(id) : null;
  }

  static #onTab(event, target) { this.tab = target.dataset.tab; this.render(); }

  static #onOpenMember(event, target) { this.#member(target)?.sheet.render({ force: true }); }

  static async #onRemoveMember(event, target) {
    if (!game.user.isGM) return;
    const uuid = target.closest("[data-uuid]")?.dataset.uuid;
    const members = [...(this.actor.system.members ?? [])].filter(u => u !== uuid);
    await this.actor.update({ "system.members": members });
  }

  static async #onMemberAdjust(event, target) {
    const a = this.#member(target);
    if (!a?.isOwner) return;
    const path = target.dataset.path, delta = Number(target.dataset.delta) || 0;
    const cur = Number(foundry.utils.getProperty(a, path)) || 0;
    const max = target.dataset.max ? Number(foundry.utils.getProperty(a, target.dataset.max)) : Infinity;
    // Champions' Hearts may go below 0 (core p. 49); NPCs and Stamina stop at 0
    const floor = path === "system.hearts.value" && a.type === "champion" ? -Infinity : 0;
    const next = Math.max(floor, Math.min(Number.isFinite(max) ? max : Infinity, cur + delta));
    if (next !== cur) await a.update({ [path]: next });
  }

  static async #onMemberRoll(event, target) {
    const a = this.#member(target);
    if (a?.isOwner) return a.rollCheck(target.dataset.ability, { dialog: event.shiftKey, event });
  }

  static async #onBackground() {
    if (!game.user.isGM) return;
    const FP = foundry.applications.apps.FilePicker.implementation;
    new FP({ type: "image", current: this.actor.system.background ?? "", callback: path => this.actor.update({ "system.background": path || null }) }).render(true);
  }

  static #onTakeZin(event) { return P.takeZin(this.actor, event); }
  static #onPartyRest(event, target) { return partyRest(this.actor, target.dataset.kind, event); }
  static #onBoon() { return boonAtRandom(this.actor); }

  static #onJyTravel() { return JY.travelRoll(this.actor); }
  static #onJyCamp() { return JY.makeCamp(this.actor); }
  static #onJyInn() { return JY.stayAtInn(this.actor); }

  static #onSplit() { return P.splitZin(this.actor); }
  static #onTakeMulti(event) { return P.takeMultiple(this.actor, event); }
  static #onTakeItem(event, target) { const item = this.#item(target); if (item) return P.takeItem(this.actor, item, event); }

  static #onQtyStep(event, target) {
    const item = this.#item(target);
    if (!item) return;
    return this.#setQty(item, (Number(item.system.quantity) || 0) + (Number(target.dataset.delta) || 0), target);
  }

  /** New quantity (GM and party players); below 1 asks first, then removes the item. */
  async #setQty(item, qty, el) {
    if (!item || !this.partyUser) return;
    // typed field: what it showed before, moved on so that two quick edits add up; a button starts from the item
    const typed = el?.matches?.("input");
    const seen = Number(typed ? el.defaultValue : item.system.quantity);
    if (qty < 1) {
      const ok = await foundry.applications.api.DialogV2.confirm({
        window: { title: game.i18n.localize("TWS.Party.removeItemTitle") },
        content: `<p>${F("TWS.Party.removeItem", { name: item.name })}</p>`
      });
      if (!ok) { if (el?.matches?.("input")) el.value = item.system.quantity; return; }
      return P.changeQty(this.actor, item, 0, seen);
    }
    if (typed) el.defaultValue = qty;
    return P.changeQty(this.actor, item, qty, seen);
  }

  static #onEditItem(event, target) { this.#item(target)?.sheet.render({ force: true }); }
  static async #onDeleteItem(event, target) { const item = this.#item(target); if (item && game.user.isGM) await item.deleteDialog(); }

  static #onExpand(event, target) {
    if (target.classList.contains("tws-row") && event.target.closest(".tws-rdesc, a, input, select, textarea, button:not(.tws-xbtn)")) return;
    const item = this.#item(target);
    if (!item) return;
    if (this.open.has(item.id)) this.open.delete(item.id); else this.open.add(item.id);
    this.render();
  }

  /* ------------------------------------------------------------------ drops */

  /** Champions and NPCs join (GM); items from a member move into the party; other items (GM) are copied in. */
  async _onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type === "Actor") {
      if (!game.user.isGM) return null;
      const actor = await fromUuid(data.uuid);
      if (!actor || !["champion", "npc"].includes(actor.type)) return ui.notifications.warn("TWS.Party.onlyMembers", { localize: true });
      const members = new Set(this.actor.system.members ?? []);
      if (members.has(actor.uuid)) return null;
      members.add(actor.uuid);
      return this.actor.update({ "system.members": [...members] });
    }
    if (data?.type === "Item") {
      const item = await fromUuid(data.uuid);
      if (!item || item.parent?.uuid === this.actor.uuid) return null;
      if (["feat", "spell"].includes(item.type)) return ui.notifications.warn("TWS.Party.noFeats", { localize: true });
      if (item.parent) return P.depositItem(this.actor, item);
      if (!game.user.isGM) return null;
      // a weapon's origin (p. 73), kept until a Champion takes it and its durability is rolled
      const { weaponOrigin, originData } = await import("../data/weapon-origin.mjs");
      const origin = await weaponOrigin(item, event);
      const src = origin ? originData(item, origin) : item.toObject();
      delete src._id;
      return this.actor.createEmbeddedDocuments("Item", [src]);
    }
    return null;
  }
}
