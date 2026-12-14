/**
 * Defeat (core p. 49, p. 117; approved mock-up defeat v3, 2026-12-10; batch I).
 * Damage that leaves a Champion at 0 Hearts or below: Wound, then their player rolls Will from a pop-up (GM if no player
 * online). Failed → K.O. More below 0 than Will → K.O. at once. NPCs: K.O. at 0. A K.O. Champion with BOON gets a pop-up
 * to save themselves; anyone else saves from the card. At the start of their turn a Champion at 0 or below (not K.O.)
 * rolls Will again. Every Champion in the combat K.O. → the fight is lost and the combat ends.
 *
 * Who runs it: one client per actor, the same one the Rest uses (the active player who owns it, preferring the user whose
 * character it is; else the active GM). Card changes a player can't make go through the GM (`asGM`).
 */
import { onGM, asGM } from "../socket.mjs";
import { popup } from "../party/party.mjs";
import { rollCheck, postCard } from "../dice/roll.mjs";
import * as D from "./defeat-math.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const minus = n => String(n).replace("-", "−");

const willOf = actor => Number(actor.system.abilities?.wil?.value) || 0;
const heartsOf = actor => Number(actor.system.hearts?.value) || 0;
const isKo = actor => !!actor.statuses?.has("ko");

/** The user who handles this actor's defeat: its active player (their own character first), else the active GM. */
export function deciderOf(actor) {
  const players = game.users.filter(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return players.find(u => u.character?.id === actor.id) ?? players[0] ?? game.users.activeGM ?? null;
}
const mine = actor => deciderOf(actor)?.id === game.user.id;

const asking = new Set();   // actors with a Defeat pop-up open on this client
const lostDone = new Set(); // combats already lost (GM)

async function setStatus(actor, id, active) {
  if (!!actor.statuses?.has(id) === active) return;
  await actor.toggleStatusEffect(id, { active });
}

/** Hook (all clients): Hearts went down. Only the decider acts. */
function onUpdate(actor, changes, options) {
  try {
    if (!["champion", "npc"].includes(actor?.type)) return;
    if (!foundry.utils.hasProperty(changes, "system.hearts.value") || options?.twsNoDefeat) return;
    const plan = D.defeatCheck({ type: actor.type, before: options?.twsHeartsFrom, after: heartsOf(actor), will: willOf(actor), ko: isKo(actor) });
    if (!plan || !mine(actor)) return;
    startDefeat(actor, plan).catch(err => console.error("twilight-sword | defeat", err));
  } catch (err) { console.error("twilight-sword | defeat hook", err); }
}

/** Hook (the updating client): remember Hearts before the change; the options reach every client. */
function onPreUpdate(actor, changes, options) {
  try {
    if (foundry.utils.hasProperty(changes, "system.hearts.value")) options.twsHeartsFrom = heartsOf(actor);
  } catch { /* never block an update */ }
}

/** A defeat card (auto K.O., NPC, turn start, fight lost). */
function defeatCard(actor, defeat, { whisper = null, rolls = [] } = {}) {
  const system = { kind: "defeat", extra: { action: "defeat", title: "TWS.Defeat.title", sub: [], icon: defeat.mode === "lost" ? "fa-skull" : "fa-heart-crack", defeat } };
  if (!whisper) return postCard(actor, system, rolls);
  return ChatMessage.create({ type: "roll", system, rolls, speaker: ChatMessage.getSpeaker({ actor }), whisper, content: "" });
}

export async function startDefeat(actor, plan) {
  if (plan.mode === "npc") {
    await setStatus(actor, "ko", true);
    return defeatCard(actor, { mode: "npc", actorUuid: actor.uuid, name: actor.name });
  }
  // a feat may spare the Wound at 0 Hearts (phase 0.4)
  if (!actor.system.rules?.has?.("noWound")) await setStatus(actor, "wound", true);
  if (plan.mode === "auto") {
    await setStatus(actor, "ko", true);
    const msg = await defeatCard(actor, { mode: "auto", actorUuid: actor.uuid, name: actor.name, hearts: heartsOf(actor), below: plan.below, will: willOf(actor), ko: true });
    return afterKo(actor, msg);
  }
  return askWill(actor);
}

/** The Defeat pop-up: the roll must be made (no Cancel). */
async function askWill(actor) {
  if (asking.has(actor.uuid)) return null;
  asking.add(actor.uuid);
  try {
    const body = `<div class="tws-df-hp"><span>${F("TWS.Defeat.drops", { name: `<b>${esc(actor.name)}</b>` })}</span><b>${esc(minus(heartsOf(actor)))}</b><span>${esc(L("TWS.Sheet.hearts"))}</span></div>`
      + `<div class="tws-rs-ko">${I("fa-heart-crack")}<span>${esc(L("TWS.Defeat.woundNote"))}</span></div>`
      + `<div class="tws-df-will">${I("fa-dice-d20")}<span>${F("TWS.Defeat.rollTo", { n: willOf(actor) })}</span>${I("fa-rotate")}<span>${esc(L("TWS.Defeat.again"))}</span></div>`;
    await popup({ title: L("TWS.Defeat.title"), icon: "fa-dice-d20", body, modal: true, go: () => L("TWS.Defeat.roll"), read: () => true });
  } finally { asking.delete(actor.uuid); }
  return rollWill(actor);
}

/** Roll Will for defeat; failed → K.O. (and the BOON pop-up). */
export async function rollWill(actor, { turn = false } = {}) {
  if (isKo(actor)) return null;
  const defeat = { mode: turn ? "turn" : "roll", actorUuid: actor.uuid, name: actor.name, hearts: heartsOf(actor), ko: false };
  const msg = await rollCheck(actor, "wil", { extra: { defeat }, sub: ["TWS.Defeat.title"] });
  if (!msg) return null;
  if (!D.failsDefeat(msg.system.outcome)) return msg;
  await setStatus(actor, "ko", true);
  await msg.update({ "system.extra.defeat.ko": true });
  return afterKo(actor, msg);
}

/** After K.O.: the Champion's own BOON pop-up (if they have BOON), then the fight-lost check. */
async function afterKo(actor, msg) {
  if (actor.type !== "champion") return msg;
  if ((Number(actor.system.boon?.value) || 0) > 0) {
    await asGM("defeatCard", { messageId: msg.id, set: { "system.extra.defeat.asking": true } });
    const body = `<div class="tws-rs-ko">${I("fa-face-dizzy")}<span>${F("TWS.Defeat.boonQ", { name: `<b>${esc(actor.name)}</b>` })}</span></div>`
      + `<div class="tws-rs-hint">${esc(L("TWS.Defeat.saveHint"))}</div>`;
    const yes = await popup({ title: L("TWS.Defeat.boonTitle"), icon: "fa-clover", body, modal: true, cancel: L("TWS.Defeat.notNow"),
      go: () => L("TWS.Defeat.save"), read: () => true });
    await asGM("defeatCard", { messageId: msg.id, set: { "system.extra.defeat.asking": false } });
    if (yes) return saveWithBoon(msg, actor.uuid);
  }
  await asGM("defeatLost", {});
  return msg;
}

/** Save a K.O. Champion with a Champion's BOON (the GM does it: target, saver and card). */
export function saveWithBoon(message, saverUuid) {
  return asGM("defeatSave", { messageId: message.id, saverUuid });
}

/** GM: spend the saver's BOON, remove K.O., Hearts become 1D12 (never lower), write it on the card. */
async function gmSave({ messageId, saverUuid }, userId) {
  const msg = game.messages.get(messageId);
  const d = msg?.system?.extra?.defeat;
  if (!d?.ko || d.saved) return;
  const target = await fromUuid(d.actorUuid);
  const saver = await fromUuid(saverUuid);
  const user = game.users.get(userId);
  if (!target || saver?.type !== "champion" || !user || !(user.isGM || saver.testUserPermission(user, "OWNER"))) return;
  if ((Number(saver.system.boon?.value) || 0) < 1 || !isKo(target)) return;
  const roll = await new Roll("1d12").evaluate();
  try { game.dice3d?.showForRoll?.(roll, game.user, true); } catch {}
  foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice }, true);
  const from = heartsOf(target), to = D.savedHearts(from, roll.total);
  await saver.update({ "system.boon.value": 0 });
  await target.update({ "system.hearts.value": to }, { twsNoDefeat: true });
  await setStatus(target, "ko", false);
  await msg.update({ "system.extra.defeat.saved": { by: saver.name, roll: roll.total, from, to }, "system.extra.defeat.asking": false });
}

/** GM: small changes to a defeat card (a player can't update the GM's or another player's message). */
async function gmCard({ messageId, set }) {
  const msg = game.messages.get(messageId);
  if (!msg || !set) return;
  const ok = Object.keys(set).every(k => ["system.extra.defeat.asking", "system.extra.defeat.done"].includes(k));
  if (ok) await msg.update(set);
}

/** GM: every Champion in the started combat is K.O. (and no K.O. player is still answering the BOON pop-up) → lost. */
async function gmLost() {
  const combat = game.combat;
  if (!combat?.started || lostDone.has(combat.id)) return;
  const champs = [...new Map(combat.combatants.filter(c => c.actor?.type === "champion").map(c => [c.actor.uuid, c.actor])).values()];
  if (!D.allKo(champs.map(a => ({ ko: isKo(a) })))) return;
  const open = game.messages.contents.slice(-40).some(m => m.system?.extra?.defeat?.asking);
  if (open) return;
  lostDone.add(combat.id);
  await ChatMessage.create({ type: "roll", content: "", speaker: { alias: game.user.name },
    system: { kind: "defeat", extra: { action: "defeat", title: "TWS.Defeat.lostT", sub: [], icon: "fa-skull", defeat: { mode: "lost" } } } });
  await combat.delete();
}

/** GM: at the start of a turn, a Champion at 0 or below and not K.O. gets a card to roll Will (owners and GMs only). */
const turnsDone = new Set();
function onCombat(combat, changes) {
  try {
    if (!game.user.isActiveGM || !combat?.started) return;
    if (!("turn" in changes) && !("round" in changes)) return;
    const c = combat.combatant, actor = c?.actor;
    if (!actor || !D.turnRoll({ type: actor.type, hearts: heartsOf(actor), ko: isKo(actor) })) return;
    const key = `${combat.id}|${combat.round}|${combat.turn}`;
    if (turnsDone.has(key)) return;
    turnsDone.add(key);
    const whisper = game.users.filter(u => u.isGM || actor.testUserPermission(u, "OWNER")).map(u => u.id);
    defeatCard(actor, { mode: "turnAsk", actorUuid: actor.uuid, name: actor.name, hearts: heartsOf(actor), will: willOf(actor) }, { whisper })
      .catch(err => console.error("twilight-sword | defeat turn", err));
  } catch (err) { console.error("twilight-sword | defeat turn", err); }
}

/** Card button: roll Will from the turn-start card. */
export async function rollFromTurnCard(message) {
  const d = message.system?.extra?.defeat;
  const actor = d?.actorUuid ? await fromUuid(d.actorUuid) : null;
  if (!actor?.isOwner || d.done) return;
  await asGM("defeatCard", { messageId: message.id, set: { "system.extra.defeat.done": true } });
  return rollWill(actor, { turn: true });
}

export function registerDefeat() {
  Hooks.on("preUpdateActor", onPreUpdate);
  Hooks.on("updateActor", onUpdate);
  Hooks.on("updateCombat", onCombat);
  onGM("defeatSave", gmSave);
  onGM("defeatCard", gmCard);
  onGM("defeatLost", gmLost);
}
