import assert from 'node:assert/strict';
import {launch,settle} from '../js/ejecta.js';
import {blast} from '../js/blast.js';

const n=65,L=5,k=4*(32*n+32),m=blast(0,15,0,L);
const soil=new Float32Array(n*n*4),surface=new Float32Array(soil.length);
for(let i=0;i<surface.length;i+=4)surface[i]=15;
assert.equal(launch(m,n,L,soil,surface).length,0);
soil.set([.25,.5,.25,8],k);
const packets=launch(m,n,L,soil,surface);
assert.equal(packets.length,8);
for(const p of packets){
  assert.ok(p.dest!==k/4&&p.dest>=0&&p.dest<n*n);
  assert.ok(p.time>0&&Math.abs(p.y+p.vy*p.time-4.905*p.time**2-15)<.015);
}
const f={packets,index:0,data:new Float32Array(soil.length)};
settle(f,0);
assert.equal(f.index,0);
settle(f,packets[2].time);
const first=f.index;
assert.ok(first>0&&first<8);
const total=axis=>f.data.reduce((a,x,i)=>i%4===axis?a+x:a,0);
const early=total(3);
settle({...f},Infinity);
assert.equal(f.index,first);
assert.equal(early+total(3),8);
settle(f,Infinity);
assert.deepEqual([0,1,2,3].map(total),[2,4,2,8].map(x=>x*(8-first)/8));
settle(f,Infinity);
assert.equal(total(3),0);
for(let i=0;i<surface.length;i+=4)if(i!==k)surface[i]=100;
assert.ok(launch(m,n,L,soil,surface).every(p=>p.time<.5));
console.log('OK: полёт, перехват склоном, состав, баланс и промежуточное сохранение');
