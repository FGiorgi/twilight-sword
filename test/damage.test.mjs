// One damage rule for attack cards and riders: element, Armor, temporary Hearts first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { suffer } from "../module/monster/mdefend.mjs";

const actor = (type, hearts, armor = 0, items = []) => ({ type, items: { contents: items }, effects: [], appliedEffects: [],
  system: { hearts, armor: { value: armor } }, update(u) { this.wrote = u; } });

test("Armor, then temporary Hearts; Champions go below 0, others stop at 0", async () => {
  const c = actor("champion", { value: 2, temp: 1 }, 1);
  assert.equal((await suffer(c, 5)).taken, 4);
  assert.deepEqual(c.wrote, { "system.hearts.value": -1, "system.hearts.temp": 0 });
  const n = actor("npc", { value: 2 });
  await suffer(n, 5, { armor: false });
  assert.deepEqual(n.wrote, { "system.hearts.value": 0 });
});

test("a broken item's resistance counts for nothing", async () => {
  const shield = dura => ({ type: "weapon", name: "S", system: { equipped: true, durability: { value: dura, track: "on" }, fx: [{ kind: "resist", element: "fire", when: "equipped" }] } });
  const whole = await suffer(actor("champion", { value: 9 }, 0, [shield(3)]), 4, { element: "fire" });
  const broken = await suffer(actor("champion", { value: 9 }, 0, [shield(0)]), 4, { element: "fire" });
  assert.ok(whole.taken < broken.taken);
});
