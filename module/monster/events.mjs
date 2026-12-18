/**
 * Monster events (approved mock-up automation v2, 2026-12-16):
 *  - riders: when a Champion takes a Monster's damage ("4 or more damage → Stun for 1 Round"), applied with the damage
 *    and written on the card;
 *  - Champions' rolls: "when defeated / when a Close Champion attacks it, Vitality or Poison for 1D4 Rounds" → a card
 *    with a roll button for every player (the GM decides who is Close);
 *  - reminders: feats that happen when the Monster is defeated ("drops a wand", "switch to the next card") → GM card.
 * A Monster is defeated when its Hearts reach 0 or the GM marks it defeated in the tracker.
 */
import * as E from "./events-math.mjs";
import { linePlan } from "../data/fx.mjs";
import { postNotice, onNotice } from "./notice.mjs";
import { asGM, onGM, isLeadGM, byMe } from "../socket.mjs";
import { isSuccess } from "../dice/rules.mjs";

const num = v => Number(v) || 0;
const L = k => game.i18n.localize(k);
const plain = actor => (actor?.items?.contents ?? []).map(i => ({ id: i.id, type: i.type, name: i.name, system: i.system }));
const nameOf = actor => actor?.token?.name ?? actor?.name ?? "";
const strip = html => String(html ?? "");

/* ------------------------------------------------------------------ riders */

/**
 * After a Champion took a Monster action's damage (on the Champion owner's side): the Monster's riders.
 * had = the Champion's statuses before the hit. Returns [{ feat, status, n }] for the card.
 */
export async function applyRiders(monster, champion, taken, had) {
  if (!monster || !champion) return [];
  const { applyPlan } = await import("./turn.mjs");
  const out = [];
  for (const { item, line } of E.ridersFor(plain(monster), taken, had)) {
    let rounds = null;
    if (line.dur === "rounds" && /d/i.test(String(line.durN))) rounds = (await new Roll(String(line.durN)).evaluate()).total;
    const plan = linePlan({ ...line, kind: "giveStatus" }, rounds);
    if (!plan) continue;
    await applyPlan(champion, plan, { origin: monster.uuid, source: item.name });
    out.push({ feat: item.name, status: line.status, n: plan.duration?.value ?? 0 });
  }
  return out;
}

/* ------------------------------------------------------------------ Champions' rolls and reminders */

/** Post the roll cards and reminders of a Monster for a moment ("defeated" | "attacked" | "applied"). only = one attacker. */
export async function momentCards(monster, when, { only = null } = {}) {
  const items = plain(monster), name = nameOf(monster);
  for (const { item, line } of E.savesFor(items, when)) {
    const ab = line.chosen || "vit";
    await postNotice({
      title: item.name, icon: "fa-dice-d20", sub: [name], text: strip(item.system.description), gm: false,
      speaker: { alias: name },
      btns: [{ m: "save", pub: true, icon: "fa-dice-d20", key: "TWS.Events.roll", data: { ab: `TWS.Ability.${ab}.abbr` },
        save: { ab, statuses: E.saveStatuses(line), dur: line.dur, durN: line.durN, dmg: line.dmg ?? "", feat: item.name, only }, rolled: [] }]
    });
  }
  if (when !== "defeated") return;
  for (const i of items) {
    if (i.type !== "feat" || !(i.system.fx ?? []).some(l => l.kind === "mRemind")) continue;
    await postNotice({ title: i.name, icon: "fa-bell", sub: [name, "TWS.Events.defeated"], text: strip(i.system.description) });
  }
}

/** The Champion this user rolls for: GM = a selected Champion token; player = their character, or one they own in the fight. */
function rollerFor(save) {
  if (save.only) { try { const a = fromUuidSync(save.only); if (a?.isOwner) return a; } catch { /* gone */ } return null; }
  if (game.user.isGM) return canvas?.tokens?.controlled?.map(t => t.actor).find(a => a?.type === "champion") ?? null;
  const own = a => a?.type === "champion" && a.isOwner;
  if (own(game.user.character)) return game.user.character;
  return game.combat?.combatants.map(c => c.actor).find(own) ?? game.actors.find(own) ?? null;
}

/** Roll button (any player): roll the ability; on a failure the statuses (and damage) land; the card gets a line. */
async function rollSave(message, i) {
  const btn = message.system?.extra?.notice?.btns?.[i], save = btn?.save;
  if (!save) return;
  const actor = rollerFor(save);
  if (!actor) return ui.notifications.warn(L(game.user.isGM ? "TWS.Events.selectChampion" : "TWS.Events.noChampion"));
  if ((btn.rolled ?? []).includes(actor.uuid)) return;
  const msg = await actor.rollCheck(save.ab, { reason: save.feat });
  if (!msg) return;
  const ok = isSuccess(msg.system.outcome);
  let line;
  if (ok) line = { icon: "fa-check", key: "TWS.Events.passed", data: { name: actor.name } };
  else {
    const { applyPlan } = await import("./turn.mjs");
    let rounds = null;
    if (save.dur === "rounds" && /d/i.test(String(save.durN))) rounds = (await new Roll(String(save.durN)).evaluate()).total;
    let n = 0;
    for (const status of save.statuses ?? []) {
      const plan = linePlan({ kind: "giveStatus", status, dur: save.dur, durN: save.durN }, rounds);
      await applyPlan(actor, plan, { origin: null, source: save.feat });
      n = plan?.duration?.value ?? n;
    }
    let hurt = null;
    if (save.dmg) { const { hurt: h } = await import("./mdefend.mjs"); hurt = await h(actor, save.dmg, { armor: !save.noArmor }); }
    // status keys, localized by each viewer
    const [s1, s2] = (save.statuses ?? []).map(s => `TWS.Status.${s}`);
    const two = s2 ? "2" : "";
    line = save.skip ? { icon: "fa-face-dizzy", cls: "tws-mrider", key: "TWS.TurnFx.skip", data: { name: actor.name } }
      : hurt && save.lost ? { icon: "fa-heart-crack", cls: "tws-mrider", key: "TWS.TurnFx.lost", data: { st: save.lost, name: actor.name, n: String(hurt.n) } }
      : hurt && s1 ? { icon: "fa-heart-crack", cls: "tws-mrider", key: "TWS.Events.failedHurt" + two, data: { name: actor.name, st: s1, st2: s2 ?? "", n: String(hurt.n) } }
      : !hurt && !s1 ? { icon: "fa-xmark", cls: "tws-mrider", key: "TWS.Events.failedOnly", data: { name: actor.name } }
      : hurt ? { icon: "fa-heart-crack", cls: "tws-mrider", key: "TWS.Card.took", data: { name: actor.name, n: String(hurt.n), dmg: String(hurt.dmg), armor: String(hurt.armor) } }
      : { icon: "fa-flask", cls: "tws-mrider", key: (n ? (n === 1 ? "TWS.Events.failedFor1" : "TWS.Events.failedFor") : "TWS.Events.failed") + two, data: { name: actor.name, st: s1 ?? "", st2: s2 ?? "", n: String(n) } };
  }
  await asGM("noticeRolled", { messageId: message.id, i, uuid: actor.uuid, line });
}
onGM("noticeRolled", async ({ messageId, i, uuid, line }) => {
  const m = game.messages.get(messageId), n = m?.system?.extra?.notice;
  if (!n?.btns?.[i] || (n.btns[i].rolled ?? []).includes(uuid)) return;
  const btns = n.btns.map((b, k) => (k === i ? { ...b, rolled: [...(b.rolled ?? []), uuid], done: !!b.save?.only } : b));
  // a failed Stun roll (core p. 54): a Pass the Turn button for the owner and the GM
  const skip = n.btns[i].save?.skip;
  if (line?.key === "TWS.TurnFx.skip" && skip?.combat) btns.push({ m: "passTurn", pub: true, icon: "fa-forward", key: "TWS.TurnFx.pass", data: {}, only: uuid, turnOf: skip });
  await m.update({ "system.extra.notice.btns": btns, "system.extra.notice.lines": [...(n.lines ?? []), line] });
});
onNotice("save", rollSave);

/** Pass the Turn (owner or GM): only while that Turn is still the current one. */
onNotice("passTurn", (message, i) => asGM("passTurn", { messageId: message.id, i }));
onGM("passTurn", async ({ messageId, i }, userId) => {
  const m = game.messages.get(messageId), n = m?.system?.extra?.notice, b = n?.btns?.[i];
  if (!b || b.m !== "passTurn" || b.done) return;
  const user = game.users.get(userId);
  let owner = false;
  try { owner = !!user?.isGM || !!fromUuidSync(b.only)?.testUserPermission?.(user, "OWNER"); } catch { owner = !!user?.isGM; }
  if (!owner) return;
  const combat = game.combats.get(b.turnOf?.combat);
  const now = combat && combat.round === b.turnOf.round && combat.turn === b.turnOf.turn && combat.combatant?.actor?.uuid === b.only;
  if (now) await combat.nextTurn();
  const btns = n.btns.map((x, k) => (k === i ? { ...x, done: true } : x));
  await m.update({ "system.extra.notice.btns": btns });
});

/* ------------------------------------------------------------------ defeat */

const DOWN = new Set(); // tokens already handled this fight (on the GM who saw it)

/** A Monster was defeated (GM side): its rolls and reminders, then linked body parts (body-parts.mjs). */
export async function monsterDown(actor, tokenDoc = null) {
  const key = `${game.combat?.id ?? "-"}|${tokenDoc?.uuid ?? actor.uuid}`;
  if (DOWN.has(key)) return;
  DOWN.add(key);
  await momentCards(actor, "defeated");
  Hooks.callAll("twsMonsterDown", actor, tokenDoc);
}

/**
 * A Monster at 0 Hearts is defeated (GM): its entries in every combat are marked defeated and it gets the Defeated
 * overlay; Hearts back above 0 undo both.
 */
async function markDefeated(actor, on) {
  for (const combat of game.combats) {
    for (const c of combat.combatants) {
      if (c.actor?.uuid !== actor.uuid || !!c.defeated === on) continue;
      await c.update({ defeated: on }, { twsAuto: true });
    }
  }
  if (!!actor.statuses?.has("dead") !== on) await actor.toggleStatusEffect("dead", { active: on, overlay: true });
}

/** Hooks (all must never throw). */
export function registerEventHooks() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    try { if (foundry.utils.hasProperty(changes, "system.hearts.value")) options.twsHeartsWas = num(actor.system.hearts?.value); }
    catch (err) { console.error("twilight-sword | events", err); }
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    try {
      if (!byMe(options, userId) || !game.user.isGM || actor.type !== "monster") return;
      const now = foundry.utils.getProperty(changes, "system.hearts.value");
      if (now == null) return;
      Hooks.callAll("twsMonsterHearts", actor, num(options.twsHeartsWas), num(now));
      const was = num(options.twsHeartsWas);
      if (num(now) <= 0 && was > 0) {
        markDefeated(actor, true).catch(err => console.error("twilight-sword | events", err));
        monsterDown(actor, actor.token ?? null).catch(err => console.error("twilight-sword | events", err));
      } else if (num(now) > 0 && was <= 0) markDefeated(actor, false).catch(err => console.error("twilight-sword | events", err));
    } catch (err) { console.error("twilight-sword | events", err); }
  });
  Hooks.on("updateCombatant", (c, changes, options, userId) => {
    try {
      if (options?.twsAuto || !byMe(options, userId) || !game.user.isGM || changes?.defeated !== true || c.actor?.type !== "monster") return;
      monsterDown(c.actor, c.token ?? null).catch(err => console.error("twilight-sword | events", err));
    } catch (err) { console.error("twilight-sword | events", err); }
  });
  Hooks.on("deleteCombat", () => { DOWN.clear(); });
  // "when a Close Champion attacks it": a melee attack card on the Monster (GM posts the roll card for that attacker)
  Hooks.on("createChatMessage", message => {
    try {
      if (!isLeadGM() || message.type !== "roll" || message.system?.kind !== "attack") return;
      const x = message.system.extra ?? {};
      let item = null;
      try { item = message.system.itemUuid ? fromUuidSync(message.system.itemUuid) : null; } catch { item = null; }
      const melee = x.action === "unarmed" || (item?.type === "weapon" && item.system.category === "melee" && !item.system.traits?.has?.("thrown"));
      if (!melee) return;
      const attacker = message.speakerActor;
      for (const uuid of message.system.targets ?? []) {
        const actor = fromUuidSync(uuid)?.actor;
        if (actor?.type === "monster" && E.savesFor(plain(actor), "attacked").length) momentCards(actor, "attacked", { only: attacker?.uuid ?? null }).catch(err => console.error("twilight-sword | events", err));
      }
    } catch (err) { console.error("twilight-sword | events", err); }
  });
}
