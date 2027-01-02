import {h, picture, panel} from '../ui/dom.js';
import {putImage} from '../io/images.js';
import {country, loadFilms} from './films.js';
import {FLOORS} from '../core/scores.js';
import {suggester} from '../ui/suggest.js';

export function allCountries() {
  const names = new Intl.DisplayNames('fr', {type: 'region', fallback: 'none'}), letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  return letters.flatMap(a => letters.map(b => a + b)).filter(c => names.of(c) && !['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB'].includes(c));
}
export async function shrink(file) {
  const img = await createImageBitmap(file), w = Math.min(342, img.width);
  const canvas = h('canvas', {width: w, height: Math.round(img.height * w / img.width)});
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise(ok => canvas.toBlob(b => b.arrayBuffer().then(ok), 'image/jpeg', 0.85));
}

// Affiche ou photo assombrie, avec un gros crayon pour la changer.
function photoPicker(path) {
  const input = h('input', {type: 'file', accept: 'image/*', hidden: true});
  const hero = picture(path, 'hero dim');
  hero.append(h('label', {className: 'pencil'}, '✎', input));
  input.onchange = () => { if (input.files[0]) hero.style.backgroundImage = `url(${URL.createObjectURL(input.files[0])})`; };
  return [hero, input];
}
const field = (cls, value, placeholder, mode = 'text') =>
  h('input', {className: 'frame ' + cls, value: value ?? '', placeholder, inputMode: mode, ariaLabel: placeholder});
const plus = (title, options, add) => h('button', {type: 'button', className: 'plus', textContent: '+', ariaLabel: 'Ajouter : ' + title,
  onclick: () => panel((box, close) => {
    box.append(h('p', {textContent: title}), suggester({...options, pick: v => { close(); add(v); }}));
    setTimeout(() => box.querySelector('input').focus());
  })});

// Liste modifiable : ✕ pour retirer, appui maintenu puis glisser pour déplacer.
function tiles(values, cls, render, title, options, added) {
  const box = h('div', {className: cls});
  let from = null, timer;
  const draw = () => box.replaceChildren(...values.map((v, i) => {
    const tile = h('div', {className: 'tile'}, ...render(v),
      h('button', {type: 'button', className: 'cross', textContent: '✕', onclick: () => { values.splice(i, 1); draw(); }}));
    tile.dataset.i = i;
    tile.onpointerdown = e => {
      if (e.target.closest('.cross')) return;
      timer = setTimeout(() => { from = i; draw(); }, 400);
      const end = () => { clearTimeout(timer); document.removeEventListener('pointermove', move);
        if (from != null) { from = null; draw(); } };
      const move = ev => {
        if (from == null) { if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 10) clearTimeout(timer); return; }
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.tile');
        if (!over || over.parentNode !== box || +over.dataset.i === from) return;
        const [item] = values.splice(from, 1);
        values.splice(from = +over.dataset.i, 0, item);
        draw();
      };
      document.addEventListener('pointermove', move);
      for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, end, {once: true});
    };
    if (from === i) tile.classList.add('lifted');
    return tile;
  }), plus(title, options, v => { if (!values.includes(v)) values.push(v); added?.(v); draw(); }));
  box.addEventListener('touchmove', e => { if (from != null) e.preventDefault(); }, {passive: false});
  box.redraw = draw;
  draw();
  return box;
}
const section = (title, body) => h('section', {}, h('h3', {textContent: title}), body);
const countryChips = (values, start) => tiles(values, 'chips edit', c => [h('span', {textContent: country(c)})],
  'Pays', {pool: allCountries(), start, label: country, create: false, placeholder: 'Écris un pays…'});

export async function editPage(query, id, onTitle, onDelete) {
  const films = await loadFilms(query);
  const f = films.find(x => x.id === id) ?? {title: '', directors: [], actors: [], genres: [], countries: [], tags: []};
  const draft = {id: id ?? null, directors: [...f.directors], actors: [...f.actors], genres: [...f.genres], countries: [...f.countries], tags: [...f.tags]};
  const people = await query('SELECT name, photo, nationality FROM person ORDER BY name');
  const names = people.map(p => p[0]), photos = new Map(people.map(p => [p[0], p[1]])), nats = new Map(people.map(p => [p[0], p[2]]));
  const ranked = key => {
    const n = new Map();
    films.forEach(x => x[key].forEach(v => n.set(v, (n.get(v) ?? 0) + 1)));
    return [...n].sort((a, b) => b[1] - a[1]).map(e => e[0]);
  };
  const score = f.score == null ? '' : String(f.score / 10000);
  const [hero, file] = photoPicker(f.poster);
  const seen = field('seen', f.seen, 'Vu en', 'numeric'), title = field('title', f.title, 'Titre');
  const year = field('year', f.year, 'Sortie', 'numeric'), grade = field('grade', score, 'Note', 'decimal');
  hero.append(seen);
  const warning = h('p', {className: 'ko'});
  const key = t => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
  const twin = () => id == null && films.find(x => key(x.title) === key(title.value) && key(title.value));
  title.oninput = () => {
    onTitle(!!title.value.trim());
    const t = twin();
    warning.textContent = t ? `Déjà dans ta base : ${t.title}${t.year ? ` (${t.year})` : ''}` : '';
  };

  // Films voisins de la note saisie, pour se situer.
  const near = h('div', {className: 'near', hidden: true});
  const others = films.filter(x => x.score != null && x.id !== id).sort((a, b) => b.score - a.score);
  const place = (i, step) => {
    const other = others[i + step]?.score ?? (step < 0 ? 100000 : 0);
    grade.value = String(Math.round((others[i].score + other) / 2) / 10000);
    around();
  };
  const around = () => {
    const v = parseFloat(grade.value.replace(',', '.'));
    near.hidden = !(v >= 0 && v <= 10);
    if (near.hidden) return;
    let at = others.findIndex(x => x.score <= v * 10000);
    if (at < 0) at = others.length;
    const here = h('div', {className: 'here', textContent: `▶ ${title.value || 'Ce film'} : ${v}`});
    const start = Math.max(0, at - 25);
    const items = others.slice(start, at + 25).map((x, k) => h('div', {className: 'item'},
      h('span', {textContent: `${(x.score / 10000).toFixed(2)}  ${x.title}`}),
      h('button', {type: 'button', textContent: '↑', ariaLabel: 'Juste au-dessus', onclick: () => place(start + k, -1)}),
      h('button', {type: 'button', textContent: '↓', ariaLabel: 'Juste en dessous', onclick: () => place(start + k, 1)})));
    items.splice(at - start, 0, here);
    near.replaceChildren(...items);
    near.scrollTop = here.offsetTop - near.offsetTop - 90;
  };
  grade.oninput = grade.onfocus = around;

  const face = name => [picture(photos.get(name), 'face'), h('small', {textContent: name})];
  const countries = countryChips(draft.countries, ranked('countries').slice(0, 8));
  const person = (key, cls, label) => tiles(draft[key], cls, face, label, {pool: names}, key === 'directors' ? name => {
    const code = nats.get(name);
    if (code && !draft.countries.length) { draft.countries.push(code); countries.redraw(); }
  } : null);
  const words = (key, label) => tiles(draft[key], 'chips edit', v => [h('span', {textContent: v})], label,
    {pool: ranked(key), start: ranked(key)});

  const form = h('form', {onsubmit: e => e.preventDefault()}, hero,
    h('div', {className: 'head'}, h('div', {className: 'grow'}, title, year), grade), warning, near,
    section('Réalisation', person('directors', 'cast edit', 'Réalisateur')),
    section('Pays', countries), section('Genres', words('genres', 'Genre')),
    section('Étiquettes', words('tags', 'Étiquette')), section('Acteurs', person('actors', 'cast edit', 'Acteur')),
    h('p', {className: 'muted', textContent: 'Maintiens une personne puis glisse pour changer sa place.'}),
    id != null ? h('button', {type: 'button', className: 'danger', textContent: 'Supprimer', onclick: () => onDelete(id, f.title)}) : '');
  form.read = async () => {
    const number = (input, min, max) => {
      const t = input.value.trim().replace(',', '.');
      if (!t) return null;
      if (!(+t >= min && +t <= max)) throw new Error('Valeur hors limites : ' + t);
      return +t;
    };
    const t = twin();
    if (t && !confirm(`« ${t.title} » existe déjà. Ajouter quand même ?`)) throw new Error('ajout annulé');
    const n = number(grade, 0, 10);
    const out = {...draft, title: title.value.trim(), year: number(year, 1880, 2100), seen: number(seen, 1880, 2100),
      noteChanged: grade.value.trim() !== score, note: n == null ? null : Math.round(n * 10000)};
    if (f.anchor && out.noteChanged && (out.note == null || out.note < FLOORS[f.anchor])
        && !confirm(`Cette note retire l’ancre ${f.anchor}. Continuer ?`)) throw new Error('modification annulée');
    if (file.files[0]) await putImage(out.poster = `posters/u${Date.now()}.jpg`, await shrink(file.files[0]));
    return out;
  };
  return form;
}

export async function personEditPage(query, id) {
  const [[name, photo]] = await query('SELECT name, photo FROM person WHERE id=?', [id]);
  const countries = (await query('SELECT code FROM person_country WHERE person_id=? ORDER BY position', [id])).map(r => r[0]);
  const frequent = (await query('SELECT code FROM person_country GROUP BY code ORDER BY COUNT(*) DESC LIMIT 8')).map(r => r[0]);
  const [hero, file] = photoPicker(photo);
  const input = field('title', name, 'Nom');
  const form = h('form', {onsubmit: e => e.preventDefault()}, hero, input, section('Nationalités', countryChips(countries, frequent)));
  form.read = async () => {
    const out = {id, name: input.value.trim(), photo: null, countries};
    if (!out.name) throw new Error('Le nom est obligatoire');
    if (file.files[0]) await putImage(out.photo = `people/u${Date.now()}.jpg`, await shrink(file.files[0]));
    return out;
  };
  return form;
}
