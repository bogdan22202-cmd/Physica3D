import {inside} from './fracture.js';

// Полигон опоры в горизонтальной плоскости. Учитываем и пересечения
// рёбер, когда ни одна вершина не попала внутрь второй плиты.
function footprint(p){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  return p.shape.map(([x,z])=>[p.x+c*x-s*z,p.z+s*x+c*z]);
}
export function contactPatch(p,q){
  const a=footprint(p),b=footprint(q),points=[];
  for(const t of a)if(inside(b,...t))points.push(t);
  for(const t of b)if(inside(a,...t))points.push(t);
  for(let i=0;i<a.length;i++){
    const [x,z]=a[i],[X,Z]=a[(i+1)%a.length],u=X-x,v=Z-z;
    for(let j=0;j<b.length;j++){
      const [r,s]=b[j],[R,S]=b[(j+1)%b.length],m=R-r,n=S-s,D=u*n-v*m;
      if(Math.abs(D)<1e-9)continue;
      const t=((r-x)*n-(s-z)*m)/D,f=((r-x)*v-(s-z)*u)/D;
      if(t>=0&&t<=1&&f>=0&&f<=1)points.push([x+t*u,z+t*v]);
    }
  }
  return points;
}

// Импульс направлен вверх для верхней плиты и вниз для нижней.
// Плечо относительно центра массы определяет крен каждой из них.
export function supportFloe(p,q,dt){
  if(Math.hypot(p.x-q.x,p.z-q.z)>p.r+q.r)return false;
  const points=contactPatch(p,q);
  if(!points.length)return false;
  const a=1/p.mass,b=1/q.mass,A=2*a/p.k2,B=2*b/q.k2;
  let impulse=0;
  // Первые сантиметры захода приходятся на сколотую кромку.
  p.ramp=Math.min(1,(p.ramp??1)+dt/.19);
  const height=p.h*p.ramp;
  for(let k=0;k<3;k++)for(const [x,z] of points){
    const u=x-p.x,v=z-p.z,m=x-q.x,n=z-q.z;
    const gap=p.y-p.tx*u-p.tz*v-height-(q.y-q.tx*m-q.tz*n);
    if(gap>.002)continue;
    const mass=1/(a+b+A*(u*u+v*v)+B*(m*m+n*n));
    const speed=p.vy-p.wx*u-p.wz*v-(q.vy-q.wx*m-q.wz*n);
    const j=Math.max(0,-speed)*mass;
    impulse+=j;
    p.vy+=j*a;q.vy-=j*b;
    p.wx-=j*A*u;p.wz-=j*A*v;q.wx+=j*B*m;q.wz+=j*B*n;
    const lift=Math.max(0,-gap)*mass*.68;
    p.y+=lift*a;q.y-=lift*b;
    p.tx-=lift*A*u;p.tz-=lift*A*v;q.tx+=lift*B*m;q.tz+=lift*B*n;
  }
  // При подъёме края часть веса давит на нижнюю плиту. Позиционная
  // коррекция сама не даёт импульса, поэтому учитываем и статическую нагрузку.
  // Ширина фактической области перекрытия по линии центров.
  const len=Math.hypot(p.x-q.x,p.z-q.z)||1;
  let lo=Infinity,hi=-Infinity;
  for(const [x,z] of points){
    const s=((x-p.x)*(p.x-q.x)+(z-p.z)*(p.z-q.z))/len;
    lo=Math.min(lo,s);hi=Math.max(hi,s);
  }
  const bearing=Math.min(1,(hi-lo)/Math.max(.05,Math.min(p.r,q.r)));
  // Доля опоры по поперечной ширине. При касании вершиной вес не
  // переносится целиком. На широкой опоре переходим к трению покоя.
  let left=Infinity,right=-Infinity;
  for(const [x,z] of points){
    const t=((z-p.z)*(p.x-q.x)-(x-p.x)*(p.z-q.z))/len;
    left=Math.min(left,t);right=Math.max(right,t);
  }
  p.bearing=Math.min(1,bearing*(right-left)/Math.max(.01,Math.sqrt(p.area)))*p.ramp;
  const load=p.mass*9.81*dt*p.bearing;
  if(impulse>0||load>0){
    const dx=q.dx-p.dx,dz=q.dz-p.dz;
    const friction=Math.min(1/(a+b),(.34*impulse+.31*load)/Math.max(.001,Math.hypot(dx,dz)));
    p.dx+=dx*friction*a;p.dz+=dz*friction*a;
    q.dx-=dx*friction*b;q.dz-=dz*friction*b;
    const ia=a/p.k2,ib=b/q.k2;
    const twist=(q.spin-p.spin)*Math.min(1,dt*5*bearing)/(ia+ib);
    p.spin+=twist*ia;q.spin-=twist*ib;
  }
  p.still=q.still=0;
  return true;
}

export function rideUp(a,b,x,z,nx,nz){
  if(a.held||b.held||a.over||b.over||!(a.drift||b.drift))return false;
  const u=x-a.x,v=z-a.z,m=x-b.x,n=z-b.z;
  const ra=u*nz-v*nx,rb=m*nz-n*nx;
  const closing=(b.dx-a.dx)*nx+(b.dz-a.dz)*nz+rb*b.spin-ra*a.spin;
  const invA=(1+ra*ra/a.k2)/a.mass,invB=(1+rb*rb/b.k2)/b.mass;
  // Сравниваем доступную энергию со стоимостью подъёма скошенного края.
  const cost=.065*9.81*Math.min(a.mass,b.mass)*Math.min(a.h,b.h);
  if(closing<=0||.5*closing*closing/(invA+invB)<cost)return false;
  const j=.72*closing/(invA+invB);
  a.dx+=nx*j/a.mass;a.dz+=nz*j/a.mass;a.spin+=ra*j/(a.k2*a.mass);
  b.dx-=nx*j/b.mass;b.dz-=nz*j/b.mass;b.spin-=rb*j/(b.k2*b.mass);
  const gap=(a.y-a.tx*u-a.tz*v)-(b.y-b.tx*m-b.tz*n);
  const upper=(Math.abs(gap)>.025?gap>0:a.mass<=b.mass)?a:b;
  upper.over=upper===a?b:a;upper.ramp=0;a.still=b.still=0;
  return true;
}

// Проницаемый затор. Берём поперечную ширину плиты и долю глубины,
// занятую льдом. В глубокой воде под ним остаётся свободный проход.
export function iceBars(pieces,N,world){
  const out=new Map(),L=world/N;
  for(const p of pieces){
    if(!p.drift||p.held||!(p.depth>.015)||(!p.stranded&&!p.over))continue;
    const speed=Math.hypot(p.dx,p.dz);
    if(speed>.55)continue;
    const width=Math.sqrt(p.area),height=p.h+(p.over?.h||0);
    const cover=Math.min(.92,width/L)*Math.min(1,.917*height/p.depth)*(1-speed/.55);
    if(cover<.035)continue;
    for(let axis=0;axis<2;axis++){
      const x=Math.floor((p.x+world/2)/L-(axis?0:.5));
      const z=Math.floor((p.z+world/2)/L-(axis?.5:0));
      if(x<0||x>=N-1||z<0||z>=N-1)continue;
      const key=(z*N+x)*2+axis,old=out.get(key);
      const top=Math.max(p.level+.035,p.y,old?.[0]??-Infinity);
      out.set(key,[top,Math.min(.92,cover+(old?.[1]||0))]);
    }
  }
  return out;
}
