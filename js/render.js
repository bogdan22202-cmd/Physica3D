// Отрисовка: земля, вода, небо, деревья.
import * as T from '../lib/three.min.js';
import { WORLD, SEA_DEPTH } from './island.js';
import { WAVES } from './sim.js';

export const SUN = new T.Vector3(-0.52, 0.5, 0.42).normalize();
const W = WORLD.toFixed(1), HW = (WORLD / 2).toFixed(1);

const COMMON = `precision highp float; precision highp int; precision highp sampler2D;
uniform vec3 uCam,uSun; uniform float uClock,uRainy; uniform sampler2D tNoise,tWaves;
vec3 sunCol(){ return mix(vec3(1.,.90,.74)*3.1, vec3(.75,.8,.85)*.9, uRainy); }
vec3 skyBase(vec3 d){ float y=max(d.y,0.);
  vec3 c=mix(vec3(.62,.78,.92), vec3(.10,.27,.60), pow(y,.48)); float s=max(dot(d,uSun),0.);
  c+=vec3(1.,.72,.42)*(.22*pow(s,6.)+.5*pow(s,60.)); return mix(c, vec3(.42,.48,.53)*(.75+.25*y), uRainy*.85); }
vec3 sky(vec3 d){ vec3 c=skyBase(d); if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*.055+uClock*.0009;
    float n=textureLod(tNoise,p,0.).r*.6+textureLod(tNoise,p*2.7+.3,0.).r*.28+textureLod(tNoise,p*7.1,0.).g*.12;
    float k=smoothstep(mix(.52,.30,uRainy),mix(.74,.62,uRainy),n)*smoothstep(.015,.16,d.y);
    float lit=1.-smoothstep(.55,.9,n)*.35; c=mix(c, mix(vec3(1.02,1.,.97),vec3(.5,.54,.58),uRainy)*lit+.25*pow(max(dot(d,uSun),0.),8.), k*.85); } return c; }
vec3 fog(vec3 c, vec3 p){ vec3 v=p-uCam; float t=length(v); vec3 d=v/t; d.y=max(d.y,.0);
  return mix(c, skyBase(normalize(d+vec3(0,.02,0))), 1.-exp(-pow(t*mix(.00030,.0011,uRainy),1.35))); }
vec3 tone(vec3 x){ x*=.60; x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14); return pow(clamp(x,0.,1.),vec3(1./2.2)); }
`;

const GRID_V = (water) => `precision highp float; precision highp int; precision highp sampler2D;
in vec3 position; in vec2 aOff; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH; uniform int N; uniform float L;
out vec3 vP; out float vD;
void main(){ ivec2 c=min(ivec2(position.xz+aOff+.5),ivec2(N-1)); vec4 h=texelFetch(tH,c,0);
  vP=vec3((float(c.x)+.5)*L-${HW}, ${water ? 'h.x' : 'h.y'}, (float(c.y)+.5)*L-${HW}); vD=h.x-h.y;
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

const LAND_F = `${COMMON}
in vec3 vP; in float vD; out vec4 o; uniform sampler2D s0,s1,s2,tLight,tTrees,tP1; uniform float uR; uniform int uTool;
void main(){ vec2 uv=vP.xz/${W}+.5; vec4 a=texture(s0,uv), b=texture(s1,uv), g=texture(s2,uv), li=texture(tLight,uv);
  float dist=length(vP-uCam);
  vec4 n1=texture(tNoise,vP.xz*.021); vec2 q2=mat2(.8,.6,-.6,.8)*vP.xz*.13, q3=mat2(.42,-.91,.91,.42)*vP.xz*.57; vec4 n2=texture(tNoise,q2), n3=texture(tNoise,q3);
  float slope=length(a.xy), det=1.-smoothstep(60.,260.,dist);
  // камень с полосами слоёв
  vec4 ns=texture(tNoise,vec2(vP.x+vP.z,vP.y*1.6)*.05);
  float lay=.5+.5*sin(vP.y*2.3+n1.r*3.+ns.g*2.);
  vec3 rock=mix(vec3(.21,.20,.19),vec3(.42,.385,.335),clamp(lay*.14+ns.r*.5+n2.g*.36,0.,1.))*(.72+.5*n3.g);
  vec3 dirt=mix(vec3(.23,.145,.085),vec3(.40,.27,.165),n2.r)*(.78+.42*n3.r);
  vec3 sand=mix(vec3(.56,.45,.29),vec3(.70,.59,.40),n2.g)*(.88+.22*n3.r);
  vec3 grass=mix(vec3(.075,.155,.035),vec3(.25,.30,.075),n1.g*.55+n2.r*.45)*(.7+.55*n3.g);
  float soilA=texture(s1,uv).x; // высота
  float fsand=smoothstep(3.6,1.4,soilA+n1.r*2.-1.);
  if(dist<45.){ float hf=texture(tNoise,q3*5.3).g*.6+texture(tNoise,q3.yx*13.).g*.4, k=(1.-smoothstep(12.,45.,dist)); hf=mix(1.,.62+hf*.76,k); grass*=hf*hf; dirt*=hf; sand*=mix(1.,hf,.35); rock*=hf; }
  vec3 c=mix(dirt,sand,fsand);
  float rk=smoothstep(.62,.95,slope+(n2.r-.5)*.35);
  rk=max(rk, smoothstep(.35,.05,uSoil(uv))*.9);
  c=mix(c,rock,rk);
  float vg=smoothstep(.25,.65,g.z+(n2.g-.5)*.5)*(1.-smoothstep(.75,1.05,slope+(n2.r-.5)*.3));
  c=mix(c,grass,vg);
  float wet=b.w*(1.-vg*.6); c*=mix(vec3(1.),vec3(.52,.50,.48),wet);
  // нормаль с мелким рельефом
  float bump=(det*(.55+.6*rk))*(1.-.5*fsand); vec2 e=vec2(.0035,0.);
  vec2 bn=vec2(texture(tNoise,q2+e.xy).r-n2.r, texture(tNoise,q2+e.yx).r-n2.r)*6.
        +vec2(texture(tNoise,q3+e.xy).g-n3.g, texture(tNoise,q3+e.yx).g-n3.g)*3.;
  vec3 n=normalize(vec3(-a.x-bn.x*bump,1.,-a.y-bn.y*bump));
  vec2 tu=uv; float tsh=texture(tTrees,tu).r*smoothstep(.1,.5,g.z);
  float sh=li.x*(1.-.62*tsh), nl=max(dot(n,uSun),0.);
  float d=max(vD,0.);
  vec3 sunL=sunCol()*nl*sh, amb=mix(vec3(.30,.25,.19),vec3(.42,.56,.78),n.y*.5+.5)*li.y*.95;
  if(d>.0){ // каустика и поглощение света водой
    vec2 q=vP.xz*.16; float t=uClock*.05; float ca=texture(tWaves,q+t).b*texture(tWaves,q*1.31-t*.9+.4).b;
    float turb=clamp(g.w*22.,0.,1.);
    sunL*=mix(1., .55+ca*3.2, smoothstep(.05,.6,d)*exp(-d*.16)*(1.-turb)*(1.-uRainy));
    vec3 V=normalize(uCam-vP); float path=d*(1.+1./max(V.y,.3));
    vec3 k=mix(vec3(.30,.075,.055),vec3(.7,.9,1.5),turb); vec3 T_=exp(-k*path); sunL*=T_; amb*=T_; }
  c=c*(sunL+amb);
  c+=sunCol()*sh*wet*(1.-vg)*.10*pow(max(dot(n,normalize(uSun+normalize(uCam-vP))),0.),40.)*step(d,.05);
  vec4 P=texelFetch(tP1,ivec2(0),0);
  if(uTool>0&&P.w>.5){ float r=length(vP.xz-P.xz), w=max(.12,dist*.0035); float ring=smoothstep(w,0.,abs(r-uR))+.10*step(r,uR);
    c=mix(c, uTool==1?vec3(1.6,.75,.25):uTool==2?vec3(.55,1.5,.5):vec3(.4,1.1,1.9), clamp(ring,0.,1.)*.75); }
  o=vec4(tone(fog(c,vP)),1.); }`.replace('void main(){', 'uniform sampler2D tH; uniform int N; float uSoil(vec2 uv){ vec2 q=uv*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); ivec2 m=ivec2(N-1),X=ivec2(1,0),Y=ivec2(0,1); return mix(mix(texelFetch(tH,clamp(i,ivec2(0),m),0).w,texelFetch(tH,clamp(i+X,ivec2(0),m),0).w,f.x),mix(texelFetch(tH,clamp(i+Y,ivec2(0),m),0).w,texelFetch(tH,clamp(i+X+Y,ivec2(0),m),0).w,f.x),f.y); }\nvoid main(){');

const waterF = (far, refl) => `${COMMON}
in vec3 vP; in float vD; out vec4 o; uniform sampler2D s0,s1,s2,tLight;
${far ? WAVES : ''}
vec3 rip(vec2 p, float lod){ return texture(tWaves,p,lod).rgb*2.-1.; }
void main(){ float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist;
  ${far ? `
  float d=${SEA_DEPTH.toFixed(1)}, fo=0., se=0., li=1.; vec2 vel=vec2(.3,.2);
  float ff=1.-smoothstep(500.,1500.,length(vP.xz)); vec2 e=vec2(1.,0.);
  vec2 sl=vec2(seaEta(vP.xz+e)-seaEta(vP.xz-e), seaEta(vP.xz+e.yx)-seaEta(vP.xz-e.yx))*.5*ff;` : `
  if(vD<.004) discard;
  vec2 uv=vP.xz/${W}+.5; vec4 a=texture(s0,uv), b=texture(s1,uv), g=texture(s2,uv);
  float d=vD, fo=b.z, se=g.w, li=texture(tLight,uv).x; vec2 vel=g.xy, sl=clamp(a.zw,-1.6,1.6)*smoothstep(0.,.12,d);`}
  // рябь плывёт по течению: две фазы, чтобы узор не растягивался
  float T_=2.2, p1=fract(uClock/T_), p2=fract(uClock/T_+.5), w=abs(p1*2.-1.);
  vec2 q=vP.xz, f1=vel*(p1-.5)*T_, f2=vel*(p2-.5)*T_; float sp=length(vel);
  vec3 r1=mix(rip((q-f1)*.11,0.),rip((q-f2)*.11+.37,0.),w), r2=mix(rip((q-f1)*.37+uClock*.02,0.),rip((q-f2)*.37+.71+uClock*.02,0.),w);
  vec3 r3=rip(q*.023+vec2(uClock*.011,uClock*.007),0.);
  float sea=smoothstep(1.5,5.,d);
  float amp=mix(.07+.13*smoothstep(.3,4.,sp),.15,sea)*(1.-.75*smoothstep(80.,900.,dist))*(1.+uRainy*.4);
  vec2 rn=(r1.xy*.9+r2.xy*.6)*amp + r3.xy*.07*sea;
  vec3 n=normalize(vec3(-sl.x-rn.x,1.,-sl.y-rn.y)); float nv=max(dot(n,V),.0);
  if(nv<.02){ n=normalize(n+V*(.03-nv)); nv=.03; }
  float F=.02+.98*pow(1.-nv,5.); F=mix(F,F+.10,smoothstep(.8,2.5,vP.y)); F*=smoothstep(.0,.10,d)*.95;
  vec3 R=reflect(-V,n); R.y=abs(R.y); vec3 rc=sky(R);
  ${!far && refl ? `{ float t=2.; for(int i=0;i<${refl};i++){ vec3 p=vP+R*t; vec2 u=p.xz/${W}+.5; if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1)))) break;
      float h=textureLod(s1,u,0.).x; if(p.y<h&&h>.3){ vec3 gn=normalize(vec3(-textureLod(s0,u,0.).x,1.,-textureLod(s0,u,0.).y)); float vg=textureLod(s2,u,0.).z;
        vec3 gc=mix(vec3(.30,.27,.22),vec3(.13,.21,.06),vg)*(sunCol()*max(dot(gn,uSun),0.)*textureLod(tLight,u,0.).x+vec3(.35,.45,.6)); rc=fog(gc,p); break; }
      t=t*1.22+.8; } }` : ''}
  float turb=clamp(se*14.-.08,0.,1.)*.85;
  vec3 amb=mix(vec3(.42,.56,.78),vec3(.4,.45,.5),uRainy);
  vec3 L_=sunCol()*(.35+.65*li)*max(uSun.y,0.)+amb*.6;
  vec3 deep=vec3(.006,.060,.095)*1.25, shal=vec3(.02,.21,.22), mud=vec3(.30,.20,.11);
  float path=d/max(nv,.25)${far ? '+60.' : `+60.*smoothstep(330.,378.,max(abs(vP.x),abs(vP.z)))`};
  vec3 sc=mix(mix(shal,deep,1.-exp(-d*.17)),mud,turb)*L_;
  // просвет солнца сквозь гребни
  sc+=vec3(.02,.20,.17)*sunCol()*.35*pow(max(dot(-V,uSun)*.5+.5,0.),3.)*smoothstep(.05,.5,length(sl))*(1.-turb);
  float op=1.-exp(-path*mix(mix(.17,.62,smoothstep(.8,2.5,vP.y)),2.6,turb));
  vec3 H_=normalize(V+uSun); float gl=pow(max(dot(n,H_),0.),mix(900.,260.,smoothstep(50.,800.,dist)));
  vec3 spec=sunCol()*gl*7.*li*(1.-uRainy)*smoothstep(.02,.3,d);
  // пена
  vec2 fq=vP.xz; float ft=mix(texture(tNoise,(fq-f1)*.23).g,texture(tNoise,(fq-f2)*.23+.4).g,w)*.6+mix(texture(tNoise,(fq-f1)*.9).r,texture(tNoise,(fq-f2)*.9+.2).r,w)*.4;
  float fm=smoothstep(1.02-fo*.60,1.30-fo*.48,ft+.32)*smoothstep(0.,.35,fo);
  ${far ? '' : `float edge=smoothstep(.22,.03,d)*smoothstep(1.2,.6,vP.y)*smoothstep(.35,.7,ft+.18); fm=max(fm,edge*.7);`}
  float cr=smoothstep(.34,.62,ft*.9+length(sl)*1.6-.25)*sea*smoothstep(.10,.30,length(sl)); fm=max(fm,cr*.65);
  vec3 fc=mix(vec3(.93),vec3(.70,.60,.48),turb*.7)*(sunCol()*.36*(.4+.6*li)+amb*.55);
  fm=clamp(fm,0.,1.)*smoothstep(0.,.05,d);
  float al=clamp(F+(1.-F)*op,0.,1.); al=max(al,fm); al=clamp(al+gl,0.,1.);
  vec3 c=mix((sc*op*(1.-F)+rc*F)/max(F+(1.-F)*op,.001),fc,fm)+spec;
  c=tone(fog(c,vP)); ${far ? 'al=1.;' : ''} al*=smoothstep(.004,.05,d); o=vec4(c*al,al); }`;

const FAR_V = `precision highp float; in vec3 position; uniform mat4 viewMatrix,projectionMatrix; out vec3 vP; out float vD; ${WAVES}
void main(){ vP=position; float f=1.-smoothstep(500.,1500.,length(position.xz)); vP.y+=seaEta(position.xz)*f; vD=16.; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

const SKY_V = `in vec3 position; uniform mat4 viewMatrix,projectionMatrix; out vec3 vD_; void main(){ vD_=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`;
const SKY_F = `${COMMON} in vec3 vD_; out vec4 o; void main(){ vec3 d=normalize(vD_); vec3 c=sky(vec3(d.x,max(d.y,0.),d.z)); c+=sunCol()*(1.-uRainy)*smoothstep(.99955,.9998,dot(d,uSun))*6.; o=vec4(tone(c),1.); }`;

const TREE_V = `precision highp float; precision highp int; precision highp sampler2D;
in vec3 position,normal,color; in vec3 aE; in vec4 aT; in float aB; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH; uniform float uClock,L; uniform int N;
out vec3 vP,vN,vC,vE;
void main(){ ivec2 c=ivec2((aT.xy/${W}+.5)*float(N)); vec4 h=texelFetch(tH,c,0);
  float lost=aB-h.y, lean=smoothstep(.7,2.,abs(lost)); lean=max(lean,smoothstep(1.6,3.2,h.z));
  float gone=1.-smoothstep(3.2,4.4,max(abs(lost),h.z));
  float s=sin(aT.w),k=cos(aT.w); vec3 p=position*aT.z*gone, n=normal; p.xz*=.85+.3*fract(aT.w*3.7);
  float gust=.7+.6*sin(uClock*.35+aT.x*.03+aT.y*.02);
  p.xz+=vec2(sin(uClock*1.3+aT.x),cos(uClock*1.1+aT.y))*.0021*p.y*p.y*gust;
  p.y+=aE.x*sin(uClock*2.3+position.x*2.+position.z*3.+aT.x)*.07*gust;
  float a=lean*1.45, sa=sin(a), ca=cos(a); p.xy=vec2(p.x*ca+p.y*sa,p.y*ca-p.x*sa); n.xy=vec2(n.x*ca+n.y*sa,n.y*ca-n.x*sa);
  p.xz=vec2(p.x*k+p.z*s,p.z*k-p.x*s); n.xz=vec2(n.x*k+n.z*s,n.z*k-n.x*s);
  vP=p+vec3(aT.x,h.y-.15,aT.y); vN=n; vE=aE; vC=color*(.75+.45*fract(aT.w*7.3))*mix(vec3(1.),vec3(1.12,1.,.75),fract(aT.w*5.1)); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
// vE: x — близость к краю кроны или листа, y — координата вдоль, z — вид (0 ствол, 1 хвоя, 2 пальмовый лист)
const TREE_F = `${COMMON} in vec3 vP,vN,vC,vE; out vec4 o; uniform sampler2D tLight;
void main(){ float dist=length(vP-uCam); vec3 n=normalize(vN); vec3 al=vC; float ao=1.;
  if(vE.z>1.5){ float f=abs(fract(vE.y*15.-vE.x*1.6)-.5)*2.; if(dist<150.&&vE.x>.12&&f>1.15-vE.x*.55) discard; al*=.75+.5*(1.-vE.x)*.6+.2*f; }
  else if(vE.z>.5){ float q=texture(tNoise,vec2(vE.y*1.7,vE.x*.55)+vP.y*.013).g; if(dist<220.&&vE.x>.62&&q<(vE.x-.62)*1.9) discard;
    al*=.62+.75*q; ao=.45+.55*vE.x; n=normalize(n+vec3(q-.5,0.,.5-q)*.7); }
  else al*=.7+.6*texture(tNoise,vec2(vE.y*2.,vP.y*.6)).g;
  if(vE.z>1.5) n=normalize(n+vec3(0.,.35,0.));
  float li=texture(tLight,vP.xz/${W}+.5).x; float nl=max(dot(n,uSun)*.75+.25,0.);
  float back=pow(max(dot(normalize(vP-uCam),uSun),0.),4.)*.5*step(.5,vE.z);
  vec3 c=al*(sunCol()*(nl+back)*li+mix(vec3(.26,.24,.18),vec3(.42,.56,.78),n.y*.5+.5)*.8)*ao; o=vec4(tone(fog(c,vP)),1.); }`;

// Трава под ногами: пучки едут вместе с камерой, но каждый привязан к своему месту на земле
const GRASS = 46;
const GRASS_V = `precision highp float; precision highp int; precision highp sampler2D;
in vec3 position; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH,s0,s2,tNoise; uniform vec3 uCam; uniform float uClock; uniform int N;
out vec3 vP,vN; out float vT,vR;
void main(){ const float S=${GRASS.toFixed(1)}; vec2 p=aG.xy*S; p+=S*floor((uCam.xz-p)/S+.5); vec2 cell=floor(p/S-aG.xy+.5);
  float rnd=fract(aG.z+fract(sin(dot(cell,vec2(12.98,78.23)))*437.5)); vec2 uv=p/${W}+.5, q=uv*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i);
  vec4 h=mix(mix(texelFetch(tH,i,0),texelFetch(tH,i+ivec2(1,0),0),f.x),mix(texelFetch(tH,i+ivec2(0,1),0),texelFetch(tH,i+ivec2(1,1),0),f.x),f.y);
  vec2 g=textureLod(s0,uv,0.).xy; float veg=textureLod(s2,uv,0.).z, d=distance(vec3(p.x,h.y,p.y),uCam);
  float k=smoothstep(.45,.8,veg+(rnd-.5)*.3)*(1.-smoothstep(.55,.85,length(g)))*(1.-smoothstep(S*.26,S*.48,d))*step(h.z,.05);
  float cl=textureLod(tNoise,p*.045,0.).g; float H_=(.16+.40*rnd*cl+.12*cl)*k, a=aG.w*6.283, s=sin(a), c=cos(a);
  vec3 v=vec3(position.x*c+position.z*s,position.y,position.z*c-position.x*s); float t=position.y; v.xz*=.6+.6*rnd; v*=vec3(H_/.35,H_,H_/.35);
  float w=sin(uClock*1.9+p.x*.35+p.y*.22)+.5*sin(uClock*3.7+p.x*1.1); v.xz+=vec2(.8,.5)*w*.12*t*t*H_;
  vP=vec3(p.x,h.y-.02,p.y)+v; vN=normalize(vec3(-g.x,1.,-g.y)); vT=t; vR=rnd; gl_Position=k<.02?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const GRASS_F = `${COMMON} in vec3 vP,vN; in float vT,vR; out vec4 o; uniform sampler2D tLight,tTrees;
void main(){ vec4 n1=texture(tNoise,vP.xz*.021), n2=texture(tNoise,mat2(.8,.6,-.6,.8)*vP.xz*.13); vec2 uv=vP.xz/${W}+.5; vec4 li=texture(tLight,uv);
  vec3 g=mix(vec3(.075,.155,.035),vec3(.25,.30,.075),n1.g*.55+n2.r*.45)*mix(.62,1.5,vT)*(.85+.35*vR); float sh=li.x*(1.-.62*texture(tTrees,uv).r);
  float back=pow(max(dot(normalize(vP-uCam),uSun),0.),3.)*.7*vT;
  vec3 c=g*(sunCol()*(max(dot(vN,uSun),0.)+back)*sh+vec3(.40,.53,.72)*li.y*.95); o=vec4(tone(fog(c,vP)),1.); }`;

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
  for (let q = 0; q < 46; q++) { const a = R() * 6.283, m = 2 + R() * R() * 20, kx = Math.round(Math.cos(a) * m), ky = Math.round(Math.sin(a) * m), ph = R() * 6.283, am = 1 / (1 + Math.hypot(kx, ky));
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) H[j * S + i] += am * Math.sin((kx * i + ky * j) * 6.28318 / S + ph); }
  let mx = 0; const gx = new Float32Array(S * S), gy = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * S + i; gx[k] = H[j * S + ((i + 1) & 255)] - H[j * S + ((i + 255) & 255)]; gy[k] = H[((j + 1) & 255) * S + i] - H[((j + 255) & 255) * S + i]; mx = Math.max(mx, Math.abs(gx[k]), Math.abs(gy[k])); }
  for (let k = 0; k < S * S; k++) { w[k * 4] = 127.5 + 127 * gx[k] / mx; w[k * 4 + 1] = 127.5 + 127 * gy[k] / mx; w[k * 4 + 2] = 255 * Math.pow(Math.max(0, 1 - Math.abs(H[k]) * 1.1), 3); w[k * 4 + 3] = 255; }
  return [n, w].map((d) => { const t = new T.DataTexture(d, S, S, T.RGBAFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; });
}

function treeGeo(palm, lite) {
  const P = [], Nn = [], C = [], E = [];
  const vert = (p, n, c, e) => { P.push(...p); Nn.push(...n); C.push(...c); E.push(...e); };
  const tube = (pts, rad, seg, col) => { for (let q = 0; q < pts.length - 1; q++) for (let i = 0; i < seg; i++) {
    const f = (k, j) => { const t = (j / seg) * 6.2832; vert([pts[k][0] + Math.cos(t) * rad[k], pts[k][1], pts[k][2] + Math.sin(t) * rad[k]], [Math.cos(t), 0, Math.sin(t)], col, [0, j / seg, 0]); };
    f(q, i); f(q + 1, i); f(q + 1, i + 1); f(q, i); f(q + 1, i + 1); f(q, i + 1); } };
  if (palm) {
    tube([[0, 0, 0], [0.12, 0.9, 0], [0.32, 2.4, 0], [0.8, 4.4, 0], [1.5, 6.25, 0]], [0.27, 0.19, 0.16, 0.14, 0.12], lite ? 5 : 7, [0.36, 0.28, 0.19]);
    const F = lite ? 11 : 15, S = lite ? 5 : 7;
    for (let i = 0; i < F; i++) {
      const a = (i / F) * 6.2832 * 2 + (i % 3) * 0.3, x = Math.cos(a), z = Math.sin(a), up = [1.15, 0.65, 0.1][i % 3], len = [2.5, 3.1, 2.9][i % 3], rows = [];
      for (let s = 0; s <= S; s++) { const t = s / S, r = len * t * (1 - 0.12 * t), y = 6.25 + up * Math.sin(t * 2) - 2.1 * t * t, w = 0.62 * Math.pow(Math.sin(Math.PI * (0.1 + 0.88 * t)), 0.7) * (1 - 0.35 * t);
        const m = [1.5 + x * r, y, z * r], dr = w * 0.5; rows.push([m, [m[0] - z * w, y - dr, m[2] + x * w], [m[0] + z * w, y - dr, m[2] - x * w], t]); }
      for (let s = 0; s < S; s++) for (const side of [1, 2]) { const A = rows[s], B = rows[s + 1], sg = side === 1 ? 1 : -1, n = [-z * 0.45 * sg, 0.85, x * 0.45 * sg];
        const v = (R, k) => vert(R[k], n, [0.075 + 0.07 * R[3], 0.185 + 0.05 * R[3], 0.035], [k ? 1 : 0, R[3], 2]); v(A, 0); v(B, 0); v(B, side); v(A, 0); v(B, side); v(A, side); }
    }
  } else {
    tube([[0, 0, 0], [0, 1, 0], [0, 7.6, 0]], [0.3, 0.2, 0.05], lite ? 5 : 7, [0.24, 0.165, 0.11]);
    const T_ = lite ? 6 : 9, sg = lite ? 9 : 12;
    for (let q = 0; q < T_; q++) { const f = q / (T_ - 1), y = 1.25 + 6.3 * Math.pow(f, 0.92), r = 2.15 * Math.pow(1 - f, 0.8) + 0.28, hh = 1.0 + 0.9 * (1 - f), dk = [0.035, 0.085, 0.035], lt = [0.085, 0.185, 0.06];
      for (let i = 0; i < sg; i++) { const pt = (k) => { const m = k % sg, a = (m / sg) * 6.2832 + q * 0.83, j = r * (0.80 + 0.34 * (((m * 7 + q * 5) % 6) / 5)), d = 0.12 + 0.30 * j * 0.6; return [[Math.cos(a) * j, y - d, Math.sin(a) * j], [Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8]]; };
        const [a, na] = pt(i), [b, nb] = pt(i + 1), k0 = (i / sg) * 3, k1 = ((i + 1) / sg) * 3; vert(a, na, lt, [1, k0, 1]); vert([0, y + hh, 0], [0, 1, 0], dk, [0, (k0 + k1) / 2, 1]); vert(b, nb, lt, [1, k1, 1]); } }
  }
  const g = new T.InstancedBufferGeometry(); for (const [k, v] of [['position', P], ['normal', Nn], ['color', C], ['aE', E]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(v), 3)); return g;
}
function grassGeo(count) {
  const P = [], tri = (a, x, lean) => { const c = Math.cos(a), s = Math.sin(a), w = 0.035, L = lean, b = (t, side) => [x[0] + c * w * side * (1 - t * 0.6) - s * L * t * t, t, x[1] + s * w * side * (1 - t * 0.6) + c * L * t * t]; P.push(...b(0, -1), ...b(0, 1), ...b(0.55, 1), ...b(0, -1), ...b(0.55, 1), ...b(0.55, -1), ...b(0.55, -1), ...b(0.55, 1), ...b(1, 0)); };
  for (let i = 0; i < 6; i++) tri(i * 1.13, [Math.cos(i * 2.4) * 0.05 * i, Math.sin(i * 2.4) * 0.05 * i], 0.12 + (i % 3) * 0.13);
  const g = new T.InstancedBufferGeometry(), a = new Float32Array(count * 4); let s = 9; const R = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); for (let i = 0; i < a.length; i++) a[i] = R();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aG', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = count; return g;
}

export class View {
  constructor(renderer, refl, lite) {
    this.lite = lite;
    this.r = renderer; this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(58, 1, 0.25, 9000); this.cam.rotation.order = 'YXZ';
    const [nz, wv] = noiseTextures(), v = (value) => ({ value });
    this.u = { uCam: v(new T.Vector3()), uSun: v(SUN), uClock: v(0), uRainy: v(0), tNoise: v(nz), tWaves: v(wv), tH: v(null), s0: v(null), s1: v(null), s2: v(null), tLight: v(null), tTrees: v(null), tP1: v(null), uR: v(6), uTool: v(0), N: v(1), L: v(1), uTime: v(0), uTsu: v(null) };
    const mat = (vs, fs, o = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: this.u, ...o });
    const blend = { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, side: T.DoubleSide };
    this.mLand = mat(GRID_V(false), LAND_F); this.mWater = mat(GRID_V(true), waterF(false, refl), blend); this.mFar = mat(FAR_V, waterF(true, 0), blend);
    this.mTree = mat(TREE_V, TREE_F, { side: T.DoubleSide }); this.mSky = mat(SKY_V, SKY_F, { side: T.DoubleSide, depthWrite: false });
    this.grass = null; const mGrass = mat(GRASS_V, GRASS_F, { side: T.DoubleSide });
    // небо
    const sg = new T.BufferGeometry(), sp = []; const q = (a, b, c, d) => sp.push(...a, ...b, ...c, ...a, ...c, ...d);
    q([-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]); q([1, -1, 1], [-1, -1, 1], [-1, 1, 1], [1, 1, 1]); q([1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]); q([-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1]); q([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]); q([-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]);
    sg.setAttribute('position', new T.BufferAttribute(new Float32Array(sp), 3)); this.add(new T.Mesh(sg, this.mSky), 1);
    // океан до горизонта: квадратные кольца вокруг мира
    const E = 160, rings = [0]; while (rings[rings.length - 1] < 7000) rings.push(rings[rings.length - 1] * 1.16 + 5);
    const fp = [], fi = []; for (const r of rings) for (let s = 0; s < 4; s++) for (let i = 0; i < E; i++) { const h = WORLD / 2 - 2 + r, t = (i / E) * 2 - 1, c = [[t, -1], [1, t], [-t, 1], [-1, -t]][s]; fp.push(c[0] * h, r ? 0 : -0.04, c[1] * h); }
    const R = E * 4; for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < R; i++) { const a = r * R + i, b = r * R + ((i + 1) % R); fi.push(a, b, a + R, b, b + R, a + R); }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(new Float32Array(fp), 3)); fg.setIndex(new T.BufferAttribute(new Uint32Array(fi), 1));
    this.add(new T.Mesh(fg, this.mFar), 2);
    this.grass = this.add(new T.Mesh(grassGeo(lite ? 3500 : 15000), mGrass), 0);
    this.frustum = new T.Frustum(); this.pm = new T.Matrix4(); this.box = new T.Box3(); this.island = [];
  }
  add(m, order) { m.frustumCulled = false; m.renderOrder = order; this.scene.add(m); return m; }
  // Сетка из плиток 64x64: невидимые плитки не рисуем
  setIsland(sim, isl) {
    this.island.forEach((m) => { this.scene.remove(m); m.geometry.dispose(); }); this.island = []; this.u.tTrees.value?.dispose();
    const N = sim.N, P = 64, pos = [], idx = []; for (let j = 0; j <= P; j++) for (let i = 0; i <= P; i++) pos.push(i, 0, j);
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * (P + 1) + i, b = a + 1, c = a + P + 1, d = c + 1; ((i + j) & 1) ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    const mk = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1)); this.off = new T.InstancedBufferAttribute(new Float32Array(((N / P) ** 2) * 2), 2); g.setAttribute('aOff', this.off); return g; };
    this.gLand = mk(); this.gWater = this.gLand; this.P = P;
    this.island.push(this.add(new T.Mesh(this.gLand, this.mLand), 0), this.add(new T.Mesh(this.gLand, this.mWater), 3));
    for (const palm of [false, true]) { const L = isl.trees.filter((t) => t.palm === palm), g = treeGeo(palm, this.lite), a = new Float32Array(L.length * 4), b = new Float32Array(L.length);
      L.forEach((t, i) => { a.set([t.x, t.z, t.s, t.r], i * 4); const c = Math.floor((t.z / WORLD + 0.5) * N) * N + Math.floor((t.x / WORLD + 0.5) * N); b[i] = isl.data[c * 4]; });
      g.setAttribute('aT', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('aB', new T.InstancedBufferAttribute(b, 1)); g.instanceCount = L.length; this.island.push(this.add(new T.Mesh(g, this.mTree), 0)); }
    // тень под деревьями
    const S = 1024, d = new Uint8Array(S * S * 4), px = S / WORLD, k = 1 / Math.max(SUN.y, 0.3);
    for (const t of isl.trees) for (let h = 1; h < 7; h += 1.2) { const hh = h * t.s, x = (t.x - SUN.x * k * hh + WORLD / 2) * px, y = (t.z - SUN.z * k * hh + WORLD / 2) * px, r = (t.palm ? (h > 5 ? 2.4 : 0.35) : 2.3 * (1 - h / 8)) * t.s * px;
      for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++) for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) { if (i < 0 || j < 0 || i >= S || j >= S) continue; const v = 255 * Math.min(1, Math.max(0, r + 0.7 - Math.hypot(i - x, j - y))), c = (j * S + i) * 4; if (v > d[c]) d[c] = v; } }
    const tt = new T.DataTexture(d, S, S, T.RGBAFormat, T.UnsignedByteType); tt.minFilter = T.LinearMipmapLinearFilter; tt.magFilter = T.LinearFilter; tt.generateMipmaps = true; tt.needsUpdate = true; this.u.tTrees.value = tt;
    this.u.N.value = N; this.u.L.value = sim.L; this.u.uTsu.value = sim.tsu;
  }
  render(sim, dt) {
    const u = this.u, c = this.cam; this.grass.visible = !this.noGrass && (!sim.ready || c.position.y - sim.vals[8] < 24); u.uClock.value += dt; u.uTime.value = sim.time; u.uCam.value.copy(c.position);
    u.tH.value = sim.h.texture; [u.s0.value, u.s1.value, u.s2.value] = sim.s.textures; u.tLight.value = sim.light.texture; u.tP1.value = sim.p[1].texture;
    c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    const n = sim.N / this.P, w = this.P * sim.L, a = this.off.array; let k = 0; const L = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * w - WORLD / 2, z = j * w - WORLD / 2; this.box.min.set(x, -30, z); this.box.max.set(x + w + 2, 115, z + w + 2); if (this.frustum.intersectsBox(this.box)) L.push([(x + w / 2 - c.position.x) ** 2 + (z + w / 2 - c.position.z) ** 2, i, j]); }
    L.sort((p, q) => p[0] - q[0]); for (const [, i, j] of L) { a[k++] = i * this.P; a[k++] = j * this.P; }
    this.gLand.instanceCount = L.length; this.off.needsUpdate = true;
    this.r.setRenderTarget(null); this.r.render(this.scene, c);
  }
}
