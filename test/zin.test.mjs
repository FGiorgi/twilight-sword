import test from "node:test";
import assert from "node:assert/strict";
import * as Z from "../module/party/zin.mjs";

test("values in Green and back in the biggest coins", () => {
  assert.equal(Z.toGreen({ green: 3, blue: 2, red: 1 }), 123);
  assert.deepEqual(Z.fromGreen(123), { green: 3, blue: 2, red: 1 });
  assert.deepEqual(Z.fromGreen(0), { green: 0, blue: 0, red: 0 });
  assert.deepEqual(Z.purse({ green: -2, blue: "4", red: null }), { green: 0, blue: 4, red: 0 });
});

test("take straight from the purse when the colours are there", () => {
  assert.deepEqual(Z.take({ green: 5, blue: 3, red: 1 }, { green: 2, blue: 1, red: 1 }), { green: 3, blue: 2, red: 0 });
});

test("take makes change by breaking bigger coins", () => {
  // 5 Green from 1 Red: Red → 10 Blue, Blue → 10 Green
  assert.deepEqual(Z.take({ red: 1 }, { green: 5 }), { green: 5, blue: 9, red: 0 });
  assert.deepEqual(Z.take({ red: 2 }, { blue: 3 }), { green: 0, blue: 7, red: 1 });
});

test("take makes change by gathering smaller coins", () => {
  assert.deepEqual(Z.take({ blue: 15, green: 5 }, { red: 1 }), { green: 5, blue: 5, red: 0 });
  assert.deepEqual(Z.take({ blue: 9, green: 20 }, { red: 1, green: 10 }), { green: 0, blue: 0, red: 0 });
  assert.deepEqual(Z.take({ green: 30 }, { blue: 2 }), { green: 10, blue: 0, red: 0 });
});

test("take refuses more than the purse is worth", () => {
  assert.equal(Z.take({ green: 9 }, { blue: 1 }), null);
  assert.equal(Z.take({ red: 1 }, { red: 1, green: 1 }), null);
});

test("split counts in Green, pays the biggest coins, the remainder stays", () => {
  // 1 Red 2 Blue 5 Green = 125 among 3: 41 each (4 Blue 1 Green), 2 Green stay
  assert.deepEqual(Z.split({ red: 1, blue: 2, green: 5 }, 3), { share: { green: 1, blue: 4, red: 0 }, rest: { green: 2, blue: 0, red: 0 }, each: 41 });
  assert.deepEqual(Z.split({ red: 4 }, 2), { share: { green: 0, blue: 0, red: 2 }, rest: { green: 0, blue: 0, red: 0 }, each: 200 });
  assert.deepEqual(Z.split({ green: 2 }, 3).rest, { green: 2, blue: 0, red: 0 });
  assert.equal(Z.split({ red: 1 }, 0), null);
});
