// Открытый океан: спектр ветровых волн и быстрое преобразование Фурье на видеокарте.
// Три масштаба волн (зыбь, волны, рябь) лежат рядом в одной текстуре, поэтому весь расчёт занимает около двух десятков мелких проходов.
import * as T from '../lib/three.min.js';
import { Passes } from './fullscreen.js';
import { rng } from './island.js';
export const SCALES = [431, 89, 17.3];
const SPEC = `out vec4 o; uniform sampler2D t0; uniform float uT; uniform int n; uniform vec3 uLs; vec2 cm(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int k=c.x/n; ivec2 i=ivec2(c.x%n,c.y); vec2 f=vec2(i.x<n/2?i.x:i.x-n,i.y<n/2?i.y:i.y-n)*6.2831853/uLs[k]; float K=length(f); vec4 h=texelFetch(t0,c,0); if(K<1e-5){ o=vec4(0); return; }
  float w=sqrt(9.81*K*(1.+K*K*7.4e-5))*uT; vec2 e=vec2(cos(w),sin(w)), a=cm(h.xy,e)+cm(vec2(h.z,-h.w),vec2(e.x,-e.y)); vec2 ia=vec2(-a.y,a.x), dx=ia*f.x/K, dz=ia*f.y/K; o=vec4(a+vec2(-dx.y,dx.x),dz); }`;
const FFT = `out vec4 o; uniform sampler2D tA; uniform int n,uSz,uAx; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int k=c.x/n, x=uAx==0?c.x%n:c.y, h=uSz/2, e=(x/uSz)*h+x%h; ivec2 p=uAx==0?ivec2(k*n+e,c.y):ivec2(c.x,e), q=uAx==0?ivec2(k*n+e+n/2,c.y):ivec2(c.x,e+n/2);
  vec4 a=texelFetch(tA,p,0),b=texelFetch(tA,q,0); float w=6.2831853*float(x)/float(uSz); vec2 t=vec2(cos(w),sin(w)); o=a+vec4(b.x*t.x-b.y*t.y,b.x*t.y+b.y*t.x,b.z*t.x-b.w*t.y,b.z*t.y+b.w*t.x); }`;
const DISP = `out vec4 o; uniform sampler2D tA; uniform int n,uK; uniform float uAmp,uChop; void main(){ vec4 v=texelFetch(tA,ivec2(gl_FragCoord.xy)+ivec2(uK*n,0),0)*uAmp; o=vec4(v.y*uChop,v.x,v.z*uChop,1.); }`;
const SLOPE = `out vec4 o; uniform sampler2DArray tD,tP; uniform int n,uK; uniform vec3 uLs; uniform float uDt; vec3 D(ivec2 c){ return texelFetch(tD,ivec3((c+n)%n,uK),0).xyz; }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); float s=float(n)/(2.*uLs[uK]); vec3 x=(D(c+ivec2(1,0))-D(c-ivec2(1,0)))*s, z=(D(c+ivec2(0,1))-D(c-ivec2(0,1)))*s; float J=(1.+x.x)*(1.+z.z)-x.z*z.x; vec2 g=vec2(x.y/max(1.+x.x,.35),z.y/max(1.+z.z,.35)); float f=max(texelFetch(tP,ivec3(c,uK),0).z*exp(-uDt*(uK==0?.32:.7)),clamp((.70-J)*2.2,0.,1.)); o=vec4(g,f,dot(g,g)); }`;
export class Ocean {
  constructor(renderer, n) {
    this.n = n; this.P = new Passes(renderer); const C = 3, R = rng(4242), W = n * C, h = new Float32Array(W * n * 4), g = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.28318 * R());
    // границы полос не пересекаются, чтобы энергия не удваивалась
    const cut = [0, 6.2832 / SCALES[1] * 5, 6.2832 / SCALES[2] * 5, 1e3], wd = [0.80, 0.60], kp = 6.2832 / 56; let vr = 0; const a = Array.from({ length: C }, () => new Float32Array(n * n * 2));
    for (let k = 0; k < C; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i < n / 2 ? i : i - n, y = j < n / 2 ? j : j - n, dk = 6.2832 / SCALES[k], kx = x * dk, ky = y * dk, K = Math.hypot(kx, ky), q = (j * n + i) * 2; if (K <= cut[k] || K > cut[k + 1] || K < 1e-5 || Math.abs(x) >= n / 2 - 1 || Math.abs(y) >= n / 2 - 1) continue;
      const c = (kx * wd[0] + ky * wd[1]) / K, sp = k === 0 ? 3 : 1.6, dir = Math.pow(Math.max(0, 0.5 + 0.5 * c), sp * 1.6), S = Math.exp(-1.25 * (kp / K) ** 2) / K ** 4 * dir * dk * dk * (k === 2 ? 1.5 : 1), A = Math.sqrt(S); a[k][q] = g() * A; a[k][q + 1] = g() * A; vr += (a[k][q] ** 2 + a[k][q + 1] ** 2) * 2; }
    const nr = 0.25 / Math.sqrt(vr); // высота значительных волн 1 м, дальше масштабирует uAmp
    for (let k = 0; k < C; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * W + k * n + i) * 4, q = (j * n + i) * 2, m = (((n - j) % n) * n + (n - i) % n) * 2; h[o] = a[k][q] * nr; h[o + 1] = a[k][q + 1] * nr; h[o + 2] = a[k][m] * nr; h[o + 3] = a[k][m + 1] * nr; }
    const t0 = new T.DataTexture(h, W, n, T.RGBAFormat, T.FloatType); t0.needsUpdate = true; this.f = [0, 1].map(() => new T.WebGLRenderTarget(W, n, { type: T.FloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }));
    const arr = () => { const t = new T.WebGLArrayRenderTarget(n, n, C, { type: T.HalfFloatType, depthBuffer: false }), x = t.texture; x.wrapS = x.wrapT = T.RepeatWrapping; x.minFilter = T.LinearMipmapLinearFilter; x.magFilter = T.LinearFilter; x.generateMipmaps = true; x.anisotropy = 4; return t; };
    this.d = arr(); this.s = [arr(), arr()]; const v = (value) => ({ value }); this.u = { t0: v(t0), tA: v(null), tD: v(this.d.texture), tP: v(null), uT: v(0), n: v(n), uLs: v(new T.Vector3(...SCALES)), uSz: v(2), uAx: v(0), uK: v(0), uAmp: v(1), uChop: v(1.4), uDt: v(0) }; this.m = {}; for (const [k, f] of Object.entries({ SPEC, FFT, DISP, SLOPE })) this.m[k] = this.P.mat(f, this.u); this.t = 0;
  }
  dispose() { for (const t of [this.u.t0.value, ...this.f, this.d, ...this.s]) t.dispose(); for (const k in this.m) this.m[k].dispose(); }
  update(dt, amp) {
    const u = this.u, P = this.P, n = this.n; this.t += dt; u.uT.value = this.t; u.uDt.value = dt; u.uAmp.value = amp; let i = 0; P.run(this.m.SPEC, this.f[0]);
    for (const ax of [0, 1]) { u.uAx.value = ax; for (let s = 2; s <= n; s *= 2) { u.uSz.value = s; u.tA.value = this.f[i].texture; i ^= 1; P.run(this.m.FFT, this.f[i]); } } u.tA.value = this.f[i].texture;
    this.s.reverse(); u.tP.value = this.s[0].texture; for (let k = 0; k < 3; k++) { u.uK.value = k; this.d.texture.mipmapsAutoUpdate = k === 2; P.run(this.m.DISP, this.d, k); } for (let k = 0; k < 3; k++) { u.uK.value = k; this.s[1].texture.mipmapsAutoUpdate = k === 2; P.run(this.m.SLOPE, this.s[1], k); }
  }
}
