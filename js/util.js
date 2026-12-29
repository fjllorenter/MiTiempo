// Utilidades de interfaz. Todo texto externo entra como nodo de texto, nunca como HTML.
export function el(t, a = {}, ...h) {
  const e = document.createElement(t);
  for (const [k, v] of Object.entries(a)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...h.flat().filter(x => x !== null && x !== undefined && x !== false)); return e;
}
export const $ = s => document.querySelector(s);
export const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const nf = {};
export const num = (x, d = 0) => { if (x === null || x === undefined || Number.isNaN(x)) return '–'; const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x; return (nf[d] ??= new Intl.NumberFormat('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })).format(v).replace('-', '−'); };
/** Probabilidad en % sin afirmar certezas que un conjunto finito no puede dar. */
export const pct = p => p === null || p === undefined ? '–' : p > 0 && p < 0.01 ? '<1 %' : p < 1 && p > 0.99 ? '>99 %' : `${Math.round(p * 100)} %`;
const f1 = o => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'UTC' });
const F = { l: f1({ weekday: 'long' }), c: f1({ weekday: 'short' }), m: f1({ month: 'short' }), t: f1({ weekday: 'long', day: 'numeric', month: 'long' }) };
const may = s => s[0].toUpperCase() + s.slice(1), cacheDia = {};
export const dia = f => cacheDia[f] ??= (() => { const d = new Date(f + 'T12:00Z'), w = d.getUTCDay(), l = may(F.l.format(d)); return { largo: l, corto: may(F.c.format(d).replace('.', '')), letra: 'DLMXJVS'[w], num: String(d.getUTCDate()), mes: F.m.format(d).replace('.', ''), todo: may(F.t.format(d)), finde: w === 0 || w === 6 }; })();
const fh = {};
export const hora = (t, tz) => (fh[tz] ??= new Intl.DateTimeFormat('es-ES', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })).format(t * 1000);
export const hace = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
export const ajustes = {
  _: (() => { try { return JSON.parse(localStorage.getItem('mitiempo') ?? '{}') || {}; } catch { return {}; } })(),
  get(k, x) { const v = this._[k] ?? x; return Array.isArray(x) && !Array.isArray(v) ? x : v; },
  set(k, v) { this._[k] = v; try { localStorage.setItem('mitiempo', JSON.stringify(this._)); } catch { /* modo privado */ } },
};
