import {h} from '../ui/dom.js';
import {loadFilms, family} from './films.js';
import {COLORS} from '../ui/colors.js';

export const dataState = {tab: 'years', by: 'seen'};
const LETTERS = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F'];
const EXACT = 'SS S+ S S- A+ A A- B+ B B- C+ C C- D+ D D- E+ E E- F'.split(' ');
const PIE = ['#0a84ff', '#30d158', '#ffd60a', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f', '#ac8e68', '#8e8e93'];
const color = t => COLORS[t] ?? '#6e6e73';
const paint = (e, style) => (Object.assign(e.style, style), e);
const table = rows => h('div', {className: 'scroll'},
  h('table', {}, ...rows.map(r => h('tr', {}, ...r.map(v => h('td', {textContent: v}))))));
const svg = (tag, attrs, ...children) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
// Barre horizontale qui se construit.
const gauge = (ratio, background) => h('div', {className: 'gauge'},
  paint(h('i', {className: 'growx'}), {width: `${ratio * 100}%`, background}));

function years(rated, refresh) {
  const map = new Map();
  for (const f of rated) {
    const y = String(f[dataState.by] ?? 'Inc.');
    (map.get(y) ?? map.set(y, Array(8).fill(0)).get(y))[LETTERS.indexOf(family(f))]++;
  }
  const rows = [...map].sort((a, b) => a[0].localeCompare(b[0]));
  const total = r => r.reduce((s, n) => s + n, 0), max = Math.max(1, ...rows.map(r => total(r[1])));
  const bars = h('div', {className: 'bars'}, ...rows.map(([year, r]) => h('div', {className: 'col'},
    h('small', {textContent: total(r)}),
    paint(h('div', {className: 'stack growy'}, ...r.map((n, i) => paint(h('i'), {flex: String(n), background: color(LETTERS[i])}))),
      {height: `${total(r) / max * 200}px`}),
    h('small', {textContent: year}))));
  requestAnimationFrame(() => { bars.scrollLeft = bars.scrollWidth; });
  return [h('button', {textContent: dataState.by === 'seen' ? 'Année de visionnage ⇄' : 'Année de sortie ⇄',
    onclick: () => { dataState.by = dataState.by === 'seen' ? 'year' : 'seen'; refresh(); }}), bars,
    h('div', {className: 'legend'}, ...LETTERS.map(l => h('span', {}, paint(h('i'), {background: color(l)}), l))),
    table([['Année', 'Total', ...LETTERS], ...rows.toReversed().map(([y, r]) => [y, total(r), ...r.map(n => n || '')])])];
}

function tiers(rated) {
  const count = EXACT.map(t => rated.filter(f => f.tier === t).length), max = Math.max(1, ...count);
  const points = count.map((n, i) => `${10 + i * (340 / (EXACT.length - 1))},${140 - n / max * 120}`);
  const curve = svg('svg', {viewBox: '0 0 360 162', class: 'curve'},
    svg('polygon', {points: `10,140 ${points.join(' ')} 350,140`, class: 'area'}),
    svg('polyline', {points: points.join(' '), pathLength: 1, class: 'draw'}),
    ...EXACT.flatMap((t, i) => {
      const [x, y] = points[i].split(',');
      const label = svg('text', {x, y: 152 + (i % 2) * 9}), value = svg('text', {x, y: y - 7});
      label.textContent = t;
      value.textContent = count[i] || '';
      return [svg('circle', {cx: x, cy: y, r: 2.5, fill: color(t)}), value, label];
    }));
  // Même découpage que l’Excel : avant 2023 et inconnue, puis chaque année.
  const columns = [...new Set(rated.map(f => f.seen).filter(y => y >= 2023))].sort();
  const old = f => f.seen == null || f.seen < 2023;
  return [h('h3', {textContent: 'Courbe de répartition'}), curve,
    ...EXACT.map((t, i) => h('div', {className: 'meter'}, h('b', {textContent: t}), gauge(count[i] / max, color(t)),
      h('span', {textContent: `${count[i]} · ${(count[i] / (rated.length || 1) * 100).toFixed(1)} %`}))),
    h('h3', {textContent: 'Par année de visionnage'}),
    table([['Tier', 'Total', '<2023 / Inc.', ...columns], ...EXACT.map((t, i) => {
      const own = rated.filter(f => f.tier === t);
      return [t, count[i], own.filter(old).length || '', ...columns.map(y => own.filter(f => f.seen === y).length || '')];
    })])];
}

async function genres(query) {
  const rows = await query('SELECT genre, n, mean, p80, best, score FROM calc_genre ORDER BY score DESC');
  const counts = [...rows].sort((a, b) => b[1] - a[1]);
  const slices = counts.slice(0, 9).map(g => [g[0], g[1]]);
  const rest = counts.slice(9).reduce((s, g) => s + g[1], 0);
  if (rest) slices.push(['Autres', rest]);
  const sum = slices.reduce((s, x) => s + x[1], 0) || 1;
  let at = 0;
  const donut = svg('svg', {viewBox: '0 0 100 100', class: 'donut'}, ...slices.map(([, n], i) => {
    const size = n / sum * 100;
    const c = svg('circle', {cx: 50, cy: 50, r: 36, pathLength: 100, stroke: PIE[i],
      'stroke-dasharray': `${size} 100`, 'stroke-dashoffset': -at});
    c.animate([{strokeDasharray: '0 100', strokeDashoffset: 0}, {strokeDasharray: `${size} 100`, strokeDashoffset: -at}],
      {duration: 900, easing: 'ease-out'});
    at += size;
    return c;
  }));
  const most = Math.max(1, ...rows.map(g => g[1]));
  return [donut, h('div', {className: 'legend'}, ...slices.map(([g, n], i) => h('span', {},
    paint(h('i'), {background: PIE[i]}), `${g} ${Math.round(n / sum * 100)} %`))),
    ...rows.map(([g, n, mean, p80, best, score]) => h('div', {className: 'genre'},
      h('div', {className: 'pair'}, h('b', {textContent: g}), h('b', {textContent: score.toFixed(2) + ' / 10'})),
      gauge(score / 10, '#0a84ff'), gauge(n / most, '#5e5ce6'),
      h('small', {className: 'muted', textContent: `${n} films · moy. ${mean.toFixed(2)} · top 20 % ${p80.toFixed(2)} · max ${best.toFixed(2)}`})))];
}

export async function stats(query, refresh) {
  const rated = (await loadFilms(query)).filter(f => f.score != null);
  const s = rated.map(f => f.score / 10000).sort((a, b) => a - b), n = s.length;
  const cards = [['Films vus', n], ['Moyenne', n ? (s.reduce((a, b) => a + b, 0) / n).toFixed(2) : '–'],
    ['Médiane', n ? ((s[(n - 1) >> 1] + s[n >> 1]) / 2).toFixed(2) : '–'], ['Max', n ? s[n - 1].toFixed(2) : '–'],
    ['Min', n ? s[0].toFixed(2) : '–']];
  const body = dataState.tab === 'years' ? years(rated, refresh) : dataState.tab === 'tiers' ? tiers(rated) : await genres(query);
  return [h('div', {className: 'tiles'}, ...cards.map(([k, v]) => h('div', {}, h('b', {textContent: v}), h('small', {textContent: k})))),
    h('div', {className: 'segment'}, ...[['years', 'Années'], ['tiers', 'Tiers'], ['genres', 'Genres']].map(([k, label]) =>
      h('button', {className: dataState.tab === k ? 'on' : '', textContent: label,
        onclick: () => { dataState.tab = k; refresh(); }}))),
    h('div', {className: 'data'}, ...body)];
}
