import assert from 'node:assert/strict';
import {Sim} from '../js/sim.js';
import {advanceHour} from '../js/weather.js';
import {WORLD} from '../js/island.js';

// A deterministic model of GPU passes: test the real scheduler, without WebGL.
function model(N=1024){
  const t=()=>({texture:{},state:0,clone:t});
  const s=Object.create(Sim.prototype);
  Object.assign(s,{DT:.04*WORLD/N,acc:0,phase:0,mix:1,gT:0,hh:[t(),t()],ss:[t(),t()],u:{tH:{value:null}},count:0,pass:0});
  s.task=i=>{assert.equal(i,s.pass%3);s.pass++;if(i===2)s.count++;};
  s.mark=()=>{};
  s.run=(name,target)=>{if(name==='HEIGHTS'){assert.equal(s.pass%3,0);target.state=s.count;}};
  return s;
}
for(const N of [256,768,1024,1536]){
  const states=[];
  for(const [fps,speed] of [[60,1],[30,3],[15,8],[90,1],[120,8]]){
    const s=model(N),steps=24,frames= Math.ceil(steps*s.DT/speed*fps);
    const time=steps*s.DT;
    for(let i=0;i<frames;i++)s.advance(time/frames);
    assert.equal(s.count,steps);
    assert.equal(s.phase,0);
    assert.equal(s.hh[1].state,steps);
    assert.equal(s.hh[0].state,steps-1);
    assert(s.mix<1e-7);
    const before=s.pass;s.advance(0);assert.equal(s.pass,before);
    states.push(s.count);
  }
  assert(states.every(x=>x===states[0]));
}
const s=model(1024);
s.advance(9*s.DT);assert.equal(s.count,6);assert(s.acc>=3-1e-8);
s.advance(0);assert.equal(s.count,6);
s.advance(s.DT);assert.equal(s.count,10);assert.equal(s.hh[0].state,9);
assert.equal(advanceHour(6,90*60/2,90),18);
assert.equal(advanceHour(23,90*60/24,90),0);
assert.equal(advanceHour(9,0,90),9);
console.log('OK: одинаковый ход симуляции при 15–120 FPS и ×1/×3/×8, соседние кадры, пауза, очередь.');
