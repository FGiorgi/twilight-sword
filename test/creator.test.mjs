import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "../module/creator/gear-math.mjs";

test("starting gear: normalize fills every Way with one empty kit and 3D6 Green", () => {
  const v = G.normalize({});
  assert.deepEqual(Object.keys(v), G.WAY_IDS);
  assert.deepEqual(v.magic, { kits: [[]], green: "3D6", blue: 0 });
  const w = G.normalize({ light: { kits: [[{ kind: "item", items: ["a", "b"], qty: 0 }], [], []], green: "2d6+1", blue: "1" } }).light;
  assert.equal(w.kits.length, 2);
  assert.deepEqual(w.kits[0][0].items, ["a"]);       // an item row holds one item
  assert.equal(w.kits[0][0].qty, 1);
  assert.equal(w.green, "2D6+1");
  assert.equal(w.blue, 1);
  assert.equal(G.cleanDice("three"), "");
  assert.equal(G.normalize({ blade: { green: "" } }).blade.green, "");
});

test("starting gear: counts and choices", () => {
  const kit = [
    G.cleanRow({ id: "a", kind: "item", items: ["staff"], qty: 1 }),
    G.cleanRow({ id: "b", kind: "oneOf", items: ["bow", "boom"], qty: 1 }),
    G.cleanRow({ id: "c", kind: "old", qty: 2 }),
    G.cleanRow({ id: "d", kind: "oneOf", items: [], qty: 1 })   // empty: ignored
  ];
  assert.equal(G.itemCount({ kits: [kit] }), 4);
  assert.deepEqual(G.kitChoices(kit).map(c => c.key), ["b", "c", "c#2"]);
  assert.equal(G.kitItems(kit, { b: "bow", c: "dagger" }), null);
  assert.deepEqual(G.kitItems(kit, { b: "bow", c: "dagger", "c#2": "spear" }),
    [{ uuid: "staff", qty: 1 }, { uuid: "bow", qty: 1 }, { uuid: "dagger", qty: 1 }, { uuid: "spear", qty: 1 }]);
  assert.equal(G.kitItems(kit, { b: "nope", c: "x", "c#2": "y" }), null);   // a pick not in the list
  assert.deepEqual(G.kitItems([G.cleanRow({ id: "e", kind: "oneOf", items: ["only"] })], {}), [{ uuid: "only", qty: 1 }]);
});

test("starting gear: uuids map (language switch)", () => {
  const v = G.normalize({ song: { kits: [[{ kind: "oneOf", items: ["en1", "en2"] }]] } });
  assert.deepEqual(G.uuidsOf(v), ["en1", "en2"]);
  const m = G.mapUuids(v, u => ({ en1: "it1" })[u]);
  assert.deepEqual(m.song.kits[0][0].items, ["it1", "en2"]);
});

test("starting gear: armor worn, weapons equipped up to 3 (heavy = 2)", () => {
  assert.deepEqual(G.placeItems([{ type: "weapon" }, { type: "armor" }, { type: "weapon", heavy: true }, { type: "weapon" }, { type: "armor" }, { type: "gear" }]),
    ["equipped", "worn", "equipped", "carried", "carried", "carried"]);
});

import * as C from "../module/creator/creator-math.mjs";

test("creator: set scores from the pool", () => {
  let a = {};
  a = C.assignScore(a, "str", C.freeIndexOf(a, 9));
  a = C.assignScore(a, "agl", C.freeIndexOf(a, 6));
  a = C.assignScore(a, "vit", C.freeIndexOf(a, 6));
  assert.equal(C.freeIndexOf(a, 6), undefined);        // both 6s used
  assert.deepEqual(C.setScores(a).str, 9);
  assert.equal(C.setMissing(a), 5);
  a = C.assignScore(a, "per", a.str);                   // the 9 moves to PER
  assert.equal(a.str, undefined);
  assert.equal(C.setScores(a).per, 9);
  a = C.assignScore(a, "per", null);
  assert.equal(C.freePool(a).length, 6);
});

test("creator: 56 points, 5–9, one 9", () => {
  const p = C.defaultPoints();
  assert.equal(C.pointsLeft(p), 0);
  assert.ok(C.pointsOk(p));
  assert.equal(C.canStep(p, "str", 1), false);           // no points left
  p.kno = 5; p.str = 9;
  assert.equal(C.pointsLeft(p), 0);
  assert.equal(C.canStep(p, "kno", -1), false);          // 5 is the floor
  p.cha = 6;
  assert.equal(C.canStep(p, "agl", 1), true);
  p.agl = 8;
  assert.equal(C.canStep(p, "agl", 1), false);           // a second 9
  assert.ok(C.pointsOk(p));
});

test("creator: bonuses, one per party, BOON pick", () => {
  assert.deepEqual(C.withBonuses({ str: 7, cha: null }, { str: 1 }, { cha: 1, str: 1 }), { str: 9, cha: null });
  assert.deepEqual(C.onePerParty("aura", [{ name: "Rin", kin: "aura", parties: ["p1"] }, { name: "Bo", kin: "aura", parties: ["p2"] }], ["p1"]), ["Rin"]);
  assert.deepEqual(C.onePerParty("", [{ name: "Rin", kin: "" }]), []);
  assert.equal(C.boonPick(["a", "b", "c"], 2), "b");
  assert.equal(C.boonPick([], 2), null);
});
