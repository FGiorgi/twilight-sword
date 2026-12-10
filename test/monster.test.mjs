import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../module/dice/monster-rules.mjs";
import * as R from "../module/dice/rules.mjs";
import * as fx from "../module/data/fx.mjs";

const acts = [{ num: 1, name: "Bite" }, { num: 2, name: "Pounce" }, { num: 3, name: "Howl" }, { num: 4, name: "Tear" }];

test("action die picks the numbered row (or the row at that place); nothing past the list", () => {
  assert.equal(M.dieSides("d4"), 4);
  assert.equal(M.dieSides("d6"), 6);
  assert.equal(M.actionByRoll(acts, 3), 2);
  assert.equal(M.actionByRoll([{ num: 0 }, { num: 0 }], 2), 1);
  assert.equal(M.actionByRoll(acts, 6), null);
});

test("rotation goes down the list and wraps; stored index kept inside the list", () => {
  assert.equal(M.nextIndex(acts, 0), 1);
  assert.equal(M.nextIndex(acts, 3), 0);
  assert.equal(M.clampIndex(acts, 9), 3);
  assert.equal(M.clampIndex([], 2), 0);
});

test("[n] to-hit: D12 ≤ n hits; no number = no roll", () => {
  assert.equal(M.toHit(9, 9), "success");
  assert.equal(M.toHit(10, 9), "failure");
  assert.equal(M.toHit(5, 0), "");
});

test("red can't be parried, blue can't be dodged; special cost at least 1", () => {
  assert.equal(M.canDefend("red", "parry"), false);
  assert.equal(M.canDefend("red", "dodge"), true);
  assert.equal(M.canDefend("blue", "dodge"), false);
  assert.equal(M.canDefend("normal", "parry"), true);
  assert.equal(M.specialCost({ stamina: 3 }), 3);
  assert.equal(M.specialCost({ stamina: 0 }), 1);
});

test("group key: same name = same group, Threat suffix ignored; threat names", () => {
  assert.equal(M.groupKey("Gloomhound"), M.groupKey("gloomhound (2/2)"));
  assert.notEqual(M.groupKey("Gloomhound"), M.groupKey("Bogoblin"));
  assert.equal(M.threatName("Gloomhound", 2, 3), "Gloomhound (2/3)");
  assert.equal(M.threatName("Gloomhound", 1, 1), "Gloomhound");
  assert.equal(M.reactionsLeft(2, 1), 1);
  assert.equal(M.reactionsLeft(1, 3), 0);
});

test("damage taken: weakness ×2, resistance ½ rounded up, both cancel, then Armor; never below 0", () => {
  assert.deepEqual(R.damageTaken(7, { armor: 1 }), { taken: 6, afterElement: 7, armor: 1, mult: "" });
  assert.equal(R.damageTaken(5, { element: "fire", weak: new Set(["fire"]), armor: 2 }).taken, 8);
  assert.equal(R.damageTaken(5, { element: "fire", resist: new Set(["fire"]), armor: 1 }).taken, 2);
  assert.equal(R.damageTaken(5, { element: "fire", weak: new Set(["fire"]), resist: new Set(["fire"]) }).taken, 5);
  assert.equal(R.damageTaken(5, { element: "", weak: new Set(["fire"]) }).taken, 5);
  assert.equal(R.damageTaken(2, { armor: 3 }).taken, 0);
  assert.equal(R.damageTaken(4, { element: "ice", resist: new Set(["none"]) }).taken, 2);
});

const line = o => ({ when: "always", kind: "adv", on: "all", amount: "", whose: "self", ...o });

test("feat lines: own rolls vs Champions' rolls against it; roll bonuses; initiative", () => {
  const items = [
    { type: "feat", name: "Hard to pin", system: { fx: [line({ kind: "rollBonus", amount: "-1", on: "dodge parry", whose: "vsThis" })] } },
    { type: "feat", name: "Shadowed", system: { fx: [line({ kind: "dis", on: "attack", whose: "vsThis" })] } },
    { type: "feat", name: "Pack hunter", system: { fx: [line({ kind: "rollBonus", amount: "-1", on: "initiative" })] } },
    { type: "feat", name: "Keen", system: { fx: [line({ kind: "adv", on: "per" })] } }
  ];
  assert.deepEqual(fx.lineEdges(items).map(e => e.label), ["Keen"]);
  assert.deepEqual(fx.lineEdges(items, "vsThis").map(e => e.label), ["Shadowed"]);
  assert.deepEqual(fx.lineMods(items, { ability: "agl", action: "dodge" }, "vsThis"), [{ value: -1, label: "Hard to pin" }]);
  assert.deepEqual(fx.lineMods(items, { ability: "str", action: "attack" }, "vsThis"), []);
  assert.deepEqual(fx.lineMods(items, { action: "initiative" }), [{ value: -1, label: "Pack hunter" }]);
  assert.equal(R.edgeMatches(["all"], { action: "initiative" }), false);
  assert.equal(R.edgeMatches(["initiative"], { action: "initiative" }), true);
});

test("reactions and element lines from feats and worn armor", () => {
  const items = [
    { type: "feat", system: { fx: [line({ kind: "reactions", amount: "1" })] } },
    { type: "armor", system: { worn: true, fx: [line({ when: "worn", kind: "resist", element: "fire" })] } },
    { type: "armor", system: { worn: false, fx: [line({ when: "worn", kind: "weak", element: "ice" })] } }
  ];
  assert.equal(fx.passiveBonuses(items).reactions, 1);
  const el = fx.elementLines(items);
  assert.deepEqual([...el.resist], ["fire"]);
  assert.deepEqual([...el.weak], []);
});

test("batch E: action effect lines become plans", () => {
  const base = fx.newLine("action");
  assert.equal(base.kind, "giveStatus");
  assert.equal(base.when, "used");
  assert.deepEqual(fx.linePlan(base), { type: "status", status: "prone", duration: { value: 1, units: "rounds", expiry: "roundStart" }, fight: false });
  // dice rounds are rolled outside and passed in
  assert.equal(fx.linePlan({ ...base, durN: "1D4" }, 3).duration.value, 3);
  assert.deepEqual(fx.linePlan({ ...base, dur: "fight" }), { type: "status", status: "prone", duration: null, fight: true });
  assert.deepEqual(fx.linePlan({ ...base, kind: "removeStatus", status: "fear" }), { type: "unstatus", status: "fear" });
  const adv = fx.linePlan({ ...base, kind: "dis", on: "attack", dur: "nextRoll" });
  assert.equal(adv.change, "twsDisadvantage");
  assert.equal(adv.key, "attack");
  assert.equal(adv.once, true);
  assert.equal(adv.duration, null);
  assert.deepEqual(fx.linePlan({ ...base, kind: "heal", amount: "1D6" }), { type: "heal", amount: "1D6" });
  assert.equal(fx.linePlan({ ...base, kind: "other", text: "Hides" }), null);
  assert.equal(fx.linePlan({ ...base, kind: "giveStatus", status: "" }), null);
  assert.deepEqual(fx.lineDuration({ dur: "days", durN: "2" }), { value: 2, units: "days" });
  assert.ok(fx.lineOnSelf({ who: "self" }));
  assert.ok(fx.ACTION_FX_KINDS.includes("giveStatus") && !fx.ACTION_FX_KINDS.includes("cast"));
});
