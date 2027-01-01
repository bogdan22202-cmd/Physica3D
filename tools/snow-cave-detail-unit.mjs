import assert from 'node:assert/strict';
import { Winter, snowSupport } from '../js/winter.js';
import { bootprint, TRAIL } from '../js/snow-look.js';
import { Cave, grow } from '../js/cave.js';

assert.equal(snowSupport(0),0);
for(const d of [.05,.3,1.23,2,4]){
  assert(snowSupport(d,0,true)<=snowSupport(d));
  assert(snowSupport(d)<=snowSupport(d,1));
  assert(snowSupport(d)>=0 && d-snowSupport(d)<=.921);
}
assert(snowSupport(1.23)<1.23*.63);
const w=new Winter(null,47);
function print(depth,packed=false){
  w.stamp(0,0,0,false,depth,packed);
  return w.tracks.at(-1);
}
const thin=print(.05),packed=print(1.23,true),deep=print(1.23);
assert.equal(thin.spread,0);
assert(deep.spread>packed.spread);
assert.equal(new Winter(w.save()).tracks.at(-1).spread,deep.spread);
function area(t,left=1){
  const a=new Uint8Array(TRAIL.size**2).fill(TRAIL.flat);
  bootprint(a,t,{x:0,y:0},left);
  let hollow=0,rim=0;
  for(const v of a){if(v>TRAIL.flat)hollow++;if(v<TRAIL.flat)rim++;}
  return {hollow,rim};
}
const old=area({x:thin.x,z:0,yaw:0,run:false}),soft=area(deep);
assert.deepEqual(area(thin),old);
assert(soft.hollow>old.hollow && soft.rim>old.rim);
assert.deepEqual(area(deep,0),{hollow:0,rim:0});

const ground=(x,z)=>75*Math.exp(-((x-600*Math.round(x/600))**2+(z-600*Math.round(z/600))**2)/14000)+4;
for(const seed of [7,19,42]){
  const c=new Cave();
  grow(c,seed,{ground,soil:()=>.5,dry:()=>true,free:()=>true,half:900},1);
  const {x,z,y,dx,dz}=c.sites[0];
  for(let i=0;i<=5;i+=.25){
    for(const h of [.65,1.55])assert(c.sd(x+dx*i,y+h,z+dz*i)>0,'Вход перекрыт');
  }
}
console.log('Лунки, сохранение следов, опора и проход у входа проверены');
