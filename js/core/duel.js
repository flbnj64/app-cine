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

const BOOST = 4, RETRY = 1 / 3; // poids du sens attendu ; part des duels qui reprennent une surprise
const SPREAD = 20; // écart type en places : 95 % des adversaires à ±40

// films : [{id, base, sigma}] ; recent : paires déjà vues ; exclude : derniers films montrés
export function pickDuel(films, {recent = new Set(), exclude = new Set(), mode = 'random', history = new Map(), random = Math.random} = {}) {
  const ranked = [...films].sort((a, b) => b.base - a.base);
  const free = ranked.filter(f => !exclude.has(f.id)).map(f => ({f, r: random()}));
  // Aléatoire : tirage uniforme. Optimal : le film le plus incertain d’abord.
  free.sort((a, b) => (mode === 'optimal' ? b.f.sigma - a.f.sigma : 0) || a.r - b.r);
  // En aléatoire, un duel sur trois environ reprend un film dont le dernier duel a surpris.
  const byId = new Map(films.map(f => [f.id, f]));
  if (mode === 'random' && random() < RETRY)
    free.sort((a, b) => (history.get(b.f.id)?.upset ? 1 : 0) - (history.get(a.f.id)?.upset ? 1 : 0));
  for (const {f: focal} of free) {
    // Après une victoire on vise plus haut, après une baisse plus bas.
    const last = history.get(focal.id), other = byId.get(last?.opp)?.base ?? focal.base;
    const favour = o => !last ? 1 : last.won ? (o.base > Math.max(focal.base, other) ? BOOST : 1)
      : last.upset && o.base < Math.min(focal.base, other) ? BOOST : 1;
    const i = ranked.indexOf(focal);
    const near = ranked.map((o, j) => ({o, d: j - i})).filter(({o, d}) => d && !exclude.has(o.id)
      && !(o.base === focal.base && (o.base === 0 || o.base === TEN))
      && !recent.has(pairKey(o.id, focal.id)) && (mode !== 'optimal' || Math.abs(d) <= 2 * SPREAD));
    if (!near.length) continue;
    if (mode === 'optimal') return [focal, near.reduce((m, x) => gain(focal, x.o) * favour(x.o) > gain(focal, m.o) * favour(m.o) ? x : m).o];
    const weights = near.map(({o, d}) => Math.exp(-d * d / (2 * SPREAD ** 2)) * favour(o));
    let at = random() * weights.reduce((x, y) => x + y, 0);
    const k = weights.findIndex(w => (at -= w) <= 0);
    return [focal, near[k < 0 ? near.length - 1 : k].o];
  }
  return exclude.size ? pickDuel(films, {recent, mode, history, random}) : null;
}

/* Mise à jour de type Elo (TrueSkill amorti). Ordre respecté : les notes ne bougent pas.
   Surprise : chaque film bouge selon sa propre incertitude et l’ampleur de la surprise. */
export function duelResult(films, winnerId, loserId) {
  const all = new Map(films.map(f => [f.id, f]));
  const w = all.get(winnerId), l = all.get(loserId), out = new Map();
  const set = (f, base, sigma) => out.set(f.id, {base, sigma: clip(sigma)});
  const c2 = 2 * BETA ** 2 + w.sigma ** 2 + l.sigma ** 2, c = Math.sqrt(c2);
  const t = Math.max(-5, (w.base - l.base) / SCALE / c), v = pdf(t) / cdf(t);
  if (w.base >= l.base) {
    const k = v * (v + t);
    for (const f of [w, l]) set(f, f.base, Math.sqrt(f.sigma ** 2 * (1 - f.sigma ** 2 * k / c2)));
    return out;
  }
  const taken = new Set(films.filter(f => f !== w && f !== l).map(f => f.base));
  const moved = (f, sign) => {
    const step = Math.min(0.75, 0.5 * f.sigma ** 2 / c * v);
    let x = Math.min(TEN - 1, Math.max(1, Math.round(f.base + sign * step * SCALE)));
    while (taken.has(x)) x += sign;
    taken.add(x);
    set(f, x, Math.sqrt(f.sigma ** 2 + 0.15 ** 2 + (step / 2) ** 2));
  };
  moved(w, 1);
  moved(l, -1);
  const up = (f, add) => set(f, f.base, Math.sqrt(f.sigma ** 2 + add));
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
