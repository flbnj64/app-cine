import {h} from '../ui/dom.js';
import {loadFilms} from './films.js';

export const dataState = {by: 'seen'};
const table = rows => h('table', {}, ...rows.map(r => h('tr', {}, ...r.map(v => h('td', {textContent: v})))));

export async function stats(query, refresh) {
  const rated = (await loadFilms(query)).filter(f => f.score != null);
  const letters = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F'], years = new Map();
  for (const f of rated) {
    const y = String(f[dataState.by] ?? 'Inconnue');
    const row = years.get(y) ?? years.set(y, Array(9).fill(0)).get(y);
    row[letters.indexOf(f.tier === 'SS' ? 'SS' : f.tier[0])]++;
    row[8]++;
  }
  const genres = await query('SELECT genre, n, mean, score FROM calc_genre ORDER BY score DESC');
  return [h('h3', {textContent: 'Films vus par année'}),
    h('button', {textContent: dataState.by === 'seen' ? 'De visionnage ⇄' : 'De sortie ⇄',
      onclick: () => { dataState.by = dataState.by === 'seen' ? 'year' : 'seen'; refresh(); }}),
    h('div', {className: 'scroll'}, table([['Année', ...letters, 'Total'],
      ...[...years].sort((a, b) => b[0].localeCompare(a[0])).map(([y, r]) => [y, ...r.map(n => n || '')])])),
    h('h3', {textContent: 'Genres'}),
    table([['Genre', 'Films', 'Moy.', 'Score'], ...genres.map(([g, n, m, s]) => [g, n, m.toFixed(2), s.toFixed(2)])])];
}
