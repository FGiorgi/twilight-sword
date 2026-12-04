/**
 * Roll pop-up (Shift-click), approved mock-up v5: a star medallion with a D12 face showing the target number,
 * a ribbon title, Modifier, Disadvantage / Advantage toggles (Neutral by default), what the sheet already counts,
 * Spend Stamina. Click the die to roll; click outside or press Esc to close.
 */
import { capMod } from "../dice/rules.mjs";
import { themeClasses } from "../theme.mjs";
import { medalSVG, dieFaceSVG } from "../sheets/art.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const loc = k => (typeof k === "string" && /^(TWS|TYPES)\./.test(k) && game.i18n.has(k)) ? game.i18n.localize(k) : String(k ?? "");

export class RollPopup extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    tag: "div",
    classes: ["tws-skin", "tws-popup", "tws-look-hud"],
    window: { frame: false, positioned: true },
    position: { width: 450, height: "auto" },
    actions: {
      roll: RollPopup.#onRoll,
      mod: RollPopup.#onMod,
      edge: RollPopup.#onEdge,
      stamina: RollPopup.#onStamina
    }
  };

  /** The player's System theme setting wins over Foundry's (see module/theme.mjs). */
  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  static PARTS = { main: { template: "systems/twilight-sword/templates/apps/roll-popup.hbs" } };

  /** @type {{mod:number, edge:number, spendStamina:boolean}} */
  choice = { mod: 0, edge: 0, spendStamina: false };
  #resolve = null;
  #outside = null;
  #keys = null;

  constructor({ data, resolve, ...options } = {}) {
    super(options);
    this.data = data;
    this.#resolve = resolve;
  }

  /**
   * Open the pop-up and wait for the player's choice.
   * @returns {Promise<{mod:number, edge:number, spendStamina:boolean}|null>}  null if closed without rolling
   */
  static prompt(data) {
    return new Promise(resolve => {
      const ev = data.event;
      const left = Math.max(8, Math.min(window.innerWidth - 458, (ev?.clientX ?? window.innerWidth / 2) - 225));
      const top = Math.max(8, Math.min(window.innerHeight - 440, (ev?.clientY ?? window.innerHeight / 2) - 160));
      new RollPopup({ data, resolve, position: { left, top } }).render({ force: true });
    });
  }

  get title() { return this.data?.title ?? ""; }

  async _prepareContext() {
    const d = this.data ?? {};
    const target = (d.base ?? 0) + capMod((d.sheetMod ?? 0) + this.choice.mod);
    const groups = [];
    if (d.sources?.adv?.length) groups.push(`<span class="tws-a">${esc(loc("TWS.Roll.advantage"))}</span> (${d.sources.adv.map(s => esc(loc(s))).join(", ")})`);
    if (d.sources?.dis?.length) groups.push(`<span class="tws-d">${esc(loc("TWS.Roll.disadvantage"))}</span> (${d.sources.dis.map(s => esc(loc(s))).join(", ")})`);
    for (const m of d.mods ?? []) groups.push(`${esc(loc(m.label))} ${m.value > 0 ? "+" : "−"}${Math.abs(m.value)}`);
    const m = this.choice.mod;
    return {
      medal: medalSVG(dieFaceSVG(target), { popup: true }),
      title: d.title ?? "",
      modLabel: (m > 0 ? "+" : m < 0 ? "−" : "") + Math.abs(m),
      disOn: this.choice.edge < 0, advOn: this.choice.edge > 0,
      from: groups.join(" · "),
      stamOn: this.choice.spendStamina,
      stamLeft: (d.stamina ?? 0) > 0,
      stamLabel: this.choice.spendStamina ? game.i18n.localize("TWS.Roll.advantage") : game.i18n.format("TWS.Roll.staminaLeft", { n: d.stamina ?? 0 })
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    if (!this.#outside) {
      // a click outside closes; Esc closes
      this.#outside = ev => { if (!this.element?.contains(ev.target)) this.close(); };
      this.#keys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); this.close(); } };
      setTimeout(() => document.addEventListener("pointerdown", this.#outside, true), 0);
      document.addEventListener("keydown", this.#keys, true);
      this.element.querySelector(".tws-rp-medal")?.focus();
    }
  }

  async close(options) {
    document.removeEventListener("pointerdown", this.#outside, true);
    document.removeEventListener("keydown", this.#keys, true);
    this.#resolve?.(null);
    this.#resolve = null;
    // no fade-out: the pop-up must disappear the moment the player clicks (user, 2026-12-04)
    return super.close({ ...options, animate: false });
  }

  static #onRoll() {
    const r = this.#resolve;
    this.#resolve = null;
    r?.({ ...this.choice });
    this.close();
  }

  static #onMod(event, target) {
    this.choice.mod = Math.max(-3, Math.min(3, this.choice.mod + Number(target.dataset.delta)));
    this.render();
  }

  static #onEdge(event, target) {
    const v = Number(target.dataset.edge);
    this.choice.edge = this.choice.edge === v ? 0 : v;
    this.render();
  }

  static #onStamina() {
    if ((this.data?.stamina ?? 0) < 1) return;
    this.choice.spendStamina = !this.choice.spendStamina;
    this.render();
  }
}
