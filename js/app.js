import {createHistory} from './history.js';
import {readZip, writeZip} from './io/zip.js';
import {replaceImages, allImages} from './io/images.js';
import {h, forgetImages} from './ui/dom.js';
import {filmsView, sortPanel, displayPanel, loadFilms, resetFilms} from './views/films.js';
import {filmPage, anchorPanel} from './views/film.js';
import {editForm} from './views/edit.js';
import {peopleView, peopleSort, personPage, personEdit, peopleState, favorites} from './views/people.js';
import {stats} from './views/data.js';
import {duelView, duelState} from './views/duel.js';
import {family} from './views/films.js';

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

const worker = new Worker(new URL('db/worker.js?v=9', import.meta.url), {type: 'module'});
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
    x.name + x.extra + ' ', h('i', {className: 'found-kind', textContent: x.page === 'person' ? 'personne' : 'film'}))));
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
    left.push(button('refresh', () => change('recentre', null, 'Recentrer les notes sur une moyenne de 5 ?'), 'Actualiser'));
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
  if (entry.page === 'person') right.push(button('pencil', () => personEdit(query, entry.id, p => change('person', p)), 'Modifier'));
  if (entry.page === 'film') right.push(button('anchor', () => anchor(entry.id), 'Ancrer'),
    button('pencil', () => nav.open('edit', entry.id), 'Modifier'));
  if (entry.page === 'edit' || (entry.tab === 'add' && entry.page === 'root'))
    right.push(button('save', () => saveFilm(entry), 'Enregistrer', {id: 'save', disabled: entry.page !== 'edit'}));
  $('bar').replaceChildren(button('back', nav.back, 'Précédent', {disabled: !back}), ...left, search, ...right,
    button('forward', nav.forward, 'Suivant', {disabled: !forward}));
  $('tabs').replaceChildren(...TABS.map(([t, label]) =>
    button(t, () => nav.tab(t), label, {className: t === entry.tab ? 'on' : ''})));
}

async function content(entry) {
  if (entry.page === 'film') return filmPage(query, entry.id, id => nav.open('person', id),
    tag => nav.push({tab: 'films', page: 'root', view: {filters: {tags: [tag]}}}));
  if (entry.page === 'edit' || (entry.tab === 'add' && entry.page === 'root'))
    return [await editForm(query, entry.id, ok => { $('save').disabled = !ok; })];
  if (entry.page === 'person') return personPage(query, entry.id, id => nav.open('film', id));
  if (entry.tab === 'data') {
    const info = await dataPage();
    return [...info.slice(0, 3), ...await stats(query, nav.refresh), ...info.slice(3)];
  }
  if (entry.tab === 'people') return peopleView(query, entry.view, id => nav.open('person', id));
  if (entry.tab === 'duel') return duelView(query, call,
    async () => { await setting('changed_at', Date.now()); resetFilms(); });
  return filmsView(query, entry.view, id => nav.open('film', id), (ids, value, key) => change('bulk', {ids, value, key}), nav.refresh);
}

async function saveFilm(entry) {
  try {
    const film = await $('main').querySelector('form').read();
    const id = await call('save', film);
    await setting('changed_at', Date.now());
    resetFilms();
    await loadIndex();
    if (entry.page === 'edit') nav.back(); else nav.open('film', id);
  } catch (e) { alert('Enregistrement impossible : ' + e.message); }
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
    h('p', {className: 'muted', textContent: 'En haut : flèche montante pour exporter, descendante pour importer donnees.sql et images.zip.'}),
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
    const files = [
      new File([data], `donnees-${day}.sql`, {type: 'text/plain'}),
      new File([writeZip(await allImages())], `images-${day}.zip`, {type: 'application/zip'}),
      new File([writeZip([{name: 'calcul.sql', data: new TextEncoder().encode(calc)}])], `calcul-${day}.zip`, {type: 'application/zip'}),
    ];
    out.replaceChildren(...files.map(f => h('button', {className: 'block', textContent: 'Partager ' + f.name,
      onclick: () => share(f)})));
  } catch (e) { out.textContent = 'Export impossible : ' + e.message; }
}

async function share(file) {
  try {
    if (navigator.canShare?.({files: [file]})) await navigator.share({files: [file]});
    else h('a', {href: URL.createObjectURL(file), download: file.name}).click();
    if (file.name.startsWith('donnees')) await setting('last_export', Date.now());
  } catch (e) { if (e.name !== 'AbortError') alert('Partage impossible : ' + e.message); }
}

$('pick').onchange = async () => {
  const files = [...$('pick').files];
  $('pick').value = '';
  const sql = files.find(f => /\.(sql|txt)$/i.test(f.name)), zip = files.find(f => /\.zip$/i.test(f.name));
  if (!sql && !zip) return alert('Choisis donnees.sql et/ou images.zip.');
  if (!confirm('Importer ? Le contenu actuel correspondant sera remplacé.')) return;
  $('main').textContent = 'Import en cours, ne ferme pas l’app…';
  try {
    const images = zip && readZip(await zip.arrayBuffer());
    if (images?.some(f => !/^(posters|people)\//.test(f.name))) throw new Error('Ce ZIP n’est pas images.zip');
    if (sql) { await call('import', {sql: await sql.text()}); await setting('changed_at', Date.now()); }
    if (images) await replaceImages(images);
    await loadIndex();
    resetFilms();
    forgetImages();
    duelState.slides = null;
    alert('Import terminé.');
  } catch (e) { alert('Import impossible : ' + e.message); }
  nav.refresh();
};

// Sans cet écouteur, iOS n’affiche pas l’effet d’appui.
document.addEventListener('touchstart', () => {}, {passive: true});
nav.tab('films');
loadIndex();
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
