/**
 * Repairs (core p. 73; approved mock-up mockups/blacksmith.html, 2026-12-18).
 * - Blacksmith: the GM posts a card for a party (Journey panel). Each damaged weapon of its Champions gets "Repair · 50 Zin"
 *   for the weapon's owners and the GM: +1 durability, paid by the Champion, the rest by the party.
 * - A spell with a "Repairs weapons" line (Build) gets the same lines on its cast card, free (caster's owners, weapon's
 *   owners, GM).
 * The card lists live data (durability, Zin); `extra.smith.done` keeps what was repaired on it.
 */

import { asGM, onGMInTurn } from "../socket.mjs";
import { membersOf } from "./party.mjs";
import * as Z from "./zin.mjs";
import * as R from "../dice/rules.mjs";
import { duraTracked } from "../data/durability.mjs";

const L = k => game.i18n.localize(k), F = (k, d) => game.i18n.format(k, d);
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const get = u => { try { return u ? fromUuidSync(u) : null; } catch { return null; } };

/** The first party this actor belongs to. */
export function partyOf(actor) {
  return (game.actors ?? []).find(a => a.type === "party" && [...(a.system.members ?? [])].includes(actor?.uuid)) ?? null;
}

/** GM: post the Blacksmith card for a party. */
export async function postSmith(party) {
  if (!game.user.isGM || !party) return null;
  const { postCard } = await import("../dice/roll.mjs");
  return postCard(null, { kind: "use", extra: { action: "smith", title: "TWS.Smith.title", sub: ["TWS.Smith.sub"], icon: "fa-hammer", smith: { party: party.uuid, done: [] } } });
}

/** The `extra.smith` of a spell cast that repairs weapons (Build), or null. */
export function spellSmith(actor, item) {
  const repairs = (item?.system?.fx ?? []).some(l => l.kind === "repair");
  return repairs ? { party: partyOf(actor)?.uuid ?? "", caster: actor.uuid, free: true, done: [] } : null;
}

/** May this user press Repair for this weapon on this card? */
function mayRepair(user, sm, weapon) {
  if (!user || !weapon) return false;
  if (user.isGM) return true;
  if (weapon.parent?.testUserPermission?.(user, "OWNER")) return true;
  return !!sm.free && !!get(sm.caster)?.testUserPermission?.(user, "OWNER");
}

/** The Champions whose weapons the card lists. */
function champsOf(sm) {
  const party = get(sm.party);
  const list = party ? membersOf(party).filter(a => a.type === "champion") : [];
  const caster = get(sm.caster);
  if (caster && !list.includes(caster)) list.unshift(caster);
  return list;
}

/** The card's repair lines (per viewer). */
export function smithHTML(message) {
  const x = message.system?.extra ?? {}, sm = x.smith;
  if (!sm) return "";
  if (x.action !== "smith" && !["success", "critical", ""].includes(message.system.outcome ?? "")) return "";
  const party = get(sm.party);
  const done = new Map((sm.done ?? []).map(d => [d.uuid, d]));
  let html = sm.free ? `<div class="tws-bs-party">${I("fa-hammer")}<span>${esc(L("TWS.Smith.buildSub"))}</span></div>`
    : `<div class="tws-bs-party">${I("fa-coins")}<span>${F("TWS.Smith.party", { z: `<b>${Z.toGreen(party?.system?.zin)}</b>` })}</span></div>`;
  let any = false;
  for (const a of champsOf(sm)) {
    const weapons = a.items.filter(i => duraTracked(i) && (R.repairState(i.system.durability) || done.has(i.uuid)));
    if (!weapons.length) continue;
    any = true;
    const own = Z.toGreen(a.system.zin);
    html += `<div class="tws-bs-who">${I("fa-user")}${esc(a.name)}${sm.free ? "" : `<small>${esc(F("TWS.Smith.zin", { z: own }))}</small>`}</div>`;
    for (const w of weapons) {
      const d = w.system.durability, st = R.repairState(d);
      let right = "";
      if (st === "broken") right = `<span class="tws-bs-tag tws-bad">${esc(L("TWS.Smith.broken"))}</span>`;
      else if (st === "repaired") right = `<span class="tws-bs-tag">${esc(L("TWS.Smith.repaired"))}</span>`;
      else if (st === "can" && mayRepair(game.user, sm, w)) {
        const pay = sm.free ? {} : R.repairPay(own, Z.toGreen(party?.system?.zin));
        right = `<button type="button" class="tws-cbtn" data-tws-repair="${esc(w.uuid)}"${pay ? "" : " disabled"}>${I("fa-hammer")}${esc(L("TWS.Smith.repair"))}`
          + ` <small>${esc(sm.free ? L("TWS.Smith.free") : pay ? F("TWS.Smith.zin", { z: R.REPAIR_COST }) : L("TWS.Smith.short"))}</small></button>`;
      }
      const dd = done.get(w.uuid);
      const paid = !dd ? "" : sm.free ? L("TWS.Smith.free") : dd.party ? F("TWS.Smith.payBoth", { a: dd.own, b: dd.party }) : F("TWS.Smith.zin", { z: dd.own });
      const doneLine = dd ? `<div class="tws-bs-done">${I("fa-check")}<span>${F("TWS.Smith.paid", { name: `<b>${esc(dd.name)}</b>`, from: dd.from, to: `<b>${dd.to}</b>`, pay: esc(paid) })}</span></div>` : "";
      html += `<div class="tws-bs-row"><span class="tws-bs-name">${I("fa-hammer")}<b>${esc(w.name)}</b><span class="tws-bs-d">${d.value === 0 ? "0" : `${d.value} / ${d.max}`}</span></span>${right}${doneLine}</div>`;
    }
  }
  if (!any) html += `<div class="tws-bs-party">${I("fa-check")}<span>${esc(L("TWS.Smith.none"))}</span></div>`;
  return html;
}

/** Wire the card's Repair buttons. */
export function wireSmith(message, html) {
  for (const b of html.querySelectorAll("[data-tws-repair]")) b.addEventListener("click", async ev => {
    ev.preventDefault();
    ev.currentTarget.disabled = true;
    try { await asGM("smithRepair", { messageId: message.id, uuid: b.dataset.twsRepair }); }
    catch (err) { console.error("twilight-sword | repair", err); }
  });
}

/** GM: repair one weapon from a card. */
onGMInTurn("smithRepair", async ({ messageId, uuid }, userId) => {
  const m = game.messages.get(messageId), sm = m?.system?.extra?.smith;
  const w = get(uuid), user = game.users.get(userId);
  if (!sm || !w || w.type !== "weapon" || !mayRepair(user, sm, w)) return;
  const a = w.parent;
  if (!champsOf(sm).includes(a) || R.repairState(w.system.durability) !== "can") return;
  let own = 0, rest = 0;
  if (!sm.free) {
    const party = get(sm.party);
    const pay = R.repairPay(Z.toGreen(a.system.zin), Z.toGreen(party?.system?.zin));
    if (!pay) return ui.notifications.warn("TWS.Smith.short", { localize: true });
    own = pay.own; rest = pay.party;
    if (own) await a.update({ "system.zin": Z.take(a.system.zin, Z.fromGreen(own)) });
    if (rest) await party.update({ "system.zin": Z.take(party.system.zin, Z.fromGreen(rest)) });
  }
  const from = w.system.durability.value, to = from + 1;
  await w.update({ "system.durability.value": to, "system.durability.repaired": true });
  const done = [...(sm.done ?? []).filter(d => d.uuid !== uuid), { uuid, name: w.name, from, to, own, party: rest }];
  await m.update({ "system.extra.smith.done": done });
});

/** Redraw the last repair cards when a weapon's durability or someone's Zin changes. */
export function refreshSmithCards() {
  try {
    if (!ui.chat?.rendered) return;
    for (const m of game.messages.contents.slice(-40)) if (m.system?.extra?.smith) ui.chat.updateMessage(m);
  } catch (err) { console.error("twilight-sword | repair cards", err); }
}
export function registerSmithHooks() {
  Hooks.on("updateItem", (item, changes) => { if (item.type === "weapon" && foundry.utils.hasProperty(changes, "system.durability")) refreshSmithCards(); });
  Hooks.on("updateActor", (actor, changes) => { if (foundry.utils.hasProperty(changes, "system.zin")) refreshSmithCards(); });
}
