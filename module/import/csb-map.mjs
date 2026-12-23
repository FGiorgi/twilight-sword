/**
 * Old Custom System Builder data → Twilight Sword documents (phase 0.4). Pure: no Foundry globals, so the content
 * converter (node, tools/convert-content.mjs) and the in-world actor importer share it, and the unit tests can run it.
 * Old data paths: docs/legacy/core.md §4. Reads only; the old world is never written.
 */
import { SYSTEM_ID, ABILITY_KEYS, WEAPON_ABILITIES, KINS, WAYS, STATUS_KEYS } from "../config.mjs";
import { parseDuration } from "../data/fx.mjs";

/** The actor already imported from this old id (a file without one matches nothing). */
export const importedBefore = (oldId, actors) => (oldId && actors.find(a => a.getFlag(SYSTEM_ID, "legacyId") === oldId)) || null;

export const LEGACY_FLAG = "twilight-sword-automation";

/** CSB template ids (core.md §3) → template names. Content files already carry the name. */
export const CSB_TEMPLATES = {
  rS7RPeMOkIUpkDyr: "Champion", ox9yimTcfipZGnzP: "Monster", bDFDyFKm51zfFoWb: "NPC", pRtYtWlSwOrDt3mP: "Party",
  LrZ3aWZkSBvrjn9W: "Weapon", vgfygw2wMqZcUDIh: "Spell", "7yfJs1ON43xKmTec": "Feat", QoXsf2o3gyrDO1xk: "Gear", u8jzPde0IgxLd6Gn: "Armor"
};
export const templateOf = doc => CSB_TEMPLATES[doc?.system?.template] ?? doc?.template ?? null;
export const propsOf = doc => doc?.system?.props ?? doc?.props ?? {};
export const legacyKey = doc => doc?.flags?.[LEGACY_FLAG]?.key ?? doc?.name ?? "";

const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const int = v => Math.trunc(num(v));
const nn = v => Math.max(0, int(v));
const bool = v => v === true || v === "true" || v === 1 || v === "1";
const lower = v => String(v ?? "").trim().toLowerCase();
export const stripHTML = html => String(html ?? "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
const dice = v => { const t = String(v ?? "").trim(); return !t || t === "0" ? "" : t.toLowerCase(); };

/** Element words in English and Italian → element keys. */
const ELEMENT_WORDS = {
  fire: ["fire", "fuoco"], ice: ["ice", "ghiaccio"], wind: ["wind", "vento"], earth: ["earth", "terra"],
  thunder: ["thunder", "fulmine", "tuono"], water: ["water", "acqua"], light: ["light", "luce"], darkness: ["darkness", "oscurità", "tenebre", "buio"]
};
/** One element named alone ("Fire", "Fuoco") → its key; anything else → "none". */
/**
 * A travel event's roll (English text, 2026-12-18): "Anyone who fails a Vitality roll suffers Poison", "…suffer 1D10
 * damage and falls prone", "avoid them with a Stealth roll". One "Roll (ability)" line: the first ability rolled, and on
 * a failure the statuses and damage named after it (attacks count Armor). [] when the text asks for no roll.
 */
const TRAVEL_AB = { strength: "str", agility: "agl", vitality: "vit", perception: "per", will: "wil", knowledge: "kno", charisma: "cha", stealth: "ste" };
const TRAVEL_ST = [[/\bpoison/i, "poison"], [/\bstun/i, "stun"], [/\bconfusion/i, "confusion"], [/\bwound/i, "wound"], [/\bfear\b/i, "fear"],
  [/\bfreeze/i, "freeze"], [/\bblind/i, "blind"], [/\bsilence/i, "silence"], [/\bburn\b/i, "burn"], [/\bprone\b/i, "prone"]];
export function travelCheckLines(text) {
  const t = stripHTML(text);
  const m = /\b(strength|agility|vitality|perception|will|knowledge|charisma|stealth)\s+rolls?\b/i.exec(t);
  if (!m) return [];
  const after = t.slice(m.index);
  const fails = /\bfail/i.test(t);
  const dmg = fails ? (/(\d*D\d+(?:\s*[+-]\s*\d+)?)\s+damage/i.exec(after)?.[1] ?? "").replace(/\s+/g, "").toUpperCase() : "";
  const st = fails ? TRAVEL_ST.filter(([re]) => re.test(after)).map(([, k]) => k).slice(0, 2) : [];
  return [fxLine({ when: "rolled", kind: "check", chosen: TRAVEL_AB[m[1].toLowerCase()], status: st[0] ?? "", status2: st[1] ?? "",
    dmg, armor: /\battack/i.test(t) && !!dmg })];
}

/** "ignoring Armor" / "che ignorano l'Armatura" in an action's or spell's text. */
export const ignoresArmor = text => /\bignor\w*\s+(?:the\s+|l['’]\s*)?arm(?:or|our|atura)\b/i.test(stripHTML(text));

export function elementOf(text) {
  const t = lower(text);
  for (const [k, words] of Object.entries(ELEMENT_WORDS)) if (words.includes(t)) return k;
  return "none";
}
/** Every element named in a text ("Fire, Ice and Thunder"); "all elements" → all of them. */
export function elementsIn(text) {
  const t = lower(text);
  if (/all elements|tutti gli elementi/.test(t)) return Object.keys(ELEMENT_WORDS);
  return Object.entries(ELEMENT_WORDS).filter(([, ws]) => ws.some(w => new RegExp(`\\b${w}\\b`, "u").test(t))).map(([k]) => k);
}

/** Weapon trait words (EN + IT) → trait keys. */
const TRAIT_WORDS = {
  accurate: ["accurate", "accurata"], arcane: ["arcane", "arcana"], boomerang: ["boomerang"], defensive: ["defensive", "difensiva"],
  elemental: ["elemental", "elementale"], finesse: ["finesse", "agile"], heavy: ["heavy", "pesante"], magic: ["magic", "magica"],
  small: ["small", "piccola"], thrown: ["thrown", "lancio", "da lancio"], twoHanded: ["two-handed", "due mani", "a due mani"], versatile: ["versatile"]
};
export function traitsOf(text) {
  const out = new Set();
  for (const raw of String(text ?? "").split(/,/)) {
    const w = lower(raw.replace(/\[[^\]]*\]?/g, ""));
    for (const [k, words] of Object.entries(TRAIT_WORDS)) if (words.includes(w)) out.add(k);
  }
  return out;
}
/** The bracket of "ELEMENTAL [FIRE]" in a traits text. */
const elementalBracket = text => elementOf((String(text ?? "").match(/ELEMENTAL[E]?\s*\[([^\]]+)\]/i) ?? [])[1]);

/** Weapon family from its English name (key). The converter's private list can override it. */
const FAMILY_RX = [["boomerang", /boomerang/], ["sling", /sling/], ["bow", /\bbow\b|longbow/], ["sword", /sword|rapier|scimitar|blade/],
  ["axe", /axe/], ["spear", /spear|javelin/], ["hammer", /hammer/], ["club", /club/], ["staff", /staff/], ["dagger", /dagger/], ["claw", /claw/]];
export function familyOf(key, category = "") {
  if (category === "shield") return "shield";
  const k = lower(key);
  return FAMILY_RX.find(([, rx]) => rx.test(k))?.[0] ?? "";
}

const flagsFor = doc => ({ "twilight-sword": { key: legacyKey(doc) } });

/* ---------------------------------------- items */

function weapon(p, doc) {
  const traits = traitsOf(p.wfeats);
  for (const k of ["accurate", "defensive", "elemental", "arcane"]) if (bool(p[k])) traits.add(k);
  const category = { M: "melee", R: "ranged", S: "shield" }[String(p.wtype ?? "M").toUpperCase()] ?? "melee";
  const range = ["close", "near", "far"].includes(lower(p.wrange)) ? lower(p.wrange) : "close";
  const auto = category === "ranged" ? "per" : traits.has("finesse") ? "agl" : "str";
  const ab = lower(p.ability);
  const d = Number(p.durability);
  const dur = Number.isFinite(d) && d >= 0 && String(p.durability).trim() !== "" ? Math.min(12, Math.trunc(d)) : null;
  let element = elementOf(p.element);
  if (element === "none") element = elementalBracket(p.wfeats);
  return {
    category, range, damage: dice(p.damage) || "1d4", ability: WEAPON_ABILITIES.includes(ab) && ab !== auto ? ab : "",
    traits: [...traits], family: familyOf(legacyKey(doc), category), element, damageBonus: int(p.dmg_bonus),
    durability: { value: dur, max: dur, track: "default", old: bool(p.dur_old) },
    ammo: { uses: bool(p.uses_ammo), itemId: "" }, slots: nn(p.slots), zin: nn(p.zin), equipped: bool(p.equipped),
    favorite: bool(p.favorite), description: String(p.description ?? ""), fx: [], uses: { value: 0, max: 0, per: "none" }
  };
}

/** Armor properties text → endure / resist / weak (English and Italian wording). */
export function armorProps(text) {
  const t = String(text ?? "");
  const hot = int((t.match(/(?:HOT|CALDO)\s*(\d)/i) ?? [])[1]), cold = int((t.match(/(?:COLD|FREDDO)\s*(\d)/i) ?? [])[1]);
  const res = (t.match(/resist\w*\s+(?:to\s+|al(?:l[aoe']?)?\s+|a\s+)?([^.;]+)/i) ?? [])[1];
  const weak = (t.match(/(?:weak\w*|debolezza|vulnerabil\w*)\s+(?:to\s+|al(?:l[aoe']?)?\s+|a\s+)?([^.;]+)/i) ?? [])[1];
  return { endure: { hot, cold }, resist: res ? elementsIn(res) : [], weak: weak ? elementsIn(weak) : [] };
}

function armor(p) {
  const cat = lower(p.atype);
  const props = armorProps(p.aprops);
  return {
    category: ["clothing", "light", "medium", "heavy"].includes(cat) ? cat : "clothing", value: Math.min(3, nn(p.avalue)),
    slots: nn(p.slots), zin: nn(p.zin), worn: bool(p.worn), ...props, favorite: bool(p.favorite),
    description: String(p.description ?? "") || (p.aprops ? `<p>${String(p.aprops)}</p>` : ""), fx: []
  };
}

const INGREDIENT_PROPS = { healthy: ["healthy", "salutare"], invigorating: ["invigorating", "energetico", "energizzante"], spicy: ["spicy", "piccante"], refreshing: ["refreshing", "rinfrescante"] };
const GROUP_RX = [["mushroom", /mushroom|fung/i], ["fruit", /fruit|frutta|vegetable|verdur/i], ["meat", /meat|carne|egg|uova/i], ["fish", /fish|pesce/i],
  ["critter", /critter|insett|rettil/i], ["monsterPart", /monster part|parti di mostro/i]];

function gearLike(p, doc) {
  const cat = lower(p.gcat), qty = nn(p.qty ?? 1), base = { quantity: qty, zin: nn(p.zin), favorite: bool(p.favorite), description: String(p.description ?? "") };
  if (cat === "ingredient" || cat === "component") {
    const text = stripHTML(p.description);
    const die = (text.match(/\b1?d(4|6|8|10|12)\b/i) ?? [])[1];
    const props = Object.entries(INGREDIENT_PROPS).filter(([, ws]) => ws.some(w => lower(text).includes(w))).map(([k]) => k);
    const group = GROUP_RX.find(([, rx]) => rx.test(doc.folder ?? ""))?.[0] ?? (cat === "component" ? "monsterPart" : "other");
    return { type: "ingredient", system: { ...base, category: cat, group, die: die ? `d${die}` : "side", properties: props } };
  }
  const stack = Math.max(1, nn(p.stack ?? 1)), slots = nn(p.slots);
  const amount = dice(p.gdice), apply = lower(p.gapply);
  if (bool(p.consumable) || cat === "food" || cat === "potion") {
    const category = cat === "food" ? "food" : cat === "potion" ? "potion" : cat === "magic item" ? "scroll" : "other";
    const fx = [];
    if (amount && (apply === "hearts" || apply === "stamina")) fx.push(fxLine({ when: "used", kind: apply === "hearts" ? "heal" : "stamina", amount, who: "self" }));
    return { type: "consumable", system: { ...base, category, uses: { value: 1, max: 1 }, stack, slots, equipped: false, fx } };
  }
  const category = cat === "accessory" ? "accessory" : cat === "magic item" ? "magic" : cat === "ammunition" ? "ammunition" : "item";
  const fx = category === "ammunition" && amount ? [fxLine({ when: "hit", kind: "extraDamage", amount, who: "one" })] : [];
  return { type: "gear", system: { ...base, category, stack, slots, equipped: bool(p.gequipped), fx, uses: { value: 0, max: 0, per: "none" } } };
}

/** A full effect line with the schema's defaults. */
export function fxLine(o = {}) {
  return { when: "used", kind: "other", who: "self", whose: "self", of: "enemies", within: "near", count: 2, amount: "", element: "none", on: "all",
    status: "poison", spell: "", dur: "rounds", durN: "", text: "", weapon: "", rule: "", cond: "", opts: "", chosen: "", alt: "", picked: false, act: "", need: "", dmg: "", base: "", status2: "", ...o };
}

function spell(p) {
  const cat = lower(p.category);
  const category = /bless|benediz/.test(cat) ? "blessing" : /common|comun/.test(cat) ? "common" : "arcane";
  const ab = lower(p.sability);
  const effect = stripHTML(p.effect);
  const d = parseDuration(String(p.sduration ?? "").replace(/^un lasso di tempo$/i, "until time passes")) ?? { dur: "instant", durN: "" };
  const fx = [];
  const amount = dice(p.sdamage);
  if (amount) {
    const heal = category === "blessing" && /recover|recupera/i.test(effect) && !/damage|danni/i.test(effect);
    const el = elementOf((effect.match(/\b(\w+)\s+(?:damage|danni)/i) ?? [])[1]);
    fx.push(heal ? fxLine({ when: "success", kind: "heal", amount, who: "one", of: "allies", within: "close" })
      : fxLine({ when: "success", kind: "damage", amount, element: el, who: "one", of: "enemies", within: "near" }));
  }
  // "repair weapons as if you were a blacksmith" (Build, p. 97): the cast card lists free repairs (2026-12-18)
  if (/as if you were a blacksmith|come se fossi un fabbro/i.test(effect)) fx.push(fxLine({ when: "success", kind: "repair" }));
  return {
    category, ability: ABILITY_KEYS.includes(ab) ? ab : "", range: String(p.srange ?? ""), dur: d.dur, durN: d.durN,
    expended: bool(p.expended), noArmor: ignoresArmor(effect), effect, failure: stripHTML(p.sfail), critFailure: stripHTML(p.scritfail),
    favorite: bool(p.favorite), description: String(p.effect ?? ""), fx
  };
}

const WAY_SOURCES = Object.keys(WAYS);
const ACTIVATION_IT = { action: "Azione", reaction: "Reazione" };
function feat(p, lang) {
  const src = lower(p.source);
  const way = WAY_SOURCES.includes(src) ? src : "";
  const act = String(p.activation ?? "").trim();
  const passive = !act || /^passiv/i.test(act);
  const fx = [];
  for (const [k, kind] of [["bonus_hearts", "maxHearts"], ["bonus_stamina", "maxStamina"], ["bonus_slots", "slots"]]) {
    if (int(p[k])) fx.push(fxLine({ when: "always", kind, amount: String(int(p[k])) }));
  }
  return {
    source: way ? "way" : src === "kin" ? "kin" : src === "patron" || src === "patrono" ? "patron" : "other", way,
    mode: passive ? "passive" : "active", activation: passive ? "" : (lang === "it" ? ACTIVATION_IT[lower(act)] ?? act : act),
    uses: { value: 0, max: 0, per: "none" }, favorite: bool(p.favorite), description: String(p.description ?? ""), fx
  };
}

/**
 * One old item (content doc or an actor's embedded item) → { name, type, img, folder?, system, flags } or null.
 * @param {object} doc
 * @param {{lang?:"en"|"it"}} [o]
 */
export function itemFromCsb(doc, { lang = "en" } = {}) {
  const tpl = templateOf(doc), p = propsOf(doc);
  const out = { name: String(doc.name ?? ""), img: doc.img || null, flags: flagsFor(doc) };
  // content files name their folder; exported actors' items carry a folder id or nothing
  if (typeof doc.folder === "string" && doc.folder && !/^[A-Za-z0-9]{16}$/.test(doc.folder)) out.folder = doc.folder;
  switch (tpl) {
    case "Weapon": return { ...out, type: "weapon", system: weapon(p, doc) };
    case "Armor": return { ...out, type: "armor", system: armor(p) };
    case "Spell": return { ...out, type: "spell", system: spell(p) };
    case "Feat": return { ...out, type: "feat", system: feat(p, lang) };
    case "Gear": { const g = gearLike(p, doc); return { ...out, type: g.type, system: g.system }; }
    default: return null;
  }
}

/** Monster feat text (English) → effect lines. Unknown → [] (stays text). */
export function monsterFeatLines(text, name = "") {
  const t = stripHTML(text), out = [];
  // Parry [N] / Dodge [N] (2026-12-16): N from the feat's name, the rest from its text (core p. 52)
  const n = String(name).match(/\[(\d+)\+?\]/);
  const def = t.match(/can (?:use magic to )?(parry|dodge) (?:an?|one|any number of) (melee )?attacks?/i);
  if (n && def) {
    const many = /any number of attacks/i.test(t);
    const opts = many ? (/subtract 1 from this roll for every attack/i.test(t) ? "manyMinus" : "many")
      : /spend 1 stamina to (?:dodge|parry) an additional/i.test(t) ? "stamina" : "once";
    const ally = t.match(/\+1 to the roll for (?:each|every) other ([a-z\s-]+?)(?: close to it| in the fight|\.|$)/i);
    const back = t.match(/when it (?:dodges|parries), it also deals (\d*d\d+) damage to the attacker/i);
    out.push(fxLine({ when: "always", kind: "mDefend", act: def[1].toLowerCase(), amount: n[1], weapon: def[2] ? "melee" : "", opts,
      text: ally ? ally[1].split(/\s+or\s+/i).map(x => x.trim()).join(", ") : "", dmg: back ? back[1].toLowerCase() : "" }));
  }
  // when a fight starts (2026-12-16): Threat X, Hearts per Champion, turn order
  if (/threat (?:is )?equal to the number of (?:pcs|champions)|threat x\s*=\s*number of pcs/i.test(t)) out.push(fxLine({ when: "always", kind: "mThreatX" }));
  const hBase = t.match(/hearts (\d+) \+ (\d+) per pc|set hearts to (\d+) \+ (\d+) per pc/i);
  const hSet = t.match(/set hearts to (\d+) per pc/i);
  const hTimes = t.match(/hearts equal to (\d+) times the number of pcs|(\d+) × the number of pcs/i);
  const hGain = t.match(/gains \+(\d+) hearts for every pc/i);
  if (hBase) out.push(fxLine({ when: "always", kind: "mHearts", amount: hBase[2] ?? hBase[4], base: hBase[1] ?? hBase[3] }));
  else if (hSet) out.push(fxLine({ when: "always", kind: "mHearts", amount: hSet[1], base: "0" }));
  else if (hTimes) out.push(fxLine({ when: "always", kind: "mHearts", amount: hTimes[1] ?? hTimes[2], base: "0" }));
  else if (hGain) out.push(fxLine({ when: "always", kind: "mHearts", amount: hGain[1], base: "" }));
  // Monster events (2026-12-16): riders on its damage, Champions' rolls, reminders when defeated
  const T = t.replace(/infl\s+icts/gi, "inflicts");
  const ST = { stun: "stun", fear: "fear", freeze: "freeze", poison: "poison", confusion: "confusion", blind: "blind", silence: "silence", burn: "burn", wound: "wound" };
  const st = w => ST[String(w ?? "").toLowerCase()] ?? "";
  const AB = { vitality: "vit", agility: "agl", strength: "str", perception: "per", will: "wil", knowledge: "kno", charisma: "cha", stealth: "ste" };
  const rid = T.match(/takes (\d+) or more damage from [^.]*?, they also suffer (\w+)(?: for (\d+) rounds?)?/i);
  if (rid && st(rid[2])) out.push(fxLine({ when: "always", kind: "mRider", amount: rid[1], status: st(rid[2]), dur: rid[3] ? "rounds" : "instant", durN: rid[3] ?? "" }));
  const rid1 = !rid && T.match(/when a pc takes damage from [^,]+, they also suffer (\w+)/i);
  if (rid1 && st(rid1[1])) out.push(fxLine({ when: "always", kind: "mRider", amount: "1", status: st(rid1[1]), dur: "instant", durN: "" }));
  const rid2 = T.match(/inflicts (\w+) on a pc who already has \1, it also inflicts (\w+)(?: for (\d+) rounds?)?/i);
  if (rid2 && st(rid2[2])) out.push(fxLine({ when: "always", kind: "mRider", amount: "1", status: st(rid2[2]), need: st(rid2[1]), dur: rid2[3] ? "rounds" : "instant", durN: rid2[3] ?? "" }));
  const sv = T.match(/when (?:the [\w\s-]+? is defeated|a close pc attacks [^,]+), (?:a|all) close pcs? must pass an? (\w+) roll or suffer (\w+)(?: and (\w+))? for (\d*d\d+|\d+) rounds?/i)
    ?? T.match(/when a close pc attacks [^,]+, they must pass an? (\w+) roll or suffer (\w+)(?: and (\w+))? for (\d*d\d+|\d+) rounds?/i);
  if (sv && AB[sv[1].toLowerCase()]) out.push(fxLine({ when: "always", kind: "mSave", opts: /attacks/i.test(sv[0]) ? "attacked" : "defeated", chosen: AB[sv[1].toLowerCase()],
    status: st(sv[2]), status2: st(sv[3]), dur: "rounds", durN: sv[4].toLowerCase() }));
  if (!sv && /^when (?:the [\w\s’'-]+? (?:is|are) defeated|defeated)|when it['’]s left with 0|when [\w\s’'-]+ is left with 0 hearts/i.test(T)) out.push(fxLine({ when: "always", kind: "mRemind" }));
  const firstT = t.match(/takes the first (\d+ )?turns? of combat/i);
  const afterEach = /a turn after every pc|performs \w+ after every pc['’]s turn/i.test(t);
  const onDamage = /every time it takes damage[^.]*plays a turn/i.test(t);
  const last = /always last in the initiative order/i.test(t);
  if (firstT || afterEach || onDamage || last) out.push(fxLine({ when: "always", kind: "mTurn", amount: firstT ? String(Number(firstT[1]) || 1) : "0",
    opts: afterEach ? "afterEach" : onDamage ? "onDamage" : last ? "last" : "none" }));
  const vs = o => fxLine({ when: "always", whose: "vsThis", ...o });
  if (/melee attacks against[^.]*have disadvantage/i.test(t)) out.push(vs({ kind: "dis", on: "melee" }));
  if (/ranged attacks against[^.]*have disadvantage/i.test(t)) out.push(vs({ kind: "dis", on: "ranged" }));
  if (/ranged attacks have -1|ranged attacks[^.]*-1/i.test(t)) out.push(vs({ kind: "rollBonus", amount: "-1", on: "ranged" }));
  if (/all attacks against it have -1/i.test(t)) out.push(vs({ kind: "rollBonus", amount: "-1", on: "attack" }));
  const neg = t.match(/[-−]1 to (dodge(?: and parry)?|parry)\b/i);
  if (neg) for (const a of neg[1].toLowerCase().split(" and ")) out.push(vs({ kind: "rollBonus", amount: "-1", on: a }));
  const disRolls = t.match(/((?:(?:dodge|parry|stealth) rolls?,?\s*(?:and\s*)?)+)against[^.]*have disadvantage/i);
  if (disRolls) for (const a of ["dodge", "parry", "stealth"]) if (new RegExp(a, "i").test(disRolls[1])) out.push(vs({ kind: "dis", on: a === "stealth" ? "ste" : a }));
  if (/parry rolls against the boss[^.]*disadvantage/i.test(t) && !out.some(l => l.on === "parry")) out.push(vs({ kind: "dis", on: "parry" }));
  if (/[-−]1 to initiative/i.test(t)) out.push(fxLine({ when: "always", kind: "rollBonus", amount: "-1", on: "initiative" }));
  const heavy = t.match(/heavy weapons deal \+(\d+) damage/i);
  if (heavy) out.push(vs({ kind: "weaponDamage", amount: heavy[1], weapon: "heavy" }));
  const regen = t.match(/recovers (\d+) hearts?/i);
  if (regen && /beginning of/i.test(t)) out.push(fxLine({ when: "always", kind: "regen", amount: regen[1] }));
  if (/(can['’]t|cannot) be knocked prone/i.test(t)) out.push(fxLine({ when: "always", kind: "rule", rule: "noProne" }));
  // elements: "resistant to all elements other than Light", "resistant to Fire", "weak to Fire"
  const res = t.match(/resist(?:ant|ance) to ([^.]+?)(?:,? and (?:has|is|weak|immune)|\.|$)/i);
  if (res) {
    let els = elementsIn(res[1]);
    const other = res[1].match(/other than (\w+)/i);
    if (other) els = els.filter(e => !elementsIn(other[1]).includes(e));
    if (/all elements/i.test(res[1]) && !other) out.push(fxLine({ when: "always", kind: "resist", element: "none" }));
    else for (const e of els) out.push(fxLine({ when: "always", kind: "resist", element: e }));
  }
  const weak = t.match(/weak (?:to|against) ([^.,]+)/i);
  if (weak) for (const e of elementsIn(weak[1])) out.push(fxLine({ when: "always", kind: "weak", element: e }));
  return out;
}

/* ---------------------------------------- actors */

const statusesOf = p => STATUS_KEYS.filter(k => bool(p[`st_${k}`]));
const abilitiesOf = p => Object.fromEntries(ABILITY_KEYS.map(k => [k, { value: Math.max(0, Math.min(20, int(p[k] ?? 7))) }]));
const zinOf = p => ({ green: nn(p.zin_green), blue: nn(p.zin_blue), red: nn(p.zin_red) });
const kinOf = v => (KINS[lower(v)] ? lower(v) : "other");

function monsterRows(table, special) {
  const P = special ? "s_" : "a_";
  return Object.entries(table ?? {}).filter(([, r]) => r && !r.$deleted).map(([id, r], i) => ({
    id: String(id).length === 16 ? String(id) : "",
    ...(special ? {} : { num: int(r.a_num ?? i + 1) }),
    name: String(r[`${P}name`] ?? ""), toHit: nn(r[`${P}hit`]), damage: dice(r[`${P}dmg`]),
    kind: ["normal", "red", "blue"].includes(lower(r[`${P}kind`])) ? lower(r[`${P}kind`]) : "normal",
    element: "monster", effect: String(r[`${P}effect`] ?? ""), noArmor: ignoresArmor(r[`${P}effect`]), stamina: special ? 1 : (bool(r[`${P}stam`]) ? 1 : 0), fx: []
  }));
}

/**
 * One old actor (content doc or a Foundry "Export Data" file) → { name, type, img, system, items (old docs),
 * featItems (new feat data, Monsters), statuses, legacyId, members (old ids, Party), prototypeToken }.
 */
export function actorFromCsb(doc, { lang = "en" } = {}) {
  const tpl = templateOf(doc), p = propsOf(doc), flags = doc.flags?.[LEGACY_FLAG] ?? {};
  const base = { name: String(doc.name ?? ""), img: doc.img || null, legacyId: doc._id ?? "", key: legacyKey(doc), items: doc.items ?? [], featItems: [], statuses: [], members: [] };
  const tok = doc.prototypeToken ?? null;
  if (tpl === "Champion") {
    const adv = flags.advancement ?? {};
    return { ...base, type: "champion", statuses: statusesOf(p), prototypeToken: tok, system: {
      origin: String(p.origin ?? ""), kin: kinOf(p.kin), abilities: abilitiesOf(p),
      ways: { primary: WAY_SOURCES.includes(lower(p.way1)) ? lower(p.way1) : "blade", secondary: WAY_SOURCES.includes(lower(p.way2)) ? lower(p.way2) : "" },
      hearts: { value: int(p.hearts), temp: nn(p.hearts_temp), bonus: int(p.hearts_bonus) },
      stamina: { value: nn(p.stamina), bonus: int(p.stamina_bonus) }, slotsBonus: int(p.slots_bonus),
      hope: { value: nn(p.hope) }, boon: { value: bool(p.boon) ? 1 : nn(p.boon) }, advancement: { made: nn(adv.made) },
      zin: zinOf(p), biography: String(p.appearance ?? p.biography ?? ""), notes: String(p.notes ?? "")
    } };
  }
  if (tpl === "NPC") {
    return { ...base, type: "npc", statuses: statusesOf(p), prototypeToken: tok, system: {
      kin: kinOf(p.kin), abilities: abilitiesOf(p), hearts: { value: nn(p.hearts) }, stamina: { value: nn(p.stamina) },
      disposition: ["friendly", "neutral", "hostile"].includes(lower(p.disposition)) ? lower(p.disposition) : "neutral",
      role: String(p.role ?? ""), kinFeat: String(p.kin_feat ?? ""), notes: String(p.notes ?? "")
    } };
  }
  if (tpl === "Monster") {
    const featItems = Object.values(p.mfeats ?? {}).filter(r => r && !r.$deleted && String(r.f_name ?? "").trim()).map(r => ({
      name: String(r.f_name), type: "feat", img: "icons/svg/upgrade.svg",
      system: { source: "other", way: "", mode: "passive", activation: "", description: r.f_text ? `<p>${String(r.f_text)}</p>` : "", fx: [], uses: { value: 0, max: 0, per: "none" } }
    }));
    return { ...base, type: "monster", featItems, prototypeToken: tok ?? { actorLink: false }, system: {
      threat: nn(p.threat), hearts: { value: nn(p.hearts), max: nn(p.hearts_max ?? p.hearts) }, armor: { value: nn(p.armor) },
      stamina: { value: nn(p.stamina), max: nn(p.stamina) }, actionMode: String(p.m_die) === "4" ? "d4" : "d6", affinity: elementOf(p.affinity),
      actions: monsterRows(p.actions, false), specials: monsterRows(p.specials, true), feats: [], notes: String(p.m_notes ?? "")
    } };
  }
  if (tpl === "Party") {
    const members = (flags.members ?? []).map(u => String(u).split(".").pop());
    return { ...base, type: "party", members, system: { zin: zinOf(p), journal: String(p.journal ?? "") } };
  }
  return null;
}

/**
 * Values an actor's own copy keeps when its item is taken from the compendium: equipped, worn, durability, quantity,
 * uses, expended, favourite. Returns a flat update object for `system`.
 */
export function ownValues(mapped) {
  const s = mapped?.system ?? {}, out = {};
  for (const k of ["equipped", "worn", "expended", "favorite", "quantity"]) if (k in s) out[k] = s[k];
  if (s.durability && s.durability.value !== null) out.durability = { value: s.durability.value, max: s.durability.max };
  return out;
}

/** Stable 16-character id from a text (same text → same id), for compendium documents and cross-links. */
export function stableId(text) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const s = String(text);
  let out = "";
  for (let r = 0; out.length < 16; r++) {
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = Math.imul(h2 ^ (c + r), 2246822519) >>> 0; }
    h1 = Math.imul(h1 ^ r, 16777619) >>> 0;
    out += A[h1 % 62] + A[h2 % 62] + A[(h1 >>> 8) % 62] + A[(h2 >>> 8) % 62];
  }
  return out.slice(0, 16);
}
