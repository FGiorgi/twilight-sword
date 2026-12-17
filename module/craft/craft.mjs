/**
 * Cooking and brewing (core p. 80–85; approved mock-up mockups/forage-craft.html v3, 2026-12-14). One pop-up with two
 * tabs: Cook (CHA) and Brew (KNO). Pick a main ingredient (1–5 units, and its property when it has two), an optional
 * second main, up to 5 sides; brewing also takes 1 base component. Only what the Champion carries is listed.
 * The roll uses the ingredients up; the result is an item with 1D4 portions whose effects come from the tables.
 */
import * as C from "./craft-math.mjs";
import * as T from "./tables.mjs";
import { popup } from "../party/party.mjs";
import { rollFor } from "../dice/roll.mjs";
import { applyUseLines } from "./consume.mjs";
import { propertyIds, propertyName, propertyTag, extraPotions } from "../tables/rule-tables.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const abilityOf = brew => (brew ? "kno" : "cha");

/* ---------------------------------------- the pop-up */

const qty = item => Math.max(0, Math.trunc(num(item?.system?.quantity)));
const propsOf = item => { const ok = propertyIds(); return [...(item?.system?.properties ?? [])].filter(p => ok.includes(p)); };

/** A fresh choice for a tab: the first main with something left, 1 unit; brewing: the first other component as base. */
function freshState(actor, brew) {
  const items = actor.items.filter(i => i.type === "ingredient" && qty(i) > 0);
  const main = items.find(i => C.canBeMain(i, brew));
  const base = brew ? (items.find(i => C.canBeBase(i) && i.id !== main?.id) ?? items.find(i => C.canBeBase(i) && qty(i) > 1)) : null;
  return { brew, m1: { id: main?.id ?? "", n: main ? 1 : 0, prop: propsOf(main)[0] ?? "" }, m2: { id: "", n: 0, prop: "" }, sides: {}, base: base?.id ?? "", name: "", named: false };
}

/** Units of an item already taken by the choice, leaving out one slot (so its stepper knows its own max). */
function usedBy(st, id, skip = "") {
  let n = 0;
  if (st.brew && st.base === id && skip !== "base") n += 1;
  if (st.m1.id === id && skip !== "m1") n += st.m1.n;
  if (st.m2.id === id && skip !== "m2") n += st.m2.n;
  for (const [sid, k] of Object.entries(st.sides)) if (sid === id && skip !== `side:${sid}`) n += k;
  return n;
}
const sidesTotal = st => Object.values(st.sides).reduce((t, n) => t + n, 0);

function poolFor(actor, st) {
  const mains = [st.m1, st.m2].map(m => ({ m, item: actor.items.get(m.id) })).filter(x => x.item && x.m.n > 0)
    .map(x => ({ die: x.item.system.die, n: x.m.n, prop: x.m.prop }));
  return C.poolOf(mains, sidesTotal(st));
}

/** Default name: "<main> stew" / "Red potion" (purple with two properties). */
function defaultName(actor, st) {
  if (st.brew) return L(`TWS.Craft.potionName.${C.potionColor(poolFor(actor, st).props, extraPotions())}`);
  const main = actor.items.get(st.m1.id);
  return main ? F("TWS.Craft.dishName", { name: main.name }) : "";
}

/** Is the choice possible with what the Champion has? */
function valid(actor, st) {
  const m1 = actor.items.get(st.m1.id);
  if (!m1 || st.m1.n < 1 || !C.canBeMain(m1, st.brew)) return false;
  if (st.brew && !actor.items.get(st.base)) return false;
  const ids = new Set([st.base, st.m1.id, st.m2.id, ...Object.keys(st.sides)].filter(Boolean));
  for (const id of ids) if (usedBy(st, id) > qty(actor.items.get(id))) return false;
  return sidesTotal(st) <= 5;
}

const stepper = (t, n, min, max, id = "") => `<span class="tws-step"><button type="button" data-cr="step" data-t="${t}" data-id="${esc(id)}" data-d="-1"${n <= min ? " disabled" : ""} aria-label="−">${I("fa-minus")}</button>`
  + `<b>${n}</b><button type="button" data-cr="step" data-t="${t}" data-id="${esc(id)}" data-d="1"${n >= max ? " disabled" : ""} aria-label="+">${I("fa-plus")}</button></span>`;
const tag = p => propertyTag(p);

function propsRow(item, slot, cur) {
  const list = propsOf(item);
  if (!list.length) return "";
  const inner = list.length === 1 ? tag(list[0])
    : `<span class="tws-seg">${list.map(p => `<button type="button" data-cr="prop" data-t="${slot}" data-v="${p}" aria-pressed="${p === cur}">${esc(propertyName(p))}</button>`).join("")}</span>`;
  return `<div class="tws-cr-props">${esc(L("TWS.Craft.countsAs"))} ${inner}</div>`;
}

function bodyHTML(actor, st) {
  const brew = st.brew, items = actor.items.filter(i => i.type === "ingredient" && qty(i) > 0).sort((a, b) => a.name.localeCompare(b.name));
  const mains = items.filter(i => C.canBeMain(i, brew));
  const optMain = (i, sel) => `<option value="${i.id}"${i.id === sel ? " selected" : ""}>${esc(i.name)} · ${esc(String(i.system.die).toUpperCase())} · ×${qty(i)}</option>`;
  const ab = abilityOf(brew);
  const v = num(actor.system.abilities?.[ab]?.value);
  const tabs = `<div class="tws-seg tws-cr-tabs"><button type="button" data-cr="tab" data-v="cook" aria-pressed="${!brew}">${I("fa-utensils")}${esc(L("TWS.Craft.cook"))} · ${esc(L("TWS.Ability.cha.abbr"))}</button>`
    + `<button type="button" data-cr="tab" data-v="brew" aria-pressed="${brew}">${I("fa-flask")}${esc(L("TWS.Craft.brew"))} · ${esc(L("TWS.Ability.kno.abbr"))}</button></div>`;
  let h = tabs + `<div class="tws-xp-what"><b>${esc(actor.name)}</b> <small>· ${esc(L(`TWS.Ability.${ab}.abbr`))} ${v}</small></div>`;
  if (!mains.length) return h + `<div class="tws-rs-hint">${esc(L(brew ? "TWS.Craft.noComponents" : "TWS.Craft.noIngredients"))}</div>`;
  if (brew) {
    const bases = items.filter(C.canBeBase);
    h += `<div class="tws-cr-h">${esc(L("TWS.Craft.base"))}<em>${esc(L("TWS.Craft.baseNote"))}</em></div>`
      + `<div class="tws-cr-row"><select data-cr="base">${bases.map(i => `<option value="${i.id}"${i.id === st.base ? " selected" : ""}>${esc(i.name)} · ×${qty(i)}</option>`).join("")}</select><span class="tws-cr-one">× 1</span></div>`;
  }
  const m1 = actor.items.get(st.m1.id);
  const max1 = Math.min(5, qty(m1) - usedBy(st, st.m1.id, "m1"));
  h += `<div class="tws-cr-h">${esc(L(brew ? "TWS.Craft.mainC" : "TWS.Craft.main"))}<em>${esc(L("TWS.Craft.upTo5"))}</em></div>`
    + `<div class="tws-cr-row"><select data-cr="m1">${mains.map(i => optMain(i, st.m1.id)).join("")}</select>${stepper("m1", st.m1.n, 1, max1)}${propsRow(m1, "m1", st.m1.prop)}</div>`;
  const m2 = actor.items.get(st.m2.id);
  const max2 = m2 ? Math.min(5, qty(m2) - usedBy(st, st.m2.id, "m2")) : 0;
  h += `<div class="tws-cr-h">${esc(L("TWS.Craft.main2"))}<em>${esc(L("TWS.Craft.upTo5"))}</em></div>`
    + `<div class="tws-cr-row"><select data-cr="m2"><option value="">${esc(L("TWS.Craft.none"))}</option>${mains.map(i => optMain(i, st.m2.id)).join("")}</select>`
    + `${m2 ? stepper("m2", st.m2.n, 1, max2) + propsRow(m2, "m2", st.m2.prop) : "<span></span>"}</div>`;
  const sides = items.filter(i => C.canBeSide(i, brew));
  const total = sidesTotal(st);
  h += `<div class="tws-cr-h">${esc(L(brew ? "TWS.Craft.sidesC" : "TWS.Craft.sides"))}<em>${total} / 5</em></div>`;
  h += sides.length ? `<div class="tws-cr-sides">${sides.map(i => {
    const n = st.sides[i.id] ?? 0;
    const max = Math.min(n + (5 - total), qty(i) - usedBy(st, i.id, `side:${i.id}`));
    return `<span class="tws-cr-side"><span title="${esc(i.name)}">${esc(i.name)} <small>${esc(F("TWS.Craft.of", { n: qty(i) }))}</small></span>${stepper("side", n, 0, max, i.id)}</span>`;
  }).join("")}</div>` : `<div class="tws-rs-hint">${esc(L("TWS.Craft.noSides"))}</div>`;
  const pool = poolFor(actor, st);
  h += `<div class="tws-cr-pool"><span>${esc(L("TWS.Craft.pool"))}</span><b>${esc(pool.formula)}</b>${pool.props.map(tag).join("")}</div>`;
  h += `<label class="tws-cr-name">${esc(L("TWS.Craft.name"))}<input type="text" data-cr="name" value="${esc(st.named ? st.name : defaultName(actor, st))}"></label>`;
  return h;
}

/** The Craft pop-up: the choice, or null. */
async function askCraft(actor, event) {
  let st = freshState(actor, false);
  const draw = (pop, refresh) => {
    const box = pop.querySelector("[data-cr-body]");
    box.innerHTML = bodyHTML(actor, st);
    refresh?.();
    // keep it on screen when it grows
    const r = pop.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 8) pop.style.top = `${Math.max(8, window.innerHeight - r.height - 8)}px`;
  };
  return popup({
    title: L("TWS.Craft.title"), icon: "fa-mortar-pestle", event, cls: "tws-craft",
    body: `<div data-cr-body>${bodyHTML(actor, st)}</div>`,
    go: pop => {
      const i = pop.querySelector('[data-xp="go"] i');
      if (i) i.className = `fa-solid ${st.brew ? "fa-flask" : "fa-utensils"}`;
      return `${L(st.brew ? "TWS.Craft.brew" : "TWS.Craft.cook")} · ${L(`TWS.Ability.${abilityOf(st.brew)}.abbr`)}`;
    },
    ok: () => valid(actor, st),
    wire: (pop, refresh) => {
      pop.addEventListener("click", ev => {
        const b = ev.target.closest("[data-cr]");
        if (!b || b.tagName !== "BUTTON") return;
        const t = b.dataset.t;
        if (b.dataset.cr === "tab") st = freshState(actor, b.dataset.v === "brew");
        else if (b.dataset.cr === "prop") st[t].prop = b.dataset.v;
        else if (b.dataset.cr === "step") {
          const d = Number(b.dataset.d) || 0;
          if (t === "side") { const id = b.dataset.id; st.sides[id] = Math.max(0, (st.sides[id] ?? 0) + d); if (!st.sides[id]) delete st.sides[id]; }
          else st[t].n = Math.max(1, st[t].n + d);
        }
        draw(pop, refresh);
      });
      pop.addEventListener("change", ev => {
        const s = ev.target.closest("select[data-cr]");
        if (!s) return;
        const k = s.dataset.cr;
        if (k === "base") st.base = s.value;
        else {
          const item = actor.items.get(s.value);
          st[k] = { id: item?.id ?? "", n: item ? 1 : 0, prop: propsOf(item)[0] ?? "" };
        }
        draw(pop, refresh);
      });
      pop.addEventListener("input", ev => { if (ev.target.matches('input[data-cr="name"]')) { st.name = ev.target.value; st.named = true; } });
    },
    read: pop => ({ ...foundry.utils.deepClone(st), name: (pop.querySelector('input[data-cr="name"]')?.value ?? "").trim() || defaultName(actor, st) })
  });
}

/* ---------------------------------------- the roll */

/** Use up the chosen units; returns the "used" text. */
async function useUp(actor, st) {
  const take = new Map();
  const add = (id, n) => { if (id && n > 0) take.set(id, (take.get(id) ?? 0) + n); };
  if (st.brew) add(st.base, 1);
  add(st.m1.id, st.m1.n); add(st.m2.id, st.m2.n);
  for (const [id, n] of Object.entries(st.sides)) add(id, n);
  const base = st.brew ? actor.items.get(st.base)?.name : "";
  const list = [];
  for (const [id, n] of take) {
    const item = actor.items.get(id);
    if (!item) continue;
    const baseN = st.brew && id === st.base ? 1 : 0;
    if (n - baseN > 0) list.push({ name: item.name, n: n - baseN });
    const left = qty(item) - n;
    if (left > 0) await item.update({ "system.quantity": left }); else await item.delete();
  }
  const text = C.usedText(list);
  return base ? [F("TWS.Craft.baseOf", { name: base }), text].filter(Boolean).join(", ") : text;
}

/** Make the item: n portions or potions. */
async function makeItem(actor, { name, brew, props, lines, texts, slop = false }) {
  const n = (await new Roll("1d4").evaluate()).total;
  const img = slop ? C.SLOP_IMG : brew ? C.POTION_IMG(C.potionColor(props, extraPotions())) : C.FOOD_IMG;
  await actor.createEmbeddedDocuments("Item", [{ name, type: "consumable", img,
    system: { category: brew ? "potion" : "food", quantity: n, fx: lines, description: texts.map(t => `<p>${esc(t)}</p>`).join("") } }]);
  return { n, name };
}

/** Cook or brew (sheet Craft button). */
export async function craft(actor, { event = null } = {}) {
  if (!actor?.isOwner || !["champion", "npc"].includes(actor.type)) return null;
  const st = await askCraft(actor, event);
  if (!st || !valid(actor, st)) return null;
  const brew = st.brew, ab = abilityOf(brew);
  const pool = poolFor(actor, st);
  const msg = await rollFor(actor, { kind: "check", action: "check", ability: ab, title: brew ? "TWS.Craft.brew" : "TWS.Craft.cook",
    sub: ["TWS.Card.check", `TWS.Ability.${ab}.abbr`], icon: brew ? "fa-flask" : "fa-utensils", extra: { craft: { brew } } });
  if (!msg) return null;
  const after = C.afterCheck(pool, msg.system.outcome, { brew });
  const out = { brew, pool: pool.formula, props: pool.props, result: after.result, removed: after.removed, bonus: after.bonus, after: after.formula,
    halved: msg.system.outcome === "failure" };
  out.used = await useUp(actor, st);
  if (after.result === "ok") {
    const roll = await new Roll(after.formula.toLowerCase()).evaluate();
    out.dice = roll.dice.flatMap(d => d.results.map(r => r.result));
    out.total = roll.total;
    out.value = C.lookupValue(roll.total, pool.props);
    const rows = [];
    for (const p of pool.props) {
      const table = await T.tableFor(p);
      const row = table ? C.rowFor(T.rowsOf(table), out.value) : null;
      if (row) rows.push({ prop: p, text: row.text, fx: row.fx });
      else out.noTable = true;
    }
    out.fx = rows.map(r => ({ prop: r.prop, text: r.text }));
    out.made = await makeItem(actor, { name: st.name, brew, props: pool.props, lines: C.madeLines(rows), texts: rows.map(r => r.text) });
  } else if (after.result === "slop") {
    out.fx = [{ text: L("TWS.Craft.slopFx") }];
    out.made = await makeItem(actor, { name: L("TWS.Craft.slop"), brew: false, props: [], slop: true,
      lines: [{ when: "used", kind: "heal", who: "self", amount: "1" }], texts: [L("TWS.Craft.slopFx")] });
  } else if (after.result === "mishap") {
    const table = await T.tableFor("mishap");
    if (table) {
      const { n, row } = await T.drawRow(table);
      out.mishap = { d: n, die: String(table.formula || "1d12").replace(/^1/, "").toUpperCase(), text: row?.text ?? "" };
      out.mishapRows = (await applyUseLines(actor, (row?.fx ?? []).map(l => ({ ...l, when: "used", who: "self" })), { name: L("TWS.Craft.mishap"), img: "", food: false })) ?? [];
    } else out.noTable = true;
  }
  await msg.update({ "system.extra.craft": out });
  return msg;
}
