/**
 * Chat card (approved mock-up v5, made slim by the batch 2 mock-up v3.1). Built from `message.system`, so every viewer sees it
 * in their own language; light/dark follows the chat's own theme through CSS. On render our card replaces Foundry's whole
 * message (frame, header, background): speaker, time and delete sit in a slim row inside the card.
 * A small clover in the header's corner uses BOON (roller and GM only, while the Champion has BOON).
 */

import { themeCls } from "../theme.mjs";
import { sessionKey } from "./rules.mjs";
import { SYSTEM_ID, TWS } from "../config.mjs";
import { linePlan } from "../data/fx.mjs";
import { featRowHTML, freeDefenseHTML } from "../feats/card-buttons.mjs";
import { fxChip, fxLabel } from "../sheets/monster-sheet-html.mjs";
import { lastingText } from "../craft/consume.mjs";
import { partsViewer, wirePartsCard } from "../parts/parts.mjs";
import { choicesFor } from "../monster/mdefend.mjs";
import { journeyHTML, wireJourneyCard } from "../journey/journey-card.mjs";
import { propertyTag } from "../tables/rule-tables.mjs";
import { smithHTML, wireSmith } from "../party/smith.mjs";
import { safeNodes } from "./safe.mjs";
import { allKo, hasBoon } from "../defeat/defeat-math.mjs";
import { duraTracked } from "../data/durability.mjs";
import { weaponMatches } from "../data/fx.mjs";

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
  const sub = (x.sub ?? []).map(p => (p && typeof p === "object" && p.k) ? fmt(p.k, p.d ?? {}) : loc(p)).filter(Boolean).join(" · ");
  const clover = o.boon ? `<button type="button" class="tws-cboon" data-tws-boon aria-label="${esc(loc("TWS.Boon.use"))}" data-tooltip="${esc(loc("TWS.Boon.use"))}"><i class="fa-solid fa-clover" inert></i></button>`
    : o.lastHope ? `<button type="button" class="tws-cboon tws-clast" data-tws-lasthope aria-label="${esc(loc("TWS.Boon.lastHope"))}" data-tooltip="${esc(loc("TWS.Boon.lastHope"))}"><i class="fa-solid fa-sun" inert></i></button>` : "";
  return `<div class="tws-ch">${clover}<span class="tws-ico">${pic}</span><span class="tws-tt"><b>${esc(x.title && typeof x.title === "object" ? fmt(x.title.k, x.title.d ?? {}) : loc(x.title))}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</span></div>`;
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
  if (x.boon && !x.lastHope) lines.push(`<span class="tws-boonr"><b>${esc(loc("TWS.Sheet.boon"))}</b> · ${esc(loc("TWS.Boon.reason"))}</span>`);
  if (x.noArmor && s.kind === "spell") lines.push(`<span class="tws-mod"><b>${esc(loc("TWS.Card.noArmor"))}</b></span>`);
  if (x.sneak) lines.push(`<span class="tws-adv"><b>${esc(loc("TWS.Card.sneak"))}</b>${x.sneakBy ? ` (${esc(x.sneakBy)})` : ""} · ${esc(loc("TWS.Card.sneakWhy"))}</span>`);
  if (x.lastHope) lines.push(`<span class="tws-boonr"><b>${esc(loc("TWS.Boon.lastHopeT"))}</b> · ${esc(fmt("TWS.Boon.lastHopeN", { n: x.lastHope }))}</span>`);
  if (x.ko) lines.push(`<span class="tws-dis"><b>${esc(loc("TWS.Status.ko"))}</b> · ${esc(loc("TWS.Card.koFails"))}</span>`);
  if (x.paidExpended) lines.push(`<span class="tws-mod">${esc(loc("TWS.Card.paidExpended"))}</span>`);
  if (s.kind === "spell" && s.outcome === "critical") lines.push(`<span class="tws-mod">${esc(loc("TWS.Card.spellStaysReady"))}</span>`);
  return lines.length ? `<div class="tws-reasons">${lines.join("")}</div>` : "";
}

/** "× 2 critical" under the damage dice. */
const dmgExtra = s => (s.damage?.doubled ? `<div class="tws-rd-x">× 2 ${esc(loc("TWS.Card.critical"))}</div>` : "");

function damageHTML(s, x, clickable = false) {
  if (!s.damage?.formula) return "";
  const parts = (x.damageParts ?? []).map(p => p.label ? `${esc(p.total)} (${esc(loc(p.label))})` : `${esc(String(p.formula).replace(/(d\d+)r1/gi, "$1").toUpperCase())}${p.element ? ` ${esc(loc(`TWS.Element.${p.element}`))}` : ""} (${esc(p.total)})`).join(" + ");
  const crit = (s.damage.doubled ? ` × 2 ${esc(loc("TWS.Card.critical"))}` : "") + (x.doubledBy ? ` × 2 ${esc(x.doubledBy)}` : "");
  return `<div class="tws-dmg"${clickable ? ' data-tws-rd="dmg"' : ""}><span class="tws-h">${esc(loc("TWS.Card.damage"))}</span><b>${esc(s.damage.total)}</b><span class="tws-grow">${parts}${crit}</span></div>`;
}

/* ---------------------------------------- roll details (user, 2026-12-10): click a result to see the dice, like Foundry's own */

/** Which parts are open, per message ("id|test", "id|dmg"): kept while the chat redraws. */
const OPEN = new Set();

/** The card's rolls split by part: { test: Roll[], dmg: Roll[] } (message.rolls in the order they were made). */
function rollParts(s, x, rolls = []) {
  const list = [...(rolls ?? [])];
  if (!list.length) return { test: [], dmg: [] };
  if (s.kind === "monster") {
    let i = 0;
    if (x.dieRoll != null) i++;              // the action die (shown in the subtitle)
    const test = Number(s.target) > 0 ? list.slice(i, ++i) : [];
    return { test, dmg: s.damage?.formula ? list.slice(i) : [] };
  }
  return { test: list.slice(0, 1), dmg: list.slice(1) };
}

/** One part's panel: each roll's formula and total, then every die (dropped struck, highest teal, lowest red). */
function detailHTML(rolls, { id, part, extra = "" }) {
  if (!rolls.length) return "";
  const rows = rolls.map(r => {
    const terms = (r.dice ?? []).map(d => {
      const dice = (d.results ?? []).map(res => {
        const c = ["tws-fd"];
        if (res.discarded || res.active === false) c.push("tws-drop");
        else if (res.result === d.faces) c.push("tws-max");
        else if (res.result === 1) c.push("tws-min");
        return `<span class="${c.join(" ")}">${esc(res.result)}</span>`;
      }).join("");
      // like Foundry's tooltip: each dice part as "formula … total", its dice under it
      return `<div class="tws-rd-t"><div class="tws-rd-h"><span>${esc(String(d.expression ?? d.formula ?? "").toUpperCase())}</span><b>${esc(d.total)}</b></div><div class="tws-rd-d">${dice}</div></div>`;
    }).join("");
    // the whole formula only when it has more than one dice part or a modifier ("1D8 + 1")
    const single = (r.dice ?? []).length === 1 && Number(r.dice[0].total) === Number(r.total);
    const head = single ? "" : `<div class="tws-rd-h tws-rd-all"><span>${esc(String(r.formula ?? "").toUpperCase())}</span><b>${esc(r.total)}</b></div>`;
    return `<div class="tws-rd-r">${terms}${head}</div>`;
  }).join("");
  const open = OPEN.has(`${id}|${part}`);
  return `<div class="tws-rd" data-tws-rdp="${part}"${open ? "" : " hidden"}>${rows}${extra}</div>`;
}

/** Zin as coins, biggest first. */
const coinsHTML = z => ["red", "blue", "green"].filter(c => Number(z?.[c]) > 0).map(c => `<span class="tws-pt-coin"><i class="tws-coin tws-${c}" inert></i>${esc(z[c])}</span>`).join(" ") || "0";

/** Party cards (batch G): Take, Take multiple, Take Zin, Split evenly. */
function partyHTML(x, open, head) {
  const who = `<b>${esc(x.who)}</b>`;
  let body = "";
  if (x.action === "split") {
    const rows = (x.shares ?? []).map(s => `<span>${esc(s.name)}</span><span class="tws-pt-cline">${coinsHTML(x.share)}</span>`).join("");
    body = `<div class="tws-pt-cgrid">${rows}</div>`
      + (Object.values(x.rest ?? {}).some(v => Number(v) > 0) ? `<div class="tws-pt-cleft tws-pt-cline">${esc(loc("TWS.Party.left"))}: ${coinsHTML(x.rest)}</div>` : "");
  } else if (x.action === "takeZin") {
    body = `<div class="tws-pt-ctext">${fmt("TWS.Party.took", { name: who, what: coinsHTML(x.zin) })}</div>`;
  } else {
    const what = (x.items ?? []).map(i => `${esc(i.name)}${Number(i.n) > 1 ? ` ×${esc(i.n)}` : ""}`).join(", ");
    body = `<div class="tws-pt-ctext">${fmt("TWS.Party.took", { name: who, what })}</div>`;
  }
  return `${open}${head}<div class="tws-cb">${body}</div></div>`;
}

/* ---------------------------------------- Foraging, cooking, brewing (approved mock-up forage-craft v3, 2026-12-14) */

const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const plainDie = v => dieHTML({ v, kept: true }, "", false);
const propTag = p => propertyTag(p);
const LINE_ICON = { slots: "fa-sack-xmark", rollBonus: "fa-dice-d20", adv: "fa-circle-up", dis: "fa-circle-down", weaponDamage: "fa-khanda", ability: "fa-arrow-up",
  hot: "fa-temperature-high", cold: "fa-temperature-low", resist: "fa-shield-halved", immune: "fa-shield", maxHearts: "fa-heart", maxStamina: "fa-bolt", armor: "fa-shield-halved", reactions: "fa-person-running" };

/** Effect rows of a use (and of a brewing mishap): icon + text grid. */
function useRows(rows = []) {
  const n = v => Math.trunc(Number(v) || 0);
  return rows.map(r => {
    switch (r.t) {
      case "hearts": return `${CI("fa-heart")}<span>${esc(loc("TWS.Sheet.hearts"))} ${esc(r.from)} → <b>${esc(r.to)}</b>${r.f ? ` <small>(${esc(r.f)}: ${esc(r.n)})</small>` : ""}</span>`;
      case "temp": return `${CI("fa-heart-circle-plus")}<span>${esc(fmt("TWS.Use.temp", { n: n(r.n) }))}</span>`;
      case "stamina": return `${CI("fa-bolt")}<span>${esc(loc("TWS.Sheet.stamina"))} ${esc(r.from)} → <b>${esc(r.to)}</b></span>`;
      case "removed": return `${CI("fa-circle-minus")}<span>${esc(fmt("TWS.Rest.removed", { s: loc(`TWS.Status.${r.s}`) }))}</span>`;
      case "given": return `${CI("fa-circle-plus")}<span>${esc(fmt("TWS.Use.given", { s: loc(`TWS.Status.${r.s}`) }))}</span>`;
      case "lasting": return `${CI(LINE_ICON[r.line?.kind] ?? "fa-hourglass-half")}<span>${esc(lastingText(r.line ?? {}))}</span>`;
      case "ended": return `${CI("fa-hourglass-end")}<span>${esc(loc("TWS.Rest.ends"))}: ${esc((r.names ?? []).join(", "))}</span>`;
      case "text": return `${CI("fa-circle-info")}<span>${esc(r.text)}</span>`;
      default: return "";
    }
  }).join("");
}

/** Eating and drinking. */
function consumeHTML(x, open, head) {
  const rows = useRows(x.rows);
  return `${open}${head}<div class="tws-cb"><div class="tws-rs-sum">${rows || `${CI("fa-check")}<span>${esc(loc("TWS.Use.nothing"))}</span>`}</div></div></div>`;
}

/** Monster parts card (approved mock-up mockups/monster-parts.html v6): what was defeated; the GM also sees the dice and the loot. */
function partsHTML(x, o, open, head) {
  const p = x.parts ?? {}, v = o.parts ?? {};
  const list = (p.groups ?? []).map(g => `${CI("fa-dragon")}<span><b>${esc(g.name)}</b> ×${esc(g.n)}</span><small>${v.gm
    ? esc(`${loc("TWS.Parts.threat")} ${g.threat > 0 ? g.threat : "X"} · D${g.die} · ${String(g.amount).toUpperCase()}`) : ""}</small>`).join("");
  const label = p.mode === "homebrew" ? esc(loc("TWS.Parts.gather")) : `${esc(loc("TWS.Parts.gather"))} · ${esc(loc("TWS.Ability.per.abbr"))}`;
  const go = p.done ? `<div class="tws-mp-done">${CI("fa-check")}<span>${fmt("TWS.Parts.by", { name: `<b>${esc(p.done.name)}</b>` })}</span></div>`
    : v.can ? `<div class="tws-mp-go"><button type="button" class="tws-cbtn" data-tws-parts>${CI("fa-bone")}${label}</button></div>` : "";
  let loot = "";
  if (v.gm && (p.groups ?? []).some(g => (g.loot ?? []).length)) {
    const chip = l => l.kind === "table"
      ? `<button type="button" class="tws-mp-chip tws-mp-chest" data-tws-chest="${esc(l.key)}">${CI("fa-box-archive")}${esc(l.name)} <small>${CI("fa-dice-d20")}</small></button>`
      : `<span class="tws-mp-chip" draggable="true" data-tws-loot data-uuid="${esc(l.uuid)}"${l.n ? ` data-n="${esc(l.n)}"` : ""}><span class="tws-mp-ic">${CI(l.ic || "fa-sack")}</span>${esc(l.name)}${l.n ? ` <small>${esc(String(l.n).toUpperCase())}</small>` : ""}</span>`;
    const rows = p.groups.filter(g => (g.loot ?? []).length).map(g => `<div class="tws-mp-lrow"><span class="tws-mp-ln">${esc(g.name)}</span><span class="tws-mp-chips">${g.loot.map(chip).join("")}</span></div>`).join("");
    loot = `<div class="tws-cgm tws-mp-loot"><div class="tws-mp-lh">${CI("fa-eye-slash")}${esc(loc("TWS.Parts.loot"))} · ${esc(loc("TWS.Parts.gmOnly"))}<span class="tws-cnote tws-mp-drag">${esc(loc("TWS.Parts.drag"))}</span></div>${rows}</div>`;
  }
  return `${open}${head}<div class="tws-cb"><div class="tws-mp-list">${list}</div>${go}${loot}</div></div>`;
}

/** What gathering Monster parts found (check card). */
function gatherHTML(g, s) {
  if (g.pending) return "";
  const out = [];
  if (g.trouble) out.push(`<div class="tws-cr-warn">${CI("fa-triangle-exclamation")}<span class="tws-cr-trouble">${esc(loc("TWS.Forage.trouble"))}</span></div>`);
  if (g.noTable) out.push(`<div class="tws-cr-used">${esc(loc("TWS.Forage.noTable"))}</div>`);
  if ((g.found ?? []).length) {
    const plus = n => (n ? `<span class="tws-mp-plus">+${esc(n)}</span>` : "");
    const items = g.found.map(f => `<details class="tws-mp-item"><summary><span class="tws-mp-ic">${CI("fa-bone")}</span><span><b>${esc(f.n)}</b> × ${esc(f.name)}${f.missing ? ` <small>· ${esc(loc("TWS.Forage.missing"))}</small>` : ""}</span>${CI("fa-chevron-down")}</summary>`
      + `<div class="tws-mp-rolls">${f.rolls.map(r => `<div class="tws-dice">${plainDie(r.d)}</div><span>${esc(r.kind)} · D${esc(r.die)}${r.bonus ? `${plus(r.bonus)} = ${esc(r.v)}` : ""}</span><small>${esc(r.amount)} = ${esc(r.n)}</small>`).join("")}</div></details>`).join("");
    out.push(`<div class="tws-mp-found">${items}</div>`);
    if (g.found.some(f => !f.missing)) out.push(`<div class="tws-cr-used">${CI("fa-check")} ${esc(loc("TWS.Forage.added"))}</div>`);
  } else if (s.outcome === "failure") out.push(`<div class="tws-cr-used">${esc(loc("TWS.Forage.nothing"))}</div>`);
  const t = g.team;
  if (t) {
    const bits = [];
    if (t.h1?.length) bits.push(`${t.h1.slice(0, 3).map(n => `<b>${esc(n)}</b>`).join(", ")} +1`);
    if (t.hb?.length) bits.push(`${t.hb.map(n => `<b>${esc(n)}</b>`).join(", ")} ${esc(loc("TWS.Parts.r.hb").toLowerCase())}`);
    if (g.trouble && g.inTrouble?.length) out.push(`<div class="tws-mp-who">${esc(loc("TWS.Parts.inTrouble"))}: <b>${esc(g.inTrouble.join(", "))}</b>${t.sit?.length ? ` · ${esc(fmt("TWS.Parts.safe", { names: t.sit.join(", ") }))}` : ""}</div>`);
    else if (bits.length || t.sit?.length) out.push(`<div class="tws-mp-who">${bits.length ? `${esc(loc("TWS.Parts.helps"))}: ${bits.join(" · ")}` : ""}${bits.length && t.sit?.length ? " · " : ""}${t.sit?.length ? esc(fmt("TWS.Parts.safe", { names: t.sit.join(", ") })) : ""}</div>`);
  }
  return out.join("");
}

/** What foraging found (check card). */
function forageHTML(f, s) {
  if (f.trouble) return `<div class="tws-cr-warn">${CI("fa-triangle-exclamation")}<span class="tws-cr-trouble">${esc(loc("TWS.Forage.trouble"))}</span></div>`;
  if (f.noTable) return `<div class="tws-cr-used">${esc(loc("TWS.Forage.noTable"))}</div>`;
  if (!(f.found ?? []).length) return s.outcome === "failure" ? `<div class="tws-cr-used">${esc(loc("TWS.Forage.nothing"))}</div>` : "";
  const rows = f.found.map(x => `<div class="tws-dice">${plainDie(x.d)}</div><span><b>${esc(x.n)}</b> × ${esc(x.name)} <small>(${esc(x.formula)})</small>${x.missing ? ` <small>· ${esc(loc("TWS.Forage.missing"))}</small>` : ""}</span>`).join("");
  const added = f.found.some(x => !x.missing) ? `<div class="tws-cr-used">${CI("fa-check")} ${esc(loc("TWS.Forage.added"))}</div>` : "";
  return `<div class="tws-fg-found">${rows}</div>${added}`;
}

/** What cooking or brewing made (check card). */
function craftHTML(c) {
  const out = [];
  if (c.halved) out.push(`<div class="tws-cr-line">${fmt("TWS.Craft.halved", { a: esc(c.pool), b: `<b>${esc(c.after)}</b>` })}</div>`);
  if (c.bonus > 0) out.push(`<div class="tws-cr-line">${esc(loc("TWS.Craft.critBonus"))}</div>`);
  if (c.result === "ok") {
    const tags = (c.props ?? []).map(propTag).join(" ");
    out.push(`<div class="tws-fg-found"><div class="tws-dice">${(c.dice ?? []).map(plainDie).join("")}</div><span>${esc(loc("TWS.Craft.pool"))} ${esc(c.after)} ${tags} → <b>${esc(c.total)}</b></span></div>`);
    if ((c.props ?? []).length > 1) out.push(`<div class="tws-cr-line">${fmt("TWS.Craft.half", { a: esc(c.total), b: `<b>${esc(c.value)}</b>` })}</div>`);
  }
  if (c.mishap) {
    out.push(`<div class="tws-fg-found"><div class="tws-dice">${plainDie(c.mishap.d)}</div><span><b>${esc(loc("TWS.Craft.mishap"))}</b> · ${esc(c.mishap.die ?? "D12")}</span></div>`);
    out.push(`<div class="tws-cr-warn">${CI("fa-burst")}<span>${esc(c.mishap.text)}</span></div>`);
    if ((c.mishapRows ?? []).length) out.push(`<div class="tws-rs-sum">${useRows(c.mishapRows)}</div>`);
  }
  if (c.result === "nothing") out.push(`<div class="tws-cr-warn">${CI("fa-xmark")}<span>${esc(loc("TWS.Craft.nothingMade"))}</span></div>`);
  if (c.noTable) out.push(`<div class="tws-cr-used">${esc(loc("TWS.Forage.noTable"))}</div>`);
  if (c.made) {
    out.push(`<div class="tws-cr-made">${CI("fa-box-open")}<span>${fmt("TWS.Craft.made", { n: `<b>${esc(c.made.n)}</b>`, name: `<b>${esc(c.made.name)}</b>` })}</span></div>`);
    const fx = (c.fx ?? []).map(f => `${CI("fa-circle-info")}<span>${f.prop ? propTag(f.prop) + " " : ""}${esc(f.text)}</span>`).join("");
    if (fx) out.push(`<div class="tws-cr-fx">${fx}</div>`);
  }
  if (c.used) out.push(`<div class="tws-cr-used">${esc(loc("TWS.Craft.used"))}: ${esc(c.used)}</div>`);
  return out.join("");
}

/** Rest cards (Short Rest, Forage, Rest), drawn in each viewer's language. */
function restHTML(x, open, head) {
  const I = c => `<i class="fa-solid ${c}" inert></i>`;
  const n = v => Math.trunc(Number(v) || 0);
  if (x.action === "forage") return `${open}${head}<div class="tws-cb"><div class="tws-rs-sum">${I("fa-seedling")}<span>${esc(loc("TWS.Rest.foraged"))}</span></div></div></div>`;
  let roll = "";
  if ((x.dice ?? []).length) {
    const dice = x.dice.map(d => dieHTML({ v: d.v, kept: true }, "", x.dice.length === 1)).join("");
    roll = `<div class="tws-rs-roll"><div class="tws-dice">${dice}</div><div class="tws-vs">${fmt("TWS.Rest.rolled", { f: esc(x.formula), n: `<b>${esc(x.total)}</b>` })}</div></div>`;
  }
  const pool = (p, icon, label, featAdd) => {
    if (!p || (n(p.add) === 0 && x.action !== "rest")) return "";
    const bits = [];
    // the feat's part shown apart: "(+7, +2 Fireside tune)"; the rest's own part is what is left
    const own = n(p.add) - Math.min(n(p.add), Math.max(0, n(featAdd)));
    if (x.action !== "rest" && n(featAdd) > 0 && x.feat) {
      if (own > 0) bits.push(`+${own}`);
      bits.push(`+${n(p.add) - own} ${esc(x.feat)}`);
    }
    return `${I(icon)}<span>${esc(loc(label))} ${esc(p.from)} → <b>${esc(p.to)}</b>${bits.length ? ` <small>(${bits.join(", ")})</small>` : ""}</span>`;
  };
  const rows = [
    x.removed ? `${I("fa-circle-minus")}<span>${esc(fmt("TWS.Rest.removed", { s: loc(`TWS.Status.${x.removed}`) }))}</span>` : "",
    pool(x.hearts, "fa-heart", "TWS.Sheet.hearts", x.featHearts),
    pool(x.stamina, "fa-bolt", "TWS.Sheet.stamina", x.featStamina),
    x.spell ? `${I("fa-wand-sparkles")}<span>${esc(fmt("TWS.Rest.recharged", { s: x.spell }))}</span>` : "",
    n(x.spellsN) > 0 ? `${I("fa-wand-sparkles")}<span>${esc(n(x.spellsN) === 1 ? loc("TWS.Rest.spells1") : fmt("TWS.Rest.spellsN", { n: x.spellsN }))}</span>` : "",
    (x.uses ?? []).length ? `${I("fa-rotate")}<span>${esc(loc("TWS.Rest.refills"))}: ${esc(x.uses.join(", "))}</span>` : "",
    (x.ended ?? []).length ? `${I("fa-hourglass-end")}<span>${esc(loc("TWS.Rest.ends"))}: ${esc(x.ended.join(", "))}</span>` : ""
  ].join("");
  const none = `${I("fa-check")}<span>${esc(loc("TWS.Rest.nothing"))}</span>`;
  return `${open}${head}<div class="tws-cb">${roll}<div class="tws-rs-sum">${rows || none}</div></div></div>`;
}

/* ---------------------------------------- Defeat (batch I, approved mock-up defeat v3) */

const DI = c => `<i class="fa-solid ${c}" inert></i>`;
const minus = v => String(Math.trunc(Number(v) || 0)).replace("-", "\u2212");

/** Save with BOON buttons for this viewer (o.savers) and the hint. */
function saveButtons(o) {
  const list = o.savers ?? [];
  if (!list.length) return "";
  const one = list.length === 1 && !game.user.isGM;
  const btns = list.map(a => `<button type="button" class="tws-cbtn" data-tws-save="${esc(a.uuid)}">${DI("fa-clover")}${esc(one ? loc("TWS.Defeat.save") : fmt("TWS.Defeat.saveOf", { name: a.name }))}</button>`).join("");
  const end = o.endFight ? `<button type="button" class="tws-cbtn" data-tws-endfight>${DI("fa-flag")}${esc(loc("TWS.Defeat.endFight"))}</button>` : "";
  return `<div class="tws-df-save">${btns}<div class="tws-df-hint">${esc(loc("TWS.Defeat.saveHint"))}</div>${end}</div>`;
}

/** The defeat lines under a Will card (or an auto K.O. card). */
function defeatLines(d, s) {
  let rows = `${DI("fa-heart-crack")}<span>${esc(fmt("TWS.Defeat.wound", { n: minus(d.hearts) }))}</span>`;
  const passed = s && ["success", "critical"].includes(s.outcome) && !d.ko;
  if (passed) rows += `${DI("fa-person-walking")}<span><b>${esc(fmt("TWS.Defeat.hangs", { name: d.name }))}</b></span>`;
  else if (d.ko || d.saved) {
    const ko = `<b>${esc(fmt("TWS.Defeat.isKo", { name: d.name }))}</b>`;
    rows += `${DI("fa-face-dizzy")}<span>${d.saved ? `<s>${ko}</s>` : ko}</span>`;
    if (d.saved) rows += `${DI("fa-clover")}<span>${esc(fmt("TWS.Defeat.saved", { name: d.saved.by }))}</span>`
      + `${DI("fa-heart")}<span>${fmt("TWS.Defeat.healed", { from: esc(minus(d.saved.from)), to: `<b>${esc(d.saved.to)}</b>`, roll: esc(d.saved.roll) })}</span>`;
  }
  return `<div class="tws-rs-sum tws-df-sum">${rows}</div>`;
}

/** Cards of kind "defeat": auto K.O., NPC at 0, turn start, fight lost. */
function defeatHTML(s, x, o, open) {
  const d = x.defeat ?? {};
  if (d.mode === "lost") {
    const head = (o.meta ?? "") + headerHTML({ ...x, title: "TWS.Defeat.lostT", sub: [], icon: "fa-skull" }, o);
    return `${open}${head}<div class="tws-cb"><div class="tws-df-lost"><span>${esc(loc("TWS.Defeat.lost"))}</span><small>${DI("fa-flag")} ${esc(loc("TWS.Defeat.ended"))}</small></div></div></div>`;
  }
  if (d.mode === "dropAsk") {
    const head = (o.meta ?? "") + headerHTML({ ...x, title: "TWS.Defeat.title", sub: [d.name ?? ""] }, o);
    const btn = d.done ? `<div class="tws-df-hint">${DI("fa-check")} ${esc(loc("TWS.Defeat.turnDone"))}</div>`
      : o.turnRoll ? `<button type="button" class="tws-cbtn" data-tws-turnwill>${DI("fa-dice-d20")}${esc(loc("TWS.Defeat.roll"))}</button><div class="tws-df-hint">${esc(loc("TWS.Defeat.again"))}</div>` : "";
    return `${open}${head}<div class="tws-cb"><div class="tws-df-auto">${fmt("TWS.Defeat.dropsTo", { name: `<b>${esc(d.name)}</b>`, h: `<b>${esc(minus(d.hearts))}</b>` })}</div>`
      + `<div class="tws-rs-sum tws-df-sum">${DI("fa-heart-crack")}<span>${esc(fmt("TWS.Defeat.wound", { n: minus(d.hearts) }))}</span></div>`
      + `<div class="tws-df-auto">${fmt("TWS.Defeat.rollTo", { n: esc(d.will) })}</div><div class="tws-df-save">${btn}</div></div></div>`;
  }
  if (d.mode === "turnAsk") {
    const head = (o.meta ?? "") + headerHTML({ ...x, title: fmt("TWS.Defeat.turnT", { name: d.name ?? "" }), sub: ["TWS.Defeat.title"] }, o);
    const btn = d.done ? `<div class="tws-df-hint">${DI("fa-check")} ${esc(loc("TWS.Defeat.turnDone"))}</div>`
      : o.turnRoll ? `<button type="button" class="tws-cbtn" data-tws-turnwill>${DI("fa-dice-d20")}${esc(loc("TWS.Defeat.roll"))}</button>` : "";
    return `${open}${head}<div class="tws-cb"><div class="tws-df-auto">${fmt("TWS.Defeat.turnQ", { name: `<b>${esc(d.name)}</b>`, h: `<b>${esc(minus(d.hearts))}</b>`, w: esc(d.will) })}</div>`
      + `<div class="tws-df-save">${btn}<div class="tws-df-hint">${esc(fmt("TWS.Defeat.turnSeen", { name: d.name ?? "" }))}</div></div></div></div>`;
  }
  const head = (o.meta ?? "") + headerHTML({ ...x, title: "TWS.Defeat.title", sub: [d.name ?? ""] }, o);
  if (d.mode === "npc") return `${open}${head}<div class="tws-cb"><div class="tws-rs-sum tws-df-sum">${DI("fa-face-dizzy")}<span><b>${esc(fmt("TWS.Defeat.npc", { name: d.name ?? "" }))}</b></span></div></div></div>`;
  // auto: more below 0 than Will
  return `${open}${head}<div class="tws-cb"><div class="tws-df-auto">${fmt("TWS.Defeat.auto", { name: `<b>${esc(d.name)}</b>`, n: `<b>${esc(d.below)}</b>`, w: esc(d.will) })}</div>`
    + `${defeatLines(d, null)}${saveButtons(o)}</div></div>`;
}

/** Advancement card: the new Way (if any) and the feat taken. */
function advanceHTML(x, open, head) {
  const f = x.feat ?? {};
  const way = f.way && TWS.WAYS?.[f.way] ? loc(TWS.WAYS[f.way]) : "";
  const pic = f.img && !/item-bag|mystery-man/.test(f.img) ? `<img src="${esc(f.img)}" alt="">` : `<i class="fa-solid fa-medal" inert></i>`;
  const mode = loc(f.mode === "active" ? "TWS.Sheet.active" : "TWS.Sheet.passive");
  const newWay = x.newWay && TWS.WAYS?.[x.newWay] ? `<div class="tws-adv-line">${fmt("TWS.Adv.follows", { name: `<b>${esc(x.sub?.[0] ?? "")}</b>`, way: esc(loc(TWS.WAYS[x.newWay])) })}</div>` : "";
  return `${open}${head}<div class="tws-cb">${newWay}<div class="tws-adv-got"><span class="tws-adv-ico">${pic}</span><span><b>${esc(f.name)}</b>`
    + `<small>${way ? `${esc(fmt("TWS.Adv.ofWay", { way }))} · ` : ""}${esc(mode)}</small></span></div></div></div>`;
}

/**
 * A notice (automation round, 2026-12-16): fight set-up, a boss threshold, a body part, a rider, a Monster's Turn.
 * Lines are keys + data, so each viewer reads them in their own language; data values are shown bold.
 * x.notice = { text: feat description (html, the feat's own), lines: [{ icon, key, data, cls }], btns: [{ m, icon, key, data, done }] }
 */
function noticeHTML(x, open, head) {
  const n = x.notice ?? {};
  const bold = d => Object.fromEntries(Object.entries(d ?? {}).map(([k, v]) => [k, `<b>${esc(loc(v))}</b>`]));
  const lines = (n.lines ?? []).map(l => (typeof l === "string" ? { icon: "fa-circle-info", key: l } : l)).map(l => `<div class="tws-ctook${l.cls ? ` ${esc(l.cls)}` : ""}">${CI(l.icon || "fa-circle-info")}<span>${fmt(l.key, bold(l.data))}</span></div>`).join("");
  const mine = b => {
    if (!b.pub) return game.user.isGM;
    // a player whose Champion already rolled doesn't see the button again
    if (!game.user.isGM && game.user.character && (b.rolled ?? []).includes(game.user.character.uuid)) return false;
    const only = b.only ?? b.save?.only;
    if (!only) return true;
    try { return game.user.isGM || !!fromUuidSync(only)?.isOwner; } catch { return game.user.isGM; }
  };
  const btns = (n.btns ?? []).map((b, i) => [b, i]).filter(([b]) => !b.done && mine(b)).map(([b, i]) => `<button type="button" class="tws-cbtn" data-tws-notice="${i}">${CI(b.icon || "fa-wand-magic-sparkles")}${esc(fmt(b.key, Object.fromEntries(Object.entries(b.data ?? {}).map(([k, v]) => [k, loc(v)]))))}</button>`).join("");
  return `${open}${head}<div class="tws-cb">${n.text ? `<div class="tws-desc">${n.text}</div>` : ""}${lines}${btns ? `<div class="tws-cacts">${btns}</div>` : ""}</div></div>`;
}

/** Champion creator (2026-12-18): a new Champion joins the party, or the BOON given at random. Names are never translated. */
function joinHTML(x, open, head) {
  if (x.boon) {
    const b = x.boon;
    return `${open}${head}<div class="tws-cb"><div class="tws-mk-boon">${fmt("TWS.Creator.boonGets", { name: `<b>${esc(b.name)}</b>` })}</div>`
      + `<div class="tws-mk-roll">D${esc(b.die)} → ${esc(b.roll)} · ${esc((b.names ?? []).join(", "))}</div></div></div>`;
  }
  const j = x.join ?? {};
  const kin = TWS.KINS?.[j.kin] ? loc(TWS.KINS[j.kin]) : "", way = TWS.WAYS?.[j.way] ? fmt("TWS.Adv.ofWay", { way: loc(TWS.WAYS[j.way]) }) : "";
  const line = (icon, html) => (html ? `<div>${CI(icon)}<span>${html}</span></div>` : "");
  const b = s => `<b>${esc(s)}</b>`;
  const zin = [j.green || j.dice ? fmt("TWS.Creator.joinGreen", { n: b(j.green ?? 0) }) : "", j.blue ? fmt("TWS.Creator.joinBlue", { n: b(j.blue) }) : ""].filter(Boolean).join(", ");
  return `${open}${head}<div class="tws-cb"><div class="tws-mk-cl">${line("fa-feather", esc([kin, way].filter(Boolean).join(" · ")))}`
    + `${line("fa-medal", (j.feats ?? []).map(b).join(" · "))}${line("fa-wand-magic-sparkles", esc((j.spells ?? []).join(", ")))}`
    + `${line("fa-coins", zin ? `Zin: ${j.dice ? `${esc(j.dice)} → ` : ""}${zin}` : "")}</div></div></div>`;
}

/** Import report (phase 0.4, GM only): content counts and rules left as text, or the actors imported. */
function importHTML(x, open, head) {
  const m = x.imp ?? {};
  const more = (summary, list) => list?.length
    ? `<details class="tws-imp-more"><summary>${esc(summary)}</summary><ul>${list.map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>` : "";
  if (m.mode === "content") {
    return `${open}${head}<div class="tws-cb"><div class="tws-imp-sum"><span>${esc(loc("TWS.Import.compendiums"))}</span><b>${esc(m.packs)}</b>`
      + `<span>${esc(loc("TWS.Import.docs"))}</span><b>${esc(m.docs)}</b></div>${more(fmt("TWS.Import.asText", { n: (m.text ?? []).length }), m.text)}</div></div>`;
  }
  const rows = (m.rows ?? []).map(r => `<span>${esc(r.name)} · ${esc(loc(`TYPES.Actor.${r.type}`))}${r.items ? ` · ${esc(fmt("TWS.Import.items", { n: r.items }))}` : ""}</span>`
    + `<b>${esc(loc(r.updated ? "TWS.Import.updated" : "TWS.Import.created"))}</b>`).join("");
  return `${open}${head}<div class="tws-cb"><div class="tws-imp-sum">${rows}</div>${more(fmt("TWS.Import.notFound", { n: (m.notFound ?? []).length }), m.notFound)}</div></div>`;
}

/** The whole card as HTML. Never throws on odd data. */
export function cardHTML(s, o = {}) {
  const x = s?.extra ?? {};
  const look = "hud"; // one look since 2026-12-04 (Wood cut)
  const open = `<div class="tws-card tws-skin tws-look-${look}${themeCls()}" data-tws-card>`;
  const head = (o.meta ?? "") + headerHTML(x, o);

  if (s.kind === "initiative") {
    const list = (x.dice ?? []).length ? x.dice : [{ v: s.result, kept: true }];
    const dice = list.map(d => dieHTML(d, "", list.length === 1)).join("");
    const edge = list.length > 1 || (s.advSources ?? []).length || (s.disSources ?? []).length ? `<span class="tws-edge-t">${esc(edgeText(s, x))}</span>` : "";
    const rp = rollParts(s, x, o.rolls);
    return `${open}${head}<div class="tws-cb"><div class="tws-init"${rp.test.length ? ' data-tws-rd="test"' : ""}><div class="tws-dice">${dice}</div>`
      + `<div class="tws-vs">${esc(loc("TWS.Sheet.initiative"))} <b>${esc(s.result)}</b>${edge}</div></div>${detailHTML(rp.test, { id: o.id, part: "test" })}${reasonsHTML(s, x)}</div></div>`;
  }
  if (s.kind === "monster") return monsterHTML(s, x, o, open);
  if (s.kind === "party") return partyHTML(x, open, head);
  if (s.kind === "rest") return restHTML(x, open, head);
  if (s.kind === "defeat") return defeatHTML(s, x, o, open);
  if (s.kind === "advance") return advanceHTML(x, open, head);
  if (s.kind === "import") return importHTML(x, open, head);
  if (s.kind === "consume") return consumeHTML(x, open, head);
  if (s.kind === "parts") return partsHTML(x, o, open, head);
  if (s.kind === "notice") return noticeHTML(x, open, head);
  if (s.kind === "join") return joinHTML(x, open, head);
  if (s.kind === "journey") return journeyHTML(x, open, head, o);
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
  const rp = rollParts(s, x, o.rolls);
  const FROM_ICON = { second: "fa-khanda", counter: "fa-khanda", reroll: "fa-rotate" };
  const from = x.from?.k ? `<div class="tws-cfrom"><i class="fa-solid ${FROM_ICON[x.from.k] ?? "fa-medal"}" inert></i><span>${fmt(`TWS.CardFeat.from.${x.from.k}`, { name: `<b>${esc(x.from.name)}</b>` })}</span></div>` : "";
  const noRx = x.noRx ? `<div class="tws-cwarn"><i class="fa-solid fa-triangle-exclamation" inert></i><span>${esc(loc("TWS.Reaction.rolledAnyway"))}</span></div>` : "";
  // cast from a magic item or a scroll (core p. 101): no roll; where it came from, the spell's text, its damage
  if (x.noRoll) {
    const fi = x.fromItem ?? {}, ic = fi.type === "consumable" ? "fa-scroll" : fi.type === "gear" ? "fa-toolbox" : "fa-khanda";
    const fromL = `<div class="tws-mi-from"><i class="fa-solid ${ic}" inert></i><span>${fmt("TWS.Magic.from", { name: `<b>${esc(fi.name)}</b>` })}</span></div>`;
    const gone = fi.gone ? `<div class="tws-ctook"><i class="fa-solid fa-scroll" inert></i><span>${esc(fmt("TWS.Magic.gone", { name: fi.name }))}</span></div>` : "";
    return `${open}${head}<div class="tws-cb">${fromL}${tgt}${x.description ? `<div class="tws-ctext">${x.description}</div>` : ""}${reasonsHTML(s, x)}${healHTML(x)}`
      + `${damageHTML(s, x, rp.dmg.length > 0)}${detailHTML(rp.dmg, { id: o.id, part: "dmg", extra: dmgExtra(s) })}${gone}${afterHTML(s, x, o.after)}</div></div>`;
  }
  return `${open}${head}<div class="tws-cb">${from}${noRx}${tgt}`
    + `<div class="tws-rl"${rp.test.length ? ' data-tws-rd="test"' : ""}><div class="tws-dice">${dice}</div><div class="tws-vs">${rolled}${x.action === "durability" ? "" : `<span class="tws-edge-t">${esc(edgeText(s, x))}</span>`}</div></div>`
    + `${detailHTML(rp.test, { id: o.id, part: "test" })}${reasonsHTML(s, x)}${res}${x.defeat ? defeatLines(x.defeat, s) + saveButtons(o) : ""}${x.forage ? forageHTML(x.forage, s) : ""}${x.craft ? craftHTML(x.craft) : ""}${x.gather ? gatherHTML(x.gather, s) : ""}${damageHTML(s, x, rp.dmg.length > 0)}${detailHTML(rp.dmg, { id: o.id, part: "dmg", extra: dmgExtra(s) })}${healHTML(x)}${o.feats ?? ""}${afterHTML(s, x, o.after)}</div></div>`;
}

/** A healing spell's Hearts, rolled on a success (given by Apply effects). */
const healHTML = x => x.heal ? `<div class="tws-dmg"><span class="tws-h">${esc(loc("TWS.Sheet.hearts"))}</span><b>${esc(x.heal.total)}</b><span class="tws-grow">${esc(x.heal.formula)} (${esc((x.heal.dice ?? []).join(", "))})</span></div>` : "";

/** "X took N (D − Armor A)". */
function tookHTML(t) {
  const riders = (t.riders ?? []).map(r => `<div class="tws-ctook tws-mrider">${CI("fa-burst")}<span>${fmt(r.n ? (Number(r.n) === 1 ? "TWS.Events.riderFor1" : "TWS.Events.riderFor") : "TWS.Events.rider", { feat: `<b>${esc(r.feat)}</b>`, name: esc(t.name), status: `<b>${esc(loc(`TWS.Status.${r.status}`))}</b>`, n: esc(r.n) })}</span></div>`).join("");
  return tookLine(t) + riders;
}
function tookLine(t) {
  if (t.by) return `<div class="tws-ctook"><i class="fa-solid fa-person-falling-burst" inert></i><span>${fmt("TWS.CardFeat.avoided", { name: `<b>${esc(t.name)}</b>`, feat: esc(t.by) })}</span></div>`;
  const how = t.mult === "weak" ? ` · ${esc(loc("TWS.Card.weak"))}` : t.mult === "resist" ? ` · ${esc(loc("TWS.Card.resist"))}` : t.mult === "immune" ? ` · ${esc(loc("TWS.Card.immune"))}` : "";
  return `<div class="tws-ctook"><i class="fa-solid fa-heart-crack" inert></i><span>${fmt("TWS.Card.took", { name: esc(t.name), n: `<b>${esc(t.n)}</b>`, dmg: esc(t.dmg), armor: esc(t.armor) })}${how}</span></div>`;
}

/** The GM-only box ("Only you see this"). */
const gmBox = inner => `<div class="tws-cgm"><span class="tws-cnote">${esc(loc("TWS.Card.gmOnly"))}</span>${inner}</div>`;

/**
 * Champion attack and spell cards (batch E): who took the damage; the GM's Deal damage per target (hits only);
 * Test durability after a fumble (weapon owner and GM, optional rule on). o = afterViewer(message).
 */
function afterHTML(s, x, o = {}) {
  const parts = [];
  if (x.dura) {
    const text = x.dura.broken ? esc(loc("TWS.Card.duraBroken")) : fmt("TWS.Card.duraWorn", { n: `<b>${esc(x.dura.after)}</b>` });
    parts.push(`<div class="tws-ctook tws-duradone"><i class="fa-solid fa-hammer" inert></i><span>${text}</span></div>`);
  } else if (o.dura) {
    parts.push(`<button type="button" class="tws-cbtn tws-dura" data-tws-m="dura"><i class="fa-solid fa-hammer" inert></i>${esc(loc("TWS.Card.testDura"))}</button>`);
  } else for (const w of o.duraParry ?? []) {
    // a fumbled Parry (p. 72): the parrying weapon tests durability; the owner picks which one
    parts.push(`<button type="button" class="tws-cbtn tws-dura" data-tws-m="dura" data-weapon="${esc(w.uuid)}"><i class="fa-solid fa-hammer" inert></i>${esc(loc("TWS.Card.testDura"))} · ${esc(w.name)}</button>`);
  }
  // Hit hard (p. 72): the damage was rolled again, the weapon tested durability
  if (x.hard) parts.unshift(`<div class="tws-ctook"><i class="fa-solid fa-burst" inert></i><span>${fmt("TWS.Card.hardDone", { from: esc(x.hard.from), to: `<b>${esc(x.hard.to)}</b>` })}</span></div>`);
  else if (o.hard) parts.unshift(`<div class="tws-cacts"><button type="button" class="tws-cbtn" data-tws-m="hard"><i class="fa-solid fa-burst" inert></i>${esc(loc("TWS.Card.hitHard"))} <small>${esc(loc("TWS.Card.hitHardS"))}</small></button></div>`);
  for (const m of x.mdef ?? []) parts.push(mdefHTML(m));
  for (const t of x.took ?? []) parts.push(tookHTML(t));
  // a spell's effects (user, 2026-12-19): applied to the clicker's targets; the caster's player or the GM
  const sfx = x.sfx ?? [];
  if (sfx.length && (x.sApplied ?? []).length) {
    const fxNames = sfx.map(l => fxLabel(l).name).join(", ");
    parts.push(`<div class="tws-ctook tws-fxdone"><i class="fa-solid fa-wand-magic-sparkles" inert></i><span>${fmt("TWS.Card.applied", { fx: `<b>${esc(fxNames)}</b>`, names: esc(x.sApplied.map(a => a.name).join(", ")) })}</span></div>`);
  }
  if (o.sfx) parts.push(`<div class="tws-cfx">${sfx.map(l => fxChip(l, { detail: false })).join("")}</div>`
    + `<div class="tws-cacts"><button type="button" class="tws-cbtn tws-apply" data-tws-m="sfx"><i class="fa-solid fa-wand-magic-sparkles" inert></i>${esc(loc("TWS.Card.applyTargeted"))}</button></div>`);
  // the Monster's Parry/Dodge (automation v2, 2026-12-16): before Deal damage, or "no reaction left"
  const def = (o.defend ?? []).map(d => d.btns.length
    ? `<div class="tws-cacts">${d.btns.map(b => `<button type="button" class="tws-cbtn" data-tws-m="mdef" data-token="${esc(d.uuid)}" data-feat="${esc(b.feat)}" data-how="${b.how}"><i class="fa-solid ${b.how === "dodge" ? "fa-person-running" : "fa-shield-halved"}" inert></i>${esc(loc(`TWS.Sheet.${b.how}`))} ${esc(b.target)}${b.cost === "stamina" ? ` · 1 ${esc(loc("TWS.Sheet.stamina"))}` : ""} · ${esc(d.name)}</button>`).join("")}</div>`
    : `<div class="tws-ctook"><i class="fa-solid fa-ban" inert></i><span>${fmt("TWS.Card.noReactionLeft", { name: esc(d.name) })}</span></div>`).join("");
  const deal = (o.deal ?? []).map(t => `<button type="button" class="tws-cbtn tws-take" data-tws-m="deal" data-token="${esc(t.uuid)}"><i class="fa-solid fa-heart-crack" inert></i>${esc(loc("TWS.Card.deal"))} · ${esc(t.name)}</button>`).join("")
    + (o.sneakBtn ? `<button type="button" class="tws-cbtn" data-tws-m="sneak"><i class="fa-solid fa-user-ninja" inert></i>${esc(loc("TWS.Card.sneak"))}`
      + `${o.sneakBy ? ` <small>· ${esc(o.sneakBy.name)}</small>${o.sneakBy.cost ? `<span class="tws-cost"><i class="fa-solid fa-bolt" inert></i>${o.sneakBy.cost}</span>` : ""}` : ""}</button>` : "")
    // always there on a hit: the GM targets anyone and deals the damage (user, 2026-12-19)
    + (o.dealT ? `<button type="button" class="tws-cbtn tws-take" data-tws-m="dealT"><i class="fa-solid fa-crosshairs" inert></i>${esc(loc("TWS.Card.dealTargeted"))}</button>` : "");
  if (deal || def) parts.push(gmBox(def + deal));
  return parts.join("");
}

/** "Gloomhound parried · rolled 6 vs 8" (and the damage it dealt back). */
function mdefHTML(m) {
  const k = `TWS.Card.mdef.${m.how}${m.ok ? "Ok" : "Fail"}`;
  let html = `<div class="tws-mdef${m.ok ? " tws-ok" : ""}"><div class="tws-dice">${plainDie(m.roll)}</div><i class="fa-solid ${m.ok ? (m.how === "dodge" ? "fa-person-running" : "fa-shield-halved") : "fa-heart-crack"}" inert></i><span>${fmt(k, { name: `<b>${esc(m.name)}</b>`, roll: `<b>${esc(m.roll)}</b>`, n: `<b>${esc(m.target)}</b>` })}</span></div>`;
  if (m.back) html += `<div class="tws-ctook"><i class="fa-solid fa-heart-crack" inert></i><span>${fmt("TWS.Card.took", { name: esc(m.back.name), n: `<b>${esc(m.back.n)}</b>`, dmg: esc(m.back.dmg), armor: esc(m.back.armor) })}</span></div>`;
  return html;
}

/** A feat line that allows a sneak attack in a fight, for this attack card's Champion and weapon: { actor, item, line } or null. */
export function sneakFeat(message) {
  const actor = speakerActor(message);
  if (!actor) return null;
  let weapon = null;
  try { weapon = message.system.itemUuid ? fromUuidSync(message.system.itemUuid) : null; } catch { weapon = null; }
  for (const item of actor.items) {
    if (item.type !== "feat") continue;
    const line = (item.system.fx ?? []).find(l => l.kind === "cardBtn" && l.act === "sneak" && (!l.weapon || l.weapon === "any" || (weapon && weaponMatches(l, weapon))));
    if (line) return { actor, item, line };
  }
  return null;
}

/** Per viewer, for attack and spell cards: { dura: bool, deal: [{uuid, name}] }. */
function afterViewer(message) {
  const s = message.system, x = s?.extra ?? {};
  const out = { dura: false, deal: [], defend: [], sneakBtn: false, hard: false, duraParry: [] };
  const gm = game.user.isGM;
  // a fumbled Parry (p. 72): the Champion's equipped weapons that track durability and aren't broken
  if (s?.kind === "check" && x.action === "parry" && s.outcome === "fumble" && !x.dura) {
    const actor = speakerActor(message);
    if (actor && (gm || actor.isOwner)) out.duraParry = actor.items.filter(i => i.type === "weapon" && i.system.equipped && duraTracked(i) && i.system.durability?.value !== 0).map(i => ({ uuid: i.uuid, name: i.name }));
    return out;
  }
  if (!["attack", "spell"].includes(s?.kind)) return out;
  // Hit hard (p. 72): after a successful weapon attack, before any damage is dealt, reroll the damage; the weapon tests durability
  if (s.kind === "attack" && x.action === "attack" && ["success", "critical"].includes(s.outcome) && !x.hard && !x.dura && s.itemUuid
    && Number(s.damage?.total) > 0 && !(x.took ?? []).length && !(x.mdef ?? []).length) {
    let item = null;
    try { item = fromUuidSync(s.itemUuid); } catch { item = null; }
    out.hard = !!item && item.type === "weapon" && duraTracked(item) && item.system.durability?.value !== 0 && (gm || item.isOwner);
  }
  if (s.kind === "attack" && s.outcome === "fumble" && x.action === "attack" && !x.dura && s.itemUuid) {
    let on = false;
    try { on = !!game.settings.get(SYSTEM_ID, "durability"); } catch { on = false; }
    const item = on ? fromUuidSync(s.itemUuid) : null;
    out.dura = !!item && item.type === "weapon" && (gm || item.isOwner);
  }
  const hit = s.outcome === "success" || s.outcome === "critical";
  if (s.kind === "spell" && hit && (x.sfx ?? []).length) out.sfx = gm || !!speakerActor(message)?.isOwner;
  out.dealT = gm && hit && (Number(s.damage?.total) || 0) > 0;
  if (gm && (s.outcome === "success" || s.outcome === "critical") && (Number(s.damage?.total) || 0) > 0) {
    const took = new Set((x.took ?? []).map(t => t.token ?? t.uuid));
    const tried = new Map((x.mdef ?? []).map(m => [m.token, m.ok]));
    for (const uuid of s.targets ?? []) {
      if (took.has(uuid) || tried.get(uuid)) continue; // taken, or parried/dodged
      let token = null;
      try { token = fromUuidSync(uuid); } catch { token = null; }
      if (!token?.actor || took.has(token.actor.uuid)) continue;
      out.deal.push({ uuid, name: token.name });
      if (s.kind !== "attack" || tried.has(uuid) || x.sneak) continue; // one try per attack; a sneak attack can't be avoided
      const ch = choicesFor(message, token);
      if (ch?.ok.length) out.defend.push({ uuid, name: token.name, btns: ch.ok.map(o => ({ feat: o.item.id, how: o.how, target: o.target, cost: o.cost })) });
      else if (ch?.blocked.length) out.defend.push({ uuid, name: token.name, btns: [] });
    }
    // Sneak attack (core p. 43): the GM marks it before any damage is dealt
    // only outside a fight, or with a feat that allows it in a fight (Backstab: the GM's click pays its cost; user, 2026-12-18)
    out.sneakBtn = s.kind === "attack" && !x.sneak && out.deal.length > 0 && !(x.took ?? []).length && !(x.mdef ?? []).length
      && (!x.inFight || !!sneakFeat(message));
    if (out.sneakBtn && x.inFight) { const f = sneakFeat(message); out.sneakBy = { name: f.item.name, cost: Math.max(0, Math.trunc(Number(f.line.amount) || 0)) }; }
  }
  return out;
}

/* ---------------------------------------- Monster action card (approved mock-up mockups/monster.html v3.1) */

/** How the action was chosen, for the card's subtitle. */
function monsterSub(x) {
  if (x.by === "random") return fmt("TWS.Card.byRandom", { die: String(x.die || "d6").toUpperCase(), n: x.dieRoll ?? "?" });
  if (x.by === "rotation") return loc("TWS.Card.byRotation");
  if (x.by === "special") return fmt("TWS.Card.bySpecial", { n: x.cost || 1 });
  return loc("TWS.Card.byChoice");
}

/** o.monster (per viewer): { gm, defenders: [{uuid, name}], named } (see monsterViewer). */
function monsterHTML(s, x, o, open) {
  const mv = o.monster ?? { gm: false, defenders: [], named: false };
  const head = (o.meta ?? "") + headerHTML({ ...x, sub: [monsterSub(x)] }, {});
  if (x.none) return `${open}${head}<div class="tws-cb"><div class="tws-ctext">${esc(fmt("TWS.Card.noActionFor", { n: x.dieRoll }))}</div></div></div>`;
  const parts = [];
  const rp = rollParts(s, x, o.rolls);
  if (Number(s.target) > 0) {
    const d = (x.dice ?? [])[0] ?? { v: s.result, kept: true };
    const hit = s.outcome === "success";
    parts.push(`<div class="tws-rl"${rp.test.length ? ' data-tws-rd="test"' : ""}><div class="tws-dice">${dieHTML(d, "", true)}</div><div class="tws-vs">${fmt("TWS.Card.rolledVs", { r: `<b>${esc(s.result)}</b>`, t: `<b>[${esc(s.target)}]</b>` })}</div></div>`
      + detailHTML(rp.test, { id: o.id, part: "test" })
      + `<div class="tws-res ${hit ? "tws-ok" : "tws-fail"}">${esc(loc(hit ? "TWS.Card.res.hit" : "TWS.Card.res.miss"))}</div>`);
  }
  const landed = s.outcome !== "failure";
  if (s.damage?.formula) {
    const el = s.damage.element ? ` · ${esc(loc(`TWS.Element.${s.damage.element}`))}` : "";
    parts.push(`<div class="tws-dmg"${rp.dmg.length ? ' data-tws-rd="dmg"' : ""}><span class="tws-h">${esc(loc("TWS.Card.damage"))}</span><b>${esc(s.damage.total)}</b><span class="tws-grow">${esc(String(s.damage.formula).toUpperCase())} (${esc(s.damage.total)})${el}</span></div>`
      + detailHTML(rp.dmg, { id: o.id, part: "dmg" }));
  }
  if (x.effect) parts.push(`<div class="tws-ctext">${esc(x.effect)}</div>`);
  if (x.kind === "red") parts.push(`<div class="tws-ckind tws-red"><i class="fa-solid fa-hand-fist" inert></i>${esc(loc("TWS.Card.noParry"))}</div>`);
  if (x.kind === "blue") parts.push(`<div class="tws-ckind tws-blue"><i class="fa-solid fa-bolt" inert></i>${esc(loc("TWS.Card.noDodge"))}</div>`);
  if (x.noArmor && s.damage?.formula) parts.push(`<div class="tws-ckind"><i class="fa-solid fa-shield-halved" inert></i>${esc(loc("TWS.Card.noArmor"))}</div>`);
  const names = x.targetNames ?? [];
  parts.push(`<div class="tws-ctgt"><span>${esc(loc("TWS.Card.target"))}:</span><b>${esc(names.length ? names.join(", ") : loc("TWS.Card.noTarget"))}</b></div>`);
  if (x.broken) parts.push(`<div class="tws-cnote">${esc(loc("TWS.Card.rotBroken"))}</div>`);
  for (const t of x.took ?? []) parts.push(tookHTML(t));
  // Dodge / Parry / Take damage: an attack that landed (actions that deal damage are attacks, p. 52)
  if (landed && s.damage?.formula) {
    for (const d of mv.defenders) {
      const u = esc(d.uuid);
      const btn = (how, icon, abbr) => `<button type="button" class="tws-cbtn" data-tws-m="${how}" data-actor="${u}"><i class="fa-solid ${icon}" inert></i>${esc(loc(`TWS.Sheet.${how}`))} <small>${esc(loc(`TWS.Ability.${abbr}.abbr`))}</small></button>`;
      // Freeze (p. 54): no reactions at all, only Take damage
      const frozen = !!d.actor?.statuses?.has("freeze");
      const defs = frozen ? "" : (x.kind !== "blue" ? btn("dodge", "fa-person-running", "agl") : "") + (x.kind !== "red" ? btn("parry", "fa-shield-halved", "str") : "");
      const free = d.actor && !frozen ? freeDefenseHTML(d.actor, d.uuid, { canDodge: x.kind !== "blue", canParry: x.kind !== "red" }) : "";
      const none = frozen ? `<div class="tws-cdef-norx"><i class="fa-solid fa-snowflake" inert></i><span>${esc(fmt("TWS.Reaction.frozen", { name: d.name }))}</span></div>`
        : d.actor?.system?.reactions && (Number(d.actor.system.reactions.value) || 0) < 1
        ? `<div class="tws-cdef-norx"><i class="fa-solid fa-triangle-exclamation" inert></i><span>${esc(fmt("TWS.Reaction.none", { name: d.name }))}</span></div>` : "";
      parts.push(`<div class="tws-cdef">${mv.named ? `<span class="tws-cdefn">${esc(d.name)}</span>` : ""}${none}${defs ? `<div class="tws-cacts">${defs}</div>` : ""}${free}`
        + `<button type="button" class="tws-cbtn tws-take" data-tws-m="take" data-actor="${u}"><i class="fa-solid fa-heart-crack" inert></i>${esc(loc("TWS.Card.take"))}</button></div>`);
    }
  }
  // effects the GM applies (batch E): only lines that do something, only when the action landed
  if (x.applied) {
    // the effect names in this viewer's language
    const fxNames = (x.fx ?? []).filter(l => linePlan(l)).map(l => fxLabel(l).name).join(", ");
    parts.push(`<div class="tws-ctook tws-fxdone"><i class="fa-solid fa-wand-magic-sparkles" inert></i><span>${fmt("TWS.Card.applied", { fx: `<b>${esc(fxNames)}</b>`, names: esc(x.applied.names) })}</span></div>`);
  } else if (mv.gm && landed && mv.apply) {
    const lines = (x.fx ?? []).filter(l => linePlan(l));
    parts.push(gmBox(`<div class="tws-cfx">${lines.map(l => fxChip(l, { detail: false })).join("")}<span class="tws-arrow">→</span><b>${esc(mv.apply.join(", "))}</b></div>`
      + `<button type="button" class="tws-cbtn tws-apply" data-tws-m="apply"><i class="fa-solid fa-wand-magic-sparkles" inert></i>${esc(loc("TWS.Card.apply"))}</button>`));
  }
  if (mv.gm && x.by === "random" && !x.special) {
    parts.push(x.rotStarted
      ? `<div class="tws-cgm"><span class="tws-cnote">${esc(loc("TWS.Card.rotStarted"))}</span></div>`
      : `<div class="tws-cgm"><span class="tws-cnote">${esc(loc("TWS.Card.gmOnly"))}</span><button type="button" class="tws-cbtn tws-rot" data-tws-m="rotation"><i class="fa-solid fa-rotate" inert></i>${esc(loc("TWS.Card.startRot"))}</button></div>`);
  }
  return `${open}${head}<div class="tws-cb">${parts.join("")}</div></div>`;
}

/** Who this viewer can defend with on a Monster card: targeted Champions they own (GM: all), or their own Champion. */
function monsterViewer(message) {
  const s = message.system, x = s.extra ?? {};
  const took = new Set((x.took ?? []).map(t => t.uuid));
  const gm = game.user.isGM;
  const targeted = [...(s.targets ?? [])].map(u => { try { return fromUuidSync(u)?.actor; } catch { return null; } })
    .filter(a => a && ["champion", "npc"].includes(a.type));
  let defenders = targeted.length ? targeted.filter(a => a.isOwner) : (!gm && game.user.character?.type === "champion" ? [game.user.character] : []);
  defenders = defenders.filter(a => !took.has(a.uuid)).map(a => ({ uuid: a.uuid, name: a.name, actor: a }));
  return { gm, defenders, named: targeted.length > 1 || (gm && defenders.length > 0), apply: gm ? applyNames(message) : null };
}

/** GM: who the card's effects would go to: the card's targets plus the GM's current targets; the Monster for "Yourself" lines. */
export function applyTargets(message) {
  const s = message.system, x = s?.extra ?? {};
  const lines = (x.fx ?? []).filter(l => linePlan(l));
  if (!lines.length) return null;
  const tokens = new Map();
  for (const u of s.targets ?? []) { try { const t = fromUuidSync(u); if (t?.actor) tokens.set(t.uuid, t); } catch { /* gone */ } }
  for (const t of game.user.targets ?? []) if (t.document?.actor) tokens.set(t.document.uuid, t.document);
  let monster = null;
  try { monster = x.monsterUuid ? fromUuidSync(x.monsterUuid) : null; } catch { monster = null; }
  return { lines, tokens: [...tokens.values()], monster };
}

function applyNames(message) {
  const a = applyTargets(message);
  if (!a) return null;
  const names = [];
  if (a.lines.some(l => l.who !== "self")) names.push(...a.tokens.map(t => t.name));
  if (a.lines.some(l => l.who === "self") && a.monster) names.push(a.monster.name);
  return names.length ? names : [loc("TWS.Card.noTarget")];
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
  const actor = boonRoller(message);
  return !!actor && (Number(actor.system.boon?.value) || 0) > 0;
}


/**
 * Can this viewer use Last HOPE on this roll card (core p. 35)? Same rolls as BOON, for a Champion without BOON,
 * once per Session for the whole party, with a GM online (HOPE is shared).
 */
export function canUseLastHope(message) {
  const actor = boonRoller(message);
  if (!actor || (Number(actor.system.boon?.value) || 0) > 0 || !game.users.activeGM) return false;
  try { return game.settings.get(SYSTEM_ID, "lastHope") !== sessionKey(); } catch { return false; }
}

/** The Champion whose roll this is, when BOON could turn it (see canUseBoon), else null. */
function boonRoller(message) {
  const s = message?.system, x = s?.extra ?? {};
  if (message?.type !== "roll" || !s) return null;
  if (!["check", "attack", "spell"].includes(s.kind) || ["durability", "initiative"].includes(x.action)) return null;
  if (x.forage || x.craft || x.gather || x.noRoll || x.applied) return null;   // what the roll found or made is already done (2026-12-14); a magic item rolls nothing
  if (!["success", "failure", "fumble"].includes(s.outcome) || x.ko || x.boon) return null;
  // spent (2026-12-18): its damage was already dealt, or a Monster defended against it
  if ((x.took ?? []).length || (x.mdef ?? []).length) return null;
  const actor = speakerActor(message);
  // a Dodge / Parry whose Monster card already hurt this Champion
  if (x.vsMsg && (game.messages.get(x.vsMsg)?.system?.extra?.took ?? []).some(t => t.uuid === actor?.uuid)) return null;
  if (actor?.type !== "champion" || !actor.isOwner) return null;
  if (!game.user.isGM && !message.isAuthor) return null;
  return actor;
}

/** Per viewer, for defeat cards: { savers: [{uuid, name}], turnRoll } (Champions whose BOON they may spend; their turn button). */
function defeatViewer(message) {
  const d = message.system?.extra?.defeat ?? {};
  let target = null;
  try { target = d.actorUuid ? fromUuidSync(d.actorUuid) : null; } catch { target = null; }
  const out = { savers: [], turnRoll: ["turnAsk", "dropAsk"].includes(d.mode) && !d.done && !!target?.isOwner };
  if (d.ko && !d.saved && message.system.outcome !== "critical" && target?.type === "champion" && target.statuses?.has("ko"))
  {
    out.savers = game.actors.filter(a => hasBoon(a) && (game.user.isGM || a.isOwner)).map(a => ({ uuid: a.uuid, name: a.name }));
    const champs = game.combat?.started ? game.combat.combatants.filter(x => x.actor?.type === "champion") : [];
    out.endFight = game.user.isGM && allKo(champs.map(x => ({ ko: !!x.actor.statuses?.has("ko") })));
  }
  return out;
}

/** Slim row: speaker, whisper mark, time (kept up to date by Foundry's ChatLog), delete (ChatLog's own action). */
function metaHTML(message, o = {}) {
  const actor = speakerActor(message);
  const img = actor?.img ?? message.author?.avatar ?? "";
  const who = message.alias || actor?.name || message.author?.name || "";
  const pic = (o.dot || (!actor && !message.speaker?.token)) && message.author
    ? `<i class="tws-udot" style="--u:${esc(message.author.color?.css ?? "#888")}"></i>` : (img ? `<img src="${esc(img)}" alt="">` : "");
  const tag = o.tag ? `<span class="tws-tag">${esc(o.tag)}</span>` : "";
  const whisper = message.whisper?.length
    ? `<i class="fa-solid fa-user-secret tws-whisper" aria-label="${esc(message.whisper.map(id => game.users.get(id)?.name).filter(Boolean).join(", "))}"></i>` : "";
  const del = message.canUserModify(game.user, "delete")
    ? `<button type="button" class="tws-cdel" data-action="deleteMessage" aria-label="${esc(loc("TWS.Card.deleteMessage"))}"><i class="fa-solid fa-trash-can" inert></i></button>` : "";
  return `<div class="tws-cm"><span class="tws-who">${pic}${esc(who)}</span>${tag}${o.band ? "" : whisper}`
    + `<time class="message-timestamp">${esc(foundry.utils.timeSince(message.timestamp))}</time>${del}</div>`;
}

/** Hook: our card becomes the whole message for this viewer. Never throws. */
export function onRenderChatMessage(message, html) {
  try {
    if (!message || !html) return;
    // other messages, and our rolls this viewer may not see (blind): the message card ("Hidden roll")
    if (message.type !== "roll" || !message.isContentVisible) return messageCard(message, html);
    const band = bandHTML(message);
    const monster = message.system?.kind === "monster" ? monsterViewer(message) : null;
    const after = monster ? null : afterViewer(message);
    const defeat = message.system?.extra?.defeat ? defeatViewer(message) : {};
    const feats = monster ? "" : featRowHTML(message);
    const parts = message.system?.kind === "parts" ? partsViewer(message) : null;
    const card = safeNodes(cardHTML(message.system, { meta: metaHTML(message, { band: !!band }) + band, boon: canUseBoon(message), lastHope: canUseLastHope(message), monster, after, feats, rolls: message.rolls, id: message.id, parts, ...defeat }));
    if (band) card.firstElementChild?.classList.add("tws-whisp");
    html.classList.add("tws-cmsg");
    html.style.setProperty("--u", message.author?.color?.css ?? "");
    html.replaceChildren(card);
    // repairs (blacksmith card, Build cast card; p. 73)
    if (message.system?.extra?.smith) {
      const lines = smithHTML(message);
      if (lines) {
        let body = html.querySelector(".tws-cb:not(.tws-desc)");
        if (!body) { body = document.createElement("div"); body.className = "tws-cb"; html.querySelector(".tws-card")?.append(body); }
        body.append(safeNodes(lines));
        wireSmith(message, html);
      }
    }
    // a failed Stun roll (core p. 54): Pass the Turn, for the Champion's owners and the GM
    const sp = message.system?.extra?.stunPass;
    if (sp && !sp.done && ["failure", "fumble"].includes(message.system.outcome)) {
      let mine = game.user.isGM;
      try { mine ||= !!fromUuidSync(sp.uuid)?.isOwner; } catch { /* gone */ }
      const body = mine ? html.querySelector(".tws-cb") : null;
      if (body) {
        body.insertAdjacentHTML("beforeend", `<div class="tws-cacts"><button type="button" class="tws-cbtn" data-tws-pass><i class="fa-solid fa-forward" inert></i>${esc(loc("TWS.TurnFx.pass"))}</button></div>`);
        body.querySelector("[data-tws-pass]").addEventListener("click", async ev => {
          ev.preventDefault();
          ev.currentTarget.disabled = true;
          try { const { passTurn } = await import("../monster/events.mjs"); await passTurn(message); }
          catch (err) { console.error("twilight-sword | pass the Turn", err); }
        });
      }
    }
    if (parts) wirePartsCard(message, html);
    if (message.system?.kind === "journey") wireJourneyCard(message, html);
    // notice buttons (GM): Apply a boss threshold, roll for the Champions… (2026-12-16)
    for (const b of html.querySelectorAll("[data-tws-notice]")) b.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const N = await import("../monster/notice.mjs"); await N.noticeClick(message, Number(b.dataset.twsNotice)); }
      catch (err) { console.error("twilight-sword | notice", err); }
      finally { b.disabled = false; }
    });
    html.querySelector("[data-tws-lasthope]")?.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { useBoon } = await import("./roll.mjs"); await useBoon(message, { last: true }); }
      catch (err) { console.error("twilight-sword | Last HOPE", err); }
    });
    html.querySelector("[data-tws-boon]")?.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { useBoon } = await import("./roll.mjs"); await useBoon(message); }
      catch (err) { console.error("twilight-sword | use BOON", err); }
    });
    // Defeat: Save with BOON, Roll Will from the turn-start card
    for (const b of html.querySelectorAll("[data-tws-save]")) b.addEventListener("click", async ev => {
      ev.preventDefault();
      for (const x of html.querySelectorAll("[data-tws-save]")) x.disabled = true;
      try { const { saveWithBoon } = await import("../defeat/defeat.mjs"); await saveWithBoon(message, b.dataset.twsSave); }
      catch (err) { console.error("twilight-sword | defeat save", err); }
    });
    html.querySelector("[data-tws-endfight]")?.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { endFight } = await import("../defeat/defeat.mjs"); await endFight(); }
      catch (err) { console.error("twilight-sword | end fight", err); }
    });
    html.querySelector("[data-tws-turnwill]")?.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { rollFromTurnCard } = await import("../defeat/defeat.mjs"); await rollFromTurnCard(message); }
      catch (err) { console.error("twilight-sword | defeat turn", err); }
    });
    // feat buttons (phase 0.4 batch 2)
    for (const b of html.querySelectorAll("[data-tws-feat]")) b.addEventListener("click", async ev => {
      ev.preventDefault();
      ev.currentTarget.disabled = true;
      try { const { useCardFeat } = await import("../feats/card-buttons.mjs"); await useCardFeat(message, b.dataset.twsFeat); }
      catch (err) { console.error("twilight-sword | card feat", err); }
    });
    // a result opens its dice (Foundry's own behaviour, in our colours)
    for (const row of html.querySelectorAll("[data-tws-rd]")) row.addEventListener("click", ev => {
      if (ev.target.closest("button, a")) return;
      const part = row.dataset.twsRd, panel = html.querySelector(`[data-tws-rdp="${part}"]`);
      if (!panel) return;
      panel.hidden = !panel.hidden;
      const key = `${message.id}|${part}`;
      if (panel.hidden) OPEN.delete(key); else OPEN.add(key);
    });
    for (const b of html.querySelectorAll("[data-tws-m]")) b.addEventListener("click", async ev => {
      ev.preventDefault();
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const T = await import("../monster/turn.mjs");
        const how = btn.dataset.twsM;
        if (how === "rotation") return await T.startRotationFrom(message);
        if (how === "apply") return await T.applyEffects(message);
        if (how === "deal") return await T.dealDamage(message, btn.dataset.token);
        if (how === "dealT") return await T.dealTargeted(message);
        if (how === "sfx") return await T.applySpellEffects(message);
        if (how === "sneak") {
          if (!game.user.isGM) return;
          const x = message.system.extra ?? {};
          if (x.inFight) {
            const f = sneakFeat(message);
            const { payFeat } = await import("../feats/card-buttons.mjs");
            if (!f || !(await payFeat(f.actor, f.item, f.line))) return;
            return await message.update({ "system.extra.sneak": true, "system.extra.sneakBy": f.item.name });
          }
          return await message.update({ "system.extra.sneak": true });
        }
        if (how === "mdef") { const D = await import("../monster/mdefend.mjs"); return await D.monsterDefend(message, btn.dataset.token, btn.dataset.feat, btn.dataset.how); }
        if (how === "dura") return await T.testCardDurability(message, btn.dataset.weapon);
        if (how === "hard") { const { hitHard } = await import("./roll.mjs"); return await hitHard(message); }
        const actor = await fromUuid(btn.dataset.actor);
        if (how === "take") await T.takeDamage(message, actor);
        else if (how === "free") {
          const item = actor?.items.get(btn.dataset.feat);
          const line = item?.system.fx.find(l => l.kind === "cardBtn" && ["freeParry", "freeDodge"].includes(l.act));
          const { payFeat } = await import("../feats/card-buttons.mjs");
          if (item && line && await payFeat(actor, item, line)) await T.defend(message, actor, btn.dataset.how, ev, { free: true });
        }
        else await T.defend(message, actor, how, ev);
      } catch (err) { console.error("twilight-sword | monster card", err); }
      finally { btn.disabled = false; }
    });
  } catch (err) { console.error("twilight-sword | chat card", err); }
}

/* ---------------------------------------- every other message (approved mock-up mockups/messages.html) */

const STYLE = () => CONST.CHAT_MESSAGE_STYLES ?? { OTHER: 0, OOC: 1, IC: 2, EMOTE: 3 };

/** Whisper / blind / private / self band, or "". */
function bandHTML(message) {
  const w = message.whisper ?? [];
  if (!w.length && !message.blind) return "";
  let text;
  if (message.isRoll && message.blind) text = esc(loc("TWS.Msg.blind"));
  else if (message.isRoll && w.length === 1 && w[0] === message.author?.id) text = esc(loc("TWS.Msg.self"));
  else if (message.isRoll && w.every(id => game.users.get(id)?.isGM)) text = esc(loc("TWS.Msg.private"));
  else text = fmt("TWS.Msg.whisperTo", { names: `<b>${esc(w.map(id => game.users.get(id)?.name).filter(Boolean).join(", "))}</b>` });
  return `<div class="tws-wb"><i class="fa-solid fa-user-secret" inert></i><span>${text}</span></div>`;
}

/** A Foundry dice roll (/r): flavour, formula with each die (highest teal, lowest red, dropped struck), total in a gold box. */
function foundryRollHTML(message) {
  const flav = message.flavor ? `<div class="tws-ff">${message.flavor}</div>` : "";
  const rows = (message.rolls ?? []).map(r => {
    const dice = (r.dice ?? []).flatMap(d => (d.results ?? []).map(x => {
      const c = ["tws-fd"];
      if (x.discarded || x.active === false) c.push("tws-drop");
      else if (x.result === d.faces) c.push("tws-max");
      else if (x.result === 1) c.push("tws-min");
      return `<span class="${c.join(" ")}">${esc(x.result)}</span>`;
    })).join("");
    return `<div class="tws-frow"><span class="tws-fx"><code>${esc(r.formula)}</code>${dice}</span><b class="tws-ftot">${esc(r.total)}</b></div>`;
  }).join("");
  return `<div class="tws-mb tws-fr">${flav}${rows}</div>`;
}

/** Is this the plain Foundry roll render (no custom content from a module)? */
function plainRoll(message, html) {
  if (!message.isRoll || !message.rolls?.length) return false;
  const c = html.querySelector(".message-content");
  return !!c && [...c.children].length > 0 && [...c.children].every(e => e.classList.contains("dice-roll"));
}

/** Put any non-roll-card message in the system card. The message's own content nodes move in (listeners kept). Never throws. */
function messageCard(message, html) {
  try {
    if (html.classList.contains("tws-cmsg")) return;
    const S = STYLE(), style = message.style;
    const kind = !message.isContentVisible ? "hidden"
      : plainRoll(message, html) ? "roll"
      : style === S.EMOTE ? "emote" : style === S.IC ? "ic" : style === S.OOC ? "ooc" : "ext";
    const band = bandHTML(message);
    const cls = ["tws-card", "tws-skin", "tws-look-hud", "tws-msg", `tws-${kind}`];
    if (band) cls.push("tws-whisp");
    const card = document.createElement("div");
    card.className = cls.join(" ") + themeCls();
    card.dataset.twsCard = "";
    card.innerHTML = metaHTML(message, { band: !!band, dot: kind === "ooc", tag: kind === "ooc" ? loc("TWS.Msg.ooc") : "" }) + band;
    if (kind === "hidden") card.insertAdjacentHTML("beforeend", `<div class="tws-mb tws-hidden">${esc(loc("TWS.Msg.hidden"))}</div>`);
    else if (kind === "roll") card.insertAdjacentHTML("beforeend", foundryRollHTML(message));
    else {
      const body = document.createElement("div");
      body.className = `tws-mb message-content${kind === "ext" ? " tws-ext" : ""}`;
      const src = html.querySelector(".message-content");
      if (message.flavor && kind === "ext") body.insertAdjacentHTML("beforeend", `<div class="tws-ff">${message.flavor}</div>`);
      if (src) body.append(...src.childNodes);
      card.append(body);
    }
    html.classList.add("tws-cmsg");
    html.style.setProperty("--u", message.author?.color?.css ?? "");
    html.replaceChildren(card);
  } catch (err) { console.error("twilight-sword | message card", err); }
}

/** BOON changed on a Champion: redraw their recent cards so the clovers appear or go. */
export function refreshBoonCards(actor) {
  try {
    if (!ui.chat?.rendered) return;
    const recent = game.messages.contents.slice(-60);
    for (const m of recent) if (m.type === "roll" && m.speaker?.actor === actor.id) ui.chat.updateMessage(m);
  } catch (err) { console.error("twilight-sword | BOON cards", err); }
}
