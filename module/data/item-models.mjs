/** Item TypeDataModels: weapon, spell, feat, gear, armor, consumable, ingredient. */
import {
  RANGES, ELEMENTS, WEAPON_CATEGORIES, WEAPON_TRAITS, WEAPON_ABILITIES, SPELL_CATEGORIES, FEAT_SOURCES, FEAT_MODES, USES_PER, DURA_TRACK,
  GEAR_CATEGORIES, ARMOR_CATEGORIES, CONSUMABLE_CATEGORIES, INGREDIENT_CATEGORIES, INGREDIENT_GROUPS,
  INGREDIENT_DICE, ABILITIES, WAYS, KINS, WEAPON_FAMILIES
} from "../config.mjs";
import { int, optInt, nonNeg, str, choice, bool, setOf, itemBase, fxLines, usesField } from "./fields.mjs";
import { migrateToFx, firstAmount } from "./fx.mjs";
import { DURATIONS } from "../config.mjs";

const { fields } = foundry.data;
const abilityChoice = (keys, initial) => str(initial, { blank: false, choices: keys });

export class WeaponData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Weapon"];

  /** Before 2026-12-04 an unset durability was 0/0 and there was an unused "enabled" flag. */
  static migrateData(source) {
    const d = source?.durability;
    // only old data (it has "enabled"): migrateData also sees partial updates, which must stay untouched
    if (d && "enabled" in d) {
      if (!d.value && !d.max) { d.value = null; d.max = null; }
      d.track ??= "default";
      delete d.enabled;
    }
    // a number typed before 2026-12-18 had no starting value: it becomes the starting value (repairs go up to it)
    if (d && d.value != null && d.max == null && "value" in d && "max" in d) d.max = d.value;
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(WEAPON_CATEGORIES, "melee"),
      range: choice(RANGES, "close"),
      damage: str("1d6"),
      /** "" = default from category/finesse (melee → STR, finesse → AGL, ranged → PER). */
      ability: str("", { choices: ["", ...WEAPON_ABILITIES] }),
      traits: setOf(WEAPON_TRAITS),
      /** sword, axe, …: for feats that favour one family (phase 0.4); "" = none */
      family: str("", { choices: ["", ...Object.keys(WEAPON_FAMILIES)] }),
      element: choice(ELEMENTS, "none"),
      damageBonus: int(0),
      /** value null = not rolled yet (rolled when the weapon lands on a Champion); 0 = broken. track: world setting, or on/off. */
      durability: new fields.SchemaField({
        value: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, max: 12, initial: null }),
        max: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, max: 12, initial: null }),
        track: choice(DURA_TRACK, "default"),
        /** an old weapon: −1 when its durability is rolled (p. 73) */
        old: bool(false),
        /** from a Monster's loot: −1; bought at a shop: +1 (p. 73; set by the loot chips, the drop pop-up and the shop) */
        loot: bool(false),
        shop: bool(false),
        /** repaired by a blacksmith or Build: no new repair until it loses durability (p. 73) */
        repaired: bool(false)
      }),
      /** Uses ammunition: which one is picked on the Champion sheet (itemId, kept out of the item sheet). */
      ammo: new fields.SchemaField({ uses: bool(false), itemId: str("") }),
      /** magic item (core p. 101): the uuid of the one Champion attuned to it ("" = nobody yet) */
      attunedTo: str(""),
      slots: nonNeg(1),
      zin: nonNeg(0),
      equipped: bool(false),
      /** A Versatile weapon held in both hands (core p. 62): counts as two-handed, +1 damage. */
      twoHands: bool(false),
      /** Effect lines (while equipped / on hit / when used) and the uses counter for "when used" lines. */
      fx: fxLines(),
      uses: usesField()
    };
  }
  /** The ability this weapon rolls with. */
  get rollAbility() {
    if (this.ability) return this.ability;
    if (this.category === "ranged") return "per";
    return this.traits.has("finesse") ? "agl" : "str";
  }
}

export class SpellData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Spell"];
  /** Before effect lines (2026-12-05): damage → an "on success" Damage line; free-text duration → unit + number. */
  static migrateData(source) {
    migrateToFx("spell", source);
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(SPELL_CATEGORIES, "arcane"),
      /** "" = no roll: the spell just happens (phase 0.4, old content "none") */
      ability: str("kno", { choices: ["", ...Object.keys(ABILITIES)] }),
      range: str(""),
      /** The book's durations: rounds (number or dice) and days take durN. */
      dur: choice(DURATIONS, "instant"),
      durN: str(""),
      expended: bool(false),
      /** "ignoring Armor": the target's Armor doesn't lower the damage */
      noArmor: bool(false),
      /** Effect lines by outcome; effect/failure/critFailure stay as the text the card prints. */
      fx: fxLines(),
      effect: str(""),
      failure: str(""),
      critFailure: str("")
    };
  }
  /** Damage rolled with the cast: the first "on success" Damage line. */
  get damageFormula() { return firstAmount(this.fx, ["damage"], "success"); }
}

/** Origin (Champion creator, user 2026-12-19): a name and a description; the creator copies the name to the Champion. */
export class OriginData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Origin"];
  static defineSchema() { return { ...itemBase() }; }
}

export class FeatData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Feat"];

  /** Feats made before the Active/Passive choice (2026-12-04): active if they had an activation or uses. */
  static migrateData(source) {
    if (source && source.mode === undefined) source.mode = (source.activation || source.uses?.max) ? "active" : "passive";
    migrateToFx("feat", source);   // old Hearts/Stamina/Slots bonuses → "always" lines (2026-12-05)
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      ...itemBase(),
      source: choice(FEAT_SOURCES, "way"),
      way: str("", { choices: ["", ...Object.keys(WAYS)] }),   // which Way offers it (Advancement list, 2026-12-14)
      /** Champion creator (2026-12-18): which Kin a kin feat belongs to, and "only one Champion of this Kin per party" (a warning) */
      kin: str("", { choices: ["", ...Object.keys(KINS)] }),
      onePerParty: bool(false),
      mode: choice(FEAT_MODES, "passive"),
      activation: str(""),
      uses: usesField(),
      fx: fxLines(),
      /** Monster feats (2026-12-16): a threshold or a body part happened ("After" lines on, "Until" lines off); lost = counts for nothing */
      applied: bool(false),
      lost: bool(false),
      /** A Monster threshold (2026-12-17): when its Hearts drop to N or less. Empty = not a threshold. */
      atHearts: optInt({ min: 0 })
    };
  }
}

export class GearData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Gear"];
  /** Before effect lines (2026-12-05): the free-text dice / "applies to" become an Other line. */
  static migrateData(source) {
    migrateToFx("gear", source);
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(GEAR_CATEGORIES, "item"),
      quantity: nonNeg(1),
      slots: nonNeg(1),
      stack: nonNeg(1, { min: 1 }),
      zin: nonNeg(0),
      equipped: bool(false),
      rod: bool(false),   // a fishing rod: Forage choices that need one (2026-12-17)
      /** magic item (core p. 101): the uuid of the one Champion attuned to it ("" = nobody yet) */
      attunedTo: str(""),
      fx: fxLines(),
      uses: usesField()
    };
  }
}

export class ArmorData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Armor"];
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(ARMOR_CATEGORIES, "clothing"),
      value: nonNeg(0, { max: 3 }),
      slots: nonNeg(1),
      zin: nonNeg(0),
      worn: bool(false),
      endure: new fields.SchemaField({ hot: nonNeg(0), cold: nonNeg(0) }),
      resist: setOf(ELEMENTS),
      weak: setOf(ELEMENTS),
      fx: fxLines()
    };
  }
  /** Only clothing allows casting spells (core p. 68). */
  get allowsCasting() { return this.category === "clothing"; }
}

export class ConsumableData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Consumable"];
  /** Before effect lines (2026-12-05): dice → a Heal (or Stamina) line, effect text → an Other line. */
  static migrateData(source) {
    migrateToFx("consumable", source);
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(CONSUMABLE_CATEGORIES, "food"),
      quantity: nonNeg(1),
      uses: new fields.SchemaField({ value: nonNeg(1), max: nonNeg(1) }),
      fx: fxLines(),
      slots: nonNeg(1),
      stack: nonNeg(1, { min: 1 }),
      zin: nonNeg(0),
      equipped: bool(false)
    };
  }
}

/** Ingredients (cooking) and components (brewing; includes monster parts and critters). No slots (core p. 60, 76–79). */
export class IngredientData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Ingredient"];
  static defineSchema() {
    return {
      ...itemBase(),
      category: choice(INGREDIENT_CATEGORIES, "ingredient"),
      group: choice(INGREDIENT_GROUPS, "mushroom"),
      die: choice(INGREDIENT_DICE, "d4"),
      // the four built-in ids or a GM's extra property (Rule tables, system.md §11.30)
      properties: new foundry.data.fields.SetField(new foundry.data.fields.StringField({ blank: false })),
      quantity: nonNeg(1),
      zin: nonNeg(0)
    };
  }
}
