/** Actor TypeDataModels: champion, npc, monster, party. */
import { KINS, WAYS, MONSTER_ACTION_MODES, ACTION_KINDS, ACTION_ELEMENTS, ELEMENTS, DISPOSITIONS, ABILITY_KEYS } from "../config.mjs";
import { int, nonNeg, str, choice, bool, html, pool, abilities, zin, fxLines } from "./fields.mjs";
import * as derive from "./derive.mjs";
import { collectEdges } from "./effects.mjs";
import { passiveBonuses, lineEdges, activeRules } from "./fx.mjs";
import { isBroken } from "./durability.mjs";

const { fields } = foundry.data;

/** Plain view of embedded items for the pure derive functions. */
const plainItems = actor => (actor?.items?.contents ?? []).map(i => ({
  type: i.type, name: i.name, uuid: i.uuid, system: i.system, broken: isBroken(i)
}));

/** Shared derived data for creatures with abilities (Champion, NPC). */
function prepareCreature(model, { withAdvancement }) {
  const actor = model.parent;
  const items = plainItems(actor);
  // feats (always), equipped weapons/gear and worn armor: Max Hearts / Max Stamina / slots / Armor lines
  const bonus = passiveBonuses(items);
  const ab = model.abilities;
  // rule switches from feats (phase 0.4): castLight, noWound, heavyOne, noArmorDis, noProne …
  model.rules = activeRules(items);

  model.hearts.max = derive.heartsMax(ab.vit.value, bonus.hearts + (model.hearts.bonus ?? 0));
  model.stamina.max = derive.staminaMax(bonus.stamina + (model.stamina.bonus ?? 0));

  const armor = derive.wornArmor(items);
  // reactions (core p. 47): 1, more with "Reactions +N" lines or effects on system.reactions.bonus
  if (model.reactions) {
    model.reactions.max = Math.max(0, 1 + bonus.reactions + (Number(model.reactions.bonus) || 0));
    model.reactions.value = Math.max(0, model.reactions.max - (Number(model.reactions.used) || 0));
  }

  model.armor = { value: (armor ? Number(armor.system.value) || 0 : 0) + bonus.armor + (model.armorBonus ?? 0),
    category: armor?.system.category ?? null, name: armor?.name ?? "" };

  const sl = derive.slots(ab.str.value, items, bonus.slots + (model.slotsBonus ?? 0));
  model.slots = { max: sl.max, used: sl.used };
  model.encumbered = sl.encumbered;
  model.equipped = derive.equippedCount(items, model.equipSlots, { heavyOne: model.rules.has("heavyOne") });

  // Active Effects plus passive Advantage/Disadvantage lines on feats and equipped/worn items
  model.edges = actor ? [...collectEdges(actor), ...lineEdges(items)] : [];
  const sources = derive.edgeSources({ armorCategory: model.armor.category, encumbered: model.encumbered,
    statuses: actor?.statuses ?? new Set(), edges: model.edges, noArmorDis: model.rules.has("noArmorDis") });
  for (const k of ABILITY_KEYS) {
    ab[k].advSources = sources[k].adv;
    ab[k].disSources = sources[k].dis;
    ab[k].adv = sources[k].adv.length;
    ab[k].dis = sources[k].dis.length;
  }

  if (withAdvancement) Object.assign(model.advancement, derive.advancement(model.hope.value, model.advancement.made));
}

/** Fields shared by Champion and NPC. */
const creatureSchema = () => ({
  kin: choice(KINS, "huma"),
  abilities: abilities(7),
  /** Champions' Hearts can go below 0 (core p. 49); NPCs stop at 0 (p. 117), enforced where Hearts change. */
  hearts: new fields.SchemaField({ value: int(17), max: nonNeg(17), temp: nonNeg(0), bonus: int(0) }),
  stamina: new fields.SchemaField({ value: nonNeg(3), max: nonNeg(3), bonus: int(0) }),
  /** Extra Armor from effects (Active Effects can target system.armorBonus). */
  armorBonus: int(0),
  slotsBonus: int(0),
  initiative: new fields.SchemaField({ bonus: int(0) }),
  zin: zin(),
  /** Short Rest taken since the last Rest (core p. 57: once between Rests); cleared by a Rest */
  rest: new fields.SchemaField({ shortUsed: bool(false) }),
  biography: html(),
  notes: html()
});

export class ChampionData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Champion"];
  static defineSchema() {
    return {
      ...creatureSchema(),
      origin: str(""),
      ways: new fields.SchemaField({ primary: choice(WAYS, "blade"), secondary: str("", { choices: ["", ...Object.keys(WAYS)] }) }),
      hope: new fields.SchemaField({ value: int(1) }), // Last HOPE can take it below 0 (core p. 35)
      boon: new fields.SchemaField({ value: nonNeg(0) }),
      advancement: new fields.SchemaField({ made: nonNeg(0) }),
      /** how many equip slots (3 by the book; the GM can change it, user 2026-12-04) */
      equipSlots: nonNeg(3, { min: 1, max: 12 }),
      /** reactions used since the start of this Champion's last Turn (max and value are derived) */
      reactions: new fields.SchemaField({ used: nonNeg(0), bonus: int(0) })
    };
  }
  prepareDerivedData() { prepareCreature(this, { withAdvancement: true }); }
}

export class NpcData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Npc"];
  static defineSchema() {
    return {
      ...creatureSchema(),
      disposition: choice(DISPOSITIONS, "neutral"),
      role: str(""),
      kinFeat: str(""),
      /** reactions used since the start of this NPC's last Turn, like a Champion's (batch G) */
      reactions: new fields.SchemaField({ used: nonNeg(0), bonus: int(0) })
    };
  }
  prepareDerivedData() { prepareCreature(this, { withAdvancement: false }); }
}

/** One monster action / special action row. */
const actionSchema = withNum => new fields.SchemaField({
  id: str("", { blank: true }),
  ...(withNum ? { num: int(1, { min: 0 }) } : {}),
  name: str(""),
  toHit: nonNeg(0),          // 0 = no to-hit roll (auto damage, Champion may Dodge/Parry)
  damage: str(""),           // "" = no damage
  kind: choice(ACTION_KINDS, "normal"),
  element: choice(ACTION_ELEMENTS, "monster"),
  /** "ignoring Armor": the target's Armor doesn't lower the damage */
  noArmor: bool(false),
  effect: str(""),
  /** special actions: Stamina cost (core p. 52; any number, user 2026-12-06) */
  stamina: nonNeg(withNum ? 0 : 1),
  /** effect lines the GM applies from the card (batch E): statuses, Advantage, … on the targets or itself */
  fx: fxLines()
});

/** Old Monster data: boolean "stamina" on actions (→ cost), "rotation" as action mode (→ D6; rotation is fight state). */
function migrateMonster(src) {
  if (!src || typeof src !== "object") return src;
  if (src.actionMode === "rotation") src.actionMode = "d6";
  for (const [list, def] of [["actions", 0], ["specials", 1]]) {
    for (const a of Array.isArray(src[list]) ? src[list] : []) {
      if (a && typeof a.stamina === "boolean") a.stamina = a.stamina ? 1 : def;
    }
  }
  return src;
}

export class MonsterData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Monster"];
  static migrateData(source) {
    migrateMonster(source);
    return super.migrateData(source);
  }
  static defineSchema() {
    return {
      threat: nonNeg(1),
      hearts: pool(5, 5),
      armor: new fields.SchemaField({ value: nonNeg(0) }),
      stamina: new fields.SchemaField({ value: nonNeg(0), max: nonNeg(0) }),
      /** reactions (batch G: some Monsters dodge, parry or do other things as reactions); max/value derived */
      reactions: new fields.SchemaField({ used: nonNeg(0), bonus: int(0) }),
      actionMode: choice(MONSTER_ACTION_MODES, "d6"),
      affinity: choice(ELEMENTS, "none"),
      actions: new fields.ArrayField(actionSchema(true)),
      specials: new fields.ArrayField(actionSchema(false)),
      /** old name + text feats: turned into Feat items by the GM on load (module/monster/turn.mjs), then emptied */
      feats: new fields.ArrayField(new fields.SchemaField({ id: str(""), name: str(""), text: str("") })),
      notes: html()
    };
  }
  prepareDerivedData() {
    const items = plainItems(this.parent);
    const bonus = passiveBonuses(items);
    this.rules = activeRules(items);
    this.reactions.max = Math.max(0, 1 + bonus.reactions + (Number(this.reactions.bonus) || 0));
    this.reactions.value = Math.max(0, this.reactions.max - (Number(this.reactions.used) || 0));
  }
}

export class PartyData extends foundry.abstract.TypeDataModel {
  static LOCALIZATION_PREFIXES = ["TWS.Party"];
  static defineSchema() {
    return {
      members: new fields.SetField(new fields.DocumentUUIDField({ type: "Actor" })),
      zin: zin(),
      journal: html(),
      background: new fields.FilePathField({ categories: ["IMAGE"], required: false, nullable: true, initial: null }),
      // Journey (approved mock-up journey v2, 2026-12-16): kept per party, so each campaign resumes where it was left
      journey: new fields.SchemaField({
        leader: str(), guide: str(),
        table: str(),   // travel table key ("" = the core travel table)
        die: new fields.NumberField({ integer: true, initial: 12, choices: [12, 10, 8, 6, 4] }),
        day: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
        roll: nonNeg(0), left: nonNeg(0),
        weather: new fields.SchemaField({
          type: new fields.StringField({ initial: "", blank: true, choices: ["", "hot", "cold", "storm"] }),
          level: new fields.NumberField({ integer: true, min: 1, max: 4, initial: 1 }),
          noHit: new fields.ArrayField(new fields.StringField()),   // Champions lightning can't hit (GM)
          thunder: new fields.NumberField({ integer: true, initial: 20, choices: [20, 12, 10, 8, 6, 4] })
        }),
        countdowns: new fields.ArrayField(new fields.SchemaField({
          id: str(), name: str(), worked: new fields.BooleanField({ initial: false }),
          die: new fields.NumberField({ integer: true, initial: 20, choices: [20, 12, 10, 8, 6, 4] })
        }))
      })
    };
  }
}
