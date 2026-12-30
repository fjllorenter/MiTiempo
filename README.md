# MiTiempo

Previsión del tiempo que compara modelos: diez modelos meteorológicos, seis conjuntos, media, varianza, bandas de probabilidad y fiabilidad a 7 y 14 días. Funciona en el navegador y se instala en el móvil.

**App:** https://fjllorenter.github.io/MiTiempo/

## Qué muestra

- **Zona:** mapa del país o región que elijas, con la previsión de sus localidades. Cubre todo el mundo.
- **Previsión:** meteograma con cada modelo, su media y las bandas del 50 % y el 80 %. Temperatura, lluvia, viento, rachas, presión y nubosidad; opcionalmente, 850 y 500 hPa.
- **Modelos:** tabla diaria con media, varianza, desviación típica, percentiles y normal climática. Se descarga en CSV.
- **Fiabilidad:** predictibilidad por magnitud, origen de la incertidumbre, probabilidad de superar umbrales y escenarios.
- **Mapas:** mapa del tiempo propio con siete capas (viento, rachas, lluvia, temperatura, nubes, presión y CAPE), isobaras con altas y bajas, viento animado, línea de tiempo y siete modelos. Lee en el navegador solo los trozos que hacen falta de las mallas públicas de los modelos.
- **Avisos:** avisos de AEMET para España. En el resto del mundo aún no hay avisos.

La app explica el método en Fiabilidad → «Cómo se calcula». El código está en `js/estadistica.js` y `js/analisis.js`.

## Cómo está hecha

Archivos estáticos, sin dependencias ni compilación. Se sirve desde la raíz de `main` con GitHub Pages.

- `js/`: aplicación. `sw.js`: uso sin conexión. **Al publicar, cambia `VERSION` en `sw.js` y en `js/app.js`.**
- `.github/workflows/avisos.yml`: cada 30 minutos descarga los avisos y los deja en la rama `datos`. Usa el canal RSS de AEMET; si falla, AEMET OpenData con el secreto `AEMET_API_KEY`.
- `datos/geo/`: contornos y localidades, generados con `herramientas/geo.mjs`.

## Pruebas

```bash
node --test tests/estadistica.test.mjs
PLAYWRIGHT=/ruta/con/node_modules node tests/interfaz.mjs
```

`tests/datos/` guarda previsiones reales del 29-12-2026 en Madrid y Oviedo. En las pruebas, ICON, los miembros de los conjuntos y la climatología son simulados.

## Fuentes

- Modelos, conjuntos y ERA5: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Su plan gratuito es solo para uso no comercial.
- Avisos: © AEMET, [Agencia Estatal de Meteorología](https://www.aemet.es/).
- Mapas: mallas de los modelos en el [almacén público de Open-Meteo](https://github.com/open-meteo/open-data) (CC BY 4.0), leídas con su biblioteca [omfiles](https://github.com/open-meteo/typescript-omfiles) (MIT, copia en `js/lector/`).
- Contornos: [Natural Earth](https://www.naturalearthdata.com/). Localidades: [GeoNames](https://www.geonames.org/) (CC BY 4.0).

Datos orientativos. Ante una situación de riesgo, sigue a AEMET y a Protección Civil.
