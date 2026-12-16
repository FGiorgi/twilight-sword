/**
 * Monster Parry [N] / Dodge [N] (core p. 52: Monsters take no reactions unless a feat says so). Pure rules, no Foundry.
 * A feat line { kind: "mDefend", act: "parry"|"dodge", amount: N, weapon: "melee"|"", opts, text: ally names, dmg }.
 * opts: "once" (default) = once per Round, uses the Monster's reaction; "many" = any number; "manyMinus" = any number,
 * −1 for every try this Round; "stamina" = once, and one more for 1 Stamina.
 */

const num = v => Number(v) || 0;

/** The Parry/Dodge lines of a Monster's feats: [{ item, line, how, n }]. items: plain { name, type, system }. */
export function defendLines(items) {
  const out = [];
  for (const item of items ?? []) {
    if (item?.type !== "feat" || item.system?.lost) continue;
    for (const line of item.system?.fx ?? []) {
      if (line?.kind !== "mDefend") continue;
      if ((line.when === "applied" && !item.system.applied) || (line.when === "until" && item.system.applied)) continue;
      const n = Math.trunc(num(line.amount));
      if (n > 0) out.push({ item, line, how: line.act === "dodge" ? "dodge" : "parry", n });
    }
  }
  return out;
}

/** Ally names of a line ("mosscap, sporeling") → lower-case list. */
export const allyNames = line => String(line?.text ?? "").split(/[,;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);

/** How many of the given names (other combatants, not defeated) match a line's ally names. */
export function countAllies(line, names) {
  const keys = allyNames(line);
  if (!keys.length) return 0;
  return (names ?? []).filter(n => keys.some(k => String(n).toLowerCase().includes(k))).length;
}

/**
 * What the Monster can do against one attack now. state: { melee, reactions, tries, extraUsed, stamina, allies(line) }.
 * @returns {{ok: {how, n, target, cost: "reaction"|"stamina"|"none", line, item}[], blocked: string[]}}
 *   blocked = hows that exist but can't be used now (no reaction left)
 */
export function defendChoices(lines, state = {}) {
  const ok = [], blocked = [];
  const reactions = num(state.reactions), tries = num(state.tries);
  for (const l of lines ?? []) {
    if (l.line.weapon === "melee" && !state.melee) continue; // "a melee attack"
    const mode = l.line.opts || "once";
    const plus = num(state.allies?.(l.line));
    const base = l.n + plus;
    let cost = null, target = base;
    if (mode === "many") cost = "none";
    else if (mode === "manyMinus") { cost = "none"; target = base - tries; }
    else if (reactions > 0) cost = "reaction";
    else if (mode === "stamina" && !state.extraUsed && num(state.stamina) >= 1) cost = "stamina";
    if (cost) ok.push({ how: l.how, n: l.n, target, cost, line: l.line, item: l.item });
    else blocked.push(l.how);
  }
  return { ok, blocked: [...new Set(blocked)].filter(h => !ok.some(o => o.how === h)) };
}

/** D12 equal to or under the number: the attack is avoided. */
export const defended = (roll, target) => num(roll) <= num(target);
