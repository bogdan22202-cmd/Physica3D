// Дерево после рубки остаётся отдельным телом. Все координаты в метрах.
import {WORLD} from './island.js';
import {REACH,treeKey,treeYield,collideWall} from './manual.js';
export const MAX_TIMBER=64;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function fallingTree(t,y,yaw){
  return {id:treeKey(t),state:'fall',kind:t.kind||'fir',size:t.s,x:t.x,y,z:t.z,yaw,roll:t.r||0,angle:.045,omega:.24,length:(t.kind==='leaf'?4.8:t.kind==='palm'?6.4:7.2)*t.s,radius:.26*t.s,wood:treeYield(t),vx:0,vy:0,vz:0,pitch:0};
}
export function timberPoints(b){
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw),a=b.state==='log'||b.state==='carried'?Math.cos(b.pitch||0):Math.sin(b.angle),l=b.length*a;
  if(b.state==='fall'||b.state==='fallen')return [{x:b.x,z:b.z},{x:b.x+c*l*.5,z:b.z+s*l*.5},{x:b.x+c*l,z:b.z+s*l}];
  return [{x:b.x,z:b.z},{x:b.x-c*l*.5,z:b.z-s*l*.5},{x:b.x+c*l*.5,z:b.z+s*l*.5}];
}
export function splitTree(b){
  if(b.state!=='fallen')return [];
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw),n=Math.max(2,Math.min(3,Math.round(b.length/2.7))),length=Math.min(2.65,b.length*.92/n),pitch=Math.PI/2-b.angle,part=Math.floor(b.wood/n);
  return Array.from({length:n},(_,i)=>{const t=length*(i+.5);return {id:b.id+'/'+i,state:'log',x:b.x+c*t*Math.sin(b.angle),z:b.z+s*t*Math.sin(b.angle),y:b.y+t*Math.cos(b.angle)+b.radius,yaw:b.yaw,pitch,radius:Math.max(.14,b.radius*(1-i*.24)),length:length*.96,wood:i===0?b.wood-part*(n-1):part,vx:0,vy:0,vz:0};});
}
export function timberAxis(b){
  if(b.state==='fall'||b.state==='fallen')return {x:Math.cos(b.yaw)*Math.sin(b.angle),y:Math.cos(b.angle),z:Math.sin(b.yaw)*Math.sin(b.angle)};
  return {x:Math.cos(b.yaw)*Math.cos(b.pitch||0),y:Math.sin(b.pitch||0),z:Math.sin(b.yaw)*Math.cos(b.pitch||0)};
}
export function timberRay(b,o,d,reach=REACH){
  if(b.state==='carried'||b.state==='fall')return Infinity;
  const a=timberAxis(b),start=b.state==='fallen'?0:-b.length*.5,end=start+b.length;let best=Infinity;
  for(let q=start;q<=end+.01;q+=.22){const x=b.x+a.x*q-o.x,y=b.y+a.y*q-o.y,z=b.z+a.z*q-o.z,t=x*d.x+y*d.y+z*d.z;
    if(t>0&&t<reach&&Math.hypot(x-t*d.x,y-t*d.y,z-t*d.z)<b.radius+.22)best=Math.min(best,t);
  }return best;
}
export function stepTimber(b,dt,samples,walls=[]){
  if(b.state==='carried'||!samples||!dt)return false;
  const [mid,a,z]=samples;if(!mid||!a||!z)return false;
  let changed=false;
  if(b.state==='fall'){
    if(b.airborne){
      b.vy-=9.81*dt;
      const next={x:b.x+b.vx*dt,z:b.z+b.vz*dt,y:b.y};
      for(const wall of walls)collideWall(b,next,{...wall,radius:wall.radius+b.radius});
      b.x=next.x;b.z=next.z;b.y+=b.vy*dt;
      b.angle=Math.min(1.52,b.angle+dt*b.omega);
      if(b.vy>0||b.y>mid.g+b.radius)return true;
      b.airborne=false;b.vx=b.vy=b.vz=0;
    }
    // Вращение ствола вокруг основания под действием тяжести. Верх прекращает падение при контакте с землёй.
    const stop=clamp(Math.acos(clamp((z.g-mid.g)/Math.max(.1,b.length),-.35,.8)),.25,1.95);
    b.y=mid.g; b.omega+=dt*(14.715/b.length)*Math.sin(b.angle);b.omega=Math.min(3.4,b.omega);b.angle+=dt*b.omega;
    if(b.angle>=stop){b.angle=stop;b.omega=0;b.state='fallen';changed=true;}
    return changed;
  }
  if(b.state==='fallen'){
    // У дерева координаты заданы у комля, у бревна — в центре.
    // Переносим целый ствол, сохраняя возможность распилить его после паводка.
    if(a.d<=b.radius*.95&&b.y<=mid.g+.05&&Math.hypot(b.vx,b.vz)<.025){
      b.y=mid.g;return false;
    }
    const half=b.length*.5,span=half*Math.sin(b.angle);
    const body={...b,state:'log',x:b.x+span*Math.cos(b.yaw),z:b.z+span*Math.sin(b.yaw),
      y:b.y+half*Math.cos(b.angle)+b.radius,pitch:Math.PI/2-b.angle};
    const moving=stepTimber(body,dt,[a,mid,z],walls);
    b.angle=Math.PI/2-body.pitch;b.yaw=body.yaw;
    b.x=body.x-half*Math.sin(b.angle)*Math.cos(b.yaw);
    b.z=body.z-half*Math.sin(b.angle)*Math.sin(b.yaw);
    b.y=Math.max(mid.g,body.y-b.radius-half*Math.cos(b.angle));
    b.vx=body.vx;b.vy=body.vy;b.vz=body.vz;
    return moving;
  }
  const wet=mid.d>b.radius*.95, floor=mid.g+b.radius, floating=mid.g+mid.d-b.radius*.20;
  const support=wet?Math.max(floor,floating):floor;
  const floorA=a.g+b.radius,floorB=z.g+b.radius,ya=wet?Math.max(floorA,a.g+a.d-b.radius*.20):floorA,yb=wet?Math.max(floorB,z.g+z.d-b.radius*.20):floorB;
  const pitch=clamp(Math.atan2(yb-ya,b.length),-.65,.65),level=Math.max(support,(ya+yb)*.5);
  b.pitch+=(pitch-b.pitch)*(1-Math.exp(-dt*4));const fly=!wet&&b.y>level+.06;if(fly){b.vy-=9.8*dt;b.y+=b.vy*dt;if(b.y<=level){b.y=level;b.vy=b.vy<-2.5?-b.vy*.2:0;}}else{b.vy+=(level-b.y)*dt*20;b.vy*=Math.exp(-dt*5);b.y+=b.vy*dt;}if(b.y<mid.g+b.radius*.8){b.y=mid.g+b.radius*.8;b.vy=Math.max(0,b.vy);}
  const slope=(z.g-a.g)/b.length,slide=wet?0:Math.abs(slope)>.18?-Math.sign(slope)*Math.min(2,(Math.abs(slope)-.18)*3):0;
  const vx=wet?mid.vx*.85:Math.cos(b.yaw)*slide,vz=wet?mid.vz*.85:Math.sin(b.yaw)*slide,ax=Math.cos(b.yaw),az=Math.sin(b.yaw);
  // Поперёк бревно катится легко, вдоль ползёт с трением; в полёте не тормозит
  if(wet){const drag=1-Math.exp(-dt*2.3*clamp(.24/b.radius,.4,1.5));b.vx+=(vx-b.vx)*drag;b.vz+=(vz-b.vz)*drag;}
  else if(!fly){let u=b.vx*ax+b.vz*az,w=-b.vx*az+b.vz*ax;u+=(slide-u)*(1-Math.exp(-dt*5));w*=Math.exp(-dt*1.5);if(Math.abs(w)<.05)w=0;b.vx=u*ax-w*az;b.vz=u*az+w*ax;b.spin=(b.spin||0)+w*dt/b.radius;}
  const old={x:b.x,z:b.z},limit=WORLD*.49;b.x=clamp(b.x+b.vx*dt,-limit,limit);b.z=clamp(b.z+b.vz*dt,-limit,limit);
  const moved={x:b.x,z:b.z,y:b.y-b.radius};for(const wall of walls)collideWall(old,moved,{...wall,radius:wall.radius+b.radius});
  if(moved.x!==b.x)b.vx=0;if(moved.z!==b.z)b.vz=0;b.x=moved.x;b.z=moved.z;
  if(wet){const diff=(z.vx-a.vx)*Math.sin(b.yaw)-(z.vz-a.vz)*Math.cos(b.yaw);b.yaw-=clamp(diff/b.length,-.65,.65)*dt;}
  return Math.hypot(b.vx,b.vz)>.025||Math.abs(b.vy)>.025;
}
