/**
 * Weather on a Champion (journey, 2026-12-16): the weather of their Party, minus their endure (core p. 128–129).
 * Light on imports: the roll engine and the feat buttons ask it whether Stamina can be used.
 */
import { SYSTEM_ID } from "../config.mjs";
import { lineActive } from "../data/fx.mjs";
import * as J from "./journey-math.mjs";

const num = v => Math.trunc(Number(v) || 0);

/** The parties this actor belongs to. */
export function partiesOf(actor) {
  const uuid = actor?.uuid;
  if (!uuid || !game.actors) return [];
  return game.actors.filter(a => a.type === "party" && a.system.members?.has?.(uuid));
}

/** World setting "Journey automation" (v4): off → no GM panel and no weather anywhere. */
export function journeyOn() {
  try { return game.settings.get(SYSTEM_ID, "journeyOn") !== false; } catch { return true; }
}

/** The weather around an actor: the first of its parties with weather set. */
export function weatherOf(actor) {
  if (!journeyOn()) return { type: "", level: 0, party: null };
  for (const p of partiesOf(actor)) {
    const w = p.system.journey?.weather;
    if (w?.type) return { type: w.type, level: J.clampLevel(w.type, w.level), party: p };
  }
  return { type: "", level: 0, party: null };
}

/** Endure HOT / COLD: worn armor, active feat and item lines (a kin feat's too), food and potion effects. */
export function endureOf(actor) {
  return J.endureOf(endureSources(actor));
}

/** Where a Champion's endure comes from: [{ name, hot, cold }] (sheet tooltip, 2026-12-19). */
export function endureSources(actor) {
  if (!actor) return [];
  const sources = [];
  for (const item of actor.items ?? []) {
    const s = item.system ?? {};
    if (item.type === "armor" && s.worn) sources.push({ name: item.name, hot: num(s.endure?.hot), cold: num(s.endure?.cold) });
    const plain = { type: item.type, system: s, broken: false };
    for (const line of s.fx ?? []) {
      if (line.kind !== "hot" && line.kind !== "cold") continue;
      if (!lineActive(plain, line)) continue;
      sources.push({ name: item.name, [line.kind]: num(line.amount) || 1 });
    }
  }
  for (const e of actor.effects ?? []) {
    if (e.disabled) continue;
    const en = e.getFlag?.(SYSTEM_ID, "endure");
    if (en) sources.push({ name: e.name, hot: num(en.hot), cold: num(en.cold) });
  }
  return sources;
}

/** What a Champion feels now: { type, level (after endure), raw, party }. */
export function feltWeather(actor) {
  const w = weatherOf(actor);
  if (!w.type || actor?.type !== "champion") return { type: "", level: 0, raw: 0, party: w.party };
  return { type: w.type, level: J.feltLevel(w.type, w.level, endureOf(actor)), raw: w.level, party: w.party };
}

/** HOT 1+ felt: no Stamina until shelter (p. 129). */
export const staminaBlocked = actor => { const f = feltWeather(actor); return f.type === "hot" && f.level >= 1; };

/** COLD 2 felt while frozen: no Hearts back until Freeze ends (p. 129). */
export const heartsBlocked = actor => { const f = feltWeather(actor); return f.type === "cold" && f.level >= 2 && !!actor.statuses?.has("freeze"); };

/** Stamina this actor may spend right now (0 under HOT). */
export const spendableStamina = actor => (staminaBlocked(actor) ? 0 : num(actor?.system?.stamina?.value));

/**
 * Guard (preUpdateActor, the updating client): under HOT a Champion's Stamina can't go down, under COLD 2 while
 * frozen their Hearts can't go up. The rest of the update goes through.
 */
export function guardUpdate(actor, changes, options) {
  try {
    if (actor?.type !== "champion" || options?.twsWeatherOk) return;
    const st = foundry.utils.getProperty(changes, "system.stamina.value");
    if (st !== undefined && Number(st) < num(actor.system.stamina?.value) && staminaBlocked(actor)) {
      foundry.utils.setProperty(changes, "system.stamina.value", num(actor.system.stamina?.value));
      ui.notifications?.warn(game.i18n.format("TWS.Journey.noStamina", { name: actor.name }));
    }
    const h = foundry.utils.getProperty(changes, "system.hearts.value");
    if (h !== undefined && Number(h) > num(actor.system.hearts?.value) && heartsBlocked(actor)) {
      foundry.utils.setProperty(changes, "system.hearts.value", num(actor.system.hearts?.value));
      ui.notifications?.warn(game.i18n.format("TWS.Journey.noHearts", { name: actor.name }));
    }
  } catch (err) { console.error(`${SYSTEM_ID} | weather guard`, err); }
}
