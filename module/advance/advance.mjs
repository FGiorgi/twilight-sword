/**
 * Advancement (core p. 21; approved mock-up advance v1, 2026-12-14).
 * Every 4 HOPE a Champion takes one more feat from their Way(s), or follows a second Way (once) and takes a feat from it.
 * The owner (or the GM) opens the pop-up from the sheet's Advance! tag. Deleting a feat taken this way gives the Advancement back.
 */
import { SYSTEM_ID, TWS } from "../config.mjs";
import { byMe } from "../socket.mjs";
import { popup } from "../party/party.mjs";
import { cardHTML } from "../dice/card.mjs";
import { DEFAULT_IMGS } from "../sheets/item-view.mjs";
import * as A from "./advance-math.mjs";
import { packInLang } from "../content-lang.mjs";

const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const L = k => game.i18n.localize(k);
const F = (k, d) => game.i18n.format(k, d);
const I = c => `<i class="fa-solid ${c}" inert></i>`;
const wayName = w => (TWS.WAYS[w] ? L(TWS.WAYS[w]) : "");
const plain = html => { const d = document.createElement("div"); d.innerHTML = String(html ?? ""); return (d.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160); };
const pic = img => (img && !DEFAULT_IMGS.has(img) ? `<img src="${esc(img)}" alt="">` : I("fa-medal"));

const featRow = i => ({ uuid: i.uuid, name: i.name, img: i.img, way: i.system?.way ?? "", mode: i.system?.mode ?? "passive", desc: plain(i.system?.description),
  source: i.system?.source ?? "way", kin: i.system?.kin ?? "", onePerParty: !!i.system?.onePerParty, homebrew: !!i.system?.homebrew });

/** Feats in the world, then in every Item compendium this user can see (also the Champion creator's lists). */
export async function allFeats() {
  const out = game.items.filter(i => i.type === "feat").map(featRow);
  for (const pack of game.packs) {
    if (pack.documentName !== "Item" || !pack.visible || !packInLang(pack)) continue;
    try {
      const idx = await pack.getIndex({ fields: ["system.way", "system.mode", "system.description", "system.source", "system.kin", "system.onePerParty", "system.homebrew"] });
      for (const e of idx) if (e.type === "feat") out.push(featRow(e));
    } catch (err) { console.warn("twilight-sword | Advancement: could not read", pack.collection, err); }
  }
  return out;
}

function askAdvance(actor, event, feats) {
  const sys = actor.system, ways = sys.ways ?? {};
  const owned = actor.items.filter(i => i.type === "feat").map(i => i.name);
  const newOk = A.canNewWay(ways);
  const others = Object.keys(TWS.WAYS).filter(w => w !== ways.primary);
  const st = { mode: "own", newWay: others[0], chip: "all", dropped: null, pick: "" };

  const opt = (v, html) => `<label class="tws-rs-opt"><input type="radio" name="tws-adv-o" value="${v}"${v === st.mode ? " checked" : ""}><span>${html}</span></label>`;
  const top = newOk
    ? `<div class="tws-rs-opts">${opt("own", esc(F("TWS.Adv.fromWay", { way: wayName(ways.primary) })))}${opt("new", esc(L("TWS.Adv.newWay")))}`
      + `<label class="tws-adv-way" data-adv-way hidden>${esc(L("TWS.Sheet.way"))}<select data-adv-newway>${others.map(w => `<option value="${w}">${esc(wayName(w))}</option>`).join("")}</select></label></div>`
    : `<div class="tws-adv-chips">${["all", ...A.waysOf(ways)].map(c => `<button type="button" class="tws-adv-chip" data-adv-chip="${c}" aria-pressed="${c === "all"}">${esc(c === "all" ? L("TWS.Adv.all") : wayName(c))}</button>`).join("")}</div>`;
  const body = `<div class="tws-xp-what">${F("TWS.Adv.ready", { name: `<b>${esc(actor.name)}</b>`, hope: esc(sys.hope?.value ?? 0), n: esc(sys.advancement?.pending ?? 0) })}</div>`
    + top + `<div class="tws-adv-list" data-adv-list></div><div class="tws-adv-drop" data-adv-drop>${I("fa-arrow-down")} ${esc(L("TWS.Adv.drop"))}</div>`;

  const waysNow = () => (st.mode === "new" ? [st.newWay] : st.chip === "all" ? A.waysOf(ways) : [st.chip]);
  const drawList = pop => {
    const list = A.featChoices(feats, waysNow(), owned);
    if (st.dropped && !list.some(f => f.uuid === st.dropped.uuid)) list.unshift(st.dropped);
    if (!list.some(f => f.uuid === st.pick && !f.taken)) st.pick = "";
    const box = pop.querySelector("[data-adv-list]");
    box.innerHTML = list.length ? list.map(f => {
      const tag = f.taken ? L("TWS.Adv.taken") : L(TWS.FEAT_MODES[f.mode] ?? TWS.FEAT_MODES.passive);
      return `<label class="tws-adv-feat${f.taken ? " tws-taken" : ""}${f.uuid === st.pick ? " tws-on" : ""}">`
        + (f.taken ? `<span></span>` : `<input type="radio" name="tws-adv-f" value="${esc(f.uuid)}"${f.uuid === st.pick ? " checked" : ""}>`)
        + `<span class="tws-adv-ico">${pic(f.img)}</span><span class="tws-adv-txt"><span class="tws-adv-name">${esc(f.name)}<span class="tws-adv-tag">${esc(tag)}</span></span>`
        + `${f.desc ? `<span class="tws-adv-desc">${esc(f.desc)}</span>` : ""}</span></label>`;
    }).join("") : `<div class="tws-adv-none">${esc(F("TWS.Adv.none", { way: waysNow().map(wayName).join(" / ") }))}</div>`;
  };

  return popup({
    title: L("TWS.Adv.title"), icon: "fa-sun", event, body, cls: "tws-adv", outside: false,
    wire: (pop, refresh) => {
      drawList(pop);
      pop.addEventListener("change", ev => {
        const t = ev.target;
        if (t.name === "tws-adv-o") st.mode = t.value;
        else if (t.matches("[data-adv-newway]")) st.newWay = t.value;
        else if (t.name === "tws-adv-f") st.pick = t.value;
        else return;
        if (t.name !== "tws-adv-f") drawList(pop);
        refresh();
      });
      pop.addEventListener("click", ev => {
        const c = ev.target.closest("[data-adv-chip]");
        if (!c) return;
        st.chip = c.dataset.advChip;
        for (const b of pop.querySelectorAll("[data-adv-chip]")) b.setAttribute("aria-pressed", String(b === c));
        drawList(pop);
        refresh();
      });
      pop.addEventListener("dragover", ev => ev.preventDefault());
      pop.addEventListener("drop", async ev => {
        ev.preventDefault();
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(ev);
        const item = data?.uuid ? await fromUuid(data.uuid) : null;
        if (item?.documentName !== "Item" || item.type !== "feat") return ui.notifications.warn(L("TWS.Adv.notFeat"));
        st.dropped = { ...featRow(item), taken: owned.some(n => n.toLowerCase() === item.name.toLowerCase()) };
        if (!st.dropped.taken) st.pick = st.dropped.uuid;
        drawList(pop);
        refresh();
      });
    },
    go: pop => {
      pop.querySelector("[data-adv-way]")?.toggleAttribute("hidden", st.mode !== "new");
      for (const o of pop.querySelectorAll(".tws-rs-opt, .tws-adv-feat")) o.classList.toggle("tws-on", !!o.querySelector("input")?.checked);
      return L("TWS.Adv.take");
    },
    ok: () => !!st.pick,
    read: () => ({ uuid: st.pick, newWay: st.mode === "new" ? st.newWay : "" })
  });
}

/** Open the Advancement pop-up for a Champion (owner or GM) and apply the choice. */
export async function advance(actor, { event = null } = {}) {
  if (!actor?.isOwner || actor.type !== "champion") return;
  if (!((actor.system.advancement?.pending ?? 0) > 0)) return ui.notifications.info(L("TWS.Adv.noneReady"));
  const pick = await askAdvance(actor, event, await allFeats());
  if (!pick?.uuid) return;
  const src = await fromUuid(pick.uuid);
  if (!src || src.type !== "feat") return;
  if (!((actor.system.advancement?.pending ?? 0) > 0)) return;
  const data = src.toObject();
  delete data._id;
  foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.advancement`, true);
  if (src.pack) foundry.utils.setProperty(data, "_stats.compendiumSource", src.uuid);
  const upd = { "system.advancement.made": (actor.system.advancement?.made ?? 0) + 1 };
  if (pick.newWay && A.canNewWay(actor.system.ways)) upd["system.ways.secondary"] = pick.newWay;
  await actor.update(upd);
  await actor.createEmbeddedDocuments("Item", [data], { twsAdvance: true });
  const system = { kind: "advance", extra: { icon: "fa-sun", title: "TWS.Adv.title", sub: [actor.name], newWay: upd["system.ways.secondary"] ?? "",
    feat: { name: src.name, img: src.img, way: src.system.way || (pick.newWay || ""), mode: src.system.mode } } };
  return ChatMessage.create({ type: "roll", system, speaker: ChatMessage.getSpeaker({ actor }), content: cardHTML(system) });
}

export function registerAdvance() {
  // a feat copied from one that came from an Advancement is a plain feat
  Hooks.on("preCreateItem", (item, data, options) => {
    try { if (!options?.twsAdvance && item.getFlag(SYSTEM_ID, "advancement")) item.updateSource({ [`flags.${SYSTEM_ID}.-=advancement`]: null }); } catch (e) { console.error(e); }
  });
  // deleting a feat taken with an Advancement gives the Advancement back
  Hooks.on("deleteItem", (item, options, userId) => {
    try {
      if (!byMe(options, userId) || options?.twsImport || item.type !== "feat" || !item.getFlag(SYSTEM_ID, "advancement")) return;
      const actor = item.parent;
      if (actor?.type !== "champion" || !actor.isOwner) return;
      actor.update({ "system.advancement.made": A.madeAfterDelete(actor.system.advancement?.made) });
    } catch (e) { console.error(e); }
  });
}
