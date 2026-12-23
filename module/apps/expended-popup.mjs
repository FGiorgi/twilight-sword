/**
 * Expended spell pop-up (approved mock-up mockups/expended.html, 2026-12-04). Clicking an expended spell asks first:
 * casting it again costs 1 Stamina, or tick "Cast without spending Stamina". Cancel, a click outside or Esc closes it.
 * Frameless, opens under the clicked icon. Resolves { free } on Cast, or null.
 */
import { spendableStamina } from "../journey/weather.mjs";
import { themeCls } from "../theme.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
let open = null;

export function askExpended({ actor, item, event } = {}) {
  open?.(null);
  return new Promise(resolve => {
    const stamina = spendableStamina(actor);
    const pop = document.createElement("div");
    pop.className = `tws-skin tws-look-hud tws-boonpop tws-xpop${themeCls()}`;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", L("TWS.Expended.title"));
    pop.style.position = "fixed";
    let free = false;

    const draw = () => {
      const can = free || stamina > 0;
      const pill = `<span class="tws-xp-pill"><i class="fa-solid fa-bolt" inert></i>1</span>`;
      const cost = stamina > 0
        ? `<span>${esc(L("TWS.Expended.cost"))}</span>${pill}<span>· ${esc(F("TWS.Expended.left", { n: stamina }))}</span>`
        : `<span>${esc(L("TWS.Expended.cost"))}</span>${pill}<span class="tws-xp-none">· ${esc(L("TWS.Expended.none"))}</span>`;
      pop.innerHTML = `<div class="tws-bp">
        <div class="tws-bp-ribw"><div class="tws-bp-rib"><span><i class="fa-solid fa-hourglass-end" inert></i>${esc(L("TWS.Expended.title"))}</span></div></div>
        <div class="tws-xp-what">${F("TWS.Expended.what", { name: `<b>${esc(item?.name)}</b>` })}</div>
        <div class="tws-xp-cost">${cost}</div>
        <label class="tws-xp-free"><input type="checkbox" data-xp="free"${free ? " checked" : ""}><span>${esc(L("TWS.Expended.free"))}</span></label>
        <div class="tws-xp-btns">
          <button type="button" class="tws-bp-use" data-xp="cast"${can ? "" : " disabled"}><i class="fa-solid fa-wand-sparkles" inert></i><span><b>${esc(L("TWS.Expended.cast"))}</b>${free ? "" : ` · 1 ${esc(L("TWS.Sheet.stamina"))}`}</span></button>
          <button type="button" class="tws-xp-cancel" data-xp="cancel">${esc(L("TWS.Expended.cancel"))}</button>
        </div></div>`;
    };

    const finish = value => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
      pop.remove();
      if (open === finish) open = null;
      resolve(value);
    };
    const outside = ev => { if (!pop.contains(ev.target)) finish(null); };
    const keys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(null); } };

    pop.addEventListener("change", ev => {
      if (ev.target.dataset?.xp !== "free") return;
      free = ev.target.checked;
      draw();
      pop.querySelector('[data-xp="free"]')?.focus();
    });
    pop.addEventListener("click", ev => {
      const b = ev.target.closest("button[data-xp]");
      if (!b || b.disabled) return;
      if (b.dataset.xp === "cancel") return finish(null);
      if (b.dataset.xp === "cast") return finish({ free });
    });

    draw();
    document.body.append(pop);
    // under the clicked icon (or centred), kept on screen
    const anchor = event?.target?.closest?.("button, .tws-fav, .tws-row") ?? null;
    const r = anchor?.getBoundingClientRect?.();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const cx = r ? r.left + r.width / 2 : (event?.clientX ?? window.innerWidth / 2);
    const top = r ? r.bottom + 2 : (event?.clientY ?? window.innerHeight / 2 - h / 2);
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, top))}px`;
    (pop.querySelector('[data-xp="cast"]:not([disabled])') ?? pop.querySelector('[data-xp="free"]'))?.focus();

    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    open = finish;
  });
}
