import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../module/creator/monster-math.mjs";

const act = o => ({ id: "a", num: 1, name: "Claw", toHit: 6, damage: "1D4", element: "monster", effect: "", fx: [], ...o });
const feat = (fx = [], description = "") => ({ name: "Feat", type: "feat", system: { fx, description } });
const mon = (sys = {}, items = []) => ({ name: "Thorn", type: "monster", items,
  system: { threat: 2, hearts: { value: 4, max: 4 }, armor: { value: 0 }, stamina: { value: 3, max: 3 }, affinity: "none",
    actions: [act()], specials: [act({ damage: "2D4", effect: "Deals 2D4 damage." })], ...sys } });

test("damage bonus is added once per formula", () => {
  assert.equal(M.addDamage("1D4", 1), "1D4+1");
  assert.equal(M.addDamage("1d6+2", 1), "1d6+3");
  assert.equal(M.addDamage("1D6+1D4", 1), "1D6+1D4+1");
  assert.equal(M.addDamage("1D6 + 2", 2), "1D6 + 4".replace(" + ", "+"));
  assert.equal(M.addDamage("1D8-1", 1), "1D8");
  assert.equal(M.addDamage("3", 2), "5");
  assert.equal(M.addDamage("", 2), "");
  assert.equal(M.addDamage("1D4 x2", 1), null);
});

test("the same formula in the text follows, longer ones don't", () => {
  const r = M.bumpAction(act({ effect: "Deals 1D4 damage." }), 1);
  assert.deepEqual([r.action.damage, r.action.effect, r.was, r.check], ["1D4+1", "Deals 1D4+1 damage.", "1D4", false]);
  const other = M.bumpAction(act({ effect: "Roll 11D4, or 1D4+1 damage." }), 1);
  assert.equal(other.action.effect, "Roll 11D4, or 1D4+1 damage.");
  assert.equal(other.check, true);
});

test("damage only in the text or in a line is flagged", () => {
  assert.equal(M.bumpAction(act({ damage: "", effect: "Close Champions take 1D4 damage." }), 1).check, true);
  assert.equal(M.bumpAction(act({ damage: "", effect: "Falls prone." }), 1).check, false);
  assert.equal(M.bumpAction(act({ fx: [{ kind: "giveStatus", dmg: "1D6" }] }), 1).check, true);
  assert.equal(M.featToCheck(feat([], "<p>Whoever touches it takes 1 damage.</p>")), true);
  assert.equal(M.featToCheck(feat([], "<p>Fears fire.</p>")), false);
});

test("Blue and Red: Hearts by the base Threat, damage on actions and specials, Red +1 Armor", () => {
  const blue = M.computeVariant(mon(), { color: "blue" });
  assert.deepEqual([blue.data.system.hearts.max, blue.data.system.hearts.value, blue.data.system.threat, blue.data.system.armor.value], [10, 10, 2, 0]);
  assert.equal(blue.data.system.specials[0].damage, "2D4+1");
  assert.equal(blue.data.system.specials[0].effect, "Deals 2D4+1 damage.");
  assert.deepEqual(blue.marks.actions[0], { was: "1D4", check: false });
  const red = M.computeVariant(mon(), { color: "red" });
  assert.deepEqual([red.data.system.hearts.max, red.data.system.armor.value], [14, 1]);
});

test("Black: double Hearts, +1 Threat, +2 damage, +1 Armor, Dodge [8]", () => {
  const base = mon(), r = M.computeVariant(base, { color: "black", defend: "dodge", defendName: "Dodge" });
  const s = r.data.system;
  assert.deepEqual([s.hearts.max, s.threat, s.armor.value, s.actions[0].damage], [8, 3, 1, "1D4+2"]);
  const added = r.data.items[r.marks.added];
  assert.deepEqual([added.name, added.system.fx[0].act, added.system.fx[0].amount, added.system.fx[0].opts], ["Dodge", "dodge", "8", "once"]);
  assert.equal(base.system.actions[0].damage, "1D4");
  assert.equal(base.items.length, 0);
});

test("Black keeps the higher Parry or Dodge it already has", () => {
  for (const [have, want] of [["5", "8"], ["10", "10"]]) {
    const r = M.computeVariant(mon({}, [feat([{ kind: "mDefend", act: "parry", amount: have }])]), { color: "black", defend: "parry" });
    assert.equal(r.data.items[0].system.fx[0].amount, want);
    assert.equal(r.marks.added, null);
  }
});

test("durations and counts are not damage", () => {
  const dice = M.bumpAction(act({ damage: "1D6", effect: "Deal 1D6 damage. Poison for 1D6 Rounds." }), 1);
  assert.deepEqual([dice.action.effect, dice.check], ["Deal 1D6+1 damage. Poison for 1D6 Rounds.", false]);
  const flat = M.bumpAction(act({ damage: "2", effect: "Deals 2 Ice damage to 2 Close PCs, Stun for 2 Rounds." }), 2);
  assert.equal(flat.action.effect, "Deals 4 Ice damage to 2 Close PCs, Stun for 2 Rounds.");
  assert.equal(M.bumpAction(act({ damage: "2", effect: "Infliggi 2 danni per 2 Turni." }), 1).action.effect, "Infliggi 3 danni per 2 Turni.");
});

test("Black leaves an unlimited or conditional defence as it is, and renames the one it raises", () => {
  for (const extra of [{ opts: "many" }, { when: "until" }]) {
    const r = M.computeVariant(mon({}, [feat([{ kind: "mDefend", act: "dodge", amount: "4", ...extra }])]), { color: "black", defend: "dodge" });
    assert.equal(r.data.items[0].system.fx[0].amount, "4");
    assert.equal(r.marks.added, 1);
  }
  const named = { ...feat([{ kind: "mDefend", act: "dodge", amount: "4" }]), name: "DODGE [4]" };
  assert.equal(M.computeVariant(mon({}, [named]), { color: "black", defend: "dodge" }).data.items[0].name, "DODGE [8]");
});

test("a status duration in a feat is not damage; an unlimited defence of 8 or more is enough", () => {
  assert.equal(M.featToCheck(feat([{ kind: "giveStatus", status: "stun", durN: "1d4", amount: "" }], "<p>All suffer Stun for 1D4 Rounds.</p>")), false);
  const r = M.computeVariant(mon({}, [feat([{ kind: "mDefend", act: "dodge", amount: "10", opts: "manyMinus" }])]), { color: "black", defend: "dodge" });
  assert.deepEqual([r.data.items.length, r.data.items[0].system.fx[0].amount, r.marks.added], [1, "10", null]);
});

test("the Hearts before the per-Champion part", () => {
  assert.equal(M.heartsBase(mon({}, [feat([{ kind: "mHearts", amount: "10", base: "0" }])])), 0);
  assert.equal(M.heartsBase(mon({}, [feat([{ kind: "mHearts", amount: "5", base: "" }])])), 4);
});

test("Threat X: Blue and Red extra Hearts are per Champion, Black doubles; Threat stays", () => {
  const withLine = () => mon({ threat: 1, hearts: { value: 24, max: 24 } }, [feat([{ kind: "mThreatX" }, { kind: "mHearts", amount: "6", base: "20" }])]);
  const blue = M.computeVariant(withLine(), { color: "blue" }).data;
  assert.deepEqual([blue.system.hearts.max, blue.system.threat, M.perChampion(blue)], [24, 1, 9]);
  const black = M.computeVariant(withLine(), { color: "black" }).data;
  assert.deepEqual([black.system.hearts.max, black.system.threat, M.perChampion(black), black.items[0].system.fx[1].base], [48, 1, 12, "40"]);
  const noLine = M.computeVariant(mon({}, [feat([{ kind: "mThreatX" }])]), { color: "red" }).data;
  assert.deepEqual([M.perChampion(noLine), noLine.items[0].system.fx[1].base, noLine.system.hearts.max], [5, "", 4]);
});

test("Elemental: the Monster's element; actions keep their own, 'none' follows the Monster", () => {
  const r = M.computeVariant(mon({ actions: [act({ element: "none" }), act({ element: "earth" }), act()] }), { element: "fire" });
  assert.equal(r.data.system.affinity, "fire");
  assert.deepEqual(r.data.system.actions.map(a => a.element), ["monster", "earth", "monster"]);
  assert.equal(r.data.system.actions[0].damage, "1D4");
});

test("a clean copy drops ids, keys and what a fight left behind", () => {
  const src = { ...mon({ hearts: { value: 1, max: 40 }, armor: { value: 4 }, reactions: { used: 1 } }, [
    { _id: "i1", ...feat([{ kind: "armor", when: "until", amount: "3" }]), flags: { "twilight-sword": { key: "k" } } }]),
    _id: "m1", folder: "f", _stats: {}, effects: [{}], flags: { "twilight-sword": { key: "k", legacyId: "l", cardHearts: 24, untilArmor: "c", partOf: "Big", loot: [] } } };
  src.items[0].system.applied = true;
  const c = M.cleanCopy(src);
  assert.deepEqual(c.flags["twilight-sword"], { partOf: "Big", loot: [] });
  assert.equal(M.cleanCopy(src, { variant: true }).flags["twilight-sword"].partOf, undefined);
  assert.deepEqual([c._id, c.folder, c.effects, c.items[0]._id, c.items[0].system.applied], [undefined, undefined, undefined, undefined, false]);
  assert.deepEqual([c.system.hearts.value, c.system.hearts.max, c.system.armor.value, c.system.reactions.used], [24, 24, 1, 0]);
  assert.equal(c.items[0].flags["twilight-sword"].key, undefined);
  assert.equal(src._id, "m1");
});

test("what stops the first page", () => {
  assert.equal(M.blockedReason({ mode: "new", name: " " }), "name");
  assert.equal(M.blockedReason({ mode: "copy", name: "x" }), "pick");
  assert.equal(M.blockedReason({ mode: "variant", name: "x", baseName: "y" }), "variant");
  assert.equal(M.blockedReason({ mode: "variant", name: "Y", baseName: "y", color: "red" }), "differ");
  assert.equal(M.blockedReason({ mode: "variant", name: "Y (Red)", baseName: "y", color: "red" }), "");
});
