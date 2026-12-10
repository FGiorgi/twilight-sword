/**
 * Zin maths (pure, unit-tested): 1 Red = 10 Blue = 100 Green (core p. 59). Purses are { green, blue, red }.
 */
export const RATE = { green: 1, blue: 10, red: 100 };
export const COLOURS = ["green", "blue", "red"];

const n = v => Math.max(0, Math.trunc(Number(v) || 0));
export const purse = (p = {}) => ({ green: n(p.green), blue: n(p.blue), red: n(p.red) });

/** Value of a purse in Green. */
export const toGreen = p => { const q = purse(p); return q.green + q.blue * RATE.blue + q.red * RATE.red; };

/** A Green amount in the biggest coins. */
export function fromGreen(total) {
  let t = n(total);
  const red = Math.floor(t / RATE.red); t -= red * RATE.red;
  const blue = Math.floor(t / RATE.blue); t -= blue * RATE.blue;
  return { green: t, blue, red };
}

export const add = (a, b) => { const x = purse(a), y = purse(b); return { green: x.green + y.green, blue: x.blue + y.blue, red: x.red + y.red }; };
export const isEmpty = p => toGreen(p) === 0;

/**
 * Take `want` from `from`, making change when a colour is short: bigger coins are broken (1 Red → 10 Blue, 1 Blue → 10 Green),
 * or smaller ones gathered (10 Green → 1 Blue, 10 Blue → 1 Red). Returns what is left, or null if `from` is worth less.
 */
export function take(from, want) {
  const p = purse(from), w = purse(want);
  if (toGreen(p) < toGreen(w)) return null;
  // Red: only by gathering Blue (and Green into Blue)
  while (p.red < w.red) {
    while (p.blue < 10) { if (p.green < 10) return null; p.green -= 10; p.blue += 1; }
    p.blue -= 10; p.red += 1;
  }
  p.red -= w.red;
  // Blue: break a Red first, else gather Green
  while (p.blue < w.blue) {
    if (p.red > 0) { p.red -= 1; p.blue += 10; } else if (p.green >= 10) { p.green -= 10; p.blue += 1; } else return null;
  }
  p.blue -= w.blue;
  // Green: break a Blue, else a Red
  while (p.green < w.green) {
    if (p.blue > 0) { p.blue -= 1; p.green += 10; } else if (p.red > 0) { p.red -= 1; p.blue += 10; } else return null;
  }
  p.green -= w.green;
  return p;
}

/**
 * Split a purse evenly among `count` people (user, 2026-12-10): everything counted in Green, each share paid in the biggest
 * coins, and what can't be divided stays (also in the biggest coins). { share, rest } or null when there's no one.
 */
export function split(from, count) {
  const c = n(count);
  if (!c) return null;
  const total = toGreen(from);
  const each = Math.floor(total / c);
  return { share: fromGreen(each), rest: fromGreen(total - each * c), each };
}
