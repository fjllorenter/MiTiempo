import { el, $, css, num, pct, dia, hora, hace, ajustes } from './util.js';
import * as D from './datos.js';
import * as A from './analisis.js';
import { hay, resumen, sol, IP } from './estadistica.js';
import { MODELOS, CONJUNTOS, MAGNITUDES, ALTURA, CENTROS, MAG, DIRECCION } from './modelos.js';
import { Meteograma, rumbo } from './meteograma.js';
import { Mapa, encuadre, enForma, caja } from './mapa.js';
import { icono, deCodigo, deConsenso, NOMBRES, cargaImagenes } from './iconos.js';

export const VERSION = '1.0.0';
const TABS = ['zona', 'prevision', 'modelos', 'fiabilidad', 'mapas', 'avisos'];
const valido = l => l && Number.isFinite(l.lat) && Number.isFinite(l.lon) && l.n ? l : null;
const S = {
  tab: 'zona', lugar: valido(ajustes.get('lugar', null)), pais: /^[A-Z]{2,3}$/.test(ajustes.get('pais', '')) ? ajustes.get('pais') : null, region: ajustes.get('region', null),
  rango: ajustes.get('dias', 7) === 14 ? 14 : 7, diaSel: null, diaZona: 0, modo: 'modelos', destacado: null, altura: !!ajustes.get('altura', false),
  ocultos: new Set([].concat(ajustes.get('ocultos', []))), magTabla: 'tmax', magVar: 'tmax',
  d: null, ens: {}, fallos: {}, clima: null, pasadas: {}, avisos: null, avisosError: null, cargando: false, error: null, cargaEns: 0,
};
const vista = $('#vista');
const colorDe = m => `var(--s${CENTROS[m.centro].c})`;
const linea = m => el('i', { class: 'lin' + (m.ia ? ' ia' : ''), style: `--c:${colorDe(m)}` });

// ---------- Unidades ----------
const VIENTO = { kmh: ['km/h', 1, 0], ms: ['m/s', 1 / 3.6, 1], kt: ['kt', 1 / 1.852, 0] };
const viento = () => VIENTO[ajustes.get('viento', 'kmh')] ?? VIENTO.kmh;
const conv = g => { if (!g.viento) return { f: x => x, u: g.u, d: g.d }; const [u, k, d] = viento(); return { f: x => x * k, u, d }; };
const DIARIAS = [
  { id: 'tmax', n: 'Temperatura máxima', c: 'T. máx.', u: '°C', d: 1, esc: 2.5 }, { id: 'tmin', n: 'Temperatura mínima', c: 'T. mín.', u: '°C', d: 1, esc: 2.5 },
  { id: 'precipitation', n: 'Precipitación', c: 'Lluvia', u: 'mm', d: 1, esc: 5 }, { id: 'wind_speed_10m', n: 'Viento medio', c: 'Viento', u: 'km/h', d: 0, esc: 8, viento: true },
  { id: 'wind_gusts_10m', n: 'Racha máxima', c: 'Rachas', u: 'km/h', d: 0, esc: 14, viento: true }, { id: 'pressure_msl', n: 'Presión media', c: 'Presión', u: 'hPa', d: 0, esc: 5 }, { id: 'cloud_cover', n: 'Nubosidad media', c: 'Nubes', u: '%', d: 0, esc: 30 },
];
const ids = () => MODELOS.filter(m => S.d?.m[m.id] && !S.ocultos.has(m.id)).map(m => m.id);

// ---------- Cálculos derivados, recalculados solo cuando cambian los datos ----------
let calc = null;
const invalida = () => { calc = null; };
function C() {
  if (calc) return calc;
  const d = S.d, ds = A.dias(d.t, d.tz), dm = A.diarioModelos(d, ds), dc = A.diarioConjuntos(S.ens, ds), act = ids();
  const hoy = A.partes(Date.now() / 1000, d.tz).f, res = {}, bandas = {};
  for (const g of [...MAGNITUDES, ...ALTURA]) { res[g.id] = A.resumenHoras(d, act, g.id); bandas[g.id] = (g.altura ? null : A.bandas(S.ens, g.id)) ?? A.bandasModelos(d, act, g.id); }
  return calc = { ds, dm, dc, act, hoy, res, bandas, dir: A.direccionHoras(d, act), dias: A.porDia(d, act, dm, dc, ds, S.clima), esc: undefined, sol: ds.map(x => ({ ini: x.ini, fin: x.fin, ...sol((x.ini + x.fin) / 2, S.lugar.lat, S.lugar.lon) })) };
}

// ---------- Carga ----------
let turno = 0, pend = null;
const repinta = () => { if (pend) return; pend = setTimeout(() => { pend = null; invalida(); if (!['zona', 'mapas', 'avisos'].includes(S.tab)) pinta(true); }, 120); };
async function carga(forzar) {
  if (!S.lugar) return;
  const n = ++turno, l = S.lugar, mio = () => n === turno;
  if (!forzar) { S.d = null; S.ens = {}; S.clima = null; S.diaSel = null; S.destacado = null; }
  S.fallos = {}; S.error = null; S.cargando = true; S.cargaEns = CONJUNTOS.length; invalida(); pinta(!!forzar);
  try {
    const r = await D.modelos(l, forzar); if (!mio()) return;
    S.d = r.v; S.dT = r.t; S.viejo = r.viejo ? r.error : null; S.cargando = false; invalida(); pinta(true);
  } catch (e) { if (mio()) { S.error = e; S.cargando = false; S.cargaEns = 0; pinta(true); } return; }
  D.pasadas().then(r => { if (mio()) { S.pasadas = r.v; if (S.tab === 'modelos') repinta(); } }).catch(() => {});
  D.climatologia(l).then(r => { if (mio()) { S.clima = r.v; repinta(); } }).catch(() => { if (mio()) S.fallos.clima = true; });
  await Promise.all(CONJUNTOS.map(c => D.conjunto(l, c.id, forzar).then(r => { if (mio()) S.ens = { ...S.ens, [c.id]: r.v }; }).catch(e => { if (mio()) S.fallos[c.id] = e.tipo ?? 'error'; }).finally(() => { if (mio()) { S.cargaEns--; repinta(); } })));
}
async function cargaAvisos(forzar) {
  try { const r = await D.avisos(forzar); S.avisos = r.v; S.avisosError = r.viejo ? r.error : null; } catch (e) { S.avisosError = e; }
  globito(); if (['avisos', 'prevision', 'zona'].includes(S.tab)) pinta(true);
}
function elige(l, ir = 'prevision') {
  S.lugar = { n: l.n, lat: +l.lat, lon: +l.lon, pais: l.pais ?? null, sub: l.sub ?? '' }; ajustes.set('lugar', S.lugar);
  const rec = [S.lugar, ...ajustes.get('recientes', []).filter(x => Math.hypot(x.lat - l.lat, x.lon - l.lon) > 0.02)].slice(0, 6); ajustes.set('recientes', rec);
  globito(); carga(); if (S.tab === ir) pinta(); else location.hash = ir;
}

// ---------- Avisos ----------
const ORD = { rojo: 0, naranja: 1, amarillo: 2 };
const vivos = () => (S.avisos?.avisos ?? []).filter(a => Date.parse(a.fin) > Date.now());
const enEspaña = () => S.lugar ? (S.lugar.pais ? S.lugar.pais === 'ES' : (S.avisos && vivos().some(a => A.distanciaZona(S.lugar.lat, S.lugar.lon, S.avisos.zonas[a.zona].p) === 0))) : S.pais === 'ES';
function avisosLugar() {
  if (!S.lugar || !enEspaña()) return [];
  const cache = {};
  return vivos().map(a => ({ ...a, km: cache[a.zona] ??= A.distanciaZona(S.lugar.lat, S.lugar.lon, S.avisos.zonas[a.zona]?.p ?? []) })).filter(a => a.km < (a.cod === 'CO' ? 15 : 0.5)).sort((a, b) => ORD[a.nivel] - ORD[b.nivel] || a.ini.localeCompare(b.ini));
}
function globito() { const a = avisosLugar(), b = $('#n-avisos'); b.hidden = !a.length; b.textContent = a.length; b.className = a[0]?.nivel ?? ''; }
const cuando = a => { const f = x => { const d = new Date(x); return `${dia(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d)).corto} ${new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ',')}`; }; return `${f(a.ini)} – ${f(a.fin)}`; };
const nomZona = z => (S.avisos.zonas[z]?.n ?? '').replace(/^Costa - /, 'Costa de ').replace('Costa de Litoral', 'Costa del litoral').replace(/ - /g, ': ');
const triangulo = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 't'); s.setAttribute('aria-hidden', 'true'); for (const d of ['M12 3.5 22 20.500H2z', 'M12 10v4.500M12 17.300v.2']) { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); } return s; };
const fichaAviso = a => el('article', { class: 'av ' + a.nivel }, triangulo(), el('div', {},
  el('h3', {}, `${a.fen}: nivel ${a.nivel}`), el('p', {}, el('b', {}, nomZona(a.zona)), a.km > 0.5 ? ` (a ${num(a.km)} km)` : ''),
  el('p', { class: 'sub' }, cuando(a), a.prob ? ` · probabilidad ${a.prob.replace('mayor', 'mayor del').replace('%-', '–').replace('%', ' %')}` : ''), a.desc && el('p', {}, a.desc)));

// ---------- Zona ----------
let mapaZona, mapaAvisos, mundo, turnoZona = 0;
const regionesDe = p => {
  const g = {}; p.adm.forEach(a => { if (a.g) (g[a.g] ??= []).push(a); });
  const ord = (a, b) => a.localeCompare(b, 'es');
  return { grupos: Object.keys(g).sort(ord), sueltas: [...new Set(p.adm.map(a => a.n))].filter(n => !g[n]).sort(ord), de: r => !r ? null : r.startsWith('g:') ? g[r.slice(2)] ?? null : p.adm.filter(a => a.n === r.slice(2)) };
};
function reparte(cs, bb, max) {
  const k = Math.cos((bb[1] + bb[3]) / 2 * Math.PI / 180), diag = Math.hypot((bb[2] - bb[0]) * k, bb[3] - bb[1]), r = [];
  for (const f of [8, 13, 22]) for (const c of [1, 2, 0].flatMap(t => cs.filter(c => c[4] === t))) { if (r.length >= max) return r; if (r.every(x => Math.hypot((x[2] - c[2]) * k, x[1] - c[1]) > diag / f)) r.push(c); }
  return r;
}
async function vZona(rep) {
  const n = ++turnoZona;
  if (!rep || !$('#z-mapa')) {
    vista.replaceChildren(el('div', { id: 'z-cab' }), el('div', { class: 'dias', id: 'z-dias' }), el('div', { id: 'z-mapa' }), el('div', { id: 'z-pie' })); mapaZona = null;
  }
  try { mundo ??= await D.local('mundo'); } catch (e) { if (n === turnoZona) $('#z-pie').replaceChildren(fallo(e, () => vZona())); return; }
  const pais = S.pais ? await D.local('paises/' + S.pais).catch(() => null) : null; if (n !== turnoZona || S.tab !== 'zona') return;
  const R = pais && regionesDe(pais), reg = R?.de(S.region) ?? null;
  const sp = el('select', { 'aria-label': 'País', onchange: e => zonaNueva(e.target.value || null, null) }, el('option', { value: '' }, 'Todo el mundo'), mundo.paises.map(([i, t]) => el('option', { value: i, selected: i === S.pais }, t)));
  const op = (v, t) => el('option', { value: v, selected: v === S.region }, t);
  const sr = pais && pais.adm.length > 1 && el('select', { 'aria-label': 'Región', onchange: e => zonaNueva(S.pais, e.target.value || null) }, op('', 'Todo el país'), R.grupos.length ? [el('optgroup', { label: S.pais === 'ES' ? 'Comunidades y ciudades autónomas' : 'Regiones' }, R.grupos.map(g => op('g:' + g, g))), el('optgroup', { label: 'Provincias' }, R.sueltas.map(x => op('n:' + x, x)))] : R.sueltas.map(x => op('n:' + x, x)));
  $('#z-cab').replaceChildren(el('h1', {}, reg ? S.region.slice(2) : pais ? pais.n : '¿Qué zona quieres seguir?'), el('p', { class: 'sub' }, pais ? 'Toca una localidad o cualquier punto del mapa para ver su previsión completa.' : 'Toca un país en el mapa o elígelo en la lista. MiTiempo lo recordará y abrirá siempre por ahí.'), el('div', { class: 'fila' }, sp, sr), tiraAvisos() ?? '');
  if (!mapaZona) { mapaZona = new Mapa({ etiqueta: 'Mapa de la zona. Las mismas localidades están en la lista de debajo.', alPulsar: pulsaMapa }); $('#z-mapa').replaceChildren(mapaZona.nodo); }
  if (!pais) {
    $('#z-dias').hidden = true; $('#z-pie').replaceChildren();
    mapaZona.pon({ fondo: mundo.f, pais: null, region: null, ciudades: [], avisos: [], lugar: S.lugar, bbox: [-170, -56, 180, 80], inset: false }); return;
  }
  $('#z-dias').hidden = false;
  let bb = reg ? caja(reg.flatMap(a => a.t)) : encuadre(pais); const inset = S.pais === 'ES' && !reg; if (inset) bb = [-10, 32.95, 4.5, 43.9];
  const m = Math.max(bb[2] - bb[0], bb[3] - bb[1]) * .03; bb = [bb[0] - m, bb[1] - m, bb[2] + m, bb[3] + m];
  const cand = reg ? pais.c.filter(c => reg.some(a => enForma(c[2], c[1], a.t))) : pais.c.filter(c => (c[2] >= bb[0] && c[2] <= bb[2] && c[1] >= bb[1] && c[1] <= bb[3]) || (inset && c[2] < -13));
  const cs = reparte(cand, bb, 18);
  const base = { fondo: mundo.f, pais, region: reg, bbox: bb, inset, lugar: S.lugar?.pais === S.pais ? S.lugar : null };
  mapaZona.pon({ ...base, ciudades: [], avisos: [] });
  if (!cs.length) { $('#z-dias').hidden = true; $('#z-pie').replaceChildren(el('p', { class: 'info' }, 'No hay localidades en la lista para esta zona. Toca un punto del mapa.')); return; }
  let z; try { z = await D.zona(`${S.pais}|${S.region ?? ''}`, cs); } catch (e) { if (n === turnoZona) { $('#z-dias').hidden = true; $('#z-pie').replaceChildren(fallo(e, () => vZona(true))); } return; }
  if (n !== turnoZona || S.tab !== 'zona') return;
  const fs = z.v[0].d.time, dz = Math.min(S.diaZona, fs.length - 1);
  if ($('#z-dias').dataset.k !== fs[0] + S.pais) { $('#z-dias').dataset.k = fs[0] + S.pais; $('#z-dias').replaceChildren(...fs.map((f, i) => el('button', { type: 'button', class: 'd c', onclick: () => { S.diaZona = i; vZona(true); } }, el('span', { class: 'dn' }, `${dia(f).corto} ${dia(f).num}`)))); }
  [...$('#z-dias').children].forEach((b, i) => b.setAttribute('aria-pressed', i === dz));
  const ciud = z.v.filter(c => hay(c.d.temperature_2m_max[dz])).map(c => { const d = c.d; return { ...c, pais: S.pais, icono: deCodigo(d.weather_code[dz] ?? 3), mx: d.temperature_2m_max[dz], mn: d.temperature_2m_min[dz], ll: d.precipitation_sum[dz], ra: d.wind_gusts_10m_max[dz], texto: `${num(d.temperature_2m_max[dz])}° ${num(d.temperature_2m_min[dz])}°` }; });
  mapaZona.pon({ ...base, ciudades: ciud, avisos: S.pais === 'ES' ? avisosDia(fs[dz]) : [] });
  const V = conv(MAG.wind_gusts_10m);
  $('#z-pie').replaceChildren(
    el('p', { class: 'nota', style: 'margin-top:8px' }, `Máxima y mínima de cada localidad según el mejor modelo para cada lugar. ${S.pais === 'ES' && avisosDia(fs[dz]).length ? 'Las zonas de color tienen aviso de AEMET. ' : ''}Actualizado ${hace(z.t)}${z.viejo ? ' (sin conexión con el servidor)' : ''}.`),
    el('section', { class: 'bloque' }, el('h2', {}, dia(fs[dz]).todo), el('ul', { class: 'lista ciudades' }, ciud.map(c => el('li', {}, el('button', { type: 'button', onclick: () => elige({ ...c, sub: pais.n }) }, icono(c.icono, 30), el('span', {}, c.n, el('small', {}, NOMBRES[c.icono] + (c.ll >= 0.1 ? ` · ${num(c.ll, 1)} mm` : '') + (c.ra >= 50 ? ` · rachas ${num(V.f(c.ra), V.d)} ${V.u}` : ''))), el('b', {}, `${num(c.mx)}° / ${num(c.mn)}°`)))))));
}
const avisosDia = f => { const m = {}; for (const a of vivos()) { const h = x => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(x)); if (h(a.ini) <= f && h(a.fin) >= f && (!m[a.zona] || ORD[a.nivel] < ORD[m[a.zona].nivel])) m[a.zona] = a; } return Object.values(m).sort((a, b) => ORD[b.nivel] - ORD[a.nivel]).map(a => ({ nivel: a.nivel, p: S.avisos.zonas[a.zona].p })); };
function zonaNueva(p, r) { S.pais = p; S.region = r; S.diaZona = 0; ajustes.set('pais', p); ajustes.set('region', r); globito(); pinta(); }
async function pulsaMapa(lon, lat, c) {
  if (!S.pais) { const f = mundo.f.find(f => enForma(lon, lat, f.t)); if (f && mundo.paises.some(p => p[0] === f.id)) zonaNueva(f.id, null); return; }
  if (c) return elige({ n: c.n, lat: c.lat, lon: c.lon, pais: S.pais, sub: (await D.local('paises/' + S.pais)).n });
  elige(await nombraPunto(lat, lon));
}
/** Nombra un punto cualquiera con la localidad más cercana del listado local. */
async function nombraPunto(lat, lon) {
  mundo ??= await D.local('mundo'); const k = Math.cos(lat * Math.PI / 180), dk = c => Math.hypot((c[2] - lon) * k, c[1] - lat) * 111;
  let p = null; const cerca = [S.pais, ...mundo.f.filter(f => { const b = caja(f.t); return lon > b[0] - .5 && lon < b[2] + .5 && lat > b[1] - .5 && lat < b[3] + .5; }).map(f => f.id)].filter((x, i, a) => x && a.indexOf(x) === i);
  for (const id of cerca) { const x = await D.local('paises/' + id).catch(() => null); if (x?.adm.some(a => enForma(lon, lat, a.t))) { p = x; break; } }
  const c = p?.c.reduce((m, c) => !m || dk(c) < dk(m) ? c : m, null), km = c ? dk(c) : Infinity, coord = `${num(Math.abs(lat), 2)}° ${lat >= 0 ? 'N' : 'S'}, ${num(Math.abs(lon), 2)}° ${lon >= 0 ? 'E' : 'O'}`;
  return { n: km < 4 ? c[0] : km < 40 ? `Cerca de ${c[0]}` : coord, lat, lon, pais: p?.id ?? null, sub: p ? `${p.n} · ${coord}` : km < 40 ? coord : 'Mar o zona sin localidades' };
}

// ---------- Piezas comunes ----------
const fallo = (e, f) => el('div', { class: 'info' }, e?.tipo === 'limite' ? 'Open-Meteo ha alcanzado el límite gratuito de consultas para tu conexión. Suele liberarse en una hora, o al día siguiente si es el límite diario.' : e?.tipo === 'red' ? 'No hay conexión con el servidor de datos. Comprueba tu conexión.' : `No se han podido cargar los datos. ${e?.message ?? ''}`, el('button', { type: 'button', class: 'bt', onclick: f }, 'Reintentar'));
const seg = (nom, ops, v, f) => el('div', { class: 'seg', role: 'group', 'aria-label': nom }, ops.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => f(k) }, t)));
const FI = { alta: 'Alta', media: 'Media', baja: 'Baja' };
const fiab = n => n && el('span', { class: 'fi ' + n }, el('i'), el('i'), el('i'), ' ' + FI[n]);
function cabLugar() {
  const l = S.lugar, fav = ajustes.get('favoritos', []), es = fav.some(x => Math.hypot(x.lat - l.lat, x.lon - l.lon) < 0.02);
  const svg = (d, lleno) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); if (lleno) s.setAttribute('fill', 'currentColor'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); if (lleno) p.setAttribute('fill', 'currentColor'); s.append(p); return s; };
  return el('div', { class: 'cabl' }, el('div', {}, el('h1', {}, l.n), el('p', { class: 'sub' }, [l.sub, S.d && hay(S.d.alt) && `${num(S.d.alt)} m`, S.d && `datos de ${hace(S.dT)}`].filter(Boolean).join(' · '))),
    el('button', { type: 'button', class: 'redondo', 'aria-label': es ? 'Quitar de favoritos' : 'Guardar en favoritos', 'aria-pressed': String(es), onclick: () => { ajustes.set('favoritos', es ? fav.filter(x => Math.hypot(x.lat - l.lat, x.lon - l.lon) >= 0.02) : [l, ...fav].slice(0, 20)); pinta(true); } }, svg('M12 3.600l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.800L3.6 9.700l5.8-.8z', es)),
    el('button', { type: 'button', class: 'redondo', 'aria-label': 'Compartir', onclick: comparte }, svg('M12 15V3.500M8 7l4-3.500L16 7M5 12v8h14v-8')),
    el('button', { type: 'button', class: 'redondo', 'aria-label': 'Actualizar', onclick: () => { carga(true); cargaAvisos(true); } }, svg('M20 12a8 8 0 1 1-2.5-5.800M20 3.500V8h-4.5')));
}
async function comparte() {
  const l = S.lugar, u = new URL(location.href); u.search = new URLSearchParams({ lat: l.lat.toFixed(4), lon: l.lon.toFixed(4), n: l.n, ...(l.pais && { p: l.pais }) }); u.hash = 'prevision';
  try { if (navigator.share) await navigator.share({ title: `${l.n} · MiTiempo`, url: u.href }); else { await navigator.clipboard.writeText(u.href); tostada('Enlace copiado'); } } catch (e) { if (e.name !== 'AbortError') tostada('No se ha podido copiar el enlace'); }
}
function tiraAvisos() {
  const a = S.tab === 'zona' && S.region === null && S.pais === 'ES' ? vivos().sort((x, y) => ORD[x.nivel] - ORD[y.nivel]) : S.tab === 'prevision' ? avisosLugar() : []; if (!a.length) return null;
  const fen = [...new Set(a.map(x => x.fen.toLowerCase()))], zs = new Set(a.map(x => x.zona)).size;
  return el('button', { type: 'button', class: 'tira ' + a[0].nivel, onclick: () => { location.hash = 'avisos'; } }, el('span', { class: 'pt' }), el('span', {}, el('b', {}, `Aviso ${a[0].nivel} de AEMET: `), fen.slice(0, 3).join(', '), fen.length > 3 ? '…' : '', S.tab === 'zona' ? ` (${zs} zonas)` : ''));
}
function estadoEns() {
  if (S.cargaEns > 0) return el('p', { class: 'info' }, `Cargando los conjuntos: ${CONJUNTOS.length - S.cargaEns} de ${CONJUNTOS.length}. Las bandas se irán afinando.`);
  const m = CONJUNTOS.filter(c => S.fallos[c.id]); if (!m.length) return null;
  const lim = m.some(c => S.fallos[c.id] === 'limite');
  return el('p', { class: 'info' }, m.length === CONJUNTOS.length ? `No se han podido cargar los conjuntos${lim ? ' por el límite gratuito de consultas' : ''}. Las bandas se calculan solo con la diferencia entre modelos.` : `No disponibles ahora: ${m.map(c => c.n).join(', ')}. Las bandas usan los demás conjuntos.`, el('button', { type: 'button', class: 'bt', onclick: () => carga(true) }, 'Reintentar'));
}
function guardia() {
  if (!S.lugar) return el('div', { class: 'tarj' }, el('h2', {}, 'Elige un lugar'), el('p', { style: 'margin:6px 0 12px' }, 'Busca una localidad o toca un punto en el mapa de tu zona.'), el('div', { class: 'fila' }, el('button', { type: 'button', class: 'bt p', onclick: abreBuscar }, 'Buscar un lugar'), el('button', { type: 'button', class: 'bt', onclick: () => { location.hash = 'zona'; } }, 'Ver el mapa')));
  if (S.error) return el('div', {}, cabLugar(), fallo(S.error, () => carga()));
  if (!S.d) return el('div', {}, cabLugar(), el('p', { class: 'cargando' }, 'Consultando los modelos…'));
  if (!ids().length) return el('div', {}, cabLugar(), el('p', { class: 'info' }, 'Has quitado todos los modelos.', el('button', { type: 'button', class: 'bt', onclick: () => { S.ocultos.clear(); ajustes.set('ocultos', []); invalida(); pinta(); } }, 'Recuperarlos')));
  return null;
}
const selModelos = () => { const abierto = $('#sel-mod')?.open; return el('details', { id: 'sel-mod', open: abierto }, el('summary', {}, `Modelos incluidos: ${ids().length} de ${Object.keys(S.d.m).length}`), el('p', { class: 'nota' }, 'La media, la varianza y la comparación entre modelos se recalculan con los que dejes marcados.'), el('div', { class: 'ops' }, MODELOS.map(m => el('label', { class: 'op' }, el('input', { type: 'checkbox', checked: !S.ocultos.has(m.id), disabled: !S.d.m[m.id], onchange: e => { e.target.checked ? S.ocultos.delete(m.id) : S.ocultos.add(m.id); ajustes.set('ocultos', [...S.ocultos]); if (S.destacado === m.id) S.destacado = null; invalida(); pinta(true); } }), linea(m), `${m.n} · ${CENTROS[m.centro].n}${S.d.m[m.id] ? '' : ' (sin datos aquí)'}`)))); };

// ---------- Previsión ----------
let meteo;
function vPrevision(rep) {
  const g = guardia(); if (g) { meteo = null; return vista.replaceChildren(g); }
  const c = C(), sx = $('#p-dias')?.scrollLeft ?? 0, sc = $('#p-chips')?.scrollLeft ?? 0, V = conv(MAG.wind_gusts_10m), ds = c.dias.slice(0, S.rango);
  if (S.diaSel !== null && S.diaSel >= ds.length) S.diaSel = null;
  if (!rep || !meteo || !$('#p-met')) { vista.replaceChildren(el('div', { id: 'p-cab' }), el('div', { class: 'dias', id: 'p-dias' }), el('div', { id: 'p-ctl' }), el('div', { id: 'p-met', class: 'meteo' }), el('div', { id: 'p-pie' })); meteo = new Meteograma($('#p-met')); }
  $('#p-cab').replaceChildren(cabLugar(), ...[S.viejo && el('p', { class: 'info' }, S.viejo.tipo === 'limite' ? 'Límite gratuito de consultas alcanzado: ves los últimos datos guardados.' : 'Sin conexión: ves los últimos datos guardados.'), tiraAvisos()].filter(Boolean));
  $('#p-dias').replaceChildren(...ds.map((d, i) => {
    const g = dia(d.f), e = d.ens, x = e.tmax ? `${num(e.tmax.q[IP.p10])} a ${num(e.tmax.q[IP.p90])}°` : '', ic = deConsenso({ nubes: d.cen.cloud_cover ?? 50, lluvia: d.cen.precipitation ?? 0, prob: d.pr.lluvia1, tmax: d.cen.tmax, tmin: d.cen.tmin });
    return el('button', { type: 'button', class: 'd', 'aria-pressed': String(S.diaSel === i), onclick: () => { S.diaSel = S.diaSel === i ? null : i; pinta(true); } }, el('span', { class: 'dn' }, d.f === c.hoy ? 'Hoy' : `${g.corto} ${g.num}`), icono(ic, 38), el('span', { class: 'dt' }, el('b', {}, num(d.cen.tmax) + '°'), ' ', num(d.cen.tmin) + '°'),
      el('small', {}, x && `máx. ${x}`), el('small', {}, `${pct(d.pr.lluvia).replace(' ', '')} · ${num(d.cen.precipitation, d.cen.precipitation < 9.95 ? 1 : 0)} mm`), el('small', {}, hay(d.cen.wind_gusts_10m) ? `racha ${num(V.f(d.cen.wind_gusts_10m), V.d)}` : ''), fiab(d.nivel));
  })); $('#p-dias').scrollLeft = sx;
  const nm = c.dias[0].nMiembros, conj = Object.keys(S.ens).length > 0; if (!conj && S.modo === 'conjunto') S.modo = 'modelos';
  $('#p-ctl').replaceChildren(...[
    el('div', { class: 'fila' }, seg('Días', [[7, '7 días'], [14, '14 días']], S.diaSel === null ? S.rango : null, v => { S.rango = v; S.diaSel = null; ajustes.set('dias', v); pinta(true); }), conj && seg('Vista', [['modelos', 'Modelos'], ['conjunto', 'Conjuntos']], S.modo, v => { S.modo = v; pinta(true); }), el('label', { class: 'op' }, el('input', { type: 'checkbox', checked: S.altura, onchange: e => { S.altura = e.target.checked; ajustes.set('altura', S.altura); pinta(true); } }), 'Datos en altura')),
    estadoEns(), S.diaSel !== null && detalleDia(c.dias[S.diaSel]),
    S.modo === 'modelos' ? el('div', { class: 'chips', id: 'p-chips', role: 'group', 'aria-label': 'Resaltar un modelo' }, MODELOS.filter(m => c.act.includes(m.id)).map(m => el('button', { type: 'button', class: 'chip', title: `${CENTROS[m.centro].n}, ${CENTROS[m.centro].pais} · ${m.det}`, 'aria-pressed': String(S.destacado === m.id), onclick: () => { S.destacado = S.destacado === m.id ? null : m.id; pinta(true); } }, el('i', { class: m.ia ? 'ia' : '', style: `--c:${colorDe(m)}` }), m.n)))
      : el('div', { class: 'leyenda' }, CONJUNTOS.filter(s => S.ens[s.id]).map(s => el('span', {}, el('i', { class: 'lin', style: `--c:${colorDe(s)}` }), `${s.n} (${S.ens[s.id].m.temperature_2m?.length ?? 0})`))),
    el('div', { class: 'leyenda' }, el('span', {}, el('i', { class: 'lin', style: '--c:var(--tinta)' }), S.modo === 'modelos' ? 'Media de los modelos' : 'Mediana de los conjuntos'), S.modo === 'modelos' && el('span', {}, el('i', { class: 'bd', style: 'opacity:.55' }), '50 % central'), el('span', {}, el('i', { class: 'bd', style: 'opacity:.25' }), nm ? `80 % de probabilidad (${nm} miembros)` : '80 % de probabilidad (entre modelos)')),
  ].filter(Boolean));
  if ($('#p-chips')) $('#p-chips').scrollLeft = sc;
  const mags = [...MAGNITUDES, ...(S.altura ? ALTURA.filter(a => c.act.some(m => S.d.m[m]?.[a.id])) : [])].map(m => m.id), dd = S.diaSel !== null ? [c.dias[S.diaSel].ini, c.dias[S.diaSel].fin] : [c.ds[0].ini, ds.at(-1).fin];
  meteo.pon({ t: S.d.t, m: S.d.m, ids: c.act, modo: S.modo, mags, bandas: c.bandas, res: c.res, dir: c.dir, ens: S.ens, rango: dd, dias: c.ds, sol: c.sol, tz: S.d.tz, ahora: Date.now() / 1000, conv, destacado: S.modo === 'modelos' ? S.destacado : null });
  $('#p-pie').replaceChildren(selModelos(), el('p', { class: 'nota', style: 'margin-top:10px' }, `Horas en la zona ${S.d.tz.replace('_', ' ')}. En la lluvia, la barra es la media, las rayas de color son los modelos y el trazo vertical marca el 80 % de probabilidad. Las flechas apuntan hacia donde va el viento y se atenúan si los modelos no coinciden.`));
}
function detalleDia(d) {
  const g = dia(d.f), fila = m => {
    const { f, u, d: dec } = conv(m), k = f(1) - f(0), r = d.mod[m.id], e = d.ens[m.id], n = d.nor?.[m.id]; if (!r.n) return null;
    return el('tr', {}, el('th', { scope: 'row' }, m.n, el('small', {}, u)), el('td', {}, el('b', {}, num(f(r.media), Math.max(1, dec)))), el('td', {}, r.sd === null ? '–' : num(r.sd * k, 1)), el('td', {}, r.sd === null ? '–' : num(r.varianza * k * k, 1)), el('td', {}, `${num(f(r.min), dec)} a ${num(f(r.max), dec)}`), el('td', {}, e ? `${num(f(e.q[1]), dec)} a ${num(f(e.q[5]), dec)}` : '–'), el('td', {}, n ? num(f(n.media), dec) : '–'), el('td', {}, r.n));
  };
  return el('section', { class: 'bloque' }, el('div', { class: 'cabl' }, el('div', {}, el('h2', {}, g.todo), el('p', { class: 'sub' }, `Fiabilidad ${d.nivel ? FI[d.nivel].toLowerCase() + ` (${num(d.fiab * 100)} de 100)` : 'sin estimar'} · ${d.nModelos} modelos${d.nSistemas ? ` · ${d.nSistemas} conjuntos` : ''}`)), el('button', { type: 'button', class: 'bt', onclick: () => { S.diaSel = null; pinta(true); } }, 'Cerrar')),
    el('div', { class: 'tabla' }, el('table', { class: 'der' }, el('thead', {}, el('tr', {}, el('th'), ...['Media', 'σ', 'Varianza', 'Mín. a máx.', '80 % prob.', 'Normal', 'Modelos'].map(x => el('th', { scope: 'col' }, x)))), el('tbody', {}, DIARIAS.map(fila)))));
}

// ---------- Modelos ----------
const mezcla = (x) => x === 0 ? 'transparent' : `color-mix(in oklab, var(${x > 0 ? '--s8' : '--s1'}) ${Math.round(Math.min(1, Math.abs(x)) * 58)}%, var(--sup))`;
function vModelos() {
  const g = guardia(); if (g) return vista.replaceChildren(g);
  const c = C(), m = DIARIAS.find(x => x.id === S.magTabla), { f, u, d: dec } = conv(m), k = f(1) - f(0), ds = c.dias;
  const abre = { sx: $('#m-tab')?.scrollLeft ?? 0 };
  const cab = el('thead', {}, el('tr', {}, el('th', {}, u), ds.map(d => el('th', { scope: 'col' }, d.f === c.hoy ? 'Hoy' : dia(d.f).corto, el('small', {}, dia(d.f).num)))));
  const filas = MODELOS.filter(x => c.act.includes(x.id)).map(mo => el('tr', {}, el('th', { scope: 'row' }, linea(mo), mo.n), ds.map((d, i) => { const v = c.dm[mo.id]?.[m.id]?.[i]; if (!hay(v)) return el('td', { class: 'no' }, '·'); const dv = d.mod[m.id].n > 1 ? (v - d.mod[m.id].media) / (m.esc * 1.6) : 0; return el('td', { style: `background:${Math.abs(dv) < .08 ? 'var(--sup)' : mezcla(m.id === 'precipitation' ? -dv : dv)}` }, num(f(v), dec)); })));
  const res = (t, fn, cl = '') => el('tr', { class: 'res ' + cl }, el('th', { scope: 'row' }, t), ds.map(d => el('td', {}, fn(d))));
  vista.replaceChildren(el('h1', {}, 'Comparación de modelos'), el('p', { class: 'sub' }, S.lugar.n), el('div', { class: 'fila' }, el('label', {}, 'Magnitud ', el('select', { onchange: e => { S.magTabla = e.target.value; pinta(true); } }, DIARIAS.map(x => el('option', { value: x.id, selected: x.id === m.id }, x.n)))), el('button', { type: 'button', class: 'bt', onclick: csv }, 'Descargar datos (CSV)')),
    el('div', { class: 'tabla', id: 'm-tab' }, el('table', {}, cab, el('tbody', {}, filas,
      res('Media', d => num(f(d.mod[m.id].media), Math.max(1, dec)), 'uno'), res('Varianza', d => d.mod[m.id].varianza === null ? '–' : num(d.mod[m.id].varianza * k * k, 1)), res('Desv. típica σ', d => d.mod[m.id].sd === null ? '–' : num(d.mod[m.id].sd * k, 1)),
      res('Percentil 10', d => d.ens[m.id] ? num(f(d.ens[m.id].q[1]), dec) : '–'), res('Percentil 90', d => d.ens[m.id] ? num(f(d.ens[m.id].q[5]), dec) : '–'), c.dias.some(d => d.nor?.[m.id]) && res('Normal ERA5', d => d.nor?.[m.id] ? num(f(d.nor[m.id].media), dec) : '–'), res('N.º de modelos', d => d.mod[m.id].n)))),
    el('p', { class: 'nota' }, m.id === 'precipitation' ? 'El color marca cuánto se aparta cada modelo de la media del día: azul, más lluvia; rojo, menos.' : 'El color marca cuánto se aparta cada modelo de la media del día: rojo, por encima; azul, por debajo.', ' Los percentiles salen de los conjuntos cuando están disponibles.'),
    selModelos(),
    el('section', { class: 'bloque' }, el('h2', {}, 'Última pasada de cada modelo'), el('p', {}, 'Hora UTC de inicio del cálculo y hasta dónde llegan sus datos en este punto.'), el('div', { class: 'tabla' }, el('table', { class: 'ancha' }, el('thead', {}, el('tr', {}, ['Modelo', 'Centro', 'Resolución y alcance', 'Pasada', 'Datos hasta'].map(x => el('th', { scope: 'col', style: 'text-align:left' }, x)))), el('tbody', {}, MODELOS.map(mo => {
      const s = S.d.m[mo.id]?.temperature_2m, p = S.pasadas[mo.id]; let u = -1; if (s) for (let i = s.length; i--;) if (hay(s[i])) { u = i; break; }
      return el('tr', {}, el('th', { scope: 'row' }, linea(mo), mo.n), el('td', {}, `${CENTROS[mo.centro].n}, ${CENTROS[mo.centro].pais}`), el('td', {}, mo.det), el('td', {}, p ? `${dia(new Date(p * 1000).toISOString().slice(0, 10)).corto} ${new Date(p * 1000).toISOString().slice(11, 13)}Z` : '–'), el('td', {}, u >= 0 ? (() => { const q = A.partes(S.d.t[u], S.d.tz); return u >= S.d.t.length - 2 ? 'Los 14 días' : `${dia(q.f).corto} ${dia(q.f).num}, ${hora(S.d.t[u], S.d.tz)}`; })() : 'Sin datos'));
    }))))));
  $('#m-tab').scrollLeft = abre.sx;
}
function csv() {
  const c = C(), vars = [...MAGNITUDES, ...ALTURA], n = x => hay(x) ? String(Math.round(x * 1000) / 1000).replace('.', ',') : '', act = MODELOS.filter(m => c.act.includes(m.id));
  const L = [['fecha_hora_local', 'magnitud', 'unidad', ...act.map(m => m.n), 'media', 'varianza', 'desviacion_tipica', 'n_modelos', 'p10', 'p50', 'p90'].join(';')];
  for (const g of vars) S.d.t.forEach((t, i) => { const r = c.res[g.id][i]; if (!r.n) return; const b = c.bandas[g.id], k = b ? (t - b.t[0]) / b.paso : -1, q = Number.isInteger(k) && g.id !== 'precipitation' ? b?.c[k]?.q : null; L.push([`${A.partes(t, S.d.tz).f} ${hora(t, S.d.tz)}`, g.n, g.u, ...act.map(m => n(S.d.m[m.id]?.[g.id]?.[i])), n(r.media), n(r.varianza), n(r.sd), r.n, n(q?.[1]), n(q?.[3]), n(q?.[5])].join(';')); });
  const a = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: `mitiempo-${S.lugar.n.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase()}-${c.hoy}.csv` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- Fiabilidad ----------
function vFiabilidad() {
  const g = guardia(); if (g) return vista.replaceChildren(g);
  const c = C(), ds = c.dias, th = d => el('th', { scope: 'col' }, d.f === c.hoy ? 'Hoy' : dia(d.f).corto, el('small', {}, dia(d.f).num)), sx = [...document.querySelectorAll('.tabla')].map(x => x.scrollLeft);
  let u = -1; for (const [i, d] of ds.entries()) { if (d.nivel === 'baja' || !d.nivel) break; u = i; } let a = -1; for (const [i, d] of ds.entries()) { if (d.nivel !== 'alta') break; a = i; }
  const D1 = i => dia(ds[i].f).todo.toLowerCase();
  const frase = !ds[0].nivel ? 'Faltan datos para estimar la fiabilidad.' : u < 0 ? 'La previsión es poco fiable ya desde hoy.' : u >= ds.length - 1 ? 'Situación muy predecible: la previsión se mantiene útil los 14 días.' : `${a >= 0 ? `Fiabilidad alta hasta el ${D1(a)}` : 'Fiabilidad media desde hoy'}${u > a ? ` y ${a >= 0 ? 'media ' : ''}hasta el ${D1(u)}` : ''}. Después, tómala solo como tendencia.`;
  const vm = DIARIAS.find(x => x.id === S.magVar), e = ds.map(d => d.ens[vm.id]), descomp = e.some(x => x?.W !== null && x), k2 = (conv(vm).f(1) - conv(vm).f(0)) ** 2, mx = Math.max(...e.map(x => x?.varianza ?? 0)) || 1;
  const PR = [['lluvia', 'Lluvia ≥ 0,2 mm'], ['lluvia1', 'Lluvia ≥ 1 mm'], ['lluvia5', 'Lluvia ≥ 5 mm'], ['lluvia10', 'Lluvia ≥ 10 mm'], ['lluvia20', 'Lluvia ≥ 20 mm'], ['racha50', 'Rachas ≥ 50 km/h'], ['racha70', 'Rachas ≥ 70 km/h'], ['racha90', 'Rachas ≥ 90 km/h'], ['helada', 'Helada (mín. < 0 °C)'], ['tropical', 'Noche tropical (mín. ≥ 20 °C)'], ['calor35', 'Máxima ≥ 35 °C'], ['calido', 'Máxima sobre lo normal']];
  const con = PR.filter(([k]) => ds.some(d => d.pr[k] >= 0.01)), sin = PR.filter(p => !con.includes(p) && ds.some(d => d.pr[p[0]] !== null));
  const azul = p => `background:color-mix(in oklab, var(--s1) ${Math.round(p * 85)}%, var(--sup));${p > .62 ? 'color:#fff' : ''}`;
  if (c.esc === undefined) c.esc = A.escenarios(c.dc, ds);
  vista.replaceChildren(el('h1', {}, 'Fiabilidad'), el('p', { class: 'sub' }, S.lugar.n), el('p', { class: 'cita', style: 'margin-top:12px' }, frase), estadoEns() ?? '',
    el('section', { class: 'bloque' }, el('h2', {}, 'Predictibilidad por magnitud'), el('p', {}, `100 significa certeza; 0, que la previsión no aporta más que ${S.clima ? 'la climatología de estas fechas' : 'un valor típico'}.`), el('div', { class: 'tabla' }, el('table', {}, el('thead', {}, el('tr', {}, el('th'), ds.map(th))), el('tbody', {},
      MAGNITUDES.map(m => el('tr', {}, el('th', { scope: 'row' }, m.c === 'T' ? 'Temperatura' : m.c), ds.map(d => { const p = d.pred[m.id]; return p === null ? el('td', { class: 'no' }, '·') : el('td', { style: azul(p) }, Math.round(p * 100)); }))),
      el('tr', { class: 'res uno' }, el('th', { scope: 'row' }, 'Índice global'), ds.map(d => el('td', {}, d.fiab === null ? '–' : Math.round(d.fiab * 100)))), el('tr', { class: 'res' }, el('th', { scope: 'row' }, 'Modelos'), ds.map(d => el('td', {}, d.nModelos))), el('tr', { class: 'res' }, el('th', { scope: 'row' }, 'Conjuntos'), ds.map(d => el('td', {}, d.nSistemas || '–'))))))),
    descomp && el('section', { class: 'bloque' }, el('h2', {}, '¿De dónde viene la incertidumbre?'), el('p', {}, 'La varianza se reparte entre lo que la atmósfera tiene de impredecible y lo que los modelos discrepan entre sí.'), el('div', { class: 'fila' }, el('label', {}, 'Magnitud ', el('select', { onchange: x => { S.magVar = x.target.value; pinta(true); } }, DIARIAS.map(x => el('option', { value: x.id, selected: x.id === vm.id }, x.n))))), el('div', { class: 'leyenda' }, el('span', {}, el('i', { class: 'bd', style: 'background:var(--s1)' }), 'Entre modelos'), el('span', {}, el('i', { class: 'bd', style: 'background:var(--s2)' }), 'Atmósfera'), el('span', {}, `Varianza en (${conv(vm).u})²`)),
      el('div', { class: 'barras' }, e.map((x, i) => { const t = x?.W != null ? `${dia(ds[i].f).todo}: varianza ${num(x.varianza * k2, 1)}; atmósfera ${num(x.W * k2, 1)}, entre modelos ${num(x.B * k2, 1)}` : ''; return el('div', { class: 'barra', title: t, 'aria-label': t, role: 'img' }, x?.W != null && [el('span', {}, num(x.varianza * k2, x.varianza * k2 < 9.95 ? 1 : 0)), el('i', { style: `height:${x.B / mx * 105}px` }), el('i', { style: `height:${Math.max(1, x.W / mx * 105)}px` })], el('span', {}, dia(ds[i].f).letra + dia(ds[i].f).num)); }))),
    el('section', { class: 'bloque' }, el('h2', {}, 'Probabilidad de superar umbrales'), el('p', {}, Object.keys(S.ens).length ? 'Porcentaje de miembros que lo prevén; cada conjunto pesa lo mismo.' : 'Porcentaje de modelos que lo prevén.'), el('div', { class: 'tabla' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, '%'), ds.map(th))), el('tbody', {}, con.map(([k, t]) => el('tr', {}, el('th', { scope: 'row' }, t), ds.map(d => { const p = d.pr[k]; return p === null ? el('td', { class: 'no' }, '·') : el('td', { style: azul(p) }, p > 0 && p < .01 ? '<1' : Math.round(p * 100)); })))))), sin.length > 0 && el('p', { class: 'nota' }, `Sin señal en 14 días: ${sin.map(x => x[1][0].toLowerCase() + x[1].slice(1)).join('; ')}.`)),
    c.esc && escenariosV(c.esc, ds),
    metodo());
  [...document.querySelectorAll('.tabla')].forEach((x, i) => { x.scrollLeft = sx[i] ?? 0; });
}
function escenariosV(E, ds) {
  const NS = 'http://www.w3.org/2000/svg', s = (t, a, tx) => { const x = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) x.setAttribute(k, v); if (tx !== undefined) x.textContent = tx; return x; };
  const n = E.b - E.a, W = 300, X = i => 24 + i * (W - 44) / (n - 1), tt = E.lista.flatMap(l => [...l.tmax, ...l.tmin]), t0 = Math.min(...tt) - 1, t1 = Math.max(...tt) + 1, Y = v => 74 - (v - t0) / (t1 - t0) * 58, mm = Math.max(5, ...E.lista.flatMap(l => l.lluvia));
  const g = l => {
    const v = s('svg', { viewBox: `0 0 ${W} 138`, role: 'img', 'aria-label': 'Temperaturas máxima y mínima y lluvia media del escenario' }), t = (x, y, q, a = {}) => v.append(s('text', { x, y, 'font-size': 10.5, 'text-anchor': 'middle', fill: 'var(--tinta2)', stroke: 'none', ...a }, q));
    for (const [k, col] of [['tmax', 'var(--s8)'], ['tmin', 'var(--s1)']]) { v.append(s('path', { d: l[k].map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join(''), fill: 'none', stroke: col, 'stroke-width': 2.2 })); l[k].forEach((q, i) => { v.append(s('circle', { cx: X(i), cy: Y(q), r: 2.6, fill: col, stroke: 'none' })); if (i % 2 === 0) t(X(i), Y(q) + (k === 'tmax' ? -6 : 13), num(q) + '°', { fill: 'var(--tinta)' }); }); }
    l.lluvia.forEach((q, i) => { const h = q / mm * 24; if (h > .3) v.append(s('rect', { x: X(i) - 7, y: 120 - h, width: 14, height: h, rx: 2, fill: 'var(--agua)', stroke: 'none' })); t(X(i), 133, dia(ds[E.a + i].f).letra + dia(ds[E.a + i].f).num); });
    v.append(s('path', { d: `M12 120.500H${W - 8}`, stroke: 'var(--eje)' })); return v;
  };
  const unico = E.lista.length === 1;
  return el('section', { class: 'bloque' }, el('h2', {}, unico ? 'Un solo escenario' : `${E.lista.length} escenarios posibles`), el('p', {}, unico ? `Los ${E.n} miembros que llegan al ${dia(ds[E.b - 1].f).todo.toLowerCase()} no forman grupos separados: varían en torno a una misma evolución.` : `Los ${E.n} miembros que llegan al ${dia(ds[E.b - 1].f).todo.toLowerCase()} se agrupan por temperatura, presión y lluvia desde el ${dia(ds[E.a].f).todo.toLowerCase()}.`),
    el('div', { class: 'esc' }, E.lista.map((l, i) => { const ll = l.lluvia.reduce((a, b) => a + b, 0), pm = l.presion.reduce((a, b) => a + b, 0) / n; return el('article', { class: 'tarj' }, el('h3', {}, unico ? 'Evolución media' : `Escenario ${i + 1}`, !unico && el('b', {}, pct(l.peso))), g(l), el('p', { class: 'sub' }, `Lluvia media ${num(ll, 1)} mm · presión media ${num(pm)} hPa`), !unico && el('p', { class: 'sub' }, Object.entries(l.sis).map(([k, v]) => `${A.nombreModelo(k)} ${v}`).join(' · '))); })));
}
const metodo = () => el('details', { class: 'bloque' }, el('summary', {}, 'Cómo se calcula'), ...[
  'Media y varianza: se calculan entre los modelos que tienen dato en cada hora o día, con el divisor n − 1. La desviación típica σ es su raíz y va en las unidades de la magnitud.',
  'Bandas: reúnen los miembros de hasta seis conjuntos. Cada conjunto pesa lo mismo, tenga 18 miembros o 51. La banda del 80 % va del percentil 10 al 90.',
  'Menos modelos, más anchura: la varianza total es la media de las varianzas internas más la varianza entre las medias de los conjuntos. Esta segunda parte se amplía con 1 + 1/K y con la t de Student de K − 1 grados de libertad (con un tope de 1,8), porque con pocos conjuntos se conoce peor.',
  'Sin conjuntos, la banda es el intervalo de predicción de la t de Student a partir de los modelos disponibles. Con menos de tres no se dibuja.',
  'Predictibilidad: 1 menos el cociente entre la varianza de la previsión y la varianza climática de esas fechas (reanálisis ERA5, 10 años, ±7 días). La lluvia usa el logaritmo de 1 + mm. El índice global pondera temperatura 35 %, lluvia 30 %, presión 20 % y viento 15 %. Es alta desde 70 y baja por debajo de 40.',
  'Escenarios: agrupación k-medias de los miembros. Solo se separan si los grupos se distinguen con claridad y cada uno reúne al menos el 10 %.',
  'Limitaciones: las bandas no están calibradas con observaciones, y los conjuntos suelen quedarse algo cortos de dispersión en superficie. Los modelos AIFS, AIGFS y GSM y los conjuntos AIFS-ENS y GEPS no dan rachas, así que esa magnitud cuenta con menos datos. Los extremos diarios de los conjuntos salen de datos cada 3 horas.',
].map(t => el('p', {}, t)));

// ---------- Mapas de Windy ----------
const CAPAS = [['wind', 'Viento'], ['gust', 'Rachas'], ['rain', 'Lluvia y tormentas'], ['rainAccu', 'Lluvia acumulada'], ['temp', 'Temperatura'], ['clouds', 'Nubes'], ['pressure', 'Presión'], ['cape', 'CAPE'], ['snowAccu', 'Nieve nueva'], ['radar', 'Radar'], ['satellite', 'Satélite']];
const PROD = [['ecmwf', 'ECMWF'], ['gfs', 'GFS'], ['icon', 'ICON']];
async function vMapas(rep) {
  if (rep && $('.windy')) return;
  let l = S.lugar, z = 7;
  if (!l && S.pais) { const p = await D.local('paises/' + S.pais).catch(() => null); if (S.tab !== 'mapas') return; if (p) { const b = S.pais === 'ES' ? [-9.5, 35.9, 4.4, 43.9] : encuadre(p); l = { n: p.n, lat: (b[1] + b[3]) / 2, lon: (b[0] + b[2]) / 2 }; z = 5; } }
  l ??= { n: 'Mundo', lat: 30, lon: 0 }; if (l.n === 'Mundo') z = 3;
  const capa = ajustes.get('capa', 'wind'), prod = ajustes.get('prod', 'ecmwf'), q = new URLSearchParams({ type: 'map', location: 'coordinates', metricRain: 'mm', metricTemp: '°C', metricWind: { kmh: 'km/h', ms: 'm/s', kt: 'kt' }[ajustes.get('viento', 'kmh')], zoom: z, overlay: capa, product: ['radar', 'satellite'].includes(capa) ? capa : prod, level: 'surface', lat: l.lat.toFixed(3), lon: l.lon.toFixed(3), ...(S.lugar && { detailLat: l.lat.toFixed(3), detailLon: l.lon.toFixed(3), detail: 'true', marker: 'true' }), pressure: 'true' });
  const sel = (n, ops, v, k) => el('label', {}, n + ' ', el('select', { onchange: e => { ajustes.set(k, e.target.value); vMapas(); } }, ops.map(([a, t]) => el('option', { value: a, selected: a === v }, t))));
  vista.replaceChildren(el('h1', {}, 'Mapas de Windy'), el('p', { class: 'sub' }, l.n), el('div', { class: 'fila' }, sel('Capa', CAPAS, capa, 'capa'), !['radar', 'satellite'].includes(capa) && sel('Modelo', PROD, prod, 'prod')), el('iframe', { class: 'windy', title: `Mapa de Windy de ${l.n}`, src: 'https://embed.windy.com/embed.html?' + q, loading: 'lazy', allow: 'fullscreen' }),
    el('p', { class: 'nota', style: 'margin-top:8px' }, 'Mapa y gráfico servidos por ', el('a', { href: `https://www.windy.com/?${capa},${l.lat.toFixed(3)},${l.lon.toFixed(3)},${z}`, target: '_blank', rel: 'noopener' }, 'Windy.com'), '. No intervienen en los cálculos de MiTiempo.'));
}

// ---------- Vista de avisos ----------
let diaAv = null;
async function vAvisos() {
  if (S.lugar?.pais && S.lugar.pais !== 'ES' && S.pais !== 'ES') { return vista.replaceChildren(el('h1', {}, 'Avisos'), el('div', { class: 'tarj', style: 'margin-top:14px' }, el('h2', {}, 'Sin avisos disponibles'), el('p', { style: 'margin-top:6px' }, `${S.lugar.n} está fuera de España. MiTiempo solo recibe por ahora los avisos de AEMET. Consulta el servicio meteorológico oficial del país.`))); }
  if (!S.avisos) return vista.replaceChildren(el('h1', {}, 'Avisos de AEMET'), S.avisosError ? el('div', { class: 'info' }, 'No se han podido cargar los avisos. Eso no significa que no los haya: consúltalos en ', el('a', { href: 'https://www.aemet.es/es/eltiempo/prediccion/avisos', target: '_blank', rel: 'noopener' }, 'aemet.es'), '.', el('button', { type: 'button', class: 'bt', onclick: () => cargaAvisos(true) }, 'Reintentar')) : el('p', { class: 'cargando' }, 'Cargando los avisos…'));
  const pais = await D.local('paises/ES').catch(() => null); mundo ??= await D.local('mundo').catch(() => null); if (S.tab !== 'avisos') return;
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()), F = [0, 1, 2].map(i => new Date(Date.parse(hoy + 'T12:00Z') + i * 864e5).toISOString().slice(0, 10)); if (!F.includes(diaAv)) diaAv = F.find(f => avisosDia(f).length) ?? hoy;
  const dd = x => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(x)), delDia = vivos().filter(a => dd(a.ini) <= diaAv && dd(a.fin) >= diaAv), mios = avisosLugar(), viejo = Date.now() - Date.parse(S.avisos.generado) > 3 * 36e5;
  const gr = {}; for (const a of delDia) (gr[`${ORD[a.nivel]}|${a.fen}|${a.nivel}|${a.desc}|${a.ini}|${a.fin}`] ??= []).push(a);
  const m = el('div', {}); mapaAvisos = new Mapa({ etiqueta: 'Mapa de avisos de España. El detalle está en la lista.', alPulsar: (lon, lat) => { const z = delDia.filter(a => A.distanciaZona(lat, lon, S.avisos.zonas[a.zona].p) === 0); if (z.length) tostada(z.map(a => `${nomZona(a.zona)}: ${a.fen.toLowerCase()}, ${a.nivel}`).join(' · ')); } }); m.append(mapaAvisos.nodo);
  vista.replaceChildren(el('h1', {}, 'Avisos de AEMET'), el('p', { class: 'sub' }, `Emitidos por AEMET ${hace(Date.parse(S.avisos.actualizado))} · comprobados ${hace(Date.parse(S.avisos.generado))}`), viejo && el('p', { class: 'info' }, 'Estos avisos llevan más de 3 horas sin comprobarse. Consulta ', el('a', { href: 'https://www.aemet.es/es/eltiempo/prediccion/avisos', target: '_blank', rel: 'noopener' }, 'aemet.es'), ' antes de decidir.') || '',
    S.lugar && enEspaña() ? el('section', { class: 'bloque' }, el('h2', {}, `En ${S.lugar.n}`), mios.length ? mios.map(fichaAviso) : el('p', {}, 'Sin avisos vigentes para este punto.')) : '',
    el('section', { class: 'bloque' }, el('h2', {}, 'En España'), el('div', { class: 'fila', style: 'margin-bottom:12px' }, seg('Día', F.map((f, i) => [f, i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : dia(f).largo]), diaAv, f => { diaAv = f; vAvisos(); })), el('div', { class: 'dos' }, m, el('div', {}, delDia.length ? Object.entries(gr).sort((a, b) => a[0].localeCompare(b[0])).map(([, as]) => { const f = fichaAviso(as[0]); f.querySelector('p').replaceChildren(as.map(a => nomZona(a.zona)).join(' · ')); return f; }) : el('p', {}, 'No hay avisos para este día.')))));
  mapaAvisos.pon({ fondo: mundo?.f, pais, region: null, bbox: [-10.4, 32.75, 4.9, 44.4], inset: true, avisos: avisosDia(diaAv), lugar: enEspaña() ? S.lugar : null });
}

// ---------- Búsqueda ----------
const dB = $('#d-buscar'), dA = $('#d-ajustes');
for (const d of [dB, dA]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
const cierre = d => el('button', { type: 'button', class: 'redondo', 'aria-label': 'Cerrar', onclick: () => d.close() }, '✕');
function abreBuscar() {
  const lista = el('div', {}), it = (l, fav) => el('li', {}, el('button', { type: 'button', onclick: () => { dB.close(); elige(l); } }, el('span', {}, (fav ? '★ ' : '') + l.n, el('small', {}, l.sub))));
  const inicio = () => { const f = ajustes.get('favoritos', []), r = ajustes.get('recientes', []).filter(x => !f.some(y => y.lat === x.lat && y.lon === x.lon)); lista.replaceChildren(el('button', { type: 'button', class: 'bt', style: 'margin-top:10px', onclick: aqui }, 'Usar mi ubicación'), el('ul', { class: 'lista' }, f.map(x => it(x, true)), r.map(x => it(x)))); };
  let ab, tm; const inp = el('input', { type: 'search', placeholder: 'Localidad, código postal o coordenadas', 'aria-label': 'Buscar', autocomplete: 'off', enterkeyhint: 'search', oninput: () => { clearTimeout(tm); ab?.abort(); const q = inp.value.trim(); if (q.length < 2) return inicio(); tm = setTimeout(() => buscaYa(q), 280); }, onkeydown: e => { if (e.key === 'Enter') lista.querySelector('.lista button')?.click(); } });
  const buscaYa = async q => {
    const co = q.match(/^(-?\d{1,2}(?:\.\d+)?)[\s,;]+(-?\d{1,3}(?:\.\d+)?)$/); if (co && Math.abs(co[1]) <= 90 && Math.abs(co[2]) <= 180) return lista.replaceChildren(el('ul', { class: 'lista' }, it(await nombraPunto(+co[1], +co[2]))));
    ab = new AbortController(); const s = ab.signal; let r = [], loc = false;
    try { r = await D.busca(q, s); } catch (e) { if (s.aborted) return; loc = true; r = await buscaLocal(q); }
    if (s.aborted || inp.value.trim() !== q) return;
    lista.replaceChildren(r.length ? el('ul', { class: 'lista' }, r.map(x => it(x))) : el('p', { class: 'cargando' }, `Ningún lugar coincide con «${q}».`), loc ? el('p', { class: 'nota' }, 'El buscador mundial no responde. Resultados del listado guardado de tu país.') : '');
  };
  dB.replaceChildren(el('div', { class: 'cabl' }, el('h2', { style: 'flex:1' }, 'Buscar un lugar'), cierre(dB)), inp, lista); inicio(); dB.showModal(); inp.focus();
}
const plano = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function buscaLocal(q) { const p = await D.local('paises/' + (S.pais ?? S.lugar?.pais ?? 'ES')).catch(() => null); if (!p) return []; const k = plano(q); return p.c.filter(c => plano(c[0]).includes(k)).sort((a, b) => plano(b[0]).startsWith(k) - plano(a[0]).startsWith(k) || b[3] - a[3]).slice(0, 10).map(c => ({ n: c[0], lat: c[1], lon: c[2], pais: p.id, sub: [p.adm.find(a => enForma(c[2], c[1], a.t))?.n, p.n].filter(Boolean).join(', ') })); }
function aqui() {
  if (!navigator.geolocation) return tostada('Este navegador no permite obtener la ubicación');
  tostada('Buscando tu ubicación…');
  navigator.geolocation.getCurrentPosition(async p => { dB.close(); const l = await nombraPunto(p.coords.latitude, p.coords.longitude); if (l.pais && !S.pais) { S.pais = l.pais; ajustes.set('pais', l.pais); } elige(l); }, e => tostada(e.code === 1 ? 'No has dado permiso para usar la ubicación' : 'No se ha podido obtener la ubicación'), { timeout: 12000, maximumAge: 600000 });
}

// ---------- Ajustes ----------
let instalar = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; });
function abreAjustes() {
  const A1 = (h, t) => el('a', { href: h, target: '_blank', rel: 'noopener' }, t), rep = () => { pinta(true); abreAjustes(); };
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent), puesta = matchMedia('(display-mode: standalone)').matches;
  dA.replaceChildren(el('div', { class: 'cabl' }, el('h2', { style: 'flex:1' }, 'Ajustes'), cierre(dA)),
    el('div', { class: 'campo' }, 'Tema', seg('Tema', [['auto', 'Automático'], ['claro', 'Claro'], ['oscuro', 'Oscuro']], ajustes.get('tema', 'auto'), v => { ajustes.set('tema', v); if (v === 'auto') delete document.documentElement.dataset.tema; else document.documentElement.dataset.tema = v; rep(); })),
    el('div', { class: 'campo' }, 'Viento', seg('Unidad de viento', [['kmh', 'km/h'], ['ms', 'm/s'], ['kt', 'nudos']], ajustes.get('viento', 'kmh'), v => { ajustes.set('viento', v); rep(); })),
    !puesta && el('div', { class: 'campo' }, instalar ? 'Instalar en este dispositivo' : ios ? 'Para instalarla: Compartir → Añadir a pantalla de inicio' : 'Para instalarla: menú del navegador → Instalar aplicación', instalar && el('button', { type: 'button', class: 'bt p', onclick: async () => { const i = instalar; instalar = null; await i.prompt(); dA.close(); } }, 'Instalar')),
    metodo(),
    el('details', {}, el('summary', {}, 'Fuentes y licencias'), el('ul', {}, el('li', {}, 'Modelos y conjuntos: ', A1('https://open-meteo.com/', 'Open-Meteo.com'), ' (CC BY 4.0), con datos de ECMWF, DWD, NOAA, Météo-France, Met Office, ECCC, JMA y CMA. MiTiempo los combina y calcula su estadística.'), el('li', {}, 'Avisos: © AEMET. Información elaborada utilizando, entre otras, la obtenida de la ', A1('https://www.aemet.es/', 'Agencia Estatal de Meteorología'), '.'), el('li', {}, 'Climatología: ERA5, Copernicus Climate Change Service.'), el('li', {}, 'Mapas animados: ', A1('https://www.windy.com/', 'Windy.com'), '.'), el('li', {}, 'Contornos: Natural Earth. Localidades: GeoNames (CC BY 4.0).'))),
    el('details', {}, el('summary', {}, 'Privacidad'), el('p', {}, 'MiTiempo no tiene servidor, cuentas ni anuncios. Tus lugares se guardan solo en este dispositivo. Para pedir los datos, las coordenadas del lugar elegido se envían a Open-Meteo y, si abres los mapas, a Windy.')),
    el('p', { class: 'nota', style: 'margin-top:10px' }, `MiTiempo ${VERSION}. Los datos son orientativos: ante una situación de riesgo, sigue a AEMET y a Protección Civil.`));
  if (!dA.open) dA.showModal();
}
let tt; function tostada(t, accion) { const n = $('#aviso-app'); n.replaceChildren(t, accion ? el('button', { type: 'button', onclick: accion[1] }, accion[0]) : ''); n.hidden = false; clearTimeout(tt); if (!accion) tt = setTimeout(() => { n.hidden = true; }, 4500); }

// ---------- Navegación ----------
const VISTAS = { zona: vZona, prevision: vPrevision, modelos: vModelos, fiabilidad: vFiabilidad, mapas: vMapas, avisos: vAvisos };
function pinta(rep) {
  $('#t-lugar').textContent = S.lugar?.n ?? 'Buscar un lugar';
  document.querySelectorAll('.nav a').forEach(a => a.hash === '#' + S.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const r = VISTAS[S.tab](rep === true); r?.catch?.(e => { console.error(e); vista.replaceChildren(fallo(e, () => pinta())); });
}
function ruta() { const h = location.hash.slice(1); S.tab = TABS.includes(h) ? h : 'zona'; if (S.tab !== 'prevision') meteo = null; pinta(); scrollTo(0, 0); }
addEventListener('hashchange', ruta);
$('#b-buscar').addEventListener('click', abreBuscar); $('#b-ajustes').addEventListener('click', abreAjustes);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => pinta(true));
let visto = Date.now(); document.addEventListener('visibilitychange', () => { if (document.hidden) { visto = Date.now(); return; } if (Date.now() - visto > 20 * 60000) { if (S.lugar) refresca(); cargaAvisos(); if (S.tab === 'zona') pinta(true); } });
/** Al volver a la app se renuevan los datos caducados sin vaciar la pantalla. */
async function refresca() { const l = S.lugar, r = await D.modelos(l).catch(() => null); if (r && l === S.lugar && r.t !== S.dT) carga(false); }

// Enlace compartido: ?lat=…&lon=…&n=…&p=…
const q = new URLSearchParams(location.search), la = parseFloat(q.get('lat')), lo = parseFloat(q.get('lon'));
if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) { S.lugar = { n: (q.get('n') || `${la}, ${lo}`).slice(0, 80), lat: la, lon: lo, pais: /^[A-Z]{2}$/.test(q.get('p') ?? '') ? q.get('p') : null, sub: '' }; history.replaceState(null, '', location.pathname + (location.hash || '#prevision')); }
cargaImagenes().then(() => { if (S.tab === 'zona') pinta(true); });
ruta(); carga(); cargaAvisos(); D.limpia();
setInterval(() => { if (!document.hidden) cargaAvisos(); }, 15 * 60000);
if ('serviceWorker' in navigator) {
  const habia = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia) tostada('Hay una versión nueva de MiTiempo', ['Actualizar', () => location.reload()]); });
}
