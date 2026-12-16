/**
 * Journey (approved mock-up mockups/journey.html v2, 2026-12-16; core p. 109, 126–131).
 * Players (Party sheet): roles, Travel roll, Camp, Inn, their camp action. GM (Journey panel): weather, travel table
 * and die, Days left, countdowns. Everything is stored on the Party. Players don't own the Party or the GM's cards:
 * their changes go through the active GM (system socket).
 * In combat: thunder rolls each Round (STORM 2+), Burn / Freeze at the start of a Champion's Turn (HOT 2, COLD).
 */
import { SYSTEM_ID } from "../config.mjs";
import { asGM, onGM } from "../socket.mjs";
import { membersOf } from "../party/party.mjs";
import { lineDuration } from "../data/fx.mjs";
import { postNotice } from "../monster/notice.mjs";
import * as J from "./journey-math.mjs";
import { weatherOf, feltWeather, guardUpdate } from "./weather.mjs";

const num = v => Math.trunc(Number(v) || 0);
const rand = d => Math.max(1, Math.ceil(CONFIG.Dice.randomUniform() * d));
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);
export const CORE_TABLE = "Travel Events";

/* ------------------------------------------------------------------ helpers */

const champions = party => membersOf(party).filter(a => a.type === "champion");
const canUse = (party, user) => !!user && (user.isGM || membersOf(party).some(a => a.testUserPermission(user, "OWNER")));
async function partyFrom(uuid) { const p = uuid ? await fromUuid(uuid) : null; return p?.type === "party" ? p : null; }
const jOf = party => party.system.journey ?? {};
const actorSync = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch { return null; } };

/** Travel tables: the core one, the imported region ones ("Travel Events — …"), then the world's own tables. key → name. */
export async function travelTables() {
  const lang = game.i18n.lang?.startsWith("it") ? "it" : "en";
  const out = [];
  const seen = new Set();
  for (const l of [lang, lang === "it" ? "en" : "it"]) {
    const pack = game.packs.get(`world.tws-${l}-tables`) ?? game.packs.find(p => p.metadata.packageType === "world" && p.metadata.name === `tws-${l}-tables`);
    if (!pack) continue;
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
    for (const e of idx) {
      const key = foundry.utils.getProperty(e, `flags.${SYSTEM_ID}.key`) ?? e.name;
      if (!String(key).startsWith(CORE_TABLE) || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, name: e.name });
    }
    if (out.length) break;
  }
  out.sort((a, b) => (a.key === CORE_TABLE ? -1 : b.key === CORE_TABLE ? 1 : a.name.localeCompare(b.name)));
  for (const t of game.tables ?? []) {
    const key = t.getFlag(SYSTEM_ID, "key") ?? t.name;
    if (!seen.has(key)) { seen.add(key); out.push({ key, name: t.name }); }
  }
  return out;
}

/** The travel row for a roll, in both languages: { name: {en, it}, text: {en, it} } (empty without the import). */
async function travelRow(key, n) {
  const k = String(key || CORE_TABLE);
  const keyOf = d => String(foundry.utils.getProperty(d, `flags.${SYSTEM_ID}.key`) ?? d.name ?? "");
  const out = { name: {}, text: {} };
  const rowText = t => {
    const r = J.rowFor((t.results?.contents ?? []).map(x => ({ range: x.range, text: String(x.description ?? x.text ?? x.name ?? "").replace(/<[^>]*>/g, "").trim() })), n);
    return r?.text ?? "";
  };
  const own = game.tables?.find(t => keyOf(t) === k);
  if (own) { out.name.en = out.name.it = own.name; out.text.en = out.text.it = rowText(own); return out; }
  for (const l of ["en", "it"]) {
    const pack = game.packs.find(p => p.metadata.packageType === "world" && p.metadata.name === `tws-${l}-tables`);
    if (!pack) continue;
    const idx = await pack.getIndex({ fields: [`flags.${SYSTEM_ID}.key`] });
    const e = idx.find(x => keyOf(x) === k);
    if (!e) continue;
    const t = await pack.getDocument(e._id);
    out.name[l] = t.name;
    out.text[l] = rowText(t);
  }
  return out;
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

onGM("jyRole", async ({ partyUuid, role, uuid }, userId) => {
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

onGM("jyTravel", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const j = jOf(party);
  const of = J.rollsPerDay(!!j.guide);
  if (num(j.roll) >= of) return userNote(userId, "TWS.Journey.dayDone");
  const die = J.TRAVEL_DICE.includes(num(j.die)) ? num(j.die) : 12;
  const roll = await new Roll(`1d${die}`).evaluate();
  const row = await travelRow(j.table, roll.total);
  const r = num(j.roll) + 1;
  await party.update({ "system.journey.roll": r });
  await post({
    title: "TWS.Journey.travelRoll", icon: "fa-route", partyUuid: party.uuid,
    sub: [{ k: "TWS.Journey.daySub", d: { day: num(j.day) || 1, r, n: of } }],
    j: { t: "travel", die, n: roll.total, table: row.name, text: row.text }
  }, { speaker: speakerFor(party), rolls: [roll] });
});

onGM("jyCamp", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const j = jOf(party);
  const rows = champions(party).map(a => ({ uuid: a.uuid, name: a.name, act: "", res: null }));
  await post({
    title: "TWS.Journey.camp", icon: "fa-campground", partyUuid: party.uuid,
    sub: [{ k: "TWS.Journey.dayN", d: { day: num(j.day) || 1 } }],
    j: { t: "camp", req: { safety: true, shelter: !j.weather?.type, food: true }, rows, lines: [], ended: false }
  }, { speaker: speakerFor(party) });
});

onGM("jyInn", async ({ partyUuid }, userId) => {
  const party = await partyFrom(partyUuid);
  if (!party || !canUse(party, game.users.get(userId))) return;
  const next = J.nextDay(jOf(party));
  await party.update({ "system.journey.day": next.day, "system.journey.roll": 0, "system.journey.left": next.left });
  await postNotice({ title: "TWS.Journey.inn", icon: "fa-bed", gm: false, sub: [party.name],
    lines: [{ icon: "fa-sun", key: "TWS.Journey.innDay", data: { day: String(next.day) }, cls: "tws-jc-wx" }] });
  const { restMembers } = await import("../rest/rest.mjs");
  await restMembers(party, "rest");
});

/** A short note to the user who asked (their own client). */
function userNote(userId, key) {
  if (userId === game.user.id) return ui.notifications.info(key, { localize: true });
  import("../socket.mjs").then(S => S.toUser(userId, "jyNote", { key }));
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

/** A player picks their Champion's camp action: the action happens on their screen, the card is updated by the GM. */
export async function campAct(message, uuid, act) {
  const j = message.system?.extra?.j;
  const row = j?.rows?.find(r => r.uuid === uuid);
  if (!row || row.act || j.ended || !J.CAMP_ACTS.includes(act)) return;
  const actor = await fromUuid(uuid);
  if (!actor?.isOwner) return;
  let res = null;
  if (act === "cook") { const { craft } = await import("../craft/craft.mjs"); if (!(await craft(actor))) return; }
  if (act === "forage") { const { forage } = await import("../craft/forage.mjs"); if (!(await forage(actor))) return; }
  if (act === "arrows") {
    const r = await new Roll("1d8").evaluate();
    await addArrows(actor, r.total);
    res = { k: "TWS.Journey.arrowsDone", d: { n: r.total } };
  }
  if (act === "scout") {
    const msg = await actor.rollCheck("per", { sub: ["TWS.Journey.a.scout"] });
    if (!msg) return;
    const s = msg.system ?? {};
    const ok = ["success", "critical"].includes(s.outcome);
    res = { k: ok ? "TWS.Journey.scoutOk" : "TWS.Journey.scoutNo", d: { r: s.result, t: s.target } };
  }
  return asGM("jyCampSet", { messageId: message.id, uuid, act, res });
}

/** Arrows: added to the Champion's arrows (Ammunition named like arrows), else a new stack. */
async function addArrows(actor, n) {
  const ammo = actor.items.find(i => i.type === "gear" && i.system.category === "ammunition"
    && /arrow|frecc/i.test(`${i.getFlag(SYSTEM_ID, "key") ?? ""} ${i.name}`));
  if (ammo) return ammo.update({ "system.quantity": num(ammo.system.quantity) + n });
  return actor.createEmbeddedDocuments("Item", [{ name: game.i18n.localize("TWS.Journey.arrows"), type: "gear", img: "icons/weapons/ammunition/arrows-fletching-steel.webp",
    system: { category: "ammunition", quantity: n }, flags: { [SYSTEM_ID]: { key: "Arrows" } } }]);
}

onGM("jyCampSet", async ({ messageId, uuid, act, res }, userId) => {
  const message = game.messages.get(messageId), user = game.users.get(userId);
  const j = foundry.utils.deepClone(message?.system?.extra?.j);
  const row = j?.rows?.find(r => r.uuid === uuid);
  if (!row || row.act || j.ended || !J.CAMP_ACTS.includes(act)) return;
  const actor = actorSync(uuid);
  if (!user?.isGM && !actor?.testUserPermission(user, "OWNER")) return;
  row.act = act;
  row.res = res && typeof res.k === "string" && res.k.startsWith("TWS.") ? res : null;
  await message.update({ "system.extra.j": j });
});

/** GM: Safety / Shelter / Food on and off. */
export async function campReq(message, key) {
  if (!game.user.isGM || !["safety", "shelter", "food"].includes(key)) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  if (!j || j.ended) return;
  j.req[key] = !j.req[key];
  return message.update({ "system.extra.j": j });
}

/** GM: Monsters attack the camp. Whoever is on watch rolls Perception with Advantage (p. 131). */
export async function campAttack(message) {
  if (!game.user.isGM) return;
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  if (!j || j.ended) return;
  const watch = j.rows.filter(r => r.act === "watch");
  if (!watch.length) { j.lines.push({ icon: "fa-paw", k: "TWS.Journey.noWatch", d: {} }); return message.update({ "system.extra.j": j }); }
  for (const r of watch) {
    const actor = await fromUuid(r.uuid);
    if (!actor) continue;
    const msg = await actor.rollCheck("per", { vs: { adv: ["TWS.Journey.a.watch"] }, sub: ["TWS.Journey.a.watch"] });
    if (!msg) continue;
    const s = msg.system ?? {};
    const ok = ["success", "critical"].includes(s.outcome);
    j.lines.push({ icon: "fa-eye", k: ok ? "TWS.Journey.spotted" : "TWS.Journey.notSpotted", d: { name: actor.name, r: s.result, t: s.target } });
  }
  return message.update({ "system.extra.j": j });
}

/** GM: End camp. Everyone gets the rest the requirements allow; the next day begins. */
export async function campEnd(message) {
  if (!game.user.isGM) return;
  const party = await partyFrom(message.system?.extra?.partyUuid);
  const j = foundry.utils.deepClone(message.system?.extra?.j);
  if (!party || !j || j.ended) return;
  const { kind } = J.campRest(j.req);
  const next = J.nextDay(jOf(party));
  await party.update({ "system.journey.day": next.day, "system.journey.roll": 0, "system.journey.left": next.left });
  j.ended = true;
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

/** GM, a new Round: STORM 2+ → thunder rolls; a strike picks a Champion the GM allows (p. 128). */
async function thunderRound(combat) {
  for (const party of partiesIn(combat)) {
    const w = jOf(party).weather ?? {};
    if (w.type !== "storm" || J.thunderRolls(w.level) < 1) continue;
    const res = J.thunder(w.level, w.thunder, rand);
    await party.update({ "system.journey.weather.thunder": res.die });
    const inFight = new Set(combat.combatants.map(c => c.actor?.uuid));
    const allowed = champions(party).filter(a => inFight.has(a.uuid) && !(w.noHit ?? []).includes(a.uuid)).map(a => ({ uuid: a.uuid, name: a.name }));
    const hits = res.rolls.filter(r => r.hit).map(() => ({ target: J.pickTarget(allowed.map(a => a.uuid), rand), done: false, res: null }));
    await post({
      title: "TWS.Journey.thunder", icon: "fa-cloud-bolt", partyUuid: party.uuid,
      sub: [{ k: "TWS.Journey.thSub", d: { level: J.clampLevel("storm", w.level), round: combat.round } }],
      j: { t: "thunder", rolls: res.rolls, next: res.die, hits, allowed }
    }, { gm: true });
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

/** GM, a Champion's Turn starts: HOT 2 → Burn; COLD 1 → Freeze; COLD 2 and already frozen → −1 Heart (p. 129). */
async function weatherTurn(combat) {
  const actor = combat?.combatant?.actor;
  if (actor?.type !== "champion") return;
  const f = feltWeather(actor);
  if (!f.type || f.type === "storm" || f.level < 1) return;
  const lines = [];
  const { applyPlan } = await import("../monster/turn.mjs");
  const give = async status => applyPlan(actor, { type: "status", status, duration: null }, { origin: null, source: game.i18n.localize(`TWS.Journey.w.${f.type}`) });
  if (f.type === "hot") {
    if (f.level < 2) return;
    if (!actor.statuses?.has("burn")) { await give("burn"); lines.push({ icon: "fa-fire", key: "TWS.Journey.burn", data: {} }); }
    lines.push({ icon: "fa-bolt", key: "TWS.Journey.hotStam", data: {}, cls: "tws-jc-wx" });
  } else if (!actor.statuses?.has("freeze")) {
    await give("freeze");
    lines.push({ icon: "fa-snowflake", key: "TWS.Journey.freeze", data: {} });
  } else if (f.level >= 2) {
    const from = num(actor.system.hearts?.value);
    await actor.update({ "system.hearts.value": from - 1 }, { twsWeatherOk: true });
    lines.push({ icon: "fa-heart-crack", key: "TWS.Journey.frozenLoss", data: { from: String(from), to: String(from - 1) } });
    lines.push({ icon: "fa-snowflake", key: "TWS.Journey.noHeartsLine", data: {}, cls: "tws-jc-wx" });
  }
  if (!lines.length) return;
  await postNotice({ title: { k: `TWS.Journey.wx.${f.type}`, d: { n: f.level } }, icon: f.type === "hot" ? "fa-sun" : "fa-snowflake", gm: false,
    sub: [{ k: "TWS.Journey.turnStart", d: { name: actor.name } }], lines, speaker: ChatMessage.getSpeaker({ actor }) });
}

/* ------------------------------------------------------------------ hooks */

export function registerJourney() {
  Hooks.on("preUpdateActor", (actor, changes, options, userId) => { if (userId === game.user.id) guardUpdate(actor, changes, options); });
  Hooks.on("updateCombat", (combat, changes) => {
    try {
      if (!game.user.isActiveGM || !("round" in (changes ?? {})) || !(combat.round > 0)) return;
      thunderRound(combat).catch(err => console.error(`${SYSTEM_ID} | thunder`, err));
    } catch (err) { console.error(`${SYSTEM_ID} | thunder`, err); }
  });
  Hooks.on("combatTurnChange", combat => {
    try {
      if (!game.user.isActiveGM) return;
      weatherTurn(combat).catch(err => console.error(`${SYSTEM_ID} | weather turn`, err));
    } catch (err) { console.error(`${SYSTEM_ID} | weather turn`, err); }
  });
  import("../socket.mjs").then(S => S.onUser("jyNote", ({ key }) => ui.notifications.info(key, { localize: true })));
}

export { weatherOf };
