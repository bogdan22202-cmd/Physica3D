import assert from 'node:assert/strict';
import {Winter} from '../js/winter.js';
import {rideUp,supportFloe} from '../js/rafting.js';

const w=new Winter(null,53);
for(const z of [-2,2])assert(w.detach({x:0,z,b:6,d:1,h:.15,vx:0,vz:-Math.sign(z)*3.2}));
for(let k=0;k<55;k++){w.stress(.05,()=>{});w.update(.05);}
const p=w.pieces.find(f=>f.over),q=p?.over;
assert(q&&q.y<7&&p.y>7,'нижняя плита должна погрузиться');
assert(Math.hypot(p.tx,p.tz)>.01&&Math.hypot(q.tx,q.tz)>.01);
const restored=new Winter(w.save(),53);
assert(restored.pieces.some(f=>f.over&&restored.pieces.includes(f.over)));
q.x+=10;
assert(!supportFloe(p,q,1/60));
w.update(.05);
assert(!p.over);
const a={x:0,z:0,mass:1,k2:1,h:.15,dx:.01,dz:0,spin:0,drift:true};
assert(!rideUp(a,{...a,x:2,dx:-.01},1,0,-1,0),'слабое касание');

w.stamp(0,0,0);
assert(w.packed(0,0));
w.snowfall(5,0);
assert.equal(w.filled(w.tracks[0]),0);
w.snowfall(25,1);
assert(w.filled(w.tracks[0])>.45);
const next=new Winter(w.save(),53);
assert(next.filled(next.tracks[0])>.45);
next.snowfall(26.5,1);
assert(!next.packed(0,0)&&!next.tracks.length);

// Противоположные потоки не должны протаскивать одну плиту сквозь другую.
for(const h of [.15,.18]){
  const river=new Winter(null,53);
  for(const z of [-2,2])river.detach({x:0,z,b:6,d:1,h,vx:0,vz:-Math.sign(z)*3.2});
  for(let i=0;i<240;i++){
    river.stress(.05,()=>{});river.update(.05);
    if(i<40)continue;
    const [left,right]=river.pieces;
    assert(left.z<right.z);
    assert(left.over===right||right.over===left);
  }
}

// До отрыва видна только часть разлома. Одна и та же геометрия берега
// не должна каждый раз давать одинаковую площадь отколовшейся плиты.
const areas=[];
for(const seed of [47,53,129,441]){
  const channel=new Winter(null,seed),grid=new Float32Array(4096);
  for(let i=0;i<1024;i++){
    const x=i%32-16,d=x<0?0:x===0?.22:1;
    grid.set([7-d,d,0,d?3.04:0],4*i);
  }
  let partial=false;
  for(let i=0;i<180&&!channel.pieces.length;i++){
    channel.shoreline(-16,-16,grid,.1);channel.stress(.1,()=>{});channel.update(.1);
    const all=channel.sheet.edges;
    const n=[...all].filter(e=>e.t<=channel.clock).length;
    if(n&&n<all.size&&!channel.holes.length)partial=true;
  }
  assert(partial&&channel.pieces.length&&channel.sheet.hair.length);
  areas.push(channel.pieces[0].area);
}
console.log('Площади льдин, м²',areas);
assert(Math.max(...areas)>1.25*Math.min(...areas));

// Добавочная глубина не усиливает подъём уже полностью погружённой плиты.
const submerged=new Winter(null,53);
submerged.detach({x:0,z:0,b:6,d:1,h:.18,vx:0,vz:0});
submerged.stress(.32,()=>{});
const body=submerged.pieces[0];
function upward(y){
  body.y=y;body.vy=0;body.still=0;
  submerged.update(.01);
  return body.vy;
}
const shallow=upward(6.9),deep=upward(6.6);
assert(shallow>0&&Math.abs(shallow-deep)<1e-6);
assert(deep<.01,'подъём ограничен объёмом вытесненной воды');

// Общие грани должны замкнуть три области по очереди без потери площади.
for(const seed of [47,53,129,441]){
  const sheet=new Winter(null,seed);
  const bank=Array.from({length:13},(_,i)=>[-.5,2-i/3]);
  const nodes=bank.concat(bank.slice().reverse().map(([,z])=>[.5,z]));
  assert(sheet.detach({x:0,z:0,b:6,d:1,h:.15,vx:0,vz:3},{nodes,count:13,nx:1,nz:0}));
  const stages=[];
  for(let i=0;i<65;i++){
    sheet.stress(.05,()=>{});
    if(sheet.holes.length!==stages.length)stages.push(sheet.holes.length);
  }
  assert.deepEqual(stages,[1,2,3]);
  assert.equal(sheet.pieces.length,3);
  for(const parts of [sheet.pieces,sheet.holes])
    assert(Math.abs(parts.reduce((a,p)=>a+p.area,0)-4)<1e-6);
}
