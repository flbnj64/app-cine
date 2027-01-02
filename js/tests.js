import * as s from './core/scores.js';
import {recentre} from './core/recentre.js';
import {duelResult, pickDuel, placeNote} from './core/duel.js';

export const results = [];
const test = (name, got, want) => results.push({name, ok: JSON.stringify(got) === JSON.stringify(want), got});
const r = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const film = (id, base, sigma = 0.3) => ({id, base, sigma});

test('Tiers', [100000, 95000, 94999, 5000, 4999, 0].map(s.tier), ['SS', 'SS', 'S+', 'E-', 'F', 'F']);
test('Réalisateur : 9, 9 puis 4', [[9, 9], [9, 9, 4], [4, 4]].map(n => r(s.directorRaw(n, 7.68, 9.98), 2)), [8.56, 7.33, 5.23]);
test('Acteur : deux premiers rôles à 9', r(s.actorRaw([[0, 9], [0, 9]], 9.98), 4), 8.3333);
test('Genre : 8 et 8', r(s.genreScore([8, 8])), 6.856);

const base = new Map([[1, 76000], [2, 84000], [3, 30000]]), anchors = new Map([[1, 'S']]);
test('Ancre S', [...s.applyAnchors(base, anchors).values()], [80000, 86667, 30000]);
test('Saisie sous ancre', s.applyAnchors(new Map(base).set(2, s.toBase(90000, 2, base, anchors)), anchors).get(2) >= 90000, true);

const notes = new Map([0, 12000, 41000, 63000, 64000, 70000, 85000, 100000].map((v, i) => [i + 1, v]));
const first = recentre(notes, 76800), after = [...first.base.values()], avg = s.mean(after);
test('Recentrage : moyenne 5', avg >= 50000 && avg <= 50010, true);
test('Recentrage : ordre, 0 et 10', [after.every((v, i) => !i || v > after[i - 1]), after[0], after[7]], [true, 0, 100000]);
test('Recentrage : second appui sans effet', recentre(first.base, first.floor).changed, false);
test('Recentrage : le plancher suit', first.floor < 76800, true);

const films = [film(1, 60000, 0.5), film(2, 59000), film(3, 58000, 0.5), film(4, 61000)];
const agree = duelResult(films, 1, 3), upset = duelResult(films, 3, 1);
test('Duel attendu', [agree.get(1).base, r(agree.get(1).sigma), r(agree.get(3).sigma)], [60000, 0.448, 0.448]);
const close = duelResult([film(1, 70000, 0.5), film(2, 72000, 0.5)], 1, 2);
test('Surprise : le gagnant passe devant', close.get(1).base > close.get(2).base, true);
test('Surprise : mouvements égaux à incertitude égale', close.get(1).base - 70000, 72000 - close.get(2).base);
const sure = duelResult([film(1, 70000, 0.15), film(2, 72000, 0.5)], 1, 2);
test('Un film sûr bouge moins', sure.get(1).base - 70000 < 72000 - sure.get(2).base, true);
test('0 bat 3,2 : il monte', duelResult([film(1, 0), film(2, 32000)], 1, 2).get(1).base > 0, true);
test('10 perd : il descend', duelResult([film(1, 100000), film(2, 95000)], 2, 1).get(1).base < 100000, true);
{
  const many = Array.from({length: 81}, (_, i) => film(i + 1, 40000 + i * 100));
  let seed = 7, up = 0, n = 0;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const [a, b] = pickDuel(many, {random, history: new Map([[41, {won: true, upset: false, opp: 40}]])});
    if (a.id === 41) { n++; if (b.base > a.base) up++; }
  }
  test('Après une victoire, adversaires surtout mieux notés', up / n > 0.7, true);
}
test('0 contre 0 jamais proposé', pickDuel([film(1, 0), film(2, 0)]), null);
const lost = duelResult([film(1, 81000, 0.5), film(2, 76000, 0.5)], 2, 1);
test('Surprise ancrée : plancher tenu', s.applyAnchors(new Map([...lost].map(([k, v]) => [k, v.base])), anchors).get(1) >= 80000, true);
const taken = new Map([[1, 76000], [2, 75000], [3, 75001]]);
test('Collision', [...placeNote(taken, 9, 76000).changes], [[9, 75999]]);
test('Collision à une frontière', [...placeNote(taken, 9, 75000).changes], [[9, 75000], [2, 75001], [3, 75002]]);
