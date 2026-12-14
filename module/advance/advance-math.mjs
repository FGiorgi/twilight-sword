/** Advancement (core p. 21), pure rules: which feats the pop-up offers. No Foundry calls. */

const key = s => String(s ?? "").trim().toLowerCase();

/** The Champion's Ways, first then second (blank second left out). */
export const waysOf = (ways = {}) => [ways.primary, ways.secondary].filter(Boolean);

/** A second Way can be followed only while there is none. */
export const canNewWay = (ways = {}) => !ways.secondary;

/**
 * Feats offered for the given Ways: same name only once (the first source wins: world before compendiums),
 * sorted by name, `taken` when the Champion already has a feat with that name.
 * @param {Array<{uuid, name, img, way, mode, desc}>} feats
 * @param {string[]} ways
 * @param {string[]} owned  names of the Champion's feats
 */
export function featChoices(feats = [], ways = [], owned = []) {
  const have = new Set(owned.map(key)), seen = new Set(), out = [];
  for (const f of feats) {
    if (!f || !ways.includes(f.way) || seen.has(key(f.name))) continue;
    seen.add(key(f.name));
    out.push({ ...f, taken: have.has(key(f.name)) });
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Advancements made after deleting `n` feats that came from one (never below 0). */
export const madeAfterDelete = (made, n = 1) => Math.max(0, (Math.trunc(Number(made)) || 0) - n);
