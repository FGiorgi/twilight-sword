/**
 * Rolls for Twilight Sword: checks, attacks, spells, Dodge/Parry, Initiative.
 * Click = roll straight away; Shift-click = roll pop-up (approved mock-up v5). Every roll posts a `roll` ChatMessage whose
 * card is re-drawn for each viewer (their language, look and light/dark) from `message.system` (see card.mjs).
 */
import { SYSTEM_ID } from "../config.mjs";
import * as R from "./rules.mjs";
import { RollPopup } from "../apps/roll-popup.mjs";
import { cardHTML } from "./card.mjs";
import { collectEdges, consumeOnce, effectMods, effectDamage } from "../data/effects.mjs";
import { ammoOf } from "../sheets/item-view.mjs";
import { isBroken } from "../data/durability.mjs";
import { lineEdges, lineMods, weaponLines, spellEffectLines, spellHealDice } from "../data/fx.mjs";
import { vsLines } from "../monster/turn.mjs";
import { spendableStamina } from "../journey/weather.mjs";
import { onGMInTurn } from "../socket.mjs";

const plainItems = actor => (actor?.items?.contents ?? []).map(i => ({ type: i.type, name: i.name, uuid: i.uuid, system: i.system, broken: isBroken(i) }));

const L = k => game.i18n.localize(k);

/**
 * @typedef {object} RollSpec
 * @property {"check"|"attack"|"spell"|"initiative"} kind    message kind
 * @property {"check"|"attack"|"dodge"|"parry"|"cast"|"unarmed"} action
 * @property {string} ability          ability key
 * @property {string} title            card/pop-up title (item names never translated)
 * @property {string[]} sub            subtitle parts (i18n keys or plain text)
 * @property {string} [icon]           Font Awesome class for the card header
 * @property {Item} [item]
 * @property {{value:number,label:string}[]} [mods]   sheet modifiers (Accurate…)
 * @property {string[]} [adv]          extra Advantage sources for this action
 * @property {string[]} [dis]          extra Disadvantage sources for this action
 * @property {{formula:string, elemental?:string, element?:string}} [damage]
 * @property {boolean} [ranged]
 */

/** Sources of an ability + the action, de-duplicated. */
function gatherSources(actor, spec) {
  const ab = actor.system.abilities?.[spec.ability] ?? {};
  const act = R.actionSources(spec.action === "unarmed" ? "attack" : spec.action, actor.statuses ?? new Set());
  const fx = R.effectSources(actor.system.edges ?? collectEdges(actor), { ability: spec.ability, action: spec.action, ranged: !!spec.ranged });
  return {
    adv: R.uniq([...(ab.advSources ?? []), ...act.adv, ...fx.adv, ...(spec.adv ?? [])]),
    dis: R.uniq([...(ab.disSources ?? []), ...act.dis, ...fx.dis, ...(spec.dis ?? [])]),
    once: fx.once
  };
}

/**
 * Roll for an actor. Returns the ChatMessage, or null if cancelled.
 * @param {Actor} actor
 * @param {RollSpec} spec
 * @param {object} [o]
 * @param {boolean} [o.dialog]   open the roll pop-up first
 * @param {Event} [o.event]      the click (places the pop-up)
 * @param {number} [o.mod]       extra modifier
 * @param {number} [o.edge]      -1 Disadvantage, 1 Advantage, 0 none (chosen by the player)
 * @param {boolean} [o.spendStamina]
 */
export async function rollFor(actor, spec, o = {}) {
  if (!actor) return null;
  // attacks on a targeted Monster: its feats' lines against Champions (batch D, 2026-12-06)
  if (spec.kind === "attack") {
    for (const t of game.user.targets ?? []) {
      // a Hostile NPC counts as a Monster (core p. 117)
      if (!(t.actor?.type === "monster" || (t.actor?.type === "npc" && t.actor.system.disposition === "hostile"))) continue;
      const vs = vsLines(t.actor, { ability: spec.ability, action: spec.action, ranged: !!spec.ranged });
      spec = { ...spec, adv: [...(spec.adv ?? []), ...vs.adv], dis: [...(spec.dis ?? []), ...vs.dis], mods: [...(spec.mods ?? []), ...vs.mods] };
      // its feats about weapons used against it ("heavy weapons deal +2 damage", phase 0.4)
      if (spec.item && spec.damage?.formula) {
        const wl = weaponLines(plainItems(t.actor), spec.item, "vsThis");
        if (wl.dmg.length) spec = { ...spec, damage: { ...spec.damage, bonus: [...(spec.damage.bonus ?? []), ...wl.dmg] } };
      }
    }
  }
  // the roller's own passive bonus lines (+1 to dodge, +1 to parry in this armor…; phase 0.4)
  const own = lineMods(plainItems(actor), { ability: spec.ability, action: spec.action, ranged: !!spec.ranged });
  if (own.length) spec = { ...spec, mods: [...(spec.mods ?? []), ...own] };
  // bonuses from effects (food and potions: "+1 to your next roll", "+1 damage until time passes"; 2026-12-14)
  const eff = effectMods(actor, { ability: spec.ability, action: spec.action, ranged: !!spec.ranged });
  if (eff.mods.length) spec = { ...spec, mods: [...(spec.mods ?? []), ...eff.mods] };
  const effDmg = spec.kind === "attack" && spec.damage?.formula ? effectDamage(actor) : [];
  if (effDmg.length) spec = { ...spec, damage: { ...spec.damage, bonus: [...(spec.damage.bonus ?? []), ...effDmg] } };
  const sources = gatherSources(actor, spec);
  const base = Number(actor.system.abilities?.[spec.ability]?.value) || 0;
  const sheetMod = (spec.mods ?? []).reduce((t, m) => t + m.value, 0);
  // under HOT a Champion can't use Stamina (journey, core p. 129)
  const stamina = spendableStamina(actor);

  let opts = { mod: Number(o.mod) || 0, edge: Number(o.edge) || 0, spendStamina: !!o.spendStamina };
  if (o.dialog) {
    // ribbon: "Longsword · attack", "Strength · check" (mock-up v5)
    const kindLabel = spec.sub?.[0] && game.i18n.has(spec.sub[0]) ? game.i18n.localize(spec.sub[0]).toLocaleLowerCase(game.i18n.lang) : "";
    const name = game.i18n.has(spec.title) ? game.i18n.localize(spec.title) : spec.title;
    const title = kindLabel ? `${name} · ${kindLabel}` : name;
    opts = await RollPopup.prompt({ actor, title, base, sheetMod, mods: spec.mods ?? [], sources, stamina, event: o.event });
    if (!opts) return null;
  }

  // the player's choices become sources too (they never stack: any of both = Neutral)
  const adv = [...sources.adv], dis = [...sources.dis];
  if (opts.edge > 0) adv.push("TWS.Card.chosen");
  if (opts.edge < 0) dis.push("TWS.Card.chosen");
  if (opts.spendStamina) {
    if (stamina < 1) { ui.notifications.warn("TWS.Roll.noStamina", { localize: true }); return null; }
    await actor.update({ "system.stamina.value": stamina - 1 });
    adv.push("TWS.Card.spentStamina");
  }

  const mods = [...(spec.mods ?? [])];
  if (opts.mod) mods.push({ value: opts.mod, label: "TWS.Card.modifier" });
  const modifier = R.capMod(mods.reduce((t, m) => t + m.value, 0));
  const target = base + modifier;
  const edge = R.resolveEdge(adv, dis);

  const roll = await new Roll(R.formulaFor(edge)).evaluate();
  const kept = roll.total;
  const ko = actor.statuses?.has("ko") ?? false;
  const outcome = R.outcomeOf(kept, target, { ko, critOn: spec.critOn ?? 1 });
  const dice = roll.dice[0]?.results.map(r => ({ v: r.result, kept: r.active !== false && !r.discarded })) ?? [];

  // damage after a hit (attacks and spells); critical hits double attacks only
  const rolls = [roll];
  let damage = { total: 0, formula: "", element: "", doubled: false }, damageParts = [];
  if (spec.damage?.formula && R.isSuccess(outcome)) {
    const main = await new Roll(spec.damage.formula).evaluate();
    rolls.push(main);
    damageParts.push({ formula: spec.damage.formula, total: main.total });
    let total = main.total;
    if (spec.damage.elemental) {
      const el = await new Roll(spec.damage.elemental).evaluate();
      rolls.push(el);
      damageParts.push({ formula: spec.damage.elemental, total: el.total, element: spec.damage.element ?? "" });
      total += el.total;
    }
    // flat bonuses from feats (phase 0.4): "+1 damage with ranged weapons", Monster "heavy weapons deal +2"
    for (const b of spec.damage.bonus ?? []) {
      damageParts.push({ formula: (b.value > 0 ? "+" : "") + b.value, total: b.value, label: b.label });
      total += b.value;
    }
    total = Math.max(0, total);
    const mult = R.damageMultiplier(outcome, spec.kind, spec.critMult);
    damage = { total: total * mult, formula: damageParts.map(p => p.formula).join(" + "), element: spec.damage.element ?? "", doubled: mult > 1 };
  }

  // a healing spell's Hearts, rolled once on a success; Apply effects gives them as rolled (user, 2026-12-19)
  const heal = spec.heal && R.isSuccess(outcome) ? await rollHeal(spec.heal) : null;
  if (heal) rolls.push(heal.roll);

  // effects marked "once" are used up by the roll they applied to
  if (sources.once?.length || eff.once.length) await consumeOnce([...(sources.once ?? []), ...eff.once]);

  const targets = spec.kind === "attack" || spec.kind === "spell" ? [...game.user.targets] : [];
  const system = {
    kind: spec.kind, ability: spec.ability, itemUuid: spec.item?.uuid ?? "",
    target, modifier, edge, advSources: adv, disSources: dis, result: kept, outcome, damage,
    targets: targets.map(t => t.document.uuid),
    extra: {
      action: spec.action, title: spec.title, sub: spec.sub ?? [], icon: spec.icon ?? "", img: spec.img ?? "",
      dice, mods, damageParts, ko, cancelled: adv.length > 0 && dis.length > 0,
      targetNames: targets.map(t => t.name), dmgSpec: spec.damage ?? null, critMult: spec.critMult ?? 2,
      // attacks once Initiative is rolled can't be sneak attacks (core p. 43; user, 2026-12-18)
      ...(spec.kind === "attack" && inFight(actor) ? { inFight: true } : {}), ...(heal ? { heal: heal.view } : {}), ...(spec.extra ?? {})
    }
  };
  return postCard(actor, system, rolls);
}

/** Roll a heal's dice: { roll, view: { formula, total, dice } }. */
async function rollHeal(formula) {
  const roll = await new Roll(String(formula)).evaluate();
  return { roll, view: { formula: String(formula).toUpperCase(), total: roll.total, dice: roll.dice.flatMap(d => d.results.map(r => r.result)) } };
}

/** Roll the damage of a spec for an outcome: { damage, damageParts, rolls }. */
async function rollDamage(dmg, outcome, kind, critMult = 2) {
  const rolls = [], damageParts = [];
  const main = await new Roll(dmg.formula).evaluate();
  rolls.push(main);
  damageParts.push({ formula: dmg.formula, total: main.total });
  let total = main.total;
  if (dmg.elemental) {
    const el = await new Roll(dmg.elemental).evaluate();
    rolls.push(el);
    damageParts.push({ formula: dmg.elemental, total: el.total, element: dmg.element ?? "" });
    total += el.total;
  }
  for (const b of dmg.bonus ?? []) { damageParts.push({ formula: (b.value > 0 ? "+" : "") + b.value, total: b.value, label: b.label }); total += b.value; }
  total = Math.max(0, total);
  const mult = R.damageMultiplier(outcome, kind, critMult);
  return { rolls, damageParts, damage: { total: total * mult, formula: damageParts.map(p => p.formula).join(" + "), element: dmg.element ?? "", doubled: mult > 1 } };
}

/**
 * Use BOON on a roll card (core p. 34): the roll becomes a critical success. Damage already rolled (a hit) is doubled,
 * not rolled again (user, 2026-12-04); a miss or fumble had no damage, so it is rolled once as a critical.
 * a spell stays ready (as on a natural 1), the Champion's BOON goes to 0. The same card is updated.
 */
export async function useBoon(message, { last = false } = {}) {
  const { canUseBoon, canUseLastHope, speakerActor } = await import("./card.mjs");
  if (!(last ? canUseLastHope(message) : canUseBoon(message))) return ui.notifications.warn("TWS.Boon.cantUse", { localize: true });
  const actor = speakerActor(message);
  const s = message.system, x = s.extra ?? {};
  const update = { "system.outcome": "critical", "system.extra.boon": true };
  // Last HOPE (core p. 35): sacrifice 1D4 HOPE (shared, may go below 0) to gain and use a BOON at once
  if (last) {
    const lost = await new Roll("1d4").evaluate();
    try { game.dice3d?.showForRoll?.(lost, game.user, true); } catch {}
    update["system.extra.lastHope"] = lost.total;
    const { asGM } = await import("../socket.mjs");
    await asGM("lastHope", { actorUuid: actor.uuid, n: lost.total });
  }
  const dmg = x.dmgSpec ?? (s.damage?.formula ? { formula: s.damage.formula } : null);
  const rolled = !!s.damage?.formula && Number(s.damage.total) > 0;
  if (rolled && !s.damage.doubled) {
    update["system.damage.total"] = Number(s.damage.total) * R.damageMultiplier("critical", s.kind, x.critMult);
    update["system.damage.doubled"] = R.damageMultiplier("critical", s.kind, x.critMult) > 1;
  } else if (!rolled && dmg?.formula) {
    const r = await rollDamage(dmg, "critical", s.kind, x.critMult);
    update["system.damage"] = r.damage;
    update["system.extra.damageParts"] = r.damageParts;
    // keep the new damage dice on the message, for the card's roll details
    update.rolls = [...(message.rolls ?? []), ...r.rolls].map(x => (typeof x.toJSON === "function" ? x.toJSON() : x));
    try { game.dice3d?.showForRoll?.(r.rolls[0], game.user, true); } catch {}
    foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice }, false);
  }
  if (x.defeat?.ko && !x.defeat.saved) update["system.extra.defeat.ko"] = false;
  await message.update(update);
  if (!last) await actor.update({ "system.boon.value": 0 });
  if (x.defeat?.ko && !x.defeat.saved && actor.statuses?.has("ko")) await actor.toggleStatusEffect("ko", { active: false });
  if (s.kind === "spell") {
    const item = s.itemUuid ? await fromUuid(s.itemUuid) : null;
    if (x.paidExpended) await actor.update({ "system.stamina.value": (Number(actor.system.stamina?.value) || 0) + 1 });
    else if (item?.system?.expended) await item.update({ "system.expended": false });
  }
  return message;
}

/**
 * Hit hard (core p. 72): after a successful weapon attack, roll the damage again (keep the new result; a critical stays
 * doubled) and the weapon tests durability. Once per attack, before any damage is dealt.
 */
export async function hitHard(message) {
  const s = message.system, x = s.extra ?? {};
  if (s.kind !== "attack" || x.action !== "attack" || x.hard || !["success", "critical"].includes(s.outcome)) return null;
  if ((x.took ?? []).length || (x.mdef ?? []).length) return null;
  const item = s.itemUuid ? await fromUuid(s.itemUuid) : null;
  if (!item || !(game.user.isGM || item.isOwner) || !message.isOwner) return null;
  const dmg = x.dmgSpec ?? (s.damage?.formula ? { formula: s.damage.formula } : null);
  if (!dmg?.formula) return null;
  const r = await rollDamage(dmg, s.outcome, s.kind, x.critMult);
  try { game.dice3d?.showForRoll?.(r.rolls[0], game.user, true); } catch {}
  foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice }, false);
  await message.update({
    "system.damage": r.damage, "system.extra.damageParts": r.damageParts, "system.extra.hard": { from: Number(s.damage.total) || 0, to: r.damage.total },
    rolls: [...(message.rolls ?? []), ...r.rolls].map(z => (typeof z.toJSON === "function" ? z.toJSON() : z))
  });
  // the weapon gets damaged: its durability test (the card then says "worn to N" / "broken")
  const had = item.system.durability?.value;
  const out = await testDurability(item.parent, item);
  let dura = null;
  if (had == null && typeof out === "number") dura = { after: out, broken: false };
  else if (out?.system?.extra?.action === "durability") dura = { after: out.system.extra.after, broken: !!out.system.extra.broken };
  if (dura) await message.update({ "system.extra.dura": dura });
  return message;
}

/** Has this actor's Initiative been rolled in a fight (any combat with its combatant and an Initiative)? */
export function inFight(actor) {
  try {
    return (game.combats ?? []).some(c => c.combatants.some(cb => cb.initiative != null && (cb.actor === actor || (cb.actorId && cb.actorId === actor?.id))));
  } catch { return false; }
}

/** Create the chat message (content = card in the roller's language, re-drawn per viewer on render). */
export async function postCard(actor, system, rolls = []) {
  const msg = {
    type: "roll", system, rolls,
    speaker: ChatMessage.getSpeaker({ actor }),
    content: cardHTML(system),
    sound: rolls.length ? CONFIG.sounds.dice : null
  };
  ChatMessage.applyMode(msg);
  return ChatMessage.create(msg);
}

/* ------------------------------------------------------------------ what the sheet calls */

const abbr = k => `TWS.Ability.${k}.abbr`; // key: each viewer reads it in their own language
const ABILITY_ICON = { str: "fa-hand-fist", agl: "fa-feather", vit: "fa-heart-pulse", per: "fa-eye", wil: "fa-brain", kno: "fa-book-open", cha: "fa-comments", ste: "fa-user-ninja" };

/** Ability check, Dodge (AGL) or Parry (STR). */
export function rollCheck(actor, ability, { reason = "", vs = null, extra = null, sub = null, ...o } = {}) {
  const action = ["dodge", "parry"].includes(reason) ? reason : "check";
  const spec = action === "check"
    ? { kind: "check", action, ability, title: `TWS.Ability.${ability}.long`, sub: ["TWS.Card.check"], icon: ABILITY_ICON[ability] }
    : { kind: "check", action, ability, title: `TWS.Sheet.${action}`, sub: ["TWS.Card.check", abbr(ability)], icon: action === "dodge" ? "fa-person-running" : "fa-shield-halved" };
  // against a Monster action: its "against it" lines, and "vs Bite" on the card
  // Defeat (batch I): the Will card carries its defeat lines
  if (extra) spec.extra = extra;
  if (sub) spec.sub = [...spec.sub, ...sub];
  if (vs) Object.assign(spec, { adv: vs.adv ?? [], dis: vs.dis ?? [], mods: vs.mods ?? [], sub: [...spec.sub, ...(vs.name ? [{ k: "TWS.Card.vsAction", d: { name: vs.name } }] : [])] });
  return rollFor(actor, spec, o);
}

/**
 * Weapon attack. A weapon that uses ammunition (user, 2026-12-04) must be equipped and have its chosen ammunition
 * (Gear, category Ammunition, any carried kind) with at least 1 left; each attack uses 1.
 */
export async function rollAttack(actor, item, o = {}) {
  // a broken weapon or shield can't be used (user, 2026-12-10)
  if (isBroken(item)) return ui.notifications.warn(game.i18n.format("TWS.Roll.broken", { name: item.name }));
  const w = R.weaponAttack(item);
  const s = item.system;
  let ammo = null;
  if (s.ammo?.uses) {
    if (!s.equipped) return ui.notifications.warn(game.i18n.format("TWS.Ammo.notEquipped", { weapon: item.name }));
    ammo = ammoOf(item);
    if (!ammo) return ui.notifications.warn(game.i18n.format("TWS.Ammo.notChosen", { weapon: item.name }));
    if ((Number(ammo.system.quantity) || 0) < 1) return ui.notifications.warn(game.i18n.format("TWS.Ammo.empty", { weapon: item.name, ammo: ammo.name }));
  }
  const sub = ["TWS.Card.attack", `TWS.WeaponCategory.${s.category}`, abbr(w.ability)];
  // the attacker's feats about this weapon (phase 0.4): +damage, critical on a 2, triple critical damage
  const wl = weaponLines(plainItems(actor), item);
  const msg = await rollFor(actor, {
    kind: "attack", action: "attack", ability: w.ability, item, title: item.name, sub,
    img: item.img, icon: "fa-khanda", mods: w.mods, ranged: w.ranged, critOn: wl.critOn, critMult: wl.critMult,
    damage: { formula: w.damage, elemental: w.elemental, element: w.element, bonus: [...w.extraDamage, ...wl.dmg] },
    ...(o.from ? { extra: { from: o.from } } : {})
  }, o);
  if (msg && ammo) await ammo.update({ "system.quantity": Math.max(0, (Number(ammo.system.quantity) || 0) - 1) });
  return msg;
}

/** Unarmed attack: STR, 1D2 (1D4 with STR 8+). */
export function rollUnarmed(actor, o = {}) {
  const str = Number(actor.system.abilities?.str?.value) || 0;
  return rollFor(actor, {
    kind: "attack", action: "unarmed", ability: "str", title: "TWS.Sheet.unarmed", sub: ["TWS.Card.attack", abbr("str")],
    icon: "fa-hand-fist", damage: { formula: R.unarmedDamage(str) }
  }, o);
}

/**
 * Cast a spell (p. 90–91): no casting under Silence or in armor other than clothing. An expended spell costs 1 Stamina;
 * a 1 keeps the spell ready (and gives the Stamina back if it was paid). An expended spell asks first (pop-up): pay,
 * cast without spending Stamina, or cancel (user, 2026-12-04).
 */
export async function castSpell(actor, item, o = {}) {
  const s = item.system;
  if (actor.statuses?.has("silence")) return ui.notifications.warn("TWS.Roll.silenced", { localize: true });
  // only clothing allows casting; feats may allow light or medium armor too (phase 0.4)
  const rules = actor.system.rules ?? new Set();
  const castOk = new Set(["clothing", ...(rules.has("castLight") || rules.has("castMedium") ? ["light"] : []), ...(rules.has("castMedium") ? ["medium"] : [])]);
  const armor = actor.items.find(i => i.type === "armor" && i.system.worn && !castOk.has(i.system.category));
  if (armor) return ui.notifications.warn(game.i18n.format("TWS.Roll.armorNoCast", { armor: armor.name }));
  const wasExpended = !!s.expended;
  let pay = false;
  if (wasExpended) {
    const { askExpended } = await import("../apps/expended-popup.mjs");
    const answer = await askExpended({ actor, item, event: o.event });
    if (!answer) return null;
    pay = !answer.free;
    if (pay && (Number(actor.system.stamina?.value) || 0) < 1) return ui.notifications.warn("TWS.Roll.expendedNoStamina", { localize: true });
  }

  // pay for an expended spell before rolling (separate from spending Stamina for Advantage)
  if (pay) await actor.update({ "system.stamina.value": actor.system.stamina.value - 1 });
  // a spell with no roll just happens (phase 0.4): its card, then it is expended
  if (!s.ability) {
    const sub = ["TWS.Card.cast", `TWS.SpellCategory.${s.category}`];
    const { spellSmith } = await import("../party/smith.mjs");
    const smith = spellSmith(actor, item);
    const system = { kind: "use", itemUuid: item.uuid, extra: { action: "use", title: item.name, sub, img: item.img, icon: "fa-wand-sparkles",
      description: s.effect ? `<p>${foundry.utils.escapeHTML(s.effect)}</p>` : (s.description ?? ""), paidExpended: pay, ...(smith ? { smith } : {}) } };
    const msg = await postCard(actor, system);
    if (msg && !wasExpended) await item.update({ "system.expended": true });
    return msg;
  }
  const { spellSmith } = await import("../party/smith.mjs");
  const smith = spellSmith(actor, item);
  const msg = await rollFor(actor, spellSpec(actor, item, { paidExpended: pay, ...(smith ? { smith } : {}) }), o);
  if (!msg) {
    if (pay) await actor.update({ "system.stamina.value": actor.system.stamina.value + 1 });
    return null;
  }
  const crit = msg.system.outcome === "critical";
  if (crit && pay) await actor.update({ "system.stamina.value": actor.system.stamina.value + 1 });
  if (!crit && !wasExpended) await item.update({ "system.expended": true });
  return msg;
}

/** The roll spec of a spell. "Reroll all 1s on spell damage" (rule spellOnes, phase 0.4 batch 2). */
function spellSpec(actor, item, extra = {}) {
  const s = item.system;
  const ones = actor.system.rules?.has?.("spellOnes");
  const formula = s.damageFormula ? (ones ? R.rerollOnes(s.damageFormula) : s.damageFormula) : "";
  // the spell's effects travel with the card, so Apply effects works whatever happens to the item (user, 2026-12-19)
  const sfx = spellEffectLines(s.fx);
  return {
    kind: "spell", action: "cast", ability: s.ability, item, title: item.name,
    sub: ["TWS.Card.cast", `TWS.SpellCategory.${s.category}`, abbr(s.ability)], img: item.img, icon: "fa-wand-sparkles",
    damage: formula ? { formula } : null, heal: spellHealDice(s.fx) || null,
    extra: { ...(s.noArmor ? { noArmor: true } : {}), ...(sfx.length ? { sfx } : {}), ...extra }
  };
}

/**
 * Cast a spell from a magic item or a scroll (core p. 101; mock-up magic-items v1.2): no roll, no Stamina, never the
 * Champion's own copy (not Expended), armor doesn't stop it. Damage is rolled as on a success. A weapon/gear line is
 * spent until a Rest; a scroll is used up (the caller takes one away). Returns the message.
 */
export async function castFromItem(actor, item, index, { gone = false } = {}) {
  const { canCastLine } = await import("../data/magic-item.mjs");
  const line = item?.system.fx?.[index];
  if (!actor || !line || !canCastLine(item, line, actor.uuid)) return null;
  if (actor.statuses?.has("silence")) return ui.notifications.warn("TWS.Roll.silenced", { localize: true });
  const { lineSpell } = await import("../data/item-spell.mjs");
  const spell = await lineSpell(item, index);   // the item's own copy (user, 2026-12-19)
  if (spell?.type !== "spell") return ui.notifications.warn("TWS.Magic.noSpell", { localize: true });
  const spec = spellSpec(actor, spell);
  let rolls = [], damageParts = [], damage = { total: 0, formula: "", element: "", doubled: false };
  if (spec.damage?.formula) ({ rolls, damageParts, damage } = await rollDamage(spec.damage, "success", "spell"));
  // a healing spell: its Hearts are rolled too, as on a success (mock-up magic-items v1.2)
  let heal = null;
  if (spec.heal) { const h = await rollHeal(spec.heal); rolls.push(h.roll); heal = h.view; }
  const { spellSmith } = await import("../party/smith.mjs");
  const smith = spellSmith(actor, spell);
  const targets = [...game.user.targets];
  const s = spell.system;
  const system = {
    kind: "spell", ability: s.ability || "", itemUuid: item.uuid, outcome: "success", damage, targets: targets.map(t => t.document.uuid),
    extra: { action: "cast", title: spell.name, sub: ["TWS.Card.cast", `TWS.SpellCategory.${s.category}`], icon: "fa-wand-sparkles", img: spell.img,
      noRoll: true, fromItem: { name: item.name, type: item.type, gone }, spellUuid: spell.uuid, ...(heal ? { heal } : {}),
      description: s.effect ? `<p>${foundry.utils.escapeHTML(s.effect)}</p>` : (s.description ?? ""),
      damageParts, targetNames: targets.map(t => t.name), dmgSpec: spec.damage ?? null, ...(s.noArmor ? { noArmor: true } : {}), ...(smith ? { smith } : {}),
      ...(spec.extra?.sfx ? { sfx: spec.extra.sfx } : {}) }
  };
  const msg = await postCard(actor, system, rolls);
  if (msg && item.type !== "consumable") {
    const fx = foundry.utils.deepClone(item._source.system.fx ?? []);
    if (fx[index]) { fx[index].spent = true; await item.update({ "system.fx": fx }); }
  }
  return msg;
}

/**
 * A consumable's damage lines ("Scroll of Sparks", user 2026-12-19): no roll to hit; the damage is rolled on a card like
 * a spell's, and the GM deals it to the targets. Ignores Armor when a line says so (noArmor on the item is not a field).
 */
export async function itemDamage(actor, item, lines) {
  const first = lines[0];
  const formula = lines.map(l => String(l.amount).trim()).join(" + ");
  const el = first.element && first.element !== "none" ? first.element : "";
  const dmg = { formula, ...(el ? { element: el } : {}) };
  const { rolls, damageParts, damage } = await rollDamage(dmg, "success", "spell");
  const targets = [...game.user.targets];
  const system = {
    kind: "spell", ability: "", itemUuid: item.uuid, outcome: "success", damage, targets: targets.map(t => t.document.uuid),
    extra: { action: "use", title: item.name, sub: ["TWS.Sheet.act.use"], icon: "fa-burst", img: item.img, noRoll: true,
      fromItem: { name: item.name, type: item.type, gone: true },
      description: item.system.description ?? "", damageParts, targetNames: targets.map(t => t.name), dmgSpec: dmg }
  };
  return postCard(actor, system, rolls);
}

/** Roll a failed spell again (a feat's reroll, phase 0.4 batch 2): no new cost; a 1 keeps it ready. */
export async function recastSpell(actor, item, { from = null } = {}) {
  if (!item || item.type !== "spell" || !item.system.ability) return null;
  const msg = await rollFor(actor, spellSpec(actor, item, { paidExpended: false, ...(from ? { from } : {}) }));
  if (msg?.system.outcome === "critical" && item.system.expended) await item.update({ "system.expended": false });
  return msg;
}

/** Feats and gear: post the description (no roll in 0.1). */
export async function postItem(actor, item) {
  const sub = [`TYPES.Item.${item.type}`];
  const system = { kind: item.type === "feat" ? "feat" : "use", itemUuid: item.uuid,
    extra: { action: "use", title: item.name, sub, img: item.img, icon: item.type === "feat" ? "fa-medal" : "fa-toolbox",
      description: item.system.description ?? "" } };
  return postCard(actor, system);
}

/**
 * Initiative (p. 42): a D12, lowest acts first, Champions win ties. Updates the actor's combatant in the active combat.
 * Lines and effects aimed at Initiative apply (e.g. "−1 to initiative rolls", batch D 2026-12-06): a bonus is added to the
 * result as written; Advantage keeps the lower die.
 */
export async function rollInitiative(actor, { combatant = null, noCombat = false } = {}) {
  const items = plainItems(actor);
  const roll0 = { action: "initiative" };
  const edges = actor.system.edges ?? [...collectEdges(actor), ...lineEdges(items)];
  const adv = [], dis = [];
  for (const e of edges) if (R.edgeMatches(e.targets, roll0)) (e.type === "adv" ? adv : dis).push(e.label);
  const mods = lineMods(items, roll0);
  const modifier = R.capMod(mods.reduce((t, m) => t + m.value, 0));
  const edge = R.resolveEdge(adv, dis);
  const roll = await new Roll(R.formulaFor(edge)).evaluate();
  const total = roll.total + modifier;
  const dice = roll.dice[0]?.results.map(r => ({ v: r.result, kept: r.active !== false && !r.discarded })) ?? [{ v: roll.total, kept: true }];
  if (!noCombat) combatant ??= game.combat?.combatants.find(c => c.actor?.id === actor.id) ?? null;
  if (combatant) await combatant.update({ initiative: total });
  const system = { kind: "initiative", result: total, modifier, edge, advSources: R.uniq(adv), disSources: R.uniq(dis), extra: { action: "initiative", title: "TWS.Sheet.initiative",
    sub: [...(combatant?.name && combatant.name !== actor.name ? [combatant.name] : [])], icon: "fa-hourglass-half", dice, mods,
    cancelled: adv.length > 0 && dis.length > 0 } };
  return postCard(actor, system, [roll]);
}

/**
 * Roll a weapon's starting durability (p. 73) for a weapon that has none. With `source` (during creation) it only fills
 * the data; otherwise it updates the item. `post` shows the roll in chat.
 */
export async function determineDurability(item, { source = false, post = false } = {}) {
  const roll = await new Roll("1d12").evaluate();
  const t = item.system.traits;
  const D = item.system.durability ?? {};
  const small = !!t?.has?.("small"), old = !!D.old, loot = !!D.loot, shop = !!D.shop, heavy = !!t?.has?.("heavy"), shield = item.system.category === "shield";
  const res = R.durabilityStart(roll.total, { small, old, loot, heavy, shield, shop });
  const data = { "system.durability.value": res.value, "system.durability.max": res.value };
  if (source) item.updateSource(data); else await item.update(data);
  if (post) {
    const why = [small && "small", old && "old", loot && "loot", heavy && "heavy", shield && "shield", shop && "shop"].filter(Boolean).map(k => game.i18n.localize(`TWS.DuraWhy.${k}`));
    const flavor = game.i18n.format("TWS.DuraWhy.flavor", { name: foundry.utils.escapeHTML(item.name), value: res.value })
      + (why.length ? ` (${why.join(", ")})` : "");
    await roll.toMessage({ flavor, speaker: ChatMessage.getSpeaker({ actor: item.parent }) });
  }
  return res.value;
}

/** Durability test for a weapon (optional rule, p. 73). */
export async function testDurability(actor, item) {
  if (item.system.durability?.value == null) return determineDurability(item, { post: true });
  const before = Number(item.system.durability?.value) || 0;
  if (before <= 0) return ui.notifications.info("TWS.Sheet.broken", { localize: true });
  const roll = await new Roll("1d12").evaluate();
  const res = R.durabilityResult(roll.total, before);
  await item.update({ "system.durability.value": res.value });
  const system = { kind: "check", itemUuid: item.uuid, target: before, result: roll.total, outcome: res.broken ? "failure" : "success",
    extra: { action: "durability", title: item.name, sub: ["TWS.Card.durability"], img: item.img, icon: "fa-hammer",
      dice: [{ v: roll.total, kept: true }], broken: res.broken, after: res.value } };
  return postCard(actor, system, [roll]);
}

export const ROLLS = { rollFor, rollCheck, rollAttack, rollUnarmed, castSpell, postItem, rollInitiative, testDurability, SYSTEM_ID };

/** GM: Last HOPE was used (core p. 35, 139): mark this Session, lower the shared HOPE of the Champion and their party. */
onGMInTurn("lastHope", async ({ actorUuid, n }) => {
  const { sessionKey } = await import("./card.mjs");
  await game.settings.set(SYSTEM_ID, "lastHope", sessionKey());
  const actor = actorUuid ? await fromUuid(actorUuid) : null;
  if (!actor) return;
  const { membersOf } = await import("../party/party.mjs");
  const champs = new Map([[actor.uuid, actor]]);
  for (const party of game.actors.filter(a => a.type === "party")) {
    const members = membersOf(party);
    if (!members.some(m => m.uuid === actor.uuid)) continue;
    for (const m of members) if (m.type === "champion") champs.set(m.uuid, m);
  }
  const lose = Math.max(0, Number(n) || 0);
  for (const c of champs.values()) await c.update({ "system.hope.value": (Number(c.system.hope?.value) || 0) - lose });
});
