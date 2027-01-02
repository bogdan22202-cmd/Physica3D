import { hold } from '../js/tsunami.js';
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
s.advance(10*s.DT);assert.equal(s.count,9);assert(s.acc>=1-1e-8);
s.advance(0);assert.equal(s.count,9);
s.advance(s.DT);assert.equal(s.count,11);assert.equal(s.hh[0].state,10);
assert.equal(advanceHour(6,90*60/2,90),18);
assert.equal(advanceHour(23,90*60/24,90),0);
assert.equal(advanceHour(9,0,90),9);
console.log('OK: одинаковый ход симуляции при 15–120 FPS и ×1/×3/×8, соседние кадры, пауза, очередь.');

// Match gameplay after island warmup. Include a pause and uneven frames.
for (const fps of [15, 30, 60, 120]) {
  for (const speed of [1, 3, 8]) {
    const water = model();
    water.DT = Sim.gameplayStep(WORLD / 1024);
    let elapsed = 0, logs = 0, rocks = 0;
    water.drift = dt => { assert(dt > 0 && dt <= .25); logs += dt; };
    water.tumble = dt => { assert(dt >= 0 && dt <= .25); rocks += dt; };
    for (let i = 0; i < 48 * fps / speed; i++) {
      const dt = water.advance(speed * (i % 2 ? 1.1 : .9) / fps);
      assert(dt >= 0);
      elapsed += dt;
      water.advanceDebris(dt, true);
      if (i === 12) assert.equal(water.advance(0), 0);
    }
    assert(Math.abs(logs - 48) < 1e-8 && Math.abs(rocks - 48) < 1e-8);
    assert.equal(water.hh[1].state, 720);
    assert(Math.abs(elapsed - 48) < 1e-8);
  }
}
const lag = model();
const first = lag.advance(11 * lag.DT);
assert.equal(lag.advance(0), 0);
assert(Math.abs(first + lag.advance(lag.DT) - 12 * lag.DT) < 1e-8);
console.log('OK: 48 секунд движения объектов и 720 шагов воды, включая переменную частоту кадров.');

const river = Object.create(Sim.prototype);
Object.assign(river, {
  DT: .105, time: 0, flood: 0, tsu: null,tsuAt(){},
  u: Object.fromEntries('dt uTime uWave uRain uEro uFl uTs uOcean uRiverBoost'.split(' ').map(k => [k, {}])),
  used: () => [], other: () => ({}), run(pass) { assert.equal(pass, 'FLUX'); }
});
river.u.uBlast = { value: { x:0, y:0, z:0, w:0 } };
river.u.uHeat = { value: { x:0, y:0, z:0, w:0 } };
river.u.uEarlier = { value: [] };
function checkDrive(expected) {
  river.task(0);
  assert.equal(river.u.uRiverBoost.value, expected);
}
checkDrive(0); // прогрев
river.riverBoost = .69;
checkDrive(.69);
river.tsu = { pos: 0, hit: 500 };
checkDrive(0);
river.tsu = null;
river.flood = 10;
checkDrive(0);
river.flood = 0;
checkDrive(.69);

for (const n of [256,384,512,768,1024,1536]) {
  const sim = model(n);
  sim.DT = Sim.gameplayStep(WORLD / n);
  assert(sim.DT <= .020 * WORLD / n);
  for(let frame=1;frame<=60;frame++){
    sim.advance(1/60);
    assert(Math.abs(sim.hh[1].state + sim.mix - frame/4) < 1e-7);
  }
  assert.equal(sim.hh[1].state,15);
}

// Одно смещение на каждую волну, потом подпор гребня: он кончается сам и сразу после остановки.
for(const waves of [1,2,3])for(const stop of [false,true]){
  const sim=Object.create(Sim.prototype),calls=[],kicks=[],pushes=[];
  const u=new Proxy({uTs:{value:{set(x,z,from,h){this.w=h;}}}},{get:(o,k)=>o[k]??={value:0}});
  Object.assign(sim,{DT:.5,time:0,steps:0,u,wash:[{textures:[{}]},{textures:[{}]}],
    afloat:()=>0,rolled:()=>0,soakLand(){},other:()=>({texture:{},textures:[{},{}]}),
    run(name){if(name==='DISPLACE')calls.push(u.uTs.value.w);
      if(name==='KICK'){kicks.push(u.uTs.value.w);assert.equal(kicks.length,calls.length);}
      if(name==='PUSH'){assert(!sim.tsu.stopped,'после остановки подпора нет');pushes.push(sim.time);}}});
  sim.tsunami(1,0,-1100,24,waves);
  for(let k=0;k<1300;k++){if(k===12&&stop)sim.calmSea();sim.task(0);sim.task(1);sim.mark();sim.tsuShown(u.uTs.value);}
  assert.deepEqual(calls,[24,24*.72,12].slice(0,stop?1:waves));
  assert.deepEqual(kicks,calls);
  assert(pushes.length*sim.DT<=hold(24)*waves+waves,'подпор не длится дольше положенного');
  if(!stop)assert(pushes.length*sim.DT>30*waves,'без подпора волна почти не выходит на сушу');
  assert.equal(u.uOcean.value,1);
  assert.equal(sim.tsu,null);
}
