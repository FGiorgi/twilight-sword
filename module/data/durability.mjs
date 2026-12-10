/** Weapon durability (optional rule, core p. 72–73): is it tracked, is the weapon broken? */
import { SYSTEM_ID } from "../config.mjs";

/** Is the optional Durability rule on (world setting)? false before the settings exist. */
export function durabilityOn() {
  try { return !!game.settings.get(SYSTEM_ID, "durability"); } catch { return false; }
}

/** Does this weapon track durability? Its own choice, or the world setting (user, 2026-12-04). */
export function duraTracked(item) {
  const t = item?.system?.durability?.track ?? "default";
  return item?.type === "weapon" && (t === "on" || (t === "default" && durabilityOn()));
}

/** A tracked weapon (shields too) at 0 durability: it can't be used and its lines stop counting (user, 2026-12-10). */
export const isBroken = item => duraTracked(item) && item.system.durability?.value === 0;
