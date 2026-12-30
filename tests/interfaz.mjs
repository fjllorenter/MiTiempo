// Pruebas de la app en un navegador real (Playwright) contra el servidor simulado.
// Uso: PLAYWRIGHT=/ruta/con/node_modules node tests/interfaz.mjs [filtro]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { servidor, responde, AHORA } from './simulador.mjs';
const { chromium } = createRequire((process.env.PLAYWRIGHT ?? process.cwd()) + '/')('playwright');
const PT = 8300, U = `http://localhost:${PT}/`, s = await servidor(PT), b = await chromium.launch();
const OV = { n: 'Oviedo', lat: 43.3603, lon: -5.8448, pais: 'ES', sub: 'Asturias' }, casos = [];
const caso = (n, o, f) => casos.push([n, o, f]);
// Mapas: pasada y mallas simuladas. La temperatura vale lo que la latitud y el viento sopla del oeste a 10 m/s.
const PASADA = JSON.stringify({ reference_time: new Date(Math.floor(AHORA / 432e5) * 432e5).toISOString(), valid_times: Array.from({ length: 49 }, (_, i) => new Date(Math.floor(AHORA / 432e5) * 432e5 + i * 108e5).toISOString()) });
const LECTOR = `self.onmessage = ({ data: q }) => { const nx = q.x1 - q.x0, r = new Float32Array(nx * (q.y1 - q.y0)); for (let y = q.y0; y < q.y1; y++) for (let x = 0; x < nx; x++) r[(y - q.y0) * nx + x] = { temperature_2m: y * .25 - 90, wind_u_component_10m: 10, wind_speed_10m: 10, wind_direction_10m: 270, wind_gusts_10m: 20, precipitation: 6, pressure_msl: 1013 + 12 * Math.sin(y / 14) * Math.cos((x + q.x0) / 20), cloud_cover: 60, cape: 900 }[q.v] ?? 0; postMessage({ id: q.id, r }, [r.buffer]); };`;
async function abre(o = {}) {
  const w = o.w ?? 390, op = o.op ?? {}, ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 700, hasTouch: w < 700, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: o.sw ? 'allow' : 'block', geolocation: { latitude: 41.65, longitude: -4.72 }, permissions: ['geolocation'] });
  const p = await ctx.newPage(), err = [], pet = []; p.on('pageerror', e => err.push(e.message)); p.on('dialog', d => { err.push('diálogo'); d.dismiss(); });
  await p.clock.setFixedTime(AHORA);
  await ctx.route(u => u.hostname !== 'localhost' || u.pathname.endsWith('/datos/avisos.json'), r => { const u = r.request().url(); pet.push(u); if (u.includes('/data_spatial/')) return op.mapa === 'red' ? r.abort() : r.fulfill({ body: PASADA, headers: { 'access-control-allow-origin': '*' } }); const x = responde(u, op); return x ? r.fulfill({ status: x.status, body: x.body, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } }) : r.abort(); });
  await ctx.route('**/js/lector/trabajador.js', r => { pet.push(r.request().url()); return r.fulfill({ contentType: 'text/javascript', body: LECTOR }); });
  const st = o.st === undefined ? { pais: 'ES', lugar: OV } : o.st; if (st !== null) await p.addInitScript(x => { if (!sessionStorage.p) { sessionStorage.p = 1; localStorage.setItem('mitiempo', x); } }, typeof st === 'string' ? st : JSON.stringify(st));
  await p.goto(U + (o.q ?? '') + (o.tab ? '#' + o.tab : '')); return { p, ctx, err, pet, op, t: x => p.locator(x).first().innerText() };
}
const listo = p => p.waitForFunction(() => /212 miembros/.test(document.body.innerText), null, { timeout: 15000 });
const tab = async (p, t) => { await p.click(`.nav a[href="#${t}"]`); };

caso('primera visita: elegir país en el mapa y región, y recordarlos', { st: null }, async ({ p }) => {
  await p.waitForSelector('text=¿Qué zona quieres seguir?'); const m = await p.locator('#z-mapa canvas').boundingBox(); await p.waitForTimeout(400);
  const e = m.width * .95 / 350 , k = Math.cos(12 * Math.PI / 180), esc = Math.min(m.width / (350 * k), m.height / 136) * .95, x = m.x + (m.width - 350 * k * esc) / 2 + (-4 + 170) * k * esc, y = m.y + (m.height - 136 * esc) / 2 + (80 - 40) * esc;
  await p.touchscreen.tap(x, y); await p.waitForSelector('h1:text-is("España")'); await p.waitForSelector('.ciudades li');
  await p.selectOption('select[aria-label="Región"]', 'g:Galicia'); await p.waitForSelector('h1:text-is("Galicia")'); await p.waitForSelector('.ciudades li');
  assert.match(await p.locator('.ciudades').innerText(), /Santiago|Coruña|Vigo/); await p.reload(); await p.waitForSelector('h1:text-is("Galicia")');
  await p.locator('.ciudades button').first().click(); await listo(p); assert.match(p.url(), /#prevision/);
});
caso('la media y la varianza en pantalla coinciden con un cálculo independiente', { tab: 'modelos', w: 1280 }, async ({ p, pet }) => {
  await p.waitForSelector('#m-tab'); const u = pet.find(x => x.includes('hourly=') && x.includes('api.open')), j = JSON.parse(responde(u).body), ms = new URL(u).searchParams.get('models').split(',');
  for (const [d, o] of [[1, 24], [4, 96]]) {
    const v = ms.map(m => j.hourly['temperature_2m_' + m].slice(o, o + 24)).filter(x => x.filter(y => y !== null).length >= 20).map(x => Math.max(...x.filter(y => y !== null))), me = v.reduce((a, c) => a + c) / v.length, va = v.reduce((a, c) => a + (c - me) ** 2, 0) / (v.length - 1);
    const cel = async t => parseFloat((await p.locator('#m-tab tr', { has: p.locator(`th:text-is("${t}")`) }).locator('td').nth(d).innerText()).replace(',', '.').replace('−', '-'));
    assert.ok(Math.abs(await cel('Media') - me) <= .051, `media día ${d}`); assert.ok(Math.abs(await cel('Varianza') - va) <= .051, `varianza día ${d}`); assert.equal(await cel('N.º de modelos'), v.length);
  }
});
caso('meteograma: días, 14 días, resaltar, teclado y quitar modelos', { tab: 'prevision' }, async ({ p, t }) => {
  await listo(p); assert.equal(await p.locator('#p-dias .d').count(), 7); await p.click('button:text-is("14 días")'); assert.equal(await p.locator('#p-dias .d').count(), 14);
  await p.locator('#p-dias .d').nth(2).click(); await p.waitForSelector('h2:text("Jueves, 31")'); await p.click('button:text-is("Cerrar")');
  const a = await t('.lectura'); await p.focus('.meteo'); for (let i = 0; i < 8; i++) await p.keyboard.press('ArrowRight'); await p.waitForTimeout(150); assert.notEqual(await t('.lectura'), a); assert.ok(await p.isVisible('.globo'));
  await p.click('.chip:has-text("GFS")'); assert.equal(await p.locator('.chip[aria-pressed=true]').count(), 1);
  await p.click('#sel-mod summary'); await p.locator('#sel-mod input').nth(3).uncheck(); await p.waitForSelector('text=Modelos incluidos: 9 de 10'); assert.match(await t('.lectura'), /Modelos 9/);
  for (let i = 0; i < 10; i++) if (await p.locator('#sel-mod input:checked').count()) await p.locator('#sel-mod input:checked').first().click(); await p.waitForSelector('text=Has quitado todos los modelos'); await p.click('text=Recuperarlos'); await p.waitForSelector('text=Modelos incluidos: 10 de 10');
});
caso('vista de conjuntos y tocar el gráfico', { tab: 'prevision' }, async ({ p, t }) => {
  await listo(p); await p.click('button:text-is("Conjuntos")'); assert.match(await t('.lectura'), /Mediana/); const c = p.locator('.panel canvas').first(); await c.scrollIntoViewIfNeeded(); const q = await c.boundingBox();
  await p.touchscreen.tap(q.x + q.width * .7, q.y + 60); await p.waitForTimeout(150); assert.match(await t('.globo'), /IFS-ENS/); const g = await p.locator('.globo').boundingBox(); assert.ok(g.x >= 0 && g.x + g.width <= 390);
});
caso('buscar un lugar; los textos externos no se ejecutan', { tab: 'prevision' }, async ({ p }) => {
  await p.click('#b-buscar'); await p.fill('dialog input', 'Ovi'); await p.waitForSelector('.lista button:has-text("<img")'); assert.equal(await p.locator('dialog img').count(), 0); await p.locator('.lista button').nth(1).click();
  await p.waitForSelector('h1:has-text("<img")'); await tab(p, 'avisos'); await p.waitForSelector('h1:text("Avisos")');
});
caso('coordenadas y ubicación del móvil', { tab: 'prevision' }, async ({ p }) => {
  await p.click('#b-buscar'); await p.fill('dialog input', '40.42, -3.70'); await p.locator('.lista button:has-text("Madrid")').first().click(); await p.waitForSelector('h1:text-is("Madrid")');
  await p.click('#b-buscar'); await p.click('text=Usar mi ubicación'); await p.waitForSelector('h1:text("Valladolid")'); await p.waitForSelector('.tira.amarillo'); assert.match(await p.locator('.tira').innerText(), /nieblas/);
});
caso('sin conjuntos: bandas a partir de los modelos', { tab: 'prevision', op: { fallo: 'ens' } }, async ({ p }) => { await p.waitForSelector('text=No se han podido cargar los conjuntos'); assert.match(await p.locator('#p-ctl').innerText(), /entre modelos/); await tab(p, 'fiabilidad'); await p.waitForSelector('h2:text("Predictibilidad")'); });
caso('falta un conjunto: se avisa y se sigue', { tab: 'prevision', op: { sinEns: ['cmc_gem_geps'] } }, async ({ p }) => { await p.waitForSelector('text=No disponibles ahora: GEPS'); assert.match(await p.locator('#p-ctl').innerText(), /191 miembros/); });
caso('límite de consultas agotado, sin datos guardados', { tab: 'prevision', op: { fallo: 'limite' } }, async ({ p, op }) => { await p.waitForSelector('text=límite gratuito de consultas'); op.fallo = null; await p.click('text=Reintentar'); await listo(p); });
caso('límite agotado con datos guardados: los muestra y lo dice', { tab: 'prevision' }, async ({ p, op }) => { await listo(p); op.fallo = 'limite'; await p.click('[aria-label="Actualizar"]'); await p.waitForSelector('text=ves los últimos datos guardados'); assert.equal(await p.locator('#p-dias .d').count(), 7); });
caso('un modelo retirado no tumba el resto', { tab: 'prevision', op: { fallo: 'api' } }, async ({ p }) => { await listo(p); await p.waitForSelector('text=Modelos incluidos: 9 de 9'); });
caso('los avisos fallan: no se afirma que no haya', { tab: 'avisos', op: { fallo: 'avisos' } }, async ({ p }) => { await p.waitForSelector('text=Eso no significa que no los haya'); });
caso('avisos en España y fuera', { tab: 'avisos' }, async ({ p }) => { await p.waitForSelector('.av'); await p.click('.seg button:nth-child(3)'); await p.waitForSelector('.av.naranja'); assert.match(await p.locator('.av').first().innerText(), /Mar combinada/); });
caso('fuera de España: sin avisos disponibles', { tab: 'avisos', st: { pais: 'FR', lugar: { n: 'París', lat: 48.85, lon: 2.35, pais: 'FR', sub: '' } } }, async ({ p }) => { await p.waitForSelector('text=Sin avisos disponibles'); });
caso('enlace compartido', { q: '?lat=43.36&lon=-5.84&n=Mi%20casa&p=ES', st: null }, async ({ p }) => { await p.waitForSelector('h1:text-is("Mi casa")'); assert.ok(!p.url().includes('lat=')); });
for (const [i, st] of ['null', '[]', '{mal', '{"lugar":{"n":"x"},"pais":"../x","ocultos":7,"favoritos":3}', '{"pais":"ZZ","region":"g:Nada"}'].entries()) caso(`datos guardados dañados ${i + 1}`, { st }, async ({ p }) => { await p.waitForSelector('#z-cab h1'); await tab(p, 'prevision'); await p.waitForSelector('text=Elige un lugar'); await p.click('text=Buscar un lugar >> nth=1'); });
caso('CSV con todos los modelos', { tab: 'modelos', w: 1280 }, async ({ p }) => { await p.waitForSelector('#m-tab'); const [d] = await Promise.all([p.waitForEvent('download'), p.click('text=Descargar datos')]); const { readFileSync } = await import('node:fs'); const L = readFileSync(await d.path(), 'utf8').split('\r\n'); assert.equal(d.suggestedFilename(), 'mitiempo-oviedo-2026-12-29.csv'); assert.ok(L.length > 2000); assert.equal(L[1].split(';').length, L[0].split(';').length); assert.match(L[1], /^2026-12-29 00:00;Temperatura;°C;\d+,\d/); });
caso('sin bucles: las peticiones se detienen', { tab: 'prevision' }, async ({ p, pet }) => { await listo(p); await p.waitForTimeout(800); const n = pet.length; for (const t of ['modelos', 'fiabilidad', 'prevision']) await tab(p, t); await p.waitForTimeout(2500); assert.equal(pet.length, n); assert.ok(n <= 30, `${n} peticiones`); });
caso('cambio rápido de lugar: manda el último', { tab: 'zona' }, async ({ p }) => { await p.waitForSelector('.ciudades li'); await p.locator('.ciudades button').nth(0).click(); await tab(p, 'zona'); await p.waitForSelector('.ciudades li'); const n = await p.locator('.ciudades li span').nth(3).evaluate(e => e.firstChild.textContent); await p.locator('.ciudades button').nth(3).click(); await listo(p); assert.equal(await p.locator('h1').innerText(), n); });
const enMapa = (p, e = 'listo') => p.waitForSelector(`.clima[data-e=${e}]`), latDe = t => +t.match(/([\d,]+)° N/)[1].replace(',', '.');
caso('mapas: solo se cargan en su pestaña; capas, unidades y valor al tocar', { tab: 'prevision' }, async ({ p, pet, t }) => {
  await listo(p); assert.ok(!pet.some(x => /data_spatial|lector/.test(x))); await tab(p, 'mapas'); await enMapa(p); assert.ok(pet.some(x => x.includes('ecmwf_ifs025/latest.json')));
  await p.click('.chip[data-c=temp]'); await p.waitForSelector('.clima[data-capa=temp][data-e=listo]'); assert.match(await t('.ley'), /°C/); const c = await p.locator('.clima').boundingBox(); await p.touchscreen.tap(c.x + 90, c.y + 160); await p.waitForSelector('.mfic:visible');
  const f = await t('.mfic'); assert.ok(Math.abs(+f.match(/Temperatura: (\d+)°C/)[1] - latDe(f)) <= .6, f); assert.match(f, /Viento 36 km\/h del O/);
  await p.click('.chip[data-c=lluvia]'); await p.waitForFunction(() => /Lluvia: 2,0 mm\/h/.test(document.querySelector('.mfic').innerText)); // 6 mm en 3 horas
  await p.click('.mfic button:text-is("Previsión")'); await listo(p); assert.match(p.url(), /#prevision/);
});
caso('mapas: arrastrar, acercar, teclado y antimeridiano', { tab: 'mapas', w: 1280, st: { pais: 'NZ', lugar: { n: 'Suva', lat: 18, lon: 179.5, pais: null, sub: '' } } }, async ({ p, t }) => {
  await enMapa(p); const c = await p.locator('.clima').boundingBox(), x = c.x + c.width / 2, y = c.y + 200, lee = async () => { await p.mouse.click(x, y); await p.waitForSelector('.mfic:visible'); return t('.mfic'); };
  const a = await lee(); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 300, y + 60, { steps: 6 }); await p.mouse.up(); await enMapa(p); await p.waitForTimeout(500); await enMapa(p); const d = await lee(); assert.ok(latDe(d) > latDe(a) + .1, `${a} → ${d}`); assert.match(d, /° O/); assert.match(d, /Viento: 36/);
  await p.locator('.clima canvas').first().focus(); for (const k of ['ArrowUp', '+', '-', 'Enter']) await p.keyboard.press(k); await p.click('[aria-label="Alejar"]'); await p.waitForTimeout(500); await enMapa(p);
});
caso('mapas: reproducir, pausar y elegir hora', { tab: 'mapas' }, async ({ p, t }) => {
  await enMapa(p); const h = await t('.mhora'); await p.click('[aria-label="Reproducir"]'); await p.waitForFunction(h => +document.querySelector('.mtiempo input').value >= 3, h); await p.click('[aria-label="Pausar"]'); await p.waitForTimeout(700); const v = await p.locator('.mtiempo input').inputValue(); await p.waitForTimeout(900); assert.equal(await p.locator('.mtiempo input').inputValue(), v); assert.notEqual(await t('.mhora'), h);
  await p.locator('.mtiempo input').fill('46'); await p.waitForSelector('[aria-label="Reproducir"]'); await p.click('[aria-label="Reproducir"]'); await p.waitForFunction(() => { const e = document.querySelector('.mtiempo input'); return e.value === e.max; }); await p.waitForSelector('[aria-label="Reproducir"]');
});
caso('mapas: modelo sin capa, fuera de zona y demasiado lejos', { tab: 'mapas', st: { mapaCapa: 'cape', mapaModelo: 'arome', lugar: { n: 'Lima', lat: -12, lon: -77, pais: 'PE', sub: '' } } }, async ({ p, t }) => {
  await enMapa(p, 'fuera'); assert.match(await t('.mest'), /AROME no cubre esta zona/); await p.selectOption('[aria-label="Modelo"]', 'aifs'); await enMapa(p); assert.ok(await p.locator('.chip[data-c=cape]').isDisabled()); assert.equal(await p.getAttribute('.chip[data-c=viento]', 'aria-pressed'), 'true');
  await p.selectOption('[aria-label="Modelo"]', 'ukmo'); await enMapa(p); for (let i = 0; i < 6; i++) await p.click('[aria-label="Alejar"]'); await enMapa(p, 'lejos'); assert.match(await t('.mest'), /Acerca el mapa/); await p.click('[aria-label="Reproducir"]'); assert.match(await t('.mest'), /Acerca el mapa/);
});
caso('mapas: sin red se avisa y se puede reintentar', { tab: 'mapas', op: { mapa: 'red' } }, async ({ p, op }) => { await enMapa(p, 'error'); op.mapa = null; await p.click('.mest button'); await enMapa(p); assert.ok(await p.isHidden('.mest')); });
caso('mapas: cambiar de tema y de unidad sin salir', { tab: 'mapas' }, async ({ p, t }) => { await enMapa(p); await p.click('#b-ajustes'); await p.click('button:text-is("nudos")'); await p.click('button:text-is("Oscuro")'); await p.click('dialog[open] [aria-label="Cerrar"]'); assert.match(await t('.ley'), /kt/); assert.ok(await p.isVisible('.clima')); });
caso('unidades y tema', { tab: 'prevision' }, async ({ p, t }) => { await listo(p); await p.click('#b-ajustes'); await p.click('button:text-is("nudos")'); await p.click('button:text-is("Oscuro")'); assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'oscuro'); await p.click('dialog[open] [aria-label="Cerrar"]'); assert.match(await p.locator('.panel h3').nth(2).innerText(), /kt/); });
caso('funciona sin conexión tras la primera visita', { tab: 'prevision', sw: true }, async ({ p, op, ctx }) => { await listo(p); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(700); op.fallo = 'red'; await ctx.setOffline(true); await p.reload(); await listo(p); await tab(p, 'fiabilidad'); await p.waitForSelector('h2:text("Predictibilidad")'); });
for (const w of [320, 390, 768, 1280]) caso(`nada se desborda a ${w} px`, { tab: 'zona', w }, async ({ p }) => { for (const t of ['zona', 'prevision', 'modelos', 'fiabilidad', 'mapas', 'avisos']) { await tab(p, t); await p.waitForTimeout(500); const r = await p.evaluate(() => { const W = innerWidth; return [document.documentElement.scrollWidth - W, [...document.querySelectorAll('main h1,main h2,main button,main select,main canvas')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.right > W + 1 && !e.closest('.dias,.tabla,.chips'); }).map(e => e.className || e.textContent).slice(0, 3)]; }); assert.ok(r[0] <= 0 && !r[1].length, `${t}: ${JSON.stringify(r)}`); } });

let mal = 0; const sel = casos.filter(c => c[0].includes(process.argv[2] ?? '')), cola = [...sel];
await Promise.all(Array.from({ length: 5 }, async () => { for (let c; (c = cola.shift());) { let x; try { x = await abre(c[1]); x.p.setDefaultTimeout(12000); await c[2](x); assert.deepEqual(x.err, []); console.log('ok   ' + c[0]); } catch (e) { mal++; console.log('MAL  ' + c[0] + '\n     ' + e.message.split('\n').slice(0, 5).join('\n     ') + (x?.err.length ? '\n     ' + x.err.join() : '')); } await x?.ctx.close(); } }));
console.log(`${sel.length - mal} de ${sel.length} superadas`); await b.close(); s.close(); process.exit(mal ? 1 : 0);
