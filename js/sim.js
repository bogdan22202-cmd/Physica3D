// Симуляция воды и земли на видеокарте.
// Вода: уравнения мелкой воды на разнесённой сетке (расход живёт на гранях клеток).
// Земля: размыв, перенос и осаждение грунта, осыпание крутых склонов.
//   A = (высота земли b, глубина воды d, взвесь s, толщина почвы над скалой)
//   Q = (расход через правую грань, расход через нижнюю грань, -, -)
//   V = (скорость x, скорость z, пена, влажность)
//   G = (растительность, свежесть грунта, -, -)
import * as T from '../lib/three.min.js';
import { WORLD, SEA_DEPTH } from './island.js';

export const MAX_SPRINGS = 14;
export const WAVES = /* glsl */`
uniform float uTime; uniform vec4 uTsu; // направление xy, фронт, высота
float wave(vec2 p, vec2 dir, float len, float a){
  float k = 6.2831853/len; return a*sin(k*dot(dir,p) - k*sqrt(9.81*${SEA_DEPTH.toFixed(1)})*uTime);
}
float seaEta(vec2 p){
  float e = wave(p, vec2(.860,.510), 83., .24) + wave(p, vec2(.545,.838), 57., .17) + wave(p, vec2(.995,-.0995), 44., .13)
    + wave(p, vec2(.247,.969), 35., .10) + wave(p, vec2(.707,-.707), 29., .07);
  float x = (dot(uTsu.xy,p) - uTsu.z)/34.; return e + uTsu.w*exp(-x*x);
}`;

const VERT = `in vec3 position; void main(){ gl_Position = vec4(position.xy,0.,1.); }`;
const HEAD = `precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D tA,tQ,tV,tG; uniform float dt,L; uniform int N;
#define G 9.81
vec4 rd(sampler2D t, ivec2 c){ return texelFetch(t, clamp(c, ivec2(0), ivec2(N-1)), 0); }
vec2 wpos(ivec2 c){ return (vec2(c)+.5)*L - ${(WORLD / 2).toFixed(1)}; }
`;

const FLUX = `out vec4 o;
float face(vec4 a, vec4 b, float q, float qm, float qp){
  float ha=a.x+a.y, hb=b.x+b.y, d=max(0., max(ha,hb)-max(a.x,b.x));
  if(d<1e-4) return 0.;
  q = mix(q, .5*(qm+qp), .02);
  q += dt*G*d*(ha-hb);
  float n = 0.045 + .075*smoothstep(1.,3.,.5*(a.x+b.x));       // дно гладкое, русла шероховатые
  q /= 1. + dt*G*n*n*abs(q)/(L*pow(d, 2.3333)+1e-5);
  float don = q>0. ? a.y : b.y, m = .24*don*L*L/dt;            // не вылить больше, чем есть
  return clamp(q,-m,m);
}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1);
  vec4 a=rd(tA,c), q=rd(tQ,c);
  o=vec4(0);
  if(c.x<N-1) o.x=face(a,rd(tA,c+X),q.x,rd(tQ,c-X).x,rd(tQ,c+X).x);
  if(c.y<N-1) o.y=face(a,rd(tA,c+Y),q.y,rd(tQ,c-Y).y,rd(tQ,c+Y).y);
}`;

const WATER = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oV;
uniform vec4 uSpr[${MAX_SPRINGS}]; uniform float uRain;
${WAVES}
float con(vec4 a, float q){ return a.z*min(1., abs(q)*dt/(L*L*max(a.y,1e-4))); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1);
  vec4 a=rd(tA,c), aw=rd(tA,c-X), ae=rd(tA,c+X), an=rd(tA,c-Y), as_=rd(tA,c+Y);
  vec4 q=rd(tQ,c); float qw=c.x>0?rd(tQ,c-X).x:0., qn=c.y>0?rd(tQ,c-Y).y:0.;
  float s=a.z, d=a.y;
  s += (qw>0.?con(aw,qw):-con(a,qw)) + (qn>0.?con(an,qn):-con(a,qn));
  s -= (q.x>0.?con(a,q.x):-con(ae,q.x)) + (q.y>0.?con(a,q.y):-con(as_,q.y));
  d += dt/(L*L)*(qw-q.x+qn-q.y);
  vec2 p=wpos(c); float bub=0.;
  for(int i=0;i<${MAX_SPRINGS};i++){ vec4 S=uSpr[i]; if(S.w<=0.) continue;
    float r=length(p-S.xy)/S.z, w=max(0.,1.-r*r); d+=dt*S.w*w*2./(3.14159*S.z*S.z); bub=max(bub,w); }
  d += dt*uRain;
  if(a.x>.6) d -= dt*.0006;                                  // испарение и впитывание
  d=max(d,0.); s=max(s,0.);
  float e=(${(WORLD / 2).toFixed(1)}-max(abs(p.x),abs(p.y))), k=smoothstep(34.,2.,e);
  d=mix(d, max(0., seaEta(p)-a.x), k*k); s*=1.-k;             // открытое море на краю
  float dm=max(.5*(a.y+d),.04);
  vec2 v=vec2(qw+q.x,qn+q.y)*.5/(L*dm); float sp=length(v); if(sp>9.) v*=9./sp; if(d<.004) v*=0.; sp=min(sp,9.);
  // пена плывёт вместе с водой
  vec2 bp=clamp(vec2(c)-v*dt/L, vec2(0), vec2(N-1)); ivec2 i0=ivec2(bp); vec2 f=bp-vec2(i0);
  float fo=mix(mix(rd(tV,i0).z,rd(tV,i0+X).z,f.x),mix(rd(tV,i0+Y).z,rd(tV,i0+X+Y).z,f.x),f.y);
  float slope=length(vec2(ae.x+ae.y-aw.x-aw.y, as_.x+as_.y-an.x-an.y))/(2.*L);
  float conv=max(0., (qw-q.x+qn-q.y)/(L*L*max(d,.15)));
  float gen=smoothstep(1.6,4.5,sp)*smoothstep(.02,.15,d)*(.25+smoothstep(.08,.5,slope)) + smoothstep(.25,1.2,conv)*.8*smoothstep(5.,2.5,d) + bub*.25;
  fo += dt*(gen*2.2 - fo*(d>1.5?.45:.8)); if(d<.004) fo=0.;
  float wet=rd(tV,c).w; wet = d>.012 ? min(1.,wet+dt*3.) : max(0., wet-dt*.035);
  oA=vec4(a.x,d,s,a.w); oV=vec4(v,clamp(fo,0.,1.),wet);
}`;

const EROSION = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG;
uniform float uEro;
float slump(vec4 a, vec4 n, float dist, float wa, float wn){
  float dh=a.x-n.x, w=max(wa,wn), tal=mix(.95,.55,w)*dist, ex=abs(dh)-tal;
  if(ex<=0.) return 0.;
  float don=dh>0.?a.w:n.w;                                   // сыплется только почва, скала держит
  return sign(dh)*min(ex*min(.1,dt*2.2), don*.11);
}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy);
  vec4 a=rd(tA,c), v=rd(tV,c), g=rd(tG,c); vec2 p=wpos(c);
  float out_=0.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ if(i==0&&j==0) continue; ivec2 q=c+ivec2(i,j);
    if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(N)))) continue;
    out_+=slump(a,rd(tA,q),L*length(vec2(i,j)),v.w,rd(tV,q).w); }
  a.x-=out_; a.w=max(0.,a.w-out_);
  float sp=length(v.xy), sea=mix(.1,1.,smoothstep(.7,2.2,a.x+a.y));   // прибой точит берег медленно
  float C=min(a.y,1.6)*.075*smoothstep(.45,4.2,sp), ch=0.;
  if(C>a.z){ ch=min((C-a.z)*min(.5,.55*uEro*dt)*sea, .05); float so=min(ch,a.w); ch=so+(ch-so)*.05; a.w-=so; a.x-=ch; a.z+=ch; }
  else { float dep=(a.z-C)*min(1., (a.y<.02?4.:.5)*max(1.,uEro*.5)*dt); a.z-=dep; a.x+=dep; a.w+=dep; ch=-dep; }
  float kill=smoothstep(.0,.02,abs(ch)/dt)*.9+smoothstep(.05,.4,a.y)*.25+smoothstep(.02,.2,abs(out_)/dt)*1.5;
  g.x=clamp(g.x+dt*((a.x>2.2&&a.w>.3&&a.y<.02)?.008:0.)-dt*kill*g.x*2.,0.,1.);
  g.y=max(0.,g.y-dt*.02);
  oA=a; oG=g;
}`;

const BRUSH = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG;
uniform sampler2D tP0,tP1; uniform float uR,uAmt; uniform int uTool;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c), g=rd(tG,c); vec2 p=wpos(c);
  vec4 P0=texelFetch(tP0,ivec2(0),0), P1=texelFetch(tP1,ivec2(0),0);
  oA=a; oG=g; if(P1.w<.5) return; if(P0.w<.5) P0=P1;
  vec2 ab=P1.xz-P0.xz, ap=p-P0.xz; float t=clamp(dot(ap,ab)/(dot(ab,ab)+1e-5),0.,1.);
  float r=length(ap-ab*t)/uR; if(r>=1.) return; float w=(1.-r*r); w*=w;
  float e=${(WORLD / 2).toFixed(1)}-max(abs(p.x),abs(p.y)); w*=smoothstep(36.,50.,e);
  float m=uAmt*w;
  if(uTool==1){ float so=min(m,a.w); float cut=so+(m-so)*.45; cut=min(cut,max(0.,a.x+${(SEA_DEPTH + 10).toFixed(1)})); a.w-=so; a.x-=cut; g.x*=exp(-m*6.); g.y=min(1.,g.y+m*3.); }
  if(uTool==2){ m=min(m,max(0.,110.-a.x)); a.x+=m; a.w+=m; g.x*=exp(-m*6.); g.y=min(1.,g.y+m*3.); }
  if(uTool==3) a.y+=m*1.2;
  oA=a; oG=g;
}`;

// Луч из камеры в рельеф, результат остаётся на видеокарте
const PICK = `out vec4 o; uniform vec3 uO,uD; uniform float uSurf;
float H(vec2 p){ vec2 q=(p/${WORLD.toFixed(1)}+.5)*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i);
  vec4 h=vec4(0); for(int k=0;k<4;k++){ vec4 a=rd(tA,i+ivec2(k&1,k>>1)); h[k]=a.x+a.y*uSurf; }
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
void main(){ float t=.3,pt=0.; o=vec4(0);
  for(int i=0;i<420;i++){ vec3 p=uO+uD*t; float g=p.y-H(p.xz);
    if(g<0.){ float a=pt,b=t; for(int k=0;k<9;k++){ float m=.5*(a+b); vec3 q=uO+uD*m; if(q.y<H(q.xz)) b=m; else a=m; }
      vec3 q=uO+uD*b; float lim=${(WORLD / 2).toFixed(1)}; if(max(abs(q.x),abs(q.z))<lim) o=vec4(q,1.); return; }
    pt=t; t+=max(.25,g*.45); if(t>1600.) return; }
}`;

// Значения в точках, нужных процессору: игрок, камера, цель камеры, курсор
const PROBE = `out vec4 o; uniform vec4 uPts; uniform vec2 uPt2; uniform sampler2D tP1;
void main(){ int i=int(gl_FragCoord.x); vec2 p=i<2?uPts.xy:i==2?uPts.zw:uPt2;
  if(i==4){ o=texelFetch(tP1,ivec2(0),0); return; }
  vec2 q=(p/${WORLD.toFixed(1)}+.5)*float(N)-.5; ivec2 k=ivec2(floor(q)); vec2 f=q-vec2(k), X=vec2(0);
  if(i==1){ o=mix(mix(rd(tV,k),rd(tV,k+ivec2(1,0)),f.x),mix(rd(tV,k+ivec2(0,1)),rd(tV,k+ivec2(1,1)),f.x),f.y); return; }
  if(i==5){ o=vec4(0); vec2 c0=uPt2; // шум воды вокруг: река и прибой
    for(int j=0;j<24;j++){ float a=float(j)*2.4, r=3.+float(j)*1.9; ivec2 z=ivec2(((c0+r*vec2(cos(a),sin(a)))/${WORLD.toFixed(1)}+.5)*float(N));
      vec4 A=rd(tA,z), V=rd(tV,z); float w=1./(1.+r*.08); if(A.x>.3) o.x+=w*min(A.y,1.)*min(length(V.xy),6.)*(1.+V.z); else o.y+=w*(.35+V.z+min(length(V.xy),2.)*.4); } return; }
  o=mix(mix(rd(tA,k),rd(tA,k+ivec2(1,0)),f.x),mix(rd(tA,k+ivec2(0,1)),rd(tA,k+ivec2(1,1)),f.x),f.y);
}`;

// Высоты для сеток: y воды у сухих клеток продолжает уровень соседей, чтобы берег был ровным
const HEIGHTS = `out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c); float w=a.x+a.y;
  if(a.y<.012){ float s=0.,n=0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec4 q=rd(tA,c+ivec2(i,j)); if(q.y>=.012){ s+=q.x+q.y; n+=1.; } }
    w = n>0. ? min(s/n, a.x-.02) : a.x-.4; w=max(w,a.x-3.); }
  o=vec4(w,a.x,a.y,a.w); }`;

const SURFACE = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform sampler2D tH;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1);
  vec2 g=vec2(0),w=vec2(0); vec4 e=rd(tH,c+X),q=rd(tH,c-X),n=rd(tH,c+Y),s=rd(tH,c-Y);
  o0=vec4(e.y-q.y, n.y-s.y, e.x-q.x, n.x-s.x)/(2.*L);
  vec4 a=rd(tA,c), v=rd(tV,c), k=rd(tG,c);
  o1=vec4(a.x,a.y,v.z,v.w); o2=vec4(v.xy,k.x,a.y>.01?a.z/max(a.y,.05):0.); }`;

// Мягкие тени от рельефа и затенение впадин
const COPY = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); oA=rd(tA,c); oG=rd(tG,c); }`;

const LIGHT = `out vec4 o; uniform sampler2D tS; uniform vec3 uSun; uniform float uCell;
float H(vec2 p){ return textureLod(tS,p/${WORLD.toFixed(1)}+.5,0.).x; }
void main(){ vec2 p=gl_FragCoord.xy*uCell-${(WORLD / 2).toFixed(1)}; float h=max(H(p),0.)+.25, sh=1., t=1.8;
  for(int i=0;i<34;i++){ vec3 q=vec3(p.x,h,p.y)+uSun*t; sh=min(sh,.5+5.*(q.y-H(q.xz))/t); if(sh<0.||q.y>100.) break; t*=1.17; }
  float ao=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854+.3; vec2 d=vec2(cos(a),sin(a)); float m=0.;
    for(int k=0;k<4;k++){ float r=2.*pow(2.2,float(k)); m=max(m,(H(p+d*r)-h)/r); } ao+=m/sqrt(1.+m*m); }
  o=vec4(smoothstep(0.,1.,sh), 1.-.85*ao/8., 0., 1.); }`;

export class Sim {
  constructor(renderer, N, island, saved) {
    this.r = renderer; this.N = N; this.L = WORLD / N; this.time = 0; this.springs = saved?.springs || island.springs.slice(); this.undo = [];
    this.rain = 0; this.erosion = 1; this.tsu = new T.Vector4(1, 0, -1e5, 0); this.frame = 0;
    this.scene = new T.Scene(); this.cam = new T.Camera();
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new T.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const rt = (w, h, n = 1, half = false) => new T.WebGLRenderTarget(w, h, {
      count: n, type: half ? T.HalfFloatType : T.FloatType, format: T.RGBAFormat, depthBuffer: false, generateMipmaps: false,
      minFilter: half ? T.LinearFilter : T.NearestFilter, magFilter: half ? T.LinearFilter : T.NearestFilter });
    // A и вторая текстура (V или G) пишутся парами
    this.q = [rt(N, N), rt(N, N)]; this.av = [rt(N, N, 2), rt(N, N, 2)]; this.ag = [rt(N, N, 2), rt(N, N, 2)];
    this.h = rt(N, N); this.s = rt(N, N, 3, true); this.light = rt(N / 2, N / 2, 1, true);
    this.p = [rt(1, 1), rt(1, 1)]; this.probe = rt(6, 1); this.buf = new Float32Array(24); this.vals = new Float32Array(24); this.mk = () => rt(N, N, 2); this.busy = false;
    const u = { tA: 0, tQ: 0, tV: 0, tG: 0, tP0: 0, tP1: 0, tH: 0, tS: 0 }; this.u = {};
    for (const k in u) this.u[k] = { value: null };
    Object.assign(this.u, { dt: { value: 0 }, L: { value: this.L }, N: { value: N }, uTime: { value: 0 }, uTsu: { value: this.tsu },
      uSpr: { value: Array.from({ length: MAX_SPRINGS }, () => new T.Vector4()) }, uRain: { value: 0 }, uEro: { value: 1 },
      uR: { value: 6 }, uAmt: { value: 0 }, uTool: { value: 0 }, uO: { value: new T.Vector3() }, uD: { value: new T.Vector3() }, uSurf: { value: 0 },
      uPts: { value: new T.Vector4() }, uPt2: { value: new T.Vector2() }, uSun: { value: new T.Vector3() }, uCell: { value: this.L * 2 } });
    this.m = {};
    for (const [k, f] of Object.entries({ FLUX, WATER, EROSION, BRUSH, PICK, PROBE, HEIGHTS, SURFACE, LIGHT, COPY }))
      this.m[k] = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: VERT, fragmentShader: HEAD + f, uniforms: this.u, depthTest: false, depthWrite: false, blending: T.NoBlending });
    // начальное состояние
    const tex = (d) => { const t = new T.DataTexture(d, N, N, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; };
    const a = tex(saved?.data || island.data), v = tex(saved?.veg || island.veg);
    this.A = a; this.G = v; this.Vt = tex(new Float32Array(N * N * 4)); this.init = [a, v, this.Vt];
    for (const t of this.q) this.clear(t); for (const t of this.p) this.clear(t);
    this.Q = this.q[0].texture;
  }
  clear(t) { this.r.setRenderTarget(t); this.r.setClearColor(0, 0); this.r.clear(true, false, false); this.r.setRenderTarget(null); }
  run(name, target) {
    const u = this.u; u.tA.value = this.A; u.tQ.value = this.Q; u.tV.value = this.Vt; u.tG.value = this.G;
    this.quad.material = this.m[name]; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam);
  }
  other(pair, used) { return pair[0].textures.some((t) => used.includes(t)) ? pair[1] : pair[0]; }
  used() { return [this.A, this.G, this.Vt, this.Q]; }
  step(dt) {
    const u = this.u; this.time += dt; u.dt.value = dt; u.uTime.value = this.time; u.uRain.value = this.rain; u.uEro.value = this.erosion;
    if (this.tsu.w) { this.tsu.z += dt * Math.sqrt(9.81 * SEA_DEPTH); if (this.tsu.z > 1500) this.tsu.w = 0; }
    u.uSpr.value.forEach((s, i) => { const p = this.springs[i]; p ? s.set(p.x, p.z, p.r, p.q) : s.set(0, 0, 1, 0); });
    let t = this.other(this.q, this.used()); this.run('FLUX', t); this.Q = t.texture;
    t = this.other(this.av, this.used()); this.run('WATER', t); this.A = t.textures[0]; this.Vt = t.textures[1];
    t = this.other(this.ag, this.used()); this.run('EROSION', t); this.A = t.textures[0]; this.G = t.textures[1];
  }
  pick(o, d, surf) {
    const u = this.u; u.uO.value.copy(o); u.uD.value.copy(d); u.uSurf.value = surf ? 1 : 0;
    this.p.reverse(); this.run('PICK', this.p[1]);
  }
  brush(tool, radius, amt, fresh) {
    const u = this.u; u.tP0.value = (fresh ? this.p[1] : this.p[0]).texture; u.tP1.value = this.p[1].texture;
    u.uTool.value = tool; u.uR.value = radius; u.uAmt.value = amt;
    const t = this.other(this.ag, this.used()); this.run('BRUSH', t); this.A = t.textures[0]; this.G = t.textures[1];
  }
  // Снимок перед каждым мазком, чтобы его можно было отменить
  snapshot() {
    const t = this.undo.length >= 3 ? this.undo.shift() : { rt: this.mk() }; this.run('COPY', t.rt); t.springs = this.springs.map((s) => ({ ...s })); this.undo.push(t);
  }
  restore() {
    const t = this.undo.pop(); if (!t) return false; const u = this.used(), d = this.other(this.ag, u); [this.A, this.G] = t.rt.textures; this.run('COPY', d);
    [this.A, this.G] = d.textures; this.springs = t.springs; t.rt.dispose(); return true;
  }
  async save() {
    const N = this.N, find = (t) => { for (const p of [...this.av, ...this.ag]) { const i = p.textures.indexOf(t); if (i >= 0) return [p, i]; } };
    const a = find(this.A), g = find(this.G); if (!a || !g) return null;
    const data = new Float32Array(N * N * 4), veg = new Float32Array(N * N * 4), rd = (p, i, b) => this.r.readRenderTargetPixelsAsync(p, 0, 0, N, N, b, undefined, i);
    await Promise.all([rd(...a, data), rd(...g, veg)]); return { N, data, veg, springs: this.springs.map((s) => ({ ...s })) };
  }
  // Асинхронное чтение: не тормозит кадр, ответ приходит через 1-2 кадра
  readProbe(px, pz, cx, cz, tx, tz) {
    if (this.busy) return; this.busy = true;
    this.u.uPts.value.set(px, pz, cx, cz); this.u.uPt2.value.set(tx, tz); this.u.tP1.value = this.p[1].texture;
    this.run('PROBE', this.probe);
    this.r.readRenderTargetPixelsAsync(this.probe, 0, 0, 6, 1, this.buf).then(() => { this.vals.set(this.buf); this.ready = true; this.busy = false; this.onPick?.(this.vals); }, () => { this.busy = false; });
  }
  surface(sun) {
    this.run('HEIGHTS', this.h); this.u.tH.value = this.h.texture; this.run('SURFACE', this.s);
    if (this.frame++ % 8 === 0) { this.u.tS.value = this.s.textures[1]; this.u.uSun.value.copy(sun); this.run('LIGHT', this.light); }
    this.r.setRenderTarget(null);
  }
  tsunami(height) {
    const a = Math.random() * 6.283, x = Math.cos(a), y = Math.sin(a);
    this.tsu.set(x, y, -(Math.abs(x) + Math.abs(y)) * WORLD / 2 - 90, height);
  }
  dispose() { for (const t of [...this.undo.map((t) => t.rt), ...this.q, ...this.av, ...this.ag, ...this.p, this.h, this.s, this.light, this.probe, ...this.init]) t.dispose(); for (const k in this.m) this.m[k].dispose(); }
}
