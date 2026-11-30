/** Twilight Sword Actor. Roll methods arrive after the sheet mock-up is approved. */
export class TwsActor extends Actor {
  /** Monsters get unlinked prototype tokens; Champions linked. */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const linked = ["champion", "party"].includes(this.type);
    const changes = { "prototypeToken.actorLink": linked };
    if (this.type === "champion") changes["prototypeToken.disposition"] = CONST.TOKEN_DISPOSITIONS.FRIENDLY;
    this.updateSource(changes);
  }
}
