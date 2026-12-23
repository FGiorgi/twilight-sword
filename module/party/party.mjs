/**
 * Party: Take / Take multiple / Take Zin / Split evenly / quantities / items put in the party (batch G, approved mock-up
 * npc-party v3). Players don't own the Party, so every change goes through the active GM (system socket relay);
 * each take and split posts a chat card (`roll` message, kind "party", re-drawn in each viewer's language).
 */
import { asGM, onGMInTurn } from "../socket.mjs";
import { themeCls } from "../theme.mjs";
import { cardHTML } from "../dice/card.mjs";
import * as Z from "./zin.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);

/** Item types that stack (quantity). */
export const STACKS = new Set(["gear", "consumable", "ingredient"]);
const qtyOf = item => (STACKS.has(item?.type) ? Math.max(0, Number(item.system.quantity) || 0) : 1);

/** The party's members (Actors that still exist). */
export function membersOf(party) {
  const out = [];
  for (const uuid of party?.system?.members ?? []) {
    try { const a = fromUuidSync(uuid); if (a && ["champion", "npc"].includes(a.type)) out.push(a); } catch { /* gone */ }
  }
  return out;
}

/** Can this user act on the party (GM, or owner of one of its members)? */
const userCan = (party, user) => !!user && (user.isGM || membersOf(party).some(a => a.testUserPermission(user, "OWNER")));

/** Who can receive for this viewer: only Champions take from the party (user, 2026-12-10). GM → every Champion; a player → the Champions they own (their character first). */
export function receivers(party) {
  const champs = membersOf(party).filter(a => a.type === "champion");
  if (game.user.isGM) return champs;
  const ch = game.user.character;
  return champs.filter(a => a.isOwner).sort((a, b) => (b === ch) - (a === ch));
}

/* ------------------------------------------------------------------ GM side */

/** Copy `n` of an item onto an actor: stacks merge by type and name; other items arrive unequipped. */
async function giveItem(src, n, to) {
  const data = src.toObject();
  delete data._id;
  delete data.folder;
  delete data.sort;
  for (const k of ["equipped", "worn", "favorite"]) if (k in (data.system ?? {})) data.system[k] = false;
  if (STACKS.has(src.type)) {
    const same = to.items.find(i => i.type === src.type && i.name === src.name);
    if (same) return same.update({ "system.quantity": qtyOf(same) + n });
    data.system.quantity = n;
  }
  return to.createEmbeddedDocuments("Item", [data]);
}

/** Lower an item's quantity by n (gone at 0). */
async function lower(item, n) {
  const left = qtyOf(item) - n;
  if (left > 0 && STACKS.has(item.type)) return item.update({ "system.quantity": left });
  return item.delete();
}

async function postPartyCard(actor, extra) {
  const system = { kind: "party", extra: { icon: "fa-hand-holding", ...extra } };
  return ChatMessage.create({ type: "roll", system, speaker: ChatMessage.getSpeaker({ actor }), content: cardHTML(system) });
}

async function resolve({ partyUuid, toUuid }, userId) {
  const party = partyUuid ? await fromUuid(partyUuid) : null;
  const user = game.users.get(userId);
  if (party?.type !== "party" || !userCan(party, user)) return {};
  const to = toUuid ? await fromUuid(toUuid) : null;
  const okTo = to?.type === "champion" && membersOf(party).some(a => a.uuid === to.uuid) && (user.isGM || to.testUserPermission(user, "OWNER"));
  return { party, user, to: okTo ? to : null };
}

onGMInTurn("partyTake", async (p, userId) => {
  const { party, to } = await resolve(p, userId);
  if (!party || !to) return;
  const took = [];
  for (const { itemId, n } of p.items ?? []) {
    const item = party.items.get(itemId);
    const k = Math.min(qtyOf(item), Math.max(0, Math.trunc(Number(n) || 0)));
    if (!item || k < 1) continue;
    await giveItem(item, k, to);
    took.push({ name: item.name, n: k, img: item.img });
    await lower(item, k);
  }
  if (!took.length) return;
  const one = took.length === 1 ? took[0] : null;
  await postPartyCard(to, { action: "take", who: to.name, items: took, party: party.name,
    title: one ? (one.n > 1 ? `${one.name} ×${one.n}` : one.name) : "TWS.Party.takeMulti", sub: [party.name], img: one?.img ?? "", icon: one ? "fa-hand-holding" : "fa-basket-shopping" });
});

onGMInTurn("partyTakeZin", async (p, userId) => {
  const { party, to } = await resolve(p, userId);
  if (!party || !to) return;
  const want = Z.purse(p.want);
  if (Z.isEmpty(want)) return;
  const left = Z.take(party.system.zin, want);
  if (!left) return;
  await party.update({ "system.zin": left });
  await to.update({ "system.zin": Z.add(to.system.zin, want) });
  await postPartyCard(to, { action: "takeZin", who: to.name, zin: want, party: party.name, title: "TWS.Party.takeZin", sub: [party.name], icon: "fa-hand-holding-dollar" });
});

onGMInTurn("partySplit", async (p, userId) => {
  const { party } = await resolve(p, userId);
  if (!party) return;
  const champs = membersOf(party).filter(a => a.type === "champion");
  const res = Z.split(party.system.zin, champs.length);
  if (!res || !res.each) return;
  for (const c of champs) await c.update({ "system.zin": Z.add(c.system.zin, res.share) });
  await party.update({ "system.zin": res.rest });
  await postPartyCard(party, { action: "split", shares: champs.map(c => ({ name: c.name })), share: res.share, rest: res.rest,
    count: champs.length, title: "TWS.Party.split", sub: [party.name, { k: "TWS.Party.splitCard", d: { n: champs.length } }], icon: "fa-scale-balanced" });
});

onGMInTurn("partyQty", async (p, userId) => {
  const { party } = await resolve(p, userId);
  const item = party?.items.get(p.itemId);
  if (!item || !STACKS.has(item.type)) return;
  const n = Math.trunc(Number(p.qty) || 0);
  if (n < 1) return item.delete();
  // applied as a difference: the sender's screen may be behind
  const q = Math.max(0, item.system.quantity + n - Math.trunc(Number(p.seen) || 0));
  if (q < 1) return item.delete();
  return item.update({ "system.quantity": q });
});

/** An item put in the party by its owner: the GM creates it there (stacks merge), then removes it from the owner. */
onGMInTurn("partyDeposit", async (p, userId) => {
  const { party, user } = await resolve(p, userId);
  const src = p.itemUuid ? await fromUuid(p.itemUuid) : null;
  if (!party || !src?.parent || src.parent.type === "party" || !src.parent.testUserPermission(user, "OWNER")) return;
  await giveItem(src, qtyOf(src), party);
  await src.delete();
});

/* ------------------------------------------------------------------ client side */

const req = (type, payload) => {
  if (!game.user.isGM && !game.users.activeGM) { ui.notifications.warn("TWS.Socket.noGM", { localize: true }); return null; }
  return asGM(type, payload);
};

export function changeQty(party, item, qty, seen) { return req("partyQty", { partyUuid: party.uuid, itemId: item.id, qty, seen }); }

export async function depositItem(party, item) {
  if (!item?.parent || !item.isOwner) return null;
  return req("partyDeposit", { partyUuid: party.uuid, itemUuid: item.uuid });
}

export async function splitZin(party) {
  const champs = membersOf(party).filter(a => a.type === "champion");
  if (!champs.length) return ui.notifications.warn("TWS.Party.noChampions", { localize: true });
  if (Z.toGreen(party.system.zin) < champs.length) return ui.notifications.warn("TWS.Party.nothingToSplit", { localize: true });
  return req("partySplit", { partyUuid: party.uuid });
}

/** Take one item: quantity 1 moves at once; more asks "How many?". */
export async function takeItem(party, item, event) {
  const to = receivers(party);
  if (!to.length) return ui.notifications.warn("TWS.Party.noMember", { localize: true });
  const have = qtyOf(item);
  if (have <= 1 && to.length === 1) return req("partyTake", { partyUuid: party.uuid, toUuid: to[0].uuid, items: [{ itemId: item.id, n: 1 }] });
  const body = `<div class="tws-xp-what"><b>${esc(item.name)}</b> <small>${esc(F("TWS.Party.of", { n: have }))}</small></div>`
    + (have > 1 ? stepper(1, 1, have, L("TWS.Party.howMany"), "n") : "") + giveTo(to);
  const out = await popup({ title: L("TWS.Party.howMany"), icon: "fa-hand-holding", body, event,
    go: pop => F("TWS.Party.takeN", { n: have > 1 ? val(pop, "n") : 1 }),
    read: pop => ({ n: have > 1 ? val(pop, "n") : 1, to: pop.querySelector("select[data-to]")?.value ?? to[0].uuid }) });
  if (!out || out.n < 1) return null;
  return req("partyTake", { partyUuid: party.uuid, toUuid: out.to, items: [{ itemId: item.id, n: out.n }] });
}

/** Take multiple: every ingredient and component, each with −/+ and "All". */
export async function takeMultiple(party, event) {
  const to = receivers(party);
  if (!to.length) return ui.notifications.warn("TWS.Party.noMember", { localize: true });
  const list = party.items.filter(i => i.type === "ingredient").sort((a, b) => a.name.localeCompare(b.name));
  if (!list.length) return null;
  const rows = list.map(i => `<div class="tws-pt-li" data-row><span class="tws-pt-lic">${i.img && !/item-bag/.test(i.img) ? `<img src="${esc(i.img)}" alt="">` : `<i class="fa-solid fa-leaf" inert></i>`}</span>`
    + `<span>${esc(i.name)} <small>${esc(F("TWS.Party.of", { n: qtyOf(i) }))}</small></span>${stepper(0, 0, qtyOf(i), i.name, i.id)}</div>`).join("");
  const body = `<div class="tws-pt-allrow"><span>${esc(L("TWS.Sheet.ingredients"))}</span><button type="button" class="tws-pt-all" data-all>${esc(L("TWS.Party.all"))}</button></div>`
    + `<div class="tws-pt-list">${rows}</div>${giveTo(to)}`;
  const out = await popup({ title: L("TWS.Party.takeMulti"), icon: "fa-basket-shopping", body, event,
    go: pop => F("TWS.Party.takeN", { n: list.reduce((t, i) => t + val(pop, i.id), 0) }), ok: pop => list.some(i => val(pop, i.id) > 0),
    read: pop => ({ items: list.map(i => ({ itemId: i.id, n: val(pop, i.id) })).filter(x => x.n > 0), to: pop.querySelector("select[data-to]")?.value ?? to[0].uuid }) });
  if (!out?.items.length) return null;
  return req("partyTake", { partyUuid: party.uuid, toUuid: out.to, items: out.items });
}

/** Take Zin: one row per colour (with "of n" what the party has), "All"; change is made when a colour is short. */
export async function takeZin(party, event) {
  const to = receivers(party);
  if (!to.length) return ui.notifications.warn("TWS.Party.noMember", { localize: true });
  const z = Z.purse(party.system.zin), total = Z.toGreen(z);
  if (!total) return ui.notifications.warn("TWS.Party.noZin", { localize: true });
  // each colour can go up to what the whole purse is worth in it (change is made)
  const row = (c, label) => `<div><i class="tws-coin tws-${c}" inert></i><span>${esc(L(label))} <small>${esc(F("TWS.Party.of", { n: z[c] }))}</small></span>${stepper(0, 0, Math.floor(total / Z.RATE[c]), L(label), c)}</div>`;
  const body = `<div class="tws-pt-allrow"><span>Zin</span><button type="button" class="tws-pt-all" data-all-zin>${esc(L("TWS.Party.all"))}</button></div>`
    + `<div class="tws-pt-zin3">${row("green", "TWS.Sheet.zinGreen")}${row("blue", "TWS.Sheet.zinBlue")}${row("red", "TWS.Sheet.zinRed")}</div>${giveTo(to)}`;
  const want = pop => ({ green: val(pop, "green"), blue: val(pop, "blue"), red: val(pop, "red") });
  const out = await popup({ title: L("TWS.Party.takeZin"), icon: "fa-hand-holding-dollar", body, event,
    go: pop => L("TWS.Party.take"), ok: pop => !Z.isEmpty(want(pop)) && !!Z.take(z, want(pop)),
    all: pop => { for (const c of Z.COLOURS) setVal(pop, c, z[c]); },
    read: pop => ({ want: want(pop), to: pop.querySelector("select[data-to]")?.value ?? to[0].uuid }) });
  if (!out) return null;
  if (!Z.take(z, out.want)) return ui.notifications.warn("TWS.Party.noZin", { localize: true });
  return req("partyTakeZin", { partyUuid: party.uuid, toUuid: out.to, want: out.want });
}

/* ------------------------------------------------------------------ pop-up pieces */

function stepper(v, min, max, label, key) {
  return `<span class="tws-pt-q"><button type="button" class="tws-rnd tws-minus" data-step="-1" aria-label="${esc(L("TWS.Party.less"))} · ${esc(label)}">−</button>`
    + `<input type="number" data-k="${esc(key)}" value="${v}" min="${min}" max="${max}" aria-label="${esc(label)}">`
    + `<button type="button" class="tws-rnd tws-plus" data-step="1" aria-label="${esc(L("TWS.Party.more"))} · ${esc(label)}">+</button></span>`;
}
function giveTo(to) {
  if (to.length < 2) return "";
  return `<label class="tws-pt-to">${esc(L("TWS.Party.giveTo"))}<select data-to>${to.map(a => `<option value="${esc(a.uuid)}">${esc(a.name)}</option>`).join("")}</select></label>`;
}
const inputOf = (pop, k) => pop.querySelector(`input[data-k="${CSS.escape(k)}"]`);
function clampInput(i) {
  const min = Number(i.min) || 0, max = Number(i.max);
  const v = Math.trunc(Number(i.value) || 0);
  i.value = String(Math.max(min, Number.isFinite(max) ? Math.min(max, v) : v));
  i.closest("[data-row]")?.classList.toggle("tws-pt-on", Number(i.value) > 0);
}
const val = (pop, k) => { const i = inputOf(pop, k); return i ? Math.max(0, Math.trunc(Number(i.value) || 0)) : 0; };
const setVal = (pop, k, v) => { const i = inputOf(pop, k); if (i) { i.value = String(v); clampInput(i); } };

let openPop = null;
/** A pop-up in the reaction pop-up's style. Resolves read(pop) on the main button, null on Cancel / Esc / outside. */
export function popup({ title, icon, body, event, go, read, ok = () => true, all = null, cancel = null, modal = false, cls = "", wire = null, outside: closeOutside = true, ribIcon = true }) {
  // ribIcon: false = the ribbon shows the title only (Monster parts, 2026-12-16)
  // cls: extra class; wire(pop, refresh): extra listeners; outside: false keeps it open on a click elsewhere (Advancement: drag a feat in)
  // modal (Defeat, 2026-12-10): no Cancel, no closing by Escape or a click outside, and other pop-ups leave it open
  if (!modal) openPop?.(null);
  return new Promise(resolvePop => {
    const pop = document.createElement("div");
    pop.className = `tws-skin tws-look-hud tws-boonpop tws-xpop tws-pt-pop${cls ? ` ${cls}` : ""}${themeCls()}`;
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", title);
    pop.style.position = "fixed";
    pop.innerHTML = `<div class="tws-bp"><div class="tws-bp-ribw"><div class="tws-bp-rib"><span>${ribIcon ? `<i class="fa-solid ${esc(icon)}" inert></i>` : ""}${esc(title)}</span></div></div>`
      + `${body}<div class="tws-xp-btns"><button type="button" class="tws-bp-use" data-xp="go"><i class="fa-solid ${esc(icon)}" inert></i><span><b></b></span></button>`
      + (modal && !cancel ? "" : `<button type="button" class="tws-xp-cancel" data-xp="cancel">${esc(cancel ?? L("TWS.Reaction.cancel"))}</button>`) + `</div></div>`;
    const goBtn = pop.querySelector('[data-xp="go"]');
    const refresh = () => { goBtn.querySelector("b").textContent = go(pop); goBtn.disabled = !ok(pop); };
    const finish = value => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
      pop.remove();
      if (openPop === finish) openPop = null;
      resolvePop(value);
    };
    const outside = ev => { if (!modal && closeOutside && !pop.contains(ev.target)) finish(null); };
    const keys = ev => {
      if (ev.key === "Escape" && !modal) { ev.preventDefault(); ev.stopPropagation(); finish(null); }
      else if (ev.key === "Enter" && pop.contains(ev.target) && ev.target.tagName === "INPUT") { ev.preventDefault(); if (!goBtn.disabled) finish(read(pop)); }
    };
    pop.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.step) {
        const i = b.parentElement.querySelector("input");
        i.value = String((Number(i.value) || 0) + Number(b.dataset.step));
        clampInput(i);
      } else if ("all" in b.dataset) {
        for (const i of pop.querySelectorAll("input[data-k]")) { i.value = i.max; clampInput(i); }
      } else if ("allZin" in b.dataset) all?.(pop);
      else if (b.dataset.xp === "go") return finish(read(pop));
      else if (b.dataset.xp === "cancel") return finish(null);
      refresh();
    });
    pop.addEventListener("change", ev => { if (ev.target.matches("input[data-k]")) { clampInput(ev.target); refresh(); } });
    pop.addEventListener("input", () => refresh());
    document.body.append(pop);
    wire?.(pop, refresh);
    refresh();
    const anchor = event?.target?.closest?.("button") ?? null;
    const r = anchor?.getBoundingClientRect?.();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const top = r ? r.bottom + 2 : window.innerHeight / 2 - h / 2;
    pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2))}px`;
    pop.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, top))}px`;
    (pop.querySelector("input[data-k]") ?? goBtn).focus();
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    if (!modal) openPop = finish;
  });
}
