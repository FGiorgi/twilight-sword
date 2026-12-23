/**
 * The Monster's Turn (core p. 51–53, approved mock-up mockups/monster.html v3.1, batch D 2026-12-06):
 * Act (die or rotation), Random action, a chosen action, special actions for Stamina; the action card's
 * Dodge / Parry / Take damage; group rotation; Threat N = N tracker entries; Champions' reactions.
 */
import { SYSTEM_ID } from "../config.mjs";
import * as M from "../dice/monster-rules.mjs";
import * as R from "../dice/rules.mjs";
import { lineEdges, lineMods, elementLines, linePlan, lineActive } from "../data/fx.mjs";
import { asGM, onGM, isLeadGM, onGMInTurn } from "../socket.mjs";
import { isBroken } from "../data/durability.mjs";
import { effectElements } from "../data/effects.mjs";

const L = k => game.i18n.localize(k);
const plainItems = actor => (actor?.items?.contents ?? []).map(i => ({ type: i.type, name: i.name, uuid: i.uuid, system: i.system, broken: isBroken(i) }));

/* ------------------------------------------------------------------ rotation state */

/** The active fight that holds this Monster's group, or null (then the rotation lives on the actor). */
function fightOf(actor) {
  const c = game.combat;
  if (!c) return null;
  const key = M.groupKey(actor.name);
  return c.combatants.some(x => x.actor?.type === "monster" && M.groupKey(x.actor.name) === key) ? c : null;
}

/** { on, next, last } for the Monster's group; last = the last used action { special, i } or null (batch E). */
export function getRotation(actor) {
  const fight = fightOf(actor);
  const r = fight ? fight.getFlag(SYSTEM_ID, `rotation.${M.groupKey(actor.name)}`) : actor.getFlag(SYSTEM_ID, "rotation");
  const last = Number.isInteger(r?.last?.i) ? { special: !!r.last.special, i: r.last.i } : null;
  return { on: !!r?.on, next: M.clampIndex(actor.system.actions, r?.next), last };
}

/** Change the group's rotation (GM only: the combat and Monsters are the GM's). */
export async function setRotation(actor, data) {
  if (!game.user.isGM) return;
  const cur = getRotation(actor);
  const next = { ...cur, ...data };
  const fight = fightOf(actor);
  if (fight) await fight.setFlag(SYSTEM_ID, `rotation.${M.groupKey(actor.name)}`, next);
  else await actor.setFlag(SYSTEM_ID, "rotation", next);
}

/** How many Monsters of this group are in the fight (distinct tokens). */
export function groupSize(actor) {
  const c = game.combat;
  if (!c) return 1;
  const key = M.groupKey(actor.name);
  const tokens = new Set(c.combatants.filter(x => x.actor?.type === "monster" && M.groupKey(x.actor.name) === key).map(x => x.tokenId ?? x.id));
  return Math.max(1, tokens.size);
}

/* ------------------------------------------------------------------ using an action */

const validFormula = f => { try { return !!f && Roll.validate(f); } catch { return false; } };

/**
 * Use an action. how: "act" (rotation if on, else the die), "random" (always the die), "chosen" (index), "special" (index).
 * Posts the action card.
 */
export async function useAction(actor, { how = "act", index = 0 } = {}) {
  if (!actor || actor.type !== "monster") return null;
  const s = actor.system;
  const special = how === "special";
  const list = special ? s.specials : s.actions;
  if (!list.length) return ui.notifications.warn(special ? "TWS.Monster.noSpecials" : "TWS.Monster.noActions", { localize: true });

  let i = Math.trunc(Number(index) || 0), dieRoll = null, by = "chosen";
  const rolls = [];
  const rot = getRotation(actor);
  let broken = false, cost = 0;

  if (special) {
    cost = M.specialCost(list[i]);
    const have = Number(s.stamina?.value) || 0;
    if (have < cost) return ui.notifications.warn(game.i18n.format("TWS.Monster.noStamina", { n: cost }));
    await actor.update({ "system.stamina.value": have - cost });
    by = "special";
    // spending Stamina breaks the rotation (p. 53)
    if (rot.on) { await setRotation(actor, { on: false }); broken = true; }
  } else if (how === "act" && rot.on) {
    i = M.clampIndex(list, rot.next);
    by = "rotation";
    await setRotation(actor, { next: M.nextIndex(list, i) });
  } else if (how === "act" || how === "random") {
    const die = await new Roll(`1d${M.dieSides(s.actionMode)}`).evaluate();
    rolls.push(die);
    dieRoll = die.total;
    const picked = M.actionByRoll(list, dieRoll);
    if (picked === null) return postNoAction(actor, die);
    i = picked;
    by = "random";
  }
  const a = list[i];
  if (!a) return null;
  // the group's last used action (the sheet's "Last" tag)
  await setRotation(actor, { last: { special, i } });
  refreshMonsterSheets(actor);

  // to-hit "[n]": a D12 equal or under hits; no number = the action lands (p. 52)
  let hitRoll = 0, outcome = "";
  if (Number(a.toHit) > 0) {
    const r = await new Roll("1d12").evaluate();
    rolls.push(r);
    hitRoll = r.total;
    outcome = M.toHit(hitRoll, a.toHit);
  }
  const landed = outcome !== "failure";
  const element = a.element === "monster" ? (s.affinity !== "none" ? s.affinity : "") : (a.element !== "none" ? a.element : "");
  let damage = { total: 0, formula: "", element, doubled: false };
  const dmgFormula = String(a.damage ?? "").trim();
  if (landed && validFormula(dmgFormula)) {
    const d = await new Roll(dmgFormula).evaluate();
    rolls.push(d);
    damage = { total: d.total, formula: dmgFormula, element, doubled: false };
    // its feats' "+N damage on all its attacks" (boss thresholds, 2026-12-16)
    let plus = 0;
    for (const it of plainItems(actor)) for (const l of it.system?.fx ?? []) if (l.kind === "weaponDamage" && (l.whose ?? "self") === "self" && lineActive(it, l)) plus += Math.trunc(Number(l.amount) || 0);
    if (plus) damage = { ...damage, total: Math.max(0, d.total + plus), formula: `${dmgFormula} ${plus > 0 ? "+" : "−"} ${Math.abs(plus)}` };
  }

  const targets = [...game.user.targets];
  const system = {
    kind: "monster", target: Number(a.toHit) || 0, result: hitRoll, outcome, damage,
    targets: targets.map(t => t.document.uuid),
    extra: {
      action: "monster", title: special ? `★ ${a.name}` : `${a.num || i + 1}. ${a.name}`, icon: "fa-dragon", img: actor.img,
      by, die: s.actionMode, dieRoll, index: i, special, cost, broken, kind: a.kind, effect: a.effect, hasDamage: !!dmgFormula, noArmor: !!a.noArmor,
      fx: (a.fx ?? []).map(l => ({ ...l })), applied: null,
      dice: hitRoll ? [{ v: hitRoll, kept: true }] : [], monsterUuid: actor.uuid, group: M.groupKey(actor.name),
      targetNames: targets.map(t => t.name), took: [], rotStarted: false
    }
  };
  const { postCard } = await import("../dice/roll.mjs");
  return postCard(actor, system, rolls);
}

/** A die result with no action under it (short list): a plain card. */
async function postNoAction(actor, die) {
  const { postCard } = await import("../dice/roll.mjs");
  return postCard(actor, { kind: "monster", extra: { action: "monster", title: actor.name, icon: "fa-dragon", img: actor.img,
    by: "random", die: actor.system.actionMode, dieRoll: die.total, none: true, took: [] } }, [die]);
}

/** GM: start the rotation from the action on this card (next Turn = the following action). */
export async function startRotationFrom(message) {
  const x = message?.system?.extra ?? {};
  const actor = x.monsterUuid ? await fromUuid(x.monsterUuid) : null;
  if (!actor || !game.user.isGM) return;
  await setRotation(actor, { on: true, next: M.nextIndex(actor.system.actions, x.index) });
  await message.update({ "system.extra.rotStarted": true });
  refreshMonsterSheets(actor);
}

/** Redraw open sheets of Monsters of this group (rotation line). */
export function refreshMonsterSheets(actor) {
  const key = M.groupKey(actor?.name);
  for (const app of foundry.applications.instances.values()) {
    if (app.document?.type === "monster" && M.groupKey(app.document.name) === key && app.rendered) app.render();
  }
}

/* ------------------------------------------------------------------ the card's buttons */

/** The Monster's "against it" lines for a Champion's roll: { adv, dis, mods } (feat names as sources). */
export function vsLines(monster, roll) {
  if (!monster) return { adv: [], dis: [], mods: [] };
  const items = plainItems(monster);
  const adv = [], dis = [];
  for (const e of lineEdges(items, "vsThis")) if (R.edgeMatches(e.targets, roll)) (e.type === "adv" ? adv : dis).push(e.label);
  return { adv, dis, mods: lineMods(items, roll, "vsThis") };
}

/** Uses a reaction; with none left asks first (the system pop-up, batch E). false = cancelled. */
export async function spendReaction(actor) {
  if (!actor?.system?.reactions) return { over: false }; // Champions, NPCs and Monsters have reactions (batch G)
  // none left: no pop-up (2026-12-14); the Monster card says so and the roll card notes it
  const over = (Number(actor.system.reactions?.value) || 0) < 1;
  await actor.update({ "system.reactions.used": (Number(actor.system.reactions?.used) || 0) + 1 });
  return { over };
}

/** Dodge (AGL) or Parry (STR) against a Monster action card. */
export async function defend(message, actor, how, event = null, { free = false, from = null } = {}) {
  const s = message.system, x = s.extra ?? {};
  if (!actor?.isOwner) return;
  if (!M.canDefend(x.kind, how)) return;
  // Freeze (p. 54): no reactions, so no Dodge or Parry, not even a feat's free one
  if (actor.statuses?.has("freeze")) return ui.notifications.warn(game.i18n.format("TWS.Reaction.frozen", { name: actor.name }));
  // free: a feat's Dodge / Parry without a reaction, or a reroll (phase 0.4 batch 2)
  const noRx = free ? false : (await spendReaction(actor)).over;
  const monster = x.monsterUuid ? await fromUuid(x.monsterUuid) : null;
  const ability = how === "dodge" ? "agl" : "str";
  const vs = vsLines(monster, { ability, action: how });
  const extra = { vsMsg: message.id, ...(from ? { from } : {}), ...(noRx ? { noRx: true } : {}) };
  return actor.rollCheck(ability, { reason: how, extra, vs: { ...vs, name: String(x.title ?? "").replace(/^(★|\d+\.)\s*/, "") } });
}

const taking = new Set(); // "message|actor" being taken now (double clicks)
/**
 * Take the card's damage: element first, then Armor (p. 68, 88); temporary Hearts go first. Monsters and NPCs stop
 * at 0 (core p. 117, batch G); Champions can go below 0 (core p. 49, batch E).
 */
export async function takeDamage(message, actor) {
  const s = message.system, x = s.extra ?? {};
  if (!actor?.isOwner) return;
  if ((x.took ?? []).some(t => t.uuid === actor.uuid)) return;
  // the card records who took it through the GM: without one, a second click would take the damage again
  if (!game.user.isGM && !game.users.activeGM) return ui.notifications.warn("TWS.Socket.noGM", { localize: true });
  const key = `${message.id}|${actor.uuid}`;
  if (taking.has(key)) return;
  taking.add(key);
  try { await applyTaken(message, actor); } finally { setTimeout(() => taking.delete(key), 3000); }
}

async function applyTaken(message, actor, token = null) {
  const s = message.system;
  const had = new Set(actor.statuses ?? []); // riders like "already had Fear → Freeze" look at this
  const { weak, resist } = elementLines(plainItems(actor));
  const fx = effectElements(actor);   // food and potions
  for (const e of fx.resist) resist.add(e);
  const aff = R.affinityElements(actor.type === "monster" ? actor.system.affinity : ""); // p. 88
  for (const e of aff.weak) weak.add(e);
  for (const e of aff.resist) resist.add(e);
  const immune = new Set([...fx.immune, ...aff.immune]);
  // a sneak attack (p. 43) and "ignoring Armor" actions and spells: no Armor
  const armor = s.extra?.sneak || s.extra?.noArmor ? 0 : (Number(actor.system.armor?.value) || 0);
  const res = R.damageTaken(Number(s.damage?.total) || 0, { element: s.damage?.element ?? "", weak, resist, immune, armor });
  const h = actor.system.hearts ?? {};
  const temp = Number(h.temp) || 0, value = Number(h.value) || 0;
  const fromTemp = Math.min(temp, res.taken);
  const left = value - (res.taken - fromTemp);
  // Monsters and NPCs stop at 0 (core p. 117: NPCs are K.O. at 0); Champions can go below
  const update = { "system.hearts.value": actor.type === "champion" ? left : Math.max(0, left) };
  if ("temp" in h) update["system.hearts.temp"] = temp - fromTemp;
  await actor.update(update);
  // the Monster's riders ("4 or more damage → Stun for 1 Round"; automation v2, 2026-12-16)
  let riders = [];
  if (s.kind === "monster" && s.extra?.monsterUuid && actor.type === "champion") {
    try { const { applyRiders } = await import("./events.mjs"); riders = await applyRiders(await fromUuid(s.extra.monsterUuid), actor, res.taken, had); }
    catch (err) { console.error("twilight-sword | riders", err); }
  }
  await asGM("cardTook", { messageId: message.id, entry: { uuid: actor.uuid, token, name: token ? (fromUuidSync(token)?.name ?? actor.name) : actor.name, n: res.taken, dmg: res.afterElement, raw: Number(s.damage?.total) || 0, armor: res.armor, mult: res.mult, ...(riders.length ? { riders } : {}) } });
}

/** GM: deal a Champion's (or NPC's) attack or spell damage to one of the card's targets (batch E). Hits only. */
export async function dealDamage(message, tokenUuid) {
  if (!game.user.isGM) return;
  const s = message.system, x = s.extra ?? {};
  if (!["attack", "spell"].includes(s.kind) || !R.isSuccess(s.outcome) || !((Number(s.damage?.total) || 0) > 0)) return;
  const token = tokenUuid ? await fromUuid(tokenUuid) : null;
  const actor = token?.actor;
  if (!actor) return;
  if ((x.took ?? []).some(t => t.token === tokenUuid || t.uuid === actor.uuid)) return;
  const key = `${message.id}|${tokenUuid}`;
  if (taking.has(key)) return;
  taking.add(key);
  try { await applyTaken(message, actor, tokenUuid); } finally { setTimeout(() => taking.delete(key), 3000); }
}

/** GM: Deal damage to the tokens the GM targets now (user, 2026-12-19: the button is always there on a hit). */
export async function dealTargeted(message) {
  if (!game.user.isGM) return;
  const tokens = [...(game.user.targets ?? [])].map(t => t.document).filter(t => t?.actor);
  if (!tokens.length) return ui.notifications.warn("TWS.Card.targetFirst", { localize: true });
  for (const t of tokens) await dealDamage(message, t.uuid);
}

/**
 * A spell card's effects (heal, Stamina, statuses, Advantage; user, 2026-12-19): to the clicker's current targets,
 * else the card's targets; "Yourself" lines to the caster. The caster's player or the GM; the GM applies them.
 * Nobody gets them twice from one card.
 */
export async function applySpellEffects(message) {
  const s = message.system, x = s?.extra ?? {};
  if (s?.kind !== "spell" || !R.isSuccess(s.outcome) || !(x.sfx ?? []).length) return;
  const now = [...(game.user.targets ?? [])].map(t => t.document?.uuid).filter(Boolean);
  const tokens = now.length ? now : [...(s.targets ?? [])];
  const self = x.sfx.some(l => l.who === "self");
  if (!tokens.length && !x.sfx.every(l => l.who === "self")) return ui.notifications.warn("TWS.Card.targetFirst", { localize: true });
  if (!tokens.length && !self) return;
  return asGM("spellFx", { messageId: message.id, tokens });
}

onGM("spellFx", ({ messageId, tokens = [] }, userId) => spellFxAsGM(game.messages.get(messageId), tokens, userId));

/** GM side of Apply effects (exported for tests). */
export async function spellFxAsGM(message, tokens = [], userId = game.user.id) {
  const messageId = message?.id;
  const s = message?.system, x = s?.extra ?? {};
  if (!message || s?.kind !== "spell" || !R.isSuccess(s.outcome) || !(x.sfx ?? []).length) return;
  const { speakerActor } = await import("../dice/card.mjs");
  const caster = speakerActor(message);
  const user = game.users.get(userId);
  if (!user?.isGM && !caster?.testUserPermission?.(user, "OWNER")) return;
  const key = `${messageId}|sfx`;
  if (taking.has(key)) return;
  taking.add(key);
  try {
    const done = [...(x.sApplied ?? [])], had = new Set(done.map(d => d.uuid));
    const targets = [];
    for (const u of tokens) { try { const t = await fromUuid(u); if (t?.actor) targets.push(t.actor); } catch { /* gone */ } }
    // who gets each line: "Yourself" → the caster; "you and all allies" → the targets and the caster; else the targets
    const { applyUseLines } = await import("../craft/consume.mjs");
    const per = new Map();
    const give = (a, l) => { if (!a || had.has(a.uuid)) return; if (!per.has(a.uuid)) per.set(a.uuid, { actor: a, lines: [] }); per.get(a.uuid).lines.push(l); };
    for (const raw of x.sfx) {
      // the Hearts rolled on the card are the ones given
      const line = raw.kind === "heal" && x.heal ? { ...raw, amount: String(x.heal.total) } : raw;
      if (line.who === "self") give(caster, line);
      else { for (const a of targets) give(a, line); if (line.who === "all" && line.of === "allies") give(caster, line); }
    }
    const src = { name: String(x.title ?? ""), img: x.img || "", uuid: caster?.uuid ?? null, food: false, event: null };
    for (const { actor, lines } of per.values()) {
      try { if (await applyUseLines(actor, lines, src)) { had.add(actor.uuid); done.push({ uuid: actor.uuid, name: actor.token?.name ?? actor.name }); } }
      catch (err) { console.error("twilight-sword | spell effect", err); }
    }
    if (done.length !== (x.sApplied ?? []).length) await message.update({ "system.extra.sApplied": done });
  } finally { setTimeout(() => taking.delete(key), 3000); }
}

/** Weapon owner or GM: test the weapon's durability after a fumble (optional rule, p. 73); the card records it. */
export async function testCardDurability(message, weaponUuid = "") {
  const s = message.system, x = s.extra ?? {};
  const parry = s.kind === "check" && x.action === "parry";
  if ((s.kind !== "attack" && !parry) || s.outcome !== "fumble" || x.dura) return;
  const item = parry ? (weaponUuid ? await fromUuid(weaponUuid) : null) : s.itemUuid ? await fromUuid(s.itemUuid) : null;
  if (!item || item.type !== "weapon" || !(game.user.isGM || item.isOwner)) return;
  if (!game.user.isGM && !game.users.activeGM && !message.isOwner) return ui.notifications.warn("TWS.Socket.noGM", { localize: true });
  const key = `${message.id}|dura`;
  if (taking.has(key)) return;
  taking.add(key);
  try {
    const { testDurability } = await import("../dice/roll.mjs");
    const had = item.system.durability?.value;
    const out = await testDurability(item.parent, item);
    let dura = null;
    if (had == null && typeof out === "number") dura = { after: out, broken: false };
    else if (out?.system?.extra?.action === "durability") dura = { after: out.system.extra.after, broken: !!out.system.extra.broken };
    if (!dura) return;
    if (message.isOwner) await message.update({ "system.extra.dura": dura });
    else await asGM("cardDura", { messageId: message.id, dura });
  } finally { setTimeout(() => taking.delete(key), 3000); }
}

/** GM: apply the Monster card's effects to its targets plus the GM's current targets (the Monster for "Yourself"). */
export async function applyEffects(message) {
  if (!game.user.isGM) return;
  const x = message.system?.extra ?? {};
  if (x.applied || message.system?.outcome === "failure") return;
  const { applyTargets } = await import("../dice/card.mjs");
  const a = applyTargets(message);
  if (!a) return;
  const key = `${message.id}|apply`;
  if (taking.has(key)) return;
  taking.add(key);
  try {
    const origin = x.monsterUuid ?? null;
    const source = String(x.title ?? "").replace(/^(★|\d+\.)\s*/, "");
    const names = new Set();
    for (const line of a.lines) {
      const actors = line.who === "self" ? (a.monster ? [a.monster] : []) : a.tokens.map(t => t.actor).filter(Boolean);
      // dice rounds ("1D4") are rolled once for every target of the line
      let rounds = null;
      if (line.dur === "rounds" && /d/i.test(String(line.durN))) {
        try { rounds = (await new Roll(String(line.durN)).evaluate()).total; } catch { rounds = 1; }
      }
      const plan = linePlan(line, rounds);
      for (const actor of actors) {
        try { await applyPlan(actor, plan, { origin, source }); names.add(actor.token?.name ?? actor.name); }
        catch (err) { console.error("twilight-sword | apply effect", err); }
      }
    }
    await message.update({ "system.extra.applied": { names: [...names].join(", ") || "—" } });
  } finally { setTimeout(() => taking.delete(key), 3000); }
}

/** One plan (see linePlan) on one actor. more = extra system flags (food and potions mark their effects). */
export async function applyPlan(actor, plan, { origin, source, more = null }) {
  if (!plan || !actor) return;
  const flags = plan.fight ? { [SYSTEM_ID]: { untilFightEnd: true } } : plan.time ? { [SYSTEM_ID]: { untilTime: true } } : {};
  if (more) flags[SYSTEM_ID] = { ...(flags[SYSTEM_ID] ?? {}), ...more };
  if (plan.type === "status") {
    // the same status twice: 1 damage instead (p. 54); never for K.O. or Defeated
    if (actor.statuses?.has(plan.status)) {
      if (["ko", "dead"].includes(plan.status)) return;
      const { hurt } = await import("./mdefend.mjs");
      await hurt(actor, "1", { armor: false });
      ui.notifications.info(game.i18n.format("TWS.TurnFx.twice", { name: actor.token?.name ?? actor.name, st: L(`TWS.Status.${plan.status}`) }));
      return "twice";
    }
    const effect = await ActiveEffect.implementation.fromStatusEffect(plan.status);
    const data = effect.toObject();
    if (plan.duration) data.duration = plan.duration;
    data.origin = origin;
    data.flags = foundry.utils.mergeObject(data.flags ?? {}, flags);
    await actor.createEmbeddedDocuments("ActiveEffect", [data]);
    return;
  }
  if (plan.type === "unstatus") return actor.toggleStatusEffect(plan.status, { active: false });
  if (plan.type === "edge") {
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: `${source} · ${L(plan.change === "twsAdvantage" ? "TWS.FxKind.adv" : "TWS.FxKind.dis")}`,
      img: plan.change === "twsAdvantage" ? "icons/svg/upgrade.svg" : "icons/svg/downgrade.svg",
      origin, flags, ...(plan.duration ? { duration: plan.duration } : {}),
      system: { changes: [{ key: plan.key, type: plan.change, value: plan.once ? "once" : "" }] }
    }]);
    return;
  }
  if (plan.type === "heal" || plan.type === "stamina") {
    let n = 0;
    try { n = (await new Roll(plan.amount).evaluate()).total; } catch { n = Number(plan.amount) || 0; }
    const path = plan.type === "heal" ? "hearts" : "stamina";
    const cur = Number(actor.system[path]?.value) || 0, max = Number(actor.system[path]?.max);
    const next = Number.isFinite(max) && max > 0 ? Math.min(max, cur + n) : cur + n;
    await actor.update({ [`system.${path}.value`]: next });
  }
}

/* ------------------------------------------------------------------ GM side */

onGMInTurn("cardDura", async ({ messageId, dura }) => {
  const m = game.messages.get(messageId);
  if (!m || m.type !== "roll" || m.system.extra?.dura || !dura) return;
  await m.update({ "system.extra.dura": { after: Number(dura.after) || 0, broken: !!dura.broken } });
});

onGMInTurn("cardTook", async ({ messageId, entry }) => {
  const m = game.messages.get(messageId);
  if (!m || m.type !== "roll" || !entry?.uuid) return;
  const took = [...(m.system.extra?.took ?? [])];
  if (took.some(t => t.uuid === entry.uuid)) return;
  took.push(entry);
  await m.update({ "system.extra.took": took });
});

/** A Champion's critical hit on a targeted Monster breaks that group's rotation (p. 53). */
async function critBreaks(message) {
  const s = message.system;
  if (s?.kind !== "attack" || s.outcome !== "critical") return;
  for (const uuid of s.targets ?? []) {
    const token = fromUuidSync(uuid);
    const actor = token?.actor;
    if (actor?.type !== "monster") continue;
    if (getRotation(actor).on) { await setRotation(actor, { on: false }); refreshMonsterSheets(actor); }
  }
}

/** Old name + text feats → Feat items (user, 2026-12-06). */
export async function migrateMonsterFeats(actor) {
  const feats = actor?.type === "monster" ? actor.system.feats ?? [] : [];
  if (!feats.length || !actor.isOwner) return;
  const esc = foundry.utils.escapeHTML;
  await actor.createEmbeddedDocuments("Item", feats.map(f => ({
    type: "feat", name: f.name || L("TYPES.Item.feat"),
    system: { description: f.text ? `<p>${esc(f.text)}</p>` : "", mode: "passive", source: "other" }
  })));
  await actor.update({ "system.feats": [] });
}

/** Reset the reactions of a combatant (Champion, NPC or Monster). */
async function resetReactions(actor) {
  if (actor?.system?.reactions && actor.isOwner && (Number(actor.system.reactions.used) || 0) > 0) await actor.update({ "system.reactions.used": 0 });
  // feats "once per Round" come back with the reaction (phase 0.4 batch 2)
  const { resetRoundUses } = await import("../feats/card-buttons.mjs");
  await resetRoundUses(actor);
  // Monster Parry/Dodge: tries this Round and the extra one for Stamina (2026-12-16)
  const { resetDefend } = await import("./mdefend.mjs");
  await resetDefend(actor);
}

/** Hooks (all must never throw). */
export function registerMonsterHooks() {
  // Threat N: N tracker entries for the same token, "(1/2)", "(2/2)" (p. 51).
  // The extra entries get fixed ids made from the first one: when the GM has two windows open (both are
  // "the active GM"), the second window's copy is refused by the server instead of doubling the entries.
  Hooks.on("createCombatant", async (combatant, options) => {
    try {
      if (!isLeadGM() || options?.twsThreat) return;
      const actor = combatant.actor, n = Math.trunc(Number(actor?.system?.threat) || 1);
      if (actor?.type !== "monster" || n < 2) return;
      const combat = combatant.parent;
      const same = combat.combatants.filter(c => c.tokenId && c.tokenId === combatant.tokenId);
      if (same.length > 1) return;
      const base = combatant.token?.name ?? actor.name;
      await combatant.update({ name: M.threatName(base, 1, n), [`flags.${SYSTEM_ID}.turn`]: 1 });
      const more = Array.from({ length: n - 1 }, (_, k) => ({
        _id: combatant.id.slice(0, 14) + String(k + 2).padStart(2, "0"),
        tokenId: combatant.tokenId, sceneId: combatant.sceneId, actorId: combatant.actorId, hidden: combatant.hidden,
        name: M.threatName(base, k + 2, n), flags: { [SYSTEM_ID]: { turn: k + 2 } }
      }));
      if (more.some(d => combat.combatants.has(d._id))) return;
      await combat.createEmbeddedDocuments("Combatant", more, { twsThreat: true, keepId: true });
    } catch (err) {
      if (!/exist/i.test(String(err?.message))) console.error("twilight-sword | threat combatants", err);
    }
  });

  // crits break rotations: new attack cards, and cards turned critical by BOON
  Hooks.on("createChatMessage", message => { if (isLeadGM()) critBreaks(message).catch(err => console.error("twilight-sword | rotation", err)); });
  Hooks.on("updateChatMessage", (message, changes) => {
    if (isLeadGM() && foundry.utils.getProperty(changes, "system.outcome") === "critical") critBreaks(message).catch(err => console.error("twilight-sword | rotation", err));
  });

  // reactions come back at the start of the Champion's own Turn (p. 47); all of them when a fight starts or ends
  Hooks.on("combatTurnChange", (combat, prior, current) => {
    try {
      if (!isLeadGM()) return;
      const c = combat.combatants.get(current?.combatantId);
      resetReactions(c?.actor).catch(err => console.error("twilight-sword | reactions", err));
    } catch (err) { console.error("twilight-sword | reactions", err); }
  });
  const resetAll = combat => {
    try {
      if (!isLeadGM()) return;
      for (const c of combat?.combatants ?? []) resetReactions(c.actor).catch(err => console.error("twilight-sword | reactions", err));
    } catch (err) { console.error("twilight-sword | reactions", err); }
  };
  Hooks.on("combatStart", resetAll);
  Hooks.on("deleteCombat", resetAll);

  // effects "until the end of the fight" go when the fight ends (batch E)
  Hooks.on("deleteCombat", combat => {
    try {
      if (!isLeadGM()) return;
      for (const c of combat?.combatants ?? []) {
        const ids = c.actor?.effects?.filter(e => e.getFlag(SYSTEM_ID, "untilFightEnd")).map(e => e.id) ?? [];
        if (ids.length) c.actor.deleteEmbeddedDocuments("ActiveEffect", ids).catch(err => console.error("twilight-sword | fight effects", err));
      }
    } catch (err) { console.error("twilight-sword | fight effects", err); }
  });

  // the GM's Apply effects names the GM's current targets: redraw the cards still waiting
  Hooks.on("targetToken", user => {
    try {
      if (user !== game.user || !game.user.isGM || !ui.chat?.rendered) return;
      for (const m of game.messages.contents.slice(-30)) {
        const x = m.system?.extra;
        if (m.type === "roll" && m.system?.kind === "monster" && x?.fx?.length && !x.applied) ui.chat.updateMessage(m);
      }
    } catch (err) { console.error("twilight-sword | target redraw", err); }
  });

  // rotation flags live on the combat: redraw open Monster sheets when they change
  Hooks.on("updateCombat", (combat, changes) => {
    try {
      if (!foundry.utils.hasProperty(changes, `flags.${SYSTEM_ID}`)) return;
      for (const app of foundry.applications.instances.values()) if (app.document?.type === "monster" && app.rendered) app.render();
    } catch (err) { console.error("twilight-sword | rotation redraw", err); }
  });

  // reaction pips in the combat tracker: ◆ available, ◇ used
  Hooks.on("renderCombatTracker", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html?.[0];
      const combat = app.viewed;
      if (!root || !combat) return;
      for (const li of root.querySelectorAll("[data-combatant-id]")) {
        const actor = combat.combatants.get(li.dataset.combatantId)?.actor;
        if (!actor?.system?.reactions) continue;
        const left = Number(actor.system.reactions?.value) || 0, max = Number(actor.system.reactions?.max) || 1;
        const name = li.querySelector(".token-name .name, .token-name strong, .token-name h4, .name");
        if (!name || li.querySelector(".tws-trk-r")) continue;
        const pip = document.createElement("span");
        pip.className = `tws-trk-r${left > 0 ? " tws-on" : ""}`;
        pip.textContent = Array.from({ length: max }, (_, k) => (k < left ? "◆" : "◇")).join("");
        const tip = game.i18n.format("TWS.Sheet.reactionsLeft", { n: left, max });
        pip.dataset.tooltip = tip;
        pip.setAttribute("aria-label", tip);
        name.append(" ", pip);
      }
    } catch (err) { console.error("twilight-sword | tracker reactions", err); }
  });
  // the pips follow the Champions
  Hooks.on("updateActor", (actor, changes) => {
    try { if (foundry.utils.hasProperty(changes, "system.reactions") && game.combat) ui.combat?.render(); }
    catch (err) { console.error("twilight-sword | tracker reactions", err); }
  });
}

/**
 * GM: Monsters made before max Stamina existed (batch G) get max = their current Stamina, saved on the actor. Done here and
 * not in migrateData, which also sees token deltas (partial data: it would set the max to the lowered value).
 */
export async function fillMonsterStaminaMax() {
  if (!isLeadGM()) return;
  for (const actor of game.actors?.filter(a => a.type === "monster") ?? []) {
    const st = actor.system.stamina ?? {}, v = Number(st.value) || 0;
    if ((Number(st.max) || 0) < v) {
      try { await actor.update({ "system.stamina.max": v }); } catch (err) { console.error("twilight-sword | monster stamina", err); }
    }
  }
}

/** GM, once: turn old Monster feats into items. */
export async function migrateAllMonsterFeats() {
  if (!isLeadGM()) return;
  for (const actor of game.actors?.filter(a => a.type === "monster" && a.system.feats?.length) ?? []) {
    try { await migrateMonsterFeats(actor); } catch (err) { console.error("twilight-sword | monster feats", err); }
  }
}

/** Initiative for a Monster: one D12 per tracker entry of this token (Threat N), each with its own roll (p. 51). */
export async function rollMonsterInitiative(actor) {
  const { rollInitiative } = await import("../dice/roll.mjs");
  const combat = game.combat;
  const mine = combat ? combat.combatants.filter(c => actor.isToken ? c.tokenId === actor.token?.id : c.actorId === actor.id) : [];
  if (!mine.length) return rollInitiative(actor, { combatant: null, noCombat: true });
  const { isFixed } = await import("./fight.mjs");
  for (const c of mine) if (c.isOwner && !isFixed(c)) await rollInitiative(c.actor ?? actor, { combatant: c });
}
