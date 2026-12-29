// Cálculo estadístico de MiTiempo. Funciones puras, sin dependencias ni acceso al navegador.

export const hay = x => x !== null && x !== undefined && !Number.isNaN(x);

export function media(xs) {
  let s = 0, n = 0;
  for (const x of xs) if (hay(x)) { s += x; n++; }
  return n ? s / n : null;
}
/** Varianza muestral insesgada (n − 1). Con un solo dato no existe: null. */
export function varianza(xs) {
  let n = 0, m = 0, q = 0;
  for (const x of xs) if (hay(x)) { n++; const d = x - m; m += d / n; q += d * (x - m); }
  return n > 1 ? q / (n - 1) : null;
}

/** Resumen de los modelos en un instante. */
export function resumen(xs) {
  const v = xs.filter(hay);
  if (!v.length) return { n: 0, media: null, varianza: null, sd: null, min: null, max: null, mediana: null };
  const o = [...v].sort((a, b) => a - b), k = o.length >> 1, vz = varianza(v);
  return { n: v.length, media: media(v), varianza: vz, sd: vz === null ? null : Math.sqrt(vz), min: o[0], max: o.at(-1), mediana: o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2 };
}

/** Media de direcciones (grados). r = 1 si todas coinciden, 0 si se anulan. */
export function mediaDireccion(gs) {
  let s = 0, c = 0, n = 0;
  for (const g of gs) if (hay(g)) { s += Math.sin(g * Math.PI / 180); c += Math.cos(g * Math.PI / 180); n++; }
  if (!n) return { grados: null, r: null };
  return { grados: (Math.atan2(s, c) * 180 / Math.PI + 360) % 360, r: Math.hypot(s, c) / n };
}

// Cuantiles de la t de Student: filas = grados de libertad 1…30.
const T = {
  0.75: [1, .816, .765, .741, .727, .718, .711, .706, .703, .700, .697, .695, .694, .692, .691, .690, .689, .688, .688, .687, .686, .686, .685, .685, .684, .684, .684, .683, .683, .683],
  0.9: [3.078, 1.886, 1.638, 1.533, 1.476, 1.440, 1.415, 1.397, 1.383, 1.372, 1.363, 1.356, 1.350, 1.345, 1.341, 1.337, 1.333, 1.330, 1.328, 1.325, 1.323, 1.321, 1.319, 1.318, 1.316, 1.315, 1.314, 1.313, 1.311, 1.310],
  0.95: [6.314, 2.920, 2.353, 2.132, 2.015, 1.943, 1.895, 1.860, 1.833, 1.812, 1.796, 1.782, 1.771, 1.761, 1.753, 1.746, 1.740, 1.734, 1.729, 1.725, 1.721, 1.717, 1.714, 1.711, 1.708, 1.706, 1.703, 1.701, 1.699, 1.697],
};
const Z = { 0.75: .6745, 0.9: 1.2816, 0.95: 1.6449 };
export const tStudent = (p, gl) => gl < 1 ? null : gl > 30 ? Z[p] : T[p][gl - 1];

export const P = [0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95];
export const IP = { p5: 0, p10: 1, p25: 2, p50: 3, p75: 4, p90: 5, p95: 6 };

/** Cuantiles de una muestra ponderada, con interpolación entre puntos medios de peso acumulado. pares = [valor, peso] */
export function cuantiles(pares, ps = P) {
  const o = pares.filter(p => hay(p[0])).sort((a, b) => a[0] - b[0]);
  if (!o.length) return ps.map(() => null);
  const tot = o.reduce((s, p) => s + p[1], 0);
  let ac = 0;
  const c = o.map(([, w]) => { const m = (ac + w / 2) / tot; ac += w; return m; });
  return ps.map(p => {
    if (p <= c[0]) return o[0][0];
    for (let i = 1; i < o.length; i++) if (p <= c[i]) return o[i - 1][0] + (o[i][0] - o[i - 1][0]) * (p - c[i - 1]) / (c[i] - c[i - 1]);
    return o.at(-1)[0];
  });
}

const acota = (x, [a, b]) => Math.min(b ?? Infinity, Math.max(a ?? -Infinity, x));

/** Límite del factor t entre sistemas: con 2 sistemas la t es 3,8 veces la normal y la banda perdería sentido. */
const G_MAX = 1.8;

/**
 * Combina varios sistemas de predicción por conjuntos en un instante.
 * sistemas: array de arrays con los miembros de cada sistema. Todos los sistemas pesan lo mismo, tengan 18 o 51 miembros.
 *
 * Ley de la varianza total: V = W + B
 *   W  media de las varianzas internas  → lo poco predecible que es la atmósfera
 *   B  varianza entre las medias        → lo que discrepan los modelos entre sí
 * Con pocos sistemas, B se conoce mal: se amplía con (1 + 1/K) y la t de Student con K − 1 grados de libertad,
 * y los cuantiles se estiran en esa proporción alrededor de la mediana.
 */
export function combina(sistemas, limites = []) {
  const s = sistemas.map(m => m.filter(hay)).filter(m => m.length >= 5);
  const K = s.length;
  if (!K) return null;
  const medias = s.map(media), m = media(medias);
  const W = media(s.map(varianza));
  const B = K > 1 ? varianza(medias) : 0;
  const g = K > 1 ? Math.min(G_MAX, tStudent(0.95, K - 1) / Z[0.95]) : 1;
  const V = W + B * (1 + 1 / K);
  const cruda = W + B * (K - 1) / K;
  const f = cruda > 1e-9 ? Math.sqrt((W + B * (1 + 1 / K) * g * g) / cruda) : 1;
  const pares = s.flatMap(x => x.map(v => [v, 1 / (K * x.length)]));
  const q0 = cuantiles(pares), med = q0[IP.p50];
  return { media: m, varianza: V, W, B: V - W, K, n: pares.length, f, q: q0.map(v => acota(med + f * (v - med), limites)), metodo: 'conjuntos' };
}

/** Sin conjuntos: intervalo de predicción con la t de Student a partir de la dispersión entre modelos. */
export function combinaModelos(xs, limites = []) {
  const v = xs.filter(hay), n = v.length;
  if (n < 3) return null;                      // con 1 o 2 modelos no se puede estimar una probabilidad
  const m = media(v), s2 = varianza(v), e = Math.sqrt(s2 * (1 + 1 / n));
  const t = p => p === 0.5 ? 0 : p > 0.5 ? tStudent(p, n - 1) : -tStudent(+(1 - p).toFixed(2), n - 1);
  return { media: m, varianza: s2 * (1 + 1 / n), W: null, B: null, K: n, n, f: 1, q: P.map(p => acota(m + t(p) * e, limites)), metodo: 'modelos' };
}

/** Probabilidad (0–1) de cumplir una condición, con el mismo peso para cada sistema. */
export function probabilidad(sistemas, cumple) {
  const s = sistemas.map(m => m.filter(hay)).filter(m => m.length);
  return s.length ? media(s.map(m => m.filter(cumple).length / m.length)) : null;
}

/** Predictibilidad 0–1: parte de la variabilidad climática que la previsión consigue eliminar. */
export const predictibilidad = (v, vClima) => hay(v) && vClima > 0 ? Math.max(0, 1 - v / vClima) : null;

/**
 * Agrupa una serie temporal por días. dias = [{ini, fin}] en segundos.
 * modo: max | min | media | suma. En «suma» cada dato cubre el intervalo anterior a su hora,
 * así que el dato de las 00:00 pertenece al día que acaba.
 */
export function porDias(tiempos, valores, dias, modo) {
  const paso = tiempos[1] - tiempos[0], r = [];
  let i = 0;
  for (const { ini, fin } of dias) {
    let n = 0, a = modo === 'max' ? -Infinity : modo === 'min' ? Infinity : 0;
    const dentro = modo === 'suma' ? t => t > ini && t <= fin : t => t >= ini && t < fin;
    while (i > 0 && tiempos[i - 1] >= ini) i--;
    for (; i < tiempos.length && tiempos[i] <= fin; i++) {
      const v = valores[i];
      if (!dentro(tiempos[i]) || !hay(v)) continue;
      n++;
      a = modo === 'max' ? Math.max(a, v) : modo === 'min' ? Math.min(a, v) : a + v;
    }
    const esperados = Math.round((fin - ini) / paso);
    // Se admite un hueco del 20 %: el primer dato de lluvia de hoy y el final de algunos modelos.
    r.push(n >= esperados * 0.8 ? (modo === 'media' ? a / n : a) : null);
  }
  return r;
}

/**
 * Máximas y mínimas diarias de series cada 3 h o más: ajusta una parábola al extremo y a sus vecinos,
 * porque la hora exacta de la máxima suele caer entre dos datos. La corrección se limita a 1,5 unidades.
 */
export function afinaExtremos(v, modo) {
  const s = modo === 'max' ? 1 : -1;
  return v.map((b, i) => {
    const a = v[i - 1], c = v[i + 1]; if (!hay(a) || !hay(b) || !hay(c) || s * b < s * a || s * b < s * c) return b;
    const k = a - 2 * b + c; return Math.abs(k) < 1e-9 ? b : b + s * Math.min(1.5, Math.abs((c - a) ** 2 / (8 * k)));
  });
}

/** Agrupación k-medias determinista (inicio por el punto más lejano). X = array de vectores ya tipificados. */
export function kmedias(X, k) {
  const d2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };
  const centro = is => X[0].map((_, j) => media(is.map(i => X[i][j])));
  const todo = X.map((_, i) => i), c0 = centro(todo);
  const masLejano = f => todo.reduce((b, i) => f(i) > f(b) ? i : b, 0);
  let C = [X[masLejano(i => d2(X[i], c0))]];
  while (C.length < k) C.push(X[masLejano(i => Math.min(...C.map(c => d2(X[i], c))))]);
  let g = [];
  for (let it = 0; it < 60; it++) {
    const n = X.map(x => C.reduce((b, c, j) => d2(x, c) < d2(x, C[b]) ? j : b, 0));
    if (n.every((v, i) => v === g[i])) break;
    g = n;
    C = C.map((c, j) => { const is = todo.filter(i => g[i] === j); return is.length ? centro(is) : c; });
  }
  return { grupos: g, centros: C };
}

/** Silueta media (−1…1): cuánto se separan los grupos. */
export function silueta(X, g) {
  const D = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
  const ks = [...new Set(g)];
  if (ks.length < 2) return 0;
  return media(X.map((x, i) => {
    const s = {}, n = {};
    X.forEach((y, j) => { if (j !== i) { s[g[j]] = (s[g[j]] ?? 0) + D(x, y); n[g[j]] = (n[g[j]] ?? 0) + 1; } });
    if (!n[g[i]]) return 0;
    const a = s[g[i]] / n[g[i]], b = Math.min(...ks.filter(k => k !== g[i]).map(k => s[k] / n[k]));
    return (b - a) / Math.max(a, b);
  }));
}

/**
 * Busca escenarios distintos entre los miembros. filas = [{sistema, peso, campos: {t:[…], p:[…], h:[…]}}] sin huecos.
 * Solo separa grupos si la silueta supera el umbral y ninguno queda por debajo del 10 %.
 */
export function escenarios(filas, umbral = 0.16) {
  if (filas.length < 30) return null;
  const campos = Object.keys(filas[0].campos);
  // Cada magnitud se tipifica en bloque para que ninguna domine por sus unidades.
  const esc = Object.fromEntries(campos.map(c => {
    const nd = filas[0].campos[c].length, md = Array.from({ length: nd }, (_, d) => media(filas.map(f => f.campos[c][d])));
    const v = media(md.map((m, d) => media(filas.map(f => (f.campos[c][d] - m) ** 2))));
    return [c, { md, sd: Math.sqrt(v) || 1 }];
  }));
  const X = filas.map(f => campos.flatMap(c => f.campos[c].map((v, d) => (v - esc[c].md[d]) / esc[c].sd)));
  const total = filas.reduce((s, f) => s + f.peso, 0);
  let mejor = null;
  for (const k of [2, 3]) {
    const { grupos } = kmedias(X, k), s = silueta(X, grupos);
    const pesos = Array.from({ length: k }, (_, j) => filas.reduce((a, f, i) => a + (grupos[i] === j ? f.peso : 0), 0) / total);
    if (Math.min(...pesos) >= 0.1 && s >= umbral && (!mejor || s > mejor.silueta)) mejor = { k, silueta: s, grupos, pesos };
  }
  return mejor ?? { k: 1, silueta: 0, grupos: filas.map(() => 0), pesos: [1] };
}

/** Salida y puesta de sol (segundos UTC) del día que contiene t; null con sol o noche permanentes. */
export function sol(t, lat, lon) {
  const r = Math.PI / 180, J = Math.round(t / 86400 + 2440587.5 - 2451545 + lon / 360) - lon / 360 + 0.0008;
  const M = (357.5291 + 0.98560028 * J) % 360, C = 1.9148 * Math.sin(M * r) + 0.02 * Math.sin(2 * M * r) + 0.0003 * Math.sin(3 * M * r);
  const L = (M + C + 282.9372) % 360, tr = 2451545 + J + 0.0053 * Math.sin(M * r) - 0.0069 * Math.sin(2 * L * r);
  const dec = Math.asin(Math.sin(L * r) * Math.sin(23.4397 * r));
  const cw = (Math.sin(-0.833 * r) - Math.sin(lat * r) * Math.sin(dec)) / (Math.cos(lat * r) * Math.cos(dec));
  const s = j => Math.round((j - 2440587.5) * 86400);
  if (cw > 1) return { noche: true }; if (cw < -1) return { dia: true };
  const w = Math.acos(cw) / r / 360;
  return { sale: s(tr - w), pone: s(tr + w) };
}
