// Что видно от домов и камней: вода внутри комнат, маска «здесь дом» для воды и снега снаружи, завеса дождя под тучей
import * as T from '../lib/three.min.js';
import { bottom } from './house.js';
import { MAX_STONES, middle } from './stones.js';
import { MAX_CELLS } from './weather.js';
const M = 64; // маска 64 на 64 м вокруг камеры
const ROOMS = 12; // ближайшие дома. Маска лежит в числах, а не в текстуре: у шейдеров земли и воды все 16 мест под текстуры заняты
// a: 0 улица, 1 комната, 2 комната под крышей. r пол, g верх стен
export const ROOM_GLSL = `uniform highp uvec4 uRoomBits[${M * M / 128}]; uniform vec4 uRoomA[${ROOMS}],uRoomB[${ROOMS}]; uniform vec3 uRoomC;
vec4 roomAt(vec2 p){ int n=int(uRoomC.z+.5); if(n<1) return vec4(0.); highp ivec2 c=ivec2(floor(p-uRoomC.xy)); if(c.x<0||c.y<0||c.x>=${M}||c.y>=${M}) return vec4(0.); highp int k=c.y*${M}+c.x; if(((uRoomBits[k>>7][(k>>5)&3]>>uint(k&31))&1u)==0u) return vec4(0.);
  for(int i=0;i<${ROOMS};i++){ if(i>=n) break; vec4 A=uRoomA[i]; if(p.x>A.x&&p.y>A.y&&p.x<A.z&&p.y<A.w) return uRoomB[i]; } return vec4(0.); }
`;
const fours = () => ({ value: Array.from({ length: ROOMS }, () => new T.Vector4()) });
export const roomUniforms = () => ({ uRoomBits: { value: new Uint32Array(M * M / 32) }, uRoomA: fours(), uRoomB: fours(), uRoomC: { value: new T.Vector3() } });
const POOL_V = `in vec3 position; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; out vec3 vP; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const POOL_F = (COMMON) => `${COMMON} in vec3 vP; out vec4 o; uniform sampler2D tScene,tDepth; uniform vec4 uRes; uniform float uZN; uniform mat4 viewMatrix; float zl(float d){ return 80000.*uZN/(40000.+uZN-(d*2.-1.)*(40000.-uZN)); }
void main(){ vec3 V=uCam-vP; float dist=length(V); V/=dist; vec2 q=vP.xz; float t=uClock; vec2 s=(texture(tWaves,q*.31+t*vec2(.021,.013)).xy+texture(tWaves,q*.77-t*vec2(.017,.031)).xy-1.)*.16; vec3 n=normalize(vec3(-s.x,1.,-s.y)); if(V.y<0.) n=-n;
  vec2 u=gl_FragCoord.xy*uRes.zw; float zv=-(viewMatrix*vec4(vP,1.)).z, z=zl(texture(tDepth,u).r); vec2 r=clamp(u+s*.12*min(z-zv,1.)/max(zv,.6),uRes.zw,1.-uRes.zw); if(zl(texture(tDepth,r).r)<zv) r=u; float path=max(zl(texture(tDepth,r).r)-zv,0.)*dist/zv;
  vec3 L=uSunC*max(uSun.y,.05)*.12+uAmbT*.55, tr=exp(-vec3(.75,.28,.26)*path); float F=.02+.98*pow(1.-clamp(dot(n,V),0.,1.),5.); vec3 c=texture(tScene,r).rgb*tr+vec3(.030,.085,.080)*L*(1.-tr); vec3 R=reflect(-V,n); R.y=abs(R.y);
  c=mix(c,sky(normalize(R))*.45+L*.12,F)+fireLit(vP,n)*.10; o=vec4(fog(c,vP),1.); }`;
const CURTAIN_V = `in vec3 position; uniform vec4 uCells[${MAX_CELLS}],uWind; uniform vec3 uCam; uniform mat4 viewMatrix,projectionMatrix; in float aI; out vec3 vP,vN; out float vK,vH; void main(){ vec4 C=uCells[int(aI)]; vK=floor(C.w)*.01; vH=position.y; vN=vec3(position.x,0.,position.z); vec3 p=vec3(C.x+position.x*C.z*.86,-6.+position.y*1160.,C.y+position.z*C.z*.86); p.xz+=uWind.xy*uWind.z*(position.y-.3)*70.; vP=p; gl_Position=C.w>.01?projectionMatrix*viewMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`;
const CURTAIN_F = (COMMON) => `${COMMON} in vec3 vP,vN; in float vK,vH; out vec4 o; uniform float uRainFall; void main(){ vec3 V=vP-uCam; float d=length(V); V/=d; float a=atan(vN.z,vN.x), thick=pow(abs(dot(normalize(vN),normalize(vec3(V.x,0.,V.z)+1e-5))),1.4);
  float n=texture(tNoise,vec2(a*2.1,vP.y*.0011+uClock*.035)).r*.55+texture(tNoise,vec2(a*6.4+.3,vP.y*.0021+uClock*.075)).g*.45; float k=smoothstep(.02,.30,vH)*(1.-smoothstep(.18,.63,abs(V.y)))*vK*uRainFall*thick*(.35+.95*smoothstep(.25,.75,n))*(1.-.45*vH)*(1.-smoothstep(.70,1.,vH))*smoothstep(60.,420.,d)*(uWinter>.5?.62:.50);
  if(k<.004) discard; vec3 c=mix(uAmbT*.62,uAmbT*.40,vH)*(uWinter>.5?1.5:1.)+uSunC*.05; o=vec4(fog(c,vP)*k,k); }`;

export class HouseView {
  constructor(view, mat, X, boulder) {
    this.view = view; this.boulder = boulder; const u = view.u, bl = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation };
    this.pool = view.add(view.wet, new T.Mesh(new T.BufferGeometry(), mat('precision highp float; ' + POOL_V, POOL_F(X.COMMON), { side: T.DoubleSide })), 3); this.pool.visible = false; this.sig = '';
    const P = [], I = [], S = 40; for (let c = 0; c < MAX_CELLS; c++) for (let i = 0; i < S; i++) { const a = i / S * 6.28318, b = (i + 1) / S * 6.28318, A = [Math.cos(a), 0, Math.sin(a)], B = [Math.cos(b), 0, Math.sin(b)], C = [B[0], 1, B[2]], D = [A[0], 1, A[2]]; for (const v of [A, C, B, A, D, C]) { P.push(...v); I.push(c); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aI', new T.BufferAttribute(new Float32Array(I), 1)); u.uRainFall = { value: 0 };
    this.curtain = view.add(view.wet, new T.Mesh(g, mat('precision highp float; ' + CURTAIN_V, CURTAIN_F(X.COMMON), bl)), 4); this.curtain.visible = false;
    const m1 = mat(X.STONE_V(false), X.ROCK_F), m2 = mat(X.STONE_V(true), X.EMPTY_F); this.kinds = [0, 1, 2, 3, 4].map((k) => [m1, m2].map((m, s) => { const x = boulder(s ? 1 : view.tier > 1 ? 3 : 2, k), dyn = (n) => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX_STONES * n), n); a.setUsage(T.DynamicDrawUsage); return a; }, a = dyn(4), b = dyn(4), c = dyn(1); x.setAttribute('aT', a); x.setAttribute('aS', b); x.setAttribute('aY', c); x.instanceCount = 0; const o = view.add(s ? view.shade : view.scene, new T.Mesh(x, m), 1); o.visible = false; return { x, o, all: [a, b, c] }; }));
  }
  // Куда ляжет камень из рук: полупрозрачный, зелёный или красный
  ghost(q, b) {
    if (!q || !b) { if (this.hint) this.hint.visible = false; return; } const k = b.k || 0;
    if (!this.hint) { this.shape = {}; this.hint = this.view.add(this.view.wet, new T.Mesh(new T.BufferGeometry(), new T.RawShaderMaterial({ glslVersion: T.GLSL3, transparent: true, depthWrite: false, uniforms: { uTint: { value: new T.Vector3() } }, vertexShader: 'precision highp float; in vec3 position,normal; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; out vec3 vN; void main(){ vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; in vec3 vN; uniform vec3 uTint; out vec4 o; void main(){ o=vec4(uTint*(.55+.45*normalize(vN).y),.42); }' })), 7); }
    const g = this.shape[k] ||= (() => { const s = this.boulder(1, k), g = new T.BufferGeometry(); g.setAttribute('position', s.getAttribute('position')); g.setAttribute('normal', s.getAttribute('normal')); g.setIndex(s.index); return g; })(), m = this.hint; m.geometry = g; m.visible = true; m.position.set(q.x, q.y, q.z); m.rotation.set(0, b.r, 0); m.scale.set(b.s * b.sx, b.s * b.sy, b.s * b.sz); const e = 1 / Math.max(this.view.exp, 0.05); m.material.uniforms.uTint.value.set(...(q.why ? [0.9, 0.12, 0.06] : [0.2, 0.85, 0.2])).multiplyScalar(e);
  }
  stones(L) {
    const n = [0, 0, 0, 0, 0]; for (const b of L) { const k = b.k || 0, i = n[k]++; for (const { all: [a, s, y] } of this.kinds[k]) { a.setXYZW(i, b.x, b.z, b.s, b.r); s.setXYZW(i, b.sx, b.sy + 4 * (b.m || 0), b.sz, b.w || 0); y.setX(i, b.y + middle(b)); } }
    this.kinds.forEach((two, k) => { for (const q of two) { q.x.instanceCount = n[k]; q.o.visible = n[k] > 0; if (n[k]) for (const a of q.all) { a.clearUpdateRanges(); a.addUpdateRange(0, n[k] * a.itemSize); a.needsUpdate = true; } } });
  }
  update(sim, cam, dt) {
    this.ghost(this.view.ghost, sim.lifted);
    const u = this.view.u, w = this.view.weather, near = sim.rooms.length ? sim.rooms.filter((r) => !r.ice && Math.hypot(r.x - cam.x, r.z - cam.z) < 44).sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z)).slice(0, ROOMS) : []; w.put(u.uCells.value); u.uRainFall.value = Math.min(1, w.wet * 1.4); // В снегопад дальнюю видимость задаёт туман. У оболочки осадков сверху виден срез.
    this.curtain.visible = !u.uWinter.value && w.cells.length > 0 && !this.view.sub;
    if (sim.stones.length || this.had) { const key = sim.stonesVersion; if (key !== this.stonesKey || sim.stones.some((b) => b.state !== 'rest') || this.simWas !== sim) { this.stonesKey = key; this.stones(sim.stones); } this.had = sim.stones.length > 0; } this.simWas = sim;
    const X = Math.round(cam.x / 8) * 8 - M / 2, Z = Math.round(cam.z / 8) * 8 - M / 2, sig = near.length ? `${X},${Z}|` + near.map((r) => `${r.x},${r.z},${r.area},${r.roof},${r.breach},${bottom(r).toFixed(2)},${(r.level ?? -99).toFixed(3)}`).join('|') : ''; if (sig === this.sig) return; this.sig = sig;
    u.uRoomC.value.set(X, Z, near.length); this.pool.visible = false; if (!near.length) return; const A = u.uRoomBits.value; A.fill(0); const P = [];
    for (let q = 0; q < near.length; q++) { const r = near[q], y = r.level, low = bottom(r), xs = r.list.map((c) => c[0]), zs = r.list.map((c) => c[1]); u.uRoomA.value[q].set(Math.min(...xs), Math.min(...zs), Math.max(...xs) + 1, Math.max(...zs) + 1); u.uRoomB.value[q].set(low, r.top, y ?? low, r.roof ? 2 : 1); for (const [x, z] of r.list) { const i = x - X, j = z - Z; if (i >= 0 && j >= 0 && i < M && j < M) { const k = j * M + i; A[k >> 5] |= 1 << (k & 31); } if (y !== null && y > low + 0.015) P.push(x, y, z, x, y, z + 1, x + 1, y, z + 1, x, y, z, x + 1, y, z + 1, x + 1, y, z); } }
    if (P.length) { this.pool.geometry.dispose(); const g = this.pool.geometry = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); this.pool.visible = true; }
  }
}
