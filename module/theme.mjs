/**
 * System theme (user, 2026-12-04): each player picks light or dark for the system's sheets, pop-ups and chat cards,
 * whatever Foundry itself uses. "auto" follows Foundry as before.
 */
import { SYSTEM_ID } from "./config.mjs";

/** "light" | "dark" when the player forced one, else null (follow Foundry). */
export function forcedTheme() {
  try { const v = game.settings.get(SYSTEM_ID, "theme"); return (v === "light" || v === "dark") ? v : null; }
  catch { return null; }
}

/** An application's classes with our forced theme in place of Foundry's (Foundry skips its own when "themed" is set). */
export function themeClasses(classes = []) {
  const t = forcedTheme();
  if (!t) return classes;
  return [...classes.filter(c => c !== "themed" && !/^theme-/.test(c)), "themed", `theme-${t}`];
}

/** Extra class for HTML we build ourselves (chat cards): " theme-dark", " theme-light" or "". */
export const themeCls = () => { const t = forcedTheme(); return t ? ` theme-${t}` : ""; };
