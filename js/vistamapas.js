// Pestaña Mapas: controles, línea de tiempo y ficha del punto tocado.
import { el, $, num, ajustes } from './util.js';
import * as D from './datos.js';
import { Clima, CAPAS, leyenda } from './clima.js';
import { MALLAS, pasada } from './mallas.js';
import { caja, encuadre } from './mapa.js';

const PASO_MIN = 420;
let m, horas = [], hora = 0, tocando = false, turno = 0, punto = null, O, refresca = () => {};
const tz = () => O.tz() ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
const f = o => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: tz() });
const may = s => s[0].toUpperCase() + s.slice(1);
const texto = h => may(f({ weekday: 'long', day: 'numeric' }).format(h).replace(',', '')) + ', ' + f({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(h);
const capa = () => CAPAS.find(c => c.id === ajustes.get('mapaCapa', 'viento')) ?? CAPAS[0];
const malla = () => MALLAS.find(x => x.id === ajustes.get('mapaModelo', 'ecmwf')) ?? MALLAS[0];
const formato = (C, v) => { if (C.viento) { const V = O.conv(); return num(V.f(v), V.d); } return C.id === 'lluvia' ? (v < .1 ? '0' : num(v, v < 10 ? 1 : 0)) : C.id === 'temp' ? num(v) + '°' : num(C.id === 'cape' ? Math.round(v / 10) * 10 : v) + (C.u === '%' ? ' %' : ''); };
const unidad = C => C.viento ? O.conv().u : C.u;

/** Países cuyo contorno detallado hace falta a esta escala. */
async function paises(mundo, elegido, [o, s, e, n], escala) {
  const cx = (o + e) / 2, cy = (s + n) / 2; let ids = [];
  if (escala > 14) ids = mundo.f.map(x => ({ id: x.id, b: x.caja ??= caja(x.t) })).filter(({ b }) => b[0] < e && b[2] > o && b[1] < n && b[3] > s).sort((a, b) => Math.hypot((a.b[0] + a.b[2]) / 2 - cx, (a.b[1] + a.b[3]) / 2 - cy) - Math.hypot((b.b[0] + b.b[2]) / 2 - cx, (b.b[1] + b.b[3]) / 2 - cy)).slice(0, 8).map(x => x.id);
  if (elegido && !ids.includes(elegido)) ids.push(elegido);
  return (await Promise.all(ids.map(i => D.local('paises/' + i).catch(() => null)))).filter(Boolean);
}
/** o: {vista, activa(), lugar, pais, conv(), tz(), elige(lon,lat), rumbo(grados)} */
export async function vistaMapas(o, rep) {
  O = o; if (rep && m?.nodo.isConnected) return refresca();
  const n = ++turno, sigue = () => n === turno && o.activa(); tocando = false; punto = null;
  const mundo = await D.local('mundo').catch(() => null), pais = o.pais ? await D.local('paises/' + o.pais).catch(() => null) : null; if (!sigue()) return;
  const estado = el('p', { class: 'mest', role: 'status', hidden: true }), ficha = el('div', { class: 'mfic', hidden: true }), ley = el('div', {}), pie = el('p', { class: 'nota' }), hTxt = el('b', { class: 'mhora' }), marcas = el('div', { class: 'mdias', 'aria-hidden': 'true' });
  const barra = el('input', { type: 'range', min: 0, max: 0, step: 1, value: 0, 'aria-label': 'Hora del mapa', oninput: e => { para(); ponHora(+e.target.value); } });
  const play = el('button', { type: 'button', class: 'bt p mplay', 'aria-label': 'Reproducir', onclick: () => tocando ? para() : toca() }, '▶');
  const para = () => { tocando = false; play.textContent = '▶'; play.setAttribute('aria-label', 'Reproducir'); };
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Capa' }, CAPAS.map(c => el('button', { type: 'button', class: 'chip', 'data-c': c.id, onclick: () => { para(); ajustes.set('mapaCapa', c.id); cambia(); } }, c.n)));
  const sel = el('select', { 'aria-label': 'Modelo', onchange: e => { para(); ajustes.set('mapaModelo', e.target.value); modelo(); } }, MALLAS.map(x => el('option', { value: x.id, selected: x === malla() }, `${x.n} · ${x.det}`)));
  const op = (t, k, n = t) => el('label', { class: 'op' }, el('input', { type: 'checkbox', 'aria-label': n, checked: ajustes.get(k, true) !== false, onchange: e => { ajustes.set(k, e.target.checked); cambia(); } }), t);
  m = new Clima({
    etiqueta: 'Mapa del tiempo. Usa las flechas para moverlo, más y menos para el zoom e Intro para leer el centro.', mundo: mundo?.f, formato, paises: mundo ? (q, s) => paises(mundo, o.pais, q, s) : null,
    alPulsar: (lon, lat) => { punto = [lon, lat]; m.K.marca = punto; m.pide(); pinta(); },
    estado: (t, e) => {
      const L = { lejos: `Acerca el mapa para ver ${malla().n}: su malla es muy fina.`, fuera: `${malla().n} no cubre esta zona. Elige otro modelo.`, cargando: 'Cargando…', error: navigator.onLine === false ? 'Sin conexión: no se puede cargar el mapa.' : 'No se ha podido cargar el mapa.' }[t];
      estado.hidden = !L; estado.replaceChildren(L ?? ''); if (t === 'error') { console.warn('Mapa:', e?.message); para(); estado.append(el('button', { type: 'button', class: 'bt', onclick: () => horas.length ? m.carga() : modelo() }, 'Reintentar')); }
      if (t === 'lejos' || t === 'fuera') para(); m.nodo.dataset.e = t; if (t === 'listo') pinta();
    },
  });
  m.nodo.append(estado, ficha);
  function pinta() {
    if (!punto) { ficha.hidden = true; return; } const [lon, lat] = punto, r = m.valores(lon, lat), C = capa(), p = [];
    if (r[C.id] === r[C.id] && r[C.id] !== undefined) p.push(el('b', {}, `${C.n}: ${formato(C, r[C.id])}${C.id === 'temp' ? 'C' : C.u === '%' ? '' : ' ' + unidad(C)}`)); else p.push(el('b', {}, 'Sin datos en este punto'));
    if (r.viento >= 0) p.push(`Viento ${C.id === 'viento' ? '' : formato(CAPAS[0], r.viento) + ' ' + unidad(CAPAS[0]) + ' '}del ${o.rumbo((Math.atan2(-r.u, -r.v) * 180 / Math.PI + 360) % 360)}`);
    if (r.presion > 0 && C.id !== 'presion') p.push(`${num(r.presion)} hPa`);
    ficha.hidden = false; ficha.replaceChildren(el('div', {}, p[0], el('span', {}, [`${num(Math.abs(lat), 2)}° ${lat >= 0 ? 'N' : 'S'}, ${num(Math.abs(lon), 2)}° ${lon >= 0 ? 'E' : 'O'}`, ...p.slice(1)].join(' · '))),
      el('button', { type: 'button', class: 'bt p', onclick: () => o.elige(lon, lat) }, 'Previsión'), el('button', { type: 'button', class: 'redondo', 'aria-label': 'Cerrar la ficha', onclick: () => { punto = m.K.marca = null; m.pide(); pinta(); } }, '×'));
  }
  function ponHora(i) { i = Math.max(0, Math.min(horas.length - 1, i)); hora = horas[i]; barra.value = i; hTxt.textContent = texto(hora); barra.setAttribute('aria-valuetext', hTxt.textContent); return m.pon({ hora }); }
  function cambia() {
    const C = capa(), M = malla(), sin = M.sin ?? []; if (sin.includes(C.id)) { ajustes.set('mapaCapa', 'viento'); return cambia(); }
    for (const b of chips.children) { b.setAttribute('aria-pressed', b.dataset.c === C.id); b.disabled = sin.includes(b.dataset.c); if (b.dataset.c === C.id) chips.scrollTo({ left: b.offsetLeft - chips.offsetLeft - 60 }); }
    ley.replaceChildren(leyenda(C, C.viento ? o.conv() : null)); m.nodo.dataset.capa = C.id;
    return m.pon({ capa: C.id, malla: M, iso: ajustes.get('mapaIso', true) !== false, part: ajustes.get('mapaPart', true) !== false, lugar: o.lugar, hora });
  }
  async function modelo() {
    const M = malla(), k = ++modelo.n; estado.hidden = false; estado.textContent = 'Cargando…';
    let p; try { p = await pasada(M.m); } catch (e) { if (k === modelo.n && sigue()) { horas = []; m.o.estado('error', e); } return; } if (k !== modelo.n || !sigue()) return;
    const ahora = Date.now(), todas = p.horas.filter((h, i) => i && h > ahora - 3.5 * 36e5), antes = todas.filter(h => h <= ahora + 18e5).length; horas = todas.slice(Math.max(0, antes - 1)); if (!horas.length) horas = p.horas.slice(-1);
    const obj = hora || ahora, i = horas.reduce((a, h, i) => Math.abs(h - obj) < Math.abs(horas[a] - obj) ? i : a, 0); barra.max = horas.length - 1;
    const R = horas.at(-1) - horas[0] || 1, medias = []; let d0 = ''; for (let h = Math.ceil(horas[0] / 36e5) * 36e5; h <= horas.at(-1); h += 36e5) { const d = f({ day: 'numeric' }).format(h); if (d !== d0 && d0) medias.push(h); d0 = d; }
    let ult = -1e9; const an = (marcas.clientWidth || 300);
    marcas.replaceChildren(...medias.map(h => { const x = horas.reduce((a, q, i) => q <= h ? i : a, 0), y = (x + (horas[x + 1] ? (h - horas[x]) / (horas[x + 1] - horas[x]) : 0)) / (horas.length - 1), cabe = y * an - ult > 45 && (1 - y) * an > 40; if (!cabe) return ''; ult = y * an; return el('span', { style: `left:${(y * 100).toFixed(2)}%` }, f({ weekday: 'short', day: 'numeric' }).format(h + 36e5).replace(',', '')); }));
    pie.textContent = `Toca cualquier punto para leer sus valores. ${M.n}, pasada de las ${String(new Date(p.ref).getUTCHours()).padStart(2, '0')} UTC del ${new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(p.ref)}. La lluvia es la intensidad media desde la hora anterior del mapa.`;
    ponHora(i); cambia();
  }
  modelo.n = 0;
  /** Reproduce esperando a que cada hora esté bajada, para no saltarse ninguna. */
  async function toca() {
    if (m.ancho > 100) { estado.hidden = false; estado.textContent = 'Acerca el mapa para reproducir las horas: así gasta muchos menos datos.'; return; }
    tocando = true; play.textContent = '❚❚'; play.setAttribute('aria-label', 'Pausar'); let i = +barra.value; if (i >= horas.length - 1) i = -1;
    const yo = toca.n = (toca.n ?? 0) + 1;
    while (tocando && yo === toca.n && sigue() && m.nodo.isConnected && i < horas.length - 1) {
      const t = performance.now(); for (let k = 2; k < 4; k++) if (horas[i + k]) m.prepara(horas[i + k]);
      await m.prepara(horas[++i]); if (!tocando || yo !== toca.n) return; await ponHora(i); while (document.hidden && tocando) await new Promise(r => setTimeout(r, 500));
      await new Promise(r => setTimeout(r, Math.max(60, PASO_MIN - (performance.now() - t))));
    }
    if (yo === toca.n) para();
  }
  refresca = () => { ley.replaceChildren(leyenda(capa(), capa().viento ? o.conv() : null)); m.vel = null; m.pide(); pinta(); };
  o.vista.replaceChildren(el('div', { class: 'mcab' }, el('h1', {}, 'Mapas'), sel), chips, el('div', { class: 'mctl' }, op('Isobaras', 'mapaIso'), op('Animación', 'mapaPart', 'Viento animado')),
    el('div', { class: 'mcaja' }, m.nodo, ley, el('div', { class: 'mtiempo' }, play, el('div', {}, hTxt, barra, marcas))), pie);
  const l = o.lugar, b = o.pais === 'ES' ? [-9.6, 35.7, 4.5, 44.1] : pais ? encuadre(pais) : null;
  m.encuadra(l ? [l.lon - 5.5, l.lat - 3.5, l.lon + 5.5, l.lat + 3.5] : b ?? [-28, 30, 42, 64]); m.arranca(); modelo();
}
export const deja = () => { tocando = false; turno++; };
