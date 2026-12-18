/**
 * Twilight Sword constants. Labels are i18n keys (TWS.*), never raw text.
 * This file has no Foundry dependencies, so unit tests can import it.
 */

export const SYSTEM_ID = "twilight-sword";

/** Build { key: "TWS.<Group>.<key>" } from a list of keys. */
const labels = (group, keys) => Object.fromEntries(keys.map(k => [k, `TWS.${group}.${k}`]));

export const ABILITY_KEYS = ["str", "agl", "vit", "per", "wil", "kno", "cha", "ste"];
export const ABILITIES = Object.fromEntries(ABILITY_KEYS.map(k => [k, {
  label: `TWS.Ability.${k}.long`,
  abbr: `TWS.Ability.${k}.abbr`
}]));

export const KINS = labels("Kin", ["huma", "kedi", "pengu", "strix", "toluna", "aura", "groda", "dero", "other"]);
export const WAYS = labels("Way", ["blade", "magic", "light", "wild", "shadow", "song", "hammer", "shield"]);

/** Statuses (Active Effects with `statuses`). `helper` = not a rules status, but tracked the same way. */
export const STATUS_KEYS = ["poison", "stun", "confusion", "wound", "fear", "freeze", "blind", "silence", "burn", "ko", "prone"];
/** Only rules statuses ship with the system; spell/Way effects (e.g. Advantage) are content and come as Active Effects. */
export const HELPER_STATUS_KEYS = ["dead"];
export const STATUSES = labels("Status", [...STATUS_KEYS, ...HELPER_STATUS_KEYS]);

export const RANGES = labels("Range", ["close", "near", "far"]);
/** Element wheel order (core p. 88): each beats the next; light/darkness beat each other. */
export const ELEMENTS = labels("Element", ["none", "fire", "ice", "wind", "earth", "thunder", "water", "light", "darkness"]);

export const WEAPON_CATEGORIES = labels("WeaponCategory", ["melee", "ranged", "shield"]);
export const WEAPON_TRAITS = labels("WeaponTrait", ["accurate", "arcane", "boomerang", "defensive", "elemental", "finesse", "heavy", "magic", "small", "thrown", "twoHanded", "versatile"]);
export const WEAPON_ABILITIES = ["str", "agl", "per", "kno"];
/** Weapon families (for feats like "+2 damage with one family", phase 0.4). "" = none. */
export const WEAPON_FAMILIES = labels("WeaponFamily", ["sword", "axe", "spear", "hammer", "club", "staff", "dagger", "claw", "bow", "sling", "boomerang", "shield", "other"]);

export const SPELL_CATEGORIES = labels("SpellCategory", ["arcane", "blessing", "common"]);
export const FEAT_SOURCES = labels("FeatSource", ["way", "kin", "patron", "other"]);
export const FEAT_MODES = { active: "TWS.Sheet.active", passive: "TWS.Sheet.passive" };
export const DURA_TRACK = labels("DuraTrack", ["default", "on", "off"]);
export const USES_PER = labels("UsesPer", ["none", "round", "rest", "shortRest", "fight", "day"]);
export const GEAR_CATEGORIES = labels("GearCategory", ["item", "accessory", "magic", "ammunition", "other"]);
export const ARMOR_CATEGORIES = labels("ArmorCategory", ["clothing", "light", "medium", "heavy"]);
export const CONSUMABLE_CATEGORIES = labels("ConsumableCategory", ["food", "potion", "scroll", "other"]);
export const INGREDIENT_CATEGORIES = labels("IngredientCategory", ["ingredient", "component"]);
export const INGREDIENT_GROUPS = labels("IngredientGroup", ["mushroom", "fruit", "vegetable", "fish", "meat", "critter", "monsterPart", "other"]);
export const INGREDIENT_DICE = labels("IngredientDie", ["side", "d4", "d6", "d8", "d10", "d12"]);
export const INGREDIENT_PROPERTIES = labels("IngredientProperty", ["healthy", "invigorating", "spicy", "refreshing"]);

/* ---- Effect lines (items, spells, feats): when + what + target + details (item sheets, 2026-12-05) ---- */
/** When a line happens. "Moment" triggers need a target and, for lasting effects, a duration. */
export const FX_WHEN = labels("FxWhen", ["equipped", "worn", "always", "hit", "used", "success", "failure", "critFail", "shortRest", "applied", "until", "rolled"]);
export const FX_MOMENT = ["hit", "used", "success", "failure", "critFail"];
/** What a line does, and which detail fields it uses. last = lasting (needs a duration after a moment); once = may last for the next roll only. */
export const FX_KINDS = {
  heal:         { f: ["amount"] },
  /* foraging and crafting (2026-12-14): temporary Hearts (lost first) and immunity to an element */
  tempHearts:   { f: ["plus"] },
  stamina:      { f: ["amount"] },
  damage:       { f: ["amount", "element"] },
  extraDamage:  { f: ["amount", "element"] },
  armor:        { f: ["plus"], last: true },
  maxHearts:    { f: ["plus"], last: true },
  maxStamina:   { f: ["plus"], last: true },
  slots:        { f: ["plus"], last: true },
  adv:          { f: ["on"], last: true, once: true },
  dis:          { f: ["on"], last: true, once: true },
  rollBonus:    { f: ["plus", "on"], last: true, once: true },
  reactions:    { f: ["plus"], last: true },
  hot:          { f: ["level"], last: true },
  cold:         { f: ["level"], last: true },
  resist:       { f: ["element"], last: true },
  weak:         { f: ["element"], last: true },
  immune:       { f: ["element"], last: true },
  giveStatus:   { f: ["status"], last: true },
  removeStatus: { f: ["status"] },
  cast:         { f: ["spell"] },
  /* phase 0.4: feat automation */
  weaponDamage: { f: ["plus", "weapon"], last: true },
  critRange:    { f: ["plus", "weapon"] },
  critMult:     { f: ["plus", "weapon"] },
  rule:         { f: ["rule"] },
  regen:        { f: ["plus"] },
  ability:      { f: ["plus", "pick"] },
  learn:        { f: ["plus", "spellCat"] },
  /* phase 0.4 batch 2: a button on chat cards (second attack, reroll, double damage, no damage, attack back, Dodge/Parry without a reaction) */
  cardBtn:      { f: ["act", "cost", "weapon"] },
  /* Monster feats (automation round, 2026-12-16): Parry [N] / Dodge [N] against Champions' attacks (core p. 52) */
  mDefend:      { f: ["defend"] },
  /* when a fight starts: Threat X = Champions, Hearts per Champion, turn order */
  mThreatX:     { f: [] },
  mHearts:      { f: ["perPc"] },
  mTurn:        { f: ["turn"] },
  /* Monster events: riders on its damage, Champions' rolls, reminders when defeated */
  mRider:       { f: ["rider"] },
  mSave:        { f: ["save"] },
  mRemind:      { f: [] },
  /* thresholds and body parts: which part's defeat applies this feat, +Threat, a feat it loses */
  mPart:        { f: ["partName"] },
  mThreat:      { f: ["plus"] },
  mLose:        { f: ["featName"] },
  /* travel table rows (2026-12-18): everyone rolls an ability; a failure gives statuses and/or damage */
  check:        { f: ["check"] },
  /* spells (2026-12-18): repairs weapons as a blacksmith, free (Build, core p. 73, 97) */
  repair:       { f: [] },
  other:        { f: ["text"] }
};
/** Which weapons a weapon line is for (several = any of them; "meleeOneHanded" = both). "family" = the chosen family. */
export const FX_WEAPON = labels("FxWeapon", ["any", "melee", "ranged", "finesse", "small", "heavy", "meleeOneHanded", "twoHanded", "shield", "family"]);
/** Rule switches a feat can turn on. */
export const FX_RULES = labels("FxRule", ["castLight", "castMedium", "noWound", "heavyOne", "noArmorDis", "noProne", "spellOnes"]);
/** What a card button does. secondAttack: opts = which weapon (FX_SECOND); reroll: opts = which roll (FX_REROLL). need "hit" = after a hit only. */
export const FX_ACTS = labels("FxAct", ["secondAttack", "counter", "reroll", "double", "avoid", "freeParry", "freeDodge", "sneak"]);
/** Monster Parry/Dodge: once per Round (its reaction), any number, any number at −1 per try, one more for 1 Stamina. */
export const FX_DEFEND = labels("FxDefend", ["once", "many", "manyMinus", "stamina"]);
/** Monster turn order besides its first Turns (fight set-up, 2026-12-16). */
export const FX_TURN = labels("FxTurn", ["none", "afterEach", "last", "onDamage"]);
/** When a Monster asks the Champions for a roll (2026-12-16). */
export const FX_SAVE_ON = labels("FxSaveOn", ["defeated", "attacked", "applied"]);
export const FX_SECOND = labels("FxSecond", ["same", "small", "shield"]);
export const FX_REROLL = labels("FxReroll", ["check", "spell"]);
/** Conditions for passive lines: only while not in medium/heavy armor, or only in clothing (or no armor). */
export const FX_COND = { "": "TWS.FxCond.none", noMediumHeavy: "TWS.FxCond.noMediumHeavy", mediumHeavy: "TWS.FxCond.mediumHeavy", clothingOnly: "TWS.FxCond.clothingOnly" };
/** Spells a "learn" line offers. */
export const FX_SPELLCAT = labels("FxSpellCat", ["arcane", "blessing", "common", "any"]);
export const FX_KIND_LABELS = labels("FxKind", Object.keys(FX_KINDS));
export const FX_WHO = labels("FxWho", ["self", "one", "upTo", "all"]);
/** Whose rolls a passive Advantage/Disadvantage/bonus line on a feat changes: its owner's, or Champions' rolls against it (Monster feats). */
export const FX_WHOSE = { self: "TWS.FxWhose.self", vsThis: "TWS.FxWhose.vsThis" };
export const FX_WHOSE_KINDS = ["adv", "dis", "rollBonus"];
export const FX_OF = labels("FxOf", ["allies", "enemies", "creatures"]);
export const FX_WITHIN = { close: "TWS.Range.close", near: "TWS.Range.near", far: "TWS.Range.far", any: "TWS.FxWithin.any" };
/** Advantage/Disadvantage/bonus targets: the same keys the roll code reads (rules.parseTargets). */
export const FX_ON = { all: "TWS.FxOn.all", attack: "TWS.FxOn.attack", ranged: "TWS.FxOn.ranged", melee: "TWS.FxOn.melee", dodge: "TWS.Sheet.dodge", parry: "TWS.Sheet.parry", initiative: "TWS.Sheet.initiative",
  ...Object.fromEntries(ABILITY_KEYS.map(k => [k, `TWS.Ability.${k}.long`])) };
/** The book's durations (core p. 7 and its effects): Rounds take a number or dice, Days a number. Plus line-only units. */
export const DURATIONS = labels("Duration", ["instant", "rounds", "fight", "untilTime", "days", "nextRoll", "spell"]);
export const DURATION_COUNTED = ["rounds", "days"];
/** Which "when" each item type offers (feats: active ones may also have always-on lines). */
export function fxTriggers(type, system = {}) {
  switch (type) {
    case "weapon": return ["equipped", "hit", "used"];
    case "armor": return ["worn"];
    case "gear": return system.category === "ammunition" ? ["hit"] : ["used", "equipped"];
    case "consumable": return ["used"];
    case "action": return ["used"]; // Monster actions: applied by the GM from the card (batch E)
    case "travel": return ["rolled"]; // travel table rows (2026-12-18): when the row comes up
    case "spell": return ["success", "failure", "critFail"];
    case "feat": return system.mode === "active" ? ["used", "always", "shortRest"] : ["always", "shortRest"];
    default: return [];
  }
}

/** The Monster's action die (core p. 52). Rotation is fight state, not a sheet setting (batch D, 2026-12-06). */
export const MONSTER_ACTION_MODES = labels("ActionMode", ["d4", "d6"]);
/** An action's element: "monster" = the Monster's own affinity. */
export const ACTION_ELEMENTS = { monster: "TWS.Monster.elAsMonster", ...labels("Element", ["none", "fire", "ice", "wind", "earth", "thunder", "water", "light", "darkness"]) };
export const ACTION_KINDS = labels("ActionKind", ["normal", "red", "blue"]);
export const DISPOSITIONS = labels("Disposition", ["friendly", "neutral", "hostile"]);

/** Rules caps (core p. 19, 60, 62). */
export const LIMITS = {
  heartsBase: 10, heartsCap: 35,
  staminaBase: 3, staminaCap: 8,
  hopePerAdvancement: 4,
  maxEquipped: 3,
  abilityMin: 0, abilityMax: 20, abilityNormalMin: 5, abilityNormalMax: 10
};

/** Armor category → abilities that get Disadvantage (core p. 68). */
export const ARMOR_DISADVANTAGE = { clothing: [], light: [], medium: ["ste"], heavy: ["ste", "agl"] };

/** Status → abilities with Disadvantage (core p. 54). Blind also hits attacks and dodges; Prone attacks and parries (module/dice/rules.mjs). */
export const STATUS_DISADVANTAGE = { confusion: ["kno", "ste"], wound: ["str", "agl"], fear: ["wil", "cha"], blind: ["per"] };

export const TWS = {
  ABILITY_KEYS, ABILITIES, KINS, WAYS, STATUS_KEYS, HELPER_STATUS_KEYS, STATUSES, RANGES, ELEMENTS,
  WEAPON_CATEGORIES, WEAPON_TRAITS, WEAPON_ABILITIES, SPELL_CATEGORIES, FEAT_SOURCES, FEAT_MODES, USES_PER, DURA_TRACK,
  GEAR_CATEGORIES, ARMOR_CATEGORIES, CONSUMABLE_CATEGORIES, INGREDIENT_CATEGORIES, INGREDIENT_GROUPS,
  INGREDIENT_DICE, INGREDIENT_PROPERTIES, MONSTER_ACTION_MODES, ACTION_KINDS, DISPOSITIONS, LIMITS,
  FX_WHEN, FX_MOMENT, FX_KINDS, FX_KIND_LABELS, FX_WEAPON, FX_RULES, FX_ACTS, FX_DEFEND, FX_TURN, FX_SAVE_ON, FX_SECOND, FX_REROLL, FX_COND, FX_SPELLCAT, WEAPON_FAMILIES, FX_WHO, FX_WHOSE, FX_WHOSE_KINDS, ACTION_ELEMENTS, FX_OF, FX_WITHIN, FX_ON, DURATIONS, DURATION_COUNTED,
  ARMOR_DISADVANTAGE
};
