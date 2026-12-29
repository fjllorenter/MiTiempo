// Meteograma multimodelo dibujado en canvas: varios paneles con el mismo eje de tiempo y un cursor común.
import { hay, IP, combina, combinaModelos, probabilidad, resumen, media } from './estadistica.js';
import { MODELOS, CONJUNTOS, CENTROS, MAG } from './modelos.js';
import { el, num, css, dia, hora } from './util.js';

const IZQ = 44, DER = 8, H = 3600;
const colorDe = m => css(`--s${CENTROS[m.centro].c}`);

function marcas(a, b, n) {
  const bruto = (b - a) / n, p = 10 ** Math.floor(Math.log10(bruto)), f = bruto / p, paso = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, r = [];
  for (let v = Math.ceil(a / paso - 1e-9) * paso; v <= b + paso * 1e-6; v += paso) r.push(+v.toFixed(6));
  return { r, dec: Math.max(0, -Math.floor(Math.log10(paso) + 1e-9)) };
}
/** Primer índice con t >= x */
const desde = (t, x) => { let a = 0, b = t.length; while (a < b) { const m = (a + b) >> 1; t[m] < x ? a = m + 1 : b = m; } return a; };

export class Meteograma {
  constructor(caja, alMover) {
    this.caja = caja; this.alMover = alMover; this.paneles = [];
    caja.tabIndex = 0; caja.setAttribute('role', 'group');
    caja.setAttribute('aria-label', 'Meteograma. Usa las flechas izquierda y derecha para recorrer las horas; los mismos datos están en la pestaña Modelos.');
    caja.addEventListener('keydown', e => {
      const s = { ArrowLeft: -1, ArrowRight: 1, PageUp: -24, PageDown: 24 }[e.key]; if (!s || !this.o) return;
      e.preventDefault(); this.cursor(Math.max(this.i0, Math.min(this.i1, (this.i ?? this.i0) + s)), this.foco ?? this.paneles[0]);
    });
    new ResizeObserver(() => { if (caja.clientWidth !== this.w) this.dibuja(); }).observe(caja);
    caja.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') this.ocultaGlobo(); });
    document.addEventListener('pointerdown', e => { if (!caja.contains(e.target)) this.ocultaGlobo(); });
  }
  /** o: {t, m, ids, modo, mags[], bandas{}, res{}, dir[], ens{}, rango[ini,fin], dias[], sol[], tz, ahora, conv(mag)→{f,u,d}, destacado} */
  pon(o) {
    const mismas = this.o && this.o.mags.join() === o.mags.join();
    this.o = o; if (!mismas) this.monta();
    this.i0 = desde(o.t, o.rango[0]); this.i1 = Math.min(o.t.length - 1, desde(o.t, o.rango[1]) - 1);
    const ya = desde(o.t, o.ahora - H / 2);
    if (this.i === undefined || this.i < this.i0 || this.i > this.i1 || mismas === undefined) this.i = ya >= this.i0 && ya <= this.i1 ? ya : Math.min(this.i1, this.i0 + 12);
    this.ocultaGlobo(); this.dibuja();
  }
  monta() {
    this.paneles = []; this.caja.replaceChildren();
    this.regla = el('canvas', { class: 'regla' }); this.caja.append(el('div', { class: 'reglacaja' }, this.regla));
    for (const id of this.o.mags) {
      const g = MAG[id], cv = el('canvas'), lec = el('p', { class: 'lectura' }), uni = el('small');
      const s = el('section', { class: 'panel' }, el('header', {}, el('h3', {}, g.n + ' ', uni), lec), cv);
      const p = { id, g, cv, lec, uni, s }; this.paneles.push(p); this.caja.append(s);
      let toque = false;
      const mueve = e => { const r = cv.getBoundingClientRect(); this.cursor(this.indice(e.clientX - r.left), p, e.clientX - r.left); };
      cv.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || toque) mueve(e); });
      cv.addEventListener('pointerdown', e => { toque = true; mueve(e); });
      for (const x of ['pointerup', 'pointercancel']) cv.addEventListener(x, () => { toque = false; });
    }
    this.globo = el('div', { class: 'globo', hidden: '' }); this.caja.append(this.globo);
  }
  indice(x) {
    const { t, rango: [a, b] } = this.o, q = a + (x - IZQ) / (this.w - IZQ - DER) * (b - a);
    return Math.max(this.i0, Math.min(this.i1, desde(t, q - H / 2)));
  }
  x(t) { const [a, b] = this.o.rango; return IZQ + (t - a) / (b - a) * (this.w - IZQ - DER); }
  cursor(i, p) {
    this.i = i; this.foco = p; cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => { this.dibujaCursor(); this.muestraGlobo(p); });
  }
  ocultaGlobo() { if (this.globo) this.globo.hidden = true; }
  lienzo(cv, alto) {
    const d = Math.min(this.o.modo === 'conjunto' ? 2 : 3, devicePixelRatio || 1); cv.width = Math.round(this.w * d); cv.height = Math.round(alto * d); cv.style.height = alto + 'px';
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return c;
  }
  dibuja() {
    if (!this.o) return; this.w = this.caja.clientWidth; if (this.w < 120) return;
    this.col = Object.fromEntries(['tinta', 'tinta2', 'rejilla', 'eje', 'sup', 'noche', 'banda', 'nubes', 'agua', 'ahora'].map(k => [k, css('--' + k)]));
    this.dibujaRegla(this.lienzo(this.regla, 38));
    for (const p of this.paneles) {
      const c = this.lienzo(p.cv, p.g.alto); p.H = p.g.alto;
      this.fondo(c, p);
      if (p.id === 'precipitation') this.lluvia(c, p);
      else if (p.id === 'cloud_cover' && this.o.modo === 'modelos') this.nubes(c, p);
      else this.lineas(c, p);
      p.foto = document.createElement('canvas'); p.foto.width = p.cv.width; p.foto.height = p.cv.height; p.foto.getContext('2d').drawImage(p.cv, 0, 0);
    }
    this.dibujaCursor();
  }
  dibujaRegla(c) {
    const { dias, tz, rango: [a, b] } = this.o, C = this.col; c.clearRect(0, 0, this.w, 38);
    const px = (this.w - IZQ - DER) / ((b - a) / 86400);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const d of dias) {
      const x0 = Math.max(IZQ, this.x(d.ini)), x1 = Math.min(this.w - DER, this.x(d.fin)); if (x1 - x0 < 12) continue;
      const g = dia(d.f), m = (x0 + x1) / 2;
      c.fillStyle = g.finde ? css('--acento') : C.tinta; c.font = '600 12px system-ui,sans-serif';
      c.fillText(px > 110 ? `${g.largo}` : px > 34 ? g.corto : g.letra, m, 10);
      c.fillStyle = C.tinta2; c.font = '11px system-ui,sans-serif';
      if (px > 200) { for (let h = 3; h < 24; h += px > 500 ? 1 : 3) { const x = this.x(d.ini + h * H); c.fillText(px > 500 ? h : `${h} h`, x, 28); } }
      else c.fillText(px > 34 ? `${g.num} ${px > 70 ? g.mes : ''}` : g.num, m, 27);
      c.fillStyle = C.eje; c.fillRect(Math.round(x0), 4, 1, 34);
    }
  }
  fondo(c, p) {
    const { dias, sol, ahora, rango: [a, b] } = this.o, C = this.col, x0 = IZQ, x1 = this.w - DER;
    c.clearRect(0, 0, this.w, p.H); c.fillStyle = C.noche;
    // Noches: el complemento de las horas de sol
    let ult = a;
    for (const s of sol) {
      if (s.noche) continue;
      const [ini, fin] = s.dia ? [s.ini, s.fin] : [s.sale, s.pone];
      if (ini > ult) { const p0 = Math.max(x0, this.x(ult)), p1 = Math.min(x1, this.x(ini)); if (p1 > p0) c.fillRect(p0, 0, p1 - p0, p.H); }
      ult = Math.max(ult, fin);
    }
    if (b > ult) c.fillRect(Math.max(x0, this.x(ult)), 0, x1 - Math.max(x0, this.x(ult)), p.H);
    c.fillStyle = C.eje; for (const d of dias) { const x = Math.round(this.x(d.ini)); if (x >= x0 && x <= x1) c.fillRect(x, 0, 1, p.H); }
    if (ahora > a && ahora < b) { c.fillStyle = C.ahora; c.fillRect(Math.round(this.x(ahora)) - 1, 0, 2, p.H); }
  }
  eje(c, p, min, max, pie) {
    const C = this.col, { r, dec } = marcas(min, max, 4), arr = 8, y = v => p.H - pie - (v - min) / (max - min) * (p.H - pie - arr);
    c.font = '11px system-ui,sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
    for (const v of r) { const q = Math.round(y(v)); c.fillStyle = C.rejilla; c.fillRect(IZQ, q, this.w - IZQ - DER, 1); c.fillStyle = C.tinta2; c.fillText(num(v, dec), IZQ - 6, q); }
    return y;
  }
  activos() { return MODELOS.filter(m => this.o.ids.includes(m.id)); }
  traza(c, ts, vs, y, f) { c.beginPath(); this.camino(c, ts, vs, y, f); c.stroke(); }
  camino(c, ts, vs, y, f = x => x) {
    let a = false; const [r0, r1] = this.o.rango;
    for (let i = 0; i < ts.length; i++) {
      if (ts[i] < r0 - 6 * H || ts[i] > r1 + 6 * H) continue;
      const v = vs[i]; if (!hay(v)) { a = false; continue; }
      a ? c.lineTo(this.x(ts[i]), y(f(v))) : c.moveTo(this.x(ts[i]), y(f(v))); a = true;
    }
  }
  lineas(c, p) {
    const { o } = this, C = this.col, { f, u } = o.conv(p.g), ms = this.activos().filter(m => o.m[m.id]?.[p.id]), bd = o.bandas[p.id], res = o.res[p.id];
    p.uni.textContent = u; const pie = p.id === 'wind_speed_10m' ? 26 : 8;
    const conj = o.modo === 'conjunto' && !p.g.altura;
    const sis = conj ? CONJUNTOS.filter(s => o.ens[s.id]?.m[p.id]) : [];
    let mn = Infinity, mx = -Infinity; const [r0, r1] = o.rango;
    const ve = v => { if (hay(v)) { v = f(v); if (v < mn) mn = v; if (v > mx) mx = v; } };
    if (!conj) for (const m of ms) for (let i = this.i0; i <= this.i1; i++) ve(o.m[m.id][p.id][i]);
    bd?.t.forEach((t, i) => { if (t >= r0 && t <= r1 && bd.c[i]) { ve(bd.c[i].q[conj ? 0 : 1]); ve(bd.c[i].q[conj ? 6 : 5]); } });
    if (mn > mx) return this.vacio(c, p);
    if (p.g.fijo) [mn, mx] = p.g.fijo;
    else {
      const falta = f(p.g.minimo) - f(0) - (mx - mn); if (falta > 0) { mn -= falta / 2; mx += falta / 2; }
      const m = (mx - mn) * 0.05; mn -= m; mx += m; if (p.g.lim[0] === 0) { if (mn < 0) { mn = 0; } }
    }
    const y = this.eje(c, p, mn, mx, pie); p.y = y; p.f = f;
    c.save(); c.beginPath(); c.rect(IZQ, 0, this.w - IZQ - DER, p.H - pie + 1); c.clip(); c.lineJoin = 'round';
    const banda = (a, b, alfa) => {
      if (!bd) return; c.fillStyle = C.banda; c.globalAlpha = alfa; let tr = [];
      const cierra = () => { if (tr.length > 1) { c.beginPath(); tr.forEach(([t, q], i) => c[i ? 'lineTo' : 'moveTo'](this.x(t), y(f(q[b])))); for (let i = tr.length; i--;) c.lineTo(this.x(tr[i][0]), y(f(tr[i][1][a]))); c.fill(); } tr = []; };
      bd.t.forEach((t, i) => bd.c[i] ? tr.push([t, bd.c[i].q]) : cierra()); cierra(); c.globalAlpha = 1;
    };
    if (conj) {
      banda(IP.p10, IP.p90, 0.16);
      for (const s of sis) { c.strokeStyle = colorDe(s); c.globalAlpha = 0.2; c.lineWidth = 0.8; const ms = o.ens[s.id].m[p.id]; for (let k = 0; k < ms.length; k += 6) { c.beginPath(); for (const mi of ms.slice(k, k + 6)) this.camino(c, o.ens[s.id].t, mi, y, f); c.stroke(); } }
      c.globalAlpha = 1; c.setLineDash([]);
      if (bd) {
        c.strokeStyle = C.sup; c.lineWidth = 5; this.traza(c, bd.t, bd.c.map(x => x?.q[3]), y, f);
        c.strokeStyle = C.tinta; c.lineWidth = 2.5; this.traza(c, bd.t, bd.c.map(x => x?.q[3]), y, f);
        c.lineWidth = 1.2; c.setLineDash([4, 3]); for (const q of [1, 5]) this.traza(c, bd.t, bd.c.map(x => x?.q[q]), y, f); c.setLineDash([]);
      }
    } else {
      banda(IP.p10, IP.p90, 0.2); banda(IP.p25, IP.p75, 0.28);
      const orden = [...ms].sort((a, b) => (a.id === o.destacado) - (b.id === o.destacado));
      for (const m of orden) {
        const D = o.destacado === m.id; c.strokeStyle = colorDe(m); c.lineWidth = D ? 3.2 : 1.6; c.globalAlpha = o.destacado && !D ? 0.22 : 0.95; c.setLineDash(m.ia ? [5, 3] : []);
        this.traza(c, o.t, o.m[m.id][p.id], y, f);
      }
      c.setLineDash([]); c.globalAlpha = o.destacado ? 0.5 : 1;
      const md = res.map(r => r.n > 1 ? r.media : null);
      c.strokeStyle = C.sup; c.lineWidth = 5; this.traza(c, o.t, md, y, f); c.strokeStyle = C.tinta; c.lineWidth = 2.6; this.traza(c, o.t, md, y, f); c.globalAlpha = 1;
    }
    c.restore();
    if (p.id === 'wind_speed_10m') this.flechas(c, p);
  }
  flechas(c, p) {
    const { o } = this, px = (this.x(o.t[1]) - this.x(o.t[0])), cada = [1, 2, 3, 6, 12, 24].find(h => h * px >= 20) ?? 24; c.lineCap = 'round';
    const base = desde(o.t, o.dias[0].ini);
    for (let i = base + (cada >> 1); i <= this.i1; i += cada) {
      if (i < this.i0) continue; const d = o.dir[i]; if (!d || d.grados === null) continue;
      c.save(); c.translate(this.x(o.t[i]), p.H - 11); c.rotate((d.grados + 180) * Math.PI / 180); c.globalAlpha = 0.25 + 0.75 * d.r ** 2;
      c.strokeStyle = this.col.tinta; c.lineWidth = 1.7; c.beginPath(); c.moveTo(0, 7); c.lineTo(0, -7); c.moveTo(-4, -2.5); c.lineTo(0, -7); c.lineTo(4, -2.5); c.stroke(); c.restore();
    }
  }
  vacio(c, p) { p.y = null; p.uni.textContent = this.o.conv(p.g).u; c.fillStyle = this.col.tinta2; c.font = '13px system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('Sin datos en este periodo', this.w / 2, p.H / 2); }
  /** Bloques de lluvia de 3 o 6 horas: media de los modelos, valor de cada uno, intervalo y probabilidad. */
  bloques() {
    const { o } = this, h = (o.rango[1] - o.rango[0]) / 86400 > 8 ? 6 : 3, r = [], ms = this.activos().map(m => [m, o.m[m.id]?.precipitation]).filter(x => x[1]);
    const suma = (t, v, a, b, paso) => { let s = 0, n = 0; for (let i = desde(t, a + 1); i < t.length && t[i] <= b; i++) if (hay(v[i])) { s += v[i]; n++; } return n >= Math.round((b - a) / paso) ? s : null; };
    for (const d of o.dias) for (let a = d.ini; a < d.fin; a += h * H) {
      const b = Math.min(d.fin, a + h * H); if (b <= o.rango[0] || a >= o.rango[1]) continue;
      const v = ms.map(([m, s]) => [m, suma(o.t, s, a, b, H)]), xs = v.map(x => x[1]);
      const mi = Object.values(o.ens).filter(s => s.m.precipitation).map(s => s.m.precipitation.map(m => suma(s.t, m, a, b, s.t[1] - s.t[0])));
      const c = combina(mi, [0]);
      r.push({ a, b, v, res: resumen(xs), c: c ?? combinaModelos(xs, [0]), pr: c ? probabilidad(mi, x => x >= 0.2) : probabilidad([xs], x => x >= 0.2) });
    }
    return { h, r };
  }
  lluvia(c, p) {
    const { o } = this, C = this.col, { h, r } = p.bl = this.bloques(), pie = 26, conj = o.modo === 'conjunto'; p.uni.textContent = `mm en ${h} h`;
    let mx = p.g.minimo; for (const b of r) { mx = Math.max(mx, b.c?.q[5] ?? 0, conj ? 0 : b.res.max ?? 0); }
    const y = this.eje(c, p, 0, mx * 1.05, pie); p.y = null;
    for (const b of r) {
      const x0 = this.x(b.a) + 1, x1 = this.x(b.b) - 1, w = x1 - x0, m = conj ? b.c?.media : b.res.media, cx = (x0 + x1) / 2;
      if (hay(m) && m > 0.02) { const yy = y(m), al = y(0) - yy; c.fillStyle = C.agua; c.beginPath(); c.roundRect(x0, yy, w, al, [Math.min(4, al, w / 2), Math.min(4, al, w / 2), 0, 0]); c.fill(); }
      if (b.c && b.c.q[5] > 0.05) { c.strokeStyle = C.tinta; c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx, y(b.c.q[5])); c.lineTo(cx, y(b.c.q[1])); c.moveTo(cx - 3, y(b.c.q[5])); c.lineTo(cx + 3, y(b.c.q[5])); c.stroke(); }
      if (!conj) for (const [mo, v] of b.v) { if (!hay(v) || v < 0.1) continue; const D = o.destacado === mo.id; c.globalAlpha = o.destacado && !D ? 0.25 : 1; c.fillStyle = colorDe(mo); c.fillRect(x0, y(v) - (D ? 1.5 : 1), w, D ? 3.5 : 2); c.globalAlpha = 1; }
      if (hay(b.pr)) {
        c.fillStyle = C.agua; c.globalAlpha = 0.06 + 0.84 * b.pr; c.fillRect(x0 - .5, p.H - 18, w + 1, 15); c.globalAlpha = 1;
        if (w > 21) { c.fillStyle = b.pr > 0.55 ? '#fff' : C.tinta; c.font = '10px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(Math.round(b.pr * 100), cx, p.H - 10); }
      }
    }
    c.fillStyle = C.tinta2; c.font = '10px system-ui,sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('Prob. %', IZQ - 4, p.H - 10);
  }
  nubes(c, p) {
    const { o } = this, C = this.col, ms = this.activos().filter(m => o.m[m.id]?.cloud_cover); p.uni.textContent = '% de cielo cubierto'; p.y = null;
    if (!ms.length) return this.vacio(c, p);
    const res = o.res.cloud_cover, arr = 4, hm = 26, al = Math.min(16, (p.H - arr - hm - 6) / ms.length); c.textAlign = 'right'; c.textBaseline = 'middle';
    const fila = (v, y, h) => { for (let i = this.i0; i <= this.i1; i++) { if (!hay(v[i])) continue; const a = Math.max(IZQ, this.x(o.t[i])), b = Math.min(this.w - DER, this.x(o.t[i] + H)); c.fillStyle = C.sup; c.fillRect(a, y, b - a + .4, h); c.globalAlpha = 0.04 + 0.86 * v[i] / 100; c.fillStyle = C.nubes; c.fillRect(a, y, b - a + .4, h); c.globalAlpha = 1; } };
    fila(res.map(r => r.media), arr, hm - 6); c.fillStyle = C.tinta; c.font = '600 11px system-ui,sans-serif'; c.fillText('Media', IZQ - 5, arr + hm / 2 - 3);
    ms.forEach((m, k) => { const y = arr + hm + k * al; c.globalAlpha = 1; fila(o.m[m.id].cloud_cover, y, al - 2); c.fillStyle = o.destacado === m.id ? C.tinta : C.tinta2; c.font = `${o.destacado === m.id ? '700 ' : ''}10px system-ui,sans-serif`; c.fillText(m.n, IZQ - 5, y + al / 2 - 1); });
    c.strokeStyle = C.eje; c.lineWidth = 1; c.strokeRect(IZQ + .5, arr + .5, this.w - IZQ - DER - 1, hm - 7);
  }
  bloqueEn(p) { const t = this.o.t[this.i]; return p.bl?.r.find(b => t >= b.a && t < b.b); }
  bandaEn(id) { const b = this.o.bandas[id]; if (!b) return null; const i = Math.round((this.o.t[this.i] - b.t[0]) / b.paso); return b.c[i] ?? null; }
  dibujaCursor() {
    const { o } = this, C = this.col, t = o.t[this.i], x = this.x(t); if (!hay(t)) return;
    for (const p of this.paneles) {
      if (!p.foto) continue; const c = p.cv.getContext('2d'); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, p.cv.width, p.cv.height); c.drawImage(p.foto, 0, 0); c.restore();
      const b = p.id === 'precipitation' ? this.bloqueEn(p) : null;
      if (b) { c.strokeStyle = C.tinta; c.lineWidth = 1; c.strokeRect(this.x(b.a) + .5, 2, this.x(b.b) - this.x(b.a) - 1, p.H - 4); } else { c.fillStyle = C.tinta; c.fillRect(Math.round(x), 0, 1, p.H); }
      if (p.y && o.modo === 'modelos') for (const m of this.activos()) { const v = o.m[m.id]?.[p.id]?.[this.i]; if (!hay(v)) continue; c.beginPath(); c.arc(x, p.y(p.f(v)), 3, 0, 7); c.fillStyle = colorDe(m); c.fill(); c.strokeStyle = C.sup; c.lineWidth = 1.5; c.stroke(); }
      this.lectura(p, b);
    }
    this.alMover?.(t, this.i);
  }
  lectura(p, b) {
    const { o } = this, { f, d } = o.conv(p.g), conj = o.modo === 'conjunto' && !p.g.altura, r = p.id === 'precipitation' ? b?.res : o.res[p.id][this.i], c = p.id === 'precipitation' ? b?.c : this.bandaEn(p.id);
    const k = f(1) - f(0), q = c ? `${num(f(c.q[1]), d)}–${num(f(c.q[5]), d)}` : null, x = [];
    const par = (n, v) => x.push(el('span', {}, `${n} `, el('b', {}, v)));
    if (conj) { if (c) { par('Mediana', num(f(c.q[3]), d)); par('σ', num(Math.sqrt(c.varianza) * k, 1)); par('80 %', q); } }
    else if (r?.n) { par('Media', num(f(r.media), Math.max(d, 1))); if (r.sd !== null) { par('σ', num(r.sd * k, 1)); par('σ²', num(r.varianza * k * k, 1)); } if (q) par('80 %', q); par('Modelos', r.n); }
    if (p.id === 'wind_speed_10m' && o.dir[this.i]?.grados != null) par('Dir.', rumbo(o.dir[this.i].grados));
    p.lec.replaceChildren(...(x.length ? x : ['Sin datos a esta hora']));
  }
  muestraGlobo(p) {
    const { o } = this, g = this.globo, { f, u, d } = o.conv(p.g), t = o.t[this.i], b = p.id === 'precipitation' ? this.bloqueEn(p) : null, conj = o.modo === 'conjunto' && !p.g.altura;
    const fila = (color, n, v, ia) => el('div', { class: 'gf' }, el('i', { class: ia ? 'ia' : '', style: `--c:${color}` }), el('b', {}, v), el('span', {}, n));
    let fs;
    if (conj) {
      fs = CONJUNTOS.filter(s => o.ens[s.id]?.m[p.id]).map(s => {
        const e = o.ens[s.id], paso = e.t[1] - e.t[0]; let v;
        if (b) { const ix = e.t.map((x, i) => x > b.a && x <= b.b ? i : -1).filter(i => i >= 0); v = ix.length ? e.m[p.id].map(m => ix.reduce((a, i) => a + (m[i] ?? NaN), 0)) : []; }
        else v = e.m[p.id].map(m => m[Math.round((t - e.t[0]) / paso)]);
        const r = resumen(v); return r.n ? fila(colorDe(s), s.n, `${num(f(r.media), Math.max(1, d))} ± ${num(r.sd * (f(1) - f(0)), 1)}`) : null;
      });
    } else fs = this.activos().map(m => [m, b ? b.v.find(x => x[0] === m)?.[1] : o.m[m.id]?.[p.id]?.[this.i]]).filter(x => hay(x[1])).sort((a, b) => b[1] - a[1]).map(([m, v]) => fila(colorDe(m), m.n, num(f(v), d), m.ia));
    fs = fs.filter(Boolean); if (!fs.length) return this.ocultaGlobo();
    g.replaceChildren(el('p', {}, b ? `${dia(o.dias.find(x => b.a >= x.ini && b.a < x.fin).f).corto} ${hora(b.a, o.tz)}–${hora(b.b, o.tz)}` : `${dia(o.dias.find(x => t >= x.ini && t < x.fin)?.f ?? o.dias[0].f).corto} ${hora(t, o.tz)}`, el('small', {}, ' ' + (b ? 'mm' : u))), el('div', { class: 'gfs' }, ...fs));
    g.hidden = false;
    const x = this.x(t), w = g.offsetWidth, izq = x > this.w / 2;
    g.style.left = Math.max(2, Math.min(this.w - w - 2, izq ? x - w - 12 : x + 12)) + 'px'; g.style.top = p.s.offsetTop + p.cv.offsetTop + 4 + 'px';
  }
}
export const rumbo = g => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'][Math.round(g / 22.5) % 16];
