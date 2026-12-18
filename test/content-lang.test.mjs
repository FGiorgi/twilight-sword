// The world's content language: imported compendiums of the other language are skipped.
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.game = { i18n: { lang: "en" }, settings: { get: () => "it" } };
const { packLang, packInLang, contentLang } = await import("../module/content-lang.mjs");
const pack = name => ({ metadata: { name } });

test("content language: only the world's imported compendiums, every other one", () => {
  assert.equal(contentLang(), "it");
  assert.equal(packLang(pack("tws-en-feats")), "en");
  assert.equal(packLang(pack("my-homebrew")), "");
  assert.equal(packInLang(pack("tws-it-feats")), true);
  assert.equal(packInLang(pack("tws-en-feats")), false);
  assert.equal(packInLang(pack("my-homebrew")), true);
  game.settings.get = () => "";
  assert.equal(contentLang(), "en"); // not set yet: this user's language
});
