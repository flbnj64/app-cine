import {h, picture, marquee} from '../ui/dom.js';
import {loadFilms, note} from './films.js';
import {pickDuel, pairKey} from '../core/duel.js';

export const duelState = {mode: 'random', skipped: new Set()};

export async function duelView(query, call, refresh) {
  const films = (await query('SELECT id, score_base, sigma, last_duel FROM film WHERE score_base IS NOT NULL'))
    .map(([id, base, sigma, last]) => ({id, base, sigma: sigma ?? 0.25, last}));
  const past = await query('SELECT film_a, film_b, id FROM duel ORDER BY id DESC LIMIT 100');
  const recent = new Set([...past.map(([a, b]) => pairKey(a, b)), ...duelState.skipped]);
  const pair = pickDuel(films, {seq: (past[0]?.[2] ?? 0) + 1, recent, mode: duelState.mode});
  if (!pair) return [h('p', {textContent: 'Il faut au moins deux films notés.'})];
  if (Math.random() < 0.5) pair.reverse();
  const all = await loadFilms(query);
  let busy = false;
  const choose = async i => {
    if (busy) return;
    busy = true;
    marks.forEach((m, k) => { m.textContent = note(all.find(f => f.id === pair[k].id).score); m.classList.add('show'); });
    cards[i].classList.add('win');
    try {
      await Promise.all([call('duel', {winner: pair[i].id, loser: pair[1 - i].id}), new Promise(r => setTimeout(r, 800))]);
      refresh(true);
    } catch (e) { alert('Duel non enregistré : ' + e.message); busy = false; }
  };
  const marks = [h('b', {className: 'reveal'}), h('b', {className: 'reveal'})];
  const cards = pair.map((p, i) => {
    const f = all.find(x => x.id === p.id);
    return h('div', {className: 'card', onclick: () => choose(i)}, picture(f.poster, 'tall'),
      marquee(f.title, 'bold'), h('div', {textContent: f.year ? `(${f.year})` : ''}),
      marquee(f.directors.join(', '), 'italic'), marks[i]);
  });
  return [h('p', {className: 'muted', textContent: `Lequel préfères-tu ? Adversaire ${duelState.mode === 'random' ? 'aléatoire' : 'optimal'}.`}),
    h('div', {className: 'large'}, ...cards),
    h('button', {className: 'skip', textContent: 'Passer', onclick: () => {
      if (!busy) { duelState.skipped.add(pairKey(pair[0].id, pair[1].id)); refresh(); }
    }})];
}
