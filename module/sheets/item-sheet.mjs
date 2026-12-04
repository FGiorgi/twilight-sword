/**
 * Simple item sheet for phase 0.1 (user decision 2026-12-03): name, picture and every field of the item type,
 * built from the data model. The designed item sheets come in phase 0.2.
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

/** Label maps for fields with choices, per item type (field path → CONFIG map or "abilities"). */
const CHOICES = {
  weapon: { category: TWS.WEAPON_CATEGORIES, range: TWS.RANGES, ability: "abilities", traits: TWS.WEAPON_TRAITS, element: TWS.ELEMENTS, "durability.track": TWS.DURA_TRACK },
  spell: { category: TWS.SPELL_CATEGORIES, ability: "abilities" },
  feat: { source: TWS.FEAT_SOURCES, mode: TWS.FEAT_MODES, "uses.per": TWS.USES_PER },
  gear: { category: TWS.GEAR_CATEGORIES },
  armor: { category: TWS.ARMOR_CATEGORIES, resist: TWS.ELEMENTS, weak: TWS.ELEMENTS },
  consumable: { category: TWS.CONSUMABLE_CATEGORIES },
  ingredient: { category: TWS.INGREDIENT_CATEGORIES, group: TWS.INGREDIENT_GROUPS, die: TWS.INGREDIENT_DICE, properties: TWS.INGREDIENT_PROPERTIES }
};
/** Fields not shown as plain inputs (description has its own editor; favourites are handled on the Champion sheet). */
const SKIP = new Set(["description", "favorite", "favoriteSort", "ammo.itemId"]);

export class TwsItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["tws-item-sheet"],
    position: { width: 520, height: 640 },
    window: { resizable: true },
    form: { submitOnChange: true }
  };

  /** The player's System theme setting wins over Foundry's (see module/theme.mjs). */
  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  static PARTS = {
    sheet: { template: `systems/${SYSTEM_ID}/templates/item/item-sheet.hbs`, scrollable: [".tws-item-body"] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item, i18n = game.i18n;
    const map = CHOICES[item.type] ?? {};
    const groups = [];
    const walk = (schema, prefix) => {
      for (const [name, field] of Object.entries(schema.fields)) {
        const path = prefix ? `${prefix}.${name}` : name;
        if (SKIP.has(path)) continue;
        if (field instanceof foundry.data.fields.SchemaField) { walk(field, path); continue; }
        const value = foundry.utils.getProperty(item.system, path);
        const input = { value: field instanceof foundry.data.fields.SetField ? [...(value ?? [])] : value, name: `system.${path}` };
        const src = map[path];
        if (src === "abilities") {
          input.choices = Object.fromEntries(Object.keys(TWS.ABILITIES).map(k => [k, i18n.localize(`TWS.Ability.${k}.long`)]));
          if (item.type === "weapon") input.choices = { "": i18n.localize("TWS.Field.abilityDefault"),
            ...Object.fromEntries(TWS.WEAPON_ABILITIES.map(k => [k, i18n.localize(`TWS.Ability.${k}.long`)])) };
        } else if (src) {
          input.choices = Object.fromEntries(Object.entries(src).map(([k, v]) => [k, i18n.localize(v)]));
        }
        if (field instanceof foundry.data.fields.SetField) input.type = "checkboxes";
        // a nullable number (durability: empty = not rolled yet) gets a plain box that can be left empty, not a slider
        if (field instanceof foundry.data.fields.NumberField && field.nullable) {
          input.input = (f, cfg) => foundry.applications.fields.createNumberInput({ ...cfg, min: f.min, max: f.max, step: 1 });
        }
        const label = i18n.localize(`TWS.Field.${path}`);
        groups.push(field.toFormGroup({ label, classes: ["tws-field-row"] }, input).outerHTML);
      }
    };
    walk(item.system.schema, "");
    context.fieldGroups = groups;
    context.typeLabel = i18n.localize(`TYPES.Item.${item.type}`);
    context.descriptionHTML = await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description ?? "", {
      secrets: item.isOwner, relativeTo: item
    });
    return context;
  }
}
