/**
 * Journey (approved mock-up mockups/journey.html v2, 2026-12-16; core p. 109, 126–131).
 * Players (Party sheet): roles, Travel roll, Camp, Inn, their camp action. GM (Journey panel): weather, travel table
 * and die, Days left, countdowns. Everything is stored on the Party. Players don't own the Party or the GM's cards:
 * their changes go through the active GM (system socket).
 * In combat: thunder rolls each Round (STORM 2+), Burn / Freeze at the start of a Champion's Turn (HOT 2, COLD).
 */
import { SYSTEM_ID } from "../config.mjs";
import { asGM, onGM, toUser, onUser, isLeadGM, onGMInTurn, inTurn, askInTurn } from "../socket.mjs";
import { membersOf } from "../party/party.mjs";
import { lineDuration } from "../data/fx.mjs";
import { postNotice } from "../monster/notice.mjs";
import { ruleTables, tableFor, regionTables } from "../tables/rule-tables.mjs";
import * as J from "./journey-math.mjs";
import { rowFor } from "../craft/craft-math.mjs";
import { weatherOf, feltWeather, guardUpdate, journeyOn } from "./weather.mjs";

const num = v => Math.trunc(Number(v) || 0);
const rand = d => Math.max(1, Math.ceil(CONFIG.Dice.randomUniform() * d));
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

/* ------------------------------------------------------------------ helpers */

const champions = party => membersOf(party).filter(a => a.type === "champion");
const canUse = (party, user) => !!user && (user.isGM || membersOf(party).some(a => a.testUserPermission(user, "OWNER")));
async function partyFrom(uuid) { const p = uuid ? await fromUuid(uuid) : null; return p?.type === "party" ? p : null; }
const jOf = party => party.system.journey ?? {};
const actorSync = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };

/** Travel tables for the panel: the Rule tables travel slot ("" = that slot), then the region tables. */
export async function travelTables() {
  const out = [];
  const core = await tableFor("travel");
  out.push({ key: "", name: core?.name ?? game.i18n.localize("TWS.RuleTables.travel") });
  for (const t of await regionTables()) out.push({ key: t.uuid, name: t.name });
  return out;
}

/** The travel row for a roll: { name, text } ("" without a table). A choice that is no longer a region table uses the travel slot. */
async function travelRow(uuid, n) {
  const regions = ruleTables().regions;
  const t = uuid && regions.includes(uuid) ? (await regionTables()).find(x => x.uuid === uuid) ?? null : await tableFor("travel");
  if (!t) return { name: "", text: "" };
  const rows = (t.results?.contents ?? []).map(x => ({ range: x.range, text: (String(x.description ?? "").replace(/<[^>]*>/g, "").trim() || String(x.name ?? "").trim()),
    fx: x.getFlag?.(SYSTEM_ID, "fx") ?? [] }));
  const row = rowFor(rows, n);
  return { name: t.name, text: row?.text ?? "", fx: row?.fx ?? [] };
}

async function post(extra, { speaker = null, gm = false, rolls = [] } = {}) {
  return ChatMessage.create({
    type: "roll", speaker: speaker ?? { alias: game.user.name }, rolls, ...(gm ? { whisper: gmIds() } : {}),
    system: { kind: "journey", extra }
  });
}

const speakerFor = party => {
  const leader = actorSync(jOf(party).leader);
  return ChatMessage.getSpeaker({ actor: leader ?? party });
};

/* ------------------------------------------------------------------ player actions (through the GM) */

export const setRole = (party, role, uuid) => asGM("jyRole", { partyUuid: party.uuid, role, uuid: uuid || "" });
export const travelRoll = party => asGM("jyTravel", { partyUuid: party.uuid });
export const makeCamp = party => asGM("jyCamp", { partyUuid: party.uuid });
export const stayAtInn = party => asGM("jyInn", { partyUuid: party.uuid });

onGMInTurn("jyRole", async ({ partyUuid, role, uuid }, userId) => {
  const party = await partyFrom(partyUuid), user = game.users.get(userId);
  if (!party || !["leader", "guide"].includes(role) || !canUse(party, user)) return;
  const members = membersOf(party);
  const next = uuid ? members.find(a => a.uuid === uuid) : null;
  if (uuid && !next) return;
  if (role === "leader" && next && next.type !== "champion") return;
  if (!user.isGM) {
    // a player puts their own character in a free role, or takes it out
    const cur = actorSync(jOf(party)[role]);
    if (cur && !cur.testUserPermission(user, "OWNER")) return;
    if (next && !next.testUserPermission(user, "OWNER")) return;
  }
  const up = { [`system.journey.${role}`]: next?.uuid ?? "" };
  // one character, one role
  const other = role === "leader" ? "guide" : "leader";
  if (next && jOf(party)[other] === next.uuid) up[`system.journey.${other}`] = "";
  await party.update(up);
});

onGMInTurn("jyTravel", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const j = jOf(party);
  const of = J.rollsPerDay(!!j.guide);
  if (num(j.roll) >= of) return userNote(userId, "TWS.Journey.dayDone");
  // automation off: no GM panel, so the travel table with a D12
  const die = journeyOn() && J.TRAVEL_DICE.includes(num(j.die)) ? num(j.die) : 12;
  const roll = await new Roll(`1d${die}`).evaluate();
  const row = await travelRow(journeyOn() ? j.table : "", roll.total);
  const r = num(j.roll) + 1;
  await party.update({ "system.journey.roll": r });
  await post({
    title: "TWS.Journey.travelRoll", icon: "fa-route", partyUuid: party.uuid,
    sub: [{ k: "TWS.Journey.daySub", d: { day: num(j.day) || 1, r, n: of } }],
    j: { t: "travel", die, n: roll.total, table: row.name, text: row.text }
  }, { speaker: speakerFor(party), rolls: [roll] });
  await eventRolls(party, row);
});

/**
 * A travel event that asks for a roll (Row effects "Roll (ability)", 2026-12-18): a card with a Roll button per line for
 * every Champion; a failure gives the line's statuses and/or damage (no Armor unless the line says it is an attack).
 */
async function eventRolls(party, row) {
  const lines = (row.fx ?? []).filter(l => l?.kind === "check" && l.chosen);
  if (!lines.length) return;
  const name = String(row.text ?? "").split(":")[0].trim().slice(0, 60) || row.name;
  const btns = lines.map(l => ({
    m: "save", pub: true, icon: "fa-dice-d20", key: "TWS.Journey.eventRoll", data: { name, ab: `TWS.Ability.${l.chosen}.abbr` }, rolled: [],
    save: { ab: l.chosen, statuses: [l.status, l.status2].filter(Boolean), dur: "", durN: "", dmg: String(l.dmg ?? "").trim(), noArmor: !l.armor, feat: name }
  }));
  await postNotice({ title: name, icon: "fa-route", sub: ["TWS.Journey.travelRoll"], btns, gm: false, speaker: speakerFor(party) });
}

onGM("jyCamp", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const j = jOf(party);
  const rows = champions(party).map(a => ({ uuid: a.uuid, name: a.name, act: "", res: null }));
  await post({
    title: "TWS.Journey.camp", icon: "fa-campground", partyUuid: party.uuid,
    sub: [{ k: "TWS.Journey.dayN", d: { day: num(j.day) || 1 } }],
    j: { t: "camp", req: { safety: true, shelter: !(journeyOn() && j.weather?.type), food: true }, rows, lines: [], ended: false }
  }, { speaker: speakerFor(party) });
});

onGM("jyInn", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const next = await inTurn(async () => {
    const n = J.nextDay(jOf(party));
    await party.update({ "system.journey.day": n.day, "system.journey.roll": 0, "system.journey.left": n.left });
    return n;
  });
  await postNotice({ title: "TWS.Journey.inn", icon: "fa-bed", gm: false, sub: [party.name],
    lines: [{ icon: "fa-sun", key: "TWS.Journey.innDay", data: { day: String(next.day) }, cls: "tws-jc-wx" }] });
  const { restMembers } = await import("../rest/rest.mjs");
  await restMembers(party, "rest");
});

/** A short note to the user who asked (their own client). */
function userNote(userId, key) {
  if (userId === game.user.id) return ui.notifications.info(key, { localize: true });
  toUser(userId, "jyNote", { key });
}

/* ------------------------------------------------------------------ cards: travel Short Rest, camp */

/** Travel card: each player rests their own Champion; the GM asks the whole party. */
export async function travelShortRest(message) {
  const party = await partyFrom(message.system?.extra?.partyUuid);
  if (!party) return;
  const R = await import("../rest/rest.mjs");
  if (game.user.isGM) return R.partyRest(party, "short");
  const mine = champions(party).filter(a => a.isOwner).sort((a, b) => (b === game.user.character) - (a === game.user.character));
  if (mine[0]) return R.shortRest(mine[0]);
}

/* Camp (mock-up v3): each player picks an action for their Champion and can change it; End camp (anyone in the
   party) locks the choices and runs every action at once, each on its player's screen; then the GM's "Night at the
   camp" pop-up: Quiet night → the rest at once; Monsters attack → Watch rolls, the fight, Rest after the fight.
   Phases (j.phase): choose → acts → night → fight → ended. */
const RUN_ACTS = ["cook", "forage", "arrows", "scout"];
const phaseOf = j => j?.phase ?? (j?.ended ? "ended" : "choose");
async function campMsg(messageId) {
  const message = game.messages.get(messageId);
  const j = foundry.utils.deepClone(message?.system?.extra?.j);
  return j?.t === "camp" ? { message, j } : {};
}

/** A player picks, switches or clears (same action again) their Champion's camp action. Nothing runs yet. */
export async function campAct(message, uuid, act) {
  const j = message.system?.extra?.j;
  const row = j?.rows?.find(r => r.uuid === uuid);
  if (!row || phaseOf(j) !== "choose" || !J.CAMP_ACTS.includes(act)) return;
  const actor = await fromUuid(uuid);
  if (!actor?.isOwner) return;
  return asGM("jyCampPick", { messageId: message.id, uuid, act: row.act === act ? "" : act });
}

onGMInTurn("jyCampPick", async ({ messageId, uuid, act }, userId) => {
  const { message, j } = await campMsg(messageId), user = game.users.get(userId);
  const row = j?.rows?.find(r => r.uuid === uuid);
  if (!row || phaseOf(j) !== "choose" || (act && !J.CAMP_ACTS.includes(act))) return;
  const actor = actorSync(uuid);
  if (!user?.isGM && !actor?.testUserPermission(user, "OWNER")) return;
  row.act = act || "";
  row.res = null;
  await message.update({ "system.extra.j": j });
});

/** End camp: anyone in the party. */
export const campEndCamp = message => asGM("jyCampEnd", { messageId: message.id });

onGM("jyCampEnd", async ({ messageId }, userId) => {
  // only the write waits its turn: the actions below report back through the same queue
  const j = await inTurn(async () => {
    const { message, j } = await campMsg(messageId);
    const party = await partyFrom(message?.system?.extra?.partyUuid);
    if (!j || !party || phaseOf(j) !== "choose" || !canUse(party, game.users.get(userId))) return null;
    j.phase = "acts";
    for (const r of j.rows) r.done = !RUN_ACTS.includes(r.act);
    await message.update({ "system.extra.j": j });
    return j;
  });
  if (!j) return;
  const { restUser } = await import("../rest/rest.mjs");
  const mine = [];
  for (const r of j.rows.filter(x => !x.done)) {
    const actor = await fromUuid(r.uuid);
    const u = actor ? restUser(actor) : null;
    if (u) toUser(u.id, "jyDoAct", { messageId, uuid: r.uuid, act: r.act });
    else mine.push(r);
  }
  if (!j.rows.some(x => !x.done)) return toNight(messageId);
  // the GM's own Champions (no player online), one after another
  for (const r of mine) await runAct(messageId, r.uuid, r.act);
});

/** Runs one camp action on this screen and reports it to the GM. */
async function runAct(messageId, uuid, act) {
  let res = null;
  try {
    const actor = await fromUuid(uuid);
    if (actor?.isOwner) res = await doAct(actor, act);
  } catch (err) { console.error(`${SYSTEM_ID} | camp action`, err); }
  return asGM("jyCampDone", { messageId, uuid, res });
}

async function doAct(actor, act) {
  if (act === "cook") { const { craft } = await import("../craft/craft.mjs"); await craft(actor); return null; }
  if (act === "forage") { const { forage } = await import("../craft/forage.mjs"); await forage(actor); return null; }
  if (act === "arrows") {
    const r = await new Roll("1d8").evaluate();
    await addArrows(actor, r.total);
    return { k: "TWS.Journey.arrowsDone", d: { n: r.total } };
  }
  if (act === "scout") {
    const msg = await actor.rollCheck("per", { sub: ["TWS.Journey.a.scout"], extra: { applied: true } });
    if (!msg) return null;
    const s = msg.system ?? {};
    const ok = ["success", "critical"].includes(s.outcome);
    return { k: ok ? "TWS.Journey.scoutOk" : "TWS.Journey.scoutNo", d: { r: s.result, t: s.target } };
  }
  return null;
}

/** Arrows: added to the ammunition a weapon of the Champion uses (equipped first), else its only ammunition, else a new stack. */
async function addArrows(actor, n) {
  const isAmmo = i => i?.type === "gear" && i.system.category === "ammunition";
  const weapons = actor.items.filter(i => i.type === "weapon").sort((a, b) => Number(!!b.system.equipped) - Number(!!a.system.equipped));
  const all = actor.items.filter(isAmmo);
  const ammo = weapons.map(w => actor.items.get(w.system.ammo?.itemId ?? "")).find(isAmmo) ?? (all.length === 1 ? all[0] : null);
  if (ammo) return ammo.update({ "system.quantity": num(ammo.system.quantity) + n });
  return actor.createEmbeddedDocuments("Item", [{ name: game.i18n.localize("TWS.Journey.arrows"), type: "gear", img: "icons/weapons/ammunition/arrows-fletching-steel.webp",
    system: { category: "ammunition", quantity: n } }]);
}

onGM("jyCampDone", async ({ messageId, uuid, res }, userId) => {
  const last = await inTurn(async () => {
    const { message, j } = await campMsg(messageId), user = game.users.get(userId);
    const row = j?.rows?.find(r => r.uuid === uuid);
    if (!row || row.done || phaseOf(j) !== "acts") return false;
    if (!user?.isGM && !actorSync(uuid)?.testUserPermission(user, "OWNER")) return false;
    row.done = true;
    row.res = res && typeof res.k === "string" && res.k.startsWith("TWS.") ? { k: res.k, d: res.d ?? {} } : null;
    await message.update({ "system.extra.j": j });
    return !j.rows.some(r => !r.done);
  });
  // outside the queue: night asks the GM with a pop-up
  if (last) await toNight(messageId);
});

/** All actions done: night falls, the GM is asked. */
async function toNight(messageId) {
  const { message, j } = await campMsg(messageId);
  if (!j || phaseOf(j) !== "acts") return;
  j.phase = "night";
  await message.update({ "system.extra.j": j });
  return campNight(game.messages.get(messageId));
}

const nightOpen = new Set();
/** GM pop-up: do Monsters attack the camp? (also from the card, if a player never finished their action) */
export async function campNight(message) {
  if (!game.user.isGM || nightOpen.has(message.id)) return;
  const j0 = message.system?.extra?.j;
  if (!["acts", "night"].includes(phaseOf(j0))) return;
  const { popup } = await import("../party/party.mjs");
  const watch = j0.rows.filter(r => r.act === "watch").map(r => r.name);
  const esc = foundry.utils.escapeHTML;
  const body = `<div class="tws-xp-what">${esc(game.i18n.localize("TWS.Journey.popQ"))}</div>`
    + `<div class="tws-xp-cost"><i class="fa-solid fa-eye" inert></i> ${watch.length ? game.i18n.format("TWS.Journey.onWatch", { names: `<b>${esc(watch.join(", "))}</b>` }) : esc(game.i18n.localize("TWS.Journey.noWatch"))}</div>`;
  nightOpen.add(message.id);
  let attack;
  try {
    attack = await popup({ title: game.i18n.localize("TWS.Journey.popTitle"), icon: "fa-moon", body, modal: true, cls: "tws-jy-night",
      go: () => game.i18n.localize("TWS.Journey.popGo"), read: () => true, cancel: game.i18n.localize("TWS.Journey.popNo") });
  } finally { nightOpen.delete(message.id); }
  const { j } = await campMsg(message.id);
  if (!j || !["acts", "night"].includes(phaseOf(j))) return;
  for (const r of j.rows) r.done = true;
  if (!attack) {
    j.lines.push({ icon: "fa-moon", k: "TWS.Journey.quiet", d: {} });
    return finishCamp(message, j);
  }
  // Monsters attack (p. 131): whoever is on Watch rolls Perception with Advantage to spot them
  j.phase = "fight";
  j.req.safety = false;
  j.lines.push({ icon: "fa-paw", k: "TWS.Journey.attacked", d: {} });
  const watchers = j.rows.filter(r => r.act === "watch");
  if (!watchers.length) j.lines.push({ icon: "fa-eye-slash", k: "TWS.Journey.noWatch", d: {} });
  for (const r of watchers) {
    const actor = await fromUuid(r.uuid);
    if (!actor) continue;
    const msg = await actor.rollCheck("per", { vs: { adv: ["TWS.Journey.a.watch"] }, sub: ["TWS.Journey.a.watch"], extra: { applied: true } });
    if (!msg) continue;
    const s = msg.system ?? {};
    const ok = ["success", "critical"].includes(s.outcome);
    j.lines.push({ icon: "fa-eye", k: ok ? "TWS.Journey.spotted" : "TWS.Journey.notSpotted", d: { name: actor.name, r: s.result, t: s.target } });
  }
  return message.update({ "system.extra.j": j });
}

/** GM: Safety / Shelter / Food on and off (while choosing, and after the fight). */
export async function campReq(message, key) {
  if (!game.user.isGM || !["safety", "shelter", "food"].includes(key)) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  if (!j || !["choose", "fight"].includes(phaseOf(j))) return;
  j.req[key] = !j.req[key];
  return message.update({ "system.extra.j": j });
}

/** GM: Rest after the fight. */
export async function campRestAfter(message) {
  if (!game.user.isGM) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  if (phaseOf(j) !== "fight") return;
  return finishCamp(message, j);
}

/** Everyone gets the rest the requirements allow; the next day begins. */
async function finishCamp(message, j) {
  const party = await partyFrom(message.system?.extra?.partyUuid);
  if (!party) return;
  const { kind } = J.campRest(j.req);
  const next = J.nextDay(jOf(party));
  await party.update({ "system.journey.day": next.day, "system.journey.roll": 0, "system.journey.left": next.left });
  j.ended = true;
  j.phase = "ended";
  j.lines.push({ icon: "fa-sun", k: kind === "rest" ? "TWS.Journey.endedRest" : kind === "short" ? "TWS.Journey.endedShort" : "TWS.Journey.endedNone", d: { day: next.day } });
  await message.update({ "system.extra.j": j });
  if (kind) { const { restMembers } = await import("../rest/rest.mjs"); await restMembers(party, kind); }
}

/* ------------------------------------------------------------------ GM panel: countdowns */

/** GM: Roll at end of session. One card for all; done ones leave the list, the rest get a smaller die. */
export async function rollCountdowns(party) {
  if (!game.user.isGM || !party) return;
  const list = jOf(party).countdowns ?? [];
  if (!list.length) return ui.notifications.info("TWS.Journey.noCountdowns", { localize: true });
  const rows = [], keep = [];
  for (const cd of list) {
    const res = J.countdown(cd, rand);
    rows.push({ name: cd.name, worked: !!cd.worked, ...res });
    if (!res.done) keep.push({ ...cd, die: res.next, worked: false });
  }
  await party.update({ "system.journey.countdowns": keep });
  await post({ title: "TWS.Journey.countdowns", icon: "fa-hourglass-half", sub: ["TWS.Journey.endSession", party.name], j: { t: "cd", rows } }, { gm: true });
}

/* ------------------------------------------------------------------ in combat: thunder, Burn, Freeze */

/** The parties with Champions fighting in this combat. */
function partiesIn(combat) {
  const ids = new Set((combat?.combatants ?? []).map(c => c.actor?.uuid).filter(Boolean));
  return (game.actors ?? []).filter(a => a.type === "party" && [...(a.system.members ?? [])].some(u => ids.has(u)));
}

/** Thunder rolls for one Round; a strike picks one of the allowed Champions (the GM can change it) (p. 128). */
async function thunderFor(party, allowedActors, sub) {
  const w = jOf(party).weather ?? {};
  const res = J.thunder(w.level, w.thunder, rand);
  await party.update({ "system.journey.weather.thunder": res.die });
  const allowed = allowedActors.filter(a => !(w.noHit ?? []).includes(a.uuid)).map(a => ({ uuid: a.uuid, name: a.name }));
  const hits = res.rolls.filter(r => r.hit).map(() => ({ target: J.pickTarget(allowed.map(a => a.uuid), rand), done: false, res: null }));
  await post({ title: "TWS.Journey.thunder", icon: "fa-cloud-bolt", partyUuid: party.uuid, sub: [sub],
    j: { t: "thunder", rolls: res.rolls, next: res.die, hits, allowed } }, { gm: true });
}

/** GM, a new Round: STORM 2+ → thunder rolls for the Champions in the fight. */
async function thunderRound(combat) {
  if (!journeyOn()) return;
  for (const party of partiesIn(combat)) {
    const w = jOf(party).weather ?? {};
    if (w.type !== "storm" || J.thunderRolls(w.level) < 1) continue;
    const inFight = new Set(combat.combatants.map(c => c.actor?.uuid));
    await thunderFor(party, champions(party).filter(a => inFight.has(a.uuid)),
      { k: "TWS.Journey.thSub", d: { level: J.clampLevel("storm", w.level), round: combat.round } });
  }
}

/** GM: change who the lightning hits before applying. */
export async function thunderTarget(message, i, uuid) {
  if (!game.user.isGM) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  const hit = j?.hits?.[i];
  if (!hit || hit.done || !j.allowed.some(a => a.uuid === uuid)) return;
  hit.target = uuid;
  return message.update({ "system.extra.j": j });
}

/** GM: Apply · 1D20 Thunder damage and Stun for 1D6 Rounds. */
export async function thunderApply(message, i) {
  if (!game.user.isGM) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  const hit = j?.hits?.[i];
  if (!hit || hit.done || !hit.target) return;
  const actor = await fromUuid(hit.target);
  if (!actor) return;
  const { hurt } = await import("../monster/mdefend.mjs");
  const dmg = await hurt(actor, "1d20", { element: "thunder" });
  const stun = await new Roll("1d6").evaluate();
  const { applyPlan } = await import("../monster/turn.mjs");
  await applyPlan(actor, { type: "status", status: "stun", duration: lineDuration({ dur: "rounds", durN: stun.total }) }, { origin: null, source: game.i18n.localize("TWS.Journey.thunder") });
  hit.done = true;
  hit.res = { name: actor.name, n: dmg.n, dmg: dmg.dmg, stun: stun.total };
  return message.update({ "system.extra.j": j });
}

/**
 * HOT / COLD on one Champion at the start of their Turn (p. 129): HOT 2 → Burn; COLD → Freeze; COLD 2 and already
 * frozen → −1 Heart. Returns what happened: { kind: "burn"|"freeze"|"loss"|"still"|"noStam"|"endure"|"", from, to }.
 */
async function weatherOn(actor) {
  const f = feltWeather(actor);
  if (!f.type || f.type === "storm") return { kind: "" };
  if (f.level < 1) return { kind: "endure", f };
  const { applyPlan } = await import("../monster/turn.mjs");
  const give = status => applyPlan(actor, { type: "status", status, duration: null }, { origin: null, source: game.i18n.localize(`TWS.Journey.w.${f.type}`) });
  if (f.type === "hot") {
    if (f.level >= 2 && !actor.statuses?.has("burn")) { await give("burn"); return { kind: "burn", f }; }
    return { kind: "noStam", f };
  }
  if (!actor.statuses?.has("freeze")) { await give("freeze"); return { kind: "freeze", f }; }
  if (f.level < 2) return { kind: "still", f };
  const from = num(actor.system.hearts?.value);
  await actor.update({ "system.hearts.value": from - 1 }, { twsWeatherOk: true });
  return { kind: "loss", f, from, to: from - 1 };
}

/** GM, a Champion's Turn starts in combat. */
async function weatherTurn(combat) {
  const actor = combat?.combatant?.actor;
  if (actor?.type !== "champion") return;
  const r = await weatherOn(actor);
  const lines = [];
  if (r.kind === "burn") lines.push({ icon: "fa-fire", key: "TWS.Journey.burn", data: {} }, { icon: "fa-bolt", key: "TWS.Journey.hotStam", data: {}, cls: "tws-jc-wx" });
  else if (r.kind === "freeze") lines.push({ icon: "fa-snowflake", key: "TWS.Journey.freeze", data: {} });
  else if (r.kind === "loss") lines.push({ icon: "fa-heart-crack", key: "TWS.Journey.frozenLoss", data: { from: String(r.from), to: String(r.to) } },
    { icon: "fa-snowflake", key: "TWS.Journey.noHeartsLine", data: {}, cls: "tws-jc-wx" });
  if (!lines.length) return;
  await postNotice({ title: { k: `TWS.Journey.wx.${r.f.type}`, d: { n: r.f.level } }, icon: r.f.type === "hot" ? "fa-sun" : "fa-snowflake", gm: false,
    sub: [{ k: "TWS.Journey.turnStart", d: { name: actor.name } }], lines, speaker: ChatMessage.getSpeaker({ actor }) });
}

/** GM panel, Apply one Round: what the start of a combat Round does, for every Champion in the party, out of combat. */
export async function weatherRound(party) {
  if (!game.user.isGM || !party) return;
  const w = jOf(party).weather ?? {};
  const level = J.clampLevel(w.type ?? "", w.level);
  const nothing = () => ui.notifications.info("TWS.Journey.nothingRound", { localize: true });
  if (w.type === "storm") {
    if (J.thunderRolls(level) < 1) return nothing();
    return thunderFor(party, champions(party), { k: "TWS.Journey.thRound", d: { level } });
  }
  if (!w.type || (w.type === "hot" && level < 2)) return nothing();
  const ICON = { burn: "fa-fire", freeze: "fa-snowflake", loss: "fa-heart-crack", still: "fa-snowflake", noStam: "fa-bolt", endure: "fa-shield-halved" };
  const lines = [];
  for (const a of champions(party)) {
    const r = await weatherOn(a);
    if (!r.kind) continue;
    lines.push({ icon: ICON[r.kind], key: `TWS.Journey.r.${r.kind}`, data: { name: a.name, from: String(r.from ?? ""), to: String(r.to ?? "") }, cls: ["endure", "noStam", "still"].includes(r.kind) ? "tws-jc-wx" : "" });
  }
  if (!lines.length) return nothing();
  await postNotice({ title: { k: `TWS.Journey.wx.${w.type}`, d: { n: level } }, icon: w.type === "hot" ? "fa-sun" : "fa-snowflake", gm: false,
    sub: ["TWS.Journey.roundSub", party.name], lines });
}

/* ------------------------------------------------------------------ hooks */

export function registerJourney() {
  Hooks.on("preUpdateActor", (actor, changes, options, userId) => { if (userId === game.user.id) guardUpdate(actor, changes, options); });
  Hooks.on("updateCombat", (combat, changes) => {
    try {
      if (!isLeadGM() || !("round" in (changes ?? {})) || !(combat.round > 0)) return;
      thunderRound(combat).catch(err => console.error(`${SYSTEM_ID} | thunder`, err));
    } catch (err) { console.error(`${SYSTEM_ID} | thunder`, err); }
  });
  Hooks.on("combatTurnChange", combat => {
    try {
      if (!isLeadGM()) return;
      weatherTurn(combat).catch(err => console.error(`${SYSTEM_ID} | weather turn`, err));
    } catch (err) { console.error(`${SYSTEM_ID} | weather turn`, err); }
  });
  onUser("jyNote", ({ key }) => ui.notifications.info(key, { localize: true }));
  // End camp: the GM asks this player to run their Champion's camp action
  onUser("jyDoAct", ({ messageId, uuid, act }) => { if (RUN_ACTS.includes(act)) askInTurn(() => runAct(messageId, uuid, act)); });
}

export { weatherOf };
