// Last HOPE: one Session per real day, the day starting at 5 in the morning.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionKey } from "../module/dice/rules.mjs";

test("past midnight is still the same Session", () => {
  assert.equal(sessionKey(new Date(2026, 11, 23, 21, 0)), "2026-12-23");
  assert.equal(sessionKey(new Date(2026, 11, 24, 1, 30)), "2026-12-23");
  assert.equal(sessionKey(new Date(2026, 11, 24, 7, 0)), "2026-12-24");
});
