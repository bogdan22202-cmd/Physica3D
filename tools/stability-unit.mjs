import assert from 'node:assert/strict';
import { resample, conserveGrid, captureCheckpoint } from '../js/store.js';
import { WORLD, WORLD_OLD, SEA_DEPTH } from '../js/island.js';
import { vessel, assemble, pack, unpack } from '../js/vessel.js';

const close = (a,b,e=1e-6) => assert(Math.abs(a-b)<=e*Math.max(1,Math.abs(b)), `${a} != ${b}`);
const volume=(a,n,c,w=WORLD)=>{let sum=0;for(let i=c;i<a.length;i+=4)sum+=a[i];return sum*(w/n)**2;};
for(const [m,n] of [[1536,1024],[1024,768],[768,1536],[1024,1536],[8,13],[13,8]]) {
  const data=new Float32Array(m*m*4), cover=new Uint8Array(m*m*2);
  for(const [x,z] of [[0,0],[1,1],[m-1,m-1],[m>>1,m>>1],[(m>>1)+1,m>>1]]) {
    const i=(z*m+x)*4;data.set([3,1,.25,.75],i);
  }
  const life={seed:7,village:{food:8}}, d=resample({N:m,world:WORLD,data,cover,life},n);
  for(let c=0;c<4;c++)close(volume(d.data,n,c),volume(data,m,c));
  assert(d.data.every(Number.isFinite));assert.deepEqual(d.life,life);
}
const old=new Float32Array(4*4*4);
for(let i=0;i<old.length;i+=4)old.set([2,1,.5,1],i);
const expanded=conserveGrid(old,4,9,WORLD_OLD);
close(volume(expanded,9,1),WORLD_OLD**2+SEA_DEPTH*(WORLD**2-WORLD_OLD**2));
close(volume(expanded,9,2),.5*WORLD_OLD**2);
const d=new Float32Array(16), cover=new Uint8Array([1,2,3,4,5,6,255,254]);
const same=resample({N:2,world:WORLD,data:d,cover},2);
assert.equal(same.data,d);close(same.veg[12],1);close(same.veg[14],254/255);

const deck=(x,z)=>({kind:'deck',x,z,y:0}), rail=(x,z,ax)=>({kind:'panel',low:1,x,z,y:.12,ax});
const parts=[];for(const x of [0,2])for(const z of [0,2,4])parts.push(deck(x,z));
parts.push(...[0,2].flatMap(x=>[rail(x,-1,'x'),rail(x,5,'x')]),...[0,2,4].flatMap(z=>[rail(-1,z,'z'),rail(3,z,'z')]));
const b=vessel(parts);assert.equal(b.holds.length,1);b.holds[0].water=4;
b.parts.push(rail(0,1,'x'),rail(2,1,'x'));assemble(b);
assert.equal(b.holds.length,2);close(b.holds.reduce((a,h)=>a+h.water,0),4);
for(const h of b.holds)close(h.water,h.area*4/24);
b.holds[0].water=1;b.holds[1].water=2;b.parts.splice(-2);assemble(b);
close(b.holds[0].water,3);
const saved=JSON.parse(JSON.stringify(pack(b)));close(unpack(saved).holds[0].water,3);
delete saved.holds[0].floor;close(unpack(saved).holds[0].water,3);
assemble(b);close(b.holds[0].water,3);

// Ошибка GPU, смена острова и потеря контекста не превращаются в пустой успешный снимок.
const sim={save:async()=>({manual:{wood:5}}),r:{getContext:()=>({isContextLost:()=>false})}};
const meta={life:{seed:7,village:{food:4}},seed:7};
const snap=await captureCheckpoint(sim,meta,async()=>{},()=>true);
assert.deepEqual(snap,{manual:{wood:5},...meta});
await assert.rejects(captureCheckpoint({...sim,save:async()=>null},meta,async()=>{},()=>true));
await assert.rejects(captureCheckpoint(sim,meta,async()=>{},()=>false));
let valid=true;await assert.rejects(captureCheckpoint(sim,meta,async()=>{valid=false},()=>valid));
await assert.rejects(captureCheckpoint({...sim,r:{getContext:()=>({isContextLost:()=>true})}},meta,async()=>{},()=>true));
console.log('OK: объём воды и грунта, наследование трюмов, прежние сохранения, отказ GPU.');
