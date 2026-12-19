/** Small schema helpers shared by the data models. */
import { ABILITY_KEYS, LIMITS, FX_WHEN, FX_KINDS, FX_WHO, FX_WHOSE, FX_OF, FX_WITHIN, FX_ON, DURATIONS, ELEMENTS, STATUSES, USES_PER } from "../config.mjs";

const f = () => foundry.data.fields;

export const int = (initial = 0, opts = {}) =>
  new (f().NumberField)({ required: true, nullable: false, integer: true, initial, ...opts });

/** A whole number that can be empty (null). */
export const optInt = (opts = {}) => new (f().NumberField)({ required: false, nullable: true, integer: true, initial: null, ...opts });

export const nonNeg = (initial = 0, opts = {}) => int(initial, { min: 0, ...opts });

export const str = (initial = "", opts = {}) =>
  new (f().StringField)({ required: true, blank: true, initial, ...opts });

/** A StringField limited to the keys of a CONFIG label map. */
export const choice = (map, initial, opts = {}) =>
  new (f().StringField)({ required: true, blank: false, choices: Object.keys(map), initial: initial ?? Object.keys(map)[0], ...opts });

export const bool = (initial = false) => new (f().BooleanField)({ initial });
export const html = () => new (f().HTMLField)({ required: true, blank: true });

export const setOf = map => new (f().SetField)(new (f().StringField)({ choices: Object.keys(map) }));

/** { value, max } pool; max is stored only so token bars see it, and is overwritten when derived. */
export const pool = (value = 0, max = 0) => new (f().SchemaField)({ value: nonNeg(value), max: nonNeg(max) });

/** abilities.<key>.value, stored 0–20. adv/dis counts and sources are derived. */
export const abilities = (initial = 7) => new (f().SchemaField)(Object.fromEntries(ABILITY_KEYS.map(k => [k,
  new (f().SchemaField)({ value: int(initial, { min: LIMITS.abilityMin, max: LIMITS.abilityMax }) })
])));

export const zin = () => new (f().SchemaField)({ green: nonNeg(), blue: nonNeg(), red: nonNeg() });

/** Fields every item has. */
export const itemBase = () => ({
  description: html(),
  favorite: bool(false),
  favoriteSort: int(0),
  /** the GM's own creation (user, 2026-12-19): the Champion creator can show official, homebrew or both */
  homebrew: bool(false)
});

/** Effect lines (see module/data/fx.mjs). Amounts and dice stay text ("3", "1D6"); the spell is a document UUID. */
export const fxLines = () => new (f().ArrayField)(new (f().SchemaField)({
  when: choice(FX_WHEN, "used"),
  kind: str("heal", { blank: false, choices: Object.keys(FX_KINDS) }),
  who: choice(FX_WHO, "self"),
  /** passive Advantage/Disadvantage/bonus: the owner's rolls, or Champions' rolls against it (Monster feats) */
  whose: choice(FX_WHOSE, "self"),
  of: choice(FX_OF, "enemies"),
  within: choice(FX_WITHIN, "near"),
  count: nonNeg(2),
  amount: str(""),
  element: choice(ELEMENTS, "none"),
  on: choice(FX_ON, "all"),
  /** a status; "remove" lines may also say anyNotKo / any / allNotKo / all (food and potions, 2026-12-14) */
  status: str("poison", { blank: true, choices: ["", ...Object.keys(STATUSES), "anyNotKo", "any", "allNotKo", "all"] }),
  spell: str(""),
  dur: choice(DURATIONS, "rounds"),
  durN: str(""),
  text: str(""),
  /* phase 0.4 */
  weapon: str(""),     // FX_WEAPON keys, space-separated
  rule: str(""),       // FX_RULES key
  cond: str(""),       // FX_COND key
  opts: str(""),       // what a choice offers: ability keys, weapon families, or a spell category
  chosen: str(""),     // what was chosen ("" = still to choose)
  alt: str(""),        // lines with the same alt are alternatives: only the picked one counts
  picked: bool(false),
  /* phase 0.4 batch 2: card buttons */
  act: str(""),        // FX_ACTS key
  need: str(""),       // "hit" = only after a hit
  /* Monster feats (2026-12-16) */
  dmg: str(""),        // Monster Parry/Dodge: damage dealt to the attacker when it works ("1d6")
  base: str(""),       // Monster Hearts per Champion: the base ("" = the card's Hearts)
  status2: str(""),    // Monster roll: a second status on a failure
  /* magic items (2026-12-19, core p. 101): a "cast" line on a weapon or gear was used since the last Rest */
  spent: bool(false),
  /** the item's own copy of the spell (its data, no id): edited from the item, used when cast (user, 2026-12-19) */
  data: new (f().ObjectField)({ required: false, nullable: true, initial: null })
}));

/** Uses counter for items that do something when used (weapons, gear). */
export const usesField = (value = 0, max = 0) => new (f().SchemaField)({ value: nonNeg(value), max: nonNeg(max), per: choice(USES_PER, "none") });
