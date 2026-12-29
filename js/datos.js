// Descarga y guardado temporal de datos. Fuentes: Open-Meteo (CC BY 4.0) y AEMET.
import { MODELOS, CONJUNTOS, MAGNITUDES, ALTURA, DIRECCION } from './modelos.js';
import { media, varianza, hay } from './estadistica.js';

const API = 'https://api.open-meteo.com/v1/forecast', ENS = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const HIST = 'https://archive-api.open-meteo.com/v1/archive', GEO = 'https://geocoding-api.open-meteo.com/v1/search';
const META = 'https://openmeteo.s3.amazonaws.com/data/';
export const DIAS = 14;

export class ErrorDatos extends Error { constructor(tipo, msg) { super(msg); this.tipo = tipo; } }

// ---------- Caché en IndexedDB (con memoria como alternativa) ----------
const mem = new Map();
let bd;
const abre = () => bd ??= new Promise(res => {
  try {
    const p = indexedDB.open('mitiempo', 1);
    p.onupgradeneeded = () => p.result.createObjectStore('c');
    p.onsuccess = () => res(p.result); p.onerror = () => res(null);
  } catch { res(null); }
});
async function lee(k) {
  if (mem.has(k)) return mem.get(k);
  const d = await abre(); if (!d) return null;
  return new Promise(r => { const q = d.transaction('c').objectStore('c').get(k); q.onsuccess = () => r(q.result ?? null); q.onerror = () => r(null); });
}
async function guarda(k, v) {
  const e = { t: Date.now(), v }; mem.set(k, e);
  const d = await abre(); if (!d) return;
  try { d.transaction('c', 'readwrite').objectStore('c').put(e, k); } catch { /* sin espacio: basta la memoria */ }
}
/** Borra lo que tenga más de 8 días para no llenar el móvil. */
export async function limpia() {
  const d = await abre(); if (!d) return;
  const s = d.transaction('c', 'readwrite').objectStore('c'), q = s.openCursor();
  q.onsuccess = () => { const c = q.result; if (!c) return; if (Date.now() - c.value.t > 8 * 864e5) c.delete(); c.continue(); };
}
/** Devuelve lo guardado si es reciente; si la red falla, también lo caducado, marcado con «viejo». */
async function conCache(k, minutos, f, forzar) {
  const g = await lee(k);
  if (g && !forzar && Date.now() - g.t < minutos * 60000) return { v: g.v, t: g.t };
  try { const v = await f(); await guarda(k, v); return { v, t: Date.now() }; }
  catch (e) { if (g) return { v: g.v, t: g.t, viejo: true, error: e }; throw e; }
}

async function json(url, params, señal) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params ?? {})) u.searchParams.set(k, v);
  let r;
  try { r = await fetch(u, { signal: señal ?? AbortSignal.timeout(30000) }); }
  catch (e) { if (señal?.aborted) throw e; throw new ErrorDatos('red', 'No hay conexión con el servidor de datos'); }
  if (r.status === 429) throw new ErrorDatos('limite', 'Se ha alcanzado el límite gratuito de consultas de Open-Meteo');
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new ErrorDatos('api', j?.reason ?? `Error ${r.status} del servidor de datos`);
  if (!j) throw new ErrorDatos('api', 'Respuesta incompleta del servidor');
  return j;
}
const punto = l => ({ latitude: l.lat.toFixed(4), longitude: l.lon.toFixed(4), timezone: 'auto', timeformat: 'unixtime' });
const clave = l => `${l.lat.toFixed(3)},${l.lon.toFixed(3)}`;

// ---------- Modelos deterministas ----------
const VARS = [...MAGNITUDES, ...ALTURA].map(m => m.id).concat(DIRECCION);
function separa(j, ids) {
  const o = {};
  for (const id of ids) {
    const s = {}; let algo = false;
    for (const v of VARS) {
      const x = j.hourly[`${v}_${id}`] ?? (ids.length === 1 ? j.hourly[v] : null);
      if (x?.some(hay)) { s[v] = x; algo = true; }
    }
    if (algo) o[id] = s;
  }
  return o;
}
export const modelos = (l, forzar) => conCache('m2|' + clave(l), 45, async () => {
  const ids = MODELOS.map(m => m.id), p = { ...punto(l), hourly: VARS.join(), forecast_days: DIAS };
  let j, o;
  try { j = await json(API, { ...p, models: ids.join() }); o = separa(j, ids); }
  catch (e) {
    if (e.tipo !== 'api') throw e;
    // Si un modelo se retira, la petición conjunta falla entera: se piden por separado y se usa lo que haya.
    const r = await Promise.allSettled(ids.map(async id => { const x = await json(API, { ...p, models: id }); return [x, separa(x, [id])]; }));
    const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value);
    if (!ok.length) throw e;
    // El eje temporal es común porque todas las peticiones usan el mismo lugar y los mismos días.
    j = ok[0][0]; o = Object.assign({}, ...ok.filter(x => x[0].hourly.time[0] === j.hourly.time[0]).map(x => x[1]));
  }
  if (!Object.keys(o).length) throw new ErrorDatos('sinDatos', 'Ningún modelo tiene datos para este punto');
  return { t: j.hourly.time, tz: j.timezone, alt: j.elevation, m: o };
}, forzar);

// ---------- Conjuntos: una petición por sistema para que un fallo no tumbe el resto ----------
const VENS = MAGNITUDES.map(m => m.id);
export const conjunto = (l, id, forzar) => conCache(`e2|${id}|${clave(l)}`, 180, async () => {
  const j = await json(ENS, { ...punto(l), hourly: VENS.join(), models: id, forecast_days: DIAS, temporal_resolution: 'hourly_3' }), o = {};
  for (const v of VENS) {
    const ks = Object.keys(j.hourly).filter(k => k === v || k.startsWith(v + '_member')).sort();
    const ms = ks.map(k => j.hourly[k]).filter(x => x.some(hay));
    if (ms.length >= 5) o[v] = ms;
  }
  if (!Object.keys(o).length) throw new ErrorDatos('sinDatos', 'Sin datos en este punto');
  return { t: j.hourly.time, m: o };
}, forzar);

// ---------- Climatología ERA5: últimos 10 años en torno a estas fechas ----------
const CL = { tmax: 'temperature_2m_max', tmin: 'temperature_2m_min', temperature_2m: 'temperature_2m_mean', precipitation: 'precipitation_sum', wind_speed_10m: 'wind_speed_10m_mean', wind_gusts_10m: 'wind_gusts_10m_max', pressure_msl: 'pressure_msl_mean', cloud_cover: 'cloud_cover_mean' };
const fecha = d => d.toISOString().slice(0, 10);
export const climatologia = l => conCache(`k2|${l.lat.toFixed(1)},${l.lon.toFixed(1)}`, 6 * 1440, async () => {
  const hoy = new Date(), años = Array.from({ length: 10 }, (_, i) => hoy.getUTCFullYear() - 1 - i), filas = [];
  const pide = async a => {
    const c = Date.UTC(a, hoy.getUTCMonth(), hoy.getUTCDate());
    const j = await json(HIST, { latitude: l.lat.toFixed(2), longitude: l.lon.toFixed(2), timezone: 'auto', models: 'era5_seamless', daily: Object.values(CL).join(), start_date: fecha(new Date(c - 8 * 864e5)), end_date: fecha(new Date(Math.min(c + 29 * 864e5, Date.now() - 7 * 864e5))) });
    j.daily.time.forEach((f, i) => filas.push({ d: Math.round((Date.parse(f) - c) / 864e5), ...Object.fromEntries(Object.entries(CL).map(([k, v]) => [k, j.daily[v]?.[i] ?? null])) }));
  };
  for (let i = 0; i < años.length; i += 4) await Promise.all(años.slice(i, i + 4).map(pide));
  return { hoy: Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()), filas };
});
/** Normales y varianza climática para una fecha AAAA-MM-DD (ventana de ±7 días). */
export function normal(clima, f) {
  if (!clima) return null;
  const d = Math.round((Date.parse(f) - clima.hoy) / 864e5), fs = clima.filas.filter(x => Math.abs(x.d - d) <= 7);
  if (fs.length < 60) return null;
  const r = { n: fs.length };
  for (const k of Object.keys(CL)) {
    const v = fs.map(x => x[k]).filter(hay);
    if (v.length >= 60) r[k] = { media: media(v), varianza: varianza(k === 'precipitation' ? v.map(Math.log1p) : v) };
  }
  return r;
}

// ---------- Hora de la última pasada de cada modelo ----------
export const pasadas = () => conCache('p1', 20, async () => {
  const r = await Promise.allSettled(MODELOS.map(async m => [m.id, (await json(`${META}${m.meta}/static/meta.json`)).last_run_initialisation_time]));
  return Object.fromEntries(r.filter(x => x.status === 'fulfilled').map(x => x.value));
});

// ---------- Resumen de una zona ----------
export const zona = (id, cs, forzar) => conCache(`z2|${id}`, 60, async () => {
  const j = await json(API, { latitude: cs.map(c => c[1]).join(), longitude: cs.map(c => c[2]).join(), timezone: 'auto', forecast_days: DIAS, daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max,weather_code' });
  return (Array.isArray(j) ? j : [j]).map((x, i) => ({ n: cs[i][0], lat: cs[i][1], lon: cs[i][2], d: x.daily }));
}, forzar);

// ---------- Lugares ----------
const locales = new Map();
export const local = f => {
  if (!locales.has(f)) locales.set(f, fetch(`datos/geo/${f}.json`).then(r => { if (!r.ok) throw new ErrorDatos('red', 'No se pudo cargar el mapa'); return r.json(); }).catch(e => { locales.delete(f); throw e; }));
  return locales.get(f);
};
export async function busca(q, señal) {
  const j = await json(GEO, { name: q, count: 10, language: 'es', format: 'json' }, señal);
  return (j.results ?? []).map(r => ({ n: r.name, lat: r.latitude, lon: r.longitude, pais: r.country_code, sub: [r.admin2, r.admin1, r.country].filter((x, i, a) => x && a.indexOf(x) === i && x !== r.name).join(', ') }));
}

// ---------- Avisos ----------
function urlAvisos() {
  const [u, r] = [location.hostname.split('.')[0], location.pathname.split('/')[1]];
  return location.hostname.endsWith('.github.io') ? `https://raw.githubusercontent.com/${u}/${r}/datos/avisos.json` : 'datos/avisos.json';
}
export const avisos = forzar => conCache('a1', 10, async () => {
  const j = await json(new URL(urlAvisos(), location.href), forzar ? { t: Math.floor(Date.now() / 60000) } : {});
  if (!j.avisos || !j.zonas) throw new ErrorDatos('api', 'Avisos con formato desconocido');
  return j;
}, forzar);
