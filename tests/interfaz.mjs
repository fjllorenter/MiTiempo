// Pruebas de la app en un navegador real (Playwright) contra el servidor simulado.
// Uso: PLAYWRIGHT=/ruta/con/node_modules node tests/interfaz.mjs [filtro]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { servidor, responde, AHORA } from './simulador.mjs';
const { chromium } = createRequire((process.env.PLAYWRIGHT ?? process.cwd()) + '/')('playwright');
const PT = 8300, U = `http://localhost:${PT}/`, s = await servidor(PT), b = await chromium.launch();
const OV = { n: 'Oviedo', lat: 43.3603, lon: -5.8448, pais: 'ES', sub: 'Asturias' }, casos = [];
const caso = (n, o, f) => casos.push([n, o, f]);
async function abre(o = {}) {
  const w = o.w ?? 390, op = o.op ?? {}, ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: w < 700, hasTouch: w < 700, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: o.sw ? 'allow' : 'block', geolocation: { latitude: 41.65, longitude: -4.72 }, permissions: ['geolocation'] });
  const p = await ctx.newPage(), err = [], pet = []; p.on('pageerror', e => err.push(e.message)); p.on('dialog', d => { err.push('diálogo'); d.dismiss(); });
  await p.clock.setFixedTime(AHORA);
  await ctx.route(u => u.hostname !== 'localhost' || u.pathname.endsWith('/datos/avisos.json'), r => { const u = r.request().url(); pet.push(u); if (u.includes('windy')) return r.fulfill({ body: 'windy' }); const x = responde(u, op); return x ? r.fulfill({ status: x.status, body: x.body, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' } }) : r.abort(); });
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
caso('Windy se carga solo en su pestaña', { tab: 'prevision' }, async ({ p, pet }) => { await listo(p); assert.ok(!pet.some(x => x.includes('windy'))); await tab(p, 'mapas'); await p.waitForSelector('iframe'); await p.selectOption('select >> nth=0', 'rain'); assert.match(await p.locator('iframe').getAttribute('src'), /overlay=rain.*lat=43\.360/); });
caso('unidades y tema', { tab: 'prevision' }, async ({ p, t }) => { await listo(p); await p.click('#b-ajustes'); await p.click('button:text-is("nudos")'); await p.click('button:text-is("Oscuro")'); assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'oscuro'); await p.click('dialog[open] [aria-label="Cerrar"]'); assert.match(await p.locator('.panel h3').nth(2).innerText(), /kt/); });
caso('funciona sin conexión tras la primera visita', { tab: 'prevision', sw: true }, async ({ p, op, ctx }) => { await listo(p); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(700); op.fallo = 'red'; await ctx.setOffline(true); await p.reload(); await listo(p); await tab(p, 'fiabilidad'); await p.waitForSelector('h2:text("Predictibilidad")'); });
for (const w of [320, 390, 768, 1280]) caso(`nada se desborda a ${w} px`, { tab: 'zona', w }, async ({ p }) => { for (const t of ['zona', 'prevision', 'modelos', 'fiabilidad', 'mapas', 'avisos']) { await tab(p, t); await p.waitForTimeout(500); const r = await p.evaluate(() => { const W = innerWidth; return [document.documentElement.scrollWidth - W, [...document.querySelectorAll('main h1,main h2,main button,main select,main canvas')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.right > W + 1 && !e.closest('.dias,.tabla,.chips'); }).map(e => e.className || e.textContent).slice(0, 3)]; }); assert.ok(r[0] <= 0 && !r[1].length, `${t}: ${JSON.stringify(r)}`); } });

let mal = 0; const sel = casos.filter(c => c[0].includes(process.argv[2] ?? '')), cola = [...sel];
await Promise.all(Array.from({ length: 5 }, async () => { for (let c; (c = cola.shift());) { let x; try { x = await abre(c[1]); x.p.setDefaultTimeout(12000); await c[2](x); assert.deepEqual(x.err, []); console.log('ok   ' + c[0]); } catch (e) { mal++; console.log('MAL  ' + c[0] + '\n     ' + e.message.split('\n').slice(0, 5).join('\n     ') + (x?.err.length ? '\n     ' + x.err.join() : '')); } await x?.ctx.close(); } }));
console.log(`${sel.length - mal} de ${sel.length} superadas`); await b.close(); s.close(); process.exit(mal ? 1 : 0);
