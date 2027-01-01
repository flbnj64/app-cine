import {h, marquee, picture, panel} from '../ui/dom.js';
import {COLORS} from '../ui/colors.js';

let cache, display = 'large';
export const resetFilms = () => { cache = null; };
export async function loadFilms(query) {
  if (cache) return cache;
  const films = new Map((await query(`SELECT id, title, score, tier, rank, viewing_year, release_year, poster, anchor
    FROM film LEFT JOIN calc_film ON film_id=id`)).map(([id, title, score, tier, rank, seen, year, poster, anchor]) =>
    [id, {id, title, score, tier, rank, seen, year, poster, anchor, directors: [], actors: [], genres: [], countries: []}]));
  for (const [f, name, role] of await query('SELECT film_id, name, role FROM credit JOIN person p ON p.id=person_id ORDER BY position'))
    films.get(f)[role + 's'].push(name);
  for (const [f, g] of await query('SELECT film_id, genre FROM film_genre ORDER BY position')) films.get(f).genres.push(g);
  for (const [f, c] of await query('SELECT film_id, code FROM film_country ORDER BY position')) films.get(f).countries.push(c);
  return cache = [...films.values()];
}

const regions = new Intl.DisplayNames('fr', {type: 'region'});
export const country = c => String.fromCodePoint(...[...c].map(x => 127397 + x.charCodeAt())) + ' ' + regions.of(c);
export const note = s => s == null ? '–' : (s / 10000).toFixed(2);
export const color = f => COLORS[f.tier] ?? '#6e6e73';

const KEYS = {title: 'Ordre alphabétique', year: 'Année de sortie', seen: 'Année de visionnage', score: 'Score'};
// Valeur absente : toujours en fin. « Inconnue » : visionnage le plus ancien.
const value = (f, k) => k === 'seen' ? (f.score == null ? null : f.seen ?? 0) : f[k];
const compare = sort => (a, b) => {
  for (const [k, dir] of sort) {
    const x = value(a, k), y = value(b, k);
    if (x === y) continue;
    if (x == null || y == null) return x == null ? 1 : -1;
    return dir * (k === 'title' ? x.localeCompare(y, 'fr') : x - y);
  }
  return a.title.localeCompare(b.title, 'fr');
};

const SECTIONS = {
  tiers: ['Tiers', f => [f.tier ?? 'À voir']],
  seen: ['Année de visionnage', f => f.score == null ? [] : [String(f.seen ?? 'Inconnue')]],
  year: ['Année de sortie', f => f.year ? [String(f.year)] : []],
  countries: ['Pays', f => f.countries],
  genres: ['Genres', f => f.genres],
};
const ORDER = 'SS S+ S S- A+ A A- B+ B B- C+ C C- D+ D D- E+ E E- F'.split(' ');
const matches = filters => f => Object.entries(filters).every(([k, chosen]) =>
  !chosen.length || SECTIONS[k][1](f).some(v => chosen.includes(v)));

export function sortPanel(films, view, apply) {
  const sort = structuredClone(view.sort ?? [['score', -1]]), filters = structuredClone(view.filters ?? {});
  const before = JSON.stringify([sort, filters]);
  const section = (title, ...children) => h('details', {}, h('summary', {textContent: title}), h('div', {className: 'sub'}, ...children));
  panel(box => {
    const sorting = h('div', {className: 'sub'});
    const drawSort = () => sorting.replaceChildren(...Object.entries(KEYS).map(([k, label]) => h('button', {
      className: sort[0][0] === k ? 'opt on' : 'opt',
      textContent: label + (sort[0][0] === k ? (sort[0][1] > 0 ? '  ↑' : '  ↓') : ''),
      onclick: () => {
        const dir = sort[0][0] === k ? -sort[0][1] : k === 'title' ? 1 : -1;
        sort.splice(0, sort.length, [k, dir], ...sort.filter(s => s[0] !== k));
        drawSort();
      }})));
    drawSort();
    box.append(h('details', {open: true}, h('summary', {textContent: 'Trier'}), sorting),
      section('Filtrer', ...Object.entries(SECTIONS).map(([k, [title, values]]) => {
        const options = [...new Set(films.flatMap(values))].sort((a, b) =>
          k === 'tiers' ? ORDER.indexOf(a) - ORDER.indexOf(b)
          : k === 'countries' ? regions.of(a).localeCompare(regions.of(b), 'fr') : b.localeCompare(a, 'fr', {numeric: true}));
        if (k === 'genres') options.reverse();
        return section(title, ...options.map(v => h('label', {},
          h('input', {type: 'checkbox', checked: !!filters[k]?.includes(v), onchange: e => {
            filters[k] = e.target.checked ? [...filters[k] ?? [], v] : filters[k].filter(x => x !== v);
          }}), k === 'countries' ? country(v) : v)));
      })));
  }, () => { if (JSON.stringify([sort, filters]) !== before) apply({sort, filters}); });
}

export function displayPanel(refresh) {
  panel((box, close) => box.append(...[['large', 'Grandes icônes'], ['small', 'Petites icônes'], ['list', 'Liste']]
    .map(([k, label]) => h('button', {className: display === k ? 'opt on' : 'opt', textContent: label,
      onclick: () => { display = k; close(); refresh(); }}))));
}

function card(f, open) {
  const large = display === 'large';
  const poster = picture(f.poster, f.score == null ? 'bw' : '');
  if (large) poster.append(h('span', {className: 'year', textContent: f.score == null ? '' : f.seen ?? 'Inconnue'}),
    h('span', {className: 'score', textContent: f.score == null ? '' : note(f.score)}));
  const e = h('div', {className: 'card', onclick: () => open(f.id)}, poster,
    ...(large ? [marquee(f.title, 'bold'), marquee(f.year ? `(${f.year})` : ''), marquee(f.directors.join(', '), 'italic')]
      : [marquee(f.year ? `${f.title} (${f.year})` : f.title)]));
  e.style.setProperty('--tier', color(f));
  return e;
}

function row(f, i, open) {
  const badge = h('b', {className: 'badge', textContent: f.tier ?? 'À voir'});
  badge.style.background = color(f);
  const cell = (text, cls = '') => h('span', {className: cls, textContent: text});
  return h('div', {className: 'line', onclick: () => open(f.id)}, cell(i + 1, 'num'), h('span', {className: 'stick'}, badge),
    cell(f.title, 'title'), cell(f.score == null ? '' : f.seen ?? 'Inconnue', 'y'), cell(f.year ?? '', 'y'),
    cell(f.actors.join(', '), 'long'), cell(f.genres.join(', '), 'long'), cell(note(f.score), 'end'));
}

export async function filmsView(query, view, open) {
  const all = await loadFilms(query);
  if (!all.length) return [h('p', {textContent: 'Base vide : importe tes fichiers dans l’onglet Données.'})];
  const films = all.filter(matches(view.filters ?? {})).sort(compare(view.sort ?? [['score', -1]]));
  const count = h('p', {className: 'muted', textContent: films.length + ' film(s)'});
  return [count, h('div', {className: display},
    ...films.map((f, i) => display === 'list' ? row(f, i, open) : card(f, open)))];
}
