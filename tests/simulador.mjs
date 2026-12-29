// Servidor simulado para las pruebas: responde con la forma de las API reales.
// Los modelos son previsiones REALES del 29-12-2026 (bucket público de Open-Meteo). ICON se simula a partir de los demás
// y los miembros de los conjuntos y la climatología son SINTÉTICOS: sirven para probar la app, no para mirar el tiempo.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
const R = new URL('..', import.meta.url).pathname, lee = n => JSON.parse(fs.readFileSync(`${R}tests/datos/${n}.json`));
const F = { madrid: lee('madrid'), oviedo: lee('oviedo') }, AV = lee('avisos');
export const AHORA = new Date('2026-12-29T13:30:00Z');
const T0 = Date.UTC(2026, 11, 28, 23) / 1000, H = Array.from({ length: 336 }, (_, i) => T0 + i * 3600);
const rnd = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const nor = r => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(6.2832 * r());
const med = xs => { xs = xs.filter(x => x != null); return xs.length ? xs.reduce((a, b) => a + b) / xs.length : null; };
function serie(f, m, v) {
  const i0 = f.time.indexOf(T0);
  if (m === 'dwd_icon_seamless') return H.map((_, i) => i > 180 ? null : med(['ecmwf_ifs', 'ukmo_seamless', 'meteofrance_seamless'].map(k => f.models[k]?.[v]?.[i + i0])));
  if (v === 'temperature_850hPa') return serie(f, m, 'temperature_2m').map(x => x == null ? null : x * .5 - 3);
  if (v === 'geopotential_height_500hPa') return serie(f, m, 'pressure_msl').map(x => x == null ? null : 5500 + (x - 1015) * 9);
  const s = f.models[m]?.[v]; return H.map((_, i) => s?.[i + i0] ?? null);
}
const ENS = { ecmwf_ifs025_ensemble: [51, 'ecmwf_aifs025_single', 336], ecmwf_aifs025_ensemble: [51, 'ecmwf_aifs025_single', 336], ncep_gefs_seamless: [31, 'ncep_gfs_seamless', 336], dwd_icon_seamless_eps: [40, 'dwd_icon_seamless', 180], ukmo_global_ensemble_20km: [18, 'ecmwf_aifs025_single', 192], cmc_gem_geps: [21, 'ncep_aigfs025', 336] };
const SD = { temperature_2m: 3.2, pressure_msl: 8, wind_speed_10m: 6, wind_gusts_10m: 11, cloud_cover: 38, precipitation: 0 };
function conjunto(f, id) {
  const [n, b, fin] = ENS[id], hourly = { time: H.filter((_, i) => i % 3 === 0) };
  for (const v of Object.keys(SD)) {
    if (id.includes('aifs') && v === 'wind_gusts_10m') { hourly[v] = hourly.time.map(() => null); continue; }
    const base = serie(f, v === 'wind_gusts_10m' && b.includes('ai') ? 'ncep_gfs_seamless' : b, v);
    for (let m = 0; m < n; m++) {
      const r = rnd(m * 7919 + id.length * 131 + v.length), fase = rnd(m * 31 + id.length)() < .35 ? 1 : -.5; let a = nor(r);
      hourly[m ? `${v}_member${String(m).padStart(2, '0')}` : v] = hourly.time.map((_, k) => {
        const i = k * 3, c = Math.min(1, i / 260) ** 1.1; a = .95 * a + .31 * nor(r); if (i >= fin) return null;
        if (v === 'precipitation') { let s = 0; for (let j = Math.max(0, i - 2); j <= i; j++) s += base[j] ?? 0; return +Math.max(0, s * Math.exp(a * (.3 + c)) + (a * fase > 1.1 && c > .3 ? a : 0)).toFixed(1); }
        if (base[i] == null) return null; let x = base[i] + a * SD[v] * (.12 + c) + (v === 'temperature_2m' ? fase * 3 * c : v === 'pressure_msl' ? -fase * 6 * c : 0);
        if (v !== 'temperature_2m' && v !== 'pressure_msl') x = Math.max(0, x); if (v === 'cloud_cover') x = Math.min(100, x); return +x.toFixed(1);
      });
    }
  }
  return { latitude: f.lat, longitude: f.lon, elevation: 650, timezone: 'Europe/Madrid', utc_offset_seconds: 3600, hourly };
}
const fecha = t => new Date(t * 1000).toISOString().slice(0, 10);
/** op.fallo: 'limite' | 'red' | 'ens' | 'api' */
export function responde(url, op = {}) {
  const u = new URL(url), p = u.searchParams, ok = b => ({ status: 200, body: JSON.stringify(b) });
  if (u.hostname.startsWith('raw.') || u.pathname.endsWith('/datos/avisos.json')) return op.fallo === 'avisos' ? { status: 500, body: '{}' } : ok({ ...AV, generado: new Date(AHORA - 6e5).toISOString() });
  if (op.fallo === 'red') return null;
  if (op.fallo === 'limite') return { status: 429, body: '{"error":true,"reason":"Daily API request limit exceeded. Please try again tomorrow."}' };
  const f = +p.get('latitude')?.split(',')[0] > 42 ? F.oviedo : F.madrid;
  if (u.hostname.startsWith('ensemble')) return op.fallo === 'ens' || op.sinEns?.includes(p.get('models')) ? { status: 429, body: '{"error":true,"reason":"Minutely API request limit exceeded."}' } : ok(conjunto(f, p.get('models')));
  if (u.hostname.startsWith('archive')) {
    const r = rnd(Date.parse(p.get('start_date')) / 1e9 | 0), d = { time: [] }; for (const v of p.get('daily').split(',')) d[v] = [];
    for (let t = Date.parse(p.get('start_date')); t <= Date.parse(p.get('end_date')); t += 864e5) { d.time.push(fecha(t / 1000)); const x = nor(r); for (const v of p.get('daily').split(',')) d[v].push(+(v.includes('max') && v.includes('temp') ? 10.5 + 3.4 * x : v.includes('temp') ? (v.includes('min') ? 2 : 6) + 3.3 * x : v.includes('press') ? 1023 + 9 * nor(r) : v.includes('prec') ? Math.max(0, nor(r) * 5 - 3) : v.includes('cloud') ? 50 + 28 * Math.tanh(nor(r)) : v.includes('gust') ? 30 + 12 * nor(r) : 10 + 4 * nor(r)).toFixed(1)); }
    return ok({ daily: d });
  }
  if (u.hostname.startsWith('geocoding')) return ok({ results: [{ name: 'Oviedo', latitude: 43.3603, longitude: -5.8448, country_code: 'ES', country: 'España', admin1: 'Principado de Asturias' }, { name: '<img src=x onerror=alert(1)>', latitude: 28.67, longitude: -81.21, country_code: 'US', country: 'Estados Unidos', admin1: 'Florida' }] });
  if (u.hostname.includes('amazonaws')) return ok({ last_run_initialisation_time: T0 + 3600 * 7 });
  if (p.get('daily')) {
    const la = p.get('latitude').split(','), lo = p.get('longitude').split(',');
    return ok(la.map((x, i) => { const r = rnd(+x * 1000 + i | 0), k = 14 - (+x - 40) * .8, t = Array.from({ length: 14 }, (_, j) => fecha(T0 + 3600 + j * 86400)); const mx = t.map(() => +(k + 2.5 * nor(r)).toFixed(1)); return { latitude: +x, longitude: +lo[i], daily: { time: t, temperature_2m_max: mx, temperature_2m_min: mx.map(v => +(v - 5 - 5 * r()).toFixed(1)), precipitation_sum: t.map(() => +Math.max(0, nor(r) * 6 - 3).toFixed(1)), wind_gusts_10m_max: t.map(() => 20 + 50 * r()), weather_code: t.map(() => [0, 2, 3, 61, 80, 45, 71, 95][r() * 8 | 0]) } }; }));
  }
  const ms = p.get('models').split(',');
  if (op.fallo === 'api' && (ms.length > 1 || ms[0] === 'jma_seamless')) return { status: 400, body: '{"error":true,"reason":"Data corrupted at path"}' };
  const hourly = { time: H }; for (const m of ms) for (const v of p.get('hourly').split(',')) hourly[ms.length > 1 ? `${v}_${m}` : v] = serie(f, m, v);
  return ok({ latitude: f.lat, longitude: f.lon, elevation: f === F.madrid ? 657 : 226, timezone: 'Europe/Madrid', utc_offset_seconds: 3600, hourly });
}
const TIPO = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webmanifest: 'application/manifest+json' };
export const servidor = puerto => new Promise(r => { const s = http.createServer((q, a) => { let p = path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html'; fs.readFile(R + p, (e, b) => { a.writeHead(e ? 404 : 200, { 'content-type': TIPO[p.split('.').pop()] ?? 'text/plain' }); a.end(e ? 'no' : b); }); }).listen(puerto, () => r(s)); });
