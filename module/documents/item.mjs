/** Twilight Sword Item. Every item stores its English name as flags.twilight-sword.key (EN/IT twins match). */
import { rollAttack, castSpell, postItem, determineDurability } from "../dice/roll.mjs";
import { duraTracked } from "../sheets/item-view.mjs";
import { useConsumable, eatRaw } from "../craft/consume.mjs";

/** Chat line for a durability rolled during creation (the roll itself isn't kept, so show the result). */
function postDurability(item) {
  try {
    const flavor = game.i18n.format("TWS.DuraWhy.flavor", { name: foundry.utils.escapeHTML(item.name), value: item.system.durability.value });
    ChatMessage.create({ content: `<p>${flavor}</p>`, speaker: ChatMessage.getSpeaker({ actor: item.parent }) });
  } catch (err) { console.error("twilight-sword | durability", err); }
}

export class TwsItem extends Item {
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // an Origin never sits on an actor: dropped on a Champion it becomes its Origin text (user, 2026-12-19)
    if (this.type === "origin" && this.parent) {
      if (this.parent.type === "champion" && this.parent.isOwner) this.parent.update({ "system.origin": this.name });
      return false;
    }
    if (!foundry.utils.getProperty(data, "flags.twilight-sword.key")) {
      this.updateSource({ "flags.twilight-sword.key": data.name ?? this.name });
    }
    // durability is rolled when a weapon without one lands on a Champion (p. 73; user, 2026-12-04)
    if (this.type === "weapon" && this.parent?.type === "champion" && this.system.durability?.value == null) {
      await determineDurability(this, { source: true });
      options.twsDuraRolled = true;
    }
  }

  /**
   * Durability bookkeeping (p. 73, 2026-12-18): losing durability ends "repaired" (it may be repaired again); a number
   * typed on a weapon with no starting value becomes its starting value.
   */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    if (this.type !== "weapon") return;
    const v = foundry.utils.getProperty(changes, "system.durability.value");
    if (v === undefined || v === null) return;
    const d = this.system.durability ?? {};
    if (d.value != null && v < d.value && d.repaired) foundry.utils.setProperty(changes, "system.durability.repaired", false);
    const newMax = foundry.utils.getProperty(changes, "system.durability.max");
    const max = newMax === undefined ? d.max : newMax;
    // no max yet, or a current above it: the max follows
    if (max == null || v > max) foundry.utils.setProperty(changes, "system.durability.max", v);
  }

  _onCreate(data, options, userId) {
    super._onCreate(data, options, userId);
    if (options.twsDuraRolled && game.user.id === userId && duraTracked(this)) postDurability(this);
  }

  /**
   * Use the item: weapons attack, spells are cast, feats and gear post their description, consumables apply their
   * "when used" lines, raw fruit and vegetables are eaten (1 Heart).
   * @param {{dialog?:boolean, event?:Event}} [options]
   */
  async use(options = {}) {
    const actor = this.actor;
    if (!actor) return null;
    switch (this.type) {
      case "weapon": return rollAttack(actor, this, options);
      case "spell": return castSpell(actor, this, options);
      case "feat":
      case "gear": return postItem(actor, this);
      case "consumable": return useConsumable(actor, this, options);
      case "ingredient": return eatRaw(actor, this);
      default:
        ui.notifications.info("TWS.Sheet.later", { localize: true });
        return null;
    }
  }
}
