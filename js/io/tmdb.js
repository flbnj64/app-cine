// Appels TMDB, uniquement à ta demande. La clé reste sur l’iPhone (hors base et sauvegardes).
export const getKey = () => localStorage.getItem('tmdb_key') ?? '';
export const setKey = k => localStorage.setItem('tmdb_key', k.trim());

const GENRES = {28: 'Action', 12: 'Aventure', 16: 'Animation', 35: 'Comédie', 80: 'Policier', 99: 'Documentaire',
  18: 'Drame', 14: 'Fantaisie', 36: 'Historique', 27: 'Horreur', 9648: 'Thriller', 10749: 'Romance', 878: 'SF',
  53: 'Thriller', 10752: 'Guerre', 37: 'Western'};
const PLACES = {usa: 'US', us: 'US', 'united states': 'US', uk: 'GB', 'united kingdom': 'GB', england: 'GB', scotland: 'GB',
  france: 'FR', japan: 'JP', canada: 'CA', australia: 'AU', germany: 'DE', italy: 'IT', spain: 'ES', mexico: 'MX',
  'south korea': 'KR', china: 'CN', 'hong kong': 'HK', ireland: 'IE', 'new zealand': 'NZ', belgium: 'BE', sweden: 'SE',
  denmark: 'DK', norway: 'NO', netherlands: 'NL', brazil: 'BR', argentina: 'AR', india: 'IN', russia: 'RU', poland: 'PL'};

export async function tmdb(path, params = {}) {
  const key = getKey();
  if (!key) throw new Error('Clé API TMDB manquante. Ajoute-la tout en bas de l’onglet Données.');
  const url = new URL('https://api.themoviedb.org/3' + path), bearer = key.startsWith('eyJ');
  for (const [k, v] of Object.entries({language: 'fr-FR', ...params, ...(bearer ? {} : {api_key: key})})) url.searchParams.set(k, v);
  let response;
  try { response = await fetch(url, bearer ? {headers: {Authorization: 'Bearer ' + key}} : {}); }
  catch { throw new Error('Pas de connexion à internet.'); }
  if (response.status === 401) throw new Error('Clé TMDB refusée.');
  if (!response.ok) throw new Error('TMDB ne répond pas (' + response.status + ').');
  return response.json();
}

export const image = async (size, path) => {
  const r = await fetch(`https://image.tmdb.org/t/p/${size}${path}`);
  return r.ok ? r.arrayBuffer() : null;
};
export const details = id => tmdb('/movie/' + id, {append_to_response: 'credits'});
export const yearOf = m => +(m.release_date ?? '').slice(0, 4) || null;
export const directorsOf = m => m.credits.crew.filter(c => c.job === 'Director');

async function store(putImage, folder, size, path) {
  const data = path && await image(size, path);
  if (!data) return null;
  const name = `${folder}/t${path.replace(/\W/g, '')}.jpg`;
  await putImage(name, data);
  return name;
}

// Photo et pays de naissance d’une personne.
export async function personInfo(name, id, putImage) {
  const info = await tmdb('/person/' + id, {language: 'en-US'});
  const place = (info.place_of_birth ?? '').split(',').at(-1).trim().toLowerCase().replaceAll('.', '');
  return {name, tmdb: id, photo: await store(putImage, 'people', 'w185', info.profile_path), nationality: PLACES[place] ?? null};
}

const filmData = m => ({title: m.title, year: yearOf(m), directors: directorsOf(m).map(p => p.name),
  actors: m.credits.cast.slice(0, 5).map(p => p.name),
  genres: [...new Set(m.genres.map(g => GENRES[g.id]).filter(Boolean))],
  countries: m.origin_country ?? m.production_countries.map(c => c.iso_3166_1)});

// Tout le nécessaire pour créer la fiche (sans note ni année de visionnage).
export async function fetchFilm(id, putImage) {
  const m = await details(id);
  const film = {id: null, seen: null, noteChanged: false, note: null, tags: [], ...filmData(m),
    poster: await store(putImage, 'posters', 'w342', m.poster_path)};
  const people = [];
  for (const p of [...directorsOf(m), ...m.credits.cast.slice(0, 5)]) people.push(await personInfo(p.name, p.id, putImage));
  return {film, people, tmdb: id};
}

const key = t => t.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

// Complète uniquement les champs vides d’un film existant.
export async function completeFilm(f, tmdbId, query, putImage) {
  const m = await details(tmdbId), found = filmData(m);
  const film = {id: f.id, title: f.title, seen: f.seen, noteChanged: false, note: null, tags: f.tags,
    year: f.year ?? found.year,
    poster: f.poster ? null : await store(putImage, 'posters', 'w342', m.poster_path)};
  for (const field of ['directors', 'actors', 'genres', 'countries']) film[field] = f[field].length ? f[field] : found[field];
  const credits = new Map([...m.credits.cast, ...directorsOf(m)].map(p => [key(p.name), p.id]));
  const people = [];
  for (const name of [...film.directors, ...film.actors]) {
    const known = (await query('SELECT photo, nationality, tmdb_id FROM person WHERE name=?', [name]))[0];
    const id = known?.[2] ?? credits.get(key(name));
    if (id && !(known?.[0] && known?.[1])) people.push(await personInfo(name, id, putImage));
  }
  return {film, people, tmdb: tmdbId};
}

// Films TMDB possibles pour un titre : un seul si le titre et l’année concordent.
export async function candidates(title, year) {
  const found = (await tmdb('/search/movie', {query: title})).results.slice(0, 6);
  const sure = found.filter(r => key(r.title) === key(title) && (!year || yearOf(r) === year));
  return sure.length === 1 ? sure : found;
}
