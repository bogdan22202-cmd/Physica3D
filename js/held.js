// Что видно в руках от первого лица, зарубка на стволе и щепки
import * as T from '../lib/three.min.js';
import { FIRE_GLSL } from './camp.js';

const V = `precision highp float; in vec3 position,normal,color; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; out vec3 vN,vC,vP,vLocal; void main(){ vLocal=position; vN=mat3(modelMatrix)*normal; vC=color; vP=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const F = `precision highp float; uniform vec3 uSunC,uAmbT,uAmbB,uSun,uTorchC; uniform vec4 uGloom; ${FIRE_GLSL} in vec3 vN,vC,vP,vLocal; uniform vec3 uCam; uniform bool uHD; uniform highp sampler2DArray tMat; out vec4 o; void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; vec3 base=vC;
  if(uHD){
    float metal=step(.29,vC.r)*step(vC.r,vC.b);
    float handle=1.-step(.002,distance(vC,vec3(.34,.20,.09)));
    vec2 uv=vec2(vLocal.z+.31*vLocal.x,vLocal.y+.65*vLocal.x)*vec2(2.,5.);
    vec4 finish=texture(tMat,vec3(uv,13.+metal));
    base*=1.+(finish.w-.5)*(.8*handle+.55*metal);
    base+=metal*.29*pow(max(dot(n,normalize(uSun+normalize(uCam-vP))),0.),36.);
  }
  o=vec4(base*((mix(uAmbB,uAmbT,n.y*.5+.5)+uSunC*max(dot(n,uSun),0.)*.75)*(1.-.985*uGloom.x)+uTorchC*uGloom.y*.34*(.55+.45*n.y)+fireLit(vP,n)),1.); }`;
const CHIP_V = `precision highp float; in vec3 position,aCol; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; out vec3 vC,vN,vP,vLocal; void main(){ vLocal=position; float a=aG.w*61.+aG.x*3.+aG.y*5., c=cos(a), s=sin(a); vec3 p=position; p.xy=mat2(c,s,-s,c)*p.xy; p.yz=mat2(c,-s,s,c)*p.yz; vC=aCol; vN=normalize(vec3(s,.6,c)); vP=aG.xyz+p*aG.w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

export function shape() {
  const P = [], N = [], C = [], tri = (a, b, c, col) => { const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { P.push(...p); N.push(...n.map((v) => v / l)); C.push(...col); } };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  // hull: сечения вдоль пути, в каждом свои полуоси
  const loft = (rings, n, col) => { const at = ([c, r, q = r], i) => { const a = i / n * 6.28319; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * q, c[2]]; }; for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < n; i++) quad(at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1), at(rings[k + 1], i), rings[k][3] || col); };
  const done = () => { const g = new T.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), 3)); return g; };
  return { quad, tri, loft, done };
}
const WOOD = [0.34, 0.20, 0.09], STEEL = [0.30, 0.32, 0.34], EDGE = [0.62, 0.65, 0.68], SKIN = [0.50, 0.29, 0.19], CLOTH = [0.10, 0.16, 0.20];
// Рука от локтя (z > 0) до кулака в начале координат
const arm = (b, x, y, z, side) => { b.loft([[[x + side * 0.10, y - 0.16, z + 0.42], 0.055, 0.055, CLOTH], [[x + side * 0.03, y - 0.05, z + 0.15], 0.046, 0.046, CLOTH], [[x + side * 0.025, y - 0.045, z + 0.145], 0.034, 0.034, SKIN], [[x, y, z + 0.055], 0.032, 0.030, SKIN], [[x, y, z + 0.035], 0.044, 0.046, SKIN], [[x, y, z - 0.035], 0.043, 0.044, SKIN], [[x, y, z - 0.055], 0.001, 0.001, SKIN]], 9, SKIN); };
const handle = (b, z0, z1) => b.loft([[[0, 0, z0], 0.001], [[0, 0, z0], 0.019, 0.024], [[0, 0.008, (z0 + z1) / 2], 0.015, 0.020], [[0, 0, z1], 0.017, 0.023], [[0, 0, z1], 0.001]], 8, WOOD);
const MODELS = {
  axe() { const b = shape(); handle(b, 0.12, -0.56); const z = -0.50, box = (x, y0, y1, z0, z1, X, Y0, Y1, Z0, Z1, c) => { b.quad([-x, y0, z0], [-x, y1, z1], [-X, Y1, Z1], [-X, Y0, Z0], c); b.quad([x, y0, z0], [X, Y0, Z0], [X, Y1, Z1], [x, y1, z1], c); };
    // лезвие смотрит вниз: рубит при опускании
    b.loft([[[0, 0.05, z - 0.036], 0.001], [[0, 0.0, z - 0.036], 0.027, 0.055], [[0, 0.0, z + 0.036], 0.027, 0.055], [[0, 0.0, z + 0.036], 0.001]], 6, STEEL);
    const L = [[0.024, -0.03, 0.034], [0.014, -0.12, 0.045], [0.002, -0.185, 0.082]]; for (let i = 0; i < 2; i++) { const [x, y, w] = L[i], [X, Y, W] = L[i + 1], c = i ? EDGE : STEEL; for (const s of [-1, 1]) b.quad([s * x, y, z - w], [s * x, y, z + w], [s * X, Y, z + W], [s * X, Y, z - W], c); for (const s of [-1, 1]) b.quad([-x, y, z + s * w], [x, y, z + s * w], [X, Y, z + s * W], [-X, Y, z + s * W], c); }
    arm(b, 0, 0, 0, 1); arm(b, 0, 0, -0.26, -1); return b.done(); },
  dig() { const b = shape(); handle(b, 0.20, -0.62); const S = [[-0.60, 0.030, 0.004], [-0.66, 0.092, 0.004], [-0.80, 0.090, -0.012], [-0.90, 0.050, -0.022], [-0.94, 0.004, -0.026]]; for (let i = 0; i < S.length - 1; i++) { const [z, w, y] = S[i], [Z, W, Y] = S[i + 1], c = i > 1 ? EDGE : STEEL; for (const s of [-1, 1]) { b.quad([0, y - 0.018, z], [s * w, y + 0.012, z], [s * W, Y + 0.012, Z], [0, Y - 0.018, Z], c); } } arm(b, 0, 0, 0.05, 1); arm(b, 0, 0, -0.30, -1); return b.done(); },
  wall() { const b = shape(); handle(b, 0.10, -0.34); b.loft([[[0, 0.105, -0.33], 0.001]], 6, STEEL); const x = 0.026, z0 = -0.36, z1 = -0.30; for (const [y0, y1, k, c] of [[-0.10, -0.06, 1.25, EDGE], [-0.06, 0.05, 1, STEEL], [0.05, 0.10, 0.5, STEEL]]) { const X = x * k, a = z0 - 0.006 * (k - 1) * 4, d = z1 + 0.006 * (k - 1) * 4; b.quad([-X, y0, a], [X, y0, a], [X, y1, a], [-X, y1, a], c); b.quad([-X, y0, d], [-X, y1, d], [X, y1, d], [X, y0, d], c); b.quad([-X, y0, a], [-X, y1, a], [-X, y1, d], [-X, y0, d], c); b.quad([X, y0, a], [X, y0, d], [X, y1, d], [X, y1, a], c); b.quad([-X, y0, a], [-X, y0, d], [X, y0, d], [X, y0, a], c); } arm(b, 0, 0, 0, 1); return b.done(); },
  hands() { const b = shape(); arm(b, 0.17, 0, -0.05, 1); arm(b, -0.17, 0, -0.05, -1); return b.done(); },
  one() { const b = shape(); arm(b, 0, 0, 0, 1); return b.done(); }, // придерживает бревно на плече
};
// Кирка: длинный клюв впереди, лопатка сзади; бьёт клювом вниз
MODELS.pick = () => { const b = shape(); handle(b, 0.14, -0.60); const z = -0.55, Q = [[-0.27, 0.115, 0.003, 0.004, EDGE], [-0.17, 0.045, 0.014, 0.017, STEEL], [-0.05, 0.006, 0.024, 0.026, STEEL], [0.05, 0.006, 0.024, 0.026, STEEL], [0.15, 0.040, 0.016, 0.026, STEEL], [0.215, 0.085, 0.004, 0.036, EDGE]]; for (let i = 0; i < Q.length - 1; i++) { const [y, k, x, w] = Q[i], [Y, K, X, W, c] = Q[i + 1], a = [[-x, y, z + k - w], [x, y, z + k - w], [x, y, z + k + w], [-x, y, z + k + w]], e = [[-X, Y, z + K - W], [X, Y, z + K - W], [X, Y, z + K + W], [-X, Y, z + K + W]]; for (let j = 0; j < 4; j++) b.quad(a[j], a[(j + 1) % 4], e[(j + 1) % 4], e[j], i === 0 ? EDGE : c); } arm(b, 0, 0, 0.02, 1); arm(b, 0, 0, -0.27, -1); return b.done(); };
MODELS.rod = () => { const b = shape(); b.loft([[[0, 0, 0.26], 0.015], [[0, 0.01, -0.30], 0.012], [[0, 0.05, -0.95], 0.007], [[0, 0.13, -1.55], 0.003]], 6, WOOD); arm(b, 0, 0, 0.02, 1); arm(b, 0, 0, -0.20, -1); return b.done(); };
MODELS.lift = () => { const b = shape(); arm(b, 0.24, 0, -0.10, 1); arm(b, -0.24, 0, -0.10, -1); return b.done(); }; // держит камень перед собой
MODELS.snow = () => { const b = shape(); arm(b, 0, 0, 0.03, 1); return b.done(); }; // снежок в ладони рисует snow-view.js
// В выживании лезвия каменные
const rough = (make) => { const a = [...STEEL], b = [...EDGE]; STEEL.splice(0, 3, 0.17, 0.165, 0.155); EDGE.splice(0, 3, 0.31, 0.30, 0.28); try { return make(); } finally { STEEL.splice(0, 3, ...a); EDGE.splice(0, 3, ...b); } };
const ROD_TIP = [0, 0.13, -1.55], CHIPS = 72, ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Held {
  constructor(view) {
    this.view = view; this.mat = new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: view.u, vertexShader: V, fragmentShader: F }); this.m = {}; this.draw = 0; this.kind = '';
    const cut = shape(); cut.loft([[[0, 0, -0.5], 1], [[0, 0, 0], 0.80], [[0, 0, 0.5], 1]], 12, [0.60, 0.42, 0.21]); this.cut = this.add(cut.done()); this.cut.visible = false;
    const g = this.g = new T.InstancedBufferGeometry(), a = this.a = new T.InstancedBufferAttribute(new Float32Array(CHIPS * 4), 4), c = this.c = new T.InstancedBufferAttribute(new Float32Array(CHIPS * 3), 3); a.setUsage(T.DynamicDrawUsage); c.setUsage(T.DynamicDrawUsage);
    g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -0.5, 0, 1, -0.35, 0, 0.7, 0.5, 0.2, -1, -0.5, 0, 0.7, 0.5, 0.2, -0.8, 0.45, 0]), 3)); g.setAttribute('aG', a); g.setAttribute('aCol', c); g.instanceCount = CHIPS;
    this.chipMesh = new T.Mesh(g, new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: view.u, vertexShader: CHIP_V, fragmentShader: F })); this.chipMesh.frustumCulled = false; this.chipMesh.visible = false; view.scene.add(this.chipMesh); this.p = Array.from({ length: CHIPS }, () => ({ life: 0, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, s: 0, f: 0 })); this.next = 0; this.live = false;
  }
  // Поплавок и леска от кончика удочки. f: Angler или null
  line(f, cam, t) {
    if (!this.bob_) { const s = shape(), red = [0.85, 0.06, 0.03], white = [0.9, 0.9, 0.86]; s.loft([[[0, 0, -0.05], 0.001, 0.001, white], [[0, 0, -0.02], 0.032, 0.032, white], [[0, 0, 0.01], 0.036, 0.036, red], [[0, 0, 0.045], 0.018, 0.018, red], [[0, 0, 0.10], 0.004]], 10, red); this.bob_ = this.add(s.done()); this.bob_.rotation.x = -Math.PI / 2; const g = new T.BufferGeometry(), dyn = (n) => { const a = new T.BufferAttribute(new Float32Array(n * 3), 3); a.setUsage(T.DynamicDrawUsage); return a; }; for (const k of ['position', 'normal', 'color']) g.setAttribute(k, dyn(72)); this.string = this.add(g); }
    const on = !!f?.state && this.kind === 'rod' && this.m.rod; this.bob_.visible = this.string.visible = !!on; if (!on) return; const tip = (this.tip ||= new T.Vector3()).set(...ROD_TIP).applyQuaternion(this.m.rod.quaternion).add(this.m.rod.position), k = f.state === 'fly' ? Math.min(1, f.t / 0.55) : 1, y = f.y - f.sink + (f.state === 'fly' ? 0 : Math.sin(t * 1.7) * 0.012), x1 = tip.x + (f.x - tip.x) * k, z1 = tip.z + (f.z - tip.z) * k, y1 = tip.y + (y - tip.y) * k + Math.sin(k * Math.PI) * 1.6; this.bob_.position.set(x1, y1, z1); const far = Math.hypot(x1 - cam.position.x, z1 - cam.position.z); this.bob_.scale.setScalar(1 + far * 0.10); // вдали крупнее, чтобы поклёвку было видно с телефона
    const side = (this.sd ||= new T.Vector3()).set(x1 - tip.x, y1 - tip.y, z1 - tip.z).cross((this.vw ||= new T.Vector3()).set(tip.x + x1, tip.y + y1, tip.z + z1).multiplyScalar(0.5).sub(cam.position)).normalize(); /* лента всегда боком к глазу */ const P = this.string.geometry.attributes, n = 12, at = (i) => { const q = i / n; return [tip.x + (x1 - tip.x) * q, tip.y + (y1 + 0.08 - tip.y) * q - Math.sin(q * Math.PI) * (f.state === 'bite' ? 0.02 : 0.25), tip.z + (z1 - tip.z) * q]; }; for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1), w = (p) => 0.0014 + 0.0013 * Math.hypot(p[0] - cam.position.x, p[2] - cam.position.z), up = (p) => [p[0] + side.x * w(p), p[1] + side.y * w(p), p[2] + side.z * w(p)], A = up(a), B = up(b); [a, b, B, a, B, A].forEach((v, j) => { P.position.setXYZ(i * 6 + j, ...v); P.normal.setXYZ(i * 6 + j, 0, 1, 0); P.color.setXYZ(i * 6 + j, 0.7, 0.7, 0.68); }); } for (const a of Object.values(P)) a.needsUpdate = true;
  }
  add(geo) { const m = new T.Mesh(geo, this.mat); m.frustumCulled = false; m.renderOrder = 1; m.visible = false; this.view.scene.add(m); return m; }
  // Разлёт щепок, земли или листьев
  burst(x, y, z, color, n = 14, speed = 2.4, size = 0.03, floor = y - 1.4) {
    for (let i = 0; i < n; i++) { const k = this.next = (this.next + 1) % CHIPS, a = Math.random() * 6.283, v = speed * (0.35 + 0.75 * Math.random()), q = 0.7 + 0.6 * Math.random(); Object.assign(this.p[k], { life: 0.7 + Math.random() * 0.5, x, y, z, vx: Math.cos(a) * v * 0.7, vy: v * (0.4 + 0.7 * Math.random()), vz: Math.sin(a) * v * 0.7, s: size * (0.5 + Math.random()), f: floor }); this.c.setXYZ(k, color[0] * q, color[1] * q, color[2] * q); }
    this.c.needsUpdate = true; this.live = true;
  }
  // Зарубка: светлое кольцо на стволе, глубже с каждым ударом
  notch(t, k) { const c = this.cut; if (!t || !(k > 0)) { c.visible = false; return; } c.visible = true; c.position.set(t.x, t.y, t.z); c.quaternion.setFromUnitVectors(this.zz ||= new T.Vector3(0, 0, 1), (this.ax ||= new T.Vector3()).set(t.ax, t.ay, t.az).normalize()); c.scale.set(t.r * 1.05, t.r * 1.05, 0.05 + 0.20 * k); }
  // swing: null или доля взмаха 0..1; bob: шаг
  update(dt, cam, kind, swing, bob, carrying) {
    if (kind !== this.kind) { this.kind = kind; this.draw = 0; } this.swing = swing; this.draw = Math.min(1, this.draw + dt * 4.5); for (const k in this.m) this.m[k].visible = k === kind;
    if (kind) {
      const m = this.m[kind] ||= this.add(kind.endsWith('Stone') ? rough(MODELS[kind.slice(0, -5)]) : MODELS[kind]()), life = kind.endsWith('Stone'); if (life) kind = kind.slice(0, -5); m.visible = true; const w = Math.min(0.30, Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 0.46), t = swing ?? 0, up = ease(0, 0.36, t) * (1 - ease(0.36, 0.52, t)), hit = ease(0.36, 0.52, t) * (1 - ease(0.60, 1, t)), low = 1 - ease(0, 1, this.draw);
      let x = w, y = -0.27, z = -0.56, rx = 0.62, ry = 0.18, rz = 0.10;
      if (kind === 'axe') { rx += up * 0.95 - hit * 1.05; ry += up * -0.35 + hit * 0.45; rz += up * -0.30 + hit * 0.55; x -= hit * w * 0.75; y += up * 0.13 + hit * 0.07; z -= hit * 0.16; }
      else if (kind === 'pick') { rx += 0.10 + up * 1.05 - hit * 1.15; ry += up * -0.12 + hit * 0.10; x -= hit * w * 0.8; y += up * 0.16 + hit * 0.05; z -= hit * 0.22 - up * 0.06; }
      else if (kind === 'dig') { rx = -0.35 + up * 0.30 + hit * 0.45; ry = 0.22; y += up * 0.08 - hit * 0.02; z -= hit * 0.34 - up * 0.10; x -= hit * w * 0.5; }
      else if (kind === 'wall') { rx += up * 0.8 - hit * 0.95; y += up * 0.10; z -= hit * 0.14; x -= hit * w * 0.6; }
      else if (kind === 'hands') { x = 0; y = -0.40 + up * 0.05 + hit * 0.16; z = -0.46 + up * 0.10 - hit * 0.30; rx = 0.25; ry = rz = 0; m.scale.x = Math.min(1, w / 0.22); }
      else if (kind === 'rod') { rx = 0.30 + up * 0.75 - hit * 0.55; ry = 0.12; rz = 0; y = -0.30; z = -0.50; }
      else if (kind === 'snow') { x = w * 0.92 - hit * w * 0.7; y = -0.25 + up * 0.17 + hit * 0.05; z = -0.46 + up * 0.17 - hit * 0.26; rx = 0.35 + up * 0.7 - hit * 0.9; ry = 0.12; rz = 0; }
      else if (kind === 'lift') { x = 0; y = -0.52; z = -0.50; rx = 0.35; ry = rz = 0; m.scale.x = Math.min(1, w / 0.24); }
      else { x = w * 1.02; y = -0.36; z = -0.50; rx = 0.5; ry = 0.1; }
      x += Math.cos(bob * 0.8) * 0.008; y += Math.sin(bob * 1.6) * 0.010 - low * 0.45; m.quaternion.setFromEuler((this.e ||= cam.rotation.clone()).set(rx, ry, rz, 'YXZ')).premultiply(cam.quaternion); m.position.set(x, y, z).applyQuaternion(cam.quaternion).add(cam.position);
    }
    this.chipMesh.visible = this.live; if (!this.live) return; this.live = false;
    this.p.forEach((p, i) => { if (p.life > 0) { this.live = true; p.life -= dt; p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < p.f) { p.y = p.f; p.vx = p.vy = p.vz = 0; } } this.a.setXYZW(i, p.x, p.y, p.z, p.life > 0 ? p.s * Math.min(1, p.life * 4) : 0); }); this.a.needsUpdate = true;
  }
}
