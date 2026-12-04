/** Sheet art (SVG strings): medallion, weapon rings, filigree corners, flourishes. Ported from the approved mock-up (itself ported from twilight-sword-hud). */
const NIGHT = { hi: "#4a6a9a", mid: "#22406a", lo: "#0a1428", deep: "#13254a" };
const GOLDC = { hi: "#fff1c2", mid: "#e6bf63", dk: "#c08a2e", lo: "#7a5216" };
const TWILIGHT = [[0, "#0a1428"], [.28, "#13254a"], [.40, "#22406a"], [.49, "#6f6a5e"], [.57, "#c09a4e"], [.67, "#d9b25e"], [.84, "#f8e2a2"], [1, "#d0a24d"]];
const METAL = [[0, "#fff6d6"], [.2, "#ecc970"], [.42, "#b07f28"], [.6, "#f4d98e"], [.82, "#86591a"], [1, "#d9ad55"]];
const NMETAL = [[0, "#9db8e0"], [.2, "#4a6a9a"], [.42, "#13254a"], [.6, "#5878a8"], [.82, "#0a1428"], [1, "#2d4b7a"]];
const OUTLINE = "#241204", RAD = Math.PI / 180;
const pol = (r, a) => [r * Math.sin(a * RAD), -r * Math.cos(a * RAD)];
const pt = p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const stops = list => list.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("");
let UID = 0;
/**
 * The star medallion. Options give the roll pop-up variant (approved mock-up v5): no drop shadow, no shine lines,
 * a lighter inner shadow and only the two top studs.
 */
export function medalSVG(center, { popup = false } = {}) {
  const u = `m${++UID}`, d = [], o = [];
  d.push(`<linearGradient id="tw${u}" gradientUnits="userSpaceOnUse" x1="-95" y1="0" x2="95" y2="0">${stops(TWILIGHT)}</linearGradient>`);
  d.push(`<linearGradient id="mt${u}" gradientUnits="userSpaceOnUse" x1="-105" y1="-105" x2="105" y2="105">${stops(METAL)}</linearGradient>`);
  d.push(`<linearGradient id="mi${u}" gradientUnits="userSpaceOnUse" x1="80" y1="80" x2="-80" y2="-80">${stops(METAL)}</linearGradient>`);
  d.push(`<radialGradient id="tb${u}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="93"><stop offset=".815" stop-color="#000" stop-opacity=".6"/><stop offset=".86" stop-color="#000" stop-opacity=".12"/><stop offset=".91" stop-color="#fff" stop-opacity=".26"/><stop offset=".96" stop-color="#000" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>`);
  d.push(`<radialGradient id="ps${u}" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="69"><stop offset="${popup ? ".8" : ".72"}" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${popup ? ".4" : ".55"}"/></radialGradient>`);
  d.push(`<radialGradient id="bd${u}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fffbe6"/><stop offset=".45" stop-color="#e3b85c"/><stop offset="1" stop-color="#5e3d0e"/></radialGradient>`);
  d.push(`<radialGradient id="st${u}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="#9fd9ff"/><stop offset=".7" stop-color="#1b5d9a"/><stop offset="1" stop-color="#0a1f3c"/></radialGradient>`);
  d.push(`<radialGradient id="pf${u}" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#2a3f66"/><stop offset="1" stop-color="#0a1428"/></radialGradient>`);
  const spikes = [...[0, 90, 180, 270].map(a => [a, 175, 20]), ...[45, 135, 225, 315].map(a => [a, 148, 15]), ...[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map(a => [a, 126, 9])].sort((a, b) => b[1] - a[1]);
  spikes.forEach(([a, ln, hw], i) => {
    const tip = pol(ln, a), mid = pol(92, a);
    const b1 = [mid[0] + hw * Math.sin((a - 90) * RAD), mid[1] - hw * Math.cos((a - 90) * RAD)];
    const b2 = [mid[0] + hw * Math.sin((a + 90) * RAD), mid[1] - hw * Math.cos((a + 90) * RAD)];
    const night = a > 180 && a < 360;
    let facets;
    if (a === 0 || a === 180) { const [lb, rb] = a === 0 ? [b1, b2] : [b2, b1]; facets = [[lb, NIGHT.hi, NIGHT.deep], [rb, GOLDC.hi, GOLDC.mid]]; }
    else { const c = night ? NIGHT : GOLDC; facets = [[b1, c.hi, c.mid], [b2, c.dk ?? c.deep, c.lo]]; }
    facets.forEach(([b, c0, c1], j) => {
      const gid = `sp${u}_${i}_${j}`;
      d.push(`<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${mid[0].toFixed(1)}" y1="${mid[1].toFixed(1)}" x2="${tip[0].toFixed(1)}" y2="${tip[1].toFixed(1)}"><stop offset="0" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`);
      o.push(`<polygon points="${pt(tip)} ${pt(b)} ${pt(mid)}" fill="url(#${gid})"/>`);
    });
    o.push(`<polygon points="${pt(tip)} ${pt(b1)} ${pt(b2)}" fill="none" stroke="${OUTLINE}" stroke-width="2.2" stroke-linejoin="round"/>`);
    if (!popup) o.push(`<line x1="${mid[0].toFixed(1)}" y1="${mid[1].toFixed(1)}" x2="${tip[0].toFixed(1)}" y2="${tip[1].toFixed(1)}" stroke="#fff" stroke-opacity=".35" stroke-width="1.2"/>`);
  });
  if (!popup) o.push(`<circle r="106" fill="#000" opacity=".35" transform="translate(0 4)"/>`);
  o.push(`<circle r="105" fill="${OUTLINE}"/>`, `<circle r="103" fill="url(#mt${u})"/>`);
  for (let k = 0; k < 60; k++) { const p = pol(96.5, k * 6), q = pol(101.5, k * 6); o.push(`<line x1="${p[0].toFixed(2)}" y1="${p[1].toFixed(2)}" x2="${q[0].toFixed(2)}" y2="${q[1].toFixed(2)}" stroke="#5e3d0e" stroke-opacity=".55" stroke-width="1.1"/>`); }
  o.push(`<circle r="94.5" fill="${OUTLINE}"/>`, `<circle r="93" fill="url(#tw${u})"/><circle r="93" fill="url(#tb${u})"/>`);
  o.push(`<circle r="76.5" fill="${OUTLINE}"/><circle r="75.5" fill="url(#mi${u})"/>`);
  for (let a = 0; a < 360; a += 12) { const p = pol(72.6, a); o.push(`<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r="2.1" fill="url(#bd${u})"/>`); }
  o.push(`<circle r="70" fill="${OUTLINE}"/>`, `<circle r="69" fill="url(#pf${u})"/>`, center);
  o.push(`<circle r="69" fill="url(#ps${u})"/>`);
  for (const a of popup ? [45, 315] : [45, 135, 225, 315]) { const [x, y] = pol(84.2, a); o.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="6.2" fill="${OUTLINE}"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.9" fill="url(#${a > 180 ? "st" : "bd"}${u})"/>`); }
  if (!popup) {
  const p1 = pol(99, 285), p2 = pol(99, 345), q1 = pol(88, 295), q2 = pol(88, 335);
  o.push(`<path d="M${pt(p1)} A99,99 0 0 1 ${pt(p2)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2.6" stroke-linecap="round"/>`);
  o.push(`<path d="M${pt(q1)} A88,88 0 0 1 ${pt(q2)}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="3" stroke-linecap="round"/>`);
  }
  return `<svg viewBox="-180 -180 360 360" aria-hidden="true"><defs>${d.join("")}</defs>${o.join("")}</svg>`;
}
/**
 * D12 face for the roll pop-up: a central pentagon (same size as the faces around it) with the target number,
 * lining digits, centred on the face (approved mock-up v5).
 */
export function dieFaceSVG(n) {
  const u = `d${++UID}`;
  const inner = [0, 72, 144, 216, 288].map(a => pol(33, a)), outer = [0, 72, 144, 216, 288].map(a => pol(69, a));
  const facets = [0, 1, 2, 3, 4].map(i => { const j = (i + 1) % 5, m = pol(69, i * 72 + 36);
    return `<polygon points="${pt(inner[i])} ${pt(outer[i])} ${pt(m)} ${pt(outer[j])} ${pt(inner[j])}" fill="${i % 2 ? "#efe2c2" : "#f7eed6"}" stroke="#8a6a3a" stroke-width="2"/>`; }).join("");
  return `<defs><radialGradient id="g${u}" cx=".45" cy=".35" r=".8"><stop offset="0" stop-color="#fffdf3"/><stop offset="1" stop-color="#dccaa0"/></radialGradient><clipPath id="c${u}"><circle r="69"/></clipPath></defs>`
    + `<circle r="69" fill="url(#g${u})"/><g clip-path="url(#c${u})">${facets}</g>`
    + `<polygon points="${inner.map(pt).join(" ")}" fill="#fffbef" stroke="#8a6a3a" stroke-width="2.2"/>`
    + `<text class="tws-die-n" y="12.6" text-anchor="middle" font-family="'TWS Alegreya', Georgia, serif" font-weight="700" font-size="36" fill="#2b2118" style="font-variant-numeric: lining-nums tabular-nums">${Number(n) || 0}</text>`;
}
export function ringSVG(kind) {
  const u = `w${++UID}`, mm = kind === "night" ? NMETAL : METAL;
  const d = `<linearGradient id="m${u}" gradientUnits="userSpaceOnUse" x1="-48" y1="-48" x2="48" y2="48">${stops(mm)}</linearGradient>`
    + `<linearGradient id="n${u}" gradientUnits="userSpaceOnUse" x1="40" y1="40" x2="-40" y2="-40">${stops(mm)}</linearGradient>`
    + `<radialGradient id="g${u}" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fffbe6"/><stop offset=".45" stop-color="#e3b85c"/><stop offset="1" stop-color="#5e3d0e"/></radialGradient>`
    + `<radialGradient id="b${u}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#9fd9ff"/><stop offset=".7" stop-color="#1b5d9a"/><stop offset="1" stop-color="#0a1f3c"/></radialGradient>`
    + `<radialGradient id="s${u}" r=".5" cx=".5" cy=".5"><stop offset=".75" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`;
  const o = [`<circle r="50" fill="#000" opacity=".35" transform="translate(0 2.5)"/>`, `<circle r="49" fill="${OUTLINE}"/>`, `<circle r="47.6" fill="url(#m${u})"/>`];
  for (let a = 0; a < 360; a += 10) { if (a % 90 === 0) continue; const p = pol(41.5, a), q = pol(46, a);
    o.push(`<line x1="${p[0].toFixed(2)}" y1="${p[1].toFixed(2)}" x2="${q[0].toFixed(2)}" y2="${q[1].toFixed(2)}" stroke="${kind === "night" ? "#000" : "#5e3d0e"}" stroke-opacity=".6" stroke-width="1.4"/>`); }
  o.push(`<circle r="40" fill="${OUTLINE}"/><circle r="38.8" fill="url(#n${u})"/><circle r="36" fill="${OUTLINE}"/><circle r="35" fill="#e9dcc0"/><circle r="35" fill="url(#s${u})"/>`);
  for (const a of [0, 90, 180, 270]) { const [x, y] = pol(43.8, a); o.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5.4" fill="${OUTLINE}"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.3" fill="url(#${kind === "night" ? "g" : "b"}${u})"/>`); }
  const p1 = pol(45, 285), p2 = pol(45, 340);
  o.push(`<path d="M${pt(p1)} A45,45 0 0 1 ${pt(p2)}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>`);
  return `<svg viewBox="-51 -51 102 102" aria-hidden="true"><defs>${d}</defs>${o.join("")}</svg>`;
}
/* filigree corner: double gold bracket, two scroll curls, a blue gem (HUD) or brass nails (Wood) */
export function cornerSVG(wood) {
  const u = `k${++UID}`;
  const g = `<linearGradient id="g${u}" x1="0" y1="0" x2="1" y2="1">${stops(METAL)}</linearGradient>
    <radialGradient id="b${u}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#9fd9ff"/><stop offset=".7" stop-color="#1b5d9a"/><stop offset="1" stop-color="#0a1f3c"/></radialGradient>
    <radialGradient id="n${u}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff6d6"/><stop offset=".5" stop-color="#d0a24d"/><stop offset="1" stop-color="#5e3d0e"/></radialGradient>`;
  const paths = wood
    ? [["M2 58 V12 Q2 2 12 2 H58 V14 H18 Q14 14 14 18 V58 Z", 0]]
    : [["M3 58 V16 C3 8 8 3 16 3 H58", 4], ["M10 58 V21 C10 14 14 10 21 10 H58", 1.4],
       ["M10 38 C17 38 21 33 21 28 C21 23 17 22 15 24 C13 26 15 29 17 28", 1.6], ["M38 10 C38 17 33 21 28 21 C23 21 22 17 24 15 C26 13 29 15 28 17", 1.6]];
  const body = paths.map(([p, w]) => w
    ? `<path d="${p}" fill="none" stroke="#241204" stroke-width="${w + 1.6}" stroke-linecap="round"/><path d="${p}" fill="none" stroke="url(#g${u})" stroke-width="${w}" stroke-linecap="round"/>`
    : `<path d="${p}" fill="url(#g${u})" stroke="#241204" stroke-width="1.4"/>`).join("");
  const studs = wood
    ? [[8, 8], [36, 8], [8, 36]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="url(#n${u})" stroke="#241204" stroke-width=".8"/>`).join("")
    : `<circle cx="16" cy="16" r="5.2" fill="#241204"/><circle cx="16" cy="16" r="4" fill="url(#b${u})"/>`;
  return `<svg viewBox="0 0 60 60" aria-hidden="true"><defs>${g}</defs>${body}${studs}</svg>`;
}
/* flourish divider: rule, scroll, diamond, mirrored */
export const FLOURISH = `<svg class="tws-flsvg" viewBox="0 0 240 14" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
  <path d="M2 7 H96 C102 7 104 2 109 3 C113 4 112 9 108 9 C106 9 105.5 7 107 6.4"/><path d="M238 7 H144 C138 7 136 2 131 3 C127 4 128 9 132 9 C134 9 134.5 7 133 6.4"/></g>
  <path d="M120 1.5 L125.5 7 L120 12.5 L114.5 7 Z" fill="currentColor" stroke="#241204" stroke-width=".8"/></svg>`;
export const SMALLFL = `<svg class="tws-fl" viewBox="0 0 70 12" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M2 6 H48 C54 6 56 1.5 61 2.5 C65 3.5 64 8.5 60 8.5 C58 8.5 57.5 6.5 59 5.8"/></g></svg>`;
