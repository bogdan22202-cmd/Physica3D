// Генерация острова на процессоре: рельеф, русла рек, слой почвы, деревья.
export const WORLD = 768;       // размер мира, м
export const SEA_DEPTH = 16;    // глубина моря у края, м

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
  const p = new Uint8Array(512), g = new Float32Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) { p[i] = base[i & 255]; g[i] = (p[i] / 256) * Math.PI * 2; }
  const grad = (h, x, y) => Math.cos(g[h]) * x + Math.sin(g[h]) * y;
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
  return par;
}

export function generateIsland(N, seed) {
  const rand = rng(seed), { fbm, ridge, n: noise } = makeNoise(rand);
  const M = 256, cell = WORLD / M, h = new Float32Array(M * M);
  const ma = rand() * 6.28, mx = Math.cos(ma) * 55, mz = Math.sin(ma) * 55;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = (i + 0.5) * cell - WORLD / 2, z = (j + 0.5) * cell - WORLD / 2;
    const wx = x + 60 * fbm(x * 0.006 + 3, z * 0.006, 3), wz = z + 60 * fbm(x * 0.006, z * 0.006 + 8, 3);
    const e = 1 - (Math.hypot(wx, wz * 1.08) / 285) * (1 + 0.42 * fbm(wx * 0.0085 + 40, wz * 0.0085, 4));
    let y;
    if (e < 0) y = -SEA_DEPTH * smooth(0, 0.42, -e) - 6 * Math.min(-e, 0.1);
    else {
      const hill = 0.5 + fbm(wx * 0.011, wz * 0.011, 5);
      const mt = Math.exp(-(((wx - mx) ** 2 + (wz - mz) ** 2) / (2 * 105 * 105)));
      y = 16 * e + 16 * smooth(0.08, 0.5, e) * hill + smooth(0.1, 0.55, e) * mt * (18 + 62 * ridge(wx * 0.0062 + 9, wz * 0.0062, 5));
    }
    const edge = Math.max(Math.abs(x), Math.abs(z)) / (WORLD / 2);
    const k = smooth(0.8, 0.9, edge);
    h[j * M + i] = y * (1 - k) - SEA_DEPTH * k;
  }
  droplets(h, M, 60000, rand);

  // Реки: истоки в горах, путь до моря
  const par = floodParents(h, M), rivers = [];
  const cand = [];
  for (let t = 0; t < 6000; t++) {
    const c = (rand() * M * M) | 0; if (h[c] < 26 || h[c] > 62) continue;
    let k = c, len = 0; while (par[k] >= 0 && h[k] > -1) { k = par[k]; len++; }
    cand.push({ c, len, end: k });
  }
  cand.sort((a, b) => b.len - a.len);
  for (const { c, end } of cand) {
    if (rivers.length >= 5) break;
    const x = c % M, y = (c / M) | 0, ex = end % M, ey = (end / M) | 0;
    if (rivers.some((r) => Math.hypot(r.x - x, r.y - y) < 26 || Math.hypot(r.ex - ex, r.ey - ey) < 24)) continue;
    let k = c, pts = [];
    while (k >= 0 && pts.length < 900) { pts.push([(k % M) + 0.5, ((k / M) | 0) + 0.5, h[k]]); if (h[k] < -2.5) break; k = par[k]; }
    if (pts.length < 30) continue;
    // плавные изгибы
    for (let s = 0; s < 10; s++) for (let i = 1; i < pts.length - 1; i++) for (const a of [0, 1]) pts[i][a] = pts[i][a] * 0.5 + (pts[i - 1][a] + pts[i + 1][a]) * 0.25;
    let bed = 1e9;
    pts = pts.map(([a, b]) => { bed = Math.min(bed - 0.012, sampleGrid(h, M, a - 0.5, b - 0.5) - 0.7); return [a * cell - WORLD / 2, b * cell - WORLD / 2, bed]; });
    rivers.push({ x, y, ex, ey, pts });
  }

  // Перенос на сетку симуляции
  const l = WORLD / N, B = new Float32Array(N * N), chan = new Float32Array(N * N).fill(1e3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * M - 0.5, v = ((j + 0.5) / N) * M - 0.5;
    let s = 0; for (const [a, b] of [[-.35, -.35], [.35, -.35], [-.35, .35], [.35, .35]]) s += sampleGrid(h, M, u + a, v + b);
    const x = (i + 0.5) * l, z = (j + 0.5) * l; s /= 4;
    B[j * N + i] = s + fbm(x * 0.09, z * 0.09, 3) * 0.9 * smooth(0.5, 12, s);
  }
  rivers.forEach((r) => {
    const T = r.pts.length;
    for (let q = 0; q < T - 1; q++) {
      const [ax, az, ab] = r.pts[q], [bx, bz, bb] = r.pts[q + 1];
      const w = 2.6 + 3.2 * (q / T), dep = 1.3, R = 24;
      const i0 = Math.max(0, ((Math.min(ax, bx) - R + WORLD / 2) / l) | 0), i1 = Math.min(N - 1, ((Math.max(ax, bx) + R + WORLD / 2) / l) | 0);
      const j0 = Math.max(0, ((Math.min(az, bz) - R + WORLD / 2) / l) | 0), j1 = Math.min(N - 1, ((Math.max(az, bz) + R + WORLD / 2) / l) | 0);
      const vx = bx - ax, vz = bz - az, vv = vx * vx + vz * vz + 1e-6;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * l - WORLD / 2, z = (j + 0.5) * l - WORLD / 2;
        const t = clamp(((x - ax) * vx + (z - az) * vz) / vv, 0, 1), d = Math.hypot(x - ax - vx * t, z - az - vz * t);
        const bed = ab + (bb - ab) * t, k = j * N + i;
        const y = d < w ? bed + dep * (d / w) ** 2 : bed + dep + (d - w) * 0.62;
        if (y < B[k]) B[k] = y;
        chan[k] = Math.min(chan[k], d / w);
      }
    }
  });

  // Почва: толще на пологом, на кручах голая скала
  const data = new Float32Array(N * N * 4), veg = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, b = B[k];
    const gx = (B[j * N + Math.min(N - 1, i + 1)] - B[j * N + Math.max(0, i - 1)]) / (2 * l);
    const gz = (B[Math.min(N - 1, j + 1) * N + i] - B[Math.max(0, j - 1) * N + i]) / (2 * l);
    const sl = Math.hypot(gx, gz);
    let soil = 9 * (1 - smooth(0.45, 0.85, sl)) * (1 - 0.6 * smooth(35, 75, b));
    if (chan[k] < 1.3) soil = Math.min(soil, 0.5);
    const inR = chan[k] < 0.8 && b > -0.5;
    data[k * 4] = b; data[k * 4 + 1] = Math.max(-b, 0, inR ? 0.5 : 0); data[k * 4 + 3] = soil;
    veg[k * 4] = smooth(1.6, 3.4, b + noise(i * 0.05, j * 0.05)) * smooth(0.2, 1.4, soil) * smooth(1.0, 1.5, chan[k]);
  }

  // Деревья
  const trees = [];
  for (let t = 0; t < 26000 && trees.length < 3200; t++) {
    const x = (rand() - 0.5) * WORLD * 0.86, z = (rand() - 0.5) * WORLD * 0.86;
    const i = ((x / WORLD + 0.5) * N) | 0, j = ((z / WORLD + 0.5) * N) | 0, k = j * N + i, b = B[k];
    if (b < 1.9 || chan[k] < 1.7 || data[k * 4 + 3] < 2.5) continue;
    const palm = b < 5.5 + noise(x * 0.03, z * 0.03) * 2;
    const dens = palm ? 0.22 : smooth(-0.05, 0.35, fbm(x * 0.016 + 70, z * 0.016, 3)) * 1.1 + 0.015;
    if (rand() > dens) continue;
    trees.push({ x, z, b, palm, s: 0.7 + rand() * 0.65, r: rand() * 6.283 });
  }
  // Виды деревьев, кусты и валуны берут свой генератор, чтобы старые сохранения не съехали
  const rb = rng(seed ^ 0x51ab), slopeAt = (k) => Math.hypot(B[k + 1] - B[k - 1], B[k + N] - B[k - N]) / (2 * l), at = (x, z) => ((z / WORLD + 0.5) * N | 0) * N + ((x / WORLD + 0.5) * N | 0);
  for (const t of trees) t.kind = t.palm ? 'palm' : rb() < 0.10 + 0.75 * smooth(34, 7, t.b + noise(t.x * 0.02, t.z * 0.02) * 16) ? 'leaf' : 'fir';
  const bushes = [], rocks = [];
  for (let t = 0; t < 9000 && bushes.length < 1500; t++) { const x = (rb() - 0.5) * WORLD * 0.84, z = (rb() - 0.5) * WORLD * 0.84, k = at(x, z); if (B[k] < 2.8 || chan[k] < 1.5 || data[k * 4 + 3] < 1.5 || rb() > 0.12 + smooth(-0.1, 0.3, fbm(x * 0.02 + 11, z * 0.02, 3))) continue; bushes.push({ x, z, b: B[k], s: 0.6 + rb() * 0.9, r: rb() * 6.283 }); }
  for (let t = 0; t < 30000 && rocks.length < 620; t++) { const x = (rb() - 0.5) * WORLD * 0.84, z = (rb() - 0.5) * WORLD * 0.84, k = at(x, z), b = B[k]; if (b < -4) continue; const sl = slopeAt(k), river = chan[k] > 0.75 && chan[k] < 1.9, shore = b < 1.6; if (rb() > (river ? 0.5 : shore ? 0.05 : 0.012 + 0.22 * smooth(0.45, 0.8, sl))) continue; const s = (river ? 0.25 : 0.35) + Math.pow(rb(), 3.2) * (river ? 1.1 : 2.6); rocks.push({ x, z, s, r: rb() * 6.283, sx: 0.8 + rb() * 0.6, sy: 0.55 + rb() * 0.45, sz: 0.8 + rb() * 0.5 }); }
  const springs = rivers.map((r) => { const p = r.pts[3]; return { x: p[0], z: p[1], r: 4.5, q: 10, own: false }; });
  // Точка старта пешком: берег, самая пологая суша рядом с устьем
  let start = { x: 0, z: 0 };
  if (rivers[0]) { const p = rivers[0].pts[Math.floor(rivers[0].pts.length * 0.78)]; let best = 1e9;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; if (B[k] < 3 || B[k] > 12 || chan[k] < 2.2) continue;
      const x = (i + 0.5) * l - WORLD / 2, z = (j + 0.5) * l - WORLD / 2, sl = Math.abs(B[k + 1] - B[k - 1]) + Math.abs(B[k + N] - B[k - N]);
      const s = Math.hypot(x - p[0], z - p[1]) + sl * 25; if (s < best) { best = s; start = { x, z, tx: p[0], tz: p[1] }; } } }
  return { data, veg, trees, bushes, rocks, springs, start, rivers };
}
