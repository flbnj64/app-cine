import {h, marquee, picture, panel} from '../ui/dom.js';
import {loadFilms, note, color, country, marks} from './films.js';
import {FLOORS} from '../core/scores.js';

export function anchorPanel(film, save) {
  panel((box, close) => box.append(h('p', {textContent: 'Ancrer au minimum en :'}),
    ...[null, ...Object.keys(FLOORS)].map(level => h('button', {
      className: film.anchor === level ? 'opt on' : 'opt', textContent: level ?? 'Aucune ancre',
      disabled: level != null && !(film.score >= FLOORS[level]),
      onclick: () => { close(); save(level); }}))));
}

const section = (title, ...children) => h('section', {}, h('h3', {textContent: title}), ...children);

export async function filmPage(query, id, openPerson, openTag) {
  const f = (await loadFilms(query)).find(x => x.id === id);
  if (!f) return [h('p', {textContent: 'Ce film a été supprimé.'})];
  const people = await query(`SELECT p.id, p.name, p.photo, c.role, cp.score FROM credit c
    JOIN person p ON p.id=c.person_id
    LEFT JOIN calc_person cp ON cp.person_id=p.id AND cp.role=c.role
    WHERE c.film_id=? ORDER BY c.position`, [id]);
  const of = role => people.filter(p => p[3] === role);
  const hero = picture(f.poster, 'hero' + (f.score == null ? ' bw' : ''));
  hero.append(marks(f));
  if (f.score != null) hero.append(h('span', {className: 'year', textContent: f.seen ?? 'Inconnue'}));
  const head = h('div', {className: 'head'},
    h('div', {className: 'grow'}, marquee(f.year ? `${f.title} (${f.year})` : f.title, 'big')),
    h('div', {className: 'mark'}, h('b', {textContent: f.score == null ? '–' : (f.score / 10000).toFixed(4)}),
      h('i', {textContent: f.rank ? `(${f.rank}e)` : 'à voir'})));
  head.style.setProperty('--tier', color(f));
  return [hero, head,
    section('Réalisation', ...of('director').map(([pid, name, photo, , score]) => h('div', {className: 'who', onclick: () => openPerson(pid)},
      picture(photo, 'face'), h('div', {}, h('div', {textContent: name}),
        h('small', {className: 'muted', textContent: score == null ? 'non classé' : score.toFixed(2)}))))),
    section('Pays', h('p', {textContent: f.countries.map(country).join(' · ') || '–'})),
    section('Genres', h('p', {textContent: f.genres.join(' · ') || '–'})),
    f.tags.length ? section('Étiquettes', h('div', {className: 'chips'}, ...f.tags.map(t =>
      h('button', {textContent: t, onclick: () => openTag(t)})))) : '',
    section('Acteurs', h('div', {className: 'cast'}, ...of('actor').map(([pid, name, photo]) =>
      h('div', {onclick: () => openPerson(pid)}, picture(photo, 'face'), h('small', {textContent: name})))))];
}
