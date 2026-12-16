/**
 * Journey rules without Foundry (core p. 109 countdowns, p. 126–131 travel, weather, camp). Approved mock-up
 * mockups/journey.html v2 (2026-12-16).
 */

/** Travel die sizes (smaller with DESPAIR, p. 141). */
export const TRAVEL_DICE = [12, 10, 8, 6, 4];
/** Countdown and thunder dice, largest first; both stop at D4. */
export const DIE_CHAIN = [20, 12, 10, 8, 6, 4];
export const WEATHER = ["", "hot", "cold", "storm"];
export const MAX_LEVEL = { "": 0, hot: 2, cold: 2, storm: 4 };
export const CAMP_ACTS = ["cast", "cook", "forage", "arrows", "scout", "watch", "work"];

const int = v => Math.trunc(Number(v) || 0);

/** The next smaller die in the chain (D4 stays D4). */
export function smaller(die) {
  const i = DIE_CHAIN.indexOf(int(die));
  if (i < 0) return 4;
  return DIE_CHAIN[Math.min(DIE_CHAIN.length - 1, i + 1)];
}

/** A weather level kept inside what its type allows. */
export function clampLevel(type, level) {
  const max = MAX_LEVEL[type] ?? 0;
  if (!max) return 0;
  return Math.max(1, Math.min(max, int(level) || 1));
}

/** Travel rolls in a day: 2, or 1 with a guide (p. 126). */
export const rollsPerDay = hasGuide => (hasGuide ? 1 : 2);

/** The level a Champion feels: weather minus their endure (p. 129). STORM can't be endured. */
export function feltLevel(type, level, endure = {}) {
  if (type !== "hot" && type !== "cold") return type === "storm" ? int(level) : 0;
  return Math.max(0, int(level) - int(endure[type]));
}

/**
 * Endure HOT / COLD from a Champion's sources (p. 129: they stack).
 * @param {{hot?:number, cold?:number}[]} sources  worn armor, feat lines, food and potion effects
 * @param {string} kin  pengu: always COLD 1; toluna: always HOT 1 (unless a kin feat already gives it)
 * @param {{hot:boolean, cold:boolean}} kinFeat  a kin feat already carries that line
 */
export function endureOf(sources = [], kin = "", kinFeat = { hot: false, cold: false }) {
  const out = { hot: 0, cold: 0 };
  for (const s of sources) { out.hot += Math.max(0, int(s?.hot)); out.cold += Math.max(0, int(s?.cold)); }
  if (kin === "pengu" && !kinFeat.cold) out.cold += 1;
  if (kin === "toluna" && !kinFeat.hot) out.hot += 1;
  return out;
}

/** Thunder rolls a Round: STORM 2 → 1, 3 → 2, 4 → 3 (p. 128). */
export const thunderRolls = level => Math.max(0, int(level) - 1);

/**
 * Make the Round's thunder rolls. On a 1 lightning strikes and the die starts again at D20; otherwise the die gets
 * smaller (p. 128). rand(d) returns 1..d.
 * @returns {{rolls:{die:number, n:number, hit:boolean}[], die:number}}  die = the one to use next Round
 */
export function thunder(level, die, rand) {
  const rolls = [];
  let d = DIE_CHAIN.includes(int(die)) ? int(die) : 20;
  for (let k = 0; k < thunderRolls(level); k++) {
    const n = rand(d);
    const hit = n === 1;
    rolls.push({ die: d, n, hit });
    d = hit ? 20 : smaller(d);
  }
  return { rolls, die: d };
}

/** Pick a random target among those lightning can hit (null = it strikes Near). */
export function pickTarget(ids = [], rand) {
  if (!ids.length) return null;
  return ids[Math.max(0, Math.min(ids.length - 1, rand(ids.length) - 1))];
}

/**
 * End of session for one countdown (p. 109): worked on → the die gets smaller first; 3 or less = done; otherwise the
 * next session rolls a smaller die. rand(d) returns 1..d.
 * @returns {{rolled:number, from:number, n:number, done:boolean, next:number}}
 */
export function countdown(cd, rand) {
  const from = DIE_CHAIN.includes(int(cd?.die)) ? int(cd.die) : 20;
  const rolled = cd?.worked ? smaller(from) : from;
  const n = rand(rolled);
  const done = n <= 3;
  return { from, rolled, n, done, next: done ? rolled : smaller(rolled) };
}

/** Camp requirements met → rest kind (p. 131): 3 = Rest, 2 = Short Rest, else none. */
export function campRest(req = {}) {
  const n = ["safety", "shelter", "food"].filter(k => req[k]).length;
  return { n, kind: n === 3 ? "rest" : n === 2 ? "short" : "" };
}

/** The day after a Camp or an Inn: next day, no rolls yet, one day less to go. */
export function nextDay(j = {}) {
  return { day: Math.max(1, int(j.day)) + 1, roll: 0, left: Math.max(0, int(j.left) - 1) };
}

/** The travel row for a roll on a table's rows ({range:[lo,hi], text}). */
export function rowFor(rows = [], n) {
  return rows.find(r => Array.isArray(r.range) && n >= r.range[0] && n <= r.range[1]) ?? null;
}
