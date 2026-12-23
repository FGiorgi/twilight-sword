/**
 * Defeat rules (core p. 49 and p. 117; approved mock-up defeat v3, 2026-12-10). Pure: no Foundry.
 */

/**
 * What a change of Hearts starts, or null.
 * Champions: damage that leaves them at 0 or below (and lower than before) → Wound and a Will roll, or K.O. at once
 * when the Hearts below 0 are more than Will. NPCs (p. 117): at 0 they go K.O., no roll.
 * @param {{type:string, before?:number, after:number, will:number, ko:boolean}} a
 * @returns {null|{mode:"roll"|"auto"|"npc", below:number}}
 */
export function defeatCheck({ type, before, after, will, ko }) {
  if (ko) return null;
  after = Number(after);
  if (!Number.isFinite(after) || after > 0) return null;
  if (type === "npc") return { mode: "npc", below: 0 };
  if (type !== "champion") return null;
  if (!Number.isFinite(Number(before)) || after >= Number(before)) return null;
  const below = after === 0 ? 0 : -after;
  return { mode: below > (Number(will) || 0) ? "auto" : "roll", below };
}

/** A failed Will roll (failure or fumble) means K.O. */
export const failsDefeat = outcome => outcome === "failure" || outcome === "fumble";

/** Saved with BOON (user, 2026-12-10): Hearts become the 1D12 roll, never lower than they already are. */
export const savedHearts = (current, roll) => Math.max(Number(current) || 0, Number(roll) || 0);

/** At the start of their turn: a Champion at 0 Hearts or below who is not K.O. rolls Will again. */
export const turnRoll = ({ type, hearts, ko }) => type === "champion" && !ko && Number(hearts) <= 0;

/** The fight is lost when every Champion in it is K.O. (none → not lost). */
export const allKo = champions => champions.length > 0 && champions.every(c => c.ko);

/** A Champion with a BOON can save a K.O. one. */
export const hasBoon = a => a?.type === "champion" && (Number(a.system?.boon?.value) || 0) > 0;

/** The Champions in the started fight. */
export const champsIn = combat => combat?.started ? [...new Set([...combat.combatants].map(c => c.actor).filter(a => a?.type === "champion"))] : [];

/** Whose BOON can save the K.O. `target`: who is in their fight; outside a fight, anyone. */
export const saversFor = (target, all, fighting) => [...(fighting.includes(target) ? fighting : all)].filter(hasBoon);

/** The lost fight ends now: every Champion K.O. and no BOON left to save one, unless the GM ends it anyway. */
export const lostNow = ({ champions, boon, force = false }) => allKo(champions) && (force || !boon);

/**
 * Typed Hearts (user, 2026-12-10): "-2" takes 2 away, "+2" adds 2, "5" sets 5. Returns the new value, or null when
 * the text is not a number.
 */
export function typedValue(text, current) {
  const t = String(text ?? "").trim().replace(/−/g, "-");
  const m = t.match(/^([+-])\s*(\d+)$/);
  if (m) return (Number(current) || 0) + (m[1] === "-" ? -1 : 1) * Number(m[2]);
  if (/^\d+$/.test(t)) return Number(t);
  return null;
}
