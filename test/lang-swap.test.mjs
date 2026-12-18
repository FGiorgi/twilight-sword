// Switching the content language: texts swap only while they are still an imported original. All data here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pickText, itemSwap, actorSwap } from "../module/import/lang-swap-math.mjs";

test("pickText: original → twin, edited or already there → kept", () => {
  const tw = { en: "Sword", it: "Spada" };
  assert.equal(pickText("Sword", tw, "it"), "Spada");
  assert.equal(pickText("Spada", tw, "en"), "Sword");
  assert.equal(pickText("Spada", tw, "it"), undefined);
  assert.equal(pickText("My sword", tw, "it"), undefined);
  assert.equal(pickText("Sword", { en: "Sword" }, "it"), undefined);
});

test("itemSwap: texts and spell links, never state", () => {
  const en = { name: "Wand", system: { description: "<p>A wand</p>", fx: [{ kind: "other", text: "Glows" }, { kind: "cast", spell: "Compendium.world.tws-en-spells.Item.AAAAAAAAAAAAAAAA" }] } };
  const it = { name: "Bacchetta", system: { description: "<p>Una bacchetta</p>", fx: [{ kind: "other", text: "Brilla" }, { kind: "cast", spell: "Compendium.world.tws-it-spells.Item.BBBBBBBBBBBBBBBB" }] } };
  const mine = { name: "Wand", system: { description: "<p>My notes</p>", equipped: true, durability: { value: 3 }, fx: en.system.fx.map(l => ({ ...l })) } };
  const mapUuid = u => u.replace("tws-en-spells.Item.AAAAAAAAAAAAAAAA", "tws-it-spells.Item.BBBBBBBBBBBBBBBB");
  const up = itemSwap(mine, { en, it }, "it", { mapUuid });
  assert.equal(up.name, "Bacchetta");
  assert.equal(up["system.description"], undefined); // edited: kept
  assert.equal(up["system.fx"][0].text, "Brilla");
  assert.equal(up["system.fx"][1].spell, "Compendium.world.tws-it-spells.Item.BBBBBBBBBBBBBBBB");
  assert.equal(Object.keys(up).some(k => /equipped|durability/.test(k)), false);
  assert.equal(itemSwap({ name: "Bacchetta", system: { description: "<p>Una bacchetta</p>" } }, { en, it }, "it"), null);
});

test("actorSwap: Monster name and action rows by position, Champions keep their name, loot and Body part of", () => {
  const en = { name: "Goblin", system: { notes: "n", actions: [{ name: "Bite", effect: "Ouch" }] } };
  const it = { name: "Goblino", system: { notes: "n", actions: [{ name: "Morso", effect: "Ahi" }] } };
  const m = { type: "monster", name: "Goblin", system: { hearts: { value: 3 }, actions: [{ id: "x", name: "Bite", effect: "Ouch", toHit: 6 }, { name: "Extra", effect: "" }] },
    flags: { "twilight-sword": { loot: [{ uuid: "A" }], partOf: "Big Goblin" } } };
  const up = actorSwap(m, { en, it }, "it", { mapUuid: u => (u === "A" ? "B" : u), partOf: n => (n === "Big Goblin" ? "Goblino Grosso" : undefined) });
  assert.equal(up.name, "Goblino");
  assert.deepEqual(up["system.actions"][0], { id: "x", name: "Morso", effect: "Ahi", toHit: 6 });
  assert.deepEqual(up["system.actions"][1], { name: "Extra", effect: "" });
  assert.deepEqual(up["flags.twilight-sword.loot"], [{ uuid: "B" }]);
  assert.equal(up["flags.twilight-sword.partOf"], "Goblino Grosso");
  assert.equal(actorSwap({ type: "champion", name: "Goblin", system: {} }, { en, it }, "it"), null);
});

