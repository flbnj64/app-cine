import {h, panel} from './dom.js';
import {suggester} from './suggest.js';

// La sélection est globale : elle survit à la recherche et à la navigation.
export const sel = {ids: null, brush: null};
let api, bar, long = false, press = null, timer;

const KINDS = {genres: ['Genre', 'M4 5h16v6a8 8 0 01-16 0zM9 10h.01M15 10h.01M9 14c2 1.500 4 1.500 6 0'],
  tags: ['Étiquette', 'M3 3h8l10 10-8 8L3 11zM7.500 7.500h.01']};
const svg = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;

export function stop() { sel.ids = sel.brush = null; paint(); }
export function toggle(id) { sel.ids.delete(id) || sel.ids.add(id); paint(); }

export function paint() {
  const on = sel.ids != null;
  document.body.classList.toggle('selecting', on);
  document.querySelectorAll('[data-id]').forEach(e => {
    const id = +e.dataset.id, picked = on && sel.ids.has(id);
    e.classList.toggle('picked', picked);
    // Bleu clair : film qui porte déjà le genre ou l’étiquette choisi.
    e.classList.toggle('had', picked && !!sel.brush?.initial.has(id));
    // Trois points : ouvrir la fiche sans toucher à la sélection.
    const dots = e.querySelector('.dots');
    if (on && !dots) e.prepend(h('button', {className: 'dots', textContent: '⋮', ariaLabel: 'Ouvrir la fiche'}));
    if (!on) dots?.remove();
  });
  bar.hidden = !on;
  if (!on) return;
  const button = (html, onclick, label) => h('button', {innerHTML: html, onclick, ariaLabel: label});
  const page = api.current(), brush = sel.brush;
  const extra = [];
  if (page?.page === 'film') extra.push(button(sel.ids.has(page.id) ? 'Retirer ce film' : 'Ajouter ce film', () => toggle(page.id)));
  bar.replaceChildren(h('div', {className: 'extra'}, ...extra),
    h('div', {className: 'main-row'},
      h('span', {textContent: (brush ? `« ${brush.value} » · ` : '') + `${sel.ids.size} film(s)`, onclick: api.home}),
      button('Tout', () => {
        document.querySelectorAll('.films [data-id]').forEach(e => sel.ids.add(+e.dataset.id)); paint(); }),
      ...(brush ? [button('Confirmer', confirmBrush, 'Confirmer')]
        : [...Object.entries(KINDS).map(([key, [name, d]]) => button(svg(d), () => sheet(key), name)),
          // Robot : compléter les films cochés avec TMDB.
          button(svg('M12 3v4M8 7h8a3 3 0 013 3v7a3 3 0 01-3 3H8a3 3 0 01-3-3v-7a3 3 0 013-3zM9 12h.01M15 12h.01M9 16h6'),
            () => api.complete([...sel.ids]), 'Compléter avec TMDB')]),
      button('✕', stop, 'Annuler la sélection')));
}

function confirmBrush() {
  const {key, value, initial} = sel.brush;
  const add = [...sel.ids].filter(id => !initial.has(id)), remove = [...initial].filter(id => !sel.ids.has(id));
  stop();
  if (add.length || remove.length) api.apply({add, remove, value, key});
}

// Choisir un genre ou une étiquette : ceux qui l’ont déjà apparaissent, puis on confirme.
async function sheet(key) {
  const films = await api.films(), [name] = KINDS[key];
  const pool = [...new Set(films.flatMap(f => f[key]))].sort((a, b) => a.localeCompare(b, 'fr'));
  panel((box, close) => box.append(h('p', {textContent: name}),
    suggester({pool, start: pool, placeholder: name + '…', pick: value => {
      close();
      const initial = new Set(films.filter(f => f[key].includes(value)).map(f => f.id));
      sel.ids = new Set([...initial, ...sel.ids]);
      sel.brush = {key, value, initial};
      paint();
    }})));
}

export function initSelection(options) {
  api = options;
  bar = document.body.appendChild(h('div', {className: 'selbar', hidden: true}));
  const film = e => e.target.closest?.('[data-id]');
  const end = () => { clearTimeout(timer); press = null; };
  document.addEventListener('pointerdown', e => {
    const el = film(e);
    long = false;
    if (!el || e.target.closest('.dots')) return;
    press = {el, x: e.clientX, y: e.clientY, num: !!e.target.closest('.num'), drag: false};
    if (!sel.ids) timer = setTimeout(() => { long = true; sel.ids = new Set([+el.dataset.id]); paint(); }, 500);
  });
  // Glisser pour cocher une plage, comme dans Photos (colonne des numéros en liste).
  document.addEventListener('pointermove', e => {
    if (!press) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (Math.hypot(dx, dy) > 10) clearTimeout(timer);
    if (!sel.ids) return;
    if (!press.drag) {
      const list = press.el.classList.contains('line');
      if (!(list ? press.num && Math.abs(dy) > 10 : Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy))) return;
      press.drag = true;
      press.before = new Set(sel.ids);
      press.add = !sel.ids.has(+press.el.dataset.id);
    }
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-id]');
    const all = [...press.el.parentNode.querySelectorAll('[data-id]')];
    if (!over || !all.includes(over)) return;
    const [a, b] = [all.indexOf(press.el), all.indexOf(over)].sort((x, y) => x - y);
    sel.ids = new Set(press.before);
    all.slice(a, b + 1).forEach(n => press.add ? sel.ids.add(+n.dataset.id) : sel.ids.delete(+n.dataset.id));
    long = true;
    paint();
  });
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('contextmenu', e => { if (film(e)) e.preventDefault(); });
  document.addEventListener('click', e => {
    const el = film(e);
    if (!el) return;
    if (e.target.closest('.dots')) { e.stopPropagation(); api.open(+el.dataset.id); }
    else if (long) { long = false; e.stopPropagation(); }
    else if (sel.ids) { e.stopPropagation(); toggle(+el.dataset.id); }
  }, true);
}
