// Historique de navigation, en mémoire seulement.
export function createHistory(show) {
  const stack = [], roots = new Map();
  let i = -1;
  const save = () => { if (i >= 0) stack[i].scroll = scrollY; };
  const display = () => {
    const e = stack[i];
    if (e.page === 'root') roots.set(e.tab, e);
    show(e, i > 0, i < stack.length - 1);
  };
  const api = {
    push(entry) { save(); stack.splice(i + 1); stack.push({scroll: 0, ...entry}); i++; display(); },
    tab(tab) {
      // Second appui sur l’onglet affiché : retour à l’état normal.
      if (stack[i]?.tab === tab && stack[i].page === 'root') {
        if (Object.keys(stack[i].view).length) api.push({tab, page: 'root', view: {}});
        else scrollTo({top: 0, behavior: 'smooth'});
        return;
      }
      save(); api.push(roots.get(tab) ?? {tab, page: 'root', view: {}});
    },
    open(page, id) { api.push({tab: stack[i].tab, page, id, view: {}}); },
    back() { if (i > 0) { save(); i--; display(); } },
    forward() { if (i < stack.length - 1) { save(); i++; display(); } },
    view(view) { api.push({...stack[i], view, scroll: 0}); },
    refresh: () => display(),
  };
  return api;
}
