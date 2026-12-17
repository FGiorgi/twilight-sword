import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../module/tables/rule-tables-math.mjs";
import { FORAGE_KEYS, PROPERTIES, potionColor } from "../module/craft/craft-math.mjs";

test("every forage kind and property has a slot of the same id", () => {
  for (const k of [...FORAGE_KEYS, ...PROPERTIES, "travel", "mishap", "parts"]) assert.ok(R.SLOT_IDS.includes(k), k);
  assert.deepEqual(R.FX_SLOTS, [...PROPERTIES, "mishap"]);
});

test("normalize: strings for every slot, regions without blanks or repeats", () => {
  const v = R.normalize({ fruit: " RollTable.a ", meat: 5, regions: ["RollTable.x", "", "RollTable.x", null, "RollTable.y"] });
  assert.equal(v.fruit, "RollTable.a");
  assert.equal(v.meat, "");
  assert.equal(v.travel, "");
  assert.deepEqual(v.regions, ["RollTable.x", "RollTable.y"]);
  assert.deepEqual(R.normalize(null).regions, []);
});

test("die of a formula and the slot status", () => {
  assert.equal(R.dieOf("1d20"), 20);
  assert.equal(R.dieOf("d12"), 12);
  assert.equal(R.dieOf("2d6"), null);
  const forage = { roll: "table", die: 20 }, prop = { roll: "rule", die: 100 };
  const rows = n => Array.from({ length: n }, (_, i) => [i + 1, i + 1]);
  assert.equal(R.statusOf(null, forage).state, "none");
  assert.equal(R.statusOf({ formula: "1d20", ranges: rows(20) }, forage).state, "ok");
  // a 9-row table set to 1d9 is rolled as it is: only a warning
  assert.deepEqual(R.statusOf({ formula: "1d9", ranges: rows(9) }, forage), { state: "other", a: "D9", b: "D20" });
  assert.deepEqual(R.statusOf({ formula: "1d9", ranges: [[1, 4], [7, 9]] }, forage), { state: "gap", a: 5, b: 6 });
  assert.deepEqual(R.statusOf({ formula: "1d20", ranges: rows(18) }, forage), { state: "gap", a: 19, b: 20 });
  // the rules make the number: the table's formula does not matter, where its rows stop does
  assert.deepEqual(R.statusOf({ formula: "1d20", ranges: rows(20) }, prop), { state: "stops", a: 20, b: 100 });
  assert.equal(R.statusOf({ formula: "1d6", ranges: [[1, 50], [51, 100]] }, prop).state, "ok");
  // extra foraging tables have no set die
  assert.equal(R.statusOf({ formula: "1d7", ranges: rows(7) }, R.EXTRA_FORAGE).state, "ok");
  assert.equal(R.dieLabel("1d12"), "D12");
  assert.equal(R.dieLabel("2d6"), "2D6");
});

test("gaps: merged runs of uncovered numbers", () => {
  assert.deepEqual(R.gapsOf([[1, 2], [5, 5], [9, 10]], 10), [[3, 4], [6, 8]]);
  assert.deepEqual(R.gapsOf([[1, 10]], 10), []);
});

test("extras: cleaned, ids unique and never a slot id", () => {
  const v = R.normalize({ forageExtra: [{ id: "xa", name: " Seaweed ", icon: "bad", ability: "agl", amount: "2 d4", rod: 1 }, { id: "xa" }, { id: "fruit" }, {}],
    propExtra: [{ id: "xb", name: "Bitter", colour: "#123456", potion: "pink" }] });
  assert.deepEqual(v.forageExtra, [{ id: "xa", name: "Seaweed", icon: R.FORAGE_ICONS[0], ability: "agl", amount: "2d4", rod: true, table: "" }]);
  assert.deepEqual(v.propExtra, [{ id: "xb", name: "Bitter", colour: R.PROP_COLOURS[0], potion: "purple", table: "" }]);
  assert.equal(R.cleanForage({ amount: "lots" }).amount, "1d6");
});

test("potion colour of an extra property", () => {
  assert.equal(potionColor(["xb"], { xb: "green" }), "green");
  assert.equal(potionColor(["healthy"], { xb: "green" }), "red");
  assert.equal(potionColor(["xb", "healthy"], { xb: "green" }), "purple");
});

test("blank ranges: one per number up to D20, ten bands for D100", () => {
  assert.equal(R.blankRanges(12).length, 12);
  assert.deepEqual(R.blankRanges(20)[19], [20, 20]);
  const d100 = R.blankRanges(100);
  assert.equal(d100.length, 10);
  assert.deepEqual(d100[0], [1, 10]);
  assert.deepEqual(d100[9], [91, 100]);
});

test("empty slots in window order", () => {
  const e = R.emptySlots({ travel: "RollTable.t", fruit: "RollTable.f" }).map(s => s.id);
  assert.equal(e[0], "meat");
  assert.equal(e.length, R.SLOTS.length - 2);
});
