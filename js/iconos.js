// Iconos propios en SVG. En el mapa se dibujan como imagen; en la página, incrustados.
const SOL = '<circle cx="16" cy="16" r="6.2" fill="#f5b21a"/><g stroke="#f5b21a" stroke-width="2.2" stroke-linecap="round"><path d="M16 3.5v3M16 25.500v3M3.5 16h3M25.5 16h3M7.2 7.200l2.1 2.100M22.7 22.700l2.1 2.100M7.2 24.800l2.1-2.100M22.7 9.300l2.1-2.1"/></g>';
const solChico = '<g transform="translate(-2.5 -3.5) scale(.82)">' + SOL + '</g>';
const nube = (c, y = 0) => `<path transform="translate(0 ${y})" d="M9.5 25a5.5 5.5 0 0 1-.6-10.970 7.5 7.5 0 0 1 14.3 1.300A4.9 4.9 0 0 1 22.9 25z" fill="${c}"/>`;
const gotas = (n, c = '#2f86e0') => [[11, 24], [16, 25.5], [21, 24]].slice(0, n).map(([x, y]) => `<path d="M${x} ${y}l-1.5 4.5" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`).join('');
const copos = '<g fill="#6fb6ea"><circle cx="11" cy="26.5" r="1.7"/><circle cx="16" cy="29" r="1.7"/><circle cx="21" cy="26.5" r="1.7"/></g>';
const D = {
  sol: SOL, nubesol: solChico + nube('#a9b4c0', 1), nube: nube('#97a3b0', -1),
  chubasco: solChico + nube('#a9b4c0', -3) + gotas(2), lluvia: nube('#8793a1', -4) + gotas(2), lluviafuerte: nube('#6b7786', -4) + gotas(3, '#1f6fd0'),
  nieve: nube('#a3afbc', -4) + copos, aguanieve: nube('#97a3b0', -4) + gotas(1) + '<g fill="#6fb6ea"><circle cx="16" cy="28" r="1.7"/><circle cx="21" cy="26" r="1.7"/></g>',
  tormenta: nube('#6b7786', -4) + '<path d="M17 19l-4.5 6h3.500l-1.5 5.5 5.5-7h-3.500l2-4.500z" fill="#f5b21a"/>',
  niebla: nube('#a9b4c0', -5) + '<path d="M7 23.500h18M9.5 27.500h14" stroke="#97a3b0" stroke-width="2.2" stroke-linecap="round"/>',
};
export const NOMBRES = { sol: 'Despejado', nubesol: 'Intervalos nubosos', nube: 'Cubierto', chubasco: 'Chubascos', lluvia: 'Lluvia', lluviafuerte: 'Lluvia fuerte', nieve: 'Nieve', aguanieve: 'Aguanieve', tormenta: 'Tormenta', niebla: 'Niebla' };
const svg = k => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">${D[k]}</svg>`;
export function icono(k, tam = 32) {
  const e = new DOMParser().parseFromString(svg(k), 'image/svg+xml').documentElement;
  e.setAttribute('width', tam); e.setAttribute('height', tam); e.setAttribute('role', 'img'); e.setAttribute('aria-label', NOMBRES[k]);
  return document.importNode(e, true);
}
export const imagenes = {};
export const cargaImagenes = () => Promise.all(Object.keys(D).map(k => new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = 'data:image/svg+xml,' + encodeURIComponent(svg(k)); imagenes[k] = i; })));
/** Código WMO → icono */
export function deCodigo(c) {
  if (c <= 1) return 'sol'; if (c === 2) return 'nubesol'; if (c === 3) return 'nube'; if (c <= 48) return 'niebla';
  if (c >= 95) return 'tormenta'; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'nieve'; if ([56, 57, 66, 67].includes(c)) return 'aguanieve';
  if ([65, 82].includes(c)) return 'lluviafuerte'; if (c === 80 || c === 81) return 'chubasco'; return 'lluvia';
}
/** Icono de consenso de un día a partir de la estadística de todos los modelos. */
export function deConsenso({ nubes, lluvia, prob, tmax, tmin }) {
  if ((prob ?? 0) >= 0.5 && lluvia >= 0.5) {
    if (tmax <= 1.5) return 'nieve'; if (tmax <= 3 && tmin <= 0) return 'aguanieve';
    return lluvia >= 15 ? 'lluviafuerte' : nubes < 65 ? 'chubasco' : 'lluvia';
  }
  return nubes < 25 ? 'sol' : nubes < 75 ? 'nubesol' : 'nube';
}
