import assert from 'node:assert/strict';
import { Sim } from '../js/sim.js';
import { coast, waveSound, DRAIN, GAP } from '../js/tsunami.js';
import { WORLD } from '../js/island.js';

// Островок на луче у края карты. Старый центр импульса -2463 был уже на суше.
const ground = (x,z) => Math.hypot(x,z)<1500 || (Math.abs(z)<100 && x<2500 && x>2350) ? 2 : -46;
for (const [x,z] of [[1,0],[0,0],[-1,0],[1,1]]) {
  const p=coast(x,z,WORLD,ground);
  assert(Math.abs(Math.hypot(p.x,p.z)-1)<1e-9);
  assert(p.room>=480 && ground(p.x*p.r,p.z*p.r)>0);
}
for (const height of [8,24,62,80]) for (const waves of [1,2,3]) for (const stop of [true,false]) {
  const sim=Object.create(Sim.prototype), pulses=[];
  const u=new Proxy({uTs:{value:{set(x,z,pos,h){Object.assign(this,{x,z,pos,h});}}}},{get:(o,k)=>o[k]??={value:0}});
  Object.assign(sim,{DT:1/15,time:0,steps:0,u,wash:[{textures:[{}]},{textures:[{}]}],
    afloat:()=>0,rolled:()=>0,soakLand(){},other:()=>({texture:{},textures:[{},{}]}),
    run(pass){if(pass==='DISPLACE')pulses.push({...u.uTs.value});}});
  sim.tsunami(1,0,-1900,height,waves);
  const w=sim.tsu, origin=w.from;
  assert.equal(w.from,-2463);
  assert.equal(w.speed,Math.sqrt(9.81*16));
  assert(w.flood<260+DRAIN);
  assert.equal(waveSound(w,{x:w.from,z:0}),0);
  for(let i=0;i<5000 && (sim.tsu||sim.flood>0);i++){
    sim.task(0);sim.task(1); // без рендера, mark и tsuShown
    if(i===80){
      assert.equal(waveSound(w,{x:w.pos,z:2000}),0);
      assert(waveSound(w,{x:w.pos,z:0})>0);
      assert.equal(waveSound(w,{x:w.pos-GAP,z:0}),0);
      if(stop){sim.calmSea();assert.equal(waveSound(w,{x:w.pos,z:0}),0);}
    }
  }
  assert.equal(sim.tsu,null);assert(sim.flood<=0);
  assert.equal(pulses.length,stop?1:waves);
  assert(pulses.every(p=>p.pos===origin));
  if(!stop) assert(sim.hitOn);
}
console.log('OK: край карты, 24 сценария без рендера, звук и остановка серии');

// Проверяем именно обработчик игры без DOM. Любая попытка сдвинуть камеру вызовет ошибку.
const {readFileSync}=await import('node:fs');
const {runInNewContext}=await import('node:vm');
const main=readFileSync(new URL('../js/main.js',import.meta.url),'utf8');
const rumble=main.match(/function rumble\([^)]*\)\s*\{[\s\S]*?\n\}/)[0];
for(const walk of [true,false]) for(const speed of [0,1]){
  const S={walk,speed}, cam={position:{x:0,z:0},rotation:Object.freeze({x:0,y:0})};
  const tsu={sent:1,dx:1,dz:0,from:-620,pos:0,height:62,fade0:500,fade1:860};
  runInNewContext('"use strict";'+rumble+';rumble();',{S,sim:{tsu},view:{cam},waveSound});
  assert.equal(S.roar,speed);
}
console.log('OK: гребень рядом не поворачивает камеру пешком, сверху и на паузе');
