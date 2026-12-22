/**
 * HTML for the Monster sheet (approved mock-up mockups/monster.html v3.1, 2026-12-06): big picture with name and stats
 * beside it, the Turn bar (Act, Random action, Initiative, rotation line), numbered actions, special actions with their
 * Stamina cost, feats (Feat items: name and description). Edit mode (the lock) turns the rows into boxes.
 * Every value from the document is escaped; labels are localized.
 */
import { TWS, ACTION_ELEMENTS } from "../config.mjs";
import { ringSVG } from "./art.mjs";
import { defendLines } from "../monster/mdef-math.mjs";

const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
const L = k => esc(game.i18n.localize(k));
const F = (k, d) => game.i18n.format(k, d);
const T = k => L(`TWS.Monster.${k}`);
let RING = null;
/** Short labels in the narrow edit boxes (mock-up): "Red", "Blue". */
const KIND_SHORT = { normal: "TWS.ActionKind.normal", red: "TWS.ActionKind.redShort", blue: "TWS.ActionKind.blueShort" };

const FX_ICON = { fear: "fa-ghost", prone: "fa-person-falling", poison: "fa-skull-crossbones", stun: "fa-face-dizzy", confusion: "fa-question",
  wound: "fa-droplet", freeze: "fa-snowflake", blind: "fa-eye-slash", silence: "fa-volume-xmark", burn: "fa-fire", ko: "fa-bed",
  adv: "fa-circle-up", dis: "fa-circle-down", heal: "fa-heart", stamina: "fa-bolt", removeStatus: "fa-eraser", other: "fa-pen-nib" };

/** A line's chip text: { icon, name, detail } (localized, not escaped). */
export function fxLabel(line) {
  const l = k => game.i18n.localize(k);
  const icon = line.kind === "giveStatus" ? (FX_ICON[line.status] ?? "fa-circle-exclamation") : (FX_ICON[line.kind] ?? "fa-wand-magic-sparkles");
  let name;
  if (line.kind === "giveStatus") name = l(`TWS.Status.${line.status}`);
  else if (line.kind === "removeStatus") name = `${l("TWS.FxKind.removeStatus")}: ${l(["anyNotKo", "any", "allNotKo", "all"].includes(line.status) ? `TWS.FxStatus.${line.status}` : `TWS.Status.${line.status}`)}`;
  else if (line.kind === "adv" || line.kind === "dis") name = l(`TWS.FxKind.${line.kind}`) + (line.on && line.on !== "all" ? ` · ${l(TWS.FX_ON[line.on] ?? line.on)}` : "");
  else if (line.kind === "heal" || line.kind === "stamina") name = `${l(`TWS.FxKind.${line.kind}`)} ${line.amount || 1}`;
  else name = String(line.text || l("TWS.FxKind.other")).slice(0, 40);
  const bits = [];
  if (line.kind !== "other") bits.push(l(line.who === "self" ? "TWS.Monster.fxSelf" : "TWS.Monster.fxTarget"));
  if (["giveStatus", "adv", "dis"].includes(line.kind)) {
    const n = String(line.durN || "1").toUpperCase();
    if (line.dur === "rounds") bits.push(n === "1" ? l("TWS.Monster.round1") : F("TWS.Monster.roundsN", { n }));
    else if (line.dur === "days") bits.push(F("TWS.Monster.daysN", { n }));
    else if (line.dur) bits.push(l(`TWS.Duration.${line.dur}`).toLocaleLowerCase(game.i18n.lang));
  }
  return { icon, name, detail: bits.join(" · ") };
}

/** A chip; tools = the pen that opens the editor (edit mode). */
export function fxChip(line, { detail = true, tools = "" } = {}) {
  const f = fxLabel(line);
  return `<span class="tws-fxc"><i class="fa-solid ${f.icon}" inert></i>${esc(f.name)}${detail && f.detail ? `<small>· ${esc(f.detail)}</small>` : ""}${tools}</span>`;
}

function kindTag(kind) {
  if (kind === "red") return `<span class="tws-ms-kind tws-red"><i class="fa-solid fa-hand-fist" inert></i>${L("TWS.ActionKind.redShort")}</span>`;
  if (kind === "blue") return `<span class="tws-ms-kind tws-blue"><i class="fa-solid fa-bolt" inert></i>${L("TWS.ActionKind.blueShort")}</span>`;
  return "";
}

/** A play-mode row. sp = special action. */
function actRow(a, i, { sp = false, next = false, last = false, owner = false } = {}) {
  const label = sp ? F("TWS.Monster.useSpecial", { name: a.name }) : F("TWS.Monster.useAction", { name: a.name });
  const num = sp ? `<i class="fa-solid fa-star" inert></i>` : esc(a.num || i + 1);
  return `<div class="tws-ms-act${next ? " tws-next" : ""}"${owner ? ` draggable="true" data-drag-act="${sp ? "specials" : "actions"}" data-index="${i}"` : ""}>`
    + `<button type="button" class="tws-ms-num${sp ? " tws-sp" : ""}" data-action="${sp ? "useSpecial" : "useAction"}" data-index="${i}" aria-label="${esc(label)}" data-tooltip="${esc(label)}"${owner ? "" : " disabled"}>${num}</button>`
    + `<span class="tws-ms-an">${esc(a.name)}${Number(a.toHit) > 0 ? `<span class="tws-ms-hit">[${esc(a.toHit)}]</span>` : ""}${kindTag(a.kind)}`
    + `${sp ? `<span class="tws-ms-sta"><i class="fa-solid fa-bolt" inert></i>${esc(Math.max(1, Number(a.stamina) || 1))}</span>` : ""}${last ? `<span class="tws-ms-lastt">${T("last")}</span>` : ""}${next ? `<span class="tws-ms-nextt">${T("next")}</span>` : ""}</span>`
    + `<span class="tws-ms-dmg">${esc(String(a.damage ?? "").toUpperCase())}</span><span class="tws-ms-at">${esc(a.effect)}</span></div>`;
}

/** An edit-mode row of boxes. Special actions: the first box is the Stamina cost. */
export function edRow(a, i, list) {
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
    + `<div class="tws-ms-elcol"><select class="tws-ms-elsel" name="${p}element" aria-label="${L("TWS.Field.element")}" data-tooltip="${L("TWS.Field.element")}">${opt(elements, a.element || "monster")}</select>`
    + `<label class="tws-ms-noarm"><input type="checkbox" name="${p}noArmor"${a.noArmor ? " checked" : ""}>${L("TWS.Field.noArmor")}</label></div>`
    + fxRow(a, i, list) + `</div>`;
}

/** Edit mode: the action's effects as chips, each opening the effect editor, and "+ Effect". */
function fxRow(a, i, list) {
  const pen = `<button type="button" class="tws-tbtn" data-action="editFx" data-list="${list}" data-index="${i}" aria-label="${T("effects")}"><i class="fa-solid fa-pen" inert></i></button>`;
  return `<div class="tws-ms-fxr"><span class="tws-ms-lbl">${T("effects")}</span>${(a.fx ?? []).map(l => fxChip(l, { tools: pen })).join("")}`
    + `<button type="button" class="tws-fxadd" data-action="editFx" data-list="${list}" data-index="${i}" data-add="1"><i class="fa-solid fa-plus" inert></i>${T("addEffect")}</button></div>`;
}

export const edHead = sp => `<div class="tws-ms-edh"><span class="tws-ms-lbl">${sp ? T("cost") : T("num")}</span><span class="tws-ms-lbl">${T("name")}</span>`
  + `<span class="tws-ms-lbl">${T("toHit")}</span><span class="tws-ms-lbl">${T("damage")}</span><span class="tws-ms-lbl">${T("kind")}</span><span></span></div>`;

/** A feat (Feat item): icon, name (opens it), description; edit mode adds edit/delete. */
/**
 * The Monster rules a feat sets, as chips under its name (automation v2, 2026-12-16): Parry/Dodge [N], …
 * Only the Monster kinds: other lines keep their place in the feat's own editor.
 */
export function ruleChip(line) {
  const l = k => game.i18n.localize(k);
  if (line?.kind === "mDefend") {
    const bits = [`${l(`TWS.Sheet.${line.act === "dodge" ? "dodge" : "parry"}`)} ${line.amount}`];
    if (line.weapon === "melee") bits.push(l("TWS.FxWeapon.melee").toLocaleLowerCase(game.i18n.lang));
    bits.push(l(`TWS.FxDefend.${line.opts || "once"}`).toLocaleLowerCase(game.i18n.lang));
    if (line.text) bits.push(F("TWS.Monster.perAlly", { names: line.text }));
    if (line.dmg) bits.push(F("TWS.Monster.dmgBack", { n: String(line.dmg).toUpperCase() }));
    return { icon: line.act === "dodge" ? "fa-person-running" : "fa-shield-halved", text: bits.join(" · ") };
  }
  if (line?.kind === "mThreatX") return { icon: "fa-skull", text: l("TWS.FxKind.mThreatX").replace(/^[^:]+:\s*/, "") };
  if (line?.kind === "mHearts") return { icon: "fa-heart", text: F("TWS.Monster.heartsPer", { n: line.amount, base: line.base === "" || line.base == null ? l("TWS.ItemSheet.basePh") : line.base }) };
  if (line?.kind === "mTurn") {
    const bits = [];
    if (Number(line.amount) > 0) bits.push(F("TWS.Monster.firstN", { n: line.amount }));
    if (line.opts && line.opts !== "none") bits.push(l(`TWS.FxTurn.${line.opts}`));
    return { icon: "fa-forward", text: bits.join(" · ") || l("TWS.FxTurn.none") };
  }
  return null;
}
const ruleChips = fx => {
  const c = (fx ?? []).map(ruleChip).filter(Boolean);
  return c.length ? `<div class="tws-ms-fchips">${c.map(x => `<span class="tws-fxc"><i class="fa-solid ${x.icon}" inert></i>${esc(x.text)}</span>`).join("")}</div>` : "";
};

export function featRow(f, ed) {
  const pic = f.img && !/item-bag|mystery-man|svg\/(book|item)/.test(f.img) ? `<img src="${esc(f.img)}" alt="">` : `<i class="fa-solid fa-medal" inert></i>`;
  const tools = ed ? `<span class="tws-ms-ftools"><button type="button" class="tws-tbtn" data-action="editItem" data-item-id="${esc(f.id)}" aria-label="${L("TWS.FxList.edit")}"><i class="fa-solid fa-pen" inert></i></button>`
    + `<button type="button" class="tws-tbtn tws-del" data-action="deleteItem" data-item-id="${esc(f.id)}" aria-label="${L("TWS.FxList.delete")}"><i class="fa-solid fa-trash" inert></i></button></span>` : "";
  return `<div class="tws-ms-fr" data-item-id="${esc(f.id)}"><span class="tws-ms-fi">${pic}</span>`
    + `<button type="button" class="tws-ms-fn" data-action="editItem" data-item-id="${esc(f.id)}">${esc(f.name)}</button>${tools}`
    + ruleChips(f.fx)
    + (f.html ? `<div class="tws-ms-ftext">${f.html}</div>` : "") + `</div>`;
}

/** "After the fight": loot, no Monster parts, body part of (the Monster creator uses it too).
 * a: { loot: chips, noParts, partOf, mains: [{key, name}] }; before / more: extra HTML above the drop box / at the end. */
export function afterHTML(a, { before = "", more = "" } = {}) {
  const chip = (c, i) => `<span class="tws-mp-chip tws-ml-chip"><span class="tws-mp-ic"><i class="fa-solid ${c.kind === "table" ? "fa-box-archive" : esc(c.ic || "fa-sack")}" inert></i></span>${esc(c.name)}${c.n ? ` <small>${esc(String(c.n).toUpperCase())}</small>` : ""}`
    + `<button type="button" class="tws-tbtn tws-del" data-action="delLoot" data-index="${i}" aria-label="${L("TWS.FxList.delete")}"><i class="fa-solid fa-xmark" inert></i></button></span>`;
  const parts = [["", "—"], ...a.mains.map(m => [m.key, m.name])];
  if (a.partOf && !parts.some(([k]) => k === a.partOf)) parts.push([a.partOf, a.partOf]);
  return `<section class="tws-is-sec tws-ms-after"><h3 class="tws-is-h">${T("after")}</h3>`
    + (a.loot.length ? `<div class="tws-ml-row"><span class="tws-ms-lbl">${T("loot")}</span><span class="tws-mp-chips">${a.loot.map(chip).join("")}</span></div>` : "")
    + before
    + `<div class="tws-ms-drop tws-ml-drop" data-loot-drop><i class="fa-solid fa-arrow-down" inert></i>${T("lootDrop")}</div>`
    + `<div class="tws-ml-row tws-ml-opts"><label class="tws-is-tick"><input type="checkbox" name="flags.twilight-sword.noParts"${a.noParts ? " checked" : ""}>${T("noParts")}</label>`
    + `<label class="tws-ml-part"><span class="tws-ms-lbl">${T("partOf")}</span><select name="flags.twilight-sword.partOf">${parts.map(([k, n]) => `<option value="${esc(k)}"${k === (a.partOf ?? "") ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label></div>${more}</section>`;
}

/** Reaction pip, like the Champion's (lit = available). */
export function reactionHTML(actor, owner) {
  const r = actor.system.reactions ?? {};
  const max = Math.max(1, Number(r.max) || 1), left = Math.min(max, Number(r.value) || 0);
  const tip = esc(F(left > 0 ? "TWS.Sheet.reactionOn" : "TWS.Sheet.reactionOff", { n: left, max }));
  return `<span class="tws-reactw"><button type="button" class="tws-react${left > 0 ? " tws-on" : ""}" data-action="reaction" aria-label="${tip}" data-tooltip="${tip}"${owner ? "" : " disabled"}>`
    + `<i class="fa-solid fa-rotate-left" inert></i><span class="tws-react-p">${Array.from({ length: max }, (_, k) => `<i${k < left ? ' class="on"' : ""}></i>`).join("")}</span></button></span>`;
}

/** Monsters take no reactions unless a feat gives Parry/Dodge (user, 2026-12); NPCs always do. */
const hasReaction = actor => actor.type !== "monster" || defendLines((actor.items?.contents ?? []).map(i => ({ type: i.type, system: i.system }))).length > 0;

/** The big picture (NPC and Monster, batch G): bigger than its block and cut at the window's left edge, like the Champion's. */
export function bigPicture(actor, ctx) {
  RING ??= ringSVG("night");
  return `<div class="tws-picw"><button type="button" class="tws-ms-pic"${ctx.owner ? ` data-action="editImage" data-edit="img"` : ""} aria-label="${T("picture")}">${RING}`
    + `<span class="tws-ms-img"><img src="${esc(actor.img)}" alt=""></span></button>${hasReaction(actor) ? reactionHTML(actor, ctx.owner) : ""}</div>`;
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
  const smallPm = (path, delta, label, max = "") => `<button type="button" class="tws-pm" data-action="adjust" data-path="${path}" data-delta="${delta}"${max ? ` data-max="${max}"` : ""} aria-label="${label}"${dis}>${delta < 0 ? "−" : "+"}</button>`;
  const pm = (path, delta, max, label) => `<button type="button" class="tws-ms-pm" data-action="adjust" data-path="${path}" data-delta="${delta}"${max ? ` data-max="${max}"` : ""} aria-label="${label}"${dis}>${delta < 0 ? "−" : "+"}</button>`;
  const opt = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${L(v)}</option>`).join("");

  const hearts = ed
    ? `<span class="tws-ms-pool"><input type="number" name="system.hearts.value" value="${esc(s.hearts.value)}" min="0" aria-label="${L("TWS.Sheet.hearts")}"><small>/</small><input type="number" name="system.hearts.max" value="${esc(s.hearts.max)}" min="0" aria-label="${T("heartsMax")}"></span>`
    // typed in play mode too, like the Champion's (user, 2026-12-10); Monsters stop at 0
    : `<span class="tws-ms-pool">${pm("system.hearts.value", -1, "system.hearts.max", L("TWS.Sheet.minusHeart"))}<input type="number" class="tws-hv" name="system.hearts.value" value="${esc(s.hearts.value)}" min="0" max="${esc(s.hearts.max)}" aria-label="${L("TWS.Sheet.hearts")}"${dis}><small>/ ${esc(s.hearts.max)}</small>${pm("system.hearts.value", 1, "system.hearts.max", L("TWS.Sheet.plusHeart"))}</span>`;
  // Stamina as diamonds like the Champion's (batch G); max set in edit mode
  const sv = Math.max(0, Number(s.stamina.value) || 0), smax = Math.max(sv, Number(s.stamina.max) || 0);
  const stamina = ed
    ? `<span class="tws-ms-pool"><input type="number" name="system.stamina.value" value="${esc(sv)}" min="0" aria-label="${L("TWS.Sheet.stamina")}"><small>/</small><input type="number" name="system.stamina.max" value="${esc(Number(s.stamina.max) || 0)}" min="0" aria-label="${T("staminaMax")}"></span>`
    : `<span class="tws-ms-pool tws-ms-dp">${smallPm("system.stamina.value", -1, L("TWS.Sheet.minusStamina"))}<span class="tws-dpips" role="img" aria-label="${L("TWS.Sheet.stamina")} ${sv}/${smax}">${Array.from({ length: smax }, (_, k) => `<i${k < sv ? ' class="on"' : ""}></i>`).join("")}</span>${smallPm("system.stamina.value", 1, L("TWS.Sheet.plusStamina"), "system.stamina.max")}</span>`;
  const n = Math.max(0, Number(s.threat) || 0);
  const threat = ed ? `<input type="number" name="system.threat" value="${esc(n)}" min="1" aria-label="${T("threat")}">`
    : `<span class="tws-ms-threat" role="img" aria-label="${esc(F("TWS.Monster.threatN", { n }))}">${Array.from({ length: Math.max(4, n) }, (_, k) => `<i${k < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
  const die = ed ? `<select name="system.actionMode" aria-label="${T("die")}">${Object.keys(TWS.MONSTER_ACTION_MODES).map(k => `<option value="${esc(k)}"${k === s.actionMode ? " selected" : ""}>${esc(k.toUpperCase())}</option>`).join("")}</select>`
    : `<input type="text" value="${esc(String(s.actionMode).toUpperCase())}" readonly aria-label="${T("die")}">`;
  const element = ed ? `<select name="system.affinity" aria-label="${L("TWS.Field.element")}">${opt(TWS.ELEMENTS, s.affinity)}</select>`
    : `<input type="text" value="${L(TWS.ELEMENTS[s.affinity] ?? "TWS.Element.none")}" readonly aria-label="${L("TWS.Field.element")}">`;
  const armor = `<input type="number" name="system.armor.value" value="${esc(s.armor.value)}" min="0"${ed ? "" : " readonly"} aria-label="${L("TWS.Sheet.armor")}">`;

  const top = `<div class="tws-ms-top tws-bigpic">${bigPicture(actor, ctx)}`
    + `<div class="tws-ms-side"><div class="tws-ms-nm"><input class="tws-is-name" type="text" name="name" value="${esc(actor.name)}" aria-label="${T("name")}"${ed ? "" : " readonly"}>`
    + `<span class="tws-is-type">${L("TYPES.Actor.monster")}</span></div><div class="tws-is-tiles">`
    + tile(L("TWS.Sheet.hearts"), hearts) + tile(L("TWS.Sheet.stamina"), stamina) + tile(L("TWS.Sheet.armor"), armor)
    + tile(T("threat"), threat) + tile(T("die"), die) + tile(L("TWS.Field.element"), element) + `</div>@@TURN@@</div></div>`;

  const acts = s.actions ?? [], specials = s.specials ?? [];
  let turn = "", rotLine = "";
  if (!ed && ctx.owner) {
    const nextA = acts[rot.next];
    const actSub = rot.on && nextA ? esc(nextA.num || rot.next + 1) : esc(String(s.actionMode).toUpperCase());
    const shared = rot.on && ctx.group > 1 ? ` · ${esc(F("TWS.Monster.shared", { n: ctx.group, name: actor.name }))}` : "";
    const line = rot.on && nextA
      ? `${F("TWS.Monster.rotOn", { next: `<b>${esc(nextA.num || rot.next + 1)}. ${esc(nextA.name)}</b>` })}${shared}`
      : T("rotOff");
    // buttons in the side column beside the picture (approved mock-up v3); the rotation line under the top block
    turn = `<div class="tws-ms-btns tws-ms-btns-side">`
      + `<button type="button" class="tws-ms-btn tws-go" data-action="act"><i class="fa-solid fa-play" inert></i>${T("act")} <small>· ${actSub}</small></button>`
      + `<button type="button" class="tws-ms-btn" data-action="randomAction"><i class="fa-solid fa-dice" inert></i>${T("random")}</button>`
      + `<button type="button" class="tws-ms-btn" data-action="initiative"><i class="fa-solid fa-hourglass-half" inert></i>${L("TWS.Sheet.initiative")}</button></div>`;
    rotLine = `<div class="tws-ms-turn"><div class="tws-ms-rot${rot.on ? " tws-on" : ""}"><span class="tws-ms-dot"></span><span>${line}</span>`
      + (rot.on && ctx.gm ? `<button type="button" class="tws-ms-link" data-action="stopRotation">${T("stop")}</button>` : "") + `</div></div>`;
  }

  const sec = (h, inner) => `<section class="tws-is-sec"><h3 class="tws-is-h">${h}</h3>${inner}</section>`;
  const add = (action, label) => `<button type="button" class="tws-is-add" data-action="${action}"><i class="fa-solid fa-plus" inert></i>${label}</button>`;
  const empty = text => `<p class="tws-is-note">${text}</p>`;

  const actions = ed
    ? `<div class="tws-ms-acts">${acts.length ? edHead(false) : ""}${acts.map((a, i) => edRow(a, i, "actions")).join("")}</div>${add("addAction", T("addAction"))}`
    : (acts.length ? `<div class="tws-ms-acts">${acts.map((a, i) => actRow(a, i, { next: rot.on && i === rot.next, last: !!rot.last && !rot.last.special && rot.last.i === i, owner: ctx.owner })).join("")}</div>` : empty(T("noActions")));
  const sp = ed
    ? `<div class="tws-ms-acts">${specials.length ? edHead(true) : ""}${specials.map((a, i) => edRow(a, i, "specials")).join("")}</div>${add("addSpecial", T("addSpecial"))}`
    : (specials.length ? `<div class="tws-ms-acts">${specials.map((a, i) => actRow(a, i, { sp: true, last: !!rot.last?.special && rot.last.i === i, owner: ctx.owner })).join("")}</div>` : "");
  const feats = `<div class="tws-ms-feats">${(ctx.feats ?? []).map(f => featRow(f, ed)).join("")}</div>`
    + (ed ? `<div class="tws-ms-addrow">${add("addFeat", T("addFeat"))}<span class="tws-ms-drop">${T("dropFeat")}</span></div>` : ((ctx.feats ?? []).length ? "" : empty(T("noFeats"))));

  // After the fight (edit mode, approved mock-up automation v2): loot, no Monster parts, body part of
  let after = "";
  if (ed && ctx.after) after = afterHTML(ctx.after);
  // Effects ribbon: the top stays, the list replaces the rest
  if (ctx.fxHTML) return `<div class="tws-is tws-ms-body">${top.replace("@@TURN@@", () => turn)}${rotLine}${ctx.fxHTML}</div>`;
  return `<div class="tws-is tws-ms-body">${top.replace("@@TURN@@", () => turn)}${rotLine}${ctx.statusHTML ?? ""}${sec(T("actions"), actions)}${ed || specials.length ? sec(T("specials"), sp) : ""}${sec(T("feats"), feats)}${after}</div>`;
}
