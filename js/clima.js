// Mapa del tiempo propio: capa de color, isobaras, viento en movimiento y valores por localidad.
import { el, css, num } from './util.js';
import { MALLAS, campo, valor, isobaras } from './mallas.js';
import { caja } from './mapa.js';

const RAD = Math.PI / 180, Yde = l => Math.log(Math.tan(Math.PI / 4 + l * RAD / 2)) / RAD, Lde = y => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;
const YN = Yde(82), YS = Yde(-72);
/** Escalas de color: valor y color RGBA. Las capas que dejan ver el terreno empiezan transparentes. */
const VIENTO = [[0, 92, 118, 150], [10, 70, 142, 164], [20, 74, 170, 128], [30, 178, 200, 82], [45, 240, 172, 62], [60, 226, 98, 58], [80, 190, 44, 100], [100, 134, 48, 160], [140, 70, 34, 120]];
export const CAPAS = [
  { id: 'viento', n: 'Viento', viento: true, d: 0, ticks: [0, 20, 40, 60, 80, 100], max: 120, esc: VIENTO },
  { id: 'rachas', n: 'Rachas', viento: true, d: 0, ticks: [0, 20, 40, 60, 80, 100], max: 120, esc: VIENTO },
  { id: 'lluvia', n: 'Lluvia', u: 'mm/h', d: 1, nada: .1, ticks: [.2, 1, 2, 5, 10, 20, 50], log: true, max: 50, esc: [[0, 150, 200, 240, 0], [.04, 150, 200, 240, 0], [.35, 134, 192, 246, 165], [1, 70, 142, 236, 215], [3, 38, 88, 208, 235], [6, 92, 58, 200, 240], [12, 168, 40, 188, 245], [25, 226, 42, 108, 250], [50, 250, 176, 56, 255]] },
  { id: 'temp', n: 'Temperatura', u: '°C', d: 0, ticks: [-20, -10, 0, 10, 20, 30, 40], min: -25, max: 45, esc: [[-45, 60, 20, 90], [-30, 112, 62, 152], [-20, 72, 80, 182], [-10, 62, 130, 214], [0, 122, 196, 232], [5, 126, 206, 188], [10, 118, 194, 112], [15, 196, 214, 92], [20, 250, 214, 84], [25, 248, 162, 62], [30, 232, 94, 52], [35, 190, 42, 50], [40, 122, 20, 60], [50, 60, 8, 44]] },
  { id: 'nubes', n: 'Nubes', u: '%', d: 0, ticks: [0, 25, 50, 75, 100], max: 100, esc: [[0, 128, 142, 158, 0], [15, 128, 142, 158, 20], [100, 112, 126, 144, 235]], oscuro: [[0, 200, 210, 220, 0], [15, 200, 210, 220, 16], [100, 214, 222, 230, 225]] },
  { id: 'presion', n: 'Presión', u: 'hPa', d: 0, ticks: [980, 1000, 1013, 1030, 1045], min: 970, max: 1050, esc: [[940, 60, 30, 110], [970, 92, 74, 178], [990, 84, 140, 208], [1005, 158, 204, 222], [1013, 226, 226, 214], [1022, 240, 206, 138], [1035, 226, 144, 72], [1050, 176, 72, 44]] },
  { id: 'cape', n: 'CAPE', u: 'J/kg', d: 0, nada: 50, ticks: [100, 500, 1000, 2000, 3000], raiz: true, max: 4000, esc: [[0, 250, 220, 90, 0], [50, 250, 220, 90, 0], [200, 250, 216, 90, 160], [600, 248, 170, 60, 215], [1200, 232, 96, 50, 235], [2200, 194, 36, 90, 245], [4000, 110, 24, 140, 255]] },
];
const color = (E, v) => { let i = 1; while (i < E.length - 1 && v > E[i][0]) i++; const a = E[i - 1], b = E[i], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0]))); return [1, 2, 3, 4].map(k => (a[k] ?? 255) + ((b[k] ?? 255) - (a[k] ?? 255)) * t); };
/** Posición 0..1 en la leyenda: lineal, logarítmica o de raíz, para que las escalas asimétricas se lean bien. */
const pos = (C, v) => { const m = C.min ?? 0; return C.log ? Math.max(0, Math.log(v / .1) / Math.log(C.max / .1)) : C.raiz ? Math.sqrt(v / C.max) : (v - m) / (C.max - m); };
const inv = (C, p) => { const m = C.min ?? 0; return C.log ? .1 * (C.max / .1) ** p : C.raiz ? p * p * C.max : m + p * (C.max - m); };
const esOscuro = () => getComputedStyle(document.documentElement).colorScheme.includes('dark');
const escala = C => esOscuro() && C.oscuro || C.esc, NT = 1024, tablas = {};
function tabla(C) {
  const E = escala(C), k = C.id + (E === C.esc); if (tablas[k]) return tablas[k];
  const a = E[0][0], b = E.at(-1)[0], t = new Uint32Array(NT), B = new Uint8ClampedArray(t.buffer), raiz = a >= 0 && (C.log || C.raiz);
  for (let i = 0; i < NT; i++) { const p = i / (NT - 1); B.set(color(E, a + (raiz ? p * p : p) * (b - a)), i * 4); }
  return tablas[k] = { t, a, r: b - a, raiz };
}
export function leyenda(C, conv) {
  const E = escala(C), g = Array.from({ length: 25 }, (_, i) => { const c = color(E, inv(C, i / 24)); return `rgba(${c.slice(0, 3).map(Math.round)},${(c[3] / 255).toFixed(2)}) ${(i / 24 * 100).toFixed(1)}%`; });
  const t = conv ? [0, .2, .4, .6, .8].map(p => Math.round(conv.f(C.max) * p / 5) * 5).filter((x, i, a) => a.indexOf(x) === i).map(v => [v, v / conv.f(C.max)]) : C.ticks.map(v => [v, pos(C, v)]);
  return el('div', { class: 'ley' }, el('b', {}, conv?.u ?? C.u), el('div', {}, el('div', { class: 'leyb', style: `background:linear-gradient(90deg,${g})` }), el('div', { class: 'leyt', 'aria-hidden': 'true' }, t.map(([v, p]) => el('span', { style: `left:${(p * 100).toFixed(1)}%` }, num(v, v % 1 ? 1 : 0))))));
}

const anima = matchMedia('(prefers-reduced-motion:reduce)');
export class Clima {
  /** o: {etiqueta, alPulsar(lon,lat), estado(tipo,error), formato(capa,v), paises(caja): Promise} */
  constructor(o) {
    this.o = o; this.g = {}; this.K = { iso: true, part: true }; this.paises = []; this.caminos = new Map(); this.turno = 0;
    this.cv = el('canvas', { role: 'application', tabindex: '0', 'aria-label': o.etiqueta }); this.pv = el('canvas', { class: 'part', 'aria-hidden': 'true' }); this.tv = el('canvas', { class: 'part', 'aria-hidden': 'true' }); this.trozo = document.createElement('canvas');
    const b = (t, n, f) => el('button', { type: 'button', class: 'mz', 'aria-label': n, onclick: f }, t);
    this.nodo = el('div', { class: 'mapa clima' }, this.cv, this.pv, this.tv, el('div', { class: 'mzs' }, b('+', 'Acercar', () => this.zoom(1.7)), b('−', 'Alejar', () => this.zoom(1 / 1.7))));
    this.ro = new ResizeObserver(() => { if (this.c && this.nodo.clientWidth && (this.nodo.clientWidth !== this.w || this.nodo.clientHeight !== this.h)) { this.mide(); this.movido(); } }); this.ro.observe(this.nodo);
    this.gestos();
  }
  mide() { this.w = this.nodo.clientWidth; this.h = this.nodo.clientHeight; this.dpr = Math.min(3, devicePixelRatio || 1); }
  gestos() {
    const ps = new Map(), cv = this.cv, P = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let mov = 0, dist = 0;
    cv.addEventListener('pointerdown', e => { ps.set(e.pointerId, P(e)); mov = ps.size > 1 ? 99 : 0; dist = 0; cv.setPointerCapture?.(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      const a = ps.get(e.pointerId), q = P(e); if (!a) return; mov += Math.hypot(q[0] - a[0], q[1] - a[1]); ps.set(e.pointerId, q);
      if (ps.size === 2) { const [m, n] = [...ps.values()], d = Math.hypot(m[0] - n[0], m[1] - n[1]), c = [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2]; if (dist) { this.mueve(c[0] - this.ce[0], c[1] - this.ce[1]); this.zoom(d / dist, c); } dist = d; this.ce = c; }
      else if (ps.size === 1 && mov > 6) this.mueve(q[0] - a[0], q[1] - a[1]);
    });
    cv.addEventListener('pointerup', e => { if (ps.size === 1 && mov < 8) this.o.alPulsar?.(...this.inv(...P(e))); ps.delete(e.pointerId); dist = 0; });
    cv.addEventListener('pointercancel', e => { ps.delete(e.pointerId); dist = 0; });
    cv.addEventListener('dblclick', e => this.zoom(2, P(e)));
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 400)), P(e)); }, { passive: false });
    cv.addEventListener('keydown', e => { const d = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]; if (d) this.mueve(...d); else if (e.key === '+') this.zoom(1.7); else if (e.key === '-') this.zoom(1 / 1.7); else if (e.key === 'Enter') this.o.alPulsar?.(this.c[0], Lde(this.c[1])); else return; e.preventDefault(); });
  }
  // ---------- Encuadre (proyección de Mercator; s = píxeles por grado) ----------
  encuadra([o, s, e, n]) { this.mide(); this.c = [(o + e) / 2, (Yde(s) + Yde(n)) / 2]; this.s = Math.min(this.w / (e - o), this.h / (Yde(n) - Yde(s))); this.limita(); this.movido(true); }
  limita() { this.s = Math.max(this.w / 360, this.h / (YN - YS), Math.min(260, this.s)); const m = this.h / 2 / this.s; this.c[1] = Math.max(YS + m, Math.min(YN - m, this.c[1])); this.c[0] = ((this.c[0] + 180) % 360 + 360) % 360 - 180; }
  mueve(dx, dy) { this.c[0] -= dx / this.s; this.c[1] += dy / this.s; this.movido(); }
  zoom(f, [x, y] = [this.w / 2, this.h / 2]) { const [X, Y] = [this.c[0] + (x - this.w / 2) / this.s, this.c[1] - (y - this.h / 2) / this.s]; this.s *= f; this.limita(); this.c = [X - (x - this.w / 2) / this.s, Y + (y - this.h / 2) / this.s]; this.movido(); }
  xy(lon, lat) { let d = lon - this.c[0]; d -= Math.round(d / 360) * 360; return [this.w / 2 + d * this.s, this.h / 2 - (Yde(lat) - this.c[1]) * this.s]; }
  inv(x, y) { const l = this.c[0] + (x - this.w / 2) / this.s; return [((l + 180) % 360 + 360) % 360 - 180, Lde(this.c[1] - (y - this.h / 2) / this.s)]; }
  caja(m = 0) { const a = this.w / 2 / this.s * (1 + m), b = this.h / 2 / this.s * (1 + m); return [this.c[0] - a, Lde(Math.max(YS, this.c[1] - b)), this.c[0] + a, Lde(Math.min(YN, this.c[1] + b))]; }
  get ancho() { return this.w / this.s; }
  movido(ya) {
    this.limita(); this.vel = null; this.pide(); clearTimeout(this.quieto);
    this.quieto = setTimeout(() => { this.carga(); this.fronteras(); this.o.alMover?.(); }, ya ? 0 : 280);
  }
  pide() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.dibuja(); }); }
  // ---------- Datos ----------
  /** k: {capa, malla, hora, iso, part, lugar} */
  pon(k) { Object.assign(this.K, k); return this.w ? this.carga() : null; }
  async carga() {
    const { capa, malla: M, hora, iso, part } = this.K; if (!capa || !hora || !this.w || !this.nodo.isConnected) return;
    const n = ++this.turno, est = (t, e) => { if (n === this.turno) this.o.estado?.(t, e); };
    if (M.ancho && this.ancho > M.ancho) { this.g = {}; this.vel = null; this.pide(); return est('lejos'); }
    const q = this.caja(.12), z = M.zona; if (z && (q[0] > z[2] || q[2] < z[0] || q[1] > z[3] || q[3] < z[1])) { this.g = {}; this.vel = null; this.pide(); return est('fuera'); }
    est('cargando');
    try {
      const T = [campo(M, capa, hora, q), part || capa === 'viento' ? campo(M, 'viento', hora, q) : null, iso || capa === 'presion' ? campo(M, 'presion', hora, q) : null];
      const [c, v, p] = await Promise.all(T); if (n !== this.turno) return;
      this.g = { capa, M, c, v, p }; this.vel = null; this.pide(); est('listo');
    } catch (e) { est('error', e); }
  }
  /** Baja la hora siguiente mientras se reproduce. */
  prepara(hora) { const { capa, malla: M, iso, part } = this.K, q = this.caja(.12); return Promise.all([campo(M, capa, hora, q), part && campo(M, 'viento', hora, q), iso && campo(M, 'presion', hora, q)]).catch(() => {}); }
  async fronteras() { if (!this.o.paises) return; const q = this.caja(); const p = await this.o.paises(q, this.s).catch(() => null); if (p) { this.paises = p; this.pide(); } }
  valores(lon, lat) { const { c, v, p, capa } = this.g, r = {}; if (c) r[capa] = valor(c, lon, lat); if (v) { r.viento = valor(v, lon, lat); r.u = valor(v, lon, lat, v.u); r.v = valor(v, lon, lat, v.v); } if (p) r.presion = valor(p, lon, lat); return r; }
  // ---------- Dibujo ----------
  camino(o, t) { let c = this.caminos.get(o); if (!c) { const p = new Path2D(); for (const q of t) for (const a of q) { a.forEach(([x, y], i) => p[i ? 'lineTo' : 'moveTo'](x, -Yde(Math.max(-84, y)))); p.closePath(); } c = { p, b: caja(t) }; this.caminos.set(o, c); } return c; }
  /** Dibuja en coordenadas del mundo, repetido a los lados si la vista cruza el antimeridiano. */
  mundo(c, b, f) { const [o, s, e, n] = this.vista; for (const d of [-360, 0, 360]) { if (b[0] + d > e || b[2] + d < o || b[1] > n || b[3] < s) continue; c.save(); c.translate(this.w / 2, this.h / 2); c.scale(this.s, this.s); c.translate(d - this.c[0], this.c[1]); f(); c.restore(); } }
  dibuja() {
    if (!this.w || !this.c) return; const c = this.cv.getContext('2d'), d = this.dpr, W = Math.round(this.w * d), H = Math.round(this.h * d);
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = this.pv.width = this.tv.width = W; this.cv.height = this.pv.height = this.tv.height = H; }
    this.vista = this.caja(); c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = css('--mar'); c.fillRect(0, 0, this.w, this.h); c.lineJoin = 'round';
    const C = CAPAS.find(x => x.id === this.g.capa), hay = C && this.g.c, claro = hay && (escala(C)[0][4] ?? 255) < 255, osc = esOscuro(), F = this.o.mundo ?? [], finos = new Set(this.paises.map(p => p.id));
    c.fillStyle = css('--tierra'); for (const f of F) if (!finos.has(f.id)) { const k = this.camino(f, f.t); this.mundo(c, k.b, () => c.fill(k.p)); }
    for (const p of this.paises) for (const a of p.adm) { const k = this.camino(a, a.t); this.mundo(c, k.b, () => c.fill(k.p)); }
    if (hay) this.color(c, C);
    const tinta = !hay || claro ? (osc ? '235,240,244' : '30,40,48') : '20,28,36';
    c.strokeStyle = `rgba(${tinta},.6)`; for (const f of F) if (!finos.has(f.id)) { const k = this.camino(f, f.t); this.mundo(c, k.b, () => { c.lineWidth = .8 / this.s; c.stroke(k.p); }); }
    for (const p of this.paises) for (const a of p.adm) { const k = this.camino(a, a.t); this.mundo(c, k.b, () => { c.strokeStyle = `rgba(${tinta},.42)`; c.lineWidth = .7 / this.s; c.stroke(k.p); }); }
    // Rótulos en un lienzo aparte, por encima del viento.
    const r = this.tv.getContext('2d'); r.setTransform(d, 0, 0, d, 0, 0); r.clearRect(0, 0, this.w, this.h); this.puestas = [];
    if (this.K.iso && this.g.p) this.presion(c, tinta); if (hay) this.localidades(r, C); if (this.K.iso && this.g.p) this.cotas(r, tinta); this.lugar(r); this.marca(r);
  }
  color(c, C) {
    const g = this.g.c, P = 2, W = Math.ceil(this.w / P), H = Math.ceil(this.h / P), t = this.trozo; if (t.width !== W || t.height !== H) { t.width = W; t.height = H; this.img = null; }
    const x2 = t.getContext('2d'); this.img ??= x2.createImageData(W, H); const px = new Uint32Array(this.img.data.buffer), T = tabla(C), nx = g.nx, a = g.a, X = new Float64Array(W), vuelta = 360 / g.dx; px.fill(0);
    for (let i = 0; i < W; i++) { let x = (this.c[0] + ((i + .5) * P - this.w / 2) / this.s - g.o) / g.dx; if (x < 0) x += vuelta; else if (x > nx - 1) x -= vuelta; X[i] = x >= 0 && x <= nx - 1 ? Math.min(x, nx - 1.0001) : -1; }
    for (let j = 0; j < H; j++) {
      const y = (Lde(this.c[1] - ((j + .5) * P - this.h / 2) / this.s) - g.s) / g.dy; if (y < 0 || y >= g.ny - 1) continue; const f = y | 0, q = y - f, r0 = f * nx, r1 = r0 + nx;
      for (let i = 0; i < W; i++) {
        const x = X[i]; if (x < 0) continue; const k = x | 0, p = x - k, v = (a[r0 + k] * (1 - p) + a[r0 + k + 1] * p) * (1 - q) + (a[r1 + k] * (1 - p) + a[r1 + k + 1] * p) * q;
        if (v === v) { let z = (v - T.a) / T.r; z = z < 0 ? 0 : z > 1 ? 1 : z; px[j * W + i] = T.t[((T.raiz ? Math.sqrt(z) : z) * (NT - 1) + .5) | 0]; }
      }
    }
    x2.putImageData(this.img, 0, 0); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, W * P, H * P);
  }
  presion(c, tinta) {
    const g = this.g.p, an = this.ancho, cada = an > 14 ? 4 : an > 6 ? 2 : 1, celda = Math.max(.25, an * 9 / this.w), k = [cada, celda.toFixed(2)].join(); if (g.k !== k) { g.k = k; g.iso = isobaras(g, cada, celda, Math.min(9, Math.max(2.5, an / 10))); }
    c.strokeStyle = `rgba(${tinta},.8)`; const V = [], R = Math.round;
    for (const { v, s } of g.iso.lineas) {
      c.lineWidth = v % 20 ? 1.1 : 2; c.beginPath();
      for (let i = 0; i < s.length; i += 4) { const a = this.xy(s[i], s[i + 1]), b = this.xy(s[i + 2], s[i + 3]); if (Math.abs(a[0] - b[0]) > 80 || Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > this.w || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > this.h) continue; c.moveTo(R(a[0] * 10) / 10, R(a[1] * 10) / 10); c.lineTo(R(b[0] * 10) / 10, R(b[1] * 10) / 10);
        const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; if (x > 24 && y > 14 && x < this.w - 56 && y < this.h - 14 && V.every(q => Math.hypot(q.x - x, q.y - y) > (q.v === v ? 220 : 64))) V.push({ x, y, v, r: Math.atan((b[1] - a[1]) / (b[0] - a[0] || 1e-6)) }); }
      c.stroke();
    }
    this.V = V;
  }
  /** Cifras de las isobaras y centros de altas (A) y bajas (B), donde no tapen una localidad. */
  cotas(c, tinta) {
    const g = this.g.p, R = Math.round; c.lineJoin = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle'; const halo = tinta.startsWith('235') ? 'rgba(14,20,26,.85)' : 'rgba(255,255,255,.82)';
    for (const q of g.iso.centros) { const [x, y] = this.xy(q.lon, q.lat); if (x < 16 || y < 20 || x > this.w - 16 || y > this.h - 24) continue; const r = [x - 18, y - 16, x + 18, y + 22]; if (!this.libre(r)) continue; this.puestas.push({ r }); c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.88)'; c.fillStyle = q.alta ? '#1c5fc4' : '#c4262e'; c.font = '800 21px system-ui,sans-serif'; c.strokeText(q.alta ? 'A' : 'B', x, y); c.fillText(q.alta ? 'A' : 'B', x, y); c.font = '700 11px system-ui,sans-serif'; c.strokeText(R(q.v), x, y + 16); c.fillText(R(q.v), x, y + 16); }
    c.font = '600 10.5px system-ui,sans-serif'; for (const q of this.V) { const l = [q.x - 13, q.y - 9, q.x + 13, q.y + 9]; if (!this.libre(l)) continue; this.puestas.push({ r: l }); c.save(); c.translate(q.x, q.y); c.rotate(q.r); c.lineWidth = 3.5; c.strokeStyle = halo; c.strokeText(q.v, 0, 0); c.fillStyle = `rgb(${tinta})`; c.fillText(q.v, 0, 0); c.restore(); }
  }
  libre(r) { return !this.puestas.some(p => r[0] < p.r[2] && r[2] > p.r[0] && r[1] < p.r[3] && r[3] > p.r[1]); }
  marca(c) { const q = this.K.marca; if (!q) return; const [x, y] = this.xy(...q); for (const [g, k] of [[4, '#fff'], [2, '#1c262e']]) { c.beginPath(); c.arc(x, y, 8, 0, 7); c.moveTo(x - 13, y); c.lineTo(x - 5, y); c.moveTo(x + 5, y); c.lineTo(x + 13, y); c.moveTo(x, y - 13); c.lineTo(x, y - 5); c.moveTo(x, y + 5); c.lineTo(x, y + 13); c.lineWidth = g; c.strokeStyle = k; c.stroke(); } }
  lugar(c) { const l = this.K.lugar; if (!l) return; const [x, y] = this.xy(l.lon, l.lat); if (x < -9 || y < -9 || x > this.w + 9 || y > this.h + 9) return; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = css('--acento'); c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.stroke() }
  localidades(c, C) {
    const L = [], [o, s, e, n] = this.vista, l = this.K.lugar; if (l) L.push([l.n, l.lat, l.lon, 1e12]);
    const X = []; for (const p of this.paises) for (const q of p.c) if (q[1] > s && q[1] < n && q[2] > o && q[2] < e && !(l && Math.hypot(q[1] - l.lat, q[2] - l.lon) < .03)) X.push(q); X.sort((a, b) => b[3] - a[3]); L.push(...X.slice(0, 400));
    let quedan = Math.round(this.w * this.h / 17000); const sup = css('--sup'), ti = css('--tinta'), t2 = css('--tinta2'), B = css('--borde');
    for (const q of L) {
      if (quedan <= 0) break; const v = valor(this.g.c, q[2], q[1]), mio = q[3] === 1e12; if (v !== v || (!mio && v < (C.nada ?? -Infinity))) continue; const [x, y] = this.xy(q[2], q[1]), tx = this.o.formato(C, v); let nm = q[0]; if (nm.length > 17) nm = nm.slice(0, 16).trimEnd() + '…';
      c.font = '700 13px system-ui,sans-serif'; const wv = c.measureText(tx).width; c.font = '10.5px system-ui,sans-serif'; const W = Math.max(wv, c.measureText(nm).width) + 12, r = [x - W / 2, y - 40, x + W / 2, y - 7];
      if (r[0] < 3 || r[2] > this.w - (r[1] < 96 ? 50 : 3) || r[1] < 3 || r[3] > this.h - 3 || (!mio && !this.libre([r[0] - 5, r[1] - 5, r[2] + 5, r[3] + 9]))) continue; this.puestas.push({ r }); quedan--;
      c.fillStyle = sup; c.globalAlpha = .88; c.beginPath(); c.roundRect(r[0], r[1], W, 33, 7); c.fill(); c.globalAlpha = 1; c.strokeStyle = B; c.lineWidth = 1; c.stroke();
      if (!mio) { c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = '#1c262e'; c.lineWidth = 1.2; c.stroke(); }
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ti; c.font = '700 13px system-ui,sans-serif'; c.fillText(tx, x, r[1] + 11); c.fillStyle = t2; c.font = '10.5px system-ui,sans-serif'; c.fillText(nm, x, r[1] + 25);
    }
  }
  // ---------- Viento en movimiento ----------
  /** Velocidades ya en píxeles por segundo, en una rejilla de pantalla, para que cada partícula cueste muy poco. */
  rejilla() {
    const g = this.g.v, Q = 10, W = Math.ceil(this.w / Q) + 2, H = Math.ceil(this.h / Q) + 2, u = new Float32Array(W * H), v = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const [x, y] = this.inv(i * Q, j * Q), a = valor(g, x, y, g.u), b = valor(g, x, y, g.v), m = Math.hypot(a, b), k = m > 0 ? 7 * Math.sqrt(m) / m + .75 : 0; u[j * W + i] = a * k; v[j * W + i] = -b * k; }
    const n = Math.min(2600, Math.round(this.w * this.h / 330)); this.pv.getContext('2d').clearRect(0, 0, this.pv.width, this.pv.height);
    return { Q, W, H, u, v, p: Array.from({ length: n }, () => this.nace({}, true)) };
  }
  nace(p, ini) { p.x = Math.random() * this.w; p.y = Math.random() * this.h; p.e = ini ? Math.random() * 3 : 0; p.m = 1.5 + Math.random() * 2; return p; }
  arranca() { if (this.viva) return; this.viva = true; let antes = 0; const f = t => { if (!this.nodo.isConnected) { this.viva = false; return; } requestAnimationFrame(f); if (t - antes < 30) return; const dt = Math.min(.05, (t - antes) / 1000); antes = t; this.paso(dt); }; requestAnimationFrame(f); }
  paso(dt) {
    const c = this.pv.getContext('2d'); if (!this.K.part || !this.g.v || !this.g.c || !this.w) { if (this.sucio) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.pv.width, this.pv.height); this.sucio = false; } return; }
    if (this.raf) return; const nuevo = !this.vel, V = this.vel ??= this.rejilla(); this.sucio = true;
    if (anima.matches) { if (nuevo) this.flechas(c, V); return; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-in'; c.fillStyle = 'rgba(0,0,0,.9)'; c.fillRect(0, 0, this.pv.width, this.pv.height); c.globalCompositeOperation = 'source-over';
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.strokeStyle = this.trazo(); c.lineWidth = 1.25; c.lineCap = 'round'; c.beginPath();
    for (const p of V.p) {
      p.e += dt; if (p.e > p.m || p.x < 0 || p.y < 0 || p.x > this.w || p.y > this.h) { this.nace(p); continue; }
      const a = p.x / V.Q, b = p.y / V.Q, i = a | 0, j = b | 0, s = a - i, t = b - j, k = j * V.W + i, u = (V.u[k] * (1 - s) + V.u[k + 1] * s) * (1 - t) + (V.u[k + V.W] * (1 - s) + V.u[k + V.W + 1] * s) * t, v = (V.v[k] * (1 - s) + V.v[k + 1] * s) * (1 - t) + (V.v[k + V.W] * (1 - s) + V.v[k + V.W + 1] * s) * t;
      if (u !== u) { this.nace(p); continue; } const x = p.x + u * dt, y = p.y + v * dt; c.moveTo(p.x, p.y); c.lineTo(x, y); p.x = x; p.y = y;
    }
    c.stroke();
  }
  trazo() { return ['lluvia', 'nubes', 'cape'].includes(this.g.capa) && !esOscuro() ? 'rgba(40,60,76,.62)' : 'rgba(255,255,255,.8)'; }
  /** Con el movimiento reducido en el sistema, flechas fijas. */
  flechas(c, V) {
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.strokeStyle = this.trazo(); c.lineWidth = 1.5; c.beginPath();
    for (let j = 2; j < V.H - 2; j += 4) for (let i = 2; i < V.W - 2; i += 4) { const u = V.u[j * V.W + i], v = V.v[j * V.W + i], m = Math.hypot(u, v); if (!(m > 1)) continue; const l = Math.min(26, 6 + m / 4), x = i * V.Q, y = j * V.Q, a = u / m * l / 2, b = v / m * l / 2; c.moveTo(x - a, y - b); c.lineTo(x + a, y + b); c.lineTo(x + a - a * .6 - b * .4, y + b - b * .6 + a * .4); c.moveTo(x + a, y + b); c.lineTo(x + a - a * .6 + b * .4, y + b - b * .6 - a * .4); } c.stroke();
  }
}
