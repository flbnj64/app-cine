import {h, marquee, picture, panel} from '../ui/dom.js';
import {loadFilms, note, country, scrubber, favorites, marks as badges} from './films.js';
export {favorites};
import {putImage} from '../io/images.js';
import {shrink, editor, allCountries} from './edit.js';

export const peopleState = {role: 'director'};
const ROLE = {director: 'Réalisateur', actor: 'Acteur'};
const fixed = s => s == null ? '–' : s.toFixed(2);

async function list(query, role) {
  const films = await loadFilms(query);
  const byName = key => {
    const m = new Map();
    films.forEach(f => f[key].forEach(n => (m.get(n) ?? m.set(n, []).get(n)).push(f)));
    return m;
  };
  const own = byName(role + 's'), nats = new Map();
  for (const [p, c] of await query('SELECT person_id, code FROM person_country ORDER BY position'))
    (nats.get(p) ?? nats.set(p, []).get(p)).push(c);
  return (await query(`SELECT p.id, name, family_name, nationality, photo, n_rated, score FROM person p
    JOIN calc_person c ON c.person_id=p.id WHERE role=?`, [role])).map(([id, name, family, nat, photo, n, score]) =>
    ({id, name, family, nats: nats.get(id) ?? [], photo, n, score, films: (own.get(name) ?? []).toSorted((a, b) => (b.score ?? -1) - (a.score ?? -1))}));
}

export async function peopleView(query, view, open) {
  const fav = await favorites(query);
  const {key = 'score', dir = -1, nats = [], only = false, missing = []} = view;
  const people = (await list(query, peopleState.role)).filter(p => (!nats.length || p.nats.some(c => nats.includes(c))) && (!only || fav.has(p.id)) && (!missing.length || (p.n > 0 && missing.some(m => m === 'Photo' ? !p.photo : !p.nats.length))));
  people.sort((a, b) => {
    if (key === 'family') return dir * a.family.localeCompare(b.family, 'fr');
    const x = a[key], y = b[key];
    if (x == null || y == null) return (x == null) - (y == null) || b.n - a.n;
    return dir * (x - y) || a.family.localeCompare(b.family, 'fr');
  });
  const marks = [], items = [];
  for (const p of people) {
    if (key === 'family') {
      const label = p.family.normalize('NFKD')[0].toUpperCase();
      if (marks.at(-1)?.dataset.mark !== label) {
        const m = h('div', {className: 'mark-row'}, h('span', {textContent: label}));
        m.dataset.mark = label;
        marks.push(m); items.push(m);
      }
    }
    const photo = picture(p.photo, 'tall');
    photo.append(h('span', {className: 'ribbon', textContent: p.n}),
      p.score == null ? '' : h('span', {className: 'score', textContent: p.score.toFixed(2)}),
      fav.has(p.id) ? h('span', {className: 'heart', textContent: '♥'}) : '');
    items.push(h('div', {className: 'card', onclick: () => open(p.id)}, photo, marquee(p.name, 'bold'),
      marquee(p.films.map(f => `${f.title}${f.year ? ` (${f.year})` : ''} ${note(f.score)}`).join(' | '), 'italic')));
  }
  return [h('p', {className: 'muted', textContent: `${ROLE[peopleState.role]}s : ${people.length}`}),
    h('div', {className: 'small people films'}, ...items), marks.length > 1 && scrubber(marks)].filter(Boolean);
}

export async function peopleSort(query, view, apply) {
  const next = {key: 'score', dir: -1, nats: [], only: false, missing: [], ...structuredClone(view)};
  const before = JSON.stringify(next);
  const nats = (await query('SELECT code, COUNT(*) FROM person_country GROUP BY 1 ORDER BY 2 DESC')).map(r => r[0]);
  let reset = false;
  const checks = (title, options, field, label = v => v) => h('details', {}, h('summary', {textContent: title}),
    h('div', {className: 'sub'}, ...options.map(v => h('label', {}, h('input', {type: 'checkbox', checked: next[field].includes(v),
      onchange: () => { next[field] = next[field].includes(v) ? next[field].filter(x => x !== v) : [...next[field], v]; }}), label(v)))));
  panel((box, close) => {
    const sorting = h('div');
    const draw = () => sorting.replaceChildren(...[['score', 'Score'], ['n', 'Nombre de films vus'], ['family', 'Nom de famille']]
      .map(([k, label]) => h('button', {className: next.key === k ? 'opt on' : 'opt',
        textContent: label + (next.key === k ? (next.dir > 0 ? '  ↑' : '  ↓') : ''),
        onclick: () => { next.dir = next.key === k ? -next.dir : k === 'family' ? 1 : -1; next.key = k; draw(); }})));
    draw();
    box.append(h('button', {className: 'opt on', textContent: 'Tout réinitialiser', onclick: () => { reset = true; close(); }}),
      sorting, checks('Nationalité', nats, 'nats', country), checks('Infos manquantes', ['Photo', 'Nationalité'], 'missing'),
      h('label', {}, h('input', {type: 'checkbox', checked: next.only, onchange: e => { next.only = e.target.checked; }}), 'Favoris seulement'));
  }, () => {
    if (reset) apply({});
    else if (JSON.stringify(next) !== before) apply(next);
  });
}

export async function personPage(query, id, openFilm) {
  const [[name, photo]] = await query('SELECT name, photo FROM person WHERE id=?', [id]);
  const nats = (await query('SELECT code FROM person_country WHERE person_id=? ORDER BY position', [id])).map(r => r[0]);
  const roles = await query('SELECT role, score, rank FROM calc_person WHERE person_id=? ORDER BY role DESC', [id]);
  const films = (await loadFilms(query)).filter(f => f.directors.includes(name) || f.actors.includes(name))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const count = new Map();
  films.forEach(f => f.genres.forEach(g => count.set(g, (count.get(g) ?? 0) + 1)));
  const most = Math.max(0, ...count.values());
  return [picture(photo, 'hero'),
    h('h2', {textContent: [name, ...nats.map(c => country(c).split(' ')[0])].join(' ')}),
    ...roles.map(([role, score, rank]) => h('div', {className: 'pair'}, h('span', {textContent: ROLE[role]}),
      h('b', {textContent: score == null ? 'non classé' : `${fixed(score)} (${rank}e)`}))),
    h('p', {textContent: 'Genre favori : ' + ([...count].filter(c => c[1] === most).map(c => c[0]).join(', ') || '–')}),
    h('h3', {textContent: 'Films'}),
    h('div', {className: 'cast'}, ...films.map(f => {
      const poster = picture(f.poster, f.score == null ? 'bw' : '');
      poster.append(badges(f), h('span', {className: 'year', textContent: f.score == null ? '' : f.seen ?? 'Inc.'}),
        h('span', {className: 'low', textContent: note(f.score)}));
      return h('div', {className: 'mini', onclick: () => openFilm(f.id)}, poster, marquee(f.year ? `${f.title} (${f.year})` : f.title));
    }))];
}

export async function personEdit(query, id, save) {
  const countries = (await query('SELECT code FROM person_country WHERE person_id=? ORDER BY position', [id])).map(r => r[0]);
  const frequent = (await query('SELECT code FROM person_country GROUP BY code ORDER BY COUNT(*) DESC LIMIT 8')).map(r => r[0]);
  const file = h('input', {type: 'file', accept: 'image/*'});
  panel((box, close) => box.append(h('label', {}, 'Photo', file),
    editor('Nationalités', countries, {pool: allCountries(), start: frequent, label: country, create: false, placeholder: 'Écris un pays…'}),
    h('button', {className: 'opt on', textContent: 'Enregistrer', onclick: async () => {
      let photo = null;
      if (file.files[0]) await putImage(photo = `people/u${Date.now()}.jpg`, await shrink(file.files[0]));
      close();
      save({id, photo, countries});
    }})));
}
