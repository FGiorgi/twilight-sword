/** Twilight Sword Actor. */
import { rollCheck, rollUnarmed, rollInitiative } from "../dice/roll.mjs";

export class TwsActor extends Actor {
  /** Monsters get unlinked prototype tokens; Champions linked. */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const linked = ["champion", "party"].includes(this.type);
    const changes = { "prototypeToken.actorLink": linked };
    if (this.type === "champion") changes["prototypeToken.disposition"] = CONST.TOKEN_DISPOSITIONS.FRIENDLY;
    // everyone can open a new party sheet (batch G): changes go through the GM
    if (this.type === "party" && !(data.ownership && "default" in data.ownership)) changes["ownership.default"] = CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
    this.updateSource(changes);
  }

  /**
   * Ability check (or Dodge/Parry with reason "dodge"/"parry").
   * @param {string} ability
   * @param {{dialog?:boolean, event?:Event, reason?:string, mod?:number, edge?:number, spendStamina?:boolean}} [options]
   */
  rollCheck(ability, options = {}) { return rollCheck(this, ability, options); }

  /** Unarmed attack (STR, 1D2 or 1D4 with STR 8+). */
  rollUnarmed(options = {}) { return rollUnarmed(this, options); }

  /** Initiative D12 (lowest first); sets the combatant's score in the active combat. */
  rollInitiativeCard() { return rollInitiative(this); }
}
