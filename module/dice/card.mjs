/**
 * Chat card (approved mock-up v5, made slim by the batch 2 mock-up v3.1). Built from `message.system`, so every viewer sees it
 * in their own language; light/dark follows the chat's own theme through CSS. On render our card replaces Foundry's whole
 * message (frame, header, background): speaker, time and delete sit in a slim row inside the card.
 * A small clover in the header's corner uses BOON (roller and GM only, while the Champion has BOON).
 */

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const loc = k => (typeof k === "string" && /^(TWS|TYPES)\./.test(k) && game.i18n.has(k)) ? game.i18n.localize(k) : String(k ?? "");
const fmt = (k, d) => game.i18n.format(k, d);
const DIE = `<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 36,11 36,29 20,38 4,29 4,11"/></svg>`;


const RESULT = { success: "TWS.Card.res.success", failure: "TWS.Card.res.failure", critical: "TWS.Card.res.critical", fumble: "TWS.Card.res.fumble" };
const RESULT_CLS = { success: "tws-ok", failure: "tws-fail", critical: "tws-crit", fumble: "tws-fum" };

function dieHTML(d, outcome, single, badge = false) {
  const cls = ["tws-die"];
  if (!d.kept) cls.push("tws-drop");
  else if (d.v === 1 && outcome === "critical") cls.push("tws-crit");
  else if (d.v === 12 && outcome === "fumble") cls.push("tws-fum");
  return `<span class="${cls.join(" ")}"${single ? "" : ` aria-label="${esc(d.kept ? d.v : fmt("TWS.Card.dropped", { n: d.v }))}"`}>${DIE}<span>${esc(d.v)}</span>${badge ? `<span class="tws-clv" aria-hidden="true"><i class="fa-solid fa-clover" inert></i></span>` : ""}</span>`;
}

function headerHTML(x, o = {}) {
  const pic = x.img && !/item-bag|mystery-man/.test(x.img) ? `<img src="${esc(x.img)}" alt="">` : `<i class="fa-solid ${esc(x.icon || "fa-dice-d20")}" inert></i>`;
  const sub = (x.sub ?? []).map(loc).filter(Boolean).join(" · ");
  const clover = o.boon ? `<button type="button" class="tws-cboon" data-tws-boon aria-label="${esc(loc("TWS.Boon.use"))}" data-tooltip="${esc(loc("TWS.Boon.use"))}"><i class="fa-solid fa-clover" inert></i></button>` : "";
  return `<div class="tws-ch">${clover}<span class="tws-ico">${pic}</span><span class="tws-tt"><b>${esc(loc(x.title))}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span></div>`;
}

/** Edge line under "Rolled X vs Y". */
function edgeText(s, x) {
  if (s.edge === "advantage") return loc("TWS.Card.edgeAdv");
  if (s.edge === "disadvantage") return loc("TWS.Card.edgeDis");
  return loc(x.cancelled ? "TWS.Card.edgeCancel" : "TWS.Card.edgeNone");
}

function reasonsHTML(s, x) {
  const lines = [];
  for (const a of s.advSources ?? []) lines.push(`<span class="tws-adv"><b>${esc(loc("TWS.Roll.advantage"))}</b> · ${esc(loc(a))}</span>`);
  for (const d of s.disSources ?? []) lines.push(`<span class="tws-dis"><b>${esc(loc("TWS.Roll.disadvantage"))}</b> · ${esc(loc(d))}</span>`);
  for (const m of x.mods ?? []) lines.push(`<span class="tws-mod"><b>${m.value > 0 ? "+" : "−"}${Math.abs(m.value)}</b> · ${esc(loc(m.label))}</span>`);
  if (x.boon) lines.push(`<span class="tws-boonr"><b>${esc(loc("TWS.Sheet.boon"))}</b> · ${esc(loc("TWS.Boon.reason"))}</span>`);
  if (x.ko) lines.push(`<span class="tws-dis"><b>${esc(loc("TWS.Status.ko"))}</b> · ${esc(loc("TWS.Card.koFails"))}</span>`);
  if (x.paidExpended) lines.push(`<span class="tws-mod">${esc(loc("TWS.Card.paidExpended"))}</span>`);
  if (s.kind === "spell" && s.outcome === "critical") lines.push(`<span class="tws-mod">${esc(loc("TWS.Card.spellStaysReady"))}</span>`);
  return lines.length ? `<div class="tws-reasons">${lines.join("")}</div>` : "";
}

function damageHTML(s, x) {
  if (!s.damage?.formula) return "";
  const parts = (x.damageParts ?? []).map(p => `${esc(String(p.formula).toUpperCase())}${p.element ? ` ${esc(loc(`TWS.Element.${p.element}`))}` : ""} (${esc(p.total)})`).join(" + ");
  const crit = s.damage.doubled ? ` × 2 ${esc(loc("TWS.Card.critical"))}` : "";
  return `<div class="tws-dmg"><span class="tws-h">${esc(loc("TWS.Card.damage"))}</span><b>${esc(s.damage.total)}</b><span class="tws-grow">${parts}${crit}</span></div>`;
}

/** The whole card as HTML. Never throws on odd data. */
export function cardHTML(s, o = {}) {
  const x = s?.extra ?? {};
  const look = "hud"; // one look since 2026-12-04 (Wood cut)
  const open = `<div class="tws-card tws-skin tws-look-${look}" data-tws-card>`;
  const head = (o.meta ?? "") + headerHTML(x, o);

  if (s.kind === "initiative") {
    const d = (x.dice ?? [])[0] ?? { v: s.result, kept: true };
    return `${open}${head}<div class="tws-cb"><div class="tws-init"><div class="tws-dice">${dieHTML(d, "", true)}</div>`
      + `<div class="tws-vs">${esc(loc("TWS.Sheet.initiative"))} <b>${esc(s.result)}</b></div></div></div></div>`;
  }
  if (s.kind === "feat" || s.kind === "use") {
    return `${open}${head}${x.description ? `<div class="tws-cb tws-desc">${x.description}</div>` : ""}</div>`;
  }

  const tgt = (x.targetNames ?? []).length
    ? `<div class="tws-tgt"><i class="fa-solid fa-crosshairs" inert></i> ${esc(loc("TWS.Card.target"))}: <b>${esc(x.targetNames.join(", "))}</b></div>` : "";
  let badged = false;
  const dice = (x.dice ?? []).map(d => { const b = !!x.boon && d.kept && !badged; if (b) badged = true; return dieHTML(d, s.outcome, (x.dice ?? []).length === 1, b); }).join("");
  const rolled = fmt("TWS.Card.rolledVs", { r: `<b>${esc(s.result)}</b>`, t: `<b>${esc(s.target)}</b>` });
  let res = "";
  if (x.action === "durability") {
    res = x.broken ? `<div class="tws-res tws-fail">${esc(loc("TWS.Card.res.broken"))}</div>`
      : `<div class="tws-res tws-ok">${esc(fmt("TWS.Card.res.worn", { n: x.after }))}</div>`;
  } else {
    const resKey = s.outcome === "critical" && s.kind === "attack" ? "TWS.Card.res.critHit" : RESULT[s.outcome];
    if (resKey) res = `<div class="tws-res ${RESULT_CLS[s.outcome]}">${esc(loc(resKey))}</div>`;
  }
  return `${open}${head}<div class="tws-cb">${tgt}`
    + `<div class="tws-rl"><div class="tws-dice">${dice}</div><div class="tws-vs">${rolled}${x.action === "durability" ? "" : `<span class="tws-edge-t">${esc(edgeText(s, x))}</span>`}</div></div>`
    + `${reasonsHTML(s, x)}${res}${damageHTML(s, x)}</div></div>`;
}

/** The actor who rolled (speaker), or null. */
export function speakerActor(message) {
  try { return message?.speakerActor ?? ChatMessage.getSpeakerActor(message?.speaker) ?? null; } catch { return null; }
}

/**
 * Can this viewer use BOON on this roll card? Own (or GM) rolls of a Champion who has BOON, not already critical,
 * not a K.O. auto-failure, Initiative or a Durability test, and not already turned by BOON.
 */
export function canUseBoon(message) {
  const s = message?.system, x = s?.extra ?? {};
  if (message?.type !== "roll" || !s) return false;
  if (!["check", "attack", "spell"].includes(s.kind) || ["durability", "initiative"].includes(x.action)) return false;
  if (!["success", "failure", "fumble"].includes(s.outcome) || x.ko || x.boon) return false;
  const actor = speakerActor(message);
  if (actor?.type !== "champion" || !actor.isOwner) return false;
  if (!game.user.isGM && !message.isAuthor) return false;
  return (Number(actor.system.boon?.value) || 0) > 0;
}

/** Slim row: speaker, whisper mark, time (kept up to date by Foundry's ChatLog), delete (ChatLog's own action). */
function metaHTML(message) {
  const actor = speakerActor(message);
  const img = actor?.img ?? message.author?.avatar ?? "";
  const who = message.alias || actor?.name || message.author?.name || "";
  const whisper = message.whisper?.length
    ? `<i class="fa-solid fa-user-secret tws-whisper" aria-label="${esc(message.whisper.map(id => game.users.get(id)?.name).filter(Boolean).join(", "))}"></i>` : "";
  const del = message.canUserModify(game.user, "delete")
    ? `<button type="button" class="tws-cdel" data-action="deleteMessage" aria-label="${esc(loc("TWS.Card.deleteMessage"))}"><i class="fa-solid fa-trash-can" inert></i></button>` : "";
  return `<div class="tws-cm"><span class="tws-who">${img ? `<img src="${esc(img)}" alt="">` : ""}${esc(who)}</span>${whisper}`
    + `<time class="message-timestamp">${esc(foundry.utils.timeSince(message.timestamp))}</time>${del}</div>`;
}

/** Hook: our card becomes the whole message for this viewer. Never throws. */
export function onRenderChatMessage(message, html) {
  try {
    if (message?.type !== "roll" || !message.isContentVisible || !html) return;
    const wrap = document.createElement("div");
    wrap.innerHTML = cardHTML(message.system, { meta: metaHTML(message), boon: canUseBoon(message) });
    html.classList.add("tws-cmsg");
    html.replaceChildren(...wrap.childNodes);
    html.querySelector("[data-tws-boon]")?.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { useBoon } = await import("./roll.mjs"); await useBoon(message); }
      catch (err) { console.error("twilight-sword | use BOON", err); }
    });
  } catch (err) { console.error("twilight-sword | chat card", err); }
}

/** BOON changed on a Champion: redraw their recent cards so the clovers appear or go. */
export function refreshBoonCards(actor) {
  try {
    if (!ui.chat?.rendered) return;
    const recent = game.messages.contents.slice(-60);
    for (const m of recent) if (m.type === "roll" && m.speaker?.actor === actor.id) ui.chat.updateMessage(m);
  } catch (err) { console.error("twilight-sword | BOON cards", err); }
}
