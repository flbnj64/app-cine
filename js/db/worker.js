import init from '../../vendor/sqlite3.mjs';
import {applyAnchors, rankPeople, genreScore, tier, mean, SCALE} from '../core/scores.js';

const DATA = ['setting', 'film', 'person', 'credit', 'film_genre', 'film_country', 'duel', 'recentre_log'];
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
})();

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
  dump: () => ({data: dump(DATA), calc: dump(CALC)}),
};
onmessage = async ({data: {id, op, args}}) => {
  try { await ready; postMessage({id, result: ops[op](args ?? {})}); }
  catch (e) { postMessage({id, error: String(e.message || e)}); }
};
