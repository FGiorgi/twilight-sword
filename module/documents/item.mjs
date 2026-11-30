/** Twilight Sword Item. Every item stores its English name as flags.twilight-sword.key (EN/IT twins match). */
export class TwsItem extends Item {
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (!foundry.utils.getProperty(data, "flags.twilight-sword.key")) {
      this.updateSource({ "flags.twilight-sword.key": data.name ?? this.name });
    }
  }
}
