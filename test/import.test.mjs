// Phase 0.4: old builder data → new documents, and the new effect lines. All data here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as map from "../module/import/csb-map.mjs";
import * as fx from "../module/data/fx.mjs";
import { outcomeOf, damageMultiplier } from "../module/dice/rules.mjs";

const line = o => map.fxLine(o);
const feat = (name, lines) => ({ type: "feat", name, system: { fx: lines.map(line) } });

test("elements and traits in English and Italian", () => {
  assert.equal(map.elementOf("Fuoco"), "fire");
  assert.equal(map.elementOf("Ice"), "ice");
  assert.equal(map.elementOf("Twilight"), "none");
  assert.deepEqual(map.elementsIn("Resistant to Fire and Thunder"), ["fire", "thunder"]);
  assert.equal(map.elementsIn("tutti gli elementi").length, 8);
  assert.deepEqual([...map.traitsOf("LANCIO, AGILE, PICCOLA")].sort(), ["finesse", "small", "thrown"]);
  assert.deepEqual([...map.traitsOf("TWO-HANDED, HEAVY, MAGIC [x]")].sort(), ["heavy", "magic", "twoHanded"]);
});

test("weapon: category, auto ability, family, element in brackets, durability", () => {
  const w = map.itemFromCsb({ name: "Test Sword", template: "Weapon", flags: { "twilight-sword-automation": { key: "Test Sword" } },
    props: { wtype: "M", damage: "1D8", wfeats: "VERSATILE, ELEMENTAL [FIRE]", ability: "str", durability: "3", equipped: "true" } });
  assert.equal(w.type, "weapon");
  assert.equal(w.system.damage, "1d8");
  assert.equal(w.system.ability, "");            // STR is already the melee default
  assert.equal(w.system.family, "sword");
  assert.equal(w.system.element, "fire");
  assert.deepEqual([w.system.durability.value, w.system.equipped], [3, true]);
  assert.equal(w.flags["twilight-sword"].key, "Test Sword");
});

test("gear splits into gear, consumable, ingredient", () => {
  const g = props => map.itemFromCsb({ name: "X", template: "Gear", folder: "Fruits & Vegetables", props }).type;
  assert.equal(g({ gcat: "item" }), "gear");
  assert.equal(g({ gcat: "potion", consumable: "true", gdice: "1d4", gapply: "hearts" }), "consumable");
  const i = map.itemFromCsb({ name: "Y", template: "Gear", folder: "Fruits & Vegetables", props: { gcat: "ingredient", description: "<p>Dado: 1D6 · Salutare</p>" } });
  assert.deepEqual([i.type, i.system.die, i.system.properties, i.system.group], ["ingredient", "d6", ["healthy"], "fruit"]);
});

test("spell with no roll, feat source and bonuses", () => {
  const s = map.itemFromCsb({ name: "Z", template: "Spell", props: { category: "Arcane", sability: "none", sduration: "Instant" } });
  assert.equal(s.system.ability, "");
  const f = map.itemFromCsb({ name: "F", template: "Feat", props: { source: "Blade", activation: "Passive", bonus_hearts: "3" } });
  assert.deepEqual([f.system.source, f.system.way, f.system.mode], ["way", "blade", "passive"]);
  assert.equal(f.system.fx[0].kind, "maxHearts");
});

test("Champion: abilities, statuses, bonuses, advancement", () => {
  const a = map.actorFromCsb({ _id: "abcdefghijklmnop", name: "Test", system: { template: "rS7RPeMOkIUpkDyr", props: {
    str: "9", agl: "8", vit: "7", per: "7", wil: "6", kno: "7", cha: "5", ste: "8", kin: "Kedi", way1: "shadow", way2: "", hearts: "10",
    stamina: "2", hope: "3", boon: true, st_poison: true, st_stun: false, hearts_bonus: "3", zin_green: "12" } },
    flags: { "twilight-sword-automation": { advancement: { made: 2 } } }, items: [] });
  assert.equal(a.type, "champion");
  assert.equal(a.system.abilities.str.value, 9);
  assert.deepEqual(a.statuses, ["poison"]);
  assert.deepEqual([a.system.kin, a.system.ways.primary, a.system.hearts.bonus, a.system.advancement.made, a.system.boon.value], ["kedi", "shadow", 3, 2, 1]);
  assert.equal(a.legacyId, "abcdefghijklmnop");
});

test("Monster: rows without deleted ones, feats as items, affinity, Party member ids", () => {
  const m = map.actorFromCsb({ name: "Beast", system: { template: "ox9yimTcfipZGnzP", props: { threat: "2", hearts: "12", armor: "1", m_die: "6", affinity: "Ghiaccio",
    actions: { r1: { a_num: 1, a_name: "Bite", a_hit: "8", a_dmg: "1d6", a_kind: "red" }, r2: { $deleted: true } },
    mfeats: { f1: { f_name: "Thick", f_text: "Melee attacks against it have Disadvantage." } } } } });
  assert.deepEqual([m.system.actions.length, m.system.actions[0].kind, m.system.affinity, m.featItems.length], [1, "red", "ice", 1]);
  const p = map.actorFromCsb({ name: "P", system: { template: "pRtYtWlSwOrDt3mP", props: {} }, flags: { "twilight-sword-automation": { members: ["Actor.aaaa", "Actor.bbbb"] } } });
  assert.deepEqual(p.members, ["aaaa", "bbbb"]);
});

test("Monster feat text → lines (unknown stays text)", () => {
  const k = t => map.monsterFeatLines(t).map(l => `${l.whose}:${l.kind}:${l.weapon || l.rule || (["dis","adv","rollBonus"].includes(l.kind) ? l.on : l.element)}:${l.amount}`);
  assert.deepEqual(k("Melee attacks against it have Disadvantage."), ["vsThis:dis:melee:"]);
  assert.deepEqual(k("Heavy weapons deal +2 damage to it."), ["vsThis:weaponDamage:heavy:2"]);
  assert.deepEqual(k("It recovers 1 Heart at the beginning of its turn."), ["self:regen:none:1"]);
  assert.deepEqual(k("It can't be knocked Prone."), ["self:rule:noProne:"]);
  assert.deepEqual(k("Weak to Fire."), ["self:weak:fire:"]);
  assert.deepEqual(k("It sings a song."), []);
});

test("ownValues keeps the actor's equipped, quantity and durability", () => {
  assert.deepEqual(map.ownValues({ system: { equipped: true, quantity: 3, durability: { value: 2, max: 3 } } }), { equipped: true, quantity: 3, durability: { value: 2, max: 3 } });
  assert.equal(map.stableId("a"), map.stableId("a"));
  assert.notEqual(map.stableId("a"), map.stableId("b"));
  assert.match(map.stableId("x"), /^[A-Za-z0-9]{16}$/);
});

test("weapon lines: family, small, ranged; crit range and multiplier", () => {
  const dagger = { type: "weapon", name: "Dagger", system: { equipped: true, category: "melee", traits: ["small", "finesse"], family: "dagger" } };
  const bow = { type: "weapon", name: "Bow", system: { equipped: true, category: "ranged", traits: [], family: "bow" } };
  const items = [dagger, bow,
    feat("Fav", [{ when: "always", kind: "weaponDamage", amount: "2", weapon: "family", chosen: "dagger" }]),
    feat("Cun", [{ when: "always", kind: "critMult", amount: "3", weapon: "small" }]),
    feat("Sharp", [{ when: "always", kind: "critRange", amount: "2", weapon: "ranged" }])];
  const d = fx.weaponLines(items, dagger), b = fx.weaponLines(items, bow);
  assert.deepEqual([d.dmg.map(x => x.value), d.critMult, d.critOn], [[2], 3, 1]);
  assert.deepEqual([b.dmg.length, b.critMult, b.critOn], [0, 2, 2]);
  assert.equal(outcomeOf(2, 10, { critOn: 2 }), "critical");
  assert.equal(outcomeOf(2, 10), "success");
  assert.equal(damageMultiplier("critical", "attack", 3), 3);
});

test("rules, conditions, regen, choices", () => {
  const plate = { type: "armor", name: "Plate", system: { worn: true, category: "heavy", fx: [] } };
  const iron = feat("Iron", [{ when: "always", kind: "rule", rule: "noProne", cond: "mediumHeavy" }]);
  assert.ok(fx.activeRules([plate, iron]).has("noProne"));
  assert.ok(!fx.activeRules([iron]).has("noProne"));
  assert.equal(fx.regenAmount([feat("R", [{ when: "always", kind: "regen", amount: "2" }])]), 2);
  const alt = [line({ when: "always", kind: "maxHearts", amount: "3", alt: "a" }), line({ when: "always", kind: "maxStamina", amount: "1", alt: "a" })];
  assert.ok(fx.needsChoice(alt));
  alt[1].picked = true;
  assert.ok(!fx.needsChoice(alt));
  assert.deepEqual(fx.passiveBonuses([{ type: "feat", name: "A", system: { fx: alt } }]).hearts, 0);
  assert.ok(fx.needsChoice([line({ kind: "ability", amount: "1", opts: "str vit" })]));
});

test("card buttons: second attacks by weapon, after a hit, used and blocked", () => {
  const W = (id, o) => ({ id, type: "weapon", name: id, system: { equipped: true, durability: { value: null }, traits: [], fx: [], ...o } });
  const F = (id, lines, uses) => ({ id, type: "feat", name: id, system: { fx: lines.map(l => line({ kind: "cardBtn", ...l })), uses: uses ?? { value: 0, max: 0, per: "none" } } });
  const sword = W("sword", { category: "melee" }), dag = W("dag", { category: "melee", traits: ["small"] }), knife = W("knife", { category: "melee", traits: ["small"] });
  const shield = W("shield", { category: "shield" }), bow = W("bow", { category: "ranged" });
  const items = [sword, dag, knife, shield, bow,
    F("twin", [{ act: "secondAttack", weapon: "melee", opts: "same", amount: "1" }], { value: 1, max: 1, per: "round" }),
    F("jab", [{ act: "secondAttack", opts: "small" }]),
    F("bash", [{ act: "secondAttack", opts: "shield", need: "hit" }])];
  const ids = (card, o) => fx.cardButtons(items, card, o).map(b => `${b.id}${b.block ? "!" + b.block : ""}`);
  assert.deepEqual(ids({ kind: "attack", action: "attack", outcome: "success", weapon: sword }, { stamina: 1 }), ["twin.sword", "jab.dag", "jab.knife", "bash.shield"]);
  assert.deepEqual(ids({ kind: "attack", action: "attack", outcome: "failure", weapon: sword }, { stamina: 0 }), ["twin.sword!noStamina", "jab.dag", "jab.knife"]);
  assert.deepEqual(ids({ kind: "attack", action: "attack", outcome: "success", weapon: bow }, { used: ["jab", "bash"], stamina: 3 }), []);
  assert.deepEqual(ids({ kind: "attack", action: "attack", outcome: "success", weapon: sword, from: "second" }, { stamina: 1 }), []);
  items[5].system.uses.value = 0;
  assert.deepEqual(ids({ kind: "attack", action: "attack", outcome: "success", weapon: sword }, { used: ["jab", "bash"], stamina: 3 }), ["twin.sword!usedRound"]);
});

test("card buttons: reroll, double, no damage, attack back, free defenses", () => {
  const F = (id, l) => ({ id, type: "feat", name: id, system: { fx: [line({ kind: "cardBtn", ...l })], uses: { value: 0, max: 0, per: "none" } } });
  const sword = { id: "sword", type: "weapon", name: "s", system: { equipped: true, category: "melee", traits: [], durability: { value: 0 } } };
  const axe = { id: "axe", type: "weapon", name: "a", system: { equipped: true, category: "melee", traits: [], durability: { value: 3 } } };
  const items = [sword, axe, F("vers", { act: "reroll", opts: "check" }), F("foc", { act: "reroll", opts: "spell" }), F("emp", { act: "double" }),
    F("grit", { act: "avoid" }), F("rip", { act: "counter" }), F("wall", { act: "freeParry", weapon: "shield" }), F("roll", { act: "freeDodge", amount: "1" })];
  const ids = card => fx.cardButtons(items, card, { stamina: 5 }).map(b => b.id);
  assert.deepEqual(ids({ kind: "check", action: "check", outcome: "failure" }), ["vers"]);
  assert.deepEqual(ids({ kind: "spell", action: "cast", outcome: "fumble" }), ["foc"]);
  assert.deepEqual(ids({ kind: "spell", action: "cast", outcome: "success", damage: 4 }), ["emp"]);
  assert.deepEqual(ids({ kind: "spell", action: "cast", outcome: "success", damage: 4, took: true }), []);
  assert.deepEqual(ids({ kind: "check", action: "parry", outcome: "failure", vsMonster: true }), ["vers", "grit"]);
  assert.deepEqual(ids({ kind: "check", action: "dodge", outcome: "success", vsMonster: true }), ["rip.axe"]); // the broken sword can't
  const free = fx.freeDefenses(items, { stamina: 0 }).map(f => `${f.how}:${f.block}`);
  assert.deepEqual(free, ["dodge:noStamina"]); // Parry needs a shield
});

test("ignoresArmor finds 'ignoring Armor' in EN and IT texts", async () => {
  const { ignoresArmor } = await import("../module/import/csb-map.mjs");
  assert.equal(ignoresArmor("Deal 1D6 damage (ignoring Armor) to a Close PC"), true);
  assert.equal(ignoresArmor("infligge 1D8 danni da Fuoco che ignorano l’Armatura"), true);
  assert.equal(ignoresArmor("Deal 1D6 damage to a Close PC"), false);
  assert.equal(ignoresArmor("+1 Armor"), false);
});

test("card buttons: two identical weapons give one second-attack button", () => {
  const W = (id, name) => ({ id, type: "weapon", name, system: { equipped: true, category: "melee", durability: { value: null }, traits: ["small"], fx: [] } });
  const feat = { id: "jab", type: "feat", name: "jab", system: { fx: [line({ kind: "cardBtn", act: "secondAttack", opts: "small" })], uses: { value: 0, max: 0, per: "none" } } };
  const main = W("main", "Claw"), items = [main, W("c1", "Old Claw"), W("c2", "Old Claw"), feat];
  assert.deepEqual(fx.cardButtons(items, { kind: "attack", action: "attack", outcome: "success", weapon: main }, { stamina: 3 }).map(b => b.id), ["jab.c1"]);
});

test("travelCheckLines: the roll, and what a failure gives", async () => {
  const { travelCheckLines } = await import("../module/import/csb-map.mjs");
  const one = t => { const l = travelCheckLines(t)[0]; return l ? [l.chosen, l.status, l.status2, l.dmg, l.armor] : null; };
  assert.deepEqual(one("Spores: Anyone who fails a Vitality roll suffers Poison"), ["vit", "poison", "", "", false]);
  assert.deepEqual(one("Rocks: Goblins attack. Anyone who fails a Perception roll suffers 1d6 damage and falls prone"), ["per", "prone", "", "1D6", true]);
  assert.deepEqual(one("Wolves: you can avoid them with a Stealth roll"), ["ste", "", "", "", false]);
  assert.equal(one("Safe Travel: nothing happens"), null);
});

test("spells that repair as a blacksmith get a repair line", async () => {
  const { itemFromCsb } = await import("../module/import/csb-map.mjs");
  const out = itemFromCsb({ name: "Mend", template: "Spell", props: { category: "Common", effect: "Fix things. You can also use this spell to repair weapons as if you were a blacksmith." } });
  assert.ok((out?.system?.fx ?? []).some(l => l.kind === "repair"));
});

test("re-import finds the actor made from the same old id, and only that one", () => {
  const mira = { getFlag: (_, k) => k === "legacyId" ? "abc" : undefined }, hand = { getFlag: () => undefined };
  assert.equal(map.importedBefore("abc", [hand, mira]), mira);
  assert.equal(map.importedBefore("zzz", [hand, mira]), null);
  assert.equal(map.importedBefore(undefined, [hand, mira]), null);   // a file without _id overwrites nothing
});
