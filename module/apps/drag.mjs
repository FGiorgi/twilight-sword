/**
 * Drag any system pop-up by its ribbon (user, 2026-12-14): every pop-up can be moved out of the way.
 * One listener on the document, so pop-ups that redraw themselves (or new ones) need no wiring.
 * Works for fixed pop-ups and for pop-ups inside a scaled sheet (the BOON pop-up).
 */
const HANDLE = ".tws-boonpop .tws-bp-ribw, .tws-popup .tws-ribw";
const POP = ".tws-boonpop, .tws-popup";

function onDown(ev) {
  if (ev.button !== 0) return;
  const handle = ev.target.closest?.(HANDLE);
  const pop = handle?.closest(POP);
  if (!pop) return;
  ev.preventDefault();
  const r = pop.getBoundingClientRect();
  const scale = pop.offsetWidth ? r.width / pop.offsetWidth : 1; // a scaled sheet
  const left0 = parseFloat(pop.style.left), top0 = parseFloat(pop.style.top);
  const L0 = Number.isFinite(left0) ? left0 : pop.offsetLeft, T0 = Number.isFinite(top0) ? top0 : pop.offsetTop;
  const x0 = ev.clientX, y0 = ev.clientY;
  const fixed = getComputedStyle(pop).position === "fixed";
  pop.classList.add("tws-dragging");
  const move = e => {
    let left = L0 + (e.clientX - x0) / scale, top = T0 + (e.clientY - y0) / scale;
    if (fixed) { // keep the ribbon reachable
      left = Math.max(60 - pop.offsetWidth, Math.min(window.innerWidth - 60, left));
      top = Math.max(16, Math.min(window.innerHeight - 30, top));
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  };
  const up = () => {
    pop.classList.remove("tws-dragging");
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

export function registerPopupDrag() {
  document.addEventListener("pointerdown", onDown);
}
