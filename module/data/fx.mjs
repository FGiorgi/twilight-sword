/**
 * Effect lines (system.fx on weapons, armor, gear, consumables, spells, feats): pure rules, no Foundry globals,
 * shared by the data models, the sheets and the unit tests.
 * A line: { when, kind, who, of, within, count, amount, element, on, status, spell, dur, durN, text }.
 */
import { FX_KINDS, FX_MOMENT, fxTriggers } from "../config.mjs";
import { parseTargets, edgeMatches } from "../dice/rules.mjs";
import { LASTING } from "../craft/craft-math.mjs";

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** A fresh line for an item type: its first trigger; aimed at one enemy for hits and spell successes, else at yourself. */
export function newLine(type, system = {}) {
  // Monster actions (batch E): a status on the target for 1 round
  if (type === "action") return { when: "used", kind: "giveStatus", who: "one", of: "enemies", within: "near", count: 2,
    amount: "", element: "none", on: "all", status: "prone", spell: "", dur: "rounds", durN: "1", text: "" };
  // travel table rows: a roll for everyone (2026-12-18)
  if (type === "travel") return { when: "rolled", kind: "check", chosen: "vit", status: "", status2: "", dmg: "", armor: false, text: "" };
  const when = fxTriggers(type, system)[0] ?? "used";
  const kind = { weapon: "extraDamage", armor: "armor", spell: "damage" }[type]
    ?? (type === "feat" && system.mode !== "active" ? "maxHearts"
      : system.category === "ammunition" ? "extraDamage" : system.category === "scroll" ? "cast" : "heal");
  const atOthers = when === "hit" || when === "success";
  return { when, kind, who: atOthers ? "one" : "self", of: "enemies", within: "near", count: 2,
    amount: "", element: "none", on: "all", status: "poison", spell: "", dur: "rounds", durN: "", text: "" };
}

/** Category of the worn armor among plain items (highest value), or null. */
export function wornCategory(items = []) {
  const worn = items.filter(i => i.type === "armor" && i.system?.worn).sort((a, b) => num(b.system.value) - num(a.system.value));
  return worn[0]?.system?.category ?? null;
}

/** Does a line's condition hold (phase 0.4)? ctx.armor = worn armor category or null. */
export function condHolds(line, ctx = {}) {
  const a = ctx.armor ?? null;
  if (line.cond === "noMediumHeavy") return a !== "medium" && a !== "heavy";
  if (line.cond === "mediumHeavy") return a === "medium" || a === "heavy";
  if (line.cond === "clothingOnly") return !a || a === "clothing";
  return true;
}

/** Is a line in force right now (passive lines only: while equipped / worn / always)? */
export function lineActive(item, line, ctx = {}) {
  const s = item.system ?? {};
  if (item.broken) return false; // a broken weapon or shield counts for nothing (user, 2026-12-10)
  if (line.alt && !line.picked) return false;   // an alternative not chosen (phase 0.4)
  if (!condHolds(line, ctx)) return false;
  if (item.type === "feat" && s.lost) return false;           // a Monster feat lost to a body part or a threshold
  if (line.when === "always") return item.type === "feat";
  if (line.when === "applied") return item.type === "feat" && !!s.applied;   // after a threshold / body part
  if (line.when === "until") return item.type === "feat" && !s.applied;      // until then
  if (line.when === "equipped") return ["weapon", "gear"].includes(item.type) && !!s.equipped;
  if (line.when === "worn") return item.type === "armor" && !!s.worn;
  return false;
}

/** Sum of passive +N lines: Max Hearts, Max Stamina, inventory slots, Armor, reactions. */
export function passiveBonuses(items) {
  const out = { hearts: 0, stamina: 0, slots: 0, armor: 0, reactions: 0 };
  const key = { maxHearts: "hearts", maxStamina: "stamina", slots: "slots", armor: "armor", reactions: "reactions" };
  const ctx = { armor: wornCategory(items) };
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (key[line.kind] && lineActive(item, line, ctx)) out[key[line.kind]] += num(line.amount);
  }
  return out;
}

/* ---------------------------------------- phase 0.4: feat automation */

/** Rule switches in force (FX_RULES keys). */
export function activeRules(items) {
  const out = new Set(), ctx = { armor: wornCategory(items) };
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (line.kind === "rule" && line.rule && lineActive(item, line, ctx)) out.add(line.rule);
  }
  return out;
}

/** Plain facts about a weapon for weapon lines. */
export function weaponFacts(w) {
  const s = w?.system ?? {};
  const traits = new Set(s.traits ?? []);
  if (traits.has("versatile") && s.twoHands) traits.add("twoHanded"); // counts as two-handed (core p. 62)
  return { category: s.category ?? "", traits, family: s.family ?? "", ranged: s.category === "ranged" || traits.has("thrown") };
}

/** Does a weapon line's filter match the weapon? Several keys = any; "" or "any" = every weapon. */
export function weaponMatches(line, w) {
  const f = weaponFacts(w);
  const keys = String(line.weapon ?? "").split(/[\s,]+/).filter(Boolean);
  if (!keys.length) return true;
  return keys.some(k => {
    switch (k) {
      case "any": return true;
      case "melee": return f.category === "melee";
      case "ranged": return f.ranged;
      case "finesse": case "small": case "heavy": return f.traits.has(k);
      case "meleeOneHanded": return f.category === "melee" && !f.traits.has("twoHanded");
      case "twoHanded": return f.traits.has("twoHanded");
      case "shield": return f.category === "shield";
      case "family": return !!line.chosen && f.family === line.chosen;
      default: return false;
    }
  });
}

/**
 * What weapon lines do to an attack with a weapon: damage bonuses (card mods), critical on this roll or lower,
 * critical damage multiplier. mode "vsThis" = a Monster's feats about attacks against it.
 * @returns {{dmg:{value:number,label:string}[], critOn:number, critMult:number}}
 */
export function weaponLines(items, weapon, mode = "self") {
  const out = { dmg: [], critOn: 1, critMult: 2 };
  if (!weapon) return out;
  const ctx = { armor: wornCategory(items) };
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (!["weaponDamage", "critRange", "critMult"].includes(line.kind) || !lineActive(item, line, ctx) || whose(line) !== mode) continue;
    if (!weaponMatches(line, weapon)) continue;
    const v = Math.trunc(num(line.amount));
    if (line.kind === "weaponDamage" && v) out.dmg.push({ value: v, label: item.name });
    if (line.kind === "critRange" && v > out.critOn) out.critOn = Math.min(11, v);
    if (line.kind === "critMult" && v > out.critMult) out.critMult = v;
  }
  return out;
}

/* ---------------------------------------- phase 0.4 batch 2: card buttons */

const isWeaponOk = i => i?.type === "weapon" && !!i.system?.equipped && i.system?.durability?.value !== 0; // 0 = broken
const cardLines = (items, acts) => {
  const out = [];
  for (const item of items) {
    if (item.type !== "feat") continue;
    for (const line of item.system?.fx ?? []) if (line.kind === "cardBtn" && acts.includes(line.act)) out.push({ item, line });
  }
  return out;
};
/** Why a feat can't be used now ("" = it can): uses left, Stamina for its cost. */
export function featBlock(item, line, stamina = 0) {
  const u = item.system?.uses ?? {};
  if (num(u.max) > 0 && num(u.value) < 1) return u.per === "round" ? "usedRound" : "usedRest";
  if (num(line.amount) > stamina) return "noStamina";
  return "";
}

/**
 * The feat buttons a roll card offers its owner. card: { kind: "attack"|"check"|"spell", action, outcome, weapon (item),
 * damage (number), vsMonster (bool), took (bool), from (the feat that made this card, if any) }; used: ids of feats already used from this card.
 * @returns {{id:string, item:object, line:object, act:string, weapon?:object, block:string}[]}
 */
export function cardButtons(items, card, { used = [], stamina = 0 } = {}) {
  const out = [];
  const hit = card.outcome === "success" || card.outcome === "critical";
  const failed = card.outcome === "failure" || card.outcome === "fumble";
  const weapons = items.filter(isWeaponOk);
  for (const { item, line } of cardLines(items, ["secondAttack", "counter", "reroll", "double", "avoid"])) {
    if (used.includes(item.id)) continue;
    const block = featBlock(item, line, stamina);
    // one button per weapon name: two identical weapons (two Old Claws) are the same choice
    const named = new Set();
    const add = (weapon = null) => {
      if (weapon) { const n = String(weapon.name ?? "").toLowerCase(); if (named.has(n)) return; named.add(n); }
      out.push({ id: weapon ? `${item.id}.${weapon.id}` : item.id, item, line, act: line.act, weapon, block });
    };
    switch (line.act) {
      case "secondAttack": {
        // never from a second attack or an attack back (no chains)
        if (card.kind !== "attack" || card.action !== "attack" || !card.weapon || card.from) break;
        if (line.need === "hit" && !hit) break;
        if (!weaponMatches(line, card.weapon)) break;
        const how = line.opts || "same";
        if (how === "same") add(card.weapon);
        else for (const w of weapons) {
          if (w.id === card.weapon.id) continue;
          if (how === "small" ? w.system.category === "melee" && weaponFacts(w).traits.has("small") : w.system.category === "shield") add(w);
        }
        break;
      }
      case "counter":
        if (card.kind === "check" && ["dodge", "parry"].includes(card.action) && card.vsMonster && hit)
          for (const w of weapons) if (w.system.category !== "shield" || weapons.length === 1) add(w);
        break;
      case "reroll":
        if (!failed) break;
        if ((line.opts || "check") === "spell" ? card.kind === "spell" : card.kind === "check") add();
        break;
      case "double":
        if (card.kind === "spell" && hit && card.damage > 0 && !card.took) add();
        break;
      case "avoid":
        if (card.kind === "check" && card.action === "parry" && card.vsMonster && failed && !card.took) add();
        break;
    }
  }
  return out;
}

/** Dodge / Parry without a reaction on a Monster card: [{item, line, how, block}]. */
export function freeDefenses(items, { stamina = 0, canDodge = true, canParry = true } = {}) {
  const shield = items.some(i => isWeaponOk(i) && i.system.category === "shield");
  const out = [];
  for (const { item, line } of cardLines(items, ["freeParry", "freeDodge"])) {
    const how = line.act === "freeParry" ? "parry" : "dodge";
    if ((how === "parry" && !canParry) || (how === "dodge" && !canDodge)) continue;
    if (String(line.weapon).split(/\s+/).includes("shield") && !shield) continue;
    out.push({ item, line, how, block: featBlock(item, line, stamina) });
  }
  return out;
}

/** Hearts a creature recovers at the start of its Turn. */
export function regenAmount(items) {
  let n = 0;
  for (const item of items) for (const line of item.system?.fx ?? []) if (line.kind === "regen" && lineActive(item, line)) n += num(line.amount);
  return n;
}

/** Does a line still wait for a choice? (Alternatives are checked per group: altPending.) */
export function lineNeedsChoice(line) {
  if (line.kind === "ability" || line.kind === "learn") return !line.chosen;
  if (["weaponDamage", "critRange", "critMult"].includes(line.kind) && String(line.weapon ?? "").split(/\s+/).includes("family")) return !line.chosen;
  return false;
}

/** Alternative groups with nothing picked. */
export function altPending(fx = []) {
  const groups = new Map();
  for (const l of fx) if (l.alt) groups.set(l.alt, (groups.get(l.alt) ?? false) || !!l.picked);
  return [...groups].filter(([, picked]) => !picked).map(([g]) => g);
}

/** Does a feat wait for a choice? */
export const needsChoice = (fx = []) => fx.some(lineNeedsChoice) || altPending(fx).length > 0;

/** Whose rolls a passive line changes ("self" unless a feat line says Champions against it). */
export const whose = line => (line?.whose === "vsThis" ? "vsThis" : "self");

/**
 * Advantage / Disadvantage from passive lines, in the same shape as Active Effect edges (module/data/effects.mjs).
 * mode "self": the owner's own rolls; "vsThis": Champions' rolls against the owner (Monster feats).
 */
export function lineEdges(items, mode = "self") {
  const out = [];
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (!["adv", "dis"].includes(line.kind) || !lineActive(item, line) || whose(line) !== mode) continue;
    const targets = parseTargets(line.on || "all");
    if (targets.length) out.push({ type: line.kind, targets, label: item.name, once: false, uuid: item.uuid ?? null });
  }
  return out;
}

/**
 * Flat roll bonuses (+1 / −1) from passive "roll bonus" lines that apply to a roll, as card modifiers { value, label }.
 * @param {object[]} items
 * @param {{ability?:string, action?:string, ranged?:boolean}} roll
 * @param {"self"|"vsThis"} [mode]
 */
export function lineMods(items, roll, mode = "self") {
  const out = [];
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (line.kind !== "rollBonus" || !lineActive(item, line) || whose(line) !== mode) continue;
    const v = Math.trunc(num(line.amount));
    if (v && edgeMatches(parseTargets(line.on || "all"), roll)) out.push({ value: v, label: item.name });
  }
  return out;
}

/** Passive element lines in force: { weak: Set, resist: Set } ("none" = every element). */
export function elementLines(items) {
  const weak = new Set(), resist = new Set();
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (!["weak", "resist"].includes(line.kind) || !lineActive(item, line)) continue;
    (line.kind === "weak" ? weak : resist).add(line.element || "none");
  }
  return { weak, resist };
}

/** The amount of the first line of one of `kinds` (optionally only for a trigger), e.g. a spell's damage on success. */
export function firstAmount(fx = [], kinds = [], when = null) {
  const line = fx.find(l => kinds.includes(l.kind) && (!when || l.when === when) && String(l.amount ?? "").trim());
  return line ? String(line.amount).trim() : "";
}

/** Does the item have something to do when used? */
export const hasUseLines = (fx = []) => fx.some(l => l.when === "used");

/** Old free-text spell durations → { dur, durN }. Unknown text → null (kept in the description). */
export function parseDuration(text) {
  const t = String(text ?? "").trim().toLowerCase();
  if (!t) return { dur: "instant", durN: "" };
  if (/^(instant|istantane)/.test(t)) return { dur: "instant", durN: "" };
  if (/until time|finch[eé] passa/.test(t)) return { dur: "untilTime", durN: "" };
  if (/(end of|fine dell?o?) .*(fight|combat|scontro|combattimento)/.test(t)) return { dur: "fight", durN: "" };
  let m = t.match(/^(\d+d\d+|\d+)\s*(rounds?|round|turni?)$/);
  if (m) return { dur: "rounds", durN: m[1].toUpperCase() };
  m = t.match(/^(\d+)?\s*(days?|giorn[oi])$/);
  if (m) return { dur: "days", durN: m[1] ?? "1" };
  return null;
}

/**
 * Old item data (before effect lines, 2026-12-05) → effect lines. Runs only when the source has no `fx` yet, so a
 * partial update (which never carries the old keys) is never touched, and an item saved once is never migrated again.
 * Returns the extra description text, if some old value could not be turned into a line.
 */
export function migrateToFx(type, src) {
  if (!src || typeof src !== "object" || "fx" in src) return src;
  const has = k => k in src;
  const oldKeys = { consumable: ["dice", "effect"], gear: ["dice", "apply"], feat: ["bonuses"], spell: ["damage", "duration"] }[type];
  if (!oldKeys || !oldKeys.some(has)) return src;
  const fx = [], extra = [];
  const line = o => fx.push({ ...newLine(type, src), ...o });
  if (type === "consumable") {
    const dice = String(src.dice ?? "").trim(), text = String(src.effect ?? "").trim();
    if (dice) line({ kind: /stamina/i.test(text) ? "stamina" : "heal", amount: dice, who: "self" });
    if (text) line({ kind: "other", text, who: "self" });
  } else if (type === "gear") {
    const text = [src.dice, src.apply].map(v => String(v ?? "").trim()).filter(Boolean).join(" ");
    if (text) line({ when: "used", kind: "other", text, who: "self" });
  } else if (type === "feat") {
    const b = src.bonuses ?? {};
    for (const [k, kind] of [["hearts", "maxHearts"], ["stamina", "maxStamina"], ["slots", "slots"]]) {
      if (num(b[k])) line({ when: "always", kind, amount: String(num(b[k])) });
    }
  } else if (type === "spell") {
    const dmg = String(src.damage ?? "").trim();
    if (dmg) line({ when: "success", kind: "damage", amount: dmg, who: "one", of: "enemies", within: "near" });
    if (typeof src.duration === "string") {
      const d = parseDuration(src.duration);
      if (d) { src.dur = d.dur; src.durN = d.durN; }
      else extra.push(src.duration.trim());
    }
  }
  for (const k of oldKeys) delete src[k];
  if (type === "spell" && "duration" in src) delete src.duration;
  src.fx = fx;
  if (extra.length) src.description = `${src.description ?? ""}<p>${extra.map(e => e.replace(/[<>&]/g, "")).join(" ")}</p>`;
  return src;
}

/** Lasting kinds after a moment need a duration; passive lines last as long as they are equipped/worn/always. */
export const needsDuration = line => !!FX_KINDS[line.kind]?.last && FX_MOMENT.includes(line.when);
export const needsTarget = line => FX_MOMENT.includes(line.when);

/* ---------------------------------------- effects the GM applies from a Monster action card (batch E, 2026-12-10) */

/** The kinds a Monster action can carry; "other" is shown as text only. */
export const ACTION_FX_KINDS = ["giveStatus", "removeStatus", "adv", "dis", "heal", "stamina", "other"];

/**
 * Foundry duration for a line, or null (no end): rounds = number or dice, already rolled into `rounds`.
 * "fight" has no Foundry duration: the effect carries a flag and goes when the fight ends.
 */
export function lineDuration(line, rounds = null) {
  if (line.dur === "rounds") {
    const n = Math.max(1, Math.trunc(num(rounds ?? line.durN) || 1));
    return { value: n, units: "rounds", expiry: "roundStart" };
  }
  if (line.dur === "days") return { value: Math.max(1, Math.trunc(num(line.durN) || 1)), units: "days" };
  return null;
}

/**
 * What applying a line does, as a plan (no Foundry calls):
 * { type: "status", status, duration, fight } · { type: "unstatus", status } · { type: "edge", change, key, once, duration, fight }
 * · { type: "heal" | "stamina", amount } · null (nothing automatic).
 */
export function linePlan(line, rounds = null) {
  if (!line) return null;
  const fight = line.dur === "fight";
  const time = line.dur === "untilTime";   // ended by a Rest (batch H)
  const duration = lineDuration(line, rounds);
  switch (line.kind) {
    case "giveStatus": return line.status ? { type: "status", status: line.status, duration, fight, ...(time ? { time } : {}) } : null;
    case "removeStatus": return line.status ? { type: "unstatus", status: line.status } : null;
    case "adv": case "dis":
      return { type: "edge", change: line.kind === "adv" ? "twsAdvantage" : "twsDisadvantage", key: line.on || "all",
        once: line.dur === "nextRoll", duration, fight, ...(time ? { time } : {}) };
    case "heal": case "stamina": return { type: line.kind, amount: String(line.amount ?? "").trim() || "1" };
    default: return null;
  }
}

/**
 * A spell's effects that a card can apply on a success (user, 2026-12-19): heal, Stamina, give/remove a status,
 * Advantage/Disadvantage. Damage has its own Deal damage; repairs have the Blacksmith lines.
 */
export const spellEffectLines = fx => (fx ?? []).filter(l => l.when === "success" && SPELL_APPLY.has(l.kind));
/** What Apply effects can do: what a potion does when used (craft/consume.mjs applyUseLines). */
const SPELL_APPLY = new Set(["heal", "tempHearts", "stamina", "removeStatus", ...LASTING]);

/** The dice of a spell's heal on a success ("2d8"), or "" (rolled on the card, then applied as rolled). */
export const spellHealDice = fx => String((fx ?? []).find(l => l.kind === "heal" && l.when === "success" && /d/i.test(String(l.amount)))?.amount ?? "");

/** Does a line apply to the Monster itself (who = Yourself) rather than its targets? */
export const lineOnSelf = line => line?.who === "self";

/** A spell of category `has` fits a "learn <want>" choice: common spells count as both arcane and blessings (core p. 98). */
export const spellFits = (has, want) => !want || want === "any" || has === want || has === "common";
