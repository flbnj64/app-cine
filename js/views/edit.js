import {h} from '../ui/dom.js';
import {putImage} from '../io/images.js';
import {country, loadFilms} from './films.js';
import {FLOORS} from '../core/scores.js';

// Liste ordonnée : monter, descendre, retirer, ajouter avec suggestions.
function editor(title, values, suggestions, label = v => v, parse = v => v) {
  const list = h('div'), id = 'l' + title;
  const draw = () => list.replaceChildren(...values.map((v, i) => {
    const act = (text, fn) => h('button', {type: 'button', textContent: text, onclick: () => { fn(); draw(); }});
    return h('div', {className: 'item'}, h('span', {textContent: label(v)}),
      act('↑', () => i && values.splice(i - 1, 2, v, values[i - 1])),
      act('↓', () => i < values.length - 1 && values.splice(i, 2, values[i + 1], v)),
      act('✕', () => values.splice(i, 1)));
  }));
  const input = h('input', {placeholder: 'Ajouter…'});
  input.setAttribute('list', id);
  input.onchange = () => {
    const v = parse(input.value.trim());
    if (v && !values.includes(v)) values.push(v);
    input.value = '';
    draw();
  };
  draw();
  return h('section', {}, h('h3', {textContent: title}), list, input,
    h('datalist', {id}, ...suggestions.map(s => h('option', {value: label(s)}))));
}

async function shrink(file) {
  const img = await createImageBitmap(file), w = Math.min(342, img.width);
  const canvas = h('canvas', {width: w, height: Math.round(img.height * w / img.width)});
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(ok => canvas.toBlob(b => b.arrayBuffer().then(ok), 'image/jpeg', 0.85));
}

export async function editForm(query, id, onTitle) {
  const films = await loadFilms(query);
  const f = films.find(x => x.id === id) ?? {title: '', directors: [], actors: [], genres: [], countries: []};
  const draft = {id: id ?? null, directors: [...f.directors], actors: [...f.actors], genres: [...f.genres], countries: [...f.countries]};
  const field = (text, value, mode) => {
    const input = h('input', {value: value ?? '', inputMode: mode ?? 'text'});
    return [h('label', {}, text, input), input];
  };
  const score = f.score == null ? '' : String(f.score / 10000);
  const [titleRow, title] = field('Titre', f.title);
  const [yearRow, year] = field('Année de sortie', f.year, 'numeric');
  const [seenRow, seen] = field('Année de visionnage', f.seen, 'numeric');
  const [noteRow, grade] = field('Note sur 10 (vide = à voir)', score, 'decimal');
  title.oninput = () => onTitle(!!title.value.trim());
  const photo = h('input', {type: 'file', accept: 'image/*'});
  const names = (await query('SELECT name FROM person ORDER BY name')).map(r => r[0]);
  const used = key => [...new Set(films.flatMap(x => x[key]))].sort();
  const codes = used('countries');
  const form = h('form', {onsubmit: e => e.preventDefault()}, titleRow, h('label', {}, 'Affiche', photo), yearRow, seenRow, noteRow,
    editor('Réalisateurs', draft.directors, names), editor('Acteurs', draft.actors, names),
    editor('Genres', draft.genres, used('genres')),
    editor('Pays', draft.countries, codes, country, v => codes.find(c => country(c) === v)));
  form.read = async () => {
    const number = (input, min, max) => {
      const t = input.value.trim().replace(',', '.');
      if (!t) return null;
      if (!(+t >= min && +t <= max)) throw new Error('Valeur hors limites : ' + t);
      return +t;
    };
    const n = number(grade, 0, 10);
    const out = {...draft, title: title.value.trim(), year: number(year, 1880, 2100), seen: number(seen, 1880, 2100),
      noteChanged: grade.value.trim() !== score, note: n == null ? null : Math.round(n * 10000)};
    if (f.anchor && out.noteChanged && (out.note == null || out.note < FLOORS[f.anchor])
        && !confirm(`Cette note retire l’ancre ${f.anchor}. Continuer ?`)) throw new Error('modification annulée');
    if (photo.files[0]) {
      out.poster = `posters/u${Date.now()}.jpg`;
      await putImage(out.poster, await shrink(photo.files[0]));
    }
    return out;
  };
  return form;
}
