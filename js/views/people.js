import {h, marquee, picture, panel} from '../ui/dom.js';
import {loadFilms, note, country, scrubber} from './films.js';
import {putImage} from '../io/images.js';
import {shrink} from './edit.js';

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
  const own = byName(role + 's');
  return (await query(`SELECT p.id, name, family_name, nationality, photo, n_films, score FROM person p
    JOIN calc_person c ON c.person_id=p.id WHERE role=?`, [role])).map(([id, name, family, nat, photo, n, score]) =>
    ({id, name, family, nat, photo, n, score, films: (own.get(name) ?? []).toSorted((a, b) => (b.score ?? -1) - (a.score ?? -1))}));
}

export const favorites = async query =>
  new Set(JSON.parse((await query("SELECT value FROM setting WHERE key='favorites'"))[0]?.[0] ?? '[]'));

export async function peopleView(query, view, open) {
  const fav = await favorites(query);
  const {key = 'score', dir = -1, nats = [], only = false} = view;
  const people = (await list(query, peopleState.role)).filter(p => (!nats.length || nats.includes(p.nat)) && (!only || fav.has(p.id)));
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
  const next = {key: 'score', dir: -1, nats: [], only: false, ...structuredClone(view)};
  const nats = (await query('SELECT nationality, COUNT(*) FROM person WHERE nationality IS NOT NULL GROUP BY 1 ORDER BY 2 DESC')).map(r => r[0]);
  panel((box, close) => {
    const done = v => { close(); apply(v); };
    box.append(h('button', {className: 'opt on', textContent: 'Tout réinitialiser', onclick: () => done({})}),
      ...[['score', 'Score'], ['n', 'Nombre de films'], ['family', 'Nom de famille']].map(([k, label]) => h('button', {
        className: next.key === k ? 'opt on' : 'opt', textContent: label + (next.key === k ? (next.dir > 0 ? '  ↑' : '  ↓') : ''),
        onclick: () => done({...next, key: k, dir: next.key === k ? -next.dir : k === 'family' ? 1 : -1})})),
      h('label', {}, h('input', {type: 'checkbox', checked: next.only, onchange: e => { next.only = e.target.checked; }}), 'Favoris seulement'),
      h('details', {}, h('summary', {textContent: 'Nationalité'}), h('div', {className: 'sub'}, ...nats.map(c => h('label', {},
        h('input', {type: 'checkbox', checked: next.nats.includes(c), onchange: () => {
          next.nats = next.nats.includes(c) ? next.nats.filter(x => x !== c) : [...next.nats, c];
        }}), country(c))))),
      h('button', {className: 'opt on', textContent: 'Appliquer', onclick: () => done(next)}));
  });
}

export async function personPage(query, id, openFilm) {
  const [[name, photo, nat]] = await query('SELECT name, photo, nationality FROM person WHERE id=?', [id]);
  const roles = await query('SELECT role, score, rank FROM calc_person WHERE person_id=? ORDER BY role DESC', [id]);
  const films = (await loadFilms(query)).filter(f => f.directors.includes(name) || f.actors.includes(name))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const count = new Map();
  films.forEach(f => f.genres.forEach(g => count.set(g, (count.get(g) ?? 0) + 1)));
  const most = Math.max(0, ...count.values());
  return [picture(photo, 'hero'),
    h('h2', {textContent: name + (nat ? ' ' + country(nat).split(' ')[0] : '')}),
    ...roles.map(([role, score, rank]) => h('div', {className: 'pair'}, h('span', {textContent: ROLE[role]}),
      h('b', {textContent: score == null ? 'non classé' : `${fixed(score)} (${rank}e)`}))),
    h('p', {textContent: 'Genre favori : ' + ([...count].filter(c => c[1] === most).map(c => c[0]).join(', ') || '–')}),
    h('h3', {textContent: 'Films'}),
    h('div', {className: 'cast'}, ...films.map(f => {
      const poster = picture(f.poster, f.score == null ? 'bw' : '');
      poster.append(h('span', {className: 'year', textContent: f.score == null ? '' : f.seen ?? 'Inc.'}),
        h('span', {className: 'low', textContent: note(f.score)}));
      return h('div', {className: 'mini', onclick: () => openFilm(f.id)}, poster, marquee(f.year ? `${f.title} (${f.year})` : f.title));
    }))];
}

export async function personEdit(query, id, save) {
  const [[nat]] = await query('SELECT nationality FROM person WHERE id=?', [id]);
  const code = h('input', {value: nat ?? '', maxLength: 2, placeholder: 'FR, US, GB…'});
  const file = h('input', {type: 'file', accept: 'image/*'});
  panel((box, close) => box.append(h('form', {}, h('label', {}, 'Photo', file), h('label', {}, 'Nationalité (code)', code)),
    h('button', {className: 'opt on', textContent: 'Enregistrer', onclick: async () => {
      let photo = null;
      if (file.files[0]) await putImage(photo = `people/u${Date.now()}.jpg`, await shrink(file.files[0]));
      close();
      save({id, photo, nationality: /^[a-z]{2}$/i.test(code.value) ? code.value.toUpperCase() : null});
    }})));
}
