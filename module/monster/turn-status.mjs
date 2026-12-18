/**
 * Statuses at the start of a Turn (core p. 54): Burn → 1 damage; Poison → Vitality or 1D4 damage; Stun → Vitality or
 * skip the Turn. Damage that is not an attack: no Armor. The lead GM posts one card for whoever starts their Turn:
 * Burn is applied at once, Poison and Stun get a Roll button for the owner (Monsters have no Vitality: a line for the GM).
 */
import { isLeadGM } from "../socket.mjs";
import { postNotice } from "./notice.mjs";

const done = new Set(); // combat|round|turn already handled (lead GM)

async function onTurn(combat) {
  const c = combat.combatant, actor = c?.actor;
  if (!actor || c.defeated || actor.statuses?.has("dead")) return;
  const st = actor.statuses ?? new Set();
  const has = ["burn", "poison", "stun"].filter(s => st.has(s));
  if (!has.length) return;
  const key = `${combat.id}|${combat.round}|${combat.turn}`;
  if (done.has(key)) return;
  done.add(key);
  const name = c.token?.name ?? actor.name;
  const lines = [], btns = [];
  if (has.includes("burn")) {
    const { hurt } = await import("./mdefend.mjs");
    const r = await hurt(actor, "1", { armor: false });
    lines.push({ icon: "fa-fire", cls: "tws-mrider", key: "TWS.TurnFx.lost", data: { st: "TWS.Status.burn", name, n: String(r.n) } });
  }
  for (const s of ["poison", "stun"].filter(x => has.includes(x))) {
    if (actor.type === "monster") { lines.push({ icon: s === "stun" ? "fa-face-dizzy" : "fa-skull-crossbones", key: "TWS.TurnFx.has", data: { st: `TWS.Status.${s}`, name } }); continue; }
    btns.push({ m: "save", pub: true, icon: "fa-dice-d20", key: "TWS.TurnFx.roll", data: { st: `TWS.Status.${s}`, ab: "TWS.Ability.vit.abbr" },
      save: { ab: "vit", statuses: [], dur: "", durN: "", feat: game.i18n.localize(`TWS.Status.${s}`), only: actor.uuid,
        ...(s === "poison" ? { dmg: "1d4", noArmor: true, lost: "TWS.Status.poison" } : { skip: { combat: combat.id, round: combat.round, turn: combat.turn } }) }, rolled: [] });
  }
  await postNotice({ title: name, icon: "fa-hourglass-start", sub: ["TWS.TurnFx.title"], lines, btns, gm: actor.type === "monster",
    speaker: ChatMessage.getSpeaker({ actor, token: c.token }) });
}

export function registerTurnStatus() {
  Hooks.on("updateCombat", (combat, changes) => {
    try {
      if (!isLeadGM() || !combat?.started) return;
      if (!("turn" in changes) && !("round" in changes)) return;
      onTurn(combat).catch(err => console.error("twilight-sword | turn statuses", err));
    } catch (err) { console.error("twilight-sword | turn statuses", err); }
  });
  Hooks.on("deleteCombat", () => { done.clear(); });
}
