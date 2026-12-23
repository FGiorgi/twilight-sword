/**
 * Monster Parry [N] / Dodge [N] on a Champion's attack card (approved mock-up automation v2, 2026-12-16).
 * After a hit the GM's box gets "Parry 8 · Gloomhound" next to Deal damage; the GM rolls a D12, N or lower avoids
 * the attack (core p. 52). The result line is public. Cost: the Monster's reaction, unless its feat says otherwise.
 */
import { SYSTEM_ID } from "../config.mjs";
import * as R from "../dice/rules.mjs";
import * as D from "./mdef-math.mjs";
import { weaponFacts, elementLines } from "../data/fx.mjs";
import { effectElements } from "../data/effects.mjs";
import { isBroken } from "../data/durability.mjs";

const num = v => Number(v) || 0;
const flag = (actor, k) => num(actor?.getFlag?.(SYSTEM_ID, k));
const plain = actor => (actor?.items?.contents ?? []).map(i => ({ id: i.id, type: i.type, name: i.name, system: i.system, broken: isBroken(i) }));

/** Was the attack a melee one? Melee weapons and unarmed; ranged and thrown weapons are not. */
function isMelee(message) {
  const s = message.system, x = s.extra ?? {};
  if (x.action === "unarmed") return true;
  let item = null;
  try { item = s.itemUuid ? fromUuidSync(s.itemUuid) : null; } catch { item = null; }
  if (!item || item.type !== "weapon") return false;
  const f = weaponFacts(item);
  return f.category === "melee" && !f.ranged;
}

/** Names of the other combatants still in the fight (for "+1 for each other … in the fight"). */
function othersInFight(token) {
  const c = game.combat;
  if (!c) return [];
  return c.combatants.filter(x => !x.defeated && x.tokenId !== token?.id && !(num(x.actor?.system?.hearts?.value) <= 0 && x.actor?.type === "monster"))
    .filter((x, i, all) => all.findIndex(y => y.tokenId === x.tokenId) === i) // Threat N: one token, one ally
    .map(x => x.token?.name ?? x.actor?.name ?? "");
}

/** What a target Monster can do against this card now: { ok: [...], blocked: [...] } or null. */
export function choicesFor(message, token) {
  const actor = token?.actor;
  if (actor?.type !== "monster") return null;
  if (actor.statuses?.has("freeze") || actor.statuses?.has("ko")) return null; // Freeze: no reactions (p. 54)
  const lines = D.defendLines(plain(actor));
  if (!lines.length) return null;
  const others = othersInFight(token);
  return D.defendChoices(lines, {
    melee: isMelee(message), reactions: num(actor.system.reactions?.value), tries: flag(actor, "defTries"),
    extraUsed: flag(actor, "defExtra") > 0, stamina: num(actor.system.stamina?.value), allies: line => D.countAllies(line, others)
  });
}

/** GM: the Monster on this token tries to parry or dodge the card's attack. */
export async function monsterDefend(message, tokenUuid, featId, how) {
  if (!game.user.isGM) return;
  const s = message.system, x = s.extra ?? {};
  if (s.kind !== "attack" || !R.isSuccess(s.outcome)) return;
  if ((x.mdef ?? []).some(m => m.token === tokenUuid) || (x.took ?? []).some(t => t.token === tokenUuid)) return;
  const token = await fromUuid(tokenUuid), actor = token?.actor;
  const pick = choicesFor(message, token)?.ok.find(o => o.item.id === featId && o.how === how);
  if (!actor || !pick) return;
  // pay first: the reaction, the extra try for Stamina, the try counter
  const up = {};
  if (pick.cost === "reaction") up["system.reactions.used"] = num(actor.system.reactions?.used) + 1;
  if (pick.cost === "stamina") { up["system.stamina.value"] = Math.max(0, num(actor.system.stamina?.value) - 1); up[`flags.${SYSTEM_ID}.defExtra`] = 1; }
  up[`flags.${SYSTEM_ID}.defTries`] = flag(actor, "defTries") + 1;
  await actor.update(up);
  const roll = await new Roll("1d12").evaluate();
  const ok = D.defended(roll.total, pick.target);
  const entry = { token: tokenUuid, name: token.name, how: pick.how, roll: roll.total, target: pick.target, ok, feat: pick.item.name };
  // "when it dodges, it also deals 1D6 damage to the attacker"
  if (ok && pick.line.dmg) {
    const attacker = message.speakerActor ?? game.actors.get(message.speaker?.actor);
    if (attacker) entry.back = { name: attacker.name, ...(await hurt(attacker, pick.line.dmg)) };
  }
  await message.update({ "system.extra.mdef": [...(x.mdef ?? []), entry] });
}

/**
 * Damage to an actor (element none): Armor first (p. 68), temporary Hearts first. → { n, dmg, armor }
 * armor: false for damage that is not an attack (Poison, Burn, the same status twice; p. 49, 54).
 */
export async function hurt(actor, formula, opts = {}) {
  const r = await new Roll(String(formula)).evaluate();
  const res = await suffer(actor, r.total, opts);
  return { n: res.taken, dmg: r.total, armor: res.armor };
}

/** Take `total` damage: element, then Armor, temporary Hearts first; writes the Hearts. → damageTaken's result */
export async function suffer(actor, total, { element = "", armor: useArmor = true } = {}) {
  const { weak, resist } = elementLines(plain(actor));
  const fx = effectElements(actor);   // food and potions
  for (const e of fx.resist) resist.add(e);
  const aff = R.affinityElements(actor.type === "monster" ? actor.system.affinity : ""); // p. 88
  for (const e of aff.weak) weak.add(e);
  for (const e of aff.resist) resist.add(e);
  const res = R.damageTaken(total, { element, weak, resist, immune: new Set([...fx.immune, ...aff.immune]), armor: useArmor ? num(actor.system.armor?.value) : 0 });
  const h = actor.system.hearts ?? {}, temp = num(h.temp), fromTemp = Math.min(temp, res.taken);
  const left = num(h.value) - (res.taken - fromTemp);
  // Monsters and NPCs stop at 0 (core p. 117: NPCs are K.O. at 0); Champions can go below
  const update = { "system.hearts.value": actor.type === "champion" ? left : Math.max(0, left) };
  if ("temp" in h) update["system.hearts.temp"] = temp - fromTemp;
  await actor.update(update);
  return res;
}

/** Reset the try counters with the Monster's reaction (start of its Turn, start and end of a fight). */
export async function resetDefend(actor) {
  if (actor?.type !== "monster" || !actor.isOwner) return;
  if (flag(actor, "defTries") || flag(actor, "defExtra")) await actor.update({ [`flags.${SYSTEM_ID}.defTries`]: 0, [`flags.${SYSTEM_ID}.defExtra`]: 0 });
}
