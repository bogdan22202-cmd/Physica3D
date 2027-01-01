// Участок в мировых координатах. Один узел на метр, состояние не ездит вместе с камерой.
export const SIDE=32;
const key=(x,z)=>x+16384*z;
const sat=x=>Math.max(0,Math.min(1,x));
const fresh=()=>({lost:0,load:0,cut:0,stress:0,age:1});
export class Bank {
  constructor(data){
    this.base=1; // лёд там, где карту ещё не читали
    this.cells=new Map((data||[]).map(([k,a])=>[k,{...a}]));this.rev=0;this.x=this.z=0;
    this.bytes=new Uint8Array(SIDE*SIDE*4);this.wait=0;
    this.outflow=0;this.melt=0;this.eroded=0;this.falls=0;
  }
  save(){return [...this.cells].filter(([,a])=>a.lost||a.load||a.cut||a.stress>1e-5||a.age<.98).map(([k,a])=>[k,{...a}]);}
  sample(x,z,k){
    const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;
    const at=(a,b)=>this.cells.get(key(a,b))?.[k]??(k==='age'?this.base:0);
    return (1-v)*((1-u)*at(i,j)+u*at(i+1,j))+v*((1-u)*at(i,j+1)+u*at(i+1,j+1));
  }
  // Значения пробы: отметка дна, глубина, две компоненты скорости.
  step(X,Z,raw,dt,w,snow){
    if(!(dt>0))return;
    this.x=X;this.z=Z;
    const a=[],count=SIDE*SIDE,known=raw.length>=8*count,relax=1-Math.exp(-dt/150);let heave=null,most=.17;
    for(let i=0;i<count;i++){
      const x=X+i%SIDE,z=Z+(i>>5),id=key(x,z),b=raw[4*i],d=raw[4*i+1],vx=raw[4*i+2],vz=raw[4*i+3];
      let c=this.cells.get(id);
      if(!c){c=fresh();c.wet=d>.06;if(c.wet)c.lost=1;}
      this.cells.delete(id);this.cells.set(id,c);
      if(!c.wet&&d>.08)c.age=0;
      c.wet=d>.06;
      if(known){const q=(raw[4*(count+i)+1]-.12)/.53,g=sat(q);c.age=sat(raw[4*(count+i)]);c.gone=g*g*(3-2*g);c.film=sat(raw[4*(count+i)+3]);} // видеокарта помнит весь остров
      else if(c.wet)c.age=sat(c.age+dt*Math.max(0,-w.temp)/600);
      if(!c.wet&&w.snowing>0&&c.lost>0)c.lost=Math.max(0,c.lost-dt*w.snowing/700);
      const speed=Math.hypot(vx,vz),base=snow(x,z,b,0);
      const h=w.iceAt(x,z,b+d,d,speed);
      a.push({x,z,b,d,vx,vz,speed,c,base,h,next:0});
      // Вода поднялась или ушла из-под льда: плиту гнёт, тонкую и у берега ломает первой
      if(h>0&&c.level!==undefined&&!(w.settling>0)){
        const s=Math.abs(d-c.level);c.level+=(d-c.level)*relax;
        const k=s*(.75+.6*w.rand())*(d<.6?1.35:1);
        if(k>most&&i%SIDE>2&&i%SIDE<SIDE-3&&(i>>5)>2&&(i>>5)<SIDE-3&&!w.open(x,z)){most=k;heave=a[i];}
      }else c.level=d;
    }
    while(this.cells.size>8192)this.cells.delete(this.cells.keys().next().value);
    let candidate=null,isolated=null;
    for(let i=0;i<count;i++){
      const p=a[i],{x,z,b,d,vx,vz,speed,c,h,base}=p;
      const ns=[i%SIDE?a[i-1]:null,i%SIDE<SIDE-1?a[i+1]:null,a[i-SIDE],a[i+SIDE]].filter(Boolean);
      let stream=null,bank=false;
      for(const n of ns){
        if(n.d<.075)bank=true;
        if(n.d>.065&&(!n.h||n.speed>1.2)&&(!stream||stream.speed<n.speed))stream=n;
      }
      // Все соседние пробы мокрые, опоры на берег или соседнюю плиту нет.
      if(h>.025&&!bank&&d>.16&&speed>.22&&ns.length===4&&ns.every(q=>!q.h&&q.d>.12)
        &&!w.open(x,z)&&(!isolated||speed>isolated.speed))isolated=p;
      if(h&&bank&&speed>1.2&&d>.1&&d<.95){
        // Динамическое давление ρv²/2, прочность при изгибе растёт с квадратом толщины.
        // Напор к берегу и сдвиг между соседними струями нагружают край
        // сильнее равномерного течения вдоль него.
        let normal=0,shear=0;
        for(const q of ns){
          if(q.d<.075)normal=Math.max(normal,vx*(q.x-x)+vz*(q.z-z));
          else shear=Math.max(shear,Math.hypot(q.vx-vx,q.vz-vz));
        }
        const pressure=500*(speed*speed+.65*normal*normal+.32*shear*shear);
        const flaw=.95+.09*Math.sin(x*1.71+z*.87)*Math.cos(z*2.6-x*.34);
        const limit=(1050+135000*h*h)*flaw;
        c.stress=Math.max(0,c.stress+dt*(Math.min(4.5,pressure/limit)-1)/8);
        p.loadRatio=pressure/limit;
        if(i%SIDE>=4&&i%SIDE<SIDE-4&&(i>>5)>=4&&(i>>5)<SIDE-4&&c.stress>=1&&(!candidate||candidate.c.stress<c.stress||candidate.c.stress===c.stress&&candidate.loadRatio<p.loadRatio)&&!w.open(x,z))candidate=p;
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
    if(heave&&w.clock>=(this.nextHeave||0)&&w.pieces.length<64&&w.queue.length<3){
      this.nextHeave=w.clock+.3+.5*w.rand();const p=heave,r=2.4+1.6*w.rand();
      w.strike({x:p.x,z:p.z,y:p.b+p.d,h:p.h,vx:p.vx,vz:p.vz,power:1.5+.9*w.rand(),size:1.5+2.2*w.rand(),dir:w.rand()*6.28,deepen:1,heave:true});
      for(const q of a)if(Math.hypot(q.x-p.x,q.z-p.z)<r)q.c.level=q.d;
    }
    // Ледоход: в оттепель течение разламывает подтаявший лёд кусками, начиная с быстрых мест
    if(w.temp>0&&w.clock>=(this.nextRift||0)&&w.pieces.length<30&&w.queue.length<2){
      this.nextRift=w.clock+2.2+2*w.rand();let best=null;
      for(let k=0;k<40;k++){const p=a[Math.floor(w.rand()*count)];if(p.h>.03&&!w.open(p.x,p.z)&&(!best||p.speed>best.speed))best=p;}
      if(best)w.strike({x:best.x,z:best.z,y:best.b+best.d,h:best.h,vx:best.vx,vz:best.vz,power:2.2+w.rand(),size:1.5+1.8*w.rand(),dir:w.rand()*6.28,deepen:1});
    }
    if(isolated&&w.clock>=(this.nextRelease||0)&&w.pieces.length<48&&w.queue.length<3){
      if(w.detach(isolated))this.nextRelease=w.clock+.55;
    }
    if(candidate&&w.clock>=(this.nextBreak||0)&&w.pieces.length<36&&w.queue.length<3){
      const p=candidate;
      const outline=bankOutline(p,a,w.rand,w.iceAt.bind(w));
      if(outline&&w.detach(p,outline))this.nextBreak=w.clock+1.8+w.rand()*4;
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

// Поперечные сечения ледяной полосы. На суше и за границей льда
// контур обрывается. Вдоль берега остаётся ломаная линия излома.
export function bankOutline(p,grid,rand,iceAt){
  const ox=p.x-grid[0].x,oz=p.z-grid[0].z;
  if(ox<4||oz<4||ox>=SIDE-4||oz>=SIDE-4)return null;
  const cell=(i,j)=>grid[(oz+j)*SIDE+ox+i];
  const dx=cell(1,0).d-cell(-1,0).d,dz=cell(0,1).d-cell(0,-1).d;
  const l=Math.hypot(dx,dz);
  if(l<.025)return null;
  const nx=dx/l,nz=dz/l;
  const at=(u,v)=>[p.x+nz*u+nx*v,p.z-nx*u+nz*v];
  function valid(u,v){
    const [x,z]=at(u,v),a=x-p.x,b=z-p.z,i=Math.floor(a),j=Math.floor(b);
    const f=a-i,t=b-j;
    const A=cell(i,j),B=cell(i+1,j),C=cell(i,j+1),D=cell(i+1,j+1);
    const sample=k=>(1-t)*((1-f)*A[k]+f*B[k])+t*((1-f)*C[k]+f*D[k]);
    const d=sample('d'),y=sample('b')+d;
    return Math.abs(y-p.b-p.d)<.25&&iceAt(x,z,y,d,Math.hypot(sample('vx'),sample('vz')))>0;
  }
  const inner=[],outer=[];
  const size=(rand()+rand()+rand())%1;
  const length=.95+3.55*size**1.25+Math.min(.6,3*p.h);
  const bias=rand()*.4-.2,notch=rand()*8+2,depth=.10+.29*rand();
  for(let k=0;k<=12;k++){
    const u=length*(k-6+(k===0||k===12?0:(rand()-.5)*.58))/12;
    let center=0;
    if(!valid(u,0)){
      let found=false;
      for(let j=1;j<=8&&!found;j++)for(const sign of [-1,1]){
        if(valid(u,j*.085*sign)){center=j*.085*sign;found=true;break;}
      }
      if(!found){if(k<=6){inner.length=outer.length=0;continue;}break;}
    }
    let lo=center,hi=center;
    while(lo>-.94&&valid(u,lo-.045))lo-=.045;
    while(hi<1.65&&valid(u,hi+.045))hi+=.045;
    if(hi-lo<.16){if(k<=6){inner.length=outer.length=0;continue;}break;}
    const side=Math.abs(k-6)/6,span=hi-lo;
    const crack=lo+span*(.045+.15*rand()+.15*side**4+depth*Math.exp(-((k-notch)**2)/2)+bias*(k-6)/12+.08);
    inner.push(at(u,k===6?Math.min(crack,-.035):crack));
    // Если сечение дошло до открытой воды, не оставляем за льдиной
    // тонкую висячую перемычку. Внутри широкого поля край остаётся рваным.
    if(hi<1.65){
      for(let step=.0225;step>.001;step*=.5)if(valid(u,hi+step))hi+=step;
      outer.push(at(u,hi));
    }else outer.push(at(u,hi-span*(.055*rand()+(.12+rand()*.23)*side**5)));
  }
  if(inner.length<5)return null;
  return {nodes:inner.concat(outer.reverse()),count:inner.length,rough:true,nx,nz};
}
