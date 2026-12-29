// Участок в мировых координатах. Один узел на метр, состояние не ездит вместе с камерой.
export const SIDE=32;
const key=(x,z)=>x+16384*z;
const sat=x=>Math.max(0,Math.min(1,x));
const fresh=()=>({lost:0,load:0,cut:0,stress:0,age:1});
export class Bank {
  constructor(data){
    this.cells=new Map((data||[]).map(([k,a])=>[k,{...a}]));this.rev=0;this.x=this.z=0;
    this.bytes=new Uint8Array(SIDE*SIDE*4);this.wait=0;
    this.outflow=0;this.melt=0;this.eroded=0;this.falls=0;
  }
  save(){return [...this.cells].filter(([,a])=>a.lost||a.load||a.cut||a.age<1).map(([k,a])=>[k,{...a}]);}
  sample(x,z,k){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;
    const at=(a,b)=>this.cells.get(key(a,b))?.[k]??(k==='age'?1:0);
    return (1-v)*((1-u)*at(i,j)+u*at(i+1,j))+v*((1-u)*at(i,j+1)+u*at(i+1,j+1));
  }
  // Значения пробы: отметка дна, глубина, две компоненты скорости.
  step(X,Z,raw,dt,w,snow){
    if(!(dt>0))return;
    this.x=X;this.z=Z;
    const a=[],count=SIDE*SIDE;
    for(let i=0;i<count;i++){
      const x=X+i%SIDE,z=Z+(i>>5),id=key(x,z),b=raw[4*i],d=raw[4*i+1],vx=raw[4*i+2],vz=raw[4*i+3];
      let c=this.cells.get(id);
      if(!c){c=fresh();c.wet=d>.06;if(c.wet)c.lost=1;}
      this.cells.delete(id);this.cells.set(id,c);
      if(!c.wet&&d>.08)c.age=0;
      c.wet=d>.06;
      if(c.wet)c.age=sat(c.age+dt*Math.max(0,-w.temp)/240);
      const speed=Math.hypot(vx,vz),base=snow(x,z,b,0);
      a.push({x,z,b,d,vx,vz,speed,c,base,h:w.iceAt(x,z,b+d,d,speed),next:0});
    }
    while(this.cells.size>8192)this.cells.delete(this.cells.keys().next().value);
    let candidate=null;
    for(let i=0;i<count;i++){
      const p=a[i],{x,z,b,d,vx,vz,speed,c,h,base}=p;
      const ns=[i%SIDE?a[i-1]:null,i%SIDE<SIDE-1?a[i+1]:null,a[i-SIDE],a[i+SIDE]].filter(Boolean);
      let stream=null,bank=false;
      for(const n of ns){
        if(n.d<.075)bank=true;
        if(n.d>.065&&(!n.h||n.speed>1.2)&&(!stream||stream.speed<n.speed))stream=n;
      }
      if(h&&bank&&speed>1.2&&d>.1&&d<.95){
        // Динамическое давление ρv²/2, прочность при изгибе растёт с квадратом толщины.
        const pressure=500*speed*speed,limit=1050+135000*h*h;
        c.stress=Math.max(0,c.stress+dt*(Math.min(4,pressure/limit)-1)/8);
        if(c.stress>=1&&(!candidate||candidate.c.stress<c.stress)&&!w.open(x,z))candidate=p;
      }else c.stress*=Math.exp(-dt*.35);
      // Поток подрезает опору. После срыва оставшаяся часть навеса уходит в воду.
      if(base>.01&&c.lost<.999&&(!h||w.open(x,z))){
        const wet=sat(d/.14),scour=stream?sat((stream.speed-.55)/2)*sat((stream.b+stream.d+.20-b)/.36):0;
        const old=c.lost;
        c.lost=sat(old+(1-old)*(1-Math.exp(-dt*wet*(.045+.065*speed*speed))));
        if(stream&&d<.10&&scour>0&&c.lost<.77){
          c.cut+=dt*scour*(.07+.024*stream.speed);
          if(c.cut>.26+.34*base){c.lost+=.8*(1-c.lost);c.cut=0;this.falls++;}
        }
        const mass=(c.lost-old)*base;
        this.eroded+=mass;
        (stream&&d<.10?stream:p).next+=mass;
      }
      // Перенос с ограниченным шагом. Сумма долей равна единице.
      if(c.load>0){
        const left=c.load*Math.exp(-dt*(.085+.025*Math.max(0,w.temp)));
        this.melt+=c.load-left;
        const dx=Math.max(-1,Math.min(1,vx*dt)),dz=Math.max(-1,Math.min(1,vz*dt));
        for(let j=0;j<4;j++){
          const u=(j&1)?Math.abs(dx):1-Math.abs(dx),v=(j&2)?Math.abs(dz):1-Math.abs(dz),m=left*u*v;
          const xx=i%SIDE+((j&1)?Math.sign(dx):0),zz=(i>>5)+((j&2)?Math.sign(dz):0);
          if(xx<0||xx>=SIDE||zz<0||zz>=SIDE)this.outflow+=m;
          else {const dest=a[zz*SIDE+xx];(dest.d>.01?dest:p).next+=m;}
        }
      }
    }
    // Ледоход: в оттепель течение разламывает подтаявший лёд кусками, начиная с быстрых мест
    if(w.temp>0&&w.clock>=(this.nextRift||0)&&w.pieces.length<30&&w.queue.length<2){
      this.nextRift=w.clock+2.2+2*w.rand();let best=null;
      for(let k=0;k<40;k++){const p=a[Math.floor(w.rand()*count)];if(p.h>.03&&!w.open(p.x,p.z)&&(!best||p.speed>best.speed))best=p;}
      if(best)w.strike({x:best.x,z:best.z,y:best.b+best.d,h:best.h,vx:best.vx,vz:best.vz,power:2.2+w.rand(),size:1.5+1.8*w.rand(),dir:w.rand()*6.28,deepen:1});
    }
    if(candidate&&w.clock>=(this.nextBreak||0)&&w.pieces.length<36&&w.queue.length<3){
      const p=candidate;
      if(w.detach(p)){this.nextBreak=w.clock+3;}
      p.c.stress=0;
    }
    for(let i=0;i<count;i++){
      const {c,next}=a[i];c.load=next;
      this.bytes[4*i]=Math.round(255*c.lost);
      this.bytes[4*i+1]=Math.round(255*sat(next*2));
      this.bytes[4*i+2]=Math.round(255*(1-c.age));
      this.bytes[4*i+3]=Math.round(255*sat(c.cut*2));
    }
    this.rev++;
  }
}
