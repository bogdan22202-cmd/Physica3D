import {HEAT} from './heat.js';
import {SHORE_GLSL} from './shore.js';
import {GEO_GLSL} from './geology.js';
import { EARTH_GLSL } from './earth.js';
import { SLIDE } from './slide.js';
import { WINTER_GLSL } from './winter.js';
import { ICE_GLSL, CUT_GLSL } from './ice-look.js';
import { SNOW_GLSL, TRAIL_GLSL } from './snow-look.js';
// Шейдеры сцены. Всё считается в линейном HDR, цвет в вид для экрана переводит post.js
import { WORLD, SEA_DEPTH } from './island.js';
import { SCALES } from './ocean.js';
import { TSU, LOGS } from './sim.js';
import { GAP } from './tsunami.js';
import { PREC } from './fullscreen.js';
import { FIRE_GLSL } from './camp.js';
import { ROOM_GLSL } from './house-view.js';
import { CELLS } from './weather.js';
import { CAVE_GLSL } from './cave-view.js';
const W = WORLD.toFixed(1), HW = (WORLD / 2).toFixed(1);

export const COMMON = `${PREC}${WINTER_GLSL}${FIRE_GLSL}uniform vec3 uCam,uSun,uSunC,uAmbT,uAmbB,uYear; uniform float uClock,uRainy,uSkyMix,uStorm;
// uYear: x листья пожелтели, y трава высохла, z весенняя зелень
vec3 turf(vec3 c, float n){ float l=dot(c,vec3(.35,.55,.1)); c=mix(c,l*mix(vec3(2.25,1.50,.55),vec3(1.90,1.15,.55),n),uYear.y*(.72+.28*n)); return mix(c,c*vec3(.90,1.12,.82),uYear.z); } uniform vec4 uSub; uniform sampler2D tNoise,tWaves,tSkyA,tSkyB;
vec2 skyUV(vec3 d){ return vec2(atan(d.z,d.x)*.15915494+.5, sqrt(clamp(d.y,.0000,1.))); }
vec4 skyMap(vec3 d){ vec2 u=skyUV(d); return mix(textureLod(tSkyA,u,0.),textureLod(tSkyB,u,0.),uSkyMix); }
vec3 sky(vec3 d){ return skyMap(d).rgb; }
float mud(float s){ return 1.-exp(-max(0.,s-.0012)*26.); } // мутность воды по доле земли в ней
vec3 amb(vec3 n){ return mix(uAmbB,uAmbT,n.y*.5+.5); }
// камера под водой: всё тонет в толще, uSub = цвет воды и густота
vec3 murk(vec3 c, float t, float up){ vec3 w=uSub.rgb*(uSunC*max(uSun.y,.08)*.5+uAmbT)*(.75+.5*up); return mix(w,c*mix(vec3(1.),uSub.rgb*3.+.25,min(uSub.w*8.,1.)),exp(-uSub.w*t)); }
// Метель: белая мгла плывёт полосами, в порыве не видно и соседних деревьев
vec3 whiteout(vec3 c, vec3 d, float t){ vec2 q=vec2(atan(d.z,d.x)*1.4,d.y*2.2); float n=textureLod(tNoise,q*.21+uGust.x*vec2(.012,.003),0.).r*.6+textureLod(tNoise,q*.63+uGust.x*vec2(.031,-.006),0.).g*.4;
  float k=uStorm*(.016+.040*smoothstep(.30,.75,n)); return mix(c,uAmbT*(1.02+.16*n)+uSunC*.05,1.-exp(-max(0.,t-1.5)*k)); }
vec3 fog(vec3 c, vec3 p){ vec3 v=p-uCam; float t=length(v); vec3 d=v/t; if(uSub.w>0.) return murk(c,t,d.y);
  float hh=max(uCam.y,0.), dy=v.y, k=1./70.; float low=exp(-hh*k)*(abs(dy)>.5?(1.-exp(-dy*k))/(dy*k):1.);
  float od=t*(mix(.000045,.00055,uRainy)+mix(.00016,.0011,uRainy)*clamp(low,0.,3.))+t*t*2.4e-8; vec3 h=normalize(vec3(d.x,.0,d.z)); h.y=mix(.035,.002,smoothstep(3000.,10000.,t));
  vec3 f=sky(normalize(h)); f=mix(f,dot(f,vec3(.3,.5,.2))*vec3(.82,.98,1.20),.35); c=min(max(mix(c,f,(1.-exp(-od))),vec3(0.)),vec3(80.)); return uStorm>.002?whiteout(c,d,t):c; }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
export const SHADOW = `
uniform sampler2DShadow tShadow,tShadow2; uniform mat4 uShM,uShM2; uniform vec4 uShP,uShP2; // текстель, смещение, число проб, половина размера
float farShadow(vec3 p, vec3 n){ if(uShP2.w<1.) return 1.; vec4 q=uShM2*vec4(p+n*uShP2.y,1.); vec3 s=q.xyz*.5+.5; vec2 e=abs(q.xy); float ed=max(e.x,e.y); if(ed>1.||s.z>1.) return 1.; float x=uShP2.x*.75;
  return mix(.25*(texture(tShadow2,vec3(s.xy+vec2(x,x*.4),s.z))+texture(tShadow2,vec3(s.xy+vec2(-x,-x*.4),s.z))+texture(tShadow2,vec3(s.xy+vec2(-x*.4,x),s.z))+texture(tShadow2,vec3(s.xy+vec2(x*.4,-x),s.z))),1.,smoothstep(.85,1.,ed)); }
float treeShadow(vec3 p, vec3 n, float soft){ vec4 q=uShM*vec4(p+n*uShP.y,1.); vec3 s=q.xyz*.5+.5; vec2 e=abs(q.xy); float ed=max(e.x,e.y); if(ed>1.||s.z>1.) return farShadow(p,n);
  float a=ign(gl_FragCoord.xy)*6.283, r=0., N=uShP.z, R=uShP.x*soft; for(int i=0;i<12;i++){ if(float(i)>=N) break; float f=sqrt((float(i)+.5)/N), t=a+float(i)*2.39996; r+=texture(tShadow,vec3(s.xy+vec2(cos(t),sin(t))*f*R,s.z)); }
  return ed>.85?mix(r/N,farShadow(p,n),smoothstep(.85,1.,ed)):r/N; }
`;

export const SEA_WAVES = `const vec3 LS=vec3(${SCALES.map((x) => x.toFixed(1)).join(',')});
vec3 seaAtt(float dep, float wh){ return vec3(smoothstep(2.5,22.,dep),smoothstep(1.,9.,dep),smoothstep(.25,3.,dep))*max(smoothstep(2.6,1.2,wh),smoothstep(3.,7.,dep)); }
vec2 seaUV(vec2 p, int k){ return (k==1?mat2(.921,.389,-.389,.921)*p:k==2?mat2(.697,-.717,.717,.697)*p:p)/LS[k]; }
vec2 unrot(vec2 v, int k){ return k==1?v*mat2(.921,.389,-.389,.921):k==2?v*mat2(.697,-.717,.717,.697):v; }`;
// Плитки разной крупности: рядом мелкие, вдали крупные, переход между ними плавный и без щелей
export const GRID_V = (water) => `${PREC}${SHORE_GLSL}${WINTER_GLSL}${EARTH_GLSL}${water ? CAVE_GLSL : ''}
in vec3 position; in vec4 aN; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tNative,tH,tHa,s2,s2a,s0; uniform sampler2DArray tDisp; uniform int N; uniform float uGridY,uK,uMix,uFn; uniform vec3 uCam;
uniform sampler2D tBank,tSilt,tFrost;uniform vec4 uPatch;out vec4 vPack;out vec3 vSilt;out float vDeposit;
out vec3 vP; out float vD; ${water ? `uniform sampler2D s1a,s1; out vec3 vBedFoam; out vec3 vRipple; uniform float uFlowClock; uniform int uTier;
#define WATER_GRID
vec3 waveSum;
vec2 bedSlope;
// На границе мелкого потока и глубокой воды гребни расходятся по ходу струи.
vec3 entryWave(sampler2D heights,sampler2D flow,ivec2 cell,vec2 offset,vec4 h){
  if(h.z<=.025 || h.z>=.55 || h.y<1. || uTier==0) return vec3(0.);
  vec2 vel=texelFetch(flow,cell,0).xy;
  float speed=length(vel);
  if(speed<.6) return vec3(0.);
  vec2 dir=vel/speed;
  float along=dot(offset,dir);
  if(along<.28) return vec3(0.);
  ivec2 limit=ivec2(N-1);
  float dx=texelFetch(heights,clamp(cell+ivec2(int(sign(dir.x)),0),ivec2(0),limit),0).z;
  float dy=texelFetch(heights,clamp(cell+ivec2(0,int(sign(dir.y))),ivec2(0),limit),0).z;
  vec2 plunge=smoothstep(vec2(.08),vec2(.45),vec2(dx,dy)-h.z);
  float hit=dot(dir*dir,plunge)*smoothstep(.6,2.4,speed);
  hit*=smoothstep(.025,.075,h.z)*(1.-smoothstep(.25,.55,h.z));
  vec2 radial=offset-dir*.27;
  float r=length(radial);
  float amp=hit*smoothstep(.28,.55,along)*(1.-smoothstep(.79,1.,length(offset)));
  float phase=16.*r-7.4*uFlowClock;
  return vec3(radial/max(r,.02)*sin(phase),cos(phase))*amp;
} out vec3 vAt; out vec2 vQ; out float vH,vT; uniform float uEbb; ${SEA_WAVES}${TSU}` : TRAIL_GLSL+'out vec4 vFill; out vec3 vEarth; out float vScour; uniform sampler2D s1a,s1,tRelief,tWash; out vec4 vWash; uniform vec4 uRelief; out vec3 vRel; out float vDrift,vRawDepth; out vec4 vSurface,vFlow; uniform sampler2D tP1; flat out vec4 vPick;'}
// Покрытие считаем до интерполяции. Глубина реки не должна расширять её на сухой берег.
// При переливе тонкий слой покрывает ячейку со стороны притока.
// Равномерное мелководье, сухой грунт и стоячие лужи сохраняют прежнюю кромку.
float wetCell(sampler2D heights,sampler2D flow,ivec2 cell,vec2 offset,vec4 h){
  float filled=smoothstep(.004,.019,h.z);
  if(h.z<=.004 || h.z>=.055 || h.y<=.25) return filled;
  vec2 v=texelFetch(flow,cell,0).xy;
  float speed=length(v);
  if(speed<.08) return filled;
  ivec2 axis=abs(v.x)>abs(v.y)?ivec2(int(sign(v.x)),0):ivec2(0,int(sign(v.y))); // int обязателен: ivec2(float,int) Direct3D на Windows не собирает
  vec4 src=texelFetch(heights,clamp(cell-axis,ivec2(0),ivec2(N-1)),0);
  float inflow=smoothstep(.08,.45,speed)*smoothstep(.055,.18,src.z)*smoothstep(.005,.08,src.x-h.y);
  float along=dot(offset,v)/(abs(v.x)+abs(v.y));
  float front=mix(-.66,.66,(h.z-.004)/.051);
  return mix(filled,smoothstep(-.14,.14,front-clamp(along,-.5,.5)),inflow);
}
vec4 bl(sampler2D t, sampler2D flow, vec2 q, float weight,float nearWeight){
  ivec2 i=ivec2(floor(q)),m=ivec2(N-1),o=ivec2(0); vec2 f=fract(q);
  vec4 a=texelFetch(t,clamp(i,o,m),0), b=texelFetch(t,clamp(i+ivec2(1,0),o,m),0);
  vec4 c=texelFetch(t,clamp(i+ivec2(0,1),o,m),0), d=texelFetch(t,clamp(i+1,o,m),0);
#ifdef WATER_GRID
  bedSlope+=weight*vec2(mix(b.y-a.y,d.y-c.y,f.y),mix(c.y-a.y,d.y-b.y,f.x));
  if(nearWeight>0. && all(greaterThanEqual(i,o)) && all(lessThan(i,m))){
    waveSum+=nearWeight*(entryWave(t,flow,i,f,a)+entryWave(t,flow,i+ivec2(1,0),f-vec2(1,0),b)
                   +entryWave(t,flow,i+ivec2(0,1),f-vec2(0,1),c)+entryWave(t,flow,i+1,f-1.,d));
  }
#endif
  vec4 wet=vec4(wetCell(t,flow,clamp(i,o,m),f,a),
                wetCell(t,flow,clamp(i+ivec2(1,0),o,m),f-vec2(1,0),b),
                wetCell(t,flow,clamp(i+ivec2(0,1),o,m),f-vec2(0,1),c),
                wetCell(t,flow,clamp(i+1,o,m),f-1.,d));
  vec4 h=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  f=shoreCoords((q+.5)*(${W}/float(N)),f,wet,float(N));
  // Уровень из мокрых узлов. Сухой склон не тянет за собой зеркало воды.
  vec4 weights=vec4(1.-f.x,f.x,1.-f.x,f.x)*vec4(1.-f.y,1.-f.y,f.y,f.y)*wet;
  h.z=dot(weights,vec4(1.));
  if(h.z>.001 && h.z<.999 && h.y>.25){
    float plane=dot(weights,vec4(a.x,b.x,c.x,d.x))/h.z;
    float blend=smoothstep(.12,.55,h.z)*smoothstep(.25,1.5,h.y);
    h.x+=clamp(plane-h.x,-.24,.24)*blend;
  }
  return h;
}
void main(){ vec2 g=position.xz, w=aN.xy+g*aN.z; float d=length(vec3(w-uCam.xz,uGridY)), m=clamp((d/(2.*aN.w*uK)-.85)/.15,0.,1.); g-=fract(g*.5)*2.*m; w=aN.xy+g*aN.z; vec2 q=(w/${W}+.5)*float(N)-.5; vec4 sediment=textureLod(tSilt,w/${W}+.5,0.);vSilt=sediment.rgb;vDeposit=sediment.a;
  float closeUp=1.-smoothstep(65.,140.,d);
#ifdef WATER_GRID
  waveSum=vec3(0.);bedSlope=vec2(0.);
#endif
  vec4 prev=bl(tHa,s2a,q,1.-uMix,(1.-uMix)*closeUp);
  vec4 h=mix(prev,bl(tH,s2,q,uMix,uMix*closeUp),uMix);
#ifdef WATER_GRID
  vRipple=waveSum;
#endif
  // Одинаковая кромка для ближней воды, влажной земли и дальних рек.
  vec4 localBank=vec4(0.),frost=vec4(1.,0.,0.,0.);float inBank=0.;
  if(uWinter>.5){
    vec2 tile=w-uPatch.xy;
    float border=min(min(tile.x,tile.y),uPatch.z-1.-max(tile.x,tile.y));
    frost=textureLod(tFrost,w/${W}+.5,0.); // лёд и смытый снег по всему острову, рядом с человеком подробнее
    if(border>0.){inBank=smoothstep(0.,3.,border);localBank=textureLod(tBank,(tile+.5)/uPatch.z,0.)*inBank;}
  }
  vPack=vec4((mix(frost.x,1.,inBank)-localBank.b)*uPatch.w,localBank.g,max(frost.y,localBank.r),frost.w);
  float bankMask=smoothstep(.25,1.5,h.y);
  // Оба прохода используют одну кромку. В переходной полосе учитываем
  // рельеф и мелкие неровности берега в мировых координатах.
  float level=h.x-h.y, coverage=h.z;
  if(bankMask>0. && h.z>.12 && h.z<.88){
    float rough=.010*sin(dot(w,vec2(.35,.24)))+.004*sin(dot(w,vec2(-.52,.39)));
    float band=smoothstep(.12,.44,h.z)*(1.-smoothstep(.56,.88,h.z));
    coverage+=band*(rough+clamp(level*.16,-.085,.085));
    level+=band*rough*.84;
  }
  float edgeDepth=mix(level,mix(min(level,(coverage-.50)*1.6),level,smoothstep(.50,.90,coverage)),bankMask);
  float shore=mix(1.,smoothstep(-.02,.07,edgeDepth),bankMask);
  vec3 cut=spadeAt(w);
   ${water ? `vBedFoam=mix(textureLod(s1a,w/${W}+.5,0.).xzy,textureLod(s1,w/${W}+.5,0.).xzy,uMix);
  // На перегибе центральная разность сглаживает резкий уступ.
  // Считаем местный уклон по тем же четырём узлам, что и высоту дна.
  float slope=length(bedSlope)*float(N)/${W};
  float cascade=smoothstep(.17,.58,slope)*smoothstep(.5,1.5,vBedFoam.x)
    *smoothstep(.009,.055,vBedFoam.z)*smoothstep(.52,.88,h.z);
  // Разные уровни детализации земли и воды дают разные диагонали.
  // Компенсируем ошибку только внутри мокрой части русла.
  // У соседних плиток разный шаг, но общая вершина должна иметь одну высоту.
  float lift=min(.085,.095*slope)*smoothstep(.035,.14,vBedFoam.z);
  edgeDepth=mix(edgeDepth,vBedFoam.z,cascade);
  h.x=mix(h.x,h.y+vBedFoam.z+lift,cascade);
  if(cut.y>.001){
    vBedFoam.x+=cut.x;
    vBedFoam.z=max(0.,vBedFoam.z+cut.z);
    edgeDepth=mix(edgeDepth,vBedFoam.z,smoothstep(0.,.22,cut.y));
    if(vBedFoam.z>.001) h.x=vBedFoam.x+vBedFoam.z;
  }
  // На затопленном входе сглаженная линия берега не должна вырезать воду.
  if(uCaveA.w>.5 && d<20. && vBedFoam.z>.03){
    float mouth=caveAt(vec3(w.x,vBedFoam.x-.04,w.y));
    float cover=smoothstep(-.48,.02,mouth)*(1.-smoothstep(15.,20.,d));
    edgeDepth=mix(edgeDepth,vBedFoam.z,cover);
    h.x=mix(h.x,vBedFoam.x+vBedFoam.z,cover);
  }
  float st=aN.z*(1.+m); vT=0.; vD=edgeDepth; vAt=seaAtt(-h.y,h.x); vQ=w; vec3 D=vec3(0.);
  for(int k=0;k<3;k++){ if(vAt[k]<.001) continue; float l=log2(st*uFn/LS[k])+.3; if(l>6.5) continue; vec3 e=textureLod(tDisp,vec3(seaUV(w,k),float(k)),max(l,0.)).xyz; e.xz=unrot(e.xz,k); D+=e*vAt[k]; }
  // Гасим смещение самой сетки до проекции, включая горизонтальный сдвиг гребней.
  if(uFreeze>.5&&vBedFoam.x>.05&&vPack.x>.01){
    vec2 uvIce=w/${W}+.5;
    vec2 iceFlow=mix(textureLod(s2a,uvIce,0.).xy,textureLod(s2,uvIce,0.).xy,uMix);
    float thick=visibleIce(w,vBedFoam.x+vBedFoam.z,vBedFoam.z,mix(length(iceFlow),min(length(iceFlow),1.2),smoothstep(.01,.14,vPack.w)),vPack.x);
    float coverIce=max(step(.024,thick),smoothstep(.40,.55,vBedFoam.x)*(1.-smoothstep(.08,.15,vBedFoam.z))*(1.-smoothstep(1.8,3.85,length(iceFlow))));
    D*=1.-coverIce; vAt*=1.-coverIce; vRipple*=1.-coverIce;
  }
  vH=D.y+h.x*smoothstep(3.,1.,abs(h.x))+max(h.x-4.,0.)*.09; vP=vec3(w.x+D.x,h.x+D.y,w.y+D.z);
  if(uFreeze>.5&&abs(uFlex.z)>.00001&&distance(w,uFlex.xy)<5.){
    vec2 fv=mix(textureLod(s2a,w/${W}+.5,0.).xy,textureLod(s2,w/${W}+.5,0.).xy,uMix);
    if(layerIce(w,vBedFoam.x+vBedFoam.z,vBedFoam.z,mix(length(fv),min(length(fv),1.2),smoothstep(.01,.14,vPack.w)),vPack.x)>0.)vP.y-=bow(w);
  }` : `vec2 uv=w/${W}+.5;
  vSurface=mix(textureLod(s1a,uv,0.),textureLod(s1,uv,0.),uMix);
  vFlow=mix(textureLod(s2a,uv,0.),textureLod(s2,uv,0.),uMix);
  if(cut.y>.001){
    vSurface.y=max(0.,vSurface.y+cut.z);
    float mask=smoothstep(0.,.22,cut.y);
    edgeDepth=mix(edgeDepth,vSurface.y,mask);
    shore=mix(shore,smoothstep(.001,.02,vSurface.y),mask);
  }
  vRawDepth=vSurface.y;
  vSurface.yz*=shore;
  vec2 origin=nativeProfile(tNative,q);
  float removed=max(0.,origin.y-h.w), depth=max(0.,origin.x-h.y);
  vScour=min(depth,removed+max(0.,depth-origin.y));
  vEarth=vec3(cut.x-max(removed,depth),cut.y,h.w+removed); vFill=fillAt(w); vP=vec3(w.x,h.y+cut.x,w.y); vD=edgeDepth;
  vWash=textureLod(tWash,uv,0.);
  vDrift=0.;vRel=vec3(0.);vPick=texelFetch(tP1,ivec2(0),0);
  if(uWinter>.5){
    float extra=0.;
    // Интерполированный признак смыва вдоль русла включает саму реку.
    // Оставляем на суше память о прошедшем потоке, исключая вклад воды.
    float washed=clamp((frost.y-h.z)/max(.001,1.-h.z),0.,1.);
    float snowWet=mix(h.z,smoothstep(.30,.53,coverage)*smoothstep(-.42,.01,edgeDepth),bankMask);
    float snowWater=vRawDepth;
    if(uRelief.w>.5){ // наметённое, выкопанное и принесённое лавиной
      vec2 t=w-uRelief.xy;float edge=min(min(t.x,t.y),uRelief.z-.5-max(t.x,t.y));
      if(edge>0.){
        float k=smoothstep(0.,6.,edge)*snowDry(h.y,snowWater,snowWet),u=uRelief.z;t=(t+.25)/u;float e=.5/u;
        extra=textureLod(tRelief,t,0.).r*k;
        vRel=vec3(textureLod(tRelief,t+vec2(e,0.),0.).r-textureLod(tRelief,t-vec2(e,0.),0.).r,textureLod(tRelief,t+vec2(0.,e),0.).r-textureLod(tRelief,t-vec2(0.,e),0.).r,0.)*k;vRel.z=extra;
      }
    }
    vDrift=max(0.,snowDepth(w,h.y,snowWater,snowWet)*uPile.x-uPile.y+extra)*(1.-localBank.r)*(1.-smoothstep(.15,.70,vWash.x))*(1.-smoothstep(.12,.65,washed));
    vec2 tc=abs(w-uTrailCenter);
    float nearTrail=1.-smoothstep(12.,15.5,max(tc.x,tc.y));
    float dent=nearTrail>0.?trailAt(w)*nearTrail:0.;
    vP.y+=vDrift-clamp(.13*dent,-.045,vDrift*.84);
  }`}
  gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;

// Смытые деревья на воде и на берегу; tL: место, поворот, состояние
export const LOG_V = `${PREC} in vec3 position,normal,color,aE; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH,tLogs,tTrees_; uniform int N; uniform float uClock; uniform vec3 uCam; out vec3 vP,vN,vC; out vec3 vE; out float vY,vLoad;
uniform sampler2D tHa,tLogB; uniform float uMix; vec4 one(sampler2D t, vec2 p){ vec2 q=(p/${W}+.5)*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); return mix(mix(texelFetch(t,i,0),texelFetch(t,i+ivec2(1,0),0),f.x),mix(texelFetch(t,i+ivec2(0,1),0),texelFetch(t,i+1,0),f.x),f.y); } vec4 hb(vec2 p){ return mix(one(tHa,p),one(tH,p),uMix); }
void main(){ vLoad=0.; ivec2 c=ivec2(gl_InstanceID%${LOGS},gl_InstanceID/${LOGS}); vec4 S=texelFetch(tLogs,c,0); if(S.w<.5||S.w>2.6||distance(S.xy,uCam.xz)>900.){ gl_Position=vec4(2.,2.,2.,1.); return; } vec4 T=texelFetch(tTrees_,c,0), B=texelFetch(tLogB,c,0); if(T.z<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float k=T.z*(aE.z>.5?1.:1.05), s=sin(S.z), o=cos(S.z); vec2 d=vec2(o,s); vec4 a=hb(S.xy+d*2.4*k), b=hb(S.xy-d*2.4*k); float g0=(a.y+b.y)*.5, fl=smoothstep(.3,1.4,B.x-g0), t=uClock*.8+T.x;
  float roll=fl*sin(t)*.25+T.y, cr=cos(roll), sr=sin(roll); vec3 p=vec3(position.x,position.y*cr-position.z*sr,position.y*sr+position.z*cr)*k, n=vec3(normal.x,normal.y*cr-normal.z*sr,normal.y*sr+normal.z*cr); if(aE.z>.5) p*=T.w>.5?.55:1.;
  float tg=clamp((a.y-b.y)/(4.8*k),-1.1,1.1), tw=clamp((a.x-b.x)/(4.8*k),-.22,.22)+.09*sin(t*1.3)+clamp(B.y*.05,-.35,.35), tl=mix(tg,tw,fl); // на земле лежит по склону, в воде покачивается
  vP=vec3(S.x+p.x*o-p.z*s,B.x+p.y+p.x*tl-max(S.w-1.6,0.)*4.,S.y+p.x*s+p.z*o); vN=normalize(vec3(n.x*o-n.z*s,n.y-n.x*tl,n.x*s+n.z*o)); vE=aE; vC=color*.8; vY=position.x; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
// Водяная пыль над гребнем цунами
export const SPRAY_V = `${PREC} in vec3 position; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uClock; uniform sampler2D tH,tHa,s1,s2,s1a,s2a; uniform float uMix; uniform int N; out vec2 vU; out float vA; ${TSU}
void main(){ vA=0.; vU=position.xy; gl_Position=vec4(2.,2.,2.,1.); if(dot(uTs.xy,uTs.xy)<.5)return; vec2 d=uTs.xy, e=vec2(-d.y,d.x); float t=fract(uClock*(.22+.12*aG.w)+aG.z), l=(aG.x-.5)*1500.; float lc=dot(uCam.xz,e); l=mod(l-lc+750.,1500.)-750.+lc; if(abs(l)>1700.) return; // облако держится у камеры
  vec2 p=uCam.xz+e*(l-lc)+d*(aG.y-.5)*1200.;
  vec2 uv=p/${W}+.5;
  if(any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.-1./float(N)))))return;
  vec4 h=mix(textureLod(tHa,uv,0.),textureLod(tH,uv,0.),uMix);
  vec2 vel=mix(textureLod(s2a,uv,0.).xy,textureLod(s2,uv,0.).xy,uMix);
  float foam=mix(textureLod(s1a,uv,0.).z,textureLod(s1,uv,0.).z,uMix);
  float speed=length(vel);
  float near=smoothstep(.14,.8,h.z)*smoothstep(2.,7.,speed)*smoothstep(.12,.72,foam);
  if(near<=0.)return;
  float big=clamp(speed*.065,.15,1.);
  float flight=(.48+.65*aG.w)*sqrt(big);
  float y=h.x+4.905*flight*flight*t*(1.-t);
  p+=vel*flight*t*(.6+.4*aG.z);
  vec3 P=vec3(p.x,y,p.y);
  float D=distance(P,uCam); if(D>1600.) return;
  float R=(1.4+5.*t)*(.6+.8*aG.w)*sqrt(big);
  vA=near*smoothstep(0.,.12,t)*(1.-smoothstep(.45,1.,t))*.36*smoothstep(6.,30.,D);
  vec4 v=viewMatrix*vec4(P,1.); v.xy+=position.xy*R; gl_Position=projectionMatrix*v; }`;
export const SPRAY_F = `${PREC} in vec2 vU; in float vA; out vec4 o; uniform vec3 uSunC,uAmbT,uSun; uniform sampler2D tNoise; void main(){ float r=length(vU); if(r>1.||vA<=0.) discard; float a=vA*(1.-r*r)*(.35+1.1*texture(tNoise,vU*.13+vA).r); o=vec4((uSunC*max(uSun.y,.1)*.34+uAmbT*.8)*a,a); }`;
// Пыль над оползнем и брызги там, где поток бьёт по суше: клубы стоят на сетке вокруг взгляда и видны только в нужных местах
export const PUFF_V = `${PREC} in vec3 position; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform vec2 uFw; uniform float uClock,uPuff,uFlH,uMix,uMud; uniform sampler2D tHa,tH,tG,s0,s1a,s1,s2a,s2; uniform int N; out vec2 vU; out float vA,vW,vM;
void main(){ vA=0.; vM=0.; vU=position.xy; gl_Position=vec4(2.,2.,2.,1.); float S=uPuff; vec2 o=uCam.xz+uFw*S*.42; float t=fract(uClock*(.16+.10*aG.w)+aG.z), k=floor(uClock*(.16+.10*aG.w)+aG.z); vec2 h=fract(aG.xy+k*vec2(.618,.414)), p=(h-.5)*S; p+=S*floor((o-p)/S+.5); vec2 uv=p/${W}+.5; if(any(lessThan(uv,vec2(.01)))||any(greaterThan(uv,vec2(.99)))) return;
  ivec2 c=ivec2(uv*float(N)); float sl=texelFetch(tG,c,0).w; vec4 H=mix(texelFetch(tHa,c,0),texelFetch(tH,c,0),uMix), b=mix(textureLod(s1a,uv,0.),textureLod(s1,uv,0.),uMix); vec4 v4=mix(textureLod(s2a,uv,0.),textureLod(s2,uv,0.),uMix); vec2 v=v4.xy, g=textureLod(s0,uv,0.).xy; float sp=length(v), wet=smoothstep(4.5,8.,sp)*smoothstep(.25,.7,b.z)*smoothstep(.3,1.2,H.z)*smoothstep(-1.,1.5,H.y), dust=smoothstep(.12,.5,sl)*step(H.z,.1)*(1.-.85*uMud); float a=max(wet,dust); if(a<.03) return; vW=step(dust,wet); vM=vW*smoothstep(.08,.35,v4.w);
  vec3 P=vec3(p.x,max(H.x,H.y),p.y); vec2 d=vW>.5?v/max(sp,.1):-g/max(length(g),.1); float D=distance(P,uCam); P.xz+=d*t*(vW>.5?9.:14.); float bg=sqrt(uFlH); P.y+=vW>.5?(t*15.-t*t*15.)*bg+.5:1.+t*6.; float R=vW>.5?(2.+7.*t)*bg*(.6+.8*aG.w):(3.+9.*t)*(.7+.6*aG.w); vA=a*smoothstep(0.,.15,t)*smoothstep(1.,.4,t)*(vW>.5?.42:.34)*smoothstep(3.,14.,D)*smoothstep(S*.95,S*.6,D); vec4 q=viewMatrix*vec4(P,1.); q.xy+=position.xy*R; gl_Position=projectionMatrix*q; }`;
export const PUFF_F = `${PREC} in vec2 vU; in float vA,vW,vM; out vec4 o; uniform vec3 uSunC,uAmbT,uSun; uniform sampler2D tNoise; void main(){ float r=length(vU); if(r>1.||vA<=0.) discard; float a=vA*(1.-r*r)*(.3+1.2*texture(tNoise,vU*.16+vA*.5).r); vec3 c=mix(vec3(.42,.31,.21),mix(vec3(1.),vec3(.30,.21,.13),vM),vW); o=vec4((uSunC*max(uSun.y,.1)*.34+uAmbT*.8)*c*a,a); }`;
export const LAND_F = `${COMMON}${HEAT}${GEO_GLSL} in vec4 vFill; in vec3 vEarth; in float vScour;${SLIDE}${ICE_GLSL}${SHADOW}${ROOM_GLSL}${CELLS}
in vec4 vPack;in vec3 vSilt;in float vDeposit;uniform vec4 uScar;uniform vec4 uScarSize;uniform int uContactCount;uniform vec4 uContact[16];uniform int uPrintCount,uRutCount;uniform vec4 uRuts[16];uniform vec4 uPrints[24]; in vec3 vP; in float vD; layout(location=0) out vec4 o; in float vDrift,vRawDepth; in vec4 vWash; in vec4 vSurface,vFlow; uniform float uMix,uFlowClock; flat in vec4 vPick; uniform sampler2D s0a,s0,tLight,tTrees,tH,tSoil,tSoil0; uniform float uR,uFin; uniform int uTool,N,uTier;
float soilAt(vec2 uv){ vec2 q=uv*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); ivec2 m=ivec2(N-1),X=ivec2(1,0),Y=ivec2(0,1); return mix(mix(texelFetch(tH,clamp(i,ivec2(0),m),0).w,texelFetch(tH,clamp(i+X,ivec2(0),m),0).w,f.x),mix(texelFetch(tH,clamp(i+Y,ivec2(0),m),0).w,texelFetch(tH,clamp(i+X+Y,ivec2(0),m),0).w,f.x),f.y); }
// два масштаба прячут повтор узора; выборки идут только для слоёв, которые здесь видны
vec4 mt(vec2 u, float l, float far, vec2 dx, vec2 dy){ if(uTier<1&&!uHD) return textureGrad(tMat,vec3(u,l),dx,dy); const mat2 M=mat2(.76,.65,-.65,.76); vec4 b=textureGrad(tMat,vec3(M*u*.23+.31,l),M*dx*.23,M*dy*.23); if(uHD)b.xy=transpose(M)*(b.xy-.5)+.5;
  if(far>.98) return b; vec4 a=textureGrad(tMat,vec3(u,l),dx,dy); if(uHD){
    // Смесь с повёрнутым образцом прячет повторяющиеся плитки.
    vec2 uv=M*u*1.39+vec2(.19,.53);
    vec4 c=textureGrad(tMat,vec3(uv,l),M*dx*1.39,M*dy*1.39);
    c.xy=transpose(M)*(c.xy-.5)+.5;
    a=mix(a,c,.16+.65*smoothstep(.29,.69,b.w));
  }
  return vec4(mix(a.xy,b.xy,.25+.75*far),mix(a.z,b.z,.3+.7*far),mix(a.w,b.w,.5+.5*far)); }
${SNOW_GLSL}vec2 hh2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
// Трещины сухой грязи: x до края плитки, yz от её середины наружу, w своя светлота плитки
vec4 crack(vec2 p){ vec2 i=floor(p), f=p-i, bo=vec2(0.), bi=vec2(0.); float m=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), r=g+hh2(i+g)*.86-f; float d=dot(r,r); if(d<m){ m=d; bo=r; bi=i+g; } } float e=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), r=g+hh2(i+g)*.86-f, q=r-bo; float l=dot(q,q); if(l>1e-4) e=min(e,dot(.5*(r+bo),q/sqrt(l))); } return vec4(e,-bo,fract(dot(bi,vec2(.618,.371)))); }
#define di0(u) texture(tMat,vec3(u,3.))
/*CAVE_HEAD*/
void main(){ float hole=-1.;
/*CAVE_CUT*/
 vec3 gx=dFdx(vP),gy=dFdy(vP); vec2 uv=vP.xz/${W}+.5; float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist; vec4 li=texture(tLight,uv);
  if(vD>26.){ o=vec4(fog(vec3(.42,.35,.24)*(uSunC*max(uSun.y,0.)*li.x+uAmbT),vP),1.); return; }
  vec4 a=mix(texture(s0a,uv),texture(s0,uv),uMix), b=vSurface, g=vFlow; vec3 gn=normalize(vec3(-a.x,1.,-a.y));
  vec4 n1=texture(tNoise,vP.xz*.0117), n2=texture(tNoise,mat2(.8,.6,-.6,.8)*vP.xz*.057), n0=texture(tNoise,vP.xz*.0021); float slope=length(a.xy), far=smoothstep(12.,uTier>1?140.:80.,dist); // на телефоне мелкий узор убираем раньше
  vec4 so=texture(tSoil0,uv), sp_=texture(tSoil,uv); so.rgb=mix(so.rgb,sp_.rgb,smoothstep(.02,.15,sp_.a)); float jt=(n2.r-.5)*.55+(n1.g-.5)*.35; bool lime=so.a+jt*.8<.5, clay=so.r+jt>.5, grav=so.b+jt*1.2>.68; // границы грунтов рваные, поэтому хватает одной выборки на слой
  float ws=max(smoothstep(3.8,1.3,vP.y+n1.r*2.2-1.1+n2.r*.8-.4)*smoothstep(.02,.30,so.g+jt*.2+smoothstep(-1.,-6.,vP.y)),smoothstep(.40,.62,so.g+jt*.8)), wr=smoothstep(.58,.92,slope+(n2.r-.5)*.4+smoothstep(70.,150.,vP.y)*.25); wr=max(wr*(1.-smoothstep(.1,.4,sp_.a)),smoothstep(.45,.03,soilAt(uv)+jt*.5)*.95); float bas=smoothstep(.50,.62,vWash.w+jt*.12); wr=max(wr,bas); /* насыпанный слой прячет скалу под собой, застывшая лава прячет всё */
  float edge=vD+(n2.r-.5)*.34+(n1.g-.5)*.2, wg=smoothstep(.22,.62,g.z+(n2.g-.5)*.45)*smoothstep(-.10,-.42,edge)*(1.-smoothstep(.72,1.02,slope+(n2.r-.5)*.3))*(1.-bas), ub=smoothstep(.04,.25,b.y)*smoothstep(.6,1.6,vP.y);
  float exposed=max(vEarth.y,smoothstep(.09,.56,vScour*(1.+jt))*(1.-smoothstep(.13,.65,g.z)));
  wg*=1.-smoothstep(.005,.15,exposed);
  float e_=uTier>1?.012:.09; if(uWinter>.5&&vDrift>.3&&gn.y>.93) e_=2.; // под глубоким снегом грунт не виден, его выборки не нужны
  vec4 rk=vec4(.5,.5,0.,.5),sd=rk,gr=rk,di=rk; vec3 rn=gn, cr=vec3(0.),cs=vec3(0.),cd=vec3(0.),cg=vec3(0.);
  if(wr>e_){ vec3 bw=pow(abs(gn),vec3(6.)); bw=max(bw/(bw.x+bw.y+bw.z)-(uTier>1?.12:.2),0.); bw/=bw.x+bw.y+bw.z; vec3 rp=vP*.115,rx_=gx*.115,ry_=gy*.115; vec4 rx=vec4(.5),rz=vec4(.5),ry=vec4(.5); if(bw.x>0.) rx=mt(rp.zy,lime?9.:0.,far,rx_.zy,ry_.zy); if(bw.z>0.) rz=mt(rp.xy,lime?9.:0.,far,rx_.xy,ry_.xy); if(bw.y>0.) ry=mt(rp.xz,0.,far,rx_.xz,ry_.xz); rk=rx*bw.x+rz*bw.z+ry*bw.y;
    rn=normalize(gn+1.15*vec3((ry.x*2.-1.)*bw.y+(rz.x*2.-1.)*bw.z,(rx.y*2.-1.)*bw.x+(rz.y*2.-1.)*bw.z,(ry.y*2.-1.)*bw.y+(rx.x*2.-1.)*bw.x));
    float strat=.5+.5*sin(vP.y*.75+n2.r*5.+rk.z*2.2); cr=lime?mix(vec3(.150,.118,.086),vec3(.500,.435,.335),clamp(rk.z*.85+rk.w*.42-.16+strat*.10,0.,1.)):mix(vec3(.050,.048,.050),vec3(.235,.222,.210),clamp(rk.z*.8+rk.w*.35-.12+strat*.12,0.,1.)); cr=mix(cr,cr*vec3(1.16,.96,.76),smoothstep(.45,.75,n2.g)*.55); float ra=so.a+jt*.25; if(ra>.2&&ra<.5) cr=mix(cr,mix(vec3(.17,.066,.036),vec3(.50,.245,.135),clamp(rk.z*.7+rk.w*.4+strat*.35-.15,0.,1.)),smoothstep(.20,.26,ra)); else if(ra>=.5&&ra<.8) cr=mix(cr,mix(vec3(.022,.023,.027),vec3(.118,.118,.128),clamp(rk.z*.9+rk.w*.25-.1,0.,1.)),smoothstep(.8,.74,ra));
    cr=mix(cr,vec3(.075,.10,.030),smoothstep(.56,.80,n2.r+gn.y*.28-.10)*smoothstep(.3,.6,rk.z)*.65*(1.-smoothstep(50.,130.,vP.y)*.8)); if(bas>0.) cr=mix(cr,mix(vec3(.010,.010,.012),vec3(.082,.076,.075),clamp(rk.z*.95+rk.w*.3-.12,0.,1.)),bas); }
  if(ws*(1.-wr)*(1.-wg)>e_||ub>.01){ sd=mt(vP.xz*.21,1.,far,gx.xz*.21,gy.xz*.21); cs=mix(vec3(.40,.305,.185),vec3(.62,.515,.355),clamp(sd.w*.55+sd.z*.55,0.,1.))*(.86+.3*n1.g); }
  if((1.-ws)*(1.-wr)*(1.-wg)>e_||ub>.01){ di=mt(vP.xz*.17,grav?8.:clay?7.:3.,far,gx.xz*.17,gy.xz*.17); cd=mix(vec3(.070,.050,.034),vec3(.215,.158,.106),di.z*.75+di.w*.35); cd=mix(cd,mix(vec3(.16,.145,.13),vec3(.30,.27,.235),di.w),smoothstep(.46,.60,di.z)*.8); if(grav) cd=mix(vec3(.060,.052,.045),mix(mix(vec3(.185,.172,.155),vec3(.315,.275,.222),fract(di.w*5.3)),vec3(.13,.13,.14),step(.72,di.w)),smoothstep(.18,.55,di.z)); else if(clay) cd=mix(vec3(.075,.027,.013),vec3(.285,.122,.062),clamp(di.z*.75+di.w*.45-.10,0.,1.))*(.85+.3*n1.r); }
  if(wg>e_){ gr=mt(vP.xz*.30,2.,far,gx.xz*.30,gy.xz*.30); cg=mix(vec3(.036,.066,.017),vec3(.150,.190,.052),clamp(gr.z*.75+gr.w*.35,0.,1.)); cg=mix(cg,cg*vec3(1.38,1.14,.85),smoothstep(.45,.80,n1.g*.6+n2.g*.4)*.75); cg*=(.78+.5*n1.r)*(.80+.42*n0.g); cg=mix(cg,cg*vec3(1.25,1.02,.80),smoothstep(60.,130.,vP.y)); cg=mix(cg,cg*vec3(1.75,1.28,.95),smoothstep(.12,.5,so.g)*.8); cg*=mix(vec3(1.),vec3(.80,.95,.90),so.r*.7); cg=turf(cg,n2.g); }
  vec4 w=vec4(max(0.,1.-ws),ws,0.,0.); w.xy*=1.-wr; w.z=wr; w*=1.-wg; w.w=wg; vec4 hh=vec4(di.z,sd.z,rk.z*1.05,gr.z*1.05)+w*1.3; hh*=step(e_,w); float mx=max(max(hh.x,hh.y),max(hh.z,hh.w))-.22; w=max(hh-mx,0.)*step(e_,w); w/=dot(w,vec4(1.))+1e-5;
  vec3 c=cd*w.x+cs*w.y+cr*w.z+cg*w.w; float hx=di.z*w.x+sd.z*w.y+rk.z*w.z+gr.z*w.w;
  vec2 dn=((di.xy*2.-1.)*w.x+(sd.xy*2.-1.)*w.y*.8+(gr.xy*2.-1.)*w.w*.8)*(1.-.45*far); vec3 n=normalize(gn*(1.-w.z)+rn*w.z+vec3(dn.x,0.,dn.y));
  c=mix(c,mix(cs*.62,mix(vec3(.17,.16,.14),vec3(.33,.31,.27),di.w)*(.6+.7*di.z),smoothstep(.40,.56,di.z)),ub*.75);
  // Ил и грязь: рваные наносы, на крутом камне их нет. Мокрые тёмные, потом высыхают светлой коркой и трескаются
  float silt=smoothstep(.22,.75,vWash.y+jt*.55)*smoothstep(.35,1.1,vP.y)*(1.-smoothstep(.45,.95,slope))*(1.-.6*w.z); if(silt>.01){ float dry=smoothstep(.12,.8,vWash.z+jt*.22)*(1.-smoothstep(.02,.3,b.w));
    vec3 cs_=mix(mix(vec3(.075,.054,.035),vec3(.20,.152,.102),clamp(n2.g*.7+n1.r*.5-.1+hx*.25,0.,1.)),mix(vec3(.235,.185,.130),vec3(.345,.285,.210),clamp(n2.g*.8+n1.r*.4-.1,0.,1.)),dry); float cover_=silt*(.62+.3*n2.r); cover_=mix(cover_,min(1.,silt*1.15),dry);
    if(dry>.05&&dist<130.){ float k=0.; vec2 tilt=vec2(0.); vec2 wb=(texture(tNoise,vP.xz*.31).rg-.5)*.42+(texture(tNoise,vP.zx*1.7).rg-.5)*.10; vec4 A=crack(vP.xz*.62+wb+n1.rg*.9), B=vec4(1.,0.,0.,.5); float nr=1.-smoothstep(28.,60.,dist), wd=max(.022+.016*n2.r,dist*.0014); k=smoothstep(wd*(1.1+dry),wd*.35,A.x); if(nr>.01){ B=crack(vP.xz*2.35+wb*2.4+n2.rg*.8); k=max(k,.75*nr*smoothstep(max(.030,dist*.0045)*(.6+dry),.008,B.x)*smoothstep(.25,.55,A.w+n2.g*.5)); tilt=(A.yz*.35*smoothstep(.34,.06,A.x)+B.yz*.55*nr*smoothstep(.30,.05,B.x))*dry; } k*=dry*(1.-smoothstep(80.,130.,dist)); cs_*=(.86+.28*mix(A.w,B.w,.5*nr)); cs_=mix(cs_,vec3(.040,.029,.020),k*.92); n=normalize(n+vec3(tilt.x,0.,tilt.y)*cover_); hx=mix(hx,.8-.8*k,cover_); } // плитки загибаются краями вверх
    c=mix(c,cs_,cover_); n=normalize(mix(n,normalize(gn+vec3(n.x-gn.x,0.,n.z-gn.z)*.55),cover_*.8)); }
  float burn=smoothstep(.07,.34,vWash.w+jt*.16)*(1.-bas)*smoothstep(.3,1.2,vP.y); if(burn>.01) c=mix(c,mix(vec3(.013,.011,.010),vec3(.125,.118,.112),smoothstep(.52,.78,n2.g*.55+hx*.3+n1.r*.2)),burn*(.80+.2*n2.r)); // гарь: чёрная земля с серым пеплом
  vec4 room=roomAt(vP.xz); float house=vP.y<room.g?room.a:0.; float lip=smoothstep(-.62,-.10,edge), wet=clamp(max(b.w*.8,lip)*(1.-w.w*.4)+max(uRainy*.35,rainAt(vP.xz)*step(uWinter,.5))*.6*(house>1.5?0.:1.),0.,1.); c*=mix(vec3(1.),vec3(.36,.335,.32),wet);
  if(uScarSize.z>0.&&house<.5){
    vec2 rel=vP.xz-uScar.xy;
    float u=dot(rel,uScar.zw)/uScarSize.x,v=dot(rel,vec2(-uScar.w,uScar.z))/uScarSize.y;
    vec3 body=slideProfile(u,v,uScar.xy);
    float r=body.x,edgeWidth=max(.012,fwidth(r)),age=uScarSize.z-body.y;
    float broken=smoothstep(-.45,.36,u)*smoothstep(0.,.85,age)*(1.-smoothstep(35.,70.,uScarSize.z));
    float line=1.-smoothstep(.012,.032+edgeWidth,abs(r-.92));
    float bare=(1.-smoothstep(.68,1.,r))*smoothstep(.3,2.2,age)*(1.-w.z);
    vec3 exposed=mix(vec3(.24,.136,.071),vec3(.178,.17,.16),uScarSize.w);
    c=mix(c,exposed*(.55+.7*di.z),bare*broken);
    c*=1.-.64*broken*line*(.65+.35*n2.g);
  }
  if(hole>-.9) c=mix(c,(lime?cr+vec3(.02):mix(vec3(.060,.042,.028),vec3(.17,.125,.083),di.z))*(.7+.5*n2.g),smoothstep(-.80,-.15,hole+jt*.4)*.85*step(.01,1.-wr)); // у края провала дёрн сорван
  float sludge=smoothstep(.0004,.014,vDeposit)*step(house,.5);
  c=mix(c,max(vSilt,vec3(.09,.05,.027))*(.32+.32*di.z+.25*(1.-wet)),sludge*.94);
  n=normalize(mix(n,gn,sludge*.65));
  // Свежий срез: влажная тёмная почва внизу, рыхлая охра на отвале.
  if(exposed>.002 || hole>-.32){
    float bare=max(smoothstep(-.32,-.04,hole),smoothstep(.02,.40,exposed+.12*(di.z-.5)));
    vec3 face=normalize(cross(gx,gy));
    int layerId=stratum(vP.xz,max(0.,-vEarth.x),vEarth.z,textureLod(tSoil0,uv,0.));
    float amount=max(max(vFill.x,vFill.y),max(vFill.z,vFill.w));
    if(amount>.2)layerId=amount==vFill.x?0:amount==vFill.y?1:amount==vFill.z?2:3;
    float layer=layerId==1?1.:layerId==2?7.:layerId==3?8.:3.;
    if(layerId==1)bare*=max(smoothstep(-.32,-.04,hole),smoothstep(.002,.14,abs(vEarth.x)));
    vec4 clod=mt(vP.xz*.56,layer,far,gx.xz*.56,gy.xz*.56);
    hx=mix(hx,clod.z,bare);
    face=normalize(face+vec3(clod.x-.5,0.,clod.y-.5)*.65);
    vec3 cutColor=layerId<4?sedimentColor(layerId,clod.z):(layerId==4?vec3(.43,.39,.31):layerId==5?vec3(.23,.215,.2):vec3(.092,.101,.115))*(.5+clod.z);
    cutColor*=.78+.22*face.y;
    c=mix(c,cutColor*(1.-.28*wet),bare);
    n=normalize(mix(n,face, .92*bare));
  }
  if(uRutCount>0&&dist<30.&&b.y<.1){
    float groove=2.;
    for(int i=0;i<16;i++){
      if(i>=uRutCount)break;
      vec4 track=uRuts[i];vec2 d=vP.xz-track.xy;
      groove=min(groove,length(d-track.zw*clamp(dot(d,track.zw)/max(.01,dot(track.zw,track.zw)),0.,1.)));
    }
    float rut=(1.-smoothstep(.26,.83,groove))*(1.-smoothstep(18.,30.,dist))*(1.-w.z);
    c=mix(c,vec3(.097,.054,.028)*(.56+di.z),rut*.73);
  }
  if(sludge>.01&&dist<14.&&b.y<.08){
    for(int j=0;j<24;j++){
      if(j>=uPrintCount)break;
      vec4 foot=uPrints[j];vec2 r=vP.xz-foot.xy;
      if(dot(r,r)>.04)continue;
      float cs=cos(foot.z),sn=sin(foot.z);
      vec2 local=vec2(dot(r,vec2(cs,-sn)),dot(r,vec2(sn,cs)));
      float heel=length((local-vec2(0.,.085))/vec2(.052,.058));
      float toe=length((local+vec2(0.,.052))/vec2(.065,.094));
      float shape=min(heel,toe),force=sludge*foot.w*(1.-smoothstep(.015,.08,b.y));
      c*=1.-force*.48*(1.-smoothstep(.78,1.,shape));
      n=normalize(n+force*vec3(r.x,0.,r.y)*2.3*(1.-smoothstep(.9,1.2,shape)));
    }
  }
  if(uContactCount>0){
    float occlusion=0.;
    for(int j=0;j<16;j++){
      if(j>=uContactCount)break;
      vec4 contact=uContact[j];
      vec2 offset=(vP.xz-contact.xy)/contact.z;
      occlusion=max(occlusion,contact.w*(1.-smoothstep(.24,1.95,dot(offset,offset))));
    }
    c*=1.-.57*occlusion;
  }
  // Влажный камень и тёмные прожилки на берегах рек.
  float inlandBank=smoothstep(.6,2.,vP.y)*(1.-w.w)*(1.-smoothstep(110.,290.,dist));
  float waterline=(1.-smoothstep(.03,.54,abs(edge+.09)))*inlandBank;
  float stoneDetail=(rk.z-.5)*w.z+(di.z-.5)*w.x;
  c*=mix(vec3(1.),vec3(.52,.60,.66),waterline);
  c*=1.+inlandBank*clamp(.68*stoneDetail+.23*(n2.g-.5),-.32,.26);
  // пена, оставшаяся на песке, и полоса водорослей с ракушками там, куда достаёт прибой
  float sea=ws*smoothstep(3.2,2.2,vP.y)*(1.-ub); if(sea>.01){ float wr_=vP.y-1.75-(n1.r-.5)*1.5-(n2.g-.5)*.5, band=smoothstep(.22,.0,abs(wr_))*smoothstep(.40,.62,di0(vP.xz*.9).z)+smoothstep(.14,.0,abs(wr_+.55))*smoothstep(.50,.64,di0(vP.zx*1.9+3.).z)*smoothstep(.4,.6,n2.r); c=mix(c,vec3(.060,.052,.026)*(.7+n2.g),clamp(band,0.,1.)*sea*.85);
    float peb=smoothstep(.63,.72,di0(vP.xz*.55+7.).z)*smoothstep(.46,.60,n1.b*.5+n2.r*.5+.08*smoothstep(1.6,.4,vP.y)); c=mix(c,mix(vec3(.62,.56,.48),vec3(.16,.15,.15),fract(n2.r*9.))*(.6+.5*hx),peb*sea*.9);
    float fl=b.z*smoothstep(.05,-.02,vD); if(fl>.02&&dist<300.){ float t=texture(tMat,vec3(vP.xz*.33,5.)).z; c=mix(c,vec3(.80,.82,.82),smoothstep(1.-fl,1.15-fl*.4,t+.25)*sea*.85); } }
  float cav=mix(1.,.45+.75*smoothstep(.05,.65,hx),1.-.35*far), can=texture(tTrees,uv).r*smoothstep(.1,.5,g.z+.4);
  float sh=li.x; if(sh>.01) sh*=treeShadow(vP,gn,2.2); vec4 sq=(uShP2.w<1.?uShM:uShM2)*vec4(vP,1.); sh*=1.-.6*can*smoothstep(.85,1.,max(abs(sq.x),abs(sq.y)));
  float ao=li.y*cav*(1.-.5*can), nl=max(dot(n,uSun),0.); vec3 sunL=uSunC*nl*sh*mix(1.,cav,.5); float d=house>.5?max(room.b-vP.y,0.):max(vD,0.);
  if(d>0.&&b.y>.003&&dist<400.){ vec2 q=vP.xz*.13; float t=uFlowClock*.045, dp=1.-exp(-d*1.6); float c1=texture(tWaves,q+t).b, c2=texture(tWaves,q*1.37-t*.9+.4).b; float ca=min(c1,c2)*1.7+c1*c2*1.6; sunL*=mix(1.,.62+ca*2.6,dp*exp(-d*.13)*(1.-mud(g.w))*(1.-uRainy)*(1.-smoothstep(120.,400.,dist))); }
  // Блики преломлённого света на дне затухают с глубиной и мутностью.
  if(uTier>0 && d>.02 && d<3.8 && dist<130. && vP.y>.5){
    vec2 bedUV=vP.xz*.087 + a.zw*.13;
    vec2 drift=vec2(.031,-.024)*uFlowClock;
    vec2 wave=texture(tWaves,bedUV+drift).xy+texture(tWaves,bedUV.yx*1.31-drift).yx-1.;
    float focus=1.-smoothstep(.02,.16,abs(wave.x+.45*wave.y));
    float clearBed=smoothstep(.02,.45,d)*(1.-smoothstep(.8,3.8,d))*(1.-mud(g.w))*(1.-uRainy);
    sunL*=1.+(focus-.30)*.78*clearBed*(1.-smoothstep(65.,130.,dist))*smoothstep(.5,1.8,vP.y);
  }
  c=c*(sunL+amb(n)*ao*mix(.74,1.,sh)+fireLit(vP,n));
  float gl=wet*(1.-w.w*.8)*(1.-w.x*.25)*smoothstep(.06,.0,vD); if(gl>.01){ vec3 sn=normalize(mix(gn,n,.45)), R=reflect(-V,sn); R.y=abs(R.y)+.02; float F=.03+.6*pow(1.-clamp(dot(sn,V),0.,1.),5.); vec3 H_=normalize(V+uSun); c+=gl*(sky(normalize(R))*F*ao+uSunC*sh*nl*(.35*pow(max(dot(sn,H_),0.),90.))); }
  c+=cg*w.w*uSunC*sh*pow(max(dot(-V,uSun),0.),4.)*.55;
  // дальние реки и озёра рисует сама земля: так русло не рвётся на крупных плитках
  float rv=smoothstep(.02,.10,b.y)*smoothstep(.6,1.,vP.y+b.y)*smoothstep(.72,.95,dist/uFin); if(rv>0.){ vec2 rp=texture(tWaves,vP.xz*.09-g.xy*uFlowClock*.02).xy*2.-1.; vec3 wn=normalize(vec3(-a.z-rp.x*.10,1.,-a.w-rp.y*.10)), R=reflect(-V,wn); R.y=abs(R.y); float F=.03+.97*pow(1.-clamp(dot(wn,V),0.,1.),5.); vec3 tb=mix(vec3(.014,.145,.142),vSilt*1.55,mud(g.w)*.92);
    vec3 wc=mix(c*exp(-vec3(.5,.14,.12)*b.y*2.5),tb*(uSunC*.6*sh+uAmbT),.55+.35*smoothstep(.1,1.2,b.y)); wc=mix(wc,sky(normalize(R)),F); float fc=smoothstep(.12,.95,b.z); if(fc>.01){ vec2 fv=g.xy*min(1.,3./max(length(g.xy),.01))*2.4, fq=vP.xz*.075; float p1=fract(uFlowClock/2.4), p2=fract(uFlowClock/2.4+.5); vec2 fx=gx.xz*.075, fy=gy.xz*.075; float ft=mix(textureGrad(tMat,vec3(fq-fv*(p1-.5)*.075,5.),fx,fy).z,textureGrad(tMat,vec3(fq-fv*(p2-.5)*.075+.37,5.),fx,fy).z,abs(p1*2.-1.)); /* пена издалека: узор, а не белое пятно */ fc=mix(smoothstep(1.-fc,1.35-fc*.75,ft+.22),fc*.55,smoothstep(250.,1400.,dist)); wc=mix(wc,(uSunC*.55*sh+uAmbT)*.62*mix(vec3(1.),vec3(.78,.62,.46),mud(g.w)*.8),fc*(.5+.6*ft)); } c=mix(c,wc,rv); }
  if(uWinter>.5){
    // Полоса у воды, где снег подтаял и осел: рваная корка вместо голой земли, у самой кромки в ней больше просветов.
    if(house<1.5&&vD<.14&&vP.y>.32&&vDrift<.30&&dist<260.){
      float want=(1.-smoothstep(.10,.62,vPack.z))*(1.-smoothstep(.10,.30,vDrift))*smoothstep(.40,.70,gn.y)*mix(.93,.66,smoothstep(-.45,.0,vD))*(1.-.30*smoothstep(.9,3.2,length(g.xy)))*smoothstep(-.35,-.08,vRel.z)*smoothstep(.05,.6,uPile.x)*(1.-smoothstep(.05,.4,vWash.x));
      if(want>.05){ vec4 k=shoreCrust(vP.xz,want,amb(gn)+uSunC*max(0.,dot(normalize(gn+vec3(n.x-gn.x,0.,n.z-gn.z)*.5),uSun))*sh); c=mix(c,k.rgb,k.a); }
    }
    c=snowCover(c,vDrift*(house>1.5?0.:1.),hx,can,dist,gn,V,gx,gy,li.x,sh,ao);
    if(uFreeze>.5&&rv>0.&&layerIce(vP.xz,b.x+vRawDepth,vRawDepth,mix(length(g.xy),min(length(g.xy),1.2),smoothstep(.01,.14,vPack.w)),vPack.x)>0.)
      c=mix(c,iceLight(iceSkin(vP.xz,vec2(0.),layerIce(vP.xz,b.x+vRawDepth,vRawDepth,mix(length(g.xy),min(length(g.xy),1.2),smoothstep(.01,.14,vPack.w)),vPack.x),max(.05,dist*.0015),0.,1),V,sh,vec3(0.),0.),rv);
  }
  if(uHeat.z>0.){
    float hot=excessAt(vP.xz,uHeat.w)*(1.-smoothstep(.01,.35,vRawDepth));
    c*=1.-.54*smoothstep(30.,380.,hot);
    c+=vec3(3.8,.48,.042)*smoothstep(450.,1230.,hot);
  }
  c=fog(c,vP); vec4 P=vPick;
  if(uTool>0&&P.w>.5){ float r=length(vP.xz-P.xz), wd=uR<1.?.014:max(.10,dist*.003); float ring=(1.-smoothstep(0.,wd,abs(r-uR)))+(uR<1.?.016:.10)*step(r,uR); c=mix(c,(uTool==1?vec3(1.5,.55,.12):uTool==2?vec3(.42,1.3,.32):vec3(.25,.9,1.7))*max(.35,dot(uAmbT,vec3(.6))+uSunC.g*.25),clamp(ring,0.,1.)*.8); }
  o=vec4(c,1.); }`;

// Тот же рисунок земли для плиток, под которыми есть пещеры и шахты: где порода вынута, земли нет
export const LAND_HOLE_F = LAND_F.replace('/*CAVE_HEAD*/', CAVE_GLSL).replace('/*CAVE_CUT*/', 'hole=caveAt(vP-vec3(0.,vDrift+.02,0.)); if(hole>.13) discard;');

/* ---------- вода ---------- */
export const WATER_F = `${COMMON}${ICE_GLSL}${CUT_GLSL}${SHADOW}${ROOM_GLSL}
uniform vec4 uHits[4];
uniform vec4 uPatch;in vec4 vPack;in vec3 vSilt; in vec3 vP,vAt; in vec2 vQ; in float vD,vH,vT; out vec4 o; in vec3 vBedFoam; in vec3 vRipple; uniform float uFlowClock; uniform sampler2D s0,s0a,s2a,s2,tLight,tScene,tDepth; uniform sampler2DArray tSlope; uniform mat4 viewMatrix,projectionMatrix; uniform vec4 uRes; uniform float uFin,uMix,uFlood,uFlH,uFn; uniform int uSSR,uTier; ${SEA_WAVES}${TSU}
// вблизи точки карты волн крупнее пикселя: гладкая выборка, иначе на воде видны прямоугольники
vec4 slopeAt(vec2 u, int k, float near){ vec4 a=texture(tSlope,vec3(u,float(k))); a.w=max(a.w-dot(a.xy,a.xy),0.)*(1.-near); if(near<.01) return a;
  vec2 p=u*uFn-.5, f=fract(p), i=p-f, f2=f*f, f3=f2*f, w0=(1.-3.*f+3.*f2-f3)/6., w1=(4.-6.*f2+3.*f3)/6., w3=f3/6., g0=w0+w1, g1=1.-g0, A=(i-.5+w1/g0)/uFn, B=(i+1.5+w3/g1)/uFn;
  vec3 b=(textureLod(tSlope,vec3(A.x,A.y,float(k)),0.).xyz*g0.x+textureLod(tSlope,vec3(B.x,A.y,float(k)),0.).xyz*g1.x)*g0.y+(textureLod(tSlope,vec3(A.x,B.y,float(k)),0.).xyz*g0.x+textureLod(tSlope,vec3(B.x,B.y,float(k)),0.).xyz*g1.x)*g1.y; a.xyz=mix(a.xyz,b,near); return a; }
uniform float uZN; float zlin(float d){ return 80000.*uZN/(40000.+uZN-(d*2.-1.)*(40000.-uZN)); }
vec2 rp(vec2 p){ return texture(tWaves,p).xy*2.-1.; }
// Непараллельные слои с плавным искажением разбивают повтор плиток.
// Явный уровень детализации работает и на границе мутного потока.
vec2 siltCloud(vec2 p,float lod){
  vec2 bend=textureLod(tNoise,p*.0017,max(0.,lod-9.20)).rg-.5;
  vec2 broad=mat2(.8,.6,-.6,.8)*(p+48.*bend);
  vec2 fine=mat2(.3846,-.9231,.9231,.3846)*(p+13.*bend.yx);
  float mass=textureLod(tNoise,broad*.0057,max(0.,lod-7.45)).r;
  float grain=textureLod(tNoise,fine*.0183,max(0.,lod-5.77)).g;
  return vec2(mix(mass,bend.x+.5,.29),grain);
}
void main(){ if(vD<.004) discard; vec4 room=roomAt(vP.xz); if(room.a>.5&&vP.y>room.r-.03&&vP.y<room.g+.3) discard; /* в доме своя вода */ float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist; vec2 uv=vQ/${W}+.5, q=vQ;
  float inl=smoothstep(.6,1.,vP.y)*(1.-smoothstep(0.,.1,vAt.z))*smoothstep(3.,1.8,vD), fade=1.-inl*smoothstep(.72,.95,dist/uFin); if(fade<.01) discard;
  vec4 a=mix(texture(s0a,uv),texture(s0,uv),uMix), g=mix(texture(s2a,uv),texture(s2,uv),uMix); float d=vD, fo=vBedFoam.y, se=g.w, li=texture(tLight,uv).x; vec2 vel=g.xy, sl=clamp(a.zw,-1.3,1.3)*smoothstep(0.,.12,d); if(li>.01) li*=mix(1.,treeShadow(vP,vec3(0.,1.,0.),3.),.85);
  // три масштаба океанских волн; дальние усредняются и превращаются в шероховатость
  // За километром мелкие гребни меньше пикселя. Цвет моря берём из неба
  // и рассеяния в воде, без трассировки отражений и выборок пены.
  vec2 footprint=fwidth(q);
  float horizon=uSub.w>0.?0.:smoothstep(890.,1250.,dist)*smoothstep(.55,.85,vAt.z)*smoothstep(5.,8.,d);
  vec3 farSea=vec3(0.);
  if(horizon>0.){
    vec3 refl=sky(normalize(vec3(-V.x,max(.055,V.y),-V.z)));
    vec3 ocean=vec3(.009,.051,.087)*(uAmbT+uSunC*max(0.,uSun.y)*li);
    vec2 broad=textureLod(tSlope,vec3(seaUV(q,0),0.),max(1.,log2(max(1.,length(footprint)*uFn/LS[0]))+.75)).xy;
    float glint=clamp(dot(broad,V.xz)*.55,-.055,.055);
    farSea=mix(ocean,refl,.062+.40*pow(1.-clamp(V.y,0.,1.),5.)+glint);
    if(horizon>=1.){o=vec4(fog(farSea,vP),1.);return;}
  }
  float var=0., ff=0.; vec2 pw=footprint; float px=max(pw.x,pw.y); vec2 os=vec2(0.); for(int k=0;k<3;k++){ if(vAt[k]<.002) continue; vec4 w=slopeAt(seaUV(q,k),k,smoothstep(1.2,.5,px*uFn/LS[k])); w.xy=unrot(w.xy,k); os+=w.xy*vAt[k]; var+=w.w*vAt[k]; ff=max(ff,w.z*vAt[k]*(k==0?1.:k==1?.5:.0)); }
  // течение: рябь плывёт с водой в две фазы
  float sp=length(vel), T_=2.4, p1=fract(uFlowClock/T_), p2=fract(uFlowClock/T_+.5), w=abs(p1*2.-1.), riv=1.-vAt.y; vec2 vc=vel*min(1.,3.2/max(sp,.01)); /* быстрее узор рвётся на лоскуты и мерцает */ vec2 f1=vc*(p1-.5)*T_, f2=vc*(p2-.5)*T_, rn=vec2(0.);
  if(riv>.02&&dist<500.){ vec2 r1=mix(rp((q-f1)*.083),rp((q-f2)*.083+.37),w), r2=mix(rp((q-f1)*.29+uFlowClock*.017),rp((q-f2)*.29+.71+uFlowClock*.017),w); rn=(r1*.75+r2*.62)*(.05+.22*smoothstep(.3,4.,sp)); if(uTier>1||(uTier>0&&dist<45.)) rn+=mix(rp((q-f1)*.93-uFlowClock*.03),rp((q-f2)*.93+.2-uFlowClock*.03),w)*.42*(.05+.12*smoothstep(.3,4.,sp))*(1.-smoothstep(20.,160.,dist)); rn*=riv*(1.+uRainy*.6)*(1.-smoothstep(250.,500.,dist)); }
  if(uWinter<.5&&uRainy>.05&&dist<70.){ for(int k=0;k<2;k++){ vec2 rq=q*(k==0?1.3:2.1)+float(k)*7.3, ic=floor(rq), fc=fract(rq)-.5; float h=fract(sin(dot(ic,vec2(12.98,78.23)))*43758.5), t=fract(uClock*1.1+h), r=length(fc-(vec2(h,fract(h*17.))-.5)*.4); rn+=normalize(fc+1e-4)*sin((r-t*.45)*48.)*smoothstep(.10,0.,abs(r-t*.45))*(1.-t)*.55*uRainy*(1.-dist/70.); } }
  if(dist<90.&&vAt.y>.01) os+=(rp(q*.21+uFlowClock*vec2(.021,.013))+rp(q*.53-uFlowClock*vec2(.017,.031)))*.075*vAt.y*(1.-smoothstep(30.,90.,dist)); // мелкая рябь у самой камеры
  float contact=smoothstep(.055,.30,d)*(1.-vT);
  rn+=vRipple.xy*(.22*contact);
  float unresolved=smoothstep(.45,3.4,px)*smoothstep(80.,490.,dist);
  var+=unresolved*.021;
  vec2 ts=sl*(1.-.68*unresolved)+(os+rn)*(1.-.92*unresolved); vec3 n=normalize(vec3(-ts.x,1.,-ts.y)); float nv=min(dot(n,V),1.); if(nv<.04){ n=normalize(n+V*(.05-nv)); nv=.05; }
  float al2=2.*var+.0012+riv*.0015, F=.02+.98*pow(1.-nv,5.*exp(-1.2*sqrt(var)))/(1.+18.*var); F*=smoothstep(0.,.08,d);
  // преломление: дно видно сквозь смещённую поверхность
  vec2 suv=gl_FragCoord.xy*uRes.zw; float zv=-(viewMatrix*vec4(vP,1.)).z, dz=zlin(texture(tDepth,suv).r)-zv; vec2 off=(viewMatrix*vec4(n.x,0.,n.z,0.)).xy*clamp(min(d,dz),0.,2.5)*.32/max(zv,1.); off.x*=uRes.y/uRes.x;
  vec2 ru=clamp(suv+off,uRes.zw,1.-uRes.zw); float zr=zlin(texture(tDepth,ru).r); if(zr<zv){ ru=suv; zr=zv+max(dz,0.); }
  // муть лежит струями и клубами и плывёт с настоящей скоростью воды
  // Два масштаба взвеси. Координаты привязаны к миру, скорость
  // смещает только локальную пробу, без поворота всей карты вокруг нуля.
  vec2 sediment=vec2(.5);
  if(se>.0015){
    float phase=fract(uFlowClock/5.), blend=abs(2.*phase-1.);
    blend=blend*blend*(3.-2.*blend);
    vec2 drift=vel*min(1.,5./max(sp,.01))*5.;
    vec2 a1=q-drift*(phase-.5), a2=q-drift*(fract(phase+.5)-.5);
    float lod=log2(max(.01,px)*256.);
    sediment=mix(siltCloud(a1,lod),siltCloud(a2,lod),blend);
    float variation=mix(sediment.x,sediment.y,.32);
    se*=1.+.72*(variation-.5)*smoothstep(.0015,.006,se);
  }
  float clot=sediment.x;
  float path=max(zr-zv,0.)*dist/zv, turb=mud(se)*.97, dpt=min(d,path); vec3 bot=texture(tScene,ru).rgb;
  vec3 ab=mix(vec3(.30,.062,.046),vec3(.9,1.15,1.7),turb*turb+turb*.4)+vec3(.42,.13,.17)*inl; float lp=min(path+dpt*.7,400.);
  vec3 tr=exp(-ab*lp); vec3 Ls=uSunC*max(uSun.y,.02)*(.25+.75*li)+uAmbT*.9;
  vec3 scC=mix(mix(vec3(.011,.105,.112),vec3(.0035,.034,.062),smoothstep(1.,26.,lp))*mix(vec3(1.),vec3(1.3,.60,.50),inl),vSilt,turb); vec3 body=bot*tr+scC*Ls*(1.-exp(-(ab*.6+.10)*lp));
  // солнце просвечивает гребни волн бирюзовым
  float cr=max(vH,0.)*mix(.7,1.,smoothstep(.02,.35,length(ts))), wrap=pow(max(dot(-V,normalize(uSun+vec3(0.,.15,0.)))*.5+.5,0.),2.5); body+=vec3(.010,.135,.112)*(uSunC*(wrap*.9+.12)+uAmbT*.25)*min(cr,1.6)*(1.-smoothstep(300.,1600.,dist)*.6)*li*(1.-turb);
  // На глубине меньше видны дно и светлая взвесь. Оставляем цвет мелководья у берега.
  float riverMask=smoothstep(.4,2.,vBedFoam.x)*(1.-smoothstep(.0,.15,vAt.z))*(1.-turb);
  float pool=riverMask*smoothstep(.35,4.8,d);
  body=mix(body,body*vec3(.44,.52,.75)+vec3(.001,.007,.015)*Ls,pool);
  // Зелёная отмель и более тёмная вода на глубине.
  float shallows=riverMask*smoothstep(.03,.46,d)*(1.-smoothstep(.7,2.7,d));
  body=mix(body,body*vec3(.63,1.08,.92)+vec3(.0,.032,.022)*Ls,shallows);
  body*=mix(vec3(1.),vec3(.72,.78,.90),pool);
  // отражение: сцена на экране, затем небо
  vec3 R=reflect(-V,n); R.y=max(abs(R.y),.004)+sqrt(var)*.45; R=normalize(R); vec3 rc=sky(R); if(inl>0.) rc=mix(rc,vec3(.055,.085,.030)*(uSunC*.35*max(uSun.y,.1)+uAmbT*.7),inl*smoothstep(.8,2.5,vBedFoam.x)*smoothstep(.30,.04,R.y)*.85); // вокруг озера лес и холмы, а не открытое небо
 
  if(uSSR>0&&F>.035&&dist<420.){ float t=.4+dist*.012, ok=0., pt=0.; vec3 hit=vec3(0.); t*=1.-.08*unresolved; float gr=pow(300./t,1./float(uSSR)); vec4 M0=projectionMatrix*(viewMatrix*vec4(vP,1.)), M1=projectionMatrix*(viewMatrix*vec4(R,0.));
    for(int i=0;i<32;i++){ if(i>=uSSR) break; vec4 c=M0+M1*t; if(c.w<.2) break; vec2 u=c.xy/c.w*.5+.5; if(u.x<0.||u.x>1.||u.y<0.||u.y>1.) break; float z=zlin(texture(tDepth,u).r);
      if(c.w>z&&z>zv*.55){ float A=pt,B=t; for(int k=0;k<4;k++){ float m=.5*(A+B); vec4 cc=M0+M1*m; u=cc.xy/cc.w*.5+.5; z=zlin(texture(tDepth,u).r); if(cc.w>z) B=m; else A=m; c=cc; } if(c.w-z<max(.6,t*.05)&&z<9000.&&uCam.y+(vP.y+R.y*B-uCam.y)*z/c.w>vP.y-.6){ /* дно под водой не отражается */  vec2 eg=smoothstep(vec2(0.),vec2(.22,.07),u)*smoothstep(vec2(1.),vec2(.78,.93),u); ok=eg.x*eg.y; hit=texture(tScene,u).rgb; break; } }
      pt=t; t*=gr; } rc=mix(rc,hit,ok*(1.-smoothstep(220.,420.,dist))*(1.-smoothstep(.02,.10,var))); }
  // блик по распределению наклонов волн
  vec3 H_=normalize(V+uSun); float nh=max(dot(n,H_),1e-3), t2=(1.-nh*nh)/(nh*nh), D=exp(-t2/al2)/(3.14159*al2*nh*nh*nh*nh); float spec=D*(.02+.98*pow(1.-clamp(dot(H_,V),0.,1.),5.))/(4.*max(nv,.12)); vec3 sunS=uSunC*min(spec*1.7,mix(16.,1.1,unresolved))*mix(1.,.35,riv)*li*(1.-uRainy)*smoothstep(.02,.25,d);
  // пена кружевом
  float cover=max(fo*.98,smoothstep(.30,.02,d)*smoothstep(1.6,.6,vP.y)*.62); cover=max(cover,smoothstep(.10,.95,ff)*mix(.8,.28,smoothstep(120.,900.,dist))); float thick=smoothstep(.20,.55,se); F*=1.-.7*thick; vec3 c=body*(1.-F)+rc*F+sunS*(1.-.8*thick);
  if(thick>0.){ vec3 gn=normalize(n+vec3(clot-.5,0.,sediment.y-.5)*.84); c=mix(c,vSilt*mix(.42,1.05,smoothstep(.25,.75,clot))*(uSunC*max(dot(gn,uSun),0.)*(.2+.8*li)+uAmbT*.9)*.8+rc*F*.6,thick*.92*smoothstep(0.,.1,d)); } // грунта больше, чем воды: густая комковатая грязь без прозрачности и бликов
  float rim=contact*clamp(vRipple.z,0.,1.);
  c*=1.-.32*contact*clamp(-vRipple.z,0.,1.);
  c=mix(c,vec3(.62,.86,.91)*Ls,.48*rim);
  cover=max(cover,.72*rim);
  // струи: шум размазан вдоль течения, поэтому видно, куда и как быстро бежит вода
  vec2 v2=vel*min(1.,2.6/max(sp,.01)), g1=v2*(p1-.5)*1.5, g2=v2*(p2-.5)*1.5; float str=0., lic=-1., thin=smoothstep(5.,.6,d)*smoothstep(-.6,.6,vBedFoam.x);
  // Полосы пузырьков вытягиваются вдоль скорости. Обе фазы движутся вместе с рябью.
  float current=riverMask*smoothstep(.35,3.,sp)*smoothstep(.05,.45,d)*(1.-smoothstep(90.,220.,dist));
  if(current>0. && uTier>0){
    vec2 dr=vel/max(sp,.01)*mix(.19,.38,smoothstep(1.,6.,sp));
    for(int k=-2;k<=2;k++){
      vec2 e=q+dr*float(k);
      str+=mix(texture(tNoise,(e-f1)*.145).g,texture(tNoise,(e-f2)*.145+.37).g,w);
    }
    lic=str*.2;
    float trail=smoothstep(.54,.72,lic)*current;
    c=mix(c,vec3(.42,.66,.69)*Ls,trail*(.045+.095*thin+.105*smoothstep(.06,.35,length(sl))));
    cover=max(cover,trail*thin*.54);
  }
  // Закручиваем рисунок пены по местному вращению скорости.
  vec2 dx=dFdx(q),dy=dFdy(q),vx=dFdx(vel),vy=dFdy(vel);
  float det=dx.x*dy.y-dy.x*dx.y;
  float spin=(vx.y*dy.y-vy.y*dx.y+vx.x*dy.x-vy.x*dx.x)/(abs(det)<1e-7?1.:det);
  vec2 turn=vec2(-vc.y,vc.x)*clamp(spin,-.65,.65);
  f1+=turn*(p1-.5)*(p1-.5);f2+=turn*(p2-.5)*(p2-.5);
  // реки: белая вода на перепадах и живая кромка у берега
  float fast=smoothstep(.7,3.,sp); cover=max(cover,smoothstep(1.2,2.2,vBedFoam.x+d+1.)*max(smoothstep(.10,.42,length(sl))*fast*.5,smoothstep(.20,.03,d)*(.10+.50*fast)));
  // Пена на набегающей стороне камня. Скорость поперёк склона задаёт силу удара.
  float bank=smoothstep(.55,1.8,vBedFoam.x)*(1.-smoothstep(.16,1.28,d))*smoothstep(.01,.12,d);
  float impact=smoothstep(.08,1.65,dot(vel,a.xy));
  float breaker=bank*fast*(.16+.61*impact)*(1.-smoothstep(110.,240.,dist));
  cover=max(cover,breaker);
  cover=min(cover,mix(1.-.35*smoothstep(.5,2.,vBedFoam.x),.60,smoothstep(1.5,6.,d)));
  // На зимней реке между полосами пены видна движущаяся вода.
  cover*=1.-.32*uFreeze*smoothstep(.35,1.5,vBedFoam.x)*(1.-.55*impact);
  g1=mix(g1,f1,current); g2=mix(g2,f2,current);
  // Поток цунами на суше: пена лежит рваными полосами по ходу волны, а не ровным ковром
  if(uFlood>.01&&vT<.99&&dot(uTs.xy,uTs.xy)>.5){ vec2 e=vec2(dot(q,vec2(-uTs.y,uTs.x)),dot(q,uTs.xy)-uFlowClock*6.); float k1=texture(tNoise,e*vec2(.011,.0031)).r, k2=texture(tNoise,e*vec2(.037,.012)+.3).g; cover*=mix(1.,.25+1.15*smoothstep(.30,.68,k1*.6+k2*.4),uFlood*(1.-vT)*(1.-.85*smoothstep(.10,.34,length(sl)))); /* крутой вал впереди остаётся белым */ }
  cover*=1.-max(.92*thick,.4*turb*(1.-uFlood)*smoothstep(0.,2.,vBedFoam.x));
  if(cover>.01){ vec2 q0=q; float s1_=.115,s2_=.43; vec4 A1=texture(tMat,vec3((q-g1)*s1_,5.)), A2=texture(tMat,vec3((q-g2)*s1_+.43,5.)), B1=texture(tMat,vec3((q-g1)*s2_+.2,5.)), B2=texture(tMat,vec3((q-g2)*s2_+.7,5.)); float ft=mix(A1.z,A2.z,w)*.62+mix(B1.z,B2.z,w)*.38; vec2 fb=mix(B1.xy,B2.xy,w)*2.-1.;
    if(dist<30.&&uTier>0){ vec4 C1=texture(tMat,vec3(mat2(.8,.6,-.6,.8)*(q-g1)*1.45,5.)); float nr=1.-smoothstep(12.,30.,dist); ft=mix(ft,ft*.62+C1.z*.38,nr); fb+=(C1.xy*2.-1.)*nr; } // пузыри вблизи
 if(lic>=0.) ft=mix(ft,lic,.36*current); /* на реке пена тянется струями, а не сеткой */ float fd=mix(smoothstep(200.,1000.,dist),smoothstep(70.,360.,dist),uFlood*(1.-vT)); ft=mix(ft,mix(textureLod(tNoise,q*.0045,0.).r*.5+.22,texture(tNoise,q*.019).g*.38+texture(tNoise,q*.071).r*.34+.02,uFlood*(1.-vT)),fd);
    float fm=smoothstep(1.-cover,1.-cover*.62+.10,ft+.10)*smoothstep(0.,.12,cover)*(.5+.5*smoothstep(0.,.7,cover))*smoothstep(.003,.05,d); fm=mix(fm,cover*cover*.8,fd*(1.-smoothstep(0.,.5,fo))); vec3 fc=mix(vec3(.80,.83,.84),vec3(.12)+vSilt*2.7,turb*.75)*(.62+.5*ft)*(.82+.4*texture(tNoise,q*.021).r)*(uSunC*max(dot(normalize(n+vec3(fb.x*.9,1.,fb.y*.9)),uSun),0.)*(.15+.85*li)+uAmbT*.95); c=mix(c,fc,clamp(fm,0.,1.)); }
  // Взвесь мелких пузырьков под гребнем видна и между участками пены.
  float aeration=max(breaker*.45,fo*fast*smoothstep(.06,.42,length(sl))*.36);
  c=mix(c,vec3(.38,.64,.66)*Ls,clamp(aeration,0.,.36)*(1.-turb)*smoothstep(.55,2.,vBedFoam.x));
  // Струи идут по спуску. Поперечный уклон стенки не создаёт падения.
  float drop=max(0.,-dot(a.zw,vel)/max(sp,.05));
  float fall=smoothstep(.13,.68,drop)*smoothstep(.52,2.6,sp)*riverMask
    *smoothstep(.008,.06,d)*(1.-smoothstep(95.,205.,dist));
  if(fall>.001){
    // Тонкие струи движутся вместе с рябью. Основной цвет воды
    // виден и на крутом участке, плотная пена остаётся у подножия.
    vec2 grainUV=q*.19+vP.y*vec2(.018,.027);
    float detail=mix(texture(tNoise,grainUV-f1*.19).r,
                     texture(tNoise,grainUV-f2*.19+.37).r,w);
    float ribbon=smoothstep(.44,.75,mix(detail,lic<0. ? detail : lic,.28));
    float churn=smoothstep(.28,.85,fo)*smoothstep(.08,.42,d);
    c=mix(c,vec3(.68,.85,.89)*Ls,fall*(.025+.17*ribbon+.065*churn));
  }
  if(uWinter>.5&&vPack.y>.001)c=mix(snowRunoff(c,vQ-f1,vPack.y,Ls),snowRunoff(c,vQ-f2,vPack.y,Ls),w);
  float slab=0.;
  if(uFreeze>.5){
    // Глубина из симуляции, без волн, прогиба плиты и продления берега.
    float solid;vec3 open_=c;float ripe=plates(vQ,vPack.x/max(uPatch.w,.01))*smoothstep(.02,.2,uPatch.w); c=mix(c,bankSlush(c,vQ,vBedFoam.z,vBedFoam.x,sp,li,solid),ripe); slab=solid*smoothstep(.004,.012,d)*ripe;
    float h=visibleIce(vQ,vBedFoam.x+vBedFoam.z,vBedFoam.z,mix(sp,min(sp,1.2),smoothstep(.01,.14,vPack.w)),vPack.x);
    if(h>0.){
      // Взгляд проходит сквозь лёд: трещины и пузыри внутри смещаются с толщиной и углом.
      vec2 shift=iceShift(V,h);
      int layers=uTier>1?3:uTier>0?2:1;
      bool close=cutsNear(vQ);
      Cut rim=Cut(9.,vec2(1.,0.),0.);
      float gap=hollow(vQ);
      if(close)rim=cutAt(vQ);
      // Кромку даёт точная линия, а дальше от неё карта полыней.
      bool edge=rim.code>.8&&abs(rim.d)<.032;
      bool hole=edge?rim.d>0.:gap>.5;
      float soak=smoothstep(.02,.35,vPack.w);vec2 ring=vec2(0.);
      for(int j=0;j<4;j++){
        vec4 hit=uHits[j];
        if(hit.z>40.)continue;
        vec2 delta=vQ-hit.xy;float r=length(delta);
        soak=max(soak,(1.-smoothstep(hit.w*.7,hit.w*1.35,r+.7*(texture(tNoise,vQ*.21).r-.5)))*smoothstep(0.,.7,hit.z));
        // Круги от удара гаснут, остаётся лёгкое колыхание.
        ring+=delta/max(r,.05)*sin(r*11.-hit.z*7.)*.30*exp(-hit.z*.8)*(1.-smoothstep(hit.w,hit.w+2.,r));
      }
      if(!hole){
        slab=max(slab,smoothstep(.004,.025,d)*ripe);
        Ice skin=iceSkin(vQ,shift,h,px,soak,layers);
        vec3 crack=iceCracks(vQ,shift,px,uTier>0?3:1,false);
        skin.al=mix(skin.al,vec3(.25,.52,.60),min(crack.y,1.)*.62*(1.-.72*skin.snow));
        skin.al=mix(skin.al,vec3(.34,.56,.63),crack.z*.14*(1.-skin.snow));
        skin.al=mix(skin.al,mix(vec3(.80,.94,1.),vec3(.16,.34,.44),skin.snow),crack.x*.88);
        float lip=edge?1.-smoothstep(.003,.014,-rim.d):0.;
        skin.al=mix(skin.al,vec3(.84,.95,1.),lip*.8);
        skin.slope-=1.06*(vQ-uFlex.xy)*bow(vQ);
        float run=powder(vQ,dist); skin.al=mix(skin.al,vec3(.74,.82,.90),run*.75); skin.snow=max(skin.snow,run*.8);
        // Тёмная щель в глубине, светлые сколы по сторонам.
        float split=close&&rim.code>.40&&rim.code<.60?(1.-smoothstep(.004,.014+px*.68,abs(rim.d)))*(1.-smoothstep(.035,.10,px)):0.;
        skin.al=mix(skin.al,vec3(.033,.116,.155),split*.86);
        c=mix(open_,iceLight(skin,V,li,rc,uSSR>0?.28:0.),ripe); // молодой лёд сперва прозрачный
      }else{
        // Под льдом темно: свет доходит только через сам пролом. Стенку льда ищем вдоль взгляда вниз.
        float wall=0.,lip=edge?1.-smoothstep(.002,.009,rim.d):0.;
        if(close)for(int k=1;k<=5;k++){float t=float(k)/5.;if(hollow(vQ+shift*t)<.5){wall=1.-(t-.2);break;}}
        ring+=(rp(vQ*.33+uClock*.05)+rp(vQ*.71-uClock*.07))*.045;
        vec3 wn=normalize(vec3(-ring.x,1.,-ring.y)),Rw=reflect(-V,wn);Rw.y=max(abs(Rw.y),.01);
        float Fw=.02+.98*pow(1.-clamp(dot(wn,V),0.,1.),5.);
        c=mix(vec3(.0015,.012,.019)*Ls+body*.07,sky(Rw),Fw);
        c+=uSunC*li*pow(max(dot(wn,normalize(V+uSun)),0.),420.)*1.6;
        vec3 lightIce=uAmbT+uSunC*li*max(0.,uSun.y);
        vec3 face=mix(vec3(.010,.085,.115),vec3(.20,.56,.64),wall*wall);
        face*=.60+.80*texture(tNoise,vec2(vQ.x+vQ.y,wall*.12)*1.7).r;
        face=mix(face,vec3(.82,.94,1.),lip);
        c=mix(c,face*lightIce,max(lip,smoothstep(.0,.06,wall)));
        float young=clamp((1.-gap)/.45,0.,1.);
        if(young>.01&&!(edge&&rim.d<.002))c=youngIce(c,vQ,shift,V,young,h,px,layers,li,rc);
      }
    }
  }
  if(uFreeze>.5&&slab<.01&&dist<1200.){
    float steep=smoothstep(.42,.80,length(sl))*smoothstep(1.2,2.4,vBedFoam.x)*smoothstep(.03,.16,d)*(1.-vT)*smoothstep(.1,.35,vPack.x);
    steep*=1.-smoothstep(1.3,3.5,sp); // ледяные столбы остаются у тихих краёв
    if(steep>.01)c=iceFall(c,vP,sl,V,vPack.x,px,li,sp,steep);
  }
  if(uSub.w>0.&&uCam.y<vP.y){ // смотрим из-под воды
    float hb=uFreeze>.5?visibleIce(vQ,vBedFoam.x+vBedFoam.z,vBedFoam.z,mix(sp,min(sp,1.2),smoothstep(.01,.14,vPack.w)),vPack.x):0.;
    c=iceBelow(vQ,V,max(hb,.02),hb>0.?hollow(vQ):1.,px,li,cutsNear(vQ)?1.:0.);
    o=vec4(fog(c,vP),1.);return;
  }
  // На зимнем склоне тонкая плёнка частично скрыта снегом.
  // Покрытие берём до подъёма сетки, глубину у пересечения — из кадра.
  float opacity=max(slab,smoothstep(.004,mix(.045,.15,smoothstep(1.,2.5,vBedFoam.x)*(1.-fall)),d));
  float bankSnow=uWinter*smoothstep(.4,1.5,vBedFoam.x)*(1.-smoothstep(.14,.38,vBedFoam.z));
  float filmCover=smoothstep(.026,.090,vBedFoam.z);
  float contactFade=smoothstep(0.,clamp(.04+.35*px,.04,.22),max(dz,0.));
  opacity*=mix(1.,filmCover*contactFade,bankSnow);
  c=fog(mix(c,farSea,horizon),vP);
  o=vec4(mix(texture(tScene,suv).rgb,c,opacity*fade),1.);
}`;

export const SKY_V = `in vec3 position; uniform mat4 viewMatrix,projectionMatrix; out vec3 vD_; void main(){ vD_=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`;
export const SKY_F = `${COMMON} uniform float uNight; in vec3 vD_;
float stars(vec3 d){ vec3 a=abs(d); vec2 u=a.y>a.x&&a.y>a.z?d.xz/a.y:a.x>a.z?d.yz/a.x+3.:d.xy/a.z+7.; u*=46.; vec2 i=floor(u), f=fract(u)-.5; float h=fract(sin(dot(i,vec2(12.98,78.23)))*43758.5), k=fract(h*91.7); vec2 o=(vec2(fract(h*17.3),fract(h*53.1))-.5)*.7; float r=length(f-o); return step(.74,h)*smoothstep(.10,.015,r)*(.15+k*k*k*2.2)*(.75+.25*sin(uClock*(2.+4.*k)+h*90.)); }
 out vec4 o; void main(){ vec3 d=normalize(vD_); d.y=max(d.y,0.); vec4 s=skyMap(d); float m=dot(d,uSun); vec3 c=s.rgb; if(uNight>.01) c+=stars(d)*vec3(.75,.85,1.)*.20*uNight*s.a*(1.-uRainy)*smoothstep(.02,.25,d.y)+vec3(.9,.95,1.)*s.a*(1.-uRainy)*uNight*smoothstep(.99972,.99980,m)*(.75+.25*texture(tNoise,d.xy*9.).r); c+=uSunC*s.a*(1.-uRainy)*(1.-uNight*.8)*(smoothstep(.99990,.99996,m)*22.+.05*pow(max(m,0.),900.)); if(uStorm>.002) c=whiteout(c,d,mix(400.,70.,smoothstep(.0,.8,d.y))); if(uSub.w>0.) c=murk(c,300.,vD_.y/length(vD_)); o=vec4(c,1.); }`;

/* ---------- деревья, кусты, валуны ---------- */
// aE: u, v, вид. 0 кора, 1 еловая лапа, 2 пальмовый лист, 3 листва, 4 дальняя ель
export const TREE_V = (sh) => `${PREC}
in vec3 position,normal,color,aE; in vec4 aT; in float aB; uniform mat4 viewMatrix,projectionMatrix,uShM; uniform sampler2D tH,tG,tGa,tWind,tNoise,tWash; uniform float uMixG; uniform vec4 uTs; uniform vec4 uWind; uniform vec2 uGO; uniform float uClock; uniform int N; uniform vec3 uCam; uniform float uWinter,uLoad; uniform vec3 uYear; uniform vec3 uBare[8]; uniform int uBareN;
out vec3 vP,vN,vC; out vec3 vE; out float vY,vLoad;
void main(){ ivec2 c=ivec2((aT.xy/${W}+.5)*float(N)); vec4 h=texelFetch(tH,c,0);
  float lost=aB-h.y, lean=smoothstep(.7,2.,abs(lost)); float dead=mix(texelFetch(tGa,c,0).z,texelFetch(tG,c,0).z,uMixG), fall=smoothstep(.02,.72,dead); fall*=fall; float gone=1.-max(smoothstep(3.2,4.4,abs(lost)),smoothstep(.80,.98,dead)); // вода валит деревья по ходу волны и уносит
  float s=sin(aT.w),k=cos(aT.w); vec3 p=position*aT.z*gone, n=normal; p.xz*=.85+.3*fract(aT.w*3.7);
  vec2 wv=textureLod(tWind,aT.xy/${W}+.5,0.).xy*uWind.z; float ws=length(wv), gu=textureLod(tNoise,(aT.xy-uGO)*.0062,0.).r, gust=min(.35+ws*(.35+gu*.9),2.6);
  float ash=textureLod(tWash,aT.xy/${W}+.5,0.).w, ch=smoothstep(.12,.40,ash+(fract(aT.w*5.7)-.5)*.16); if(ash>.56) p*=0.; // огонь съедает листву и чернит ствол, лава забирает дерево целиком
  if(ch>0.&&aE.z>.5){ float hv=fract(sin(float(gl_VertexID/3)*12.9898+aT.x)*43758.55); if(hv<ch*(aE.z>3.5?.55:1.05)) p*=0.; }
  vLoad=0.;
  if(uWinter>.5&&aE.z>.5){ // снег на ветках: порывы его сдувают, осыпавшееся дерево стоит зелёным, лапа без груза поднимается
    vLoad=uLoad*(1.-.24*smoothstep(1.4,3.,ws))*(.82+.36*fract(aT.w*9.1));
    for(int i=0;i<8;i++){ if(i>=uBareN)break; if(distance(uBare[i].xy,aT.xy)<.2)vLoad*=uBare[i].z; }
    p.y-=(aE.z<1.5?aE.x*aE.x*.30:aE.z<2.5?aE.y*aE.y*.35:.06)*vLoad*aT.z;
  }
  if(aE.z>.5) p.y+=(aE.z>2.5&&aE.z<3.5?.5:aE.x)*sin(uClock*2.3+position.x*2.+position.z*3.+aT.x)*.06*gust;
  float hy=max(p.y,0.), a=lean*1.45, sa=sin(a), ca=cos(a); p.xy=vec2(p.x*ca+p.y*sa,p.y*ca-p.x*sa); n.xy=vec2(n.x*ca+n.y*sa,n.y*ca-n.x*sa);
  p.xz=vec2(p.x*k+p.z*s,p.z*k-p.x*s); n.xz=vec2(n.x*k+n.z*s,n.z*k-n.x*s);
  if(fall>0.&&lean<.5){ vec2 d=dot(uTs.xy,uTs.xy)>.5?uTs.xy:vec2(k,s), q=vec2(-d.y,d.x)*(fract(aT.w*3.3)-.5)*.6; d=normalize(d+q); float A=fall*1.50, SA=sin(A), CA=cos(A), al=dot(p.xz,d), an=dot(n.xz,d); p.xz+=d*(al*(CA-1.)+p.y*SA); p.y=p.y*CA-al*SA; n.xz+=d*(an*(CA-1.)+n.y*SA); n.y=n.y*CA-an*SA; hy*=1.-fall; }
  float sw=sin(uWind.w*1.15+aT.x*.7+aT.y*.4), be=min(ws*(.25+gu*1.15+.22*sw)*.022*hy*hy,.5*hy)*(1.-lean); p.xz+=wv/max(ws,.01)*be+vec2(-wv.y,wv.x)*sin(uWind.w*.9+aT.x)*.0018*ws*hy*hy*(1.-lean); p.y-=be*be/(2.*max(hy,1.)); // крона клонится по ветру, порыв проходит волной
  vP=p+vec3(aT.x,h.y-.15,aT.y); vN=n; vE=aE; vY=position.y; vC=color*(.75+.45*fract(aT.w*7.3))*mix(vec3(1.),vec3(1.25,1.02,.70),fract(aT.w*5.1));
  if(aE.z>2.5&&aE.z<3.5){ float q=fract(aT.w*11.3), turn=smoothstep(q*.45,q*.45+.5,uYear.x), l=dot(vC,vec3(.35,.55,.1)); vec3 hue=q<.45?vec3(3.3,2.05,.22):q<.75?vec3(3.6,1.25,.14):vec3(3.9,.62,.18); vC=mix(vC,hue*l,turn*.92); vC=mix(vC,vC*vec3(.92,1.12,.84),uYear.z); }
  if(ch>0.) vC*=mix(vec3(1.),aE.z<.5?vec3(.13,.12,.12):vec3(.16,.09,.06),smoothstep(0.,.45,ch));
  gl_Position=${sh ? 'uShM' : 'projectionMatrix*viewMatrix'}*vec4(vP,1.); }`;
const LEAF = `uniform sampler2DArray tMat;
float leafA(vec3 e, float y, out float q){ q=.6; if(e.z<.5) return 1.;
  if(e.z<1.5){ float half_=(1.-e.x)*.86+.10, v=abs(e.y); vec2 c=vec2(e.x*3.1-v*.6,e.y*1.1); float nd=texture(tMat,vec3(c+y*.37,2.)).z; q=nd; float f=abs(fract(e.x*13.-v*2.1)-.5)*2.; float tw=1.18-f*1.25+max(0.,.13-v)*7.+(nd-.5)*.9; return min((half_-v)*3.4+.35+(nd-.5)*.7, tw); }
  if(e.z<2.5){ float f=abs(fract(e.y*17.-e.x*1.7)-.5)*2.; q=.35+.5*f*(1.-e.x*.5); return e.x<.10?1.:1.45-e.x*.62-f; }
  if(e.z<3.5){ vec4 l=texture(tMat,vec3(e.xy,6.)); q=l.z*.6+l.w*.45; return (l.z-.30)*5.+.5; }
  float n=texture(tMat,vec3(e.y*.9,e.x*.35+y*.05,2.)).z; q=n; return e.x>.55?1.05-(e.x-.55)*2.4+(n-.35)*1.6:1.; }`;
export const TREE_F = `${COMMON}${SHADOW}${LEAF} in vec3 vP,vN,vC; in vec3 vE; in float vY,vLoad; out vec4 o; uniform sampler2D tLight; uniform int uMS;
void main(){ float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist, n=normalize(vN+vec3(0.,1e-3,0.)), al=vC; float q, a=leafA(vE,vY,q);
  // Шапка снега закрывает просветы между иголками и лежит комками, края лапы остаются зелёными.
  float cap=0.,lump=.5,lift=0.;
  if(vLoad>.01){
    vec2 k=vP.xz+vP.y*vec2(.43,.31);float n1=texture(tNoise,k*.33).r,n2=texture(tNoise,k*1.15).g;lump=n1*.55+n2*.45;
    float rim=vE.z<1.5?1.05*((1.-vE.x)*.86+.10-abs(vE.y))-.10:vE.z<2.5?.34-.42*abs(vE.x):vE.z<3.5?.08:.12;
    lift=lump+min(rim,.30)+.30*(n.y-.6)+(vLoad-1.)*.62;
    cap=smoothstep(.47,.56,lift);
    if(vE.z<1.5||vE.z>3.5)a=max(a,smoothstep(.50,.62,lift)*step(-.02,rim));
  }
  float cut=.5-smoothstep(30.,260.,dist)*.28;
  if(uMS>0){ a=clamp((a-cut)/max(fwidth(a),.02)+.5,0.,1.); if(a<.04) discard; } else { if(a<cut) discard; a=1.; }
  float ao=1., tr=0.;
  if(vE.z<.5){ vec4 b=texture(tMat,vec3(vE.x,vY*.35,4.)); al*=.45+.95*b.z; vec3 t=normalize(vec3(n.z,0.,-n.x)); n=normalize(n+t*(b.x*2.-1.)*.9+vec3(0.,(b.y*2.-1.)*.6,0.)); ao=.5+.5*smoothstep(-.2,1.4,vY); }
  else { al*=.50+.95*q; tr=vE.z<1.5?.45:vE.z<2.5?.9:vE.z<3.5?.85:.25; ao=vE.z<1.5?.55+.6*vE.x:vE.z<2.5?.95:vE.z<3.5?.50+.65*smoothstep(.0,1.1,length(vN)):.7+.45*vE.x; }
  if(cap>.01){
    // Толщина комка видна по свету: верх светлый, кромка синеет.
    float body=smoothstep(.50,.80,lift);vec2 g=vec2(dFdx(lift),dFdy(lift));
    al=mix(al,mix(vec3(.40,.50,.66),vec3(.76,.81,.88),body)*(.80+.40*lump),cap);
    n=normalize(mix(n,normalize(vec3((lump-.5)*2.2,1.15,(texture(tNoise,vP.zx*.9).g-.5)*2.2)+n*.45),cap*.85));
    tr*=1.-.8*cap;ao=mix(ao,.72+.40*body,cap*.7);
  }
  float li=texture(tLight,vP.xz/${W}+.5).x; if(li>.01) li*=treeShadow(vP,n*.6,2.5); float nl=dot(n,uSun), dif=vE.z<.5?max(nl,0.):max(nl*.68+.32,0.); float back=pow(max(dot(-V,uSun),0.),3.)*tr;
  vec3 c=al*(uSunC*dif*li+(amb(n)+uSunC*vec3(.050,.060,.022))*ao*1.25+fireLit(vP,n)); c+=al*vec3(1.25,1.15,.45)*uSunC*back*li*.9;
  if(vE.z>.5){ vec3 H_=normalize(V+uSun); c+=uSunC*li*pow(max(dot(n,H_),0.),18.)*.035+sky(vec3(0.,1.,0.))*pow(1.-clamp(dot(n,V),0.,1.),4.)*.03*ao; } else c*=1.;
  o=vec4(fog(c,vP),a); }`;
export const TREE_S = `${PREC}${LEAF} in vec3 vE; in float vY; out vec4 o; void main(){ float q; if(leafA(vE,vY,q)<.42) discard; o=vec4(1.); }`;

export const ROCK_V = (sh) => `${PREC} in vec3 position,normal; in vec4 aT; in vec4 aS; uniform mat4 viewMatrix,projectionMatrix,uShM; uniform sampler2D tH,s0; uniform int N; out vec3 vP,vN,vO; out float vK; flat out float vM;
void main(){ vM=floor(aS.y/4.); vec3 sz=vec3(aS.x,aS.y-4.*vM,aS.z); vec2 uv=aT.xy/${W}+.5; vec2 q=uv*float(N)-.5, f=fract(q); ivec2 k=ivec2(floor(q)); float h=mix(mix(texelFetch(tH,k,0).y,texelFetch(tH,k+ivec2(1,0),0).y,f.x),mix(texelFetch(tH,k+ivec2(0,1),0).y,texelFetch(tH,k+1,0).y,f.x),f.y); float s=sin(aT.w),c=cos(aT.w); vec3 p=position, n=normal; if(aS.w!=0.){ float cr=cos(aS.w), sr=sin(aS.w); p.yz=vec2(p.y*cr-p.z*sr,p.y*sr+p.z*cr); n.yz=vec2(n.y*cr-n.z*sr,n.y*sr+n.z*cr); } p*=sz*aT.z; n=normalize(n/sz); /* aS.w: насколько камень прокатился */ vO=p+aT.w*3.; p.xz=vec2(p.x*c+p.z*s,p.z*c-p.x*s); n.xz=vec2(n.x*c+n.z*s,n.z*c-n.x*s);
  vec2 g=clamp(textureLod(s0,uv,0.).xy,-1.,1.); p.y+=dot(g,p.xz)*.8; vK=p.y/aT.z; vP=p+vec3(aT.x,h+aT.z*(sz.y*mix(.20,.55,smoothstep(1.2,1.8,sz.y))-.30*min(length(g),1.)),aT.y); vN=n; gl_Position=${sh ? 'uShM' : 'projectionMatrix*viewMatrix'}*vec4(vP,1.); }`;
// Камень из рук: высоту знает его тело, под склон он не наклоняется
export const STONE_V = (sh) => `${PREC} in vec3 position,normal; in vec4 aT; in vec4 aS; in float aY; uniform mat4 viewMatrix,projectionMatrix,uShM; uniform sampler2D tH,s0; uniform int N; out vec3 vP,vN,vO; out float vK; flat out float vM;
void main(){ vM=floor(aS.y/4.); vec3 sz=vec3(aS.x,aS.y-4.*vM,aS.z); float s=sin(aT.w),c=cos(aT.w); vec3 p=position, n=normal; if(aS.w!=0.){ float cr=cos(aS.w), sr=sin(aS.w); p.yz=vec2(p.y*cr-p.z*sr,p.y*sr+p.z*cr); n.yz=vec2(n.y*cr-n.z*sr,n.y*sr+n.z*cr); } p*=sz*aT.z; n=normalize(n/sz); /* aS.w: насколько камень прокатился */ vO=p+aT.w*3.; p.xz=vec2(p.x*c+p.z*s,p.z*c-p.x*s); n.xz=vec2(n.x*c+n.z*s,n.z*c-n.x*s);
  vK=p.y/aT.z; vP=p+vec3(aT.x,aY,aT.y); vN=n; gl_Position=${sh ? 'uShM' : 'projectionMatrix*viewMatrix'}*vec4(vP,1.); }`;
export const ROCK_F = `${COMMON}${SHADOW} in vec3 vP,vN,vO; in float vK; flat in float vM; out vec4 o; uniform sampler2D tLight,s1; uniform sampler2DArray tMat;
void main(){ float dist=length(vP-uCam); vec3 V=(uCam-vP)/dist, n=normalize(vN), w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; vec3 q=vO*.33; vec4 x=texture(tMat,vec3(q.zy,0.)),y=texture(tMat,vec3(q.xz,0.)),z=texture(tMat,vec3(q.xy,0.)); vec4 r=x*w.x+y*w.y+z*w.z;
  n=normalize(n+vec3((y.x*2.-1.)*w.y+(z.x*2.-1.)*w.z,(x.y*2.-1.)*w.x+(z.y*2.-1.)*w.z,(y.y*2.-1.)*w.y+(x.x*2.-1.)*w.x)*.9); vec2 uv=vP.xz/${W}+.5; vec4 b=texture(s1,uv); float wet=clamp(smoothstep(.35,-.1,vP.y-b.x-b.y)*step(.01,b.y)+uRainy*.6,0.,1.);
  float k_=clamp(r.z*.85+r.w*.3-.1,0.,1.), bd=.5+.5*sin(vO.y*(vM<2.5?5.:8.)+r.w*3.+vO.x*.6); int ty=int(vM+.5);
  vec3 c=ty==0?mix(vec3(.075,.071,.066),vec3(.30,.278,.248),k_):ty==1?mix(vec3(.020,.021,.025),vec3(.110,.112,.124),k_):ty==2?mix(vec3(.19,.155,.115),vec3(.56,.49,.385),clamp(k_*.8+bd*.25,0.,1.)):ty==3?mix(vec3(.15,.055,.030),vec3(.50,.235,.125),clamp(k_*.65+bd*.4,0.,1.)):mix(vec3(.30,.29,.29),vec3(.78,.76,.74),clamp(k_*1.1,0.,1.)); float moss=smoothstep(.45,.85,n.y+(r.w-.5)*.7)*smoothstep(2.,5.,vP.y)*(1.-uWinter); c=mix(c,vec3(.065,.095,.024)*(.6+.8*r.z),moss*.8); c*=mix(1.,.42,wet);
  float cap=uWinter*smoothstep(.05,.5,uPile.x)*smoothstep(.45,.72,normalize(vN).y+(r.z-.5)*.45)*smoothstep(.2,1.,vP.y)*(1.-wet)*step(b.y,.05); if(cap>.01){ vec4 sw=texture(tMat,vec3(vP.xz*.45,10.)); c=mix(c,mix(vec3(.46,.56,.70),vec3(.72,.79,.87),sw.z),cap); n=normalize(mix(n,normalize(vN+vec3(sw.x*2.-1.,0.,sw.y*2.-1.)*.6),cap)); }
  vec4 l=texture(tLight,uv); float li=l.x; if(li>.01) li*=treeShadow(vP,n*.5,2.2); float nl=max(dot(n,uSun),0.); vec3 H_=normalize(V+uSun); float ao=(.45+.55*smoothstep(-.2,.5,vK))*(.5+.6*r.z)*l.y;
  c=c*(uSunC*nl*li+amb(n)*ao)+uSunC*li*nl*wet*pow(max(dot(n,H_),0.),50.)*.35; o=vec4(fog(c,vP),1.); }`;
export const EMPTY_F = `${PREC} out vec4 o; void main(){ o=vec4(1.); }`;

/* ---------- трава и цветы ---------- */
export const GRASS_V = `${PREC}${CAVE_GLSL}${EARTH_GLSL}
in vec3 position; in float aF; in vec4 aG; uniform float uS; uniform mat4 viewMatrix,projectionMatrix; uniform sampler2D tH,s0,s2,tNoise,tWind,tWash; uniform vec4 uWind; uniform vec2 uGO; uniform vec3 uCam; uniform float uClock; uniform int N; uniform vec4 uGr; uniform vec2 uFw,uPile; uniform float uWinter; uniform vec3 uYear; // внутр. радиус, рост, ширина; сдвиг вперёд по взгляду
out vec3 vP,vN,vF; out float vT,vR;
void main(){ float S=uS; vec2 cc=uCam.xz+uFw*S*.30, p=aG.xy*S; p+=S*floor((cc-p)/S+.5); vec2 cell=floor(p/S-aG.xy+.5);
  float rnd=fract(aG.z+fract(sin(dot(cell,vec2(12.98,78.23)))*437.5)); vec2 uv=p/${W}+.5, q=uv*float(N)-.5; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i);
  vec4 h=mix(mix(texelFetch(tH,i,0),texelFetch(tH,i+ivec2(1,0),0),f.x),mix(texelFetch(tH,i+ivec2(0,1),0),texelFetch(tH,i+ivec2(1,1),0),f.x),f.y);
  vec2 g=textureLod(s0,uv,0.).xy; float veg=textureLod(s2,uv,0.).z, d=distance(vec3(p.x,h.y,p.y),uCam);
  float k=smoothstep(.45,.8,veg+(rnd-.5)*.3)*(1.-smoothstep(.55,.85,length(g)))*(1.-smoothstep(S*.32,S*.49,distance(p,cc)))*(1.-smoothstep(S*.6,S*.85,d))*smoothstep(uGr.x*.7,uGr.x,d+.001)*smoothstep(-.22,-.5,h.x-h.y)*(1.-uWinter*smoothstep(.02,.28,uPile.x))*(1.-smoothstep(.08,.28,textureLod(tWash,uv,0.).w));
  if(k>.02&&spadeAt(p).y>.02) k=0.;
  if(k>.02&&uCaveA.w>.5) k*=1.-smoothstep(-.7,-.25,caveAt(vec3(p.x,h.y-.05,p.y)));
  float cl=textureLod(tNoise,p*.045,0.).g, big=textureLod(tNoise,p*.011+.3,0.).r; float H_=(.15+.36*rnd*cl+.16*cl)*k*uGr.y, a=aG.w*6.283, s=sin(a), c=cos(a);
  float fl=aF*step(.80,fract(rnd*7.7))*smoothstep(.50,.66,big); if(aF>.5&&(fl<.5||uYear.y>.4)) k=0.;
  vec3 v=vec3(position.x*c+position.z*s,position.y,position.z*c-position.x*s); float t=min(position.y,1.); v.xz*=.6+.6*rnd; float hs=aF>.5?.35+H_*.4:H_/.35; v*=vec3(hs*uGr.z,aF>.5?max(H_*1.15,.2):H_,hs*uGr.z);
  vec2 wv=textureLod(tWind,uv,0.).xy*uWind.z; float ws=length(wv), gu=textureLod(tNoise,(p-uGO)*.013,0.).r, w=min(ws,2.6)*(sin(uWind.w*2.1+p.x*.35+p.y*.22)*.28+gu*2.3-.55); v.xz+=wv/max(ws,.01)*w*.40*t*t*max(H_,.02); v.y*=1.-min(.3,abs(w)*.09*t);
  vP=vec3(p.x,h.y-.02,p.y)+v; vN=normalize(vec3(-g.x+v.x*.6,1.,-g.y+v.z*.6)); vT=t; vR=rnd; float hu=fract(rnd*31.); vF=aF>.5?(hu<.4?vec3(.85,.85,.80):hu<.7?vec3(.90,.62,.06):vec3(.45,.20,.70)):vec3(-1.); if(aF>1.5) vF=vec3(.75,.48,.04); gl_Position=k<.02?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(vP,1.); }`;
export const GRASS_F = `${COMMON}${SHADOW} in vec3 vP,vN,vF; in float vT,vR; out vec4 o; uniform sampler2D tLight,tTrees;
void main(){ vec3 V=normalize(uCam-vP); vec4 n1=texture(tNoise,vP.xz*.0117), n2=texture(tNoise,mat2(.8,.6,-.6,.8)*vP.xz*.057); vec2 uv=vP.xz/${W}+.5; vec4 li=texture(tLight,uv);
  vec3 g=mix(vec3(.032,.060,.015),vec3(.170,.215,.060),vT*.8+.2*vR); g=mix(g,g*vec3(1.38,1.14,.85),smoothstep(.45,.80,n1.g*.6+n2.g*.4)*.75); g*=.78+.5*n1.r; g=mix(g,vec3(.26,.22,.09)*(.3+vT),step(.88,vR)*.6); g=turf(g,n2.g); if(vF.x>=0.) g=vF;
  float sh=li.x; if(sh>.01) sh*=treeShadow(vP,vec3(0.,1.,0.),2.); float can=texture(tTrees,uv).r; float back=pow(max(dot(-V,uSun),0.),3.)*1.3*vT; vec3 n=normalize(vN);
  vec3 c=g*(uSunC*(max(dot(n,uSun),0.)*.9+back)*sh+(amb(n)+uSunC*vec3(.035,.045,.016))*li.y*(1.-.25*can)*(.35+.65*vT)*mix(.74,1.,sh)); c+=uSunC*sh*pow(max(dot(n,normalize(V+uSun)),0.),24.)*.05*vT; o=vec4(fog(c,vP),1.); }`;

/* ---------- дождь и чайки ---------- */
export const RAIN_V = `${PREC}${ROOM_GLSL} in vec3 position; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform vec3 uCam; uniform float uClock; uniform vec2 uGO; uniform vec4 uWind; out float vA; uniform float uWinter,uStorm; uniform vec2 uFlake; out vec2 vSnow;
void main(){
  vSnow=vec2(position.x,position.y*2.-1.);
  if(uWinter>.5){
    vec3 box=vec3(22.,15.,22.);
    vec3 pos=aG.xyz*box;
    pos.y-=uClock*(.9+1.1*aG.w);
    pos.xz+=uFlake*(.75+.5*aG.w)+.43*sin(vec2(1.,1.32)*uClock+aG.zx*32.);
    pos=mod(pos-uCam+box*.5,box)-box*.5+uCam;
    float dist=distance(pos,uCam);
    vA=smoothstep(.35,1.4,dist)*(1.-smoothstep(7.,11.,dist)); vec4 R=roomAt(pos.xz); if(R.a>1.5&&pos.y<R.g+.2) vA=0.; // под крышей сухо
    vec4 local=viewMatrix*vec4(pos,1.);
    // В метель хлопья мельче и вытянуты в штрихи по ветру.
    vec3 fly=mat3(viewMatrix)*normalize(vec3(uWind.x*uWind.z,-.22,uWind.y*uWind.z));
    vec2 along=fly.xy/max(length(fly.xy),.05);
    local.xy+=vSnow*(.009+.015*aG.w+.001*dist)*(1.-.25*uStorm)+along*vSnow.y*uStorm*(.05+.09*aG.w)*length(fly.xy);
    gl_Position=projectionMatrix*local;return;
  }
 const vec3 B=vec3(26.,18.,26.); vec3 p=vec3(aG.x,aG.y-uClock*(.95+.25*aG.w),aG.z)*B; p.xz+=uGO*.42; p=mod(p-uCam+B*.5,B)-B*.5+uCam; vec3 d=normalize(vec3(-uWind.x*.22*uWind.z,1.,-uWind.y*.22*uWind.z)), v=normalize(cross(d,uCam-p)); vec3 q=p+d*position.y*.55+v*position.x*.0038*(1.+.12*distance(p,uCam)); vA=(1.-smoothstep(8.,13.,distance(p,uCam)))*smoothstep(.6,2.,distance(p,uCam)); vec4 R=roomAt(p.xz); if(R.a>1.5&&p.y<R.g+.2) vA=0.; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`;
export const RAIN_F = `${PREC} in float vA; out vec4 o; uniform vec3 uAmbT; uniform float uRainy,uWinter; in vec2 vSnow;
void main(){ float a=vA*uRainy*(uWinter>.5?.92*(1.-smoothstep(.28,1.,length(vSnow))):.20); o=vec4(uAmbT*1.5*a,a); }`;
export const GULL_V = `${PREC} in vec3 position; in vec4 aG; uniform mat4 viewMatrix,projectionMatrix; uniform float uClock; out vec3 vP; out float vS; void main(){ float t=uClock*(.10+.05*aG.w)+aG.x*40., R=40.+90.*aG.y; vec2 c=(vec2(aG.z,aG.w)-.5)*900.; vec3 p=vec3(c.x+cos(t)*R,60.+50.*aG.x+sin(t*1.7)*5.,c.y+sin(t)*R*.8), f=normalize(vec3(-sin(t),0.,cos(t)*.8)), r=vec3(f.z,0.,-f.x); float w=abs(position.x), fl=sin(uClock*(5.+3.*aG.y)+aG.x*20.)*smoothstep(-.2,.6,sin(uClock*.6+aG.z*20.)); float y=position.y+w*.18+fl*w*w*.55; vP=p+r*position.x*1.1+f*position.z*1.1+vec3(0.,y+position.x*.28,0.); vS=w; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
export const GULL_F = `${COMMON} in vec3 vP; in float vS; out vec4 o; void main(){ vec3 c=mix(vec3(.75),vec3(.12),smoothstep(.95,1.15,vS)); o=vec4(fog(c*(uSunC*.55+uAmbT),vP),1.); }`;

// Рельефные тени вместе с тенями облаков
export const LIT_F = (CLOUD) => `out vec4 o; uniform sampler2D tL0; uniform vec3 uSun; ${CLOUD('vec2(0.)')}
void main(){ vec4 l=texture(tL0,vUv); vec2 p=vUv*${W}-${HW}; float s=max(uSun.y,.12), c=0.; for(int i=0;i<3;i++){ float y=1200.+260.*float(i); c+=cloud(vec3(p.x,0.,p.y)+uSun/s*y,false); } o=vec4(l.x*(1.-.86*smoothstep(.02,.75,c)*(1.-uRainy)),l.y,l.x,1.); }`;
