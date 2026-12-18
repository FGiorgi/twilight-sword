/**
 * GM Journey panel (approved mock-up mockups/journey.html v2, 2026-12-16): docked left of the sidebar, everything
 * visible, one party at a time. Weather, lightning targets, travel table and die, day and Days left, countdowns.
 * Shown / hidden from the scene controls (Journey) or a key (J); "−" collapses it to the weather icon.
 * Everything it changes is stored on the Party, so switching party shows where that party was left.
 * v4 (2026-12-17): settings: Journey automation (world, off → no panel), Journey panel Docked / Floating and Dock
 * corner (each GM). Floating = the same panel in a normal window (drag, resize, minimize; remembers where it was).
 */
import { SYSTEM_ID } from "../config.mjs";
import { durabilityOn } from "../data/durability.mjs";
import { themeClasses } from "../theme.mjs";
import { membersOf } from "../party/party.mjs";
import * as J from "./journey-math.mjs";
import { feltWeather, journeyOn } from "./weather.mjs";
import { travelTables, rollCountdowns, weatherRound } from "./journey.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const num = v => Math.trunc(Number(v) || 0);
const WX_ICON = { "": "fa-ban", hot: "fa-sun", cold: "fa-snowflake", storm: "fa-cloud-bolt" };

const state = () => game.settings.get(SYSTEM_ID, "journeyPanel");
const mode = () => game.settings.get(SYSTEM_ID, "journeyMode");
const corner = () => game.settings.get(SYSTEM_ID, "journeyCorner");
const rectOf = id => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.width && r.height ? r : null; };
let dockedApp = null, floatingApp = null;
/** The panel in use: docked or floating. */
export const currentPanel = () => (mode() === "floating" ? (floatingApp ??= new JourneyWindow()) : (dockedApp ??= new JourneyPanel()));
const parties = () => (game.actors ?? []).filter(a => a.type === "party").sort((a, b) => a.name.localeCompare(b.name));

export class JourneyPanel extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "tws-journey-panel",
    tag: "aside",
    classes: ["tws-jp", "tws-skin", "tws-look-hud"],
    window: { frame: false, positioned: true },
    position: { width: 236, height: "auto" },
    actions: {
      smith: JourneyPanel.#onSmith,
      collapse: JourneyPanel.#onCollapse, expand: JourneyPanel.#onExpand,
      wx: JourneyPanel.#onWx, level: JourneyPanel.#onLevel, hit: JourneyPanel.#onHit,
      die: JourneyPanel.#onDie, left: JourneyPanel.#onLeft,
      newDie: JourneyPanel.#onNewDie, oneRound: JourneyPanel.#onOneRound, cdAdd: JourneyPanel.#onCdAdd, cdDel: JourneyPanel.#onCdDel, rollAll: JourneyPanel.#onRollAll
    }
  };

  static get instance() { return currentPanel(); }
  get floating() { return false; }

  newDie = 20;
  #tables = null;

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  /** The party shown: the GM's last choice, else the first one. */
  get party() {
    const all = parties();
    const uuid = game.settings.get(SYSTEM_ID, "journeyParty");
    return all.find(p => p.uuid === uuid) ?? all[0] ?? null;
  }

  async _renderHTML() {
    if (!this.#tables) this.#tables = await travelTables().catch(() => []);
    return state() === "mini" && !this.floating ? this.#miniHTML() : this.#panelHTML();
  }
  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.classList.toggle("tws-jp-is-mini", state() === "mini");
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    const el = this.element;
    el.querySelector("[data-jp=party]")?.addEventListener("change", ev => this.#pickParty(ev.currentTarget.value));
    el.querySelector("[data-jp=table]")?.addEventListener("change", ev => this.#update({ "system.journey.table": ev.currentTarget.value }));
    for (const box of el.querySelectorAll("[data-jp=worked]")) box.addEventListener("change", () => this.#setCd(box.dataset.id, { worked: box.checked }));
    el.querySelector("[data-jp=cdName]")?.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); JourneyPanel.#onCdAdd.call(this); } });
    if (this.floating) return;
    // a bottom corner follows the panel's own height too
    if (!this._sizeWatch && window.ResizeObserver) (this._sizeWatch = new ResizeObserver(() => this.dock())).observe(this.element);
    this.dock();
    requestAnimationFrame(() => this.dock());
  }

  /** Docked in its corner. */
  dock() { if (this.rendered && !this.floating) this.setPosition({}); }

  /**
   * Every position update lands docked, clear of Foundry's own parts: top right beside the sidebar, top left beside
   * the scene controls, bottom left above the players list, bottom right beside the sidebar above the hotbar line.
   */
  _updatePosition(position) {
    const p = super._updatePosition(position);
    if (!this.element || this.floating) return p;
    const box = this.element.getBoundingClientRect();
    const w = Math.round(box.width) || 236, h = Math.round(box.height) || 0;
    const sb = rectOf("sidebar"), ctl = rectOf("scene-controls"), players = rectOf("players"), hotbar = rectOf("hotbar");
    const right = sb ? sb.left : window.innerWidth;
    const left = ctl ? ctl.right : 0;
    const c = corner();
    p.left = c === "tl" || c === "bl" ? Math.round(left + 12) : Math.round(right - w - 12);
    if (c === "bl") p.top = Math.round((players ? players.top : window.innerHeight) - h - 12);
    else if (c === "br") p.top = Math.round((hotbar ? Math.min(hotbar.top, window.innerHeight) : window.innerHeight) - h - 12);
    else p.top = 12;
    // the GM's own nudge, away from the corner (negative: closer to it)
    const dx = num(game.settings.get(SYSTEM_ID, "journeyOffsetX")), dy = num(game.settings.get(SYSTEM_ID, "journeyOffsetY"));
    p.left += c === "tl" || c === "bl" ? dx : -dx;
    p.top += c === "bl" || c === "br" ? -dy : dy;
    p.left = Math.max(4, Math.min(p.left, window.innerWidth - w - 4));
    p.top = Math.max(4, Math.min(p.top, window.innerHeight - h - 4));
    return p;
  }

  /* ------------------------------------------------------------------ HTML */

  #miniHTML() {
    const w = this.party?.system.journey?.weather ?? {};
    const label = w.type ? `${game.i18n.localize(`TWS.Journey.w.${w.type}`)} ${J.clampLevel(w.type, w.level)}` : game.i18n.localize("TWS.Journey.w.none");
    return `<button type="button" class="tws-jp-mini" data-action="expand" aria-label="${L("TWS.Journey.panel")} · ${esc(label)}" data-tooltip="${L("TWS.Journey.panel")} · ${esc(label)}">`
      + `${CI(WX_ICON[w.type ?? ""] ?? "fa-ban")}${w.type ? `<b>${esc(J.clampLevel(w.type, w.level))}</b>` : ""}</button>`;
  }

  #panelHTML() {
    const party = this.party;
    const head = `<div class="tws-jp-head">${CI("fa-route")}`
      + `<select data-jp="party" aria-label="${L("TWS.Journey.party")}">${parties().map(p => `<option value="${esc(p.uuid)}"${p === party ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`
      + (this.floating ? "" : `<button type="button" class="tws-tbtn" data-action="collapse" aria-label="${L("TWS.Journey.collapse")}" data-tooltip="${L("TWS.Journey.collapse")}">${CI("fa-minus")}</button>`) + `</div>`;
    if (!party) return `${head}<p class="tws-jp-none">${L("TWS.Journey.noParty")}</p>`;
    const j = party.system.journey ?? {}, w = j.weather ?? {};
    const champs = membersOf(party).filter(a => a.type === "champion");
    const seg = (opts, on, act, labels = null) => `<span class="tws-seg">${opts.map((o, k) => `<button type="button" data-action="${act}" data-v="${esc(o)}" aria-pressed="${String(o) === String(on)}"${labels ? ` aria-label="${esc(labels[k])}" data-tooltip="${esc(labels[k])}"` : ""}>${labels ? CI(WX_ICON[o]) : esc(o)}</button>`).join("")}</span>`;

    // weather
    const types = J.WEATHER;
    const wxLabels = types.map(t => game.i18n.localize(`TWS.Journey.w.${t || "none"}`));
    let wx = `<div class="tws-jp-row"><span class="tws-seg tws-jp-iseg">${types.map((t, k) => `<button type="button" data-action="wx" data-v="${t}" aria-pressed="${(w.type ?? "") === t}" aria-label="${esc(wxLabels[k])}" data-tooltip="${esc(wxLabels[k])}">${CI(WX_ICON[t])}</button>`).join("")}</span>`;
    if (w.type) wx += seg(Array.from({ length: J.MAX_LEVEL[w.type] }, (_, k) => k + 1), J.clampLevel(w.type, w.level), "level");
    wx += `</div>`;
    if (w.type === "storm") {
      const no = new Set(w.noHit ?? []);
      wx += `<div class="tws-jp-row tws-jp-hit"><span class="tws-jp-ic" aria-label="${L("TWS.Journey.canHit")}" data-tooltip="${L("TWS.Journey.canHit")}">${CI("fa-bolt")}</span>`
        + champs.map(a => `<button type="button" class="tws-jp-chip" data-action="hit" data-uuid="${esc(a.uuid)}" aria-pressed="${!no.has(a.uuid)}">${esc(a.name)}</button>`).join("")
        + `<span class="tws-jy-die" data-tooltip="${L("TWS.Journey.thunderDie")}" aria-label="${L("TWS.Journey.thunderDie")}">D${esc(w.thunder ?? 20)}</span></div>`;
    } else if (w.type) {
      wx += `<div class="tws-jp-row tws-jp-end">${champs.map(a => { const f = feltWeather(a); return `<span data-tooltip="${L("TWS.Journey.felt")}">${esc(a.name)} · ${f.level ? esc(f.level) : "—"}</span>`; }).join("")}</div>`;
    }

    // Apply one Round: for groups that count Rounds outside combat
    if (w.type) wx += `<div class="tws-jp-row"><button type="button" class="tws-ms-btn tws-jp-end-btn" data-action="oneRound">${CI("fa-forward-step")}${L("TWS.Journey.oneRound")}</button></div>`;

    // travel
    const tables = this.#tables ?? [];
    const cur = tables.some(t => t.key === j.table) ? j.table : "";
    const tOpts = tables
      .map(t => `<option value="${esc(t.key)}"${t.key === cur ? " selected" : ""}>${esc(t.name)}</option>`).join("");
    const of = J.rollsPerDay(!!j.guide);
    const travel = `<div class="tws-jp-row"><select data-jp="table" aria-label="${L("TWS.Journey.table")}">${tOpts}</select></div>`
      + `<div class="tws-jp-row">${seg(J.TRAVEL_DICE.map(d => `D${d}`), `D${j.die ?? 12}`, "die")}</div>`
      + `<div class="tws-jp-row tws-jp-day"><span>${F("TWS.Journey.dayShort", { d: num(j.day) || 1, r: num(j.roll), n: of }).replace(/^([^·]+)/, "<b>$1</b>")}</span>`
      + `<span class="tws-jy-count" data-tooltip="${L("TWS.Journey.left")}"><button type="button" class="tws-pm" data-action="left" data-d="-1" aria-label="${L("TWS.Journey.left")} −1">−</button>`
      + `<b aria-label="${L("TWS.Journey.left")}">${esc(num(j.left))}</b><button type="button" class="tws-pm" data-action="left" data-d="1" aria-label="${L("TWS.Journey.left")} +1">+</button></span></div>`;

    // countdowns
    const cds = (j.countdowns ?? []).map(c => `<div class="tws-jp-cd"><span class="tws-jp-name" data-tooltip="${esc(c.name)}">${esc(c.name)}</span><span class="tws-jy-die">D${esc(c.die)}</span>`
      + `<input type="checkbox" data-jp="worked" data-id="${esc(c.id)}"${c.worked ? " checked" : ""} aria-label="${L("TWS.Journey.worked")} · ${esc(c.name)}" data-tooltip="${L("TWS.Journey.worked")}">`
      + `<button type="button" class="tws-tbtn tws-del" data-action="cdDel" data-id="${esc(c.id)}" aria-label="${L("TWS.Sheet.delete")} · ${esc(c.name)}">${CI("fa-xmark")}</button></div>`).join("");
    const add = `<div class="tws-jp-add"><input type="text" data-jp="cdName" placeholder="${L("TWS.Journey.cdName")}" aria-label="${L("TWS.Journey.cdName")}">`
      + seg(["D20", "D12"], `D${this.newDie}`, "newDie")
      + `<button type="button" class="tws-tbtn" data-action="cdAdd" aria-label="${L("TWS.Journey.add")}" data-tooltip="${L("TWS.Journey.add")}">${CI("fa-plus")}</button></div>`;

    return head
      + `<div class="tws-jp-sec"><span class="tws-jp-lbl">${L("TWS.Journey.weather")}</span>${wx}</div>`
      + `<div class="tws-jp-sec"><span class="tws-jp-lbl">${L("TWS.Journey.travel")}</span>${travel}</div>`
      + `<div class="tws-jp-sec"><span class="tws-jp-lbl">${L("TWS.Journey.countdowns")}</span>${cds}${add}`
      + `<button type="button" class="tws-ms-btn tws-jp-end-btn" data-action="rollAll">${CI("fa-hourglass-half")}${L("TWS.Journey.rollAll")}</button></div>`
      // the blacksmith (p. 73): only with the Durability rule
      + (durabilityOn() ? `<div class="tws-jp-sec"><button type="button" class="tws-ms-btn tws-jp-end-btn" data-action="smith">${CI("fa-hammer")}${L("TWS.Smith.title")}</button></div>` : "");
  }

  /* ------------------------------------------------------------------ actions (GM: the Party is theirs) */

  async #update(data) { const p = this.party; if (p && game.user.isGM) await p.update(data); }
  async #pickParty(uuid) { await game.settings.set(SYSTEM_ID, "journeyParty", uuid); this.render(); }
  async #setCd(id, patch) {
    const p = this.party; if (!p) return;
    const list = (p.system.journey.countdowns ?? []).map(c => (c.id === id ? { ...c, ...patch } : c));
    await this.#update({ "system.journey.countdowns": list });
  }

  static async #onCollapse() { await setPanelState("mini"); }
  static async #onExpand() { await setPanelState("open"); }
  static #onWx(ev, el) {
    const type = el.dataset.v, w = this.party?.system.journey?.weather ?? {};
    return this.#update({ "system.journey.weather.type": type, "system.journey.weather.level": J.clampLevel(type, w.level) || 1 });
  }
  static #onLevel(ev, el) { return this.#update({ "system.journey.weather.level": num(el.dataset.v) }); }
  static #onHit(ev, el) {
    const no = new Set(this.party?.system.journey?.weather?.noHit ?? []);
    if (no.has(el.dataset.uuid)) no.delete(el.dataset.uuid); else no.add(el.dataset.uuid);
    return this.#update({ "system.journey.weather.noHit": [...no] });
  }
  static #onDie(ev, el) { return this.#update({ "system.journey.die": num(el.dataset.v.slice(1)) }); }
  static #onLeft(ev, el) { return this.#update({ "system.journey.left": Math.max(0, num(this.party?.system.journey?.left) + num(el.dataset.d)) }); }
  static #onNewDie(ev, el) { this.newDie = num(el.dataset.v.slice(1)) || 20; this.render(); }
  static async #onCdAdd() {
    const input = this.element.querySelector("[data-jp=cdName]");
    const name = input?.value.trim();
    if (!name || !this.party) return input?.focus();
    const list = [...(this.party.system.journey.countdowns ?? []), { id: foundry.utils.randomID(), name, die: this.newDie, worked: false }];
    await this.#update({ "system.journey.countdowns": list });
  }
  static async #onCdDel(ev, el) {
    const p = this.party; if (!p) return;
    await this.#update({ "system.journey.countdowns": (p.system.journey.countdowns ?? []).filter(c => c.id !== el.dataset.id) });
  }
  static #onRollAll() { return rollCountdowns(this.party); }
  static async #onSmith() { const { postSmith } = await import("../party/smith.mjs"); return postSmith(this.party); }
  static async #onOneRound(ev, el) {
    el.disabled = true;
    try { await weatherRound(this.party); } finally { if (el.isConnected) el.disabled = false; }
  }

  /** The Rule tables changed, or a table was renamed. */
  refreshTables() { this.#tables = null; if (this.rendered) this.render(); }
}

/** Floating (v4): the same panel in a normal window: drag, resize, minimize from the title bar. */
export class JourneyWindow extends JourneyPanel {
  static DEFAULT_OPTIONS = {
    id: "tws-journey-window",
    tag: "div",
    window: { frame: true, positioned: true, resizable: true, minimizable: true, title: "TWS.Journey.panel", icon: "fa-solid fa-route" },
    position: { width: 262, height: "auto" }
  };
  get floating() { return true; }

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    // not the docked panel's look: a sheet-like window (the content gets the panel's look)
    o.classes = [...o.classes.filter(c => c !== "tws-jp"), "tws-app", "tws-jp-win"];
    const saved = game.settings.get(SYSTEM_ID, "journeyFloat") ?? {};
    for (const k of ["left", "top", "width", "height"]) if (Number.isFinite(saved[k])) o.position[k] = saved[k];
    return o;
  }
  _replaceHTML(result, content) {
    content.innerHTML = `<div class="tws-jp tws-jp-float">${result}</div>`;
  }
  setPosition(position) {
    const p = super.setPosition(position);
    if (p && this.rendered && !this.minimized) {
      clearTimeout(this._save);
      this._save = setTimeout(() => {
        const { left, top, width, height } = this.position;
        game.settings.set(SYSTEM_ID, "journeyFloat", { left, top, width, height: Number.isFinite(height) ? height : undefined }).catch(() => {});
      }, 400);
    }
    return p;
  }
}

/* ------------------------------------------------------------------ show / hide */

export async function setPanelState(s) {
  if (!game.user.isGM || !journeyOn()) return;
  await game.settings.set(SYSTEM_ID, "journeyPanel", s);
  const p = currentPanel();
  if (s === "hidden") { if (p.rendered) await p.close({ animate: false }); }
  else await p.render({ force: true });
  ui.controls?.render?.();
}
export const togglePanel = () => setPanelState(state() === "hidden" ? "open" : "hidden");

let pending = null;
const refresh = () => {
  const p = currentPanel();
  if (!p.rendered) return;
  clearTimeout(pending);
  pending = setTimeout(() => p.render(), 60);
};

/** Docked ↔ floating: close the other one, show this one where it was. */
async function switchMode() {
  for (const app of [dockedApp, floatingApp]) if (app?.rendered && app !== currentPanel()) await app.close({ animate: false });
  if (journeyOn() && game.user?.isGM && state() !== "hidden") currentPanel().render({ force: true });
}

export function registerJourneyPanelSettings() {
  // the panel settings are for the GM's own screen: players don't see them
  const me = game.data?.users?.find?.(u => u._id === game.userId);
  const gmOnly = (me?.role ?? 0) >= CONST.USER_ROLES.ASSISTANT;
  game.settings.register(SYSTEM_ID, "journeyOn", {
    name: "TWS.Settings.journeyOn.name", hint: "TWS.Settings.journeyOn.hint",
    scope: "world", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(SYSTEM_ID, "journeyMode", {
    name: "TWS.Settings.journeyMode.name", scope: "client", config: gmOnly, type: String, default: "docked",
    choices: { docked: "TWS.Settings.journeyMode.docked", floating: "TWS.Settings.journeyMode.floating" },
    onChange: () => { switchMode().catch(err => console.error(`${SYSTEM_ID} | journey panel`, err)); }
  });
  game.settings.register(SYSTEM_ID, "journeyCorner", {
    name: "TWS.Settings.journeyCorner.name", scope: "client", config: gmOnly, type: String, default: "tr",
    choices: { tr: "TWS.Settings.journeyCorner.tr", tl: "TWS.Settings.journeyCorner.tl", bl: "TWS.Settings.journeyCorner.bl", br: "TWS.Settings.journeyCorner.br" },
    onChange: () => { try { dockedApp?.dock(); } catch { /* never throw */ } }
  });
  for (const [key, axis] of [["journeyOffsetX", "x"], ["journeyOffsetY", "y"]]) {
    game.settings.register(SYSTEM_ID, key, {
      name: `TWS.Settings.journeyOffset.${axis}`, hint: "TWS.Settings.journeyOffset.hint", scope: "client", config: gmOnly,
      type: Number, default: 0, range: { min: -100, max: 800, step: 2 },
      onChange: () => { try { dockedApp?.dock(); } catch { /* never throw */ } }
    });
  }
  game.settings.register(SYSTEM_ID, "journeyFloat", { scope: "client", config: false, type: Object, default: {} });
  game.settings.register(SYSTEM_ID, "journeyPanel", { scope: "client", config: false, type: String, default: "open" });
  game.settings.register(SYSTEM_ID, "journeyParty", { scope: "client", config: false, type: String, default: "" });
  game.keybindings.register(SYSTEM_ID, "journeyPanel", {
    name: "TWS.Journey.panel", editable: [{ key: "KeyJ" }], restricted: true,
    onDown: () => { if (!journeyOn()) return false; togglePanel(); return true; }
  });
  Hooks.on("getSceneControlButtons", controls => {
    try {
      if (!game.user.isGM || !journeyOn() || !controls?.tokens?.tools) return;
      controls.tokens.tools.twsJourney = {
        name: "twsJourney", title: "TWS.Journey.panel", icon: "fa-solid fa-route", order: 99, toggle: true,
        active: state() !== "hidden", onChange: (event, active) => setPanelState(active ? (state() === "mini" ? "mini" : "open") : "hidden")
      };
    } catch (err) { console.error(`${SYSTEM_ID} | journey control`, err); }
  });
}

export function registerJourneyPanel() {
  if (!game.user.isGM || !journeyOn()) return;
  const retable = () => { try { dockedApp?.refreshTables(); floatingApp?.refreshTables(); } catch { /* never throw */ } };
  Hooks.on("twsRuleTables", retable);
  Hooks.on("updateRollTable", retable);
  // members' armor, feats and effects change what they endure
  const touches = doc => {
    const a = doc?.documentName === "Actor" ? doc : doc?.parent?.documentName === "Actor" ? doc.parent : null;
    if (!a) return false;
    if (a.type === "party") return true;
    return parties().some(p => p.system.members?.has?.(a.uuid));
  };
  for (const h of ["updateActor", "createActor", "deleteActor", "updateItem", "createItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(h, doc => { try { if (touches(doc)) refresh(); } catch { /* never throw */ } });
  }
  // the sidebar opens and closes with an animation: follow its size, not a hook
  const sb = document.getElementById("sidebar");
  const redock = () => { try { dockedApp?.dock(); } catch { /* never throw */ } };
  for (const id of ["sidebar", "scene-controls", "players", "hotbar"]) {
    const el = document.getElementById(id);
    if (el && window.ResizeObserver) new ResizeObserver(redock).observe(el);
  }
  window.addEventListener("resize", redock);
  if (state() !== "hidden") currentPanel().render({ force: true });
}
