// Mallas de los modelos para el mapa. Datos: Open-Meteo (CC BY 4.0), repositorio público en Amazon S3.
const S3 = 'https://openmeteo.s3.amazonaws.com/data_spatial/';
/**
 * m: carpeta; z: [oeste, sur, paso en x, paso en y, columnas, filas]; ancho: grados de longitud que se pueden pedir de una vez;
 * uv: false si el viento llega como velocidad y dirección; otros: capas que están en otra carpeta; sin: capas que no publica.
 */
const G025 = [-180, -90, .25, .25, 1440, 721];
export const MALLAS = [
  { id: 'ecmwf', n: 'ECMWF IFS', det: '25 km', m: 'ecmwf_ifs025', z: G025 },
  { id: 'aifs', n: 'ECMWF AIFS (IA)', det: '25 km', m: 'ecmwf_aifs025_single', z: G025, sin: ['rachas', 'cape'] },
  { id: 'gfs', n: 'GFS', det: '13 km', m: 'ncep_gfs013', z: [-180, -89.912125, 360 / 3072, 179.82425 / 1535, 3072, 1536], ancho: 90, otros: { m: 'ncep_gfs025', z: G025, capas: ['rachas', 'presion', 'cape'] } },
  { id: 'ukmo', n: 'UKMO', det: '10 km', m: 'ukmo_global_deterministic_10km', z: [-180, -90, .140625, .09375, 2560, 1920], ancho: 70, uv: false },
  { id: 'gem', n: 'GEM', det: '15 km', m: 'cmc_gem_gdps_15km', z: [-180, -90, .15, .15, 2400, 1201], ancho: 90, uv: false, sin: ['cape'] },
  { id: 'arpege', n: 'ARPEGE', det: '10 km · Europa', m: 'meteofrance_arpege_europe', z: [-32, 20, .1, .1, 741, 521], zona: [-32, 20, 42, 72] },
  { id: 'arome', n: 'AROME', det: '2,5 km · Francia y norte de España', m: 'meteofrance_arome_france0025', z: [-12, 37.5, .025, .025, 1121, 717], zona: [-12, 37.5, 16, 55.4], ancho: 30 },
];
const VARS = { temp: 'temperature_2m', lluvia: 'precipitation', rachas: 'wind_gusts_10m', nubes: 'cloud_cover', presion: 'pressure_msl', cape: 'cape' };
const parte = (M, capa) => M.otros?.capas.includes(capa) ? M.otros : M;

// ---------- Trabajador ----------
let t, sig = 0; const pend = new Map();
function pide(q) {
  if (!t) {
    t = new Worker(new URL('./lector/trabajador.js', import.meta.url), { type: 'module' });
    t.onmessage = ({ data }) => { const p = pend.get(data.id); pend.delete(data.id); if (data.r) p?.[0](data.r); else p?.[1](Object.assign(new Error(data.e), { http: data.http })); };
    t.onerror = () => { for (const p of pend.values()) p[1](new Error('No se ha podido abrir el lector de mapas')); pend.clear(); t = null; };
  }
  return new Promise((ok, mal) => { const id = ++sig; pend.set(id, [ok, mal]); t.postMessage({ id, ...q }); });
}

// ---------- Pasadas ----------
const pasadas = new Map();
/** Última pasada completa de una carpeta: {ref, horas: [ms]}. */
export function pasada(m, forzar) {
  const g = pasadas.get(m); if (g && !forzar && Date.now() - g.t < 10 * 60000) return g.p;
  const p = (async () => {
    const r = await fetch(`${S3}${m}/latest.json`, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); return { ref: Date.parse(j.reference_time), horas: j.valid_times.map(x => Date.parse(x)) };
  })();
  p.catch(() => pasadas.delete(m)); pasadas.set(m, { t: Date.now(), p }); return p;
}
const dos = x => String(x).padStart(2, '0');
const url = (m, ref, h) => { const a = new Date(ref), b = new Date(h), f = d => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`, k = d => dos(d.getUTCHours()) + dos(d.getUTCMinutes()); return `${S3}${m}/${f(a).replaceAll('-', '/')}/${k(a)}Z/${f(b)}T${k(b)}.om`; };

// ---------- Campos ----------
const LADO = 32, cache = new Map();
/** Ventana de la malla que cubre la caja, ajustada a los bloques del archivo para aprovechar lo ya bajado. */
export function ventana(z, [o, s, e, n]) {
  const [w, b, dx, dy, nx, ny] = z, global = nx * dx > 359.9, ab = v => Math.floor(v / LADO) * LADO;
  let x0 = ab(Math.floor((o - w) / dx)), x1 = ab(Math.ceil((e - w) / dx) + LADO), y0 = Math.max(0, ab(Math.floor((s - b) / dy))), y1 = Math.min(ny, ab(Math.ceil((n - b) / dy) + LADO));
  if (!global) { x0 = Math.max(0, x0); x1 = Math.min(nx, x1); } else if (x1 - x0 > nx + 1) { x0 = Math.floor(((o + e) / 2 - 180 - w) / dx); x1 = x0 + nx + 1; }
  return x1 - x0 < 2 || y1 - y0 < 2 ? null : { x0, x1, y0, y1, vuelta: global ? nx : 0 };
}
/** Capa de un modelo a una hora: {o, s, dx, dy, nx, ny, a, u?, v?}, o null si la caja queda fuera de la malla. */
export function campo(M, capa, hora, caja) {
  const P = parte(M, capa), q = ventana(P.z, caja); if (!q) return Promise.resolve(null);
  const k = [P.m, capa, hora, q.x0, q.x1, q.y0, q.y1].join(), g = cache.get(k); if (g) { cache.delete(k); cache.set(k, g); return g; }
  const p = (async (seg = false) => {
    const lee = async () => {
      const r = await pasada(P.m), i = r.horas.reduce((m, h, i) => Math.abs(h - hora) < Math.abs(r.horas[m] - hora) ? i : m, 0), h = r.horas[i], U = url(P.m, r.ref, h), L = v => pide({ url: U, v, ...q });
      const base = { o: P.z[0] + q.x0 * P.z[2], s: P.z[1] + q.y0 * P.z[3], dx: P.z[2], dy: P.z[3], nx: q.x1 - q.x0, ny: q.y1 - q.y0, hora: h, paso: i ? (h - r.horas[i - 1]) / 36e5 : 1, ref: r.ref };
      if (capa === 'viento') {
        const [a, b] = await Promise.all(M.uv === false ? [L('wind_speed_10m'), L('wind_direction_10m')] : [L('wind_u_component_10m'), L('wind_v_component_10m')]), n = a.length, vel = new Float32Array(n);
        if (M.uv === false) for (let j = 0; j < n; j++) { const v = a[j] * 3.6, f = b[j] * Math.PI / 180; vel[j] = v; a[j] = -v * Math.sin(f); b[j] = -v * Math.cos(f); }
        else for (let j = 0; j < n; j++) { a[j] *= 3.6; b[j] *= 3.6; vel[j] = Math.hypot(a[j], b[j]); }
        return { ...base, a: vel, u: a, v: b };
      }
      const a = await L(VARS[capa]);
      if (capa === 'rachas') for (let j = 0; j < a.length; j++) a[j] *= 3.6;
      if (capa === 'lluvia') for (let j = 0; j < a.length; j++) a[j] = Math.max(0, a[j]) / base.paso;
      return { ...base, a };
    };
    try { return await lee(); } catch (e) { if (e.http !== 404 && e.http !== 403) throw e; await pasada(P.m, true); return lee(); }
  })();
  p.catch(() => cache.delete(k)); cache.set(k, p); let puntos = 0;
  for (const c of [...cache.keys()].reverse()) { const [, , , a, b, d, e] = c.split(','); puntos += (b - a) * (e - d); if (puntos > 8e6 && c !== k) cache.delete(c); }
  return p;
}
/** Valor interpolado en un punto; NaN fuera de la malla o sin dato. */
export function valor(g, lon, lat, a = g.a) {
  let x = (lon - g.o) / g.dx; const y = (lat - g.s) / g.dy, v = 360 / g.dx; if (x < 0) x += v; else if (x > g.nx - 1) x -= v;
  if (!(x >= 0 && y >= 0 && x <= g.nx - 1 && y <= g.ny - 1)) return NaN;
  const i = Math.min(x | 0, g.nx - 2), j = Math.min(y | 0, g.ny - 2), p = x - i, q = y - j, k = j * g.nx + i;
  return (a[k] * (1 - p) + a[k + 1] * p) * (1 - q) + (a[k + g.nx] * (1 - p) + a[k + g.nx + 1] * p) * q;
}
/** Isolíneas por cuadrados: devuelve [{v, s: [x1, y1, x2, y2, …]}] en grados, y los centros de altas y bajas. */
export function isobaras(g, cada, celda, radio) {
  const f = Math.max(1, Math.round(celda / Math.max(g.dx, g.dy))), nx = Math.floor(g.nx / f), ny = Math.floor(g.ny / f); if (nx < 3 || ny < 3) return { lineas: [], centros: [] };
  let b = new Float32Array(nx * ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += g.a[(y * f + j) * g.nx + x * f + i]; b[y * nx + x] = s / (f * f); }
  for (let r = 0; r < 2; r++) { const c = b.slice(); for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) { const k = y * nx + x; c[k] = (4 * b[k] + 2 * (b[k - 1] + b[k + 1] + b[k - nx] + b[k + nx]) + b[k - nx - 1] + b[k - nx + 1] + b[k + nx - 1] + b[k + nx + 1]) / 16; } b = c; }
  const X = x => g.o + (x * f + (f - 1) / 2) * g.dx, Y = y => g.s + (y * f + (f - 1) / 2) * g.dy, L = new Map();
  for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const k = y * nx + x, c = [b[k], b[k + 1], b[k + nx + 1], b[k + nx]], lo = Math.min(...c), hi = Math.max(...c); if (!(hi > lo)) continue;
    for (let v = Math.ceil(lo / cada) * cada; v <= hi; v += cada) {
      const p = [], E = [[0, 1, x, y, 1, 0], [1, 2, x + 1, y, 0, 1], [3, 2, x, y + 1, 1, 0], [0, 3, x, y, 0, 1]];
      for (const [i, j, ex, ey, ax, ay] of E) if ((c[i] < v) !== (c[j] < v)) { const t = (v - c[i]) / (c[j] - c[i]); p.push(X(ex + ax * t), Y(ey + ay * t)); }
      if (p.length < 4) continue; if (!L.has(v)) L.set(v, []); L.get(v).push(...p);
    }
  }
  const centros = [], R = Math.max(2, Math.round(radio / (f * g.dx)));
  for (let y = R; y < ny - R; y++) for (let x = R; x < nx - R; x++) {
    const v = b[y * nx + x]; if (v !== v) continue; let alta = true, baja = true, s = 0, n = 0;
    for (let j = -R; j <= R && (alta || baja); j++) for (let i = -R; i <= R; i++) { if (!i && !j) continue; const w = b[(y + j) * nx + x + i]; if (!(w < v)) alta = false; if (!(w > v)) baja = false; if (Math.max(Math.abs(i), Math.abs(j)) === R) { s += w; n++; } }
    if ((alta || baja) && Math.abs(s / n - v) > 2.5) centros.push({ lon: X(x), lat: Y(y), v, alta });
  }
  return { lineas: [...L].map(([v, s]) => ({ v, s })), centros };
}
