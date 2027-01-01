import {h} from './dom.js';
const fold = t => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

// Champ avec propositions à toucher. « start » : proposées avant toute saisie.
export function suggester({pool, pick, start = [], label = v => v, create = true, placeholder = 'Ajouter…'}) {
  const input = h('input', {placeholder, autocomplete: 'off'}), chips = h('div', {className: 'chips'});
  const choose = v => { input.value = ''; pick(v); draw(); };
  const draw = () => {
    const typed = input.value.trim(), q = fold(typed);
    const found = q ? pool.filter(v => fold(label(v)).includes(q)).slice(0, 12) : start;
    const exact = pool.find(v => fold(label(v)) === q);
    const chip = (text, v) => h('button', {type: 'button', textContent: text, onclick: () => choose(v)});
    chips.replaceChildren(...found.map(v => chip(label(v), v)),
      ...(create && typed && exact === undefined ? [chip(`Créer « ${typed} »`, typed)] : []));
  };
  input.oninput = input.onfocus = draw;
  input.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const typed = input.value.trim(), exact = pool.find(v => fold(label(v)) === fold(typed));
    if (exact !== undefined) choose(exact); else if (create && typed) choose(typed);
  };
  if (start.length) draw();
  return h('div', {}, input, chips);
}
