import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../module/defeat/defeat-math.mjs";

test("defeat: Champion damage to 0 or below asks for Will", () => {
  assert.deepEqual(D.defeatCheck({ type: "champion", before: 3, after: -4, will: 7, ko: false }), { mode: "roll", below: 4 });
  assert.deepEqual(D.defeatCheck({ type: "champion", before: 3, after: 0, will: 7, ko: false }), { mode: "roll", below: 0 });
  // more damage while already below 0 asks again
  assert.deepEqual(D.defeatCheck({ type: "champion", before: -1, after: -3, will: 7, ko: false }), { mode: "roll", below: 3 });
});

test("defeat: more below 0 than Will is K.O. at once; equal still rolls", () => {
  assert.equal(D.defeatCheck({ type: "champion", before: 2, after: -8, will: 7, ko: false }).mode, "auto");
  assert.equal(D.defeatCheck({ type: "champion", before: 2, after: -7, will: 7, ko: false }).mode, "roll");
});

test("defeat: nothing on healing, above 0, already K.O., Monsters", () => {
  assert.equal(D.defeatCheck({ type: "champion", before: -4, after: -2, will: 7, ko: false }), null);
  assert.equal(D.defeatCheck({ type: "champion", before: 5, after: 1, will: 7, ko: false }), null);
  assert.equal(D.defeatCheck({ type: "champion", before: 3, after: -2, will: 7, ko: true }), null);
  assert.equal(D.defeatCheck({ type: "monster", before: 3, after: 0, will: 7, ko: false }), null);
  assert.equal(D.defeatCheck({ type: "champion", after: -2, will: 7, ko: false }), null); // before unknown
});

test("defeat: NPCs go K.O. at 0 (p. 117)", () => {
  assert.deepEqual(D.defeatCheck({ type: "npc", after: 0, will: 7, ko: false }), { mode: "npc", below: 0 });
  assert.equal(D.defeatCheck({ type: "npc", after: 2, will: 7, ko: false }), null);
  assert.equal(D.defeatCheck({ type: "npc", after: 0, will: 7, ko: true }), null);
});

test("defeat: failure and fumble fail", () => {
  assert.ok(D.failsDefeat("failure") && D.failsDefeat("fumble"));
  assert.ok(!D.failsDefeat("success") && !D.failsDefeat("critical"));
});

test("saved with BOON: Hearts become the roll, never lower", () => {
  assert.equal(D.savedHearts(-4, 5), 5);
  assert.equal(D.savedHearts(-4, 1), 1);
  assert.equal(D.savedHearts(9, 5), 9);
});

test("turn start and fight lost", () => {
  assert.ok(D.turnRoll({ type: "champion", hearts: -2, ko: false }));
  assert.ok(D.turnRoll({ type: "champion", hearts: 0, ko: false }));
  assert.ok(!D.turnRoll({ type: "champion", hearts: -2, ko: true }));
  assert.ok(!D.turnRoll({ type: "npc", hearts: 0, ko: false }));
  assert.ok(D.allKo([{ ko: true }, { ko: true }]));
  assert.ok(!D.allKo([{ ko: true }, { ko: false }]));
  assert.ok(!D.allKo([]));
  const ko = [{ ko: true }];
  assert.ok(D.lostNow({ champions: ko, boon: false }));
  assert.ok(!D.lostNow({ champions: ko, boon: true }));
  assert.ok(D.lostNow({ champions: ko, boon: true, force: true }));
  assert.ok(!D.lostNow({ champions: [{ ko: false }], boon: false, force: true }));
  assert.ok(D.hasBoon({ type: "champion", system: { boon: { value: 1 } } }));
  assert.ok(!D.hasBoon({ type: "champion", system: { boon: { value: 0 } } }));
  const c = boon => ({ type: "champion", system: { boon: { value: boon } } });
  const hit = c(0), mate = c(1), away = c(1);
  assert.deepEqual(D.champsIn({ started: true, combatants: [{ actor: hit }, { actor: hit }, { actor: { type: "npc" } }] }), [hit]);
  assert.deepEqual(D.champsIn({ started: false, combatants: [{ actor: hit }] }), []);
  assert.deepEqual(D.saversFor(hit, [hit, mate, away], [hit, mate]), [mate]);
  assert.deepEqual(D.saversFor(hit, [hit, mate, away], []), [mate, away]);
});

test("typed Hearts: -2 and +2 are relative, 5 sets", () => {
  assert.equal(D.typedValue("-2", 10), 8);
  assert.equal(D.typedValue("+2", 10), 12);
  assert.equal(D.typedValue(" - 3", 1), -2);
  assert.equal(D.typedValue("−2", 4), 2);
  assert.equal(D.typedValue("5", 10), 5);
  assert.equal(D.typedValue("abc", 10), null);
  assert.equal(D.typedValue("", 10), null);
});
