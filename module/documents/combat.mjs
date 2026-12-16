/** Twilight Sword Combat: Initiative is a D12, lowest acts first, Champions win ties (core p. 42). */
import { compareInitiative } from "../dice/rules.mjs";
import { rollInitiative } from "../dice/roll.mjs";
import { isFixed } from "../monster/fight.mjs";

export class TwsCombat extends Combat {
  /** Called unbound by Foundry (`sort(this._sortCombatants)`): must not use `this`. */
  _sortCombatants(a, b) {
    return compareInitiative(
      { id: a.id, initiative: Number.isFinite(a.initiative) ? a.initiative : null, champion: a.actor?.type === "champion" },
      { id: b.id, initiative: Number.isFinite(b.initiative) ? b.initiative : null, champion: b.actor?.type === "champion" }
    );
  }

  /** The tracker's dice buttons post our Initiative card instead of Foundry's. */
  async rollInitiative(ids, { updateTurn = true } = {}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const current = this.combatant;
    for (const id of ids) {
      const c = this.combatants.get(id);
      if (!c?.isOwner || isFixed(c)) continue; // a Monster's fixed turn order: not rolled (2026-12-16)
      if (c.actor) await rollInitiative(c.actor, { combatant: c });
      else await c.update({ initiative: (await new Roll("1d12").evaluate()).total });
    }
    // keep the turn on the same combatant
    if (updateTurn && current && this.started) {
      const turn = this.turns.findIndex(t => t.id === current.id);
      if (turn >= 0 && turn !== this.turn) await this.update({ turn });
    }
    return this;
  }
}
