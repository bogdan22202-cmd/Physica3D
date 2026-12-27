// Геометрия растений и камней. Ближние подробные, дальние лёгкие.
import * as T from '../lib/three.min.js';
function builder() {
  const P = [], Nn = [], C = [], E = [];
  const v = (p, n, c, e) => { P.push(p[0], p[1], p[2]); Nn.push(n[0], n[1], n[2]); C.push(c[0], c[1], c[2]); E.push(e[0], e[1], e[2]); };
  const quad = (a, b, c, d) => { v(...a); v(...b); v(...c); v(...a); v(...c); v(...d); };
  const tube = (pts, rad, seg, col) => { for (let q = 0; q < pts.length - 1; q++) { const d = [0, 1, 2].map((i) => pts[q + 1][i] - pts[q][i]), l = Math.hypot(...d), t = d.map((x) => x / l), s = Math.abs(t[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0]; let u = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]; const ul = Math.hypot(...u); u = u.map((x) => x / ul); const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    for (let i = 0; i < seg; i++) { const f = (k, j) => { const a = (j / seg) * 6.2832, c = Math.cos(a), z = Math.sin(a), n = [0, 1, 2].map((m) => u[m] * c + w[m] * z); return [[0, 1, 2].map((m) => pts[k][m] + n[m] * rad[k]), n, col, [j / seg * 2, 0, 0]]; }; quad(f(q, i), f(q + 1, i), f(q + 1, i + 1), f(q, i + 1)); } } };
  const done = () => { const g = new T.InstancedBufferGeometry(); for (const [k, a] of [['position', P], ['normal', Nn], ['color', C], ['aE', E]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), 3)); return g; };
  return { v, quad, tube, done };
}
let sd = 5; const R = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);

export function conifer(hi) {
  sd = 5; const b = builder(), bark = [0.20, 0.135, 0.09]; b.tube([[0, 0, 0], [0, 0.7, 0], [0, 7.0, 0]], [0.32, 0.21, 0.05], hi ? 8 : 5, bark);
  const skirts = (n, sg, k, f0 = 0, f1 = 1) => { for (let q = 0; q < n; q++) { const f = f0 + (f1 - f0) * q / (n - 1), y = 1.25 + 6.2 * Math.pow(f, 0.92), r = (2.1 * Math.pow(1 - f, 0.8) + 0.26) * k, hh = 1.0 + 0.9 * (1 - f); for (let i = 0; i < sg; i++) { const pt = (j) => { const m = j % sg, a = (m / sg) * 6.2832 + q * 0.83, z = r * (0.8 + 0.34 * (((m * 7 + q * 5) % 6) / 5)); return [[Math.cos(a) * z, y - 0.12 - 0.18 * z, Math.sin(a) * z], [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8]]; }; const [A, na] = pt(i), [B, nb] = pt(i + 1), u0 = (i / sg) * 3, u1 = ((i + 1) / sg) * 3, c = k < 0.9 ? [0.026, 0.050, 0.019] : [0.070, 0.128, 0.042]; b.v(A, na, c, [1, u0, 4]); b.v([0, y + hh, 0], [0, 1, 0], c.map((x) => x * 0.6), [0, (u0 + u1) / 2, 4]); b.v(B, nb, c, [1, u1, 4]); } } };
  if (!hi) { skirts(6, 9, 1); return b.done(); }
  skirts(5, 7, 0.5, 0, 0.66); skirts(5, 9, 0.99999, 0.70, 1);
  const T_ = 13; for (let q = 0; q < T_; q++) { const f = q / (T_ - 1), y = 0.95 + 6.75 * Math.pow(f, 0.93), len = 2.45 * Math.pow(1 - f, 0.82) + 0.34, nb = Math.round(8 - 3 * f); for (let i = 0; i < nb; i++) { const a = (i / nb) * 6.2832 + q * 1.9 + R() * 0.5, L = len * (0.78 + 0.4 * R()), x = Math.cos(a), z = Math.sin(a), up = 0.30 * f + 0.05 + R() * 0.12, dr = 0.34 + 0.15 * R(), W = L * 0.50 + 0.12, S = 2;
    const row = (u) => [x * L * u, y + L * (up * u - dr * u * u * 1.35), z * L * u], c = (u) => { const k = 0.55 + 0.7 * u; return [0.078 * k, 0.142 * k, 0.046 * k]; };
    for (let s = 0; s < S; s++) for (const sg of [-1, 1]) { const f2 = (u, side) => { const p = row(u), w = W * side * sg; return [[p[0] - z * w, p[1] - Math.abs(w) * 0.42, p[2] + x * w], [x * 0.5 * u - z * side * sg * 0.35, 0.8, z * 0.5 * u + x * side * sg * 0.35], c(u), [u, side, 1]]; }; b.quad(f2(s / S, 0), f2((s + 1) / S, 0), f2((s + 1) / S, 1), f2(s / S, 1)); } } }
  return b.done();
}
export function palm(hi) {
  sd = 9; const b = builder(); b.tube([[0, 0, 0], [0.12, 0.9, 0], [0.32, 2.4, 0], [0.8, 4.4, 0], [1.5, 6.25, 0]], [0.29, 0.2, 0.165, 0.14, 0.13], hi ? 8 : 5, [0.32, 0.25, 0.17]);
  const F = hi ? 19 : 9, S = hi ? 7 : 3;
  for (let i = 0; i < F; i++) { const a = i * 2.39996 + 0.3, x = Math.cos(a), z = Math.sin(a), k = i / F, up = 1.35 - 1.7 * k, len = 2.6 + 0.8 * R(), fall = 1.5 + 1.1 * k, rows = [];
    for (let s = 0; s <= S; s++) { const t = s / S, r = len * t * (1 - 0.16 * t * (1 + k)), y = 6.25 + up * Math.sin(t * 1.9) - fall * t * t, w = 0.66 * Math.pow(Math.sin(Math.PI * (0.08 + 0.9 * t)), 0.7) * (1 - 0.3 * t), m = [1.5 + x * r, y, z * r], dr = w * 0.55; rows.push([m, [m[0] - z * w, y - dr, m[2] + x * w], [m[0] + z * w, y - dr, m[2] - x * w], t]); }
    const dry = k > 0.88 ? 1 : 0; for (let s = 0; s < S; s++) for (const side of [1, 2]) { const A = rows[s], B = rows[s + 1], g = side === 1 ? 1 : -1, n = [x * 0.3 - z * 0.5 * g, 0.8, z * 0.3 + x * 0.5 * g], f = (r, j) => [r[j ? side : 0], n, dry ? [0.24, 0.17, 0.07] : [0.050 + 0.055 * r[3], 0.125 + 0.045 * r[3], 0.022], [j, r[3], 2]]; b.quad(f(A, 0), f(B, 0), f(B, 1), f(A, 1)); } }
  return b.done();
}
function cards(b, n, c, rad, size, tile) { // облако листвы из плоских карточек
  for (let i = 0; i < n; i++) { const u = R() * 2 - 1, a = R() * 6.2832, q = Math.sqrt(1 - u * u), r = Math.pow(0.30 + 0.70 * R(), 0.6), d = [Math.cos(a) * q, u, Math.sin(a) * q], p = [0, 1, 2].map((k) => c[k] + d[k] * rad[k] * r), s = size * (0.7 + 0.6 * R());
    let t = [R() - 0.5, R() - 0.5, R() - 0.5], o = [d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]], l = Math.hypot(...o) || 1; o = o.map((x) => x / l); const tilt = 0.65; t = [d[1] * o[2] - d[2] * o[1], d[2] * o[0] - d[0] * o[2], d[0] * o[1] - d[1] * o[0]].map((x, k) => x * (1 - tilt * 0.4) + d[k] * tilt * (R() - 0.5) * 2);
    const n0 = [d[0] * r, d[1] * r + 0.25, d[2] * r], k = 0.75 + 0.5 * R(), col = [0.058 * k, 0.118 * k, 0.026 * k], U = R(), V = R(), f = (x, y) => [[0, 1, 2].map((m) => p[m] + (o[m] * x + t[m] * y) * s * 0.5), n0, col, [U + (x * 0.5 + 0.5) * tile, V + (y * 0.5 + 0.5) * tile, 3]]; b.quad(f(-1, -1), f(1, -1), f(1, 1), f(-1, 1)); } }
export function broadleaf(hi) {
  sd = 21; const b = builder(), bark = [0.21, 0.17, 0.13], sg = hi ? 8 : 5; b.tube([[0, 0, 0], [0.05, 0.6, 0], [0.12, 2.6, 0.05], [0, 4.4, 0]], [0.38, 0.25, 0.19, 0.08], sg, bark);
  const cl = [[0, 5.0, 0, 1.7], [1.35, 4.2, 0.3, 1.25], [-1.2, 4.4, 0.7, 1.25], [0.2, 4.1, -1.35, 1.2], [-0.4, 3.7, 1.35, 1.1], [0.5, 6.0, 0.3, 1.1]]; if (hi) for (const c of cl.slice(1, 5)) b.tube([[0.1, 2.3 + R() * 0.6, 0], [c[0] * 0.55, c[1] - 0.8, c[2] * 0.55], [c[0], c[1], c[2]]], [0.12, 0.07, 0.03], 5, bark);
  for (const c of cl) cards(b, hi ? Math.round(c[3] * 17) : 5, c, [c[3] * 1.12, c[3] * 0.82, c[3] * 1.12], hi ? 1.3 : 2.4, hi ? 1.05 : 1.7); return b.done();
}
export function bush() { sd = 33; const b = builder(); for (const c of [[0, 0.62, 0, 0.8], [0.6, 0.45, 0.25, 0.6], [-0.5, 0.45, -0.3, 0.6]]) cards(b, 13, c, [c[3], c[3] * 0.72, c[3]], 0.8, 0.75); return b.done(); }
// Отдельное обрезанное бревно: длина по Y, торцы и кора.
export function cutLog(){
  const b=builder(),col=[.22,.135,.075],pale=[.52,.37,.19],n=9;b.tube([[0,-.5,0],[0,.5,0]],[1,.83],n,col);
  for(const side of [-1,1])for(let i=0;i<n;i++){const a=i/n*6.283185,f=(i+1)/n*6.283185,r=side<0?1:.83,u=[0,side,0];b.v([0,side*.5,0],u,pale,[.5,.5,0]);b.v([r*Math.cos(a),side*.5,r*Math.sin(a)],u,pale,[0,0,0]);b.v([r*Math.cos(f),side*.5,r*Math.sin(f)],u,pale,[1,1,0]);}
  return b.done();
}
// Поваленный ствол: лежит вдоль x, с корнями и обломанной кроной
export function log() {
  sd = 71; const b = builder(), bark = [0.20, 0.145, 0.10], pale = [0.42, 0.32, 0.21]; b.tube([[-3.2, 0, 0], [-2.5, 0, 0], [2.6, 0.05, 0]], [0.36, 0.22, 0.10], 5, bark);
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; b.tube([[-3.05, 0, 0], [-3.45, Math.cos(a) * 0.62, Math.sin(a) * 0.62]], [0.12, 0.02], 3, bark); }
  b.tube([[0.6, 0, 0], [1.3, 0.5, 0.45]], [0.07, 0.02], 3, pale); b.tube([[1.4, 0, 0], [2.0, 0.2, -0.6]], [0.06, 0.02], 3, pale); cards(b, 7, [2.4, 0.1, 0], [1.1, 0.35, 0.8], 1.5, 1.2); return b.done();
}
// shape: 0 валун, 1 глыба, 2 плита, 3 столб, 4 обломок
export function boulder(sub, shape = 0) {
  let V = [], F = []; const t = 1.618; V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return v.map((x) => x / l); });
  F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) { const m = new Map(), mid = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (!m.has(k)) { const v = [0, 1, 2].map((i) => V[a][i] + V[b][i]), l = Math.hypot(...v); m.set(k, V.push(v.map((x) => x / l)) - 1); } return m.get(k); }; F = F.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; }); }
  sd = 41 + shape * 97; const cut = Array.from({ length: [15, 5, 7, 6, 9][shape] }, () => { const u = R() * 2 - 1, a = R() * 6.2832, q = Math.sqrt(1 - u * u); return [Math.cos(a) * q, u, Math.sin(a) * q, (shape === 4 ? 0.36 : shape === 1 ? 0.8 : 0.62) + 0.26 * R()]; }); if (shape === 1 || shape === 2) for (let i = 0; i < 6; i++) { const n = [0, 0, 0]; n[i >> 1] = i & 1 ? 1 : -1; const v = n.map((x) => x + (R() - 0.5) * 0.24), l = Math.hypot(...v); cut.push([...v.map((x) => x / l), (shape === 2 && i >> 1 === 1 ? 0.7 : 0.56) + 0.08 * R()]); } if (shape === 3) for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.5, u = 0.10 + 0.22 * R(), q = Math.sqrt(1 - u * u); cut.push([Math.cos(a) * q, u, Math.sin(a) * q, 0.46 + 0.14 * R()]); } // срезаем шар плоскостями
  V = V.map((v) => { let r = 1; for (const c of cut) { const d = v[0] * c[0] + v[1] * c[1] + v[2] * c[2]; if (d > 0.05) r = Math.min(r, c[3] / d); } r += 0.03 * Math.sin(v[0] * 9 + v[1] * 7) * Math.sin(v[2] * 8); return v.map((x) => x * r); });
  const N = V.map(() => [0, 0, 0]), idx = []; for (const [a, b, c] of F) { const u = [0, 1, 2].map((i) => V[b][i] - V[a][i]), w = [0, 1, 2].map((i) => V[c][i] - V[a][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const k of [a, b, c]) for (let i = 0; i < 3; i++) N[k][i] += n[i]; idx.push(a, b, c); }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(V.flat()), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(N.flatMap((n) => { const l = Math.hypot(...n) || 1; return n.map((x) => x / l); })), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1)); return g;
}
export function grass(count, blades) {
  sd = 9; const P = [], F = []; const tri = (a, x, L) => { const c = Math.cos(a), s = Math.sin(a), w = 0.030, b = (t, side) => { P.push(x[0] + c * w * side * (1 - t * 0.6) - s * L * t * t, t, x[1] + s * w * side * (1 - t * 0.6) + c * L * t * t); F.push(0); }; b(0, -1); b(0, 1); b(0.55, 1); b(0, -1); b(0.55, 1); b(0.55, -1); b(0.55, -1); b(0.55, 1); b(1, 0); };
  for (let i = 0; i < blades; i++) tri(i * 1.13, [Math.cos(i * 2.4) * 0.045 * Math.sqrt(i) * 1.6, Math.sin(i * 2.4) * 0.045 * Math.sqrt(i) * 1.6], 0.10 + (i % 3) * 0.13);
  for (let i = 0; i < 5; i++) { const a = i * 1.2566, f = (r, d) => { P.push(Math.cos(a + d) * r, 1 + r * 0.25, Math.sin(a + d) * r); F.push(1); }; f(0, 0); f(0.11, -0.42); f(0.11, 0.42); } for (let i = 0; i < 3; i++) { const a = i * 2.094; P.push(Math.cos(a) * 0.035, 1.03, Math.sin(a) * 0.035); F.push(2); }
  const g = new T.InstancedBufferGeometry(), a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = R(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aF', new T.BufferAttribute(new Float32Array(F), 1)); g.setAttribute('aG', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = count; return g;
}
export function points(count, pos) { sd = 3; const g = new T.InstancedBufferGeometry(), a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = R(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aG', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = count; return g; }

// Силуэты для дальних склонов: по десятку треугольников
export function distant(kind) {
  sd = 11; const b = builder();
  if (kind === 'fir') { for (const [y, r, h] of [[0.7, 1.9, 4.2], [3.4, 1.25, 4.6]]) for (let i = 0; i < 5; i++) { const a = i * 1.2566, c = a + 1.2566, n = (x) => [Math.cos(x) * 0.8, 0.6, Math.sin(x) * 0.8]; b.v([Math.cos(a) * r, y, Math.sin(a) * r], n(a), [0.066, 0.120, 0.040], [0.5, i, 4]); b.v([0, y + h, 0], [0, 1, 0], [0.045, 0.085, 0.030], [0, i + 0.5, 4]); b.v([Math.cos(c) * r, y, Math.sin(c) * r], n(c), [0.066, 0.120, 0.040], [0.5, i + 1, 4]); } }
  else if (kind === 'palm') { for (let i = 0; i < 6; i++) { const a = i * 1.047, x = Math.cos(a), z = Math.sin(a), f = (r, y, w) => [[1.5 + x * r - z * w, y, z * r + x * w], [x * 0.3, 0.9, z * 0.3], [0.075, 0.150, 0.026], [0, 0.5, 2]]; b.quad(f(0, 6.3, 0.25), f(0, 6.3, -0.25), f(2.5, 5.2, -0.4), f(2.5, 5.2, 0.4)); } b.quad([[-0.15, 0, 0], [0, 0, 1], [0.3, 0.24, 0.16], [0, 0, 0]], [[0.15, 0, 0], [0, 0, 1], [0.3, 0.24, 0.16], [0, 0, 0]], [[1.6, 6.3, 0], [0, 0, 1], [0.3, 0.24, 0.16], [0, 0, 0]], [[1.4, 6.3, 0], [0, 0, 1], [0.3, 0.24, 0.16], [0, 0, 0]]); }
  else { cards(b, 9, [0, 4.5, 0], [1.5, 1.2, 1.5], 3.0, 1.9); b.quad([[-0.2, 0, 0], [0, 0, 1], [0.2, 0.16, 0.12], [0, 0, 0]], [[0.2, 0, 0], [0, 0, 1], [0.2, 0.16, 0.12], [0, 0, 0]], [[0.15, 4, 0], [0, 0, 1], [0.2, 0.16, 0.12], [0, 0, 0]], [[-0.15, 4, 0], [0, 0, 1], [0.2, 0.16, 0.12], [0, 0, 0]]); }
  return b.done();
}
