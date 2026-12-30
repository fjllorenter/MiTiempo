// Cambia VERSION en cada publicación: así los móviles descartan los archivos antiguos.
const VERSION = 'mitiempo-1.1.0';
const BASE = ['./', 'index.html', 'css/estilo.css', 'manifest.webmanifest', 'icons/icono.svg', 'icons/icono-192.png', 'datos/geo/mundo.json',
  ...['app', 'analisis', 'datos', 'estadistica', 'iconos', 'mapa', 'meteograma', 'modelos', 'tema', 'util', 'clima', 'mallas', 'vistamapas', 'lector/trabajador', 'lector/om_lector', 'lector/formato', 'lector/runtime'].map(x => `js/${x}.js`), 'js/lector/om_file_format.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('mitiempo-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/avisos.json')) return; // los datos los gestiona la app
  const geo = u.pathname.includes('/datos/geo/');
  e.respondWith((async () => {
    const c = await caches.open(VERSION), g = await c.match(e.request, { ignoreSearch: true });
    if (geo && g) return g;
    try {
      // Primero la red, para tener siempre la última versión; con red muy lenta se usa la copia guardada.
      const red = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
      if (!g) return await red;
      return await Promise.race([red, new Promise(r => setTimeout(() => r(g), 3000))]);
    } catch (err) {
      if (g) return g;
      if (e.request.mode === 'navigate') { const i = await c.match('index.html'); if (i) return i; }
      throw err;
    }
  })());
});
