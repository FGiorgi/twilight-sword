import { test } from "node:test";
import assert from "node:assert/strict";
import { effectGroup, cappedAt, lineRows } from "../module/data/effect-list.mjs";
import { newLine } from "../module/data/fx.mjs";

const line = o => ({ ...newLine("feat"), ...o });
const tough = n => ({ id: "t", name: "Tough", type: "feat", system: { fx: [
  line({ when: "always", kind: "maxHearts", amount: String(n) }), line({ when: "always", kind: "maxStamina", amount: String(n) }),
  line({ when: "always", kind: "slots", amount: String(n) })] } });

test("effect groups: statuses first, then from items, temporary, lasting", () => {
  const keys = ["poison", "prone"];
  assert.equal(effectGroup({ statuses: ["poison"], temporary: true }, keys), "status");
  assert.equal(effectGroup({ statuses: ["dead2"], fromItem: true }, keys), "items");
  assert.equal(effectGroup({ temporary: true }, keys), "temp");
  assert.equal(effectGroup({}, keys), "lasting");
});

test("caps (core p. 19): Max Hearts 35, Max Stamina 8; only when the total goes over", () => {
  assert.deepEqual(cappedAt([tough(10)], { vit: 16 }), { hearts: 35, stamina: 8 }); // 36 Hearts, 13 Stamina
  assert.deepEqual(cappedAt([tough(1)], { vit: 8 }), { hearts: null, stamina: null });
  assert.deepEqual(cappedAt([tough(5)], { vit: 8 }), { hearts: null, stamina: null }); // 23 Hearts; 3 + 5 = 8 Stamina is the cap, not over it
  assert.deepEqual(cappedAt([tough(6)], { vit: 8 }), { hearts: null, stamina: 8 }); // 9 Stamina → 8
});

test("line rows: lines in force only, with the cap on Max Hearts / Max Stamina", () => {
  const rows = lineRows([tough(10), { id: "w", name: "Bow", type: "weapon", system: { equipped: false, fx: [line({ when: "equipped", kind: "armor", amount: "2" })] } },
    { id: "a", name: "Mail", type: "armor", system: { worn: true, fx: [line({ when: "worn", kind: "dis", on: "ste" }), line({ when: "worn", kind: "heal", amount: "3" })] } }],
  { hearts: 35, stamina: 8 });
  assert.deepEqual(rows.map(r => [r.name, r.kind, r.amount, r.on, r.cap]), [
    ["Tough", "maxHearts", "10", "", 35], ["Tough", "maxStamina", "10", "", 8], ["Tough", "slots", "10", "", null], ["Mail", "dis", "", "ste", null]]);
});
