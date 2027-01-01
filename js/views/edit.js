import {h} from '../ui/dom.js';
import {putImage} from '../io/images.js';
import {country, loadFilms} from './films.js';
import {FLOORS} from '../core/scores.js';
import {suggester} from '../ui/suggest.js';

// Liste ordonnée : monter, descendre, retirer, ajouter avec propositions.
export function editor(title, values, options) {
  const list = h('div'), label = options.label ?? (v => v);
  const draw = () => list.replaceChildren(...values.map((v, i) => {
    const act = (text, fn) => h('button', {type: 'button', textContent: text, onclick: () => { fn(); draw(); }});
    return h('div', {className: 'item'}, h('span', {textContent: label(v)}),
      act('↑', () => i && values.splice(i - 1, 2, v, values[i - 1])),
      act('↓', () => i < values.length - 1 && values.splice(i, 2, values[i + 1], v)),
      act('✕', () => values.splice(i, 1)));
  }));
  draw();
  const add = v => { if (!values.includes(v)) values.push(v); draw(); options.added?.(v); };
  const section = h('section', {}, h('h3', {textContent: title}), list, suggester({...options, pick: add}));
  section.redraw = draw;
  return section;
}

// Tous les codes pays connus du téléphone.
export function allCountries() {
  const names = new Intl.DisplayNames('fr', {type: 'region', fallback: 'none'});
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  return letters.flatMap(a => letters.map(b => a + b)).filter(c => names.of(c) && !['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB'].includes(c));
}

export async function shrink(file) {
  const img = await createImageBitmap(file), w = Math.min(342, img.width);
  const canvas = h('canvas', {width: w, height: Math.round(img.height * w / img.width)});
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(ok => canvas.toBlob(b => b.arrayBuffer().then(ok), 'image/jpeg', 0.85));
}

export async function editForm(query, id, onTitle) {
  const films = await loadFilms(query);
  const f = films.find(x => x.id === id) ?? {title: '', directors: [], actors: [], genres: [], countries: [], tags: []};
  const draft = {id: id ?? null, directors: [...f.directors], actors: [...f.actors], genres: [...f.genres], countries: [...f.countries], tags: [...f.tags]};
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
  // Films voisins de la note saisie, pour se situer.
  const near = h('div', {className: 'near', hidden: true});
  const ranked = films.filter(x => x.score != null && x.id !== id).sort((a, b) => b.score - a.score);
  const place = (i, step) => {
    const other = ranked[i + step]?.score ?? (step < 0 ? 100000 : 0);
    grade.value = String(Math.round((ranked[i].score + other) / 2) / 10000);
    around();
  };
  const around = () => {
    const v = parseFloat(grade.value.replace(',', '.'));
    near.hidden = !(v >= 0 && v <= 10);
    if (near.hidden) return;
    let at = ranked.findIndex(x => x.score <= v * 10000);
    if (at < 0) at = ranked.length;
    const here = h('div', {className: 'here', textContent: `▶ ${title.value || 'Ce film'} : ${v}`});
    const start = Math.max(0, at - 25);
    const items = ranked.slice(start, at + 25).map((x, k) => h('div', {className: 'item'},
      h('span', {textContent: `${(x.score / 10000).toFixed(2)}  ${x.title}`}),
      h('button', {type: 'button', textContent: '↑', ariaLabel: 'Juste au-dessus', onclick: () => place(start + k, -1)}),
      h('button', {type: 'button', textContent: '↓', ariaLabel: 'Juste en dessous', onclick: () => place(start + k, 1)})));
    items.splice(at - start, 0, here);
    near.replaceChildren(...items);
    near.scrollTop = here.offsetTop - near.offsetTop - 90;
  };
  grade.oninput = grade.onfocus = around;
  const photo = h('input', {type: 'file', accept: 'image/*'});
  const people = await query('SELECT name, nationality FROM person ORDER BY name');
  const names = people.map(p => p[0]), nationality = new Map(people);
  const ranked2 = key => {
    const n = new Map();
    films.forEach(x => x[key].forEach(v => n.set(v, (n.get(v) ?? 0) + 1)));
    return [...n].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  };
  const genres = ranked2('genres');
  const countries = editor('Pays', draft.countries, {pool: allCountries(), start: ranked2('countries').slice(0, 8),
    label: country, create: false, placeholder: 'Chercher un pays…'});
  const form = h('form', {onsubmit: e => e.preventDefault()}, titleRow, h('label', {}, 'Affiche', photo), yearRow, seenRow, near, noteRow,
    editor('Réalisateurs', draft.directors, {pool: names, added: name => {
      // Pays prérempli avec la nationalité du réalisateur, s’il n’y en a aucun.
      const code = nationality.get(name);
      if (code && !draft.countries.length) { draft.countries.push(code); countries.redraw(); }
    }}),
    editor('Acteurs', draft.actors, {pool: names}),
    editor('Genres', draft.genres, {pool: genres, start: genres}),
    editor('Étiquettes (sagas, thèmes)', draft.tags, {pool: ranked2('tags'), start: ranked2('tags')}), countries);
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
