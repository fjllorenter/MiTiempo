// Descarga los avisos vigentes de AEMET (canal RSS + mensajes CAP; si falla, AEMET OpenData con clave) y escribe un único JSON.
// Uso: node herramientas/avisos.mjs <salida.json>
// Si algo falla termina con error y NO escribe nada, para no publicar datos incompletos como si fueran buenos.
import fs from 'node:fs';
import zlib from 'node:zlib';
const BASE = 'https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/';
const RSS = BASE + 'rss/CAP_AFAE_wah_RSS.xml';
const espera = ms => new Promise(r => setTimeout(r, ms));

async function pide(url) {
  let ultimo;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.text();
      if (r.status === 404) return null;           // aviso retirado entre el índice y la descarga
      ultimo = new Error(`${r.status} en ${url}`);
    } catch (e) { ultimo = e; }
    await espera(1500 * 2 ** i);
  }
  throw ultimo;
}
const des = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`)); return m ? des(m[1]) : ''; };
const tags = (x, t) => [...x.matchAll(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`, 'g'))].map(m => m[1]);
const param = (x, n) => { for (const p of tags(x, 'parameter')) if (tag(p, 'valueName').endsWith(n)) return tag(p, 'value'); return ''; };

export function leeCap(xml, zonas) {
  if (tag(xml, 'status') !== 'Actual' || tag(xml, 'msgType') === 'Cancel') return [];
  const info = tags(xml, 'info').find(i => tag(i, 'language').startsWith('es'));
  if (!info) return [];
  const nivel = param(info, 'nivel').toLowerCase();
  if (!['amarillo', 'naranja', 'rojo'].includes(nivel)) return [];
  const [cod, fen] = tag(info, 'eventCode').match(/<value>(.*?)<\/value>/)?.[1].split(';') ?? ['', ''];
  const [, magnitud = '', valor = ''] = param(info, 'parametro').split(';');
  return tags(info, 'area').map(a => {
    const zona = tag(tags(a, 'geocode')[0] ?? '', 'value'), nombre = tag(a, 'areaDesc');
    zonas[zona] ??= { n: nombre, p: tags(a, 'polygon').map(p => p.trim().split(/\s+/).map(c => c.split(',').map(v => +(+v).toFixed(3)))) };
    return { zona, nivel, cod, fen, magnitud, valor: valor.trim(), prob: param(info, 'probabilidad'), ini: tag(info, 'onset'), fin: tag(info, 'expires'), desc: tag(info, 'description'), consejo: tag(info, 'instruction'), emitido: tag(xml, 'sent') };
  });
}

/** Reserva: AEMET OpenData (necesita AEMET_API_KEY). Devuelve los mensajes CAP del último paquete elaborado. */
export async function porOpenData(clave) {
  const r = await fetch('https://opendata.aemet.es/opendata/api/avisos_cap/ultimoelaborado/area/esp', { headers: { api_key: clave, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  const j = await r.json(); if (!j.datos) throw new Error(`OpenData: ${j.estado ?? r.status} ${j.descripcion ?? ''}`);
  const t = await fetch(j.datos, { signal: AbortSignal.timeout(60000) }); if (!t.ok) throw new Error(`OpenData: ${t.status} al bajar los datos`);
  let b = Buffer.from(await t.arrayBuffer()); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const xs = [];
  for (let p = 0; p + 512 <= b.length && b[p];) { const n = parseInt(b.toString('ascii', p + 124, p + 136), 8) || 0; const x = b.toString('utf8', p + 512, p + 512 + n); if (x.includes('<alert')) xs.push(x); p += 512 + Math.ceil(n / 512) * 512; }
  if (!xs.length) throw new Error('OpenData: paquete sin mensajes CAP');
  return xs;
}

export async function descarga() {
  try { return await porRss(); }
  catch (e) {
    const k = process.env.AEMET_API_KEY; if (!k) throw e;
    console.warn(`Canal RSS no disponible (${e.message}); se usa OpenData`);
    const zonas = {}, avisos = (await porOpenData(k)).flatMap(x => leeCap(x, zonas));
    return cierra(zonas, avisos, avisos.map(a => a.emitido).sort().at(-1) ?? new Date().toISOString());
  }
}
async function porRss() {
  const rss = await pide(RSS);
  if (!rss?.includes('<rss')) throw new Error('El canal RSS de AEMET no tiene el formato esperado');
  const urls = [...new Set(tags(rss, 'link').map(des).filter(u => u.startsWith(BASE + 'cap/') && u.endsWith('.xml')))];
  const items = tags(rss, 'item').length;
  if (items && !urls.length && !/no hay avisos|sin avisos/i.test(rss)) throw new Error('El canal tiene elementos pero ningún mensaje CAP reconocible');
  const zonas = {}, avisos = [];
  const cola = [...urls];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let u; (u = cola.shift());) { const x = await pide(u); if (x) avisos.push(...leeCap(x, zonas)); }
  }));
  return cierra(zonas, avisos, tag(rss, 'pubDate'));
}
function cierra(zonas, avisos, fecha) {
  const ahora = Date.now();
  const vivos = avisos.filter(a => Date.parse(a.fin) > ahora);
  const orden = { rojo: 0, naranja: 1, amarillo: 2 };
  vivos.sort((a, b) => orden[a.nivel] - orden[b.nivel] || a.ini.localeCompare(b.ini) || a.zona.localeCompare(b.zona));
  const usadas = new Set(vivos.map(a => a.zona));
  for (const z of Object.keys(zonas)) if (!usadas.has(z)) delete zonas[z];
  return { generado: new Date().toISOString(), actualizado: new Date(fecha).toISOString(), fuente: 'AEMET', zonas, avisos: vivos };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (process.argv[2] === '--prueba-opendata') {
    const z = {}, a = (await porOpenData(process.env.AEMET_API_KEY)).flatMap(x => leeCap(x, z)); console.log(`OpenData responde: ${a.length} avisos`); process.exit(0);
  }
  const d = await descarga();
  fs.writeFileSync(process.argv[2], JSON.stringify(d));
  console.log(`${d.avisos.length} avisos en ${Object.keys(d.zonas).length} zonas`);
}
