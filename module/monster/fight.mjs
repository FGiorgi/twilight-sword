/**
 * When a fight starts (approved mock-up automation v2, 2026-12-16): Threat X = number of Champions, Hearts per
 * Champion, and turn order only for the Monsters whose card says so. A GM-only "Fight set-up" card lists what changed.
 * Monsters with a fixed order don't roll initiative: their tracker entries sit first (−1), after a Champion (same
 * number: Champions win ties, core p. 42), or last (99). "A Turn when it takes damage": its entry is passed over and
 * a GM reminder is posted when it takes damage.
 */
import { SYSTEM_ID } from "../config.mjs";
import { isLeadGM, byMe } from "../socket.mjs";
import * as F from "./fight-math.mjs";
import { threatName } from "../dice/monster-rules.mjs";
import { postNotice } from "./notice.mjs";

const num = v => Number(v) || 0;
const plain = actor => (actor?.items?.contents ?? []).map(i => ({ type: i.type, name: i.name, system: i.system }));
const orderOf = c => c?.getFlag?.(SYSTEM_ID, "order") ?? null;

/** One combatant per token (Threat N entries share a token). */
const perToken = list => list.filter((c, i, all) => all.findIndex(x => (x.tokenId ?? x.id) === (c.tokenId ?? c.id)) === i);

/** Champions in the fight (one per token). */
const champsOf = combat => perToken(combat.combatants.filter(c => c.actor?.type === "champion"));

/** Is this combatant's initiative fixed by its Monster's turn order? (Not rolled.) */
export const isFixed = c => !!orderOf(c)?.role;

/**
 * Make the token's tracker entries match a plan [{ role, champ, init }]: create or delete entries, then set names,
 * initiatives and roles. Extra entries get fixed ids made from the first one (as the Threat N hook does).
 */
export async function reconcile(combat, c, plan) {
  const mine = combat.combatants.filter(x => x.tokenId && x.tokenId === c.tokenId)
    .sort((a, b) => num(a.getFlag(SYSTEM_ID, "turn")) - num(b.getFlag(SYSTEM_ID, "turn")));
  const first = mine[0] ?? c, n = plan.length;
  const base = first.token?.name ?? first.actor?.name ?? first.name;
  const extra = mine.slice(n);
  if (extra.length) await combat.deleteEmbeddedDocuments("Combatant", extra.map(x => x.id), { twsThreat: true });
  const make = [];
  for (let k = mine.length; k < n; k++) {
    const _id = first.id.slice(0, 14) + String(k + 1).padStart(2, "0");
    if (combat.combatants.has(_id)) continue;
    make.push({ _id, tokenId: first.tokenId, sceneId: first.sceneId, actorId: first.actorId, hidden: first.hidden });
  }
  if (make.length) await combat.createEmbeddedDocuments("Combatant", make, { twsThreat: true, keepId: true });
  const all = combat.combatants.filter(x => x.tokenId && x.tokenId === first.tokenId);
  const ordered = [first, ...all.filter(x => x.id !== first.id).sort((a, b) => a.id.localeCompare(b.id))].slice(0, n);
  const up = ordered.map((x, k) => {
    const p = plan[k];
    const keep = p.role ? p.init : (Number.isFinite(x.initiative) ? x.initiative : null);
    return { _id: x.id, name: threatName(base, k + 1, n), initiative: keep, [`flags.${SYSTEM_ID}.turn`]: k + 1,
      [`flags.${SYSTEM_ID}.order`]: p.role ? { role: p.role, champ: p.champ ?? "" } : null };
  });
  await combat.updateEmbeddedDocuments("Combatant", up);
}

/** GM, when the fight starts: apply Threat X, Hearts per Champion and turn orders; post the set-up card. */
export async function setupFight(combat) {
  const champs = champsOf(combat), n = champs.length;
  if (!n) return;
  const lines = [];
  for (const c of perToken(combat.combatants.filter(x => x.actor?.type === "monster"))) {
    const actor = c.actor, setup = F.setupOf(plain(actor));
    if (!setup) continue;
    const name = c.token?.name ?? actor.name, up = {};
    if (setup.threatX) {
      up["system.threat"] = n;
      lines.push({ icon: "fa-skull", key: "TWS.Fight.threatX", data: { name, n: String(n) } });
    }
    if (setup.hearts) {
      // the card's Hearts are kept, so a second fight doesn't add again
      const card = actor.getFlag(SYSTEM_ID, "cardHearts") ?? num(actor.system.hearts?.max);
      const h = F.heartsFor(setup.hearts, n, card);
      Object.assign(up, { "system.hearts.max": h, "system.hearts.value": h, [`flags.${SYSTEM_ID}.cardHearts`]: card });
      const how = `${setup.hearts.base ?? card} + ${setup.hearts.per} × ${n}`;
      lines.push({ icon: "fa-heart", key: "TWS.Fight.hearts", data: { name, n: String(h), how } });
    }
    if (Object.keys(up).length) await actor.update(up);
    const plan = F.orderPlan(setup.order, champs.map(x => ({ id: x.id, init: x.initiative })), setup.threatX ? n : num(actor.system.threat));
    if (plan) {
      await reconcile(combat, c, plan);
      const o = setup.order;
      const key = o.afterEach ? (o.first ? "TWS.Fight.firstAfter" : "TWS.Fight.after") : o.onDamage ? "TWS.Fight.onDamage" : o.last ? "TWS.Fight.last" : "TWS.Fight.first";
      lines.push({ icon: "fa-forward", key, data: { name, n: String(o.first || 1) } });
    } else if (setup.threatX) {
      await reconcile(combat, c, Array.from({ length: n }, () => ({ role: null })));
    }
  }
  if (!lines.length) return;
  await postNotice({ title: "TWS.Fight.title", icon: "fa-flag", sub: [game.i18n.format("TWS.Fight.champs", { n })], lines });
}

/** A Champion's initiative changed: the Monster entries after them follow. */
async function syncAfter(combat) {
  const up = [];
  for (const c of combat.combatants) {
    const o = orderOf(c);
    if (o?.role !== "after") continue;
    const ch = combat.combatants.get(o.champ);
    const init = Number.isFinite(ch?.initiative) ? ch.initiative : null;
    if (c.initiative !== init) up.push({ _id: c.id, initiative: init });
  }
  if (up.length) await combat.updateEmbeddedDocuments("Combatant", up);
}

/** Hooks (all must never throw). */
export function registerFightHooks() {
  Hooks.on("combatStart", combat => {
    try { if (isLeadGM()) setupFight(combat).catch(err => console.error("twilight-sword | fight set-up", err)); }
    catch (err) { console.error("twilight-sword | fight set-up", err); }
  });
  Hooks.on("updateCombatant", (c, changes) => {
    try {
      if (!isLeadGM() || !("initiative" in (changes ?? {})) || c.actor?.type !== "champion") return;
      syncAfter(c.parent).catch(err => console.error("twilight-sword | turn order", err));
    } catch (err) { console.error("twilight-sword | turn order", err); }
  });
  // "a Turn when it takes damage": its own entry is passed over
  Hooks.on("combatTurnChange", combat => {
    try {
      if (!isLeadGM() || orderOf(combat.combatant)?.role !== "skip") return;
      if (combat.turns.every(t => orderOf(t)?.role === "skip")) return;
      combat.nextTurn().catch(err => console.error("twilight-sword | turn order", err));
    } catch (err) { console.error("twilight-sword | turn order", err); }
  });
  // fixed entries show "—" instead of −1 / 99 (approved mock-up automation v2)
  Hooks.on("renderCombatTracker", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html?.[0], combat = app.viewed;
      if (!root || !combat) return;
      for (const li of root.querySelectorAll("[data-combatant-id]")) {
        const c = combat.combatants.get(li.dataset.combatantId);
        const o = orderOf(c), box = li.querySelector(".token-initiative");
        if (!o?.role || !box || box.querySelector(".tws-trk-fixed")) continue;
        const tip = game.i18n.localize(`TWS.Fight.role.${o.role}`);
        box.innerHTML = `<span class="tws-trk-fixed initiative" data-tooltip="${foundry.utils.escapeHTML(tip)}" aria-label="${foundry.utils.escapeHTML(tip)}">—</span>`;
      }
    } catch (err) { console.error("twilight-sword | tracker order", err); }
  });
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    try { if (foundry.utils.hasProperty(changes, "system.hearts.value")) options.twsHeartsBefore = num(actor.system.hearts?.value); }
    catch (err) { console.error("twilight-sword | hearts", err); }
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    try {
      if (!byMe(options, userId) || actor.type !== "monster" || !game.combat?.started) return;
      const now = foundry.utils.getProperty(changes, "system.hearts.value");
      if (now == null || !(num(now) < num(options.twsHeartsBefore)) || num(now) <= 0) return;
      const inFight = game.combat.combatants.find(c => c.actor === actor || (actor.isToken ? c.tokenId === actor.token?.id : c.actorId === actor.id));
      if (orderOf(inFight)?.role !== "skip") return;
      const name = actor.token?.name ?? actor.name;
      postNotice({ title: "TWS.Fight.playsTitle", icon: "fa-forward", sub: [name], lines: [{ icon: "fa-forward", key: "TWS.Fight.plays", data: { name } }] })
        .catch(err => console.error("twilight-sword | turn order", err));
    } catch (err) { console.error("twilight-sword | turn order", err); }
  });
}
