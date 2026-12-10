/**
 * "No reaction left" pop-up (approved mock-up mockups/combat.html v4, batch E 2026-12-10), in the style of the
 * expended-spell pop-up: ribbon, one line, "Dodge anyway" / "Cancel". Esc or a click outside cancels.
 * Opens under the clicked button. Resolves true (go on) or false.
 */
import { themeCls } from "../theme.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
let open = null;

export function askNoReaction({ actor, action, icon = "fa-person-running", event } = {}) {
  open?.(false);
  return new Promise(resolve => {
    const pop = document.createElement("div");
    pop.className = `tws-skin tws-look-hud tws-boonpop tws-xpop${themeCls()}`;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", L("TWS.Reaction.title"));
    pop.style.position = "fixed";
    pop.innerHTML = `<div class="tws-bp">
      <div class="tws-bp-ribw"><div class="tws-bp-rib"><span><i class="fa-solid fa-rotate-left" inert></i>${esc(L("TWS.Reaction.title"))}</span></div></div>
      <div class="tws-xp-what">${F("TWS.Reaction.none", { name: `<b>${esc(actor?.name)}</b>` })}</div>
      <div class="tws-xp-btns">
        <button type="button" class="tws-bp-use" data-xp="go"><i class="fa-solid ${esc(icon)}" inert></i><span><b>${esc(F("TWS.Reaction.anyway", { action }))}</b></span></button>
        <button type="button" class="tws-xp-cancel" data-xp="cancel">${esc(L("TWS.Reaction.cancel"))}</button>
      </div></div>`;

    const finish = value => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
      pop.remove();
      if (open === finish) open = null;
      resolve(value);
    };
    const outside = ev => { if (!pop.contains(ev.target)) finish(false); };
    const keys = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); finish(false); } };
    pop.addEventListener("click", ev => {
      const b = ev.target.closest("button[data-xp]");
      if (b) finish(b.dataset.xp === "go");
    });

    document.body.append(pop);
    const anchor = event?.target?.closest?.("button") ?? null;
    const r = anchor?.getBoundingClientRect?.();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const top = r ? r.bottom + 2 : window.innerHeight / 2 - h / 2;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, top))}px`;
    pop.querySelector('[data-xp="go"]')?.focus();

    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    open = finish;
  });
}
