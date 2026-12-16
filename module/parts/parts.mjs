/**
 * Monster parts after a fight (core p. 165; approved mock-up mockups/monster-parts.html v6, 2026-12-16).
 *
 * When the GM ends a combat with defeated Monsters, a "Monster parts" card is posted: which Monsters and how many
 * (the GM also sees Threat, die and amount, and the loot to drag onto a sheet). World setting `partsMode`:
 *  - book: the card is for everyone; Gather parts rolls Perception for the clicking player's Champion (the GM picks one).
 *    Only the first click counts.
 *  - homebrew: the card is GM only; the GM's button opens the roles pop-up for the GM and every player with a Champion
 *    in the fight (Sit out / Gather / Help +1 / Help find better); the gatherer or the GM clicks Accept and roll.
 * The roll and the items are handled by the active GM (one place decides who was first; no permission trouble).
 */
import * as P from "./parts-math.mjs";
import * as C from "../craft/craft-math.mjs";
import * as T from "../craft/tables.mjs";
import { popup } from "../party/party.mjs";
import { rollFor } from "../dice/roll.mjs";
import { onGM, onUser, asGM, toUser } from "../socket.mjs";
import { SYSTEM_ID } from "../config.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
export const partsMode = () => { try { return game.settings.get(SYSTEM_ID, "partsMode") === "homebrew" ? "homebrew" : "book"; } catch { return "book"; } };

/* ------------------------------------------------------------ the fight's defeated Monsters and Champions */

const baseOf = a => (a?.isToken ? a.token?.baseActor : a) ?? a;

/** One entry per defeated Monster token (a Monster with Threat 2+ has one combatant per turn). */
function defeatedOf(combat) {
  const byToken = new Map();
  for (const c of combat?.combatants ?? []) {
    const a = c.actor;
    if (a?.type !== "monster") continue;
    const k = c.tokenId ? `t:${c.sceneId ?? ""}.${c.tokenId}` : `c:${c.id}`;
    const prev = byToken.get(k);
    const down = !!c.defeated || (Number(a.system?.hearts?.value) || 0) <= 0;
    if (prev) prev.down ||= down;
    else byToken.set(k, { actor: a, down });
  }
  return [...byToken.values()].filter(e => e.down).map(({ actor }) => {
    const base = baseOf(actor);
    const f = k => actor.getFlag(SYSTEM_ID, k) ?? base?.getFlag?.(SYSTEM_ID, k);
    return { key: f("key") ?? base?.name ?? actor.name, name: base?.name ?? actor.name, threat: Number(actor.system?.threat) || 0,
      noParts: !!f("noParts"), loot: f("loot") ?? [] };
  });
}

function championsOf(combat) {
  const out = [];
  for (const c of combat?.combatants ?? []) {
    const a = baseOf(c.actor);
    if (a?.type === "champion" && !out.includes(a.uuid)) out.push(a.uuid);
  }
  return out;
}

/** Loot refs → chips: { kind: "item", uuid, name, img, n } or { kind: "table", key, name }. */
export async function lootChips(loot) {
  const out = [];
  for (const l of loot ?? []) {
    try {
      if (l.uuid) {
        const d = await fromUuid(l.uuid);
        if (d) out.push(d.documentName === "RollTable" ? { kind: "table", key: l.uuid, name: d.name } : { kind: "item", uuid: d.uuid, name: d.name, img: d.img ?? "", n: l.n ?? "", ic: d.type === "weapon" ? "fa-khanda" : "fa-sack" });
      } else if (l.table) {
        const t = await T.findTable(l.table);
        out.push({ kind: "table", key: l.table, name: t?.name ?? l.table });
      } else if (l.key) {
        const r = await T.itemRef(l.pack ?? "gear", l.key);
        out.push({ kind: "item", uuid: r?.uuid ?? "", name: r?.name ?? l.key, img: r?.img ?? "", n: l.n ?? "",
          ic: l.n ? "fa-bullseye" : (l.pack ?? "gear") === "weapons" ? "fa-khanda" : "fa-sack" });
      }
    } catch (err) { console.warn("twilight-sword | loot", err); }
  }
  return out;
}

async function postCard(combat) {
  const groups = P.groupsOf(defeatedOf(combat));
  if (!groups.length) return;
  for (const g of groups) g.loot = await lootChips(g.loot);
  const mode = partsMode();
  const gmIds = game.users.filter(u => u.isGM).map(u => u.id);
  await ChatMessage.create({
    type: "roll", speaker: { alias: game.user.name }, ...(mode === "homebrew" ? { whisper: gmIds } : {}),
    system: { kind: "parts", extra: { title: "TWS.Parts.title", icon: "fa-bone", sub: mode === "homebrew" ? ["TWS.Parts.after", "TWS.Parts.gmOnly"] : ["TWS.Parts.after"],
      parts: { mode, groups, champs: championsOf(combat), done: null } } }
  });
}

/* ------------------------------------------------------------ the card, per viewer */

/** Champions this user may gather with, from the fight's list (any owned Champion when the fight had none). */
function myChampions(champs) {
  const listed = (champs ?? []).map(u => { try { return fromUuidSync(u); } catch { return null; } }).filter(a => a?.type === "champion");
  const pool = listed.length ? listed : game.actors.filter(a => a.type === "champion" && (game.user.isGM ? a.hasPlayerOwner : true));
  return game.user.isGM ? pool : pool.filter(a => a.isOwner);
}

/** { gm, can } for the card: GM details and loot; may this viewer press Gather parts. */
export function partsViewer(message) {
  try {
    const p = message?.system?.extra?.parts;
    if (!p) return { gm: false, can: false };
    const gm = game.user.isGM;
    const can = !p.done && (gm || (p.mode !== "homebrew" && myChampions(p.champs).length > 0));
    return { gm, can };
  } catch { return { gm: false, can: false }; }
}

const PENDING = { uuid: "", formula: "" };
/** A loot chip dropped on a Champion sheet: the quantity it carries (1D8 arrows, rolled now), once; 0 for none. */
export async function takeLootQty(uuid) {
  if (!PENDING.uuid || PENDING.uuid !== uuid) return 0;
  const f = PENDING.formula; PENDING.uuid = ""; PENDING.formula = "";
  try { return (await new Roll(f).evaluate()).total; } catch { return 0; }
}

/** Wire the card's buttons and chips (called from the chat render hook). */
export function wirePartsCard(message, html) {
  html.querySelector("[data-tws-parts]")?.addEventListener("click", async ev => {
    ev.preventDefault();
    const btn = ev.currentTarget;
    btn.disabled = true;
    try { await startGather(message, ev); }
    catch (err) { console.error("twilight-sword | monster parts", err); }
    finally { btn.disabled = false; }
  });
  for (const chip of html.querySelectorAll("[data-tws-loot]")) {
    chip.addEventListener("dragstart", ev => {
      const uuid = chip.dataset.uuid;
      PENDING.uuid = chip.dataset.n ? uuid : ""; PENDING.formula = chip.dataset.n ?? "";
      ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid }));
    });
  }
  for (const b of html.querySelectorAll("[data-tws-chest]")) b.addEventListener("click", async ev => {
    ev.preventDefault();
    try { const t = await T.findTable(b.dataset.twsChest); if (t) await t.draw(); else ui.notifications.warn("TWS.Forage.noTable", { localize: true }); }
    catch (err) { console.error("twilight-sword | chest", err); }
  });
}

/* ------------------------------------------------------------ book: who gathers */

async function pickChampion(list, event) {
  if (list.length === 1) return list[0];
  const opt = (a, i) => `<label class="tws-rs-opt${i ? "" : " tws-on"}"><input type="radio" name="tws-mp" value="${esc(a.uuid)}" ${i ? "" : "checked"}>`
    + `<span>${I("fa-user")}${esc(a.name)}</span><small class="tws-mp-per">${esc(L("TWS.Ability.per.abbr"))} ${esc(a.system.abilities?.per?.value ?? "")}</small></label>`;
  const uuid = await popup({
    title: L("TWS.Parts.gather"), icon: "fa-bone", ribIcon: false, event, cls: "tws-mp-pick",
    body: `<div class="tws-xp-what"><b>${esc(L("TWS.Parts.who"))}</b></div><div class="tws-rs-opts">${list.map(opt).join("")}</div>`,
    go: pop => {
      for (const o of pop.querySelectorAll(".tws-rs-opt")) o.classList.toggle("tws-on", !!o.querySelector("input")?.checked);
      return `${L("TWS.Parts.gather")} · ${L("TWS.Ability.per.abbr")}`;
    },
    read: pop => pop.querySelector('input[name="tws-mp"]:checked')?.value ?? ""
  });
  return uuid ? list.find(a => a.uuid === uuid) ?? null : null;
}

async function startGather(message, event) {
  const p = message.system.extra.parts;
  if (p.done) return;
  if (p.mode === "homebrew") {
    if (game.user.isGM) return openRolesAsGM(message);
    return;
  }
  const list = myChampions(p.champs);
  if (!list.length) return;
  const actor = await pickChampion(list, event);
  if (!actor) return;
  await asGM("partsClaim", { messageId: message.id, uuid: actor.uuid });
}

/* ------------------------------------------------------------ the roll (active GM) */

const BUSY = new Set();

/** Roll for the gatherer and give the parts. roles (homebrew): { uuid: role }. */
async function gather(message, uuid, roles = null) {
  if (BUSY.has(message.id)) return;
  BUSY.add(message.id);
  try {
    const p = message.system.extra.parts;
    if (p.done) return;
    const actor = await fromUuid(uuid);
    if (actor?.type !== "champion") return;
    const names = list => list.map(u => { try { return fromUuidSync(u)?.name; } catch { return null; } }).filter(Boolean);
    const sum = roles ? P.rolesSummary(p.champs, roles) : null;
    await message.update({ "system.extra.parts.done": { name: actor.name, uuid } });
    // the label stays a key: each viewer reads it in their own language (who helped is on the result line)
    const mods = sum?.bonus ? [{ label: "TWS.Parts.r.h1", value: sum.bonus }] : [];
    const msg = await rollFor(actor, { kind: "check", action: "check", ability: "per", title: "TWS.Parts.gather",
      sub: ["TWS.Card.check", "TWS.Ability.per.abbr", "TWS.Parts.title"], icon: "fa-bone", mods, extra: { gather: { pending: true } } });
    if (!msg) return;
    const outcome = msg.system.outcome;
    const out = { pending: false, found: [] };
    if (sum) out.team = { h1: names(sum.h1), hb: names(sum.hb), sit: names(sum.sit) };
    if (outcome === "fumble") {
      out.trouble = true;
      if (sum) out.inTrouble = names([sum.gat, ...sum.h1, ...sum.hb].filter(Boolean));
    } else if (outcome === "success" || outcome === "critical") {
      const table = await T.findTable("Monster Parts");
      if (!table) out.noTable = true;
      else {
        const rows = T.rowsOf(table);
        const better = sum ? sum.hb.length : 0;
        const finds = [];
        for (const step of P.plan(p.groups, { crit: outcome === "critical", better })) {
          const g = p.groups[step.gi];
          const d = (await new Roll(`1d${step.die}`).evaluate()).total;
          const v = P.tableValue(d, step.bonus);
          const row = C.rowFor(rows, v);
          const n = (await new Roll(step.amount).evaluate()).total;
          const key = row?.items?.[0] ?? "";
          const data = key ? await T.ingredientData(key) : null;
          const name = data ? await T.addStack(actor, data, n) : String(row?.text ?? "").split(":")[0].trim();
          finds.push({ name, n, d, die: step.die, bonus: step.bonus, v, kind: g.name, amount: step.amount.toUpperCase(), missing: !data });
        }
        out.found = P.mergeFinds(finds);
      }
    }
    await msg.update({ "system.extra.gather": out });
  } finally { BUSY.delete(message.id); }
}

onGM("partsClaim", async ({ messageId, uuid }, userId) => {
  const message = game.messages.get(messageId);
  const p = message?.system?.extra?.parts;
  if (!p || p.done) return;
  const actor = await fromUuid(uuid);
  const user = game.users.get(userId);
  if (!actor || !user || !(user.isGM || actor.testUserPermission(user, "OWNER"))) return;
  await gather(message, uuid);
});

/* ------------------------------------------------------------ homebrew: the roles pop-up */

/** Open roles pop-ups on this client: messageId → { state, pop, refresh, finish }. */
const OPEN = new Map();
/** GM side: messageId → state { messageId, champs, roles, sub }. */
const STATES = new Map();

function participants(state) {
  const users = new Set();
  for (const u of state.champs) {
    let a = null;
    try { a = fromUuidSync(u); } catch { a = null; }
    for (const user of game.users) if (user.active && !user.isGM && a?.testUserPermission(user, "OWNER")) users.add(user.id);
  }
  return [...users];
}

function broadcast(state, type) {
  for (const id of participants(state)) toUser(id, type, type === "partsClose" ? { messageId: state.messageId } : state);
}

async function openRolesAsGM(message) {
  const p = message.system.extra.parts;
  if (p.done) return;
  const champs = p.champs?.length ? p.champs : game.actors.filter(a => a.type === "champion" && a.hasPlayerOwner).map(a => a.uuid);
  if (!champs.length) return ui.notifications.warn("TWS.Parts.noChamps", { localize: true });
  const state = STATES.get(message.id) ?? { messageId: message.id, champs, roles: {}, sub: p.groups.map(g => `${g.n}× ${g.name}`).join(" · ") };
  STATES.set(message.id, state);
  broadcast(state, "partsOpen");
  return openRoles(state);
}

const FOCUS = new Map();
/** Centre each portrait tile on the figure (transparent pictures): measured once per picture. */
async function centreTiles(pop) {
  for (const img of pop.querySelectorAll(".tws-mp-por > img")) {
    // a missing picture: the default figure
    const fallback = () => { if (!img.src.endsWith("mystery-man.svg")) img.src = "icons/svg/mystery-man.svg"; };
    if (img.complete && !img.naturalWidth) fallback();
    else img.addEventListener("error", fallback, { once: true });
    try {
      let f = FOCUS.get(img.src);
      if (f === undefined) {
        const pic = new Image(); pic.crossOrigin = "anonymous"; pic.src = img.src; await pic.decode();
        const w = 120, h = Math.max(1, Math.round(w * pic.naturalHeight / pic.naturalWidth));
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(pic, 0, 0, w, h);
        const d = x.getImageData(0, 0, w, h).data, cols = new Array(w).fill(0);
        let clear = 0;
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) { if (d[(yy * w + xx) * 4 + 3] > 10) cols[xx]++; else clear++; }
        f = clear > w * h * 0.05 ? P.figureCentre(cols) : 0.5;     // no transparent background: keep the middle
        FOCUS.set(img.src, f);
      }
      if (!img.complete) await img.decode();
      const W = img.naturalWidth * img.offsetHeight / Math.max(1, img.naturalHeight);
      img.style.objectPosition = `${(P.focusPosition(f, W, img.offsetWidth) * 100).toFixed(1)}% top`;
    } catch { /* a picture from another host (no pixels to read): stays centred */ }
  }
}

function rolesBody(state) {
  const sum = P.rolesSummary(state.champs, state.roles);
  const actors = state.champs.map(u => { try { return fromUuidSync(u); } catch { return null; } }).filter(Boolean);
  const name = u => actors.find(a => a.uuid === u)?.name ?? "";
  const col = a => {
    const r = state.roles[a.uuid] ?? "sit";
    const cls = r === "gat" ? " is-gather" : r === "sit" ? " is-out" : "";
    const mine = game.user.isGM || a.isOwner;
    const b = k => `<button type="button" data-mp-role="${k}" data-uuid="${esc(a.uuid)}" aria-pressed="${r === k}"${mine ? "" : " disabled"}>${esc(L(`TWS.Parts.r.${k}`))}</button>`;
    return `<div class="tws-mp-ch${cls}"><span class="tws-mp-por"><img src="${esc(a.img || "icons/svg/mystery-man.svg")}" alt=""></span>`
      + `<span class="tws-mp-name" data-tooltip="${esc(a.name)}">${esc(a.name)}</span><div class="tws-mp-roles">${P.ROLES.map(b).join("")}</div>`
      + (!game.user.isGM && a.isOwner ? `<span class="tws-mp-mine">${esc(L("TWS.Parts.mine"))}</span>` : "") + `</div>`;
  };
  const gatA = actors.find(a => a.uuid === sum.gat);
  const per = Number(gatA?.system.abilities?.per?.value) || 0;
  const h1 = sum.h1.map(name).slice(0, P.MAX_HELP).join(", ");
  const roll = gatA ? F("TWS.Parts.rollSum", { abbr: L("TWS.Ability.per.abbr"), per, bonus: sum.bonus ? ` + ${sum.bonus} <small>(${esc(h1)})</small>` : "", t: `<b>${per + sum.bonus}</b>` }) : "—";
  const better = sum.hb.length ? F("TWS.Parts.betterSum", { names: `<b>${esc(sum.hb.map(name).join(", "))}</b>`, n: sum.hb.length }) : esc(L("TWS.Parts.nobody"));
  return `<div class="tws-mp-sub">${esc(state.sub)}</div><div class="tws-mp-row">${actors.map(col).join("")}</div>`
    + `<div class="tws-mp-sum"><span>${esc(L("TWS.Parts.s.gat"))}</span><span>${gatA ? `<b>${esc(gatA.name)}</b>` : `<i>${esc(L("TWS.Parts.needGat"))}</i>`}</span>`
    + `<span>${esc(L("TWS.Parts.s.roll"))}</span><span>${roll}</span>`
    + `<span>${esc(L("TWS.Parts.s.better"))}</span><span>${better}</span>`
    + `<span>${esc(L("TWS.Parts.s.sit"))}</span><span>${sum.sit.length ? esc(sum.sit.map(name).join(", ")) : esc(L("TWS.Parts.nobody"))}</span></div>`;
}

function canAccept(state) {
  const sum = P.rolesSummary(state.champs, state.roles);
  if (!sum.ready) return false;
  if (game.user.isGM) return true;
  try { return !!fromUuidSync(sum.gat)?.isOwner; } catch { return false; }
}

function redraw(state) {
  const o = OPEN.get(state.messageId);
  if (!o) return;
  o.state = state;
  const body = o.pop.querySelector("[data-mp-body]");
  if (body) body.innerHTML = rolesBody(state);
  o.refresh();
  centreTiles(o.pop);
}

async function openRoles(state) {
  if (OPEN.has(state.messageId)) return redraw(state);
  const entry = { state, pop: null, refresh: () => {} };
  OPEN.set(state.messageId, entry);
  const go = await popup({
    title: L("TWS.Parts.gather"), icon: "fa-dice-d20", ribIcon: false, cls: "tws-mp-pop", outside: false,
    body: `<div data-mp-body>${rolesBody(state)}</div>`,
    go: () => L("TWS.Parts.accept"),
    ok: () => canAccept(entry.state),
    read: () => true,
    wire: (pop, refresh) => {
      entry.pop = pop; entry.refresh = refresh;
      pop.addEventListener("click", ev => {
        const b = ev.target.closest("[data-mp-role]");
        if (!b || b.disabled) return;
        const payload = { messageId: state.messageId, uuid: b.dataset.uuid, role: b.dataset.mpRole };
        if (game.user.isGM) setRoleAsGM(payload, game.user.id);
        else asGM("partsRole", payload);
      });
      centreTiles(pop);
    }
  });
  OPEN.delete(state.messageId);
  if (go) {
    if (game.user.isGM) await acceptAsGM({ messageId: state.messageId }, game.user.id);
    else await asGM("partsGo", { messageId: state.messageId });
  } else if (game.user.isGM) {
    const s = STATES.get(state.messageId);
    if (s) { broadcast(s, "partsClose"); STATES.delete(state.messageId); }
  }
}

function setRoleAsGM({ messageId, uuid, role }, userId) {
  const state = STATES.get(messageId);
  if (!state || !state.champs.includes(uuid)) return;
  let a = null;
  try { a = fromUuidSync(uuid); } catch { a = null; }
  const user = game.users.get(userId);
  if (!a || !user || !(user.isGM || a.testUserPermission(user, "OWNER"))) return;
  state.roles = P.setRole(state.roles, uuid, role);
  broadcast(state, "partsState");
  redraw(state);
}

async function acceptAsGM({ messageId }, userId) {
  const state = STATES.get(messageId);
  const message = game.messages.get(messageId);
  if (!state || !message) return;
  const sum = P.rolesSummary(state.champs, state.roles);
  if (!sum.ready) return;
  let gat = null;
  try { gat = fromUuidSync(sum.gat); } catch { gat = null; }
  const user = game.users.get(userId);
  if (!user || !(user.isGM || gat?.testUserPermission(user, "OWNER"))) return;
  STATES.delete(messageId);
  broadcast(state, "partsClose");
  OPEN.get(messageId)?.pop?.querySelector('[data-xp="cancel"]')?.click();   // the GM's own pop-up, if a player accepted
  await gather(message, sum.gat, state.roles);
}

onGM("partsRole", (payload, userId) => setRoleAsGM(payload, userId));
onGM("partsGo", (payload, userId) => acceptAsGM(payload, userId));
onUser("partsOpen", state => { openRoles(state); });
onUser("partsState", state => { redraw(state); });
onUser("partsClose", ({ messageId }) => { OPEN.get(messageId)?.pop?.querySelector('[data-xp="cancel"]')?.click(); });

/* ------------------------------------------------------------ hooks */

export function registerParts() {
  Hooks.on("deleteCombat", combat => {
    try {
      if (!game.user.isActiveGM) return;
      postCard(combat).catch(err => console.error("twilight-sword | monster parts card", err));
    } catch (err) { console.error("twilight-sword | monster parts card", err); }
  });
}
