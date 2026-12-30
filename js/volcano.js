// Вулкан: где откроется кратер, как идёт извержение и куда летят бомбы. Числа без картинки, саму лаву ведёт js/lava.js.
import { WORLD } from './island.js';
import { DAY } from './life.js';
import { route } from './avalanche.js';
export const WAKE = 16, OPEN = 7, FLOW = 165, COOL = 150; // секунд: дрожит, открывается, льёт, остывает
export const CRATER = 21, DEEP = 9, POWER = 520;           // радиус и глубина кратера в метрах, кубометров лавы в секунду
export const FIRST = [2.6, 3.4], LATER = [5, 8];            // через сколько суток «Выживания» просыпается
export const next = (clock, first, rand = Math.random) => { const [a, b] = first ? FIRST : LATER; return clock + DAY * (a + (b - a) * rand()); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Кратер: высокая вершина, с которой есть спуск к морю. Чем ближе к человеку, тем лучше, но не вплотную
export function site(ground, near) {
  let best = null; const S = 56, R = WORLD * 0.44;
  for (let x = -R; x <= R; x += S) for (let z = -R; z <= R; z += S) {
    if (ground(x, z) < 45) continue; let px = x, pz = z, y = ground(x, z);
    for (let k = 0; k < 14; k++) { let m = null; for (let a = 0; a < 8; a++) { const u = px + 16 * Math.cos(a * 0.785), v = pz + 16 * Math.sin(a * 0.785), h = ground(u, v); if (h > y) { y = h; m = [u, v]; } } if (!m) break; [px, pz] = m; }
    const d = Math.hypot(px - near.x, pz - near.z); if (best && Math.hypot(px - best.x, pz - best.z) < 20) continue; let sea = 1e9, dir = 0;
    for (let a = 0; a < 16; a++) for (let r = 60; r < 1000; r += 30) if (ground(px + r * Math.cos(a * 0.3927), pz + r * Math.sin(a * 0.3927)) < 0.3) { if (r < sea) { sea = r; dir = a * 0.3927; } break; }
    if (sea > 960) continue; const score = Math.min(y, 170) * 1.6 - 0.16 * sea - 0.10 * d - (d < 190 ? (190 - d) * 3 : 0); if (!best || score > best.score) best = { x: px, z: pz, y, sea, dir, score, d };
  }
  if (!best) return null; // куда потечёт: спуск с самым длинным ходом, смотрящий на море
  let way = null; for (let a = -4; a <= 4; a++) { const q = best.dir + a * 0.3, x = best.x + CRATER * 1.7 * Math.cos(q), z = best.z + CRATER * 1.7 * Math.sin(q), p = route(ground, x, z, 200), e = p[p.length - 1], s = best.y - e.y - 22 * Math.abs(a) * 0.3 + (e.y < 3 ? 30 : 0); if (!way || s > way.s) way = { s, path: p, q }; }
  return { ...best, dx: Math.cos(way.q), dz: Math.sin(way.q), path: way.path };
}
export class Eruption {
  constructor(place, power = 1) { Object.assign(this, place); this.t = 0; this.power = power; this.stage = 'wake'; this.bombT = 3; }
  step(dt) { this.t += dt; const t = this.t, now = t < WAKE ? 'wake' : t < WAKE + OPEN ? 'open' : t < WAKE + OPEN + FLOW ? 'flow' : t < WAKE + OPEN + FLOW + COOL ? 'cool' : 'done'; if (now === this.stage) return ''; this.stage = now; return now; }
  // Кубометров лавы в секунду: приходит толчками
  get rate() { const t = this.t - WAKE - OPEN * 0.6; if (t < 0 || t > FLOW) return 0; return POWER * this.power * clamp(t / 12, 0, 1) * clamp((FLOW - t) / 35, 0, 1) * (0.8 + 0.35 * Math.sin(t * 0.37) * Math.sin(t * 0.11)); }
  get digging() { return this.stage === 'open' ? 1 / OPEN : 0; } // какая доля кратера открывается за секунду
  get shake() { const t = this.t; return this.stage === 'wake' ? 0.25 + 0.45 * Math.sin(Math.PI * clamp(t / WAKE, 0, 1)) : this.stage === 'open' ? 1 : this.stage === 'flow' ? 0.22 * Math.min(1, this.rate / POWER) : 0; }
}
// Бомба: летит дугой от кратера, падает на землю и поджигает
export function bomb(E, rand = Math.random) { const a = rand() * 6.2832, v = 22 + 24 * rand(), up = 24 + 18 * rand(); return { x: E.x + 4 * Math.cos(a), y: E.y + 3, z: E.z + 4 * Math.sin(a), vx: Math.cos(a) * v * 0.72, vy: up, vz: Math.sin(a) * v * 0.72, r: 0.5 + 0.9 * rand() }; }
export function fly(b, dt, ground) { b.vy -= 9.81 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; return b.y <= ground(b.x, b.z); }
