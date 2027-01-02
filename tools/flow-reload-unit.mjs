import assert from 'node:assert/strict';
import {Sim} from '../js/sim.js';
import {resample} from '../js/store.js';
import {WORLD} from '../js/island.js';

const N=64,data=new Float32Array(N*N*4);
const island={data,veg:data.slice(),soil:new Uint8Array(4),shore:{n:1,data:new Uint16Array(4)},springs:[]};
const renderer={setRenderTarget(){},setClearColor(){},clear(){},render(){}};
const grid=data.slice();
grid.set([3,-2,.8,.625]);
const save={N,data,world:WORLD,cover:new Uint8Array(N*N*2),
  flow:{grid,time:6.3,steps:15,stir:20,phase:3}};
const sim=new Sim(renderer,N,island,resample(save,N));
assert.equal(sim.steps,15);
assert.equal(sim.time,6.3);
assert.equal(sim.stir,20);
assert.equal(sim.phase,0);
assert.equal(sim.init[1].image.data[3],.625);
assert.equal(sim.resumedFlow,true);
assert.equal(sim.A,sim.ag[0].textures[0]);
assert.equal(sim.G,sim.ag[0].textures[1]);
assert.equal(sim.Vt,sim.av[0].textures[1]);
assert.equal(resample(save,N*2).flow,undefined);
for(const flow of [undefined,{grid:new Float32Array(8)},{grid,time:NaN}]){
  const s=new Sim(renderer,N,island,resample({...save,flow},N));
  assert.equal(s.resumedFlow,false);
  assert.equal(s.steps,0);
  assert.equal(s.time,0);
  assert.equal(s.Vt,s.init[2]);
}
console.log('OK: восстановление течения, старый снимок и смена разрешения');
