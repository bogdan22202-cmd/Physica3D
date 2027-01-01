// Гидротехнические сооружения. Координаты хранятся в метрах, а не в клетках:
// при смене точности воды стенки и насосы заново привязываются к сетке.
import {hangers} from './icicles.js';
import * as T from '../lib/three.min.js';
import { WORLD } from './island.js';
import { FIRE_GLSL } from './camp.js';
import { pieceAt, broken } from './dike.js';
import { tall } from './build.js';

export const MAX_HYDRO = 48;
export const copyHydro = (items = []) => items.map(s => ({ ...s, a: { ...s.a }, b: { ...s.b }, ...(s.gone && { gone: s.gone.slice() }), ...(s.hurt && { hurt: { ...s.hurt } }) }));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export function cell(p, N, corner = false) {
  const L = WORLD / N, round = corner ? Math.round : Math.floor;
  return [clamp(round((p.x + WORLD / 2) / L), 1, N - 2), clamp(round((p.z + WORLD / 2) / L), 1, N - 2)];
}
export function wallEdges(s, N) {
  let [x, z] = cell(s.a, N, true); const [ex, ez] = cell(s.b, N, true);
  const dx = Math.abs(ex - x), dz = Math.abs(ez - z), sx = Math.sign(ex - x), sz = Math.sign(ez - z), edges = [];
  let ix = 0, iz = 0;
  // Связный ступенчатый путь по границам клеток (без диагональных дыр).
  while (ix < dx || iz < dz) {
    if (iz >= dz || ix < dx && (ix + .5) * dz <= (iz + .5) * dx) {
      const nx = x + sx; edges.push({ x: Math.min(x, nx), z: z - 1, axis: 1, a: [x,z], b: [nx,z] }); x = nx; ix++;
    } else {
      const nz = z + sz; edges.push({ x: x - 1, z: Math.min(z,nz), axis: 0, a: [x,z], b: [x,nz] }); z = nz; iz++;
    }
  }
  return edges;
}
// То, что уцелело: рухнувшие участки (js/dike.js) воду не держат, не рисуются и не мешают пройти
export function liveEdges(s,N) { const e=wallEdges(s,N); if(!s.gone?.length) return e; const L=WORLD/N, w=v=>v*L-WORLD/2; return e.filter(v=>!broken(s,pieceAt(s,w((v.a[0]+v.b[0])/2),w((v.a[1]+v.b[1])/2)))); }
export function pumpCells(s,N) { const a=cell(s.a,N), b=cell(s.b,N); return {a,b,ai:a[1]*N+a[0],bi:b[1]*N+b[0]}; }
export function makeHydroMaps(items,N) {
  let walls=null, pumps=null; const used=new Set(), active=new Set();
  for (let i=0;i<items.length;i++) {
    const s=items[i];
    if(s.kind==='pump') {
      const {a,ai,bi}=pumpCells(s,N);
      // У двух насосов не может быть общей клетки: один отбор = один выпуск.
      if(ai===bi || used.has(ai)||used.has(bi)) continue;
      used.add(ai);used.add(bi); if(!s.on) continue;
      pumps ||= new Float32Array(N*N*4);
      const q=clamp(s.rate,1,500);
      pumps.set([a[0],a[1],-q,0],ai*4);pumps.set([a[0],a[1],q,0],bi*4);active.add(i);
    } else if(s.kind==='dam'||s.kind==='gate'&&!s.open) {
      const edges=liveEdges(s,N); if(!edges.length)continue;
      walls ||= new Map(); // номер грани -> [гребень, доля грани]
      for(const e of edges){ const k=(e.z*N+e.x)*2+e.axis; walls.set(k,[Math.max(walls.get(k)?.[0]??-1e3,s.crest),1]); }
    }
  }
  return {walls,pumps,active};
}
// Ноль оставляет свободный выбор второго конца; иначе второй клик задаёт направление.
export function planHydro(kind,a,b,height,rate,length=0) {
  const d=Math.hypot(b.x-a.x,b.z-a.z);
  if(kind!=='pump'&&length>0&&d>0){
    b={x:a.x+(b.x-a.x)*length/d,z:a.z+(b.z-a.z)*length/d,y:a.y};
  }
  return {kind,a,b,crest:Math.max(a.y,b.y)+height,rate,open:false,on:true};
}
export function validHydro(items,s,N) {
  if(items.length>=MAX_HYDRO) return 'Лимит сооружений: '+MAX_HYDRO;
  const length=Math.hypot(s.a.x-s.b.x,s.a.z-s.b.z);
  if([s.a,s.b].some(p=>Math.abs(p.x)>WORLD/2-WORLD/N||Math.abs(p.z)>WORLD/2-WORLD/N))return 'Конец сооружения вне карты';
  if(length>500) return 'Выбери точки не дальше 500 м друг от друга';
  if(s.kind==='pump') {
    const {ai,bi}=pumpCells(s,N); if(ai===bi) return 'Разнеси водозабор и выпуск хотя бы на одну клетку';
    for(const p of items.filter(p=>p.kind==='pump')){const v=pumpCells(p,N);if([v.ai,v.bi].some(k=>k===ai||k===bi))return 'Здесь уже есть водозабор или выпуск насоса';}
  } else {
    if (length>250.001) return 'Длина стены не более 250 м';
    const e=wallEdges(s,N); if(!e.length) return 'Выбери точки хотя бы через одну клетку';
    const keys=new Set(e.map(v=>((v.z*N+v.x)*2+v.axis)));
    for(const p of items.filter(p=>p.kind!=='pump'))if(wallEdges(p,N).some(v=>keys.has((v.z*N+v.x)*2+v.axis)))return 'Стены не должны накладываться друг на друга';
  }
  return '';
}

// Все сооружения – одна геометрия, не отдельная сцена из сотен объектов.
export const wallWidth=(s,L)=>s.hand ? .55 : s.kind==='gate'?Math.max(.8,L*.22):Math.max(1.5,L*.40);
// Дверь: два косяка из досок, перекладина и створка на петлях; открытая створка стоит поперёк
function doorShape(p,box,col,trim){
  const X=p.ax==='x',at=(u,v,y0,y1,w,c,n0=0,n1=n0)=>X?box(p.x+u,p.z+n0,p.x+v,p.z+n1,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,2):box(p.x+n0,p.z+u,p.x+n1,p.z+v,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,2);
  for(const s of [-1,1])for(let i=0;i<7;i++)at(s<0?-1:.5,s<0?-.5:1,i*.314,i*.314+.30,.1+.02*(i%2),i%2?trim:col);
  at(-.6,.6,2.02,2.2,.17,trim);at(-.58,-.48,0,2.1,.17,trim);at(.48,.58,0,2.1,.17,trim);
  const leaf=trim.map(v=>v*.72);
  if(p.open)for(let i=0;i<4;i++)at(-.47,-.47,.03,2.0-.01*(i%2),.06,i%2?leaf:col.map(v=>v*.8),.05+i*.24,.05+i*.24+.225);
  else {for(let i=0;i<4;i++)at(-.47+i*.235,-.47+i*.235+.225,.03,2.0-.01*(i%2),.06,i%2?leaf:col.map(v=>v*.8));at(-.45,.45,.35,.47,.10,trim);at(-.45,.45,1.5,1.62,.10,trim);at(.30,.36,.98,1.1,.18,[.08,.08,.085]);}
}
const SNOW=[1.42,1.49,1.58];
// Стена и крыша из снежных кирпичей: ряды вразбежку, каждый чуть своей толщины. soft: сколько уже растаяло
function snowBlocks(p,box,tint,out=()=>1){
  const X=p.ax==='x',s=p.soft||0,r=n=>{const v=Math.sin(n*12.99+p.x*7.1+p.z*3.7)*4375.5;return v-Math.floor(v);};
  if(p.kind==='deck'){
    const E=out(1,0),W_=-out(-1,0),z0=-out(0,-1),z1=out(0,1),q=(z1-z0)/3;
    for(let i=0;i<3;i++)for(let j=0;j<4;j++){const o=i%2?.25:0,a=j?-1+j*.5-o:W_,b=j===3?E:-.5+j*.5-o,z=p.z+z0+(i+.5)*q,k=.92+.08*r(i*9+j),t=.27-.12*s+.05*r(i+j*5);if(b-a>.04)box(p.x+a+.012,z,p.x+b-.012,z,p.y-.08,p.y-.08+t,q-.025,tint(SNOW.map(v=>v*k)),p.y-.08,p.y-.08+t,3);}
    box(p.x-.99,p.z,p.x+.99,p.z,p.y-.06,p.y+.12-.08*s,1.97,tint([.80,.96,1.16]),p.y-.06,p.y+.12-.08*s,3);return;
  }
  const at=(u,v,y0,y1,w,c)=>X?box(p.x+u,p.z,p.x+v,p.z,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,3):box(p.x,p.z+u,p.x,p.z+v,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,3);
  at(-1,1,-.25,2.18,.27*(1-.6*s),tint([.76,.92,1.14]));
  for(let i=0;i<5;i++)for(let j=0;j<4;j++){
    const o=i%2?.333:0,a=Math.max(-1,-1+j*.667-o),b=Math.min(1,-1+(j+1)*.667-o);if(b-a<.05)continue;
    const k=.90+.10*r(i*7+j),w=(.33+.05*r(i*3+j*11))*(1-.6*s),q=.014;at(a+q,b-q,i*.44+q-(i?0:.25),i*.44+.44-q,w,tint(SNOW.map(v=>v*k)));
  }
}
export function hydroMesh(items,N,pending,uniforms,guide=false,parts=[],look={ice:0,snow:0}) {
  const P=[],C=[],Wood=[],L=WORLD/N, toWorld=v=>v*L-WORLD/2;
  const box=(ax,az,bx,bz,bottom,top,width,color,by=bottom,ty=top,wood=0)=>{
    const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz)||1,wx=-dz/len*width/2,wz=dx/len*width/2;
    const a=[ax+wx,bottom,az+wz],b=[bx+wx,by,bz+wz],c=[bx-wx,by,bz-wz],d=[ax-wx,bottom,az-wz];
    const e=[a[0],top,a[2]],f=[b[0],ty,b[2]],g=[c[0],ty,c[2]],h=[d[0],top,d[2]];
    const face=(a,b,c,d,k)=>{ P.push(...a,...b,...c,...a,...c,...d);for(let i=0;i<6;i++){C.push(...color.map(x=>x*k));Wood.push(wood);}};
    face(a,b,f,e,.78);face(c,d,h,g,.64);face(d,a,e,h,.7);face(b,c,g,f,.85);face(e,f,g,h,1);face(a,d,c,b,.5);
  };
  const marker=(x,y,z,col)=>box(x-1.6,z,x+1.6,z,y-.3,y+3.8,3.2,col);
  for (const s of items) {
    if(s.kind==='pump') {
      const {a,b}=pumpCells(s,N), ax=toWorld(a[0]+.5),az=toWorld(a[1]+.5),bx=toWorld(b[0]+.5),bz=toWorld(b[1]+.5);
      const color=s.on?[.12,.40,.48]:[.25,.26,.27], ay=s.a.y+2,by=s.b.y+2;
      box(ax,az,bx,bz,ay-.35,ay+.35,Math.max(.8,L*.12),color,by-.35,by+.35);
      marker(ax,s.a.y,az,[.08,.55,.72]);marker(bx,s.b.y,bz,[.78,.32,.05]); continue;
    }
    const e=liveEdges(s,N), rock=s.mat==='stone',logs=s.mat==='log', gate=s.kind==='gate',open=gate&&s.open;
    const col=guide?[.86,.59,.19]:rock?[.30,.285,.265]:logs?[.30,.175,.085]:gate?[.48,.255,.105]:[.37,.18,.065],post=guide?[.63,.4,.08]:rock?[.26,.25,.235]:logs?[.22,.125,.06]:[.24,.105,.036],cap=guide?[.97,.75,.28]:rock?[.37,.355,.33]:logs?[.36,.215,.105]:[.52,.30,.13],kw=guide?0:rock?5:logs?6:1,kt=guide?0:rock?5:logs?6:2;
    const width=wallWidth(s,L)*(rock?1.35:1);
    // Горизонтальные доски и вертикальные стойки, повторяющие физические грани.
    const bottom=open?s.crest-.9:-70,beam=.28;
    for(const v of e){
      const ax=toWorld(v.a[0]),az=toWorld(v.a[1]),bx=toWorld(v.b[0]),bz=toWorld(v.b[1]);
      box(ax,az,bx,bz,bottom,s.crest-beam,width,col,bottom,s.crest-beam,guide?1:kw);
      box(ax,az,bx,bz,s.crest-beam,s.crest,width*1.15,cap,s.crest-beam,s.crest,guide?2:kt);
    }
    if(e.length) {
      const corners=[e[0].a,...e.map(v=>v.b)];if(s.gone?.length)for(const v of e)if(!corners.some(c=>c[0]===v.a[0]&&c[1]===v.a[1]))corners.push(v.a);
      const stride=gate?Math.max(1,corners.length-1):Math.max(1,Math.round(4/L));
      for(let i=0;i<corners.length;i++)if(!rock&&(i%stride===0||i===corners.length-1)){
        const x=toWorld(corners[i][0]),z=toWorld(corners[i][1]),r=width*.64;
        box(x-r,z,x+r,z,-70,s.crest+.4,2*r,post,-70,s.crest+.4,2);
        if(gate)box(x-r*1.1,z,x+r*1.1,z,s.crest+.4,s.crest+1.1,2.2*r,cap,s.crest+.4,s.crest+1.1,2);
      }
    }
  }
  const timber=guide?[.91,.64,.23]:[.42,.24,.105],trim=guide?[.97,.76,.35]:[.52,.31,.14];
  const Mix=parts.length&&guide?(parts[0].bad?[.95,.16,.08]:[.35,.85,.25]):null,tint=c=>Mix?c.map((v,i)=>v*.35+Mix[i]*.65):c; // зелёное можно ставить, красное нельзя
  const beamCol=tint(timber),trimCol=tint(trim);
  // Сосульки висят по краю крыш и под брусьями, где под ними пусто
  const decks=parts.filter(p=>p.kind==='deck'),over=p=>decks.some(q=>q!==p&&q.y>p.y+1.2&&Math.abs(q.x-p.x)<1.9&&Math.abs(q.z-p.z)<1.9);
  const icicles=p=>{
    for(const {x:X,y,z:Z,len,w,nx} of hangers(p,decks,look.ice)){
      const at=[0,1,2,3,4].map(k=>[X+w*Math.cos(k*1.571),y,Z+w*Math.sin(k*1.571)]);
      for(let k=0;k<4;k++){P.push(...at[k],...at[k+1],X+.004*nx,y-len,Z);for(let j=0;j<3;j++){C.push(.62,.80,.92);Wood.push(4);}}
    }
  };
  for(const p of parts){
    if(p.mat==='ice'&&!guide)continue; // рисует ice-build.js после воды
    if(p.mat==='snow'){snowBlocks(p,box,tint,(x,z)=>decks.some(q=>q!==p&&Math.abs(q.y-p.y)<.4&&Math.abs(q.x-p.x-2*x)<.3&&Math.abs(q.z-p.z-2*z)<.3)?1:1.2);if(!guide)icicles(p);continue;}
    if(p.kind==='deck'&&!guide&&look.snow>.05&&!over(p)){const k=look.snow*(1-(p.slid||0)),h=k>.05?.05+.13*k:0;if(h)for(let i=0;i<4;i++){const u=.10*((i*7+p.x)%3)/3,z=p.z-.83+i*.553;box(p.x-1.10+u*.3,z,p.x+1.10-u*.3,z,p.y+.11,p.y+.12+h-u*.4,.555,SNOW,p.y+.11,p.y+.12+h-u*.3,3);}}
    if(!guide)icicles(p);
    if(p.kind==='door'){doorShape(p,box,beamCol,trimCol);continue;}
    if(p.kind==='post'){box(p.x-.14,p.z,p.x+.14,p.z,p.y,p.y+2.2,.28,beamCol,p.y,p.y+2.2,2);box(p.x-.16,p.z,p.x+.16,p.z,p.y+2.12,p.y+2.2,.32,trimCol,p.y+2.12,p.y+2.2,2);}
    else if(p.kind==='beam')box(p.x,p.z,p.bx,p.bz,p.y-.12,p.y+.12,.22,beamCol,p.by-.12,p.by+.12,2);
    else if(p.kind==='deck')for(let i=0;i<6;i++){const z=p.z-1+(i+.5)/3;box(p.x-1,z,p.x+1,z,p.y-.08,p.y+.12,.315,i%2?trimCol:beamCol,p.y-.08,p.y+.12,2);}
    else if(p.kind==='panel'&&p.mat==='log'){const X=p.ax==='x';for(let i=0;i<7;i++){const u=-1+(i+.5)*2/7,h=2.12+.11*((i*5+p.x)%3)/2,r=.142,c=i%2?trimCol:beamCol;const x=p.x+(X?u:0),z=p.z+(X?0:u);
      box(x-r,z,x+r,z,p.y-.3,p.y+h,r*1.25,c.map(v=>v*.74),p.y-.3,p.y+h,2);box(x-r*.62,z,x+r*.62,z,p.y-.3,p.y+h+.03,r*2.05,c.map(v=>v*.82),p.y-.3,p.y+h+.03,2);}
      for(const y of [.55,1.6])X?box(p.x-1,p.z-.17,p.x+1,p.z-.17,p.y+y-.06,p.y+y+.06,.1,trimCol,p.y+y-.06,p.y+y+.06,2):box(p.x-.17,p.z-1,p.x-.17,p.z+1,p.y+y-.06,p.y+y+.06,.1,trimCol,p.y+y-.06,p.y+y+.06,2);}
    else if(p.kind==='panel'&&(p.mat==='rock'||p.mat==='earth')){const X=p.ax==='x',c=tint(p.mat==='earth'?[.34,.16,.065]:[.31,.295,.27]),r=n=>{const v=Math.sin(n*12.99+p.x*7.1+p.z*3.7)*4375.5;return v-Math.floor(v);},at=(u,v,y0,y1,w,k)=>X?box(p.x+u,p.z,p.x+v,p.z,p.y+y0,p.y+y1,w,k,p.y+y0,p.y+y1,5):box(p.x,p.z+u,p.x,p.z+v,p.y+y0,p.y+y1,w,k,p.y+y0,p.y+y1,5);
      at(-1,1,-.35,2.12,.40,c.map(v=>v*.55));for(let i=0;i<5;i++){let a=-1;for(let j=0;a<.99;j++){let b=Math.min(1,a+.38+.34*r(i*7+j));if(1-b<.2)b=1;const k=.78+.42*r(i*11+j*3);at(a+.016,b-.016,i*.44+.014-(i?0:.35),i*.44+.43-.03*r(i+j),.44+.12*r(i*5+j*7),c.map((v,q)=>v*k*(1+(q-1)*-.08*r(j+i*2))));a=b;}}}
    else if(p.kind==='panel'){const X=p.ax==='x',at=(u,v,y0,y1,w,c)=>X?box(p.x+u,p.z,p.x+v,p.z,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,2):box(p.x,p.z+u,p.x,p.z+v,p.y+y0,p.y+y1,w,c,p.y+y0,p.y+y1,2);
      const top=tall(p);for(let i=0;i<(p.low?3:7);i++)at(-1,1,i*.314,i*.314+.30,.1+.02*(i%2),i%2?trimCol:beamCol);at(-.94,-.82,p.low?-.2:0,top,.17,trimCol);at(.82,.94,p.low?-.2:0,top,.17,trimCol);if(p.low)at(-1.04,1.04,top-.04,top+.05,.2,trimCol);}
    else if(p.kind==='oar'){const s=p.side||1;box(p.x-.05,p.z,p.x+.05,p.z,p.y,p.y+1.06,.1,trimCol,p.y,p.y+1.06,2);box(p.x-s*.85,p.z,p.x+s*1.5,p.z,p.y+1.62,p.y+1.70,.08,beamCol,p.y+.02,p.y+.10,2);box(p.x+s*1.35,p.z,p.x+s*2.0,p.z,p.y+.0,p.y+.30,.05,trimCol,p.y-.48,p.y-.18,2);}
    else if(p.kind==='anchor'){box(p.x-.25,p.z,p.x+.25,p.z,p.y,p.y+.26,.42,tint([.27,.26,.245]),p.y,p.y+.26,5);box(p.x-.05,p.z,p.x+.05,p.z,p.y+.26,p.y+.6,.1,trimCol,p.y+.26,p.y+.6,2);box(p.x-.24,p.z,p.x+.24,p.z,p.y+.5,p.y+.6,.09,beamCol,p.y+.5,p.y+.6,2);}
    else if(p.kind==='sail'){box(p.x-.07,p.z,p.x+.07,p.z,p.y,p.y+3.5,.14,beamCol,p.y,p.y+3.5,2);box(p.x-1.3,p.z-.1,p.x+1.3,p.z-.1,p.y+3.2,p.y+3.3,.1,trimCol,p.y+3.2,p.y+3.3,2);const cloth=guide?trimCol:[.74,.69,.57];if(p.down)box(p.x-1.2,p.z-.12,p.x+1.2,p.z-.12,p.y+2.96,p.y+3.2,.2,cloth,p.y+2.96,p.y+3.2,0);else for(let i=0;i<8;i++){const y=p.y+.75+i*.306,b=z=>.12+.42*Math.sin(Math.PI*(z+.5)/8.6);box(p.x-1.2,p.z-b(i),p.x+1.2,p.z-b(i),y,y+.31,.03+Math.abs(b(i+1)-b(i))*.9,cloth.map(v=>v*(i%3===1?.93:1)),y,y+.31,0);}}
  }
  // Костёр как деталь виден здесь только в подсказке, горящий рисует camp.js
  if(guide)for(const p of parts)if(p.kind==='fire')for(let i=0;i<5;i++){const a=i*1.257,x=Math.cos(a)*.42,z=Math.sin(a)*.42;box(p.x+x,p.z+z,p.x,p.z,p.y,p.y+.14,.12,beamCol,p.y+.6,p.y+.74,2);}
  if(pending)marker(pending.x,pending.y,pending.z,[.95,.60,.10]);
  if(!P.length)return null;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3));g.setAttribute('aColor',new T.BufferAttribute(new Float32Array(C),3));g.setAttribute('aWood',new T.BufferAttribute(new Float32Array(Wood),1));
  const m=new T.RawShaderMaterial({glslVersion:T.GLSL3,side:T.DoubleSide,uniforms,
    vertexShader:`precision highp float; uniform mat4 modelMatrix,modelViewMatrix,projectionMatrix; in vec3 position,aColor; in float aWood; out vec3 col,vWorld,vAt; out float dist,vWood; void main(){vec4 p=modelViewMatrix*vec4(position,1.);dist=length(p.xyz);col=aColor;vWorld=position;vAt=(modelMatrix*vec4(position,1.)).xyz;vWood=aWood;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`precision highp float; uniform bool uHD; uniform highp sampler2DArray tMat; uniform vec3 uSunC,uAmbT; uniform float uNight,uStorm; ${FIRE_GLSL} in vec3 col,vWorld,vAt; in float dist,vWood; out vec4 o; void main(){float wood=1.; if(vWood>5.5){ float u=vWorld.x+vWorld.z, y=vWorld.y/.62, f=fract(y)-.5; wood=(.45+.75*sqrt(max(0.,1.-3.6*f*f)))*(.88+.14*sin(floor(y)*9.1))*(.93+.07*sin(vWorld.y*41.+sin(u*.7)*3.)); if(dist<80.) wood*=1.-.18*smoothstep(.93,1.,sin(u*.9+floor(y)*4.)); }
    else if(vWood>4.5){ float u=(vWorld.x+vWorld.z)*.95, row=floor(vWorld.y/.82), x=u*.72+row*.47+.18*sin(row*5.3), k=floor(x), f=fract(x), g=fract(vWorld.y/.82), e=min(min(f,1.-f)*1.35,min(g,1.-g)*.82); float h=fract(sin(k*12.9+row*78.2)*4375.5); wood=mix(.42,1.,smoothstep(.02,.02+.05+dist*.0009,e))*(.74+.46*h)*(.94+.06*sin(vWorld.x*23.+vWorld.y*31.)*sin(vWorld.z*27.-vWorld.y*19.)); wood*=.86+.2*smoothstep(-.3,.9,normalize(cross(dFdx(vWorld),dFdy(vWorld))).y); }
    else if(vWood>3.5){ vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld))); wood=.75+.9*pow(1.-abs(n.y),2.)*abs(n.x)+.35*sin(vWorld.y*60.)*abs(n.z)*.3; } else if(vWood>2.5){ vec3 q=vWorld*vec3(9.,13.,9.); wood=.95+.045*sin(q.x+sin(q.y*1.7+q.z))*sin(q.z*1.3+q.y)+.035*sin(vWorld.x*61.+vWorld.y*47.)*sin(vWorld.z*57.-vWorld.y*39.); wood*=.80+.20*smoothstep(-.2,.9,normalize(cross(dFdx(vWorld),dFdy(vWorld))).y+.35); } else if(vWood>.5){float long_=vWorld.x+vWorld.z;float grain=.91+.09*sin(vWorld.y*24.+sin(long_*.3)*2.)+.045*sin(vWorld.y*70.+long_*.5);float line=smoothstep(.035,.14,fract(vWorld.y/.42));float board=.91+.09*sin(floor(vWorld.y/.42)*7.1);wood=vWood<1.5?mix(.7,1.,line)*grain*board:.94+.07*sin(long_*13.+sin(vWorld.y*2.));}
    if(uHD&&vWood>.5){
      vec2 uv=vec2(vWorld.x+.69*vWorld.z,vWorld.y+.21*vWorld.z);
      float layer=vWood>5.5?4.:vWood>4.5?0.:vWood>3.5?11.:vWood>2.5?10.:13.;
      vec4 surface=texture(tMat,vec3(uv*.42,layer));
      wood*=.69+.4*surface.w+.23*surface.z;
    }
    vec3 c=wood*col*(.25+uAmbT*.55+uSunC*.28+fireLit(vAt,normalize(cross(dFdx(vAt),dFdy(vAt))))*.8);c=mix(c,vec3(.15,.26,.30),1.-exp(-dist*.00012));c=mix(c,uAmbT*1.08+uSunC*.05,1.-exp(-max(0.,dist-1.5)*uStorm*.032));o=vec4(c,1.);}`
  });
  const mesh=new T.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=2;return mesh;
}
