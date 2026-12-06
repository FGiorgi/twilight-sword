/**
 * HTML for the Monster sheet (approved mock-up mockups/monster.html v3.1, 2026-12-06): big picture with name and stats
 * beside it, the Turn bar (Act, Random action, Initiative, rotation line), numbered actions, special actions with their
 * Stamina cost, feats (Feat items: name and description). Edit mode (the lock) turns the rows into boxes.
 * Every value from the document is escaped; labels are localized.
 */
import { TWS, ACTION_ELEMENTS } from "../config.mjs";
import { ringSVG } from "./art.mjs";

const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => game.i18n.format(k, d);
const T = k => L(`TWS.Monster.${k}`);
let RING = null;
/** Short labels in the narrow edit boxes (mock-up): "Red", "Blue". */
const KIND_SHORT = { normal: "TWS.ActionKind.normal", red: "TWS.ActionKind.redShort", blue: "TWS.ActionKind.blueShort" };

function kindTag(kind) {
  if (kind === "red") return `<span class="tws-ms-kind tws-red"><i class="fa-solid fa-hand-fist" inert></i>${L("TWS.ActionKind.redShort")}</span>`;
  if (kind === "blue") return `<span class="tws-ms-kind tws-blue"><i class="fa-solid fa-bolt" inert></i>${L("TWS.ActionKind.blueShort")}</span>`;
  return "";
}

/** A play-mode row. sp = special action. */
function actRow(a, i, { sp = false, next = false, owner = false } = {}) {
  const label = sp ? F("TWS.Monster.useSpecial", { name: a.name }) : F("TWS.Monster.useAction", { name: a.name });
  const num = sp ? `<i class="fa-solid fa-star" inert></i>` : esc(a.num || i + 1);
  return `<div class="tws-ms-act${next ? " tws-next" : ""}">`
    + `<button type="button" class="tws-ms-num${sp ? " tws-sp" : ""}" data-action="${sp ? "useSpecial" : "useAction"}" data-index="${i}" aria-label="${esc(label)}" data-tooltip="${esc(label)}"${owner ? "" : " disabled"}>${num}</button>`
    + `<span class="tws-ms-an">${esc(a.name)}${Number(a.toHit) > 0 ? `<span class="tws-ms-hit">[${esc(a.toHit)}]</span>` : ""}${kindTag(a.kind)}`
    + `${sp ? `<span class="tws-ms-sta"><i class="fa-solid fa-bolt" inert></i>${esc(Math.max(1, Number(a.stamina) || 1))}</span>` : ""}${next ? `<span class="tws-ms-nextt">${T("next")}</span>` : ""}</span>`
    + `<span class="tws-ms-dmg">${esc(String(a.damage ?? "").toUpperCase())}</span><span class="tws-ms-at">${esc(a.effect)}</span></div>`;
}

/** An edit-mode row of boxes. Special actions: the first box is the Stamina cost. */
function edRow(a, i, list) {
  const p = `system.${list}.${i}.`, sp = list === "specials";
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${L(v)}</option>`).join("");
  const elements = { monster: "TWS.Monster.elAsMonster", ...Object.fromEntries(Object.entries(ACTION_ELEMENTS).filter(([k]) => k !== "monster")) };
  return `<div class="tws-ms-ed">`
    + (sp ? `<input type="number" name="${p}stamina" value="${esc(Math.max(1, Number(a.stamina) || 1))}" min="1" aria-label="${T("cost")}">`
      : `<input type="number" name="${p}num" value="${esc(a.num || i + 1)}" min="0" aria-label="${T("num")}">`)
    + `<input type="text" name="${p}name" value="${esc(a.name)}" aria-label="${T("name")}">`
    + `<input type="number" name="${p}toHit" value="${Number(a.toHit) > 0 ? esc(a.toHit) : ""}" min="0" max="12" placeholder="—" aria-label="${T("toHit")}">`
    + `<input type="text" name="${p}damage" value="${esc(a.damage)}" placeholder="—" aria-label="${T("damage")}">`
    + `<select name="${p}kind" aria-label="${T("kind")}">${opt(KIND_SHORT, a.kind)}</select>`
    + `<button type="button" class="tws-tbtn tws-del" data-action="delAction" data-list="${list}" data-index="${i}" aria-label="${T("remove")}"><i class="fa-solid fa-xmark" inert></i></button>`
    + `<span></span><textarea name="${p}effect" aria-label="${T("what")}">${esc(a.effect)}</textarea>`
    + `<select class="tws-ms-elsel" name="${p}element" aria-label="${L("TWS.Field.element")}" data-tooltip="${L("TWS.Field.element")}">${opt(elements, a.element || "monster")}</select></div>`;
}

const edHead = sp => `<div class="tws-ms-edh"><span class="tws-ms-lbl">${sp ? T("cost") : T("num")}</span><span class="tws-ms-lbl">${T("name")}</span>`
  + `<span class="tws-ms-lbl">${T("toHit")}</span><span class="tws-ms-lbl">${T("damage")}</span><span class="tws-ms-lbl">${T("kind")}</span><span></span></div>`;

/** A feat (Feat item): icon, name (opens it), description; edit mode adds edit/delete. */
function featRow(f, ed) {
  const pic = f.img && !/item-bag|mystery-man|svg\/(book|item)/.test(f.img) ? `<img src="${esc(f.img)}" alt="">` : `<i class="fa-solid fa-medal" inert></i>`;
  const tools = ed ? `<span class="tws-ms-ftools"><button type="button" class="tws-tbtn" data-action="editItem" data-item-id="${esc(f.id)}" aria-label="${L("TWS.FxList.edit")}"><i class="fa-solid fa-pen" inert></i></button>`
    + `<button type="button" class="tws-tbtn tws-del" data-action="deleteItem" data-item-id="${esc(f.id)}" aria-label="${L("TWS.FxList.delete")}"><i class="fa-solid fa-trash" inert></i></button></span>` : "";
  return `<div class="tws-ms-fr" data-item-id="${esc(f.id)}"><span class="tws-ms-fi">${pic}</span>`
    + `<button type="button" class="tws-ms-fn" data-action="editItem" data-item-id="${esc(f.id)}">${esc(f.name)}</button>${tools}`
    + (f.html ? `<div class="tws-ms-ftext">${f.html}</div>` : "") + `</div>`;
}

/**
 * The whole sheet body.
 * ctx: { editing, owner, gm, rotation: {on, next}, group, feats: [{id, name, img, html}] }
 */
export function monsterSheetHTML(actor, ctx) {
  RING ??= ringSVG("night");
  const s = actor.system, ed = ctx.editing, rot = ctx.rotation ?? { on: false, next: 0 };
  const dis = ctx.owner ? "" : " disabled";
  const tile = (label, inner) => `<div class="tws-is-tile tws-gold-frame"><span>${label}</span>${inner}</div>`;
  const pm = (path, delta, max, label) => `<button type="button" class="tws-ms-pm" data-action="adjust" data-path="${path}" data-delta="${delta}"${max ? ` data-max="${max}"` : ""} aria-label="${label}"${dis}>${delta < 0 ? "−" : "+"}</button>`;
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${L(v)}</option>`).join("");

  const hearts = ed
    ? `<span class="tws-ms-pool"><input type="number" name="system.hearts.value" value="${esc(s.hearts.value)}" min="0" aria-label="${L("TWS.Sheet.hearts")}"><small>/</small><input type="number" name="system.hearts.max" value="${esc(s.hearts.max)}" min="0" aria-label="${T("heartsMax")}"></span>`
    : `<span class="tws-ms-pool">${pm("system.hearts.value", -1, "system.hearts.max", L("TWS.Sheet.minusHeart"))}<b>${esc(s.hearts.value)}</b><small>/ ${esc(s.hearts.max)}</small>${pm("system.hearts.value", 1, "system.hearts.max", L("TWS.Sheet.plusHeart"))}</span>`;
  const stamina = `<span class="tws-ms-pool">${pm("system.stamina.value", -1, "", L("TWS.Sheet.minusStamina"))}<b>${esc(s.stamina.value)}</b>${pm("system.stamina.value", 1, "", L("TWS.Sheet.plusStamina"))}</span>`;
  const n = Math.max(0, Number(s.threat) || 0);
  const threat = ed ? `<input type="number" name="system.threat" value="${esc(n)}" min="1" aria-label="${T("threat")}">`
    : `<span class="tws-ms-threat" role="img" aria-label="${esc(F("TWS.Monster.threatN", { n }))}">${Array.from({ length: Math.max(4, n) }, (_, k) => `<i${k < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
  const die = ed ? `<select name="system.actionMode" aria-label="${T("die")}">${Object.keys(TWS.MONSTER_ACTION_MODES).map(k => `<option value="${esc(k)}"${k === s.actionMode ? " selected" : ""}>${esc(k.toUpperCase())}</option>`).join("")}</select>`
    : `<input type="text" value="${esc(String(s.actionMode).toUpperCase())}" readonly aria-label="${T("die")}">`;
  const element = ed ? `<select name="system.affinity" aria-label="${L("TWS.Field.element")}">${opt(TWS.ELEMENTS, s.affinity)}</select>`
    : `<input type="text" value="${L(TWS.ELEMENTS[s.affinity] ?? "TWS.Element.none")}" readonly aria-label="${L("TWS.Field.element")}">`;
  const armor = `<input type="number" name="system.armor.value" value="${esc(s.armor.value)}" min="0"${ed ? "" : " readonly"} aria-label="${L("TWS.Sheet.armor")}">`;

  const top = `<div class="tws-ms-top"><button type="button" class="tws-ms-pic"${ctx.owner ? ` data-action="editImage" data-edit="img"` : ""} aria-label="${T("picture")}">${RING}`
    + `<span class="tws-ms-img"><img src="${esc(actor.img)}" alt=""></span></button>`
    + `<div class="tws-ms-side"><div class="tws-ms-nm"><input class="tws-is-name" type="text" name="name" value="${esc(actor.name)}" aria-label="${T("name")}"${ed ? "" : " readonly"}>`
    + `<span class="tws-is-type">${L("TYPES.Actor.monster")}</span></div><div class="tws-is-tiles">`
    + tile(L("TWS.Sheet.hearts"), hearts) + tile(L("TWS.Sheet.stamina"), stamina) + tile(L("TWS.Sheet.armor"), armor)
    + tile(T("threat"), threat) + tile(T("die"), die) + tile(L("TWS.Field.element"), element) + `</div></div></div>`;

  const acts = s.actions ?? [], specials = s.specials ?? [];
  let turn = "";
  if (!ed && ctx.owner) {
    const nextA = acts[rot.next];
    const actSub = rot.on && nextA ? esc(nextA.num || rot.next + 1) : esc(String(s.actionMode).toUpperCase());
    const shared = rot.on && ctx.group > 1 ? ` · ${esc(F("TWS.Monster.shared", { n: ctx.group, name: actor.name }))}` : "";
    const line = rot.on && nextA
      ? `${F("TWS.Monster.rotOn", { next: `<b>${esc(nextA.num || rot.next + 1)}. ${esc(nextA.name)}</b>` })}${shared}`
      : T("rotOff");
    turn = `<div class="tws-ms-turn"><div class="tws-ms-btns">`
      + `<button type="button" class="tws-ms-btn tws-go" data-action="act"><i class="fa-solid fa-play" inert></i>${T("act")} <small>· ${actSub}</small></button>`
      + `<button type="button" class="tws-ms-btn" data-action="randomAction"><i class="fa-solid fa-dice" inert></i>${T("random")}</button>`
      + `<button type="button" class="tws-ms-btn" data-action="initiative"><i class="fa-solid fa-hourglass-half" inert></i>${L("TWS.Sheet.initiative")}</button></div>`
      + `<div class="tws-ms-rot${rot.on ? " tws-on" : ""}"><span class="tws-ms-dot"></span><span>${line}</span>`
      + (rot.on && ctx.gm ? `<button type="button" class="tws-ms-link" data-action="stopRotation">${T("stop")}</button>` : "") + `</div></div>`;
  }

  const sec = (h, inner) => `<section class="tws-is-sec"><h3 class="tws-is-h">${h}</h3>${inner}</section>`;
  const add = (action, label) => `<button type="button" class="tws-is-add" data-action="${action}"><i class="fa-solid fa-plus" inert></i>${label}</button>`;
  const empty = text => `<p class="tws-is-note">${text}</p>`;

  const actions = ed
    ? `<div class="tws-ms-acts">${acts.length ? edHead(false) : ""}${acts.map((a, i) => edRow(a, i, "actions")).join("")}</div>${add("addAction", T("addAction"))}`
    : (acts.length ? `<div class="tws-ms-acts">${acts.map((a, i) => actRow(a, i, { next: rot.on && i === rot.next, owner: ctx.owner })).join("")}</div>` : empty(T("noActions")));
  const sp = ed
    ? `<div class="tws-ms-acts">${specials.length ? edHead(true) : ""}${specials.map((a, i) => edRow(a, i, "specials")).join("")}</div>${add("addSpecial", T("addSpecial"))}`
    : (specials.length ? `<div class="tws-ms-acts">${specials.map((a, i) => actRow(a, i, { sp: true, owner: ctx.owner })).join("")}</div>` : "");
  const feats = `<div class="tws-ms-feats">${(ctx.feats ?? []).map(f => featRow(f, ed)).join("")}</div>`
    + (ed ? `<div class="tws-ms-addrow">${add("addFeat", T("addFeat"))}<span class="tws-ms-drop">${T("dropFeat")}</span></div>` : ((ctx.feats ?? []).length ? "" : empty(T("noFeats"))));

  return `<div class="tws-is tws-ms-body">${top}${turn}${sec(T("actions"), actions)}${ed || specials.length ? sec(T("specials"), sp) : ""}${sec(T("feats"), feats)}</div>`;
}
