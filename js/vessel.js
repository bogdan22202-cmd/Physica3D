// Плавучее тело из тех же деталей, что и дом: плот, лодка или сорванный потоком дом. Готовых кораблей нет,
// есть детали со своим весом и объёмом, остальное считает физика. Чистые числа, поэтому проверяется в node.
// Детали лежат на своей сетке 1 м; мировая точка = место центра масс + поворот * (точка - центр масс).
import { partBox, plate, tall, T_ } from './build.js';
import { findRooms } from './house.js';
export const MAX_BODIES = 6, GRID = 3, PROBES = GRID * GRID; // тел; под каждым 3 на 3 точки: уровень воды, земля, течение
const G = 9.81, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Доля дерева в коробке детали и плотность: доски 520 кг/м³, брёвна чуть тяжелее, камень тонет
const RHO = { log: 600, rock: 2300, snow: 420, ice: 917 }, dense = (p) => RHO[p.mat] || 520;
const EXTRA = { oar: 14, sail: 45, anchor: 60 }; // кг: у оснастки объёма почти нет
export const rig = (p) => p.kind === 'oar' || p.kind === 'sail' || p.kind === 'anchor';

/* ---------- повороты ---------- */
export const rot = (q, x, y, z) => { const [a, b, c, w] = q, u = 2 * (b * z - c * y), v = 2 * (c * x - a * z), t = 2 * (a * y - b * x); return [x + w * u + b * t - c * v, y + w * v + c * u - a * t, z + w * t + a * v - b * u]; };
export const unrot = (q, x, y, z) => rot([-q[0], -q[1], -q[2], q[3]], x, y, z);
export const world = (b, x, y, z) => { const r = rot(b.q, x - b.c[0], y - b.c[1], z - b.c[2]); return { x: b.x + r[0], y: b.y + r[1], z: b.z + r[2] }; };
export const local = (b, p) => { const r = unrot(b.q, p.x - b.x, p.y - b.y, p.z - b.z); return { x: r[0] + b.c[0], y: r[1] + b.c[1], z: r[2] + b.c[2] }; };
export const speedAt = (b, x, y, z) => { const a = x - b.x, h = y - b.y, c = z - b.z, w = b.w; return [b.v[0] + w[1] * c - w[2] * h, b.v[1] + w[2] * a - w[0] * c, b.v[2] + w[0] * h - w[1] * a]; };
export const upright = (b) => rot(b.q, 0, 1, 0)[1]; // 1 стоит ровно, 0 лежит на боку, -1 перевернулся
export const heading = (b) => { const f = rot(b.q, 0, 0, -1); return Math.atan2(-f[0], -f[2]); };

/* ---------- из чего собрано ---------- */
const touch = (a, b, g = 0.13) => a.lo.x <= b.hi.x + g && b.lo.x <= a.hi.x + g && a.lo.y <= b.hi.y + g && b.lo.y <= a.hi.y + g && a.lo.z <= b.hi.z + g && b.lo.z <= a.hi.z + g;
// Куски, на которые распалась постройка
export function groups(parts) {
  const B = parts.map((p) => partBox(p)), seen = new Set(), out = [];
  parts.forEach((_, i) => { if (seen.has(i)) return; const Q = [i]; seen.add(i); for (let n = 0; n < Q.length; n++) parts.forEach((__, j) => { if (!seen.has(j) && touch(B[Q[n]], B[j])) { seen.add(j); Q.push(j); } }); out.push(Q.map((k) => parts[k])); });
  return out;
}
// Масса, центр масс, моменты инерции, точки плавучести и трюмы
export function assemble(b) {
  let m = 0, cx = 0, cy = 0, cz = 0; const P = [], K = [], S = [], row = 1 / Math.sqrt(Math.max(1, b.parts.filter((p) => p.kind === 'deck').length)); // полы прикрывают друг друга от встречной воды
  for (const p of b.parts) {
    const e = partBox(p), sx = e.hi.x - e.lo.x, sy = e.hi.y - e.lo.y, sz = e.hi.z - e.lo.z, V = rig(p) ? 0.02 : sx * sy * sz * (p.mat === 'log' ? 0.8 : 1), M = rig(p) ? EXTRA[p.kind] : V * dense(p), x = (e.lo.x + e.hi.x) / 2, y = (e.lo.y + e.hi.y) / 2, z = (e.lo.z + e.hi.z) / 2;
    m += M; cx += x * M; cy += y * M; cz += z * M; P.push([M, x, y, z, sx, sy, sz]);
    const nx = sx > 0.8 ? 2 : 1, nz = sz > 0.8 ? 2 : 1, ny = sy > 0.8 ? 3 : 1, n = nx * ny * nz, hy = sy / ny / 2;
    // точка: место, объём, половина высоты, площади против потока по трём осям
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) S.push([e.lo.x + sx * (i + 0.5) / nx, e.lo.y + sy * (j + 0.5) / ny, e.lo.z + sz * (k + 0.5) / nz, V / n, Math.max(hy, 0.06), rig(p) ? 0.01 : sy * sz / n * (p.kind === 'deck' ? row : 1), rig(p) ? 0.01 : sx * sz / n, rig(p) ? 0.01 : sx * sy / n * (p.kind === 'deck' ? row : 1)]);
    for (const X of [e.lo.x, e.hi.x]) for (const Z of [e.lo.z, e.hi.z]) { K.push([X, e.lo.y, Z]); if (sy > 0.8) K.push([X, e.hi.y, Z]); }
  }
  m = Math.max(m, 1); const c = [cx / m, cy / m, cz / m]; let xx = 0, yy = 0, zz = 0; for (const [M, x, y, z, sx, sy, sz] of P) { const X = x - c[0], Y = y - c[1], Z = z - c[2]; xx += M * (Y * Y + Z * Z + (sy * sy + sz * sz) / 12); yy += M * (X * X + Z * Z + (sx * sx + sz * sz) / 12); zz += M * (X * X + Y * Y + (sx * sx + sy * sy) / 12); }
  if (b.c && b.q) { const r = rot(b.q, c[0] - b.c[0], c[1] - b.c[1], c[2] - b.c[2]); b.x += r[0]; b.y += r[1]; b.z += r[2]; } // деталь добавилась: центр масс сдвинулся, а сама постройка нет
  b.c = c; b.m = m; b.I = [Math.max(xx, 20), Math.max(yy, 20), Math.max(zz, 20)]; b.S = S; const seen = new Set(); b.K = K.filter((k) => { const s = k.map((v) => v.toFixed(1)).join(); return !seen.has(s) && seen.add(s); });
  // трюм: пол, вокруг которого сплошные борта
  const old = b.holds || [], rooms = findRooms(b.parts).filter((r) => r.floor !== null);
  // В старых сохранениях высоты трюмов не было, но порядок findRooms тот же.
  const floors = old.map((q,i) => Number.isFinite(q.floor) ? q.floor : rooms[i]?.floor);
  b.holds = rooms.map((r) => {
    let water = 0;
    for (let i=0;i<old.length;i++) {
      const q=old[i], floor=floors[i];
      if (!q.list.length || !(q.water > 0) || !Number.isFinite(floor) || Math.abs(floor-r.floor) >= 1.1) continue;
      let overlap = 0; for (const [x,z] of q.list) if (r.cells.has(x+','+z)) overlap++;
      // Каждый старый квадрат отдаёт свою долю один раз. Если борт исчез, открытая доля вылилась.
      water += q.water * overlap / q.list.length;
    }
    return { list: r.list, floor: r.floor, top: r.top, area: r.area, walls: r.walls, x: r.x, z: r.z, water };
  });
  let lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const k of b.K) { lo = [Math.min(lo[0], k[0]), Math.min(lo[1], k[2])]; hi = [Math.max(hi[0], k[0]), Math.max(hi[1], k[2])]; } b.lo = lo; b.hi = hi; b.R = Math.max(...b.K.map((k) => Math.hypot(k[0] - c[0], k[1] - c[1], k[2] - c[2])));
  b.rev = (b.rev || 0) + 1; return b;
}
let made = 0;
export function vessel(parts, at = {}) { return assemble({ id: at.id || `v${Date.now() % 1e8}.${++made}`, parts, x: at.x || 0, y: at.y || 0, z: at.z || 0, q: at.q || [0, 0, 0, 1], v: at.v || [0, 0, 0], w: at.w || [0, 0, 0], anchor: at.anchor || null, holds: at.holds || [], c: at.c }); }
// Постройка на берегу превращается в тело: сетка остаётся той же, начало переносим поближе
export function detach(parts, v = [0, 0, 0]) {
  const x = Math.round(parts[0].x), z = Math.round(parts[0].z), y = parts[0].y, L = parts.map(({ s: _, g: _g, press: _p, base: _b, ...p }) => ({ ...p, x: p.x - x, z: p.z - z, y: p.y - y, ...(p.bx === undefined ? null : { bx: p.bx - x, bz: p.bz - z, by: p.by - y }) }));
  return vessel(L, { x, y, z, c: [0, 0, 0], v });
}
/* ---------- что под телом ---------- */
export function probePoints(b) { const r = clamp(Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1]) / 2, 1, 14), out = []; for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) out.push({ x: b.x + (i - 1) * r, z: b.z + (j - 1) * r }); b.pr = r; return out; }
// raw: по PROBES раз [земля, уровень воды, vx, vz]. Между ответами видеокарты уровень продолжаем с той же скоростью
export function feed(b, raw, at, r, now) {
  const E = b.env, t = E ? clamp(now - E.t, 0.015, 0.5) : 1, n = PROBES, up = new Float32Array(n); if (E && Math.hypot(at.x - E.x, at.z - E.z) < 3) for (let i = 0; i < n; i++) up[i] = clamp((raw[i * 4 + 1] - E.raw[i * 4 + 1]) / t, -6, 6); b.env = { raw, up, x: at.x, z: at.z, r, t: now, age: 0 };
}
export function sample(b, x, z) {
  const E = b.env, u = clamp((x - E.x) / E.r + 1, 0, 2), v = clamp((z - E.z) / E.r + 1, 0, 2), i = Math.min(1, Math.floor(u)), j = Math.min(1, Math.floor(v)), f = u - i, g = v - j, W = [(1 - f) * (1 - g), f * (1 - g), (1 - f) * g, f * g], K = [j * 3 + i, j * 3 + i + 1, j * 3 + i + 3, j * 3 + i + 4], o = [0, 0, 0, 0, 0], a = Math.min(E.age, 0.12);
  for (let k = 0; k < 4; k++) { const q = K[k] * 4, w = W[k]; o[0] += E.raw[q] * w; o[1] += (E.raw[q + 1] + E.up[K[k]] * a) * w; o[2] += E.raw[q + 2] * w; o[3] += E.raw[q + 3] * w; o[4] += E.up[K[k]] * w; } return o;
}
const push = (b, r, f, h) => { b.v[0] += f[0] * h / b.m; b.v[1] += f[1] * h / b.m; b.v[2] += f[2] * h / b.m; twist(b, r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0], h); };
function twist(b, x, y, z, h) { const l = unrot(b.q, x, y, z), w = rot(b.q, l[0] / b.I[0], l[1] / b.I[1], l[2] / b.I[2]); b.w[0] += w[0] * h; b.w[1] += w[1] * h; b.w[2] += w[2] * h; }
// Насколько точка поддаётся толчку вдоль n
function give(b, r, n) { const x = r[1] * n[2] - r[2] * n[1], y = r[2] * n[0] - r[0] * n[2], z = r[0] * n[1] - r[1] * n[0], l = unrot(b.q, x, y, z); return 1 / b.m + l[0] * l[0] / b.I[0] + l[1] * l[1] / b.I[1] + l[2] * l[2] / b.I[2]; }

/* ---------- движение ---------- */
// load: люди и груз на борту [{x,y,z,m}] в мире; row: { f вперёд, r вбок } от вёсел; wind: { x, z, v }; ice: толщина льда вокруг
// Возвращает самый сильный удар о землю за шаг, м/с, и что смыло
export function step(b, dt, { load = [], row = null, wind = null, ice = 0 } = {}) {
  if (!b.env || !(dt > 0)) return { hit: 0 }; let hit = 0, at = null; const n = Math.ceil(dt / 0.0168), h = dt / n; for (let k = 0; k < n; k++) { const e = tick(b, h, load, row, wind, ice); if (e && e[0] > hit) { hit = e[0]; at = e[1]; } } return { hit, at };
}
function tick(b, h, load, row, wind, ice) {
  b.env.age += h; b.v[1] -= G * h; let wet = 0, all = 0; const Mw = [0, 0, 0];
  for (const s of b.S) {
    const r = rot(b.q, s[0] - b.c[0], s[1] - b.c[1], s[2] - b.c[2]), x = b.x + r[0], y = b.y + r[1], z = b.z + r[2], e = sample(b, x, z), d = e[1] - e[0]; all += s[3]; if (d < 0.03) continue; const k = clamp((e[1] - y) / (2 * s[4]) + 0.5, 0, 1); if (k <= 0) continue; wet += s[3] * k;
    push(b, r, [0, 1000 * G * s[3] * k, 0], h);
    // сопротивление: каждая грань тормозит воду вдоль своей нормали, поэтому киль и вёсла работают сами
    const V = speedAt(b, x, y, z), u = unrot(b.q, V[0] - e[2], V[1] - e[4], V[2] - e[3]), F = [5, 6, 7].map((i, a) => { const c = 500 * s[i] * k * (Math.abs(u[a]) * 1.05 + (a === 1 ? 1.1 : 0.16)) , top = b.m / b.S.length / h * 0.45; return -u[a] * Math.min(c, top); }); push(b, r, rot(b.q, ...F), h);
  }
  const up = upright(b);
  for (const H of b.holds) { // трюм вытесняет воду всем объёмом ниже ватерлинии, внутри может плескаться своя
    const deep = H.water / H.area; let over = 0, sides = 0;
    for (const [i, j] of H.list) { const r = rot(b.q, i + 0.5 - b.c[0], H.floor - b.c[1], j + 0.5 - b.c[2]), x = b.x + r[0], y = b.y + r[1], z = b.z + r[2], e = sample(b, x, z), k = clamp(e[1] - y, 0, H.top - H.floor) * (e[1] - e[0] > 0.03 ? 1 : 0); if (up > 0.25) push(b, r, [0, 1000 * G * (k - deep) * up, 0], h); }
    for (const w of H.walls) { const p = world(b, w.x, w.y + tall(w), w.z), e = sample(b, p.x, p.z), o = e[1] - p.y; sides++; if (e[1] - e[0] > 0.1 && o > 0) over += 2 * 0.45 * Math.sqrt(2 * G * o) * o; if (w.kind === 'door' && w.open) { const q = world(b, w.x, w.y, w.z), t = clamp(e[1] - q.y, 0, tall(w)); over += 0.5 * t * Math.sqrt(2 * G * t); } }
    if (up < 0.25) over += H.area * 1.5; const cap = H.area * (H.top - H.floor); H.pour = over; H.water = clamp(H.water + over * h - (up < 0 ? 0 : Math.max(0, H.water - cap) * h), 0, cap); if (up < -0.2 && wet < all * 0.2) H.water *= 1 - h; }
  for (const p of load) push(b, [p.x - b.x, p.y - b.y, p.z - b.z], [0, -G * p.m, 0], h);
  const f = rot(b.q, 0, 0, -1), side = rot(b.q, 1, 0, 0);
  if (row && wet > all * 0.05) for (const p of b.parts) if (p.kind === 'oar') { const r = rot(b.q, p.x - b.c[0], p.y - 0.3 - b.c[1], p.z - b.c[2]), k = 1700 * row.f / Math.max(1, b.oars > 4 ? b.oars / 4 : 1); push(b, r, [f[0] * k, 0, f[2] * k], h); twist(b, 0, -row.r * (900 + b.I[1] * 0.42), 0, h); }
  if (wind) for (const p of b.parts) if (p.kind === 'sail' && !p.down) { // парус сам встаёт к ветру; против ветра не тянет
    const r = rot(b.q, p.x - b.c[0], p.y + 1.7 - b.c[1], p.z - b.c[2]), x = wind.x * wind.v - b.v[0], z = wind.z * wind.v - b.v[2], v = Math.hypot(x, z), c = (x * f[0] + z * f[2]) / (v || 1), k = 0.6 * 1.2 * 30 * v * v, ahead = k * Math.max(0, 0.42 + 0.75 * c) * (c < -0.55 ? 0 : 1), across = k * 0.28 * (x * side[0] + z * side[2]) / (v || 1); push(b, r, [f[0] * ahead + side[0] * across, 0, f[2] * ahead + side[2] * across], h); }
  if (b.anchor) { const x = b.anchor.x - b.x, z = b.anchor.z - b.z, d = Math.hypot(x, z), L = 2.5; if (d > L) { const k = Math.min(b.m * 3 * (d - L), b.m * 9); b.v[0] += x / d * k / b.m * h; b.v[2] += z / d * k / b.m * h; b.v[0] *= 1 - h; b.v[2] *= 1 - h; } }
  if (ice > 0.06) { const k = Math.exp(-h * 6); for (let i = 0; i < 3; i++) { b.v[i] *= k; b.w[i] *= k; } }
  // земля: толчок не даёт точке уйти вглубь, трение держит на берегу
  let hit = 0, at = null, touching = 0; for (const s of b.K) { const r = rot(b.q, s[0] - b.c[0], s[1] - b.c[1], s[2] - b.c[2]), x = b.x + r[0], z = b.z + r[2], g = sample(b, x, z)[0], deep = g - (b.y + r[1]); if (deep < 0) continue; touching++; const e = b.env.r * 0.5, N = [sample(b, x - e, z)[0] - sample(b, x + e, z)[0], 2 * e, sample(b, x, z - e)[0] - sample(b, x, z + e)[0]], l = Math.hypot(...N); N[0] /= l; N[1] /= l; N[2] /= l;
    const V = speedAt(b, x, b.y + r[1], z), vn = V[0] * N[0] + V[1] * N[1] + V[2] * N[2], j = Math.max(0, (-vn + Math.min(2.5, Math.max(0, deep - 0.02) * 6)) / give(b, r, N)); if (-vn > hit) { hit = -vn; at = s; } if (j <= 0) continue; push(b, r, [N[0] * j, N[1] * j, N[2] * j], 1);
    const U = speedAt(b, x, b.y + r[1], z), un = U[0] * N[0] + U[1] * N[1] + U[2] * N[2], T = [U[0] - un * N[0], U[1] - un * N[1], U[2] - un * N[2]], t = Math.hypot(...T); if (t > 1e-4) { const q = Math.min(0.55 * j, t / give(b, r, [T[0] / t, T[1] / t, T[2] / t])); push(b, r, [-T[0] / t * q, -T[1] / t * q, -T[2] / t * q], 1); }
  }
  const drag = Math.exp(-h * (0.02 + 0.25 * wet / all)); for (let i = 0; i < 3; i++) { b.w[i] = clamp(b.w[i] * drag, -4, 4); b.v[i] = clamp(b.v[i], -45, 45); }
  b.x += b.v[0] * h; b.y += b.v[1] * h; b.z += b.v[2] * h; const [X, Y, Z, W] = b.q, [a, c, d] = b.w; b.q = [X + h / 2 * (a * W + c * Z - d * Y), Y + h / 2 * (c * W + d * X - a * Z), Z + h / 2 * (d * W + a * Y - c * X), W + h / 2 * (-a * X - c * Y - d * Z)]; const l = Math.hypot(...b.q); for (let i = 0; i < 4; i++) b.q[i] /= l;
  b.wet = wet / (all || 1); b.ground = touching; return [hit, at];
}
// Удар о землю ломает детали рядом с местом удара: v больше четырёх метров в секунду
export function smash(b, v, at) { if (v < 4.2 || !at) return []; const out = []; for (const p of b.parts) { const e = partBox(p), d = Math.hypot(Math.max(e.lo.x - at[0], 0, at[0] - e.hi.x), Math.max(e.lo.y - at[1], 0, at[1] - e.hi.y), Math.max(e.lo.z - at[2], 0, at[2] - e.hi.z)); if (d > 1.2) continue; p.hurt = (p.hurt || 0) + (v - 3.6) * 0.22 * (p.mat === 'log' ? 0.45 : 1) * (1 - d / 1.6); if (p.hurt > 1) out.push(p); } return out; }
export const pack = (b) => ({ id: b.id, parts: b.parts.map((p) => ({ ...p })), x: b.x, y: b.y, z: b.z, q: [...b.q], v: [...b.v], w: [...b.w], c: [...b.c], anchor: b.anchor && { ...b.anchor }, holds: b.holds.map((h) => ({ list: h.list, floor: h.floor, water: h.water })) });
export const unpack = (s) => { const b = vessel(s.parts.map((p) => ({ ...p })), { ...s, c: s.c, holds: s.holds || [], q: [...s.q], v: [...s.v || [0, 0, 0]], w: [...s.w || [0, 0, 0]] }); return b; };
