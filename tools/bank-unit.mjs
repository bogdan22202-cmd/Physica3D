import assert from 'node:assert/strict';
import {Winter} from '../js/winter.js';
import {SIDE} from '../js/bank.js';
const cold=new Winter(),mild=new Winter();
cold.thaw();mild.thaw();
for(let i=0;i<60;i++){cold.climate(.5,-11);mild.climate(.5,-3);}
assert(cold.iceAt(0,0,7,1,0)>mild.iceAt(0,0,7,1,0));
assert.equal(cold.iceAt(0,0,.3,1,0),0);
const thick=cold.cold;cold.climate(60,5);assert(cold.cold<thick&&cold.cold>0,'В оттепель лёд тает постепенно');for(let i=0;i<10;i++)cold.climate(60,5);assert.equal(cold.cold,0);
const r=new Float32Array(4*SIDE**2);
function profile(speed){
 for(let i=0;i<SIDE**2;i++){
  const x=i%SIDE-16,d=x<0?0:x===0?.22:1;
  r.set([7-d,d,0,d?speed:0],4*i);
 }
 return r;
}
for(const speed of [0,3.04]){
 const w=new Winter(null,47);
 profile(speed);
 for(let k=0;k<100;k++){
  w.shoreline(-16,-16,r,.16);w.stress(.16,()=>{});w.update(.16);
 }
 const f=w.bank;
 const inWater=[...f.cells.values()].reduce((n,a)=>n+a.load,0);
 assert(Math.abs(f.eroded-inWater-f.outflow-f.melt)<1e-6);
 if(speed){
  assert(f.falls>0&&f.outflow>0&&w.pieces.length>0&&w.holes.length>0);
  assert(w.pieces.some(p=>p.drift&&p.z>p.z0));
  const copy=new Winter(JSON.parse(JSON.stringify(w.save())));
  assert.equal(copy.snowAt(-1,0,7,0),w.snowAt(-1,0,7,0));
  console.log({eroded:f.eroded,inWater,exported:f.outflow,melt:f.melt,falls:f.falls,slabs:w.pieces.length});
 }else assert(!f.falls&&!w.pieces.length&&!f.eroded);
}
const w=new Winter(null,53);
for(const z of [-2,2])assert(w.detach({x:0,z,b:6,d:1,h:.15,vx:0,vz:-Math.sign(z)*3.2}));
for(let i=0;i<80;i++){w.stress(.05,()=>{});w.update(.05);}
assert.equal(w.pieces.length,2);
assert(w.pieces.some(p=>p.over&&p.y-p.over.y>.10));
console.log('OK: рост и таяние, перенос снега, обрушение, отрыв и торошение.');
const restored=new Winter(JSON.parse(JSON.stringify(w.save())));
assert(restored.pieces.some(p=>p.over&&p.drift));
const refreeze=new Winter();
refreeze.shoreline(-16,-16,new Float32Array(r.length),.1);
refreeze.shoreline(-16,-16,profile(0),.1);
assert.equal(refreeze.iceAt(2,0,7,1,0),0);
for(let i=0;i<60;i++)refreeze.shoreline(-16,-16,r,.2);
assert(refreeze.iceAt(2,0,7,1,0)>.025);
