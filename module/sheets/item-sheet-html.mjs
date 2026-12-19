/**
 * HTML for the item sheets (approved mock-up v5, 2026-12-05: mockups/item-sheets.html). One page per item type:
 * header (picture, name, type, category), key numbers as tiles, the sections that type needs, Effects, description.
 * Every value from the document is escaped; labels are localized.
 */
import { TWS, FX_KINDS, FX_MOMENT, FX_WHOSE, FX_WHOSE_KINDS, DURATION_COUNTED, fxTriggers } from "../config.mjs";
import { ringSVG } from "./art.mjs";
import { TYPE_ICON, DEFAULT_IMGS } from "./item-view.mjs";
import { ACTION_FX_KINDS, needsChoice } from "../data/fx.mjs";
import { properties } from "../tables/rule-tables.mjs";
import { HOLDS_SPELLS, ATTUNES } from "../data/magic-item.mjs";

const esc = v => foundry.utils.escapeHTML(String(v ?? ""));
const L = k => esc(game.i18n.localize(k));
const map = labels => Object.fromEntries(Object.entries(labels).map(([k, v]) => [k, L(v)]));
const abbr = k => L(`TWS.Ability.${k}.abbr`);
const T = k => L(`TWS.ItemSheet.${k}`);

/** Builders. `ro` (read-only) disables every control. */
export function kit(ro) {
  const dis = ro ? " disabled" : "";
  const sel = (name, choices, cur, extra = "") => `<select name="${name}"${extra}${dis}>${Object.entries(choices).map(([k, v]) =>
    `<option value="${esc(k)}"${String(k) === String(cur ?? "") ? " selected" : ""}>${v}</option>`).join("")}</select>`;
  const num = (name, v, o = "") => `<input type="number" name="${name}" value="${v ?? ""}" ${o}${dis}>`;
  const txt = (name, v, o = "") => `<input type="text" name="${name}" value="${esc(v)}" ${o}${dis}>`;
  const area = (name, v, rows = 1) => `<textarea name="${name}" rows="${rows}"${dis}>${esc(v)}</textarea>`;
  const tick = (name, on, label) => `<label class="tws-is-tick"><input type="checkbox" name="${name}"${on ? " checked" : ""}${dis}>${label}</label>`;
  const tile = (label, inner) => `<label class="tws-is-tile tws-gold-frame"><span>${label}</span>${inner}</label>`;
  const seg = (field, choices, cur) => `<div class="tws-is-seg" role="group">${Object.entries(choices).map(([k, v]) =>
    `<button type="button" data-action="setField" data-field="${field}" data-value="${esc(k)}" aria-pressed="${cur === k}"${dis}>${v}</button>`).join("")}</div>`;
  /** Toggle chips; single = one choice (setField), else a set (toggleSet). */
  const chips = (field, choices, cur, { single = false, bad = false } = {}) => `<div class="tws-is-chips">${Object.entries(choices).map(([k, v]) => {
    const on = single ? cur === k : cur?.has?.(k);
    return `<button type="button" class="tws-is-chip${bad ? " tws-bad" : ""}" data-action="${single ? "setField" : "toggleSet"}" data-field="${field}" data-value="${esc(k)}" aria-pressed="${!!on}"${dis}><i class="fa-solid ${on ? "fa-check" : "fa-plus"}"></i>${v}</button>`;
  }).join("")}</div>`;
  const sec = (h, inner) => `<section class="tws-is-sec"><h3 class="tws-is-h">${h}</h3>${inner}</section>`;
  const rows = inner => `<div class="tws-is-rows">${inner}</div>`;
  const note = (text, cls = "") => `<p class="tws-is-note${cls}">${text}</p>`;
  return { dis, sel, num, txt, area, tick, tile, seg, chips, sec, rows, note };
}

/** Duration picker: a box only for counted units (Rounds: number or dice; Days: number), then the unit. */
function durPick(k, prefix, line, units) {
  const opts = Object.fromEntries(units.map(u => [u, L(`TWS.Duration.${u}`)]));
  const box = DURATION_COUNTED.includes(line.dur)
    ? (line.dur === "days" ? k.num(`${prefix}durN`, line.durN, 'min="1" class="tws-is-durn"') : k.txt(`${prefix}durN`, line.durN, `class="tws-is-durn" placeholder="${T("roundsPh")}"`))
    : "";
  return `<span class="tws-is-dur">${box}${k.sel(`${prefix}dur`, opts, line.dur)}</span>`;
}

/** The shared effect editor (when · what · ×; target row for moment lines; only the boxes "what" needs). */
export function fxEditor(k, item, ctx) {
  const s = item.system, trig = fxTriggers(item.type, s);
  // Monster feats (and feats already using them): "After it happens" / "Until it happens" (thresholds, body parts)
  if (item.type === "feat") trig.push("applied", "until");
  if (!trig.length) return "";
  // Monster actions (batch E): only what the GM can apply from the card, plus "other"
  const kindKeys = item.type === "action" ? ACTION_FX_KINDS : item.type === "travel" ? ["check", "other"]
    : Object.keys(FX_KINDS).filter(x => x !== "check" && !(x === "cast" && (item.type === "spell" || HOLDS_SPELLS.includes(item.type))) && (x !== "repair" || item.type === "spell"));
  const kinds = Object.fromEntries(kindKeys.map(x => [x, L(`TWS.FxKind.${x}`)]));
  const elements = { none: T("anyElement"), ...Object.fromEntries(Object.keys(TWS.ELEMENTS).filter(e => e !== "none").map(e => [e, L(`TWS.Element.${e}`)])) };
  const statuses = Object.fromEntries(TWS.STATUS_KEYS.map(x => [x, L(`TWS.Status.${x}`)]));
  // "remove a status" lines: also any one / all of them (with or without K.O.; food and potions, 2026-12-14)
  const removable = { ...Object.fromEntries(["anyNotKo", "any", "allNotKo", "all"].map(x => [x, L(`TWS.FxStatus.${x}`)])), ...statuses };
  const mini = (label, inner, cls = "") => `<label class="tws-is-mini${cls}"><span>${label}</span>${inner}</label>`;
  // spells in weapons, gear and scrolls have their own section (magic items, 2026-12-19)
  const inSpells = x => HOLDS_SPELLS.includes(item.type) && x.kind === "cast";
  const lines = (s.fx ?? []).map((x, i) => {
    if (inSpells(x)) return "";
    const p = `system.fx.${i}.`, K = FX_KINDS[x.kind] ?? FX_KINDS.other;
    const when = trig.includes(x.when) ? x.when : trig[0];
    const kindsHere = when === "shortRest" ? Object.fromEntries(["heal", "stamina", "other"].map(y => [y, L(`TWS.FxKind.${y}`)])) : kinds;
    const moment = FX_MOMENT.includes(when);
    let det = "";
    if (moment) {
      let t = mini(T("who"), k.sel(`${p}who`, map(TWS.FX_WHO), x.who), " tws-is-sm");
      if (x.who === "upTo") t += mini(T("howMany"), k.num(`${p}count`, x.count, 'min="2"'), " tws-is-xs");
      if (x.who !== "self") t += mini(T("of"), k.sel(`${p}of`, map(TWS.FX_OF), x.of), " tws-is-sm") + mini(T("within"), k.sel(`${p}within`, map(TWS.FX_WITHIN), x.within), " tws-is-sm");
      det += `<div class="tws-is-fxt">${t}</div>`;
    }
    const field = {
      amount: () => mini(T("amount"), k.txt(`${p}amount`, x.amount, `placeholder="${T("amountPh")}"`), " tws-is-sm"),
      plus: () => mini(T("plus"), k.txt(`${p}amount`, x.amount, 'placeholder="+1" inputmode="numeric"'), " tws-is-xs"),
      level: () => mini(T("level"), k.num(`${p}amount`, x.amount, 'min="1" max="3"'), " tws-is-xs"),
      element: () => mini(L("TWS.Field.element"), k.sel(`${p}element`, elements, x.element)),
      on: () => mini(T("on"), k.sel(`${p}on`, map(TWS.FX_ON), x.on)),
      status: () => mini(T("status"), k.sel(`${p}status`, x.kind === "removeStatus" ? removable : statuses, x.status)),
      spell: () => {
        const opts = { "": "—", ...(ctx.spells ?? {}) };
        if (x.spell && !opts[x.spell]) opts[x.spell] = "?";
        return mini(T("spell"), k.sel(`${p}spell`, opts, x.spell), " tws-is-grow");
      },
      text: () => mini(T("whatItDoes"), k.area(`${p}text`, x.text), " tws-is-grow"),
      /* phase 0.4 */
      weapon: () => {
        const w = String(x.weapon || "any").split(/\s+/)[0];
        let out = mini(T("weapon"), k.sel(`${p}weapon`, map(TWS.FX_WEAPON), w));
        if (w === "family") out += mini(L("TWS.Choice.family"), k.sel(`${p}chosen`, { "": "—", ...map(TWS.WEAPON_FAMILIES) }, x.chosen));
        return out;
      },
      rule: () => mini(T("rule"), k.sel(`${p}rule`, { "": "—", ...map(TWS.FX_RULES) }, x.rule), " tws-is-grow"),
      /* phase 0.4 batch 2: card buttons */
      act: () => {
        let out = mini(T("act"), k.sel(`${p}act`, { "": "—", ...map(TWS.FX_ACTS) }, x.act), " tws-is-grow");
        if (x.act === "secondAttack") out += mini(T("second"), k.sel(`${p}opts`, map(TWS.FX_SECOND), x.opts || "same"))
          + `<div class="tws-is-inline">${k.tick(`${p}need`, x.need === "hit", T("afterHit"))}</div>`;
        if (x.act === "reroll") out += mini(T("reroll"), k.sel(`${p}opts`, map(TWS.FX_REROLL), x.opts || "check"));
        return out;
      },
      // Monster Parry/Dodge [N] (2026-12-16): what, N, melee only, how often, +1 per ally (names), damage back
      defend: () => mini(T("act"), k.sel(`${p}act`, { parry: L("TWS.Sheet.parry"), dodge: L("TWS.Sheet.dodge") }, x.act === "dodge" ? "dodge" : "parry"), " tws-is-sm")
        + mini(T("target"), k.txt(`${p}amount`, x.amount, 'placeholder="8" inputmode="numeric"'), " tws-is-xs")
        + mini(T("weapon"), k.sel(`${p}weapon`, { "": L("TWS.FxWeapon.any"), melee: L("TWS.FxWeapon.melee") }, x.weapon === "melee" ? "melee" : ""), " tws-is-sm")
        + mini(T("often"), k.sel(`${p}opts`, map(TWS.FX_DEFEND), x.opts || "once"), " tws-is-grow")
        + mini(T("allies"), k.txt(`${p}text`, x.text, `placeholder="${T("alliesPh")}"`), " tws-is-grow")
        + mini(T("dmgBack"), k.txt(`${p}dmg`, x.dmg, 'placeholder="1D6"'), " tws-is-xs"),
      // fight set-up (2026-12-16): Hearts per Champion, turn order
      perPc: () => mini(T("perPc"), k.txt(`${p}amount`, x.amount, 'placeholder="5" inputmode="numeric"'), " tws-is-xs")
        + mini(T("base"), k.txt(`${p}base`, x.base, `placeholder="${T("basePh")}" inputmode="numeric"`), " tws-is-sm"),
      turn: () => mini(T("firstTurns"), k.num(`${p}amount`, x.amount, 'min="0" max="3" placeholder="0"'), " tws-is-xs")
        + mini(T("then"), k.sel(`${p}opts`, map(TWS.FX_TURN), x.opts || "none"), " tws-is-grow"),
      // Monster events (2026-12-16): riders on its damage, Champions' rolls
      rider: () => mini(T("minDmg"), k.num(`${p}amount`, x.amount, 'min="1" placeholder="1"'), " tws-is-xs")
        + mini(T("status"), k.sel(`${p}status`, statuses, x.status))
        + mini(T("ifHas"), k.sel(`${p}need`, { "": "—", ...statuses }, x.need ?? ""), " tws-is-sm")
        + mini(T("for"), durPick(k, p, x, ["rounds", "fight"]), " tws-is-grow"),
      save: () => mini(T("onWhen"), k.sel(`${p}opts`, map(TWS.FX_SAVE_ON), x.opts || "defeated"), " tws-is-sm")
        + mini(T("roll"), k.sel(`${p}chosen`, Object.fromEntries(TWS.ABILITY_KEYS.map(a => [a, L(TWS.ABILITIES[a].label)])), x.chosen || "vit"), " tws-is-sm")
        + mini(T("status"), k.sel(`${p}status`, { "": "—", ...statuses }, x.status))
        + mini(T("status2"), k.sel(`${p}status2`, { "": "—", ...statuses }, x.status2 ?? ""))
        + mini(T("orDamage"), k.txt(`${p}dmg`, x.dmg, 'placeholder="1D8"'), " tws-is-xs")
        + mini(T("for"), durPick(k, p, x, ["rounds", "fight"]), " tws-is-grow"),
      // travel rows: the ability everyone rolls; a failure gives up to two statuses and/or damage (Armor only for attacks)
      check: () => mini(T("roll"), k.sel(`${p}chosen`, Object.fromEntries(TWS.ABILITY_KEYS.map(a => [a, L(TWS.ABILITIES[a].label)])), x.chosen || "vit"), " tws-is-sm")
        + mini(T("failStatus"), k.sel(`${p}status`, { "": "—", ...statuses }, x.status ?? ""))
        + mini(T("status2"), k.sel(`${p}status2`, { "": "—", ...statuses }, x.status2 ?? ""))
        + mini(T("failDamage"), k.txt(`${p}dmg`, x.dmg, 'placeholder="1D6"'), " tws-is-xs")
        + `<div class="tws-is-inline">${k.tick(`${p}armor`, !!x.armor, T("armorCounts"))}</div>`,
      partName: () => mini(T("partName"), k.txt(`${p}text`, x.text, `placeholder="${T("partPh")}"`), " tws-is-grow"),
      featName: () => mini(T("featName"), k.txt(`${p}text`, x.text), " tws-is-grow"),
      cost: () => mini(T("cost"), k.num(`${p}amount`, x.amount, 'min="0" max="3" placeholder="0"'), " tws-is-xs"),
      // feats: chosen at Advancement; on items used (food), picked here
      pick: () => (item.type === "feat" ? mini(T("chosen"), `<span class="tws-is-when1">${x.chosen && TWS.ABILITIES[x.chosen] ? L(TWS.ABILITIES[x.chosen].label) : "—"}</span>`)
        : mini(T("chosen"), k.sel(`${p}chosen`, { "": "—", ...Object.fromEntries(TWS.ABILITY_KEYS.map(a => [a, L(TWS.ABILITIES[a].label)])) }, x.chosen ?? ""))),
      spellCat: () => mini(T("spellCat"), k.sel(`${p}opts`, map(TWS.FX_SPELLCAT), x.opts || "any"))
        + (x.chosen ? mini(T("chosen"), `<span class="tws-is-when1">${esc(x.chosen)}</span>`, " tws-is-grow") : "")
    };
    // feats: a passive Advantage/Disadvantage/bonus can change Champions' rolls against its owner (Monster feats)
    if (item.type === "feat" && !moment && FX_WHOSE_KINDS.includes(x.kind)) det += mini(T("whose"), k.sel(`${p}whose`, map(FX_WHOSE), x.whose ?? "self"), " tws-is-sm");
    det += K.f.map(f => field[f]()).join("");
    // feats (phase 0.4): a condition on armor, and alternatives (only the chosen one counts)
    if (item.type === "feat" && !moment && !["ability", "learn", "other"].includes(x.kind) && !x.kind.startsWith("m")) det += mini(T("cond"), k.sel(`${p}cond`, map(TWS.FX_COND), x.cond ?? ""), " tws-is-sm");
    // "After / until it happens" lines can end on a Champion's critical hit; feat lines can be one of a group (A, B, C, D)
    if (["applied", "until"].includes(when)) det += `<div class="tws-is-inline">${k.tick(`${p}crit`, x.need === "crit", T("endsCrit"))}</div>`;
    if (item.type === "feat") {
      const groups = { "": "—", A: "A", B: "B", C: "C", D: "D" };
      if (x.alt && !groups[x.alt]) groups[x.alt] = esc(x.alt);
      det += mini(T("group"), k.sel(`${p}alt`, groups, x.alt ?? ""), " tws-is-sm");
    }
    if (x.alt) det += `<div class="tws-is-inline">${k.tick(`${p}picked`, x.picked, T("picked"))}</div>`;
    if (K.last && moment) {
      const units = ["rounds", "fight", "untilTime", "days", ...(K.once ? ["nextRoll"] : []), ...(item.type === "spell" ? ["spell"] : [])];
      det += mini(T("for"), durPick(k, p, x, units), " tws-is-grow");
    }
    const whenEl = trig.length > 1
      ? k.sel(`${p}when`, Object.fromEntries(trig.map(w => [w, L(`TWS.FxWhen.${w}`)])), when)
      : `<span class="tws-is-when1">${L(`TWS.FxWhen.${when}`)}</span><input type="hidden" name="${p}when" value="${when}">`;
    const del = ctx.editable ? `<button type="button" class="tws-is-x" data-action="delFx" data-index="${i}" aria-label="${T("remove")}"><i class="fa-solid fa-xmark"></i></button>` : "<span></span>";
    return `<div class="tws-is-fxc"><div class="tws-is-fxtop">${whenEl}${k.sel(`${p}kind`, kindsHere, x.kind)}${del}</div><div class="tws-is-fxd">${det}</div></div>`;
  }).join("");
  const fx = (s.fx ?? []).filter(x => !inSpells(x));
  const add = ctx.editable ? `<button type="button" class="tws-is-add" data-action="addFx"><i class="fa-solid fa-plus"></i>${T("addEffect")}</button>` : "";
  let uses = "";
  if (["weapon", "gear"].includes(item.type) && fx.some(x => x.when === "used")) {
    uses = k.rows(`<label>${T("uses")}</label><div class="tws-is-inline tws-is-usesrow"><span class="tws-is-pair2">${k.num("system.uses.value", s.uses.value, 'min="0"')}/${k.num("system.uses.max", s.uses.max, 'min="0"')}</span>
      <span class="tws-is-note">${L("TWS.Field.uses.per")}</span>${k.sel("system.uses.per", map(TWS.USES_PER), s.uses.per)}</div>`);
  }
  const choose = item.type === "feat" && item.parent && ctx.editable && needsChoice(fx)
    ? `<button type="button" class="tws-is-add" data-action="chooseFx"><i class="fa-solid fa-hand-sparkles"></i>${L("TWS.Choice.choose")}</button>` : "";
  const hint = fx.some(x => x.kind === "cast") ? k.note(Object.keys(ctx.spells ?? {}).length ? T("spellsHint") : T("noSpells")) : "";
  return k.sec(T("effects"), (fx.length ? lines : k.note(T("noFx"))) + choose + add + uses + hint + (fx.length ? k.note(T("fxNote")) : ""));
}

/**
 * Spells inside a weapon, gear or scroll (approved mock-up magic-items v1.2): one row per "cast" line (Ready / Used on
 * weapons and gear), a drop zone, and on a Champion's item the Attuned tick. ctx.spellRows: [{ i, name, meta, spent }].
 */
export function spellsSection(k, item, ctx) {
  const s = item.system, rows = ctx.spellRows ?? [], scroll = item.type === "consumable";
  const show = rows.length || (scroll && s.category === "scroll") || (item.type === "weapon" && s.traits?.has?.("magic")) || s.attunedTo;
  if (!HOLDS_SPELLS.includes(item.type) || !show) return "";
  const M = key => L(`TWS.Magic.${key}`);
  const list = rows.map(r => `<div class="tws-mi-sp"><span class="tws-mi-ico"><i class="fa-solid fa-wand-sparkles" inert></i></span><button type="button" class="tws-mi-txt tws-mi-open" data-action="openSpell" data-index="${r.i}" data-tooltip="${M("open")}"><b>${esc(r.name)}</b>${r.meta ? `<small>${esc(r.meta)}</small>` : ""}</button>`
    + (scroll ? "<span></span>" : `<span class="tws-mi-state${r.spent ? " tws-used" : ""}">${M(r.spent ? "used" : "ready")}</span>`)
    + (ctx.editable ? `<button type="button" class="tws-is-x" data-action="delFx" data-index="${r.i}" aria-label="${T("remove")}"><i class="fa-solid fa-xmark"></i></button>` : "<span></span>") + `</div>`).join("");
  const drop = ctx.editable ? `<div class="tws-mi-drop"><i class="fa-solid fa-arrow-down" inert></i> ${M("drop")}</div>` : "";
  let att = "";
  if (ATTUNES.includes(item.type) && (item.parent?.type === "champion" || s.attunedTo)) {
    const to = s.attunedTo, mine = item.parent?.type === "champion" && to === item.parent.uuid;
    let name = item.parent?.name ?? "";
    if (to && !mine) { try { name = fromUuidSync(to, { strict: false })?.name ?? "?"; } catch { name = "?"; } }
    const lock = !ctx.editable || (to && !game.user.isGM) || (!to && item.parent?.type !== "champion");
    att = `<div class="tws-is-inline tws-mi-attune"><label class="tws-is-tick"><input type="checkbox" data-action="attuneTick"${to ? " checked" : ""}${lock ? " disabled" : ""}>${M("attunedTick")} · ${esc(name)}</label></div>`;
  }
  return `<section class="tws-is-sec"><h3 class="tws-is-h">${M("spells")}<small>${M(scroll ? "oneUse" : "perRest")}</small></h3>`
    + `${rows.length ? `<div class="tws-mi-list">${list}</div>` : ""}${drop}${att}</section>`;
}

/** Header: picture in a ring, name, type tag, category (feats: source) as pills, spell Ready/Expended. */
function head(k, item, ctx) {
  const s = item.system, t = item.type;
  const catMaps = { weapon: TWS.WEAPON_CATEGORIES, armor: TWS.ARMOR_CATEGORIES, gear: TWS.GEAR_CATEGORIES, consumable: TWS.CONSUMABLE_CATEGORIES,
    ingredient: TWS.INGREDIENT_CATEGORIES, spell: TWS.SPELL_CATEGORIES, feat: TWS.FEAT_SOURCES };
  const catField = t === "feat" ? "source" : "category";
  const ring = ringSVG(t === "armor" || t === "gear" || s.category === "shield" ? "day" : "night");
  const pic = DEFAULT_IMGS.has(item.img) ? `<i class="fa-solid ${TYPE_ICON[t] ?? "fa-circle"}"></i>` : `<img src="${esc(item.img)}" alt="">`;
  const picBtn = ctx.editable
    ? `<button type="button" class="tws-is-pic" data-action="editImage" data-edit="img" aria-label="${L("TWS.Sheet.changePicture")}">${ring}${pic}</button>`
    : `<span class="tws-is-pic">${ring}${pic}</span>`;
  const state = t === "spell" ? `<button type="button" class="tws-is-state${s.expended ? " tws-used" : ""}" data-action="toggleExpended"${k.dis}><i class="fa-solid ${s.expended ? "fa-hourglass-end" : "fa-circle-check"}"></i>${L(s.expended ? "TWS.Sheet.expended" : "TWS.Sheet.ready")}</button>` : "";
  return `<div class="tws-is-head">${picBtn}<div class="tws-is-id">${k.txt("name", item.name, `class="tws-is-name" aria-label="${L("TWS.Sheet.name")}"`)}
    <div class="tws-is-kind"><span class="tws-is-type">${L(`TYPES.Item.${t}`)}</span>${catMaps[t] ? k.seg(`system.${catField}`, map(catMaps[t]), s[catField]) : ""}${state}${k.tick("system.homebrew", s.homebrew, L("TWS.Field.homebrew"))}</div></div></div>`;
}

/** The description: Foundry's editor behind its toggle button. */
function description(item, ctx) {
  if (!ctx.editable) return `<div class="tws-is-desc">${ctx.descriptionHTML || `<p class="tws-is-note">${T("empty")}</p>`}</div>`;
  return `<div class="tws-is-desc"><prose-mirror name="system.description" value="${esc(item.system.description ?? "")}" toggled>${ctx.descriptionHTML}</prose-mirror></div>`;
}

const usesTile = (k, s) => k.tile(T("uses"), `<span class="tws-is-pair">${k.num("system.uses.value", s.uses.value, 'min="0"')}/${k.num("system.uses.max", s.uses.max, 'min="0"')}</span>`);
const noElement = () => Object.fromEntries(Object.keys(TWS.ELEMENTS).filter(e => e !== "none").map(e => [e, L(`TWS.Element.${e}`)]));

function body(k, item, ctx) {
  const s = item.system, t = item.type, out = [];
  const desc = description(item, ctx);
  if (t === "origin") return desc;   // an Origin is a name and a text (core p. 11)
  const fx = fxEditor(k, item, ctx);
  if (t === "weapon") {
    const ranged = s.category === "ranged" || s.traits.has("thrown");
    const auto = s.category === "ranged" ? "per" : s.traits.has("finesse") ? "agl" : "str";
    const ab = { "": `${T("auto")} · ${abbr(auto)}`, ...Object.fromEntries(TWS.WEAPON_ABILITIES.map(a => [a, abbr(a)])) };
    out.push(`<div class="tws-is-tiles">${k.tile(L("TWS.Field.damage"), k.txt("system.damage", s.damage))}${k.tile(L("TWS.Field.ability"), k.sel("system.ability", ab, s.ability))}
      ${ranged ? k.tile(L("TWS.Field.range"), k.sel("system.range", map(TWS.RANGES), s.range)) : ""}${k.tile(L("TWS.Field.slots"), k.num("system.slots", s.slots, 'min="0"'))}${k.tile(L("TWS.Field.zin"), k.num("system.zin", s.zin, 'min="0"'))}</div>`);
    const spells = spellsSection(k, item, ctx);
    out.push(k.sec(L("TWS.Field.traits"), k.chips("system.traits", map(TWS.WEAPON_TRAITS), s.traits)
      + (s.traits.has("elemental") ? k.note(`${L("TWS.Field.element")}:`) + k.chips("system.element", noElement(), s.element, { single: true }) : "")
      + (ranged ? `<div class="tws-is-inline">${k.tick("system.ammo.uses", s.ammo.uses, L("TWS.Field.ammo.uses"))}</div>` : "")));
    // current with − / +, max typed by hand (user, 2026-12-18); the Champion sheet shows the current one only
    const step = (d, label) => `<button type="button" class="tws-pm" data-action="duraStep" data-d="${d}" aria-label="${T("current")} ${label}"${k.dis}>${label}</button>`;
    out.push(k.sec(L("TWS.Field.durability.value"), k.rows(`<label>${T("current")}</label><div class="tws-is-inline tws-is-dura">${step(-1, "−")}${k.num("system.durability.value", s.durability.value, 'min="0" max="12" placeholder="–"')}${step(1, "+")}</div>
      <label>${T("max")}</label><div class="tws-is-inline tws-is-dura">${k.num("system.durability.max", s.durability.max, 'min="0" max="12" placeholder="–"')}</div>
      <label>${T("origin")}</label><div class="tws-is-inline">${k.tick("system.durability.old", s.durability.old, L("TWS.Field.durability.old"))}${k.tick("system.durability.loot", s.durability.loot, L("TWS.Field.durability.loot"))}${k.tick("system.durability.shop", s.durability.shop, L("TWS.Field.durability.shop"))}</div>
      <label>${L("TWS.Field.durability.track")}</label>${k.sel("system.durability.track", map(TWS.DURA_TRACK), s.durability.track)}`) + k.note(T("notRolled"))));
    out.push(spells, fx, desc);
    out.push(`<details class="tws-is-more"${ctx.moreOpen ? " open" : ""}><summary><i class="fa-solid fa-chevron-right"></i>${T("more")}</summary>${k.rows(`
      <label>${L("TWS.Field.family")}</label>${k.sel("system.family", { "": "—", ...map(TWS.WEAPON_FAMILIES) }, s.family)}
      <label>${L("TWS.Field.damageBonus")}</label>${k.num("system.damageBonus", s.damageBonus)}`)}</details>`);
  } else if (t === "armor") {
    const note = { clothing: "clothingNote", light: "lightNote", medium: "mediumNote", heavy: "heavyNote" }[s.category];
    out.push(k.note(T(note), ["medium", "heavy"].includes(s.category) ? " tws-warnote" : ""));
    out.push(`<div class="tws-is-tiles">${k.tile(L("TWS.Field.value"), k.num("system.value", s.value, 'min="0" max="3"'))}${k.tile(L("TWS.Field.slots"), k.num("system.slots", s.slots, 'min="0"'))}${k.tile(L("TWS.Field.zin"), k.num("system.zin", s.zin, 'min="0"'))}</div>`);
    out.push(k.sec(T("elements"), k.rows(`<label>${L("TWS.Field.resist")}</label>${k.chips("system.resist", noElement(), s.resist)}<label>${L("TWS.Field.weak")}</label>${k.chips("system.weak", noElement(), s.weak, { bad: true })}`)));
    out.push(k.sec(T("weather"), k.rows(`<label>${L("TWS.Field.endure.hot")}</label>${k.num("system.endure.hot", s.endure.hot, 'min="0"')}<label>${L("TWS.Field.endure.cold")}</label>${k.num("system.endure.cold", s.endure.cold, 'min="0"')}`)));
    out.push(fx, desc);
  } else if (t === "gear") {
    if (s.category === "ammunition") out.push(k.note(T("ammoNote")));
    out.push(`<div class="tws-is-tiles">${k.tile(L("TWS.Field.stack"), k.num("system.stack", s.stack, 'min="1"'))}${k.tile(L("TWS.Field.slots"), k.num("system.slots", s.slots, 'min="0"'))}${k.tile(L("TWS.Field.zin"), k.num("system.zin", s.zin, 'min="0"'))}</div>`);
    out.push(`<div class="tws-is-inline">${k.tick("system.rod", s.rod, L("TWS.Field.rod"))}</div>`);
    out.push(spellsSection(k, item, ctx), fx, desc);
  } else if (t === "consumable") {
    out.push(`<div class="tws-is-tiles">${usesTile(k, s)}${k.tile(L("TWS.Field.stack"), k.num("system.stack", s.stack, 'min="1"'))}${k.tile(L("TWS.Field.slots"), k.num("system.slots", s.slots, 'min="0"'))}${k.tile(L("TWS.Field.zin"), k.num("system.zin", s.zin, 'min="0"'))}</div>`);
    out.push(spellsSection(k, item, ctx), fx, desc);
  } else if (t === "ingredient") {
    out.push(k.note(L("TWS.Sheet.noSlots")));
    out.push(`<div class="tws-is-tiles">${k.tile(L("TWS.Field.die"), k.sel("system.die", map(TWS.INGREDIENT_DICE), s.die))}${k.tile(L("TWS.Field.zin"), k.num("system.zin", s.zin, 'min="0"'))}</div>`);
    out.push(k.sec(L("TWS.Field.group"), k.chips("system.group", map(TWS.INGREDIENT_GROUPS), s.group, { single: true })));
    out.push(k.sec(L("TWS.Field.properties"), k.chips("system.properties", Object.fromEntries(properties().map(p => [p.id, esc(p.name)])), s.properties)));
    out.push(desc);
  } else if (t === "spell") {
    out.push(`<div class="tws-is-tiles">${k.tile(L("TWS.Field.ability"), k.sel("system.ability", { ...Object.fromEntries(TWS.ABILITY_KEYS.map(a => [a, abbr(a)])), "": T("noRoll") }, s.ability))}${k.tile(L("TWS.Field.range"), k.txt("system.range", s.range))}</div>`);
    out.push(k.rows(`<label>${L("TWS.Field.duration")}</label>${durPick(k, "system.", s, ["instant", "rounds", "fight", "untilTime", "days"])}`));
    out.push(`<div class="tws-is-inline">${k.tick("system.noArmor", s.noArmor, L("TWS.Field.noArmor"))}</div>`);
    out.push(fx);
    out.push(k.sec(T("cardText"), k.rows(`<label>${L("TWS.Field.effect")}</label>${k.area("system.effect", s.effect)}
      <label>${L("TWS.Field.failure")}</label>${k.area("system.failure", s.failure)}<label>${L("TWS.Field.critFailure")}</label>${k.area("system.critFailure", s.critFailure)}`)));
    out.push(desc);
  } else if (t === "feat") {
    out.push(`<div class="tws-is-inline">${k.seg("system.mode", map(TWS.FEAT_MODES), s.mode)}</div>`);
    // a Monster threshold: on a Monster, or a feat with Source = Other (made for one), or already set
    if (item.parent?.type === "monster" || s.source === "other" || s.atHearts != null) out.push(`<label class="tws-is-at"><b>${T("atHearts")}</b>${k.num("system.atHearts", s.atHearts, 'min="0" placeholder="–"')}<b>${T("hearts")}</b></label>`);
    if (s.source === "way") out.push(k.rows(`<label>${L("TWS.Sheet.way")}</label>${k.sel("system.way", { "": "—", ...map(TWS.WAYS) }, s.way)}`));
    if (s.source === "kin") out.push(k.rows(`<label>${L("TWS.Sheet.kin")}</label>${k.sel("system.kin", { "": "—", ...map(TWS.KINS) }, s.kin)}`)
      + `<div class="tws-is-inline">${k.tick("system.onePerParty", s.onePerParty, L("TWS.Field.onePerParty"))}</div>`);
    if (s.mode === "active") {
      out.push(`<div class="tws-is-tiles">${usesTile(k, s)}${k.tile(L("TWS.Field.uses.per"), k.sel("system.uses.per", map(TWS.USES_PER), s.uses.per))}</div>`);
      out.push(k.rows(`<label>${L("TWS.Field.activation")}</label>${k.txt("system.activation", s.activation)}`));
    }
    out.push(fx, desc);
  }
  return out.join("");
}

/** The whole sheet body. ctx: { editable, descriptionHTML, spells, moreOpen } */
export function itemSheetHTML(item, ctx) {
  const k = kit(!ctx.editable);
  return `<div class="tws-is">${head(k, item, ctx)}${body(k, item, ctx)}</div>`;
}
