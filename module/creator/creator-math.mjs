/**
 * Champion creator rules (core p. 10 and 18; system.md §11.38). Pure, tested.
 * Abilities: give the scores 5, 6, 6, 7, 7, 8, 8, 9, or share 56 points (each 5–9, one 9 at most).
 */

export const ABIL_KEYS = ["str", "agl", "vit", "per", "wil", "kno", "cha", "ste"];
export const SET_POOL = [5, 6, 6, 7, 7, 8, 8, 9];
export const POINTS = 56, PT_MIN = 5, PT_MAX = 9;
export const PAGES = ["who", "kin", "abil", "way", "gear", "done"];

/* ---------------------------------------------------------------- set scores */

/** assign = { <ability>: poolIndex } → { <ability>: score | null } */
export function setScores(assign = {}) {
  return Object.fromEntries(ABIL_KEYS.map(k => [k, Number.isInteger(assign[k]) ? SET_POOL[assign[k]] ?? null : null]));
}
/** Pool indexes not yet given to an ability. */
export const freePool = (assign = {}) => SET_POOL.map((v, i) => i).filter(i => !Object.values(assign).includes(i));
/** Put pool score `i` on ability `k` (a score already there goes back to the pool). */
export function assignScore(assign = {}, k, i) {
  const out = { ...assign };
  for (const [a, j] of Object.entries(out)) if (j === i) delete out[a];
  if (Number.isInteger(i)) out[k] = i; else delete out[k];
  return out;
}
/** The first free pool index with this score (chips show equal scores; any of them will do). */
export const freeIndexOf = (assign, v) => freePool(assign).find(i => SET_POOL[i] === v);
export const setMissing = (assign = {}) => ABIL_KEYS.filter(k => !Number.isInteger(assign[k])).length;

/* ---------------------------------------------------------------- points */

export const defaultPoints = () => Object.fromEntries(ABIL_KEYS.map(k => [k, 7]));
export const pointsLeft = (pts = {}) => POINTS - ABIL_KEYS.reduce((t, k) => t + (Number(pts[k]) || 0), 0);
/** Can ability k go up / down by one? */
export function canStep(pts = {}, k, d) {
  const v = (Number(pts[k]) || 0) + d;
  if (v < PT_MIN || v > PT_MAX) return false;
  if (d > 0 && pointsLeft(pts) <= 0) return false;
  if (d > 0 && v === PT_MAX && ABIL_KEYS.some(a => a !== k && Number(pts[a]) === PT_MAX)) return false;
  return true;
}
export const pointsOk = (pts = {}) => pointsLeft(pts) === 0 && ABIL_KEYS.every(k => pts[k] >= PT_MIN && pts[k] <= PT_MAX)
  && ABIL_KEYS.filter(k => pts[k] === PT_MAX).length <= 1;

/** The base scores (before feat bonuses) for the mode, or null where not set. */
export const baseScores = (mode, assign, pts) => (mode === "pts" ? { ...defaultPoints(), ...pts } : setScores(assign));
/** Base scores + feat bonuses { k: n }. */
export function withBonuses(base = {}, ...bonuses) {
  const out = { ...base };
  for (const b of bonuses) for (const [k, n] of Object.entries(b ?? {})) if (out[k] != null) out[k] += Number(n) || 0;
  return out;
}

/* ---------------------------------------------------------------- party */

/**
 * "One per party" (a kin feat ticked so): other Champions in the same parties with that Kin. Warns, never blocks.
 * champions = [{ name, kin, parties: [id] }]; returns the names.
 */
export function onePerParty(kin, champions = [], parties = null) {
  if (!kin) return [];
  return champions.filter(c => c.kin === kin && (!parties || (c.parties ?? []).some(p => parties.includes(p)))).map(c => c.name);
}

/** BOON at random (core p. 10): one Champion of the party, by a die roll 1..n. */
export const boonPick = (members = [], roll = 1) => (members.length ? members[Math.min(members.length, Math.max(1, Math.trunc(roll))) - 1] : null);
