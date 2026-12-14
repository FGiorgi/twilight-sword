/**
 * Foraging (core p. 77–79; approved mock-up mockups/forage-craft.html v3, 2026-12-14). Opened from the Champion sheet
 * (Forage) or from the Short Rest pop-up (Forage instead, which uses up the Short Rest). One check with the kind's
 * ability; on a success the table and the amount are rolled at once and the items go to the forager's inventory
 * (a critical success rolls the table twice); a critical failure means trouble. Where you are is the GM's call.
 */
import * as C from "./craft-math.mjs";
import * as T from "./tables.mjs";
import { popup } from "../party/party.mjs";
import { rollFor } from "../dice/roll.mjs";
import { SYSTEM_ID } from "../config.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const abbr = k => L(`TWS.Ability.${k}.abbr`);
const plain = actor => actor.items.contents.map(i => ({ type: i.type, name: i.name, key: i.getFlag(SYSTEM_ID, "key") }));

/** The Forage pop-up: the kind, or null. */
async function askKind(actor, event) {
  const where = await T.whereLines();
  const rod = C.hasRod(plain(actor));
  const first = "fruit";
  const opt = kind => {
    const f = C.FORAGE[kind];
    const off = f.rod && !rod;
    return `<label class="tws-rs-opt tws-fg-opt${off ? " tws-off" : ""}"><input type="radio" name="tws-fg" value="${kind}" ${kind === first ? "checked" : ""} ${off ? "disabled" : ""}>`
      + `<span>${I(f.icon)}${esc(L(`TWS.Forage.k.${kind}`))}<small>${esc(abbr(f.ability))} · ${esc(f.amount.toUpperCase())}</small></span>`
      + (where[kind] ? `<span class="tws-fg-where">${esc(where[kind])}</span>` : "")
      + (off ? `<span class="tws-fg-need">${esc(L("TWS.Forage.needRod"))}</span>` : "") + `</label>`;
  };
  const body = `<div class="tws-xp-what"><b>${esc(actor.name)}</b></div><div class="tws-rs-opts">${C.FORAGE_KEYS.map(opt).join("")}</div>`;
  const kindOf = pop => pop.querySelector('input[name="tws-fg"]:checked')?.value ?? "";
  return popup({
    title: L("TWS.Forage.title"), icon: "fa-seedling", event, body, cls: "tws-forage",
    go: pop => {
      for (const o of pop.querySelectorAll(".tws-fg-opt")) o.classList.toggle("tws-on", !!o.querySelector("input")?.checked);
      const k = kindOf(pop);
      return k ? `${L("TWS.Forage.title")} · ${abbr(C.FORAGE[k].ability)}` : L("TWS.Forage.title");
    },
    ok: pop => !!kindOf(pop),
    read: pop => kindOf(pop)
  });
}

/** Roll the table once and add what it gives: { d, n, name, formula } (name "" = nothing to add). */
async function findOnce(actor, kind, table) {
  const f = C.FORAGE[kind];
  const { n: d, row } = await T.drawRow(table);
  const key = row?.items?.[f.pick ?? 0] ?? row?.items?.[0] ?? "";
  const amount = (await new Roll(f.amount).evaluate()).total;
  const data = key ? await T.ingredientData(key) : null;
  if (!data) return { d, n: amount, name: String(row?.text ?? "").split(":")[0].trim(), formula: f.amount.toUpperCase(), missing: true };
  const name = await T.addStack(actor, data, amount);
  return { d, n: amount, name, formula: f.amount.toUpperCase() };
}

/**
 * Forage for an actor (owner's screen). Returns true when the roll was made (a Short Rest is then used up).
 * @param {Actor} actor
 * @param {{event?:Event}} [o]
 */
export async function forage(actor, { event = null } = {}) {
  if (!actor?.isOwner || !["champion", "npc"].includes(actor.type)) return false;
  const kind = await askKind(actor, event);
  if (!kind) return false;
  const f = C.FORAGE[kind];
  const msg = await rollFor(actor, { kind: "check", action: "check", ability: f.ability, title: "TWS.Forage.title",
    sub: ["TWS.Card.check", `TWS.Ability.${f.ability}.abbr`, `TWS.Forage.k.${kind}`], icon: "fa-seedling", extra: { forage: { kind } } });
  if (!msg) return false;
  const outcome = msg.system.outcome;
  const out = { kind, found: [] };
  if (outcome === "fumble") out.trouble = true;
  else if (outcome === "success" || outcome === "critical") {
    const table = await T.findTable(f.table);
    if (!table) out.noTable = true;
    else for (let i = 0; i < (outcome === "critical" ? 2 : 1); i++) out.found.push(await findOnce(actor, kind, table));
  }
  await msg.update({ "system.extra.forage": out });
  return true;
}
