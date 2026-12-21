// Contrast check (dev only, not shipped): text colour vs the real paint under it.
// Background layers: url() textures ignored; translucent gradients blended at their strongest stop;
// a layer clipped to border-box sits under padding-box layers, so it only counts if nothing above covers the padding.
window.__contrast = (ROOTS) => {
  const parse = s => { const q = s.match(/color\(srgb ([^)]+)\)/); if (q) { const p = q[1].split(/[ \/]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p[3] ?? 1 }; } const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const split = s => { const out = []; let d = 0, cur = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur.trim()); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
  // returns { soft: [colors to blend on top, top-first], base: [candidate opaque colors] | null }
  function layersOf(cs) {
    const imgs = cs.backgroundImage === "none" ? [] : split(cs.backgroundImage);
    const clips = split(cs.backgroundClip);
    const soft = []; let base = null, padAbove = false;
    imgs.forEach((L, i) => {
      if (base) return;
      if (!/gradient/.test(L)) return;               // url() textures: ignore
      const clip = clips[i] ?? clips[clips.length - 1];
      const cols = [...L.matchAll(/rgba?\([^)]+\)/g)].map(x => parse(x[0]));
      if (!cols.length) return;
      if (clip === "border-box" && padAbove) return;    // the metal rim under a padding-box fill
      if (clip === "padding-box") padAbove = true;
      if (cols.every(c => c.a >= .9)) base = cols;
      else { const strongest = cols.reduce((a, b) => (b.a > a.a ? b : a)); if (strongest.a > 0.05) soft.push(strongest); }
    });
    if (!base) { const c = parse(cs.backgroundColor); if (c && c.a > 0) { if (c.a >= .9) base = [c]; else soft.push(c); } }
    return { soft, base };
  }
  function bgCandidates(el) {
    const soft = []; let n = el;
    while (n && n.nodeType === 1) {
      const { soft: s, base } = layersOf(getComputedStyle(n));
      soft.push(...s);
      if (!base && n.classList?.contains("tws-app")) {   // sheet paper lives in the root ::before
        const pc = parse(getComputedStyle(n, "::before").backgroundColor);
        if (pc && pc.a >= .9) return [pc].map(b => soft.reduceRight((acc, l) => blend(l, acc), { ...b, a: 1 }));
      }
      if (base) return base.map(b => soft.reduceRight((acc, l) => blend(l, acc), { ...b, a: 1 }));
      n = n.parentElement;
    }
    return [{ r: 255, g: 255, b: 255, a: 1 }];
  }
  const out = [];
  for (const root of document.querySelectorAll(ROOTS)) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let t; while ((t = walker.nextNode())) {
      if (!t.textContent.trim()) continue; const el = t.parentElement; if (el.closest("svg")) continue;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.closest("button:disabled")) continue;   // disabled controls are exempt
      let op = 1; for (let n = el; n; n = n.parentElement) op *= +getComputedStyle(n).opacity;
      const fg0 = parse(cs.color); const fg = { ...fg0, a: fg0.a * op };
      let worst = 99;
      for (const bg of bgCandidates(el)) { const f = blend(fg, bg); const r = (Math.max(lum(f), lum(bg)) + .05) / (Math.min(lum(f), lum(bg)) + .05); worst = Math.min(worst, r); }
      out.push({ text: t.textContent.trim().slice(0, 30), cls: el.className?.toString?.().slice(0, 30), ratio: +worst.toFixed(2) });
    }
  }
  const seen = new Set(); const uniq = out.filter(o => { const k = o.text + o.cls + o.ratio; if (seen.has(k)) return false; seen.add(k); return true; });
  return { checked: uniq.length, min: Math.min(...uniq.map(u => u.ratio)), low: uniq.filter(o => o.ratio < 4.5) };
};
