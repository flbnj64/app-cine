// Notes : entiers = note x 10 000. Aucun accès à l'écran ni à la base.
export const SCALE = 10000, TEN = 100000;
const TIERS = 'F E- E E+ D- D D+ C- C C+ B- B B+ A- A A+ S- S S+ SS'.split(' ');
export const FLOORS = {SS:95000, S:80000, A:65000, B:50000, C:35000, D:20000, E:5000, F:0};
export const tier = s => TIERS[Math.min(Math.floor(s / 5000), 19)];
export const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

// Arrondi au supérieur, sans égalité hors 0 et 10, dans l'ordre d'origine.
export function ceilDistinct(values, order) {
  const out = new Map([...values].map(([k, v]) => [k, Math.ceil(v - 1e-6)]));
  let prev = -1;
  for (const k of [...order.keys()].sort((a, b) => order.get(a) - order.get(b) || a - b)) {
    if (out.get(k) <= prev && out.get(k) !== 0 && out.get(k) !== TEN) out.set(k, prev + 1);
    prev = out.get(k);
  }
  return out;
}

// base : Map id -> note avant ancre ; anchors : Map id -> 'SS'..'F'
export function applyAnchors(base, anchors) {
  const z = new Map(base);
  const list = [...anchors].filter(([k]) => base.has(k)).sort((a, b) => base.get(a[0]) - base.get(b[0]));
  for (const [k, level] of list) {
    const floor = FLOORS[level], za = z.get(k);
    if (za < floor)
      for (const [j, v] of z)
        if (j === k || base.get(j) > base.get(k)) z.set(j, floor + (v - za) * (TEN - floor) / (TEN - za));
  }
  return ceilDistinct(z, base);
}

// Note saisie à l'écran -> note avant ancre.
export function toBase(shown, id, base, anchors) {
  let lo = 0, hi = TEN;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (applyAnchors(new Map(base).set(id, mid), anchors).get(id) >= shown) hi = mid; else lo = mid + 1;
  }
  return lo;
}

export function directorRaw(notes, floor, record) {
  const best = [...notes].sort((a, b) => b - a), top = best.slice(0, 3);
  while (top.length < 3) top.push(floor);
  const bonus = record > 7 ? best.slice(3).reduce((s, x, k) =>
    s + 0.6 ** k * (Math.max(x - 7, 0) / (record - 7)) ** 2, 0) : 0;
  return mean(top) + 1.2 * bonus;
}

export function actorRaw(roles, record) { // roles : [position, note sur 10]
  const w = p => [1, 0.8, 0.5, 0.3][p] ?? 0.1;
  const desc = min => roles.map(([p, x]) => w(p) * Math.max(x - min, 0)).sort((a, b) => b - a);
  const base = 7 + [...desc(7), 0, 0, 0].slice(0, 3).reduce((s, x) => s + x, 0) / 3;
  const bonus = record > 5 ? desc(5).slice(4).reduce((s, v, k) =>
    s + 0.7 ** k * (v / (record - 5)) ** 1.5, 0) : 0;
  return base + 2 * bonus;
}

// films : [{score, directors:[id], actors:[id]}], score null = à voir
export function rankPeople(films, role, floor) {
  const rated = films.filter(f => f.score != null), by = new Map();
  const record = rated.reduce((m, f) => Math.max(m, f.score), 0) / SCALE;
  for (const f of rated)
    f[role].forEach((id, p) => (by.get(id) ?? by.set(id, []).get(id)).push([p, f.score / SCALE]));
  const raws = [...by].filter(([, r]) => r.length >= 2).map(([id, r]) => ({id, n: r.length,
    raw: role === 'directors' ? directorRaw(r.map(x => x[1]), floor / SCALE, record) : actorRaw(r, record)}));
  const factor = 10 / raws.reduce((m, p) => Math.max(m, p.raw), 10);
  return raws.map(p => ({...p, score: p.raw * factor})).sort((a, b) => b.raw - a.raw || a.id - b.id);
}

export function genreScore(notes) { // notes sur 10
  const s = [...notes].sort((a, b) => a - b), p = 0.8 * (s.length - 1), i = Math.floor(p);
  const p80 = s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i);
  return Math.min(10, 0.35 * mean(s) + 0.45 * p80 + 0.415 * Math.log(1 + s.length));
}
