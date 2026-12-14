import { test } from "node:test";
import assert from "node:assert/strict";
import * as A from "../module/advance/advance-math.mjs";

test("Ways and a new Way", () => {
  assert.deepEqual(A.waysOf({ primary: "blade", secondary: "" }), ["blade"]);
  assert.deepEqual(A.waysOf({ primary: "blade", secondary: "song" }), ["blade", "song"]);
  assert.equal(A.canNewWay({ primary: "blade", secondary: "" }), true);
  assert.equal(A.canNewWay({ primary: "blade", secondary: "song" }), false);
});

test("feat choices: only the Ways asked, one per name, sorted, taken marked", () => {
  const feats = [
    { uuid: "w1", name: "Swift Draw", way: "blade" }, { uuid: "c1", name: "swift draw", way: "blade" },
    { uuid: "w2", name: "Iron Stance", way: "blade" }, { uuid: "w3", name: "Echo Note", way: "song" }, { uuid: "w4", name: "Loose", way: "" }
  ];
  const r = A.featChoices(feats, ["blade"], ["Iron Stance"]);
  assert.deepEqual(r.map(f => [f.uuid, f.taken]), [["w2", true], ["w1", false]]);
  assert.deepEqual(A.featChoices(feats, ["blade", "song"]).map(f => f.uuid), ["w3", "w2", "w1"]);
});

test("advancement given back on delete, never below 0", () => {
  assert.equal(A.madeAfterDelete(2), 1);
  assert.equal(A.madeAfterDelete(0), 0);
});
