import assert from 'node:assert/strict';
import {trajectory,position,range,shockRadius} from '../js/meteor.js';
import {Earth} from '../js/earth.js';
for(const cell of [2.625,5.25,21]){
  for(const a of [0,.25,.7,.999]){
    const m=trajectory(12,46,-37,cell,()=>a);
    assert.ok(m.angle>=32*Math.PI/180&&m.angle<78*Math.PI/180);
    assert.deepEqual(position(m,0),[12,46,-37]);
    assert.ok(position(m,-1)[1]>46);
    assert.ok(Math.abs(range(m,12+m.dx*m.radius*m.stretch,-37+m.dz*m.radius*m.stretch)-1)<1e-6);
    assert.ok(m.radius>=4.5*cell);
  }
}
const earth=new Earth();
for(const map of [earth.cells,earth.water,earth.fill]){
  map.set(16384*32768+16384,1);
  map.set(16384*32768+16384-40,1);
}
earth.clearWhere((x,z)=>Math.hypot(x,z)<5);
for(const map of [earth.cells,earth.water,earth.fill])assert.deepEqual([...map.keys()],[16384*32768+16384-40]);
assert.equal(shockRadius(-.01),0);
assert(shockRadius(.9)>shockRadius(.2));
assert.equal(shockRadius(1.8),shockRadius(30));
