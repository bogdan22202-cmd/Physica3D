import assert from 'node:assert/strict';
import {resample} from '../js/store.js';
import {Sim} from '../js/sim.js';
import {WORLD} from '../js/island.js';
import {fallingTree,stepTimber,splitTree} from '../js/timber.js';

// signed half floats — состав, масса, толщина и состав отложений
const mud=new Uint16Array([0xbc00,0x3021,0x2990,0x3c00,...Array(12).fill(0)]);
const sim=Object.create(Sim.prototype),av={textures:[{},{},{}]},ag={textures:[{},{}]};
Object.assign(sim,{N:2,av:[av],ag:[ag],A:av.textures[0],G:ag.textures[1],mud:av.textures[2],silt:[av],wash:[ag],init:[{},{image:{data:[]}}],
  hydro:[],springs:[],manualState:()=>({}),r:{getContext:()=>({isContextLost:()=>false}),
    async readRenderTargetPixelsAsync(t,x,y,w,h,dst,face,k){if(t===av&&k===0)dst.set(mud);}}});
const saved=await sim.save();
assert.equal(saved.world,WORLD);
assert.deepEqual(saved.mud,mud);
assert.deepEqual(resample(saved,2).mud,mud);
const big=resample(saved,4).mud;
for(let j=0;j<16;j++)assert.deepEqual(big.slice(j*4,j*4+4),mud.slice(j%4<2&&j<8?0:4,j%4<2&&j<8?4:8));
assert.equal(resample({...saved,mud:undefined},2).mud,null);
const trunk=fallingTree({x:0,z:0,s:1,kind:'fir'},0,0);
trunk.state='fallen';trunk.angle=Math.PI/2;
const drive=(vx,d)=>{for(let k=0;k<140;k++)stepTimber(trunk,.025,Array(3).fill({g:0,d,vx,vz:0}));};
drive(6,.02);assert.equal(trunk.x,0);
drive(6,2);assert(trunk.x>5&&trunk.y>1);
const x=trunk.x;
drive(-6,2);assert(trunk.x<x-5);
drive(0,0);assert(trunk.y<.1);
assert.equal(splitTree(trunk).reduce((s,p)=>s+p.wood,0),trunk.wood);
console.log('OK: состав осадка, смена сетки, старое сохранение, ствол и обратное течение.');
