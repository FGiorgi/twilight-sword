import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "../module/monster/mdef-math.mjs";
import { monsterFeatLines } from "../module/import/csb-map.mjs";

const feat = (fx, name = "F") => ({ type: "feat", name, system: { fx } });
const line = o => ({ kind: "mDefend", act: "parry", amount: "8", weapon: "", opts: "", text: "", dmg: "", ...o });

test("Monster Parry/Dodge: once per Round uses the reaction", () => {
  const lines = D.defendLines([feat([line({ weapon: "melee" })])]);
  assert.equal(lines.length, 1);
  assert.equal(D.defendChoices(lines, { melee: true, reactions: 1 }).ok[0].cost, "reaction");
  assert.equal(D.defendChoices(lines, { melee: false, reactions: 1 }).ok.length, 0); // "a melee attack" only
  const none = D.defendChoices(lines, { melee: true, reactions: 0 });
  assert.equal(none.ok.length, 0);
  assert.deepEqual(none.blocked, ["parry"]);
});

test("Monster Parry/Dodge: any number, −1 per try, Stamina, allies", () => {
  const many = D.defendLines([feat([line({ act: "dodge", amount: "10", opts: "manyMinus" })])]);
  const c = D.defendChoices(many, { reactions: 0, tries: 2 }).ok[0];
  assert.equal(c.cost, "none");
  assert.equal(c.target, 8);
  const st = D.defendLines([feat([line({ act: "dodge", amount: "10", opts: "stamina" })])]);
  assert.equal(D.defendChoices(st, { reactions: 0, stamina: 1 }).ok[0].cost, "stamina");
  assert.equal(D.defendChoices(st, { reactions: 0, stamina: 1, extraUsed: true }).ok.length, 0);
  assert.equal(D.defendChoices(st, { reactions: 0, stamina: 0 }).ok.length, 0);
  const al = line({ text: "mosscap, sporeling", opts: "many", amount: "4" });
  assert.equal(D.countAllies(al, ["Mosscap (1)", "Sporeling", "Bella"]), 2);
  assert.equal(D.defendChoices(D.defendLines([feat([al])]), { allies: l => D.countAllies(l, ["Mosscap", "Mosscap"]) }).ok[0].target, 6);
  assert.ok(D.defended(8, 8));
  assert.ok(!D.defended(9, 8));
});

test("converter reads Parry/Dodge feats", () => {
  const one = monsterFeatLines("The beast can parry a melee attack per Round", "Parry [9]");
  assert.equal(one[0].kind, "mDefend");
  assert.deepEqual([one[0].act, one[0].amount, one[0].weapon, one[0].opts], ["parry", "9", "melee", "once"]);
  const minus = monsterFeatLines("It can dodge any number of attacks per Round. Subtract 1 from this roll for every attack it has tried to dodge during the same Round", "Dodge [10]")[0];
  assert.deepEqual([minus.act, minus.opts, minus.weapon], ["dodge", "manyMinus", ""]);
  const ally = monsterFeatLines("It can parry any number of attacks per Round. Add +1 to the roll for every other mosscap or sporeling in the fight", "Parry [4+]")[0];
  assert.deepEqual([ally.amount, ally.opts, ally.text], ["4", "many", "mosscap, sporeling"]);
  const knight = monsterFeatLines("It can parry a melee attack per Round. It gains +1 to the roll for each other stone knight Close to it", "Knight Parry [8]")[0];
  assert.equal(knight.text, "stone knight");
  const st = monsterFeatLines("It can dodge an attack per Round, and can spend 1 Stamina to dodge an additional attack per Round", "Dodge [10]")[0];
  assert.equal(st.opts, "stamina");
  const back = monsterFeatLines("It can dodge an attack per Round. When it dodges, it also deals 1D6 damage to the attacker", "Vengeance [11]")[0];
  assert.equal(back.dmg, "1d6");
  assert.equal(monsterFeatLines("It can dodge an attack per Round", "Quick").length, 0); // no [N] in the name
});

import * as F from "../module/monster/fight-math.mjs";

test("fight set-up: Threat X, Hearts per Champion, turn order", () => {
  const f = fx => [{ type: "feat", system: { fx } }];
  const s = F.setupOf(f([{ kind: "mThreatX" }, { kind: "mHearts", amount: "5", base: "10" }, { kind: "mTurn", amount: "1", opts: "afterEach" }]));
  assert.ok(s.threatX);
  assert.equal(F.heartsFor(s.hearts, 3, 10), 25);
  assert.equal(F.heartsFor({ per: 10, base: null }, 2, 55), 75); // "+10 for every PC" on the card's 55
  const plan = F.orderPlan(s.order, [{ id: "a", init: 3 }, { id: "b", init: null }]);
  assert.deepEqual(plan.map(e => [e.role, e.init]), [["first", -1], ["after", 3], ["after", null]]);
  assert.deepEqual(F.orderPlan({ first: 0, afterEach: false, last: true, onDamage: false, noInit: false }, [], 1).map(e => e.init), [99]);
  assert.equal(F.orderPlan({ first: 0, afterEach: false, last: false, onDamage: true, noInit: true }, [])[0].role, "skip");
  assert.equal(F.setupOf(f([{ kind: "heal" }])), null);
});

test("converter reads fight set-up feats", () => {
  const k = (t, n = "") => monsterFeatLines(t, n).map(l => `${l.kind}:${l.amount}:${l.base ?? ""}:${l.opts}`);
  assert.deepEqual(k("Its Threat is equal to the number of PCs. It also gains +5 Hearts for every PC (set Hearts to 10 + 5 per PC)"), ["mThreatX:::", "mHearts:5:10:"]);
  assert.deepEqual(k("The beast gains +15 Hearts for every PC (set Hearts to 15 per PC)"), ["mHearts:15:0:"]);
  assert.deepEqual(k("It gains +10 Hearts for every PC"), ["mHearts:10::"]);
  assert.deepEqual(k("It has a number of Hearts equal to 10 times the number of PCs"), ["mHearts:10:0:"]);
  assert.deepEqual(k("It doesn't roll for initiative. It always takes the first 2 Turns of combat, and it always takes a Turn after every PC"), ["mTurn:2::afterEach"]);
  assert.deepEqual(k("It always takes the first Turn of combat, and it always takes a Turn after every PC"), ["mTurn:1::afterEach"]);
  assert.deepEqual(k("It performs Brawl after every PC's Turn"), ["mTurn:0::afterEach"]);
  assert.deepEqual(k("The spawn is always last in the initiative order."), ["mTurn:0::last"]);
  assert.deepEqual(k("It does not roll for initiative. Every time it takes damage, the Crystal plays a Turn"), ["mTurn:0::onDamage"]);
});

import * as E from "../module/monster/events-math.mjs";

test("Monster events: riders, rolls, thresholds", () => {
  const f = (fx, name = "F") => ({ type: "feat", name, system: { fx } });
  const items = [f([{ kind: "mRider", amount: "4", status: "stun" }]), f([{ kind: "mRider", amount: "1", status: "freeze", need: "fear" }])];
  assert.equal(E.ridersFor(items, 3).length, 0);
  assert.equal(E.ridersFor(items, 4).length, 1);
  assert.equal(E.ridersFor(items, 4, new Set(["fear"])).length, 2);
  assert.equal(E.ridersFor(items, 0, new Set(["fear"])).length, 0);
  assert.equal(E.savesFor([f([{ kind: "mSave", opts: "attacked" }])], "defeated").length, 0);
  assert.deepEqual(E.saveStatuses({ status: "poison", status2: "confusion" }), ["poison", "confusion"]);
  // the name is never read: only the At N Hearts field
  assert.equal(E.atHeartsOf({ name: "At 44 Hearts", system: {} }), null);
  assert.equal(E.atHeartsOf({ name: "Stone Fury", system: { atHearts: 20 } }), 20);
  assert.equal(E.atHeartsOf({ name: "Stone Fury", system: { atHearts: null } }), null);
  assert.equal(E.atHeartsOf({ name: "Last stand", system: { atHearts: 0 } }), 0);
  assert.deepEqual(E.thresholdsCrossed([{ type: "feat", name: "Last stand", system: { atHearts: 0 } }], 3, 0).map(t => t.n), [0]);
  assert.deepEqual(E.thresholdsCrossed([{ type: "feat", name: "Stone Fury", system: { atHearts: 20 } }], 25, 18).map(t => t.n), [20]);
  const at = n => ({ type: "feat", name: `Rage ${n}`, system: { fx: [], atHearts: n } });
  const th = [at(55), at(44), at(33)];
  assert.deepEqual(E.thresholdsCrossed(th, 60, 40).map(t => t.n), [55, 44]);
  assert.deepEqual(E.thresholdsCrossed(th, 44, 40).map(t => t.n), []);
});

test("converter reads riders, rolls and reminders", () => {
  const k = t => monsterFeatLines(t).map(l => `${l.kind}:${l.amount}:${l.status}:${l.need ?? ""}:${l.durN}:${l.opts}:${l.chosen}:${l.status2 ?? ""}`);
  assert.deepEqual(k("If a PC takes 4 or more damage from a stonehog attack, they also suffer Stun for 1 Round"), ["mRider:4:stun::1:::"]);
  assert.deepEqual(k("When a PC takes damage from the strawman, they also suffer Fear. When the strawman infl icts Fear on a PC who already has Fear, it also infl icts Freeze for 1 Round"),
    ["mRider:1:fear:::::", "mRider:1:freeze:fear:1:::"]);
  assert.deepEqual(k("When the sporeling is defeated, all Close PCs must pass a Vitality roll or suffer Poison and Confusion for 1D4 Rounds"), ["mSave::poison::1d4:defeated:vit:confusion"]);
  assert.deepEqual(k("When a Close PC attacks the Toadstool Lord, they must pass a Vitality roll or suffer Poison for 1 Round"), ["mSave::poison::1:attacked:vit:"]);
  assert.deepEqual(k("When defeated, the orbling drops a magic wand"), ["mRemind::poison:::::"]);
  assert.deepEqual(k("When it’s left with 0 , the Toadstool Lord engorges. Switch to the next card"), ["mRemind::poison:::::"]);
});

test("thresholds and body parts: what applying a feat does", () => {
  const feat = (fx, s = {}) => ({ type: "feat", name: "F", system: { fx, ...s } });
  const tail = feat([{ kind: "mPart", text: "Tail" }, { kind: "armor", when: "applied", amount: "-2" }, { kind: "mThreat", amount: "1" }, { kind: "rule", rule: "noProne", when: "until" }]);
  assert.equal(E.partOfFeat(tail), "Tail");
  assert.ok(E.partMatches("tail", ["Drake Tail"]));
  assert.ok(!E.partMatches("tail", ["Drake"]));
  const e = E.featEffects(tail);
  assert.deepEqual([e.threat, e.armor, e.passive], [1, -2, true]);
  assert.equal(E.featEffects(feat([{ kind: "armor", when: "until", amount: "3" }])).armor, -3); // "+3 Armor while the spawn lives"
  const t44 = E.featEffects(feat([{ kind: "rollBonus", whose: "vsThis", on: "attack", amount: "-1", when: "applied", need: "crit" }]));
  assert.ok(t44.passive && t44.crit && E.hasEffects(t44));
  assert.ok(!E.hasEffects(E.featEffects(feat([]))));
  // "Until" lines stop once applied; "After" lines start
  const d = feat([{ kind: "mDefend", act: "parry", amount: "10", when: "until" }], { applied: true });
  assert.equal(D.defendLines([d]).length, 0);
  assert.equal(E.ridersFor([feat([{ kind: "mRider", amount: "1", status: "stun", when: "applied" }])], 5).length, 0);
});
