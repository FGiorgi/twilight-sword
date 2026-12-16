import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../module/parts/parts-math.mjs";

test("part die by Threat: 1 D6, 2 D12, 3+ and X D20", () => {
  assert.equal(P.partDie(1), 6);
  assert.equal(P.partDie(2), 12);
  assert.equal(P.partDie(3), 20);
  assert.equal(P.partDie(5), 20);
  assert.equal(P.partDie(0), 20);
});

test("groups: one per kind, amount 1D4 + how many, body parts left out", () => {
  const g = P.groupsOf([
    { key: "Bog", name: "Bog", threat: 1 }, { key: "bog", name: "Bog", threat: 1 }, { key: "Bog", name: "Bog", threat: 1 },
    { key: "Troll", name: "Troll", threat: 2 },
    { key: "Arm", name: "Arm", threat: 3, noParts: true }
  ]);
  assert.deepEqual(g.map(x => [x.name, x.n, x.die, x.amount]), [["Bog", 3, 6, "1d4+3"], ["Troll", 1, 12, "1d4+1"]]);
});

test("strongest kind: biggest die, then most defeated", () => {
  assert.equal(P.strongest([{ die: 6, n: 4 }, { die: 12, n: 1 }]), 1);
  assert.equal(P.strongest([{ die: 12, n: 1 }, { die: 12, n: 2 }]), 1);
  assert.equal(P.strongest([]), -1);
});

test("plan: one roll per kind, two on a critical; better finds add to every roll and one part on the strongest", () => {
  const g = P.groupsOf([{ key: "a", name: "A", threat: 1 }, { key: "a", name: "A", threat: 1 }, { key: "b", name: "B", threat: 2 }]);
  assert.deepEqual(P.plan(g), [{ gi: 0, die: 6, bonus: 0, amount: "1d4+2" }, { gi: 1, die: 12, bonus: 0, amount: "1d4+1" }]);
  assert.equal(P.plan(g, { crit: true }).length, 4);
  const b = P.plan(g, { better: 2 });
  assert.deepEqual(b.map(x => [x.bonus, x.amount]), [[2, "1d4+2"], [2, "1d4+1+2"]]);
  // a critical: the extra parts only once
  assert.deepEqual(P.plan(g, { crit: true, better: 1 }).map(x => x.amount), ["1d4+2", "1d4+2", "1d4+1+1", "1d4+1"]);
});

test("table value caps at 20; help bonus caps at 3", () => {
  assert.equal(P.tableValue(19, 2), 20);
  assert.equal(P.tableValue(4, 1), 5);
  assert.equal(P.helpBonus(5), 3);
  assert.equal(P.helpBonus(0), 0);
});

test("merge finds by name", () => {
  const m = P.mergeFinds([{ name: "Tooth", n: 5 }, { name: "Goo", n: 2 }, { name: "tooth", n: 4 }]);
  assert.deepEqual(m.map(x => [x.name, x.n, x.rolls.length]), [["Tooth", 9, 2], ["Goo", 2, 1]]);
});

test("roles: one gatherer, summary and bonus", () => {
  let r = P.setRole({}, "a", "gat");
  r = P.setRole(r, "b", "h1");
  r = P.setRole(r, "c", "gat");
  assert.equal(r.a, "sit");
  const s = P.rolesSummary(["a", "b", "c", "d"], r);
  assert.equal(s.gat, "c");
  assert.deepEqual(s.h1, ["b"]);
  assert.deepEqual(s.sit, ["a", "d"]);
  assert.equal(s.bonus, 1);
  assert.equal(P.rolesSummary(["a"], {}).ready, false);
});

test("portrait focus: densest columns, and the crop that centres them", () => {
  const cols = [10, 10, 0, 0, 0, 0, 40, 40, 0, 0];     // a cape at the left, the body at 6–7
  assert.ok(Math.abs(P.figureCentre(cols) - 0.7) < 0.01);
  assert.equal(P.figureCentre([0, 0]), 0.5);
  assert.equal(P.focusPosition(0.5, 140, 106), 0.5);
  assert.equal(P.focusPosition(0.9, 140, 106), 1);
  assert.equal(P.focusPosition(0.5, 100, 106), 0.5);
});
