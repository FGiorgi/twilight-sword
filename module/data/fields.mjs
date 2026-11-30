/** Small schema helpers shared by the data models. */
import { ABILITY_KEYS, LIMITS } from "../config.mjs";

const f = () => foundry.data.fields;

export const int = (initial = 0, opts = {}) =>
  new (f().NumberField)({ required: true, nullable: false, integer: true, initial, ...opts });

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
  favoriteSort: int(0)
});
