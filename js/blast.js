import {solids,rayBox} from './build.js';
// Игровая энергия относительно стандартного удара. Радиус растёт как кубический корень.
import {fromRock, MAX_STONES, radius, half} from './stones.js';
export function blast(x,y,z,cell,energy=1){
  const power=Math.max(.125,Math.min(4,Number(energy)||1)), scale=Math.cbrt(power);
  return {x,y,z,power,radius:Math.max(4.5*cell,60*scale),depth:23*scale,
    dx:1,dz:0,stretch:1,angle:Math.PI/2,time:-.01,radial:true};
}
export function strength(m,d){
  return Math.max(0,1-d/(2.5*m.radius))**2*Math.cbrt(m.power||1);
}
function kick(b,m,k){
  const angle=Math.atan2(b.z-m.z,b.x-m.x),v=32*k/Math.sqrt(Math.max(.7,b.s));
  (m.launched ||= new WeakSet()).add(b);
  b.state='move';b.still=0;
  b.vx+=Math.cos(angle)*v;b.vz+=Math.sin(angle)*v;b.vy+=v*.8;
}
// Вызывается один раз при пересечении фронта, в том числе при длинном кадре.
export function shock(sim,m,rocks,reach){
  const last=m.passed??-1;
  if(reach<=last)return;
  // Высокий уступ и камень на уровне удара встречают фронт в разное время.
  const distance=(p,y=p.y)=>Math.hypot(p.x-m.x,p.z-m.z,Number.isFinite(y)&&y>-900?y-m.y:0);
  const crossed=d=>d>last&&d<=reach;
  let changed=false;
  for(const b of sim.stones){
    const d=distance(b);
    if(!crossed(d)||b.state==='carried'||m.launched?.has(b))continue;
    const k=strength(m,d)*transmission(m,b);
    if(k>.06){kick(b,m,k);changed=true;}
  }
  if(!m.nearby){
    m.nearby=[];
    for(let i=0;i<sim.nRocks&&i<rocks.length;i++){
      const t=rocks[i],d=distance(t,sim.rockPos?.[4*i+2]);
      if(d<2.5*m.radius&&strength(m,d)>.1)m.nearby.push({t,i,d});
    }
    m.nearby.sort((a,b)=>b.d-a.d);
  }
  let taken=false;
  while(m.nearby.length&&m.nearby.at(-1).d<=reach){
    const {t,i,d}=m.nearby.pop(),id=sim.rockIds[i];
    if(sim.taken.has(id)||sim.stones.length>=MAX_STONES-8)continue;
    const y=sim.rockPos?.[4*i+2],b=fromRock(t,'s'+id,y>-900?y:m.y);
    const impulse=strength(m,d)*transmission(m,b);if(impulse<=.1)continue;
    kick(b,m,impulse);sim.taken.add(id);sim.stones.push(b);taken=changed=true;
  }
  if(taken)sim.syncTaken();
  if(changed)sim.stonesVersion++;
  for(const p of [...sim.parts]){
    const d=distance(p);
    if(!crossed(d))continue;
    const k=strength(m,d)*transmission(m,p),resistance=p.mat==='rock'?.8:p.mat==='log'?.48:.29;
    if(k>resistance){
      const v=k*30/Math.max(d,.1);
      sim.removePart(p,{vx:(p.x-m.x)*v,vz:(p.z-m.z)*v});
      changed=true;
    }
  }
  if(changed)sim.markManual();
  m.passed=reach;
}
// Отдельные камни получают долю объёма центральной клетки вместо той же доли вала.
let serial=0;
export function chips(sim,m,ground,loose,cell){
  m.serial=++serial;
  const cut=Math.min(ground+26,m.depth*.8)-loose;
  if(!(cut>0)||m.y-ground>m.radius*.4)return 0;
  let volume=0;
  const count=Math.min(12,MAX_STONES-sim.stones.length);
  for(let i=0;i<count;i++){
    const a=i*2.39996,j=(i*7%13)/13,r=m.radius*(.12+.34*j);
    const b=fromRock({x:m.x+r*Math.cos(a),z:m.z+r*Math.sin(a),
      s:(.65+j*1.1)*Math.cbrt(m.power||1),sx:1,sy:.85,sz:1.1,r:a,k:i%5},
      'chip'+Date.now()+'.'+m.serial+'.'+i,ground+1+j*2);
    const size=3.5*radius(b)**2*half(b);
    if(volume+size>cut*cell*cell)continue;
    volume+=size;kick(b,m,.57+.54*j);
    sim.stones.push(b);
  }
  if(volume)sim.stonesVersion++;
  return volume/(cell*cell);
}

// Оцениваем экранирование по рельефу до выемки кратера.
// Часть импульса огибает препятствие. Стена не экранирует саму себя.
export function transmission(m,p,y=p.y){
  const s=m.shield;
  if(!s)return 1;
  const dx=p.x-m.x,dz=p.z-m.z,dy=(Number.isFinite(y)?y:m.y)-m.y;
  const d=Math.hypot(dx,dz);
  let k=1;
  for(let l=s.L;l<d-s.L*.5;l+=s.L*.75){
    const t=l/d,x=Math.floor((m.x+dx*t)/s.L)+s.i,z=Math.floor((m.z+dz*t)/s.L)+s.j;
    if(x<0||z<0||x>=s.size||z>=s.size)continue;
    const over=s.surface[4*(x+z*s.size)]-(m.y+1+dy*t);
    if(over>0)k=Math.min(k,.16+.84*Math.exp(-over*.26));
  }
  if(d>1&&s.walls.length){
    const o={x:m.x,y:m.y+1,z:m.z},dir={x:dx/d,y:dy/d,z:dz/d};
    for(const w of s.walls)if(w.part!==p&&rayBox(w.box,o,dir,d-.2)){
      k*=w.part.mat==='rock'?.32:.61;
      break;
    }
  }
  return k;
}
export function shield(m,parts,surface,size,L,i,j){
  const walls=[];
  for(const part of parts){
    if(!['panel','door','dam'].includes(part.kind)||Math.hypot(part.x-m.x,part.z-m.z)>2.5*m.radius)continue;
    for(const box of solids(part))walls.push({box,part});
  }
  m.shield={walls,surface,size,L,i,j};
}
