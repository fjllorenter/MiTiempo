// Genera los mapas y listados de localidades de datos/geo a partir de Natural Earth (dominio público)
// y GeoNames (CC BY 4.0, paquete npm all-the-cities).
// Uso: node herramientas/geo.mjs <carpeta con c50.json, a1.json y node_modules>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const src = path.resolve(process.argv[2]);
const req = createRequire(src + '/');
const mapshaper = req('mapshaper'), cities = req('all-the-cities');
const OUT = new URL('../datos/geo/', import.meta.url).pathname;
fs.mkdirSync(OUT + 'paises', { recursive: true });
const run = async (cmd, input) => JSON.parse((await mapshaper.applyCommands(cmd, input))['o.json']);
const iso = p => { const c = p.ISO_A2_EH; return c && c !== '-99' ? c : p.ADM0_A3; };

// --- Mundo
const c50 = JSON.parse(fs.readFileSync(src + '/c50.json'));
c50.features = c50.features.filter(f => f.properties.ADM0_A3 !== 'ATA');
const nombres = {}, a3 = {};
for (const f of c50.features) {
  const p = f.properties, id = iso(p);
  a3[p.ADM0_A3] = id; nombres[id] = p.NAME_ES || p.NAME;
  f.properties = { id };
}
const mundo = await run('-i m.json -simplify 12% weighted keep-shapes -clean -o o.json format=geojson precision=0.05', { 'm.json': c50 });

// --- Primer nivel administrativo
const a1 = JSON.parse(fs.readFileSync(src + '/a1.json'));
const porPais = {};
const agrupar = new Set(['ES', 'IT', 'FR', 'GB']);
const ccaa = { 'Foral de Navarra': 'Comunidad Foral de Navarra', Valenciana: 'Comunitat Valenciana', 'Canary Is.': 'Canarias',
  'Islas Baleares': 'Illes Balears', Asturias: 'Principado de Asturias', Murcia: 'Región de Murcia', Madrid: 'Comunidad de Madrid' };
for (const f of a1.features) {
  const p = f.properties; if (!f.geometry) continue;
  const id = p.iso_a2 && p.iso_a2 !== '-99' && p.iso_a2 !== '-1' ? p.iso_a2 : (a3[p.adm0_a3] ?? p.adm0_a3);
  const n = p.name_es || p.name; if (!n) continue;
  let g = agrupar.has(id) ? p.region : null;
  if (id === 'ES') g = ccaa[g] ?? g;
  f.properties = { n, g };
  (porPais[id] ??= []).push(f);
}
const ciudades = {};
for (const c of cities) {
  const min = c.country === 'ES' ? 1500 : 5000;
  const capital = c.featureCode === 'PPLC' || c.featureCode === 'PPLA';
  if ((c.population < min && !capital) || c.featureCode === 'PPLX') continue;
  (ciudades[c.country] ??= []).push([c.name, +c.loc.coordinates[1].toFixed(3), +c.loc.coordinates[0].toFixed(3), c.population, capital ? 1 : /^PPLA/.test(c.featureCode) ? 2 : 0]);
}
const indice = [];
const ids = new Set([...Object.keys(nombres), ...Object.keys(porPais)]);
let total = 0;
for (const id of ids) {
  if (!nombres[id]) continue;
  let adm = null;
  const fs1 = porPais[id];
  if (fs1) {
    const pts = JSON.stringify(fs1).length / 40;
    const pct = Math.max(1.5, Math.min(100, 100 * 2600 / pts));
    adm = await run(`-i m.json -simplify ${pct}% weighted keep-shapes -clean -o o.json format=geojson precision=0.005`, { 'm.json': { type: 'FeatureCollection', features: fs1 } });
  } else {
    const f = mundo.features.find(f => f.properties.id === id);
    if (f) adm = { type: 'FeatureCollection', features: [{ ...f, properties: { n: nombres[id] } }] };
  }
  if (!adm) continue;
  const cs = (ciudades[id] ?? []).sort((a, b) => b[3] - a[3]);
  const txt = JSON.stringify({ id, n: nombres[id], adm: adm.features.filter(f => f.geometry).map(f => ({ n: f.properties.n, ...(f.properties.g && { g: f.properties.g }), t: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates })), c: cs });
  total += txt.length; fs.writeFileSync(`${OUT}paises/${id}.json`, txt);
  indice.push([id, nombres[id]]);
}
indice.sort((a, b) => a[1].localeCompare(b[1], 'es'));
const w = JSON.stringify({ paises: indice, f: mundo.features.filter(f => f.geometry).map(f => ({ id: f.properties.id, t: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates })) });
fs.writeFileSync(OUT + 'mundo.json', w);
console.log('mundo', w.length, 'países', indice.length, 'total', total);
