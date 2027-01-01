import {h, picture, marquee} from '../ui/dom.js';
import {loadFilms, note} from './films.js';
import {pickDuel} from '../core/duel.js';

// recent : les 6 derniers films montrés ; current : duel en attente de réponse.
export const duelState = {mode: 'random', recent: null, current: null};
const seen = ids => { duelState.recent = [...duelState.recent, ...ids].slice(-6); duelState.current = null; };

export async function duelView(query, call, saved, next) {
  const films = (await query('SELECT id, score_base, sigma, last_duel FROM film WHERE score_base IS NOT NULL'))
    .map(([id, base, sigma, last]) => ({id, base, sigma: sigma ?? 0.25, last}));
  const past = await query('SELECT film_a, film_b, id FROM duel ORDER BY id DESC LIMIT 100');
  duelState.recent ??= past.slice(0, 3).reverse().flatMap(([a, b]) => [a, b]);
  let pair = duelState.current?.map(id => films.find(f => f.id === id));
  if (!pair?.every(Boolean)) {
    pair = pickDuel(films, {seq: (past[0]?.[2] ?? 0) + 1, mode: duelState.mode, exclude: new Set(duelState.recent),
      recent: new Set(past.map(([a, b]) => a < b ? `${a}-${b}` : `${b}-${a}`))});
    if (pair && Math.random() < 0.5) pair.reverse();
    duelState.current = pair?.map(f => f.id);
  }
  if (!pair) return [h('p', {textContent: 'Il faut au moins deux films notés.'})];
  const all = await loadFilms(query);
  let busy = false, done = false;
  const marks = [h('b', {className: 'reveal'}), h('b', {className: 'reveal'})];
  const choose = async i => {
    if (busy || done) return;
    busy = true;
    try {
      const scores = pair.map(p => all.find(f => f.id === p.id).score);
      await call('duel', {winner: pair[i].id, loser: pair[1 - i].id});
      done = true;
      seen(pair.map(p => p.id));
      await saved();
      marks.forEach((m, k) => { m.textContent = '★ ' + note(scores[k]); m.classList.add('show'); });
      cards[i].classList.add('win');
      cards[1 - i].classList.add('lose');
      button.textContent = 'Suivant';
      button.classList.add('ready');
    } catch (e) { alert('Duel non enregistré : ' + e.message); }
    busy = false;
  };
  const cards = pair.map((p, i) => {
    const f = all.find(x => x.id === p.id);
    return h('div', {className: 'card fighter f' + i, onclick: () => choose(i)}, picture(f.poster, 'tall'),
      marquee(f.title, 'bold'), h('div', {textContent: f.year ? `(${f.year})` : ''}),
      marquee(f.directors.join(', '), 'italic'), marks[i]);
  });
  const button = h('button', {className: 'skip', textContent: 'Passer', onclick: () => {
    if (busy) return;
    if (!done) seen(pair.map(p => p.id));
    next();
  }});
  return [h('p', {className: 'muted', textContent: `Lequel préfères-tu ? Adversaire ${duelState.mode === 'random' ? 'aléatoire' : 'optimal'}.`}),
    h('div', {className: 'large arena'}, ...cards, h('i', {className: 'vs', textContent: '⚡'})), button];
}
