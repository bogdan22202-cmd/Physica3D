import {shield} from './blast.js';
import {HEAT,heatState,restoreHeat} from './heat.js';
import {launch,settle,saveFlights,regridFlight} from './ejecta.js';
import {chips} from './blast.js';
import {SHORE_GLSL} from './shore.js';
import {GEO_GLSL} from './geology.js';
import {range} from './meteor.js';
import {spend,rocks} from './geology.js';
import { Earth, EARTH_GLSL, SIDE as SIDE_E, WALL } from './earth.js';
import { SLIDE } from './slide.js';
// Симуляция воды и земли на видеокарте.
// Вода: уравнения мелкой воды на разнесённой сетке (расход живёт на гранях клеток) с переносом импульса.
// Земля: размыв, перенос и осаждение грунта, осыпание крутых склонов.
//   A = (высота земли b, глубина воды d, взвесь s, толщина почвы над скалой)
//   Q = (расход через правую грань, расход через нижнюю грань)
//   V = (скорость x, скорость z, пена, влажность)     G = (растительность, свежесть грунта)
// Шаг физики крупный и растянут на несколько кадров: за кадр выполняется примерно один проход,
// а картинка плавно переходит между двумя последними состояниями.
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { Passes } from './fullscreen.js';
import {SIDE} from './bank.js';
import { WINTER_GLSL } from './winter.js';
import { CELLS, MAX_CELLS } from './weather.js';
import { copyHydro, makeHydroMaps } from './hydro.js';
import { copyManual, treeKey } from './manual.js';
import { detach, groups, pack, unpack, MAX_BODIES } from './vessel.js';
import { MAX_TIMBER, fallingTree, splitTree, timberPoints, stepTimber } from './timber.js';
import {iceBars} from './rafting.js';
import { bars, updateRooms, flood, roomAt, bottom, shelter } from './house.js';
import { GAP, AMPS, plan, heightAt, pushAt, calm, DRAIN } from './tsunami.js';
import { MAX_STONES, fractureStone, stepStone, fromRock, radius, weight } from './stones.js';
import { strong, broken, pieces, middle, strainPiece } from './dike.js';
import { stoneCost, icy, iceCost, snowy, snowCost, plate, partCost, partBack, partID, partBox, MAX_PARTS, hanging, wear, debris } from './build.js';

// Направление и масштаб импульса. Вода не привязана к позиции гребня.
export const TSU = `uniform vec4 uTs; uniform float uTn;`;
const WASHED = 9000; // столько секунд следим за следами воды и огня, потом они уже заросли
const FEED = 6; // во столько раз прибавляет река под тучей
export const ASK = 160; // точек за один вопрос sim.ask
const DIKES = 32; // участков дамб за один опрос
const STONES = 16; // сколько камней опрашиваем за раз
export const MAX_DAMS = 32, MAX_SPRINGS = 112;
const SOIL = 1024, PACK = 60; // карта грунтов на видеокарте
const W = WORLD.toFixed(1), HW = (WORLD / 2).toFixed(1), DCAP = '16.';
const HEAD = `uniform sampler2D tA,tQ,tV,tG,tShore,tSrc; uniform float dt,L; uniform int N; uniform sampler2D tSoil,tSoil0; // tSoil0: родной грунт (глина, песок, галька, порода); tSoil: то, что насыпано или принесено сверху, a = толщина слоя, м
vec4 ground(vec2 u){ vec4 p=texture(tSoil,u), n=texture(tSoil0,u); return vec4(mix(n.rgb,p.rgb,smoothstep(.02,.15,p.a)),n.a); }
#define G 9.81
vec4 rd(sampler2D t, ivec2 c){ return texelFetch(t, clamp(c, ivec2(0), ivec2(N-1)), 0); }
vec2 wpos(ivec2 c){ return (vec2(c)+.5)*L - ${HW}; }
vec4 bl(sampler2D t, vec2 q){ ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); return mix(mix(rd(t,i),rd(t,i+ivec2(1,0)),f.x),mix(rd(t,i+ivec2(0,1)),rd(t,i+1),f.x),f.y); }
`;
// Прибой: tShore.x хранит время хода волны до берега, поэтому гребни идут к берегу со всех сторон
// Один раз перераспределяем существующую морскую воду. Для каждой пары
// ячеек обе стороны читают исходную глубину и вычисляют один и тот же объём.
const DISPLACE = `uniform float uSourceWidth; layout(location=0) out vec4 oA; layout(location=1) out vec4 oV;
${TSU}
ivec2 band(float width,int j){
  return ivec2(round(uTs.xy*width*(1.2+.64*float(j))/L));
}
float demand(ivec2 to,ivec2 from,float width){
  if(any(lessThan(min(to,from),ivec2(0)))||any(greaterThanEqual(max(to,from),ivec2(N))))return 0.;
  vec2 p=wpos(to);
  float along=dot(p,uTs.xy)-uTs.z,side=dot(p,vec2(-uTs.y,uTs.x));
  float bend=.00012*side*side+width*(.085*sin(.017*side)+.046*sin(.039*side+uTs.w));
  float r=length(vec2((along+bend)/width,side/(width*6.)));
  if(r>=1.)return 0.;
  vec4 src=rd(tA,from),dst=rd(tA,to);
  float ocean=smoothstep(2.,12.,-max(dst.x,src.x))*smoothstep(1.,8.,dst.y);
  return ocean*(uTs.w*.25)*(1.-smoothstep(0.,1.,r));
}
float transfer(ivec2 to,ivec2 from,float width){
  float amount=demand(to,from,width);
  if(amount<=0.)return 0.;
  // Лимит на весь расход донора. На краю гребня не все четыре полосы перекрываются.
  float budget=.96*rd(tA,from).y;
  if(budget>=uTs.w)return amount;
  float total=0.;
  for(int j=0;j<4;j++)total+=demand(from-band(width,j),from,width);
  return amount*min(1.,budget/max(total,1e-6));
}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  oA=rd(tA,c);oV=rd(tV,c);
  float width=min(uSourceWidth,mix(125.,185.,smoothstep(25.,60.,uTs.w)));
  for(int j=0;j<4;j++){
    ivec2 offset=band(width,j);
    oA.y+=transfer(c,c+offset,width)-transfer(c-offset,c,width);
  }
}`;
// Длинная волна: пока uPush больше нуля, море держит уровень гребня на линии источника.
// Воду даёт открытое море за картой, лишнюю поглощает край (oceanBoundary). Один короткий импульс
// содержит слишком мало воды: волна 24 м заливала в десять раз меньше суши, чем раньше.
const CREST = `uniform float uSourceWidth,uPush; ${TSU}
// Какой уровень держит море в этой клетке
float crest(ivec2 c,vec4 a){
  vec2 p=wpos(c);
  float width=min(uSourceWidth,mix(125.,185.,smoothstep(25.,60.,uTs.w)));
  float along=dot(p,uTs.xy)-uTs.z,side=dot(p,vec2(-uTs.y,uTs.x));
  float bend=.00003*side*side+width*(.085*sin(.017*side)+.046*sin(.039*side+uTs.w));
  float r=length(vec2((along+bend)/width,side/mix(2200.,3600.,smoothstep(28.,55.,uTs.w))));
  return uTs.w*uPush*(1.-smoothstep(.35,1.,r))*smoothstep(2.,12.,-a.x)*smoothstep(1.,8.,a.y);
}`;
const PUSH = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oV; ${CREST}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  oA=rd(tA,c);oV=rd(tV,c);
  float goal=crest(c,oA);
  if(goal>0.)oA.y+=max(0.,goal-oA.x-oA.y)*(1.-exp(-1.2*dt));
}`;
// Расход подпора доводим до q = c * h, а не прибавляем каждый шаг: иначе он копится,
// и мегаволна выбрасывала водяные столбы под 200 м.
const DRIVE = `out vec2 o; ${CREST}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  vec2 q=rd(tQ,c).xy;
  float want=L*sqrt(G*${DCAP})*crest(c,rd(tA,c)),have=dot(q,uTs.xy);
  o=q+uTs.xy*max(0.,want-have)*(1.-exp(-1.2*dt));
}`;
// Начальный расход длинной волны q = c * (h - h0) на единицу ширины.
// Учитываем только изменение от данного импульса, не ускоряем старый поток.
const KICK = `out vec2 o; uniform sampler2D tDebris; ${TSU}
float pulse(ivec2 c){
  float h=rd(tA,c).y,h0=rd(tDebris,c).y;
  return (h-h0)*sqrt(G*min(h0,${DCAP}));
}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  vec2 addQ=vec2(pulse(c+ivec2(1,0)),pulse(c+ivec2(0,1)))+pulse(c);
  o=rd(tQ,c).xy+.5*L*uTs.xy*addQ;
}`;
const FRONTS = `uniform vec4 uBlast,uOlder[3];
vec4 frontAt(int i){
  if(i==0)return uBlast;
  return uOlder[i-1];
}`;
const SWELL = `${TSU}uniform sampler2D tNative;
${FRONTS} // центр, радиус, возраст волны
uniform float uOcean,uTime,uWave;
// В режиме затопления только открытая граница поглощает уходящую волну.
float oceanBoundary(ivec2 c){
  vec2 p=abs(wpos(c));
  float edge=smoothstep(${HW}-170.,${HW},max(p.x,p.y));
  // Только исходное открытое море. В изменённой впадине сохраняется объём.
  vec4 src=rd(tNative,c);
  float sea=smoothstep(4.,10.,min(-src.x,src.y))*(1.-smoothstep(.5,2.,abs(src.x-rd(tA,c).x)));
  float background=1.;
  for(int i=0;i<4;i++){
    vec4 wave=frontAt(i);
    if(wave.z<=0.)break;
    // Скорость длинной волны ограничена глубиной DCAP. Не возвращаем
    // поверхность к фоновому прибою раньше прихода расходящегося гребня.
    float reach=2.*wave.z+wave.w*sqrt(G*${DCAP})*1.18;
    float outside=smoothstep(reach,reach+2.*wave.z,length(wpos(c)-wave.xy));
    // Коэффициент за секунду, иначе на мелкой сетке волна гаснет быстрее.
    float rate=.068*smoothstep(32.,100.,wave.w);
    float restore=1.-exp(-rate*dt);
    background=min(background,mix(mix(restore,1.,smoothstep(140.,165.,wave.w)),1.,outside));
  }
  sea*=background;
  return max(uOcean*sea,edge);
}
float swell(vec4 S){ float p=S.x+uTime, g=.62+.38*sin(p*.103+S.y*2.+S.z), e=sin(p*.683)*.62+sin(p*.938+1.7)*.32; e+=.34*(e*e-.25); return uWave*S.w*g*e; }
`;
const FLUX = `out vec2 o; uniform sampler2D tWind; uniform vec4 uWind; uniform sampler2D tSediment; uniform sampler2D tBarrier; uniform int uBarriers; uniform float uRiverBoost; ${SWELL}
// Расход хранится на грани. Смещение в локальных координатах
// не теряет дробную часть на дальних ячейках большой карты.
float carryFace(ivec2 c,vec2 v,float q,int axis){
  if(dot(v,v)<=.03)return q;
  vec2 shift=-v*dt/L;
  ivec2 dir=ivec2(sign(shift)), start=c+dir*ivec2(abs(shift));
  vec2 f=fract(abs(shift));
  ivec2 x=ivec2(dir.x,0),y=ivec2(0,dir.y);
  float a=mix(rd(tQ,start)[axis],rd(tQ,start+x)[axis],f.x);
  float b=mix(rd(tQ,start+y)[axis],rd(tQ,start+x+y)[axis],f.x);
  return mix(q,mix(a,b,f.y),.9);
}
float face(vec4 a, vec4 b, float q, float crest){
  float ha=a.x+a.y, hb=b.x+b.y, d=max(0., max(ha,hb)-max(crest,max(a.x,b.x))); if(d<1e-4) return 0.;
  // Ускоряем отклик неглубоких рек. У моря и на глубине сохраняем исходный напор.
  float river=smoothstep(0.,2.,min(a.x,b.x))*(1.-smoothstep(5.,10.,d));
  // На мелководье напор определяется средним столбом над общей
  // ступенькой. На сухой кромке сохраняем часть напора набегающей воды.
  float low=max(0.,min(ha,hb)-max(crest,max(a.x,b.x)));
  float pressure=d-.38*river*(1.-smoothstep(.28,1.4,d))*(d-low);
  // За стеной свободное падение начинается после гребня. Перепад ниже
  // него не разгоняет воду на входе. Для открытой грани crest = -10000.
  float head=max(ha,crest)-max(hb,crest);
  q += dt*G*min(pressure,${DCAP})*head*(1.+uRiverBoost*river);
  float n = 0.030 + .014*smoothstep(1.,3.,.5*(a.x+b.x)), th=smoothstep(.25,.8,(a.z+b.z)/max(a.y+b.y,.02));
  q /= 1. + dt*G*n*n*(1.+9.*th)*abs(q)/(L*pow(d, 2.3333)+1e-5); if(th>0.) q=sign(q)*max(0.,abs(q)-dt*G*min(d,3.)*L*.045*th); // густая грязь вязкая: на пологом месте встаёт, на склоне ползёт
  // Четыре исходящих грани вместе не могут забрать больше запаса донора.
  // При затоплении оставляем прежний запас устойчивости 4%.
  float don = q>0. ? min(a.y,max(0.,ha-crest)) : min(b.y,max(0.,hb-crest));
  float m = mix(.24,.25,uOcean*smoothstep(1.5,5.,min(a.y,b.y)))*don*L*L/dt;
  return clamp(q,-m,m);
}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1); vec4 a=rd(tA,c), e=rd(tA,c+X), s=rd(tA,c+Y); vec2 q=rd(tQ,c).xy; o=vec2(0);
  if(a.y<1e-4&&e.y<1e-4&&s.y<1e-4) return;
  // перенос импульса: струи закручиваются и огибают препятствия
  vec2 v=rd(tV,c).xy;
  vec2 vx=.5*(v+rd(tV,c+X).xy), vy=.5*(v+rd(tV,c+Y).xy);
  if(max(a.y,e.y)>.05)q.x=carryFace(c,vx,q.x,0);
  if(max(a.y,s.y)>.05)q.y=carryFace(c,vy,q.y,1);
  if(c.x<N-1) o.x=face(a,e,q.x,-10000.); if(c.y<N-1) o.y=face(a,s,q.y,-10000.);
  vec2 k=oceanBoundary(c)*smoothstep(vec2(6.),vec2(11.),-max(vec2(a.x),vec2(e.x,s.x)));
  if(k.x+k.y>0.){
    vec4 S=texture(tShore,(vec2(c)+.5)/float(N));
    vec2 p=(-S.yz*swell(S))*sqrt(G*min(max(-a.x,0.),${DCAP}))*L;
    // Медленный дрейф в открытом море с учётом ветровой тени острова.
    vec2 wind=texture(tWind,(vec2(c)+.5)/float(N)).xy;
    p+=wind*clamp(uWind.z,0.,3.)*.045*min(a.y,16.)*L;
    vec2 dh=vec2(e.x+e.y,s.x+s.y)-a.x-a.y;
    vec2 m=.24*L*L/dt*vec2(p.x>0.?a.y:e.y,p.y>0.?a.y:s.y);
    p=clamp(p,-m,m)*smoothstep(vec2(5.),vec2(1.),dh*sign(p));
    vec2 same=step(vec2(0.),-dh*p), big=smoothstep(vec2(1.5),vec2(5.),abs(dh));
    // WATER возвращает глубину к прибою. Без отвода остаточного расхода
    // плоская поверхность сохраняет старый поток и подпитывает мелководье.
    vec2 background=p;
    p=mix(mix(p,o,big),mix(p,o,step(abs(p),abs(o))),same);
    // 0.085 / с — затухание отклонения от прибоя. При k=0 волна и откат свободны.
    p=mix(p,background,1.-exp(-dt*.085));
    o=mix(o,p,k);
  }
  // Общий расход на грани: ровно столько же уходит от донора, сколько приходит к соседу.
  vec2 initialFlow=o;
  for(int i=0;i<4;i++){
    vec4 wave=frontAt(i);
    if(wave.z<=0.||wave.w>=4.)break;
    vec2 p=wpos(c)-wave.xy;
    vec2 r=vec2(length(p+vec2(.5*L,0.)),length(p+vec2(0.,.5*L)));
    vec2 axis=(p+.5*L)/max(r,vec2(.01));
    vec2 x=(r/wave.z-.52-wave.w*.19)/.55;
    vec2 pulse=exp(-x*x)*axis*(1.-smoothstep(1.,4.,wave.w));
    vec2 donor=mix(vec2(e.y,s.y),vec2(a.y),step(vec2(0.),axis));
    vec2 drive=pulse*donor*L*min(.235*L/dt,25.);
    // Позади фронта не тормозим уже идущую наружу волну.
    vec2 outward=sign(axis);
    o+=outward*max(vec2(0.),(drive-initialFlow)*outward)*clamp(abs(pulse)*2.8,0.,1.);
    if(c.x==N-1)o.x=0.;
    if(c.y==N-1)o.y=0.;
  }
  // Сумма нескольких толчков не может израсходовать больше
  // четверти объёма донора через каждую из четырёх граней.
  if(uOlder[0].z>0.&&uOlder[0].w<4.){
    float cap=.25*L*L/dt;
    o=clamp(o,-cap*vec2(e.y,s.y),vec2(cap*a.y));
  }
  if(uBarriers>0){vec4 wall=texelFetch(tBarrier,c,0); if(wall.x>0. && c.x<N-1) o.x=mix(o.x,face(a,e,q.x,wall.x-512.),wall.z); if(wall.y>0. && c.y<N-1) o.y=mix(o.y,face(a,s,q.y,wall.y-512.),wall.w); /* zw: какую долю грани закрывает стена */}
  // Тонкая кромка густого селя цепляется за неровности дна.
  // Тормозим общий расход грани до переноса воды и взвеси.
  if(a.z+e.z+s.z>.001){
    vec2 depth=vec2(a.y+e.y,a.y+s.y);
    vec2 thick=smoothstep(vec2(.33),vec2(.82),vec2(a.z+e.z,a.z+s.z)/max(depth,vec2(.01)));
    vec2 drag=thick*(1.-smoothstep(vec2(.08),vec2(1.),depth));
    vec2 p=wpos(c)*.14;
    float rough=.5+.5*sin(p.x+.7*p.y+sin(p.y*.61))*sin(1.7*p.y-.43*p.x+sin(p.x*.53));
    // Берём состав в исходной клетке каждой грани, включая обратный поток.
    vec3 local=rd(tSediment,c).rgb;
    vec3 east=o.x<0.?rd(tSediment,c+X).rgb:local;
    vec3 south=o.y<0.?rd(tSediment,c+Y).rgb:local;
    vec2 clay=smoothstep(vec2(.135),vec2(.20),vec2(east.r,south.r))*
              (1.-smoothstep(vec2(.078),vec2(.13),vec2(east.g,south.g)));
    vec2 sand=smoothstep(vec2(.097),vec2(.143),vec2(east.g,south.g));
    o/=1.+dt*(drag*(.4+6.*rough*rough)+thick*(1.65*clay+.62*(1.-sand)));

  }
  if(uOcean<1.){
    vec2 slope=(a.x+a.y-vec2(e.x+e.y,s.x+s.y))*sign(o)/L;
    vec2 front=smoothstep(vec2(.055),vec2(.32),slope)*smoothstep(vec2(1.5),vec2(6.),vec2(length(vx),length(vy)));
    // Обрушение на мелководье рассеивает импульс, но не удаляет воду.
    vec2 h=max(vec2(.1),.5*(a.y+vec2(e.y,s.y)));
    vec2 froude=abs(o)/(L*h*sqrt(G*h));
    vec2 breaking=front*smoothstep(vec2(.38),vec2(1.18),froude);
    o/=1.+(1.-uOcean)*dt*(.13*front+.98*breaking);
  }

}`;
const WATER = `${HEAT}
#define far(b) smoothstep(6.,11.,-.5*(a.x+b.x))
layout(location=0) out vec4 oA; layout(location=1) out vec4 oV; uniform float uRain,uEbb; uniform sampler2D tDrift,tSediment; ${CELLS}${SWELL}
float con(vec4 a, float q){ return a.z*min(.25, abs(q)*dt/(L*L*max(a.y,1e-4))); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1);
  vec4 a=rd(tA,c), aw=rd(tA,c-X), ae=rd(tA,c+X), an=rd(tA,c-Y), as_=rd(tA,c+Y), v0=rd(tV,c); vec4 src=texture(tSrc,(vec2(c)+.5)/float(N));
  float rain=uRain>0.?uRain*rainAt(wpos(c)):0.; if(a.y+aw.y+ae.y+an.y+as_.y+src.x+rain<=0.&&a.z<=0.){ oA=a; oV=vec4(0.,0.,v0.z*exp(-dt*.45),max(0.,v0.w-dt*.035)); return; }
  vec2 q=rd(tQ,c).xy; float qw=c.x>0?rd(tQ,c-X).x:0., qn=c.y>0?rd(tQ,c-Y).y:0., s=a.z, d=a.y;
  s += (qw>0.?con(aw,qw):-con(a,qw)) + (qn>0.?con(an,qn):-con(a,qn));
  s -= (q.x>0.?con(a,q.x):-con(ae,q.x)) + (q.y>0.?con(a,q.y):-con(as_,q.y));
  if(a.x<-4.&&a.z+aw.z+ae.z+an.z+as_.z>1e-5){ vec2 D=rd(tDrift,c).xy; float e=(rd(tDrift,c+X).x+D.x)*.5, w=(rd(tDrift,c-X).x+D.x)*.5, n=(rd(tDrift,c+Y).y+D.y)*.5, u=(rd(tDrift,c-Y).y+D.y)*.5, K=dt/L;
    s+=K*(far(aw)*(w>0.?aw.z*w:a.z*w)*step(1.,float(c.x))+far(an)*(u>0.?an.z*u:a.z*u)*step(1.,float(c.y))-far(ae)*(e>0.?a.z*e:ae.z*e)*step(float(c.x),float(N)-1.5)-far(as_)*(n>0.?a.z*n:as_.z*n)*step(float(c.y),float(N)-1.5)); } // в открытом море муть несёт струя, вырвавшаяся с берега
  d += dt/(L*L)*(qw-q.x+qn-q.y) + dt*(src.x+rain); if(a.x>.8){ vec4 so=ground((vec2(c)+.5)/float(N)); d -= dt*max((.0004+.009*smoothstep(.11,.0,d)*smoothstep(.9,.25,length(v0.xy)))*(1.+1.4*so.g+.7*so.b-.75*so.r), rain*.96*smoothstep(.40,.12,d)); } /* песок впитывает быстро, глина почти нет */ d=max(d,0.); s=max(s,0.);  // тонкая плёнка впитывается в землю
  // Только открытое море обменивается водой с внешним резервуаром.
  // В бассейне срезание пика удаляло воду, уже списанную с соседних клеток.
  float k=oceanBoundary(c)*smoothstep(6.,11.,-a.x);
  if(k>0.){
    if(uOcean>=1.&&d>.5) d=mix(d,min(d,max(.5,max(max(aw.x+aw.y,ae.x+ae.y),max(an.x+an.y,as_.x+as_.y))+.4-a.x)),k);
    d=min(d,130.-a.x);
    vec4 S=texture(tShore,(vec2(c)+.5)/float(N)); d=mix(d,max(0.,swell(S)-uEbb-a.x),k); float e=s*k*min(1.,dt*.016); a.x+=e; a.w+=e; s-=e; } // на глубине взвесь ложится на дно не сразу: мутное пятно видно в море, пока оно не осядет
  // 0.1 м породы ≈ 220 кДж/(м²·К), нагрев и пар ≈ 2600 кДж/кг.
  // Списываем только энергию этого шага выше порога кипения.
  if(uHeat.z>0.&&d>0.){
    float hot=excessAt(wpos(c),uHeat.w);
    float prev=excessAt(wpos(c),uHeat.w-dt);
    d=max(0.,d-.000084*max(0.,prev-max(80.,hot)));
  }
  float dm=max(.5*(a.y+d),.05); vec2 v=vec2(qw+q.x,qn+q.y)*.5/(L*dm); float sp=length(v); if(sp>14.) v*=14./sp; if(d<.004) v*=0.; sp=min(sp,14.);
  float fo=bl(tV,vec2(c)-v*dt/L).z, slope=length(vec2(ae.x+ae.y-aw.x-aw.y, as_.x+as_.y-an.x-an.y))/(2.*L), rise=(d-a.y)/dt;
  float sea=smoothstep(1.8,.6,a.x);
  float gen=smoothstep(2.4,7.,sp)*smoothstep(.02,.15,d)*(.05+.5*smoothstep(.12,.7,slope))*(1.-sea)
    + sea*smoothstep(8.,2.,d)*smoothstep(.02,.1,d)*smoothstep(.06,.24,slope)*smoothstep(.10,.55,rise)*1.6   // гребень обрушивается на мелководье
    + src.y*.10 + smoothstep(1.2,3.5,rise)*.6*(1.-k);
  if(uOcean<1.&&d>.08){
    vec2 dx=rd(tV,c+X).xy-rd(tV,c-X).xy,dz=rd(tV,c+Y).xy-rd(tV,c-Y).xy;
    float rotation=(dx.y-dz.x)/(2.*L);
    vec2 grad=vec2(ae.x+ae.y-aw.x-aw.y,as_.x+as_.y-an.x-an.y)/(2.*L);
    float downhill=max(0.,-dot(v,grad)/max(sp,.1));
    float collapse=smoothstep(.045,.25,downhill)*smoothstep(.38,1.18,sp/sqrt(G*d));
    float squeeze=max(0.,-(dx.x+dz.y)/(2.*L));
    gen+=(1.-uOcean)*.68*smoothstep(.045,.32,squeeze)*smoothstep(1.,5.,sp);
    gen+=(1.-uOcean)*(collapse*.94+smoothstep(.025,.32,abs(rotation))*.32);
    // Поворот переносимой пены в сдвиговом течении.
    float angle=clamp(rotation*dt*.5,-.4,.4);
    fo=bl(tV,vec2(c)-(v+angle*vec2(-v.y,v.x))*dt/L).z;
  }
  fo += dt*gen*2.4; fo*=exp(-dt*mix(.55,.38,sea)); if(d<.004) fo=sea>.5?v0.z*exp(-dt*.45):0.;
  float wl=-1e3; if(aw.y>.02) wl=max(wl,aw.x+aw.y); if(ae.y>.02) wl=max(wl,ae.x+ae.y); if(an.y>.02) wl=max(wl,an.x+an.y); if(as_.y>.02) wl=max(wl,as_.x+as_.y);
  // Тонкую плёнку видно сразу, но глубокий рыхлый слой насыщается медленнее.
  float soak=smoothstep(1.3,.1,a.x-wl)*.85, wet = d>.012 ? min(1.,v0.w+dt*mix(3.,.14,smoothstep(.25,2.,a.w))) : max(min(soak,v0.w+dt*.25), v0.w-dt*.030);  // земля у воды намокает и темнеет
  if(rain>.00001)wet=max(wet,min(1.,v0.w+dt*min(.3,rain*50.)));
  oA=vec4(a.x,d,s,a.w); oV=vec4(v,clamp(fo,0.,1.),wet); }`;
// После протока и дождя переносим ровно тот объём, который можно забрать из клетки.
const PUMP = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oV; uniform sampler2D tPump;
void main(){ivec2 c=ivec2(gl_FragCoord.xy); oA=rd(tA,c);oV=rd(tV,c);vec4 p=texelFetch(tPump,c,0);
  if(p.z==0.)return;vec4 src=rd(tA,ivec2(p.xy));float d=min(max(0.,src.y),abs(p.z)*dt/(L*L));
  float mud=src.z*d/max(src.y,1e-6);float signQ=sign(p.z);oA.y=max(0.,oA.y+signQ*d);oA.z=max(0.,oA.z+signQ*mud);
  if(p.z>0.&&d>0.){oV.z=min(1.,oV.z+d*.8);oV.w=1.;}
}`;
// Осыпание. Насыпанный слой сыплется по своим законам и не больше, чем его лежит; родная земля под ним держится как держалась
const SLUMP = `vec3 hold(vec3 s){ float r=max(0.,1.-s.r-s.g-s.b); return vec3((vec2(1.7,1.05)*s.r+vec2(.66,.42)*s.g+vec2(.85,.72)*s.b+vec2(.95,.55)*r)/(s.r+s.g+s.b+r),s.g); } // глина стоит стеной, песок сползает
vec2 at(ivec2 c){ return (vec2(c)+.5)/float(N); }
// Оба прохода читают один и тот же склон до переноса. Предел
// устойчивости задаёт материал верхней клетки, а не грунт под обрывом.
float bankLimit(vec4 high,vec4 low,vec4 vh,vec4 vl,vec3 nativeSlope,vec4 cover){
  float head=low.x+low.y-high.x;
  float toe=smoothstep(.04,.65,low.y)*smoothstep(-2.2,-.1,head);
  float wet=clamp(max(vh.w,toe*.86),0.,1.);
  float flow=smoothstep(1.5,4.,length(vl.xy))*smoothstep(.08,.65,low.y);
  float top=smoothstep(.01,.18,min(high.w,cover.a));
  vec3 slope=mix(nativeSlope,hold(cover.rgb),top);
  return mix(slope.x,slope.y,wet)*(1.-.28*flow-.10*toe);
}
// При сдвиге насыщенный песок временно теряет сопротивление.
// Используем влажность и состав отдающего слоя на обеих сторонах грани.
float resistance(vec4 a,vec4 v,vec3 nativeSlope,vec4 cover,float slip){
  float sand=mix(nativeSlope.z,cover.g,smoothstep(.01,.18,min(a.w,cover.a)));
  float mobile=smoothstep(.5,.92,sand)*smoothstep(.63,.96,v.w);
  return mix(1.,mix(.42,.11,mobile),slip);
}
float slump(vec4 a,vec4 b,float dist,vec4 va,vec4 vb,vec3 ka,vec3 kb,float slip,
            vec4 pa,vec4 pb,out float limitSlope){
  float dh=a.x-b.x;
  limitSlope=dh>0.?bankLimit(a,b,va,vb,ka,pa):bankLimit(b,a,vb,va,kb,pb);
  float friction=dh>0.?resistance(a,va,ka,pa,slip):resistance(b,vb,kb,pb,slip);
  float excess=max(0.,abs(dh)-dist*limitSlope*friction);
  // Даже при одновременной отдаче восьми соседям останется минимум 12%.
  float loose=max(0.,dh>0.?a.w:b.w);
  // Опорный интервал 2/15 с. Для больших шагов сохраняем предел на грань.
  // При дроблении шага уменьшаем и подвижность, и предел отдачи.
  float fraction=clamp(dt*7.5,0.,1.);
  return sign(dh)*fraction*min(excess*mix(.10,.115,slip),loose*.11);
}
`;
// В правой половине карты вместо второй копии высоты храним
// влажность, индекс грунта и показатель устойчивости в дробной части.
const ATLAS = `${SLUMP}
out vec4 o; uniform sampler2D tWind; uniform vec4 uWind;
void main(){
  vec2 uv=vec2(fract(vUv.x*2.),vUv.y);
  ivec2 c=ivec2(uv*float(N));
  vec4 a=rd(tA,c),v=rd(tV,c);
  if(vUv.x<.5){o=vec4(a.xy,v.xy);return;}
  vec3 soil=ground(at(c)).rgb;
  vec4 fraction=vec4(soil,max(0.,1.-soil.r-soil.g-soil.b));
  int material=0;
  for(int i=1;i<4;i++)if(fraction[i]>fraction[material])material=i;
  float risk=0.;
  if(a.w>.001){
    vec4 cover=texture(tSoil,at(c));
    vec3 nativeSlope=hold(texture(tSoil0,at(c)).rgb);
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      if(i==0&&j==0)continue;
      ivec2 q=clamp(c+ivec2(i,j),ivec2(0),ivec2(N-1));
      vec4 b=rd(tA,q);
      float limit=bankLimit(a,b,v,rd(tV,q),nativeSlope,cover);
      float slip=smoothstep(.05,.35,max(rd(tG,c).w,rd(tG,q).w));
      risk=max(risk,(a.x-b.x)/(L*length(vec2(i,j))*limit*resistance(a,v,nativeSlope,cover,slip)));
    }
  }
  o=vec4(v.w,float(material)+min(.99,risk*.5),texture(tWind,uv).xy*uWind.z);
}`;
const EROSION = `${GEO_GLSL}${FRONTS} uniform sampler2D tNative; layout(location=0) out vec4 oA; layout(location=1) out vec4 oG; uniform float uEro,uFl,uRain,uTime,uMud,uGrow; uniform sampler2D tDrift,tSediment,tWash; ${CELLS} // uFl: по суше идёт цунами. G.w: оползень, 1 сорвался, 0 земля стоит
${SLUMP}uniform vec4 uTs;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p), f=p-i; f*=f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y); }
// Подмыв: струя бьёт в берег (tDrift.zw, считает SILT), и он обваливается кусками. w вода, b берег, p напор в сторону берега, м/с. Обе клетки считают одно и то же, поэтому земля не теряется
float cave(vec4 w, vec4 b, float p, float along, ivec2 cb, float veg){
  float top=b.x-w.x;
  if(w.x<=-3.||w.y<.15||top<.25||b.x<.4||top-w.y>14.||b.w<=0.) return 0.;
  // Быстрая струя срезает рыхлый край даже при движении вдоль берега.
  // Под водой вдали от кромки работает обычная донная эрозия.
  float shear=smoothstep(2.5,7.,abs(along))*(1.-smoothstep(.05,.65,b.y))
             *smoothstep(.25,1.,top);
  if(p<.55&&shear<=0.) return 0.;
  float n=floor(uTime/1.5), h=h21(vec2(cb)*1.37+vec2(n*7.13,n*3.71));
  float impact=h<=.05?.42*smoothstep(.55,2.4,p):0.;
  if(impact+shear<=0.) return 0.;
  vec4 so=ground((vec2(cb)+.5)/float(N));
  float cut=.055*shear*(.45+1.25*so.g-.24*so.r-.36*so.b);
  float m=dt*min(uEro,4.)*min(1.,w.y/1.2)*(1.-.45*veg)
         *(impact*(1.+.7*so.g-.45*so.r-.5*so.b)+cut);
  // Резерв на каждую из четырёх граней исключает повторный вынос слоя.
  return min(m,min(top*.24,b.w*.25));
}
float steep_(ivec2 c, vec4 a){ if(a.z<.001) return 0.; return length(vec2(rd(tA,c+ivec2(1,0)).x-rd(tA,c-ivec2(1,0)).x,rd(tA,c+ivec2(0,1)).x-rd(tA,c-ivec2(0,1)).x))/(2.*L); } // уклон русла
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c), g=rd(tG,c); if(a.x<-14.&&rd(tNative,c).x<-14.){ oA=a; oG=g; return; } vec4 v=rd(tV,c);
  float out_=0., steep=0., up=0., nb=0., damp=a.y; vec3 hc=hold(texture(tSoil0,at(c)).rgb); vec4 pc=texture(tSoil,at(c)); for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ if(i==0&&j==0) continue; ivec2 q=c+ivec2(i,j); if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(N)))) continue; vec4 b=rd(tA,q); if(b.x<-14.&&rd(tNative,q).x<-14.) continue; damp=max(damp,b.y); float ds=L*length(vec2(i,j)), gs=rd(tG,q).w, limitSlope;
    out_+=slump(a,b,ds,v,rd(tV,q),hc,hold(texture(tSoil0,at(q)).rgb),
      smoothstep(.05,.35,max(g.w,gs)),pc,texture(tSoil,at(q)),limitSlope);
    float sr=(a.x-b.x)/(ds*limitSlope); steep=max(steep,sr); nb=max(nb,gs); if(sr<-.2) up=max(up,gs); }
  /* сель: берег валится только там, где его лижет грязь, и не быстрее 9 м/с, иначе весь склон срывался разом, как от взрыва */ if(uMud>.5&&uFl<=0.&&(damp<.12||h21(vec2(c)+fract(uTime*.37)*91.)>dt*9./L)){ nb=0.; up=0.; }
  // оползень: подмытый, раскопанный или размокший склон срывается, тянет за собой соседей выше и растекается внизу
  if(uFl>0.&&a.y>2.2&&length(v.xy)>2.) g.y=max(g.y,.45); /* волна расшатала склон */ float sl=max(0.,g.w-dt*(steep<.35?.5:.13)); if(a.w>.15&&a.x>.3&&steep>.55){ float tall=0.; for(int k=0;k<8;k++){ float q=float(k)*.7854; ivec2 d=ivec2(round(vec2(cos(q),sin(q))*14./L)); tall=max(tall,rd(tA,c+d).x-rd(tA,c-d).x); } bool big=tall>8.5; /* маленькие ямы и русла держатся, срываются только высокие склоны */ if(big&&g.y>.2&&steep>.82) sl=1.; if(big&&nb>.5) sl=max(sl,nb*mix(.985,.90,uFl*step(a.y,.05))-dt*.1); /* пока идёт волна, сухая гора не осыпается вся раньше воды */ if(big&&uRain>.0004&&uRain*rainAt(wpos(c))>.0004&&steep>.8&&a.w>1.5){ vec2 h=fract(sin(vec2(dot(vec2(c)+uTime,vec2(12.98,78.23)),dot(vec2(c)-uTime,vec2(39.35,11.13))))*vec2(43758.5,24634.6)); if(h.x>.999&&h.y>.9997) sl=1.; } } if(steep>.18&&up>.3) sl=max(sl,up*.93-dt*.1); if(sl>.5&&g.w<.05&&steep>.6) a.w=max(a.w,3.2*sl); /* срываясь, склон дробит и верх скалы: высота та же, рыхлого больше */ g.w=sl;
  // Один проход фронта через склон. После ослабления переносит грунт
  // общий расчёт slump. На плоскости удар не создаёт оползень.
  if(a.w>.15&&a.x>.3&&steep>.55)for(int i=0;i<4;i++){
    vec4 wave=frontAt(i);
    if(wave.z<=0.||wave.w>=2.+dt)break;
    float dist=length(wpos(c)-wave.xy)/wave.z;
    float arrival=max(0.,(dist-.46)/2.1);
    // При первом расчёте возраст может быть ровно dt. Тогда
    // эпицентр (arrival = 0) тоже принадлежит этому интервалу.
    if(arrival<=wave.w&&(arrival>wave.w-dt||(arrival==0.&&wave.w<=dt))){
      float jolt=(1.-smoothstep(.7,3.,dist))*smoothstep(.55,1.,steep);
      // Водонасыщенный песок временно теряет опору даже при слабом толчке.
      float sand=ground(at(c)).g;
      float saturated=smoothstep(.65,.98,v.w)*smoothstep(.4,.85,sand);
      float loose=saturated*(1.-smoothstep(.7,3.,dist))*smoothstep(.55,.75,steep);
      // Повторное сотрясение действует на ещё не уплотнившийся слой.
      loose=min(1.,loose*(1.+.6*g.w));
      g.w=max(g.w,max(jolt,loose)*smoothstep(.15,1.,a.w));
    }
  }
  a.x-=out_; a.w=max(0.,a.w-out_);
  if(uEro>0.&&uFl<=0.&&rd(tA,c).x>-3.){ vec4 a0=rd(tA,c); vec2 P=rd(tDrift,c).zw; float bank=0., fall=0., undermined=0.; for(int k=0;k<4;k++){ ivec2 e=k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1), q=c+e; if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(N)))) continue; vec4 b=rd(tA,q); if(b.x<-14.) continue;
      vec2 tangent=vec2(-e.y,e.x);
      if(b.x>a0.x) fall+=cave(a0,b,dot(P,vec2(e)),dot(v.xy,tangent),q,rd(tG,q).x);
      else if(b.x<a0.x&&b.y>=.15){
        vec4 waterV=rd(tV,q);
        float cut=cave(b,a0,-dot(rd(tDrift,q).zw,vec2(e)),dot(waterV.xy,tangent),c,g.x);
        bank+=cut;
        // Срез у самого подножия. Пологий пляж и затопленное дно не
        // запускают обвал из-за крутого склона с другой стороны клетки.
        if(cut>0.&&a0.x>b.x+b.y){
          float slope=(a0.x-b.x)/(L*bankLimit(a0,b,v,waterV,hc,pc));
          undermined=max(undermined,smoothstep(.72,1.1,slope)*smoothstep(.008,.05,cut/dt));
        }
      }
    }
    if(bank>0.){
      a.x-=bank; a.w=max(0.,a.w-bank); g.x*=.4;
      // На следующем шаге slump переносит оставшуюся массу вниз.
      // Только сильный подмыв может передать срыв соседям выше.
      g.w=max(g.w,mix(.27,.95,undermined*smoothstep(.2,1.,a.w)));
    }
    a.z+=fall;
  }
  float sp=length(v.xy), sea=max(mix(.04,1.,smoothstep(1.2,2.8,a.x+a.y)),.45*uFl), C=min(a.y,1.6+3.0*uFl)*mix(.06,.17,uFl)*sqrt(max(uEro,1.))*sea, ch=0.; vec4 so_=ground((vec2(c)+.5)/float(N)); float still=mix(.7+.5*so_.r,4.,smoothstep(.10,.40,so_.b))*(1.-.7*uFl); C*=smoothstep(still,still+4.,sp); /* окатанное дно держит обычное течение, сильное его срывает */ float lm=max(0.,1.-so_.r-so_.g-so_.b), sm=so_.r+so_.g+so_.b+lm; // песок уносит легко, глину трудно, галька оседает сразу
  float returnFlow=smoothstep(.5,4.,-dot(v.xy,uTs.xy))*uFl*smoothstep(.12,.85,a.y);
  C*=1.+.38*returnFlow*(1.-smoothstep(3.,16.,a.y));
  C*=(.70*so_.r+1.2*so_.g+.45*so_.b+lm)/sm; float take=(.38*so_.r+1.9*so_.g+.7*so_.b+lm)/sm, drop=(.35*so_.r+1.5*so_.g+2.6*so_.b+lm)/sm, hard=mix(2.,.25,so_.a);
  if(uEro>0.&&a.y>.01&&sp>.05&&pc.a<.02){
    vec4 origin=rd(tNative,c);
    float h=max(a.w,origin.w);
    int id=stratum(wpos(c),max(h-a.w,origin.x-a.x),h,so_);
    take=id==1?1.9:id==2?.38:id==3?.7:id==4?.55:id==5?.28:id==6?.12:1.;
    C*=1.+.65*smoothstep(1.,4.,sp)*smoothstep(.02,.25,a.y)*(1.-uFl);
  }
  if(uFl>0.){ vec2 p=wpos(c), e=vec2(dot(p,vec2(-uTs.y,uTs.x)),dot(p,uTs.xy)); float r=vn(e*vec2(.030,.0065)+vec2(700.))*.65+vn(e*vec2(.075,.02)+vec2(900.))*.35; r=smoothstep(.30,.70,r); C*=mix(1.,.30+1.9*r,uFl); take*=mix(1.,.4+2.2*r,uFl); } // поток роет промоины по своему ходу, а не снимает землю ровным слоем
  float load=a.z/max(a.y,.05), lean=smoothstep(.08,.3,steep_(c,a)); C=max(C,smoothstep(.04,.11,load)*smoothstep(2.5,6.,sp)*max(uFl,smoothstep(2.5,7.,sp*a.y))*mix(1.4*lean*min(a.y,1.6),.5*min(a.y,4.),uFl)*(lm+so_.r+.8*so_.g+.3*so_.b)/sm*step(.01,a.y)); // поток, который всё ломает без перерыва, набирает землю и сам становится грязью
  if(a.z>.001&&load>.04){
    vec3 carried=rd(tSediment,c).rgb;
    float sand=smoothstep(.077,.144,carried.g);
    if(carried.r>.01)drop=mix(drop,mix(.35,1.5,sand),smoothstep(.04,.18,load));
  }
  if(C>a.z){ ch=min((C-a.z)*min(.5,.45*uEro*dt*take*(1.+uFl)), mix(.08,.2,uFl)); float so=min(ch,a.w); ch=so+(ch-so)*min(.3,.05*max(uEro,1.)*hard); a.w-=so; a.x-=ch; a.z+=ch; }
  else { float dep=(a.z-C)*min(1., (a.y<.02?4.:clamp(.06/max(a.y,.1),.022,.25)*drop*(1.-.85*smoothstep(mix(2.5,1.,uFl),mix(6.,4.,uFl),sp)))*(1.+6.*smoothstep(1.2,-.2,a.x+a.y)*smoothstep(1.,-.5,a.x)*(1.-uFl))*max(1.,uEro*.5)*dt); /* грязь оседает сама: в луже за секунды, на глубине за минуту, быстрый поток держит её и уносит */ a.z-=dep; a.x+=dep; a.w+=dep; ch=-dep; }
  float kill=smoothstep(.0,.02,abs(ch)/dt)*.9+smoothstep(.05,.4,a.y)*.25+smoothstep(.02,.2,abs(out_)/dt)*1.5;
  // Трава зарастает десятки минут и сперва от живых краёв. Шаг половинной точности мельче .0005 теряется, поэтому растёт редкими порциями .01
  float grow=0.; if(g.x<1.&&a.x>2.2&&a.w>.3&&a.y<.02&&h21(vec2(c)+fract(uTime*.0719)*vec2(517.,293.))*.01<dt*uGrow*1.5){ float near=max(max(rd(tG,c+ivec2(1,0)).x,rd(tG,c-ivec2(1,0)).x),max(rd(tG,c+ivec2(0,1)).x,rd(tG,c-ivec2(0,1)).x)); grow=.01*mix(.25,1.,near)*max(0.,1.-1.1*so_.g-so_.b); }
  g.x=clamp(g.x+grow-dt*kill*g.x*2.,0.,1.); g.y=max(0.,g.y-dt*.02); g.z=clamp(g.z+dt*(1.6*smoothstep(.22,.5,load)*smoothstep(.25,.9,a.y)*smoothstep(1.,3.,sp)+.22*smoothstep(.7,2.2,a.y)+.9*uFl*smoothstep(1.,3.,a.y*min(sp,3.))+.8*smoothstep(.02,.12,abs(out_)/dt)*smoothstep(.2,.5,g.w)),0.,1.); float scar=texture(tWash,at(c)).w; if(scar>.1){ g.x=min(g.x,1.-smoothstep(.12,.40,scar)); } /* на гари и на лаве травы нет */ oA=a; oG=g; }`;
// Сель: размокший склон превращается в густую грязь. uMelt: место и направление вверх по склону, uMeltR: полуоси и скорость, м/с. Земля переходит во взвесь один к одному, вода в порах уже была
const MELT = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG;
uniform vec4 uMelt; uniform vec3 uMeltR; uniform float uSlipTime,uQuarry;
uniform sampler2D tBarrier;uniform int uBarriers;
${SLIDE}
vec3 scar(ivec2 c){
  vec2 d=wpos(c)-uMelt.xy;
  float u=dot(d,uMelt.zw)/uMeltR.x,v=dot(d,vec2(-uMelt.w,uMelt.z))/uMeltR.y;
  vec3 block=slideProfile(u,v,uMelt.xy);
  float age=uSlipTime-block.y;
  float w=(1.-smoothstep(.67,1.03,block.x))*smoothstep(0.,.56,age);
  // Плотные комья задерживают землю с верхних ячеек, затем тоже срываются.
  float delay=block.z*1.18;
  float slipRate=smoothstep(delay,delay+.35,age)*(1.-smoothstep(1.25,2.65,age-delay));
  return vec3(w*slipRate,w*smoothstep(2.1,3.65,age-delay),block.z);
}
// Поток через общую грань: верхняя ячейка теряет ровно столько,
// сколько получает нижняя. Через закрытую часть плотины грунт не проходит.
float slip(ivec2 c,ivec2 q,vec4 a){
  if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(N))))return 0.;
  vec4 b=rd(tA,q); bool down=a.x>b.x;
  vec4 src=down?a:b;
  if(src.x<2.||src.w<.001)return 0.;
  float pass=1.;
  if(uBarriers>0){
    vec4 gate=texelFetch(tBarrier,min(c,q),0);
    int axis=c.x==q.x?1:0;
    if(gate[axis]-512.>src.x)pass-=gate[axis+2];
  }
  float slope=abs(a.x-b.x)/L;
  float rate=scar(down?c:q).x*clamp(pass,0.,1.)*smoothstep(.14,.70,slope);
  return sign(a.x-b.x)*rate*min(.22*src.w,dt*1.48);
}
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=ivec2(0,1);
  vec4 a=rd(tA,c),g=rd(tG,c);oA=a;oG=g;
  if(distance(wpos(c),uMelt.xy)>1.8*max(uMeltR.x,uMeltR.y)+L)return;
  vec3 patchState=scar(c);
  // Однократное разрушение породы на месте. Высота не меняется,
  // на следующем шаге этот слой может съехать через общие грани.
  if(uQuarry>0.&&uSlipTime<=dt+.00001&&a.x>2.){
    vec2 d=wpos(c)-uMelt.xy;
    vec3 body=slideProfile(dot(d,uMelt.zw)/uMeltR.x,dot(d,vec2(-uMelt.w,uMelt.z))/uMeltR.y,uMelt.xy);
    vec4 mat=ground((vec2(c)+.5)/float(N));
    float slope=length(vec2(rd(tA,c+X).x-rd(tA,c-X).x,rd(tA,c+Y).x-rd(tA,c-Y).x))/(2.*L);
    float exposure=(1.-smoothstep(.1,3.8,a.w))*(1.-smoothstep(.65,1.02,body.x));
    float cut=exposure*smoothstep(.32,.72,slope)*(1.-mat.g)*(2.4+uQuarry-.85*mat.a);
    oA.w=max(a.w,cut);
    return;
  }
  if(uQuarry>0.&&uSlipTime<=dt+.00001)return;
  float loss=(slip(c,c-X,a)+slip(c,c+X,a)+slip(c,c-Y,a)+slip(c,c+Y,a));
  a.x-=loss;a.w-=loss;
  // Размокает только доступный рыхлый слой, скала остаётся на месте.
  vec3 soil=ground((vec2(c)+.5)/float(N)).rgb;
  float loose=clamp(1.+.18*soil.g-.23*soil.r-.32*soil.b,.58,1.18);
  float m=a.x<2.?0.:min(uMeltR.z*dt*patchState.y*loose*mix(1.65,.64,patchState.z),max(0.,a.w));
  a.x-=m;a.w-=m;a.z+=m;a.y+=m*1.05;
  float moved=abs(loss)+m;
  g.x*=exp(-moved*5.);g.y=max(g.y,smoothstep(.001,.08,moved));
  g.z=min(1.,g.z+moved*1.2);
  oA=a;oG=g;
}`;
const EJECT = `uniform vec4 uImpact; uniform vec3 uChips,uFlight; uniform float uR,uAmt,uStone;
// Высота вынутой породы, вытесненной воды и унесённой взвеси.
// Одна и та же функция для расхода и прихода на общей сетке.
vec3 ejectAt(ivec2 cell,vec4 a){
  vec2 d=(wpos(cell)-uImpact.xy)/uR,axis=uImpact.zw;
  float r=length(vec2(dot(d,axis)/uStone,dot(d,vec2(-axis.y,axis.x))));
  float q=r*(1.+.048*sin(d.x*13.+d.y*4.)+.034*sin(d.y*17.-d.x*7.));
  float cut=min(max(0.,a.x+26.),uAmt*pow(max(0.,1.-q*q),1.5));
  float share=.86*(1.-smoothstep(.20,1.04,q))*min(1.,uAmt/max(a.y,.001));
  return vec3(cut,a.y*share,a.z*share);
}
float chipVolume(ivec2 src){
  return all(equal(src,ivec2(uChips.xy)))?uChips.z:0.;
}
float airborne(vec4 a){
  return uFlight.z>0.? .76*(1.-smoothstep(.2,6.,a.y)):0.;
}
ivec2 flight(vec2 dir){
  vec2 axis=uImpact.zw;
  return ivec2(round((dir+axis*dot(dir,axis)*(uStone-1.))*1.08*uR/L));
}
float portion(vec2 dir){return (1.+.28*dot(dir,uImpact.zw)*step(1.001,uStone))/16.;}
`;
// Малое окно вокруг эпицентра. В полёт уходит часть смеси после
// выделения крупных камней. Вытеснение воды остаётся мгновенным.
const LAUNCH = `${EJECT} out vec4 o;
void main(){
  ivec2 c=ivec2(uFlight.xy)+ivec2(gl_FragCoord.xy);
  vec4 a=rd(tA,c);
  float depth=max(0.,ejectAt(c,a).x-chipVolume(c));
  o=vec4(0.);
  if(depth<=0.||airborne(a)<=0.)return;
  vec2 uv=(vec2(c)+.5)/float(N);
  vec4 cap=texture(tSoil,uv);
  float loose=min(depth,a.w),top=min(loose,cap.a);
  vec3 soil=top*cap.rgb+(loose-top)*texture(tSoil0,uv).rgb+(depth-loose)*vec3(0.,0.,1.);
  o=vec4(soil/depth,depth*airborne(a));
}`;
const LANDING = `uniform sampler2D tFall; uniform vec3 uFlight;
vec4 landed(ivec2 c){
  ivec2 p=c-ivec2(uFlight.xy);
  if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(uFlight.z))))return vec4(0.);
  return texelFetch(tFall,p,0);
}`;
const LANDFILL = `${LANDING} layout(location=0) out vec4 oA;layout(location=1) out vec4 oG;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  oA=rd(tA,c);oG=rd(tG,c);
  float h=landed(c).a;
  oA.x+=h;oA.w+=h;
  oG.w=max(oG.w,.44*smoothstep(.1,2.,h));
  oG.x*=1.-smoothstep(.05,.5,h);
}`;
const LANDBED = `${LANDING} out vec4 o;
void main(){
  o=texture(tSoil,vUv);
  vec4 addSoil=landed(ivec2(vUv*float(N)));
  if(addSoil.a>0.)o=vec4((o.rgb*o.a+addSoil.rgb)/(o.a+addSoil.a),min(60.,o.a+addSoil.a));
}`;
// Состав выброса на валу: сначала снимается насыпь, затем родной
// грунт и дроблёная порода. Тот же перенос, что в BRUSH.
const CAST = `${EJECT} out vec4 o;
void main(){
  ivec2 c=ivec2(vUv*float(N));
  o=texture(tSoil,vUv);
  if(length(wpos(c)-uImpact.xy)>2.6*uStone*uR)return;
  vec4 a=rd(tA,c);
  float cut=ejectAt(c,a).x;
  float left=max(0.,o.a-cut),added=0.;
  vec3 mixSoil=o.rgb*left;
  for(int i=0;i<16;i++){
    float angle=6.2831853*float(i)/16.;
    vec2 dir=vec2(cos(angle),sin(angle));
    ivec2 shift=flight(dir),src=c-shift,dst=c+shift;
    if(any(lessThan(dst,ivec2(0)))||any(greaterThanEqual(dst,ivec2(N)))){
      float kept=min(o.a,cut)*portion(dir);
      left+=kept;mixSoil+=kept*o.rgb;
    }
    if(any(lessThan(src,ivec2(0)))||any(greaterThanEqual(src,ivec2(N))))continue;
    vec4 b=rd(tA,src);
    float depth=max(0.,ejectAt(src,b).x-chipVolume(src));
    if(depth<=0.)continue;
    vec2 uv=(vec2(src)+.5)/float(N);
    vec4 cap=texture(tSoil,uv);
    float loose=min(depth,b.w),top=min(loose,cap.a);
    mixSoil+=(1.-airborne(b))*portion(dir)*(top*cap.rgb+(loose-top)*texture(tSoil0,uv).rgb+(depth-loose)*vec3(0.,0.,1.));
    added+=(1.-airborne(b))*portion(dir)*depth;
  }
  if(left+added>.0001)o.rgb=mixSoil/(left+added);
  o.a=min(60.,left+added);
}`;
const BRUSH = `${EJECT} layout(location=0) out vec4 oA; layout(location=1) out vec4 oG;
uniform sampler2D tP0,tP1; uniform float uReach; uniform vec3 uO; uniform int uTool;
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c), g=rd(tG,c); vec2 p=wpos(c); vec4 P0=texelFetch(tP0,ivec2(0),0), P1=texelFetch(tP1,ivec2(0),0);
  oA=a; oG=g;
  if(uTool==9){
    vec2 d=(p-uImpact.xy)/uR,axis=uImpact.zw;
    if(length(d)>2.6*uStone)return;
    float q=length(vec2(dot(d,axis)/uStone,dot(d,vec2(-axis.y,axis.x))));
    vec3 take=ejectAt(c,a),put=vec3(0.);
    float sent=0.;
    // Целочисленные смещения обратимы. Если приёмник за краем
    // мира, его доля остаётся на месте. Только один проход при ударе.
    for(int i=0;i<16;i++){
      float ang=6.2831853*float(i)/16.;
      vec2 dir=vec2(cos(ang),sin(ang));
      ivec2 delta=flight(dir);
      float weight=portion(dir);
      ivec2 src=c-delta,dst=c+delta;
      if(all(greaterThanEqual(dst,ivec2(0)))&&all(lessThan(dst,ivec2(N))))sent+=weight;
      if(all(greaterThanEqual(src,ivec2(0)))&&all(lessThan(src,ivec2(N))))
      {
        vec4 b=rd(tA,src);
        vec3 incoming=ejectAt(src,b);
        incoming.x=max(0.,incoming.x-chipVolume(src))*(1.-airborne(b));
        put+=weight*incoming;
      }
    }
    oA.xyz+=put-sent*take;
    oA.w=max(0.,a.w-sent*take.x)+put.x;
    oG.w=max(oG.w,.44*smoothstep(.1,2.,put.x));
    oG.x*=smoothstep(.96,1.35,q); oG.y=max(g.y,1.-smoothstep(.99,1.35,q));
    return;
  }
  if(P1.w<.5||(uReach>0.&&distance(P1.xyz,uO)>uReach)) return; if(P0.w<.5) P0=P1;
  vec2 ab=P1.xz-P0.xz, ap=p-P0.xz; float t=clamp(dot(ap,ab)/(dot(ab,ab)+1e-5),0.,1.); float r=length(ap-ab*t)/uR; if(r>=1.||a.x<-20.) return; float w=(1.-r*r); w*=w; float m=uAmt*w;
  if(uTool==1){ float so=min(m,a.w); float cut=so+(m-so)*.45; cut=min(cut,max(0.,a.x+26.)); a.w-=so; a.x-=cut; g.x*=exp(-m*6.); g.y=min(1.,g.y+m*3.); }
  if(uTool==2){ m=min(m,max(0.,240.-a.x)); a.x+=m; a.w=uStone>.5?a.w*exp(-m*9.):a.w+m; g.x*=exp(-m*6.); } // насыпь не будит оползень: гора под ней стоит
  if(uTool==5) g.x*=1.-.95*w;
  if(uTool==3) a.y+=m*1.2; oA=a; oG=g; }`;
// Вода уходит в шахты и выходит из них: uSink это клетка x, z и сколько метров прибавить
const SINK = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG; uniform vec4 uSink[16]; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); oA=rd(tA,c); oG=rd(tG,c); for(int i=0;i<16;i++){ if(uSink[i].w>.5&&ivec2(uSink[i].xy)==c){ float d=max(0.,oA.y+uSink[i].z); oA.z*=min(1.,d/max(oA.y,1e-4)); oA.y=d; } } }`;
// Грунт: своя карта 1024 на 1024. Кисть кладёт выбранный материал, а сползающая земля уносит свой грунт с собой
const SOIL0 = `out vec4 o; uniform sampler2D tDebris; uniform float uUnpack; void main(){ o=texture(tDebris,vUv); if(uUnpack<0.) o.a=0.; else if(uUnpack>0.) o.a*=o.a*uUnpack; }`; // в сохранении толщина слоя сжата корнем до байта
const PAINT = `out vec4 o; uniform sampler2D tP0,tP1; uniform float uR,uAmt,uStone,uReach; uniform vec3 uO; uniform int uTool; uniform vec4 uMatl; void main(){ vec4 s=texture(tSoil,vUv); o=s; vec2 p=(vUv-.5)*${W}; vec4 P0=texelFetch(tP0,ivec2(0),0), P1=texelFetch(tP1,ivec2(0),0); if(P1.w<.5||(uReach>0.&&distance(P1.xyz,uO)>uReach)) return; if(P0.w<.5) P0=P1;
  vec2 ab=P1.xz-P0.xz, ap=p-P0.xz; float t=clamp(dot(ap,ab)/(dot(ab,ab)+1e-5),0.,1.), r=length(ap-ab*t)/uR; if(r>=1.) return; float w=(1.-r*r); w*=w; float m=uAmt*w;
  if(uTool==1) o.a=max(0.,s.a-m); else if(uStone>.5) o.a=s.a*exp(-m*9.); else o=vec4(mix(s.rgb,uMatl.rgb,m/(m+min(s.a,.3)+1e-4)),s.a+m); }`;
const STIR = `uniform sampler2D tNative; out vec4 o; ${SLUMP}
void main(){ vec4 s=texture(tSoil,vUv); o=s; ivec2 c=ivec2(vUv*float(N)); vec4 a=rd(tA,c); if(a.x<-14.&&rd(tNative,c).x<-14.) return; vec4 v=rd(tV,c); float g=rd(tG,c).w, m=0., out_=0.; vec3 t=vec3(0.); vec3 hc=hold(texture(tSoil0,at(c)).rgb); vec4 pc=texture(tSoil,at(c));
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ if(i==0&&j==0) continue; ivec2 q=c+ivec2(i,j); if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(N)))) continue; vec4 b=rd(tA,q); if(b.x<-14.&&rd(tNative,q).x<-14.) continue;
    float limitSlope;
    float f=slump(a,b,L*length(vec2(i,j)),v,rd(tV,q),hc,hold(texture(tSoil0,at(q)).rgb),
      smoothstep(.05,.35,max(g,rd(tG,q).w)),pc,texture(tSoil,at(q)),limitSlope);
    if(f>0.) out_+=f; else if(f<0.){ m-=f; t-=f*ground(at(q)).rgb; } }
  float T=max(0.,s.a-out_-dt*.06*smoothstep(1.,4.,length(v.xy))*smoothstep(.05,.4,a.y)); o=vec4(m>1e-4?(s.rgb*T+t)/(T+m):s.rgb,min(T+m,60.)); }`;
// Луч из камеры в рельеф, результат остаётся на видеокарте
const PICK = `${EARTH_GLSL} out vec4 o; uniform vec3 uO,uD; uniform float uSurf;
float H(vec2 p){ vec4 a=bl(tA,(p/${W}+.5)*float(N)-.5); vec3 cut=spadeAt(p); return a.x+cut.x+max(0.,a.y+cut.z)*uSurf; }
void main(){ float t=.3,pt=0.; o=vec4(0); for(int i=0;i<480;i++){ vec3 p=uO+uD*t; float g=p.y-H(p.xz);
    if(g<0.){ float a=pt,b=t; for(int k=0;k<10;k++){ float m=.5*(a+b); vec3 q=uO+uD*m; if(q.y<H(q.xz)) b=m; else a=m; } vec3 q=uO+uD*b; if(max(abs(q.x),abs(q.z))<${HW}) o=vec4(q,1.); return; }
    pt=t; t+=max(.3+t*.0012,g*.45); if(t>8000.) return; } }`;
// Значения в точках, нужных процессору: игрок, скорость, камера, цель камеры, курсор, шум воды вокруг
const TIMBER_PROBE = `out vec4 o; uniform sampler2D tTimberPts,tSediment; void main(){vec4 p=texelFetch(tTimberPts,ivec2(int(gl_FragCoord.x),0),0);vec2 q=(p.xy/${W}+.5)*float(N)-.5;vec4 a=bl(tA,q),v=bl(tV,q);
  if(p.w>0.){
    vec4 dirt=bl(tSediment,q);
    float soft=smoothstep(.04,.68,v.w)*(1.-.6*smoothstep(.08,.14,dirt.g));
    float depth=min(p.w,dirt.a*soft);
    a.x-=depth;
    if(a.y>.01)a.y+=depth;
  }
  o=vec4(a.xy,v.xy*(p.z>.5?1.+.9*smoothstep(.12,.5,a.z/max(a.y,.05)):1.));}`;
const PROBE = `${EARTH_GLSL}${SHORE_GLSL} out vec4 o; uniform vec3 uBank;
float coverage(vec2 p){
  ivec2 b=ivec2(floor(p));vec2 f=fract(p);
  vec4 wet=smoothstep(.004,.019,vec4(rd(tA,b).y,rd(tA,b+ivec2(1,0)).y,rd(tA,b+ivec2(0,1)).y,rd(tA,b+1).y));
  f=shoreCoords((p+.5)*L,f,wet,float(N));
  return mix(mix(wet.x,wet.y,f.x),mix(wet.z,wet.w,f.x),f.y);
}
 uniform vec4 uPts; uniform vec2 uPt2; uniform sampler2D tP1,tWind,tWash,tSediment,tFrost; uniform vec3 uHandTree; uniform vec4 uCrackPaths[8]; uniform int uProbeIce;
void main(){ int i=int(gl_FragCoord.x); vec2 p=i<2?uPts.xy:i==2?uPts.zw:uPt2; if(i==4){ o=texelFetch(tP1,ivec2(0),0); return; } vec2 q=(p/${W}+.5)*float(N)-.5;
  if(i>=51+${SIDE*SIDE}){ // лёд и смытый снег вокруг человека
    if(uBank.z<.5){o=vec4(0.);return;}
    int k=i-${51+SIDE*SIDE};
    o=bl(tFrost,((uBank.xy+vec2(k%${SIDE},k/${SIDE}))/${W}+.5)*float(N)-.5);return;
  }
  if(i>=51){
    if(uBank.z<.5){o=vec4(0.);return;}
    int k=i-51;
    vec2 cell=((uBank.xy+vec2(k%${SIDE},k/${SIDE}))/${W}+.5)*float(N)-.5;
    vec2 a=bl(tA,cell).xy;
    a.y*=smoothstep(.32,.54,coverage(cell));
    o=vec4(a,bl(tV,cell).xy);return;
  }
  if(i>=11){
    if(uProbeIce==0){o=vec4(0);return;}
    int j=i-11;
    vec4 path=uCrackPaths[j/5];
    vec2 point=mix(path.xy,path.zw,float(1+j%5)*.2);
    vec2 cell=(point/${W}+.5)*float(N)-.5;
    o=vec4(bl(tA,cell).xy,bl(tV,cell).xy);
    return;
  }
  if(i==10){
    vec2 qHit=(texelFetch(tP1,ivec2(0),0).xz/${W}+.5)*float(N)-.5;
    // Свободный канал 43: доля мокрых соседей под ногами, до интерполяции глубины.
    vec2 foot=(uPts.xy/${W}+.5)*float(N)-.5,f=fract(foot);
    o=vec4(max(0.,bl(tA,qHit).y+spadeAt(texelFetch(tP1,ivec2(0),0).xz).z),bl(tV,qHit).xy,coverage(foot));
    return;
  }
  if(i>=8){
    vec2 uv=uPts.xy/${W}+.5;
    ivec2 cell=ivec2(uv*float(N));
    o=i==8?vec4(ground(uv).rgb,rd(tA,cell).w):rd(tG,cell);
    if(i==9){vec4 dirt=texture(tSediment,uv);o.yz=vec2(dirt.a*smoothstep(.04,.68,rd(tV,cell).w),clamp((dirt.g-.109)*28.,-1.,1.));}
    return;
  }
  if(i==1){ o=bl(tV,q); return; } if(i==6){ if(uHandTree.z>.5){ivec2 tc=ivec2((uHandTree.xy/${W}+.5)*float(N));o=vec4(uHandTree.xy,rd(tA,tc).x,rd(tG,tc).z);return;} o=vec4(ground(texelFetch(tP1,ivec2(0),0).xz/${W}+.5).rgb,rd(tA,ivec2((texelFetch(tP1,ivec2(0),0).xz/${W}+.5)*float(N))).w); return; }
  if(i==7){ o=vec4(0); for(int j=0;j<90;j++){ float a=float(j)*2.4, r=4.+float(j)*2.2; float w=rd(tG,ivec2(((uPt2+r*vec2(cos(a),sin(a)))/${W}+.5)*float(N))).w; o.x+=step(.2,w)/(1.+r*.02); } o.y=texture(tWash,uPts.xy/${W}+.5).x; return; } // оползень рядом
  if(i==5){ o=vec4(0); for(int j=0;j<24;j++){ float a=float(j)*2.4, r=3.+float(j)*2.2; ivec2 z=ivec2(((uPt2+r*vec2(cos(a),sin(a)))/${W}+.5)*float(N)); vec4 A=rd(tA,z), V=rd(tV,z); float w=1./(1.+r*.08); if(A.x>.3) o.x+=w*min(A.y,1.)*min(length(V.xy),6.)*(1.+V.z); else o.y+=w*(.35+V.z+min(length(V.xy),2.)*.4); } o.z=rd(tG,ivec2((uPts.xy/${W}+.5)*float(N))).z; o.w=texture(tWind,uPts.zw/${W}+.5).z; return; }
  o=bl(tA,q); vec3 cut=spadeAt(p); o.x+=cut.x; o.y=max(0.,o.y+cut.z); }`;
// Во время работы кистью обновляем только место под ней (uNear > 0): остальная вода продолжает двигаться плавно
// Цвет взвеси: плывёт вместе с водой, а размытый грунт подмешивает свой. tDebris: земля до размыва, по ней видно, сколько смыло
const SILT = `${TSU} uniform float uFl; layout(location=0) out vec4 o; layout(location=1) out vec4 oD; uniform sampler2D tLog,tDebris,tDrift; // oD: куда по инерции несёт муть в открытом море
vec3 hue(ivec2 c, vec4 a){ vec4 s=ground((vec2(c)+.5)/float(N)); float m=max(0.,1.-s.r-s.g-s.b); vec3 k=(vec3(.200,.074,.030)*s.r+vec3(.205,.143,.070)*s.g+vec3(.135,.128,.112)*s.b+vec3(.125,.076,.038)*m)/(s.r+s.g+s.b+m); return mix(vec3(.125,.120,.110),k,smoothstep(0.,.4,a.w)); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c), b=rd(tDebris,c); float deep=smoothstep(6.,11.,-a.x); vec2 V=rd(tV,c).xy, D=vec2(0.); if(a.x<-3.){ D=rd(tDrift,c).xy; D=bl(tDrift,vec2(c)-D*dt/L).xy*exp(-dt*.012); D=mix(V*smoothstep(.6,2.,length(V)),D,deep);
    // Придонная взвесь отстаёт от поверхностного потока при смене направления.
    float back=smoothstep(.3,3.,-dot(V,uTs.xy))*smoothstep(.4,3.,a.y);
    D=mix(D,V*.58,back*(1.-exp(-dt*.72))*uFl); } vec2 P=vec2(0.); float vv=length(V); if(a.x>-1.5&&a.y>.12&&vv>.5){ ivec2 X=ivec2(2,0), Y=ivec2(0,2); vec2 s=vec2(rd(tA,c+X).x-rd(tA,c-X).x,rd(tA,c+Y).x-rd(tA,c-Y).x)/(4.*L); float l=length(s); if(l>.03){ vec2 n=s/l, u=rd(tV,c-ivec2(round(V/vv*2.))).xy; P=n*max(0.,dot(mix(V,u,.65),n))*smoothstep(.03,.14,l); } } P=mix(rd(tDrift,c).zw,P,.12); oD=vec4(D,P); /* zw: куда и как сильно струя бьёт в берег. Берег ищем по уклону дна на две клетки, а струю берём выше по течению: на прямом русле она идёт вдоль берега и не точит его */ V+=D*deep; vec4 old=rd(tLog,c);
  float layer=clamp(old.a+b.z-a.z,0.,.25);
  // Высыхает влага V.w. Толщина слоя меняется лишь при переносе.
  if(max(a.z,b.z)<1e-6){ o=vec4(layer>.0001?old.rgb:hue(c,a),layer); return; } vec2 q=vec2(c)-V*dt/L; ivec2 i=ivec2(floor(q)); vec2 f=q-vec2(i); vec4 s=vec4(0.);
  for(int k=0;k<4;k++){ ivec2 e=ivec2(k&1,k>>1), n=i+e; vec2 w=mix(1.-f,f,vec2(e)); float m=w.x*w.y*(rd(tDebris,n).z+1e-6); s+=vec4(rd(tLog,n).rgb*m,m); }
  o=vec4(mix(s.rgb/max(s.w,1e-9),hue(c,a),clamp((a.z-b.z)/max(a.z,1e-6),0.,1.)),layer); }`;
const NEAR = `uniform sampler2D tP0,tP1; uniform float uNear; bool skip(ivec2 c){ if(uNear<=0.) return false; vec4 a=texelFetch(tP0,ivec2(0),0), b=texelFetch(tP1,ivec2(0),0); if(b.w<.5) return true; if(a.w<.5) a=b; vec2 d=b.xz-a.xz, q=wpos(c)-a.xz; return length(q-d*clamp(dot(q,d)/(dot(d,d)+1e-5),0.,1.))>uNear; }`;
// Высоты для сеток: y воды у сухих клеток продолжает уровень соседей, чтобы берег был ровным
const HEIGHTS = `out vec4 o; ${NEAR} void main(){ ivec2 c=ivec2(gl_FragCoord.xy); if(skip(c)) discard; vec4 a=rd(tA,c); float w=a.x+a.y;
  if(a.y<.012){ float s=0.,n=0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec4 q=rd(tA,c+ivec2(i,j)); if(q.y>=.012){ s+=q.x+q.y; n+=1.; } } w = n>0. ? min(s/n, a.x-.02) : a.x-1.5; w=max(w,a.x-3.); }
  else if(a.y>.8){ float s=0.,n=0.; for(int k=0;k<4;k++){ vec4 q=rd(tA,c+(k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1))); if(q.y>.3){ s+=q.x+q.y; n+=1.; } } if(n>1.) w+=clamp(s/n-w,-.35,.35)*.36; } // зубцы на стене цунами
  o=vec4(w,a.x,a.y,a.w); }`;
const SURFACE = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2; uniform sampler2D tH; ${NEAR}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy), X=ivec2(1,0), Y=ivec2(0,1); if(skip(c)) discard; vec4 e=rd(tH,c+X),q=rd(tH,c-X),n=rd(tH,c+Y),s=rd(tH,c-Y);
  o0=vec4(e.y-q.y, n.y-s.y, e.x-q.x, n.x-s.x)/(2.*L); vec4 a=rd(tA,c), v=rd(tV,c), k=rd(tG,c); o1=vec4(a.x,a.y,v.z,v.w); o2=vec4(v.xy,k.x,a.y>.01?a.z/max(a.y,.05):0.); }`;
// RG32F читается не на всех устройствах. Сохраняем два расхода,
// влажность и подвижность грунта через свободную текстуру RGBA32F.
const FLOW_LOAD = `uniform sampler2D tLog;
layout(location=0) out vec4 oA;layout(location=1) out vec4 oV;
void main(){
  ivec2 c=ivec2(gl_FragCoord.xy);
  oA=rd(tA,c);
  oV=vec4(0.,0.,0.,rd(tLog,c).z);
}`;
const FLOW_STATE = `layout(location=0) out vec4 o;layout(location=1) out vec4 spare;
void main(){
  spare=vec4(0.);
  ivec2 c=ivec2(gl_FragCoord.xy);
  o=vec4(rd(tQ,c).xy,rd(tV,c).w,rd(tG,c).w);
}`;
const COPY = `layout(location=0) out vec4 oA; layout(location=1) out vec4 oG; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); oA=rd(tA,c); oG=rd(tG,c); }`;
const SRC = `out vec4 o; uniform vec4 uSpr[${MAX_SPRINGS}]; void main(){ vec2 p=(vUv-.5)*${W}; o=vec4(0); for(int i=0;i<${MAX_SPRINGS};i++){ vec4 S=uSpr[i]; if(S.w<=0.) continue; float R=abs(S.z), r=length(p-S.xy)/R, w=max(0.,1.-r*r); o.x+=S.w*w*2./(3.14159*R*R); if(S.z>0.) o.y=max(o.y,w); } }`;
// Где на карте есть вода: пустые плитки не рисуем
const WETMAP = `out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy)*16; float w=0.; // Шаг в две клетки пропускал узкие ручьи. Прерываем поиск на первой воде.
  for(int j=-3;j<19 && w<=.012;j++) for(int i=-3;i<19;i++){
    w=max(w,rd(tA,c+ivec2(i,j)).y);
    if(w>.012)break;
  } /* с запасом в 3 клетки: плитка воды готова раньше, чем до неё дотечёт */ o=vec4(w>.012?1.:0.); }`;
// Смытые деревья: каждое бревно помнит место и поворот. Пока дерево стоит, w = 0; упало: плывёт по течению, на мели лежит, в море постепенно тонет
export const LOGS = 56; // 56 на 56
// o = место, поворот, жизнь; oB = высота, скорость по высоте, скорость по земле. Скорость набирается постепенно, поэтому стволы не дёргаются
const LOG = `layout(location=0) out vec4 o; layout(location=1) out vec4 oB; uniform float uOcean; uniform sampler2D tTree,tLog,tLogB,tHa,tH,tS,tDebris,tGa,tSa; uniform float uMixG; uniform vec3 uShove; uniform float uDt,uTime,uMix; uniform vec4 uTs; vec4 hb(vec2 p){ vec2 q=(p/${W}+.5)*float(N)-.5; return mix(bl(tHa,q),bl(tH,q),uMix); } vec4 cell(sampler2D t, vec2 p){ return rd(t,ivec2((p/${W}+.5)*float(N))); }
vec2 curl(vec2 p){ float t=uTime*.013; return vec2(cos(p.y*.021+t)+.6*cos(p.y*.047-p.x*.013+t*1.7),-cos(p.x*.018-t*1.3)-.6*sin(p.x*.043+p.y*.011-t))*.55; } // круговороты без схождений: плавающее не собирается в линию
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 T=texelFetch(tTree,c,0), S=texelFetch(tLog,c,0), B=texelFetch(tLogB,c,0); o=S; oB=B; if(T.z<=0.) return; vec2 r=fract(T.xy*.731); vec4 h=hb(S.w<.5?T.xy:S.xy);
  if(S.w<.5){ float g=mix(cell(tGa,T.xy).z,cell(tG,T.xy).z,uMixG); bool z=dot(uTs.xy,uTs.xy)>.5; o=vec4(T.xy,z?atan(uTs.y,uTs.x)+(r.x-.5)*1.2:r.x*6.28,g>.8?1.:0.); oB=vec4(h.y+.5,0.,z?uTs.xy*2.:vec2(0.)); return; }
  vec2 want_=vec2(0.); float sea=smoothstep(-2.,-8.,h.y), deep=smoothstep(.15,.6,h.z), y=B.x, vy=B.y, dip=h.x-y; vec2 vel=B.zw; bool swim=h.z>.25&&dip>-.6; float grip=.8;
  if(swim){ want_=mix(texture(tSa,S.xy/${W}+.5).xy,texture(tS,S.xy/${W}+.5).xy,uMix)*(.75+.2*r.x); vec2 D=vec2(0.); for(int i=0;i<4;i++){ float a=float(i)*1.571+.6; D+=texture(tShore,(S.xy+vec2(cos(a),sin(a))*45.)/${W}+.5).yz*.25; } float want=r.y<.22?0.:-mix(9.,40.,fract(r.y*7.3+r.x)), away=r.y<.22?-.45:smoothstep(want-3.,want+5.,h.y)*1.6; // у каждого дерева своя глубина, куда его вынесет; часть прибивает к берегу
    sea*=smoothstep(.15,.95,uOcean);want_=mix(want_,curl(S.xy)+D*away,sea); if(r.y>=.22) want_+=D*uOcean*1.4*smoothstep(1.,-2.,h.y)*(1.-sea);
    vec2 push=vec2(0.); int base=int(mod(floor(uTime*.9),8.))*392; for(int i=0;i<392;i++){ int k=(c.y*${LOGS}+c.x+base+i+1)%${LOGS * LOGS}; vec4 q=texelFetch(tLog,ivec2(k%${LOGS},k/${LOGS}),0); if(q.w<.5||q.w>2.6) continue; vec2 e=S.xy-q.xy; float l=length(e); if(l<16.&&l>.01) push+=e/l*(16.-l)*.35; } want_+=clamp(push,-3.,3.)*.6; } // стволы расталкивают друг друга
  else { float m=cell(tG,S.xy).w; vec2 g=texture(tDebris,S.xy/${W}+.5).xy; float gl=length(g); grip=dip>-.6||y<h.y+.6?5.:.05; if(m>.15&&gl>.08){ want_=-g/gl*min(9.,3.+gl*8.)*smoothstep(.15,.5,m); grip=2.; } } // едет вместе с оползнем
  if(int(uShove.z)-1==c.y*${LOGS}+c.x) vel+=uShove.xy; vel+=(want_-vel)*(1.-exp(-uDt*grip)); float sp=length(vel); if(sp>13.) vel*=13./sp;
  vec2 side=vec2(cos(S.z),sin(S.z))*3., a=texture(tS,(S.xy+side)/${W}+.5).xy-texture(tS,(S.xy-side)/${W}+.5).xy; float w=dot(a,vec2(-side.y,side.x))/9.*(1.-sea)*deep; S.z+=clamp(w,-.8,.8)*uDt+sin(uTime*.05+r.x*6.28)*.10*uDt*deep; // разное течение у концов разворачивает бревно
  vec2 p=S.xy+vel*uDt; vec4 k=hb(p); if(k.y<y+1.2) S.xy=clamp(p,vec2(-${HW}),vec2(${HW})); else vel*=.3; h=hb(S.xy);
  float surf=h.x-.05, floor_=h.y+.22; if(h.z>.25&&y<surf+.3){ float up=clamp((surf-y)*1.6,-2.5,2.2+1.6*r.x); vy+=(up-vy)*(1.-exp(-uDt*2.5)); } else vy=max(vy-9.8*uDt,-14.); // накрытое волной дерево уходит под воду и всплывает не сразу
  y+=vy*uDt; if(h.z>.25&&y>surf&&vy>0.){ y=mix(y,surf,1.-exp(-uDt*6.)); vy*=.5; } if(y<floor_){ y+=(floor_-y)*(1.-exp(-uDt*10.)); vy=max(vy,0.); if(y<floor_-1.5) y=floor_-1.5; }
  if(h.y<-7.) S.w=min(S.w+uDt/240.,3.); o=S; oB=vec4(y,vy,vel); }`;
const NEAR_H = `vec4 hb(vec2 p){ return bl(tH,(p/${W}+.5)*float(N)-.5); } vec4 cell(sampler2D t, vec2 p){ return rd(t,ivec2((p/${W}+.5)*float(N))); }`;
// Валуны: их катят мегаволна и оползни. o = место, высота земли, сколько прокатился
export const ROCKS = 128; // до 128 на 128
const ROCK = `out vec4 o; uniform sampler2D tTree,tLog,tH,tS,tDebris; uniform vec3 uShove; uniform float uDt,uFl; ${NEAR_H}
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 T=texelFetch(tTree,c,0), S=texelFetch(tLog,c,0); o=S; if(T.z<=0.) return; vec4 h=hb(S.xy), g=cell(tG,S.xy); vec2 v=vec2(0.), gr=texture(tDebris,S.xy/${W}+.5).xy; float gl=length(gr);
  if(h.z>.2){ vec2 f=texture(tS,S.xy/${W}+.5).xy; float sp=length(f)*sqrt(min(1.,h.z/T.z)), need=2.8+2.8*sqrt(T.z); if(sp>need){v=f/max(length(f),.01)*(sp*sp-need*need)/max(sp,1.)*.39;vec2 uphill=gr/max(gl,.001);v-=uphill*max(0.,dot(v,uphill))*smoothstep(.18,.85,gl);} }
  { vec4 f=texture(tS,S.xy/${W}+.5); float th=smoothstep(.16,.45,f.w), sp=length(f.xy)*sqrt(min(1.,h.z/T.z)), need=1.1+1.3*sqrt(T.z); if(th>0.&&h.z>.12&&sp>need) v+=f.xy/max(length(f.xy),.01)*(sp-need)*.8*th; } // густая грязь несёт даже валуны
  if(gl>.1&&(g.w>.15||(gl>.85&&g.y>.2))) v+=-gr/gl*min(11.,3.+gl*8.)*max(smoothstep(.15,.5,g.w),step(.85,gl)*.5)*(.7+.5*fract(T.x*.37));
  if(int(uShove.z)-1==c.y*${ROCKS}+c.x) v+=uShove.xy;
  vec2 d=v*uDt, p=clamp(S.xy+d,vec2(-${HW}),vec2(${HW})); o=vec4(p,hb(p).y,S.w+length(d)/T.z); }`;
const COPY2 = `layout(location=0) out vec4 o; layout(location=1) out vec4 oB; uniform sampler2D tLog,tLogB; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=texelFetch(tLog,c,0); oB=texelFetch(tLogB,c,0); }`;
const COPY1 = `out vec4 o; uniform sampler2D tLog; void main(){ o=texelFetch(tLog,ivec2(gl_FragCoord.xy),0); }`;
// След воды, WASHN на WASHN: x = снег смыт, y = лежит ил или грязь, z = насколько она высохла (корка с трещинами). Во второй текстуре глубина воды и высота земли перед ударом волны. uDt < 0: запомнить, что было
export const WASHN = 512, SCARS = 16;
const WASH = `layout(location=0) out vec4 o; layout(location=1) out vec4 oB; uniform sampler2D tLog,tLogB; uniform float uDt,uFl,uRain,uTime,uSnowing; ${CELLS} void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=texelFetch(tLog,c,0); oB=texelFetch(tLogB,c,0); vec4 a=bl(tA,vUv*float(N)-.5); if(uDt<0.){ oB=vec4(a.y,a.x,0.,0.); return; }
  float load=a.z/max(a.y,.05); bool wave=uFl>0.&&a.y>.2&&a.y-oB.x>.15, mudd=load>.10&&a.y>.03&&a.x>.2; if(wave) o.xy=min(vec2(1.),o.xy+uDt*uFl*vec2(1.2,.5)); if(mudd) o.xy=min(vec2(1.),o.xy+uDt*smoothstep(.10,.3,load)*vec2(1.6,1.2)); vec2 P=(vUv-.5)*${W}; float dice=fract(sin(dot(vec2(c),vec2(12.98,78.23))+fract(uTime*.0719)*311.7)*43758.5); /* порциями .01: мельче теряется в половинной точности */ if(!wave&&!mudd) o.xy=max(vec2(0.),o.xy-.01*step(vec2(dice),uDt*100.*vec2(uSnowing<0.?1./900.:uSnowing*rainAt(P)/700.,1./7200.)));
  float wet=max(smoothstep(.01,.05,a.y),uRain>4e-4?rainAt((vUv-.5)*${W}):0.); o.z=clamp(o.z+uDt*(wet>.1?-wet/12.:1./170.),0.,step(.01,o.y)); if(o.w<.52) o.w=max(0.,o.w-.01*step(dice,uDt*100./5400.)); }`; // смытый снег возвращает только снегопад, минут за двенадцать; корка сохнет три минуты и видна около двух часов
// Память льда и снега, N на N. x: сколько лёд нарос (0 открытая вода, 1 обычная толщина), y: снег смыт, z: глубина, при которой лёд встал (-1 на суше), w: вода поверх льда.
// uDt = -1: начать заново, лёд возраста uAge. uDt = -2: воду подменили (отмена), уровень запомнить снова
const FROST = `${HEAT}uniform vec4 uBlast;out vec4 o; uniform sampler2D tLog; uniform float uDt,uTime,uCold,uAge,uSnowing,uGive;
 ${CELLS}${WINTER_GLSL}
float dot_(ivec2 c, float s){ return fract(sin(dot(vec2(c),vec2(12.98,78.23))+s)*43758.5); }
void main(){ ivec2 c=ivec2(gl_FragCoord.xy); vec4 a=rd(tA,c); float d=a.y; bool wet=d>.06;
  if(uDt< -3.5){
    o=texelFetch(tLog,c,0);
    float blast=1.-smoothstep(.48,.84,length(wpos(c)-uBlast.xy)/uBlast.z);
    o.xy=mix(o.xy,vec2(0.,1.),blast);
    if(blast>.5){o.z=wet?d:-1.;o.w=0.;}
    return;
  }
  if(uDt<-1.5){
    o=vec4(texelFetch(tLog,c,0).xy,wet?d:-1.,0.);
    if(uDt< -2.5)o.y=max(o.y,smoothstep(.012,.07,d));
    return;
  }
  if(uDt<0.){
    float age=wet&&iceDepth(wpos(c),a.x+d,d,length(rd(tV,c).xy))<=0.?0.:uAge;
    o=vec4(age,wet?1.:0.,wet?d:-1.,0.);return;
  }
  o=texelFetch(tLog,c,0); vec2 p=(vUv-.5)*${W}; float dice=dot_(c,fract(uTime*.0719)*311.7), plate=dot_(c,3.1);
  if(d>.012) o.y=max(o.y,smoothstep(.012,.07,d)); else o.y=max(0.,o.y-.01*step(dice,uDt*100.*max(uSnowing,0.)*rainAt(p)/700.)); // смытый снег возвращает только снегопад
  if(uHeat.z>0.){
    float melt=excessAt(wpos(c),uHeat.w)*uDt*.00032;
    o.x=max(0.,o.x-melt);
    o.y=min(1.,o.y+melt);
  }
  float n=0., sum=0., near=0., lv=0., film=0.; bool shore=false; // соседи: возраст льда, уровень, вода поверх
  for(int k=0;k<4;k++){ ivec2 q=clamp(c+(k==0?ivec2(1,0):k==1?ivec2(-1,0):k==2?ivec2(0,1):ivec2(0,-1)),ivec2(0),ivec2(N-1)); vec4 f=texelFetch(tLog,q,0), b=rd(tA,q); if(f.z<0.){ shore=true; continue; } n+=1.; sum+=f.x; near=max(near,f.x); lv+=b.x+b.y; film+=f.w; }
  if(d<.04||(o.z<0.&&d<.12)){ o.x=n>0.?sum/n:1.; o.z=-1.; o.w=0.; return; } // суша: у кромки то же, что у соседней воды
  if(o.z<0.){ o.x=0.; o.z=d; o.w=0.; return; } // вода пришла только что, она открытая
  float sp=length(rd(tV,c).xy), above=n>0.?a.x+d-lv/n:0.;
  bool torrent=a.x+d>.45&&iceDepth(p,a.x+d,d,sp)<=0.;
  if(torrent)o.x=max(0.,o.x-uDt/6.); // бурное место лёд не держит, и он не вернётся сразу, когда вода успокоится
  // У берега лёд вмёрз и лопается, стоит воде подняться. Дальше поле всплывает целиком и ломается плита за плитой. Налитая сверху вода давит весом
  float strain=abs(d-o.z), limit=uGive+(shore?.14+.22*plate:.42+.95*plate);
  if(o.x>.05&&(strain>limit||(strain>.05&&above>.16+.16*plate))){ o.x=max(0.,o.x-uDt/2.4); o.w*=.8; }
  else if(!torrent){ float frost=uCold/7., grow=uDt*frost/600.*mix(1.7,.6,smoothstep(.2,2.5,d))*(.6+.8*dot_(c,9.7))*mix(.6,1.35,shore?1.:near); o.x=min(1.,o.x+grow+.3*uDt*frost/90.*o.w);
    float want=(d-o.z)*uDt/150., q=max(.004,o.z*.003); o.z+=abs(want)>q?want:sign(want)*q*step(dice,abs(want)/q); }
  if(o.x<.06) o.z=d;
  if(o.x>.15){ o.w=mix(o.w,film/max(n,1.),.25); if(above>.03&&d-o.z>.03) o.w=min(1.,o.w+uDt*above*14.); o.w=max(0.,o.w-uDt*(.004+.5*max(0.,.02-o.w)+uCold/7./90.)); } else o.w=0.; }`;
// Следы огня в w: до .5 гарь (зарастает за три четверти часа), больше .55 застывшая лава (навсегда). uScar: место, радиус, сколько
const SCAR = `layout(location=0) out vec4 o; layout(location=1) out vec4 oB; uniform sampler2D tLog,tLogB; uniform vec4 uScar[${SCARS}]; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); o=texelFetch(tLog,c,0); oB=texelFetch(tLogB,c,0); vec2 p=(vUv-.5)*${W};
  for(int i=0;i<${SCARS};i++){ vec4 S=uScar[i]; if(S.w<=0.) continue; float r=distance(p,S.xy)/S.z; if(r>=1.) continue; o.w=max(o.w,S.w*smoothstep(1.,.55,r)); o.x=max(o.x,smoothstep(1.,.6,r)); } }`;
// Итог: x = сколько земли смыто, y = сколько мест затоплено, z = до какой высоты дошла вода
const TOLL = `out vec4 o; uniform sampler2D tLog,tLogB; void main(){ o=vec4(0.); ivec2 c=ivec2(gl_FragCoord.xy)*8; for(int j=0;j<8;j++) for(int i=0;i<8;i++){ ivec2 q=c+ivec2(i,j); vec4 w=vec4(texelFetch(tLog,q,0).xy,texelFetch(tLogB,q,0).xy); float h=bl(tA,(vec2(q)+.5)/${WASHN}.*float(N)-.5).x; if(w.w<.6) continue; float d=w.w-h; if(d>.15) o.x+=d; if(w.x>.5&&w.z<.1){ o.y+=1.; o.z=max(o.z,h); } } }`;
// Мягкие тени от рельефа и затенение впадин
const LIGHT = `out vec4 o; uniform sampler2D tS; uniform vec3 uSun; uniform float uCell;
float H(vec2 p){ return textureLod(tS,p/${W}+.5,0.).x; }
void main(){ vec2 p=gl_FragCoord.xy*uCell-${HW}; float h=max(H(p),0.)+.35, sh=1., t=2.4; if(H(p)<-20.){ o=vec4(1.); return; }
  for(int i=0;i<34;i++){ vec3 q=vec3(p.x,h,p.y)+uSun*t; sh=min(sh,.5+5.*(q.y-H(q.xz))/t); if(sh<0.||q.y>200.) break; t*=1.18; }
  float ao=0.; for(int i=0;i<8;i++){ float a=float(i)*.7854+.3; vec2 d=vec2(cos(a),sin(a)); float m=0.; for(int k=0;k<4;k++){ float r=2.6*pow(2.2,float(k)); m=max(m,(H(p+d*r)-h)/r); } ao+=m/sqrt(1.+m*m); }
  o=vec4(smoothstep(0.,1.,sh), 1.-.85*ao/8., 0., 1.); }`;

// Ветер у земли: на вершинах и открытых местах сильнее, за горой и в низинах тише, склоны отклоняют поток
const WIND = `out vec4 o; uniform sampler2D tS; uniform vec4 uWind; float H(vec2 p){ return max(textureLod(tS,p/${W}+.5,0.).x,0.); }
void main(){ vec2 p=(vUv-.5)*${W}, d=uWind.xy; float h=H(p), m=0., t=14., av=0.; for(int i=0;i<9;i++){ m=max(m,(H(p-d*t)-h-1.5)/t); t*=1.42; } for(int i=0;i<12;i++){ float a=float(i)*2.4; av+=H(p+vec2(cos(a),sin(a))*(i%2==0?45.:100.)); }
  vec2 g=vec2(H(p+vec2(35.,0.))-H(p-vec2(35.,0.)),H(p+vec2(0.,35.))-H(p-vec2(0.,35.)))/70.; float sh=smoothstep(.10,.55,m), s=clamp(.8+(h-av/12.)*.028+h*.004,.35,2.3)*(1.-.78*sh); vec2 e=d-g*dot(d,g)/(dot(g,g)+.12)*.85;
  // За гребнем слабые поперечные порывы меняют направление со временем.
  float phase=dot(p,d)*.027-uWind.w*.43;
  float wake=sh*.32*sin(phase)*cos(dot(p,vec2(-d.y,d.x))*.035+uWind.w*.17);
  e+=vec2(-d.y,d.x)*wake;
  o=vec4(e/max(length(e),.2)*s,s,sh); }`;

export class Sim {
  constructor(renderer, N, island, saved) {
    this.r = renderer; this.N = N; this.L = WORLD / N; this.DT = 0.040 * this.L; this.time = 0; this.mudT = 0; this.springs = saved?.springs || island.springs.slice(); this.undo = []; this.hydro = copyHydro(saved?.hydro || []); this.hydroVersion = 0; const hand=copyManual(saved?.manual); this.wood=hand.wood; this.felled=new Set(hand.felled); this.manualVersion=0;this.timber=hand.timber;this.parts=hand.parts;this.bodies=hand.bodies.map(unpack);this.partsVersion=0;this.timberSamples=new Map(); this.balls=hand.balls;this.stones=hand.stones;this.taken=new Set(hand.taken);this.stonesVersion=0;this.stock=hand.stock;this.earth=new Earth(hand.earth);this.tools=hand.tools;this.fresh=!saved?.manual?.stock;this.rooms=[];this.roomSaved=hand.rooms;this.houseKey=null;
    this.rain = 0; this.erosion = 1; this.wave = 1; this.tsu = null; this.flood = 0; this.floodH = 1; this.phase = 0; this.acc = 0; this.steps = 0; this.mix = 1; this.lightDirty = 0; this.edited = false; /* есть что сохранить */ this.changed = false; /* рельеф уже не тот, что создан вначале */ this.gen = 0;
    this.P = new Passes(renderer);
    const rt = (w, h, { n = 1, half = false, types, fmt = T.RGBAFormat } = {}) => { const t = new T.WebGLRenderTarget(w, h, { count: n, type: half ? T.HalfFloatType : T.FloatType, format: fmt, depthBuffer: false, minFilter: half ? T.LinearFilter : T.NearestFilter, magFilter: half ? T.LinearFilter : T.NearestFilter }); types?.forEach((x, i) => { t.textures[i].type = x; }); return t; };
    const mixed = { n: 2, types: [T.FloatType, T.HalfFloatType] };
    this.q = [rt(N, N, { fmt: T.RGFormat }), rt(N, N, { fmt: T.RGFormat })]; this.av = [rt(N, N, mixed), rt(N, N, mixed)]; this.ag = [rt(N, N, mixed), rt(N, N, mixed)];
    this.hh = [rt(N, N), rt(N, N)]; this.ss = [rt(N, N, { n: 3, half: true }), rt(N, N, { n: 3, half: true })]; this.light = rt(N / 2, N / 2, { half: true }); this.src = rt(N, N, { half: true });
    this.p = [rt(1, 1), rt(1, 1)]; this.probe = rt(51+2*SIDE*SIDE, 1); this.buf = new Float32Array((51+2*SIDE*SIDE)*4); this.vals = new Float32Array(44); this.mk = () => rt(N, N, mixed);
    const w = N / 16; this.wetN = w; this.wetRT = new T.WebGLRenderTarget(w, w, { depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.wetBuf = new Uint8Array(w * w * 4); this.wetMap = new Uint8Array(w * w).fill(1);
    this.painted = !!saved?.soil; this.stir = 0; this.roll = 0; const sz = Math.sqrt(island.soil.length / 4), so = this.soil0 = new T.DataTexture(island.soil, sz, sz, T.RGBAFormat, T.UnsignedByteType); so.minFilter = so.magFilter = T.LinearFilter; so.needsUpdate = true; const mkSoil = () => new T.WebGLRenderTarget(SOIL, SOIL, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }); this.mkSoil = mkSoil; this.so = [mkSoil(), mkSoil()];
    const S = island.shore, st = new T.DataTexture(S.data, S.n, S.n, T.RGBAFormat, T.HalfFloatType); st.minFilter = st.magFilter = T.LinearFilter; st.needsUpdate = true;
    const v = (value) => ({ value }); const earthTex = new T.DataTexture(new Uint8Array(SIDE_E*SIDE_E*8),SIDE_E,SIDE_E*2);
    earthTex.magFilter=earthTex.minFilter=T.LinearFilter;
    this.u = { uOlder:v(Array.from({length:3},()=>new T.Vector4(0,0,0,0))),uEarlier:v(Array.from({length:3},()=>new T.Vector4(0,0,0,0))),uHeat:v(new T.Vector4(0,0,0,0)),tNative:v(null),uBlast:v(new T.Vector4(0,0,0,0)),uImpact:v(new T.Vector4()),uChips:v(new T.Vector3()),uFlight:v(new T.Vector3()),tFall:v(null),tEarth:v(earthTex),uEarth:v(new T.Vector4()),tSediment:v(null),tSoil: v(so), tSoil0: v(so), uUnpack: v(0), tA: v(null), tQ: v(null), tV: v(null), tG: v(null), tP0: v(null), tP1: v(null), tH: v(null), tS: v(null), tShore: v(st), tSrc: v(this.src.texture), tBarrier: v(null), tPump: v(null), uBarriers: v(0), uRiverBoost: v(0), dt: v(this.DT), L: v(this.L), N: v(N), uTime: v(0), uWave: v(1), uOcean: v(1),uTs: v(new T.Vector4()), uTn: v(1), uSourceWidth: v(185), uPush: v(0), tWash: v(null), tFrost: v(null), uCold: v(0), uAge: v(1), uGive: v(0), uSink: v(Array.from({ length: 16 }, () => new T.Vector4())), uScar: v(Array.from({ length: SCARS }, () => new T.Vector4())), uSpr: v(Array.from({ length: MAX_SPRINGS }, () => new T.Vector4())), uRain: v(0), uCells: v(Array.from({ length: MAX_CELLS }, () => new T.Vector4())), uEro: v(1), uFl: v(0), uGrow: v(1/2700), uSnowing: v(-1), uR: v(6), uAmt: v(0), uTool: v(0), uO: v(new T.Vector3()), uD: v(new T.Vector3()), uSurf: v(0), uNear: v(0), uPts: v(new T.Vector4()), uPt2: v(new T.Vector2()), uSun: v(new T.Vector3()), uCell: v(this.L * 2), uDt: v(0), uMud: v(0), uMelt: v(new T.Vector4()), uSlipTime:v(0),uQuarry:v(0),uMeltR: v(new T.Vector3(1, 1, 0)), uEbb: v(0), tTree: v(null), tLog: v(null), tDrift: v(null), tLogB: v(null), tHa: v(null), uMix: v(1), tGa: v(null), tSa: v(null), uMixG: v(1), uWind: v(new T.Vector4(1, 0, 1, 0)), tWind: v(null), tDebris: v(so), uMatl: v(new T.Vector4()), uStone: v(0), uReach:v(0),uHandTree:v(new T.Vector3()),uCrackPaths:v(new Float32Array(32)),uBank:v(new T.Vector3()),uProbeIce:v(0),tTimberPts:v(null), uShove: v(new T.Vector3()) }; this.wind = rt(256, 256, { half: true }); this.u.tWind.value = this.wind.texture;
    this.wash = [rt(WASHN, WASHN, { n: 2, half: true }), rt(WASHN, WASHN, { n: 2, half: true })]; this.tollRT = rt(WASHN / 8, WASHN / 8); this.silt = [rt(N, N, { n: 2, half: true }), rt(N, N, { n: 2, half: true })]; for (const t of this.silt) { renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(true, false, false); } this.washT = 0; this.washed = 0; this.fallDir = null; for (const t of this.wash) { renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(true, false, false); } this.u.tWash.value = this.wash[0].textures[0];this.u.tDrift.value=this.silt[0].textures[1];
    this.noFrost = rt(1, 1, { half: true }); renderer.setRenderTarget(this.noFrost); renderer.setClearColor(0xff0000, 0); renderer.clear(true, false, false); renderer.setClearColor(0, 0); this.u.tFrost.value = this.noFrost.texture; // нет карты: лёд целый, снег не смыт
    this.flights=[];
    this.restoreFronts(saved?.manual?.fronts);
    this.restoreFlights(saved?.manual?.flights);
    restoreHeat(this.u,saved?.manual?.heat);
    this.m = {}; for (const [k, f] of Object.entries({ FLOW_LOAD, FLOW_STATE, DISPLACE, PUSH, DRIVE, KICK, ATLAS, FLUX, WATER, PUMP, EROSION, LAUNCH, LANDFILL, LANDBED, CAST, BRUSH, PICK, PROBE, TIMBER_PROBE, HEIGHTS, SURFACE, LIGHT, COPY, SRC, WETMAP, WIND, LOG, ROCK, WASH, FROST, SCAR, TOLL, SILT, MELT, COPY2, COPY1, SOIL0, PAINT, STIR, SINK })) this.m[k] = this.P.mat(HEAD + f, this.u);
    const tex = (d) => { const t = new T.DataTexture(d, N, N, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; }, zero = tex(new Float32Array(N * N * 4));
    this.footMud=[];
    const restore=(target,size,raw)=>{
      if(!(raw instanceof Uint16Array)||raw.length!==4*size*size)return;
      const t=new T.DataTexture(raw,size,size,T.RGBAFormat,T.HalfFloatType);
      t.needsUpdate=true;this.u.tLog.value=t;this.u.tLogB.value=zero;
      this.run('COPY2',target);t.dispose();
    };
    restore(this.silt[0],N,saved?.mud);restore(this.wash[0],WASHN,saved?.wash);
    if(saved?.wash)this.washT=WASHED;
    const flow=saved?.flow;
    const resume=flow?.grid instanceof Float32Array&&flow.grid.length===4*N*N&&saved.veg?.length===4*N*N
      &&Number.isInteger(flow.steps)&&flow.steps>=0&&Number.isFinite(flow.time)&&Number.isFinite(flow.stir);
    this.resumedFlow=!!resume;
    if(resume){
      this.steps=flow.steps;this.stir=flow.stir;this.time=flow.time;
      this.u.uTime.value=this.time;
      for(const f of this.flights)f.start+=this.time;
      for(let i=3;i<flow.grid.length;i+=4)saved.veg[i]=flow.grid[i];
    }
    this.A = tex(saved?.data || island.data); this.G = tex(saved?.veg || island.veg); this.Vt = zero; this.init = [this.A, this.G, zero]; this.shoreTex = st;
    this.u.tNative.value=saved?.data ? tex(island.data) : this.A;
    if(saved?.data)this.init.push(this.u.tNative.value);
    for (const t of [...this.q, ...this.p]) { renderer.setRenderTarget(t); renderer.setClearColor(0, 0); renderer.clear(true, false, false); } this.Q = this.q[0].texture; if (saved?.soil) { const t = new T.DataTexture(saved.soil, SOIL, SOIL, T.RGBAFormat, T.UnsignedByteType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; this.u.tDebris.value = t; this.u.uUnpack.value = PACK; this.run('SOIL0', this.so[0]); t.dispose(); } else { this.u.uUnpack.value = -1; this.run('SOIL0', this.so[0]); } this.u.uUnpack.value = 0; this.useSoil(); this.setSprings(); this.setHydro(); if (saved?.wash instanceof Uint8Array && saved.wash.length === WASHN * WASHN * 4) { if (saved.scars) this.scarred = true; else for (let i = 3; i < saved.wash.length; i += 4) saved.wash[i] = 0; /* раньше здесь лежала пустая единица */ const t = new T.DataTexture(saved.wash, WASHN, WASHN, T.RGBAFormat, T.UnsignedByteType); t.needsUpdate = true; this.u.tLog.value = t; this.u.tLogB.value = zero; this.run('COPY2', this.wash[0]); t.dispose(); this.washT = 3600; } /* ил и корка после волны или селя */ this.tint(zero);
    if(resume){
      const state=tex(flow.grid);
      this.u.tLog.value=state;
      this.run('COPY1',this.q[0]);
      this.run('FLOW_LOAD',this.av[0]);
      this.Vt=this.av[0].textures[1];
      // После загрузки main освобождает исходные текстуры. Переносим
      // состояние в рабочую пару без скрытых шагов эрозии и течения.
      this.run('COPY',this.ag[0]);
      [this.A,this.G]=this.ag[0].textures;
      state.dispose();this.u.tLog.value=zero;
      this.phase=flow.phase===1||flow.phase===2?flow.phase:0;
    }
    this.show(); this.show();
  }
  run(name, target) { const u = this.u; u.tA.value = this.A; u.tQ.value = this.Q; u.tV.value = this.Vt; u.tG.value = this.G; this.P.run(this.m[name], target); }
  other(pair, used) { return pair[0].textures.some((t) => used.includes(t)) ? pair[1] : pair[0]; }
  useSoil() { this.soil = this.so[0].texture; this.u.tSoil.value = this.soil; }
  soilPass(name) { this.run(name, this.so[1]); this.so.reverse(); this.useSoil(); }
  used() { return [this.A, this.G, this.Vt, this.Q]; }
  setSprings(only) { this.u.uSpr.value.forEach((s, i) => { const p = this.springs[i]; p ? s.set(p.x, p.z, Math.max(p.r, this.L * 1.4) * (p.hid ? -1 : 1), p.q * (1 + (this.soak?.get(p) || 0))) /* скрытый ключ не пенится */ : s.set(0, 0, 1, 0); }); this.src.scissorTest = false; if (!only) return this.run('SRC', this.src);
    this.src.scissorTest = true; for (const p of only) { const R = Math.max(p.r, this.L * 1.4) + this.L * 2, a = Math.floor((p.x - R) / this.L + this.N / 2), b = Math.floor((p.z - R) / this.L + this.N / 2), w = Math.ceil(2 * R / this.L) + 1, x = Math.max(0, a), y = Math.max(0, b); if (a + w <= x || b + w <= y || x >= this.N || y >= this.N) continue; this.src.scissor.set(x, y, Math.min(this.N, a + w) - x, Math.min(this.N, b + w) - y); this.run('SRC', this.src); } this.src.scissorTest = false; } // при дожде меняются только ключи: пересчитываем клетки вокруг них
  // Дождь питает реки: пока туча стоит над любым ключом реки, вся река прибывает, а потом медленно спадает
  feed(dt, at) {
    if (!(dt > 0)) return; this.feedT = (this.feedT || 0) + dt; if (this.feedT < 1.5) return; const t = this.feedT; this.feedT = 0; this.soak ||= new Map(); const river = new Map();
    for (const s of this.springs) { const k = s.riv ?? s, r = at(s.x, s.z); river.set(k, Math.max(river.get(k) || 0, r)); } const turn = [];
    for (const s of this.springs) { const want = s.own ? 0 : Math.max(this.rain > 0 ? FEED * river.get(s.riv ?? s) : 0, 3.2 * (this.meltwater || 0)), was = this.soak.get(s) || 0, v = was + (want - was) * (1 - Math.exp(-t / (want > was ? 12 : 30))); if (Math.abs(v - was) > 0.004) turn.push(s); v > 0.01 ? this.soak.set(s, v) : this.soak.delete(s); }
    if (turn.length) this.setSprings(turn);
  }
  setHydro() {
    const {walls,pumps,active}=makeHydroMaps(this.hydro,this.N); this.activePumps=active; this.hydroVersion++;
    const make=(data,fmt)=>{const t=new T.DataTexture(data || new Float32Array(fmt===T.RGFormat?2:4),data?this.N:1,data?this.N:1,fmt,T.FloatType);t.needsUpdate=true;return t;};
    if(!this.pumpTex||pumps||this.hasPumps){this.pumpTex?.dispose();this.pumpTex=make(pumps,T.RGBAFormat);}
    this.u.tPump.value=this.pumpTex;this.hasPumps=!!pumps;this.damFaces=walls||new Map();this.setBars();
  }
  // Дамбы, стены домов и кладка из камней лежат в одной карте граней. Меняем только те клетки, где что-то построили
  iceJams(dt){
    const plates=this.winter?.active?this.winter.pieces:null;
    if(!plates?.length&&!this.iceFaces?.size)return;
    if(plates?.length&&(this.iceCheck=(this.iceCheck||0)-dt)>0)return;
    this.iceCheck=.18;
    const old=this.iceFaces;
    this.iceFaces=iceBars(plates||[],this.N,WORLD);
    if(old?.size||this.iceFaces.size)this.setBars();
  }
  setBars(){
    const N=this.N,F=new Map(this.damFaces);for(const [k,[top,part]] of bars(this.parts.filter(p=>!p.onIce),this.jam?.length?this.stones.concat(this.jam):this.stones,N)){const o=F.get(k);F.set(k,o?[Math.max(o[0],top),Math.max(o[1],part)]:[top,part]);}
    for(const [k,v] of this.iceFaces||[]){
      const wall=F.get(k);
      if(!wall||wall[1]<v[1]&&wall[0]<=v[0])F.set(k,v);
    }
    this.u.uBarriers.value=F.size?1:0;if(!F.size&&!this.barrierTex){this.barrierTex=new T.DataTexture(new Float32Array(4),1,1,T.RGBAFormat,T.FloatType);this.barrierTex.needsUpdate=true;}
    if(F.size&&!this.faces){this.barrierTex?.dispose();this.barrierTex=new T.DataTexture(new Float32Array(N*N*4),N,N,T.RGBAFormat,T.FloatType);this.barrierTex.needsUpdate=true;this.faces=new Map();}
    this.u.tBarrier.value=this.barrierTex;if(!this.faces)return;
    const t=this.barrierTex,A=t.image.data,cells=new Set(),put=(k,v)=>{const c=(k>>1)*4,a=k&1;A[c+a]=v?v[0]+512:0;A[c+2+a]=v?v[1]:0;cells.add(c);};
    for(const k of this.faces.keys())if(!F.has(k))put(k,null);for(const [k,v] of F){const o=this.faces.get(k);if(!o||o[0]!==v[0]||o[1]!==v[1])put(k,v);}
    this.faces=F;if(!cells.size)return;if(this.barrierSent&&cells.size<400)for(const c of cells)t.addUpdateRange(c,4);else t.clearUpdateRanges();this.barrierSent=true;t.needsUpdate=true;
  }
  // Комнаты и преграды пересчитываются, когда изменилась постройка, дверь, кладка или земля под ними
  houses(dt){
    const key=this.partsVersion+':'+this.stonesVersion+':'+(this.sunk||0);
    if(key!==this.houseKey){this.houseKey=key;this.setBars();this.rooms=updateRooms(this.rooms,this.parts);for(const [x,z,y,v] of this.roomSaved.splice(0)){const r=this.rooms.find(r=>Math.abs(r.x-x)<.1&&Math.abs(r.z-z)<.1&&Math.abs(r.y-y)<.6);if(r)r.level=v;}}
    if(this.rooms.length&&dt>0)this.rooms=flood(this.rooms,dt);
  }
  room(x,z,y){return this.rooms?.length?roomAt(this.rooms,x,z,y):null;}
  // Внутри дома вода своя: проба видеокарты знает только, что снаружи
  indoor(x,z,y,s){const r=this.room(x,z,y);if(!r||r.level===null)return s;const low=bottom(r);return {...s,roof:!!shelter(r),d:Math.max(0,r.level-(r.floor===null?s.g:Math.max(s.g,low))),vx:0,vz:0};}
  pump() { if(!this.hasPumps)return; const t=this.other(this.av,this.used());this.run('PUMP',t);this.A=t.textures[0];this.Vt=t.textures[1]; }
  task(i) { // один шаг физики из трёх проходов
    const u = this.u; u.dt.value = this.DT; let t;
    if (i === 0) {
      u.uRiverBoost.value = this.tsu || this.flood > 0 ? 0 : (this.riverBoost ?? 0);
      if(this.flights?.length)for(let j=this.flights.length-1;j>=0;j--){
        const f=this.flights[j];
        this.landEjecta(f,this.time+this.DT-f.start);
      }
      if(u.uHeat.value.z>0)for(const old of u.uEarlier.value)if(old.z>0){old.w+=this.DT;if(old.w>60)old.z=0;}
      const heat=u.uHeat.value;
      if(heat.z>0){heat.w+=this.DT;if(heat.w>60)heat.z=0;}
      const blast=u.uBlast.value;
      if(blast.z>0){
        for(const old of u.uOlder.value)if(old.z>0){old.w+=this.DT;if(old.w>165)old.z=0;}
        blast.w+=this.DT;if(blast.w>165)blast.z=0;
      }
      this.time += this.DT; u.uTime.value = this.time; u.uWave.value = this.wave; u.uRain.value = this.rain; u.uEro.value = this.erosion; u.uFl.value = this.flood > 0 && this.tsu !== undefined && this.hitOn ? Math.min(1, this.flood / DRAIN) : 0; if (this.tsu && this.tsu.pos > this.tsu.hit - 60) this.hitOn = true; if (this.tsu) { const w=this.tsu;
        if(!w.stopped&&w.sent<w.waves&&w.pos>=w.from+w.sent*GAP){
          const start=w.from;
          u.uTs.value.set(w.dx,w.dz,start,w.height*AMPS[w.sent++]);
          u.tDebris.value=this.A;
          t=this.other(this.av,this.used());this.run('DISPLACE',t);
          [this.A,this.Vt]=t.textures;
          t=this.other(this.q,this.used());this.run('KICK',t);this.Q=t.texture;
        }
        const push=w.stopped?0:pushAt(w);
        if(push>0){
          u.uTs.value.set(w.dx,w.dz,w.from,w.height*AMPS[w.sent-1]);u.uPush.value=push;
          t=this.other(this.av,this.used());this.run('PUSH',t);[this.A,this.Vt]=t.textures;
          t=this.other(this.q,this.used());this.run('DRIVE',t);this.Q=t.texture;
        }
        w.pos += w.speed * this.DT;
        if (w.pos >= w.fade1) this.tsu = null;
        this.tsuAt(w.pos, u.uTs.value); } u.uOcean.value=1-Math.min(1,Math.max(0,this.flood/DRAIN)); t = this.other(this.q, this.used()); if(this.silt)u.tSediment.value=this.silt[0].textures[0];this.run('FLUX', t); this.Q = t.texture; }
    else if (i === 1) { t = this.other(this.av, this.used()); this.run('WATER', t); this.A = t.textures[0]; this.Vt = t.textures[1]; this.pump(); this.steps++; this.u.uMud.value = this.mudT > 0 ? 1 : 0; if (this.flood > 0) this.flood -= this.DT; const quick = this.flood > 0 || this.mudT > 0; if (this.mudT > 0) { this.mudT -= this.DT; this.stir = Math.max(this.stir, 5); if (this.washT < WASHED) this.washT = WASHED; } if ((quick || this.washT > 0) && this.steps % (quick ? 4 : 30) === 0) this.soakLand(this.DT * (quick ? 4 : 30)); if (this.frost && this.winter?.active && (this.frostT = (this.frostT || 0) + this.DT) >= .5) { const wild = !!this.tsu || this.flood > 0; if (this.u.uGive.value && !wild) this.settling = 40; this.u.uGive.value = wild ? .7 : 0; this.settling = Math.max(0, this.settling - this.frostT); this.freezeLand(this.settling > 0 ? -3 : this.frostT, Math.max(0, -this.winter.temp)); this.frostT = 0; } }
    else if (this.steps & 1) { u.dt.value = this.DT * 2; t = this.other(this.ag, this.used()); if (this.flood > 0 || this.rain > 4e-4) this.stir = Math.max(this.stir, 30); const moveSoil=this.stir>0;
      if(moveSoil){
        this.stir-=this.DT*2; this.roll=3;
        this.run('STIR',this.so[1]);
        this.painted=true;
      } this.Gp = this.G; this.gT = 0; const was = this.A; u.tSediment.value=this.silt[0].textures[0];this.run('EROSION', t);
      if(moveSoil){this.so.reverse();this.useSoil();}
      this.A = t.textures[0]; this.G = t.textures[1]; this.tint(was); } }
  // Цвет мути после размыва
  tint(was) { const u = this.u; u.tDebris.value = was; u.tLog.value = this.silt[0].textures[0]; u.tDrift.value = this.silt[0].textures[1]; this.run('SILT', this.silt[1]); this.silt.reverse(); u.tDrift.value = this.silt[0].textures[1]; }
  washIn(w = this.wash[0]) { this.u.tLog.value = w.textures[0]; this.u.tLogB.value = w.textures[1]; }
  // Разжижить склон: S это пятно из js/mudflow.js, k доля полной скорости
  melt(S, dt, k) { const u = this.u, was = u.dt.value; u.dt.value = dt; u.uSlipTime.value=S.t;u.uQuarry.value=S.rockfall?1+S.wet:0;u.uMelt.value.set(S.x, S.z, S.dx, S.dz); u.uMeltR.value.set(S.a, S.b, S.rate * k); const w = this.A, t = this.other(this.ag, this.used()); this.run('MELT', t); this.A = t.textures[0]; this.G = t.textures[1]; this.tint(w); u.dt.value = was; this.edited = this.changed = true; }
  // След волны: где она смыла снег и оставила ил
  soakLand(dt) { const u = this.u; if (this.flood > 0) this.washT = WASHED; else this.washT = Math.max(0, this.washT - dt); u.uDt.value = dt; this.washIn(); this.run('WASH', this.wash[1]); this.wash.reverse(); u.tWash.value = this.wash[0].textures[0]; }
  // Лёд и снег помнят, где была вода. Карта живёт только зимой. age: какой лёд уже стоит на воде, saved: из сохранения
  chill(on, age = 1, saved = null) {
    const u = this.u; if (!on) { for (const t of this.frost || []) t.dispose(); this.frost = null; u.tFrost.value = this.noFrost.texture; return; }
    this.frost ||= [this.noFrost.clone(), this.noFrost.clone()].map((t) => (t.setSize(this.N, this.N), t)); const n = this.N * this.N; u.uAge.value = age; this.settling = age ? 40 : 0; /* реки сперва наберут свой уровень */ this.freezeLand(-1, 0);
    if (saved?.length !== n * 2) return; const raw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { raw[i * 4] = saved[i * 2]; raw[i * 4 + 1] = saved[i * 2 + 1]; }
    const t = new T.DataTexture(raw, this.N, this.N, T.RGBAFormat, T.UnsignedByteType); t.needsUpdate = true; const was = u.uDt.value; u.tLog.value = t; u.uDt.value = -2; this.run('FROST', this.frost[1]); this.frost.reverse(); u.tFrost.value = this.frost[0].texture; u.uDt.value = was; t.dispose();
  }
  freezeLand(dt, cold) { const u = this.u, was = u.uDt.value; u.uDt.value = dt; u.uCold.value = cold; u.tLog.value = this.frost[0].texture; this.run('FROST', this.frost[1]); this.frost.reverse(); u.tFrost.value = this.frost[0].texture; u.uDt.value = was; }
  // Гарь и лава: list это [x, z, радиус, сколько]
  scar(list) { const S = this.u.uScar.value; for (let k = 0; k < list.length; k += SCARS) { for (let i = 0; i < SCARS; i++) list[k + i] ? S[i].set(...list[k + i]) : S[i].set(0, 0, 1, 0); this.washIn(); this.run('SCAR', this.wash[1]); this.wash.reverse(); } this.u.tWash.value = this.wash[0].textures[0]; this.washT = Math.max(this.washT, WASHED); this.scarred = this.edited = true; }
  // Земля и вода в любых точках, до ASK штук: ответ приходит через кадр или два. Массив по четыре числа: земля, глубина, скорость x и z. null: прошлый вопрос ещё в пути
  ask(pts) {
    if (this.asking) return null; const k = this.asker ||= { tex: new T.DataTexture(new Float32Array(ASK * 4), ASK, 1, T.RGBAFormat, T.FloatType), rt: new T.WebGLRenderTarget(ASK, 1, { type: T.FloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }) }, d = k.tex.image.data; pts.slice(0, ASK).forEach((p, i) => { d[i * 4] = p.x; d[i * 4 + 1] = p.z; d[i * 4 + 2] = 0; });
    k.tex.needsUpdate = true; const was = this.u.tTimberPts.value; this.u.tTimberPts.value = k.tex; this.run('TIMBER_PROBE', k.rt); this.u.tTimberPts.value = was; this.asking = true; const b = new Float32Array(ASK * 4); return this.r.readRenderTargetPixelsAsync(k.rt, 0, 0, ASK, 1, b).then(() => { this.asking = false; return b; }, () => { this.asking = false; return null; });
  }
  // Итог последней волны, считает видеокарта: { area га, top м, soil м³ }
  async toll() {
    const n = WASHN / 8, b = new Float32Array(n * n * 4), cell = (WORLD / WASHN) ** 2; this.washIn(); this.run('TOLL', this.tollRT); await this.r.readRenderTargetPixelsAsync(this.tollRT, 0, 0, n, n, b);
    const t = { area: 0, top: 0, soil: 0, trees: 0, rocks: 0 }; const hit = []; for (let i = 0; i < b.length; i += 4) { t.soil += b[i] * cell; t.area += b[i + 1] * cell / 1e4; if (b[i + 1] >= 12) hit.push([b[i + 2], b[i + 1]]); }
    let left = hit.reduce((s, h) => s + h[1], 0) * 0.03; for (const [h, k] of hit.sort((a, b) => b[0] - a[0])) { t.top = h; if ((left -= k) < 0) break; } // разлившиеся на горе ручьи это не волна: верхние 3% не в счёт
    t.trees = Math.max(0, await this.afloat() - await (this.before?.trees || 0)) * Math.max(1, this.treeK || 1); t.trees = t.trees > 100 ? Math.round(t.trees / 10) * 10 : Math.round(t.trees); t.rocks = Math.max(0, this.rolled() - (this.before?.rocks || 0)); return t;
  }
  async afloat() { if (!this.logs) return 0; const b = new Float32Array(LOGS * LOGS * 4); let n = 0; try { await this.r.readRenderTargetPixelsAsync(this.logs[0], 0, 0, LOGS, LOGS, b); } catch { return 0; } for (let i = 3; i < b.length; i += 4) if (b[i] > 0.5) n++; return n; } // сколько из плавучих деревьев уже унесло
  rolled() { let n = 0; if (this.rockPos) for (let i = 3; i < this.nRocks * 4; i += 4) if (this.rockPos[i] > 1) n++; return n; }
  mark() { const w = this.tsu; if (w) { w.a = w.b; w.b = w.pos; } }
  show() { this.mark(); this.hh.reverse(); this.ss.reverse(); this.run('HEIGHTS', this.hh[1]); this.surf(); }
  surf() { this.u.tH.value = this.hh[1].texture; this.run('SURFACE', this.ss[1]); }
  step(n = 1) { for (let k = 0; k < n; k++) { this.task(0); this.task(1); this.task(2); } }
  static gameplayStep(cellSize) {
    // Не реже 15 расчётов за игровую секунду даже на крупных ячейках.
    return Math.min(.020 * cellSize, 1 / 15);
  }
  // Распределяем проходы физики между кадрами.
  advance(time) {
    if(!(time>0))return 0; // пауза не запускает даже первый проход
    const previous = Math.min(1, this.acc);
    // Сохраняем небольшое отставание вместо потери времени при просадке FPS.
    // Ограничиваем очередь и число шагов за кадр, чтобы не перегрузить GPU.
    this.acc = Math.min(12,this.acc + time / this.DT);
    const whole=Math.min(9,Math.floor(this.acc+1e-9));
    const prepare=want=>{
      while(this.phase<want){
        const i=this.phase++;
        if(i<3)this.task(i);
        else if(i===3)this.run('HEIGHTS',this.spare||(this.spare=this.mkH()));
        else {this.nextS ||= this.mkS();this.u.tH.value=this.spare.texture;this.run('SURFACE',this.nextS);}
      }
    };
    if(whole>=2){
      // Два последних состояния всегда разделены ровно одним физическим шагом.
      // Промежуточные кадры при ускорении строить незачем.
      for(let i=this.phase;i<3;i++)this.task(i);
      this.phase=0;
      this.step(whole-2);this.show();this.step();this.show();
    }else if(whole===1){
      prepare(5);this.phase=0;this.mark();
      [this.hh[0],this.hh[1],this.spare]=[this.hh[1],this.spare,this.hh[0]];
      [this.ss[0],this.ss[1],this.nextS]=[this.ss[1],this.nextS,this.ss[0]];
    }
    this.acc=Math.max(0,this.acc-whole);
    if(this.acc<1)prepare(Math.floor(this.acc*5));
    this.mix=Math.min(1,this.acc);
    // Объекты получают только время, которое успела показать вода.
    const elapsed = Math.max(0, whole + this.mix - previous) * this.DT;
    this.gT = (this.gT || 0) + elapsed;
    return elapsed;
  }
  // list: [клетка x, клетка z, метры воды]. Масса сходится с тем, что втекло в пещеру или вытекло из неё
  sink(list) { const S = this.u.uSink.value; for (let k = 0; k < list.length; k += 16) { for (let i = 0; i < 16; i++) { const q = list[k + i]; q ? S[i].set(q[0], q[1], q[2], 1) : S[i].set(0, 0, 0, 0); } const t = this.other(this.ag, this.used()); this.run('SINK', t); this.A = t.textures[0]; this.G = t.textures[1]; } this.edited = true; }
  // Кусок карты вокруг человека: земля, вода, муть, толщина почвы. Ответ приходит через кадр или два
  patch(i, j, n, out) { const t = [...this.av, ...this.ag].find((x) => x.textures[0] === this.A); return t ? this.r.readRenderTargetPixelsAsync(t, i, j, n, n, out).then(() => true, () => false) : Promise.resolve(false); }
  mkH() { return this.hh[0].clone(); }
  mkS() { return this.ss[0].clone(); }
  pick(o, d, surf) { const u = this.u; this.earth.upload(u.tEarth.value,u.uEarth.value,o.x,o.z); u.uO.value.copy(o); u.uD.value.copy(d); u.uSurf.value = surf ? 1 : 0; this.p.reverse(); this.run('PICK', this.p[1]); }
  // soil: чем насыпаем, [глина, песок, галька] и stone для камня
  brush(tool, radius, amt, fresh, soil, reach=0) {
    const u = this.u; u.tP0.value = (fresh ? this.p[1] : this.p[0]).texture; u.tP1.value = this.p[1].texture; u.uTool.value = tool; u.uR.value = Math.max(radius, this.L * (reach?1.05:1.35)); u.uReach.value=reach; u.uAmt.value = amt; u.uStone.value = soil?.stone ? 1 : 0; if (tool < 3) { this.stir = 45; if (soil) u.uMatl.value.set(...soil.mix, 0); this.soilPass('PAINT'); this.painted = true; }
    const t = this.other(this.ag, this.used()); this.run('BRUSH', t); this.A = t.textures[0]; this.G = t.textures[1]; this.edited = this.changed = true; this.lightDirty = 2;
    // копание видно сразу, в том числе в кадре, который уже готовится
    u.uNear.value = u.uR.value + this.L * 3; const a = [[this.hh[0], this.ss[0]], [this.hh[1], this.ss[1]]]; if (this.phase > 3) a.push([this.spare, this.phase > 4 ? this.nextS : null]);
    for (const [h, s] of a) { this.run('HEIGHTS', h); if (s) { u.tH.value = h.texture; this.run('SURFACE', s); } } u.uNear.value = 0;
  }
  // Брёвна: берём до 3136 деревьев, раскиданных по всему острову
  plant(trees) {
    const n = LOGS * LOGS, d = new Float32Array(n * 4), k = this.treeK = Math.max(1, trees.length / n); this.treeSlots=new Map(); this.slotTree = []; this.sweptReady = false; for (let i = 0; i < n && i * k < trees.length; i++) { const t = trees[Math.floor(i * k)],id=treeKey(t); this.treeSlots.set(id,{i,s:t.s}); this.slotTree[i] = t;d.set([t.x, t.z, this.felled.has(id)?0:t.s, t.kind === 'palm' ? 1 : 0], i * 4); }
    const t = this.trees = new T.DataTexture(d, LOGS, LOGS, T.RGBAFormat, T.FloatType); t.needsUpdate = true; this.u.tTree.value = t; const mk = () => new T.WebGLRenderTarget(LOGS, LOGS, { count: 2, type: T.FloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.logs = [mk(), mk()]; for (const x of this.logs) { this.r.setRenderTarget(x); this.r.setClearColor(0, 0); this.r.clear(true, false, false); }
  }
  manualState(saving=false){return {fronts:this.u?this.frontState():[],flights:saveFlights(this),heat:heatState(this.u),earth:this.earth.save(),wood:this.wood,felled:[...this.felled],timber:this.timber.map(b=>({...b,...(saving&&b.state==='carried'?{state:'log',vx:0,vy:0,vz:0}:null)})),parts:this.parts.map(({s:_,...p})=>p),bodies:(this.bodies||[]).map(pack),stones:(this.stones||[]).map(({q:_,...b})=>({...b,...(saving&&b.state==='carried'?{state:'move'}:null)})),taken:[...this.taken||[]],balls:(this.balls||[]).filter(b=>!b.dead).map(({last:_,still:__,...b})=>({...b,x:+b.x.toFixed(3),y:+b.y.toFixed(3),z:+b.z.toFixed(3),r:+b.r.toFixed(3),q:b.q.map(v=>+v.toFixed(3)),state:b.state==='rest'?'rest':'move'})),rooms:(this.rooms||[]).filter(r=>r.level!==null&&!r.breach).map(r=>[r.x,r.z,r.y,r.level]),stock:{...this.stock},tools:{...this.tools}};}
  get carried(){return this.timber.find(b=>b.state==='carried');}
  get lifted(){return this.stones?.find(b=>b.state==='carried');}
  markManual(){this.changed=this.edited=true;}
  // Взять из запаса то, что нужно на деталь
  pay(p){if(p.mat==='earth'){if(!(this.stock.soil>=WALL))return false;return spend(this.stock,WALL);}const cost=partCost(p),snow=snowCost(p),ice=iceCost(p),rock=stoneCost(p);if(this.wood<cost||rock>(this.stock?.stone||0)||snow&&snow>(this.stock?.snow||0)||ice&&ice>(this.stock?.ice||0))return false;this.wood-=cost;if(rock)spend(this.stock,rock,rocks);if(snow)this.stock.snow-=snow;if(ice)this.stock.ice-=ice;return true;}
  createPart(p){if(this.parts.length>=MAX_PARTS||this.parts.some(q=>partID(q)===partID(p))||!this.pay(p))return false;this.parts.push({...p});this.partsVersion++;this.markManual();return true;}
  // Деталь снята топором или сломана водой; всё, что держалось только на ней, падает
  removePart(p,s,save=false){const i=this.parts.indexOf(p);if(i<0)return 0;this.parts.splice(i,1);if(!save)this.wreck(p,s);this.settle();this.partsVersion++;this.markManual();return partBack(p);}
  wreck(p,s){if(p.mat==='rock'){this.rubble(p.x,p.y+.8,p.z,2,s);this.onBreak?.(p);return;}if(p.kind==='fire'||snowy(p)||icy(p)){this.onBreak?.(p);return;}const own=this.timber.filter(b=>b.junk);if(own.length>=MAX_TIMBER/2)this.timber.splice(this.timber.indexOf(own[0]),1);if(this.timber.length<MAX_TIMBER){this.junk=(this.junk||0)+1;this.timber.push({...debris(p,`junk${Date.now()%1e7}.${this.junk}`,s||p.s),junk:true});}this.onBreak?.(p);}
  // Обломки каменной стены: настоящие камни, которые потом можно подобрать. Место для камней игрока оставляем
  rubble(x,y,z,n,s){for(let i=0;i<n&&this.stones.length<MAX_STONES-50;i++){const r=k=>{const v=Math.sin((x+i*3.1)*12.9+(z-i)*78.2+k*37.7)*43758.5;return v-Math.floor(v);};this.junk=(this.junk||0)+1;
    this.stones.push({id:`rub${Date.now()%1e7}.${this.junk}`,x:x+(r(1)-.5)*1.4,y:y+i*.35,z:z+(r(2)-.5)*1.4,vx:(s?.vx||0)*.35,vy:0,vz:(s?.vz||0)*.35,s:.3+.26*r(3),sx:.9+.3*r(4),sy:.7+.25*r(5),sz:.9+.3*r(6),r:6.28*r(7),w:0,k:1,m:1,state:'move'});}this.stonesVersion++;}
  // Участки дамб из брёвен и камня: по 32 за раз, их бьют перепад уровней и поток
  dikeSpots(){if(this.dikeSeen!==this.hydroVersion){this.dikeSeen=this.hydroVersion;this.dikes=[];for(const w of this.hydro)if(strong(w))for(let i=0;i<pieces(w);i++)if(!broken(w,i))this.dikes.push({w,i,...middle(w,i),t:this.time});this.dikeTurn=0;}const L=this.dikes,out=[];for(let k=0;k<Math.min(DIKES,L.length);k++)out.push(L[(this.dikeTurn=(this.dikeTurn+1)%L.length)]);return out;}
  strainDikes(){
    const L=this.dikeNew;this.dikeNew=null;if(!L)return;let fell=0;
    for(const {d,a,b} of L){if(!this.hydro.includes(d.w))continue;const dt=Math.min(3,this.time-d.t);d.t=this.time;if(!(dt>0)||!strainPiece(d.w,d.i,a,b,dt))continue;fell++;const s=a.vx**2+a.vz**2>b.vx**2+b.vz**2?a:b,y=Math.max(a.g,b.g)+1,near=!this.eye||Math.hypot(d.x-this.eye.x,d.z-this.eye.z)<420;
      if(near&&d.w.mat==='stone')this.rubble(d.x,y,d.z,3,s);else if(near)for(const k of [-.25,.25])this.wreck({kind:'beam',x:d.x-d.nz*2+k,z:d.z+d.nx*2,bx:d.x+d.nz*2+k,bz:d.z-d.nx*2,y:y+k,by:y+k},s);
      this.onDike?.(d.w,d);}
    if(fell){this.setHydro();this.markManual();}
  }
  // Снежные стены и крыши в оттепель тают: k какая доля за этот раз
  soften(k){
    const L=this.parts.filter(p=>snowy(p)||icy(p));if(!L.length)return;let gone=false,step=false;
    for(const p of L){const was=p.soft||0;p.soft=was+k*(icy(p)?.4:1)*(.8+.4*Math.abs(Math.sin(p.x*3.1+p.z*1.7)));if(p.soft>=1){this.parts.splice(this.parts.indexOf(p),1);this.wreck(p);gone=true;}else if(Math.floor(was*8)!==Math.floor(p.soft*8))step=true;}
    if(gone){this.settle();this.markManual();}if(gone||step)this.partsVersion++;
  }
  settle(){for(;;){const l=hanging(this.parts);if(!l.length)return;this.parts=this.parts.filter(p=>!l.includes(p));for(const g of groups(l))if(!this.afloatHouse(g))for(const p of g)this.wreck(p);this.partsVersion++;this.markManual();}}
  // Связанный кусок дома, который сорвало в воде, не рассыпается, а уплывает целиком
  afloatHouse(g){const wet=g.filter(p=>p.s&&p.s.d>.5),L=g.filter(p=>p.kind!=='fire');if(wet.length<1||L.length<4||!L.some(p=>p.kind==='deck')||(this.bodies||=[]).length>=MAX_BODIES)return false;const n=wet.length;this.bodies.push(detach(L,[wet.reduce((a,p)=>a+p.s.vx,0)/n*.4,0,wet.reduce((a,p)=>a+p.s.vz,0)/n*.4]));this.onFloat?.(this.bodies.at(-1));return true;}
  // Вода бьёт по постройкам: samples приходят вместе с пробами брёвен
  // Крепкий лёд под деталью держит её как земля. Сломали или растаял: под ней снова вода, и постройка рушится.
  onIce(p){
    const s=p.s,w=this.winter,y=s.g+s.d,b=p.y-(p.kind==='deck'?.25:0);
    p.onIce=!!(w?.active&&!this.tsu&&!(this.flood>0)&&s.d>.08&&b>y-.6&&w.iceAt(p.x,p.z,y,s.d,Math.hypot(s.vx,s.vz))>=.07&&[[0,0],[.35,0],[-.35,0],[0,.35],[0,-.35]].filter(([a,b])=>w.open(p.x+a,p.z+b)).length<2);
    return p.onIce?{...s,g:y,d:0,vx:0,vz:0}:s;
  }
  strain(dt){
    this.strainDikes();
    if(!this.partsNew)return;const T=Math.min(1,this.strainT+dt);this.strainT=0;this.partsNew=false;let low=false;
    const gone=this.parts.filter(p=>{if(!p.s)return false;const s=this.onIce(p),g=s.g;if(p.g===undefined||Math.abs(g-p.g)>.05){p.g=g;low=true;}return wear(p,p.kind==='fire'?this.indoor(p.x,p.z,p.y,s):s,T);});
    for(const p of gone){this.parts.splice(this.parts.indexOf(p),1);this.wreck(p,p.s);}
    if(gone.length){this.partsVersion++;this.markManual();}if(gone.length||low)this.settle();if(low)this.sunk=(this.sunk||0)+1;
    const dams=this.hydro.filter(w=>w.hand&&w.s?.some(s=>wear(w.w||=({kind:'dam',x:w.a.x,z:w.a.z}),s,T/2,{lo:{y:w.crest-2.2},hi:{y:w.crest}})));
    if(dams.length){for(const w of dams)for(const k of [.25,.75])this.wreck({kind:'panel',x:w.a.x+(w.b.x-w.a.x)*k,z:w.a.z+(w.b.z-w.a.z)*k,y:w.crest-2.2,ax:w.a.z===w.b.z?'x':'z'},w.s[0]);this.hydro=this.hydro.filter(w=>!dams.includes(w));this.setHydro();this.markManual();}
  }
  cutTrunk(b){const i=this.timber.indexOf(b);const logs=splitTree(b);if(i<0||!logs.length||this.timber.length-1+logs.length>MAX_TIMBER)return false;this.timber.splice(i,1,...logs);this.timberSamples.delete(b.id);this.markManual();return true;}
  takeLog(b){if(this.carried||b.state!=='log'||!this.timber.includes(b))return false;b.state='carried';b.vx=b.vy=b.vz=0;this.timberSamples.delete(b.id);this.markManual();return true;}
  dropLog(v={}){const b=this.carried;if(!b)return false;b.state='log';b.vx=v.x||0;b.vy=v.y||0;b.vz=v.z||0;this.timberSamples.delete(b.id);this.markManual();return true;}
  // Лежащее дерево, которое повалила вода, сразу делится на брёвна
  cutLying(tree, y, yaw, mid) {
    const id = treeKey(tree), b = Object.assign(fallingTree(tree, y, yaw), { state: 'fallen', angle: Math.PI / 2, roll: 0 }); if (mid) { b.x -= Math.cos(yaw) * b.length / 2; b.z -= Math.sin(yaw) * b.length / 2; }
    const logs = splitTree(b); if (this.felled.has(id) || this.timber.length + logs.length > MAX_TIMBER) return 0; this.felled.add(id); this.timber.push(...logs); this.syncFelled(); this.markManual(); return logs.length;
  }
  sawLog(b=this.carried){if(!b||!this.timber.includes(b))return 0;this.timber.splice(this.timber.indexOf(b),1);this.timberSamples.delete(b.id);this.wood+=b.wood;this.markManual();return b.wood;}
  sampleTimber(realDt){
    const dams=this.hydro?.filter(w=>w.hand).slice(0,MAX_DAMS)||[];if(!this.timber.some(b=>b.state!=='carried')&&!this.parts.length&&!dams.length&&!this.stones?.length&&!this.hydro.some(strong))return;
    this.timberWait=(this.timberWait||0)+realDt;if(this.timberBusy||this.timberWait<.1)return;this.timberWait=0;
    const P0=MAX_TIMBER*3,D0=P0+MAX_PARTS*3,S0=D0+MAX_DAMS*2,K0=S0+STONES*3,width=K0+DIKES*2,parts=this.parts.slice(),L=this.L;if(!this.timberProbe){const d=new Float32Array(width*4);this.timberPos=new T.DataTexture(d,width,1,T.RGBAFormat,T.FloatType);this.timberPos.needsUpdate=true;this.timberProbe=new T.WebGLRenderTarget(width,1,{type:T.FloatType,depthBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});this.timberBuf=new Float32Array(width*4);}
    const bodies=this.timber.filter(b=>b.state!=='carried').slice(0,MAX_TIMBER),data=this.timberPos.image.data,probe=this.timberProbe;data.fill(0);
    bodies.forEach((b,i)=>timberPoints(b).forEach((p,j)=>data.set([p.x,p.z,0,.075],(i*3+j)*4)));
    parts.forEach((p,i)=>{const x=p.kind==='beam'?(p.x+p.bx)/2:p.x,z=p.kind==='beam'?(p.z+p.bz)/2:p.z,n=plate(p)?L*.9:0,nx=p.ax==='z'?n:0,nz=n-nx;data.set([x,z,1,0,x-nx,z-nz,1,0,x+nx,z+nz,1,0],(P0+i*3)*4);}); // стену бьёт поток с любой стороны
    const rocks=this.probeStones();rocks.forEach((b,i)=>data.set([b.x,b.z,0,.14,b.x+1.2,b.z,0,.14,b.x,b.z+1.2,0,.14],(S0+i*3)*4));const spots=rocks.map(b=>[b.x,b.z]);
    const dikes=this.dikeSpots();dikes.forEach((d,i)=>{const r=L*1.15;data.set([d.x-d.nx*r,d.z-d.nz*r,1,0,d.x+d.nx*r,d.z+d.nz*r,1,0],(K0+i*2)*4);});
    dams.forEach((w,i)=>{const x=(w.a.x+w.b.x)/2,z=(w.a.z+w.b.z)/2,nx=w.a.x===w.b.x?this.L*.6:0,nz=nx?0:this.L*.6;data.set([x-nx,z-nz,0,0,x+nx,z+nz,0,0],(D0+i*2)*4);});
    this.timberPos.needsUpdate=true;this.u.tTimberPts.value=this.timberPos;this.u.tSediment.value=this.silt[0].textures[0];this.run('TIMBER_PROBE',probe);this.timberBusy=true;
    this.r.readRenderTargetPixelsAsync(probe,0,0,width,1,this.timberBuf).then(()=>{
      if(this.timberProbe!==probe)return;for(let i=0;i<bodies.length;i++){const b=bodies[i];if(!this.timber.includes(b)||b.state==='carried')continue;const vals=[];for(let j=0;j<3;j++){const k=(i*3+j)*4;vals.push({g:this.timberBuf[k],d:Math.max(0,this.timberBuf[k+1]),vx:this.timberBuf[k+2],vz:this.timberBuf[k+3]});}this.timberSamples.set(b.id,vals);}
      const at=k=>({g:this.timberBuf[k*4],d:Math.max(0,this.timberBuf[k*4+1]),vx:this.timberBuf[k*4+2],vz:this.timberBuf[k*4+3]});parts.forEach((p,i)=>{const k=P0+i*3,s=p.s=at(k);s.g+=this.earth.at(data[k*4],data[k*4+1]);if(plate(p))for(const j of [1,2]){const q=at(k+j);if(q.d>.15&&Math.hypot(q.vx,q.vz)>Math.hypot(s.vx,s.vz)){s.vx=q.vx;s.vz=q.vz;}}});
      rocks.forEach((b,i)=>{const k=S0+i*3,s=at(k);b.q={...s,x:spots[i][0],z:spots[i][1],gx:(at(k+1).g-s.g)/1.2,gz:(at(k+2).g-s.g)/1.2};});dams.forEach((w,i)=>{w.s=[at(D0+i*2),at(D0+i*2+1)];});if(dikes.length)this.dikeNew=dikes.map((d,i)=>({d,a:at(K0+i*2),b:at(K0+i*2+1)}));this.partsNew=true;this.timberBusy=false;
    },()=>{this.timberBusy=false;});
  }
  updateTimber(realDt,dt,pose,walls=[]){
    const carried=this.carried;if(carried&&pose){Object.assign(carried,pose);carried.vx=carried.vy=carried.vz=0;}
    if(carried)this.winter?.snowContacts?.delete(carried);
    const rev=this.winter?.revision;
    this.sampleTimber(realDt);
    if(dt<=0)return;
    this.strainT=(this.strainT||0)+dt;this.strain(0);this.houses(dt);this.moveStones(dt);
    const count=Math.ceil(dt/.035);let moved=false;
    for(const b of this.timber){
      let raw=this.timberSamples.get(b.id);if(!raw)continue;if(this.rooms.length)raw=raw.map((q,i)=>{const p=timberPoints(b)[i];return this.indoor(p.x,p.z,b.y,q);});
      const cold=this.winter?.active&&!this.tsu&&!(this.flood>0),sample=cold?this.winter.ground(b,raw):raw,was=b.state;
      for(let j=0;j<count;j++){const v=b.vy;moved=stepTimber(b,dt/count,sample,walls)||moved;if(cold&&b.state==='log'&&v<-.9&&b.vy>v*.5)this.winter.landed(b,raw,-v);}
      if(cold)this.winter.trunkMark(b,raw);
      if(was==='fall'&&b.state==='fallen'){this.onThud?.(b);if(cold)this.winter.landed(b,raw,Math.min(9,2.2*Math.sqrt(b.length)));}
    }
    if(moved||rev!==this.winter?.revision)this.edited=true;
  }
  syncFelled(){
    if(this.trees){for(const [id,{i,s}] of this.treeSlots)this.trees.image.data[i*4+2]=this.felled.has(id)?0:s;this.trees.needsUpdate=true;}
    this.manualVersion++;
  }
  fellTree(tree,y=tree.b,yaw=0){
    const id=treeKey(tree);if(this.felled.has(id)||this.timber.length>=MAX_TIMBER)return 0;
    this.felled.add(id);this.timber.push(fallingTree(tree,y,yaw));this.syncFelled();this.markManual();return 1;
  }
  /* ---------- камни в руках ---------- */
  probeStones(){
    const list=(this.stones||[]).filter(b=>b.state!=='carried');
    const moving=list.filter(b=>b.state==='move'||!b.q);
    // При массовом выбросе поздние обломки тоже должны видеть землю.
    if(moving.length>STONES){
      const start=(this.stoneTurn||0)%moving.length;
      this.stoneTurn=(start+STONES)%moving.length;
      return Array.from({length:STONES},(_,i)=>moving[(start+i)%moving.length]);
    }
    const rest=list.filter(b=>b.state!=='move'&&b.q);
    for(let i=0;moving.length<STONES&&i<rest.length;i++){
      this.turn=((this.turn||0)+1)%rest.length;
      moving.push(rest[this.turn]);
    }
    return moving;
  }
  moveStones(dt){
    if(!this.stones?.length)return;const cold=this.winter?.active&&!this.tsu&&!(this.flood>0),n=Math.max(1,Math.ceil(dt/.02)),E={stones:this.stones,parts:this.parts,winter:cold?this.winter:null};let laid=false;
    const broken=new Map(),damage=new Map();
    for(const b of this.stones){
      if(!b.q||b.state==='carried')continue;
      const was=b.state;
      E.contact=part=>{
        const speed=Math.hypot(b.vx,b.vz);
        const limit=part.mat==='rock'?160000:part.mat==='log'?45000:18000;
        if(speed>4&&.5*weight(b)*speed*speed>limit&&!damage.has(part))
          damage.set(part,{vx:b.vx*.25,vz:b.vz*.25});
      };
      E.on=(e,k,o)=>{let hit=0;
        if(e==='land'&&!o?.h&&o.flow.d<.12&&b.q?.g!=null){
          const shards=fractureStone(b,k,MAX_STONES-this.stones.length-2*broken.size);
          if(shards)broken.set(b,shards);
        }
        if(e==='land'&&o?.h){const r=radius(b)*.6;hit=this.winter.drop({ax:b.x-r,az:b.z,bx:b.x+r,bz:b.z,mass:weight(b)*1.6,v:k+Math.hypot(b.vx,b.vz)*.35,r:b.s},o.level,o.h,o.flow.vx,o.flow.vz);for(const p of this.winter.queue.slice(-1))p.body=true;}this.onStone?.(e,b,k,o);return hit;};
      for(let j=0;j<(was==='rest'?1:n);j++)if(broken.has(b)||!stepStone(b,was==='rest'?dt:dt/n,this.rooms.length?{...b.q,...this.indoor(b.x,b.z,b.y,b.q)}:b.q,E))break;
      if(b.state!==was){laid=true;if(b.state==='move')for(const o of this.stones)if(o!==b&&o.state==='rest'&&Math.hypot(o.x-b.x,o.z-b.z)<2)o.q||=b.q;}if(b.state==='move')this.edited=true;}
    for(const [part,v] of damage)if(this.parts.includes(part)){this.removePart(part,v);this.markManual();}
    if(broken.size){
      for(const b of broken.keys())this.winter?.snowContacts?.delete(b);
      this.stones=this.stones.flatMap(b=>broken.get(b)||[b]);
      laid=true;
    }
    if(laid){this.stonesVersion++;this.markManual();}
  }
  // Поднять валун острова: видеокарта его больше не катает, дальше он живёт отдельным телом
  liftRock(t,i,y){if(this.lifted||this.carried||this.stones.length>=MAX_STONES)return null;this.taken.add(this.rockIds[i]);this.syncTaken();const b=fromRock(t,'s'+this.rockIds[i],y);this.stones.push(b);return this.liftStone(b);}
  liftStone(b){if(this.lifted||this.carried)return null;this.winter?.snowContacts?.delete(b);b.state='carried';b.vx=b.vy=b.vz=0;b.q=null;this.stonesVersion++;this.markManual();return b;}
  dropStone(at,v){const b=this.lifted;if(!b)return null;Object.assign(b,at,{state:v?'move':'rest',vx:v?.x||0,vy:v?.y||0,vz:v?.z||0,still:0,q:null});this.stonesVersion++;this.markManual();return b;}
  syncTaken(){if(!this.rockT)return;const d=this.rockT.image.data;for(let i=0;i<this.nRocks;i++)d[i*4+2]=this.taken.has(this.rockIds[i])?0:this.rockSize[i];this.rockT.needsUpdate=true;this.takenVersion=(this.takenVersion||0)+1;}
  // Валуны: место каждого считает видеокарта, список для рисования обновляется по её ответу
  boulders(rocks, moved) {
    const n = ROCKS * ROCKS, d = new Float32Array(n * 4), s = new Float32Array(n * 4); this.nRocks = Math.min(n, rocks.length); const ok = moved?.length === this.nRocks * 4; for (let i = 0; i < this.nRocks; i++) { const t = rocks[i]; d.set([t.x, t.z, t.s, 0], i * 4); ok ? s.set(moved.subarray(i * 4, i * 4 + 4), i * 4) : s.set([t.x, t.z, -999, 0], i * 4); }
    const tex = (a) => { const t = new T.DataTexture(a, ROCKS, ROCKS, T.RGBAFormat, T.FloatType); t.needsUpdate = true; return t; }; this.rockT = tex(d); const mk = () => new T.WebGLRenderTarget(ROCKS, ROCKS, { type: T.FloatType, depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter }); this.rk = [mk(), mk()]; this.rockBuf = new Float32Array(n * 4); this.rockPos = ok ? s.slice() : null; this.setRocks(s); this.rockIds = rocks.slice(0, this.nRocks).map(treeKey); this.rockSize = rocks.slice(0, this.nRocks).map((t) => t.s); this.syncTaken(); }
  setRocks(s) { const t = new T.DataTexture(s, ROCKS, ROCKS, T.RGBAFormat, T.FloatType); t.needsUpdate = true; this.u.tLog.value = t; this.run('COPY1', this.rk[0]); t.dispose(); }
  tumble(dt) { // возвращает true, когда пришли новые места камней
    if (dt>0 && this.rk && this.roll > 0) { this.roll -= dt; const u = this.u; this.rk.reverse(); u.uDt.value = Math.min(dt, 0.25); u.tTree.value = this.rockT; u.tLog.value = this.rk[1].texture; u.tH.value = this.hh[1].texture; u.tS.value = this.ss[1].textures[2]; u.tDebris.value = this.ss[1].textures[0]; const h = this.shoved; if (h) { u.uShove.value.set(h.vx, h.vz, h.i + 1); const k = Math.exp(-dt * 2.6); h.vx *= k; h.vz *= k; if (Math.hypot(h.vx, h.vz) < 0.08) this.shoved = null; } this.run('ROCK', this.rk[0]); u.uShove.value.z = 0; u.tTree.value = this.trees;
      if (!this.rbusy && (this.rn = (this.rn || 0) + 1) % 3 === 0) { this.rbusy = true; const s0 = this.rkGen; this.r.readRenderTargetPixelsAsync(this.rk[0], 0, 0, ROCKS, ROCKS, this.rockBuf).then(() => { this.rbusy = false; if (s0 === this.rkGen) { this.rockPos = this.rockBuf.slice(); this.rockNew = true; } }, () => { this.rbusy = false; }); } }
    const f = this.rockNew; this.rockNew = false; return f; }
  advanceDebris(physicsDt, logsVisible) {
    let rolled = false;
    const slices = Math.max(1, Math.ceil(physicsDt / .125)), subDt = physicsDt / slices;
    for (let i = 0; i < slices; i++) {
      if (logsVisible && subDt > 0) this.drift(subDt);
      if (this.tumble(subDt)) rolled = true;
    }
    return rolled;
  }
  get treeMix() { return Math.min(1, (this.gT || 0) / (2 * this.DT)); }
  drift(dt) { if (!this.logs) return; const u = this.u; this.logs.reverse(); u.tGa.value = this.Gp || this.G; u.uMixG.value = this.treeMix; u.tSa.value = this.ss[0].textures[2]; u.uDt.value = Math.min(dt, 0.25); u.tLog.value = this.logs[1].textures[0]; u.tLogB.value = this.logs[1].textures[1]; u.tHa.value = this.hh[0].texture; u.uMix.value = this.mix; u.tH.value = this.hh[1].texture; u.tS.value = this.ss[1].textures[2]; u.tDebris.value = this.ss[1].textures[0]; const h = this.nudged; if (h) u.uShove.value.set(h.vx, h.vz, h.i + 1); this.nudged = null; this.run('LOG', this.logs[0]); u.uShove.value.z = 0; }
  // Толкнуть камень или плывущее дерево
  shoveRock(i, vx, vz) { this.shoved = { i, vx, vz }; this.roll = Math.max(this.roll, 3); this.edited = this.changed = true; }
  shoveSwept(i, vx, vz) { this.nudged = { i, vx, vz }; }
  // Где сейчас деревья, которые унесла вода: нужно, чтобы их можно было разрубить
  readSwept(dt) {
    if (!this.logs || !this.changed || this.sweptBusy || (this.sweptT = (this.sweptT || 0) + dt) < 0.35) return; this.sweptT = 0; this.sweptBusy = true; const n = LOGS * LOGS * 4, A = this.sweptA ||= new Float32Array(n), B = this.sweptB ||= new Float32Array(n), t = this.logs[0], read = (b, i) => this.r.readRenderTargetPixelsAsync(t, 0, 0, LOGS, LOGS, b, undefined, i);
    Promise.all([read(A, 0), read(B, 1)]).then(() => { this.sweptBusy = false; this.sweptReady = true; }, () => { this.sweptBusy = false; });
  }
  // Под полом и стенами трава вытоптана, иначе она торчит сквозь доски
  prepareEjecta(m,snapshot){
    const u=this.u,L=this.L;
    u.uFlight.value.set(0,0,0);
    const r=Math.ceil(3*m.radius*m.stretch/L),size=r*2+1;
    const x=Math.floor(m.x/L+this.N/2)-r,z=Math.floor(m.z/L+this.N/2)-r;
    // У границы оставляем старый обратимый перенос с возвратом за край.
    if(!snapshot||x<0||z<0||x+size>this.N||z+size>this.N)return;
    const surface=new Float32Array(size*size*4),soil=new Float32Array(surface.length);
    this.r.readRenderTargetPixels(snapshot.rt,x,z,size,size,surface);
    shield(m,this.parts,surface,size,L,this.N/2-x,this.N/2-z);
    const rt=new T.WebGLRenderTarget(size,size,{type:T.FloatType,depthBuffer:false});
    u.uFlight.value.set(x,z,size);
    try{
      this.run('LAUNCH',rt);
      this.r.readRenderTargetPixels(rt,0,0,size,size,soil);
    }finally{rt.dispose();}
    const packets=launch(m,size,L,soil,surface);
    if(!packets.length){u.uFlight.value.set(0,0,0);return;}
    this.addFlight({x,z,size,packets,age:0,next:0});
  }
  frontState(){
    return [this.u.uBlast.value,...this.u.uOlder.value].filter(w=>w.z>0).map(w=>w.toArray());
  }
  restoreFronts(rows=[]){
    const slots=[this.u.uBlast.value,...this.u.uOlder.value];
    slots.forEach((w,i)=>w.fromArray(rows[i]||[0,0,0,0]));
  }
  restoreFlights(rows){
    for(const row of rows||[]){
      if(!Array.isArray(row.packets)||!row.packets.length||!(row.size>0&&row.size<=row.N))continue;
      this.addFlight(regridFlight(row,this.N));
    }
  }
  addFlight({x,z,size,packets,age,next}){
    const data=new Float32Array(size*size*4);
    const tex=new T.DataTexture(data,size,size,T.RGBAFormat,T.FloatType);
    this.flights.push({x,z,size,packets,data,tex,index:0,start:this.time-age,next});
  }
  // Возвращаем на поверхность только порции, достигшие земли.
  landingBuffers(f){
    this.u.uFlight.value.set(f.x,f.z,f.size);
    this.u.tFall.value=f.tex;f.tex.needsUpdate=true;
    const t=this.other(this.ag,this.used());
    this.run('LANDBED',this.so[1]);
    this.run('LANDFILL',t);
    return t;
  }
  landEjecta(f,age){
    if(!f||age<f.next||age<f.packets[f.index].time)return;
    settle(f,age);
    f.next=age+.48;
    const t=this.landingBuffers(f);
    this.so.reverse();this.useSoil();
    [this.A,this.G]=t.textures;
    this.stir=Math.max(this.stir,10);this.lightDirty=2;this.edited=true;
    if(f.index===f.packets.length){
      this.flights.splice(this.flights.indexOf(f),1);
      f.tex.dispose();
    }
    this.u.tFall.value=null;
    this.u.uFlight.value.set(0,0,0);
  }
  clearEjecta(){
    for(const f of this.flights)f.tex.dispose();
    this.flights=[];this.u.tFall.value=null;
    this.u.uFlight.value.set(0,0,0);
  }
  impact(m) {
    const u=this.u;
    u.uChips.value.set(0,0,0);
    const snapshot=this.undo.at(-1);
    if(snapshot&&Math.max(Math.abs(m.x),Math.abs(m.z))+2.6*m.radius*m.stretch<WORLD/2){
      const x=Math.floor(m.x/this.L+this.N/2),z=Math.floor(m.z/this.L+this.N/2);
      const a=new Float32Array(4);
      this.r.readRenderTargetPixels(snapshot.rt,x,z,1,1,a);
      if(a[0]||a[3])u.uChips.value.set(x,z,chips(this,m,a[0],a[3],this.L));
    }
    restoreHeat(u,[[m.x,m.z,m.radius,0],...heatState(u)]);
    this.restoreFronts([[m.x,m.z,m.radius,0],...this.frontState()]);
    u.uImpact.value.set(m.x,m.z,m.dx,m.dz);
    u.uTool.value=9;u.uR.value=m.radius;u.uAmt.value=m.depth;u.uStone.value=m.stretch;
    const t=this.other(this.ag,this.used());
    // При перегрузке оставляем весь новый выброс на валу, сохраняя
    // четыре предыдущие траектории и ограничивая число буферов.
    if(this.flights.length<4)this.prepareEjecta(m,snapshot);
    else u.uFlight.value.set(0,0,0);
    this.soilPass('CAST');this.painted=true;
    this.run('BRUSH',t);
    [this.A,this.G]=t.textures;
    if(this.frost){
      const last=this.undo.at(-1);
      if(last&&!last.ice){
        last.ice=this.frost[0].clone();
        u.tLog.value=this.frost[0].texture;
        this.run('COPY1',last.ice);
      }
      this.freezeLand(-4,0);
    }
    this.Gp=this.G;this.phase=Math.min(this.phase,3);
    this.stir=Math.max(this.stir||0,30);
    // Видимость новых затопленных плиток до следующего чтения с GPU.
    const tile=16*this.L;
    for(let i=0;i<this.wetMap.length;i++){
      const x=(i%this.wetN+.5)*tile-WORLD/2,z=(Math.floor(i/this.wetN)+.5)*tile-WORLD/2;
      if(Math.hypot(x-m.x,z-m.z)<m.radius*3.6+tile)this.wetMap[i]=1;
    }
    this.earth.clearWhere((x,z)=>range(m,x,z)<1.2);
    this.stale();this.show();this.show();this.lightDirty=2;this.changed=this.edited=true;
  }
  trample(x, z) {
    const u = this.u, p = this.foot ||= new T.DataTexture(new Float32Array(4), 1, 1, T.RGBAFormat, T.FloatType); p.image.data.set([x, 0, z, 1]); p.needsUpdate = true; u.tP0.value = u.tP1.value = p; u.uTool.value = 5; u.uR.value = this.L * 1.5; u.uReach.value = 0;
    const t = this.other(this.ag, this.used()); this.run('BRUSH', t); this.A = t.textures[0]; this.G = t.textures[1]; u.tP0.value = this.p[0].texture; u.tP1.value = this.p[1].texture;
  }
  // Углубление под новый родник: вода собирается в чаше и вытекает ручьём
  dent(r = 5.5) { this.brush(1, r, 1.5, true); }
  // Снимок перед каждым мазком, чтобы его можно было отменить
  snapshot() { const t = this.undo.length >= 3 ? this.undo.shift() : { rt: this.mk(), soil: this.mkSoil(), wash: this.wash[0].clone() }; this.washIn(); this.run('COPY2', t.wash); t.ice?.dispose();t.ice=null;
    // Откат не должен оставлять на сухом берегу свежий нанос от отменённого события.
    if(!t.dirt)t.dirt=this.silt[0].clone();
    this.u.tLog.value=this.silt[0].textures[0];this.u.tLogB.value=this.silt[0].textures[1];
    this.run('COPY2',t.dirt); t.washT = this.washT; t.scarred = this.scarred; this.run('COPY', t.rt); this.u.tDebris.value = this.soil; this.run('SOIL0', t.soil); t.painted = this.painted; t.rocks = this.rockPos; t.springs = this.springs.map((s) => ({ ...s })); t.hydro=copyHydro(this.hydro);t.manual=this.manualState(); t.cave = this.cave?.snap(); this.undo.push(t); }
  restore() {
    const t = this.undo.pop(); if (!t) return false; this.clearEjecta(); this.cave?.restore(t.cave); const d = this.other(this.ag, this.used()); [this.A, this.G] = t.rt.textures; this.run('COPY', d); [this.A, this.G] = d.textures; this.u.tDebris.value = t.soil.texture; this.run('SOIL0', this.so[1]); this.so.reverse(); this.useSoil(); this.painted = t.painted; t.soil.dispose(); if (this.rk) { this.rkGen = (this.rkGen || 0) + 1; const s = new Float32Array(ROCKS * ROCKS * 4); if (t.rocks) s.set(t.rocks); else { const d = this.rockT.image.data; for (let i = 0; i < this.nRocks; i++) s.set([d[i * 4], d[i * 4 + 1], -999, 0], i * 4); } this.setRocks(s); this.rockPos = s; this.rockNew = true; } this.stir = this.roll = 0; this.springs = t.springs; this.setSprings(); this.hydro=copyHydro(t.hydro);this.setHydro();const hand=copyManual(t.manual);this.wood=hand.wood;this.felled=new Set(hand.felled);this.timber=hand.timber;this.parts=hand.parts;this.bodies=hand.bodies.map(unpack);this.partsVersion++;this.timberSamples.clear();this.syncFelled();this.balls=hand.balls;this.stones=hand.stones;this.taken=new Set(hand.taken);this.stonesVersion++;this.stock=hand.stock;this.earth=new Earth(hand.earth);this.tools=hand.tools;this.rooms=[];this.roomSaved=hand.rooms;this.syncTaken(); t.rt.dispose(); this.tsu = null; this.flood = 0; this.u.uTs.value.set(0, 0, 0, 0); this.fallDir = null; this.washIn(t.wash); this.run('COPY2', this.wash[0]); this.mudT = 0; this.u.tWash.value = this.wash[0].textures[0]; this.washT = t.washT; this.scarred = t.scarred; t.wash.dispose();
    this.u.tLog.value=t.dirt.textures[0];this.u.tLogB.value=t.dirt.textures[1];
    this.run('COPY2',this.silt[0]);t.dirt.dispose();this.u.tDrift.value=this.silt[0].textures[1];
    for (const x of this.logs || []) { this.r.setRenderTarget(x); this.r.setClearColor(0, 0); this.r.clear(true, false, false); } // Отмена не должна завершать незаконченный шаг от старого состояния.
    this.restoreFlights(t.manual?.flights);
    restoreHeat(this.u,t.manual?.heat);
    this.restoreFronts(t.manual?.fronts);
    this.phase=0;this.acc=0;this.mix=1;this.gT=0;this.Gp=this.G;this.Vt=this.init[2];this.footMud=[];this.slideScar=null;if(this.jam?.length){this.jam=[];this.setBars();}
    for(const q of this.q){this.r.setRenderTarget(q);this.r.setClearColor(0,0);this.r.clear(true,false,false);}this.Q=this.q[0].texture;if(this.frost&&t.ice){
      this.u.tLog.value=t.ice.texture;this.run('COPY1',this.frost[0]);
    }else if(this.frost)this.freezeLand(-2,0);
    t.ice?.dispose();
    this.show(); this.show(); this.lightDirty = 2; this.edited = this.changed = true; return true; }
  async save() {
    const manual=this.manualState(true),hydro=copyHydro(this.hydro),springs=this.springs.map(x=>({...x})),winter=this.winter?.save(),rocks=this.rockPos?.slice(0,this.nRocks*4),scarred=this.scarred;
    const N = this.N, find = (t) => { for (const p of [...this.av, ...this.ag]) { const i = p.textures.indexOf(t); if (i >= 0) return [p, i]; } }, a = find(this.A), g = find(this.G); if (!a) return null;
    let flow,flowRead;
    if(this.stir>0||this.u?.uBlast?.value.z>0){
      const target=this.other(this.av,this.used());
      this.run('FLOW_STATE',target);
      flow={grid:new Float32Array(N*N*4),steps:this.steps,stir:this.stir,time:this.time,phase:this.phase};
      flowRead=this.r.readRenderTargetPixelsAsync(target,0,0,N,N,flow.grid);
    }
    const mud=new Uint16Array(N*N*4);
    const data = new Float32Array(N * N * 4), half = g && new Uint16Array(N * N * 4), read = (t, buf) => this.r.readRenderTargetPixelsAsync(t[0], 0, 0, N, N, buf, undefined, t[1]); const ice = this.frost ? new Uint16Array(N * N * 4) : null; const wash = this.washT > 0 || this.scarred ? new Uint16Array(WASHN * WASHN * 4) : null; const soil = this.painted ? new Uint16Array(SOIL * SOIL * 4) : null; await Promise.all([flowRead,ice && this.r.readRenderTargetPixelsAsync(this.frost[0], 0, 0, N, N, ice), wash && this.r.readRenderTargetPixelsAsync(this.wash[0], 0, 0, WASHN, WASHN, wash, undefined, 0), read(a, data),read([this.silt[0],0],mud),g && read(g, half), soil && this.r.readRenderTargetPixelsAsync(this.so[0], 0, 0, SOIL, SOIL, soil)]); if (this.r.getContext().isContextLost()) return null; // видеокарта сбросилась: в буфере мусор
    const cover = new Uint8Array(N * N * 2), un = (h) => { const e = h >> 10; return 255 * Math.min(1, e ? (1 + (h & 1023) / 1024) * 2 ** (e - 15) : 0); }, G = this.init[1].image.data; // cover: трава и поваленные деревья
    for (let i = 0; i < N * N; i++) { cover[i * 2] = half ? un(half[i * 4]) : G[i * 4] * 255; cover[i * 2 + 1] = half ? un(half[i * 4 + 2]) : G[i * 4 + 2] * 255; } const frost = ice && new Uint8Array(N * N * 2); if (ice) for (let i = 0; i < N * N * 2; i++) frost[i] = un(ice[(i >> 1) * 4 + (i & 1)]) + 0.5; return { ...(flow && {flow}), ...(frost && { frost }), ...(scarred && { scars: 1 }), ...(wash && { wash: Uint8Array.from(wash, (h) => un(h) + 0.5) }), winter, mud, N, world: WORLD, data, cover, manual, hydro, springs, ...(soil && { soil: Uint8Array.from(soil, (h, i) => { const e = h >> 10, f = e ? (1 + (h & 1023) / 1024) * 2 ** (e - 15) : 0; return Math.min(255, (i & 3) === 3 ? Math.sqrt(f / PACK) * 255 + 0.5 : f * 255 + 0.5); }), layer: 1 }), ...(rocks && { rocks }) };
  }
  // Асинхронное чтение: не тормозит кадр, ответ приходит через 1-2 кадра
  readProbe(px, pz, cx, cz, tx, tz,tree=null) {
    if (this.busy) return; this.busy = true;
    const pulse=this.winter?.probe(this.u.uCrackPaths.value);
    this.u.uProbeIce.value=pulse?1:0;
    const winter=this.winter,bank=winter?.bank,dt=winter?.active&&bank?.wait>=.14?bank.wait:0;
    const bx=Math.round(this.bankX??cx)-SIDE/2,bz=Math.round(this.bankZ??cz)-SIDE/2;
    this.u.uBank.value.set(bx,bz,dt?1:winter?.active?0:-1);
    const enabled=winter?.active;
    if(dt)bank.wait=0;
    this.u.uHandTree.value.set(tree?.x||0,tree?.z||0,tree?1:0); this.u.uPts.value.set(px, pz, cx, cz); this.u.uPt2.value.set(tx, tz); this.u.tP1.value = this.p[1].texture; this.u.tSediment.value=this.silt[0].textures[0];this.run('PROBE', this.probe); const gen = this.gen;
    return this.r.readRenderTargetPixelsAsync(this.probe, 0, 0, dt?51+2*SIDE*SIDE:pulse?51:11, 1, this.buf).then(() => {
      if(pulse&&gen===this.gen)pulse.samples=this.buf.slice(44,204);
      if(dt&&enabled&&gen===this.gen&&winter===this.winter&&winter.active){
        const previous=bank.eroded;
        winter.shoreline(bx,bz,this.buf.subarray(204),dt);
        if(bank.eroded!==previous||winter.due.length)this.edited=true;
      }
      this.busy = false; if (gen !== this.gen) return; this.vals.set(this.buf.subarray(0,44)); this.ready = true; this.onPick?.(this.vals); }, () => { this.busy = false; }); }
  // Точка опроса резко сменилась: старый ответ, который ещё в пути, не годится
  stale() { this.gen++; this.ready = false; }
  readWet() { if (this.wbusy) return; this.wbusy = true; const w = this.wetN; this.run('WETMAP', this.wetRT); this.r.readRenderTargetPixelsAsync(this.wetRT, 0, 0, w, w, this.wetBuf).then(() => { for (let i = 0; i < w * w; i++) this.wetMap[i] = this.wetBuf[i * 4] ? 1 : 0; this.wbusy = false; }, () => { this.wbusy = false; }); }
  relight(sun) { this.u.tS.value = this.ss[1].textures[1]; this.u.uSun.value.copy(sun); this.run('LIGHT', this.light); }
  blow(wind) { this.u.tS.value = this.ss[1].textures[1]; this.u.uWind.value.copy(wind); this.run('WIND', this.wind); }
  // dx, dz: куда идёт волна; hit: где на этой прямой берег; waves: сколько волн подряд. Весь ход считает js/tsunami.js
  tsunami(dx, dz, hit, height, waves = 1) {
    const edge = (WORLD/2 - 225) / Math.max(Math.abs(dx), Math.abs(dz));
    const w = plan({ hit, height, waves, edge });
    this.hitOn = false; this.floodH = height / 24;
    this.tsu = Object.assign(w, { dx, dz, sent:0 });
    this.u.uSourceWidth.value = Math.max(1, (hit - w.from) / 4);
    this.flood = w.flood; this.fallDir = { dx, dz }; this.edited = this.changed = true;
    this.before = { trees: this.afloat(), rocks: this.rolled() }; const u = this.u; u.uTn.value = this.tsu.waves; u.uDt.value = -1; this.washIn(); this.run('WASH', this.wash[1]); this.wash.reverse(); u.tWash.value = this.wash[0].textures[0];
  }
  calmSea() { if (!this.tsu) return; calm(this.tsu); this.flood = Math.min(this.flood, 150 / this.tsu.speed + DRAIN); }
  tsuAt(pos, out) { const w = this.tsu, d = this.fallDir; return w ? out.set(w.dx, w.dz, pos, heightAt(w, pos)) : out.set(d?.dx || 0, d?.dz || 0, 0, 0); }
  tsuShown(out) { const w = this.tsu; this.tsuAt(w ? w.a + (w.b - w.a) * this.mix : 0, out); return out; }
  dispose() { this.clearEjecta(); this.u.tEarth.value.dispose(); for (const t of [...this.frost || [], this.noFrost]) t.dispose(); this.asker?.tex.dispose(); this.asker?.rt.dispose(); for (const t of [...this.undo.flatMap((x) => [x.rt, x.soil, x.wash, x.dirt,x.ice]), ...this.wash, ...this.silt, this.tollRT, ...this.so, this.soil0, ...(this.rk || []), this.rockT, ...this.q, ...this.av, ...this.ag, ...this.p, ...this.hh, ...this.ss, this.spare, this.nextS, this.light, this.wind, this.src, this.barrierTex, this.pumpTex, this.probe, this.timberProbe, this.timberPos, this.wetRT, this.shoreTex, this.trees, this.foot, ...(this.logs || []), ...this.init]) t?.dispose(); this.timberProbe=null;for (const k in this.m) this.m[k].dispose(); }
}
