// Сборка кадра: тени, земля и растения, затем вода поверх готовой картинки, затем обработка
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { Passes } from './fullscreen.js';
import { buildMaterials, buildNoise3D } from './textures.js';
import { Sky, CLOUD } from './sky.js';
import { Post } from './post.js';
import * as X from './shaders.js';
import * as G from './veg.js';

export const SUN = new T.Vector3(-0.52, 0.5, 0.42).normalize();
// Уровни графики: 0 простая, 1 красивая (телефон), 2 максимальная (ПК)
export const TIERS = [
  { mat: 512, sky: [512, 192, 20, 20], shadow: 1024, taps: 4, every: 3, msaa: 0, ao: false, bloom: true, rays: false, fxaa: false, ssr: 0, near: 45, grass: [2600, 5, 0, 0], n3: 32 },
  { mat: 512, sky: [1024, 320, 32, 28], shadow: 1536, taps: 6, every: 2, msaa: 0, ao: false, bloom: true, rays: true, fxaa: true, ssr: 12, near: 60, grass: [5000, 6, 3000, 5], n3: 48 },
  { mat: 1024, sky: [2048, 640, 40, 44], shadow: 2560, taps: 10, every: 1, msaa: 4, ao: true, bloom: true, rays: true, fxaa: true, ssr: 26, near: 120, grass: [22000, 8, 16000, 6], n3: 64 },
];

// Бесшовные текстуры шума и ряби, считаются один раз
function noiseTextures() {
  const S = 256, lat = (P, seed) => { let s = seed; const a = new Float32Array(P * P); for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s / 4294967296; } return a; };
  const layer = (oct, p0, seed) => {
    const out = new Float32Array(S * S); let amp = 0.5;
    for (let o = 0, P = p0; o < oct; o++, P *= 2, amp *= 0.55) { const g = lat(P, seed + o * 77);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = (i / S) * P, y = (j / S) * P, X = x | 0, Y = y | 0; let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const X1 = (X + 1) % P, Y1 = (Y + 1) % P; out[j * S + i] += amp * ((g[Y * P + X] * (1 - u) + g[Y * P + X1] * u) * (1 - v) + (g[Y1 * P + X] * (1 - u) + g[Y1 * P + X1] * u) * v); } }
    let a = 1e9, b = -1e9; for (const v of out) { a = Math.min(a, v); b = Math.max(b, v); } return out.map((v) => (v - a) / (b - a));
  };
  const A = layer(5, 4, 11), B = layer(4, 8, 97), n = new Uint8Array(S * S * 4), w = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { n[i * 4] = A[i] * 255; n[i * 4 + 1] = B[i] * 255; n[i * 4 + 3] = 255; }
  const H = new Float32Array(S * S); let sd = 5; const R = () => ((sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let q = 0; q < 60; q++) { const a = R() * 6.283, m = 2 + R() * R() * 20, kx = Math.round(Math.cos(a) * m), ky = Math.round(Math.sin(a) * m), ph = R() * 6.283, am = 1 / (1 + Math.hypot(kx, ky));
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] += am * Math.sin((kx * i + ky * j) * 6.28318 / S + ph); }
  let mx = 0; const gx = new Float32Array(S * S), gy = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * S + i; gx[k] = H[j * S + ((i + 1) & 255)] - H[j * S + ((i + 255) & 255)]; gy[k] = H[((j + 1) & 255) * S + i] - H[((j + 255) & 255) * S + i]; mx = Math.max(mx, Math.abs(gx[k]), Math.abs(gy[k])); }
  for (let k = 0; k < S * S; k++) { w[k * 4] = 127.5 + 127 * gx[k] / mx; w[k * 4 + 1] = 127.5 + 127 * gy[k] / mx; w[k * 4 + 2] = 255 * Math.pow(Math.max(0, 1 - Math.abs(H[k]) * 1.1), 3); w[k * 4 + 3] = 255; }
  return [n, w].map((d) => { const t = new T.DataTexture(d, S, S, T.RGBAFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; });
}


const KINDS = ['fir', 'palm', 'leaf', 'bush'];
export class View {
  constructor(renderer, tier) {
    this.r = renderer; this.q = { ...TIERS[tier] }; this.tier = tier; this.scene = new T.Scene(); this.wet = new T.Scene(); this.shade = new T.Scene(); this.cam = new T.PerspectiveCamera(58, 1, 0.25, 9000); this.cam.rotation.order = 'YXZ';
    this.P = new Passes(renderer); const q = this.q, [nz, wv] = noiseTextures(), v = (value) => ({ value });
    this.mats = buildMaterials(this.P, q.mat);
    this.u = { uCam: v(new T.Vector3()), uSun: v(SUN), uSunC: v(new T.Vector3()), uAmbT: v(new T.Vector3()), uAmbB: v(new T.Vector3()), uClock: v(0), uRainy: v(0), uSkyMix: v(0), tSkyA: v(null), tSkyB: v(null), tNoise: v(nz), tWaves: v(wv), tMat: v(this.mats.texture), tH: v(null), s0: v(null), s1: v(null), s2: v(null), tLight: v(null), tL0: v(null), tTrees: v(null), tP1: v(null), tScene: v(null), tDepth: v(null), tShadow: v(null), uShM: v(new T.Matrix4()), uShP: v(new T.Vector4(0, 0, q.taps, 0)), uRes: v(new T.Vector4()), uSSR: v(q.ssr), uTier: v(tier), uMS: v(q.msaa), uR: v(6), uTool: v(0), N: v(1), L: v(1), uTime: v(0), uTsu: v(null) };
    const mat = (vs, fs, o = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: this.u, ...o }), DS = { side: T.DoubleSide };
    this.sky = new Sky(this.P, this.u, buildNoise3D(q.n3), ...q.sky); this.post = new Post(this.P, q);
    this.lit = new T.WebGLRenderTarget(384, 384, { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); this.mLit = this.P.mat(X.LIT_F(CLOUD), this.u); this.u.tLight.value = this.lit.texture;
    // карта теней от растений: подстраивает охват под удаление камеры
    const S = q.shadow, d = new T.DepthTexture(S, S, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; this.sh = new T.WebGLRenderTarget(S, S, { depthTexture: d, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.u.tShadow.value = d;
    this.mLand = mat(X.GRID_V(false), X.LAND_F); this.mWater = mat(X.GRID_V(true), X.waterF(false), DS); this.mFar = mat(X.FAR_V, X.waterF(true), DS);
    this.mTree = mat(X.TREE_V(false), X.TREE_F, { ...DS, alphaToCoverage: q.msaa > 0 }); this.mTreeS = mat(X.TREE_V(true), X.TREE_S, DS); this.mRock = mat(X.ROCK_V(false), X.ROCK_F); this.mRockS = mat(X.ROCK_V(true), X.EMPTY_F);
    this.mSky = mat(X.SKY_V, X.SKY_F, { ...DS, depthWrite: false });
    const sg = new T.BufferGeometry(), sp = [], qd = (a, b, c, e) => sp.push(...a, ...b, ...c, ...a, ...c, ...e);
    qd([-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]); qd([1, -1, 1], [-1, -1, 1], [-1, 1, 1], [1, 1, 1]); qd([1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]); qd([-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1]); qd([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]); qd([-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]);
    sg.setAttribute('position', new T.BufferAttribute(new Float32Array(sp), 3)); this.add(this.scene, new T.Mesh(sg, this.mSky), 5);
    // океан до горизонта: квадратные кольца вокруг мира
    const E = 160, rings = [0]; while (rings[rings.length - 1] < 7000) rings.push(rings[rings.length - 1] * 1.16 + 5);
    const fp = [], fi = []; for (const r of rings) for (let s = 0; s < 4; s++) for (let i = 0; i < E; i++) { const h = WORLD / 2 - 2 + r, t = (i / E) * 2 - 1, c = [[t, -1], [1, t], [-t, 1], [-1, -t]][s]; fp.push(c[0] * h, r ? 0 : -0.04, c[1] * h); }
    const R = E * 4; for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < R; i++) { const a = r * R + i, b = r * R + ((i + 1) % R); fi.push(a, b, a + R, b, b + R, a + R); }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(new Float32Array(fp), 3)); fg.setIndex(new T.BufferAttribute(new Uint32Array(fi), 1)); this.add(this.wet, new T.Mesh(fg, this.mFar), 1);
    // трава: густая рядом, реже вдали
    this.grass = []; const gr = (n, b, S_, inner, grow, wide) => { if (!n) return; const m = mat(X.GRASS_V, X.GRASS_F, DS); m.uniforms = { ...this.u, uS: v(S_), uGr: v(new T.Vector4(inner, grow, wide, 0)) }; this.grass.push(this.add(this.scene, new T.Mesh(G.grass(n, b), m), 3)); };
    if (tier === 2) { gr(q.grass[0], q.grass[1], 34, 0.01, 1, 1); gr(q.grass[2], q.grass[3], 110, 13, 1.25, 2.3); } else { gr(q.grass[0], q.grass[1], 24, 0.01, 1, 1.05); gr(q.grass[2], q.grass[3], 62, 9, 1.2, 2.4); }
    const bl = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, ...DS };
    this.rain = this.add(this.wet, new T.Mesh(G.points(tier ? 3200 : 1200, [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), mat(X.RAIN_V, X.RAIN_F, bl)), 5);
    this.add(this.scene, new T.Mesh(G.points(11, [0, 0, 0.32, -0.62, 0, 0.12, 0, 0, -0.14, 0, 0, 0.32, 0, 0, -0.14, 0.62, 0, 0.12, -0.62, 0, 0.12, -1.35, 0, -0.16, -0.5, 0, -0.10, 0.62, 0, 0.12, 0.5, 0, -0.10, 1.35, 0, -0.16, 0, 0.05, 0.5, 0.09, 0, -0.1, -0.09, 0, -0.1, 0, 0, -0.1, 0.12, 0, -0.45, -0.12, 0, -0.45]), mat(X.GULL_V, X.GULL_F, DS)), 4);
    this.frustum = new T.Frustum(); this.pm = new T.Matrix4(); this.box = new T.Box3(); this.island = []; this.n = 0; this.warm = new T.Vector3(1, 1, 1); this.sunS = new T.Vector4(); this.tmp = new T.Vector3(); this.exp = 1; this.setHour(9.5);
  }
  setHour(h) { // солнце встаёт в 5:30 и садится в 20:00
    const a = (h - 5.5) / 14.5 * Math.PI, e = Math.sin(a) * 1.02 - 0.012; SUN.set(-Math.cos(a) * 0.9, Math.max(e, 0.012), 0.52).normalize(); this.dirty = true; }
  add(sc, m, order) { m.frustumCulled = false; m.renderOrder = order; sc.add(m); return m; }
  setIsland(sim, isl) {
    this.island.forEach(([s, m]) => { s.remove(m); m.geometry.dispose(); }); this.island = []; this.u.tTrees.value?.dispose(); const put = (s, g, m, o) => { const x = this.add(s, new T.Mesh(g, m), o); this.island.push([s, x]); return x; };
    const N = sim.N, P = 64, pos = [], idx = []; for (let j = 0; j <= P; j++) for (let i = 0; i <= P; i++) pos.push(i, 0, j);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * (P + 1) + i, b = a + 1, c = a + P + 1, d = c + 1; ((i + j) & 1) ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    const g = this.gLand = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1)); this.off = new T.InstancedBufferAttribute(new Float32Array(((N / P) ** 2) * 2), 2); g.setAttribute('aOff', this.off); this.P_ = P;
    put(this.scene, g, this.mLand, 2); put(this.wet, g, this.mWater, 2);
    // у каждого вида три сетки: ближняя, дальняя и для теней
    const hAt = (t) => isl.data[(Math.floor((t.z / WORLD + 0.5) * N) * N + Math.floor((t.x / WORLD + 0.5) * N)) * 4], geo = { fir: G.conifer, palm: G.palm, leaf: G.broadleaf, bush: G.bush }; this.kinds = [];
    for (const k of KINDS) { const L = (k === 'bush' ? isl.bushes : isl.trees.filter((t) => t.kind === k)).map((t) => ({ ...t, h: hAt(t) })), mk = (hi, mt, sc) => { const x = geo[k](hi), a = new T.InstancedBufferAttribute(new Float32Array(L.length * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(L.length), 1); a.setUsage(T.DynamicDrawUsage); b.setUsage(T.DynamicDrawUsage); x.setAttribute('aT', a); x.setAttribute('aB', b); x.instanceCount = 0; const m = put(sc, x, mt, 1); return { m, x, a, b, n: 0 }; };
      this.kinds.push({ k, L, near: mk(true, this.mTree, this.scene), far: k === 'bush' ? null : mk(false, this.mTree, this.scene), sh: mk(this.tier === 2 && k !== 'fir', this.mTreeS, this.shade) }); }
    const rk = G.boulder(this.tier === 2 ? 3 : 2), rs = G.boulder(1), a = new Float32Array(isl.rocks.length * 4), s = new Float32Array(isl.rocks.length * 4); isl.rocks.forEach((t, i) => { a.set([t.x, t.z, t.s, t.r], i * 4); s.set([t.sx, t.sy, t.sz, 0], i * 4); }); for (const x of [rk, rs]) { x.setAttribute('aT', new T.InstancedBufferAttribute(a, 4)); x.setAttribute('aS', new T.InstancedBufferAttribute(s, 4)); x.instanceCount = isl.rocks.length; } put(this.scene, rk, this.mRock, 1); put(this.shade, rs, this.mRockS, 1);
    // полумрак под кронами
    const S = 1024, d = new Uint8Array(S * S * 4), px = S / WORLD; for (const t of isl.trees) { const x = (t.x + WORLD / 2) * px, y = (t.z + WORLD / 2) * px, r = (t.kind === 'palm' ? 1.9 : 2.7) * t.s * px; for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { if (i < 0 || j < 0 || i >= S || j >= S) continue; const c = (j * S + i) * 4, w = 255 * Math.max(0, 1 - (Math.hypot(i - x, j - y) / r) ** 2) * (t.kind === 'palm' ? 0.5 : 1); d[c] = Math.min(255, d[c] + w); } }
    const tt = new T.DataTexture(d, S, S, T.RGBAFormat, T.UnsignedByteType); tt.minFilter = T.LinearMipmapLinearFilter; tt.magFilter = T.LinearFilter; tt.generateMipmaps = true; tt.needsUpdate = true; this.u.tTrees.value = tt; this.u.N.value = N; this.u.L.value = sim.L; this.u.uTsu.value = sim.tsu; this.n = 0; this.dirty = true;
  }
  sortPlants(focus, half) { // подробные рядом с камерой, лёгкие дальше; в тени только то, что попадает в карту
    const c = this.cam.position, nr = this.q.near ** 2, f = this.tmp.set(0, 0, -1).applyQuaternion(this.cam.quaternion);
    for (const K of this.kinds) { const w = (o, t) => { const i = o.n++; o.a.array[i * 4] = t.x; o.a.array[i * 4 + 1] = t.z; o.a.array[i * 4 + 2] = t.s; o.a.array[i * 4 + 3] = t.r; o.b.array[i] = t.h; }; K.near.n = K.sh.n = 0; if (K.far) K.far.n = 0; const bush = !K.far;
      for (const t of K.L) { const dx = t.x - c.x, dy = t.h - c.y, dz = t.z - c.z, d = dx * dx + dy * dy + dz * dz; if (dx * f.x + dy * f.y + dz * f.z > -14) { if (d < nr * (bush ? 1.6 : 1)) w(K.near, t); else if (!bush) w(K.far, t); } if (Math.abs(t.x - focus.x) < half * 1.7 && Math.abs(t.z - focus.z) < half * 1.7 && (!bush || half < 130)) w(K.sh, t); }
      for (const o of [K.near, K.far, K.sh]) if (o) { o.x.instanceCount = o.n; o.m.visible = o.n > 0; o.a.needsUpdate = o.b.needsUpdate = true; } }
  }
  shadows(focus, dist) {
    let half = 34; while (half < dist * 1.15 && half < 460) half *= 1.45; const S = this.q.shadow, s = SUN, up = Math.abs(s.y) > 0.98 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0), x = new T.Vector3().crossVectors(up, s).normalize(), y = new T.Vector3().crossVectors(s, x), tx = 2 * half / S;
    const a = Math.round(x.dot(focus) / tx) * tx, b = Math.round(y.dot(focus) / tx) * tx, c = s.dot(focus), D = 620; // привязка к текселям, чтобы тени не дрожали
    this.u.uShM.value.set(x.x / half, x.y / half, x.z / half, -a / half, y.x / half, y.y / half, y.z / half, -b / half, -s.x / D, -s.y / D, -s.z / D, c / D, 0, 0, 0, 1); this.u.uShP.value.set(1.0 / S, tx * 1.6 + 0.02, this.q.taps, half);
    this.sortPlants(focus, half); this.r.setRenderTarget(this.sh); this.r.setClearColor(0, 1); this.r.clear(true, true, false); this.r.render(this.shade, this.cam);
  }
  render(sim, dt) {
    const u = this.u, c = this.cam, q = this.q, r = this.r; u.uClock.value += dt; u.uTime.value = sim.time; u.uCam.value.copy(c.position); const rainy = u.uRainy.value;
    u.tH.value = sim.h.texture; [u.s0.value, u.s1.value, u.s2.value] = sim.s.textures; u.tP1.value = sim.p[1].texture; u.tL0.value = sim.light.texture;
    if (this.dirty || Math.abs(rainy - (this.lr ?? -1)) > 0.02) { this.exp = this.sky.light(SUN, rainy); this.lr = rainy; const w = Math.max(0, 1 - SUN.y * 3); this.warm.set(1 + 0.05 * w, 1, 1 - 0.04 * w); if (this.dirty) { this.sky.fill(); sim.frame = 0; } this.dirty = false; }
    this.sky.update(); if (this.n % 4 === 0) this.P.run(this.mLit, this.lit);
    c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    // точка, вокруг которой нужны тени: куда смотрит камера, но не дальше земли
    const ground = sim.ready ? Math.max(0, sim.vals[8]) : 0, f = this.tmp.set(0, 0, -1).applyQuaternion(c.quaternion).clone(), hgt = Math.max(1.5, c.position.y - ground), reach = Math.min(420, f.y < -0.04 ? hgt / -f.y : hgt * 12), far = Math.max(26, reach * (hgt < 6 ? 0.35 : 0.9));
    if (this.n % q.every === 0) this.shadows(f.multiplyScalar(Math.min(reach, hgt < 6 ? 30 : reach)).add(c.position), far);
    const n = sim.N / this.P_, w = this.P_ * sim.L, a = this.off.array; let k = 0; const L = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * w - WORLD / 2, z = j * w - WORLD / 2; this.box.min.set(x, -30, z); this.box.max.set(x + w + 2, 115, z + w + 2); if (this.frustum.intersectsBox(this.box)) L.push([(x + w / 2 - c.position.x) ** 2 + (z + w / 2 - c.position.z) ** 2, i, j]); }
    L.sort((p, o) => p[0] - o[0]); for (const [, i, j] of L) { a[k++] = i * this.P_; a[k++] = j * this.P_; } this.gLand.instanceCount = L.length; this.off.needsUpdate = true;
    const low = hgt < 30 && !this.noGrass; this.grass.forEach((g) => { g.visible = low; }); this.rain.visible = rainy > 0.03;
    const W = r.domElement.width, H = r.domElement.height, po = this.post; po.size(W, H); u.uRes.value.set(W, H, 1 / W, 1 / H); u.tScene.value = u.tDepth.value = null;
    r.setRenderTarget(po.a); r.setClearColor(0, 1); r.clear(true, true, false); r.render(this.scene, c);
    po.copy(c); u.tScene.value = po.a.texture; u.tDepth.value = po.a.depthTexture; r.setRenderTarget(po.b); r.render(this.wet, c);
    const s = f.copy(SUN).multiplyScalar(4000).add(c.position).applyMatrix4(this.pm), on = Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 1) * 3) * (s.z < 1 ? 1 : 0) * (1 - rainy); this.sunS.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, on * (0.55 + 0.9 * Math.max(0, 1 - SUN.y * 2)), 0);
    po.finish(this.exp, this.sunS, this.warm); this.n++;
  }
  degrade() { // слабое устройство: убираем самое дорогое на ходу
    const q = this.q; if (q.ao) q.ao = false; else if (q.ssr) { q.ssr = 0; this.u.uSSR.value = 0; } else if (q.rays) q.rays = false; else if (q.every < 4) { q.every = 4; q.near = Math.min(q.near, 40); this.u.uShP.value.z = q.taps = 3; } else if (!this.noGrass) this.noGrass = true; else return false; return true; }
}
