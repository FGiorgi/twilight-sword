/**
 * The world's content language (2026-12-18): the GM picks English or Italian for the world; imports bring in both
 * languages; changing it swaps the world's content live (import/lang-switch.mjs, §11.34); every compendium lookup (Advancement, feat choices, spell lists, the old-world importer) skips the
 * other language's imported compendiums ("tws-<lang>-…"). The UI still follows each user's own Foundry language.
 */
import { SYSTEM_ID } from "./config.mjs";

export const CONTENT_LANGS = ["en", "it"];
const KEY = "contentLang";

/** The GM's (or this user's) Foundry language as a content language. */
export const uiLang = () => (game.i18n?.lang?.startsWith("it") ? "it" : "en");

/** The world's content language: "en" or "it". */
export function contentLang() {
  try { const v = game.settings.get(SYSTEM_ID, KEY); if (CONTENT_LANGS.includes(v)) return v; } catch { /* not registered yet */ }
  return uiLang();
}

/** The language of an imported compendium ("tws-en-feats" → "en"), or "" for any other compendium. */
export const packLang = pack => (/^tws-(en|it)-/.exec(pack?.metadata?.name ?? "") ?? [])[1] ?? "";

/** Is this compendium usable in this world? Imported ones only in the world's language; every other one always. */
export function packInLang(pack) {
  const l = packLang(pack);
  return !l || l === contentLang();
}

export function registerContentLang(onChange = null) {
  game.settings.register(SYSTEM_ID, KEY, {
    name: "TWS.Settings.contentLang.name", hint: "TWS.Settings.contentLang.hint",
    scope: "world", config: true, type: String, default: "", ...(onChange ? { onChange } : {}),
    choices: { en: "TWS.Import.en", it: "TWS.Import.it" }
  });
}

/** First start: a world with no content language takes the GM's Foundry language. */
export async function initContentLang() {
  if (!game.user?.isActiveGM) return;
  try {
    if (CONTENT_LANGS.includes(game.settings.get(SYSTEM_ID, KEY))) return;
    await game.settings.set(SYSTEM_ID, KEY, uiLang(), { twsNoSwap: true }); // nothing to swap: just remember it
  } catch (err) { console.error(`${SYSTEM_ID} | content language`, err); }
}
