/* Mock-up: the Effects section on the Monster and NPC sheets (same rows and buttons as the Champion's Effects tab).
   Used by mockups/actor-effects.html, and pasted into the live sheets in tws-blank to check the look. */
(function () {
  const TXT = {
    en: { effects: "Effects", statuses: "Statuses", temporary: "Temporary", lasting: "Lasting", fromItems: "From items", lines: "Effect lines",
      count: (on, off) => `${on} active · ${off} off`, newFx: "New effect", addStatus: "Status", off: "Off", on: "On", edit: "Edit", del: "Delete",
      remove: "Remove", open: "Open the item", none: "No effects.",
      poison: "Poison", fear: "Fear", battle: "Battle cry", stone: "Stone skin", rage: "Rage", fury: "Stone Fury", shield: "Shield wall",
      advAtk: "Advantage: Attack", advStr: "Advantage: STR", disDodge: "Disadvantage: Dodge", r1: "1 rounds left", r2: "2 rounds left", r3: "3 rounds left",
      fromEnraged: "from Enraged", armorUntil: "Armor bonus +2 · Until it happens" },
    it: { effects: "Effetti", statuses: "Status", temporary: "Temporanei", lasting: "Permanenti", fromItems: "Dagli oggetti", lines: "Righe effetto",
      count: (on, off) => `${on} attivi · ${off} spenti`, newFx: "Nuovo effetto", addStatus: "Status", off: "Spento", on: "Acceso", edit: "Modifica", del: "Elimina",
      remove: "Rimuovi", open: "Apri l'oggetto", none: "Nessun effetto.",
      poison: "Veleno", fear: "Paura", battle: "Battle cry", stone: "Stone skin", rage: "Rage", fury: "Stone Fury", shield: "Shield wall",
      advAtk: "Vantaggio: Attacco", advStr: "Vantaggio: FOR", disDodge: "Svantaggio: Schivata", r1: "ancora 1 round", r2: "ancora 2 round", r3: "ancora 3 round",
      fromEnraged: "da Enraged", armorUntil: "Bonus Armatura +2 · Finché non succede" }
  };
  const I = c => `<i class="fa-solid ${c}" inert></i>`;
  const tb = (act, icon, label, del = false) => `<button type="button" class="tws-tbtn${del ? " tws-del" : ""}" data-action="${act}" aria-label="${label}" data-tooltip="${label}">${I(icon)}</button>`;

  function row(t, r, owner) {
    const own = r.kind === "temp" || r.kind === "lasting", item = r.kind === "items", line = r.kind === "line", status = r.kind === "status";
    const sw = own || item ? `<button type="button" class="tws-fxswitch" role="switch" aria-checked="${!r.off}" aria-label="${r.name} · ${t.on}"${owner ? "" : " disabled"}><span></span></button>` : "";
    let tools = "";
    if (owner) {
      if (status) tools += tb("removeStatus", "fa-xmark", t.remove, true);
      if (own || item) tools += tb("fxEdit", "fa-pen", t.edit);
      if (own) tools += tb("fxDelete", "fa-trash-can", t.del, true);
    }
    if (item || line) tools += tb("editItem", "fa-arrow-up-right-from-square", t.open);
    const pic = r.img ? `<img src="${r.img}" alt="">` : I(r.icon);
    return `<div class="tws-row tws-fxrow${r.off ? " tws-off" : ""}"><span class="tws-ricon"><span>${pic}</span></span>`
      + `<span class="tws-rtext"><span class="tws-rname">${r.name}</span>${r.meta ? `<span class="tws-rmeta">${r.meta}</span>` : ""}</span>`
      + (r.off ? `<span class="tws-mk tws-passive">${t.off}</span>` : "") + sw + `<span class="tws-rtools">${tools}</span></div>`;
  }

  /** groups: [{ key, rows }] in the Champion's order; owner: can edit; edit: the sheet is in edit mode */
  function section(lang, groups, { owner = true, edit = false, monster = false } = {}) {
    const t = TXT[lang];
    const titles = { status: [t.statuses, "tws-night"], temp: [t.temporary, "tws-day"], lasting: [t.lasting, "tws-day"], items: [t.fromItems, "tws-night"], line: [t.lines, "tws-day"] };
    const shown = groups.filter(g => g.rows.length);
    // Monsters: an empty section only shows in edit mode, so the play view stays short
    if (!shown.length && monster && !edit) return "";
    let on = 0, off = 0;
    for (const g of shown) if (g.key !== "line") for (const r of g.rows) r.off ? off++ : on++;
    const count = on + off ? `<span class="tws-np-n tws-xfx-n">${t.count(on, off)}</span>` : "";
    const adds = owner ? `<div class="tws-xfx-adds"><span class="tws-add-wrap"><button type="button" class="tws-chip tws-add" data-action="addStatus" aria-haspopup="menu">${I("fa-plus")}${t.addStatus}</button></span>`
      + `<button type="button" class="tws-chip tws-add" data-action="fxNew">${I("fa-plus")}${t.newFx}</button></div>` : "";
    const list = shown.map(g => `<section class="tws-invgroup"><div class="tws-lhead ${titles[g.key][1]}"><span>${titles[g.key][0]}</span></div>`
      + `<div class="tws-rows">${g.rows.map(r => row(t, r, owner)).join("")}</div></section>`).join("");
    return `<section class="tws-is-sec tws-xfx"><h3 class="tws-is-h">${t.effects}${count}</h3>${adds}`
      + (list ? `<div class="tws-xfx-list">${list}</div>` : `<p class="tws-is-note">${t.none}</p>`) + `</section>`;
  }

  /** Sample effects: the Monster (statuses, temporary, lasting off, from a feat, an effect line) and the NPC. */
  function sample(lang, who) {
    const t = TXT[lang];
    if (who === "monster") return [
      { key: "status", rows: [{ kind: "status", name: t.poison, icon: "fa-skull-crossbones", meta: t.r2 }] },
      { key: "temp", rows: [{ kind: "temp", name: t.battle, icon: "fa-bullhorn", meta: `${t.advAtk} · ${t.r3}` }] },
      { key: "lasting", rows: [{ kind: "lasting", name: t.stone, icon: "fa-hand-sparkles", off: true }] },
      { key: "items", rows: [{ kind: "items", name: t.rage, icon: "fa-fire", meta: `${t.advStr} · ${t.fromEnraged}` }] },
      { key: "line", rows: [{ kind: "line", name: t.fury, icon: "fa-medal", meta: t.armorUntil }] }
    ];
    if (who === "npc") return [
      { key: "status", rows: [{ kind: "status", name: t.fear, icon: "fa-ghost" }] },
      { key: "temp", rows: [{ kind: "temp", name: t.shield, icon: "fa-shield-halved", meta: `${t.disDodge} · ${t.r2}` }] }
    ];
    return [];
  }

  /** v2: the Effects tab (its own ribbon). The top of the sheet stays; the body below it is this list. */
  function tab(lang, groups, { owner = true } = {}) {
    const t = TXT[lang];
    const titles = { status: [t.statuses, "tws-night"], temp: [t.temporary, "tws-day"], lasting: [t.lasting, "tws-day"], items: [t.fromItems, "tws-night"], line: [t.lines, "tws-day"] };
    const shown = groups.filter(g => g.rows.length);
    let on = 0, off = 0;
    for (const g of shown) if (g.key !== "line") for (const r of g.rows) r.off ? off++ : on++;
    const adds = owner ? `<span class="tws-add-wrap"><button type="button" class="tws-chip tws-add" data-action="addStatus" aria-haspopup="menu">${I("fa-plus")}${t.addStatus}</button></span>`
      + `<button type="button" class="tws-chip tws-add" data-action="fxNew">${I("fa-plus")}${t.newFx}</button>` : "";
    const list = shown.map(g => `<section class="tws-invgroup"><div class="tws-lhead ${titles[g.key][1]}"><span>${titles[g.key][0]}</span></div>`
      + `<div class="tws-rows">${g.rows.map(r => row(t, r, owner)).join("")}</div></section>`).join("");
    return `<div class="tws-xfx tws-xfx-tab"><div class="tws-xfx-top"><span class="tws-fxcount">${on + off ? t.count(on, off) : ""}</span>${adds}</div>`
      + (list ? `<div class="tws-xfx-list">${list}</div>` : `<p class="tws-is-note">${t.none}</p>`) + `</div>`;
  }

  /** v2: the side ribbons (same as the Champion's): the sheet, then Effects. */
  function ribbons(lang, who, current) {
    const L = { en: { monster: "Monster", npc: "NPC", effects: "Effects" }, it: { monster: "Mostro", npc: "PNG", effects: "Effetti" } }[lang];
    const rib = (key, icon) => `<button type="button" class="tws-rib" role="tab" aria-label="${L[key]}" data-tooltip="${L[key]}" aria-selected="${key === current}">${I(icon)}</button>`;
    return `<nav class="tws-ribbons" role="tablist">${rib(who, who === "monster" ? "fa-dragon" : "fa-user-shield")}${rib("effects", "fa-hand-sparkles")}</nav>`;
  }

  globalThis.twsActorFx = { section, tab, ribbons, sample, TXT };
})();
