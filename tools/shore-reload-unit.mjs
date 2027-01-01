import assert from 'node:assert/strict';
import { frostGrid, resample } from '../js/store.js';
import { WORLD, WORLD_OLD } from '../js/island.js';
import { Winter } from '../js/winter.js';

const N=256, frost=new Uint8Array(N*N*2);
for(let i=0;i<N*N;i++){
  frost[2*i]=i%251;
  frost[2*i+1]=i%3===0?255:0;
}
const island={N,world:WORLD,frost,cover:new Uint8Array(N*N*2),data:new Float32Array(N*N*4)};
assert.equal(resample(island,N).frost,frost);
assert.deepEqual(resample(resample(island,512),N).frost,frost);
assert.equal(resample({...island,frost:undefined},N).frost,null);
assert.equal(frostGrid(new Uint8Array(1),N,512),null);
const cell=Uint8Array.of(255,0, 0,255, 255,0, 0,0);
assert.deepEqual(frostGrid(cell,2,1),Uint8Array.of(128,64));
const old=frostGrid(Uint8Array.of(90,250),1,3,WORLD_OLD);
assert.deepEqual(old.slice(8,10),Uint8Array.of(90,250));
assert.equal(old.reduce((s,x)=>s+x),340);

const w=new Winter(undefined,77);
assert.ok(w.iceAt(0,0,11,1,3.5)>.1);
assert.equal(w.iceAt(0,0,11,1,12),0);
assert.equal(w.iceAt(0,0,0,1,0),0);
w.cold=0;
assert.equal(w.iceAt(0,0,11,1,0),0);
console.log('shore reload and ice support OK');
