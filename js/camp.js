// Костры и ягоды на кустах: то, чем живёт человек на острове
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { berryBush } from './life.js';
const W = WORLD.toFixed(1), MAX = 6, PUFFS = 7, BERRIES = 22, BUSHES = 60;
// Свет ближайшего костра: добавляется к освещению земли, растений и построек
export const FIRE_GLSL = `uniform vec4 uFire; vec3 fireLit(vec3 p, vec3 n){ if(uFire.w<=0.) return vec3(0.); vec3 d=uFire.xyz-p; float r=dot(d,d); if(r>484.) return vec3(0.); return vec3(1.,.40,.11)*uFire.w*(max(dot(n,d)/sqrt(r+.01),0.)*.8+.2)/(1.+r*.35)*(1.-r/484.); }
`;
const FLAME_V = `precision highp float; precision highp int; in vec3 position; in vec4 aF; in float aK; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uClock; uniform vec4 uWind; out vec2 vU; out float vK,vA,vS;
void main(){ vU=position.xy; vS=aF.w; float seed=fract(aF.x*.37+aF.z*.71); vec3 c=aF.xyz; vec2 side=normalize(vec2(c.z-uCam.z,uCam.x-c.x)+1e-4); vK=aK; vA=seed;
  if(aK<.5){ vec3 p=c+vec3(side.x*position.x*.62,(position.y+1.)*.78*(.65+.35*aF.w)-.12,side.y*position.x*.62); p.xz+=uWind.xy*uWind.z*.10*(position.y+1.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }
  else { float t=fract(uClock*.13+aK*.1429+seed); vA=t; vec3 p=c+vec3(0.,1.2+t*4.6,0.); p.xz+=uWind.xy*uWind.z*t*t*2.6+vec2(sin(aK*9.+t*5.),cos(aK*7.+t*4.))*.16*t; float r=.18+t*.85; p+=vec3(side.x*position.x*r,position.y*r,side.y*position.x*r); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); } }`;
const FLAME_F = `precision highp float; precision highp sampler2D; in vec2 vU; in float vK,vA,vS; uniform sampler2D tNoise; uniform float uClock,uFireK; uniform vec3 uSunC,uAmbT; out vec4 o;
void main(){ if(vK<.5){ float y=vU.y*.5+.5, n=texture(tNoise,vec2(vU.x*.16+vA,y*.22-uClock*.55)).r, m=texture(tNoise,vec2(vU.x*.33-vA,y*.45-uClock*.9)).g; float w=(1.-y)*(.55+.45*smoothstep(0.,.18,y)), x=vU.x+(n-.5)*.75*y; float f=smoothstep(w,w*.25,abs(x))*smoothstep(1.02,.35,y+(m-.5)*.75)*smoothstep(0.,.06,y); if(f<.01) discard;
    vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.62,.16),smoothstep(.25,.85,f)); c=mix(c,vec3(1.,.86,.50),smoothstep(.75,1.,f)*(1.-y)); o=vec4(c*f*uFireK*(.55+.45*vS),f*.55); return; }
  float r=dot(vU,vU), a=max(1.-r,0.); a*=a*.20*smoothstep(0.,.12,vA)*(1.-vA)*vS; if(a<.003) discard; o=vec4((uSunC*.16+uAmbT*.7)*vec3(.62,.62,.65)*a,a); }`;
const BERRY_V = `precision highp float; precision highp int; precision highp sampler2D; in vec3 position,aP; in vec4 aT; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH; uniform int N; out vec3 vN,vP;
void main(){ float h=texelFetch(tH,ivec2((aT.xy/${W}+.5)*float(N)),0).y, s=sin(aT.w), k=cos(aT.w); vec3 p=aP*aT.z; p.xz*=.85+.3*fract(aT.w*3.7); p.xz=vec2(p.x*k+p.z*s,p.z*k-p.x*s); vN=position; vP=p+position*.042+vec3(aT.x,h-.15,aT.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const BERRY_F = `precision highp float; uniform vec3 uSunC,uAmbT,uAmbB,uSun; ${FIRE_GLSL} in vec3 vN,vP; out vec4 o; void main(){ vec3 n=normalize(vN); o=vec4(vec3(.62,.018,.035)*(mix(uAmbB,uAmbT,n.y*.5+.5)*1.3+uSunC*(max(dot(n,uSun),0.)*.7+.12)+fireLit(vP,n)),1.); }`;

const ball = () => { const V = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], o = [], mid = (a, b) => { const m = a.map((v, i) => v + b[i]), l = Math.hypot(...m); return m.map((v) => v / l); }; for (const x of [0, 1]) for (const y of [2, 3]) for (const z of [4, 5]) { const a = V[x], b = V[y], c = V[z], d = mid(a, b), e = mid(b, c), f = mid(c, a); for (const t of [[a, d, f], [d, b, e], [f, e, c], [d, e, f]]) for (const p of t) o.push(...p); } return new Float32Array(o); };
// Шалашик из поленьев в кольце камней
function hearth() {
  const P = [], N = [], C = [], rod = (a, b, r, n, col, end) => { const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), t = d.map((v) => v / l), u = Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], c = (p, q) => { const o = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], k = Math.hypot(...o); return o.map((v) => v / k); }, e = c(t, u), f = c(t, e);
    const at = (o, i) => { const g = i / n * 6.28319, m = e.map((v, k) => v * Math.cos(g) + f[k] * Math.sin(g)); return [o.map((v, k) => v + m[k] * r), m]; }, put = (l_, k) => { for (const [p, m] of l_) { P.push(...p); N.push(...m); C.push(...k); } };
    for (let i = 0; i < n; i++) { const A = at(a, i), B = at(a, i + 1), D = at(b, i), E = at(b, i + 1); put([A, B, E, A, E, D], col); put([[b, t], [D[0], t], [E[0], t]], end); put([[a, t.map((v) => -v)], [A[0], t.map((v) => -v)], [B[0], t.map((v) => -v)]], end); } };
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.2, x = Math.cos(a), z = Math.sin(a); rod([x * 0.42, 0.02, z * 0.42], [-x * 0.05, 0.62 + 0.05 * (i % 3), -z * 0.05], 0.055, 7, [0.16, 0.09, 0.05], [0.44, 0.29, 0.14]); }
  for (let i = 0; i < 9; i++) { const a = i * 0.698, x = Math.cos(a) * 0.60, z = Math.sin(a) * 0.60, k = 0.10 + 0.03 * ((i * 7) % 3), g = 0.11 + 0.03 * ((i * 5) % 3); rod([x, -0.16, z], [x * 1.02, 0.03 + 0.03 * (i % 2), z * 1.02], k, 7, [g, g * 0.97, g * 0.93], [g, g, g]); }
  const g = new T.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), 3)); return g;
}

export class Camp {
  constructor(view) {
    this.view = view; const mat = (v, f, o) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: view.u, vertexShader: v, fragmentShader: f, side: T.DoubleSide, ...o }), dyn = (n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(n * k), k); a.setUsage(T.DynamicDrawUsage); return a; };
    this.wood = hearth(); this.logs = Array.from({ length: MAX }, () => { const m = view.add(view.scene, new T.Mesh(this.wood, view.held.mat), 1); m.visible = false; return m; });
    const g = new T.InstancedBufferGeometry(), n = MAX * (PUFFS + 1); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setAttribute('aF', this.f = dyn(n, 4)); g.setAttribute('aK', this.k = dyn(n, 1)); g.instanceCount = 0;
    this.flame = view.add(view.wet, new T.Mesh(g, mat(FLAME_V, FLAME_F, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation })), 6); this.flame.visible = false;
    const b = new T.InstancedBufferGeometry(); b.setAttribute('position', new T.BufferAttribute(ball(), 3)); b.setAttribute('aT', this.t = dyn(BERRIES * BUSHES, 4)); b.setAttribute('aP', this.p = dyn(BERRIES * BUSHES, 3)); b.instanceCount = 0; this.berry = view.add(view.scene, new T.Mesh(b, mat(BERRY_V, BERRY_F)), 1); this.berry.visible = false; this.key = '';
  }
  // fires: детали «fire»; life: null в креативе, тогда ягод нет
  update(sim, cam, life, bushes, exposure, wild = null) {
    const u = this.view.u, winter = sim.winter?.active, near = sim.parts.filter((p) => p.kind === 'fire').map((p) => ({ p, d: (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 })).filter((q) => q.d < 90000).sort((a, b) => a.d - b.d).slice(0, MAX); let n = 0, lit = null;
    this.logs.forEach((m, i) => { const p = near[i]?.p; m.visible = !!p; if (!p) return; const y = (p.g ?? p.y) + (winter ? sim.winter.snowAt(p.x, p.z, p.g ?? p.y, 0) * 0.95 : 0), s = Math.min(1, 0.35 + p.fuel / 200); m.position.set(p.x, y, p.z); if (!(p.fuel > 0)) return; lit ||= { p, y, s }; for (let k = 0; k <= PUFFS; k++) { this.f.setXYZW(n, p.x, y, p.z, s); this.k.setX(n++, k); } });
    this.flame.geometry.instanceCount = n; this.flame.visible = n > 0; this.f.needsUpdate = this.k.needsUpdate = n > 0; const t = u.uClock.value, K = 1 / Math.max(exposure, 1e-3);
    u.uFireK.value = 1.5 * K; if (lit) u.uFire.value.set(lit.p.x, lit.y + 0.75, lit.p.z, Math.min(2.6, 3.2 * K) * lit.s * (1 + 0.10 * Math.sin(t * 11) + 0.08 * Math.sin(t * 17.3 + 1))); else if (wild) u.uFire.value.set(wild.x, wild.y + 2.5, wild.z, Math.min(4.5, 9 * K) * wild.k * (1 + 0.12 * Math.sin(t * 9) + 0.08 * Math.sin(t * 15.1 + 1))); else u.uFire.value.w = 0;
    const key = life ? `${Math.round(cam.x / 4)},${Math.round(cam.z / 4)},${life.eaten.size},${Math.floor(life.clock / 20)}` : ''; if (key === this.key) return; this.key = key; this.berry.visible = false; if (!life) return;
    const L = bushes(cam.x, cam.z, 44).filter((b) => berryBush(b.x, b.z) && life.ripe(b.id)).sort((a, b) => (a.x - cam.x) ** 2 + (a.z - cam.z) ** 2 - (b.x - cam.x) ** 2 - (b.z - cam.z) ** 2).slice(0, BUSHES); let i = 0;
    for (const b of L) for (let k = 0; k < BERRIES; k++) { const a = k * 2.4 + b.r, h = 0.15 + 0.75 * ((k * 0.618) % 1), q = Math.sqrt(1 - h * h), c = [[0, 0.62, 0, 0.8], [0.6, 0.45, 0.25, 0.6], [-0.5, 0.45, -0.3, 0.6]][k % 3]; this.t.setXYZW(i, b.x, b.z, b.s, b.r); this.p.setXYZ(i++, c[0] + Math.cos(a) * q * c[3] * 1.06, c[1] + h * c[3] * 0.80, c[2] + Math.sin(a) * q * c[3] * 1.06); }
    this.berry.geometry.instanceCount = i; this.berry.visible = i > 0; this.t.needsUpdate = this.p.needsUpdate = true;
  }
}
