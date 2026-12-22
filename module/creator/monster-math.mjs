/**
 * Monster creator (docs/system.md §11.44): clean copies and variants (core p. 184). Pure rules, no Foundry.
 * A variant is always computed from the clean base, never from an already computed draft.
 */

const SCOPE = "twilight-sword";
const num = v => Number(v) || 0;
const clone = v => JSON.parse(JSON.stringify(v ?? null));

export const VARIANT_COLORS = ["none", "blue", "red", "black"];
const HEARTS_PER_THREAT = { blue: 3, red: 5 };
const DAMAGE_BONUS = { blue: 1, red: 1, black: 2 };
const ARMOR_BONUS = { red: 1, black: 1 };
export const DEFEND_AMOUNT = 8;

export const damageBonus = color => DAMAGE_BONUS[color] ?? 0;

/** Every mThreatX / mHearts / … line of a Monster's feats, with the feat that holds it. */
const featLines = (data, kind) => (data.items ?? []).filter(i => i.type === "feat")
  .flatMap(item => (item.system?.fx ?? []).filter(l => l?.kind === kind).map(line => ({ item, line })));

export const isThreatX = data => featLines(data, "mThreatX").length > 0;
/** Hearts per Champion, or 0. */
export const perChampion = data => featLines(data, "mHearts").map(x => num(x.line.amount)).filter(Boolean).at(-1) ?? 0;
/** The fixed part of the fight's Hearts: the per-Champion line's own base if it has one, else the card's (heartsFor). */
export function heartsBase(data) {
  const own = featLines(data, "mHearts").map(x => String(x.line.base ?? "").trim()).filter(Boolean).at(-1);
  return own === undefined ? num(data.system?.hearts?.max) : num(own);
}

/**
 * A Monster's data (actor.toObject()) ready to become a new document: no ids, no legacy keys, no leftovers of a fight.
 */
export function cleanCopy(source, { variant = false } = {}) {
  const data = clone(source);
  for (const k of ["_id", "folder", "sort", "ownership", "_stats", "effects"]) delete data[k];
  const sys = data.system ??= {};
  const flags = data.flags?.[SCOPE] ?? {};
  // Hearts per Champion overwrote the card's Hearts; "until it happens" Armor was added when the fight started
  if (flags.cardHearts != null) sys.hearts = { ...sys.hearts, max: num(flags.cardHearts) };
  if (flags.untilArmor != null) {
    const added = (data.items ?? []).filter(i => i.type === "feat")
      .flatMap(i => i.system?.fx ?? []).filter(l => l?.kind === "armor" && l.when === "until").reduce((n, l) => n + Math.trunc(num(l.amount)), 0);
    sys.armor = { ...sys.armor, value: Math.max(0, num(sys.armor?.value) - added) };
  }
  for (const k of ["key", "legacyId", "cardHearts", "untilArmor", "rotation", ...(variant ? ["partOf"] : [])]) delete flags[k];
  data.items = (data.items ?? []).map(item => {
    const i = { ...item };
    for (const k of ["_id", "_stats", "folder", "sort", "ownership"]) delete i[k];
    if (i.flags?.[SCOPE]) { delete i.flags[SCOPE].key; delete i.flags[SCOPE].legacyId; }
    if (i.type === "feat") i.system = { ...i.system, applied: false, lost: false };
    return i;
  });
  if (sys.hearts) sys.hearts.value = num(sys.hearts.max);
  if (sys.stamina) sys.stamina.value = num(sys.stamina.max);
  if (sys.reactions) sys.reactions.used = 0;
  return data;
}

/* ------------------------------------------------------------------ damage */

const FORMULA = /^\s*(?:\d*d\d+|\d+)(?:\s*[+-]\s*(?:\d*d\d+|\d+))*\s*$/i;
const DICE = /\d*d\d+/i;

/** +n damage, once per formula: "1D6+1D4" → "1D6+1D4+1", "1D6+2" → "1D6+3". Null when it isn't a plain formula. */
export function addDamage(formula, n) {
  const f = String(formula ?? "").trim();
  if (!f || !n) return f;
  if (!FORMULA.test(f)) return null;
  const flat = f.match(/(^|\s*([+-])\s*)(\d+)$/);
  if (!flat || (!flat[2] && flat.index > 0)) return `${f}+${n}`;
  const sum = (flat[2] === "-" ? -1 : 1) * num(flat[3]) + n;
  const head = f.slice(0, flat.index);
  if (!head) return String(sum);
  return sum ? `${head}${sum > 0 ? "+" : "-"}${Math.abs(sum)}` : head;
}

/** "1D6 Rounds", "2 Turni": a duration, never damage. */
const DURATION = String.raw`\s*(?:rounds?|turns?|turn[oi])\b`;
const DURATIONS = new RegExp(String.raw`(?:\d*d\d+|\d+)(?:\s*[+-]\s*\d+)?` + DURATION, "gi");

/**
 * A regex for exactly this formula: not part of a longer one ("1D4" is not in "11D4" nor in "1D4+1"), not a duration.
 * A flat number counts only when "damage / danni" follows ("2 Close PCs" stays).
 */
function exactly(formula) {
  const body = [...formula.replace(/\s+/g, "")].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*");
  const tail = /d/i.test(formula) ? "" : String.raw`(?=\s*(?:\p{L}+\s+){0,3}(?:damage|dann[oi]))`;
  return new RegExp(String.raw`(?<!\w)(?<!\+\s*)` + body + String.raw`(?![\w])(?!\s*[+-]\s*\d)(?!${DURATION})` + tail, "giu");
}

/** Damage written in words: dice, or "N damage / danni". */
const TEXT_DAMAGE = /\d*d\d+|\d+\s*(?:points? of )?(?:damage|dann[oi])/i;
const lineDamage = l => !!String(l?.dmg ?? "").trim() || DICE.test(String(l?.amount ?? ""));

/** The damage bonus on one action row. @returns {{action, was: string|null, check: boolean}} */
export function bumpAction(action, n) {
  const a = { ...action }, old = String(a.damage ?? "").trim();
  if (!n) return { action: a, was: null, check: false };
  const next = old ? addDamage(old, n) : "";
  let rest = String(a.effect ?? ""), was = null;
  if (old && next !== null) {
    a.damage = next;
    was = old;
    rest = rest.replace(exactly(old), "\u0000");
    a.effect = rest.replaceAll("\u0000", next);
  }
  const check = next === null || TEXT_DAMAGE.test(rest.replace(DURATIONS, "")) || (a.fx ?? []).some(lineDamage);
  return { action: a, was, check };
}

/** A feat that deals damage in its text or lines: the variant can't raise it by itself. */
export const featToCheck = item => TEXT_DAMAGE.test(String(item?.system?.description ?? "").replace(/<[^>]*>/g, " ").replace(DURATIONS, ""))
  || (item?.system?.fx ?? []).some(lineDamage);

/* ------------------------------------------------------------------ variants */

/**
 * @param base    clean Monster data (cleanCopy)
 * @param opts    color "none"|"blue"|"red"|"black"; element "" or an element key (Elemental);
 *                defend "parry"|"dodge" (Black) with defendName, the name of the feat it adds
 * @returns {{data, marks: {actions: Object, specials: Object, feats: number[], added: number|null}}}
 *          actions/specials: row index → { was, check }; feats: indexes to check; added: index of the new defence feat
 */
export function computeVariant(base, { color = "none", element = "", defend = "dodge", defendName = "" } = {}) {
  const data = clone(base), sys = data.system ??= {};
  data.items ??= [];
  const marks = { actions: {}, specials: {}, feats: [], added: null };
  const x = isThreatX(data), threat = num(sys.threat);
  const hearts = sys.hearts ??= { value: 0, max: 0 };

  const per = HEARTS_PER_THREAT[color];
  if (per && !x) {
    hearts.max = num(hearts.max) + per * threat;
    for (const { line } of featLines(data, "mHearts")) if (String(line.base ?? "").trim() !== "") line.base = typeof line.base === "number" ? line.base + per * threat : String(num(line.base) + per * threat);
  }
  if (per && x) {
    // Threat = Champions: the extra Hearts are per Champion
    const lines = featLines(data, "mHearts");
    if (lines.length) for (const { line } of lines) line.amount = typeof line.amount === "number" ? line.amount + per : String(num(line.amount) + per);
    else featLines(data, "mThreatX")[0].item.system.fx.push({ when: "always", whose: "self", kind: "mHearts", amount: String(per), base: "" });
  }
  if (color === "black") {
    hearts.max = num(hearts.max) * 2;
    for (const { line } of featLines(data, "mHearts")) for (const k of ["amount", "base"]) {
      if (String(line[k] ?? "").trim() === "") continue;
      line[k] = typeof line[k] === "number" ? line[k] * 2 : String(num(line[k]) * 2);
    }
    if (!x) sys.threat = threat + 1;
  }
  hearts.value = num(hearts.max);
  if (ARMOR_BONUS[color]) sys.armor = { ...sys.armor, value: num(sys.armor?.value) + ARMOR_BONUS[color] };

  const n = damageBonus(color);
  if (n) {
    for (const list of ["actions", "specials"]) sys[list] = (sys[list] ?? []).map((a, i) => {
      const r = bumpAction(a, n);
      if (r.was !== null || r.check) marks[list][i] = { was: r.was, check: r.check };
      return r.action;
    });
    data.items.forEach((item, i) => { if (item.type === "feat" && featToCheck(item)) marks.feats.push(i); });
  }

  if (color === "black") {
    // an always-on defence of 8 or more is "already there"; below 8 only a once-per-Round one is raised
    // ("any number" at 4 must not become "any number" at 8)
    const same = featLines(data, "mDefend").filter(({ line }) => (line.act === "dodge" ? "dodge" : "parry") === defend
      && !["applied", "until"].includes(line.when));
    const enough = same.some(({ line }) => num(line.amount) >= DEFEND_AMOUNT);
    const mine = same.filter(({ line }) => !String(line.opts ?? "").startsWith("many"));
    for (const { item, line } of mine) {
      if (num(line.amount) >= DEFEND_AMOUNT) continue;
      // the name quotes the value ("DODGE [4]")
      item.name = String(item.name ?? "").replace(new RegExp(String.raw`\[\s*${num(line.amount)}\s*\]`), `[${DEFEND_AMOUNT}]`);
      line.amount = String(DEFEND_AMOUNT);
    }
    if (!mine.length && !enough) {
      marks.added = data.items.length;
      data.items.push({ name: defendName || defend, type: "feat", system: { mode: "passive", source: "other",
        fx: [{ when: "always", whose: "self", kind: "mDefend", act: defend, amount: String(DEFEND_AMOUNT), weapon: "", opts: "once", text: "", dmg: "" }] } });
    }
  }

  if (element) {
    sys.affinity = element;
    // actions with their own element keep it; "none" must follow the Monster, or it deals no element (turn.mjs)
    for (const list of ["actions", "specials"]) sys[list] = (sys[list] ?? []).map(a => (!a.element || a.element === "none" ? { ...a, element: "monster" } : a));
  }
  return { data, marks };
}

/**
 * Why the first page can't go on: "name" | "pick" (no source) | "variant" (no colour or element) | "differ", or "".
 */
export function blockedReason({ mode, name, baseName, color = "none", elemental = false }) {
  if (mode !== "new" && !baseName) return "pick";
  if (mode === "variant" && color === "none" && !elemental) return "variant";
  if (!String(name ?? "").trim()) return "name";
  if (mode === "variant" && String(name).trim().toLowerCase() === String(baseName).trim().toLowerCase()) return "differ";
  return "";
}
