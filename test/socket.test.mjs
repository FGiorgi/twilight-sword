import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.foundry = { utils: { randomID: () => "window" } };
globalThis.game = { user: { id: "gm", isGM: true } };
const { asGM, onGMInTurn, inTurn } = await import("../module/socket.mjs");

const later = () => new Promise(r => setTimeout(r, 5));

test("two requests at once: the second reads what the first wrote", async () => {
  const stack = { qty: 1 }, got = [];
  onGMInTurn("take", async ({ who }) => {
    const n = stack.qty;
    if (n < 1) return;
    await later();
    stack.qty = n - 1;
    got.push(who);
  });
  await Promise.all([asGM("take", { who: "a" }), asGM("take", { who: "b" })]);
  assert.deepEqual(got, ["a"]);
});

test("a failed task does not block the next one", async () => {
  await assert.rejects(inTurn(async () => { throw new Error("boom"); }));
  assert.equal(await inTurn(() => "next"), "next");
});
