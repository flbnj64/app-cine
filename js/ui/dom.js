import {getImage} from '../io/images.js';
export const h = (tag, props = {}, ...children) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children.filter(c => c != null && c !== false));
  return e;
};
const urls = new Map();
export const forgetImages = () => { urls.forEach(URL.revokeObjectURL); urls.clear(); };

// Images et textes défilants ne démarrent qu’à l’approche de l’écran.
const seen = new IntersectionObserver(list => list.forEach(async ({target: e, isIntersecting}) => {
  if (!isIntersecting) return;
  seen.unobserve(e);
  if (e.dataset.img) {
    const path = e.dataset.img;
    if (!urls.has(path)) {
      const data = await getImage(path);
      if (data) urls.set(path, URL.createObjectURL(new Blob([data])));
    }
    if (urls.has(path)) e.style.backgroundImage = `url(${urls.get(path)})`;
    return;
  }
  const span = e.firstChild, width = span.offsetWidth;
  if (width <= e.clientWidth) return;
  span.append('\u2003\u2003\u2003' + span.textContent);
  const loop = span.offsetWidth - width;
  span.animate([{transform: 'none'}, {transform: `translateX(-${loop}px)`}],
    {duration: loop * 28, delay: 1000, iterations: Infinity});
}), {rootMargin: '200px'});
const watch = e => (seen.observe(e), e);

export const marquee = (text, cls = '') => watch(h('div', {className: 'mq ' + cls}, h('span', {textContent: text})));
export const picture = (path, cls) => {
  const e = h('div', {className: 'pic ' + cls});
  if (!path) return e;
  e.dataset.img = path;
  return watch(e);
};
export function panel(build, closed) {
  const box = h('div', {className: 'panel'}), veil = h('div', {className: 'veil'}, box);
  const close = () => { veil.remove(); closed?.(); };
  veil.onclick = e => { if (e.target === veil) close(); };
  build(box, close);
  document.body.append(veil);
}
