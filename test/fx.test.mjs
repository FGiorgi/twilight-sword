import { test } from "node:test";
import assert from "node:assert/strict";
import * as fx from "../module/data/fx.mjs";
import { fxTriggers } from "../module/config.mjs";

const line = o => ({ ...fx.newLine("feat"), ...o });

test("passive bonuses: always feats, equipped weapons/gear, worn armor only", () => {
  const items = [
    { type: "feat", system: { fx: [line({ when: "always", kind: "maxHearts", amount: "3" }), line({ when: "used", kind: "maxStamina", amount: "5" })] } },
    { type: "weapon", system: { equipped: true, fx: [line({ when: "equipped", kind: "armor", amount: "1" })] } },
    { type: "weapon", system: { equipped: false, fx: [line({ when: "equipped", kind: "armor", amount: "4" })] } },
    { type: "armor", system: { worn: true, fx: [line({ when: "worn", kind: "slots", amount: "2" })] } },
    { type: "gear", system: { equipped: true, fx: [line({ when: "equipped", kind: "maxStamina", amount: "1" })] } }
  ];
  assert.deepEqual(fx.passiveBonuses(items), { hearts: 3, stamina: 1, slots: 2, armor: 1, reactions: 0 });
});

test("passive Advantage/Disadvantage lines become edges", () => {
  const items = [{ type: "weapon", name: "Bow", system: { equipped: true, fx: [line({ when: "equipped", kind: "adv", on: "ranged" })] } },
    { type: "armor", name: "Mail", system: { worn: false, fx: [line({ when: "worn", kind: "dis", on: "ste" })] } }];
  const e = fx.lineEdges(items);
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].type, e[0].targets, e[0].label], ["adv", ["ranged"], "Bow"]);
});

test("new lines: first trigger; hits and spell success aim at one enemy, the rest at yourself", () => {
  assert.equal(fx.newLine("spell").when, "success");
  assert.equal(fx.newLine("spell").who, "one");
  assert.equal(fx.newLine("consumable").who, "self");
  assert.equal(fx.newLine("gear", { category: "ammunition" }).when, "hit");
  assert.equal(fx.newLine("consumable", { category: "scroll" }).kind, "cast");
  assert.deepEqual(fxTriggers("feat", { mode: "active" }), ["used", "always", "shortRest"]);
  assert.deepEqual(fxTriggers("feat", {}), ["always", "shortRest"]);
});

test("old spell durations", () => {
  assert.deepEqual(fx.parseDuration("Instant"), { dur: "instant", durN: "" });
  assert.deepEqual(fx.parseDuration("1d4 Rounds"), { dur: "rounds", durN: "1D4" });
  assert.deepEqual(fx.parseDuration("3 rounds"), { dur: "rounds", durN: "3" });
  assert.deepEqual(fx.parseDuration("Until time passes"), { dur: "untilTime", durN: "" });
  assert.deepEqual(fx.parseDuration("1 day"), { dur: "days", durN: "1" });
  assert.equal(fx.parseDuration("while you sing"), null);
});

test("migration: old fields become lines, once, and leave partial updates alone", () => {
  const c = fx.migrateToFx("consumable", { dice: "2d6", effect: "Recover Stamina", quantity: 2 });
  assert.deepEqual(c.fx.map(l => [l.kind, l.amount, l.text]), [["stamina", "2d6", ""], ["other", "", "Recover Stamina"]]);
  assert.ok(!("dice" in c) && !("effect" in c));
  const f = fx.migrateToFx("feat", { mode: "passive", bonuses: { hearts: 2, stamina: 0, slots: 1 } });
  assert.deepEqual(f.fx.map(l => [l.when, l.kind, l.amount]), [["always", "maxHearts", "2"], ["always", "slots", "1"]]);
  const s = fx.migrateToFx("spell", { damage: "1d6", duration: "while you sing", description: "<p>x</p>" });
  assert.deepEqual(s.fx.map(l => [l.when, l.kind, l.amount, l.who]), [["success", "damage", "1d6", "one"]]);
  assert.equal(s.dur, undefined);
  assert.match(s.description, /while you sing/);
  const g = fx.migrateToFx("gear", { dice: "1d4", apply: "Hearts" });
  assert.equal(g.fx[0].text, "1d4 Hearts");
  // already migrated, or a partial update: untouched
  const done = { fx: [], dice: "9" };
  assert.equal(fx.migrateToFx("consumable", done).dice, "9");
  const partial = { expended: true };
  assert.deepEqual(fx.migrateToFx("spell", partial), { expended: true });
});

test("first amount: a spell's damage on success", () => {
  const lines = [line({ when: "critFail", kind: "damage", amount: "1" }), line({ when: "success", kind: "damage", amount: "1D6" })];
  assert.equal(fx.firstAmount(lines, ["damage"], "success"), "1D6");
});

test("a broken weapon's lines stop counting (user, 2026-12-10)", () => {
  const line = { when: "equipped", kind: "armor", amount: "1" };
  const shield = { type: "weapon", name: "Shield", system: { equipped: true, fx: [line] } };
  assert.equal(fx.lineActive(shield, line), true);
  assert.equal(fx.lineActive({ ...shield, broken: true }, line), false);
  assert.equal(fx.passiveBonuses([{ ...shield, broken: true }]).armor, 0);
});

test("a Versatile weapon in both hands counts as two-handed", () => {
  const w = on => ({ system: { category: "melee", traits: ["versatile"], twoHands: on } });
  assert.equal(fx.weaponMatches({ weapon: "meleeOneHanded" }, w(false)), true);
  assert.equal(fx.weaponMatches({ weapon: "meleeOneHanded" }, w(true)), false);
  assert.equal(fx.weaponMatches({ weapon: "twoHanded" }, w(true)), true);
});

test("spellFits: common spells count as arcane and blessings", async () => {
  const { spellFits } = await import("../module/data/fx.mjs");
  assert.ok(spellFits("common", "arcane") && spellFits("common", "blessing") && spellFits("arcane", "any"));
  assert.ok(!spellFits("arcane", "blessing") && !spellFits("blessing", "common"));
});

test("spell cards: effects to apply on a success, and the heal dice", () => {
  const sp = [line({ when: "success", kind: "heal", amount: "2d8", who: "one" }), line({ when: "success", kind: "damage", amount: "1d8" }),
    line({ when: "success", kind: "removeStatus", status: "fear" }), line({ when: "failure", kind: "giveStatus", status: "fear" }), line({ when: "success", kind: "other" }),
    line({ when: "success", kind: "hot", amount: "1" }), line({ when: "success", kind: "repair" })];
  assert.deepEqual(fx.spellEffectLines(sp).map(l => l.kind), ["heal", "removeStatus", "hot"]);
  assert.equal(fx.spellHealDice(sp), "2d8");
  assert.equal(fx.spellHealDice([line({ when: "success", kind: "heal", amount: "3" })]), "");
});
