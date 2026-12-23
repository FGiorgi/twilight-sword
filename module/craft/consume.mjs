/**
 * Eating and drinking (core p. 74–76; approved mock-up mockups/forage-craft.html v3, 2026-12-14).
 * Using a consumable applies its "when used" lines to the user: Hearts, temporary Hearts, Stamina, statuses, and lasting
 * effects (Active Effects named after the item). Food and potions: only one lasting effect at a time, so a new one ends
 * the one before. Raw fruit and vegetables can be eaten for 1 Heart. Each use posts a card.
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import * as C from "./craft-math.mjs";
import { popup } from "../party/party.mjs";
import { cardHTML } from "../dice/card.mjs";
import { lineDuration, linePlan } from "../data/fx.mjs";
import { applyPlan } from "../monster/turn.mjs";
import { inTurn } from "../socket.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

async function rollOf(formula) {
  try { return (await new Roll(String(formula)).evaluate()).total; } catch { return Math.trunc(num(formula)); }
}

/** Effects from a food or potion (the one-at-a-time rule). */
const foodEffects = actor => actor.effects.filter(e => e.getFlag(SYSTEM_ID, "food"));
const isFood = item => item.type === "consumable" && ["food", "potion"].includes(item.system.category);

/** Which status each "remove one status" line takes: asks when there is more than one. null = cancelled. */
async function pickRemovals(actor, lines, event) {
  const out = new Map();
  for (const [i, line] of lines.entries()) {
    if (line.kind !== "removeStatus" || C.removesAll(line) || !C.SPECIAL_REMOVE.includes(line.status)) continue;
    const list = C.removableFor(line, actor.statuses ?? [], TWS.STATUS_KEYS);
    if (list.length <= 1) { out.set(i, list[0] ?? ""); continue; }
    const opts = list.map(s => `<option value="${s}">${esc(L(`TWS.Status.${s}`))}</option>`).join("");
    const pick = await popup({
      title: L("TWS.Use.removeQ"), icon: "fa-circle-minus", event,
      body: `<div class="tws-xp-what"><b>${esc(actor.name)}</b></div><label class="tws-rs-pick">${esc(L("TWS.FxKind.removeStatus"))}<select data-k-status>${opts}</select></label>`,
      go: () => L("TWS.Sheet.act.use"), read: pop => pop.querySelector("[data-k-status]")?.value ?? ""
    });
    if (pick === null) return null;
    out.set(i, pick);
  }
  return out;
}

/** Active Effect changes for a lasting line ([] = shown, nothing to compute: endure HOT/COLD). */
function changesFor(line) {
  const n = String(Math.trunc(num(line.amount)) || 1);
  switch (line.kind) {
    case "slots": return [{ key: "system.slotsBonus", type: "add", value: n }];
    case "maxHearts": return [{ key: "system.hearts.bonus", type: "add", value: n }];
    case "maxStamina": return [{ key: "system.stamina.bonus", type: "add", value: n }];
    case "armor": return [{ key: "system.armorBonus", type: "add", value: n }];
    case "reactions": return [{ key: "system.reactions.bonus", type: "add", value: n }];
    case "ability": return TWS.ABILITY_KEYS.includes(line.chosen) ? [{ key: `system.abilities.${line.chosen}.value`, type: "add", value: n }] : [];
    case "rollBonus": return [{ key: line.on || "all", type: "twsBonus", value: line.dur === "nextRoll" ? `${n} once` : n }];
    case "weaponDamage": return [{ key: "all", type: "twsDamage", value: n }];
    case "resist": return [{ key: line.element || "none", type: "twsResist", value: "1" }];
    case "immune": return [{ key: line.element || "none", type: "twsImmune", value: "1" }];
    default: return [];
  }
}

/**
 * Apply an item's "when used" lines to the actor. Returns the card rows, or null when cancelled.
 * @param {Actor} actor
 * @param {object[]} lines
 * @param {{name:string, img:string, uuid?:string, food:boolean, event?:Event}} src
 */
export async function applyUseLines(actor, lines, src) {
  const picks = await pickRemovals(actor, lines, src.event);
  if (!picks) return null;
  const rows = [];
  // one food or potion effect at a time (p. 74): a new lasting one ends the one before
  if (src.food && C.startsLasting(lines)) {
    const old = foodEffects(actor);
    if (old.length) {
      rows.push({ t: "ended", names: [...new Set(old.map(e => e.name))] });
      await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id));
    }
  }
  const groups = new Map();   // lasting lines with the same duration share one effect
  for (const [i, line] of lines.entries()) {
    switch (line.kind) {
      case "heal": {
        const amt = /^(max|all|tutt)/i.test(String(line.amount).trim()) ? "max" : await rollOf(line.amount || "1");
        await inTurn(async () => {
          const { value, max } = actor.system.hearts ?? {}, to = C.healTo(value, max, amt);
          await actor.update({ "system.hearts.value": to });
          rows.push({ t: "hearts", from: num(value), to, f: amt === "max" ? "" : String(line.amount).toUpperCase(), n: amt === "max" ? null : amt });
        });
        break;
      }
      case "tempHearts": {
        const n = await rollOf(line.amount || "1");
        await inTurn(async () => {
          const h = actor.system.hearts ?? {};
          if ("temp" in h) await actor.update({ "system.hearts.temp": num(h.temp) + n });
        });
        rows.push({ t: "temp", n });
        break;
      }
      case "stamina": {
        const n = await rollOf(line.amount || "1");
        await inTurn(async () => {
          const { value, max } = actor.system.stamina ?? {}, to = Math.max(num(value), Math.min(num(max), num(value) + n));
          await actor.update({ "system.stamina.value": to });
          rows.push({ t: "stamina", from: num(value), to });
        });
        break;
      }
      case "removeStatus": {
        const list = C.removesAll(line) ? C.removableFor(line, actor.statuses ?? [], TWS.STATUS_KEYS)
          : picks.has(i) ? [picks.get(i)].filter(Boolean) : C.removableFor(line, actor.statuses ?? [], TWS.STATUS_KEYS);
        for (const s of list) { await actor.toggleStatusEffect(s, { active: false }); rows.push({ t: "removed", s }); }
        break;
      }
      case "giveStatus": case "adv": case "dis": {
        let rounds = null;
        if (line.dur === "rounds" && /d/i.test(String(line.durN))) rounds = await rollOf(line.durN);
        await applyPlan(actor, linePlan(line, rounds), { origin: src.uuid ?? null, source: src.name, more: src.food && line.dur !== "nextRoll" ? { food: true } : null });
        rows.push(line.kind === "giveStatus" ? { t: "given", s: line.status } : { t: "lasting", line: { ...line, durN: rounds ?? line.durN } });
        break;
      }
      case "other": if (line.text) rows.push({ t: "text", text: line.text }); break;
      default: {
        if (!C.LASTING.has(line.kind)) { if (line.text) rows.push({ t: "text", text: line.text }); break; }
        let durN = line.durN;
        if (line.dur === "rounds" && /d/i.test(String(durN))) durN = String(await rollOf(durN));
        const key = line.dur === "nextRoll" ? `once|${i}` : `${line.dur}|${durN}`;
        const g = groups.get(key) ?? { dur: line.dur, durN, changes: [], labels: [] };
        g.changes.push(...changesFor(line));
        g.labels.push({ ...line, durN });
        groups.set(key, g);
        rows.push({ t: "lasting", line: { ...line, durN } });
      }
    }
  }
  for (const g of groups.values()) {
    const fl = { ...(src.food ? { food: true } : {}), ...(g.dur === "untilTime" ? { untilTime: true } : {}), ...(g.dur === "fight" ? { untilFightEnd: true } : {}) };
    // endure HOT / COLD for the weather (journey, 2026-12-16)
    const endure = { hot: 0, cold: 0 };
    for (const l of g.labels) if (l.kind === "hot" || l.kind === "cold") endure[l.kind] += Math.trunc(num(l.amount)) || 1;
    if (endure.hot || endure.cold) fl.endure = endure;
    const duration = lineDuration({ dur: g.dur, durN: g.durN });
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: src.name, img: src.img || "icons/svg/aura.svg", origin: src.uuid ?? null,
      description: g.labels.map(l => lastingText(l)).join("<br>"),
      ...(duration ? { duration } : {}), flags: { [SYSTEM_ID]: fl }, system: { changes: g.changes }
    }]);
  }
  return rows;
}

/** One lasting line as text in the user's language ("Endure COLD 2 · until time passes"). */
export function lastingText(line) {
  const F = (k, d) => game.i18n.format(k, d);
  const n = Math.trunc(num(line.amount)) || 1;
  const el = e => L(`TWS.Element.${e && e !== "none" ? e : "none"}`);
  let what;
  switch (line.kind) {
    case "slots": what = F("TWS.Use.l.slots", { n }); break;
    case "rollBonus": what = F("TWS.Use.l.rollBonus", { n }); break;
    case "adv": what = L("TWS.Use.l.adv"); break;
    case "dis": what = L("TWS.Use.l.dis"); break;
    case "weaponDamage": what = F("TWS.Use.l.damage", { n }); break;
    case "ability": what = F("TWS.Use.l.ability", { n, a: TWS.ABILITIES[line.chosen] ? L(TWS.ABILITIES[line.chosen].label) : "?" }); break;
    case "hot": what = F("TWS.Use.l.hot", { n }); break;
    case "cold": what = F("TWS.Use.l.cold", { n }); break;
    case "resist": what = F("TWS.Use.l.resist", { e: el(line.element) }); break;
    case "immune": what = F("TWS.Use.l.immune", { e: el(line.element) }); break;
    case "maxHearts": what = F("TWS.Use.l.maxHearts", { n }); break;
    case "maxStamina": what = F("TWS.Use.l.maxStamina", { n }); break;
    case "armor": what = F("TWS.Use.l.armor", { n }); break;
    case "reactions": what = F("TWS.Use.l.reactions", { n }); break;
    default: what = L(`TWS.FxKind.${line.kind}`);
  }
  const d = String(line.durN || "1").toUpperCase();
  const dur = line.dur === "rounds" ? F(d === "1" ? "TWS.Use.d.round1" : "TWS.Use.d.rounds", { n: d })
    : line.dur === "days" ? F(d === "1" ? "TWS.Use.d.day1" : "TWS.Use.d.days", { n: d })
    : line.dur === "untilTime" ? L("TWS.Use.d.untilTime") : line.dur === "fight" ? L("TWS.Use.d.fight") : "";
  return dur ? `${what} · ${dur}` : what;
}

/** One less of a stack (gone at 0). */
async function useOne(item) {
  const left = num(item.system.quantity) - 1;
  return left > 0 ? item.update({ "system.quantity": left }) : item.delete();
}

async function postUseCard(actor, extra) {
  const system = { kind: "consume", extra };
  return ChatMessage.create({ type: "roll", system, speaker: ChatMessage.getSpeaker({ actor }), content: cardHTML(system) });
}

/** Items being used now: the item goes only after the effects and pop-ups, so a second click is ignored until then. */
const using = new Set();
async function once(item, fn) {
  const key = item?.uuid;
  if (using.has(key)) return null;
  using.add(key);
  try { return await fn(); } finally { using.delete(key); }
}

/** Use a consumable (sheet icon). */
export const useConsumable = (actor, item, o) => once(item, () => consumeNow(actor, item, o));
async function consumeNow(actor, item, { event = null } = {}) {
  if (!actor?.isOwner || item?.type !== "consumable") return null;
  if (num(item.system.quantity) < 1) return ui.notifications.warn(game.i18n.format("TWS.Use.none", { name: item.name }));
  // a scroll (core p. 101): reading it casts its spells (no roll), then it is used up
  const { spellLines } = await import("../data/magic-item.mjs");
  const casts = spellLines(item);
  if (casts.length) {
    const { castFromItem } = await import("../dice/roll.mjs");
    let any = false;
    for (const [k, c] of casts.entries()) if (await castFromItem(actor, item, c.i, { gone: k === casts.length - 1 })) any = true;
    if (any) await useOne(item);
    return any;
  }
  const all = (item.system.fx ?? []).filter(l => l.when === "used");
  // damage ("Scroll of Sparks", user 2026-12-19): rolled on a card of its own, dealt by the GM to the targets
  const dmg = all.filter(l => l.kind === "damage" && String(l.amount ?? "").trim());
  const lines = all.filter(l => !dmg.includes(l));
  const food = isFood(item);
  const rows = lines.length || !dmg.length ? await applyUseLines(actor, lines, { name: item.name, img: item.img, uuid: item.uuid, food, event }) : [];
  if (!rows) return null;
  const name = item.name, img = item.img, cat = item.system.category;
  let msg = null;
  if (dmg.length) { const { itemDamage } = await import("../dice/roll.mjs"); msg = await itemDamage(actor, item, dmg); }
  await useOne(item);
  if (dmg.length && !lines.length) return msg;
  return postUseCard(actor, { action: "consume", title: name, img, icon: cat === "potion" ? "fa-flask" : "fa-utensils",
    sub: [cat === "potion" ? "TWS.Use.drinks" : cat === "food" ? "TWS.Use.eats" : "TWS.Sheet.act.use"], rows });
}

/** Eat a raw fruit or vegetable: 1 Heart (p. 76). */
export const eatRaw = (actor, item) => once(item, () => eatNow(actor, item));
async function eatNow(actor, item) {
  if (!actor?.isOwner || !C.canEatRaw(item)) return null;
  if (num(item.system.quantity) < 1) return ui.notifications.warn(game.i18n.format("TWS.Use.none", { name: item.name }));
  const h = actor.system.hearts ?? {};
  const to = C.healTo(h.value, h.max, 1);
  await actor.update({ "system.hearts.value": to });
  const name = item.name, img = item.img;
  await useOne(item);
  return postUseCard(actor, { action: "eat", title: "TWS.Use.eat", sub: [name], img, icon: "fa-apple-whole", rows: [{ t: "hearts", from: num(h.value), to }] });
}
