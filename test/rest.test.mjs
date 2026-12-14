import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../module/rest/rest-math.mjs";

const KEYS = ["poison", "stun", "confusion", "wound", "fear", "freeze", "blind", "silence", "burn", "ko", "prone", "dead"];

test("removable: K.O. first, Defeated never, unknown ids dropped", () => {
  assert.deepEqual(R.removable(new Set(["prone", "fear", "ko", "dead", "bleeding"]), KEYS), ["ko", "fear", "prone"]);
  assert.deepEqual(R.removable([], KEYS), []);
});

test("open choices: K.O. leaves only removing a status", () => {
  assert.deepEqual(R.openChoices(true), ["status"]);
  assert.ok(R.openChoices(false).includes("forage"));
});

test("short rest dice", () => {
  assert.equal(R.shortDice("hs"), "1d12");
  assert.equal(R.shortDice("h2"), "2d12");
  assert.equal(R.shortDice("s4"), null);
});

test("short rest: 1D12 Hearts and 2 Stamina, capped at max", () => {
  const p = R.shortPlan({ choice: "hs", hearts: { value: 12, max: 33 }, stamina: { value: 4, max: 5 }, rolled: 7 });
  assert.deepEqual(p.hearts, { from: 12, to: 19, add: 7 });
  assert.deepEqual(p.stamina, { from: 4, to: 5, add: 1 });
});

test("short rest: 2D12 Hearts, 4 Stamina, feat lines added", () => {
  assert.equal(R.shortPlan({ choice: "h2", hearts: { value: 30, max: 33 }, stamina: { value: 1, max: 5 }, rolled: 14 }).hearts.to, 33);
  const s = R.shortPlan({ choice: "s4", hearts: { value: 10, max: 33 }, stamina: { value: 0, max: 5 }, featHearts: 2 });
  assert.deepEqual(s.stamina, { from: 0, to: 4, add: 4 });
  assert.deepEqual(s.hearts, { from: 10, to: 12, add: 2 });
});

test("short rest: status or forage changes no pool without feats; negative Hearts climb", () => {
  assert.equal(R.shortPlan({ choice: "status", hearts: { value: 5, max: 9 }, stamina: { value: 1, max: 3 } }).hearts.add, 0);
  assert.equal(R.shortPlan({ choice: "forage", hearts: { value: 5, max: 9 }, stamina: { value: 1, max: 3 }, featHearts: 4 }).hearts.add, 0);
  assert.deepEqual(R.shortPlan({ choice: "hs", hearts: { value: -3, max: 20 }, stamina: { value: 0, max: 3 }, rolled: 5 }).hearts, { from: -3, to: 2, add: 5 });
});

test("pools never go down (above max stays)", () => {
  assert.deepEqual(R.pool(12, 10, 3), { from: 12, to: 12, add: 0 });
  assert.deepEqual(R.restPlan({ hearts: { value: 12, max: 10 }, stamina: { value: 1, max: 4 } }).hearts, { from: 12, to: 12, add: 0 });
});

test("rest: both pools to max, from below 0 too", () => {
  const p = R.restPlan({ hearts: { value: -4, max: 33 }, stamina: { value: 2, max: 5 } });
  assert.deepEqual(p.hearts, { from: -4, to: 33, add: 37 });
  assert.deepEqual(p.stamina, { from: 2, to: 5, add: 3 });
});

test("uses to refill by rest kind", () => {
  const it = (name, per, value, max) => ({ name, system: { uses: { per, value, max } } });
  const items = [it("a", "shortRest", 0, 2), it("b", "rest", 0, 1), it("c", "day", 1, 3), it("d", "fight", 0, 1), it("e", "shortRest", 2, 2), { name: "f", system: {} }];
  assert.deepEqual(R.usesToRefill(items, "short").map(i => i.name), ["a"]);
  assert.deepEqual(R.usesToRefill(items, "rest").map(i => i.name), ["a", "b", "c"]);
});

test("On Short Rest lines: Hearts and Stamina only", () => {
  const items = [{ name: "Tune", system: { fx: [{ when: "shortRest", kind: "heal", amount: "2" }, { when: "shortRest", kind: "stamina", amount: "1d4" }, { when: "used", kind: "heal", amount: "5" }, { when: "shortRest", kind: "fear", amount: "1" }, { when: "shortRest", kind: "heal", amount: "" }] } }];
  assert.deepEqual(R.shortRestLines(items), { hearts: [{ name: "Tune", amount: "2" }], stamina: [{ name: "Tune", amount: "1d4" }] });
});

test("homebrew: removing K.O. with a Short Rest brings Hearts up to 1, never lower", () => {
  const h = (value, o = {}) => R.shortPlan({ choice: "status", hearts: { value, max: 20 }, stamina: { value: 0, max: 5 }, koOne: true, ...o }).hearts;
  assert.deepEqual(h(-4), { from: -4, to: 1, add: 5, koOne: true });
  assert.deepEqual(h(-4, { featHearts: 2 }), { from: -4, to: 1, add: 5, koOne: true });
  assert.deepEqual(h(-1, { featHearts: 5 }), { from: -1, to: 4, add: 5 });
  assert.deepEqual(h(3), { from: 3, to: 3, add: 0 });
  assert.deepEqual(R.shortPlan({ choice: "status", hearts: { value: -4, max: 20 }, stamina: {} }).hearts, { from: -4, to: -4, add: 0 });
});
