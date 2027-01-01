import {GEO_GLSL} from './geology.js';
import { EARTH_GLSL } from './earth.js';
// Как выглядят пещеры и шахты: стены, вода, крепь, лестницы, факелы, сосульки камня и дыры в земле над ними
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { PREC } from './fullscreen.js';
import { STEP, SPAN } from './cave.js';
const W = WORLD.toFixed(1), M = 96, HY = 48, FAR = 104, FAR_STEP = 2, TORCHES = 6;
// Карта пустот 96x96x96: нижняя половина подробная (узел 0.5 м, 48 на 24 м вокруг камеры), верхняя грубая (узел 2 м, 192 на 96 м)
export const CAVE_GLSL = `uniform highp sampler3D tCave; uniform vec4 uCaveA,uCaveB;
float caveAt(vec3 p){ if(uCaveA.w<.5) return -1.; vec3 q=(p-uCaveA.xyz)*2.; if(min(q.x,min(q.y,q.z))>1.&&max(q.x,q.z)<${M - 2}.&&q.y<${HY - 2}.) return textureLod(tCave,(q+.5)/${M}.,0.).r*2.008-1.;
  q=(p-uCaveB.xyz)/${FAR_STEP}.; if(min(q.x,min(q.y,q.z))>1.&&max(q.x,q.z)<${M - 2}.&&q.y<${HY - 2}.) return textureLod(tCave,(q+vec3(.5,${HY}.5,.5))/${M}.,0.).r*2.008-1.; return -1.; }
`;
// Свет под землёй: факел в руке, факелы на стенах (glow не пускает их сквозь породу), остаток неба
const LAMP = `uniform vec4 uTorch[${TORCHES}],uGloom; uniform int uTorchN; uniform vec3 uTorchC,uHand;
vec3 lamp(vec3 p, vec3 n, float glow){ vec3 c=vec3(0.); float gate=smoothstep(.0,.14,glow); if(gate>0.) for(int i=0;i<${TORCHES};i++){ if(i>=uTorchN) break; vec3 d=uTorch[i].xyz-p; float r=dot(d,d); if(r>132.) continue; c+=uTorchC*uTorch[i].w*gate*(max(dot(n,d)/sqrt(r+.02),0.)*.85+.15)/(.6+r*.34)*(1.-r/132.); }
  if(uGloom.y>0.){ vec3 d=uHand-p; float r=dot(d,d); if(r<260.) c+=uTorchC*1.46*uGloom.y*(max(dot(n,d)/sqrt(r+.02),0.)*.85+.15)/(2.2+r*.26)*(1.-r/260.); } return c+uTorchC*.0035; }
`;
export const caveUniforms = () => { const t = new T.Data3DTexture(new Uint8Array(1), 1, 1, 1), v = (value) => ({ value }); t.format = T.RedFormat; t.type = T.UnsignedByteType; t.unpackAlignment = 1; t.needsUpdate = true; return { tCave: v(t), uCaveA: v(new T.Vector4()), uCaveB: v(new T.Vector4()), uTorch: v(Array.from({ length: TORCHES }, () => new T.Vector4())), uTorchN: v(0), uTorchC: v(new T.Vector3()), uGloom: v(new T.Vector4()), uHand: v(new T.Vector3()) }; };
const TOP = `${EARTH_GLSL} uniform sampler2D tH,tHa,tNative; uniform float uMix; uniform int N; uniform float uWinter; vec2 baseTop(sampler2D heights,vec2 p){ vec2 q=(p/${W}+.5)*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i);  /* как в сетке земли */ return mix(mix(texelFetch(heights,i,0).yw,texelFetch(heights,i+ivec2(1,0),0).yw,f.x),mix(texelFetch(heights,i+ivec2(0,1),0).yw,texelFetch(heights,i+1,0).yw,f.x),f.y); } vec2 top(vec2 p){return mix(baseTop(tHa,p),baseTop(tH,p),uMix)+vec2(spadeAt(p).x,0.);}`;
const WALL_V = (PREC) => `${PREC} in vec3 position,normal; in vec2 aL; uniform mat4 viewMatrix,projectionMatrix; ${TOP} out vec3 vP,vN; out vec2 vL,vT; out float vDelta; void main(){ vP=position; vN=normal; vL=aL; vT=top(position.xz); vDelta=spadeAt(position.xz).x; vec2 orig=nativeProfile(tNative,(position.xz/${W}+.5)*float(N)-.5);
  float removed=max(0.,orig.y-vT.y);vDelta-=max(removed,orig.x-vT.x+vDelta);vT.y+=removed; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
export const WALL_F = (X) => `${X.COMMON}${X.SHADOW}${LAMP}${GEO_GLSL} in vec3 vP,vN; in vec2 vL,vT; in float vDelta; out vec4 o; uniform sampler2D tLight,tSoil,tSoil0; uniform sampler2DArray tMat;
vec4 tri(vec3 q, vec3 w, float l){ return texture(tMat,vec3(q.zy,l))*w.x+texture(tMat,vec3(q.xz,l))*w.y+texture(tMat,vec3(q.xy,l))*w.z; }
vec3 bump(vec3 q, vec3 w, float l){ vec2 x=texture(tMat,vec3(q.zy,l)).xy*2.-1.,y=texture(tMat,vec3(q.xz,l)).xy*2.-1.,z=texture(tMat,vec3(q.xy,l)).xy*2.-1.; return vec3(y.x*w.y+z.x*w.z,x.y*w.x+z.y*w.z,y.y*w.y+x.x*w.x); }
void main(){ float over=vP.y-vT.x; if(over>-.012+.45*uWinter*smoothstep(0.,.3,uPile.x)) discard; float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist, g=normalize(vN), w=pow(abs(g),vec3(5.)); w/=w.x+w.y+w.z; vec2 uv=vP.xz/${W}+.5;
  vec4 n1=texture(tNoise,vP.xz*.043+vP.y*.031), n2=texture(tNoise,vP.zy*.11+vP.x*.07); vec4 so=texture(tSoil0,uv), sp=texture(tSoil,uv); so.rgb=mix(so.rgb,sp.rgb,smoothstep(.02,.15,sp.a)*step(-over,sp.a+.1)); float jt=(n2.r-.5)*.5+(n1.g-.5)*.3;
  int id=stratum(vP.xz,max(0.,-over-vDelta),vT.y,textureLod(tSoil0,uv,0.));
  float layer=id==1?1.:id==2?7.:id==3?8.:id==4?9.:id>=5?0.:3.;
  vec3 q=vP*(id>=4?.25:id==0?.74:id==3?.54:.42);
  float bedding=vP.y+.14*sin(vP.x*1.25+vP.z*.61)+.22*n1.r+.055*n2.g;
  if(id>=4)q.y=bedding*.43;
  vec4 r=tri(q,w,layer);
  float hx=r.z;
  vec3 b=bump(q,w,layer)*.86;
  vec3 c=sedimentColor(id,id==1?r.w:r.z);
  if(id>=4){
    float vein=.5+.5*sin(vP.y*3.8+n1.r*4.+r.z*1.5);
    vec3 tint=id==4?vec3(.58,.51,.39):id==5?vec3(.31,.30,.29):vec3(.115,.128,.15);
    c=tint*(.29+.78*r.z+.24*r.w+.13*vein);
  }
  // Тонкие прожилки и тёмные швы следуют изгибам породы.
  vec4 grain=texture(tNoise,vec2(vP.x*.69+vP.z*.54,vP.y*.87));
  float seam=abs(fract(bedding*1.57+.09*grain.r)-.5);
  float detail=1.-smoothstep(8.,22.,dist);
  float ridge=1.-smoothstep(.005,.047+fwidth(seam),seam);
  if(id>=4){
    vec3 trace=vec3(.63,.54,.39);
    float calcite=ridge*smoothstep(.42,.77,n2.r)*detail*(.25+.75*grain.b);
    c=mix(c,trace,calcite*.79);
    c*=mix(vec3(.66,.81,.91),vec3(1.27,.94,.72),smoothstep(.21,.84,n1.g));
    c*=.81+.31*grain.g+.26*smoothstep(.04,.23,seam);
    b.y+=.22*sin(bedding*9.865)*detail;
  }else{
    c*=.81+.33*grain.r+.09*sin(bedding*22.+n1.g*3.);
    if(id==2)c=mix(c,vec3(.37,.21,.12),.29*n1.r);
  }
  // Выветренная кромка с мелкими включениями в месте контакта.
  if(id<4 && dist<12.){
    float cut=max(0.,-over-vDelta);
    float grainEdge=.038+.06*grain.g;
    int below=stratum(vP.xz,cut+grainEdge,vT.y,so);
    int above=stratum(vP.xz,max(0.,cut-grainEdge),vT.y,so);
    if(above!=below){
      int other=above==id?below:above;
      vec3 inclusions=other<4?sedimentColor(other,grain.b):vec3(.18,.16,.15);
      c=mix(c,inclusions,.54*smoothstep(.32,.75,grain.r)*detail);
    }
  }
  c*=.87+.2*n2.g;
  float damp=smoothstep(.35,.75,n1.b*.5+n2.r*.6+max(0.,g.y)*.10); c*=mix(1.,.62,damp); vec3 n=normalize(g+b*(1.-smoothstep(25.,70.,dist))); float cav=.45+.75*smoothstep(.05,.65,hx), sky_=pow(vL.x,1.7)*(.45+.55*vL.x);
  if(uWinter>.5&&over>-.02) c=mix(c,vec3(.62,.70,.80),smoothstep(-.02,.05,over));
  float li=texture(tLight,uv).x, sun=smoothstep(.72,.97,vL.x)*max(dot(n,uSun),0.); if(sun>.001) sun*=li*treeShadow(vP,g,2.2);
  vec3 L=uSunC*sun*cav+amb(n)*sky_*cav+uSunC*max(uSun.y,0.)*.05*sky_+lamp(vP,n,vL.y)*cav+fireLit(vP,n)*smoothstep(.0,.2,max(vL.x,uGloom.w)); // Прохладный рассеянный свет в глубине и тёплая область факела.
  float bounce=uGloom.x*(.23+.77*uGloom.y)*(.52+.48*n.y);
  L+=vec3(.036,.068,.103)*bounce*cav*uTorchC.x;
  vec3 K=c*L;
  if(damp>.05){ vec3 d=uHand-vP; float r=dot(d,d); K+=uTorchC*uGloom.y*damp*.10*pow(max(dot(n,normalize(V+d/sqrt(r+.01))),0.),44.)/(1.+r*.2); }
  o=vec4(uSub.w>0.?fog(K,vP):mix(K,fog(K,vP),smoothstep(.2,.8,vL.x)*(1.-uGloom.x)),1.); }`;
const PROP_V = (PREC) => `${PREC} in vec3 position,normal,color; in vec2 aL; uniform mat4 modelMatrix,viewMatrix,projectionMatrix; out vec3 vP,vN,vC; out vec2 vL; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vN=mat3(modelMatrix)*normal; vC=color; vL=aL; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
export const PROP_F = (X) => `${X.COMMON}${LAMP} in vec3 vP,vN,vC; in vec2 vL; out vec4 o; void main(){ vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float g=texture(tNoise,vec2(vP.x*.7+vP.z*.9,vP.y*.35)).r, r=texture(tNoise,vP.xz*.9+vP.y*.6).g; vec3 c=vC*(.47+.62*g+.38*r); c*=uSunC*max(dot(n,uSun),0.)*smoothstep(.7,.97,vL.x)*.7+amb(n)*vL.x*vL.x+lamp(vP,n,vL.y)+vec3(.032,.061,.085)*uTorchC.x*uGloom.x*(.2+.8*uGloom.y)*(.53+.43*n.y); o=vec4(uSub.w>0.?fog(c,vP):c,1.); }`;
const POOL_V = (PREC) => `${PREC} in vec3 position; in vec4 aL; uniform mat4 viewMatrix,projectionMatrix; ${TOP} out vec3 vP; out vec4 vL; out float vT; void main(){ vP=position; vL=aL; vT=top(position.xz).x; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
export const POOL_F = (X) => `${X.COMMON}${LAMP}${CAVE_GLSL} in vec3 vP; in vec4 vL; in float vT; out vec4 o; uniform sampler2D tScene,tDepth; uniform vec4 uRes; uniform float uZN,uFlowClock; uniform mat4 viewMatrix; float zl(float d){ return 80000.*uZN/(40000.+uZN-(d*2.-1.)*(40000.-uZN)); }
void main(){ if(vP.y>vT+.015 || (uCaveA.w>.5 && distance(vP,uCam)<15. && caveAt(vP-vec3(0.,.025,0.))<-.12)) discard; vec3 V=uCam-vP; float dist=length(V); V/=dist; vec2 q=vP.xz-vL.zw*uFlowClock*.0; float t=uClock, fl=min(length(vL.zw),4.); vec2 dr=vL.zw*.10; vec2 s=(texture(tWaves,q*.23+t*vec2(.013,.009)-dr*fract(t*.5)).xy+texture(tWaves,q*.61-t*vec2(.011,.019)-dr*fract(t*.5+.5)).xy-1.)*(.07+.11*fl); vec3 n=normalize(vec3(-s.x,1.,-s.y)); bool under=V.y<0.; if(under) n=-n;
  vec2 u=gl_FragCoord.xy*uRes.zw; float zv=-(viewMatrix*vec4(vP,1.)).z, z=zl(texture(tDepth,u).r); vec2 r=clamp(u+s*.14*min(z-zv,1.)/max(zv,.6),uRes.zw,1.-uRes.zw); if(zl(texture(tDepth,r).r)<zv) r=u; float path=max(zl(texture(tDepth,r).r)-zv,0.)*dist/zv; vec3 back=texture(tScene,r).rgb;
  vec3 L=lamp(vP,vec3(0.,1.,0.),vL.y)*.6+(uAmbT*.5+uSunC*max(uSun.y,0.)*.10)*vL.x*vL.x, tr=under?vec3(1.):exp(-vec3(.62,.20,.17)*path); float F=.02+.98*pow(1.-clamp(dot(n,V),0.,1.),5.); vec3 c=back*tr+vec3(.018,.060,.062)*L*(1.-tr); vec3 R=reflect(-V,n); R.y=abs(R.y); c=mix(c,mix(L*.10,sky(normalize(R)),vL.x*vL.x*vL.x),F);
  vec3 d=uHand-vP; float rr=dot(d,d); c+=uTorchC*uGloom.y*.8*pow(max(dot(n,normalize(V+d/sqrt(rr+.01))),0.),240.)/(1.+rr*.12); c=mix(c,L*.75,smoothstep(1.4,3.6,fl)*smoothstep(.42,.62,texture(tNoise,q*.55-vL.zw*t*.12).r)*.7); o=vec4(c,1.); }`;
const FLAME_V = (PREC) => `${PREC} in vec3 position; in vec4 aF; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; out vec2 vU; out float vS; void main(){ vU=position.xy; vS=fract(aF.x*.37+aF.z*.71); vec2 e=normalize(vec2(aF.z-uCam.z,uCam.x-aF.x)+1e-4); vec3 p=aF.xyz+vec3(e.x*position.x*.5,(position.y+.55)*.8,e.y*position.x*.5)*aF.w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FLAME_F = (PREC) => `${PREC} in vec2 vU; in float vS; uniform sampler2D tNoise; uniform float uClock; uniform vec3 uTorchC; out vec4 o; void main(){ float y=vU.y*.5+.5, n=texture(tNoise,vec2(vU.x*.14+vS,y*.2-uClock*.6)).r, x=vU.x+(n-.5)*.8*y, w=(1.-y)*(.5+.5*smoothstep(0.,.2,y)); float f=smoothstep(w,w*.2,abs(x))*smoothstep(1.,.3,y+(n-.5)*.5)*smoothstep(0.,.08,y), h=max(0.,1.-length(vU*vec2(.9,.8)+vec2(0.,.2))); vec3 c=mix(vec3(1.,.20,.02),vec3(1.,.74,.34),smoothstep(.3,.9,f)); o=vec4((c*f*1.5+vec3(1.,.42,.12)*h*h*.16)*uTorchC.r*.55,f*.5); if(o.r<.0005) discard; }`;

const WOOD = [0.30, 0.19, 0.10], DARK = [0.20, 0.125, 0.065], TIP = [0.05, 0.035, 0.03], STONE = [0.36, 0.32, 0.27];
export class CaveView {
  constructor(view, mat, X) {
    this.view = view; const D = { side: T.DoubleSide }, P = PREC, add = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, ...D };
    this.wall = mat(WALL_V(P), WALL_F(X)); this.prop = mat(PROP_V(P), PROP_F(X), D); this.pool = mat(POOL_V(P), POOL_F(X), D); this.flame = mat(FLAME_V(P), FLAME_F(P), add); this.parts = new Map(); this.queue = []; this.relight = []; this.cave = null; this.revs = []; this.data = null; this.scanT = 0; this.mouths = []; this.center = [1e9, 0, 0]; this.far = [1e9, 0, 0];
    const empty = (sc, m, o) => { const x = view.add(sc, new T.Mesh(new T.BufferGeometry(), m), o); x.visible = false; return x; }; this.props = empty(view.scene, this.prop, 1); this.guide = empty(view.scene, this.prop, 1); this.water = empty(view.wet, this.pool, 3);
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.fa = new T.InstancedBufferAttribute(new Float32Array((TORCHES + 1) * 4), 4); this.fa.setUsage(T.DynamicDrawUsage); g.setAttribute('aF', this.fa); g.instanceCount = 0; this.fires = view.add(view.wet, new T.Mesh(g, this.flame), 6); this.fires.visible = false;
    const h = box(); h.post(0, -0.42, 0, 0, 0.02, 0, 0.022, WOOD); h.post(0, 0.0, 0, 0, 0.13, 0, 0.034, TIP); this.hand = view.add(view.scene, new T.Mesh(h.done(() => [0, 1]), this.prop), 1); this.hand.visible = false;
  }
  clear() { for (const m of this.parts.values()) { this.view.scene.remove(m); m.geometry.dispose(); } this.parts.clear(); this.scanT=0; this.none?.clear(); this.mouthRev=-1; this.thing=null; this.queue = []; this.relight = []; this.center[0] = this.far[0] = 1e9; this.revs = []; this.water.visible = this.props.visible = this.guide.visible = false; }
  lightOf(c, x, y, z, nx = 0, ny = 0, nz = 0) { const s = c.near(x + nx * 0.4, y + ny * 0.4, z + nz * 0.4); if (!s || !(s.n >= 0)) return [0, 0]; return [s.sky * (s.open ? c.shaft(s, y) : 1), s.glow]; }
  shine(m) { const g = m.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, L = g.attributes.aL; for (let i = 0, k = 0; i < P.length; i += 3, k += 2) { const l = this.lightOf(this.cave, P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2]); L.array[k] = l[0]; L.array[k + 1] = l[1]; } L.needsUpdate = true; }
  build(K) { const old = this.parts.get(K), d = this.cave.chunks.has(K) ? this.cave.mesh(K) : null; if (old) { this.view.scene.remove(old); old.geometry.dispose(); this.parts.delete(K); } if (!d) return; const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(d.P, 3)); g.setAttribute('normal', new T.BufferAttribute(d.N, 3)); g.setAttribute('aL', new T.BufferAttribute(new Float32Array(d.P.length / 3 * 2), 2)); g.setIndex(new T.BufferAttribute(d.I, 1)); const m = this.view.add(this.view.scene, new T.Mesh(g, this.wall), 0); m.at = place(K); this.parts.set(K, m); this.shine(m); }
  // Карта пустот вокруг камеры. Подробная половина переезжает раз в 6 м, грубая раз в 24
  map(c, cam) {
    const u = this.view.u, A = this.center, B = this.far, rev = c.rev !== this.mapRev, near = Math.max(Math.abs(cam.x - A[0]), Math.abs(cam.z - A[2])) > 6 || Math.abs(cam.y - A[1]) > 4, far = Math.max(Math.abs(cam.x - B[0]), Math.abs(cam.z - B[2])) > 24 || Math.abs(cam.y - B[1]) > 16; if (!rev && !near && !far) return; const D = this.data ||= new Uint8Array(M ** 3); this.mapRev = c.rev;
    if (rev || near) { if (near) { A[0] = Math.round(cam.x); A[1] = Math.round(cam.y); A[2] = Math.round(cam.z); } const x0 = A[0] - 24, y0 = A[1] - 12, z0 = A[2] - 24; u.uCaveA.value.set(x0, y0, z0, 1); for (let k = 0; k < M; k++) D.fill(0, k * M * M, k * M * M + HY * M); this.pour(c, x0, y0, z0, 1, 0, D); }
    if (rev || far) { if (far) { B[0] = Math.round(cam.x / 2) * 2; B[1] = Math.round(cam.y / 2) * 2; B[2] = Math.round(cam.z / 2) * 2; } const x0 = B[0] - 96, y0 = B[1] - 48, z0 = B[2] - 96; u.uCaveB.value.set(x0, y0, z0, 1); for (let k = 0; k < M; k++) D.fill(0, k * M * M + HY * M, (k + 1) * M * M); this.pour(c, x0, y0, z0, 4, HY, D); }
    if (!this.tex) { const t = this.tex = new T.Data3DTexture(D, M, M, M); t.format = T.RedFormat; t.type = T.UnsignedByteType; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; u.tCave.value = t; } this.tex.needsUpdate = true;
  }
  pour(c, x0, y0, z0, s, up, D) { // s: сколько узлов пещеры в шаге карты
    const X0 = x0 / STEP, Y0 = y0 / STEP, Z0 = z0 / STEP; for (const [K, d] of c.chunks) { const [cx, cy, cz] = place(K), a = cx * 16 - X0, b = cy * 16 - Y0, e = cz * 16 - Z0; if (a <= -16 || b <= -16 || e <= -16 || a >= M * s || b >= HY * s || e >= M * s) continue;
      for (let k = 0; k < 16; k++) { const w = e + k; if (w < 0 || w >= M * s) continue; for (let j = 0; j < 16; j++) { const v = b + j; if (v < 0 || v >= HY * s) continue; const row = ((w / s | 0) * M + up + (v / s | 0)) * M, from = (k << 8) | (j << 4); for (let i = 0; i < 16; i++) { const h = a + i; if (h < 0 || h >= M * s) continue; const t = row + (h / s | 0), q = d[from | i]; if (q > D[t]) D[t] = q; } } } }
  }
  update(c, cam, dt, o) { // o: { under, dark, hand, sub, guide, night }
    const u = this.view.u, V = this.view; if (c !== this.cave) { this.clear(); this.cave = c; } if (!c || c.empty) { this.mouths = []; u.uCaveA.value.w = 0; u.uGloom.value.set(0, 0, 0, 0); this.hand.visible = this.fires.visible = false; return; }
    // При быстром переносе старая очередь относится к другому участку мира.
    const jump=Math.hypot(cam.x-this.center[0],cam.z-this.center[2])>18;
    if(jump)this.scanT=0;
    this.map(c, cam); const near = (K) => { const p = place(K); return Math.max(Math.abs(p[0] * SPAN + 4 - cam.x), Math.abs(p[2] * SPAN + 4 - cam.z)); };
    // Где ход выходит наружу: там плитки земли рисует шейдер с дырами
    if (o.ground && (c.rev !== this.mouthRev || Math.hypot(cam.x - this.mx, cam.z - this.mz) > 10 || (this.mouthT = (this.mouthT || 0) + dt) > 3)) { this.mouthRev = c.rev; this.mx = cam.x; this.mz = cam.z; this.mouthT = 0; const B = new Map(); for (const L of c.cols.values()) { const s = L[L.length - 1]; if (Math.abs(s.x - cam.x) > 116 || Math.abs(s.z - cam.z) > 116 || s.c < o.ground(s.x, s.z) - 0.8) continue; const k = (s.i >> 3) * 4096 + (s.k >> 3), b = B.get(k); if (b) { b[0] = Math.min(b[0], s.i); b[1] = Math.min(b[1], s.k); b[2] = Math.max(b[2], s.i + 1); b[3] = Math.max(b[3], s.k + 1); } else B.set(k, [s.i, s.k, s.i + 1, s.k + 1]); } this.mouths = [...B.values()]; }
    // куски стен строим понемногу: сперва изменённые, затем ближние
    if (c.dirty.size) { const L = []; for (const K of c.dirty) if (this.parts.has(K) || c.chunks.has(K) && near(K) < 40) L.push(K); c.dirty.clear(); if (L.length < 60) L.forEach((K) => this.build(K)); else { this.scanT=0; for(const K of L) if(this.parts.has(K)) this.build(K); } }
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.4; for (const [K, m] of this.parts) if (near(K) > FAR + 16) { V.scene.remove(m); m.geometry.dispose(); this.parts.delete(K); } this.queue = [...c.chunks.keys()].filter((K) => !this.parts.has(K) && !this.none?.has(K + c.rev * 1e12) && near(K) < FAR).sort((a, b) => near(b) - near(a)); }
    for (const t0 = performance.now(), hurry = this.queue.length && near(this.queue[this.queue.length - 1]) < 45 ? 14 : 4; this.queue.length && (performance.now()-t0<hurry || (jump || o.under) && near(this.queue.at(-1))<22);) { const K = this.queue.pop(); this.build(K); if (!this.parts.has(K)) (this.none ||= new Set()).size > 9000 ? this.none.clear() : this.none.add(K + c.rev * 1e12); }
    const lit = `${c.builtRev}|${c.propRev}|${c.bx},${c.bz}|${c.lit || 0}`; if (lit !== this.lit) { this.lit = lit; this.relight = [...this.parts.keys()].filter((K) => near(K) < 90); this.thing = ''; } for (let n = 6; n > 0 && this.relight.length; n--) { const m = this.parts.get(this.relight.pop()); if (m) this.shine(m); }
    const see = o.under ? 1e9 : 48; /* сверху дальние ходы закрыты землёй */ for (const m of this.parts.values()) m.visible = Math.max(Math.abs(m.at[0] * SPAN + 4 - cam.x), Math.abs(m.at[2] * SPAN + 4 - cam.z)) < see && V.frustum.intersectsBox(V.box.set(V.tmp.set(m.at[0] * SPAN - 0.5, m.at[1] * SPAN - 0.5, m.at[2] * SPAN - 0.5), (this.t2 ||= new T.Vector3()).set(m.at[0] * SPAN + 8.5, m.at[1] * SPAN + 8.5, m.at[2] * SPAN + 8.5)));
    // крепь, лестницы, факелы и каменные сосульки
    const thing = `${c.propRev}|${c.fangs.length}|${Math.round(cam.x / 12)},${Math.round(cam.z / 12)}|${lit}`; if (thing !== this.thing) { this.thing = thing; const b = box(); for (const p of c.props) if (Math.hypot(p.x - cam.x, p.z - cam.z) < 70) thingOf(b, p); formations(b,c,cam); this.put(this.props, b.done((x, y, z) => this.lightOf(c, x, y, z))); }
    const gk = o.guide ? JSON.stringify(o.guide) : ''; if (gk !== this.gk) { this.gk = gk; const b = box(); if (o.guide) thingOf(b, o.guide, o.guide.bad ? [1.6, 0.12, 0.08] : [0.25, 1.5, 0.35]); this.put(this.guide, b.done(() => [0.6, 1])); }
    // огни
    const K_ = 1.55 / Math.max(V.exp, 0.05), t = u.uClock.value, fl = (s) => 0.90 + 0.07 * Math.sin(t * 11 + s) + 0.05 * Math.sin(t * 23.7 + s * 3), L = c.props.filter((p) => p.kind === 'torch' && !c.doused(p) && Math.hypot(p.x - cam.x, p.z - cam.z, p.y - cam.y) < 60).sort((a, b) => Math.hypot(a.x - cam.x, a.z - cam.z) - Math.hypot(b.x - cam.x, b.z - cam.z)).slice(0, TORCHES); L.forEach((p, i) => { u.uTorch.value[i].set(p.x, p.y + 0.42, p.z, fl(p.x + p.z)); this.fa.setXYZW(i, p.x, p.y + 0.36, p.z, 0.36); }); u.uTorchN.value = L.length; u.uTorchC.value.set(1, 0.68, 0.43).multiplyScalar(K_ * 3.0);
    this.bright = !o.under ? 0 : (jump || o.snap) ? o.hand : (this.bright || 0) + (o.hand - (this.bright || 0)) * Math.min(1, dt * 5); this.gloom = o.snap ? o.dark : (this.gloom || 0) + (o.dark - (this.gloom || 0)) * Math.min(1, dt * 5); const on = this.bright > 0.02; const q = V.cam.quaternion, tall = clamp01(V.cam.aspect * 0.85, 0.5, 1), h = this.hand.position.set(-0.30 * Math.min(1, V.cam.aspect * 0.9), -0.27, -0.62).applyQuaternion(q).add(V.cam.position); this.hand.quaternion.copy(q); this.hand.scale.setScalar(tall); this.hand.visible = on; u.uHand.value.set(h.x, h.y + 0.22, h.z); u.uGloom.value.set(this.gloom, on ? this.bright * fl(1) : 0, 0, o.under ? 1 : 0);
    let n = L.length; if (on) { const f = V.tmp.set(0, 0.10 * tall, 0).applyQuaternion(q).add(h); this.fa.setXYZW(n++, f.x, f.y, f.z, 0.17 * tall * this.bright); } this.fires.geometry.instanceCount = n; this.fires.visible = n > 0; this.fa.needsUpdate = true;
    if (c.wetRev !== this.wetRev || c !== this.wetCave) { this.wetRev = c.wetRev; this.wetCave = c; this.pools(c, cam); }
  }
  put(m, g) { m.geometry.dispose(); m.geometry = g; m.visible = g.attributes.position.count > 0; }
  pools(c, cam) { // поверхность воды: углы общие у соседних столбиков, у стены вода заходит в породу на полметра
    const P = [], A = [], S = c.spans, far = (s) => Math.abs(s.x - cam.x) > 60 || Math.abs(s.z - cam.z) > 60, side = (s, a, b) => { const y = c.level(s); let t = null; for (const q of c.cols.get((s.i + a + 4096) * 8192 + s.k + b + 4096) || []) if (q.w > 0.02 && Math.abs(c.level(q) - y) < 0.7) t = q; return t; };
    for (const s of S) { if (!(s.w > 0.02) || far(s)) continue; const y = c.level(s); if (y > s.c - 0.01 && !s.open) continue; const n = []; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) n.push(a || b ? side(s, a, b) : s); const at = (a, b) => { let v = 0, m = 0; for (const q of [s, n[(a + 1) * 3 + 1], n[3 + b + 1], n[(a + 1) * 3 + b + 1]]) if (q) { v += c.level(q); m++; } return v / m; }, x0 = s.i - (n[1] ? 0 : 0.5), x1 = s.i + 1 + (n[7] ? 0 : 0.5), z0 = s.k - (n[3] ? 0 : 0.5), z1 = s.k + 1 + (n[5] ? 0 : 0.5), a = [x0, at(-1, -1), z0], b = [x1, at(1, -1), z0], d = [x1, at(1, 1), z1], e = [x0, at(-1, 1), z1], l = [s.sky * (s.open ? c.shaft(s, y) : 1), s.glow, clamp3(s.vx), clamp3(s.vz)]; for (const p of [a, e, d, a, d, b]) { P.push(...p); A.push(...l); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aL', new T.BufferAttribute(new Float32Array(A), 4)); this.put(this.water, g);
  }
}
const clamp01 = (v, a, b) => Math.min(b, Math.max(a, v));
const clamp3 = (v) => Math.min(4, Math.max(-4, v || 0));
const place = (K) => [Math.floor(K / 65536) - 512, K % 64 - 16, Math.floor(K / 64) % 1024 - 512];
function thingOf(b, p, tint) {
  const w = tint || WOOD, d = tint || DARK; if (p.kind === 'post') { b.post(p.x, p.y0 - 0.1, p.z, p.x, p.y1 - 0.1, p.z, 0.11, w); const a = p.yaw || 0, c = Math.cos(a) * 0.75, s = Math.sin(a) * 0.75; b.post(p.x - c, p.y1 - 0.1, p.z - s, p.x + c, p.y1 - 0.1, p.z + s, 0.10, d); }
  else if (p.kind === 'ladder') { const c = Math.cos(p.yaw) * 0.23, s = Math.sin(p.yaw) * 0.23; for (const k of [-1, 1]) b.post(p.x + c * k, p.y0, p.z + s * k, p.x + c * k, p.y1, p.z + s * k, 0.035, w); for (let y = p.y0 + 0.25; y < p.y1; y += 0.33) b.post(p.x - c, y, p.z - s, p.x + c, y, p.z + s, 0.024, d); }
  else if (p.kind === 'torch') { b.post(p.x - (p.nx || 0) * 0.16, p.y - 0.12, p.z - (p.nz || 0) * 0.16, p.x, p.y + 0.28, p.z, 0.030, w); b.post(p.x, p.y + 0.24, p.z, p.x, p.y + 0.38, p.z, 0.045, tint || TIP); }
}
// Простые тела для крепи: брус вдоль отрезка и конус
// Ищем переход от воздуха к камню, включая старые сохранения и подкопы.
export function anchor(c,x,y,z,sign){
  let inside=y+sign*.68;
  if(c.sd(x,inside,z)<=0)return null;
  for(let i=0;i<11;i++){
    let outside=inside-sign*.13;
    if(c.sd(x,outside,z)<=0){
      for(let j=0;j<5;j++){
        const mid=(inside+outside)/2;
        if(c.sd(x,mid,z)>0)inside=mid;else outside=mid;
      }
      return outside;
    }
    inside=outside;
  }
  return null;
}
function formations(b,c,cam){
  let budget=300;
  const salt=(x,z)=>{const u=Math.sin(x*63.13+z*31.71)*43758.5453;return u-Math.floor(u);};
  const around=(p)=>Math.hypot(p.x-cam.x,p.z-cam.z,p.y-cam.y);
  for(const q of c.fangs.filter(p=>around(p)<42).sort((a,d)=>around(a)-around(d))){
    const sign=q.up?1:-1, y=anchor(c,q.x,q.y,q.z,sign);
    if(y==null || c.sd(q.x,y+sign*q.l,q.z)<.05)continue;
    const seed=salt(q.x,q.z),near=around(q)<17;
    const tint=seed<.37?[.54,.48,.37]:seed<.74?[.32,.31,.29]:[.41,.29,.18];
    b.cone(q.x,y,q.z,q.r,sign*q.l,tint);
    if(!near)continue;
    for(let i=0;i<3 && budget>0;i++){
      const t=seed*6.28+i*2.4,r=q.r*(1.3+i*.48);
      const x=q.x+Math.cos(t)*r,z=q.z+Math.sin(t)*r,h=anchor(c,x,y,z,sign);
      if(h==null)continue;
      const len=q.l*(.22+.5*salt(x,z));
      if(c.sd(x,h+sign*len,z)<.04)continue;
      b.cone(x,h,z,q.r*(.39+.12*i),sign*len,tint);budget--;
    }
  }
  // Низкие обломки вдоль краёв залов, без перекрытия узких проходов.
  for(const s of c.spans){
    if(budget<=0)break;
    if(s.open||s.c-s.f<2.55||Math.hypot(s.x-cam.x,s.z-cam.z,s.f-cam.y)>16)continue;
    const u=salt(s.x,s.z);
    if(u>.47 || c.sd(s.x,s.f+.85,s.z)>.82 && u>.12)continue;
    for(let i=0;i<3 && budget>0;i++){
      const x=s.x+.38*Math.cos(u*50+i*2),z=s.z+.38*Math.sin(u*50+i*2);
      const y=anchor(c,x,s.f,z,1);
      if(y==null)continue;
      const r=(.14+.22*salt(x,z))/(1+i*.68);
      b.cone(x,y,z,r,r*.61,[.19+u*.19,.18+u*.12,.16+u*.09],true);
      budget--;
    }
  }
}
function box() {
  const P = [], N = [], C = [], tri = (a, b, c, n, k) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { N.push(...n[i % n.length]); C.push(...k); } };
  return {
    post(x0, y0, z0, x1, y1, z1, r, k) { const d = [x1 - x0, y1 - y0, z1 - z0], l = Math.hypot(...d) || 1, t = d.map((v) => v / l), u = Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0], X = (p, q) => { const o = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], m = Math.hypot(...o) || 1; return o.map((v) => v / m); }, e = X(t, u), f = X(t, e), n = 7, at = (o, i) => { const a = i / n * 6.28319, m = e.map((v, j) => v * Math.cos(a) + f[j] * Math.sin(a)); return [o.map((v, j) => v + m[j] * r), m]; }, A = [x0, y0, z0], B = [x1, y1, z1];
      for (let i = 0; i < n; i++) { const [a, na] = at(A, i), [b, nb] = at(A, i + 1), [c, nc] = at(B, i + 1), [d_, nd] = at(B, i); tri(a, b, c, [na, nb, nc], k); tri(a, c, d_, [na, nc, nd], k); tri(B, d_, c, [t], k); tri(A, b, a, [t.map((v) => -v)], k); } },
    cone(x,y,z,r,h,tint=STONE,rubble=false){
      const n=7,seed=Math.sin(x*91.7+z*47.3),sign=Math.sign(h);
      const top=[x+.10*h*seed,y+h,z+.08*h*Math.cos(x*31)];
      const rings=rubble ? [[.94,0],[1,.42],[.62,.79]] : [[1.64,0],[.86,.25],[.40,.63],[.18,.86]];
      const angle=i=>i/n*2*Math.PI+seed;
      const ring=(i,[m,t])=>{
        const a=angle(i),w=r*m*(.89+.19*Math.sin(a*2+seed*5)+.12*Math.cos(a*3+t*5));
        return [x+(top[0]-x)*t+Math.cos(a)*w,y-sign*(rubble ? .065 : .22)*(1-t)+h*t,z+(top[2]-z)*t+Math.sin(a)*w];
      };
      const normal=i=>[Math.cos(angle(i)),sign*(rubble ? .87 : .25),Math.sin(angle(i))];
      // У растущих вверх и вниз натёков противоположный обход граней.
      const face=(a,b,c,A,B,C)=>h>0?tri(a,c,b,[A,C,B],tint):tri(a,b,c,[A,B,C],tint);
      for(let i=0;i<n;i++){
        const u=normal(i),v=normal(i+1);
        for(let j=1;j<rings.length;j++){
          const a=ring(i,rings[j-1]),b=ring(i+1,rings[j-1]),c=ring(i+1,rings[j]),d=ring(i,rings[j]);
          face(a,b,c,u,v,v);face(a,c,d,u,v,u);
        }
        face(ring(i,rings.at(-1)),ring(i+1,rings.at(-1)),top,u,v,[0,sign,0]);
      }
    },
    done(light) { const g = new T.BufferGeometry(), L = []; for (let i = 0; i < P.length; i += 3) L.push(...light(P[i], P[i + 1], P[i + 2])); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aL', L, 2]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(a), n)); return g; },
  };
}
