const open = new Promise((ok, ko) => {
  const r = indexedDB.open('cinema-images', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('img');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
async function run(mode, work) {
  const tx = (await open).transaction('img', mode), out = work(tx.objectStore('img'));
  return new Promise((ok, ko) => { tx.oncomplete = () => ok(out); tx.onerror = tx.onabort = () => ko(tx.error); });
}
export const replaceImages = files => run('readwrite', s => {
  s.clear();
  for (const f of files) s.put(f.data.slice().buffer, f.name);
});
export async function getImage(path) {
  const r = await run('readonly', s => s.get(path));
  return r.result;
}
export const putImage = (path, data) => run('readwrite', s => s.put(data, path));
export async function allImages() {
  const [keys, values] = await run('readonly', s => [s.getAllKeys(), s.getAll()]);
  return keys.result.map((name, i) => ({name, data: new Uint8Array(values.result[i])}));
}
