import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../module/craft/craft-math.mjs";

const ing = (o = {}) => ({ type: "ingredient", name: o.name ?? "X", system: { category: "ingredient", group: "mushroom", die: "d4", properties: ["healthy"], quantity: 3, ...o } });

test("rowFor finds the range; past the last row takes the last", () => {
  const rows = [{ range: [1, 3], t: "a" }, { range: [4, 11], t: "b" }, { range: [81, 999], t: "z" }];
  assert.equal(C.rowFor(rows, 2).t, "a");
  assert.equal(C.rowFor(rows, 11).t, "b");
  assert.equal(C.rowFor(rows, 2000).t, "z");
  assert.equal(C.rowFor([], 3), null);
});

test("whereOf keeps the text before the colon", () => {
  assert.equal(C.whereOf("<p>In the wild: Perception roll</p>"), "In the wild");
});

test("mains, sides, base", () => {
  assert.equal(C.canBeMain(ing(), false), true);
  assert.equal(C.canBeMain(ing({ die: "side" }), false), false);
  assert.equal(C.canBeMain(ing({ category: "component" }), true), true);
  assert.equal(C.canBeMain(ing(), true), false);
  assert.equal(C.canBeSide(ing({ group: "meat" }), false), false);
  assert.equal(C.canBeSide(ing({ group: "fruit" }), false), true);
  assert.equal(C.canBeSide(ing({ die: "side", group: "other" }), false), true);
  assert.equal(C.canBeSide(ing({ category: "component", group: "critter" }), true), true);
  assert.equal(C.canBeBase(ing({ category: "component" })), true);
  assert.equal(C.canEatRaw(ing({ group: "fruit" })), true);
  assert.equal(C.canEatRaw(ing({ group: "fruit", die: "side" })), false);
  assert.equal(C.canEatRaw(ing({ group: "meat" })), false);
});

test("pool: dice per unit, +1 per side, properties", () => {
  const p = C.poolOf([{ die: "d4", n: 3, prop: "healthy" }, { die: "d6", n: 2, prop: "healthy" }], 2);
  assert.equal(p.formula, "3D4+2D6+2");
  assert.deepEqual(p.props, ["healthy"]);
  const q = C.poolOf([{ die: "d8", n: 9, prop: "spicy" }, { die: "d6", n: 0, prop: "healthy" }], 7);
  assert.equal(q.formula, "5D8+5");
  assert.deepEqual(q.props, ["spicy"]);
  assert.deepEqual(C.poolOf([{ die: "d4", n: 1, prop: "healthy" }, { die: "d6", n: 1, prop: "spicy" }]).props, ["healthy", "spicy"]);
});

test("afterCheck: crit +10, failure halves (smallest dice first), slop, mishap, nothing", () => {
  const p = C.poolOf([{ die: "d6", n: 3, prop: "healthy" }], 2);
  assert.equal(C.afterCheck(p, "success").formula, "3D6+2");
  assert.equal(C.afterCheck(p, "critical").formula, "3D6+12");
  const f = C.afterCheck(p, "failure");
  assert.equal(f.formula, "1D6+2");
  assert.equal(f.removed, 2);
  const mixed = C.afterCheck(C.poolOf([{ die: "d4", n: 2, prop: "healthy" }, { die: "d8", n: 1, prop: "healthy" }]), "failure");
  assert.equal(mixed.formula, "1D8");
  assert.equal(C.afterCheck(C.poolOf([{ die: "d6", n: 1 }]), "failure").result, "slop");
  assert.equal(C.afterCheck(C.poolOf([{ die: "d6", n: 1 }]), "failure", { brew: true }).result, "nothing");
  assert.equal(C.afterCheck(p, "fumble").result, "slop");
  assert.equal(C.afterCheck(p, "fumble", { brew: true }).result, "mishap");
});

test("two properties: half, rounded up", () => {
  assert.equal(C.lookupValue(23, ["healthy", "spicy"]), 12);
  assert.equal(C.lookupValue(23, ["healthy"]), 23);
});

test("potion colours", () => {
  assert.equal(C.potionColor(["healthy"]), "red");
  assert.equal(C.potionColor(["refreshing"]), "blue");
  assert.equal(C.potionColor(["healthy", "spicy"]), "purple");
});

test("made lines are used on yourself; used text sums by name", () => {
  const l = C.madeLines([{ fx: [{ kind: "heal", amount: "1d6", who: "one", when: "hit" }] }, { fx: [] }]);
  assert.deepEqual(l.map(x => [x.when, x.who, x.kind]), [["used", "self", "heal"]]);
  assert.equal(C.usedText([{ name: "Glow Goo", n: 1 }, { name: "Ember", n: 3 }, { name: "Glow Goo", n: 1 }]), "2 Glow Goo, 3 Ember");
});

test("lasting lines and status removal", () => {
  assert.equal(C.startsLasting([{ kind: "heal" }, { kind: "stamina" }]), false);
  assert.equal(C.startsLasting([{ kind: "cold", dur: "rounds" }]), true);
  const keys = ["poison", "ko", "fear"];
  assert.deepEqual(C.removableFor({ status: "anyNotKo" }, new Set(["ko", "poison"]), keys), ["poison"]);
  assert.deepEqual(C.removableFor({ status: "all" }, new Set(["ko", "poison"]), keys), ["ko", "poison"]);
  assert.deepEqual(C.removableFor({ status: "fear" }, new Set(["poison"]), keys), []);
});

test("healTo", () => {
  assert.equal(C.healTo(5, 17, 4), 9);
  assert.equal(C.healTo(15, 17, 9), 17);
  assert.equal(C.healTo(3, 17, "max"), 17);
  assert.equal(C.healTo(-2, 17, 1), -1);
});

test("fishing rod", () => {
  assert.equal(C.hasRod([{ type: "gear", name: "Fishing Rod" }]), false); // the tick, never the name
  assert.equal(C.hasRod([{ type: "gear", name: "Rope" }]), false);
  assert.equal(C.hasRod([{ type: "gear", name: "Canna da pesca", rod: true }]), true);
  assert.equal(C.hasRod([{ type: "consumable", name: "Bait", rod: true }]), false);
});
