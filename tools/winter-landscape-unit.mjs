import assert from 'node:assert/strict';
import {Winter,snowSupport} from '../js/winter.js';
import {blowingSnow} from '../js/winter-view.js';
import {volcanoWorld} from '../js/volcano-world.js';
import {CaveView} from '../js/cave-view.js';

assert.equal(blowingSnow(3,0),0);
assert.equal(blowingSnow(.5,1),0);
assert(blowingSnow(2,.8)>.7);
const w=new Winter(null,47),depth=1.23;
const soft=snowSupport(depth,false,false,false,0);
assert(soft<snowSupport(depth,true,false,false,0));
assert(soft>snowSupport(depth,false,true,true,0));
assert(soft>0&&soft<depth*.5);
w.stamp(0,0,0,false,depth,false,false);
const cut=w.relief.at(0,0);
assert(cut<-.1 && w.relief.at(.5,0)>0);
w.stamp(0,0,0,true,depth,true,false);
assert.equal(w.relief.at(0,0),cut);
assert(Math.abs(new Winter(w.save()).relief.at(0,0)-cut)<.01);
assert(w.iceAt(0,0,11,1,3.5)>.1);
assert.equal(w.iceAt(0,0,11,1,12),0);
console.log({soft,packed:snowSupport(depth,true,false,false,0),cut});

const scene={add(){},remove(){}}, view={scene,u:{},add:(s,m)=>m};
let snapshots=0;
const world=volcanoWorld({S:{walk:false},orb:{x:0,z:0},life:()=>null,
  ground:(x,z)=>120-Math.hypot(x,z)*.32,view:()=>view,sound:{hit(){}},beforeEruption:()=>snapshots++});
const sim={tsu:{height:62},flood:120,L:5.25,N:1024,DT:.1,u:{},P:{mat:()=>({dispose(){}})},
  r:{setRenderTarget(){},setClearColor(){},clear(){}}};
world.begin(sim);
assert.equal(world.start(false),null);
const wave=sim.tsu;
assert(world.start(true));
assert.equal(sim.tsu,wave);
assert.equal(world.start(true),null);
assert.equal(snapshots,1);
assert.equal(sim.flood,120);
console.log('OK: ручное извержение во время мегацунами');

const s={x:.5,z:.5,i:0,k:0,c:3,f:0,w:.5,sky:1,glow:0,vx:0,vz:0};
const adj={...s,x:1.5,i:1};
const c={spans:[s,adj],cols:new Map([[4096*8192+4096,[s]],[4097*8192+4096,[adj]]]),level:q=>q.f+q.w};
let geom;
CaveView.prototype.pools.call({put:(_,g)=>geom=g},c,{x:0,z:0});
const bank=geom.attributes.aBank;
assert.equal(bank.count,12);
assert(bank.getZ(0)>1 && bank.getX(6)<1);
assert.equal(bank.getX(0),-.5);
console.log('OK: у общей грани воды нет сухой кромки');
