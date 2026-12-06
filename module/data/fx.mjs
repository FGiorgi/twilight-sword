/**
 * Effect lines (system.fx on weapons, armor, gear, consumables, spells, feats): pure rules, no Foundry globals,
 * shared by the data models, the sheets and the unit tests.
 * A line: { when, kind, who, of, within, count, amount, element, on, status, spell, dur, durN, text }.
 */
import { FX_KINDS, FX_MOMENT, fxTriggers } from "../config.mjs";
import { parseTargets, edgeMatches } from "../dice/rules.mjs";

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** A fresh line for an item type: its first trigger; aimed at one enemy for hits and spell successes, else at yourself. */
export function newLine(type, system = {}) {
  const when = fxTriggers(type, system)[0] ?? "used";
  const kind = { weapon: "extraDamage", armor: "armor", spell: "damage" }[type]
    ?? (type === "feat" && system.mode !== "active" ? "maxHearts"
      : system.category === "ammunition" ? "extraDamage" : system.category === "scroll" ? "cast" : "heal");
  const atOthers = when === "hit" || when === "success";
  return { when, kind, who: atOthers ? "one" : "self", of: "enemies", within: "near", count: 2,
    amount: "", element: "none", on: "all", status: "poison", spell: "", dur: "rounds", durN: "", text: "" };
}

/** Is a line in force right now (passive lines only: while equipped / worn / always)? */
export function lineActive(item, line) {
  const s = item.system ?? {};
  if (line.when === "always") return item.type === "feat";
  if (line.when === "equipped") return ["weapon", "gear"].includes(item.type) && !!s.equipped;
  if (line.when === "worn") return item.type === "armor" && !!s.worn;
  return false;
}

/** Sum of passive +N lines: Max Hearts, Max Stamina, inventory slots, Armor, reactions. */
export function passiveBonuses(items) {
  const out = { hearts: 0, stamina: 0, slots: 0, armor: 0, reactions: 0 };
  const key = { maxHearts: "hearts", maxStamina: "stamina", slots: "slots", armor: "armor", reactions: "reactions" };
  for (const item of items) for (const line of item.system?.fx ?? []) {
    if (key[line.kind] && lineActive(item, line)) out[key[line.kind]] += num(line.amount);
  }
  return out;
}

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
