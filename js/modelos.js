// Catálogo de modelos, conjuntos y magnitudes.
// Cada centro tiene un color fijo; los modelos de inteligencia artificial van con trazo discontinuo.
export const CENTROS = {
  ecmwf: { n: 'ECMWF', pais: 'Europa', c: 1 }, dwd: { n: 'DWD', pais: 'Alemania', c: 2 }, ncep: { n: 'NOAA', pais: 'EE. UU.', c: 3 },
  mf: { n: 'Météo-France', pais: 'Francia', c: 4 }, ukmo: { n: 'Met Office', pais: 'Reino Unido', c: 5 }, cmc: { n: 'ECCC', pais: 'Canadá', c: 6 },
  jma: { n: 'JMA', pais: 'Japón', c: 7 }, cma: { n: 'CMA', pais: 'China', c: 8 },
};
/** id: nombre en la API; meta: carpeta con la hora de la última pasada */
export const MODELOS = [
  { id: 'ecmwf_ifs', n: 'IFS', centro: 'ecmwf', det: '9 km · 15 días', meta: 'ecmwf_ifs' },
  { id: 'ecmwf_aifs025_single', n: 'AIFS', centro: 'ecmwf', ia: true, det: 'IA · 25 km · 15 días', meta: 'ecmwf_aifs025_single' },
  { id: 'dwd_icon_seamless', n: 'ICON', centro: 'dwd', det: '2–13 km · 7,5 días', meta: 'dwd_icon_global_native' },
  { id: 'ncep_gfs_seamless', n: 'GFS', centro: 'ncep', det: '3–25 km · 16 días', meta: 'ncep_gfs013' },
  { id: 'ncep_aigfs025', n: 'AIGFS', centro: 'ncep', ia: true, det: 'IA · 25 km · 16 días', meta: 'ncep_aigfs025' },
  { id: 'meteofrance_seamless', n: 'ARPEGE', centro: 'mf', det: 'ARPEGE/AROME · 1–25 km · 4 días', meta: 'meteofrance_arpege_world025' },
  { id: 'ukmo_seamless', n: 'UKMO', centro: 'ukmo', det: '2–10 km · 7 días', meta: 'ukmo_global_deterministic_10km' },
  { id: 'cmc_gem_seamless', n: 'GEM', centro: 'cmc', det: '2,5–15 km · 10 días', meta: 'cmc_gem_gdps_15km' },
  { id: 'jma_seamless', n: 'GSM', centro: 'jma', det: '5–55 km · 11 días', meta: 'jma_gsm' },
  { id: 'cma_grapes_global', n: 'GRAPES', centro: 'cma', det: '15 km · 10 días', meta: 'cma_grapes_global' },
];
export const CONJUNTOS = [
  { id: 'ecmwf_ifs025_ensemble', n: 'IFS-ENS', centro: 'ecmwf', miembros: 51 },
  { id: 'ecmwf_aifs025_ensemble', n: 'AIFS-ENS', centro: 'ecmwf', ia: true, miembros: 51 },
  { id: 'dwd_icon_seamless_eps', n: 'ICON-EPS', centro: 'dwd', miembros: 40 },
  { id: 'ncep_gefs_seamless', n: 'GEFS', centro: 'ncep', miembros: 31 },
  { id: 'ukmo_global_ensemble_20km', n: 'MOGREPS-G', centro: 'ukmo', miembros: 18 },
  { id: 'cmc_gem_geps', n: 'GEPS', centro: 'cmc', miembros: 21 },
];
/** ref: desviación típica diaria de referencia si no hay climatología. dia: forma de resumir un día. */
export const MAGNITUDES = [
  { id: 'temperature_2m', n: 'Temperatura', c: 'T', u: '°C', d: 1, dia: 'media', ref: 3.5, lim: [], minimo: 6, alto: 210 },
  { id: 'precipitation', n: 'Precipitación', c: 'Lluvia', u: 'mm', d: 1, dia: 'suma', ref: 0.8, lim: [0], log: true, minimo: 2, alto: 170 },
  { id: 'wind_speed_10m', n: 'Viento medio a 10 m', c: 'Viento', u: 'km/h', d: 0, dia: 'media', ref: 7, lim: [0], minimo: 20, alto: 165, viento: true },
  { id: 'wind_gusts_10m', n: 'Rachas', c: 'Rachas', u: 'km/h', d: 0, dia: 'max', ref: 13, lim: [0], minimo: 40, alto: 150, viento: true },
  { id: 'pressure_msl', n: 'Presión al nivel del mar', c: 'Presión', u: 'hPa', d: 0, dia: 'media', ref: 8, lim: [], minimo: 16, alto: 165 },
  { id: 'cloud_cover', n: 'Nubosidad', c: 'Nubes', u: '%', d: 0, dia: 'media', ref: 28, lim: [0, 100], fijo: [0, 100], alto: 170 },
];
export const ALTURA = [
  { id: 'temperature_850hPa', n: 'Temperatura a 850 hPa (~1.500 m)', c: 'T850', u: '°C', d: 1, lim: [], minimo: 8, alto: 165, altura: true },
  { id: 'geopotential_height_500hPa', n: 'Geopotencial a 500 hPa (~5.500 m)', c: 'Z500', u: 'm', d: 0, lim: [], minimo: 200, alto: 165, altura: true },
];
export const DIRECCION = 'wind_direction_10m';
export const MAG = Object.fromEntries([...MAGNITUDES, ...ALTURA].map(m => [m.id, m]));
