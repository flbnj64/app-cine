import {h, picture, marquee} from '../ui/dom.js';
import {loadFilms} from './films.js';
import {pickDuel} from '../core/duel.js';

// Les duels défilent comme des « reels » et restent en mémoire tant que l’app est ouverte.
export const duelState = {mode: 'random', slides: null, at: 0};

const text = s => (s / 10000).toFixed(4);
// Compteur rotatif : une colonne de chiffres par position.
function counter(from) {
  const box = h('b', {className: 'counter'});
  const strip = c => {
    if (!/\d/.test(c)) return h('span', {textContent: c});
    const e = h('i', {}, ...[...'0123456789'].map(d => h('em', {textContent: d})));
    e.style.transform = `translateY(-${c}em)`;
    return h('span', {className: 'digit'}, e);
  };
  const width = 7;
  box.append('★ ', ...[...text(from).padStart(width)].map(strip));
  box.roll = to => [...text(to).padStart(width)].forEach((c, i) => {
    const e = box.children[i].firstChild;
    if (/\d/.test(c) && e?.style) e.style.transform = `translateY(-${c}em)`;
  });
  return box;
}

export async function duelView(query, call, saved) {
  const all = await loadFilms(query), byId = new Map(all.map(f => [f.id, f]));
  const past = await query('SELECT film_a, film_b FROM duel ORDER BY id DESC LIMIT 100');
  duelState.slides = (duelState.slides ?? []).filter(s => s.pair.every(id => byId.get(id)?.score != null));
  duelState.at = Math.min(duelState.at, Math.max(0, duelState.slides.length - 1));
  const reel = h('div', {className: 'reel'});
  let busy = false;

  const generate = async () => {
    const films = (await query('SELECT id, score_base, sigma FROM film WHERE score_base IS NOT NULL'))
      .map(([id, base, sigma]) => ({id, base, sigma: sigma ?? 0.25}));
    const shown = [...past.slice(0, 3).reverse(), ...duelState.slides.map(s => s.pair)];
    // Dernier résultat de chaque film (film_a = gagnant).
    const history = new Map(), base = new Map(films.map(f => [f.id, f.base]));
    for (const [a, b, undo] of await query('SELECT film_a, film_b, undo FROM duel ORDER BY id DESC LIMIT 500')) {
      const before = new Map(JSON.parse(undo ?? '[]').map(x => [x[0], x[1]]));
      const upset = (before.get(a) ?? base.get(a)) < (before.get(b) ?? base.get(b));
      if (!history.has(a)) history.set(a, {won: true, upset, opp: b});
      if (!history.has(b)) history.set(b, {won: false, upset, opp: a});
    }
    const pair = pickDuel(films, {history, mode: duelState.mode, exclude: new Set(shown.slice(-3).flat()),
      recent: new Set(shown.slice(-100).map(([a, b]) => a < b ? `${a}-${b}` : `${b}-${a}`))});
    if (!pair) return null;
    if (Math.random() < 0.5) pair.reverse();
    const slide = {pair: pair.map(f => f.id), result: null};
    duelState.slides.push(slide);
    return slide;
  };

  const draw = slide => {
    const films = slide.pair.map(id => byId.get(id));
    const marks = films.map(() => h('div', {className: 'reveal'}));
    const cards = films.map((f, i) => h('div', {className: 'card fighter f' + i, onclick: () => choose(i)},
      picture(f.poster, 'tall'), marquee(f.title, 'bold'), h('div', {textContent: f.year ? `(${f.year})` : ''}),
      marquee(f.directors.join(', '), 'italic'), marks[i]));
    const show = (result, animate) => {
      cards.forEach((card, i) => {
        const [before, after] = result.scores[i], delta = after - before;
        const number = counter(animate ? before : after);
        marks[i].replaceChildren(number, h('small', {className: delta > 0 ? 'ok' : delta < 0 ? 'ko' : 'muted',
          textContent: delta ? (delta > 0 ? '+' : '−') + text(Math.abs(delta)) : '='}));
        marks[i].classList.add('show');
        card.classList.add(i === result.win ? 'win' : 'lose');
        if (animate) setTimeout(() => number.roll(after), 80);
      });
    };
    const choose = async i => {
      if (busy || slide.result) return;
      busy = true;
      try {
        const now = async () => Promise.all(slide.pair.map(async id =>
          (await query('SELECT score FROM calc_film WHERE film_id=?', [id]))[0][0]));
        const before = await now();
        await call('duel', {winner: slide.pair[i], loser: slide.pair[1 - i]});
        const after = await now();
        slide.result = {win: i, scores: before.map((b, k) => [b, after[k]])};
        await saved();
        show(slide.result, true);
        await new Promise(r => setTimeout(r, 700));
        node.nextElementSibling?.scrollIntoView({behavior: 'smooth'});
      } catch (e) { alert('Duel non enregistré : ' + e.message); }
      busy = false;
    };
    const node = h('section', {className: 'slide'},
      h('p', {className: 'muted', textContent: `Lequel préfères-tu ? ${duelState.mode === 'random' ? 'Aléatoire' : 'Optimal'} · glisse pour passer`}),
      h('div', {className: 'large arena'}, ...cards, h('i', {className: 'vs', textContent: '⚡'})));
    if (slide.result) show(slide.result, false);
    return node;
  };

  // Toujours un duel d’avance sous celui qu’on regarde.
  const watch = new IntersectionObserver(entries => entries.forEach(async e => {
    if (!e.isIntersecting) return;
    const i = [...reel.children].indexOf(e.target);
    duelState.at = i;
    if (i === reel.children.length - 1) {
      const next = await generate();
      if (next) add(next);
    }
  }), {root: reel, threshold: 0.6});
  const add = slide => { const node = draw(slide); reel.append(node); watch.observe(node); };

  if (!duelState.slides.length && !await generate()) return [h('p', {textContent: 'Il faut au moins deux films notés.'})];
  duelState.slides.forEach(add);
  requestAnimationFrame(() => { reel.scrollTop = duelState.at * reel.clientHeight; });
  return [reel];
}
