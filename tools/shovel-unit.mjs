import assert from 'node:assert/strict';
import {Earth, STEP, CAP, WALL, LOAD, SIDE, RADIUS} from '../js/earth.js';
import {Sim} from '../js/sim.js';
import {copyManual} from '../js/manual.js';
import {partBack} from '../js/build.js';

const volume=e=>[...e.cells.values()].reduce((a,b)=>a+b,0);
for (const [x,z] of [[0,0],[-600.341,-1165.817],[2111.034,78.12],[-.125,.125]]) {
  const e=new Earth(), stock=copyManual().stock;
  assert.equal(stock.soil,0);
  assert(!e.move(x,z,stock,true));
  for(let n=1;n<=3;n++){
    assert(e.move(x,z,stock,false));
    assert.equal(volume(e),-n*LOAD);
    assert.equal(stock.soil,n);
  }
  assert(e.at(x,z)<-.24);
  assert.equal(e.at(x+RADIUS+STEP,z),0);
  const saved=copyManual(structuredClone({earth:e.save(),stock}));
  const again=new Earth(saved.earth);
  assert.equal(again.at(x,z),e.at(x,z));
  assert.equal(saved.stock.soil,3);
  const tex={image:{data:new Uint8Array(4*SIDE*SIDE)}};
  again.upload(tex,{set(){}},x,z);
  assert(tex.image.data.some((v,i)=>i%4===1 && v===255));
  for(let n=0;n<3;n++) assert(again.move(x+3,z,saved.stock,true));
  assert.equal(volume(again),0);
  assert(again.at(x+3,z)>.24);
  assert.equal(saved.stock.soil,0);
  for(let n=0;n<3;n++) assert(e.move(x,z,stock,true));
  assert.equal(e.at(x,z),0);
  assert(e.cells.size>0,'след лопаты сохраняется после засыпки');
}
const e=new Earth(),stock={soil:0};
for(let i=0;i<CAP;i++)assert(e.move(i*2,0,stock,false));
assert(!e.move(0,5,stock,false));assert.equal(stock.soil,CAP);
while(e.move(0,5,stock,true)){}
assert(e.at(0,5)<=1.2);
assert.equal(volume(e),-stock.soil*LOAD);
const sim={wood:0,stock:{soil:WALL-1}},wall={kind:'panel',mat:'earth'};
assert(!Sim.prototype.pay.call(sim,wall));assert.equal(sim.stock.soil,WALL-1);
sim.stock.soil++;assert(Sim.prototype.pay.call(sim,wall));
assert.equal(sim.stock.soil,0);assert.equal(partBack(wall),0);
console.log('OK: лопата, перенос, высота, трава, сохранение, земляная стена');

{
  const pits=new Earth(), bag={};
  for(const x of [0,4]) for(let n=0;n<3;n++) assert(pits.move(x,0,bag,false));
  const water=x=>pits.at(x,0,pits.water);
  pits.flood(0,0,()=>0,x=>x<=-.5?.28:0);
  assert(Math.abs(pits.at(0,0)+water(0)-.28)<.006,'по канаве приходит вода');
  assert.equal(water(4),0,'отдельная яма сухая');
  pits.flood(0,0,()=>0,()=>.5);
  assert.equal(water(4),-pits.at(4,0),'под водой меняется глубина');
  pits.flood(0,0,()=>0,()=>0);
  assert.equal(pits.water.size,0);
}

{
  const e=new Earth(), bag={}, flat=()=>0, sand=()=>true;
  for(let i=0;i<6;i++) e.move(0,0,bag,false);
  const start=e.at(0,0);
  assert(!e.settle(.2,0,0,flat,flat,()=>false));
  assert.equal(e.at(0,0),start);
  const loose=new Earth(e.save());
  for(let i=0;i<40;i++)loose.settle(.2,0,0,flat,flat,sand);
  assert(loose.at(0,0)>start && loose.at(0,0)<0);
  assert.equal(volume(loose),-6*LOAD);
  assert.equal(bag.soil,6);
  assert.equal(loose.settle(.2,0,0,flat,flat,sand),false);
  loose.flood(0,0,()=>3,()=>.15,()=>0);
  assert(Math.abs(loose.at(0,0,loose.water)+.15)<.001,'морская вода не возникает выше берега');
  console.log('Песок',start,loose.at(0,0),volume(loose));
}

import {bins,rocks,soils,spend,layerAt} from '../js/geology.js';
{
  const soil=[.6,.1,.1,.2];
  assert.deepEqual([0,.5,1.25,1.9,2].map(d=>layerAt(0,0,d,2,soil).key),['loam','clay','clay','gravel','lime']);
  assert.equal(layerAt(0,0,0,1,[0,1,0,0]).key,'sand');
  assert.equal(layerAt(0,0,3,3,[0,0,0,1]).key,'basalt');
  const stock={soil:1,stone:3};
  bins(stock);bins(stock,rocks);
  assert.equal(stock.loam,1);assert.equal(stock.rock,3);
  const ground=new Earth([]);
  for(const m of soils.slice(1))assert(ground.move(0,0,stock,false,0,m));
  const pit=ground.at(0,0);
  for(const m of soils.slice(1))assert(ground.move(0,0,stock,true,0,m));
  assert.equal(ground.at(0,0),0);
  const data=structuredClone(ground.save()), restored=new Earth(data);
  for(const m of soils.slice(1).reverse()){
    assert.equal(restored.cover(0,0),m);
    assert(restored.move(0,0,stock,false,0,soils[0]));
    assert.equal(stock[m.key],1);
  }
  assert.equal(restored.at(0,0),pit);
  assert.equal(new Earth(data).cover(0,0).key,'gravel');
  assert.equal(restored.cover(0,0),null);
  assert(!restored.move(4,0,stock,false,0,soils[0],()=>.01));
  assert.equal(stock.soil,4);
  assert(spend(stock,4));
  assert.equal(bins(stock).length,0);
  assert(spend(stock,2,rocks));assert.equal(stock.rock,1);
  console.log('OK: пласты, насыпь, старый запас, склад, оплата');
}

{
  const e=new Earth(), s={soil:1,sand:1};
  const sandUnits=g=>[...g.fill.values()].reduce((n,a)=>n+a.reduce((v,id,i)=>v+(i%2===0&&id===1?a[i+1]:0),0),0);
  assert(e.move(0,0,s,true,0,soils[1]));
  assert(e.move(.25,0,s,false,0,soils[1],()=>2,()=>soils[0]));
  assert.equal(sandUnits(e),39);
  assert.equal(s.sand*LOAD,57);
  assert.equal(s.loam*LOAD,39);
  const g=new Earth(structuredClone(e.save())),bag=copyManual({stock:s}).stock;
  assert(g.move(3,0,bag,true,0,soils[1]));
  assert.equal(sandUnits(g),LOAD);
  assert.equal(bag.sand,0);
  assert(g.move(4,0,bag,true,0,soils[0]));
  assert.equal(bag.soil,0);
  assert.equal(volume(g),LOAD);
  assert(!g.move(4,0,bag,true,0,soils[0]));
  const b={soil:CAP-1/LOAD};
  assert(g.move(6,0,b,false));
  assert.equal(b.soil,CAP);
  assert.equal(volume(g),LOAD-1);
  const mix={soil:8,sand:57/96,clay:7+39/96};
  assert(spend(mix,8));
  assert.equal(bins(mix).length,0);
  console.log('OK: песок 57 + 39 = 96, частичные порции, сохранение и оплата');
}
