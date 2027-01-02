import {STEAM_V,STEAM_F} from './heat.js';
import {drawEjecta} from './ejecta-view.js';
import {contacts} from './debris.js';
import {debrisView} from './debris-view.js';
import { SnowView } from './snow-view.js';
import { IceBuild } from './ice-build.js';
import { WinterView } from './winter-view.js';
// Сборка кадра: тени, земля и растения, затем вода поверх готовой картинки, затем обработка
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { Passes } from './fullscreen.js';
import { buildMaterials, buildNoise3D } from './textures.js';
import { Sky, CLOUD } from './sky.js';
import { Post } from './post.js';
import * as X from './shaders.js';
import * as G from './veg.js';
import { Ocean } from './ocean.js';
import { LOGS } from './sim.js';
import { Weather } from './weather.js';
import { hydroMesh } from './hydro.js';
import { treeKey } from './manual.js';
import { timberAxis } from './timber.js';
import { Held } from './held.js';
import { Camp } from './camp.js';
import { Puffs } from './puff.js';
import { HouseView, roomUniforms } from './house-view.js';
import { CaveView, caveUniforms } from './cave-view.js';
import { MAX_CELLS } from './weather.js';

export const SUN = new T.Vector3(-0.52, 0.5, 0.42).normalize(); // откуда светит: днём солнце, ночью луна
// Растения разложены по участкам 168 м: невидимый участок отбрасывается целиком
function chunks(L) { const m = new Map(); for (const t of L) { const k = Math.floor(t.x / 168) * 4096 + Math.floor(t.z / 168); m.has(k) ? m.get(k).push(t) : m.set(k, [t]); } return [...m.values()].map((l) => { let x = 0, z = 0, h = 0, r = 0; for (const t of l) { x += t.x; z += t.z; h += t.h; } x /= l.length; z /= l.length; h /= l.length; for (const t of l) r = Math.max(r, Math.hypot(t.x - x, t.h - h, t.z - z)); return { x, z, h, r: r + 10, L: l }; }); }
const wave01 = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// Уровни графики: 0 простая, 1 красивая (телефон), 2 высокая (ПК), 3 максимальная
const T0 = { sh2: 768, skyRate: 30, mat: 512, sky: [512, 192, 24, 18], shadow: 1024, taps: 4, every: 6, msaa: 0, ao: false, bloom: true, rays: false, fxaa: false, ssr: 0, near: 32, mid: 110, grass: [1600, 5, 0, 0], n3: 32, fft: 64, PL: 32, P: 16, K: 2.05, fine: 1, fin: 130, dpr: 1.25 };
export const TIERS = [T0,
  { ...T0, sky: [768, 256, 36, 24], shadow: 1280, taps: 5, every: 4, rays: true, fxaa: true, sh2: 1024, ssr: 9, near: 42, mid: 160, grass: [3000, 6, 1800, 5], n3: 48, fft: 128, fine: 2, dpr: 1.35 },
  { ...T0, mat: 1024, skyRate: 60, sky: [1280, 400, 60, 30], shadow: 2048, sh2: 1536, taps: 7, every: 3, rays: true, fxaa: true, ssr: 14, near: 70, mid: 240, grass: [8000, 7, 6000, 5], n3: 64, fft: 128, P: 32, K: 2.05, fine: 4, fin: 230, dpr: 1.25 },
  { ...T0, mat: 1024, skyRate: 60, sky: [2048, 640, 60, 44], shadow: 2560, sh2: 1536, taps: 10, every: 3, msaa: 4, ao: true, rays: true, fxaa: true, ssr: 26, near: 120, mid: 380, grass: [20000, 8, 15000, 6], n3: 64, fft: 256, PL: 48, P: 32, K: 2.6, fine: 4, fin: 300, dpr: 1.75 },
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
  setTextures(hd) {
    if(this.u.uHD.value===hd)return;
    // Материалы всех сцен разделяют одни и те же объекты uniform.
    const old=this.mats;
    this.mats=buildMaterials(this.P,this.q.mat,hd);
    this.u.tMat.value=this.mats.texture;
    this.u.uHD.value=hd;
    old.dispose();
  }
  constructor(renderer, tier, hd=false) {
    this.r = renderer; this.q = { ...TIERS[tier] }; this.tier = tier; this.scene = new T.Scene(); this.wet = new T.Scene(); this.shade = new T.Scene(); this.cam = new T.PerspectiveCamera(58, 1, 0.25, 40000); this.cam.rotation.order = 'YXZ';
    this.P = new Passes(renderer); const q = this.q, [nz, wv] = noiseTextures(), v = (value) => ({ value });
    this.mats = buildMaterials(this.P, q.mat, hd); this.ocean = new Ocean(renderer, q.fft); this.waves = 1.7;
    this.u = { uEarlier:v(Array.from({length:3},()=>new T.Vector4(0,0,0,0))),uHeat:v(new T.Vector4()),tHotWater:v(null),tNative:v(null),tEarth:v(null),uEarth:v(new T.Vector4()), ...caveUniforms(), tFrost: v(null), uYear: v(new T.Vector3()), uMud: v(0), uZN: v(0.25), uCells: v(Array.from({ length: MAX_CELLS }, () => new T.Vector4())), ...roomUniforms(), uFire: v(new T.Vector4()), uFireK: v(1), uCam: v(new T.Vector3()), uSun: v(SUN), uSunC: v(new T.Vector3()), uAmbT: v(new T.Vector3()), uAmbB: v(new T.Vector3()), uClock: v(0), uRainy: v(0), uSkyMix: v(0), tSkyA: v(null), tSkyB: v(null), tNoise: v(nz), tWaves: v(wv), uHD: v(hd), tMat: v(this.mats.texture), tH: v(null), tHa: v(null), s0: v(null), s0a: v(null), s1a: v(null), s2a: v(null), uFlowClock: v(0), tSilt: v(null), s1: v(null), s2: v(null), tLight: v(null), tL0: v(null), tTrees: v(null), tG: v(null), tP1: v(null), tScene: v(null), tDepth: v(null), tShadow: v(null), tShadow2: v(null), uShM2: v(new T.Matrix4()), uShP2: v(new T.Vector4()), uScar:v(new T.Vector4()),uScarSize:v(new T.Vector4()),uPrints:v(Array.from({length:24},()=>new T.Vector4())),uPrintCount:v(0),uRuts:v(Array.from({length:16},()=>new T.Vector4())),uContactCount:v(0),uContact:v(Array.from({length:16},()=>new T.Vector4())),uRutCount:v(0),tSoil: v(null), tSoil0: v(null), tWind: v(null), uWind: v(new T.Vector4(1, 0, 1, 0)), uGO: v(new T.Vector2()), uNight: v(0), tLogs: v(null), uSub: v(new T.Vector4()), tLogB: v(null), tGa: v(null), uMixG: v(1), uPuff: v(420), tTrees_: v(null), uFlH: v(1), tDisp: v(this.ocean.d.texture), tSlope: v(null), uMix: v(1), uGridY: v(0), uK: v(q.K), uFn: v(q.fft), uFin: v(q.fin*1.3), uFlood: v(0), uTs: v(new T.Vector4()), uTn: v(1), uEbb: v(0), tWash: v(null), uFw: v(new T.Vector2()), uShM: v(new T.Matrix4()), uShP: v(new T.Vector4(0, 0, q.taps, 0)), uRes: v(new T.Vector4()), uSSR: v(q.ssr), uTier: v(tier), uMS: v(q.msaa), uR: v(6), uTool: v(0), N: v(1), L: v(1) };
    const mat = (vs, fs, o = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: this.u, ...o }), DS = { side: T.DoubleSide };
    this.drawDebris=debrisView(this.scene,mat);
    this.sky = new Sky(this.P, this.u, buildNoise3D(q.n3), ...q.sky); this.post = new Post(this.P, q);
    this.lit = new T.WebGLRenderTarget(768, 768, { depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); this.mLit = this.P.mat(X.LIT_F(CLOUD), this.u); this.u.tLight.value = this.lit.texture;
    // карта теней от растений: подстраивает охват под удаление камеры
    const shadowMap = (S) => { const d = new T.DepthTexture(S, S, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; return new T.WebGLRenderTarget(S, S, { depthTexture: d, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); };
    this.sh = shadowMap(q.shadow); this.u.tShadow.value = this.sh.depthTexture; this.shFar = shadowMap(q.sh2); this.u.tShadow2.value = this.shFar.depthTexture; renderer.initRenderTarget(this.sh); renderer.initRenderTarget(this.shFar); // вторая карта: тени дальних деревьев
    this.mLand = mat(X.GRID_V(false), X.LAND_F); this.mWater = mat(X.GRID_V(true), X.WATER_F, DS);
    this.mTree = mat(X.TREE_V(false), X.TREE_F, { ...DS, alphaToCoverage: q.msaa > 0 }); this.mTreeS = mat(X.TREE_V(true), X.TREE_S, DS); this.mRock = mat(X.ROCK_V(false), X.ROCK_F); this.mRockS = mat(X.ROCK_V(true), X.EMPTY_F);
    this.mSky = mat(X.SKY_V, X.SKY_F, { ...DS, depthWrite: false });
    const sg = new T.BufferGeometry(), sp = [], qd = (a, b, c, e) => sp.push(...a, ...b, ...c, ...a, ...c, ...e);
    qd([-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]); qd([1, -1, 1], [-1, -1, 1], [-1, 1, 1], [1, 1, 1]); qd([1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]); qd([-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1]); qd([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]); qd([-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]);
    sg.setAttribute('position', new T.BufferAttribute(new Float32Array(sp), 3)); this.add(this.scene, new T.Mesh(sg, this.mSky), 5);
    // земля и вода: одна плитка, которую рисуем много раз в нужном размере
    const grid = (m, sc, o, P) => { const pos = [], idx = []; for (let j = 0; j <= P; j++) for (let i = 0; i <= P; i++) pos.push(i, 0, j);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * (P + 1) + i, b = a + 1, c = a + P + 1, d = c + 1; ((i + j) & 1) ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1)); const a = new T.InstancedBufferAttribute(new Float32Array(1600 * 4), 4); a.setUsage(T.DynamicDrawUsage); g.setAttribute('aN', a); const o_ = this.add(sc, new T.Mesh(g, m), o); return { g, a, o: o_ }; };
    this.gLand = grid(this.mLand, this.scene, 4, q.PL); this.mLandHole = mat(X.GRID_V(false), X.LAND_HOLE_F, DS); this.gHole = grid(this.mLandHole, this.scene, 4, q.PL); this.gHole.g.instanceCount = 0; this.gWater = grid(this.mWater, this.wet, 2, q.P);
    // трава: густая рядом, реже вдали
    this.grass = []; const gr = (n, b, S_, inner, grow, wide) => { if (!n) return; const m = mat(X.GRASS_V, X.GRASS_F, DS); m.uniforms = { ...this.u, uS: v(S_), uGr: v(new T.Vector4(inner, grow, wide, 0)) }; const g = this.add(this.scene, new T.Mesh(G.grass(n, b), m), 3); g.S = S_; this.cells(g); this.grass.push(g); };
    if (tier > 1) { gr(q.grass[0], q.grass[1], 26, 0.01, 1, 1); gr(q.grass[2], q.grass[3], 84, 10, 1.25, 2.3); } else { gr(q.grass[0], q.grass[1], 20, 0.01, 1, 1.05); gr(q.grass[2], q.grass[3], 52, 8, 1.2, 2.4); }
    const bl = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, ...DS };
    this.r=renderer;this.winter=new WinterView(this,mat);this.house=new HouseView(this,mat,X,G.boulder);this.iceBuild=new IceBuild(this,mat,X);this.cave=new CaveView(this,mat,X);this.snowPlay=new SnowView(this,mat,X,WORLD.toFixed(1));this.dust=new Puffs(this,mat,bl);
    const steam=G.points(tier?1280:720,[-1,-1,0,1,-1,0,1,1,0,-1,-1,0,1,1,0,-1,1,0]);
    this.steam=this.add(this.wet,new T.Mesh(steam,mat(STEAM_V,STEAM_F,bl)),4);
    this.steam.visible=false;
    this.rain = this.add(this.wet, new T.Mesh(G.points(tier ? 3200 : 1200, [-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), mat(X.RAIN_V, X.RAIN_F, bl)), 5);
    this.add(this.scene, new T.Mesh(G.points(16, [0, 0, 0.32, -0.62, 0, 0.12, 0, 0, -0.14, 0, 0, 0.32, 0, 0, -0.14, 0.62, 0, 0.12, -0.62, 0, 0.12, -1.35, 0, -0.16, -0.5, 0, -0.10, 0.62, 0, 0.12, 0.5, 0, -0.10, 1.35, 0, -0.16, 0, 0.05, 0.5, 0.09, 0, -0.1, -0.09, 0, -0.1, 0, 0, -0.1, 0.12, 0, -0.45, -0.12, 0, -0.45]), mat(X.GULL_V, X.GULL_F, DS)), 4);
    const lg = G.log(); lg.instanceCount = LOGS * LOGS; this.logs = this.add(this.scene, new T.Mesh(lg, mat(X.LOG_V, X.TREE_F, { ...DS, alphaToCoverage: q.msaa > 0 })), 1); this.spray = this.add(this.wet, new T.Mesh(G.points(tier > 1 ? 900 : 420, [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), mat(X.SPRAY_V, X.SPRAY_F, bl)), 4);
    this.puff = this.add(this.wet, new T.Mesh(G.points([0, 1200, 2600, 4200][tier], [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), mat(X.PUFF_V, X.PUFF_F, bl)), 4);
    this.frustum = new T.Frustum(); this.pm = new T.Matrix4(); this.box = new T.Box3(); this.island = []; this.n = 0; this.warm = new T.Vector3(1, 1, 1); this.sunS = new T.Vector4(); this.tmp = new T.Vector3(); this.exp = 1; this.real = new T.Vector3(); this.weather = new Weather(); this.bend = 1; this.seen = { p: new T.Vector3(1e9, 0, 0), d: new T.Vector3(), n: 0 }; this.setHour(9.5);
  }
  setHour(h, soft) { // солнце встаёт в 5:30 и садится в 20:00, ночью светит луна. soft: время идёт само, небо обновится постепенно
    this.hour = h = ((h % 24) + 24) % 24; const day = h >= 5.5 && h <= 20, a = day ? (h - 5.5) / 14.5 * Math.PI : ((h + 4) % 24) / 9.5 * Math.PI, R = this.real;
    if (day) R.set(-Math.cos(a) * 0.9, Math.sin(a) * 1.02 - 0.012, 0.52).normalize(); else R.set(Math.cos(a) * 0.9, -Math.sin(a) * 0.85 - 0.012, 0.52).normalize();
    const n = this.u.uNight.value = wave01(-0.05, -0.17, R.y); if (R.y > -0.05) SUN.set(R.x, Math.max(R.y, 0.012), R.z).normalize(); else SUN.set(Math.cos(a) * 0.62, 0.22 + 0.62 * Math.sin(a), -0.55).normalize();
    this.sky.real.copy(R); this.night = n; if (soft) this.relit = true; else this.dirty = true; }
  // Трава разложена по клеткам, на видеокарту идут только клетки перед камерой
  cells(g) {
    const A = g.geometry.attributes.aG, src = A.array, n = src.length / 4, C = 10, L = Array.from({ length: C * C }, () => []); for (let i = 0; i < n; i++) L[Math.min(C - 1, src[i * 4 + 1] * C | 0) * C + Math.min(C - 1, src[i * 4] * C | 0)].push(i);
    g.cells = L.map((l) => { const o = new Float32Array(l.length * 4); l.forEach((i, k) => o.set(src.subarray(i * 4, i * 4 + 4), k * 4)); return o; }); A.setUsage(T.DynamicDrawUsage); g.key = '';
  }
  trimGrass(g) {
    const S = g.S, C = 10, u = this.u, c = this.cam.position, fw = u.uFw.value, cx = c.x + fw.x * S * 0.3, cz = c.z + fw.y * S * 0.3, w = S / C, out = [], B = this.box, py = this.pyr, ch = this.sim.changed;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { let x = (i + 0.5) * w, z = (j + 0.5) * w; x += S * Math.round((cx - x) / S); z += S * Math.round((cz - z) / S); const d = Math.hypot(x - cx, z - cz); if (d > S * 0.49 + w * 0.71) continue;
      const k = Math.min(py.w - 1, Math.max(0, (z / WORLD + 0.5) * py.w | 0)) * py.w + Math.min(py.w - 1, Math.max(0, (x / WORLD + 0.5) * py.w | 0)), e = w * 0.5 + 0.7; B.min.set(x - e, ch ? -30 : py.lo[k] - 14, z - e); B.max.set(x + e, ch ? 250 : py.hi[k] + 14, z + e); if (this.frustum.intersectsBox(B)) out.push([Math.hypot(x - c.x, z - c.z), j * C + i]); }
    const key = out.map((o) => o[1]).join(); if (key === g.key) return; g.key = key; out.sort((a, b) => a[0] - b[0]); const A = g.geometry.attributes.aG; let n = 0; for (const [, i] of out) { A.array.set(g.cells[i], n * 4); n += g.cells[i].length / 4; } g.geometry.instanceCount = n; A.clearUpdateRanges(); A.addUpdateRange(0, n * 4); A.needsUpdate = true; g.count = n;
  }
  get held() { return this.held_ ||= new Held(this); }
  get camp() { return this.camp_ ||= new Camp(this); }
  add(sc, m, order) { m.frustumCulled = false; m.renderOrder = order; sc.add(m); return m; }
  setIsland(sim, isl) {
    this.island.forEach(([s, m]) => { s.remove(m); m.geometry.dispose(); }); this.island = []; this.u.tTrees.value?.dispose(); this.u.tTrees.value=null; const put = (s, g, m, o) => { const x = this.add(s, new T.Mesh(g, m), o); this.island.push([s, x]); return x; };
    const N = sim.N; // пирамида высот: что отсечь по глубине и по обзору
    let w = N / 16, lo = new Float32Array(w * w).fill(1e9), hi = new Float32Array(w * w).fill(-1e9); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = (j >> 4) * w + (i >> 4), b = isl.data[(j * N + i) * 4]; if (b < lo[c]) lo[c] = b; if (b > hi[c]) hi[c] = b; }
    this.pyr = { w, lo, hi };
    const ground = sim.ground || isl.data, hAt = (t) => ground[(Math.floor((t.z / WORLD + 0.5) * N) * N + Math.floor((t.x / WORLD + 0.5) * N)) * 4], hMid = (t) => { const a = Math.min(N - 1.01, Math.max(0, (t.x / WORLD + 0.5) * N - 0.5)), b = Math.min(N - 1.01, Math.max(0, (t.z / WORLD + 0.5) * N - 0.5)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, q = (j * N + i) * 4, r = q + N * 4; return (ground[q] * (1 - u) + ground[q + 4] * u) * (1 - v) + (ground[r] * (1 - u) + ground[r + 4] * u) * v; }, geo = { fir: G.conifer, palm: G.palm, leaf: G.broadleaf, bush: G.bush }; this.kinds = [];
    const mk = (x, n, mt, sc, second) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(n * (second === 'aS' ? 4 : 1)), second === 'aS' ? 4 : 1); a.setUsage(T.DynamicDrawUsage); b.setUsage(T.DynamicDrawUsage); x.setAttribute('aT', a); x.setAttribute(second, b); x.instanceCount = 0; return { m: put(sc, x, mt, 1), x, a, b, n: 0, cap: n }; };
    for (const k of KINDS) { const L = (k === 'bush' ? isl.bushes : isl.trees.filter((t) => t.kind === k)).map((t) => ({ ...t, id:treeKey(t), h: hAt(t) })), n = Math.max(1, L.length), bush = k === 'bush';
      this.kinds.push({ C: chunks(L), bush, R: k === 'fir' ? 5 : bush ? 1.6 : 4.4, H: bush ? 0.6 : 4, near: mk(geo[k](true), Math.min(n, 1500), this.mTree, this.scene, 'aB'), mid: bush ? null : mk(geo[k](false), n, this.mTree, this.scene, 'aB'), far: bush ? null : mk(G.distant(k), n, this.mTree, this.scene, 'aB'), sh: mk(this.tier === 3 && k !== 'fir' ? geo[k](true) : geo[k](false), Math.min(n, 2500), this.mTreeS, this.shade, 'aB'), sf: bush ? null : mk(G.distant(k), n, this.mTreeS, this.shade, 'aB') }); }
    this.rocks = { L: isl.rocks.map((t) => { const h = hMid(t); return { ...t, h, h0: h }; }), K: [0, 1, 2, 3, 4].map((k) => { const n = Math.max(1, isl.rocks.filter((t) => (t.k || 0) === k).length); return { near: mk(G.boulder(this.tier > 1 ? 3 : 2, k), Math.min(n, 1200), this.mRock, this.scene, 'aS'), mid: mk(G.boulder(1, k), n, this.mRock, this.scene, 'aS'), sh: mk(G.boulder(1, k), n, this.mRockS, this.shade, 'aS') }; }) };
    this.treeSource=isl.trees;this.manualSeen=-1;this.updateTreeShade(sim);this.manualSeen=sim.manualVersion;
    this.u.N.value = N; this.u.L.value = sim.L; this.u.tWind.value = sim.wind.texture; this.u.tSoil.value = sim.soil; this.n = 0; this.seen.p.x = 1e9; this.dirty = true; this.sorted = null; this.rolled = sim.rockPos || null; this.takenSeen = -1;
  }
  updateTreeShade(sim){
    // полумрак под кронами
    const S = 2048, d = new Uint8Array(S * S), px = S / WORLD; for (const t of this.treeSource) { if(sim.felled.has(treeKey(t)))continue; const x = (t.x + WORLD / 2) * px, y = (t.z + WORLD / 2) * px, r = Math.max(1.5, (t.kind === 'palm' ? 1.9 : 2.7) * t.s * px); for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { if (i < 0 || j < 0 || i >= S || j >= S) continue; const c = j * S + i, v = 255 * Math.max(0, 1 - (Math.hypot(i - x, j - y) / r) ** 2) * (t.kind === 'palm' ? 0.5 : 1); d[c] = Math.min(255, d[c] + v); } }
    const tt=this.u.tTrees.value;
    if(tt?.image?.data?.length===d.length){tt.image.data.set(d);tt.needsUpdate=true;}
    else {const tex=new T.DataTexture(d,S,S,T.RedFormat,T.UnsignedByteType);tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;this.u.tTrees.value=tex;}
  }
  // Только видимое: подробные рядом с камерой, лёгкие дальше. Списки обновляются, когда камера сдвинулась или повернулась
  fillers() {
    const w = (o, t) => { if (o.n >= o.cap) return; const i = o.n++, a = o.a.array; a[i * 4] = t.x; a[i * 4 + 1] = t.z; a[i * 4 + 2] = t.s; a[i * 4 + 3] = t.r; if (o.b.itemSize === 1) o.b.array[i] = t.h; else { o.b.array[i * 4] = t.sx; o.b.array[i * 4 + 1] = t.sy + 4 * (t.m || 0); o.b.array[i * 4 + 2] = t.sz; o.b.array[i * 4 + 3] = t.w || 0; } };
    const end = (l) => { for (const o of l) if (o) { o.x.instanceCount = o.n; o.m.visible = o.n > 0; if (!o.n) continue; o.a.clearUpdateRanges(); o.a.addUpdateRange(0, o.n * 4); o.b.clearUpdateRanges(); o.b.addUpdateRange(0, o.n * o.b.itemSize); o.a.needsUpdate = o.b.needsUpdate = true; } };
    return [w, end];
  }
  sortView(fwd) {
    const c = this.cam.position, s = this.seen, moved = s.p.distanceToSquared(c), turned = s.d.dot(fwd); if (moved < 0.2 && turned > 0.9998 && ++s.n < 40) return; if (moved < 9 && turned > 0.995 && ++s.n < 3) return; s.p.copy(c); s.d.copy(fwd); s.n = 0;
    const nr = this.q.near ** 2, md = this.q.mid ** 2, [w, end] = this.fillers(), P = this.frustum.planes.slice(0, 4).map((p) => [p.normal.x, p.normal.y, p.normal.z, p.constant]), lost = this.sim.changed ? 60 : 1.5;
    const sees = (x, y, z, r) => { for (const p of P) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false; return true; }; // запас r растёт с расстоянием: за 2 кадра камера успевает повернуться
    for (const K of this.kinds) { K.near.n = 0; if (K.mid) K.mid.n = K.far.n = 0; const N1 = [], N2 = [];
      for (const g of K.C) { const gd = Math.hypot(g.x - c.x, g.h - c.y, g.z - c.z); if ((K.bush && gd - g.r > this.q.near * 1.6) || !sees(g.x, g.h, g.z, g.r + lost + gd * 0.13)) continue; for (const t of g.L) { if(!K.bush&&this.sim.felled.has(t.id))continue; const dx = t.x - c.x, dy = t.h - c.y, dz = t.z - c.z, d = dx * dx + dy * dy + dz * dz; if (K.bush && d >= nr * 2.4) continue; if (!sees(t.x, t.h + K.H * t.s, t.z, K.R * t.s + lost + Math.sqrt(d) * 0.13)) continue; t.d = d; if (d < nr * (K.bush ? 2.4 : 1)) N1.push(t); else if (d < md) N2.push(t); else if (d < 2.6e6 || t.r > 3.1) w(K.far, t); } } // дальше 1600 м рисуем каждое второе: деревья там мельче точки
      const by = (a, b) => a.d - b.d; N1.sort(by); for (const t of N1) w(K.near, t); if (K.mid) { N2.sort(by); for (const t of N2) w(K.mid, t); } end([K.near, K.mid, K.far]); } // ближние первыми: они закрывают дальние, лишнее не красится
    this.stones(); }
  // Поднятые руками валуны с острова исчезают: дальше их рисует house-view.js
  syncTaken(sim) { this.takenSeen = sim.takenVersion; this.rocks.L.forEach((t, i) => { t.gone = sim.taken.has(sim.rockIds?.[i]); }); this.seen.p.x = 1e9; this.n = 0; }
  // Камни догоняют места, которые посчитала видеокарта
  follow(dt) {
    const L = this.rocks.L, p = this.rolled, k = 1 - Math.exp(-dt * 12); let more = false; for (let i = 0; i < L.length && i * 4 < p.length; i++) { if (p[i * 4 + 2] < -900) { if (L[i].w === undefined) continue; L[i].w = undefined; L[i].x = p[i * 4]; L[i].z = p[i * 4 + 1]; L[i].h = L[i].h0; more = true; continue; } const t = L[i], dx = p[i * 4] - t.x, dz = p[i * 4 + 1] - t.z, d = dx * dx + dz * dz; if (d < 1e-4) { t.h = p[i * 4 + 2]; continue; } const q = d > 900 ? 1 : k; t.x += dx * q; t.z += dz * q; t.h = p[i * 4 + 2]; t.w = (t.w || 0) + (p[i * 4 + 3] - (t.w || 0)) * q; more = true; } if (!more && this.sim.roll <= 0) this.rolled = null; return more; }
  stones() {
    const c = this.cam.position, [w, end] = this.fillers(), P = this.frustum.planes.slice(0, 4).map((p) => [p.normal.x, p.normal.y, p.normal.z, p.constant]), lost = this.sim.changed ? 60 : 1.5, sees = (x, y, z, r) => { for (const p of P) if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) return false; return true; };
    const R = this.rocks, all = []; for (const k of R.K) { k.near.n = k.mid.n = 0; all.push(k.near, k.mid); } for (const t of R.L) { if (t.gone) continue; const dx = t.x - c.x, dy = t.h - c.y, dz = t.z - c.z, d = dx * dx + dy * dy + dz * dz, v = d / (t.s * t.s); if (v < 90000 && sees(t.x, t.h, t.z, t.s * 2.2 + lost + Math.sqrt(d) * 0.13)) { const k = R.K[t.k || 0]; w(v < 1600 && k.near.n < k.near.cap ? k.near : k.mid, t); } } end(all);
  }
  shadows(focus, dist, far) {
    let half = 34; if (far) half = 430; else while (half < dist * 1.15 && half < 1000) half *= 1.45; const T_ = far ? this.shFar : this.sh, S = T_.width, s = SUN, up = Math.abs(s.y) > 0.98 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0), x = new T.Vector3().crossVectors(up, s).normalize(), y = new T.Vector3().crossVectors(s, x), tx = 2 * half / S;
    const a = Math.round(x.dot(focus) / tx) * tx, b = Math.round(y.dot(focus) / tx) * tx, c = s.dot(focus), D = 1500, u = this.u; // привязка к текселям, чтобы тени не дрожали
    (far ? u.uShM2 : u.uShM).value.set(x.x / half, x.y / half, x.z / half, -a / half, y.x / half, y.y / half, y.z / half, -b / half, -s.x / D, -s.y / D, -s.z / D, c / D, 0, 0, 0, 1); (far ? u.uShP2 : u.uShP).value.set(1.0 / S, tx * 1.6 + 0.02, far ? 1 : this.q.taps, half); if (!far) this.half = half;
    // в тени попадает то, чья тень может задеть карту: проверка в координатах солнца
    const [w, end] = this.fillers(), nr = this.q.near ** 2, C = this.cam.position, fine = half < 110, hit = (t, r) => Math.abs(x.x * t.x + x.y * t.h + x.z * t.z - a) < half + r && Math.abs(y.x * t.x + y.y * t.h + y.z * t.z - b) < half + r;
    for (const K of this.kinds) { K.sh.n = 0; if (K.sf) K.sf.n = 0; for (const g of K.C) { if (!fine && K.bush) break; if (!hit(g, g.r + 9)) continue; for (const t of g.L) { if(!K.bush&&this.sim.felled.has(t.id))continue; if (!hit(t, 9)) continue; if (fine) { if (!K.bush || (t.x - C.x) ** 2 + (t.z - C.z) ** 2 < nr * 2.4) w(K.sh, t); } else w(K.sf, t); } } end([K.sh, K.sf]); }
    const R = this.rocks, rs = R.K.map((k) => k.sh); for (const o of rs) o.n = 0; if (half < 260) for (const t of R.L) if (!t.gone && t.s > half * 0.006 && hit(t, t.s * 2.2)) w(rs[t.k || 0], t); end(rs);
    if (far) { const k = u.uShM.value; this.keep ||= new T.Matrix4(); this.keep.copy(k); k.copy(u.uShM2.value); this.draw(T_); k.copy(this.keep); } else this.draw(T_);
  }
  draw(target) { this.r.setRenderTarget(target); this.r.setClearColor(0, 1); this.r.clear(true, true, false); this.r.render(this.shade, this.cam); }
  // Дерево квадратов: делим плитку, пока она близко к камере
  tiles(sim, water) {
    const q = this.q, c = this.cam.position, K = q.K, P = water ? q.P : q.PL, py = this.pyr, HW = WORLD / 2, cell = sim.L, o = water ? this.gWater : this.gLand, A = o.a.array, leaf = P * Math.min(cell / (water ? q.fine : 1), sim.earth.cells.size && (!water || sim.earth.water.size) ? .23 : this.u.uWinter.value ? (water ? .42 : .23) : this.cave.mouths.length ? .23 : Infinity), out = [], wet = sim.wetMap, amp = this.waves * 1.6 + (sim.tsu ? sim.tsu.height * 1.2 : 0) + 2, flood = sim.flood > 0, fin = this.u.uFin.value, B = this.box;
    const range = (x, z, s) => { let i0 = Math.floor((x + HW) / WORLD * py.w), i1 = Math.ceil((x + s + HW) / WORLD * py.w) - 1, j0 = Math.floor((z + HW) / WORLD * py.w), j1 = Math.ceil((z + s + HW) / WORLD * py.w) - 1; const outside = i0 < 0 || j0 < 0 || i1 >= py.w || j1 >= py.w; i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(py.w - 1, i1); j1 = Math.min(py.w - 1, j1); let lo = outside ? -46 : 1e9, hi = outside ? -46 : -1e9, w = outside; for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * py.w + i; if (py.lo[k] < lo) lo = py.lo[k]; if (py.hi[k] > hi) hi = py.hi[k]; if (wet[k] || (flood && py.lo[k] < 34 * sim.floodH)) w = true; } return [lo, hi, w]; };
    const rec = (x, z, s) => {
      const dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s), d = Math.hypot(dx, dz, this.u.uGridY.value), split = s > leaf * 1.01 && d < 2 * (s / 2) * K; const big = s > WORLD * 1.01; const [lo, hi, w] = big ? [-46, 200, true] : range(x, z, s);
      if (water) { if (!w) return; if (lo > 1 && Math.hypot(dx, dz, Math.max(0, c.y - hi - 6)) > fin) return; /* высота камеры считается от земли, а не от моря: иначе ручьи на горе пропадали раньше, чем их начинала рисовать земля */ B.min.set(x - 6, Math.min(-amp, lo), z - 6); B.max.set(x + s + 6, Math.max(amp, hi + (sim.changed ? 200 : 4)), z + s + 6); } else { if (hi < -30) return; B.min.set(x, lo - 28, z); B.max.set(x + s, hi + (sim.changed ? 200 : 4), z + s); }
      if (!this.frustum.intersectsBox(B)) return; if (split) { const h = s / 2; rec(x, z, h); rec(x + h, z, h); rec(x, z + h, h); rec(x + h, z + h, h); return; } if (out.length < 1600) out.push([d, x, z, s]); };
    if (water) rec(-4 * WORLD, -4 * WORLD, 8 * WORLD); else rec(-HW, -HW, WORLD); out.sort((a, b) => a[0] - b[0]);
    if (!water) { const m = this.cave.mouths, B_ = this.gHole.a.array; let n = 0; if (m.length) for (let i = 0; i < out.length;) { const [d, x, z, s] = out[i]; if (d < 100 && n < 1600 && m.some((q) => x < q[2] + 2 && x + s > q[0] - 2 && z < q[3] + 2 && z + s > q[1] - 2)) { B_[n * 4] = x; B_[n * 4 + 1] = z; B_[n * 4 + 2] = s / P; B_[n * 4 + 3] = s; n++; out.splice(i, 1); } else i++; } this.gHole.g.instanceCount = n; this.gHole.o.visible = n > 0; if (n) { this.gHole.a.clearUpdateRanges(); this.gHole.a.addUpdateRange(0, n * 4); this.gHole.a.needsUpdate = true; } } // плитки над пещерами рисует шейдер с дырами
    out.forEach(([, x, z, s], i) => { A[i * 4] = x; A[i * 4 + 1] = z; A[i * 4 + 2] = s / P; A[i * 4 + 3] = s; }); o.g.instanceCount = out.length; o.a.clearUpdateRanges(); o.a.addUpdateRange(0, out.length * 4); o.a.needsUpdate = true;
  }
  updateHydro(sim,pending,preview) {
    const change=(name,items,point)=>{
      const old=this[name];if(old){this.scene.remove(old);old.geometry.dispose();old.material.dispose();}
      this[name]=hydroMesh(items,sim.N,point,this.u,name==='hydroGuide');if(this[name])this.scene.add(this[name]);
    };
    if(this.hydroSim!==sim||this.hydroVersion!==sim.hydroVersion){
      change('hydroMesh',sim.hydro,null);this.hydroVersion=sim.hydroVersion;
    }
    if(this.hydroSim!==sim||this.hydroPending!==pending||this.hydroPreview!==preview){
      change('hydroGuide',preview?[preview]:[],pending);this.hydroPending=pending;this.hydroPreview=preview;
    }
    this.hydroSim=sim;
  }
  updateManualObjects(sim,preview){
    const remove=name=>{const m=this[name];if(m){this.scene.remove(m);m.geometry.dispose();m.material.dispose();this[name]=null;}};
    const Wn=sim.winter,look=Wn?.active?{ice:Math.round(Wn.icicle*8)/8,snow:Math.round(8*(1-Wn.melt))/8}:{ice:0,snow:0},lk=look.ice*100+look.snow;
    if(this.timberSim!==sim||this.partsVersion!==sim.partsVersion||this.partsLook!==lk){this.partsLook=lk;remove('partsMesh');this.partsMesh=hydroMesh([],sim.N,null,this.u,false,sim.parts,look);if(this.partsMesh)this.scene.add(this.partsMesh);this.partsVersion=sim.partsVersion;}
    if(this.timberSim!==sim||this.partGuide!==preview){remove('partsGuide');this.partsGuide=preview?hydroMesh([],sim.N,null,this.u,true,[preview]):null;if(this.partsGuide)this.scene.add(this.partsGuide);this.partGuide=preview;}
    this.timberSim=sim;this.timberMeshes||=new Map();
    const active=new Set(sim.timber.map(b=>b.id));
    for(const [id,m] of this.timberMeshes)if(!active.has(id)){this.scene.remove(m);m.geometry.dispose();this.timberMeshes.delete(id);}
    if(!sim.timber.length)return;
    this.timberMaterial||=new T.RawShaderMaterial({glslVersion:T.GLSL3,side:T.DoubleSide,alphaToCoverage:this.q.msaa>0,uniforms:this.u,
      vertexShader:`precision highp float;in vec3 position,normal,color,aE;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec3 vP,vN,vC,vE;out float vY,vLoad;void main(){vLoad=0.;vP=(modelMatrix*vec4(position,1.)).xyz;vN=normalize(mat3(modelMatrix)*normal);vC=color;vE=aE;vY=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`,
      fragmentShader:X.TREE_F});
    const up=new T.Vector3(0,1,0),axis=new T.Vector3();
    for(const b of sim.timber){
      const tree=b.state==='fall'||b.state==='fallen',type=tree?b.kind:'log';let m=this.timberMeshes.get(b.id);
      if(m&&m.timberType!==type){this.scene.remove(m);m.geometry.dispose();this.timberMeshes.delete(b.id);m=null;}
      if(!m){const src=tree?(b.kind==='palm'?G.palm(true):b.kind==='leaf'?G.broadleaf(true):G.conifer(true)):G.cutLog(),g=new T.BufferGeometry();for(const name of ['position','normal','color','aE'])g.setAttribute(name,src.getAttribute(name));m=new T.Mesh(g,this.timberMaterial);m.timberType=type;this.add(this.scene,m,1);this.timberMeshes.set(b.id,m);}
      const a=timberAxis(b);m.position.set(b.x,b.y,b.z);m.quaternion.setFromUnitVectors(up,axis.set(a.x,a.y,a.z).normalize());if(tree){m.scale.setScalar(b.size);m.rotateY(b.roll||0);}else if(b.flat){m.rotateY(Math.atan2(a.x,a.z));m.scale.set(.42,b.length,.05);}else{m.rotateY(b.spin||0);m.scale.set(b.radius,b.length,b.radius);}
    }
  }
  render(sim, dt, physicsDt = dt) {
    drawEjecta(this,sim);
    const heat=sim.u.uHeat.value;
    this.u.uHeat.value.copy(heat);
    this.u.uEarlier.value=sim.u.uEarlier.value;
    this.u.tHotWater.value=sim.A;
    this.steam.visible=heat.z>0&&heat.w<30;
    const u = this.u, c = this.cam, q = this.q, r = this.r, W_ = this.weather; this.sim = sim; if(this.takenSeen!==sim.takenVersion)this.syncTaken(sim); if(this.manualSeen!==sim.manualVersion){this.manualSeen=sim.manualVersion;this.updateTreeShade(sim);this.seen.p.x=1e9;this.n=0;} u.uClock.value += dt; u.uFlowClock.value += physicsDt; u.uWind.value.copy(W_.vec); u.uGO.value.copy(W_.offset); this.sky.off.copy(W_.offset); u.uCam.value.copy(c.position); const rainy = u.uRainy.value; sim.tsuShown(u.uTs.value); u.uTn.value = sim.u.uTn.value; u.tWash.value = sim.wash[0].textures[0]; u.tFrost.value = sim.u.tFrost.value; u.uEbb.value = sim.u.uEbb.value; u.tSilt.value = sim.silt[0].textures[0];
    this.house.update(sim,c.position,dt);this.iceBuild.update(sim,c.position);this.snowPlay.update(sim.play,c.position);this.dust.update(dt,W_.vec);
    this.winter.update(sim.winter,u,c.position,true,dt);
    sim.earth.upload(sim.u.tEarth.value,sim.u.uEarth.value,c.position.x,c.position.z);
    u.tNative.value=sim.u.tNative.value; u.tEarth.value=sim.u.tEarth.value; u.uEarth.value.copy(sim.u.uEarth.value);
    const w = sim.tsu, near = sim.flood > 0 && (!w || w.pos > w.hit - 260 * sim.floodH); u.uFlood.value += ((near ? 1 : 0) - u.uFlood.value) * Math.min(1, dt * 0.4); u.uFin.value += ((near ? 4000 : q.fin*1.3) - u.uFin.value) * Math.min(1, dt * (near ? 0.8 : 0.3)); // пока вода на суше, рисуем её объёмной везде
    const scar=sim.slideScar;this.drawDebris(scar?.bodies);
    u.uContactCount.value=0;
    if(scar?.bodies)for(const q of contacts(scar.bodies))
      u.uContact.value[u.uContactCount.value++].set(...q);
    if(scar)u.uScar.value.set(scar.x,scar.z,scar.dx,scar.dz);
    u.uScarSize.value.set(scar?.a||1,scar?.b||1,scar?.t||0,scar?.rockfall?1:0);
    let count=0;
    for(const step of sim.footMud){
      const age=sim.time-step.time;
      if(age<60&&Math.hypot(step.x-c.position.x,step.z-c.position.z)<14)
        u.uPrints.value[count++].set(step.x,step.z,step.yaw,Math.min(1,(60-age)/24)*(step.pressure??1));
    }
    u.uPrintCount.value=count;
    let nr=0;
    if(scar?.tracks)for(let j=scar.tracks.length-1;j>=0&&nr<16;j--){
      const p=scar.tracks[j];
      if(scar.t-p.t>36)break;
      if(Math.hypot(p.x-c.position.x,p.z-c.position.z)<32)
        u.uRuts.value[nr++].set(p.x,p.z,p.dx,p.dz);
    }
    u.uRutCount.value=nr;
    u.tHa.value = sim.hh[0].texture; u.tH.value = sim.hh[1].texture; u.uMix.value = sim.mix; [u.s0a.value, u.s1a.value, u.s2a.value] = sim.ss[0].textures; [u.s0.value, u.s1.value, u.s2.value] = sim.ss[1].textures; u.tP1.value = sim.p[1].texture; { const p = sim.Gp && sim.Gp !== sim.G ? sim.Gp : sim.G; u.tG.value = sim.G; u.tGa.value = p; u.uMixG.value = sim.treeMix; } u.tSoil.value = sim.soil; u.tSoil0.value = sim.soil0; u.tL0.value = sim.light.texture;
    if (this.dirty || this.relit || Math.abs(rainy - (this.lr ?? -1)) > 0.02) { this.relit = false; this.exp = this.sky.light(this.real, rainy, this.night); this.lr = rainy; const w = Math.max(0, 1 - Math.abs(this.real.y) * 3); this.warm.set(1 + 0.05 * w, 1, 1 - 0.04 * w); if (this.dirty) { this.sky.fill(); sim.relight(SUN); sim.blow(W_.vec); this.P.run(this.mLit, this.lit); } this.dirty = false; }
    // тяжёлые, но медленные вещи разнесены по разным кадрам
    const n = this.n; this.sky.update(dt * q.skyRate); if (n % 90 === 45) sim.blow(W_.vec); if (n % 24 === 5 || (sim.lightDirty && n % 6 === 5)) { sim.relight(SUN); sim.lightDirty = Math.max(0, sim.lightDirty - 1); } if (n % 12 === 7) this.P.run(this.mLit, this.lit); if (n % (sim.changed || sim.flood > 0 || sim.lightDirty ? 8 : 40) === 7) sim.readWet();
    this.ocean.update(physicsDt, this.waves * (1 + rainy * 0.25)); u.tSlope.value = this.ocean.s[1].texture;
    // С высоты ближняя граница кадра отодвигается: иначе вдали не хватает точности глубины, и вода с землёй мерцают мозаикой
    { const a = sim.vals, k = sim.ready && !this.foot ? Math.min(25, Math.max(0.25, (c.position.y - Math.max(a[8] + a[9], 0) - 14) * 0.15)) : this.caveSub ? 0.1 : 0.25; if (Math.abs(k - c.near) > c.near * 0.04) { c.near = k; c.updateProjectionMatrix(); } u.uZN.value = c.near; }
    c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    // точка, вокруг которой нужны тени: куда смотрит камера, но не дальше земли
    const ground = sim.ready ? Math.max(0, sim.vals[8]) : 0, f = this.tmp.set(0, 0, -1).applyQuaternion(c.quaternion).clone(), hgt = Math.max(1.5, c.position.y - ground), reach = Math.min(900, f.y < -0.04 ? hgt / -f.y : hgt * 12), far = Math.max(26, reach * (hgt < 6 ? 0.35 : 0.9)); u.uFw.value.set(f.x, f.z).normalize();
    { // камера под водой, а в доме под его собственной
      const a = sim.vals, C_ = this.caveSub, H = C_ ? null : sim.room(c.position.x, c.position.z, c.position.y - 1.6); const k = C_ ? C_.k : H ? (H.depth > 0.4 ? Math.min(1, Math.max(0, (H.level - 0.05 - c.position.y) / 0.35)) : 0) : sim.ready && a[9] > 0.4 ? Math.min(1, Math.max(0, (a[8] + a[9] - 0.05 - c.position.y) / 0.35)) : 0; const m = this.mud = (this.mud || 0) + ((sim.flood > 0 && a[8] > -8 ? 1 : 0) - (this.mud || 0)) * Math.min(1, dt * 0.7); this.sub = k; const ro = this.roofK = (this.roofK || 0) + ((this.iceRoof || 0) - (this.roofK || 0)) * Math.min(1, dt * 1.5), dk = 1 - 0.50 * ro; u.uSub.value.set((0.012 + 0.125 * m) * dk, (0.115 - 0.03 * m) * dk, (0.135 - 0.09 * m) * dk, k * (0.05 + 0.13 * m) * (1 + 0.35 * ro)); }
    u.uFlH.value = sim.floodH; u.uMud.value = sim.u.uMud.value; this.logs.visible = sim.changed && !!sim.logs; this.spray.visible = !!w && !this.sub;
    if (sim.advanceDebris(physicsDt, this.logs.visible)) { this.rolled = sim.rockPos; this.iceRocks(sim); }
    if (this.logs.visible) { u.tLogs.value = sim.logs[0].textures[0]; u.tLogB.value = sim.logs[0].textures[1]; u.tTrees_.value = sim.trees; }
    const moved = this.rolled && this.follow(dt); this.puff.visible = !this.sub && this.tier > 0 && (sim.flood > 0 || sim.stir > 0);
    this.cave.update(this.caveOf, c.position, dt, this.caveNow); this.sortView(f); if (moved) this.stones(); if (n % q.every === 0) this.shadows(f.clone().multiplyScalar(Math.min(reach, hgt < 6 ? 30 : reach)).add(c.position), far);
    if (this.farOk && this.half > 300) u.uShP2.value.w = 0; else if (n % 12 === 1 || !u.uShP2.value.w) this.shadows(f.clone().setY(0).multiplyScalar(260).add(c.position).setY(ground), 0, true), this.farOk = true; // первый раз рисуем всегда: пустую карту теней видеокарта не принимает и бросает весь кадр
    // Уровень детализации и сшивка плиток используют одну высоту над землёй.
    u.uGridY.value = u.uWinter.value || sim.earth.cells.size || this.cave.mouths.length ? hgt : c.position.y;
    this.tiles(sim, false); this.tiles(sim, true);
    const low = hgt < 30 && !this.noGrass && !(u.uWinter.value && u.uPile.value.x > 0.3); this.grass.forEach((g) => { g.visible = low; if (low) this.trimGrass(g); }); this.rain.visible = rainy > 0.03 && !this.deep; if (this.deep) { this.grass.forEach((g) => { g.visible = false; }); this.puff.visible = false; }
    const W = r.domElement.width, H = r.domElement.height, po = this.post; po.size(W, H); u.uRes.value.set(W, H, 1 / W, 1 / H); u.tScene.value = u.tDepth.value = null;
    r.setRenderTarget(po.a); r.setClearColor(0, 1); r.clear(true, true, false); r.render(this.scene, c);
    po.copy(c); u.tScene.value = po.a.texture; u.tDepth.value = po.a.depthTexture; r.setRenderTarget(po.b); r.render(this.wet, c);
    const s = f.copy(SUN).multiplyScalar(9000).add(c.position).applyMatrix4(this.pm), on = Math.max(0, 1 - Math.max(0, Math.max(Math.abs(s.x), Math.abs(s.y)) - 1) * 3) * (s.z < 1 ? 1 : 0) * (1 - rainy); this.sunS.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, on * (0.55 + 0.9 * Math.max(0, 1 - SUN.y * 2)) * (1 - 0.7 * this.night), 0);
    po.finish(this.exp * (1 + (this.flash || 0)), this.sunS, this.warm); this.n++;
  }
  // Программы видеокарты собираются заранее и параллельно, пока процессор строит остров
  compile() { const mats = [...Object.values(this.post.m), this.sky.m, this.mLit, ...Object.values(this.ocean.m)]; for (const s of [this.scene, this.wet, this.shade]) this.r.compile(s, this.cam); this.P.compile(mats); }
  // Камни, которые катятся по замёрзшей воде, ломают лёд. Считаем только ближние и заметные.
  iceRocks(sim) {
    const w = sim.winter, P = sim.rockPos, now = performance.now(), Q = this.rockWas, dt = Math.max(.03, (now - (this.rockAt || 0)) / 1000); this.rockWas = P; this.rockAt = now;
    if (!w?.active || !Q || Q.length !== P.length || sim.tsu || sim.flood > 0) return;
    const c = this.cam.position;
    for (let i = 0; i < this.rocks.L.length && i * 4 < P.length; i++) {
      const t = this.rocks.L[i]; if (t.gone || t.s < .3) continue;
      const x = P[i * 4], z = P[i * 4 + 1], d = Math.hypot(x - Q[i * 4], z - Q[i * 4 + 1]);
      if (d > .02 && d < 4 && Math.abs(x - c.x) < 70 && Math.abs(z - c.z) < 70) w.boulder(i, x, z, t.s, Math.min(9, d / dt), t.s * t.sy * .95);
    }
  }
  dispose() {
    for (const s of [this.scene, this.wet, this.shade]) s.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); const u = this.u; for (const t of [this.winter.map, u.tTrail, u.tBank, u.tRelief, u.tNoise, u.tWaves, u.tTrees, u.t3]) t.value?.dispose(); for (const t of [this.sh, this.shFar]) { t.depthTexture.dispose(); t.dispose(); }
    this.timberMaterial?.dispose();this.post.free(); for (const m of [...Object.values(this.post.m), this.sky.m, this.mLit]) m.dispose(); for (const t of [this.lit, this.mats, ...this.sky.rt]) t.dispose(); this.ocean.dispose();
  }
  degrade() { // слабое устройство: убираем самое дорогое на ходу
    const q = this.q; if (q.ao) q.ao = false; else if (q.ssr) { q.ssr = 0; this.u.uSSR.value = 0; } else if (q.rays) q.rays = false; else if (q.every < 6) { q.every = 6; q.near = Math.min(q.near, 34); q.mid = Math.min(q.mid, 110); this.u.uShP.value.z = q.taps = 3; } else if (this.u.uTier.value) this.u.uTier.value = 0; else if (!this.noGrass) this.noGrass = true; else { this.spent = true; return false; } return true; }
}
