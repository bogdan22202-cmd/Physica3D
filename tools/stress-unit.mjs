import assert from 'node:assert/strict';
import {Winter,ice} from '../js/winter.js';
import {fractureCells} from '../js/ice.js';

function deflect(h,load,fps){
  const w=new Winter();
  for(let i=0;i<fps;i++)w.bend(1/fps,0,0,h,load);
  const sag=w.flex.depth;
  for(let i=0;i<fps;i++)w.bend(1/fps,0,0,0,0);
  assert(Math.abs(w.flex.depth)<.001);
  return sag;
}
assert(deflect(.08,1,60)>deflect(.18,1,60));
assert(deflect(.11,1.65,60)>deflect(.11,1,60));
assert(Math.abs(deflect(.08,1,30)-deflect(.08,1,144))<.001);
function cascade(x,z,interruption,fps=60){
  const w=new Winter(),events=[],h=ice(x,z,12,2,0);
  while(!w.sites.length||w.sites[0].damage<1)w.load(x,z,12,h,0,0,0,false,false,0,true);
  const points=new Float32Array(32);
  for(let i=0;i<fps*2;i++){
    const p=w.probe(points);
    if(p){
      p.samples=new Float32Array(160);
      for(let j=0;j<40;j++)p.samples.set(interruption&&j%5===2?interruption:[10,2,0,0],4*j);
    }
    w.stress(1/fps,(event,s)=>events.push({event,s,time:i/fps}));
  }
  return {events,w};
}
const {events,w}=cascade(-2.6,10);
assert.deepEqual(events.map(e=>e.event),['iceCrack','shatter','iceCrack','shatter']);
assert(events[0].time>.2&&events[1].time-events[0].time>.3);
assert.equal(w.sites.length,3);
assert.equal(w.pieces.length,54);
assert.equal(cascade(5,0).events.length,0);
assert.equal(cascade(-2.6,10,[12,0,0,0]).events.length,0);
assert.equal(cascade(-2.6,10,[10,2,2,0]).events.length,0);
assert.equal(cascade(-2.6,10,[8,2,0,0]).events.length,0);
assert.deepEqual(cascade(-2.6,10,null,144).events.map(e=>e.event),events.map(e=>e.event));
const restored=new Winter(JSON.parse(JSON.stringify(w.save())));
for(let i=0;i<3;i++)assert.deepEqual(fractureCells(w.sites[i]),fractureCells(restored.sites[i]));
console.log('OK: flex, recovery, two delayed failures, thick ice, banks, current, drops, saved cuts.');
