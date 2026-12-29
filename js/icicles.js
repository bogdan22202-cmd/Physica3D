// Сосульки под крышами: где висят, как срываются и падают. Числа без картинки: рисуют hydro.js (висят) и ice-build.js (падают).
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const MAX_DROPS=90;
export const hangs=p=>p.kind==='deck'&&p.y-(p.g??p.y)>=1.4;
// Длина с учётом сбитых: bare 1 только что сбили, 0 отросли заново.
export function hangers(p,decks,ice){
  const L=[],k=ice*(1-(p.bare||0));if(k<.05||!hangs(p))return L;
  for(const [x,z] of [[1,0],[-1,0],[0,1],[0,-1]]){
    if(decks.some(q=>q!==p&&Math.abs(q.y-p.y)<.4&&Math.abs(q.x-p.x-2*x)<.3&&Math.abs(q.z-p.z-2*z)<.3))continue;
    for(let i=0;i<9;i++){
      const e=p.mat==='snow'?1.17:1.09,r=Math.abs(Math.sin((p.x*7.3+p.z*3.1+x*5.7+z*9.9+i*2.39)*43.7))%1;if(r<.12)continue;
      const u=-.94+i*.23+.08*r;L.push({x:p.x+x*e+z*u,z:p.z+z*e+x*u,y:p.y-.07,len:k*(.10+.52*r*r),w:.018+.030*r*k,nx:x});
    }
  }
  return L;
}
// Какую крышу с сосульками видит луч: сосульки тонкие, поэтому целимся с запасом.
export function aimIcicle(parts,ice,o,d,reach){
  const decks=parts.filter(p=>p.kind==='deck');let best=null;
  for(const p of decks){
    if(!hangs(p)||Math.hypot(p.x-o.x,p.z-o.z)>reach+2)continue;
    for(const h of hangers(p,decks,ice)){
      if(h.len<.05)continue;const x=h.x-o.x,z=h.z-o.z,y=h.y-h.len*.5-o.y,t=x*d.x+y*d.y+z*d.z;
      if(t<.2||t>reach||best&&t>best.d)continue;
      if(Math.hypot(x-t*d.x,z-t*d.z)<.14&&Math.abs(y-t*d.y)<h.len*.5+.1)best={p,h,d:t};
    }
  }
  return best;
}
export class Icicles{
  constructor(){this.drops=[];}
  // Сорвать всё с одной крыши. from: место удара, от него срыв бежит вдоль края.
  knock(p,decks,ice,from){
    const L=hangers(p,decks,ice).filter(h=>h.len>.04);if(!L.length)return 0;
    for(const h of L)this.drops.push({...h,vy:0,vx:0,vz:0,wait:from?.05+.13*Math.hypot(h.x-from.x,h.z-from.z)*(.7+.6*Math.random()):Math.random()*.4,tilt:0,spin:(Math.random()-.5)*1.6,yaw:Math.random()*6.28,p});
    if(this.drops.length>MAX_DROPS)this.drops.splice(0,this.drops.length-MAX_DROPS);
    p.bare=1;return L.length;
  }
  // floor(d) высота опоры под сосулькой; on('land'|'pass', d)
  step(dt,floor,on){
    if(!this.drops.length||!(dt>0))return;
    for(const d of this.drops){
      if((d.wait-=dt)>0)continue;
      d.vy-=9.81*dt;d.y+=d.vy*dt;d.tilt+=d.spin*dt;
      const f=floor(d);if(!Number.isFinite(f)){d.dead=true;continue;}
      on?.('pass',d);if(d.y-d.len<=f){d.dead=true;d.y=f;on?.('land',d);}
    }
    this.drops=this.drops.filter(d=>!d.dead);
  }
  // На морозе сосульки отрастают за несколько минут. true: пора перерисовать.
  grow(parts,dt,temp){
    let step=false;
    for(const p of parts)if(p.bare>0){const was=p.bare;p.bare=clamp(was-dt*(temp<3?1/260:0),0,1);if(Math.floor(was*8)!==Math.floor(p.bare*8))step=true;}
    return step;
  }
}
