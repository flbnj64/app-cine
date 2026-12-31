// ZIP sans compression (les JPEG sont déjà compressés).
const TABLE = Array.from({length: 256}, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = d => { let c = ~0; for (const b of d) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

export function readZip(buffer) {
  const v = new DataView(buffer), text = new TextDecoder();
  let end = buffer.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Fichier ZIP illisible');
  const files = [];
  for (let n = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); n > 0; n--) {
    if (v.getUint16(p + 10, true) !== 0) throw new Error('ZIP compressé : utilise le fichier images.zip d’origine');
    const size = v.getUint32(p + 20, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = text.decode(new Uint8Array(buffer, p + 46, len));
    const data = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
    files.push({name, data: new Uint8Array(buffer, data, size)});
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}

export function writeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  const header = (size, fields) => {
    const v = new DataView(new ArrayBuffer(size));
    for (const [at, value, bytes] of fields) v[bytes === 4 ? 'setUint32' : 'setUint16'](at, value, true);
    return new Uint8Array(v.buffer);
  };
  for (const {name, data} of files) {
    const n = enc.encode(name), c = crc(data), len = data.length;
    parts.push(header(30, [[0, 0x04034b50, 4], [4, 20], [6, 0x800], [14, c, 4], [18, len, 4], [22, len, 4], [26, n.length]]), n, data);
    central.push(header(46, [[0, 0x02014b50, 4], [4, 20], [6, 20], [8, 0x800], [16, c, 4], [20, len, 4], [24, len, 4], [28, n.length], [42, offset, 4]]), n);
    offset += 30 + n.length + len;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = header(22, [[0, 0x06054b50, 4], [8, files.length], [10, files.length], [12, size, 4], [16, offset, 4]]);
  return new Blob([...parts, ...central, end], {type: 'application/zip'});
}
