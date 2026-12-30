import assert from 'node:assert/strict';
import { Eruption, fly, ventArea, CRATER } from '../js/volcano.js';
import { Blaze, CELL } from '../js/blaze.js';
import { Year } from '../js/season.js';
import { WORLD } from '../js/island.js';

for(const N of [256,512,1024,1536]){
  const L=WORLD/N;
  for(const [x,z] of [[0,0],[1.5,200],[-251,3],[L/2,L/2]]){
    let sum=0;
    const R=Math.max(.55*CRATER,1.05*L);
    for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
      const dx=(Math.floor(x/L)+i+.5)*L-x,dz=(Math.floor(z/L)+j+.5)*L-z;
      sum+=Math.max(0,1-(dx*dx+dz*dz)/(R*R))**2;
    }
    assert(Math.abs(sum*L*L/ventArea(x,z,L)-1)<1e-8);
  }
}
for(const dt of [.016,.128,.84]){
  const e=new Eruption({});let depth=0;
  while(e.t<26){e.step(dt);depth+=e.frameDig*dt;}
  assert(Math.abs(depth-1)<1e-8);
}
const b={x:0,y:10,z:0,vx:25,vy:0,vz:0};
assert(fly(b,.8,x=>x>=5&&x<7?12:0));
assert(b.x>=5&&b.x<7);
const y=new Year(null,'summer');
assert.equal(y.step(600.3,600,false),'autumn');
assert(Math.abs(y.t-.3)<1e-8);
for(const river of [true,false]){
  const fire=new Blaze(()=>0);
  const world={fuel:()=>({trees:2,grass:1}),y:()=>5,wet:x=>river&&Math.abs(x)<1?1:0};
  fire.light(-CELL/2,0,world);
  fire.step(6,world,{v:1,x:1,z:0});
  assert.equal([...fire.cells.values()].some(c=>c.x>0),!river);
}
