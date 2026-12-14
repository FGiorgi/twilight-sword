/**
 * Rests (core p. 57), the maths only: no Foundry calls, unit-tested.
 * Short Rest: once between Rests, 1D12 Hearts and 2 Stamina, or 2D12 Hearts, or 4 Stamina, or remove 1 status
 * (K.O. must be removed first); recharge 1 expended spell. Forage instead: uses up the Short Rest (p. 77).
 * Rest: all Hearts and Stamina, all spells, remove 1 status (K.O. first).
 */

export const SHORT_CHOICES = ["hs", "h2", "s4", "status", "forage"];

/** Dice to roll for a Short Rest choice (null = none). */
export const shortDice = choice => (choice === "hs" ? "1d12" : choice === "h2" ? "2d12" : null);

/** Statuses a rest can remove: the actor's statuses in the system's list, K.O. first; Defeated never. */
export function removable(statuses = [], keys = []) {
  const list = [...statuses].filter(s => keys.includes(s) && s !== "dead");
  return list.sort((a, b) => (b === "ko") - (a === "ko") || keys.indexOf(a) - keys.indexOf(b));
}

/** Choices still open: K.O. leaves only "remove a status". */
export const openChoices = ko => (ko ? ["status"] : SHORT_CHOICES);

const n = v => Math.trunc(Number(v) || 0);

/** One pool after adding `add` (capped at max; NPCs never below 0). */
export function pool(cur, max, add, { floor = null } = {}) {
  const from = n(cur), top = Math.max(0, n(max));
  let to = Math.min(top, from + n(add));
  if (to < from) to = from;                   // a rest never lowers a pool (already above max)
  if (floor !== null) to = Math.max(floor, to);
  return { from, to, add: to - from };
}

/**
 * What a Short Rest changes.
 * @param {object} a  { choice, hearts:{value,max}, stamina:{value,max}, rolled (dice total), featHearts, featStamina, npc }
 * @returns {{ hearts, stamina }} each { from, to, add } (add 0 = unchanged)
 */
export function shortPlan({ choice, hearts = {}, stamina = {}, rolled = 0, featHearts = 0, featStamina = 0, npc = false, koOne = false }) {
  const floor = npc ? 0 : null;
  if (choice === "forage") return { hearts: pool(hearts.value, hearts.max, 0, { floor }), stamina: pool(stamina.value, stamina.max, 0) };
  const h = (choice === "hs" || choice === "h2" ? n(rolled) : 0) + n(featHearts);
  const s = (choice === "hs" ? 2 : choice === "s4" ? 4 : 0) + n(featStamina);
  const hp = pool(hearts.value, hearts.max, h, { floor });
  // homebrew (user, 2026-12-14): removing K.O. with a Short Rest brings Hearts up to 1 (never lowers them)
  if (koOne && hp.to < 1) {
    hp.to = 1;
    hp.add = hp.to - hp.from;
    hp.koOne = true;
  }
  return { hearts: hp, stamina: pool(stamina.value, stamina.max, s) };
}

/** What a Rest changes: both pools to max. */
export function restPlan({ hearts = {}, stamina = {} }) {
  const full = p => { const from = n(p.value), to = Math.max(from, n(p.max)); return { from, to, add: to - from }; };
  return { hearts: full(hearts), stamina: full(stamina) };
}

/** Item uses a rest refills: Short Rest → "per Short Rest"; Rest → per Rest, Short Rest or day. */
export const REFILL = { short: ["shortRest", "round"], rest: ["rest", "shortRest", "day", "round"] };
export function usesToRefill(items = [], kind = "short") {
  const per = REFILL[kind] ?? [];
  return items.filter(i => {
    const u = i?.system?.uses;
    return u && per.includes(u.per) && n(u.max) > 0 && n(u.value) < n(u.max);
  });
}

/** Hearts / Stamina that "On Short Rest" lines add (amount strings, dice allowed): { hearts: [..], stamina: [..] } with source names. */
export function shortRestLines(items = []) {
  const out = { hearts: [], stamina: [] };
  for (const i of items) {
    for (const l of i?.system?.fx ?? []) {
      if (l?.when !== "shortRest") continue;
      const amount = String(l.amount ?? "").trim();
      if (!amount) continue;
      if (l.kind === "heal") out.hearts.push({ name: i.name, amount });
      if (l.kind === "stamina") out.stamina.push({ name: i.name, amount });
    }
  }
  return out;
}
