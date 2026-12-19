/**
 * Floating numbers over tokens (user, 2026-12-19), like Foundry's status texts: Hearts lost in red, Hearts gained in
 * green, Stamina lost or gained in blue. Temporary Hearts count as Hearts. Every client shows them on the tokens it
 * can see: the client making the change writes the old values into the update's options.
 */
const COLORS = { hurt: 0xe0412f, heal: 0x3fbf5a, stamina: 0x4aa3ff };
const num = v => Number(v) || 0;
const heartsOf = s => num(s?.hearts?.value) + num(s?.hearts?.temp);

function float(actor, text, color) {
  if (!canvas?.ready || !canvas.interface) return;
  if (game.settings.get("twilight-sword", "floatNumbers") === false) return;
  const tokens = actor.isToken ? [actor.token?.object] : actor.getActiveTokens(true);
  for (const t of tokens) {
    if (!t?.visible || !t.center) continue;
    canvas.interface.createScrollingText(t.center, text, {
      anchor: CONST.TEXT_ANCHOR_POINTS.TOP, direction: CONST.TEXT_ANCHOR_POINTS.TOP,
      fontSize: 32, fill: color, stroke: 0x000000, strokeThickness: 4, jitter: 0.25
    });
  }
}

export function registerFloatNumbers() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    try {
      const h = ["system.hearts.value", "system.hearts.temp"].some(p => foundry.utils.hasProperty(changes, p));
      const s = foundry.utils.hasProperty(changes, "system.stamina.value");
      if (h || s) options.twsFloat = { h: heartsOf(actor.system), s: num(actor.system.stamina?.value) };
    } catch (err) { console.error("twilight-sword | float numbers", err); }
  });
  Hooks.on("updateActor", (actor, changes, options) => {
    try {
      const was = options?.twsFloat;
      if (!was) return;
      const dh = heartsOf(actor.system) - num(was.h), ds = num(actor.system.stamina?.value) - num(was.s);
      if (dh) float(actor, `${dh > 0 ? "+" : "−"}${Math.abs(dh)}`, dh > 0 ? COLORS.heal : COLORS.hurt);
      if (ds) setTimeout(() => { try { float(actor, `${ds > 0 ? "+" : "−"}${Math.abs(ds)}`, COLORS.stamina); } catch { /* canvas gone */ } }, dh ? 350 : 0);
    } catch (err) { console.error("twilight-sword | float numbers", err); }
  });
}
