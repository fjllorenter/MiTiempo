// Convierte los datos descargados en lo que muestran las pantallas.
import * as E from './estadistica.js';
import { MODELOS, CONJUNTOS, MAGNITUDES, MAG, DIRECCION } from './modelos.js';
import { normal } from './datos.js';

const fmt = {};
export const partes = (t, tz) => {
  const f = fmt[tz] ??= new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(t * 1000).map(x => [x.type, x.value]));
  return { f: `${p.year}-${p.month}-${p.day}`, h: +p.hour };
};
/** Días locales presentes en el eje temporal, con su inicio y su fin reales (23, 24 o 25 horas). */
export function dias(t, tz) {
  const r = [];
  for (const x of t) { const { f } = partes(x, tz); if (r.at(-1)?.f !== f) { if (r.length) r.at(-1).fin = x; r.push({ f, ini: x }); } }
  if (r.length) r.at(-1).fin = t.at(-1) + (t[1] - t[0]);
  return r.filter(d => d.fin - d.ini >= 12 * 3600);
}

/** Instantes de una magnitud donde se combinan los conjuntos. Devuelve {t, c[]} con c = combina() o null. */
export function bandas(ens, id) {
  const ss = Object.values(ens).filter(s => s.m[id]); if (!ss.length) return null;
  const t = ss.reduce((a, s) => s.t.length > a.length ? s.t : a, []), lim = MAG[id].lim;
  const ix = ss.map(s => new Map(s.t.map((x, i) => [x, i])));
  return { t, paso: t[1] - t[0], c: t.map(x => E.combina(ss.map((s, k) => { const i = ix[k].get(x); return i === undefined ? [] : s.m[id].map(m => m[i]); }), lim)) };
}
export function bandasModelos(d, ids, id) {
  const ms = ids.map(m => d.m[m]?.[id]).filter(Boolean);
  return { t: d.t, paso: d.t[1] - d.t[0], c: d.t.map((_, i) => E.combinaModelos(ms.map(m => m[i]), MAG[id].lim)) };
}

export const resumenHoras = (d, ids, id) => d.t.map((_, i) => E.resumen(ids.map(m => d.m[m]?.[id]?.[i])));
export const direccionHoras = (d, ids) => d.t.map((_, i) => E.mediaDireccion(ids.map(m => d.m[m]?.[DIRECCION]?.[i])));

/** Resumen por días de cada modelo: {tmax, tmin, y una clave por magnitud} */
export function diario(t, series, ds) {
  const r = {};
  if (series.temperature_2m) {
    const T = series.temperature_2m, x = m => t[1] - t[0] >= 10800 ? E.afinaExtremos(T, m) : T;
    r.tmax = E.porDias(t, x('max'), ds, 'max'); r.tmin = E.porDias(t, x('min'), ds, 'min');
  }
  for (const g of MAGNITUDES) if (series[g.id]) r[g.id] = E.porDias(t, series[g.id], ds, g.dia);
  return r;
}
export const diarioModelos = (d, ds) => Object.fromEntries(Object.entries(d.m).map(([id, s]) => [id, diario(d.t, s, ds)]));

/** Miembros de cada conjunto resumidos por días: {sistema: {clave: [miembro][día]}} */
export function diarioConjuntos(ens, ds) {
  const o = {};
  for (const [s, e] of Object.entries(ens)) {
    const n = Math.max(...Object.values(e.m).map(m => m.length)), r = {};
    for (let i = 0; i < n; i++) {
      const x = diario(e.t, Object.fromEntries(Object.entries(e.m).filter(([, m]) => m[i]).map(([k, m]) => [k, m[i]])), ds);
      for (const [k, v] of Object.entries(x)) (r[k] ??= []).push(v);
    }
    o[s] = r;
  }
  return o;
}
const LIM = { precipitation: [0], wind_speed_10m: [0], wind_gusts_10m: [0], cloud_cover: [0, 100] };

const PESO = { temperature_2m: 0.35, precipitation: 0.3, pressure_msl: 0.2, wind_speed_10m: 0.15 };
export const nivel = p => p === null ? null : p >= 0.7 ? 'alta' : p >= 0.4 ? 'media' : 'baja';

/**
 * Estadística completa de cada día.
 * Con conjuntos usa sus miembros; sin ellos, la dispersión entre los modelos activos.
 */
export function porDia(d, ids, dm, dc, ds, clima) {
  const hayEns = Object.keys(dc).length > 0;
  return ds.map((dia, i) => {
    const del = k => ids.map(m => dm[m]?.[k]?.[i]);
    const miembros = k => Object.values(dc).map(s => (s[k] ?? []).map(m => m[i])).filter(x => x.some(E.hay));
    const comb = (k, f = x => x) => {
      const g = x => E.hay(x) ? f(x) : null;
      return (hayEns ? E.combina(miembros(k).map(m => m.map(g)), f === Math.log1p ? [] : LIM[k]) : null) ?? E.combinaModelos(del(k).map(g), f === Math.log1p ? [] : LIM[k]);
    };
    const nor = normal(clima, dia.f), r = { ...dia, nor, mod: {}, ens: {}, pred: {}, refClima: !!nor };
    for (const k of ['tmax', 'tmin', ...MAGNITUDES.map(m => m.id)]) { r.mod[k] = E.resumen(del(k)); r.ens[k] = comb(k); }
    let s = 0, w = 0;
    for (const g of MAGNITUDES) {
      const c = g.log ? comb(g.id, Math.log1p) : r.ens[g.id];
      const p = c ? E.predictibilidad(c.varianza, nor?.[g.id]?.varianza ?? g.ref ** 2) : null;
      r.pred[g.id] = p;
      if (p !== null && PESO[g.id]) { s += p * PESO[g.id]; w += PESO[g.id]; }
    }
    r.fiab = w > 0.5 ? s / w : null; r.nivel = nivel(r.fiab);
    const pr = (k, f) => { const m = miembros(k); return m.length ? E.probabilidad(m, f) : E.probabilidad([del(k)], f); };
    r.pr = {
      lluvia: pr('precipitation', x => x >= 0.2), lluvia1: pr('precipitation', x => x >= 1), lluvia5: pr('precipitation', x => x >= 5), lluvia10: pr('precipitation', x => x >= 10), lluvia20: pr('precipitation', x => x >= 20),
      racha50: pr('wind_gusts_10m', x => x >= 50), racha70: pr('wind_gusts_10m', x => x >= 70), racha90: pr('wind_gusts_10m', x => x >= 90),
      helada: pr('tmin', x => x < 0), tropical: pr('tmin', x => x >= 20), calor35: pr('tmax', x => x >= 35), nubes: pr('cloud_cover', x => x >= 75),
      calido: nor?.tmax ? pr('tmax', x => x > nor.tmax.media) : null,
    };
    // Valor central: la media de los modelos, igual que en las tablas; con menos de tres, la mediana de los conjuntos.
    const cen = k => r.mod[k].n >= 3 || !r.ens[k] ? r.mod[k].media : r.ens[k].q[E.IP.p50];
    r.cen = Object.fromEntries(['tmax', 'tmin', ...MAGNITUDES.map(m => m.id)].map(k => [k, cen(k)]));
    r.nModelos = ids.filter(m => E.hay(dm[m]?.tmax?.[i])).length;
    r.nSistemas = r.ens.temperature_2m?.metodo === 'conjuntos' ? r.ens.temperature_2m.K : 0;
    r.nMiembros = r.ens.temperature_2m?.metodo === 'conjuntos' ? r.ens.temperature_2m.n : 0;
    return r;
  });
}

/** Escenarios de los días 5 a 12 a partir de los miembros con datos completos. */
export function escenarios(dc, ds) {
  const a = 4, b = Math.min(12, ds.length), filas = [];
  if (b - a < 4) return null;
  for (const [s, r] of Object.entries(dc)) {
    const completos = [];
    (r.temperature_2m ?? []).forEach((_, i) => {
      const c = { t: r.temperature_2m[i], h: r.pressure_msl?.[i], p: r.precipitation?.[i] };
      if (!c.h || !c.p) return;
      const v = Object.fromEntries(Object.entries(c).map(([k, x]) => [k, x.slice(a, b)]));
      if (Object.values(v).every(x => x.length === b - a && x.every(E.hay))) completos.push({ sistema: s, i, campos: { t: v.t, h: v.h, p: v.p.map(Math.log1p) } });
    });
    completos.forEach(f => filas.push({ ...f, peso: 1 / completos.length }));
  }
  const e = E.escenarios(filas); if (!e) return null;
  const orden = e.pesos.map((p, j) => [p, j]).sort((x, y) => y[0] - x[0]).map(x => x[1]);
  return {
    a, b, silueta: e.silueta, n: filas.length, lista: orden.map(j => {
      const fs = filas.filter((_, i) => e.grupos[i] === j), w = fs.reduce((s, f) => s + f.peso, 0);
      const med = (k, d) => fs.reduce((s, f) => s + f.peso * (dc[f.sistema][k]?.[f.i]?.[d] ?? 0), 0) / w;
      const serie = k => Array.from({ length: b - a }, (_, x) => med(k, a + x)), sis = {};
      fs.forEach(f => { sis[f.sistema] = (sis[f.sistema] ?? 0) + 1; });
      return { peso: e.pesos[j], n: fs.length, tmax: serie('tmax'), tmin: serie('tmin'), presion: serie('pressure_msl'), lluvia: serie('precipitation'), sis };
    }),
  };
}

/** Comprueba si un punto está dentro de los polígonos [[lat, lon]…] y, si no, a qué distancia queda (km). */
export function distanciaZona(lat, lon, polis) {
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57; let min = Infinity;
  for (const p of polis) {
    let d = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [y1, x1] = p[i], [y2, x2] = p[j];
      if ((y1 > lat) !== (y2 > lat) && lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) d = !d;
      const ax = (x1 - lon) * kx, ay = (y1 - lat) * ky, bx = (x2 - x1) * kx, by = (y2 - y1) * ky;
      const u = Math.max(0, Math.min(1, -(ax * bx + ay * by) / (bx * bx + by * by || 1)));
      min = Math.min(min, Math.hypot(ax + u * bx, ay + u * by));
    }
    if (d) return 0;
  }
  return min;
}
export const nombreModelo = id => [...MODELOS, ...CONJUNTOS].find(m => m.id === id)?.n ?? id;
