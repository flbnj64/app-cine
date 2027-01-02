import {h, picture, marquee} from '../ui/dom.js';
import {loadFilms} from './films.js';

// Fiches incomplètes, une par écran.
export const completeState = {kind: 'films', at: 0};

export async function completeView(query, editFilm, editPerson) {
  let items;
  if (completeState.kind === 'films') {
    items = (await loadFilms(query)).filter(f => f.score != null).map(f => ({
      id: f.id, name: f.title + (f.year ? ` (${f.year})` : ''), image: f.poster, weight: f.score,
      missing: [['Affiche', f.poster], ['Année de sortie', f.year], ['Réalisateur', f.directors.length],
        ['Acteurs', f.actors.length], ['Genres', f.genres.length], ['Pays', f.countries.length]].filter(x => !x[1]).map(x => x[0])}));
  } else {
    items = (await query(`SELECT p.id, p.name, p.photo, MAX(c.n_rated),
      EXISTS(SELECT 1 FROM person_country n WHERE n.person_id=p.id) FROM person p
      JOIN calc_person c ON c.person_id=p.id GROUP BY p.id HAVING MAX(c.n_rated)>0`))
      .map(([id, name, photo, n, nat]) => ({id, name, image: photo, weight: n,
        missing: [['Photo', photo], ['Nationalité', nat]].filter(x => !x[1]).map(x => x[0])}));
  }
  items = items.filter(x => x.missing.length).sort((a, b) => b.weight - a.weight);
  if (!items.length) return [h('p', {textContent: 'Rien à compléter.'})];
  const reel = h('div', {className: 'reel'}, ...items.map((x, i) => h('section', {className: 'slide todo'},
    h('p', {className: 'muted', textContent: `${i + 1} / ${items.length} · glisse pour passer`}),
    picture(x.image, 'tall'), marquee(x.name, 'bold'), h('p', {className: 'ko', textContent: 'Manque : ' + x.missing.join(', ')}),
    h('button', {className: 'block', textContent: 'Compléter',
      onclick: () => completeState.kind === 'films' ? editFilm(x.id) : editPerson(x.id)}))));
  reel.onscroll = () => { completeState.at = Math.round(reel.scrollTop / reel.clientHeight); };
  const at = completeState.at;
  requestAnimationFrame(() => { reel.scrollTop = at * reel.clientHeight; });
  return [reel];
}
