import {h} from '../ui/dom.js';
import {tmdb, details, fetchFilm, yearOf, directorsOf} from '../io/tmdb.js';
import {putImage} from '../io/images.js';

// Ajout rapide : écrire, toucher la bonne proposition, passer au suivant.
export async function quickView(query, call, added) {
  const ids = new Set((await query('SELECT tmdb_id FROM film')).map(r => r[0]));
  const input = h('input', {type: 'search', className: 'frame title', placeholder: 'Titre du film', autocomplete: 'off'});
  const list = h('div'), log = h('div');
  let timer, latest = 0, queue = Promise.resolve();
  const add = (movie, label) => {
    ids.add(movie.id);
    input.value = '';
    list.replaceChildren();
    input.focus();
    const line = h('p', {className: 'muted', textContent: '… ' + label});
    log.prepend(line);
    queue = queue.then(async () => {
      try {
        await call('tmdbAdd', await fetchFilm(movie.id, putImage));
        line.textContent = '✓ ' + label;
        line.className = 'ok';
        await added();
      } catch (e) { ids.delete(movie.id); line.textContent = '✗ ' + label; line.className = 'ko'; alert(e.message); }
    });
  };
  input.oninput = () => {
    clearTimeout(timer);
    const typed = input.value.trim(), turn = ++latest;
    if (typed.length < 2) return list.replaceChildren();
    timer = setTimeout(async () => {
      try {
        const found = (await tmdb('/search/movie', {query: typed})).results.slice(0, 6);
        const full = await Promise.all(found.map(r => details(r.id)));
        if (turn !== latest) return;
        list.replaceChildren(...full.map(m => {
          const label = `${m.title} (${yearOf(m) ?? '?'}) — ${directorsOf(m).map(d => d.name).join(', ') || '?'}`;
          return h('button', {className: 'result', disabled: ids.has(m.id), textContent: label + (ids.has(m.id) ? ' · déjà là' : ''),
            onclick: () => add(m, label)});
        }));
      } catch (e) { alert(e.message); }
    }, 450);
  };
  return [input, list, log];
}
