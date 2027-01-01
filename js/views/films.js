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

const family = f => f.tier == null ? 'À voir' : f.tier === 'SS' ? 'SS' : f.tier[0];
const SECTIONS = {
  tiers: ['Tiers', f => [family(f)]],
  seen: ['Année de visionnage', f => f.score == null ? [] : [String(f.seen ?? 'Inconnue')]],
  year: ['Année de sortie', f => f.year ? [String(f.year)] : []],
  countries: ['Pays', f => f.countries],
  genres: ['Genres', f => f.genres],
};
const ORDER = ['SS', 'S', 'A', 'B', 'C', 'D', 'E', 'F', 'À voir'];
const matches = filters => f => Object.entries(filters).every(([k, chosen]) =>
  !chosen.length || SECTIONS[k][1](f).some(v => chosen.includes(v)));

export function sortPanel(films, view, apply) {
  const sort = structuredClone(view.sort ?? [['score', -1]]), filters = structuredClone(view.filters ?? {});
  const before = JSON.stringify([sort, filters]);
  const section = (title, ...children) => h('details', {}, h('summary', {textContent: title}), h('div', {className: 'sub'}, ...children));
  let reset = false;
  panel((box, close) => {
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
    box.append(h('button', {className: 'opt on', textContent: 'Tout réinitialiser',
      onclick: () => { reset = true; close(); }}), h('details', {open: true}, h('summary', {textContent: 'Trier'}), sorting),
      section('Filtrer', ...Object.entries(SECTIONS).map(([k, [title, values]]) => {
        const total = c => films.filter(f => f.countries.includes(c)).length;
        const options = [...new Set(films.flatMap(values))].sort((a, b) =>
          k === 'tiers' ? ORDER.indexOf(a) - ORDER.indexOf(b)
          : k === 'countries' ? total(b) - total(a) || regions.of(a).localeCompare(regions.of(b), 'fr') : b.localeCompare(a, 'fr', {numeric: true}));
        if (k === 'genres') options.reverse();
        return section(title, ...options.map(v => h('label', {},
          h('input', {type: 'checkbox', checked: !!filters[k]?.includes(v), onchange: e => {
            filters[k] = e.target.checked ? [...filters[k] ?? [], v] : filters[k].filter(x => x !== v);
          }}), k === 'countries' ? country(v) : v)));
      })));
  }, () => {
    if (reset) apply({});
    else if (JSON.stringify([sort, filters]) !== before) apply({sort, filters});
  });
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
  const text = large ? [marquee(f.title, 'bold'), marquee(f.year ? `(${f.year})` : ''), marquee(f.directors.join(', '), 'italic')]
    : [marquee(f.year ? `${f.title} (${f.year})` : f.title)];
  const e = h('div', {className: 'card', onclick: () => open(f.id)}, poster,
    ...(large ? [h('div', {className: 'info'}, ...text)] : text));
  e.style.setProperty('--tier', color(f));
  return e;
}

function row(f, i, open) {
  const cell = (text, cls = '') => h('span', {className: cls, textContent: text});
  const box = h('span', {className: 'end'}, cell(f.tier ?? 'À voir'), cell(f.score == null ? '' : note(f.score)));
  box.style.background = color(f);
  return h('div', {className: 'line', onclick: () => open(f.id)}, cell(i + 1, 'num'),
    cell(f.title, 'title'), cell(f.score == null ? '' : f.seen ?? 'Inconnue', 'y'), cell(f.year ?? '', 'y'),
    cell(f.actors.join(', '), 'long'), cell(f.genres.join(', '), 'long'), box);
}

// Intitulé du groupe selon le tri principal.
const group = (f, key) => key === 'score' ? f.tier ?? 'À voir'
  : key === 'year' ? String(f.year ?? '?')
  : key === 'seen' ? (f.score == null ? 'À voir' : String(f.seen ?? 'Inconnue'))
  : /^[a-z]/i.test(f.title.normalize('NFKD')) ? f.title.normalize('NFKD')[0].toUpperCase() : '#';

// Index latéral, comme dans Contacts : glisser pour sauter à un groupe.
function scrubber(marks) {
  const step = Math.ceil(marks.length / 26);
  const bubble = h('b', {className: 'bubble', hidden: true});
  const bar = h('div', {className: 'scrub'}, ...marks.filter((_, i) => i % step === 0)
    .map(m => h('span', {textContent: m.dataset.mark.replace('Inconnue', 'Inc.').replace('À voir', '∅')})));
  const jump = e => {
    const r = bar.getBoundingClientRect();
    const m = marks[Math.max(0, Math.min(marks.length - 1, Math.floor((e.clientY - r.top) / r.height * marks.length)))];
    bubble.textContent = m.dataset.mark;
    bubble.hidden = false;
    m.scrollIntoView();
    requestAnimationFrame(() => m.scrollIntoView());
  };
  bar.onpointerdown = e => { bar.setPointerCapture(e.pointerId); jump(e); };
  bar.onpointermove = e => { if (!bubble.hidden) jump(e); };
  bar.onpointerup = bar.onpointercancel = () => { bubble.hidden = true; };
  return h('div', {}, bar, bubble);
}

export async function filmsView(query, view, open) {
  const all = await loadFilms(query);
  if (!all.length) return [h('p', {textContent: 'Base vide : importe tes fichiers dans l’onglet Données.'})];
  const sort = view.sort ?? [['score', -1]];
  const films = all.filter(matches(view.filters ?? {})).sort(compare(sort));
  const marks = [], items = [];
  films.forEach((f, i) => {
    const label = group(f, sort[0][0]);
    if (marks.at(-1)?.dataset.mark !== label) {
      const m = h('div', {className: 'mark-row'}, h('span', {textContent: label}));
      m.dataset.mark = label;
      marks.push(m);
      items.push(m);
    }
    items.push(display === 'list' ? row(f, i, open) : card(f, open));
  });
  return [h('p', {className: 'muted', textContent: films.length + ' film(s)'}),
    h('div', {className: display + ' films'}, ...items), marks.length > 1 && scrubber(marks)].filter(Boolean);
}
