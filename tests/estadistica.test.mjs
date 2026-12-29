import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/estadistica.js';
const cerca = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
// Generador normal con semilla
const azar = (s => () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296; })(7);
const normal = () => Math.sqrt(-2 * Math.log(azar())) * Math.cos(2 * Math.PI * azar());
const muestra = (n, m, s) => Array.from({ length: n }, () => m + s * normal());

test('media y varianza muestral ignoran huecos', () => {
  cerca(E.media([2, null, 4, NaN, 6]), 4);
  cerca(E.varianza([2, 4, 4, 4, 5, 5, 7, 9]), 32 / 7);
  assert.equal(E.varianza([5]), null);
  assert.equal(E.media([]), null);
  cerca(E.varianza([1e6 + 1, 1e6 + 2, 1e6 + 3]), 1);
});
test('resumen con pares e impares y vacío', () => {
  const r = E.resumen([3, 1, null, 2]);
  assert.deepEqual([r.n, r.min, r.max, r.mediana], [3, 1, 3, 2]);
  assert.equal(E.resumen([1, 2, 3, 4]).mediana, 2.5);
  assert.equal(E.resumen([null]).n, 0);
});
test('la dirección media cruza bien el norte', () => {
  const r = E.mediaDireccion([350, 10]);
  assert.ok(r.grados < 1e-6 || r.grados > 360 - 1e-6);
  cerca(E.mediaDireccion([0, 180]).r, 0, 1e-9);
});
test('cuantiles ponderados: el peso cuenta, no el número de datos', () => {
  assert.deepEqual(E.cuantiles([[1, 1], [2, 1], [3, 1]], [0.5]), [2]);
  const q = E.cuantiles([...Array(100).fill([0, 1 / 100]), ...Array(10).fill([10, 1 / 10])], [0.25, 0.75]);
  assert.deepEqual(q, [0, 10]);
});
test('ley de la varianza total', () => {
  const s = [muestra(4000, 10, 2), muestra(4000, 14, 2), muestra(4000, 12, 2), muestra(4000, 12, 2)];
  const c = E.combina(s);
  cerca(c.media, 12, 0.1); cerca(c.W, 4, 0.15); cerca(c.B, (8 / 3) * 1.25, 0.25); cerca(c.varianza, c.W + c.B);
});
test('las bandas se ensanchan con menos sistemas y con más desacuerdo', () => {
  const a = muestra(50, 9, 1), b = muestra(50, 11, 1), ancho = c => c.q[5] - c.q[1];
  assert.ok(ancho(E.combina([a, b])) > ancho(E.combina([a, b, a, b, a, b])));
  const b2 = b.map(x => x + 6);
  assert.ok(ancho(E.combina([a, b2, a, b2])) > ancho(E.combina([a, b, a, b])));
});
test('cobertura: la banda del 80 % contiene la verdad cerca del 80 % de las veces', () => {
  for (const [K, min, max] of [[6, .76, .93], [4, .76, .95]]) {
    let d = 0; const N = 3000;
    for (let i = 0; i < N; i++) {
      // Cada sistema tiene un sesgo propio; la verdad comparte la misma distribución.
      const c = E.combina(Array.from({ length: K }, () => { const b = 1.2 * normal(); return muestra(30, b, 1.5); }));
      const v = 1.2 * normal() + 1.5 * normal();
      if (v >= c.q[1] && v <= c.q[5]) d++;
    }
    assert.ok(d / N >= min && d / N <= max, `K=${K}: ${d / N}`);
  }
});
test('cobertura del método sin conjuntos', () => {
  let d = 0; const N = 6000;
  for (let i = 0; i < N; i++) { const c = E.combinaModelos(muestra(5, 0, 2)), v = 2 * normal(); if (v >= c.q[1] && v <= c.q[5]) d++; }
  cerca(d / N, 0.8, 0.025);
  assert.equal(E.combinaModelos([1, 2]), null);
});
test('las bandas respetan los límites físicos', () => {
  const c = E.combina([[0, 0, 0, 1, 5, 9], [0, 0, 2, 3, 0, 0]], [0]);
  assert.ok(c.q.every(x => x >= 0)); assert.ok(c.q.every((x, i) => !i || x >= c.q[i - 1]));
  assert.ok(E.combina([[90, 95, 100, 100, 100], [60, 100, 100, 100, 100]], [0, 100]).q.at(-1) <= 100);
});
test('probabilidad con igual peso por sistema', () => cerca(E.probabilidad([[1, 1, 1, 1], [0, 0], [null]], x => x > 0.5), 0.5));
test('predictibilidad', () => {
  assert.equal(E.predictibilidad(0, 9), 1); assert.equal(E.predictibilidad(20, 9), 0); assert.equal(E.predictibilidad(1, 0), null);
});
test('agregación por días: la lluvia de las 00:00 es del día anterior', () => {
  const t = Array.from({ length: 49 }, (_, i) => i * 3600), dias = [{ ini: 0, fin: 86400 }, { ini: 86400, fin: 172800 }];
  const p = t.map(x => x === 86400 ? 5 : 0);
  assert.deepEqual(E.porDias(t, p, dias, 'suma'), [5, 0]);
  assert.deepEqual(E.porDias(t, t.map(x => x / 3600), dias, 'max'), [23, 47]);
  assert.deepEqual(E.porDias(t, t.map(x => x / 3600), dias, 'min'), [0, 24]);
  assert.deepEqual(E.porDias(t, t.map((x, i) => i < 30 ? 1 : null), dias, 'media'), [1, null]);
});
test('días de 23 y 25 horas', () => {
  const t = Array.from({ length: 49 }, (_, i) => i * 3600);
  assert.deepEqual(E.porDias(t, t.map(() => 1), [{ ini: 0, fin: 23 * 3600 }, { ini: 23 * 3600, fin: 48 * 3600 }], 'suma'), [23, 25]);
});
test('escenarios: separa dos grupos claros y no inventa ninguno en una nube única', () => {
  const fila = (m, s) => ({ sistema: 'x', peso: 1, campos: { t: muestra(8, m, s), h: muestra(8, m, s) } });
  const dos = E.escenarios([...Array.from({ length: 60 }, () => fila(0, 1)), ...Array.from({ length: 30 }, () => fila(4, 1))]);
  assert.equal(dos.k, 2); assert.deepEqual(dos.pesos.map(p => Math.round(p * 3)).sort(), [1, 2]);
  assert.equal(E.escenarios(Array.from({ length: 100 }, () => fila(0, 1))).k, 1);
});
test('orto y ocaso de Madrid el 29 de diciembre de 2026 (08:37 y 17:57)', () => {
  const s = E.sol(Date.UTC(2026, 11, 29, 12) / 1000, 40.4168, -3.7038);
  cerca(s.sale, Date.UTC(2026, 11, 29, 7, 37) / 1000, 150); cerca(s.pone, Date.UTC(2026, 11, 29, 16, 57) / 1000, 150);
  assert.ok(E.sol(Date.UTC(2026, 11, 21, 12) / 1000, 78, 15).noche); assert.ok(E.sol(Date.UTC(2026, 5, 21, 12) / 1000, 78, 15).dia);
  const nz = E.sol(Date.UTC(2026, 11, 29, 0) / 1000, -41.3, 174.8);
  assert.ok(nz.pone - nz.sale > 14.5 * 3600);
});
test('afina la máxima de una curva muestreada cada 3 horas', () => {
  const f = h => 10 + 5 * Math.cos((h - 14.5) / 24 * 2 * Math.PI), v = Array.from({ length: 17 }, (_, i) => f(i * 3));
  const m = Math.max(...E.afinaExtremos(v, 'max').slice(0, 8)); assert.ok(m > Math.max(...v.slice(0, 8)) && Math.abs(m - 15) < 0.03);
  assert.deepEqual(E.afinaExtremos([1, null, 3, 2], 'max'), [1, null, 3, 2]);
});
