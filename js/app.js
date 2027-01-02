import {createHistory} from './history.js';
import {readZip, writeZip} from './io/zip.js';
import {replaceImages, allImages} from './io/images.js';
import {h, forgetImages} from './ui/dom.js';
import {filmsView, sortPanel, displayPanel, loadFilms, resetFilms} from './views/films.js';
import {filmPage, anchorPanel} from './views/film.js';
import {editPage, personEditPage} from './views/edit.js';
import {peopleView, peopleSort, personPage, peopleState, favorites} from './views/people.js';
import {stats} from './views/data.js';
import {duelView, duelState} from './views/duel.js';
import {family} from './views/films.js';
import {initSelection, paint, toggle, stop, sel} from './ui/selection.js';
import {completeView, completeState} from './views/complete.js';
import {quickView} from './views/many.js';
import {getKey, setKey, tmdb, candidates, completeFilm, personInfo, yearOf} from './io/tmdb.js';
import {putImage} from './io/images.js';
import {panel} from './ui/dom.js';

const $ = id => document.getElementById(id);
const ICONS = {
  back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7',
  films: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  people: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
  add: 'M12 5v14M5 12h14', display: 'M4 4h12v12H4zM19 8v11H8', filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', pencil: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7', refresh: 'M20 11a8 8 0 10-2 6M20 4v7h-7', undo: 'M9 5L4 10l5 5M4 10h10a6 6 0 010 12',
  heart: 'M12 20C6 16 3 12.5 3 9a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 3.5-3 7-9 11z',
  anchor: 'M12 7a2 2 0 100-4 2 2 0 000 4zM12 7v14M5 13c0 5 4 8 7 8s7-3 7-8M8 11h8', data: 'M7 17a4 4 0 010-8 5 5 0 0110-1 4.5 4.5 0 011 9M9 21v-9M6 15l3-3 3 3M15 12v9M12 18l3 3 3-3',
  duel: 'M13 2L5 14h6l-1 8 8-12h-6z', export: 'M12 16V4M7 9l5-5 5 5M5 20h14', import: 'M12 4v12M7 11l5 5 5-5M5 20h14',
};
const TABS = [['films', 'Films'], ['people', 'Personnes'], ['add', 'Ajouter'], ['data', 'Données'], ['duel', 'Combat']];

const worker = new Worker(new URL('db/worker.js?v=15', import.meta.url), {type: 'module'});
const waiting = new Map();
let seq = 0, index = [], current;
worker.onmessage = ({data}) => {
  const p = waiting.get(data.id);
  waiting.delete(data.id);
  data.error ? p.ko(new Error(data.error.includes('ops[op]')
    ? 'js/db/worker.js n’est pas à jour : renvoie-le sur GitHub puis rouvre l’app.' : data.error)) : p.ok(data.result);
};
worker.onerror = () => { $('main').textContent = 'La base n’a pas démarré. Ferme l’app et rouvre-la.'; };
const call = (op, args) => new Promise((ok, ko) => { waiting.set(++seq, {ok, ko}); worker.postMessage({id: seq, op, args}); });
const query = (sql, bind) => call('query', {sql, bind});

const fold = t => t.toLowerCase().replaceAll('œ', 'oe').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const setting = async (key, value) => value === undefined
  ? (await query('SELECT value FROM setting WHERE key=?', [key]))[0]?.[0]
  : query('INSERT OR REPLACE INTO setting VALUES (?,?)', [key, String(value)]);
const loadIndex = async () => {
  index = (await query(`SELECT 'film', id, title, release_year, tier FROM film LEFT JOIN calc_film ON film_id=id
    UNION ALL SELECT 'person', id, name, NULL, NULL FROM person`))
    .map(([page, id, name, year, tier]) => ({page, id, name, key: fold(name),
      extra: page === 'film' ? ` (${year ?? '?'}/${tier ? family({tier}) : 'à voir'})` : ''}))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
};

const nav = createHistory(show);
const button = (name, onclick, label, extra = {}) => h('button',
  {innerHTML: `<svg viewBox="0 0 24 24"><path d="${ICONS[name]}"/></svg>`, onclick, ariaLabel: label, ...extra});
const search = h('input', {type: 'search', placeholder: 'Rechercher', oninput: suggest});

function suggest() {
  const q = fold(search.value.trim());
  const found = q.length < 2 ? [] : index.filter(x => x.key.includes(q));
  $('found').hidden = !found.length;
  $('found').replaceChildren(...found.map(x => h('li', {onclick: () => { search.value = ''; search.blur(); suggest(); nav.open(x.page, x.id); }},
    x.name + x.extra + ' ', h('i', {className: 'found-kind', textContent: x.page === 'person' ? 'personne' : 'film'}),
    // Pendant une sélection : cocher sans quitter la recherche.
    sel.ids && x.page === 'film' ? h('button', {className: 'add', textContent: sel.ids.has(x.id) ? '✓' : '+',
      onclick: e => { e.stopPropagation(); toggle(x.id); suggest(); }}) : '')));
}

function draw(entry, back, forward) {
  const left = [], right = [];
  if (entry.page === 'root' && entry.tab === 'films') {
    left.push(button('display', () => displayPanel(nav.refresh), 'Affichage'));
    right.push(button('filter', async () => sortPanel(await loadFilms(query), entry.view, nav.view), 'Trier et filtrer'));
  }
  if (entry.page === 'root' && entry.tab === 'data')
    right.push(button('export', prepare, 'Exporter'), button('import', () => $('pick').click(), 'Importer'));
  if (entry.page === 'root' && entry.tab === 'people') {
    left.push(button('swap', () => { peopleState.role = peopleState.role === 'director' ? 'actor' : 'director'; nav.refresh(); }, 'Réalisateurs ou acteurs'));
    right.push(button('filter', () => peopleSort(query, entry.view, nav.view), 'Trier et filtrer'));
  }
  if (entry.page === 'root' && entry.tab === 'data') {
    left.push(button('refresh', () => change('recentre', null, 'Recalculer : notes recentrées sur 5 et personnes sans film supprimées ?'), 'Actualiser'));
    left.push(button('undo', () => change('undoRecentre', null, 'Annuler le dernier recentrage ?'), 'Annuler le recentrage'));
  }
  if (entry.page === 'root' && entry.tab === 'duel') {
    left.push(button('undo', () => { duelState.slides = null; duelState.at = 0; change('undoDuel'); }, 'Annuler le duel'));
    right.push(button('swap', () => { duelState.mode = duelState.mode === 'random' ? 'optimal' : 'random'; duelState.slides = null; duelState.at = 0; nav.refresh(); }, 'Mode adversaire'));
  }
  const key = entry.page === 'person' ? 'favorites' : entry.page === 'film' ? 'fav_films' : null;
  if (key) {
    right.push(button('heart', async () => {
      const set = await favorites(query, key);
      set.delete(entry.id) || set.add(entry.id);
      await setting(key, JSON.stringify([...set]));
      await setting('changed_at', Date.now());
      resetFilms();
      nav.refresh();
    }, 'Favori', {id: 'fav'}));
    favorites(query, key).then(set => $('fav')?.classList.toggle('faved', set.has(entry.id)));
  }
  if (entry.page === 'person') right.push(button('pencil', () => nav.open('personEdit', entry.id), 'Modifier'));
  if (entry.page === 'complete') right.push(button('swap', () => {
    completeState.kind = completeState.kind === 'films' ? 'people' : 'films'; completeState.at = 0; nav.refresh(); }, 'Films ou personnes'));
  if (entry.page === 'film') right.push(button('anchor', () => anchor(entry.id), 'Ancrer'),
    button('pencil', () => nav.open('edit', entry.id), 'Modifier'));
  if (['edit', 'manual', 'personEdit'].includes(entry.page))
    right.push(button('save', () => saveFilm(entry), 'Enregistrer', {id: 'save', disabled: entry.page === 'manual'}));
  $('bar').replaceChildren(button('back', nav.back, 'Précédent', {disabled: !back}), ...left, search, ...right,
    button('forward', nav.forward, 'Suivant', {disabled: !forward}));
  $('tabs').replaceChildren(...TABS.map(([t, label]) =>
    button(t, () => nav.tab(t), label, {className: t === entry.tab ? 'on' : ''})));
}

async function content(entry) {
  const completion = run => h('button', {className: 'block', textContent: 'Compléter avec TMDB', onclick: async e => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Recherche…';
    try { await run(); } catch (error) { alert(error.message); }
    b.disabled = false;
    b.textContent = 'Compléter avec TMDB';
  }});
  if (entry.page === 'film') return [...await filmPage(query, entry.id, id => nav.open('person', id),
    tag => nav.push({tab: 'films', page: 'root', view: {filters: {tags: [tag]}}})), completion(() => autoFilm(entry.id))];
  if (entry.page === 'edit' || entry.page === 'manual')
    return [await editPage(query, entry.id, ok => { $('save').disabled = !ok; }, removeFilm)];
  if (entry.page === 'personEdit') return [await personEditPage(query, entry.id)];
  if (entry.tab === 'add' && entry.page === 'root') {
    const choice = (title, detail, onclick) => h('button', {className: 'choice', onclick}, h('b', {textContent: title}), h('small', {textContent: detail}));
    return [h('div', {className: 'choices'},
      choice('Ajout rapide', 'Écris le titre, TMDB fait le reste (internet)', () => {
        if (!navigator.onLine) return alert('Pas de connexion à internet.');
        if (!getKey()) return alert('Clé API TMDB manquante. Ajoute-la tout en bas de l’onglet Données.');
        nav.open('many');
      }),
      choice('Ajouter un film', 'Saisie à la main, sans internet', () => nav.open('manual')))];
  }
  if (entry.page === 'many') return quickView(query, call, async () => {
    await setting('changed_at', Date.now());
    resetFilms();
    forgetImages();
    await loadIndex();
  });
  if (entry.page === 'person') return [...await personPage(query, entry.id, id => nav.open('film', id)),
    completion(() => autoPerson(entry.id))];
  if (entry.page === 'complete') return completeView(query, id => nav.open('edit', id),
    id => nav.open('personEdit', id));
  if (entry.tab === 'data') {
    const info = await dataPage();
    const key = h('input', {type: 'password', placeholder: 'Clé API TMDB', value: getKey(), autocomplete: 'off'});
    const row = h('div', {className: 'keyrow'}, key, button('save', () => { setKey(key.value); alert(key.value.trim() ? 'Clé enregistrée sur cet iPhone.' : 'Clé supprimée.'); }, 'Enregistrer la clé'));
    return [...info.slice(0, 4), ...await stats(query, nav.refresh), ...info.slice(4), row];
  }
  if (entry.tab === 'people') return peopleView(query, entry.view, id => nav.open('person', id));
  if (entry.tab === 'duel') return duelView(query, call,
    async () => { await setting('changed_at', Date.now()); resetFilms(); });
  return filmsView(query, entry.view, id => nav.open('film', id));
}

async function saveFilm(entry) {
  try {
    const data = await $('main').querySelector('form').read();
    const person = entry.page === 'personEdit';
    const id = await call(person ? 'person' : 'save', data);
    await setting('changed_at', Date.now());
    resetFilms();
    forgetImages();
    await loadIndex();
    if (person && id !== entry.id) { alert('Ce nom existait déjà : les deux fiches sont fusionnées.'); nav.open('person', id); }
    else if (entry.page === 'manual') nav.open('film', id);
    else nav.back();
  } catch (e) { alert('Enregistrement impossible : ' + e.message); }
}

async function removeFilm(id, title) {
  if (!confirm(`Êtes-vous sûr de vouloir supprimer « ${title} » ?`)) return;
  await change('delete', id);
  nav.tab('films');
}

async function autoFilm(id) {
  const film = (await loadFilms(query)).find(f => f.id === id);
  const apply = async tmdbId => change('tmdbAdd', await completeFilm(film, tmdbId, query, putImage));
  const known = (await query('SELECT tmdb_id FROM film WHERE id=?', [id]))[0][0];
  if (known) return apply(known);
  const found = await candidates(film.title, film.year);
  if (!found.length) return alert('Aucun film trouvé sur TMDB.');
  if (found.length === 1) return apply(found[0].id);
  panel((box, close) => box.append(h('p', {textContent: 'Quel film ?'}), ...found.map(r => h('button', {className: 'result',
    textContent: `${r.title} (${yearOf(r) ?? '?'})`, onclick: async () => { close(); try { await apply(r.id); } catch (e) { alert(e.message); } }}))));
}

// Sélection : ne traite que les films où il manque quelque chose.
async function autoMany(ids) {
  if (!navigator.onLine) return alert('Pas de connexion à internet.');
  if (!getKey()) return alert('Clé API TMDB manquante. Ajoute-la tout en bas de l’onglet Données.');
  const noPhoto = new Set((await query('SELECT name FROM person WHERE photo IS NULL')).map(r => r[0]));
  const targets = (await loadFilms(query)).filter(f => ids.includes(f.id) && (!f.poster || !f.year
    || [f.directors, f.actors, f.genres, f.countries].some(list => !list.length)
    || [...f.directors, ...f.actors].some(n => noPhoto.has(n))));
  if (!targets.length) return alert('Rien à compléter dans la sélection.');
  stop();
  const status = document.body.appendChild(h('div', {className: 'progress'}));
  const skipped = [];
  let done = 0;
  for (const [i, film] of targets.entries()) {
    status.textContent = `Complément ${i + 1} / ${targets.length} : ${film.title}`;
    try {
      let id = (await query('SELECT tmdb_id FROM film WHERE id=?', [film.id]))[0][0];
      if (!id) {
        const found = await candidates(film.title, film.year);
        if (found.length !== 1) { skipped.push(film.title); continue; }
        id = found[0].id;
      }
      await call('tmdbAdd', await completeFilm(film, id, query, putImage));
      done++;
    } catch (e) { alert(e.message); break; }
  }
  status.remove();
  await setting('changed_at', Date.now());
  resetFilms();
  forgetImages();
  await loadIndex();
  alert(`${done} film(s) complété(s).` + (skipped.length ? ` À faire sur leur fiche (plusieurs résultats) : ${skipped.join(', ')}.` : ''));
  nav.refresh();
}

async function autoPerson(id) {
  const [[name, known]] = await query('SELECT name, tmdb_id FROM person WHERE id=?', [id]);
  const tmdbId = known ?? (await tmdb('/search/person', {query: name})).results.find(r => fold(r.name) === fold(name))?.id;
  if (!tmdbId) return alert('Personne introuvable sur TMDB.');
  await change('personInfo', [await personInfo(name, tmdbId, putImage)]);
}

async function change(op, args, question) {
  if (question && !confirm(question)) return;
  try {
    await call(op, args);
    await setting('changed_at', Date.now());
    resetFilms();
    forgetImages();
    await loadIndex();
    nav.refresh();
  } catch (e) { alert(e.message); }
}

async function anchor(id) {
  const film = (await loadFilms(query)).find(f => f.id === id);
  anchorPanel(film, async level => {
    try {
      await call('anchor', {id, level});
      await setting('changed_at', Date.now());
      resetFilms();
      nav.refresh();
    } catch (e) { alert('Ancre impossible : ' + e.message); }
  });
}

async function show(entry, back, forward) {
  current = entry;
  draw(entry, back, forward);
  $('main').replaceChildren(...[1, 2, 3, 4, 5].map(() => h('div', {className: 'sk'})));
  try {
    const nodes = await content(entry);
    if (current !== entry) return;
    $('main').replaceChildren(...nodes);
    scrollTo(0, entry.scroll);
    paint();
  } catch (e) { $('main').textContent = 'Erreur : ' + e.message; }
}

async function dataPage() {
  const [[films, rated]] = await query('SELECT COUNT(*), COUNT(score_base) FROM film');
  const [[people]] = await query('SELECT COUNT(*) FROM person');
  const last = +(await setting('last_export') ?? 0), changed = +(await setting('changed_at') ?? 0);
  const late = changed > last && Date.now() - (last || changed) > 7 * 864e5;
  return [h('p', {textContent: `${films} films, ${rated} notés, ${people} personnes.`}),
    h('p', {className: late ? 'ko' : 'muted', textContent: (last
      ? `Dernière sauvegarde : ${new Date(last).toLocaleDateString('fr-FR')}` : 'Jamais sauvegardé.')
      + (late ? ' Pense à exporter.' : '')}),
    h('div', {id: 'out'}),
    h('button', {className: 'block', textContent: 'Compléter les infos manquantes',
      onclick: () => nav.push({tab: 'data', page: 'complete', view: {}})}),
    h('p', {className: 'muted', textContent: 'En haut : flèche montante pour sauvegarder, descendante pour restaurer.'}),
    h('p', {className: 'muted', textContent: 'Données et images : TMDB. Cette application n’est ni approuvée ni certifiée par TMDB.'})];
}

// Deux temps : iOS n’autorise le partage qu’au moment d’un appui.
async function prepare() {
  const out = $('out');
  if (!out) return;
  out.textContent = 'Préparation…';
  try {
    const {data, calc} = await call('dump');
    const day = new Date().toISOString().slice(0, 10);
    const bytes = new TextEncoder();
    const file = new File([writeZip([{name: 'donnees.sql', data: bytes.encode(data)},
      {name: 'calcul.sql', data: bytes.encode(calc)}, ...await allImages()])], `cinema-sauvegarde-${day}.zip`, {type: 'application/zip'});
    out.replaceChildren(h('button', {className: 'block', textContent: 'Partager ' + file.name, onclick: () => share(file)}));
  } catch (e) { out.textContent = 'Export impossible : ' + e.message; }
}

async function share(file) {
  try {
    if (navigator.canShare?.({files: [file]})) await navigator.share({files: [file]});
    else h('a', {href: URL.createObjectURL(file), download: file.name}).click();
    if (file.name.startsWith('cinema-sauvegarde')) await setting('last_export', Date.now());
  } catch (e) { if (e.name !== 'AbortError') alert('Partage impossible : ' + e.message); }
}

// Accepte la sauvegarde unique, ou les anciens donnees.sql et images.zip.
$('pick').onchange = async () => {
  const files = [...$('pick').files];
  $('pick').value = '';
  const sqlFile = files.find(f => /\.(sql|txt)$/i.test(f.name)), zip = files.find(f => /\.zip$/i.test(f.name));
  if (!sqlFile && !zip) return alert('Choisis ta sauvegarde.');
  if (!confirm('Importer ? Le contenu actuel correspondant sera remplacé.')) return;
  $('main').textContent = 'Import en cours, ne ferme pas l’app…';
  try {
    const entries = zip ? readZip(await zip.arrayBuffer()) : [];
    const inside = entries.find(f => f.name === 'donnees.sql');
    const images = entries.filter(f => /^(posters|people)\//.test(f.name));
    if (zip && !inside && !images.length) throw new Error('Ce ZIP n’est pas une sauvegarde Cinéma');
    const sql = inside ? new TextDecoder().decode(inside.data) : await sqlFile?.text();
    if (sql) { await call('import', {sql}); await setting('changed_at', Date.now()); }
    if (images.length) await replaceImages(images);
    await loadIndex();
    resetFilms();
    forgetImages();
    duelState.slides = null;
    stop();
    alert('Import terminé.');
  } catch (e) { alert('Import impossible : ' + e.message); }
  nav.refresh();
};

initSelection({films: () => loadFilms(query), titles: () => index.filter(x => x.page === 'film'), current: () => current,
  home: () => nav.tab('films'), complete: autoMany, open: id => nav.open('film', id), apply: args => change('bulk', args)});
// Sans cet écouteur, iOS n’affiche pas l’effet d’appui.
document.addEventListener('touchstart', () => {}, {passive: true});
nav.tab('films');
loadIndex();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
