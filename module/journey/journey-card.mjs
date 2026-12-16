/**
 * Journey chat cards (approved mock-up mockups/journey.html v2): travel roll, camp, thunder, countdowns. Drawn per
 * viewer from message.system.extra.j, so each person reads their own language. Never throws on odd data.
 */
const esc = t => foundry.utils.escapeHTML(String(t ?? ""));
const loc = k => (typeof k === "string" && /^TWS\./.test(k) && game.i18n.has(k)) ? game.i18n.localize(k) : String(k ?? "");
const fmt = (k, d) => game.i18n.format(k, d ?? {});
const CI = c => `<i class="fa-solid ${c}" inert></i>`;
const DIE = `<svg viewBox="0 0 40 40" aria-hidden="true"><polygon points="20,2 36,11 36,29 20,38 4,29 4,11"/></svg>`;
const die = v => `<span class="tws-die">${DIE}<span>${esc(v)}</span></span>`;
const myLang = () => (game.i18n.lang?.startsWith("it") ? "it" : "en");
const pick = o => (o && typeof o === "object" ? (o[myLang()] || o.en || o.it || "") : String(o ?? ""));
const bold = d => Object.fromEntries(Object.entries(d ?? {}).map(([k, v]) => [k, `<b>${esc(v)}</b>`]));
const line = (ic, html, cls = "") => `<div class="tws-ctook${cls ? ` ${cls}` : ""}">${CI(ic)}<span>${html}</span></div>`;
const gmBox = inner => `<div class="tws-cgm"><span class="tws-cnote">${esc(loc("TWS.Card.gmOnly"))}</span>${inner}</div>`;

export const CAMP_ICONS = { cast: "fa-wand-sparkles", cook: "fa-kitchen-set", forage: "fa-seedling", arrows: "fa-bullseye", scout: "fa-binoculars", watch: "fa-eye", work: "fa-hammer" };
const REQ_ICONS = { safety: "fa-shield-halved", shelter: "fa-tent", food: "fa-drumstick-bite" };

const owns = uuid => { try { return game.user.isGM || !!fromUuidSync(uuid)?.isOwner; } catch { return false; } };
function partyUser(x) {
  if (game.user.isGM) return true;
  try { const p = fromUuidSync(x.partyUuid); return [...(p?.system?.members ?? [])].some(u => fromUuidSync(u)?.isOwner); } catch { return false; }
}

function travelHTML(x, j) {
  const name = pick(j.table), text = pick(j.text);
  const [title, ...rest] = text.split(":");
  const ev = text
    ? `<div class="tws-jc-ev"><b>${esc(j.n)} · ${esc(rest.length ? title : "")}</b>${rest.length ? `<span>${esc(rest.join(":").trim())}</span>` : `<span>${esc(text)}</span>`}</div>`
    : "";
  const btn = partyUser(x) ? `<div class="tws-cacts"><button type="button" class="tws-cbtn" data-tws-jy="short">${CI("fa-mug-hot")}${esc(loc("TWS.Sheet.shortRest"))}</button></div>` : "";
  return `<div class="tws-rl"><div class="tws-dice">${die(j.n)}</div><div class="tws-vs">D${esc(j.die)}${name ? ` · ${esc(name)}` : ""}</div></div>${ev}${btn}`;
}

function campHTML(x, j) {
  const gm = game.user.isGM;
  const phase = j.phase ?? (j.ended ? "ended" : "choose");
  const choose = phase === "choose";
  const reqHTML = edit => {
    const n = ["safety", "shelter", "food"].filter(k => j.req?.[k]).length;
    const outKey = n === 3 ? "TWS.Journey.outRest" : n === 2 ? "TWS.Journey.outShort" : "TWS.Journey.outNone";
    return `<div class="tws-jc-req">${["safety", "shelter", "food"].map(k => `<button type="button" data-tws-jy="req" data-k="${k}" aria-pressed="${!!j.req?.[k]}"${edit ? "" : " disabled"}>${CI(REQ_ICONS[k])}${esc(loc(`TWS.Journey.req.${k}`))}</button>`).join("")}</div>`
      + `<div class="tws-jc-out">${esc(fmt(outKey, { n }))}</div>`;
  };
  const rows = (j.rows ?? []).map(r => {
    let right;
    if (choose) {
      // each player picks for their own Champion; the lit one again clears it, another switches
      const can = owns(r.uuid);
      right = `<span class="tws-jc-acts">${Object.entries(CAMP_ICONS).map(([k, ic]) => {
        const l = esc(loc(`TWS.Journey.a.${k}`));
        return `<button type="button" data-tws-jy="act" data-uuid="${esc(r.uuid)}" data-k="${k}" aria-pressed="${r.act === k}" aria-label="${l}" data-tooltip="${l}"${can ? "" : " disabled"}>${CI(ic)}</button>`;
      }).join("")}</span>`;
    } else if (!r.act) right = `<span class="tws-jc-done"><span>—</span></span>`;
    else {
      const name = esc(loc(`TWS.Journey.a.${r.act}`));
      const res = r.res?.k ? fmt(r.res.k, bold(r.res.d)) : r.done === false ? `${name} · ${esc(loc("TWS.Journey.running"))}` : name;
      right = `<span class="tws-jc-done">${CI(CAMP_ICONS[r.act] ?? "fa-check")}<span>${res}</span></span>`;
    }
    return `<div class="tws-jc-row"><b>${esc(r.name)}</b>${right}</div>`;
  }).join("");
  const lines = (j.lines ?? []).map(l => line(l.icon || "fa-circle-info", fmt(l.k, bold(l.d)), "tws-jc-wx")).join("");
  let foot = "";
  if (choose && partyUser(x)) foot = `<div class="tws-cacts"><button type="button" class="tws-cbtn tws-take" data-tws-jy="endCamp">${CI("fa-moon")}${esc(loc("TWS.Journey.endCampAll"))}</button></div>`;
  else if (gm && (phase === "acts" || phase === "night")) foot = gmBox(`<div class="tws-cacts"><button type="button" class="tws-cbtn" data-tws-jy="night">${CI("fa-moon")}${esc(loc("TWS.Journey.popTitle"))}</button></div>`);
  else if (gm && phase === "fight") foot = gmBox(`<span class="tws-cnote">${esc(loc("TWS.Journey.afterFight"))}</span>${reqHTML(true)}<div class="tws-cacts"><button type="button" class="tws-cbtn tws-take" data-tws-jy="restAfter">${CI("fa-campground")}${esc(loc("TWS.Journey.restAfter"))}</button></div>`);
  return `${phase === "fight" ? "" : reqHTML(gm && choose)}<div class="tws-jc-who">${rows}</div>${lines}${foot}`;
}

function thunderHTML(x, j) {
  const rolls = `<div class="tws-jc-thr">${(j.rolls ?? []).map(r => `<small>D${esc(r.die)}</small>${die(r.n)}${r.hit ? CI("fa-bolt") : ""}`).join("")}`
    + `${(j.rolls ?? []).some(r => r.hit) ? "" : `<small>· ${esc(fmt("TWS.Journey.next", { d: `D${j.next}` }))}</small>`}</div>`;
  const hits = (j.hits ?? []).map((h, i) => {
    if (h.done && h.res) return line("fa-bolt", fmt("TWS.Journey.hitDone", bold({ name: h.res.name, n: h.res.n, r: h.res.stun })));
    if (!h.target) return line("fa-bolt", esc(loc("TWS.Journey.strikesNear")));
    const opts = (j.allowed ?? []).map(a => `<option value="${esc(a.uuid)}"${a.uuid === h.target ? " selected" : ""}>${esc(a.name)}</option>`).join("");
    return gmBox(`<div class="tws-jc-hit"><span>${esc(loc("TWS.Journey.hits"))}</span><select data-tws-jy="target" data-i="${i}" aria-label="${esc(loc("TWS.Journey.hits"))}">${opts}</select></div>`
      + `<div class="tws-cacts"><button type="button" class="tws-cbtn tws-take" data-tws-jy="apply" data-i="${i}">${CI("fa-bolt")}${esc(loc("TWS.Journey.applyHit"))}</button></div>`);
  }).join("");
  return rolls + hits;
}

function countdownHTML(j) {
  return (j.rows ?? []).map(r => {
    const how = r.worked ? fmt("TWS.Journey.cdWorked", { a: `D${r.from}`, b: `D${r.rolled}` }) : `D${r.rolled}`;
    return `<div class="tws-jc-cd${r.done ? " tws-ok" : ""}"><b>${esc(r.name)}</b><span class="tws-jc-res">${esc(r.done ? loc("TWS.Journey.cdDone") : fmt("TWS.Journey.cdNext", { d: `D${r.next}` }))}</span>`
      + `<small>${esc(how)} · ${fmt("TWS.Journey.rolledN", { n: `<b>${esc(r.n)}</b>` })}</small></div>`;
  }).join("");
}

export function journeyHTML(x, open, head) {
  const j = x.j ?? {};
  let body = "";
  try {
    if (j.t === "travel") body = travelHTML(x, j);
    else if (j.t === "camp") body = campHTML(x, j);
    else if (j.t === "thunder") body = thunderHTML(x, j);
    else if (j.t === "cd") body = countdownHTML(j);
  } catch (err) { console.error("twilight-sword | journey card", err); }
  return `${open}${head}<div class="tws-cb">${body}</div></div>`;
}

/** Buttons on a journey card. */
export function wireJourneyCard(message, html) {
  const run = async (el, fn) => {
    el.disabled = true;
    try { const J = await import("./journey.mjs"); await fn(J); }
    catch (err) { console.error("twilight-sword | journey card", err); }
    finally { el.disabled = false; }
  };
  for (const b of html.querySelectorAll("button[data-tws-jy]")) b.addEventListener("click", ev => {
    ev.preventDefault();
    const k = b.dataset.twsJy;
    if (k === "short") return run(b, J => J.travelShortRest(message));
    if (k === "act") return run(b, J => J.campAct(message, b.dataset.uuid, b.dataset.k));
    if (k === "req") return run(b, J => J.campReq(message, b.dataset.k));
    if (k === "endCamp") return run(b, J => J.campEndCamp(message));
    if (k === "night") return run(b, J => J.campNight(message));
    if (k === "restAfter") return run(b, J => J.campRestAfter(message));
    if (k === "apply") return run(b, J => J.thunderApply(message, Number(b.dataset.i)));
  });
  for (const s of html.querySelectorAll("select[data-tws-jy=target]")) s.addEventListener("change", async () => {
    try { const J = await import("./journey.mjs"); await J.thunderTarget(message, Number(s.dataset.i), s.value); }
    catch (err) { console.error("twilight-sword | journey card", err); }
  });
}
