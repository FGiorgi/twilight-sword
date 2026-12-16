/**
 * Notice cards (automation round, 2026-12-16): fight set-up, boss thresholds, body parts, riders, "plays a Turn".
 * Mostly GM only. Buttons call a handler by name (btn.m) and are marked done on the card.
 */
const HANDLERS = new Map();

/** Register what a notice button does: fn(message, btn) → truthy when done. */
export const onNotice = (m, fn) => HANDLERS.set(m, fn);

/** Post a notice. lines/btns: see noticeHTML in dice/card.mjs. gm = whisper to the GMs. */
export async function postNotice({ title, icon = "fa-bell", sub = [], text = "", lines = [], btns = [], gm = true, speaker = null }) {
  const whisper = gm ? game.users.filter(u => u.isGM).map(u => u.id) : [];
  return ChatMessage.create({
    type: "roll", speaker: speaker ?? { alias: game.user.name }, ...(whisper.length ? { whisper } : {}),
    system: { kind: "notice", extra: { title, icon, sub, notice: { text, lines, btns } } }
  });
}

/** A notice button was clicked (GM). */
export async function noticeClick(message, i) {
  const n = message.system?.extra?.notice ?? {};
  const btn = n.btns?.[i];
  if (!btn || btn.done) return;
  const fn = HANDLERS.get(btn.m);
  if (!fn) return;
  // public buttons (a roll for every player) do their own bookkeeping through the GM
  if (btn.pub) return fn(message, i);
  if (!game.user.isGM) return;
  const result = await fn(message, btn);
  if (!result) return;
  const btns = n.btns.map((b, k) => (k === i ? { ...b, done: true } : b));
  const lines = [...(n.lines ?? []), ...(Array.isArray(result) ? result : [])];
  await message.update({ "system.extra.notice.btns": btns, "system.extra.notice.lines": lines });
}
