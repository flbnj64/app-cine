import {SCALE, TEN, tier} from './scores.js';
const BETA = 0.35;
const pdf = z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
function cdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = pdf(z) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}
const clip = s => Math.min(1.2, Math.max(0.05, s));
export const pairKey = (a, b) => a < b ? `${a}-${b}` : `${b}-${a}`;

export function gain(a, b) { // a, b : {base, sigma}
  const c2 = 2 * BETA ** 2 + a.sigma ** 2 + b.sigma ** 2, t = (a.base - b.base) / SCALE / Math.sqrt(c2);
  return (a.sigma ** 4 + b.sigma ** 4) / c2 * pdf(t) ** 2 / (cdf(t) * cdf(-t));
}

// films : [{id, base, sigma, last}] notés ; recent : Set des paires récentes
export function pickDuel(films, {seq = 0, recent = new Set(), exclude = new Set(), mode = 'random', random = Math.random} = {}) {
  const ranked = [...films].sort((a, b) => b.base - a.base);
  const order = films.map(f => ({f, r: random()})).sort((a, b) => b.f.sigma - a.f.sigma || a.r - b.r).map(x => x.f);
  const rested = order.filter(f => !f.last || seq - f.last >= 20);
  for (const focal of [...rested, ...order].filter(f => !exclude.has(f.id))) {
    const i = ranked.indexOf(focal);
    const near = ranked.slice(Math.max(0, i - 20), i + 21).filter(o => o !== focal && !exclude.has(o.id)
      && !(o.base === focal.base && (o.base === 0 || o.base === TEN))
      && !recent.has(pairKey(o.id, focal.id)));
    if (!near.length) continue;
    const other = mode === 'optimal'
      ? near.reduce((m, o) => gain(focal, o) > gain(focal, m) ? o : m)
      : near[Math.floor(random() * near.length)];
    return [focal, other];
  }
  // Très petite base : on lève l’exclusion plutôt que de ne rien proposer.
  return exclude.size ? pickDuel(films, {seq, recent, mode, random}) : null;
}

// Retourne les seuls films modifiés : Map id -> {base, sigma}
export function duelResult(films, winnerId, loserId) {
  const all = new Map(films.map(f => [f.id, f]));
  const w = all.get(winnerId), l = all.get(loserId), out = new Map();
  const set = (f, base, sigma) => out.set(f.id, {base, sigma: clip(sigma)});
  if (w.base >= l.base) {
    const c2 = 2 * BETA ** 2 + w.sigma ** 2 + l.sigma ** 2, t = (w.base - l.base) / SCALE / Math.sqrt(c2);
    const v = pdf(t) / cdf(t), k = v * (v + t);
    for (const f of [w, l]) set(f, f.base, Math.sqrt(f.sigma ** 2 * (1 - f.sigma ** 2 * k / c2)));
    return out;
  }
  const up = (f, add, base = f.base) => set(f, base, Math.sqrt(f.sigma ** 2 + add));
  const add = 0.15 ** 2 + ((l.base - w.base) / SCALE / 2) ** 2;
  up(w, add, l.base);
  up(l, add, w.base);
  films.filter(f => f.base > w.base && f.base < l.base).forEach(f => up(f, 0.06 ** 2));
  const sorted = [...films].sort((a, b) => a.base - b.base);
  [...sorted.filter(f => f.base > l.base).slice(0, 10), ...sorted.filter(f => f.base < w.base).slice(-10)]
    .forEach(f => up(f, 0.03 ** 2));
  return out;
}

// Saisie manuelle. base : Map des AUTRES films.
export function placeNote(base, id, value) {
  const taken = new Map([...base].map(([k, v]) => [v, k]));
  if (value === 0 || value === TEN || !taken.has(value))
    return {changes: new Map([[id, value]]), sigma: 0.25};
  let free = value;
  while (taken.has(free)) free--;
  const boundary = free <= 0 || tier(free) !== tier(value);   // ne pas changer de tier
  if (boundary) for (free = value; taken.has(free); free++);
  const changes = new Map([[id, boundary ? value : free]]);
  if (boundary)                              // décale la suite d'un cran vers le haut
    for (let v = value; v < free; v++) changes.set(taken.get(v), v + 1);
  return {changes, sigma: 0.35};
}
