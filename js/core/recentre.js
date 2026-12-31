import {SCALE, mean, ceilDistinct} from './scores.js';
const S = z => 1 / (1 + Math.exp(-z));

// Ramène la moyenne (avant ancres) à 5 ; le plancher réalisateur suit la même courbe.
export function recentre(base, floor) {
  const v = [...base.values()].map(x => x / SCALE);
  const m = v.length ? mean(v) : 5;
  if (Math.abs(m - 5) <= 0.001) return {base, floor, changed: false};
  const s = [...v].sort((a, b) => a - b), n = s.length;
  const med = (s[(n - 1) >> 1] + s[n >> 1]) / 2;
  const hi = S(med - 10), lo = S(med);
  const g = t => (S(med - t) - hi) / (lo - hi);
  let f;
  if (m > 5) {
    const k = Math.min(1, (m - 5) / mean(v.map(t => t * g(t))));
    f = t => t * (1 - k * g(t));
  } else {
    const up = k => t => t + k * g(t) * t * (10 - t) / 10;
    let a = 0, b = 1;
    for (let i = 0; i < 50; i++) {
      const c = (a + b) / 2;
      if (mean(v.map(up(c))) < 5) a = c; else b = c;
    }
    f = up(b);
  }
  const next = new Map([...base].map(([id, x]) => [id, f(x / SCALE) * SCALE]));
  return {base: ceilDistinct(next, base), floor: Math.round(f(floor / SCALE) * SCALE), changed: true};
}
