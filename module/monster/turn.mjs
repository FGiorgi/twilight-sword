/**
 * The Monster's Turn (core p. 51–53, approved mock-up mockups/monster.html v3.1, batch D 2026-12-06):
 * Act (die or rotation), Random action, a chosen action, special actions for Stamina; the action card's
 * Dodge / Parry / Take damage; group rotation; Threat N = N tracker entries; Champions' reactions.
 */
import { SYSTEM_ID } from "../config.mjs";
import * as M from "../dice/monster-rules.mjs";
import * as R from "../dice/rules.mjs";
import { lineEdges, lineMods, elementLines } from "../data/fx.mjs";
import { asGM, onGM } from "../socket.mjs";

const L = k => game.i18n.localize(k);
const plainItems = actor => (actor?.items?.contents ?? []).map(i => ({ type: i.type, name: i.name, uuid: i.uuid, system: i.system }));

/* ------------------------------------------------------------------ rotation state */

/** The active fight that holds this Monster's group, or null (then the rotation lives on the actor). */
function fightOf(actor) {
  const c = game.combat;
  if (!c) return null;
  const key = M.groupKey(actor.name);
  return c.combatants.some(x => x.actor?.type === "monster" && M.groupKey(x.actor.name) === key) ? c : null;
}

/** { on, next } for the Monster's group. */
export function getRotation(actor) {
  const fight = fightOf(actor);
  const r = fight ? fight.getFlag(SYSTEM_ID, `rotation.${M.groupKey(actor.name)}`) : actor.getFlag(SYSTEM_ID, "rotation");
  return { on: !!r?.on, next: M.clampIndex(actor.system.actions, r?.next) };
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
  }

  const targets = [...game.user.targets];
  const system = {
    kind: "monster", target: Number(a.toHit) || 0, result: hitRoll, outcome, damage,
    targets: targets.map(t => t.document.uuid),
    extra: {
      action: "monster", title: special ? `★ ${a.name}` : `${a.num || i + 1}. ${a.name}`, icon: "fa-dragon", img: actor.img,
      by, die: s.actionMode, dieRoll, index: i, special, cost, broken, kind: a.kind, effect: a.effect, hasDamage: !!dmgFormula,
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

/** Uses a reaction; with none left asks first. false = cancelled. */
export async function spendReaction(actor, actionLabel) {
  if (actor?.type !== "champion") return true;
  const left = Number(actor.system.reactions?.value) || 0;
  if (left < 1) {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("TWS.Sheet.reaction") },
      content: `<p>${foundry.utils.escapeHTML(game.i18n.format("TWS.Monster.noReaction", { action: actionLabel }))}</p>`,
      rejectClose: false
    });
    if (!ok) return false;
  }
  await actor.update({ "system.reactions.used": (Number(actor.system.reactions?.used) || 0) + 1 });
  return true;
}

/** Dodge (AGL) or Parry (STR) against a Monster action card. */
export async function defend(message, actor, how) {
  const s = message.system, x = s.extra ?? {};
  if (!actor?.isOwner) return;
  if (!M.canDefend(x.kind, how)) return;
  const label = L(`TWS.Sheet.${how}`);
  if (!(await spendReaction(actor, label))) return;
  const monster = x.monsterUuid ? await fromUuid(x.monsterUuid) : null;
  const ability = how === "dodge" ? "agl" : "str";
  const vs = vsLines(monster, { ability, action: how });
  return actor.rollCheck(ability, { reason: how, vs: { ...vs, name: String(x.title ?? "").replace(/^(★|\d+\.)\s*/, "") } });
}

const taking = new Set(); // "message|actor" being taken now (double clicks)
/** Take the card's damage: element first, then Armor (p. 68, 88); temporary Hearts go first; Hearts stop at 0. */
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

async function applyTaken(message, actor) {
  const s = message.system;
  const { weak, resist } = elementLines(plainItems(actor));
  const armor = Number(actor.system.armor?.value) || 0;
  const res = R.damageTaken(Number(s.damage?.total) || 0, { element: s.damage?.element ?? "", weak, resist, armor });
  const h = actor.system.hearts ?? {};
  const temp = Number(h.temp) || 0, value = Number(h.value) || 0;
  const fromTemp = Math.min(temp, res.taken);
  const update = { "system.hearts.value": Math.max(0, value - (res.taken - fromTemp)) };
  if ("temp" in h) update["system.hearts.temp"] = temp - fromTemp;
  await actor.update(update);
  await asGM("cardTook", { messageId: message.id, entry: { uuid: actor.uuid, name: actor.name, n: res.taken, dmg: res.afterElement, raw: Number(s.damage?.total) || 0, armor: res.armor, mult: res.mult } });
}

/* ------------------------------------------------------------------ GM side */

onGM("cardTook", async ({ messageId, entry }) => {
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

/** Reset the reactions of a combatant's Champion. */
async function resetReactions(actor) {
  if (actor?.type === "champion" && (Number(actor.system.reactions?.used) || 0) > 0) await actor.update({ "system.reactions.used": 0 });
}

/** Hooks (all must never throw). */
export function registerMonsterHooks() {
  // Threat N: N tracker entries for the same token, "(1/2)", "(2/2)" (p. 51)
  Hooks.on("createCombatant", async (combatant, options) => {
    try {
      if (!game.user.isActiveGM || options?.twsThreat) return;
      const actor = combatant.actor, n = Math.trunc(Number(actor?.system?.threat) || 1);
      if (actor?.type !== "monster" || n < 2) return;
      const combat = combatant.parent;
      const same = combat.combatants.filter(c => c.tokenId && c.tokenId === combatant.tokenId);
      if (same.length > 1) return;
      const base = combatant.token?.name ?? actor.name;
      await combatant.update({ name: M.threatName(base, 1, n), [`flags.${SYSTEM_ID}.turn`]: 1 });
      const more = Array.from({ length: n - 1 }, (_, k) => ({
        tokenId: combatant.tokenId, sceneId: combatant.sceneId, actorId: combatant.actorId, hidden: combatant.hidden,
        name: M.threatName(base, k + 2, n), flags: { [SYSTEM_ID]: { turn: k + 2 } }
      }));
      await combat.createEmbeddedDocuments("Combatant", more, { twsThreat: true });
    } catch (err) { console.error("twilight-sword | threat combatants", err); }
  });

  // crits break rotations: new attack cards, and cards turned critical by BOON
  Hooks.on("createChatMessage", message => { if (game.user.isActiveGM) critBreaks(message).catch(err => console.error("twilight-sword | rotation", err)); });
  Hooks.on("updateChatMessage", (message, changes) => {
    if (game.user.isActiveGM && foundry.utils.getProperty(changes, "system.outcome") === "critical") critBreaks(message).catch(err => console.error("twilight-sword | rotation", err));
  });

  // reactions come back at the start of the Champion's own Turn (p. 47); all of them when a fight starts or ends
  Hooks.on("combatTurnChange", (combat, prior, current) => {
    try {
      if (!game.user.isActiveGM) return;
      const c = combat.combatants.get(current?.combatantId);
      resetReactions(c?.actor).catch(err => console.error("twilight-sword | reactions", err));
    } catch (err) { console.error("twilight-sword | reactions", err); }
  });
  const resetAll = combat => {
    try {
      if (!game.user.isActiveGM) return;
      for (const c of combat?.combatants ?? []) resetReactions(c.actor).catch(err => console.error("twilight-sword | reactions", err));
    } catch (err) { console.error("twilight-sword | reactions", err); }
  };
  Hooks.on("combatStart", resetAll);
  Hooks.on("deleteCombat", resetAll);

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
        if (actor?.type !== "champion") continue;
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
    try { if (actor.type === "champion" && foundry.utils.hasProperty(changes, "system.reactions") && game.combat) ui.combat?.render(); }
    catch (err) { console.error("twilight-sword | tracker reactions", err); }
  });
}

/** GM, once: turn old Monster feats into items. */
export async function migrateAllMonsterFeats() {
  if (!game.user.isActiveGM) return;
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
  for (const c of mine) if (c.isOwner) await rollInitiative(c.actor ?? actor, { combatant: c });
}
