/**
 * Feat buttons on chat cards (phase 0.4 batch 2; approved mock-up mockups/card-buttons.html v2). No pop-ups:
 * - roll cards: a Feats row for the card's owner and the GM (second attack, attack back, reroll, double damage, no damage);
 * - Monster cards: Dodge / Parry without a reaction, under the normal buttons, every time.
 * A feat used from a card is recorded on it (extra.featsUsed) and becomes a "… used" line.
 * Which buttons a card gets is decided by cardButtons / freeDefenses (module/data/fx.mjs, pure, tested).
 */
import { cardButtons, freeDefenses } from "../data/fx.mjs";
import { asGM, onGMInTurn, owns } from "../socket.mjs";
import { spendableStamina } from "../journey/weather.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const ACT_ICON = { secondAttack: "fa-khanda", counter: "fa-khanda", reroll: "fa-rotate", double: "fa-bolt-lightning", avoid: "fa-person-falling-burst", freeParry: "fa-shield-halved", freeDodge: "fa-person-running", sneak: "fa-user-ninja" };
const BLOCK = { usedRound: "TWS.CardFeat.usedRound", usedRest: "TWS.CardFeat.usedRest", noStamina: "TWS.CardFeat.noStamina" };

function speaker(message) {
  try {
    const sp = message.speaker ?? {};
    if (sp.token && sp.scene) { const t = game.scenes.get(sp.scene)?.tokens.get(sp.token); if (t?.actor) return t.actor; }
    return sp.actor ? game.actors.get(sp.actor) : null;
  } catch { return null; }
}
// under HOT a Champion can't use Stamina (journey, core p. 129)
const stamina = actor => spendableStamina(actor);
const costTag = line => (num(line.amount) > 0 ? `<span class="tws-cost">${I("fa-bolt")}${num(line.amount)}</span>` : "");

/** The card as cardButtons sees it. */
function cardFacts(message, actor) {
  const s = message.system, x = s.extra ?? {};
  let weapon = null;
  try { weapon = s.itemUuid ? fromUuidSync(s.itemUuid) : null; } catch { weapon = null; }
  if (weapon && weapon.parent?.id !== actor.id) weapon = actor.items.get(weapon.id) ?? weapon;
  let took = (x.took ?? []).length > 0;
  if (x.vsMsg) took = took || (game.messages.get(x.vsMsg)?.system?.extra?.took ?? []).some(t => t.uuid === actor.uuid);
  return { kind: s.kind, action: x.action, outcome: s.outcome, weapon: weapon?.type === "weapon" ? weapon : null,
    damage: num(s.damage?.total), vsMonster: !!x.vsMsg, took, from: x.from?.k ?? "" };
}

/** Per viewer: the Feats row HTML for a roll card ("" when nothing to show). */
export function featRowHTML(message) {
  try {
    const s = message?.system, x = s?.extra ?? {};
    // no feat buttons on Forage / Cook / Brew checks: a reroll would not redo what the roll found or made
    if (message?.type !== "roll" || !["attack", "check", "spell"].includes(s?.kind) || x.noRoll || x.applied || x.defeat || x.forage || x.craft || x.gather || x.action === "durability" || x.action === "initiative") return "";
    const actor = speaker(message);
    if (!actor || !["champion", "npc"].includes(actor.type) || !actor.isOwner) return "";
    const used = x.featsUsed ?? [];
    const list = cardButtons(actor.items.contents, cardFacts(message, actor), { used: used.map(u => u.id), stamina: stamina(actor) });
    if (!list.length && !used.length) return "";
    const done = used.map(u => `<div class="tws-cfeat-done">${I("fa-check")}<span>${F("TWS.CardFeat.used", { name: `<b>${esc(u.name)}</b>` })}</span></div>`).join("");
    const btns = list.map(b => {
      const what = b.act === "secondAttack" && b.line.opts && b.line.opts !== "same" ? b.weapon?.name
        : b.act === "counter" ? `${L("TWS.CardFeat.counter")} · ${b.weapon?.name}` : L(`TWS.CardFeat.${b.act}`);
      const why = b.block ? L(BLOCK[b.block]) : what;
      return `<button type="button" class="tws-cbtn tws-feat" data-tws-feat="${esc(b.id)}"${b.block ? " disabled" : ""}>${I(ACT_ICON[b.act])}${esc(b.item.name)} <small>· ${esc(why)}</small>${costTag(b.line)}</button>`;
    }).join("");
    return `<div class="tws-cfeats"><span class="tws-cfeats-h">${I("fa-medal")}${esc(L("TWS.CardFeat.feats"))}</span>${done}${btns}</div>`;
  } catch (err) { console.error("twilight-sword | card feats", err); return ""; }
}

/** Per viewer, for a Monster card defender: the Dodge / Parry without a reaction buttons. */
export function freeDefenseHTML(actor, uuid, { canDodge = true, canParry = true } = {}) {
  try {
    if (!actor?.isOwner) return "";
    const list = freeDefenses(actor.items.contents, { stamina: stamina(actor), canDodge, canParry });
    if (!list.length) return "";
    return `<div class="tws-cacts tws-cfree">${list.map(f => `<button type="button" class="tws-cbtn tws-feat tws-free" data-tws-m="free" data-actor="${esc(uuid)}" data-how="${f.how}" data-feat="${esc(f.item.id)}"${f.block ? " disabled" : ""}>`
      + `${I(ACT_ICON[f.line.act])}${esc(L(`TWS.Sheet.${f.how}`))} · ${esc(f.item.name)}${costTag(f.line)}<small>${esc(f.block ? L(BLOCK[f.block]) : L("TWS.CardFeat.noReaction"))}</small></button>`).join("")}</div>`;
  } catch (err) { console.error("twilight-sword | free defense", err); return ""; }
}

/** Pay a feat: its Stamina cost and one use. false = can't. */
export async function payFeat(actor, item, line) {
  const cost = num(line.amount), u = item.system.uses ?? {};
  if (cost > stamina(actor)) { ui.notifications.warn("TWS.Roll.noStamina", { localize: true }); return false; }
  if (num(u.max) > 0 && num(u.value) < 1) return false;
  if (cost) await actor.update({ "system.stamina.value": stamina(actor) - cost });
  if (num(u.max) > 0) await item.update({ "system.uses.value": num(u.value) - 1 });
  return true;
}

/** Target these tokens (uuids) for the next roll. */
function retarget(uuids = []) {
  try {
    const ids = uuids.map(u => { try { return fromUuidSync(u); } catch { return null; } }).filter(d => d?.parent?.id === canvas?.scene?.id).map(d => d.id);
    if (!canvas?.ready) return;
    canvas.tokens.setTargets?.(ids) ?? game.user.updateTokenTargets?.(ids);
  } catch (err) { console.warn("twilight-sword | retarget", err); }
}

/** Record on the card that a feat was used (owner/author directly, else through the GM). */
async function markUsed(message, entry) {
  if (message.isAuthor || game.user.isGM) {
    const used = [...(message.system.extra?.featsUsed ?? [])];
    if (used.some(u => u.id === entry.id)) return;
    used.push(entry);
    return message.update({ "system.extra.featsUsed": used });
  }
  return asGM("featUsed", { messageId: message.id, entry });
}
onGMInTurn("featUsed", async ({ messageId, entry }, userId) => {
  const m = game.messages.get(messageId);
  if (!m || m.type !== "roll" || !entry?.id || !owns(userId, m.speakerActor)) return;
  const used = [...(m.system.extra?.featsUsed ?? [])];
  if (used.some(u => u.id === entry.id)) return;
  used.push({ id: String(entry.id), name: String(entry.name ?? "") });
  await m.update({ "system.extra.featsUsed": used });
});

const busy = new Set();
/** A Feats-row button was clicked. id = "<featId>" or "<featId>.<weaponId>". */
export async function useCardFeat(message, id) {
  const key = `${message.id}|${id}`;
  if (busy.has(key)) return;
  busy.add(key);
  try {
    const actor = speaker(message);
    if (!actor?.isOwner) return;
    const s = message.system, x = s.extra ?? {};
    const facts = cardFacts(message, actor);
    const btn = cardButtons(actor.items.contents, facts, { used: (x.featsUsed ?? []).map(u => u.id), stamina: stamina(actor) }).find(b => b.id === id);
    if (!btn || btn.block) return;
    const { item, line, weapon } = btn;
    if (!(await payFeat(actor, item, line))) return;
    await markUsed(message, { id: item.id, name: item.name });
    const from = k => ({ k, name: item.name });
    const R = await import("../dice/roll.mjs");
    switch (btn.act) {
      case "secondAttack":
        retarget(s.targets);
        return R.rollAttack(actor, weapon, { from: from("second") });
      case "counter": {
        const vs = game.messages.get(x.vsMsg);
        const mon = vs?.system?.extra?.monsterUuid ? await fromUuid(vs.system.extra.monsterUuid) : null;
        const tok = mon?.token ?? mon?.getActiveTokens?.()[0]?.document ?? null;
        if (tok) retarget([tok.uuid]);
        return R.rollAttack(actor, weapon, { from: from("counter") });
      }
      case "reroll":
        if (s.kind === "spell") return R.recastSpell(actor, await fromUuid(s.itemUuid), { from: from("reroll") });
        if (x.vsMsg && game.messages.get(x.vsMsg)) {
          const T = await import("../monster/turn.mjs");
          return T.defend(game.messages.get(x.vsMsg), actor, x.action, null, { free: true, from: from("reroll") });
        }
        return R.rollCheck(actor, s.ability, { reason: x.action, extra: { from: from("reroll") } });
      case "double": {
        const set = { "system.damage.total": num(s.damage?.total) * 2, "system.extra.doubledBy": item.name };
        if (message.isAuthor || game.user.isGM) return message.update(set);
        return asGM("featDouble", { messageId: message.id, name: item.name });
      }
      case "avoid":
        return asGM("cardTook", { messageId: x.vsMsg, entry: { uuid: actor.uuid, token: null, name: actor.name, n: 0, dmg: 0, raw: 0, armor: 0, mult: "", by: item.name } });
    }
  } catch (err) { console.error("twilight-sword | card feat", err); }
  finally { setTimeout(() => busy.delete(key), 1500); }
}
onGMInTurn("featDouble", async ({ messageId, name }, userId) => {
  const m = game.messages.get(messageId);
  if (!m || m.type !== "roll" || m.system.kind !== "spell" || m.system.extra?.doubledBy || !owns(userId, m.speakerActor)) return;
  await m.update({ "system.damage.total": num(m.system.damage?.total) * 2, "system.extra.doubledBy": String(name ?? "") });
});

/** Uses "once per Round" come back at the start of the owner's Turn, and when a fight starts or ends. */
export async function resetRoundUses(actor) {
  if (!actor?.isOwner) return;
  const up = actor.items.filter(i => i.system?.uses?.per === "round" && num(i.system.uses.max) > 0 && num(i.system.uses.value) < num(i.system.uses.max))
    .map(i => ({ _id: i.id, "system.uses.value": num(i.system.uses.max) }));
  if (up.length) await actor.updateEmbeddedDocuments("Item", up);
}

/**
 * Feat buttons depend on Stamina, uses and equipped weapons: when those change for an actor this user owns, redraw the
 * last roll cards (their buttons turn grey or come back). Debounced; never throws.
 */
export function registerCardFeatHooks() {
  const redraw = foundry.utils.debounce(() => {
    try {
      for (const m of game.messages.contents.slice(-15)) if (m.type === "roll" && ["attack", "check", "spell", "monster"].includes(m.system?.kind)) ui.chat?.updateMessage?.(m);
    } catch (err) { console.error("twilight-sword | card feat redraw", err); }
  }, 150);
  Hooks.on("updateActor", (actor, changes) => {
    try { if (actor.isOwner && (foundry.utils.hasProperty(changes, "system.stamina") || foundry.utils.hasProperty(changes, "system.reactions"))) redraw(); } catch { /* never throw */ }
  });
  Hooks.on("updateItem", (item, changes) => {
    try {
      if (!item.parent?.isOwner) return;
      if (foundry.utils.hasProperty(changes, "system.uses") || foundry.utils.hasProperty(changes, "system.equipped") || foundry.utils.hasProperty(changes, "system.durability")) redraw();
    } catch { /* never throw */ }
  });
}
