// Лопата работает в мировых координатах независимо от шага гидравлики.
// Единица высоты — 1 см. 96 единиц на сетке 25 см дают ровно 60 литров.
export const STEP = .25, RADIUS = .65, SIDE = 256, LOAD = 96, CAP = 40, WALL = 8;
const key = (x,z) => (x+16384)*32768+z+16384;
export class Earth {
  constructor(data = []) {
    this.cells = new Map();
    this.rev = 0;
    for (let i=0; i+1<data.length; i+=2) this.cells.set(data[i],data[i+1]);
  }
  save() {
    const out = [];
    for (const [k,h] of this.cells) out.push(k,h);
    return out;
  }
  at(x,z) {
    const u=x/STEP,v=z/STEP,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j;
    const h=(m,n)=>this.cells.get(key(m,n))||0;
    return .01*((1-b)*((1-a)*h(i,j)+a*h(i+1,j))+b*((1-a)*h(i,j+1)+a*h(i+1,j+1)));
  }
  // Одна порция распределяется по узлам чаши. Остаток сантиметров
  // распределяем по наибольшим дробным частям, не теряя объём при переносе.
  move(x,z,stock,pour) {
    const n = stock.soil || 0;
    if (pour ? n < 1 : n >= CAP) return false;
    const nodes = [], sign = pour ? 1 : -1;
    let sum = 0;
    for (let i=Math.ceil((x-RADIUS)/STEP); i<=(x+RADIUS)/STEP; i++)
      for (let j=Math.ceil((z-RADIUS)/STEP); j<=(z+RADIUS)/STEP; j++) {
        const f = 1-((x-i*STEP)**2+(z-j*STEP)**2)/(RADIUS*RADIUS);
        if(f<=0) continue;
        const k=key(i,j), weight=f*f;
        nodes.push({k,weight,h:this.cells.get(k)||0});
        sum+=weight;
      }
    if (!sum) return false;
    let left=LOAD;
    for (const p of nodes) {
      const amount=LOAD*p.weight/sum;
      p.cm=Math.floor(amount); p.frac=amount-p.cm; left-=p.cm;
    }
    nodes.sort((a,b)=>b.frac-a.frac);
    for (const p of nodes) {
      p.cm+=left-- > 0 ? 1 : 0;
      if (Math.abs(p.h+sign*p.cm)>120) return false;
    }
    for (const p of nodes) if (p.cm) this.cells.set(p.k,p.h+sign*p.cm);
    stock.soil=n-sign; this.rev++;
    return true;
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
      a[q]=h+128; a[q+1]=255;
    }
    area.set(x0*STEP,z0*STEP,SIDE*STEP,this.cells.size?1:0);
    tex.needsUpdate=true;
  }
}
export const EARTH_GLSL = `
uniform sampler2D tEarth;
uniform vec4 uEarth;
vec2 spadeAt(vec2 p){
  if(uEarth.w<.5)return vec2(0.);
  vec2 t=(p-uEarth.xy+.125)/uEarth.z;
  float edge=max(abs(t.x-.5),abs(t.y-.5));
  if(edge>=.5)return vec2(0.);
  vec2 m=textureLod(tEarth,t,0.).rg;
  return vec2((255.*m.r-128.*m.g)*.01,m.g)*(1.-smoothstep(.42,.5,edge));
}`;
