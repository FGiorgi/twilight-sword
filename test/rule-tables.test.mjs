import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../module/tables/rule-tables-math.mjs";
import { FORAGE_KEYS, PROPERTIES } from "../module/craft/craft-math.mjs";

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
  assert.equal(R.statusOf(null, 20), "none");
  assert.equal(R.statusOf({ formula: "1d20" }, 20), "ok");
  assert.equal(R.statusOf({ formula: "1d12" }, 20), "warn");
  assert.equal(R.dieLabel("1d12"), "D12");
  assert.equal(R.dieLabel("2d6"), "2D6");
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
