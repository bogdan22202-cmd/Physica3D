// Сель: где размок склон, откуда сорвётся грязь и когда. Числа без картинки.
// Саму грязь ведёт видеокарта: проход MELT в sim.js разжижает грунт, дальше он течёт по законам воды.
import { WORLD } from './island.js';
import { slope, route } from './avalanche.js';
export const M = 48, BIN = WORLD / M;      // карта сырости: клетка 112 м
export const SOAK = 150, DRY = 420;        // секунд ливня до полного размокания и секунд до просушки
export const RIPE = 0.8;                   // с такой сырости склон может сорваться
export const POUR = 11, LIVE = 75;         // сколько секунд склон разжижается и сколько следим за потоком
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), bin = (x) => clamp(Math.floor((x + WORLD / 2) / BIN), 0, M - 1);
export class Soak {
  constructor(old) { this.v = new Float32Array(M * M); if (old?.length === M * M) for (let i = 0; i < M * M; i++) this.v[i] = old[i] / 255; this.t = 0; }
  // rain(x, z): сколько льёт в точке, 0..1. melt: талая вода мочит всё сразу, но слабее
  update(dt, rain, melt = 0) {
    if (!(dt > 0) || (this.t += dt) < 2) return; const t = this.t; this.t = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * M + i, r = Math.max(rain((i + 0.5) * BIN - WORLD / 2, (j + 0.5) * BIN - WORLD / 2), melt * 0.6); this.v[k] = clamp(this.v[k] + (r > 0.05 ? r * t / SOAK : -t / DRY), 0, 1); }
  }
  at(x, z) { return this.v[bin(z) * M + bin(x)]; }
  // После схода склон пуст: второй раз подряд здесь не сорвётся
  spend(x, z) { const a = bin(x), b = bin(z); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const u = a + i, w = b + j; if (u >= 0 && w >= 0 && u < M && w < M) this.v[w * M + u] *= 0.25; } }
  save() { return Uint8Array.from(this.v, (x) => Math.round(x * 255)); }
}
// Склон для селя. ground(x,z) высота, soil(x,z) рыхлый слой в метрах, wet(x,z) сырость (без неё подойдёт любой)
export function pickMud(ground, soil, near, { rockfall = false, wet = null, rand = Math.random, from = 60, to = 460 } = {}) {
  let best = null;
  for (let i = 0; i < 320; i++) {
    const a = rand() * 6.2832, r = from + (to - from) * Math.sqrt(rand()), x = near.x + r * Math.cos(a), z = near.z + r * Math.sin(a);
    if (Math.max(Math.abs(x), Math.abs(z)) > WORLD * 0.47) continue; const y = ground(x, z); if (y < 16 || (!rockfall && soil(x, z) < .15)) continue; const g = slope(ground, x, z, 12); if (rockfall ? g.s < .57 || soil(x,z)>2.2 : g.s < .36 || g.s > 1.35) continue;
    if (wet && wet(x, z) < RIPE) continue; const p = route(ground, x, z, 110), e = p[p.length - 1], drop = y - e.y; if (p.length < 12 || drop < 16) continue;
    const d = Math.min(...p.map((q) => Math.hypot(q.x - near.x, q.z - near.z))), fold = (ground(x - g.gz / g.s * 32, z + g.gx / g.s * 32) + ground(x + g.gz / g.s * 32, z - g.gx / g.s * 32)) / 2 - y, score = 9 * clamp(fold, -6, 6) + Math.min(110, drop) + Math.min(180, p.length * 3) + (rockfall ? 65*Math.min(1.3,g.s)-22*soil(x,z) : 14*Math.min(4,soil(x,z))) - 0.6 * Math.abs(d - 40) - 0.1 * r;
    // fold: ложбина собирает грязь в язык, на гребне она расползлась бы
    if (!best || score > best.score) best = { path: p, score, d, x, z, y, gx: g.gx / g.s, gz: g.gz / g.s, s: g.s };
  }
  return best;
}
// Пятно, которое размокает: вытянуто вдоль склона. k: сила, 0.6..1.5
export function source(way, k = 1) { return { x: way.x - way.gx * 14, z: way.z - way.gz * 14, dx: way.gx, dz: way.gz, a: 46 * k, b: 24 * k, rate: 0.36, t: 0 }; }
// Скорость разжижения: начинается с трещины внизу, затем срываются боковые участки
export const pour = (t) => t < 0 || t > POUR ? 0 : Math.min(1, t / 2.5) * Math.min(1, (POUR - t) / 3);
