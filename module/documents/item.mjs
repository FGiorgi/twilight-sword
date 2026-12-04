/** Twilight Sword Item. Every item stores its English name as flags.twilight-sword.key (EN/IT twins match). */
import { rollAttack, castSpell, postItem } from "../dice/roll.mjs";

export class TwsItem extends Item {
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (!foundry.utils.getProperty(data, "flags.twilight-sword.key")) {
      this.updateSource({ "flags.twilight-sword.key": data.name ?? this.name });
    }
  }

  /**
   * Use the item: weapons attack, spells are cast, feats and gear post their description.
   * Consumables come in a later version.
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
      default:
        ui.notifications.info("TWS.Sheet.later", { localize: true });
        return null;
    }
  }
}
