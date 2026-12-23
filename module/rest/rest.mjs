/**
 * Short Rest and Rest (core p. 57; approved mock-up rests v2, 2026-12-10).
 * The actor's owner does the rest (pop-up, rolls, changes, card). From the Party sheet the GM asks each Champion's
 * player over the system socket; Champions with no player online rest on the GM's screen.
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import { onUser, toUser, askInTurn } from "../socket.mjs";
import { popup, membersOf } from "../party/party.mjs";
import { cardHTML } from "../dice/card.mjs";
import * as R from "./rest-math.mjs";
import { rechargeSpells } from "../data/magic-item.mjs";
import { forage } from "../craft/forage.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;

const isNpc = actor => actor?.type === "npc";
const statusesOf = actor => R.removable(actor?.statuses ?? [], TWS.STATUS_KEYS ?? []);
const expendedSpells = actor => actor.items.filter(i => i.type === "spell" && i.system.expended);

/** Roll a formula ("1d12", "2", "1d4"); returns { total, dice: [{v, kept}] }. */
async function rollOf(formula) {
  try {
    const r = await new Roll(String(formula)).evaluate();
    const dice = r.dice.flatMap(d => d.results.map(x => ({ v: x.result, kept: true })));
    return { total: r.total, dice, roll: r };
  } catch { return { total: Math.trunc(Number(formula) || 0), dice: [] }; }
}

/** Sum of "On Short Rest" lines of the actor's items: { hearts, stamina, names }. */
async function featBonus(actor) {
  const lines = R.shortRestLines(actor.items.contents);
  const sum = async list => { let t = 0; for (const l of list) t += (await rollOf(l.amount)).total; return t; };
  const names = [...new Set([...lines.hearts, ...lines.stamina].map(l => l.name))];
  return { hearts: await sum(lines.hearts), stamina: await sum(lines.stamina), names };
}

const statusSelect = (actor, label, forced) => {
  const list = statusesOf(actor);
  const ko = actor.statuses?.has("ko");
  const opts = (forced && ko ? ["ko"] : list).map(s => `<option value="${s}">${esc(L(`TWS.Status.${s}`))}</option>`).join("");
  return list.length ? `<label class="tws-rs-pick" data-rs-status>${esc(label)}<select data-k-status ${forced && ko ? "disabled" : ""}>${opts}</select></label>` : "";
};

/** Homebrew setting: removing K.O. with a Short Rest brings Hearts up to 1. */
const koOneOn = () => { try { return !!game.settings.get(SYSTEM_ID, "koShortRest"); } catch { return false; } };

const koNote = actor => (actor.statuses?.has("ko")
  ? `<div class="tws-rs-ko">${I("fa-heart-crack")}<span>${F("TWS.Rest.koNote", { name: `<b>${esc(actor.name)}</b>` })}</span></div>` : "");

const pools = actor => {
  const h = actor.system.hearts ?? {}, s = actor.system.stamina ?? {};
  return `<div class="tws-xp-what"><b>${esc(actor.name)}</b> <small>· ${esc(L("TWS.Sheet.hearts"))} ${esc(h.value)}/${esc(h.max)} · ${esc(L("TWS.Sheet.stamina"))} ${esc(s.value)}/${esc(s.max)}</small></div>`;
};

/** "Short Rest again?" when one was taken since the last Rest. */
async function confirmAgain(actor, event) {
  const ok = await popup({
    title: L("TWS.Rest.short"), icon: "fa-mug-hot", event,
    body: `<div class="tws-xp-what">${F("TWS.Rest.usedQ", { name: `<b>${esc(actor.name)}</b>` })}</div>`,
    go: () => L("TWS.Rest.anyway"), read: () => true
  });
  return !!ok;
}

/** The Short Rest pop-up: { choice, status, spellId } or null. */
async function askShort(actor, event, feat) {
  const ko = actor.statuses?.has("ko");
  const open = R.openChoices(ko);
  const statuses = statusesOf(actor);
  const first = ko ? "status" : "hs";
  const opt = (v, html, cls = "") => {
    const off = !open.includes(v) || (v === "status" && !statuses.length);
    return `<label class="tws-rs-opt${cls}${off ? " tws-off" : ""}"><input type="radio" name="tws-rs-choice" value="${v}" ${v === first && !off ? "checked" : ""} ${off ? "disabled" : ""}><span>${html}</span></label>`;
  };
  const spells = isNpc(actor) ? [] : expendedSpells(actor);
  const spellPick = spells.length
    ? `<label class="tws-rs-pick" data-rs-spell>${esc(L("TWS.Rest.spellPick"))}<select data-k-spell>${spells.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}<option value="">${esc(L("TWS.Rest.none"))}</option></select></label>` : "";
  const refills = R.usesToRefill(actor.items.contents, "short");
  const extra = [
    ...feat.names.map(n => `${I("fa-fire")}<span><b>${esc(n)}</b>: ${esc(featText(feat))}</span>`).slice(0, 1),
    refills.length ? `${I("fa-rotate")}<span>${esc(L("TWS.Rest.refills"))}: ${esc(refills.map(i => i.name).join(", "))}</span>` : ""
  ].join("");
  const body = pools(actor) + koNote(actor)
    + `<div class="tws-rs-opts">`
    + opt("hs", `${I("fa-heart")} ${F("TWS.Rest.o1", { d: "<b>1D12</b>", n: "<b>2</b>" })}`)
    + opt("h2", `${I("fa-heart")} ${F("TWS.Rest.o2", { d: "<b>2D12</b>" })}`)
    + opt("s4", `${I("fa-bolt")} ${F("TWS.Rest.o3", { n: "<b>4</b>" })}`)
    + opt("status", esc(L("TWS.Rest.o4")))
    + opt("forage", `${I("fa-seedling")} ${esc(L("TWS.Rest.o5"))}`, " tws-rs-forage")
    + `</div>${statusSelect(actor, L("TWS.Rest.statusPick"), true)}`
    + `<div data-rs-more>${spellPick || extra ? `<div class="tws-rs-sep"></div>` : ""}${spellPick}${extra ? `<div class="tws-rs-sum">${extra}</div>` : ""}</div>`;
  const choiceOf = pop => pop.querySelector('input[name="tws-rs-choice"]:checked')?.value ?? "";
  return popup({
    title: L("TWS.Rest.short"), icon: "fa-mug-hot", event, body,
    go: pop => {
      const c = choiceOf(pop);
      for (const o of pop.querySelectorAll(".tws-rs-opt")) o.classList.toggle("tws-on", o.querySelector("input").checked);
      const st = pop.querySelector("[data-rs-status]");
      if (st) st.hidden = c !== "status";
      pop.querySelector("[data-rs-more]").hidden = c === "forage";
      const i = pop.querySelector('[data-xp="go"] i');
      if (i) i.className = `fa-solid ${c === "forage" ? "fa-seedling" : "fa-mug-hot"}`;
      return L(c === "forage" ? "TWS.Rest.o5" : "TWS.Rest.short");
    },
    ok: pop => !!choiceOf(pop),
    read: pop => ({
      choice: choiceOf(pop),
      status: pop.querySelector("[data-k-status]")?.value ?? "",
      spellId: pop.querySelector("[data-k-spell]")?.value ?? ""
    })
  });
}

const featText = feat => [feat.hearts ? `+${feat.hearts} ${L("TWS.Sheet.hearts")}` : "", feat.stamina ? `+${feat.stamina} ${L("TWS.Sheet.stamina")}` : ""].filter(Boolean).join(", ");

/** Effects a Rest ends: those lasting "until time passes" (flag set when applied). */
const timeEffects = actor => actor.effects.filter(e => e.getFlag(SYSTEM_ID, "untilTime"));

/** The Rest pop-up: { status } or null. */
async function askRest(actor, event) {
  const plan = R.restPlan(actor.system);
  const spells = isNpc(actor) ? [] : expendedSpells(actor);
  const refills = R.usesToRefill(actor.items.contents, "rest");
  const ends = timeEffects(actor);
  const rows = [
    `${I("fa-heart")}<span>${esc(L("TWS.Sheet.hearts"))} ${esc(plan.hearts.from)} → <b>${esc(plan.hearts.to)}</b></span>`,
    `${I("fa-bolt")}<span>${esc(L("TWS.Sheet.stamina"))} ${esc(plan.stamina.from)} → <b>${esc(plan.stamina.to)}</b></span>`,
    spells.length ? `${I("fa-wand-sparkles")}<span>${esc(spells.length === 1 ? L("TWS.Rest.spells1") : F("TWS.Rest.spellsN", { n: spells.length }))} <small>(${esc(spells.map(s => s.name).join(", "))})</small></span>` : "",
    refills.length ? `${I("fa-rotate")}<span>${esc(L("TWS.Rest.refills"))}: ${esc(refills.map(i => i.name).join(", "))}</span>` : "",
    ends.length ? `${I("fa-hourglass-end")}<span>${esc(L("TWS.Rest.ends"))}: ${esc(ends.map(e => e.name).join(", "))} <small>(${esc(L("TWS.Duration.untilTime").toLowerCase())})</small></span>` : ""
  ].join("");
  const status = statusSelect(actor, L("TWS.Rest.o4"), true);
  const body = `<div class="tws-xp-what"><b>${esc(actor.name)}</b> <small>· ${esc(L("TWS.Rest.restSub"))}</small></div>` + koNote(actor)
    + `<div class="tws-rs-sum">${rows}</div>` + (status ? `<div class="tws-rs-sep"></div>${status}` : "");
  return popup({
    title: L("TWS.Rest.rest"), icon: "fa-campground", event, body,
    go: () => L("TWS.Rest.rest"),
    read: pop => ({ status: pop.querySelector("[data-k-status]")?.value ?? "" })
  });
}

/** Remove one status (its effect), K.O. through Foundry's status toggle. */
async function removeStatus(actor, status) {
  if (!status || !actor.statuses?.has(status)) return "";
  await actor.toggleStatusEffect(status, { active: false });
  return status;
}

/** Refill item uses; returns their names. */
async function refill(actor, kind) {
  const items = R.usesToRefill(actor.items.contents, kind);
  if (items.length) await actor.updateEmbeddedDocuments("Item", items.map(i => ({ _id: i.id, "system.uses.value": i.system.uses.max })));
  // magic weapons and gear: each spell once between Rests (core p. 101)
  const spells = kind === "rest" ? rechargeSpells(actor.items.contents) : [];
  if (spells.length) await actor.updateEmbeddedDocuments("Item", spells.map(({ name, ...u }) => u));
  return [...items.map(i => i.name), ...spells.map(u => u.name).filter(n => !items.some(i => i.name === n))];
}

async function postCard(actor, extra, rolls = []) {
  const system = { kind: "rest", extra };
  return ChatMessage.create({ type: "roll", system, rolls, speaker: ChatMessage.getSpeaker({ actor }), content: cardHTML(system) });
}

/** Short Rest for an actor (owner's screen). */
export async function shortRest(actor, { event = null } = {}) {
  if (!actor?.isOwner || !["champion", "npc"].includes(actor.type)) return;
  if (actor.system.rest?.shortUsed && !(await confirmAgain(actor, event))) return;
  const feat = await featBonus(actor);
  const pick = await askShort(actor, event, feat);
  if (!pick?.choice) return;
  const extra = { icon: pick.choice === "forage" ? "fa-seedling" : "fa-mug-hot", title: "TWS.Rest.short", sub: [actor.name], action: pick.choice };
  // Forage instead (p. 57): the Forage pop-up; the Short Rest is used once the roll is made
  if (pick.choice === "forage") {
    if (await forage(actor, { event })) await actor.update({ "system.rest.shortUsed": true });
    return null;
  }
  const ko = actor.statuses?.has("ko");
  const choice = ko ? "status" : pick.choice;
  const dice = R.shortDice(choice);
  const r = dice ? await rollOf(dice) : { total: 0, dice: [] };
  const plan = R.shortPlan({ choice, hearts: actor.system.hearts, stamina: actor.system.stamina, rolled: r.total,
    featHearts: feat.hearts, featStamina: feat.stamina, npc: isNpc(actor), koOne: ko && koOneOn() });
  await actor.update({ "system.hearts.value": plan.hearts.to, "system.stamina.value": plan.stamina.to, "system.rest.shortUsed": true });
  const removed = choice === "status" ? await removeStatus(actor, ko ? "ko" : pick.status) : "";
  let spell = "";
  const sp = pick.spellId ? actor.items.get(pick.spellId) : null;
  if (sp?.system.expended) { await sp.update({ "system.expended": false }); spell = sp.name; }
  const uses = await refill(actor, "short");
  Object.assign(extra, { action: choice, formula: dice ? dice.toUpperCase() : "", total: r.total, dice: r.dice,
    hearts: plan.hearts, stamina: plan.stamina, feat: feat.names[0] ?? "", featHearts: feat.hearts, featStamina: feat.stamina,
    removed, spell, uses });
  return postCard(actor, extra, r.roll ? [r.roll] : []);
}

/** Rest for an actor (owner's screen). */
export async function longRest(actor, { event = null } = {}) {
  if (!actor?.isOwner || !["champion", "npc"].includes(actor.type)) return;
  const pick = await askRest(actor, event);
  if (!pick) return;
  const plan = R.restPlan(actor.system);
  const ko = actor.statuses?.has("ko");
  await actor.update({ "system.hearts.value": plan.hearts.to, "system.stamina.value": plan.stamina.to, "system.rest.shortUsed": false });
  const removed = await removeStatus(actor, ko ? "ko" : pick.status);
  const spells = isNpc(actor) ? [] : expendedSpells(actor);
  if (spells.length) await actor.updateEmbeddedDocuments("Item", spells.map(s => ({ _id: s.id, "system.expended": false })));
  const uses = await refill(actor, "rest");
  const ends = timeEffects(actor);
  const ended = ends.map(e => e.name);
  if (ends.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ends.map(e => e.id));
  return postCard(actor, { icon: "fa-campground", title: "TWS.Rest.rest", sub: [actor.name], action: "rest",
    hearts: plan.hearts, stamina: plan.stamina, spellsN: spells.length, uses, removed, ended });
}

/* ------------------------------------------------------------------ party (GM) */

/** Who rests each Champion: an active player who owns it (its character's user first), else the GM. */
export function restUser(actor) {
  const players = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return players.find(u => u.character?.id === actor.id) ?? players[0] ?? null;
}

/** Party sheet (GM): confirm, then ask each Champion's player; the rest on the GM's screen, one after another. */
export async function partyRest(party, kind, event) {
  if (!game.user.isGM) return;
  const champs = membersOf(party).filter(a => a.type === "champion");
  if (!champs.length) return ui.notifications.info("TWS.Rest.noChampions", { localize: true });
  const short = kind === "short";
  const rows = champs.map(a => { const u = restUser(a); return `<b>${esc(a.name)}</b><span>${esc(u ? F("TWS.Rest.pBy", { name: u.name }) : L("TWS.Rest.pYou"))}</span>`; }).join("");
  const ok = await popup({
    title: L(short ? "TWS.Rest.pShort" : "TWS.Rest.pRest"), icon: short ? "fa-mug-hot" : "fa-campground", event,
    body: `<div class="tws-xp-cost">${esc(L("TWS.Rest.pWho"))}</div><div class="tws-rs-who">${rows}</div><div class="tws-rs-hint">${esc(L("TWS.Rest.npcs"))}</div>`,
    go: () => L("TWS.Rest.start"), read: () => true
  });
  if (!ok) return;
  return restMembers(party, kind);
}

/** GM: every Champion of the party rests (their player chooses; no player online → on the GM's screen). Camp and Inn use it. */
export async function restMembers(party, kind) {
  if (!game.user.isGM) return;
  const short = kind === "short";
  const champs = membersOf(party).filter(a => a.type === "champion");
  const mine = [];
  for (const a of champs) {
    const u = restUser(a);
    if (u) toUser(u.id, "restAsk", { actorUuid: a.uuid, kind });
    else mine.push(a);
  }
  for (const a of mine) await (short ? shortRest(a) : longRest(a));
}

/** A player's client: the GM asked this user to rest one of their Champions. */
export function registerRest() {
  onUser("restAsk", async ({ actorUuid, kind }) => {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor?.isOwner) return;
    return askInTurn(() => (kind === "short" ? shortRest(actor) : longRest(actor)));
  });
}
