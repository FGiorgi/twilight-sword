/**
 * Boss thresholds and body parts (approved mock-up automation v2, 2026-12-16).
 *  - A feat named "At 44 Hearts": when the Hearts cross it, the GM gets its text; if it does something the system can
 *    do, an Apply button does it (a modifier on the Monster, statuses on the Champions, a roll for the Champions, a feat
 *    lost, +Threat). Effects marked "until a critical hit" end when a Champion lands one on it.
 *  - Body parts: a part Monster has the flag partOf (the main Monster's key or name). When the main falls, its parts
 *    fall too. When a part falls, the main's feats with "happens when <part> is defeated" apply at once.
 *  - "Until it happens" Armor (+3 while the spawn lives) is added when the fight starts and taken off when it happens.
 * Swapping to another card stays a reminder.
 */
import { SYSTEM_ID } from "../config.mjs";
import * as E from "./events-math.mjs";
import { linePlan } from "../data/fx.mjs";
import { postNotice, onNotice } from "./notice.mjs";

const num = v => Number(v) || 0;
const plain = actor => (actor?.items?.contents ?? []).map(i => ({ id: i.id, type: i.type, name: i.name, system: i.system }));
const nameOf = actor => actor?.token?.name ?? actor?.name ?? "";
const keyOf = actor => actor?.getFlag?.(SYSTEM_ID, "key") ?? actor?.name ?? "";
const namesOf = (actor, token = null) => [keyOf(actor), actor?.name, token?.name ?? actor?.token?.name].filter(Boolean);

/** Monster actors in the fight and on the scene (one per token, with its tracker entries). */
function monstersAround() {
  const fromCombat = game.combat?.combatants.filter(c => c.actor?.type === "monster").map(c => ({ actor: c.actor, token: c.token, combatants: [c] })) ?? [];
  const onScene = (canvas?.tokens?.placeables ?? []).filter(t => t.actor?.type === "monster").map(t => ({ actor: t.actor, token: t.document, combatants: [] }));
  const list = [...fromCombat, ...onScene];
  const out = new Map();
  for (const m of list) {
    const k = m.token?.uuid ?? m.actor.uuid;
    if (out.has(k)) out.get(k).combatants.push(...m.combatants); else out.set(k, { ...m });
  }
  return [...out.values()];
}

/** Champions an effect lands on: the GM's targeted Champions, else every Champion in the fight. */
function championsFor() {
  const targeted = [...(game.user.targets ?? [])].map(t => t.actor).filter(a => a?.type === "champion");
  if (targeted.length) return targeted;
  const seen = new Set(), out = [];
  for (const c of game.combat?.combatants ?? []) if (c.actor?.type === "champion" && !seen.has(c.actor.uuid)) { seen.add(c.actor.uuid); out.push(c.actor); }
  return out;
}

/** Apply a feat now (GM): switch it on, then its moment effects. Returns card lines. */
export async function applyFeat(actor, item) {
  if (!actor || !item || item.system.applied) return [];
  const e = E.featEffects(item), lines = [], name = nameOf(actor);
  await item.update({ "system.applied": true });
  const up = {};
  if (e.armor) {
    up["system.armor.value"] = Math.max(0, num(actor.system.armor?.value) + e.armor);
    lines.push({ icon: "fa-shield", key: "TWS.Boss.armor", data: { name, n: `${e.armor > 0 ? "+" : ""}${e.armor}` } });
  }
  if (e.threat) {
    up["system.threat"] = Math.max(1, num(actor.system.threat) + e.threat);
    lines.push({ icon: "fa-skull", key: "TWS.Boss.threat", data: { name, n: `+${e.threat}` } });
  }
  if (Object.keys(up).length) await actor.update(up);
  if (e.threat) await moreTurns(actor);
  for (const lose of e.lose) {
    const gone = actor.items.filter(i => i.type === "feat" && i.name.toLowerCase().includes(lose.toLowerCase()));
    for (const f of gone) { await f.update({ "system.lost": true }); lines.push({ icon: "fa-ban", key: "TWS.Boss.lost", data: { name, feat: f.name } }); }
  }
  if (e.statuses.length) {
    const { applyPlan } = await import("./turn.mjs");
    const champs = championsFor();
    for (const l of e.statuses) {
      let rounds = null;
      if (l.dur === "rounds" && /d/i.test(String(l.durN))) rounds = (await new Roll(String(l.durN)).evaluate()).total;
      const plan = linePlan(l, rounds);
      for (const a of champs) await applyPlan(a, plan, { origin: actor.uuid, source: item.name });
      if (champs.length) lines.push({ icon: "fa-circle-exclamation", key: "TWS.Boss.status", data: { status: `TWS.Status.${l.status}`, names: champs.map(a => a.name).join(", ") } });
    }
  }
  for (const l of e.saves) {
    const ab = l.chosen || "agl";
    await postNotice({ title: item.name, icon: "fa-dice-d20", sub: [name], gm: false, speaker: { alias: name },
      btns: [{ m: "save", pub: true, icon: "fa-dice-d20", key: "TWS.Events.roll", data: { ab: `TWS.Ability.${ab}.abbr` },
        save: { ab, statuses: E.saveStatuses(l), dur: l.dur, durN: l.durN, dmg: l.dmg ?? "", feat: item.name, only: null }, rolled: [] }] });
    lines.push({ icon: "fa-dice-d20", key: "TWS.Boss.roll", data: { ab: `TWS.Ability.${ab}.long` } });
  }
  if (e.passive) lines.push({ icon: "fa-circle-check", key: e.crit ? "TWS.Boss.activeCrit" : "TWS.Boss.active", data: { feat: item.name } });
  return lines;
}

/** +Threat in a fight: a new tracker entry for each Turn, with its own initiative roll. */
async function moreTurns(actor) {
  const combat = game.combat;
  const c = combat?.combatants.find(x => x.actor === actor || (actor.isToken ? x.tokenId === actor.token?.id : x.actorId === actor.id));
  if (!c) return;
  const n = Math.max(1, num(actor.system.threat));
  const { reconcile, isFixed } = await import("./fight.mjs");
  if (isFixed(c)) return; // a fixed turn order keeps its own entries
  await reconcile(combat, c, Array.from({ length: n }, () => ({ role: null })));
  const { rollInitiative } = await import("../dice/roll.mjs");
  for (const x of combat.combatants.filter(y => y.tokenId === c.tokenId && !Number.isFinite(y.initiative))) await rollInitiative(x.actor ?? actor, { combatant: x });
}

onNotice("applyFeat", async (message, btn) => {
  const actor = await fromUuid(btn.actor);
  const item = actor?.items.get(btn.feat);
  if (!item) return null;
  const lines = await applyFeat(actor, item);
  return lines.length ? lines : [{ icon: "fa-circle-check", key: "TWS.Boss.done", data: { feat: item.name } }];
});

/** Hearts crossed a threshold (GM who changed them): the feat's text, with Apply when it does something. */
async function thresholds(actor, before, after) {
  for (const { item } of E.thresholdsCrossed(plain(actor), before, after)) {
    const feat = actor.items.get(item.id);
    if (!feat || feat.system.applied || feat.system.lost) continue;
    const e = E.featEffects(feat);
    await postNotice({ title: feat.name, icon: "fa-bell", sub: [{ k: "TWS.Boss.now", d: { name: nameOf(actor), n: String(after) } }], text: feat.system.description,
      btns: E.hasEffects(e) ? [{ m: "applyFeat", icon: "fa-wand-magic-sparkles", key: "TWS.Boss.apply", data: {}, actor: actor.uuid, feat: feat.id }] : [] });
  }
}

/** A Monster fell (GM): its body parts fall; if it is a body part, the main Monster's feats for it apply. */
async function partsDown(actor, token) {
  const mine = namesOf(actor, token).map(n => n.toLowerCase());
  const around = monstersAround();
  // its parts fall with it
  for (const m of around) {
    const of = String(m.actor.getFlag(SYSTEM_ID, "partOf") ?? "").toLowerCase();
    if (!of || !mine.includes(of) || num(m.actor.system.hearts?.value) <= 0) continue;
    await m.actor.update({ "system.hearts.value": 0 });
    for (const c of m.combatants) if (!c.defeated) await c.update({ defeated: true });
  }
  // it is a part: the main Monster's feats "happens when <part> is defeated"
  const of = String(actor.getFlag(SYSTEM_ID, "partOf") ?? "").toLowerCase();
  if (!of) return;
  const partNames = namesOf(actor, token);
  for (const m of around) {
    if (!namesOf(m.actor, m.token).some(n => n.toLowerCase() === of) || num(m.actor.system.hearts?.value) <= 0) continue;
    const feats = m.actor.items.filter(i => i.type === "feat" && !i.system.applied && E.partMatches(E.partOfFeat(i), partNames));
    if (!feats.length) continue;
    const lines = [];
    for (const f of feats) lines.push(...await applyFeat(m.actor, f));
    await postNotice({ title: "TWS.Boss.partTitle", icon: "fa-link", sub: [nameOf(m.actor)],
      lines: [{ icon: "fa-link", key: "TWS.Boss.partDown", data: { part: nameOf(actor) } }, ...lines.map(l => ({ ...l, cls: "tws-mrider" }))] });
  }
}

/** A critical hit on a Monster ends its "until a critical hit" effects. */
async function critEnds(message) {
  const s = message.system;
  if (s?.kind !== "attack" || s.outcome !== "critical") return;
  for (const uuid of s.targets ?? []) {
    const actor = fromUuidSync(uuid)?.actor;
    if (actor?.type !== "monster") continue;
    for (const f of actor.items.filter(i => i.type === "feat" && i.system.applied && E.featEffects(i).crit)) {
      await f.update({ "system.applied": false, "system.lost": true }); // it happened once; it doesn't come back
      await postNotice({ title: f.name, icon: "fa-burst", sub: [nameOf(actor)], lines: [{ icon: "fa-burst", key: "TWS.Boss.critEnded", data: { feat: f.name, name: nameOf(actor) } }] });
    }
  }
}

/** When the fight starts: "Until it happens" Armor goes on (once per token). */
async function untilArmor(combat) {
  for (const m of monstersAround()) {
    if (m.actor.getFlag(SYSTEM_ID, "untilArmor") === combat.id) continue;
    let n = 0;
    for (const i of m.actor.items) if (i.type === "feat" && !i.system.applied && !i.system.lost)
      for (const l of i.system.fx ?? []) if (l.kind === "armor" && l.when === "until") n += Math.trunc(num(l.amount));
    if (n) await m.actor.update({ "system.armor.value": num(m.actor.system.armor?.value) + n, [`flags.${SYSTEM_ID}.untilArmor`]: combat.id });
  }
}

/** Hooks (all must never throw). */
export function registerBossHooks() {
  const safe = p => p.catch(err => console.error("twilight-sword | bosses", err));
  Hooks.on("twsMonsterHearts", (actor, before, after) => { try { safe(thresholds(actor, before, after)); } catch (err) { console.error("twilight-sword | bosses", err); } });
  Hooks.on("twsMonsterDown", (actor, token) => { try { safe(partsDown(actor, token)); } catch (err) { console.error("twilight-sword | bosses", err); } });
  Hooks.on("createChatMessage", m => { try { if (game.user.isActiveGM && m.type === "roll") safe(critEnds(m)); } catch (err) { console.error("twilight-sword | bosses", err); } });
  Hooks.on("updateChatMessage", (m, ch) => {
    try { if (game.user.isActiveGM && foundry.utils.getProperty(ch, "system.outcome") === "critical") safe(critEnds(m)); } catch (err) { console.error("twilight-sword | bosses", err); }
  });
  Hooks.on("combatStart", combat => { try { if (game.user.isActiveGM) safe(untilArmor(combat)); } catch (err) { console.error("twilight-sword | bosses", err); } });
}
