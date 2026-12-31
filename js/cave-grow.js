// Природные пещеры на готовом острове: высоты, вода и всё, что стоит на земле, приходят числами, поэтому считается в отдельном потоке
import { WORLD } from './island.js';
import { Cave, grow } from './cave.js';
export const field = (D, N, ch = 0) => (x, z) => { const u = Math.min(N - 1.01, Math.max(0, (x / WORLD + 0.5) * N - 0.5)), v = Math.min(N - 1.01, Math.max(0, (z / WORLD + 0.5) * N - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, t = v - j, k = (j * N + i) * 4 + ch; return (D[k] * (1 - f) + D[k + 4] * f) * (1 - t) + (D[k + N * 4] * (1 - f) + D[k + N * 4 + 4] * f) * t; };
// busy: [x, z, радиус, ...] деревья, камни и постройки, под которыми входов не делаем
export function hollows({ data, N, seed, busy, want = 12 }) {
  const cells = new Map(), C = 16, k = (i, j) => (i + 2048) * 4096 + j + 2048; for (let i = 0; i < busy.length; i += 3) { const q = k(Math.floor(busy[i] / C), Math.floor(busy[i + 1] / C)), L = cells.get(q); L ? L.push(i) : cells.set(q, [i]); }
  const ground = field(data, N), soil = field(data, N, 3), wet = field(data, N, 1), cave = new Cave();
  const free = (x, z) => { const a = Math.floor(x / C), b = Math.floor(z / C); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const q of cells.get(k(a + i, b + j)) || []) if (Math.hypot(busy[q] - x, busy[q + 1] - z) < busy[q + 2]) return false; return true; };
  grow(cave, seed, { ground, soil, free, dry: (x, z) => ground(x, z) > 0.6 && wet(x, z) < 0.05, half: WORLD * 0.45 }, want); return cave.save();
}
