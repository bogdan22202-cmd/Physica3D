// Лава на видеокарте: вязкий поток, который остывает и становится камнем. Живёт в окне вокруг кратера, вне извержения не занимает памяти.
// Клетки совпадают с клетками острова. Текстура: x толщина жидкой лавы, м; y жар 0..1; z застыло и ещё не отдано земле, м; w пар над водой
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { PREC } from './fullscreen.js';
import { COMMON, SHADOW } from './shaders.js';
import { CRATER, DEEP, ventArea } from './volcano.js';
const W = WORLD.toFixed(1), SPAN = 1344, P = 16, EVERY = 6;
const HEAD = `uniform sampler2D tA,tG,tLava; uniform float dt,L; uniform int N,uM; uniform ivec2 uOrg; uniform vec4 uVent,uWay; uniform vec3 uFlowK; // uVent: место, радиус, сколько метров вырыть; uWay: куда пролом; uFlowK: прирост м/с, остывание, забрать застывшее
vec4 la(ivec2 c){ return any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,ivec2(uM)))?vec4(0.):texelFetch(tLava,c,0); }
vec4 ga(ivec2 c){ return texelFetch(tA,clamp(c+uOrg,ivec2(0),ivec2(N-1)),0); }
vec2 wp(ivec2 c){ return (vec2(c+uOrg)+.5)*L-${W}*.5; }
`;
const LAVA = `${HEAD} out vec4 o;
// Сколько лавы уходит из a в b за шаг (минус: приходит). Обе клетки считают одно и то же, поэтому объём сохраняется
float go(vec4 a, float ga_, vec4 b, float gb, float ds){ float d=ga_+a.x+a.z-gb-b.x-b.z; vec4 u=d>0.?a:b; if(u.x<.02) return 0.; float cold=1.-u.y, s=abs(d)/ds, drive=max(0.,s-(.05+.8*cold*cold)/u.x); float v=min(10.,8.*u.x*u.x*drive*(.12+.88*u.y*u.y)); return sign(d)*min(min(v*dt/ds*u.x*(ds>L*1.1?.6:1.),u.x*.11),abs(d)*.10); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=la(c); if(uFlowK.z>.5) a.z=0.; vec4 g=ga(c); float gone=0., hin=0., heat=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ if(i==0&&j==0) continue; ivec2 q=c+ivec2(i,j); if(min(q.x,q.y)<2||max(q.x,q.y)>uM-3) continue; vec4 b=la(q); if(uFlowK.z>.5) b.z=0.; vec4 gb=ga(q); if(a.x<.02&&b.x<.02) continue; float f=go(a,g.x,b,gb.x,L*length(vec2(i,j))); if(f>0.) gone+=f; else { hin-=f; heat-=f*b.y; } }
  if(min(c.x,c.y)<2||max(c.x,c.y)>uM-3){ o=vec4(0.); return; }
  float h=max(0.,a.x-gone), T_=(h*a.y+heat)/max(h+hin,1e-4); h+=hin;
  float r=distance(wp(c),uVent.xy)/max(.55*uVent.z,1.05*L); if(uFlowK.x>0.&&r<1.){ float add=uFlowK.x*dt*(1.-r*r)*(1.-r*r); T_=mix(T_,1.,add/max(h+add,1e-8)); h+=add; }
  float wet=smoothstep(.05,.8,g.y); if(h<.01){ o=vec4(0.,0.,a.z+h,a.w*exp(-2.*dt)); return; }
  T_-=dt*(.0012*uFlowK.y+wet*.075/(1.+.35*h)+.006*(1.-smoothstep(.15,.9,h))); T_=clamp(T_,0.,1.); // тонкий край и вода остужают быстрее: по бокам растут каменные берега
  float still=1.-smoothstep(.16,.34,T_), m=min(h,h*still*dt*.5+(T_<.17?dt*.35:0.)); h-=m; a.z+=m;
  o=vec4(h,T_,a.z,mix(a.w,wet*smoothstep(.05,.4,h)*T_,1.-exp(-3.*dt))); }`;
// Земля получает застывший камень, вода уступает место, вершина раскрывается кратером
const SETTLE = `${HEAD} layout(location=0) out vec4 oA; layout(location=1) out vec4 oG;
void main(){ ivec2 s=ivec2(gl_FragCoord.xy), c=s-uOrg; vec4 a=texelFetch(tA,s,0), g=texelFetch(tG,s,0); oA=a; oG=g; if(any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,ivec2(uM)))) return; vec4 l=la(c);
  if(l.z>0.){ a.x+=l.z; a.w*=exp(-l.z*8.); } // Поднятое дно вытесняет воду в соседние клетки. Испаряется только на горячем контакте.
  a.y=max(0.,a.y-.012*l.w*dt*${EVERY}.); if(l.x+l.z>.05) g=vec4(g.x*.3,0.,0.,0.);
  if(uVent.w>0.){ vec2 d=wp(c)-uVent.xy; float t=atan(d.y,d.x), r=length(d)/(uVent.z*(1.+.10*sin(t*3.+1.)+.06*sin(t*7.))); float to=dot(d/max(length(d),.1),uWay.xy), gap=smoothstep(.72,.97,to); float dig=r<1.?1.-r*r*r:0.; dig=max(dig,gap*.55*smoothstep(2.3,1.,r)); float rim=.30*exp(-pow((r-1.18)/.26,2.))*(1.-gap);
    if(r<2.6){ a.x+=uVent.w*(rim-dig); if(dig>.02) a.w*=.6; else a.w+=uVent.w*rim; g.x*=.9; g.w=0.; } }
  oA=a; oG=g; }`;
// Чёрный камень в карту следов, снег вокруг тает, трава обугливается
const MARK = `${HEAD} uniform sampler2D tLog,tLogB; layout(location=0) out vec4 o; layout(location=1) out vec4 oB; void main(){ ivec2 q=ivec2(gl_FragCoord.xy); o=texelFetch(tLog,q,0); oB=texelFetch(tLogB,q,0); vec2 p=vUv*float(N)-vec2(uOrg); ivec2 c=ivec2(floor(p)); if(any(lessThan(c,ivec2(4)))||any(greaterThan(c,ivec2(uM-5)))) return;
  float m=0., n=0., ws=0.; vec2 e=p+vec2(sin(p.y*1.9+p.x*.7)+sin(p.y*4.3),sin(p.x*2.1-p.y*.6)+sin(p.x*4.7))*.28; ivec2 ce=ivec2(floor(e)); for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ ivec2 q2=ce+ivec2(i,j); vec4 l=la(q2); float d=distance(e,vec2(q2)+.5), k=smoothstep(.10,.45,l.x+l.z), w=max(0.,1.-d/1.6); m+=k*w; ws+=w; n=max(n,k*l.y*smoothstep(2.4,1.5,d)); } m/=ws; if(m>.35) o=vec4(1.,o.y*.6,0.,max(o.w,min(1.,.6+m*.6))); else if(n>.25){ o.x=1.; o.w=max(o.w,.48); }
  if(uVent.z>0.){ float r=distance((vUv-.5)*${W},uVent.xy)/uVent.z; if(r<1.35){ o.x=1.; o.w=max(o.w,r<1.1?1.:.5); } else if(r<4.) o.w=max(o.w,.42*smoothstep(4.,1.6,r)); } }`;
// Сводка для процессора: клетки 2 на 2. Толщина / 8 м, жар, пар, высота
const HOT = `${HEAD} out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy)*2; vec4 m=vec4(0.); float y=0.; for(int j=0;j<2;j++) for(int i=0;i<2;i++){ ivec2 q=c+ivec2(i,j); vec4 l=la(q); m=max(m,vec4(l.x+l.z*.5,l.x>.06?l.y:0.,l.w,0.)); y=max(y,ga(q).x); } o=vec4(m.x/8.,m.y,m.z,(y+30.)/255.); }`;

const VS = `${PREC} in vec3 position; in vec2 aB; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tLava,tH,tHa; uniform float uMix,L; uniform int N,uM; uniform ivec2 uOrg; uniform vec4 uTs; out vec3 vP; out vec4 vL; out vec2 vG;
vec4 la(ivec2 c){ return texelFetch(tLava,clamp(c,ivec2(0),ivec2(uM-1)),0); } float gy(ivec2 c){ c=clamp(c+uOrg,ivec2(0),ivec2(N-1)); return mix(texelFetch(tHa,c,0).y,texelFetch(tH,c,0).y,uMix); }
void main(){ vec2 p=aB+position.xz; ivec2 c=ivec2(floor(p-.5)); vec2 f=fract(p-.5); vec4 a=la(c),b=la(c+ivec2(1,0)),d=la(c+ivec2(0,1)),e=la(c+1); vL=mix(mix(a,b,f.x),mix(d,e,f.x),f.y);
  vec4 G=vec4(gy(c),gy(c+ivec2(1,0)),gy(c+ivec2(0,1)),gy(c+1)); float g=mix(mix(G.x,G.y,f.x),mix(G.z,G.w,f.x),f.y), h=vL.x+vL.z; vG=vec2(G.y+b.x-G.x-a.x+G.w+e.x-G.z-d.x,G.z+d.x-G.x-a.x+G.w+e.x-G.y-b.x)*.5/L;
  vec2 w=(p+vec2(uOrg))*L-${W}*.5; vP=vec3(w.x,g+h+(h<.10?-.9*(1.-h/.10):0.),w.y); vL.x=h; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const FS = `${COMMON}${SHADOW} in vec3 vP; in vec4 vL; in vec2 vG; out vec4 o; uniform sampler2D tLight; uniform sampler2DArray tMat; uniform bool uHD; uniform float uFireK,uFlowClock;
// Корка: тёмные плиты, между ними видно жар. Плиты едут вниз по потоку и рвутся на быстрых местах
vec4 plates(vec2 p, float s){ float a=texture(tNoise,p*.021*s).r*.55+texture(tNoise,p*.067*s+.3).g*.45, b=texture(tNoise,p*.034*s+.7).b*.6+texture(tNoise,p*.11*s+.1).r*.4; return vec4(a,b,abs(a-.5)+abs(b-.5)*.6,texture(tNoise,p*.31*s).g); }
void main(){ if(vL.x<.02) discard; vec3 gx=dFdx(vP),gy=dFdy(vP); float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist, gn=normalize(vec3(-vG.x,1.,-vG.y)); float sl=length(vG), heat=vL.y; vec2 fl=-vG/max(sl,.02)*min(3.2,1.2+sl*5.)*heat;
  float P1=fract(uFlowClock/5.), P2=fract(uFlowClock/5.+.5), w=abs(P1*2.-1.); vec4 a=mix(plates(vP.xz-fl*(P1-.5)*5.,1.),plates(vP.xz-fl*(P2-.5)*5.+13.7,1.),w);
  float edge=1.-smoothstep(.15,.9,vL.x), T_=heat-.30*edge-.18*vL.w, crack=1.-smoothstep(.02,.20+.10*T_,a.z), open=smoothstep(.72,1.12,T_+sl*.14+(a.x-.5)*.55), g=clamp(crack*smoothstep(.12,.55,T_)*(.7+.5*a.w)+open*(.55+.6*a.w),0.,1.);
  vec4 r=texture(tMat,vec3(vP.xz*.115,0.));
  if(uHD){
    vec4 crust=texture(tMat,vec3(vP.xz*.157,12.));
    r=mix(r,crust,.83*(1.-open));
    g=max(g,crust.w*smoothstep(.19,.68,T_)*.86);
  } vec3 n=normalize(gn+vec3(r.x*2.-1.,0.,r.y*2.-1.)*.8*(1.-open)); vec3 al=mix(vec3(.010,.009,.010),vec3(.075,.066,.062),clamp(r.z*.9+a.w*.35-.2,0.,1.));
  float li=texture(tLight,vP.xz/${W}+.5).x; if(li>.01) li*=treeShadow(vP,gn,2.2); float nl=max(dot(n,uSun),0.); vec3 c=al*(uSunC*nl*li+amb(n)); vec3 H_=normalize(V+uSun); c+=uSunC*li*nl*pow(max(dot(n,H_),0.),40.)*.05*(1.-g);
  vec3 hot=mix(vec3(.32,.012,.001),vec3(1.,.17,.012),smoothstep(.05,.45,g)); hot=mix(hot,vec3(1.,.50,.09),smoothstep(.45,.85,g)); hot=mix(hot,vec3(1.,.78,.32),smoothstep(.88,1.,g*(.6+.45*T_))); float pulse=.92+.08*sin(uFlowClock*1.7+a.x*20.);
  c=mix(c,vec3(0.),g*.8)+hot*(g*1.45+.03*T_)*pulse*uFireK; o=vec4(fog(c,vP),1.); }`;

export class Lava {
  constructor(sim, view, place) {
    this.sim = sim; const L = sim.L, N = sim.N, M = this.M = Math.min(N, 384, Math.round(SPAN / L / 32) * 32), half = M * L / 2, k = Math.min(half * 0.42, 290); // окно сдвинуто к морю: туда лава и течёт
    const at = (v, d) => Math.min(N - M, Math.max(0, Math.round((v + d * k + WORLD / 2) / L - M / 2))); this.ox = at(place.x, place.dx); this.oz = at(place.z, place.dz); this.t = 0; this.n = 0; this.acc = 0; this.list = []; this.steam = []; this.volume = 0;
    const rt = (n, type) => new T.WebGLRenderTarget(n, n, { type, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.rt = [rt(M, T.FloatType), rt(M, T.FloatType)]; for (const t of this.rt) { sim.r.setRenderTarget(t); sim.r.setClearColor(0, 0); sim.r.clear(true, false, false); } this.hot = rt(M / 2, T.UnsignedByteType); this.buf = new Uint8Array(M * M);
    const v = (value) => ({ value }), s = sim.u; this.u = { tA: s.tA, tG: s.tG, tLog: s.tLog, tLogB: s.tLogB, N: s.N, L: s.L, tLava: v(this.rt[0].texture), dt: v(sim.DT), uM: v(M), uOrg: v(new T.Vector2(this.ox, this.oz)), uVent: v(new T.Vector4(place.x, place.z, CRATER, 0)), uWay: v(new T.Vector4(place.dx, place.dz, 0, 0)), uFlowK: v(new T.Vector3(0, 1, 0)) };
    this.m = {}; for (const [k2, f] of Object.entries({ LAVA, SETTLE, MARK, HOT })) this.m[k2] = sim.P.mat(f, this.u); this.area = ventArea(place.x,place.z,L); this.pending=0; this.dig = 0; this.show(view);
  }
  show(view) { // поверхность рисуют куски 16 на 16 клеток, только там, где лава есть
    this.hide(); this.view = view; const pos = [], idx = []; for (let j = 0; j <= P; j++) for (let i = 0; i <= P; i++) pos.push(i, 0, j); for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * (P + 1) + i, b = a + 1, c = a + P + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1)); this.aB = new T.InstancedBufferAttribute(new Float32Array((this.M / P) ** 2 * 2), 2); this.aB.setUsage(T.DynamicDrawUsage); g.setAttribute('aB', this.aB); g.instanceCount = 0;
    const mat = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VS, fragmentShader: FS, uniforms: { ...view.u, tLava: this.u.tLava, uM: this.u.uM, uOrg: this.u.uOrg }, side: T.DoubleSide }); this.mesh = view.add(view.scene, new T.Mesh(g, mat), 3); this.mesh.visible = false;
  }
  hide() { const m = this.mesh; if (!m) return; m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); this.mesh = null; }
  run(name, target) { const s = this.sim, u = this.u; s.u.tA.value = s.A; s.u.tG.value = s.G; u.tLava.value = this.rt[0].texture; s.P.run(this.m[name], target); }
  // rate: кубометров в секунду, cool: во сколько раз быстрее стынет, dig: какую долю кратера открыть за секунду
  step(dt, rate, cool = 1, dig = 0) {
    this.pending+=rate*dt; this.acc+=dt; this.dig += dig * dt * DEEP; const h = this.sim.DT; while (this.acc >= h) {
      const flow=this.pending/this.acc;
      this.pending-=flow*h;
      this.acc -= h; this.t += h; this.volume += flow * h; this.u.uFlowK.value.set(flow / this.area, cool, this.given ? 1 : 0); this.given = false; this.run('LAVA', this.rt[1]); this.rt.reverse(); this.u.tLava.value = this.rt[0].texture; if (++this.n % EVERY === 0) this.settle(); if (this.n % (EVERY * 3) === 0) this.mark(); }
  }
  settle() { if(this.given)return; const s = this.sim, was = s.A, t = s.other(s.ag, s.used()); this.u.uVent.value.w = this.dig; this.dig = 0; this.run('SETTLE', t); s.A = t.textures[0]; s.G = t.textures[1]; s.tint(was); this.given = true; s.edited = s.changed = true; s.lightDirty = 2; this.u.uVent.value.w = 0; }
  mark() { const s = this.sim; s.washIn(); this.run('MARK', s.wash[1]); s.wash.reverse(); s.u.tWash.value = s.wash[0].textures[0]; s.washT = Math.max(s.washT, 1500); s.scarred = true; }
  // Где лава сейчас: list из { x, z, y, h, heat, steam }
  read(real) {
    if (this.busy || (this.wait = (this.wait || 0) - real) > 0) return; this.wait = 0.35; this.busy = true; this.run('HOT', this.hot); const n = this.M / 2, L = this.sim.L;
    this.sim.r.readRenderTargetPixelsAsync(this.hot, 0, 0, n, n, this.buf).then(() => {
      this.busy = false; if (!this.mesh) return; const b = this.buf, out = [], K = P / 2, B = new Set(), w = this.M / P; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 4; if (b[k] < 1) continue; for (const [a, c] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) { const x = Math.floor((i + a) / K), z = Math.floor((j + c) / K); if (x >= 0 && z >= 0 && x < w && z < w) B.add(z * w + x); } if (b[k + 1] > 12) out.push({ x: (i * 2 + 1 + this.ox) * L - WORLD / 2, z: (j * 2 + 1 + this.oz) * L - WORLD / 2, h: b[k] / 255 * 8, heat: b[k + 1] / 255, steam: b[k + 2] / 255, y: b[k + 3] - 30, i, j }); }
      this.list = out; this.map = new Map(out.map((q) => [q.j * n + q.i, q])); this.steam = out.filter((q) => q.steam > 0.08); let k = 0; for (const q of B) this.aB.setXY(k++, (q % w) * P, Math.floor(q / w) * P); this.aB.needsUpdate = true; this.mesh.geometry.instanceCount = k; this.mesh.visible = k > 0;
    }, () => { this.busy = false; });
  }
  at(x, z) { const L = this.sim.L * 2, i = Math.floor(((x + WORLD / 2) / this.sim.L - this.ox) / 2), j = Math.floor(((z + WORLD / 2) / this.sim.L - this.oz) / 2); return i < 0 || j < 0 || i >= this.M / 2 || j >= this.M / 2 ? null : this.map?.get(j * (this.M / 2) + i) || null; }
  // Сохранение: жидкая лава ложится в запись уже камнем
  async freeze(d) { const given=this.given, M = this.M, b = new Float32Array(M * M * 4), N = this.sim.N; await this.sim.r.readRenderTargetPixelsAsync(this.rt[0], 0, 0, M, M, b); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = (j * M + i) * 4, h = b[k] + (given?0:b[k + 2]); if (h > 0) { const q = ((j + this.oz) * N + i + this.ox) * 4; d.data[q] += h; d.data[q + 3] = 0; } } return d; }
  dispose() { this.hide(); for (const t of [...this.rt, this.hot]) t.dispose(); for (const k in this.m) this.m[k].dispose(); }
}
