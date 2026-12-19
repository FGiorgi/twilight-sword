/**
 * Right-click menu on a Champion's items (approved mock-up sheet-extras v1, 2026-12-19): the same choices as the
 * pills of that item, for whoever can use them. Each entry runs the sheet's own action, so it behaves like the pill.
 * Appended to <body> (like the ammo list) so a scrolling list or the scaled window can't clip it.
 */
import { actionOf, duraTracked, durabilityOn, TYPE_ICON } from "./item-view.mjs";
import { attunement, spellLines, ATTUNES } from "../data/magic-item.mjs";
import { themeCls } from "../theme.mjs";

const L = k => game.i18n.localize(k);
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const USE_ICON = { attack: "fa-khanda", cast: "fa-wand-sparkles", eat: "fa-utensils" };

/** The entries for one item: [{ action, icon, label, cls }] or "hr". */
export function menuEntries(item, { owner, open }) {
  const s = item.system ?? {}, out = [];
  const act = actionOf(item);
  if (act && owner) out.push({ action: "useItem", icon: USE_ICON[act] ?? TYPE_ICON[item.type] ?? "fa-hand", label: L(`TWS.Sheet.act.${act}`) });
  if (owner) {
    if (durabilityOn() && duraTracked(item)) out.push({ action: "durability", icon: "fa-hammer", label: L("TWS.Sheet.testDura") });
    if (item.type === "weapon" || item.type === "gear") {
      out.push(s.equipped ? { action: "unequip", icon: "fa-hand-fist", label: L("TWS.Ctx.unequip") } : { action: "equip", icon: "fa-hand-fist", label: L("TWS.Ctx.equip") });
      if (item.type === "weapon" && s.traits?.has?.("versatile")) out.push({ action: "twoHands", icon: "fa-hands", label: L("TWS.Weapon.twoHands"), cls: s.twoHands ? "tws-on" : "" });
    }
    if (item.type === "armor") out.push(s.worn ? { action: "unequip", icon: "fa-shirt", label: L("TWS.Ctx.takeOff") } : { action: "equip", icon: "fa-shirt", label: L("TWS.Ctx.wear") });
    if (ATTUNES.includes(item.type) && spellLines(item).length) {
      const att = attunement(item, item.parent?.uuid);
      out.push({ action: "attune", icon: att === "self" ? "fa-link" : "fa-link-slash", cls: att === "self" ? "tws-on" : "",
        label: L(att === "self" ? "TWS.Magic.attuned" : att === "other" ? "TWS.Magic.otherAttuned" : "TWS.Magic.attune") });
    }
    out.push(s.favorite ? { action: "favourite", icon: "fa-star", label: L("TWS.Ctx.favOff") } : { action: "favourite", icon: "fa-regular fa-star", label: L("TWS.Ctx.favOn") });
  }
  out.push({ action: "expand", icon: open ? "fa-chevron-up" : "fa-chevron-down", label: L(open ? "TWS.Ctx.hideDesc" : "TWS.Ctx.desc") });
  out.push("hr");
  out.push({ action: "editItem", icon: "fa-pen", label: L("TWS.Sheet.edit") });
  if (owner) out.push({ action: "deleteItem", icon: "fa-trash-can", label: L("TWS.Sheet.delete"), cls: "tws-del" });
  return out;
}

/**
 * Open the menu at the pointer.
 * @param {Item} item
 * @param {{x:number, y:number}} at   client coordinates
 * @param {object} opts  { owner, open, run(action) }
 */
export function openItemMenu(item, at, { owner, open, run }) {
  closeItemMenu();
  const entries = menuEntries(item, { owner, open });
  const pop = document.createElement("div");
  pop.className = `tws-app tws-skin tws-look-hud tws-ctxpop${themeCls()}`;
  pop.innerHTML = `<div class="tws-ctxmenu" role="menu" aria-label="${esc(item.name)}"><div class="tws-cx-head">${esc(item.name)}</div>`
    + entries.map(e => e === "hr" ? "<hr>" : `<button type="button" role="menuitem" data-cx="${e.action}"${e.cls ? ` class="${e.cls}"` : ""}><i class="fa-solid ${e.icon}" inert></i>${esc(e.label)}</button>`).join("")
    + "</div>";
  Object.assign(pop.style, { position: "fixed", left: "0px", top: "0px", zIndex: 9000 });
  document.body.append(pop);
  const menu = pop.firstElementChild, w = menu.offsetWidth, h = menu.offsetHeight;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, at.x))}px`;
  pop.style.top = `${Math.max(8, at.y + h + 8 > window.innerHeight ? at.y - h : at.y)}px`;
  const close = () => closeItemMenu();
  const outside = ev => { if (!pop.contains(ev.target)) close(); };
  const keys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); } };
  pop._twsOff = () => {
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", keys, true);
    window.removeEventListener("blur", close);
  };
  pop.addEventListener("contextmenu", ev => ev.preventDefault());
  pop.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-cx]");
    if (!b) return;
    close();
    try { Promise.resolve(run(b.dataset.cx, ev)).catch(err => console.error("twilight-sword | item menu", err)); }
    catch (err) { console.error("twilight-sword | item menu", err); }
  });
  document.addEventListener("pointerdown", outside, true);
  document.addEventListener("keydown", keys, true);
  window.addEventListener("blur", close);
  menu.querySelector("button")?.focus();
}

export function closeItemMenu() {
  for (const p of document.querySelectorAll(".tws-ctxpop")) { p._twsOff?.(); p.remove(); }
}
