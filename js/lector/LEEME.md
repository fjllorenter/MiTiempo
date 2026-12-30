Lector del formato OM de Open-Meteo, copiado de npm `@openmeteo/file-reader` y `@openmeteo/file-format-wasm`
0.1.0-alpha.1 (licencia MIT, en `LICENSE`; código en https://github.com/open-meteo/typescript-omfiles).

- `om_lector.js`: `dist/esm/index.browser.js`, con la ruta de importación del WebAssembly cambiada.
- `formato.js`: `browser.js`, con la ruta del archivo `.wasm` cambiada. `runtime.js` y `om_file_format.wasm`, sin cambios.
- `trabajador.js`: propio de MiTiempo. Lee las mallas fuera del hilo principal.
