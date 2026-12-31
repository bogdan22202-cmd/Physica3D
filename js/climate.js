// Температура в точке острова: воздух, вода и глубина. Числа без картинки, проверяется в node.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const LAPSE = 0.03; // на сколько градусов холоднее с каждым метром вверх. В природе 0.0065, но горы на острове маленькие
export const daySun = (hour) => Math.sin((hour - 8) / 24 * 2 * Math.PI); // теплее всего в 14 часов
// air: средний воздух сезона у моря. sea: 0..1 сколько моря вокруг (сглаживает день и ночь), hollow: на сколько метров место ниже округи (ночью туда стекает холод), shade: лес
export function airAt({ air, hour, y = 0, winter = false, rain = 0, sea = 0, hollow = 0, shade = 0 }) {
  const sun = daySun(hour), swing = (winter ? 4 : 6) * (1 - 0.55 * sea), night = step(0.1, -0.7, sun);
  return air + swing * sun * (sun > 0 ? (1 - 0.45 * rain) * (1 - 0.35 * shade) : 1 - 0.3 * shade) + (winter ? 1.5 : 0) * sea - Math.max(0, y) * LAPSE - 3 * rain - Math.min(4, Math.max(0, hollow) * 0.12) * night * (1 - rain);
}
// Вода: у поверхности идёт за сезоном, глубже всё ближе к четырём градусам. Подо льдом пресная вода у поверхности 0
export function waterAt({ air, depth = 0, sea = false, ice = false, warm = 0 }) {
  const top = sea ? clamp(6 + 0.62 * air, 1, 24) : ice ? 0.2 : clamp(2 + 0.8 * air, 0.5, 26), deep = sea ? 5 : 4;
  return deep + (top - deep) * Math.exp(-Math.max(0, depth) / (sea ? 22 : 7)) + warm;
}
// Под землёй: глубже трёх метров держится среднегодовое тепло этого места, дальше в глубину чуть теплее
export const caveAir = (y, depth) => 10 - Math.max(0, y) * LAPSE * 0.6 + Math.max(0, depth) * 0.03;
export const degrees = (t) => { const r = Math.round(t); return (r < 0 ? '−' : r > 0 ? '+' : '') + Math.abs(r) + '°'; };
