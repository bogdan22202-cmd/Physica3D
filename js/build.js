// Постройки из дерева: из чего состоят, куда примагничиваются, на чём держатся и когда их ломает вода.
// Все детали стоят на сетке 1 м в координатах мира, поэтому углы пола, брусья и стены всегда сходятся.
import {WORLD} from './island.js';
import {FUEL} from './life.js';
export const MAX_PARTS=300, H=2.2, REACH=6.2; // строить можно чуть дальше, чем рубить
export const T_=.12, B_=.08, PAD=.14, SPAN=4; // верх и низ пола от его середины; полтолщины бруса; сколько деталей может висеть без опоры
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), near=v=>clamp(Math.round(v),-1,1), sign=v=>v<0?-1:1;
export const plate=p=>p.kind==='panel'||p.kind==='door'; // стена и дверь стоят и держатся одинаково
export const LOW=.94, tall=p=>p.low?LOW:H; // борт это низкая стена
export const rigged=p=>p.kind==='oar'||p.kind==='sail'||p.kind==='anchor'; // оснастка плота и лодки
export const icy=p=>p.mat==='ice',iceCost=p=>icy(p)?3:0; // прозрачная стена из вырубленных льдин
export const snowy=p=>p.mat==='snow',snowCost=p=>snowy(p)?4:0; // снежные детали лепят из комьев, доски не нужны
export const hard=p=>p.mat==='log'||p.mat==='rock',stoneCost=p=>p.mat==='rock'?4:0; // частокол и каменная стена держат бурную воду
export const partCost=p=>p.mat==='earth'||snowy(p)||icy(p)||p.mat==='rock'?0:p.mat==='log'?6:p.low||p.kind==='oar'||p.kind==='anchor'?2:p.kind==='sail'?5:p.kind==='deck'||plate(p)||p.kind==='fire'?3:1;
export const partBack=p=>p.kind==='fire'?Math.min(3,Math.floor((p.fuel||0)/FUEL)):partCost(p); // сгоревшие доски не вернуть
export const partName={post:'Брус',beam:'Брус',deck:'Пол',panel:'Стена',door:'Дверь',fire:'Костёр',oar:'Весло',sail:'Парус',anchor:'Якорь'};
export const boards=n=>`${n} ${n%10===1&&n%100!==11?'доска':n%10>1&&n%10<5&&(n%100<10||n%100>20)?'доски':'досок'}`;
export function partID(p){return [p.kind,p.x,p.z,p.y,p.bx??p.ax??'',p.bz??'',p.by??''].join(':');}
export function partBox(p){
  const b=(ax,ay,az,bx,by,bz)=>({lo:{x:ax,y:ay,z:az},hi:{x:bx,y:by,z:bz}});
  if(p.kind==='post')return b(p.x-PAD,p.y,p.z-PAD,p.x+PAD,p.y+H,p.z+PAD);
  if(p.kind==='fire')return b(p.x-.5,p.y,p.z-.5,p.x+.5,p.y+.6,p.z+.5);
  if(p.kind==='oar')return b(p.x-.14,p.y,p.z-.14,p.x+.14,p.y+.95,p.z+.14);
  if(p.kind==='sail')return b(p.x-.12,p.y,p.z-.12,p.x+.12,p.y+3.4,p.z+.12);
  if(p.kind==='anchor')return b(p.x-.25,p.y,p.z-.25,p.x+.25,p.y+.4,p.z+.25);
  if(p.kind==='deck')return b(p.x-1,p.y-B_,p.z-1,p.x+1,p.y+T_,p.z+1);
  if(plate(p)){const w=p.mat==='earth'?.22:p.mat==='rock'?.25:snowy(p)?.17:p.mat==='log'?.16:icy(p)?.12:.08,x=p.ax==='x'?1:w,z=p.ax==='x'?w:1;return b(p.x-x,p.y,p.z-z,p.x+x,p.y+tall(p),p.z+z);}
  return b(Math.min(p.x,p.bx)-.11,Math.min(p.y,p.by)-T_,Math.min(p.z,p.bz)-.11,Math.max(p.x,p.bx)+.11,Math.max(p.y,p.by)+T_,Math.max(p.z,p.bz)+.11);
}
// Луч в коробку: расстояние и грань, в которую он попал
export function rayBox(box,o,d,reach){
  let lo=0,hi=reach,n=null;for(const k of ['x','y','z']){
    if(Math.abs(d[k])<1e-7){if(o[k]<box.lo[k]||o[k]>box.hi[k])return null;continue;}
    const u=(box.lo[k]-o[k])/d[k],v=(box.hi[k]-o[k])/d[k],a=Math.min(u,v);if(a>lo){lo=a;n=k;}hi=Math.min(hi,Math.max(u,v));if(lo>hi)return null;
  }return n?{t:lo,k:n,s:-Math.sign(d[n])}:null;
}
export function rayParts(parts,o,d,reach=REACH){
  let best=null;for(const p of parts){if(Math.abs(p.x-o.x)>reach+3||Math.abs(p.z-o.z)>reach+3)continue;const h=rayBox(partBox(p),o,d,best?best.t:reach);if(h)best={...h,p};}
  if(best)best.at={x:o.x+d.x*best.t,y:o.y+d.y*best.t,z:o.z+d.z*best.t};return best;
}
// Верх бруса и стены выше глаз: чтобы продолжить их вверх, достаточно навести чуть выше торца
function rayTops(parts,o,d,limit){
  let best=null;for(const p of parts){if(p.kind!=='post'&&!plate(p))continue;const b=partBox(p),y=b.hi.y;if(y<o.y-.3)continue;
    const h=rayBox({lo:{x:b.lo.x-.16,y,z:b.lo.z-.16},hi:{x:b.hi.x+.16,y:y+.8,z:b.hi.z+.16}},o,d,best?best.t:limit);if(h)best={t:h.t,p,k:'y',s:1,at:{x:o.x+d.x*h.t,y,z:o.z+d.z*h.t}};
  }return best;
}
const beamPoint=(p,at)=>{const x=Math.abs(p.x-p.bx)>Math.abs(p.z-p.bz),a=x?p.x:p.z,b=x?p.bx:p.bz,m=clamp(Math.round(((x?at.x:at.z)-Math.min(a,b))),0,2)+Math.min(a,b);return x?{x:m,z:p.z,along:'x'}:{x:p.x,z:m,along:'z'};};
const beam=(x,y,z,k,s)=>{const bx=k==='x'?x+2*s:x,bz=k==='z'?z+2*s:z;return bx<x||bz<z?{kind:'beam',x:bx,y,z:bz,bx:x,by:y,bz:z}:{kind:'beam',x,y,z,bx,by:y,bz};};
function planBar(h,o,d){
  const {p,k,s,at}=h;
  if(p.kind==='deck'){
    const x=p.x+near(at.x-p.x),z=p.z+near(at.z-p.z);
    if(k==='y')return s>0?[{kind:'post',x,z,y:p.y+T_},'вверх от пола']:[{kind:'post',x,z,y:p.y-B_-H},'подпорка под пол'];
    return [k==='x'?beam(p.x+s,p.y+.02,z,k,s):beam(x,p.y+.02,p.z+s,k,s),'вбок от пола'];
  }
  if(p.kind==='post'){
    if(k==='y')return [{kind:'post',x:p.x,z:p.z,y:p.y+s*H},s>0?'продолжить вверх':'продолжить вниз'];
    const y=[T_,H/2,H-T_].map(v=>p.y+v).sort((a,b)=>Math.abs(a-at.y)-Math.abs(b-at.y))[0];return [beam(p.x,y,p.z,k,s),'вбок от бруса'];
  }
  if(p.kind==='beam'){
    const q=beamPoint(p,at);if(k==='y')return [{kind:'post',x:q.x,z:q.z,y:s>0?p.y+T_:p.y-T_-H},s>0?'вверх от бруса':'подпорка под брус'];
    if(k===q.along){const x=s>0?Math.max(p.x,p.bx):Math.min(p.x,p.bx),z=s>0?Math.max(p.z,p.bz):Math.min(p.z,p.bz);return [beam(x,p.y,z,k,s),'продолжить брус'];}
    return [beam(q.x,p.y,q.z,k,s),'вбок от бруса'];
  }
  const X=p.ax==='x',u=near(X?at.x-p.x:at.z-p.z);
  if(k==='y')return s>0?[X?{kind:'beam',x:p.x-1,z:p.z,bx:p.x+1,bz:p.z,y:p.y+tall(p)+T_,by:p.y+tall(p)+T_}:{kind:'beam',x:p.x,z:p.z-1,bx:p.x,bz:p.z+1,y:p.y+tall(p)+T_,by:p.y+tall(p)+T_},'поверх стены']:[{kind:'post',x:p.x+(X?u:0),z:p.z+(X?0:u),y:p.y-H},'подпорка под стену'];
  const y=[T_,tall(p)/2,tall(p)-T_].map(v=>p.y+v).sort((a,b)=>Math.abs(a-at.y)-Math.abs(b-at.y))[0];return [beam(p.x+(X?u:0),y,p.z+(X?0:u),k,s),'вбок от стены'];
}
function planDeck(h,parts,o,d){
  const {p,k,s,at}=h,taken=q=>parts.some(a=>clash(a,q));
  if(p.kind==='deck'){let a=k,v=s;if(k==='y'){const x=at.x-p.x,z=at.z-p.z,far=Math.max(Math.abs(x),Math.abs(z))>.4,u=far?x:d.x,w=far?z:d.z;a=Math.abs(u)>Math.abs(w)?'x':'z';v=sign(a==='x'?u:w);}return [{kind:'deck',x:p.x+(a==='x'?2*v:0),z:p.z+(a==='z'?2*v:0),y:p.y},'продолжить пол'];}
  const top=p.kind==='beam'?p.y+T_:p.y+tall(p),y=top+B_;let c;
  if(p.kind==='post')c=[[1,1],[1,-1],[-1,1],[-1,-1]].map(([x,z])=>({kind:'deck',x:p.x+x,z:p.z+z,y,w:x*d.x+z*d.z+3*parts.filter(a=>a!==p&&Math.abs(partBox(a).hi.y-top)<.05&&a.kind==='post'&&Math.abs(a.x-p.x-x)<=1&&Math.abs(a.z-p.z-z)<=1).length}));
  else {const m=p.kind==='beam'?{x:(p.x+p.bx)/2,z:(p.z+p.bz)/2,X:p.z===p.bz}:{x:p.x,z:p.z,X:p.ax==='x'},side=m.X?'z':'x';c=[1,-1].map(v=>({kind:'deck',x:m.x+(m.X?0:v),z:m.z+(m.X?v:0),y,w:k===side?v*s:v*d[side]}));}
  c.sort((a,b)=>b.w-a.w);const q={...(c.find(q=>!taken(q))||c[0])};delete q.w;return [q,p.kind==='beam'?'на брус':p.kind==='post'?'на верх бруса':'на верх стены'];
}
function planPanel(h,d,kind){const r=planPlate(h,d);r[0].kind=kind;return r;}
function planPlate(h,d){
  const {p,k,s,at}=h;
  if(p.kind==='deck'){let a=k,v=s;if(k==='y'){const x=at.x-p.x,z=at.z-p.z;a=Math.abs(x)>Math.abs(z)?'x':'z';v=sign(a==='x'?x:z);}return [{kind:'panel',x:p.x+(a==='x'?v:0),z:p.z+(a==='z'?v:0),y:p.y+T_,ax:a==='x'?'z':'x'},'по краю пола'];}
  if(plate(p)){if(k==='y')return [{...bare(p),y:s>0?p.y+tall(p):p.y-H},s>0?'выше':'ниже'];const X=p.ax==='x',v=X&&k==='x'||!X&&k==='z'?s:sign(X?at.x-p.x:at.z-p.z);return [{kind:'panel',x:p.x+(X?2*v:0),z:p.z+(X?0:2*v),y:p.y,ax:p.ax},'продолжить стену'];}
  if(p.kind==='beam')return [{kind:'panel',x:(p.x+p.bx)/2,z:(p.z+p.bz)/2,y:k==='y'&&s<0?p.y-T_-H:p.y+T_,ax:p.z===p.bz?'x':'z'},k==='y'&&s<0?'под брусом':'на брусе'];
  let a=k,v=s;if(k==='y'){a=Math.abs(d.x)>Math.abs(d.z)?'x':'z';v=sign(d[a]);}return [{kind:'panel',x:p.x+(a==='x'?v:0),z:p.z+(a==='z'?v:0),y:k==='y'?p.y+H:p.y,ax:a},'от бруса'];
}
const bare=p=>({kind:'panel',x:p.x,z:p.z,y:p.y,ax:p.ax});
const mid=p=>p.kind==='beam'?{x:(p.x+p.bx)/2,z:(p.z+p.bz)/2,X:p.z===p.bz}:{x:p.x,z:p.z,X:p.ax==='x'};
function clash(a,b){
  if(a.kind!==b.kind&&!(plate(a)&&plate(b)))return false;const p=mid(a),q=mid(b),x=Math.abs(p.x-q.x),z=Math.abs(p.z-q.z),y=Math.abs(a.y-b.y);
  if(rigged(a))return Math.hypot(x,z)<(a.kind==='sail'?1.5:.5)&&y<1;if(a.kind==='fire')return Math.hypot(x,z)<1.6&&y<2;if(a.kind==='deck')return x<1.9&&z<1.9&&y<.6;if(a.kind==='post')return x<.3&&z<.3&&y<H-.1;
  return p.X===q.X&&(p.X?x:z)<1.9&&(p.X?z:x)<.3&&y<(a.kind==='beam'?.2:tall(a.y<b.y?a:b)-.1);
}
// На чём держится постройка: от земли вверх, а вбок от опоры не дальше SPAN деталей. Возвращает всё, что повисло
export function hanging(parts){
  const box=parts.map(partBox),lev=parts.map((p,i)=>grounded(p,box[i])?0:Infinity),G=.13;
  const touch=(a,b)=>a.lo.x<=b.hi.x+G&&b.lo.x<=a.hi.x+G&&a.lo.y<=b.hi.y+G&&b.lo.y<=a.hi.y+G&&a.lo.z<=b.hi.z+G&&b.lo.z<=a.hi.z+G;
  const link=parts.map((_,i)=>parts.reduce((l,_,j)=>{if(i!==j&&touch(box[i],box[j]))l.push(j);return l;},[]));
  const up=p=>p.kind==='post'||plate(p),Q=lev.map((v,i)=>v?-1:i).filter(i=>i>=0);
  for(let n=0;n<Q.length;n++){const i=Q[n];for(const j of link[i]){const v=lev[i]+(up(parts[j])||up(parts[i])?0:1);if(v<lev[j]&&v<=SPAN){lev[j]=v;Q.push(j);}}}
  return parts.filter((_,i)=>lev[i]===Infinity);
}
// g: земля под деталью по последнему ответу видеокарты. Вкопанное держится, пока его не подмыло
function grounded(p,b){const base=p.base??p.kind!=='beam';return p.g===undefined?base:b.lo.y<=p.g+(base?.9:.3);}
// Что и куда встанет, если нажать сейчас. part есть всегда, когда есть что показать, why объясняет, почему нельзя
// low: низкий борт вместо стены; float: строим на плаву, там опора это само тело
export function plan(kind,hit,parts,o,d,me,low=false){
  const gd=hit?Math.hypot(hit.x-o.x,hit.y-o.y,hit.z-o.z):Infinity,limit=Math.min(REACH,gd);
  const h=rayParts(parts,o,d,limit),top=rayTops(parts,o,d,h?h.t:limit),aim=top||h;let part=null,say='',why='';
  if(kind==='fire'){if(hit){part={kind:'fire',x:Math.round(hit.x*4)/4,z:Math.round(hit.z*4)/4,y:Math.round(hit.y*20)/20,base:true};say='на землю';if(gd>REACH)why='Подойди ближе';}}
  else if(rigged({kind})){if(!h||h.p.kind!=='deck')return {part:null,say:'',why:'Наведи на пол плота или лодки'};const q=v=>Math.round(v*4)/4,k=.75;part={kind,x:h.p.x+clamp(q(h.at.x-h.p.x),-k,k),z:h.p.z+clamp(q(h.at.z-h.p.z),-k,k),y:h.p.y+T_,base:false};if(kind==='oar'){const c=[1,-1].map(s=>({s,w:s*(h.at.x-h.p.x)-(parts.some(q=>q.kind==='deck'&&Math.abs(q.x-h.p.x-2*s)<.3&&Math.abs(q.z-h.p.z)<1.5&&Math.abs(q.y-h.p.y)<.4)?5:0)})).sort((a,b)=>b.w-a.w)[0].s;part.x=h.p.x+.75*c;part.side=c;}say=kind==='oar'?'берись за него и греби':kind==='sail'?'тянет по ветру':'держит на месте';}
  else if(aim){[part,say]=kind==='bar'?planBar(aim,o,d):kind==='deck'?planDeck(aim,parts,o,d):planPanel(aim,d,kind);part={...part,base:false};}
  else if(hit){
    const n=(a,b)=>Math.hypot(a.x-hit.x,a.z-hit.z)-Math.hypot(b.x-hit.x,b.z-hit.z),by=kind==='deck'?parts.filter(p=>p.kind==='deck'&&Math.hypot(p.x-hit.x,p.z-hit.z)<7).sort(n)[0]:null,y=Math.round(hit.y*4)/4;
    const odd=(v,q)=>q===undefined?Math.round(v):Math.round((v-q)/2)*2+q;
    if(kind==='bar')part={kind:'post',x:Math.round(hit.x),z:Math.round(hit.z),y,base:true};
    else if(kind==='deck'){part={kind:'deck',x:odd(hit.x,by?.x),z:odd(hit.z,by?.z),y:y+.25,base:true};if(by&&Math.abs(by.y-part.y)<.7&&Math.hypot(by.x-part.x,by.z-part.z)<2.9)part.y=by.y;}
    else part={kind,x:Math.round(hit.x),z:Math.round(hit.z),y,ax:Math.abs(d.x)>Math.abs(d.z)?'z':'x',base:true};
    say='на землю';if(gd>REACH)why='Подойди ближе';else if(hit.y<-2)why='Здесь слишком глубоко';
  }
  if(part&&low&&part.kind==='panel'){part.low=1;if(aim&&aim.k==='y'&&aim.s<0)part.y+=H-LOW;}
  if(!part)return {part:null,say:'',why:'Наведи на землю, пол или брус'};
  if(!why){
    const b=partBox(part),y=me?me.y:0;
    if(Math.max(Math.abs(part.x),Math.abs(part.z))>WORLD*.48)why='Здесь край мира';
    else if(parts.some(p=>clash(p,part)))why='Место занято, наведи на другой край';
    else if(me&&part.kind!=='deck'&&part.kind!=='oar'&&part.kind!=='anchor'&&me.x>b.lo.x-.28&&me.x<b.hi.x+.28&&me.z>b.lo.z-.28&&me.z<b.hi.z+.28&&y<b.hi.y-.05&&y+1.7>b.lo.y)why='Отойди на шаг: деталь встанет прямо на тебя';
    else if(parts.length>=MAX_PARTS)why=`Больше ${MAX_PARTS} деталей не поместится`;
    else if(!part.base&&hanging([...parts,part]).includes(part))why='Слишком далеко от опоры, поставь подпорку';
  }
  return {part,say,why};
}
export function floorAt(parts,me,ground){
  let y=ground;for(const p of parts)if(p.kind==='deck'&&Math.abs(p.x-me.x)<=1&&Math.abs(p.z-me.z)<=1&&p.y+T_<=Math.max(me.y,ground)+.6)y=Math.max(y,p.y+T_);return y;
}
// Открытая дверь пропускает в проём шириной метр, остаются два косяка
export function solids(p){
  const b=partBox(p);if(p.kind!=='door'||!p.open)return [b];const k=p.ax==='x'?'x':'z';
  return [[b.lo[k],p[k]-.5],[p[k]+.5,b.hi[k]]].map(([u,v])=>({lo:{...b.lo,[k]:u},hi:{...b.hi,[k]:v}}));
}
export function collideParts(parts,from,p,R=.27,tall=1.62,onContact){
  for(const part of parts){if(part.kind==='deck'||part.kind==='anchor'||part.kind==='oar'||Math.abs(part.x-p.x)>3||Math.abs(part.z-p.z)>3)continue;for(const b of solids(part)){if(p.y>=b.hi.y-.05||p.y+tall<=b.lo.y)continue;
    const r=part.kind==='door'&&part.open?Math.min(R,.24):R,loX=b.lo.x-r,hiX=b.hi.x+r,loZ=b.lo.z-r,hiZ=b.hi.z+r;
    if(p.x<loX||p.x>hiX||p.z<loZ||p.z>hiZ)continue;
    onContact?.(part);
    if(from.x<=loX)p.x=loX;else if(from.x>=hiX)p.x=hiX;else if(from.z<=loZ)p.z=loZ;else if(from.z>=hiZ)p.z=hiZ;
    else {const e=[p.x-loX,hiX-p.x,p.z-loZ,hiZ-p.z],i=e.indexOf(Math.min(...e));if(i===0)p.x=loX;else if(i===1)p.x=hiX;else if(i===2)p.z=loZ;else p.z=hiZ;}
  }}
}
/* ---------- вода против постройки ---------- */
// Скорость течения, м/с, которую деталь выдерживает целиком в воде. Стена ловит весь напор, брус почти нет
const HOLD={panel:2.6,door:2.4,deck:3.2,beam:4.4,post:5.2,dam:5};
const hash=p=>{const v=Math.sin(p.x*12.9+p.z*78.2+(p.y||0)*37.7)*43758.5;return v-Math.floor(v);};
// s: {g земля, d глубина, vx, vz}. Возвращает true, когда деталь сломана
export function wear(p,s,dt,box=partBox(p)){
  if(p.kind==='fire')return s.d>.22; // вода гасит и размывает
  const wet=clamp((s.g+s.d-box.lo.y)/(box.hi.y-box.lo.y),0,1),press=p.press>0&&!p.open?1.75*Math.sqrt(p.press):0; // press: на сколько метров вода снаружи выше, чем в доме
  const v=Math.max(press,s.d<.15?0:Math.hypot(s.vx,s.vz)*Math.sqrt(wet)*(p.open?.6:1)),over=v/(HOLD[p.kind]*(p.mat==='rock'?3.3:p.mat==='log'?2.1:snowy(p)?.55:icy(p)?1.35:1)*(.85+.3*hash(p)))-1;
  if(snowy(p)&&s.d>.12)p.soft=(p.soft||0)+dt*wet/40; // в воде снег расходится
  if(p.soft>=1)return true;
  p.hurt=Math.max(0,(p.hurt||0)+(over>0?over*1.2:-.03)*dt);return p.hurt>1;
}
// Обломок: падает, плывёт, и его можно подобрать
export function debris(p,id,s){
  const m=mid(p),b=partBox(p),flat=p.kind==='deck'||plate(p);
  return {id,state:'log',flat,x:m.x,y:(b.lo.y+b.hi.y)/2,z:m.z,yaw:p.kind==='post'?hash(p)*6.28:m.X?0:Math.PI/2,pitch:0,radius:flat?.16:.15,length:2,wood:partCost(p),vx:(s?.vx||0)*.6,vy:0,vz:(s?.vz||0)*.6};
}
