// Как выглядят животные: олени, зайцы, птицы, рыбы. Одна модель на вид, ноги и крылья двигает шейдер.
import * as T from '../lib/three.min.js';
import { COMMON, SHADOW, EMPTY_F } from './shaders.js';
import { PREC } from './fullscreen.js';
import { WORLD } from './island.js';
// aP: x какая часть (0 тело, 1..4 ноги, 5 шея и голова, 6 7 крылья, 8 хвост), y высота сустава, z его место вдоль тела
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function shape() {
  const P = [], N = [], C = [], A = [], I = [];
  const push = (p, n, c, a) => { P.push(...p); N.push(...n); C.push(...c); A.push(...a); return P.length / 3 - 1; };
  const ball = (c, r, col, a, belly = null, u = 9, v = 6) => { const at = P.length / 3; for (let j = 0; j <= v; j++) for (let i = 0; i <= u; i++) { const t = Math.PI * j / v, f = i / u * 6.28318, n = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)], k = belly && n[1] < -0.25 ? belly : col; push([c[0] + n[0] * r[0], c[1] + n[1] * r[1], c[2] + n[2] * r[2]], n.map((x, q) => x / r[q]), k, a); } for (let j = 0; j < v; j++) for (let i = 0; i < u; i++) { const q = at + j * (u + 1) + i; I.push(q, q + 1, q + u + 1, q + 1, q + u + 2, q + u + 1); } };
  const tube = (p, q, r0, r1, col, a, u = 6) => { const d = q.map((x, i) => x - p[i]), l = Math.hypot(...d), t = d.map((x) => x / l), s = Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]; let e = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]]; const m = Math.hypot(...e); e = e.map((x) => x / m); const w = [t[1] * e[2] - t[2] * e[1], t[2] * e[0] - t[0] * e[2], t[0] * e[1] - t[1] * e[0]], at = P.length / 3; for (let k = 0; k < 2; k++) for (let i = 0; i <= u; i++) { const f = i / u * 6.28318, n = e.map((x, y) => x * Math.cos(f) + w[y] * Math.sin(f)), o = k ? q : p, r = k ? r1 : r0; push(o.map((x, y) => x + n[y] * r), n, col, a); } for (let i = 0; i < u; i++) I.push(at + i, at + i + 1, at + i + u + 1, at + i + 1, at + i + u + 2, at + i + u + 1); };
  // Гладкое тело по кольцам [y, z, полуширина, верх, низ]: без швов между боками, грудью и шеей
  const loft = (R, col, belly, a, u = 12) => { const at = P.length / 3; R.forEach(([y, z, w, t, b], j) => { const q = R[Math.max(0, j - 1)], e = R[Math.min(R.length - 1, j + 1)], dy = e[0] - q[0], dz = e[1] - q[1], l = Math.hypot(dy, dz) || 1, U = [dz / l, -dy / l], s = U[0] < 0 ? -1 : 1, g = (e[2] - q[2]) / l; for (let i = 0; i <= u; i++) { const f = i / u * 6.28318, c = Math.cos(f), v = Math.sin(f), h = v > 0 ? t : b, k = clamp01((-v - 0.25) * 2.2); push([c * w, y + U[0] * s * v * h, z + U[1] * s * v * h], [c / w * h, U[0] * s * v - dy / l * g, U[1] * s * v - dz / l * g], col.map((x, m) => x * (1 - k) + belly[m] * k), a); } }); for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < u; i++) { const q = at + j * (u + 1) + i; I.push(q, q + 1, q + u + 1, q + 1, q + u + 2, q + u + 1); } };
  const leaf = (pts, col, a) => { const n = [0, 1, 0], at = pts.map((p) => push(p, n, col, a)); for (let i = 1; i < at.length - 1; i++) I.push(at[0], at[i], at[i + 1]); };
  return { ball, tube, leaf, loft, P, N, C, A, I };
}
function deer(horns) {
  const g = shape(), fur = [0.170, 0.088, 0.040], pale = [0.33, 0.24, 0.155], dark = [0.055, 0.036, 0.024], B = [0, 0, 0], H = [5, 1.12, -0.52];
  g.loft([[1.02, 0.70, 0.02, 0.02, 0.03], [1.03, 0.66, 0.10, 0.09, 0.12], [1.02, 0.55, 0.17, 0.15, 0.19], [1.01, 0.38, 0.195, 0.175, 0.21], [0.99, 0.15, 0.185, 0.165, 0.19], [0.985, -0.08, 0.195, 0.165, 0.215], [0.99, -0.28, 0.200, 0.18, 0.25], [1.02, -0.44, 0.165, 0.18, 0.24], [1.07, -0.56, 0.115, 0.14, 0.17], [1.10, -0.63, 0.05, 0.06, 0.07]], fur, pale, B, 14);
  g.loft([[0.98, -0.40, 0.14, 0.17, 0.15], [1.12, -0.52, 0.115, 0.135, 0.125], [1.29, -0.63, 0.082, 0.095, 0.095], [1.46, -0.72, 0.066, 0.075, 0.075], [1.575, -0.79, 0.066, 0.075, 0.08]], fur, pale, H, 10);
  g.loft([[1.60, -0.73, 0.03, 0.03, 0.03], [1.615, -0.78, 0.072, 0.066, 0.07], [1.61, -0.88, 0.078, 0.070, 0.075], [1.575, -0.98, 0.060, 0.055, 0.062], [1.53, -1.09, 0.040, 0.038, 0.042], [1.50, -1.16, 0.034, 0.030, 0.032], [1.49, -1.19, 0.012, 0.012, 0.012]], fur, pale, H, 10); g.ball([0, 1.505, -1.185], [0.026, 0.020, 0.018], dark, H, null, 6, 4);
  for (const s of [-1, 1]) { g.ball([s * 0.120, 1.70, -0.77], [0.070, 0.034, 0.018], fur, H, null, 6, 4); g.ball([s * 0.068, 1.625, -0.92], [0.014, 0.016, 0.016], [0.01, 0.01, 0.01], H, null, 5, 4); if (horns) { const h = [0.36, 0.29, 0.20], a = [s * 0.04, 1.66, -0.80], b = [s * 0.24, 1.94, -0.76], c = [s * 0.30, 2.22, -0.84]; g.tube(a, b, 0.020, 0.016, h, H, 5); g.tube(b, c, 0.016, 0.006, h, H, 5); g.tube([s * 0.14, 1.81, -0.81], [s * 0.17, 1.98, -1.00], 0.013, 0.004, h, H, 4); g.tube(b, [s * 0.40, 2.08, -0.66], 0.013, 0.004, h, H, 4); } }
  [[-0.12, -0.40, 1], [0.12, -0.40, 2], [-0.12, 0.44, 3], [0.12, 0.44, 4]].forEach(([x, z, k]) => { const a = [k, 0.92, z], q = z > 0 ? 0.07 : -0.01; g.tube([x, 0.95, z], [x, 0.48, z + q], k > 2 ? 0.100 : 0.075, 0.036, fur, a, 8); g.tube([x, 0.50, z + q], [x, 0.07, z + q * 0.2], 0.034, 0.022, fur.map((v) => v * 0.8), a); g.tube([x, 0.08, z + q * 0.2], [x, 0, z + q * 0.2 - 0.02], 0.028, 0.034, dark, a, 5); });
  g.ball([0, 1.07, 0.69], [0.045, 0.09, 0.05], pale, [8, 1.1, 0.66], null, 6, 4); return g;
}
function hare() {
  const g = shape(), fur = [0.175, 0.122, 0.072], pale = [0.38, 0.33, 0.27], B = [0, 0, 0], H = [5, 0.24, -0.12]; g.loft([[0.17, 0.27, 0.01, 0.01, 0.01], [0.18, 0.24, 0.07, 0.07, 0.08], [0.185, 0.15, 0.10, 0.11, 0.12], [0.19, 0.02, 0.09, 0.10, 0.10], [0.20, -0.09, 0.07, 0.075, 0.085], [0.24, -0.16, 0.045, 0.045, 0.05]], fur, pale, B, 10); g.ball([0, 0.29, -0.18], [0.062, 0.066, 0.085], fur, H); g.ball([0, 0.275, -0.25], [0.030, 0.028, 0.03], pale, H, null, 5, 4);
  for (const s of [-1, 1]) { g.ball([s * 0.032, 0.42, -0.14], [0.019, 0.095, 0.012], fur, H, null, 6, 5); g.ball([s * 0.052, 0.305, -0.205], [0.010, 0.012, 0.012], [0.01, 0.01, 0.01], H, null, 5, 4); } [[-0.05, -0.09, 1], [0.05, -0.09, 2], [-0.07, 0.13, 3], [0.07, 0.13, 4]].forEach(([x, z, k]) => { const a = [k, 0.15, z]; g.tube([x, 0.16, z], [x, 0.015, z - 0.02], k > 2 ? 0.042 : 0.026, 0.017, fur, a, 5); g.tube([x, 0.018, z + 0.01], [x, 0.018, z - 0.07], 0.02, 0.016, pale, a, 5); });
  g.ball([0, 0.22, 0.25], [0.04, 0.042, 0.035], [0.75, 0.72, 0.68], [8, 0.2, 0.22], null, 6, 4); return g;
}
function bird() {
  const g = shape(), w = [0.72, 0.73, 0.74], d = [0.17, 0.18, 0.20]; g.ball([0, 0, 0], [0.075, 0.07, 0.24], w, [0, 0, 0], null, 7, 5); g.ball([0, 0.03, -0.24], [0.052, 0.05, 0.07], w, [0, 0, 0], null, 6, 4); g.tube([0, 0.02, -0.29], [0, 0.005, -0.37], 0.018, 0.004, [0.55, 0.30, 0.05], [0, 0, 0], 5); g.leaf([[-0.03, 0, 0.18], [0.03, 0, 0.18], [0.08, 0, 0.38], [-0.08, 0, 0.38]], w, [0, 0, 0]);
  for (const s of [-1, 1]) { const a = [s < 0 ? 6 : 7, 0.02, 0]; g.leaf([[s * 0.04, 0.02, -0.11], [s * 0.36, 0.02, -0.16], [s * 0.36, 0.02, 0.05], [s * 0.04, 0.02, 0.11]], w, a); g.leaf([[s * 0.36, 0.02, -0.16], [s * 0.72, 0.02, -0.04], [s * 0.74, 0.02, 0.02], [s * 0.36, 0.02, 0.05]], d, a); } return g;
}
// Человек: штаны и обувь одни на всех, рубаха красится у каждого своя (красный канал меньше нуля)
function man() {
  const g = shape(), skin = [0.50, 0.30, 0.20], cloth = [-1, 1, 1], legs = [0.075, 0.070, 0.068], boot = [0.055, 0.036, 0.022], hair = [0.07, 0.042, 0.025], B = [0, 0, 0], H = [5, 1.52, 0];
  const ring = (R, c, a) => { for (let i = 0; i < R.length - 1; i++) g.tube([0, R[i][0], 0], [0, R[i + 1][0], 0], R[i][1], R[i + 1][1], c, a, 10); };
  const at = g.P.length; ring([[0.84, 0.150], [0.92, 0.172], [1.10, 0.150], [1.32, 0.186], [1.42, 0.150], [1.47, 0.070]], cloth, B); for (let i = at + 2; i < g.P.length; i += 3) g.P[i] *= 0.66; g.tube([0, 0.955, 0], [0, 0.995, 0], 0.178, 0.176, boot, B, 10); for (let i = g.P.length - 1; i > g.P.length - 66; i -= 3) g.P[i] *= 0.68;
  g.tube([0, 1.44, 0], [0, 1.56, -0.01], 0.052, 0.050, skin, H, 7); g.ball([0, 1.645, -0.012], [0.082, 0.108, 0.098], skin, H, null, 10, 8); g.ball([0, 1.680, 0.014], [0.092, 0.096, 0.102], hair, H, null, 10, 7); g.ball([0, 1.632, -0.112], [0.013, 0.018, 0.018], skin, H, null, 5, 4); for (const s of [-1, 1]) g.ball([s * 0.032, 1.655, -0.100], [0.010, 0.010, 0.010], [0.01, 0.01, 0.01], H, null, 5, 4);
  for (const [s, k] of [[-1, 1], [1, 2]]) { const a = [k, 0.88, 0], x = s * 0.085; g.tube([x, 0.90, 0], [x, 0.48, -0.005], 0.085, 0.060, legs, a, 8); g.tube([x, 0.49, -0.005], [x, 0.09, 0.01], 0.060, 0.045, legs, a, 8); g.ball([x, 0.045, -0.035], [0.050, 0.048, 0.115], boot, a, null, 8, 5); g.tube([x, 0.05, 0.01], [x, 0.20, 0.01], 0.052, 0.056, boot, a, 7); }
  for (const [s, k] of [[-1, 3], [1, 4]]) { const a = [k, 1.38, 0], x = s * 0.205; g.ball([x - s * 0.01, 1.375, 0], [0.062, 0.062, 0.062], cloth, a, null, 7, 5); g.tube([x, 1.38, 0], [x + s * 0.03, 1.11, 0.005], 0.054, 0.044, cloth, a, 7); g.tube([x + s * 0.03, 1.12, 0.005], [x + s * 0.035, 0.90, -0.03], 0.043, 0.032, cloth, a, 7); g.ball([x + s * 0.035, 0.855, -0.035], [0.030, 0.050, 0.034], skin, a, null, 6, 5); }
  return g;
}
function fish() { const g = shape(), c = [0.20, 0.25, 0.27], b = [0.62, 0.66, 0.66]; g.ball([0, 0, 0], [0.045, 0.085, 0.23], c, [0, 0, 0], b, 8, 6); g.leaf([[0, 0, 0.17], [0, 0.10, 0.34], [0, 0.02, 0.29], [0, -0.09, 0.34]], c, [0, 0, 0]); g.leaf([[0, 0.07, -0.06], [0, 0.14, 0.05], [0, 0.06, 0.09]], c, [0, 0, 0]); return g; }

// iA: место и поворот. iB: размер, фаза шага, размах (или взмах крыльев), поза: целое 1 ест, дробь лежит. uKind: 0 зверь, 1 птица, 2 рыба
const VS = `${PREC} in vec3 position,normal,color,aP; in vec4 iA,iB; uniform mat4 viewMatrix,projectionMatrix; uniform float uKind,uTall; out vec3 vP,vN,vC; out float vY;
vec3 rx(vec3 p, float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c); } vec3 rz(vec3 p, float a){ float c=cos(a),s=sin(a); return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z); }
void main(){ vec3 p=position,n=normalize(normal); float part=aP.x, f=iB.y, amp=iB.z; vC=color; if(color.r<0.){ int k=int(-iB.w-.5); vC=k==0?vec3(.34,.10,.07):k==1?vec3(.10,.19,.32):k==2?vec3(.36,.27,.12):k==3?vec3(.12,.24,.13):k==4?vec3(.42,.38,.32):vec3(.26,.13,.26); } vY=position.y;
  if(uKind<.5){ float eat=clamp(iB.w,0.,1.), lie=clamp(iB.w-2.,0.,1.); if(iB.w>=2.) eat=0.; float gal=smoothstep(.45,.9,amp);
    if(part>.5&&part<4.5){ float w=mix(part<1.5||part>3.5?0.:3.14159,part<2.5?(part-1.)*.5:2.6+(part-3.)*.5,gal), a=amp*sin(f+w)*.95; vec3 h=vec3(0.,aP.y,aP.z); float k=max(0.,cos(f+w))*amp; p-=h; p.y*=mix(1.,.30,lie); p.y*=1.-.20*k*smoothstep(0.,-aP.y,p.y); p=rx(p,-a)+h; n=rx(n,-a); if(lie>0.) p.z+=lie*(aP.y-p.y)*.8*(part<2.5?-1.:-.6); }
    if(part>4.5&&part<5.5){ float a=-eat*1.55+.10*amp*sin(f*2.)-.18*gal; vec3 h=vec3(0.,aP.y,aP.z); p=rx(p-h,a)+h; n=rx(n,a); }
    p=rx(p-vec3(0.,uTall,0.),.09*gal*sin(f+1.2))+vec3(0.,uTall,0.); p.y+=.07*uTall*amp*abs(sin(f))-lie*uTall*.62; }
  else if(uKind<1.5){ if(part>5.5){ float s=part<6.5?1.:-1., a=s*amp*(sin(f)*.75+.12), o=smoothstep(.3,.75,abs(p.x)); p=rz(p-vec3(0.,aP.y,0.),a)+vec3(0.,aP.y,0.); p.y+=amp*sin(f-1.)*.16*o; n=rz(n,a); } p=rz(p,iB.w); n=rz(n,iB.w); }
  else { p.x+=(.018+.05*smoothstep(-.1,.3,p.z))*sin(f-p.z*9.)*(1.+amp); p=rx(p,iB.w); n=rx(n,iB.w); }
  float c=cos(iA.w),s=sin(iA.w); p*=iB.x; p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c); vP=p+iA.xyz; vN=n; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const FS = `${COMMON}${SHADOW} in vec3 vP,vN,vC; in float vY; out vec4 o; uniform float uKind,uTall; uniform sampler2D tLight;
void main(){ vec3 n=normalize(vN); if(uKind>.5&&!gl_FrontFacing) n=-n; vec3 c=vC; if(uKind<.5){ float k=texture(tNoise,vP.xz*.9+vP.y*.7).r; c*=.82+.36*k; if(uWinter>.5&&uTall<1.2) c=mix(c,uTall<.5?vec3(.62,.64,.67):c*vec3(.86,.90,.97)*1.12,.8); }
  float li=1.; if(uKind<1.5){ li=uKind<.5?texture(tLight,vP.xz/${WORLD.toFixed(1)}+.5).x:1.; if(uKind<.5&&li>.01) li*=treeShadow(vP,n,2.); } float nl=max(dot(n,uSun),0.), back=.25*max(dot(-n,uSun),0.); vec3 V=normalize(uCam-vP); float rim=pow(1.-max(dot(n,V),0.),3.);
  c=c*(uSunC*(nl+back*.4)*li+amb(n)*(uKind<.5?mix(.55,1.,smoothstep(0.,uTall,vY)):1.)); c+=rim*amb(n)*.05; if(uKind>1.5) c+=pow(max(dot(reflect(-V,n),uSun),0.),24.)*uSunC*.35; c+=vC*fireLit(vP,n); o=vec4(fog(c,vP),1.); }`;
const CAP = { deer: 26, stag: 8, man: 8, hare: 16, bird: 34, fish: 56 };
export class HerdView {
  constructor(view) {
    this.view = view; const mk = (name, g, kind, tall) => { const n = CAP[name], x = new T.InstancedBufferGeometry(); for (const [k, a] of [['position', g.P], ['normal', g.N], ['color', g.C], ['aP', g.A]]) x.setAttribute(k, new T.BufferAttribute(new Float32Array(a), 3)); x.setIndex(new T.BufferAttribute(new Uint16Array(g.I), 1)); const iA = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4), iB = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (const [k, a] of [['iA', iA], ['iB', iB]]) { a.setUsage(T.DynamicDrawUsage); x.setAttribute(k, a); } x.instanceCount = 0;
      const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, vertexShader: VS, fragmentShader: FS, uniforms: { ...view.u, uKind: { value: kind }, uTall: { value: tall } } }), o = view.add(view.scene, new T.Mesh(x, m), 2); o.visible = false; let z = null; if (kind < 1) { z = view.add(view.shade, new T.Mesh(x, new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, vertexShader: VS, fragmentShader: EMPTY_F, uniforms: m.uniforms })), 1); z.visible = false; } return { x, iA, iB, o, z, n: 0, cap: n }; };
    this.sets = { deer: mk('deer', deer(false), 0, 0.92), stag: mk('stag', deer(true), 0, 0.92), hare: mk('hare', hare(), 0, 0.15), bird: mk('bird', bird(), 1, 1), fish: mk('fish', fish(), 2, 1), man: mk('man', man(), 0, 1.3) };
  }
  start() { for (const k in this.sets) this.sets[k].n = 0; }
  put(name, x, y, z, yaw, size, phase, amp, pose) { const s = this.sets[name]; if (s.n >= s.cap) return; s.iA.setXYZW(s.n, x, y, z, yaw); s.iB.setXYZW(s.n++, size, phase, amp, pose); }
  done() { for (const k in this.sets) { const s = this.sets[k]; s.x.instanceCount = s.n; s.o.visible = s.n > 0; if (s.z) s.z.visible = s.n > 0; if (s.n) s.iA.needsUpdate = s.iB.needsUpdate = true; } }
}
