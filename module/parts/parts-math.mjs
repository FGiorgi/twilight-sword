/**
 * Monster parts after a fight (core p. 165; approved mock-up mockups/monster-parts.html v6, 2026-12-16). Pure rules.
 *
 * Book: one Perception roll for the fight. On a success each kind of defeated Monster gives one find: a roll on the
 * Monster Parts table with a die set by its Threat (1 → D6, 2 → D12, 3+ and X → D20) and 1D4 + (how many of that kind)
 * parts. A critical success rolls the table twice per kind; a critical failure brings trouble.
 * Homebrew (setting, user 2026-12-16): every Champion in the fight picks a role. One gathers (rolls); each "Help +1"
 * adds +1 to the roll (+3 at most); each "Help find better" adds +1 to every table roll and +1 part on the strongest kind.
 * Those who sit out are safe from the trouble.
 */

export const ROLES = ["sit", "gat", "h1", "hb"];
export const MAX_HELP = 3;

/** The parts-table die for a Threat (Threat X is stored as 0). */
export const partDie = threat => {
  const t = Number(threat) || 0;
  return t <= 0 || t >= 3 ? 20 : t === 2 ? 12 : 6;
};

/**
 * Defeated Monsters → one group per kind.
 * @param {{key:string, name:string, threat:number, noParts?:boolean, loot?:object[]}[]} list  one entry per defeated Monster
 * @returns {{key:string, name:string, n:number, threat:number, die:number, amount:string, loot:object[]}[]}
 */
export function groupsOf(list) {
  const by = new Map();
  for (const m of list ?? []) {
    if (!m || m.noParts) continue;
    const key = String(m.key || m.name || "").toLowerCase();
    if (!key) continue;
    const g = by.get(key) ?? { key, name: m.name, n: 0, threat: Number(m.threat) || 0, loot: m.loot ?? [] };
    g.n++;
    // the strongest Threat of the kind sets the die (X counts as the strongest)
    const t = Number(m.threat) || 0;
    if (t <= 0 || (g.threat > 0 && t > g.threat)) g.threat = t;
    by.set(key, g);
  }
  return [...by.values()].map(g => ({ ...g, die: partDie(g.threat), amount: `1d4+${g.n}` }));
}

/** Index of the strongest kind: biggest die, then most defeated, then first. */
export function strongest(groups) {
  let best = -1;
  (groups ?? []).forEach((g, i) => {
    if (best < 0) { best = i; return; }
    const b = groups[best];
    if (g.die > b.die || (g.die === b.die && g.n > b.n)) best = i;
  });
  return best;
}

/** Help +1 count → the roll bonus. */
export const helpBonus = n => Math.min(MAX_HELP, Math.max(0, Number(n) || 0));

/**
 * The table rolls to make for a success: one per kind (two on a critical).
 * Each: { gi, die, bonus, amount } — roll 1d{die} + bonus on the table, then the amount formula.
 */
export function plan(groups, { crit = false, better = 0 } = {}) {
  const top = better > 0 ? strongest(groups) : -1;
  const out = [];
  (groups ?? []).forEach((g, gi) => {
    for (let i = 0; i < (crit ? 2 : 1); i++) {
      const extra = gi === top && i === 0 ? better : 0;
      out.push({ gi, die: g.die, bonus: better, amount: extra ? `${g.amount}+${extra}` : g.amount });
    }
  });
  return out;
}

/** The value read on the table: die + bonus, at most 20 (past the last row = the last row). */
export const tableValue = (d, bonus) => Math.min(20, (Number(d) || 0) + (Number(bonus) || 0));

/** Finds → one line per item: { name, n, rolls: [...] } (same name merged, order kept). */
export function mergeFinds(finds) {
  const by = new Map();
  for (const f of finds ?? []) {
    if (!f?.name) continue;
    const k = f.name.toLowerCase();
    const e = by.get(k) ?? { name: f.name, n: 0, missing: false, rolls: [] };
    e.n += Number(f.n) || 0;
    e.missing ||= !!f.missing;
    e.rolls.push(f);
    by.set(k, e);
  }
  return [...by.values()];
}

/**
 * Homebrew roles → a summary. roles: { [actorUuid]: role }; one gatherer at most (a new "gat" replaces the old one).
 * @returns {{gat:string|null, h1:string[], hb:string[], sit:string[], ready:boolean, bonus:number}}
 */
export function rolesSummary(uuids, roles) {
  const r = u => (ROLES.includes(roles?.[u]) ? roles[u] : "sit");
  const by = k => uuids.filter(u => r(u) === k);
  const gat = by("gat")[0] ?? null;
  const h1 = by("h1");
  return { gat, h1, hb: by("hb"), sit: by("sit"), ready: !!gat, bonus: helpBonus(h1.length) };
}

/** Set a role: a new gatherer replaces the old one (who goes back to sitting out). */
export function setRole(roles, uuid, role) {
  if (!ROLES.includes(role)) return { ...(roles ?? {}) };
  const out = { ...(roles ?? {}) };
  if (role === "gat") for (const k of Object.keys(out)) if (out[k] === "gat") out[k] = "sit";
  out[uuid] = role;
  return out;
}

/**
 * Where to centre a portrait tile: the share (0–1) across the picture where the figure stands, from opaque pixels
 * per column (capes and weapons spread wide but thin; the body is the densest part).
 * @param {number[]} cols  opaque pixel count per column
 */
export function figureCentre(cols) {
  const max = Math.max(0, ...(cols ?? []));
  if (!max) return 0.5;
  let s = 0, k = 0;
  cols.forEach((v, i) => { if (v >= max * 0.75) { s += i * v; k += v; } });
  return k ? (s / k + 0.5) / cols.length : 0.5;
}

/** object-position x (0–1) that puts focus f under the middle of a tile cw wide, for a picture W wide (cover). */
export function focusPosition(f, W, cw) {
  if (!(W > cw)) return 0.5;
  return Math.min(1, Math.max(0, (f * W - cw / 2) / (W - cw)));
}
