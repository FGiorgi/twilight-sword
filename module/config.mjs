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

export const SPELL_CATEGORIES = labels("SpellCategory", ["arcane", "blessing", "common"]);
export const FEAT_SOURCES = labels("FeatSource", ["way", "kin", "patron", "other"]);
export const FEAT_MODES = { active: "TWS.Sheet.active", passive: "TWS.Sheet.passive" };
export const DURA_TRACK = labels("DuraTrack", ["default", "on", "off"]);
export const USES_PER = labels("UsesPer", ["none", "rest", "shortRest", "fight", "day"]);
export const GEAR_CATEGORIES = labels("GearCategory", ["item", "accessory", "magic", "ammunition", "other"]);
export const ARMOR_CATEGORIES = labels("ArmorCategory", ["clothing", "light", "medium", "heavy"]);
export const CONSUMABLE_CATEGORIES = labels("ConsumableCategory", ["food", "potion", "scroll", "other"]);
export const INGREDIENT_CATEGORIES = labels("IngredientCategory", ["ingredient", "component"]);
export const INGREDIENT_GROUPS = labels("IngredientGroup", ["mushroom", "fruit", "vegetable", "fish", "meat", "critter", "monsterPart", "other"]);
export const INGREDIENT_DICE = labels("IngredientDie", ["side", "d4", "d6", "d8", "d10", "d12"]);
export const INGREDIENT_PROPERTIES = labels("IngredientProperty", ["healthy", "invigorating", "spicy", "refreshing"]);

export const MONSTER_ACTION_MODES = labels("ActionMode", ["d4", "d6", "rotation"]);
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
  ARMOR_DISADVANTAGE
};
