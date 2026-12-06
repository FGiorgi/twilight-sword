/**
 * Monster's Turn rules (core p. 51–53), pure (no Foundry globals): shared by the Monster code and the unit tests.
 * Actions are numbered rows; a D4/D6 picks one, or a rotation goes down the list. Special actions cost Stamina.
 */

/** Sides of the action die. */
export const dieSides = mode => (mode === "d4" ? 4 : 6);

/** The action a die result picks: the row numbered so, else the row at that place; null if there is none. */
export function actionByRoll(actions = [], roll) {
  const n = Math.trunc(Number(roll) || 0);
  const i = actions.findIndex(a => Number(a?.num) === n);
  if (i >= 0) return i;
  return n >= 1 && n <= actions.length ? n - 1 : null;
}

/** Next index in a rotation (wraps to the first). */
export const nextIndex = (actions = [], i) => (actions.length ? (Math.trunc(Number(i) || 0) + 1) % actions.length : 0);

/** Keep a stored rotation index inside the list. */
export const clampIndex = (actions = [], i) => (actions.length ? Math.min(Math.max(0, Math.trunc(Number(i) || 0)), actions.length - 1) : 0);

/** "[n]" to-hit (p. 52): a D12 equal to or under n hits. 0 / blank = no roll (the action lands). */
export function toHit(roll, n) {
  const t = Math.trunc(Number(n) || 0);
  if (t <= 0) return "";
  return Number(roll) <= t ? "success" : "failure";
}

/** Can the Champion try this? Red actions can't be parried, blue ones can't be dodged (p. 52). */
export const canDefend = (kind, how) => !((kind === "red" && how === "parry") || (kind === "blue" && how === "dodge"));

/** Stamina cost of a special action (at least 1). */
export const specialCost = a => Math.max(1, Math.trunc(Number(a?.stamina) || 1));

/** Group rotation key (p. 53): Monsters of the same type, i.e. with the same name. */
export const groupKey = name => String(name ?? "").trim().toLowerCase().replace(/\s*\(\d+\/\d+\)$/, "").replace(/[^\p{L}\p{N}]+/gu, "-") || "monster";

/** Reactions: { max, used } → left (p. 47: one per Round unless a feat gives more). */
export const reactionsLeft = (max, used) => Math.max(0, Math.trunc(Number(max) || 0) - Math.max(0, Math.trunc(Number(used) || 0)));

/** "(1/2)" names for a Monster with Threat N: one tracker entry per Turn (p. 51). */
export const threatName = (name, i, n) => (n > 1 ? `${name} (${i}/${n})` : name);
