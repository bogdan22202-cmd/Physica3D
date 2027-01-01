// Дома и вода. Клетка воды 5 м, а дом бывает 4 м, поэтому делаем две вещи:
//  bars: стены и кладка из камней закрывают грани клеток, и поток их обходит (доля грани и высота верха);
//  rooms: замкнутые стенами комнаты живут на сетке 1 м со своим уровнем воды, она входит через дверь и пролом.
import { WORLD } from './island.js';
import { plate, tall } from './build.js';
import { radius, half } from './stones.js';
const H = 2.2, TOP = 0.12, BIN = 0.25, CELLS = 420, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), key = (x, z) => x + ',' + z;

/* ---------- преграды для потока ---------- */
// Map: номер грани (z*N+x)*2+ось -> [высота верха, какая доля грани закрыта]
export function bars(parts, stones, N) {
  const L = WORLD / N, F = new Map(), W2 = WORLD / 2;
  // отрезок вдоль оси X (alongX) или Z, на расстоянии at по другой оси
  const add = (alongX, at, from, to, bottom, top, dense) => {
    const line = Math.round((at + W2) / L); if (line < 1 || line > N - 2) return;
    for (let u = Math.round(from / BIN); u < Math.round(to / BIN); u++) {
      const c = Math.floor(((u + 0.5) * BIN + W2) / L); if (c < 1 || c > N - 2) continue;
      const f = alongX ? ((line - 1) * N + c) * 2 + 1 : (c * N + line - 1) * 2; let m = F.get(f); if (!m) F.set(f, m = new Map());
      const o = m.get(u); if (o) { if (bottom <= o[0] + 0.15) { o[0] = Math.max(o[0], top); o[1] = Math.max(o[1], dense); } } else if (bottom <= 0.4) m.set(u, [top, dense]);
    } };
  const low = (y, g) => g === undefined ? 0 : y - g, all = [];
  for (const p of parts) if (plate(p)) { const X = p.ax === 'x', k = X ? p.x : p.z, at = X ? p.z : p.x, spans = p.open ? [[-1, -0.5], [0.5, 1]] : [[-1, 1]]; for (const [a, b] of spans) all.push([X, at, k + a, k + b, p.y, p.y + tall(p), 1, low(p.y, p.g)]); }
  for (const b of stones) if (b.state === 'rest') { const R = radius(b), h = half(b); for (const X of [true, false]) all.push([X, X ? b.z : b.x, (X ? b.x : b.z) - R, (X ? b.x : b.z) + R, b.y - h, b.y + h * 0.9, 0.93, low(b.y - h, b.g)]); } // между камнями сочится
  all.sort((a, b) => a[4] - b[4]); for (const [X, at, a, b, y, top, d, lift] of all) add(X, at, a, b, lift <= 0.4 ? 0 : y, top, d);
  const out = new Map(), n = L / BIN; for (const [f, m] of F) { if (!m.size) continue; let s = 0, h = 0; for (const [t, d] of m.values()) { s += d; h += t; } out.set(f, [h / m.size, s >= n - 5 ? Math.min(1, s / (n - 5)) : s / n]); } // щель меньше метра у угла не считаем
  return out;
}

/* ---------- комнаты ---------- */
export function findRooms(parts) {
  const P = parts.filter(plate), out = [], done = [], decks = parts.filter((p) => p.kind === 'deck');
  for (const y0 of [...new Set(P.map((p) => p.y))].sort((a, b) => a - b)) {
    if (done.some((y) => Math.abs(y - y0) < 1.1)) continue; done.push(y0);
    const E = new Map(), put = (k, p) => { if (!E.has(k)) E.set(k, p); }; // грани метровых клеток, закрытые стеной
    for (const p of P) if (Math.abs(p.y - y0) < 1.1) for (const s of [-1, 0]) p.ax === 'x' ? put('z' + key(p.x + s, p.z), p) : put('x' + key(p.x, p.z + s), p);
    const seen = new Set(); for (const p of P) { if (Math.abs(p.y - y0) >= 1.1) continue; for (const s of [-1, 0]) {
      const x0 = p.ax === 'x' ? p.x : p.x + s, z0 = p.ax === 'x' ? p.z + s : p.z; if (seen.has(key(x0, z0))) continue;
      const Q = [[x0, z0]], C = new Set([key(x0, z0)]), wall = new Set(); let open = false;
      for (let i = 0; i < Q.length && !open; i++) { const [x, z] = Q[i]; for (const [e, a, b] of [['x' + key(x, z), x - 1, z], ['x' + key(x + 1, z), x + 1, z], ['z' + key(x, z), x, z - 1], ['z' + key(x, z + 1), x, z + 1]]) { const w = E.get(e); if (w) { wall.add(w); continue; } const k = key(a, b); if (C.has(k)) continue; if (C.size >= CELLS) { open = true; break; } C.add(k); Q.push([a, b]); } }
      for (const k of C) seen.add(k); if (open) continue; // разлилось наружу: это двор, а не комната
      const over = (d, x, z) => Math.abs(d.x - x - 0.5) < 1 && Math.abs(d.z - z - 0.5) < 1, W = [...wall], base = Math.min(...W.map((w) => w.y)); let deck = 0, roof = 0, floor = -1e9, x = 0, z = 0;
      for (const [a, b] of Q) { x += a + 0.5; z += b + 0.5; const f = decks.find((d) => Math.abs(d.y + TOP - base) < 0.75 && over(d, a, b)); if (f) { deck++; floor = Math.max(floor, f.y + TOP); } if (decks.some((d) => d.y > base + 1.4 && d.y < base + 5 && over(d, a, b))) roof++; }
      const n = Q.length; out.push({ cells: C, list: Q, walls: W, doors: W.filter((w) => w.kind === 'door'), y: base, floor: deck === n ? floor : null, top: Math.min(...W.map((w) => w.y + tall(w))), roof: roof >= n * 0.8, area: n, x: x / n, z: z / n, level: null });
    } }
  }
  return out;
}
const same = (a, b) => Math.abs(a.y - b.y) < 1.2 && a.list.some(([x, z]) => b.cells.has(key(x, z)));
// Постройка изменилась: новые комнаты помнят, сколько в них воды, а бывшие с проломом доливаются до уровня снаружи
export function updateRooms(old, parts) {
  const R = findRooms(parts);
  for (const r of R) {
    // При сносе перегородки переносим объём по общим метровым клеткам.
    const prev = old.filter(o => same(o, r));
    if (!prev.length) continue;
    const sampled = r.walls.filter(w => Number.isFinite(w.g));
    r.g = sampled.length ? sampled.reduce((sum, w) => sum + w.g, 0) / sampled.length : prev[0].g;
    let volume = 0, known = false;
    for (const o of prev) if (o.level !== null) {
      known = true;
      const depth = Math.max(0, o.level - bottom(o));
      for (const cell of o.cells) if (r.cells.has(cell)) volume += depth;
    }
    if (known) r.level = bottom(r) + volume / r.area;
  }
  for (const o of old) if (o.level !== null && !R.some((r) => same(o, r))) { const W = o.walls.filter((w) => parts.includes(w)); if (W.length) R.push({ ...o, walls: W, doors: W.filter((w) => w.kind === 'door'), breach: true, roof: false }); }
  return R;
}
export const bottom = (r) => r.floor ?? r.g ?? r.y;
// Уровень снаружи по пробам у стен, null, если снаружи сухо
export function outside(r, skip) { let y = null; for (const w of r.walls) if (w.s && w.s.d > 0.06 && !skip?.(w)) { const v = w.s.g + w.s.d; if (y === null || v > y) y = v; } return y; }
// Протекание за dt секунд. Возвращает комнаты, которые ещё нужны
export function flood(rooms, dt) {
  const own = new Map(); for (const r of rooms) if (!r.breach) for (const w of r.walls) own.has(w) ? own.get(w).push(r) : own.set(w, [r]); // стена между двумя комнатами не выходит наружу
  const inner = (w) => own.get(w)?.length === 2;
  for (const [d, two] of own) if (two.length === 2 && d.open && two.every((r) => r.level !== null)) { const [a, b] = two, head = a.level - b.level, wet = clamp(Math.max(a.level, b.level) - Math.max(bottom(a), bottom(b)), 0, H); if (wet > 0) { const source = head > 0 ? a : b;
    const available = source.area * Math.max(0, source.level - Math.max(bottom(a), bottom(b)));
    const V = Math.min(available, Math.abs(head) / (1 / a.area + 1 / b.area), 0.9 * wet * 0.6 * Math.sqrt(19.6 * Math.abs(head)) * dt) * Math.sign(head); a.level -= V / a.area; b.level += V / b.area; } }
  return rooms.filter((r) => {
    r.ice = r.walls.some((w) => w.onIce); if (r.ice) { r.level = null; return true; } // дом на льду: пол это лёд, воды внутри нет
    const G = r.walls.filter((w) => w.g !== undefined); if (!G.length) return true; r.g = r.floor ?? G.reduce((s, w) => s + w.g, 0) / G.length; const low = bottom(r), out = outside(r, inner), was = r.level;
    if (r.level === null) r.level = r.breach ? low : out !== null && out > low + 0.05 && !r.dry ? out : low; // построил в воде: вода осталась внутри
    const o = Math.max(out ?? low, low); let gate = 0.0016 * r.walls.length; r.pour = 0;
    for (const d of r.doors) if (!inner(d)) gate += d.open ? 0.9 : 0.006; if (r.breach) gate += 2.4; if (!r.roof && Math.max(o, r.level) > r.top) gate += 5;
    const head = o - r.level, wet = clamp(Math.max(o, r.level) - low, 0, H); if (Math.abs(head) > 1e-3 && wet > 0) { const q = gate * wet * 0.6 * Math.sqrt(19.6 * Math.abs(head)) * dt / r.area; r.level += Math.sign(head) * Math.min(Math.abs(head), q); r.pour = dt > 0 ? Math.min(Math.abs(head), q) / dt * Math.sign(head) : 0; }
    r.level = Math.max(r.level, low); r.depth = r.level - low; r.out = o; for (const w of r.walls) w.press = r.breach ? 0 : inner(w) ? Math.abs((own.get(w)[0].level ?? r.level) - (own.get(w)[1].level ?? r.level)) : Math.abs(o - r.level); r.moved = Math.abs((was ?? 1e9) - r.level) > 1e-4;
    return !r.breach || Math.abs(o - r.level) > 0.03;
  });
}
export function roomAt(rooms, x, z, y) { const k = key(Math.floor(x), Math.floor(z)); return rooms.find((r) => r.cells.has(k) && y > bottom(r) - 0.8 && y < r.top + 0.4) || null; }
// Насколько комната укрывает от погоды: 0 улица, 1 закрытый дом с крышей
export const shelter = (r) => !r || r.breach || !r.roof ? 0 : r.doors.some((d) => d.open) ? 0.55 : 1;
