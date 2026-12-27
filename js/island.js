// Генерация острова на процессоре: рельеф, русла рек, слой почвы, деревья.
export const WORLD = 5376;      // размер мира, м
export const WORLD_OLD = 1792, WORLD_MID = 2688;  // прежние миры (ver 1-2 и ver 3): старые острова лежат посреди нового моря
export const SEA_DEPTH = 46;    // глубина моря у края, м

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function makeNoise(rand) {
  const p = new Uint8Array(512), g = new Float32Array(512), gc = new Float64Array(512), gs = new Float64Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) { p[i] = base[i & 255]; g[i] = (p[i] / 256) * Math.PI * 2; gc[i] = Math.cos(g[i]); gs[i] = Math.sin(g[i]); }
  const grad = (h, x, y) => gc[h] * x + gs[h] * y;
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const l = (s, t, k) => s + (t - s) * k;
    return 1.5 * l(l(grad(p[a & 511], fx, fy), grad(p[b & 511], fx - 1, fy), u),
      l(grad(p[(a + 1) & 511], fx, fy - 1), grad(p[(b + 1) & 511], fx - 1, fy - 1), u), v);
  };
  const fbm = (x, y, o) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * n(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; } return s; };
  const ridge = (x, y, o) => { let s = 0, a = 0.5, w = 1; for (let i = 0; i < o; i++) { let r = 1 - Math.abs(n(x, y)); r *= r; s += a * r * w; w = clamp(r * 1.6, 0, 1); x = x * 2.03 + 5.3; y = y * 2.03 + 31.7; a *= 0.5; } return s; };
  return { n, fbm, ridge };
}

function sampleGrid(h, n, x, y) {
  x = clamp(x, 0, n - 1.001); y = clamp(y, 0, n - 1.001);
  const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * n + i;
  return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
}

// Капли дождя, которые заранее промывают овраги
function droplets(h, n, count, rand) {
  for (let q = 0; q < count; q++) {
    let x = 2 + rand() * (n - 5), y = 2 + rand() * (n - 5);
    if (sampleGrid(h, n, x, y) < 1) continue;
    let dx = 0, dy = 0, sp = 1, water = 1, sed = 0;
    for (let s = 0; s < 45; s++) {
      const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * n + i;
      const a = h[k], b = h[k + 1], c = h[k + n], d = h[k + n + 1];
      const gx = (b - a) * (1 - v) + (d - c) * v, gy = (c - a) * (1 - u) + (d - b) * u;
      const h0 = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
      dx = dx * 0.1 - gx * 0.9; dy = dy * 0.1 - gy * 0.9;
      const len = Math.hypot(dx, dy); if (len < 1e-5) break;
      dx /= len; dy /= len; x += dx; y += dy;
      if (x < 2 || y < 2 || x > n - 4 || y > n - 4) break;
      const h1 = sampleGrid(h, n, x, y), dh = h1 - h0;
      if (h1 < -2) break;
      const cap = Math.max(-dh, 0.02) * sp * water * 1.6;
      if (sed > cap || dh > 0) {
        const m = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.3; sed -= m;
        h[k] += m * (1 - u) * (1 - v); h[k + 1] += m * u * (1 - v); h[k + n] += m * (1 - u) * v; h[k + n + 1] += m * u * v;
      } else {
        const m = Math.min((cap - sed) * 0.25, -dh); sed += m;
        for (let jj = -1; jj <= 2; jj++) for (let ii = -1; ii <= 2; ii++) {
          const w = Math.max(0, 1.9 - Math.hypot(ii - u, jj - v)); h[k + jj * n + ii] -= m * w / 6.6;
        }
      }
      sp = Math.min(6, Math.sqrt(Math.max(0, sp * sp - dh * 3))); water *= 0.97;
    }
  }
}

// Заливка впадин от моря: у каждой клетки появляется сосед, через которого вода уйдёт в море
function floodParents(h, n) {
  const N2 = n * n, par = new Int32Array(N2).fill(-1), done = new Uint8Array(N2);
  const heap = [], key = new Float32Array(N2);
  const push = (c) => { let i = heap.length; heap.push(c); while (i) { const p = (i - 1) >> 1; if (key[heap[p]] <= key[c]) break; heap[i] = heap[p]; i = p; } heap[i] = c; };
  const pop = () => {
    const top = heap[0], c = heap.pop(); const m = heap.length; if (!m) return top;
    let i = 0; for (;;) { let k = 2 * i + 1; if (k >= m) break; if (k + 1 < m && key[heap[k + 1]] < key[heap[k]]) k++; if (key[heap[k]] >= key[c]) break; heap[i] = heap[k]; i = k; }
    heap[i] = c; return top;
  };
  for (let i = 0; i < n; i++) for (const c of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (!done[c]) { done[c] = 1; key[c] = h[c]; push(c); }
  while (heap.length) {
    const c = pop(), x = c % n, y = (c / n) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = x + i, Y = y + j; if ((!i && !j) || X < 0 || Y < 0 || X >= n || Y >= n) continue;
      const k = Y * n + X; if (done[k]) continue;
      done[k] = 1; par[k] = c; key[k] = Math.max(h[k], key[c] + 1e-4); push(k);
    }
  }
  return [par, key];
}

const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
const toHalf = (v) => { F32[0] = v; const x = U32[0], s = (x >> 16) & 0x8000, e = ((x >> 23) & 255) - 112; return e <= 0 ? s : e > 30 ? s | 0x7bff : s | (e << 10) | ((x >> 13) & 1023); };
// Виды грунта, карта 512 на 512 (в большом мире 1024): r глина, g песок, b галька, a порода (0 мягкий слоистый известняк, 1 твёрдый базальт)
export function soils(B, chan, N, seed, WORLD, beds) {
  const n = WORLD > 4000 ? 1024 : 512, { fbm } = makeNoise(rng(seed ^ 0x3c6e)), out = new Uint8Array(n * n * 4), l = WORLD / N;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * WORLD, z = (j + 0.5) / n * WORLD, I = clamp(i * N / n | 0, 1, N - 2), J = clamp(j * N / n | 0, 1, N - 2), k = J * N + I, b = B[k], sl = Math.hypot(B[k + 1] - B[k - 1], B[k + N] - B[k - N]) / (2 * l), c = chan ? chan[k] : 9;
    const rf = fbm(x * 0.0031 + 5, z * 0.0031, 3), rock = WORLD > 4000 ? clamp(0.5 + rf * 1.7, 0, 1) : smooth(-0.10, 0.10, rf), bed = beds ? smooth(1.55, 0.85, c) * smooth(2, 5, b) : 0; // русло реки: песок, земля и галька чередуются по течению
    const reach = bed ? fbm(x * 0.011 + 60, z * 0.011, 3) : 0, sand = clamp(bed * smooth(0.02, 0.2, -reach) * 0.6 + smooth(4.5, 2.2, b) + smooth(0.10, 0.26, fbm(x * 0.0058 + 40, z * 0.0058, 3)) * smooth(26, 12, b) * smooth(0.5, 0.25, sl), 0, 1);
    const gravel = clamp((beds ? bed * (0.52 + 0.4 * smooth(0.02, 0.22, reach) + 0.12 * smooth(0.25, 0.5, sl)) : smooth(2.6, 1.2, c) * smooth(2, 6, b) * 0.9) + smooth(0.12, 0.3, fbm(x * 0.008 + 80, z * 0.008, 3)) * smooth(0.25, 0.5, sl), 0, 1) * (1 - sand * 0.7), clay = smooth(0.02, 0.20, fbm(x * 0.0047 + 20, z * 0.0047, 3)) * (1 - sand) * (1 - gravel) * smooth(95, 60, b);
    const t = (j * n + i) * 4; out[t] = clay * 255; out[t + 1] = sand * 255; out[t + 2] = gravel * 255; out[t + 3] = rock * 255;
  }
  return { soil: out, soilAt: (i, j, c) => out[((j * n / N | 0) * n + (i * n / N | 0)) * 4 + c] / 255 };
}
// Время хода волны до ближайшего берега и направление от берега: по ним прибой идёт к суше со всех сторон
function shoreField(h, M, noise, WORLD) {
  const n = WORLD > 4000 ? 640 : WORLD > 2000 ? 384 : 256, cell = WORLD / n, T = new Float32Array(n * n).fill(1e9), D = new Float32Array(n * n), heap = [];
  const push = (c) => { let i = heap.length; heap.push(c); while (i) { const p = (i - 1) >> 1; if (T[heap[p]] <= T[c]) break; heap[i] = heap[p]; i = p; } heap[i] = c; };
  const pop = () => { const top = heap[0], c = heap.pop(), m = heap.length; if (!m) return top; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= m) break; if (k + 1 < m && T[heap[k + 1]] < T[heap[k]]) k++; if (T[heap[k]] >= T[c]) break; heap[i] = heap[k]; i = k; } heap[i] = c; return top; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = j * n + i; D[c] = -sampleGrid(h, M, (i + 0.5) * M / n - 0.5, (j + 0.5) * M / n - 0.5); if (D[c] < 0.5) { T[c] = 0; push(c); } }
  while (heap.length) { const c = pop(), x = c % n, y = (c / n) | 0, t = T[c]; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = x + i, Y = y + j; if ((!i && !j) || X < 0 || Y < 0 || X >= n || Y >= n || (Math.abs(i) !== 1 && Math.abs(j) !== 1 && Math.abs(i) + Math.abs(j) !== 1)) continue; const k = Y * n + X, v = Math.sqrt(9.81 * Math.min(16, Math.max(0.6, (D[c] + D[k]) / 2))), s = t + Math.hypot(i, j) * cell / v; if (s < T[k] - 1e-4) { T[k] = s; push(k); } } }
  for (let q = 0; q < 6; q++) { const S = T.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const c = j * n + i; if (D[c] > 1.5) T[c] = S[c] * 0.4 + (S[c - 1] + S[c + 1] + S[c - n] + S[c + n]) * 0.15; } }
  const out = new Uint16Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = j * n + i, a = T[j * n + Math.min(n - 1, i + 1)] - T[j * n + Math.max(0, i - 1)], b = T[Math.min(n - 1, j + 1) * n + i] - T[Math.max(0, j - 1) * n + i], l = Math.hypot(a, b) + 1e-3;
    const amp = (0.55 + 0.45 * smooth(-0.4, 0.5, noise(i * 0.045, j * 0.045))) * (1 - smooth(16, 32, T[c])); out[c * 4] = toHalf(T[c]); out[c * 4 + 1] = toHalf(a / l); out[c * 4 + 2] = toHalf(b / l); out[c * 4 + 3] = toHalf(amp); }
  return { n, data: out };
}

// ver 1: прежний остров, нужен старым сохранениям. ver 2: озеро в кратере, обрывы, пляжи, пороги на реках
// ver 5: тот же архипелаг, но у рек разный расход, притоки, горные озёра и водопады у истоков
// ver 4: архипелаг из четырёх крупных островов; ver 3: два острова в мире 2688 м; ver 1 и 2: один остров
export function generateIsland(N, seed, ver = 5) { if (ver > 3) return build(N, seed, ver, WORLD); const from = ver > 2 ? WORLD_MID : WORLD_OLD; return widen(build(N, seed, ver, from), N, from); }
// Клетка прежней сетки для клетки новой (null: там уже открытое море)
export const spread = (N, M, from) => { const k = WORLD / from; return (i) => { const x = ((i + 0.5) / N - 0.5) * k + 0.5; return x < 0 || x > 1 ? null : Math.min(M - 1.001, Math.max(0, x * M - 0.5)); }; };
export function stretch(src, C, M, N, from, empty) { // двумерная карта из C каналов: M клеток прежнего мира в N клеток нынешнего
  const o = new Float32Array(N * N * C), at = spread(N, M, from), X = Array.from({ length: N }, (_, i) => at(i));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = (j * N + i) * C, x = X[i], y = X[j]; if (x === null || y === null) { for (let c = 0; c < C; c++) o[t + c] = empty[c]; continue; } const a = x | 0, b = y | 0, u = x - a, v = y - b, k = (b * M + a) * C, d = M * C; for (let c = 0; c < C; c++) o[t + c] = (src[k + c] * (1 - u) + src[k + C + c] * u) * (1 - v) + (src[k + d + c] * (1 - u) + src[k + d + C + c] * u) * v; }
  return o;
}
function widen(o, N, from) {
  const sea = [-SEA_DEPTH, SEA_DEPTH, 0, 0], B = new Float32Array(N * N), M = 672, h = new Float32Array(M * M), { n: noise } = makeNoise(rng(99)); o.data = stretch(o.data, 4, N, N, from, sea); o.veg = stretch(o.veg, 4, N, N, from, [0, 0, 0, 0]); for (let k = 0; k < N * N; k++) B[k] = o.data[k * 4];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) h[j * M + i] = sampleGrid(B, N, (i + 0.5) * N / M - 0.5, (j + 0.5) * N / M - 0.5);
  o.shore = shoreField(h, M, noise, WORLD); o.soil = Uint8Array.from(stretch(o.soil, 4, 512, 1024, from, [0, 255, 0, 128])); return o;
}
// Речная сеть: главные реки (от ручьёв до больших) и притоки, которые в них впадают
function network(cand, par, h, M, cell, rand) {
  const out = [], own = new Map(), walk = (c, stop) => { const p = []; let k = c; while (k >= 0 && p.length < 2400) { p.push(k); if (stop?.(k) || h[k] < -2.5) break; k = par[k]; } return p; }, X = (k) => k % M, Y = (k) => (k / M) | 0, far = (a, b, d) => Math.hypot(X(a) - X(b), Y(a) - Y(b)) >= d;
  const size = [150, 95, 120, 60, 34, 48, 22, 12, 28, 9, 16, 7, 11, 18, 6, 8]; // расход в устье, м³/с: длинные реки полноводнее
  for (const { c, end, lake } of cand) {
    if (out.length >= size.length) break; if (out.some((r) => !far(r.raw[0], c, 46) || !far(r.end, end, 40))) continue;
    let raw = walk(c); if (raw.length < 30) continue; const q = size[out.length] * (0.85 + 0.3 * rand()) * (raw.length < 90 ? 0.6 : 1), R = { raw, end, lake, q, adds: [], sons: 0 };
    if (!lake && q > 30) { // горное озеро: ищем вдоль верховья самое ровное место
      const rad = Math.round((24 + 0.09 * q) / cell); let best = 1e9, bi = -1; for (let i = 0; i < raw.length * 0.45; i += 2) { const x = X(raw[i]), y = Y(raw[i]); if (h[raw[i]] < 16) break; let lo = 1e9, hi = -1e9; for (let a = 0; a < 16; a++) { const v = h[clamp(Math.round(y + Math.sin(a * 0.3927) * rad), 0, M - 1) * M + clamp(Math.round(x + Math.cos(a * 0.3927) * rad), 0, M - 1)]; lo = Math.min(lo, v); hi = Math.max(hi, v); } const e = hi - lo + i * 0.05; if (e < best) { best = e; bi = i; } }
      if (best < 24 && raw.length - bi > 40) { R.raw = raw = raw.slice(bi); R.tarn = rad * cell; }
    }
    raw.forEach((k, i) => own.set(k, [R, i])); out.push(R);
  }
  for (const { c, end } of cand) { // острова, которым не досталось реки, получают по ручью
    if (out.length >= size.length + 5) break; if (out.some((r) => !far(r.raw[0], c, 110))) continue; const raw = walk(c); if (raw.length < 30) continue; const R = { raw, end, q: 6 + 12 * rand(), adds: [], sons: 0 }; raw.forEach((k, i) => own.set(k, [R, i])); out.push(R);
  }
  const mains = out.length; for (const { c } of cand) { // притоки: вода с соседних склонов находит ту же долину
    if (out.length >= mains + 14) break; if (own.has(c)) continue; const raw = walk(c, (k) => own.has(k)), last = raw[raw.length - 1], hit = own.get(last); if (!hit || raw.length < 32) continue;
    const [R, at] = hit, T = R.raw.length; if (R.into || R.sons >= 3 || R.q < 14 || at < T * 0.12 || at > T * 0.92 || out.some((r) => !far(r.raw[0], c, 34) || (r.into === R && Math.abs(r.at - at) < 24))) continue;
    const mid = raw[raw.length >> 1]; if (R.raw.some((k, i) => i % 4 === 0 && !far(k, mid, 13)) || out.some((r) => r !== R && r.raw.some((k, i) => i % 4 === 0 && !far(k, mid, 12)))) continue;
    const q = clamp(R.q * (0.10 + 0.14 * rand()), 5, 26); R.sons++; const S = { raw, into: R, at, q, adds: [[0, q]], sons: 0 }; R.adds.push([at, q, 1]); out.push(S);
  }
  for (const R of out) if (!R.into) { let left = R.q; for (const a of R.adds) left -= a[1]; left = Math.max(left, R.q * 0.35); const T = R.raw.length, n = R.q > 60 ? 3 : R.q > 18 ? 2 : 1, own_ = n > 2 ? [0.4, 0.32, 0.28] : n > 1 ? [0.55, 0.45] : [1]; R.adds.unshift(...own_.map((f, i) => [Math.round(i * T * 0.24), left * f])); }
  return out;
}
const bump = (r, R, B, N, l, f) => { const H = N * l / 2, [x0, z0] = r; for (let j = Math.max(1, ((z0 - R + H) / l) | 0); j <= Math.min(N - 2, ((z0 + R + H) / l) | 0); j++) for (let i = Math.max(1, ((x0 - R + H) / l) | 0); i <= Math.min(N - 2, ((x0 + R + H) / l) | 0); i++) f((i + 0.5) * l - H, (j + 0.5) * l - H, j * N + i); };
// Горное озеро: чаша с невысоким валом, река вытекает через прорезь в нём
function tarn(r, B, chan, N, l, fbm) {
  const R = r.tarn, P = r.pts[0], q = r.pts[Math.min(r.pts.length - 1, 5)], dl = Math.hypot(q[0] - P[0], q[1] - P[1]) || 1, x0 = P[0], z0 = P[1], lvl = r.lvl = P[2] + r.D[0] * 0.75;
  bump([x0, z0], R * 2.6, B, N, l, (x, z, k) => { const a = Math.atan2(z - z0, x - x0), d = Math.hypot(x - x0, z - z0) / (R * (1 + 0.34 * fbm(Math.cos(a) * 0.9 + x0, Math.sin(a) * 0.9 + z0, 3))); if (d > 2.6) return; if (d < 1) { B[k] = lvl - 0.2 - 5.5 * (1 - d * d); chan[k] = Math.min(chan[k], 0.9 + 0.4 * d); return; }
    const rim = lvl + 1.5 + 1.6 * fbm(x * 0.05, z * 0.05, 2), lo = rim * (1 - smooth(1.35, 2.5, d)) + B[k] * smooth(1.35, 2.5, d), hi = lvl + (d - 1) * R * 0.42 + 0.6; B[k] = Math.min(Math.max(B[k], lo), Math.max(hi, lo)); });
}
// Исток из скалы: вода бьёт из расщелины и падает в чашу, откуда начинается ручей
function crag(r, B, chan, N, l, fbm) {
  let P = r.pts[2]; const q = r.pts[Math.min(r.pts.length - 1, 9)], L = Math.hypot(P[0] - q[0], P[1] - q[1]) || 1, ux = (P[0] - q[0]) / L, uz = (P[1] - q[1]) / L, k0 = clamp(0.62 + r.q * 0.012, 0.65, 1.4); if (r.tarn) P = [P[0] + ux * r.tarn * 0.72, P[1] + uz * r.tarn * 0.72, r.lvl - 1]; /* над озером: водопад падает прямо в него */ const bed = P[2], lip = bed + 6.5 * k0, top = bed + 13 * k0, half = Math.max(4 * k0, 0.8 * l), a0 = Math.max(6, 1.2 * l), a1 = a0 + Math.max(9, 2 * l);
  r.source = { x: P[0] + ux * (a0 + a1) / 2, z: P[1] + uz * (a0 + a1) / 2, cx: P[0] + ux * a0, cz: P[1] + uz * a0 };
  bump([P[0] + ux * a1, P[1] + uz * a1], 46 * k0 + l, B, N, l, (x, z, k) => { const a = (x - P[0]) * ux + (z - P[1]) * uz, s = -(x - P[0]) * uz + (z - P[1]) * ux, d = Math.hypot((a - a1) / (a1 - a0 + 8), s / (17 * k0 + half)) + 0.35 * fbm(x * 0.06, z * 0.06, 3), c = smooth(1.25, 0.75, d); if (a > a0 - l * 0.3 && c > 0) B[k] = Math.max(B[k], B[k] + (top + 5 * fbm(x * 0.09 + 7, z * 0.09, 2) - B[k]) * c);
    if (Math.abs(s) < half && a > a0 - l * 0.4 && a < a1) { B[k] = lip - (a1 - a) * -0.03; chan[k] = Math.min(chan[k], 0.7); } else if (Math.hypot(a, s) < a0 + 2) { const y = bed - 0.9 + Math.max(0, Math.hypot(a, s) - 3) ** 2 * 0.06; if (y < B[k]) { B[k] = y; chan[k] = Math.min(chan[k], 0.9); } } });
}
function build(N, seed, ver, WORLD) {
  const rand = rng(seed), { fbm, ridge, n: noise } = makeNoise(rand);
  const V3 = ver > 2, V4 = ver > 3, V5 = ver > 4, M = V4 ? 1024 : V3 ? 672 : 448, cell = WORLD / M, h = new Float32Array(M * M), H = WORLD / 2;
  // главный массив, два соседних хребта и россыпь островков
  const ma = rand() * 6.28, C = [[Math.cos(ma) * 110, Math.sin(ma) * 110, 190, 1], [Math.cos(ma + 2.3) * 270, Math.sin(ma + 2.3) * 270, 120, 0.62], [Math.cos(ma + 4.2) * 290, Math.sin(ma + 4.2) * 290, 105, 0.5]];
  // большой мир: главный остров сдвинут в одну сторону, напротив через пролив стоит второй
  const off = V4 ? 640 : 225, mx = V3 ? -Math.cos(ma + 0.6) * off : 0, mz = V3 ? -Math.sin(ma + 0.6) * off : 0, S2 = [Math.cos(ma + 0.6) * 760, Math.sin(ma + 0.6) * 760, 285 + rand() * 45];
  const lands = []; // крупные острова архипелага: место, радиус, высота
  if (V4) {
    const D = ma + 0.6, put = (a, d, R, k) => { const x = Math.cos(D + a) * d, z = Math.sin(D + a) * d; lands.push([x, z, R, k]); return [x, z]; }, side = rand() < 0.5 ? 1 : -1;
    const [ax, az] = put(0, 1480, 640 + rand() * 60, 0.62), [bx, bz] = put(1.45 * side, 1650, 430 + rand() * 60, 0.5), [cx, cz] = put(-1.5 * side, 1740, 300 + rand() * 50, 0.42);
    C.length = 0; C.push([mx, mz, 260, 1.3], [mx + Math.cos(ma + 2.3) * 560, mz + Math.sin(ma + 2.3) * 560, 165, 0.7]); for (let i = 0; i < 7; i++) { const a = ma + 3.1 + i * 0.75 + rand() * 0.4, d = 380 + rand() * 480; C.push([mx + Math.cos(a) * d, mz + Math.sin(a) * d, 90 + rand() * 90, 0.35 + rand() * 0.5]); }
    C.push([ax + 60, az - 80, 190, 1.05], [ax - 260, az + 190, 110, 0.6], [bx, bz, 140, 0.95], [cx + 30, cz, 95, 0.9]);
  } else if (V3) { for (const c of C) { c[0] = c[0] * 1.35 + mx; c[1] = c[1] * 1.35 + mz; } C[0][2] = 215; C[1][2] = 135; C[2][2] = 130; C.push([Math.cos(ma + 3.3) * 430 + mx, Math.sin(ma + 3.3) * 430 + mz, 95, 0.55], [Math.cos(ma + 1.2) * 330 + mx, Math.sin(ma + 1.2) * 330 + mz, 90, 0.42], [S2[0] + 30, S2[1] - 40, 115, 0.8]); }
  const isles = Array.from({ length: V4 ? 44 : V3 ? 15 : 7 }, () => { const q = rand() * 6.283, d = V4 ? 700 + Math.sqrt(rand()) * 1480 : (V3 ? 790 : 560) + rand() * (V3 ? 290 : 150); return [Math.cos(q) * d, Math.sin(q) * d, 26 + rand() * (V4 ? 62 : 44)]; });
  const V2 = ver > 1, K = C[1], crater = { x: K[0], z: K[1], r: V4 ? 74 + (seed % 7) * 4 : 44 + (seed % 7) * 2.5, d: 1e9, k: 0, bowl: [] };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = (i + 0.5) * cell - H, z = (j + 0.5) * cell - H;
    const wx = x + 120 * fbm(x * 0.0026 + 3, z * 0.0026, 4), wz = z + 120 * fbm(x * 0.0026, z * 0.0026 + 8, 4);
    let e = 1 - (Math.hypot(wx - mx, (wz - mz) * 1.08) / (V3 ? 735 : 545)) * (1 + (V3 ? 0.70 : 0.62) * fbm(wx * (V3 ? 0.0030 : 0.0036) + 40, wz * (V3 ? 0.0030 : 0.0036), 5));
    if (V4) {
      e = 1.35 * (1 - Math.hypot(wx - mx, (wz - mz) * 1.08) / 1180 * (1 + 0.72 * fbm(wx * 0.0021 + 40, wz * 0.0021, 6)));
      for (const q of lands) { const d = Math.hypot(wx - q[0], wz - q[1]) / q[2]; if (d > 2.2) continue; const e2 = 1 - d * (1 + 0.65 * fbm(wx * 0.0040 + q[2], wz * 0.0040, 5)); e = Math.max(e, e2 > 0 ? e2 * q[3] : e2 * 0.6); }
    } else if (V3) { const e2 = 1 - Math.hypot(wx - S2[0], wz - S2[1]) / S2[2] * (1 + 0.6 * fbm(wx * 0.005 + 140, wz * 0.005, 5)); e = Math.max(e, e2 > 0 ? e2 * 0.6 : e2 * 0.5); }
    let y;
    if (e < 0) y = -SEA_DEPTH * smooth(0, 0.62, -e) - 9 * Math.min(-e, 0.08) / 0.08 * 0.35;
    else {
      const hill = 0.5 + fbm(wx * 0.0062, wz * 0.0062, 6); let mt = 0; for (const c of C) mt = Math.max(mt, c[3] * Math.exp(-(((wx - c[0]) ** 2 + (wz - c[1]) ** 2) / (2 * c[2] * c[2]))));
      y = 24 * e * smooth(0, 0.12, e) + 9 * e + 24 * smooth(0.05, 0.4, e) * hill + smooth(0.06, 0.42, e) * mt * (28 + 128 * ridge(wx * 0.0036 + 9, wz * 0.0036, 6));
      if (V2) {
        const coast = smooth(-0.12, 0.22, fbm(x * 0.0042 + 90, z * 0.0042, 3)), low = 1 - smooth(0.05, 0.16, e); // где берег обрывистый, а где пляж
        y = y * (1 - low * (1 - coast) * 0.55) + coast * smooth(0.012, 0.034, e) * low * (9 + 9 * ridge(x * 0.008, z * 0.008 + 60, 3));
        const bench = smooth(0.02, 0.3, fbm(wx * 0.005 + 130, wz * 0.005, 3)) * smooth(22, 40, y); if (bench > 0) { const st = 13 + 3 * Math.sin(wx * 0.01), f = y / st + 0.25 * fbm(x * 0.02, z * 0.02, 2), q = Math.floor(f); y += bench * 0.8 * ((q + smooth(0.55, 0.95, f - q) - f) * st); } // уступы слоистых скал
        const d = Math.hypot(wx - crater.x, wz - crater.z) / crater.r; if (d < crater.d) { crater.d = d; crater.k = j * M + i; } if (d < 2.4) { const rim = 46 + 9 * fbm(x * 0.013, z * 0.013 + 20, 3), bowl = d < 1 ? rim - 15 * (1 - d * d) : rim - 7 * (d - 1); y += (bowl - y) * (1 - smooth(1.1, 2.4, d)); if (d < 1.15) crater.bowl.push([j * M + i, bowl]); }
      }
    }
    for (const q of isles) { const ix = wx - q[0]; if (ix > 260 || ix < -260) continue; const r = Math.hypot(ix, wz - q[1]) / q[2]; if (r < 2.6) { const p = (1 - r * (0.9 + 0.5 * fbm(x * 0.02, z * 0.02 + 30, 3))) * q[2] * 0.42; const v = p > 0 ? p * (0.5 + 0.9 * ridge(x * 0.012, z * 0.012 + 4, 4)) : p * 0.8; y = Math.max(y, v); } }
    const edge = Math.max(Math.abs(x), Math.abs(z)) / H, k = smooth(0.84, 0.95, edge);
    h[j * M + i] = y * (1 - k) - SEA_DEPTH * k;
  }
  droplets(h, M, V4 ? 720000 : V3 ? 330000 : V2 ? 170000 : 130000, rand); for (const [k, y] of crater.bowl) h[k] = Math.min(h[k], y); // промытые наносы не должны засыпать озеро

  // Реки: истоки в горах, путь до моря
  const [par, level] = floodParents(h, M), rivers = [];
  const cand = [];
  for (let t = 0; t < (V4 ? 60000 : V3 ? 30000 : 14000); t++) {
    const c = (rand() * M * M) | 0; if (h[c] < 24 || h[c] > (V4 ? 170 : 120)) continue;
    let k = c, len = 0; while (par[k] >= 0 && h[k] > -1) { k = par[k]; len++; }
    cand.push({ c, len, end: k });
  }
  cand.sort((a, b) => b.len - a.len);
  if (V2) { let c = -1, best = 1e9; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = j * M + i, d = Math.hypot(i - crater.k % M, j - (crater.k / M | 0)) * cell; if (d < crater.r * 0.8 && level[k] - h[k] > 2.5 && h[k] < best) { best = h[k]; c = k; } } if (c >= 0) { let k = c; while (par[k] >= 0 && h[k] > -1) k = par[k]; cand.unshift({ c, len: 0, end: k, lake: true }); } } // первая река вытекает из озера
  const heads = V5 ? network(cand, par, h, M, cell, rand) : []; // реки с притоками, у каждой свой расход
  for (const q of heads) course(q);
  if (!V5) for (const { c, end, lake } of cand) {
    if (rivers.length >= (V4 ? 30 : V3 ? 14 : 9)) break;
    const x = c % M, y = (c / M) | 0, ex = end % M, ey = (end / M) | 0;
    if (rivers.some((r) => Math.hypot(r.x - x, r.y - y) < (V4 ? 42 : 34) || Math.hypot(r.ex - ex, r.ey - ey) < (V4 ? 36 : 30))) continue;
    let k = c, pts = [];
    while (k >= 0 && pts.length < 2400) { pts.push([(k % M) + 0.5, ((k / M) | 0) + 0.5, h[k]]); if (h[k] < -2.5) break; k = par[k]; }
    if (pts.length < 30) continue;
    // плавные изгибы
    for (let s = 0; s < 10; s++) for (let i = 1; i < pts.length - 1; i++) for (const a of [0, 1]) pts[i][a] = pts[i][a] * 0.5 + (pts[i - 1][a] + pts[i + 1][a]) * 0.25;
    if (V2) { // извилины на равнине, русло не выше самого низкого берега, на крутизне вода падает ступенями
      const T_ = pts.length, S = pts.map((p) => p.slice()), ph = rand() * 6.28; let bed = 1e9, ds = 0, end = false;
      for (let i = 1; i < T_ - 1; i++) { const a = S[Math.max(0, i - 6)], b = S[Math.min(T_ - 1, i + 6)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, fall = Math.abs(a[2] - b[2]) / (l * cell), am = 3.4 * smooth(0.10, 0.02, fall) * smooth(0, 25, i) * smooth(T_ - 1, T_ - 18, i), o = am * Math.sin(ph + i * 0.115 + 1.3 * Math.sin(i * 0.031)); pts[i][0] += -dz / l * o; pts[i][1] += dx / l * o; }
      pts = pts.map(([a, b], i) => { const p = pts[Math.max(0, i - 2)], q = pts[Math.min(T_ - 1, i + 2)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, k = Math.min(M - 1, b | 0) * M + Math.min(M - 1, a | 0); let g = Math.max(sampleGrid(h, M, a - 0.5, b - 0.5), level[k] - 0.2);
        const inLake = level[k] - h[k] > 0.8; if (!inLake) for (const s of [-1.6, 1.6]) g = Math.min(g, sampleGrid(h, M, a - 0.5 - dz / l * s, b - 0.5 + dx / l * s) + 0.7);
        bed = Math.min(bed - 0.012, g - (inLake ? 1.7 : 1.9)); ds = i > 4 ? Math.max(0, (S[i - 4][2] - S[Math.min(T_ - 1, i + 4)][2]) / (8 * cell)) : 0; let y = bed; const m = smooth(0.12, 0.26, ds) * smooth(3, 9, bed); if (m > 0) { const f = bed / 4.5, q0 = Math.floor(f); y += m * (q0 + smooth(0.72, 1, f - q0) - f) * 4.5; } return [a * cell - H, b * cell - H, y]; });
      let lo = 1e9; for (const p of pts) p[2] = lo = Math.min(lo - 0.004, p[2]);
      rivers.push({ x, y, ex, ey, pts, lake }); continue;
    }
    let bed = 1e9;
    pts = pts.map(([a, b]) => { bed = Math.min(bed - 0.012, sampleGrid(h, M, a - 0.5, b - 0.5) - 0.7); return [a * cell - WORLD / 2, b * cell - WORLD / 2, bed]; });
    rivers.push({ x, y, ex, ey, pts });
  }

  function course(R) { // русло: изгибы, уклон, водопады; ширина и глубина растут с расходом
    let pts = R.raw.map((k) => [(k % M) + 0.5, ((k / M) | 0) + 0.5, h[k]]); const T_ = pts.length, up = R.into, J = up?.pts[R.at];
    if (J) { const e = [J[0] / cell + M / 2, J[1] / cell + M / 2], b = 14; for (let i = Math.max(1, T_ - b); i < T_; i++) { const t = smooth(T_ - b, T_ - 1, i); pts[i][0] += (e[0] - pts[i][0]) * t; pts[i][1] += (e[1] - pts[i][1]) * t; } }
    for (let s = 0; s < 10; s++) for (let i = 1; i < T_ - 1; i++) for (const a of [0, 1]) pts[i][a] = pts[i][a] * 0.5 + (pts[i - 1][a] + pts[i + 1][a]) * 0.25;
    R.Q = Float32Array.from({ length: T_ }, (_, i) => { let q = 0; for (const [at, add] of R.adds) q += add * smooth(at - 6, at + 6, i + (at ? 0 : 99)); return q; });
    R.W = R.Q.map((q, i) => Math.max(1.5 * WORLD / N, 3.1 * q ** 0.41) * (up ? 1 : 1 + 0.5 * smooth(T_ - 34, T_, i))); R.D = R.Q.map((q) => 1.55 + 0.15 * q ** 0.55);
    const S = pts.map((p) => p.slice()), ph = rand() * 6.28, st = 4.5 + Math.min(8, R.q * 0.075); let bed = 1e9;
    for (let i = 1; i < T_ - 1; i++) { const a = S[Math.max(0, i - 6)], b = S[Math.min(T_ - 1, i + 6)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, fall = Math.abs(a[2] - b[2]) / (l * cell), am = (3.2 + 0.09 * R.W[i]) * smooth(0.10, 0.02, fall) * smooth(0, 25, i) * smooth(T_ - 1, T_ - 18, i), o = am * Math.sin(ph + i * 0.115 / (1 + R.W[i] * 0.02) + 1.3 * Math.sin(i * 0.031)); pts[i][0] += -dz / l * o; pts[i][1] += dx / l * o; }
    pts = pts.map(([a, b], i) => { const p = pts[Math.max(0, i - 2)], q = pts[Math.min(T_ - 1, i + 2)], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1, k = Math.min(M - 1, b | 0) * M + Math.min(M - 1, a | 0), w = R.W[i] / cell; let g = Math.max(sampleGrid(h, M, a - 0.5, b - 0.5), level[k] - 0.2);
      const inLake = level[k] - h[k] > 0.8; if (!inLake) for (const s of [-w, w]) g = Math.min(g, sampleGrid(h, M, a - 0.5 - dz / l * s, b - 0.5 + dx / l * s) + 0.7);
      bed = Math.min(bed - 0.012, g - (inLake ? 1.7 : R.D[i])); const ds = i > 4 ? Math.max(0, (S[i - 4][2] - S[Math.min(T_ - 1, i + 4)][2]) / (8 * cell)) : 0; let y = bed; const m = smooth(0.12, 0.26, ds) * smooth(3, 9, bed); if (m > 0) { const f = bed / st, q0 = Math.floor(f); y += m * (q0 + smooth(0.76, 1, f - q0) - f) * st; } return [a * cell - H, b * cell - H, y]; });
    let lo = 1e9; for (const p of pts) p[2] = lo = Math.min(lo - 0.004, p[2]); if (J) pts.forEach((p, i) => { p[2] = Math.max(p[2], J[2] + (T_ - 1 - i) * 0.006); });
    R.pts = pts; rivers.push(R);
  }

  // Перенос на сетку симуляции
  const l = WORLD / N, B = new Float32Array(N * N), chan = new Float32Array(N * N).fill(1e3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * M - 0.5, v = ((j + 0.5) / N) * M - 0.5;
    let s = 0; for (const [a, b] of [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) s += sampleGrid(h, M, u + a, v + b);
    const x = (i + 0.5) * l, z = (j + 0.5) * l; s /= 4;
    B[j * N + i] = s + fbm(x * 0.09, z * 0.09, 3) * 0.9 * smooth(0.5, 12, s);
  }
  if (V5) for (const r of rivers) if (r.tarn) tarn(r, B, chan, N, l, fbm);
  rivers.forEach((r) => {
    const T = r.pts.length;
    for (let q = 0; q < T - 1; q++) {
      const [ax, az, ab] = r.pts[q], [bx, bz, bb] = r.pts[q + 1];
      const w = V5 ? r.W[q] : V2 ? Math.max(3.3, 1.5 * l) + 3.6 * (q / T) : 3.4 + 5.2 * (q / T), dep = V5 ? r.D[q] : V2 ? 1.9 : 1.5, R = V5 ? 36 + w : V2 ? 40 : 28;
      const i0 = Math.max(0, ((Math.min(ax, bx) - R + WORLD / 2) / l) | 0), i1 = Math.min(N - 1, ((Math.max(ax, bx) + R + WORLD / 2) / l) | 0);
      const j0 = Math.max(0, ((Math.min(az, bz) - R + WORLD / 2) / l) | 0), j1 = Math.min(N - 1, ((Math.max(az, bz) + R + WORLD / 2) / l) | 0);
      const vx = bx - ax, vz = bz - az, vv = vx * vx + vz * vz + 1e-6;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * l - WORLD / 2, z = (j + 0.5) * l - WORLD / 2;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / vv, 0, 1), d = Math.hypot(x - ax - vx * t, z - az - vz * t);
        const bed = ab + (bb - ab) * t, k = j * N + i;
        const y = d < w ? bed + dep * (d / w) ** 2 : V2 ? bed + dep + (d - w) * 0.30 + (d - w) ** 2 * 0.012 : bed + dep + (d - w) * 0.62; // в новой версии вокруг русла пологая долина
        if (y < B[k]) B[k] = y;
        chan[k] = Math.min(chan[k], d / w);
      }
    }
  });

  if (V5) for (const r of rivers) if (!r.lake) crag(r, B, chan, N, l, fbm); // после русел: иначе долина срежет скалу
  // Чаша у истока: родник бьёт из углубления, а не растекается по склону
  if (V2 && !V5) for (const r of rivers) { if (r.lake) continue; const [ax, az, ab] = r.pts[3], R = 9; for (let j = Math.max(0, ((az - R + H) / l) | 0); j <= Math.min(N - 1, ((az + R + H) / l) | 0); j++) for (let i = Math.max(0, ((ax - R + H) / l) | 0); i <= Math.min(N - 1, ((ax + R + H) / l) | 0); i++) { const d = Math.hypot((i + 0.5) * l - H - ax, (j + 0.5) * l - H - az), k = j * N + i, y = ab - 0.7 + Math.max(0, d - 2) ** 2 * 0.085; if (d < R && y < B[k]) { B[k] = y; if (d < 6) chan[k] = Math.min(chan[k], 1); } } }
  // Озёра полны с самого начала: вода стоит до самого низкого края
  let fill = null; const Q = N >> 1; if (V2) { const b = new Float32Array(Q * Q); for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const k = j * 2 * N + i * 2; b[j * Q + i] = Math.min(B[k], B[k + 1], B[k + N], B[k + N + 1]); } const [, lv] = floodParents(b, Q); fill = lv; for (let k = 0; k < Q * Q; k++) if (lv[k] - b[k] < 0.35 || lv[k] < 0.5) fill[k] = -1e9; else if (lv[k] > 12 && lv[k] - b[k] > 1) fill[k] += lv[k] - b[k] > 4 ? 1.9 : 0.45; }
  const { soil: soilMap, soilAt } = soils(B, chan, N, seed, WORLD, V5), F = V4 ? 4 : V3 ? 1.9 : 1, tries = V4 ? 9 : V3 ? 2.2 : 1;

  // Почва: толще на пологом, на кручах голая скала
  const data = new Float32Array(N * N * 4), veg = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, b = B[k];
    const gx = (B[j * N + Math.min(N - 1, i + 1)] - B[j * N + Math.max(0, i - 1)]) / (2 * l);
    const gz = (B[Math.min(N - 1, j + 1) * N + i] - B[Math.max(0, j - 1) * N + i]) / (2 * l);
    const sl = Math.hypot(gx, gz);
    let soil = 9 * (1 - smooth(0.45, 0.85, sl)) * (1 - 0.6 * smooth(35, 75, b));
    if (chan[k] < 1.3) soil = Math.min(soil, V2 && sl > 0.16 ? 0.15 : V2 ? 1.2 : 0.5);
    const inR = chan[k] < 0.8 && b > -0.5;
    data[k * 4] = b; data[k * 4 + 1] = Math.max(-b, 0, inR ? 0.5 : 0, fill ? fill[(j >> 1) * Q + (i >> 1)] - b : 0); data[k * 4 + 3] = soil;
    veg[k * 4] = smooth(1.6, 3.4, b + noise(i * 0.05, j * 0.05)) * smooth(0.2, 1.4, soil) * smooth(1.0, 1.5, chan[k]) * (V2 ? (1 - 0.9 * soilAt(i, j, 1)) * (data[k * 4 + 1] > 0.05 ? 0 : 1) : 1);
  }

  // Деревья
  const trees = [];
  for (let t = 0; t < 110000 * tries && trees.length < 9000 * F; t++) {
    const x = (rand() - 0.5) * WORLD * 0.84, z = (rand() - 0.5) * WORLD * 0.84;
    const i = ((x / WORLD + 0.5) * N) | 0, j = ((z / WORLD + 0.5) * N) | 0, k = j * N + i, b = B[k];
    if (b < 1.9 || chan[k] < 1.7 || data[k * 4 + 3] < 2.5 || (V2 && data[k * 4 + 1] > 0.02)) continue;
    const palm = b < 5.5 + noise(x * 0.03, z * 0.03) * 2;
    const dens = palm ? 0.22 : smooth(-0.05, 0.35, fbm(x * 0.009 + 70, z * 0.009, 4)) * 1.1 + 0.015;
    if (rand() > dens) continue;
    if (b > 118) continue; trees.push({ x, z, b, palm, s: 0.7 + rand() * 0.65, r: rand() * 6.283 });
  }
  // Виды деревьев, кусты и валуны берут свой генератор, чтобы старые сохранения не съехали
  const rb = rng(seed ^ 0x51ab), slopeAt = (k) => Math.hypot(B[k + 1] - B[k - 1], B[k + N] - B[k - N]) / (2 * l), at = (x, z) => ((z / WORLD + 0.5) * N | 0) * N + ((x / WORLD + 0.5) * N | 0);
  for (const t of trees) t.kind = t.palm ? 'palm' : rb() < 0.10 + 0.75 * smooth(34, 7, t.b + noise(t.x * 0.02, t.z * 0.02) * 16) ? 'leaf' : 'fir';
  const bushes = [], rocks = [];
  for (let t = 0; t < 40000 * F && bushes.length < 5000 * F; t++) { const x = (rb() - 0.5) * WORLD * 0.84, z = (rb() - 0.5) * WORLD * 0.84, k = at(x, z); if (B[k] < 2.8 || chan[k] < 1.5 || data[k * 4 + 3] < 1.5 || (V2 && data[k * 4 + 1] > 0.02) || rb() > 0.12 + smooth(-0.1, 0.3, fbm(x * 0.02 + 11, z * 0.02, 3))) continue; bushes.push({ x, z, b: B[k], s: 0.6 + rb() * 0.9, r: rb() * 6.283 }); }
  for (let t = 0; t < 110000 * tries && rocks.length < 2300 * F; t++) { const x = (rb() - 0.5) * WORLD * 0.84, z = (rb() - 0.5) * WORLD * 0.84, k = at(x, z), b = B[k]; if (b < -4) continue; const sl = slopeAt(k), river = chan[k] > 0.75 && chan[k] < 1.9, shore = b < 1.6; if (rb() > (river ? 0.5 : shore ? 0.05 : 0.012 + 0.22 * smooth(0.45, 0.8, sl))) continue; const s = (river ? 0.25 : 0.35) + Math.pow(rb(), 3.2) * (river ? 1.2 : 3.4); rocks.push({ x, z, s, r: rb() * 6.283, sx: 0.8 + rb() * 0.6, sy: 0.55 + rb() * 0.45, sz: 0.8 + rb() * 0.5 }); }
  // Россыпи: осыпи под обрывами, валуны у рек, глыбы на берегу. Свой генератор, остальное от них не меняется
  const rc = rng(seed ^ 0x77e1), more = [], lone = (x, z, s) => { if (Math.abs(x) > WORLD * 0.45 || Math.abs(z) > WORLD * 0.45 || B[at(x, z)] < -5 || slopeAt(at(x, z)) > 0.62) return; more.push({ x, z, s, r: rc() * 6.283, sx: 0.8 + rc() * 0.55, sy: 0.55 + rc() * 0.5, sz: 0.8 + rc() * 0.5 }); };
  for (let t = 0, n = 0; t < (V4 ? 360000 : 90000) && n < 430 * F && more.length < (V4 ? 5400 : 3900); t++) { const x = (rc() - 0.5) * WORLD * 0.84, z = (rc() - 0.5) * WORLD * 0.84, k = at(x, z), b = B[k]; if (b < -2.5) continue; const sl = slopeAt(k), river = chan[k] > 0.5 && chan[k] < 1.6 && b > 2, shore = b < 1.8, cliff = sl > 0.6;
    if (rc() > (cliff ? 0.5 : river ? 0.35 : shore ? 0.10 : 0.006)) continue; n++; const big = cliff ? 2.6 : river ? 1.5 : shore ? 3.6 : 2.8, m = 4 + rc() * 9 | 0, gx = (B[k + 1] - B[k - 1]) / (2 * l), gz = (B[k + N] - B[k - N]) / (2 * l), g = Math.hypot(gx, gz) || 1;
    for (let i = 0; i < m; i++) { const a = rc() * 6.283, d = i ? (1.2 + rc() * 2.2) * big : 0, run = cliff ? rc() * 16 : 0; /* под обрывом камни скатились вниз */ lone(x + Math.cos(a) * d - gx / g * run, z + Math.sin(a) * d - gz / g * run, i ? big * (0.12 + 0.45 * rc() ** 2.2) : big * (0.45 + 0.55 * rc())); } }
  // Скальные столбы и останцы: группы на лугах и торчащие из моря у берега
  if (V4) for (let t = 0, n = 0; t < 60000 && n < 150; t++) { const x = (rc() - 0.5) * WORLD * 0.84, z = (rc() - 0.5) * WORLD * 0.84, b = B[at(x, z)], sea = b < 0.5; if (b < -7 || b > 90 || chan[at(x, z)] < 3 || rc() > (sea ? 0.35 : 0.05)) continue; n++; const m = 2 + rc() * 5 | 0, big = 2.6 + rc() * 4.2; for (let i = 0; i < m; i++) { const a = rc() * 6.283, d = i ? big * (0.8 + rc() * 1.6) : 0, L = more.length; lone(x + Math.cos(a) * d, z + Math.sin(a) * d, i ? big * (0.25 + 0.5 * rc()) : big); if (more.length > L) more[L].k = rc() < 0.75 ? 3 : 1; } }
  const springs = V5 ? rivers.flatMap((r, id) => { // исток и скрытые ключи по пути: ниже по течению воды больше
    const o = r.source, big = r.q > 25 ? 1.4 : 1; if (o) for (let a = 0; a < 15; a++) { const q = a / 15 * 6.283 + rb() * 0.4, d = (6.5 + rb() * 9) * big, s = 0.5 + rb() ** 1.7 * 2.3 * big, x = o.cx + Math.cos(q) * d, z = o.cz + Math.sin(q) * d; if (chan[at(x, z)] > 0.9) rocks.push({ x, z, s, r: rb() * 6.283, sx: 0.85 + rb() * 0.4, sy: 0.6 + rb() * 0.5, sz: 0.85 + rb() * 0.4 }); }
    return r.adds.filter((a) => !a[2]).map(([i, q], n) => { const p = r.pts[Math.min(r.pts.length - 1, i || 3)], s = !n && o ? o : { x: p[0], z: p[1] }; return { x: s.x, z: s.z, r: n || r.lake ? 9 : 4 + 0.05 * q, q, own: false, lake: !!r.lake, riv: id, hid: n > 0 || !!r.lake }; }); }) : rivers.map((r) => { const p = r.pts[3]; if (V2 && !r.lake) for (let a = 0, n = 9; a < n; a++) { const q = a / n * 6.283 + rb() * 0.5, d = 5.6 + rb() * 2.2, s = 0.35 + rb() ** 2 * 1.1, x = p[0] + Math.cos(q) * d, z = p[1] + Math.sin(q) * d; if (chan[at(x, z)] > 0.55) rocks.push({ x, z, s, r: rb() * 6.283, sx: 0.85 + rb() * 0.4, sy: 0.6 + rb() * 0.4, sz: 0.85 + rb() * 0.4 }); } /* камни вокруг чаши */ return { x: p[0], z: p[1], r: V2 ? 4 : 5.5, q: r.lake ? 13 : V2 ? 8 + 5 * rb() : 14, own: false, lake: !!r.lake }; });
  // Берега и дно рек из рыхлого грунта: река может сменить русло, скала остаётся на водопадах. Идёт после деревьев, чтобы они стояли на прежних местах
  if (V5) for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i, b = B[k]; if (chan[k] >= 2.4 || b <= 0) continue; const sl = Math.hypot(B[k + 1] - B[k - 1], B[k + N] - B[k - N]) / (2 * l), soil = 4 * (1 - smooth(0.75, 1.15, sl)) * (1 - 0.5 * smooth(70, 120, b)); if (soil <= data[k * 4 + 3]) continue; data[k * 4 + 3] = soil;
    if (data[k * 4 + 1] <= 0.05) veg[k * 4] = Math.max(veg[k * 4], smooth(1.6, 3.4, b + noise(i * 0.05, j * 0.05)) * smooth(0.2, 1.4, soil) * smooth(1.0, 1.5, chan[k]) * (1 - 0.9 * soilAt(i, j, 1)));
  }
  // Точка старта пешком: берег, самая пологая суша рядом с устьем
  let start = { x: 0, z: 0 };
  if (rivers[0]) { const p = rivers[0].pts[Math.floor(rivers[0].pts.length * 0.78)]; let best = 1e9;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; if (B[k] < 3 || B[k] > 12 || chan[k] < 2.2) continue;
      const x = (i + 0.5) * l - WORLD / 2, z = (j + 0.5) * l - WORLD / 2, sl = Math.abs(B[k + 1] - B[k - 1]) + Math.abs(B[k + N] - B[k - N]);
      const s = Math.hypot(x - p[0], z - p[1]) + sl * 25; if (s < best) { best = s; start = { x, z, tx: p[0], tz: p[1] }; } } }
  const shore = shoreField(h, M, noise, WORLD);
  const open = (l) => l.filter((t) => Math.hypot(t.x - start.x, t.z - start.z) > 9); // у места старта ничего не загораживает вид
  // на гребнях и у обрывов грунт сразу осыпается, дерево там стояло бы криво
  const firm = (t) => { const k = at(t.x, t.z); for (const [d, r] of [[1, 1], [-1, 1], [N, 1], [-N, 1], [N + 1, 1.414], [N - 1, 1.414], [1 - N, 1.414], [-N - 1, 1.414]]) if (Math.abs(B[k + d] - B[k]) > 0.85 * r * l) return false; return true; };
  // Форма (0 валун, 1 глыба, 2 плита, 3 столб, 4 обломок) и порода (0 гранит, 1 базальт, 2 известняк, 3 песчаник, 4 кварц) каждого камня
  const rs = rng(seed ^ 0x2b91), all = [...rocks.filter((t) => slopeAt(at(t.x, t.z)) < 0.75), ...more.filter((t) => Math.hypot(t.x - start.x, t.z - start.z) > 12)].slice(0, 16384);
  for (const t of all) { const k = at(t.x, t.z), wetRock = chan[k] < 2, u = rs(), v = rs(), so = soilAt(k % N, k / N | 0, 3) + (rs() - 0.5) * 0.12; t.k ??= wetRock ? (u < 0.75 ? 0 : u < 0.9 ? 2 : 1) : u < 0.36 ? 0 : u < 0.58 ? 1 : u < 0.76 ? 2 : u < 0.93 ? 4 : 3;
    t.m = v < 0.06 ? 4 : v < 0.24 ? rs() * 4 | 0 : so < 0.2 ? 2 : so < 0.5 ? 3 : so < 0.8 ? 1 : 0; if (t.k === 1) t.sy *= 1.15; if (t.k === 2) { t.sx *= 1.35; t.sz *= 1.2; t.sy = 0.26 + 0.14 * rs(); } if (t.k === 3) { t.sx *= 0.62; t.sz *= 0.62; t.sy = 1.5 + 0.9 * rs(); } if (t.k === 4) { t.sx *= 1.1; t.sy *= 1.2; } }
  return { ver, soil: soilMap, shore, data, veg, trees: open(trees).filter(firm), bushes: open(bushes), rocks: all, springs, start, rivers };
}
