/**
 * The Champion creator (roadmap step 3; system.md §11.38; approved mock-up mockups/creator.html v2.1).
 * One window, six pages: Who → Kin → Abilities → Way & feat → Gear → Done. Nothing is made until Create.
 * Everything comes from items and their fields (§12): kin feats by Source = Kin and their Kin field, Way feats by their
 * Way field, spells by category, starting gear from the GM's Starting gear setting. Feat choices are made inline with
 * the same logic as the feat choice pop-up (feats/choice.mjs) and saved the same way (chosen lines, `applied` flag).
 * A player who may not create actors gets the actor through the GM (socket), as its owner.
 */
import { SYSTEM_ID, TWS, ABILITY_KEYS } from "../config.mjs";
import { themeClasses } from "../theme.mjs";
import { SMALLFL } from "../sheets/art.mjs";
import { DEFAULT_IMGS } from "../sheets/item-view.mjs";
import { asGM, onGM, toUser, onUser } from "../socket.mjs";
import { allFeats } from "../advance/advance.mjs";
import { featChoices } from "../advance/advance-math.mjs";
import { choiceSections, loadSpells, abilOptions, famOptions, sectionLabel, sectionNeed, resolveChoices, altLabel } from "../feats/choice.mjs";
import { packInLang } from "../content-lang.mjs";
import { startingGear, itemInfo, itemIcon } from "./starting-gear.mjs";
import * as G from "./gear-math.mjs";
import * as C from "./creator-math.mjs";

const { ApplicationV2 } = foundry.applications.api;
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const loc = k => game.i18n.localize(k);
const L = k => esc(loc(k));
const F = (k, d) => esc(game.i18n.format(k, d));
const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const abbr = k => loc(`TWS.Ability.${k}.abbr`);
const wayName = w => (TWS.WAYS[w] ? loc(TWS.WAYS[w]) : "");
const kinName = k => (TWS.KINS[k] ? loc(TWS.KINS[k]) : "");
const n0 = v => Math.trunc(Number(v) || 0);
const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? ""); return (d.textContent ?? "").replace(/\s+/g, " ").trim(); };
const pic = (img, icon) => (img && !DEFAULT_IMGS.has(img) ? `<img src="${esc(img)}" alt="">` : CI(icon));
/** Pages with content that may be homebrew (user, 2026-12-19): each has its own Official / Homebrew switches. */
const SHOW_PAGES = ["who", "kin", "way", "gear"];

/** Items of a kind in the world and every Item compendium (one per name, world first), with the index fields asked. */
async function allOf(test, fields) {
  const out = new Map();
  const add = (e, uuid) => { if (test(e) && !out.has(e.name.toLowerCase())) out.set(e.name.toLowerCase(), { uuid, name: e.name, homebrew: !!foundry.utils.getProperty(e, "system.homebrew"), desc: foundry.utils.getProperty(e, "system.description") ?? "" }); };
  for (const i of game.items) add(i, i.uuid);
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || !pack.visible || !packInLang(pack)) continue;
    try { for (const e of await pack.getIndex({ fields: ["system.homebrew", ...fields] })) add(e, e.uuid); } catch (err) { console.warn("twilight-sword | creator: could not read", pack.collection, err); }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}
/** The "old weapon of your choice" list. */
const oldWeapons = () => allOf(e => e.type === "weapon" && foundry.utils.getProperty(e, "system.durability.old"), ["system.durability.old"]);
/** Origins (items of type Origin, core p. 11). */
const allOrigins = () => allOf(e => e.type === "origin", ["system.description"]);

/** The spell hover card (Foundry's tooltip with the system's tws-tooltip look). */
function spellTip(sp) {
  const dur = sp.dur ? `${["rounds", "days"].includes(sp.dur) && sp.durN ? `${sp.durN} ` : ""}${loc(`TWS.Duration.${sp.dur}`)}` : "";
  const meta = [TWS.SPELL_CATEGORIES[sp.category] ? loc(TWS.SPELL_CATEGORIES[sp.category]) : "", sp.ability ? abbr(sp.ability) : "", sp.range, dur].filter(Boolean).join(" · ");
  return `<div class="tws-tt">${esc(sp.name)}</div>${meta ? `<div class="tws-tm">${esc(meta)}</div>` : ""}${sp.effect ? `<div class="tws-td">${sp.effect}</div>` : ""}`;
}

export class ChampionCreator extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["tws-app", "tws-skin", "tws-look-hud", "tws-item-sheet", "tws-mk-app"],
    position: { width: 780, height: "auto" },
    window: { resizable: true, icon: "fa-solid fa-user-plus", title: "TWS.Creator.title" },
    actions: {
      mkStep: ChampionCreator.#onStep, mkBack: ChampionCreator.#onBack, mkNext: ChampionCreator.#onNext,
      mkOrigin: ChampionCreator.#onOrigin, mkKin: ChampionCreator.#onKin, mkWay: ChampionCreator.#onWay,
      mkChoose: ChampionCreator.#onChoose, mkMode: ChampionCreator.#onMode, mkScore: ChampionCreator.#onScore,
      mkAbil: ChampionCreator.#onAbil, mkPts: ChampionCreator.#onPts, mkKit: ChampionCreator.#onKit, mkUndrop: ChampionCreator.#onUndrop,
      mkPick: ChampionCreator.#onPick, mkShow: ChampionCreator.#onShow
    }
  };

  /** @param {{actor?: Actor}} options  an empty Champion to fill instead of a new one */
  constructor(options = {}) {
    super(options);
    this.target = options.actor ?? null;
    const t = this.target;
    this.#d = {
      page: "who", name: t?.name && t.name !== loc("TYPES.Actor.champion") ? t.name : "", origin: t?.system?.origin ?? "",
      player: game.user.isGM ? (game.users.find(u => !u.isGM && t?.testUserPermission?.(u, "OWNER"))?.id ?? "") : game.user.id,
      kin: "", kinFeat: "", kinVals: [], kinDrop: null,
      abMode: "set", assign: {}, pick: null, pts: C.defaultPoints(),
      way: "", wayFeat: "", wayVals: [], wayDrop: null,
      kit: 0, picks: {}, extra: [],
      show: showSetting()
    };
  }

  /** the draft */
  #d;
  /** loaded lists and documents */
  #feats = null; #olds = null; #origins = null; #docs = new Map(); #secs = new Map(); #info = new Map();
  #busy = false;

  _initializeApplicationOptions(options) {
    const o = super._initializeApplicationOptions(options);
    o.classes = themeClasses(o.classes);
    return o;
  }

  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    const t = frame.querySelector(".window-header .window-title");
    if (t) {
      t.classList.add("tws-wt");
      t.innerHTML = `${SMALLFL}<span class="tws-dm">◆</span><span class="tws-wt-text"></span><span class="tws-dm">◆</span>${SMALLFL.replace('class="tws-fl"', 'class="tws-fl tws-r"')}`;
      t.querySelector(".tws-wt-text").textContent = loc("TWS.Creator.title");
    }
    return frame;
  }

  /* ---------------------------------------------------------------- data */

  async #doc(uuid) {
    if (!uuid) return null;
    if (!this.#docs.has(uuid)) { try { this.#docs.set(uuid, await fromUuid(uuid)); } catch { this.#docs.set(uuid, null); } }
    return this.#docs.get(uuid);
  }
  /** Open choices of a feat, spells loaded. */
  async #sections(uuid) {
    if (!uuid) return [];
    if (!this.#secs.has(uuid)) {
      const doc = await this.#doc(uuid);
      this.#secs.set(uuid, doc?.type === "feat" ? await loadSpells(choiceSections(doc.system.fx ?? [])) : []);
    }
    return this.#secs.get(uuid);
  }
  async #infoOf(uuid) { if (!this.#info.has(uuid)) this.#info.set(uuid, await itemInfo(uuid)); return this.#info.get(uuid); }

  /** Is an item shown on a page (its Official / Homebrew switches)? */
  #ok(page, homebrew) { const s = this.#d.show[page] ?? { off: true, hb: true }; return homebrew ? s.hb : s.off; }
  /** A feat's choice sections with only the spells the page shows. */
  #secsView(which) {
    return (this.#secs.get(this.#d[`${which}Feat`]) ?? []).map(s => (s.type === "learn" ? { ...s, spells: (s.spells ?? []).filter(sp => this.#ok(which, sp.homebrew)) } : s));
  }

  /** Kin feats of a Kin (one per name; world first). */
  #kinFeats(kin) {
    if (!kin || !this.#feats) return [];
    const seen = new Set(), out = [];
    for (const f of this.#feats) {
      if (f.source !== "kin" || f.kin !== kin || !this.#ok("kin", f.homebrew) || seen.has(f.name.toLowerCase())) continue;
      seen.add(f.name.toLowerCase()); out.push(f);
    }
    const d = this.#d.kinDrop;
    if (d && !out.some(f => f.uuid === d.uuid)) out.unshift(d);
    return out;
  }
  #wayFeats(way) {
    if (!way || !this.#feats) return [];
    const out = featChoices(this.#feats.filter(f => f.source === "way" && this.#ok("way", f.homebrew)), [way], []);
    const d = this.#d.wayDrop;
    if (d && !out.some(f => f.uuid === d.uuid)) out.unshift(d);
    return out;
  }
  #gearOfWay() { return this.#d.way ? startingGear()[this.#d.way] : null; }
  #kitRows() { const w = this.#gearOfWay(); return w?.kits?.[this.#d.kit] ?? w?.kits?.[0] ?? []; }

  /** The choices made, resolved: { kin: {lines, abilities, spells}|null, way: … }. */
  #resolved(which) {
    const uuid = this.#d[`${which}Feat`], secs = this.#secs.get(uuid) ?? [], doc = this.#docs.get(uuid);
    if (!uuid || !doc) return null;
    return resolveChoices(doc.system.fx ?? [], secs, this.#d[`${which}Vals`]);
  }
  /** Spell uuids chosen in the other feat (to mark as known). */
  #otherSpells(which) { return new Set((this.#resolved(which === "kin" ? "way" : "kin")?.spells ?? [])); }

  /** Are a feat's choices all made? */
  #choicesLeft(which) {
    const secs = this.#secsView(which);
    const vals = this.#d[`${which}Vals`], other = this.#otherSpells(which);
    for (const [k, s] of secs.entries()) {
      if (s.type === "learn") {
        const sp = (s.spells ?? []).filter(x => !other.has(x.uuid));
        const need = Math.min(n0(s.line.amount) || 1, sp.length), have = (vals[k] ?? []).length;
        if (have < need) return { learn: need - have, cat: s.line.opts || "any" };
      } else if (!vals[k]) return { other: true };
    }
    return null;
  }

  /** Feat bonuses to abilities. */
  #bonuses() { return [this.#resolved("kin")?.abilities ?? {}, this.#resolved("way")?.abilities ?? {}]; }
  #scores() {
    const d = this.#d;
    return C.withBonuses(C.baseScores(d.abMode, d.assign, d.pts), ...this.#bonuses());
  }

  /** What still stops a page: a short text, or "". */
  #why(page) {
    const d = this.#d;
    const choiceWhy = which => {
      const left = this.#choicesLeft(which);
      if (!left) return "";
      if (left.learn) return game.i18n.format("TWS.Creator.whyLearn", { n: left.learn, what: loc(`TWS.${left.learn === 1 ? "FxSpellCat1" : "FxSpellCat"}.${left.cat}`) });
      return loc("TWS.Creator.whyChoice");
    };
    switch (page) {
      case "who": return d.name.trim() ? "" : loc("TWS.Creator.whyName");
      case "kin":
        if (!d.kin) return loc("TWS.Creator.whyKin");
        if (this.#kinFeats(d.kin).length && !d.kinFeat) return loc("TWS.Creator.whyFeat");
        return choiceWhy("kin");
      case "abil": {
        if (d.abMode === "pts") { const n = C.pointsLeft(d.pts); return n ? game.i18n.format("TWS.Creator.whyPoints", { n }) : ""; }
        const n = C.setMissing(d.assign);
        return n ? game.i18n.format("TWS.Creator.whyScores", { n }) : "";
      }
      case "way":
        if (!d.way) return loc("TWS.Creator.whyWay");
        if (this.#wayFeats(d.way).length && !d.wayFeat) return loc("TWS.Creator.whyFeat");
        return choiceWhy("way");
      case "gear": return d.way && !G.kitItems(this.#kitRows(), d.picks) ? loc("TWS.Creator.whyGear") : "";
      default: return C.PAGES.slice(0, 5).map(p => this.#why(p)).find(Boolean) ?? "";
    }
  }

  /** Everything the new Champion's items will be, in order: [{ uuid, qty, place, feat? }] (gear only). */
  async #gearList() {
    const items = G.kitItems(this.#kitRows(), this.#d.picks) ?? [];
    const all = [...items, ...this.#d.extra.map(uuid => ({ uuid, qty: 1 }))];
    const infos = [];
    for (const it of all) infos.push(await this.#infoOf(it.uuid));
    // a weapon given twice (2 old daggers) is two weapons; gear keeps a quantity
    const units = [];
    all.forEach((it, i) => {
      const info = infos[i];
      if (!info) return;
      if (info.type === "weapon" || info.type === "armor") for (let k = 0; k < it.qty; k++) units.push({ uuid: it.uuid, qty: 1, info });
      else units.push({ uuid: it.uuid, qty: it.qty, info });
    });
    const places = G.placeItems(units.map(u => u.info));
    units.forEach((u, i) => { u.place = places[i]; });
    return units;
  }

  /** The actor data Create will use (also the live preview). */
  async #actorData() {
    const d = this.#d, sc = this.#scores(), items = [];
    const copy = (doc, extra = {}) => {
      const o = doc.toObject(); delete o._id;
      if (doc.pack) foundry.utils.setProperty(o, "_stats.compendiumSource", doc.uuid);
      return foundry.utils.mergeObject(o, extra);
    };
    for (const which of ["kin", "way"]) {
      const uuid = d[`${which}Feat`], doc = uuid ? await this.#doc(uuid) : null;
      if (!doc) continue;
      const res = this.#resolved(which);
      const o = copy(doc, { system: { fx: res?.lines ?? doc.system.fx } });
      if (res && Object.keys(res.abilities).length) foundry.utils.setProperty(o, `flags.${SYSTEM_ID}.applied`, { abilities: res.abilities });
      items.push(o);
      for (const s of res?.spells ?? []) { const sp = await this.#doc(s); if (sp) items.push(copy(sp)); }
    }
    for (const u of await this.#gearList()) {
      const doc = await this.#doc(u.uuid);
      if (!doc) continue;
      const sys = {};
      if ("quantity" in doc.system) sys.quantity = u.qty;
      if (u.place === "worn") sys.worn = true;
      if (u.place === "equipped") sys.equipped = true;
      if (u.place === "carried" && "equipped" in doc.system) sys.equipped = false;
      if (u.place === "carried" && "worn" in doc.system) sys.worn = false;
      items.push(copy(doc, { system: sys }));
    }
    const abilities = Object.fromEntries(ABILITY_KEYS.map(k => [k, { value: sc[k] ?? 7 }]));
    return {
      name: d.name.trim() || loc("TWS.Creator.noName"), type: "champion",
      system: { kin: d.kin || "other", origin: d.origin.trim(), ways: { primary: d.way || "blade", secondary: "" }, abilities,
        hope: { value: 1 }, boon: { value: 0 }, advancement: { made: 0 }, zin: { green: 0, blue: 0, red: 0 } },
      items
    };
  }

  /** A preview actor (not saved): Hearts, Stamina and Armor as the sheet will show them. */
  async #preview() {
    try {
      const data = await this.#actorData();
      const a = new CONFIG.Actor.documentClass(data);
      return { hearts: a.system.hearts.max, stamina: a.system.stamina.max, armor: a.system.armor?.value ?? 0 };
    } catch (err) { console.warn("twilight-sword | creator preview", err); return null; }
  }

  async _prepareContext() {
    if (!this.#feats) [this.#feats, this.#olds, this.#origins] = await Promise.all([allFeats(), oldWeapons(), allOrigins()]);
    const d = this.#d;
    // the kin feat: the first one of the Kin, unless one is picked
    const kf = this.#kinFeats(d.kin);
    if (d.kin && !kf.some(f => f.uuid === d.kinFeat)) { d.kinFeat = kf[0]?.uuid ?? ""; d.kinVals = []; }
    for (const w of ["kin", "way"]) await this.#sections(d[`${w}Feat`]);
    for (const u of [...this.#kitRows().flatMap(r => r.items), ...d.extra]) await this.#infoOf(u);
    // old weapons' hover cards, when the kit has an "old weapon of your choice"
    if (["gear", "done"].includes(d.page) && this.#kitRows().some(r => r.kind === "old")) for (const o of this.#olds) await this.#infoOf(o.uuid);
    return { preview: await this.#preview(), gear: d.page === "gear" || d.page === "done" ? await this.#gearList() : null };
  }

  /* ---------------------------------------------------------------- HTML */

  async _renderHTML(ctx) {
    const d = this.#d, at = C.PAGES.indexOf(d.page);
    const rail = `<nav class="tws-mk-rail">${C.PAGES.map((p, i) => {
      const done = i < at && !this.#why(p);
      return `<button type="button" class="tws-mk-step${done ? " tws-done" : ""}" data-action="mkStep" data-page="${p}"${i === at ? ' aria-current="step"' : ""}>`
        + `<span class="tws-mk-n">${done ? CI("fa-check") : i + 1}</span><span>${L(`TWS.Creator.step.${p}`)}</span></button>`;
    }).join("")}</nav>`;
    const page = { who: () => this.#pageWho(), kin: () => this.#pageKin(), abil: () => this.#pageAbil(), way: () => this.#pageWay(), gear: () => this.#pageGear(ctx.gear), done: () => this.#pageDone(ctx.gear) }[d.page]();
    const why = this.#why(d.page), last = d.page === "done";
    const foot = `<div class="tws-mk-foot">${at > 0 ? `<button type="button" class="tws-mk-back" data-action="mkBack">${CI("fa-arrow-left")}${L("TWS.Creator.back")}</button>` : ""}`
      + `${why ? `<span class="tws-mk-why">${esc(why)}</span>` : ""}<span class="tws-mk-of">${F("TWS.Creator.of", { a: at + 1, b: C.PAGES.length })}</span>`
      + `<button type="button" class="tws-mk-next" data-action="mkNext"${why || this.#busy ? " disabled" : ""}>${last ? `${CI("fa-user-plus")}${L("TWS.Creator.create")}` : `${L("TWS.Creator.next")}${CI("fa-arrow-right")}`}</button></div>`;
    return `<div class="tws-mk-root">${rail}${this.#summary(ctx)}<div class="tws-mk-page">${page}</div>${foot}</div>`;
  }

  _replaceHTML(result, content) {
    const page = content.querySelector(".tws-mk-page"), top = page?.scrollTop ?? 0;
    const list = [...content.querySelectorAll(".tws-mk-list")].map(l => l.scrollTop);
    this.#dropTooltip();
    content.innerHTML = result;
    const np = content.querySelector(".tws-mk-page");
    if (np && this.#samePage) np.scrollTop = top;
    if (this.#samePage) content.querySelectorAll(".tws-mk-list").forEach((l, i) => { l.scrollTop = list[i] ?? 0; });
    this.#samePage = true;
  }
  #samePage = true;

  /** A hover card whose chip is about to go (redraw, close) would stay on screen: take it down. */
  #dropTooltip() {
    try { const t = game.tooltip?.element; if (t && this.element?.contains(t)) game.tooltip.deactivate(); } catch { /* no tooltip */ }
  }
  _onClose(options) { this.#dropTooltip(); return super._onClose?.(options); }

  #summary({ preview, gear }) {
    const d = this.#d, sc = this.#scores();
    const stat = (icon, cls, v, key) => `<div class="tws-mk-stat" data-tooltip="${L(key)}"><i class="fa-solid ${icon} ${cls}" inert></i><b>${esc(v)}</b><small>${L(key)}</small></div>`;
    const abs = ABILITY_KEYS.map(k => `<div class="tws-mk-ab"><small>${esc(abbr(k))}</small><b${sc[k] == null ? ' class="tws-mk-empty"' : ""}>${sc[k] ?? "–"}</b></div>`).join("");
    const featNames = ["kin", "way"].map(w => this.#docs.get(d[`${w}Feat`])?.name).filter(Boolean);
    const spells = ["kin", "way"].flatMap(w => this.#resolved(w)?.spells ?? []).map(u => this.#docs.get(u)?.name ?? this.#spellName(u)).filter(Boolean);
    const gearNames = [...new Set((gear ?? []).map(u => u.info?.name).filter(Boolean))];
    const line = (icon, t) => (t ? `<div>${CI(icon)}<span>${esc(t)}</span></div>` : "");
    const list = line("fa-medal", featNames.join(", ")) + line("fa-wand-magic-sparkles", spells.join(", ")) + line("fa-shield-halved", gearNames.join(", "));
    const sline = [d.kin ? kinName(d.kin) : "", d.way ? game.i18n.format("TWS.Adv.ofWay", { way: wayName(d.way) }) : ""].filter(Boolean).join(" · ");
    return `<aside class="tws-mk-sum"><div class="tws-mk-pic">${CI("fa-user")}</div>`
      + `<div class="tws-mk-sname${d.name.trim() ? "" : " tws-mk-none"}">${esc(d.name.trim() || loc("TWS.Creator.noName"))}</div>`
      + `<div class="tws-mk-sline">${sline ? esc(sline) : "&nbsp;"}</div>`
      + `<div class="tws-mk-stats">${stat("fa-heart", "tws-mk-h", sc.vit == null ? "–" : preview?.hearts ?? "–", "TWS.Sheet.hearts")}${stat("fa-bolt", "tws-mk-s", preview?.stamina ?? 3, "TWS.Sheet.stamina")}`
      + `${stat("fa-shield-halved", "tws-mk-a", preview?.armor ?? 0, "TWS.Sheet.armor")}${stat("fa-sun", "tws-mk-o", 1, "TWS.Sheet.hope")}</div>`
      + `<div class="tws-mk-abs">${abs}</div>${list ? `<div class="tws-mk-slist">${list}</div>` : ""}</aside>`;
  }
  #spellName(uuid) {
    for (const secs of this.#secs.values()) for (const s of secs) { const sp = s.spells?.find(x => x.uuid === uuid); if (sp) return sp.name; }
    return "";
  }

  #h(t, small = "") { return `<h3 class="tws-is-h">${esc(t)}${small ? `<small>${esc(small)}</small>` : ""}</h3>`; }
  /** The page's Official / Homebrew switches. */
  #showBar(page) {
    const s = this.#d.show[page];
    const b = (k, key) => `<button type="button" class="tws-is-chip" data-action="mkShow" data-p="${page}" data-k="${k}" aria-pressed="${!!s[k]}">${CI(s[k] ? "fa-check" : "fa-plus")}${L(key)}</button>`;
    return `<div class="tws-mk-show">${b("off", "TWS.Creator.official")}${b("hb", "TWS.Field.homebrew")}</div>`;
  }
  /** An item's name with its hover card. */
  #named(info, fallback = "") {
    return info?.tip ? `<span class="tws-mk-tipped" data-tooltip-html="${esc(info.tip)}" data-tooltip-class="tws-tooltip" data-tooltip-direction="UP">${esc(info.name)}</span>` : esc(info?.name ?? fallback);
  }
  #chip(label, on, data, { tip = "", disabled = false, html = false } = {}) {
    return `<button type="button" class="tws-is-chip" aria-pressed="${!!on}" ${data}${tip ? ` data-tooltip-html="${esc(tip)}" data-tooltip-class="tws-tooltip" data-tooltip-direction="UP"` : ""}${disabled ? " disabled" : ""}>`
      + `${CI(on ? "fa-check" : "fa-plus")}${html ? label : esc(label)}</button>`;
  }

  #pageWho() {
    const d = this.#d;
    const list = (this.#origins ?? []).filter(o => this.#ok("who", o.homebrew));
    const origins = list.length ? `<div class="tws-mk-row">${list.map(o => this.#chip(o.name, d.origin === o.name, `data-action="mkOrigin" data-v="${esc(o.name)}"`)).join("")}</div>` : "";
    const picked = list.find(o => o.name === d.origin);
    const desc = picked?.desc ? `<div class="tws-mk-odesc">${picked.desc}</div>` : "";
    let player = "";
    if (game.user.isGM) {
      const users = game.users.filter(u => !u.isGM);
      player = this.#h(loc("TWS.Creator.player"), loc("TWS.Creator.gmOnly"))
        + `<div class="tws-mk-own"><select data-mk="player" aria-label="${L("TWS.Creator.player")}"><option value="">${L("TWS.Creator.noPlayer")}</option>`
        + users.map(u => `<option value="${u.id}"${u.id === d.player ? " selected" : ""}>${esc(u.name)}</option>`).join("") + `</select></div>`;
    }
    return this.#showBar("who") + `<label class="tws-is-mini tws-is-grow tws-mk-name"><span>${L("TWS.Creator.name")}</span><input type="text" data-mk="name" value="${esc(d.name)}"></label>`
      + this.#h(loc("TWS.Creator.origin")) + origins + desc
      + `<div class="tws-mk-own"><input type="text" data-mk="origin" placeholder="${L("TWS.Creator.orOwn")}" value="${esc(d.origin)}" aria-label="${L("TWS.Creator.origin")}"></div>` + player;
  }

  #featRows(list, which) {
    const sel = this.#d[`${which}Feat`];
    return `<div class="tws-mk-list">${list.map(f => `<label class="tws-mk-feat${f.uuid === sel ? " tws-on" : ""}"><input type="radio" name="tws-mk-${which}" data-mkfeat="${which}" value="${esc(f.uuid)}"${f.uuid === sel ? " checked" : ""}>`
      + `<span class="tws-mk-ico">${pic(f.img, "fa-medal")}</span><span class="tws-mk-txt"><span class="tws-mk-fname">${esc(f.name)}<span class="tws-mk-tag">${L(TWS.FEAT_MODES[f.mode] ?? TWS.FEAT_MODES.passive)}</span></span>`
      + `${f.desc ? `<span class="tws-mk-desc" data-tooltip="${esc(f.desc)}">${esc(f.desc)}</span>` : ""}</span></label>`).join("")}</div>`;
  }

  /** The picked feat's choices, inline. */
  #choicesHTML(which) {
    const d = this.#d, uuid = d[`${which}Feat`], secs = this.#secsView(which), doc = this.#docs.get(uuid);
    if (!secs.length || !doc) return "";
    const vals = d[`${which}Vals`], other = this.#otherSpells(which), fx = doc.system.fx ?? [];
    const data = (k, v) => `data-action="mkChoose" data-f="${which}" data-k="${k}" data-v="${esc(v)}"`;
    const parts = secs.map((s, k) => {
      const v = vals[k];
      let chips, count = "";
      if (s.type === "abil") chips = abilOptions(s).map(a => this.#chip(abbr(a), v === a, data(k, a))).join("");
      else if (s.type === "fam") chips = famOptions(s).map(f => this.#chip(loc(TWS.WEAPON_FAMILIES[f]), v === f, data(k, f))).join("");
      else if (s.type === "alt") chips = s.idx.map(i => this.#chip(altLabel(fx[i]), String(v) === String(i), data(k, i), { html: true })).join("");
      else {
        const have = v ?? [], need = sectionNeed(s, new Set((s.spells ?? []).filter(x => other.has(x.uuid)).map(x => x.name.toLowerCase())));
        count = `<small${have.length < need ? ' class="tws-mk-todo"' : ""}>${F("TWS.Creator.chosen", { a: have.length, b: need })}</small>`;
        // common spells apart, under their own label (user, 2026-12-19)
        const chipOf = sp => this.#chip(sp.name, have.includes(sp.uuid), data(k, sp.uuid), { tip: spellTip(sp), disabled: other.has(sp.uuid) });
        const own = (s.spells ?? []).filter(sp => sp.category !== "common"), common = (s.spells ?? []).filter(sp => sp.category === "common");
        const mixed = own.length && common.length && (s.line.opts || "any") !== "common";
        chips = !(s.spells ?? []).length ? `<span class="tws-mk-or">${L("TWS.Choice.noSpells")}</span>`
          : mixed ? `${own.map(chipOf).join("")}</div><div class="tws-mk-sub">${L("TWS.FxSpellCat.common")}</div><div class="tws-mk-row">${common.map(chipOf).join("")}`
          : s.spells.map(chipOf).join("");
      }
      if (s.type !== "learn") count = `<small${v ? "" : ' class="tws-mk-todo"'}>${F("TWS.Creator.chosen", { a: v ? 1 : 0, b: 1 })}</small>`;
      const label = sectionLabel(s);
      return `<div class="tws-mk-ask">${esc(label.charAt(0).toLocaleUpperCase(game.i18n.lang) + label.slice(1))}${count}</div><div class="tws-mk-row">${chips}</div>`;
    });
    return `<div class="tws-mk-choice">${parts.join("")}</div>`;
  }

  #pageKin() {
    const d = this.#d;
    const cards = `<div class="tws-mk-cards">${Object.keys(TWS.KINS).map(k => {
      const f = this.#kinFeats(k)[0];
      return `<button type="button" class="tws-mk-card" data-action="mkKin" data-v="${k}" aria-pressed="${d.kin === k}"><b>${esc(kinName(k))}</b>`
        + `<small${f ? "" : ' class="tws-mk-miss"'}>${esc(f ? f.name : loc("TWS.Creator.noKinFeat"))}</small></button>`;
    }).join("")}</div>`;
    let feat = "";
    if (d.kin) {
      const list = this.#kinFeats(d.kin);
      feat = this.#h(loc("TWS.Creator.kinFeat"))
        + (list.length ? this.#featRows(list, "kin") + this.#choicesHTML("kin") + this.#onePerPartyWarn()
          : `<div class="tws-mk-none">${F("TWS.Creator.noKinFeatFor", { k: kinName(d.kin) })}</div>`)
        + `<div class="tws-mk-drop" data-mkdrop="kin">${CI("fa-arrow-down")} ${L("TWS.Creator.dropKin")}</div>`;
    }
    return this.#showBar("kin") + this.#h(loc("TWS.Sheet.kin")) + cards + feat;
  }

  #onePerPartyWarn() {
    const f = this.#feats?.find(x => x.uuid === this.#d.kinFeat) ?? this.#d.kinDrop;
    if (!f?.onePerParty) return "";
    const target = this.target?.uuid;
    const champs = (game.actors ?? []).filter(a => a.type === "champion" && a.uuid !== target).map(a => ({
      name: a.name, kin: a.system.kin,
      parties: (game.actors ?? []).filter(p => p.type === "party" && [...(p.system.members ?? [])].includes(a.uuid)).map(p => p.id)
    }));
    const who = C.onePerParty(this.#d.kin, champs.filter(c => c.parties.length));
    return who.length ? `<div class="tws-mk-warn">${CI("fa-triangle-exclamation")}${F("TWS.Creator.onePer", { who: who.join(", "), k: kinName(this.#d.kin) })}</div>` : "";
  }

  #pageAbil() {
    const d = this.#d, bon = C.withBonuses(Object.fromEntries(ABILITY_KEYS.map(k => [k, 0])), ...this.#bonuses());
    const seg = `<div class="tws-is-seg" role="group"><button type="button" data-action="mkMode" data-v="set" aria-pressed="${d.abMode === "set"}">${L("TWS.Creator.setScores")}</button>`
      + `<button type="button" data-action="mkMode" data-v="pts" aria-pressed="${d.abMode === "pts"}">${L("TWS.Creator.points")}</button></div>`;
    const name = k => `${esc(abbr(k))} · ${L(`TWS.Ability.${k}.long`)}`;
    const plus = k => (bon[k] ? ` <span class="tws-mk-plus">+${bon[k]}</span>` : "");
    if (d.abMode === "pts") {
      const tiles = ABILITY_KEYS.map(k => `<div class="tws-mk-abt"><small>${name(k)}</small><div class="tws-mk-pm">`
        + `<button type="button" data-action="mkPts" data-k="${k}" data-d="-1" aria-label="−"${C.canStep(d.pts, k, -1) ? "" : " disabled"}>${CI("fa-minus")}</button>`
        + `<b>${d.pts[k]}</b><button type="button" data-action="mkPts" data-k="${k}" data-d="1" aria-label="+"${C.canStep(d.pts, k, 1) ? "" : " disabled"}>${CI("fa-plus")}</button></div>${plus(k)}</div>`).join("");
      return `<div class="tws-mk-row">${seg}<span class="tws-mk-left">${game.i18n.format("TWS.Creator.left", { n: `<b>${C.pointsLeft(d.pts)}</b>` })} / ${C.POINTS}</span></div><div class="tws-mk-abgrid">${tiles}</div>`;
    }
    const free = new Set(C.freePool(d.assign));
    const chips = C.SET_POOL.map((v, i) => `<button type="button" class="tws-mk-sc${free.has(i) ? "" : " tws-used"}" data-action="mkScore" data-i="${i}" aria-pressed="${d.pick === i}"${free.has(i) ? "" : " disabled"}>${v}</button>`).join("");
    const sc = C.setScores(d.assign);
    const tiles = ABILITY_KEYS.map(k => `<button type="button" class="tws-mk-abt${sc[k] == null ? " tws-mk-target" : ""}" data-action="mkAbil" data-k="${k}"><small>${name(k)}</small>`
      + `<b${sc[k] == null ? ' class="tws-mk-empty"' : ""}>${sc[k] ?? "–"}</b>${plus(k)}</button>`).join("");
    return `<div class="tws-mk-row">${seg}</div><div class="tws-mk-pool">${chips}<span class="tws-mk-or">${L("TWS.Creator.pickScore")}</span></div><div class="tws-mk-abgrid">${tiles}</div>`;
  }

  #pageWay() {
    const d = this.#d;
    const cards = `<div class="tws-mk-cards tws-mk-4">${Object.keys(TWS.WAYS).map(w => `<button type="button" class="tws-mk-card" data-action="mkWay" data-v="${w}" aria-pressed="${d.way === w}"><b>${esc(wayName(w))}</b></button>`).join("")}</div>`;
    let feat = "";
    if (d.way) {
      const list = this.#wayFeats(d.way);
      feat = this.#h(loc("TWS.Creator.wayFeat"))
        + (list.length ? this.#featRows(list, "way") + this.#choicesHTML("way") : `<div class="tws-mk-none">${F("TWS.Creator.noWayFeat", { w: wayName(d.way) })}</div>`)
        + `<div class="tws-mk-drop" data-mkdrop="way">${CI("fa-arrow-down")} ${L("TWS.Creator.dropFeat")}</div>`;
    }
    return this.#showBar("way") + this.#h(loc("TWS.Sheet.way")) + cards + feat;
  }

  #pageGear(units) {
    const d = this.#d, w = this.#gearOfWay();
    if (!w) return `<div class="tws-mk-none">${L("TWS.Creator.whyWay")}</div>`;
    const zin = `<div class="tws-mk-zin">${w.green ? `<span class="tws-mk-coin tws-green"></span><b>${esc(w.green)}</b> ${L("TWS.Creator.green")}` : ""}`
      + `${w.green && w.blue ? " · " : ""}${w.blue ? `<span class="tws-mk-coin tws-blue"></span><b>${w.blue}</b> ${L("TWS.Creator.blue")}` : ""}`
      + `${w.green ? `<small>${L("TWS.Creator.zinRoll")}</small>` : ""}</div>`;
    const drop = `<div class="tws-mk-drop" data-mkdrop="gear">${CI("fa-arrow-down")} ${L("TWS.Creator.dropGear")}</div>`;
    const sub = game.i18n.format("TWS.Adv.ofWay", { way: wayName(d.way) });
    if (!G.hasGear(w)) return this.#showBar("gear") + this.#h(loc("TWS.Creator.gearT"), sub) + `<div class="tws-mk-none">${F("TWS.Creator.noGear", { w: wayName(d.way) })}</div>${this.#extraRows(units)}${drop}${w.green || w.blue ? zin : ""}`;
    const nameOf = u => this.#info.get(u)?.name ?? "";
    const kitText = kit => kit.filter(G.rowReady).map(r => (r.kind === "old" ? loc("TWS.Creator.oldPick") : r.kind === "oneOf" ? r.items.map(nameOf).join(" / ") : nameOf(r.items[0]))
      + (r.qty > 1 ? ` ×${r.qty}` : "")).join(", ");
    const kits = w.kits.length > 1 ? `<div class="tws-mk-cards tws-mk-2">${w.kits.map((k, i) => `<button type="button" class="tws-mk-card tws-mk-kit" data-action="mkKit" data-v="${i}" aria-pressed="${d.kit === i}">`
      + `<b>${L(i ? "TWS.Creator.kitB" : "TWS.Creator.kitA")}</b><small>${esc(kitText(k))}</small></button>`).join("")}</div>` : "";
    // rows: placement from the units (first unit of each row)
    const placeOf = uuid => (units ?? []).find(u => u.uuid === uuid)?.place ?? "carried";
    const where = p => `<span class="tws-mk-where ${p === "carried" ? "tws-carry" : "tws-eq"}">${L(`TWS.Creator.place.${p}`)}</span>`;
    const row = (icon, name, qty, place) => `<div class="tws-mk-g"><span class="tws-mk-ico">${icon}</span><span class="tws-mk-gname">${name}</span><span class="tws-mk-q">${qty > 1 ? `×${qty}` : ""}</span>${where(place)}</div>`;
    const rows = [];
    // a choice = chips with hover cards (user, 2026-12-19: weapon stats on hover)
    const pickChips = (key, uuids, p) => uuids.map(u => {
      const info = this.#info.get(u);
      return this.#chip(info?.name ?? nameOf(u), u === p, `data-action="mkPick" data-k="${esc(key)}" data-v="${esc(u)}"`, { tip: info?.tip ?? "" });
    }).join("");
    const olds = (this.#olds ?? []).filter(o => this.#ok("gear", o.homebrew)).map(o => o.uuid);
    for (const r of this.#kitRows().filter(G.rowReady)) {
      if (r.kind === "item") { const info = this.#info.get(r.items[0]); rows.push(row(itemIcon(info), this.#named(info, loc("TWS.Creator.lost")), r.qty, placeOf(r.items[0]))); continue; }
      if (r.kind === "oneOf") {
        const p = r.items.length === 1 ? r.items[0] : d.picks[r.id];
        const sel = r.items.length === 1 ? this.#named(this.#info.get(r.items[0]), nameOf(r.items[0])) : `<span class="tws-mk-pickof">${L("TWS.Creator.oneOf")}</span>${pickChips(r.id, r.items, p)}`;
        rows.push(row(p ? itemIcon(this.#info.get(p)) : CI("fa-arrows-split-up-and-left"), sel, r.qty, p ? placeOf(p) : "carried"));
        continue;
      }
      for (let k = 1; k <= r.qty; k++) {
        const key = k === 1 ? r.id : `${r.id}#${k}`, p = d.picks[key];
        const sel = `<span class="tws-mk-pickof">${L("TWS.Creator.oldPick")}</span>${olds.length ? pickChips(key, olds, p) : `<span class="tws-mk-or">${L("TWS.Creator.noOld")}</span>`}`;
        rows.push(row(p ? itemIcon(this.#info.get(p)) : CI("fa-khanda"), sel, 1, p ? placeOf(p) : "equipped"));
      }
    }
    return this.#showBar("gear") + this.#h(loc("TWS.Creator.gearT"), sub) + kits + `<div class="tws-mk-gear">${rows.join("")}${this.#extraRows(units, true)}</div>${drop}${zin}`;
  }
  #extraRows(units, inside = false) {
    const d = this.#d;
    if (!d.extra.length) return "";
    const html = d.extra.map((u, i) => {
      const info = this.#info.get(u), place = (units ?? []).filter(x => x.uuid === u).at(-1)?.place ?? "carried";
      return `<div class="tws-mk-g"><span class="tws-mk-ico">${itemIcon(info)}</span><span class="tws-mk-gname">${this.#named(info)}</span>`
        + `<button type="button" class="tws-is-x" data-action="mkUndrop" data-i="${i}" aria-label="${L("TWS.Creator.remove")}" data-tooltip="${L("TWS.Creator.remove")}">${CI("fa-xmark")}</button>`
        + `<span class="tws-mk-where ${place === "carried" ? "tws-carry" : "tws-eq"}">${L(`TWS.Creator.place.${place}`)}</span></div>`;
    }).join("");
    return inside ? html : `<div class="tws-mk-gear">${html}</div>`;
  }

  #pageDone(units) {
    const d = this.#d, w = this.#gearOfWay();
    const feats = ["kin", "way"].map(x => {
      const doc = this.#docs.get(d[`${x}Feat`]); if (!doc) return "";
      const ab = this.#resolved(x)?.abilities ?? {};
      const plus = Object.entries(ab).map(([k, n]) => `+${n} ${abbr(k)}`).join(", ");
      return `${doc.name}${plus ? ` (${plus})` : ""}`;
    }).filter(Boolean).join(" · ");
    const spells = ["kin", "way"].flatMap(x => this.#resolved(x)?.spells ?? []).map(u => this.#docs.get(u)?.name ?? this.#spellName(u)).filter(Boolean).join(", ");
    const gear = (units ?? []).reduce((m, u) => { const n = u.info?.name ?? ""; m.set(n, (m.get(n) ?? 0) + u.qty); return m; }, new Map());
    const gearText = [...gear].map(([n, q]) => (q > 1 ? `${n} ×${q}` : n)).join(", ");
    const zin = [w?.green ? `${w.green} ${loc("TWS.Creator.green")}` : "", w?.blue ? `${w.blue} ${loc("TWS.Creator.blue")}` : ""].filter(Boolean).join(" + ");
    const player = game.users.get(d.player)?.name ?? "";
    const rows = [["TWS.Creator.mWho", `<b>${esc(d.name)}</b>${d.origin.trim() ? ` · ${esc(d.origin.trim())}` : ""}`], ...(player ? [["TWS.Creator.player", esc(player)]] : []),
      ["TWS.Sheet.kin", esc(kinName(d.kin))], ["TWS.Sheet.way", esc(game.i18n.format("TWS.Adv.ofWay", { way: wayName(d.way) }))],
      ["TWS.Creator.mFeats", esc(feats || "–")], ["TWS.Creator.mSpells", esc(spells || "–")], ["TWS.Creator.mGear", esc(gearText || "–")], ["TWS.Creator.mZin", esc(zin || "–")]];
    return this.#h(loc("TWS.Creator.doneT")) + `<div class="tws-mk-made">${rows.map(([k, v]) => `<span>${L(k)}</span><div>${v}</div>`).join("")}</div>`;
  }

  /* ---------------------------------------------------------------- events */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element, d = this.#d;
    const name = el.querySelector('[data-mk="name"]');
    name?.addEventListener("input", ev => {
      d.name = ev.currentTarget.value;
      const s = el.querySelector(".tws-mk-sname");
      if (s) { s.textContent = d.name.trim() || loc("TWS.Creator.noName"); s.classList.toggle("tws-mk-none", !d.name.trim()); }
      const why = this.#why(d.page), next = el.querySelector(".tws-mk-next"), w = el.querySelector(".tws-mk-why");
      if (next) next.disabled = !!why || this.#busy;
      if (w) w.textContent = why;
    });
    name?.addEventListener("change", () => this.render());
    el.querySelector('[data-mk="origin"]')?.addEventListener("change", ev => { d.origin = ev.currentTarget.value; this.render(); });
    el.querySelector('[data-mk="player"]')?.addEventListener("change", ev => { d.player = ev.currentTarget.value; });
    el.querySelectorAll("[data-mkfeat]").forEach(i => i.addEventListener("change", ev => {
      const w = ev.currentTarget.dataset.mkfeat;
      d[`${w}Feat`] = ev.currentTarget.value; d[`${w}Vals`] = [];
      this.render();
    }));

    el.querySelectorAll("[data-mkdrop]").forEach(z => {
      z.addEventListener("dragover", ev => { ev.preventDefault(); z.classList.add("tws-over"); });
      z.addEventListener("dragleave", () => z.classList.remove("tws-over"));
      z.addEventListener("drop", ev => this.#onDrop(ev, z));
    });
    if (d.page === "who" && !this.#focused) { this.#focused = true; name?.focus(); }
  }
  #focused = false;

  async #onDrop(ev, z) {
    ev.preventDefault(); ev.stopPropagation();
    z.classList.remove("tws-over");
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
    const doc = data?.type === "Item" && data.uuid ? await fromUuid(data.uuid).catch(() => null) : null;
    if (!doc) return;
    const d = this.#d, which = z.dataset.mkdrop;
    if (which === "gear") {
      if (!["weapon", "armor", "gear", "consumable", "ingredient"].includes(doc.type)) return ui.notifications.warn("TWS.Creator.onlyGear", { localize: true });
      d.extra.push(doc.uuid);
      return this.render();
    }
    if (doc.type !== "feat") return ui.notifications.warn("TWS.Creator.onlyFeat", { localize: true });
    this.#docs.set(doc.uuid, doc);
    const row = { uuid: doc.uuid, name: doc.name, img: doc.img, way: doc.system.way, mode: doc.system.mode, desc: plain(doc.system.description).slice(0, 160),
      source: doc.system.source, kin: doc.system.kin, onePerParty: !!doc.system.onePerParty };
    d[`${which}Drop`] = row; d[`${which}Feat`] = doc.uuid; d[`${which}Vals`] = [];
    this.render();
  }

  #go(page) {
    if (!C.PAGES.includes(page) || page === this.#d.page) return;
    this.#d.page = page; this.#samePage = false;
    this.render();
  }
  static #onStep(ev, el) { this.#go(el.dataset.page); }
  static #onBack() { this.#go(C.PAGES[C.PAGES.indexOf(this.#d.page) - 1]); }
  static #onNext() {
    if (this.#why(this.#d.page)) return;
    if (this.#d.page === "done") return this.#create();
    this.#go(C.PAGES[C.PAGES.indexOf(this.#d.page) + 1]);
  }
  static #onOrigin(ev, el) { this.#d.origin = this.#d.origin === el.dataset.v ? "" : el.dataset.v; this.render(); }
  static #onKin(ev, el) {
    const d = this.#d;
    if (d.kin === el.dataset.v) return;
    d.kin = el.dataset.v; d.kinFeat = ""; d.kinVals = []; d.kinDrop = null;
    this.render();
  }
  static #onWay(ev, el) {
    const d = this.#d;
    if (d.way === el.dataset.v) return;
    d.way = el.dataset.v; d.wayFeat = ""; d.wayVals = []; d.wayDrop = null; d.kit = 0; d.picks = {};
    this.render();
  }
  static #onChoose(ev, el) {
    const d = this.#d, which = el.dataset.f, k = Number(el.dataset.k), v = el.dataset.v;
    const secs = this.#secs.get(d[`${which}Feat`]) ?? [], s = secs[k];
    if (!s) return;
    const vals = [...d[`${which}Vals`]];
    if (s.type === "learn") {
      const have = [...(vals[k] ?? [])];
      if (have.includes(v)) have.splice(have.indexOf(v), 1);
      else {
        const need = Math.min(n0(s.line.amount) || 1, (s.spells ?? []).filter(x => !this.#otherSpells(which).has(x.uuid)).length);
        if (have.length >= need) have.shift();
        have.push(v);
      }
      vals[k] = have;
    } else vals[k] = vals[k] === v ? "" : v;
    d[`${which}Vals`] = vals;
    this.render();
  }
  static #onMode(ev, el) { this.#d.abMode = el.dataset.v; this.#d.pick = null; this.render(); }
  static #onScore(ev, el) { const i = Number(el.dataset.i); this.#d.pick = this.#d.pick === i ? null : i; this.render(); }
  static #onAbil(ev, el) {
    const d = this.#d, k = el.dataset.k;
    if (d.pick != null) {
      d.assign = C.assignScore(d.assign, k, d.pick);
      d.pick = C.freePool(d.assign)[0] ?? null;
    } else if (Number.isInteger(d.assign[k])) d.assign = C.assignScore(d.assign, k, null);
    this.render();
  }
  static #onPts(ev, el) {
    const d = this.#d, k = el.dataset.k, s = Number(el.dataset.d);
    if (C.canStep(d.pts, k, s)) d.pts = { ...d.pts, [k]: d.pts[k] + s };
    this.render();
  }
  static #onKit(ev, el) { this.#d.kit = Number(el.dataset.v) || 0; this.#d.picks = {}; this.render(); }
  static #onPick(ev, el) { const p = this.#d.picks, k = el.dataset.k; p[k] = p[k] === el.dataset.v ? "" : el.dataset.v; this.render(); }
  /** Official / Homebrew: never both off; remembered for this user. A spell no longer shown stops being chosen. */
  static #onShow(ev, el) {
    const s = this.#d.show[el.dataset.p], k = el.dataset.k, other = k === "off" ? "hb" : "off";
    if (s[k] && !s[other]) return;
    s[k] = !s[k];
    game.settings.set(SYSTEM_ID, "creatorShow", foundry.utils.deepClone(this.#d.show)).catch(() => {});
    for (const which of ["kin", "way"]) {
      const shown = new Set(this.#secsView(which).flatMap(x => (x.spells ?? []).map(sp => sp.uuid)));
      this.#d[`${which}Vals`] = this.#d[`${which}Vals`].map(v => (Array.isArray(v) ? v.filter(u => shown.has(u)) : v));
    }
    this.render();
  }
  static #onUndrop(ev, el) { this.#d.extra.splice(Number(el.dataset.i), 1); this.render(); }

  /* ---------------------------------------------------------------- Create */

  async #create() {
    if (this.#busy || this.#why("done")) return;
    this.#busy = true; this.render();
    try {
      const data = await this.#actorData();
      const sheet = await this.#preview();
      data.system.hearts = { value: sheet?.hearts ?? 10 + (data.system.abilities.vit.value || 0) };
      data.system.stamina = { value: sheet?.stamina ?? 3 };
      const w = this.#gearOfWay();
      let roll = null;
      if (w?.green) { roll = await new Roll(w.green.toLowerCase()).evaluate(); data.system.zin.green = Math.max(0, roll.total); }
      data.system.zin.blue = w?.blue ?? 0;
      const player = this.#d.player;
      let actor;
      if (this.target) actor = await fillActor(this.target, data);
      else if (game.user.can("ACTOR_CREATE")) {
        data.ownership = { default: 0, ...(player && player !== game.user.id ? { [player]: 3 } : {}), [game.user.id]: 3 };
        actor = await Actor.create(data);
      } else actor = await viaGM(data);
      if (!actor) throw new Error("no actor");
      await postJoin(actor, roll, w);
      this.close();
      actor.sheet?.render(true);
    } catch (err) {
      console.error("twilight-sword | creator", err);
      ui.notifications.error("TWS.Creator.failed", { localize: true });
      this.#busy = false; this.render();
    }
  }
}

/** Fill an empty Champion (opened from its sheet). */
async function fillActor(actor, data) {
  const { items, ...rest } = data;
  await actor.update({ name: rest.name, system: rest.system });
  if (items.length) await actor.createEmbeddedDocuments("Item", items);
  return actor;
}

/* ---------------------------------------------------------------- the GM relay (players without "Create actors") */

const waiting = new Map();
function viaGM(data) {
  const key = foundry.utils.randomID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(key); reject(new Error("GM did not answer")); }, 30000);
    waiting.set(key, uuid => { clearTimeout(timer); waiting.delete(key); fromUuid(uuid).then(resolve, reject); });
    asGM("creatorCreate", { key, data }).then(r => { if (r === undefined && !game.users.activeGM) { clearTimeout(timer); waiting.delete(key); resolve(null); } });
  });
}

/* ---------------------------------------------------------------- cards */

/** The public "joins the party" card. */
async function postJoin(actor, roll, w) {
  const s = actor.system;
  const feats = actor.items.filter(i => i.type === "feat").map(i => i.name);
  const spells = actor.items.filter(i => i.type === "spell").map(i => i.name);
  const system = { kind: "join", extra: { icon: "fa-user-plus", title: actor.name, sub: ["TWS.Creator.joins"],
    join: { kin: s.kin, way: s.ways?.primary ?? "", feats, spells, dice: w?.green ?? "", green: s.zin?.green ?? 0, blue: s.zin?.blue ?? 0 } } };
  const { cardHTML } = await import("../dice/card.mjs");
  const msg = { type: "roll", system, rolls: roll ? [roll] : [], speaker: ChatMessage.getSpeaker({ actor }), content: cardHTML(system), sound: roll ? CONFIG.sounds.dice : null };
  return ChatMessage.create(msg);
}

/** GM, Party sheet: give the BOON to one Champion of the party at random (core p. 10). */
export async function boonAtRandom(party) {
  if (!game.user.isGM || party?.type !== "party") return;
  const { membersOf } = await import("../party/party.mjs");
  const champs = membersOf(party).filter(a => a.type === "champion");
  if (!champs.length) return ui.notifications.warn("TWS.Creator.noChamps", { localize: true });
  const roll = await new Roll(`1d${champs.length}`).evaluate();
  const who = C.boonPick(champs, roll.total);
  await who.update({ "system.boon.value": 1 });
  const system = { kind: "join", extra: { icon: "fa-clover", title: "TWS.Creator.boonT", boon: { name: who.name, names: champs.map(a => a.name), roll: roll.total, die: champs.length } } };
  const { cardHTML } = await import("../dice/card.mjs");
  return ChatMessage.create({ type: "roll", system, rolls: [roll], speaker: ChatMessage.getSpeaker({ alias: party.name }), content: cardHTML(system), sound: CONFIG.sounds.dice });
}

/* ---------------------------------------------------------------- entry points */

export function openCreator(actor = null) {
  const id = `tws-creator-${actor?.id ?? "new"}`;
  const open = foundry.applications.instances.get(id);
  if (open) return open.bringToFront?.() ?? open.render(true);
  return new ChampionCreator({ id, actor }).render(true);
}

/** An empty Champion: no items yet. */
export const isBlankChampion = actor => actor?.type === "champion" && actor.isOwner && actor.items.size === 0;

export function registerCreator() {
  onGM("creatorCreate", async ({ key, data }, userId) => {
    if (!data || data.type !== "champion") return;
    data.ownership = { default: 0, [userId]: 3 };
    const actor = await Actor.create(data);
    if (actor) toUser(userId, "creatorDone", { key, uuid: actor.uuid });
  });
  onUser("creatorDone", ({ key, uuid }) => waiting.get(key)?.(uuid));
}

/** The creator's Official / Homebrew switches per page, as this user left them (both on at first). */
function showSetting() {
  let v = {};
  try { v = game.settings.get(SYSTEM_ID, "creatorShow") ?? {}; } catch { /* not registered */ }
  return Object.fromEntries(SHOW_PAGES.map(p => {
    const s = { off: v[p]?.off !== false, hb: v[p]?.hb !== false };
    if (!s.off && !s.hb) s.off = s.hb = true;
    return [p, s];
  }));
}

/** Actors sidebar: "New Champion" next to "Create Actor" (every user: players go through the GM). */
export function registerCreatorButton() {
  game.settings.register(SYSTEM_ID, "creatorShow", { scope: "client", config: false, type: Object, default: {} });
  Hooks.on("renderActorDirectory", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html?.[0];
      if (!root || root.querySelector("[data-tws-creator]")) return;
      const btn = document.createElement("button");
      btn.type = "button"; btn.dataset.twsCreator = ""; btn.className = "tws-mk-newc";
      btn.innerHTML = `${CI("fa-user-plus")} <span>${L("TWS.Creator.title")}</span>`;
      btn.addEventListener("click", () => openCreator());
      const where = root.querySelector(".header-actions") ?? root.querySelector(".directory-header") ?? root;
      where.append(btn);
    } catch (err) { console.error("twilight-sword | creator button", err); }
  });
}
