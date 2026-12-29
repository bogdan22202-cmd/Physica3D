// Рельеф снега поверх общего покрова: наметённое у стен, выкопанное лопатой, сошедшее лавиной.
// Редкая сетка 0.5 м в координатах мира, число это метры снега сверх обычной глубины (минус значит выкопано).
export const CELL=.5,SPAN=128,MAX_CELLS=26000;
const key=(i,j)=>(i+8192)*16384+j+8192,clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
// Половинная точность: у линейного сглаживания обычных float на телефонах нет.
const buf=new Float32Array(1),bits=new Uint32Array(buf.buffer);
export function toHalf(v){
  buf[0]=v;const x=bits[0],s=x>>>16&0x8000,e=(x>>>23&255)-112,m=x>>>13&1023;
  return e<=0?s:e>=31?s|0x7bff:s|e<<10|m;
}
export class Relief{
  constructor(data){this.cells=new Map();this.rev=1;for(let i=0;data&&i+1<data.length;i+=2)this.cells.set(data[i],data[i+1]/100);}
  save(){const a=[];for(const [k,v] of this.cells)if(Math.abs(v)>.015)a.push(k,Math.round(v*100));return a;}
  get(i,j){return this.cells.get(key(i,j))||0;}
  put(i,j,v){
    const k=key(i,j);
    if(!(Math.abs(v)>=.004))this.cells.delete(k);
    else{if(!this.cells.has(k)&&this.cells.size>=MAX_CELLS)this.cells.delete(this.cells.keys().next().value);this.cells.set(k,v);}
  }
  at(x,z){
    if(!this.cells.size)return 0;
    x/=CELL;z/=CELL;const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;
    return (1-v)*((1-u)*this.get(i,j)+u*this.get(i+1,j))+v*((1-u)*this.get(i,j+1)+u*this.get(i+1,j+1));
  }
  // Круглый мазок. limit(x,z,v) возвращает, каким значение может стать. Ответ: сколько кубометров прибавилось.
  add(x,z,r,amount,limit=(a,b,v)=>v){
    let sum=0;
    for(let j=Math.ceil((z-r)/CELL);j<=(z+r)/CELL;j++)for(let i=Math.ceil((x-r)/CELL);i<=(x+r)/CELL;i++){
      const w=1-smooth(.45*r,r,Math.hypot(i*CELL-x,j*CELL-z));if(w<=0)continue;
      const was=this.get(i,j),now=limit(i*CELL,j*CELL,was+amount*w);
      this.put(i,j,now);sum+=now-was;
    }
    if(sum)this.rev++;
    return sum*CELL*CELL;
  }
  // Ветер наметает снег у преград: горка с подветренной стороны, вал поменьше с наветренной, у самой стены выдуто.
  // L: преграды {x,z,r,h}; wx,wz: куда дует; step: на сколько метров снега может прибавиться.
  drift(L,wx,wz,step,skip=()=>false){
    const want=new Map(),l=Math.hypot(wx,wz)||1;wx/=l;wz/=l;
    for(const o of L){
      const R=o.r+.8+2.6*o.h;
      for(let j=Math.ceil((o.z-R)/CELL);j<=(o.z+R)/CELL;j++)for(let i=Math.ceil((o.x-R)/CELL);i<=(o.x+R)/CELL;i++){
        const x=i*CELL-o.x,z=j*CELL-o.z,a=x*wx+z*wz,b=x*wz-z*wx,side=Math.exp(-((b/(o.r+.30*o.h+.25))**2));
        const lee=.62*o.h*Math.exp(-(((a-o.r-.65*o.h)/(.95*o.h+.2))**2)),face=.40*o.h*Math.exp(-(((a+o.r+.45*o.h)/(.45*o.h+.2))**2));
        const v=side*(a>0?lee:Math.max(face,lee));if(v<.03)continue;
        const k=key(i,j),p=want.get(k);if(!p||p.v<v)want.set(k,{i,j,v});
      }
    }
    let any=false;
    for(const {i,j,v} of want.values()){
      const was=this.get(i,j);if(was>=v||skip(i*CELL,j*CELL))continue;
      this.put(i,j,Math.min(v,was+step*(.35+.65*v)));any=true;
    }
    if(any)this.rev++;
    return any;
  }
  // Оттепель: и горки, и ямы сглаживаются.
  settle(k){for(const [q,v] of this.cells)Math.abs(v)*k<.01?this.cells.delete(q):this.cells.set(q,v*k);this.rev++;}
  // Квадрат карты для видеокарты. x,z: угол
  fill(out,x,z){
    out.fill(0);const i0=Math.round(x/CELL),j0=Math.round(z/CELL);
    if(this.cells.size<SPAN*SPAN/2)for(const [k,v] of this.cells){
      const i=Math.floor(k/16384)-8192-i0,j=k%16384-8192-j0;if(i>=0&&j>=0&&i<SPAN&&j<SPAN)out[j*SPAN+i]=toHalf(v);
    }else for(let j=0;j<SPAN;j++)for(let i=0;i<SPAN;i++){const v=this.cells.get(key(i+i0,j+j0));if(v)out[j*SPAN+i]=toHalf(v);}
  }
}
