/**
 * Effects list shared by the Champion's Effects section and the Monster / NPC Effects ribbon (approved mock-ups
 * mockups/effects-tab.html v1 and mockups/actor-effects.html v2, 2026-12-17): every Active Effect on the actor in groups
 * (statuses, temporary, lasting, from items) plus the effect lines in force; the actions behind its buttons; the ribbons.
 */
import { STATUS_KEYS, HELPER_STATUS_KEYS, FX_KIND_LABELS, FX_WHEN, FX_ON } from "../config.mjs";
import { TYPE_ICON, DEFAULT_IMGS } from "./item-view.mjs";
import { effectGroup, cappedAt, lineRows } from "../data/effect-list.mjs";
import { EDGE_CHANGE_TYPES } from "../data/effects.mjs";
import { parseTargets } from "../dice/rules.mjs";
import { STATUS_ICON } from "./champion-sheet.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));

/**
 * The groups and the "{on} active · {off} off" line.
 * @param {Actor} actor
 * @param {object} [o] { caps: the book's Champion caps on Max Hearts / Max Stamina (Champions only);
 *   statuses: false leaves statuses out (Monster / NPC: they are on the main page) }
 */
export function effectsView(actor, { caps = false, statuses = true } = {}) {
  const sys = actor.system, i18n = game.i18n;
  const L = k => i18n.localize(k);
  const onLabel = keys => keys.map(k => (FX_ON[k] ? L(FX_ON[k]) : k.toUpperCase())).join(", ");
  const groups = { status: [], temp: [], lasting: [], items: [] };
  let on = 0, off = 0;
  for (const e of actor.allApplicableEffects()) {
    try {
      const fromItem = e.parent !== actor;
      const statusId = [...e.statuses].find(id => STATUS_ICON[id]);
      const kind = effectGroup({ statuses: [...e.statuses], fromItem, temporary: e.isTemporary }, Object.keys(STATUS_ICON));
      if (kind === "status" && !statuses) continue;
      const meta = [];
      for (const c of e.system?.changes ?? e.changes ?? []) {
        const type = EDGE_CHANGE_TYPES[c.type];
        if (type) meta.push(`${L(type === "adv" ? "TWS.FxKind.adv" : "TWS.FxKind.dis")}: ${onLabel(parseTargets(c.key))}`);
      }
      const d = e.duration ?? {};
      // remaining is Infinity outside a fight: then only the label
      // outside a fight Foundry has no remaining time (Infinity, label "None"): show the effect's own length
      const left = Number.isFinite(d.remaining) ? d.remaining : (Number(d.value) > 0 && ["rounds", "turns", "days"].includes(d.units) ? Number(d.value) : null);
      if (left != null && ["rounds", "turns"].includes(d.units)) meta.push(i18n.format(left === 1 ? "TWS.FxList.roundLeft" : "TWS.FxList.roundsLeft", { n: left }));
      else if (left != null && d.units === "days") meta.push(i18n.format(left === 1 ? "TWS.FxList.dayLeft" : "TWS.FxList.daysLeft", { n: left }));
      else if (e.isTemporary && d.label) meta.push(d.label);
      if (fromItem) meta.push(i18n.format("TWS.FxList.from", { name: e.parent.name }));
      // Foundry's own placeholder icons (icons/svg/…) are white: on the light icon circle they vanish, so use ours
      const img = statusId || !e.img || DEFAULT_IMGS.has(e.img) || e.img.startsWith("icons/svg/") ? "" : e.img;
      groups[kind].push({ uuid: e.uuid, itemId: fromItem ? e.parent.id : null, statusId, kind,
        name: statusId ? L(`TWS.Status.${statusId}`) : e.name, img, icon: statusId ? STATUS_ICON[statusId] : "fa-hand-sparkles",
        meta: meta.join(" · "), off: e.disabled, own: kind === "temp" || kind === "lasting", item: kind === "items", status: kind === "status" });
      if (e.disabled) off++; else on++;
    } catch (err) { console.error("twilight-sword | effects list", err); }
  }
  const items = [...actor.items];
  const cap = caps ? cappedAt(items, { vit: sys.abilities?.vit?.value, heartsBonus: sys.hearts?.bonus, staminaBonus: sys.stamina?.bonus }) : undefined;
  const lines = lineRows(items, cap).map(r => ({
    itemId: r.itemId, name: r.name, kind: "line", line: true,
    img: DEFAULT_IMGS.has(r.img) ? "" : r.img, icon: TYPE_ICON[r.type] ?? "fa-circle",
    meta: [r.on ? `${L(FX_KIND_LABELS[r.kind])}: ${onLabel(parseTargets(r.on))}` : `${L(FX_KIND_LABELS[r.kind])} +${r.amount}`, L(FX_WHEN[r.when])].join(" · "),
    cap: r.cap ? i18n.format("TWS.FxList.capped", { n: r.cap }) : ""
  }));
  const list = [
    { title: L("TWS.Sheet.statuses"), cls: "tws-night", rows: groups.status },
    { title: L("TWS.FxList.temporary"), cls: "tws-day", rows: groups.temp },
    { title: L("TWS.FxList.lasting"), cls: "tws-day", rows: groups.lasting },
    { title: L("TWS.FxList.fromItems"), cls: "tws-night", rows: groups.items },
    { title: L("TWS.FxList.lines"), cls: "tws-day", rows: lines }
  ].filter(g => g.rows.length);
  return { groups: list, count: on + off ? i18n.format("TWS.FxList.count", { on, off }) : "" };
}

/** The Effects ribbon's body (Monster / NPC): count, + New effect, then the groups (statuses are on the main page) (same rows as the Champion's). */
export function effectsTabHTML(fx, { owner = false } = {}) {
  const L = k => esc(game.i18n.localize(k));
  const I = c => `<i class="fa-solid ${c}" inert></i>`;
  const tb = (act, icon, key, name, del = false) => `<button type="button" class="tws-tbtn${del ? " tws-del" : ""}" data-action="${act}" aria-label="${L(key)} · ${esc(name)}" data-tooltip="${L(key)}">${I(icon)}</button>`;
  const row = r => {
    let tools = "";
    if (owner) {
      if (r.status) tools += tb("removeStatus", "fa-xmark", "TWS.FxList.remove", r.name, true).replace('data-action="removeStatus"', `data-action="removeStatus" data-status="${esc(r.statusId)}"`);
      if (r.own || r.item) tools += tb("fxEdit", "fa-pen", "TWS.FxList.edit", r.name);
      if (r.own) tools += tb("fxDelete", "fa-trash-can", "TWS.FxList.delete", r.name, true);
    }
    if (r.item || r.line) tools += tb("editItem", "fa-arrow-up-right-from-square", "TWS.FxList.openItem", r.name);
    const sw = r.own || r.item ? `<button type="button" class="tws-fxswitch" role="switch" aria-checked="${!r.off}" aria-label="${esc(r.name)} · ${L("TWS.FxList.on")}" data-action="fxToggle"${owner ? "" : " disabled"}><span></span></button>` : "";
    return `<div class="tws-row tws-fxrow${r.off ? " tws-off" : ""}"${r.uuid ? ` data-uuid="${esc(r.uuid)}"` : ""}${r.itemId ? ` data-item-id="${esc(r.itemId)}"` : ""}>`
      + `<span class="tws-ricon"><span>${r.img ? `<img src="${esc(r.img)}" alt="">` : I(r.icon)}</span></span>`
      + `<span class="tws-rtext"><span class="tws-rname">${esc(r.name)}</span>${r.meta ? `<span class="tws-rmeta">${esc(r.meta)}</span>` : ""}</span>`
      + (r.off ? `<span class="tws-mk tws-passive">${L("TWS.FxList.off")}</span>` : "") + (r.cap ? `<span class="tws-mk tws-warn">${esc(r.cap)}</span>` : "")
      + sw + `<span class="tws-rtools">${tools}</span></div>`;
  };
  const adds = owner ? `<button type="button" class="tws-chip tws-add" data-action="fxNew">${I("fa-plus")}${L("TWS.FxList.new")}</button>` : "";
  const list = fx.groups.map(g => `<section class="tws-invgroup"><div class="tws-lhead ${g.cls}"><span>${esc(g.title)}</span></div>`
    + `<div class="tws-rows">${g.rows.map(row).join("")}</div></section>`).join("");
  return `<div class="tws-xfx"><div class="tws-xfx-top"><span class="tws-fxcount">${esc(fx.count)}</span>${adds}</div>`
    + (list ? `<div class="tws-xfx-list">${list}</div>` : `<p class="tws-is-note">${L("TWS.FxList.none")}</p>`) + `</div>`;
}

/** The Statuses row on the main page (Monster / NPC): a chip per status (click removes), + Add status. */
export function statusRowHTML(actor, { owner = false } = {}) {
  const L = k => esc(game.i18n.localize(k));
  const chips = [];
  for (const id of actor.statuses) {
    if (!STATUS_ICON[id]) continue;
    chips.push(`<button type="button" class="tws-chip tws-gold-frame tws-bad" data-action="removeStatus" data-status="${esc(id)}" aria-label="${L("TWS.FxList.remove")} · ${L(`TWS.Status.${id}`)}"${owner ? "" : " disabled"}><i class="fa-solid ${STATUS_ICON[id]}" inert></i>${L(`TWS.Status.${id}`)}</button>`);
  }
  const add = owner ? `<span class="tws-add-wrap"><button type="button" class="tws-chip tws-add" data-action="addStatus" aria-haspopup="menu"><i class="fa-solid fa-plus" inert></i>${L("TWS.Sheet.addStatus")}</button></span>` : "";
  if (!chips.length && !add) return "";
  return `<div class="tws-np-statusrow"><span class="tws-lbl">${L("TWS.Sheet.statuses")}</span>${chips.join("")}${add}</div>`;
}

/** The side ribbons (outside the window content, rebuilt on render). entries: [[key, icon, label]] */
export function fillRibbons(el, entries, current) {
  const nav = el.querySelector(":scope > .tws-ribbons");
  if (!nav) return;
  nav.replaceChildren(...entries.map(([key, icon, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tws-rib";
    b.dataset.action = "section";
    b.dataset.section = key;
    b.dataset.tooltip = label;
    b.dataset.tooltipDirection = "RIGHT";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-label", label);
    b.setAttribute("aria-selected", String(key === current));
    b.innerHTML = `<i class="fa-solid ${icon}" inert></i>`;
    return b;
  }));
}

/** An empty ribbon bar for _renderFrame. */
export function ribbonNav() {
  const nav = document.createElement("nav");
  nav.className = "tws-ribbons";
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", game.i18n.localize("TWS.Sheet.sections"));
  return nav;
}

const uuidOf = target => target.closest("[data-uuid]")?.dataset.uuid ?? "";

/**
 * Actions for the sheets' DEFAULT_OPTIONS (called with the sheet as `this`). Owners only: no GM relay needed.
 * section, fxToggle, fxEdit, fxDelete, fxNew, addStatus (menu), removeStatus.
 */
export const FX_ACTIONS = {
  section(event, target) {
    const key = target.dataset.section;
    if (!key || key === this.section) return;
    this.section = key;
    this.render();
  },
  async fxToggle(event, target) {
    if (!this.isEditable) return;
    const e = await fromUuid(uuidOf(target));
    if (e) await e.update({ disabled: !e.disabled });
  },
  async fxEdit(event, target) {
    const e = await fromUuid(uuidOf(target));
    e?.sheet?.render({ force: true });
  },
  async fxDelete(event, target) {
    if (!this.isEditable) return;
    const e = await fromUuid(uuidOf(target));
    if (e) await e.deleteDialog();
  },
  async fxNew() {
    if (!this.isEditable) return;
    const [e] = await this.actor.createEmbeddedDocuments("ActiveEffect", [{ name: game.i18n.localize("TWS.FxList.newName"), img: "icons/svg/aura.svg" }]);
    e?.sheet?.render({ force: true });
  },
  addStatus(event, target) {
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
  },
  async removeStatus(event, target) {
    if (!this.isEditable) return;
    if (target.dataset.effect) return this.actor.effects.get(target.dataset.effect)?.delete();
    const id = target.dataset.status;
    if (id) await this.actor.toggleStatusEffect(id, { active: false });
  }
};
