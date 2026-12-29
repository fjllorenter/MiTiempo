// Mapa vectorial propio: contornos, avisos y tiempo por localidades. Sin teselas ni servicios externos.
import { css, el } from './util.js';
import { imagenes } from './iconos.js';

export const enPoligono = (x, y, anillos) => { let d = false; for (const a of anillos) for (let i = 0, j = a.length - 1; i < a.length; j = i++) if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) d = !d; return d; };
export const enForma = (lon, lat, t) => t.some(p => enPoligono(lon, lat, p));
export const caja = t => { let r = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of t) for (const [x, y] of p[0]) { if (x < r[0]) r[0] = x; if (y < r[1]) r[1] = y; if (x > r[2]) r[2] = x; if (y > r[3]) r[3] = y; } return r; };
const une = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Encuadre principal de un país: crece desde la ciudad mayor y deja fuera los territorios lejanos (>5°). */
export function encuadre(pais) {
  const cs = pais.adm.flatMap(a => a.t.map(p => caja([p])));
  if (!cs.length) return [-10, 35, 5, 45];
  const c = pais.c[0], i = c ? Math.max(0, cs.findIndex(b => c[2] >= b[0] && c[2] <= b[2] && c[1] >= b[1] && c[1] <= b[3])) : 0;
  let r = cs.splice(i, 1)[0], cambio = true;
  while (cambio) { cambio = false; for (let k = cs.length; k--;) { const b = cs[k], dx = Math.max(0, b[0] - r[2], r[0] - b[2]), dy = Math.max(0, b[1] - r[3], r[1] - b[3]); if (Math.max(dx, dy) < 5) { r = une(r, b); cs.splice(k, 1); cambio = true; } } }
  return r;
}
// Canarias se dibuja en un recuadro bajo la Península, como en los mapas oficiales.
const CAN = { dx: 8.55, dy: 5.75, marco: [-9.95, 33.0, -4.45, 35.45] };
const canarias = (lon, lat) => lon < -12 && lon > -19 && lat > 26 && lat < 30.5;

export class Mapa {
  /** o: {alPulsar(lon,lat,ciudad), etiqueta} */
  constructor(o) {
    this.o = o; this.z = 1; this.dx = this.dy = 0; this.capas = {};
    this.cv = el('canvas', { role: 'img', 'aria-label': o.etiqueta });
    const b = (t, n, f) => el('button', { type: 'button', class: 'mz', 'aria-label': n, onclick: f }, t);
    this.nodo = el('div', { class: 'mapa' }, this.cv, el('div', { class: 'mzs' }, b('+', 'Acercar', () => this.zoom(1.6)), b('−', 'Alejar', () => this.zoom(1 / 1.6))));
    new ResizeObserver(() => { if (this.nodo.clientWidth !== this.w) this.dibuja(); }).observe(this.nodo);
    const ps = new Map(); let mov = 0, dist = 0;
    const pos = e => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    this.cv.addEventListener('pointerdown', e => { ps.set(e.pointerId, pos(e)); mov = ps.size > 1 ? 99 : 0; dist = 0; });
    this.cv.addEventListener('pointermove', e => {
      const a = ps.get(e.pointerId), q = pos(e); if (!a) return;
      mov += Math.hypot(q[0] - a[0], q[1] - a[1]); ps.set(e.pointerId, q);
      if (ps.size === 2) { const [m, n] = [...ps.values()], d = Math.hypot(m[0] - n[0], m[1] - n[1]); if (dist) this.zoom(d / dist, [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2]); dist = d; }
      else if (this.z > 1 && mov > 6) { this.cv.setPointerCapture?.(e.pointerId); this.dx += q[0] - a[0]; this.dy += q[1] - a[1]; this.pide(); }
    });
    this.cv.addEventListener('pointerup', e => { if (ps.size === 1 && mov < 8) this.pulsa(...pos(e)); ps.delete(e.pointerId); dist = 0; });
    for (const x of ['pointercancel', 'pointerleave']) this.cv.addEventListener(x, e => { ps.delete(e.pointerId); dist = 0; });
    this.cv.addEventListener('dblclick', e => this.zoom(1.8, pos(e)));
    this.cv.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); this.zoom(Math.exp(-e.deltaY / 200), pos(e)); }, { passive: false });
  }
  /** capas: {fondo, pais, region, ciudades, avisos, lugar, bbox, inset, alto} */
  pon(c) { const nb = c.bbox && String(c.bbox) !== String(this.capas.bbox); Object.assign(this.capas, c); if (nb) { this.z = 1; this.dx = this.dy = 0; } this.dibuja(); }
  pide() { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(() => this.dibuja()); }
  zoom(f, [x, y] = [this.w / 2, this.h / 2]) { const z = Math.max(1, Math.min(14, this.z * f)), k = z / this.z; this.dx = x - (x - this.dx) * k; this.dy = y - (y - this.dy) * k; this.z = z; this.pide(); }
  prepara() {
    const [a, b, c, d] = this.capas.bbox, k = Math.cos((b + d) / 2 * Math.PI / 180); this.w = this.nodo.clientWidth;
    const an = (c - a) * k || .1, al = d - b || .1; this.h = Math.round(Math.max(230, Math.min(this.capas.maxAlto ?? 560, this.w * al / an)));
    const e = Math.min(this.w / an, this.h / al) * .95, ox = (this.w - an * e) / 2, oy = (this.h - al * e) / 2;
    this.dx = Math.min(0, Math.max(this.w * (1 - this.z), this.dx)); this.dy = Math.min(0, Math.max(this.h * (1 - this.z), this.dy));
    const mio = (x, y) => [(ox + (x - a) * k * e) * this.z + this.dx, (oy + (d - y) * e) * this.z + this.dy];
    this.xy = (x, y) => this.capas.inset && canarias(x, y) ? mio(x + CAN.dx, y + CAN.dy) : mio(x, y);
    this.inv = (px, py) => {
      const x = ((px - this.dx) / this.z - ox) / (k * e) + a, y = d - ((py - this.dy) / this.z - oy) / e, m = CAN.marco;
      return this.capas.inset && x > m[0] && x < m[2] && y > m[1] && y < m[3] ? [x - CAN.dx, y - CAN.dy] : [x, y];
    };
  }
  pulsa(x, y) {
    if (!this.inv) return;
    const c = this.puestas?.find(p => x >= p.r[0] && x <= p.r[2] && y >= p.r[1] && y <= p.r[3]);
    const q = this.inv(x, y); this.o.alPulsar?.(q[0], q[1], c?.c ?? null);
  }
  forma(c, t, yx) {
    c.beginPath();
    for (const p of t) for (const a of (yx ? [p] : p)) { a.forEach((q, i) => { const [x, y] = yx ? this.xy(q[1], q[0]) : this.xy(q[0], q[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); }
  }
  dibuja() {
    const K = this.capas; if (!K.bbox || !this.nodo.clientWidth) return; this.prepara();
    const d = Math.min(3, devicePixelRatio || 1), cv = this.cv; cv.width = this.w * d; cv.height = this.h * d; cv.style.height = this.h + 'px'; cv.style.touchAction = this.z > 1 ? 'none' : 'pan-y pinch-zoom';
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.fillStyle = css('--mar'); c.fillRect(0, 0, this.w, this.h); c.lineJoin = 'round';
    const tierra = css('--tierra'), tierra2 = css('--tierra2'), borde = css('--borde'), tinta = css('--tinta'), sup = css('--sup');
    for (const f of K.fondo ?? []) {
      if (K.pais && f.id === K.pais.id) continue;
      this.forma(c, K.inset ? f.t.filter(p => !canarias(...p[0][0])) : f.t); c.fillStyle = K.pais ? tierra2 : tierra; c.fill(); c.strokeStyle = borde; c.lineWidth = .6; c.stroke();
    }
    if (K.inset) { const [a, b, x, y] = CAN.marco, m = v => this.xy(...v), p = m([a, y]), q = m([x, b]); c.fillStyle = css('--mar'); c.fillRect(p[0], p[1], q[0] - p[0], q[1] - p[1]); c.strokeStyle = css('--eje'); c.lineWidth = 1; c.strokeRect(p[0], p[1], q[0] - p[0], q[1] - p[1]); }
    if (K.pais) {
      for (const a of K.pais.adm) { this.forma(c, a.t); c.fillStyle = K.region && !K.region.includes(a) ? tierra2 : tierra; c.fill(); }
      c.strokeStyle = borde; c.lineWidth = .8; for (const a of K.pais.adm) { this.forma(c, a.t); c.stroke(); }
      if (K.region) { c.strokeStyle = css('--acento'); c.lineWidth = 1.6; for (const a of K.region) { this.forma(c, a.t); c.stroke(); } }
    }
    for (const a of K.avisos ?? []) { this.forma(c, a.p, true); c.fillStyle = css('--av-' + a.nivel); c.globalAlpha = .62; c.fill(); c.globalAlpha = 1; c.strokeStyle = css('--av-' + a.nivel); c.lineWidth = 1.2; c.stroke(); }
    if (K.lugar) { const [x, y] = this.xy(K.lugar.lon, K.lugar.lat); c.beginPath(); c.arc(x, y, 6, 0, 7); c.fillStyle = css('--acento'); c.fill(); c.lineWidth = 2.5; c.strokeStyle = sup; c.stroke(); }
    this.puestas = []; const libre = r => !this.puestas.some(p => r[0] < p.r[2] && r[2] > p.r[0] && r[1] < p.r[3] && r[3] > p.r[1]);
    const nombre = this.w > 430 || this.z > 1.4;
    for (const p of K.ciudades ?? []) {
      const [x, y] = this.xy(p.lon, p.lat); if (x < 0 || y < 0 || x > this.w || y > this.h) continue;
      c.font = '700 13px system-ui,sans-serif'; const tx = p.texto; let w = 26 + c.measureText(tx).width + 6; c.font = '11px system-ui,sans-serif'; const wn = nombre ? c.measureText(p.n).width + 10 : 0;
      const W = Math.max(w, wn), H = nombre ? 38 : 26, r = [Math.min(Math.max(2, x - W / 2), this.w - W - 2), Math.min(Math.max(2, y - H / 2), this.h - H - 2)]; r.push(r[0] + W, r[1] + H);
      if (!libre(r)) continue; this.puestas.push({ r, c: p });
      c.fillStyle = sup; c.globalAlpha = .9; c.beginPath(); c.roundRect(r[0], r[1], W, H, 7); c.fill(); c.globalAlpha = 1; c.strokeStyle = borde; c.lineWidth = 1; c.stroke();
      const x0 = r[0] + (W - w) / 2; if (imagenes[p.icono]) c.drawImage(imagenes[p.icono], x0 + 2, r[1] + 1, 24, 24);
      c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = tinta; c.font = '700 13px system-ui,sans-serif'; c.fillText(tx, x0 + 28, r[1] + 14);
      if (nombre) { c.font = '11px system-ui,sans-serif'; c.textAlign = 'center'; c.fillStyle = css('--tinta2'); c.fillText(p.n, r[0] + W / 2, r[1] + 30); }
    }
  }
}
