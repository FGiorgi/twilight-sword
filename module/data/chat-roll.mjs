/** ChatMessage type `roll`: machine-readable roll result (replaces the legacy hidden span). */
import { str, int, bool } from "./fields.mjs";

const { fields } = foundry.data;

export class RollMessageData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      kind: str("check", { blank: false, choices: ["check", "attack", "spell", "feat", "use", "initiative", "monster", "party", "rest", "defeat", "advance", "import", "consume", "parts", "notice", "journey", "join"] }),
      ability: str(""),
      itemUuid: str(""),
      target: int(0),            // target number (ability + modifiers)
      modifier: int(0),          // total modifier after the ±3 cap
      edge: str("none", { blank: false, choices: ["none", "advantage", "disadvantage"] }),
      advSources: new fields.ArrayField(str("")),
      disSources: new fields.ArrayField(str("")),
      result: int(0),            // kept D12
      outcome: str("", { choices: ["", "success", "failure", "critical", "fumble"] }),
      damage: new fields.SchemaField({ total: int(0), formula: str(""), element: str(""), doubled: bool(false) }),
      targets: new fields.SetField(new fields.DocumentUUIDField({ type: "Token" })),
      extra: new fields.ObjectField()
    };
  }
}
