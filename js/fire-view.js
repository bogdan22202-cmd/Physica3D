// Как выглядит пожар: языки пламени, дым, искры и молния. Что горит, решает js/blaze.js
import * as T from '../lib/three.min.js';
import { PREC } from './fullscreen.js';
const MAX = 640;
const V = `${PREC} in vec3 position; in vec4 aF,aK; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uClock; uniform vec4 uWind; out vec2 vU; out vec2 vS;
void main(){ vU=position.xy; vS=vec2(aK.z,aK.w); vec3 c=aF.xyz; vec2 side=normalize(vec2(c.z-uCam.z,uCam.x-c.x)+1e-4); float t=position.y*.5+.5, h=aK.y*(.85+.15*sin(uClock*7.+aK.z*40.));
  vec3 p=c+vec3(side.x*position.x*aK.x,t*h-.15*h,side.y*position.x*aK.x); p.xz+=uWind.xy*uWind.z*t*t*h*.34; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const F = `${PREC} in vec2 vU,vS; uniform sampler2D tNoise; uniform float uClock,uFireK; out vec4 o;
void main(){ float y=vU.y*.5+.5, s=vS.x; float n=texture(tNoise,vec2(vU.x*.14+s*3.1,y*.20-uClock*.42-s)).r, m=texture(tNoise,vec2(vU.x*.31-s,y*.42-uClock*.75)).g, tongues=texture(tNoise,vec2(vU.x*.42+s*7.,y*.12-uClock*.30)).b;
  float w=pow(1.-y,.72)*(.62+.38*smoothstep(0.,.15,y)), x=vU.x+(n-.5)*(.35+.9*y); float f=smoothstep(w,w*.15,abs(x))*smoothstep(1.02,.25,y+(m-.5)*.8+(tongues-.5)*.45)*smoothstep(0.,.10,y)*vS.y; if(f<.012) discard;
  vec3 c=mix(vec3(.85,.09,.01),vec3(1.,.40,.05),smoothstep(.12,.55,f)); c=mix(c,vec3(1.,.74,.28),smoothstep(.55,.95,f)*(1.-.7*y)); o=vec4(c*f*1.25*uFireK,f*.5); }`;
const BV = `${PREC} in vec3 position; in vec2 aB; uniform mat4 viewMatrix,projectionMatrix; out vec2 vB; void main(){ vB=aB; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const BF = `${PREC} in vec2 vB; uniform float uBolt,uFireK; out vec4 o; void main(){ float e=1.-abs(vB.x); float a=(pow(e,6.)*2.2+pow(e,1.6)*.22)*vB.y*uBolt; o=vec4(vec3(.62,.74,1.)*a*2.4*uFireK,a*.25); }`;
const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), SMOKE = [0.085, 0.080, 0.078], EMBER = [0, 0, 0];
export class FireView {
  constructor(view) {
    this.view = view; view.u.uBolt = { value: 0 }; const mat = (v, f) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms: view.u, vertexShader: v, fragmentShader: f, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation });
    const g = new T.InstancedBufferGeometry(), dyn = () => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(T.DynamicDrawUsage); return a; }; g.setAttribute('position', new T.BufferAttribute(QUAD, 3)); g.setAttribute('aF', this.f = dyn()); g.setAttribute('aK', this.k = dyn()); g.instanceCount = 0;
    this.mesh = view.add(view.wet, new T.Mesh(g, mat(V, F)), 6); this.mesh.visible = false; this.wait = 0; this.smoke = 0; this.spark = 0;
    const b = this.bg = new T.BufferGeometry(), n = 900; b.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)); b.setAttribute('aB', new T.BufferAttribute(new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage)); b.setDrawRange(0, 0);
    this.bolt = view.add(view.wet, new T.Mesh(b, mat(BV, BF)), 7); this.bolt.visible = false; this.boltT = 9;
  }
  // cells: горящие клетки (js/blaze.js), trees(x, z, R): деревья рядом, base(t): земля под деревом
  update(dt, cells, trees, base) {
    const c = this.view.cam.position, D = this.view.dust; this.flash(dt); this.near = null; if (!cells.size) { if (this.mesh.visible) this.mesh.visible = false; return; }
    if ((this.wait -= dt) <= 0) { this.wait = 0.12; const L = []; for (const q of cells.values()) if (q.power > 0.03) L.push([Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z), q]); L.sort((a, b) => a[0] - b[0]); let n = 0;
      const put = (x, y, z, w, h, s, k) => { if (n >= MAX) return; this.f.setXYZW(n, x, y, z, 0); this.k.setXYZW(n++, w, h, s, Math.min(1, k)); };
      for (const [d, q] of L) { const p = q.power, far = d > 260; q.wood ||= q.trees ? trees(q.x, q.z, 5.6).slice(0, 4).map((t) => ({ x: t.x, z: t.z, y: base(t), s: t.s })) : [];
        for (let i = 0; i < q.wood.length; i++) { const t = q.wood[i], s = (q.seed * 7 + i * 0.37) % 1, h = t.s * (4 + 6.5 * p); put(t.x, t.y + 0.4, t.z, t.s * (1.5 + 1.5 * p), h, s, p * 1.2); if (!far) put(t.x + 0.9 * Math.sin(s * 40), t.y + 2.6 * t.s, t.z + 0.9 * Math.cos(s * 40), t.s * (1.2 + 1.1 * p), h * 0.75, (s + 0.4) % 1, p); }
        const m = far ? 1 : d > 90 ? 3 : 6; for (let i = 0; i < m; i++) { const a = q.seed * 40 + i * 2.4, r = far ? 0 : 4.6 * Math.sqrt((i + 0.5) / m), g = (far ? 2.2 : 1) * (0.45 + 0.55 * p); put(q.x + r * Math.cos(a), q.y - 0.1, q.z + r * Math.sin(a), 1.15 * g, 2.3 * g, (q.seed + i * 0.29) % 1, p * 1.1); } }
      const g = this.mesh.geometry; g.instanceCount = n; this.mesh.visible = n > 0; for (const a of [this.f, this.k]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } this.L = L; }
    const L = this.L || []; if (L[0]) this.near = { x: L[0][1].x, y: L[0][1].y, z: L[0][1].z, k: Math.min(1, L[0][1].power * 1.3), d: L[0][0] }; if (!(dt > 0) || !L.length) return;
    // дым: чем дальше пожар, тем крупнее клубы, иначе издалека его не видно
    this.smoke += dt * Math.min(24, 3 + L.length * 0.6); while (this.smoke > 1) { this.smoke--; const [d, q] = L[Math.random() ** 1.5 * L.length | 0]; if (q.power < 0.2 || d > 3500) continue; const big = 1.6 + Math.min(1, q.trees * 0.5) * 1.6 + d * 0.012; D.emit({ x: q.x + (Math.random() - 0.5) * 8, y: q.y + 3 + 5 * Math.random() * Math.min(1, q.trees), z: q.z + (Math.random() - 0.5) * 8, vy: 4 + 3 * Math.random(), vx: 0, vz: 0, size: big, grow: big * 0.55, life: 5 + 4 * Math.random(), alpha: 0.42 * q.power + 0.08, sink: -1.3, drag: 0.35, floor: -1e9, color: SMOKE, glow: 0.02 }); }
    this.spark += dt * Math.min(18, L.filter((q) => q[0] < 90).length * 3); while (this.spark > 1) { this.spark--; const [d, q] = L[Math.random() * Math.min(L.length, 12) | 0]; if (d > 90) continue; D.emit({ x: q.x + (Math.random() - 0.5) * 7, y: q.y + 1 + 4 * Math.random(), z: q.z + (Math.random() - 0.5) * 7, vx: Math.random() - 0.5, vz: Math.random() - 0.5, vy: 3 + 4 * Math.random(), size: 0.035 + 0.04 * Math.random(), grow: -0.01, life: 1.5 + 1.6 * Math.random(), alpha: 2.5, sink: -0.6, drag: 0.7, floor: -1e9, color: EMBER, glow: 2.2 }); }
  }
  // Молния из тучи в точку
  strike(x, y, z) {
    const c = this.view.cam.position, P = this.bg.attributes.position, B = this.bg.attributes.aB, w = 0.5 + Math.hypot(x - c.x, z - c.z) * 0.0035; let n = 0;
    const seg = (a, b, w0, w1, k0, k1) => { if (n + 6 > 900) return; const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], vx = a[0] - c.x, vy = a[1] - c.y, vz = a[2] - c.z; let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx; const l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l; const v = (p, s, W, k) => { P.setXYZ(n, p[0] + sx * s * W, p[1] + sy * s * W, p[2] + sz * s * W); B.setXY(n++, s, k); }; v(a, -1, w0, k0); v(a, 1, w0, k0); v(b, 1, w1, k1); v(a, -1, w0, k0); v(b, 1, w1, k1); v(b, -1, w1, k1); };
    const run = (p, to, steps, W, k) => { let a = p; for (let i = 1; i <= steps; i++) { const t = i / steps, j = (1 - t) * 26 + 3, b = i === steps ? to : [p[0] + (to[0] - p[0]) * t + (Math.random() - 0.5) * j, p[1] + (to[1] - p[1]) * t, p[2] + (to[2] - p[2]) * t + (Math.random() - 0.5) * j]; seg(a, b, W, W, k, k); if (k > 0.7 && Math.random() < 0.28 && t < 0.8) run(b, [b[0] + (Math.random() - 0.5) * 150, b[1] - 40 - 80 * Math.random(), b[2] + (Math.random() - 0.5) * 150], 5, W * 0.5, 0.4); a = b; } };
    run([x + (Math.random() - 0.5) * 160, y + 430, z + (Math.random() - 0.5) * 160], [x, y, z], 22, w * 2.2, 1); this.bg.setDrawRange(0, n); P.needsUpdate = B.needsUpdate = true; this.boltT = 0; const d = Math.hypot(x - c.x, z - c.z); this.light = Math.min(1, 700 / (d + 200));
  }
  flash(dt) { const t = this.boltT += dt, k = t < 0.5 ? Math.exp(-t * 7) * (0.55 + 0.45 * Math.cos(t * 62)) : 0; this.view.u.uBolt.value = k > 0.01 ? k * 1.6 : 0; this.bolt.visible = k > 0.01; this.view.flash = k * 0.9 * (this.light || 0); }
}
