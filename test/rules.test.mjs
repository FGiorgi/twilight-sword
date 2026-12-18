import { test } from "node:test";
import assert from "node:assert/strict";
import * as r from "../module/dice/rules.mjs";
import { edgeSources } from "../module/data/derive.mjs";

test("modifier is capped at ±3", () => {
  assert.equal(r.capMod(5), 3);
  assert.equal(r.capMod(-4), -3);
  assert.equal(r.capMod(2), 2);
  assert.equal(r.capMod("x"), 0);
});

test("Advantage and Disadvantage never stack: any of both = Neutral", () => {
  assert.equal(r.resolveEdge([], []), "none");
  assert.equal(r.resolveEdge(["a"], []), "advantage");
  assert.equal(r.resolveEdge(["a", "b"], []), "advantage");
  assert.equal(r.resolveEdge([], ["d"]), "disadvantage");
  assert.equal(r.resolveEdge(["a"], ["d"]), "none");
  assert.equal(r.resolveEdge(["a", "b", "stamina"], ["d"]), "none");
});

test("D12 formula per edge", () => {
  assert.equal(r.formulaFor("none"), "1d12");
  assert.equal(r.formulaFor("advantage"), "2d12kl");
  assert.equal(r.formulaFor("disadvantage"), "2d12kh");
});

test("roll-under outcome: 1 critical, 12 fumble, K.O. always fails", () => {
  assert.equal(r.outcomeOf(1, 0), "critical");
  assert.equal(r.outcomeOf(12, 20), "fumble");
  assert.equal(r.outcomeOf(5, 5), "success");
  assert.equal(r.outcomeOf(6, 5), "failure");
  assert.equal(r.outcomeOf(1, 9, { ko: true }), "failure");
  assert.ok(r.isSuccess("critical") && r.isSuccess("success") && !r.isSuccess("fumble"));
});

test("action sources: Blind/Prone on attacks, Blind on dodge, Prone on parry", () => {
  const s = new Set(["blind", "prone"]);
  assert.deepEqual(r.actionSources("attack", s), { adv: [], dis: ["TWS.Status.blind", "TWS.Status.prone"] });
  assert.deepEqual(r.actionSources("dodge", s).dis, ["TWS.Status.blind"]);
  assert.deepEqual(r.actionSources("parry", s).dis, ["TWS.Status.prone"]);
  assert.deepEqual(r.actionSources("check", s), { adv: [], dis: [] });
});

test("status Disadvantage on abilities (p. 54)", () => {
  const e = edgeSources({ statuses: new Set(["confusion", "wound", "fear", "blind"]) });
  assert.deepEqual(e.kno.dis, ["TWS.Status.confusion"]);
  assert.deepEqual(e.ste.dis, ["TWS.Status.confusion"]);
  assert.deepEqual(e.str.dis, ["TWS.Status.wound"]);
  assert.deepEqual(e.cha.dis, ["TWS.Status.fear"]);
  assert.deepEqual(e.per.dis, ["TWS.Status.blind"]);
  assert.deepEqual(e.vit.dis, []);
});

test("weapon attack profile", () => {
  const sword = r.weaponAttack({ system: { category: "melee", damage: "1d8", traits: ["versatile"] } });
  assert.equal(sword.ability, "str");
  assert.equal(sword.damage, "1d8");
  assert.deepEqual(sword.mods, []);
  assert.deepEqual(sword.extraDamage, []);
  const sword2 = r.weaponAttack({ system: { category: "melee", damage: "1d8", traits: ["versatile"], twoHands: true } });
  assert.ok(sword2.twoHands);
  assert.equal(sword2.extraDamage[0].value, 1); // Versatile in both hands: +1 damage (core p. 62)
  assert.equal(r.weaponAttack({ system: { category: "melee", damage: "1d8", traits: [], twoHands: true } }).extraDamage.length, 0);
  const dagger = r.weaponAttack({ system: { category: "melee", damage: "1d4", traits: ["finesse", "thrown", "small"] } });
  assert.equal(dagger.ability, "agl");
  assert.ok(dagger.ranged);
  const bow = r.weaponAttack({ system: { category: "ranged", damage: "1d6", traits: ["accurate", "elemental"], element: "fire", damageBonus: 1 } });
  assert.equal(bow.ability, "per");
  assert.equal(bow.mods[0].value, 1);
  assert.equal(bow.damage, "1d6 + 1");
  assert.equal(bow.elemental, "1d4");
  assert.equal(bow.element, "fire");
  assert.equal(r.weaponAttack({ system: { category: "melee", ability: "kno", damage: "" } }).ability, "kno");
});

test("unarmed damage and critical doubling", () => {
  assert.equal(r.unarmedDamage(7), "1d2");
  assert.equal(r.unarmedDamage(8), "1d4");
  assert.equal(r.damageMultiplier("critical", "attack"), 2);
  assert.equal(r.damageMultiplier("critical", "spell"), 1);
  assert.equal(r.damageMultiplier("success", "attack"), 1);
});

test("initiative: lowest first, Champions win ties, unrolled last", () => {
  const list = [
    { id: "m1", initiative: 3, champion: false },
    { id: "c1", initiative: 3, champion: true },
    { id: "c2", initiative: null, champion: true },
    { id: "m2", initiative: 1, champion: false }
  ].sort(r.compareInitiative).map(x => x.id);
  assert.deepEqual(list, ["m2", "c1", "m1", "c2"]);
});

test("durability start: D12, −1 small, +1 heavy and shield, kept 1–12", () => {
  assert.deepEqual(r.durabilityStart(7), { mod: 0, value: 7 });
  assert.deepEqual(r.durabilityStart(1, { small: true }), { mod: -1, value: 1 });
  assert.deepEqual(r.durabilityStart(12, { heavy: true, shield: true }), { mod: 2, value: 12 });
  assert.deepEqual(r.durabilityStart(5, { heavy: true, small: true }), { mod: 0, value: 5 });
  assert.deepEqual(r.durabilityStart(5, { small: true, old: true }), { mod: -2, value: 3 });
});

test("durability: a D12 above the durability breaks the weapon, otherwise −1", () => {
  assert.deepEqual(r.durabilityResult(8, 7), { broken: true, value: 0 });
  assert.deepEqual(r.durabilityResult(7, 7), { broken: false, value: 6 });
  assert.deepEqual(r.durabilityResult(1, 4), { broken: false, value: 3 });
});

test("effect edges: targets, ability-level vs action-level, once", () => {
  assert.deepEqual(r.parseTargets(" STR, ranged ;dodge"), ["str", "ranged", "dodge"]);
  assert.ok(r.edgeMatches(["all"], { ability: "agl", action: "check" }));
  assert.ok(!r.edgeMatches(["all"], { ability: "", action: "check" }));
  assert.ok(r.edgeMatches(["ranged"], { ability: "per", action: "attack", ranged: true }));
  assert.ok(!r.edgeMatches(["ranged"], { ability: "str", action: "attack", ranged: false }));
  assert.ok(r.edgeMatches(["attack"], { ability: "str", action: "unarmed" }));
  assert.ok(r.edgeMatches(["parry"], { ability: "str", action: "parry" }));
  const edges = [
    { type: "adv", targets: ["all"], label: "Blessing", once: true, uuid: "A" },
    { type: "adv", targets: ["ranged"], label: "Steady", once: true, uuid: "B" },
    { type: "dis", targets: ["dodge"], label: "Slowed", uuid: "C" }
  ];
  // "all" is already on the ability, so only the action-level ones are listed here; both "once" are used up
  assert.deepEqual(r.effectSources(edges, { ability: "per", action: "attack", ranged: true }), { adv: ["Steady"], dis: [], once: ["A", "B"] });
  assert.deepEqual(r.effectSources(edges, { ability: "agl", action: "dodge" }), { adv: [], dis: ["Slowed"], once: ["A"] });
});

test("affinity: immune to itself, weak to the previous, resistant to the next (p. 88)", () => {
  const t = r.affinityElements("thunder");
  assert.deepEqual([...t.immune], ["thunder"]);
  assert.deepEqual([...t.weak], ["earth"]);
  assert.deepEqual([...t.resist], ["water"]);
  const f = r.affinityElements("fire");
  assert.deepEqual([...f.weak], ["water"]);
  assert.deepEqual([...f.resist], ["ice"]);
  const d = r.affinityElements("darkness");
  assert.deepEqual([...d.immune], ["darkness"]);
  assert.deepEqual([...d.weak], ["light"]);
  assert.equal(r.affinityElements("none").immune.size, 0);
  const a = r.affinityElements("fire");
  assert.equal(r.damageTaken(6, { element: "fire", ...a }).taken, 0);
  assert.equal(r.damageTaken(6, { element: "water", ...a }).taken, 12);
  assert.equal(r.damageTaken(5, { element: "ice", ...a, armor: 1 }).taken, 2);
});

test("durability: loot and shop count; repairs", () => {
  assert.deepEqual(r.durabilityStart(6, { loot: true }), { mod: -1, value: 5 });
  assert.deepEqual(r.durabilityStart(6, { shop: true, heavy: true }), { mod: 2, value: 8 });
  assert.deepEqual(r.durabilityStart(6, { small: true, old: true, loot: true }), { mod: -3, value: 3 });
  assert.equal(r.repairState({ value: 4, max: 7 }), "can");
  assert.equal(r.repairState({ value: 4, max: 7, repaired: true }), "repaired");
  assert.equal(r.repairState({ value: 0, max: 7 }), "broken");
  assert.equal(r.repairState({ value: 7, max: 7 }), "");
  assert.equal(r.repairState({ value: null, max: null }), "");
  assert.deepEqual(r.repairPay(80, 0), { own: 50, party: 0 });
  assert.deepEqual(r.repairPay(20, 40), { own: 20, party: 30 });
  assert.equal(r.repairPay(0, 10), null);
});
