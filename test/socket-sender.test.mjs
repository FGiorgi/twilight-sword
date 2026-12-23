// The GM goes by the sender id Foundry's server gives, not by anything written in the message.
import { test } from "node:test";
import assert from "node:assert/strict";

test("a forged user id in the message is ignored", async () => {
  let receive;
  globalThis.foundry = { utils: { randomID: () => "window" } };
  const user = { id: "gm", isGM: true, isActiveGM: true };
  globalThis.window = { addEventListener() {} };
  globalThis.Hooks = { on() {}, once() {} };
  globalThis.game = { user, users: { get: id => id === "gm" ? user : { id, isGM: false }, activeGM: user },
    socket: { on: (_, fn) => { receive = fn; }, emit() {} } };
  const realInterval = globalThis.setInterval, realNow = Date.now;
  globalThis.setInterval = () => 0;
  const S = await import("../module/socket.mjs");
  const seen = [];
  S.onGM("probe", (payload, userId) => seen.push(userId));
  S.registerSocket();
  Date.now = () => realNow() + 5000;   // past the window election
  await receive({ type: "probe", userId: "gm", payload: {} }, "player");
  await receive({ type: "probe", userId: "gm", payload: {} });
  Date.now = realNow; globalThis.setInterval = realInterval;
  assert.deepEqual(seen, ["player"]);
});
