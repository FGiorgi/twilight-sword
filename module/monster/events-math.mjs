/**
 * Monster events (approved mock-up automation v2, 2026-12-16). Pure rules, no Foundry.
 *  - riders: a Champion who takes damage from the Monster also gets a status ("4 or more damage → Stun for 1 Round";
 *    "takes damage → Fear; already had Fear → Freeze for 1 Round").
 *    Line { kind: "mRider", amount: least damage (default 1), status, dur, durN, need: a status they must already have }
 *  - rolls: "when defeated, Close Champions roll Vitality or suffer Poison (and Confusion) for 1D4 Rounds";
 *    "when a Close Champion attacks it, Vitality or Poison for 1 Round".
 *    Line { kind: "mSave", opts: "defeated"|"attacked", chosen: ability, status, status2, dur, durN }
 *  - thresholds: a feat named "At 44 Hearts" happens when the Hearts go from above 44 to 44 or less.
 */

const num = v => Number(v) || 0;
/** "After" lines count once the feat is applied, "Until" lines until then. */
export const on = (item, line) => !((line.when === "applied" && !item.system?.applied) || (line.when === "until" && item.system?.applied));
const featLines = (items, kind) => {
  const out = [];
  for (const item of items ?? []) if (item?.type === "feat" && !item.system?.lost) for (const line of item.system?.fx ?? []) if (line?.kind === kind && on(item, line)) out.push({ item, line });
  return out;
};

/** Riders that happen: taken = damage after Armor; had = the Champion's statuses before this hit. */
export function ridersFor(items, taken, had = new Set()) {
  if (!(num(taken) > 0)) return [];
  return featLines(items, "mRider").filter(({ line }) => num(taken) >= Math.max(1, num(line.amount)) && (!line.need || had.has(line.need)));
}

/** The Champions' rolls a Monster asks for at a moment ("defeated" or "attacked"; attacked = melee only). */
export const savesFor = (items, when) => featLines(items, "mSave").filter(({ line }) => (line.opts || "defeated") === when);

/** The statuses a failed roll gives. */
export const saveStatuses = line => [line.status, line.status2].filter(Boolean);

/** "At 44 Hearts" → 44 (also "A 44 Cuori"); null if the name isn't a threshold. */
export function thresholdOf(name) {
  const m = String(name ?? "").match(/^\s*(?:at|a)\s+(\d+)\s/i);
  return m ? Number(m[1]) : null;
}

/** A feat's threshold: its At N Hearts field (the name parse goes in step 4, when the converter fills the field). */
export function atHeartsOf(item) {
  const n = Number(item?.system?.atHearts);
  return Number.isInteger(n) && n > 0 ? n : thresholdOf(item?.name);
}

/** Threshold feats crossed when the Hearts went from before to after (above N → N or less), highest first. */
export function thresholdsCrossed(items, before, after) {
  const b = num(before), a = num(after);
  if (!(a < b)) return [];
  return (items ?? []).filter(i => i?.type === "feat").map(i => ({ item: i, n: atHeartsOf(i) }))
    .filter(t => t.n != null && b > t.n && a <= t.n).sort((x, y) => y.n - x.n);
}

/* ---------------------------------------- thresholds and body parts (feats that "happen") */

/** Which body part's defeat applies this feat ("Tail", "Legs"), or "". */
export const partOfFeat = item => String((item?.system?.fx ?? []).find(l => l?.kind === "mPart")?.text ?? "").trim();

/** Does a part name match a defeated Monster (its key, name or token name; case ignored)? */
export const partMatches = (part, names) => !!part && (names ?? []).some(n => String(n ?? "").toLowerCase().includes(part.toLowerCase()));

/**
 * What applying a feat does at once (moment effects); passive "After"/"Until" lines just switch with the feat.
 * @returns {{threat:number, armor:number, lose:string[], statuses:object[], saves:object[], passive:boolean, crit:boolean}}
 */
export function featEffects(item) {
  const out = { threat: 0, armor: 0, lose: [], statuses: [], saves: [], passive: false, crit: false };
  for (const l of item?.system?.fx ?? []) {
    if (l.need === "crit") out.crit = true;
    if (l.kind === "mThreat") out.threat += Math.trunc(num(l.amount));
    else if (l.kind === "armor") out.armor += (l.when === "until" ? -1 : 1) * Math.trunc(num(l.amount));
    else if (l.kind === "mLose" && l.text) out.lose.push(String(l.text).trim());
    else if (l.kind === "giveStatus") out.statuses.push(l);
    else if (l.kind === "mSave" && l.opts === "applied") out.saves.push(l);
    else if (l.when === "applied" || l.when === "until") out.passive = true;
  }
  return out;
}

/** Is there anything for an Apply button to do? */
export const hasEffects = e => !!(e.threat || e.armor || e.lose.length || e.statuses.length || e.saves.length || e.passive);
