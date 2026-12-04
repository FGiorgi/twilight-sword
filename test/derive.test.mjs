import { test } from "node:test";
import assert from "node:assert/strict";
import * as d from "../module/data/derive.mjs";

const weapon = (name, sys = {}) => ({ type: "weapon", name, system: { slots: 1, equipped: false, traits: [], ...sys } });
const gear = (name, sys = {}) => ({ type: "gear", name, system: { slots: 1, quantity: 1, stack: 1, equipped: false, ...sys } });
const armor = (name, sys = {}) => ({ type: "armor", name, system: { slots: 2, value: 1, category: "light", worn: false, ...sys } });
const feat = bonuses => ({ type: "feat", name: "F", system: { bonuses } });

test("max Hearts = 10 + VIT + bonus, capped at 35", () => {
  assert.equal(d.heartsMax(7), 17);
  assert.equal(d.heartsMax(9, 5), 24);
  assert.equal(d.heartsMax(10, 30), 35);
});

test("max Stamina = 3 + bonus, capped at 8", () => {
  assert.equal(d.staminaMax(), 3);
  assert.equal(d.staminaMax(2), 5);
  assert.equal(d.staminaMax(10), 8);
});

test("feat bonuses are summed", () => {
  const b = d.featBonuses([feat({ hearts: 3, stamina: 1 }), feat({ hearts: 2, slots: 2 }), weapon("x")]);
  assert.deepEqual(b, { hearts: 5, stamina: 1, slots: 2 });
});

test("slots: 2 × STR + bonus; only carried items count; ingredients take none", () => {
  const items = [
    weapon("Sword", { equipped: true, slots: 1 }),         // equipped: not counted
    weapon("Spare bow", { slots: 2 }),                     // carried: 2
    armor("Leather", { worn: true }),                      // worn: not counted
    armor("Plate", { slots: 3 }),                          // carried: 3
    gear("Arrows", { quantity: 120, stack: 99, slots: 1 }),// 2 stacks: 2
    { type: "ingredient", name: "Red Mushroom", system: { quantity: 12 } }
  ];
  assert.deepEqual(d.slots(5, items, 1), { max: 11, used: 7, encumbered: false });
  assert.equal(d.slots(3, items).encumbered, true);
});

test("equipped count: heavy = 2, two identical small = 1", () => {
  const items = [
    weapon("Hammer", { equipped: true, traits: ["heavy"] }),
    weapon("Dagger", { equipped: true, traits: ["small"] }),
    weapon("Dagger", { equipped: true, traits: ["small"] }),
    weapon("Bow", { equipped: false })
  ];
  assert.deepEqual(d.equippedCount(items), { count: 3, max: 3, over: false });
  items.push(gear("Torch", { equipped: true }));
  assert.equal(d.equippedCount(items).over, true);
});

test("equipped count: a Champion's own Equip slots set the limit", () => {
  const items = [weapon("Hammer", { equipped: true, traits: ["heavy"] }), weapon("Bow", { equipped: true }), gear("Torch", { equipped: true })];
  assert.deepEqual(d.equippedCount(items, 4), { count: 4, max: 4, over: false });
  assert.equal(d.equippedCount(items, 3).over, true);
  assert.equal(d.equippedCount(items, undefined).max, 3);
});

test("advancement: one every 4 HOPE", () => {
  assert.deepEqual(d.advancement(1, 0), { earned: 0, pending: 0 });
  assert.deepEqual(d.advancement(9, 1), { earned: 2, pending: 1 });
});

test("worn armor: highest value wins", () => {
  const a = d.wornArmor([armor("A", { worn: true, value: 1 }), armor("B", { worn: true, value: 2 }), armor("C", { value: 3 })]);
  assert.equal(a.name, "B");
  assert.equal(d.wornArmor([]), null);
});

test("Adv/Dis sources: armor, encumbrance, effect edges", () => {
  const s = d.edgeSources({ armorCategory: "heavy", encumbered: true,
    edges: [{ type: "adv", targets: ["all"], label: "Blessing" }, { type: "adv", targets: ["ste"], label: "Shadow cloak" }] });
  assert.deepEqual(s.ste.dis, ["TWS.ArmorCategory.heavy", "TWS.Derived.encumbered"]);
  assert.deepEqual(s.agl.dis, ["TWS.ArmorCategory.heavy", "TWS.Derived.encumbered"]);
  assert.deepEqual(s.str.dis, ["TWS.Derived.encumbered"]);
  assert.deepEqual(s.ste.adv, ["Blessing", "Shadow cloak"]);
  assert.deepEqual(d.edgeSources({ armorCategory: "medium" }).ste.dis, ["TWS.ArmorCategory.medium"]);
});
