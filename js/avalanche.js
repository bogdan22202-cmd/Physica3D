// Лавина: снег срывается с крутого склона и течёт вниз по рельефу. Числа без картинки, облака и звук добавляет main.js.
// ground(x,z) это высота земли. Склон ищем от человека, чтобы лавину было видно.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const LANES=11;
export function slope(ground,x,z,e=9){
  const gx=(ground(x+e,z)-ground(x-e,z))/(2*e),gz=(ground(x,z+e)-ground(x,z-e))/(2*e);
  return {gx,gz,s:Math.hypot(gx,gz)};
}
// Куда потечёт снег из точки: путь шагами по 6 м
export function route(ground,x,z,steps=90){
  const path=[{x,z,y:ground(x,z)}];let dx=0,dz=0,v=6;
  for(let i=0;i<steps;i++){
    const g=slope(ground,x,z),l=g.s||1;dx=dx*.55-.45*g.gx/l;dz=dz*.55-.45*g.gz/l;const n=Math.hypot(dx,dz)||1;
    v+=(9.8*(g.s-.20)-.012*v*v)*6/Math.max(v,3);if(v<1.5)break;
    x+=6*dx/n;z+=6*dz/n;const y=ground(x,z);if(y<.5)break;path.push({x,z,y});
  }
  return path;
}
// Склон с самым длинным и видимым спуском. near: где человек. Возвращает путь или null, если кругом полого.
export function pick(ground,near,rand=Math.random,from=60,to=430){
  let best=null;
  for(let i=0;i<260;i++){
    const a=rand()*6.2832,r=from+(to-from)*Math.sqrt(rand()),x=near.x+r*Math.cos(a),z=near.z+r*Math.sin(a),y=ground(x,z);
    if(y<14)continue;const g=slope(ground,x,z);if(g.s<.55||g.s>1.7)continue;
    const p=route(ground,x,z),e=p[p.length-1];if(p.length<10||y-e.y<25)continue;
    const d=Math.min(...p.map(q=>Math.hypot(q.x-near.x,q.z-near.z))),score=Math.min(120,y-e.y)+Math.min(150,p.length*3)-.7*Math.abs(d-35)-.12*r;
    if(!best||score>best.score)best={path:p,score,d};
  }
  return best;
}
export class Avalanche{
  constructor(ground,start,rand=Math.random){
    this.ground=ground;this.rand=rand;this.t=0;this.lost=0;this.half=14+10*rand();this.lanes=[];
    const g=slope(ground,start.x,start.z),l=g.s||1,sx=g.gz/l,sz=-g.gx/l;
    for(let i=0;i<LANES;i++){
      const u=(i/(LANES-1)*2-1)*this.half,x=start.x+sx*u,z=start.z+sz*u;
      this.lanes.push({x,z,y:ground(x,z),vx:-g.gx/l*2,vz:-g.gz/l*2,v:2,mass:1,wait:Math.abs(i-(LANES-1)/2)*.09+rand()*.2});
    }
  }
  get live(){return this.lanes.some(p=>p.mass>0);}
  get speed(){return Math.max(0,...this.lanes.map(p=>p.mass>0?p.v:0));}
  near(x,z){let d=Infinity;for(const p of this.lanes)if(p.mass>0)d=Math.min(d,Math.hypot(p.x-x,p.z-z));return d;}
  // drop(p,m): снег лёг, m от 0 до 1
  step(dt,drop){
    this.t+=dt;
    for(let n=Math.ceil(dt/.05),h=dt/n;n>0;n--){
      let mx=0,mz=0,c=0;for(const p of this.lanes)if(p.mass>0){mx+=p.x;mz+=p.z;c++;}mx/=c||1;mz/=c||1;
      for(const p of this.lanes){
        if(!(p.mass>0)||this.t<p.wait)continue;
        const g=slope(this.ground,p.x,p.z,7);
        p.vx-=9.8*g.gx/(1+g.s*g.s)*h;p.vz-=9.8*g.gz/(1+g.s*g.s)*h;
        // лента держится вместе, но не сходится в точку
        const ox=mx-p.x,oz=mz-p.z,o=Math.hypot(ox,oz);if(o>this.half*1.1){p.vx+=ox/o*1.6*h;p.vz+=oz/o*1.6*h;}
        const v=Math.hypot(p.vx,p.vz),k=Math.max(0,v-(9.8*.17/Math.sqrt(1+g.s*g.s)+.0055*v*v)*h)/(v||1);p.vx*=k;p.vz*=k;p.v=v*k;
        p.x+=p.vx*h;p.z+=p.vz*h;p.y=this.ground(p.x,p.z);
        // снег ложится там, где лавина теряет скорость
        const lay=(p.v<9?(9-p.v)/9*.34:.006)*h+(p.y<.4?h*2:0),m=Math.min(p.mass,lay);p.mass-=m;this.lost+=m;
        if(p.y>.4)drop?.(p,m);if(p.v<.35&&this.t>p.wait+4)p.mass=Math.max(0,p.mass-h*.6);if(p.mass<1e-4)p.mass=0;
      }
    }
  }
  // Сила удара в точке: скорость снега, который сейчас её накрывает
  hit(x,z,R=4.5){let b=null;for(const p of this.lanes)if(p.mass>0&&p.v>2&&Math.hypot(p.x-x,p.z-z)<R&&(!b||p.v>b.v))b=p;return b;}
}
