import { test } from "node:test";
import assert from "node:assert/strict";
import { spellLines, attunement, canCastLine, castLine, rechargeSpells } from "../module/data/magic-item.mjs";

const cast = (spell, spent = false) => ({ kind: "cast", spell, spent });
const staff = (attunedTo = "", fx = [cast("S.fire", true), { kind: "heal" }, cast("S.ice")]) => ({ _id: "w1", name: "Old Staff", type: "weapon", system: { attunedTo, fx } });

test("spell lines keep their index; other kinds and empty spells are skipped", () => {
  assert.deepEqual(spellLines(staff()).map(x => x.i), [0, 2]);
  assert.deepEqual(spellLines({ type: "gear", system: { fx: [cast("")] } }), []);
  assert.deepEqual(spellLines({ type: "spell", system: { fx: [cast("S.x")] } }), []);
});

test("attunement: nobody, self, someone else; scrolls never need it", () => {
  assert.equal(attunement(staff(), "A.mira"), "none");
  assert.equal(attunement(staff("A.mira"), "A.mira"), "self");
  assert.equal(attunement(staff("A.bo"), "A.mira"), "other");
  assert.equal(attunement({ type: "consumable", system: {} }, "A.mira"), "self");
});

test("casting: attuned and not spent; a scroll always", () => {
  const it = staff("A.mira");
  assert.equal(canCastLine(it, it.system.fx[0], "A.mira"), false);   // used until a Rest
  assert.equal(canCastLine(it, it.system.fx[2], "A.mira"), true);
  assert.equal(canCastLine(staff(), staff().system.fx[2], "A.mira"), false);   // not attuned
  assert.equal(canCastLine(it, it.system.fx[1], "A.mira"), false);   // not a cast line
  const scroll = { type: "consumable", system: { fx: [cast("S.heal")] } };
  assert.equal(canCastLine(scroll, scroll.system.fx[0], "A.any"), true);
});

test("a dropped spell is a ready cast line used on use", () => {
  assert.deepEqual(castLine("S.x"), { when: "used", kind: "cast", spell: "S.x", spent: false });
});

test("Rest: only weapons and gear with a spent spell, every spent line ready again", () => {
  const out = rechargeSpells([staff(), { _id: "c1", type: "consumable", system: { fx: [cast("S.h", true)] } }, staff("", [cast("S.a")])]);
  assert.equal(out.length, 1);
  assert.equal(out[0]._id, "w1");
  assert.deepEqual(out[0]["system.fx"].map(l => l.spent ?? null), [false, null, false]);
});

test("a line with only the item's own copy of the spell still counts", () => {
  const it = { type: "gear", system: { attunedTo: "A.m", fx: [{ kind: "cast", spell: "", data: { name: "Glow", type: "spell" } }] } };
  assert.deepEqual(spellLines(it).map(x => x.i), [0]);
  assert.equal(canCastLine(it, it.system.fx[0], "A.m"), true);
});
