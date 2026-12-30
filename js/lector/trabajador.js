// Lee trozos de las mallas públicas de los modelos fuera del hilo principal, solo con los bytes que hacen falta.
import { OmFileReader, OmDataType } from './om_lector.js';

const COLA = 65536, abiertos = new Map();
const espera = () => AbortSignal.timeout(25000);
async function trae(url, ini, tam) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { Range: `bytes=${ini}-${ini + tam - 1}` }, signal: espera() });
      if (r.status === 206) return new Uint8Array(await r.arrayBuffer());
      if (r.status < 500 || i) throw Object.assign(new Error('HTTP ' + r.status), { http: r.status });
    } catch (e) { if (i || e.http) throw e; }
  }
}
/** Archivo remoto: el índice va al final, así que se baja una vez y el resto se pide en paralelo. */
class Remoto {
  constructor(url) { this.url = url; this.previo = new Map(); }
  async abre() {
    const r = await fetch(this.url, { method: 'HEAD', signal: espera() }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { http: r.status });
    this.tam = +r.headers.get('content-length'); this.ini = Math.max(0, this.tam - COLA); this.cola = await trae(this.url, this.ini, this.tam - this.ini);
  }
  async count() { return this.tam; }
  async getBytes(o, n) {
    if (o >= this.ini) return this.cola.slice(o - this.ini, o - this.ini + n);
    const k = o + ',' + n, p = this.previo.get(k); if (p) { this.previo.delete(k); return p; }
    return trae(this.url, o, n);
  }
  async collectPrefetchTasks(o, n) { const k = o + ',' + n; if (o >= this.ini || this.previo.has(k)) return []; return [async () => { this.previo.set(k, await trae(this.url, o, n)); }]; }
  async close() {}
}
function abre(url) {
  let a = abiertos.get(url); if (a) { abiertos.delete(url); abiertos.set(url, a); return a; }
  a = (async () => { const f = new Remoto(url); await f.abre(); return OmFileReader.create(f); })(); a.catch(() => abiertos.delete(url)); abiertos.set(url, a);
  if (abiertos.size > 24) abiertos.delete(abiertos.keys().next().value);
  return a;
}
/** Columnas x0..x1 y filas y0..y1 (sin incluir la última). Con vuelta = columnas del globo, x puede salirse y se da la vuelta. */
async function lee({ url, v, x0, x1, y0, y1, vuelta }) {
  const f = await abre(url), c = await f.getChildByName(v); if (!c) throw new Error('Falta ' + v);
  try {
    const nx = x1 - x0, ny = y1 - y0, trozos = [];
    if (vuelta) for (let x = x0; x < x1;) { const a = ((x % vuelta) + vuelta) % vuelta, n = Math.min(x1 - x, vuelta - a); trozos.push([x - x0, a, n]); x += n; } else trozos.push([0, x0, nx]);
    const r = new Float32Array(nx * ny);
    for (const [en, a, n] of trozos) {
      const d = await c.read({ type: OmDataType.FloatArray, ranges: [{ start: y0, end: y1 }, { start: a, end: a + n }], ioSizeMerge: 12000n, ioSizeMax: 262144n });
      if (trozos.length === 1) return d;
      for (let y = 0; y < ny; y++) r.set(d.subarray(y * n, y * n + n), y * nx + en);
    }
    return r;
  } finally { c.dispose(); }
}
self.onmessage = async ({ data: { id, ...q } }) => {
  try { const r = await lee(q); self.postMessage({ id, r }, [r.buffer]); }
  catch (e) { self.postMessage({ id, e: e.message, http: e.http ?? 0 }); }
};
