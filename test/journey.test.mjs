import { test } from "node:test";
import assert from "node:assert/strict";
import * as J from "../module/journey/journey-math.mjs";

const seq = list => { let i = 0; return () => list[i++]; };

test("die chain: D20 → D12 → … → D4, and D4 stays", () => {
  assert.equal(J.smaller(20), 12);
  assert.equal(J.smaller(12), 10);
  assert.equal(J.smaller(6), 4);
  assert.equal(J.smaller(4), 4);
  assert.equal(J.smaller(7), 4);
});

test("weather levels stay in range", () => {
  assert.equal(J.clampLevel("hot", 3), 2);
  assert.equal(J.clampLevel("storm", 4), 4);
  assert.equal(J.clampLevel("cold", 0), 1);
  assert.equal(J.clampLevel("", 3), 0);
});

test("felt level: weather minus endure; storm can't be endured", () => {
  assert.equal(J.feltLevel("cold", 2, { cold: 1 }), 1);
  assert.equal(J.feltLevel("cold", 1, { cold: 2 }), 0);
  assert.equal(J.feltLevel("hot", 2, { cold: 2 }), 2);
  assert.equal(J.feltLevel("storm", 3, { hot: 5, cold: 5 }), 3);
  assert.equal(J.feltLevel("", 2, {}), 0);
});

test("endure stacks; pengu and toluna kin count once", () => {
  assert.deepEqual(J.endureOf([{ cold: 1 }, { cold: 1, hot: 1 }]), { hot: 1, cold: 2 });
  assert.deepEqual(J.endureOf([], "pengu"), { hot: 0, cold: 1 });
  assert.deepEqual(J.endureOf([{ cold: 1 }], "pengu", { hot: false, cold: true }), { hot: 0, cold: 1 });
  assert.deepEqual(J.endureOf([], "toluna"), { hot: 1, cold: 0 });
});

test("thunder: rolls per level, die shrinks, resets to D20 on a strike", () => {
  assert.equal(J.thunderRolls(1), 0);
  assert.equal(J.thunderRolls(4), 3);
  const a = J.thunder(3, 20, seq([9, 1]));
  assert.deepEqual(a.rolls, [{ die: 20, n: 9, hit: false }, { die: 12, n: 1, hit: true }]);
  assert.equal(a.die, 20);
  const b = J.thunder(2, 10, seq([4]));
  assert.equal(b.die, 8);
  assert.equal(J.thunder(1, 12, seq([])).rolls.length, 0);
});

test("lightning target: random among the allowed, none → null", () => {
  assert.equal(J.pickTarget(["a", "b"], () => 2), "b");
  assert.equal(J.pickTarget([], () => 1), null);
});

test("countdown: worked on shrinks first; 3 or less is done; else smaller next time", () => {
  assert.deepEqual(J.countdown({ die: 12, worked: true }, () => 2), { from: 12, rolled: 10, n: 2, done: true, next: 10 });
  assert.deepEqual(J.countdown({ die: 20, worked: false }, () => 14), { from: 20, rolled: 20, n: 14, done: false, next: 12 });
  assert.equal(J.countdown({ die: 4, worked: true }, () => 4).next, 4);
});

test("camp: 3 requirements Rest, 2 Short Rest, fewer nothing", () => {
  assert.equal(J.campRest({ safety: true, shelter: true, food: true }).kind, "rest");
  assert.equal(J.campRest({ safety: true, food: true }).kind, "short");
  assert.equal(J.campRest({ food: true }).kind, "");
});

test("next day and rolls per day", () => {
  assert.deepEqual(J.nextDay({ day: 2, roll: 2, left: 3 }), { day: 3, roll: 0, left: 2 });
  assert.equal(J.nextDay({ day: 1, left: 0 }).left, 0);
  assert.equal(J.rollsPerDay(true), 1);
  assert.equal(J.rollsPerDay(false), 2);
});

test("travel row by roll", () => {
  const rows = [{ range: [1, 1], text: "a" }, { range: [2, 12], text: "b" }];
  assert.equal(J.rowFor(rows, 1).text, "a");
  assert.equal(J.rowFor(rows, 7).text, "b");
  assert.equal(J.rowFor(rows, 13), null);
});
