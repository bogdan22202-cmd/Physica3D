// Пожар: клетки земли, по которым идёт огонь. Числа без картинки: что горит, куда перекидывается, когда гаснет.
import { WORLD } from './island.js';
export const M = 512, CELL = WORLD / M; // клетка 10,5 м, та же, что у карты следов (WASHN в sim.js)
export const MAX_FIRES = 180, LIFE = 260;  // клеток горит сразу и секунд, за которые большой пожар выдыхается сам
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const index = (x) => clamp(Math.floor((x + WORLD / 2) / CELL), 0, M - 1), centre = (i) => (i + 0.5) * CELL - WORLD / 2;
export class Blaze {
  constructor(rand = Math.random) { this.cells = new Map(); this.burnt = new Set(); this.rand = rand; this.t = 0; this.tick = 0; this.age = 0; this.count = 0; }
  get live() { return this.cells.size > 0; }
  at(x, z) { return this.cells.get(index(z) * M + index(x)); }
  // world.fuel(x,z): { trees, grass } что может гореть; world.wet(x,z): 0 сухо, 1 не загорится; world.y(x,z): высота
  light(x, z, world, sure = false) {
    const i = index(x), j = index(z), k = j * M + i; if (this.cells.has(k) || this.burnt.has(k) || this.cells.size >= MAX_FIRES) return null;
    const X = centre(i), Z = centre(j), f = world.fuel(X, Z), wet = world.wet(X, Z); if (!(f.trees > 0 || f.grass > 0.3) || wet >= (sure ? 0.95 : 0.6)) return null;
    const c = { i, j, k, x: X, z: Z, y: world.y(X, Z), trees: f.trees, t: 0, left: 11 * f.grass + (f.trees ? 26 + 7 * Math.min(4, f.trees) : 0), power: 0, seed: this.rand() }; if (!this.live) this.age = 0; this.cells.set(k, c); this.count++; return c;
  }
  douse(x, z, r) { let n = 0; for (const c of this.cells.values()) if (Math.hypot(c.x - x, c.z - z) < r + CELL * 0.5) { c.out = true; n++; } return n; }
  // wind: { x, z, v }. on(событие, клетка): light, out
  step(dt, world, wind, on = () => {}) {
    if (!(dt > 0) || !this.live) return;
    if(dt>.5){while(dt>.5){this.step(.5,world,wind,on);dt-=.5;}this.step(dt,world,wind,on);return;}
    this.t += dt; this.age += dt; this.tick += dt; const go = this.tick >= 0.5, T = this.tick; if (go) this.tick = 0;
    for (const c of [...this.cells.values()]) {
      c.t += dt; c.left -= dt * (1 + 0.15 * wind.v); if (go) c.wet = world.wet(c.x, c.z); const wet = c.wet || 0; if (wet > 0.35) c.left -= dt * 9 * wet;
      const want = c.out ? 0 : clamp(c.t / 5, 0, 1) * clamp(c.left / 8, 0, 1) * (c.trees ? 1 : 0.45) * (1 - 0.8 * wet); c.power += (want - c.power) * (1 - Math.exp(-dt * 2));
      if (c.left <= 0 || c.out) { this.cells.delete(c.k); if (c.t > 4) this.burnt.add(c.k); on('out', c); continue; }
      if (!go || c.power < 0.25) continue; const tired = Math.exp(-((this.age / LIFE) ** 2));
      for (const [a, b] of AROUND) {
        const l = Math.hypot(a, b), x = c.x + a * CELL, z = c.z + b * CELL, i = c.i + a, j = c.j + b; if (i < 0 || j < 0 || i >= M || j >= M || this.cells.has(j * M + i) || this.burnt.has(j * M + i)) continue;
        const f = world.fuel(x, z), fuel = f.trees ? 1 + 0.25 * Math.min(4, f.trees) : f.grass > 0.3 ? 0.5 * f.grass : 0; if (!fuel) continue;
        const along = (a * wind.x + b * wind.z) / l * Math.min(2.5, wind.v), up = (world.y(x, z) - c.y) / (CELL * l), p = 0.021 * c.power * fuel * tired * Math.exp(clamp(1.0 * along, -2.6, 1.9)) * Math.exp(clamp(1.6 * up, -0.8, 1.2)) * (1 - Math.min(1, world.wet(x, z) * 1.6)) / l;
        if (this.rand() < 1 - Math.exp(-p * T) && world.wet((x+c.x)/2,(z+c.z)/2)<.95) { const n = this.light(x, z, world); if (n) on('light', n); }
      }
    }
  }
}
