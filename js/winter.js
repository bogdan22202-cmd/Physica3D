import {rideUp,supportFloe} from './rafting.js';
import {Bank} from './bank.js';
import {Relief} from './relief.js';
import {timberPoints} from './timber.js';
import {Sheet,strikeIce,rng,inside,measure,triangulate} from './fracture.js';
// Metres, seconds. Keep the surface functions in sync with WINTER_GLSL.
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Высота опоры после продавливания рыхлого слоя. Наст и старый след держат лучше.
export function snowSupport(depth,packed,running,loaded,melt){
  const yieldDepth=depth*(packed?.22:.56)*(1-.32*melt)*(running?1.12:1)*(loaded?1.22:1);
  return depth-Math.min(depth*.8,.92,yieldDepth);
}
export function snow(x,z,y,d,wet=1){
  // Не размазываем глубину соседнего русла по сухому берегу.
  const cover=1+(wet-1)*smooth(.25,1.5,y);
  // Оба ограничения монотонны. При подъёме воды снег только оседает.
  const wash=Math.min(cover,smooth(.006,.112,d));
  // Длинные надувы по ветру и короткие гребни со сдвигом фазы.
  const u=.90*x-.44*z,v=.44*x+.90*z;
  const ridge=.5+.5*Math.sin(.84*v+.93*Math.sin(.47*u)+.41*Math.cos(.83*u+.32*v));
  const field=.5+.5*Math.sin(.23*x+.14*z+.64*Math.cos(.29*z));
  const puff=.5+.5*Math.cos(1.85*v+1.12*Math.sin(1.36*u)+.34*Math.sin(2.8*v));
  return (.14+.37*field+(.27+.68*field)*ridge*ridge+.09*Math.cos(.38*z-.1*x)
    +(.024+.066*(1.-ridge))*(puff-.46)*(.18+.82*field))
    *smooth(0,1,y)*(1-smooth(.10,.52,wash));
}
const dryland=(y,d,wet)=>smooth(0,1,y)*(1-smooth(.10,.52,Math.min(1+(wet-1)*smooth(.25,1.5,y),smooth(.006,.112,d))));
export function ice(x,z,y,d,speed){
  // Дно ниже уровня моря это море: прибой поднимает воду выше 0.4 м, но солёная волна не замерзает.
  if(y<.4 || d<.08)return 0;
  // В мелкой прибрежной полосе лёд держится дольше. На порогах остаётся открытая вода.
  const edge=.105*Math.sin(1.6*x+.82*z+.74*Math.sin(2.65*z))+.054*Math.sin(3.1*z-4.2*x);
  const shelf=(1-smooth(.25,.94,d+edge*smooth(.12,.36,d)))*(1-smooth(3.05,4.25,speed));
  const flow=speed*(1-.52*shelf);
  const h=Math.min(d,.17+.065*Math.sin(.3*x)+.046*Math.cos(.42*z)+.034*(1-smooth(.08,.5,d)))*(1-smooth(.65,3,flow))*smooth(.05,.6,y-d);
  return h<.025?0:h;
}
export const WINTER_GLSL=`
uniform float uWinter,uFreeze;
uniform vec2 uPile; // во сколько раз снега больше обычного и сколько метров стаяло
uniform vec2 uGust; // путь позёмки в метрах и её сила
uniform vec4 uFlex;
float bow(vec2 p){
  vec2 d=p-uFlex.xy;
  return uFlex.z*exp(-dot(d,d)*.53);
}
float snowDepth(vec2 p,float y,float d,float wet){
  float cover=mix(1.,wet,smoothstep(.25,1.5,y));
  float wash=min(cover,smoothstep(.006,.112,d));
  vec2 w=mat2(.90,.44,-.44,.90)*p;
  float ridge=.5+.5*sin(.84*w.y+.93*sin(.47*w.x)+.41*cos(.83*w.x+.32*w.y));
  float field=.5+.5*sin(.23*p.x+.14*p.y+.64*cos(.29*p.y));
  float puff=.5+.5*cos(1.85*w.y+1.12*sin(1.36*w.x)+.34*sin(2.8*w.y));
  return (.14+.37*field+(.27+.68*field)*ridge*ridge+.09*cos(.38*p.y-.1*p.x)
    +(.024+.066*(1.-ridge))*(puff-.46)*(.18+.82*field))
    *smoothstep(0.,1.,y)*(1.-smoothstep(.10,.52,wash));
}
// Где снег вообще может лежать: на море и в воде его нет. То же считает dryland в JS.
float snowDry(float y,float d,float wet){
  float wash=min(mix(1.,wet,smoothstep(.25,1.5,y)),smoothstep(.006,.112,d));
  return smoothstep(0.,1.,y)*(1.-smoothstep(.10,.52,wash));
}
float iceDepth(vec2 p,float y,float d,float speed){
  if(y<.4||d<.08)return 0.;
  float edge=.105*sin(1.6*p.x+.82*p.y+.74*sin(2.65*p.y))+.054*sin(3.1*p.y-4.2*p.x);
  float shelf=(1.-smoothstep(.25,.94,d+edge*smoothstep(.12,.36,d)))*(1.-smoothstep(3.05,4.25,speed));
  float flow=speed*(1.-.52*shelf);
  float h=min(d,.17+.065*sin(.3*p.x)+.046*cos(.42*p.y)+.034*(1.-smoothstep(.08,.5,d)))*(1.-smoothstep(.65,3.,flow))*smoothstep(.05,.6,y-d);
  return h<.025?0.:h;
}
float layerIce(vec2 p,float y,float d,float speed,float cold){
  // Краткий порыв течения не уничтожает зрелую плиту за кадр.
  float h=iceDepth(p,y,d,speed*(1.-.72*smoothstep(.32,.85,d)*smoothstep(.25,.90,cold)))*cold;
  return h<.025?0.:min(d,h);
}
// Ненесущий припай на мелководье. Та же поверхность и те же координаты
// рисунка, что и у соседней плиты. Опора для игрока остаётся в iceAt.
float visibleIce(vec2 p,float y,float d,float speed,float cold){
  float h=layerIce(p,y,d,speed,cold);
  if(h>0.||d>=.08||d<.001||y-d<.4)return h;
  float shore=layerIce(p,y,.08,speed,cold);
  return min(shore,max(.025,d));
}
`;
export function mudUnderfoot(a,blocked,depth,height){
  const layer=blocked||depth>=.35||height>.18?0:a[37];
  const drag=clamp(layer/.14,0,1)*(.38-.18*clamp(a[38],-1,1));
  return {layer,drag,sink:Math.min(.16,layer*(.42+drag))};
}
export function material(a,wood){
  if(wood)return 'wood';
  if(a[1]>.035)return 'splash';
  if(a[37]>=.01)return a[38]>.5?'sand':'splash';
  if(a[35]<.12)return 'rock';
  if(a[36]>.3)return 'grass';
  if(a[34]>.34)return 'gravel';
  return a[33]>.4?'sand':'earth';
}
export const MAX_CHIPS=140,MAX_FLOES=110,PILE=.45;
// Доля толщины плиты: с CRUST корка не пускает в воду, с GRIP держит льдины на месте.
const CRUST=.34,GRIP=.22;
// Масса снега входит в осадку и инерцию. Сверх предела плавучести
// нижний слой намокает и уходит в воду.
export function snowLoad(p,depth){
  p.powder=clamp(depth,0,.36*p.h);
  p.mass=p.area*(ICE*p.h+185*p.powder);
  if(p.still>0)p.still=0;
}
const ICE=917,WATER=1000,RAYS=8,RINGS=5;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Обычный размер куска: толстый лёд ломается крупнее (длина изгиба растёт как h в степени 3/4).
export const pieceSize=h=>clamp(2.3*(h/.11)**.75,.9,4.2);
// Сила удара тела о пластину на воде и прочность льда. len: длина касания, она размазывает нагрузку.
export function hitPower(mass,v,h,len=0,r=.12){
  const D=5e9*h**3/(12*(1-.09)),k=8*Math.sqrt(WATER*9.81*D),ell=(D/(WATER*9.81))**.25;
  const force=v*Math.sqrt(k*mass)+mass*9.81,strength=1.25e6*h*h*(1+.9*r/Math.sqrt(h))*(1+1.1*len/ell);
  return force/strength;
}
export class Winter {
  constructor(data,seed=Math.floor(Math.random()*4294967296)){
    this.bank=new Bank(data?.bank);this.temp=-7;this.cold=data?.cold??1;
    this.pile=data?.pile??0;this.fall=data?.fall??0;this.melt=data?.melt??0;this.icicle=data?.icicle??.35;
    this.relief=new Relief(data?.relief);this.bare=new Map(); // bare: деревья, с которых снег осыпался
    this.rand=rng(seed);
    this.snowContacts=new WeakMap();
    this.tracks=data?.tracks?.slice(-180)||[];
    this.sheet=Sheet.from(data?.ice?.sheet);
    this.holes=(data?.ice?.holes||[]).map((p,i)=>Object.assign(this.hole(p),{young:data.ice.young?.[i]||0}));
    this.wounds=data?.ice?.wounds?.slice(-64)||[];
    this.pieces=(data?.ice?.floes||[]).map(({g,...state})=>this.floe(Sheet.from(g),state)).filter(Boolean);
    for(const [i,p] of this.pieces.entries()){
      const j=data?.ice?.floes?.[i]?.over;
      if(j>=0&&j!==i&&this.pieces[j])p.over=this.pieces[j];
    }
    this.chips=[];this.queue=[];this.due=[];this.hits=[];this.posts=[];this.rocks=new Map();
    this.clock=0;this.revision=0;this.iceRev=1;this.skinRev=1;
    // Сохранения прежнего льда помнят только круглые проломы: на их месте ломаем заново.
    for(const s of data?.sites||[])if(s.damage>=1){
      this.fracture({x:s.x,z:s.z,y:0,h:.1,vx:0,vz:0,power:1.4,size:1.4,dir:this.rand()*6.28});
      this.clock+=9;this.settle();this.pieces=[];this.chips=[];this.hits=[];
    }
    this.reset();
  }
  // Лето или большая волна убирают весь лёд, потом поле замерзает заново целым.
  thaw(){
    this.cold=0;this.clear();
  }
  clear(){
    if(!this.sheet.edges.size&&!this.sheet.hair.length&&!this.chips.length&&!this.holes.length&&!this.pieces.length&&!this.queue.length&&!this.due.length)return;
    this.sheet=new Sheet();this.holes=[];this.wounds=[];this.pieces=[];this.chips=[];this.queue=[];this.due=[];this.hits=[];this.posts=[];this.swept=null;this.iceRev++;
  }
  reset(){this.flex={x:0,z:0,v:0,depth:0};this.dx=this.dz=this.travel=0;this.side=1;}
  save(){
    const n=v=>+v.toFixed(3);
    return {cold:this.cold,pile:n(this.pile),fall:n(this.fall),melt:n(this.melt),icicle:n(this.icicle),relief:this.relief.save(),bank:this.bank.save(),tracks:this.tracks.map(t=>({...t})),ice:{sheet:this.sheet.data(),holes:this.holes.map(h=>h.poly.map(p=>p.map(n))),young:this.holes.map(h=>n(h.young)),
      wounds:this.wounds.map(w=>({...w})),floes:this.pieces.map(p=>({g:p.g.data(),x:n(p.x),z:n(p.z),y:n(p.y),level:n(p.level),h:n(p.h),yaw:n(p.yaw),
        x0:n(p.x0),z0:n(p.z0),yaw0:n(p.yaw0),vx:n(p.vx),vz:n(p.vz),drift:!!p.drift,powder:n(p.powder||0),over:this.pieces.indexOf(p.over),ramp:p.ramp??1,tx:n(p.tx),tz:n(p.tz),vy:n(p.vy),wx:n(p.wx),wz:n(p.wz),dx:n(p.dx),dz:n(p.dz),spin:n(p.spin)}))}};
  }
  iceAt(x,z,y,d,speed){
    const q=this.holes.length?this.holeAt(x,z):null,age=this.cold*this.bank.sample(x,z,'age'),
      h=ice(x,z,y,d,speed*(1-.72*smooth(.32,.85,d)*smooth(.25,.90,age)))*age*(q&&q.young>=CRUST?q.young:1);
    return h<.025?0:Math.min(d,h);
  }
  // pile: сколько намело метелью поверх обычного снега, 0..1. Тот же множитель стоит в GRID_V.
  get cover(){return [(1+PILE*this.pile)*(1-this.melt),.16*this.melt];}
  snowAt(x,z,y,d,wet=1){
    const base=snow(x,z,y,d,wet),extra=this.relief.at(x,z);
    if(!base&&!extra)return 0;
    const [k,gone]=this.cover;
    return Math.max(0,base*k-gone+extra*dryland(y,d,wet))*(1-this.bank.sample(x,z,'lost'))*(1-this.bank.sample(x,z,'gone'))*(1-smooth(.15,.70,this.washed||0)); // washed: снег здесь смыло цунами
  }
  // Сколько снега осталось на дереве: 1 полная шапка. После осыпания снегопад засыпает его снова.
  laden(id){const b=this.bare.get(id);return b?Math.min(1,b.left+(this.fall-b.fall)/.6):1;}
  // Дерево тряхнули: k какая доля снега упала. Возвращает, сколько упало на самом деле.
  shake(id,x,z,k){
    const was=this.laden(id),drop=was*clamp(k,0,1);
    this.bare.delete(id);this.bare.set(id,{x,z,left:was-drop,fall:this.fall});
    if(this.bare.size>80)this.bare.delete(this.bare.keys().next().value);
    return drop*(1-this.melt);
  }
  // Насколько засыпан след: свежий 0, под новым снегом 1.
  filled(t){return clamp((this.fall-(t.f||0))/(t.kind ? 1.74 : t.run ? 1.5 : 1.02),0,1);}
  // fall: снегопад над человеком 0..1, wind: сила ветра. Снег прибывает минуты, оседает десятки минут, следы заносит и сухой позёмкой.
  snowfall(dt,fall,wind=0){
    if(!(dt>0))return;
    this.snowing=this.temp>0?0:fall;
    for(const p of this.pieces){
      const wet=Math.max(0,p.level-p.y+Math.hypot(p.tx,p.tz)*p.r*.5);
      const gain=this.temp>0?-.0008*this.temp:fall*.00056;
      const depth=clamp(p.powder+dt*(gain-.15*wet),0,.36*p.h);
      if(depth!==p.powder)snowLoad(p,depth);
    }
    if(this.temp>0){this.pile=clamp(this.pile-dt/200,0,1);return;} // в оттепель не наметает
    this.pile=clamp(this.pile+dt*(fall/240-(1-fall)/2400),0,1);this.melt=clamp(this.melt-dt*fall/250,0,1);
    this.fall+=dt*(fall/150+.10*Math.max(0,wind-.9)/150);
    // Полностью засыпанные следы больше не храним.
    if(this.tracks.some(t=>this.filled(t)>=1)){this.tracks=this.tracks.filter(t=>this.filled(t)<1);this.revision++;}
  }
  climate(dt,temp){
    if(!(dt>0))return;
    this.temp=temp;this.bank.base=clamp(this.bank.base+dt*Math.max(0,-temp)/4200,0,1);
    // Квадрат толщины нарастает пропорционально накопленному морозу.
    this.cold=Math.sqrt(clamp(this.cold**2-dt*temp/(temp<0?2600:1200),0,1.45));
    // Снег сходит за несколько минут тепла, а на морозе ложится обратно. Сосульки растут, пока снегу есть откуда течь.
    this.melt=clamp(this.melt+dt*(temp>0?temp/1500:-1/1500),0,1);
    const want=temp>0?this.melt<.75?1:0:.35;this.icicle+=(want-this.icicle)*(1-Math.exp(-dt/(temp>0?45:400)));
    if(temp>0){
      this.meltT=(this.meltT||0)+dt;
      if(this.meltT>2){
        if(this.relief.cells.size)this.relief.settle(Math.exp(-this.meltT*temp/900));
        if(this.melt>.9&&this.tracks.length){this.tracks=[];this.revision++;}
        // Льдины тончают и уходят последними, уже после целого льда
        const n=this.pieces.length,k=Math.exp(-this.meltT*temp/1300);for(const p of this.pieces){p.h*=k;snowLoad(p,p.powder);}
        this.pieces=this.pieces.filter(p=>p.h>.03);if(this.pieces.length!==n)this.iceRev++;this.meltT=0;
      }
      if(!this.cold){if(this.pieces.length)this.cold=.05;else this.thaw();}
    }
    this.bank.wait=Math.min(.8,this.bank.wait+dt);
  }
  shoreline(x,z,raw,dt){
    const n=Math.ceil(dt/.12);
    for(let k=0;k<n;k++)this.bank.step(x,z,raw,dt/n,this,snow);
  }
  detach(p,outline=null){
    const {x,z,b,d,vx,vz,h}=p,g=this.sheet;
    if(this.open(x,z)||g.closest(x,z,1.9)||this.pieces.length>=MAX_FLOES)return false;
    const angle=Math.atan2(vz,vx),c=Math.cos(angle),s=Math.sin(angle),nodes=[];
    // Контур линии отрыва становится и кромкой полыньи, и бортом льдины.
    for(let j=0;!outline&&j<11;j++){
      const a=j*2*Math.PI/11,r=.70+.32*this.rand(),u=r*Math.cos(a)*1.3,v=r*Math.sin(a)*.69;
      const X=x+c*u-s*v,Z=z+s*u+c*v;
      if(this.open(X,Z)||g.closest(X,Z,.48))return false;
      nodes.push([X,Z]);
    }
    if(outline){
      nodes.splice(0,nodes.length,...outline.nodes);
      if(!inside(nodes,x,z))return false;
      for(const [X,Z] of nodes)if(this.open(X,Z)||g.closest(X,Z,.25))return false;
    }
    const verts=nodes.map(([X,Z])=>g.node(X,Z));
    // Длинная полоса ломается поперёк. Обе грани используют одни узлы.
    const cuts=[];
    if(outline&&outline.count>=8){
      const n=outline.count,last=verts[n-1];
      const length=Math.abs((last.x-verts[0].x)*outline.nz-(last.z-verts[0].z)*outline.nx);
      if(length>3.25&&n>=11)cuts.push(2+Math.floor(this.rand()*3),n-5+Math.floor(this.rand()*3));
      else if(length>1.65)cuts.push(Math.floor((.35+.31*this.rand())*n));
    }
    const pressure=Math.hypot(vx,vz);
    const delay=outline ? clamp((1.18+this.rand()*.72)*Math.sqrt(h/.12)*3/Math.max(pressure,.6),.85,3.2) : .275;
    // От точки нагрузки трещина расходится вдоль берега в обе стороны.
    const start=outline?Math.floor(outline.count*(.27+.46*this.rand())):0;
    const region=cuts.length?new Set(verts):null;
    const release=[delay];
    for(const _ of cuts)release.push(release.at(-1)+.24+.17*this.rand());
    verts.forEach((v,i)=>{
      const j=Math.abs(i-start);
      const t=this.clock+delay*(outline?Math.min(j,verts.length-j)*1.55:i)/verts.length;
      // Последняя перемычка каждого участка рвётся со своей задержкой.
      const section=cuts.indexOf(i);
      const end=verts[(i+1)%verts.length],when=section<0?t:this.clock+release[section+1];
      if(outline?.rough&&i<outline.count-1){
        // Зубцы вдоль берега остаются внутри сечения. Излом общий для полыньи и льда.
        const a=verts[verts.length-1-i],b=verts[verts.length-2-i];
        const r=.5+.18*Math.sin(v.x*13+v.z*27);
        const offset=Math.min(.09,.12*Math.hypot(a.x-v.x,a.z-v.z),.12*Math.hypot(b.x-end.x,b.z-end.z));
        const m=g.node(v.x+(end.x-v.x)*r+outline.nx*offset,v.z+(end.z-v.z)*r+outline.nz*offset);
        region?.add(m);g.edge(v,m,{t:when});g.edge(m,end,{t:when+.012});
      }else g.edge(v,end,{t:when});
      if(!outline||i>=outline.count||this.rand()>.47)return;
      let x=v.x,z=v.z;
      const side=this.rand()<.5?-1:1;
      for(let k=0;k<4;k++){
        const u=.045+.06*this.rand(),r=side*(.03+.065*this.rand());
        const X=x+outline.nx*u+outline.nz*r,Z=z+outline.nz*u-outline.nx*r;
        g.hair.push([x,z,X,Z,t+.035*(k+1),.92-.17*k]);
        if(k===1){
          const bx=X+outline.nx*u-outline.nz*r,bz=Z+outline.nz*u+outline.nx*r;
          g.hair.push([X,Z,bx,bz,t+.105,.64],[bx,bz,bx-outline.nz*r,bz+outline.nx*r,t+.14,.35]);
        }
        x=X;z=Z;
      }
    });
    this.iceRev++;
    for(const [j,i] of cuts.entries()){
      // Ломаная пересекает одну полосу сетки по диагонали. Смещение
      // ограничено соседним сечением, чтобы линии не пересеклись.
      const sign=(start<outline.count*.5?1:-1)*(j&&cuts[1]-cuts[0]>2?-1:1);
      const a=verts[i],b=verts[verts.length-1-i];
      const c=verts[i+sign],d=verts[verts.length-1-i-sign];
      let prev=a;
      for(let k=1;k<=5;k++){
        const t=k/5,u=clamp(t+(this.rand()-.5)*.5,.06,.94);
        const v=k===5?d:g.node(
          (1-t)*(a.x+(c.x-a.x)*u)+t*(b.x+(d.x-b.x)*u),
          (1-t)*(a.z+(c.z-a.z)*u)+t*(b.z+(d.z-b.z)*u));
        region.add(v);
        g.edge(prev,v,{t:this.clock+delay*(.47+.055*k)+j*.13});
        prev=v;
      }
    }
    const hit={x,z,y:b+d,h,vx,vz,power:1.1,drift:true,nx:outline?.nx,nz:outline?.nz,region};
    for(const dt of release)this.due.push({t:this.clock+dt+.015,hit});
    return true;
  }
  stamp(x,z,yaw,run=false,depth=0,packed=false,loaded=false){
    // Широкая вмятина остаётся в рельефе. Рисунок подошвы хранится отдельно.
    if(depth>.12 && !packed){
      const drop=Math.min(.22,depth*.18)*(run?1.16:1)*(loaded?1.18:1);
      const a=Math.cos(yaw),b=-Math.sin(yaw);
      const moved=-this.relief.add(x,z,.48,-drop,(u,v,h)=>Math.max(this.relief.at(u,v)-depth*.32,h));
      if(moved>0)for(const side of [-1,1]){
        const u=x+side*a*.47,v=z+side*b*.47;
        this.relief.add(u,v,.39,Math.min(.07,moved*.44));
      }
    }
    this.side*=-1;
    this.record({x:x+.115*this.side*Math.cos(yaw),z:z-.115*this.side*Math.sin(yaw),yaw,run});
  }
  record(t){
    t.f=+this.fall.toFixed(3);
    this.tracks.push(t);
    if(this.tracks.length>180)this.tracks.shift();
    this.revision++;
  }
  // След от контакта хранится отрезком с закруглёнными концами.
  press(x,z,bx,bz,r,kind){
    if(![x,z,bx,bz,r].every(Number.isFinite))return;
    this.record({x,z,bx,bz,r:clamp(r,.065,1.5),kind});
  }
  stoneMark(b,r,touch){
    if(!touch){this.snowContacts.delete(b);return;}
    const a=this.snowContacts.get(b),d=a?Math.hypot(b.x-a.x,b.z-a.z):Infinity;
    if(d<Math.max(.06,.52*r))return;
    this.press(d<2?a.x:b.x,d<2?a.z:b.z,b.x,b.z,r,'stone');
    this.snowContacts.set(b,{x:b.x,z:b.z});
  }
  trunkMark(b,samples){
    if(b.state!=='fallen'&&b.state!=='log'){this.snowContacts.delete(b);return;}
    const last=this.snowContacts.get(b);
    if(last&&Math.hypot(last.x-b.x,last.z-b.z)<Math.max(.08,b.radius*.64)&&Math.abs(last.yaw-b.yaw)<.04)return;
    const p=timberPoints(b),fallen=b.state==='fallen',order=fallen?[0,1,2]:[1,0,2];
    const h=fallen?Math.cos(b.angle):Math.sin(b.pitch||0);
    const ok=order.map((j,i)=>{
      const q=samples[j],d=q.roof?0:this.snowAt(p[j].x,p[j].z,q.g,q.d);
      const y=b.y+(i-(fallen?0:1))*.5*b.length*h-(fallen?0:b.radius);
      return d>.04&&q.d<.06&&y<=q.g+d+.04&&y>=q.g-.35;
    });
    let marked=false;
    for(let i=0;i<2;i++){
      if(!ok[i]||!ok[i+1])continue;
      const a=p[order[i]],c=p[order[i+1]];
      this.press(a.x,a.z,c.x,c.z,b.radius*1.12,'trunk');marked=true;
    }
    if(marked)this.snowContacts.set(b,{x:b.x,z:b.z,yaw:b.yaw});
    else this.snowContacts.delete(b);
  }
  packed(x,z){return this.tracks.some(t=>{
    if(this.filled(t)>.75)return false;
    if(!t.kind)return (x-t.x)**2+(z-t.z)**2<.105;
    const u=t.bx-t.x,v=t.bz-t.z,k=clamp(((x-t.x)*u+(z-t.z)*v)/Math.max(.0001,u*u+v*v),0,1);
    return (x-t.x-k*u)**2+(z-t.z-k*v)**2<t.r*t.r;
  });}
  hole(poly){
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for(const [x,z] of poly){x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);}
    const m=measure(poly);
    return {poly,x0,z0,x1,z1,area:m.area,young:0,faces:triangulate(poly.map(([x,z])=>[x-x0,z-z0]))};
  }
  // Открытая вода на месте отколотого куска (льдина может плавать сверху).
  // Под молодой коркой толще CRUST полынья уже держит: open говорит «нет», а gap помнит, что плита здесь выломана.
  open(x,z){const h=this.holeAt(x,z);return !!h&&h.young<CRUST;}
  gap(x,z){return !!this.holeAt(x,z);}
  holeAt(x,z){for(const h of this.holes)if(x>h.x0&&x<h.x1&&z>h.z0&&z<h.z1&&inside(h.poly,x,z))return h;return null;}
  // Полыньи с общим краем замерзают и вскрываются вместе.
  kin(){
    if(this.kinOf===this.holes&&this.kinN===this.holes.length)return this.pools;
    const at=new Map(),up=this.holes.map((_,i)=>i),root=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i;};
    this.holes.forEach((h,i)=>{for(const [x,z] of h.poly){const k=Math.round(x*500)+','+Math.round(z*500),j=at.get(k);if(j===undefined)at.set(k,i);else up[root(i)]=root(j);}});
    const G=new Map();this.holes.forEach((h,i)=>{const r=root(i);if(!G.has(r))G.set(r,[]);G.get(r).push(h);});
    this.pools=[...G.values()];for(const P of this.pools){const y=Math.min(...P.map(h=>h.young));for(const h of P){h.young=y;h.pool=P;}}
    this.kinOf=this.holes;this.kinN=this.holes.length;return this.pools;
  }
  // Полынья на морозе: сначала иглы и тонкая корка, потом прозрачный лёд, который догоняет старую плиту. Квадрат толщины растёт с накопленным морозом.
  refreeze(dt){
    if(!this.holes.length||!(dt>0))return;
    this.iceT=(this.iceT||0)+dt;if(this.iceT<.5)return;
    const t=this.iceT;this.iceT=0;let shut=null;
    for(const P of this.kin()){
      const h=P[0];if(h.stir>0){for(const q of P)q.stir=Math.max(0,h.stir-t);if(this.temp<0)continue;}
      const y=Math.sqrt(clamp(h.young**2-t*this.temp/(this.temp<0?1500:700),0,1));
      if(y===h.young)continue;
      if(Math.floor(y*90)!==Math.floor(h.young*90))this.skinRev++;
      for(const q of P)q.young=y;
      if(y>=1)(shut||=[]).push(P);
    }
    for(const P of shut||[])this.seal(P);
    if(this.pieces.length)for(const p of this.pieces){const h=this.holeAt(p.x,p.z);p.held=!p.drift&&!!h&&h.young>=GRIP;}
  }
  // Корка доросла до старой плиты: полыньи больше нет, на её месте остаются шрамы и вмёрзшие льдины.
  seal(P){
    const g=this.sheet,mine=(x,z)=>P.some(h=>x>h.x0&&x<h.x1&&z>h.z0&&z<h.z1&&inside(h.poly,x,z)),seen=new Set();
    for(const h of P)for(const e of g.near(h.x0,h.z0,h.x1,h.z1,.1)){
      if(seen.has(e)||!e.l&&!e.r)continue;seen.add(e);
      const dx=e.b.x-e.a.x,dz=e.b.z-e.a.z,l=Math.hypot(dx,dz)||1,x=(e.a.x+e.b.x)/2,z=(e.a.z+e.b.z)/2,o=Math.min(.012,l*.1);
      if(mine(x-dz/l*o,z+dx/l*o)||mine(x+dz/l*o,z-dx/l*o)){g.drop(e);g.hair.push([e.a.x,e.a.z,e.b.x,e.b.z,0,.6]);} // шрам только виден: новый лёд здесь такой же крепкий
    }
    for(const p of this.pieces.filter(p=>!p.drift&&mine(p.x,p.z))){
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw),W=p.shape.map(([x,z])=>[p.x+x*c-z*s,p.z+x*s+z*c]);
      if(p.area>.3&&!p.over)W.forEach((a,i)=>{const b=W[(i+1)%W.length];g.hair.push([...a,...b,0,.38]);});
      this.pieces.splice(this.pieces.indexOf(p),1);
    }
    this.holes=this.holes.filter(h=>!P.includes(h));this.wounds=this.wounds.filter(w=>!mine(w.x,w.z));
    if(!this.holes.length)for(const e of g.edges)if(e.l||e.r){e.l=e.r=false;e.d=Math.min(e.d,.34);}
    g.rev++;this.iceRev++;
  }
  // Кто-то барахтается или черпает: корка ломается, и вода ещё какое-то время не схватывается.
  stir(x,z){const h=this.holeAt(x,z);if(!h)return;this.kin();const had=h.young;for(const q of h.pool){q.young=0;q.stir=12;}if(had>.02)this.skinRev++;}
  // Молодая корка не колется на плиты, а разлетается осколками до самых краёв.
  smash(x,z,y,h,power=1,notify){
    const q=this.holeAt(x,z);if(!q)return false;this.kin();const thin=q.young;
    for(const p of q.pool)for(let i=0,n=Math.min(26,Math.round(6+9*p.area));i<n;i++){
      const u=p.x0+this.rand()*(p.x1-p.x0),v=p.z0+this.rand()*(p.z1-p.z0);if(inside(p.poly,u,v))this.crumble(u,v,y,.012+.05*thin,null,2);
    }
    this.stir(x,z);for(const p of this.pieces)if(this.holeAt(p.x,p.z)?.young===0){p.held=false;p.still=0;this.kick(p,{x,z,power:.5*power});}
    this.hits.push({x,z,age:0,k:.5,r:Math.sqrt(q.area/Math.PI)});if(this.hits.length>4)this.hits.shift();
    notify?.('shatter',{x,z,y});return true;
  }
  // Полоса от камня, который скользит по льду.
  scrape(b,r){
    const a=b.trace,d=a?Math.hypot(b.x-a.x,b.z-a.z):Infinity;
    if(d>2){b.trace={x:b.x,z:b.z};return;}if(d<.3)return;
    const H=this.sheet.hair;H.push([a.x,a.z,b.x,b.z,0,-Math.min(1,.35+r)]);if(H.length>5000)H.splice(0,H.length-5000);
    b.trace={x:b.x,z:b.z};this.iceRev++;
  }
  // Под ногами вода, если под большей частью ступней льда уже нет.
  sunk(x,z,test=(a,b)=>this.open(a,b)){let n=0;for(let i=0;i<8;i++)if(test(x+.2*Math.cos(i*.785+.2),z+.2*Math.sin(i*.785+.2)))n++;return n>=4;}
  local(p,x,z){const dx=x-p.x,dz=z-p.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw);return [dx*c+dz*s,dz*c-dx*s];}
  floeAt(x,z){
    let top=null;
    for(const p of this.pieces)if(Math.hypot(x-p.x,z-p.z)<p.r&&inside(p.shape,...this.local(p,x,z))&&
        (!top||this.top(p,x,z)>this.top(top,x,z)))top=p;
    return top;
  }
  // Сколько килограммов льдина держит на плаву.
  carries(p){return Math.max(0,((WATER-ICE)*p.h-185*(p.powder||0))*p.area);}
  // Человек на льдине: она проседает и кренится в его сторону. false: перевернулась или ушла под воду.
  stand(p,x,z,kg){
    const dx=x-p.x,dz=z-p.z,m=2*kg/(WATER*p.area*p.k2),tx=m*dx,tz=m*dz;
    if(this.carries(p)<=kg||Math.hypot(tx,tz)>.42)return false;
    p.ride={sink:kg/(WATER*p.area),tx,tz,t:this.clock+.25};p.still=0;return true;
  }
  // Высота верха льдины в точке.
  top(p,x,z){return p.y-p.tx*(x-p.x)-p.tz*(z-p.z);}
  // Катящийся камень проламывает лёд там, где стоит на дне и достаёт до поверхности. s: радиус, v: скорость, top: высота камня.
  boulder(id,x,z,s,v,top=s){
    const last=this.rocks.get(id);
    if(last&&Math.hypot(x-last.x,z-last.z)<.5+.9*s)return;
    if(this.queue.filter(q=>q.rock).length>4)return;
    this.rocks.set(id,{x,z});if(this.rocks.size>400)this.rocks.delete(this.rocks.keys().next().value);
    this.queue.push({rock:s,prev:last,top,x,z,y:0,h:.12,vx:0,vz:0,v,span:clamp(1.6+1.5*s,1.8,6.5),age:0});
  }
  // Ответ видеокарты про камень: есть ли здесь лёд и достаёт ли он до камня.
  meet(p){
    const L=[],s=p.rock;
    for(let i=0;p.samples&&i<RAYS;i++){
      const k=i*RINGS*4,[bed,d,vx,vz]=p.samples.slice(k,k+4),a=i*Math.PI/4,q=p.span/RINGS;
      const h=this.iceAt(p.x+q*Math.cos(a),p.z+q*Math.sin(a),bed+d,d,Math.hypot(vx,vz));
      if(h)L.push({h,y:bed+d,d,vx,vz});
    }
    if(!L.length&&p.samples){
      let dry=0;
      for(let i=0;i<RAYS;i++){
        const k=i*RINGS*4;
        if(this.snowAt(p.x,p.z,p.samples[k],p.samples[k+1])>.04)dry++;
      }
      if(dry>=6){
        const a=p.prev&&Math.hypot(p.x-p.prev.x,p.z-p.prev.z)<4?p.prev:p;
        this.press(a.x,a.z,p.x,p.z,s*.72,'stone');
      }
    }
    if(L.length<4)return false;
    L.sort((a,b)=>a.d-b.d);const m=L[L.length>>1];
    if(m.d-m.h>p.top)return false; // весь камень уже подо льдом
    const power=clamp(hitPower(6500*s**3,.6+.5*p.v,m.h,0,s),1.05,2.6);
    Object.assign(p,{y:m.y,h:m.h,vx:m.vx,vz:m.vz,power,size:Math.max(pieceSize(m.h)*.8,1.5*s),deepen:1,body:true});
    this.posts.push({x:p.x,z:p.z,r:s*.8});if(this.posts.length>24)this.posts.shift();
    if(this.gap(p.x,p.z)){if(!this.open(p.x,p.z))this.smash(p.x,p.z,m.y,m.h,power);for(const f of this.pieces)if(Math.hypot(f.x-p.x,f.z-p.z)<f.r+s)f.still=0;const f=this.floeAt(p.x,p.z);if(f)this.chop(f,p.x,p.z,undefined,0,power);return false;}
    return true;
  }
  cracked(x,z){return !!this.sheet.closest(x,z,.8);}
  floe(g,o){
    // Контур: область, у которой снаружи вода.
    const {faces}=g.faces(),f=faces.sort((a,b)=>b.area-a.area)[0];
    if(!f)return null;
    const shape=f.poly,area=f.area,r=Math.max(...shape.map(([x,z])=>Math.hypot(x,z)));
    // Момент инерции пластины через треугольники вокруг центра.
    let I=0;for(let i=0;i<shape.length;i++){const [a,b]=shape[i],[c,d]=shape[(i+1)%shape.length];I+=(a*d-b*c)*(a*a+b*b+a*c+b*d+c*c+d*d)/12;}
    const body={g,shape,area,r,faces:triangulate(shape),k2:Math.max(I/area,.004),dx:0,dz:0,vy:0,spin:0,
      tx:0,tz:0,wx:0,wz:0,rx:(this.rand()-.5)*.034/Math.max(r*r,.16),rz:(this.rand()-.5)*.034/Math.max(r*r,.16),phase:this.rand()*6.28,
      still:0,hurt:0,gone:1,vx:0,vz:0,...o};
    snowLoad(body,o.powder??Math.min(.06,o.h*.16)*(1-this.melt)*(.6+.4*this.pile));
    return body;
  }
  // Локальный прогиб под весом. Время идёт по часам пешехода, а не реки.
  bend(dt,x,z,h,load,impact=0){
    const f=this.flex;
    if(h>0){
      f.x=x;f.z=z;
      if(impact>0)f.v+=Math.min(.83,impact*.15);
    }
    const target=h>0?Math.min(.135,.018*(.13/h)**2*load):0;
    const n=Math.ceil(dt*120);
    for(let i=0;i<n;i++){
      f.v+=((target-f.depth)*185-13*f.v)*dt/n;
      f.depth=Math.max(-.025,Math.min(.16,f.depth+f.v*dt/n));
    }
    return f.depth;
  }
  wound(x,z,r=.45){
    let w=null,best=r;
    for(const q of this.wounds){const d=Math.hypot(x-q.x,z-q.z);if(d<best){best=d;w=q;}}
    if(!w){
      w={x,z,damage:0};this.wounds.push(w);if(this.wounds.length>64)this.wounds.shift();
    }
    return w;
  }
  // Человек или топор. dir: куда смотрит лезвие. Возвращает, что слышно сразу.
  load(x,z,y,h,vx,vz,dt,running,carrying,impact,axe=false,dir){
    if(axe?this.open(x,z):this.sunk(x,z))return '';
    const skin=this.holeAt(x,z);
    if(skin){ // стоим на молодой корке: тонкую она ломает сразу, толстая трещит
      const s=(.095/h)**2*(running?1.3:1)*(carrying?1.4:1)*(1+impact*.4);skin.hurt=(skin.hurt||0)+(axe?.08/h:Math.max(0,s-1)*dt*1.6);
      if(skin.hurt>=1){skin.hurt=0;this.smash(x,z,y,h,1);return 'shatter';}
      return s>1||axe?axe?'iceCrack':'strain':'';
    }
    const stress=(.115/h)**2*(running?1.45:1)*(carrying?1.65:1);
    const delta=axe ? .064/h : Math.max(0,stress-1)*dt*.84+Math.max(0,stress*impact-1)*.33;
    if(!delta)return '';
    const w=this.wound(x,z,axe?.30:.6),prev=w.damage;
    if(prev>=1&&!axe){ // трещины уже идут; если человек остался на уцелевшем краю, ломаем дальше
      w.wait=(w.wait||0)+dt;
      if(w.wait>.9){w.wait=0;w.damage=.8;}
      return 'strain';
    }
    w.damage=Math.min(1,prev+delta);
    const hit={x,z,y,h,vx,vz,size:pieceSize(h),dir,len:axe?.24:0};
    if(axe){
      // Лезвие режет вдоль взгляда и углубляет трещины вокруг: удары по линии вырубают кусок этой формы.
      this.strike({...hit,power:w.damage>=1?1.05+.25*this.rand():.42+.35*w.damage,size:hit.size*(w.damage>=1?.95:.78),deepen:delta*1.05,axe:true});
      return w.damage>=1?'shatter':'iceCrack';
    }
    if(w.damage>=1){this.strike({...hit,power:1.15+.25*stress*(1+impact*.3),deepen:1});return 'shatter';}
    if(prev===0||prev<.55&&w.damage>=.55){
      this.strike({...hit,power:prev===0?.25:.6,size:hit.size*.8,deepen:.2});
      return 'iceCrack';
    }
    return 'strain';
  }
  // Упавшее тело: a, b концы касания, масса, скорость вниз, толщина предмета.
  drop({ax,az,bx,bz,mass,v,r=.15},y,h,vx=0,vz=0){
    const x=(ax+bx)/2,z=(az+bz)/2,len=Math.hypot(bx-ax,bz-az),power=hitPower(mass,v,h,len,r);
    if(power<.22)return 0;
    const q=this.holeAt(x,z);if(q&&q.young>=CRUST&&!this.floeAt(x,z)){if(power>.5)this.smash(x,z,y,h,power);return power;}
    const p=q?this.floeAt(x,z):null;
    if(p){p.held=false;this.chop(p,x,z,Math.atan2(bz-az,bx-ax),len,power);return power;}
    this.strike({x,z,y,h,vx,vz,dir:Math.atan2(bz-az,bx-ax),len:Math.max(0,len-.1),power:Math.min(power,3.2),size:pieceSize(h),deepen:Math.min(1,power*.8)});
    return power;
  }
  // Для брёвен целый лёд это твёрдая земля на уровне воды, а в полынье вода стоячая: лёд вокруг не даёт уплыть.
  ground(b,samples){
    const P=timberPoints(b),lake=samples.map((q,i)=>{const p=P[i],y=q.g+q.d;return {q,p,y,h:this.iceAt(p.x,p.z,y,q.d,Math.hypot(q.vx,q.vz))};});
    if(!lake.some(l=>l.h)){
      if(b.state==='carried')return samples;
      return lake.map(({q,p})=>{
        const depth=q.roof?0:this.snowAt(p.x,p.z,q.g,q.d);
        return depth>.04?{...q,g:q.g+Math.max(0,depth-.12)}:q;
      });
    }
    // Лежачее дерево широкое и ветвистое: на битом льду оно остаётся наверху, чуть просев.
    if(b.state==='fallen'||b.state==='fall')return lake.map(l=>l.h?{g:l.y-(this.open(l.p.x,l.p.z)?.12:0),d:0,vx:0,vz:0}:l.q);
    const wet=l=>!l.h||this.open(l.p.x,l.p.z),afloat=wet(lake[0]);
    // Среди битого льда бревно лежит на обломках и сидит выше, чем в чистой воде.
    const lift=afloat&&lake.some(l=>this.floeAt(l.p.x,l.p.z))?b.radius*.8:0;
    return lake.map(l=>afloat?{...l.q,g:l.q.g+lift,vx:l.h?l.q.vx*.1:l.q.vx,vz:l.h?l.q.vz*.1:l.q.vz}:wet(l)?l.q:{g:l.y,d:0,vx:0,vz:0});
  }
  // Бревно или дерево упало. Важны место, поворот, наклон, вес и скорость.
  landed(b,samples,v){
    const P=timberPoints(b),tree=b.state==='fallen';
    const L=samples.map((q,i)=>({...P[i],y:q.g+q.d,h:this.iceAt(P[i].x,P[i].z,q.g+q.d,q.d,Math.hypot(q.vx,q.vz)),q}));
    const on=L.filter(p=>p.h);if(!on.length)return;
    // Дерево бьёт серединой и верхушкой, бревно всей длиной, а стоящее почти торчком одним концом.
    let [a,z]=tree?[L[1],L[2]]:[L[1],L[2]];
    if(!a.h)a=L[0].h?L[0]:z;if(!z.h)z=L[0].h?L[0]:a;
    const steep=!tree&&Math.abs(b.pitch||0)>.5;if(steep)a=z=b.pitch>0?a:z;
    const mid=on[0],mass=Math.PI*b.radius**2*b.length*620*(tree?.75:1);
    const h=on.reduce((m,p)=>Math.min(m,p.h),1),k=this.queue.length;
    this.drop({ax:a.x,az:a.z,bx:z.x,bz:z.z,mass,v,r:b.radius},mid.y,h,mid.q.vx,mid.q.vz);
    for(const p of this.queue.slice(k))p.body=true;
  }
  strike(hit){this.queue.push({...hit,span:clamp(1.3*hit.size*(.6+.6*hit.power)+(hit.len||0)*.5,1.2,7.5),age:0});}
  // Перед разломом видеокарта сообщает, где вокруг вообще есть лёд: восемь лучей по пять точек.
  probe(points){
    const p=this.queue.find(q=>!q.samples&&!q.asked);
    if(!p){
      // Свободная минута: уровень и течение под льдинами, по восемь за раз. Вода могла прибыть или уйти.
      if(this.clock<(this.gauge||0)||!this.pieces.length)return null;
      this.gauge=this.clock+.3;const own=[];
      for(let i=0;i<RAYS;i++){const f=this.pieces[(this.turn=(this.turn||0)+1)%this.pieces.length];own.push(f);points.set([f.x,f.z,f.x,f.z],4*i);}
      const w=this;return {set samples(a){own.forEach((f,i)=>w.afloat(f,a[i*20],a[i*20+1],a[i*20+2],a[i*20+3]));}};
    }
    if(p){p.asked=true;for(let i=0;i<RAYS;i++){const a=i*Math.PI/4;points.set([p.x,p.z,p.x+p.span*Math.cos(a),p.z+p.span*Math.sin(a)],4*i);}}
    return p;
  }
  afloat(f,bed,d,vx,vz){
    if(![bed,d,vx,vz].every(Number.isFinite))return;
    f.depth=Math.max(0,d);
    const draft=f.mass/(1000*f.area);
    f.stranded=d<draft*(f.stranded?1.04:.97);
    f.vx=f.stranded?0:vx;f.vz=f.stranded?0:vz;f.goal=bed+Math.max(d,draft); // на мели льдина ложится на дно
    if(Math.abs(f.goal-f.level)>.02||Math.hypot(vx,vz)>.25)f.still=0;
  }
  reach(p){
    if(!p.samples)return null;
    const R=[];
    for(let i=0;i<RAYS;i++){
      let r=0;
      for(let j=0;j<RINGS;j++){
        const k=(i*RINGS+j)*4,a=i*Math.PI/4,q=p.span*(j+1)/RINGS,bed=p.samples[k],d=p.samples[k+1];
        if(!this.iceAt(p.x+q*Math.cos(a),p.z+q*Math.sin(a),bed+d,d,Math.hypot(p.samples[k+2],p.samples[k+3]))||Math.abs(bed+d-p.y)>.3)break;
        r=q;
      }
      R.push(r===0?p.span/RINGS*.5:r>=p.span-.01?Infinity:r+p.span/RINGS*.4);
    }
    return (x,z)=>{
      const dx=x-p.x,dz=z-p.z,f=((Math.atan2(dz,dx)/(Math.PI/4))+RAYS)%RAYS,i=Math.floor(f),u=f-i;
      let a=R[i],b=R[(i+1)%RAYS];if(a===Infinity&&b===Infinity)return true;
      a=Math.min(a,p.span);b=Math.min(b,p.span);
      return Math.hypot(dx,dz)<a*(1-u)+b*u;
    };
  }
  fracture(p){
    const g=this.sheet,valid=this.reach(p)||(()=>true),t=this.clock,open=(x,z)=>this.gap(x,z);
    if(open(p.x,p.z)){
      // Место уже наполовину в воде: бьём по ближайшему уцелевшему краю.
      let n=0,x=0,z=0;for(let i=0;i<8;i++){const a=p.x+.2*Math.cos(i*.785+.2),b=p.z+.2*Math.sin(i*.785+.2);if(!open(a,b)){n++;x=a;z=b;}}
      if(!n||p.axe)return;
      p={...p,x,z};
    }
    if(p.deepen)g.deepen(p.x,p.z,p.axe?.72:.55+.5*Math.min(p.power,2)*p.size,p.deepen);
    const r=strikeIce(g,p,{rand:this.rand,t,valid,open});
    if(r.through){
      r.hinge(Math.min(.96,.48+.32*p.power),1);
      if(p.power>1.5)r.hinge(.16*p.power,1.9);
      // Под самим ударом лёд обязан провалиться: недостающие клинья доламываются.
      for(let i=0;i<5;i++){
        const F=g.faces(Infinity,{x:p.x,z:p.z,r:12}).faces.filter(f=>f.open||f.area>.04);
        if(this.sunk(p.x,p.z,(a,b)=>F.some(f=>inside(f.poly,a,b))))break;
        r.hinge(1,.6+.3*i);
      }
    }
    let last=t;for(const e of g.edges)if(e.t>last)last=e.t;
    for(const k of [.10,.22,.40])this.due.push({t:Math.min(last+.02,t+k),hit:p});
    this.due.push({t:last+.02,hit:p});
    this.iceRev++;
  }
  // Проверить, какие куски уже полностью отрезаны, и отпустить их.
  // hit: удар, вокруг которого смотреть; без него проверяется всё поле.
  settle(hit,notify){
    const g=this.sheet,now=this.clock;let freed=0,area=0,cx=0,cz=0;
    let list;
    for(let guard=0;;guard++){
      const {faces,live}=g.faces(now,hit&&{x:hit.x,z:hit.z,r:13});list=faces.filter(f=>!f.open&&f.area<60&&(!hit?.drift||(hit.region?f.loop.every(({n})=>hit.region.has(n)):inside(f.poly,hit.x,hit.z))));
      // Внутри может остаться отдельный кусок трещин: соединяем его с краем, иначе получится кольцо.
      let joined=false;
      if(guard<8)for(const f of list){
        const own=new Set(f.loop.map(h=>h.n)),R=Math.max(...f.poly.map(([x,z])=>Math.hypot(x-f.x,z-f.z)));let lost=null;
        for(const e of live)if(Math.hypot(e.a.x-f.x,e.a.z-f.z)<R&&!own.has(e.a)&&inside(f.poly,e.a.x,e.a.z)){lost=e.a;break;}
        if(!lost)continue;
        let to=null,best=Infinity;for(const n of own){const d=Math.hypot(n.x-lost.x,n.z-lost.z);if(d<best){best=d;to=n;}}
        const c=g.grow(lost,Math.atan2(to.z-lost.z,to.x-lost.x),20,{rand:this.rand,t:now-9,attract:0,wild:.5,target:to});
        if(c.path.length>1){joined=true;break;}
      }
      if(!joined)break;
    }
    for(const f of list){
      const h=hit?.h??.1,y=hit?.y??0,sub=g.take(f);
      this.holes.push(this.hole(f.poly));this.iceRev++;
      freed++;area+=f.area;cx+=f.x*f.area;cz+=f.z*f.area;
      if(f.area<.04){this.crumble(f.x,f.z,y,h,hit,3);continue;}
      const p=this.floe(sub,{h,x:f.x,z:f.z,y,level:y,yaw:0,x0:f.x,z0:f.z,yaw0:0,vx:hit?.vx||0,vz:hit?.vz||0});
      if(p){
        this.kick(p,hit);
        if(hit?.drift){
          p.drift=true;
          if(hit.nx!==undefined){
            // Сначала отжимает от берега, затем течение разгоняет плиту.
            const speed=Math.hypot(p.vx,p.vz);
            const side=Math.min(.24,.014*speed*speed/Math.sqrt(Math.max(.35,p.mass/180)));
            p.dx=hit.nx*side+p.vx*.025;p.dz=hit.nz*side+p.vz*.025;
            p.vy=-Math.min(.035,side*.12);
            p.spin=clamp(((hit.x-p.x)*p.dz-(hit.z-p.z)*p.dx)/p.k2,-.43,.43);
            p.wx=-hit.nx*side*.26;p.wz=-hit.nz*side*.26;
          }else {p.dx=p.vx*.23;p.dz=p.vz*.23;}
        }
        this.pieces.push(p);
      }
    }
    if(freed){
      cx/=area;cz/=area;
      this.hits.push({x:hit?.x??cx,z:hit?.z??cz,age:0,k:Math.min(1,.35+.3*(hit?.power||1)),r:Math.sqrt(area/Math.PI)+.4});
      if(this.hits.length>4)this.hits.shift();
      if(hit){
        if(hit.drift&&hit.nx!==undefined){
          // Крошка идёт вдоль линии отрыва, без взрыва в центре плиты.
          const edge=list[0].poly;
          for(let i=1;i<edge.length/2;i+=3)this.crumble(...edge[i],hit.y,hit.h,hit,2);
        }else this.crumble(hit.x,hit.z,hit.y,hit.h,hit,Math.round(8+10*Math.min(2,hit.power)));
        notify?.('shatter',{x:hit.x,z:hit.z,y:hit.y});}
      this.trim();
    }
    return freed;
  }
  trim(){
    while(this.pieces.length>MAX_FLOES){let k=0;this.pieces.forEach((p,i)=>{if(p.area<this.pieces[k].area)k=i;});this.pieces.splice(k,1);}
  }
  // Толчок: ближний к удару край уходит вниз, дальний поднимается. Тяжёлая льдина отзывается слабее.
  kick(p,hit){
    if(!hit)return;
    const dx=p.x-hit.x,dz=p.z-hit.z,d=Math.hypot(dx,dz)||.01,j=Math.min(1.1,6.5*hit.power/Math.sqrt(p.mass+12))*Math.exp(-d*.45);
    const under=inside(p.shape,...this.local(p,hit.x,hit.z));
    p.vy+=under?-j*.10:j*.03;
    const w=j*Math.min(1.6,.42/(p.r*p.r));
    p.wx-=dx/d*w;p.wz-=dz/d*w;
    p.dx+=dx/d*j*.06;p.dz+=dz/d*j*.06;p.spin+=(this.rand()-.5)*j*.25/p.r;p.still=0;
  }
  // Удар по самой льдине: трещины растут в её собственных координатах от края до края.
  chop(p,x,z,dir,len,power,notify){
    p.held=false;
    const [lx,lz]=this.local(p,x,z),rand=this.rand,o={valid:(a,b)=>true,open:(a,b)=>!inside(p.shape,a,b),rand};
    p.hurt+=power;p.still=0;
    const through=p.hurt>=1||power>=1,hit={x:lx,z:lz,dir:dir===undefined?rand()*6.28:dir-p.yaw,len:len||0,size:Math.max(.5,p.r*1.7),power:through?Math.max(1,power):Math.max(.35,power)};
    if(through)p.g.deepen(lx,lz,p.r*2,1);else p.g.deepen(lx,lz,.7,power);
    const r=strikeIce(p.g,hit,o);
    this.kick(p,{x,z,power:Math.min(power,2)*.8});this.iceRev++;
    this.crumble(x,z,p.level,p.h,{...hit,x,z},6);
    if(!through)return 'iceCrack';
    // Раскол обязан дойти до краёв: дотягиваем главные трещины.
    for(const a of r.arms.slice(0,3))if(!a.joined)p.g.grow(a.end,a.a,p.r*3,{rand,attract:0,wild:.6});
    if(len>1||power>1.4)r.hinge(.5,.6);
    const parts=p.g.faces().faces.filter(f=>!f.open);
    if(parts.length<2){p.hurt=.6;return 'iceCrack';}
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw),C=Math.cos(p.yaw0),S=Math.sin(p.yaw0),made=[];
    for(const f of parts){
      const g=p.g.take(f),X=p.x+f.x*c-f.z*s,Z=p.z+f.x*s+f.z*c;
      if(f.area<.04){this.crumble(X,Z,p.level,p.h,null,3);continue;}
      const q=this.floe(g,{h:p.h,powder:p.powder,drift:p.drift,x:X,z:Z,y:p.y-(p.tx*(X-p.x)+p.tz*(Z-p.z)),level:p.level,yaw:p.yaw,yaw0:p.yaw0,
        x0:p.x0+f.x*C-f.z*S,z0:p.z0+f.x*S+f.z*C,vx:p.vx,vz:p.vz,dx:p.dx,dz:p.dz,spin:p.spin,tx:p.tx,tz:p.tz});
      if(q){this.kick(q,{x,z,power:Math.max(.6,Math.min(power,2))});made.push(q);}
    }
    this.pieces.splice(this.pieces.indexOf(p),1,...made);this.trim();
    this.hits.push({x,z,age:0,k:.45,r:p.r});if(this.hits.length>4)this.hits.shift();
    notify?.('shatter',{x,z,y:p.level});
    return 'shatter';
  }
  // Мелкая крошка из места удара: часть падает в воду, часть остаётся лежать на льду.
  crumble(x,z,y,h,hit,n){
    const R=this.rand,flow=hit?.drift;
    for(let i=0;i<n;i++){
      const a=R()*6.283,d=.04+.22*R()+(hit?.len||0)*(R()-.5),r=.018+.055*R()**2,k=4+Math.floor(3*R()),out=.15+1.2*R();
      const shape=Array.from({length:k},(_,j)=>{const t=2*Math.PI*(j+.6*R())/k;return [r*Math.cos(t),r*Math.sin(t)];});
      const X=x+(hit?.len?Math.cos(hit.dir||0)*d:d*Math.cos(a)),Z=z+(hit?.len?Math.sin(hit.dir||0)*d:d*Math.sin(a));
      this.chips.push({chip:true,x:X,z:Z,x0:X,z0:Z,yaw0:0,y:y+.03,level:y,r,h:Math.min(h,.4*r+.010),shape,
        faces:Array.from({length:k-2},(_,j)=>[0,j+1,j+2]),dx:out*Math.cos(a)*(flow ? .38 : 1),dz:out*Math.sin(a)*(flow ? .38 : 1),vy:(.8+2.1*R())*(flow ? .28 : 1),
        flow:!!flow,vx:hit?.vx||0,vz:hit?.vz||0,
        yaw:R()*6.28,spin:8*(R()-.5),tx:.3*(R()-.5),tz:.3*(R()-.5),life:flow?3+R()*3:30+30*R()});
    }
    if(this.chips.length>MAX_CHIPS)this.chips.splice(0,this.chips.length-MAX_CHIPS);
  }
  // Очередь ударов и отколы. Часы те же, что у льдин.
  stress(dt,notify){
    if(dt<=0)return;
    this.clock+=dt;
    for(const p of [...this.queue]){
      p.age+=dt;
      if(!p.samples&&p.age<.35)continue;
      this.queue.splice(this.queue.indexOf(p),1);
      if(p.rock&&!this.meet(p))continue;
      this.fracture(p);notify('crack',p);
    }
    const ready=this.due.filter(d=>d.t<=this.clock);
    if(ready.length){
      this.due=this.due.filter(d=>d.t>this.clock);
      for(const hit of new Set(ready.map(d=>d.hit)))this.settle(hit,notify);
    }
  }
  // Далёкие старые трещины замерзают, когда их слишком много.
  prune(x,z){
    const load=this.sheet.edges.size+8*this.holes.length,last=this.swept;
    // Проверка дорогая: повторяем, только если игрок отошёл или трещин заметно прибавилось.
    if(load<7000||last&&Math.hypot(x-last.x,z-last.z)<12&&load<last.load+1500)return;
    const g=this.sheet,before=g.edges.size+this.holes.length,seen=new Set(),keep=[];
    for(const n of [...g.nodes]){
      if(seen.has(n))continue;
      const comp=[n],edges=new Set();seen.add(n);let d=Infinity,b=[1e9,1e9,-1e9,-1e9];
      for(let i=0;i<comp.length;i++){
        const v=comp[i];d=Math.min(d,Math.hypot(v.x-x,v.z-z));b=[Math.min(b[0],v.x),Math.min(b[1],v.z),Math.max(b[2],v.x),Math.max(b[3],v.z)];
        for(const e of v.e){edges.add(e);const m=e.a===v?e.b:e.a;if(!seen.has(m)){seen.add(m);comp.push(m);}}
      }
      if(d>45)for(const e of edges)g.drop(e);else keep.push(b);
    }
    g.hair=g.hair.filter(h=>Math.hypot(h[0]-x,h[1]-z)<45);
    this.holes=this.holes.filter(h=>Math.hypot((h.x0+h.x1)/2-x,(h.z0+h.z1)/2-z)<45||keep.some(b=>h.x1>=b[0]&&h.x0<=b[2]&&h.z1>=b[1]&&h.z0<=b[3]));
    this.swept={x,z,load:g.edges.size+8*this.holes.length};
    if(g.edges.size+this.holes.length===before)return;
    this.pieces=this.pieces.filter(p=>p.drift?Math.hypot(p.x-x,p.z-z)<52:this.gap(p.x,p.z));
    this.iceRev++;
  }
  update(dt){
    if(dt<=0)return;
    for(const h of this.hits)h.age+=dt;
    this.refreeze(dt);
    if(!this.pieces.length&&!this.chips.length)return;
    dt=Math.min(dt,.25);
    const n=Math.min(12,Math.ceil(dt*60)),t=dt/n;
    for(let k=0;k<n;k++){
      for(const p of this.pieces){
        if(p.held){p.dx=p.dz=p.spin=p.vy=p.wx=p.wz=0;p.y+=(p.level+.083*p.h-.185*p.powder-p.y)*Math.min(1,t);p.tx*=1-t;p.tz*=1-t;continue;}
        if(p.still>1.2)continue;
        // Качка: вместе с льдиной ходит вода под ней, поэтому широкая качается медленно.
        const draft=p.mass/(1000*p.area),rise=p.h-draft,heave=9.81/(draft+.55*Math.min(p.r,1.6)),w=Math.sqrt(heave),slosh=this.slosh(p.x,p.z);
        if(p.goal!==undefined)p.level+=(p.goal-p.level)*Math.min(1,t*1.5);
        const on=p.ride&&p.ride.t>this.clock?p.ride:null;
        if(p.stranded){p.dx*=Math.exp(-8*t);p.dz*=Math.exp(-8*t);}
        const goal=p.level+rise-(on?on.sink:0)+.016*slosh*Math.sin(this.clock*w*.8+p.phase);
        // Выталкивающая сила ограничена объёмом льда. У полностью
        // погружённой пластины нет дополнительной плавучести с глубиной.
        const deflection=goal-p.y;
        const lift=p.drift&&!p.stranded?clamp(deflection,-draft,rise):deflection;
        p.vy+=t*(heave*lift-(p.drift?1.24:.75)*w*p.vy);
        p.y+=t*p.vy;
        const lean=slosh*.03/Math.max(.25,p.r*p.r);
        p.wx+=t*(1.5*heave*(p.rx+lean*Math.cos(this.clock*w*.7+p.phase)+(on?on.tx:0)-p.tx)-.8*w*p.wx);
        p.wz+=t*(1.5*heave*(p.rz+lean*Math.sin(this.clock*w*.63+p.phase)+(on?on.tz:0)-p.tz)-.8*w*p.wz);
        p.tx=clamp(p.tx+t*p.wx,-.75,.75);p.tz=clamp(p.tz+t*p.wz,-.75,.75);
        // Течение тянет только трением о низ: чем толще льдина, тем дольше она разгоняется.
        const wetBase=p.over?Math.max(0,1-(p.bearing||0))*clamp((p.level+p.h-p.y)/draft,0,1):1;
        const ux=p.vx*.4-p.dx,uz=p.vz*.4-p.dz,pull=Math.min(1,wetBase*t*(.035*Math.hypot(ux,uz)+.006+.05*p.h/p.r*Math.hypot(ux,uz))/draft);
        p.dx+=ux*pull;p.dz+=uz*pull;
        // Сопротивление повороту возрастает со скоростью края.
        p.spin*=Math.exp(-t*(.35+(p.drift ? .85*Math.abs(p.spin)*p.r : 0)));
        const run=Math.hypot(p.dx,p.dz)+Math.abs(p.spin)*p.r;
        if(run<.006&&Math.hypot(p.vx,p.vz)<.05)p.dx=p.dz=p.spin=0;
        p.x+=t*p.dx;p.z+=t*p.dz;p.yaw+=t*p.spin;p.gone+=t*run;
        const calm=Math.hypot(p.dx,p.dz)<.004&&Math.abs(p.spin)<.004&&Math.abs(p.vy)<.004&&Math.hypot(p.wx,p.wz)<.006&&slosh<.12;
        p.still=calm?p.still+t:0;
      }
      this.contacts();
      for(const p of this.pieces)if(p.over){
        if(!this.pieces.includes(p.over)||!supportFloe(p,p.over,t)){
          p.over=null;p.bearing=0;p.ramp=0;p.still=0;
        }
      }
      for(const p of this.chips){
        p.life-=t;
        if(p.rest)continue;
        const wet=p.flow||this.open(p.x,p.z),top=p.level+(wet?.004:.012);
        if(p.y<=top&&p.vy<0){
          if(p.flow){
            p.y=top;p.vy=0;
            const drag=1-Math.exp(-t*2.5);
            p.dx+=(p.vx*.45-p.dx)*drag;p.dz+=(p.vz*.45-p.dz)*drag;p.spin*=1-drag;
          }else if(wet){p.y=top;p.vy=0;p.dx*=1-Math.min(1,3*t);p.dz*=1-Math.min(1,3*t);p.spin*=1-Math.min(1,3*t);if(Math.hypot(p.dx,p.dz)<.01)p.rest=true;}
          else if(p.vy<-1){p.vy*=-.25;p.dx*=.6;p.dz*=.6;p.y=top;}
          else{p.y=top;p.vy=0;const f=Math.max(0,1-t*2.2);p.dx*=f;p.dz*=f;p.spin*=f;if(Math.hypot(p.dx,p.dz)<.02){p.rest=true;p.tx=p.tz=0;}}
        }else p.vy-=9.81*t;
        p.y+=t*p.vy;p.x+=t*p.dx;p.z+=t*p.dz;p.yaw+=t*p.spin;
      }
    }
    this.chips=this.chips.filter(p=>p.life>0);
  }
  slosh(x,z){let s=.05;for(const h of this.hits)s=Math.max(s,h.k*Math.exp(-h.age*.6)*Math.max(0,1.6-Math.hypot(x-h.x,z-h.z)/(h.r+1)));return s;}
  shove(p,nx,nz,depth,rx,rz,share){
    // Раздвинуть перекрытие и погасить встречную скорость в точке касания.
    const arm=rx*nz-rz*nx,inv=1+arm*arm/p.k2,step=Math.min(depth,.05)*share*.5/inv;
    p.x+=nx*step;p.z+=nz*step;p.yaw+=arm*step/p.k2;if(step>2e-4)p.gone=1;
    const v=(p.dx-p.spin*rz)*nx+(p.dz+p.spin*rx)*nz;
    if(v<0){const j=-1.12*v/inv*share;p.dx+=nx*j;p.dz+=nz*j;p.spin+=arm*j/p.k2;}
  }
  // Соседей проверяем, только когда льдина сдвинулась хотя бы на миллиметр: качка на месте ничего не стоит.
  contacts(){
    const L=this.pieces,g=this.sheet,moved=new Set();
    for(const p of L)if(p.gone>.001){moved.add(p);p.gone=0;p.world=null;}
    if(!moved.size)return;
    for(const p of L){
      if(!moved.has(p)&&p.world)continue;
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);p.world=p.shape.map(([x,z])=>[x*c-z*s,x*s+z*c]);
      if(!moved.has(p)||p.y>p.level+p.h||p.y<p.level-p.h)continue;
      for(const o of this.posts){ // камень, торчащий из воды
        const dx=p.x-o.x,dz=p.z-o.z,D=Math.hypot(dx,dz)||.01;if(D>p.r+o.r)continue;
        let near=inside(p.shape,...this.local(p,o.x,o.z))?0:Infinity;for(const [rx,rz] of p.world)near=Math.min(near,Math.hypot(dx+rx,dz+rz));
        if(near<o.r)this.shove(p,dx/D,dz/D,o.r-near,-dx/D*p.r*.5,-dz/D*p.r*.5,1);
      }
      if(p.drift)continue;
      for(const [rx,rz] of p.world){
        const x=p.x+rx,z=p.z+rz,q=g.closest(x,z,.22,e=>e.l===e.r);
        if(!q)continue;
        const {e}=q,len=Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)||1,side=e.l?1:-1;
        const nx=-(e.b.z-e.a.z)/len*side,nz=(e.b.x-e.a.x)/len*side,d=(x-q.x)*nx+(z-q.z)*nz;
        if(d<-.008)this.shove(p,nx,nz,-d-.008,rx,rz,1);
      }
    }
    for(let i=0;i<L.length;i++)for(let j=0;j<i;j++){
      const p=L[i],q=L[j];
      if(!moved.has(p)&&!moved.has(q)||Math.hypot(p.x-q.x,p.z-q.z)>p.r+q.r||Math.abs(p.y-q.y)>(p.h+q.h)*.6)continue;
      if(p.over===q||q.over===p)continue;
      for(const [a,b] of [[p,q],[q,p]]){
        const ox=a.x-b.x,oz=a.z-b.z,R=b.r*b.r;
        for(const [rx,rz] of a.world){
          if((ox+rx)**2+(oz+rz)**2>R)continue;
          const x=a.x+rx,z=a.z+rz;
          const [u,v]=this.local(b,x,z);
          if(!inside(b.shape,u,v))continue;
          let best=.25,nx=0,nz=0;
          for(let k=0;k<b.shape.length;k++){
            const [A,B]=b.shape[k],[C,D]=b.shape[(k+1)%b.shape.length],ex=C-A,ez=D-B,m=ex*ex+ez*ez||1,w=clamp(((u-A)*ex+(v-B)*ez)/m,0,1),d=Math.hypot(u-A-w*ex,v-B-w*ez);
            if(d<best){best=d;const l=Math.sqrt(m);nx=ez/l;nz=-ex/l;}
          }
          if(best>=.25||best<.012)continue;
          const c=Math.cos(b.yaw),s=Math.sin(b.yaw),X=nx*c-nz*s,Z=nx*s+nz*c,share=b.mass/(a.mass+b.mass);
          if(a.over===b||b.over===a)break;
          if(!L.some(f=>f.over===a||f.over===b)&&rideUp(a,b,x,z,X,Z)){
            const water=(a.level+b.level)*.5;
            this.crumble(x,z,water,Math.min(a.h,b.h),{drift:true,vx:(a.vx+b.vx)*.5,vz:(a.vz+b.vz)*.5},6);
            this.hits.push({x,z,age:0,r:.45,k:.18});
            if(this.hits.length>4)this.hits.shift();
            break;
          }
          this.shove(a,X,Z,best-.012,rx,rz,share);
          this.shove(b,-X,-Z,best-.012,x-b.x,z-b.z,1-share);
          if(best>.02){if(b.still>1.2&&Math.hypot(a.dx,a.dz)>.02)b.still=0;if(a.still>1.2&&Math.hypot(b.dx,b.dz)>.02)a.still=0;}
        }
      }
    }
  }
}
