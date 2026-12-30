// Крупная фракция уже учтена в сетке грунта. Тела дают вращение,
// контакты и временную преграду, второй раз массу в воду не добавляем.
import {broken,pieceAt} from './dike.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const LIMIT=40;
// Коэффициенты подобраны для игры. Каналы карты: глина, песок, галька, твёрдость.
export function formation([clay,sand,gravel,hard],depth,wet,slope,rockfall=false){
  const rock=clamp(1-depth/3.8,0,1)*clamp((slope-.32)/.4,0,1)*(1-sand);
  const cohesive=clamp(.22+.76*clay-.21*sand-.16*gravel,0,1);
  const solid=rockfall?rock:0;
  const bond=cohesive*(1-.68*wet*wet);
  const slab=Math.min(1.3+8*bond,depth*(1.1+bond));
  const block=(5+8*hard)*solid*(1-.24*wet);
  return {maxR:Math.max(block,slab),stone:block>slab?solid:0,hard,
    strength:3+3*bond+solid*(3+5*hard)*(1-.32*wet),
    density:1.55+.45*wet+solid*(.75+.45*hard-.45*wet)};
}
export function release(s,ground,soil,wet,rand=Math.random,material=null){
  const bodies=[];
  for(let j=0;j<18;j++){
    const u=(Math.floor(j/3)+rand())/6*1.34-.67;
    const v=(j%3+rand())/3*1.32-.66;
    const x=s.x+s.dx*u*s.a-s.dz*v*s.b,z=s.z+s.dz*u*s.a+s.dx*v*s.b;
    const depth=soil(x,z),moist=clamp(typeof wet==='function'?wet(x,z):wet,0,1);
    const slope=Math.hypot(ground(x+5,z)-ground(x-5,z),ground(x,z+5)-ground(x,z-5))/10;
    const geo=material?formation(material(x,z),depth,moist,slope,s.rockfall):null;
    const roll=rand();
    let r=geo?geo.maxR*(.36+.64*roll**1.6):Math.min(1.2+roll*2.55,depth*1.6);
    if(geo)for(const p of bodies)r=Math.min(r,Math.hypot(x-p.x,z-p.z)-p.r-.12);
    if(r<.42||ground(x,z)<2)continue;
    const delay=(.15+(u+.67)*1.45+Math.abs(v)*3.6+rand()*.5)*(1.12-.25*moist);
    bodies.push({...geo,x,z,r,delay,wet:moist,angle:rand()*6.28,vx:0,vz:0,age:0,wear:0,hit:0,rest:0});
  }
  return bodies;
}
export const mass=b=>b.r**3*(b.density??1);
export function contact(a,b){
  const x=b.x-a.x,z=b.z-a.z,d=Math.hypot(x,z),gap=(a.r+b.r)*.91-d;
  if(gap<=0||Math.abs(a.y-b.y)>a.r+b.r)return;
  const nx=d?x/d:1,nz=d?z/d:0,k=mass(b)/(mass(a)+mass(b));
  const impulse=Math.max(0,(a.vx-b.vx)*nx+(a.vz-b.vz)*nz);
  for(const [p,f] of [[a,-k],[b,1-k]]){
    p.x+=gap*f*nx;p.z+=gap*f*nz;
    p.vx+=1.12*f*impulse*nx;p.vz+=1.12*f*impulse*nz;
    p.hit=Math.max(p.hit,Math.abs(f)*impulse);
  }
}
function block(p,wall){
  if(wall.kind==='pump'||wall.open||p.y-p.r*.65>=wall.crest)return;
  const dx=wall.b.x-wall.a.x,dz=wall.b.z-wall.a.z;
  const t=clamp(((p.x-wall.a.x)*dx+(p.z-wall.a.z)*dz)/(dx*dx+dz*dz||1),0,1);
  const x=wall.a.x+dx*t,z=wall.a.z+dz*t;
  const d=Math.hypot(p.x-x,p.z-z);
  if(d>=p.r||broken(wall,pieceAt(wall,x,z)))return;
  const nx=d?(p.x-x)/d:1,nz=d?(p.z-z)/d:0;
  const vn=Math.min(0,p.vx*nx+p.vz*nz);
  p.x=x+p.r*nx;p.z=z+p.r*nz;p.hit=Math.max(p.hit,-vn);
  p.vx-=1.08*vn*nx;p.vz-=1.08*vn*nz;
}
export function advance(bodies,dt,ground,walls=[]){
  for(let left=dt;left>1e-8;left-=1/40){
    const h=Math.min(left,.025);
    for(const p of bodies){
      p.delay-=h;if(p.delay>0)continue;
      const {x,z,r}=p;
      const dx=(ground(x-r,z)-ground(x+r,z))/(2*r),dz=(ground(x,z-r)-ground(x,z+r))/(2*r);
      const airborne=(p.lift||0)>.002;
      const g=airborne?0:9.81/(1+dx*dx+dz*dz);
      p.vx+=dx*g*h;p.vz+=dz*g*h;
      const speed=Math.hypot(p.vx,p.vz);
      const friction=.43-.29*p.wet+.065*(p.stone||0);
      const k=airborne?1:Math.max(0,1-g*h*friction/Math.max(speed,.0001))/(1+h*.105*speed/r);
      p.vx*=k;p.vz*=k;p.x+=p.vx*h;p.z+=p.vz*h;
      if(speed*k>.15)p.yaw=Math.atan2(p.vz,p.vx);
      p.angle+=speed*k*h*.72/r*(1-.48*(p.stone||0));p.age+=h;p.hit=0;
      p.g=ground(p.x,p.z);
      if(p.stone>.2){
        const prev=p.y??(ground(x,z)+r*.55);
        const base=p.g+r*.55;
        p.vy=(p.vy||0)-9.81*h;
        p.lift=Math.max(0,prev+p.vy*h-base);
        if(!p.lift){
          const support=(base-(prev-(p.prevLift||0)))/h;
          const impact=Math.max(0,support-p.vy);
          p.hit=impact;
          p.vy=support+(impact>2?impact*.17:0);
        }
        p.prevLift=p.lift;
      }
      p.y=p.g+r*.55+(p.lift||0);
    }
    for(let i=0;i<bodies.length;i++){
      const a=bodies[i];if(a.delay>0)continue;
      for(let j=0;j<i;j++)if(bodies[j].delay<=0)contact(a,bodies[j]);
    }
    const kids=[];
    for(const p of bodies){
      if(p.delay>0)continue;
      for(const w of walls)block(p,w);
      p.g=ground(p.x,p.z);p.y=p.g+p.r*.55+(p.lift||0);
      const speed=Math.hypot(p.vx,p.vz);
      p.rest=speed<.65&&!p.lift?p.rest+h:0;
      const stone=p.stone||0;
      p.wear+=h*(.009+.008*p.wet+speed*.0015)*(1-.74*stone);
      // На исходе события визуальные обломки плавно переходят в рельеф.
      p.wear=Math.max(p.wear,clamp((p.age-58)/10,0,1));
      if(p.hit>(p.strength??4.5)&&p.r>1.42&&bodies.length+kids.length<LIMIT){
        const child={...p},r=p.r;
        const nx=speed?-p.vz/speed:0,nz=speed?p.vx/speed:1;
        for(const b of [p,child]){
          const f=b===p?-.4:.6;
          b.lift=b.prevLift=b.vy=0;delete b.lastX;delete b.lastZ;
          b.r=r*Math.cbrt(b===p?.6:.4);
          b.x+=nx*f*r*1.48;b.z+=nz*f*r*1.48;
          b.vx+=nx*f*2;b.vz+=nz*f*2;b.angle+=f;
          for(const w of walls)block(b,w);
          b.y=ground(b.x,b.z)+b.r*.55;
        }
        kids.push(child);
      }
    }
    bodies.push(...kids);
    for(let i=bodies.length-1;i>=0;i--)if(bodies[i].wear>=1)bodies.splice(i,1);
  }
}
export const size=p=>p.r*Math.min(1,p.age*2,Math.max(0,(1-p.wear)*3));
export function jams(bodies){
  return bodies.filter(p=>p.rest>.35&&size(p)>.48).map(p=>{
    const s=size(p);
    return {x:p.x,z:p.z,y:p.g+s*.55,g:p.g,s,sx:1.2,sy:.8,sz:1.2,state:'rest'};
  });
}

// Ограничиваем число пятен на мобильных устройствах.
export function contacts(bodies){
  return bodies.filter(p=>size(p)>.65).sort((a,b)=>size(b)-size(a)).slice(0,16)
    .map(p=>[p.x,p.z,size(p),1/(1+(p.lift||0)/size(p))]);
}
