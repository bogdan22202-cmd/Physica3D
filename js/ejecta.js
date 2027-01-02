// Толщина порции в метрах на клетку. Объём равен толщине × L².
// Движение по параболе до первого пересечения с исходным рельефом.
const gravity=9.81;
export function launch(m, size, L, soil, surface){
  const packets=[];
  for(let i=0;i<size*size;i++){
    const k=4*i, amount=soil[k+3];
    if(!(amount>0))continue;
    const x=i%size,z=Math.floor(i/size),y=surface[k]+.1;
    const clay=soil[k],sand=soil[k+1],stone=soil[k+2];
    const phase=(i*.61803398875%1)*2*Math.PI;
    const n=size>128?4:8;
    for(let j=0;j<n;j++){
      const angle=phase+j*2*Math.PI/n;
      const bias=m.radial?0:.35*Math.cos(m.angle);
      const dx=Math.cos(angle)+bias*m.dx,dz=Math.sin(angle)+bias*m.dz;
      const f=(i*.217+j*.419)%1;
      const speed=Math.sqrt(gravity*m.radius)*(.51+.24*f+.09*sand-.075*stone);
      const vx=dx*speed,vz=dz*speed,vy=speed*(.85+.62*((i*.381+j*.73)%1));
      const interval=Math.min(.15,L/(2*Math.hypot(vx,vz)));
      let dest=i,time=0;
      for(let t=interval;t<=18;t+=interval){
        const a=Math.round(x+vx*t/L),b=Math.round(z+vz*t/L);
        if(a<0||a>=size||b<0||b>=size)break;
        dest=b*size+a;time=t;
        if(y+vy*t-gravity*t*t*.5<=surface[4*dest]){
          // Уточняем первый контакт внутри шага, включая вход в стену.
          let lo=t-interval,hi=t;
          for(let step=0;step<9;step++){
            const mid=(lo+hi)*.5;
            const cell=Math.round(z+vz*mid/L)*size+Math.round(x+vx*mid/L);
            if(y+vy*mid-gravity*mid*mid*.5<=surface[4*cell]){
              hi=mid;dest=cell;
            }else lo=mid;
          }
          time=hi;
          break;
        }
      }
      packets.push({x,z,y,vx,vy,vz,time,dest,clay,sand,stone,amount:amount/n});
    }
  }
  return packets.sort((a,b)=>a.time-b.time);
}

// Возвращаем материал ровно один раз, суммируя состав по объёму.
export function settle(f,age){
  const data=f.data;
  data.fill(0);
  while(f.index<f.packets.length && f.packets[f.index].time<=age){
    const p=f.packets[f.index++],k=p.dest*4;
    data[k]+=p.amount*p.clay;data[k+1]+=p.amount*p.sand;
    data[k+2]+=p.amount*p.stone;data[k+3]+=p.amount;
  }
}

// В снимок попадают только ещё не зачисленные порции. Координаты
// привязаны к исходной сетке, поэтому сохраняем и её разрешение.
export function saveFlights(sim){
  return (sim.flights||[]).map(f=>({
    x:f.x,z:f.z,size:f.size,N:sim.N,age:sim.time-f.start,
    next:f.next,packets:f.packets.slice(f.index)
  }));
}
export function regridFlight(f,N){
  if(f.N===N)return f;
  const scale=N/f.N;
  const x=Math.floor(f.x*scale),z=Math.floor(f.z*scale);
  const size=Math.min(N,Math.ceil(f.size*scale)+1);
  const ox=Math.min(x,N-size),oz=Math.min(z,N-size);
  const packets=f.packets.map(p=>{
    const dx=Math.floor((f.x+p.dest%f.size+.5)*scale)-ox;
    const dz=Math.floor((f.z+Math.floor(p.dest/f.size)+.5)*scale)-oz;
    return {...p,x:(f.x+p.x+.5)*scale-.5-ox,z:(f.z+p.z+.5)*scale-.5-oz,
      dest:dz*size+dx,amount:p.amount*scale*scale};
  });
  return {...f,x:ox,z:oz,N,size,packets};
}
