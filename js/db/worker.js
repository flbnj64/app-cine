import init from '../../vendor/sqlite3.mjs';
import {applyAnchors, toBase, rankPeople, genreScore, tier, mean, SCALE, FLOORS} from '../core/scores.js';
import {placeNote, duelResult} from '../core/duel.js';
import {recentre} from '../core/recentre.js';

const DATA = ['setting', 'film', 'person', 'person_country', 'credit', 'film_genre', 'film_country', 'film_tag', 'duel', 'recentre_log'];
const CALC = ['calc_film', 'calc_person', 'calc_person_genre', 'calc_genre'];
let db;
const rows = (sql, bind) => db.exec({sql, bind, rowMode: 'array', returnValue: 'resultRows'});
const add = (table, values) => db.exec({sql: `INSERT INTO ${table} VALUES (${values.map(() => '?')})`, bind: values});

const ready = (async () => {
  const sqlite3 = await init();
  const pool = await sqlite3.installOpfsSAHPoolVfs({name: 'cinema'});
  db = new pool.OpfsSAHPoolDb('/cinema.db');
  if (!rows("SELECT 1 FROM sqlite_master WHERE name='film'").length)
    db.exec(await (await fetch(new URL('schema.sql', import.meta.url))).text());
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(`CREATE TABLE IF NOT EXISTS person_country (person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
    code TEXT NOT NULL CHECK (length(code) = 2), position INTEGER NOT NULL, PRIMARY KEY (person_id, code))`);
  db.exec(`CREATE TABLE IF NOT EXISTS film_tag (film_id INTEGER NOT NULL REFERENCES film(id) ON DELETE CASCADE,
    tag TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (film_id, tag))`);
  nationalities();
})();

// Les exports qui n’ont qu’une nationalité par personne sont repris ici.
function nationalities() {
  db.exec(`INSERT OR IGNORE INTO person_country SELECT id, nationality, 0 FROM person
    WHERE nationality IS NOT NULL AND id NOT IN (SELECT person_id FROM person_country)`);
}

function rebuild() {
  for (const t of CALC) db.exec(`DELETE FROM ${t}`);
  const floor = +(rows("SELECT value FROM setting WHERE key='director_floor'")[0]?.[0] ?? 76800);
  const all = rows('SELECT id, title, score_base, anchor FROM film');
  const shown = applyAnchors(new Map(all.filter(f => f[2] != null).map(f => [f[0], f[2]])),
    new Map(all.filter(f => f[3]).map(f => [f[0], f[3]])));
  const films = new Map(all.map(f => [f[0], {score: shown.get(f[0]) ?? null, directors: [], actors: [], genres: []}]));
  const title = new Map(all.map(f => [f[0], f[1]]));
  [...shown].sort((a, b) => b[1] - a[1] || title.get(a[0]).localeCompare(title.get(b[0]), 'fr'))
    .forEach(([id, s], i) => add('calc_film', [id, s, tier(s), i + 1]));
  for (const [f, g] of rows('SELECT film_id, genre FROM film_genre ORDER BY position')) films.get(f).genres.push(g);
  for (const [f, p, role, pos] of rows('SELECT film_id, person_id, role, position FROM credit'))
    films.get(f)[role + 's'][pos] = p;
  for (const role of ['director', 'actor']) {
    const ranked = new Map(rankPeople([...films.values()], role + 's', floor).map((p, i) => [p.id, {...p, rank: i + 1}]));
    const by = new Map();
    for (const f of films.values()) f[role + 's'].forEach(p => (by.get(p) ?? by.set(p, []).get(p)).push(f));
    for (const [p, list] of by) {
      const r = ranked.get(p), count = new Map();
      add('calc_person', [p, role, list.filter(f => f.score != null).length, list.length,
        r?.raw ?? null, r?.score ?? null, r?.rank ?? null]);
      list.forEach(f => f.genres.forEach(g => count.set(g, (count.get(g) ?? 0) + 1)));
      const top = Math.max(0, ...count.values());
      for (const [g, n] of count) if (n === top) add('calc_person_genre', [p, role, g]);
    }
  }
  const genres = new Map();
  for (const f of films.values())
    if (f.score != null) f.genres.forEach(g => (genres.get(g) ?? genres.set(g, []).get(g)).push(f.score / SCALE));
  for (const [g, n] of genres) {
    const s = [...n].sort((a, b) => a - b), p = 0.8 * (s.length - 1), i = Math.floor(p);
    add('calc_genre', [g, n.length, mean(n), s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (p - i), s.at(-1), genreScore(n)]);
  }
}

const nameKey = t => t.toLowerCase().replaceAll('œ', 'oe').replaceAll('æ', 'ae').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '') || t;
const run = (sql, bind) => db.exec({sql, bind});

function save(f) {
  if (!f.title) throw new Error('Le titre est obligatoire');
  let id = f.id;
  if (id == null) {
    run('INSERT INTO film (title) VALUES (?)', [f.title]);
    id = rows('SELECT last_insert_rowid()')[0][0];
  }
  run("UPDATE film SET title=?, release_year=?, viewing_year=?, poster=COALESCE(?, poster), updated_at=datetime('now') WHERE id=?",
    [f.title, f.year, f.seen, f.poster ?? null, id]);
  if (f.noteChanged) {
    if (f.note == null) run('UPDATE film SET score_base=NULL, sigma=NULL, anchor=NULL WHERE id=?', [id]);
    else {
      const [[anchor]] = rows('SELECT anchor FROM film WHERE id=?', [id]);
      if (anchor && f.note < FLOORS[anchor]) run('UPDATE film SET anchor=NULL WHERE id=?', [id]);
      const all = rows('SELECT id, score_base, anchor FROM film WHERE score_base IS NOT NULL AND id<>?', [id]);
      const base = new Map(all.map(r => [r[0], r[1]]));
      const anchors = new Map(all.filter(r => r[2]).map(r => [r[0], r[2]]));
      const {changes, sigma} = placeNote(base, id, toBase(f.note, id, base, anchors));
      for (const [k, v] of changes) run('UPDATE film SET score_base=? WHERE id=?', [v, k]);
      run('UPDATE film SET sigma=? WHERE id=?', [sigma, id]);
    }
  }
  for (const t of ['credit', 'film_genre', 'film_country', 'film_tag']) run(`DELETE FROM ${t} WHERE film_id=?`, [id]);
  for (const role of ['director', 'actor'])
    f[role + 's'].forEach((name, position) => {
      const key = nameKey(name);
      run('INSERT OR IGNORE INTO person (name, name_key, family_name) VALUES (?,?,?)', [name, key, name.split(' ').at(-1)]);
      const [[person]] = rows('SELECT id FROM person WHERE name_key=?', [key]);
      run('INSERT OR IGNORE INTO credit VALUES (?,?,?,?)', [id, person, role, position]);
    });
  f.genres.forEach((g, i) => add('film_genre', [id, g, i]));
  f.countries.forEach((c, i) => add('film_country', [id, c, i]));
  f.tags.forEach((t, i) => add('film_tag', [id, t, i]));
  run('DELETE FROM person WHERE photo IS NULL AND nationality IS NULL AND id NOT IN (SELECT person_id FROM credit)');
  return id;
}

function tx(work) {
  db.exec('BEGIN');
  try { const out = work(); rebuild(); db.exec('COMMIT'); return out; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

function duel({winner, loser}) {
  const films = rows('SELECT id, score_base, sigma, last_duel FROM film WHERE score_base IS NOT NULL')
    .map(([id, base, sigma, last]) => ({id, base, sigma: sigma ?? 0.25, last}));
  const changes = duelResult(films, winner, loser);
  const undo = films.filter(f => changes.has(f.id)).map(f => [f.id, f.base, f.sigma, f.last]);
  run('INSERT INTO duel (film_a, film_b, winner, undo) VALUES (?,?,?,?)', [winner, loser, winner, JSON.stringify(undo)]);
  const [[seq]] = rows('SELECT last_insert_rowid()');
  for (const [id, c] of changes) run('UPDATE film SET score_base=?, sigma=? WHERE id=?', [c.base, c.sigma, id]);
  run('UPDATE film SET last_duel=? WHERE id IN (?,?)', [seq, winner, loser]);
}

function undoLast(table) {
  const [row] = rows(`SELECT id, undo FROM ${table} ORDER BY id DESC LIMIT 1`);
  if (!row) throw new Error('Rien à annuler');
  const undo = JSON.parse(row[1]);
  if (table === 'duel')
    for (const [id, base, sigma, last] of undo) run('UPDATE film SET score_base=?, sigma=?, last_duel=? WHERE id=?', [base, sigma, last, id]);
  else {
    for (const [id, base] of undo.base) run('UPDATE film SET score_base=? WHERE id=?', [base, id]);
    run("UPDATE setting SET value=? WHERE key='director_floor'", [String(undo.floor)]);
  }
  run(`DELETE FROM ${table} WHERE id=?`, [row[0]]);
}

function recentreAll() {
  // Les personnes sans aucun film, vu ou à voir, sont supprimées.
  run('DELETE FROM person WHERE id NOT IN (SELECT person_id FROM credit)');
  const base = new Map(rows('SELECT id, score_base FROM film WHERE score_base IS NOT NULL'));
  const floor = +rows("SELECT value FROM setting WHERE key='director_floor'")[0][0];
  const next = recentre(base, floor);
  if (!next.changed) return false;
  run('INSERT INTO recentre_log (undo) VALUES (?)', [JSON.stringify({floor, base: [...base]})]);
  for (const [id, v] of next.base) run('UPDATE film SET score_base=? WHERE id=?', [v, id]);
  run("UPDATE setting SET value=? WHERE key='director_floor'", [String(next.floor)]);
  return true;
}

// Ne complète que ce qui manque : tes photos et nationalités sont gardées.
function fill(people) {
  for (const p of people) {
    const found = rows('SELECT id FROM person WHERE name_key=?', [nameKey(p.name)])[0];
    if (!found) continue;
    run('UPDATE person SET photo=COALESCE(photo, ?), tmdb_id=COALESCE(tmdb_id, ?), nationality=COALESCE(nationality, ?) WHERE id=?',
      [p.photo, p.tmdb, p.nationality, found[0]]);
  }
  nationalities();
}

// Renommer agit sur tous les films. Si le nom existe déjà, les deux fiches fusionnent.
function savePerson(p) {
  const key = nameKey(p.name);
  const other = rows('SELECT id FROM person WHERE name_key=? AND id<>?', [key, p.id])[0]?.[0];
  if (other) {
    run('UPDATE OR IGNORE credit SET person_id=? WHERE person_id=?', [other, p.id]);
    run('DELETE FROM person WHERE id=?', [p.id]);
    return other;
  }
  run('UPDATE person SET name=?, name_key=?, family_name=?, photo=COALESCE(?, photo), nationality=? WHERE id=?',
    [p.name, key, p.name.split(' ').at(-1), p.photo, p.countries[0] ?? null, p.id]);
  run('DELETE FROM person_country WHERE person_id=?', [p.id]);
  p.countries.forEach((c, i) => add('person_country', [p.id, c, i]));
  return p.id;
}

function dump(tables) {
  let out = 'BEGIN;\n' + [...tables].reverse().map(t => `DELETE FROM ${t};\n`).join('');
  for (const t of tables) {
    const cols = rows(`PRAGMA table_info(${t})`).map(r => r[1]);
    for (const [v] of rows(`SELECT ${cols.map(c => `quote(${c})`).join("||','||")} FROM ${t}`))
      out += `INSERT INTO ${t}(${cols}) VALUES(${v});\n`;
  }
  return out + 'COMMIT;\n';
}

const ops = {
  query: ({sql, bind}) => rows(sql, bind),
  // BEGIN/COMMIT du fichier retirés : tout est annulé si l’import ou le calcul échoue.
  import: ({sql}) => {
    if (!sql.startsWith('BEGIN;')) throw new Error('Ce fichier n’est pas un export de données');
    db.exec('BEGIN');
    try {
      db.exec(sql.replace(/^BEGIN;\r?\n/, '').replace(/COMMIT;\s*$/, ''));
      nationalities();
      rebuild();
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  anchor: ({id, level}) => {
    db.exec('BEGIN');
    try {
      db.exec({sql: "UPDATE film SET anchor=?, updated_at=datetime('now') WHERE id=?", bind: [level, id]});
      rebuild();
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  save: film => {
    db.exec('BEGIN');
    try { const id = save(film); rebuild(); db.exec('COMMIT'); return id; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  },
  duel: a => tx(() => duel(a)),
  tmdbAdd: ({film, people, tmdb}) => tx(() => {
    const id = save(film);
    run('UPDATE film SET tmdb_id=? WHERE id=?', [tmdb, id]);
    fill(people);
    return id;
  }),
  bulk: ({add: ids, remove, value, key}) => tx(() => {
    const [table, column] = key === 'tags' ? ['film_tag', 'tag'] : ['film_genre', 'genre'];
    ids.forEach(id => run(`INSERT OR IGNORE INTO ${table} (film_id, ${column}, position)
      VALUES (?,?,(SELECT COALESCE(MAX(position)+1,0) FROM ${table} WHERE film_id=?))`, [id, value, id]));
    remove.forEach(id => run(`DELETE FROM ${table} WHERE film_id=? AND ${column}=?`, [id, value]));
  }),
  undoDuel: () => tx(() => undoLast('duel')),
  recentre: () => tx(recentreAll),
  undoRecentre: () => tx(() => undoLast('recentre_log')),
  person: p => tx(() => savePerson(p)),
  personInfo: people => tx(() => fill(people)),
  delete: id => tx(() => run('DELETE FROM film WHERE id=?', [id])),
  dump: () => ({data: dump(DATA), calc: dump(CALC)}),
};
onmessage = async ({data: {id, op, args}}) => {
  try { await ready; postMessage({id, result: ops[op](args ?? {})}); }
  catch (e) { postMessage({id, error: String(e.message || e)}); }
};
