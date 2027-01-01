import {bins,soils,LOAD} from './geology.js';
// Лопата работает в мировых координатах независимо от шага гидравлики.
// Единица высоты — 1 см. 96 единиц на сетке 25 см дают ровно 60 литров.
export {LOAD};
export const STEP = .25, RADIUS = .65, SIDE = 256, CAP = 40, WALL = 8;
const key = (x,z) => (x+16384)*32768+z+16384;
export class Earth {
  constructor(data = []) {
    this.cells = new Map();
    this.water = new Map();
    this.rev = 0;
    this.fill=new Map((data.fillLayers||[]).map(([k,v])=>[k,v.slice()]));
    data=data.heights||data;
    for (let i=0; i+1<data.length; i+=2) this.cells.set(data[i],data[i+1]);
  }
  save() {
    const out = [];
    for (const [k,h] of this.cells) out.push(k,h);
    return this.fill.size ? {heights:out,fillLayers:[...this.fill].map(([k,v])=>[k,v.slice()])} : out;
  }
  // Пары [материал, сантиметры] от основания насыпи к поверхности.
  deposit(k,id,cm){
    const a=this.fill.get(k)||[];
    if(a.at(-2)===id)a[a.length-1]+=cm;
    else a.push(id,cm);
    this.fill.set(k,a);
  }
  strip(k,cm){
    const a=this.fill.get(k);
    while(a?.length && cm>0){
      const n=Math.min(cm,a.at(-1));cm-=n;a[a.length-1]-=n;
      if(!a.at(-1))a.length-=2;
    }
    if(!a?.length)this.fill.delete(k);
  }
  cover(x,z,below=0){
    const a=this.fill.get(key(Math.round(x/STEP),Math.round(z/STEP)));
    if(a)for(let i=a.length-2;i>=0;i-=2){
      below-=a[i+1]*.01;
      if(below<0)return soils[a[i]];
    }
    return null;
  }
  clearWhere(inside) {
    for(const field of [this.cells,this.water,this.fill]){
      for(const k of field.keys()){
        if(inside((Math.floor(k/32768)-16384)*STEP,(k%32768-16384)*STEP)) field.delete(k);
      }
    }
    this.rev++;
  }
  at(x,z,field=this.cells) {
    const u=x/STEP,v=z/STEP,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const h=(m,n)=>field.get(key(m,n))||0;
    return .01*((1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1)));
  }
  // Одна порция распределяется по узлам чаши. Остаток сантиметров
  // распределяем по наибольшим дробным частям, не теряя объём при переносе.
  move(x,z,stock,pour,yaw=0,material=null,limit=null,native=null) {
    const cs=Math.cos(yaw),sn=Math.sin(yaw);
    const n = stock.soil || 0;
    if (pour ? n <= 0 : n >= CAP) return false;
    const have=bins(stock);
    const m=pour ? material||have[0] : this.cover(x,z)||material||soils[0];
    if(!m || m.hard || (pour && !stock[m.key]))return false;
    const units=Math.round(n*LOAD);
    const load=Math.min(LOAD,pour?Math.round(stock[m.key]*LOAD):CAP*LOAD-units);
    if(load<=0)return false;
    const nodes = [], sign = pour ? 1 : -1;
    let sum = 0;
    for (let i=Math.ceil((x-RADIUS)/STEP); i<=(x+RADIUS)/STEP; i++)
      for (let j=Math.ceil((z-RADIUS)/STEP); j<=(z+RADIUS)/STEP; j++) {
        const dx=x-i*STEP,dz=z-j*STEP;
        const along=(dx*sn+dz*cs)/RADIUS, across=(dx*cs-dz*sn)/RADIUS;
        const chip=Math.sin(i*21.39+j*43.71)*.085;
        // Кромка лезвия оставляет продолговатый срез по направлению взгляда.
        const f =
          1-Math.max(along*along,1.6*across*across,.46*(Math.abs(along)+1.2*Math.abs(across))**2)+chip;
        if(f<=0) continue;
        const k=key(i,j), weight=f*f;
        nodes.push({k,i,j,weight,h:this.cells.get(k)||0});
        sum+=weight;
      }
    if (!sum) return false;
    let left=load;
    for (const p of nodes) {
      const amount=load*p.weight/sum;
      p.cm=Math.floor(amount); p.frac=amount-p.cm; left-=p.cm;
    }
    nodes.sort((a,b)=>b.frac-a.frac);
    for (const p of nodes) {
      p.cm+=left-- > 0 ? 1 : 0;
      if(!pour && limit && p.cm && (p.h-p.cm)*.01 < -limit(p.i*STEP,p.j*STEP)-.005)return false;
      if (Math.abs(p.h+sign*p.cm)>120) return false;
    }
    // Учитываем каждый сантиметр среза до изменения рельефа.
    const gain=soils.map(()=>0);
    if(!pour)for(const p of nodes)for(let i=0;i<p.cm;i++){
      const u=p.i*STEP,v=p.j*STEP;
      const layer=this.cover(u,v,(i+.5)*.01) ??
        (native?native(u,v,(p.h-i-.5)*.01):material||soils[0]);
      if(!layer || layer.hard)return false;
      gain[layer.id]++;
    }
    for (const p of nodes) if (p.cm) {
      this.cells.set(p.k,p.h+sign*p.cm);
      if(pour)this.deposit(p.k,m.id,p.cm);
      else this.strip(p.k,p.cm);
    }
    if(pour)gain[m.id]=-load;
    for(const type of soils)stock[type.key]=(Math.round(stock[type.key]*LOAD)+gain[type.id])/LOAD;
    stock.soil=(units-sign*load)/LOAD; this.rev++;
    return true;
  }
  // Переносим целые сантиметры между соседними узлами, не меняя запас игрока.
  // Учитываем только превышение естественного уклона после работы лопатой.
  settle(dt,x,z,bed,depth,sandy) {
    if(!this.cells.size || !(dt>0))return false;
    this.elapsed=(this.elapsed||0)+dt;
    if(this.elapsed<.12)return false;
    this.elapsed%=.12;
    if(this.rest===this.rev && Math.hypot(x-this.rx,z-this.rz)<6)return false;
    const grid=new Map(), offsets=[-32768,32768,-1,1];
    const node=(k,u,v)=>{
      if(grid.has(k))return grid.get(k);
      const n={base:Math.round(100*bed(u,v)),sand:sandy(u,v),wet:(depth(u,v)||0)+this.at(u,v,this.water)>.03};
      grid.set(k,n);return n;
    };
    let moved=false;
    for(const k of [...this.cells.keys()]){
      const u=(Math.floor(k/32768)-16384)*STEP,v=(k%32768-16384)*STEP;
      if(Math.abs(x-u)>16 || Math.abs(z-v)>16)continue;
      const a=node(k,u,v);
      if(!a.sand)continue;
      for(const off of offsets){
        const j=k+off;
        if(off<0 && this.cells.has(j))continue;
        const b=node(j,u+(Math.abs(off)>1?Math.sign(off)*STEP:0),v+(Math.abs(off)===1?off*STEP:0));
        if(!b.sand)continue;
        const ha=this.cells.get(k)||0,hb=this.cells.get(j)||0;
        const slope=a.base+ha-b.base-hb, sign=Math.sign(slope);
        // Переносим только насыпанный материал или заполняем выемку.
        const available=sign>0?Math.max(ha,-hb):Math.max(hb,-ha);
        if(available<=0)continue;
        const excess=Math.abs(slope)-Math.max(a.wet||b.wet?12:16,Math.abs(a.base-b.base));
        const cm=sign*Math.min(2,available,Math.ceil(excess/2));
        if(excess<=0 || Math.abs(ha-cm)>120 || Math.abs(hb+cm)>120)continue;
        const from=sign>0?k:j,to=sign>0?j:k;
        for(let i=0;i<Math.abs(cm);i++){
          const id=this.fill.get(from)?.at(-2)??1;
          this.strip(from,1);this.deposit(to,id,1);
        }
        this.cells.set(k,ha-cm);this.cells.set(j,hb+cm);moved=true;
      }
    }
    if(moved)this.rev++;
    else {this.rest=this.rev;this.rx=x;this.rz=z;}
    return moved;
  }
  // Заполнение по связанным узлам. Отметку воды даёт река или море.
  // Изолированная сухая яма сама водой не заполняется.
  flood(x,z,bed,depth,shore=depth) {
    const field=new Map(), queue=[], water=new Map(), offsets=[-32768,32768,-1,1];
    for(const [k,h] of this.cells){
      const u=(Math.floor(k/32768)-16384)*STEP,v=(k%32768-16384)*STEP;
      if(Math.abs(u-x)>40 || Math.abs(v-z)>40)continue;
      const g=bed(u,v),d=depth(u,v);
      if(g==null || d==null)continue;
      const floor=g+h*.01, local=shore(u,v);
      const node={k,floor,d,local,level:-Infinity};
      field.set(k,node);
      // Не используем сглаженную глубину сухих клеток как источник.
      if(local>.03 && g+local>floor) node.level=g+local;
      for(const off of offsets){
        if(this.cells.has(k+off))continue;
        const a=u+(Math.abs(off)>1?Math.sign(off)*STEP:0);
        const b=v+(Math.abs(off)===1?off*STEP:0);
        const wet=shore(a,b);
        if(local<=.03 && wet>.03) {
          const high=bed(a,b)+wet;
          if(high>floor)node.level=Math.max(node.level,high);
        }
      }
      if(Number.isFinite(node.level))queue.push(node);
    }
    queue.sort((a,b)=>b.level-a.level);
    for(let i=0;i<queue.length;i++){
      const p=queue[i];
      for(const off of offsets){
        const t=field.get(p.k+off);
        if(t && t.local<=.03 && p.level>t.floor+.004 && p.level>t.level+.004){
          t.level=p.level; queue.push(t);
        }
      }
    }
    for(const p of field.values()){
      const delta=Math.round(100*(Math.max(0,p.level-p.floor)-p.d));
      if(delta)water.set(p.k,Math.max(-255,Math.min(255,delta)));
    }
    if(this.water.size!==water.size || [...water].some(([k,v])=>this.water.get(k)!==v)){
      this.water=water;this.sent=-1;
    }
  }
  // Один канал для высоты, второй оставляет след даже после обратной засыпки.
  upload(tex,area,x,z) {
    const i=Math.round(x/STEP), j=Math.round(z/STEP);
    if(this.sent===this.rev && (!this.cells.size || (Math.abs(i-this.i)<32 && Math.abs(j-this.j)<32))) return;
    this.i=i; this.j=j; this.sent=this.rev;
    const x0=i-SIDE/2,z0=j-SIDE/2, a=tex.image.data;
    a.fill(0);
    for(const [k,h] of this.cells){
      const u=Math.floor(k/32768)-16384-x0,v=k%32768-16384-z0;
      if(u<0||v<0||u>=SIDE||v>=SIDE)continue;
      const q=4*(v*SIDE+u);
      const top=this.fill.get(k)?.at(-2);
      if(top!=null)a[q+4*SIDE*SIDE+top]=255;
      a[q]=h+128; a[q+1]=255;
      const w=this.water.get(k)||0;
      a[q+2]=Math.max(0,w); a[q+3]=Math.max(0,-w);
    }
    area.set(x0*STEP,z0*STEP,SIDE*STEP,this.cells.size?1:0);
    tex.needsUpdate=true;
  }
}
export const EARTH_GLSL = `
vec2 nativeProfile(sampler2D source,vec2 q){
  ivec2 i=ivec2(floor(q)), hi=textureSize(source,0)-1, lo=ivec2(0);
  vec2 f=fract(q);
  return mix(mix(texelFetch(source,clamp(i,lo,hi),0).xw,texelFetch(source,clamp(i+ivec2(1,0),lo,hi),0).xw,f.x),
             mix(texelFetch(source,clamp(i+ivec2(0,1),lo,hi),0).xw,texelFetch(source,clamp(i+1,lo,hi),0).xw,f.x),f.y);
}
uniform sampler2D tEarth;
uniform vec4 uEarth;
vec4 fillAt(vec2 p){
  vec2 t=(p-uEarth.xy+.125)/max(.01,uEarth.z);
  if(uEarth.w<.5||max(abs(t.x-.5),abs(t.y-.5))>.48)return vec4(0.);
  return textureLod(tEarth,vec2(t.x,.5+.5*t.y),0.);
}
vec3 spadeAt(vec2 p){
  if(uEarth.w<.5)return vec3(0.);
  vec2 t=(p-uEarth.xy+.125)/uEarth.z;
  float edge=max(abs(t.x-.5),abs(t.y-.5));
  if(edge>=.5)return vec3(0.);
  vec4 m=textureLod(tEarth,t*vec2(1.,.5),0.);
  return vec3((255.*m.r-128.*m.g)*.01,m.g,2.55*(m.b-m.a))*(1.-smoothstep(.42,.5,edge));
}`;
