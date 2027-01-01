import {h} from '../ui/dom.js';
import {loadFilms, family} from './films.js';
import {COLORS} from '../ui/colors.js';

export const dataState = {by: 'seen'};
const table = rows => h('table', {}, ...rows.map(r => h('tr', {}, ...r.map(v => h('td', {textContent: v})))));
const LETTERS = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F'];
const PIE = ['#0a84ff', '#30d158', '#ffd60a', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f', '#ac8e68', '#8e8e93'];
const paint = (e, style) => (Object.assign(e.style, style), e);

export async function stats(query, refresh) {
  const rated = (await loadFilms(query)).filter(f => f.score != null), years = new Map();
  for (const f of rated) {
    const y = String(f[dataState.by] ?? 'Inc.');
    const row = years.get(y) ?? years.set(y, Array(8).fill(0)).get(y);
    row[LETTERS.indexOf(family(f))]++;
  }
  const rows = [...years].sort((a, b) => a[0].localeCompare(b[0]));
  const total = r => r.reduce((s, n) => s + n, 0), max = Math.max(1, ...rows.map(r => total(r[1])));
  const color = l => COLORS[l] ?? '#6e6e73';

  // Histogramme empilé : une colonne par année, une couleur par tier.
  const bars = h('div', {className: 'bars'}, ...rows.map(([year, r]) => h('div', {className: 'col'},
    h('small', {textContent: total(r)}),
    paint(h('div', {className: 'stack'}, ...r.map((n, i) => paint(h('i'), {flex: String(n), background: color(LETTERS[i])}))),
      {height: `${total(r) / max * 170}px`}),
    h('small', {textContent: year}))));
  const legend = h('div', {className: 'legend'}, ...LETTERS.map(l => h('span', {}, paint(h('i'), {background: color(l)}), l)));

  // Anneau des genres : les 9 principaux, puis « Autres ».
  const genres = await query('SELECT genre, n, mean, score FROM calc_genre ORDER BY score DESC');
  const counts = [...genres].sort((a, b) => b[1] - a[1]);
  const slices = counts.slice(0, 9).map(g => [g[0], g[1]]);
  const rest = counts.slice(9).reduce((s, g) => s + g[1], 0);
  if (rest) slices.push(['Autres', rest]);
  const sum = slices.reduce((s, x) => s + x[1], 0) || 1;
  let at = 0;
  const stops = slices.map(([, n], i) => `${PIE[i]} ${at}% ${at += n / sum * 100}%`);
  const donut = paint(h('div', {className: 'donut'}), {background: `conic-gradient(${stops.join(',') || '#222 0 100%'})`});

  requestAnimationFrame(() => { bars.scrollLeft = bars.scrollWidth; });
  return [h('h3', {textContent: 'Films vus par année'}),
    h('button', {textContent: dataState.by === 'seen' ? 'De visionnage ⇄' : 'De sortie ⇄',
      onclick: () => { dataState.by = dataState.by === 'seen' ? 'year' : 'seen'; refresh(); }}),
    bars, legend,
    h('div', {className: 'scroll'}, table([['Année', ...LETTERS, 'Total'],
      ...rows.toReversed().map(([y, r]) => [y, ...r.map(n => n || ''), total(r)])])),
    h('h3', {textContent: 'Répartition par genre'}), donut,
    h('div', {className: 'legend'}, ...slices.map(([g, n], i) => h('span', {},
      paint(h('i'), {background: PIE[i]}), `${g} ${Math.round(n / sum * 100)} %`))),
    h('h3', {textContent: 'Score des genres'}),
    table([['Genre', 'Films', 'Moy.', 'Score'], ...genres.map(([g, n, m, s]) => [g, n, m.toFixed(2), s.toFixed(2)])])];
}
