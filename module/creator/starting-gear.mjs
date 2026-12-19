/**
 * Starting gear (Champion creator, system.md §11.38; approved mock-up mockups/creator.html v2.1, "Other windows").
 * The GM's window (System settings): per Way, kit A and an optional kit B (rows: an item, one of several items, an old
 * weapon of the player's choice, with a quantity) and the Zin (Green dice + Blue). Items are dropped in; nothing is
 * found by name. The import fills it; the content-language switch maps its uuids.
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "../sheets/art.mjs";
import { DEFAULT_IMGS, metaOf, traitsOf } from "../sheets/item-view.mjs";
import * as G from "./gear-math.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const GEAR_TYPES = ["weapon", "armor", "gear", "consumable", "ingredient"];
export const TYPE_ICON = { weapon: "fa-khanda", armor: "fa-shirt", gear: "fa-toolbox", consumable: "fa-flask", ingredient: "fa-leaf" };

/* ------------------------------------------------------------------ the setting */

export function startingGear() {
  try { return G.normalize(game.settings.get(SYSTEM_ID, "startingGear")); } catch { return G.normalize({}); }
}
export const saveStartingGear = v => game.settings.set(SYSTEM_ID, "startingGear", G.normalize(v));

/** { name, img, type, heavy, old } of an item uuid, or null. */
export async function itemInfo(uuid) {
  try {
    const d = uuid ? await fromUuid(uuid) : null;
    if (!d || d.documentName !== "Item") return null;
    return { uuid, name: d.name, img: d.img && !DEFAULT_IMGS.has(d.img) ? d.img : "", type: d.type, homebrew: !!d.system?.homebrew,
      heavy: !!d.system?.traits?.has?.("heavy"), old: !!d.system?.durability?.old, tip: itemTip(d) };
  } catch { return null; }
}

/** The hover card of an item (creator kit rows; user, 2026-12-19): name, the sheet's stat line, weapon traits, effect or description. */
function itemTip(d) {
  let meta = "", traits = "";
  try { meta = metaOf(d); if (d.type === "weapon") traits = traitsOf(d); } catch { /* an odd item: name only */ }
  const s = d.system ?? {}, dura = d.type === "weapon" && s.durability?.old ? game.i18n.localize("TWS.Field.durability.old") : "";
  const text = s.effect || s.description || "";
  return `<div class="tws-tt">${esc(d.name)}</div>${meta ? `<div class="tws-tm">${esc(meta)}</div>` : ""}`
    + `${traits || dura ? `<div class="tws-tm">${[esc(traits), esc(dura)].filter(Boolean).join(" · ")}</div>` : ""}${text ? `<div class="tws-td">${text}</div>` : ""}`;
}

/** An item's icon: its picture, or the type's icon. */
export const itemIcon = info => (info?.img ? `<img src="${esc(info.img)}" alt="">` : CI(TYPE_ICON[info?.type] ?? "fa-box"));

/* ------------------------------------------------------------------ the window */

export class StartingGearApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "tws-starting-gear",
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-sg-app"],
    position: { width: 640, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-box-open", title: "TWS.Creator.sgTitle" },
    actions: {
      sgWay: StartingGearApp.#onWay, sgDel: StartingGearApp.#onDel, sgPill: StartingGearApp.#onPill,
      sgAddOne: StartingGearApp.#onAddOne, sgAddOld: StartingGearApp.#onAddOld
    }
  };

  /** The Way shown. */
  way = "blade";

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const t = frame.querySelector(".window-header .window-title");
    if (t) {
      t.classList.add("tws-wt");
      t.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
      t.querySelector(".tws-wt-text").textContent = this.title;
    }
    return frame;
  }

  async _prepareContext() {
    const v = startingGear(), w = v[this.way];
    const info = {};
    for (const u of w.kits.flat().flatMap(r => r.items)) if (!(u in info)) info[u] = await itemInfo(u);
    return { v, w, info };
  }

  async _renderHTML({ v, w, info }) {
    const ways = `<div class="tws-sg-ways">${G.WAY_IDS.map(id => {
      const n = G.itemCount(v[id]);
      return `<button type="button" class="tws-sg-way" data-action="sgWay" data-way="${id}" aria-pressed="${id === this.way}">${L(TWS.WAYS[id])}`
        + `<small${n ? "" : ' class="tws-sg-bad"'}>${n ? F("TWS.Creator.nItems", { n }) : L("TWS.Creator.none")}</small></button>`;
    }).join("")}</div>`;
    const x = (act, data, label) => `<button type="button" class="tws-is-x" data-action="${act}" ${data} aria-label="${esc(label)}" data-tooltip="${esc(label)}">${CI("fa-xmark")}</button>`;
    const nameOf = u => (info[u] ? esc(info[u].name) : `<i class="tws-sg-lost">${L("TWS.Creator.lost")}</i>`);
    const row = (r, k) => {
      let icon = CI(r.kind === "old" ? "fa-khanda" : r.kind === "oneOf" ? "fa-arrows-split-up-and-left" : "fa-box");
      let what;
      if (r.kind === "item") { icon = r.items[0] && info[r.items[0]] ? itemIcon(info[r.items[0]]) : icon; what = r.items[0] ? nameOf(r.items[0]) : ""; }
      else if (r.kind === "old") what = `<small>${L("TWS.Creator.oldPick")}</small>`;
      else what = `<small>${L("TWS.Creator.oneOf")}</small>` + r.items.map(u => `<span class="tws-sg-pill">${nameOf(u)}`
        + `<button type="button" class="tws-is-x" data-action="sgPill" data-kit="${k}" data-row="${r.id}" data-uuid="${esc(u)}" aria-label="${L("TWS.Creator.remove")}">${CI("fa-xmark")}</button></span>`).join("")
        ;
      return `<div class="tws-sg-r" data-kit="${k}" data-row="${r.id}"${r.kind === "oneOf" ? ' data-sgdrop="row"' : ""}><span class="tws-mk-ico">${icon}</span><div class="tws-sg-what">${what}</div>`
        + `<label class="tws-sg-q">×<input type="number" min="1" max="99" value="${r.qty}" data-sgqty aria-label="${L("TWS.Creator.qty")}"></label>`
        + x("sgDel", `data-kit="${k}" data-row="${r.id}"`, game.i18n.localize("TWS.Creator.remove")) + `</div>`;
    };
    const adds = k => `<div class="tws-sg-adds"><span class="tws-mk-drop tws-sg-drop" data-sgdrop="kit" data-kit="${k}">${CI("fa-arrow-down")} ${L("TWS.Creator.dropItem")}</span>`
      + `<button type="button" class="tws-is-add" data-action="sgAddOne" data-kit="${k}">${CI("fa-plus")}${L("TWS.Creator.addOne")}</button>`
      + `<button type="button" class="tws-is-add" data-action="sgAddOld" data-kit="${k}">${CI("fa-plus")}${L("TWS.Creator.addOld")}</button></div>`;
    const kit = k => `<h3 class="tws-is-h">${L(k ? "TWS.Creator.kitB" : "TWS.Creator.kitA")}</h3>${(w.kits[k] ?? []).map(r => row(r, k)).join("")}${adds(k)}`;
    const two = w.kits.length > 1;
    const main = `<div class="tws-sg-main">${kit(0)}<label class="tws-is-tick"><input type="checkbox" data-sgtwo${two ? " checked" : ""}>${L("TWS.Creator.kit2")}</label>${two ? kit(1) : ""}`
      + `<h3 class="tws-is-h">Zin</h3><div class="tws-sg-zin"><label class="tws-is-mini"><span>${L("TWS.Creator.zinGreen")}</span><input type="text" data-sggreen value="${esc(w.green)}"></label>`
      + `<label class="tws-is-mini"><span>${L("TWS.Creator.zinBlue")}</span><input type="number" min="0" data-sgblue value="${w.blue}"></label></div></div>`;
    return `<div class="tws-sg">${ways}${main}</div>`;
  }

  _replaceHTML(result, content) { content.innerHTML = result; }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    el.querySelectorAll("[data-sgqty]").forEach(i => i.addEventListener("change", ev => {
      const r = ev.currentTarget.closest("[data-row]");
      this.#edit(w => { const row = w.kits[r.dataset.kit]?.find(x => x.id === r.dataset.row); if (row) row.qty = Math.trunc(Number(ev.currentTarget.value) || 1); });
    }));
    el.querySelector("[data-sgtwo]")?.addEventListener("change", ev => this.#edit(w => {
      if (ev.currentTarget.checked) { if (w.kits.length < 2) w.kits.push([]); } else w.kits = w.kits.slice(0, 1);
    }));
    el.querySelector("[data-sggreen]")?.addEventListener("change", ev => {
      const v = G.cleanDice(ev.currentTarget.value);
      if (ev.currentTarget.value.trim() && !v) return ui.notifications.warn("TWS.Creator.badDice", { localize: true });
      this.#edit(w => { w.green = v; });
    });
    el.querySelector("[data-sgblue]")?.addEventListener("change", ev => this.#edit(w => { w.blue = Math.max(0, Math.trunc(Number(ev.currentTarget.value) || 0)); }));
    el.querySelectorAll("[data-sgdrop]").forEach(d => {
      d.addEventListener("dragover", ev => { ev.preventDefault(); d.classList.add("tws-over"); });
      d.addEventListener("dragleave", () => d.classList.remove("tws-over"));
      d.addEventListener("drop", ev => this.#onDrop(ev, d));
    });
  }

  async #onDrop(ev, el) {
    ev.preventDefault(); ev.stopPropagation();
    el.classList.remove("tws-over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    const info = data?.type === "Item" && data.uuid ? await itemInfo(data.uuid) : null;
    if (!info || !GEAR_TYPES.includes(info.type)) return ui.notifications.warn("TWS.Creator.onlyGear", { localize: true });
    const k = Number(el.dataset.kit);
    if (el.dataset.sgdrop === "row") {
      return this.#edit(w => { const r = w.kits[k]?.find(x => x.id === el.dataset.row); if (r && !r.items.includes(info.uuid)) r.items.push(info.uuid); });
    }
    return this.#edit(w => {
      const kit = w.kits[k]; if (!kit) return;
      const same = kit.find(r => r.kind === "item" && r.items[0] === info.uuid);
      if (same) same.qty += 1; else kit.push(G.cleanRow({ kind: "item", items: [info.uuid] }));
    });
  }

  /** Change the shown Way and save (GM). */
  async #edit(fn) {
    if (!game.user.isGM) return;
    const v = startingGear();
    fn(v[this.way]);
    await saveStartingGear(v);
  }

  static #onWay(ev, el) { this.way = el.dataset.way; this.render(); }
  static #onDel(ev, el) { return this.#edit(w => { const k = w.kits[el.dataset.kit]; if (k) w.kits[el.dataset.kit] = k.filter(r => r.id !== el.dataset.row); }); }
  static #onPill(ev, el) { return this.#edit(w => { const r = w.kits[el.dataset.kit]?.find(x => x.id === el.dataset.row); if (r) r.items = r.items.filter(u => u !== el.dataset.uuid); }); }
  static #onAddOne(ev, el) { return this.#edit(w => { w.kits[el.dataset.kit]?.push(G.cleanRow({ kind: "oneOf" })); }); }
  static #onAddOld(ev, el) { return this.#edit(w => { w.kits[el.dataset.kit]?.push(G.cleanRow({ kind: "old" })); }); }
}

/* ------------------------------------------------------------------ registration */

export function registerStartingGear() {
  game.settings.register(SYSTEM_ID, "startingGear", {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => { for (const app of foundry.applications.instances.values()) if (app.rendered && app instanceof StartingGearApp) app.render(); }
  });
  game.settings.registerMenu(SYSTEM_ID, "startingGearMenu", {
    name: "TWS.Creator.sgTitle", label: "TWS.Creator.sgOpen",
    icon: "fa-solid fa-box-open", type: StartingGearApp, restricted: true
  });
}
